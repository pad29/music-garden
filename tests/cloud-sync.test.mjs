// TUN-106: a failed progress load must never let this device overwrite the player's cloud copy.
// The game runs in the harness with stub Cognito users (not the SDK) and a per-test fetch that answers
// GET/PUT /progress as each test says. The save timer (scheduleCloud's 900 ms debounce) is caught, not
// waited on, and run by runSaves().
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadGame, FakeIdToken, cachedIdToken, signedInSession } from "./harness.mjs";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./helpers/game-scripts.mjs";
import { checkProgress } from "../backend/src/validate.mjs";

const clone = x => JSON.parse(JSON.stringify(x));
const LOCAL = { v: 1, name: "Ann", current: "intro", updatedAt: 1,
  packages: { intro: { level: 1, maxLevel: 1, completed: false } }, settings: {} };
const CLOUD = { v: 1, name: "Cloud Ann", current: "intro", updatedAt: 2,
  packages: { intro: { level: 3, maxLevel: 3, completed: false } }, settings: {} };
// TUN-87 reworded it in the garden's voice; the facts are TUN-106's: nothing goes up, play stays on this device, and
// a load once the cloud answers again replaces it.
// Which copy was applied is told by the intro package's level (this device's 1, the cloud's 3): not by the name,
// which since TUN-93 stays on this device whichever copy is applied.
const lvl = p => p.packages.intro.level;
const withLevel = (p, level) => ({ ...p, packages: { ...p.packages, intro: { ...p.packages.intro, level } } });
const UNREACHABLE = /the cloud is resting just now\. Your cloud garden is safe there, and what you play now is kept on this device\. When the cloud wakes, reloading brings your cloud garden back in its place\./;

