import {
  PROTOCOL_VERSION,
  encode,
  decode,
  type ClientMessage,
  type ServerMessage,
} from '@shared/protocol';
import { stateHash } from '@shared/sim/match';
import type { MatchState, Seat } from '@shared/sim/types';
import { wsUrl } from '@core/net/url';
import { Emitter, type ClientCommand, type Transport, type TransportKind } from './transport';

export interface OnlineOptions {
  name: string;
  /** Omit to create a room; supply to join one. */
  code?: string;
  onRoomCode?: (code: string) => void;
  onStatus?: (text: string) => void;
}

const TOKEN_KEY = 'arcade.archer.rejoin';

/**
 * WebSocket transport.
 *
 * DuelScene was not modified to add this — that was the point of the Transport
 * interface. Everything online-specific (reconnect, room codes, desync checks)
 * is contained here.
 */
export class OnlineTransport implements Transport {
  readonly kind: TransportKind = 'online';
  localSeats: Seat[] = [];

  private emitter = new Emitter();
  private socket: WebSocket | null = null;
  private state: MatchState | null = null;
  private code = '';
  private disposed = false;
  private started = false;
  private retries = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly opts: OnlineOptions) {}

  /**
   * Idempotent.
   *
   * The lobby connects to create or join a room, and DuelScene calls connect()
   * again when it starts. Without this guard that opened a SECOND WebSocket,
   * which the server saw as an unrelated client with no room.
   */
  async connect(): Promise<void> {
    if (this.disposed || this.started) return;
    this.started = true;
    await this.open();
  }

  private open(): Promise<void> {
    return new Promise((resolve) => {
      const socket = new WebSocket(wsUrl());
      this.socket = socket;

      socket.addEventListener('open', () => {
        this.retries = 0;
        const saved = sessionStorage.getItem(TOKEN_KEY);
        if (saved && this.code) {
          this.tx({ t: 'room/rejoin', code: this.code, token: saved, v: PROTOCOL_VERSION });
        } else if (this.opts.code) {
          this.code = this.opts.code;
          this.tx({ t: 'room/join', code: this.opts.code, name: this.opts.name, v: PROTOCOL_VERSION });
        } else {
          this.tx({ t: 'room/create', name: this.opts.name, v: PROTOCOL_VERSION });
        }
        resolve();
      });

      socket.addEventListener('message', (ev) => {
        const msg = decode<ServerMessage>(String(ev.data));
        if (msg) this.receive(msg);
      });

      socket.addEventListener('close', () => {
        if (this.disposed) return;
        this.opts.onStatus?.('Reconnecting…');
        this.scheduleRetry();
      });

      socket.addEventListener('error', () => {
        // 'close' always follows, so retry logic lives there only.
      });
    });
  }

  /** Backoff from half a second up to eight, so a flaky network settles. */
  private scheduleRetry(): void {
    if (this.retryTimer !== null) return;
    const delay = Math.min(8000, 500 * 2 ** this.retries);
    this.retries++;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (!this.disposed) void this.open();
    }, delay);
  }

  private receive(msg: ServerMessage): void {
    switch (msg.t) {
      case 'ping':
        this.tx({ t: 'pong' });
        return;

      case 'room/created':
        this.code = msg.code;
        sessionStorage.setItem(TOKEN_KEY, msg.token);
        this.opts.onRoomCode?.(msg.code);
        return;

      case 'match/start':
        this.state = msg.state;
        this.localSeats = [msg.you];
        if (msg.token) sessionStorage.setItem(TOKEN_KEY, msg.token);
        this.opts.onStatus?.('');
        this.emitter.emit({ t: 'match/start', state: msg.state, you: msg.you, names: msg.names });
        return;

      case 'turn/begin': {
        if (this.state) {
          this.state = { ...this.state, turn: msg.turn, active: msg.active, wind: msg.wind };
          // Cheap desync tripwire: if our view of the match no longer matches
          // the server's, ask for a full snapshot rather than drifting silently.
          if (stateHash(this.state) !== msg.hash) {
            this.tx({ t: 'sync/request' });
          }
        }
        this.emitter.emit(msg);
        return;
      }

      case 'shot/result':
        if (this.state) {
          this.state = {
            ...this.state,
            archers: [
              { ...this.state.archers[0], hp: msg.hp[0] },
              { ...this.state.archers[1], hp: msg.hp[1] },
            ],
          };
        }
        this.emitter.emit(msg);
        return;

      case 'sync':
        this.state = msg.state;
        this.emitter.emit(msg);
        return;

      case 'match/end':
        sessionStorage.removeItem(TOKEN_KEY);
        this.emitter.emit(msg);
        return;

      case 'peer':
        this.opts.onStatus?.(
          msg.status === 'reconnecting' ? 'Opponent reconnecting…' : '',
        );
        this.emitter.emit(msg);
        return;

      case 'room/waiting':
        this.opts.onStatus?.('Waiting for an opponent…');
        return;

      case 'error':
        this.emitter.emit({ t: 'error', code: msg.code, message: msg.message });
        return;
    }
  }

  send(cmd: ClientCommand): void {
    switch (cmd.t) {
      case 'shot/fire':
        this.tx({ t: 'shot/fire', turn: cmd.turn, shot: cmd.shot });
        return;
      case 'forfeit':
        this.tx({ t: 'forfeit' });
        return;
      case 'rematch':
        this.tx({ t: 'rematch' });
        return;
    }
  }

  private tx(msg: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(encode(msg));
  }

  on(fn: Parameters<Emitter['on']>[0]): () => void {
    return this.emitter.on(fn);
  }

  dispose(): void {
    this.disposed = true;
    if (this.retryTimer !== null) clearTimeout(this.retryTimer);
    this.socket?.close();
    this.emitter.clear();
  }
}
