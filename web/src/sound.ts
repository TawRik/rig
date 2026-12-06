// SPDX-FileCopyrightText: 2026 TawRik
// SPDX-License-Identifier: AGPL-3.0-or-later
// Sounds and patterns shared by the experiments. Pure: no audio API, no DOM.

export const TAU = 2 * Math.PI;

/** A kick, `age` seconds in: a sine falling to 48 Hz, with a click on top. */
export function kick(age: number): number {
  const cycles =
    48 * age +
    220 * 0.03 * (1 - Math.exp(-age / 0.03)) +
    900 * 0.004 * (1 - Math.exp(-age / 0.004));
  return Math.sin(TAU * cycles) * Math.exp(-age / 0.11);
}

/** Deterministic noise, -1..1, from a whole number. */
export function noise(n: number): number {
  return hash(n) * 2 - 1;
}

/** 0..1 from a whole number: always the same for the same number. */
export function hash(n: number): number {
  let h = (n ^ Math.floor(n / 4294967296)) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 15), 0x119de1f3);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Seeded generator for things that only need to look random. */
export function seeded(seed: number): () => number {
  let n = seed;
  return () => hash(n++ * 7919 + seed);
}

/** A hat, `age` seconds in. `frame` picks the noise. */
export function hat(age: number, frame: number, decay = 0.03): number {
  return (noise(frame) - noise(frame - 1)) * 0.5 * Math.exp(-age / decay);
}

/** A saw at `hz`, softened. */
export function saw(age: number, hz: number): number {
  const p = (age * hz) % 1;
  return Math.tanh((2 * p - 1) * 1.5) * 0.7;
}

/** Fades the last 4 ms of a sound that is cut after `length` seconds: no click. */
export const release = (age: number, length: number) =>
  Math.max(0, Math.min(1, (length - age) / 0.004));

/** One sample of a plain techno loop: kick, offbeat bass, hats. `t` in seconds. */
export function loop(t: number, frame: number, bpm: number): number {
  const beat = (t * bpm) / 60;
  const age = ((beat % 1) * 60) / bpm;
  const step = Math.floor(beat * 4) % 4;
  const stepAge = (((beat * 4) % 1) * 60) / bpm / 4;
  const bass =
    step === 0
      ? 0
      : saw(stepAge, 49) * Math.exp(-stepAge / 0.09) * release(stepAge, 15 / bpm) * 0.45;
  const top = step === 2 ? hat(stepAge, frame, 0.05) * 0.5 : hat(stepAge, frame, 0.012) * 0.2;
  return Math.max(-1, Math.min(1, (kick(age) * 0.85 + bass + top) * 0.8));
}
