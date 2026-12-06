// SPDX-FileCopyrightText: 2026 TawRik
// SPDX-License-Identifier: AGPL-3.0-or-later
// Rig on the page: the drawn controller plays the engine, by hand or from a Launch Control XL.
// MIDI only after a press. Nothing is stored or sent.
import { need, startDemo } from './demo';
import { Player } from './player';
import { CONTROLS, DARK, Desk, LIT, shown, type Control } from './desk';
import { kicking, makeEngine, pumpAt } from './engine';
import { BPM } from './score';

/** Pixels of drag for the whole travel. */
const TRAVEL = { knob: 160, fader: 100, button: 0 };

export function startRig(root: HTMLElement) {
  const desk = new Desk();
  const deskEl = need<HTMLElement>(root, '.desk');
  const name = need<HTMLElement>(root, '.now .name');
  const value = need<HTMLElement>(root, '.now .value');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const byCc = new Map(CONTROLS.map((c) => [c.cc, c]));
  const elOf = (cc: number) => deskEl.querySelector<HTMLElement>(`[data-cc="${cc}"]`);

  let rate = 0;
  let render: ReturnType<typeof makeEngine> | undefined;

  const demo = startDemo(root, {
    player: new Player(
      (left, right, frame, r) => {
        // A fresh engine on every start, and for the sound card's own rate.
        if (!render || r !== rate || frame === 0) [rate, render] = [r, makeEngine(r, desk)];
        render(left, right, frame);
      },
      { level: 0.6 },
    ),
    /** One bar of the ducked bass's level: the pump, as the desk stands. */
    draw(c, w, h, t) {
      c.beginPath();
      for (let x = 0; x <= w; x++) {
        const y = h * 0.1 + (1 - pumpAt(x / w, desk)) * h * 0.8;
        if (x) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
      c.stroke();
      const beat = (t * BPM) / 60;
      const pulse = t && !motion.matches && kicking(desk) ? Math.exp(-(beat % 1) * 5.5) : 0;
      deskEl.style.setProperty('--kick', pulse.toFixed(3));
      if (!t) return;
      c.globalCompositeOperation = 'difference';
      c.fillRect(((beat / 4) % 1) * w, 0, 1.5, h);
      c.globalCompositeOperation = 'source-over';
    },
  });

  function set(c: Control, v: number) {
    desk.set(c.cc, v);
    const now = desk.values[c.cc];
    const el = elOf(c.cc);
    if (el && c.kind === 'button') el.setAttribute('aria-pressed', String(desk.lit(c.cc)));
    else if (el) {
      el.style.setProperty('--v', String(now / 127));
      el.setAttribute('aria-valuenow', String(now));
      el.setAttribute('aria-valuetext', shown(c, now));
    }
    name.textContent = c.name;
    value.textContent = c.free ? 'does nothing' : shown(c, now);
    if (!demo.running()) demo.redraw();
  }

  for (const el of deskEl.querySelectorAll<HTMLElement>('[data-cc]')) {
    const c = byCc.get(Number(el.dataset.cc));
    if (!c) continue;
    if (c.kind === 'button') {
      el.addEventListener('click', () => set(c, desk.lit(c.cc) ? DARK : LIT));
      continue;
    }
    let from = 0;
    let start = 0;
    let dragging = -1;
    el.addEventListener('pointerdown', (e) => {
      dragging = e.pointerId;
      from = e.clientY;
      start = desk.values[c.cc];
      el.classList.add('moving');
      // Keeps the drag when the pointer leaves the control. Without it, the drag still works inside.
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* no capture for this pointer */
      }
      set(c, start);
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== dragging) return;
      set(c, start + ((from - e.clientY) * 127) / TRAVEL[c.kind]);
    });
    const end = () => {
      dragging = -1;
      el.classList.remove('moving');
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 8 : 1;
      const v = desk.values[c.cc];
      const to: Record<string, number> = {
        ArrowUp: v + step,
        ArrowRight: v + step,
        ArrowDown: v - step,
        ArrowLeft: v - step,
        PageUp: v + 16,
        PageDown: v - 16,
        Home: 0,
        End: 127,
      };
      if (!(e.key in to)) return;
      e.preventDefault();
      set(c, to[e.key]);
    });
  }

  // ---- the real one
  const go = need<HTMLButtonElement>(root, '.midi');
  const state = need<HTMLElement>(root, '.midi-state');

  function hear(data: Uint8Array | null) {
    if (!data || data.length < 3 || (data[0] & 0xf0) !== 0xb0) return;
    const c = byCc.get(data[1]);
    if (c) set(c, data[2]);
  }

  go.addEventListener('click', async () => {
    if (!navigator.requestMIDIAccess) {
      state.textContent = 'This browser has no MIDI';
      return;
    }
    try {
      const access = await navigator.requestMIDIAccess();
      const attach = () => {
        const inputs = [...access.inputs.values()].filter(
          (i) => i.state === 'connected' && i.name?.includes('Launch Control XL'),
        );
        for (const input of inputs) input.onmidimessage = (e) => hear(e.data);
        state.textContent = inputs.length ? 'Listening' : 'Plug one in';
      };
      access.onstatechange = attach;
      attach();
      go.disabled = true;
    } catch {
      state.textContent = 'Not allowed';
    }
  });
}
