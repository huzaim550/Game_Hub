/**
 * Seeded random.
 *
 * Arrow Exit generated its levels with bare Math.random(), which meant "resume
 * at level 7" actually handed you a *different* level 7 on every reload. Taking
 * an Rng as a parameter fixes that, makes the generator exhaustively testable,
 * and gives daily challenges for free.
 */

export type Rng = () => number;

/** mulberry32 — small, fast, good enough distribution for level generation. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a. Used for both seeding-from-string and cheap state hashes. */
export function hashString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** A fresh unpredictable seed, for "new game" rather than "replay this one". */
export function randomSeed(): number {
  return (Math.random() * 0xffffffff) >>> 0;
}

/** Stable per-day seed so everyone gets the same daily puzzle. */
export function dailySeed(date: Date = new Date()): number {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, '0');
  const d = `${date.getDate()}`.padStart(2, '0');
  return hashString(`${y}-${m}-${d}`);
}

export function todayKey(date: Date = new Date()): string {
  const m = `${date.getMonth() + 1}`.padStart(2, '0');
  const d = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

/** Integer in [0, n). */
export function randInt(rng: Rng, n: number): number {
  return Math.floor(rng() * n) | 0;
}

/** Fisher–Yates, in place. */
export function shuffle<T>(rng: Rng, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    const a = arr[i] as T;
    const b = arr[j] as T;
    arr[i] = b;
    arr[j] = a;
  }
  return arr;
}

export function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[randInt(rng, arr.length)] as T;
}
