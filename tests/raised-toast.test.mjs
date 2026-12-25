// TUN-138: a raised toast (toast(msg, true), the sign-in refusal) stays readable for its whole 2.6 s when an
// ordinary toast arrives meanwhile; the ordinary one waits and is shown afterwards, on its usual layer. With no
// raised toast showing, ordinary toasts behave exactly as before.
//
// The game harness hands toast a swallowing stub and real timers, so these tests run js/helpers.js on its own,
// in a small sandbox: a recording toast element and a fake clock. helpers.js needs nothing else at load.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadGame, cachedIdToken, FakeIdToken } from "./harness.mjs";

const SRC = readFileSync(new URL("../js/helpers.js", import.meta.url), "utf8");

const makeEl = () => {
  const cls = new Set();
  return {
    className: "", textContent: "", style: {},
    classList: {
      add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c),
      toggle(c, force) { const on = force === undefined ? !cls.has(c) : !!force; on ? cls.add(c) : cls.delete(c); return on; },
    },
  };
};
/** What the player sees: the text while shown (↑ when raised), or null when the toast has faded. */
const shownIn = el => el.classList.contains("show") ? (el.classList.contains("above") ? "↑" : "") + el.textContent : null;

function loadHelpers() {
  let now = 0, nextId = 1;
  const timers = new Map();   // id -> { at, fn }
  const clock = {
    get now() { return now; },
    pending: () => timers.size,
    /** Run every timer due by now+ms, in time order, the way a browser would. */
    advance(ms) {
      const end = now + ms;
      for (;;) {
        let due = null;
        for (const [id, t] of timers) if (t.at <= end && (!due || t.at < due[1].at)) due = [id, t];
        if (!due) break;
        timers.delete(due[0]); now = due[1].at; due[1].fn();
      }
      now = end;
    },
  };
  const toasts = [];
  const doc = {
    getElementById: () => ({}),
    createElement: () => { const el = makeEl(); toasts.push(el); return el; },
    body: { appendChild() {} },
  };
  const fakeTimers = {
    setTimeout: (fn, ms) => { const id = nextId++; timers.set(id, { at: now + (ms || 0), fn }); return id; },
    clearTimeout: id => { timers.delete(id); },
  };
  const ctx = vm.createContext({ document: doc, Math, String, Object, Array, ...fakeTimers });
  vm.runInContext(SRC + "\n;globalThis.__toast = toast;", ctx, { filename: "js/helpers.js" });
  const el = toasts.find(e => e.className === "toast");
  assert.ok(el, "helpers.js made its toast element");
  const seen = () => shownIn(el);
  return { toast: ctx.__toast, el, clock, seen, fakeTimers };
}

// A song too big for a #s= link (as tests/cloud-resting.test.mjs builds one).
const BIG = () => ({ v: 3, meta: { title: "Hi", created: 1, updated: 1 }, palette: "pentatonic",
  time: { cols: 16, tempo: 108, groove: 0 },
  tracks: [{ kind: "melody", voice: "musicbox", notes: Array.from({ length: 900 }, (_, i) => ({ p: 48 + (i % 24), c: i % 16, len: 1 })) },
    { kind: "drums", hits: [] }] });

const REFUSAL = "☁️ Still signing in. Try again in a moment.";

test("TUN-138: an ordinary toast fired during a raised one waits, then shows on its usual layer for its own 2.6 s", () => {
  const { toast, clock, seen } = loadHelpers();
  toast(REFUSAL, true);
  assert.equal(seen(), "↑" + REFUSAL, "the refusal shows, raised");
  clock.advance(0);                                   // the same moment: two Load answers landing together
  toast("Couldn't load that song.");
  assert.equal(seen(), "↑" + REFUSAL, "the second message doesn't replace the refusal");
  clock.advance(2599);
  assert.equal(seen(), "↑" + REFUSAL, "the refusal stays, raised, for its whole 2.6 s");
  clock.advance(1);
  assert.equal(seen(), "Couldn't load that song.", "at 2.6 s the held message shows, not raised");
  clock.advance(2599);
  assert.equal(seen(), "Couldn't load that song.", "for its own full 2.6 s");
  clock.advance(1);
  assert.equal(seen(), null, "then the toast fades");
  assert.equal(clock.pending(), 0, "and no timer is left behind");
});

test("TUN-138: a held message arriving late in the raised toast's time still gets its own 2.6 s", () => {
  const { toast, clock, seen } = loadHelpers();
  toast(REFUSAL, true);
  clock.advance(2500);
  toast("✓ Saved");
  assert.equal(seen(), "↑" + REFUSAL);
  clock.advance(100);
  assert.equal(seen(), "✓ Saved", "shown when the refusal's time is up, not at its own arrival + 2.6 s");
  clock.advance(2599);
  assert.equal(seen(), "✓ Saved");
  clock.advance(1);
  assert.equal(seen(), null);
});

test("TUN-138: of several ordinary toasts held behind a raised one, only the latest shows, as one replaces another today", () => {
  const { toast, clock, seen } = loadHelpers();
  toast(REFUSAL, true);
  toast("first"); toast("second"); toast("third");
  assert.equal(seen(), "↑" + REFUSAL);
  clock.advance(2600);
  assert.equal(seen(), "third", "the latest held message");
  clock.advance(2600);
  assert.equal(seen(), null, "and nothing after it: the earlier ones were replaced, not queued");
});

