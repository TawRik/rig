// SPDX-FileCopyrightText: 2026 TawRik
// SPDX-License-Identifier: AGPL-3.0-or-later
// What the rig file plays on each sixteenth, read from the desk at that moment. Pure.
//
// A cycle is one bar: setcpm(160/4). Every pattern in the file lands on the sixteenth grid, so each
// sixteenth asks the desk once, as Strudel samples a control pattern at an event's start.
//
// Where a line sets a control twice, the second wins, as `.set()` does in Strudel: every channel's
// gain comes from its fader, never its knob, and the hats lose their "[.3 .8]" accent.
import { hash } from './sound';
import type { Desk } from './desk';

export const BPM = 160;
export const BAR = (60 / BPM) * 4;
export const STEPS = 16;
export const STEP = BAR / STEPS;

export type Voice =
  | 'kick'
  | 'ghost'
  | 'bass'
  | 'jump'
  | 'hat'
  | 'open'
  | 'rim'
  | 'metal'
  | 'white'
  | 'sweep'
  | 'stab'
  | 'lead';

export interface Note {
  voice: Voice;
  /** Seconds it sounds before its release. */
  length: number;
  gain: number;
  pan: number;
  /** MIDI key, for the pitched ones. */
  key?: number;
  /** Low-pass, Hz, and resonance in dB, as Strudel's lpf and lpq. */
  cutoff?: number;
  q?: number;
  /** Bass: filter envelope in octaves, its decay in seconds. */
  env?: number;
  decay?: number;
  distort?: number;
  /** Sends: the hat delay (and its time), the stab and lead room. */
  delay?: number;
  delayTime?: number;
  room?: number;
  /** Kick: how it ducks the bass. */
  duck?: { depth: number; attack: number };
  /** Metal: playback speed. */
  speed?: number;
  /** Bit depth, 8 for the crushed ones. */
  crush?: number;
}

/** C phrygian from C3, as `scale("C:phrygian")` turns n into notes. */
const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10];
export const degree = (n: number) => 48 + 12 * Math.floor(n / 7) + PHRYGIAN[((n % 7) + 7) % 7];

const C2 = 36;
const EB2 = 39;
const C3 = 48;

/** Strudel's `rand` stand-in: the same number for the same moment and salt, 0..1. */
const rand = (cycle: number, step: number, salt: number) =>
  hash((cycle * STEPS + step) * 977 + salt * 7919 + 1);

/** `sine`, 0..1 over a cycle, at `cycles` from the start. */
const sine = (cycles: number) => (Math.sin(2 * Math.PI * cycles) + 1) / 2;

/** `<a b c>`: one a cycle. */
const slow = <T>(list: T[], cycle: number) => list[cycle % list.length];

const STAB_A = [0, null, 3, null, 5, null, 3, null];
const STAB_B = [0, 2, null, 5, null, 3, 0, null];
const LEAD = [0, 3, 5, 7];

export function notes(desk: Desk, cycle: number, step: number): Note[] {
  const out: Note[] = [];
  const at = cycle + step / STEPS;
  const { held, released, range } = desk;
  const on = (...gates: number[]) => gates.every((g) => g > 0.5);

  // ---- orbit 1: kick, the pump's trigger, and the ghost.
  if (step % 4 === 0 && on(released(44), held(37)))
    out.push({
      voice: 'kick',
      length: STEP * 4,
      gain: range(5, 0, 1),
      pan: 0.5,
      distort: range(13, 0, 4),
      duck: { depth: range(14, 0.5, 1), attack: range(15, 0.02, 0.15) },
    });
  if (step === 4 && on(held(37), held(57)))
    out.push({
      voice: 'ghost',
      length: STEP * 4,
      gain: range(49, 0, 0.7),
      pan: 0.5,
      cutoff: 800,
    });

  // ---- orbit 2: the acid bass and its jump, both ducked.
  if (on(held(38))) {
    const twice = held(58) > 0.5;
    if (twice || step % 2 === 0) {
      const i = twice ? step : step / 2;
      const key = [null, C2, null, EB2][i % 4];
      if (key !== null)
        out.push({
          voice: 'bass',
          key,
          length: twice ? STEP : STEP * 2,
          gain: range(6, 0, 1),
          pan: 0.5,
          cutoff: range(16, 150, 1200),
          q: range(17, 4, 24),
          env: range(18, 2, 8),
          decay: range(19, 0.05, 0.3),
          distort: range(20, 0.5, 3),
        });
    }
    if (step === 4 || step === 12)
      out.push({
        voice: 'jump',
        // Its sometimesBy(0.3, x => x.speed(1.5)) changes nothing: speed is for samples.
        key: C3,
        length: STEP * 2,
        gain: 0.4,
        pan: 0.3,
        cutoff: 2000,
        q: 10,
        distort: 1,
      });
  }

  // ---- orbit 3: hats and percussion, steady through the pump.
  if (on(held(39))) {
    out.push({
      voice: 'hat',
      length: STEP,
      gain: range(7, 0, 1),
      pan: 0.3 + 0.4 * sine(at),
      cutoff: range(29, 3000, 9000),
      delay: range(30, 0, 0.4),
      delayTime: 0.125 + 0.125 * held(43),
    });
    if (step === 12 || (step === 4 && on(held(59))))
      out.push({ voice: 'open', length: STEP * 4, gain: 0.5, pan: 0.5 });
    // rim*2 under "~ x": one hit on the half, played twice half the time.
    if (step === 8 || (step === 12 && rand(cycle, 8, 2) < 0.5))
      out.push({ voice: 'rim', length: STEP * 4, gain: 0.45, pan: 0.8 });
  }
  if (on(held(40))) {
    const perc = range(8, 0, 0.5);
    const noise = held(60) > 0.5;
    const every = noise ? 2 : 4;
    if (step % every === 0 && rand(cycle, step, 3) >= 0.6)
      out.push({
        voice: noise ? 'white' : 'metal',
        length: STEP * every,
        gain: perc,
        pan: rand(cycle, step, 4),
        speed: slow([1, 1.5, 0.8], cycle),
        crush: 8,
      });
  }
  if (on(held(64)))
    out.push({
      voice: 'sweep',
      length: STEP,
      gain: 0.3,
      pan: rand(cycle, step, 5),
      cutoff: 400 + 5600 * sine(at / 8),
    });

  // ---- orbit 4: stabs and lead, with their room.
  if (on(held(41))) {
    const n = slow(held(61) > 0.5 ? STAB_B : STAB_A, cycle);
    // "x ~ ~ x ~ ~ x ~" in eighths, reversed a quarter of the time, each hit drawn on its own.
    const forward = [0, 6, 12].includes(step) && rand(cycle, step, 6) >= 0.25;
    const back = [2, 8, 14].includes(step) && rand(cycle, step, 6) < 0.25;
    if (n !== null && (forward || back))
      out.push({
        voice: 'stab',
        key: degree(n),
        length: 0.12,
        gain: range(9, 0, 1),
        pan: 0.5,
        cutoff: range(32, 800, 4000),
        room: range(33, 0, 0.6),
      });
  }
  if (step === 8 && on(held(42)))
    out.push({
      voice: 'lead',
      // `.add()` before `.scale()`: twelve steps of the scale, not twelve semitones.
      key: degree(slow(LEAD, cycle) + 12 * held(62)),
      length: STEP * 4,
      gain: range(10, 0, 1),
      pan: 0.5,
      cutoff: range(34, 600, 3000),
      q: range(35, 0, 15),
      room: range(36, 0, 0.5),
    });

  return out;
}
