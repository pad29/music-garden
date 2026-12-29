// TUN-174 (the owner's D35: "C, A, A"): ▶ Play and ■ Stop stay one button. While the field plays, a click on it stops the
// field, and it says so in a colour of its own (`.stop`) as well as in its label. The two change together, whatever starts or ends
// the playback. ▶ pressed after a ■ starts where a first ▶ does, counted in as a first one is.
//
// The real start(), stop() and pump() run here; the clock and the timers are the test's, and the sound is recorded, not made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { classList } from "./helpers/vine-grips-fixtures.mjs";
import { loadGame } from "./harness.mjs";
import { launch } from "./helpers/quest-e6-fixtures.mjs";

const PAGE = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const button = (textContent = "", names = []) => ({ onclick: null, style: {}, textContent, classList: classList(new Set(names)), addEventListener() {} });
/** ▶ Play as the page ships it: its label and its classes are index.html's own. */
const shipped = () => { const m = PAGE.match(/<button id="play"([^>]*)>([^<]*)<\/button>/); assert.ok(m, "#play is in the page");
  return button(m[2], ((m[1].match(/class="([^"]*)"/) || [])[1] || "").split(/\s+/).filter(Boolean)); };
const buttons = () => ({ play: shipped(), loop: button(), jam: button() });

/** A gain that keeps everything done to it, in `log`: connecting, disconnecting, any call on its `gain` and any value set on it
 *  directly. `at(t)` is its value at time `t`, or NaN once anything but a plain
 *  set was asked of it: a fade's value is not worked out here, so it is no proof of silence. A method the node does not have throws. */
const gain = clock => { const log = [], writes = []; let unknown = false;
  const param = new Proxy({}, {
    get: (_, how) => (v, t) => { log.push(how); if (how === "setValueAtTime") writes.push([v, t]); else unknown = true; },
    set: (_, what, v) => { log.push(what + "="); writes.push([v, clock.now]); return true; } });
  return { log, gain: param, connect() { log.push("connect"); }, disconnect() { log.push("disconnect"); },
    at: t => unknown ? NaN : writes.reduce((v, [x, when]) => when <= t ? x : v, 1) }; };

/** A silent audio context on the test's clock. `booked` keeps each column booked, when, and its five gains; `clicks` each click of a
 *  count, and the gain it goes through. `shared` is what every column plays into: the five buses and the master. */
function silence(g) {
  const clock = { now: 10 }, booked = [], clicks = [];
  g.actx = { state: "running", get currentTime() { return clock.now; }, resume() {}, createGain: () => gain(clock) };
  const shared = ["master", "voiceBus", "jamBus", "drumBus", "reverb", "clickBus"].map(name => g[name] = gain(clock));
  g.initAudio = () => {}; g.playRow = () => {}; g.jamStep = () => {}; for (const d of g.DRUMS) d.play = () => {};
  g.clickAt = t => { clicks.push({ t, bus: g.clickBus }); };
  const real = g.bookColumn;
  g.bookColumn = (col, tk) => { real(col, tk); booked.push({ col, t: g.tick2time(tk), gains: [...g.colGains.at(-1).g] }); };
  /** The clock moves on by `s` seconds, pumped every 25 ms as in a browser, whether the field plays or not. */
  const run = s => { const end = clock.now + s; while (clock.now < end) { clock.now += 0.025; g.pump(); } };
  /** …until `n` columns are booked: at most 30 s of its time, so a field that never books them fails here and does not hang. */
  const runTo = n => { for (let i = 0; i < 1200 && booked.length < n; i++) run(0.025); assert.ok(booked.length >= n, `${n} columns booked`); };
  return { clock, booked, clicks, shared, run, runTo };
}
function game(t, scope = { kind: "studio" }) {
  const b = buttons(), g = loadGame({ fresh: true, elements: b });
  t.after(() => { if (g.playing) g.stop(); clearTimeout(g.autosaveT); });
  const audio = silence(g);
  g.setPlayScope(scope); g.renderStage();
  return { g, b, ...audio };
}
/** What the button says a click will do, in its label and in its colour, and whether that is so. */
const says = (g, play, playing, why) => {
  assert.equal(g.playing, playing, why);
  assert.equal(play.textContent, playing ? "■ Stop" : "▶ Play", `${why}: the label`);
  assert.equal(play.classList.contains("stop"), playing, `${why}: the colour`);
};

test("the colour of ■ Stop comes and goes with the label: ▶, ■, the natural end, a loop's wrap, another level", t => {
  const { g, b, run } = game(t, { kind: "package", packageId: "intro" });
  says(g, b.play, false, "a level just opened");
  b.play.onclick(); says(g, b.play, true, "▶ clicked");
  b.play.onclick(); says(g, b.play, false, "clicked again: it stops, as its label says");
  g.looping = false;
  b.play.onclick(); run(0.5); says(g, b.play, true, "part of the way"); run(60); says(g, b.play, false, "the field ended by itself");
  b.loop.onclick(); assert.equal(g.looping, true);
  b.play.onclick(); run(60); says(g, b.play, true, "with Loop on it never ends by itself");
  b.play.onclick(); says(g, b.play, false, "…and ■ ends it"); assert.equal(g.looping, true, "Loop stays on");
  b.play.onclick(); g.renderLevel(); says(g, b.play, false, "a level drawn while the field played");
});

test("Jam starts and stops the field by its own button, and ■ stops a jam: the look follows", t => {
  const { g, b } = game(t);
  b.jam.onclick(); says(g, b.play, true, "Jam started the field");
  b.jam.onclick(); says(g, b.play, false, "Jam off");
  b.jam.onclick(); b.play.onclick(); says(g, b.play, false, "■ during a jam"); assert.equal(g.jamMode, true, "Jam stays on");
  b.play.onclick(); says(g, b.play, true, "▶ again, with the band");
});

test("▶ after a ■ starts where a first ▶ does: the first column, a pinned cursor, the chosen bars", t => {
  const { g, b, clock, booked, run } = game(t);
  g.doc.meterMap = [{ tick: 0, preset: "4/4", originTick: 0 }]; g._tintKey = null;
  for (const [what, col, place] of [
    ["the first column", 0, () => {}],
    ["a pinned cursor", 5, () => g.pinCursor(5)],
    ["the chosen bars, over the pinned cursor", 8, () => { g.loopStart = 8; g.loopEnd = 16; }]]) {
    place();
    b.play.onclick(); run(1); assert.ok(booked.length > 2, `${what}: the first run is under way`); b.play.onclick();
    booked.length = 0; run(1); assert.deepEqual(booked, [], `${what}: ■ leaves it silent`);
    const at = clock.now; b.play.onclick();
    assert.equal(booked[0].col, col, what); assert.ok(Math.abs(booked[0].t - at - 0.03) < 1e-9, `${what}: at once, with one click`);
    b.play.onclick(); booked.length = 0;
  }
});

test("▶ after a ■ is counted in again when the click is set to count in, and not when it is off", t => {
  const { g, b, clicks, booked, run } = game(t);
  g.doc.meterMap = [{ tick: 0, preset: "4/4", originTick: 0 }]; g._tintKey = null;
  g.clickMode = "in";
  for (const what of ["the first ▶", "▶ after a ■ during the count", "▶ after a ■ during the notes"]) {
    clicks.length = booked.length = 0;
    b.play.onclick(); says(g, b.play, true, `${what}: ■ Stop from the first count on`);
    assert.equal(clicks.length, 4, `${what}: one bar of 4/4`); assert.deepEqual(booked, [], `${what}: no note yet`);
    if (what !== "the first ▶") { run(6); assert.equal(booked[0].col, 0, `${what}: then the field`); }
    b.play.onclick(); says(g, b.play, false, `${what}: stopped`);
  }
  g.clickMode = "off"; clicks.length = booked.length = 0;
  b.play.onclick(); assert.deepEqual(clicks, []); assert.equal(booked[0].col, 0, "no count: the field at once");
});

test("■ silences the column booked but not yet begun, on all five of its gains, and lets the one that is sounding ring out", t => {
  const { g, b, clock, booked, shared, run, runTo } = game(t);
  b.play.onclick(); runTo(2);
  const [now, next] = booked; assert.ok(now.t < clock.now && next.t > clock.now, "one sounds, the next is booked ahead");
  assert.deepEqual(now.gains.map(x => x.log), Array(5).fill(["connect"]), "the sounding column is connected, and nothing more");
  const heardThrough = () => [...now.gains, ...shared].map(x => x.log.join()), before = heardThrough();
  b.play.onclick(); says(g, b.play, false, "■ between the two");
  assert.equal(next.gains.length, 5); assert.deepEqual(next.gains.map(x => x.at(next.t)), [0, 0, 0, 0, 0], "the next attack is never heard");
  assert.deepEqual(heardThrough(), before, "nothing at all is done to what the sounding column is heard through: its notes ring out");
  run(2); assert.equal(booked.length, 2, "and nothing is booked after it");
});

test("■ during a count-in, after its first click: the clicks already scheduled are silenced, and no note follows", t => {
  const { g, b, clock, clicks, booked, run } = game(t);
  g.doc.meterMap = [{ tick: 0, preset: "4/4", originTick: 0 }]; g._tintKey = null; g.clickMode = "in";
  b.play.onclick(); assert.equal(clicks.length, 4); run(0.1);
  assert.ok(clicks[0].t < clock.now && clicks[1].t > clock.now, "the first click has sounded, three are to come");
  assert.deepEqual(clicks.map(c => c.bus.at(c.t)), [1, 1, 1, 1], "all four would be heard");
  b.play.onclick(); says(g, b.play, false, "■ during the count");
  assert.deepEqual(clicks.map(c => c.bus.at(c.t)), [1, 0, 0, 0], "only the one already heard");
  run(6); assert.deepEqual(booked, []); assert.equal(clicks.length, 4);
});

test("a quest: ■ half-way credits no listen, and the whole pass after it is credited, once", t => {
  const b = buttons(), { g } = launch(t, "firefly-crossing", { elements: b }), { run, runTo } = silence(g);
  const passes = []; g.onCompletePass = r => { passes.push(r); };
  g.looping = false;
  b.play.onclick(); says(g, b.play, true, "▶ in a quest");
  runTo(g.COLS / 2);
  b.play.onclick(); says(g, b.play, false, "■ half-way"); run(1); assert.deepEqual(passes, []);
  b.play.onclick(); run(60); says(g, b.play, false, "heard to its end");
  assert.equal(passes.length, 1);
});

// ---- The colours themselves (index.html) ----
test("■ Stop is told apart from ▶ Play by lightness too, not by red against green alone, and its label is readable", () => {
  const hex = name => { const m = PAGE.match(new RegExp(`--${name}:#([0-9A-F]{6});`, "i")); assert.ok(m, `--${name}`); return m[1]; };
  const lum = h => { const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (x, y) => { const [a, b] = [lum(x), lum(y)].sort((p, q) => q - p); return (a + 0.05) / (b + 0.05); };
  assert.match(PAGE, /#play\.stop\{ background:var\(--stop\);/, "the class the game sets is the one the page styles");
  assert.ok(contrast(hex("stop"), "FFFFFF") >= 4.5, "white on ■ Stop");
  assert.ok(contrast(hex("stop"), hex("leaf")) >= 1.8, "■ Stop against ▶ Play's green");
});
