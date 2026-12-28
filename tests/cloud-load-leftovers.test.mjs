// TUN-158: when a cloud load replaces the garden on screen, nothing the old garden earned plays, plants or evolves in
// the new one, and an open Home map offers the new garden's choices.
//
// The whole game on a fake clock, resuming a stored session at boot as a signed-in reload does: GET /progress stays out
// until the test answers it, so the player can claim a card or open the map meanwhile. Elements keep what is set on
// them, so the real buttons are pressed. What is heard is told by the notes handed to voice(); the drawing itself, and
// the sound, are for a real browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadGame, FakeIdToken, cachedIdToken } from "./harness.mjs";

const clone = x => JSON.parse(JSON.stringify(x));
const done = n => ({ level: n - 1, maxLevel: n - 1, done: n, completed: true });
const at = (level, more = {}) => ({ level, maxLevel: level, done: level, completed: false, ...more });
/** A saved garden standing in `current`, with `packages` beside it. */
const garden = (current, packages, companion = "sprout") => ({ v: 1, name: "", current, packages, companion: { type: companion },
  metRegions: ["paths-of-song", "pulse-woods", "stone-chorus-canyon"], instruments: ["musicbox"], settings: { speak: false, tempo: 108 }, updatedAt: 1 });
const INTRO = done(13), FIREFLIES = done(9);
const RIVER = 7, FREE_STEPS = 8;                                          // stepping-stones: River Crossing Song (a famous tune), its finale
const CALL_THE_BAND = 2, HOLD_THE_PULSE = 7, RAISE_A_CHORUS = 9;          // intro: a reveal; an arc's last level; the Tower's reveal
const atRiver = (companion, more) => garden("stepping-stones", { intro: INTRO, "follow-the-fireflies": FIREFLIES, "stepping-stones": at(RIVER, more) }, companion);
const beforeFinale = () => garden("stepping-stones", { intro: INTRO, "follow-the-fireflies": FIREFLIES, "stepping-stones": at(FREE_STEPS) }, "chirpy");
const inIntro = (level, companion) => garden("intro", { intro: at(level) }, companion);

function fakeClock() {
  let now = 0, id = 0; const timers = new Map();
  return { get now() { return now; },
    setTimeout: (fn, ms) => { timers.set(++id, { at: now + (ms || 0), fn }); return id; },
    clearTimeout: t => { timers.delete(t); },
    advance(ms) { const end = now + ms;
      for (;;) { let due = null;
        for (const e of timers) if (e[1].at <= end && (!due || e[1].at < due[1].at)) due = e;
        if (!due) break;
        timers.delete(due[0]); now = due[1].at; due[1].fn(); }
      now = end; } };
}
/** An element that keeps its text, children, style and listeners, and is the harness's stub for everything else. */
function element(stub) {
  const own = { style: {}, dataset: {}, kids: [], listeners: {} }; let first = null;
  const empty = () => { own.kids.length = 0; first = null; };
  const self = new Proxy(stub, {
    get(t, p) {
      if (p === "appendChild") return c => { own.kids.push(c); return c; };
      if (p === "append") return (...cs) => { own.kids.push(...cs); };
      if (p === "addEventListener") return (type, fn) => { (own.listeners[type] ||= []).push(fn); };
      if (p === "querySelectorAll") return () => [];
      if (p === "querySelector") return () => null;
      if (p === "getBoundingClientRect") return () => ({ top: 0, left: 0, width: 0, height: 0, right: 0, bottom: 0 });
      if (p === "firstElementChild") return own.kids[0] || (first ||= element(stub));   // the map's <svg>, made by innerHTML
      return p in own ? own[p] : Reflect.get(t, p); },
    set(t, p, v) { if (p === "innerHTML" || p === "textContent") empty(); own[p] = v; return true; },
  });
  return self;
}
const within = root => [root, ...root.kids.flatMap(k => (k && k.kids ? within(k) : []))];
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r)); };

