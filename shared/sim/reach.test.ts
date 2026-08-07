import { describe, it, expect } from 'vitest';
import { initMatch } from './match';
import { simulateShot } from './physics';

/**
 * Balance guard.
 *
 * The simulation can be perfectly correct and the game still unplayable. At the
 * original tuning only 4.2% of all aim/power combinations could land a hit, and
 * NONE below 86% power — so the entire lower half of the power dial was dead
 * and duels turned into both players yanking max power and missing forever.
 * These assertions pin the envelope so a future physics tweak can't quietly
 * make the game unwinnable again.
 */
function envelope() {
  const s = initMatch(1);
  let hits = 0;
  let total = 0;
  let minPower = 101;
  let maxRange = 0;
  const hitAngles: number[] = [];

  for (let angle = 50; angle <= 850; angle += 10) {
    for (let power = 10; power <= 100; power += 2) {
      total++;
      const r = simulateShot(s, 0, { angle, power });
      maxRange = Math.max(maxRange, r.impact.x - s.archers[0].x);
      if (r.hit) {
        hits++;
        minPower = Math.min(minPower, power);
        hitAngles.push(angle / 10);
      }
    }
  }

  return {
    separation: s.archers[1].x - s.archers[0].x,
    hitRatio: hits / total,
    minPower,
    maxRange,
    angleSpread: Math.max(...hitAngles) - Math.min(...hitAngles),
  };
}

describe('archery balance', () => {
  const e = envelope();

  it('lets a comfortable pull reach the opponent', () => {
    // If you must pull near-max every time, the power control is decoration.
    expect(e.minPower, `needed ${e.minPower}% power for any hit`).toBeLessThanOrEqual(70);
  });

  it('offers a wide enough band of shots that actually connect', () => {
    expect(e.hitRatio, `only ${(e.hitRatio * 100).toFixed(1)}% of shots can hit`).toBeGreaterThan(
      0.08,
    );
  });

  it('rewards more than one angle, so there is something to learn', () => {
    // A high arc and a flat drive should both be viable.
    expect(e.angleSpread).toBeGreaterThan(25);
  });

  it('keeps the opponent comfortably within maximum range', () => {
    expect(e.maxRange).toBeGreaterThan(e.separation * 1.5);
  });

  it('still makes a weak shot fall short', () => {
    const s = initMatch(1);
    const feeble = simulateShot(s, 0, { angle: 450, power: 25 });
    expect(feeble.hit).toBeNull();
  });
});
