// SPDX-FileCopyrightText: 2026 TawRik
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// ════════════════════════════════════════════════════════════════
//  HIGH-TECH / SCHRANZ — 160 BPM
//  Controller: Novation Launch Control XL
//  24 knobs · 8 faders · 16 toggle buttons.
// ════════════════════════════════════════════════════════════════
//
//  HARDWARE QUIRK — TOGGLE BUTTONS READ BACKWARDS ON THIS UNIT:
//    LED OFF  →  sends CC 127
//    LED ON   →  sends CC 0
//  held(ccNum) flips this once: 1 = lit/engaged, 0 = dark/off,
//  everywhere else in the file.
//
//  FIX FROM LAST DRAFT (the "func(...).query is not a function" bug):
//  Muting now uses .mask() exclusively, not .when(). .mask() is
//  built for exactly this ("silence when the mask pattern is 0",
//  per docs: note("c [eb,g] d [eb,g]").mask("<1 [0 1]>")) and takes
//  a pattern directly — no wrapper function, so no arity mismatch
//  is possible. The crash came from .when(pattern, () => silence) —
//  a zero-argument function where the docs only ever show func as
//  x => x.transform(), e.g. .when(rand.range(0,1).gt(0.5), x=>x.rev()).
//  That confirmed example also proves .when() DOES accept a live/
//  continuous pattern as its condition (not just mini-notation), and
//  that .gt() is real, documented API for binarizing a ranged signal.
//
//  ALSO FIXED: JS ternaries on Pattern objects, e.g.
//    held(58).gt(0.5) ? 2 : 1
//  are broken — held()/cc() return Pattern objects, not plain
//  numbers, so a JS ternary on one is always truthy and always
//  takes the first branch, silently ignoring the button. Every
//  toggle-driven choice below is pattern-native instead (mask,
//  or numeric range crossfade) rather than a JS branch.
//
// ────────────────────────────────────────────────────────────────
//  CC MAP — Launch Control XL "My Template"
// ────────────────────────────────────────────────────────────────
//  Knobs Row 1 (top)      CC 13 14 15 16 17 18 19 20
//  Knobs Row 2 (mid)      CC 29 30 31 32 33 34 35 36
//  Knobs Row 3 (bottom)   CC 49 50 51 52 53 54 55 56
//  Faders                 CC  5  6  7  8  9 10 11 12
//  Buttons Row 1 [Toggle] CC 37 38 39 40 41 42 43 44
//  Buttons Row 2 [Toggle] CC 57 58 59 60 61 62 63 64
//
//  col  →                  1            2            3            4            5            6            7            8
//  ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
//  Row1 knob (13-20)      bd.distort   duck.depth   duck.atk     bass.cutoff  bass.q       bass.envdep  bass.decay   bass.dist
//  Row2 knob (29-36)      hat.bright   hat.delay    perc.amt     stab.cutoff  stab.room    lead.cutoff  lead.q       lead.room
//  Row3 knob (49-56)      ghost.gain   master.trim  bd.gain      bass.gain    hat.gain     perc.gain    stab.gain    lead.gain
//  Fader (5-12)           bd.gain      bass.gain    hat.gain     perc.gain    stab.gain    lead.gain    fx.reserved  fx.reserved
//  BtnR1[T] (37-44)       mute.bd      mute.bass    mute.hat     mute.perc    mute.stab    mute.lead    fx.halftime  duck.off
//  BtnR2[T] (57-64)       bd.ghost     bass.acid2x  hat.open     perc.noise   stab.alt     lead.octup   duck.hard    fx.sweep
//
//  Faders duplicate the Row3 gain knobs on the SAME parameter. Move
//  either; whichever sends last is the value the engine sees — same
//  as any normal MIDI CC collision.
//
// ════════════════════════════════════════════════════════════════

setcpm(160/4)

// ---- MIDI INPUT -----------------------------------------------------
let cc = await midin('Launch Control XL')

// ---- INVERTED TOGGLE FIX ---------------------------------------------
// Raw hardware: 127 = LED off, 0 = LED on. held() flips this so 1 means
// "lit/engaged" and 0 means "dark/off" — matching what .mask() expects
// (non-zero = pass audio, zero = silence).
const held = (ccNum) => cc(ccNum).range(1, 0);

// "released" is the literal opposite of held — useful for toggles where
// the default/idle state (button dark) is the ACTIVE feature state,
// e.g. duck.off: sidechain duck is ON by default, and pressing the
// button turns it OFF.
const released = (ccNum) => cc(ccNum).range(0, 1);

