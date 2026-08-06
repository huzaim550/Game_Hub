import type { MatchState, Seat, ShotInput, ShotResult, EndReason } from './sim/types';

/**
 * The wire protocol, imported by BOTH the browser and the Node server.
 *
 * One repo, one set of types, no publishing step — and a breaking change fails
 * the build on both sides at once, which is the entire reason to share it.
 */

export const PROTOCOL_VERSION = 1;

export const WS_PATH = '/ws';

/** Heartbeat: server pings this often; a socket that misses one is dropped. */
export const PING_INTERVAL_MS = 25_000;

/** How long a room is held open for a disconnected player before they forfeit. */
export const RECONNECT_GRACE_MS = 45_000;

/** Room codes avoid O/0 and I/1/L, which people reliably mistype. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 4;

export type ClientMessage =
  | { t: 'room/create'; name: string; v: number }
  | { t: 'room/join'; code: string; name: string; v: number }
  | { t: 'room/rejoin'; code: string; token: string; v: number }
  | { t: 'shot/fire'; turn: number; shot: ShotInput }
  | { t: 'sync/request' }
  | { t: 'forfeit' }
  | { t: 'rematch' }
  | { t: 'pong' };

export type ServerMessage =
  | { t: 'room/created'; code: string; token: string }
  | { t: 'room/waiting'; code: string }
  | { t: 'match/start'; state: MatchState; you: Seat; names: [string, string]; token: string }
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
  | { t: 'error'; code: ErrorCode; message: string }
  | { t: 'ping' };

export type ErrorCode =
  | 'bad_message'
  | 'bad_version'
  | 'room_not_found'
  | 'room_full'
  | 'room_in_progress'
  | 'not_your_turn'
  | 'invalid_shot'
  | 'rejoin_failed';

export function encode(m: ClientMessage | ServerMessage): string {
  return JSON.stringify(m);
}

/**
 * Returns null on anything malformed rather than throwing — a peer sending
 * garbage should never be able to take the server down.
 */
export function decode<T extends ClientMessage | ServerMessage>(raw: string): T | null {
  try {
    const v: unknown = JSON.parse(raw);
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return null;
    if (typeof (v as { t?: unknown }).t !== 'string') return null;
    return v as T;
  } catch {
    return null;
  }
}

/**
 * Clean up a typed or pasted room code.
 *
 * The alphabet already excludes every confusable character (no I/1/L, no O/0),
 * so there is nothing to remap — anything outside it is simply noise from a
 * paste and gets dropped.
 */
export function normaliseCode(input: string): string {
  return input
    .toUpperCase()
    .split('')
    .filter((ch) => CODE_ALPHABET.includes(ch))
    .join('')
    .slice(0, CODE_LENGTH);
}

export function isValidCode(code: string): boolean {
  return code.length === CODE_LENGTH && normaliseCode(code) === code;
}
