// TUN-151: a quest's rings, friends panel and progress line must not follow the player out of the quest.
//
// The rings are the `landmark` class questMarkLandmarks puts on the dealt stones (field) and the opening beat (drum
// pads); a 10×16 quest field and a 10×16 Studio field share their cells, so nothing rebuilt drops it. The friends
// panel (#questFriendsCard) and the progress line (#questProgress) sit outside #questCard, and only the quest's own
// renderer, which returns outside a quest, ever hid them. Every route out ends in renderStage's package/Studio path.
//
// The fake DOM and boot are tests/helpers/vine-grips-fixtures.mjs (cells and pads keep a real classList), booted with
// `?dev` so the Dev bar's handlers exist. Home's quest card is pressed through its real buttons. Everything that runs
// below is the game's own code.

import { test } from "node:test";
import assert from "node:assert";
import { boot, keep } from "./helpers/vine-grips-fixtures.mjs";
import { completed, clone } from "./helpers/quest-e6-fixtures.mjs";

const QUEST = "firefly-crossing";   // the quest the owner left: three given stones and an opening beat

// #questhome and #questFriendsRows: their renderers empty them (textContent = "") and appends its lines and buttons.
function homeBox() {
  const kids = [];
  return keep({ kids, get textContent() { return ""; }, set textContent(v) { kids.length = 0; }, appendChild(k) { kids.push(k); return k; } });
}

function questBoot() {
  const friends = keep({ style: {} }), rows = homeBox(), friendsTitle = keep({ textContent: "" });
  const progress = keep({ style: {}, textContent: "" }), finale = keep({ style: { display: "none" } });
  const homeoverlay = keep({ style: { display: "none" } }), questhome = homeBox();
  const devquestclear = keep(), devquestunlock = keep(), homeclose = keep();
  const t = boot({ questFriendsCard: friends, questFriendsRows: rows, questFriendsTitle: friendsTitle, questProgress: progress, questfinale: finale,
    homeoverlay, questhome, homeclose, devquestclear, devquestunlock }, {
    setup: (w) => {
      w.location = { ...w.location, search: "?dev", pathname: "/index.html" };
      w.history = { state: null, replaceState() {} };
    },
  });
  const devpkg = t.g.__document.getElementById("devpkg");
  assert.strictEqual(typeof devpkg.onchange, "function", "?dev installs the Dev bar's package jump");
  assert.strictEqual(typeof devquestclear.onclick, "function", "?dev installs 🧹 Clear quest runs");
  const pick = (id) => { devpkg.value = id; devpkg.onchange({ target: devpkg }); };
  devquestunlock.onclick();   // 🗝️ Unlock quests, so Home deals the quest card
  return { ...t, friends, rows, friendsTitle, progress, finale, homeoverlay, questhome, homeclose, devquestclear, pick };
}

// Home's quest card, opened and pressed the way the player does: its first button is the card's own action.
function pressHomeCard(t, label) {
  t.g.openHome();
  assert.strictEqual(t.homeoverlay.style.display, "flex", "Home is open");
  // By its label: the fixture's divs answer any unset property (onclick included) with a no-op function.
  const b = t.questhome.kids.find((k) => k.textContent === label);
  assert.ok(b, `Home's quest card offers ${label} (it shows: ${t.questhome.kids.map((k) => k.textContent).join(" | ")})`);
  b.onclick();
  assert.strictEqual(t.homeoverlay.style.display, "none", `${label} closed Home`);
}

const coords = (grid) => grid.flatMap((row, r) => (row || []).map((e, c) => (e && e.classList.contains("landmark") ? `${r},${c}` : null)))
  .filter(Boolean).sort();
const ringedCells = (g) => coords(g.cells);
const ringedPads = (g) => coords(g.dcells);
const dealt = (run) => ({
  cells: run.setup.waypoints.map((p) => `${p.row},${p.col}`).sort(),
  pads: run.setup.fragment.hits.map((h) => `${h.lane},${h.c}`).sort(),
});
const storedRun = (g, runId) => JSON.stringify((g.Store.get("questRuns", null) || { runs: {} }).runs[runId]);
const storedRuns = (g) => JSON.stringify(g.Store.get("questRuns", null));   // the whole record: runs AND history
const friendRows = (t) => t.rows.kids.filter((k) => k.className === "qvoice").length;

