export interface Dir {
  dx: number;
  dy: number;
}

export interface Cell {
  c: number;
  r: number;
}

export interface Snake {
  id: number;
  /** Tail first, head last. The head is the end that exits. */
  cells: Cell[];
  /** The true exit direction. The arrowhead is always drawn from this. */
  dir: Dir;
  /**
   * Position in a known-good extraction order (0 = extract first).
   * Comes from reversing the insertion order, which the generator guarantees
   * is a valid solution.
   */
  solutionRank: number;
}

export interface Board {
  size: number;
  snakes: Snake[];
  seed: number;
}

/** Right, left, down, up — the order the original used, preserved for parity. */
export const DIRS: readonly Dir[] = [
  { dx: 1, dy: 0 },
  { dx: -1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: 0, dy: -1 },
];

export const cellKey = (p: Cell): string => `${p.c},${p.r}`;

export const inBounds = (p: Cell, size: number): boolean =>
  p.c >= 0 && p.r >= 0 && p.c < size && p.r < size;

export function headOf(s: Snake): Cell {
  return s.cells[s.cells.length - 1] as Cell;
}
