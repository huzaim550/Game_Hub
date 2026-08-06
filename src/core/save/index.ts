import { readJSON, readRaw, writeJSON, remove } from '../storage';
import {
  SAVE_KEY,
  LEGACY_KEYS,
  DEFAULT_GAMES,
  DEFAULT_SETTINGS,
  defaultSave,
  type GameId,
  type GameSaves,
  type SaveV2,
  type Settings,
} from './schema';
import { migrateV1toV2, reconcile } from './migrations';

export type { GameId, GameSaves, SaveV2, Settings } from './schema';
export * from './schema';

let cache: SaveV2 | null = null;
const listeners = new Set<(s: SaveV2) => void>();

/**
 * Read the save, migrating from the v1 layout on first run.
 *
 * The legacy keys are deliberately NOT deleted. They total under 300 bytes and
 * they are the only rollback path if something here turns out to be wrong.
 */
export function load(): SaveV2 {
  if (cache) return cache;

  const stored = readRaw(SAVE_KEY);
  if (stored === null) {
    cache = migrateV1toV2({
      escape: readRaw(LEGACY_KEYS.escape),
      exit: readRaw(LEGACY_KEYS.exit),
      memory: readRaw(LEGACY_KEYS.memory),
    });
    flushNow();
  } else {
    cache = reconcile(readJSON<unknown>(SAVE_KEY, defaultSave()));
  }
  return cache;
}

let flushTimer: ReturnType<typeof setTimeout> | null = null;

function flushNow(): void {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (cache) writeJSON(SAVE_KEY, cache);
}

/**
 * Writes are debounced. The old Arrow Escape called persist() synchronously on
 * every single death, mid-frame — a JSON.stringify plus a synchronous disk
 * write at exactly the moment the game is trying to spawn a particle burst.
 */
function scheduleFlush(): void {
  if (flushTimer !== null) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushNow();
  }, 120);
}

function emit(): void {
  const s = load();
  for (const fn of listeners) fn(s);
}

export function get<K extends GameId>(id: K): GameSaves[K] {
  return load().games[id];
}

export function patch<K extends GameId>(id: K, changes: Partial<GameSaves[K]>): GameSaves[K] {
  const games = load().games;
  games[id] = { ...games[id], ...changes };
  scheduleFlush();
  emit();
  return games[id];
}

export function settings(): Settings {
  return load().settings;
}

export function patchSettings(changes: Partial<Settings>): Settings {
  const s = load();
  s.settings = { ...s.settings, ...changes };
  scheduleFlush();
  emit();
  return s.settings;
}

// Generic over the key: without it, `games[id]` widens to the intersection of
// every game's save shape and nothing can be assigned to it.
export function resetGame<K extends GameId>(id: K): void {
  const s = load();
  s.games[id] = structuredClone(DEFAULT_GAMES[id]);
  flushNow();
  emit();
}

export function resetAll(): void {
  cache = defaultSave();
  // Wipe the legacy keys too, otherwise the next load would "helpfully"
  // migrate the progress the player just asked us to delete.
  remove(LEGACY_KEYS.escape);
  remove(LEGACY_KEYS.exit);
  remove(LEGACY_KEYS.memory);
  flushNow();
  emit();
}

export function subscribe(fn: (s: SaveV2) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export { DEFAULT_SETTINGS, DEFAULT_GAMES };

// A pending debounced write must not be lost when the page goes away.
// pagehide fires reliably on mobile Safari where unload does not.
if (typeof window !== 'undefined') {
  const commit = () => {
    if (flushTimer !== null) flushNow();
  };
  window.addEventListener('pagehide', commit);
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') commit();
  });
}
