import { describe, it, expect } from 'vitest';
import { LEVELS, parseLevel } from './levels';
import { COLS, ROWS } from './constants';
import { makeIsWall } from './collision';

/**
 * Maps are hand-authored ASCII, so a miscounted row is an easy mistake and an
 * invisible one — the level would just render with a hole in the wall or an
 * unreachable goal. These assertions make that a failing test instead.
 */
describe('level data', () => {
  it.each(LEVELS.map((l, i) => [i + 1, l.name, l] as const))(
    'level %i (%s) has well-formed geometry',
    (_n, _name, level) => {
      expect(level.map).toHaveLength(ROWS);
      for (const row of level.map) {
        expect(row).toHaveLength(COLS);
        expect(row).toMatch(/^[#.SGo]+$/);
      }

      const flat = level.map.join('');
      expect(flat.split('S')).toHaveLength(2); // exactly one start
      expect(flat.split('G')).toHaveLength(2); // exactly one goal
    },
  );

  it.each(LEVELS.map((l, i) => [i + 1, l.name, l] as const))(
    'level %i (%s) is enclosed by walls',
    (_n, _name, level) => {
      const top = level.map[0] as string;
      const bottom = level.map[ROWS - 1] as string;
      expect(top).toBe('#'.repeat(COLS));
      expect(bottom).toBe('#'.repeat(COLS));
      for (const row of level.map) {
        expect(row[0]).toBe('#');
        expect(row[COLS - 1]).toBe('#');
      }
    },
  );

  it.each(LEVELS.map((l, i) => [i + 1, l.name, l] as const))(
    'level %i (%s) keeps every patrol inside the map',
    (_n, _name, level) => {
      for (const o of level.obstacles) {
        const endX = o.axis === 'x' ? o.x + o.dist : o.x;
        const endY = o.axis === 'y' ? o.y + o.dist : o.y;
        expect(o.x).toBeGreaterThanOrEqual(0);
        expect(o.y).toBeGreaterThanOrEqual(0);
        expect(endX).toBeLessThan(COLS);
        expect(endY).toBeLessThan(ROWS);
        expect(o.speed).toBeGreaterThan(0);
      }
    },
  );

  it.each(LEVELS.map((l, i) => [i + 1, l.name, l] as const))(
    'level %i (%s) does not spawn the player or goal inside a wall',
    (_n, _name, level) => {
      const parsed = parseLevel(level);
      const isWall = makeIsWall(level.map);
      const tileOf = (v: number) => Math.floor(v / 40);
      expect(isWall(tileOf(parsed.start.x), tileOf(parsed.start.y))).toBe(false);
      expect(parsed.goal).not.toBeNull();
      if (parsed.goal) {
        expect(isWall(tileOf(parsed.goal.x), tileOf(parsed.goal.y))).toBe(false);
      }
      for (const c of parsed.coins) {
        expect(isWall(tileOf(c.x), tileOf(c.y))).toBe(false);
      }
    },
  );

  it('has at least the five original levels, in order', () => {
    expect(LEVELS.length).toBeGreaterThanOrEqual(5);
    expect(LEVELS.slice(0, 5).map((l) => l.name)).toEqual([
      'Warm Up',
      'Crossfire',
      'Serpentine',
      'Toll Road',
      'The Gauntlet',
    ]);
  });
});
