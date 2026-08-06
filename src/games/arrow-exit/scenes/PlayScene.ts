import Phaser from 'phaser';
import { BaseScene } from '@core/phaser/BaseScene';
import { palette } from '@core/phaser/palette';
import * as save from '@core/save';
import { randomSeed, dailySeed, todayKey } from '@core/rng';
import { reducedMotion } from '@core/device';
import type { Overlay } from '@core/ui/overlay';
import type { Hud } from '@core/ui/hud';
import type { Toast } from '@core/ui/toast';

import { buildBoard } from '../logic/generate';
import { occupancy, blockerFor, hintTarget } from '../logic/solve';
import { headOf, type Board, type Snake } from '../logic/types';
import {
  centerOf,
  exitPath,
  subPath,
  drawArrow,
  drawTrace,
  type Geom,
  type Vec,
} from '../render/arrow';

export const SIZE = 640;
const PAD = 28;
const MAX_HEARTS = 3;
const SLIDE_SPEED = 15; // cells per second

type State = 'playing' | 'cleared' | 'solved' | 'failed';

export interface ExitDeps {
  overlay: Overlay;
  hud: Hud;
  toast: Toast;
}

interface Exiting {
  snake: Snake;
  s: number;
  path: Vec[];
  extLen: number;
  bodyLen: number;
}

/** A snapshot for undo. Small enough to keep a full stack. */
interface Snapshot {
  removed: number[];
  hearts: number;
}

export class PlayScene extends BaseScene {
  private deps!: ExitDeps;

  private board!: Board;
  private geom!: Geom;
  private state: State = 'playing';

  private levelNum = 1;
  private hearts = MAX_HEARTS;
  private bestLevel = 1;
  private isDaily = false;

  private removed = new Set<number>();
  private exiting: Exiting[] = [];
  private history: Snapshot[] = [];

  private hintId = -1;
  private hintT = 0;
  private hoverId = -1;
  private flashIds: number[] = [];
  private flashT = 0;
  private winT = 0;

  private boardGfx!: Phaser.GameObjects.Graphics;
  private arrowGfx!: Phaser.GameObjects.Graphics;
  private overlayGfx!: Phaser.GameObjects.Graphics;

  constructor() {
    super('play');
  }

  override create(): void {
    super.create();
    this.deps = this.registry.get('deps') as ExitDeps;

    this.cameras.main.setBackgroundColor(palette().surface);

    this.boardGfx = this.add.graphics().setDepth(0);
    this.arrowGfx = this.add.graphics().setDepth(2);
    this.overlayGfx = this.add.graphics().setDepth(1);

    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);

    const kb = this.input.keyboard;
    kb?.on('keydown-H', () => this.useHint());
    kb?.on('keydown-R', () => this.restart());
    kb?.on('keydown-U', () => this.undo());

    const s = save.get('arrow-exit');
    this.levelNum = Math.max(1, s.level);
    this.hearts = s.hearts > 0 ? s.hearts : MAX_HEARTS;
    this.bestLevel = Math.max(s.best, this.levelNum);

