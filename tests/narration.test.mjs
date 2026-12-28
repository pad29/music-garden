// TUN-112: the level story is read once, in one voice. narrate() plays the baked clip and uses the browser voice only
// when that clip is missing — never because a newer narrate() or stopSpeech() silenced it, and never because the
// browser refused to play it. The game runs in the harness with a fake Audio that behaves as Edge did when measured
// (2026-11-20): pausing a clip whose play() is still pending rejects that promise with AbortError. speechSynthesis
// records what it is asked to say instead of saying it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadGame, FakeIdToken, cachedIdToken } from "./harness.mjs";
import { continueQuest } from "./helpers/quest-fixtures.mjs";
import { launch } from "./helpers/quest-e6-fixtures.mjs";

const tick = () => new Promise(r => setImmediate(r));
const named = (name, msg = name) => Object.assign(new Error(msg), { name });
const clone = x => JSON.parse(JSON.stringify(x));
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

/** Install the fake voices on a game window (before or after load). Returns the log: every clip made, every line spoken. */
function voices(w) {
  const log = { clips: [], spoken: [], cancels: 0, speaking: null };   // speaking: what the browser's voice is in the middle of
  class FakeAudio {
    constructor(src) { this.src = src; this.paused = true; this.ls = {}; log.clips.push(this); }
    addEventListener(type, fn) { (this.ls[type] ||= []).push(fn); }
    emit(type) { for (const fn of this.ls[type] || []) fn({ type }); }
    play() { this.paused = false; return new Promise((res, rej) => { this.res = res; this.rej = rej; }); }
    settle(err) { const { res, rej } = this; this.res = this.rej = null; if (err) rej?.(err); else res?.(); }
    start() { this.settle(); }                                   // the clip loaded and is sounding
    // A 404 or an unreachable file, as Edge reports it (measured 2026-11-20): error code 4, play() → NotSupportedError.
    missing() { this.paused = true; this.error = { code: 4 }; this.settle(named("NotSupportedError")); this.emit("error"); }
    breaks(code) { this.paused = true; this.error = { code }; this.emit("error"); }   // a clip that stops mid-play
    pause() { this.paused = true; this.settle(named("AbortError", "The play() request was interrupted by a call to pause()")); }
  }
  w.Audio = FakeAudio;
  w.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  w.speechSynthesis = { getVoices: () => [], cancel() { log.cancels++; log.speaking = null; }, speak(u) { log.spoken.push(u.text); log.speaking = u.text; } };
  return log;
}
const game = (opts = {}) => { const g = loadGame({ fresh: true, ...opts }); return { g, log: voices(g.__window) }; };
const sounding = log => log.clips.filter(c => !c.paused);
const clipOf = (g, text) => "voice/" + g.voiceHash(g.toSpeech(text)) + ".mp3";

test("two narrate calls in a row: the second clip plays, and the first does not turn into the browser voice", async () => {
  const { g, log } = game();
  g.narrate("The garden is asleep."); g.narrate("The garden is asleep.");
  await tick();
  log.clips[1].start(); await tick();
  assert.equal(log.clips.length, 2);
  assert.deepEqual(sounding(log), [log.clips[1]], "one clip sounding: the newest");
  assert.deepEqual(log.spoken, [], "no browser voice over the clip");
});

test("a different story replacing a loading one: only the new clip, no browser voice for the old text", async () => {
  const { g, log } = game();
  g.narrate("A new instrument!"); g.narrate("The level story.");
  await tick();
  assert.deepEqual(log.spoken, []);
  assert.equal(g.curClip, log.clips[1]);
});

test("Read aloud turned off while the clip is still loading: silence, not the browser voice", async () => {
  const { g, log } = game();
  g.narrate("The garden is asleep."); g.stopSpeech();
  await tick();
  assert.deepEqual(sounding(log), []);
  assert.deepEqual(log.spoken, []);
});

test("a replaced clip whose file turns out missing stays silent", async () => {
  const { g, log } = game();
  g.narrate("Old text."); g.narrate("New text.");
  log.clips[0].error = { code: 4 }; log.clips[0].emit("error"); await tick();   // the old request's 404 lands after the new narrate
  assert.deepEqual(log.spoken, []);
  assert.equal(g.curClip, log.clips[1], "the current clip is untouched");
});

