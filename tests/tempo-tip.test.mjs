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
  const tip = tipEl(), win = {}, labelHeard = {};
  const label = { addEventListener(type, fn) { (labelHeard[type] ||= []).push(fn); }, removeEventListener() {} };
  const g = loadGame({ fresh: true, elements: { tempoTip: tip, tempoLabel: label }, setup: w => {
    w.addEventListener = (type, fn) => { (win[type] ||= []).push(fn); };
    w.removeEventListener = (type, fn) => { win[type] = (win[type] || []).filter(f => f !== fn); };
    if (setup) setup(w);
  } });
  g.openLoadGate();   // as DOMContentLoaded does on the page: the gate's window listeners come off
  const tempo = g.__document.getElementById("tempo");
  tempo.getBoundingClientRect = () => ({ left: 100, top: 50, width: 216, height: 20, right: 316, bottom: 70 });
  const fire = (type, ev = {}) => (tempo.__listeners[type] || []).forEach(fn => fn(ev));
  const fireWin = (type, ev = {}) => (win[type] || []).forEach(fn => fn(ev));
  const fireLabel = (type, ev = {}) => (labelHeard[type] || []).forEach(fn => fn(ev));
  return { g, tempo, tip, fire, fireWin, fireLabel };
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

test("the tip sits over the thumb, in the slider's own box, and follows it from 40 to 180", () => {
  const t = game();
  t.tempo.getBoundingClientRect = () => { throw new Error("the tip must not measure: layout places it"); };
  t.fire("pointerdown", MOUSE);
  t.tempo.value = 40;
  assert.strictEqual(t.tip.textContent, "40");
  assert.strictEqual(t.tip.style.left, "calc(8px + 0% - 0px)", "left end: half a thumb in");
  t.tempo.value = 110;
  assert.strictEqual(t.tip.style.left, "calc(8px + 50% - 8px)", "the middle");
  t.tempo.value = 180;
  assert.strictEqual(t.tip.textContent, "180");
  assert.strictEqual(t.tip.style.left, "calc(8px + 100% - 16px)", "right end: half a thumb short of the box's edge");
});

