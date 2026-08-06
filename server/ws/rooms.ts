import type { WebSocket } from 'ws';
import { randomUUID } from 'node:crypto';
import {
  CODE_ALPHABET,
  CODE_LENGTH,
  RECONNECT_GRACE_MS,
  type ServerMessage,
  encode,
} from '@shared/protocol';
import { initMatch } from '@shared/sim/match';
import type { MatchState, Seat } from '@shared/sim/types';

export interface Player {
  seat: Seat;
  name: string;
  /** Secret used to reclaim this seat after a dropped connection. */
  token: string;
  socket: WebSocket | null;
  disconnectedAt: number | null;
  alive: boolean;
}

export interface Room {
  code: string;
  players: (Player | null)[];
  state: MatchState | null;
  createdAt: number;
  /** Turn clock, cleared and reset on every turn. */
  turnTimer: NodeJS.Timeout | null;
  consecutiveSkips: number;
}

export function newCode(taken: ReadonlySet<string>): string {
  for (let attempt = 0; attempt < 200; attempt++) {
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i++) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
    if (!taken.has(code)) return code;
  }
  // 31^4 is ~920k combinations; exhausting them means something else is wrong.
  throw new Error('room code space exhausted');
}

export class RoomManager {
  private rooms = new Map<string, Room>();

  get size(): number {
    return this.rooms.size;
  }

  create(name: string): { room: Room; player: Player } {
    const code = newCode(new Set(this.rooms.keys()));
    const player: Player = {
      seat: 0,
      name,
      token: randomUUID(),
      socket: null,
      disconnectedAt: null,
      alive: true,
    };
    const room: Room = {
      code,
      players: [player, null],
      state: null,
      createdAt: Date.now(),
      turnTimer: null,
      consecutiveSkips: 0,
    };
    this.rooms.set(code, room);
    return { room, player };
  }

  get(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  join(code: string, name: string): { room: Room; player: Player } | { error: 'room_not_found' | 'room_full' | 'room_in_progress' } {
    const room = this.rooms.get(code);
    if (!room) return { error: 'room_not_found' };
    if (room.state) return { error: 'room_in_progress' };
    if (room.players[1]) return { error: 'room_full' };

    const player: Player = {
      seat: 1,
      name,
      token: randomUUID(),
      socket: null,
      disconnectedAt: null,
      alive: true,
    };
    room.players[1] = player;
    room.state = initMatch(Math.floor(Math.random() * 0xffffffff));
    return { room, player };
  }

  rejoin(code: string, token: string): { room: Room; player: Player } | null {
    const room = this.rooms.get(code);
    if (!room) return null;
    const player = room.players.find((p) => p?.token === token);
    if (!player) return null;
    player.disconnectedAt = null;
    return { room, player };
  }

  destroy(code: string): void {
    const room = this.rooms.get(code);
    if (room?.turnTimer) clearTimeout(room.turnTimer);
    this.rooms.delete(code);
  }

  /** Periodic cleanup: abandoned lobbies and expired reconnect windows. */
  sweep(now: number, onForfeit: (room: Room, loser: Seat) => void): void {
    for (const [code, room] of this.rooms) {
      // An empty lobby nobody joined.
      if (!room.state && now - room.createdAt > 10 * 60_000) {
        this.destroy(code);
        continue;
      }

      let live = 0;
      for (const p of room.players) {
        if (!p) continue;
        if (p.disconnectedAt === null) {
          live++;
        } else if (now - p.disconnectedAt > RECONNECT_GRACE_MS) {
          onForfeit(room, p.seat);
          this.destroy(code);
          break;
        }
      }

      if (this.rooms.has(code) && room.state && live === 0) this.destroy(code);
    }
  }

  broadcast(room: Room, message: ServerMessage): void {
    const raw = encode(message);
    for (const p of room.players) {
      if (p?.socket && p.socket.readyState === 1) p.socket.send(raw);
    }
  }

  sendTo(player: Player | null | undefined, message: ServerMessage): void {
    if (player?.socket && player.socket.readyState === 1) {
      player.socket.send(encode(message));
    }
  }

  peerOf(room: Room, seat: Seat): Player | null {
    return room.players[seat === 0 ? 1 : 0] ?? null;
  }

  all(): IterableIterator<Room> {
    return this.rooms.values();
  }
}
