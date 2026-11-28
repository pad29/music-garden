// TUN-16: no vine grip while the Scoop is armed.
//
// growOn() refuses a grip drag while trayMode is on (it settles the pointer conflict with the Scoop), but
// renderVines() drew the grips on body.growing alone — so while scooping they were visible and inert. Now
// renderVines() leaves them out while trayMode is on; enterTray() (through trayPaint) and exitTray() both
// re-render after flipping trayMode, so ✕ Done brings them back. Stems, and a picked stem's .tsel, stay.
//
// The fake DOM and boot are tests/helpers/vine-grips-fixtures.mjs (shared with TUN-137's vine-grips-stamp.test.mjs).
// Everything that runs below is the game's own code: openStudio(), enterTray(), exitTray(), renderVines() and the
// #vines pointer handlers.

import { test } from "node:test";
import assert from "node:assert";
import { boot, esc, noteById, gripPtr, grips, stems, seedVine, txLog } from "./helpers/vine-grips-fixtures.mjs";

test("the Studio grows vines, and draws a grip on every seed while the Scoop is idle", () => {
  const { g, vines, body } = boot();
  seedVine(g);
  assert.strictEqual(body.classList.contains("growing"), true, "openStudio turns growing on — the grips' own gate");
  assert.strictEqual(g.trayMode, false);
  assert.strictEqual(grips(vines).length, 2, "one grip per seed");
  assert.strictEqual(stems(vines).length, 1, "and one stem, for the vine");
});

test("arming the Scoop takes every grip away; the stems stay", () => {
  const { g, vines } = boot();
  seedVine(g);
  g.enterTray();
  assert.strictEqual(g.trayMode, true);
  assert.strictEqual(grips(vines).length, 0, "no grip is drawn while the Scoop is armed");
  assert.strictEqual(stems(vines).length, 1, "the vine's stem is still drawn");
});

test("a picked vine's stem still shows .tsel while scooping, with no grip", () => {
  const { g, vines } = boot();
  const n = seedVine(g);
  g.enterTray();
  g.traySel = [n.id];
  g.trayPaint();
  const s = stems(vines);
  assert.strictEqual(s.length, 1);
  assert.strictEqual(s[0].className, "stem tsel", "the pick is visible on its stem");
  assert.strictEqual(grips(vines).length, 0, "and repainting the pick brings no grip back");
});

test("an edit while scooping re-renders the vines without grips", () => {
  const { g, vines } = boot();
  seedVine(g);
  g.enterTray();
  assert.strictEqual(stems(vines).length, 1);
  g.setCell(g.ROWS - 1, 0, false);  // dig up the vine: setCell re-renders the vines itself
  assert.strictEqual(stems(vines).length, 0, "the re-render ran: the dug-up vine's stem is gone");
  assert.strictEqual(grips(vines).length, 0, "and it drew no grip while armed");
});

test("Esc walks the ladder: the first drops the pick with no grip, the next leaves and brings them back", () => {
  const { g, vines, doc } = boot();
  const n = seedVine(g);
  g.enterTray();
  g.traySel = [n.id];
  g.trayPaint();
  esc(doc);
  assert.strictEqual(g.trayMode, true, "the first Esc keeps the Scoop armed");
  assert.strictEqual(stems(vines)[0].className, "stem", "the pick's highlight is gone");
  assert.strictEqual(grips(vines).length, 0, "and no grip came back with it");
  esc(doc);
  assert.strictEqual(g.trayMode, false, "the second Esc leaves the Scoop");
  assert.strictEqual(grips(vines).length, 2, "and the grips are back");
});

// TUN-16 left the stamp out (reviews/TUN-16-hide-vine-grips.md) and this test pinned grips under a stamp; TUN-137
// hides them there with body.stamping (CSS), so leaving the Scoop FOR a stamp redraws the grips, hidden.
test("arming a stamp while scooping leaves the Scoop, and the grips stay hidden under the stamp", () => {
  const { g, vines, body } = boot();
  seedVine(g);
  g.enterTray();
  g.toggleStamp({ offs: [0, 4], midis: [60, 64] });
  assert.ok(g.activeTool, "the stamp is armed");
  assert.strictEqual(g.trayMode, false, "and arming it left the Scoop");
  assert.strictEqual(grips(vines).length, 2, "the Scoop's exit redraws the grips (the rule is !trayMode)…");
  assert.strictEqual(body.classList.contains("stamping"), true, "…and body.stamping hides them (TUN-137)");
  assert.strictEqual(stems(vines).length, 1, "the stem is still drawn");
});

test("✕ Done brings every grip back", () => {
  const { g, vines } = boot();
  const n = seedVine(g);
  g.enterTray();
  g.traySel = [n.id];
  g.trayPaint();
  g.exitTray();
  assert.strictEqual(g.trayMode, false);
  assert.strictEqual(grips(vines).length, 2, "the grips are back on both seeds");
  assert.strictEqual(stems(vines)[0].className, "stem", "and the emptied pick's highlight is gone");
});

