import Phaser from 'phaser';
import { scaleConfig, type DesignSize, type Layout } from './scale';
import { palette } from './palette';
import { estimateQuality } from '../device';
import * as audio from '../audio';

export interface LaunchOpts {
  /** id of the element the canvas mounts into. */
  parent: string;
  design: DesignSize;
  layout: Layout;
  scenes: Phaser.Types.Scenes.SceneType[];
  physics?: 'arcade' | false;
  backgroundColor?: number;
  gravityY?: number;
}

/**
 * Creates the game.
 *
 * Called from a dynamic import so the page's shell (nav, HUD, stage skeleton)
 * paints before the engine chunk arrives — the LCP is the shell, not the canvas.
 */
export function launch(o: LaunchOpts): Phaser.Game {
  const pal = palette();
  const low = estimateQuality() === 'low';

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: o.parent,
    backgroundColor: o.backgroundColor ?? pal.surface,
    scale: scaleConfig(o.design, o.layout, o.parent),
    scene: o.scenes,
    physics:
      o.physics === 'arcade'
        ? {
            default: 'arcade',
            arcade: {
              gravity: { x: 0, y: o.gravityY ?? 0 },
              debug: false,
              // Integrate on a fixed step instead of the raw frame delta.
              // Otherwise every hitch in the frame rate feeds straight into how
              // far the body moves that frame, so a constant-speed runner
              // advances unevenly and the whole world appears to judder — worst
              // on exactly the mid-range phones this targets.
              fps: 60,
              fixedStep: true,
            },
          }
        : undefined,
    render: {
      antialias: true,
      roundPixels: false,
      powerPreference: low ? 'low-power' : 'high-performance',
      // WebGL discards its drawing buffer after compositing, so reading the
      // canvas back with drawImage() returns blank — which is exactly why the
      // first attempt at a "is anything actually drawn?" test reported every
      // game as an empty canvas. Opt in behind ?debug so tests can inspect
      // pixels without costing production a copy every frame.
      preserveDrawingBuffer:
        typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug'),
    },
    // Phaser's own audio is unused — every sound is synthesized in @core/audio,
    // so there is nothing to decode and no reason to spin up a second context.
    audio: { noAudio: true },
    banner: false,
    autoFocus: true,
  });

  audio.installUnlockHandler();

  // A page navigation should take the WebGL context with it. Browsers cap the
  // number of live contexts and silently kill the oldest, which shows up much
  // later as a blank canvas on an unrelated page.
  window.addEventListener('pagehide', () => game.destroy(true), { once: true });

  return game;
}

/**
 * Mount point helper: swaps the loading skeleton for the canvas parent once the
 * engine is ready.
 */
export function clearSkeleton(parentId: string): void {
  document.getElementById(parentId)?.classList.remove('is-loading');
}
