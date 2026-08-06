/**
 * Touch movement controls.
 *
 * Extracted from Arrow Escape's inline handler so every game gets the same
 * behaviour — including the pointerleave/pointercancel/blur cleanup, without
 * which a finger sliding off a button leaves that direction stuck on forever.
 */

export interface DirState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

export interface AnalogState extends DirState {
  /** 0..1 — how far the stick is pushed. Lets analog speed fall out for free. */
  mag: number;
  /** Unit-ish vector, magnitude <= 1. */
  x: number;
  y: number;
}

export function emptyDir(): AnalogState {
  return { up: false, down: false, left: false, right: false, mag: 0, x: 0, y: 0 };
}

type Dir = keyof DirState;

/**
 * Wire an existing D-pad element. Buttons must carry `data-dir="up|down|left|right"`.
 * Returns a teardown function.
 */
export function mountDpad(root: HTMLElement, out: DirState): () => void {
  const active = new Map<number, Dir>();

  const setDir = (dir: Dir, on: boolean) => {
    out[dir] = on;
  };

  const clearPointer = (id: number) => {
    const dir = active.get(id);
    if (dir === undefined) return;
    active.delete(id);
    // Only release the direction if no other finger is still holding it.
    if (![...active.values()].includes(dir)) setDir(dir, false);
  };

  const onDown = (e: PointerEvent) => {
    const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-dir]');
    const dir = target?.dataset['dir'] as Dir | undefined;
    if (!dir) return;
    e.preventDefault();
    active.set(e.pointerId, dir);
    setDir(dir, true);
    target?.setPointerCapture?.(e.pointerId);
  };

  const onUp = (e: PointerEvent) => clearPointer(e.pointerId);

  const releaseAll = () => {
    for (const dir of active.values()) setDir(dir, false);
    active.clear();
  };

  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  root.addEventListener('pointerleave', onUp);
  // Alt-tabbing mid-press otherwise leaves the player walking into a wall.
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', releaseAll);

  return () => {
    releaseAll();
    root.removeEventListener('pointerdown', onDown);
    root.removeEventListener('pointerup', onUp);
    root.removeEventListener('pointercancel', onUp);
    root.removeEventListener('pointerleave', onUp);
    window.removeEventListener('blur', releaseAll);
    document.removeEventListener('visibilitychange', releaseAll);
  };
}

export interface StickOpts {
  /** Radius in px at which mag reaches 1. */
  radius?: number;
  /** Below this magnitude the stick reads as centred. */
  deadzone?: number;
  /** Called with the visual knob offset, for rendering. */
  onMove?: (dx: number, dy: number, mag: number) => void;
}

/**
 * A floating virtual thumbstick: touch anywhere in `root` to place it, drag to
 * steer. Better than a fixed D-pad on touch because the stick appears under the
 * thumb instead of requiring the thumb to find it.
 */
export function mountStick(root: HTMLElement, out: AnalogState, opts: StickOpts = {}): () => void {
  const radius = opts.radius ?? 56;
  const deadzone = opts.deadzone ?? 0.18;

  let pointerId: number | null = null;
  let originX = 0;
  let originY = 0;

  const reset = () => {
    pointerId = null;
    out.up = out.down = out.left = out.right = false;
    out.mag = 0;
    out.x = 0;
    out.y = 0;
    opts.onMove?.(0, 0, 0);
  };

  const onDown = (e: PointerEvent) => {
    if (pointerId !== null) return;
    pointerId = e.pointerId;
    originX = e.clientX;
    originY = e.clientY;
    root.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  };

  const onMove = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    e.preventDefault();

    let dx = e.clientX - originX;
    let dy = e.clientY - originY;
    const dist = Math.hypot(dx, dy);

    if (dist > radius) {
      // Drag the origin along so the stick never feels like it hit a wall.
      originX = e.clientX - (dx / dist) * radius;
      originY = e.clientY - (dy / dist) * radius;
      dx = (dx / dist) * radius;
      dy = (dy / dist) * radius;
    }

    const mag = Math.min(dist / radius, 1);
    if (mag < deadzone) {
      out.up = out.down = out.left = out.right = false;
      out.mag = 0;
      out.x = 0;
      out.y = 0;
    } else {
      out.mag = mag;
      out.x = dx / radius;
      out.y = dy / radius;
      out.left = out.x < -deadzone;
      out.right = out.x > deadzone;
      out.up = out.y < -deadzone;
      out.down = out.y > deadzone;
    }
    opts.onMove?.(dx, dy, out.mag);
  };

  const onUp = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    reset();
  };

  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  window.addEventListener('blur', reset);

  return () => {
    reset();
    root.removeEventListener('pointerdown', onDown);
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerup', onUp);
    root.removeEventListener('pointercancel', onUp);
    window.removeEventListener('blur', reset);
  };
}
