// TUN-137: no vine grip while a 🎒 Toolbox stamp is armed.
//
// growOn() refuses a grip drag while a stamp is armed (activeTool), but renderVines() drew the grips anyway — and
// arming or dropping a stamp never re-rendered the vines — so under a stamp the grips were visible and inert. Now
// renderVines() leaves them out while activeTool is set, and setActiveTool() — the one way activeTool changes —
// re-renders the vines, EXCEPT from inside a pull (EDITOR-DESIGN §16 2c): a re-render then would destroy the grip
// holding pointer capture. endPull's own re-render catches up on release. TUN-16's twin is vine-grips-scoop.test.mjs.
//
// The fake DOM and boot are tests/helpers/vine-grips-fixtures.mjs. Everything that runs below is the game's own code.

import { test } from "node:test";
import assert from "node:assert";
import { boot, esc, noteById, gripPtr, grips, stems, seedVine, txLog } from "./helpers/vine-grips-fixtures.mjs";

const PAIR = { offs: [0, 4], midis: [60, 64] };
const TRIAD = { offs: [0, 4, 7], midis: [60, 64, 67] };
const gripOf = (vines, n) => grips(vines).find((k) => String(k.dataset.id) === String(n.id));

test("arming a stamp takes every grip away; the stems stay, and a stale grip is still refused", () => {
  const { g, vines } = boot();
  const n = seedVine(g);
  const stale = gripOf(vines, n);
  assert.strictEqual(grips(vines).length, 2, "one grip per seed with no stamp armed");
  g.toggleStamp(PAIR);                  // what a Toolbox chip's onclick does after its preview
  assert.ok(g.activeTool, "the stamp is armed");
  assert.strictEqual(grips(vines).length, 0, "no grip is drawn while a stamp is armed");
  assert.strictEqual(stems(vines).length, 1, "the vine's stem is still drawn");
  assert.strictEqual(stems(vines)[0].className, "stem");
  vines.emit("pointerdown", gripPtr(stale, 100));
  assert.strictEqual(g.pull, null, "growOn() still refuses a press on a grip from before the stamp");
});

test("switching to another stamp keeps them away; each way of putting the stamp down brings them back", () => {
  const { g, vines, doc } = boot();
  seedVine(g);
  const armed = (what) => { assert.ok(g.activeTool, `${what}: armed`); assert.strictEqual(grips(vines).length, 0, `${what}: no grip`); };
  const down = (what) => { assert.strictEqual(g.activeTool, null, `${what}: the stamp is down`); assert.strictEqual(grips(vines).length, 2, `${what}: the grips are back`); };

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
  assert.strictEqual(grips(vines).length, 0, "…and the Scoop has no grips of its own (TUN-16)");
  g.trayBtn.onclick(); down("✕ Done after the Scoop");

  g.toggleStamp(PAIR); armed("re-arm");
  g.openStudio(); assert.strictEqual(g.activeTool, null, "a level change (resetTransient) puts the stamp down");
});

test("a press on the seed's right edge, where its grip was, now stamps", () => {
  const { g, vines } = boot();
  seedVine(g);
  const other = g.melTrack().notes.find((q) => g.noteCol(q) === 5);
  const r = g.projRow(other.pitch);                // a single seed: its grip sits over this cell's right edge
  assert.ok(gripOf(vines, other), "with no stamp the grip covers the seed's right edge");
  g.toggleStamp(PAIR);
  assert.strictEqual(gripOf(vines, other), undefined, "with a stamp armed there is nothing over it");
  // #vines is pointer-events:none apart from its grips (index.html), so with no grip the press reaches the cell.
  const txs = txLog(g);
  g.cellClick(r, 5, g.cells[r][5]);
  assert.deepStrictEqual(txs, ["stamp"], "the press stamps the tool, in one transaction");
  assert.strictEqual(g.grid[r - 4][5], true, "the stamped seed four rows up is planted");
  assert.strictEqual(grips(vines).length, 0, "and the stamp's own re-render draws no grip");
});

