// TUN-143: a sounding vine keeps its glow when the field redraws during playback.
//
// paintCol (js/playback.js) lights a vine's stem with .ringing for exactly as long as the note rings (EDITOR-DESIGN
// §16 2c). It used to light the stem ELEMENT and set a timer to clear that element — so any renderVines() while the
// note sounded (a plant, a dig, the 🧺 Scoop, an undo) drew a fresh, dark stem and the timer cleared a detached one.
// Now ringVine (js/grid.js) keeps the note's live rings by note id, each with its own timer: renderVines() — and a
// grip pull's own stem — draw a ringing note's stem with .ringing, and the last ring's timer clears whichever stem is
// displayed when it ends and forgets the id, so a carried glow can never outlive its note. A ring whose attack had
// not sounded yet when Transport.end() silenced it ends with it.
//
// Every test runs as play() leaves things: playing true, the tick length frozen at a positive anchorSPT. The fake DOM
// and boot are tests/helpers/vine-grips-fixtures.mjs (className and classList share one token set, as in a browser).

import { test } from "node:test";
import assert from "node:assert";
import { boot, keep, stems, grips, seedVine, trapTimers, noteById, gripPtr } from "./helpers/vine-grips-fixtures.mjs";

const PAIR = { offs: [0, 4], midis: [60, 64] };
const rings = (el) => el.classList.contains("ringing") && el.className.split(" ").includes("ringing");
const stemOfNote = (vines, n) => stems(vines).find((k) => String(k.dataset.id) === String(n.id));

// The audio clock, frozen at NOW (the harness's AudioContext is a stub). Transport.end() reads it to tell an attack
// already sounding from one it silences.
const NOW = 10;
function clockAt(g, now) {
  g.initAudio();
  const real = g.actx;
  g.actx = new Proxy({ currentTime: now }, { get: (o, p) => (p in o ? o[p] : real[p]) });
}
// Column 0 is booked and painted now, its attack sounding at audio time `sounds` — the paint-queue entry pump() makes
// ({sounds, rings}, the rings taken by the game's own bookedRings). Returns the ring's own timer (the one whose ms is
// the vine's duration) apart from every other timer paintCol set.
function paint(g, n, sounds) {
  const r = g.projRow(n.pitch);                            // the ceiling is the sound playRow makes: MIDI[r]
  const ms = Math.min(n.durationTicks * g.anchorSPT * 1000, g.ringCeiling(g.instrEl.value, g.MIDI[r]) * 1000);
  assert.ok(ms > 0 && Number.isFinite(ms), "a positive, finite ring");
  const left = Math.max(0, ms + (sounds - g.actx.currentTime) * 1000);   // counted from its ATTACK, not its paint
  const stop = trapTimers();
  let timers;
  try { g.paintCol(0, false, { sounds, rings: g.bookedRings(0) }); } finally { timers = stop(); }
  const ring = timers.filter((x) => Math.abs(x.ms - left) < 1e-6);
  assert.strictEqual(ring.length, 1, "paintCol set exactly one timer: the ring's duration, from its attack");
  return { ms, ring: ring[0], others: timers.filter((x) => x !== ring[0]) };
}
// Boot, draw a 3-step vine, start "playback" as play() leaves it, and sound the vine — by default an attack that
// began a moment ago.
function soundVine(sounds = NOW - 0.05) {
  const t = boot(), { g } = t;
  const n = seedVine(g);
  clockAt(g, NOW);
  g.playing = true;
  g.anchorSPT = g.secPerTick();
  assert.ok(g.anchorSPT > 0, "a real tick length");
  return { ...t, n, ...paint(g, n, sounds) };
}
// ✂ Trim (a tx, so every stem is redrawn) until the vine is `steps` long; the cursor sits on column 0.
const trimTo = (t, steps) => { while (noteById(t.g, t.n.id).durationTicks > steps * t.g.TICKS_PER_COL) t.trimBtn.onclick(); };

