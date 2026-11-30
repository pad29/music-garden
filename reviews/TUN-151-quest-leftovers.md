# TUN-151 — Leave a quest's rings, friends panel and progress line behind when the player goes to the Studio or a level

Branch `ao/quest-leftovers/root`

## Plan (Claude)

- **Fix:** every route out of a quest — Home → Studio (`openStudio`), the Dev bar's Studio (`openStudio` straight
  from the quest), Home → a package level (`openPkg`), and 🧹 Clear quest runs (`restoreLastPackage` →
  `renderLevel`) — ends in `renderStage()`'s package/Studio path, the block that already shows `#levelCard` and
  hides `#questCard`. That block also calls a new `questClearLeftovers()` (in `js/quest-shell.js`, beside the
  renderers it undoes): `questMarkLandmarks(null, null)` strips every `landmark` ring from the field and the drum
  pads and adds none; `questRenderVoices(null)` hides `#questFriendsCard` and empties its rows; `#questProgress`
  is hidden and its text cleared. It returns at once in a quest scope (the ticket's trap: a quest repaint
  re-rings through `applyStageDecor`, and a cleanup there would strip the rings mid-quest) — the quest branch
  already returns before the block, so this is a belt. It writes nothing to `QUEST_RUNS` or the store.
  `renderStage()`'s quest branch stays its first line.
- **Test access:** `js/drums.js` declares `dcells` after `drumG` on one line, and the harness's scanner stops
  at the first `;`, so the tests cannot reach the drum pads. The declaration moves to its own line (no
  behaviour change).
- **Files:** `js/level-engine.js` (one call), `js/quest-shell.js` (the helper), `js/drums.js` (the declaration
  split), `tests/quest-leftovers.test.mjs` (new).
- **Tests** (on `tests/helpers/vine-grips-fixtures.mjs`'s `boot()` with recording `#questFriendsCard`,
  `#questFriendsRows` and `#questProgress`; *The Firefly Crossing*): a precondition that the quest rings its
  given stones and opening beat and shows both elements; then each route — Home → Studio, the Dev bar's
  Studio (`#devpkg`, booted with `?dev`), Home → `footsteps`, Home → `two-kinds-of-walking`, and the
  🧹 Clear quest runs button pressed in the quest — leaves no ringed cell or drum pad, both elements hidden
  and the progress text empty; re-entering the run (`enterQuestRun`) rings and shows them again; the run is
  unchanged by leaving.
- **Not touched:** the quest shell's design and copy, TUN-142, TUN-127.

## Build

As planned, with two more routes found on the way and tested: the Dev bar's package jump straight from the
quest, and `openStudioWith` (the finale's *Open in Studio*). Plus: a Studio edit and undo after the quest
draw no ring back (undo re-decorates through `applyStageDecor`). `boot()` in the fixtures takes an optional
`setup(window)`, for the `?dev` location.

**Fails on `main` (`0792516`):** every route test, the edit/undo test and the re-entry test (its "after the
Studio" check); the quest preconditions pass there, so each test sees the quest draw all three first.

**Mutation audit (Claude, by hand):** no call in `renderStage` → 9 of 10 fail; no ring strip → 7 fail
(`openStudioWith` and edit/undo rebuild the field anyway, so they catch only the panel and line); no
friends-panel hide → 9; progress hidden but text kept → 9; text cleared but shown → 9; no quest guard → the
mid-quest test fails.

## Owner's decisions

None needed: the ticket's *Decisions already made* (§17's quarantine, in the other direction; leaving keeps the
QuestRun whole) settle the rule.
