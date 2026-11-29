# TUN-144 — Don't carry the Studio's vine grips into a quest

Branch `ao/vine-grips/root` · PR #215

## Check first: confirmed

The ticket was GPT's trace (TUN-137's round-1 PR review), unrun. `tests/vine-grips-quest.test.mjs`'s first test,
run on `main` at `f1a3c99` before any source change: open the Studio (`body.growing` on, grips on its seeds),
`openHome()`, `startQuestRun("firefly-crossing")` — the run starts and the scope is the quest, but `body.growing`
is still **true**, and `renderVines()` draws a grip on each of the quest's three starter seeds, in a quest whose
workspace grants only `drums` and `loop`. Cause as traced: `renderStage()`'s quest branch is its first line and
returns before the `body.growing` toggle near its end.

## Plan (Claude)

- **Fix:** `renderStage()`'s quest branch sets `body.growing` from `canGrow()` as its first statement, before
  `questPaintField()` and `renderVines()`. In a quest, `canGrow()` is `scopeFeatures().has("grow")` — the quest's
  own `workspace.controlIds` — so the class follows what the quest grants; no shipped quest grants `grow`. The
  package/Studio path keeps its toggle where it is. The quest branch stays the first line of `renderStage()`,
  as its comment requires.
- **Files:** `js/level-engine.js` (one line and a comment), `tests/vine-grips-quest.test.mjs` (new).
- **Tests:** Studio → every shipped quest: no `body.growing`, no grip on the quest's seeds; Studio → quest →
  Studio: the Studio draws grips again; Studio → quest → `two-kinds-of-walking` level 1: grips; a quest scope
  that grants `grow` (the shipped run with its features widened in the test, not a shipped quest — letting a
  quest grant vines is out of scope): `body.growing` and grips.
- **Not touched:** TUN-142, TUN-136; `body.stamping` (TUN-137) and the Scoop are their own paths.

## Owner's decisions

None needed: the ticket's *Decisions already made* (vines are Studio-only outside `two-kinds-of-walking`,
EDITOR-DESIGN §17) settles the rule.

## PR review

### Round 1 (`gpt-6.2-astra`, `ask.sh fresh read-only`) — on `7541086`: Changes requested (one Medium, one Low; both tests)

<details><summary>GPT's review, verbatim</summary>

**Changes requested** on `754108680de6ecb3cf4cc15e8785b42acc973394`. The production fix closes the player-visible leak. Two regression tests can still pass when the player sees the wrong result.

1. **Medium — Check the starter grip before the test redraws it.** *One Long Step* opens with one seed already planted. I suppressed the package’s final `renderVines()` in memory. The level opened with `body.growing` true, one seed, and zero grips. Then `plantAndDraw()` redrew the field and the existing assertion passed. **Required test:** immediately after `openPkg("two-kinds-of-walking", 0)`, assert that the starter seed has a grip with its note ID. The synthetic grow-grant test should likewise inspect the quest’s starter grips immediately after `renderStage()`. [Package assertion](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-71/tests/vine-grips-quest.test.mjs:63) · [Quest grant assertion](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-71/tests/vine-grips-quest.test.mjs:77)

2. **Low — Exercise an actual quest edit.** `plantAndDraw()` calls `modelSetCell()`, `reproject()`, and `renderVines()` itself. If the first player click restored `body.growing` in `cellClick()` or `setCell()`, this test would stay green. Its `notes.length > 0` assertion also passes on the three starter notes alone. **Required test:** in each shipped quest, verify the target cell is empty, call `cellClick()` on it, and assert that the note count increased by one, `body.growing` is still false, and there are zero grips. Let the click perform its own repaint. I exercised that case on this head. Both quests went from three notes to four with zero grips. [Edit helper](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-71/tests/vine-grips-quest.test.mjs:17) · [Post-edit assertions](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-71/tests/vine-grips-quest.test.mjs:42)

Begin, replay, resume, and Home’s retry action all reach the new toggle through `enterQuestRun()` and `renderLevel()`, including entry from a package or shared-song Studio. Phase advance and path switching repaint within the existing scope. Neither writes `body.growing`. A pending cloud song also checks the load token and Studio scope before applying. I found no second path that restores the class. [Quest entry](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-71/js/quest-run.js:420) · [Phase advance and path switching](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-71/js/quest-run.js:453) · [Shared-song guard](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-71/js/boot.js:56)

The class change hides Grow and Trim, and G/T separately check `canGrow()`. Calling the hidden Grow button’s handler programmatically did lengthen a quest note in the fixture. I found no player input that reaches that handler while the group is hidden. A stranded Studio drag is the separate TUN-142 issue. [Button visibility](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-71/index.html:294) · [Keyboard gate](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-71/js/playback.js:478) · [Button handlers](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-71/js/editing.js:114)

Syntax and all 17 focused tests passed. I did not run the full suite or a browser check. No files changed.

</details>

**My answers** — both agreed, both added in `tests/vine-grips-quest.test.mjs`:

1. **Medium — check the starter grip before a redraw: agreed.** The package test now asserts, straight after
   `openPkg("two-kinds-of-walking", 0)`, that each starter seed has a grip carrying its note ID; the grow-granting
   quest test does the same straight after `renderStage()`, and no longer plants or redraws. Mutation: with the
   package path's own `renderVines()` commented out, the package test now fails (it passed before).
2. **Low — a real quest edit: agreed.** In each shipped quest the test now finds an empty top-row square,
   `cellClick()`s it, and asserts one more note, `body.growing` still off and zero grips, with the click's own
   repaint.

No source change. GPT also noted, without raising it as a finding, that the hidden Grow button's handler, called
programmatically, lengthens a quest note, and that no player input reaches it while `#growgroup` is hidden; left
as is (the button's group shows only under `body.growing`, which this PR now clears in a quest).

**Re-review skipped** (the owner's delegation, 2026-11-29: a round with only Medium/Low findings is fixed
without a re-review unless the fix changes behaviour beyond what GPT asked — these are test-only).
