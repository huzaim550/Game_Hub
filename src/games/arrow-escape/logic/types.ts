export type Axis = 'x' | 'y';

/**
 * A patrolling block.
 *
 * Motion is a pure function of world time (see blocks.ts), not an integrated
 * velocity. That keeps every block perfectly reproducible: pausing is exact,
 * a ghost replay lines up frame for frame, and no amount of frame-rate drift
 * can desynchronise a patrol from where the level author intended it.
 */
export interface Obstacle {
  /** Tile coordinates of the patrol's starting end. */
  x: number;
  y: number;
  axis: Axis;
  /** Patrol length in tiles. */
  dist: number;
  /** Cycles per second. */
  speed: number;
  /** Offset into the cycle, so blocks in a row can alternate. */
  phase: number;
}

export interface LevelDef {
  name: string;
  /** ROWS strings of COLS chars. `#` wall, `.` floor, `S` start, `G` goal, `o` coin. */
  map: readonly string[];
  obstacles: readonly Obstacle[];
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface Coin extends Vec2 {
  taken: boolean;
}

export interface ParsedLevel {
  map: readonly string[];
  start: Vec2;
  goal: Vec2 | null;
  coins: Coin[];
  blocks: Obstacle[];
}
