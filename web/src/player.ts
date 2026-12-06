// SPDX-FileCopyrightText: 2026 TawRik
// SPDX-License-Identifier: AGPL-3.0-or-later
// Hands samples to the sound card ahead of time, so nothing here depends on a timer being on time.

/** Fills the left and right channel. `frame`: samples since the start, at `rate`. */
export type Source = (left: Float32Array, right: Float32Array, frame: number, rate: number) => void;

/** Seconds per chunk, and how far ahead chunks are scheduled. */
const CHUNK = 0.03;
const AHEAD = 0.12;
const FADE = 0.03;

export interface PlayerOptions {
  level?: number;
  /** Fixed sample rate, for experiments about the sample rate. */
  rate?: number;
}

export class Player {
  playing = false;
  #ctx: AudioContext | undefined;
  #out: GainNode | undefined;
  #timer = 0;
  #next = 0;
  #origin = 0;

  constructor(
    private source: Source,
    private options: PlayerOptions = {},
  ) {}

  /** Seconds heard so far. Negative for the moment before the first sound. */
  get time(): number {
    if (!this.#ctx || !this.playing) return 0;
    return this.#ctx.currentTime - this.#origin - (this.#ctx.outputLatency || 0);
  }

  /** `performance.now()` time at which second 0 is heard. */
  get startedAt(): number {
    return performance.now() - this.time * 1000;
  }

  /** Must be called from a press. */
  async start() {
    if (this.playing) return;
    this.playing = true;
    if (!this.#ctx) {
      const { rate } = this.options;
      this.#ctx = new AudioContext(rate ? { sampleRate: rate } : {});
      // No DC to the speakers.
      const high = new BiquadFilterNode(this.#ctx, { type: 'highpass', frequency: 20 });
      high.connect(this.#ctx.destination);
      this.#out = new GainNode(this.#ctx, { gain: 0 });
      this.#out.connect(high);
    }
    const ctx = this.#ctx;
    await ctx.resume();
    if (!this.playing || !this.#out) return;
    this.#out.gain.cancelScheduledValues(ctx.currentTime);
    this.#out.gain.setTargetAtTime(this.options.level ?? 0.5, ctx.currentTime, FADE / 3);
    this.#next = Math.ceil((ctx.currentTime + 0.06) * ctx.sampleRate);
    this.#origin = this.#next / ctx.sampleRate;
    this.#fill();
  }

  stop() {
    if (!this.playing) return;
    this.playing = false;
    clearTimeout(this.#timer);
    if (!this.#ctx || !this.#out) return;
    this.#out.gain.cancelScheduledValues(this.#ctx.currentTime);
    this.#out.gain.setTargetAtTime(0, this.#ctx.currentTime, FADE / 3);
  }

  #fill() {
    const ctx = this.#ctx;
    if (!ctx || !this.#out || !this.playing) return;
    const { sampleRate: rate } = ctx;
    const first = Math.round(this.#origin * rate);
    // After a stall, skip what nobody can hear any more.
    this.#next = Math.max(this.#next, Math.ceil((ctx.currentTime + 0.01) * rate));
    while (this.#next / rate < ctx.currentTime + AHEAD) {
      const buffer = ctx.createBuffer(2, Math.round(CHUNK * rate), rate);
      this.source(buffer.getChannelData(0), buffer.getChannelData(1), this.#next - first, rate);
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      node.connect(this.#out);
      node.start(this.#next / rate);
      this.#next += buffer.length;
    }
    this.#timer = window.setTimeout(() => this.#fill(), CHUNK * 500);
  }
}

/** A mono source from a function of one sample. */
export const mono =
  (sample: (t: number, frame: number, rate: number) => number): Source =>
  (left, right, frame, rate) => {
    for (let i = 0; i < left.length; i++)
      left[i] = right[i] = sample((frame + i) / rate, frame + i, rate);
  };
