import Phaser from 'phaser';
import { ARCHER } from '@shared/sim/constants';

export interface Pose {
  x: number;
  /** Ground level — the figure stands on this. */
  y: number;
  facing: 1 | -1;
  /** 0..1 bow draw. */
  draw: number;
  /** Aim angle in radians, measured up from horizontal. */
  aim: number;
  /** Idle breathing offset. */
  breathe: number;
  /** 0..1, briefly non-zero after being hit. */
  flinch: number;
  defeated: boolean;
}

export function emptyPose(x: number, y: number, facing: 1 | -1): Pose {
  return { x, y, facing, draw: 0, aim: Math.PI / 4, breathe: 0, flinch: 0, defeated: false };
}

const LIMB_W = 4.5;

/**
 * Draws a stick archer from about a dozen numbers.
 *
 * Phaser's Graphics has no round line caps, so every thick limb ends in a hard
 * rectangle and joints look visibly chipped. Stamping a filled circle at each
 * joint is the whole trick that makes procedural stick figures read as
 * deliberate rather than broken.
 */
export function drawArcher(g: Phaser.GameObjects.Graphics, p: Pose, color: number): void {
  const f = p.facing;
  const bob = p.breathe;

  // Key points, all relative to the feet.
  const hip = { x: p.x, y: p.y - ARCHER.torsoBottomAbove + bob };
  const shoulder = { x: p.x, y: p.y - ARCHER.torsoTopAbove + bob };
  const head = { x: p.x, y: p.y - ARCHER.headCenterAbove + bob };

  if (p.defeated) {
    drawDefeated(g, p, color);
    return;
  }

  // A hit knocks the upper body back a little.
  const knock = p.flinch * 6 * -f;
  shoulder.x += knock;
  head.x += knock * 1.3;

  g.lineStyle(LIMB_W, color, 1);
  g.fillStyle(color, 1);

  // Legs — a simple stance, slightly braced.
  line(g, hip, { x: p.x - ARCHER.legSpread * 0.8, y: p.y });
  line(g, hip, { x: p.x + ARCHER.legSpread * 0.8, y: p.y });

  // Spine.
  line(g, hip, shoulder);

  // Bow arm: shoulder -> hand, pointed along the aim.
  const armLen = 22;
  const hand = {
    x: shoulder.x + Math.cos(p.aim) * armLen * f,
    y: shoulder.y - Math.sin(p.aim) * armLen,
  };
  line(g, shoulder, hand);

  // Draw arm: pulls back opposite the aim as the bow is drawn.
  const pull = 6 + p.draw * 16;
  const drawHand = {
    x: shoulder.x - Math.cos(p.aim) * pull * f,
    y: shoulder.y + Math.sin(p.aim) * pull,
  };
  line(g, shoulder, drawHand);

  // Joints — the part that makes it look intentional.
  for (const j of [hip, shoulder, hand, drawHand]) g.fillCircle(j.x, j.y, LIMB_W / 2);

  // Head.
  g.fillCircle(head.x, head.y, ARCHER.headR);

  drawBow(g, hand, p, color);
}

function drawBow(
  g: Phaser.GameObjects.Graphics,
  hand: { x: number; y: number },
  p: Pose,
  color: number,
): void {
  const f = p.facing;
  const perp = p.aim + Math.PI / 2;
  const span = 17;

  const top = { x: hand.x + Math.cos(perp) * span * f, y: hand.y - Math.sin(perp) * span };
  const bottom = { x: hand.x - Math.cos(perp) * span * f, y: hand.y + Math.sin(perp) * span };

  // Limbs of the bow, bowed outward from the hand.
  g.lineStyle(3, color, 0.95);
  const bulge = 8;
  const mid = {
    x: hand.x + Math.cos(p.aim) * bulge * f,
    y: hand.y - Math.sin(p.aim) * bulge,
  };
  g.beginPath();
  g.moveTo(top.x, top.y);
  g.lineTo(mid.x, mid.y);
  g.lineTo(bottom.x, bottom.y);
  g.strokePath();

  // String, pulled to a point behind the hand by the draw amount.
  const nock = {
    x: hand.x - Math.cos(p.aim) * (2 + p.draw * 18) * f,
    y: hand.y + Math.sin(p.aim) * (2 + p.draw * 18),
  };
  g.lineStyle(1.5, color, 0.7);
  g.beginPath();
  g.moveTo(top.x, top.y);
  g.lineTo(nock.x, nock.y);
  g.lineTo(bottom.x, bottom.y);
  g.strokePath();

  // The nocked arrow, only while drawing.
  if (p.draw > 0.02) {
    g.lineStyle(2.5, color, 1);
    const tip = {
      x: nock.x + Math.cos(p.aim) * 30 * f,
      y: nock.y - Math.sin(p.aim) * 30,
    };
    line(g, nock, tip);
  }
}

function drawDefeated(g: Phaser.GameObjects.Graphics, p: Pose, color: number): void {
  // Collapsed: lying along the ground, facing away.
  const f = p.facing;
  g.lineStyle(LIMB_W, color, 0.75);
  g.fillStyle(color, 0.75);

  const hip = { x: p.x, y: p.y - 5 };
  const shoulder = { x: p.x - 26 * f, y: p.y - 7 };
  const head = { x: p.x - 38 * f, y: p.y - 9 };

  line(g, hip, shoulder);
  line(g, hip, { x: p.x + 16 * f, y: p.y - 2 });
  line(g, hip, { x: p.x + 12 * f, y: p.y - 14 });
  line(g, shoulder, { x: shoulder.x - 4 * f, y: shoulder.y + 14 });

  for (const j of [hip, shoulder]) g.fillCircle(j.x, j.y, LIMB_W / 2);
  g.fillCircle(head.x, head.y, ARCHER.headR);
}

function line(
  g: Phaser.GameObjects.Graphics,
  a: { x: number; y: number },
  b: { x: number; y: number },
): void {
  g.beginPath();
  g.moveTo(a.x, a.y);
  g.lineTo(b.x, b.y);
  g.strokePath();
}

/** Draws an arrow in flight, rotated to its velocity. */
export function drawArrow(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  color: number,
): void {
  const len = 26;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);

  g.lineStyle(2.5, color, 1);
  g.beginPath();
  g.moveTo(x - dx * len * 0.7, y - dy * len * 0.7);
  g.lineTo(x + dx * len * 0.3, y + dy * len * 0.3);
  g.strokePath();

  // Head.
  g.fillStyle(color, 1);
  const px = -dy;
  const py = dx;
  g.beginPath();
  g.moveTo(x + dx * len * 0.34, y + dy * len * 0.34);
  g.lineTo(x + px * 4, y + py * 4);
  g.lineTo(x - px * 4, y - py * 4);
  g.closePath();
  g.fillPath();
}
