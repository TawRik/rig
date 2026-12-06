// SPDX-FileCopyrightText: 2026 TawRik
// SPDX-License-Identifier: AGPL-3.0-or-later
// The rig, playing: voices for every line of the file, the duck, the hat delay, the room. Pure:
// no audio API, no DOM. One engine renders consecutive chunks and keeps its state between them.
import { falling, filter, hat, hz, kick, METAL, noise, saw, sine } from './synth';
import type { Desk } from './desk';
import { BAR, notes, STEP, STEPS, type Note } from './score';

/** One sounding note: a sample a call, `undefined` once it is over. */
type Sound = () => number | undefined;

interface Playing {
  sound: Sound;
  left: number;
  right: number;
  delay: number;
  room: number;
  ducked: boolean;
  /** Cut by the next of its kind (open hats). */
  cut?: string;
  fade: number;
}

/** Strudel's lpq is the Web Audio peak in dB: as a filter Q. */
const qOf = (db: number) => Math.max(0.5, 10 ** (db / 20));

/** Strudel's distort: louder and squarer as it goes up. */
function shaper(amount: number) {
  if (amount <= 0) return (x: number) => x;
  const k = Math.expm1(amount);
  return (x: number) => ((1 + k) * x) / (1 + k * Math.abs(x)) / (1 + amount * 0.25);
}

const crusher = (bits?: number) => {
  if (!bits) return (x: number) => x;
  const q = 2 ** (bits - 1);
  return (x: number) => Math.round(x * q) / q;
};

/** Linear attack, decay to a sustain, held for `gate`, then released. One call a sample. */
function adsr(
  rate: number,
  a: number,
  d: number,
  sustain: number,
  gate: number,
  r: number,
): () => number | undefined {
  const [A, D, G, R] = [a, d, gate, r].map((t) => Math.max(1, Math.round(t * rate)));
  let n = 0;
  let level = 0;
  let from = 0;
  return () => {
    if (n < A) level = n / A;
    else if (n < A + D) level = 1 - ((1 - sustain) * (n - A)) / D;
    else if (n < G) level = sustain;
    if (n === Math.max(G, A)) from = level;
    if (n >= Math.max(G, A)) {
      const k = n - Math.max(G, A);
      if (k >= R) return undefined;
      level = from * (1 - k / R);
    }
    n++;
    return level;
  };
}

/** For `seconds`, then over. */
const lasting = (rate: number, seconds: number, play: () => number): Sound => {
  let n = Math.round(seconds * rate);
  return () => (n-- > 0 ? play() : undefined);
};

const KICK = { from: 260, to: 50, fall: 0.028, hold: 0.06, decay: 0.2, click: 0.6, drive: 1.4 };
const GHOST = { from: 170, to: 46, fall: 0.03, hold: 0.03, decay: 0.16, click: 0.2, drive: 1.2 };
const CLOSED = { decay: 0.035, tone: 8200, noise: 0.35, level: 1.1 };
const OPEN = { decay: 0.22, tone: 7600, noise: 0.35, level: 0.9 };

