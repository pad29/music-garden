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
const MOUSE = { pointerType: "mouse", button: 0, pointerId: 1 };
const FINGER = { pointerType: "touch", button: 0, pointerId: 7 };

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
  // GPT's PR review, round 1, Low 7: a controlled timer, so a wrong delay cannot pass.
  const timers = [];
  const t = game(w => { const real = w.setTimeout;
    w.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return real(() => {}, 0); }; });
  assert.strictEqual(t.g.TIP_PAUSE_MS, 450);
  const before = timers.length;
  t.fire("pointerenter", MOUSE);
  const mine = timers.slice(before);
  assert.deepEqual(mine.map(x => x.ms), [450], "the hover schedules one timer, of the note tip's pause");
  assert.strictEqual(t.tip.hidden, true, "nothing until it fires");
  mine[0].fn();
  shows(t.tip, t.tempo, "when it fires");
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
  t.fire("pointerdown", MOUSE);
  shows(t.tip, t.tempo, "pressed");
  // A drag moves the slider natively — no JS setter runs — so it is "input" that must redraw.
  t.tip.textContent = "stale";
  t.tempo.oninput();
  shows(t.tip, t.tempo, "after an input event");
  t.fire("pointerleave", MOUSE);
  shows(t.tip, t.tempo, "dragged off the slider, button still down");
  t.fireWin("pointerup", MOUSE);
  assert.strictEqual(t.tip.hidden, true, "released off the slider: hidden");
});

test("a released drag still under the pointer keeps the hover tip; a cancelled one ends the drag", async () => {
  const t = game();
  t.fire("pointerenter", MOUSE);
  await wait(t.g.TIP_PAUSE_MS + PAUSE_SLACK);
  t.fire("pointerdown", MOUSE);
  t.fireWin("pointerup", MOUSE);
  shows(t.tip, t.tempo, "released while hovering");
  t.fire("pointerleave", MOUSE);
  t.fire("pointerdown", MOUSE);
  t.fireWin("pointercancel", MOUSE);
  assert.strictEqual(t.tip.hidden, true, "a cancelled drag hides it");
});

// GPT's PR review, round 1, Medium 2: a drag belongs to the pointer that began it.
test("a drag ends only with its own pointer, a lost capture, or the window losing focus", async () => {
  const t = game();
  t.fire("pointerdown", MOUSE);
  t.fireWin("pointerup", { pointerType: "mouse", pointerId: 2 });
  t.tempo.value = 120; t.tempo.oninput();
  shows(t.tip, t.tempo, "another pointer's release does not end the drag");
  t.fire("lostpointercapture", { pointerId: 2 });
  shows(t.tip, t.tempo, "nor another pointer's lost capture");
  t.fire("lostpointercapture", MOUSE);
  assert.strictEqual(t.tip.hidden, true, "its own lost capture does");

  t.fire("pointerdown", MOUSE);
  t.fire("pointerenter", MOUSE);                            // and a hover timer is pending
  t.fireWin("blur");
  assert.strictEqual(t.tip.hidden, true, "the window losing focus ends it, release unheard");
  await wait(t.g.TIP_PAUSE_MS + PAUSE_SLACK);
  assert.strictEqual(t.tip.hidden, true, "and cancelled the pending hover");

  t.fire("pointerleave", MOUSE);
  t.fire("pointerdown", { pointerType: "mouse", button: 2, pointerId: 1 });
  assert.strictEqual(t.tip.hidden, true, "a right-button press is no drag");
});

// GPT's PR review, round 1, Medium 4: a song load moves the row after it sets the tempo.
test("the tip measures the slider again after the row has moved in the same task", async () => {
  const t = game(); keyboardOn(t);
  t.tempo.value = 40;
  assert.strictEqual(t.tip.style.left, "108px");
  t.tempo.getBoundingClientRect = () => ({ left: 160, top: 80, width: 216, height: 20, right: 376, bottom: 100 });   // Pick-up appeared
  await wait(20);                                           // the harness's animation frame
  assert.strictEqual(t.tip.style.left, "168px", "follows the slider to where the row put it");
  assert.strictEqual(t.tip.style.top, "74px");
});

test("the tip sits over the thumb and follows it from 40 to 180", () => {
  const t = game();
  t.fire("pointerdown", MOUSE);
  t.tempo.value = 40;
  assert.strictEqual(t.tip.textContent, "40");
  assert.strictEqual(t.tip.style.left, "108px", "left end: the rect's left plus half a thumb");
  assert.strictEqual(t.tip.style.top, "44px", "just above the slider, as the note tip sits above its cell");
  t.tempo.value = 180;
  assert.strictEqual(t.tip.textContent, "180");
  assert.strictEqual(t.tip.style.left, "308px", "right end: the rect's right less half a thumb");
});

