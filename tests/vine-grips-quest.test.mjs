// TUN-144: the Studio's vine grips must not follow the player into a quest.
//
// body.growing turns the grips on (index.html shows `body.growing #vines .grip`, and renderVines draws a grip on every
// seed only while it is set). renderStage() sets it from canGrow() — but its quest branch comes first and returns.
// So the question is whether a quest entered straight from the Studio keeps the Studio's body.growing.
//
// The fake DOM and boot are tests/helpers/vine-grips-fixtures.mjs: boot() opens the Studio. Everything that runs
// below is the game's own code; the quest is entered the way Home's Begin does, through startQuestRun.

import { test } from "node:test";
import assert from "node:assert";
import { boot, grips, seedVine } from "./helpers/vine-grips-fixtures.mjs";

const shipped = (g) => Object.keys(g.QUEST_DEFINITIONS);
const growing = (body) => body.classList.contains("growing");
const gripOf = (vines, n) => grips(vines).find((k) => String(k.dataset.id) === String(n.id));
// A seed on the current field, drawn the way an edit draws it — so a grip has something to sit on.
const plantAndDraw = (g) => { g.modelSetCell(g.ROWS - 1, 0, true); g.reproject(); g.renderVines(); };

// The Studio with a vine on its field, then Home, then a quest's Begin.
function studioThenQuest(id) {
  const t = boot();
  seedVine(t.g);
  assert.strictEqual(growing(t.body), true, "the Studio grows");
  assert.ok(grips(t.vines).length > 0, "so its seeds carry grips");
  t.g.openHome();                          // the way the player reaches a quest's Begin
  const begun = t.g.startQuestRun(id);
  assert.strictEqual(begun.ok, true, `${id}: ${begun.code}`);
  assert.ok(t.g.isQuestScope(), `${id}: in the quest`);
  return { ...t, runId: begun.runId };
}

test("entering a shipped quest from the Studio drops body.growing and draws no grip", () => {
  const ids = shipped(boot().g);
  assert.ok(ids.length > 0, "the game ships at least one quest");
  for (const id of ids) {
    const { g, vines, body } = studioThenQuest(id);
    assert.strictEqual(g.QUEST_DEFINITIONS[id].workspace.controlIds.includes("grow"), false,
      `${id}: no shipped quest grants grow (letting one do so is out of TUN-144's scope)`);
    assert.strictEqual(growing(body), false, `${id}: body.growing is not carried in from the Studio`);
    assert.strictEqual(grips(vines).length, 0, `${id}: no grip on the quest's starting field`);
    assert.strictEqual(g.growOn(), false, `${id}: and the pull itself is refused (growOn reads body.growing too)`);
    // A real edit, the player's own click, repainting itself (GPT's PR review, round 1): a click that restored
    // body.growing on the way would pass a test that redraws the field by hand.
    const before = g.melTrack().notes.length;
    const c = [...Array(g.COLS).keys()].find((k) => !g.grid[0][k]);
    assert.ok(c !== undefined && !g.isLockedRow(0), `${id}: an empty square on the top row to click`);
    g.cellClick(0, c, g.cells[0][c]);
    assert.strictEqual(g.melTrack().notes.length, before + 1, `${id}: the click planted a seed`);
    assert.strictEqual(growing(body), false, `${id}: body.growing stays off after an edit`);
    assert.strictEqual(grips(vines).length, 0, `${id}: and no grip appears on any seed`);
  }
});

test("back in the Studio after a quest, the grips return", () => {
  const { g, vines, body } = studioThenQuest("firefly-crossing");
  g.leaveQuest();                          // the quest's own way out: Home
  g.openStudio();
  assert.strictEqual(growing(body), true, "the Studio sets body.growing again");
  plantAndDraw(g);
  assert.ok(grips(vines).length > 0, "and draws grips on its seeds");
});

test("Two Kinds of Walking still grows after a quest", () => {
  const { g, vines, body } = studioThenQuest("firefly-crossing");
  g.leaveQuest();
  g.openPkg("two-kinds-of-walking", 0);    // One Long Step: the level that unlocks grow
  assert.strictEqual(g.isQuestScope(), false, "out of the quest");
  assert.strictEqual(growing(body), true, "the package that teaches growing grows");
  // Its starter seed's grip, as the level drew it — before anything here redraws (GPT's PR review, round 1).
  const starters = g.melTrack().notes;
  assert.ok(starters.length > 0, "One Long Step opens with a seed planted");
  for (const n of starters) assert.ok(gripOf(vines, n), `the starter seed ${n.id} has its grip`);
});

test("a quest scope that grants grow does grow (the class follows the workspace, not the Studio)", () => {
  // No shipped quest grants grow, so this widens the shipped run's scope in the test: the rule under test is
  // that the quest branch reads what the quest grants, both ways.
  const { g, vines, body, runId } = studioThenQuest("firefly-crossing");
  const def = g.QUEST_DEFINITIONS["firefly-crossing"];
  assert.strictEqual(growing(body), false, "the shipped workspace does not grow");
  g.setPlayScope({ kind: "quest", questId: def.id, runId, stages: g.questEnvelope(def),
    palette: def.workspace.paletteId, features: [...def.workspace.controlIds, "grow"] });
  g.renderStage();
  assert.strictEqual(growing(body), true, "a quest granting grow sets body.growing");
  const starters = g.melTrack().notes;    // as renderStage drew them, before anything here redraws
  assert.ok(starters.length > 0, "the quest opens with seeds on its field");
  for (const n of starters) assert.ok(gripOf(vines, n), `its starter seed ${n.id} has a grip`);
});
