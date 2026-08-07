import Phaser from 'phaser';
import { BaseScene } from '@core/phaser/BaseScene';
import { palette, mix } from '@core/phaser/palette';
import * as save from '@core/save';
import { reducedMotion } from '@core/device';
import type { Overlay } from '@core/ui/overlay';
import type { Toast } from '@core/ui/toast';

import { WORLD_W, WORLD_H, GROUND_Y, ANGLE_UNITS_PER_DEGREE, ANGLE_MAX } from '@shared/sim/constants';
import type { MatchState, Seat, ShotInput, ShotResult, Vec2 } from '@shared/sim/types';
import { drawArcher, drawArrow, emptyPose, type Pose } from '../render/StickFigure';
import type { Transport, MatchEvent } from '../net/transport';

export { WORLD_W, WORLD_H };

export interface DuelDeps {
  overlay: Overlay;
  toast: Toast;
  transport: Transport;
  onExit: () => void;
}

/**
 * Drag distance (world units) that corresponds to 100% power.
 *
 * Was 150, which made the power dial far too twitchy: a modest ~90px pull
 * already produced 87% power, and every mid-range angle overshoots badly above
 * ~70%. The usable window at 45 degrees is 61-67% power, so players pulling
 * what felt like a normal amount sailed the arrow over the opponent every
 * single time — which is why it felt like nothing could ever hit.
 */
const MAX_PULL = 240;

export class DuelScene extends BaseScene {
  private deps!: DuelDeps;
  private unsubscribe: (() => void) | null = null;

  private state: MatchState | null = null;
  private names: [string, string] = ['You', 'Rival'];
  private you: Seat = 0;
  private poses: [Pose, Pose] = [emptyPose(0, 0, 1), emptyPose(0, 0, -1)];

  private terrainGfx!: Phaser.GameObjects.Graphics;
  private figureGfx!: Phaser.GameObjects.Graphics;
  private uiGfx!: Phaser.GameObjects.Graphics;
  private hpText!: [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  private windText!: Phaser.GameObjects.Text;
  private turnText!: Phaser.GameObjects.Text;
  private aimText!: Phaser.GameObjects.Text;

  /** Aiming */
  private dragging = false;
  private dragStart: Vec2 = { x: 0, y: 0 };
  private aim: ShotInput = { angle: 450, power: 60 };
  private inputLocked = true;

  /** Flight animation */
  private flight: { path: Vec2[]; t: number; result: ShotResult; by: Seat } | null = null;
  private pendingHp: [number, number] | null = null;
  /** Where the last arrow landed — used by tests to emulate a player adjusting. */
  private lastImpactX = -1;

  /** Hot-seat curtain */
  private curtain!: Phaser.GameObjects.Container;
  private curtainFor: Seat | null = null;

  private deadline = 0;

  constructor() {
    super('duel');
  }

  override create(): void {
    super.create();
    this.deps = this.registry.get('deps') as DuelDeps;

    this.cameras.main.setBackgroundColor(0x101725);

    this.terrainGfx = this.add.graphics().setDepth(0);
    this.figureGfx = this.add.graphics().setDepth(2);
    this.uiGfx = this.add.graphics().setDepth(3);

    const label = (x: number, align: 'left' | 'right') =>
      this.add
        .text(x, 24, '', { fontFamily: 'system-ui, sans-serif', fontSize: '16px', color: '#ffffff' })
        .setOrigin(align === 'left' ? 0 : 1, 0)
        .setDepth(4);

    this.hpText = [label(28, 'left'), label(WORLD_W - 28, 'right')];
    this.windText = this.add
      .text(WORLD_W / 2, 24, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '15px',
        color: '#9fb0c9',
      })
      .setOrigin(0.5, 0)
      .setDepth(4);
    this.turnText = this.add
      .text(WORLD_W / 2, 50, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '14px',
        color: '#6f8199',
      })
      .setOrigin(0.5, 0)
      .setDepth(4);

