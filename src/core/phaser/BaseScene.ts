import Phaser from 'phaser';
import * as audio from '../audio';
import * as haptics from '../haptics';
import type { SfxName } from '../audio';
import { reducedMotion } from '../device';

/**
 * Shared scene behaviour.
 *
 * This is what actually replaces the duplicated `loop(now)` both canvas games
 * carried, and upgrades it: those clamped dt at 1/30 and fed it straight into
 * movement, so the game literally played differently at 30, 60 and 120 Hz. Here
 * simulation runs on a fixed 1/120 step with an accumulator, so behaviour is
 * identical on every display, and a frame spike can never tunnel anything
 * through a wall.
 */
export abstract class BaseScene extends Phaser.Scene {
  protected readonly fixedDt = 1 / 120;
  private acc = 0;

  /** Seconds of simulated time since the scene started. */
  protected elapsed = 0;

  /** Set false to freeze simulation without stopping rendering. */
  protected simulating = true;

  // `create` is not declared on Phaser.Scene (the framework looks it up
  // dynamically), so it cannot carry an `override` modifier.
  create(): void {
    this.scale.on(Phaser.Scale.Events.RESIZE, this.handleResize, this);

    // Phaser pauses its own loop when the tab hides; make sure the accumulator
    // does not then try to catch up on minutes of missed time in one frame.
    this.game.events.on(Phaser.Core.Events.RESUME, () => {
      this.acc = 0;
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    });
  }

  override update(_time: number, deltaMs: number): void {
    if (!this.simulating) return;

    // 0.25s ceiling: after a long stall, drop the missed time rather than
    // running hundreds of steps and locking the main thread.
    this.acc = Math.min(this.acc + deltaMs / 1000, 0.25);

    while (this.acc >= this.fixedDt) {
      this.elapsed += this.fixedDt;
      this.fixedUpdate(this.fixedDt);
      this.acc -= this.fixedDt;
    }

    this.interpolate(this.acc / this.fixedDt);
  }

  /** Runs at a fixed 120 Hz. Put all simulation here. */
  protected abstract fixedUpdate(dt: number): void;

  /** Optional render-time smoothing between fixed steps. */
  protected interpolate(_alpha: number): void {}

  protected onResize(_width: number, _height: number): void {}

  private handleResize(size: Phaser.Structs.Size): void {
    this.onResize(size.width, size.height);
  }

  /** Sound and haptics together — they almost always fire as a pair. */
  protected sfx(name: SfxName, opts?: { rate?: number; gain?: number; haptic?: 'tap' | 'hit' | 'fail' | 'success' | 'none' }): void {
    audio.play(name, opts);
    switch (opts?.haptic) {
      case 'tap': haptics.tap(); break;
      case 'hit': haptics.hit(); break;
      case 'fail': haptics.fail(); break;
      case 'success': haptics.success(); break;
      default: break;
    }
  }

  /** Camera shake that respects the user's motion preference. */
  protected shake(duration: number, intensity: number): void {
    if (reducedMotion()) return;
    this.cameras.main.shake(duration, intensity);
  }

  protected flash(duration: number, r: number, g: number, b: number): void {
    if (reducedMotion()) return;
    this.cameras.main.flash(duration, r, g, b);
  }
}
