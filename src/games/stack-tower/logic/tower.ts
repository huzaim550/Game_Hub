/**
 * Stack Tower rules, with no rendering in sight.
 *
 * The whole game is one decision repeated — "drop now?" — so keeping it pure
 * makes the feel tunable in one place and testable without a canvas.
 */

export const BLOCK_H = 34;
export const START_W = 260;
export const WORLD_W = 480;
export const WORLD_H = 800;

/**
 * How close to flush counts as perfect. Generous on purpose: this is the
 * mechanic the whole game hangs on, and a stingy window makes it feel arbitrary
 * rather than skilful.
 */
export const PERFECT_EPS = 2.5;

/** Perfect placements grow the block back, so a good run can recover. */
export const PERFECT_REGROW = 4;

/**
 * Narrowest block that still counts as a landing.
 *
 * Without this the game never actually ends: each miss removes a *fraction* of
 * the width, so the block shrinks asymptotically toward zero and `overlap <= 0`
 * is never reached. The player would be left tapping at a sliver a fraction of a
 * pixel wide — which reads as a frozen game, not a finished one.
 */
export const MIN_W = 6;

export interface Block {
  /** Centre x. */
  x: number;
  w: number;
  hue: number;
}

export type PlaceKind = 'perfect' | 'ok' | 'miss';

export interface Slice {
  x: number;
  w: number;
  /** Which side fell off — drives which way the debris tumbles. */
  side: -1 | 1;
}

export interface TowerState {
  /** Placed blocks, oldest first. */
  blocks: Block[];
  /** The block currently sweeping. */
  cur: Block;
  /** Sweep direction. */
  dir: 1 | -1;
  /** px per second. */
  speed: number;
  height: number;
  score: number;
  combo: number;
  bestCombo: number;
  over: boolean;
}

/** Speed ramps with height, then plateaus so late game stays playable. */
export function nextSpeed(height: number): number {
  return 120 + Math.min(220, height * 7);
}

/**
 * Colour walk up the tower.
 *
 * The step was 4 degrees, which put adjacent blocks close enough in hue that a
 * stack read as one solid shape and you couldn't see where one block ended.
 */
function hueFor(height: number): number {
  return (200 + height * 14) % 360;
}

export function initTower(): TowerState {
  const base: Block = { x: WORLD_W / 2, w: START_W, hue: hueFor(0) };
  return {
    blocks: [base],
    cur: { x: 0, w: START_W, hue: hueFor(1) },
    dir: 1,
    speed: nextSpeed(0),
    height: 0,
    score: 0,
    combo: 0,
    bestCombo: 0,
    over: false,
  };
}

/** Advance the sweeping block, bouncing at the edges. */
export function step(s: TowerState, dt: number): void {
  if (s.over) return;
  const half = s.cur.w / 2;
  s.cur.x += s.speed * s.dir * dt;
  if (s.cur.x - half <= 0) {
    s.cur.x = half;
    s.dir = 1;
  } else if (s.cur.x + half >= WORLD_W) {
    s.cur.x = WORLD_W - half;
    s.dir = -1;
  }
}

export interface PlaceResult {
  kind: PlaceKind;
  slice: Slice | null;
  /** How far off centre the drop was, for feedback. */
  offset: number;
}

/**
 * Drop the current block.
 *
 * Mutates state — this is called once per tap, and threading a fresh copy
 * through would buy nothing here.
 */
export function place(s: TowerState): PlaceResult {
  const top = s.blocks[s.blocks.length - 1] as Block;
  const dx = s.cur.x - top.x;
  const offset = Math.abs(dx);
  const overlap = top.w - offset;

  if (overlap < MIN_W) {
    s.over = true;
    return { kind: 'miss', slice: null, offset };
  }

  if (offset < PERFECT_EPS) {
    // Snap flush and give a little width back.
    const w = Math.min(top.w + PERFECT_REGROW, START_W);
    s.blocks.push({ x: top.x, w, hue: hueFor(s.height + 1) });
    s.combo++;
    s.bestCombo = Math.max(s.bestCombo, s.combo);
    s.score += 1 + s.combo;
    advance(s, w);
    return { kind: 'perfect', slice: null, offset };
  }

  // Trim to the overlap; the rest falls away.
  const side: 1 | -1 = dx > 0 ? 1 : -1;
  const newX = top.x + dx / 2;
  const sliceW = offset;
  const sliceX = side === 1 ? newX + overlap / 2 + sliceW / 2 : newX - overlap / 2 - sliceW / 2;

  s.blocks.push({ x: newX, w: overlap, hue: hueFor(s.height + 1) });
  s.combo = 0;
  s.score += 1;
  advance(s, overlap);

  return { kind: 'ok', slice: { x: sliceX, w: sliceW, side }, offset };
}

function advance(s: TowerState, width: number): void {
  s.height++;
  s.speed = nextSpeed(s.height);
  // Alternate the entry side so the player can't learn one rhythm forever.
  s.dir = s.height % 2 === 0 ? 1 : -1;
  s.cur = {
    x: s.dir === 1 ? width / 2 : WORLD_W - width / 2,
    w: width,
    hue: hueFor(s.height + 1),
  };
}