function voice(n: Note, rate: number, seed: number): Sound {
  const gain = n.gain;
  const distort = shaper(n.distort ?? 0);
  const crush = crusher(n.crush);
  switch (n.voice) {
    case 'kick': {
      const k = kick(KICK)(rate, seed);
      return lasting(rate, 0.6, () => distort(k()) * gain);
    }
    case 'ghost': {
      const k = kick(GHOST)(rate, seed);
      const low = filter(rate, 'low');
      return lasting(rate, 0.45, () => low(k(), n.cutoff ?? 800, 0.7) * gain);
    }
    case 'bass': {
      const osc = saw(rate);
      const low = filter(rate, 'low');
      const amp = adsr(rate, 0.001, 0.05, 1, n.length, 0.01);
      const env = falling(rate, (n.decay ?? 0.1) / 3);
      const f = hz(n.key ?? 36);
      const q = qOf(n.q ?? 4);
      let t = 0;
      return () => {
        const a = amp();
        if (a === undefined) return undefined;
        // lpa 0.01, then down over lpd.
        const rise = Math.min(1, t++ / (0.01 * rate));
        const e = rise < 1 ? rise : env();
        const cutoff = (n.cutoff ?? 400) * 2 ** ((n.env ?? 4) * e);
        return distort(low(osc(f), cutoff, q)) * a * gain * 0.55;
      };
    }
    case 'jump': {
      const osc = saw(rate);
      const low = filter(rate, 'low');
      const amp = adsr(rate, 0.001, 0.08, 0, n.length, 0.01);
      const f = hz(n.key ?? 48);
      const q = qOf(n.q ?? 10);
      return () => {
        const a = amp();
        return a === undefined ? undefined : distort(low(osc(f), 2000, q)) * a * gain * 0.55;
      };
    }
    case 'hat':
    case 'sweep': {
      const h = hat(CLOSED)(rate, seed);
      const low = filter(rate, 'low');
      return lasting(rate, 0.25, () => low(h(), n.cutoff ?? 9000, 0.7) * gain);
    }
    case 'open': {
      const h = hat(OPEN)(rate, seed);
      return lasting(rate, 1.2, () => h() * gain);
    }
    case 'rim': {
      // A short knock: two tones and a tick of noise, gone in a few milliseconds.
      const a = sine(rate);
      const b = sine(rate);
      const tick = noise(seed);
      const band = filter(rate, 'band');
      const fall = falling(rate, 0.012);
      return lasting(rate, 0.12, () => {
        const e = fall();
        return (a(455) * 0.4 + b(1667) * 0.6 + band(tick(), 2500, 2) * 0.5) * e * gain;
      });
    }
    case 'metal': {
      // The 808's six squares, struck: a clang that rings and is crushed to 8 bits.
      const phases = METAL.map(() => 0);
      const band = filter(rate, 'band');
      const fall = falling(rate, 0.09);
      const speed = n.speed ?? 1;
      return lasting(rate, 0.5, () => {
        let x = 0;
        for (let i = 0; i < METAL.length; i++) {
          phases[i] += (METAL[i] * 4.3 * speed) / rate;
          if (phases[i] >= 1) phases[i] -= 1;
          x += phases[i] < 0.5 ? 1 : -1;
        }
        return crush(band(x / METAL.length, 3400 * speed, 1.6) * fall() * gain * 1.6);
      });
    }
    case 'white': {
      const n0 = noise(seed);
      const amp = adsr(rate, 0.001, 0.05, 1, n.length, 0.01);
      return () => {
        const a = amp();
        return a === undefined ? undefined : crush(n0() * a * gain * 0.5);
      };
    }
    case 'stab': {
      // A square from two saws half a cycle apart.
      const up = saw(rate, 0);
      const down = saw(rate, 0.5);
      const low = filter(rate, 'low');
      const amp = adsr(rate, 0.001, n.length, 0, n.length, 0.01);
      const f = hz(n.key ?? 48);
      return () => {
        const a = amp();
        return a === undefined
          ? undefined
          : low((up(f) - down(f)) * 0.5, n.cutoff ?? 2000, 0.7) * a * gain * 0.45;
      };
    }
    case 'lead': {
      // Five saws, a little apart: the supersaw.
      const spread = [-0.18, -0.09, 0, 0.09, 0.18];
      const oscs = spread.map((_, i) => saw(rate, ((seed + i * 7919) % 1000) / 1000));
      const fs = spread.map((c) => hz((n.key ?? 48) + c));
      const low = filter(rate, 'low');
      const amp = adsr(rate, 0.001, 0.05, 1, n.length, 0.3);
      const q = n.q ? qOf(n.q) : 0.7;
      return () => {
        const a = amp();
        if (a === undefined) return undefined;
        let x = 0;
        for (let i = 0; i < oscs.length; i++) x += oscs[i](fs[i]);
        return low(x / Math.sqrt(oscs.length), n.cutoff ?? 1500, q) * a * gain * 0.4;
      };
    }
  }
}

/** A plain stereo echo: one delay line a side, fed back. */
function echo(rate: number) {
  const size = Math.ceil(rate * 0.5);
  const lines = [new Float32Array(size), new Float32Array(size)];
  let w = 0;
  let time = 0.125 * rate;
  return (x: number, seconds: number): [number, number] => {
    // Glides to a new time, so a change bends instead of clicking.
    time += (seconds * rate - time) * 0.0005;
    const r = w - time;
    const i = Math.floor(r);
    const f = r - i;
    const out = lines.map((line) => {
      const a = line[(i + size) % size];
      const b = line[(i + 1 + size) % size];
      return a + (b - a) * f;
    }) as [number, number];
    // Ping-pong: each side feeds the other.
    lines[0][w] = x + out[1] * 0.3;
    lines[1][w] = out[0] * 0.3;
    w = (w + 1) % size;
    return out;
  };
}