test("the trayBtn's ✕ Done (the player's exit) brings them back too", () => {
  const { g, vines } = boot();
  seedVine(g);
  g.trayBtn.onclick();          // 🧺 Scoop
  assert.strictEqual(grips(vines).length, 0);
  g.trayBtn.onclick();          // ✕ Done
  assert.strictEqual(grips(vines).length, 2);
});

test("a grip pull after ✕ Done still commits exactly one tx(\"grow\")", () => {
  const { g, vines } = boot();
  const n = seedVine(g);
  g.enterTray();
  g.exitTray();
  const grip = grips(vines).find((k) => String(k.dataset.id) === String(n.id));
  assert.ok(grip, "the vine's grip is drawn again");
  const txs = txLog(g);
  vines.emit("pointerdown", gripPtr(grip, 100));
  assert.ok(g.pull, "the grip answers the press");
  vines.emit("pointermove", gripPtr(grip, 100 + 2 * g.TRAY_CW));   // two steps longer: 3 → 5
  vines.emit("pointerup", gripPtr(grip, 100 + 2 * g.TRAY_CW));
  assert.deepStrictEqual(txs, ["grow"], "exactly one transaction, and it is a grow");
  assert.strictEqual(n.durationTicks, 5 * g.TICKS_PER_COL, "the vine is two steps longer");
  assert.strictEqual(grips(vines).length, 2, "the release re-renders with its grips");
  // The journal itself, not just the tx call: one undo must take back exactly the grow. Were no entry written,
  // undo would take back the column-5 plant instead, to a state where the vine was still a single seed.
  g.undoEdit();
  assert.strictEqual(noteById(g, n.id).durationTicks, 3 * g.TICKS_PER_COL, "one undo restores the three-step vine");
  assert.strictEqual(g.melTrack().notes.length, 2, "and nothing else");
});

test("Scoop is refused while a grip is mid-pull; the pull ends cleanly, then the Scoop arms", () => {
  const { g, vines } = boot();
  const n = seedVine(g);
  const grip = grips(vines).find((k) => String(k.dataset.id) === String(n.id));
  vines.emit("pointerdown", gripPtr(grip, 100));
  vines.emit("pointermove", gripPtr(grip, 100 + 2 * g.TRAY_CW));
  g.trayBtn.onclick();                 // Enter on a focused Scoop button is this click, mid-drag
  assert.strictEqual(g.enterTray(), false, "and every other way in (Fuse's) is refused too");
  assert.strictEqual(g.trayMode, false, "the Scoop did not arm");
  assert.strictEqual(grip.parentNode, vines, "the grip holding pointer capture was not re-rendered away");
  assert.ok(g.pull, "the pull is still live");
  vines.emit("pointerup", gripPtr(grip, 100 + 2 * g.TRAY_CW));
  assert.strictEqual(g.pull, null, "the release ends the pull");
  g.undoEdit();
  assert.strictEqual(noteById(g, n.id).durationTicks, 3 * g.TICKS_PER_COL, "and it was journalled as one grow");
  g.redoEdit();
  g.trayBtn.onclick();
  assert.strictEqual(g.trayMode, true, "now the Scoop arms");
  assert.strictEqual(grips(vines).length, 0, "with no grip");
});

test("Grow and Trim still work while the Scoop is armed, on the pick, not the cursor", () => {
  const { g, vines, growBtn, trimBtn } = boot();
  const n = seedVine(g);
  const other = g.melTrack().notes.find((q) => g.noteCol(q) === 5);
  g.pinCursor(5);               // the cursor on the OTHER seed, so acting on the cursor would show
  g.enterTray();
  g.traySel = [n.id];
  g.trayPaint();
  const txs = txLog(g);
  const after = (what, len) => {
    assert.strictEqual(noteById(g, n.id).durationTicks, len * g.TICKS_PER_COL, `${what}: the picked vine is ${len} steps`);
    assert.strictEqual(noteById(g, other.id).durationTicks, g.TICKS_PER_COL, `${what}: the seed under the cursor is untouched`);
    assert.strictEqual(stems(vines)[0].className, "stem tsel", `${what}: the pick still shows on its stem`);
    assert.strictEqual(grips(vines).length, 0, `${what}: and its repaint draws no grip`);
  };
  growBtn.onclick();            // #growBtn's own handler
  after("Grow", 4);
  trimBtn.onclick();            // #trimBtn's
  after("Trim", 3);
  assert.deepStrictEqual(txs, ["grow", "grow"], "one transaction per press");
  assert.strictEqual(g.trayMode, true, "the Scoop stays armed");
});

test("a grip press while scooping is refused (growOn), as before", () => {
  const { g, vines } = boot();
  const n = seedVine(g);
  const grip = grips(vines).find((k) => String(k.dataset.id) === String(n.id));   // a grip from before the Scoop
  g.enterTray();
  vines.emit("pointerdown", { target: grip, pointerId: 1, clientX: 100, clientY: 20, preventDefault() {}, stopPropagation() {} });
  assert.strictEqual(g.pull, null, "the drag path's own gate is unchanged");
});