const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const notJson = () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("Unexpected token <"); } });
// Every answer to GET /progress that is not a load: it must leave the cloud copy alone.
const FAILURES = {
  "429": () => reply(429, { message: "Too Many Requests" }),
  "500": () => reply(500, { error: "server error" }),
  "503": () => reply(503, { message: "Service Unavailable" }),
  "a network error": () => { throw new TypeError("Failed to fetch"); },
  "a 200 that is not JSON": notJson,
  "a 200 of {}": () => reply(200, {}),
  "a 200 of an array": () => reply(200, [clone(CLOUD)]),
  "a 200 of a number": () => reply(200, 5),
  "a 200 whose packages is a string": () => reply(200, { ...clone(CLOUD), packages: "intro" }),
  "a 200 whose packages is an array": () => reply(200, { ...clone(CLOUD), packages: [] }),
};
// TUN-159: rows of the right shape whose fields the restore can't use. Old rows come back as they were stored; each
// of these would throw partway through applyProgress, or hand a save a record it can't keep. Refused, never repaired.
const intro = fields => ({ ...clone(CLOUD), packages: { intro: { ...CLOUD.packages.intro, ...fields } } });
const settingsMix = mix => ({ ...clone(CLOUD), settings: { voice: "piano", mix: { voice: 1, band: 1, drums: 1, ...mix } } });
const settingsWith = fields => ({ ...clone(CLOUD), settings: { voice: "piano", tempo: 96, ...fields } });
// A conversion that throws: String(x) finds a toString that isn't a function, then a valueOf that returns an object.
const THROWS = { toString: 0 };
const TOOL = { offs: [0, 1], midis: [60, 62] };
// A stand-in <select id="instr"> that keeps its value as a browser's does: only an option's; anything else empties it.
function voiceSelect(value) {
  const options = ["musicbox", "piano", "marimba", "kalimba", "guitar", "harp", "vibraphone", "glockenspiel"].map(v => ({ value: v, hidden: false }));
  let v = value; const e = { options, style: {}, addEventListener() {}, setAttribute() {} };
  Object.defineProperty(e, "value", { configurable: true, get: () => v, set: x => { const s = String(x); v = options.some(o => o.value === s) ? s : ""; } });
  return e;
}
// name → [the field the console names, the row]. A row is made afresh for each use: a function where clone() would
// change it (JSON turns Infinity into null; JSON.parse is what makes an own "__proto__" member).
const UNRESTORABLE = {
  "a level of 0.5": ["packages.intro.level", () => intro({ level: 0.5 })],
  "a level of -1": ["packages.intro.level", () => intro({ level: -1 })],
  "a level of \"3\"": ["packages.intro.level", () => intro({ level: "3" })],
  "a level of 201": ["packages.intro.level", () => intro({ level: 201 })],
  "a level whose conversion throws": ["packages.intro.level", () => intro({ level: THROWS })],
  "a maxLevel of 1.5": ["packages.intro.maxLevel", () => intro({ maxLevel: 1.5 })],
  "a done of \"2\"": ["packages.intro.done", () => intro({ done: "2" })],
  "a completed of \"yes\"": ["packages.intro.completed", () => intro({ completed: "yes" })],
  "a package record that is an array": ["packages.intro", () => ({ ...clone(CLOUD), packages: { intro: [] } })],
  "a package record that is a number": ["packages.intro", () => ({ ...clone(CLOUD), packages: { intro: 5 } })],
  "a package record that is a string": ["packages.intro", () => ({ ...clone(CLOUD), packages: { intro: "level 3" } })],
  "a tool with more than 128 pitches": ["packages.intro.toolbox", () => intro({ toolbox: [TOOL, { offs: [0, 1], midis: Array(129).fill(60) }] })],
  "a current that PACKAGES only inherits": ["current", () => ({ ...clone(CLOUD), current: "constructor" })],
  "a current of __proto__": ["current", () => ({ ...clone(CLOUD), current: "__proto__" })],
  "a current that is a list naming the Studio": ["current", () => ({ ...clone(CLOUD), current: ["studio"] })],
  "a current whose conversion throws": ["current", () => ({ ...clone(CLOUD), current: THROWS })],
  "a companion type that COMPANIONS only inherits": ["companion.type", () => ({ ...clone(CLOUD), companion: { type: "toString" } })],
  "a companion type that is a list": ["companion.type", () => ({ ...clone(CLOUD), companion: { type: ["sprout"] } })],
  "a companion type whose conversion throws": ["companion.type", () => ({ ...clone(CLOUD), companion: { type: THROWS } })],
  "a companion that is a string": ["companion", () => ({ ...clone(CLOUD), companion: "sprout" })],
  "a companion that is a list": ["companion", () => ({ ...clone(CLOUD), companion: [{ type: "sprout" }] })],
  "a companion with no type": ["companion.type", () => ({ ...clone(CLOUD), companion: {} })],
  "a companion whose type is null": ["companion.type", () => ({ ...clone(CLOUD), companion: { type: null } })],
  "a companion whose type is empty": ["companion.type", () => ({ ...clone(CLOUD), companion: { type: "" } })],
  "a companion whose type is only spaces": ["companion.type", () => ({ ...clone(CLOUD), companion: { type: " " } })],
  "a companion whose type is a tab": ["companion.type", () => ({ ...clone(CLOUD), companion: { type: "	" } })],
  "a settings that is a list": ["settings", () => ({ ...clone(CLOUD), settings: [{ tempo: 96, voice: "piano", speak: false }] })],
  "a settings that is a string": ["settings", () => ({ ...clone(CLOUD), settings: "piano" })],
  "a metRegions that is an object": ["metRegions", () => ({ ...clone(CLOUD), metRegions: {} })],
  "a metRegions that is a string": ["metRegions", () => ({ ...clone(CLOUD), metRegions: "first-garden" })],
  "a colors that is a string": ["colors", () => ({ ...clone(CLOUD), colors: "FB" })],
  "a colors list holding a list": ["colors", () => ({ ...clone(CLOUD), colors: ["F", ["B"]] })],
  "a metRegions list holding a list": ["metRegions", () => ({ ...clone(CLOUD), metRegions: [["pulse-woods"]] })],
  "an instruments list holding null": ["instruments", () => ({ ...clone(CLOUD), instruments: [null] })],
  "a voice whose conversion throws": ["settings.voice", () => settingsWith({ voice: THROWS })],
  "a voice whose conversion throws, with instruments saved": ["settings.voice", () => ({ ...settingsWith({ voice: THROWS }), instruments: ["musicbox", "piano"] })],
  "a tempo whose conversion throws": ["settings.tempo", () => settingsWith({ tempo: THROWS })],
  "a tempo of 96.5": ["settings.tempo", () => settingsWith({ tempo: 96.5 })],
  "a tempo of 0": ["settings.tempo", () => settingsWith({ tempo: 0 })],
  "a tempo of 39": ["settings.tempo", () => settingsWith({ tempo: 39 })],
  "a tempo of 181": ["settings.tempo", () => settingsWith({ tempo: 181 })],
  "a tempo of \"fast\"": ["settings.tempo", () => settingsWith({ tempo: "fast" })],
  "a tempo of \"96.5\"": ["settings.tempo", () => settingsWith({ tempo: "96.5" })],
  "a mix gain that is a string": ["settings.mix.voice", () => settingsMix({ voice: "loud" })],
  "a mix gain of 3": ["settings.mix.band", () => settingsMix({ band: 3 })],
  "a mix gain of -0.5": ["settings.mix.band", () => settingsMix({ band: -0.5 })],
  "a mix gain of null": ["settings.mix.drums", () => settingsMix({ drums: null })],
  "a mix gain of Infinity": ["settings.mix.voice", () => settingsMix({ voice: Infinity })],
  "a mix gain whose conversion throws": ["settings.mix.voice", () => settingsMix({ voice: THROWS })],
  "a mix that is false": ["settings.mix", () => settingsWith({ mix: false })],
  "a mix that is a list": ["settings.mix", () => settingsWith({ mix: [] })],
  "a mix that is a string": ["settings.mix", () => settingsWith({ mix: "loud" })],
  "an own __proto__ member": ["__proto__", () => JSON.parse(JSON.stringify(clone(CLOUD)).replace(/^\{/, '{"__proto__":{"settings":{"voice":"piano"}},'))],
};
for (const [name, [, row]] of Object.entries(UNRESTORABLE)) FAILURES[`a 200 with ${name}`] = () => reply(200, row());
// …and rows that must still load (TUN-159): a rule too strict would lock a player out of their cloud garden on every
// device. Null counts as absent; instruments is rebuilt by ensureInstruments; a level past the end is clamped, as for a
// local save; an id the catalog no longer has is kept; TUN-15's legacy tools (more pitches than offsets) still load.
const RESTORABLE = {
  "the ordinary cloud garden": clone(CLOUD),
  "null fields": { ...intro({ maxLevel: null, done: null, completed: null }), current: null, companion: null, metRegions: null, colors: null, instruments: null, settings: null },
  "a null package record": { ...clone(CLOUD), packages: { intro: { level: 3 }, rhythm: null } },
  "a level past the package's end": intro({ level: 150, maxLevel: 150, done: 150 }),
  "no instruments": (() => { const c = clone(CLOUD); delete c.instruments; return c; })(),
  "an instruments that is an object": { ...clone(CLOUD), instruments: {} },
  "an instruments list of names the game doesn't know": { ...clone(CLOUD), instruments: ["musicbox", "theremin"] },
  "a current the catalog no longer has": { ...clone(CLOUD), current: "retired-package" },
  "a package the catalog no longer has": { ...clone(CLOUD), packages: { ...clone(CLOUD).packages, "retired-package": { level: 2, maxLevel: 2, completed: false } } },
  "a companion the game no longer has": { ...clone(CLOUD), companion: { type: "retired-friend" } },
  "a legacy tool with more pitches than offsets, and a damaged one": intro({ toolbox: [TOOL, { offs: [0, 2], midis: [60, 64, 67] }, { offs: "x" }] }),
  "a mix at both ends": settingsMix({ voice: 0, band: 2, drums: 1.5 }),
  "a legacy voice, a tempo kept as a string, read-aloud off, the click counting in": settingsWith({ voice: "pluck", tempo: "96", speak: false, click: "in" }),
  "read-aloud on and the click on both": settingsWith({ speak: true, click: "both" }),
  "the click off": settingsWith({ click: "off" }),
  "an empty voice, which older games could save": settingsWith({ voice: "" }),
  "an odd read-aloud and click, which fall back to their defaults (TUN-12)": settingsWith({ speak: "yes", click: "bogus" }),
  "gains the sliders save (29%, 1%, 199%)": settingsMix({ voice: 0.29, band: 0.01, drums: 1.99 }),
  "gains between the sliders' whole percents, which the server accepts (0.004, 0.295: D18)": settingsMix({ voice: 0.004, band: 0.295 }),
  "the fastest tempo, as a number": settingsWith({ tempo: 180 }),
  "a voice the game doesn't know": settingsWith({ voice: "constructor" }),
  "tempos at both ends, one kept as a string": settingsWith({ tempo: "180" }),
  "the slowest tempo": settingsWith({ tempo: 40 }),
  "lists of names the game doesn't know": { ...clone(CLOUD), colors: ["F", "Z"], metRegions: ["first-garden", "retired-region"] },
  "a key the game doesn't know": { ...clone(CLOUD), extra: { anything: 1 } },
};

// An element that keeps its children and text, and is the harness's stub for everything else.
function recording(stub) {
  const kids = []; let text = "";
  return new Proxy(stub, {
    get(t, p) {
      if (p === "appendChild") return c => (kids.push(c), c);
      if (p === "append") return (...c) => { kids.push(...c); };
      if (p === "textContent") return text + kids.map(k => k.textContent ?? "").join("");
      return Reflect.get(t, p);
    },
    set(t, p, v) {
      if (p === "textContent") { text = String(v); kids.length = 0; }
      if (p === "innerHTML") { text = ""; kids.length = 0; }
      return true;
    },
  });
}

/**
 * A fresh game nobody is signed in to at load (so boot's resume path stays quiet), with `local` as this
 * device's progress; then `ann` signs in. `net.answer(req)` answers each request; `net.requests` records
 * them, with the token each was sent with. `signIn(name)` switches the stored user; `holdTokens(name)` makes
 * that user's sessions asked for from then on wait until the function it returns is called.
 */
// claimOf(name): the account a session's ID token names (TUN-93's token check); extraSetup(window): more page set-up.
// subOf(name): the account's permanent id in its tokens; setSubOf changes it mid-test (a deleted name reused).
function cloudGame({ local = LOCAL, bootUser = null, answer = null, elements = {}, claimOf = n => n, extraSetup = null,
  subOf = n => "sub-" + n, holdBoot = false } = {}) {
  let subNow = subOf;
  // bootUser: a session already stored when the page loads, so boot resumes it (answer: the network from the start).
  const net = { requests: [], answer: answer || (() => { throw new Error("no answer set for this request"); }) };
  let current = bootUser; const holds = new Map(), offline = new Set(), revoked = new Set();
  // cacheOf(name): the cached ID token's claims, when a test makes them differ from the session's (null: none cached);
  // sessionSubOf(name): the sub a fresh session hands out, when it differs from the cache's; holdOnce: the next lookup waits.
  let cacheOf = null, sessionSubOf = null, holdOnce = null;
  // holdBoot: the first lookup — boot's own resume, with a bootUser — waits until releaseBoot() is called.
  let releaseBoot = () => {}; if (holdBoot) holdOnce = new Promise(r => { releaseBoot = r; });
  let afterLookup = null;   // runs once, right after the next lookup has answered (another tab acting in between)
  const saves = new Map(); let serial = 1e6;
  const authbox = { kids: [], set innerHTML(v) { this.kids = []; }, get innerHTML() { return ""; },
    appendChild(c) { this.kids.push(c); return c; },
    get textContent() { return this.kids.map(k => k.textContent ?? "").join(""); } };
  const userNamed = name => ({ getUsername: () => name, signOut() { if (current === name) current = null; },
    storage: cachedIdToken(() => (cacheOf ? cacheOf(name) : { "cognito:username": claimOf(name), sub: subNow(name) })),
    getSession(cb) {
      const sub = () => (sessionSubOf ? sessionSubOf(name) : subNow(name));
      const give = () => cb(null, { isValid: () => true, getIdToken: () => ({ payload: { "cognito:username": claimOf(name), sub: sub() }, getJwtToken: () => "token-" + name + ":" + sub() }) });
      // offline: can't refresh, still signed in; revoked: the service refuses the refresh, and the library clears the session
      const answer = () => (offline.has(name) ? cb(new Error("Network error"))
        : revoked.has(name) ? (current === name && (current = null), cb({ code: "NotAuthorizedException" })) : give());
      const go = () => { answer(); if (afterLookup) { const f = afterLookup; afterLookup = null; f(); } };
      if (holdOnce) { const h = holdOnce; holdOnce = null; h.then(go); return; }
      const h = holds.get(name); if (h) h.then(go); else go();
    } });
  const g = loadGame({ fresh: true, elements: { authbox, ...elements }, setup: w => {
    w.localStorage.setItem("mg_progress", JSON.stringify(local));
    if (extraSetup) extraSetup(w);
    w.AmazonCognitoIdentity = { CognitoIdToken: FakeIdToken, CognitoUserPool: class { getCurrentUser() { return current ? userNamed(current) : null; } } };
    w.fetch = async (url, opts = {}) => {
      const req = { url: String(url), method: opts.method || "GET", body: opts.body,
        token: String(opts.headers?.Authorization || "").replace("Bearer ", "") };
      net.requests.push(req);
      return net.answer(req);
    };
    const realSet = w.setTimeout, realClear = w.clearTimeout;
    w.setTimeout = (fn, ms, ...a) => ms === 900 ? (saves.set(++serial, fn), serial) : realSet(fn, ms, ...a);
    w.clearTimeout = id => saves.has(id) ? saves.delete(id) : realClear(id);
  } });
  const doc = g.__window.document, make = doc.createElement;
  Object.defineProperty(doc, "createElement", { value: (...a) => recording(make(...a)), configurable: true });
  Object.defineProperty(doc, "createTextNode", { value: t => ({ textContent: String(t) }), configurable: true });
  current = bootUser || "ann";   // now the player has a stored session, as on a reload or after cogSignIn
  const runSaves = async () => { const fns = [...saves.values()]; saves.clear(); for (const f of fns) await f(); };
  const holdTokens = name => { let release; holds.set(name, new Promise(r => { release = r; })); return () => { holds.delete(name); release(); }; };
  return { g, net, runSaves, queuedSaves: () => saves.size, panel: () => authbox.textContent, authbox,
    signIn: name => { current = name; }, holdTokens, setSubOf: f => { subNow = f; },
    offline: (name, on = true) => { if (on) offline.add(name); else offline.delete(name); },
    revoke: name => { revoked.add(name); },
    setCache: f => { cacheOf = f; }, setSessionSubOf: f => { sessionSubOf = f; },
    holdNextLookup: () => { let release; holdOnce = new Promise(r => { release = r; }); return () => release(); },
    afterNextLookup: f => { afterLookup = f; }, releaseBoot: () => releaseBoot() };
}

// GET /progress answers `get`; PUT /progress answers `put` (default 200).
const answers = (get, put = () => reply(200, { ok: true })) => req =>
  /\/progress$/.test(req.url) ? (req.method === "PUT" ? put(req) : get(req)) : (() => { throw new Error("unexpected " + req.url); })();
const methods = net => net.requests.map(r => r.method);
const puts = net => net.requests.filter(r => r.method === "PUT");
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const tick = () => new Promise(r => setImmediate(r));
// The real server's PUT (backend/src/validate.mjs): it must accept the body, and its GET hands back the stored text
// without the name (progress-api.mjs) — what a second device then loads.
function serverKeeps(body) {
  const r = checkProgress(JSON.parse(body));
  assert.ok(r.ok, "the server accepts the PUT: " + r.error + " " + r.why);
  const p = JSON.parse(r.text); delete p.name; return p;
}
// The harness's audio nodes forget what is set on them: once the audio has started (initAudio returns early from then
// on), these buses stand in for the three the mixer sets, and keep their gain.
function keepBusGains(g) { const bus = () => ({ gain: { value: NaN }, connect() {}, disconnect() {} });
  g.voiceBus = bus(); g.jamBus = bus(); g.drumBus = bus(); }
async function freshDeviceLoads(stored) {
  const { g, panel } = cloudGame({ answer: answers(() => reply(200, clone(stored))) });
  await g.onSignedIn(false);
  assert.equal(g.cloudSync, "ready", "a fresh device loads what the server stored"); assert.match(panel(), /— loaded from cloud/);
  return g;
}

test("a pull that returns progress loads it, says so, and later saves push the loaded progress", async () => {
  const { g, net, runSaves, panel } = cloudGame();
  net.answer = answers(() => reply(200, clone(CLOUD)));
  await g.onSignedIn(false);
  assert.deepEqual(methods(net), ["GET"], "the sign-in itself only reads");
  assert.equal(lvl(g.progress), 3);
  assert.equal(g.cloudSync, "ready");
  assert.match(panel(), /Signed in as ann — progress syncs across your devices\. — loaded from cloud/);
  g.progress.packages.intro.level = 4;
  g.commitProgress(); await runSaves();
  const put = net.requests.at(-1);
  assert.equal(put.method, "PUT");
  assert.deepEqual(JSON.parse(put.body), clone(g.cloudCopy(g.progress)), "the save sends the whole progress but the name");
  assert.ok(!("name" in JSON.parse(put.body)), "the name stays on this device (TUN-93)");
});

test("a pull that returns 200 null (nothing saved yet) pushes this device's progress", async () => {
  const { g, net, panel } = cloudGame();
  net.answer = answers(() => reply(200, null));
  await g.onSignedIn(false);
  assert.deepEqual(methods(net), ["GET", "PUT"]);
  assert.equal(lvl(JSON.parse(net.requests[1].body)), 1);
  assert.ok(!("name" in JSON.parse(net.requests[1].body)), "the name stays on this device (TUN-93)");
  assert.equal(g.cloudSync, "ready");
  assert.match(panel(), /progress syncs across your devices\. — saved to cloud/);
});

for (const [name, fail] of Object.entries(FAILURES)) {
  test(`a pull that fails with ${name} pushes nothing, now or on a later save, and says the cloud is unreachable`, async () => {
    const { g, net, runSaves, panel, queuedSaves } = cloudGame();
    net.answer = answers(fail, () => assert.fail("a PUT after a failed pull"));
    await g.onSignedIn(false);
    assert.deepEqual(methods(net), ["GET"], "no PUT after the failed pull");
    assert.equal(lvl(g.progress), 1, "the player keeps this device's progress");
    assert.equal(g.cloudSync, "unreachable");
    assert.match(panel(), /Signed in as ann — /);
    assert.match(panel(), UNREACHABLE);
    assert.doesNotMatch(panel(), /syncs across|saved to cloud/);

    g.progress.packages.intro.level = 6;
    g.commitProgress();
    assert.equal(queuedSaves(), 0, "scheduleCloud queues no push");
    await runSaves();
    assert.equal(lvl(g.Store.get("progress")), 6, "the save still lands on this device");
    assert.equal(await g.cloudPush(), false);
    assert.deepEqual(methods(net), ["GET"], "neither a save nor a direct cloudPush sends anything");
    g.renderAuth();   // openHome re-renders the panel with no status
    assert.match(panel(), UNREACHABLE);
  });
}

test("TUN-159: a cloud garden whose fields can't be restored leaves this device's save exactly as it was, and says which field", async () => {
  for (const [name, [path, row]] of Object.entries(UNRESTORABLE)) {
    const { g, net, panel } = cloudGame();
    const warned = []; g.__window.console = { ...console, warn: (...a) => warned.push(a.map(String).join(" ")) };
    const before = g.__window.localStorage.getItem("mg_progress");
    const controls = () => JSON.stringify([g.tempoEl.value, g.instrEl.value, g.mix, g.speakOn, g.clickMode]);
    const live = controls();
    net.answer = answers(() => reply(200, row()), () => assert.fail(`${name}: a PUT after an unrestorable pull`));
    const r = await g.onSignedIn(false);
    assert.deepEqual({ ...r }, { signedIn: true, saved: false }, `${name}: still a sign-in`);
    assert.equal(g.__window.localStorage.getItem("mg_progress"), before, `${name}: nothing stored`);
    assert.equal(lvl(g.progress), 1, `${name}: nothing applied`);
    assert.equal(g.activePackageId(), "intro"); assert.equal(g.levelIdx, 1, `${name}: play stays on this device's level`);
    assert.match(panel(), UNREACHABLE, name);
    assert.equal(warned.length, 1, `${name}: one note for whoever is helping`);
    assert.ok(warned[0].endsWith("can't be restored, so it is left as it is " + path), `${name}: names ${path}, not "${warned[0]}"`);
    assert.equal(controls(), live, `${name}: the live controls are this device's`);
  }
  // A shape failure says so too, without reading a field it doesn't have.
  const { g, net } = cloudGame(); const warned = []; g.__window.console = { ...console, warn: (...a) => warned.push(a.map(String).join(" ")) };
  net.answer = answers(() => reply(200, 5));
  await g.onSignedIn(false);
  assert.deepEqual(warned.map(w => / its shape$/.test(w)), [true]);
});

for (const [name, row] of Object.entries(RESTORABLE)) {
  test(`TUN-159: a cloud garden with ${name} still loads`, async () => {
    const { g, net, panel } = cloudGame();
    net.answer = answers(() => reply(200, clone(row)));
    assert.equal(g.loadableProgress(clone(row)), true);
    await g.onSignedIn(false);
    assert.equal(g.cloudSync, "ready", name);
    assert.match(panel(), /— loaded from cloud/, name);
    assert.equal(JSON.stringify(g.Store.get("progress").packages), JSON.stringify(g.progress.packages), "the loaded garden is the stored one");
    assert.ok(Array.isArray(g.progress.instruments) && g.progress.instruments.includes("musicbox"), "instruments rebuilt where odd");
    const stages = g.PACKAGES.intro.levels.length;
    assert.ok(Number.isInteger(g.levelIdx) && g.levelIdx >= 0 && g.levelIdx < stages, `${name}: a real stage`);
  });
}

test("TUN-159: the loaded garden's level past the package's end is the last stage, and a level in range is kept", async () => {
  const { g, net } = cloudGame();
  net.answer = answers(() => reply(200, clone(RESTORABLE["a level past the package's end"])));
  await g.onSignedIn(false);
  assert.equal(g.levelIdx, g.PACKAGES.intro.levels.length - 1);
  const h = cloudGame(); h.net.answer = answers(() => reply(200, clone(CLOUD)));
  await h.g.onSignedIn(false);
  assert.equal(h.g.levelIdx, 3);
});

test("TUN-159: a legacy cloud garden without a usable instruments list still gets the instruments it earned; a list holding null is refused", async () => {
  // Pre-reveal: Garden Basics done, Footsteps (Pulse Woods: the marimba) visited, the old pluck voice (the guitar).
  const legacy = { ...clone(CLOUD), packages: { intro: { level: 3, maxLevel: 3, done: 4, completed: true }, footsteps: { level: 1, maxLevel: 1 } },
    settings: { voice: "pluck" } };
  for (const [name, instruments] of [["missing", undefined], ["an object", {}]]) {
    const { g, net, runSaves } = cloudGame();
    const row = { ...clone(legacy), instruments }; if (instruments === undefined) delete row.instruments;
    net.answer = answers(() => reply(200, clone(row)));
    await g.onSignedIn(false);
    assert.equal(g.cloudSync, "ready", name);
    for (const inst of ["musicbox", "marimba", "guitar"]) assert.ok(g.progress.instruments.includes(inst), `${name}: ${inst} unlocked`);
    g.commitProgress(); await runSaves();
    const stored = g.Store.get("progress").instruments, sent = JSON.parse(puts(net).at(-1).body).instruments;
    for (const inst of ["marimba", "guitar"]) { assert.ok(stored.includes(inst), `${name}: ${inst} stored`); assert.ok(sent.includes(inst), `${name}: ${inst} saved to the cloud`); }
  }
  const { g, net } = cloudGame();
  net.answer = answers(() => reply(200, { ...clone(legacy), instruments: [null] }), () => assert.fail("a PUT after a refused load"));
  await g.onSignedIn(false);
  assert.equal(g.cloudSync, "unreachable", "[null] would skip the migration and leave only the music box: refused");
});

test("TUN-159: boot's own resume of a cloud garden with a level of 0.5 keeps this device's garden, reads nothing aloud, and sends nothing", async () => {
  const row = UNRESTORABLE["a level of 0.5"][1]();
  const { g, net, runSaves, panel, releaseBoot } = cloudGame({ bootUser: "ann", holdBoot: true, elements: { instr: voiceSelect("marimba") },
    answer: routes({ get: () => reply(200, row), put: () => assert.fail("no PUT") }) });
  await tick();
  g.instrEl.value = "marimba"; assert.equal(g.instrEl.value, "marimba", "a stateful voice select, holding a real voice");
  // The device's garden as boot rendered it, before the cloud answers.
  const stored = g.__window.localStorage.getItem("mg_progress"), playing = JSON.stringify(g.progress), level = g.levelIdx;
  const controls = JSON.stringify([g.tempoEl.value, g.instrEl.value, g.mix, g.speakOn, g.clickMode]);
  let narrated = 0, applied = 0, scheduled = 0, played = 0; const narrate = g.narrate; g.narrate = (...a) => { narrated++; return narrate(...a); };
  const apply = g.applyProgress; g.applyProgress = () => { applied++; apply(); };
  const soon = g.openingSoon; g.openingSoon = (...a) => { scheduled++; return soon(...a); };
  const phrase = g.playPhrase; g.playPhrase = (...a) => { played++; return phrase(...a); };
  g.initAudio(); const clock = g.actx; g.actx = new Proxy(clock, { get: (o, k) => (k === "state" ? "running" : Reflect.get(o, k)) });   // a running clock
  releaseBoot(); for (let i = 0; i < 6; i++) await tick();
  await new Promise(r => setTimeout(r, 400));   // past the opening's 350 ms
  assert.deepEqual(methods(net), ["GET"]);
  assert.equal(g.cloudSync, "unreachable");
  assert.equal(g.__window.localStorage.getItem("mg_progress"), stored, "the device save survives");
  assert.equal(JSON.stringify(g.progress), playing); assert.equal(g.levelIdx, level);
  assert.equal(JSON.stringify([g.tempoEl.value, g.instrEl.value, g.mix, g.speakOn, g.clickMode]), controls, "this device's settings");
  assert.equal(applied, 0); assert.equal(narrated, 0, "the account's story is not read");
  assert.equal(scheduled, 0, "nor its opening melody scheduled"); assert.equal(played, 0, "nor played");
  assert.match(panel(), UNREACHABLE);
  g.renderAuth(); assert.match(panel(), UNREACHABLE, "the panel says so again when redrawn");
  g.commitProgress(); await runSaves();
  assert.deepEqual(puts(net), []);
});

test("TUN-159: the landing's sign-in to a cloud garden with a level of 0.5 keeps this device's garden and controls, plays and reads nothing, and sends nothing", async () => {
  const field = value => ({ value, focus() {}, addEventListener() {}, setAttribute() {} });
  for (const good of [true, false]) {   // the same sign-in to an ordinary garden is the positive control
    const { g, net, runSaves, panel } = cloudGame({ elements: { landingUser: field("ann"), landingPass: field("password1"), landingMsg: { textContent: "" }, instr: voiceSelect("marimba") } });
    g.instrEl.value = "marimba"; g.tempoEl.value = 123; g.tempoEl.oninput();   // a distinctive device voice and tempo
    net.answer = routes({ get: () => reply(200, good ? withLevel(clone(CLOUD), 4) : UNRESTORABLE["a level of 0.5"][1]()), put: () => reply(200, { ok: true }) });
    g.cogSignIn = async () => signedInSession({ "cognito:username": "ann", sub: "sub-ann" });
    const stored = g.__window.localStorage.getItem("mg_progress"), playing = JSON.stringify(g.progress), level = g.levelIdx;
    const controls = () => JSON.stringify([g.tempoEl.value, g.instrEl.value, g.mix, g.speakOn, g.clickMode]), live = controls();
    let narrated = 0, mapped = 0, scheduled = 0, played = 0; const narrate = g.narrate; g.narrate = (...a) => { narrated++; return narrate(...a); };
    const map = g.renderPkgs; g.renderPkgs = (...a) => { mapped++; return map(...a); };   // the real map, counted
    const soon = g.openingSoon; g.openingSoon = (...a) => { scheduled++; return soon(...a); };
    const phrase = g.playPhrase; g.playPhrase = (...a) => { played++; return phrase(...a); };
    await g.doLandingSignIn();
    // The harness's audio clock is a stub; present it as running, so a scheduled opening would really play.
    const clock = g.actx; g.actx = new Proxy(clock, { get: (o, k) => (k === "state" ? "running" : Reflect.get(o, k)) });
    await new Promise(r => setTimeout(r, 400));   // past the opening's 350 ms
    // Control: Garden Basics 5 has an opening melody, so the spies can see one when a garden is entered.
    if (good) { assert.equal(g.cloudSync, "ready"); assert.equal(g.levelIdx, 4, "control: the account's level");
      assert.ok(scheduled > 0, "control: its opening is scheduled"); assert.ok(played > 0, "control: and plays after 350 ms"); continue; }
    assert.deepEqual(methods(net), ["GET"]);
    assert.equal(g.cloudSync, "unreachable");
    assert.equal(g.__window.localStorage.getItem("mg_progress"), stored, "the device save survives");
    // The map's pkgProg makes a blank record, in memory only, for each package it draws: nothing of the account's.
    const blank = JSON.stringify({ level: 0, maxLevel: 0, completed: false }), was = JSON.parse(playing).packages;
    const now = JSON.parse(JSON.stringify(g.progress));
    for (const id of Object.keys(now.packages)) if (!(id in was) && JSON.stringify(now.packages[id]) === blank) delete now.packages[id];
    assert.equal(JSON.stringify(now), playing, "the live garden is this device's"); assert.equal(g.levelIdx, level);
    assert.equal(controls(), live, "the live controls are this device's");
    assert.equal(narrated, 0, "the account's story is not read");
    assert.equal(scheduled, 0, "nor its opening scheduled"); assert.equal(played, 0, "nor played");
    assert.match(panel(), UNREACHABLE);
    assert.ok(mapped >= 1, "the landing drew the map after the sign-in, over this device's garden");
    g.commitProgress(); await runSaves();
    assert.deepEqual(puts(net), []);
  }
});

test("TUN-159: a gain the sliders saved survives the mixer: load 29% melody, move only the band slider, and the melody stays 29%", async () => {
  // The mixer's controls, as the page has them: three 0–200 range inputs whose listeners the game adds at load.
  const slider = () => { const l = []; return { value: "100", addEventListener: (t, f) => { if (t === "input") l.push(f); }, fire() { l.forEach(f => f()); } }; };
  const els = { mixer: { onclick: null }, mixoverlay: { style: {} }, mixVoice: slider(), mixBand: slider(), mixDrums: slider(),
    mixVoiceV: { textContent: "" }, mixBandV: { textContent: "" }, mixDrumsV: { textContent: "" } };
  const { g, net, runSaves } = cloudGame({ elements: els });
  net.answer = answers(() => reply(200, settingsMix({ voice: 0.29, band: 1, drums: 0.5 })));
  await g.onSignedIn(false);
  assert.equal(g.cloudSync, "ready");
  assert.equal(g.mix.voice, 0.29);
  els.mixer.onclick();                        // open the mixer: the sliders show the gains
  assert.equal(+els.mixVoice.value, 29);
  els.mixBand.value = "80"; els.mixBand.fire();   // move only the band slider
  await runSaves();
  assert.equal(g.mix.voice, 0.29, "the melody gain in the audio state");
  assert.equal(g.Store.get("progress").settings.mix.voice, 0.29, "in storage");
  const sent = JSON.parse(puts(net).at(-1).body).settings.mix;
  assert.deepEqual([sent.voice, sent.band, sent.drums], [0.29, 0.8, 0.5], "and in the cloud save");
});

test("TUN-159: a mixer left open while boot's load is out shows the loaded gains, and moving one slider keeps the other two", async () => {
  const slider = () => { const l = []; return { value: "100", addEventListener: (t, f) => { if (t === "input") l.push(f); }, fire() { l.forEach(f => f()); } }; };
  const els = { mixer: { onclick: null }, mixoverlay: { style: {} }, mixVoice: slider(), mixBand: slider(), mixDrums: slider(),
    mixVoiceV: { textContent: "" }, mixBandV: { textContent: "" }, mixDrumsV: { textContent: "" } };
  const get = deferred();   // the load's own request, held while it is out
  const { g, net, runSaves } = cloudGame({ bootUser: "ann", elements: els, answer: answers(() => get.promise) });
  for (let i = 0; i < 4; i++) await tick();
  assert.deepEqual(methods(net), ["GET"], "the load's request is out"); assert.equal(g.cloudSync, "loading");
  els.mixer.onclick();   // the mixer opens on the device's gains while the request is out
  assert.deepEqual([+els.mixVoice.value, +els.mixBand.value, +els.mixDrums.value], [100, 100, 100]);
  get.resolve(reply(200, settingsMix({ voice: 0.29, band: 1, drums: 0.5 }))); for (let i = 0; i < 6; i++) await tick();
  assert.equal(g.cloudSync, "ready");
  assert.deepEqual([+els.mixVoice.value, +els.mixDrums.value], [29, 50], "the open mixer shows the loaded gains");
  assert.deepEqual([els.mixVoiceV.textContent, els.mixDrumsV.textContent], ["29%", "50%"], "…and its labels say so");
  els.mixBand.value = "80"; els.mixBand.fire();   // move only the band slider
  await runSaves();
  assert.deepEqual([g.mix.voice, g.mix.band, g.mix.drums], [0.29, 0.8, 0.5], "live");
  const stored = g.Store.get("progress").settings.mix;
  assert.deepEqual([stored.voice, stored.band, stored.drums], [0.29, 0.8, 0.5], "stored");
  const sent = JSON.parse(puts(net).at(-1).body).settings.mix;
  assert.deepEqual([sent.voice, sent.band, sent.drums], [0.29, 0.8, 0.5], "and sent");
});

test("TUN-159: a garden with no saved mix loads over a device whose own melody gain is damaged: the mixer is left alone", async () => {
  // The device's stored mix holds a gain that can't be converted; boot makes it the default (D18), so nothing meets it.
  const local = { ...clone(LOCAL), settings: { mix: { voice: THROWS, band: 1, drums: 1 } } };
  const row = { ...withLevel(clone(CLOUD), 3), settings: { voice: "piano", tempo: 96 } };   // no mix of its own
  const { g, panel } = cloudGame({ local, bootUser: "ann", answer: answers(() => reply(200, row)) });
  for (let i = 0; i < 8; i++) await tick();
  assert.equal(g.cloudSync, "ready", "the load succeeds");
  assert.equal(g.levelIdx, 3, "and the loaded level is on screen");
  assert.match(panel(), /— loaded from cloud/);
});

// D18 (GPT's design review, missing test 4): boot gives a damaged gain in this device's own save the default 1 and keeps
// the valid ones (a mute at 0, an exact 0.295), in the live mix and in the save, so neither the mixer nor the audio meets it.
test("D18: a damaged gain in this device's own save becomes the default at boot; the mixer, a grid note, the loaded stage's opening and later notes all work", async () => {
  const local = { ...clone(LOCAL), settings: { mix: { voice: THROWS, band: 0, drums: 0.295 } } };
  const row = { ...withLevel(clone(CLOUD), 4), settings: { voice: "piano", tempo: 96 } };   // Answer the Garden (index 4), no mix of its own
  const slider = () => { const l = []; return { value: "100", addEventListener: (t, f) => { if (t === "input") l.push(f); }, fire() { l.forEach(f => f()); } }; };
  let title = ""; const levelTitle = { get innerHTML() { return title; }, set innerHTML(v) { title = String(v); }, style: {} };
  const els = { levelTitle, mixer: { onclick: null }, mixoverlay: { style: {} }, mixVoice: slider(), mixBand: slider(), mixDrums: slider(),
    mixVoiceV: { textContent: "" }, mixBandV: { textContent: "" }, mixDrumsV: { textContent: "" }, speak: { onclick: null, classList: { toggle() {} } } };
  // The openings' 350 ms timers, caught to be fired by hand — and cancellable, as the real ones are.
  const get = deferred(); const openings = new Map(); let nextId = 0;
  const extraSetup = w => { const set = w.setTimeout, clear = w.clearTimeout;
    w.setTimeout = (fn, ms, ...a) => (ms === 350 ? (openings.set(--nextId, fn), nextId) : set(fn, ms, ...a));
    w.clearTimeout = id => (openings.has(id) ? openings.delete(id) : clear(id)); };
  const { g, net, runSaves, panel } = cloudGame({ local, bootUser: "ann", elements: els, extraSetup, answer: answers(() => get.promise) });
  for (let i = 0; i < 4; i++) await tick();
  assert.equal(g.cloudSync, "loading", "the load's request is out");
  assert.deepEqual({ ...g.mix }, { voice: 1, band: 0, drums: 0.295 }, "live: the damaged gain is the default, the others exact");
  assert.deepEqual({ ...g.progress.settings.mix }, { voice: 1, band: 0, drums: 0.295 }, "…and in this device's save");
  assert.match(title, /^Level 2\//, "the device's own level on screen");
  els.mixer.onclick();   // the mixer opens: no conversion throws
  assert.deepEqual([+els.mixVoice.value, +els.mixBand.value, +els.mixDrums.value], [100, 0, 30]);
  g.cellClick(3, 2, g.cells[3][2]);   // a real grid action starts the audio
  assert.ok(g.actx && g.reverb, "the audio set-up finished: the reverb exists");
  g.openPkg("intro", 1);   // Home: enter Garden Basics at the device's level while the load is out — openings play from now on
  openings.clear();
  keepBusGains(g); g.applyMix();
  assert.equal(g.voiceBus.gain.value, 1); assert.equal(g.jamBus.gain.value, 0); assert.ok(Math.abs(g.drumBus.gain.value - 0.45 * 0.295) < 1e-6);
  get.resolve(reply(200, row)); for (let i = 0; i < 8; i++) await tick();
  assert.equal(g.cloudSync, "ready"); assert.match(panel(), /— loaded from cloud/);
  assert.match(title, /^Level 5\/\d+: Answer the Garden/, "the visible title is the loaded stage's");
  // The loaded stage's opening: its own 350 ms timer, fired on a running clock, books its three echo notes; then a note.
  assert.equal(openings.size, 1, "the loaded stage scheduled its opening, and it is the only one still live");
  const clock = g.actx; g.actx = new Proxy(clock, { get: (o, k) => (k === "state" ? "running" : Reflect.get(o, k)) });
  const voices = []; const voice = g.voice; g.voice = (...a) => { voices.push(a); return voice(...a); };   // the notes as booked
  [...openings.values()][0]();
  assert.equal(voices.length, 3, "Answer the Garden's three echo notes were booked as voices");
  assert.deepEqual(voices.map(v => v[1]), [9, 7, 9].map(r => g.midiToFreq(g.MIDI[r])), "at the echo's pitches");
  const sd = g.stepDur() / 1000;
  assert.ok(Math.abs(voices[1][2] - voices[0][2] - sd) < 1e-6 && Math.abs(voices[2][2] - voices[1][2] - sd) < 1e-6, "one column apart");
  const heard = voices.length; g.cellClick(4, 3, g.cells[4][3]);
  assert.ok(voices.length > heard, "and a later grid note sounds");
  assert.deepEqual({ ...g.mix }, { voice: 1, band: 0, drums: 0.295 }, "the valid siblings are kept through the load");
  // A settings upload carries them, and the server takes it.
  els.speak.onclick(); await runSaves();
  const sent = serverKeeps(puts(net).at(-1).body);
  assert.deepEqual(sent.settings.mix, { voice: 1, band: 0, drums: 0.295 });
  assert.equal(lvl(sent), 4, "with the loaded level");
});

test("D18: a package-only upload of this device's own garden carries the repaired mix, and the server takes it (sign-up and an explicit-null load)", async () => {
  for (const up of [true, false]) {
    const local = { ...clone(LOCAL), settings: { mix: { voice: THROWS, band: 0, drums: 0.295, loud: 2 } } };
    const { g, net } = cloudGame({ local });
    net.answer = answers(() => reply(200, null));
    await g.onSignedIn(up);
    const body = puts(net); assert.equal(body.length, 1, up ? "the sign-up's one PUT" : "the explicit-null load's one PUT");
    assert.deepEqual(serverKeeps(body[0].body).settings.mix, { voice: 1, band: 0, drums: 0.295 }, "only the three gains, the damaged one the default");
  }
  // A stored mix that isn't a record is dropped from the device's save: the server would refuse the whole garden.
  for (const bad of [false, [], "loud", null]) {
    const { g, net } = cloudGame({ local: { ...clone(LOCAL), settings: { voice: "piano", mix: bad } } });
    assert.deepEqual({ ...g.mix }, { voice: 1, band: 1, drums: 1 }, `${JSON.stringify(bad)}: the default mix`);
    net.answer = answers(() => reply(200, null)); await g.onSignedIn(true);
    assert.ok(!("mix" in serverKeeps(puts(net)[0].body).settings), `${JSON.stringify(bad)}: dropped, and the server takes the garden`);
  }
  // The same damaged gain in a CLOUD garden is refused before anything is stored: never repaired on the load path.
  const { g, net } = cloudGame(); const before = g.__window.localStorage.getItem("mg_progress");
  net.answer = answers(() => reply(200, settingsMix({ voice: THROWS, band: 0, drums: 0.295 })), () => assert.fail("a PUT after a refused load"));
  await g.onSignedIn(false);
  assert.equal(g.cloudSync, "unreachable"); assert.equal(g.__window.localStorage.getItem("mg_progress"), before);
});

// D18 (missing test 1): a gain between the sliders' whole percents is kept everywhere, and what goes up comes back.
test("D18: a device melody gain of 0.004 survives a settings save through the real server and loads on a fresh device; so does a loaded garden's, through a package save", async () => {
  // A settings save: this device's 0.004, a loaded garden with no mix of its own, read-aloud toggled.
  const local = { ...clone(LOCAL), settings: { mix: { voice: 0.004, band: 1, drums: 1 } } };
  const row = { ...withLevel(clone(CLOUD), 3), settings: { voice: "piano", tempo: 96 } };
  const els = { speak: { onclick: null, classList: { toggle() {} } } };
  const a = cloudGame({ local, elements: els });
  a.net.answer = answers(() => reply(200, clone(row)));
  await a.g.onSignedIn(false);
  assert.equal(a.g.cloudSync, "ready"); assert.equal(a.g.mix.voice, 0.004, "the device's exact gain, live");
  els.speak.onclick(); await a.runSaves();
  assert.equal(puts(a.net).length, 1, "one PUT");
  const kept = serverKeeps(puts(a.net)[0].body);
  assert.equal(kept.settings.mix.voice, 0.004, "the server keeps it exactly");
  const fresh = await freshDeviceLoads(kept);
  assert.equal(lvl(fresh.progress), 3); assert.equal(fresh.levelIdx, 3, "the level"); assert.equal(fresh.mix.voice, 0.004, "and the exact gain");
  // A package save carrying the stored settings of a loaded garden whose own mix holds 0.004 and 0.295.
  const b = cloudGame();
  b.net.answer = answers(() => reply(200, { ...withLevel(clone(CLOUD), 3), settings: { voice: "piano", tempo: 96, mix: { voice: 0.004, band: 1, drums: 0.295 } } }));
  await b.g.onSignedIn(false);
  assert.equal(b.g.cloudSync, "ready", "a garden with sub-percent gains loads (D18)");
  await b.runSaves(); const before = puts(b.net).length;   // the save the restore's own render queued
  b.g.setPlayScope({ kind: "package", packageId: "intro" }, { levelIdx: 5 }); b.g.savePackageProgress(); await b.runSaves();
  assert.equal(puts(b.net).length, before + 1, "the package save is one more PUT");
  const kept2 = serverKeeps(puts(b.net).at(-1).body);
  assert.equal(lvl(kept2), 5, "carrying the new level");
  assert.deepEqual([kept2.settings.mix.voice, kept2.settings.mix.drums], [0.004, 0.295]);
  const fresh2 = await freshDeviceLoads(kept2);
  assert.deepEqual([fresh2.mix.voice, fresh2.mix.band, fresh2.mix.drums], [0.004, 1, 0.295]); assert.equal(fresh2.levelIdx, 5);
});

// D18 (missing test 2): each slider changes only its own gain; an untouched sub-percent gain keeps its exact value.
test("D18: with the load out, the mixer open, then 0.004 and 0.295 loaded, moving only Band keeps the other two exactly; moving Melody changes it; Reset sets all three to 1", async () => {
  const slider = () => { const l = []; return { value: "100", addEventListener: (t, f) => { if (t === "input") l.push(f); }, fire() { l.forEach(f => f()); } }; };
  const els = { mixer: { onclick: null }, mixoverlay: { style: {} }, mixVoice: slider(), mixBand: slider(), mixDrums: slider(), mixReset: { onclick: null },
    mixVoiceV: { textContent: "" }, mixBandV: { textContent: "" }, mixDrumsV: { textContent: "" } };
  const get = deferred();
  const { g, net, runSaves } = cloudGame({ bootUser: "ann", elements: els, answer: answers(() => get.promise) });
  for (let i = 0; i < 4; i++) await tick();
  els.mixer.onclick();
  get.resolve(reply(200, settingsMix({ voice: 0.004, band: 1, drums: 0.295 }))); for (let i = 0; i < 6; i++) await tick();
  assert.equal(g.cloudSync, "ready");
  assert.deepEqual([+els.mixVoice.value, +els.mixBand.value, +els.mixDrums.value], [0, 100, 30], "the sliders show whole percents");
  g.initAudio(); keepBusGains(g);   // the audio already started: onMixSlide's initAudio keeps these buses
  await runSaves();   // the save the restore's own render queued
  const three = o => [o.voice, o.band, o.drums];
  // One PUT per action; its whole body taken by the server; its gains restored exactly on a fresh device.
  const action = async (name, act, want) => {
    const n = puts(net).length; act(); await runSaves();
    assert.equal(puts(net).length, n + 1, `${name}: one PUT`);
    const kept = serverKeeps(puts(net).at(-1).body);
    assert.deepEqual(three(kept.settings.mix), want, `${name}: sent, and kept by the server`);
    assert.deepEqual(three((await freshDeviceLoads(kept)).mix), want, `${name}: a fresh device`);
  };
  await action("Band", () => { els.mixBand.value = "80"; els.mixBand.fire(); }, [0.004, 0.8, 0.295]);
  assert.deepEqual(three(g.mix), [0.004, 0.8, 0.295], "live");
  const near = (x, y) => Math.abs(x - y) < 1e-6;
  assert.ok(near(g.voiceBus.gain.value, 0.004) && near(g.jamBus.gain.value, 0.45 * 0.8) && near(g.drumBus.gain.value, 0.45 * 0.295), "the audio buses");
  assert.deepEqual(three(g.Store.get("progress").settings.mix), [0.004, 0.8, 0.295], "stored");
  await action("Melody", () => { els.mixVoice.value = "50"; els.mixVoice.fire(); }, [0.5, 0.8, 0.295]);   // an explicit whole percent
  await action("Reset", () => els.mixReset.onclick(), [1, 1, 1]);
});

// TUN-165: a gain that sounds below 1% must not read as a mute. The label alone says so: the stored gain stays as it is.
test("TUN-165: a gain above 0 and below 1% is labelled <1%, a mute 0%, a whole percent itself; opening the mixer or moving another slider keeps it", () => {
  const slider = () => { const l = []; return { value: "100", addEventListener: (t, f) => { if (t === "input") l.push(f); }, fire() { l.forEach(f => f()); } }; };
  const open = mix => {
    const els = { mixer: { onclick: null }, mixoverlay: { style: {} }, mixVoice: slider(), mixBand: slider(), mixDrums: slider(), mixReset: { onclick: null },
      mixVoiceV: { textContent: "" }, mixBandV: { textContent: "" }, mixDrumsV: { textContent: "" } };
    const { g } = cloudGame({ local: { ...clone(LOCAL), settings: { mix } }, elements: els });
    els.mixer.onclick();
    return { g, els, labels: () => [els.mixVoiceV, els.mixBandV, els.mixDrumsV].map(e => e.textContent),
      move(s, v) { els[s].value = v; els[s].fire(); }, live: () => [g.mix.voice, g.mix.band, g.mix.drums],
      stored: () => { const m = g.Store.get("progress").settings.mix; return [m.voice, m.band, m.drums]; } };
  };
  // Each bus in each state, so a label that reads another bus's gain is caught.
  assert.deepEqual(open({ voice: 0.004, band: 0, drums: 0.3 }).labels(), ["<1%", "0%", "30%"]);
  assert.deepEqual(open({ voice: 0.3, band: 0.004, drums: 0 }).labels(), ["30%", "<1%", "0%"]);
  assert.deepEqual(open({ voice: 0, band: 0.3, drums: 0.004 }).labels(), ["0%", "30%", "<1%"]);
  // The edges: the smallest gain; 0.007 and 0.0099, which round to 1%; exactly 1%; just above it; the top.
  assert.deepEqual(open({ voice: Number.MIN_VALUE, band: 0.007, drums: 0.0099 }).labels(), ["<1%", "<1%", "<1%"]);
  assert.deepEqual(open({ voice: 0.01, band: 0.012, drums: 2 }).labels(), ["1%", "1%", "200%"]);
  // Every whole percent reads as the slider does.
  const all = open({ voice: 1, band: 1, drums: 1 });
  for (let n = 0; n <= 200; n++) { all.move("mixVoice", String(n)); assert.equal(all.labels()[0], n + "%"); }

  const m = open({ voice: 0.004, band: 1, drums: 0.007 });
  assert.deepEqual(m.live(), [0.004, 1, 0.007], "opening the mixer changes no gain"); assert.deepEqual(m.stored(), [0.004, 1, 0.007]);
  m.move("mixBand", "80");
  assert.deepEqual(m.labels(), ["<1%", "80%", "<1%"], "another slider's move leaves the label");
  assert.deepEqual(m.live(), [0.004, 0.8, 0.007], "…and the gain"); assert.deepEqual(m.stored(), [0.004, 0.8, 0.007]);
  m.move("mixVoice", "1"); assert.equal(m.labels()[0], "1%"); assert.equal(m.live()[0], 0.01);
  m.move("mixVoice", "0"); assert.equal(m.labels()[0], "0%", "moved to 0: a mute"); assert.equal(m.live()[0], 0);
  assert.equal(m.labels()[2], "<1%");
  m.els.mixReset.onclick();
  assert.deepEqual(m.labels(), ["100%", "100%", "100%"]); assert.deepEqual(m.live(), [1, 1, 1]); assert.deepEqual(m.stored(), [1, 1, 1]);
});

// D18 (missing test 3, as the design follow-up revised it): boot aligns this device's own tempo with the dial.
test("D18: boot turns this device's stored tempo into the number the dial plays; sign-up and an explicit-null load send it, the server takes it, and a fresh device loads it", async () => {
  // A plain object converts to text the native range input can't read: it takes its midpoint, 110. An object whose
  // conversion throws is never taken: the dial keeps its starting 108 (GPT's review 10, finding 5).
  const CASES = [["96.5", 96.5, 97], ["the legacy string \"96\"", "96", 96], ["300", 300, 180], ["0, which the dial never took", 0, 108],
    ["a conversion that throws", THROWS, 108], ["a plain object", {}, 110], ["a list the dial reads as 96", [96], 96]];
  for (const [name, stored, plays] of CASES) for (const up of [true, false]) {
    const local = { ...clone(LOCAL), settings: { tempo: stored } };
    const { g, net, panel } = cloudGame({ local });
    assert.equal(+g.tempoEl.value, plays, `${name}: the dial`);
    assert.equal(g.progress.settings.tempo, plays, `${name}: the device's save says what plays`);
    assert.equal(g.Store.get("progress").settings.tempo, plays, `${name}: boot's own first save stores it`);
    net.answer = answers(() => reply(200, null));
    await g.onSignedIn(up);
    assert.equal(puts(net).length, 1, `${name}: ${up ? "sign-up" : "explicit null"} sends once`);
    assert.match(panel(), /— saved to cloud/, name);
    const fresh = await freshDeviceLoads(serverKeeps(puts(net)[0].body));
    assert.equal(+fresh.tempoEl.value, plays, `${name}: the fresh device plays it`);
  }
  // Only a stored tempo: a save without one is left without one.
  const { g } = cloudGame(); assert.ok(!("tempo" in g.progress.settings));
});

const HELD = /your garden is kept on this device for now: its tempo can't go up to the cloud as it is\. Move the Tempo slider, and the game tries again\./;
test("D18: a tempo the cloud can't take back holds the upload — sign-up and an explicit-null load send nothing, say so truthfully, keep the garden; moving the slider sends it", async () => {
  for (const up of [true, false]) {
    const { g, net, runSaves, panel } = cloudGame();
    g.progress.settings.tempo = 96.5;   // a state only an old garden's load can leave now: boot aligns this device's own
    net.answer = answers(() => reply(200, null), req => (JSON.parse(req.body).settings.tempo === 97 ? reply(200, { ok: true }) : assert.fail("a PUT of the held tempo")));
    const r = await g.onSignedIn(up);
    assert.deepEqual({ ...r }, { signedIn: true, saved: false, held: true });
    assert.equal(puts(net).length, 0, "nothing sent");
    assert.equal(g.cloudSync, "ready", "writes stay on"); assert.equal(g.cloudResting, false, "no outage is reported");
    assert.match(panel(), HELD); assert.doesNotMatch(panel(), /resting|syncs across|saved to cloud/);
    assert.equal(lvl(g.progress), 1, "the device's garden plays on");
    g.progress.packages.intro.level = 2; g.commitProgress(); await runSaves();
    assert.equal(puts(net).length, 0, "a later package save is held too"); assert.equal(lvl(g.Store.get("progress")), 2, "and kept on this device");
    g.tempoEl.value = 97; g.tempoEl.oninput(); g.tempoEl.onchange(); await runSaves();   // the player sets a tempo
    assert.equal(puts(net).length, 1);
    const kept = serverKeeps(puts(net)[0].body); assert.equal(kept.settings.tempo, 97); assert.equal(lvl(kept), 2);
    assert.doesNotMatch(panel(), HELD, "the held line clears after a save goes up");
  }
});

test("D18: an old cloud garden with a legacy tempo string, or a null tempo, loads; its next upload is held until the slider sets a tempo", async () => {
  for (const tempo of ["96", null]) {
    const els = { speak: { onclick: null, classList: { toggle() {} } } };
    const { g, net, runSaves, panel } = cloudGame({ elements: els });
    net.answer = answers(() => reply(200, settingsWith({ tempo })), req => { const t = JSON.parse(req.body).settings.tempo; return Number.isInteger(t) ? reply(200, { ok: true }) : assert.fail("a PUT of tempo " + t); });
    await g.onSignedIn(false);
    assert.equal(g.cloudSync, "ready", `${tempo}: loads`);
    if (tempo) assert.equal(+g.tempoEl.value, 96, "and plays at 96");
    g.commitProgress(); await runSaves();   // a scheduled package save sends the loaded settings as stored
    assert.equal(puts(net).length, 0, `${tempo}: held`); assert.match(panel(), HELD);
    els.speak.onclick(); await runSaves();   // a settings save writes the dial's number
    assert.equal(puts(net).length, 1);
    assert.equal(serverKeeps(puts(net)[0].body).settings.tempo, +g.tempoEl.value);
    assert.doesNotMatch(panel(), HELD);
  }
  // An account change clears the held line: after signing out and in again, a save that fails says the cloud is resting.
  const { g, net, panel, signIn } = cloudGame(); g.progress.settings.tempo = 96.5;
  net.answer = answers(() => reply(200, null)); await g.onSignedIn(true); assert.match(panel(), HELD);
  g.doSignOut(); g.progress.settings.tempo = 97; signIn("ann");
  net.answer = answers(() => reply(200, null), () => reply(500, { error: "server error" }));
  await g.onSignedIn(true);
  assert.equal(puts(net).length, 1, "the new sign-in's save was sent");
  assert.doesNotMatch(panel(), HELD); assert.match(panel(), /the cloud is resting just now/);
});

// D18 (missing test 5): the positive controls stay.
test("D18: every gain a slider can save (n/100 from 0 to 2), a numeric tempo at both ends and a legacy \"96\" load; a level of 0.5 is still refused", () => {
  const { g } = cloudGame();
  for (let n = 0; n <= 200; n++) assert.equal(g.loadableProgress(settingsMix({ voice: n / 100, band: n / 100, drums: n / 100 })), true, `${n}%`);
  for (const tempo of [40, 180, "96"]) assert.equal(g.loadableProgress(settingsWith({ tempo })), true, String(tempo));
  assert.equal(g.loadableProgress(UNRESTORABLE["a level of 0.5"][1]()), false);
});

// TUN-164, folded in by D19 (GPT's review 10, finding 1 and missing test 1): a famous tune's loan from before the load
// is not saved over the loaded garden's tempo by an unrelated settings save.
test("TUN-164: a famous tune borrowed the tempo before the sign-in; the loaded garden's 96 survives a mixer move and a read-aloud toggle, here and on a fresh device", async () => {
  for (const how of ["mixer", "read-aloud"]) {
    const slider = () => { const l = []; return { value: "100", addEventListener: (t, f) => { if (t === "input") l.push(f); }, fire() { l.forEach(f => f()); } }; };
    const els = { mixer: { onclick: null }, mixoverlay: { style: {} }, mixVoice: slider(), mixBand: slider(), mixDrums: slider(),
      mixVoiceV: { textContent: "" }, mixBandV: { textContent: "" }, mixDrumsV: { textContent: "" }, speak: { onclick: null, classList: { toggle() {} } } };
    const { g, net, runSaves } = cloudGame({ elements: els });
    g.tempoEl.value = 108; g.tempoEl.oninput(); g.placeFamous(g.FAMOUS.taps, g.FAMOUS_TEMPO.taps);   // the guest chose 108; Taps moves the slider
    assert.equal(g.playerTempo(), 108); assert.equal(+g.tempoEl.value, g.FAMOUS_TEMPO.taps);
    net.answer = answers(() => reply(200, settingsWith({ tempo: 96, mix: { voice: 0.004, band: 1, drums: 1 } })));
    await g.onSignedIn(false);
    assert.equal(g.cloudSync, "ready"); assert.equal(+g.tempoEl.value, 96, "the garden's tempo on the dial");
    await runSaves(); const n = puts(net).length;
    if (how === "mixer") { els.mixer.onclick(); els.mixBand.value = "70"; els.mixBand.fire(); } else els.speak.onclick();
    await runSaves();
    assert.equal(puts(net).length, n + 1, `${how}: one PUT`);
    const kept = serverKeeps(puts(net).at(-1).body);
    assert.equal(kept.settings.tempo, 96, `${how}: the cloud save keeps the garden's 96`);
    assert.equal(g.Store.get("progress").settings.tempo, 96, `${how}: stored`);
    const fresh = await freshDeviceLoads(kept);
    assert.equal(+fresh.tempoEl.value, 96, `${how}: a fresh device plays 96`); assert.equal(fresh.mix.voice, 0.004);
    if (how === "mixer") assert.equal(fresh.mix.band, 0.7, "and the edited Band gain");
  }
});

// TUN-166: the player's own tempo is kept apart from the slider (js/playback.js, tests/own-tempo.test.mjs).
const speakEl = () => ({ onclick: null, classList: { toggle() {} } });
const plainStart = g => { g.start = () => {}; };   // the tune's tempo is under test here, not the Transport
test("TUN-166: the loaded garden's 96 becomes the player's; Taps from the Jukebox after it plays at 40 and uploads 96", async () => {
  const els = { speak: speakEl() }, { g, net, runSaves } = cloudGame({ elements: els }); plainStart(g);
  g.tempoEl.value = 108; g.tempoEl.oninput(); g.placeFamous(g.FAMOUS.taps, g.FAMOUS_TEMPO.taps);
  net.answer = answers(() => reply(200, settingsWith({ tempo: "96" })));
  await g.onSignedIn(false); await runSaves();
  assert.strictEqual(g.playerTempo(), 96, "a number, whatever the garden kept"); assert.equal(+g.tempoEl.value, 96);
  g.playSong(g.famousToSong("taps")); assert.equal(+g.tempoEl.value, 40);
  els.speak.onclick(); await runSaves();
  assert.equal(serverKeeps(puts(net).at(-1).body).settings.tempo, 96, "uploaded");
  assert.equal(g.Store.get("progress").settings.tempo, 96, "stored");
});

test("TUN-166: the slider moved after the garden's 96 landed is a newer choice, and is what is stored and uploaded", async () => {
  // This is a finished move, with its change. The same number put back by a cancel is known fault 5, below (TUN-182).
  const els = { speak: speakEl() }, { g, net, runSaves } = cloudGame({ elements: els }); plainStart(g);
  g.tempoEl.value = 108; g.tempoEl.oninput(); g.playSong(g.famousToSong("taps")); g.tempoEl.value = 120; g.tempoEl.oninput();
  net.answer = answers(() => reply(200, settingsWith({ tempo: 96 }))); await g.onSignedIn(false); await runSaves();
  assert.equal(g.playerTempo(), 96, "the garden's, over the unfinished 120"); assert.equal(+g.tempoEl.value, 96);
  g.tempoEl.value = 40; g.tempoEl.oninput(); g.tempoEl.onchange(); await runSaves();
  assert.equal(g.playerTempo(), 40); assert.equal(g.Store.get("progress").settings.tempo, 40, "stored");
  assert.equal(serverKeeps(puts(net).at(-1).body).settings.tempo, 40, "uploaded");
});

// As the known faults in own-tempo.test.mjs: NOT what the game should do, but what it does and what the owner accepted (D47, D49).
const garden = async (own, tempo, { taps = false, drag = null } = {}) => {
  const els = { speak: speakEl(), jam: { onclick: null, style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false } } }, c = cloudGame({ elements: els }), { g, net, runSaves } = c; plainStart(g);
  g.tempoEl.value = own; g.tempoEl.oninput(); g.tempoEl.onchange(); if (taps) g.playSong(g.famousToSong("taps"));
  const move = v => { g.tempoEl.value = v; g.tempoEl.oninput(); }; if (drag !== null) move(drag);
  net.answer = answers(() => reply(200, settingsWith({ tempo }))); await g.onSignedIn(false); await runSaves();
  assert.equal(g.playerTempo(), tempo, "fixture: the garden's tempo landed");
  const up = () => serverKeeps(puts(net).at(-1).body), stored = () => g.Store.get("progress").settings.tempo;
  return { ...c, els, move, up, stored, setting: async () => { els.speak.onclick(); await runSaves(); } };
};
test("TUN-166, known fault 5 (TUN-182): a drag from before the garden landed, cancelled after it, replaces the garden's 96 here, in the cloud and on a fresh device; a fresh move is a choice", async () => {
  for (const [taps, first] of [[false, 108], [true, 40]]) {
    let x = await garden(108, 96, { taps, drag: 120 }); x.move(first);
    assert.equal(x.g.playerTempo(), first); assert.equal(x.stored(), 96, "the cancel itself stores nothing");
    await x.setting(); assert.equal(x.stored(), first, "stored"); assert.equal(x.up().settings.tempo, first, "uploaded");
    assert.equal(+(await freshDeviceLoads(x.up())).tempoEl.value, first, "a fresh device");
    x = await garden(108, 96, { taps, drag: 120 }); x.move(130); x.g.tempoEl.onchange(); await x.runSaves();
    assert.equal(x.stored(), 130); assert.equal(x.up().settings.tempo, 130, "a fresh move, uploaded");
  }
});
test("TUN-166 (TUN-182): a key that brings the slider back to the number it was focused at, after the garden moved it, is the player's but waits for the next settings save when the browser sends no change", async () => {
  const x = await garden(108, 107), n = puts(x.net).length; x.move(108); await x.runSaves();
  assert.equal(x.g.playerTempo(), 108); assert.equal(x.stored(), 107, "not stored yet: a reload now plays 107"); assert.equal(puts(x.net).length, n, "nor uploaded");
  await x.setting(); assert.equal(x.stored(), 108); assert.equal(x.up().settings.tempo, 108, "the next setting carries it");
});
test("TUN-166, known fault 3 (TUN-182): an unfinished number stored with another setting is uploaded, stays through a level's save, and goes with the next setting", async () => {
  const x = await garden(108, 96); x.move(150); await x.setting(); assert.equal(x.up().settings.tempo, 150, "mid-drag"); x.move(96);
  const n = puts(x.net).length; x.g.savePackageProgress(); await x.runSaves(); assert.equal(puts(x.net).length, n + 1, "fixture: a level's save uploads");
  assert.equal(x.up().settings.tempo, 150, "a level's save"); await x.setting(); assert.equal(x.up().settings.tempo, 96, "the next setting"); assert.equal(x.stored(), 96);
});
test("TUN-166: Jam turned on while Taps plays is a choice: the next setting stores and uploads the band's tempo", async () => {
  const x = await garden(108, 96, {}); x.g.playSong(x.g.famousToSong("taps")); x.els.jam.onclick(); const bpm = x.g.GROOVES[x.g.grooveIdx].bpm;
  assert.ok(![40, 96, 108].includes(bpm), "fixture: the band's own speed"); await x.setting();
  assert.equal(x.stored(), bpm); assert.equal(x.up().settings.tempo, bpm); assert.equal(+(await freshDeviceLoads(x.up())).tempoEl.value, bpm, "a fresh device");
});

test("TUN-166: a cloud garden with no tempo, a null one, a refused one, and one whose sign-in is over by the time it lands each leave the slider and the player's tempo as they were", async () => {
  const none = settingsWith({}); delete none.settings.tempo;
  for (const [name, body, loads] of [["absent", none, true], ["null", settingsWith({ tempo: null }), true],
    ["refused", settingsWith({ tempo: 96.5 }), false], ["stale", settingsWith({ tempo: 96 }), false]]) {
    const els = { speak: speakEl() }, { g, net, runSaves, signIn } = cloudGame({ elements: els }); plainStart(g);
    g.tempoEl.value = 120; g.tempoEl.oninput(); g.placeFamous(g.FAMOUS.taps, g.FAMOUS_TEMPO.taps);
    const held = deferred(); signIn("ann"); net.answer = answers(() => held.promise);
    const loading = g.onSignedIn(false); await tick();
    if (name === "stale") g.doSignOut();
    held.resolve(reply(200, body)); await loading; await runSaves();
    assert.equal(g.cloudSync === "ready", loads, name + ": fixture");
    assert.equal(+g.tempoEl.value, 40, name + ": the slider"); assert.equal(g.playerTempo(), 120, name + ": the player's own");
    els.speak.onclick(); assert.equal(g.Store.get("progress").settings.tempo, 120, name + ": stored");
  }
});

// GPT's review 10, finding 2 and missing test 2: a corrected tempo whose save fails says the cloud is resting.
test("D18: a held legacy tempo, corrected, whose save then fails says the cloud is resting — not to move the slider again; a later good save clears both", async () => {
  const els = { speak: { onclick: null, classList: { toggle() {} } } };
  let cloudBytes = JSON.stringify(settingsWith({ tempo: "96" })), down = false;
  const { g, net, runSaves, panel } = cloudGame({ elements: els });
  net.answer = answers(() => reply(200, JSON.parse(cloudBytes)), req => { if (down) return reply(503, { message: "Service Unavailable" });
    serverKeeps(req.body); cloudBytes = req.body; return reply(200, { ok: true }); });
  await g.onSignedIn(false);
  await runSaves();   // the save the restore's own render queued: held
  assert.equal(puts(net).length, 0); assert.match(panel(), HELD);
  const was = cloudBytes; down = true;
  g.tempoEl.value = 97; g.tempoEl.oninput(); g.tempoEl.onchange(); await runSaves();
  assert.equal(puts(net).length, 1, "the corrected garden was sent"); assert.equal(JSON.parse(puts(net)[0].body).settings.tempo, 97);
  assert.doesNotMatch(panel(), HELD, "the held line no longer speaks for it");
  assert.match(panel(), /the cloud is resting just now\. What you play is kept on this device/, "TUN-87's outage line");
  assert.equal(cloudBytes, was, "the cloud copy is unchanged"); assert.equal(g.Store.get("progress").settings.tempo, 97, "kept on this device");
  down = false; els.speak.onclick(); await runSaves();
  assert.equal(puts(net).length, 2); assert.doesNotMatch(panel(), HELD); assert.doesNotMatch(panel(), /resting/);
  assert.match(panel(), /progress syncs across your devices/);
});

// GPT's review 11, finding 3 and missing test 3: once a corrected tempo passes, the panel stops blaming it at once —
// while its save is still out, and when the token can't be refreshed (offline, the account still cached).
// While the save is out no failure is known, so the panel says progress syncs; a failure, once it comes, says resting
// (review 12, finding 3 and missing test 4).
test("D18: a corrected tempo clears the held line before the save's answer comes: the panel says progress syncs until a failure arrives, and offline that the cloud is resting; all recover", async () => {
  const RESTING = /the cloud is resting just now\. What you play is kept on this device/, SYNCS = /Signed in as ann — progress syncs across your devices\./;
  for (const way of ["a save still out", "a save still out, then refused", "offline"]) {
    const put = deferred(); let later = () => put.promise;
    const { g, net, runSaves, panel, offline } = cloudGame();
    net.answer = answers(() => reply(200, settingsWith({ tempo: "96" })), () => later());
    await g.onSignedIn(false); await runSaves();
    assert.match(panel(), HELD, `${way}: held`);
    if (way === "offline") offline("ann");
    g.tempoEl.value = 97; g.tempoEl.oninput(); g.tempoEl.onchange();
    const saving = runSaves(); for (let i = 0; i < 4; i++) await tick();
    assert.doesNotMatch(panel(), HELD, `${way}: the held line is gone at once`);
    if (way === "offline") {
      await saving; assert.equal(puts(net).length, 0, "nothing could be sent");
      assert.match(panel(), RESTING, "the outage is told");
      offline("ann", false); put.resolve(reply(200, { ok: true }));
      g.commitProgress(); await runSaves();
    } else {
      assert.equal(puts(net).length, 1, "the save is out");
      assert.match(panel(), SYNCS, `${way}: no failure is known yet`);
      const refused = way !== "a save still out";
      put.resolve(refused ? reply(503, { message: "Service Unavailable" }) : reply(200, { ok: true })); await saving;
      if (refused) { assert.match(panel(), RESTING, "the failure is told once it comes"); assert.doesNotMatch(panel(), HELD);
        later = () => reply(200, { ok: true }); g.commitProgress(); await runSaves(); }
    }
    assert.equal(serverKeeps(puts(net).at(-1).body).settings.tempo, 97);
    assert.match(panel(), SYNCS, `${way}: recovered`);
  }
});

// GPT's review 13, finding 1 and missing test 1: clearing the held line says nothing about the cloud. An outage an earlier
// call found is still told while the corrected save is out, until an answer comes.
test("D18: a song list that failed while the tempo was held: the corrected garden's save, still out, shows the cloud resting, not syncing; once it goes up, progress syncs", async () => {
  const put = deferred(); const { g, net, runSaves, panel } = cloudGame();
  net.answer = routes({ get: () => reply(200, settingsWith({ tempo: "96" })), put: () => put.promise, songs: () => reply(503, { message: "Service Unavailable" }) });
  await g.onSignedIn(false); await runSaves();
  assert.match(panel(), HELD); assert.equal(g.cloudResting, false);
  assert.equal(await g.cloudSongList(), null);
  assert.equal(g.cloudResting, true, "the song call found the cloud resting"); assert.match(panel(), HELD, "the tempo still speaks first");
  g.tempoEl.value = 97; g.tempoEl.oninput(); g.tempoEl.onchange();
  const saving = runSaves(); for (let i = 0; i < 4; i++) await tick();
  assert.equal(puts(net).length, 1, "the corrected save is out");
  assert.doesNotMatch(panel(), HELD, "the held line is gone"); assert.match(panel(), RESTING_SAVE, "the outage is still told"); assert.doesNotMatch(panel(), SYNCS);
  put.resolve(reply(200, { ok: true })); await saving;
  assert.equal(serverKeeps(puts(net)[0].body).settings.tempo, 97);
  assert.match(panel(), SYNCS, "the good save brings the sync claim back"); assert.doesNotMatch(panel(), RESTING_SAVE);
});

// GPT's review 12, finding 1 and missing test 1: the redraw that clears the held line checks the account too. When it is
// the first to find another player, or nobody, it ends the run, and the corrected garden isn't sent with the old token.
test("D18: the redraw that clears the held line finds another account, or nobody: sync goes off, nothing is sent, and the account's return writes nothing before a fresh load", async () => {
  for (const who of ["bea", null]) {
    const { g, net, runSaves, panel, signIn } = cloudGame();
    net.answer = answers(() => reply(200, settingsWith({ tempo: "96" })));
    await g.onSignedIn(false); await runSaves();
    assert.match(panel(), HELD); assert.equal(puts(net).length, 0);
    g.tempoEl.value = 97; g.tempoEl.oninput(); g.tempoEl.onchange();
    const real = g.renderAuth; let redraws = 0;
    g.renderAuth = status => { if (!redraws++) {   // the push's own check has passed; another tab acts just before the real redraw's
        assert.deepEqual([g._tempoHeld, g.cloudSync, g.accountIs("ann", "sub-ann")], [false, "ready", true], "the clearing redraw, still ann's run");
        signIn(who); }
      return real(status); };
    await runSaves(); g.renderAuth = real;
    assert.equal(redraws, 1, `${who}: the redraw ran`);
    assert.equal(g.cloudSync, "off", `${who}: sync is off`); assert.equal(puts(net).length, 0, `${who}: nothing sent`);
    assert.match(panel(), /Playing as a guest/); assert.equal(g.cloudResting, false, "no outage is reported");
    signIn("ann"); g.commitProgress(); await runSaves(); await g.cloudPush();
    assert.equal(puts(net).length, 0, `${who}: ann is back, but nothing goes up before a fresh load`);
    assert.equal(g.Store.get("progress").settings.tempo, 97, "the corrected garden is kept on this device");
  }
});

// GPT's review 12, missing test 3: offline with the tempo still unusable, the tempo is what holds the garden back.
test("D18: a push that can't refresh its token while the tempo is still unusable is held, not an outage: nothing sent, cloudResting as it was, writes on", async () => {
  for (const resting of [false, true]) {
    const { g, net, runSaves, panel, offline } = cloudGame();
    net.answer = answers(() => reply(200, settingsWith({ tempo: "96" })));
    await g.onSignedIn(false); g.cloudResting = resting; offline("ann");
    assert.equal(await g.cloudPush(), "held");
    assert.equal(puts(net).length, 0, "nothing sent"); assert.equal(g.cloudResting, resting, "cloudResting is unchanged");
    assert.equal(g.cloudSync, "ready", "writes stay on"); assert.match(panel(), HELD);
    offline("ann", false); g.tempoEl.value = 97; g.tempoEl.oninput(); g.tempoEl.onchange(); await runSaves();
    assert.equal(puts(net).length, 1, "and a corrected tempo goes up"); assert.equal(serverKeeps(puts(net)[0].body).settings.tempo, 97);
  }
});

// TUN-167 (GPT's review 12 of TUN-159, missing test 2): the held line is worked out from the garden's tempo whenever the
// panel draws, so nothing the corrected save waits for — its delay, a sign-in lookup that stalls — keeps it up.
test("TUN-167: a held tempo is corrected and the retry's sign-in lookup stalls: Home, reopened, no longer asks for a tempo; then the save goes up, or offline the cloud is resting", async () => {
  for (const [tempo, way] of [["96", "goes up"], ["96", "offline"], [null, "goes up"], [null, "offline"]]) {
    const { g, net, runSaves, panel, holdTokens, offline } = cloudGame(); const what = `${tempo}, ${way}`;
    net.answer = answers(() => reply(200, settingsWith({ tempo })), () => reply(200, { ok: true }));
    await g.onSignedIn(false); await runSaves();
    g.openHome(); assert.match(panel(), HELD, `${what}: held, and reopening Home still says so`); g.closeHome();
    g.tempoEl.value = 97; g.tempoEl.oninput(); g.tempoEl.onchange();
    g.openHome(); assert.doesNotMatch(panel(), HELD, `${what}: gone during the save's short wait`); assert.match(panel(), SYNCS); g.closeHome();
    const release = holdTokens("ann"), saving = runSaves(); for (let i = 0; i < 4; i++) await tick();
    g.openHome();
    assert.equal(puts(net).length, 0, "the lookup is still out");
    assert.doesNotMatch(panel(), HELD, `${what}: gone while the lookup is out`); assert.match(panel(), SYNCS, "no failure is known yet");
    if (way === "offline") offline("ann");
    release(); await saving; for (let i = 0; i < 4; i++) await tick();
    assert.doesNotMatch(panel(), HELD);
    if (way === "offline") { assert.equal(puts(net).length, 0); assert.match(panel(), RESTING_SAVE, "the outage is told"); }
    else { assert.equal(serverKeeps(puts(net)[0].body).settings.tempo, 97); assert.match(panel(), SYNCS); assert.doesNotMatch(panel(), RESTING_SAVE); }
  }
});

test("TUN-167: the slider moved while Home is open redraws the panel at once; a save that leaves the tempo unusable keeps the line; a sign-in form is never drawn over", async () => {
  const homeoverlay = { style: { display: "none" } }; const { g, net, panel, runSaves, queuedSaves, authbox } = cloudGame({ elements: { homeoverlay } });
  net.answer = answers(() => reply(200, settingsWith({ tempo: "96" })), () => reply(200, { ok: true }));
  await g.onSignedIn(false); await runSaves(); g.openHome();
  const row = authbox.kids[0]; g.commitProgress();
  assert.match(panel(), HELD, "a package save changes no tempo"); assert.ok(authbox.kids[0] === row, "and leaves the panel as drawn");
  await runSaves(); assert.equal(puts(net).length, 0, "held"); assert.equal(queuedSaves(), 0);
  g.tempoEl.value = 97; g.tempoEl.oninput(); g.tempoEl.onchange();
  assert.doesNotMatch(panel(), HELD, "gone with the save, before its timer"); assert.match(panel(), SYNCS);
  assert.equal(queuedSaves(), 1, "the redraw keeps the one save queued"); await runSaves();
  assert.equal(puts(net).length, 1, "and it goes up"); assert.equal(serverKeeps(puts(net)[0].body).settings.tempo, 97);
  // A sign-in form in the panel stays, whatever is saved.
  g.progress.settings = { ...g.progress.settings, tempo: "96" }; g.renderAuth(); assert.match(panel(), HELD);
  g.showSignInForm(); const form = authbox.kids[0];
  g.tempoEl.value = 98; g.tempoEl.oninput(); g.tempoEl.onchange(); await runSaves();
  assert.equal(authbox.kids.length, 1); assert.ok(authbox.kids[0] === form, "the form is untouched");
});

test("TUN-167: that redraw is the first to find another account, or nobody: sync goes off, the save just queued is dropped, and nothing is sent", async () => {
  for (const who of ["bea", null]) {
    const homeoverlay = { style: { display: "none" } }; const { g, net, panel, runSaves, queuedSaves, signIn } = cloudGame({ elements: { homeoverlay } });
    net.answer = answers(() => reply(200, settingsWith({ tempo: "96" })));
    await g.onSignedIn(false); await runSaves(); g.openHome(); assert.match(panel(), HELD);
    signIn(who); g.tempoEl.value = 97; g.tempoEl.oninput(); g.tempoEl.onchange();
    assert.equal(g.cloudSync, "off", `${who}: sync is off`); assert.match(panel(), /Playing as a guest/);
    assert.equal(queuedSaves(), 0, `${who}: the save just queued is dropped`);
    signIn("ann"); await runSaves(); g.commitProgress(); await runSaves();
    assert.equal(puts(net).length, 0, `${who}: nothing sent`); assert.equal(g.Store.get("progress").settings.tempo, 97, "kept on this device");
  }
});

test("TUN-167: a garden loaded with an unusable tempo says so from the first draw, though its first save's sign-in lookup stalls; after sign-out and a new sign-in the line follows the garden that sign-in loads", async () => {
  const { g, net, panel, runSaves, holdTokens, signIn } = cloudGame(); let row = settingsWith({ tempo: "96" });
  net.answer = answers(() => reply(200, clone(row)), () => assert.fail("a PUT of a held tempo"));
  await g.onSignedIn(false); assert.match(panel(), HELD); assert.doesNotMatch(panel(), SYNCS);
  const release = holdTokens("ann"), saving = runSaves(); for (let i = 0; i < 4; i++) await tick();
  g.openHome(); assert.match(panel(), HELD, "the lookup is out: the line already shows"); assert.doesNotMatch(panel(), SYNCS);
  g.cloudResting = true; g.renderAuth(); assert.match(panel(), HELD, "an outage doesn't hide it"); g.cloudResting = false;
  release(); await saving; assert.match(panel(), HELD);
  g.doSignOut(); assert.match(panel(), /Playing as a guest/); assert.doesNotMatch(panel(), HELD);
  signIn("ann"); row = clone(CLOUD); await g.onSignedIn(false);
  assert.doesNotMatch(panel(), HELD); assert.match(panel(), SYNCS);
});

test("TUN-167: a failed load over this device's unusable tempo tells of the load, not the tempo: this tab may not write", async () => {
  const { g, net, panel } = cloudGame(); g.progress.settings.tempo = 96.5;
  net.answer = answers(() => reply(503, {}), () => assert.fail("a PUT after a failed load"));
  await g.onSignedIn(false); assert.equal(g.cloudSync, "unreachable");
  g.openHome(); assert.doesNotMatch(panel(), HELD); assert.match(panel(), UNREACHABLE);
});

// GPT's review 10, missing test 5: the check reads the garden as it is when the token comes back, and a new sign-in
// straight from a held run starts afresh.
test("D18: a push waiting for its token checks the garden as it is when the token comes back; a new sign-in from a held run shows its own outcome", async () => {
  for (const [from, to, sent] of [[96.5, 97, true], [97, 96.5, false]]) {
    const { g, net, runSaves, panel, holdTokens } = cloudGame();
    net.answer = answers(() => reply(200, null)); g.progress.settings.tempo = 97;
    await g.onSignedIn(false); const n = puts(net).length;
    g.progress.settings = { ...g.progress.settings, tempo: from }; g.commitProgress();
    const release = holdTokens("ann"); const pushing = runSaves(); await tick();
    g.progress.settings = { ...g.progress.settings, tempo: to };   // a new settings object while the lookup waits, as a settings save makes
    release(); await pushing; for (let i = 0; i < 4; i++) await tick();
    if (sent) { assert.equal(puts(net).length, n + 1, `${from}→${to}: sent`); assert.equal(serverKeeps(puts(net).at(-1).body).settings.tempo, 97); }
    else { assert.equal(puts(net).length, n, `${from}→${to}: held`); assert.match(panel(), HELD); }
  }
  // Held, then a new sign-in with no sign-out between: its failed save says the cloud is resting.
  const { g, net, panel } = cloudGame(); g.progress.settings.tempo = 96.5;
  net.answer = answers(() => reply(200, null)); await g.onSignedIn(true); assert.match(panel(), HELD);
  g.progress.settings.tempo = 97; net.answer = answers(() => reply(200, null), () => reply(500, { error: "server error" }));
  await g.onSignedIn(true);
  assert.doesNotMatch(panel(), HELD); assert.match(panel(), /the cloud is resting just now/);
  // Held, then a new sign-in that loads a good garden and sends nothing: the panel speaks for the new sign-in.
  const h = cloudGame(); h.g.progress.settings.tempo = 96.5;
  h.net.answer = answers(() => reply(200, null)); await h.g.onSignedIn(true); assert.match(h.panel(), HELD);
  h.net.answer = answers(() => reply(200, clone(CLOUD)), () => assert.fail("no PUT: the load sends nothing"));
  await h.g.onSignedIn(false);
  assert.doesNotMatch(h.panel(), HELD); assert.match(h.panel(), /progress syncs across your devices\. — loaded from cloud/);
});

test("TUN-159: a legacy tool with more pitches than offsets loads into the bag and the store exactly; a damaged one is dropped", async () => {
  const legacy = { offs: [0, 2], midis: [60, 64, 67] };
  const { g, net, runSaves } = cloudGame();
  net.answer = answers(() => reply(200, intro({ level: 1, toolbox: [TOOL, legacy, { offs: "x" }] })));
  await g.onSignedIn(false);
  assert.equal(g.cloudSync, "ready");
  assert.deepEqual(JSON.parse(JSON.stringify(g.toolbox)), [TOOL, legacy], "the live bag holds both tools, exactly");
  g.savePackageProgress(); await runSaves();
  assert.deepEqual(g.Store.get("progress").packages.intro.toolbox, [TOOL, legacy], "and stores them exactly");
  assert.deepEqual(JSON.parse(puts(net).at(-1).body).packages.intro.toolbox, [TOOL, legacy]);
});
test("a save made while the pull is still in flight sends nothing", async () => {
  const { g, net, runSaves, panel } = cloudGame();
  const get = deferred();
  net.answer = answers(() => get.promise, () => assert.fail("a PUT before the pull came back"));
  const signingIn = g.onSignedIn(false);
  await tick();
  assert.equal(g.cloudSync, "loading");
  assert.match(panel(), /Signed in as ann — loading your progress…/);
  g.commitProgress(); await runSaves();
  assert.deepEqual(methods(net), ["GET"]);
  get.resolve(reply(429, {}));
  await signingIn;
  assert.deepEqual(methods(net), ["GET"]);
});

test("signing up pushes the guest's progress without reading the cloud first", async () => {
  const { g, net, panel } = cloudGame();
  net.answer = answers(() => assert.fail("sign-up must not pull"));
  await g.onSignedIn(true);
  assert.deepEqual(methods(net), ["PUT"]);
  assert.equal(lvl(JSON.parse(net.requests[0].body)), 1);
  assert.ok(!("name" in JSON.parse(net.requests[0].body)), "the name stays on this device (TUN-93)");
  assert.equal(g.cloudSync, "ready");
  assert.match(panel(), /progress syncs across your devices\. — saved to cloud/);
});

test("the next sign-in after a failed pull tries again, and a success turns saving back on", async () => {
  const { g, net, runSaves, panel } = cloudGame();
  net.answer = answers(FAILURES["429"]);
  await g.onSignedIn(false);
  assert.equal(g.cloudSync, "unreachable");
  net.answer = answers(() => reply(200, clone(CLOUD)));
  await g.onSignedIn(false);   // what the next page load (boot's resume path) or sign-in does
  assert.deepEqual(methods(net), ["GET", "GET"]);
  assert.equal(lvl(g.progress), 3);
  assert.match(panel(), /progress syncs across your devices/);
  g.commitProgress(); await runSaves();
  assert.equal(net.requests.at(-1).method, "PUT");
});

test("signing out stops saves reaching the cloud, and drops a save already queued", async () => {
  const { g, net, runSaves } = cloudGame();
  net.answer = answers(() => reply(200, clone(CLOUD)));
  await g.onSignedIn(false);
  const before = net.requests.length;
  g.commitProgress();   // queued, not yet sent
  g.doSignOut();
  assert.equal(g.cloudSync, "off");
  await runSaves();
  g.commitProgress(); await runSaves();
  assert.equal(net.requests.length, before, "nothing sent after signing out");
});

test("a save answered 429 is not retried, and the next save sends the whole progress again", async () => {
  const { g, net, runSaves } = cloudGame();
  let putStatus = 200;
  net.answer = answers(() => reply(200, clone(CLOUD)), () => reply(putStatus, {}));
  await g.onSignedIn(false);
  await runSaves();   // anything the load itself queued
  const before = net.requests.length;

  putStatus = 429;
  g.progress.packages.intro.maxLevel = 7;
  g.commitProgress(); await runSaves();
  assert.deepEqual(methods(net).slice(before), ["PUT"], "one PUT, answered 429");
  await runSaves();
  assert.equal(net.requests.length, before + 1, "and no retry");

  putStatus = 200;
  g.progress.packages.intro.level = 4;
  g.commitProgress(); await runSaves();
  const put = net.requests.at(-1);
  assert.equal(net.requests.length, before + 2);
  assert.deepEqual(JSON.parse(put.body), clone(g.cloudCopy(g.progress)), "the whole progress, the 429'd change included");
  assert.equal(JSON.parse(put.body).packages.intro.maxLevel, 7);
});

// ---- Runs: a load or push begun for one sign-in must not act after sign-out or another sign-in (GPT, PR review) ----

for (const late of ["null", "progress"]) {
  test(`ann's load answering ${late} after she signed out and bea's load failed changes nothing`, async () => {
    const { g, net, runSaves, signIn, panel } = cloudGame();
    const annGet = deferred();
    net.answer = answers(req => req.token === "token-ann:sub-ann" ? annGet.promise : reply(429, {}),
      () => assert.fail("no PUT may be sent"));
    const annSignIn = g.onSignedIn(false);
    await tick();
    g.doSignOut(); signIn("bea");
    await g.onSignedIn(false);
    assert.equal(g.cloudSync, "unreachable");

    annGet.resolve(reply(200, late === "null" ? null : clone(CLOUD)));
    await annSignIn;
    assert.equal(lvl(g.progress), 1, "ann's cloud progress is not applied to bea's visit");
    assert.equal(g.cloudSync, "unreachable", "bea stays blocked");
    assert.match(panel(), /Signed in as bea — /);
    assert.match(panel(), UNREACHABLE);
    g.commitProgress(); await runSaves();
    assert.deepEqual(puts(net), []);
  });
}

test("a load that comes back after the player signed out applies nothing", async () => {
  const { g, net, runSaves } = cloudGame();
  const get = deferred();
  net.answer = answers(() => get.promise, () => assert.fail("no PUT may be sent"));
  const signingIn = g.onSignedIn(false);
  await tick();
  g.doSignOut();
  get.resolve(reply(200, clone(CLOUD)));
  await signingIn;
  assert.equal(lvl(g.progress), 1, "the signed-out visit keeps this device's progress");
  assert.equal(g.cloudSync, "off");
  g.commitProgress(); await runSaves();
  assert.deepEqual(puts(net), []);
});

test("an older load failing after a newer one succeeded leaves saving on", async () => {
  const { g, net, runSaves } = cloudGame();
  const first = deferred(); let n = 0;
  net.answer = answers(() => ++n === 1 ? first.promise : reply(200, clone(CLOUD)));
  const older = g.onSignedIn(false);
  await tick();
  await g.onSignedIn(false);   // e.g. the landing's sign-in while boot's resume load is still out
  assert.equal(g.cloudSync, "ready");
  first.resolve(reply(429, {}));
  await older;
  assert.equal(g.cloudSync, "ready");
  g.commitProgress(); await runSaves();
  assert.equal(net.requests.at(-1).method, "PUT");
});

test("a save waiting for its token when the player signs out sends nothing", async () => {
  const { g, net, runSaves, holdTokens } = cloudGame();
  net.answer = answers(() => reply(200, clone(CLOUD)));
  await g.onSignedIn(false); await runSaves();
  const before = net.requests.length;
  g.commitProgress();
  const release = holdTokens("ann");
  const saving = runSaves();   // the push has asked for ann's token
  g.doSignOut();
  release(); await saving;
  assert.equal(net.requests.length, before, "no PUT");
});

test("a save waiting for ann's token sends nothing once bea has signed in and loaded", async () => {
  const { g, net, runSaves, holdTokens, signIn } = cloudGame();
  net.answer = answers(req => reply(200, withLevel(clone(CLOUD), req.token === "token-bea:sub-bea" ? 5 : 3)));
  await g.onSignedIn(false); await runSaves();
  const before = net.requests.length;
  g.commitProgress();
  const release = holdTokens("ann");
  const saving = runSaves();   // the push has asked for ann's token
  g.doSignOut(); signIn("bea");
  await g.onSignedIn(false);   // bea is signed in, loaded and "ready" before ann's token comes back
  assert.equal(lvl(g.progress), 5);
  assert.equal(g.cloudSync, "ready");
  release(); await saving;
  const sent = net.requests.slice(before);
  assert.deepEqual(sent.map(r => [r.method, r.token]), [["GET", "token-bea:sub-bea"]],
    "only bea's load — no PUT with ann's token, and none of bea's progress into ann's account");
});

test("ann's sign-up whose token comes back after bea's failed load changes nothing (round 2)", async () => {
  const { g, net, runSaves, holdTokens, signIn, panel } = cloudGame();
  net.answer = answers(() => reply(429, {}), () => assert.fail("no PUT may be sent"));
  const release = holdTokens("ann");
  const annSignUp = g.onSignedIn(true);   // waiting for ann's token
  g.doSignOut(); signIn("bea");
  await g.onSignedIn(false);
  const shown = panel();
  assert.equal(g.cloudSync, "unreachable");
  release(); await annSignUp;
  assert.equal(g.cloudSync, "unreachable", "the stale sign-up does not turn saving on for bea");
  assert.equal(panel(), shown);
  assert.equal(lvl(g.progress), 1);
  g.commitProgress(); await runSaves();
  assert.deepEqual(puts(net), []);
});

test("ann's sign-up push finishing after bea's failed load leaves bea's panel alone (round 2)", async () => {
  const { g, net, runSaves, signIn, panel } = cloudGame();
  const annPut = deferred(); let putCount = 0;
  net.answer = answers(() => reply(429, {}), () => { putCount++; return annPut.promise; });
  const annSignUp = g.onSignedIn(true);
  await tick();
  assert.equal(putCount, 1, "ann's sign-up push is out");
  g.doSignOut(); signIn("bea");
  await g.onSignedIn(false);
  const shown = panel();
  annPut.resolve(reply(200, { ok: true }));
  await annSignUp;
  assert.equal(panel(), shown);
  assert.doesNotMatch(panel(), /saved to cloud/);
  assert.match(panel(), UNREACHABLE);
  assert.equal(g.cloudSync, "unreachable");
  g.commitProgress(); await runSaves();
  assert.equal(putCount, 1, "no PUT after ann's");
});

// ---------- TUN-87: while the cloud rests, the panel never claims "syncs across your devices" ----------
const SYNCS = /progress syncs across your devices\./;
const RESTING_SAVE = /the cloud is resting just now\. What you play is kept on this device, and goes up with your next save after it wakes, while this page stays open\. Opening the game again after it wakes brings your cloud garden back in its place\./;
// GET /progress answers `get`, PUT /progress `put`, anything under /songs `songs`.
const routes = ({ get = () => reply(200, clone(CLOUD)), put = () => reply(200, { ok: true }), songs = () => reply(200, { songs: [] }) } = {}) =>
  req => (/\/progress$/.test(req.url) ? (req.method === "PUT" ? put(req) : get(req)) : songs(req));

test("TUN-87: a failed save stops the panel claiming sync; the next good save brings the claim back", async () => {
  for (const fail of [() => reply(503, {}), () => reply(429, {}), () => { throw new TypeError("Failed to fetch"); }, () => reply(404, { message: "Not Found" })]) {
    const { g, net, runSaves, panel } = cloudGame();
    let put = fail;
    net.answer = routes({ put: r => put(r) });
    await g.onSignedIn(false);
    assert.match(panel(), SYNCS);
    g.commitProgress(); await runSaves();
    assert.doesNotMatch(panel(), SYNCS); assert.match(panel(), RESTING_SAVE);
    g.renderAuth();
    assert.match(panel(), RESTING_SAVE, "a plain renderAuth() keeps saying it");
    assert.equal(g.cloudSync, "ready", "saving stays allowed: the cloud copy was read");
    put = () => reply(200, { ok: true });
    g.commitProgress(); await runSaves();
    assert.match(panel(), SYNCS); assert.doesNotMatch(panel(), RESTING_SAVE);
  }
});

test("TUN-87: a sign-up whose first save fails says the cloud is resting, never 'cloud sync failed'", async () => {
  const { g, net, panel } = cloudGame();
  net.answer = routes({ put: () => reply(503, {}) });
  await g.onSignedIn(true);
  assert.match(panel(), RESTING_SAVE);
  assert.doesNotMatch(panel(), /⚠️|sync failed|syncs across/);
});

test("TUN-87: within one sign-in, the newer save's result wins whichever finishes first", async () => {
  // an older save succeeding late does not hide a newer failure…
  { const { g, net, runSaves, panel } = cloudGame();
    const slow = deferred(); let n = 0;
    net.answer = routes({ put: () => (++n === 1 ? slow.promise : reply(503, {})) });
    await g.onSignedIn(false);
    g.commitProgress(); const first = runSaves(); await tick();
    g.commitProgress(); await runSaves();
    assert.match(panel(), RESTING_SAVE);
    slow.resolve(reply(200, { ok: true })); await first;
    assert.match(panel(), RESTING_SAVE, "the old success is ignored"); }
  // …and an older failure arriving late does not hide a newer success.
  { const { g, net, runSaves, panel } = cloudGame();
    const slow = deferred(); let n = 0;
    net.answer = routes({ put: () => (++n === 1 ? slow.promise : reply(200, { ok: true })) });
    await g.onSignedIn(false);
    g.commitProgress(); const first = runSaves(); await tick();
    g.commitProgress(); await runSaves();
    assert.match(panel(), SYNCS);
    slow.resolve(reply(503, {})); await first;
    assert.match(panel(), SYNCS, "the old failure is ignored"); }
});

test("TUN-87: a save from before a sign-out cannot change what the next player's panel says", async () => {
  for (const [annSays, beaPut, expect] of [[reply(503, {}), () => reply(200, { ok: true }), SYNCS], [reply(200, { ok: true }), () => reply(503, {}), RESTING_SAVE]]) {
    const { g, net, runSaves, panel, signIn } = cloudGame();
    const annPut = deferred(); let who = "ann";
    net.answer = routes({ put: () => (who === "ann" ? annPut.promise : beaPut()) });
    await g.onSignedIn(false);
    g.commitProgress(); const annSave = runSaves(); await tick();
    g.doSignOut(); signIn("bea"); who = "bea";
    await g.onSignedIn(false);
    g.commitProgress(); await runSaves();
    assert.match(panel(), expect);
    annPut.resolve(annSays); await annSave;
    assert.match(panel(), expect, "ann's late result is not bea's");
  }
});

test("TUN-87: a save whose session can't be refreshed counts as the cloud not answering, and the next one goes", async () => {
  const { g, net, runSaves, offline, panel } = cloudGame();
  net.answer = routes();
  await g.onSignedIn(false);
  offline("ann");   // ann is still signed in; her session just can't be refreshed now
  g.commitProgress(); await runSaves();
  assert.equal(g.cloudResting, true);
  assert.equal(g.cloudSync, "ready", "not a lost account: still allowed to write");
  assert.match(panel(), /cloud is resting/);
  assert.deepEqual(puts(net), [], "and nothing is sent");
  offline("ann", false);
  g.commitProgress(); await runSaves();
  assert.equal(puts(net).length, 1, "the next save goes up");
  assert.equal(g.cloudResting, false);
});

test("TUN-128: a save that finds nobody signed in ends this tab's sync; writing again needs a fresh load", async () => {
  const { g, net, runSaves, signIn, panel } = cloudGame();
  net.answer = routes();
  await g.onSignedIn(false);
  signIn(null);   // another tab signed out
  g.commitProgress(); await runSaves();
  assert.deepEqual(puts(net), [], "nothing is sent");
  assert.equal(g.cloudSync, "off", "the run's right to write is gone");
  assert.equal(g.cloudResting, false, "nobody signed in is not the cloud resting");
  assert.doesNotMatch(panel(), /Signed in as|syncs across/);
  signIn("ann");   // ann signs back in, in the other tab
  g.commitProgress(); await runSaves(); assert.equal(await g.cloudPush(), false);
  assert.deepEqual(puts(net), [], "not without reading the cloud copy first");
  await g.onSignedIn(false);
  assert.equal(net.requests.at(-1).method, "GET", "a sign-in reads first");
  g.commitProgress(); await runSaves();
  assert.equal(puts(net).length, 1);
});

test("TUN-87: a failed song call also stops the sync claim, and a good one brings it back; the failed-load state is untouched", async () => {
  const { g, net, panel } = cloudGame();
  let songs = () => reply(503, {});
  net.answer = routes({ songs: r => songs(r) });
  await g.onSignedIn(false);
  assert.equal(await g.cloudSongList(), null);
  assert.match(panel(), RESTING_SAVE);
  songs = () => reply(200, { songs: [] });
  assert.deepEqual(await g.cloudSongList(), []);
  assert.match(panel(), SYNCS);
  // after a failed load, a song call that works must not turn saving on or change the load's message
  const f = cloudGame();
  f.net.answer = routes({ get: () => reply(503, {}) });
  await f.g.onSignedIn(false);
  assert.match(f.panel(), UNREACHABLE);
  await f.g.cloudSongList();
  assert.equal(f.g.cloudSync, "unreachable"); assert.match(f.panel(), UNREACHABLE);
  f.g.commitProgress(); await f.runSaves();
  assert.deepEqual(puts(f.net), []);
});

test("TUN-87: the song calls tell 'no such song' from 'the cloud did not answer'", async () => {
  const { g, net } = cloudGame();
  const SONG = { id: "s1", song: { v: 3, tracks: [] } };
  const cases = [
    [reply(200, SONG), SONG], [reply(404, { error: "not found" }), null],
    [reply(404, { message: "Not Found" }), false], [reply(503, {}), false], [reply(200, null), false], [reply(200, { id: "s1" }), false],
  ];
  for (const [answer, want] of cases) {
    net.answer = () => answer;
    assert.deepEqual(await g.cloudSongGet("s1"), want, JSON.stringify(answer.status) + " " + JSON.stringify(want));
  }
  net.answer = () => { throw new TypeError("Failed to fetch"); };
  assert.equal(await g.cloudSongGet("s1"), false);
  for (const [answer, want] of [[reply(204, null), true], [reply(404, { error: "not found" }), true], [reply(404, { message: "Not Found" }), false], [reply(503, {}), false]]) {
    net.answer = () => answer;
    assert.equal(await g.cloudSongDelete("s1"), want, String(answer.status));
  }
});

test("TUN-87: ann's save failing while bea's load is still out does not mark bea's cloud resting", async () => {
  const { g, net, runSaves, signIn, holdTokens } = cloudGame();
  const annPut = deferred(); let who = "ann";
  net.answer = routes({ put: () => annPut.promise });
  await g.onSignedIn(false);
  g.commitProgress(); const annSave = runSaves(); await tick();
  g.doSignOut(); signIn("bea"); who = "bea";
  const release = holdTokens("bea");
  const beaLoad = g.onSignedIn(false);   // bea's load waits for her token: the newest call, still out
  annPut.resolve(reply(503, {})); await annSave;
  assert.equal(g.cloudResting, false, "ann's failure is not bea's");
  release(); await beaLoad;
});

test("TUN-87: a share the cloud answers without an id counts as not answering", async () => {
  const { g, net } = cloudGame();
  net.answer = routes();
  await g.onSignedIn(false);
  net.answer = () => reply(200, {});
  assert.equal(await g.cloudSongCreate({ v: 3 }, "t", "unlisted"), null);
  assert.equal(g.cloudResting, true);
  net.answer = () => reply(200, { id: "s1" });
  assert.deepEqual(await g.cloudSongCreate({ v: 3 }, "t", "unlisted"), { id: "s1" });
  assert.equal(g.cloudResting, false);
});

// ---------- PR review round 1 (TUN-87) ----------
test("TUN-87: a cloud result never redraws over a sign-in form", async () => {
  const { g, net, signIn, authbox } = cloudGame();
  const list = deferred();
  net.answer = routes({ songs: () => list.promise });
  await g.onSignedIn(false);
  const pending = g.cloudSongList(); await tick();
  signIn(null);   // the stored session is gone (signed out in another tab); cloudOn is still true
  g.renderAuth(); g.showSignInForm();
  const form = authbox.kids[0], shown = authbox.textContent;
  assert.equal(authbox.kids.length, 1);
  list.resolve(reply(503, {})); await pending;
  // TUN-128: the redraw found nobody signed in and ended that run, so the result of a call it began no longer counts.
  assert.equal(g.cloudSync, "off");
  assert.equal(g.cloudResting, false, "an ended run's result changes nothing");
  assert.equal(authbox.kids[0], form, "the form the player is typing into is the same element");
  assert.equal(authbox.textContent, shown);
});

test("TUN-87: a sign-up's first save succeeding after a newer save failed does not say 'saved to cloud'", async () => {
  const { g, net, runSaves, panel } = cloudGame();
  const first = deferred(); let n = 0;
  net.answer = routes({ put: () => (++n === 1 ? first.promise : reply(503, {})) });
  const signUp = g.onSignedIn(true); await tick();
  assert.equal(n, 1, "the first save is out");
  g.commitProgress(); await runSaves();
  first.resolve(reply(200, { ok: true })); await signUp;
  assert.match(panel(), RESTING_SAVE);
  assert.doesNotMatch(panel(), /saved to cloud/);
});

test("TUN-87: a stored session resumed at page load against a resting cloud keeps this device's progress and pushes nothing", async () => {
  const { g, net, runSaves, panel } = cloudGame({ bootUser: "ann", answer: routes({ get: () => reply(503, {}), put: () => assert.fail("no PUT") }) });
  await tick(); await tick();
  assert.deepEqual(methods(net), ["GET"], "boot's resume read, and nothing else");
  assert.equal(g.cloudSync, "unreachable");
  assert.equal(lvl(g.progress), 1, "this device's progress stays");
  assert.match(panel(), UNREACHABLE);
  g.commitProgress(); await runSaves();
  assert.deepEqual(puts(net), []);
});

test("TUN-87: signing in from the landing screen against a resting cloud keeps this device's progress and pushes nothing", async () => {
  const field = value => ({ value, focus() {}, addEventListener() {}, setAttribute() {} });
  const msg = { textContent: "" };
  const { g, net, runSaves, panel } = cloudGame({ elements: { landingUser: field("ann"), landingPass: field("password1"), landingMsg: msg } });
  net.answer = routes({ get: () => { throw new TypeError("Failed to fetch"); }, put: () => assert.fail("no PUT") });
  g.cogSignIn = async () => signedInSession({ "cognito:username": "ann", sub: "sub-ann" });   // ann's own session
  await g.doLandingSignIn();
  assert.deepEqual(methods(net), ["GET"]);
  assert.equal(g.cloudSync, "unreachable");
  assert.equal(lvl(g.progress), 1);
  assert.match(panel(), UNREACHABLE);
  assert.equal(msg.textContent, "", "no error on the landing screen");
  g.commitProgress(); await runSaves();
  assert.deepEqual(puts(net), []);
});

// ---------- PR review round 2 (TUN-87) ----------
test("TUN-87: a sign-up's first save never says 'saved to cloud' once a newer save began, even if the cloud answers again", async () => {
  const { g, net, runSaves, panel } = cloudGame();
  const first = deferred(); let n = 0;
  net.answer = routes({ put: () => (++n === 1 ? first.promise : reply(503, {})), songs: () => reply(200, { songs: [] }) });
  const signUp = g.onSignedIn(true); await tick();
  g.progress.packages.intro.level = 8; g.commitProgress(); await runSaves();   // B: the changed progress, refused
  assert.deepEqual(await g.cloudSongList(), []);                           // the cloud answers again
  first.resolve(reply(200, { ok: true }));
  assert.equal((await signUp).saved, false, "nor does it tell the garden card it was (TUN-93)");    // A: the old progress, stored
  assert.doesNotMatch(panel(), /saved to cloud/, "the changed progress was never saved");
  // and the plain case still says it
  const fresh = cloudGame();
  fresh.net.answer = routes();
  await fresh.g.onSignedIn(true);
  assert.match(fresh.panel(), /progress syncs across your devices\. — saved to cloud/);
});

// ---------- PR review round 3 (TUN-87) ----------
test("TUN-87: a save queued while the sign-up's first save is out stops it saying 'saved to cloud'", async () => {
  const { g, net, runSaves, panel, queuedSaves } = cloudGame();
  const first = deferred(), second = deferred(); let n = 0;
  net.answer = routes({ put: () => (++n === 1 ? first.promise : second.promise) });
  const signUp = g.onSignedIn(true); await tick();
  g.progress.packages.intro.level = 8; g.commitProgress();
  assert.equal(queuedSaves(), 1, "the changed progress waits on the debounce");
  first.resolve(reply(200, { ok: true }));
  assert.equal((await signUp).saved, false, "the garden card is told the same (TUN-93)");
  assert.doesNotMatch(panel(), /saved to cloud/, "the changed progress is not in the cloud yet");
  const queued = runSaves(); await tick();
  assert.equal(n, 2, "the queued save is out, and hangs");
  assert.doesNotMatch(panel(), /saved to cloud/);
  second.resolve(reply(200, { ok: true })); await queued;
});

// ---------- PR review round 4 (TUN-87) ----------
test("TUN-87: a 'saved to cloud' already shown goes away once newer progress is queued, and stays away while it hangs", async () => {
  for (const [what, signUp, get] of [["sign-up", true, undefined], ["sign-in to an empty account", false, () => reply(200, null)]]) {
    const { g, net, runSaves, panel } = cloudGame();
    const pending = deferred(); let n = 0;
    net.answer = routes({ get, put: () => (++n === 1 ? reply(200, { ok: true }) : pending.promise) });
    await g.onSignedIn(signUp);
    assert.match(panel(), /saved to cloud/, what);
    g.progress.packages.intro.level = 8; g.commitProgress();
    assert.doesNotMatch(panel(), /saved to cloud/, `${what}: gone before the debounce fires`);
    assert.match(panel(), SYNCS, `${what}: the sync line stays`);
    const queued = runSaves(); await tick();
    assert.equal(n, 2); assert.doesNotMatch(panel(), /saved to cloud/, `${what}: still gone while the save hangs`);
    pending.resolve(reply(200, { ok: true })); await queued;
  }
});

test("TUN-87: queuing a save never redraws over a sign-in form", async () => {
  const { g, net, signIn, authbox } = cloudGame();
  net.answer = routes({ get: () => reply(200, null) });
  await g.onSignedIn(false);
  assert.match(authbox.textContent, /saved to cloud/);
  signIn(null); g.renderAuth(); g.showSignInForm();
  const form = authbox.kids[0];
  g.commitProgress();
  assert.equal(authbox.kids[0], form, "the form is the same element");
});

// ---------- TUN-93: the player's name stays on this device ----------
test("a pull keeps this device's name, ignores a name the cloud copy still holds, and the title still reads it", async () => {
  const title = { textContent: "" };
  const { g, net } = cloudGame({ elements: { title } });
  net.answer = answers(() => reply(200, clone(CLOUD)));   // CLOUD holds "Cloud Ann", as a copy saved before TUN-93 may
  await g.onSignedIn(false);
  assert.equal(lvl(g.progress), 3, "the cloud copy was applied");
  assert.equal(g.progress.name, "Ann", "…with this device's name");
  assert.equal(g.Store.get("progress").name, "Ann", "…and so it is stored");
  assert.equal(title.textContent, "🌱 Ann's Tune Garden");
});

test("an empty name on this device stays empty after a pull; a cloud copy with no name keeps this device's", async () => {
  const { g, net } = cloudGame({ local: { ...clone(LOCAL), name: "" } });
  net.answer = answers(() => reply(200, clone(CLOUD)));
  await g.onSignedIn(false);
  assert.equal(g.progress.name, "");
  const second = cloudGame();
  const { name, ...nameless } = clone(CLOUD);
  second.net.answer = answers(() => reply(200, nameless));
  await second.g.onSignedIn(false);
  assert.equal(second.g.progress.name, "Ann");
});

test("a name typed while the pull is out is the one kept when it lands", async () => {
  const { g, net } = cloudGame();
  const get = deferred();
  net.answer = answers(() => get.promise);
  const signingIn = g.onSignedIn(false); await tick();
  g.savePlayerName("Annie");
  get.resolve(reply(200, clone(CLOUD))); await signingIn;
  assert.equal(lvl(g.progress), 3);
  assert.equal(g.progress.name, "Annie");
});

test("saving the name keeps it on this device and schedules no cloud save", async () => {
  const { g, net, queuedSaves, runSaves } = cloudGame();
  net.answer = answers(() => reply(200, clone(CLOUD)));
  await g.onSignedIn(false); await runSaves();
  const before = net.requests.length, stamp = g.progress.updatedAt;
  g.savePlayerName("Pasha");
  assert.equal(g.Store.get("progress").name, "Pasha", "saved on this device");
  assert.equal(queuedSaves(), 0, "no cloud save queued");
  await runSaves();
  assert.equal(net.requests.length, before, "nothing sent");
  assert.equal(g.progress.updatedAt, stamp, "the progress is not marked newer");
  g.commitProgress(); await runSaves();   // the next real save goes up without it
  assert.ok(!("name" in JSON.parse(net.requests.at(-1).body)));
});

test("signing out, and another account signing in, keep this device's name", async () => {
  const { g, net, signIn } = cloudGame();
  net.answer = answers(req => reply(200, withLevel(clone(CLOUD), req.token === "token-bea:sub-bea" ? 5 : 3)));
  await g.onSignedIn(false);
  g.doSignOut();
  assert.equal(g.progress.name, "Ann");
  signIn("bea"); await g.onSignedIn(false);
  assert.equal(lvl(g.progress), 5);
  assert.equal(g.progress.name, "Ann");
});

test("a sign-up uploads this device's garden without its name, and says whether it went up", async () => {
  const { g, net } = cloudGame();
  net.answer = answers(() => assert.fail("no pull"), () => reply(200, { ok: true }));
  assert.deepEqual({ ...await g.onSignedIn(true) }, { signedIn: true, saved: true });
  assert.ok(!("name" in JSON.parse(puts(net)[0].body)));
  const failed = cloudGame();
  failed.net.answer = answers(() => assert.fail("no pull"), () => reply(503, {}));
  assert.deepEqual({ ...await failed.g.onSignedIn(true) }, { signedIn: true, saved: false }, "a failed upload is reported, for the garden card — and is still a sign-in");
});

test("the garden card's upload (onlyFor) never reaches another account: not after another sign-in, not over its failed load", async () => {
  // ann's card: her first upload fails.
  const { g, net, signIn, holdTokens } = cloudGame();
  let putOk = false;
  net.answer = answers(() => reply(503, {}), () => reply(putOk ? 200 : 503, {}));
  assert.deepEqual({ ...await g.onSignedIn(true, "ann") }, { signedIn: true, saved: false });
  // Another tab signs bea in; bea's load fails, so bea's cloud copy must not be written.
  g.doSignOut(); signIn("bea"); await g.onSignedIn(false);
  assert.equal(g.cloudSync, "unreachable");
  const before = net.requests.length;
  putOk = true;
  assert.equal((await g.onSignedIn(true, "ann")).signedIn, false, "ann's card's Try again does nothing while bea is signed in");
  assert.equal(net.requests.length, before, "no request at all, with anyone's token");
  assert.notEqual(g.cloudSync, "ready", "bea stays blocked (TUN-128: the card's attempt ended bea's run before it found bea)");
  // Signed in as ann again (the card signs in with its words), the retry uploads with ann's token only.
  g.doSignOut(); signIn("ann");
  assert.deepEqual({ ...await g.onSignedIn(true, "ann") }, { signedIn: true, saved: true });
  assert.deepEqual(puts(net).slice(-1).map(r => r.token), ["token-ann:sub-ann"]);
  // A switch while ann's token is being fetched: the push asks for ann's token and gets none once bea is in.
  const h = cloudGame();
  h.net.answer = answers(() => reply(200, null), () => reply(200, { ok: true }));
  const release = h.holdTokens("ann");
  const pending = h.g.onSignedIn(true, "ann"); await tick();
  h.g.doSignOut(); h.signIn("bea"); release();
  assert.equal((await pending).signedIn, false);
  assert.deepEqual(puts(h.net), [], "nothing pushed with anyone's token");
});

test("the name through Home's box, a reload and a nameless pull: the box, the title and the stored name agree", async () => {
  const title = { textContent: "" }, pname = { value: "", focus() {}, addEventListener() {} };
  const first = cloudGame({ elements: { title, pname } });
  pname.value = " Pasha "; pname.oninput();   // home.js wired Home's box at load
  assert.equal(first.g.Store.get("progress").name, "Pasha");
  assert.equal(title.textContent, "🌱 Pasha's Tune Garden");
  // A reload: the same storage, then the cloud answers a copy with no name (since TUN-93, every copy).
  const stored = first.g.Store.get("progress");
  const title2 = { textContent: "" }, pname2 = { value: "", focus() {}, addEventListener() {} };
  const second = cloudGame({ local: stored, elements: { title: title2, pname: pname2 } });
  const { name, ...nameless } = clone(CLOUD);
  second.net.answer = answers(() => reply(200, nameless));
  await second.g.onSignedIn(false);
  second.g.openHome();
  assert.deepEqual([pname2.value, title2.textContent, second.g.Store.get("progress").name, lvl(second.g.progress)],
    ["Pasha", "🌱 Pasha's Tune Garden", "Pasha", 3]);
});

test("another tab signing someone else in leaves this tab's saves unsent, the debounced ones included, until it signs in and loads", async () => {
  const { g, net, runSaves, signIn, panel } = cloudGame();
  net.answer = answers(() => reply(200, clone(CLOUD)), () => reply(200, { ok: true }));
  await g.onSignedIn(false); await runSaves();
  const before = net.requests.length;
  signIn("bea");   // only the storage every tab shares changes — no doSignOut in this tab
  g.progress.packages.intro.level = 9; g.commitProgress(); await runSaves();
  assert.equal(await g.cloudPush(), false);
  assert.equal(net.requests.length, before, "no PUT: not with bea's token, not at all");
  assert.doesNotMatch(panel(), /saved to cloud/);
  // This tab's own sign-in as bea reads bea's copy first, and only then saves to it.
  await g.onSignedIn(false); await runSaves();
  g.commitProgress(); await runSaves();
  const after = net.requests.slice(before);
  assert.deepEqual(after[0] && [after[0].method, after[0].token], ["GET", "token-bea:sub-bea"], "bea's copy is read first");
  assert.ok(after.length > 1 && after.every(r => r.token === "token-bea:sub-bea"), "then saves go to bea, and only with bea's token");
});

test("a session whose token names another account is no session: nothing is read or written with it", async () => {
  const { g, net } = cloudGame({ claimOf: n => (n === "ann" ? "bea" : n) });
  net.answer = answers(() => reply(200, clone(CLOUD)), () => reply(200, { ok: true }));
  assert.equal((await g.onSignedIn(false)).signedIn, false);
  assert.equal((await g.onSignedIn(true, "ann")).signedIn, false);
  assert.equal(await g.cloudPush(), false);
  assert.deepEqual(net.requests, [], "no request carried the mismatched token");
  assert.equal(g.cloudOn, false);
});

for (const accept of [true, false]) {
  test(`the name after ?reset ${accept ? "accepted" : "declined"}, a nameless pull and Home: the box, the title and the stored name agree`, async () => {
    const title = { textContent: "" }, pname = { value: "", focus() {}, addEventListener() {} };
    const { g, net } = cloudGame({ elements: { title, pname }, extraSetup: w => { w.location.search = "?reset"; w.confirm = () => accept; } });
    const want = accept ? "" : "Ann";
    assert.equal(g.progress.name, want);
    const { name, ...nameless } = clone(CLOUD);
    net.answer = answers(() => reply(200, nameless));
    await g.onSignedIn(false);
    g.openHome();
    assert.deepEqual([pname.value, title.textContent, g.Store.get("progress").name],
      [want, accept ? "🌱 Tune Garden" : "🌱 Ann's Tune Garden", want]);
  });
}

// ---------- PR review round 3 (TUN-93): one account by name and by sub, read and write ----------
test("an account switched while this run's session or load is out: the other copy never lands, nothing becomes writable", async () => {
  const BEA = withLevel(clone(CLOUD), 5);
  // 1) While ann's session is being fetched.
  const a = cloudGame();
  a.net.answer = answers(req => reply(200, req.token.startsWith("token-bea") ? clone(BEA) : clone(CLOUD)), () => reply(200, { ok: true }));
  const release = a.holdTokens("ann");
  const signing = a.g.onSignedIn(false); await tick();
  a.signIn("bea");   // another tab, mid-sign-in
  release();
  const r = await signing;
  assert.equal(r.signedIn, false);
  assert.notEqual(lvl(a.g.progress), 5, "bea's garden never lands in ann's run");
  assert.notEqual(lvl(a.g.Store.get("progress")), 5);
  assert.deepEqual(puts(a.net), []);
  a.g.commitProgress(); await a.runSaves();
  assert.deepEqual(puts(a.net), [], "and nothing is writable");
  // 2) While ann's GET is out (TUN-128): not even ann's own copy lands once bea holds the tab's session, and nothing
  // becomes writable — before any later save could find out.
  const b = cloudGame();
  const get = deferred();
  b.net.answer = answers(() => get.promise, () => reply(200, { ok: true }));
  const signing2 = b.g.onSignedIn(false); await tick();
  b.signIn("bea");
  get.resolve(reply(200, withLevel(clone(CLOUD), 6)));
  assert.equal((await signing2).signedIn, false);
  assert.notEqual(lvl(b.g.progress), 6, "ann's copy never lands under bea");
  assert.notEqual(lvl(b.g.Store.get("progress")), 6);
  assert.equal(b.g.cloudSync, "off", "nothing is writable, before any save");
  b.g.commitProgress(); await b.runSaves();
  assert.deepEqual(puts(b.net), [], "and nothing is written");
});

test("the same name with a different sub (a deleted name reused) is another account: no write, and writing needs a fresh load", async () => {
  const { g, net, runSaves, setSubOf, panel } = cloudGame();
  net.answer = answers(() => reply(200, clone(CLOUD)), () => reply(200, { ok: true }));
  await g.onSignedIn(false); await runSaves();
  const before = puts(net).length;
  setSubOf(n => "sub-" + n + "-new");
  g.progress.packages.intro.level = 7; g.commitProgress(); await runSaves();
  assert.equal(puts(net).length, before, "no PUT to the new account's row");
  assert.equal(g.cloudSync, "off", "readiness revoked");
  assert.doesNotMatch(panel(), /saved to cloud|syncs across/);
  setSubOf(n => "sub-" + n);   // the old account back in the store: still no write without a load
  g.commitProgress(); await runSaves(); assert.equal(await g.cloudPush(), false);
  assert.equal(puts(net).length, before);
  await g.onSignedIn(false);
  assert.equal(net.requests.at(-1).method, "GET", "a sign-in reads first");
  g.commitProgress(); await runSaves();
  assert.equal(puts(net).length, before + 1);
  // The garden card's own check: an id from sign-up that the session does not carry is no session.
  const c = cloudGame();
  c.net.answer = answers(() => assert.fail("no pull"), () => reply(200, { ok: true }));
  assert.equal((await c.g.onSignedIn(true, "ann", "sub-someone-else")).signedIn, false);
  assert.deepEqual(puts(c.net), []);
});

// ---------- TUN-128: a tab's sync stays on the account its sign-in authenticated ----------
const ANN = { "cognito:username": "ann", sub: "sub-ann" };
// Every panel the game draws from now on, as text: a premature redraw is caught, not only the last one.
const panelHistory = t => { const shown = [], render = t.g.renderAuth; t.g.renderAuth = s => { render(s); shown.push(t.panel()); }; return shown; };

test("TUN-128 (48, 54): a sign-in syncs the account it authenticated, never the one the shared storage names by then", async () => {
  for (const [what, change] of [
    ["another account", t => t.signIn("bea")],
    ["the same name with another sub", t => { t.signIn("ann"); t.setSubOf(n => "sub-" + n + "-reused"); }],
  ]) {
    const t = cloudGame(); const { g, net } = t;
    net.answer = routes();
    t.signIn(null);
    g.cogSignIn = async () => { change(t); return signedInSession(ANN); };   // ann authenticated; another tab acted first
    const r = await g.signInWith("ann", "acorn map tulip wren");
    assert.equal(r.ok, false, `${what}: not a successful sign-in`);
    assert.deepEqual(net.requests, [], `${what}: no request with anyone's token`);
    assert.notEqual(g.cloudSync, "ready", what);
  }
  // A session that names no account is no sign-in either.
  const u = cloudGame(); u.net.answer = routes();
  u.g.cogSignIn = async () => signedInSession({ "cognito:username": "ann" });
  const warned = [], warn = console.warn; console.warn = (...a) => warned.push(a.join(" "));
  try { assert.equal((await u.g.signInWith("ann", "acorn map tulip wren")).ok, false); } finally { console.warn = warn; }
  assert.deepEqual(u.net.requests, []);
  assert.deepEqual(warned, [], "refused as no account, not by a failure along the way");
  // And when the storage agrees: the authenticated account's load.
  const v = cloudGame(); v.net.answer = routes();
  v.g.cogSignIn = async () => signedInSession(ANN);
  assert.equal((await v.g.signInWith("ann", "acorn map tulip wren")).ok, true);
  assert.deepEqual(v.net.requests.map(r => [r.method, r.token]), [["GET", "token-ann:sub-ann"]]);
});

test("TUN-128 (49, 54): a load that returns after another tab changed the account is thrown away: not stored, applied, shown or read aloud", async () => {
  const BEA = withLevel(clone(CLOUD), 5);
  for (const [what, change, answer] of [
    ["bea signed in", t => t.signIn("bea"), () => reply(200, clone(BEA))],
    ["ann's name with another sub", t => t.setSubOf(n => "sub-" + n + "-reused"), () => reply(200, clone(BEA))],
    ["nobody signed in", t => t.signIn(null), () => reply(200, clone(BEA))],
    ["bea signed in, and the load failed", t => t.signIn("bea"), () => reply(503, {})],
    ["nobody signed in, and the load failed", t => t.signIn(null), () => reply(503, {})],
  ]) {
    const t = cloudGame(); const { g, net } = t;
    const get = deferred(); net.answer = answers(() => get.promise);
    const before = JSON.stringify(g.progress), stored = g.__window.localStorage.getItem("mg_progress");
    let applied = 0; const apply = g.applyProgress; g.applyProgress = () => { applied++; apply(); };
    const narrate = g.narrateReady;
    const signing = g.onSignedIn(false); await tick();   // boot's resume: the loading row is up
    assert.match(t.panel(), /loading your progress/, `${what}: the loading row`);
    const shown = panelHistory(t);
    change(t); get.resolve(answer());
    const r = await signing; await tick();
    assert.deepEqual({ ...r }, { signedIn: false, saved: false }, what);
    assert.equal(JSON.stringify(g.progress), before, `${what}: progress unchanged`);
    assert.equal(g.__window.localStorage.getItem("mg_progress"), stored, `${what}: the stored copy unchanged`);
    assert.equal(applied, 0, `${what}: nothing applied`);
    assert.equal(g.narrateReady, narrate, `${what}: the narration block never entered`);
    assert.equal(g.cloudSync, "off", `${what}: not writable`);
    assert.equal(g.cloudResting, false, `${what}: no cloud failure reported`);
    for (const p of shown) assert.doesNotMatch(p, /\bbea\b|Signed in as|loaded from cloud|resting/i, `${what}: nothing shown for this load`);
    g.commitProgress(); await t.runSaves();
    assert.deepEqual(puts(net), [], `${what}: nothing written`);
  }
});

test("TUN-128 (50): nobody signed in at the load's own lookup ends the sign-in, even if the account is back before it would return", async () => {
  const t = cloudGame(); const { g, net } = t; net.answer = routes();
  const release = t.holdTokens("ann");
  const signing = g.onSignedIn(false); await tick();
  release(); t.signIn(null);   // the first lookup answers for ann; by the load's own lookup, nobody is signed in
  await tick(); t.signIn("ann");   // …and ann is back
  assert.deepEqual({ ...await signing }, { signedIn: false, saved: false });
  assert.deepEqual(net.requests, [], "no load");
  assert.equal(g.cloudSync, "off");
  assert.equal(g.cloudResting, false, "not the cloud resting");
});

test("TUN-128 (50, 55): after a failed card upload, a save that meets another sub, or nobody, sends nothing; writing again needs a fresh load", async () => {
  for (const [what, change] of [["a replacement sub", t => t.setSubOf(n => "sub-" + n + "-new")], ["nobody signed in", t => t.signIn(null)]]) {
    const t = cloudGame(); const { g, net } = t;
    net.answer = answers(() => assert.fail("a card reads nothing"), () => reply(503, {}));
    assert.deepEqual({ ...await g.onSignedIn(true, "ann", "sub-ann") }, { signedIn: true, saved: false }, "the card's upload failed");
    assert.equal(g.cloudSync, "ready");
    g.commitProgress();   // an ordinary save, queued
    change(t); await t.runSaves();
    assert.equal(puts(net).length, 1, `${what}: no second PUT`);
    assert.equal(g.cloudSync, "off", `${what}: readiness revoked`);
    assert.doesNotMatch(t.panel(), /saved to cloud|syncs across|resting/, what);
    // ann back as she was: still nothing until a sign-in has read the cloud copy.
    t.setSubOf(n => "sub-" + n); t.signIn("ann");
    g.commitProgress(); await t.runSaves(); assert.equal(await g.cloudPush(), false);
    assert.equal(puts(net).length, 1, `${what}: nothing without a fresh load`);
    net.answer = routes();
    await g.onSignedIn(false);
    assert.equal(net.requests.at(-1).method, "GET", `${what}: a sign-in reads first`);
    g.commitProgress(); await t.runSaves();
    assert.equal(puts(net).length, 2, `${what}: then saves go up again`);
  }
  // A 503 with ann still signed in is a cloud failure, not a lost account: still writable, and it says so.
  const t = cloudGame(); const { g, net } = t;
  let ok = false; net.answer = answers(() => reply(200, clone(CLOUD)), () => reply(ok ? 200 : 503, {}));
  await g.onSignedIn(false);
  g.commitProgress(); await t.runSaves();
  assert.equal(g.cloudSync, "ready"); assert.equal(g.cloudResting, true);
  assert.match(t.panel(), /Signed in as .*resting/);
  ok = true; g.commitProgress(); await t.runSaves();
  assert.equal(g.cloudResting, false);
});

test("TUN-128 (49, 55): a save that succeeds after another tab changed the account is never credited to it", async () => {
  for (const how of ["a sign-up's first save", "an ordinary save"]) {
    const t = cloudGame(); const { g, net } = t;
    const put = deferred();
    net.answer = answers(() => reply(200, clone(CLOUD)), () => put.promise);
    if (how === "an ordinary save") await g.onSignedIn(false);
    const shown = panelHistory(t);
    const saving = how === "a sign-up's first save" ? g.onSignedIn(true, "ann", "sub-ann") : (g.commitProgress(), t.runSaves());
    await tick();
    assert.equal(puts(net).length, 1, `${how}: sent, with ann's token`);
    t.signIn("bea");
    put.resolve(reply(200, { ok: true }));
    const r = await saving; await tick();
    if (how === "a sign-up's first save") assert.deepEqual({ ...r }, { signedIn: false, saved: false }, how);
    assert.equal(g.cloudSync, "off", `${how}: this run ends`);
    for (const p of [...shown, t.panel()]) assert.doesNotMatch(p, /\bbea\b|saved to cloud|syncs across/i, `${how}: never credited to bea`);
  }
});

test("TUN-128: a save from a run that ended while it was out leaves the newer run alone", async () => {
  // ann's save waits for its final check; meanwhile ann signs in again here (a newer run) and loads.
  const t = cloudGame(); const { g, net } = t;
  const put = deferred(); let first = true;
  net.answer = answers(() => reply(200, clone(CLOUD)), () => (first ? (first = false, put.promise) : reply(200, { ok: true })));
  await g.onSignedIn(false);
  g.commitProgress(); const saving = t.runSaves(); await tick();
  t.signIn("bea"); await g.onSignedIn(false);   // a newer run, bea's, loaded and ready
  assert.equal(g.cloudSync, "ready");
  put.resolve(reply(200, { ok: true })); await saving; await tick();
  assert.equal(g.cloudSync, "ready", "ann's old save did not revoke bea's run");
  assert.match(t.panel(), /Signed in as bea/);
  g.commitProgress(); await t.runSaves();
  assert.equal(puts(net).at(-1).token, "token-bea:sub-bea", "bea can still save");
});

test("TUN-128 (50): a refresh the service refuses signs the browser out — a lost account; an offline refresh does not", async () => {
  const t = cloudGame(); const { g, net } = t; net.answer = routes();
  await g.onSignedIn(false);
  t.revoke("ann");   // the library clears the session when the refresh is refused
  g.commitProgress(); await t.runSaves();
  assert.deepEqual(puts(net), []);
  assert.equal(g.cloudSync, "off", "revoked: the run ends");
  assert.equal(g.cloudResting, false, "and it is not the cloud resting");
});

test("TUN-128 (50): a sign-in that fails its first check leaves no older writer behind", async () => {
  // ann's tab is synced and has a save queued; this tab signs ann in again, but another tab signs out first.
  const t = cloudGame(); const { g, net } = t; net.answer = routes();
  await g.onSignedIn(false); const before = puts(net).length;
  g.commitProgress();   // queued
  g.cogSignIn = async () => { t.signIn(null); return signedInSession(ANN); };
  assert.equal((await g.signInWith("ann", "acorn map tulip wren")).ok, false);
  t.signIn("ann");   // ann back, from the other tab
  await t.runSaves(); g.commitProgress(); await t.runSaves();
  assert.equal(puts(net).length, before, "the old run's queued save, and any later one, wait for a fresh load");
  assert.notEqual(g.cloudSync, "ready");
});

test("TUN-128 (50): once a save finds the account lost, the run's other calls still out end with it", async () => {
  // The sign-up's first save is out; an ordinary save meets bea and ends the run; ann is back when the first save returns.
  const t = cloudGame(); const { g, net } = t;
  const put = deferred(); let first = true;
  net.answer = answers(() => assert.fail("no read"), () => (first ? (first = false, put.promise) : reply(200, { ok: true })));
  const signingUp = g.onSignedIn(true, "ann", "sub-ann"); await tick();
  g.commitProgress(); t.signIn("bea"); await t.runSaves();
  assert.equal(g.cloudSync, "off");
  t.signIn("ann"); put.resolve(reply(200, { ok: true }));
  assert.deepEqual({ ...await signingUp }, { signedIn: false, saved: false }, "the ended run's first save is not a sign-in");
  assert.equal(g.cloudSync, "off");
  assert.equal(puts(net).length, 1);
});

// ---------- TUN-128, PR review round 1 ----------
test("TUN-128 round 1 (1): a token that comes back after the cache switched sends nothing and draws no loading row", async () => {
  for (const what of ["the sign-in's first lookup", "the load's own lookup", "a save's lookup"]) {
    const t = cloudGame(); const { g, net } = t; net.answer = routes();
    if (what === "a save's lookup") await g.onSignedIn(false);
    const sent = net.requests.length, shown = panelHistory(t);
    let release, done;
    if (what === "the sign-in's first lookup") { release = t.holdNextLookup(); done = g.onSignedIn(false); }
    else if (what === "the load's own lookup") { done = g.onSignedIn(false); release = t.holdNextLookup(); }
    else { release = t.holdNextLookup(); g.commitProgress(); done = t.runSaves(); }
    await tick();
    t.signIn("bea"); release();   // ann's own valid token, after the cache names bea
    await done; await tick();
    assert.equal(net.requests.length, sent, `${what}: nothing sent with ann's late token`);
    assert.equal(g.cloudSync, "off", what);
    // Before its first lookup passed, a run draws no loading row; no row ever names bea.
    const forbid = what === "the sign-in's first lookup" ? /\bbea\b|loading your progress/i : /\bbea\b/i;
    for (const p of shown) assert.doesNotMatch(p, forbid, `${what}: no row for bea`);
    assert.doesNotMatch(t.panel(), /Signed in as/, `${what}: the run is over`);
  }
  // Boot's resume: the cache names ann's sub; the session the library hands back carries another under her name.
  const t = cloudGame(); t.net.answer = routes();
  t.setSessionSubOf(n => "sub-" + n + "-reused");
  assert.deepEqual({ ...await t.g.onSignedIn(false) }, { signedIn: false, saved: false });
  assert.deepEqual(t.net.requests, [], "the resumed run is the cached account's, by name and sub");
});

test("TUN-128 round 1 (2): a refresh that fails while the cache names someone else is a lost account, not the cloud resting", async () => {
  const variants = [
    ["another sub cached", { "cognito:username": "ann", sub: "sub-ann-reused" }],
    ["a cached token naming someone else", { "cognito:username": "bea", sub: "sub-ann" }],
    ["no cached token", null],
  ];
  for (const [what, cached] of variants) {
    // A ready save.
    const t = cloudGame(); const { g, net } = t; net.answer = routes();
    await g.onSignedIn(false); const before = puts(net).length;
    t.offline("ann"); t.setCache(() => cached);
    g.commitProgress(); await t.runSaves();
    assert.equal(g.cloudSync, "off", `${what}: revoked`);
    assert.equal(g.cloudResting, false, `${what}: not the cloud resting`);
    t.offline("ann", false); t.setCache(null);   // ann back as she was
    g.commitProgress(); await t.runSaves();
    assert.equal(puts(net).length, before, `${what}: no PUT before a fresh load`);
    // The form's GET lookup: the sign-in is not a sign-in, and nothing is read.
    const u = cloudGame(); u.net.answer = routes();
    u.g.cogSignIn = async () => signedInSession(ANN);
    const pull = u.g.cloudPull; u.g.cloudPull = a => { u.offline("ann"); u.setCache(() => cached); return pull(a); };
    assert.equal((await u.g.signInWith("ann", "acorn map tulip wren")).ok, false, `${what}: the form stays`);
    assert.deepEqual(u.net.requests, [], what);
    assert.equal(u.g.cloudSync, "off");
  }
  // The control: offline with the cache still naming ann (an expired token names her as well) — resting, still ready.
  const t = cloudGame(); const { g, net } = t; net.answer = routes();
  await g.onSignedIn(false);
  t.offline("ann"); g.commitProgress(); await t.runSaves();
  assert.equal(g.cloudSync, "ready"); assert.equal(g.cloudResting, true);
  const u = cloudGame(); u.net.answer = routes();
  u.g.cogSignIn = async () => signedInSession(ANN);
  const pull = u.g.cloudPull; u.g.cloudPull = a => { u.offline("ann"); return pull(a); };
  assert.equal((await u.g.signInWith("ann", "acorn map tulip wren")).ok, true, "offline is still a sign-in");
  assert.equal(u.g.cloudSync, "unreachable");
});

test("TUN-128 round 1 (3): an account lost between a helper's answer and its use is still lost", async () => {
  const BEA = withLevel(clone(CLOUD), 5);
  for (const [what, get, wrap] of [
    ["a load with progress, then bea", () => reply(200, clone(BEA)), t => { const f = t.g.cloudPull; t.g.cloudPull = async a => { const r = await f(a); t.signIn("bea"); return r; }; }],
    ["a failed load, then bea", () => reply(503, {}), t => { const f = t.g.cloudPull; t.g.cloudPull = async a => { const r = await f(a); t.signIn("bea"); return r; }; }],
    ["nobody at the load, ann back before its use", () => reply(200, clone(BEA)), t => { const f = t.g.cloudPull; t.g.cloudPull = async a => { t.signIn(null); const r = await f(a); t.signIn("ann"); return r; }; }],
    ["the answer starts under ann, its body ends under bea", null, t => { t.net.answer = answers(() => ({ ok: true, status: 200, json: async () => { t.signIn("bea"); return clone(BEA); } })); }],
    ["the answer starts under bea, its body ends under ann", null, t => { t.net.answer = answers(() => { t.signIn("bea"); return { ok: true, status: 200, json: async () => { t.signIn("ann"); return clone(BEA); } }; }); }],
  ]) {
    const t = cloudGame(); const { g, net } = t;
    if (get) net.answer = answers(get);
    wrap(t);
    const before = JSON.stringify(g.progress), stored = g.__window.localStorage.getItem("mg_progress"), narrate = g.narrateReady;
    let applied = 0; const apply = g.applyProgress; g.applyProgress = () => { applied++; apply(); };
    const r = await g.onSignedIn(false);
    assert.deepEqual({ ...r }, { signedIn: false, saved: false }, what);
    assert.equal(JSON.stringify(g.progress), before, what);
    assert.equal(g.__window.localStorage.getItem("mg_progress"), stored, what);
    assert.equal(applied, 0, what); assert.equal(g.narrateReady, narrate, what);
    assert.equal(g.cloudSync, "off", what);
  }
  // A sign-up's first save, answered, then bea before onSignedIn uses it.
  const t = cloudGame(); t.net.answer = answers(() => assert.fail("no read"));
  const f = t.g.cloudPush; t.g.cloudPush = async () => { const r = await f(); t.signIn("bea"); return r; };
  const shown = panelHistory(t);
  assert.deepEqual({ ...await t.g.onSignedIn(true, "ann", "sub-ann") }, { signedIn: false, saved: false });
  for (const p of [...shown, t.panel()]) assert.doesNotMatch(p, /saved to cloud|\bbea\b/i);
});

test("TUN-128 round 1 (4): an older sign-in answering after a newer one finished claims nothing", async () => {
  const BEA = withLevel(clone(CLOUD), 5);
  const t = cloudGame(); const { g, net } = t;
  net.answer = answers(req => reply(200, req.token.startsWith("token-bea") ? clone(BEA) : clone(CLOUD)));
  t.signIn(null);
  const heldA = deferred();
  g.cogSignIn = async u => { if (u === "ann") { await heldA.promise; return signedInSession(ANN); }
    t.signIn("bea"); return signedInSession({ "cognito:username": "bea", sub: "sub-bea" }); };
  const a = g.signInWith("ann", "acorn map tulip wren"); await tick();
  assert.equal((await g.signInWith("bea", "fig map oak ivy")).ok, true);
  g.commitProgress();
  assert.equal(t.queuedSaves(), 1);
  const progress = JSON.stringify(g.progress), panel = t.panel(), sent = net.requests.length;
  heldA.resolve(); const r = await a; await tick();   // ann's answer, with bea still the stored account
  assert.equal(r.ok, false);
  assert.equal(g.cloudSync, "ready", "bea's sync stands");
  assert.equal(t.queuedSaves(), 1, "and her queued save");
  assert.equal(JSON.stringify(g.progress), progress);
  assert.equal(t.panel(), panel);
  assert.equal(net.requests.length, sent, "nothing for ann");
  await t.runSaves();
  assert.equal(puts(net).at(-1).token, "token-bea:sub-bea");
});

test("TUN-128 round 1 (5): a panel redraw that finds another account, or nobody, ends the run instead of crediting it", async () => {
  for (const [what, change] of [["bea", t => t.signIn("bea")], ["nobody", t => t.signIn(null)], ["ann with another sub", t => t.setSubOf(n => "sub-" + n + "-new")]]) {
    const t = cloudGame(); const { g, net } = t; net.answer = routes();
    await g.onSignedIn(false); const before = puts(net).length;
    change(t);
    g.renderAuth();   // what opening Home does
    assert.doesNotMatch(t.panel(), /Signed in as|syncs across|\bbea\b/i, `${what}: no row for this run`);
    assert.equal(g.cloudSync, "off", `${what}: and nothing writable`);
    t.signIn("ann"); t.setSubOf(n => "sub-" + n);
    g.commitProgress(); await t.runSaves();
    assert.equal(puts(net).length, before, `${what}: no PUT before a fresh load`);
  }
  // A redraw while the cache still names this run's account shows it, by the run's own name.
  const t = cloudGame(); t.net.answer = routes();
  await t.g.onSignedIn(false); t.g.renderAuth();
  assert.match(t.panel(), /Signed in as ann/); assert.equal(t.g.cloudSync, "ready");
});

// ---- the cache contract, through the vendored Cognito library itself ----
function realLibrary(answer) {
  const ctx = { console, setTimeout, clearTimeout, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, DataView, crypto: globalThis.crypto,
    navigator: { userAgent: "node" }, fetch: async () => answer() };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(readFileSync(join(ROOT, "vendor", "cognito", "amazon-cognito-identity.min.js"), "utf8"), ctx);
  return ctx.AmazonCognitoIdentity;
}
const b64url = o => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwtOf = claims => b64url({ alg: "RS256", kid: "test" }) + "." + b64url(claims) + ".signature";
const memoryStorage = () => { const m = new Map();
  return { m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, clear: () => m.clear() }; };

test("TUN-128 round 1: the game reads who is signed in where, and as, the vendored Cognito library stores it", async () => {
  let answer = async () => { throw new TypeError("Failed to fetch"); };
  const lib = realLibrary(() => answer());
  const { g } = cloudGame();
  const st = memoryStorage(), client = g.AUTH.clientId, prefix = "CognitoIdentityServiceProvider." + client;
  g.userPool = new lib.CognitoUserPool({ UserPoolId: g.AUTH.userPoolId, ClientId: client, Storage: st });
  g.__window.AmazonCognitoIdentity = lib;
  const past = Math.floor(Date.now() / 1000) - 3600;
  const store = (name, claims, at = prefix + "." + name) => {
    st.setItem(prefix + ".LastAuthUser", name);
    if (claims) { st.setItem(at + ".idToken", jwtOf(claims)); st.setItem(at + ".accessToken", jwtOf({ username: name, exp: past }));
      st.setItem(at + ".refreshToken", "opaque"); st.setItem(at + ".clockDrift", "0"); } };
  // An expired token still names its account; the sub and the name must both match.
  store("ann", { "cognito:username": "ann", sub: "sub-ann", exp: past });
  assert.deepEqual({ ...g.cachedAccount() }, { name: "ann", tokenName: "ann", sub: "sub-ann" });
  assert.equal(g.accountIs("ann", "sub-ann"), true);
  assert.equal(g.accountIs("ann", "sub-other"), false);
  assert.equal(g.accountIs("bea", "sub-ann"), false);
  // Under another client's key, or with no token at all: no account named.
  st.clear(); store("ann", { "cognito:username": "ann", sub: "sub-ann" }, "CognitoIdentityServiceProvider.another-client.ann");
  assert.equal(g.cachedAccount().tokenName, ""); assert.equal(g.accountIs("ann", "sub-ann"), false);
  st.clear(); store("ann", null);
  assert.equal(g.accountIs("ann", "sub-ann"), false);
  st.clear(); assert.equal(g.cachedAccount(), null, "nobody stored");
  // The expired session can't be refreshed offline: still ann, so the cloud is resting ({}).
  store("ann", { "cognito:username": "ann", sub: "sub-ann", exp: past });
  assert.deepEqual({ ...await g.freshId("ann", "sub-ann") }, {});
  // The service refuses the refresh: the library clears the session, so nobody is signed in.
  answer = async () => ({ ok: false, status: 400, headers: { get: () => null },
    json: async () => ({ __type: "NotAuthorizedException", message: "Refresh Token has been revoked" }), text: async () => "" });
  assert.deepEqual({ ...await g.freshId("ann", "sub-ann") }, { gone: true });
  assert.equal(st.getItem(prefix + ".LastAuthUser"), null, "the library cleared it");
});

// ---------- TUN-128, PR review round 2 ----------
test("TUN-128 round 2: the first lookup's token is checked against the cache before the load is even begun", async () => {
  const t = cloudGame(); const { g, net } = t; net.answer = routes();
  t.signIn(null);
  g.cogSignIn = async () => { t.signIn("ann"); return signedInSession(ANN); };
  let entered = false; const pull = g.cloudPull; g.cloudPull = a => { entered = true; t.signIn("ann"); return pull(a); };
  const release = t.holdNextLookup();
  const signing = g.signInWith("ann", "acorn map tulip wren"); await tick();
  t.signIn("bea"); release();   // ann's valid token comes back with bea selected
  assert.equal((await signing).ok, false);
  assert.equal(entered, false, "refused before the load, not rescued by a check inside it");
  assert.deepEqual(net.requests, []);
});

test("TUN-128 round 2: boot's resume is the cached account's, by sub — a new sub under the name during the first lookup loads nothing", async () => {
  const t = cloudGame(); const { g, net } = t; net.answer = routes();
  const release = t.holdNextLookup();
  const resuming = g.onSignedIn(false); await tick();
  t.setSubOf(n => "sub-" + n + "-2");   // the cache and the session both say ann with another sub now
  release();
  assert.deepEqual({ ...await resuming }, { signedIn: false, saved: false });
  assert.deepEqual(net.requests, [], "no GET");
  assert.equal(g.cloudSync, "off");
});

test("TUN-128 round 2 (3): an offline lookup whose account then changes is a lost account, not the cloud resting", async () => {
  const t = cloudGame(); const { g, net } = t; net.answer = routes();
  await g.onSignedIn(false); const before = puts(net).length;
  t.offline("ann"); g.commitProgress(); await t.runSaves();   // resting, still ready
  assert.equal(g.cloudResting, true); assert.equal(g.cloudSync, "ready");
  t.afterNextLookup(() => t.signIn("bea"));   // the lookup said "offline, still ann"; then bea, before the save goes on
  g.commitProgress(); await t.runSaves();
  assert.equal(g.cloudSync, "off", "revoked");
  t.signIn("ann"); t.offline("ann", false);
  g.commitProgress(); await t.runSaves();
  assert.equal(puts(net).length, before, "no PUT when ann is back, before a fresh load");
});

test("TUN-128 round 2: a load whose body finishes under another account is lost, even if ann is back before it is used", async () => {
  const BEA = withLevel(clone(CLOUD), 5);
  const t = cloudGame(); const { g, net } = t;
  net.answer = answers(() => ({ ok: true, status: 200, json: async () => { t.signIn("bea"); return clone(BEA); } }));
  const pull = g.cloudPull; g.cloudPull = async a => { const r = await pull(a); t.signIn("ann"); return r; };
  const before = JSON.stringify(g.progress), stored = g.__window.localStorage.getItem("mg_progress"), narrate = g.narrateReady;
  let applied = 0; const apply = g.applyProgress; g.applyProgress = () => { applied++; apply(); };
  let narrated = 0; const realNarrate = g.narrate; g.narrate = (...a) => { narrated++; return realNarrate(...a); };
  assert.deepEqual({ ...await g.onSignedIn(false) }, { signedIn: false, saved: false });
  assert.equal(narrated, 0, "nothing read aloud");
  assert.equal(JSON.stringify(g.progress), before);
  assert.equal(g.__window.localStorage.getItem("mg_progress"), stored);
  assert.equal(applied, 0); assert.equal(g.narrateReady, narrate);
  g.commitProgress(); await t.runSaves();
  assert.deepEqual(puts(net), []);
});

test("TUN-128 round 2 (4): a loss the final redraw finds is no sign-in, and no save credited", async () => {
  // The redraw that would show the outcome is the first to see bea: a failed load, and a sign-up's first save.
  const lateLoss = t => { const render = t.g.renderAuth; t.g.renderAuth = s => { t.g.renderAuth = render; t.signIn("bea"); render(s); }; };
  for (const what of ["a failed load", "a sign-up's first save"]) {
    const t = cloudGame(); const { g, net } = t;
    if (what === "a failed load") {
      net.answer = answers(() => reply(503, {}));
      const pull = g.cloudPull; g.cloudPull = async a => { const r = await pull(a); lateLoss(t); return r; };
      assert.deepEqual({ ...await g.onSignedIn(false) }, { signedIn: false, saved: false }, what);
    } else {
      net.answer = answers(() => assert.fail("no read"), () => reply(200, { ok: true }));
      const push = g.cloudPush; g.cloudPush = async () => { const r = await push(); lateLoss(t); return r; };
      assert.deepEqual({ ...await g.onSignedIn(true, "ann", "sub-ann") }, { signedIn: false, saved: false }, what);
    }
    assert.equal(g.cloudSync, "off", what);
    assert.doesNotMatch(t.panel(), /Signed in as|saved to cloud/, what);
  }
});

test("TUN-128 round 2: opening Home after another tab switched the account ends this tab's run, and the row names only its own account", async () => {
  for (const [what, change] of [["bea", t => t.signIn("bea")], ["nobody", t => t.signIn(null)]]) {
    const t = cloudGame(); const { g, net } = t; net.answer = routes();
    await g.onSignedIn(false); const before = puts(net).length;
    g.commitProgress(); assert.equal(t.queuedSaves(), 1);
    change(t);
    g.openHome();   // the game's own Home entry
    assert.doesNotMatch(t.panel(), /Signed in as|\bbea\b/i, what);
    assert.equal(t.queuedSaves(), 0, `${what}: the queued save is dropped`);
    t.signIn("ann");
    g.commitProgress(); await t.runSaves();
    assert.equal(puts(net).length, before, `${what}: no PUT before a fresh load`);
  }
  // The row's name is the run's, read once with the check: a switch just after the check can't put bea's name in it.
  const t = cloudGame(); t.net.answer = routes();
  await t.g.onSignedIn(false);
  const check = t.g.accountIs; t.g.accountIs = (n, s) => { const ok = check(n, s); t.signIn("bea"); return ok; };
  t.g.renderAuth(); t.g.accountIs = check;
  assert.doesNotMatch(t.panel(), /\bbea\b/i);
});

// ---------- TUN-128, PR review round 3 ----------
test("TUN-128 round 3: boot's own resume, its first lookup held: a new sub under the name in the meantime loads nothing", async () => {
  const t = cloudGame({ bootUser: "ann", holdBoot: true, answer: routes() });
  await tick();
  t.setSubOf(n => "sub-" + n + "-2");   // the cache and the session both name ann with another sub now
  t.releaseBoot(); for (let i = 0; i < 4; i++) await tick();
  assert.deepEqual(t.net.requests, [], "no GET");
  assert.equal(t.g.cloudSync, "off");
});

test("TUN-128 round 3 (1): a sign-in begun while boot's resume is still out ends that resume: nothing of ann's lands, and bea's first save is this device's own garden", async () => {
  const ANNS = withLevel(clone(CLOUD), 6);
  const t = cloudGame({ bootUser: "ann", holdBoot: true,
    answer: answers(req => reply(200, req.token.startsWith("token-bea") ? null : clone(ANNS)), () => reply(200, { ok: true })) });
  const { g, net } = t;
  await tick();
  const device = JSON.stringify(g.progress), local = lvl(g.progress);
  let applied = 0, narrated = 0;
  const apply = g.applyProgress; g.applyProgress = () => { applied++; apply(); };
  const narrate = g.narrate; g.narrate = (...a) => { narrated++; return narrate(...a); };
  const heldB = deferred();
  g.cogSignIn = async () => { await heldB.promise; t.signIn("bea"); return signedInSession({ "cognito:username": "bea", sub: "sub-bea" }); };
  const b = g.signInWith("bea", "fig map oak ivy"); await tick();
  t.releaseBoot(); for (let i = 0; i < 6; i++) await tick();   // ann's resume goes on while bea authenticates
  assert.equal(applied, 0, "ann's garden not applied"); assert.equal(narrated, 0, "nor read aloud");
  assert.equal(JSON.stringify(g.progress), device);
  assert.equal(puts(net).length, 0, "no first save for ann");
  heldB.resolve(); assert.equal((await b).ok, true);
  const sent = puts(net);
  assert.equal(sent.length, 1, "bea's cloud copy was empty: her first save");
  assert.equal(sent[0].token, "token-bea:sub-bea");
  assert.equal(lvl(JSON.parse(sent[0].body)), local, "this device's own garden, not ann's");
});

test("TUN-128 round 3: a lookup that saw nobody, or another sub, stays lost even if ann is back before its caller goes on", async () => {
  for (const [what, before, after] of [
    ["nobody", t => t.signIn(null), t => t.signIn("ann")],
    ["another sub cached, offline", t => { t.offline("ann"); t.setCache(() => ({ "cognito:username": "ann", sub: "sub-ann-reused" })); },
      t => { t.setCache(null); t.offline("ann", false); }],
  ]) {
    // A ready save.
    const t = cloudGame(); const { g, net } = t; net.answer = routes();
    await g.onSignedIn(false); const sent = puts(net).length;
    const real = g.freshId; g.freshId = (n, s) => real(n, s).then(r => { after(t); return r; });
    before(t); g.commitProgress(); await t.runSaves();
    g.freshId = real;
    assert.equal(g.cloudSync, "off", `${what}: revoked`);
    assert.equal(g.cloudResting, false, `${what}: not the cloud resting`);
    g.commitProgress(); await t.runSaves();
    assert.equal(puts(net).length, sent, `${what}: nothing until a fresh load`);
    // The form's load lookup.
    const u = cloudGame(); u.net.answer = routes();
    u.g.cogSignIn = async () => signedInSession(ANN);
    const realU = u.g.freshId; let n = 0;
    u.g.freshId = (a, b) => (++n === 2 ? (before(u), realU(a, b).then(r => { after(u); return r; })) : realU(a, b));
    assert.equal((await u.g.signInWith("ann", "acorn map tulip wren")).ok, false, `${what}: the form keeps its retry`);
    assert.deepEqual(u.net.requests, [], what);
  }
});

// TUN-145 (GPT rounds 1 and 2): with Home's signed-in row showing, a share whose account lookup keeps throwing
// marks the cloud resting, which redraws the panel, which reads the account again and throws too. That second
// throw must silence nothing; and the redraw clears the panel and its flags BEFORE it reads (as on main), so
// what comes after — a progress save, closing Home — never meets a stale "saved to cloud" or a left-over form.
const throwingPool = () => { const p = { reads: 0, getCurrentUser() { p.reads++; throw new Error("storage unavailable"); } }; return p; };
const bigShare = () => ({ v: 3, meta: { title: "Hi", created: 1, updated: 1 }, palette: "pentatonic", time: { cols: 16, tempo: 108, groove: 0 },
  tracks: [{ kind: "melody", voice: "musicbox", notes: Array.from({ length: 900 }, (_, i) => ({ p: 48 + (i % 24), c: i % 16, len: 1 })) }, { kind: "drums", hits: [] }] });
test("TUN-145: a big share while every account lookup throws says the cloud is resting, raised; local saves after it go on", async () => {
  const { g, net, panel, queuedSaves } = cloudGame();
  net.answer = answers(() => reply(200, null));
  await g.onSignedIn(false);
  assert.match(panel(), /Signed in as ann — progress syncs across your devices\. — saved to cloud/, "set-up: the saved row");
  assert.equal(g.cloudResting, false, "set-up: the cloud is awake");
  const toasts = [], raised = [], copied = [], pool = g.userPool, broken = throwingPool();
  g.toast = (t, above) => { toasts.push(String(t)); raised.push(above === true); };
  g.copyLink = url => copied.push(url);
  const s = bigShare(); assert.ok(g.encodeSong(s).length > g.SHARE_MAX, "too big for a link, so it goes to the cloud");
  const sent = net.requests.length;
  g.userPool = broken;
  try {
    await g.shareSong(s);   // resolves: a rejection would fail the test here
    assert.deepEqual(toasts, ["☁️ The cloud is resting just now — try sharing this song again later."]);
    assert.deepEqual(raised, [true], "raised above the Jukebox");
    assert.equal(g.cloudResting, true, "a failed lookup is a failed cloud call");
    assert.ok(broken.reads >= 2, "the panel's redraw read the account again, and that read threw too");
    assert.deepEqual([net.requests.length - sent, copied, s.meta.cloudId], [0, [], undefined], "no request, no link, nothing kept");
    assert.doesNotMatch(panel(), /saved to cloud/, "no stale claim that the progress is in the cloud");
    // Round 2, finding 1: finishing a level saves progress, and that save must not throw on a stale "saved" row.
    const reads = broken.reads;
    g.progress.packages.intro.level = 5;
    g.commitProgress();   // a throw here would stop stageComplete before "Next level"
    assert.equal(lvl(JSON.parse(g.__window.localStorage.getItem("mg_progress"))), 5, "the level is kept on this device");
    assert.equal(broken.reads, reads, "the save redrew nothing, so it read no account");
    assert.equal(queuedSaves(), 1, "and its cloud save is queued as usual");
  } finally { g.userPool = pool; }
});

test("TUN-145: closing Home while the account lookup throws still empties the panel, so no passphrase stays in it", async () => {
  const homeoverlay = { style: { display: "flex" } }, { g, net, authbox } = cloudGame({ elements: { homeoverlay } });
  net.answer = answers(() => reply(200, null));
  await g.onSignedIn(false);
  authbox.appendChild({ textContent: "", value: "acorn map tulip wren" });   // stands for a sign-in form with its words typed in
  const pool = g.userPool; g.userPool = throwingPool();
  try {
    try { g.closeHome(); } catch (e) { assert.match(String(e), /storage unavailable/, "only the lookup's own error"); }
    assert.equal(homeoverlay.style.display, "none", "Home is closed");
    assert.deepEqual(authbox.kids, [], "the hidden panel holds nothing: the form and its words are gone");
  } finally { g.userPool = pool; }
});