test("a ringing vine stays lit through a plant, the Scoop, an undo and a stamp, until its ORIGINAL timer — then dark for good", () => {
  const { g, vines, n, ring, others } = soundVine();
  assert.strictEqual(rings(stemOfNote(vines, n)), true, "the sounding vine's stem rings");
  assert.strictEqual(g.playing, true);

  // Every redraw is trapped too: none of them may restart the ring's clock.
  const stop = trapTimers();
  let later;
  try {
    const first = stemOfNote(vines, n);
    g.setCell(g.ROWS - 3, 8, true);                        // plant a seed: setCell re-renders every stem
    const afterPlant = stemOfNote(vines, n);
    assert.notStrictEqual(afterPlant, first, "the plant replaced the stem element (so this is a real redraw)");
    assert.strictEqual(first.parentNode, null, "…and detached the old one");
    assert.strictEqual(rings(afterPlant), true, "after the plant the DISPLAYED stem still rings");

    g.enterTray();                                         // 🧺 Scoop armed: trayPaint re-renders
    assert.strictEqual(rings(stemOfNote(vines, n)), true, "with the Scoop armed it still rings");
    g.exitTray();                                          // …and left: re-renders again
    assert.strictEqual(rings(stemOfNote(vines, n)), true, "with the Scoop left it still rings");

    g.toggleStamp(PAIR);                                   // a 🎒 stamp armed, then dropped
    assert.strictEqual(rings(stemOfNote(vines, n)), true, "with a stamp armed it still rings");
    g.toggleStamp(PAIR);
    assert.strictEqual(rings(stemOfNote(vines, n)), true, "with the stamp dropped it still rings");
    assert.strictEqual(g.playing, true, "all of it during playback");

    // Undo the plant: a rebuild with new note objects (same id). It also stops playback — but Transport.end()
    // silences only attacks not yet sounding, and this one already is: it rings out, so its stem stays lit.
    g.undoEdit();
    assert.strictEqual(g.playing, false, "undo stopped playback");
    assert.strictEqual(rings(stemOfNote(vines, n)), true, "the note rings out after an undo: still lit");
  } finally { later = stop(); }

  // Everything else comes due — the redraws' timers and paintCol's flash and bloom — and the note is still sounding.
  [...others, ...later].forEach((x) => x.fn());
  assert.strictEqual(rings(stemOfNote(vines, n)), true, "no timer but the ring's own ends the glow");

  ring.fn();                                               // the ORIGINAL ring timer comes due
  const shown = stemOfNote(vines, n);
  assert.strictEqual(shown.classList.contains("ringing"), false, "the original timer clears the displayed stem");
  assert.strictEqual(shown.className.split(" ").includes("ringing"), false, "(className agrees)");

  g.renderVines();                                         // and a redraw after the ring has ended draws it dark
  assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "a copied glow expires with its note");
  g.setCell(g.ROWS - 3, 9, true);
  assert.strictEqual(stems(vines).some((k) => k.classList.contains("ringing")), false, "no stem keeps .ringing after its note stops");
});

test("a vine rung twice at once stays lit until its LAST ring ends, in either order (a trim and a replay included)", () => {
  // Equal rings (a loop shorter than the vine): the first ring's timer comes due first.
  {
    const t = soundVine(), { g, vines, n, ring } = t;
    const second = paint(g, n, NOW - 0.01);
    g.renderVines();
    ring.fn();
    assert.strictEqual(rings(stemOfNote(vines, n)), true, "the second ring is still sounding: still lit");
    g.renderVines();
    assert.strictEqual(rings(stemOfNote(vines, n)), true, "…and a redraw keeps it");
    second.ring.fn();
    assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "the last ring's timer ends it");
    g.renderVines();
    assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "for good");
  }
  // GPT round 1, test 1: a 3-step ring, then the vine trimmed to 2 and rung again — the SHORTER ring ends first.
  {
    const t = soundVine(), { g, vines, n, ms, ring } = t;
    trimTo(t, 2);
    const second = paint(g, noteById(g, n.id), NOW - 0.01);
    assert.ok(second.ms < ms, "the second ring is shorter");
    g.renderVines();
    second.ring.fn();                                      // the shorter, later ring ends first
    assert.strictEqual(rings(stemOfNote(vines, n)), true, "the first, longer ring still sounds: still lit");
    g.renderVines();
    assert.strictEqual(rings(stemOfNote(vines, n)), true, "…through another redraw");
    ring.fn();
    assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "the longer ring's timer ends it");
    g.renderVines();
    assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "for good");
  }
});