// ════════════════════════════════════════════════════════════════
//  ORBIT 1 — KICK / SIDECHAIN TRIGGER
// ════════════════════════════════════════════════════════════════
$: s("bd*4").bank("RolandTR909")
   .distort(cc(13).range(0, 4))                   // Row1 K1 — bd.distort
   .gain(1.05)
   .duckorbit(2)
   .duckattack(cc(15).range(0.02, 0.15))          // Row1 K3 — duck.atk
   .duckdepth(cc(14).range(0.5, 1))                // Row1 K2 — duck.depth
   .mask(released(44))                              // BtnR1 col8 — duck.off:
                                                       // pressed → released(44) reads 0 →
                                                       // kick's *trigger* role is silenced,
                                                       // which kills the pump for a breakdown
   .mask(held(37))                                    // BtnR1 col1 — mute.bd
   .gain(cc(51).range(0, 1))                           // Row3 K3 — bd.gain
   .gain(cc(5).range(0, 1))                             // Fader 1 — bd.gain
   .orbit(1)

// Ghost kick — only audible while bd.ghost (BtnR2 col1) is lit
$: s("bd:4").bank("RolandTR909")
   .struct("~ x ~ ~")
   .lpf(800)
   .mask(held(37))                                    // shares mute.bd
   .mask(held(57))                                     // BtnR2 col1 — bd.ghost on/off
   .gain(cc(49).range(0, 0.7))                           // Row3 K1 — ghost.gain
   .orbit(1)

// ════════════════════════════════════════════════════════════════
//  ORBIT 2 — ACID SQUELCH BASS (the one getting ducked)
// ════════════════════════════════════════════════════════════════
// bass.acid2x toggle (BtnR2 col2): rather than a JS ternary picking
// fast(1) vs fast(2) — which can't react to a live MIDI pattern —
// this crossfades the fast() factor itself using the toggle's
// ranged value, landing on 1 when released and 2 when held.
$: note("<- c2 - eb2>*8")
   .fast(held(58).range(1, 2))                      // BtnR2 col2 — bass.acid2x
   .s("sawtooth")
   .lpf(cc(16).range(150, 1200))                      // Row1 K4 — bass.cutoff
   .lpq(cc(17).range(4, 24))                            // Row1 K5 — bass.q
   .lpenv(cc(18).range(2, 8))                            // Row1 K6 — bass.envdep
   .lpa(0.01)
   .lpd(cc(19).range(0.05, 0.3))                          // Row1 K7 — bass.decay
   .distort(cc(20).range(0.5, 3))                          // Row1 K8 — bass.dist
   .mask(held(38))                                          // BtnR1 col2 — mute.bass
   .gain(cc(52).range(0, 1))                                 // Row3 K4 — bass.gain
   .gain(cc(6).range(0, 1))                                   // Fader 2 — bass.gain
   .orbit(2)

// Secondary pitch-jump layer — same orbit, ducked too, shares bass mute.
// Not independently knobbed by design.
$: note("<- - c3 ->*8")
   .s("sawtooth")
   .lpf(2000).lpq(10)
   .decay(0.08).sustain(0)
   .distort(1)
   .gain(0.4)
   .pan(0.3)
   .sometimesBy(0.3, x => x.speed(1.5))
   .mask(held(38))
   .orbit(2)

// ════════════════════════════════════════════════════════════════
//  ORBIT 3 — HATS + PERCUSSION (own delay send, NOT ducked, so the
//             rhythm bed stays steady through the pump)
// ════════════════════════════════════════════════════════════════
$: s("hh*16").bank("RolandTR909")
   .gain("[.3 .8]*8")
   .lpf(cc(29).range(3000, 9000))                        // Row2 K1 — hat.bright
   .pan(sine.range(0.3, 0.7))
   .delay(cc(30).range(0, 0.4))                             // Row2 K2 — hat.delay
   .delaytime(held(43).range(0.125, 0.25))                  // BtnR1 col7 — fx.halftime
   .delayfeedback(0.3)
   .mask(held(39))                                            // BtnR1 col3 — mute.hat
   .gain(cc(53).range(0, 1))                                   // Row3 K5 — hat.gain
   .gain(cc(7).range(0, 1))                                     // Fader 3 — hat.gain
   .orbit(3)

// hat.open toggle (BtnR2 col3): crossfade-able structure isn't
// possible with .struct() directly (it takes a fixed string), so
// instead we layer a second open-hat pattern that's only unmuted
// while the toggle is held — net effect is the same "more open hats"
// feel without relying on a broken JS ternary.
$: s("oh").bank("RolandTR909")
   .struct("~ ~ ~ x")
   .gain(0.5)
   .cut(1)
   .mask(held(39))
   .orbit(3)

$: s("oh").bank("RolandTR909")
   .struct("~ x ~ ~")
   .gain(0.5)
   .cut(1)
   .mask(held(39))
   .mask(held(59))                                          // BtnR2 col3 — hat.open extra hit
   .orbit(3)

$: s("rim*2").bank("RolandTR909")
   .struct("~ x")
   .gain(0.45)
   .pan(0.8)
   .sometimesBy(0.5, x => x.ply(2))
   .mask(held(39))
   .orbit(3)

