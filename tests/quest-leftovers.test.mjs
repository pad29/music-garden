// TUN-151: a quest's rings, friends panel and progress line must not follow the player out of the quest.
//
// The rings are the `landmark` class questMarkLandmarks puts on the dealt stones (field) and the opening beat (drum
// pads); a 10×16 quest field and a 10×16 Studio field share their cells, so nothing rebuilt drops it. The friends
// panel (#questFriendsCard) and the progress line (#questProgress) sit outside #questCard, and only the quest's own
// renderer, which returns outside a quest, ever hid them. Every route out ends in renderStage's package/Studio path.
//
// The fake DOM and boot are tests/helpers/vine-grips-fixtures.mjs (cells and pads keep a real classList), booted with
// `?dev` so the Dev bar's handlers exist. Everything that runs below is the game's own code.

import { test } from "node:test";
import assert from "node:assert";
import { boot, keep } from "./helpers/vine-grips-fixtures.mjs";

const QUEST = "firefly-crossing";   // the quest the owner left: three given stones and an opening beat

function questBoot() {
  const friends = keep({ style: {} }), rows = keep({ textContent: "" });
  const progress = keep({ style: {}, textContent: "" }), devquestclear = keep();
  const t = boot({ questFriendsCard: friends, questFriendsRows: rows, questProgress: progress, devquestclear }, {
    setup: (w) => {
      w.location = { ...w.location, search: "?dev", pathname: "/index.html" };
      w.history = { state: null, replaceState() {} };
    },
  });
  const devpkg = t.g.__document.getElementById("devpkg");
  assert.strictEqual(typeof devpkg.onchange, "function", "?dev installs the Dev bar's package jump");
  assert.strictEqual(typeof devquestclear.onclick, "function", "?dev installs 🧹 Clear quest runs");
  const pick = (id) => { devpkg.value = id; devpkg.onchange({ target: devpkg }); };
  return { ...t, friends, progress, devquestclear, pick };
}

const ringed = (grid) => grid.flatMap((row) => row || []).filter((e) => e && e.classList.contains("landmark"));
const ringedCells = (g) => ringed(g.cells);
const ringedPads = (g) => ringed(g.dcells);

// Home's Begin, from wherever boot left the player, with all three leftovers checked ON in the quest — so a clean
// screen afterwards means the route cleared them, not that the quest never drew them.
function inQuest() {
  const t = questBoot();
  t.g.openHome();
  const begun = t.g.startQuestRun(QUEST);
  assert.strictEqual(begun.ok, true, `${QUEST}: ${begun.code}`);
  assert.ok(t.g.isQuestScope(), "in the quest");
  assert.strictEqual(ringedCells(t.g).length, 3, "the quest rings its three given stones");
  assert.ok(ringedPads(t.g).length > 0, "…and its opening beat on the drum pads");
  assert.strictEqual(t.friends.style.display, "", "the friends panel shows");
  assert.strictEqual(t.progress.style.display, "", "the progress line shows");
  assert.ok(t.progress.textContent, "…with the quest's line in it");
  return { ...t, runId: begun.runId };
}

function assertClean(t, route) {
  assert.strictEqual(t.g.isQuestScope(), false, `${route}: out of the quest`);
  // Counts, not deepStrictEqual(…, []): the game's arrays come from its own vm realm, whose Array is not ours.
  assert.strictEqual(ringedCells(t.g).length, 0, `${route}: no field cell keeps a quest ring`);
  assert.strictEqual(ringedPads(t.g).length, 0, `${route}: no drum pad keeps a quest ring`);
  assert.strictEqual(t.friends.style.display, "none", `${route}: the friends panel is hidden`);
  assert.strictEqual(t.progress.style.display, "none", `${route}: the progress line is hidden`);
  assert.strictEqual(t.progress.textContent, "", `${route}: …and emptied`);
}

