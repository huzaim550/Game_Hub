import Phaser from 'phaser';

/**
 * Runtime texture baking — the "atlas without binary assets" answer.
 *
 * Every sprite in the arcade is drawn once into a Graphics object at boot and
 * frozen into a GPU texture. It costs a few milliseconds, downloads zero bytes,
 * and stays resolution-independent because the source is vector drawing code
 * rather than a fixed-size PNG.
 *
 * Drawing with Graphics every frame instead would work but re-uploads geometry
 * constantly; baking means the maze, the blocks and the coins are all just
 * textured quads the GPU can batch.
 */

export interface TexSpec {
  key: string;
  w: number;
  h: number;
  draw(g: Phaser.GameObjects.Graphics, w: number, h: number): void;
}

export function bake(scene: Phaser.Scene, specs: readonly TexSpec[]): void {
  for (const spec of specs) {
    if (scene.textures.exists(spec.key)) continue;
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    spec.draw(g, spec.w, spec.h);
    g.generateTexture(spec.key, spec.w, spec.h);
    g.destroy();
  }
}

/** Rounded rectangle with an optional border, the arcade's default block look. */
export function roundedRect(
  fill: number,
  opts: { radius?: number; border?: number; borderWidth?: number; alpha?: number } = {},
): TexSpec['draw'] {
  return (g, w, h) => {
    const r = opts.radius ?? Math.min(w, h) * 0.22;
    if (opts.border !== undefined) {
      g.fillStyle(opts.border, 1);
      g.fillRoundedRect(0, 0, w, h, r);
      const bw = opts.borderWidth ?? 2;
      g.fillStyle(fill, opts.alpha ?? 1);
      g.fillRoundedRect(bw, bw, w - bw * 2, h - bw * 2, Math.max(r - bw, 1));
    } else {
      g.fillStyle(fill, opts.alpha ?? 1);
      g.fillRoundedRect(0, 0, w, h, r);
    }
  };
}

export function circle(fill: number, opts: { alpha?: number } = {}): TexSpec['draw'] {
  return (g, w, h) => {
    g.fillStyle(fill, opts.alpha ?? 1);
    g.fillCircle(w / 2, h / 2, Math.min(w, h) / 2);
  };
}

/** A 1x1 white pixel. Tint it to get any solid colour without another texture. */
export const PIXEL: TexSpec = {
  key: 'px',
  w: 1,
  h: 1,
  draw: (g) => {
    g.fillStyle(0xffffff, 1);
    g.fillRect(0, 0, 1, 1);
  },
};
