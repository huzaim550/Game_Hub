import Phaser from 'phaser';
import { BaseScene } from '@core/phaser/BaseScene';
import { palette, mix } from '@core/phaser/palette';
import * as save from '@core/save';
import { orientation, isTouch, reducedMotion } from '@core/device';
import type { Overlay } from '@core/ui/overlay';
import type { Hud } from '@core/ui/hud';
import { formatTime } from '@core/loop';
import type { AnalogState } from '@core/ui/touch';

import { LEVELS, parseLevel } from '../logic/levels';
import { moveAxis, makeIsWall, overlaps, type IsWall } from '../logic/collision';
import { blockPos } from '../logic/blocks';
import {
  TILE,
  COLS,
  ROWS,
  WORLD_W,
  WORLD_H,
  PLAYER_SIZE,
  BLOCK_SIZE,
  SPEED,
  COLLIDE_PAD,
  RESPAWN_DELAY,
} from '../logic/constants';
import type { ParsedLevel, Coin } from '../logic/types';

type State = 'title' | 'playing' | 'dying' | 'complete' | 'won';

export interface PlayDeps {
  overlay: Overlay;
  hud: Hud;
  touch: AnalogState;
}

const HALF = PLAYER_SIZE / 2;
const BLOCK_HALF = BLOCK_SIZE / 2 - COLLIDE_PAD;

export class PlayScene extends BaseScene {
  private deps!: PlayDeps;

  private state: State = 'title';
  private levelIndex = 0;
  private level!: ParsedLevel;
  private isWall!: IsWall;

  private player = { x: 0, y: 0 };
  private playerImg!: Phaser.GameObjects.Image;
  private blockImgs: Phaser.GameObjects.Image[] = [];
  private coinImgs: Phaser.GameObjects.Image[] = [];
  private goalImg!: Phaser.GameObjects.Image;
  private maze!: Phaser.GameObjects.Graphics;
  private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;

  private deaths = 0;
  private levelDeaths = 0;
  private best: number | null = null;
  private unlocked = 0;
  private levelTime = 0;
  private deathTimer = 0;

  /** Ghost of the player's best run on this level, recorded at 20 Hz. */
  private ghostImg!: Phaser.GameObjects.Image;
  private ghostPath: number[] = [];
  private recording: number[] = [];
  private recordAcc = 0;

  private keys!: Record<string, Phaser.Input.Keyboard.Key>;

  constructor() {
    super('play');
  }

  override create(): void {
    super.create();
    // The overlay, HUD and thumbstick are DOM objects owned by the page, handed
    // in through the registry so the scene never has to reach into the document.
    this.deps = this.registry.get('deps') as PlayDeps;
    const pal = palette();

    this.cameras.main.setBackgroundColor(pal.surface);
    this.cameras.main.setBounds(0, 0, WORLD_W, WORLD_H);

    // The maze is static for the whole level, so it is drawn once into a
    // Graphics object and left alone.
    //
    // This was a RenderTexture + stamp(), which silently drew NOTHING under
    // Phaser 4 — the board rendered as blank white with the player and blocks
    // floating on it. Graphics has no such ambiguity, and 240 rects once per
    // level is free.
    this.maze = this.add.graphics().setDepth(0);

    this.goalImg = this.add.image(0, 0, 'goal').setDepth(1);
    this.ghostImg = this.add.image(0, 0, 'ghost').setDepth(2).setAlpha(0.22).setVisible(false);
    this.playerImg = this.add.image(0, 0, 'player').setDepth(5);

    this.sparks = this.add
      .particles(0, 0, 'spark', {
        lifespan: 620,
        speed: { min: 40, max: 240 },
        scale: { start: 1, end: 0 },
        alpha: { start: 1, end: 0 },
        emitting: false,
      })
      .setDepth(6);

    const kb = this.input.keyboard;
    if (kb) {
      this.keys = kb.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,R,ESC') as Record<
        string,
        Phaser.Input.Keyboard.Key
      >;
      kb.on('keydown-R', () => {
        if (this.state === 'playing') this.die(false);
      });
    }

    const s = save.get('arrow-escape');
    this.levelIndex = Math.min(s.level, LEVELS.length - 1);
    this.deaths = s.totalDeaths;
    this.best = s.best;
    this.unlocked = Math.min(Math.max(s.unlocked, s.level), LEVELS.length - 1);

    this.loadLevel(this.levelIndex);
    this.showTitle();
  }

  // ---------------------------------------------------------------- level