// The quest as the player sees it: exactly the stones and opening beat dealt BEFORE leaving (read from the stored run
// at Begin, so a fresh deal on the way back fails), the same friends' title and rows, and the same line.
function assertQuestShown(t, runId, expect, when) {
  assert.ok(t.g.isQuestScope() && t.g.activeScope.runId === runId, `${when}: in this run`);
  assert.strictEqual(t.homeoverlay.style.display, "none", `${when}: Home is not covering the quest`);
  const d = expect.deal;
  // Joined strings, not deepStrictEqual on arrays: the game's arrays come from its own vm realm.
  assert.strictEqual(ringedCells(t.g).join(" "), d.cells.join(" "), `${when}: exactly the dealt stones are ringed`);
  assert.strictEqual(ringedPads(t.g).join(" "), d.pads.join(" "), `${when}: exactly the opening beat is ringed`);
  assert.strictEqual(t.friends.style.display, "", `${when}: the friends panel shows`);
  assert.strictEqual(t.friendsTitle.textContent, expect.title, `${when}: the same friends`);
  assert.strictEqual(friendRows(t), expect.rows, `${when}: a row for each friend`);
  assert.strictEqual(t.progress.style.display, "", `${when}: the progress line shows`);
  assert.strictEqual(t.progress.textContent, expect.line, `${when}: the same progress line`);
}

// Home's Begin, with all three leftovers checked ON in the quest — so a clean screen afterwards means the route
// cleared them, not that the quest never drew them.
function inQuest() {
  const t = questBoot();
  pressHomeCard(t, "Begin quest");
  const runId = t.g.activeScope && t.g.activeScope.runId;
  assert.ok(runId && t.g.QUEST_RUNS[runId] && t.g.QUEST_RUNS[runId].questId === QUEST, `Begin started ${QUEST}`);
  const deal = dealt(JSON.parse(storedRun(t.g, runId)));
  assert.ok(deal.cells.length === 3 && deal.pads.length > 0, "the stored run was dealt three stones and an opening beat");
  assert.ok(t.progress.textContent, "the progress line has the quest's words");
  assert.strictEqual(t.friendsTitle.textContent, "Flutter & Hopper", "the quest's two friends");
  assert.strictEqual(friendRows(t), 2, "…each with a row");
  const expect = { deal, line: t.progress.textContent, title: t.friendsTitle.textContent, rows: friendRows(t) };
  assertQuestShown(t, runId, expect, "after Begin");
  return { ...t, runId, expect };
}

function assertClean(t, route) {
  assert.strictEqual(t.g.isQuestScope(), false, `${route}: out of the quest`);
  assert.strictEqual(ringedCells(t.g).length, 0, `${route}: no field cell keeps a quest ring`);
  assert.strictEqual(ringedPads(t.g).length, 0, `${route}: no drum pad keeps a quest ring`);
  assert.strictEqual(t.friends.style.display, "none", `${route}: the friends panel is hidden`);
  assert.strictEqual(t.progress.style.display, "none", `${route}: the progress line is hidden`);
  assert.strictEqual(t.progress.textContent, "", `${route}: …and emptied`);
  assert.strictEqual(t.finale.style.display, "none", `${route}: no finale over the destination`);
  assert.strictEqual(t.homeoverlay.style.display, "none", `${route}: Home closed, so the destination is what shows`);
}

const draftSong = (t) => t.g.jclone(t.g.QUEST_RUNS[t.runId].versions[t.g.QUEST_RUNS[t.runId].draft].song);