test("a missing clip still falls back to the browser voice, once (quest text has no baked clip)", async () => {
  const { g, log } = game();
  g.narrate("Quest text with no clip.");
  log.clips[0].missing(); await tick();
  assert.deepEqual(log.spoken, ["Quest text with no clip."]);
  assert.equal(g.curClip, null);
});

test("only the missing-clip error event, on its own, is enough to fall back once", async () => {
  const { g, log } = game();
  g.narrate("Quest text.");
  log.clips[0].error = { code: 4 }; log.clips[0].emit("error"); await tick();
  assert.deepEqual(log.spoken, ["Quest text."]);
});

test("only play() rejecting with NotSupportedError, on its own, is enough to fall back once", async () => {
  const { g, log } = game();
  g.narrate("Quest text.");
  log.clips[0].settle(named("NotSupportedError")); await tick();
  assert.deepEqual(log.spoken, ["Quest text."]);
});

for (const [what, code] of [["a network error", 2], ["a decode error", 3]]) {
  test(`a baked clip that breaks off mid-play with ${what}: no browser voice restarts the story`, async () => {
    const { g, log } = game();
    g.narrate("The garden is asleep.");
    log.clips[0].start(); await tick();
    log.clips[0].breaks(code); await tick();
    assert.deepEqual(log.spoken, []);
  });
}

test("the current clip's play() rejected with AbortError: silence", async () => {
  const { g, log } = game();
  g.narrate("Story.");
  log.clips[0].settle(named("AbortError")); await tick();
  assert.equal(g.curClip, log.clips[0]);
  assert.deepEqual(log.spoken, []);
});

test("a clip the browser refuses to play (no gesture yet) exists: no browser voice stands in for it", async () => {
  const { g, log } = game();
  g.narrate("Story.");
  log.clips[0].settle(named("NotAllowedError")); await tick();
  assert.deepEqual(log.spoken, []);
});

test("Read aloud off then on, while the story is still loading, reads the current story once", async () => {
  const speak = { onclick: null, textContent: "", title: "", classList: { toggle() {} } };   // the 🔊 button
  const { g, log } = game({ elements: { speak } });
  g.speakOn = true; g.enterPlay();
  speak.onclick(); assert.equal(g.speakOn, false);   // off, before the first clip has started…
  speak.onclick(); assert.equal(g.speakOn, true);    // …and on again
  await tick();
  assert.equal(log.clips.length, 2);
  log.clips[1].start(); await tick();
  assert.deepEqual(sounding(log), [log.clips[1]]);
  assert.equal(log.clips[1].src, clipOf(g, g.curStage().intro));
  assert.deepEqual(log.spoken, []);
});

// ---- Signing in. A cloud load that succeeds runs applyProgress(), whose renderStage reads the loaded level's story.
// LOCAL and CLOUD sit on different levels of the intro, so the story asked for says which progress it came from.
const LOCAL = { v: 1, name: "Ann", current: "intro", updatedAt: 1, companion: { type: "sprout" },
  packages: { intro: { level: 0, maxLevel: 0, completed: false } }, settings: {} };
const CLOUD = { v: 1, name: "Cloud Ann", current: "intro", updatedAt: 2, companion: { type: "sprout" },
  packages: { intro: { level: 3, maxLevel: 3, completed: false } }, settings: {} };

/** A game whose cloud pull waits for `pull.resolve(progress)`. `timers` holds the instrument card's 1400 ms callbacks. */
function signInGame({ narrateReady, cloud = CLOUD, pickerUp = false }) {
  const timers = [];
  const instroverlay = { style: { display: "none" } }, compoverlay = { style: { display: pickerUp ? "flex" : "none" } };
  const g = loadGame({ fresh: true, elements: { instroverlay, compoverlay }, setup: w => {
    const real = w.setTimeout;
    w.setTimeout = (fn, ms, ...a) => ms === 1400 ? (timers.push(fn), 0) : real(fn, ms, ...a);
  } });
  const log = voices(g.__window), pull = deferred();
  g.freshId = async () => ({ token: "token-ann", sub: "sub-ann" });   // signed in (TUN-93: onSignedIn asks freshId)
  g.userPool = { getCurrentUser: () => ({ getUsername: () => "ann", storage: cachedIdToken({ "cognito:username": "ann", sub: "sub-ann" }) }) };   // …as ann (TUN-128)
  g.__window.AmazonCognitoIdentity = { CognitoIdToken: FakeIdToken };   // …read the library's way
  g.cloudPull = async () => ({ ok: true, progress: clone(await pull.promise) });
  g.renderAuth = () => {};
  g.speakOn = true; g.narrateReady = narrateReady;
  const signIn = async () => { const done = g.onSignedIn(false); await tick(); pull.resolve(cloud); await done; await tick(); };
  return { g, log, timers, instroverlay, compoverlay, signIn, pull };
}
const cloudStory = g => { assert.equal(g.levelIdx, 3, "the cloud progress loaded"); return clipOf(g, g.curStage().intro); };

