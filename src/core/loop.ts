/**
 * requestAnimationFrame loop for the non-Phaser games.
 *
 * Replaces the identical hand-written loop that lived in both canvas games, and
 * fixes what neither did: it never stopped. There was no visibilitychange
 * handler and no cancelAnimationFrame, so a game kept simulating at full rate
 * behind its own "level complete" overlay, and kept going after you navigated
 * away. On a phone that is a warm battery for no reason.
 */

export interface LoopOpts {
  /** Clamp for a single frame's dt, in seconds. Guards against tab-switch spikes. */
  maxDt?: number;
  /** Pause automatically when the document is hidden. Default true. */
  pauseWhenHidden?: boolean;
}

export interface Loop {
  start(): void;
  stop(): void;
  readonly running: boolean;
}

export function createLoop(step: (dt: number) => void, opts: LoopOpts = {}): Loop {
  const maxDt = opts.maxDt ?? 1 / 30;
  const pauseWhenHidden = opts.pauseWhenHidden ?? true;

  let raf = 0;
  let last = 0;
  let running = false;

  const frame = (now: number) => {
    if (!running) return;
    const dt = Math.min((now - last) / 1000, maxDt);
    last = now;
    step(dt);
    raf = requestAnimationFrame(frame);
  };

  const loop: Loop = {
    start() {
      if (running) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    },
    stop() {
      if (!running) return;
      running = false;
      cancelAnimationFrame(raf);
      raf = 0;
    },
    get running() {
      return running;
    },
  };

  if (pauseWhenHidden && typeof document !== 'undefined') {
    let wasRunning = false;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        wasRunning = running;
        loop.stop();
      } else if (wasRunning) {
        loop.start();
      }
    });
  }

  return loop;
}

/**
 * A wall-clock stopwatch that does not drift.
 *
 * Memory Match timed itself with setInterval, which mobile browsers throttle to
 * roughly 1 Hz when the tab is backgrounded — so a game left alone recorded a
 * time far shorter than it should have. Deriving elapsed time from
 * performance.now() deltas removes the whole problem.
 */
export class Stopwatch {
  private startedAt = 0;
  private accumulated = 0;
  private ticking = false;

  start(): void {
    if (this.ticking) return;
    this.ticking = true;
    this.startedAt = performance.now();
  }

  pause(): void {
    if (!this.ticking) return;
    this.accumulated += performance.now() - this.startedAt;
    this.ticking = false;
  }

  reset(): void {
    this.accumulated = 0;
    this.startedAt = performance.now();
  }

  /** Elapsed seconds. */
  get seconds(): number {
    const live = this.ticking ? performance.now() - this.startedAt : 0;
    return (this.accumulated + live) / 1000;
  }

  get running(): boolean {
    return this.ticking;
  }
}

/** mm:ss */
export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${`${s % 60}`.padStart(2, '0')}`;
}
