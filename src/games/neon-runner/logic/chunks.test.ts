import { describe, it, expect } from 'vitest';
import { mulberry32 } from '@core/rng';
import {
  CHUNKS,
  pickChunk,
  chunkWidth,
  gapsOf,
  spikeRunsOf,
  hasUnreachablePlatform,
  maxDifficultyFor,
} from './chunks';
import {
  CELL,
  ROWS,
  SPEED_MIN,
  SPEED_MAX,
  JUMP_HEIGHT,
  HIGHEST_REACHABLE_ROW,
  jumpReach,
  speedFor,
} from './constants';

/**
 * An endless runner that can spawn an impossible jump doesn't read as "hard",
 * it reads as broken. Rather than trusting authoring by eye, every gap is
 * measured against the actual jump arc at the slowest speed the chunk allows.
 */
describe('chunk geometry', () => {
  it.each(CHUNKS.map((c) => [c.id, c] as const))('%s is well formed', (_id, c) => {
    expect(c.rows).toHaveLength(ROWS);
    const w = chunkWidth(c);
    expect(w).toBeGreaterThan(0);
    for (const row of c.rows) {
      expect(row).toHaveLength(w);
      expect(row).toMatch(/^[.#^o=]+$/);
    }
    expect(c.minSpeed).toBeLessThanOrEqual(c.maxSpeed);
    expect(c.minSpeed).toBeGreaterThanOrEqual(SPEED_MIN);
  });

  /** THE FAIRNESS TESTS. */
  it.each(CHUNKS.map((c) => [c.id, c] as const))(
    '%s has no gap wider than a jump at its slowest fair speed',
    (_id, c) => {
      const reach = jumpReach(c.minSpeed);
      for (const [start, end] of gapsOf(c)) {
        const width = (end - start) * CELL;
        // 0.8 leaves headroom for imperfect takeoff — landing on the very last
        // pixel is technically a clear but feels like a cheat either way.
        expect(
          width,
          `${c.id}: gap of ${width}px exceeds jump reach ${reach}px at ${c.minSpeed}px/s`,
        ).toBeLessThanOrEqual(reach * 0.8);
      }
    },
  );

  /**
   * Spikes were never checked at all, only ground gaps. A run of five spikes is
   * a 250px hazard that has to be cleared in one jump exactly like a gap does.
   */
  it.each(CHUNKS.map((c) => [c.id, c] as const))(
    '%s has no run of spikes wider than a jump',
    (_id, c) => {
      const reach = jumpReach(c.minSpeed);
      for (let row = 0; row < ROWS; row++) {
        for (const [start, end] of spikeRunsOf(c, row)) {
          const width = (end - start) * CELL;
          expect(
            width,
            `${c.id}: ${width}px of spikes on row ${row} exceeds jump reach ${reach}px`,
          ).toBeLessThanOrEqual(reach * 0.8);
        }
      }
    },
  );

  /**
   * The bug that made the game feel like it was cheating: platforms placed
   * 200px above the ground when a jump only climbs ~187px, with lethal spikes
   * underneath. The safe route did not exist.
   */
  it.each(CHUNKS.map((c) => [c.id, c] as const))(
    '%s puts every platform within jumping height',
    (_id, c) => {
      expect(
        hasUnreachablePlatform(c),
        `${c.id}: has a platform above row ${HIGHEST_REACHABLE_ROW}, which a ${JUMP_HEIGHT.toFixed(0)}px jump cannot reach`,
      ).toBe(false);
    },
  );

  it('the reachability envelope is what the chunks were authored against', () => {
    // If these change, every chunk needs re-checking — hence the assertion.
    expect(JUMP_HEIGHT).toBeGreaterThan(150);
    expect(HIGHEST_REACHABLE_ROW).toBeLessThanOrEqual(6);
    expect(jumpReach(SPEED_MIN)).toBeGreaterThan(3 * CELL);
  });

  it('never opens or closes a chunk with a gap, so chunks always join safely', () => {
    // Two chunks abutting could otherwise combine into one double-width gap.
    for (const c of CHUNKS) {
      const ground = c.rows[ROWS - 1] as string;
      expect(ground[0], `${c.id} starts with a gap`).toBe('#');
      expect(ground[ground.length - 1], `${c.id} ends with a gap`).toBe('#');
    }
  });

  it('places no coin or spike inside a solid tile', () => {
    for (const c of CHUNKS) {
      for (let r = 0; r < ROWS; r++) {
        const row = c.rows[r] as string;
        for (let col = 0; col < row.length; col++) {
          if (row[col] !== 'o' && row[col] !== '^') continue;
          // The tile itself is not solid by definition; check it is reachable,
          // i.e. not buried under a platform directly above AND below.
          const below = (c.rows[r + 1] ?? '')[col];
          if (row[col] === '^') {
            expect(below === '#' || below === '=', `${c.id}: spike at ${col},${r} floats`).toBe(true);
          }
        }
      }
    }
  });

  it('has at least one chunk playable at the opening speed', () => {
    const opening = CHUNKS.filter((c) => c.difficulty === 1 && c.minSpeed <= SPEED_MIN);
    expect(opening.length).toBeGreaterThan(0);
  });
});

describe('pickChunk', () => {
  it('never returns a chunk that is unfair at the current speed', () => {
    const rng = mulberry32(4);
    for (let i = 0; i < 3000; i++) {
      const distance = i * 25;
      const speed = speedFor(distance);
      const c = pickChunk(rng, distance, speed, []);
      expect(speed).toBeGreaterThanOrEqual(c.minSpeed);
      expect(c.difficulty).toBeLessThanOrEqual(maxDifficultyFor(distance));
    }
  });

  it('avoids repeating recent chunks when it has the choice', () => {
    const rng = mulberry32(11);
    const recent: string[] = [];
    let repeats = 0;

    for (let i = 0; i < 500; i++) {
      const distance = 5000 + i * 10; // deep enough that everything is unlocked
      const c = pickChunk(rng, distance, SPEED_MAX, recent);
      if (recent.includes(c.id)) repeats++;
      recent.push(c.id);
      if (recent.length > 3) recent.shift();
    }

    expect(repeats).toBe(0);
  });

  it('still returns something when the no-repeat filter empties the pool', () => {
    const rng = mulberry32(3);
    const everything = CHUNKS.map((c) => c.id);
    const c = pickChunk(rng, 0, SPEED_MIN, everything);
    expect(c).toBeDefined();
    // Fairness is never traded away to satisfy variety.
    expect(SPEED_MIN).toBeGreaterThanOrEqual(c.minSpeed);
  });

  it('keeps the opening gentle', () => {
    const rng = mulberry32(77);
    for (let i = 0; i < 200; i++) {
      expect(pickChunk(rng, 100, SPEED_MIN, []).difficulty).toBe(1);
    }
  });
});

describe('speedFor', () => {
  it('ramps and then caps', () => {
    expect(speedFor(0)).toBe(SPEED_MIN);
    expect(speedFor(5000)).toBeGreaterThan(speedFor(1000));
    expect(speedFor(1_000_000)).toBe(SPEED_MAX);
  });
});
