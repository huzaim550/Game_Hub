import Phaser from 'phaser';
import { BaseScene } from '@core/phaser/BaseScene';
import { palette } from '@core/phaser/palette';
import { bake, circle, roundedRect, PIXEL, type TexSpec } from '@core/phaser/textures';
import * as save from '@core/save';
import { mulberry32, randomSeed, type Rng } from '@core/rng';
import { estimateQuality, reducedMotion } from '@core/device';
import type { Overlay } from '@core/ui/overlay';
import type { Hud } from '@core/ui/hud';

import { CHUNKS, pickChunk, chunkWidth, type Chunk } from '../logic/chunks';
import {
  CELL,
  ROWS,
  WORLD_W,
  WORLD_H,
  PLAYER_X,
  PLAYER_W,
  PLAYER_H,
  GRAVITY,
  JUMP_V,
  JUMP_CUT,
  COYOTE_MS,
  JUMP_BUFFER_MS,
  DASH_VX,
  DASH_MS,
  speedFor,
} from '../logic/constants';

export { WORLD_W, WORLD_H };

export interface RunnerDeps {
  overlay: Overlay;
  hud: Hud;
}

export class PlayScene extends BaseScene {
  private deps!: RunnerDeps;

  private player!: Phaser.Types.Physics.Arcade.SpriteWithDynamicBody;
  private solids!: Phaser.Physics.Arcade.StaticGroup;
  private spikes!: Phaser.Physics.Arcade.StaticGroup;
  private coins!: Phaser.Physics.Arcade.StaticGroup;

  private rng: Rng = mulberry32(1);
  private spawnedTo = 0;
  private recent: string[] = [];

  private running = false;
  private startX = 0;
  private distance = 0;
  private coinCount = 0;

  private lastGroundedAt = -Infinity;
  private jumpPressedAt = -Infinity;
  private canDash = false;
  private dashUntil = 0;

  private lowQuality = false;
  private bg!: Phaser.GameObjects.TileSprite[];

  constructor() {
    super('play');
  }

  override create(): void {
    super.create();
    this.deps = this.registry.get('deps') as RunnerDeps;
    this.lowQuality = estimateQuality() === 'low';

    const pal = palette();
    this.cameras.main.setBackgroundColor(0x0d1117);

    bake(this, [
      PIXEL,
      { key: 'nr-player', w: PLAYER_W, h: PLAYER_H, draw: roundedRect(pal.runner, { radius: 7 }) },
      { key: 'nr-coin', w: 18, h: 18, draw: circle(pal.gold) },
      {
        key: 'nr-spike',
        w: CELL,
        h: CELL,
        draw: (g, w, h) => {
          g.fillStyle(pal.escape, 1);
          g.beginPath();
          g.moveTo(w / 2, h * 0.18);
          g.lineTo(w * 0.92, h * 0.95);
          g.lineTo(w * 0.08, h * 0.95);
          g.closePath();
          g.fillPath();
        },
      },
      {
        key: 'nr-solid',
        w: CELL,
        h: CELL,
        draw: (g, w, h) => {
          // Was 0x1b2430 against a 0x0d1117 background — so close in value that
          // the ground was nearly invisible and you couldn't read where the
          // platform edges were.
          g.fillStyle(0x243044, 1);
          g.fillRect(0, 0, w, h);
          g.fillStyle(0x2f3d55, 1);
          g.fillRect(1, 1, w - 2, h - 2);
          // A lit top edge is what sells the neon look at almost zero cost.
          g.fillStyle(pal.runner, 1);
          g.fillRect(0, 0, w, 4);
        },
      },
    ] satisfies TexSpec[]);

    this.buildParallax();

    this.solids = this.physics.add.staticGroup();
    this.spikes = this.physics.add.staticGroup();
    this.coins = this.physics.add.staticGroup();

    this.player = this.physics.add.sprite(PLAYER_X, 100, 'nr-player');
    this.player.setDepth(5);
    this.player.body.setSize(PLAYER_W, PLAYER_H);

    this.physics.add.collider(this.player, this.solids);
    this.physics.add.overlap(this.player, this.spikes, () => this.crash());
    this.physics.add.overlap(this.player, this.coins, (_p, c) =>
      this.collectCoin(c as Phaser.Types.Physics.Arcade.GameObjectWithBody),
    );

    this.input.on('pointerdown', () => this.onJumpPressed());
    this.input.on('pointerup', () => this.onJumpReleased());
    const kb = this.input.keyboard;
    kb?.on('keydown-SPACE', () => this.onJumpPressed());
    kb?.on('keyup-SPACE', () => this.onJumpReleased());
    kb?.on('keydown-UP', () => this.onJumpPressed());
    kb?.on('keydown-R', () => this.reset());

    // Debug-only hook so tests can measure the player's on-screen position and
    // catch camera jitter, which is invisible to a screenshot.
    if (new URLSearchParams(location.search).has('debug')) {
      (window as unknown as { __runnerProbe?: () => unknown }).__runnerProbe = () => ({
        screenX: this.player.x - this.cameras.main.scrollX,
        screenY: this.player.y - this.cameras.main.scrollY,
        vy: this.player.body.velocity.y,
        bodies: this.bodyCount(),
      });
    }

    this.reset();
  }

