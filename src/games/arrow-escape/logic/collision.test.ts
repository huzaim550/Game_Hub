import { describe, it, expect } from 'vitest';
import { moveAxis, makeIsWall, insideWall } from './collision';
import { tri, blockPos } from './blocks';
import { TILE, PLAYER_SIZE, SPEED } from './constants';
import { LEVELS } from './levels';
import { mulberry32 } from '@core/rng';

const HALF = PLAYER_SIZE / 2;

/** An open room with a wall down column 5, from row 0 to row 11. */
const WALL_COL = 5;
const room = Array.from({ length: 12 }, (_, r) =>
  r === 0 || r === 11
    ? '#'.repeat(20)
    : `#${'.'.repeat(WALL_COL - 1)}#${'.'.repeat(20 - WALL_COL - 2)}#`,
);

const isWall = makeIsWall(room);

describe('moveAxis', () => {
  /** Walk in realistic per-step increments, the way the game actually calls it. */
  function walk(p: { x: number; y: number }, dx: number, dy: number, steps: number): void {
    for (let i = 0; i < steps; i++) moveAxis(p, dx, dy, HALF, isWall);
  }

  it('stops the player flush against a wall', () => {
    const p = { x: 3 * TILE, y: 5 * TILE };
    walk(p, 2, 0, 100);
    // Flush means the player's right edge sits exactly on the wall boundary.
    expect(p.x).toBeCloseTo(WALL_COL * TILE - HALF, 6);
  });

  /**
   * moveAxis resolves at the destination rather than sweeping the path, so it
   * relies on a step being much smaller than a tile. This pins that margin: if
   * someone raises SPEED or drops the fixed timestep, this fails loudly instead
   * of players falling through walls in one level out of ten.
   */
  it('is safe at the real per-step distance, and documents where it breaks', () => {
    const perStep = SPEED * (1 / 120);
    expect(perStep).toBeLessThan(TILE / 4);

    const ok = { x: 3 * TILE, y: 5 * TILE };
    walk(ok, perStep, 0, 200);
    expect(ok.x).toBeCloseTo(WALL_COL * TILE - HALF, 6);

    // Demonstrates the limitation rather than pretending it isn't there.
    const tunneled = { x: 3 * TILE, y: 5 * TILE };
    moveAxis(tunneled, 200, 0, HALF, isWall);
    expect(tunneled.x).toBe(3 * TILE + 200);
  });

  /**
   * THE REGRESSION TEST.
   *
   * With `floor()` instead of `ceil()-1` on the max edges, a player resting
   * flush against a wall reads as overlapping the wall tile. The next move
   * along the perpendicular axis then finds that phantom overlap and
   * "resolves" it — teleporting the player across the map. The original code
   * carried a comment explaining this fix; this test is that comment made
   * executable.
   */
  it('does not fling the player when sliding along a wall it is flush against', () => {
    const p = { x: 3 * TILE, y: 5 * TILE };
    moveAxis(p, 200, 0, HALF, isWall); // press into the wall
    const restingX = p.x;

    for (let i = 0; i < 40; i++) {
      moveAxis(p, 0, 2, HALF, isWall); // now slide downward along it
      expect(p.x).toBeCloseTo(restingX, 6);
    }
  });

  it('resolves against the nearest wall regardless of scan order', () => {
    // A one-tile-wide corridor: pushing right must not pop through to the left.
    const corridor = Array.from({ length: 12 }, (_, r) =>
      r === 0 || r === 11 ? '#'.repeat(20) : `#${'.'.repeat(18)}#`,
    );
    const w = makeIsWall(corridor);
    const p = { x: 10 * TILE, y: 5 * TILE };
    for (let i = 0; i < 500; i++) moveAxis(p, 2, 0, HALF, w);
    expect(p.x).toBeCloseTo(19 * TILE - HALF, 6);
  });

  it('never leaves the player inside a wall, under random input', () => {
    const rng = mulberry32(12345);
    for (const level of LEVELS) {
      const w = makeIsWall(level.map);
      const p = { x: 1.5 * TILE, y: 1.5 * TILE };
      for (let i = 0; i < 2000; i++) {
        const dx = (rng() - 0.5) * 12;
        const dy = (rng() - 0.5) * 12;
        moveAxis(p, dx, 0, HALF, w);
        moveAxis(p, 0, dy, HALF, w);
        expect(insideWall(p, HALF, w)).toBe(false);
      }
    }
  });
});

describe('tri', () => {
  it('is a triangle wave over 0..1 with period 2', () => {
    expect(tri(0)).toBeCloseTo(0);
    expect(tri(0.5)).toBeCloseTo(0.5);
    expect(tri(1)).toBeCloseTo(1);
    expect(tri(1.5)).toBeCloseTo(0.5);
    expect(tri(2)).toBeCloseTo(0);
  });

  it('handles negative input without going out of range', () => {
    for (let u = -10; u <= 10; u += 0.13) {
      const v = tri(u);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});

describe('blockPos', () => {
  const b = { x: 2, y: 3, axis: 'x' as const, dist: 5, speed: 0.5, phase: 0 };

  it('is a pure function of time', () => {
    expect(blockPos(b, 1.234)).toEqual(blockPos(b, 1.234));
  });

  it('stays within its patrol span', () => {
    const min = 2 * TILE + TILE / 2;
    const max = min + 5 * TILE;
    for (let t = 0; t < 20; t += 0.017) {
      const p = blockPos(b, t);
      expect(p.x).toBeGreaterThanOrEqual(min - 1e-9);
      expect(p.x).toBeLessThanOrEqual(max + 1e-9);
      expect(p.y).toBeCloseTo(3 * TILE + TILE / 2);
    }
  });

  it('moves along y when the axis is y', () => {
    const v = { ...b, axis: 'y' as const };
    const p = blockPos(v, 1);
    expect(p.x).toBeCloseTo(2 * TILE + TILE / 2);
    expect(p.y).not.toBeCloseTo(3 * TILE + TILE / 2);
  });
});
