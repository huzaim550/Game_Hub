/**
 * WebAudio primitives.
 *
 * Everything the arcade plays is generated here at runtime. That is a deliberate
 * constraint: the site ships zero binary assets, so there is no audio to
 * download, decode, or cache, and adding a sound costs a line of config rather
 * than a file.
 */

export interface BlipOpts {
  /** Start frequency, Hz. */
  f0: number;
  /** End frequency for a sweep. Defaults to f0 (no sweep). */
  f1?: number;
  /** Seconds. */
  dur: number;
  type?: OscillatorType;
  gain?: number;
  /** Exponential sweeps sound musical; linear ones sound mechanical. */
  curve?: 'exp' | 'lin';
  /** Seconds to wait before starting, for layered/arpeggiated sounds. */
  delay?: number;
}

export function blip(ctx: AudioContext, out: AudioNode, o: BlipOpts): void {
  const t0 = ctx.currentTime + (o.delay ?? 0);
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  const peak = o.gain ?? 0.25;

  osc.type = o.type ?? 'square';
  osc.frequency.setValueAtTime(o.f0, t0);

  const f1 = o.f1 ?? o.f0;
  if (f1 !== o.f0) {
    if ((o.curve ?? 'exp') === 'exp') {
      // exponentialRamp cannot reach or pass through zero.
      osc.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t0 + o.dur);
    } else {
      osc.frequency.linearRampToValueAtTime(f1, t0 + o.dur);
    }
  }

  // A few ms of attack instead of an instant start — a hard edge on a square
  // wave is an audible click.
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);

  osc.connect(g).connect(out);
  osc.start(t0);
  osc.stop(t0 + o.dur + 0.02);
}

export interface NoiseOpts {
  dur: number;
  /** Bandpass centre, Hz. Omit for unfiltered white noise. */
  hz?: number;
  q?: number;
  gain?: number;
  delay?: number;
  /** Sweep the filter down to this frequency — good for impacts. */
  hzEnd?: number;
}

export function noise(ctx: AudioContext, out: AudioNode, o: NoiseOpts): void {
  const t0 = ctx.currentTime + (o.delay ?? 0);
  const frames = Math.max(1, Math.ceil(ctx.sampleRate * o.dur));
  const buf = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;

  const src = ctx.createBufferSource();
  src.buffer = buf;

  const g = ctx.createGain();
  const peak = o.gain ?? 0.2;
  g.gain.setValueAtTime(peak, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);

  let node: AudioNode = src;
  if (o.hz !== undefined) {
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(o.hz, t0);
    if (o.hzEnd !== undefined) {
      f.frequency.exponentialRampToValueAtTime(Math.max(o.hzEnd, 1), t0 + o.dur);
    }
    f.Q.value = o.q ?? 1;
    src.connect(f);
    node = f;
  }

  node.connect(g).connect(out);
  src.start(t0);
  src.stop(t0 + o.dur + 0.02);
}

/** Semitone offsets from a root frequency, played together or arpeggiated. */
export function chord(
  ctx: AudioContext,
  out: AudioNode,
  semitones: readonly number[],
  o: { root: number; dur: number; gain?: number; type?: OscillatorType; spread?: number },
): void {
  semitones.forEach((s, i) => {
    blip(ctx, out, {
      f0: o.root * Math.pow(2, s / 12),
      dur: o.dur,
      type: o.type ?? 'triangle',
      gain: (o.gain ?? 0.2) / Math.sqrt(semitones.length),
      delay: i * (o.spread ?? 0),
    });
  });
}
