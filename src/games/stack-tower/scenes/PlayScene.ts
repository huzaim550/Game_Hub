import Phaser from 'phaser';
import { BaseScene } from '@core/phaser/BaseScene';
import { palette } from '@core/phaser/palette';
import { bake, PIXEL } from '@core/phaser/textures';
import * as save from '@core/save';
import { reducedMotion } from '@core/device';
import type { Overlay } from '@core/ui/overlay';
import type { Hud } from '@core/ui/hud';

import {
  initTower,
  step,
  place,
  BLOCK_H,
  WORLD_W,
  WORLD_H,
  type TowerState,
  type Block,
} from '../logic/tower';

export { WORLD_W, WORLD_H };

export interface TowerDeps {
  overlay: Overlay;
  hud: Hud;
}

/** Rows kept visible below the top before we stop drawing them. */
const VISIBLE_ROWS = 14;
/** Screen y where the current block sits. */
const DROP_Y = WORLD_H - 240;

export class PlayScene extends BaseScene {
  private deps!: TowerDeps;
  private tower!: TowerState;
  private running = false;

  private stack!: Phaser.GameObjects.Container;
  private curImg!: Phaser.GameObjects.Image;
  private targetCamY = 0;

  constructor() {
    super('play');
  }

  override create(): void {
    super.create();
    this.deps = this.registry.get('deps') as TowerDeps;

    bake(this, [PIXEL]);
    this.cameras.main.setBackgroundColor(palette().surface);

    this.stack = this.add.container(0, 0).setDepth(1);
    this.curImg = this.add.image(0, DROP_Y, 'px').setDepth(2);

    this.input.on('pointerdown', () => this.drop());
    this.input.keyboard?.on('keydown-SPACE', () => this.drop());
    this.input.keyboard?.on('keydown-R', () => this.reset());

    this.reset();
  }

  reset(): void {
    this.tower = initTower();
    this.stack.removeAll(true);
    this.targetCamY = 0;
    this.stack.y = 0;

    const base = this.tower.blocks[0] as Block;
    this.addBlockImage(base, 0);
    this.syncCur();
    this.running = true;
    this.deps.overlay.hide();
    this.updateHud();
  }

  /** Blocks are one white pixel scaled and tinted — one texture, one draw call each. */
  private addBlockImage(b: Block, height: number): Phaser.GameObjects.Image {
    const img = this.add
      .image(b.x, DROP_Y - height * BLOCK_H, 'px')
      .setDisplaySize(b.w, BLOCK_H)
      .setTint(hueToInt(b.hue));
    this.stack.add(img);

    // Culling: a 300-block tower is 300 images, almost all off-screen.
    if (this.stack.length > VISIBLE_ROWS + 4) {
      const oldest = this.stack.getAt(0) as Phaser.GameObjects.Image | undefined;
      oldest?.destroy();
    }
    return img;
  }

  private syncCur(): void {
    const c = this.tower.cur;
    this.curImg
      .setDisplaySize(c.w, BLOCK_H)
      .setTint(hueToInt(c.hue))
      .setPosition(c.x, DROP_Y - this.tower.height * BLOCK_H + this.stack.y);
  }

  private drop(): void {
    if (!this.running) return;

    const heightBefore = this.tower.height;
    const result = place(this.tower);

    if (result.kind === 'miss') {
      this.running = false;
      this.sfx('crash', { haptic: 'fail' });
      this.shake(280, 0.014);
      this.gameOver();
      return;
    }

    const placed = this.tower.blocks[this.tower.blocks.length - 1] as Block;
    this.addBlockImage(placed, heightBefore + 1);

    if (result.kind === 'perfect') {
      // Rising pitch per combo step — the classic ladder, and the single
      // cheapest way to make a streak feel like it is building.
      this.sfx('block.perfect', {
        rate: Math.pow(2, Math.min(this.tower.combo, 14) / 12),
        haptic: 'success',
      });
      this.flashPerfect(placed, heightBefore + 1);
    } else {
      this.sfx('block.place', { haptic: 'tap' });
      if (result.slice) this.dropSlice(result.slice, heightBefore + 1, placed.hue);
    }

    this.targetCamY = (heightBefore + 1) * BLOCK_H;
    this.syncCur();
    this.updateHud();
  }

  private flashPerfect(b: Block, height: number): void {
    if (reducedMotion()) return;
    const y = DROP_Y - height * BLOCK_H;
    const ring = this.add
      .image(b.x, y, 'px')
      .setDisplaySize(b.w, BLOCK_H)
      .setTint(0xffffff)
      .setDepth(3);
    this.stack.add(ring);
    this.tweens.add({
      targets: ring,
      alpha: 0,
      scaleX: ring.scaleX * 1.25,
      duration: 320,
      onComplete: () => ring.destroy(),
    });
  }

  private dropSlice(slice: { x: number; w: number; side: -1 | 1 }, height: number, hue: number): void {
    const y = DROP_Y - height * BLOCK_H;
    const img = this.add
      .image(slice.x, y, 'px')
      .setDisplaySize(slice.w, BLOCK_H)
      .setTint(hueToInt(hue))
      .setDepth(0);
    this.stack.add(img);

    this.sfx('block.fall');
    this.tweens.add({
      targets: img,
      y: y + WORLD_H,
      x: slice.x + slice.side * 60,
      angle: slice.side * 90,
      alpha: 0.2,
      duration: 700,
      ease: 'Cubic.easeIn',
      onComplete: () => img.destroy(),
    });
  }

  protected fixedUpdate(dt: number): void {
    if (this.running) step(this.tower, dt);

    // Ease the whole stack downward so the tower appears to grow upward.
    this.stack.y += (this.targetCamY - this.stack.y) * Math.min(1, dt * 9);
    this.syncCur();
  }

  private gameOver(): void {
    const store = save.get('stack-tower');
    const isBest = this.tower.height > store.best;

    save.patch('stack-tower', {
      best: Math.max(store.best, this.tower.height),
      bestPerfects: Math.max(store.bestPerfects, this.tower.bestCombo),
      games: store.games + 1,
    });

    this.deps.overlay.show({
      title: isBest ? 'New best!' : 'Tower down',
      sub: isBest ? `${this.tower.height} blocks high` : `Best is ${store.best}`,
      tone: isBest ? 'win' : 'lose',
      stats: [
        { value: this.tower.height, label: 'Blocks' },
        { value: this.tower.score, label: 'Score' },
        { value: this.tower.bestCombo, label: 'Best streak' },
      ],
      actions: [{ label: 'Play again', autofocus: true, onClick: () => this.reset() }],
    });

    this.updateHud();
  }

  resetProgress(): void {
    save.resetGame('stack-tower');
    this.reset();
  }

  private updateHud(): void {
    const store = save.get('stack-tower');
    this.deps.hud.set('height', this.tower.height);
    this.deps.hud.set('streak', this.tower.combo);
    this.deps.hud.set('best', store.best);
  }
}

/** HSL hue (0-360) to a solid, evenly-lit colour. */
function hueToInt(h: number): number {
  return Phaser.Display.Color.HSLToColor(((h % 360) + 360) % 360 / 360, 0.62, 0.56).color;
}