  private buildParallax(): void {
    const pal = palette();
    this.bg = [];

    // Thin scrolling rules rather than full-height slabs.
    //
    // These were three 110-130px bands of tinted colour stacked up the screen,
    // which read as giant flat rectangles competing with the level instead of
    // sitting behind it. Speed is legible from a few moving lines; it does not
    // need half the screen.
    const layers: { y: number; h: number; color: number; alpha: number }[] = [
      { y: 150, h: 2, color: pal.archer, alpha: 0.35 },
      { y: 250, h: 2, color: pal.exit, alpha: 0.3 },
      { y: 340, h: 3, color: pal.runner, alpha: 0.25 },
    ];

    layers.forEach((l, i) => {
      const t = this.add
        .tileSprite(0, l.y, WORLD_W, l.h, 'px')
        .setOrigin(0, 0)
        .setTint(l.color)
        .setAlpha(l.alpha)
        .setScrollFactor(0)
        .setDepth(-10 + i);
      this.bg.push(t);
    });
  }

  reset(): void {
    this.solids.clear(true, true);
    this.spikes.clear(true, true);
    this.coins.clear(true, true);

    this.rng = mulberry32(randomSeed());
    this.spawnedTo = 0;
    this.recent = [];
    this.distance = 0;
    this.coinCount = 0;
    this.canDash = false;
    this.dashUntil = 0;
    this.lastGroundedAt = -Infinity;
    this.jumpPressedAt = -Infinity;

    this.player.setPosition(PLAYER_X, WORLD_H - CELL - PLAYER_H);
    this.player.setVelocity(0, 0);
    this.player.body.setAllowGravity(true);
    this.player.setGravityY(GRAVITY);
    this.player.setAlpha(1);
    this.startX = this.player.x;

    this.cameras.main.setScroll(0, 0);

    // Two flat chunks up front so nobody dies before they've understood the game.
    this.spawnChunk(CHUNKS[0] as Chunk);
    this.spawnChunk(CHUNKS[0] as Chunk);
    while (this.spawnedTo < WORLD_W * 2) this.spawnNext();

    this.running = true;
    this.deps.overlay.hide();
    this.updateHud();
  }

  private spawnNext(): void {
    const chunk = pickChunk(this.rng, this.distance, speedFor(this.distance), this.recent);
    this.spawnChunk(chunk);
    this.recent.push(chunk.id);
    if (this.recent.length > 3) this.recent.shift();
  }

  private spawnChunk(c: Chunk): void {
    const originX = this.spawnedTo;

    for (let r = 0; r < ROWS; r++) {
      const row = c.rows[r] as string;
      for (let col = 0; col < row.length; col++) {
        const ch = row[col];
        const x = originX + col * CELL + CELL / 2;
        const y = r * CELL + CELL / 2;

        if (ch === '#' || ch === '=') {
          const img = this.solids.create(x, y, 'nr-solid') as Phaser.Physics.Arcade.Sprite;
          if (ch === '=') img.setDisplaySize(CELL, CELL * 0.4).refreshBody();
        } else if (ch === '^') {
          const s = this.spikes.create(x, y, 'nr-spike') as Phaser.Physics.Arcade.Sprite;
          // Forgiving hitbox — a spike that kills on a pixel of overlap feels unfair.
          const body = s.body as Phaser.Physics.Arcade.StaticBody | null;
          body?.setSize(CELL * 0.5, CELL * 0.5);
          body?.setOffset(CELL * 0.25, CELL * 0.4);
        } else if (ch === 'o') {
          this.coins.create(x, y, 'nr-coin');
        }
      }
    }

    this.spawnedTo += chunkWidth(c) * CELL;
  }

  // ---------------------------------------------------------------- input

  private onJumpPressed(): void {
    if (!this.running) return;
    this.jumpPressedAt = this.time.now;

    const grounded = this.player.body.blocked.down || this.player.body.touching.down;
    const coyoteOk = this.time.now - this.lastGroundedAt <= COYOTE_MS;

    if (grounded || coyoteOk) {
      this.jump();
    } else if (this.canDash) {
      this.dash();
    }
  }

  private onJumpReleased(): void {
    // Cutting the rise on release is what gives a one-button runner its full
    // range of jump heights.
    if (this.player.body.velocity.y < 0) {
      this.player.setVelocityY(this.player.body.velocity.y * JUMP_CUT);
    }
  }

  private jump(): void {
    this.player.setVelocityY(JUMP_V);
    this.lastGroundedAt = -Infinity;
    this.jumpPressedAt = -Infinity;
    this.canDash = true;
    this.sfx('jump', { haptic: 'tap' });
  }

