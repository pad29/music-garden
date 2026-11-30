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
import { loadGame } from "./harness.mjs";

const SRC = readFileSync(new URL("../js/helpers.js", import.meta.url), "utf8");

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
  const doc = {
    getElementById: () => ({}),
    createElement: () => { const el = makeEl(); toasts.push(el); return el; },
    body: { appendChild() {} },
  };
  const ctx = vm.createContext({
    document: doc, Math, String, Object, Array,
    setTimeout: (fn, ms) => { const id = nextId++; timers.set(id, { at: now + (ms || 0), fn }); return id; },
    clearTimeout: id => { timers.delete(id); },
  });
  vm.runInContext(SRC + "\n;globalThis.__toast = toast;", ctx, { filename: "js/helpers.js" });
  const el = toasts.find(e => e.className === "toast");
  assert.ok(el, "helpers.js made its toast element");
  /** What the player sees: the text while shown (↑ when raised), or null when the toast has faded. */
  const seen = () => el.classList.contains("show") ? (el.classList.contains("above") ? "↑" : "") + el.textContent : null;
  return { toast: ctx.__toast, el, clock, seen };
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

// GPT's PR review, round 1 (Medium): a held message is only delayed, never kept past a later toast — a raised
// one arriving after it replaces it, as it would have replaced it on screen before. Otherwise a retried Share's
// "Saving to the cloud…" came back after its own failure had shown.
test("TUN-138: a raised toast over a raised one restarts its time and drops the message held before it", () => {
  const { toast, clock, seen } = loadHelpers();
  toast(REFUSAL, true);
  toast("held");
  clock.advance(1000);
  toast("raised again", true);
  assert.equal(seen(), "↑raised again", "a raised toast replaces a raised one, as before");
  clock.advance(2599);
  assert.equal(seen(), "↑raised again", "for its own full 2.6 s");
  clock.advance(1);
  assert.equal(seen(), null, "then the toast fades: the earlier held message was replaced, not shown late");
  assert.equal(clock.pending(), 0);
});

test("TUN-138: a message held after the second raised toast is still shown when that one ends", () => {
  const { toast, clock, seen } = loadHelpers();
  toast(REFUSAL, true);
  toast("dropped");
  clock.advance(1000);
  toast("raised again", true);
  toast("kept");
  clock.advance(2600);
  assert.equal(seen(), "kept", "the latest message, held after the latest raised one");
  clock.advance(2600);
  assert.equal(seen(), null);
});

// GPT's round-1 scenario, through the real Share: a big song, signed in, the cloud full both times, the retry
// pressed 200 ms after the first failure while it still shows. The real toast and a fake clock replace the
// harness's swallowing toast; the game's own shareSong makes the calls.
test("TUN-138 review: a retried Share that fails again doesn't show 'Saving to the cloud…' after its failure", async () => {
  const g = loadGame({ fresh: true });
  const { toast, clock, seen } = loadHelpers();
  g.toast = toast;
  g.userPool = { getCurrentUser: () => ({ getUsername: () => "ann" }) };
  const asked = [];
  g.cloudSongCreate = async () => { asked.push(clock.now); return "full"; };
  const FULL = g.SHARE_REFUSED.full;
  assert.ok(g.encodeSong(BIG()).length > g.SHARE_MAX, "too big for a link, so it goes to the cloud");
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
