// TUN-148: the Tempo slider shows its number the way a cell shows its note name. The tip keeps no copy of
// the tempo — it reads the slider when it is drawn, and the slider's value setter redraws a visible tip —
// so every path that moves the slider from code must leave the tip reading what the slider reads. These
// tests drive the real handlers (js/playback.js) through the harness's #tempo, which records listeners,
// and watch a recording #tempoTip. Layout and look are the browser check's (reviews/TUN-148-*.md).

import { test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { loadGame } from "./harness.mjs";

const PAUSE_SLACK = 200;   // ms past TIP_PAUSE_MS before a hover tip must be up

function tipEl() { return { hidden: true, textContent: "", style: {} }; }

/** A fresh game with a recording tip; `setup` as loadGame's. Window listeners are recorded too. */
function game(setup = null) {
  const tip = tipEl(), win = {};
  const g = loadGame({ fresh: true, elements: { tempoTip: tip }, setup: w => {
    w.addEventListener = (type, fn) => { (win[type] ||= []).push(fn); };
    w.removeEventListener = (type, fn) => { win[type] = (win[type] || []).filter(f => f !== fn); };
    if (setup) setup(w);
  } });
  g.openLoadGate();   // as DOMContentLoaded does on the page: the gate's window listeners come off
  const tempo = g.__document.getElementById("tempo");
  tempo.getBoundingClientRect = () => ({ left: 100, top: 50, width: 216, height: 20, right: 316, bottom: 70 });
  const fire = (type, ev = {}) => (tempo.__listeners[type] || []).forEach(fn => fn(ev));
  const fireWin = (type, ev = {}) => (win[type] || []).forEach(fn => fn(ev));
  return { g, tempo, tip, fire, fireWin };
}

const wait = ms => new Promise(r => setTimeout(r, ms));
const shows = (tip, tempo, why) => {
  assert.strictEqual(tip.hidden, false, why + ": the tip is up");
  assert.strictEqual(tip.textContent, tempo.value, why + ": the tip reads what the slider reads");
};

/** Puts the tip up the keyboard's way (Tab onto the slider), which needs no timer. */
function keyboardOn(t) {
  t.tempo.matches = sel => sel === ":focus-visible";
  t.fire("focus");
  shows(t.tip, t.tempo, "precondition");
}

test("the tempo tip waits for the note-name tip's own pause", () => {
  const grid = readFileSync(new URL("../js/grid.js", import.meta.url), "utf8");
  assert.match(grid, /const TIP_PAUSE_MS=450;/, "the note tip's pause is the shared constant");
  assert.match(grid, /\}, TIP_PAUSE_MS\); \}\);/, "…and the note tip uses it");
  const { g } = game();
  assert.strictEqual(g.TIP_PAUSE_MS, 450);
});

test("a mouse resting on the slider shows the number after the pause, not before", async () => {
  const t = game();
  t.tempo.value = 108;
  t.fire("pointerenter", { pointerType: "mouse" });
  assert.strictEqual(t.tip.hidden, true, "nothing while the pointer is only passing");
  await wait(t.g.TIP_PAUSE_MS + PAUSE_SLACK);
  shows(t.tip, t.tempo, "after the pause");
  assert.strictEqual(t.tip.textContent, "108", "the number alone");
  t.fire("pointerleave", { pointerType: "mouse" });
  assert.strictEqual(t.tip.hidden, true, "leaving hides it");
});

test("a pen hovers like a mouse", async () => {
  const t = game();
  t.fire("pointerenter", { pointerType: "pen" });
  await wait(t.g.TIP_PAUSE_MS + PAUSE_SLACK);
  shows(t.tip, t.tempo, "pen hover");
});

test("leaving before the pause never shows the tip", async () => {
  const t = game();
  t.fire("pointerenter", { pointerType: "mouse" });
  t.fire("pointerleave", { pointerType: "mouse" });
  await wait(t.g.TIP_PAUSE_MS + PAUSE_SLACK);
  assert.strictEqual(t.tip.hidden, true);
});

