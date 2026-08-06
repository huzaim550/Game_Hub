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
export const JUMP_V = -720;

/**
 * Airtime for a full jump. Every gap in every chunk must be crossable within
 * this at the chunk's declared minimum speed — that is what makes procedurally
 * assembled levels fair without needing a solver.
 */
export const AIR_TIME = (2 * Math.abs(JUMP_V)) / GRAVITY; // 0.8s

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