test("Grow and Trim still work while a stamp is armed (they never gate on growOn)", () => {
  const { g, vines, growBtn, trimBtn } = boot();
  const n = seedVine(g);
  g.pinCursor(0);
  g.toggleStamp(PAIR);
  const txs = txLog(g);
  growBtn.onclick();
  assert.strictEqual(noteById(g, n.id).durationTicks, 4 * g.TICKS_PER_COL, "Grow lengthened the vine under the cursor");
  assert.strictEqual(grips(vines).length, 0, "its repaint draws no grip");
  trimBtn.onclick();
  assert.strictEqual(noteById(g, n.id).durationTicks, 3 * g.TICKS_PER_COL, "Trim shortened it again");
  assert.strictEqual(grips(vines).length, 0, "nor does Trim's");
  assert.deepStrictEqual(txs, ["grow", "grow"], "one transaction per press");
  assert.ok(g.activeTool, "the stamp stays armed");
});

// The ticket's trap, and TUN-16's High: a re-render from inside a pull destroys the grip holding pointer capture.
test("arming a stamp mid-pull leaves the captured grip attached; the pull ends as one grow, then the grips go", () => {
  const { g, vines } = boot();
  const n = seedVine(g);
  const grip = gripOf(vines, n);
  const txs = txLog(g);
  vines.emit("pointerdown", gripPtr(grip, 100));
  vines.emit("pointermove", gripPtr(grip, 100 + g.TRAY_CW));
  g.toggleStamp(PAIR);                 // Enter on a focused Toolbox chip, mid-drag
  assert.ok(g.activeTool, "the stamp is armed");
  assert.strictEqual(grip.parentNode, vines, "the grip holding pointer capture was not re-rendered away");
  assert.ok(vines.children.includes(grip), "it is still in #vines");
  assert.ok(g.pull, "the pull is still live");
  vines.emit("pointermove", gripPtr(grip, 100 + 2 * g.TRAY_CW));
  assert.strictEqual(n.durationTicks, 5 * g.TICKS_PER_COL, "and still drives the vine");
  vines.emit("pointerup", gripPtr(grip, 100 + 2 * g.TRAY_CW));
  assert.strictEqual(g.pull, null, "the release ends the pull");
  assert.deepStrictEqual(txs, ["grow"], "exactly one transaction, a grow");
  assert.strictEqual(grips(vines).length, 0, "the release's re-render catches up: no grip under the stamp");
  g.undoEdit();
  assert.strictEqual(noteById(g, n.id).durationTicks, 3 * g.TICKS_PER_COL, "one undo restores the three-step vine");
});

test("dropping a stamp mid-pull (Esc, or 🔨 Fuse) leaves the grip attached; the release brings the grips back", () => {
  for (const [how, drop] of [["Esc", (t) => esc(t.doc)], ["Fuse", (t) => t.g.craftBtn.onclick()]]) {
    const t = boot(), { g, vines } = t;
    const n = seedVine(g);
    const grip = gripOf(vines, n);
    vines.emit("pointerdown", gripPtr(grip, 100));
    g.toggleStamp(PAIR);               // armed mid-pull (growOn() refuses a pull that STARTS under a stamp)
    vines.emit("pointermove", gripPtr(grip, 100 + 2 * g.TRAY_CW));
    drop(t);
    assert.strictEqual(g.activeTool, null, `${how}: the stamp is down`);
    assert.strictEqual(grip.parentNode, vines, `${how}: the captured grip was not re-rendered away`);
    assert.ok(g.pull, `${how}: the pull is still live`);
    const txs = txLog(g);
    vines.emit("pointerup", gripPtr(grip, 100 + 2 * g.TRAY_CW));
    assert.deepStrictEqual(txs, ["grow"], `${how}: the release commits one grow`);
    assert.strictEqual(noteById(g, n.id).durationTicks, 5 * g.TICKS_PER_COL, `${how}: the vine is two steps longer`);
    assert.strictEqual(grips(vines).length, 2, `${how}: and the grips are back`);
  }
});

test("a grip pull after the stamp is put down still commits exactly one tx(\"grow\")", () => {
  const { g, vines } = boot();
  const n = seedVine(g);
  g.toggleStamp(PAIR);
  g.toggleStamp(PAIR);
  const grip = gripOf(vines, n);
  assert.ok(grip, "the vine's grip is drawn again");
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
