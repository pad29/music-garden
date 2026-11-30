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

## PR review

### Round 1 (`gpt-6.2-astra`, `ask.sh fresh read-only`) — on `75f9526`: Changes requested (one High, two Medium, two Low; five missing tests)

<details><summary>GPT's review, verbatim</summary>

**CHANGES REQUESTED** on `75f95269f12c1786fa9857860ca6c28312ae5165`.

1. **High — A failed “Clear quest runs” leaves package logic under a live quest screen.** The handler calls `restoreLastPackage()` before attempting the storage write. If the write fails, it returns before `renderLevel()`. All three leftovers remain visible, quest buttons now refuse actions as `wrong-scope`, and subsequent edits bypass quest persistence. This is reachable in `?dev` if browser storage becomes unwritable after the run starts. Move `restoreLastPackage()` after the successful write and before replacing `QUEST_RUNS`. A failed clear should leave the player in the same playable quest. [js/boot.js:90](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-75/js/boot.js:90)

2. **Medium — The quest finale can cover the Studio after a successful exit.** `#questfinale` is outside `#questCard`. Its own exit buttons dismiss it, but the common cleanup leaves it displayed. In `?dev`, a keyboard player can Tab to the package selector behind the finale and select Studio. There is also an ordinary route: request a cloud melody while the quest is ready to offer, close Melodies while the request is pending, then offer the quest. When the load resolves, `loadSong()` opens the Studio with the finale still on top. Dismiss `#questfinale` on the successful non-quest render. Keep the existing name-commit behavior on the finale’s own exits and preserve the overlay when Studio entry is refused. [js/quest-shell.js:323](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-75/js/quest-shell.js:323) · [js/save-share.js:254](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-75/js/save-share.js:254)

3. **Medium — The resume test can pass with Home still covering the quest.** The test opens Home and calls `enterQuestRun()` directly. The actual Resume button calls `leaveHome()` first. The test never observes the overlay, accepts any three ringed cells and any one ringed pad, and accepts any nonempty progress text. A player could see the map, an incomplete opening beat, or an empty friends panel while those assertions pass. Exercise the rendered Home action and check the visible quest against the saved deal. [tests/quest-leftovers.test.mjs:103](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-75/tests/quest-leftovers.test.mjs:103) · [js/home.js:40](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-75/js/home.js:40)

4. **Low — Undo can erase the evidence of a bad first Studio edit.** The first cleanliness assertion comes after `undoEdit()`, which rebuilds both grids. A ring drawn by the click can disappear during that rebuild. The test also passes if the click and undo both do nothing. Verify the note and the screen immediately after each action. [tests/quest-leftovers.test.mjs:94](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-75/tests/quest-leftovers.test.mjs:94)

5. **Low — The persistence assertion observes only the in-memory run.** An accidental cleanup write that erased `questRuns` from storage would pass every `keepsRun` comparison. The player would discover the loss on reload. Record store writes around the cleanup itself, since package entry legitimately saves package progress. [tests/quest-leftovers.test.mjs:85](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-75/tests/quest-leftovers.test.mjs:85)

For the three named leftovers, successful Studio and package entries reach the cleanup. The quest branch remains first, the helper returns in quest scope, and its current body writes only to the DOM. I found no later package render that restores those elements. Undo re-rings only in quest scope, `resetTransient()` clears the comparison buttons, and the destination replaces the status text. Home alone keeps the quest active so Close can return to it. Sign-out also keeps the scope. A successful cloud profile restore renders the package, and reload and shared-link boot start with fresh markup. I found no conflict with the `AGENTS.md` hard invariants. This was a read-only source review. I did not execute the PR, its tests, or a browser session.

### Missing tests