// Each route the ticket names, and the other ways the game has out of a quest into the Studio or a level.
// `keepsRun`: leaving must not touch the QuestRun (QUESTS.md) — except Clear quest runs, whose job is to drop it.
const ROUTES = [
  ["Home → STUDIO hex → ▶ Open Studio", (t) => { t.g.leaveQuest(); t.g.openStudio(); }, (g) => g.isStudioScope(), true],
  ["the Dev bar's Studio, straight from the quest", (t) => t.pick("studio"), (g) => g.isStudioScope(), true],
  ["Home → Footsteps", (t) => { t.g.leaveQuest(); t.g.openPkg("footsteps", 0); }, (g) => g.scopeCatalogId() === "footsteps", true],
  ["Home → Two Kinds of Walking", (t) => { t.g.leaveQuest(); t.g.openPkg("two-kinds-of-walking", 0); },
    (g) => g.scopeCatalogId() === "two-kinds-of-walking", true],
  ["the Dev bar's package jump, straight from the quest", (t) => t.pick("footsteps"), (g) => g.scopeCatalogId() === "footsteps", true],
  ["a song carried into the Studio (openStudioWith, the finale's way)",
    (t) => t.g.openStudioWith(t.g.jclone(t.g.QUEST_RUNS[t.runId].versions[t.g.QUEST_RUNS[t.runId].draft].song)),
    (g) => g.isStudioScope(), true],
  ["🧹 Clear quest runs, pressed in the quest", (t) => t.devquestclear.onclick(), (g) => g.isPackageScope(), false],
];

for (const [route, leave, landed, keepsRun] of ROUTES) {
  test(`leaving a quest by ${route} leaves no ring, friends panel or progress line`, () => {
    const t = inQuest();
    const run = JSON.stringify(t.g.QUEST_RUNS[t.runId]);
    leave(t);
    assert.ok(landed(t.g), `${route}: the player landed where the route goes`);
    assertClean(t, route);
    if (keepsRun) assert.strictEqual(JSON.stringify(t.g.QUEST_RUNS[t.runId]), run, `${route}: the QuestRun is untouched`);
    else assert.strictEqual(t.g.QUEST_RUNS[t.runId], undefined, `${route}: the run is gone, as the button says`);
  });
}

test("a Studio edit after a quest draws no ring back", () => {
  const t = inQuest();
  t.g.leaveQuest(); t.g.openStudio();
  const c = [...Array(t.g.COLS).keys()].find((k) => !t.g.grid[0][k]);
  t.g.cellClick(0, c, t.g.cells[0][c]);   // a real edit, repainting the way the game does
  t.g.undoEdit();                          // undo rebuilds and re-decorates through applyStageDecor
  assertClean(t, "Studio, then an edit and an undo");
});

test("re-entering the quest rings its stones and opening beat and shows the panel and line again", () => {
  const t = inQuest();
  t.g.leaveQuest(); t.g.openStudio();
  assertClean(t, "Home → Studio");
  t.g.openHome();
  const back = t.g.enterQuestRun(t.runId);   // the quest card's Resume
  assert.strictEqual(back.ok, true, back.code);
  assert.strictEqual(ringedCells(t.g).length, 3, "the given stones are ringed again");
  assert.ok(ringedPads(t.g).length > 0, "…and the opening beat");
  assert.strictEqual(t.friends.style.display, "", "the friends panel is back");
  assert.strictEqual(t.progress.style.display, "", "the progress line is back");
  assert.ok(t.progress.textContent, "…with its text");
});

test("the cleanup never strips a quest's rings while the player is in the quest", () => {
  const t = inQuest();
  t.g.questClearLeftovers();   // the trap the ticket names: a quest repaint must keep its rings
  assert.strictEqual(ringedCells(t.g).length, 3, "the given stones keep their rings");
  assert.ok(ringedPads(t.g).length > 0, "…and the opening beat");
  assert.strictEqual(t.friends.style.display, "", "the friends panel stays");
  assert.strictEqual(t.progress.style.display, "", "the progress line stays");
});
