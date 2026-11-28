// TUN-143: a sounding vine keeps its glow when the field redraws during playback.
//
// paintCol (js/playback.js) lights a vine's stem with .ringing for exactly as long as the note rings (EDITOR-DESIGN
// §16 2c). It used to light the stem ELEMENT and set a timer to clear that element — so any renderVines() while the
// note sounded (a plant, a dig, the 🧺 Scoop, an undo) drew a fresh, dark stem and the timer cleared a detached one.
// Now ringVine (js/grid.js) keeps the ring by note id with its own timer: renderVines() draws a ringing note's stem
// with .ringing, and the timer clears whichever stem is displayed when the ring ends — and forgets the id, so a
// carried glow can never outlive its note.
//
// Every test runs as play() leaves things: playing true, the tick length frozen at a positive anchorSPT. The fake DOM
// and boot are tests/helpers/vine-grips-fixtures.mjs (className and classList share one token set, as in a browser).

import { test } from "node:test";
import assert from "node:assert";
import { boot, stems, seedVine, trapTimers } from "./helpers/vine-grips-fixtures.mjs";

const PAIR = { offs: [0, 4], midis: [60, 64] };
const rings = (el) => el.classList.contains("ringing") && el.className.split(" ").includes("ringing");
const stemOfNote = (vines, n) => stems(vines).find((k) => String(k.dataset.id) === String(n.id));

// Boot, draw a 3-step vine, start "playback", and let the playhead reach its column. Returns the ring's own timer
// (the one whose ms is the note's duration) apart from every other timer paintCol set.
function soundVine() {
  const t = boot(), { g, vines } = t;
  const n = seedVine(g);
  g.playing = true;
  g.anchorSPT = g.secPerTick();
  assert.ok(g.anchorSPT > 0, "a real tick length");
  const ms = Math.min(n.durationTicks * g.anchorSPT * 1000, g.ringCeiling(g.instrEl.value, n.pitch) * 1000);
  assert.ok(ms > 0 && Number.isFinite(ms), "a positive, finite ring");
  const stop = trapTimers();
  let timers;
  try { g.paintCol(0, false); } finally { timers = stop(); }
  const ring = timers.filter((x) => x.ms === ms);
  assert.strictEqual(ring.length, 1, "paintCol set exactly one timer for the ring's own duration");
  return { ...t, n, ms, ring: ring[0], others: timers.filter((x) => x !== ring[0]) };
}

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
    // silences only columns not yet sounding, and this note already is: it rings out, so its stem stays lit.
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

test("a vine re-rung while it still glows (a loop shorter than the vine) is not darkened by the first ring's timer", () => {
  const { g, vines, n, ms, ring } = soundVine();
  const stop = trapTimers();
  let timers;
  try { g.paintCol(0, false); } finally { timers = stop(); }   // the loop wraps and the playhead reaches it again
  const second = timers.filter((x) => x.ms === ms);
  assert.strictEqual(second.length, 1, "the second ring has its own timer");
  g.renderVines();
  ring.fn();                                               // the FIRST ring's timer
  assert.strictEqual(rings(stemOfNote(vines, n)), true, "the second ring is still sounding: still lit");
  g.renderVines();
  assert.strictEqual(rings(stemOfNote(vines, n)), true, "…and a redraw keeps it");
  second[0].fn();
  assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "the second ring's timer ends it");
  g.renderVines();
  assert.strictEqual(stemOfNote(vines, n).classList.contains("ringing"), false, "for good");
});

test("a vine dug up while it rings leaves nothing lit, and its timer coming due is harmless", () => {
  const { g, vines, n, ring } = soundVine();
  g.setCell(g.ROWS - 1, 0, false);                         // dig up the vined seed: its stem goes with it
  assert.strictEqual(stemOfNote(vines, n), undefined, "the stem is gone");
  assert.doesNotThrow(() => ring.fn(), "the ring's timer finds no stem and does nothing");
  g.setCell(g.ROWS - 1, 0, true);                          // a new seed in the same place is a new note
  g.renderVines();
  assert.strictEqual(stems(vines).some((k) => k.classList.contains("ringing")), false, "nothing is lit");
});
