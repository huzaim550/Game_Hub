import Phaser from 'phaser';
import { bake, roundedRect, circle, PIXEL, type TexSpec } from '@core/phaser/textures';
import { palette, mix } from '@core/phaser/palette';
import { TILE, PLAYER_SIZE, BLOCK_SIZE } from '../logic/constants';

/**
 * Bakes every texture the game needs, then hands off.
 *
 * Nothing is loaded over the network — each texture is drawn once with Graphics
 * and frozen. Costs a few ms at boot and zero bytes of download.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  create(): void {
    const pal = palette();

    const specs: TexSpec[] = [
      PIXEL,
      {
        key: 'wall',
        w: TILE,
        h: TILE,
        draw: (g, w, h) => {
          g.fillStyle(pal.line2, 1);
          g.fillRect(0, 0, w, h);
          // A lighter top edge reads as a bevel and gives the maze depth
          // without a second texture or a light pass.
          g.fillStyle(mix(pal.line2, 0xffffff, 0.45), 1);
          g.fillRect(0, 0, w, 4);
          g.fillStyle(mix(pal.line2, 0x000000, 0.08), 1);
          g.fillRect(0, h - 3, w, 3);
        },
      },
      {
        key: 'floor',
        w: TILE,
        h: TILE,
        draw: (g, w, h) => {
          g.fillStyle(pal.surface, 1);
          g.fillRect(0, 0, w, h);
          g.fillStyle(pal.ink, 0.06);
          g.fillCircle(w / 2, h / 2, 1.6);
        },
      },
      {
        key: 'player',
        w: PLAYER_SIZE,
        h: PLAYER_SIZE,
        draw: roundedRect(pal.escape, { radius: 5 }),
      },
      {
        key: 'block',
        w: BLOCK_SIZE,
        h: BLOCK_SIZE,
        draw: (g, w, h) => {
          g.fillStyle(pal.primary, 1);
          g.fillRoundedRect(0, 0, w, h, 6);
          g.fillStyle(mix(pal.primary, 0xffffff, 0.4), 1);
          g.fillRoundedRect(3, 3, w - 6, (h - 6) * 0.42, 4);
        },
      },
      { key: 'coin', w: 16, h: 16, draw: circle(pal.gold) },
      { key: 'goal', w: TILE - 10, h: TILE - 10, draw: roundedRect(0x10b981, { radius: 7 }) },
      { key: 'goalLocked', w: TILE - 10, h: TILE - 10, draw: roundedRect(0xaab0bd, { radius: 7 }) },
      { key: 'spark', w: 6, h: 6, draw: circle(0xffffff) },
      { key: 'ghost', w: PLAYER_SIZE, h: PLAYER_SIZE, draw: roundedRect(0xffffff, { radius: 5 }) },
    ];

    bake(this, specs);
    this.scene.start('play');
  }
}
