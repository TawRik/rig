// SPDX-FileCopyrightText: 2026 TawRik
// SPDX-License-Identifier: AGPL-3.0-or-later
// Synth parts. Pure: each part keeps its own state, one call a sample.
// The kick and the hat come from another experiment of mine, Loom.

export const TAU = 2 * Math.PI;
export const hz = (key: number) => 440 * 2 ** ((key - 69) / 12);

// ---- parts

/** Noise of its own: the same every time from the same seed. */
export function noise(seed: number) {
  let x = seed >>> 0 || 1;
  return () => {
    x = (x ^ (x << 13)) >>> 0;
    x = (x ^ (x >>> 17)) >>> 0;
    x = (x ^ (x << 5)) >>> 0;
    return x / 2147483648 - 1;
  };
}

/** A saw without the alias whistle (polyBLEP). */
export function saw(rate: number, start = 0) {
  let p = start;
  return (f: number) => {
    const dt = f / rate;
    p += dt;
    if (p >= 1) p -= 1;
    let y = 2 * p - 1;
    if (p < dt) {
      const t = p / dt;
      y -= t + t - t * t - 1;
    } else if (p > 1 - dt) {
      const t = (p - 1) / dt;
      y -= t * t + t + t + 1;
    }
    return y;
  };
}

export function sine(rate: number) {
  let p = 0;
  return (f: number) => {
    p += f / rate;
    if (p >= 1) p -= 1;
    return Math.sin(TAU * p);
  };
}

export type Mode = 'low' | 'band' | 'high';

/** A state-variable filter (Simper's), cutoff and resonance free to move every sample. */
export function filter(rate: number, mode: Mode) {
  let a = 0;
  let b = 0;
  // The tangent is the costly part: worked out again only when the cutoff has moved.
  let was = -1;
  let g = 0;
  let k = 1;
  let a1 = 1;
  return (x: number, cutoff: number, q: number) => {
    if (Math.abs(cutoff - was) > was * 0.004 || 1 / q !== k) {
      was = cutoff;
      g = Math.tan((Math.PI * Math.min(cutoff, rate * 0.45)) / rate);
      k = 1 / q;
      a1 = 1 / (1 + g * (g + k));
    }
    const v3 = x - b;
    const v1 = a1 * a + g * a1 * v3;
    const v2 = b + g * v1;
    a = 2 * v1 - a;
    b = 2 * v2 - b;
    return mode === 'low' ? v2 : mode === 'band' ? v1 : x - k * v1 - v2;
  };
}

/** Rises in `attack` seconds, holds, then falls by e every `decay` seconds. One call a sample. */
export function envelope(rate: number, attack: number, hold: number, decay: number) {
  const rise = 1 / Math.max(1, attack * rate);
  const holds = (attack + hold) * rate;
  const fall = Math.exp(-1 / (decay * rate));
  let n = 0;
  let v = 0;
  return () => {
    if (n < attack * rate) v = Math.min(1, v + rise);
    else if (n >= holds) v *= fall;
    else v = 1;
    n++;
    return v;
  };
}

/** Falls from 1 by e every `time` seconds. One call a sample. */
export function falling(rate: number, time: number) {
  const k = Math.exp(-1 / (time * rate));
  let v = 1 / k;
  return () => (v *= k);
}

/** Drive into a curve, at the same peak. */
export function drive(amount: number) {
  const norm = 1 / Math.tanh(amount);
  return (x: number) => Math.tanh(amount * x) * norm;
}

/** One sound, started: call it once a sample. */
export type Instrument = (rate: number, seed: number) => () => number;

// ---- instruments

export interface KickShape {
  /** Hz it starts at, Hz it falls to, and how fast. */
  from: number;
  to: number;
  fall: number;
  hold: number;
  decay: number;
  click: number;
  drive: number;
}

export const kick =
  (k: KickShape): Instrument =>
  (rate, seed) => {
    const n = noise(seed);
    const air = filter(rate, 'high');
    const pitch = falling(rate, k.fall);
    const body = envelope(rate, 0.0005, k.hold, k.decay);
    const click = falling(rate, 0.0015);
    const hot = drive(k.drive);
    let phase = 0;
    return () => {
      phase += (k.to + (k.from - k.to) * pitch()) / rate;
      if (phase >= 1) phase -= 1;
      const c = click();
      return hot(
        Math.sin(TAU * phase) * body() + (c > 1e-4 ? air(n(), 2500, 0.7) * c * k.click : 0),
      );
    };
  };

/** The 808's six square waves, which nobody tuned to anything. */
export const METAL = [205.3, 304.4, 369.6, 522.7, 540, 800];

export interface HatShape {
  decay: number;
  /** Where the bright band sits, and how much of it is plain noise. */
  tone: number;
  noise: number;
  level: number;
}

export const hat =
  (h: HatShape): Instrument =>
  (rate, seed) => {
    const n = noise(seed);
    const phases = METAL.map(() => 0);
    const band = filter(rate, 'band');
    const air = filter(rate, 'high');
    const e = envelope(rate, 0.0004, 0, h.decay);
    return () => {
      let metal = 0;
      for (let i = 0; i < METAL.length; i++) {
        phases[i] += (METAL[i] * 1.7) / rate;
        if (phases[i] >= 1) phases[i] -= 1;
        metal += phases[i] < 0.5 ? 1 : -1;
      }
      const x = (metal / METAL.length) * (1 - h.noise) + n() * h.noise;
      return air(band(x, h.tone, 1.1), 6500, 0.7) * e() * h.level;
    };
  };