test("a mouse drag shows the number at once, follows it, and outlives leaving the slider until release", () => {
  const t = game();
  t.fire("pointerdown", { pointerType: "mouse" });
  shows(t.tip, t.tempo, "pressed");
  // A drag moves the slider natively — no JS setter runs — so it is "input" that must redraw.
  t.tip.textContent = "stale";
  t.tempo.oninput();
  shows(t.tip, t.tempo, "after an input event");
  t.fire("pointerleave", { pointerType: "mouse" });
  shows(t.tip, t.tempo, "dragged off the slider, button still down");
  t.fireWin("pointerup", { pointerType: "mouse" });
  assert.strictEqual(t.tip.hidden, true, "released off the slider: hidden");
});

test("a released drag still under the pointer keeps the hover tip; a cancelled one ends the drag", async () => {
  const t = game();
  t.fire("pointerenter", { pointerType: "mouse" });
  await wait(t.g.TIP_PAUSE_MS + PAUSE_SLACK);
  t.fire("pointerdown", { pointerType: "mouse" });
  t.fireWin("pointerup", { pointerType: "mouse" });
  shows(t.tip, t.tempo, "released while hovering");
  t.fire("pointerleave", { pointerType: "mouse" });
  t.fire("pointerdown", { pointerType: "mouse" });
  t.fireWin("pointercancel", {});
  assert.strictEqual(t.tip.hidden, true, "a cancelled drag hides it");
});

test("the tip sits over the thumb and follows it from 40 to 180", () => {
  const t = game();
  t.fire("pointerdown", { pointerType: "mouse" });
  t.tempo.value = 40;
  assert.strictEqual(t.tip.textContent, "40");
  assert.strictEqual(t.tip.style.left, "108px", "left end: the rect's left plus half a thumb");
  assert.strictEqual(t.tip.style.top, "44px", "just above the slider, as the note tip sits above its cell");
  t.tempo.value = 180;
  assert.strictEqual(t.tip.textContent, "180");
  assert.strictEqual(t.tip.style.left, "308px", "right end: the rect's right less half a thumb");
});

test("touch: a finger shows the number, it follows the drag, and lifting or cancelling hides it", async () => {
  const t = game();
  t.fire("pointerenter", { pointerType: "touch" });          // the browser's own events for a tap…
  t.fire("pointerdown", { pointerType: "touch" });
  await wait(t.g.TIP_PAUSE_MS + PAUSE_SLACK);
  assert.strictEqual(t.tip.hidden, true, "…never start a hover or a mouse drag");
  t.fire("touchstart");
  shows(t.tip, t.tempo, "finger down");
  t.tempo.value = 150; t.tempo.oninput();
  shows(t.tip, t.tempo, "finger dragging");
  assert.strictEqual(t.tip.textContent, "150");
  t.fire("touchend");
  assert.strictEqual(t.tip.hidden, true, "finger lifted");
  t.fireWin("pointerup", { pointerType: "touch" });
  assert.strictEqual(t.tip.hidden, true, "and stays hidden");
  t.fire("touchstart"); t.fire("touchcancel");
  assert.strictEqual(t.tip.hidden, true, "a cancelled touch hides it too");
});

test("keyboard: Tab onto the slider or an arrow key shows the number; a click's focus does not; blur hides it", () => {
  const t = game();
  t.fire("focus");                                         // matches() → false: focus from a click or a tap
  assert.strictEqual(t.tip.hidden, true, "a pointer's focus is not the keyboard");
  t.fire("keydown", { key: "ArrowRight" });
  shows(t.tip, t.tempo, "an arrow key on a clicked slider");
  t.fire("blur");
  assert.strictEqual(t.tip.hidden, true, "blur hides it");
  t.fire("keydown", { key: "a" });
  assert.strictEqual(t.tip.hidden, true, "a key that does not move the slider does nothing");
  for (const key of ["ArrowUp", "ArrowDown", "ArrowLeft", "PageUp", "PageDown", "Home", "End"]) {
    t.fire("blur"); t.fire("keydown", { key });
    assert.strictEqual(t.tip.hidden, false, key + " moves the slider, so it shows the number");
  }
  t.fire("blur");
  keyboardOn(t);
  t.tempo.value = 120; t.tempo.oninput();
  assert.strictEqual(t.tip.textContent, "120");
});

