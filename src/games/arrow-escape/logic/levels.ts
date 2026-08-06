import { COLS, ROWS, TILE } from './constants';
import type { LevelDef, ParsedLevel, Coin, Obstacle } from './types';

/**
 * Levels 1-5 are the originals, preserved exactly. 6-10 are new and use the
 * same authoring format, which turned out to be a genuinely good one: a map is
 * readable at a glance in source, and a patrol is six numbers.
 *
 * Map legend: `#` wall  `.` floor  `S` start  `G` goal  `o` coin
 * Every row must be exactly COLS chars, and there must be ROWS rows.
 * (levels.test.ts asserts this, so a miscounted row fails the build rather
 * than shipping an unplayable level.)
 */
export const LEVELS: readonly LevelDef[] = [
  {
    name: 'Warm Up',
    map: [
      '####################',
      '#S.................#',
      '#..................#',
      '#..................#',
      '#..................#',
      '#..................#',
      '#..................#',
      '#..................#',
      '#..................#',
      '#..................#',
      '#.................G#',
      '####################',
    ],
    obstacles: [
      { x: 5, y: 1, axis: 'y', dist: 9, speed: 0.28, phase: 0 },
      { x: 8, y: 1, axis: 'y', dist: 9, speed: 0.28, phase: 1.0 },
      { x: 11, y: 1, axis: 'y', dist: 9, speed: 0.28, phase: 0.5 },
      { x: 14, y: 1, axis: 'y', dist: 9, speed: 0.28, phase: 1.5 },
    ],
  },
  {
    name: 'Crossfire',
    map: [
      '####################',
      '#S.................#',
      '#..................#',
      '#..................#',
      '#..................#',
      '#..................#',
      '#..................#',
      '#..................#',
      '#..................#',
      '#..................#',
      '#.................G#',
      '####################',
    ],
    obstacles: [
      { x: 1, y: 2, axis: 'x', dist: 17, speed: 0.24, phase: 0 },
      { x: 1, y: 4, axis: 'x', dist: 17, speed: 0.24, phase: 1.0 },
      { x: 1, y: 6, axis: 'x', dist: 17, speed: 0.24, phase: 0 },
      { x: 1, y: 8, axis: 'x', dist: 17, speed: 0.24, phase: 1.0 },
      { x: 6, y: 1, axis: 'y', dist: 9, speed: 0.3, phase: 0.7 },
      { x: 13, y: 1, axis: 'y', dist: 9, speed: 0.3, phase: 1.7 },
    ],
  },
  {
    name: 'Serpentine',
    map: [
      '####################',
      '#S.................#',
      '#..................#',
      '#..................#',
      '#################..#',
      '#..................#',
      '#..................#',
      '#..................#',
      '#..#################',
      '#..................#',
      '#.................G#',
      '####################',
    ],
    obstacles: [
      { x: 3, y: 2, axis: 'x', dist: 14, speed: 0.26, phase: 0 },
      { x: 3, y: 3, axis: 'x', dist: 14, speed: 0.26, phase: 1.0 },
      { x: 3, y: 6, axis: 'x', dist: 14, speed: 0.3, phase: 0.4 },
      { x: 3, y: 7, axis: 'x', dist: 14, speed: 0.3, phase: 1.4 },
      { x: 4, y: 9, axis: 'x', dist: 13, speed: 0.28, phase: 0.9 },
      { x: 4, y: 10, axis: 'x', dist: 13, speed: 0.28, phase: 1.9 },
      { x: 17, y: 1, axis: 'y', dist: 3, speed: 0.55, phase: 0 },
    ],
  },
  {
    name: 'Toll Road',
    map: [
      '####################',
      '#o.......##.......o#',
      '#........##........#',
      '#........##........#',
      '#..................#',
      '#........S.........#',
      '#........G.........#',
      '#..................#',
      '#........##........#',
      '#........##........#',
      '#o.......##.......o#',
      '####################',
    ],
    obstacles: [
      { x: 1, y: 4, axis: 'x', dist: 17, speed: 0.3, phase: 0 },
      { x: 1, y: 7, axis: 'x', dist: 17, speed: 0.3, phase: 1.0 },
      { x: 4, y: 1, axis: 'y', dist: 9, speed: 0.26, phase: 0.5 },
      { x: 6, y: 1, axis: 'y', dist: 9, speed: 0.26, phase: 1.5 },
      { x: 13, y: 1, axis: 'y', dist: 9, speed: 0.26, phase: 0.5 },
      { x: 15, y: 1, axis: 'y', dist: 9, speed: 0.26, phase: 1.5 },
    ],
  },
  {
    name: 'The Gauntlet',
    map: [
      '####################',
      '#S...#........#....#',
      '#....#........#....#',
      '#....#........#....#',
      '#....#...oo...#....#',
      '#..................#',
      '#..................#',
      '#....#........#....#',
      '#....#...oo...#....#',
      '#....#........#....#',
      '#....#........#...G#',
      '####################',
    ],
    obstacles: [
      { x: 2, y: 1, axis: 'y', dist: 9, speed: 0.42, phase: 0 },
      { x: 3, y: 1, axis: 'y', dist: 9, speed: 0.42, phase: 1.0 },
      { x: 16, y: 1, axis: 'y', dist: 9, speed: 0.42, phase: 0.5 },
      { x: 17, y: 1, axis: 'y', dist: 9, speed: 0.42, phase: 1.5 },
      { x: 6, y: 5, axis: 'x', dist: 8, speed: 0.45, phase: 0 },
      { x: 6, y: 6, axis: 'x', dist: 8, speed: 0.45, phase: 1.0 },
      { x: 7, y: 1, axis: 'y', dist: 9, speed: 0.34, phase: 0.3 },
      { x: 10, y: 1, axis: 'y', dist: 9, speed: 0.34, phase: 1.3 },
      { x: 12, y: 1, axis: 'y', dist: 9, speed: 0.34, phase: 0.8 },
    ],
  },

  /* ---------------- new levels ---------------- */

  {
    name: 'Pinball',
    map: [
      '####################',
      '#S...............o.#',
      '#..................#',
      '#....##......##....#',
      '#....##......##....#',
      '#..................#',
      '#..................#',
      '#....##......##....#',
      '#....##......##....#',
      '#..................#',
      '#.o...............G#',
      '####################',
    ],
    obstacles: [
      { x: 1, y: 2, axis: 'x', dist: 17, speed: 0.34, phase: 0 },
      { x: 1, y: 5, axis: 'x', dist: 17, speed: 0.38, phase: 1.0 },
      { x: 1, y: 6, axis: 'x', dist: 17, speed: 0.38, phase: 0.2 },
      { x: 1, y: 9, axis: 'x', dist: 17, speed: 0.34, phase: 1.4 },
      { x: 9, y: 1, axis: 'y', dist: 9, speed: 0.4, phase: 0.6 },
      { x: 10, y: 1, axis: 'y', dist: 9, speed: 0.4, phase: 1.6 },
    ],
  },
  {
    name: 'Switchback',
    map: [
      '####################',
      '#S.................#',
      '###############.####',
      '#..................#',
      '####.###############',
      '#..................#',
      '###############.####',
      '#........o.........#',
      '####.###############',
      '#..................#',
      '#.................G#',
      '####################',
    ],
    obstacles: [
      { x: 1, y: 1, axis: 'x', dist: 13, speed: 0.4, phase: 0 },
      { x: 1, y: 3, axis: 'x', dist: 17, speed: 0.36, phase: 0.8 },
      { x: 1, y: 5, axis: 'x', dist: 17, speed: 0.36, phase: 1.6 },
      { x: 1, y: 7, axis: 'x', dist: 17, speed: 0.36, phase: 0.4 },
      { x: 1, y: 9, axis: 'x', dist: 17, speed: 0.36, phase: 1.2 },
      { x: 15, y: 9, axis: 'x', dist: 3, speed: 0.6, phase: 0 },
    ],
  },
  {
    name: 'The Vault',
    map: [
      '####################',
      '#S.................#',
      '#..####.....####...#',
      '#..#o.........o#...#',
      '#..#..........#....#',
      '#..............#...#',
      '#...#..........#...#',
      '#...#o........o#...#',
      '#...####....####...#',
      '#..................#',
      '#.................G#',
      '####################',
    ],
    obstacles: [
      { x: 8, y: 1, axis: 'y', dist: 9, speed: 0.33, phase: 0 },
      { x: 11, y: 1, axis: 'y', dist: 9, speed: 0.33, phase: 1.0 },
      { x: 1, y: 9, axis: 'x', dist: 17, speed: 0.4, phase: 0.5 },
      { x: 1, y: 1, axis: 'x', dist: 17, speed: 0.4, phase: 1.5 },
      { x: 5, y: 4, axis: 'x', dist: 9, speed: 0.5, phase: 0.3 },
      { x: 5, y: 6, axis: 'x', dist: 9, speed: 0.5, phase: 1.3 },
    ],
  },
  {
    name: 'Crossroads',
    map: [
      '####################',
      '#S.......#.......o.#',
      '#........#.........#',
      '#........#.........#',
      '#........#.........#',
      '#..................#',
      '#..................#',
      '#........#.........#',
      '#........#.........#',
      '#........#.........#',
      '#.o......#........G#',
      '####################',
    ],
    obstacles: [
      { x: 1, y: 5, axis: 'x', dist: 17, speed: 0.46, phase: 0 },
      { x: 1, y: 6, axis: 'x', dist: 17, speed: 0.46, phase: 1.0 },
      { x: 4, y: 1, axis: 'y', dist: 9, speed: 0.38, phase: 0.2 },
      { x: 6, y: 1, axis: 'y', dist: 9, speed: 0.38, phase: 1.2 },
      { x: 13, y: 1, axis: 'y', dist: 9, speed: 0.38, phase: 0.7 },
      { x: 16, y: 1, axis: 'y', dist: 9, speed: 0.38, phase: 1.7 },
      { x: 10, y: 5, axis: 'x', dist: 8, speed: 0.55, phase: 0.5 },
    ],
  },
  {
    name: 'Last Run',
    map: [
      '####################',
      '#S..#....o....#....#',
      '#...#.........#....#',
      '#...#.........#....#',
      '#.................o#',
      '#..................#',
      '#..................#',
      '#o.................#',
      '#....#.........#...#',
      '#....#.........#...#',
      '#....#....o....#..G#',
      '####################',
    ],
    obstacles: [
      { x: 1, y: 4, axis: 'x', dist: 17, speed: 0.5, phase: 0 },
      { x: 1, y: 5, axis: 'x', dist: 17, speed: 0.5, phase: 1.0 },
      { x: 1, y: 6, axis: 'x', dist: 17, speed: 0.5, phase: 0.5 },
      { x: 1, y: 7, axis: 'x', dist: 17, speed: 0.5, phase: 1.5 },
      { x: 7, y: 1, axis: 'y', dist: 9, speed: 0.44, phase: 0.3 },
      { x: 9, y: 1, axis: 'y', dist: 9, speed: 0.44, phase: 1.3 },
      { x: 11, y: 1, axis: 'y', dist: 9, speed: 0.44, phase: 0.8 },
      { x: 2, y: 1, axis: 'y', dist: 9, speed: 0.6, phase: 1.1 },
      { x: 17, y: 1, axis: 'y', dist: 9, speed: 0.6, phase: 0.1 },
    ],
  },
];

export function parseLevel(def: LevelDef): ParsedLevel {
  const coins: Coin[] = [];
  let start = { x: TILE * 1.5, y: TILE * 1.5 };
  let goal: ParsedLevel['goal'] = null;

  for (let r = 0; r < ROWS; r++) {
    const row = def.map[r] ?? '';
    for (let c = 0; c < COLS; c++) {
      const ch = row[c];
      const cx = c * TILE + TILE / 2;
      const cy = r * TILE + TILE / 2;
      if (ch === 'S') start = { x: cx, y: cy };
      else if (ch === 'G') goal = { x: cx, y: cy };
      else if (ch === 'o') coins.push({ x: cx, y: cy, taken: false });
    }
  }

  return {
    map: def.map,
    start,
    goal,
    coins,
    blocks: def.obstacles.map((o): Obstacle => ({ ...o })),
  };
}