test("touch through Touch Events: a finger shows the number, it follows the drag, and lifting or cancelling hides it", async () => {
  const t = game();
  t.fire("pointerenter", { pointerType: "touch" });          // a tap's own pointer events…
  await wait(t.g.TIP_PAUSE_MS + PAUSE_SLACK);
  assert.strictEqual(t.tip.hidden, true, "…never start a hover");
  t.fire("touchstart");
  shows(t.tip, t.tempo, "finger down");
  t.tempo.value = 150; t.tempo.oninput();
  shows(t.tip, t.tempo, "finger dragging");
  assert.strictEqual(t.tip.textContent, "150");
  t.fire("touchend");
  assert.strictEqual(t.tip.hidden, true, "finger lifted");
  t.fire("touchstart"); t.fire("touchcancel");
  assert.strictEqual(t.tip.hidden, true, "a cancelled touch hides it too");
});

// GPT's PR review, round 1, Medium 3: a browser may send touch Pointer Events without Touch Events.
test("touch through Pointer Events alone: shown on the press, follows input, hidden on that finger's release or cancel", () => {
  const t = game();
  t.fire("pointerdown", FINGER);
  shows(t.tip, t.tempo, "finger down");
  t.tempo.value = 64; t.tip.textContent = "stale"; t.tempo.oninput();
  assert.strictEqual(t.tip.textContent, "64", "follows the native drag");
  t.fireWin("pointerup", MOUSE);
  shows(t.tip, t.tempo, "another pointer's release leaves it");
  t.fireWin("pointerup", FINGER);
  assert.strictEqual(t.tip.hidden, true, "lifted");
  t.fire("pointerdown", FINGER); t.fireWin("pointercancel", FINGER);
  assert.strictEqual(t.tip.hidden, true, "cancelled");
  t.fire("pointerdown", FINGER); t.fire("touchstart"); t.fireWin("pointerup", FINGER);
  shows(t.tip, t.tempo, "both APIs: up in one, still down in the other");
  t.fire("touchend");
  assert.strictEqual(t.tip.hidden, true, "up in both: hidden");
});

// GPT's PR review, round 1, High 1: a finger must not leave the keyboard's or a hover's number behind.
test("a finger on a keyboard-focused slider leaves nothing on screen after it lifts; the next arrow brings it back", async () => {
  const fingers = [                                          // Touch Events, Pointer Events, or both, as browsers send them
    [t => t.fire("touchstart"), t => t.fire("touchend")],
    [t => t.fire("pointerdown", FINGER), t => t.fireWin("pointerup", FINGER)],
    [t => { t.fire("pointerdown", FINGER); t.fire("touchstart"); }, t => { t.fireWin("pointerup", FINGER); t.fire("touchend"); }],
  ];
  for (const [down, up] of fingers) {
    {
      const t = game();
      t.fire("keydown", { key: "ArrowRight" });
      shows(t.tip, t.tempo, "precondition: the arrow key's number");
      down(t);
      t.tempo.value = 90; t.tempo.oninput();
      assert.strictEqual(t.tip.textContent, "90", "follows the finger");
      up(t);
      assert.strictEqual(t.tip.hidden, true, "lifted: hidden, though focus never moved");
      await wait(t.g.TIP_PAUSE_MS + PAUSE_SLACK);
      assert.strictEqual(t.tip.hidden, true, "and still hidden after the hover pause");
      t.fire("keydown", { key: "ArrowLeft" });
      shows(t.tip, t.tempo, "the next arrow shows it again");
    }
  }
  const t = game();                                          // a hybrid device: a mouse hover pending at the touch
  t.fire("pointerenter", MOUSE);
  t.fire("touchstart"); t.fire("touchend");
  await wait(t.g.TIP_PAUSE_MS + PAUSE_SLACK);
  assert.strictEqual(t.tip.hidden, true, "the touch cancelled the pending hover");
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

// GPT's PR review, round 1, Medium 5: the tip must not paint over a card or an overlay.
test("the tip paints over the toolbar band but under every toast, card and overlay", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const z = sel => {
    const m = html.match(new RegExp("(?:^|[\\s}])" + sel.replace(/[.#]/g, "\\$&") + "\\{[^}]*z-index:(\\d+)", "m"));
    assert.ok(m, sel + " has a z-index"); return +m[1];
  };
  const tip = z("#tempoTip");
  assert.ok(tip > z("#topband") && tip > z("#sidetools"), "above the band it sits in");
  for (const sel of [".confetti", ".toast", ".overlay", "#cardoverlay"]) assert.ok(tip < z(sel), "under " + sel);
});

// GPT's PR review, round 1, Medium 6: a focus or a press during loading must not reach the tip's handlers.
test("every event the tip listens for on the slider is held back by the load gate", () => {
  const { g, tempo } = game();
  const gated = new Set(g.LOAD_GATE_EVENTS);
  for (const type of Object.keys(tempo.__listeners)) {
    if (type === "blur") continue;                          // not input (load-gate.test.mjs's NOT_INPUT), and it only ever hides the tip
    assert.ok(gated.has(type), type + " is gated");
  }
  assert.ok(gated.has("focus"), "focus among them: Tab still moves focus during loading, but no handler hears it");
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