/** The game resuming ann's session at boot over `local`; `land(answer)` answers its GET. holdLookup: her session waits for `lookup()`. */
async function reload(local, { holdLookup = false } = {}) {
  const clock = fakeClock(), made = []; let stub = null;
  const el = {}; for (const id of ["powoverlay", "powclose", "congratsoverlay", "congratsStay", "homeoverlay", "pkglist", "authbox"]) el[id] = null;
  let answer, lookup = () => {}; const get = new Promise(r => { answer = r; });
  const held = holdLookup ? new Promise(r => { lookup = r; }) : null;
  const claims = { "cognito:username": "ann", sub: "sub-ann" };
  const ann = { getUsername: () => "ann", signOut() {}, storage: cachedIdToken(claims), getSession(cb) {
    const give = () => cb(null, { isValid: () => true, getIdToken: () => ({ payload: claims, getJwtToken: () => "t" }) });
    if (held) held.then(give); else give(); } };
  const g = loadGame({ fresh: true, elements: el, setup: w => {
    const make = w.document.createElement; stub = make("div");
    for (const id of Object.keys(el)) el[id] = element(stub);
    Object.defineProperty(w.document, "createElement", { value: () => { const e = element(stub); made.push(e); return e; } });
    Object.assign(w, { setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
      requestAnimationFrame: fn => clock.setTimeout(fn, 16), cancelAnimationFrame: clock.clearTimeout });
    w.localStorage.setItem("mg_progress", JSON.stringify(local));
    w.AmazonCognitoIdentity = { CognitoIdToken: FakeIdToken, CognitoUserPool: class { getCurrentUser() { return ann; } } };
    w.fetch = (url, opts = {}) => opts.method === "PUT" ? Promise.resolve({ ok: true, status: 200, json: async () => ({}) }) : get;
  } });
  await flush();
  const said = []; const toast = g.toast; g.toast = (...a) => { said.push(String(a[0])); toast(...a); };
  let notes = 0; const voice = g.voice; g.voice = (...a) => { notes++; voice(...a); };
  let starts = 0; const start = g.start; g.start = (...a) => { starts++; start(...a); };
  return { g, clock, el, made, lookup,
    notes: () => notes, starts: () => starts, grew: () => said.filter(s => / grew into /.test(s)),
    field: () => JSON.stringify([g.COLS, g.grid.map(row => row.map(Boolean)), g.drumG.map(row => row.map(Boolean))]),
    level: () => g.activePackageId() + " " + g.levelIdx,
    async land(cloud, status = 200) { answer({ ok: status === 200, status, json: async () => clone(cloud) }); await flush();
      assert.equal(g.cloudSync, status !== 200 ? "unreachable" : cloud === null ? "waiting" : "ready", "the load was answered"); } };
}
const claim = b => { b.g.stageComplete(); assert.equal(b.el.powoverlay.style.display, "flex", "the power card is up"); b.el.powclose.onclick(); };

test("a famous tune claimed before the load never plants or plays in the loaded garden, on the same stage", async () => {
  const b = await reload(atRiver("sprout"));
  assert.equal(b.g.currentLevel().name, "River Crossing Song");
  claim(b); b.clock.advance(200);
  const stage = b.g.curStage();
  await b.land(atRiver("chirpy"));
  assert.equal(b.g.curStage(), stage, "the very same stage object"); assert.equal(b.g.progress.companion.type, "chirpy", "another garden");
  const field = b.field(), notes = b.notes();
  b.clock.advance(5000);
  assert.equal(b.field(), field, "nothing planted"); assert.equal(b.notes(), notes, "nothing played"); assert.equal(b.g.playing, false);
});

for (const [what, land] of [
  ["nothing has loaded yet", null],
  ["the load failed", b => b.land({}, 503)],
  ["the account has no garden yet, so this one plays on (TUN-122)", b => b.land(null)],
  ["the level is only drawn again", b => b.g.renderLevel()],
]) {
  test(`a claimed famous tune still plays when ${what}`, async () => {
    const b = await reload(atRiver("sprout"));
    claim(b); b.clock.advance(200);
    if (land) await land(b);
    const field = b.field(); assert.equal(b.notes(), 0);
    b.clock.advance(260);
    assert.notEqual(b.field(), field, "planted"); assert.ok(b.notes() > 0, "played");
  });
}

test("a surprise reveal claimed before the load never starts in the loaded garden, on the same stage", async () => {
  for (const loads of [true, false]) {
    const b = await reload(inIntro(CALL_THE_BAND));
    assert.equal(b.g.currentLevel().name, "Call the Band");
    b.g.setCell(9, 0, true);
    claim(b); b.clock.advance(200);
    if (loads) await b.land(inIntro(CALL_THE_BAND, "chirpy"));
    b.clock.advance(400);
    assert.equal(b.starts(), loads ? 0 : 1, loads ? "the reveal never starts" : "with no load it does");
    assert.equal(b.g.jamMode, !loads);
  }
});

