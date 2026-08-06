import { type Rng, mulberry32, randInt, shuffle } from '@core/rng';
import { DIRS, cellKey, inBounds, type Cell, type Snake, type Board, type Dir } from './types';
import { levelParams } from './params';

/**
 * Level generation, built backwards so the puzzle is ALWAYS solvable.
 *
 * Arrows are inserted one at a time, and each new arrow's exit ray must be
 * clear of every arrow already on the board. An arrow placed later can
 * therefore always leave before the ones placed before it — so reversing the
 * insertion order yields a guaranteed-winnable solution. That invariant is the
 * whole trick, and it is why no solver is needed at runtime.
 *
 * The one change from the original: randomness is injected rather than taken
 * from Math.random(). That makes the generator reproducible, which in turn
 * makes it exhaustively testable, gives faithful resume (store the seed, get
 * the same board back) and provides daily challenges for free.
 */
export function generate(
  size: number,
  count: number,
  minLen: number,
  maxLen: number,
  rng: Rng,
): Snake[] {
  const occ = new Map<string, Snake>();
  const built: Snake[] = [];
  let guard = 0;

  while (built.length < count && guard++ < 6000) {
    const dir = DIRS[randInt(rng, 4)] as Dir;
    const head: Cell = { c: randInt(rng, size), r: randInt(rng, size) };
    if (occ.has(cellKey(head))) continue;

    // The exit ray must be clear of everything already placed.
    const ray: string[] = [];
    let p: Cell = { c: head.c + dir.dx, r: head.r + dir.dy };
    let clear = true;
    while (inBounds(p, size)) {
      if (occ.has(cellKey(p))) {
        clear = false;
        break;
      }
      ray.push(cellKey(p));
      p = { c: p.c + dir.dx, r: p.r + dir.dy };
    }
    if (!clear) continue;

    // Grow the body backwards from the head, never onto its own exit ray.
    //
    // The first step back MUST be directly behind the head: that keeps the
    // final segment collinear with dir, so the arrowhead points exactly where
    // the arrow will actually travel. Any other first step would draw a head
    // that lies about its exit direction.
    const raySet = new Set(ray);
    const cells: Cell[] = [head];
    const used = new Set<string>([cellKey(head)]);
    const want = minLen + randInt(rng, maxLen - minLen + 1);
    let cur: Cell = head;

    if (want > 1) {
      const behind: Cell = { c: head.c - dir.dx, r: head.r - dir.dy };
      if (!inBounds(behind, size) || occ.has(cellKey(behind))) continue; // retry elsewhere
      cells.push(behind);
      used.add(cellKey(behind));
      cur = behind;
    }

    for (let i = 2; i < want; i++) {
      const candidates = shuffle(rng, [...DIRS])
        .map((d): Cell => ({ c: cur.c + d.dx, r: cur.r + d.dy }))
        .filter(
          (n) =>
            inBounds(n, size) &&
            !occ.has(cellKey(n)) &&
            !used.has(cellKey(n)) &&
            !raySet.has(cellKey(n)),
        );
      if (candidates.length === 0) break;
      cur = candidates[0] as Cell;
      cells.push(cur);
      used.add(cellKey(cur));
    }

    cells.reverse(); // tail -> head
    const snake: Snake = { id: built.length, cells, dir, solutionRank: 0 };
    for (const cl of cells) occ.set(cellKey(cl), snake);
    built.push(snake);
  }

  // Reverse insertion order IS a valid extraction order.
  built.forEach((s, i) => {
    s.solutionRank = built.length - 1 - i;
  });

  return built;
}

/** Minimum arrows for a board to be worth playing. */
const MIN_ARROWS = 3;

/**
 * Build the board for a level number from a seed.
 *
 * Retries with a derived seed if the layout came out too sparse, so the caller
 * always gets a usable board while the result stays a pure function of
 * (level, seed).
 */
export function buildBoard(level: number, seed: number): Board {
  const { size, count, minLen, maxLen } = levelParams(level);

  for (let attempt = 0; attempt < 24; attempt++) {
    const attemptSeed = (seed + attempt * 0x9e3779b9) >>> 0;
    const snakes = generate(size, count, minLen, maxLen, mulberry32(attemptSeed));
    if (snakes.length >= MIN_ARROWS) return { size, snakes, seed };
  }

  // Extremely unlikely; return whatever the first attempt produced rather than
  // looping forever.
  return { size, snakes: generate(size, count, minLen, maxLen, mulberry32(seed)), seed };
}