// Each route the ticket names, and the other ways the game has out of a quest into the Studio or a level.
// `keepsRun`: leaving must not touch the QuestRun, in memory or in storage (QUESTS.md) — except Clear quest runs,
// whose job is to drop it.
const ROUTES = [
  ["Home → STUDIO hex → ▶ Open Studio", (t) => { t.g.leaveQuest(); t.g.openStudio(); }, (g) => g.isStudioScope(), true],
  ["the Dev bar's Studio, straight from the quest", (t) => t.pick("studio"), (g) => g.isStudioScope(), true],
  ["Home → Footsteps", (t) => { t.g.leaveQuest(); t.g.openPkg("footsteps", 0); }, (g) => g.scopeCatalogId() === "footsteps", true],
  ["Home → Two Kinds of Walking", (t) => { t.g.leaveQuest(); t.g.openPkg("two-kinds-of-walking", 0); },
    (g) => g.scopeCatalogId() === "two-kinds-of-walking", true],
  ["the Dev bar's package jump, straight from the quest", (t) => t.pick("footsteps"), (g) => g.scopeCatalogId() === "footsteps", true],
  ["a song carried into the Studio (openStudioWith, the finale's way)", (t) => t.g.openStudioWith(draftSong(t)),
    (g) => g.isStudioScope(), true],
  ["a melody loaded into the Studio (loadSong, the Melodies list's ▶ Load)", (t) => t.g.loadSong(draftSong(t)),
    (g) => g.isStudioScope(), true],
  ["🧹 Clear quest runs, pressed in the quest", (t) => t.devquestclear.onclick(), (g) => g.isPackageScope(), false],
];

for (const [route, leave, landed, keepsRun] of ROUTES) {
  test(`leaving a quest by ${route} leaves no ring, friends panel or progress line`, () => {
    const t = inQuest();
    t.g.tempoEl.value = 96; t.g.tempoEl.oninput(); t.g.tempoEl.value = 108;   // the player's own 96, the draft's 108 (TUN-166)
    const run = JSON.stringify(t.g.QUEST_RUNS[t.runId]), stored = storedRuns(t.g);
    assert.ok(storedRun(t.g, t.runId), "the run is in storage before leaving");
    // Every write the exit makes, the cleanup included (package entry legitimately saves progress: the key is what counts).
    const realSet = t.g.Store.set, writes = [];
    t.g.Store.set = (k, v) => { writes.push(k); return realSet.call(t.g.Store, k, v); };
    try { leave(t); } finally { t.g.Store.set = realSet; }
    assert.ok(landed(t.g), `${route}: the player landed where the route goes`);
    assertClean(t, route);
    // A level or an empty Studio plays at the player's own tempo; a song carried in brings its own.
    assert.strictEqual(+t.g.tempoEl.value, /song|melody/.test(route) ? 108 : 96, `${route}: the tempo`);
    if (keepsRun) {
      assert.strictEqual(JSON.stringify(t.g.QUEST_RUNS[t.runId]), run, `${route}: the QuestRun is untouched`);
      assert.ok(!writes.includes("questRuns"), `${route}: nothing on the way out wrote questRuns (wrote: ${writes.join(", ")})`);
      assert.strictEqual(storedRuns(t.g), stored, `${route}: …and the stored record, runs and history, is unchanged`);
    } else {
      assert.strictEqual(t.g.QUEST_RUNS[t.runId], undefined, `${route}: the run is gone, as the button says`);
    }
  });
}

test("a real finale still up when the player is taken elsewhere does not stay over the destination", (t) => {
  // The finale's own buttons hide it; these two routes do not go through them. A run completed through the quest's own
  // actions (tests/helpers/quest-e6-fixtures.mjs), its finale shown the way the Offer button shows it.
  for (const [route, leave] of [
    ["the Dev bar's Studio", (f) => { const p = f.g.__document.getElementById("devpkg"); p.value = "studio"; p.onchange({ target: p }); }],
    ["a cloud melody landing late (loadSong)", (f) => f.g.loadSong(clone(f.run().versions[f.run().artifact.versionId].song))],
  ]) {
    const els = { questfinale: keep({ style: { display: "none" } }), questFriendsCard: keep({ style: {} }),
      questProgress: keep({ style: {}, textContent: "" }) };
    const f = completed(t, undefined, { elements: els, setup: (w) => {
      w.location = { ...w.location, search: "?dev", pathname: "/index.html" };
      w.history = { state: null, replaceState() {} };
    } });
    assert.strictEqual(f.g.questShowFinale(f.id), true, `${route}: the finale, shown as Offer shows it`);
    assert.strictEqual(els.questfinale.style.display, "flex", `${route}: the finale is up`);
    leave(f);
    assert.strictEqual(f.g.isStudioScope(), true, `${route}: in the Studio`);
    assert.strictEqual(els.questfinale.style.display, "none", `${route}: the finale is gone from over it`);
    assert.strictEqual(els.questFriendsCard.style.display, "none", `${route}: …with the friends panel`);
    assert.strictEqual(els.questProgress.style.display, "none", `${route}: …and the progress line`);
  }
});

