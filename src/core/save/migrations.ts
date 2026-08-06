import {
  defaultSave,
  type SaveV2,
  type EscapeSave,
  type ExitSave,
  type MemorySave,
} from './schema';

/**
 * v1 -> v2 migration.
 *
 * Pure on purpose: it takes the three raw legacy JSON strings and returns a
 * SaveV2, touching no browser API. That makes the one piece of code that can
 * silently destroy someone's progress fully unit-testable.
 *
 * Every field is defensively coerced. v1 wrote these with `| 0` and no
 * validation, so a hand-edited or half-written localStorage entry is entirely
 * possible, and losing a save to a stray string is not acceptable.
 */

export interface LegacyRaw {
  escape: string | null;
  exit: string | null;
  memory: string | null;
}

function parseObject(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return null;
    return v as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Coerce to a finite integer within [min, max], or return `fallback`. */
function int(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(Math.trunc(n), min), max);
}

// v1 clamped to its own 5-level table. We are adding levels, so allow headroom
// and let the game clamp to whatever it actually ships.
const MAX_LEVEL = 999;

function migrateEscape(raw: string | null, out: EscapeSave): EscapeSave {
  const s = parseObject(raw);
  if (!s) return out;
  const level = int(s['level'], 0, MAX_LEVEL, out.level);
  const unlocked = int(s['unlocked'], 0, MAX_LEVEL, out.unlocked);
  return {
    level,
    // A save claiming you're on level 5 with nothing unlocked is incoherent;
    // trust the higher of the two rather than locking the player out.
    unlocked: Math.max(unlocked, level),
    totalDeaths: int(s['totalDeaths'], 0, Number.MAX_SAFE_INTEGER, out.totalDeaths),
    best: s['best'] == null ? null : int(s['best'], 0, Number.MAX_SAFE_INTEGER, 0),
    levelBest: {},
  };
}

function migrateExit(raw: string | null, out: ExitSave): ExitSave {
  const s = parseObject(raw);
  if (!s) return out;
  const level = int(s['level'], 1, MAX_LEVEL, out.level);
  return {
    level,
    hearts: int(s['hearts'], 0, 3, out.hearts),
    best: Math.max(int(s['best'], 1, MAX_LEVEL, out.best), level),
    // v1 had no seed — the board was regenerated differently on every load.
    // null means "generate a fresh one", which matches the old behaviour for
    // this one final time.
    seed: null,
    daily: null,
  };
}

function migrateMemory(raw: string | null, out: MemorySave): MemorySave {
  const s = parseObject(raw);
  if (!s) return out;

  const best: MemorySave['best'] = {};
  const rawBest = s['best'];
  if (rawBest !== null && typeof rawBest === 'object' && !Array.isArray(rawBest)) {
    for (const [grid, value] of Object.entries(rawBest as Record<string, unknown>)) {
      // Keys are "RxC" as v1 wrote them. Anything else is not ours.
      if (!/^\d+x\d+$/.test(grid)) continue;
      if (value === null || typeof value !== 'object') continue;
      const entry = value as Record<string, unknown>;
      const moves = int(entry['moves'], 0, Number.MAX_SAFE_INTEGER, -1);
      const time = int(entry['time'], 0, Number.MAX_SAFE_INTEGER, -1);
      if (moves < 0 || time < 0) continue;
      best[grid] = { moves, time };
    }
  }

  return {
    // Memory Match still ships the same 4 grids.
    level: int(s['level'], 0, 3, out.level),
    best,
  };
}

export function migrateV1toV2(legacy: LegacyRaw): SaveV2 {
  const save = defaultSave();
  const touched = legacy.escape !== null || legacy.exit !== null || legacy.memory !== null;

  save.games['arrow-escape'] = migrateEscape(legacy.escape, save.games['arrow-escape']);
  save.games['arrow-exit'] = migrateExit(legacy.exit, save.games['arrow-exit']);
  save.games['memory-match'] = migrateMemory(legacy.memory, save.games['memory-match']);
  save.migratedFrom = touched ? 1 : null;

  return save;
}

/**
 * Fill in anything a stored SaveV2 is missing. Runs on every load, so adding a
 * game or a field in a later release can never read as `undefined` at runtime.
 */
export function reconcile(stored: unknown): SaveV2 {
  const base = defaultSave();
  if (stored === null || typeof stored !== 'object' || Array.isArray(stored)) return base;
  const s = stored as Partial<SaveV2>;

  if (s.settings && typeof s.settings === 'object') {
    base.settings = { ...base.settings, ...s.settings };
  }
  if (s.games && typeof s.games === 'object') {
    for (const key of Object.keys(base.games) as (keyof SaveV2['games'])[]) {
      const incoming = (s.games as unknown as Record<string, unknown>)[key];
      if (incoming !== null && typeof incoming === 'object') {
        Object.assign(base.games[key], incoming);
      }
    }
  }
  base.migratedFrom = typeof s.migratedFrom === 'number' ? s.migratedFrom : base.migratedFrom;
  return base;
}
