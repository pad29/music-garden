# TUN-144 — Don't carry the Studio's vine grips into a quest

Branch `ao/vine-grips/root`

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

(pending)
