// TUN-125: a level's opening melody — the call a Question & Answer level plays on entry, the phrase an echo level
// plays — is heard once per entry, however the level was opened or re-drawn. The game runs in the harness with a
// fake AudioContext that follows the browser's autoplay rule: a context made before the page has had a user gesture
// starts suspended, its clock frozen at 0, and resume() starts it only once the page has had one (sticky
// activation). Notes booked on a frozen clock are not lost: they all sound together the moment it runs. Every note
// the game books is recorded with the clock's state at booking, and nothing the game booked is ever cancelled, so
// "heard" is "booked".
//
// Two browser behaviours are modelled where they differ: `pendingResume` — a resume() called before any gesture
// stays pending and starts the clock at the next gesture (the Web Audio spec's pending resume promises; Chrome) —
// and without it, the clock starts only at a resume() made after a gesture. Tests that depend on it run in both.
// `interrupt()` / `recover()` stand in for iOS's "interrupted" state (a call, another app's audio).
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadGame, FakeIdToken, cachedIdToken, signedInSession } from "./harness.mjs";

const tick = () => new Promise(r => setImmediate(r));
const clone = x => JSON.parse(JSON.stringify(x));
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const QA = "question-and-answer", CALM_BOLD = 5;   // Question & Answer 6/9, "Calm Reply, Bold Reply": two steps, the same call in each
const ECHO_PKG = "intro", ECHO_LVL = 4;            // Garden Basics 5/13, "Answer the Garden": three steps, an echo each
const RESUME_MODES = [["resume() before a gesture is dropped", false], ["resume() before a gesture waits for one", true]];

/** Anything at all: every property, call and construction is another one. Stands in for audio nodes. */
const any = () => new Proxy(function () {}, {
  get: (t, p) => (p === Symbol.toPrimitive ? () => 0 : p === "then" ? undefined : any()),
  apply: () => any(), construct: () => any(), set: () => true });

/** The browser's audio, as the autoplay policy has it. `page.gesture()` is a user activation (sticky). */
function browserAudio(w, { pendingResume, noUserActivation }) {
  const page = { activated: false, contexts: [] };
  class FakeAudioContext {
    constructor() { this.state = page.activated ? "running" : "suspended"; this.currentTime = 0; this.ls = []; this.wants = false; page.contexts.push(this); }
    run() { this.state = "running"; this.wants = false;
      Promise.resolve().then(() => { for (const fn of this.ls) fn({ type: "statechange" }); }); }
    resume() { if (!("state" in this)) return Promise.resolve();   // a context too old to have a state has no statechange either
      if (this.state === "running" || this.state === "interrupted") return Promise.resolve();   // iOS: only the system ends an interruption
      if (page.activated) this.run(); else if (pendingResume) this.wants = true;
      return Promise.resolve(); }
    addEventListener(type, fn) { if (type === "statechange") this.ls.push(fn); }
    removeEventListener(type, fn) { this.ls = this.ls.filter(f => f !== fn); }
    interrupt() { this.state = "interrupted"; for (const fn of this.ls) fn({ type: "statechange" }); }
    recover() { this.run(); }
  }
  w.AudioContext = new Proxy(FakeAudioContext, { construct: (T, a) => new Proxy(new T(...a), {
    get: (o, p) => (p in o || p === "state" ? o[p] : any()), set: (o, p, v) => { o[p] = v; return true; } }) });
  w.webkitAudioContext = w.AudioContext;
  page.gesture = () => { page.activated = true; for (const c of page.contexts) if (c.wants) c.run(); };
  page.expire = () => { page.activated = false; };   // a browser that needs the activation to be recent (WebKit)
  if (!noUserActivation) w.navigator = { ...w.navigator, userActivation: { get hasBeenActive() { return page.activated; } } };
  return page;
}

/**
 * The 350 ms timers (the opening's, and the power card's reveal), on a clock of their own: `advance(ms)` runs those
 * due by then, in deadline order; `fire()` runs every one, including any a run sets. Other timers run as usual.
 */
function openingTimers(w) {
  let q = [], now = 0; const real = { set: w.setTimeout, clear: w.clearTimeout };
  w.setTimeout = (fn, ms, ...a) => { if (ms !== 350) return real.set(fn, ms, ...a);
    const t = { fn, a, due: now + ms, live: true }; q.push(t); return t; };
  w.clearTimeout = t => { if (t && q.includes(t)) t.live = false; else real.clear(t); };
  const advance = ms => { const end = now + ms;
    for (;;) { const t = q.filter(x => x.live && x.due <= end).sort((x, y) => x.due - y.due)[0];
      if (!t) break; now = t.due; t.live = false; t.fn(...t.a); }
    now = end; q = q.filter(x => x.live); };
  w.performance = { now: () => now };   // the game's performance.now() reads this same clock
  return { advance, fire() {   // run each timer due, and any it sets, stopping the clock at the last deadline
    for (let i = 0; i < 20 && q.some(x => x.live); i++) advance(Math.max(...q.filter(x => x.live).map(x => x.due)) - now); } };
}

const progressOn = (pkg, level, extra = {}) => ({ v: 1, name: "Ann", current: pkg, updatedAt: 1, companion: { type: "sprout" },
  packages: { [pkg]: { level, maxLevel: level, completed: false } }, settings: { speak: false }, ...extra });
const button = () => { const ls = {};
  return { onclick: null, style: {}, textContent: "", classList: { toggle() {}, add() {}, remove() {} },
    addEventListener(type, fn) { (ls[type] ||= []).push(fn); },
    fire(type, props = {}) { for (const fn of ls[type] || []) fn({ type, button: 0, pointerId: 1, ...props }); } }; };

/**
 * A page load. `progress` is the save on this device (none: a fresh visitor). `session` stands in a signed-in
 * session at load, whose cloud pull waits for `cloud.resolve(progress)`. Returns the game, the page's audio, the
 * opening timers, the Listen / Next / Home / Loop buttons and `notes` — every note booked, as `{ freq, t, state }`.
 */
function pageLoad({ progress = null, session = false, pendingResume = false, noUserActivation = false, holdLookup = false } = {}) {
  const lookups = [];   // holdLookup: the session lookups wait here until releaseLookup() (TUN-132: boot's first one)
  const windowLs = [];  // every listener the game registers on the window (the harness drops them); win() delivers to all
  const listen = button(), next = button(), home = button(), loop = button(), play = button(), jam = button(), homeclose = button();
  const homeoverlay = { style: { display: "none" }, onclick: null };
  const box = () => ({ value: "", style: {}, setAttribute() {}, focus() {}, addEventListener() {} });   // the landing form's two boxes
  const landingUser = box(), landingPass = box(), landingDo = button();
  const cloud = deferred(); let page, timers;
  const g = loadGame({ fresh: true, elements: { listen, nextBtn: next, home, loop, play, jam, homeclose, homeoverlay,
    landingUser, landingPass, landingDo }, setup: w => {
    page = browserAudio(w, { pendingResume, noUserActivation }); timers = openingTimers(w);
    w.addEventListener = (type, fn) => { windowLs.push({ type, fn }); };
    w.removeEventListener = (type, fn) => { const i = windowLs.findIndex(l => l.type === type && l.fn === fn); if (i >= 0) windowLs.splice(i, 1); };
    if (progress) w.localStorage.setItem("mg_progress", JSON.stringify(progress));
    w.localStorage.setItem("mg_settings", JSON.stringify({ speak: false }));
    // Who the shared session names, with a cached ID token that agrees (TUN-128's account checks read it): `ann` on a
    // signed-in load, nobody otherwise; accountAnswers signs the form's account in here.
    const cog = w.__cognito = { user: session ? "ann" : null };
    const userNamed = name => ({ getUsername: () => name, signOut() { if (cog.user === name) cog.user = null; },
      storage: cachedIdToken(() => ({ "cognito:username": name, sub: "sub-" + name })),
      getSession: cb => { const answer = () => cb(null, { isValid: () => true, getIdToken: () => ({ payload: { "cognito:username": name, sub: "sub-" + name }, getJwtToken: () => "token-" + name }) });
        if (holdLookup) lookups.push(answer); else answer(); } });
    w.AmazonCognitoIdentity = { CognitoIdToken: FakeIdToken, CognitoUserPool: class { getCurrentUser() { return cog.user ? userNamed(cog.user) : null; } } };
    if (session) {
      w.fetch = async () => { const p = await cloud.promise; return { ok: true, status: 200, json: async () => clone(p) }; };
    }
  } });
  const notes = [];
  g.voice = (instr, freq, t) => { notes.push({ freq, t, state: g.actx && g.actx.state }); };
  const tap = () => { page.gesture(); g.initAudio(); g.actx.resume(); };   // a tap on the field: grid.js's first-gesture unlock
  /** The first tap, and then the opening's pause after the clock starts. */
  const unlock = async () => { tap(); await settle(); timers.fire(); await settle(); };
  /** A player who has played: the first tap, then Garden Basics opened from Home — past the page's own, silent draws. */
  const played = async () => { await unlock(); g.openPkg("intro", 0); timers.fire(); await settle(); notes.length = 0; };
  /** The landing screen's Sign in, typed and clicked: the real form handler (boot.js's doLandingSignIn). */
  const landingSignIn = () => { landingUser.value = "brave-otter-42"; landingPass.value = "acorn map tulip wren";
    page.gesture(); landingDo.onclick(); };
  const releaseLookup = () => { holdLookup = false; for (const answer of lookups.splice(0)) answer(); };
  /** An event on the window — a pointer press anywhere, the window's blur — delivered to every listener the game registered there. */
  const win = (type, props = {}) => { const e = { type, button: 0, pointerId: 1, ...props,
    preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} };
    for (const l of windowLs.filter(l => l.type === type)) l.fn(e); };
  return { g, page, timers, listen, next, home, loop, play, jam, homeclose, homeoverlay, notes, cloud, tap, unlock, played,
    landingSignIn, releaseLookup, win };
}
/** How many whole copies of `phrase` the booked notes hold (and that they hold nothing else). */
function copies(g, notes, phrase) {
  const want = phrase.map(([r]) => g.midiToFreq(g.MIDI[r])).sort((a, b) => a - b);
  const got = notes.map(n => n.freq);
  const n = Math.floor(got.length / want.length);
  assert.equal(got.length, n * want.length, `only whole copies of the phrase were booked (got ${got.length} notes for a ${want.length}-note phrase)`);
  const sorted = got.slice().sort((a, b) => a - b), expect = [];
  for (const f of want) for (let i = 0; i < n; i++) expect.push(f);
  assert.deepEqual(sorted, expect.sort((a, b) => a - b), "the notes are the phrase's, nothing else");
  return n;
}
/** Exactly one copy, every note of it booked on a running clock. */
function onceRunning(g, notes, phrase) {
  assert.equal(copies(g, notes, phrase), 1);
  assert.deepEqual(notes.filter(n => n.state !== "running"), [], "nothing booked on a clock that was not running");
}
const callOnField = (g, call) => call.every(([r, c]) => g.grid[r][c]);
async function settle() { for (let i = 0; i < 6; i++) await tick(); }
const openOn = (g, pkg, level, step = 0) => { g.setPlayScope({ kind: "package", packageId: pkg }, { levelIdx: level }); g.lessonStepIdx = step; };
/** The player signs in through the form: the real signInWith, which holds authBusy while the account's progress loads
 *  and is applied. With `pull` (a promise), the cloud answers when it settles, and the sign-in's promise is returned. */
/** The account behind the form: authentication succeeds, and the cloud answers with `progress`, or when `pull` settles. */
function accountAnswers(g, progress, pull = null) {
  const name = "brave-otter-42";   // the account the form signs in to: the session Cognito answers with, now the shared one
  g.cogSignIn = async () => { g.__window.__cognito.user = name; return signedInSession({ "cognito:username": name, sub: "sub-" + name }); };
  g.freshId = async () => ({ token: "token-" + name, sub: "sub-" + name });
  g.cloudPull = async () => ({ ok: true, progress: clone(pull ? await pull : progress) });
  g.renderAuth = () => {};
}
async function playerSignIn(g, progress, { pull = null } = {}) {
  accountAnswers(g, progress, pull);
  const r = g.signInWith("brave-otter-42", "acorn map tulip wren");   // the form's own path: it holds authBusy
  if (pull) return r;
  assert.equal((await r).ok, true); await settle();
}
/** Finish the current Question & Answer step the way a player does: its worked answer (Hint), then ▶ Play and ■ Stop. */
function finishStep(g, next, notes, play) {
  g.curStage().hint(); play.onclick(); assert.equal(g.playing, true, "▶ started the field"); play.onclick(); g.checkLevel();
  assert.equal(next.style.display, "", "Next is showing");
  notes.length = 0;   // the sweep's own notes
}

// ---- Re-drawing a level ------------------------------------------------------------------------------------------

