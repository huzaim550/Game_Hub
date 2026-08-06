/**
 * Bridges the CSS design tokens into Phaser's 0xRRGGBB colour ints.
 *
 * Reading the values from the live stylesheet rather than hardcoding them means
 * the canvas and the surrounding page can never drift apart — change a token in
 * tokens.css and the game follows.
 */

function toInt(css: string): number {
  const v = css.trim();

  if (v.startsWith('#')) {
    const hex = v.slice(1);
    const full =
      hex.length === 3
        ? hex
            .split('')
            .map((c) => c + c)
            .join('')
        : hex;
    return Number.parseInt(full.slice(0, 6), 16);
  }

  const m = v.match(/rgba?\(([^)]+)\)/);
  if (m?.[1]) {
    const [r = '0', g = '0', b = '0'] = m[1].split(/[,\s/]+/);
    return ((Number(r) & 255) << 16) | ((Number(g) & 255) << 8) | (Number(b) & 255);
  }

  return 0x000000;
}

/** Read a CSS custom property as a Phaser colour. */
export function css(varName: string, fallback = 0x000000): number {
  if (typeof window === 'undefined') return fallback;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(varName);
  return raw ? toInt(raw) : fallback;
}

function build() {
  return {
    bg: css('--bg', 0xf4f5f7),
    surface: css('--surface', 0xffffff),
    surface2: css('--surface-2', 0xfbfbfd),
    ink: css('--ink', 0x14161c),
    muted: css('--muted', 0x8a90a0),
    line: css('--line', 0xe6e8ee),
    line2: css('--line-2', 0xd3d7e0),
    primary: css('--primary', 0x2f6bff),
    gold: css('--gold', 0xffb703),
    escape: css('--escape', 0xff4d6d),
    exit: css('--exit', 0x2f6bff),
    memory: css('--memory', 0x12b886),
    archer: css('--archer', 0x7048e8),
    tower: css('--tower', 0xf76707),
    runner: css('--runner', 0x0ca678),
  };
}

export type Palette = ReturnType<typeof build>;

let cached: Palette | null = null;

export function palette(): Palette {
  cached ??= build();
  return cached;
}

/** Blend two colours. t=0 returns a, t=1 returns b. */
export function mix(a: number, b: number, t: number): number {
  const k = Math.min(Math.max(t, 0), 1);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  return (
    ((ar + (br - ar) * k) << 16) | ((ag + (bg - ag) * k) << 8) | (ab + (bb - ab) * k)
  );
}
