// TUN-87: when the cloud is switched off at the month's budget — or is just busy — the game says one calm thing,
// "the cloud is resting", and never claims a song was deleted, a list is empty, or an error happened.
// A switched-off API answers in ways the game cannot tell from a busy one: 503 (a function at concurrency 0),
// API Gateway's own 404 (the default endpoint disabled), 429, or a fetch that throws (no CORS headers). Only the
// API's own {"error":"not found"} means a song is gone. The panel's resting lines are in cloud-sync.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadGame } from "./harness.mjs";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./helpers/game-scripts.mjs";

const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const notJson = (status = 200) => ({ ok: status < 300, status, json: async () => { throw new SyntaxError("Unexpected token <"); } });
const SONG = () => ({ v: 3, meta: { title: "Hi", created: 1, updated: 1 }, palette: "pentatonic",
  time: { cols: 16, tempo: 108, groove: 0 }, tracks: [{ kind: "melody", voice: "musicbox", notes: [{ p: 60, c: 0, len: 1 }] }, { kind: "drums", hits: [] }] });
// Every answer that is NOT the song and NOT the API's own "no such song".
const RESTING = {
  "429": () => reply(429, { message: "Too Many Requests" }),
  "503 (a function switched off)": () => reply(503, { message: "Service Unavailable" }),
  "500": () => reply(500, { error: "server error" }),
  "API Gateway's 404 (endpoint disabled)": () => reply(404, { message: "Not Found" }),
  "a 404 that is not JSON": () => notJson(404),
  "403": () => reply(403, { message: "Forbidden" }),
  "a thrown fetch (no CORS headers)": () => { throw new TypeError("Failed to fetch"); },
  "a 200 that is not JSON": () => notJson(200),
  "a 200 of null": () => reply(200, null),
  "a 200 of {}": () => reply(200, {}),
  "a 200 whose song is not an object": () => reply(200, { id: "abc", song: "x" }),
};
const GONE = () => reply(404, { error: "not found" });
const DELETED = /may have been deleted/;
const RESTING_LINE = /☁️ The cloud is resting just now/;

// ---------- a #song= link at boot ----------
function bootLink(answer) {
  const texts = [], requests = [];
  const game = loadGame({ setup: w => {
    const create = w.document.createElement;
    Object.defineProperty(w.document, "createElement", { configurable: true, value: tag => new Proxy(create(tag), {
      set(t, k, v) { if (k === "textContent") texts.push(String(v)); return true; } }) });
    w.location = { ...w.location, hash: "#song=abc", search: "", pathname: "/index.html" };
    w.history = { state: null, replaceState() {} };
    w.fetch = async url => { requests.push(String(url)); return answer(); };
  } });
  return { game, requests, toast: () => texts.join(" | ") };
}
const ticks = () => new Promise(r => setTimeout(r, 20));

