<!-- SPDX-FileCopyrightText: 2026 TawRik -->
<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# Rig

A techno engine in [Strudel](https://strudel.cc). 160 BPM. Played on a Novation Launch Control XL: 24 knobs, 8 faders, 16 buttons.

The track is text. Every knob is a number in it.

Status: prototype.

- `strudel/rig.js`: the rig. Paste it into Strudel.
- `web/`: the same rig in a browser, without Strudel. For trying the controls with no controller, and for checking what the file does.

## Play it

1. Set up a user template on the Launch Control XL that sends the CCs below. Buttons as toggles.
2. Plug it in. Open [strudel.cc](https://strudel.cc), paste `strudel/rig.js`, press Ctrl+Enter.
3. Move every fader once. They start at 0.
4. Press duck.off twice. Until it sends 127, the kick stays out.

`midin('Launch Control XL')` finds the controller by part of its name.

| | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| Knobs, top (CC 13–20) | bd.distort | duck.depth | duck.atk | bass.cutoff | bass.q | bass.envdep | bass.decay | bass.dist |
| Knobs, middle (CC 29–36) | hat.bright | hat.delay | perc.amt | stab.cutoff | stab.room | lead.cutoff | lead.q | lead.room |
| Knobs, bottom (CC 49–56) | ghost.gain | master.trim | bd.gain | bass.gain | hat.gain | perc.gain | stab.gain | lead.gain |
| Faders (CC 5–12) | bd.gain | bass.gain | hat.gain | perc.gain | stab.gain | lead.gain | fx.reserved | fx.reserved |
| Buttons, top (CC 37–44) | mute.bd | mute.bass | mute.hat | mute.perc | mute.stab | mute.lead | fx.halftime | duck.off |
| Buttons, bottom (CC 57–64) | bd.ghost | bass.acid2x | hat.open | perc.noise | stab.alt | lead.octup | duck.hard | fx.sweep |

A lit mute button means the channel plays.

## What Strudel does

Each of these is in the file, or is why something in it doesn't work. Checked against Strudel's source.

**A control you haven't moved is 0.** `cc(n)` reads 0 until the controller sends something. Hence steps 3 and 4.

**Buttons can read backwards.** On my unit a lit button sends 0 and a dark one 127. One line turns it round:

```js
const held = (ccNum) => cc(ccNum).range(1, 0);
```

**A button is not a number.** This is always 2:

```js
held(58).gt(0.5) ? 2 : 1;
```

JavaScript asks once, before anything plays, and gets a pattern. A pattern is an object. Objects are true. Keep the button inside the pattern, as a number:

```js
.fast(held(58).range(1, 2))
```

**Mute with `.mask()`.** It takes a pattern and silences where it is 0. An earlier draft muted with `.when(pattern, () => silence)` and crashed with `func(...).query is not a function`. `.mask()` needs no function at all.

**The second `.gain()` wins.** A control method is `pat.set(...)`: the new value replaces the old one. So in

```js
.gain(cc(52).range(0, 1)).gain(cc(6).range(0, 1))
```

the knob does nothing and the fader is the gain. To multiply, use one `.gain()` and `.postgain()`, or `.velocity()`.

**`speed` is for samples.** On a synth like `sawtooth` it changes nothing.

**`.add()` before `.scale()` adds steps of the scale.** `n(0).add(12).scale("C:phrygian")` is twelve steps up: an octave and a minor sixth, not an octave.

**The duck.** `.duckorbit(2)` turns orbit 2 down on every hit: to `1 - √duckdepth`, then back up over `duckattack` seconds.

## Known issues

- duck.off doesn't take the pump out. It takes the kick out. The kick is the pump.
- The gain knobs on the bottom row, bd.gain to lead.gain, do nothing (the second `.gain()` wins). The hat accents go the same way.
- The jump layer's `speed(1.5)` does nothing.
- lead.octup goes up an octave and a minor sixth.
- perc.amt, master.trim, duck.hard and faders 7 and 8 do nothing.

## In a browser

`web/` plays what `strudel/rig.js` plays, the issues included, with every control. It reads a Launch Control XL over Web MIDI after you press a button. Nothing is stored or sent.

It is not Strudel. It holds none of Strudel's code. The kick, hats, metal and supersaw are made in the page, close to Strudel's but not the same.

```sh
pnpm install
pnpm dev      # http://localhost:5173
pnpm test     # the file's behaviour, as tests
```

`web/src/score.ts` is the file, line by line: what plays on each sixteenth. `desk.ts` is the controller. `engine.ts` is the sound.

## Licence

Free software. The code (`strudel/`, `web/`) is under the [GNU Affero General Public License](LICENSE), version 3 or later, the same as Strudel. This text is under [CC BY-SA 4.0](LICENSES/CC-BY-SA-4.0.txt).

Copyright 2026 TawRik.