test("a reward card still up at the load is claimed for nothing: no reveal, no tune", async () => {
  for (const [local, cloud] of [[atRiver("sprout"), atRiver("chirpy")], [inIntro(CALL_THE_BAND), inIntro(CALL_THE_BAND, "chirpy")]]) {
    const b = await reload(local);
    b.g.stageComplete(); assert.equal(b.el.powoverlay.style.display, "flex");
    await b.land(cloud);
    assert.equal(b.el.powoverlay.style.display, "none", "the old garden's power card is down");
    const field = b.field();
    b.el.powclose.onclick(); b.clock.advance(2000);
    assert.equal(b.field(), field); assert.equal(b.notes(), 0); assert.equal(b.starts(), 0);
  }
});

/** The player walks into Free Steps, whose entry completes the package: the card is up and Flutter is due to grow. */
async function atCongrats() {
  const b = await reload(atRiver("sprout", { done: FREE_STEPS }));
  b.g.openPkg("stepping-stones", FREE_STEPS);
  assert.equal(b.el.congratsoverlay.style.display, "flex"); assert.equal(b.g.pendingEvolve, true, "an evolution is queued");
  return b;
}
test("an evolution due after a dismissed Congratulations card never reaches the loaded garden's companion", async () => {
  for (const loads of [true, false]) {
    const b = await atCongrats();
    b.el.congratsStay.onclick(); b.clock.advance(100);
    if (loads) await b.land(inIntro(3, "chirpy"));
    b.clock.advance(1000);
    assert.equal(b.grew().length, loads ? 0 : 1, String(b.grew()));
    if (!loads) assert.match(b.grew()[0], /Flutter grew into/);
  }
});

test("a Congratulations card, or a power card, still up at the load evolves nobody when it is closed after it", async () => {
  const c = await atCongrats();
  await c.land(inIntro(3, "chirpy"));
  c.el.congratsStay.onclick(); c.clock.advance(1000);
  assert.deepEqual(c.grew(), []);

  for (const loads of [true, false]) {
    const b = await reload(inIntro(HOLD_THE_PULSE));
    assert.equal(b.g.currentLevel().name, "Hold the Pulse");
    b.g.stageComplete(); assert.equal(b.g.pendingEvolve, true, "the arc is complete: Sprout is due to grow");
    if (loads) await b.land(inIntro(3, "chirpy"));
    b.el.powclose.onclick(); b.clock.advance(300);
    assert.equal(b.grew().length, loads ? 0 : 1, String(b.grew()));
  }
});

test("the loaded garden's own finale keeps its card and its evolution, whatever the old garden had up", async () => {
  const b = await reload(inIntro(HOLD_THE_PULSE));
  b.g.stageComplete(); assert.equal(b.g.pendingEvolve, true);
  await b.land(beforeFinale());
  assert.equal(b.level(), "stepping-stones " + FREE_STEPS);
  assert.equal(b.el.powoverlay.style.display, "none", "no old card in front of it");
  assert.equal(b.el.congratsoverlay.style.display, "flex"); assert.equal(b.g.pendingEvolve, true, "still to be claimed");
  b.clock.advance(1000); assert.deepEqual(b.grew(), []);
  b.el.congratsStay.onclick(); b.clock.advance(1000);
  assert.equal(b.grew().length, 1); assert.match(b.grew()[0], /Flutter grew into/);
});

// Every shipped level with a famous tune has a power card today; one without would reveal it 700 ms on.
test("a famous tune with no card, on its timer at the load, neither plays nor takes the loaded garden's own", async () => {
  const b = await reload(atRiver("sprout")), at = [];
  delete b.g.currentLevel().power;
  const reveal = b.g.revealFamous; b.g.revealFamous = id => { at.push([b.clock.now, id]); reveal(id); };
  b.g.stageComplete(); b.clock.advance(200);              // due at 700
  await b.land(atRiver("chirpy"));
  b.clock.advance(100); b.g.stageComplete();              // the loaded garden's own, at 300: due at 1,000
  b.clock.advance(2000);
  assert.deepEqual(at, [[1000, "mary"]]);
});

