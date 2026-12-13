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

// The overlays' paint order, read from index.html as text (the harness has no browser). Each z-index rule's selector
// is matched against each overlay <div> — its tag, id, classes and attributes — by the selector's last compound, so
// every form counts: an id, an attribute selector, a class, a group. A rule that only *might* apply (through an
// ancestor, a pseudo-class, an attribute other than id and class — JS sets `inert` and `style` — or inside an @media
// block) counts against every other overlay, and fails the check on the landing or the garden card, whose z-index it
// then can't tell. Their z-index is the winning rule (importance, specificity, order); the overlays' own inline
// `style` attributes count as rules. What it can't see: a z-index set from JS (none is, TUN-161), and a selector it
// can't read fails it rather than slipping past.
const SEL_TOKEN = /\[(?:[^\]"']|"[^"]*"|'[^']*')*\]|::?[\w-]+(?:\((?:[^()]|\([^()]*\))*\))?|[#.]?-?[\w-]+|\*|\s*[>+~]\s*|\s+/g;
const isCombinator = t => /^\s*[>+~]?\s*$/.test(t);
const isPseudoElement = t => t.startsWith("::") || /^:(before|after|first-line|first-letter)$/i.test(t);
function readSelector(sel) {
  const toks = sel.match(SEL_TOKEN) || [];
  assert.equal(toks.join(""), sel, `the z-order check can read the selector "${sel}"`);
  let last = -1; toks.forEach((t, i) => { if (isCombinator(t)) last = i; });
  const spec = [0, 0, 0];
  for (const t of toks) {
    if (t[0] === "#") spec[0]++;
    else if (t[0] === "." || t[0] === "[" || (t[0] === ":" && !isPseudoElement(t))) spec[1]++;
    else if (/^[\w-]/.test(t) || isPseudoElement(t)) spec[2]++;
  }
  return { subject: toks.slice(last + 1), hasAncestor: last >= 0, spec };
}
// "yes", "maybe" or "no": does this compound select the element?
function selects(subject, el) {
  let maybe = false;
  for (const t of subject) {
    if (isPseudoElement(t)) return "no";                         // a ::before paints inside the overlay's own stacking context
    if (t === "*") continue;
    if (t[0] === ":") { maybe = true; continue; }
    if (t[0] === "#") { if (el.attrs.id !== t.slice(1)) return "no"; continue; }
    if (t[0] === ".") { if (!(el.attrs.class || "").split(/\s+/).includes(t.slice(1))) return "no"; continue; }
    if (t[0] === "[") {
      const m = t.match(/^\[\s*([\w-]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\s"'\]]+))\s*([is])?\s*)?\]$/i);
      assert.ok(m, `the z-order check can read ${t}`);
      const name = m[1].toLowerCase();
      if (name !== "id" && name !== "class") { maybe = true; continue; }
      if (!(name in el.attrs)) return "no";
      if (!m[2]) continue;
      let have = el.attrs[name], want = m[3] ?? m[4] ?? m[5];
      if (m[6] && m[6].toLowerCase() === "i") { have = have.toLowerCase(); want = want.toLowerCase(); }
      const ok = { "=": have === want, "~=": have.split(/\s+/).includes(want), "|=": have === want || have.startsWith(want + "-"),
        "^=": want !== "" && have.startsWith(want), "$=": want !== "" && have.endsWith(want), "*=": want !== "" && have.includes(want) }[m[2]];
      if (!ok) return "no"; continue;
    }
    if (el.tag !== t.toLowerCase()) return "no";
  }
  return maybe ? "maybe" : "yes";
}
const zDecl = flags => new RegExp(String.raw`(?<![\w-])z-index\s*:\s*([^;!]+?)\s*(!\s*important)?\s*(?:;|$)`, flags);
const zValue = (v, where) => { const z = v === "auto" ? 0 : Number(v); assert.ok(Number.isInteger(z), `the z-order check can read z-index:${v} (${where})`); return z; };
function checkLandingStacking(html) {
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
  // Every rule that sets a z-index, one entry per selector in its group; `nested` = inside an @media (or any) block.
  const rules = []; let depth = 0, pos = 0;
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const c of css.slice(pos, m.index)) depth += c === "{" ? 1 : c === "}" ? -1 : 0;
    pos = m.index + m[0].length;
    const decl = [...m[2].matchAll(zDecl("gi"))].at(-1);
    if (decl) for (const sel of m[1].split(/,(?![^(]*\))/).map(s => s.trim()))
      rules.push({ sel, z: zValue(decl[1], sel), important: !!decl[2], nested: depth > 0, order: rules.length, ...readSelector(sel) });
  }
  const overlays = [...html.matchAll(/<div\b([^>]*)>/g)].map(m => ({ tag: "div", attrs: Object.fromEntries(
    [...m[1].matchAll(/([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)].map(a => [a[1].toLowerCase(), a[2] ?? a[3] ?? a[4] ?? ""]))
  })).filter(el => (el.attrs.class || "").split(/\s+/).includes("overlay"));
  const ids = overlays.map(el => el.attrs.id);
  assert.ok(ids.includes("congratsoverlay") && ids.includes("landingoverlay") && ids.includes("cardoverlay"), "the overlays were found");
  // The rules that reach an overlay, each "yes" or "maybe"; its own inline style counts as one, above every sheet rule.
  const reaching = el => {
    const out = rules.map(r => ({ r, how: selects(r.subject, el) })).filter(x => x.how !== "no")
      .map(({ r, how }) => ({ ...r, how: how === "maybe" || r.hasAncestor || r.nested ? "maybe" : "yes" }));
    const inline = (el.attrs.style || "").match(zDecl("i"));
    if (inline) out.push({ sel: `#${el.attrs.id}'s style attribute`, z: zValue(inline[1], "inline"), important: !!inline[2], spec: [Infinity, 0, 0], order: Infinity, how: "yes" });
    return out;
  };
  const zOfEl = id => {
    const rs = reaching(overlays.find(el => el.attrs.id === id));
    for (const r of rs) assert.equal(r.how, "yes", `#${id}: can't tell whether "${r.sel}" (z-index ${r.z}) applies — keep its z-index rules plain`);
    assert.ok(rs.length, `#${id} has a z-index`);
    const key = r => [r.important ? 1 : 0, ...r.spec, r.order];
    return rs.reduce((a, b) => { const ka = key(a), kb = key(b), i = ka.findIndex((v, j) => v !== kb[j]); return i >= 0 && kb[i] > ka[i] ? b : a; }).z;
  };
  const landing = zOfEl("landingoverlay");
  assert.ok(landing < zOfEl("cardoverlay"), "the garden card stays in front of it");
  const toast = rules.filter(r => r.sel === ".toast.above");
  assert.equal(toast.length, 1, "one z-index rule for .toast.above");
  assert.ok(landing < toast[0].z, "and a toast raised above everything (TUN-135)");
  // No rule that can reach another overlay puts it at the landing's level or above — whatever its selector.
  for (const el of overlays) if (!["landingoverlay", "cardoverlay"].includes(el.attrs.id))
    for (const r of reaching(el)) assert.ok(r.z < landing, `#${el.attrs.id} ("${r.sel}": ${r.z}) stays behind the landing (${landing})`);
  return { landing, overlays: ids };
}
const INDEX_HTML = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("TUN-139: the landing paints in front of every other overlay, and under the garden card and a raised toast", () => {
  const { landing, overlays } = checkLandingStacking(INDEX_HTML);
  assert.equal(landing, 71);
  assert.ok(overlays.length >= 10, `every overlay was read (${overlays.join(", ")})`);
});

test("TUN-161: the z-order check catches another overlay raised by any selector form, and the landing's own rule removed", () => {
  const withCss = css => INDEX_HTML.replace("</style>", `${css}\n</style>`);
  const landingRule = "#landingoverlay{ z-index:71;}";
  assert.ok(INDEX_HTML.includes(landingRule), "the landing's own rule is where the mutation expects it");
  const mutants = {
    "#congratsoverlay { z-index: 72; }": withCss("#congratsoverlay { z-index: 72; }"),
    '[id="congratsoverlay"] { z-index: 72; }': withCss('[id="congratsoverlay"] { z-index: 72; }'),
    "#moverlay, .x { z-index:80 }": withCss("#moverlay, .x { z-index:80 }"),
    "the landing's own rule removed": INDEX_HTML.replace(landingRule, ""),
    "div[id^=congrats] (prefix)": withCss("div[id^=congrats]{z-index:75}"),
    "[class~='overlay'][id$=\"OVERLAY\" i] (all overlays, at the landing's level)": withCss("[class~='overlay'][id$=\"OVERLAY\" i]{z-index:71}"),
    ".overlay (all overlays, later)": withCss(".overlay{z-index:72}"),
    "an ancestor: body.cardopen #homeoverlay": withCss("body.cardopen #homeoverlay{z-index:85}"),
    "a pseudo-class: #compoverlay:not(.x)": withCss("#compoverlay:not(.x){z-index:85}"),
    "an attribute JS may set: .overlay[inert]": withCss(".overlay[inert]{z-index:85}"),
    "inside @media": withCss("@media (min-width:1px){ #questfinale{ z-index:99 } }"),
    "!important on the class": withCss(".overlay{ z-index:72 !important; }"),
    "a lower landing that wins": withCss("#landingoverlay#landingoverlay{z-index:60}"),
    "an unreadable selector": withCss("#congrats\\overlay{z-index:72}"),
  };
  for (const [name, html] of Object.entries(mutants))
    assert.throws(() => checkLandingStacking(html), assert.AssertionError, `caught: ${name}`);
  // And what it must not flag: a rule inside an overlay's own stacking context, another element's, a pseudo-element,
  // a landing rule that loses to its own, a custom property.
  for (const css of ["#congratsoverlay .card{ z-index:99 }", ".maptip.x{z-index:85}", "#homeoverlay::after{z-index:99}",
    '[id="landingoverlay"]{z-index:65}', "#congratsoverlay{ --my-z-index:99 }"])
    assert.equal(checkLandingStacking(withCss(css)).landing, 71, `not flagged: ${css}`);
});
