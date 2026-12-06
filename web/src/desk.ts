// SPDX-FileCopyrightText: 2026 TawRik
// SPDX-License-Identifier: AGPL-3.0-or-later
// The Launch Control XL as the rig file maps it: 24 knobs, 8 faders, 16 buttons. Pure: no DOM.

export type Kind = 'knob' | 'fader' | 'button';

export interface Control {
  cc: number;
  name: string;
  kind: Kind;
  /** Row on the controller, top first: three of knobs, the faders, two of buttons. */
  row: number;
  col: number;
  /** What a value means, for the label: the range the rig file gives it. */
  range?: [number, number, string];
  /** Named in the file, does nothing (see FREE). */
  free?: boolean;
}

type Row = [Kind, number, [string, [number, number, string]?][]];

const hz = (lo: number, hi: number): [number, number, string] => [lo, hi, 'Hz'];
const amount = (hi = 1, lo = 0): [number, number, string] => [lo, hi, ''];
const s = (lo: number, hi: number): [number, number, string] => [lo, hi, 's'];
const db = (lo: number, hi: number): [number, number, string] => [lo, hi, 'dB'];

/** The file's table, column by column. */
const ROWS: Row[] = [
  [
    'knob',
    13,
    [
      ['bd.distort', amount(4)],
      ['duck.depth', amount(1, 0.5)],
      ['duck.atk', s(0.02, 0.15)],
      ['bass.cutoff', hz(150, 1200)],
      ['bass.q', db(4, 24)],
      ['bass.envdep', amount(8, 2)],
      ['bass.decay', s(0.05, 0.3)],
      ['bass.dist', amount(3, 0.5)],
    ],
  ],
  [
    'knob',
    29,
    [
      ['hat.bright', hz(3000, 9000)],
      ['hat.delay', amount(0.4)],
      ['perc.amt'],
      ['stab.cutoff', hz(800, 4000)],
      ['stab.room', amount(0.6)],
      ['lead.cutoff', hz(600, 3000)],
      ['lead.q', db(0, 15)],
      ['lead.room', amount(0.5)],
    ],
  ],
  [
    'knob',
    49,
    [
      ['ghost.gain', amount(0.7)],
      ['master.trim'],
      ['bd.gain', amount()],
      ['bass.gain', amount()],
      ['hat.gain', amount()],
      ['perc.gain', amount(0.5)],
      ['stab.gain', amount()],
      ['lead.gain', amount()],
    ],
  ],
  [
    'fader',
    5,
    [
      ['bd.gain', amount()],
      ['bass.gain', amount()],
      ['hat.gain', amount()],
      ['perc.gain', amount(0.5)],
      ['stab.gain', amount()],
      ['lead.gain', amount()],
      ['fx.reserved'],
      ['fx.reserved'],
    ],
  ],
  [
    'button',
    37,
    [
      ['mute.bd'],
      ['mute.bass'],
      ['mute.hat'],
      ['mute.perc'],
      ['mute.stab'],
      ['mute.lead'],
      ['fx.halftime'],
      ['duck.off'],
    ],
  ],
  [
    'button',
    57,
    [
      ['bd.ghost'],
      ['bass.acid2x'],
      ['hat.open'],
      ['perc.noise'],
      ['stab.alt'],
      ['lead.octup'],
      ['duck.hard'],
      ['fx.sweep'],
    ],
  ],
];

/** Named in the file, and nothing reaches the sound. perc.amt, master.trim, two faders and
 * duck.hard are read by no line. The six gain knobs are read, then replaced: each channel sets
 * `.gain()` from its knob and again from its fader, and in Strudel the second `.gain()` wins. */
export const FREE = new Set([31, 50, 11, 12, 63, 51, 52, 53, 54, 55, 56]);

export const CONTROLS: Control[] = ROWS.flatMap(([kind, first, names], row) =>
  names.map(([name, range], col) => ({
    cc: first + col,
    name,
    kind,
    row,
    col,
    range,
    free: FREE.has(first + col),
  })),
);

/** Lit sends 0 on this unit, dark sends 127. */
export const LIT = 0;
export const DARK = 127;

/** Where the page starts: as if every control had been set once. Mutes lit, effects dark. */
const START: Record<number, number> = {
  13: 30, 14: 115, 15: 35, 16: 40, 17: 45, 18: 50, 19: 45, 20: 35,
  29: 70, 30: 30, 32: 50, 33: 40, 34: 55, 35: 30, 36: 45,
  49: 70, 51: 110, 52: 100, 53: 90, 54: 90, 55: 85, 56: 80,
  5: 110, 6: 100, 7: 90, 8: 90, 9: 85, 10: 80,
}; // prettier-ignore

export class Desk {
  readonly values = new Uint8Array(128);

  constructor() {
    for (const c of CONTROLS) this.values[c.cc] = c.kind === 'button' ? DARK : (START[c.cc] ?? 0);
    for (let cc = 37; cc <= 42; cc++) this.values[cc] = LIT;
  }

  set(cc: number, value: number) {
    this.values[cc] = Math.max(0, Math.min(127, Math.round(value)));
  }

  /** 0..1, as Strudel's `cc(n)`. */
  cc = (cc: number) => this.values[cc] / 127;
  /** `cc(n).range(lo, hi)`. */
  range = (cc: number, lo: number, hi: number) => lo + (hi - lo) * this.cc(cc);
  /** The file's `held()`: 1 while the button is lit. */
  held = (cc: number) => 1 - this.cc(cc);
  /** The file's `released()`: 1 while it is dark. */
  released = (cc: number) => this.cc(cc);
  lit = (cc: number) => this.held(cc) > 0.5;
}

/** The value as the label shows it. */
export function shown(c: Control, value: number): string {
  if (c.kind === 'button') return value < 64 ? 'lit' : 'dark';
  if (!c.range) return String(value);
  const [lo, hi, unit] = c.range;
  const v = lo + ((hi - lo) * value) / 127;
  if (unit === 'Hz') return `${Math.round(v)} Hz`;
  if (unit === 's') return `${Math.round(v * 1000)} ms`;
  if (unit === 'dB') return `${v.toFixed(1)} dB`;
  return v.toFixed(2);
}
