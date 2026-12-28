// TUN-166: the Tempo slider is what plays now; the player's own tempo (ownTempo, js/playback.js) is what they chose.
// Only the slider moved by hand, a groove picked, Jam pressed, boot and a loaded cloud garden's tempo may set it. A
// Jukebox tune, a famous reveal, any loaded song, undo, redo, a quest's draft and an arc reveal's band move only the
// slider, so no later settings save can store their tempo as the player's (the owner, D40, Q1: B). A borrowed tempo
// leaves the slider when the player enters a level or opens the Studio with no song (Q2: B). Saving is always the real
// read-aloud toggle, and "saved" is what localStorage holds. The cloud half is in cloud-sync.test.mjs (TUN-166).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { loadGame } from "./harness.mjs";
import { compare, completed, launch, clone } from "./helpers/quest-e6-fixtures.mjs";

const TAPS = 40, OWN = 108;
const ref = loadGame();   // the cached game: helpers and catalog only
const classes = () => ({ add() {}, remove() {}, toggle() {}, contains: () => false });
const control = () => ({ value: "", style: {}, dataset: {}, options: [], classList: classes(), setAttribute() {},
  addEventListener() {}, appendChild(o) { this.options.push(o); }, removeChild() {}, innerHTML: "" });

/** The player's own acts, through the handlers the page wires. */
function hands(g, els) {
  const acts = {
    drag: v => { g.tempoEl.value = v; g.tempoEl.oninput(); },
    release: () => g.tempoEl.onchange(),
    // A mouse or finger on the slider, as the browser sends it: the press, each number, and the lift (or not).
    press: (pointerType = "mouse") => (g.tempoEl.__listeners.pointerdown || []).forEach(fn => fn({ pointerType, button: 0, pointerId: 1, isPrimary: true })),
    lift: () => els.win.pointerup.forEach(fn => fn({ pointerId: 1 })),
    key: key => (g.tempoEl.__listeners.keydown || []).forEach(fn => fn({ key })),
    tempo(v) { this.drag(v); this.release(); },
    readAloud: () => els.speak.onclick(),
    groove: name => { els.groove.value = String(g.GROOVES.findIndex(x => x.name.includes(name))); els.groove.onchange(); },
    jam: () => els.jam.onclick(),
    seed: (c = 2) => g.modelSetCell(g.ROWS - 1, c, !g.grid[g.ROWS - 1][c]),
  };
  return acts;
}
const controls = () => ({ speak: control(), groove: control(), jam: control(), nextBtn: control(), congratsStudio: control(), finStudio: control() });
/**
 * A booted game. `store`: the saved profile it boots with. `hash`/`fetch`: a shared link. `dev`: with ?dev.
 * `restored`: the number a browser put back in the slider before the scripts ran. `extra`: more elements.
 */
function game(t, { store = null, hash = "", fetch = null, own = OWN, dev = false, restored = null, extra = {}, setup = null } = {}) {
  const els = { ...controls(), ...extra }, heard = {}; let w;
  Object.defineProperty(els, "win", { value: heard });   // the window's own listeners: a lift can land anywhere
  const g = loadGame({ fresh: true, elements: els, setup: win => { w = win;
    win.addEventListener = (type, fn) => { (heard[type] ||= []).push(fn); };
    win.removeEventListener = (type, fn) => { heard[type] = (heard[type] || []).filter(h => h !== fn); };
    if (restored !== null) win.document.getElementById("tempo").value = restored;
    if (dev) { win.location = { ...win.location, search: "?dev", pathname: "/index.html" }; win.history = { state: null, replaceState() {} }; }
    if (setup) setup(win);
    if (store) win.localStorage.setItem("mg_progress", JSON.stringify(store));
    if (hash) { win.location = { ...win.location, hash, pathname: "/index.html" }; win.history = { state: null, replaceState() {} }; }
    if (fetch) win.fetch = fetch; } });
  g.openLoadGate();   // as DOMContentLoaded does on the page
  t.after(() => { if (g.playing) g.stop(); g.clearFamousTimers(); clearTimeout(g.autosaveT); });
  const p = hands(g, els), profile = () => JSON.parse(w.localStorage.getItem("mg_progress") || "{}");
  if (own !== null) p.tempo(own);
  return { g, els, p, w, profile, saved: () => profile().settings?.tempo };
}
const plays = (x, bpm, why) => { assert.equal(+x.g.tempoEl.value, bpm, why + ": the slider");
  assert.equal(x.g.stepDur(), 30000 / bpm, why + ": what plays"); };
