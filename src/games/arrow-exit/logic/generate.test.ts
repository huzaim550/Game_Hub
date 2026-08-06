import { describe, it, expect } from 'vitest';
import { mulberry32 } from '@core/rng';
import { generate, buildBoard } from './generate';
import { levelParams } from './params';
import { isSolvable, extractionOrder, blockerFor, occupancy } from './solve';
import { cellKey, inBounds, headOf, type Snake } from './types';

/**
 * The generator's solvability guarantee is the single most important property
 * in this game: an unsolvable board is unlosable *and* unwinnable, and the
 * player has no way to tell which. These tests verify it by actually extracting
 * every arrow — never by consulting `solutionRank`, which is just the
 * generator restating its own assumption.
 */

function allCells(snakes: readonly Snake[]): string[] {
  return snakes.flatMap((s) => s.cells.map(cellKey));
}

describe('generate', () => {
  it('is deterministic for a given seed', () => {
    const a = generate(7, 10, 1, 4, mulberry32(999));
    const b = generate(7, 10, 1, 4, mulberry32(999));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('produces different boards for different seeds', () => {
    const a = JSON.stringify(generate(7, 10, 1, 4, mulberry32(1)));
    const b = JSON.stringify(generate(7, 10, 1, 4, mulberry32(2)));
    expect(a).not.toBe(b);
  });

  it('always produces a solvable board across many seeds and levels', () => {
    for (let level = 1; level <= 30; level++) {
      const { size, count, minLen, maxLen } = levelParams(level);
      for (let seed = 0; seed < 40; seed++) {
        const snakes = generate(size, count, minLen, maxLen, mulberry32(seed));
        expect(
          isSolvable(snakes, size),
          `level ${level} seed ${seed} produced an unsolvable board`,
        ).toBe(true);
      }
    }
  });

  it('never overlaps two arrows', () => {
    for (let seed = 0; seed < 200; seed++) {
      const snakes = generate(8, 20, 1, 6, mulberry32(seed));
      const cells = allCells(snakes);
      expect(new Set(cells).size).toBe(cells.length);
    }
  });

  it('keeps every cell inside the board', () => {
    for (let seed = 0; seed < 100; seed++) {
      const size = 6;
      for (const s of generate(size, 12, 1, 5, mulberry32(seed))) {
        for (const cl of s.cells) expect(inBounds(cl, size)).toBe(true);
      }
    }
  });

  /**
   * THE HEAD INVARIANT.
   *
   * The final body segment must be directly behind the head along `dir`, so the
   * drawn arrowhead points exactly where the arrow will travel. Break this and
   * the game lies to the player about which way an arrow exits — which looks
   * like a broken puzzle, not a rendering bug.
   */
  it('keeps the last segment collinear with the exit direction', () => {
    for (let seed = 0; seed < 200; seed++) {
      for (const s of generate(8, 20, 1, 6, mulberry32(seed))) {
        if (s.cells.length < 2) continue;
        const head = headOf(s);
        const neck = s.cells[s.cells.length - 2];
        expect(neck).toBeDefined();
        expect(head.c - (neck as { c: number }).c).toBe(s.dir.dx);
        expect(head.r - (neck as { r: number }).r).toBe(s.dir.dy);
      }
    }
  });

  it('respects the requested length bounds', () => {
    for (let seed = 0; seed < 100; seed++) {
      for (const s of generate(8, 15, 1, 5, mulberry32(seed))) {
        expect(s.cells.length).toBeGreaterThanOrEqual(1);
        expect(s.cells.length).toBeLessThanOrEqual(5);
      }
    }
  });

  it('never exceeds the requested arrow count', () => {
    for (let seed = 0; seed < 50; seed++) {
      expect(generate(7, 9, 1, 4, mulberry32(seed)).length).toBeLessThanOrEqual(9);
    }
  });

  it('terminates on a board too small to fit the request', () => {
    // The 6000-iteration guard must stop this rather than spinning forever.
    const snakes = generate(3, 99, 3, 3, mulberry32(7));
    expect(snakes.length).toBeLessThan(99);
  });
});

describe('buildBoard', () => {
  it('is reproducible from (level, seed) — this is what makes resume faithful', () => {
    const a = buildBoard(9, 4242);
    const b = buildBoard(9, 4242);
    expect(JSON.stringify(a.snakes)).toBe(JSON.stringify(b.snakes));
    expect(a.size).toBe(b.size);
  });

  it('always returns a playable, solvable board', () => {
    for (let level = 1; level <= 25; level++) {
      for (let seed = 0; seed < 15; seed++) {
        const board = buildBoard(level, seed * 7919);
        expect(board.snakes.length).toBeGreaterThanOrEqual(3);
        expect(isSolvable(board.snakes, board.size)).toBe(true);
      }
    }
  });
});

describe('solve helpers', () => {
  it('extractionOrder removes every arrow exactly once', () => {
    const board = buildBoard(12, 31337);
    const order = extractionOrder(board.snakes, board.size);
    expect(order).toHaveLength(board.snakes.length);
    expect(new Set(order.map((s) => s.id)).size).toBe(board.snakes.length);
  });

  it('blockerFor reports null exactly when the exit ray is clear', () => {
    const board = buildBoard(10, 555);
    const occ = occupancy(board.snakes, new Set());
    for (const s of board.snakes) {
      const blocker = blockerFor(s, board.size, occ);
      // Independently walk the ray and confirm the verdict.
      let p = { c: headOf(s).c + s.dir.dx, r: headOf(s).r + s.dir.dy };
      let found: Snake | null = null;
      while (inBounds(p, board.size)) {
        const other = occ.get(cellKey(p));
        if (other && other !== s) {
          found = other;
          break;
        }
        p = { c: p.c + s.dir.dx, r: p.r + s.dir.dy };
      }
      expect(blocker?.id ?? null).toBe(found?.id ?? null);
    }
  });

  it('removing arrows only ever unblocks others', () => {
    const board = buildBoard(14, 88);
    const removed = new Set<number>();
    let previousFree = 0;
    for (const s of extractionOrder(board.snakes, board.size)) {
      removed.add(s.id);
      const freeNow = board.snakes.filter(
        (x) => !removed.has(x.id) && blockerFor(x, board.size, occupancy(board.snakes, removed)) === null,
      ).length;
      // Not monotonic in absolute terms (arrows leave the pool), but the board
      // must never become stuck while arrows remain.
      if (removed.size < board.snakes.length) expect(freeNow).toBeGreaterThan(0);
      previousFree = freeNow;
    }
    expect(previousFree).toBe(0);
  });
});

describe('levelParams', () => {
  it('scales monotonically and caps out', () => {
    let lastSize = 0;
    let lastMax = 0;
    for (let n = 1; n <= 40; n++) {
      const p = levelParams(n);
      expect(p.size).toBeGreaterThanOrEqual(lastSize);
      expect(p.maxLen).toBeGreaterThanOrEqual(lastMax);
      expect(p.size).toBeLessThanOrEqual(10);
      expect(p.maxLen).toBeLessThanOrEqual(8);
      expect(p.count).toBeLessThanOrEqual(Math.floor(p.size * p.size * 0.34));
      lastSize = p.size;
      lastMax = p.maxLen;
    }
  });
});