// Industrial perc texture — perc.noise toggle (BtnR2 col4) crossfades
// between two full layers (metal default, white-noise alternative)
// rather than a JS ternary on the sound name, since s() needs the
// string to be resolved per-event, not picked once in JS.
$: s("metal*4")
   .degradeBy(0.6)
   .speed("<1 1.5 0.8>")
   .crush(8)
   .pan(rand)
   .mask(held(40))                                          // BtnR1 col4 — mute.perc
   .mask(released(60))                                        // BtnR2 col4 — off while perc.noise held
   .gain(cc(54).range(0, 0.5))                                 // Row3 K6 — perc.gain
   .gain(cc(8).range(0, 0.5))                                   // Fader 4 — perc.gain
   .orbit(3)

$: s("white*8")
   .degradeBy(0.6)
   .speed("<1 1.5 0.8>")
   .crush(8)
   .pan(rand)
   .mask(held(40))                                          // shares mute.perc
   .mask(held(60))                                            // BtnR2 col4 — on while perc.noise held
   .gain(cc(54).range(0, 0.5))                                 // shares perc.gain
   .gain(cc(8).range(0, 0.5))
   .orbit(3)

// fx.sweep toggle (BtnR2 col8) gates a slow sweeping filter overlay
// on the hat bus — useful for builds/breakdowns
$: s("hh*16").bank("RolandTR909")
   .gain(0.3)
   .lpf(sine.range(400, 6000).slow(8))
   .pan(rand)
   .mask(held(64))                                          // BtnR2 col8 — fx.sweep
   .orbit(3)

// ════════════════════════════════════════════════════════════════
//  ORBIT 4 — STABS / LEAD
// ════════════════════════════════════════════════════════════════
// stab.alt toggle (BtnR2 col5): two full pattern layers, gated by
// mask, same reasoning as perc.noise above.
$: n("<0 ~ 3 ~ 5 ~ 3 ~>")
   .scale("C:phrygian")
   .s("square")
   .struct("x ~ ~ x ~ ~ x ~")
   .decay(0.12).sustain(0)
   .lpf(cc(32).range(800, 4000))                            // Row2 K4 — stab.cutoff
   .room(cc(33).range(0, 0.6))                                // Row2 K5 — stab.room
   .mask(held(41))                                             // BtnR1 col5 — mute.stab
   .mask(released(61))                                          // BtnR2 col5 — off while stab.alt held
   .gain(cc(55).range(0, 1))                                     // Row3 K7 — stab.gain
   .gain(cc(9).range(0, 1))                                       // Fader 5 — stab.gain
   .sometimesBy(0.25, x => x.rev())
   .orbit(4)

$: n("<0 2 ~ 5 ~ 3 0 ~>")
   .scale("C:phrygian")
   .s("square")
   .struct("x ~ ~ x ~ ~ x ~")
   .decay(0.12).sustain(0)
   .lpf(cc(32).range(800, 4000))
   .room(cc(33).range(0, 0.6))
   .mask(held(41))
   .mask(held(61))                                             // on while stab.alt held
   .gain(cc(55).range(0, 1))
   .gain(cc(9).range(0, 1))
   .sometimesBy(0.25, x => x.rev())
   .orbit(4)

// lead.octup toggle (BtnR2 col6): .add() takes a numeric pattern, so
// this crossfades the added offset between 0 and 12 directly —
// genuinely pattern-native, no ternary needed.
$: n("<0 3 5 7>")
   .add(held(62).range(0, 12))                              // BtnR2 col6 — lead.octup
   .scale("C:phrygian")
   .s("supersaw")
   .struct("~ ~ x ~")
   .release(0.3)
   .lpf(cc(34).range(600, 3000))                              // Row2 K6 — lead.cutoff
   .lpq(cc(35).range(0, 15))                                    // Row2 K7 — lead.q
   .room(cc(36).range(0, 0.5))                                   // Row2 K8 — lead.room
   .mask(held(42))                                                // BtnR1 col6 — mute.lead
   .gain(cc(56).range(0, 1))                                        // Row3 K8 — lead.gain
   .gain(cc(10).range(0, 1))                                         // Fader 6 — lead.gain
   .orbit(4)

// ════════════════════════════════════════════════════════════════
//  NOT WIRED
// ════════════════════════════════════════════════════════════════
//  master.trim (Row3 K2, CC50): there is no single gain across all
//  orbits. A true trim would be .postgain(cc(50).range(0.5, 1.3))
//  on every $: block.
//  duck.hard (BtnR2 col7, CC63): waiting for the depth and attack a
//  hard duck should have. Then it crossfades duck.depth/duck.atk the
//  way lead.octup crossfades its offset.
// ════════════════════════════════════════════════════════════════
// ════════════════════════════════════════════════════════════════
//  UNUSED CONTROLS (reserved, not wired)
// ════════════════════════════════════════════════════════════════
//  Fader 7 (CC11), Fader 8 (CC12) — free. Row3 K2 (CC50, master.trim)
//  and BtnR2 col7 (CC63, duck.hard) — free, see notes above.
// ════════════════════════════════════════════════════════════════