/** The read-aloud toggle keeps `own`, and a reload comes back at it. */
function keeps(t, x, own, why) {
  assert.equal(x.g.playerTempo(), own, why + ": the player's own");
  x.p.readAloud(); assert.equal(x.saved(), own, why + ": saved");
  assert.equal(+game(t, { store: x.profile(), own: null }).g.tempoEl.value, own, why + ": after a reload"); }
const jukebox = (g, id) => { const start = g.start; g.start = () => {}; g.playSong(g.famousToSong(id)); g.start = start; };
const reveal = g => g.placeFamous(g.FAMOUS.taps, g.FAMOUS_TEMPO.taps);
const songAt = (g, tempo) => { const s = clone(g.currentSong()); s.time.tempo = tempo;
  s.tracks[0].notes = [{ p: 60, c: 0, len: 1 }]; return s; };

test("the ticket's case: 108, Taps from the Jukebox, read-aloud, reload: 108", t => {
  const x = game(t); jukebox(x.g, "taps");
  plays(x, TAPS, "Taps"); assert.equal(x.g.currentSong().time.tempo, TAPS, "shared at Taps' own");
  keeps(t, x, OWN, "Taps"); plays(x, TAPS, "Taps, after the save");
});

test("a famous reveal, played, leaves the player's tempo alone; so does undoing it", t => {
  const x = game(t); x.g.playFamous("taps");
  plays(x, TAPS, "the reveal"); keeps(t, x, OWN, "the reveal");
  x.g.undoEdit(); plays(x, OWN, "undone"); keeps(t, x, OWN, "undone");
});

for (const [name, choose, bpm] of [["the slider", p => p.drag(120), 120], ["the Ballad groove", p => p.groove("Ballad"), 78]])
  test(`a tempo chosen with ${name} survives undo and redo of a reveal, before the undo or between the two`, t => {
    for (const when of ["before the undo", "between undo and redo"]) {
      const x = game(t); reveal(x.g);
      if (when === "before the undo") choose(x.p);
      x.g.undoEdit(); if (when !== "before the undo") choose(x.p);
      assert.equal(x.g.playerTempo(), bpm, when + ", undone");
      x.g.redoEdit(); plays(x, TAPS, when + ", redone");
      keeps(t, x, bpm, when);
      x.g.openPkg("intro", 1); plays(x, bpm, when + ", in the next level");
    }
  });

test("an ordinary seed's undo restores the slider, never the player's choice", t => {
  const x = game(t); x.p.seed(); x.p.drag(120); x.g.undoEdit();
  plays(x, OWN, "undone"); keeps(t, x, 120, "undone");
  x.g.redoEdit(); keeps(t, x, 120, "redone");
});

test("an automatic groove fallback moves neither number", t => {
  const x = game(t); reveal(x.g);
  const before = [+x.g.tempoEl.value, x.g.playerTempo()];
  x.g.grooveIdx = x.g.GROOVES.findIndex(gr => gr.name.includes("Waltz"));
  assert.ok(x.g.grooveIdx >= 0, "fixture: a dance groove"); assert.equal(x.g.normalizeGroove(), true, "fixture: it falls back with no meter");
  assert.deepEqual([+x.g.tempoEl.value, x.g.playerTempo()], before);
});

