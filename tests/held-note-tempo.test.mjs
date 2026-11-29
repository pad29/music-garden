// TUN-146: a held note booked at one tempo sounds for its whole booked hold when the tempo is raised while it rings.
//
// Every column's sound runs through that column's own gains, and pump() (js/playback.js) disconnects them once the
// column's window is over, so a long song does not grow the audio graph forever. The window used to be read from the
// LIVE tempo (MAX_VINE columns of the slider's stepDur(), plus GC_TAIL), while a note's hold is frozen at booking
// (durationTicks*anchorSPT, EDITOR-DESIGN §16 2b). An eight-step vine booked at 40 BPM holds 6s; raise the tempo to
// 180 and the live window was ~4.33s, so its gains were cut under it. Now bookColumn records each column's own end
// (`until`) from the tick length it was booked with, and pump() frees each column when its own window ends.
//
// Everything below runs the game's own pump() and bookColumn(); only the audio factories are stubbed — playRow
// RECORDS what it was asked to sound (row, attack, hold) instead of sounding it — and the clock is the test's. Each
// gain remembers the audio time it was disconnected at.

import { test } from "node:test";
import assert from "node:assert";
import { boot, trapTimers } from "./helpers/vine-grips-fixtures.mjs";

const NOW = 10;
const WAKE = 0.025;                                        // pump's foreground wake: every 25ms
const near = (a, b) => Math.abs(a - b) < 1e-9;

// Playback as play() leaves it, at `bpm`, booking from column `col` (tick 0 sounds at NOW), the whole field looped.
function clocked(bpm, col = 0) {
  const t = boot(), { g } = t;
  const clock = { now: NOW }, played = [];
  const gain = () => ({ cut: null, connect() {}, disconnect() { if (this.cut === null) this.cut = clock.now; },
    gain: { setValueAtTime() {}, linearRampToValueAtTime() {} } });
  g.actx = { state: "running", get currentTime() { return clock.now; }, resume() {}, createGain: gain };
  g.initAudio = () => {};
  g.playRow = (r, at, hold) => played.push({ r, at, hold, booked: g.colGains.length });   // `booked`: this column's index
  const tempo = g.__document.getElementById("tempo");
  tempo.value = bpm;
  g.looping = true;                                        // endTime never comes
  Object.assign(g, { playing: true, step: col, anchorTime: NOW, anchorTick: 0, anchorSPT: g.secPerTick(),
    bookTick: col * g.TICKS_PER_COL, bookCol: col, endTime: Infinity });
  g.colGains.length = 0;
  const pumpAt = (s) => { clock.now = s; const stop = trapTimers(); try { g.pump(); } finally { stop(); } };
  return { ...t, g, clock, tempo, played, pumpAt };
}
// An eight-step vine (MAX_VINE) at column `col`, bottom row.
function vineAt(g, col = 0) {
  const r = g.ROWS - 1;
  g.modelSetCell(r, col, true);
  const n = g.melTrack().notes.find((q) => g.noteCol(q) === col);
  n.durationTicks = g.MAX_VINE * g.TICKS_PER_COL;
  g.reproject();
  return { r, n };
}
// The booking pump() made of the vine: the row, attack and hold bookColumn handed playRow, and that column's ledger entry.
function bookedVine(g, played, r) {
  const p = played.filter((x) => x.r === r);
  assert.strictEqual(p.length, 1, "bookColumn sounded the vine's row once");
  const e = g.colGains[p[0].booked];
  assert.ok(e && near(e.when, p[0].at), "the vine's column is in the ledger, at the attack playRow was given");
  assert.strictEqual(e.g.length, 5, "with its five gains (voice, jam, drums, reverb, click)");
  return { ...p[0], e };
}
const connected = (e) => e.g.every((x) => x.cut === null);
const cutAt = (e) => { const c = e.g.map((x) => x.cut); assert.ok(c.every((x) => x === c[0]), "a column's five gains go together"); return c[0]; };
function track(g, seen) { for (const e of g.colGains) if (!seen.includes(e)) seen.push(e); return seen; }   // by identity: pump drops a freed entry
// Pump every WAKE from `from` to `to`; `each(s)` runs after each pump.
function run(g, pumpAt, from, to, each) { let s = from; while (s < to) { s += WAKE; pumpAt(s); each(s); } return s; }

