import Phaser from 'phaser';

export interface DesignSize {
  w: number;
  h: number;
}

export type Layout =
  /** Fixed aspect, letterboxed. For games with authored geometry that must not reflow. */
  | 'fit'
  /** World fills the viewport; the scene handles reflow in onResize. */
  | 'responsive';

/**
 * World coordinates stay in design units.
 *
 * The tempting alternative — inflating the backing store by devicePixelRatio
 * and dividing it back out with `zoom` — also multiplies every world
 * coordinate, which would mean re-authoring level geometry that is written in
 * tile units. Not worth it: under FIT the canvas is already being upscaled to
 * the viewport, so an 800x480 backing store is close to native on the phones
 * this targets, and `antialias` covers the rest.
 */
export function scaleConfig(
  design: DesignSize,
  layout: Layout,
  parent: string,
): Phaser.Types.Core.ScaleConfig {
  if (layout === 'responsive') {
    return {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      parent,
      width: '100%',
      height: '100%',
    };
  }

  return {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    parent,
    width: design.w,
    height: design.h,
    autoRound: true,
  };
}