const later = () => new Promise(r => setTimeout(r, 5));
test("a cancelled drag of a borrowed slider, or one that ends where it began, chooses nothing", async t => {
  // GPT's PR review 1, finding 1: Firefox puts the old number back on Escape or a cancelled touch, and sends "input" for it.
  for (const [how, end] of [["Escape", p => { p.key("Escape"); p.drag(TAPS); p.lift(); }], ["a cancelled touch", p => p.drag(TAPS)],
    ["dragged back by hand", p => { p.drag(TAPS); p.lift(); }]]) {
    const x = game(t); jukebox(x.g, "taps"); x.p.press(how === "a cancelled touch" ? "touch" : "mouse"); x.p.drag(90); x.p.drag(120);
    assert.equal(x.g.playerTempo(), 120, "fixture: mid-drag it is the player's"); end(x.p); await later();
    plays(x, TAPS, how); assert.equal(x.saved(), OWN, how + ": nothing new saved"); keeps(t, x, OWN, how);
  }
  // After it, the same number reached on purpose is a choice again: by the keys, or by a new drag from elsewhere.
  let x = game(t); jukebox(x.g, "taps"); x.p.press(); x.p.drag(120); x.p.drag(TAPS); x.p.lift(); await later();
  x.p.key("ArrowRight"); x.p.drag(41); x.p.key("ArrowLeft"); x.p.drag(TAPS);   // no change between: the key alone ends the drag
  assert.equal(x.g.playerTempo(), TAPS, "the keys, back to 40"); x.p.release(); keeps(t, x, TAPS, "the keys, back to 40");
  x = game(t); jukebox(x.g, "taps"); x.p.press(); x.p.drag(60); x.p.lift(); x.p.release(); x.p.tempo(TAPS);   // set with no press or key, as assistive technology does
  keeps(t, x, TAPS, "set to 40 after a finished drag");
  x = game(t); jukebox(x.g, "taps"); x.p.press(); x.p.tempo(60); x.p.lift(); x.p.press(); x.p.tempo(TAPS); x.p.lift(); keeps(t, x, TAPS, "a drag to 40 from 60");
  // A cloud garden or a groove that lands mid-drag is what a cancel goes back to, never the number from before it.
  x = game(t); jukebox(x.g, "taps"); x.p.press(); x.p.drag(120); x.p.groove("Ballad"); x.p.drag(TAPS); keeps(t, x, 78, "a groove mid-drag, then a cancel");
});

test("a drag released where a late song put the slider back is still saved, once, though the browser sends no change", async t => {
  // GPT's PR review 1, finding 3: 96, dragged to 120, a #song= at 96 lands, released: the slider ends where it began.
  const packed = [3, "pentatonic", 16, 96, 0, "musicbox", [[60, 0]], []]; let land; const gate = new Promise(r => { land = r; });
  const x = game(t, { store: { settings: { tempo: 96 } }, own: null, hash: "#song=f", fetch: async () => { await gate; return { ok: true, status: 200, json: async () => ({ id: "f", song: ref.unpackSong(packed) }) }; } });
  let saves = 0; const save = x.g.saveUserSettings; x.g.saveUserSettings = () => { saves++; save(); };
  x.p.press(); x.p.drag(120); land(); await new Promise(r => setTimeout(r, 20)); plays(x, 96, "landed");
  assert.equal(x.saved(), 96, "fixture: not saved while the drag is held"); x.p.lift(); await later();
  assert.equal(saves, 1); assert.equal(x.saved(), 120, "saved by the lift"); keeps(t, x, 120, "the lift");
  // An ordinary drag is saved by its own change, and not a second time.
  saves = 0; x.p.press(); x.p.drag(100); x.p.lift(); x.p.release(); await later(); assert.equal(saves, 1, "an ordinary drag saves once"); assert.equal(x.saved(), 100);
  // A cancel (no lift) saves nothing.
  saves = 0; x.p.press(); x.p.drag(130); x.p.drag(100); await later(); assert.equal(saves, 0, "a cancel saves nothing"); assert.equal(x.g.playerTempo(), 100);
});

