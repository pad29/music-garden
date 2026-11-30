// TUN-139: the landing screen is modal, as the garden card is. While it is up, the page behind it is inert —
// ☰ (#sidetoggle) can't be reached by Tab, so no Jukebox opens above the landing and no ▶ Play / ▶ Load opens
// the Studio under it — and it is in front of every other overlay. ▶ Start playing and a sign-in give the page
// back; a failed sign-in keeps it inert.
//
// The harness's stub elements forget what is set on them, so the landing's own elements, the overlays and
// <body>'s children are small objects that keep it — the SAME objects in <body> and in the game's id lookups,
// in place before the scripts run, so the first-load gate's own showLanding is what these tests see (GPT, PR
// review round 1). What `inert` does in a browser — Tab skips it, focus and clicks are refused — and the native
// Tab walk are not reachable here: the browser check and the owner's keyboard steps cover them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadGame } from "./harness.mjs";

function el(tag = "div") {
  return { tagName: String(tag).toUpperCase(), style: {}, attrs: {}, dataset: {}, value: "", type: "", textContent: "",
    className: "", innerHTML: "", disabled: false, hidden: false,
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null; },
    removeAttribute(k) { delete this.attrs[k]; }, addEventListener() {}, appendChild(c) { return c; }, append() {},
    remove() {}, focus() {}, click() {}, querySelector() { return null; }, querySelectorAll() { return []; },
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } } };
}

// The finale save: the intro's last level (a goal-less finale) not yet counted done, and no companion — so boot's
// first render opens the congratulations card, and the gate then shows the landing (GPT, PR review round 1).
const FINALE_SAVE = { v: 1, name: "", current: "intro", packages: { intro: { level: 12, done: 12 } }, settings: {}, updatedAt: 0 };

/** The game booted with a <body> whose children keep `inert`; `save` is the progress stored before load; `cognito`:
 *  the sign-in library is there (so the landing shows ☁️ Sign in), with no session stored. */
function landingGame({ save = null, cognito = false } = {}) {
  const ids = { landingoverlay: "div", landingmain: "div", landingauth: "div", landingStart: "button", landingSignin: "button",
    landingUser: "input", landingPass: "input", landingShow: "button", landingMsg: "div", landingLost: "div",
    landingBack: "button", landingDo: "button", compoverlay: "div", compchoices: "div",
    sidetoggle: "button", sidetools: "div", moverlay: "div", homeoverlay: "div", congratsoverlay: "div", cardoverlay: "div" };
  const elements = Object.fromEntries(Object.entries(ids).map(([id, tag]) => [id, el(tag)]));
  // <body>'s children, in index.html's order: the dev bar, ☰ and its menu, the game, the landing, the other
  // overlays, the card; then the scripts. helpers.js appends the toast while loading.
  const behind = { devbar: el(), sidetoggle: elements.sidetoggle, sidetools: elements.sidetools, topband: el(), mainscroll: el(),
    congratsoverlay: elements.congratsoverlay, moverlay: elements.moverlay, homeoverlay: elements.homeoverlay,
    cardoverlay: elements.cardoverlay };
  const already = el(); already.inert = true;   // something else made this inert: it stays so
  const script = el("script");
  const children = [behind.devbar, behind.sidetoggle, behind.sidetools, behind.topband, behind.mainscroll,
    elements.landingoverlay, elements.compoverlay, behind.congratsoverlay, behind.moverlay, behind.homeoverlay,
    behind.cardoverlay, already, script];
  const ours = new Set(children);
  const g = loadGame({ fresh: true, elements, setup: w => {
    if (save) w.localStorage.setItem("mg_progress", JSON.stringify(save));
    if (cognito) w.AmazonCognitoIdentity = { CognitoUserPool: class { getCurrentUser() { return null; } } };
    // Every element the scripts make is one of these too, so the toast helpers.js makes keeps `inert`.
    Object.defineProperty(w.document, "createElement", { configurable: true, value: tag => el(tag) });
    const stub = w.document.body;
    Object.defineProperty(w.document, "body", { configurable: true, value: new Proxy(stub, { get: (o, k) =>
      k === "children" ? children : k === "appendChild" ? c => { children.push(c); return c; } : Reflect.get(o, k) }) });
  } });
  // The toast: what helpers.js appended to <body> (the harness can't hand back `toastEl`, which shares a line with
  // another binding).
  const toast = children.find(c => !ours.has(c));
  assert.equal(toast && toast.className, "toast", "helpers.js appended its toast to <body>");
  return { g, elements, behind, already, script, toast };
}
const inertBehind = t => Object.values(t.behind).filter(e => e.inert === true).length;
const allBehind = t => Object.keys(t.behind).length;

test("TUN-139: the first-load gate's landing makes the page behind it inert — ☰ and the Jukebox's menu among it", () => {
  const t = landingGame();   // a fresh visitor: no share link, no session, no companion
  assert.equal(t.elements.landingoverlay.style.display, "flex", "the gate showed the landing");
  assert.equal(t.behind.sidetoggle.inert, true, "☰ can't be reached by Tab, so the Jukebox can't be opened");
  assert.equal(t.behind.sidetools.inert, true, "nor the menu's 🎵 Jukebox");
  assert.equal(t.behind.moverlay.inert, true, "nor the Jukebox's own list");
  assert.equal(inertBehind(t), allBehind(t), "nor anything else behind the landing");
  assert.equal(t.elements.compoverlay.inert, true);
  assert.notEqual(t.elements.landingoverlay.inert, true, "the landing's own form stays usable");
  assert.notEqual(t.toast.inert, true, "the toast stays live: a refusal must still be read (TUN-135)");
  assert.notEqual(t.script.inert, true);
  assert.equal(t.already.inert, true);
});

