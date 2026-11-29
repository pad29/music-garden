// TUN-146: a held note booked at one tempo sounds for its whole booked hold when the tempo is raised while it rings.
//
// Every column's sound runs through that column's own gains, and pump() (js/playback.js) disconnects them once the
// column's window is over, so a long song does not grow the audio graph forever. The window used to be read from the
// LIVE tempo (MAX_VINE columns of the slider's stepDur(), plus GC_TAIL), while a note's hold is frozen at booking
// (durationTicks*anchorSPT, EDITOR-DESIGN §16 2b). An eight-step vine booked at 40 BPM holds 6s; raise the tempo to
// 180 and the live window was ~4.33s, so its gains were cut under it. Now bookColumn records each column's own end
// (`until`) from the tick length it was booked with, and pump() frees each column when its own window ends.
//
// Everything below runs the game's own pump() and bookColumn(); only the audio factories are stubbed (playRow sounds
// nothing here) and the clock is the test's. Each gain remembers the audio time it was disconnected at.

import { test } from "node:test";
import assert from "node:assert";
import { boot, trapTimers } from "./helpers/vine-grips-fixtures.mjs";

const NOW = 10;
const WAKE = 0.025;                                        // pump's foreground wake: every 25ms

function clocked(bpm) {
  const t = boot(), { g } = t;
  const clock = { now: NOW };
  const gain = () => ({ cut: null, connect() {}, disconnect() { if (this.cut === null) this.cut = clock.now; },
    gain: { setValueAtTime() {}, linearRampToValueAtTime() {} } });
  g.actx = { state: "running", get currentTime() { return clock.now; }, resume() {}, createGain: gain };
  g.initAudio = () => {};
  g.playRow = () => {};
  const tempo = g.__document.getElementById("tempo");
  tempo.value = bpm;
  g.looping = true;                                        // the whole field, looped: endTime never comes
  Object.assign(g, { playing: true, step: 0, anchorTime: NOW, anchorTick: 0, anchorSPT: g.secPerTick(),
    bookTick: 0, bookCol: 0, endTime: Infinity });
  g.colGains.length = 0;
  const pumpAt = (s) => { clock.now = s; const stop = trapTimers(); try { g.pump(); } finally { stop(); } };
  return { ...t, g, clock, tempo, pumpAt };
}
// An eight-step vine (MAX_VINE) at column 0, bottom row.
function vineAt0(g) {
  const r = g.ROWS - 1;
  g.modelSetCell(r, 0, true);
  const n = g.melTrack().notes.find((q) => g.noteCol(q) === 0);
  n.durationTicks = g.MAX_VINE * g.TICKS_PER_COL;
  g.reproject();
  assert.strictEqual(g.holdOf(r, 0) > 0, true, "column 0 sounds a held note");
  return { r, n };
}
const connected = (e) => e.g.every((x) => x.cut === null);
const cutAt = (e) => { const c = e.g.map((x) => x.cut); assert.ok(c.every((x) => x === c[0]), "a column's five gains go together"); return c[0]; };

// Every entry pump() has booked so far, kept by identity (pump drops a freed one from colGains).
function track(g, seen) { for (const e of g.colGains) if (!seen.includes(e)) seen.push(e); return seen; }

