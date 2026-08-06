import { describe, it, expect } from 'vitest';
import { migrateV1toV2, reconcile, type LegacyRaw } from './migrations';
import { defaultSave } from './schema';

/**
 * This is the highest-value test in the repo: it is the only code path that can
 * silently destroy a player's progress, and it runs exactly once per browser so
 * a bug here is unrecoverable in the field.
 */

const none: LegacyRaw = { escape: null, exit: null, memory: null };

describe('migrateV1toV2', () => {
  it('produces a fresh save when there is nothing to migrate', () => {
    const s = migrateV1toV2(none);
    expect(s.version).toBe(2);
    expect(s.migratedFrom).toBeNull();
    expect(s).toEqual(defaultSave());
  });

  it('carries over a full set of v1 progress', () => {
    const s = migrateV1toV2({
      escape: JSON.stringify({ level: 3, totalDeaths: 47, best: 12, unlocked: 4 }),
      exit: JSON.stringify({ level: 9, hearts: 2, best: 11 }),
      memory: JSON.stringify({
        level: 2,
        best: { '4x4': { moves: 14, time: 33 }, '4x5': { moves: 22, time: 61 } },
      }),
    });

    expect(s.migratedFrom).toBe(1);

    expect(s.games['arrow-escape']).toEqual({
      level: 3,
      unlocked: 4,
      totalDeaths: 47,
      best: 12,
      levelBest: {},
    });

    expect(s.games['arrow-exit']).toMatchObject({ level: 9, hearts: 2, best: 11 });

    expect(s.games['memory-match']).toEqual({
      level: 2,
      best: { '4x4': { moves: 14, time: 33 }, '4x5': { moves: 22, time: 61 } },
    });
  });

  it('migrates each game independently when only one key exists', () => {
    const s = migrateV1toV2({ ...none, exit: JSON.stringify({ level: 5, hearts: 1, best: 6 }) });
    expect(s.games['arrow-exit']).toMatchObject({ level: 5, hearts: 1, best: 6 });
    // The untouched games keep their defaults rather than becoming undefined.
    expect(s.games['arrow-escape']).toEqual(defaultSave().games['arrow-escape']);
    expect(s.games['memory-match']).toEqual(defaultSave().games['memory-match']);
    expect(s.migratedFrom).toBe(1);
  });

  it('falls back to defaults on malformed JSON instead of throwing', () => {
    const s = migrateV1toV2({ escape: '{not json', exit: '', memory: 'null' });
    expect(s.games['arrow-escape']).toEqual(defaultSave().games['arrow-escape']);
    expect(s.games['arrow-exit']).toEqual(defaultSave().games['arrow-exit']);
    expect(s.games['memory-match']).toEqual(defaultSave().games['memory-match']);
  });

  it('rejects non-object payloads', () => {
    const s = migrateV1toV2({ escape: '[1,2,3]', exit: '42', memory: '"hello"' });
    expect(s.games['arrow-escape'].level).toBe(0);
    expect(s.games['arrow-exit'].level).toBe(1);
    expect(s.games['memory-match'].level).toBe(0);
  });

  it('coerces string numbers, which v1 would have accepted via | 0', () => {
    const s = migrateV1toV2({
      ...none,
      escape: JSON.stringify({ level: '2', totalDeaths: '9', best: '4', unlocked: '3' }),
    });
    expect(s.games['arrow-escape']).toMatchObject({
      level: 2,
      totalDeaths: 9,
      best: 4,
      unlocked: 3,
    });
  });

  it('clamps out-of-range and negative values', () => {
    const s = migrateV1toV2({
      ...none,
      escape: JSON.stringify({ level: -5, totalDeaths: -1, unlocked: -3, best: -9 }),
      memory: JSON.stringify({ level: 99, best: {} }),
    });
    expect(s.games['arrow-escape'].level).toBe(0);
    expect(s.games['arrow-escape'].totalDeaths).toBe(0);
    expect(s.games['arrow-escape'].unlocked).toBe(0);
    expect(s.games['arrow-escape'].best).toBe(0);
    // Memory Match still ships 4 grids, so level is capped at index 3.
    expect(s.games['memory-match'].level).toBe(3);
  });

  it('never locks the player out when unlocked is behind level', () => {
    const s = migrateV1toV2({
      ...none,
      escape: JSON.stringify({ level: 4, unlocked: 0, totalDeaths: 0 }),
    });
    expect(s.games['arrow-escape'].unlocked).toBe(4);
  });

  it('keeps best at or above the current level for Arrow Exit', () => {
    const s = migrateV1toV2({ ...none, exit: JSON.stringify({ level: 12, hearts: 3, best: 2 }) });
    expect(s.games['arrow-exit'].best).toBe(12);
  });

  it('preserves a null best rather than turning it into 0', () => {
    const s = migrateV1toV2({ ...none, escape: JSON.stringify({ level: 1, best: null }) });
    expect(s.games['arrow-escape'].best).toBeNull();
  });

  it('drops corrupt entries from the memory best table but keeps the good ones', () => {
    const s = migrateV1toV2({
      ...none,
      memory: JSON.stringify({
        level: 1,
        best: {
          '4x4': { moves: 10, time: 20 },
          '5x6': { moves: 'abc', time: 5 },
          notAGrid: { moves: 1, time: 1 },
          '6x6': null,
        },
      }),
    });
    expect(s.games['memory-match'].best).toEqual({ '4x4': { moves: 10, time: 20 } });
  });

  it('tolerates a best table that is not an object', () => {
    const s = migrateV1toV2({ ...none, memory: JSON.stringify({ level: 1, best: 'nope' }) });
    expect(s.games['memory-match']).toEqual({ level: 1, best: {} });
  });
});

describe('reconcile', () => {
  it('fills in games added after the save was written', () => {
    const partial = { version: 2, migratedFrom: 1, settings: {}, games: { 'arrow-exit': { level: 4 } } };
    const s = reconcile(partial);
    expect(s.games['arrow-exit'].level).toBe(4);
    // Fields the stored save never had must still be present.
    expect(s.games['arrow-exit'].hearts).toBe(3);
    expect(s.games['stick-archer']).toBeDefined();
    expect(s.games['neon-runner'].best).toBe(0);
  });

  it('keeps stored settings and defaults the rest', () => {
    const s = reconcile({ settings: { sound: false } });
    expect(s.settings.sound).toBe(false);
    expect(s.settings.haptics).toBe(true);
  });

  it('returns a clean save for junk input', () => {
    expect(reconcile(null)).toEqual(defaultSave());
    expect(reconcile('nope')).toEqual(defaultSave());
    expect(reconcile([1, 2])).toEqual(defaultSave());
  });
});