for (const [how, narrateReady] of [["after picking a buddy as a guest", true], ["straight from the landing screen", false]]) {
  test(`signing in ${how}: the loaded level's story is read once, in one voice`, async () => {
    const { g, log, signIn } = signInGame({ narrateReady });
    await signIn();
    assert.equal(g.cloudSync, "ready");
    assert.deepEqual(log.clips.map(c => c.src), [cloudStory(g)], "one narrate, of the loaded level's story");
    log.clips[0].start(); await tick();
    assert.deepEqual(sounding(log), [log.clips[0]]);
    assert.deepEqual(log.spoken, []);
    assert.equal(g.narrateReady, true, "narration is on for the rest of play");
  });
}

test("a cloud load while an instrument card is up: the card keeps its voice, and the story comes once after it", async () => {
  const { g, log, timers, instroverlay, signIn } = signInGame({ narrateReady: true });
  g.showInstrCard("kalimba"); assert.equal(instroverlay.style.display, "flex");
  const card = log.clips[0];
  await signIn();
  assert.deepEqual(log.clips, [card], "no story over the card");
  assert.equal(card.paused, false, "the card is still speaking");
  g.closeInstrCard();
  assert.equal(card.paused, true);
  assert.equal(timers.length, 1);
  timers[0]();
  assert.deepEqual(log.clips.slice(1).map(c => c.src), [cloudStory(g)], "the loaded story, once");
  assert.deepEqual(log.spoken, []);
});

test("a cloud load that turns Read aloud off while an instrument card speaks: the card stops, and closing it is silent", async () => {
  const { g, log, timers, signIn } = signInGame({ narrateReady: true, cloud: { ...CLOUD, settings: { speak: false } } });
  g.showInstrCard("kalimba");
  const card = log.clips[0];
  await signIn();
  assert.equal(g.speakOn, false);
  assert.equal(card.paused, true, "the card's voice stopped with Read aloud");
  g.closeInstrCard(); timers.forEach(fn => fn());
  assert.deepEqual(log.clips, [card], "nothing more was read");
  assert.deepEqual(log.spoken, []);
});

test("a card closed just before the cloud load: its delayed story does not restart the loaded one", async () => {
  const { g, log, timers, signIn } = signInGame({ narrateReady: true });
  g.showInstrCard("kalimba"); g.closeInstrCard();   // the 1400 ms story is now waiting
  await signIn();
  const story = log.clips.at(-1);
  assert.equal(story.src, cloudStory(g));
  timers.forEach(fn => fn());
  assert.equal(log.clips.at(-1), story, "no second request for the story");
  assert.equal(g.curClip, story);
});

test("a cloud save with no buddy yet, loaded while the buddy picker is up: silent until a buddy is picked, then the story once", async () => {
  // e.g. an account made from a shared song's Studio before any buddy was picked; on a later visit the player signs
  // in from the landing screen, goes Back → Start playing while the pull is out, and the picker is up when it lands.
  const noBuddy = clone(CLOUD); delete noBuddy.companion;
  const { g, log, compoverlay, signIn } = signInGame({ narrateReady: false, cloud: noBuddy, pickerUp: true });
  await signIn();
  assert.equal(g.cloudSync, "ready");
  assert.equal(compoverlay.style.display, "flex", "the picker is still up");
  assert.deepEqual(log.clips, [], "no story under the picker");
  assert.deepEqual(log.spoken, []);
  g.pickCompanion("sprout");
  assert.equal(compoverlay.style.display, "none");
  assert.deepEqual(log.clips.map(c => c.src), [cloudStory(g)], "the loaded story, once, after the pick");
  assert.deepEqual(log.spoken, []);
});

