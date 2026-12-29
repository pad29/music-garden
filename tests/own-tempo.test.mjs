// TUN-166: the Tempo slider is what plays now; the player's own tempo (ownTempo, js/playback.js) is what they chose.
// Only the slider moved by hand, a groove picked, Jam turned on, boot and a loaded cloud garden's tempo may set it. A
// Jukebox tune, a famous reveal, any loaded song, undo, redo, a quest's draft and an arc reveal's band move only the
// slider, so no later settings save can store their tempo as the player's (the owner, D40, Q1: B). A borrowed tempo
// leaves the slider when the player enters a level or opens the Studio with no song (Q2: B). "Saved" is what
// localStorage holds. keeps() saves with the real read-aloud toggle, so what must be stored without it is checked before it. The cloud half is in cloud-sync.test.mjs (TUN-166).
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
  const els = { ...controls(), ...extra }; let w;
  const g = loadGame({ fresh: true, elements: els, setup: win => { w = win;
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

test("every move of the slider by hand is the player's at once; the change that ends it saves it, once", t => {
  const x = game(t); jukebox(x.g, "taps"); let saves = 0; const save = x.g.saveUserSettings; x.g.saveUserSettings = () => { saves++; save(); };
  let retimed = 0; const retime = x.g.Transport.retime; x.g.Transport.retime = (...a) => { retimed++; return retime.apply(x.g.Transport, a); };
  x.p.drag(90); assert.equal(retimed, 1, "what is playing follows the hand"); assert.equal(x.g.playerTempo(), 90); x.p.drag(120); assert.equal(x.g.playerTempo(), 120); plays(x, 120, "mid-drag");
  assert.equal(x.saved(), OWN, "not saved while it moves"); assert.equal(saves, 0);
  x.p.release(); assert.equal(x.saved(), 120, "saved by the change itself, before any other save"); assert.equal(saves, 1);
  keeps(t, x, 120, "the drag");
});

test("a number chosen on purpose is the player's, though a tune had put the same one there, and is stored when the browser sends its change", t => {
  // GPT's reviews of the TUN-166 designs: every rule that tried to spot a cancelled drag by its number lost one of these.
  const chosen = (x, bpm, why) => { assert.equal(x.saved(), bpm, why + ": saved by its own change"); keeps(t, x, bpm, why); };
  let x = game(t); jukebox(x.g, "taps"); x.p.tempo(120); x.p.tempo(TAPS); chosen(x, TAPS, "dragged away, then back to 40 in a second drag");
  x = game(t, { own: 180 }); jukebox(x.g, "taps"); x.p.tempo(180); x.p.tempo(TAPS); chosen(x, TAPS, "End, then Home");
  x = game(t); x.g.loadSong(songAt(x.g, 107)); x.p.drag(108); x.p.tempo(107); chosen(x, 107, "a song at 107, an arrow right and an arrow left");
  x = game(t); jukebox(x.g, "taps"); x.p.groove("Ballad"); x.p.tempo(TAPS); chosen(x, TAPS, "Ballad, then 40");
});

test("a cancelled drag of a slider at the player's own number leaves that number theirs", t => {
  const x = game(t); x.p.drag(150); x.p.drag(OWN);   // Firefox puts the old number back, with an "input" and no "change"
  assert.equal(x.saved(), OWN); keeps(t, x, OWN, "put back");
});

// NOT what the game should do: what it does, and what the owner accepted by name for TUN-166 (D47 and D49, 2026-12-28). "input"
// and "change" alone cannot tell a cancelled drag from a choice. TUN-182 has the game run the drag itself, and turns these round.
// Which events a real browser sends is not proved here: each test gives the game the ones GPT's reviews traced in browser sources.
/** A player at 96 whose drag to 120 is under way when a shared song at `bpm` lands. At 96 the slider ends on the drag's first number. */
async function songLandsMidDrag(t, bpm = 96) {
  let land; const gate = new Promise(r => { land = r; });
  const x = game(t, { store: { settings: { tempo: 96 } }, own: null, hash: "#song=f", fetch: async () => { await gate;
    return { ok: true, status: 200, json: async () => ({ id: "f", song: ref.unpackSong([3, "pentatonic", 16, bpm, 0, "musicbox", [[60, 0]], []]) }) }; } });
  x.p.drag(120); land(); await new Promise(r => setTimeout(r, 20)); plays(x, bpm, "fixture: the song landed"); return x;
}
test("known fault 1 (TUN-182): Firefox, a drag cancelled while a tune has the slider makes the tune's tempo the player's, undone or not", t => {
  let x = game(t); jukebox(x.g, "taps"); x.p.drag(120); x.p.drag(TAPS); assert.equal(x.saved(), OWN, "nothing is saved by the cancel itself");
  keeps(t, x, TAPS, "the next setting saves it");
  x = game(t); reveal(x.g); x.p.drag(120); x.p.drag(TAPS); x.g.undoEdit(); plays(x, OWN, "undone"); keeps(t, x, TAPS, "though undone");
});
test("known faults 2 and 4 (TUN-182): a song landing on the drag's first number: a cancelled number is kept, and a finished one waits for the next settings save", async t => {
  const x = await songLandsMidDrag(t);   // no event follows either way, so the game cannot tell which it was
  assert.equal(x.g.playerTempo(), 120); assert.equal(x.saved(), 96, "not stored yet: a page closed now comes back at 96");
  keeps(t, x, 120, "the next setting saves it");
});
test("known fault 3 (TUN-182): another setting changed mid-drag stores the unfinished number, until the next settings save", t => {
  const x = game(t); x.p.drag(150); x.p.readAloud(); assert.equal(x.saved(), 150); x.p.drag(OWN); assert.equal(x.saved(), 150);
  x.g.openPkg("intro", 0); x.g.savePackageProgress(); assert.equal(x.saved(), 150, "a level's save leaves the settings as they are");
  keeps(t, x, OWN, "cancelled, then another setting");
});
test("known fault 4 (TUN-182), a song at another tempo: with no change the finished number waits for the next settings save", async t => {
  const x = await songLandsMidDrag(t, 150); assert.equal(x.g.currentSong().time.tempo, 150, "the song keeps its own");
  assert.equal(x.g.playerTempo(), 120); assert.equal(x.saved(), 96, "not stored yet");
  plays(game(t, { store: x.profile(), own: null }), 96, "a reload now"); keeps(t, x, 120, "the next setting saves it"); plays(x, 150, "and the song plays on");
});
test("known fault 5 (TUN-182): a groove or Jam that lands mid-drag loses to that drag's cancel, and a later song does not repair it; a fresh move after it counts", t => {
  for (const [how, choose] of [["Ballad", p => p.groove("Ballad")], ["Jam", p => p.jam()]]) for (const borrowed of [false, true]) {
    const held = () => { const x = game(t); if (borrowed) jukebox(x.g, "taps"); x.first = +x.g.tempoEl.value; x.p.drag(120); choose(x.p);
      x.bpm = x.g.GROOVES[x.g.grooveIdx].bpm; assert.equal(x.g.playerTempo(), x.bpm, how + ": the newer choice, until the cancel"); return x; };
    const why = `${how}, from ${borrowed ? "Taps' 40" : 108}`;
    let x = held(); assert.notEqual(x.bpm, x.first, "fixture"); x.p.drag(x.first); assert.equal(x.saved(), OWN, why + ": the cancel stores nothing");
    if (how === "Ballad") x.g.loadSong(songAt(x.g, 150));
    keeps(t, x, x.first, why + ", cancelled");
    x = held(); x.p.tempo(130); assert.equal(x.saved(), 130); keeps(t, x, 130, why + ", then a fresh move");
  }
});
test("known fault 6 (TUN-182): one drag away and back to its first number, with no change, is the player's at once but stored only by the next settings save", t => {
  const x = game(t); jukebox(x.g, "taps"); x.p.drag(120); x.p.drag(TAPS);
  assert.equal(x.g.playerTempo(), TAPS); assert.equal(x.saved(), OWN, "not stored yet");
  plays(game(t, { store: x.profile(), own: null }), OWN, "a reload now");
  x.g.openPkg("intro", 0); plays(x, TAPS, "a level plays at it"); keeps(t, x, TAPS, "the next setting saves it");
});
test("known fault 7 (TUN-182): a touch the phone cuts off stays the player's tempo, though undone, with or without a change; a quest's draft follows the undo", t => {
  for (const change of [false, true]) {
    const why = change ? "with a change" : "with no change", x = game(t); x.p.seed(); x.p.drag(120); if (change) x.p.release();
    x.g.undoEdit(); plays(x, OWN, "undone"); assert.equal(x.g.playerTempo(), 120, why);
    const stored = change ? 120 : OWN; assert.equal(x.saved(), stored, why + ": stored before any other save");
    plays(game(t, { store: x.profile(), own: null }), stored, why + ", a reload now"); keeps(t, x, 120, why + ", the next setting");
    const f = compare(t, "firefly-crossing"), q = { g: f.g }, draft = () => f.run().versions.B.song.time.tempo;
    f.g.tempoEl.value = 96; f.g.tempoEl.oninput(); f.g.tempoEl.onchange(); assert.equal(draft(), 96, "fixture");
    f.g.modelSetCell(0, [...Array(f.g.COLS).keys()].find(c => !f.g.grid[0][c]), true);
    f.g.tempoEl.value = 120; f.g.tempoEl.oninput(); if (change) f.g.tempoEl.onchange();
    f.g.undoEdit(); plays(q, 96, why + ", a quest undone"); assert.equal(draft(), 96, why + ": the draft follows the undo"); assert.equal(f.g.playerTempo(), 120, why + ": the player's own does not");
  }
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
  const x = game(t); jukebox(x.g, "taps"); x.p.jam(); const bpm = x.g.GROOVES[x.g.grooveIdx].bpm; assert.notEqual(bpm, OWN, "fixture");
  keeps(t, x, bpm, "Jam on, then a setting");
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