// GPT round 1, finding 2: a column is painted up to 20ms early, and a swung one at its straight time, so a vine can be
// lit before its attack sounds. Stop (an undo stops playback too) silences that attack — and its glow goes with it.
test("a vine painted before its attack, then silenced by Stop or by an undo, goes dark — the booking muted with it", () => {
  const silences = [
    ["undo", (g) => { g.setCell(g.ROWS - 3, 8, true); g.undoEdit(); }],
    ["■ Stop", (g) => g.stop()],
  ];
  for (const [how, silence] of silences) {
    const t = soundVine(NOW + 0.08), { g, vines, n, ring } = t;   // painted; its (swung) attack is 80ms away
    const muted = [];
    g.colGains.push({ when: NOW + 0.08, g: [{ gain: { setValueAtTime: (v, at) => muted.push([v, at]) } }] });
    assert.strictEqual(rings(stemOfNote(vines, n)), true, `${how}: lit once painted`);
    silence(g);
    assert.strictEqual(g.playing, false, `${how}: playback stopped`);
    assert.deepStrictEqual(muted, [[0, NOW]], `${how}: the attack's booking was muted`);
    assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, `${how}: the silenced vine is dark`);
    g.renderVines();
    assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, `${how}: and a redraw keeps it dark`);
    assert.doesNotThrow(() => ring.fn(), `${how}: its timer coming due later is harmless`);
  }
  // Against it: an attack already sounding when Stop comes rings out, and so does its glow.
  const { g, vines, n, ring } = soundVine(NOW - 0.05);
  g.stop();
  assert.strictEqual(rings(stemOfNote(vines, n)), true, "an attack already sounding rings out after ■ Stop: still lit");
  ring.fn();
  assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "until its own timer");
});

// The same, through the real scheduler: pump() books a swung column and paints it at its straight time, and the
// paint queue carries the attack's SWUNG audio time to paintCol — so the ring knows its attack has not sounded yet.
test("through pump(): a swung vine painted at its straight time, before its attack, goes dark on ■ Stop", () => {
  const { g, vines } = boot();
  const r = g.ROWS - 1;
  g.modelSetCell(r, 2, true);                              // a 3-step vine on column 2 — an "and", one column late
  const n = g.melTrack().notes.find((q) => g.noteCol(q) === 2);
  n.durationTicks = 3 * g.TICKS_PER_COL;
  g.reproject();
  g.renderVines();
  g.levelSwing = true;
  assert.strictEqual(g.swingTicks(2), g.TICKS_PER_COL, "column 2 swings a whole column late");
  g.anchorSPT = g.secPerTick();
  const col = g.TICKS_PER_COL * g.anchorSPT;               // one column, in seconds
  const straight = NOW + 2 * col, swung = NOW + 3 * col;
  const now = straight + 0.03;                             // past the straight time, before the swung attack
  clockAt(g, now);
  g.actx.state = "running";
  Object.assign(g, { playing: true, anchorTime: NOW, anchorTick: 0, bookTick: 2 * g.TICKS_PER_COL, bookCol: 2, endTime: Infinity });
  const stop = trapTimers();
  try { g.pump(); } finally { stop(); }
  assert.ok(g.colGains.some((e) => Math.abs(e.when - swung) < 1e-9), "pump booked column 2 at its swung time");
  assert.strictEqual(rings(stemOfNote(vines, n)), true, "and painted it: the vine is lit before its attack");
  g.stop();
  assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "■ Stop silenced the attack: the vine is dark");
  g.renderVines();
  assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "and stays dark through a redraw");
});

