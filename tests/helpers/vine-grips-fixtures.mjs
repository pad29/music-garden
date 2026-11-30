// The fake DOM and boot for the vine-grip tests (tests/vine-grips-scoop.test.mjs, TUN-16; tests/vine-grips-stamp.test.mjs,
// TUN-137). The harness's stubs swallow writes, so the game loads with a RECORDING #vines layer, a real body classList
// and a createElement that keeps className / dataset / style; #trayBtn, #growBtn, #trimBtn and #craft keep their
// onclick so a test can press them. Everything that runs on top of this is the game's own code.

import { loadGame } from "../harness.mjs";

// A no-op that survives any use the game makes of an element it was given (like the harness's stub).
export function noop() {
  return new Proxy(function () {}, {
    get(t, prop) {
      if (prop === "length") return 0;
      if (prop === Symbol.iterator) return function* () {};
      if (prop === Symbol.toPrimitive) return () => 0;
      if (prop === "then") return undefined;
      if (prop === "value" || prop === "textContent" || prop === "innerHTML" || prop === "id") return "";
      return noop();
    },
    set: () => true,
    apply: () => noop(),
    construct: () => noop(),
  });
}

export function listenerBag() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      const list = listeners.get(type) || [];
      if (!list.includes(fn)) list.push(fn);
      listeners.set(type, list);
    },
    removeEventListener(type, fn) {
      listeners.set(type, (listeners.get(type) || []).filter((f) => f !== fn));
    },
    emit(type, event = {}) {
      for (const fn of [...(listeners.get(type) || [])]) fn(event);
    },
  };
}

// A classList over a token set — pass the set a div's className also reads and writes, so the two agree.
export function classList(s = new Set()) {
  return {
    add: (...c) => c.forEach((x) => s.add(x)),
    remove: (...c) => c.forEach((x) => s.delete(x)),
    toggle(c, force) { const on = force === undefined ? !s.has(c) : !!force; if (on) s.add(c); else s.delete(c); return on; },
    contains: (c) => s.has(c),
  };
}

// A div that keeps what renderVines and the pull write (className, dataset, style), answers closest() for
// the pointerdown hit test, and no-ops the rest — createElement also builds the grid's cells.
// It also keeps a real classList (playback lights a sounding stem with .ringing) and pointer capture the way a browser
// does: set by setPointerCapture, dropped by releasePointerCapture — and lost when the element leaves the DOM.
// className and classList share ONE token set, as in a browser: assigning className = "stem" drops .ringing.
export function makeDiv() {
  const caps = new Set(), tokens = new Set();
  const o = {
    get className() { return [...tokens].join(" "); },
    set className(v) { tokens.clear(); String(v).split(" ").filter(Boolean).forEach((c) => tokens.add(c)); },
    dataset: {}, style: {}, parentNode: null, classList: classList(tokens),
    setPointerCapture: (id) => { caps.add(id); },
    releasePointerCapture: (id) => { caps.delete(id); },
    hasPointerCapture: (id) => o.parentNode !== null && caps.has(id),
  };
  const el = new Proxy(o, {
    get: (t, p) => (p in t ? t[p] : p === "closest" ? (sel) => (sel === ".grip" && t.className.split(" ").includes("grip") ? el : null) : noop()),
    set: (t, p, v) => { t[p] = v; return true; },
  });
  return el;
}

// The #vines layer: innerHTML="" empties it, appendChild records, querySelector finds a stem by id.
export function makeVines() {
  let kids = [];
  const v = {
    ...listenerBag(),
    get children() { return kids; },
    set innerHTML(x) { if (x === "") { kids.forEach((k) => { k.parentNode = null; }); kids = []; } },
    get innerHTML() { return ""; },
    appendChild(k) { k.parentNode = v; kids.push(k); return k; },
    querySelector(sel) {
      const m = sel.match(/^\.stem\[data-id="(\d+)"\]$/);
      return m ? kids.find((k) => k.className.split(" ").includes("stem") && String(k.dataset.id) === m[1]) || null : null;
    },
  };
  return v;
}