test("a cloud save that has a buddy, loaded while the picker is up: the save closes the picker, and the story is read once", async () => {
  // Back → Start playing on a fresh device during the pull, as above, but the cloud save has its buddy: applying it
  // closes the picker, so there is no pick left to make — play resumes as the load lands.
  const { g, log, compoverlay, signIn } = signInGame({ narrateReady: false, pickerUp: true });
  await signIn();
  assert.equal(compoverlay.style.display, "none", "the loaded buddy closed the picker");
  assert.deepEqual(log.clips.map(c => c.src), [cloudStory(g)], "the loaded story, once");
  assert.deepEqual(log.spoken, []);
  assert.equal(g.narrateReady, true, "narration is on for the levels that follow");
});

test("entering play while an instrument card is up: the card keeps the voice", async () => {
  const { g, log, instroverlay } = signInGame({ narrateReady: false });
  instroverlay.style.display = "flex";
  g.enterPlay();
  assert.deepEqual(log.clips, []);
  assert.equal(g.narrateReady, true);
});

test("a signed-in reload: silent until the cloud answers, then the cloud level's story, once", async () => {
  // The real boot gate: a stored session at load, so boot.js calls onSignedIn(false) itself. Voices are recorded
  // from before boot; the cloud's answer is held until the test releases it.
  const answer = deferred(); let log;
  const user = { getUsername: () => "ann", signOut() {}, storage: cachedIdToken({ "cognito:username": "ann", sub: "sub-ann" }),
    getSession: cb => cb(null, { isValid: () => true, getIdToken: () => ({ payload: { "cognito:username": "ann", sub: "sub-ann" }, getJwtToken: () => "token-ann" }) }) };   // the claims TUN-93 checks
  const g = loadGame({ fresh: true, setup: w => {
    log = voices(w);
    w.localStorage.setItem("mg_progress", JSON.stringify(LOCAL));
    w.localStorage.setItem("mg_settings", JSON.stringify({ speak: true }));
    w.AmazonCognitoIdentity = { CognitoIdToken: FakeIdToken, CognitoUserPool: class { getCurrentUser() { return user; } } };
    w.fetch = async () => answer.promise;
  } });
  await tick();
  assert.equal(g.cloudSync, "loading");
  assert.deepEqual(log.clips, [], "no story before the cloud answers");
  answer.resolve({ ok: true, status: 200, json: async () => clone(CLOUD) });
  for (let i = 0; i < 5; i++) await tick();
  assert.equal(g.cloudSync, "ready");
  assert.deepEqual(log.clips.map(c => c.src), [cloudStory(g)]);
  assert.deepEqual(log.spoken, []);
});

// ---- TUN-121: a famous tune's spoken credit. revealFamous books it to speak just after the tune's first play, so
// Read aloud can change while the tune plays. The reveal runs on a fake clock that honours setTimeout AND
// clearTimeout, so a toggle that cancelled the tune's timers would show up as a camera that stopped following it.
/** From here on, every timer the game books waits for advance(), which honours clearTimeout. */
function heldTimers(w) {
  const pending = new Map(); let now = 0, nextId = 1;
  w.setTimeout = (fn, ms = 0) => { const t = nextId++; pending.set(t, { fn, at: now + (+ms || 0), t }); return t; };
  w.clearTimeout = t => { pending.delete(t); };
  const advance = to => {   // run every timer due by `to`, in time order, including ones booked on the way
    for (;;) {
      const due = [...pending.values()].filter(x => x.at <= to).sort((a, b) => a.at - b.at || a.t - b.t)[0];
      if (!due) break;
      pending.delete(due.t); now = due.at; due.fn();
    }
    now = Math.max(now, to);
  };
  return { advance, now: () => now };
}
function famousGame() {
  const speak = { onclick: null, textContent: "", title: "", classList: { toggle() {} } };   // the 🔊 button
  const { g, log } = game({ elements: { speak } });
  g.voice = () => {};
  const id = Object.keys(g.FAMOUS).find(k => g.famousOwner(k));
  const owner = g.famousOwner(id);
  g.openPkg(owner, g.PACKAGES[owner].levels.findIndex(l => l.famous === id));
  g.speakOn = true; g.narrateReady = true;
  const { advance, now } = heldTimers(g.__window);
  const cams = [], realCam = g.camEnsure;
  g.camEnsure = (c, ...a) => { cams.push({ c, at: now() }); return realCam(c, ...a); };
  const reveal = () => {
    log.clips.length = 0; log.spoken.length = 0;   // what opening the level read is not under test
    g.revealFamous(id);
    assert.deepEqual(log.clips, [], "nothing is read as the tune starts");
  };
  const clips = () => log.clips.map(c => c.src);
  const toEnd = () => advance(1e9);
  return { g, log, speak, id, reveal, advance, toEnd, cams, clips, now };
}
/** The camera columns an uninterrupted reveal of the same tune visits, in order. */
function uninterruptedCams() { const f = famousGame(); f.reveal(); f.toEnd(); return f.cams.map(x => x.c); }

