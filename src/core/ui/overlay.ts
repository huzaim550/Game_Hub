import * as audio from '../audio';
import * as haptics from '../haptics';

/**
 * The level-complete / game-over panel.
 *
 * Replaces three separate hand-rolled implementations (statEl/statCell,
 * showTitle/showSolved/showFail, hideOverlay) that had drifted apart. Stays DOM
 * rather than in-canvas even for the Phaser games: real text rendering, real
 * focus management, and screen readers work for free.
 */

export interface OverlayAction {
  label: string;
  kind?: 'primary' | 'ghost';
  onClick: () => void;
  autofocus?: boolean;
}

export interface OverlayStat {
  value: string | number;
  label: string;
}

export interface OverlaySpec {
  title: string;
  sub?: string;
  stats?: OverlayStat[];
  actions: OverlayAction[];
  tone?: 'win' | 'lose' | 'info';
}

export class Overlay {
  private readonly el: HTMLDivElement;
  private readonly card: HTMLDivElement;
  private shown = false;
  private lastFocus: HTMLElement | null = null;

  constructor(private readonly root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'overlay';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-modal', 'true');
    this.el.hidden = true;

    this.card = document.createElement('div');
    this.card.className = 'overlay-card';
    this.el.append(this.card);
    this.root.append(this.el);

    // Keep focus inside the panel while it is up, and let Escape dismiss it via
    // whichever action is marked ghost (conventionally "back"/"cancel").
    this.el.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab' || !this.shown) return;
      const focusable = [...this.card.querySelectorAll<HTMLElement>('button')];
      if (focusable.length === 0) return;
      const first = focusable[0] as HTMLElement;
      const last = focusable[focusable.length - 1] as HTMLElement;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });
  }

  get visible(): boolean {
    return this.shown;
  }

  show(spec: OverlaySpec): void {
    this.lastFocus = document.activeElement as HTMLElement | null;
    this.card.replaceChildren();
    this.el.dataset['tone'] = spec.tone ?? 'info';

    const title = document.createElement('h2');
    title.className = 'overlay-title';
    title.textContent = spec.title;
    this.card.append(title);
    this.el.setAttribute('aria-label', spec.title);

    if (spec.sub) {
      const sub = document.createElement('p');
      sub.className = 'overlay-sub';
      sub.textContent = spec.sub;
      this.card.append(sub);
    }

    if (spec.stats?.length) {
      const wrap = document.createElement('div');
      wrap.className = 'overlay-stats';
      for (const s of spec.stats) {
        const stat = document.createElement('div');
        stat.className = 'stat';
        const v = document.createElement('div');
        v.className = 'stat-value';
        v.textContent = String(s.value);
        const l = document.createElement('div');
        l.className = 'stat-label';
        l.textContent = s.label;
        stat.append(v, l);
        wrap.append(stat);
      }
      this.card.append(wrap);
    }

    const actions = document.createElement('div');
    actions.className = 'overlay-actions';
    let toFocus: HTMLButtonElement | null = null;
    for (const a of spec.actions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn ${a.kind === 'ghost' ? 'btn-ghost' : 'btn-primary'}`;
      btn.textContent = a.label;
      btn.addEventListener('click', () => {
        audio.play('ui.tap');
        haptics.tap();
        a.onClick();
      });
      actions.append(btn);
      if (a.autofocus && !toFocus) toFocus = btn;
    }
    this.card.append(actions);

    this.el.hidden = false;
    // Force a reflow so the .show transition actually runs rather than the
    // element simply appearing in its final state.
    void this.el.offsetHeight;
    this.el.classList.add('show');
    this.shown = true;

    (toFocus ?? this.card.querySelector<HTMLButtonElement>('button'))?.focus();
  }

  hide(): void {
    if (!this.shown) return;
    this.shown = false;
    this.el.classList.remove('show');
    const done = () => {
      if (!this.shown) this.el.hidden = true;
      this.el.removeEventListener('transitionend', done);
    };
    this.el.addEventListener('transitionend', done);
    // transitionend never fires under prefers-reduced-motion, so don't rely on it.
    setTimeout(done, 300);
    this.lastFocus?.focus?.();
  }

  destroy(): void {
    this.el.remove();
  }
}