// GPT's PR review, round 2 (Medium): a later raised toast doesn't drop a held message — it is still relevant (a
// Load's error, between two refusals). Round 1's dropping would have lost it; a line that can go stale says so
// itself, with toast's third argument (below).
test("TUN-138 review: a refusal over a refusal restarts its time and keeps the error held between them", () => {
  const { toast, clock, seen } = loadHelpers();
  const ERR = "Couldn't load that song.";
  toast(REFUSAL, true);                               // 0 ms: the first cloud Load lands during the sign-in
  clock.advance(200);
  toast(ERR);                                         // 200 ms: the second Load's song is missing
  clock.advance(1000);
  toast(REFUSAL, true);                               // 1,200 ms: the third Load lands, refused again
  clock.advance(2599);
  assert.equal(seen(), "↑" + REFUSAL, "raised at 3,799 ms: the second refusal has its own whole 2.6 s");
  clock.advance(1);
  assert.equal(seen(), ERR, "at 3,800 ms the Load error shows, not raised");
  clock.advance(2599);
  assert.equal(seen(), ERR);
  clock.advance(1);
  assert.equal(seen(), null, "and clears at 6,400 ms");
  assert.equal(clock.pending(), 0);
});

test("TUN-138 review: a held line whose stillTrue says no, or throws, is dropped; one it confirms is shown", () => {
  for (const [what, check, shown] of [["false", () => false, null], ["throws", () => { throw new Error("x"); }, null],
                                      ["true", () => true, "line"], ["truthy", () => 1, "line"]]) {
    const { toast, clock, seen } = loadHelpers();
    const asked = [];
    toast(REFUSAL, true);
    toast("line", false, () => { asked.push(clock.now); return check(); });
    assert.deepEqual(asked, [], `${what}: not asked when it arrives`);
    clock.advance(2600);
    assert.deepEqual(asked, [2600], `${what}: asked once, when it would show`);
    assert.equal(seen(), shown, what);
  }
  const { toast, seen } = loadHelpers();
  let asked = 0;
  toast("no raised one", false, () => { asked++; return false; });
  assert.equal(seen(), "no raised one", "with no raised toast showing, stillTrue is never asked: shown at once, as before");
  assert.equal(asked, 0);
});

// GPT's rounds 1 and 2, through the game's real shareSong and copyLink: a big song, signed in, the retry pressed
// 200 ms after the first failure while it still shows. The real toast and a fake clock replace the harness's
// swallowing toast; cloudSongCreate answers as each case says.
const flush = () => new Promise(r => setImmediate(r));
function shareGame(answers) {
  const g = loadGame({ fresh: true });
  const h = loadHelpers();
  g.toast = h.toast;
  g.userPool = { getCurrentUser: () => ({ getUsername: () => "ann" }) };
  const asked = [], prompts = [];
  g.cloudSongCreate = async () => { asked.push(h.clock.now); return answers.shift(); };
  g.__window.prompt = (m, url) => { prompts.push(url); return null; };
  assert.ok(g.encodeSong(BIG()).length > g.SHARE_MAX, "too big for a link, so it goes to the cloud");
  return { g, ...h, asked, prompts };
}

test("TUN-138 review: a retried Share that fails again doesn't show 'Saving to the cloud…' after its failure", async () => {
  const { g, clock, seen, asked } = shareGame(["full", "full"]);
  const FULL = g.SHARE_REFUSED.full;
  await g.shareSong(BIG());
  assert.equal(seen(), "↑" + FULL, "the first Share's failure, raised");
  clock.advance(200);
  await g.shareSong(BIG());
  assert.deepEqual(asked, [0, 200], "two requests, both answered");
  assert.equal(seen(), "↑" + FULL, "the retry's failure, raised");
  clock.advance(2599);
  assert.equal(seen(), "↑" + FULL, "for its whole 2.6 s from the retry's answer");
  clock.advance(1);
  assert.equal(seen(), null, "then nothing: the retry's 'Saving to the cloud…' isn't shown after both requests ended");
  clock.advance(5200);
  assert.equal(seen(), null);
});

for (const [what, clipboard] of [["no clipboard", undefined],
                                 ["a refused clipboard write", { writeText: () => Promise.reject(new Error("denied")) }]]) {
  test(`TUN-138 review: a retried Share that succeeds, with ${what}, doesn't show 'Saving…' after the upload`, async () => {
    const { g, clock, seen, prompts } = shareGame(["full", { id: "s9" }]);
    g.__window.navigator = { ...g.__window.navigator, clipboard };
    const FULL = g.SHARE_REFUSED.full;
    await g.shareSong(BIG());
    clock.advance(200);
    const s = BIG(); await g.shareSong(s); await flush();
    assert.deepEqual(prompts, [g.cloudLink("s9")], "the link is offered through prompt()");
    assert.equal(s.meta.cloudId, "s9");
    clock.advance(2399);
    assert.equal(seen(), "↑" + FULL, "the first failure still raised at 2,599 ms");
    clock.advance(1);
    assert.equal(seen(), null, "at 2,600 ms nothing: the upload had settled, so 'Saving…' is stale");
  });
}

test("TUN-138 review: a retried Share whose clipboard write is still pending at 2.6 s shows nothing, then 'Link copied'", async () => {
  const { g, clock, seen } = shareGame(["full", { id: "s9" }]);
  let copied; const written = [];
  g.__window.navigator = { ...g.__window.navigator,
    clipboard: { writeText: url => { written.push(url); return new Promise(r => { copied = r; }); } } };
  await g.shareSong(BIG());
  clock.advance(200);
  await g.shareSong(BIG()); await flush();
  assert.deepEqual(written, [g.cloudLink("s9")]);
  clock.advance(2400);
  assert.equal(seen(), null, "the upload settled before 2,600 ms, so its 'Saving…' isn't shown");
  copied(); await flush();
  assert.equal(seen(), "🔗 Link copied — paste it to a friend!", "the clipboard's own word, when it comes, not raised");
});