test("a famous tune with Read aloud left on: its credit is read once, just after the tune's last column", () => {
  const { g, log, id, reveal, advance, toEnd, cams, clips } = famousGame();
  reveal();
  toEnd();
  const last = cams.at(-1).at;                                   // the last column sounds (and lights) here…
  assert.ok(cams.length > 1 && last > 0, "the camera followed the sweep");
  const due = last + g.stepDur() + 900;                          // …it ends one column later; the credit comes 900 ms after
  const again = famousGame(); again.reveal();
  again.advance(due - 1);
  assert.deepEqual(again.clips(), [], "no credit before the tune has settled");
  again.advance(due + 1);
  assert.deepEqual(again.clips(), [clipOf(again.g, again.g.FAMOUS[again.id].credit)], "the credit, at its time");
  again.toEnd();
  assert.equal(again.log.clips.length, 1, "once");
  assert.deepEqual(clips(), [clipOf(g, g.FAMOUS[id].credit)]);
  assert.deepEqual(log.spoken, []);
});

test("Read aloud turned off while a famous tune plays: no credit, and the camera follows the whole tune", async () => {
  const whole = uninterruptedCams();
  const { g, log, speak, reveal, advance, toEnd, cams } = famousGame();
  reveal();
  advance(1000);                                                 // partway through the sweep
  assert.ok(cams.length > 0 && cams.length < whole.length, "the toggle lands mid-tune");
  speak.onclick(); assert.equal(g.speakOn, false);
  toEnd(); await tick();
  assert.deepEqual(log.clips, [], "no credit clip");
  assert.deepEqual(log.spoken, [], "and no browser voice");
  assert.deepEqual(cams.map(x => x.c), whole, "the same camera columns, in the same order, as an uninterrupted reveal");
});

test("Read aloud turned off and back on while a famous tune plays: the story it starts is not cut off, and the camera follows the whole tune", async () => {
  const whole = uninterruptedCams();
  const { g, log, speak, reveal, advance, toEnd, cams } = famousGame();
  reveal();
  advance(1000);
  assert.ok(cams.length > 0 && cams.length < whole.length, "the toggles land mid-tune");
  speak.onclick(); speak.onclick(); assert.equal(g.speakOn, true);
  const story = log.clips.at(-1);
  assert.deepEqual(log.clips.map(c => c.src), [clipOf(g, g.curStage().intro)], "turning it on reads the level story");
  story.start(); await tick();
  toEnd(); await tick();
  assert.deepEqual(log.clips, [story], "the story stays the only clip");
  assert.equal(g.curClip, story);
  assert.equal(story.paused, false, "still sounding");
  assert.deepEqual(log.spoken, []);
  assert.deepEqual(cams.map(x => x.c), whole, "the same camera columns, in the same order, as an uninterrupted reveal");
});

// ---- TUN-173: ▶ Play leaves the story going, at full loudness, as 🔊 Listen does; every other way the field starts
// playing stops it (the owner, 2026-12-28). Each press is the real button's own click handler.
const QA = "question-and-answer";
const STORIES = [["a plain level (Garden Basics 2/13)", "intro", 1], ["an echo level (Garden Basics 5/13)", "intro", 4],
  ["a Question & Answer level (6/9)", QA, 5]];
const button = () => ({ onclick: null, style: {}, textContent: "", title: "", classList: { toggle() {}, add() {}, remove() {} }, addEventListener() {} });
const BUTTONS = ["play", "listen", "jam", "nextBtn", "speak", "home"];
const buttons = () => Object.fromEntries(BUTTONS.map(id => [id, button()]));

