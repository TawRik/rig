// SPDX-FileCopyrightText: 2026 TawRik
// SPDX-License-Identifier: AGPL-3.0-or-later
// Draws the controller, then hands the page to the rig.
import { CONTROLS, Desk, shown, type Control } from './desk';
import { need } from './demo';
import { startRig } from './play';

const desk = new Desk();

function control(c: Control): HTMLElement {
  const button = c.kind === 'button';
  const el = document.createElement(button ? 'button' : 'span');
  el.className = ['ctl', button ? 'pad' : c.kind, c.free ? 'free' : ''].join(' ').trim();
  el.dataset.cc = String(c.cc);
  if (button) {
    (el as HTMLButtonElement).type = 'button';
    el.setAttribute('aria-pressed', String(desk.lit(c.cc)));
  } else {
    const v = desk.values[c.cc];
    Object.entries({
      role: 'slider',
      tabindex: '0',
      'aria-label': c.name,
      'aria-valuemin': '0',
      'aria-valuemax': '127',
      'aria-valuenow': String(v),
      'aria-valuetext': shown(c, v),
      'aria-orientation': 'vertical',
    }).forEach(([k, val]) => el.setAttribute(k, val));
    el.style.setProperty('--v', String(v / 127));
  }
  const face = document.createElement('i');
  face.setAttribute('aria-hidden', 'true');
  const label = document.createElement('small');
  // Two lines: the part, then what it does.
  for (const [i, part] of c.name.split('.').entries()) {
    const line = document.createElement('span');
    line.textContent = i ? `.${part}` : part;
    label.append(line);
  }
  el.append(face, label);
  return el;
}

const root = need<HTMLElement>(document.body, '.rig');
need<HTMLElement>(root, '.desk').append(
  ...[...CONTROLS].sort((a, b) => a.row - b.row || a.col - b.col).map(control),
);
startRig(root);