// GPT's round 2 (Low): the guest's "sign in to share" line, held behind the refusal while a sign-in is out, isn't
// shown once that sign-in has finished; still a guest, it is.
const SIGN_IN_LINE = "🌱 This song's too big for a link — sign in (🏡 Home) to share it from the cloud.";
for (const [what, signsIn, shown] of [["the sign-in finishes meanwhile", true, null], ["still a guest", false, SIGN_IN_LINE]]) {
  test(`TUN-138 review: a guest's held 'sign in to share' line, ${what}`, async () => {
    const { g, clock, seen } = shareGame([]);
    let user = null;
    g.userPool = { getCurrentUser: () => user };
    g.toast(REFUSAL, true);                             // 0 ms: a Load refused while the sign-in is out
    clock.advance(200);
    await g.shareSong(BIG());                           // 200 ms: no user yet
    assert.equal(seen(), "↑" + REFUSAL);
    clock.advance(800);
    if (signsIn) user = { getUsername: () => "ann" };   // 1,000 ms: the sign-in completes, with no toast of its own
    clock.advance(1599);
    assert.equal(seen(), "↑" + REFUSAL, "the refusal raised at 2,599 ms");
    clock.advance(1);
    assert.equal(seen(), shown, signsIn ? "nothing at 2,600 ms: the player is signed in now" : "the line, not raised");
  });
}

test("TUN-138: a raised toast still replaces an ordinary one at once, as before", () => {
  const { toast, clock, seen } = loadHelpers();
  toast("ordinary");
  clock.advance(500);
  toast(REFUSAL, true);
  assert.equal(seen(), "↑" + REFUSAL);
  clock.advance(2600);
  assert.equal(seen(), null, "the replaced ordinary toast doesn't come back");
});

test("TUN-138: raised means toast(msg, true) only; other truthy values are ordinary and never held behind nothing", () => {
  const { toast, clock, seen } = loadHelpers();
  toast("one", 1);
  assert.equal(seen(), "one", "1 doesn't raise it");
  toast("two", "yes");
  assert.equal(seen(), "two", "nor does a string — and an ordinary toast replaces an ordinary one at once");
  clock.advance(2600);
  assert.equal(seen(), null);
  toast(REFUSAL, true);
  toast("three", 1);
  assert.equal(seen(), "↑" + REFUSAL, "a truthy non-true `above` is held like any ordinary toast");
  clock.advance(2600);
  assert.equal(seen(), "three");
});

test("TUN-138: ordinary toasts with no raised one showing behave exactly as before", () => {
  const { toast, el, clock, seen } = loadHelpers();
  toast("a");
  assert.equal(seen(), "a");
  clock.advance(2000);
  toast("b");                                          // replaces at once, and restarts the 2.6 s
  assert.equal(seen(), "b");
  clock.advance(2599);
  assert.equal(seen(), "b");
  clock.advance(1);
  assert.equal(seen(), null);
  assert.equal(el.textContent, "b", "the text stays on the faded element, as before");
  // After a raised toast has ended (its `above` class still set while fading), an ordinary toast shows at once.
  toast(REFUSAL, true);
  clock.advance(2600);
  assert.equal(seen(), null, "the refusal fades with nothing held");
  toast("c");
  assert.equal(seen(), "c", "an ordinary toast after the raised one ends shows at once, not raised");
  clock.advance(2600);
  assert.equal(seen(), null);
  assert.equal(clock.pending(), 0);
});

// GPT's PR review, round 3 (Low): a toast that a held line's check makes stands — it isn't erased by the end of
// the old one, nor overwritten by the held line — and the held line is dropped.
for (const [what, check, want] of [
  ["a raised toast, then false", t => { t("new refusal", true); return false; }, "↑new refusal"],
  ["a raised toast, then a throw", t => { t("new refusal", true); throw new Error("x"); }, "↑new refusal"],
  ["an ordinary toast, then true", t => { t("newer"); return true; }, "newer"],
]) {
  test(`TUN-138 review: a held line's check that makes a toast itself (${what}) leaves that toast standing`, () => {
    const { toast, clock, seen } = loadHelpers();
    toast(REFUSAL, true);
    toast("held", false, () => check(toast));
    clock.advance(2600);
    assert.equal(seen(), want, "at 2,600 ms the check's own toast shows, as asked; the held line doesn't");
    clock.advance(2599);
    assert.equal(seen(), want, "for its own whole 2.6 s");
    clock.advance(1);
    assert.equal(seen(), null, "and clears at 5,200 ms");
    assert.equal(clock.pending(), 0);
    toast("after");
    assert.equal(seen(), "after", "nothing raised is left behind: the next ordinary toast shows at once");
  });
}

test("TUN-138 review: a held line replaced by a later one — only the later one's check counts", () => {
  {
    const { toast, clock, seen } = loadHelpers();
    let askedA = 0;
    toast(REFUSAL, true);
    toast("A", false, () => { askedA++; return true; });
    toast("B");
    clock.advance(2600);
    assert.equal(askedA, 0, "A's check is never asked: A was replaced");
    assert.equal(seen(), "B", "B shows, not raised");
  }
  {
    const { toast, clock, seen } = loadHelpers();
    let askedB = 0;
    toast(REFUSAL, true);
    toast("A");
    toast("B", false, () => { askedB++; return false; });
    clock.advance(2600);
    assert.equal(askedB, 1, "B's check is asked once");
    assert.equal(seen(), null, "neither line shows: B was stale, and A had been replaced");
  }
});

test("TUN-138 review: a retried Share whose upload is still out at 2.6 s shows 'Saving…' then, and its failure after", async () => {
  const { g, clock, seen } = shareGame([]);
  const FULL = g.SHARE_REFUSED.full;
  let answer;
  g.cloudSongCreate = () => new Promise(r => { answer = r; });
  const first = g.shareSong(BIG()); answer("full"); await first;
  assert.equal(seen(), "↑" + FULL);
  clock.advance(200);
  const retry = g.shareSong(BIG());                    // its upload stays out
  clock.advance(2399);
  assert.equal(seen(), "↑" + FULL, "the first failure raised at 2,599 ms");
  clock.advance(1);
  assert.equal(seen(), "☁️ Saving to the cloud…", "at 2,600 ms the upload is still out, so 'Saving…' is true: shown, not raised");
  answer("full"); await retry;
  assert.equal(seen(), "↑" + FULL, "the retry's failure replaces it at once, raised");
});

