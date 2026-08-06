import { settings } from './save';

/** Device and viewport facts the games need, resolved once. */

export const isTouch: boolean =
  typeof window !== 'undefined' &&
  ('ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0);

/**
 * Capped at 2. A 3x phone would otherwise render 9x the pixels of a 1x one for
 * a difference nobody can see, and fill rate is the first thing to run out on
 * mid-range Android.
 */
export const dpr: number =
  typeof window === 'undefined' ? 1 : Math.min(window.devicePixelRatio || 1, 2);

const motionQuery =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

let reducedMotionNow = motionQuery?.matches ?? false;
motionQuery?.addEventListener('change', (e) => {
  reducedMotionNow = e.matches;
});

/**
 * True when the OS asks for reduced motion OR the player has turned it on in
 * settings. Checking only the media query made the in-app toggle do nothing.
 */
export function reducedMotion(): boolean {
  return reducedMotionNow || settings().motion === 'reduced';
}

export type Orientation = 'portrait' | 'landscape';

export function orientation(): Orientation {
  if (typeof window === 'undefined') return 'landscape';
  return window.innerHeight >= window.innerWidth ? 'portrait' : 'landscape';
}

export function onOrientation(fn: (o: Orientation) => void): () => void {
  let last = orientation();
  const check = () => {
    const now = orientation();
    if (now !== last) {
      last = now;
      fn(now);
    }
  };
  window.addEventListener('resize', check);
  return () => window.removeEventListener('resize', check);
}

export interface SafeArea {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export function safeArea(): SafeArea {
  if (typeof window === 'undefined') return { top: 0, right: 0, bottom: 0, left: 0 };
  const s = getComputedStyle(document.documentElement);
  const px = (name: string) => Number.parseFloat(s.getPropertyValue(name)) || 0;
  return {
    top: px('--safe-top'),
    right: px('--safe-right'),
    bottom: px('--safe-bottom'),
    left: px('--safe-left'),
  };
}

/**
 * A cheap guess at whether this device can afford the expensive effects
 * (additive glow layers, full particle counts, 2x backing store).
 *
 * deviceMemory is Chromium-only and hardwareConcurrency lies on some phones,
 * so this is a hint, not a verdict — games that care should confirm with an
 * actual FPS probe and downgrade at runtime.
 */
export function estimateQuality(): 'low' | 'high' {
  // An explicit choice in settings always wins over the guess.
  const preference = settings().quality;
  if (preference === 'low' || preference === 'high') return preference;

  if (typeof navigator === 'undefined') return 'high';
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (typeof mem === 'number' && mem <= 2) return 'low';
  const cores = navigator.hardwareConcurrency ?? 4;
  if (cores <= 2) return 'low';
  return 'high';
}

/** True when the user has asked the OS/browser to conserve data. */
export function saveData(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return c?.saveData === true;
}
