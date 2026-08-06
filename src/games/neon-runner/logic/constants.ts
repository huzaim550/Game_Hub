export const CELL = 50;
export const ROWS = 9;
export const WORLD_W = 800;
export const WORLD_H = ROWS * CELL; // 450

/** Row index of the ground line. */
export const GROUND_ROW = 8;

/** Player sits at a fixed screen x; the world scrolls past. */
export const PLAYER_X = 200;
export const PLAYER_W = 26;
export const PLAYER_H = 34;

export const GRAVITY = 1800;
export const JUMP_V = -820;

/**
 * Airtime for a full jump. Every gap in every chunk must be crossable within
 * this at the chunk's declared minimum speed — that is what makes procedurally
 * assembled levels fair without needing a solver.
 */
export const AIR_TIME = (2 * Math.abs(JUMP_V)) / GRAVITY;

/**
 * How high a full jump actually reaches, v^2 / 2g.
 *
 * This number is the constraint the level pieces have to respect, and it was
 * previously not checked at all: platforms sat 200px up with lethal spikes
 * underneath, while a jump only climbs ~187px. The route simply did not exist —
 * which reads to a player as the game cheating, because it is.
 */
export const JUMP_HEIGHT = (JUMP_V * JUMP_V) / (2 * GRAVITY);

/** Highest row a player can land on, given JUMP_HEIGHT above the ground row. */
export const HIGHEST_REACHABLE_ROW = GROUND_ROW - Math.floor(JUMP_HEIGHT / CELL);

/** Releasing early cuts the rise, giving fine height control. */
export const JUMP_CUT = 0.45;

/** Forgiveness windows. These three numbers are most of how a runner feels. */
export const COYOTE_MS = 100;
export const JUMP_BUFFER_MS = 120;

export const DASH_VX = 240;
export const DASH_MS = 160;

export const SPEED_MIN = 280;
export const SPEED_MAX = 540;

/** Distance (px) over which speed ramps from min to max. */
export function speedFor(distance: number): number {
  return Math.min(SPEED_MAX, SPEED_MIN + distance / 45);
}

/** How far the player travels horizontally during one full jump at `speed`. */
export function jumpReach(speed: number): number {
  return speed * AIR_TIME;
}