// GPT's rounds 3 and 4: a cloud row's failed Load or Delete says "The cloud is resting just now — try again later"
// at once, as before. Held behind a raised toast, that claim about the cloud *now* can be stale when it shows, and the
// shared cloudResting flag can't tell (round 4: a background progress save changes it, whatever happened to the
// song). So a held one becomes the plain fact that this action failed, and nothing at all once the same action on
// the same song has since succeeded (the owner's D7, option B). Driven through the real row buttons, the real
// cloudSongDelete / cloudSongGet / cloudPush, and a fetch whose answers each test sets.
const RESTING = "☁️ The cloud is resting just now — try again later.";
const NOT_DELETED = "☁️ Couldn't confirm that song was deleted from the cloud.", NOT_LOADED = "☁️ That song didn't load from the cloud.";
const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
function cloudGame() {
  const answers = { "DELETE songs": [], "GET songs": [], "PUT progress": [] }, sent = [];
  const g = loadGame({ fresh: true, elements: { moverlay: { style: { display: "flex" } } }, setup: w => {
    w.fetch = async (url, opts = {}) => {
      const key = `${opts.method || "GET"} ${/\/progress$/.test(String(url)) ? "progress" : "songs"}`;
      sent.push(key);
      const next = answers[key] && answers[key].shift();
      if (!next) throw new Error("no answer set for " + key);
      return next();
    }; } });
  const h = loadHelpers();
  g.toast = h.toast;
  g.freshId = async () => ({ token: "test-token", sub: "sub-test" });
  g.__window.AmazonCognitoIdentity = { CognitoIdToken: FakeIdToken };
  g.userPool = { getCurrentUser: () => ({ getUsername: () => "test", signOut() {},
    storage: cachedIdToken({ "cognito:username": "test", sub: "sub-test" }) }) };
  g._syncUser = "test"; g._syncSub = "sub-test"; g.cloudSync = "ready";   // cloudPush may send, as after a sign-in
  let listed = [{ id: "c1", title: "Cloud tune" }];
  const setList = list => { listed = list; };
  g.cloudSongList = async () => listed;
  const rows = []; g.mkBtn = (label, fn) => { rows.push({ label, fn }); return {}; };
  const row = label => rows.filter(r => r.label === label).at(-1);
  const answer = (key, status, body = {}) => answers[key].push(() => reply(status, body));
  /** Queue an answer that arrives only when the returned function is called with (status, body). */
  const later = key => { let settle; const p = new Promise(r => { settle = r; }); answers[key].push(() => p);
    return (status, body = {}) => settle(reply(status, body)); };
  return { g, ...h, rows, row, answer, later, sent, setList, empty: () => { listed = []; } };
}

test("TUN-138 review: a failed 🗑 with no raised toast showing says the cloud is resting at once, as before", async () => {
  for (const [label, key] of [["🗑", "DELETE songs"], ["▶ Load", "GET songs"]]) {
    const { g, seen, row, answer } = cloudGame();
    await g.openMelodies();
    answer(key, 503, { message: "Service Unavailable" });
    await row(label).fn();
    assert.equal(seen(), RESTING, `${label}: the same line, at once, not raised`);
  }
});

test("TUN-138 review (GPT round 4): a Delete retried successfully, then a failed progress save — no 'try again' for a song that's gone", async () => {
  const { g, clock, seen, row, answer, sent, empty } = cloudGame();
  await g.openMelodies();
  const FULL = g.SHARE_REFUSED.full;
  g.toast(FULL, true);                                   // 0 ms: a Share refused with 409, raised
  clock.advance(200);
  answer("DELETE songs", 503, { message: "Service Unavailable" });
  await row("🗑").fn();                                  // 200 ms: the Delete fails: held
  assert.equal(g.cloudResting, true);
  clock.advance(800);
  answer("DELETE songs", 204); empty();
  await row("🗑").fn();                                  // 1,000 ms: the retry deletes it; the list is empty
  clock.advance(200);
  answer("PUT progress", 503, { message: "Service Unavailable" });
  assert.equal(await g.cloudPush(), false);              // 1,200 ms: a progress save fails
  assert.equal(g.cloudResting, true, "the shared flag says resting again — it can't tell the song's story");
  assert.deepEqual(sent, ["DELETE songs", "DELETE songs", "PUT progress"]);
  clock.advance(1399);
  assert.equal(seen(), "↑" + FULL, "the Share failure raised at 2,599 ms");
  clock.advance(1);
  assert.equal(seen(), null, "at 2,600 ms nothing: that Delete has since succeeded");
});

for (const [label, key, fact] of [["🗑", "DELETE songs", NOT_DELETED], ["▶ Load", "GET songs", NOT_LOADED]]) {
  for (const [what, save] of [["a progress save succeeds meanwhile", 200], ["a progress save fails meanwhile", 503], ["no other call", null]]) {
    test(`TUN-138 review (GPT round 4): a failed ${label} never retried, ${what} — the plain fact that it failed`, async () => {
      const { g, clock, seen, row, answer } = cloudGame();
      await g.openMelodies();
      const FULL = g.SHARE_REFUSED.full;
      g.toast(FULL, true);                               // 0 ms
      clock.advance(200);
      answer(key, 503, { message: "Service Unavailable" });
      await row(label).fn();                             // 200 ms: fails, held
      clock.advance(1000);
      if (save !== null) { answer("PUT progress", save); await g.cloudPush(); }   // 1,200 ms
      clock.advance(1399);
      assert.equal(seen(), "↑" + FULL, "the Share failure raised at 2,599 ms");
      clock.advance(1);
      assert.equal(seen(), fact, "at 2,600 ms: that it failed, not raised, and no claim about the cloud now");
      clock.advance(2599);
      assert.equal(seen(), fact);
      clock.advance(1);
      assert.equal(seen(), null, "cleared at 5,200 ms");
    });
  }
}

