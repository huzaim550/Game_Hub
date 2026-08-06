import { settings } from '../save';
import { VOICES, type SfxName, type PlayOpts } from './sfx';

export type { SfxName, PlayOpts } from './sfx';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let unlocked = false;

/** Last time each sound played, so a coin run doesn't turn into a buzzsaw. */
const lastPlayed = new Map<SfxName, number>();
const MIN_GAP_MS = 30;

function ensureContext(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    return ctx;
  } catch {
    return null;
  }
}

/**
 * Must be called from inside a real user gesture.
 *
 * Browsers create AudioContexts in a "suspended" state and only allow the
 * resume from a trusted event handler. Call this on the first pointerdown or
 * keydown; calling it later, or from a timer, silently does nothing and the
 * game is mute for the whole session.
 */
export function unlock(): void {
  if (unlocked) return;
  const c = ensureContext();
  if (!c) return;
  void c.resume().then(() => {
    unlocked = true;
  });
}

/** Wire `unlock` to the first gesture on the page. Safe to call more than once. */
export function installUnlockHandler(target: EventTarget = window): void {
  const go = () => {
    unlock();
    for (const ev of ['pointerdown', 'keydown', 'touchstart'] as const) {
      target.removeEventListener(ev, go);
    }
  };
  for (const ev of ['pointerdown', 'keydown', 'touchstart'] as const) {
    target.addEventListener(ev, go, { passive: true });
  }
}

export function play(name: SfxName, opts: PlayOpts = {}): void {
  if (!settings().sound) return;
  const c = ctx;
  if (!c || !master || c.state !== 'running') return;

  const now = performance.now();
  const prev = lastPlayed.get(name) ?? -Infinity;
  if (now - prev < MIN_GAP_MS) return;
  lastPlayed.set(name, now);

  try {
    VOICES[name](c, master, opts.rate ?? 1, opts.gain ?? 1);
  } catch {
    /* a failed sound must never take the game down */
  }
}

export function setMuted(muted: boolean): void {
  if (master) master.gain.value = muted ? 0 : 0.9;
}

export function isReady(): boolean {
  return ctx?.state === 'running';
}

// Suspend while backgrounded. Leaving an AudioContext running in a hidden tab
// keeps the audio thread alive and costs battery for silence.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.visibilityState === 'hidden') void ctx.suspend();
    else if (unlocked) void ctx.resume();
  });
}