test("boot ignores a number the browser put back in the slider: the player's own is the page's default, and is not saved for them", t => {
  // GPT's PR review 1, finding 2: a guest with no saved tempo plays Taps and reloads; the browser restores 40.
  const x = game(t, { restored: TAPS, own: null }); plays(x, OWN, "no stored tempo");
  assert.equal(x.g.playerTempo(), OWN); assert.equal(x.g.progress.settings.tempo, undefined, "still unset"); keeps(t, x, OWN, "after a save");
  plays(game(t, { restored: TAPS, store: { settings: { tempo: 72 } }, own: null }), 72, "a stored tempo wins");
  assert.match(readFileSync(new URL("../index.html", import.meta.url), "utf8"), /<input type="range" id="tempo"[^>]* autocomplete="off"/, "and the page asks the browser not to");
});

test("the real 💾 Save and My Melodies' ▶ Load: the song keeps 40, the player keeps 108", async t => {
  const node = () => { const e = control(); e.kids = []; e.appendChild = k => { e.kids.push(k); return k; }; e.addEventListener = () => {}; e.remove = () => {}; return e; };
  const mlist = node(), extra = { save: control(), melodies: control(), mlist, moverlay: control() };
  const x = game(t, { extra, setup: w => { w.prompt = () => "Slow one"; } });
  jukebox(x.g, "taps"); x.p.seed(3); extra.save.onclick();
  assert.equal(x.g.getSaves()[0].time.tempo, TAPS, "the save holds the song's tempo");
  x.g.openPkg("intro", 0); plays(x, OWN, "a level between");
  const create = x.w.document.createElement; Object.defineProperty(x.w.document, "createElement", { configurable: true, value: node });
  await extra.melodies.onclick(); Object.defineProperty(x.w.document, "createElement", { configurable: true, value: create });
  const row = mlist.kids.find(k => k.kids.some(c => c.textContent === "Slow one")); assert.ok(row, "fixture: the saved row");
  row.kids.find(c => c.textContent === "▶ Load").onclick();
  plays(x, TAPS, "loaded"); assert.equal(x.g.getSaves()[0].time.tempo, TAPS); keeps(t, x, OWN, "loaded");
});

test("leaving Taps while it plays, an edit waiting to be rescued: it stops, nothing is left to undo or rescue, and the opening melody is booked at the right tempo", async t => {
  // GPT's PR review 2, missing test 7. "Calm Reply, Bold Reply" sets out a call of its own on both its steps, so a rescue
  // timer left running would find notes there to save; its opening melody is that call.
  const QA = ["question-and-answer", 5];
  const play = x => x.g.playSong(x.g.famousToSong("taps"));
  for (const [name, begin, go, bpm, notes] of [
    ["a level", play, x => x.g.openPkg(...QA), OWN, 4],
    ["an empty Studio", play, x => x.g.openStudio(), OWN, 0],
    ["a lesson step, which is no entry", x => { x.g.openPkg(...QA); reveal(x.g); x.g.start(); }, x => { x.g.levelDone = false; x.els.nextBtn.onclick(); assert.equal(x.g.lessonStepIdx, 1, "fixture: the next step"); }, TAPS, 4]]) {
    const undoBtn = { disabled: false }, rescue = new Set(), booked = [];
    const x = game(t, { extra: { undoBtn }, setup: w => { const set = w.setTimeout, clear = w.clearTimeout;
      w.setTimeout = (fn, ms, ...r) => { const id = set((...q) => { rescue.delete(id); fn(...q); }, ms, ...r); if (ms === 1500) rescue.add(id); return id; };
      w.clearTimeout = id => { rescue.delete(id); clear(id); }; } });
    begin(x); assert.equal(x.g.playing, true, "fixture: Taps plays"); plays(x, TAPS, name + ", before"); x.p.seed(3);
    assert.equal(undoBtn.disabled, false, "fixture: an edit to undo"); assert.equal(rescue.size, 1, "fixture: its rescue is waiting");
    const slot = JSON.stringify(x.g.Store.get("autosave")), clock = x.g.actx;
    x.g.actx = new Proxy(clock, { get: (o, k) => (k === "state" ? "running" : k === "currentTime" ? 10 : Reflect.get(o, k)) });
    go(x); x.g.voice = (instr, freq, when) => booked.push(when);
    assert.equal(x.g.playing, false, name + ": stopped"); assert.equal(undoBtn.disabled, true, name + ": nothing to undo"); plays(x, bpm, name);
    assert.equal(x.g.melTrack().notes.length, notes, "fixture: " + name + "'s own notes"); assert.equal(rescue.size, 0, name + ": nothing waits to be rescued");
    await new Promise(r => setTimeout(r, 1700));   // past the opening's 350 ms and the rescue timer's 1.5 s
    assert.equal(JSON.stringify(x.g.Store.get("autosave")), slot, name + ": the rescue slot");
    const cols = Array.from(x.g.melTrack().notes, x.g.noteCol).sort((p, q) => p - q);
    assert.deepEqual(booked.map(w => +(w - booked[0]).toFixed(4)), cols.map(c => +((c - cols[0]) * 30 / bpm).toFixed(4)), name + ": when each opening note is booked");
    plays(x, bpm, name + ", later"); keeps(t, x, OWN, name);
  }
});