/** A level opened with Read aloud on, its story asked for but not yet loaded. */
function reading(t, pkg = "intro", lvl = 4, elements = {}) {
  const b = buttons(), { g, log } = game({ elements: { ...b, ...elements } });
  t.after(() => { if (g.playing) g.stop(); clearTimeout(g.autosaveT); });
  g.speakOn = true; g.narrateReady = true;
  g.openPkg(pkg, lvl);
  const story = log.clips.at(-1);
  assert.equal(story.src, clipOf(g, g.curStage().intro), "the level's story was asked for");
  return { g, log, b, story };
}
/** Where a level sits, by its name. */
const find = name => { const { PACKAGES } = loadGame(); for (const id in PACKAGES) { const i = PACKAGES[id].levels.findIndex(l => l.name === name); if (i >= 0) return [id, i]; } };
/** From here on: `untouched()` fails if anything stopped a voice, or if a second one began. */
function watch({ g, log }) {
  const clips = log.clips.length, spoken = log.spoken.length, cancels = log.cancels, clip = g.curClip;
  return what => {
    assert.equal(g.curClip, clip, `${what}: the same clip is current`);
    assert.equal(log.clips.length, clips, `${what}: no other clip`);
    assert.equal(log.spoken.length, spoken, `${what}: the browser's voice says nothing new`);
    assert.equal(log.cancels, cancels, `${what}: the browser's voice was not cancelled`);
  };
}

for (const [what, pkg, lvl] of STORIES) test(`▶ Play on ${what}: the story goes on, and the field plays`, async t => {
  const r = reading(t, pkg, lvl); r.story.start(); await tick();
  const untouched = watch(r);
  r.b.play.onclick(); await tick();
  assert.equal(r.g.playing, true, "the field plays");
  assert.equal(r.story.paused, false, "the story is still sounding"); untouched("▶ Play");
  r.b.play.onclick(); await tick();
  assert.equal(r.g.playing, false); assert.equal(r.story.paused, false); untouched("■ Stop");   // as before TUN-173
});

for (const [what, pkg, lvl] of STORIES.slice(1)) test(`🔊 Listen on ${what}: the story goes on`, async t => {
  const r = reading(t, pkg, lvl); r.story.start(); await tick();
  const untouched = watch(r);
  r.b.listen.onclick(); await tick();
  assert.equal(r.story.paused, false); untouched("🔊 Listen");
});

test("▶ Play while the story's clip is still loading: it is read when it arrives", async t => {
  const r = reading(t), untouched = watch(r);
  r.b.play.onclick(); await tick();
  r.story.start(); await tick();
  assert.deepEqual(sounding(r.log), [r.story]); untouched("▶ Play");
});

test("▶ Play while the story's clip is still loading, and the clip turns out to be missing: the browser's voice reads it, once", async t => {
  const r = reading(t);
  r.b.play.onclick(); await tick();
  r.story.missing(); await tick();
  assert.deepEqual(r.log.spoken, [r.g.toSpeech(r.g.curStage().intro)]);
  assert.equal(r.log.clips.at(-1), r.story, "no other clip"); assert.deepEqual(sounding(r.log), []);
});

for (const id of ["play", "listen"]) test(`${id === "play" ? "▶ Play" : "🔊 Listen"} while the browser's voice reads the story: it goes on`, async t => {
  const r = reading(t); r.story.missing(); await tick();
  assert.equal(r.log.spoken.length, 1);
  const untouched = watch(r);
  r.b[id].onclick(); await tick(); untouched(id);
});

test("after ▶ Play, the voice still stops: Read aloud off, another level, the next step", async t => {
  for (const [what, leave] of [["Read aloud off", r => r.b.speak.onclick()], ["another level", r => r.g.openPkg("intro", 1)],
    ["the next step", r => { const was = r.g.curStage(); r.b.nextBtn.onclick(); assert.notEqual(r.g.curStage(), was); }]]) {
    const r = reading(t); r.story.start(); await tick();
    r.b.play.onclick(); await tick(); assert.equal(r.story.paused, false, what);
    const cancels = r.log.cancels;
    leave(r); await tick();
    assert.equal(r.story.paused, true, `${what}: the clip`); assert.ok(r.log.cancels > cancels, `${what}: the browser's voice`);
    const now = sounding(r.log).map(c => c.src);
    assert.deepEqual(now, what === "Read aloud off" ? [] : [clipOf(r.g, r.g.curStage().intro)], `${what}: only the new story`);
  }
});

