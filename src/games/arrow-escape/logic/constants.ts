export const TILE = 40;
export const COLS = 20;
export const ROWS = 12;

export const WORLD_W = COLS * TILE; // 800
export const WORLD_H = ROWS * TILE; // 480

export const PLAYER_SIZE = 21;
export const BLOCK_SIZE = 26;
export const SPEED = 215;

/**
 * Shrinks the lethal hitbox slightly. Deaths that look like a near-miss feel
 * cheap, so the collision box is a little smaller than the drawn sprite.
 */
export const COLLIDE_PAD = 3;

/** Seconds between dying and respawning. */
export const RESPAWN_DELAY = 0.45;