// GPT round 1, finding 3 and test 3: a grip pull makes its own temporary stem (no re-render mid-pull — §16 2c).
test("a ringing vine trimmed to a seed and pulled back out is lit under the held grip, and its timer clears it in place", () => {
  const t = soundVine(), { g, vines, n, ring } = t;
  trimTo(t, 1);                                            // the stem is gone; the seed keeps its grip
  assert.strictEqual(stemOfNote(vines, n), undefined, "a one-step note has no stem");
  const grip = grips(vines).find((k) => String(k.dataset.id) === String(n.id));
  vines.emit("pointerdown", gripPtr(grip, 100));
  vines.emit("pointermove", gripPtr(grip, 100 + 2 * g.TRAY_CW));
  assert.ok(g.pull && g.pull.armed, "the pull is live");
  const s = g.pull.stem;
  assert.strictEqual(s.style.display, "block", "the pull's stem is shown");
  assert.strictEqual(rings(s), true, "and lit: the note is still ringing");
  ring.fn();                                               // the original ring ends mid-pull
  assert.strictEqual(s.classList.contains("ringing"), false, "the original timer clears the pull's stem");
  assert.strictEqual(grip.parentNode, vines, "without detaching the held grip");
  assert.strictEqual(g.pull.stem, s, "nor replacing the stem");
  vines.emit("pointerup", gripPtr(grip, 100 + 2 * g.TRAY_CW));
  assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "the release's redraw draws it dark");
});

// GPT round 1, test 4: the dug-up note's ring must not light, or end, a new vine planted in its place.
test("a vine dug up while it rings: a replacement grown in its place starts dark, and the old timer neither lights nor ends it", () => {
  const t = soundVine(), { g, vines, n, ring } = t;
  g.setCell(g.ROWS - 1, 0, false);                         // dig up the vined seed: its stem goes with it
  assert.strictEqual(stemOfNote(vines, n), undefined, "the stem is gone");
  g.setCell(g.ROWS - 1, 0, true);                          // a new seed in the same place — a new note…
  t.growBtn.onclick(); t.growBtn.onclick();                // …grown to three steps (🌿 acts on the cursor's column, 0)
  const m = g.melTrack().notes.find((q) => g.noteCol(q) === 0 && q.pitch === n.pitch);
  assert.notStrictEqual(m.id, n.id, "a new note id");
  assert.strictEqual(m.durationTicks, 3 * g.TICKS_PER_COL, "grown to three steps");
  assert.strictEqual(stemOfNote(vines, m).classList.contains("ringing"), false, "the replacement starts dark");
  const own = paint(g, m, NOW - 0.01);                     // sound it
  assert.strictEqual(rings(stemOfNote(vines, m)), true, "lit by its own ring");
  ring.fn();                                               // the dug-up note's timer
  assert.strictEqual(rings(stemOfNote(vines, m)), true, "the old timer does not end the replacement's ring");
  own.ring.fn();
  assert.strictEqual(stemOfNote(vines, m).classList.contains("ringing"), false, "its own timer does");
  g.renderVines();
  assert.strictEqual(stems(vines).some((k) => k.classList.contains("ringing")), false, "nothing is lit");
});

// GPT round 2, test 3: overlap and cancellation together. One note, two live rings — one already sounding, one painted
// ahead of its attack. ■ Stop drops only the unsounded one; the sounding ring keeps the glow until its own timer.
test("one vine, a sounding ring and an unsounded one: ■ Stop ends only the unsounded ring", () => {
  const t = soundVine(NOW - 0.05), { g, vines, n, ring } = t;
  const ahead = paint(g, n, NOW + 0.08);
  g.stop();
  g.renderVines();
  assert.strictEqual(rings(stemOfNote(vines, n)), true, "the sounding ring still lights it after ■ Stop and a redraw");
  ahead.ring.fn();                                         // the cancelled ring's callback comes due first
  assert.strictEqual(rings(stemOfNote(vines, n)), true, "a cancelled ring's late timer does not end the sounding one");
  g.renderVines();
  assert.strictEqual(rings(stemOfNote(vines, n)), true, "…through another redraw");
  ring.fn();
  assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "the sounding ring's own timer ends it");
  g.renderVines();
  assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "for good");
});

