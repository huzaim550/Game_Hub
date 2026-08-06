/**
 * The chip row above each game board.
 *
 * Each game built this by hand before, with slightly different markup, so the
 * chips lined up differently from page to page.
 */

export interface HudChip {
  key: string;
  label: string;
  value?: string | number;
}

export class Hud {
  private readonly chips = new Map<string, { el: HTMLElement; value: HTMLElement }>();
  private readonly left: HTMLDivElement;
  private readonly right: HTMLDivElement;

  constructor(private readonly root: HTMLElement) {
    this.root.classList.add('hud');
    this.left = document.createElement('div');
    this.left.className = 'hud-group';
    this.right = document.createElement('div');
    this.right.className = 'hud-group';
    this.root.append(this.left, this.right);
  }

  addChips(chips: HudChip[], side: 'left' | 'right' = 'left'): void {
    for (const c of chips) {
      const el = document.createElement('div');
      el.className = 'chip';

      const label = document.createElement('span');
      label.className = 'chip-label';
      label.textContent = c.label;

      const value = document.createElement('span');
      value.textContent = String(c.value ?? '—');

      el.append(label, value);
      (side === 'left' ? this.left : this.right).append(el);
      this.chips.set(c.key, { el, value });
    }
  }

  /** Add an arbitrary control (a button, a select) to the HUD. */
  addControl(el: HTMLElement, side: 'left' | 'right' = 'right'): void {
    (side === 'left' ? this.left : this.right).append(el);
  }

  set(key: string, value: string | number): void {
    const chip = this.chips.get(key);
    if (!chip) return;
    chip.value.textContent = String(value);
  }

  /** Brief highlight, for when a value changes and you want it noticed. */
  flash(key: string): void {
    const chip = this.chips.get(key);
    if (!chip) return;
    chip.el.classList.remove('flash');
    void chip.el.offsetHeight;
    chip.el.classList.add('flash');
    setTimeout(() => chip.el.classList.remove('flash'), 420);
  }

  has(key: string): boolean {
    return this.chips.has(key);
  }
}
