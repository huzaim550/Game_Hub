import type { WebSocket } from 'ws';
import type { IncomingMessage } from 'node:http';
import {
  PROTOCOL_VERSION,
  PING_INTERVAL_MS,
  decode,
  normaliseCode,
  type ClientMessage,
  type ErrorCode,
} from '@shared/protocol';
import { applyShot, applySkip, applyEnd, stateHash, isValidShot } from '@shared/sim/match';
import type { Seat } from '@shared/sim/types';
import { RoomManager, type Player, type Room } from './rooms';

/** Skipping three turns in a row means the player has effectively gone. */
const MAX_SKIPS = 3;

interface Session {
  room: Room | null;
  player: Player | null;
}

/**
 * The multiplayer gateway.
 *
 * The server is AUTHORITATIVE: it runs the simulation and broadcasts the
 * result. Clients replay the same shot locally purely to animate the arrow.
 * This is not belt-and-braces — Math.sin/cos are not guaranteed bit-identical
 * across JS engines, so two clients simulating independently could genuinely
 * disagree about whether a shot connected. It also means a client cannot claim
 * a hit it did not earn.
 */
export class Gateway {
  private rooms = new RoomManager();
  private sessions = new WeakMap<WebSocket, Session>();
  private sweepTimer: NodeJS.Timeout;
  private pingTimer: NodeJS.Timeout;

  constructor(private readonly log: (msg: string, extra?: unknown) => void = () => {}) {
    this.sweepTimer = setInterval(() => {
      this.rooms.sweep(Date.now(), (room, loser) => {
        this.rooms.broadcast(room, {
          t: 'match/end',
          winner: (loser === 0 ? 1 : 0) as Seat,
          reason: 'disconnect',
        });
      });
    }, 5_000);

    this.pingTimer = setInterval(() => this.heartbeat(), PING_INTERVAL_MS);
  }

  attach(socket: WebSocket, _req: IncomingMessage): void {
    this.sessions.set(socket, { room: null, player: null });

    socket.on('message', (data) => {
      const msg = decode<ClientMessage>(String(data));
      if (!msg) return this.fail(socket, 'bad_message', 'Unreadable message');
      this.handle(socket, msg);
    });

    socket.on('close', () => this.onClose(socket));
    socket.on('error', () => this.onClose(socket));
  }

  private handle(socket: WebSocket, msg: ClientMessage): void {
    const session = this.sessions.get(socket);
    if (!session) return;

    switch (msg.t) {
      case 'room/create': {
        if (msg.v !== PROTOCOL_VERSION) return this.fail(socket, 'bad_version', 'Please refresh');
        const { room, player } = this.rooms.create(clean(msg.name));
        player.socket = socket;
        session.room = room;
        session.player = player;
        this.rooms.sendTo(player, { t: 'room/created', code: room.code, token: player.token });
        this.log(`room ${room.code} created`);
        return;
      }

      case 'room/join': {
        if (msg.v !== PROTOCOL_VERSION) return this.fail(socket, 'bad_version', 'Please refresh');
        const code = normaliseCode(msg.code);
        const result = this.rooms.join(code, clean(msg.name));
        if ('error' in result) return this.fail(socket, result.error, describe(result.error));

        const { room, player } = result;
        player.socket = socket;
        session.room = room;
        session.player = player;

        const host = room.players[0];
        const names: [string, string] = [host?.name ?? 'Player 1', player.name];
        if (!room.state) return;

        for (const p of room.players) {
          this.rooms.sendTo(p, {
            t: 'match/start',
            state: room.state,
            you: p?.seat ?? 0,
            names,
            token: p?.token ?? '',
          });
        }
        this.beginTurn(room);
        this.log(`room ${room.code} started`);
        return;
      }

      case 'room/rejoin': {
        const found = this.rooms.rejoin(normaliseCode(msg.code), msg.token);
        if (!found) return this.fail(socket, 'rejoin_failed', 'That match has ended');
        const { room, player } = found;
        player.socket = socket;
        session.room = room;
        session.player = player;
        if (room.state) this.rooms.sendTo(player, { t: 'sync', state: room.state });
        this.rooms.sendTo(this.rooms.peerOf(room, player.seat), { t: 'peer', status: 'connected' });
        return;
      }

      case 'shot/fire': {
        const { room, player } = session;
        if (!room?.state || !player) return;
        if (room.state.over) return;
        // Turn number is the guard against duplicated or out-of-order commands;
        // arrival order is never trusted.
        if (room.state.active !== player.seat) {
          return this.fail(socket, 'not_your_turn', 'Not your turn');
        }
        if (msg.turn !== room.state.turn) return;
        if (!isValidShot(msg.shot)) return this.fail(socket, 'invalid_shot', 'Invalid shot');

        const by = room.state.active;
        const { state, result } = applyShot(room.state, msg.shot);
        room.state = state;
        room.consecutiveSkips = 0;

        this.rooms.broadcast(room, {
          t: 'shot/result',
          turn: msg.turn,
          by,
          shot: msg.shot,
          result,
          hp: [state.archers[0].hp, state.archers[1].hp],
        });

        if (state.over) {
          this.endMatch(room, state.over.winner, state.over.reason);
        } else {
          this.beginTurn(room);
        }
        return;
      }

      case 'sync/request': {
        const { room, player } = session;
        if (room?.state) this.rooms.sendTo(player, { t: 'sync', state: room.state });
        return;
      }

      case 'forfeit': {
        const { room, player } = session;
        if (!room?.state || !player) return;
        this.endMatch(room, (player.seat === 0 ? 1 : 0) as Seat, 'forfeit');
        return;
      }

      case 'rematch': {
        const { room } = session;
        if (!room?.state) return;
        // Both seats must still be present for a rematch to be meaningful.
        if (!room.players[0] || !room.players[1]) return;
        room.state = applyEnd(room.state, null, 'defeat');
        return;
      }

      case 'pong': {
        const { player } = session;
        if (player) player.alive = true;
        return;
      }
    }
  }

