import { settings } from './save';

/**
 * Vibration, where it exists.
 *
 * iOS Safari has no navigator.vibrate at all, so this is a silent no-op there
 * rather than something callers must feature-detect around.
 */

const supported =
  typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

function buzz(pattern: number | number[]): void {
  if (!supported) return;
  if (!settings().haptics) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* some browsers throw when the page is not visible */
  }
}

/** Light confirmation — button presses, card flips, coin pickups. */
export function tap(): void {
  buzz(8);
}

/** Something landed — an arrow hit, a block placed. */
export function hit(): void {
  buzz(25);
}

/** Death, blocked move, wrong answer. */
export function fail(): void {
  buzz([30, 40, 30]);
}

/** Level complete, new best. */
export function success(): void {
  buzz([12, 60, 12]);
}

export function off(): void {
  if (supported) navigator.vibrate(0);
}