/** A small room: Freeverb's combs and all-passes, at any sample rate. */
function reverb(rate: number) {
  const scale = rate / 44100;
  const make = (lengths: number[], spread: number) =>
    lengths.map((l) => ({ buf: new Float32Array(Math.round((l + spread) * scale)), i: 0, low: 0 }));
  const COMBS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
  const PASSES = [556, 441, 341, 225];
  const sides = [0, 23].map((spread) => ({
    combs: make(COMBS, spread),
    passes: make(PASSES, spread),
  }));
  const feedback = 0.8;
  const damp = 0.3;
  return (x: number): [number, number] =>
    sides.map(({ combs, passes }) => {
      let out = 0;
      for (const c of combs) {
        const y = c.buf[c.i];
        c.low = y * (1 - damp) + c.low * damp;
        c.buf[c.i] = x * 0.015 + c.low * feedback;
        c.i = (c.i + 1) % c.buf.length;
        out += y;
      }
      for (const p of passes) {
        const y = p.buf[p.i];
        p.buf[p.i] = out + y * 0.5;
        p.i = (p.i + 1) % p.buf.length;
        out = y - out;
      }
      return out;
    }) as [number, number];
}

/** Gain on the ducked orbit, `age` seconds after the kick, as superdough ducks: down to
 * 1 - √depth, then an exponential ramp back to 1 over `attack`. */
export function duck(age: number, depth: number, attack: number): number {
  if (age < 0 || depth <= 0) return 1;
  const low = Math.max(0.01, 1 - Math.sqrt(depth));
  // superdough ramps down by the onset; 1 ms here, so the drop never clicks.
  if (age < 0.001) return 1 + (low - 1) * (age / 0.001);
  const back = (age - 0.001) / Math.max(attack, 0.002);
  return back >= 1 ? 1 : low * (1 / low) ** back;
}

/** The kick plays: mute.bd lit and duck.off dark. */
export const kicking = (desk: Desk) => desk.released(44) > 0.5 && desk.held(37) > 0.5;

/** The ducked orbit's level over one bar, as the desk stands: `x` 0..1 across it. */
export function pumpAt(x: number, desk: Desk): number {
  if (!kicking(desk)) return 1;
  const beat = BAR / 4;
  return duck((x * BAR) % beat, desk.range(14, 0.5, 1), desk.range(15, 0.02, 0.15));
}

export function makeEngine(rate: number, desk: Desk) {
  const playing: Playing[] = [];
  const delay = echo(rate);
  const room = reverb(rate);
  const step = STEP * rate;
  const fadeStep = 1 / (0.005 * rate);
  let next = 0;
  let index = 0;
  let pump = { at: -1e9, depth: 0, attack: 0.08 };
  let delayTime = 0.125;
  let seed = 1;

  function start(at: number) {
    const cycle = Math.floor(index / STEPS);
    for (const n of notes(desk, cycle, index % STEPS)) {
      if (n.duck) pump = { at, ...n.duck };
      if (n.delayTime !== undefined) delayTime = n.delayTime;
      const cut = n.voice === 'open' ? 'open' : undefined;
      if (cut) for (const p of playing) if (p.cut === cut) p.fade = Math.min(p.fade, 1);
      const angle = (n.pan * Math.PI) / 2;
      playing.push({
        sound: voice(n, rate, seed++),
        left: Math.cos(angle) * Math.SQRT2,
        right: Math.sin(angle) * Math.SQRT2,
        delay: n.delay ?? 0,
        room: n.room ?? 0,
        ducked: n.voice === 'bass' || n.voice === 'jump',
        cut,
        fade: 2,
      });
    }
    index++;
    next = Math.round(index * step);
  }

  /** Fills both sides from `frame`, samples since the start. */
  return function render(left: Float32Array, right: Float32Array, frame: number) {
    for (let i = 0; i < left.length; i++) {
      const at = frame + i;
      while (at >= next) start(at);
      const ducking = duck((at - pump.at) / rate, pump.depth, pump.attack);
      let l = 0;
      let r = 0;
      let toDelay = 0;
      let toRoom = 0;
      for (let v = playing.length - 1; v >= 0; v--) {
        const p = playing[v];
        let x = p.sound();
        if (x === undefined || p.fade <= 0) {
          playing.splice(v, 1);
          continue;
        }
        if (p.fade <= 1) {
          x *= p.fade;
          p.fade -= fadeStep;
        }
        if (p.ducked) x *= ducking;
        l += x * p.left;
        r += x * p.right;
        toDelay += x * p.delay;
        toRoom += x * p.room;
      }
      const [dl, dr] = delay(toDelay, delayTime);
      const [rl, rr] = room(toRoom);
      left[i] = soft((l + dl + rl) * 0.5);
      right[i] = soft((r + dr + rr) * 0.5);
    }
  };
}

/** Never past full scale. */
const soft = Math.tanh;
