import { TILE } from './constants';
import type { Obstacle, Vec2 } from './types';

/**
 * Triangle wave over 0..1, so a block eases into a clean bounce at each end of
 * its patrol instead of snapping direction.
 */
export function tri(u: number): number {
  const f = ((u % 2) + 2) % 2;
  return f < 1 ? f : 2 - f;
}

/**
 * A block's position is derived purely from world time — it holds no state of
 * its own. That is what makes pausing exact and replays reproducible.
 */
export function blockPos(b: Obstacle, time: number): Vec2 {
  const t = tri(time * b.speed * 2 + b.phase);
  const cx = b.x * TILE + TILE / 2;
  const cy = b.y * TILE + TILE / 2;
  return b.axis === 'x'
    ? { x: cx + t * b.dist * TILE, y: cy }
    : { x: cx, y: cy + t * b.dist * TILE };
}