test("the slider announces its own number: the tip is aria-hidden and outside the slider's label", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /<span id="tempoTip" class="notetip" hidden aria-hidden="true"><\/span>/);
  const label = html.match(/<label class="ctl">Tempo [^\n]*<\/label>/)[0];
  assert.doesNotMatch(label, /tempoTip/, "inside the label it would join the slider's accessible name");
  assert.match(label, /<input type="range" id="tempo"/, "a native range: a screen reader reads its value");
  assert.doesNotMatch(label, /aria-valuetext/, "no second copy of the number for a screen reader either");
});

// ---- every way the tempo moves without the player touching the slider ----

test("picking a groove redraws the number", () => {
  const t = game(); keyboardOn(t);
  const i = t.g.GROOVES.findIndex(gr => gr.bpm !== +t.tempo.value);
  t.g.grooveIdx = i; t.g.applyGrooveTempo();
  shows(t.tip, t.tempo, "groove");
  assert.strictEqual(+t.tip.textContent, t.g.GROOVES[i].bpm);
});

test("a famous tune's loan, its return on undo, and redo each redraw the number", () => {
  const t = game();
  t.tempo.value = 108; t.g.journalClear();
  keyboardOn(t);
  t.g.placeFamous(t.g.FAMOUS.taps, t.g.FAMOUS_TEMPO.taps);
  shows(t.tip, t.tempo, "the loan");
  assert.strictEqual(t.tip.textContent, "40", "Taps borrows 40");
  t.g.undoEdit();
  shows(t.tip, t.tempo, "undo");
  assert.strictEqual(t.tip.textContent, "108", "undo gives the player's tempo back");
  t.g.redoEdit();
  assert.strictEqual(t.tip.textContent, "40", "redo borrows it again");
});

test("loading a song redraws the number", () => {
  const t = game();
  const song = t.g.currentSong(); song.time.tempo = 150;
  t.tempo.value = 108; keyboardOn(t);
  t.g.applySong(song);
  shows(t.tip, t.tempo, "song load");
  assert.strictEqual(t.tip.textContent, "150");
});

test("settings arriving from the cloud redraw the number", () => {
  const t = game();
  t.tempo.value = 108; keyboardOn(t);
  t.g.progress.settings = Object.assign({}, t.g.progress.settings, { tempo: 72 });
  t.g.applyProgress();
  shows(t.tip, t.tempo, "cloud settings");
  assert.strictEqual(t.tip.textContent, "72");
});

test("the saved tempo a page boots with is the number the tip first shows", () => {
  const t = game(w => w.localStorage.setItem("mg_progress", JSON.stringify({ settings: { tempo: 96 } })));
  assert.strictEqual(t.tempo.value, "96", "precondition: boot set the slider");
  keyboardOn(t);
  assert.strictEqual(t.tip.textContent, "96");
});

test("a hidden tip stays hidden when code moves the slider", () => {
  const t = game();
  t.g.grooveIdx = 0; t.g.applyGrooveTempo();
  t.g.placeFamous(t.g.FAMOUS.taps, t.g.FAMOUS_TEMPO.taps);
  assert.strictEqual(t.tip.hidden, true);
});

// ---- nothing changes in how the tempo sounds, is saved or is shared ----

test("the wrapped slider keeps its clamping, the loan, the saved setting and the shared song", () => {
  const t = game(); keyboardOn(t);
  t.tempo.value = 30;  assert.strictEqual(t.tempo.value, "40", "still clamps low");
  t.tempo.value = 200; assert.strictEqual(t.tempo.value, "180", "still clamps high");
  t.tempo.value = 108; t.g.journalClear();
  t.g.placeFamous(t.g.FAMOUS.taps, t.g.FAMOUS_TEMPO.taps);
  assert.strictEqual(t.g.playerTempo(), 108, "the loan still remembers the player's own tempo");
  assert.strictEqual(t.g.stepDur(), 750, "and Taps still plays at 40");
  assert.strictEqual(t.g.currentSong().time.tempo, 40, "a shared song carries the slider's tempo");
  t.tempo.value = 120; t.tempo.oninput();
  assert.strictEqual(t.g.tempoOnLoan, null, "a hand-set tempo still ends the loan");
  t.tempo.onchange();
  assert.strictEqual(t.g.progress.settings.tempo, 120, "and is saved as before");
});
