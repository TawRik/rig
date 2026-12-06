// SPDX-FileCopyrightText: 2026 TawRik
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { CONTROLS, DARK, Desk, FREE, LIT, shown } from './desk';
import { makeEngine, pumpAt } from './engine';
import { degree, notes, STEPS, type Note } from './score';

const BARS = 8;

function control(cc: number) {
  const c = CONTROLS.find((x) => x.cc === cc);
  if (!c) throw new Error(`no control on CC ${cc}`);
  return c;
}

function score(desk: Desk, bars = BARS): Note[][] {
  const out: Note[][] = [];
  for (let c = 0; c < bars; c++) for (let s = 0; s < STEPS; s++) out.push(notes(desk, c, s));
  return out;
}

const at = (desk: Desk, voice: string) =>
  score(desk, 1)
    .map((n, step) => (n.some((x) => x.voice === voice) ? step : -1))
    .filter((s) => s >= 0);

/** Every effect button lit, duck.off left dark: everything the file can play, playing. */
function busy() {
  const d = new Desk();
  for (let cc = 57; cc <= 64; cc++) d.set(cc, LIT);
  return d;
}

const flip = (d: Desk, cc: number) => {
  const c = CONTROLS.find((x) => x.cc === cc);
  d.set(cc, c?.kind === 'button' ? 127 - d.values[cc] : d.values[cc] < 64 ? 127 : 0);
  return d;
};

function play(desk: Desk, seconds: number, rate = 8000, chunk = 240) {
  const render = makeEngine(rate, desk);
  const left = new Float32Array(Math.round(seconds * rate));
  const right = new Float32Array(left.length);
  for (let i = 0; i < left.length; i += chunk)
    render(left.subarray(i, i + chunk), right.subarray(i, i + chunk), i);
  return [left, right];
}

describe('desk', () => {
  it('has the controller: 24 knobs, 8 faders, 16 buttons, one CC each', () => {
    const count = (k: string) => CONTROLS.filter((c) => c.kind === k).length;
    expect([count('knob'), count('fader'), count('button')]).toEqual([24, 8, 16]);
    expect(new Set(CONTROLS.map((c) => c.cc)).size).toBe(48);
  });

  it('reads the buttons backwards, as the unit sends them', () => {
    const d = new Desk();
    d.set(38, LIT);
    expect(d.held(38)).toBe(1);
    d.set(38, DARK);
    expect(d.held(38)).toBe(0);
    expect(shown(control(38), LIT)).toBe('lit');
  });

  it('starts with the mutes lit and everything else dark', () => {
    const d = new Desk();
    for (let cc = 37; cc <= 42; cc++) expect(d.lit(cc)).toBe(true);
    for (const cc of [43, 44, 57, 58, 59, 60, 61, 62, 63, 64]) expect(d.lit(cc)).toBe(false);
  });

  it('takes each gain from the fader, as the second .gain() in a line', () => {
    const kick = (d: Desk) => notes(d, 0, 0).find((n) => n.voice === 'kick')?.gain;
    const d = new Desk();
    d.set(51, 0);
    d.set(5, 127);
    expect(kick(d)).toBe(1);
    d.set(51, 127);
    d.set(5, 0);
    expect(kick(d)).toBe(0);
  });

  it('shows values in the file’s units', () => {
    const cutoff = control(16);
    expect(shown(cutoff, 0)).toBe('150 Hz');
    expect(shown(cutoff, 127)).toBe('1200 Hz');
  });
});

describe('score', () => {
  it('plays four on the floor and a ghost on two', () => {
    expect(at(new Desk(), 'kick')).toEqual([0, 4, 8, 12]);
    expect(at(new Desk(), 'ghost')).toEqual([]);
    expect(at(flip(new Desk(), 57), 'ghost')).toEqual([4]);
  });

  it('lets duck.off take the kick with the pump', () => {
    const d = flip(new Desk(), 44);
    expect(at(d, 'kick')).toEqual([]);
    expect(pumpAt(0.002, d)).toBe(1);
    expect(pumpAt(0.002, new Desk())).toBeLessThan(0.5);
  });

  it('puts the bass on the offbeats, and every other sixteenth on acid2x', () => {
    expect(at(new Desk(), 'bass')).toEqual([2, 6, 10, 14]);
    expect(at(flip(new Desk(), 58), 'bass')).toEqual([1, 3, 5, 7, 9, 11, 13, 15]);
  });

  it('plays stab A every other bar', () => {
    const bars = score(new Desk(), 4).map((n) => n.some((x) => x.voice === 'stab'));
    const per = [0, 1, 2, 3].map((b) => bars.slice(b * STEPS, (b + 1) * STEPS).some(Boolean));
    expect(per).toEqual([true, false, true, false]);
  });

  it('takes lead.octup up twelve steps of the scale: an octave and a minor sixth', () => {
    expect(degree(12) - degree(0)).toBe(20);
    const lead = (d: Desk) => score(d, 1)[8].find((n) => n.voice === 'lead')?.key ?? 0;
    expect(lead(flip(new Desk(), 62)) - lead(new Desk())).toBe(20);
  });

  it('lets every control reach the sound, except the eleven that do nothing', () => {
    for (const c of CONTROLS) {
      const changed = [new Desk(), busy()].some(
        (d) => JSON.stringify(score(d)) !== JSON.stringify(score(flip(d, c.cc))),
      );
      expect(changed, c.name).toBe(!FREE.has(c.cc));
    }
  });
});

describe('engine', () => {
  it('stays in range with everything up, down and on', () => {
    for (const value of [0, 127]) {
      const d = busy();
      for (const c of CONTROLS) if (c.kind !== 'button') d.set(c.cc, value);
      for (const side of play(d, 3))
        expect(side.every((v) => Number.isFinite(v) && Math.abs(v) <= 1)).toBe(true);
    }
  });

  it('makes sound, and the same sound twice', () => {
    const [a] = play(new Desk(), 1.5);
    expect(a.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeGreaterThan(0.3);
    expect(play(new Desk(), 1.5)).toEqual(play(new Desk(), 1.5));
  });

  it('does not care how it is chunked', () => {
    expect(play(busy(), 1.5, 8000, 97)).toEqual(play(busy(), 1.5, 8000, 512));
  });

  it('is silent with every mute dark', () => {
    const d = new Desk();
    for (let cc = 37; cc <= 42; cc++) d.set(cc, DARK);
    const [l] = play(d, 1.5);
    expect(l.every((v) => Math.abs(v) < 1e-6)).toBe(true);
  });
});
