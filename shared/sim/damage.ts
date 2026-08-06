import { ARCHER, LAUNCH_SPEED_MAX } from './constants';
import type { ArcherState, HitZone, Vec2 } from './types';

/**
 * Which part of an archer a point falls on, or null for a miss.
 *
 * The archer's origin is at its feet, so y decreases going up the body.
 */
export function zoneAt(a: ArcherState, p: Vec2): HitZone | null {
  const dx = Math.abs(p.x - a.x);
  const above = a.y - p.y; // height above the feet; negative is underground

  if (above < -4 || above > ARCHER.height + 6) return null;

  // Head is a circle, so a glancing arrow near the crown still counts.
  const headDy = above - ARCHER.headCenterAbove;
  if (Math.hypot(dx, headDy) <= ARCHER.headR + 3) return 'head';

  if (above >= ARCHER.torsoBottomAbove && above <= ARCHER.torsoTopAbove) {
    if (dx <= ARCHER.bodyHalfW + 3) return 'torso';
    if (dx <= ARCHER.bodyHalfW + ARCHER.armReach) return 'arm';
    return null;
  }

  if (above >= 0 && above < ARCHER.torsoBottomAbove && dx <= ARCHER.legSpread) return 'leg';

  return null;
}

const BASE: Record<HitZone, number> = {
  head: 100, // an instant kill, and it should feel like one
  torso: 32,
  arm: 16,
  leg: 14,
};

/**
 * Damage scales with impact speed, so a lobbed arrow that just reaches its
 * target does less than one driven flat and fast. A headshot is exempt — it
 * ends the match regardless.
 */
export function damageFor(zone: HitZone, impactSpeed: number): number {
  if (zone === 'head') return BASE.head;
  const factor = 0.55 + 0.45 * Math.min(1, impactSpeed / LAUNCH_SPEED_MAX);
  return Math.round(BASE[zone] * factor);
}