  private dash(): void {
    this.canDash = false;
    this.dashUntil = this.time.now + DASH_MS;
    this.player.setVelocityY(0);
    this.sfx('dash', { haptic: 'tap' });
    if (!reducedMotion() && !this.lowQuality) {
      this.cameras.main.zoomTo(1.03, 90, 'Sine.easeOut', true);
      this.time.delayedCall(140, () => this.cameras.main.zoomTo(1, 140, 'Sine.easeOut', true));
    }
  }

  // ----------------------------------------------------------------- loop

  protected fixedUpdate(dt: number): void {
    if (!this.running) return;

    const speed = speedFor(this.distance);
    const dashing = this.time.now < this.dashUntil;

    this.player.setVelocityX(speed + (dashing ? DASH_VX : 0));
    this.player.body.setAllowGravity(!dashing);
    if (dashing) this.player.setVelocityY(0);

    const grounded = this.player.body.blocked.down || this.player.body.touching.down;
    if (grounded) {
      this.lastGroundedAt = this.time.now;
      this.canDash = false;
      // Buffered jump: pressing just before landing still fires.
      if (this.time.now - this.jumpPressedAt <= JUMP_BUFFER_MS) this.jump();
    }

    this.distance = Math.max(0, this.player.x - this.startX);

    for (let i = 0; i < this.bg.length; i++) {
      const layer = this.bg[i];
      if (layer) layer.tilePositionX += speed * dt * (0.15 + i * 0.22);
    }

    this.recycle();

    // Keep the world ahead of the camera.
    while (this.spawnedTo < this.cameras.main.scrollX + WORLD_W * 2) this.spawnNext();

    // Falling into a gap.
    if (this.player.y > WORLD_H + 80) this.crash();

    this.updateHud();
  }

  /**
   * The camera must be pinned to the player EVERY rendered frame.
   *
   * This lived in fixedUpdate, which runs zero-to-many times per frame
   * depending on the accumulator. On frames where it ran zero times, Arcade
   * physics had already advanced the player but the camera had not followed —
   * so the player visibly jittered back and forth against a scrolling world.
   * Anything that must agree with what is on screen belongs here, not in the
   * fixed step.
   */
  protected override interpolate(): void {
    if (!this.player) return;
    this.cameras.main.scrollX = this.player.x - PLAYER_X;
  }

  /**
   * Destroy bodies well behind the camera; an endless run would otherwise leak.
   *
   * The iteration is over a COPY of the children. `getChildren()` returns the
   * group's live array, and destroying a sprite removes it from that array
   * mid-loop — which shifts every later index down and silently skips half the
   * candidates on each pass. Bodies accumulated over a long run, and the
   * physics step got heavier the further you got.
   */
  private recycle(): void {
    const cutoff = this.cameras.main.scrollX - CELL * 4;
    for (const group of [this.solids, this.spikes, this.coins]) {
      for (const child of [...group.getChildren()]) {
        const s = child as Phaser.Physics.Arcade.Sprite;
        if (s.x < cutoff) s.destroy();
      }
    }
  }

  /** Live physics bodies, for the leak regression test. */
  bodyCount(): number {
    return this.solids.getLength() + this.spikes.getLength() + this.coins.getLength();
  }

  private collectCoin(coin: Phaser.Types.Physics.Arcade.GameObjectWithBody): void {
    const sprite = coin as unknown as Phaser.Physics.Arcade.Sprite;
    if (!sprite.active) return;
    sprite.destroy();
    this.coinCount++;
    this.sfx('pickup', { rate: 1 + Math.min(this.coinCount, 12) * 0.03, haptic: 'tap' });
  }

  private crash(): void {
    if (!this.running) return;
    this.running = false;
    this.player.setVelocity(0, 0);
    this.player.body.setAllowGravity(false);
    this.sfx('crash', { haptic: 'fail' });
    this.shake(300, 0.016);

    const metres = Math.floor(this.distance / 10);
    const store = save.get('neon-runner');
    const isBest = metres > store.best;

    save.patch('neon-runner', {
      best: Math.max(store.best, metres),
      bestCoins: Math.max(store.bestCoins, this.coinCount),
      games: store.games + 1,
    });

    this.deps.overlay.show({
      title: isBest ? 'New record!' : 'Crashed',
      sub: isBest ? `${metres} m` : `Best is ${store.best} m`,
      tone: isBest ? 'win' : 'lose',
      stats: [
        { value: metres, label: 'Metres' },
        { value: this.coinCount, label: 'Coins' },
        { value: Math.max(store.best, metres), label: 'Best' },
      ],
      actions: [{ label: 'Run again', autofocus: true, onClick: () => this.reset() }],
    });

    this.updateHud();
  }

  resetProgress(): void {
    save.resetGame('neon-runner');
    this.reset();
  }

  private updateHud(): void {
    const store = save.get('neon-runner');
    this.deps.hud.set('dist', `${Math.floor(this.distance / 10)} m`);
    this.deps.hud.set('coins', this.coinCount);
    this.deps.hud.set('best', `${store.best} m`);
  }
}