// Book column `col` through the real pump() with the clock 60ms before its attack — booked (the lookahead is 120ms)
// but not yet painted (paintDue paints 20ms ahead). Returns the attack's audio time.
function bookAhead(g, col) {
  const at = NOW + col * g.TICKS_PER_COL * g.anchorSPT;
  g.actx.currentTime = at - 0.06;
  g.actx.state = "running";
  Object.assign(g, { playing: true, anchorTime: NOW, anchorTick: 0, bookTick: col * g.TICKS_PER_COL, bookCol: col, endTime: Infinity });
  const stop = trapTimers();
  try { g.pump(); } finally { stop(); }
  assert.ok(g.colGains.some((e) => Math.abs(e.when - at) < 1e-9), `pump booked column ${col}`);
  assert.ok(g.paintQ.some((p) => p.col === col), `…and has not painted it yet`);
  return at;
}

// GPT round 2, finding 1 and test 1: the paint must light the vines the booking SOUNDED, not whatever the column
// holds when it is painted. A vine moved by the Scoop into an empty, already-booked column plays nothing there.
test("a vine moved by the Scoop into a booked empty column before its paint stays dark — and after an undo", () => {
  const t = soundVine(NOW - 1), { g, vines, n, ring } = t;   // (an old ring of the vine, long over)
  ring.fn();
  const at = bookAhead(g, 3);                              // column 3 is empty: its booking sounds no vine
  g.enterTray();
  g.traySel.push(n.id);
  g.trayMove(0, 3);                                        // 🧺 the vine, moved three columns right — into column 3
  assert.strictEqual(g.noteCol(noteById(g, n.id)), 3, "the vine now starts in column 3");
  g.actx.currentTime = at + 0.01;
  const stop = trapTimers();
  try { g.paintDue(at + 0.01); } finally { stop(); }      // the playhead reaches column 3
  assert.strictEqual(g.paintQ.length, 0, "column 3 was painted");
  assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "the moved vine is dark: it was never booked");
  g.exitTray();
  g.undoEdit();                                            // undo the move, just after column 3's attack time
  assert.strictEqual(g.noteCol(noteById(g, n.id)), 0, "the vine is back in column 0");
  assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "and the restored vine is dark");
});

// GPT round 2, finding 2 and test 2: a tempo change between booking and paint must not re-time the glow. The booked
// sound keeps the tempo it was booked at; retime() re-anchors only what is not booked yet.
test("a tempo change between booking and paint: the glow lasts as long as the BOOKED sound, through a redraw", () => {
  const t = soundVine(NOW - 1), { g, vines, n, ring } = t;
  ring.fn();
  const booked = n.durationTicks * g.anchorSPT * 1000;    // the vine's hold at the tempo it is booked at
  bookAhead(g, 0);
  const tempo = g.__document.getElementById("tempo");
  tempo.value = Math.round(+tempo.value / 2);              // half the tempo, before the paint
  g.Transport.retime();
  assert.ok(g.anchorSPT > (1.9 * booked) / (n.durationTicks * 1000), "retime() doubled the tick length");
  g.actx.currentTime = NOW;                                // the playhead reaches column 0 as its attack sounds
  const stop = trapTimers();
  let timers;
  try { g.paintDue(NOW); } finally { timers = stop(); }
  const ringT = timers.filter((x) => Math.abs(x.ms - booked) < 1e-6);
  assert.strictEqual(ringT.length, 1, "the ring's timer is the BOOKED hold, not the new tempo's");
  assert.ok(!timers.some((x) => Math.abs(x.ms - 2 * booked) < 1e-3), "and no timer at the new tempo's length");
  g.setCell(g.ROWS - 3, 8, true);                          // a redraw while it sounds
  assert.strictEqual(rings(stemOfNote(vines, n)), true, "lit through the redraw");
  ringT[0].fn();
  assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "dark when the booked sound ends");
  g.renderVines();
  assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "and on another redraw");
});

// GPT round 3, test 6: the same mixed rings, the SOUNDING callback first — the cancelled ring is already gone, so
// the stem goes dark at once (an implementation that skipped cancellation whenever an id had two rings would not).
test("one vine, a sounding ring and an unsounded one, ■ Stop: the sounding ring's timer alone ends the glow", () => {
  const t = soundVine(NOW - 0.05), { g, vines, n, ring } = t;
  const ahead = paint(g, n, NOW + 0.08);
  g.stop();
  g.renderVines();
  ring.fn();                                               // the sounding ring's own timer comes due first
  assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "dark at once: the other ring was cancelled");
  ahead.ring.fn();
  g.renderVines();
  assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "and stays dark");
});

