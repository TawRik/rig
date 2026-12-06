// SPDX-FileCopyrightText: 2026 TawRik
// SPDX-License-Identifier: AGPL-3.0-or-later
// What every demo does: one play button, one drawing, silence when the page is left.
import type { Player } from './player';

export function need<T extends Element>(root: Element, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`demo: missing ${selector}`);
  return el;
}

/** Draws in CSS pixels. `t`: seconds heard, 0 while stopped. */
export type Draw = (c: CanvasRenderingContext2D, w: number, h: number, t: number) => void;

export interface DemoOptions {
  player?: Player;
  draw?: Draw;
  onStart?: () => void;
  onStop?: () => void;
  /** Keep going in a hidden tab. */
  hidden?: boolean;
}

export function startDemo(root: HTMLElement, options: DemoOptions) {
  const { player, draw, onStart, onStop } = options;
  const button = root.querySelector<HTMLButtonElement>('.play');
  const canvas = root.querySelector('canvas');
  const c = canvas?.getContext('2d');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let raf = 0;
  let running = false;
  let began = 0;

  const time = () => {
    if (!running) return 0;
    return player ? Math.max(0, player.time) : (performance.now() - began) / 1000;
  };

  function redraw() {
    if (!canvas || !c || !draw) return;
    const scale = devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
    }
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.clearRect(0, 0, w, h);
    c.fillStyle = c.strokeStyle = getComputedStyle(root).color;
    c.lineWidth = 1.25;
    draw(c, w, h, time());
  }

  function frame() {
    redraw();
    if (running) raf = requestAnimationFrame(frame);
  }

  /** Reduced motion: the picture still follows, four times a second. */
  function slow() {
    redraw();
    if (running) raf = window.setTimeout(slow, 250);
  }

  function stop() {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    clearTimeout(raf);
    player?.stop();
    show();
    onStop?.();
    redraw();
  }

  async function start() {
    if (running) return;
    running = true;
    began = performance.now();
    show();
    onStart?.();
    await player?.start();
    if (!running) return;
    if (motion.matches) slow();
    else frame();
  }

  function show() {
    root.classList.toggle('playing', running);
    button?.setAttribute('aria-label', running ? 'Stop' : 'Play');
  }

  button?.addEventListener('click', () => (running ? stop() : void start()));
  if (!options.hidden)
    document.addEventListener('visibilitychange', () => document.hidden && stop());
  window.addEventListener('pagehide', stop);
  if (canvas) new ResizeObserver(redraw).observe(canvas);
  return { start, stop, redraw, time, running: () => running };
}

/** `fn` for every element, once the page is there. */
export const each = (selector: string, fn: (root: HTMLElement) => void) =>
  document.querySelectorAll<HTMLElement>(selector).forEach(fn);