    // Resume the *same* board, not merely the same level number. v1 stored only
    // the level and regenerated with Math.random(), so reloading at level 7
    // handed you a different level 7 and silently discarded your progress on it.
    this.loadLevel(this.levelNum, s.seed ?? randomSeed());
  }

  // ---------------------------------------------------------------- level

  private loadLevel(level: number, seed: number, opts: { daily?: boolean } = {}): void {
    this.levelNum = level;
    this.isDaily = opts.daily ?? false;
    this.board = buildBoard(level, seed);
    this.geom = { pad: PAD, cell: (SIZE - PAD * 2) / this.board.size, size: this.board.size };

    this.removed.clear();
    this.exiting = [];
    this.history = [];
    this.hintId = -1;
    this.hoverId = -1;
    this.flashIds = [];
    this.flashT = 0;
    this.winT = 0;
    this.state = 'playing';

    this.bestLevel = Math.max(this.bestLevel, level);
    if (!this.isDaily) {
      save.patch('arrow-exit', {
        level,
        seed,
        hearts: this.hearts,
        best: this.bestLevel,
      });
    }

    this.drawBoard();
    this.updateHud();
  }

  restart(): void {
    if (this.state === 'solved') return;
    this.hearts = MAX_HEARTS;
    this.loadLevel(this.levelNum, this.board.seed, { daily: this.isDaily });
    this.deps.overlay.hide();
  }

  newSeed(): void {
    this.hearts = MAX_HEARTS;
    this.loadLevel(this.levelNum, randomSeed());
    this.deps.overlay.hide();
  }

  startDaily(): void {
    this.hearts = MAX_HEARTS;
    // Everyone gets the same board today — only possible because generation is
    // now a pure function of the seed.
    this.loadLevel(Math.min(this.bestLevel, 12), dailySeed(), { daily: true });
    this.deps.overlay.hide();
    this.deps.toast.show(`Daily puzzle · ${todayKey()}`, 2200);
  }

  // ---------------------------------------------------------------- input

  private boardPointFrom(pointer: Phaser.Input.Pointer): { c: number; r: number } | null {
    const c = Math.floor((pointer.worldX - PAD) / this.geom.cell);
    const r = Math.floor((pointer.worldY - PAD) / this.geom.cell);
    if (c < 0 || r < 0 || c >= this.board.size || r >= this.board.size) return null;
    return { c, r };
  }

  private snakeAt(pointer: Phaser.Input.Pointer): Snake | null {
    const p = this.boardPointFrom(pointer);
    if (!p) return null;
    return occupancy(this.board.snakes, this.removed).get(`${p.c},${p.r}`) ?? null;
  }

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    if (this.state !== 'playing') return;
    const s = this.snakeAt(pointer);
    if (s) this.tap(s);
  }

  private onPointerMove(pointer: Phaser.Input.Pointer): void {
    const s = this.state === 'playing' ? this.snakeAt(pointer) : null;
    this.hoverId = s?.id ?? -1;
  }

  private tap(snake: Snake): void {
    if (this.removed.has(snake.id)) return;

    const occ = occupancy(this.board.snakes, this.removed);
    const blocker = blockerFor(snake, this.board.size, occ);

    if (!blocker) {
      this.history.push({ removed: [...this.removed], hearts: this.hearts });
      this.removed.add(snake.id);
      const { pts, extLen, bodyLen } = exitPath(snake, this.geom);
      this.exiting.push({ snake, s: 0, path: pts, extLen, bodyLen });
      this.hintId = -1;
      this.sfx('slide', { haptic: 'tap' });
      this.updateHud();
      return;
    }

    this.hearts--;
    this.flashIds = [snake.id, blocker.id];
    this.flashT = 0.5;
    this.sfx('blocked', { haptic: 'fail' });
    this.shake(180, 0.008);

    if (this.hearts <= 0) {
      this.state = 'failed';
      this.showFail();
    }
    this.updateHud();
    if (!this.isDaily) save.patch('arrow-exit', { hearts: Math.max(this.hearts, 0) });
  }

  useHint(): void {
    if (this.state !== 'playing') return;
    const target = hintTarget(this.board.snakes, this.board.size, this.removed);
    if (!target) return;
    this.hintId = target.id;
    this.hintT = 1.6;
    this.sfx('hint');
  }

  /**
   * Undo costs a heart back only if one was lost — otherwise it would make the
   * hearts meaningless. Stepping back a correct move is free.
   */
  undo(): void {
    if (this.state === 'failed' || this.state === 'solved') return;
    const snap = this.history.pop();
    if (!snap) {
      this.deps.toast.show('Nothing to undo');
      return;
    }
    this.removed = new Set(snap.removed);
    this.hearts = snap.hearts;
    this.exiting = [];
    this.state = 'playing';
    this.sfx('undo', { haptic: 'tap' });
    this.updateHud();
  }

  // ----------------------------------------------------------------- loop

  protected fixedUpdate(dt: number): void {
    this.flashT = Math.max(0, this.flashT - dt);
    this.hintT = Math.max(0, this.hintT - dt);
    if (this.hintT === 0) this.hintId = -1;

    for (const e of this.exiting) e.s += this.geom.cell * SLIDE_SPEED * dt;
    this.exiting = this.exiting.filter((e) => e.s < e.extLen);

    // Guard on snakes.length: a degenerate empty board must not vacuously
    // "clear" and skip the player forward a level.
    if (
      this.state === 'playing' &&
      this.board.snakes.length > 0 &&
      this.removed.size === this.board.snakes.length &&
      this.exiting.length === 0
    ) {
      this.state = 'cleared';
      this.winT = 0.45; // brief celebration beat before the panel
    } else if (this.state === 'cleared') {
      this.winT -= dt;
      if (this.winT <= 0) {
        this.state = 'solved';
        this.showSolved();
      }
    }

    this.drawArrows();
  }

  // ------------------------------------------------------------- rendering

  private drawBoard(): void {
    const pal = palette();
    const g = this.boardGfx;
    g.clear();

    g.fillStyle(pal.surface2, 1);
    g.fillRoundedRect(PAD - 10, PAD - 10, SIZE - (PAD - 10) * 2, SIZE - (PAD - 10) * 2, 16);

    g.lineStyle(1, pal.line, 1);
    for (let i = 0; i <= this.board.size; i++) {
      const v = PAD + i * this.geom.cell;
      g.beginPath();
      g.moveTo(v, PAD);
      g.lineTo(v, SIZE - PAD);
      g.strokePath();
      g.beginPath();
      g.moveTo(PAD, v);
      g.lineTo(SIZE - PAD, v);
      g.strokePath();
    }
  }

  private drawArrows(): void {
    const pal = palette();
    const g = this.arrowGfx;
    const o = this.overlayGfx;
    g.clear();
    o.clear();

    const flashing = this.flashT > 0 && (this.flashT * 12) % 2 < 1;

    for (const s of this.board.snakes) {
      if (this.removed.has(s.id)) continue;

      const isHover = s.id === this.hoverId;
      const isHint = s.id === this.hintId;
      const isFlash = flashing && this.flashIds.includes(s.id);

      let base = pal.exit;
      if (isFlash) base = pal.escape;
      else if (isHint) base = pal.gold;
      else if (isHover) base = pal.primary;

      const pts = s.cells.map((c) => centerOf(c, this.geom));
      drawArrow(g, pts, s.dir, this.geom.cell, {
        base,
        gloss: 0xffffff,
        alpha: 1,
      });

      if (isHover || isHint) drawTrace(o, s, this.geom, base);
    }

    // Arrows on their way out, sliding along their own path so a bent body
    // straightens as it leaves.
    for (const e of this.exiting) {
      const pts = subPath(e.path, e.s, e.s + e.bodyLen);
      if (pts.length === 0) continue;
      const fade = Math.max(0, 1 - e.s / e.extLen);
      drawArrow(g, pts, e.snake.dir, this.geom.cell, {
        base: pal.memory,
        gloss: 0xffffff,
        alpha: 0.35 + fade * 0.65,
      });
    }

    // A gentle pulse on the hinted arrow.
    if (this.hintId >= 0 && !reducedMotion()) {
      const s = this.board.snakes.find((x) => x.id === this.hintId);
      if (s) {
        const h = centerOf(headOf(s), this.geom);
        const rad = this.geom.cell * (0.45 + Math.sin(this.elapsed * 7) * 0.08);
        o.lineStyle(2, pal.gold, 0.5);
        o.strokeCircle(h.x, h.y, rad);
      }
    }
  }

  // --------------------------------------------------------------- panels

  private showSolved(): void {
    this.sfx('level.win', { haptic: 'success' });

    if (this.isDaily) {
      save.patch('arrow-exit', {
        daily: { date: todayKey(), solved: true, moves: this.board.snakes.length },
      });
      this.deps.overlay.show({
        title: 'Daily solved',
        sub: `${todayKey()} · ${this.board.snakes.length} arrows`,
        tone: 'win',
        stats: [
          { value: this.board.snakes.length, label: 'Arrows' },
          { value: this.hearts, label: 'Hearts left' },
        ],
        actions: [
          { label: 'Back to levels', autofocus: true, onClick: () => this.exitDaily() },
        ],
      });
      return;
    }

    const next = this.levelNum + 1;
    this.bestLevel = Math.max(this.bestLevel, next);
    save.patch('arrow-exit', { best: this.bestLevel });

    this.deps.overlay.show({
      title: 'Board cleared',
      sub: `Level ${this.levelNum}`,
      tone: 'win',
      stats: [
        { value: this.levelNum, label: 'Level' },
        { value: this.board.snakes.length, label: 'Arrows' },
        { value: this.hearts, label: 'Hearts' },
      ],
      actions: [
        {
          label: 'Next level →',
          autofocus: true,
          onClick: () => {
            this.hearts = MAX_HEARTS;
            this.loadLevel(next, randomSeed());
            this.deps.overlay.hide();
          },
        },
        { label: 'Replay', kind: 'ghost', onClick: () => this.restart() },
      ],
    });
  }

  private exitDaily(): void {
    this.isDaily = false;
    this.hearts = MAX_HEARTS;
    const s = save.get('arrow-exit');
    this.loadLevel(Math.max(1, s.level), s.seed ?? randomSeed());
    this.deps.overlay.hide();
  }

  private showFail(): void {
    this.sfx('ui.error', { haptic: 'fail' });
    this.deps.overlay.show({
      title: 'Out of hearts',
      sub: 'The board is still solvable — every level always is.',
      tone: 'lose',
      stats: [
        { value: this.levelNum, label: 'Level' },
        { value: this.board.snakes.length - this.removed.size, label: 'Left' },
      ],
      actions: [
        { label: 'Try again', autofocus: true, onClick: () => this.restart() },
        { label: 'New board', kind: 'ghost', onClick: () => this.newSeed() },
      ],
    });
  }

  resetProgress(): void {
    save.resetGame('arrow-exit');
    this.hearts = MAX_HEARTS;
    this.bestLevel = 1;
    this.loadLevel(1, randomSeed());
    this.deps.overlay.hide();
  }

  private updateHud(): void {
    const left = this.board.snakes.length - this.removed.size;
    this.deps.hud.set('level', this.isDaily ? 'Daily' : this.levelNum);
    this.deps.hud.set('left', `${left}/${this.board.snakes.length}`);
    this.deps.hud.set('hearts', '♥'.repeat(Math.max(this.hearts, 0)) || '—');
    this.deps.hud.set('best', this.bestLevel);
  }
}