test("D40, Q1 B: no loaded song sets the player's tempo: a save, a round-trip through My Melodies, the rescued sprout", async t => {
  let x = game(t); x.g.loadSong(songAt(x.g, 150)); plays(x, 150, "a saved song"); keeps(t, x, OWN, "a saved song");
  x = game(t); jukebox(x.g, "taps"); x.p.seed(3);
  const kept = clone(x.g.currentSong()); assert.equal(kept.time.tempo, TAPS, "saved with its own tempo");
  x.g.openPkg("intro", 0); x.g.loadSong(kept); plays(x, TAPS, "loaded back"); keeps(t, x, OWN, "loaded back");
  x = game(t); jukebox(x.g, "taps"); x.p.seed(3);
  await new Promise(r => setTimeout(r, 1700));   // the rolling autosave's own 1.5 s
  const sprout = x.g.Store.get("autosave"); assert.equal(sprout?.song.time.tempo, TAPS, "the sprout holds Taps' tempo");
  x.g.openPkg("intro", 0); x.g.loadSong(sprout.song); plays(x, TAPS, "the sprout"); keeps(t, x, OWN, "the sprout");
});

test("a song with no usable tempo leaves both numbers where they were", t => {
  for (const tempo of [undefined, null, "abc", 0]) {
    const x = game(t); jukebox(x.g, "taps"); x.g.loadSong(songAt(x.g, tempo));
    plays(x, TAPS, `tempo ${tempo}`); keeps(t, x, OWN, `tempo ${tempo}`);
  }
});

test("a shared link of either kind plays at the song's tempo and saves the visitor's own", async t => {
  const packed = [3, "pentatonic", 16, 150, 0, "musicbox", [[60, 0]], []], store = { settings: { tempo: 96 } };
  let x = game(t, { store, own: null, hash: "#s=" + ref.b64url(JSON.stringify(packed)) });
  plays(x, 150, "#s="); keeps(t, x, 96, "#s=");
  const cloud = () => { let land; const gate = new Promise(r => { land = r; });
    return { land, fetch: async () => { await gate; return { ok: true, status: 200, json: async () => ({ id: "f", song: ref.unpackSong(packed) }) }; } }; };
  const settle = () => new Promise(r => setTimeout(r, 20));
  let c = cloud(); x = game(t, { store, own: null, hash: "#song=f", fetch: c.fetch });
  plays(x, 96, "#song=, waiting"); c.land(); await settle(); plays(x, 150, "#song="); keeps(t, x, 96, "#song=");
  // It lands between the drag and the release: the release must not take the song's tempo for the player's.
  c = cloud(); x = game(t, { store, own: null, hash: "#song=f", fetch: c.fetch });
  x.p.drag(120); c.land(); await settle(); plays(x, 150, "mid-drag"); x.p.release();
  assert.equal(x.saved(), 120, "the release saves what was dragged to"); keeps(t, x, 120, "mid-drag");
  // The visitor walked into a level first: the song is dropped, and moves nothing.
  c = cloud(); x = game(t, { store, own: null, hash: "#song=f", fetch: c.fetch });
  x.g.openPkg("intro", 0); c.land(); await settle(); plays(x, 96, "dropped"); keeps(t, x, 96, "dropped");
});