  private beginTurn(room: Room): void {
    const s = room.state;
    if (!s || s.over) return;

    if (room.turnTimer) clearTimeout(room.turnTimer);

    const deadline = Date.now() + s.config.turnMs;
    this.rooms.broadcast(room, {
      t: 'turn/begin',
      turn: s.turn,
      active: s.active,
      wind: s.wind,
      deadline,
      hash: stateHash(s),
    });

    room.turnTimer = setTimeout(() => this.onTurnTimeout(room), s.config.turnMs);
  }

  /**
   * A turn that runs out is SKIPPED, not auto-fired.
   *
   * Firing a random shot on someone's behalf is confusing and can lose them the
   * match through no decision of their own; a skip is legible.
   */
  private onTurnTimeout(room: Room): void {
    if (!room.state || room.state.over) return;
    room.consecutiveSkips++;

    if (room.consecutiveSkips >= MAX_SKIPS) {
      const idle = room.state.active;
      this.endMatch(room, (idle === 0 ? 1 : 0) as Seat, 'timeout');
      return;
    }

    room.state = applySkip(room.state);
    this.beginTurn(room);
  }

  private endMatch(room: Room, winner: Seat | null, reason: Parameters<typeof applyEnd>[2]): void {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    if (room.state) room.state = applyEnd(room.state, winner, reason);
    this.rooms.broadcast(room, { t: 'match/end', winner, reason });
    this.rooms.destroy(room.code);
  }

  private onClose(socket: WebSocket): void {
    const session = this.sessions.get(socket);
    if (!session?.room || !session.player) return;

    const { room, player } = session;
    player.socket = null;
    player.disconnectedAt = Date.now();

    // Pause the clock: it is unfair to run a turn timer against someone whose
    // connection dropped.
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }

    this.rooms.sendTo(this.rooms.peerOf(room, player.seat), { t: 'peer', status: 'reconnecting' });
  }

  private heartbeat(): void {
    for (const room of this.rooms.all()) {
      for (const p of room.players) {
        if (!p?.socket) continue;
        if (!p.alive) {
          p.socket.terminate();
          continue;
        }
        p.alive = false;
        this.rooms.sendTo(p, { t: 'ping' });
      }
    }
  }

  private fail(socket: WebSocket, code: ErrorCode, message: string): void {
    if (socket.readyState === 1) {
      socket.send(JSON.stringify({ t: 'error', code, message }));
    }
  }

  /** Tell every live match the server is going away, instead of just vanishing. */
  shutdown(): void {
    clearInterval(this.sweepTimer);
    clearInterval(this.pingTimer);
    for (const room of this.rooms.all()) {
      this.rooms.broadcast(room, { t: 'match/end', winner: null, reason: 'server_restart' });
    }
  }
}

function clean(name: string): string {
  return (name || 'Player').replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 16) || 'Player';
}

function describe(code: ErrorCode): string {
  switch (code) {
    case 'room_not_found': return 'No room with that code';
    case 'room_full': return 'That room is already full';
    case 'room_in_progress': return 'That match has already started';
    default: return 'Something went wrong';
  }
}
