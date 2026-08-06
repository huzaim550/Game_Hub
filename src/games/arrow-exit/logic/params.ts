export interface LevelParams {
  size: number;
  count: number;
  minLen: number;
  maxLen: number;
}

/**
 * Difficulty curve. Preserved exactly from the original — the board grows from
 * 5x5 to 10x10, arrows get longer, and the count is capped at roughly a third
 * of the cells so the board never becomes a solid block.
 */
export function levelParams(n: number): LevelParams {
  const size = Math.min(5 + Math.floor((n - 1) / 2), 10);
  const maxLen = Math.min(2 + Math.floor((n - 1) / 2), 8);
  const count = Math.min(4 + n, Math.floor(size * size * 0.34));
  return { size, count, minLen: 1, maxLen };
}