    this.aimText = this.add
      .text(0, 0, '', {
        fontFamily: 'ui-monospace, monospace',
        fontSize: '17px',
        color: '#ffd166',
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 1)
      .setDepth(5)
      .setVisible(false);

    this.buildCurtain();

    this.input.on('pointerdown', this.onDown, this);
    this.input.on('pointermove', this.onMove, this);
    this.input.on('pointerup', this.onUp, this);

    if (new URLSearchParams(location.search).has('debug')) {
      (window as unknown as { __duelProbe?: () => unknown }).__duelProbe = () => ({
        aim: { ...this.aim },
        dragging: this.dragging,
        inputLocked: this.inputLocked,
        flying: this.flight !== null,
        turn: this.state?.turn ?? -1,
        active: this.state?.active ?? -1,
        hp: [this.state?.archers[0].hp ?? -1, this.state?.archers[1].hp ?? -1],
        lastImpactX: this.lastImpactX,
        targetX: this.state?.archers[1].x ?? -1,
      });
    }

    this.unsubscribe = this.deps.transport.on((e) => this.handle(e));
    void this.deps.transport.connect();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubscribe?.();
      this.deps.transport.dispose();
    });
  }

  // -------------------------------------------------------------- events

  /**
   * Events that arrived while an arrow was still in the air.
   *
   * The transport is the authority and resolves a shot instantly — it has no
   * idea an animation exists. Applying its events the moment they arrive meant
   * the HUD swapped to the opponent's turn, and the bot began its shot, while
   * the player's arrow was still visibly mid-flight. Holding them until the
   * arrow lands keeps what you see in step with what happened.
   */
  private queued: MatchEvent[] = [];

  private handle(e: MatchEvent): void {
    // match/end is allowed through so the scene can stop accepting input; it
    // already delays its own panel until the flight finishes.
    if (this.flight && e.t !== 'match/end' && e.t !== 'error' && e.t !== 'peer') {
      this.queued.push(e);
      return;
    }
    this.apply(e);
  }

  private drainQueue(): void {
    const pending = this.queued;
    this.queued = [];
    for (const e of pending) this.apply(e);
  }

  private apply(e: MatchEvent): void {
    switch (e.t) {
      case 'match/start':
        this.queued = [];
        this.pendingHp = null;
        this.flight = null;
        this.state = e.state;
        this.you = e.you;
        this.names = e.names;
        this.poses = [
          emptyPose(e.state.archers[0].x, e.state.archers[0].y, 1),
          emptyPose(e.state.archers[1].x, e.state.archers[1].y, -1),
        ];
        this.drawTerrain();
        this.deps.overlay.hide();
        return;

      case 'turn/begin': {
        if (!this.state) return;
        this.state = { ...this.state, turn: e.turn, active: e.active, wind: e.wind };
        this.deadline = e.deadline;
        this.maybeShowCurtain(e.active);
        this.inputLocked = !this.controls(e.active) || this.curtainFor !== null;
        return;
      }

      case 'shot/result': {
        if (!this.state) return;
        this.inputLocked = true;
        // HP is applied when the arrow lands, not when the message arrives —
        // otherwise the health bar drops before the shot has visibly connected.
        this.pendingHp = e.hp;
        this.lastImpactX = e.result.impact.x;
        this.startFlight(e.result, e.by);
        return;
      }

      case 'match/end':
        this.inputLocked = true;
        // Let the arrow land before the panel covers the board.
        this.time.delayedCall(this.flight ? 900 : 300, () => this.showEnd(e.winner, e.reason));
        return;

      case 'peer':
        if (e.status === 'reconnecting') this.deps.toast.show('Opponent reconnecting…', 4000);
        if (e.status === 'left') this.deps.toast.show('Opponent left', 3000);
        return;

      case 'sync':
        this.state = e.state;
        return;

      case 'error':
        this.deps.toast.show(e.message, 3000);
        return;
    }
  }

  private controls(seat: Seat): boolean {
    return this.deps.transport.localSeats.includes(seat);
  }

  // --------------------------------------------------------------- input

  private onDown(pointer: Phaser.Input.Pointer): void {
    if (this.curtainFor !== null) {
      this.hideCurtain();
      return;
    }
    if (this.inputLocked || !this.state) return;
    this.dragging = true;
    this.dragStart = { x: pointer.worldX, y: pointer.worldY };
    this.sfx('bow.draw');
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    if (!this.dragging) return;
    // Drag anywhere and pull back, like a real bow — aiming by grabbing a
    // 20px bow on a phone would be miserable.
    const pull = { x: this.dragStart.x - pointer.worldX, y: this.dragStart.y - pointer.worldY };
    const facing = this.state?.archers[this.state.active].facing ?? 1;

    const len = Math.hypot(pull.x, pull.y);

    // Screen y grows DOWNWARD, so the pull vector's y has to be flipped to get
    // an angle measured up from the horizon — which is what the simulation
    // expects (it uses vy = -sin(angle)).
    //
    // Without the flip, pulling back and down produced a NEGATIVE angle that
    // clamped to 0, so every single shot launched perfectly flat, buried itself
    // in the ground a few metres away, and the turn flipped almost instantly.
    // That is why nothing ever hit and the arrow was barely visible.
    const radians = Math.atan2(-pull.y, pull.x * facing);

    const degrees = (radians * 180) / Math.PI;
    this.aim = {
      angle: clampInt(degrees * ANGLE_UNITS_PER_DEGREE, 0, ANGLE_MAX),
      power: clampInt((Math.min(len, MAX_PULL) / MAX_PULL) * 100, 0, 100),
    };
  }

  private onUp(): void {
    if (!this.dragging || !this.state) return;
    this.dragging = false;
    if (this.inputLocked) return;
    if (this.aim.power < 5) return; // a tap, not a shot

    this.sfx('bow.release', { haptic: 'hit' });
    this.inputLocked = true;
    this.deps.transport.send({ t: 'shot/fire', turn: this.state.turn, shot: this.aim });
  }

  // ------------------------------------------------------------- flight

  private startFlight(result: ShotResult, by: Seat): void {
    this.flight = { path: result.path, t: 0, result, by };
  }

  private finishFlight(): void {
    const f = this.flight;
    this.flight = null;
    if (!f) return;

    if (this.pendingHp && this.state) {
      this.state = {
        ...this.state,
        archers: [
          { ...this.state.archers[0], hp: this.pendingHp[0] },
          { ...this.state.archers[1], hp: this.pendingHp[1] },
        ],
      };
      this.pendingHp = null;
    }

    if (f.result.hit) {
      const victim = f.result.hit.target;
      this.poses[victim].flinch = 1;
      this.sfx(f.result.hit.zone === 'head' ? 'headshot' : 'arrow.hit', { haptic: 'hit' });
      this.shake(220, 0.01);
      if (f.result.hit.zone === 'head') this.deps.toast.show('HEADSHOT', 1500);
    } else {
      this.sfx('arrow.miss');
    }

    // Short beat so the impact registers before the turn visibly changes hands.
    this.time.delayedCall(380, () => this.drainQueue());
  }

  // ------------------------------------------------------------- curtain

  private buildCurtain(): void {
    const bg = this.add.rectangle(0, 0, WORLD_W, WORLD_H, 0x0b1020, 0.97).setOrigin(0, 0);
    const title = this.add
      .text(WORLD_W / 2, WORLD_H / 2 - 20, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '30px',
        color: '#ffffff',
      })
      .setOrigin(0.5);
    const sub = this.add
      .text(WORLD_W / 2, WORLD_H / 2 + 26, 'Tap when ready', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '17px',
        color: '#9fb0c9',
      })
      .setOrigin(0.5);

    this.curtain = this.add.container(0, 0, [bg, title, sub]).setDepth(20).setVisible(false);
    this.curtain.setData('title', title);
  }

  /**
   * Hot-seat is unplayable without this: otherwise player two watches player
   * one line up their shot on the same screen.
   */
  private maybeShowCurtain(active: Seat): void {
    if (this.deps.transport.kind !== 'local') return;
    if (this.deps.transport.localSeats.length < 2) return;

    this.curtainFor = active;
    const title = this.curtain.getData('title') as Phaser.GameObjects.Text;
    title.setText(`Pass to ${this.names[active]}`);
    this.curtain.setVisible(true);
  }

  private hideCurtain(): void {
    this.curtainFor = null;
    this.curtain.setVisible(false);
    this.inputLocked = !this.state || !this.controls(this.state.active);
    this.sfx('turn.begin');
  }

  // ---------------------------------------------------------------- loop

  protected fixedUpdate(dt: number): void {
    if (!this.state) return;

    for (const p of this.poses) {
      p.breathe = reducedMotion() ? 0 : Math.sin(this.elapsed * 2) * 1.5;
      p.flinch = Math.max(0, p.flinch - dt * 2.5);
    }

    const active = this.state.active;
    this.poses[active].draw = this.dragging ? this.aim.power / 100 : 0;
    if (this.dragging) {
      this.poses[active].aim = (this.aim.angle / ANGLE_UNITS_PER_DEGREE) * (Math.PI / 180);
    }

    if (this.flight) {
      // Advance along the sampled path. Duration scales with flight length so a
      // long lob reads as slow and a flat drive as fast.
      this.flight.t += dt * (this.flight.path.length / Math.max(0.9, this.flight.result.steps / 120));
      if (this.flight.t >= this.flight.path.length - 1) this.finishFlight();
    }

    this.render();
  }

  private render(): void {
    const s = this.state;
    if (!s) return;
    const pal = palette();

    const g = this.figureGfx;
    g.clear();

    for (const seat of [0, 1] as Seat[]) {
      const pose = this.poses[seat];
      pose.x = s.archers[seat].x;
      pose.y = s.archers[seat].y;
      pose.defeated = s.archers[seat].hp <= 0;
      drawArcher(g, pose, seat === this.you ? pal.runner : pal.escape);
    }

    if (this.flight) {
      const i = Math.min(Math.floor(this.flight.t), this.flight.path.length - 2);
      const a = this.flight.path[i] as Vec2;
      const b = this.flight.path[i + 1] as Vec2;
      const f = this.flight.t - i;
      const x = a.x + (b.x - a.x) * f;
      const y = a.y + (b.y - a.y) * f;
      drawArrow(g, x, y, Math.atan2(b.y - a.y, b.x - a.x), pal.gold);
    }

    this.drawAimUi();
    this.drawHud();
  }

  private drawAimUi(): void {
    const u = this.uiGfx;
    u.clear();
    if (!this.dragging || !this.state) {
      this.aimText.setVisible(false);
      return;
    }

    const pal = palette();
    const shooter = this.state.archers[this.state.active];
    const origin = { x: shooter.x + shooter.facing * 14, y: shooter.y - 46 };

    // Power arc.
    u.lineStyle(3, mix(pal.gold, pal.escape, this.aim.power / 100), 0.9);
    u.beginPath();
    u.arc(
      origin.x,
      origin.y,
      34,
      0,
      -(this.aim.angle / ANGLE_UNITS_PER_DEGREE) * (Math.PI / 180),
      true,
    );
    u.strokePath();

    // Numeric readout. Without it you are guessing at two hidden values at
    // once, and there is no way to learn from a miss — "a bit less than last
    // time" is only actionable if you can see what last time was.
    this.aimText
      .setPosition(origin.x, origin.y - 62)
      .setText(
        `${(this.aim.angle / ANGLE_UNITS_PER_DEGREE).toFixed(0)}°  ${this.aim.power}%`,
      )
      .setVisible(true);

    // Short aim stub. Deliberately NOT a full trajectory preview — guessing the
    // arc against the wind is the entire game.
    const radians = (this.aim.angle / ANGLE_UNITS_PER_DEGREE) * (Math.PI / 180);
    const len = 30 + (this.aim.power / 100) * 50;
    u.lineStyle(2, pal.gold, 0.8);
    u.beginPath();
    u.moveTo(origin.x, origin.y);
    u.lineTo(
      origin.x + Math.cos(radians) * len * shooter.facing,
      origin.y - Math.sin(radians) * len,
    );
    u.strokePath();
  }

  private drawHud(): void {
    const s = this.state;
    if (!s) return;

    for (const seat of [0, 1] as Seat[]) {
      const a = s.archers[seat];
      const marker = s.active === seat ? '▶ ' : '  ';
      this.hpText[seat].setText(`${marker}${this.names[seat]}  ${a.hp}`);
    }

    const w = Math.round(s.wind);
    const arrow = w === 0 ? '—' : w > 0 ? '→'.repeat(Math.min(3, Math.ceil(Math.abs(w) / 40))) : '←'.repeat(Math.min(3, Math.ceil(Math.abs(w) / 40)));
    this.windText.setText(`wind ${arrow} ${Math.abs(w)}`);

    if (this.inputLocked || this.curtainFor !== null) {
      this.turnText.setText(this.curtainFor !== null ? '' : `${this.names[s.active]}'s turn`);
    } else {
      const left = Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000));
      this.turnText.setText(`your turn · ${left}s · drag to aim`);
    }
  }

  private drawTerrain(): void {
    const g = this.terrainGfx;
    g.clear();

    g.fillStyle(0x161f33, 1);
    g.fillRect(0, GROUND_Y, WORLD_W, WORLD_H - GROUND_Y);
    g.lineStyle(2, palette().archer, 0.5);
    g.beginPath();
    g.moveTo(0, GROUND_Y);
    g.lineTo(WORLD_W, GROUND_Y);
    g.strokePath();

    for (const o of this.state?.config.obstacles ?? []) {
      g.fillStyle(0x22304d, 1);
      g.fillRect(o.x, o.y, o.w, o.h);
    }
  }

  private showEnd(winner: Seat | null, reason: string): void {
    const won = winner === this.you;
    const store = save.get('stick-archer');

    if (this.deps.transport.kind !== 'local' || this.deps.transport.localSeats.length === 1) {
      save.patch('stick-archer', {
        wins: store.wins + (won ? 1 : 0),
        losses: store.losses + (won ? 0 : 1),
      });
    }

    this.sfx(won ? 'game.win' : 'ui.error', { haptic: won ? 'success' : 'fail' });

    const title =
      winner === null
        ? 'Draw'
        : this.deps.transport.localSeats.length === 2
          ? `${this.names[winner]} wins`
          : won
            ? 'You win'
            : 'You lose';

    this.deps.overlay.show({
      title,
      sub: reason === 'forfeit' ? 'By forfeit.' : reason === 'disconnect' ? 'Opponent disconnected.' : '',
      tone: won ? 'win' : 'lose',
      stats: [
        { value: this.state?.archers[0].hp ?? 0, label: this.names[0] },
        { value: this.state?.archers[1].hp ?? 0, label: this.names[1] },
      ],
      actions: [
        {
          label: 'Rematch',
          autofocus: true,
          onClick: () => {
            this.deps.overlay.hide();
            this.deps.transport.send({ t: 'rematch' });
          },
        },
        { label: 'Menu', kind: 'ghost', onClick: () => this.deps.onExit() },
      ],
    });
  }
}

function clampInt(v: number, lo: number, hi: number): number {
  return Math.round(Math.min(Math.max(v, lo), hi));
}