test("TUN-139: ▶ Start playing gives the page back, and the companion picker it opens is not inert", () => {
  const t = landingGame();
  t.elements.landingStart.onclick();
  assert.equal(t.elements.landingoverlay.style.display, "none", "the landing is down");
  assert.equal(inertBehind(t), 0, "the page behind is given back");
  assert.equal(t.elements.compoverlay.inert, false);
  assert.equal(t.elements.compoverlay.style.display, "flex", "the companion picker is up, and usable");
  assert.equal(t.already.inert, true, "what was inert before stays inert");
  assert.equal(t.g._landingInerted.length, 0, "nothing left on the books");
});

test("TUN-139: with the sign-in service there, Sign in shows; empty boxes are refused on the landing, nothing sent, the page still inert", async () => {
  const t = landingGame({ cognito: true });
  assert.equal(t.elements.landingoverlay.style.display, "flex", "no session stored: the gate showed the landing");
  assert.equal(t.elements.landingSignin.style.display, "", "☁️ Sign in to resume is shown");
  let sent = 0; t.g.cogSignIn = async () => { sent++; throw new Error("nothing should be sent"); };
  t.elements.landingSignin.onclick();
  assert.equal(t.elements.landingauth.style.display, "", "the form is open");
  await t.elements.landingDo.onclick();   // both boxes empty
  assert.equal(t.elements.landingMsg.textContent, "Type your garden name and the four secret words from your card.");
  assert.equal(sent, 0, "refused before anything is sent");
  assert.equal(t.elements.landingBack.disabled, false, "← Back works again");
  assert.equal(t.elements.landingoverlay.style.display, "flex", "the landing stays up");
  assert.equal(t.behind.sidetoggle.inert, true, "and ☰ still can't be reached: no Jukebox, no Studio underneath");
  assert.equal(inertBehind(t), allBehind(t));
});

test("TUN-139: a failed landing sign-in keeps the page inert behind the landing; a good one gives it back", async () => {
  const t = landingGame();
  let answer = { ok: false, msg: "Those don't match." };
  t.g.signInWith = async () => answer;
  t.g.renderPkgs = () => {};
  await t.elements.landingDo.onclick();
  assert.equal(t.elements.landingMsg.textContent, "Those don't match.");
  assert.equal(t.elements.landingoverlay.style.display, "flex");
  assert.equal(inertBehind(t), allBehind(t), "a failed sign-in keeps the page out of reach");
  answer = { ok: true };
  await t.elements.landingDo.onclick();
  assert.equal(t.elements.landingoverlay.style.display, "none", "signed in: the landing is down");
  assert.equal(inertBehind(t), 0, "and the page is given back");
  assert.equal(t.already.inert, true, "what was inert before stays inert");
});

test("TUN-139: showing the landing again, then hiding it, gives everything back once", () => {
  const t = landingGame();
  t.g.showLanding();
  assert.equal(t.g._landingInerted.length, allBehind(t) + 1, "each made inert once (and the picker)");
  t.g.hideLanding();
  assert.equal(inertBehind(t), 0);
  assert.equal(t.already.inert, true);
  t.g.hideLanding();   // hiding it again changes nothing
  assert.equal(inertBehind(t), 0);
  assert.equal(t.already.inert, true);
});

test("TUN-139: a card boot's first render opened waits, inert, under the landing, and is live once the landing goes", () => {
  const t = landingGame({ save: FINALE_SAVE });
  const congrats = t.behind.congratsoverlay;
  assert.equal(congrats.style.display, "flex", "boot's render of the finale opened its card");
  assert.equal(t.elements.landingoverlay.style.display, "flex", "and the gate showed the landing");
  assert.equal(congrats.inert, true, "the card can't be reached while the landing is up (its paint order is CSS's: below)");
  t.elements.landingStart.onclick();
  assert.equal(congrats.inert, false, "Start: the card is live again");
  assert.equal(t.elements.compoverlay.style.display, "flex");
});

test("TUN-139: the landing paints in front of every other overlay, and under the garden card and a raised toast", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
  // Every rule that sets a z-index: its selectors, and the number (whatever the spacing).
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, sel, body]) => {
    const z = body.match(/z-index\s*:\s*(-?\d+)/); return z ? [{ sels: sel.split(",").map(x => x.trim()), z: Number(z[1]) }] : []; });
  const zOf = sel => { const r = rules.filter(r => r.sels.includes(sel)); assert.equal(r.length, 1, `one z-index rule for ${sel}`); return r[0].z; };
  const landing = zOf("#landingoverlay"), overlay = zOf(".overlay");
  assert.ok(landing > overlay, `the landing (${landing}) is in front of the other overlays (${overlay}), whatever their DOM order`);
  assert.ok(landing < zOf("#cardoverlay"), "the garden card stays in front of it");
  assert.ok(landing < zOf(".toast.above"), "and a toast raised above everything (TUN-135)");
  // No rule anywhere raises another overlay to the landing's level or above.
  const overlays = [...html.matchAll(/<div id="(\w+)" class="overlay"/g)].map(m => m[1]);
  assert.ok(overlays.includes("congratsoverlay") && overlays.includes("landingoverlay"), "the overlays were found");
  for (const id of overlays) if (!["landingoverlay", "cardoverlay"].includes(id))
    for (const r of rules) if (r.sels.some(x => new RegExp("#" + id + "(?![\\w-])").test(x)))
      assert.ok(r.z < landing, `#${id} (${r.sels.join(", ")}: ${r.z}) stays behind the landing`);
});
