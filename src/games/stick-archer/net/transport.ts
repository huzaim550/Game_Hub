import type { MatchState, Seat, ShotInput, ShotResult, EndReason } from '@shared/sim/types';

/**
 * The seam between the game and how two players are connected.
 *
 * DuelScene talks to this interface and nothing else. Hot-seat, vs-bot and
 * online are three implementations of it, and the scene cannot tell them apart
 * beyond `localSeats` (which decides whose turn shows aiming controls) and
 * `kind` (which decides whether to show the pass-the-device curtain).
 *
 * That is the whole point: online play arrives by adding a fourth file here,
 * not by editing the game.
 */

export type ClientCommand =
  | { t: 'shot/fire'; turn: number; shot: ShotInput }
  | { t: 'forfeit' }
  | { t: 'rematch' };

export type MatchEvent =
  | { t: 'match/start'; state: MatchState; you: Seat; names: [string, string] }
  | { t: 'turn/begin'; turn: number; active: Seat; wind: number; deadline: number; hash: number }
  | {
      t: 'shot/result';
      turn: number;
      by: Seat;
      shot: ShotInput;
      result: ShotResult;
      hp: [number, number];
    }
  | { t: 'match/end'; winner: Seat | null; reason: EndReason }
  | { t: 'peer'; status: 'connected' | 'reconnecting' | 'left' }
  | { t: 'sync'; state: MatchState }
  | { t: 'error'; code: string; message: string };

export type TransportKind = 'local' | 'bot' | 'online';

export interface Transport {
  readonly kind: TransportKind;
  /** Seats this device controls. [0,1] hot-seat, [0] bot/online. */
  readonly localSeats: Seat[];
  connect(): Promise<void>;
  send(cmd: ClientCommand): void;
  on(fn: (e: MatchEvent) => void): () => void;
  dispose(): void;
}

/**
 * Shared listener plumbing so each implementation doesn't repeat it.
 *
 * `match/start` and the current `turn/begin` are STICKY: they are replayed to
 * any listener that subscribes later.
 *
 * Online play made this necessary and exposed the bug. The lobby lives in the
 * page and subscribes first, so it receives `match/start` and only then builds
 * the Phaser scene. The scene subscribed afterwards, by which point the event
 * was long gone — so it never learned the match state and rendered an empty
 * board forever. Replaying the events that describe "where we are now", rather
 * than only "what just happened", removes the ordering trap entirely.
 */
export class Emitter {
  private listeners = new Set<(e: MatchEvent) => void>();
  private sticky = new Map<string, MatchEvent>();

  on(fn: (e: MatchEvent) => void): () => void {
    this.listeners.add(fn);
    // Deliver current state to the new subscriber, start before turn.
    const start = this.sticky.get('match/start');
    if (start) fn(start);
    const turn = this.sticky.get('turn/begin');
    if (turn) fn(turn);
    return () => this.listeners.delete(fn);
  }

  emit(e: MatchEvent): void {
    if (e.t === 'match/start') {
      this.sticky.set('match/start', e);
      this.sticky.delete('turn/begin');
    } else if (e.t === 'turn/begin') {
      this.sticky.set('turn/begin', e);
    } else if (e.t === 'match/end') {
      this.sticky.clear();
    }
    for (const fn of [...this.listeners]) fn(e);
  }

  clear(): void {
    this.listeners.clear();
    this.sticky.clear();
  }
}
