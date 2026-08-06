import { describe, it, expect } from 'vitest';
import {
  initTower,
  step,
  place,
  nextSpeed,
  PERFECT_EPS,
  PERFECT_REGROW,
  MIN_W,
  START_W,
  WORLD_W,
  type TowerState,
} from './tower';

/** Put the sweeping block exactly `offset` px from the top block's centre. */
function aim(s: TowerState, offset: number): void {
  const top = s.blocks[s.blocks.length - 1]!;
  s.cur.x = top.x + offset;
}

describe('nextSpeed', () => {
  it('ramps with height then plateaus', () => {
    expect(nextSpeed(0)).toBe(120);
    expect(nextSpeed(10)).toBeGreaterThan(nextSpeed(0));
    expect(nextSpeed(1000)).toBe(nextSpeed(500));
    expect(nextSpeed(1000)).toBe(340);
  });
});

describe('step', () => {
  it('bounces off both walls and never leaves the board', () => {
    const s = initTower();
    s.speed = 900;
    for (let i = 0; i < 2000; i++) {
      step(s, 1 / 60);
      expect(s.cur.x - s.cur.w / 2).toBeGreaterThanOrEqual(-1e-6);
      expect(s.cur.x + s.cur.w / 2).toBeLessThanOrEqual(WORLD_W + 1e-6);
    }
  });

  it('does nothing once the game is over', () => {
    const s = initTower();
    s.over = true;
    const before = s.cur.x;
    step(s, 1);
    expect(s.cur.x).toBe(before);
  });
});

describe('place', () => {
  it('counts a flush drop as perfect and grows the block back', () => {
    const s = initTower();
    // Trim once so there is room to regrow.
    aim(s, 40);
    place(s);
    const widthAfterTrim = s.cur.w;

    aim(s, 0);
    const r = place(s);
    expect(r.kind).toBe('perfect');
    expect(s.combo).toBe(1);
    expect(s.blocks[s.blocks.length - 1]!.w).toBe(widthAfterTrim + PERFECT_REGROW);
  });

  it('never regrows past the starting width', () => {
    const s = initTower();
    for (let i = 0; i < 50; i++) {
      aim(s, 0);
      place(s);
    }
    for (const b of s.blocks) expect(b.w).toBeLessThanOrEqual(START_W);
  });

  it('trims to the overlap and reports the fallen slice', () => {
    const s = initTower();
    const top = s.blocks[0]!;
    aim(s, 60);
    const r = place(s);

    expect(r.kind).toBe('ok');
    const placed = s.blocks[s.blocks.length - 1]!;
    expect(placed.w).toBeCloseTo(top.w - 60, 6);
    expect(r.slice).not.toBeNull();
    expect(r.slice!.w).toBeCloseTo(60, 6);
    expect(r.slice!.side).toBe(1);
  });

  it('places the slice adjacent to the trimmed block, not overlapping it', () => {
    const s = initTower();
    aim(s, 50);
    const r = place(s);
    const placed = s.blocks[s.blocks.length - 1]!;
    const sliceInnerEdge = r.slice!.x - r.slice!.side * (r.slice!.w / 2);
    const blockOuterEdge = placed.x + r.slice!.side * (placed.w / 2);
    expect(sliceInnerEdge).toBeCloseTo(blockOuterEdge, 6);
  });

  it('ends the game when the block misses entirely', () => {
    const s = initTower();
    aim(s, START_W + 10);
    const r = place(s);
    expect(r.kind).toBe('miss');
    expect(s.over).toBe(true);
    expect(r.slice).toBeNull();
  });

  it('treats an offset just inside the window as perfect and just outside as a trim', () => {
    const a = initTower();
    aim(a, PERFECT_EPS * 0.9);
    expect(place(a).kind).toBe('perfect');

    const b = initTower();
    aim(b, PERFECT_EPS * 1.1);
    expect(place(b).kind).toBe('ok');
  });

  it('breaks the combo on an imperfect drop', () => {
    const s = initTower();
    aim(s, 0);
    place(s);
    aim(s, 0);
    place(s);
    expect(s.combo).toBe(2);
    expect(s.bestCombo).toBe(2);

    aim(s, 30);
    place(s);
    expect(s.combo).toBe(0);
    // The best is a high-water mark and must survive the break.
    expect(s.bestCombo).toBe(2);
  });

  it('rewards a combo more than a plain placement', () => {
    const combo = initTower();
    for (let i = 0; i < 5; i++) {
      aim(combo, 0);
      place(combo);
    }

    const plain = initTower();
    for (let i = 0; i < 5; i++) {
      aim(plain, 20);
      place(plain);
    }

    expect(combo.score).toBeGreaterThan(plain.score);
  });

  it('width only ever shrinks or regrows within bounds across a long run', () => {
    const s = initTower();
    for (let i = 0; i < 200 && !s.over; i++) {
      aim(s, i % 4 === 0 ? 0 : 3);
      place(s);
      expect(s.cur.w).toBeGreaterThan(0);
      expect(s.cur.w).toBeLessThanOrEqual(START_W);
    }
  });

  /**
   * Regression: each miss trims a *fraction* of the width, so without a floor
   * the block shrinks toward zero without ever hitting it and the run never
   * ends — the player is left tapping at an invisible sliver.
   */
  it('eventually ends when the player keeps missing badly', () => {
    const s = initTower();
    let drops = 0;
    while (!s.over && drops < 100) {
      aim(s, s.blocks[s.blocks.length - 1]!.w * 0.6);
      place(s);
      drops++;
    }
    expect(s.over).toBe(true);
    expect(drops).toBeLessThan(30);
  });

  it('never leaves a block too narrow to aim at', () => {
    const s = initTower();
    while (!s.over) {
      aim(s, s.blocks[s.blocks.length - 1]!.w * 0.3);
      place(s);
      if (!s.over) expect(s.cur.w).toBeGreaterThanOrEqual(MIN_W);
    }
  });

  it('alternates the entry side so one rhythm cannot be memorised', () => {
    const s = initTower();
    aim(s, 0);
    place(s);
    const firstDir = s.dir;
    aim(s, 0);
    place(s);
    expect(s.dir).toBe(firstDir === 1 ? -1 : 1);
  });
});
