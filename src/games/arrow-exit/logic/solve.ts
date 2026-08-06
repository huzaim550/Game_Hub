import { cellKey, inBounds, headOf, type Cell, type Snake } from './types';

/** Map of occupied cell -> the arrow occupying it, for the arrows still on the board. */
export function occupancy(snakes: readonly Snake[], removed: ReadonlySet<number>): Map<string, Snake> {
  const m = new Map<string, Snake>();
  for (const s of snakes) {
    if (removed.has(s.id)) continue;
    for (const cl of s.cells) m.set(cellKey(cl), s);
  }
  return m;
}

/**
 * The arrow standing between `snake` and the edge, or null if its path is clear.
 * Takes a prebuilt occupancy map so callers scanning every arrow don't rebuild
 * it once per arrow.
 */
export function blockerFor(
  snake: Snake,
  size: number,
  occ: Map<string, Snake>,
): Snake | null {
  const head = headOf(snake);
  let p: Cell = { c: head.c + snake.dir.dx, r: head.r + snake.dir.dy };
  while (inBounds(p, size)) {
    const other = occ.get(cellKey(p));
    if (other && other !== snake) return other;
    p = { c: p.c + snake.dir.dx, r: p.r + snake.dir.dy };
  }
  return null;
}

/** Every arrow that can currently leave. */
export function freeArrows(
  snakes: readonly Snake[],
  size: number,
  removed: ReadonlySet<number>,
): Snake[] {
  const occ = occupancy(snakes, removed);
  return snakes.filter((s) => !removed.has(s.id) && blockerFor(s, size, occ) === null);
}

/**
 * A greedy extraction order, computed live.
 *
 * Independent of the generator's own `solutionRank`, which matters: a test that
 * checked solvability using solutionRank would just be asking the generator
 * whether it believes itself. This actually plays the board out.
 *
 * Greedy is sufficient here — removing an arrow can only ever unblock others,
 * never block them, so there is no wrong choice to back out of.
 */
export function extractionOrder(snakes: readonly Snake[], size: number): Snake[] {
  const removed = new Set<number>();
  const order: Snake[] = [];

  for (;;) {
    const free = freeArrows(snakes, size, removed);
    if (free.length === 0) break;
    for (const s of free) {
      removed.add(s.id);
      order.push(s);
    }
  }

  return order;
}

export function isSolvable(snakes: readonly Snake[], size: number): boolean {
  return extractionOrder(snakes, size).length === snakes.length;
}

/** The next arrow a hint should point at: the freest one earliest in the solution. */
export function hintTarget(
  snakes: readonly Snake[],
  size: number,
  removed: ReadonlySet<number>,
): Snake | null {
  const free = freeArrows(snakes, size, removed);
  if (free.length === 0) return null;
  return free.reduce((best, s) => (s.solutionRank < best.solutionRank ? s : best));
}