1. Make the `questRuns` write fail after entering Firefly, then press the real Clear button. Verify the same run, scope, rings, friends and progress remain. Restore writes and verify the next edit persists to that run.
2. Show a completed quest’s finale, then change scope through the Dev selector or a deferred cloud melody load. Assert the destination is active and `#questfinale` is hidden before pressing either finale button.
3. Use the actual Home controls for Begin and Resume. Include Home → Close while the quest is active. Check that Home is dismissed, the ringed coordinates exactly match `setup.waypoints` and `setup.fragment.hits`, the friends are rendered, and the original progress line returns.
4. In Studio after Firefly, click an empty cell. Verify the note was added and all three leftovers are absent immediately. Undo, verify the note was removed, and check the screen again.
5. Record every `Store.set` call during `questClearLeftovers()` outside quest scope and assert zero calls. On an ordinary exit, also compare the persisted `questRuns` record before and after navigation.

</details>

**My answers** (all agreed; fixed in the commit that records this round):

1. **High — failed Clear quest runs:** agreed. `restoreLastPackage()` now runs after `saveQuestRuns` succeeds, before
   `QUEST_RUNS` is replaced (`js/boot.js`, the `?dev` block). On severity: only reachable in `?dev` with unwritable
   storage, so a player never meets it; the fix is one moved line either way. Test: Clear with `questRuns` writes
   refused → same run, scope, exact rings, panel and line; then a click reaches the stored run.
2. **Medium — finale over the destination:** agreed. `questClearLeftovers()` also hides `#questfinale`. The finale's
   own exits still commit the typed name first (`questFinaleLeave`, unchanged); a refused Studio entry never reaches
   `renderStage`, so it keeps the overlay. Choice: a name typed but not committed when another route takes the player
   away is dropped with the finale (committing it from outside the quest scope would be refused anyway). Test: a
   finale shown by hand (completing the run in the harness would test the quest, not this seam), then the Dev bar's
   Studio, and `loadSong` — the late cloud load's landing; `loadSong` is also a route of its own now.
3. **Medium — resume test:** agreed. Begin and Continue are pressed through Home's rendered quest card (via
   `#questhome`), Home's overlay is checked closed, the rings must match `setup.waypoints` and `setup.fragment.hits`
   exactly, and the progress line must be the original text. Added Home → Close from inside the quest.
4. **Low — edit/undo evidence:** agreed. The note count and the screen are checked after the click and again after
   the undo.
5. **Low — storage:** agreed. Every route that keeps the run also compares the stored `questRuns` record before and
   after; `Store.set` is recorded around `questClearLeftovers()` outside a quest: zero writes.

Missing tests 1–5: all added, as above. Each of the two code fixes was reverted to `75f9526` alone: its test (and only
it) fails. `tests/quest-leftovers.test.mjs`: 14/14; related suites 550/550.

### Round 2 (`gpt-6.2-astra`, `ask.sh fresh read-only`) — on `ca5d22a`: Changes requested (one Medium, three Low; all test coverage)

<details><summary>GPT's review, verbatim</summary>

**CHANGES REQUESTED** on `ca5d22ab2e654b61eb16fd280b160be4bebcdea9`.

The runtime fixes look correct. A failed Clear returns before changing scope or replacing `QUEST_RUNS`. The quest branch remains the first executable branch in `renderStage()`, and the cleanup only changes the DOM. I found no path where the finale should survive a non-quest render. Home → Close stays in quest scope, and a refused Studio entry returns before rendering. The finale’s own exit buttons still commit the typed name. The remaining findings concern regression coverage.

1. **Medium — Continue can pass with an empty friends panel or a different deal.** The fixture discards every child appended to `#questFriendsRows`, and `assertQuestShown()` checks only the card’s `display`. It also derives the expected rings from the live run *after* Continue. A player could return to a blank card or a newly dealt, consistently ringed board. Record the rendered friend rows and capture the expected coordinates from the stored run before leaving. [tests/quest-leftovers.test.mjs:25](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-75/tests/quest-leftovers.test.mjs:25) · [tests/quest-leftovers.test.mjs:68](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-75/tests/quest-leftovers.test.mjs:68)

