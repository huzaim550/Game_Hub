/**
 * localStorage that never throws.
 *
 * Replaces the three copy-pasted try/catch wrappers the games each carried.
 * Storage genuinely is unavailable in some real situations — Safari private
 * mode throws QuotaExceededError on every setItem, and file:// origins reject
 * access outright — so every call site had to guard. Now one place does.
 */

function probe(): boolean {
  try {
    const k = '__arcade_probe__';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

export const storageAvailable: boolean = probe();

export function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function readJSON<T>(key: string, fallback: T): T {
  const raw = readRaw(key);
  if (raw === null) return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    // A stored `null` or a primitive is corruption for our purposes — every
    // value we persist is an object.
    if (parsed === null || typeof parsed !== 'object') return fallback;
    return parsed as T;
  } catch {
    return fallback;
  }
}

/** Returns false when the write was rejected, so callers can degrade loudly if they care. */
export function writeJSON(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function remove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* nothing to do */
  }
}