test("boot: the player's own is the number the dial took — no setting, a fraction, an old string", t => {
  for (const [settings, want] of [[{}, OWN], [{ tempo: 96.5 }, 97], [{ tempo: "96" }, 96], [{ tempo: 72 }, 72]]) {
    const x = game(t, { store: { settings }, own: null });
    assert.strictEqual(x.g.playerTempo(), want, JSON.stringify(settings)); plays(x, want, JSON.stringify(settings));
  }
});

test("D40, Q2 B: opening a level, Next onto a new one, the ?dev jump and an empty Studio play at the player's tempo", t => {
  const enter = { "opening a level": x => x.g.openPkg("intro", 1), "an empty Studio": x => x.g.openStudio(),
    "Next onto a new level": x => { x.g.levelDone = true; const at = x.g.levelIdx; x.els.nextBtn.onclick(); assert.equal(x.g.levelIdx, at + 1, "fixture: a new level"); } };
  for (const [name, go] of Object.entries(enter)) {
    const x = game(t); x.g.openPkg("intro", 0); reveal(x.g); plays(x, TAPS, name + ", before");
    go(x); plays(x, OWN, name); keeps(t, x, OWN, name);
    assert.equal(x.g.currentSong().time.tempo, OWN, name + ": what is made there carries it");
    x.g.undoEdit(); plays(x, OWN, name + ": nothing to undo back to Taps");
  }
  const extra = { devbar: control(), devjump: control() }, x = game(t, { dev: true, extra });
  x.g.openPkg("intro", 0); reveal(x.g); plays(x, TAPS, "the ?dev jump, before");
  extra.devjump.onchange({ target: { value: "2" } }); assert.equal(x.g.levelIdx, 2, "fixture: it jumped"); plays(x, OWN, "the ?dev jump"); keeps(t, x, OWN, "the ?dev jump");
});

test("a refused entry (a sign-in is out) leaves the tune's tempo with the tune", t => {
  for (const go of [g => g.openPkg("intro", 1), g => g.openStudio()]) {
    const x = game(t); reveal(x.g); x.g.authBusy = 1; go(x.g); plays(x, TAPS, "refused"); x.g.authBusy = 0; }
});

test("what is not an entry leaves the slider alone: a lesson step, Home and back, Stop, Clear, Jam off", t => {
  const id = Object.keys(ref.PACKAGES).find(k => k !== "studio" && ref.PACKAGES[k].levels.some(L => (L.steps || []).length > 1));
  const lvl = ref.PACKAGES[id].levels.findIndex(L => (L.steps || []).length > 1);
  const x = game(t); x.g.openPkg(id, lvl); reveal(x.g);
  x.g.levelDone = false; x.els.nextBtn.onclick();
  assert.equal(x.g.levelIdx, lvl, "fixture: the same level"); assert.equal(x.g.lessonStepIdx, 1, "fixture: its next step");
  plays(x, TAPS, "a lesson step");
  x.g.openHome(); x.g.leaveHome(); plays(x, TAPS, "Home and back");
  x.g.stop(); plays(x, TAPS, "Stop"); x.g.wipe(); plays(x, TAPS, "Clear"); keeps(t, x, OWN, "after them all");
});

