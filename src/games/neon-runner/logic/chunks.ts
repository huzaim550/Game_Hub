import { type Rng, randInt } from '@core/rng';
import { ROWS, SPEED_MIN, SPEED_MAX, HIGHEST_REACHABLE_ROW } from './constants';

/**
 * Hand-authored level chunks, assembled at run time.
 *
 * Fully random obstacle placement in an endless runner eventually produces
 * something unclearable, and the player reads that as the game cheating. So the
 * pieces are authored, each tagged with the entry-speed window in which it is
 * clearable, and only pieces valid at the current speed get picked.
 *
 * Every piece here respects two hard limits, both checked by chunks.test.ts:
 *
 *   - Nothing landable sits above row HIGHEST_REACHABLE_ROW. A jump climbs
 *     ~187px; an earlier version placed platforms 200px up with lethal spikes
 *     underneath, so the only safe route did not physically exist.
 *   - No ground gap or run of spikes is wider than a jump at the piece's own
 *     minimum speed.
 *
 * Legend per row (ROWS rows tall, bottom row is the ground line):
 *   `.` empty   `#` solid ground   `^` spike (lethal)   `o` coin
 *   `=` thin floating platform
 */
export interface Chunk {
  id: string;
  rows: readonly string[];
  /** Lowest entry speed at which this is fair. */
  minSpeed: number;
  /** Highest entry speed at which this is still readable. */
  maxSpeed: number;
  difficulty: 1 | 2 | 3 | 4;
}

const G = '################'; // full ground, 16 cols

export const CHUNKS: readonly Chunk[] = [
  {
    id: 'flat',
    difficulty: 1,
    minSpeed: SPEED_MIN,
    maxSpeed: SPEED_MAX,
    rows: [
      '................',
      '................',
      '................',
      '................',
      '................',
      '..........o.....',
      '................',
      '................',
      G,
    ],
  },
  {
    id: 'first-spike',
    difficulty: 1,
    minSpeed: SPEED_MIN,
    maxSpeed: SPEED_MAX,
    rows: [
      '................',
      '................',
      '................',
      '................',
      '................',
      '.......o........',
      '................',
      '.......^........',
      G,
    ],
  },
  {
    id: 'small-gap',
    difficulty: 2,
    minSpeed: SPEED_MIN,
    maxSpeed: SPEED_MAX,
    rows: [
      '................',
      '................',
      '................',
      '................',
      '................',
      '......oo........',
      '................',
      '................',
      '######..########',
    ],
  },
  {
    id: 'twin-spikes',
    difficulty: 2,
    minSpeed: SPEED_MIN,
    maxSpeed: SPEED_MAX,
    rows: [
      '................',
      '................',
      '................',
      '................',
      '.....o....o.....',
      '................',
      '................',
      '.....^....^.....',
      G,
    ],
  },
  {
    id: 'ledge',
    difficulty: 2,
    minSpeed: SPEED_MIN,
    maxSpeed: SPEED_MAX,
    rows: [
      '................',
      '................',
      '................',
      '................',
      '................',
      '.........ooo....',
      '........=====...',
      '................',
      G,
    ],
  },
  {
    id: 'double-gap',
    difficulty: 3,
    minSpeed: 320,
    maxSpeed: SPEED_MAX,
    rows: [
      '................',
      '................',
      '................',
      '................',
      '...o.......o....',
      '................',
      '................',
      '................',
      '####...####...##',
    ],
  },
  {
    id: 'spike-run',
    difficulty: 3,
    minSpeed: 320,
    maxSpeed: SPEED_MAX,
    rows: [
      '................',
      '................',
      '................',
      '................',
      '......ooo.......',
      '................',
      '................',
      '....^..^..^.....',
      G,
    ],
  },
  {
    id: 'high-road',
    difficulty: 3,
    minSpeed: 320,
    maxSpeed: SPEED_MAX,
    rows: [
      '................',
      '................',
      '................',
      '................',
      '.....ooooo......',
      '....=======.....',
      '................',
      '.....^^^........',
      G,
    ],
  },
  {
    id: 'gap-and-spike',
    difficulty: 4,
    minSpeed: 360,
    maxSpeed: SPEED_MAX,
    rows: [
      '................',
      '................',
      '................',
      '................',
      '.....o.....o....',
      '................',
      '................',
      '...........^....',
      '#####...########',
    ],
  },
  {
    id: 'staircase',
    difficulty: 4,
    minSpeed: 360,
    maxSpeed: SPEED_MAX,
    rows: [
      '................',
      '................',
      '................',
      '................',
      '.........ooo....',
      '.........====...',
      '.....===........',
      '................',
      G,
    ],
  },
];

/** Difficulty ceiling rises with distance, so the opening is never brutal. */
export function maxDifficultyFor(distance: number): number {
  if (distance < 900) return 1;
  if (distance < 2200) return 2;
  if (distance < 4200) return 3;
  return 4;
}

/**
 * Choose the next chunk.
 *
 * Filters to pieces that are fair at the current speed and difficulty, and
 * avoids repeating anything from the last few, which is what stops an endless
 * runner from feeling like a loop.
 */
export function pickChunk(
  rng: Rng,
  distance: number,
  speed: number,
  recent: readonly string[],
): Chunk {
  const ceiling = maxDifficultyFor(distance);

  const eligible = CHUNKS.filter(
    (c) =>
      c.difficulty <= ceiling &&
      speed >= c.minSpeed &&
      speed <= c.maxSpeed &&
      !recent.includes(c.id),
  );

  // Relax the no-repeat rule before ever relaxing fairness.
  const pool =
    eligible.length > 0
      ? eligible
      : CHUNKS.filter((c) => c.difficulty <= ceiling && speed >= c.minSpeed);

  return (pool[randInt(rng, pool.length)] ?? CHUNKS[0]) as Chunk;
}

export function chunkWidth(c: Chunk): number {
  return (c.rows[0] ?? '').length;
}

/** Ground-line gaps as [startCol, endColExclusive] pairs. */
export function gapsOf(c: Chunk): [number, number][] {
  return runsOf(c.rows[ROWS - 1] ?? '', (ch) => ch !== '#');
}

/** Runs of lethal spikes on a given row. */
export function spikeRunsOf(c: Chunk, row: number): [number, number][] {
  return runsOf(c.rows[row] ?? '', (ch) => ch === '^');
}

/** Every row index that holds a floating platform. */
export function platformRows(c: Chunk): number[] {
  const rows: number[] = [];
  c.rows.forEach((row, i) => {
    if (row.includes('=')) rows.push(i);
  });
  return rows;
}

/** True if any landable surface sits higher than a jump can reach. */
export function hasUnreachablePlatform(c: Chunk): boolean {
  return platformRows(c).some((r) => r < HIGHEST_REACHABLE_ROW);
}

function runsOf(row: string, match: (ch: string) => boolean): [number, number][] {
  const runs: [number, number][] = [];
  let start = -1;
  for (let i = 0; i <= row.length; i++) {
    const hit = i < row.length && match(row[i] as string);
    if (hit && start === -1) start = i;
    else if (!hit && start !== -1) {
      runs.push([start, i]);
      start = -1;
    }
  }
  return runs;
}
