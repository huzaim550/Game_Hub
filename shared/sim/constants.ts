/**
 * Simulation constants.
 *
 * This whole folder imports nothing — not Phaser, not the DOM, not Node. That
 * is deliberate: the exact same files run in the browser to animate the arrow
 * and on the server to decide what actually happened.
 */

export const WORLD_W = 960;
export const WORLD_H = 540;
export const GROUND_Y = 470;

export const FIXED_DT = 1 / 120;

/** Hard cap on flight length (~10s). Guarantees simulateShot always returns. */
export const MAX_STEPS = 1200;

export const GRAVITY = 900;
/**
 * Air drag. Quadratic, so it bites hardest at high speed.
 *
 * Was 0.0006, which combined with a 620px separation meant you needed 86% power
 * before a shot could physically reach the opponent at all — the entire lower
 * half of the power dial was dead, and almost nothing ever connected.
 */
export const DRAG = 0.00025;
export const LAUNCH_SPEED_MAX = 980;

export const HP_MAX = 100;
export const WIND_MAX = 120;

/** Seconds a player has to take their shot before the turn is skipped. */
export const TURN_MS = 30_000;

/**
 * Archer body metrics, in world units.
 *
 * Everything is expressed as height ABOVE THE FEET, because the archer's origin
 * is at ground level. Naming these as bands rather than offsets keeps the hit
 * zones readable — an earlier version mixed the two conventions and put the
 * torso where the legs were.
 */
export const ARCHER = {
  height: 74,
  headR: 9,
  /** Centre of the head, above the feet. */
  headCenterAbove: 65,
  /** Torso occupies [torsoBottomAbove, torsoTopAbove]. */
  torsoTopAbove: 56,
  torsoBottomAbove: 30,
  /** Half-width of the torso; arms extend a little further out. */
  bodyHalfW: 9,
  armReach: 16,
  /** Legs occupy [0, torsoBottomAbove], this wide either side. */
  legSpread: 13,
} as const;

/**
 * Inputs are quantised before they ever cross the wire: angle in tenths of a
 * degree, power as a whole percent. Nothing float-shaped travels between
 * client and server, so there is nothing to disagree about at the protocol
 * layer and range validation on the server is trivial.
 */
export const ANGLE_UNITS_PER_DEGREE = 10;
export const ANGLE_MIN = 0;
export const ANGLE_MAX = 90 * ANGLE_UNITS_PER_DEGREE; // 900
export const POWER_MIN = 0;
export const POWER_MAX = 100;
