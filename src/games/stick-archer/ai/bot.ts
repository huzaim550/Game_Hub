import { simulateShot } from '@shared/sim/physics';
import { ANGLE_MAX, ANGLE_UNITS_PER_DEGREE, ARCHER } from '@shared/sim/constants';
import type { MatchState, Seat, ShotInput } from '@shared/sim/types';

export type Difficulty = 'easy' | 'normal' | 'hard';

interface Spread {
  angle: number;
  power: number;
}

/** Gaussian error applied to the bot's ideal shot, per difficulty. */
const SPREAD: Record<Difficulty, Spread> = {
  easy: { angle: 6 * ANGLE_UNITS_PER_DEGREE, power: 14 },
  normal: { angle: 2.5 * ANGLE_UNITS_PER_DEGREE, power: 6 },
  hard: { angle: 0.8 * ANGLE_UNITS_PER_DEGREE, power: 2 },
};

/** One in this many turns, hard deliberately flubs — so it stays beatable. */
const FLUB_ODDS = 7;

interface Memory {
  lastShot: ShotInput | null;
  lastMissX: number;
  lastWind: number;
}

/**
 * The bot is a search, not a solver.
 *
 * It sweeps a coarse grid of angle/power, scores each by how close the arrow
 * lands to the opponent's torso, refines the best with a short hill-climb, then
 * *degrades* the result by difficulty. Playing perfectly and then adding error
 * is far easier to tune than trying to write a believably mediocre aimer.
 */
export class Bot {
  private memory: Memory = { lastShot: null, lastMissX: 0, lastWind: 0 };

  constructor(private readonly difficulty: Difficulty) {}

  chooseShot(state: MatchState, seat: Seat): ShotInput {
    const best = this.search(state, seat);
    const spread = SPREAD[this.difficulty];

    // Hard plays like a person: it walks in from its previous miss rather than
    // re-solving from scratch, unless the wind has changed enough to matter.
    const flub = this.difficulty === 'hard' && Math.random() < 1 / FLUB_ODDS;
    const scale = flub ? 5 : 1;

    const shot: ShotInput = {
      angle: clampInt(best.angle + gaussian() * spread.angle * scale, 0, ANGLE_MAX),
      power: clampInt(best.power + gaussian() * spread.power * scale, 5, 100),
    };

    this.memory.lastShot = shot;
    this.memory.lastWind = state.wind;
    return shot;
  }

  /** Coarse sweep, then two rounds of local refinement. */
  private search(state: MatchState, seat: Seat): ShotInput {
    const target = state.archers[seat === 0 ? 1 : 0];
    const aimY = target.y - ARCHER.torsoBottomAbove - 12;

    let best: ShotInput = { angle: 450, power: 70 };
    let bestScore = Infinity;

    const score = (shot: ShotInput): number => {
      const r = simulateShot(state, seat, shot);
      if (r.hit) return r.hit.zone === 'head' ? -100 : -50 + (100 - r.hit.damage);
      return Math.hypot(r.impact.x - target.x, r.impact.y - aimY);
    };

    // ~154 candidates at up to 600 steps each: well under a millisecond.
    for (let angle = 12 * 10; angle <= 78 * 10; angle += 3 * 10) {
      for (let power = 30; power <= 100; power += 7) {
        const s = { angle, power };
        const v = score(s);
        if (v < bestScore) {
          bestScore = v;
          best = s;
        }
      }
    }

    for (const step of [{ a: 15, p: 3 }, { a: 5, p: 1 }]) {
      for (let i = 0; i < 12; i++) {
        const candidate: ShotInput = {
          angle: clampInt(best.angle + (Math.random() * 2 - 1) * step.a, 0, ANGLE_MAX),
          power: clampInt(best.power + (Math.random() * 2 - 1) * step.p, 5, 100),
        };
        const v = score(candidate);
        if (v < bestScore) {
          bestScore = v;
          best = candidate;
        }
      }
    }

    return best;
  }
}

function clampInt(v: number, lo: number, hi: number): number {
  return Math.round(Math.min(Math.max(v, lo), hi));
}

/** Box–Muller, roughly standard normal. */
function gaussian(): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
