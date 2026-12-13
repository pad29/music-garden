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
import { TAG, ATTR, decodeRefs } from "./helpers/vendor.mjs";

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

// The overlays' paint order, read from index.html as text (the harness has no browser). Its style sheets — each <style>
// and each linked local one, in document order — are read block by block (strings skipped, comments as spaces), and a
// block's z-index is the one a browser takes: its last !important z-index declaration, else its last. Each z-index
// rule's selector is matched against each overlay (any element whose class list holds `overlay`) — its tag, id,
// classes and attributes — by the selector's last compound, so every form counts: an id, an attribute selector, a
// class, a group. A rule that only *might* apply (through an ancestor, a pseudo-class, an attribute other than id and
// class — JS sets `inert` and `style` — or inside an @media block) counts against every other overlay, and fails the
// check on the landing, the garden card or the raised toast, whose z-index it then can't tell. Their z-index is the
// winning rule (importance, specificity, order); an overlay's own inline `style` counts as a rule above the sheet's.
// The page is read as the HTML parser reads it: comments and script bodies skipped, quoted attribute values whole, and
// character references in an id, class or style decoded. What it can't read fails it rather than slipping past: any
// CSS escape, a comment inside a token, a reference it can't decode, a linked sheet outside the repository, a z-index
// in a style rule nested in another or in @keyframes, a value other than an integer or `auto`, `all` other than
// `initial`/`unset`. What it can't see: a z-index set from JS (none is, TUN-161).
const SEL_TOKEN = /\[(?:[^\]"']|"[^"]*"|'[^']*')*\]|::?[\w-]+(?:\((?:[^()]|\([^()]*\))*\))?|[#.]?-?[\w-]+|\*|\s*[>+~]\s*|\s+/g;
const isCombinator = t => /^\s*[>+~]?\s*$/.test(t);
const isPseudoElement = t => t.startsWith("::") || /^:(before|after|first-line|first-letter)$/i.test(t);
function readSelector(sel) {
  assert.ok(!sel.includes("\\"), `the z-order check can't read the escape in "${sel}"`);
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
// Split at `sep` outside strings, parentheses and brackets.
function splitTop(text, sep) {
  const out = []; let cur = "", q = null, depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { cur += c; if (c === "\\") cur += text[++i] ?? ""; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === sep && depth === 0) { out.push(cur); cur = ""; continue; }
    cur += c;
  }
  return [...out, cur];
}
const zValue = (v, where) => { assert.ok(/^([+-]?\d+|auto)$/i.test(v), `the z-order check can read z-index:${v} (${where})`); return /^auto$/i.test(v) ? 0 : Number(v); };
// Comments out as CSS takes them out — nothing left in their place — with strings and unquoted url(…) kept whole
// (inside either, "/*" is text). A comment between two name characters would split one token in two (`1/**/0`): that,
// and any escape, the check can't read.
function stripComments(text, where) {
  let out = "";
  for (let i = 0; i < text.length;) {
    const c = text[i];
    if ((c === "u" || c === "U") && !/[\w-]$/.test(out) && /^url\(\s*[^\s"')]/i.test(text.slice(i, i + 64))) {
      const j = text.indexOf(")", i), end = j < 0 ? text.length : j + 1; out += text.slice(i, end); i = end;
    } else if (c === '"' || c === "'") {
      const j = text.indexOf(c, i + 1), end = j < 0 ? text.length : j + 1; out += text.slice(i, end); i = end;
    } else if (c === "/" && text[i + 1] === "*") {
      const j = text.indexOf("*/", i + 2); i = j < 0 ? text.length : j + 2;
      assert.ok(!(/[\w-]$/.test(out) && /^[\w-]/.test(text.slice(i))), `the z-order check can't read a comment inside a token in ${where}`);
    } else { out += c; i++; }
  }
  assert.ok(!out.includes("\\"), `the z-order check can't read the escape in ${where}`);
  return out;
}
// index.html's start tags as the HTML parser reads them: comments and script bodies out, quoted attribute values
// consumed whole (tests/helpers/vendor.mjs' TAG and ATTR), the first of a repeated attribute kept. Each id, class and
// style is decoded (decodeRefs); one it can't decode fails the check.
function startTags(html) {
  const text = html.replace(/<!--[\s\S]*?-->/g, "").replace(/(<script\b(?:[^>"']|"[^"]*"|'[^']*')*>)[\s\S]*?(<\/script\s*>)/gi, "$1$2");
  const tags = [...text.matchAll(TAG)].map(m => {
    const tag = m[1].toLowerCase(), attrs = {};
    for (const a of m[2].matchAll(ATTR)) { const k = a[1].toLowerCase(); if (!(k in attrs)) attrs[k] = a[2] ?? a[3] ?? a[4] ?? ""; }
    for (const k of ["id", "class", "style"]) if (k in attrs) {
      const v = decodeRefs(attrs[k]);
      assert.ok(v !== null, `the z-order check can't read the character reference in <${tag} ${k}="${attrs[k]}">`);
      attrs[k] = v;
    }
    return { tag, attrs, end: m.index + m[0].length };
  });
  return { text, tags };
}
// A linked style sheet, read from the repository: a plain relative path that stays inside it, or the check fails.
const ROOT = new URL("../", import.meta.url);
function readLocal(href) {
  assert.ok(/^[\w.\/-]+$/.test(href) && !href.startsWith("/"), `the z-order check can read the linked style sheet "${href}"`);
  const url = new URL(href, ROOT);
  assert.ok(url.href.startsWith(ROOT.href), `the linked style sheet "${href}" is inside the repository`);
  return readFileSync(url, "utf8");
}
// The page's style sheets in document order: each <style>'s text, and each <link rel="stylesheet"> through readSheet.
// `conditional`: a media attribute, so its rules only might apply.
function styleSheets({ text, tags }, readSheet) {
  const sheets = [];
  for (const t of tags) {
    if (t.tag === "style") {
      const close = text.slice(t.end).search(/<\/style\s*>/i);
      assert.ok(close >= 0, "the z-order check finds where a <style> ends");
      sheets.push({ css: text.slice(t.end, t.end + close), where: "a <style>", conditional: "media" in t.attrs });
    } else if (t.tag === "link" && (t.attrs.rel || "").toLowerCase().split(/\s+/).includes("stylesheet"))
      sheets.push({ css: readSheet(t.attrs.href ?? ""), where: t.attrs.href, conditional: "media" in t.attrs });
  }
  return sheets;
}
// The z-index a declaration list gives, as a browser takes it: the last !important one, else the last; null if none.
// `all` sets it too: `initial` and `unset` to auto (read as 0); any other value of `all` the check can't read.
function zDeclared(decls, where) {
  const zs = splitTop(decls, ";").map(d => d.match(/^\s*([\w-]+)\s*:([\s\S]*)$/)).filter(m => m && ["z-index", "all"].includes(m[1].toLowerCase()))
    .map(m => {
      const important = /!\s*important\s*$/i.test(m[2]), v = m[2].replace(/!\s*important\s*$/i, "").trim();
      if (m[1].toLowerCase() === "z-index") return { important, z: zValue(v, where) };
      assert.ok(/^(initial|unset)$/i.test(v), `the z-order check can read all:${v} (${where})`);
      return { important, z: 0 };
    });
  return zs.length ? zs.filter(d => d.important).at(-1) || zs.at(-1) : null;
}
// The sheet's blocks: each with its prelude, its own declarations (its text outside the blocks inside it), and the
// preludes of the blocks around it. Strings are skipped over; comments and escapes are already gone (stripComments).
function cssBlocks(css) {
  const out = [], stack = [{ prelude: null, own: "", outer: [] }]; let buf = "", semi = -1, q = null;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (q) { buf += c; if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; buf += c; continue; }
    if (c === ";") semi = buf.length;
    if (c === "{") {
      const top = stack.at(-1); top.own += buf.slice(0, semi + 1);
      stack.push({ prelude: buf.slice(semi + 1).trim(), own: "", outer: top.prelude === null ? [] : [...top.outer, top.prelude] });
      buf = ""; semi = -1; continue;
    }
    if (c === "}") { assert.ok(stack.length > 1, "the z-order check reads balanced braces"); const b = stack.pop(); b.own += buf; out.push(b); buf = ""; semi = -1; continue; }
    buf += c;
  }
  assert.equal(stack.length, 1, "the z-order check reads balanced braces");
  return out;
}
function checkLandingStacking(html, readSheet = readLocal) {
  const page = startTags(html);
  // Every rule that sets a z-index, one entry per selector in its group; `nested` = inside an @media (or any) block,
  // or in a sheet with a media attribute.
  const rules = [];
  for (const sheet of styleSheets(page, readSheet)) for (const b of cssBlocks(stripComments(sheet.css, sheet.where))) {
    const d = zDeclared(b.own, b.prelude); if (!d) continue;
    assert.ok(!b.outer.some(p => /^@keyframes/i.test(p)) && !b.outer.some(p => !p.startsWith("@")),
      `the z-order check can't tell what "${[...b.outer, b.prelude].join(" { ")}" (z-index ${d.z}) applies to`);
    if (b.prelude.startsWith("@")) continue;                     // @page and the like: no element of ours
    for (const sel of splitTop(b.prelude, ",").map(s => s.trim()))
      rules.push({ sel, ...d, nested: b.outer.length > 0 || sheet.conditional, order: rules.length, ...readSelector(sel) });
  }
  // The overlays: every start tag whose (decoded) class list holds `overlay`, whatever the element.
  const overlays = page.tags.filter(t => (t.attrs.class || "").split(/\s+/).includes("overlay"));
  const ids = overlays.map(el => el.attrs.id);
  assert.ok(ids.includes("congratsoverlay") && ids.includes("landingoverlay") && ids.includes("cardoverlay"), "the overlays were found");
  // The rules that reach an element, each "yes" or "maybe"; its own inline style counts as one, above every sheet rule.
  const reaching = el => {
    const out = rules.map(r => ({ r, how: selects(r.subject, el) })).filter(x => x.how !== "no")
      .map(({ r, how }) => ({ ...r, how: how === "maybe" || r.hasAncestor || r.nested ? "maybe" : "yes" }));
    const inline = el.attrs.style && zDeclared(stripComments(el.attrs.style, `#${el.attrs.id}'s style`), "inline");
    if (inline) out.push({ sel: `#${el.attrs.id}'s style attribute`, ...inline, spec: [Infinity, 0, 0], order: Infinity, how: "yes" });
    return out;
  };
  const zOf = (el, name) => {
    const rs = reaching(el);
    for (const r of rs) assert.equal(r.how, "yes", `${name}: can't tell whether "${r.sel}" (z-index ${r.z}) applies — keep its z-index rules plain`);
    assert.ok(rs.length, `${name} has a z-index`);
    const key = r => [r.important ? 1 : 0, ...r.spec, r.order];
    return rs.reduce((a, b) => { const ka = key(a), kb = key(b), i = ka.findIndex((v, j) => v !== kb[j]); return i >= 0 && kb[i] > ka[i] ? b : a; }).z;
  };
  const overlay = id => overlays.find(el => el.attrs.id === id);
  const landing = zOf(overlay("landingoverlay"), "#landingoverlay");
  assert.ok(landing < zOf(overlay("cardoverlay"), "#cardoverlay"), "the garden card stays in front of it");
  // The raised toast as toast() shows it (js/helpers.js): a <div class="toast"> given `above` and `show`, in either
  // order (`show` is already there when a raised toast replaces a visible one).
  for (const cls of ["toast above show", "toast show above"])
    assert.ok(landing < zOf({ tag: "div", attrs: { class: cls } }, `the raised toast (class "${cls}")`), `and a toast raised above everything (TUN-135; class "${cls}")`);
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
  // Each helper must change the page it is given, or a mutant would quietly be a control (GPT's round 3, finding 5).
  const changed = (before, after, what) => { assert.notEqual(after, before, `the mutation changed the page: ${what}`); return after; };
  const withCss = (css, html = INDEX_HTML) => changed(html, html.replace(/<\/style\s*>/i, end => `${css}\n${end}`), css);
  const landingRule = /#landingoverlay\s*\{\s*z-index\s*:\s*71\s*;?\s*\}/g;
  assert.equal(INDEX_HTML.match(landingRule)?.length, 1, "the landing's own rule, found whatever its spacing");
  // An overlay's own tag, found by its id whatever its spacing, quoting and attribute order (rounds 2 and 3).
  const tagOf = id => new RegExp(String.raw`<div\b(?:[^>"']|"[^"]*"|'[^']*')*?\bid\s*=\s*(?:"${id}"|'${id}'|${id}(?=[\s>]))(?:[^>"']|"[^"]*"|'[^']*')*>`, "g");
  const withStyle = (id, style, html = INDEX_HTML) => {
    assert.equal(html.match(tagOf(id))?.length, 1, `#${id}'s own tag, found by its id`);
    return changed(html, html.replace(tagOf(id), tag => tag.replace(/\bstyle\s*=\s*(?:"[^"]*"|'[^']*')/, `style="${style}"`)), style);
  };
  const withCongratsStyle = (style, html) => withStyle("congratsoverlay", style, html);
  const respaced = withCongratsStyle("display: none");
  assert.equal(checkLandingStacking(respaced).landing, 71, "Congratulations' style respaced is still read");
  assert.throws(() => checkLandingStacking(withCongratsStyle("display: none; z-index:1; z-index:72", respaced)), assert.AssertionError,
    "caught: inline z-index:72 on the respaced tag");
  // Markup the check reads, as controls the helpers still mutate (round 3, finding 5): an upper-case </STYLE>, a
  // single-quoted style.
  const upperEnd = changed(INDEX_HTML, INDEX_HTML.replace(/<\/style\s*>/i, "</STYLE>"), "</STYLE>");
  assert.equal(checkLandingStacking(upperEnd).landing, 71, "an upper-case </STYLE> is still read");
  assert.throws(() => checkLandingStacking(withCss("#congratsoverlay { z-index:72 }", upperEnd)), assert.AssertionError, "caught: 72 before </STYLE>");
  const singleQuoted = changed(INDEX_HTML, INDEX_HTML.replace(tagOf("congratsoverlay"), tag => tag.replace(/style="([^"]*)"/, "style='$1'")), "style='…'");
  assert.equal(checkLandingStacking(singleQuoted).landing, 71, "a single-quoted style is still read");
  assert.throws(() => checkLandingStacking(withCongratsStyle("display:none; z-index:72", singleQuoted)), assert.AssertionError, "caught: inline 72 replacing a single-quoted style");
  // Linked sheets (round 3, finding 6): one that resolves outside the repository fails before it is read; a local one is
  // read, through an injected reader, and its rules count.
  const withLink = href => changed(INDEX_HTML, INDEX_HTML.replace("</head>", `<link rel="stylesheet" href="${href}">\n</head>`), href);
  assert.throws(() => checkLandingStacking(withLink("../outside.css")), /inside the repository/, "caught: a linked sheet outside the repository");
  const fakeSheet = css => href => href === "local.css" ? css : readLocal(href);
  assert.throws(() => checkLandingStacking(withLink("local.css"), fakeSheet("#congratsoverlay { z-index:72 }")), /stays behind the landing/,
    "caught: 72 in a linked local sheet");
  assert.equal(checkLandingStacking(withLink("local.css"), fakeSheet("#congratsoverlay { z-index:5 }")).landing, 71, "a linked local sheet is read");
  // The landing's rule reformatted (GPT's round 1, finding 6): still read; removing it is still caught.
  const reformatted = INDEX_HTML.replace(landingRule, "#landingoverlay {\n    z-index: 71;\n  }");
  assert.equal(checkLandingStacking(reformatted).landing, 71, "the landing's rule reformatted is still read");
  const mutants = {
    "#congratsoverlay { z-index: 72; }": withCss("#congratsoverlay { z-index: 72; }"),
    '[id="congratsoverlay"] { z-index: 72; }': withCss('[id="congratsoverlay"] { z-index: 72; }'),
    "#moverlay, .x { z-index:80 }": withCss("#moverlay, .x { z-index:80 }"),
    "the landing's own rule removed": INDEX_HTML.replace(landingRule, ""),
    "the reformatted landing rule removed": reformatted.replace(landingRule, ""),
    // GPT's round 1 (TUN-161): an earlier !important, inline duplicates, a nested rule beside the declaration, an
    // escaped attribute value, a z-index inside a string, the raised toast's winning rule.
    "an earlier !important wins": withCss("#congratsoverlay { z-index:72 !important; z-index:1 }"),
    "inline: the last of two": withCongratsStyle("display:none; z-index:1; z-index:72"),
    "a nested rule beside the declaration": withCss("#congratsoverlay { z-index:72; & .card { color:inherit } }"),
    "an escape in an attribute value": withCss('[id="congrats\\6f verlay"] { z-index:72 }'),
    "a z-index inside a string, after the real one": withCss('#congratsoverlay { z-index:72; --note:"z-index:1;" }'),
    ".toast.above.show lowered": withCss(".toast.above.show { z-index:60 }"),
    // GPT's round 2: escapes in a declaration, comment boundaries, CSS integers only, styles and overlays the HTML scan
    // could miss, the raised toast's other class order.
    "an escaped declaration name": withCss("#congratsoverlay { z\\-index:72 }"),
    "an escaped parenthesis before the declaration": withCss("#congratsoverlay { --marker:\\(; z-index:72 }"),
    "a comment inside an inline style": withCongratsStyle("display:none; /* modal */ z-index:72"),
    "a comment splitting a later value": withCss("#congratsoverlay { z-index:72; z-index:1/**/0 }"),
    "a hex value after the real one": withCss("#congratsoverlay { z-index:72; z-index:0x1 }"),
    "an upper-case <STYLE>": INDEX_HTML.replace("</head>", "<STYLE>#congratsoverlay { z-index:72 }</STYLE>\n</head>"),
    "an overlay class spelled with a character reference": withCss("#rewardoverlay { z-index:72 }",
      INDEX_HTML.replace("</body>", '<div id="rewardoverlay" class="over&#108;ay"></div>\n</body>')),
    "a <section> overlay": withCss("#rewardoverlay { z-index:72 }", INDEX_HTML.replace("</body>", '<section id="rewardoverlay" class="overlay"></section>\n</body>')),
    "the raised toast's other class order": withCss('[class="toast show above"] { z-index:60 !important }'),
    "a linked sheet from elsewhere": INDEX_HTML.replace("</head>", '<link rel="stylesheet" href="https://example.com/x.css">\n</head>'),
    // GPT's round 3: a quoted ">" in a tag, a landing rule only in an HTML comment, a character reference in a style,
    // "/*" inside an unquoted url(), `all` resetting the card.
    "a quoted > before an overlay's id": withCss("#rewardoverlay { z-index:72 }",
      INDEX_HTML.replace("</body>", '<div title="2 > 1" id="rewardoverlay" class="overlay"></div>\n</body>')),
    "the landing's rule only in an HTML comment": INDEX_HTML.replace(landingRule, "")
      .replace("</head>", "<!-- <style>#landingoverlay { z-index:71 }</style> -->\n</head>"),
    "a character reference in a style": withStyle("mixoverlay", "display:none; z&#45;index:72"),
    "/* inside an unquoted url()": withCss("#congratsoverlay { background:url(a/*b); z-index:72; /* end */ }"),
    "all:initial on the garden card": withCss("#cardoverlay { all:initial; position:fixed }"),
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
  // a landing rule that loses to its own, a custom property, a z-index only in a string, a later z-index that loses to
  // an !important one.
  for (const css of ["#congratsoverlay .card{ z-index:99 }", ".maptip.x{z-index:85}", "#homeoverlay::after{z-index:99}",
    '[id="landingoverlay"]{z-index:65}', "#congratsoverlay{ --my-z-index:99 }", '#congratsoverlay { --note:"z-index:72;" }',
    "#congratsoverlay { z-index:1 !important; z-index:72 }", ".stage/**/.overlay { z-index:99 }"])
    assert.equal(checkLandingStacking(withCss(css)).landing, 71, `not flagged: ${css}`);
  assert.equal(checkLandingStacking(withCongratsStyle("display:none; z-index:72; z-index:1")).landing, 71, "not flagged: inline, the last of two is 1");
  assert.equal(checkLandingStacking(withCongratsStyle("display:none; /* z-index:72 */")).landing, 71, "not flagged: a z-index only in an inline comment");
  assert.equal(checkLandingStacking(withCss("#congratsoverlay { z-index: +5 }")).landing, 71, "not flagged: a signed integer below the landing");
});