test("Jam and a reveal start the field and stop the story, as before", async t => {
  for (const [what, begin] of [["Jam", r => r.b.jam.onclick()], ["a reveal", r => r.g.runReveal({ sync: true, msg: "Watch" })]]) {
    const r = reading(t); r.story.start(); await tick();
    const cancels = r.log.cancels;
    begin(r); await tick();
    assert.equal(r.g.playing, true, `${what}: the field plays`);
    assert.equal(r.story.paused, true, `${what}: the clip`); assert.ok(r.log.cancels > cancels, `${what}: the browser's voice`);
    assert.deepEqual(sounding(r.log), [], `${what}: nothing is read`);
  }
});

// The Studio has no story, so only its first visit has anything to read: the guitar's card. (An empty story stops the
// voice before start() is reached: without the card this would pass whatever start() did — GPT, PR review round 1.)
test("a Jukebox song on the first visit to the Studio stops the guitar's introduction, as before", async t => {
  const instroverlay = { style: { display: "none" } }, r = reading(t, "intro", 4, { instroverlay });
  assert.ok(!r.g.progress.instruments.includes("guitar"), "the guitar is still to be met");
  let atStart; const start = r.g.start; r.g.start = o => { atStart = sounding(r.log).map(c => c.src); start(o); };
  r.g.playSong(r.g.currentSong()); await tick();
  assert.deepEqual(atStart, [clipOf(r.g, r.g.INSTR_INFO.guitar.intro)], "its introduction had begun");
  assert.equal(r.g.playing, true); assert.deepEqual(sounding(r.log), []);
});

for (const spoken of [false, true]) test(`Jam joining a field that ▶ Play started stops the story, read by ${spoken ? "the browser's voice" : "a baked clip"}`, async t => {
  const r = reading(t, ...find("Call the Band")), { g, log } = r;
  if (spoken) r.story.missing(); else r.story.start();
  await tick();
  const text = spoken ? g.toSpeech(g.curStage().intro) : null;
  if (spoken) assert.deepEqual(log.spoken, [text], "the browser's voice was asked to read it");
  const untouched = watch(r);
  r.b.play.onclick(); await tick();
  untouched("▶ Play left it going"); assert.equal(log.speaking, text); if (!spoken) assert.equal(r.story.paused, false);
  const cancels = log.cancels, spokenSoFar = log.spoken.length, T = g.Transport; let restarts = 0;
  for (const how of ["begin", "end"]) { const real = T[how]; T[how] = function (...a) { restarts++; return real.apply(this, a); }; }
  r.b.jam.onclick(); await tick();
  assert.equal(g.jamMode, true); assert.equal(g.playing, true); assert.equal(restarts, 0, "the field was not restarted");
  assert.ok(log.cancels > cancels); assert.equal(g.curClip, null); assert.deepEqual(sounding(log), []);
  assert.equal(log.spoken.length, spokenSoFar); assert.equal(log.speaking, null);
});

// A famous tune's reveal sounds without start(): it relied on ▶ Play, which wins the level, having hushed the story.
for (const [replay, stopped, credit] of [[false, false, "read, once"], [true, false, "dropped by ▶ Play"], [true, true, "dropped by ▶ Play, stopped early or not"]])
  test(`Breathing Grove won during its story: the famous tune stops the story, and its credit is ${credit}`, async t => {
  const r = reading(t, ...find("Breathing Grove")), { g, log } = r; r.story.start(); await tick();
  g.voice = () => {};
  const { advance, now } = heldTimers(g.__window);
  g.curStage().hint(); r.b.play.onclick();
  assert.equal(g.levelDone, true, "▶ Play won the level"); assert.equal(r.story.paused, false, "with the story still going");
  const before = log.clips.length;
  g.closePow(); advance(now() + 449); assert.equal(r.story.paused, false, "until the tune begins");
  advance(now() + 1);
  assert.equal(r.story.paused, true, "the tune has the garden to itself"); assert.deepEqual(sounding(log), []);
  assert.equal(log.clips.length, before);
  if (replay) r.b.play.onclick();
  if (stopped) { advance(now() + 500); r.b.play.onclick(); }      // ■ Stop, well before the credit is due
  advance(now() + 120000);                                        // well past the credit: the other case hears it by then
  assert.equal(g.playing, replay && !stopped, "a replay left alone is still going: ■ Stop is not what dropped the credit");
  assert.deepEqual(log.clips.slice(before).map(c => c.src), replay ? [] : [clipOf(g, g.FAMOUS.charleston.credit)]);
  assert.deepEqual(sounding(log), log.clips.slice(before), "and it is left to sound");
  assert.equal(g.curClip, log.clips[before] || null, "…as the current clip, so Read aloud off can stop it");
  assert.deepEqual(log.spoken, []);
});