test("a #song= link the cloud cannot answer says it is resting, never that the song may be deleted", async () => {
  for (const [what, answer] of Object.entries(RESTING)) {
    const b = bootLink(answer);
    await ticks();
    assert.equal(b.requests.length, 1, what);
    assert.doesNotMatch(b.toast(), DELETED, what);
    assert.match(b.toast(), /The cloud is resting just now, so this song can't open yet\. Try the link again later\./, what);
    assert.doesNotMatch(b.toast(), /⚠️/, `${what}: no warning sign`);
    assert.equal(b.game.isStudioScope(), true, `${what}: the Studio is open to play in`);
  }
});

test("only the API's own not-found says the song may have been deleted; a real song opens", async () => {
  const gone = bootLink(GONE); await ticks();
  assert.match(gone.toast(), /That song link didn't work — it may have been deleted\./);
  assert.doesNotMatch(gone.toast(), RESTING_LINE);
  const ok = bootLink(() => reply(200, { id: "abc", song: SONG() })); await ticks();
  assert.match(ok.toast(), /A song from a friend/);
});

// ---------- Melodies' cloud section, and sharing a big song ----------
function el(tag) {
  let text = "";
  const e = { tag, children: [], className: "", style: {}, dataset: {}, onclick: null,
    get textContent() { return text; }, set textContent(v) { text = String(v); e.children = []; },
    get innerHTML() { return ""; }, set innerHTML(v) { e.children = []; },
    appendChild(c) { e.children.push(c); c.parent = e; return c; },
    remove() { if (e.parent) e.parent.children = e.parent.children.filter(x => x !== e); },
    addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false } };
  return e;
}
const toasts = [];
const mlist = el("div");
const g = loadGame({ fresh: true, elements: { mlist }, setup: w => { w.__answer = () => { throw new Error("no answer set"); };
  w.fetch = async (url, opts = {}) => w.__answer(String(url), opts.method || "GET"); } });
Object.defineProperty(g.__document, "createElement", { value: tag => el(String(tag).toLowerCase()), configurable: true });
const raised = [];   // TUN-111: whether each toast was raised above the overlays (toast(msg, true))
g.toast = (t, above) => { toasts.push(String(t)); raised.push(above === true); };
g.copyLink = () => {};
g.userPool = { getCurrentUser: () => ({ getUsername: () => "ann",
  getSession: cb => cb(null, { isValid: () => true, getIdToken: () => ({ payload: { "cognito:username": "ann" }, getJwtToken: () => "t" }) }) }) };
const answerWith = fn => { g.__window.__answer = fn; };
const texts = () => { const out = []; const walk = e => { out.push(e.textContent); e.children.forEach(walk); }; walk(mlist); return out.join(" | "); };
const button = (label) => { const out = []; const walk = e => { if (e.tag === "button" && e.textContent === label) out.push(e); e.children.forEach(walk); }; walk(mlist); return out[0]; };

test("Melodies says the cloud is resting, not 'Nothing here yet', when the list cannot be loaded", async () => {
  for (const [what, answer] of Object.entries({ ...RESTING, "a 200 whose songs is not a list": () => reply(200, { songs: "x" }) })) {
    if (what === "a 200 whose song is not an object") continue;
    answerWith(() => answer());
    await g.openMelodies();
    assert.match(texts(), /☁️ The cloud is resting just now — your cloud songs are safe there\. Try again in a moment\./, what);
    assert.doesNotMatch(texts(), /Nothing here yet/, what);
  }
  answerWith(() => reply(200, { songs: [] }));
  await g.openMelodies();
  assert.match(texts(), /Nothing here yet — share a big song/, "an empty list is still 'nothing here yet'");
  assert.doesNotMatch(texts(), RESTING_LINE);
});

test("Melodies' ▶ Load and 🗑 say the cloud is resting when it cannot be reached; a gone song is not 'resting'", async () => {
  const list = () => reply(200, { songs: [{ id: "c1", title: "Tune" }] });
  for (const [what, answer] of Object.entries(RESTING)) {
    answerWith((url, method) => (/\/songs$/.test(url) ? list() : answer()));
    await g.openMelodies();
    toasts.length = 0; await button("▶ Load").onclick();
    assert.deepEqual(toasts, ["☁️ The cloud is resting just now — try again later."], `load: ${what}`);
    if (what === "a 200 whose song is not an object" || /200/.test(what)) continue;   // a DELETE has no body to check
    toasts.length = 0; await button("🗑").onclick();
    assert.deepEqual(toasts, ["☁️ The cloud is resting just now — try again later."], `delete: ${what}`);
  }
  answerWith((url, method) => (/\/songs$/.test(url) ? list() : GONE()));
  await g.openMelodies();
  toasts.length = 0; await button("▶ Load").onclick();
  assert.deepEqual(toasts, ["⚠️ Couldn't load that song."], "a song the API says is gone");
  let listed = 0;
  answerWith((url, method) => (/\/songs$/.test(url) ? (listed++, list()) : GONE()));
  await g.openMelodies(); listed = 0;
  toasts.length = 0; await button("🗑").onclick(); await ticks();
  assert.deepEqual(toasts, [], "deleting a song that is already gone is not a failure");
  assert.equal(listed, 1, "Melodies reloads its list");
});

test("sharing a big song the cloud cannot take says it is resting", async () => {
  const big = SONG(); big.tracks[0].notes = Array.from({ length: 900 }, (_, i) => ({ p: 48 + (i % 24), c: i % 16, len: 1 }));
  for (const [what, answer] of Object.entries({ ...RESTING, "a 200 with no id": () => reply(200, { song: SONG() }) })) {
    if (what === "a 200 whose song is not an object") continue;   // it has an id: the song was stored
    answerWith(() => answer());
    toasts.length = 0; await g.shareSong(big);
    assert.equal(toasts.at(-1), "☁️ The cloud is resting just now — try sharing this song again later.", what);
  }
});

// TUN-111: the API refuses a song over its size cap with 413 and a new song from a full account with 409
// (backend/src/songs-api.mjs). Both are the cloud answering: each gets its own line, and neither is "resting".
const TOO_BIG_LINE = "🌱 This song is too big to share, even from the cloud — try a shorter one.";
const FULL_LINE = "☁️ Your cloud is full — delete a song under ☁️ In the cloud in the 🎵 Jukebox to make room.";
const SHARE_RESTING_LINE = "☁️ The cloud is resting just now — try sharing this song again later.";
const SHARE_ANSWERS = {
  "200 with an id": [() => reply(200, { id: "s1" }), { id: "s1" }, null, false],
  "413 too large": [() => reply(413, { error: "too large" }), "too big", TOO_BIG_LINE, false],
  "409 song limit reached": [() => reply(409, { error: "song limit reached" }), "full", FULL_LINE, false],
  "429": [() => reply(429, { message: "Too Many Requests" }), null, SHARE_RESTING_LINE, true],
  "a thrown fetch": [() => { throw new TypeError("Failed to fetch"); }, null, SHARE_RESTING_LINE, true],
};
test("TUN-111: cloudSongCreate tells too big, full and not reached apart, and only not reached is resting", async () => {
  for (const [what, [answer, want, , resting]] of Object.entries(SHARE_ANSWERS)) {
    for (const before of [false, true]) {   // whatever the last call said, this answer decides
      answerWith(before ? () => { throw new TypeError("Failed to fetch"); } : () => reply(200, { id: "x" }));
      await g.cloudSongCreate(SONG(), "Hi", "unlisted");
      assert.equal(g.cloudResting, before, `${what}: set-up`);
      answerWith(() => answer());
      assert.deepEqual(await g.cloudSongCreate(SONG(), "Hi", "unlisted"), want, what);
      assert.equal(g.cloudResting, resting, `${what}, after ${before ? "a failure" : "a success"}`);
    }
  }
});

test("TUN-111: sharing a big song says it is too big, or the cloud is full, or resting — and a refusal keeps no link", async () => {
  const big = () => { const s = SONG(); s.tracks[0].notes = Array.from({ length: 900 }, (_, i) => ({ p: 48 + (i % 24), c: i % 16, len: 1 })); return s; };
  assert.ok(g.encodeSong(big()).length > g.SHARE_MAX, "too big for a link, so it goes to the cloud");
  const copied = []; const realCopy = g.copyLink; g.copyLink = url => copied.push(url);
  try {
    for (const [what, [answer, , line]] of Object.entries(SHARE_ANSWERS)) {
      const s = big(); answerWith(() => answer());
      toasts.length = 0; raised.length = 0; copied.length = 0;
      await g.shareSong(s);
      if (line === null) {
        assert.deepEqual(copied, [g.cloudLink("s1")], what);
        assert.equal(s.meta.cloudId, "s1", what);
        assert.deepEqual(toasts, ["☁️ Saving to the cloud…"], `${what}: no refusal line`);
      } else {
        assert.deepEqual(toasts, ["☁️ Saving to the cloud…", line], what);
        assert.deepEqual(raised, [false, true], `${what}: the outcome is raised above the Jukebox, which stays open while its row shares`);
        assert.deepEqual(copied, [], `${what}: no link`);
        assert.equal(s.meta.cloudId, undefined, `${what}: nothing kept, so the next press asks the cloud again`);
        assert.doesNotMatch(line, /\d{3}|⚠️/, `${what}: no status code, no warning sign`);
      }
    }
  } finally { g.copyLink = realCopy; }
});

test("TUN-111: a sign-in lookup that throws while sharing is the cloud not reached, not a share stuck at 'Saving'", async () => {
  const signedIn = g.userPool, sent = [];
  g.userPool = { getCurrentUser: () => ({ getUsername: () => "ann", getSession: () => { throw new Error("storage unavailable"); } }) };
  const copied = []; const realCopy = g.copyLink; g.copyLink = url => copied.push(url);
  try {
    answerWith(url => { sent.push(url); return reply(200, { id: "s1" }); });
    assert.equal(await g.cloudSongCreate(SONG(), "Hi", "unlisted"), null);
    assert.equal(g.cloudResting, true);
    const s = SONG(); s.tracks[0].notes = Array.from({ length: 900 }, (_, i) => ({ p: 48 + (i % 24), c: i % 16, len: 1 }));
    toasts.length = 0; raised.length = 0; await g.shareSong(s);
    assert.deepEqual(toasts, ["☁️ Saving to the cloud…", SHARE_RESTING_LINE]);
    assert.deepEqual(raised, [false, true]);
    assert.deepEqual([copied, sent, s.meta.cloudId], [[], [], undefined], "no request, no link, nothing kept");
  } finally { g.userPool = signedIn; g.copyLink = realCopy; }
});

// TUN-145: the lookup before cloudSongCreate — signedIn()'s getCurrentUser() — can throw too. Here only its
// first read throws, so a share that carried on into cloudSongCreate after it would succeed and copy a link.
const SIGN_IN_LINE = "🌱 This song's too big for a link — sign in (🏡 Home) to share it from the cloud.";
const bigSong = () => { const s = SONG(); s.tracks[0].notes = Array.from({ length: 900 }, (_, i) => ({ p: 48 + (i % 24), c: i % 16, len: 1 })); return s; };
test("TUN-145: a getCurrentUser() that throws while sharing a big song says the cloud is resting, raised, and keeps no link", async () => {
  const pool = g.userPool, sent = [], copied = [], realCopy = g.copyLink; g.copyLink = url => copied.push(url);
  try {
    answerWith(() => reply(200, { id: "x" })); await g.cloudSongCreate(SONG(), "Hi", "unlisted");
    assert.equal(g.cloudResting, false, "set-up: the cloud is awake");
    let reads = 0;
    g.userPool = { getCurrentUser: () => { if (reads++ === 0) throw new Error("storage unavailable"); return pool.getCurrentUser(); } };
    answerWith(url => { sent.push(url); return reply(200, { id: "s1" }); });
    const s = bigSong(); assert.ok(g.encodeSong(s).length > g.SHARE_MAX, "too big for a link, so it goes to the cloud");
    toasts.length = 0; raised.length = 0;
    await g.shareSong(s);   // resolves: a rejection would fail the test here
    assert.deepEqual(toasts, [SHARE_RESTING_LINE], "the resting line alone: no sign-in line, no 'Saving…'");
    assert.deepEqual(raised, [true], "raised above the Jukebox, which stays open while its row shares");
    assert.equal(g.cloudResting, true, "a failed lookup is a failed cloud call");
    assert.deepEqual([copied, sent, s.meta.cloudId], [[], [], undefined], "no request, no link, nothing kept");
    assert.equal(reads, 1, "one lookup, and nothing after it");
    // The next press asks again; once the lookup works, the share goes through and the cloud is awake.
    toasts.length = 0; raised.length = 0;
    await g.shareSong(s);
    assert.deepEqual([copied, sent.length, s.meta.cloudId, g.cloudResting], [[g.cloudLink("s1")], 1, "s1", false]);
    assert.deepEqual(toasts, ["☁️ Saving to the cloud…"]);
  } finally { g.userPool = pool; g.copyLink = realCopy; }
});

test("TUN-145: a lookup that finds no one still asks the player to sign in, and asks the cloud nothing", async () => {
  const pool = g.userPool, sent = [], copied = [], realCopy = g.copyLink; g.copyLink = url => copied.push(url);
  try {
    for (const [what, nobody] of [["no user", { getCurrentUser: () => null }], ["no pool (no cloud set up)", null]]) {
      for (const before of [false, true]) {   // a lookup that answers is no cloud call: the panel's line stays as it was
        g.userPool = pool;
        answerWith(before ? () => { throw new TypeError("Failed to fetch"); } : () => reply(200, { id: "x" }));
        await g.cloudSongCreate(SONG(), "Hi", "unlisted");
        assert.equal(g.cloudResting, before, `${what}: set-up`);
        g.userPool = nobody; sent.length = 0; copied.length = 0;
        answerWith(url => { sent.push(url); return reply(200, { id: "s1" }); });
        const s = bigSong(); toasts.length = 0; raised.length = 0;
        await g.shareSong(s);
        assert.deepEqual(toasts, [SIGN_IN_LINE], what);
        assert.deepEqual(raised, [false], `${what}: today's sign-in line, as before`);
        assert.deepEqual([copied, sent, s.meta.cloudId], [[], [], undefined], `${what}: no request, no link, nothing kept`);
        assert.equal(g.cloudResting, before, `${what}, after ${before ? "a failure" : "a success"}`);
      }
    }
  } finally { g.userPool = pool; g.copyLink = realCopy; }
});

// The Jukebox stays open while one of its rows shares: the toast must sit above it, or the refusal is unread.
test("TUN-111: a raised toast shows above the Jukebox overlay; an ordinary one stays below", () => {
  const css = readFileSync(join(ROOT, "index.html"), "utf8");
  const z = sel => Number(new RegExp(`\\n\\s*\\${sel}\\{[^}]*z-index:(\\d+)`).exec(css)[1]);
  assert.ok(z(".toast.above") > z(".overlay"), "the share outcome over the Jukebox (TUN-135's .toast.above)");
  assert.ok(z(".toast") < z(".overlay"), "every other toast where it was");
});

// ---------- making an account while sign-ups are switched off ----------
// Since TUN-93 an account is made from the garden card (js/garden-card.js createGarden), never from a typed form.
const card = () => g.gardenAttempt("brave-otter-42", ["acorn", "map", "tulip", "wren"]);
test("a sign-up the trigger refuses says the garden isn't taking new accounts, calmly, and withdraws the card; other errors never show Cognito's words", async () => {
  const CLOSED = "🌱 The garden isn't taking new accounts just now. Keep playing as a guest — your garden is saved on this device — and try again another day.";
  const OTHER = "🌱 Something went wrong just now. Your garden is still saved on this device: try again in a moment.";
  const refusals = [
    { code: "UnexpectedLambdaException", name: "UnexpectedLambdaException", message: "PreSignUp invocation failed due to error TooManyRequestsException." },
    { code: "UserLambdaValidationException", message: "PreSignUp failed with error Rate exceeded." },
    { name: "InvalidLambdaResponseException", message: "Invalid lambda response" },
    { message: "PreSignUp invocation failed due to error AccessDeniedException." },
    { code: "UserLambdaValidationException", message: "PreSignUp failed with error signup-not-garden-name." },
    { code: "UserLambdaValidationException", message: "PreSignUp failed with error signup-has-attributes." },
  ];
  const signUp = g.cogSignUp, signIn = g.cogSignIn, warn = console.warn;
  try {
    console.warn = () => {};
    for (const err of refusals) {
      let signedIn = 0;
      g.cogSignUp = async () => { throw err; };
      g.cogSignIn = async () => { signedIn++; };
      const a = card(), r = await g.createGarden(a);
      assert.deepEqual({ ...r }, { ok: false, stop: true, msg: CLOSED }, JSON.stringify(err));
      assert.equal(signedIn, 0, "no sign-in, no upload, after a refused sign-up");
      assert.equal(a.made, false);
    }
    // Not the trigger: the account was not made, and the same card may try again — in the garden's words.
    g.cogSignUp = async () => { throw { code: "InvalidParameterException", message: "1 validation error detected: Value at 'username' failed" }; };
    const r = await g.createGarden(card());
    assert.deepEqual({ ...r }, { ok: false, msg: OTHER });
    g.cogSignIn = async () => { throw { code: "UnexpectedLambdaException", message: "PreAuthentication failed" }; };
    const inR = await g.signInWith("brave-otter-42", "acorn map tulip wren");
    assert.deepEqual({ ...inR }, { ok: false, msg: OTHER }, "a sign-in never shows Cognito's text either");
  } finally { g.cogSignUp = signUp; g.cogSignIn = signIn; console.warn = warn; }
});

// ---------- making an account once the day's limit is reached (TUN-88) ----------
test("a sign-up past the day's limit says the garden is full today; the trigger's other refusals keep TUN-87's line", async () => {
  const FULL = "🌱 So many new gardeners joined today that the garden is full! Keep playing as a guest — your garden is saved on this device — and make your account tomorrow.";
  const CLOSED = "🌱 The garden isn't taking new accounts just now. Keep playing as a guest — your garden is saved on this device — and try again another day.";
  const full = [   // Cognito's documented shape, and the same text on the error's name or message alone
    { code: "UserLambdaValidationException", name: "UserLambdaValidationException", message: "PreSignUp failed with error daily-signup-limit." },
    { name: "UserLambdaValidationException", message: "PreSignUp failed with error daily-signup-limit." },
    { message: "PreSignUp failed with error daily-signup-limit." },
  ];
  const closed = [   // the backend's other refusals, the cost switch, and a non-trigger error naming the token
    { code: "UserLambdaValidationException", message: "PreSignUp failed with error signup-counter-unavailable." },
    { code: "UserLambdaValidationException", message: "PreSignUp failed with error signup-source-unsupported." },
    { code: "UnexpectedLambdaException", message: "PreSignUp invocation failed due to error TooManyRequestsException." },
  ];
  const signUp = g.cogSignUp, signIn = g.cogSignIn;
  try {
    for (const [errs, want] of [[full, FULL], [closed, CLOSED]]) {
      for (const err of errs) {
        let signedIn = 0;
        g.cogSignUp = async () => { throw err; };
        g.cogSignIn = async () => { signedIn++; };
        const before = JSON.stringify(g.progress);
        const r = await g.createGarden(card());
        assert.deepEqual({ ...r }, { ok: false, stop: true, msg: want }, JSON.stringify(err));
        assert.equal(signedIn, 0, "no sign-in, no upload, after a refused sign-up");
        assert.equal(JSON.stringify(g.progress), before, "the guest's garden is untouched");
        assert.equal(g.cloudSync, "off", "still a guest");
      }
    }
    g.cogSignUp = async () => { throw { code: "InvalidParameterException", message: "daily-signup-limit" }; };
    const warn = console.warn; console.warn = () => {};
    try {
      const r = await g.createGarden(card());
      assert.equal(r.stop, undefined, "only a trigger failure carrying the token is the daily limit");
      assert.doesNotMatch(r.msg, /daily-signup-limit|full/);
    } finally { console.warn = warn; }
  } finally { g.cogSignUp = signUp; g.cogSignIn = signIn; }
});

// The same refusals through the vendored Cognito library as released (vendor/, run in a context of its own) and
// the game's real cogSignUp and submitAuth: Cognito's HTTP answer is all that is synthetic. Each shape below is
// one the library meets; it turns each into the error object the game sees. The library gets the game's own
// localStorage — as in the browser, where both share the page's — so anything it did to storage would show.
function realCognito(answer, localStorage) {
  const calls = [], bodies = [];
  const ctx = { console, setTimeout, clearTimeout, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, DataView, crypto: globalThis.crypto,
    navigator: { userAgent: "node" }, localStorage,
    fetch: async (url, opts) => { calls.push(opts.headers["X-Amz-Target"]); bodies.push(JSON.parse(opts.body)); return answer(); } };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(readFileSync(join(ROOT, "vendor", "cognito", "amazon-cognito-identity.min.js"), "utf8"), ctx);
  return { lib: ctx.AmazonCognitoIdentity, calls, bodies };
}
const cognitoSays = (body, errorType = null) => () => ({ ok: false, status: 400,
  headers: { get: (h) => (/x-amzn-errortype/i.test(h) ? errorType : null) },
  json: async () => { if (body === null) throw new SyntaxError("Unexpected end of JSON input"); return body; }, text: async () => "" });

test("through the real Cognito library: the day's limit says the garden is full; nothing signs in, uploads or changes the guest's garden", async () => {
  const FULL = "🌱 So many new gardeners joined today that the garden is full! Keep playing as a guest — your garden is saved on this device — and make your account tomorrow.";
  const CLOSED = "🌱 The garden isn't taking new accounts just now. Keep playing as a guest — your garden is saved on this device — and try again another day.";
  const LIMIT = "PreSignUp failed with error daily-signup-limit.";
  const cases = [
    ["__type", cognitoSays({ __type: "UserLambdaValidationException", message: LIMIT }), FULL],
    ["a namespaced __type", cognitoSays({ __type: "com.amazonaws.cognito.identity.idp.model#UserLambdaValidationException", message: LIMIT }), FULL],
    ["code", cognitoSays({ code: "UserLambdaValidationException", message: LIMIT }), FULL],
    ["the counter unavailable", cognitoSays({ __type: "UserLambdaValidationException", message: "PreSignUp failed with error signup-counter-unavailable." }), CLOSED],
    ["the error type in a header only (the message is lost)", cognitoSays(null, "UserLambdaValidationException:http://internal.amazon.com/coral/"), CLOSED],
  ];
  const pool = g.userPool, w = g.__window, hadLib = "AmazonCognitoIdentity" in w, lib = w.AmazonCognitoIdentity;
  const saved = () => JSON.stringify(Array.from({ length: w.localStorage.length }, (_, i) => [w.localStorage.key(i), w.localStorage.getItem(w.localStorage.key(i))]).sort());
  try {
    g.commitProgress();   // the guest's garden, saved on this device before they try to make an account
    assert.ok(w.localStorage.getItem("mg_progress"), "the guest's progress is in storage");
    for (const [what, answer, want] of cases) {
      const real = realCognito(answer, w.localStorage), api = [];
      w.AmazonCognitoIdentity = real.lib;
      g.userPool = new real.lib.CognitoUserPool({ UserPoolId: g.AUTH.userPoolId, ClientId: g.AUTH.clientId });
      assert.equal(g.userPool.storage, w.localStorage, "the library and the game share one storage");
      answerWith((url) => { api.push(url); throw new Error("no API call expected"); });
      const progress = JSON.stringify(g.progress), stored = saved(), guest = w.localStorage.getItem("mg_progress");
      const r = await g.createGarden(card());
      assert.deepEqual({ ...r }, { ok: false, stop: true, msg: want }, what);
      assert.deepEqual(real.calls, ["AWSCognitoIdentityProviderService.SignUp"], `${what}: Cognito saw the sign-up and nothing else — no sign-in`);
      const sent = real.bodies[0];
      assert.deepEqual([sent.Username, sent.Password, sent.UserAttributes, sent.ValidationData ?? null],
        ["brave-otter-42", "acorn-map-tulip-wren", [], null], `${what}: the card's name and words, and nothing else (TUN-93)`);
      assert.deepEqual(api, [], `${what}: no upload`);
      assert.equal(JSON.stringify(g.progress), progress, `${what}: the guest's garden is untouched`);
      assert.equal(w.localStorage.getItem("mg_progress"), guest, `${what}: the guest's saved progress is still there, unchanged`);
      assert.equal(saved(), stored, `${what}: nothing in storage changed`);
      assert.equal(g.cloudSync, "off", `${what}: still a guest`);
    }
  } finally {
    g.userPool = pool;
    if (hadLib) w.AmazonCognitoIdentity = lib; else delete w.AmazonCognitoIdentity;
  }
});