test("an eight-step vine booked at 40 BPM keeps its gains through a raise to 180 mid-hold until its booked end plus the tail", () => {
  const { g, tempo, played, pumpAt } = clocked(40);
  const { r } = vineAt(g);
  const spt40 = g.anchorSPT;
  pumpAt(NOW - 0.06);                                      // column 0's attack is inside the 120ms lookahead
  const v = bookedVine(g, played, r), e0 = v.e;
  assert.ok(near(v.at, NOW), "the attack is at NOW");
  assert.ok(near(v.hold, 6), `bookColumn asked playRow for the 6s hold of eight steps at 40 BPM (got ${v.hold})`);
  const end = v.at + v.hold + g.GC_TAIL;                   // its booked end plus the tail: NOW + 9s

  pumpAt(v.at + 0.10);                                     // the note is SOUNDING…
  assert.ok(connected(e0));
  tempo.value = 180;                                       // …when the slider goes to 180
  g.Transport.retime();                                    // …and the re-anchor its input handler makes
  assert.ok(g.anchorSPT < spt40 / 4, "retime() took the new tempo");

  const seen = [e0];
  let past45 = false;
  const s = run(g, pumpAt, v.at + 0.10, end + 0.5, (s) => {
    track(g, seen);
    if (s <= end) assert.ok(connected(e0), `the vine's five gains are still connected ${(s - v.at).toFixed(3)}s after its attack`);
    if (s > v.at + 4.5) past45 = true; });
  assert.ok(past45, "pump ran past 4.5s of audio time");
  const c0 = cutAt(e0);
  assert.ok(c0 !== null && c0 > end && c0 <= end + WAKE + 1e-9, `disconnected on the first pump after ${end - v.at}s (cut at ${c0 === null ? "never" : (c0 - v.at).toFixed(3) + "s"})`);
  assert.ok(!g.colGains.includes(e0), "and dropped from the ledger");

  // The clean-up still runs, on each column's own window: the columns booked at 180 behind the vine end sooner
  // (eight columns at 180 is 1.33s, plus the tail), and they go then — not held back behind it.
  const w180 = g.MAX_VINE * 60 / 180 / 2 + g.GC_TAIL;
  const fast = seen.filter((e) => e !== e0 && e.when + w180 < c0 - WAKE);
  assert.ok(fast.length > 10, "many columns were booked at 180 and ended before the vine did");
  for (const e of fast) {
    const c = cutAt(e);
    assert.ok(c !== null && c > e.when + w180 && c <= e.when + w180 + WAKE + 1e-9, "each freed on the first pump after 180's window");
    assert.ok(c < c0, "before the vine");
  }
  for (const e of seen) { const c = cutAt(e); if (c !== null) assert.ok(c > e.until, "no column was disconnected before its own window ended"); }
  for (const e of g.colGains) assert.ok(e.until >= s, "everything left in the ledger is still in its window");
});

// GPT round 1, finding 2 and missing test 2: the slider and the booking anchor can already disagree when a column is
// booked — a shared song that finishes loading mid-play sets the slider without a re-anchor. A window read from the
// slider (stepDur()) instead of the tick length the column was booked with would cut this vine at 4.33s too.
test("a vine booked at a 40 BPM anchor while the slider already reads 180 keeps its gains until its booked end plus the tail", () => {
  const { g, tempo, played, pumpAt } = clocked(40);
  const { r } = vineAt(g);
  tempo.value = 180;                                       // no retime(): the anchor still books at 40
  assert.ok(g.anchorSPT > 4 * g.secPerTick(), "the slider and the anchor disagree");
  pumpAt(NOW - 0.06);
  const v = bookedVine(g, played, r), e0 = v.e;
  assert.ok(near(v.hold, 6), "booked with the anchor's 6s hold");
  const end = v.at + v.hold + g.GC_TAIL;
  let past45 = false;
  run(g, pumpAt, NOW - 0.06, end + 0.2, (s) => {
    if (s <= end) assert.ok(connected(e0), `still connected ${(s - v.at).toFixed(3)}s after its attack`);
    if (s > v.at + 4.5) past45 = true; });
  assert.ok(past45);
  const c = cutAt(e0);
  assert.ok(c !== null && c > end && c <= end + WAKE + 1e-9, "disconnected on the first pump after its booked end plus the tail");
});