test("a finished level's song handed to the Studio plays on at its own tempo; the player's stays theirs", t => {
  const x = game(t); x.g.openPkg("intro", 0); reveal(x.g); x.els.congratsStudio.onclick();
  assert.equal(x.g.isStudioScope(), true); plays(x, TAPS, "the package finale"); keeps(t, x, OWN, "the package finale");
});

test("a groove picked and Jam turned on are choices, saved when settings next are; Jam off changes neither number", t => {
  for (const act of ["groove", "jam"]) {
    const x = game(t); reveal(x.g);
    if (act === "groove") x.p.groove("Ballad"); else x.p.jam();
    const bpm = x.g.GROOVES[x.g.grooveIdx].bpm; plays(x, bpm, act); assert.equal(x.g.playerTempo(), bpm, act);
    assert.equal(x.saved(), OWN, act + ": not saved by itself, as before");
    if (act === "jam") { x.p.drag(133); x.p.jam(); assert.equal(x.g.jamMode, false); plays(x, 133, "Jam off"); keeps(t, x, 133, "Jam off"); }
    else keeps(t, x, bpm, act);
  }
});

test("an arc reveal's band plays at the band's speed and is nobody's choice; with Jam already on it moves nothing", t => {
  let x = game(t, { own: 90 }); x.g.runReveal({ jam: true, msg: "" });
  plays(x, x.g.GROOVES[x.g.grooveIdx].bpm, "the band"); assert.notEqual(+x.g.tempoEl.value, 90, "fixture: a different speed");
  keeps(t, x, 90, "the band"); x.g.openPkg("intro", 1); plays(x, 90, "the next level");
  x = game(t); x.p.jam(); x.p.drag(133); x.g.runReveal({ jam: true, msg: "" });
  plays(x, 133, "Jam already on"); keeps(t, x, 133, "Jam already on");
});

const questHands = f => { const x = { g: f.g }; f.g.tempoEl.value = 96; f.g.tempoEl.oninput(); return x; };
test("a quest's draft and its two paths play at their own tempos; none becomes the player's", t => {
  const f = compare(t, "firefly-crossing"), x = questHands(f);
  f.g.tempoEl.onchange();   // on the draft, B: a tempo set by hand is the draft's and the player's
  const v = id => f.run().versions[id].song.time.tempo;
  assert.equal(f.run().draft, "B"); assert.equal(v("B"), 96, "the draft took it"); assert.equal(v("A"), 108);
  assert.equal(f.g.playbackCompleteSinceLastEdit(f.run(), "B"), false, "and must be heard again");
  assert.equal(f.g.playbackCompleteSinceLastEdit(f.run(), "A"), true, "A's playback still counts");
  const pick = versionId => assert.equal(f.g.performQuestAction("pick", { versionId }).ok, true);
  pick("A"); plays(x, 108, "path A"); assert.equal(f.g.playerTempo(), 96);
  pick("A"); plays(x, 108, "path A again"); pick("B"); plays(x, 96, "path B"); assert.equal(f.g.playerTempo(), 96);
  pick("A"); f.g.questPaintField(f.id); plays(x, 108, "repainted"); assert.equal(f.g.playerTempo(), 96);
  assert.equal(v("B"), 96); assert.equal(v("A"), 108, "switching wrote neither");
  f.g.saveUserSettings(); assert.equal(f.g.progress.settings.tempo, 96, "saved");
});