test("a 🧹 Clear quest runs that cannot write leaves the player in the same quest, and the quest still saves", () => {
  const t = inQuest();
  t.g.tempoEl.value = 96; t.g.tempoEl.oninput(); t.g.tempoEl.value = 108;   // the player's own 96, the draft's 108
  const run = JSON.stringify(t.g.QUEST_RUNS[t.runId]), stored = storedRuns(t.g);
  const realSet = t.g.Store.set;
  t.g.Store.set = (k, v) => (k === "questRuns" ? false : realSet.call(t.g.Store, k, v));
  try { t.devquestclear.onclick(); } finally { t.g.Store.set = realSet; }
  assert.strictEqual(JSON.stringify(t.g.QUEST_RUNS[t.runId]), run, "the whole run is unchanged in memory");
  assert.strictEqual(storedRuns(t.g), stored, "…and in storage");
  assertQuestShown(t, t.runId, t.expect, "after a failed clear");
  assert.strictEqual(+t.g.tempoEl.value, 108, "the draft's tempo stays with it"); assert.strictEqual(t.g.playerTempo(), 96);
  // …and the quest still persists: the player's next note is in the saved draft.
  const notes = t.g.melTrack().notes.length, tracksBefore = JSON.stringify(t.g.currentSong().tracks);
  const c = [...Array(t.g.COLS).keys()].find((k) => !t.g.grid[0][k]);
  t.g.cellClick(0, c, t.g.cells[0][c]);
  assert.strictEqual(t.g.melTrack().notes.length, notes + 1, "the click planted a seed in the quest");
  const saved = JSON.parse(storedRun(t.g, t.runId)), tracksNow = JSON.stringify(t.g.currentSong().tracks);
  assert.notStrictEqual(tracksNow, tracksBefore, "the field changed");
  assert.strictEqual(JSON.stringify(saved.versions[saved.draft].song.tracks), tracksNow, "the saved draft holds the new note");
});

test("a Studio edit after a quest draws no ring back, nor does its undo", () => {
  const t = inQuest();
  t.g.leaveQuest(); t.g.openStudio();
  assertClean(t, "Home → Studio");
  const notes = t.g.melTrack().notes.length;
  const c = [...Array(t.g.COLS).keys()].find((k) => !t.g.grid[0][k]);
  t.g.cellClick(0, c, t.g.cells[0][c]);   // a real edit, repainting the way the game does
  assert.strictEqual(t.g.melTrack().notes.length, notes + 1, "the click planted a seed");
  assertClean(t, "Studio, after an edit");
  t.g.undoEdit();                          // undo rebuilds and re-decorates through applyStageDecor
  assert.strictEqual(t.g.melTrack().notes.length, notes, "the undo took it back");
  assertClean(t, "Studio, after its undo");
});

test("Home's Continue brings the quest back exactly: the dealt rings, the friends and the same progress line", () => {
  const t = inQuest();
  t.g.leaveQuest(); t.g.openStudio();
  assertClean(t, "Home → Studio");
  pressHomeCard(t, "Continue");
  assertQuestShown(t, t.runId, t.expect, "after Continue");
});

test("Home opened and closed from inside the quest keeps the quest on screen", () => {
  const t = inQuest();
  t.g.openHome();
  assert.strictEqual(t.homeoverlay.style.display, "flex", "Home is open over the quest");
  t.homeclose.onclick();
  assert.strictEqual(t.homeoverlay.style.display, "none", "Close shut Home");
  assertQuestShown(t, t.runId, t.expect, "after Home → Close");
});

test("the cleanup never strips a quest's rings while the player is in the quest, and never writes storage", () => {
  const t = inQuest();
  t.g.questClearLeftovers();   // the trap the ticket names: a quest repaint must keep its rings
  assertQuestShown(t, t.runId, t.expect, "the cleanup called mid-quest");
  t.g.leaveQuest(); t.g.openStudio();
  const realSet = t.g.Store.set, writes = [];
  t.g.Store.set = (k, v) => { writes.push(k); return realSet.call(t.g.Store, k, v); };
  try { t.g.questClearLeftovers(); } finally { t.g.Store.set = realSet; }
  assert.strictEqual(writes.length, 0, `the cleanup wrote nothing (wrote: ${writes.join(", ")})`);
});