test("TUN-138 review: a ▶ Load retried successfully retires its own held failure, but not a Delete's", async () => {
  {
    const { g, clock, seen, row, answer } = cloudGame();
    await g.openMelodies();
    g.toast(REFUSAL, true);
    clock.advance(200);
    answer("GET songs", 503, {}); await row("▶ Load").fn();                       // fails, held
    clock.advance(800);
    const loaded = []; g.loadSong = song => { loaded.push(song); };              // opening the Studio has toasts of its own
    answer("GET songs", 200, { id: "c1", song: g.famousToSong("mary") }); await row("▶ Load").fn();   // loads
    assert.equal(loaded.length, 1, "the retry loaded the song");
    clock.advance(1600);
    assert.equal(seen(), null, "the Load has since succeeded: its old failure isn't shown");
  }
  {
    const { g, clock, seen, row, answer } = cloudGame();
    await g.openMelodies();
    g.toast(REFUSAL, true);
    clock.advance(200);
    answer("DELETE songs", 503, {}); await row("🗑").fn();                         // the Delete fails, held
    clock.advance(800);
    g.cloudRowWon("load:c1");                                                     // a Load of the same song succeeds
    clock.advance(1600);
    assert.equal(seen(), NOT_DELETED, "the Delete still failed: a Load's success doesn't retire it");
  }
});

// GPT's round 5 (two Mediums, fixed by the owner's B2): the success count is taken when the click starts, so a
// retry that wins while the first attempt is still out retires that attempt's failure too; and a Delete whose
// answer never arrived may have worked, so its line says only that it couldn't be confirmed.
for (const [label, key] of [["🗑", "DELETE songs"], ["▶ Load", "GET songs"]]) {
  test(`TUN-138 review (GPT round 5): an older ${label} that fails after a retry has succeeded says nothing`, async () => {
    const { g, clock, seen, row, answer, later, empty } = cloudGame();
    const loaded = []; g.loadSong = song => { loaded.push(song); };
    await g.openMelodies();
    const FULL = g.SHARE_REFUSED.full;
    g.toast(FULL, true);                                 // 0 ms
    clock.advance(200);
    const firstAnswers = later(key);
    const first = row(label).fn();                       // 200 ms: the first click, its answer still out
    clock.advance(800);
    if (key === "DELETE songs") { answer(key, 204); empty(); } else answer(key, 200, { id: "c1", song: g.famousToSong("mary") });
    await row(label).fn();                               // 1,000 ms: the retry succeeds
    if (key === "DELETE songs") assert.equal(g.cloudRowWins.get("delete:c1"), 1, "the retry deleted it");
    else assert.equal(loaded.length, 1, "the retry opened the song");
    clock.advance(200);
    firstAnswers(503, { message: "Service Unavailable" }); await first;   // 1,200 ms: the first attempt fails
    clock.advance(1399);
    assert.equal(seen(), "↑" + FULL, "the Share failure raised at 2,599 ms");
    clock.advance(1);
    assert.equal(seen(), null, "at 2,600 ms nothing: a retry started after it has succeeded");
  });
}