// GPT round 1, missing test 3: the window counts from the SWUNG attack, not the column's straight time. Level swing
// sounds column 2 a whole column late — 750ms at 40 BPM.
test("a swung vine's window counts from its swung attack, not its straight column time", () => {
  const { g, played, pumpAt } = clocked(40, 2);
  g.levelSwing = true;
  assert.strictEqual(g.swingTicks(2), g.TICKS_PER_COL, "column 2 swings a whole column late");
  const { r } = vineAt(g, 2);
  const col = g.TICKS_PER_COL * g.anchorSPT, straight = NOW + 2 * col;
  pumpAt(straight - 0.06);
  const v = bookedVine(g, played, r), e0 = v.e;
  assert.ok(near(v.at, straight + col), "the attack is a whole column (750ms) after the straight time");
  assert.ok(near(v.hold, 6));
  const end = v.at + v.hold + g.GC_TAIL;
  let between = false;
  run(g, pumpAt, straight - 0.06, end + 0.2, (s) => {
    if (s <= end) assert.ok(connected(e0), `still connected ${(s - v.at).toFixed(3)}s after its attack`);
    if (s > straight + v.hold + g.GC_TAIL && s <= end) between = true; });
  assert.ok(between, "pumped between the straight deadline and the swung one");
  const c = cutAt(e0);
  assert.ok(c !== null && c > end && c <= end + WAKE + 1e-9, "disconnected on the first pump after the swung attack's deadline");
});

test("at a steady tempo each column is freed at exactly the old window: MAX_VINE steps of the tempo, plus the tail", () => {
  const { g, pumpAt } = clocked(108);
  vineAt(g);
  const lag = g.MAX_VINE * g.stepDur() / 1000 + g.GC_TAIL;    // the window as it always was, with the tempo untouched
  const seen = [];
  const s = run(g, pumpAt, NOW - 0.06, NOW + 2 * lag, () => track(g, seen));
  const freed = seen.filter((e) => cutAt(e) !== null);
  assert.ok(freed.length > 10, "the clean-up ran on many columns");
  for (const e of freed) {
    const c = cutAt(e);                                    // (this test passes on the build before TUN-146 too)
    assert.ok(c > e.when + lag && c <= e.when + lag + WAKE + 1e-9, "freed on the first pump after the old window");
  }
  for (const e of seen) if (cutAt(e) === null) assert.ok(e.when + lag >= s, "and every column still connected is inside it");
});

test("a lowered tempo keeps the window a column was booked with: a vine booked at 180 is freed on 180's window", () => {
  const { g, tempo, played, pumpAt } = clocked(180);
  const { r } = vineAt(g);
  pumpAt(NOW - 0.06);
  const v = bookedVine(g, played, r), e0 = v.e;
  assert.ok(near(v.hold, g.MAX_VINE * 60 / 180 / 2), "booked with 180's hold");
  pumpAt(v.at + 0.10);                                     // sounding, when the tempo drops to 40
  tempo.value = 40;
  g.Transport.retime();
  const booked = v.at + v.hold + g.GC_TAIL;                // 1.33s of vine plus the tail — not 40's 6s
  run(g, pumpAt, v.at + 0.10, booked + 0.2, (s) => { if (s <= booked) assert.ok(connected(e0), "connected through its booked window"); });
  const c = cutAt(e0);
  assert.ok(c !== null && c > booked && c <= booked + WAKE + 1e-9, "freed on its booked window, not the live tempo's longer one");
});
