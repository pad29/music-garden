// TUN-139: the landing screen is modal, as the garden card is. While it is up, the page behind it is inert —
// ☰ (#sidetoggle) can't be reached by Tab, so no Jukebox opens above the landing and no ▶ Play / ▶ Load opens
// the Studio under it. ▶ Start playing and a sign-in give the page back; a failed sign-in keeps it inert.
//
// The harness's stub elements forget what is set on them, so the landing's own elements and <body>'s children
// are small objects that keep it. What `inert` does in a browser — Tab skips it, focus and clicks are refused —
// and the native Tab walk are not reachable here: the browser check and the owner's keyboard steps cover them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadGame } from "./harness.mjs";

function el(tag = "div") {
  return { tagName: String(tag).toUpperCase(), style: {}, attrs: {}, value: "", type: "", textContent: "", className: "",
    disabled: false, setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; },
    addEventListener() {}, appendChild(c) { return c; }, append() {}, remove() {}, focus() {}, click() {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } } };
}

/** The game, with the landing's elements real enough to press, and a <body> whose children keep `inert`. */
function landingGame() {
  const ids = { landingoverlay: "div", landingmain: "div", landingauth: "div", landingStart: "button", landingSignin: "button",
    landingUser: "input", landingPass: "input", landingShow: "button", landingMsg: "div", landingLost: "div",
    landingBack: "button", landingDo: "button", compoverlay: "div", compchoices: "div" };
  const elements = Object.fromEntries(Object.entries(ids).map(([id, tag]) => [id, el(tag)]));
  // What the scripts append to <body> while loading: the first is the toast (helpers.js; the harness can't hand
  // back `toastEl` itself, as it shares a line with another binding). It is a harness stub, so it can't keep
  // `inert`: the tests check it never joins the set the landing made inert.
  const appended = [];
  const g = loadGame({ fresh: true, elements, setup: w => {
    const body = w.document.body;
    Object.defineProperty(w.document, "body", { configurable: true, value: new Proxy(body, { get: (o, k) =>
      k === "appendChild" ? c => { appended.push(c); return c; } : Reflect.get(o, k) }) }); } });
  const toast = appended[0];
  assert.ok(toast, "helpers.js made its toast");
  // <body>'s children, in index.html's order: ☰ and its menu first, the game, the landing, the other overlays,
  // the card, the toast (helpers.js appends it), and the scripts.
  const behind = { devbar: el(), sidetoggle: el("button"), sidetools: el(), topband: el(), mainscroll: el(),
    homeoverlay: el(), moverlay: el(), cardoverlay: el() };
  const already = el(); already.inert = true;   // something else made this inert: it stays so
  const script = el("script");
  const children = [behind.devbar, behind.sidetoggle, behind.sidetools, behind.topband, behind.mainscroll,
    elements.landingoverlay, elements.compoverlay, behind.homeoverlay, behind.moverlay, behind.cardoverlay,
    already, toast, script];
  Object.defineProperty(g.__window.document, "body", { value: { children }, configurable: true });
  return { g, elements, behind, already, script, toast };
}
const inertBehind = t => Object.values(t.behind).filter(e => e.inert === true).length;

test("TUN-139: while the landing is up, the page behind it is inert — ☰ and the Jukebox's menu among it", () => {
  const t = landingGame();
  t.g.showLanding();
  assert.equal(t.elements.landingoverlay.style.display, "flex", "the landing is up");
  assert.equal(t.behind.sidetoggle.inert, true, "☰ can't be reached by Tab, so the Jukebox can't be opened");
  assert.equal(t.behind.sidetools.inert, true, "nor the menu's 🎵 Jukebox");
  assert.equal(inertBehind(t), Object.keys(t.behind).length, "nor anything else behind the landing");
  assert.equal(t.elements.compoverlay.inert, true);
  assert.notEqual(t.elements.landingoverlay.inert, true, "the landing's own form stays usable");
  assert.ok(!t.g._landingInerted.includes(t.toast), "the toast stays live: a refusal must still be read (TUN-135)");
  assert.notEqual(t.script.inert, true);
});

test("TUN-139: ▶ Start playing gives the page back, and the companion picker it opens is not inert", () => {
  const t = landingGame();
  t.g.showLanding();
  t.elements.landingStart.onclick();
  assert.equal(t.elements.landingoverlay.style.display, "none", "the landing is down");
  assert.equal(inertBehind(t), 0, "the page behind is given back");
  assert.equal(t.elements.compoverlay.inert, false);
  assert.equal(t.elements.compoverlay.style.display, "flex", "the companion picker is up, and usable");
  assert.equal(t.already.inert, true, "what was inert before stays inert");
  assert.equal(t.g._landingInerted.length, 0, "nothing left on the books");
});

test("TUN-139: a failed landing sign-in keeps the page inert behind the landing; a good one gives it back", async () => {
  const t = landingGame();
  t.g.showLanding();
  t.elements.landingSignin.onclick();
  let answer = { ok: false, msg: "Those don't match." };
  t.g.signInWith = async () => answer;
  t.g.renderPkgs = () => {};
  await t.elements.landingDo.onclick();
  assert.equal(t.elements.landingMsg.textContent, "Those don't match.", "the refusal is on the landing");
  assert.equal(t.elements.landingoverlay.style.display, "flex", "the landing stays up");
  assert.equal(t.behind.sidetoggle.inert, true, "and ☰ still can't be reached: no Jukebox, no Studio underneath");
  assert.equal(inertBehind(t), Object.keys(t.behind).length);
  answer = { ok: true };
  await t.elements.landingDo.onclick();
  assert.equal(t.elements.landingoverlay.style.display, "none", "signed in: the landing is down");
  assert.equal(inertBehind(t), 0, "and the page is given back");
  assert.equal(t.already.inert, true, "what was inert before stays inert");
});

test("TUN-139: showing the landing twice, then hiding it, gives everything back once", () => {
  const t = landingGame();
  t.g.showLanding(); t.g.showLanding();
  assert.equal(t.g._landingInerted.length, Object.keys(t.behind).length + 1, "each made inert once (and the picker)");
  t.g.hideLanding();
  assert.equal(inertBehind(t), 0);
  assert.equal(t.already.inert, true);
  t.g.hideLanding();   // hiding it again changes nothing
  assert.equal(inertBehind(t), 0);
  assert.equal(t.already.inert, true);
});

test("TUN-139: the landing's modality is the card's pattern, with the toast left out (source check)", async () => {
  // The harness's real first-load gate calls showLanding against the stub <body>; this pins the walk itself.
  const { readFile } = await import("node:fs/promises");
  const src = await readFile(new URL("../js/boot.js", import.meta.url), "utf8");
  assert.match(src, /function setLandingModal\(on\)\{[\s\S]*?el!==landingoverlay && el!==toastEl && !el\.inert && el\.tagName!=="SCRIPT"/);
  assert.match(src, /function showLanding\(\)\{[\s\S]*?setLandingModal\(true\); \}/);
  assert.match(src, /function hideLanding\(\)\{ [^}]*setLandingModal\(false\); \}/);
});
