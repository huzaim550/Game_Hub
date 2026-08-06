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

/** Shared listener plumbing so each implementation doesn't repeat it. */
export class Emitter {
  private listeners = new Set<(e: MatchEvent) => void>();

  on(fn: (e: MatchEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(e: MatchEvent): void {
    for (const fn of [...this.listeners]) fn(e);
  }

  clear(): void {
    this.listeners.clear();
  }
}
