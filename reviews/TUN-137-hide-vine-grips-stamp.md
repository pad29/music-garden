# TUN-137 — Hide vine grips while a Toolbox stamp is armed

Branch `ao/vine-grips-stamp/root` · Size S · AO session `music-garden-65` · follow-up to TUN-16
(`reviews/TUN-16-hide-vine-grips.md`)

## Plan (Claude)

- **Approach.** `renderVines()` (`js/grid.js`) draws a grip only when
  `body.growing && !trayMode && !activeTool && !choiceUp()`: TUN-16's condition plus the stamp. Still not
  `growOn()` itself (a `const` in `js/editing.js`, which loads after `grid.js`), and the drag path is not
  touched: `growOn()` already refuses a press under a stamp.
- **The re-render.** Arming or dropping a stamp never re-rendered the vines (`toggleStamp` and the Esc ladder
  called `renderBag()` only). New `setActiveTool(t)` in `js/editing.js` is now the one way `activeTool` changes:
  it sets it, calls `renderBag()`, and re-renders the vines **unless a pull is live** (§16 2c: a re-render
  mid-drag destroys the grip holding pointer capture). `endPull()` already re-renders on release, so a stamp
  armed or dropped mid-pull is caught up then. All five sites use it: `toggleStamp` (the chip), the Esc
  ladder's step 5, 🔨 Fuse's "drop any picked tool first", `enterTray()` and `resetTransient()` (level change).
- **Mid-pull.** A pull cannot *start* under a stamp (`growOn()`), but a stamp can be armed during one (Enter
  on a focused chip). Then the pull carries on and commits its one grow; the release hides the grips. Dropping
  a stamp mid-pull (Esc, Fuse) likewise leaves the grip attached; the release brings the grips back.
- **The press on a seed's right edge** (Open questions): `#vines` is `pointer-events:none` apart from its
  grips, so with no grip drawn the press reaches the cell and stamps — the intended effect the ticket names.
- **Untouched:** stems and `.tsel`; 🌿 Grow / ✂ Trim gate on `canGrow()` / `body.growing` only.
- **Tests.** TUN-16's fake DOM and `boot()` move to `tests/helpers/vine-grips-fixtures.mjs` (with `#craft`
  recorded too); `tests/vine-grips-scoop.test.mjs` imports them, and its stamp test — which pinned grips under a
  stamp and named this ticket as the one to flip it — now expects none. New `tests/vine-grips-stamp.test.mjs`:
  arming hides the grips (stems stay, a stale grip is still refused); switching tools keeps them hidden; the
  chip again, Esc, Fuse and Scoop→✕ Done each bring them back, and a level change puts the stamp down; a press
  on the single seed's cell under its old grip stamps (one `tx("stamp")`); Grow/Trim still act under a stamp
  with no grip; arming a stamp mid-pull leaves the captured grip in `#vines` and the pull ends as one undoable
  grow, then no grips; dropping it mid-pull by Esc or Fuse leaves the grip attached and the release brings the
  grips back; a pull after the stamp is down commits one grow that one undo takes back.
- **Mutation checks** (both grip files, 19 tests): no `!activeTool` in `renderVines` → 6 fail; the setter
  re-rendering even mid-pull → 2; the setter never re-rendering → 3; Esc's step 5 back to the raw assignment →
  1; Fuse's → 1. `resetTransient()` and `enterTray()` back to the raw assignment → 0: equivalent mutants, as
  both already re-render right after (the level load's `renderVines()`, `trayPaint()`); they use the setter so
  no path to `activeTool` is left that skips it.
- **Browser** (AO preview of this worktree, files byte-checked): in the Studio, two planted seeds show their
  🌿 grips; 🔨 Fuse crafts *Open pair*; with it armed neither seed shows a grip; Esc brings both back. No console
  errors. The right-edge press could not be aimed at a sub-cell point in AO's browser: the test above covers it.
- **Docs:** EDITOR-DESIGN §17's deferred grips item gets a TUN-137 note beside TUN-16's.

## Owner's decisions
None needed — the ticket had no open questions, and its one expected effect (the edge press stamps) is as it said.

## Choices I made that you might overrule
- A stamp armed **mid-pull** lets the pull finish and commit its grow, rather than refusing the stamp (TUN-16
  refused the Scoop mid-pull, because arming the Scoop repaints). Here nothing has to repaint mid-drag: the
  re-render waits for the release, so the player's drag is never cut short.
- `resetTransient()` and `enterTray()` use the setter although they already re-render the vines after: one
  path for every change to `activeTool`, so the next site added can't miss the grips.
