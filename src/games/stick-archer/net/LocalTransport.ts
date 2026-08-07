import { initMatch, applyShot, applyEnd, stateHash, isValidShot } from '@shared/sim/match';
import type { MatchState, Seat } from '@shared/sim/types';
import { Emitter, type ClientCommand, type Transport, type TransportKind } from './transport';
import type { Bot } from '../ai/bot';

export interface LocalOptions {
  seed: number;
  names: [string, string];
  /** Supply a bot to make seat 1 play itself. */
  bot?: Bot;
}

/**
 * Runs the match in this tab.
 *
 * Serves both hot-seat and vs-bot: the only difference is whether a Bot is
 * attached to seat 1. Because the match logic lives in shared/sim, this is the
 * same code the server will run — there is no "offline version" of the rules.
 */
export class LocalTransport implements Transport {
  readonly kind: TransportKind;
  readonly localSeats: Seat[];

  private emitter = new Emitter();
  private state: MatchState;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private started = false;

  constructor(private readonly opts: LocalOptions) {
    this.kind = opts.bot ? 'bot' : 'local';
    this.localSeats = opts.bot ? [0] : [0, 1];
    this.state = initMatch(opts.seed);
  }

  async connect(): Promise<void> {
    // Idempotent, for symmetry with OnlineTransport — the scene may call this
    // after the page already did.
    if (this.started) return;
    this.started = true;
    // Deliver on a later tick so listeners attached right after construction
    // don't miss match/start.
    await Promise.resolve();
    if (this.disposed) return;
    this.emitter.emit({
      t: 'match/start',
      state: this.state,
      you: 0,
      names: this.opts.names,
    });
    this.beginTurn();
  }

  send(cmd: ClientCommand): void {
    if (this.disposed) return;

    switch (cmd.t) {
      case 'shot/fire': {
        if (this.state.over) return;
        // Reject stale or duplicated commands the same way the server will.
        if (cmd.turn !== this.state.turn) return;
        if (!isValidShot(cmd.shot)) return;

        const by = this.state.active;
        const { state, result } = applyShot(this.state, cmd.shot);
        this.state = state;

        this.emitter.emit({
          t: 'shot/result',
          turn: cmd.turn,
          by,
          shot: cmd.shot,
          result,
          hp: [state.archers[0].hp, state.archers[1].hp],
        });

        if (state.over) {
          this.emitter.emit({ t: 'match/end', winner: state.over.winner, reason: state.over.reason });
        } else {
          this.beginTurn();
        }
        return;
      }

      case 'forfeit': {
        const loser = this.localSeats.length === 1 ? 0 : this.state.active;
        this.state = applyEnd(this.state, loser === 0 ? 1 : 0, 'forfeit');
        this.emitter.emit({
          t: 'match/end',
          winner: this.state.over?.winner ?? null,
          reason: 'forfeit',
        });
        return;
      }

      case 'rematch': {
        this.clearBotTimer();
        this.state = initMatch(this.opts.seed + this.state.turn + 1);
        this.emitter.emit({
          t: 'match/start',
          state: this.state,
          you: 0,
          names: this.opts.names,
        });
        this.beginTurn();
        return;
      }
    }
  }

  private beginTurn(): void {
    const s = this.state;
    this.emitter.emit({
      t: 'turn/begin',
      turn: s.turn,
      active: s.active,
      wind: s.wind,
      deadline: Date.now() + s.config.turnMs,
      hash: stateHash(s),
    });

    this.scheduleBot();
  }

  private scheduleBot(): void {
    this.clearBotTimer();
    const bot = this.opts.bot;
    if (!bot || this.state.over || this.state.active !== 1) return;

    // A pause before the bot fires: an instant reply reads as the game not
    // having taken a turn at all.
    const think = 700 + Math.random() * 900;
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      if (this.disposed || this.state.over || this.state.active !== 1) return;
      const shot = bot.chooseShot(this.state, 1);
      this.send({ t: 'shot/fire', turn: this.state.turn, shot });
    }, think);
  }

  private clearBotTimer(): void {
    if (this.botTimer !== null) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
  }

  on(fn: Parameters<Emitter['on']>[0]): () => void {
    return this.emitter.on(fn);
  }

  dispose(): void {
    this.disposed = true;
    this.clearBotTimer();
    this.emitter.clear();
  }
}
