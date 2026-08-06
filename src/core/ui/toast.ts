/** Transient message pinned to the bottom of a game stage. */
export class Toast {
  private readonly el: HTMLDivElement;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'toast';
    this.el.setAttribute('role', 'status');
    this.el.setAttribute('aria-live', 'polite');
    root.append(this.el);
  }

  show(message: string, ms = 1600): void {
    this.el.textContent = message;
    this.el.classList.add('show');
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.el.classList.remove('show'), ms);
  }

  hide(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.el.classList.remove('show');
  }
}
