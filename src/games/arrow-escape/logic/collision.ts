import { TILE, COLS, ROWS } from './constants';
import type { Vec2 } from './types';

export type IsWall = (col: number, row: number) => boolean;

export function makeIsWall(map: readonly string[]): IsWall {
  return (col, row) => {
    if (col < 0 || row < 0 || col >= COLS || row >= ROWS) return true;
    return map[row]?.[col] === '#';
  };
}

/**
 * Per-axis collision resolution. Call once for the x movement and once for y.
 *
 * NOT a swept test — it resolves against the tiles the box overlaps *after* the
 * move, so a single step longer than one tile will tunnel straight through a
 * wall. That is safe here because movement is SPEED (215 px/s) on a fixed
 * 1/120 s step, so a step is ~1.8px against a 40px tile — a 22x margin. Anything
 * that raises SPEED past ~4800 px/s, or moves this off the fixed timestep, has
 * to revisit it. There is a test pinning that margin.
 *
 * PRESERVED EXACTLY from the original implementation — including the
 * `Math.ceil(...) - 1` on the max edges, which is not a rounding preference but
 * a real bug fix. Max edges are exclusive: a box resting flush against a wall
 * has its edge exactly on the tile boundary, and `floor()` would report that
 * boundary tile as occupied. The next move along the *other* axis would then
 * find a spurious overlap and "resolve" it by flinging the player across the
 * map. There is a regression test for precisely this in collision.test.ts.
 */
export function moveAxis(p: Vec2, dx: number, dy: number, half: number, isWall: IsWall): void {
  p.x += dx;
  p.y += dy;

  const left = Math.floor((p.x - half) / TILE);
  const right = Math.ceil((p.x + half) / TILE) - 1;
  const top = Math.floor((p.y - half) / TILE);
  const bottom = Math.ceil((p.y + half) / TILE) - 1;

  // min/max so the nearest wall wins regardless of scan order.
  for (let r = top; r <= bottom; r++) {
    for (let c = left; c <= right; c++) {
      if (!isWall(c, r)) continue;
      if (dx > 0) p.x = Math.min(p.x, c * TILE - half);
      else if (dx < 0) p.x = Math.max(p.x, (c + 1) * TILE + half);
      else if (dy > 0) p.y = Math.min(p.y, r * TILE - half);
      else if (dy < 0) p.y = Math.max(p.y, (r + 1) * TILE + half);
    }
  }
}

/** True when the point is inside a wall tile. Used by tests to assert we never clip. */
export function insideWall(p: Vec2, half: number, isWall: IsWall): boolean {
  const left = Math.floor((p.x - half) / TILE);
  const right = Math.ceil((p.x + half) / TILE) - 1;
  const top = Math.floor((p.y - half) / TILE);
  const bottom = Math.ceil((p.y + half) / TILE) - 1;
  for (let r = top; r <= bottom; r++) {
    for (let c = left; c <= right; c++) {
      if (isWall(c, r)) return true;
    }
  }
  return false;
}

/** Axis-aligned box overlap, used for player/block and player/coin tests. */
export function overlaps(a: Vec2, aHalf: number, b: Vec2, bHalf: number): boolean {
  return (
    Math.abs(a.x - b.x) < aHalf + bHalf && Math.abs(a.y - b.y) < aHalf + bHalf
  );
}