// GPT's PR review, round 1 Medium 4 and round 2 Medium 3: a song load can move the row without moving the tempo.
// The tip is now inside the slider's positioned box, so the browser moves it with the slider; nothing re-measures.
test("the tip rides in a positioned box beside the slider, and the page no longer re-measures it", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /<span id="tempoBox"><input type="range" id="tempo" [^>]*\/><span id="tempoTip" class="notetip" hidden aria-hidden="true"><\/span><\/span>/,
    "the range and the tip are siblings in #tempoBox");
  assert.match(html, /#tempoBox\{ position:relative;/, "the box is the tip's containing block");
  assert.match(html, /#tempoTip\{ position:absolute;/, "anchored to it, not to the viewport");
  const pb = readFileSync(new URL("../js/playback.js", import.meta.url), "utf8");
  const block = pb.slice(pb.indexOf('const tempoTipEl='), pb.indexOf('function tempoTipAfterGate'));
  assert.doesNotMatch(block, /getBoundingClientRect|requestAnimationFrame|"scroll"|"resize"/, "no measuring code is left");

  const t = game(); keyboardOn(t);                           // a metered song that keeps the tempo the slider has
  t.tempo.value = 96;
  const song = t.g.currentSong(); delete song.time.tempo; song.time.meter = "3/4";
  t.g.applySong(song);
  shows(t.tip, t.tempo, "after the load");
  assert.strictEqual(t.tip.textContent, "96");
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

// GPT's PR review, round 2, Medium 1: a second contact neither takes the first one's drag over nor ends it.
test("a second finger or a pen on the slider leaves the first contact's number until that contact ends", () => {
  const touch = id => ({ changedTouches: [{ identifier: id }] });
  const B = { pointerType: "touch", button: 0, pointerId: 8 };
  const PEN = { pointerType: "pen", button: 0, pointerId: 3 };
  const cases = {
    "Pointer Events alone": [t => t.fire("pointerdown", FINGER), t => t.fire("pointerdown", B),
      t => t.fireWin("pointerup", B), t => t.fireWin("pointerup", FINGER)],
    "Touch Events alone": [t => t.fire("touchstart", touch(1)), t => t.fire("touchstart", touch(2)),
      t => t.fire("touchend", touch(2)), t => t.fire("touchend", touch(1))],
    "both": [t => { t.fire("pointerdown", FINGER); t.fire("touchstart", touch(1)); },
      t => { t.fire("pointerdown", B); t.fire("touchstart", touch(2)); },
      t => { t.fireWin("pointerup", B); t.fire("touchend", touch(2)); },
      t => { t.fireWin("pointerup", FINGER); t.fire("touchend", touch(1)); }],
    "mouse, then a pen": [t => t.fire("pointerdown", MOUSE), t => t.fire("pointerdown", PEN),
      t => t.fireWin("pointerup", PEN), t => t.fireWin("pointerup", MOUSE)],
    "a second finger cancelled": [t => t.fire("touchstart", touch(1)), t => t.fire("touchstart", touch(2)),
      t => t.fire("touchcancel", touch(2)), t => t.fire("touchend", touch(1))],
  };
  for (const [name, [aDown, bDown, bUp, aUp]] of Object.entries(cases)) {
    const t = game();
    aDown(t); bDown(t); bUp(t);
    t.tempo.value = 77; t.tip.textContent = "stale"; t.tempo.oninput();
    shows(t.tip, t.tempo, name + ": the first contact is still dragging");
    assert.strictEqual(t.tip.textContent, "77", name);
    aUp(t);
    assert.strictEqual(t.tip.hidden, true, name + ": hidden once the first contact ends");
  }
});

// GPT's PR review, round 2, missing test 2: a release the page never hears.
test("a hidden page or a lost capture off the slider ends a drag, and a pending hover with it", async () => {
  const t = game();
  t.fire("pointerenter", MOUSE); t.fire("pointerdown", MOUSE);
  t.fireWin("visibilitychange");                             // the harness's document.hidden is truthy
  assert.strictEqual(t.tip.hidden, true, "page hidden mid-drag, release unheard");
  await wait(t.g.TIP_PAUSE_MS + PAUSE_SLACK);
  assert.strictEqual(t.tip.hidden, true, "and the hover it had pending never shows");

  const u = game();
  u.fire("pointerenter", MOUSE); u.fire("pointerdown", MOUSE);
  u.fire("pointerleave", MOUSE); u.fire("lostpointercapture", MOUSE);
  await wait(u.g.TIP_PAUSE_MS + PAUSE_SLACK);
  assert.strictEqual(u.tip.hidden, true, "capture lost off the slider: hidden through the hover deadline");
});

// GPT's PR review, round 2, Medium 2: a focus a tap causes is not the keyboard's, even with focus rings always shown.
test("a focus that comes from a touch never shows the keyboard's number; a key press makes the next one count", () => {
  const t = game();
  t.tempo.matches = sel => sel === ":focus-visible";         // a browser that matches :focus-visible on every focus
  t.fire("touchstart"); t.fire("focus"); t.fire("touchend");
  assert.strictEqual(t.tip.hidden, true, "focus during the gesture");
  t.fire("blur");
  t.fire("pointerdown", FINGER); t.fireWin("pointerup", FINGER); t.fire("focus");
  assert.strictEqual(t.tip.hidden, true, "a delayed focus after the lift");
  t.fireWin("keydown", { key: "ArrowRight" }); t.fire("keydown", { key: "ArrowRight" });
  shows(t.tip, t.tempo, "keyboard navigation shows it again");
  t.fire("blur");
  t.fireWin("keydown", { key: "Tab" }); t.fire("focus");
  shows(t.tip, t.tempo, "after a key press, a Tab onto the slider counts");
});

// GPT's PR review, round 1 Medium 6 and round 2 Medium 4: a Tab during loading reaches no handler (the gate
// swallows "focus"); when the gate opens, a slider the keyboard holds shows its number without another key.
test("when the load gate opens, a slider the keyboard already holds shows its number; a shut gate shows nothing", () => {
  const t = game(w => w.localStorage.setItem("mg_progress", JSON.stringify({ settings: { tempo: 96 } })));
  t.tempo.matches = sel => sel === ":focus-visible";
  t.g.loadGateOpen = false;                                  // a script failed: the gate stays shut
  t.g.tempoTipAfterGate(t.tempo);
  assert.strictEqual(t.tip.hidden, true, "shut gate: hidden");
  t.g.loadGateOpen = true;
  t.g.tempoTipAfterGate({});
  assert.strictEqual(t.tip.hidden, true, "focus elsewhere: hidden");
  t.g.tempoTipAfterGate(t.tempo);
  shows(t.tip, t.tempo, "open gate, slider focused");
  assert.strictEqual(t.tip.textContent, "96", "the saved tempo, with no key pressed");
  const pb = readFileSync(new URL("../js/playback.js", import.meta.url), "utf8");
  assert.match(pb, /document\.addEventListener\("DOMContentLoaded",\(\)=>tempoTipAfterGate\(\)\);/, "run when the gate opens");
  const gate = readFileSync(new URL("../js/load-gate.js", import.meta.url), "utf8");
  assert.match(gate, /document\.addEventListener\("DOMContentLoaded", \(\)=>\{ if\(gameScriptsChecked && !gameScriptFailed\) openLoadGate\(\); \}\);/,
    "the gate's own listener is added first (load-gate.js is the first script), so it has opened by then");
});

// GPT's PR review, round 3, Medium 1: a pen or mouse starts nothing while a finger holds the slider.
test("a pen pressed or resting on the slider during a finger drag leaves nothing once the finger lifts", async () => {
  const PEN = { pointerType: "pen", button: 0, pointerId: 3 };
  const lifts = { "Pointer Events": [t => t.fire("pointerdown", FINGER), t => t.fireWin("pointerup", FINGER)],
    "Touch Events": [t => t.fire("touchstart"), t => t.fire("touchend")] };
  for (const [name, [down, up]] of Object.entries(lifts)) {
    const t = game();
    down(t);
    t.fire("pointerenter", PEN); t.fire("pointerdown", PEN);
    up(t);
    assert.strictEqual(t.tip.hidden, true, name + ": the finger lifted first");
    await wait(t.g.TIP_PAUSE_MS + PAUSE_SLACK);
    assert.strictEqual(t.tip.hidden, true, name + ": and the pen's hover never arms");
    t.fireWin("pointerup", PEN);
    assert.strictEqual(t.tip.hidden, true, name + ": the pen's own release changes nothing");
  }
});

// GPT's PR review, round 3, Medium 2: a mouse press takes over from the keyboard's number, as a finger does.
test("a mouse drag on a keyboard-focused slider, released off it, leaves nothing; the next arrow brings it back", () => {
  const t = game(); keyboardOn(t);
  t.fire("pointerdown", MOUSE);
  t.tempo.value = 150; t.tempo.oninput();
  shows(t.tip, t.tempo, "dragging");
  t.fire("pointerleave", MOUSE); t.fireWin("pointerup", MOUSE);
  assert.strictEqual(t.tip.hidden, true, "released off the slider, focus still on it");
  t.fire("keydown", { key: "ArrowRight" });
  shows(t.tip, t.tempo, "the next arrow");
  t.fire("keydown", { key: "ArrowLeft" }); t.fire("pointerdown", { pointerType: "mouse", button: 2, pointerId: 1 });
  shows(t.tip, t.tempo, "a right-button press is no drag and takes nothing over");
});

// GPT's PR review, round 3, Medium 3 (its label part): a press on the word "Tempo" focuses the slider, and that
// focus is the press's. Its load-time part is declined (reviews file, round 3).
test("a tap or click on the word Tempo never shows the keyboard's number; a key press makes the next focus count", () => {
  for (const press of ["pointerdown", "touchstart"]) {
    const t = game();
    t.tempo.matches = sel => sel === ":focus-visible";       // focus rings always shown
    t.fireLabel(press); t.fire("focus");
    assert.strictEqual(t.tip.hidden, true, press + " on the label, then the slider's focus");
    t.fireWin("keydown", { key: "ArrowUp" }); t.fire("keydown", { key: "ArrowUp" });
    shows(t.tip, t.tempo, press + ": a keyboard step shows the new value");
  }
});

// TUN-150 (GPT's PR review of TUN-148, round 4, Medium 1): a slider that keeps its focus through the label's
// activation sends no focus or blur, so the press itself must hide the keyboard's number.
test("a click or tap on the word Tempo hides the keyboard's number, with no new focus; the next arrow brings it back", () => {
  for (const [press, ev] of [["pointerdown", MOUSE], ["pointerdown", FINGER], ["touchstart", {}]]) {
    const why = press + " (" + (ev.pointerType || "Touch Events") + ")";
    const t = game();
    keyboardOn(t);                                           // Tab: the number is up
    t.fireLabel(press, ev);                                  // the slider keeps focus: no focus, no blur follows
    assert.strictEqual(t.tip.hidden, true, why + " on the label hides the keyboard's number");
    t.fireWin("keydown", { key: "ArrowRight" }); t.tempo.value = 109; t.fire("keydown", { key: "ArrowRight" });
    shows(t.tip, t.tempo, why + ": the next arrow brings it back, reading the new value");
    assert.strictEqual(t.tip.textContent, "109");
  }
  const r = game();
  keyboardOn(r);
  r.fireLabel("pointerdown", { pointerType: "mouse", button: 2, pointerId: 1 });
  shows(r.tip, r.tempo, "a right-button press activates nothing, so the keyboard's number stays");
});

test("a press on the label leaves a mouse's own hover or drag number alone", async () => {
  const t = game();
  t.fire("pointerdown", MOUSE);                              // a drag shows it at once
  t.fireLabel("pointerdown", { pointerType: "touch", button: 0, pointerId: 9 });
  shows(t.tip, t.tempo, "a finger on the word during a mouse drag does not end the drag's number");
  // GPT's PR review of TUN-150, round 1, missing test: a hybrid device, the mouse resting on the slider.
  const h = game();
  h.fire("pointerenter", MOUSE);
  await wait(h.g.TIP_PAUSE_MS + PAUSE_SLACK);
  shows(h.tip, h.tempo, "precondition: the resting mouse's number");
  h.fireLabel("pointerdown", { pointerType: "touch", button: 0, pointerId: 9 }); h.fireLabel("touchstart", {});
  shows(h.tip, h.tempo, "a finger tapping the word leaves the resting mouse's number");
  await wait(h.g.TIP_PAUSE_MS + PAUSE_SLACK);
  shows(h.tip, h.tempo, "and it is still up once a pause has passed");
  h.fire("pointerleave", MOUSE);
  assert.strictEqual(h.tip.hidden, true, "until the mouse leaves");
});

// GPT's PR review, round 3, missing test 4: hide and restore the page mid-drag; capture lost with hover pending.
test("a page hidden and shown again mid-drag stays clear; a capture lost with a hover pending follows the pointer", async () => {
  let hidden = false;
  const t = game(w => { const doc = w.document;
    w.document = new Proxy(doc, { get: (_, p) => p === "hidden" ? hidden : doc[p] }); });
  t.fire("pointerenter", MOUSE); t.fire("pointerdown", MOUSE);
  hidden = true;  t.fireWin("visibilitychange");
  hidden = false; t.fireWin("visibilitychange");
  assert.strictEqual(t.tip.hidden, true, "hidden, then shown: the drag is over");
  await wait(t.g.TIP_PAUSE_MS + PAUSE_SLACK);
  assert.strictEqual(t.tip.hidden, true, "and the hover it had pending never fired");

  const u = game();   // the boundary event comes after the capture is released (Pointer Events § implicit release)
  u.fire("pointerenter", MOUSE); u.fire("pointerdown", MOUSE); u.fire("lostpointercapture", MOUSE);
  u.fire("pointerleave", MOUSE);
  await wait(u.g.TIP_PAUSE_MS + PAUSE_SLACK);
  assert.strictEqual(u.tip.hidden, true, "off the slider: nothing through the hover deadline");
  const v = game();
  v.fire("pointerenter", MOUSE); v.fire("pointerdown", MOUSE); v.fire("lostpointercapture", MOUSE);
  await wait(v.g.TIP_PAUSE_MS + PAUSE_SLACK);
  shows(v.tip, v.tempo, "no leave: the pointer is still resting on the slider, so its hover shows");
});

// TUN-153, GPT's PR review round 1, missing test: only a HIDDEN page drops the number. AO's browser hides the
// page after its commands (reviews/TUN-153-*.md), which is why the number seemed missing there; a page made
// visible must leave a showing number alone, or every tab switch back would clear it.
test("a page made visible leaves the number up; a hidden one drops it until the next arrow, and cancels a pending hover", async () => {
  let hidden = false;
  const t = game(w => { const doc = w.document;
    w.document = new Proxy(doc, { get: (_, p) => p === "hidden" ? hidden : doc[p] }); });
  keyboardOn(t);
  t.fire("keydown", { key: "ArrowRight" });
  shows(t.tip, t.tempo, "the keyboard's number");
  t.fireWin("visibilitychange");
  shows(t.tip, t.tempo, "a visibilitychange to visible leaves it");
  hidden = true;  t.fireWin("visibilitychange");
  assert.strictEqual(t.tip.hidden, true, "a hidden page drops it");
  hidden = false; t.fireWin("visibilitychange");
  assert.strictEqual(t.tip.hidden, true, "and it stays down when the page shows again");
  t.fire("keydown", { key: "ArrowRight" });
  shows(t.tip, t.tempo, "the next arrow brings it back");

  const h = game(w => { const doc = w.document;
    w.document = new Proxy(doc, { get: (_, p) => p === "hidden" ? hidden : doc[p] }); });
  h.fire("pointerenter", MOUSE);
  hidden = true;  h.fireWin("visibilitychange");
  hidden = false; h.fireWin("visibilitychange");
  await wait(h.g.TIP_PAUSE_MS + PAUSE_SLACK);
  assert.strictEqual(h.tip.hidden, true, "a page hidden during the pause: the hover number never appears");
});

// GPT's PR review, round 3, Low 4: the tip is not dimmed by the row it sits in.
test("the tip paints at the note tip's strength: the row's dimming is on each control, not on the row or Tempo's box", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /\.settings\{ margin-top:-2px; isolation:isolate; \}/, "the row itself is not dimmed");
  assert.match(html, /label\.ctl, #tempoCtl\{ display:flex; align-items:center; gap:6px; font-size:\.85rem; \}/, "nor the Tempo control");
  assert.match(html, /\.settings > label\.ctl, #tempoCtl > label, #tempoBox > input\{ opacity:\.874; \}/,
    "the other controls and Tempo's word and slider keep their old .95 × .92");
  assert.doesNotMatch(html, /#tempoTip\{[^}]*opacity/, "the tip itself is never dimmed");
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

test("the slider announces its own number: named \"Tempo\" by its label, the tip aria-hidden and outside it", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const ctl = html.match(/<div class="ctl" id="tempoCtl">[^\n]*<\/div>/)[0];
  assert.match(ctl, /<label for="tempo" id="tempoLabel">Tempo<\/label>/, "the accessible name is the label's one word");
  assert.strictEqual((html.match(/<label[^>]*>[^<]*<input type="range" id="tempo"/g) || []).length, 0,
    "no label wraps the range: one holding the tip would add its number to the name");
  assert.strictEqual((html.match(/for="tempo"/g) || []).length, 1, "exactly one label names it");
  assert.match(ctl, /<span id="tempoTip" class="notetip" hidden aria-hidden="true"><\/span>/);
  assert.match(ctl, /<input type="range" id="tempo"/, "a native range: a screen reader reads its value");
  assert.doesNotMatch(html, /aria-valuetext/, "no second copy of the number for a screen reader either");
  assert.match(html, /label\.ctl, #tempoCtl\{ display:flex; align-items:center; gap:6px;/,
    "the control keeps the other settings' layout, so the row is as wide as before");
});

// GPT's PR review, round 1, Medium 5: the tip must not paint over a card or an overlay.
test("the tip paints under every toast, card and overlay", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const z = sel => {
    const m = html.match(new RegExp("(?:^|[\\s}])" + sel.replace(/[.#]/g, "\\$&") + "\\{[^}]*z-index:(\\d+)", "m"));
    assert.ok(m, sel + " has a z-index"); return +m[1];
  };
  const tip = z("#tempoTip");
  for (const sel of [".confetti", ".toast", ".overlay", "#cardoverlay"]) assert.ok(tip < z(sel), "under " + sel);
});

// TUN-150 (GPT's PR review of TUN-148, round 4, Low 2): with the row's opacity gone (round 3), nothing held the
// tip's z-index:50 inside the row, so it painted over the open ☰ menu (40) and the phones' pinned band (30).
test("the settings row isolates the tip, so the open menu and the pinned band paint over it", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const rule = sel => {
    const m = html.match(new RegExp("(?:^|[\\s}])" + sel.replace(/[.#]/g, "\\$&") + "\\{([^}]*)\\}", "m"));
    assert.ok(m, sel + " has a rule"); return m[1];
  };
  const row = rule(".settings");
  assert.match(row, /isolation:isolate/, "the row is a stacking context of its own");
  assert.doesNotMatch(row, /opacity|z-index|position/, "at layer 0, undimmed: no opacity, z-index or position");
  // An isolated, unpositioned row paints as z-index 0 among its siblings, under any positive z-index.
  for (const sel of ["#topband", "#sidetools", "#sidetoggle"]) {
    const z = +(rule(sel).match(/z-index:(\d+)/) || [])[1];
    assert.ok(z > 0, sel + " has a positive z-index, so it paints over the row");
  }
  // …and the row is their sibling, not their child: the band closes before the row opens, and the menu is apart.
  const body = html.slice(html.indexOf("<body"));
  const band = body.indexOf('<div id="topband">'), row0 = body.indexOf('<div class="controls settings">');
  assert.ok(band > 0 && row0 > band, "the band comes first");
  const between = body.slice(band + 1, row0);
  assert.strictEqual((between.match(/<div\b/g) || []).length, (between.match(/<\/div>/g) || []).length - 1,
    "every <div> opened inside the band, and the band itself, is closed before the settings row opens");
  const menu = body.indexOf('<div id="sidetools"');
  assert.ok(menu >= 0 && menu < band, "the menu sits outside the band and the row");
  // The tip is held only while Tempo is inside the isolated row (GPT's PR review of TUN-150, round 1, Low 2).
  let depth = 0, end = -1;
  for (const m of body.slice(row0).matchAll(/<div\b|<\/div>/g)) {
    depth += m[0] === "</div>" ? -1 : 1;
    if (depth === 0) { end = row0 + m.index; break; }
  }
  const ctl = body.indexOf('<div class="ctl" id="tempoCtl">'), tipAt = body.indexOf('<span id="tempoTip"');
  assert.ok(end > row0, "the settings row closes");
  assert.ok(ctl > row0 && ctl < end, "the Tempo control is inside the settings row");
  assert.ok(tipAt > ctl && tipAt < end, "and so is its number");
  assert.doesNotMatch(rule("#tempoTip"), /opacity/, "the tip stays at full strength");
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
  t.tempo.value = 108; t.tempo.oninput(); t.g.journalClear();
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

test("the wrapped slider keeps its clamping, the player's own tempo, the saved setting and the shared song", () => {
  const t = game(); keyboardOn(t);
  t.tempo.value = 30;  assert.strictEqual(t.tempo.value, "40", "still clamps low");
  t.tempo.value = 200; assert.strictEqual(t.tempo.value, "180", "still clamps high");
  t.tempo.value = 108; t.tempo.oninput(); t.g.journalClear();
  t.g.placeFamous(t.g.FAMOUS.taps, t.g.FAMOUS_TEMPO.taps);
  assert.strictEqual(t.g.playerTempo(), 108, "the player's own tempo is kept apart");
  assert.strictEqual(t.g.stepDur(), 750, "and Taps still plays at 40");
  assert.strictEqual(t.g.currentSong().time.tempo, 40, "a shared song carries the slider's tempo");
  t.tempo.value = 120; t.tempo.oninput();
  assert.strictEqual(t.g.playerTempo(), 120, "a hand-set tempo is the player's");
  t.tempo.onchange();
  assert.strictEqual(t.g.progress.settings.tempo, 120, "and is saved as before");
});
