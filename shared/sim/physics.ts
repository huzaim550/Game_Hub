import {
  FIXED_DT,
  MAX_STEPS,
  DRAG,
  LAUNCH_SPEED_MAX,
  ANGLE_UNITS_PER_DEGREE,
  WORLD_W,
} from './constants';
import { zoneAt, damageFor } from './damage';
import type { MatchState, Seat, ShotInput, ShotResult, Vec2 } from './types';

/**
 * Ballistic flight of one arrow.
 *
 * Fixed timestep, no frame timing, no Math.random — given the same inputs it
 * always produces the same trajectory. That determinism is what makes replays
 * and tests exact.
 *
 * It is NOT, however, what makes multiplayer correct. Math.sin/cos are not
 * specified to be bit-identical across JS engines, and over ~1200 integration
 * steps a last-ulp difference can compound into a visibly different landing
 * point — which means two clients could disagree about whether a shot hit. So
 * the server runs this and its ShotResult is authoritative; clients run it only
 * to animate the arrow, then snap to the authoritative impact.
 */
export function simulateShot(state: MatchState, shooter: Seat, shot: ShotInput): ShotResult {
  const archer = state.archers[shooter];
  const target = state.archers[shooter === 0 ? 1 : 0];
  const targetSeat: Seat = shooter === 0 ? 1 : 0;

  const degrees = shot.angle / ANGLE_UNITS_PER_DEGREE;
  const radians = (degrees * Math.PI) / 180;
  const speed = (Math.min(Math.max(shot.power, 0), 100) / 100) * LAUNCH_SPEED_MAX;

  let vx = Math.cos(radians) * speed * archer.facing;
  let vy = -Math.sin(radians) * speed;

  // Launch from roughly the bow hand, not the feet.
  let x = archer.x + archer.facing * 14;
  let y = archer.y - 46;

  const path: Vec2[] = [{ x, y }];
  const { gravity, groundY, obstacles } = state.config;

  for (let step = 1; step <= MAX_STEPS; step++) {
    // Quadratic drag, plus this turn's wind as a constant horizontal accel.
    const v = Math.hypot(vx, vy);
    vx += (state.wind - DRAG * v * vx) * FIXED_DT;
    vy += (gravity - DRAG * v * vy) * FIXED_DT;
    x += vx * FIXED_DT;
    y += vy * FIXED_DT;

    if (step % 4 === 0) path.push({ x, y });

    const point = { x, y };

    // Target first: an arrow that would clip both an obstacle and the archer on
    // the same step should count as a hit, not a block.
    const zone = zoneAt(target, point);
    if (zone) {
      const impactSpeed = Math.hypot(vx, vy);
      path.push(point);
      return {
        path,
        impact: point,
        steps: step,
        hit: {
          target: targetSeat,
          zone,
          damage: damageFor(zone, impactSpeed),
          speed: impactSpeed,
        },
      };
    }

    for (const o of obstacles) {
      if (x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h) {
        path.push(point);
        return { path, impact: point, steps: step, hit: null };
      }
    }

    if (y >= groundY) {
      const ground = { x, y: groundY };
      path.push(ground);
      return { path, impact: ground, steps: step, hit: null };
    }

    // Left/right of the world, or lobbed far above it and coming down outside.
    if (x < -200 || x > WORLD_W + 200) {
      path.push(point);
      return { path, impact: point, steps: step, hit: null };
    }
  }

  const last = { x, y };
  path.push(last);
  return { path, impact: last, steps: MAX_STEPS, hit: null };
}