// GPT round 3, finding 1 and test 1: the ring belongs to the booking, so it is recorded even when the paint finds no
// stem (dug up before its paint) or no column to draw (the field shrank under it) — and an undo while it sounds
// brings the vine back lit, until the booked end.
test("a booked vine dug up, or cut off by a shrink, before its paint: an undo while it sounds restores it lit", () => {
  for (const [how, edit] of [
    ["dug up", (g) => g.setCell(g.ROWS - 1, 0, false)],
    ["shrink", (g) => { g.modelSetCols(16); g.rebuildField(); }],
  ]) {
    const t = boot(), { g, vines } = t;
    if (how === "shrink") { g.modelSetCols(32); g.rebuildField(); }
    const c = how === "shrink" ? 20 : 0;
    g.modelSetCell(g.ROWS - 1, c, true);
    const n = g.melTrack().notes.find((q) => g.noteCol(q) === c);
    n.durationTicks = 3 * g.TICKS_PER_COL;
    g.reproject();
    g.renderVines();
    clockAt(g, NOW);
    g.anchorSPT = g.secPerTick();
    const at = bookAhead(g, c);
    const ms = n.durationTicks * g.anchorSPT * 1000;
    edit(g);                                               // before the paint
    assert.strictEqual(stemOfNote(vines, n), undefined, `${how}: no stem is drawn`);
    g.actx.currentTime = at;
    const stop = trapTimers();
    let timers;
    try { g.paintDue(at); } finally { timers = stop(); }
    const ringT = timers.filter((x) => Math.abs(x.ms - ms) < 1e-6);
    assert.strictEqual(ringT.length, 1, `${how}: the paint recorded the booked ring`);
    g.actx.currentTime = at + 0.1;                         // the note is sounding
    g.undoEdit();
    assert.strictEqual(rings(stemOfNote(vines, n)), true, `${how}: the undo restores it lit while it sounds`);
    ringT[0].fn();
    assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, `${how}: dark at the booked end`);
  }
});

// GPT round 3, test 2: Stop discards the paint queue. A column whose attack has sounded but whose paint has not come
// due (a late paint) still rings — so its vine lights for what is left of the ring.
test("a vine whose attack sounded before its paint came due, then an undo: it lights for the rest of its ring", () => {
  const t = soundVine(NOW - 1), { g, vines, n, ring } = t;
  ring.fn();
  const at = bookAhead(g, 0);
  const ms = n.durationTicks * g.anchorSPT * 1000;
  g.setCell(g.ROWS - 3, 8, true);
  g.actx.currentTime = at + 0.05;                          // past the attack; paintDue has not run
  const stop = trapTimers();
  let timers;
  try { g.undoEdit(); } finally { timers = stop(); }       // undo the plant: Stop, then the rebuild
  assert.strictEqual(rings(stemOfNote(vines, n)), true, "the sounding vine is lit after the undo");
  const ringT = timers.filter((x) => Math.abs(x.ms - (ms - 50)) < 1e-6);
  assert.strictEqual(ringT.length, 1, "for what is left of its ring: the booked end");
  ringT[0].fn();
  assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "and dark then");
});

// GPT round 3, finding 2 and test 3: the glow's ceiling is the recording of the pitch playRow SOUNDS — MIDI[r] — not
// the note's stored pitch, which may sit an octave off the row it projects to.
test("a sampled voice's glow ends with the recording of the pitch the row plays, not the note's stored pitch", () => {
  const { g } = boot({ instr: keep({ value: "musicbox" }) });   // a Voice menu that remembers its choice
  const r = g.ROWS - 1;
  g.modelSetCell(r, 0, true);
  const n = g.melTrack().notes.find((q) => g.noteCol(q) === 0);
  n.pitch = g.MIDI[r] - 12;                                // stored an octave down; it still projects to row r
  assert.strictEqual(g.projRow(n.pitch), r, "the stored pitch projects to the bottom row");
  n.durationTicks = 3 * g.TICKS_PER_COL;
  g.reproject();
  g.renderVines();
  const instr = Object.keys(g.SAMPLED)[0];
  g.instrEl.value = instr;                                 // the Voice menu
  assert.strictEqual(g.instrEl.value, instr, "the sampled voice is chosen");
  g.sampleBank[instr] = { ready: true, buffers: { [g.MIDI[r]]: { duration: 0.3 } } };   // a 0.3s recording at the row's pitch
  const played = g.ringCeiling(instr, g.MIDI[r]) * 1000, stored = g.ringCeiling(instr, n.pitch) * 1000;
  assert.ok(played < stored, "the stored pitch would claim a longer recording");
  clockAt(g, NOW);
  g.playing = true;
  g.anchorSPT = g.secPerTick();
  assert.ok(n.durationTicks * g.anchorSPT * 1000 > stored, "the vine outlasts both");
  const [v] = g.bookedRings(0);
  assert.ok(Math.abs(v.ms - played) < 1e-6, "the glow lasts as long as the recording the row plays");
});

