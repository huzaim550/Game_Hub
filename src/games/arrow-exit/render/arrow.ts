import Phaser from 'phaser';
import type { Cell, Snake } from '../logic/types';
import { headOf } from '../logic/types';

export interface Geom {
  pad: number;
  cell: number;
  size: number;
}

export interface Vec {
  x: number;
  y: number;
}

export function centerOf(p: Cell, g: Geom): Vec {
  return { x: g.pad + p.c * g.cell + g.cell / 2, y: g.pad + p.r * g.cell + g.cell / 2 };
}

/**
 * The arrow's body plus the straight run it takes off the board, as one
 * polyline. Sliding a window along this is what makes a bent arrow straighten
 * out as it leaves, rather than sliding out still bent.
 */
export function exitPath(s: Snake, g: Geom): { pts: Vec[]; extLen: number; bodyLen: number } {
  const pts = s.cells.map((c) => centerOf(c, g));
  const head = headOf(s);
  const steps = g.size + s.cells.length + 2;
  for (let i = 1; i <= steps; i++) {
    pts.push(centerOf({ c: head.c + s.dir.dx * i, r: head.r + s.dir.dy * i }, g));
  }
  return { pts, extLen: steps * g.cell, bodyLen: (s.cells.length - 1) * g.cell };
}

/** The stretch of a polyline between arc-lengths `a` and `b`. */
export function subPath(pts: readonly Vec[], a: number, b: number): Vec[] {
  const out: Vec[] = [];
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i] as Vec;
    const q = pts[i + 1] as Vec;
    const seg = Math.hypot(q.x - p.x, q.y - p.y);
    if (seg === 0) continue;
    const s0 = acc;
    const s1 = acc + seg;
    if (s1 >= a && s0 <= b) {
      const t0 = Math.max(0, (a - s0) / seg);
      const t1 = Math.min(1, (b - s0) / seg);
      const A = { x: p.x + (q.x - p.x) * t0, y: p.y + (q.y - p.y) * t0 };
      const B = { x: p.x + (q.x - p.x) * t1, y: p.y + (q.y - p.y) * t1 };
      if (out.length === 0) out.push(A);
      out.push(B);
    }
    acc = s1;
  }
  return out;
}

export interface ArrowStyle {
  base: number;
  gloss: number;
  alpha: number;
}

/**
 * Draws one arrow into a Graphics object.
 *
 * INVARIANT, carried over from the original: the head geometry is derived
 * purely from `s.dir`. The body is allowed to bend, but the arrowhead must
 * always point exactly where the arrow will actually travel — otherwise the
 * board lies to the player about which way an arrow exits.
 */
export function drawArrow(
  gfx: Phaser.GameObjects.Graphics,
  pts: readonly Vec[],
  dir: { dx: number; dy: number },
  cell: number,
  st: ArrowStyle,
): void {
  if (pts.length === 0) return;

  const h = pts[pts.length - 1] as Vec;
  const ax = dir.dx;
  const ay = dir.dy;
  const px = -ay;
  const py = ax;

  const W = cell * 0.28; // shaft thickness
  const headLen = cell * 0.42; // tip reach forward of the base
  const wing = cell * 0.3; // half-width of the head
  const bx = h.x - ax * cell * 0.04;
  const by = h.y - ay * cell * 0.04;

  // Shaft — stops short of the head so the round cap tucks under the arrowhead.
  const shaft: Vec[] = [...pts.slice(0, -1), { x: h.x - ax * cell * 0.14, y: h.y - ay * cell * 0.14 }];

  gfx.lineStyle(W, st.base, st.alpha);
  strokePath(gfx, shaft);
  // Phaser has no round line caps, so a dot at each joint keeps thick bends
  // from looking chipped. Same trick the stick figures will need.
  gfx.fillStyle(st.base, st.alpha);
  for (const p of shaft) gfx.fillCircle(p.x, p.y, W / 2);

  // Head.
  gfx.fillStyle(st.base, st.alpha);
  gfx.beginPath();
  gfx.moveTo(bx + ax * headLen, by + ay * headLen);
  gfx.lineTo(bx + px * wing, by + py * wing);
  gfx.lineTo(bx - px * wing, by - py * wing);
  gfx.closePath();
  gfx.fillPath();

  // Centred gloss for a tube-like depth.
  //
  // Kept deliberately thin and faint: at W*0.34 and near-full opacity it read
  // as a white core with a coloured outline, so the arrows looked hollow rather
  // than solid.
  gfx.lineStyle(W * 0.2, st.gloss, st.alpha * 0.3);
  strokePath(gfx, shaft);
}

function strokePath(gfx: Phaser.GameObjects.Graphics, pts: readonly Vec[]): void {
  if (pts.length < 2) return;
  gfx.beginPath();
  const first = pts[0] as Vec;
  gfx.moveTo(first.x, first.y);
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i] as Vec;
    gfx.lineTo(p.x, p.y);
  }
  gfx.strokePath();
}

/**
 * Dashed trace of where an arrow would travel. Deliberately neutral: it answers
 * "where does this go", never "is it clear" — working that out is the puzzle.
 */
export function drawTrace(
  gfx: Phaser.GameObjects.Graphics,
  s: Snake,
  g: Geom,
  color: number,
): void {
  const head = headOf(s);
  const from = centerOf(head, g);
  const to = centerOf(
    { c: head.c + s.dir.dx * (g.size + 1), r: head.r + s.dir.dy * (g.size + 1) },
    g,
  );

  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const ux = (to.x - from.x) / dist;
  const uy = (to.y - from.y) / dist;

  gfx.lineStyle(2, color, 0.55);
  const dash = 9;
  const gap = 7;
  for (let d = g.cell * 0.5; d < dist; d += dash + gap) {
    const e = Math.min(d + dash, dist);
    gfx.beginPath();
    gfx.moveTo(from.x + ux * d, from.y + uy * d);
    gfx.lineTo(from.x + ux * e, from.y + uy * e);
    gfx.strokePath();
  }
}
