import { type Rng, randInt } from '@core/rng';
import { ROWS, SPEED_MIN, SPEED_MAX } from './constants';

/**
 * Hand-authored level chunks, assembled at run time.
 *
 * Fully random obstacle placement in an endless runner eventually produces
 * something unclearable, and the player reads that as the game cheating. So the
 * pieces are authored, each tagged with the entry-speed window in which it is
 * actually clearable, and only pieces valid at the current speed are picked.
 * chunks.test.ts checks every gap against the real jump arc, so an unfair chunk
 * fails the build rather than ruining someone's run.
 *
 * Legend per row (ROWS rows tall, bottom row is the ground line):
 *   `.` empty   `#` solid   `^` spike (lethal)   `o` coin   `=` floating platform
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
      '######...#######',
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
      '.........ooo....',
      '........=====...',
      '................',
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
      '.....ooooo......',
      '....=======.....',
      '................',
      '................',
      '.....^^^^^......',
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
      '..........^.....',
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
      '..........ooo...',
      '.........=====..',
      '.....===........',
      '................',
      '................',
      '########....####',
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
  const pool = eligible.length > 0
    ? eligible
    : CHUNKS.filter((c) => c.difficulty <= ceiling && speed >= c.minSpeed);

  return (pool[randInt(rng, pool.length)] ?? CHUNKS[0]) as Chunk;
}

export function chunkWidth(c: Chunk): number {
  return (c.rows[0] ?? '').length;
}

/** Ground-line gaps as [startCol, endColExclusive] pairs. */
export function gapsOf(c: Chunk): [number, number][] {
  const ground = c.rows[ROWS - 1] ?? '';
  const gaps: [number, number][] = [];
  let start = -1;
  for (let i = 0; i <= ground.length; i++) {
    const solid = ground[i] === '#';
    if (!solid && start === -1) start = i;
    else if (solid && start !== -1) {
      gaps.push([start, i]);
      start = -1;
    }
  }
  if (start !== -1) gaps.push([start, ground.length]);
  return gaps;
}