// GPT round 3, finding 3 and test 4: a ring ends at its attack + its duration. A swung column paints at its straight
// time, early; a throttled tab paints late — the timer is counted from the attack either way.
test("a ring ends at its attack plus its duration, whether the paint came early (swing) or late", () => {
  {
    const t = soundVine(NOW - 1), { g, vines, n, ring } = t;
    ring.fn();
    const ms = n.durationTicks * g.anchorSPT * 1000;
    const at = bookAhead(g, 0);
    g.actx.currentTime = at + 0.1;                         // the paint comes 100ms late
    const stop = trapTimers();
    let timers;
    try { g.paintDue(at + 0.1); } finally { timers = stop(); }
    assert.strictEqual(timers.filter((x) => Math.abs(x.ms - (ms - 100)) < 1e-6).length, 1, "late paint: 100ms less to go");
    assert.strictEqual(rings(stemOfNote(vines, n)), true);
  }
  {
    const { g, vines } = boot();
    g.modelSetCell(g.ROWS - 1, 2, true);
    const n = g.melTrack().notes.find((q) => g.noteCol(q) === 2);
    n.durationTicks = 3 * g.TICKS_PER_COL;
    g.reproject();
    g.renderVines();
    g.levelSwing = true;
    g.anchorSPT = g.secPerTick();
    const col = g.TICKS_PER_COL * g.anchorSPT, straight = NOW + 2 * col, swung = NOW + 3 * col;
    const ms = n.durationTicks * g.anchorSPT * 1000;
    clockAt(g, straight);                                  // the straight time: the swung column paints now
    g.actx.state = "running";
    Object.assign(g, { playing: true, anchorTime: NOW, anchorTick: 0, bookTick: 2 * g.TICKS_PER_COL, bookCol: 2, endTime: Infinity });
    const stop = trapTimers();
    let timers;
    try { g.pump(); } finally { timers = stop(); }
    assert.strictEqual(rings(stemOfNote(vines, n)), true, "painted at its straight time");
    const ringT = timers.filter((x) => Math.abs(x.ms - (ms + (swung - straight) * 1000)) < 1e-6);
    assert.strictEqual(ringT.length, 1, "its ring runs to the swung attack + its duration");
    g.renderVines();
    assert.strictEqual(rings(stemOfNote(vines, n)), true, "lit through a redraw");
    ringT[0].fn();
    assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "and dark when it ends");
  }
});

// GPT round 3: a tempo can change without retime() — a #song= link answered after ▶ sets the slider and books on —
// so the glow must follow the tick length the sound is booked at (anchorSPT), not the slider's.
test("a tempo set without retime(): the glow follows the tick length the sound is booked at", () => {
  const t = soundVine(NOW - 1), { g, n, ring } = t;
  ring.fn();
  const tempo = g.__document.getElementById("tempo");
  tempo.value = Math.round(+tempo.value / 2);              // the slider moves; nothing re-anchors
  assert.ok(Math.abs(g.secPerTick() - g.anchorSPT) > 1e-9, "the slider and the booking disagree");
  bookAhead(g, 0);
  const entry = g.paintQ.find((p) => p.col === 0);
  assert.ok(Math.abs(entry.rings[0].ms - n.durationTicks * g.anchorSPT * 1000) < 1e-6, "the booked tick length times the glow");
});
