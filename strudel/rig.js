// SPDX-FileCopyrightText: 2026 TawRik
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// ============================================================
// HIGH-TECH / SCHRANZ — 160 BPM
// Launch Control XL template:
//   Row1 (top knobs):    CC 13 14 15 16 17 18 19 20
//   Row2 (mid knobs):    CC 29 30 31 32 33 34 35 36
//   Row3 (bottom knobs): CC 49 50 51 52 53 54 55 56
//   Faders:              CC 5 6 7 8 9 10 11 12
//   Buttons Row1 [Toggle]: CC 37 38 39 40 41 42 43 44
//   Buttons Row2 [Toggle]: CC 57 58 59 60 61 62 63 64
//
// Orbit map:
//   orbit 1 = kick / sidechain trigger source
//   orbit 2 = acid bass (ducked hard — the pump)
//   orbit 3 = hats / percussion (own delay send)
//   orbit 4 = stabs / lead (own room send)
// ============================================================

setcpm(160/4)

let cc = await midiin('Launch Control XL')

// ---- KICK + SIDECHAIN TRIGGER (orbit 1) ----------------------
$: s("bd*4").bank("RolandTR909")
   .distort(cc(13).range(0,4))          // Row1 K1 - hard clip amount
   .gain(1.05)
   .duckorbit(2).duckattack(0.05).duckdepth(cc(14).range(0.7,1))  // Row1 K2 - pump depth
   .orbit(1)

// secondary kick layer, slightly detuned/offbeat ghost for density
$: s("bd:4").bank("RolandTR909")
   .struct("~ x ~ ~")
   .gain(0.5)
   .lpf(800)
   .orbit(1)

// ---- ACID SQUELCH BASS (orbit 2 — gets ducked) ----------------
$: note("<- c2 - eb2>*8")
   .s("sawtooth")
   .lpf(cc(15).range(150,1200))         // Row1 K3 - cutoff
   .lpq(cc(16).range(4,24))             // Row1 K4 - resonance
   .lpenv(cc(29).range(2,8))            // Row2 K1 - envelope depth
   .lpa(0.01).lpd(cc(30).range(0.05,0.3)) // Row2 K2 - decay/squelch length
   .distort(cc(31).range(0.5,3))        // Row2 K3 - grit
   .gain(0.9)
   .orbit(2)

// occasional pitch jump for movement
$: note("<- - c3 ->*8")
   .s("sawtooth")
   .lpf(2000).lpq(10)
   .decay(0.08).sustain(0)
   .distort(1)
   .gain(0.4)
   .pan(0.3)
   .sometimesBy(0.3, x=>x.speed(1.5))
   .orbit(2)

// ---- HATS + PERCUSSION (orbit 3) -------------------------------
$: s("hh*16").bank("RolandTR909")
   .gain("[.3 .8]*8")
   .lpf(cc(17).range(3000,9000))        // Row1 K5 - hat brightness
   .pan(sine.range(0.3,0.7))
   .delay(cc(32).range(0,0.4))          // Row2 K4 - hat delay send
   .delaytime(0.125)
   .delayfeedback(0.3)
   .orbit(3)

$: s("oh").bank("RolandTR909")
   .struct("~ ~ ~ x")
   .gain(0.5)
   .cut(1)
   .orbit(3)

$: s("rim*2").bank("RolandTR909")
   .struct("~ x")
   .gain(0.45)
   .pan(0.8)
   .sometimesBy(0.5, x=>x.ply(2))
   .orbit(3)

// industrial perc texture, sparse
$: s("metal*4")
   .degradeBy(0.6)
   .gain(cc(33).range(0,0.5))           // Row2 K5 - perc texture amount
   .speed("<1 1.5 0.8>")
   .crush(8)
   .pan(rand)
   .orbit(3)

// ---- STABS / LEAD (orbit 4) ------------------------------------
$: n("<0 ~ 3 ~ 5 ~ 3 ~>")
   .scale("C:phrygian")
   .s("square")
   .struct("x ~ ~ x ~ ~ x ~")
   .decay(0.12).sustain(0)
   .lpf(cc(49).range(800,4000))         // Row3 K1 - stab brightness
   .room(cc(50).range(0,0.6))           // Row3 K2 - stab reverb
   .gain(0.55)
   .sometimesBy(0.25, x=>x.rev())
   .orbit(4)

// ---- FADER-CONTROLLED MASTER-ISH TOUCHES ------------------------
// Faders 1-2: kick/bass relative gain trim
// Fader 3: hat density via degradeBy
// Fader 4: stab probability
$: silence
   .when(cc(60).gt(0.5), x=>x) // placeholder hook if you want gate logic from a toggle button

// ============================================================
// PERFORMANCE NOTES
// - duckdepth ~0.9-1 = full schranz pump, bass nearly gone on each kick
// - duckattack fast (0.03-0.08) = punchy snap-back, slower = smoother glue
// - Toggle buttons (CC 37-44, 57-64) are free to map as mute/solo per orbit
//   in your DAW/MIDI router, or wire into .mask()/.when() per pattern if
//   you bring them in as boolean CC patterns.
// - Try automating cc(15) (bass cutoff) and cc(29) (lpenv depth) together
//   for classic filter-sweep breakdowns.
// ============================================================