test("a level drawn twice in a row (as a sign-in's cloud load does) plays its opening call once, and the call is on the field", async () => {
  const { g, timers, notes, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  openOn(g, QA, CALM_BOLD); g.renderLevel(); g.renderLevel();
  timers.fire(); await settle();
  onceRunning(g, notes, g.curCall());
  assert.ok(callOnField(g, g.curCall()));
});

test("an echo level drawn twice in a row plays its phrase once", async () => {
  const { g, timers, notes, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  openOn(g, ECHO_PKG, ECHO_LVL); g.renderLevel(); g.renderLevel();
  timers.fire(); await settle();
  onceRunning(g, notes, g.curStage().echo);
});

test("a player on 6/9 signs in, and the account's progress lands on 6/9 again: the call already heard is not replayed", async () => {
  // GPT's round-1 blocker: a late redraw of the same stage must not replay its opening. Since the owner's decision a
  // reload's own draws are silent, so the live case is the player's sign-in landing on the level they are on. Its
  // redraw places the call again and plays nothing; step 2 — the same notes, another stage — still plays its own.
  const { g, timers, notes, next, play, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  g.openPkg(QA, CALM_BOLD); timers.fire(); await settle();
  onceRunning(g, notes, g.curCall());
  await playerSignIn(g, progressOn(QA, CALM_BOLD, { updatedAt: 2 }));
  timers.fire(); await settle();
  onceRunning(g, notes, g.curCall());
  assert.ok(callOnField(g, g.curCall()), "the redraw placed the call again");
  finishStep(g, next, notes, play); next.onclick(); timers.fire(); await settle();
  assert.equal(g.lessonStepIdx, 1);
  onceRunning(g, notes, g.curCall());
});

// ---- Reloading the page, before any gesture -----------------------------------------------------------------------

// The owner, 2026-11-25, after playtesting the first build of this: "it feels strange that it plays together with me
// planting a seed... I think it should either play once on refresh, or not play at all." Then: "let's just say always
// silence. Otherwise the behavior may be different depending on the browser." So after a reload the opening never
// plays on its own, running clock or not, and no later tap or click starts it: Listen does.
for (const [mode, pendingResume] of RESUME_MODES) {
  test(`a signed-in reload on Question & Answer 6/9: the boot's and the cloud's draws, then a tap — silent; Listen once (${mode})`, async () => {
    // Both draws come before the page has had a gesture: the context is suspended, its clock frozen.
    const save = progressOn(QA, CALM_BOLD);
    const { g, page, timers, notes, cloud, unlock, listen } = pageLoad({ progress: save, session: true, pendingResume });
    await settle(); timers.fire();
    cloud.resolve({ ...save, updatedAt: 2 }); await settle();
    assert.equal(g.cloudSync, "ready", "the cloud progress loaded");
    timers.fire(); await settle();
    assert.equal(page.contexts.every(c => c.state === "suspended"), true, "no gesture yet: nothing can sound");
    await unlock();
    assert.deepEqual(notes, [], "the first tap does not start the opening");
    listen.onclick(); await settle();
    onceRunning(g, notes, g.curCall());
  });

  test(`a guest's reload on Question & Answer 6/9, then Listen as the first gesture: the call once (${mode})`, async () => {
    // A press: activation comes at pointer-down, and the clock may start before the click lands.
    const { g, page, timers, notes, listen } = pageLoad({ progress: progressOn(QA, CALM_BOLD), pendingResume });
    timers.fire(); await settle();
    assert.deepEqual(notes, []);
    listen.fire("pointerdown"); page.gesture(); await settle();
    listen.onclick(); await settle();
    timers.fire(); await settle();
    assert.equal(copies(g, notes, g.curCall()), 1);
  });

  test(`a guest's reload on Question & Answer 6/9, then a tap on the field, ▶ Loop or a seed: the call stays silent (${mode})`, async () => {
    const { g, page, timers, notes, loop, unlock } = pageLoad({ progress: progressOn(QA, CALM_BOLD), pendingResume });
    timers.fire(); await settle();
    assert.deepEqual(notes, [], "nothing booked before the gesture");
    page.gesture(); loop.onclick(); await settle(); timers.fire(); await settle();
    await unlock();
    assert.deepEqual(notes, [], "nothing at the first gesture, nor later");
  });

  test(`a guest's reload on 6/9, then Home → another package: 6/9's call never plays there (${mode})`, async () => {
    const { g, timers, notes, home, unlock } = pageLoad({ progress: progressOn(QA, CALM_BOLD), pendingResume });
    timers.fire(); await settle();
    home.onclick(); g.openPkg("intro", 0);   // Garden Basics 1/13: no opening melody
    await unlock();
    assert.deepEqual(notes, [], "no call from the level the player left");
  });
}

test("a reload where the browser lets the clock run at once (autoplay allowed): still silent; Listen plays it", async () => {
  // The owner, 2026-11-25: "let's just say always silence. Otherwise the behavior may be different depending on the browser."
  const { g, page, timers, notes, listen } = pageLoad({ progress: progressOn(QA, CALM_BOLD) });
  g.initAudio(); page.contexts[0].state = "running";             // the browser started it
  timers.fire(); await settle();
  assert.deepEqual(notes, []);
  listen.onclick(); await settle();
  onceRunning(g, notes, g.curCall());
});

test("a signed-in reload on 6/9, a tap, then the cloud save lands on another level: still the reload — silent; Listen plays it", async () => {
  const { g, timers, notes, cloud, tap, listen } = pageLoad({ progress: progressOn(QA, CALM_BOLD), session: true });
  await settle(); timers.fire();
  tap(); await settle();
  cloud.resolve(progressOn(ECHO_PKG, ECHO_LVL, { updatedAt: 2 })); await settle();
  timers.fire(); await settle();
  assert.equal(g.levelIdx, ECHO_LVL, "the cloud's level");
  assert.deepEqual(notes, [], "the page's own load: silent");
  listen.onclick(); await settle();
  onceRunning(g, notes, g.curStage().echo);
});

test("a player's own sign-in (the sign-in form) landing on 6/9: the call once, as the level appears", async () => {
  const { g, timers, notes, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  await playerSignIn(g, progressOn(QA, CALM_BOLD, { updatedAt: 2 }));
  assert.equal(g.levelIdx, CALM_BOLD, "the account's level");
  timers.fire(); await settle();
  onceRunning(g, notes, g.curCall());
});

// ---- 🏠 Home ----------------------------------------------------------------------------------------------------

test("🏠 Home opened before the call starts: silence on the map; Close brings the player back to it, once, field as it was", async () => {
  const { g, timers, notes, home, homeclose, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  g.openPkg(QA, CALM_BOLD); g.setCell(3, 12, true); home.onclick();   // a seed of the player's, then the map, inside the 350 ms
  timers.fire(); await settle();
  assert.deepEqual(notes, [], "nothing while Home is up");
  homeclose.onclick(); timers.fire(); await settle();
  onceRunning(g, notes, g.curCall());
  assert.ok(g.grid[3][12] && callOnField(g, g.curCall()), "the field as the player left it");
  home.onclick(); homeclose.onclick(); timers.fire(); await settle();
  onceRunning(g, notes, g.curCall());   // heard already: Home and back does not replay it
});

test("🏠 Home, then the backdrop, or the same level again from Home: the call once each", async () => {
  const { g, timers, notes, home, homeoverlay, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  g.openPkg(QA, CALM_BOLD); home.onclick(); timers.fire();
  homeoverlay.onclick({ target: homeoverlay }); timers.fire(); await settle();
  onceRunning(g, notes, g.curCall()); notes.length = 0;
  home.onclick(); g.openPkg(QA, CALM_BOLD); timers.fire(); await settle();
  onceRunning(g, notes, g.curCall());   // opening the package from Home is a new entry
});

test("a reload on 6/9, then 🏠 Home and Close (clicks): still silent — Home is not the opening's cue; Listen plays it", async () => {
  for (const pendingResume of [false, true]) {
    const { g, page, timers, notes, home, homeclose, listen } = pageLoad({ progress: progressOn(QA, CALM_BOLD), pendingResume });
    timers.fire(); await settle();
    page.gesture(); home.onclick(); page.gesture(); homeclose.onclick(); await settle(); timers.fire(); await settle();
    assert.deepEqual(notes, [], pendingResume ? "an early resume() kept pending" : "an early resume() dropped");
    listen.onclick(); await settle();
    assert.equal(copies(g, notes, g.curCall()), 1);
  }
});

for (const then of ["stays on Home", "enters a quest", "continues 6/9 from Home"]) {
  test(`the player signs in through Home's form and the account lands on 6/9 behind it, then ${then}: never on the map, never in the quest`, async () => {
    const { g, timers, notes, played } = pageLoad({ progress: progressOn("intro", 0) });
    await played();
    g.openHome();
    await playerSignIn(g, progressOn(QA, CALM_BOLD, { updatedAt: 2 }));
    assert.equal(g.levelIdx, CALM_BOLD, "the account's level is drawn behind Home");
    timers.fire(); await settle();
    assert.deepEqual(notes, [], "held behind Home");
    if (then === "enters a quest") {
      const rng = g.questRng; g.questRng = () => rng("fixture-4");
      g.leaveHome();                       // what Home's quest row does before it starts the run
      assert.equal(g.startQuestRun("firefly-crossing").ok, true);
    }
    if (then === "continues 6/9 from Home") g.openPkg(QA, CALM_BOLD);
    timers.fire(); await settle();
    if (then === "continues 6/9 from Home") onceRunning(g, notes, g.curCall());
    else assert.deepEqual(notes, []);
  });
}

// ---- ▶ Play, Jam, a scripted start, and an interrupted clock --------------------------------------------------------

test("the ▶ Play button pressed before the opening call starts — kept playing, or stopped again: no opening copy", async () => {
  for (const stopFirst of [false, true]) {
    const { g, timers, play, played } = pageLoad({ progress: progressOn("intro", 0) });
    await played();
    openOn(g, QA, CALM_BOLD); g.renderLevel();
    const phrases = []; const real = g.playPhrase; g.playPhrase = n => { phrases.push(n); real(n); };
    play.onclick(); if (stopFirst) play.onclick();
    timers.fire(); await settle(); g.stop();
    assert.deepEqual(phrases, [], stopFirst ? "Play then Stop inside the 350 ms" : "Play inside the 350 ms");
  }
});

test("the ▶ Play button as the first gesture while the call waits — kept playing, or stopped again: no opening copy", async () => {
  for (const stopFirst of [false, true]) {
    const { g, timers, page, play } = pageLoad({ progress: progressOn(QA, CALM_BOLD) });
    timers.fire(); await settle();
    const phrases = []; const real = g.playPhrase; g.playPhrase = n => { phrases.push(n); real(n); };
    page.gesture(); play.onclick(); if (stopFirst) play.onclick();   // the statechange to running lands after this
    await settle(); timers.fire(); await settle(); g.stop(); await settle();
    assert.deepEqual(phrases, [], stopFirst ? "Play then Stop" : "Play");
  }
});

test("a scripted start (a power card's reveal) or 🎸 Jam on and off does not spend the opening: the echo once", async () => {
  for (const how of ["scripted start", "jam"]) {
    const { g, timers, notes, jam, played } = pageLoad({ progress: progressOn("intro", 0) });
    await played();
    openOn(g, ECHO_PKG, ECHO_LVL); g.renderLevel();
    if (how === "jam") { jam.onclick(); jam.onclick(); } else { g.start(); g.stop(); }
    await settle(); notes.length = 0;          // the transport's own notes
    timers.fire(); await settle();
    onceRunning(g, notes, g.curStage().echo);
  }
});

test("a power card's reveal left over from the level before, firing on the echo stage: the echo still once", async () => {
  const { g, timers, notes, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  g.pendingReveal = () => { g.start(); g.stop(); }; g.closePow();   // its 350 ms reveal is queued…
  openOn(g, ECHO_PKG, ECHO_LVL); g.renderLevel();                    // …and the cloud draws the echo stage
  notes.length = 0;
  timers.fire(); await settle();
  onceRunning(g, notes, g.curStage().echo);
});

test("an interrupted clock (iOS) on an entry the player chose: nothing booked during it, even across a redraw; the call once after it", async () => {
  const { g, page, timers, notes, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  page.contexts[0].interrupt();
  g.openPkg(QA, CALM_BOLD); timers.fire(); await settle();
  g.renderLevel(); timers.fire(); await settle();
  assert.deepEqual(notes, [], "nothing booked on an interrupted clock");
  page.contexts[0].recover(); await settle();
  onceRunning(g, notes, g.curCall());
  page.contexts[0].interrupt(); page.contexts[0].recover(); await settle(); timers.fire(); await settle();
  onceRunning(g, notes, g.curCall());   // a later interruption does not bring it back
});

test("an interruption, and the player leaves before it ends: the old level's call never plays", async () => {
  const { g, page, timers, notes, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  page.contexts[0].interrupt();
  g.openPkg(QA, CALM_BOLD); timers.fire(); await settle();
  g.openPkg("intro", 0); timers.fire();
  page.contexts[0].recover(); await settle(); timers.fire(); await settle();
  assert.deepEqual(notes, []);
});

// ---- Moving on, the way a player does — and forced transitions ---------------------------------------------------

test("a player's Next: 6/9 step 1 → step 2 (the same notes) → Next level onto 7/9, each opening once", async () => {
  const { g, timers, notes, next, play, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  g.openPkg(QA, CALM_BOLD); timers.fire(); await settle();
  onceRunning(g, notes, g.curCall());
  finishStep(g, next, notes, play); next.onclick(); timers.fire(); await settle();
  assert.equal(g.lessonStepIdx, 1);
  onceRunning(g, notes, g.curCall());
  finishStep(g, next, notes, play); next.onclick(); timers.fire(); await settle();
  assert.equal(g.levelIdx, CALM_BOLD + 1, "7/9, Fix the Mismatch");
  onceRunning(g, notes, g.curCall());
});

// A player cannot reach the next stage inside 350 ms: Next shows only once the step's goals are met. These force the
// transition (the dev bar's jump, or the hidden button's handler) to show that no earlier stage's timer survives one.
test("a forced move to 6/9's second step 200 ms in: nothing at step 1's deadline, step 2's call once at its own", async () => {
  const { g, timers, notes, next, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  openOn(g, QA, CALM_BOLD); g.renderLevel();
  timers.advance(200); next.onclick();
  assert.equal(g.lessonStepIdx, 1);
  timers.advance(150); await settle();
  assert.deepEqual(notes, [], "step 1's deadline: nothing");
  timers.advance(200); await settle();
  onceRunning(g, notes, g.curCall());
});

test("a forced move through an echo level's steps inside the 350 ms: only the current step's phrase", async () => {
  const { g, timers, notes, next, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  openOn(g, ECHO_PKG, ECHO_LVL); g.renderLevel();
  next.onclick();
  timers.fire(); await settle();
  onceRunning(g, notes, g.curStage().echo);
});

test("a forced draw of a stage with no melody, while the echo is pending or waiting: nothing plays", async () => {
  for (const waiting of [false, true]) {
    const { g, page, timers, notes, played } = pageLoad({ progress: progressOn("intro", 0) });
    await played();
    openOn(g, ECHO_PKG, ECHO_LVL); g.renderLevel();
    if (waiting) { page.contexts[0].interrupt(); timers.fire(); }   // held: the clock is not running
    openOn(g, QA, 1); g.renderLevel();                               // the dev bar's jump to Question & Answer 2/9
    if (waiting) page.contexts[0].recover();
    await settle(); timers.fire(); await settle();
    assert.deepEqual(notes, [], waiting ? "the held echo" : "the pending echo");
  }
});

test("a forced move from an echo level to another package inside the 350 ms: nothing plays", async () => {
  const { g, timers, notes, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  openOn(g, ECHO_PKG, ECHO_LVL); g.renderLevel();
  g.openPkg(QA, 1);                       // Question & Answer 2/9: no opening melody
  timers.fire(); await settle();
  assert.deepEqual(notes, []);
});

// ---- The rest ----------------------------------------------------------------------------------------------------

test("a guest opening Question & Answer from Home onto 6/9: the call once", async () => {
  const { g, timers, notes, home, tap } = pageLoad({ progress: progressOn("intro", 0) });
  tap(); timers.fire(); notes.length = 0;
  home.onclick(); g.openPkg(QA, CALM_BOLD); timers.fire(); await settle();
  onceRunning(g, notes, g.curCall());
});

test("Listen plays the melody every time it is pressed — after a reload's silence, and after an opening that played", async () => {
  const { g, timers, notes, listen, tap, home } = pageLoad({ progress: progressOn(QA, CALM_BOLD) });
  tap(); timers.fire(); await settle();
  assert.deepEqual(notes, [], "the reload: silent");
  listen.onclick(); listen.onclick(); await settle();
  assert.equal(copies(g, notes, g.curCall()), 2, "once per press");
  notes.length = 0;
  home.onclick(); g.openPkg(QA, CALM_BOLD); timers.fire(); await settle();
  assert.equal(copies(g, notes, g.curCall()), 1, "the opening of the level the player opened");
  listen.onclick(); await settle();
  assert.equal(copies(g, notes, g.curCall()), 2, "and Listen on top of it");
});

test("a fresh visitor: nothing plays behind the landing screen and the buddy picker", async () => {
  const { g, timers, notes } = pageLoad();
  timers.fire(); await settle();
  g.pickCompanion("sprout"); timers.fire(); await settle();
  assert.deepEqual(notes, []);
});

test("every stage with an opening melody plays it once on entry, and every call is placed on the field", async () => {
  const { g, timers, notes, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  let seen = 0;
  for (const [id, P] of Object.entries(g.PACKAGES)) P.levels.forEach((L, i) => (L.steps || [L]).forEach((s, j) => {
    if (!s.echo && !s.call) return;
    notes.length = 0; openOn(g, id, i, j); g.renderLevel(); g.renderLevel(); timers.fire();
    assert.equal(copies(g, notes, s.echo || s.call), 1, `${P.name} ${i + 1} step ${j + 1}`);
    if (s.call) assert.ok(callOnField(g, s.call), `${P.name} ${i + 1}: the call is on the field`);
    seen++;
  }));
  assert.equal(seen, 10, "the ten stages with an opening melody (Garden Basics 5, Question & Answer 1, 3–7)");
});

test("openingFor: the same stage twice keeps one melody; another stage replaces it", async () => {
  const { g, timers, notes, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  const a = {}, b = {};
  g.openingFor(a, [[3, 0]]); g.openingFor(a, [[4, 0]]); timers.fire();
  assert.deepEqual(notes.map(n => n.freq), [g.midiToFreq(g.MIDI[3])], "a redraw of the same stage: the first, once");
  notes.length = 0;
  g.openingFor(b, [[5, 0]]); g.openingFor(a, [[6, 0]]); timers.fire();
  assert.deepEqual(notes.map(n => n.freq), [g.midiToFreq(g.MIDI[6])], "another stage drops the pending one");
});

// ---- Round 3 of GPT's PR review ------------------------------------------------------------------------------------

test("one Listen press that spans the opening's deadline books one call — a running clock, and a held call with pending resume", async () => {
  {   // down at 340 ms, the click at 370 ms
    const { g, timers, notes, listen, played } = pageLoad({ progress: progressOn("intro", 0) });
    await played();
    openOn(g, QA, CALM_BOLD); g.renderLevel();
    timers.advance(340); listen.fire("pointerdown"); timers.advance(30); listen.onclick(); timers.fire(); await settle();
    assert.equal(copies(g, notes, g.curCall()), 1, "running clock");
  }
  {   // a reload: down is the first gesture, the clock starts, the press is held 400 ms
    const { g, page, timers, notes, listen } = pageLoad({ progress: progressOn(QA, CALM_BOLD), pendingResume: true });
    timers.fire(); await settle();
    listen.fire("pointerdown"); page.gesture(); await settle();
    timers.advance(400); listen.onclick(); timers.fire(); await settle();
    assert.equal(copies(g, notes, g.curCall()), 1, "held through the unlock");
  }
});

test("a quest that fails to start from Home (storage full) leaves the player on 6/9: the held call plays there, once", async () => {
  const { g, timers, notes, home, played, page } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  g.openPkg(QA, CALM_BOLD); home.onclick(); timers.fire(); await settle();
  assert.deepEqual(notes, [], "held behind Home");
  g.saveQuestRuns = () => false;                      // the store refuses the run
  const rng = g.questRng; g.questRng = () => rng("fixture-4");
  g.leaveHome();                                      // what Home's quest row does first…
  assert.equal(g.startQuestRun("firefly-crossing").code, "store-failed");   // …then the run fails to start
  assert.equal(g.levelIdx, CALM_BOLD); void page;
  timers.fire(); await settle();
  onceRunning(g, notes, g.curCall());
});

test("the page has been clicked but its clock never started (a reload, then Home → a melody level): the opening plays once", async () => {
  // A reload on 6/9 made the audio context, suspended, and dropped 6/9's call. The player then clicks through Home —
  // a gesture, but nothing resumes the clock — and opens Garden Basics 5/13: a deliberate entry, so its echo plays.
  const { g, page, timers, notes, home } = pageLoad({ progress: progressOn(QA, CALM_BOLD) });
  timers.fire(); await settle();
  page.gesture(); home.onclick(); g.openPkg(ECHO_PKG, ECHO_LVL); timers.fire(); await settle();
  assert.equal(copies(g, notes, g.curStage().echo), 1);
  assert.equal(page.contexts[0].state, "running");
});

test("…and the same in a browser without navigator.userActivation: the entry the player chose plays once", async () => {
  const { g, page, timers, notes, home } = pageLoad({ progress: progressOn(QA, CALM_BOLD), noUserActivation: true });
  timers.fire(); await settle();
  page.gesture(); home.onclick(); g.openPkg(ECHO_PKG, ECHO_LVL); timers.fire(); await settle();
  assert.equal(copies(g, notes, g.curStage().echo), 1);
});

test("the pause runs from leaving Home: nothing 50 ms after Close, and a Listen then is the only copy", async () => {
  const { g, timers, notes, home, homeclose, listen, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  g.openPkg(QA, CALM_BOLD); home.onclick(); timers.fire(); await settle();   // held behind Home
  timers.advance(1000); assert.deepEqual(notes, []);
  homeclose.onclick(); timers.advance(50);
  assert.deepEqual(notes, [], "nothing 50 ms after Close");
  listen.onclick(); timers.fire(); await settle();
  assert.equal(copies(g, notes, g.curCall()), 1, "Listen's copy only");
});

test("a power card's reveal (Call the Band's) left over when a cloud load draws 6/9: no transport on the new field, the call once", async () => {
  const { g, timers, notes, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  openOn(g, "intro", 2); g.renderLevel();
  g.pendingReveal = g.currentLevel().reveal; assert.equal(typeof g.pendingReveal, "function", "Call the Band has a reveal");
  g.closePow();                                       // its 350 ms reveal is queued…
  openOn(g, QA, CALM_BOLD); g.renderLevel();          // …and the cloud draws 6/9, the call on its field
  let started = 0; const real = g.start; g.start = o => { started++; real(o); };
  timers.fire(); await settle(); g.stop();
  assert.equal(started, 0, "the old level's reveal does not start the transport here");
  onceRunning(g, notes, g.curCall());
});

test("a context too old to report a state: a call held behind Home plays once when Home closes", async () => {
  const { g, page, timers, notes, home, homeclose, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  delete page.contexts[0].state;
  g.openPkg(QA, CALM_BOLD); home.onclick(); timers.fire(); await settle();
  assert.deepEqual(notes, []);
  homeclose.onclick(); timers.fire(); await settle();
  assert.equal(copies(g, notes, g.curCall()), 1);
});

test("the pause after Close, 200 ms in: a redraw keeps its deadline; a Next moves it to the new step's; the Studio drops it", async () => {
  for (const then of ["redraw", "next", "studio"]) {
    const { g, timers, notes, next, home, homeclose, played } = pageLoad({ progress: progressOn("intro", 0) });
    await played();
    g.openPkg(QA, CALM_BOLD); home.onclick(); timers.fire();   // held behind Home
    homeclose.onclick();                                         // its 350 ms pause starts
    timers.advance(200);
    if (then === "redraw") g.renderLevel(); else if (then === "next") next.onclick(); else g.openStudio();
    timers.advance(150); await settle();
    if (then === "redraw") { onceRunning(g, notes, g.curCall()); continue; }
    assert.deepEqual(notes, [], `${then}: nothing at the first deadline`);
    timers.advance(200); await settle();
    if (then === "next") { assert.equal(g.lessonStepIdx, 1); onceRunning(g, notes, g.curCall()); }
    else assert.deepEqual(notes, [], "the Studio: nothing");
  }
});

test("a reload on 6/9 (silent), then the player finishes step 1 and presses Next, then Next level: each opening once", async () => {
  const { g, timers, notes, next, play, tap } = pageLoad({ progress: progressOn(QA, CALM_BOLD) });
  timers.fire(); tap(); await settle(); timers.fire(); await settle();
  assert.deepEqual(notes, [], "the reload: silent");
  finishStep(g, next, notes, play); next.onclick(); timers.fire(); await settle();
  assert.equal(g.lessonStepIdx, 1);
  onceRunning(g, notes, g.curCall());
  finishStep(g, next, notes, play); next.onclick(); timers.fire(); await settle();
  assert.equal(g.levelIdx, CALM_BOLD + 1);
  onceRunning(g, notes, g.curCall());
});

test("a fresh visitor signs in from the landing screen, and the account is on 6/9: the call once (the sign-in is the player's)", async () => {
  const { g, timers, notes, tap } = pageLoad();
  timers.fire(); tap(); await settle();                  // the landing screen; typing and Sign in are gestures
  await playerSignIn(g, progressOn(QA, CALM_BOLD, { updatedAt: 2 }));
  assert.equal(g.levelIdx, CALM_BOLD);
  timers.fire(); await settle();
  onceRunning(g, notes, g.curCall());
});

test("a reload on Question & Answer 3/9 (silent), then Next level onto 4/9: its call once", async () => {
  const { g, timers, notes, next, tap } = pageLoad({ progress: progressOn(QA, 2) });
  timers.fire(); tap(); await settle(); timers.fire(); await settle();
  assert.deepEqual(notes, [], "the reload: silent");
  next.onclick();                                         // (forced: 3/9's goals are not met — the handler alone)
  assert.equal(g.levelIdx, 3);
  timers.fire(); await settle();
  onceRunning(g, notes, g.curCall());
});

// ---- Round 4 of GPT's PR review ------------------------------------------------------------------------------------

test("a slow sign-in from the landing screen's form, its activation expired before the cloud answers, no further gesture: the call once, on a running clock", async () => {
  for (const pendingResume of [false, true]) {
    const { g, page, timers, notes, landingSignIn } = pageLoad({ pendingResume });
    timers.fire(); await settle();                        // the landing screen: audio untouched
    assert.ok(!g.actx, "no audio before the sign-in");
    const pull = deferred(); accountAnswers(g, null, pull.promise);
    landingSignIn();                                      // the Sign in click...
    page.expire(); await settle();                        // ...whose activation has run out by the first await (WebKit; a slow sign-in)
    pull.resolve(progressOn(QA, CALM_BOLD, { updatedAt: 2 })); await settle();
    assert.equal(g.levelIdx, CALM_BOLD, "the account's level");
    timers.fire(); await settle();
    onceRunning(g, notes, g.curCall());                   // one whole call, every note booked while running
    timers.advance(1000); timers.fire(); await settle();
    onceRunning(g, notes, g.curCall());
  }
});

test("a sign-in whose own click could not start the clock: nothing on the frozen clock; Listen once, a later tap nothing", async () => {
  for (const later of ["Listen", "a tap"]) {
    const { g, page, timers, notes, listen, tap } = pageLoad({ pendingResume: true });
    timers.fire(); await settle();                        // the landing screen: no audio yet
    const pull = deferred();
    const done = playerSignIn(g, null, { pull: pull.promise });   // a submit with no activation behind it
    await settle();
    pull.resolve(progressOn(QA, CALM_BOLD, { updatedAt: 2 })); assert.equal((await done).ok, true); await settle();
    assert.equal(g.levelIdx, CALM_BOLD);
    timers.fire(); await settle();
    assert.deepEqual(notes, [], "nothing booked on a clock that is not running");
    timers.advance(1000);                                 // the player looks for a second
    if (later === "Listen") {
      listen.fire("pointerdown"); page.gesture(); listen.onclick(); await settle();
      assert.equal(copies(g, notes, g.curCall()), 1, "Listen's copy only");
    } else {
      tap(); await settle(); timers.fire(); await settle();
      assert.deepEqual(notes, [], "a tap a second later does not bring the call");
    }
  }
});

test("D12: a signed-in reload, the player opens a melody level from Home, and the account's progress lands on another melody stage before its deadline: only the new stage's opening, once", async () => {
  const { g, timers, notes, cloud, tap, home } = pageLoad({ progress: progressOn(QA, CALM_BOLD), session: true });
  await settle(); timers.fire();
  tap(); await settle(); timers.fire(); await settle();
  assert.deepEqual(notes, [], "the reload: silent");
  home.onclick(); g.openPkg(QA, CALM_BOLD); await settle();   // the player's own navigation: 6/9's call is pending
  cloud.resolve(progressOn(ECHO_PKG, ECHO_LVL, { updatedAt: 2 })); await settle();   // the account lands, inside the 350 ms
  assert.equal(g.levelIdx, ECHO_LVL, "the account's level");
  timers.fire(); await settle();
  onceRunning(g, notes, g.curStage().echo);               // the echo once, and not a note of 6/9's call
  timers.advance(1000); timers.fire(); await settle();
  onceRunning(g, notes, g.curStage().echo);
});

test("a sign-in through Home onto the stage a reload silenced: the call once after Close; already heard: still once", async () => {
  {
    const { g, timers, notes, home, homeclose, tap } = pageLoad({ progress: progressOn(QA, CALM_BOLD) });
    timers.fire(); tap(); await settle(); timers.fire(); await settle();
    assert.deepEqual(notes, [], "the reload: silent");
    home.onclick();
    await playerSignIn(g, progressOn(QA, CALM_BOLD, { updatedAt: 2 }));
    timers.fire(); await settle();
    assert.deepEqual(notes, [], "held behind Home");
    homeclose.onclick(); timers.fire(); await settle();
    onceRunning(g, notes, g.curCall());
  }
  {
    const { g, timers, notes, home, homeclose, played } = pageLoad({ progress: progressOn("intro", 0) });
    await played();
    g.openPkg(QA, CALM_BOLD); timers.fire(); await settle();
    home.onclick();
    await playerSignIn(g, progressOn(QA, CALM_BOLD, { updatedAt: 2 }));
    homeclose.onclick(); timers.fire(); await settle();
    onceRunning(g, notes, g.curCall());                   // heard before the sign-in: not again
  }
});

test("a keyboard Listen (Space down at 340 ms, the click on release at 370 ms): one call", async () => {
  const { g, timers, notes, listen, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  g.openPkg(QA, CALM_BOLD);
  timers.advance(340); listen.fire("keydown", { key: " " }); timers.advance(30); listen.onclick(); timers.fire(); await settle();
  assert.equal(copies(g, notes, g.curCall()), 1);
});

test("a right-click on Listen is no Listen: the opening still plays, once", async () => {
  const { g, timers, notes, listen, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  g.openPkg(QA, CALM_BOLD);
  timers.advance(100); listen.fire("pointerdown", { button: 2 }); timers.fire(); await settle();
  onceRunning(g, notes, g.curCall());
});

test("a sign-in through Home lands on another melody stage, and Close comes 340 ms later: the pause runs from Close", async () => {
  const { g, timers, notes, home, homeclose, listen, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  home.onclick();
  await playerSignIn(g, progressOn(QA, CALM_BOLD, { updatedAt: 2 }));
  timers.advance(340); homeclose.onclick(); timers.advance(50); await settle();
  assert.deepEqual(notes, [], "nothing 50 ms after Close");
  listen.onclick(); timers.fire(); await settle();
  assert.equal(copies(g, notes, g.curCall()), 1, "Listen's copy only");
});

test("a reload silences 6/9, the player continues it from Home (heard), then signs in onto 6/9 again: still once", async () => {
  const { g, timers, notes, home, homeclose, tap } = pageLoad({ progress: progressOn(QA, CALM_BOLD) });
  timers.fire(); tap(); await settle(); timers.fire(); await settle();
  home.onclick(); g.openPkg(QA, CALM_BOLD); timers.fire(); await settle();
  onceRunning(g, notes, g.curCall());
  home.onclick();
  await playerSignIn(g, progressOn(QA, CALM_BOLD, { updatedAt: 2 }));
  homeclose.onclick(); timers.fire(); await settle();
  onceRunning(g, notes, g.curCall());
});

test("a context made before any gesture (suspended), then the player opens a melody level: resume() starts it, the echo once", async () => {
  const { g, page, timers, notes, home } = pageLoad({ progress: progressOn(QA, CALM_BOLD) });
  g.initAudio(); assert.equal(page.contexts[0].state, "suspended");   // e.g. a sound made ready at load
  timers.fire(); await settle();
  page.gesture(); home.onclick(); g.openPkg(ECHO_PKG, ECHO_LVL); timers.fire(); await settle();
  onceRunning(g, notes, g.curStage().echo);
});

test("…and Home opened in the same moment the clock starts: held behind Home, once after Close", async () => {
  const { g, page, timers, notes, home, homeclose } = pageLoad({ progress: progressOn(QA, CALM_BOLD) });
  g.initAudio();
  timers.fire(); await settle();
  page.gesture(); home.onclick(); g.openPkg(ECHO_PKG, ECHO_LVL);
  timers.fire(); home.onclick(); await settle();            // the clock's "running" arrives with Home up
  assert.deepEqual(notes, [], "nothing behind Home");
  homeclose.onclick(); timers.fire(); await settle();
  onceRunning(g, notes, g.curStage().echo);
});

// ---- TUN-132: the last timing gaps (GPT's round 5 on PR #178) ---------------------------------------------------

/**
 * A deliberate entry onto 6/9 whose click's activation runs out before its deadline (WebKit; a slow device): at
 * 350 ms the clock is still suspended, its resume() refused (or left pending), and the half-second wait begins —
 * until 850 ms. `suspendedNav` stops just after the entry (the deadline still to come); `suspendedEntry` goes on to
 * the deadline. `clockStarts()` is a later gesture that starts the clock: its "running" arrives at the next settle.
 */
async function suspendedNav(pendingResume) {
  const t = pageLoad({ progress: progressOn("intro", 0), pendingResume });
  t.timers.fire(); await settle();
  t.page.gesture(); t.home.onclick(); t.g.openPkg(QA, CALM_BOLD); t.page.expire();
  t.clockStarts = () => { t.page.gesture(); t.g.actx.resume(); };
  return t;
}
async function suspendedEntry(pendingResume) {
  const t = await suspendedNav(pendingResume);
  t.timers.advance(350); await settle();
  assert.equal(t.page.contexts[0].state, "suspended", "the deadline found the clock suspended");
  assert.deepEqual(t.notes, [], "nothing booked on the frozen clock");
  return t;
}
const realTurn = () => new Promise(r => setTimeout(r, 5));   // one real task later: past a setTimeout(fn) the game set
/** A Space press that went nowhere, with a phrase kept aside: nothing at once, nothing at +349 ms, then `check()` at
 *  +350 ms — the pause a ▶ Play click that took the focus has to spend it (PR review round 1). */
async function afterPause(timers, notes, check) {
  await settle(); assert.deepEqual(notes, [], "nothing at the press's end");
  timers.advance(349); await settle(); assert.deepEqual(notes, [], "nothing before the pause ends");
  timers.advance(1); await settle(); check();
}

// M1

test("TUN-132 M1: a reload on 6/9 (silent), 🔊 Listen (heard), then a sign-in through Home onto 6/9: still one call after Close", async () => {
  const { g, timers, notes, listen, home, homeclose, tap } = pageLoad({ progress: progressOn(QA, CALM_BOLD) });
  timers.fire(); tap(); await settle(); timers.fire(); await settle();
  assert.deepEqual(notes, [], "the reload: silent");
  listen.fire("pointerdown"); listen.onclick(); await settle();
  assert.equal(copies(g, notes, g.curCall()), 1, "Listen's copy");
  home.onclick();
  await playerSignIn(g, progressOn(QA, CALM_BOLD, { updatedAt: 2 }));
  homeclose.onclick(); timers.fire(); await settle();
  assert.equal(copies(g, notes, g.curCall()), 1, "heard through Listen: the sign-in does not bring it again");
});

test("TUN-132 M1: …and the same with ▶ Play instead of Listen (the field plays the call): no automatic copy after Close", async () => {
  const { g, timers, notes, play, home, homeclose, tap } = pageLoad({ progress: progressOn(QA, CALM_BOLD) });
  timers.fire(); tap(); await settle(); timers.fire(); await settle();
  assert.deepEqual(notes, [], "the reload: silent");
  const phrases = []; const real = g.playPhrase; g.playPhrase = n => { phrases.push(n); real(n); };
  play.onclick(); play.onclick();                       // ▶ and ■: the field, call and all
  home.onclick();
  await playerSignIn(g, progressOn(QA, CALM_BOLD, { updatedAt: 2 }));
  homeclose.onclick(); timers.fire(); await settle();
  assert.deepEqual(phrases, [], "spent by ▶ Play: the sign-in does not bring it");
});

test("TUN-132 M1: a reload on 6/9, a pointer press on Listen that brings no click (dragged off), then a sign-in onto 6/9: the call once after Close", async () => {
  const { g, timers, notes, listen, home, homeclose, tap } = pageLoad({ progress: progressOn(QA, CALM_BOLD) });
  timers.fire(); tap(); await settle(); timers.fire(); await settle();
  listen.fire("pointerdown"); await settle();          // …and released off the button: no click
  assert.deepEqual(notes, [], "nothing heard");
  home.onclick();
  await playerSignIn(g, progressOn(QA, CALM_BOLD, { updatedAt: 2 }));
  homeclose.onclick(); timers.fire(); await settle();
  onceRunning(g, notes, g.curCall());
});

// M3

test("TUN-132 M3: the half-second wait runs out, then 🏠 Home, and the clock starts behind it (or Close starts it): nothing after Close", async () => {
  for (const [label, pendingResume] of RESUME_MODES) {
    for (const how of ["running behind Home", "no running before Close"]) {
      const { timers, notes, home, homeclose, page, clockStarts } = await suspendedEntry(pendingResume);
      timers.advance(600);                              // 950 ms: the wait ran out at 850
      home.onclick();
      if (how === "running behind Home") { clockStarts(); await settle(); }
      page.gesture(); homeclose.onclick();              // Close: a click
      await settle(); timers.fire(); await settle(); timers.advance(1000); await settle();
      assert.deepEqual(notes, [], `${label}, ${how}: an expired opening is not revived by Home`);
    }
  }
});

test("TUN-132 M3: the clock starts behind 🏠 Home inside the half-second, and Home stays up 2 s: the call once after Close", async () => {
  for (const [label, pendingResume] of RESUME_MODES) {
    const { g, timers, notes, home, homeclose, clockStarts } = await suspendedEntry(pendingResume);
    timers.advance(100); home.onclick(); clockStarts(); await settle();
    assert.deepEqual(notes, [], `${label}: nothing behind Home`);
    timers.advance(2000);
    homeclose.onclick(); timers.fire(); await settle();
    onceRunning(g, notes, g.curCall());
  }
});

// M4

test("TUN-132 M4: an interruption that begins inside the half-second wait, recovered after it: nothing during it, the call once after", async () => {
  for (const [label, pendingResume] of RESUME_MODES) {
    const { g, page, timers, notes } = await suspendedEntry(pendingResume);
    timers.advance(200); page.contexts[0].interrupt(); await settle();
    timers.advance(800); await settle();                // past the half-second
    assert.deepEqual(notes, [], `${label}: nothing booked during the interruption`);
    page.contexts[0].recover(); await settle(); timers.fire(); await settle();
    onceRunning(g, notes, g.curCall());
  }
});

test("TUN-132 M4: …but an interruption that begins after the half-second ran out does not bring the call back", async () => {
  for (const [label, pendingResume] of RESUME_MODES) {
    const { page, timers, notes } = await suspendedEntry(pendingResume);
    timers.advance(600); page.contexts[0].interrupt(); await settle();
    timers.advance(400); page.contexts[0].recover(); await settle(); timers.fire(); await settle();
    assert.deepEqual(notes, [], `${label}: dropped, and stays dropped`);
  }
});

// L1 — a Space press on Listen defers the booking; the click spends it; a press that goes nowhere books it then

test("TUN-132 L1: Space on Listen, then focus moves away (no click): before the deadline the timer keeps its time; after it, the call once after the pause", async () => {
  {   // Space at 340 ms, blur at 345 ms: nothing was kept aside, and the call comes at its own 350 ms
    const { g, timers, notes, listen, played } = pageLoad({ progress: progressOn("intro", 0) });
    await played();
    g.openPkg(QA, CALM_BOLD);
    timers.advance(340); listen.fire("keydown", { key: " " }); timers.advance(5); listen.fire("blur");
    timers.advance(6); await settle();
    onceRunning(g, notes, g.curCall());
  }
  {   // Space at 340 ms, the deadline passes with the key down (kept aside), blur at 440 ms: the call 350 ms later, once
    const { g, timers, notes, listen, played } = pageLoad({ progress: progressOn("intro", 0) });
    await played();
    g.openPkg(QA, CALM_BOLD);
    timers.advance(340); listen.fire("keydown", { key: " " }); timers.advance(100); await settle();
    assert.deepEqual(notes, [], "nothing while the key is down");
    listen.fire("blur"); listen.fire("keyup", { key: " " });
    await afterPause(timers, notes, () => onceRunning(g, notes, g.curCall()));
    await realTurn(); timers.fire(); await settle();
    onceRunning(g, notes, g.curCall());
  }
});

test("TUN-132 L1: Space down and up on Listen, and the browser sends no click (focus stays): the call once", async () => {
  const { g, timers, notes, listen, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  g.openPkg(QA, CALM_BOLD);
  timers.advance(340); listen.fire("keydown", { key: " " }); timers.advance(100); await settle();
  listen.fire("keyup", { key: " " }); await realTurn();
  await afterPause(timers, notes, () => onceRunning(g, notes, g.curCall()));
});

test("TUN-132 L1: a completed Space press (down, up and its click) books Listen's copy only, and leaves nothing held: the next entry's opening plays", async () => {
  const { g, timers, notes, listen, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  g.openPkg(QA, CALM_BOLD);
  timers.advance(340); listen.fire("keydown", { key: " " }); timers.advance(30);
  listen.fire("keyup", { key: " " }); listen.onclick(); await realTurn(); timers.fire(); await settle();
  assert.equal(copies(g, notes, g.curCall()), 1, "Listen's copy only");
  notes.length = 0;
  g.openPkg(ECHO_PKG, ECHO_LVL); timers.fire(); await settle();   // no blur in between
  onceRunning(g, notes, g.curStage().echo);
});

test("TUN-132 L1: a key press on Listen, then a cloud redraw onto another melody stage past its deadline, then the click: Listen's copy only", async () => {
  const { g, timers, notes, listen, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  g.openPkg(QA, CALM_BOLD);
  timers.advance(100); listen.fire("keydown", { key: " " });
  openOn(g, ECHO_PKG, ECHO_LVL); g.renderLevel();        // a draw the player did not make, mid-press: its deadline at 450 ms
  timers.advance(400); await settle();
  assert.deepEqual(notes, [], "kept aside while the key is down");
  listen.onclick(); timers.fire(); await settle();
  assert.equal(copies(g, notes, g.curStage().echo), 1, "Listen's copy only, the new stage's");
});

test("TUN-132 L1: Space down while a suspended wait is live, the clock still frozen: blur changes nothing — the half-second still decides", async () => {
  for (const [label, pendingResume] of RESUME_MODES) {
    {   // Space at 450 ms, blur at 500 ms, the clock starts at 600 ms (in time): once
      const { g, timers, notes, listen, clockStarts } = await suspendedEntry(pendingResume);
      timers.advance(100); listen.fire("keydown", { key: " " }); timers.advance(50); listen.fire("blur"); await settle();
      assert.deepEqual(notes, [], `${label}: nothing on the frozen clock`);
      timers.advance(100); clockStarts(); await settle();
      onceRunning(g, notes, g.curCall());
    }
    {   // Space at 700 ms, blur at 800 ms, the clock starts at 1200 ms (late): nothing
      const { timers, notes, listen, clockStarts } = await suspendedEntry(pendingResume);
      timers.advance(350); listen.fire("keydown", { key: " " }); timers.advance(100); listen.fire("blur");
      timers.advance(400); await settle(); timers.fire(); await settle();
      clockStarts(); await settle(); timers.fire(); await settle();
      assert.deepEqual(notes, [], `${label}: the blur did not give it a second half-second`);
    }
    {   // Space at 450 ms, blur at 1000 ms with no running at all: nothing, then or later
      const { timers, notes, listen, clockStarts } = await suspendedEntry(pendingResume);
      timers.advance(100); listen.fire("keydown", { key: " " }); timers.advance(550); listen.fire("blur");
      await settle(); timers.fire(); await settle(); clockStarts(); await settle(); timers.fire(); await settle();
      assert.deepEqual(notes, [], `${label}: expired, and the blur does not revive it`);
    }
  }
});

test("TUN-132 L1: Space down while the clock starts in time (a suspended wait): the click gives Listen's copy only; a blur well after the half-second still gives the call once", async () => {
  for (const [label, pendingResume] of RESUME_MODES) {
    for (const ends of ["click", "blur"]) {
      const { g, timers, notes, listen, clockStarts } = await suspendedEntry(pendingResume);
      timers.advance(100); listen.fire("keydown", { key: " " }); clockStarts(); await settle();
      assert.deepEqual(notes, [], `${label}: kept aside while the key is down`);
      timers.advance(500);                              // 950 ms: past the half-second, but the call earned its booking at 450
      if (ends === "click") { listen.onclick(); timers.fire(); await settle();
        assert.equal(copies(g, notes, g.curCall()), 1, `${label}: Listen's copy only`); }
      else { listen.fire("blur"); await afterPause(timers, notes, () => onceRunning(g, notes, g.curCall())); }
    }
  }
});

test("TUN-132 L1: Space down just before a deadline that finds the clock suspended: the wait and its resume() go on as usual; kept aside when it runs", async () => {
  for (const [label, pendingResume] of RESUME_MODES) {
    for (const ends of ["click", "blur"]) {
      const { g, page, timers, notes, listen, clockStarts } = await suspendedNav(pendingResume);
      timers.advance(340); listen.fire("keydown", { key: " " }); timers.advance(10); await settle();
      assert.equal(page.contexts[0].state, "suspended"); assert.deepEqual(notes, [], `${label}: nothing on the frozen clock`);
      timers.advance(50); clockStarts(); await settle();
      assert.deepEqual(notes, [], `${label}: kept aside while the key is down`);
      if (ends === "click") { listen.onclick(); timers.fire(); await settle();
        assert.equal(copies(g, notes, g.curCall()), 1, `${label}: Listen's copy only`); }
      else { listen.fire("blur"); await afterPause(timers, notes, () => onceRunning(g, notes, g.curCall())); }
    }
  }
});

test("TUN-132 L1: an interruption inside the wait, recovered while Space is down: nothing through the recovery; then Listen's copy, or the call once on blur", async () => {
  for (const [label, pendingResume] of RESUME_MODES) {
    for (const ends of ["click", "blur"]) {
      const { g, page, timers, notes, listen } = await suspendedEntry(pendingResume);
      timers.advance(100); listen.fire("keydown", { key: " " });
      timers.advance(100); page.contexts[0].interrupt(); await settle();
      timers.advance(1000); page.contexts[0].recover(); await settle();
      assert.deepEqual(notes, [], `${label}: nothing through the interruption and its recovery`);
      if (ends === "click") { listen.onclick(); timers.fire(); await settle();
        assert.equal(copies(g, notes, g.curCall()), 1, `${label}: Listen's copy only`); }
      else { listen.fire("blur"); await afterPause(timers, notes, () => onceRunning(g, notes, g.curCall())); }
    }
  }
});

test("TUN-132 L1: Space down, then a primary pointer press on Listen (held down), then blur: the blur plays nothing while the pointer is still down", async () => {
  const { timers, notes, listen, played, g } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  g.openPkg(QA, CALM_BOLD);
  timers.advance(340); listen.fire("keydown", { key: " " }); timers.advance(30);   // kept aside at 350
  listen.fire("pointerdown"); listen.fire("blur"); await settle(); timers.fire(); await settle();
  assert.deepEqual(notes, []);
});

test("TUN-132 L1: Space down on Listen while 🏠 Home comes up over the deadline, then blur: nothing through the blur; once after Close's pause", async () => {
  const { g, timers, notes, listen, home, homeclose, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  g.openPkg(QA, CALM_BOLD);
  timers.advance(340); listen.fire("keydown", { key: " " }); home.onclick(); timers.advance(100);
  listen.fire("blur"); await settle(); timers.advance(1000); await settle();
  assert.deepEqual(notes, [], "held behind Home, through the blur");
  homeclose.onclick(); timers.advance(300); await settle();
  assert.deepEqual(notes, [], "the pause after Close");
  timers.fire(); await settle();
  onceRunning(g, notes, g.curCall());
});

// L2

test("TUN-132 L2: boot's session lookup held, a sign-in through Home's guest form, the lookup and the restore answer (on 6/9) while it authenticates, then it fails: the sign-in dropped the restore, and the reload stays silent after Close", async () => {
  const { g, timers, notes, cloud, tap, home, homeclose, releaseLookup } = pageLoad({ progress: progressOn(QA, CALM_BOLD), session: true, holdLookup: true });
  await settle(); timers.fire(); tap(); await settle(); timers.fire(); await settle();
  assert.deepEqual(notes, [], "the reload: silent");
  assert.equal(g.cloudOn, false, "Home shows the guest row: boot's lookup has not answered");
  home.onclick();
  const auth = deferred(); g.renderAuth = () => {};
  g.cogSignIn = () => auth.promise.then(() => { throw Object.assign(new Error("no"), { code: "NotAuthorizedException" }); });
  const r = g.signInWith("brave-otter-42", "acorn map tulip wren");   // authentication held
  await settle();
  releaseLookup(); cloud.resolve(progressOn(QA, CALM_BOLD, { updatedAt: 2 })); await settle();   // boot's restore goes on
  timers.fire(); await settle();
  auth.resolve(); assert.equal((await r).ok, false, "the sign-in failed"); await settle();
  homeclose.onclick(); timers.fire(); await settle(); timers.advance(1000); await settle();
  assert.deepEqual(notes, [], "the reload stays silent");
});

// The two missing tests (Low)

test("TUN-132 (Low): 🔊 Listen during a live half-second wait, the clock's running between the press and the click: one phrase", async () => {
  for (const [label, pendingResume] of RESUME_MODES) {
    const { g, timers, notes, listen, page } = await suspendedEntry(pendingResume);
    timers.advance(100);
    listen.fire("pointerdown"); page.gesture(); g.actx.resume(); await settle();   // the press starts the clock
    assert.equal(page.contexts[0].state, "running");
    assert.deepEqual(notes, [], `${label}: nothing before the click`);
    timers.advance(30); listen.onclick(); timers.fire(); await settle(); timers.advance(1000); await settle();
    onceRunning(g, notes, g.curCall());
  }
});

test("TUN-132 (Low): Enter on Listen just before 350 ms (its click on keydown): the phrase at the click, and still one past the deadline", async () => {
  const { g, timers, notes, listen, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  g.openPkg(QA, CALM_BOLD);
  timers.advance(340); listen.fire("keydown", { key: "Enter" }); listen.onclick();
  assert.equal(copies(g, notes, g.curCall()), 1, "the phrase at the click");
  timers.advance(100); timers.fire(); await settle();
  assert.equal(copies(g, notes, g.curCall()), 1, "still one");
});

// ---- TUN-132: GPT's test pass ----

for (const [mode, pendingResume] of RESUME_MODES) {
  const freshEntry = async () => {
    const t = pageLoad({ progress: progressOn("intro", 0), pendingResume });
    await t.played();
    t.g.openPkg(QA, CALM_BOLD);
    return t;
  };
  const key = (listen, type) => listen.fire(type, { key: " " });
  const check = (name, run) => test(`TUN-132 (GPT) ${name} [${mode}]`, run);

  check("a previous Space keyup task releases a second press across a redraw", async () => {
    const { g, listen, timers, notes } = await freshEntry();
    key(listen, "keydown"); key(listen, "keyup"); listen.onclick();
    onceRunning(g, notes, g.curCall());            // the first press completed normally
    notes.length = 0;
    key(listen, "keydown");                        // queued input wins the race with the first release's task
    await realTurn();
    openOn(g, ECHO_PKG, ECHO_LVL); g.renderLevel();
    timers.advance(350);
    const beforeRelease = copies(g, notes, g.curStage().echo);
    key(listen, "keyup"); listen.onclick(); await realTurn();
    assert.deepEqual([beforeRelease, copies(g, notes, g.curStage().echo)], [0, 1],
      "second press: zero at the destination deadline, one after its click");
  });

  check("Close skips its fresh pause when Space already withheld a ready call", async () => {
    const { g, listen, home, homeclose, timers, notes } = await freshEntry();
    key(listen, "keydown"); timers.advance(350);   // ready before Home, unlike a deadline behind Home
    home.onclick(); timers.advance(1000);
    assert.deepEqual(notes, []);
    // The overlay handlers don't move focus. Exercise Close before Listen receives blur/key cleanup.
    homeclose.onclick(); timers.advance(1); listen.fire("blur");
    const afterBlur = copies(g, notes, g.curCall());
    timers.advance(348); const beforeDeadline = copies(g, notes, g.curCall());
    timers.advance(1);
    assert.deepEqual([afterBlur, beforeDeadline, copies(g, notes, g.curCall())], [0, 0, 1],
      "no bookings at Close +1 or +349; one call at +350");
  });

  check("Space abandonment at the 500 ms cutoff loses a timely recovery or revives a late one", async () => {
    for (const delay of [500, 501]) {
      for (const state of ["running", "interrupted"]) {
        const { g, page, listen, clockStarts, timers, notes } = await suspendedEntry(pendingResume);
        key(listen, "keydown"); timers.advance(delay);
        if (state === "running") clockStarts(); else page.contexts[0].interrupt();
        await settle(); timers.advance(1000);
        assert.deepEqual(notes, [], `${state} at +${delay}: silence through the hold`);
        listen.fire("blur");
        if (state === "interrupted") {
          assert.deepEqual(notes, [], "abandoning Space cannot end the interruption");
          page.contexts[0].recover();
        }
        await settle(); timers.fire();
        if (delay === 500) onceRunning(g, notes, g.curCall());
        else assert.deepEqual(notes, [], `${state} arrived one millisecond too late`);
      }
    }
  });

  check("Close at the last millisecond of a live wait drops it or grants an expired wait a new entry", async () => {
    for (const delay of [500, 501]) {
      const { g, home, homeclose, clockStarts, timers, notes } = await suspendedEntry(pendingResume);
      timers.advance(100); home.onclick(); timers.advance(delay - 100);
      homeclose.onclick(); clockStarts(); await settle();
      timers.advance(349); assert.deepEqual(notes, [], "even a timely Close owes the whole pause");
      timers.advance(1); await settle();
      if (delay === 500) onceRunning(g, notes, g.curCall()); else assert.deepEqual(notes, []);
    }
  });

  check("the 350 ms timer racing a clickless keyup task loses or duplicates the automatic call", async () => {
    for (const taskFirst of [false, true]) {
      const { g, listen, timers, notes } = await freshEntry();
      key(listen, "keydown"); timers.advance(349); key(listen, "keyup");
      if (taskFirst) await realTurn();
      assert.deepEqual(notes, [], "nothing at 349 ms");
      timers.advance(1);
      assert.equal(copies(g, notes, g.curCall()), taskFirst ? 1 : 0, "at the entry deadline");
      await realTurn(); timers.fire();
      onceRunning(g, notes, g.curCall());
    }
  });

  check("Enter during Space loses the manual click or a same-stage redraw replays it", async () => {
    const { g, listen, timers, notes } = await freshEntry();
    key(listen, "keydown"); timers.advance(350);
    listen.fire("keydown", { key: "Enter" }); listen.onclick();
    onceRunning(g, notes, g.curCall());
    listen.fire("keyup", { key: "Enter" }); g.renderLevel(); timers.fire();
    assert.ok(callOnField(g, g.curCall()), "redraw still places the call");
    listen.fire("blur");                           // Tab away before Space release: no second manual click
    await realTurn(); onceRunning(g, notes, g.curCall());
    g.openPkg(ECHO_PKG, ECHO_LVL); notes.length = 0; timers.advance(350);
    onceRunning(g, notes, g.curStage().echo);
  });

  check("Enter completes Listen but a disarmed Space still holds the next stage past its deadline", async () => {
    const { g, listen, timers, notes } = await freshEntry();
    // Chrome 158: while Space is down, Enter clicks; the eventual Space keyup has no native click.
    key(listen, "keydown"); listen.fire("keydown", { key: "Enter" }); listen.onclick();
    listen.fire("keyup", { key: "Enter" }); onceRunning(g, notes, g.curCall());
    notes.length = 0;
    openOn(g, ECHO_PKG, ECHO_LVL); g.renderLevel();
    timers.advance(350); const atDeadline = copies(g, notes, g.curStage().echo);
    timers.advance(500); key(listen, "keyup"); await realTurn();
    assert.deepEqual([atDeadline, copies(g, notes, g.curStage().echo)], [1, 1],
      "Enter consumed the native activation; the destination echo was due before Space went up");
  });

  check("a redraw hiding Listen leaks its held call or leaves the next package waiting for Space", async () => {
    const { g, listen, timers, notes } = await freshEntry();
    key(listen, "keydown"); timers.advance(350);
    openOn(g, QA, 1); g.renderLevel();             // Q&A 2/9 has no melody
    assert.equal(listen.style.display, "none");
    listen.fire("blur"); timers.fire();            // hidden button loses focus; keyup goes elsewhere
    assert.deepEqual(notes, []);
    g.openPkg(ECHO_PKG, ECHO_LVL); timers.advance(350); await settle();
    onceRunning(g, notes, g.curStage().echo);
  });

  check("Play spends a Space-held call but its cleanup silences the player's Next", async () => {
    const { g, listen, play, next, timers, notes } = await freshEntry();
    key(listen, "keydown"); timers.advance(350);
    const phrases = []; const original = g.playPhrase;
    g.playPhrase = n => { phrases.push(n); original(n); };
    finishStep(g, next, notes, play);              // completes the real goals and shows Next
    key(listen, "keyup"); next.onclick(); await realTurn();
    assert.equal(g.lessonStepIdx, 1);
    timers.advance(349); assert.deepEqual(phrases, [], "no release of step one's call");
    timers.advance(1); assert.equal(phrases.length, 1); onceRunning(g, notes, g.curCall());
  });

  check("a form redraw onto the same stage loses the call withheld by Space behind Home", async () => {
    const { g, listen, timers, notes, home, homeclose } = await freshEntry();
    key(listen, "keydown"); timers.advance(350); home.onclick(); listen.fire("blur");
    const pull = deferred();
    const signedIn = playerSignIn(g, null, { pull: pull.promise }); await settle();
    homeclose.onclick(); timers.advance(700);
    assert.equal(g.homeUp(), true, "the pending form kept Home open");
    pull.resolve(progressOn(QA, CALM_BOLD, { updatedAt: 2 })); assert.equal((await signedIn).ok, true);
    assert.ok(callOnField(g, g.curCall())); assert.deepEqual(notes, [], "still behind Home");
    homeclose.onclick(); timers.advance(349); assert.deepEqual(notes, []);
    timers.advance(1); onceRunning(g, notes, g.curCall());
  });
}

// ---- TUN-132: PR review rounds 1–3 — ▶ Play pressed while Space holds Listen ----

test("TUN-132 rounds 1–3: Space held on Listen, then ▶ Play pressed (its mousedown takes the focus) — clicked: the field's call only, once; dragged off: lost, as on main", async () => {
  for (const [label, pendingResume] of RESUME_MODES) {
    for (const [down, up] of [[345, 355], [400, 410], [400, 751]]) {   // before the deadline; after it; held past a pause
      for (const ends of ["click", "dragged off"]) {
        const what = `${label}, Play down ${down} → up ${up}, ${ends}`;
        const { g, page, timers, notes, listen, play, played } = pageLoad({ progress: progressOn("intro", 0), pendingResume });
        try {   // the transport is stopped however this ends: a failed assertion must not leave it scheduling (GPT, round 5)
          await played();
          g.openPkg(QA, CALM_BOLD);
          const phrases = []; const real = g.playPhrase; g.playPhrase = n => { phrases.push(n); real(n); };
          timers.advance(340); listen.fire("keydown", { key: " " });
          timers.advance(down - 340); play.fire("pointerdown"); listen.fire("blur");   // Play's own press, then the focus moves
          timers.advance(up - down); await settle();
          if (ends === "click") play.onclick();
          await realTurn(); timers.advance(1000); timers.fire(); await settle();
          assert.deepEqual(phrases, [], `${what}: no automatic copy`);
          if (ends === "click") {
            assert.equal(g.playing, true, "▶ started the field");
            page.contexts[0].currentTime = 30; g.pump(); g.stop();   // the transport books the field through its end
            onceRunning(g, notes, g.curCall());               // the field's call: its four notes, once
          } else {
            assert.equal(g.playing, false, "the transport never started");
            assert.deepEqual(notes, [], `${what}: nothing (main loses it too: its Space keydown cancels)`);
          }
        } finally { if (g.playing) g.stop(); }
      }
    }
  }
});

test("TUN-132 round 3: ▶ Play pressed with no Space press on Listen, then dragged off: the opening keeps its own deadline, once", async () => {
  const { g, timers, notes, play, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  g.openPkg(QA, CALM_BOLD);
  timers.advance(200); play.fire("pointerdown"); timers.advance(149); await settle();
  assert.deepEqual(notes, [], "nothing before 350 ms");
  timers.advance(1); await settle();
  onceRunning(g, notes, g.curCall());
});

test("TUN-132 round 3: a right-press on ▶ Play while Space holds Listen is no Play: the press ends at the blur, the call once after the pause", async () => {
  const { g, timers, notes, listen, play, played } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  g.openPkg(QA, CALM_BOLD);
  timers.advance(340); listen.fire("keydown", { key: " " }); timers.advance(60);   // kept aside at 350
  play.fire("pointerdown", { button: 2 }); listen.fire("blur");
  await afterPause(timers, notes, () => onceRunning(g, notes, g.curCall()));
});

test("TUN-132 round 3 (GPT's sequences, no carry left to go wrong): a mouse press on ▶ Play with no Space down, Tab back, Space, the mouse released: Listen's copy only; a press whose release is lost outside the page holds nothing later", async () => {
  for (const [label, pendingResume] of RESUME_MODES) {
    {   // GPT's Medium 2: mouse down on Play at 50 ms (no Space), Tab back to Listen, Space at 250, mouse up at 300, Space up at 400
      const { g, timers, notes, listen, play, played } = pageLoad({ progress: progressOn("intro", 0), pendingResume });
      await played();
      g.openPkg(QA, CALM_BOLD);
      timers.advance(50); play.fire("pointerdown"); listen.fire("blur");
      timers.advance(200); listen.fire("keydown", { key: " " });   // focus back on Listen (Tab), Space down
      timers.advance(50);                                // the mouse released off Play: no click, nothing the game hears
      timers.advance(100); await settle();
      assert.deepEqual(notes, [], `${label}: kept aside at 350 ms — the Space press is still down`);
      listen.fire("keyup", { key: " " }); listen.onclick(); await realTurn(); timers.fire(); await settle();
      assert.equal(copies(g, notes, g.curCall()), 1, `${label}: Listen's copy only`);
    }
    {   // GPT's Medium 3: Space at 100, Play pressed at 200, the window left at 230 and both released elsewhere; back by keyboard
      const { g, timers, notes, listen, play, played } = pageLoad({ progress: progressOn("intro", 0), pendingResume });
      await played();
      g.openPkg(QA, CALM_BOLD);
      timers.advance(100); listen.fire("keydown", { key: " " });
      timers.advance(100); play.fire("pointerdown"); listen.fire("blur");   // no terminal pointer event ever arrives
      timers.advance(800); notes.length = 0;
      g.openPkg(ECHO_PKG, ECHO_LVL); timers.advance(349); await settle();
      assert.deepEqual(notes, [], `${label}: nothing before the new entry's deadline`);
      timers.advance(1); await settle();
      onceRunning(g, notes, g.curStage().echo);
    }
  }
});

// ---- TUN-132: PR review round 4 (owner's option A) ----

test("TUN-132 round 4: Jam playing, Space held on Listen, then ■ Stop pressed (the same button as ▶): Stop is no Play — the echo still plays once", async () => {
  for (const [label, pendingResume] of RESUME_MODES) {
    for (const [down, up] of [[200, 210], [400, 410]]) {
      const what = `${label}, Stop down ${down} → up ${up}`;
      const { g, timers, listen, play, jam, played, win } = pageLoad({ progress: progressOn("intro", 0), pendingResume });
      await played();
      g.openPkg(ECHO_PKG, ECHO_LVL);
      const phrases = []; const real = g.playPhrase; g.playPhrase = n => { phrases.push(n); real(n); };
      timers.advance(50); jam.onclick(); assert.equal(g.playing, true, "Jam started the transport");
      timers.advance(50); listen.fire("keydown", { key: " " });
      timers.advance(down - 100); win("pointerdown", { target: play }); play.fire("pointerdown"); listen.fire("blur");
      timers.advance(up - down); win("pointerup", { target: play }); play.onclick();   // ■: stops the transport
      assert.equal(g.playing, false, "stopped");
      await realTurn();
      if (down < 350) {                                   // Stop is over before the deadline: the echo at its own 350 ms
        timers.advance(350 - up - 1); await settle(); assert.deepEqual(phrases, [], `${what}: nothing before 350 ms`);
        timers.advance(1); await settle();
      } else {                                            // kept aside at 350 under Space; the blur at 400 gives the pause
        timers.advance(750 - up - 1); await settle(); assert.deepEqual(phrases, [], `${what}: nothing before 750 ms`);
        timers.advance(1); await settle();
      }
      assert.equal(phrases.length, 1, what);
      assert.deepEqual(phrases[0], g.curStage().echo, `${what}: the stage's echo`);
      assert.equal(g.playing, false, "the transport stays stopped");
    }
  }
});

test("TUN-132 round 4: GPT's round-3 sequences with the window's own events delivered — every listener the game registered on the window hears them", async () => {
  for (const [label, pendingResume] of RESUME_MODES) {
    {   // Play down at 50 ms (no Space), Tab back to Listen, Space at 250, the mouse released off Play at 300, Space up at 400
      const { g, timers, notes, listen, play, played, win } = pageLoad({ progress: progressOn("intro", 0), pendingResume });
      await played();
      g.openPkg(QA, CALM_BOLD);
      timers.advance(50); win("pointerdown", { target: play }); play.fire("pointerdown"); listen.fire("blur");
      timers.advance(200); listen.fire("keydown", { key: " " });
      timers.advance(50); win("pointerup", { target: g.document && g.document.body });   // released elsewhere: no click
      await realTurn();                                  // any task the release set runs now, at 300 ms (GPT, round 5)
      timers.advance(50); await settle();
      assert.deepEqual(notes, [], `${label}: nothing at 350 ms — the Space press is still down`);
      timers.advance(50); await settle();
      assert.deepEqual(notes, [], `${label}: nothing before the Space click at 400 ms`);
      listen.fire("keyup", { key: " " }); listen.onclick(); await realTurn(); timers.fire(); await settle();
      assert.equal(copies(g, notes, g.curCall()), 1, `${label}: Listen's copy only`);
    }
    {   // Space at 100, Play down at 200, the window blurs at 230 (both released in another window); back by keyboard
      const { g, timers, notes, listen, play, played, win } = pageLoad({ progress: progressOn("intro", 0), pendingResume });
      await played();
      g.openPkg(QA, CALM_BOLD);
      timers.advance(100); listen.fire("keydown", { key: " " });
      timers.advance(100); win("pointerdown", { target: play }); play.fire("pointerdown"); listen.fire("blur");
      timers.advance(30); win("blur");
      timers.advance(770); notes.length = 0;
      g.openPkg(ECHO_PKG, ECHO_LVL); timers.advance(349); await settle();
      assert.deepEqual(notes, [], `${label}: nothing before the new entry's deadline`);
      timers.advance(1); await settle();
      onceRunning(g, notes, g.curStage().echo);
    }
  }
});

test("TUN-132 round 4: Space held, an early right-press on ▶ Play blurs Listen at 200 ms and is held through 350: the call at its own 350 ms", async () => {
  const { g, timers, notes, listen, play, played, win } = pageLoad({ progress: progressOn("intro", 0) });
  await played();
  g.openPkg(QA, CALM_BOLD);
  timers.advance(100); listen.fire("keydown", { key: " " });
  timers.advance(100); win("pointerdown", { target: play, button: 2 }); play.fire("pointerdown", { button: 2 }); listen.fire("blur");
  timers.advance(149); await settle(); assert.deepEqual(notes, [], "nothing before 350 ms");
  timers.advance(1); await settle();
  onceRunning(g, notes, g.curCall());
  timers.advance(50); win("pointerup", { target: play, button: 2 }); await realTurn(); timers.fire(); await settle();
  onceRunning(g, notes, g.curCall());
});

// ---- TUN-155: a pointer press on Listen defers the opening, as Space does; one that brings no click lets it play ----

for (const [mode, pendingResume] of RESUME_MODES) {
  const check = (name, run) => test(`TUN-155 ${name} [${mode}]`, run);
  /** 6/9 (or `lvl` of `pkg`) entered from Home on a running clock. `at(ms)` moves to that time after the entry; `up()`
   *  releases the pointer (off Listen, or anywhere: the window hears it), a real task included. */
  const entered = async (pkg = QA, lvl = CALM_BOLD) => {
    const t = pageLoad({ progress: progressOn("intro", 0), pendingResume });
    await t.played();
    t.g.openPkg(pkg, lvl);
    return withClock(t); };
  const withClock = t => { let now = 0;
    t.at = async ms => { t.timers.advance(ms - now); now = ms; await settle(); };
    t.up = async (props = {}, type = "pointerup") => { t.win(type, props); await realTurn(); };
    t.silent = why => assert.deepEqual(t.notes, [], why);
    return t; };

  check("pressed on Listen inside the 350 ms, dragged off, released elsewhere (no click): the call once", async () => {
    const t = await entered();
    await t.at(300); t.listen.fire("pointerdown");
    await t.at(600); t.silent("the pointer is still down: kept aside");
    await t.up(); await t.at(949); t.silent("a touch's click could still come");
    await t.at(950); onceRunning(t.g, t.notes, t.g.curCall());
    await t.at(3000); onceRunning(t.g, t.notes, t.g.curCall());
  });

  check("dragged off and released before the deadline (100 → 150 ms): the echo 350 ms after the release, at 500; released at once: at its own 350", async () => {
    for (const [down, release, plays] of [[100, 150, 500], [0, 0, 350]]) {
      const t = await entered(ECHO_PKG, ECHO_LVL);
      await t.at(down); t.listen.fire("pointerdown"); await t.at(release); await t.up();
      await t.at(plays - 1); t.silent(`nothing before ${plays} ms`);
      await t.at(plays); onceRunning(t.g, t.notes, t.g.curStage().echo);
      await t.at(3000); onceRunning(t.g, t.notes, t.g.curStage().echo);
    }
  });

  check("dragged off, then Tab moves the focus off Listen with no Space down (GPT, round 1): the call keeps its time, 350 ms after the release", async () => {
    const t = await entered();
    await t.at(300); t.listen.fire("pointerdown"); await t.at(400); await t.up();
    await t.at(700); t.listen.fire("blur");
    await t.at(749); t.silent("not yet"); await t.at(750); onceRunning(t.g, t.notes, t.g.curCall());
    await t.at(3000); onceRunning(t.g, t.notes, t.g.curCall());
  });

  check("a completed press, inside the 350 ms or across it, its click with the release or late (touch): Listen's copy only", async () => {
    for (const [down, release, click] of [[100, 150, 150], [340, 370, 370], [340, 345, 360], [100, 900, 900], [340, 400, 700]]) {
      const t = await entered(), what = `down ${down}, up ${release}, click ${click}`;
      await t.at(down); t.listen.fire("pointerdown");
      await t.at(release); if (click > release) await t.up(); else t.win("pointerup");
      await t.at(click); t.silent(`${what}: nothing before the click`);
      t.listen.onclick(); onceRunning(t.g, t.notes, t.g.curCall());
      await realTurn(); await t.at(3000); onceRunning(t.g, t.notes, t.g.curCall());
      t.notes.length = 0; t.g.openPkg(ECHO_PKG, ECHO_LVL); await t.at(3350);
      onceRunning(t.g, t.notes, t.g.curStage().echo);   // and nothing is left held for the next entry
    }
  });

  check("a right press on Listen, still down at the deadline: no Listen, the call at its own 350 ms", async () => {
    const t = await entered();
    await t.at(100); t.listen.fire("pointerdown", { button: 2 });
    await t.at(350); onceRunning(t.g, t.notes, t.g.curCall());
    await t.up({ button: 2 }); await t.at(3000); onceRunning(t.g, t.notes, t.g.curCall());
  });

  check("a primary Listen press spanning a cloud move: the destination's echo at the release only (GPT, TUN-132's test pass); dragged off: once, after it", async () => {
    for (const ends of ["click", "dragged off"]) {
      const t = withClock(pageLoad({ progress: progressOn(QA, CALM_BOLD), session: true, pendingResume }));
      await settle(); t.tap(); await settle(); t.home.onclick(); t.g.openPkg(QA, CALM_BOLD);
      await t.at(300); t.listen.fire("pointerdown");
      t.cloud.resolve(progressOn(ECHO_PKG, ECHO_LVL, { updatedAt: 2 })); await settle();
      assert.equal(t.g.levelIdx, ECHO_LVL);
      assert.equal(t.listen.style.display, "", "the same Listen button is still there");
      await t.at(700); t.silent("nothing at the destination's deadline");
      if (ends === "click") { t.win("pointerup"); t.listen.onclick(); onceRunning(t.g, t.notes, t.g.curStage().echo); }   // the click's own copy, at once
      else { await t.up(); await t.at(1049); t.silent("a click could still come"); await t.at(1050); onceRunning(t.g, t.notes, t.g.curStage().echo); }
      await t.at(3000); onceRunning(t.g, t.notes, t.g.curStage().echo);
    }
  });

  check("▶ Play pressed while Space holds Listen, a cloud move during the press (GPT, TUN-132 round 4): the new stage's call once, the field's, on a click; lost if dragged off, as on one stage (D12)", async () => {
    for (const ends of ["click", "dragged off"]) {
      const t = withClock(pageLoad({ progress: progressOn(ECHO_PKG, ECHO_LVL), session: true, pendingResume }));
      try {
        await settle(); t.tap(); await settle(); t.home.onclick(); t.g.openPkg(ECHO_PKG, ECHO_LVL);
        const phrases = []; const real = t.g.playPhrase; t.g.playPhrase = n => { phrases.push(n); real(n); };
        await t.at(100); t.listen.fire("keydown", { key: " " });
        await t.at(200); t.play.fire("pointerdown"); t.listen.fire("blur");
        await t.at(250); t.cloud.resolve(progressOn(QA, CALM_BOLD, { updatedAt: 2 })); await settle();
        assert.equal(t.g.levelIdx, CALM_BOLD);
        await t.at(650); assert.deepEqual(phrases, [], "nothing at the new stage's deadline: Play is still down");
        if (ends === "click") {
          t.win("pointerup"); t.play.onclick(); await t.at(3000);
          assert.deepEqual(phrases, [], "no automatic copy"); assert.equal(t.g.playing, true);
          t.page.contexts[0].currentTime = 30; t.g.pump(); t.g.stop();
          onceRunning(t.g, t.notes, t.g.curCall());
        } else { await t.up(); await t.at(3000); t.silent("lost"); }
      } finally { if (t.g.playing) t.g.stop(); }
    }
  });

  check("▶ Play pressed while Space holds Listen, dragged off and released on the same stage: the opening is lost (the owner, TUN-132 D12)", async () => {
    const t = await entered();
    await t.at(340); t.listen.fire("keydown", { key: " " });
    await t.at(400); t.play.fire("pointerdown"); t.listen.fire("blur");
    await t.at(500); await t.up(); await t.at(3000); t.silent("lost");
  });

  check("two pointers on Listen, one clicks, and a cloud move comes while the other is still down: its click is the new echo's only copy", async () => {
    const t = withClock(pageLoad({ progress: progressOn(QA, CALM_BOLD), session: true, pendingResume }));
    await settle(); t.tap(); await settle(); t.home.onclick(); t.g.openPkg(QA, CALM_BOLD);
    await t.at(300); t.listen.fire("pointerdown"); t.listen.fire("pointerdown", { pointerId: 7 });
    await t.at(320); t.win("pointerup", { pointerId: 7 }); t.listen.onclick(); onceRunning(t.g, t.notes, t.g.curCall());
    t.notes.length = 0; t.cloud.resolve(progressOn(ECHO_PKG, ECHO_LVL, { updatedAt: 2 })); await settle();
    await t.at(1500); t.silent("the first pointer is still down");
    t.win("pointerup"); t.listen.onclick(); onceRunning(t.g, t.notes, t.g.curStage().echo);
    await t.at(3000); onceRunning(t.g, t.notes, t.g.curStage().echo);
  });

  check("another pointer's release or cancel ends nothing: the press still holds, and its click is the only copy", async () => {
    for (const type of ["pointerup", "pointercancel"]) {
      const t = await entered();
      await t.at(300); t.listen.fire("pointerdown");
      await t.at(320); await t.up({ pointerId: 7 }, type);
      await t.at(900); t.silent(`the other pointer's ${type}`);
      t.win("pointerup"); t.listen.onclick(); await t.at(3000);
      onceRunning(t.g, t.notes, t.g.curCall());
    }
  });

  check("two pointers on Listen, one dragged off: the other's click is the only copy", async () => {
    const t = await entered();
    await t.at(300); t.listen.fire("pointerdown"); t.listen.fire("pointerdown", { pointerId: 7 });
    await t.at(330); await t.up({ pointerId: 7 });
    await t.at(900); t.silent("the first is still down");
    t.win("pointerup"); t.listen.onclick(); await t.at(3000);
    onceRunning(t.g, t.notes, t.g.curCall());
  });

  check("dragged off, then the same pointer presses Listen again within 350 ms: the first press's end leaves the second alone", async () => {
    const t = await entered();
    await t.at(300); t.listen.fire("pointerdown"); await t.at(400); await t.up();
    await t.at(600); t.listen.fire("pointerdown");
    await t.at(1000); t.silent("the second press is down");
    t.win("pointerup"); t.listen.onclick(); await t.at(3000);
    onceRunning(t.g, t.notes, t.g.curCall());
  });

  check("the browser cancels the press (it takes the touch for a scroll): the call once", async () => {
    const t = await entered();
    await t.at(300); t.listen.fire("pointerdown"); await t.at(400); await t.up({}, "pointercancel");
    await t.at(3000); onceRunning(t.g, t.notes, t.g.curCall());
  });

  check("dragged off, then ▶ Play within the 350 ms after the release: the field's call only", async () => {
    const t = await entered();
    try {
      const phrases = []; const real = t.g.playPhrase; t.g.playPhrase = n => { phrases.push(n); real(n); };
      await t.at(300); t.listen.fire("pointerdown"); await t.at(400); await t.up();
      await t.at(500); t.play.onclick(); await t.at(3000);
      assert.deepEqual(phrases, []); assert.equal(t.g.playing, true);
      t.page.contexts[0].currentTime = 30; t.g.pump(); t.g.stop(); onceRunning(t.g, t.notes, t.g.curCall());
    } finally { if (t.g.playing) t.g.stop(); }
  });

  check("a release lost outside the page: the window's blur ends the press; so do Home and the player's own navigation", async () => {
    let t = await entered();
    await t.at(300); t.listen.fire("pointerdown"); await t.at(400); await t.up({}, "blur");
    await t.at(3000); onceRunning(t.g, t.notes, t.g.curCall());

    t = await entered();                                  // no blur either: Home opened and closed (by keyboard)
    await t.at(300); t.listen.fire("pointerdown"); await t.at(400); t.home.onclick();
    await t.at(1000); t.silent("behind Home"); t.homeclose.onclick();
    await t.at(1349); t.silent("Close's pause"); await t.at(1350); onceRunning(t.g, t.notes, t.g.curCall());

    t = await entered();                                  // …or on to the next step with Next, Home never up
    finishStep(t.g, t.next, t.notes, t.play); t.listen.fire("pointerdown"); await t.at(1000);
    t.next.onclick(); await t.at(1349); t.silent("Next's own pause");
    await t.at(1350); onceRunning(t.g, t.notes, t.g.curCall());
  });

  // In doubt (the window's blur, leaving Home, the player's navigation), but the button is seen still down.
  for (const [what, doubt] of [
    ["the window loses the focus and gets it back", async t => { await t.at(300); t.win("blur"); }],
    ["🏠 Home opens and closes by keyboard", async t => { await t.at(300); t.home.onclick(); await t.at(390); t.homeclose.onclick(); }]])
    check(`${what} while Listen is still held (GPT, round 1): nothing until the release, then Listen's copy only`, async () => {
      const t = await entered();
      await t.at(200); t.listen.fire("pointerdown"); await doubt(t);
      await t.at(400); t.win("pointermove", { buttons: 1 });
      await t.at(1400); t.silent("still down");
      t.win("pointerup"); t.listen.onclick(); onceRunning(t.g, t.notes, t.g.curCall());
      await t.at(4000); onceRunning(t.g, t.notes, t.g.curCall());
    });

  // …and never seen moving: the opening plays when the doubt runs out, and the click that ends the press adds no copy.
  for (const [what, doubt, plays] of [
    ["🏠 Home opened and closed by keyboard", async t => { await t.at(400); t.listen.fire("blur"); t.home.onclick(); await t.at(1000); t.homeclose.onclick(); }, 1350],
    ["the window lost the focus", async t => { await t.at(300); t.win("blur"); }, 650]])
    check(`${what} with a motionless mouse held on Listen (GPT, round 2): one copy in all; a fresh press then plays again`, async () => {
      const t = await entered(), press = () => { t.win("pointerdown"); t.listen.fire("pointerdown"); }, release = () => { t.win("pointerup"); t.listen.onclick({ pointerId: 1 }); };
      await t.at(200); press(); await doubt(t);
      await t.at(plays); onceRunning(t.g, t.notes, t.g.curCall());
      await t.at(plays + 25); t.win("pointermove", { buttons: 1 });
      await t.at(plays + 50); release(); await t.at(3000); onceRunning(t.g, t.notes, t.g.curCall());
      press(); await t.at(3100); release(); assert.equal(copies(t.g, t.notes, t.g.curCall()), 2, "a fresh press plays it");
      t.listen.onclick({ pointerId: -1 }); assert.equal(copies(t.g, t.notes, t.g.curCall()), 3, "and so does a key's click");
    });

  check("a held press given up on, its opening heard, then a cloud move: the click that ends it gives the new stage's echo", async () => {
    const t = withClock(pageLoad({ progress: progressOn(QA, CALM_BOLD), session: true, pendingResume }));
    await settle(); t.tap(); await settle(); t.home.onclick(); t.g.openPkg(QA, CALM_BOLD);
    await t.at(200); t.win("pointerdown"); t.listen.fire("pointerdown"); t.win("blur");
    await t.at(550); onceRunning(t.g, t.notes, t.g.curCall()); t.notes.length = 0;
    t.cloud.resolve(progressOn(ECHO_PKG, ECHO_LVL, { updatedAt: 2 })); await settle();
    await t.at(700); t.win("pointerup"); t.listen.onclick({ pointerId: 1 }); onceRunning(t.g, t.notes, t.g.curStage().echo);
    await t.at(3000); onceRunning(t.g, t.notes, t.g.curStage().echo);
  });

  check("a held press given up on, its opening heard, then the same level entered again (GPT, round 3): the click that ends it is the new entry's one copy", async () => {
    const t = await entered();
    await t.at(200); t.win("pointerdown"); t.listen.fire("pointerdown");
    await t.at(400); t.home.onclick(); await t.at(1000); t.homeclose.onclick();
    await t.at(1350); onceRunning(t.g, t.notes, t.g.curCall());
    await t.at(1500); t.home.onclick(); await t.at(3000); t.notes.length = 0;
    t.win("pointerdown", { pointerId: 7 }); t.win("pointerup", { pointerId: 7 }); t.g.openPkg(QA, CALM_BOLD);   // Continue, by another pointer
    await t.at(3100); t.win("pointerup"); t.listen.onclick({ pointerId: 1 }); onceRunning(t.g, t.notes, t.g.curCall());
    await t.at(6000); onceRunning(t.g, t.notes, t.g.curCall());
  });

  check("…and a redraw of the same stage in between (a cloud load landing on it) is no new entry: the click adds no copy", async () => {
    const t = withClock(pageLoad({ progress: progressOn(QA, CALM_BOLD), session: true, pendingResume }));
    await settle(); t.tap(); await settle(); t.home.onclick(); t.g.openPkg(QA, CALM_BOLD);
    await t.at(200); t.win("pointerdown"); t.listen.fire("pointerdown"); t.win("blur");
    await t.at(600); onceRunning(t.g, t.notes, t.g.curCall());
    t.cloud.resolve(progressOn(QA, CALM_BOLD, { updatedAt: 2 })); await settle(); assert.equal(t.g.levelIdx, CALM_BOLD);
    await t.at(700); t.win("pointerup"); t.listen.onclick({ pointerId: 1 }); await t.at(3000); onceRunning(t.g, t.notes, t.g.curCall());
  });

  check("▶ Play pressed over a Space press, a cloud move, and Play's click late or its press in doubt (GPT, round 3): the field's call only", async () => {
    for (const [what, blur, move, up, click] of [["a late click", 0, 250, 400, 800], ["the window's blur, a motionless hold", 300, 250, 700, 700], ["…the cloud move after it", 300, 500, 1000, 1000]]) {
      const t = withClock(pageLoad({ progress: progressOn(ECHO_PKG, ECHO_LVL), session: true, pendingResume }));
      try {
        await settle(); t.tap(); await settle(); t.home.onclick(); t.g.openPkg(ECHO_PKG, ECHO_LVL);
        await t.at(100); t.listen.fire("keydown", { key: " " });
        await t.at(200); t.win("pointerdown"); t.play.fire("pointerdown"); t.listen.fire("blur");
        const steps = [[move, async () => { t.cloud.resolve(progressOn(QA, CALM_BOLD, { updatedAt: 2 })); await settle(); }], [up, async () => t.win("pointerup")]];
        if (blur) steps.push([blur, async () => t.win("blur")]);
        for (const [ms, act] of steps.sort((a, b) => a[0] - b[0])) { await t.at(ms); await act(); }
        await t.at(click); t.silent(`${what}: nothing before the click`);
        t.play.onclick({ pointerId: 1 }); assert.equal(t.g.playing, true, "▶ starts the field");
        await t.at(3000); t.page.contexts[0].currentTime = 30; t.g.pump(); t.g.stop();
        onceRunning(t.g, t.notes, t.g.curCall());
      } finally { if (t.g.playing) t.g.stop(); }
    }
  });

  check("▶ Play pressed over a Space press while a suspended wait is live, dragged off, and the clock starts after the press is over: still lost (D12)", async () => {
    const t = withClock(await suspendedNav(pendingResume));
    await t.at(360); t.listen.fire("keydown", { key: " " });
    await t.at(370); t.win("pointerdown"); t.play.fire("pointerdown"); t.listen.fire("blur"); await t.at(380); await t.up();
    await t.at(800); t.clockStarts(); await settle(); await t.at(3000); t.silent("lost with the press");
  });

  check("a ▶ Play press over a Space press costs only what comes due while it may click: a cloud move after its release, or after its late click, plays its melody once", async () => {
    for (const ends of ["dragged off", "clicked in doubt", "release unheard, the mouse seen moving"]) {
      const t = withClock(pageLoad({ progress: progressOn(ECHO_PKG, ECHO_LVL), session: true, pendingResume }));
      await settle(); t.tap(); await settle(); t.home.onclick(); t.g.openPkg(ECHO_PKG, ECHO_LVL);
      await t.at(100); t.listen.fire("keydown", { key: " " });
      await t.at(200); t.win("pointerdown"); t.play.fire("pointerdown"); t.listen.fire("blur");
      if (ends !== "dragged off") t.win("blur");
      await t.at(700); if (ends[0] === "r") t.win("pointermove", { buttons: 0 }); else t.win("pointerup");
      if (ends[0] === "c") { t.play.onclick({ pointerId: 1 }); t.play.onclick({ pointerId: -1 }); }   // ▶, then ■
      await t.at(1100); t.notes.length = 0; t.cloud.resolve(progressOn(QA, CALM_BOLD, { updatedAt: 2 })); await settle();
      await t.at(1449); t.silent("not yet"); await t.at(1450); onceRunning(t.g, t.notes, t.g.curCall());
    }
  });

  check("ended presses are not kept: a new press, by any pointer, forgets those released", async () => {
    const t = await entered();
    for (let id = 10; id < 60; id++) { t.win("pointerdown", { pointerId: id }); t.listen.fire("pointerdown", { pointerId: id }); t.win("pointerup", { pointerId: id });
      if (id % 2) t.listen.onclick({ pointerId: id }); await t.at((id - 9) * 400); }
    assert.ok(t.g.openingPointers.size + t.g.openingGivenUp.size <= 1, "one at most, the last");
    t.g.openPkg(ECHO_PKG, ECHO_LVL); t.notes.length = 0; await t.at(60000);
    onceRunning(t.g, t.notes, t.g.curStage().echo);
  });

  check("a Listen release nobody heard, Next by keyboard, then a new drag elsewhere (GPT, round 2): the new step's call at its own time", async () => {
    const t = await entered();
    finishStep(t.g, t.next, t.notes, t.play); await t.at(200); t.win("pointerdown"); t.listen.fire("pointerdown");
    await t.at(1000); t.next.onclick();
    await t.at(1100); t.win("pointerdown"); await t.at(1150); t.win("pointermove", { buttons: 1 });
    await t.at(1349); t.silent("not yet"); await t.at(1350); onceRunning(t.g, t.notes, t.g.curCall());
    await t.at(2100); t.win("pointerup"); await t.at(4000); onceRunning(t.g, t.notes, t.g.curCall());
  });

  check("a press seen still held after the window lost the focus, its release then lost, and a new press elsewhere: the call once, not held for good", async () => {
    const t = await entered();
    await t.at(200); t.win("pointerdown"); t.listen.fire("pointerdown"); t.win("blur"); await t.at(300); t.win("pointermove", { buttons: 1 });
    await t.at(900); t.silent("held"); t.win("pointerdown");
    await t.at(1249); t.silent("not yet"); await t.at(1250); onceRunning(t.g, t.notes, t.g.curCall());
  });

  check("a Listen release nobody heard, the opening heard, then a fresh press on Listen: it plays", async () => {
    const t = await entered();
    await t.at(200); t.win("pointerdown"); t.listen.fire("pointerdown"); t.win("blur");
    await t.at(1000); onceRunning(t.g, t.notes, t.g.curCall());
    t.win("pointerdown"); t.listen.fire("pointerdown"); t.win("pointerup"); t.listen.onclick({ pointerId: 1 });
    assert.equal(copies(t.g, t.notes, t.g.curCall()), 2);
  });

  check("a click that comes more than 350 ms after its release (a slow touch screen): one copy", async () => {
    const t = await entered();
    await t.at(200); t.win("pointerdown"); t.listen.fire("pointerdown"); await t.at(260); t.win("pointerup");
    await t.at(700); t.listen.onclick({ pointerId: 1 }); await t.at(3000); onceRunning(t.g, t.notes, t.g.curCall());
  });

  check("a Listen release nobody heard, then a new drag elsewhere on the same step: the call 350 ms after the new press, drag still down", async () => {
    const t = await entered();
    await t.at(200); t.win("pointerdown"); t.listen.fire("pointerdown"); await t.at(600); t.win("pointerdown");
    await t.at(700); t.win("pointermove", { buttons: 1 });
    await t.at(949); t.silent("not yet"); await t.at(950); onceRunning(t.g, t.notes, t.g.curCall());
    await t.at(4000); onceRunning(t.g, t.notes, t.g.curCall());
  });

  check("Next by keyboard while Listen is still held: the new step's call at the release only", async () => {
    const t = await entered();
    finishStep(t.g, t.next, t.notes, t.play); t.listen.fire("pointerdown"); await t.at(1000);
    t.next.onclick(); await t.at(1100); t.win("pointermove", { buttons: 1 });
    await t.at(2000); t.silent("still down");
    t.win("pointerup"); t.listen.onclick(); onceRunning(t.g, t.notes, t.g.curCall());
    await t.at(4000); onceRunning(t.g, t.notes, t.g.curCall());
  });

  check("another pointer moving, or this one moving after its release on another drag, does not keep a press down", async () => {
    let t = await entered();
    await t.at(300); t.listen.fire("pointerdown"); t.win("blur"); t.win("pointermove", { pointerId: 7, buttons: 1 });
    await t.at(650); onceRunning(t.g, t.notes, t.g.curCall());
    t = await entered();
    await t.at(300); t.listen.fire("pointerdown"); await t.up(); await t.at(400); t.win("pointermove", { buttons: 1 }); t.win("blur");
    await t.at(649); t.silent("not yet"); await t.at(650); onceRunning(t.g, t.notes, t.g.curCall());
  });

  check("a release nobody heard, then the mouse moves with no button down, on and on: the call once, 350 ms after the first move", async () => {
    const t = await entered();
    await t.at(300); t.listen.fire("pointerdown"); await t.at(900); t.silent("held");
    for (const ms of [900, 1000, 1200]) { await t.at(ms); t.win("pointermove", { buttons: 0 }); }
    await t.at(1249); t.silent("not yet"); await t.at(1250); onceRunning(t.g, t.notes, t.g.curCall());
    await t.at(4000); onceRunning(t.g, t.notes, t.g.curCall());
  });

  check("dragged off as 🏠 Home comes up inside the 350 ms after the release: nothing on the map, the call once after Close", async () => {
    const t = await entered();
    await t.at(300); t.listen.fire("pointerdown"); await t.at(400); await t.up();
    await t.at(500); t.home.onclick(); await t.at(2000); t.silent("on the map");
    t.homeclose.onclick(); await t.at(2349); t.silent("Close's pause");
    await t.at(2350); await t.at(5000); onceRunning(t.g, t.notes, t.g.curCall());
  });

  check("a press on Listen over a suspended wait, dragged off: a clock that starts in time gives the call once; one that does not, nothing", async () => {
    for (const starts of [500, 900]) {                    // the wait runs 350 → 850 ms
      const t = withClock(await suspendedNav(pendingResume));
      await t.at(400); t.silent("the clock is not running"); t.listen.fire("pointerdown");
      await t.at(starts); t.clockStarts(); await settle();
      await t.at(1000); t.silent("the press is still down"); await t.up();
      await t.at(3000);
      if (starts === 500) onceRunning(t.g, t.notes, t.g.curCall()); else t.silent("the half-second had run out");
    }
  });
}