// An element that keeps every write (onclick, textContent) and no-ops the rest.
export function keep(own = {}) {
  return new Proxy(own, { get: (o, p) => (p in o ? o[p] : noop()), set: (o, p, v) => { o[p] = v; return true; } });
}

// Records each OUTERMOST tx label — the journal's own rule (setCell nests its own), as pair-integration does.
export function txLog(g) {
  const labels = [], realTx = g.tx;
  let depth = 0;
  g.tx = (label, fn) => {
    if (depth === 0) labels.push(label);
    depth++;
    try { return realTx(label, fn); } finally { depth--; }
  };
  return labels;
}

// The game's own setTimeout, switchable: trapTimers() records every timer the game sets until the returned stop()
// is called, which hands them back so a test can fire them (the vm context keeps its own setTimeout, out of mock's reach).
let timerTrap = null;
export function trapTimers() { timerTrap = []; return () => { const t = timerTrap; timerTrap = null; return t; }; }

// `extra` adds elements of the test's own (a remembering #instr, say); every other element is as below.
// `setup(window)`, if given, runs after the fixture's own (a `?dev` location, say — TUN-151).
export function boot(extra = {}, { setup = null } = {}) {
  const vines = makeVines();
  const bag = makeVines();             // the same recording container serves the Toolbox
  const doc = listenerBag();          // the one keydown ladder (js/playback.js) registers on document
  const growBtn = keep(), trimBtn = keep();
  const body = new Proxy({ classList: classList(), style: {} }, { get: (o, p) => (p in o ? o[p] : noop()), set: () => true });
  const g = loadGame({
    fresh: true,
    elements: {
      vines,
      trayBtn: keep(),            // the stubs would swallow these onclicks, and the tests press them
      craft: keep(),              // 🔨 Fuse (playback.js's craftBtn)
      bag,                        // the 🎒 Toolbox: renderBag() appends its chips here, so a test can press a real one
      growBtn, trimBtn,
      // A real, unzoomed 1000×600 field at the viewport's origin, so the pull's field coordinates are plain arithmetic.
      grid: new Proxy({ offsetWidth: 1000, getBoundingClientRect: () => ({ left: 0, top: 0, right: 1000, bottom: 600, width: 1000, height: 600 }) },
        { get: (o, p) => (p in o ? o[p] : noop()), set: () => true }),
      ...extra,
    },
    setup: (w) => {
      w.setTimeout = (fn, ms) => (timerTrap ? (timerTrap.push({ fn, ms }), timerTrap.length) : setTimeout(fn, ms));
      Object.defineProperty(w.document, "body", { value: body });
      Object.defineProperty(w.document, "createElement", { value: () => makeDiv() });
      Object.defineProperty(w.document, "addEventListener", { value: doc.addEventListener });
      Object.defineProperty(w.document, "removeEventListener", { value: doc.removeEventListener });
      if (setup) setup(w);
    },
  });
  g.openStudio();
  return { g, vines, bag, body, doc, growBtn, trimBtn };
}

export const esc = (doc) => doc.emit("keydown", { key: "Escape", target: { tagName: "DIV" }, preventDefault() {} });
export const noteById = (g, id) => g.melTrack().notes.find((q) => q.id === id);   // undo swaps the doc's note objects
export const gripPtr = (grip, x, pointerId = 1) => ({ target: grip, pointerId, clientX: x, clientY: 20, preventDefault() {}, stopPropagation() {} });

export const grips = (vines) => vines.children.filter((k) => k.className === "grip");
export const stems = (vines) => vines.children.filter((k) => k.className.split(" ").includes("stem"));

// Two seeds on the bottom row, the first one a 3-step vine; drawn the way the game draws after an edit.
export function seedVine(g) {
  g.modelSetCell(g.ROWS - 1, 0, true);
  g.modelSetCell(g.ROWS - 2, 5, true);
  const n = g.melTrack().notes.find((q) => g.noteCol(q) === 0);
  n.durationTicks = 3 * g.TICKS_PER_COL;
  g.reproject();
  g.renderVines();
  return n;
}
