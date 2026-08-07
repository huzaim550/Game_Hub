import {
  GRAVITY,
  GROUND_Y,
  HP_MAX,
  TURN_MS,
  WIND_MAX,
  WORLD_W,
  ANGLE_MIN,
  ANGLE_MAX,
  POWER_MIN,
  POWER_MAX,
} from './constants';
import { simulateShot } from './physics';
import type {
  EndReason,
  MatchConfig,
  MatchState,
  Seat,
  ShotInput,
  ShotResult,
} from './types';

/** Deterministic hash, also used for the desync check. */
export function fnv1a(...nums: number[]): number {
  let h = 2166136261 >>> 0;
  for (const n of nums) {
    const v = Math.round(n) >>> 0;
    for (let i = 0; i < 4; i++) {
      h ^= (v >>> (i * 8)) & 255;
      h = Math.imul(h, 16777619) >>> 0;
    }
  }
  return h >>> 0;
}

/**
 * Wind is DERIVED from (seed, turn) rather than transmitted.
 *
 * Both sides can compute it, so it costs zero bytes per turn and cannot drift.
 */
export function windFor(seed: number, turn: number, windMax: number): number {
  const h = fnv1a(seed, turn * 2654435761);
  // Map to [-1, 1] then curve it so gentle winds are more common than gales.
  const t = (h / 0xffffffff) * 2 - 1;
  return Math.round(Math.sign(t) * t * t * windMax);
}

export function defaultConfig(overrides: Partial<MatchConfig> = {}): MatchConfig {
  // 420, not 620. At the old spacing only ~4% of all aim/power combinations
  // could land a hit and none below 86% power, so duels devolved into both
  // players pulling max power and missing. Closer archers make the power dial
  // meaningful and the angle window forgiving enough to actually learn.
  const distance = overrides.distance ?? 420;
  return {
    distance,
    groundY: GROUND_Y,
    gravity: GRAVITY,
    windMax: WIND_MAX,
    hpMax: HP_MAX,
    turnMs: TURN_MS,
    obstacles: overrides.obstacles ?? [],
    ...overrides,
  };
}

export function initMatch(seed: number, overrides: Partial<MatchConfig> = {}): MatchState {
  const config = defaultConfig(overrides);
  const leftX = (WORLD_W - config.distance) / 2;

  return {
    config,
    seed,
    turn: 0,
    active: 0,
    archers: [
      { x: leftX, y: config.groundY, hp: config.hpMax, facing: 1 },
      { x: leftX + config.distance, y: config.groundY, hp: config.hpMax, facing: -1 },
    ],
    wind: windFor(seed, 0, config.windMax),
    over: null,
  };
}

export function isValidShot(shot: ShotInput): boolean {
  return (
    Number.isInteger(shot.angle) &&
    Number.isInteger(shot.power) &&
    shot.angle >= ANGLE_MIN &&
    shot.angle <= ANGLE_MAX &&
    shot.power >= POWER_MIN &&
    shot.power <= POWER_MAX
  );
}

export interface AppliedShot {
  state: MatchState;
  result: ShotResult;
}

/**
 * Resolve one shot. Pure: the input state is never mutated, so the caller can
 * keep the previous state for replay or rollback.
 */
export function applyShot(state: MatchState, shot: ShotInput): AppliedShot {
  const next = cloneState(state);
  if (next.over) return { state: next, result: { path: [], impact: { x: 0, y: 0 }, steps: 0, hit: null } };

  const shooter = next.active;
  const result = simulateShot(next, shooter, shot);

  if (result.hit) {
    const victim = next.archers[result.hit.target];
    victim.hp = Math.max(0, victim.hp - result.hit.damage);
    if (victim.hp <= 0) {
      next.over = { winner: shooter, reason: 'defeat' };
    }
  }

  if (!next.over) {
    next.turn++;
    next.active = shooter === 0 ? 1 : 0;
    next.wind = windFor(next.seed, next.turn, next.config.windMax);
  }

  return { state: next, result };
}

/** Skip the active player's turn without firing. Used when a turn clock expires. */
export function applySkip(state: MatchState): MatchState {
  const next = cloneState(state);
  if (next.over) return next;
  next.turn++;
  next.active = next.active === 0 ? 1 : 0;
  next.wind = windFor(next.seed, next.turn, next.config.windMax);
  return next;
}

export function applyEnd(state: MatchState, winner: Seat | null, reason: EndReason): MatchState {
  const next = cloneState(state);
  if (!next.over) next.over = { winner, reason };
  return next;
}

/**
 * Cheap fingerprint of everything both sides must agree on. Sent with each
 * turn/begin; a mismatch means someone dropped a message, and the client asks
 * for a full snapshot rather than quietly diverging.
 */
export function stateHash(state: MatchState): number {
  return fnv1a(
    state.turn,
    state.active,
    state.archers[0].hp,
    state.archers[1].hp,
    state.wind * 100,
    state.seed,
  );
}

export function cloneState(s: MatchState): MatchState {
  return {
    config: { ...s.config, obstacles: s.config.obstacles.map((o) => ({ ...o })) },
    seed: s.seed,
    turn: s.turn,
    active: s.active,
    archers: [{ ...s.archers[0] }, { ...s.archers[1] }],
    wind: s.wind,
    over: s.over ? { ...s.over } : null,
  };
}
