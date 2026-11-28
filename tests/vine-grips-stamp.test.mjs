// TUN-137: no vine grip while a 🎒 Toolbox stamp is armed.
//
// growOn() refuses a grip drag while a stamp is armed (activeTool), but the grips stayed drawn — visible and inert.
// Now setActiveTool() — the one way activeTool changes — toggles body.stamping, and index.html hides every grip
// under it (beside body.lookonly). A class, not a re-render: arming or dropping a stamp replaces no stem (a sounding
// one keeps its .ringing and the timer that clears it), and nothing re-renders from inside a pull (EDITOR-DESIGN §16
// 2c). A display:none grip takes no press, so one on a seed's right edge lands on the cell and stamps. And a stamp
// is refused while a pull's grip still holds pointer capture. TUN-16's twin is vine-grips-scoop.test.mjs.
//
// The fake DOM and boot are tests/helpers/vine-grips-fixtures.mjs. Everything that runs below is the game's own code;
// the CSS half (what body.stamping does to a grip) is pinned against index.html by the first test.

import { test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { boot, esc, noteById, gripPtr, grips, stems, seedVine, txLog, trapTimers } from "./helpers/vine-grips-fixtures.mjs";

const PAIR = { offs: [0, 4], midis: [60, 64] };
const TRIAD = { offs: [0, 4, 7], midis: [60, 64, 67] };
const gripOf = (vines, n) => grips(vines).find((k) => String(k.dataset.id) === String(n.id));
// What the player sees: the grips in #vines, unless body.stamping (or lookonly) hides them all.
const shown = (vines, body) => (body.classList.contains("stamping") || body.classList.contains("lookonly") ? [] : grips(vines));

test("index.html hides every grip under body.stamping, after the rule that shows them (equal specificity)", () => {
  const css = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const show = css.indexOf("body.growing #vines .grip{");
  const hide = css.search(/body\.stamping #vines \.grip\{\s*display:\s*none;\s*\}/);
  assert.ok(show > 0, "the growing rule that shows the grips is there");
  assert.ok(hide > show, "body.stamping #vines .grip{display:none} comes after it, so it wins");
});

test("arming a stamp hides every grip and replaces no stem; a stale grip is still refused", () => {
  const { g, vines, body } = boot();
  const n = seedVine(g);
  const grip = gripOf(vines, n), stem = stems(vines)[0];
  assert.strictEqual(shown(vines, body).length, 2, "one grip per seed with no stamp armed");
  g.toggleStamp(PAIR);                  // what a Toolbox chip's onclick does after its preview
  assert.ok(g.activeTool, "the stamp is armed");
  assert.strictEqual(body.classList.contains("stamping"), true, "body.stamping is set");
  assert.strictEqual(shown(vines, body).length, 0, "so no grip is shown");
  assert.strictEqual(stems(vines)[0], stem, "the stem is the same element: nothing re-rendered");
  vines.emit("pointerdown", gripPtr(grip, 100));
  assert.strictEqual(g.pull, null, "growOn() still refuses a press on a grip while a stamp is armed");
});

test("switching to another stamp keeps them hidden; each way of putting the stamp down shows them again", () => {
  const { g, vines, doc, body } = boot();
  seedVine(g);
  const armed = (what) => { assert.ok(g.activeTool, `${what}: armed`); assert.strictEqual(shown(vines, body).length, 0, `${what}: no grip`); };
  const down = (what) => { assert.strictEqual(g.activeTool, null, `${what}: the stamp is down`); assert.strictEqual(shown(vines, body).length, 2, `${what}: the grips are back`); };

  g.toggleStamp(PAIR); armed("arm");
  g.toggleStamp(TRIAD); armed("switch to another tool");
  g.toggleStamp(TRIAD); down("tap its chip again");

  g.toggleStamp(PAIR); armed("re-arm");
  esc(doc); down("Esc (the ladder's step 5)");

  g.toggleStamp(PAIR); armed("re-arm");
  g.craftBtn.onclick(); down("🔨 Fuse drops the stamp first");   // two seeds in two columns: nothing to fuse

  g.toggleStamp(PAIR); armed("re-arm");
  g.trayBtn.onclick();                                            // 🧺 Scoop drops the stamp…
  assert.strictEqual(g.activeTool, null, "arming the Scoop puts the stamp down");
  assert.strictEqual(shown(vines, body).length, 0, "…and the Scoop draws no grips of its own (TUN-16)");
  g.trayBtn.onclick(); down("✕ Done after the Scoop");

  g.toggleStamp(PAIR); armed("re-arm");
  g.openStudio();                       // a level change (resetTransient) — the field starts empty, so check the class
  assert.strictEqual(g.activeTool, null, "a level change puts the stamp down");
  assert.strictEqual(body.classList.contains("stamping"), false, "and clears body.stamping");
});

test("a stamp landing while armed re-renders the field with the grips still hidden; dropping it shows them", () => {
  const { g, vines, body } = boot();
  seedVine(g);
  g.toggleStamp(PAIR);
  const r = g.ROWS - 1;
  g.cellClick(r, 9, g.cells[r][9]);     // an empty column: the stamp lands, and setCell re-renders the vines
  assert.strictEqual(g.grid[r][9] && g.grid[r - 4][9], true, "the stamp landed");
  assert.strictEqual(shown(vines, body).length, 0, "the re-render's grips stay hidden under the stamp");
  g.toggleStamp(PAIR);
  assert.strictEqual(shown(vines, body).length, 4, "putting it down shows a grip on every seed, the new ones too");
});

test("a press on the seed's right edge, where its grip is hidden, stamps", () => {
  const { g, vines, body } = boot();
  seedVine(g);
  const other = g.melTrack().notes.find((q) => g.noteCol(q) === 5);
  const r = g.projRow(other.pitch);                // a single seed: its grip sits over this cell's right edge
  g.toggleStamp(PAIR);
  assert.strictEqual(shown(vines, body).length, 0, "the grip over the edge is hidden");
  // #vines is pointer-events:none apart from its grips (index.html), and a display:none grip takes no press, so
  // the press reaches the cell — its handler is what runs.
  const txs = txLog(g);
  g.cellClick(r, 5, g.cells[r][5]);
  assert.deepStrictEqual(txs, ["stamp"], "the press stamps the tool, in one transaction");
  assert.strictEqual(g.grid[r - 4][5], true, "the stamped seed four rows up is planted");
});

test("Grow and Trim still work while a stamp is armed (they never gate on growOn)", () => {
  const { g, vines, body, growBtn, trimBtn } = boot();
  const n = seedVine(g);
  g.pinCursor(0);
  g.toggleStamp(PAIR);
  const txs = txLog(g);
  growBtn.onclick();
  assert.strictEqual(noteById(g, n.id).durationTicks, 4 * g.TICKS_PER_COL, "Grow lengthened the vine under the cursor");
  assert.strictEqual(shown(vines, body).length, 0, "its repaint shows no grip");
  trimBtn.onclick();
  assert.strictEqual(noteById(g, n.id).durationTicks, 3 * g.TICKS_PER_COL, "Trim shortened it again");
  assert.strictEqual(shown(vines, body).length, 0, "nor does Trim's");
  assert.deepStrictEqual(txs, ["grow", "grow"], "one transaction per press");
  assert.ok(g.activeTool, "the stamp stays armed");
});

// A re-render replaces every stem element (since TUN-143 a sounding one's .ringing is redrawn from its note id —
// tests/vine-glow-redraw.test.mjs), and nothing may re-render from inside a pull. Arming, switching, dropping and
// an idle Esc must all leave the stems — and the grips — be.
test("arming, switching, dropping a stamp and an idle Esc replace no element in #vines", () => {
  const { g, vines, doc } = boot();
  seedVine(g);
  const before = [...vines.children];
  const same = (what) => assert.deepStrictEqual(vines.children, before, `${what}: the same elements, none replaced`);
  esc(doc); same("an Esc with nothing armed");
  g.toggleStamp(PAIR); same("arming");
  g.toggleStamp(TRIAD); same("switching tools");
  esc(doc); same("dropping it with Esc");
  g.toggleStamp(PAIR); g.toggleStamp(PAIR); same("arming and dropping by the chip");
});

// The ticket's trap, and TUN-16's High: a re-render from inside a pull destroys the grip holding pointer capture.
// Round 1 of GPT's PR review: a stamp armed mid-pull turned the drag's surroundings into a stamp's — so a pull whose
// grip still holds capture refuses the stamp, as it refuses the Scoop.
test("a Toolbox chip pressed mid-pull is refused; nothing re-renders, the pull ends as one grow, then the chip arms", () => {
  const { g, vines, bag, body } = boot();
  const n = seedVine(g);
  g.toolbox.push(PAIR);
  g.renderBag();
  const chip = () => bag.children[0];
  assert.ok(chip() && typeof chip().onclick === "function", "renderBag drew a real chip");
  const grip = gripOf(vines, n), before = [...vines.children];
  const txs = txLog(g);
  vines.emit("pointerdown", gripPtr(grip, 100));
  vines.emit("pointermove", gripPtr(grip, 100 + g.TRAY_CW));
  chip().onclick();                    // Enter on a focused Toolbox chip, mid-drag: the chip's own handler
  assert.strictEqual(g.activeTool, null, "the stamp is NOT armed while a pull owns its grip");
  assert.strictEqual(body.classList.contains("stamping"), false, "and nothing is hidden");
  assert.strictEqual(grip.parentNode, vines, "the grip holding pointer capture is still attached");
  assert.deepStrictEqual(vines.children.filter((k) => k !== grip && !before.includes(k)), [], "no element was replaced");
  assert.ok(g.pull, "the pull is still live");
  vines.emit("pointermove", gripPtr(grip, 100 + 2 * g.TRAY_CW));
  assert.strictEqual(n.durationTicks, 5 * g.TICKS_PER_COL, "and still drives the vine");
  vines.emit("pointerup", gripPtr(grip, 100 + 2 * g.TRAY_CW));
  assert.strictEqual(g.pull, null, "the release ends the pull");
  assert.deepStrictEqual(txs, ["grow"], "exactly one transaction, a grow");
  g.undoEdit();
  assert.strictEqual(noteById(g, n.id).durationTicks, 3 * g.TICKS_PER_COL, "one undo restores the three-step vine");
  chip().onclick();                    // after letting go, the same chip arms
  assert.ok(g.activeTool, "now the stamp arms");
  assert.strictEqual(shown(vines, body).length, 0, "with no grip shown");
});

// Round 2: a guard weakened to `pull.armed` (past the drag threshold) would let a chip in before the first move.
test("a chip pressed on a grip held still (before the drag threshold) is refused too; the release grows nothing", () => {
  const { g, vines, bag } = boot();
  const n = seedVine(g);
  g.toolbox.push(PAIR);
  g.renderBag();
  const grip = gripOf(vines, n);
  const txs = txLog(g);
  vines.emit("pointerdown", gripPtr(grip, 100));
  assert.ok(g.pull && !g.pull.armed, "a press, not yet a drag");
  bag.children[0].onclick();
  assert.strictEqual(g.activeTool, null, "refused");
  assert.strictEqual(grip.parentNode, vines, "the grip stays attached");
  vines.emit("pointerup", gripPtr(grip, 100));
  assert.deepStrictEqual(txs, [], "a release without a drag journals nothing");
  assert.strictEqual(noteById(g, n.id).durationTicks, 3 * g.TICKS_PER_COL, "the vine is unchanged");
  bag.children[0].onclick();
  assert.ok(g.activeTool, "and the chip now arms");
});

// Round 2's High: an undo mid-drag re-renders the grip away, so its release never reaches #vines and `pull` is
// stranded (TUN-142, pre-existing). That must not lock the Toolbox, nor write anything onto the restored note.
test("after a pull stranded by an undo mid-drag, a chip still arms and stamps; the restored note is untouched", () => {
  const { g, vines, bag, body } = boot();
  const n = seedVine(g);
  g.toolbox.push(PAIR);
  g.renderBag();
  const grip = gripOf(vines, n);
  vines.emit("pointerdown", gripPtr(grip, 100));
  vines.emit("pointermove", gripPtr(grip, 100 + 2 * g.TRAY_CW));
  g.undoEdit();                          // Ctrl+Z while holding the grip: the field is rebuilt
  assert.ok(g.pull, "the pull is stranded…");
  assert.strictEqual(grip.parentNode, null, "…because its grip was re-rendered away; the release misses #vines");
  const restored = noteById(g, n.id).durationTicks;
  const txs = txLog(g);
  bag.children[0].onclick();
  assert.ok(g.activeTool, "the chip arms: a stranded pull does not lock the Toolbox");
  assert.strictEqual(shown(vines, body).length, 0, "and the grips are hidden under it");
  const r = g.ROWS - 1;
  g.cellClick(r, 9, g.cells[r][9]);
  assert.deepStrictEqual(txs, ["stamp"], "one stamp lands");
  assert.strictEqual(noteById(g, n.id).durationTicks, restored, "the restored note keeps its restored length");
});

// Round 3's Medium: capture lost with the grip still attached (a window switch mid-drag; no pointerup or pointercancel
// reaches #vines). The pull is stranded (TUN-142) — and must not lock the Toolbox either.
test("after a pull loses pointer capture with its grip still attached, a chip still arms and stamps", () => {
  const { g, vines, bag, body } = boot();
  const n = seedVine(g);
  g.toolbox.push(PAIR);
  g.renderBag();
  const grip = gripOf(vines, n);
  vines.emit("pointerdown", gripPtr(grip, 100));
  assert.strictEqual(grip.hasPointerCapture(1), true, "the game captured the pointer on the grip");
  vines.emit("pointermove", gripPtr(grip, 100 + 2 * g.TRAY_CW));
  grip.releasePointerCapture(1);         // capture lost; the release lands elsewhere and never reaches #vines
  assert.ok(g.pull, "the pull is stranded…");
  assert.strictEqual(grip.parentNode, vines, "…with its grip still attached");
  const txs = txLog(g);
  bag.children[0].onclick();
  assert.ok(g.activeTool, "the chip arms: a pull that lost capture does not lock the Toolbox");
  assert.strictEqual(shown(vines, body).length, 0, "and the grips are hidden under it");
  const r = g.ROWS - 1;
  g.cellClick(r, 9, g.cells[r][9]);
  assert.deepStrictEqual(txs, ["stamp"], "one stamp lands");
});

// Round 3's test 3: the glow itself, through the game's own paintCol, not element identity alone.
test("a sounding vine keeps its .ringing through arming and dropping a stamp, until its own timer clears it", () => {
  const { g, vines } = boot();
  seedVine(g);
  // Record the timers paintCol sets (the fixture's trap on the game's own setTimeout), and fire them ourselves later
  // to stand in for their expiry.
  const stop = trapTimers();
  let timers;
  try {
    g.paintCol(0, false);                // the playhead reaches the vine's column: playback lights its stem
  } finally {
    timers = stop();
  }
  const stem = stems(vines)[0];
  assert.strictEqual(stem.classList.contains("ringing"), true, "the sounding vine's stem rings");
  g.toggleStamp(PAIR);
  assert.strictEqual(stems(vines)[0], stem, "arming a stamp keeps the displayed stem…");
  assert.strictEqual(stem.classList.contains("ringing"), true, "…still ringing");
  g.toggleStamp(PAIR);
  assert.strictEqual(stems(vines)[0], stem, "dropping it keeps it too…");
  assert.strictEqual(stem.classList.contains("ringing"), true, "…still ringing");
  assert.ok(timers.length > 0, "paintCol set the ring's timer");
  timers.forEach((t) => t.fn());         // every timer paintCol set comes due
  assert.strictEqual(stem.classList.contains("ringing"), false, "and the original timer clears the displayed stem");
});

// GPT's round-4 review, test 1: capture is tracked for the pointer that STARTED the pull. Every other test uses id 1,
// so a guard asking hasPointerCapture(1) would pass them while arming a chip under a held touch or pen drag.
test("capture is tracked for the pull's own pointer (id 7): refused while held, before any move; arms once lost", () => {
  const { g, vines, bag } = boot();
  const n = seedVine(g);
  g.toolbox.push(PAIR);
  g.renderBag();
  const grip = gripOf(vines, n);
  vines.emit("pointerdown", gripPtr(grip, 100, 7));
  assert.strictEqual(grip.hasPointerCapture(7), true, "the game captured pointer 7 on the grip");
  assert.strictEqual(grip.hasPointerCapture(1), false, "and nothing captured pointer 1");
  bag.children[0].onclick();
  assert.strictEqual(g.activeTool, null, "refused while pointer 7 holds the grip, before the first move");
  grip.releasePointerCapture(7);         // capture lost; the release never reaches #vines
  const txs = txLog(g);
  bag.children[0].onclick();
  assert.ok(g.activeTool, "arms once pointer 7's capture is gone");
  const r = g.ROWS - 1;
  g.cellClick(r, 9, g.cells[r][9]);
  assert.deepStrictEqual(txs, ["stamp"], "one stamp transaction");
  assert.strictEqual(g.grid[r][9], true, "the pair's lower note landed in column 9");
  assert.strictEqual(g.grid[r - 4][9], true, "and its upper note, four rows up");
});

// GPT's round-4 review, test 2: the glow during ACTIVE playback, with a real duration. paintCol run with playing off
// and anchorSPT 0 models a zero-length ring, so a setter that re-renders only while playing would pass it.
test("during playback, a sounding vine keeps its .ringing through arming and dropping a stamp, for its real duration", () => {
  const { g, vines } = boot();
  seedVine(g);
  g.playing = true;                      // as play() leaves them: running, with the tick length frozen at the anchor
  g.anchorSPT = g.secPerTick();
  assert.strictEqual(g.playing, true);
  assert.ok(g.anchorSPT > 0, "a real tick length");
  const stop = trapTimers();
  let timers;
  try {
    g.paintCol(0, false);
  } finally {
    timers = stop();
  }
  assert.ok(timers.some((t) => t.ms > 0), "the ring's timer runs for a real, positive time");
  const stem = stems(vines)[0];
  assert.strictEqual(stem.classList.contains("ringing"), true, "the sounding vine's stem rings");
  g.toggleStamp(PAIR);
  assert.strictEqual(stems(vines)[0], stem, "arming mid-playback keeps the displayed stem…");
  assert.strictEqual(stem.className.split(" ").includes("ringing"), true, "…still ringing (className and classList agree)");
  g.toggleStamp(PAIR);
  assert.strictEqual(stems(vines)[0], stem, "dropping it keeps it too…");
  assert.strictEqual(stem.classList.contains("ringing"), true, "…still ringing");
  timers.forEach((t) => t.fn());         // the original timers come due
  assert.strictEqual(stem.classList.contains("ringing"), false, "and the original timer clears the displayed stem");
});

// GPT's round-4 review, test 3: a browser without hasPointerCapture falls back to the grip being attached — refusing
// while it is held, arming once a rebuild has detached it. A catch that returned false would arm under a held drag.
test("without hasPointerCapture, the guard falls back to attachment: refused while held, arms once a rebuild detaches it", () => {
  const { g, vines, bag } = boot();
  const n = seedVine(g);
  g.toolbox.push(PAIR);
  g.renderBag();
  const grip = gripOf(vines, n);
  vines.emit("pointerdown", gripPtr(grip, 100));
  vines.emit("pointermove", gripPtr(grip, 100 + 2 * g.TRAY_CW));
  grip.hasPointerCapture = undefined;    // an older browser: the query is missing, and calling it throws
  bag.children[0].onclick();
  assert.strictEqual(g.activeTool, null, "refused while the held grip is attached");
  assert.strictEqual(grip.parentNode, vines);
  g.undoEdit();                          // a rebuild mid-drag detaches the grip (TUN-142's stranded pull)
  assert.strictEqual(grip.parentNode, null, "the grip is gone from #vines");
  bag.children[0].onclick();
  assert.ok(g.activeTool, "and now the chip arms");
});

test("Esc and 🔨 Fuse during a pull (no stamp armed) leave the captured grip attached; the release commits one grow", () => {
  for (const [how, press] of [["Esc", (t) => esc(t.doc)], ["Fuse", (t) => t.g.craftBtn.onclick()]]) {
    const t = boot(), { g, vines, body } = t;
    const n = seedVine(g);
    const grip = gripOf(vines, n);
    vines.emit("pointerdown", gripPtr(grip, 100));
    vines.emit("pointermove", gripPtr(grip, 100 + 2 * g.TRAY_CW));
    press(t);
    assert.strictEqual(grip.parentNode, vines, `${how}: the captured grip was not re-rendered away`);
    assert.ok(g.pull, `${how}: the pull is still live`);
    const txs = txLog(g);
    vines.emit("pointerup", gripPtr(grip, 100 + 2 * g.TRAY_CW));
    assert.deepStrictEqual(txs, ["grow"], `${how}: the release commits one grow`);
    assert.strictEqual(noteById(g, n.id).durationTicks, 5 * g.TICKS_PER_COL, `${how}: the vine is two steps longer`);
    assert.strictEqual(shown(vines, body).length, 2, `${how}: and the grips are shown`);
  }
});

test("a grip pull after the stamp is put down still commits exactly one tx(\"grow\")", () => {
  const { g, vines } = boot();
  const n = seedVine(g);
  g.toggleStamp(PAIR);
  g.toggleStamp(PAIR);
  const grip = gripOf(vines, n);
  const txs = txLog(g);
  vines.emit("pointerdown", gripPtr(grip, 100));
  assert.ok(g.pull, "the grip answers the press");
  vines.emit("pointermove", gripPtr(grip, 100 + 2 * g.TRAY_CW));
  vines.emit("pointerup", gripPtr(grip, 100 + 2 * g.TRAY_CW));
  assert.deepStrictEqual(txs, ["grow"], "exactly one transaction, and it is a grow");
  assert.strictEqual(n.durationTicks, 5 * g.TICKS_PER_COL);
  g.undoEdit();
  assert.strictEqual(noteById(g, n.id).durationTicks, 3 * g.TICKS_PER_COL, "one undo restores the three-step vine");
  assert.strictEqual(g.melTrack().notes.length, 2, "and nothing else");
});