test("a quest path edited, undone, left, resumed and offered: the artifact has the path's tempo, the player keeps theirs", t => {
  const f = compare(t, "firefly-crossing"), x = { g: f.g }, v = id => f.run().versions[id].song.time.tempo;
  const set = n => { f.g.tempoEl.value = n; f.g.tempoEl.oninput(); f.g.tempoEl.onchange(); };
  set(96); assert.equal(v("B"), 96); const col = [...Array(f.g.COLS).keys()].find(c => !f.g.grid[0][c]);
  f.g.modelSetCell(0, col, true); set(130); assert.equal(v("B"), 130);
  f.g.undoEdit(); plays(x, 96, "the note undone"); assert.equal(v("B"), 96, "the draft follows the field"); assert.equal(f.g.playerTempo(), 130, "the player's own does not");
  const pick = versionId => assert.equal(f.g.performQuestAction("pick", { versionId }).ok, true);
  pick("A"); plays(x, 108, "path A"); pick("B"); plays(x, 96, "path B");
  f.g.leaveQuest(); f.g.openPkg("intro", 0); plays(x, 130, "a level between"); f.g.enterQuestRun(f.id); plays(x, 96, "resumed");
  // A melody of the player's own, also at 96, is no proof: the quest's is found by its id (GPT's PR review 2, missing test 6).
  f.g.setSaves([songAt(f.g, 96)]);
  pick("B"); f.receipt("B", "audition"); const r = f.g.performQuestAction("offer"); assert.equal(r.ok, true, r.code);
  assert.equal(f.run().artifact.versionId, "B"); assert.equal(v("B"), 96, "the offered song's tempo");
  const id = f.run().artifact.artifactId, mine = f.g.getSaves().filter(s => s.meta.localId === id);
  assert.ok(id, "fixture: the artifact's id"); assert.equal(f.g.getSaves().length, 2, "beside the player's own melody"); assert.equal(mine.length, 1, "the quest's melody, once");
  assert.equal(mine[0].time.tempo, 96, "and the saved melody's");
  f.g.saveUserSettings(); assert.equal(f.g.progress.settings.tempo, 130, "the player's own");
});

test("starting and resuming a quest leave the player's tempo alone; a level afterwards plays at it", t => {
  const g = launch(t).g, x = { g }; g.tempoEl.value = 96; g.tempoEl.oninput();   // no release: the draft stays at 108
  const again = g.startQuestRun("firefly-crossing"); assert.equal(again.ok, true, again.code);
  plays(x, 108, "a new draft"); assert.equal(g.playerTempo(), 96);
  g.leaveQuest(); g.enterQuestRun(again.runId); plays(x, 108, "resumed"); assert.equal(g.playerTempo(), 96);
  g.openPkg("intro", 0); plays(x, 96, "a level afterwards");
});

test("a finished quest's song handed to the Studio keeps its tempo and leaves the player's", t => {
  const els = controls(), f = completed(t, "firefly-crossing", { elements: els }), x = questHands(f);
  els.finStudio.onclick();
  assert.equal(f.g.isStudioScope(), true); plays(x, 108, "the quest finale"); assert.equal(f.g.playerTempo(), 96);
});

// The rule is a list of writers: a new one that is not the player's act is this bug again.
test("only the listed places write the player's tempo, and only the listed entries give the slider back", () => {
  const dir = new URL("../js/", import.meta.url);
  const count = re => Object.fromEntries(readdirSync(dir).filter(f => f.endsWith(".js"))
    .map(f => [f, (readFileSync(new URL(f, dir), "utf8").replace(/\/\/.*/g, "").match(re) || []).length]).filter(([, n]) => n));
  assert.deepEqual(count(/\bownTempo\s*=(?!=)/g), { "playback.js": 3 }, "its declaration, keepOwnTempo and the slider's input");
  assert.deepEqual(count(/(?<!function )\bkeepOwnTempo\(\)/g), { "boot.js": 1, "cloud.js": 1, "playback.js": 1 }, "boot, a cloud garden, and a groove or Jam");
  assert.deepEqual(count(/(?<!function )\bplayAtOwnTempo\(\)/g), { "boot.js": 2, "home.js": 2, "level-engine.js": 1 },
    "the ?dev jump and Clear quest runs, openPkg and openStudio, and Next onto a new level");
  assert.deepEqual(count(/(?<!function )\bapplyGrooveTempo\(\)/g), { "playback.js": 2 }, "only the groove control and Jam choose a groove's tempo");
});
