import { blip, noise, chord } from './synth';

export type SfxName =
  // UI
  | 'ui.tap' | 'ui.back' | 'ui.error'
  // Arrow Escape
  | 'coin' | 'die' | 'level.win' | 'game.win' | 'near.miss'
  // Arrow Exit
  | 'slide' | 'blocked' | 'hint' | 'undo'
  // Memory Match
  | 'flip' | 'match' | 'mismatch'
  // Stick Archer
  | 'bow.draw' | 'bow.release' | 'arrow.hit' | 'arrow.miss' | 'turn.begin' | 'headshot'
  // Stack Tower
  | 'block.place' | 'block.perfect' | 'block.fall'
  // Neon Runner
  | 'jump' | 'dash' | 'crash' | 'pickup';

export interface PlayOpts {
  /** Pitch multiplier. 2^(n/12) gives semitone steps — used for combo ladders. */
  rate?: number;
  gain?: number;
}

type Voice = (ctx: AudioContext, out: AudioNode, rate: number, gain: number) => void;

export const VOICES: Record<SfxName, Voice> = {
  // ---- UI ----
  'ui.tap': (c, o, r, g) =>
    blip(c, o, { f0: 660 * r, f1: 880 * r, dur: 0.06, type: 'triangle', gain: 0.14 * g }),
  'ui.back': (c, o, r, g) =>
    blip(c, o, { f0: 520 * r, f1: 340 * r, dur: 0.09, type: 'triangle', gain: 0.14 * g }),
  'ui.error': (c, o, r, g) =>
    blip(c, o, { f0: 200 * r, f1: 140 * r, dur: 0.16, type: 'sawtooth', gain: 0.16 * g }),

  // ---- Arrow Escape ----
  coin: (c, o, r, g) => {
    blip(c, o, { f0: 988 * r, dur: 0.05, type: 'square', gain: 0.12 * g });
    blip(c, o, { f0: 1319 * r, dur: 0.11, type: 'square', gain: 0.12 * g, delay: 0.045 });
  },
  die: (c, o, r, g) => {
    blip(c, o, { f0: 380 * r, f1: 70, dur: 0.42, type: 'sawtooth', gain: 0.2 * g });
    noise(c, o, { dur: 0.3, hz: 900, hzEnd: 120, q: 0.8, gain: 0.16 * g });
  },
  'level.win': (c, o, r, g) =>
    chord(c, o, [0, 4, 7, 12], { root: 523.25 * r, dur: 0.34, gain: 0.2 * g, spread: 0.055 }),
  'game.win': (c, o, r, g) =>
    chord(c, o, [0, 4, 7, 12, 16, 19], { root: 523.25 * r, dur: 0.6, gain: 0.22 * g, spread: 0.075 }),
  'near.miss': (c, o, r, g) =>
    noise(c, o, { dur: 0.14, hz: 2400 * r, hzEnd: 700, q: 2.5, gain: 0.08 * g }),

  // ---- Arrow Exit ----
  slide: (c, o, r, g) =>
    noise(c, o, { dur: 0.2, hz: 700 * r, hzEnd: 2100, q: 1.4, gain: 0.11 * g }),
  blocked: (c, o, r, g) =>
    blip(c, o, { f0: 170 * r, f1: 120 * r, dur: 0.14, type: 'square', gain: 0.16 * g }),
  hint: (c, o, r, g) => {
    blip(c, o, { f0: 784 * r, dur: 0.08, type: 'sine', gain: 0.13 * g });
    blip(c, o, { f0: 1047 * r, dur: 0.14, type: 'sine', gain: 0.13 * g, delay: 0.075 });
  },
  undo: (c, o, r, g) =>
    blip(c, o, { f0: 600 * r, f1: 420 * r, dur: 0.1, type: 'triangle', gain: 0.13 * g }),

  // ---- Memory Match ----
  flip: (c, o, r, g) =>
    noise(c, o, { dur: 0.07, hz: 1700 * r, q: 1.6, gain: 0.1 * g }),
  match: (c, o, r, g) =>
    chord(c, o, [0, 7], { root: 659.25 * r, dur: 0.22, gain: 0.18 * g, spread: 0.04 }),
  mismatch: (c, o, r, g) =>
    blip(c, o, { f0: 300 * r, f1: 200 * r, dur: 0.16, type: 'triangle', gain: 0.13 * g }),

  // ---- Stick Archer ----
  'bow.draw': (c, o, r, g) =>
    noise(c, o, { dur: 0.34, hz: 320 * r, hzEnd: 780, q: 3, gain: 0.07 * g }),
  'bow.release': (c, o, r, g) => {
    noise(c, o, { dur: 0.13, hz: 1500 * r, hzEnd: 500, q: 1.2, gain: 0.17 * g });
    blip(c, o, { f0: 300 * r, f1: 130, dur: 0.1, type: 'triangle', gain: 0.1 * g });
  },
  'arrow.hit': (c, o, r, g) => {
    noise(c, o, { dur: 0.17, hz: 500 * r, hzEnd: 90, q: 0.7, gain: 0.22 * g });
    blip(c, o, { f0: 190 * r, f1: 80, dur: 0.14, type: 'square', gain: 0.13 * g });
  },
  'arrow.miss': (c, o, r, g) =>
    noise(c, o, { dur: 0.16, hz: 420 * r, hzEnd: 160, q: 1, gain: 0.11 * g }),
  'turn.begin': (c, o, r, g) =>
    blip(c, o, { f0: 523 * r, f1: 784 * r, dur: 0.13, type: 'sine', gain: 0.13 * g }),
  headshot: (c, o, r, g) => {
    blip(c, o, { f0: 1400 * r, f1: 420, dur: 0.3, type: 'sawtooth', gain: 0.18 * g });
    chord(c, o, [0, 5, 12], { root: 880 * r, dur: 0.36, gain: 0.16 * g, spread: 0.05 });
  },

  // ---- Stack Tower ----
  'block.place': (c, o, r, g) =>
    blip(c, o, { f0: 240 * r, f1: 150 * r, dur: 0.11, type: 'square', gain: 0.15 * g }),
  // Rate is driven by the combo counter, so this climbs as you keep stacking.
  'block.perfect': (c, o, r, g) => {
    blip(c, o, { f0: 880 * r, dur: 0.07, type: 'square', gain: 0.15 * g });
    blip(c, o, { f0: 1320 * r, dur: 0.13, type: 'square', gain: 0.13 * g, delay: 0.06 });
  },
  'block.fall': (c, o, r, g) =>
    noise(c, o, { dur: 0.34, hz: 600 * r, hzEnd: 80, q: 0.6, gain: 0.11 * g }),

  // ---- Neon Runner ----
  jump: (c, o, r, g) =>
    blip(c, o, { f0: 380 * r, f1: 760 * r, dur: 0.11, type: 'square', gain: 0.13 * g }),
  dash: (c, o, r, g) =>
    noise(c, o, { dur: 0.2, hz: 600 * r, hzEnd: 2600, q: 1.8, gain: 0.13 * g }),
  crash: (c, o, r, g) => {
    noise(c, o, { dur: 0.42, hz: 1100 * r, hzEnd: 70, q: 0.5, gain: 0.2 * g });
    blip(c, o, { f0: 220 * r, f1: 55, dur: 0.36, type: 'sawtooth', gain: 0.16 * g });
  },
  pickup: (c, o, r, g) =>
    blip(c, o, { f0: 1046 * r, f1: 1568 * r, dur: 0.08, type: 'triangle', gain: 0.12 * g }),
};