  private loadLevel(i: number): void {
    this.levelIndex = i;
    this.levelDeaths = 0;
    const def = LEVELS[i];
    if (!def) return;

    this.level = parseLevel(def);
    this.isWall = makeIsWall(this.level.map);

    this.drawMaze();

    for (const img of this.blockImgs) img.destroy();
    this.blockImgs = this.level.blocks.map(() => this.add.image(0, 0, 'block').setDepth(4));

    for (const img of this.coinImgs) img.destroy();
    this.coinImgs = this.level.coins.map((c) =>
      this.add.image(c.x, c.y, 'coin').setDepth(3),
    );

    if (this.level.goal) this.goalImg.setPosition(this.level.goal.x, this.level.goal.y);
    this.goalImg.setVisible(this.level.goal !== null);

    const lb = save.get('arrow-escape').levelBest[i];
    this.ghostPath = lb?.ghost ?? [];
    this.ghostImg.setVisible(this.ghostPath.length > 0);

    this.applyCameraMode();
    this.respawn();
    this.updateHud();
  }

  private drawMaze(): void {
    const pal = palette();
    const g = this.maze;
    g.clear();

    // Floor.
    g.fillStyle(pal.surface, 1);
    g.fillRect(0, 0, WORLD_W, WORLD_H);

    // Faint grid dots, so movement has something to read against.
    g.fillStyle(pal.ink, 0.05);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (this.isWall(c, r)) continue;
        g.fillCircle(c * TILE + TILE / 2, r * TILE + TILE / 2, 1.6);
      }
    }

    // Walls, with a lit top edge for a bit of depth.
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (!this.isWall(c, r)) continue;
        const x = c * TILE;
        const y = r * TILE;
        g.fillStyle(pal.line2, 1);
        g.fillRect(x, y, TILE, TILE);
        g.fillStyle(mix(pal.line2, 0xffffff, 0.45), 1);
        g.fillRect(x, y, TILE, 4);
        g.fillStyle(mix(pal.line2, 0x000000, 0.1), 1);
        g.fillRect(x, y + TILE - 3, TILE, 3);
      }
    }
  }

  private respawn(): void {
    this.player = { ...this.level.start };
    for (const c of this.level.coins) c.taken = false;
    this.coinImgs.forEach((img) => img.setVisible(true).setScale(1));
    this.levelTime = 0;
    this.recording = [];
    this.recordAcc = 0;
    this.syncSprites();
  }

  // --------------------------------------------------------------- camera

  /**
   * In portrait the whole 20x12 board letterboxes down to roughly 360x216 —
   * legible, but the player is a 10px square. Zooming in and following is far
   * better than nagging the player to rotate their phone.
   */
  private applyCameraMode(): void {
    const cam = this.cameras.main;
    if (orientation() === 'portrait') {
      cam.setZoom(1.7);
      cam.startFollow(this.playerImg, true, 0.12, 0.12);
    } else {
      cam.setZoom(1);
      cam.stopFollow();
      cam.centerOn(WORLD_W / 2, WORLD_H / 2);
    }
  }

  protected override onResize(): void {
    this.applyCameraMode();
  }

  // ----------------------------------------------------------------- loop

  protected fixedUpdate(dt: number): void {
    if (this.state === 'dying') {
      this.deathTimer -= dt;
      if (this.deathTimer <= 0) {
        this.respawn();
        this.state = 'playing';
      }
      return;
    }

    if (this.state !== 'playing') return;

    this.levelTime += dt;
    this.moveBlocks();
    this.movePlayer(dt);
    this.checkCoins();
    this.checkDeath();
    this.checkGoal();
    this.recordGhost(dt);
    this.syncSprites();
  }

  private moveBlocks(): void {
    for (let i = 0; i < this.level.blocks.length; i++) {
      const b = this.level.blocks[i];
      const img = this.blockImgs[i];
      if (!b || !img) continue;
      const p = blockPos(b, this.levelTime);
      img.setPosition(p.x, p.y);
    }
  }

  private movePlayer(dt: number): void {
    const t = this.deps.touch;
    const k = this.keys ?? {};
    const down = (name: string) => k[name]?.isDown ?? false;

    let dx = 0;
    let dy = 0;
    if (down('LEFT') || down('A') || t.left) dx -= 1;
    if (down('RIGHT') || down('D') || t.right) dx += 1;
    if (down('UP') || down('W') || t.up) dy -= 1;
    if (down('DOWN') || down('S') || t.down) dy += 1;

    if (dx === 0 && dy === 0) return;

    // Analog magnitude from the thumbstick falls straight out; keyboard is
    // always full speed. Normalising diagonals keeps the old feel exactly.
    const len = Math.hypot(dx, dy);
    const analog = t.mag > 0 && (t.left || t.right || t.up || t.down) ? t.mag : 1;
    const step = SPEED * dt * analog;

    moveAxis(this.player, (dx / len) * step, 0, HALF, this.isWall);
    moveAxis(this.player, 0, (dy / len) * step, HALF, this.isWall);
  }

  private checkCoins(): void {
    for (let i = 0; i < this.level.coins.length; i++) {
      const c = this.level.coins[i] as Coin;
      if (c.taken) continue;
      if (!overlaps(this.player, HALF, c, 8)) continue;
      c.taken = true;
      const img = this.coinImgs[i];
      if (img) {
        this.tweens.add({
          targets: img,
          scale: 0,
          alpha: 0,
          duration: 180,
          onComplete: () => img.setVisible(false).setAlpha(1),
        });
      }
      const remaining = this.level.coins.filter((x) => !x.taken).length;
      // Rising pitch as the set is completed — a free sense of progress.
      this.sfx('coin', { rate: 1 + (this.level.coins.length - remaining) * 0.06, haptic: 'tap' });
      this.sparks.setParticleTint(palette().gold);
      this.sparks.emitParticleAt(c.x, c.y, 8);
      this.updateHud();
    }
  }

  private checkDeath(): void {
    for (let i = 0; i < this.level.blocks.length; i++) {
      const b = this.level.blocks[i];
      if (!b) continue;
      const p = blockPos(b, this.levelTime);
      if (overlaps(this.player, HALF - COLLIDE_PAD, p, BLOCK_HALF)) {
        this.die(true);
        return;
      }
    }
  }

  private checkGoal(): void {
    const g = this.level.goal;
    if (!g) return;
    if (this.level.coins.some((c) => !c.taken)) return;
    if (!overlaps(this.player, HALF, g, TILE / 2 - 6)) return;
    this.complete();
  }

  private die(counted: boolean): void {
    if (this.state !== 'playing') return;
    this.state = 'dying';
    this.deathTimer = RESPAWN_DELAY;

    if (counted) {
      this.deaths++;
      this.levelDeaths++;
      save.patch('arrow-escape', { totalDeaths: this.deaths });
    }

    this.sparks.setParticleTint(palette().escape);
    this.sparks.emitParticleAt(this.player.x, this.player.y, 26);
    this.sfx('die', { haptic: 'fail' });
    this.shake(220, 0.012);
    this.flash(180, 255, 77, 109);
    this.updateHud();
  }

  // ------------------------------------------------------------- progress

  private recordGhost(dt: number): void {
    this.recordAcc += dt;
    if (this.recordAcc < 0.05) return; // 20 Hz
    this.recordAcc = 0;
    this.recording.push(Math.round(this.player.x), Math.round(this.player.y));

    if (this.ghostPath.length >= 2) {
      const idx = Math.min(
        (Math.floor(this.levelTime / 0.05) * 2) | 0,
        this.ghostPath.length - 2,
      );
      const gx = this.ghostPath[idx];
      const gy = this.ghostPath[idx + 1];
      if (gx !== undefined && gy !== undefined) this.ghostImg.setPosition(gx, gy);
    }
  }

  private complete(): void {
    this.state = 'complete';
    this.sfx('level.win', { haptic: 'success' });

    const store = save.get('arrow-escape');
    const prev = store.levelBest[this.levelIndex];
    const seconds = Math.round(this.levelTime * 10) / 10;
    const isBest = !prev || seconds < prev.time;

    const levelBest = { ...store.levelBest };
    levelBest[this.levelIndex] = {
      time: isBest ? seconds : prev.time,
      deaths: isBest ? this.levelDeaths : prev.deaths,
      // Only keep the ghost of the fastest run.
      ghost: isBest ? this.recording : prev.ghost,
    };

    this.unlocked = Math.max(this.unlocked, Math.min(this.levelIndex + 1, LEVELS.length - 1));
    save.patch('arrow-escape', { levelBest, unlocked: this.unlocked });

    const last = this.levelIndex + 1 >= LEVELS.length;
    if (last) {
      this.state = 'won';
      const newBest = this.best === null || this.deaths < this.best;
      if (newBest) this.best = this.deaths;
      save.patch('arrow-escape', { best: this.best, level: 0 });
      this.sfx('game.win', { haptic: 'success' });
      this.deps.overlay.show({
        title: 'You escaped',
        sub: newBest ? 'New personal best!' : 'All levels cleared.',
        tone: 'win',
        stats: [
          { value: LEVELS.length, label: 'Levels' },
          { value: this.deaths, label: 'Deaths' },
          { value: this.best ?? '–', label: 'Best' },
        ],
        actions: [
          { label: 'Play again', autofocus: true, onClick: () => this.goToLevel(0, true) },
        ],
      });
      return;
    }

    save.patch('arrow-escape', { level: this.levelIndex + 1 });
    this.deps.overlay.show({
      title: 'Level cleared',
      sub: LEVELS[this.levelIndex]?.name ?? '',
      tone: 'win',
      stats: [
        { value: this.levelIndex + 1, label: 'Level' },
        { value: formatTime(seconds), label: 'Time' },
        { value: this.levelDeaths, label: 'Deaths' },
      ],
      actions: [
        {
          label: 'Next level →',
          autofocus: true,
          onClick: () => this.goToLevel(this.levelIndex + 1, true),
        },
        { label: 'Replay', kind: 'ghost', onClick: () => this.goToLevel(this.levelIndex, true) },
      ],
    });
  }

  goToLevel(i: number, play: boolean): void {
    this.deps.overlay.hide();
    this.deaths = save.get('arrow-escape').totalDeaths;
    this.loadLevel(Math.min(Math.max(i, 0), LEVELS.length - 1));
    save.patch('arrow-escape', { level: this.levelIndex });
    this.state = play ? 'playing' : 'title';
    if (!play) this.showTitle();
  }

  showTitle(): void {
    this.state = 'title';
    this.deps.overlay.show({
      title: 'Arrow Escape',
      sub: isTouch
        ? 'Drag anywhere to move · grab every coin · reach the green square.'
        : 'Arrow keys or WASD · grab every coin · reach the green square. R restarts.',
      stats: [
        { value: this.levelIndex + 1, label: 'Level' },
        { value: this.best ?? '–', label: 'Best deaths' },
      ],
      actions: [
        { label: 'Play ▶', autofocus: true, onClick: () => this.startPlay() },
        { label: 'Levels', kind: 'ghost', onClick: () => this.showLevelSelect() },
      ],
    });
  }

  private startPlay(): void {
    this.deps.overlay.hide();
    this.respawn();
    this.state = 'playing';
  }

  /**
   * There was previously no way to replay level 2 once you had reached level 5;
   * progress only ever moved forward.
   */
  showLevelSelect(): void {
    const store = save.get('arrow-escape');
    const rows = LEVELS.map((l, i) => {
      const locked = i > this.unlocked;
      const b = store.levelBest[i];
      return {
        label: locked ? `🔒 ${i + 1}` : `${i + 1}. ${l.name}${b ? ` · ${formatTime(b.time)}` : ''}`,
        kind: 'ghost' as const,
        onClick: () => {
          if (locked) return;
          this.goToLevel(i, true);
        },
      };
    });

    this.deps.overlay.show({
      title: 'Levels',
      sub: `${this.unlocked + 1} of ${LEVELS.length} unlocked`,
      actions: [...rows, { label: 'Back', kind: 'ghost', onClick: () => this.showTitle() }],
    });
  }

  resetProgress(): void {
    save.resetGame('arrow-escape');
    this.deaths = 0;
    this.best = null;
    this.unlocked = 0;
    this.loadLevel(0);
    this.showTitle();
  }

  // ------------------------------------------------------------- rendering

  private syncSprites(): void {
    this.playerImg.setPosition(this.player.x, this.player.y);
    const allCoins = this.level.coins.every((c) => c.taken);
    this.goalImg.setTexture(allCoins ? 'goal' : 'goalLocked');

    // A gentle pulse on an unlocked exit, unless the player asked for less motion.
    if (allCoins && !reducedMotion()) {
      this.goalImg.setScale(1 + Math.sin(this.elapsed * 5) * 0.05);
    } else {
      this.goalImg.setScale(1);
    }
  }

  private updateHud(): void {
    const remaining = this.level.coins.filter((c) => !c.taken).length;
    this.deps.hud.set('level', `${this.levelIndex + 1}/${LEVELS.length}`);
    this.deps.hud.set('coins', `${this.level.coins.length - remaining}/${this.level.coins.length}`);
    this.deps.hud.set('deaths', this.deaths);
    this.deps.hud.set('name', LEVELS[this.levelIndex]?.name ?? '');
  }
}