// Its level is won by crafting, with no ▶ Play, so the story could talk over this one before TUN-173 too.
test("the Tower's reveal stops the story", async t => {
  const r = reading(t); r.story.start(); await tick();
  r.g.voice = () => {}; r.g.toolbox.push({ offs: [0, 2, 4], midis: [60, 64, 67] });
  r.g.structureReveal(); assert.equal(r.story.paused, true); assert.equal(r.g.curClip, null);
});

// A quest's text has no baked clip, so its narrator is the browser's voice; the baked case is run too.
for (const spoken of [true, false]) {
  const how = spoken ? "the browser's voice" : "a baked clip";
  /** Reads the quest's current text; `goesOn(what)` and `stopped(what)` say what became of it. */
  const narrator = async (g, log, story) => {
    if (spoken) story.missing(); else story.start();
    await tick();
    if (spoken) assert.equal(log.spoken.at(-1), g.toSpeech(g.curStage().intro));
    const cancels = log.cancels, n = log.spoken.length, clips = log.clips.length;
    return { goesOn: what => { assert.equal(log.cancels, cancels, what); assert.equal(log.spoken.length, n, what); assert.equal(log.clips.length, clips, what); if (!spoken) assert.equal(story.paused, false, what); },
      // Silence, not another reading: nothing asked for since, nothing current, nothing sounding.
      stopped: what => { assert.ok(log.cancels > cancels, what); assert.equal(log.spoken.length, n, what); assert.equal(log.clips.length, clips, what);
        assert.equal(g.curClip, null, what); assert.deepEqual(sounding(log), [], what); } };
  };
  const questReading = async (t, prepare = () => {}) => {
    const b = buttons(), f = launch(t, "firefly-crossing", { elements: b }), { g } = f, log = voices(g.__window);
    prepare(f);
    g.speakOn = true; g.narrateReady = true; g.renderStage();   // the quest is resumed: its text is read
    return { ...f, b, log, voice: await narrator(g, log, log.clips.at(-1)) };
  };

  test(`in a quest read by ${how}: ▶ Play leaves the narrator going, and "Play the whole song" stops it`, async t => {
    const q = await questReading(t);
    q.b.play.onclick(); await tick();
    assert.equal(q.g.playing, true); q.voice.goesOn("▶ Play");
    assert.equal(q.g.performQuestAction("play-whole", { versionId: "A" }).ok, true); await tick();
    assert.equal(q.g.playing, true); q.voice.stopped("the whole song");
  });

  test(`in a quest read by ${how}: after ▶ Play, the next phase and Home stop the narrator`, async t => {
    for (const [what, prepare, leave] of [
      ["the next phase", f => f.ready(), q => assert.equal(continueQuest(q.g).ok, true)],
      ["Home", () => {}, q => q.b.home.onclick()]]) {
      const q = await questReading(t, prepare);
      q.b.play.onclick(); await tick(); q.voice.goesOn(`${what}: ▶ Play first`);
      leave(q); await tick(); q.voice.stopped(what);
    }
  });

  test(`in a quest read by ${how}: a refused step leaves the narrator going`, async t => {
    const q = await questReading(t);
    assert.equal(continueQuest(q.g).ok, false); await tick(); q.voice.goesOn("refused");
  });

  test(`in a quest read by ${how}: hearing a path, and the finale, stop the narrator`, async t => {
    const q = await questReading(t, f => { for (let i = 0; i < 2; i++) { f.ready(); assert.equal(continueQuest(f.g).ok, true); } }), { g, log } = q;
    const again = async () => { g.narrate(g.curStage().intro); return narrator(g, log, log.clips.at(-1)); };
    let v = q.voice;
    for (const versionId of ["A", "B"]) {
      assert.equal(g.performQuestAction("pick", { versionId }).ok, true); await tick();
      assert.equal(g.playing, true); v.stopped(`path ${versionId}`); g.stop(); q.receipt(versionId, "audition"); v = await again();
    }
    const offered = g.performQuestAction("offer"); assert.equal(offered.ok, true, offered.code);
    assert.equal(g.questShowFinale(q.id), true); await tick();
    assert.equal(g.playing, true); v.stopped("the finale");
  });
}