test("TUN-138 review (GPT round 5): a Delete whose answer is lost says it couldn't be confirmed, not that it failed", async () => {
  const { g, clock, seen, row, answer } = cloudGame();
  await g.openMelodies();
  const store = new Set(["c1"]);
  g.toast(REFUSAL, true);
  clock.advance(200);
  g.__window.fetch = async () => { store.delete("c1"); throw new TypeError("Failed to fetch"); };   // deleted, then the line drops
  await row("🗑").fn();
  assert.equal(store.has("c1"), false, "the backing store no longer has it");
  clock.advance(2400);
  assert.equal(seen(), NOT_DELETED, "at 2,600 ms: it couldn't be confirmed, not raised");
  assert.match(NOT_DELETED, /Couldn't confirm/);
  void answer;
});

test("TUN-138 review (GPT round 5): deleting another song doesn't retire a held failure for this one", async () => {
  const { g, clock, seen, answer, rows, setList } = cloudGame();
  setList([{ id: "a", title: "A" }, { id: "b", title: "B" }]);
  await g.openMelodies();
  const [delA, delB] = rows.filter(r => r.label === "🗑");
  g.toast(REFUSAL, true);
  clock.advance(200);
  answer("DELETE songs", 503, {}); await delA.fn();         // A fails: held
  clock.advance(300);
  setList([{ id: "a", title: "A" }]);
  answer("DELETE songs", 204); await delB.fn();             // B is deleted
  assert.equal(g.cloudRowWins.get("delete:b"), 1);
  clock.advance(2100);
  assert.equal(seen(), NOT_DELETED, "A's failure still shows, not raised: B's success says nothing about A");
});

test("TUN-138 review (GPT round 5): a second success on the same song retires a failure held after the first", async () => {
  const { g, clock, seen, row, answer } = cloudGame();
  const loaded = []; g.loadSong = song => { loaded.push(song); };
  await g.openMelodies();
  answer("GET songs", 200, { id: "c1", song: g.famousToSong("mary") }); await row("▶ Load").fn();   // a first success
  await g.openMelodies();                                   // the list again
  g.toast(REFUSAL, true);
  clock.advance(200);
  answer("GET songs", 503, {}); await row("▶ Load").fn();   // fails: held
  clock.advance(800);
  answer("GET songs", 200, { id: "c1", song: g.famousToSong("mary") }); await row("▶ Load").fn();   // a second success
  assert.equal(loaded.length, 2);
  clock.advance(1600);
  assert.equal(seen(), null, "the failure held between the two successes is retired");
});

test("TUN-138 review: a held line's check that returns a string shows that string in its place, not raised", () => {
  const { toast, clock, seen } = loadHelpers();
  toast(REFUSAL, true);
  toast("claim", false, () => "fact");
  clock.advance(2600);
  assert.equal(seen(), "fact");
  const h2 = loadHelpers();
  h2.toast("claim", false, () => "fact");
  assert.equal(h2.seen(), "claim", "with no raised toast showing, the line itself, at once — the check isn't asked");
});

// GPT's round 4 (Low, test only): "Couldn't load that song." is about the request, not the cloud's state, so it
// carries no check — pinned through the real ▶ Load and the real cloudSongGet meeting the API's own 404. A check
// added here (as on the "resting" lines) would drop it: the 404 tells cloudCall the cloud is awake.
test("TUN-138 review: a cloud ▶ Load the API says is gone, held behind a raised toast, still says so", async () => {
  const g = loadGame({ fresh: true, elements: { moverlay: { style: { display: "flex" } } }, setup: w => {
    w.fetch = async url => ({ ok: false, status: 404, json: async () => ({ error: "not found" }), url: String(url) }); } });
  const { toast, clock, seen } = loadHelpers();
  g.toast = toast;
  g.userPool = { getCurrentUser: () => ({ getUsername: () => "ann", signOut() {},
    getSession: cb => cb(null, { isValid: () => true, getIdToken: () => ({ payload: { "cognito:username": "ann" }, getJwtToken: () => "t" }) }) }) };
  g.cloudSongList = async () => [{ id: "c1", title: "Cloud tune" }];
  const rows = []; g.mkBtn = (label, fn) => { rows.push({ label, fn }); return {}; };
  await g.openMelodies();
  const FULL = g.SHARE_REFUSED.full;
  g.toast(FULL, true);                                  // 0 ms: a Share's failure, raised
  clock.advance(200);
  await rows.filter(r => r.label === "▶ Load").at(-1).fn();   // 200 ms: the API answers 404 {"error":"not found"}
  assert.equal(g.cloudResting, false, "the API answered: the cloud is awake");
  assert.equal(seen(), "↑" + FULL);
  clock.advance(2399);
  assert.equal(seen(), "↑" + FULL, "the Share failure raised at 2,599 ms");
  clock.advance(1);
  assert.equal(seen(), "⚠️ Couldn't load that song.", "at 2,600 ms the Load's line, not raised");
  clock.advance(2599);
  assert.equal(seen(), "⚠️ Couldn't load that song.");
  clock.advance(1);
  assert.equal(seen(), null, "cleared at 5,200 ms");
});

// GPT's round 6 (Low, test only): the count of successes is taken at the click, so a success BEFORE it must not
// retire a fresh failure. A mutant that always captured zero passed every other test here.
test("TUN-156: a song that loaded before says so when a fresh Load of it fails behind a raised toast", async () => {
  const { g, clock, seen, row, answer } = cloudGame();
  g.loadSong = () => {};
  await g.openMelodies();
  answer("GET songs", 200, { id: "c1", song: g.famousToSong("mary") }); await row("▶ Load").fn();   // the earlier success
  await g.openMelodies();                                   // the list again
  g.toast(REFUSAL, true);
  clock.advance(200);
  answer("GET songs", 503, {}); await row("▶ Load").fn();   // a fresh Load fails; no retry
  clock.advance(2399);
  assert.equal(seen(), "↑" + REFUSAL);
  clock.advance(1);
  assert.equal(seen(), NOT_LOADED, "at 2,600 ms the fresh failure shows, not raised");
});

test("TUN-156: a held line's check that returns an empty string drops the line: only a non-empty string replaces it", () => {
  const { toast, clock, seen } = loadHelpers();
  toast(REFUSAL, true);
  toast("claim", false, () => "");
  clock.advance(2600);
  assert.equal(seen(), null, "no blank toast, and not the claim");
  assert.equal(clock.pending(), 0);
});

// ---- TUN-156: a lesson cue, or a shared song's line, held behind a raised toast is about where the player was ----
// The whole game, its own toast included, on one fake clock. The harness's stub elements drop what is written to them, so
// the one the game makes its toast is wrapped to record it.
function clockedGame({ elements = null, setup = null } = {}) {
  const { clock, fakeTimers: t } = loadHelpers();
  let toastRec = null;
  const watch = el => { let rec = null; return new Proxy(el, {
    set(_, k, v) { if (k === "className" && v === "toast") rec = toastRec = makeEl(); if (rec) rec[k] = v; return true; },
    get: (el, k) => rec && k in rec ? rec[k] : el[k] }); };
  const g = loadGame({ fresh: true, elements, setup: w => {
    const doc = w.document;
    w.document = new Proxy(doc, { get: (d, k) => k === "createElement" ? tag => watch(d.createElement(tag)) : d[k] });
    Object.assign(w, t, { requestAnimationFrame: fn => t.setTimeout(fn, 16), cancelAnimationFrame: t.clearTimeout });
    if (setup) setup(w);
  } });
  return { g, clock, seen: () => shownIn(toastRec) };
}
function lessonGame() {
  const nextBtn = { style: {}, textContent: "" };
  const b = clockedGame({ elements: { nextBtn } });
  return { ...b, nextBtn, level: name => b.g.PACKAGES.intro.levels.findIndex(L => L.name === name) };
}
const NICE = "🎉 Nice — next one!";
const STUDIO_UNLOCKED = /^🔓 Unlocked: .*Fuse.*Drums/;   // what entering the Studio says: true there, and it replaces the held line
/** Put the player on Finish the Path's first step and finish it: the missing note, then ▶. */
function finishAStep({ g }) {
  g.setCell(9, 12, true); g.ev.played = true; g.checkLevel();
  assert.equal(g.stepDone, true, "the step's goals are met");
}
/** Raised at 0 ms, the cue at 200 ms, `move` at 1,000 ms. Returns what shows at 2,600 ms, asserting the raised one until then. */
function heldCue(b, cue, move) {
  b.g.toast(REFUSAL, true);
  b.clock.advance(200);
  cue();
  b.clock.advance(800);
  if (move) move();
  b.clock.advance(1599);
  assert.equal(b.seen(), "↑" + REFUSAL, "the raised toast at 2,599 ms");
  b.clock.advance(1);
  return b.seen();
}
const atFinishThePath = () => { const b = lessonGame(); b.g.openPkg("intro", b.level("Finish the Path")); return b; };

test("TUN-156: 'Nice — next one!' held behind a raised toast still shows to a player who stays on the step", () => {
  const b = atFinishThePath();
  assert.equal(heldCue(b, () => finishAStep(b)), NICE, "at 2,600 ms, on the ordinary layer");
  b.clock.advance(2599);
  assert.equal(b.seen(), NICE, "for its own 2.6 s");
  b.clock.advance(1);
  assert.equal(b.seen(), null);
});

for (const [what, move, instead] of [
  ["pressed Next", b => { b.nextBtn.onclick(); assert.equal(b.g.lessonStepIdx, 1, "on the next step"); }],
  ["opened another level", b => b.g.openPkg("intro", 0)],
  ["opened the Studio", b => { b.g.openStudio(); assert.equal(b.g.isStudioScope(), true); }, STUDIO_UNLOCKED],
  // By way of a level that says nothing on entry: the Studio's own line would replace the cue and hide a check that forgot.
  ["left and come back to the same step", b => { b.g.openPkg("intro", 0); b.g.openPkg("intro", b.level("Finish the Path")); }],
  // The usual raised toast is "Still signing in": the sign-in may finish while it shows, and its pull redraws the level.
  ["had the step redrawn by a sign-in's pull", b => { b.g.progress.current = "intro"; b.g.pkgProg("intro").level = b.level("Finish the Path");
    b.g.applyProgress(); assert.equal(b.g.levelIdx, b.level("Finish the Path"), "the same level, drawn afresh"); }],
]) {
  test(`TUN-156: 'Nice — next one!' held behind a raised toast isn't shown once the player has ${what}`, () => {
    const b = atFinishThePath(), got = heldCue(b, () => finishAStep(b), () => move(b));
    if (instead) assert.match(got, instead); else assert.equal(got, null);
  });
}

test("TUN-156: 'Unlocked: …' held behind a raised toast shows on the level it is about, a step later too, and not over another", () => {
  const UNLOCKED = "🔓 Unlocked: 🔨 Fuse & 🎒 Toolbox — bind voices";
  for (const [move, shown] of [
    [null, UNLOCKED],
    [b => { b.nextBtn.onclick(); assert.equal(b.g.lessonStepIdx, 1); }, UNLOCKED],
    [b => b.g.openPkg("intro", 0), null],
  ]) {
    const b = lessonGame();
    assert.equal(heldCue(b, () => b.g.openPkg("intro", b.level("Bind Two Voices")), move && (() => move(b))), shown);
  }
});

test("TUN-156: with no raised toast showing, a lesson cue shows at once and stays through Next, as before", () => {
  const b = atFinishThePath();
  finishAStep(b);
  assert.equal(b.seen(), NICE);
  b.nextBtn.onclick();
  b.clock.advance(2599);
  assert.equal(b.seen(), NICE, "its own whole 2.6 s: the check is never asked");
  b.clock.advance(1);
  assert.equal(b.seen(), null);
});

// Neither line can be reached in the shipped levels: a level with goals has a power card, which is shown instead of
// "Level complete!", and no package's last level has goals, which "You did it" needs. So the first test takes the card
// away, and the second makes the level the last (it keeps its card, or "Level complete!" would replace the line).
for (const [line, last] of [["🎉 Level complete!", false], ["🌟 You did it — the whole garden is awake!", true]]) {
  for (const moves of [false, true]) {
    test(`TUN-156: '${line}' held behind a raised toast, the player ${moves ? "gone to another level: dropped" : "still there: shown"}`, () => {
      const b = lessonGame(), { g } = b;
      const L = g.PACKAGES.intro.levels[0], levels = g.PACKAGES.intro.levels;
      if (last) levels.splice(1); else delete L.power;
      g.openPkg("intro", 0);
      const cue = () => { g.stageComplete(); };
      assert.equal(heldCue(b, cue, moves ? () => g.openPkg("intro", 0) : null), moves ? null : line);
    });
  }
}

const LISTEN = "✨ Listen — the garden answers your tune in harmony…";
const atReveal = name => { const b = lessonGame(); b.g.openPkg("intro", b.level(name)); b.L = b.g.currentLevel(); return b; };

test("TUN-156: a reveal's 'Listen' held behind a raised toast shows while it plays, and not after Next level", () => {
  for (const moves of [false, true]) {
    const b = atReveal("Call the Band");
    b.g.levelDone = true;                               // the level is won: its button is Next level
    b.g.setCell(9, 0, true);
    const got = heldCue(b, () => { b.L.reveal(); assert.equal(b.g.playing, true, "the reveal plays"); }, moves ? () => {
      b.nextBtn.onclick(); assert.equal(b.g.currentLevel().name, "Finish the Path"); assert.equal(b.g.playing, false); } : null);
    assert.equal(got, moves ? null : LISTEN, moves ? "gone from the level" : "still there");
  }
});

test("TUN-156: a reveal's 'You made that!' held behind a raised toast shows to a player still there, and not after Next level", () => {
  for (const moves of [false, true]) {
    const b = atReveal("Call the Band");
    b.g.levelDone = true;
    b.g.setCell(9, 0, true);
    const got = heldCue(b, () => { b.L.reveal(); b.g.stop(); }, moves ? () => b.nextBtn.onclick() : null);
    assert.equal(got, moves ? null : "🤩 You made that!");
  }
});

// The reveal begins 350 ms after the power card closes. A sign-in's pull can redraw the level in between: the stage is the
// same, so the reveal still plays, but on an emptied field — its line belongs to the drawing whose card was closed.
test("TUN-156 (GPT round 1): a reveal whose level is redrawn before it begins leaves no line of its own waiting", () => {
  for (const redrawn of [false, true]) {
    const b = atReveal("Call the Band"), { g, clock } = b;
    g.progress.current = "intro"; g.pkgProg("intro").level = b.level("Call the Band");
    g.toast(REFUSAL, true);
    clock.advance(200);
    g.stageComplete(); g.closePow();
    clock.advance(200);
    if (redrawn) g.applyProgress();
    clock.advance(2199);
    assert.equal(b.seen(), "↑" + REFUSAL);
    clock.advance(1);
    assert.equal(b.seen(), redrawn ? "🔓 Unlocked: 🎸 Jam — call the band" : LISTEN, "redrawn: the level's own entry line, not the reveal's");
  }
});

// Arc III's closing line comes from a timer (about 1.6 s after a three-note Tower starts to rise), which nothing cancels
// when the player leaves. So it can arrive for the first time AFTER they left.
const BUILT = "🤩 You built that!";
function towerRises() {
  const b = atReveal("Raise a Chorus"), { g, clock } = b;
  g.toolbox.push({ midis: [60, 64, 67], offs: [0, 4, 7], rows: [9, 7, 5] });
  assert.ok(g.toolbox.some(g.isTowerTool), "a Tower in the bag");
  b.settled = [];                                       // when the closing timer fired
  const settle = g.settle; g.settle = () => { b.settled.push(clock.now); settle(); };
  return b;
}
const firedWhileRaised = b => assert.ok(b.settled.length && b.settled.at(-1) > 1000 && b.settled.at(-1) < 2600,
  "the timer fired after 1,000 ms, while the raised toast showed: " + b.settled);

for (const [what, move, shown] of [
  ["stayed", null, BUILT],
  ["left for a level", b => b.g.openPkg("intro", 0), null],
  ["left for the Studio, whose own line is waiting", b => b.g.openStudio(), STUDIO_UNLOCKED],
]) {
  test(`TUN-156: 'You built that!' fired behind a raised toast, when the player has ${what}`, () => {
    const b = towerRises(), got = heldCue(b, () => b.L.reveal(), move && (() => move(b)));
    firedWhileRaised(b);
    if (shown instanceof RegExp) assert.match(got, shown); else assert.equal(got, shown);
  });
}

test("TUN-156 (GPT round 1): a Tower's late closing line doesn't take the place of the next step's waiting cue", () => {
  const b = towerRises(), { g, clock } = b;
  g.toast(REFUSAL, true);
  clock.advance(200);
  b.L.reveal();
  clock.advance(800);
  g.openPkg("intro", b.level("Finish the Path"));
  clock.advance(400);
  finishAStep(b);                                       // 1,400 ms: this step's own cue waits
  clock.advance(1199);
  firedWhileRaised(b);
  assert.equal(b.seen(), "↑" + REFUSAL);
  clock.advance(1);
  assert.equal(b.seen(), NICE);
});

test("TUN-156: with no raised toast showing, a Tower's closing line shows at once even after the player has left, as before", () => {
  const b = towerRises(), { g, clock } = b;
  clock.advance(2600);                                  // the level's own entry line, if any, has gone
  b.L.reveal();
  clock.advance(800);
  g.openPkg("intro", 0);
  clock.advance(1200);
  assert.equal(b.seen(), BUILT);
});

/** Boot the real game on a #song= link whose answer waits for `answer(status, body)`. */
function linkGame() {
  let settle; const pending = new Promise(r => { settle = r; });
  const b = clockedGame({ setup: w => {
    w.location = { ...w.location, hash: "#song=fixture" };
    w.fetch = async () => pending;
  } });
  assert.equal(b.g.isStudioScope(), true, "the link opened the Studio");
  return { ...b, answer: (status, body = {}) => settle(reply(status, body)) };
}
const FRIEND = "🎵 A song from a friend!";
for (const [what, status, body, line] of [
  ["the song", 200, g => ({ id: "fixture", song: g.famousToSong("mary") }), FRIEND],
  ["a missing song", 404, () => ({ error: "not found" }), "⚠️ That song link didn't work — it may have been deleted."],
  ["a resting cloud", 503, () => ({}), null],
]) {
  for (const [where, move] of [
    ["still in the Studio", null],
    ["gone to a level", g => g.openPkg("intro", 0)],
    // Without the Studio's own "Unlocked: …", which would replace the held line and hide a check that forgot the visit.
    ["gone and back in the Studio", g => { g.currentLevel().unlock = []; g.openPkg("intro", 0); g.openStudio(); }],
  ]) {
    test(`TUN-156: a shared link's answer (${what}) held behind a raised toast, the player ${where}`, async () => {
      const b = linkGame(), { g, clock, seen } = b;
      g.toast(REFUSAL, true);
      clock.advance(200);
      b.answer(status, body(g));
      await flush(); await flush();
      if (status === 200) assert.ok(g.currentSong().tracks[0].notes.length > 0, "the song landed in the Studio");
      clock.advance(800);
      if (move) move(g);
      clock.advance(1599);
      assert.equal(seen(), "↑" + REFUSAL);
      clock.advance(1);
      assert.equal(seen(), move ? null : line || g.CLOUD_RESTING.songLink);
    });
  }
}