test("a Tower already rising at the load raises nothing over the loaded garden, and closes nothing", async () => {
  for (const loads of [true, false]) {
    const b = await reload(inIntro(RAISE_A_CHORUS));
    assert.equal(b.g.currentLevel().name, "Raise a Chorus");
    b.g.toolbox.push({ midis: [60, 64, 67], offs: [0, 4, 7], rows: [9, 7, 5] });
    b.g.currentLevel().reveal(); b.clock.advance(300);
    if (loads) await b.land(inIntro(RAISE_A_CHORUS, "chirpy"));
    let settled = 0; const settle = b.g.settle; b.g.settle = () => { settled++; settle(); };
    b.clock.advance(3000);
    assert.equal(b.made.filter(e => e.className === "bigrise").length, loads ? 0 : 1);
    assert.equal(settled, loads ? 0 : 1);
  }
});

// ---- the map ----
/** Tap a land on the map as drawn now; `box()` is its box, `button(label)` a button that is really on the map. */
const svg = b => within(b.el.pkglist).find(e => e.listeners.click);
const on = id => ({ target: { closest: () => ({ dataset: { pkg: id } }) }, clientX: 5, clientY: 5 });
const tap = (b, id) => svg(b).listeners.click[0](on(id));
const box = b => within(b.el.pkglist).find(e => e.className === "mapbox");
const button = (b, label) => within(b.el.pkglist).find(e => e.onclick && e.textContent === label);
const text = e => within(e).map(k => typeof k.textContent === "string" ? k.textContent : "").join(" | ");

test("a land chosen while the load is out, locked in the loaded garden: its old Continue is gone, and the map says why", async () => {
  const b = await reload(atRiver("sprout"));
  b.g.openHome(); tap(b, "stepping-stones");
  svg(b).listeners.pointermove[0](on("stepping-stones"));
  assert.ok(button(b, "▶ Continue"), "offered by the old garden"); assert.equal(b.g.maptip.style.display, "block");
  await b.land(inIntro(3, "chirpy"));
  assert.equal(b.g.isPkgUnlocked("stepping-stones"), false);
  assert.equal(button(b, "▶ Continue"), undefined, "no such button on the map");
  assert.notEqual(box(b).style.display, "block", "the box is closed"); assert.equal(b.g.maptip.style.display, "none", "and the old tip with it");
  tap(b, "stepping-stones");
  assert.match(text(box(b)), /🔒 Finish first: /); assert.equal(button(b, "▶ Continue"), undefined);
  assert.equal(b.level(), "intro 3");
});

test("a land unlocked in both gardens continues where the loaded one is", async () => {
  const b = await reload(atRiver("sprout"));
  b.g.openHome(); tap(b, "stepping-stones"); assert.match(text(box(b)), /8\/9 levels/);
  await b.land(garden("intro", { intro: INTRO, "follow-the-fireflies": FIREFLIES, "stepping-stones": at(4) }));
  tap(b, "stepping-stones"); assert.match(text(box(b)), /5\/9 levels/);
  button(b, "▶ Continue").onclick();
  assert.equal(b.level(), "stepping-stones 4");
});

test("redrawing the map leaves a sign-in form on Home as it is, words and all", async () => {
  const b = await reload(atRiver("sprout"), { holdLookup: true });
  b.g.openHome(); b.g.showSignInForm();                   // before the resume's lookup is back: no "loading" row takes the panel
  const form = b.g._authForm, [user, passRow] = form.kids; user.value = "Brave-Otter-42"; passRow.kids[0].value = "four secret words here";
  tap(b, "stepping-stones"); const old = svg(b);
  b.lookup(); await flush();
  await b.land(inIntro(3, "chirpy"));
  assert.notEqual(svg(b), old, "the map is a new one");
  assert.equal(b.g._authForm, form); assert.deepEqual(b.el.authbox.kids, [form], "the same form, still in the panel");
  assert.equal(form.kids[0].value, "Brave-Otter-42"); assert.equal(form.kids[1].kids[0].value, "four secret words here");
});

test("a load with Home closed draws no map, and a load that fails leaves an open one alone", async () => {
  const b = await reload(atRiver("sprout"));
  let drawn = 0; const draw = b.g.renderPkgs; b.g.renderPkgs = () => { drawn++; draw(); };
  await b.land(inIntro(3, "chirpy")); assert.equal(drawn, 0);

  const f = await reload(atRiver("sprout"));
  f.g.openHome(); tap(f, "stepping-stones"); const kept = button(f, "▶ Continue");
  await f.land({}, 503);
  assert.equal(button(f, "▶ Continue"), kept, "this device's garden is still the one on screen");
});