test("an eight-step vine booked at 40 BPM keeps its gains through a raise to 180 until its booked end plus the tail", () => {
  const { g, tempo, pumpAt } = clocked(40);
  const { r } = vineAt0(g);
  const spt40 = g.anchorSPT;
  pumpAt(NOW - 0.06);                                      // column 0's attack is inside the 120ms lookahead
  assert.strictEqual(g.colGains.length, 1, "pump booked column 0 alone");
  const e0 = g.colGains[0];
  assert.strictEqual(e0.when, NOW, "at NOW");
  const hold = g.holdOf(r, 0);
  assert.ok(Math.abs(hold - 6) < 1e-9, `the vine holds 6s at 40 BPM (got ${hold})`);
  const end = NOW + hold + g.GC_TAIL;                      // its booked end plus the tail: NOW + 9s

  tempo.value = 180;                                       // the slider…
  g.Transport.retime();                                    // …and the re-anchor its input handler makes
  assert.ok(g.anchorSPT < spt40 / 4, "retime() took the new tempo");
  assert.ok(Math.abs(g.holdOf(r, 0) - hold / 4.5) < 1e-9, "a booking NOW would hold for 180's length — the booked one keeps 40's");

  const seen = [e0];
  let s = NOW - 0.06;
  let past45 = false;
  while (s < end + 0.5) {
    s += WAKE;
    pumpAt(s);
    track(g, seen);
    if (s <= end) assert.ok(connected(e0), `column 0's gains are still connected at ${(s - NOW).toFixed(3)}s after its attack`);
    if (s > NOW + 4.5) past45 = true;
  }
  assert.ok(past45, "pump ran past 4.5s of audio time");
  assert.ok(!connected(e0), "and disconnected once its booked end plus the tail had passed");
  const c0 = cutAt(e0);
  assert.ok(c0 > end && c0 <= end + WAKE + 1e-9, `on the first pump after ${end - NOW}s (cut at ${(c0 - NOW).toFixed(3)}s)`);
  assert.ok(!g.colGains.includes(e0), "and dropped from the ledger");

  // The clean-up still runs, on each column's own window: the columns booked at 180 behind column 0 end sooner
  // (eight columns at 180 is 1.33s, plus the tail), and they go then — not held back behind column 0.
  const fast = seen.filter((e) => e !== e0 && e.when < c0 - (8 * 60 / 180 / 2 + g.GC_TAIL) - WAKE);
  assert.ok(fast.length > 10, "many columns were booked at 180 and ended before column 0 did");
  for (const e of fast) {
    assert.ok(Math.abs(e.until - (e.when + g.MAX_VINE * 60 / 180 / 2 + g.GC_TAIL)) < 1e-9, "each column's window is 180's");
    const c = cutAt(e);
    assert.ok(c !== null && c > e.until && c <= e.until + WAKE + 1e-9, "freed on the first pump after its own window");
    assert.ok(c < c0, "before column 0");
  }
  // Nothing was freed early, and the ledger is only what is still in its window.
  for (const e of seen) { const c = cutAt(e); if (c !== null) assert.ok(c > e.until, "no column was disconnected before its own window ended"); }
  for (const e of g.colGains) assert.ok(e.until >= s, "everything left in the ledger is still in its window");
  for (let i = 1; i < g.colGains.length; i++)
    assert.ok(g.colGains[i - 1].when <= g.colGains[i].when, "the ledger keeps booking order (Transport.end and bookCountIn rely on it)");
});

test("at a steady tempo each column is freed at exactly the old window: MAX_VINE steps of the tempo, plus the tail", () => {
  const { g, pumpAt } = clocked(108);
  vineAt0(g);
  const lag = g.MAX_VINE * g.stepDur() / 1000 + g.GC_TAIL;    // the window as it always was, with the tempo untouched
  const seen = [];
  let s = NOW - 0.06;
  while (s < NOW + 2 * lag) { s += WAKE; pumpAt(s); track(g, seen); }
  const freed = seen.filter((e) => cutAt(e) !== null);
  assert.ok(freed.length > 10, "the clean-up ran on many columns");
  for (const e of freed) {
    const c = cutAt(e);                                    // (this test passes on the build before TUN-146 too)
    assert.ok(c > e.when + lag && c <= e.when + lag + WAKE + 1e-9, "freed on the first pump after the old window");
  }
  for (const e of seen) if (cutAt(e) === null) assert.ok(e.when + lag >= s, "and every column still connected is inside it");
});

test("a lowered tempo keeps the window a column was booked with: a vine booked at 180 is freed on 180's window", () => {
  const { g, tempo, pumpAt } = clocked(180);
  vineAt0(g);
  pumpAt(NOW - 0.06);
  const e0 = g.colGains[0];
  assert.strictEqual(e0.when, NOW);
  tempo.value = 40;
  g.Transport.retime();
  const booked = NOW + g.MAX_VINE * 60 / 180 / 2 + g.GC_TAIL;   // 1.33s of vine plus the tail — not 40's 6s
  let s = NOW - 0.06;
  while (s < booked + 0.2) { s += WAKE; pumpAt(s); if (s <= booked) assert.ok(connected(e0), "connected through its booked window"); }
  const c = cutAt(e0);
  assert.ok(c > booked && c <= booked + WAKE + 1e-9, "freed on its booked window, not the live tempo's longer one");
});
