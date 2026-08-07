import { describe, it, expect } from 'vitest';
import { simulateShot } from './physics';
import { initMatch, applyShot, applySkip, windFor, stateHash, isValidShot } from './match';
import { zoneAt, damageFor } from './damage';
import { MAX_STEPS, ARCHER, LAUNCH_SPEED_MAX, ANGLE_MAX } from './constants';
import type { ShotInput } from './types';

const shot = (angle: number, power: number): ShotInput => ({ angle, power });

describe('simulateShot', () => {
  it('is deterministic — identical inputs give an identical trajectory', () => {
    const s = initMatch(1234);
    const a = simulateShot(s, 0, shot(450, 70));
    const b = simulateShot(s, 0, shot(450, 70));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('always terminates within MAX_STEPS', () => {
    const s = initMatch(1);
    for (let angle = 0; angle <= ANGLE_MAX; angle += 37) {
      for (let power = 0; power <= 100; power += 11) {
        const r = simulateShot(s, 0, shot(angle, power));
        expect(r.steps).toBeGreaterThan(0);
        expect(r.steps).toBeLessThanOrEqual(MAX_STEPS);
      }
    }
  });

  it('never mutates the state it is given', () => {
    const s = initMatch(9);
    const before = JSON.stringify(s);
    simulateShot(s, 0, shot(400, 80));
    expect(JSON.stringify(s)).toBe(before);
  });

  it('a zero-power shot drops at the shooter’s feet', () => {
    const s = initMatch(2);
    const r = simulateShot(s, 0, shot(450, 0));
    expect(r.hit).toBeNull();
    expect(Math.abs(r.impact.x - s.archers[0].x)).toBeLessThan(40);
  });

  it('can hit the opponent with a sensible arc', () => {
    const s = initMatch(3, { obstacles: [] });
    let hits = 0;
    for (let angle = 100; angle <= 700; angle += 5) {
      for (let power = 40; power <= 100; power += 5) {
        if (simulateShot(s, 0, shot(angle, power)).hit) hits++;
      }
    }
    // If nothing can ever connect, the game is unwinnable.
    expect(hits).toBeGreaterThan(0);
  });

  it('respects the shooter’s facing', () => {
    const s = initMatch(4);
    const left = simulateShot(s, 0, shot(300, 60)); // faces right
    const right = simulateShot(s, 1, shot(300, 60)); // faces left
    expect(left.impact.x).toBeGreaterThan(s.archers[0].x);
    expect(right.impact.x).toBeLessThan(s.archers[1].x);
  });

  it('is blocked by an obstacle in the way', () => {
    const open = initMatch(5);
    const walled = initMatch(5, {
      obstacles: [{ x: open.archers[0].x + 100, y: 0, w: 30, h: 500 }],
    });
    const r = simulateShot(walled, 0, shot(200, 90));
    expect(r.hit).toBeNull();
    expect(r.impact.x).toBeLessThan(open.archers[0].x + 140);
  });

  it('samples a path that can be replayed', () => {
    const s = initMatch(6);
    const r = simulateShot(s, 0, shot(450, 75));
    expect(r.path.length).toBeGreaterThan(2);
    // Path must end where the impact is.
    const last = r.path[r.path.length - 1]!;
    expect(last.x).toBeCloseTo(r.impact.x, 6);
    expect(last.y).toBeCloseTo(r.impact.y, 6);
  });

  it('wind pushes the arrow measurably', () => {
    // Wide separation so the arrow lands on open ground rather than clipping
    // the opponent — otherwise this measures the hitbox, not the wind.
    const calm = initMatch(7, { distance: 900 });
    calm.wind = 0;
    const windy = initMatch(7, { distance: 900 });
    windy.wind = 120;
    const a = simulateShot(calm, 0, shot(450, 60));
    const b = simulateShot(windy, 0, shot(450, 60));
    expect(b.impact.x).toBeGreaterThan(a.impact.x);
  });
});

describe('damage', () => {
  it('locates each body zone', () => {
    const a = { x: 100, y: 400, hp: 100, facing: 1 as const };
    expect(zoneAt(a, { x: 100, y: 400 - ARCHER.headCenterAbove })).toBe('head');
    expect(zoneAt(a, { x: 100, y: 400 - 40 })).toBe('torso');
    expect(zoneAt(a, { x: 100, y: 400 - 8 })).toBe('leg');
    expect(zoneAt(a, { x: 100 + ARCHER.bodyHalfW + 8, y: 400 - 40 })).toBe('arm');
    expect(zoneAt(a, { x: 400, y: 400 })).toBeNull();
  });

  it('a headshot always kills outright', () => {
    expect(damageFor('head', 1)).toBe(100);
    expect(damageFor('head', LAUNCH_SPEED_MAX)).toBe(100);
  });

  it('body damage rises with impact speed', () => {
    expect(damageFor('torso', LAUNCH_SPEED_MAX)).toBeGreaterThan(damageFor('torso', 100));
  });

  it('ranks zones sensibly', () => {
    const fast = LAUNCH_SPEED_MAX;
    expect(damageFor('head', fast)).toBeGreaterThan(damageFor('torso', fast));
    expect(damageFor('torso', fast)).toBeGreaterThan(damageFor('arm', fast));
  });
});

describe('match', () => {
  it('alternates turns', () => {
    let s = initMatch(11);
    expect(s.active).toBe(0);
    s = applyShot(s, shot(100, 10)).state;
    expect(s.active).toBe(1);
    s = applyShot(s, shot(100, 10)).state;
    expect(s.active).toBe(0);
  });

  it('applyShot does not mutate the input state', () => {
    const s = initMatch(12);
    const before = JSON.stringify(s);
    applyShot(s, shot(450, 80));
    expect(JSON.stringify(s)).toBe(before);
  });

  it('floors hp at zero and ends the match exactly once', () => {
    let s = initMatch(13);
    s.archers[1].hp = 1;
    // Walk angles until something connects.
    let ended = false;
    for (let angle = 100; angle <= 700 && !ended; angle += 2) {
      for (let power = 50; power <= 100 && !ended; power += 2) {
        const r = applyShot(s, shot(angle, power));
        if (r.state.over) {
          ended = true;
          expect(r.state.archers[1].hp).toBe(0);
          expect(r.state.over.winner).toBe(0);
          // A further shot must not change the outcome.
          const after = applyShot(r.state, shot(angle, power));
          expect(after.state.over).toEqual(r.state.over);
        }
      }
    }
    expect(ended).toBe(true);
  });

  it('windFor is stable for a given seed and turn', () => {
    expect(windFor(42, 3, 120)).toBe(windFor(42, 3, 120));
    expect(windFor(42, 3, 120)).not.toBe(windFor(43, 3, 120));
  });

  it('wind stays within bounds', () => {
    for (let seed = 0; seed < 500; seed++) {
      for (let turn = 0; turn < 8; turn++) {
        const w = windFor(seed, turn, 120);
        expect(Math.abs(w)).toBeLessThanOrEqual(120);
      }
    }
  });

  it('stateHash changes when anything meaningful changes', () => {
    const s = initMatch(21);
    const base = stateHash(s);
    const shifted = { ...s, turn: s.turn + 1 };
    expect(stateHash(shifted)).not.toBe(base);
    const damaged = { ...s, archers: [s.archers[0], { ...s.archers[1], hp: 50 }] } as typeof s;
    expect(stateHash(damaged)).not.toBe(base);
  });

  it('applySkip passes the turn without firing', () => {
    const s = initMatch(31);
    const next = applySkip(s);
    expect(next.active).toBe(1);
    expect(next.turn).toBe(1);
    expect(next.archers[0].hp).toBe(s.archers[0].hp);
    expect(next.archers[1].hp).toBe(s.archers[1].hp);
  });

  it('rejects malformed or out-of-range shots', () => {
    expect(isValidShot({ angle: 450, power: 50 })).toBe(true);
    expect(isValidShot({ angle: -1, power: 50 })).toBe(false);
    expect(isValidShot({ angle: 901, power: 50 })).toBe(false);
    expect(isValidShot({ angle: 450, power: 101 })).toBe(false);
    expect(isValidShot({ angle: 450.5, power: 50 })).toBe(false);
    expect(isValidShot({ angle: NaN, power: 50 })).toBe(false);
  });
});