2. **Low — The failed-Clear test accepts a lost edit.** Any change to the serialized run satisfies the last assertion. An `editRev` increment with the old song would pass, and the planted note would disappear on reload. Compare the run before and immediately after the refused Clear, then verify the clicked pitch and column in the persisted draft. [tests/quest-leftovers.test.mjs:157](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-75/tests/quest-leftovers.test.mjs:157)

3. **Low — The storage spy misses the cleanup that actually removes the quest UI.** `openStudio()` has already cleared the screen when the spy starts. A write conditional on finding visible quest UI would escape it. The route check also compares only `runs[runId]`, so losing completion history while retaining that run would pass. Instrument the helper during the actual exit and compare the full persisted `questRuns` record across it. [tests/quest-leftovers.test.mjs:63](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-75/tests/quest-leftovers.test.mjs:63) · [tests/quest-leftovers.test.mjs:202](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-75/tests/quest-leftovers.test.mjs:202)

4. **Low — The finale test never starts from the state it claims to clear.** It assigns `display = ""` in an active quest. The real finale opens with `display = "flex"` on a completed run with an artifact. A cleanup that handled only the fixture’s display value would pass while the real overlay still covered Studio. The existing `completed()` fixture and `questShowFinale()` provide that starting state without duplicating the quest walkthrough. [tests/quest-leftovers.test.mjs:145](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-75/tests/quest-leftovers.test.mjs:145) · [tests/signin-song-load.test.mjs:181](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-75/tests/signin-song-load.test.mjs:181)

### Missing tests

1. After Home → Studio → Continue, assert that Flutter and Hopper each have a rendered row and that the ringed cells and pads match the **pre-exit** stored deal. On the outbound Home → Studio and Home → package routes, also assert that Home closed so the destination is visible.
2. On a refused Clear, assert that the complete run is unchanged. After restoring writes and planting a note, read the saved draft and assert that it contains that note.
3. On an ordinary exit, count every `Store.set` call made inside the first cleanup while quest UI is still present. Assert zero calls and an unchanged full `questRuns` record.
4. Show a completed run’s finale through `questShowFinale()`, verify it is visible, then take the Dev Studio and `loadSong()` exits. Verify Studio is active and the finale is hidden.

Read-only source review. I did not execute the PR, its tests, or a browser session.

</details>

**My answers** (all agreed, one in part; test-only, in the commit that records this round):

1. **Medium — Continue with an empty panel or a different deal:** agreed. `#questFriendsRows` and `#questFriendsTitle`
   now record what is rendered; Begin must show "Flutter & Hopper" with two rows, and Continue the same title, rows,
   line, and exactly the stones and opening beat read from the **stored** run at Begin. Home must be closed both
   ways: every route's clean check also asserts Home is not covering the destination.
2. **Low — failed Clear accepts a lost edit:** agreed. The whole run, in memory and in storage, is compared across
   the refused Clear; after the click, the saved draft's tracks must equal the field's.
3. **Low — storage spy:** agreed in part. Every route now records each `Store.set` across the real exit, the cleanup
   included, and asserts no `questRuns` write and the whole stored `questRuns` record (runs and history) unchanged. I
   did not isolate the writes made inside the first cleanup call: the harness exposes the game's functions as
   read-only bindings, so `renderStage`'s call cannot be wrapped, and package entry legitimately writes progress in
   the same exit. The key-level assertion over the whole exit is a superset for what the player could lose; the
   direct zero-writes check on the helper stays.
4. **Low — the finale test's starting state:** agreed. It now completes a run through `completed()`
   (`tests/helpers/quest-e6-fixtures.mjs`), shows the finale with `questShowFinale()` (`display: "flex"`), then takes
   the Dev bar's Studio and `loadSong()`.

Missing tests 1, 2 and 4 added; 3 as in answer 3. No runtime change, so **no round 3** (today's terms: only Medium
and Low, and the fixes change no behaviour). Reverting either round-1 code fix alone still fails exactly its test.
`tests/quest-leftovers.test.mjs`: 14/14.
