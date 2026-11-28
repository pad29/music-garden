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
- **Mid-pull.** A pull cannot *start* under a stamp (`growOn()`). *(As built first: a stamp armed during one —
  Enter on a focused chip — let the pull finish. Round 1 of the PR review changed that: `toggleStamp()` now refuses
  to arm during a pull, as `enterTray()` does, so a stamp and a pull never overlap. See below.)*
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
- A stamp pressed **mid-pull** is refused with a status line ("🌿 Let go of the vine first — then pick up a tool
  from your 🎒 Toolbox."), after round 1; the alternative GPT offered was to arm it on release.
- `resetTransient()` and `enterTray()` use the setter although they already re-render the vines after: one
  path for every change to `activeTool`, so the next site added can't miss the grips.

## PR review, round 1 — GPT (gpt-6.2-astra, `ask.sh fresh read-only`), on `c858279`

Verbatim:

> ## Required changes
>
> 1. **High — An armed stamp can still break the pull that armed it.** Start dragging one of two Studio seeds and activate a Toolbox chip with Enter. `setActiveTool()` skips the repaint, so **both** grips remain visible and hit-testable. A second pointer released on the other grip reaches the unconditional `pointerup` handler and ends the first pointer’s pull. A mouse press on an ordinary cell while a touch holds the grip can instead land a stamp, whose `setCell()` repaint detaches the captured grip. The simplest fix is to defer arming until the pull ends. If arming immediately is retained, protect the pull from both other pointers and stamp-triggered repaints. [js/editing.js:243](js/editing.js:243) · [js/editing.js:48](js/editing.js:48) · [js/editing.js:215](js/editing.js:215)
>
> 2. **High — A field rebuild can strand `pull` after the stamp changes.** Arm a stamp during a pull, then change level before releasing. The setter skips its own repaint, but `resetTransient()` continues into `wipe()`, which clears `#vines`. Release over the grid can now miss `#vines`, leaving `pull` set on the new field. Grow, Trim and Scoop then refuse input. Ctrl+Z or redo with history available has the same capture failure through `restoreSnapshot()` → `rebuildField()`. End or cancel the gesture before replacing its field or note objects. These rebuild paths predate the PR, but they invalidate its mid-pull guarantee. [js/level-engine.js:53](js/level-engine.js:53) · [js/goal-helpers.js:12](js/goal-helpers.js:12) · [js/doc-model.js:215](js/doc-model.js:215)
>
> 3. **Medium — Toggling a stamp cuts off a sounding stem’s highlight.** During playback, pick a chip halfway through a held note. The new repaint replaces the `.ringing` stem with a plain `.stem` while the note is still sounding. The timer holds the detached element. Dropping or switching stamps has the same effect, and even Esc with no stamp armed now triggers it. Update grip visibility without replacing the sounding stem, so its highlight lasts until the existing timer expires. [js/editing.js:243](js/editing.js:243) · [js/grid.js:289](js/grid.js:289) · [js/playback.js:251](js/playback.js:251)
>
> A separate, pre-existing quest issue surfaced during the trace. Entering a shipped quest directly from Studio can retain `body.growing`. The quest branch returns before `renderStage()` updates that class, so dropping the Studio stamp on entry can expose grips in a quest that grants only drums and loop. This is independent of the three requested fixes. [js/level-engine.js:107](js/level-engine.js:107) · [js/level-engine.js:147](js/level-engine.js:147)
>
> ## Missing tests
>
> 1. **Two pointers and a real chip activation.** Start a pull on seed A, activate a rendered Toolbox chip with Enter, then press and release a second pointer at seed B’s edge. Assert A’s pointer still owns the pull and its release produces exactly one undoable grow. If the stamp arms immediately, also assert B’s grip disappears immediately and a press on an ordinary cell cannot detach A’s grip. The current test calls `toggleStamp()` directly and inspects only A’s grip before release. [tests/vine-grips-stamp.test.mjs:99](tests/vine-grips-stamp.test.mjs:99)
>
> 2. **Level change and history restoration during a pull.** With usable undo or redo history, drag a vine, activate a chip, then exercise level change, undo and redo as separate cases. Release over the grid. Assert the requested transition completes, `pull` clears, the old release adds no grow to the restored field, and Scoop works afterward. The current level-change test has no live pull, and the undo test releases first. [tests/vine-grips-stamp.test.mjs:56](tests/vine-grips-stamp.test.mjs:56) · [tests/vine-grips-stamp.test.mjs:110](tests/vine-grips-stamp.test.mjs:110)
>
> 3. **A ringing stem across stamp transitions.** Sound a held note, arm and drop a stamp before its highlight expires, and assert the displayed stem stays `.ringing` until the original timeout, then clears. This catches both premature removal and a copied highlight that never expires. [js/playback.js:256](js/playback.js:256)
>
> 4. **A browser hit test on the actual 10px edge.** At editable zoom, choose a point five pixels inside a single seed’s right edge. Verify it hits the grip before arming and the cell after arming, then press that same point and verify one undo removes the newly stamped note while preserving the original seed. The current test calls `cellClick()` directly, so it passes even if an overlay intercepts the press. The recorded browser check left this case unverified. [tests/vine-grips-stamp.test.mjs:69](tests/vine-grips-stamp.test.mjs:69) · [reviews/TUN-137-hide-vine-grips-stamp.md:40](reviews/TUN-137-hide-vine-grips-stamp.md:40)
>
> Static review of `c85827910ab713a04c7a51b86323af1ca0f24dea`. I executed no PR code and changed no files.
>
> CHANGES REQUESTED

### My answers (in the next commit)

1. **High — agreed for the stamp; the rest declined as pre-existing.** I took GPT's simplest fix in its refusing form:
   `toggleStamp()` refuses to arm while a pull is live (with a status line), as `enterTray()` refuses the Scoop. A
   stamp and a pull now never overlap, so neither stamp path GPT traced (the other grips live under a stamp; a stamp's
   `setCell()` repaint detaching the captured grip) can happen. **Declined:** a second pointer ending the first
   pointer's pull through the unconditional `pointerup`, and a plain plant by a second pointer repainting mid-pull —
   both happen today with no stamp at all, so they are not this ticket's; filed to Backlog. Test: a real rendered
   Toolbox chip, pressed mid-pull — refused, no element replaced (both grips and the stem are the same objects), the
   pull drives on and ends as one undoable grow, then the same chip arms with no grip. Without the refusal, it fails
   (checked).
2. **High — declined, filed to Backlog.** GPT says these rebuild paths predate the PR, and with the refusal above the
   stamp is no longer part of them: undo, redo or a level change during a pull strands it with or without a Toolbox.
   Not a small fix here — `endPull()` rewinds to `p.base` on the note it finds by id, so cancelling a pull from inside
   `restoreSnapshot()` would write the pre-drag length onto the restored note. It needs its own ticket.
3. **Medium — agreed in part.** `setActiveTool()` now re-renders only when a stamp is armed or dropped, so an Esc with
   none armed and a switch between tools no longer replace the stems (test: the same stem element survives both;
   reverting the condition fails it — checked). **Declined:** keeping `.ringing` across the re-render when a stamp *is*
   armed or dropped. Every edit during playback re-renders the vines and cuts the highlight the same way (a plant, a
   dig-up, arming the Scoop since TUN-16); carrying it across re-renders is one change for all of them — filed to
   Backlog.
   - The separate quest note (`body.growing` kept from the Studio into a quest): pre-existing, and the quest branch
     already calls `renderVines()` itself (js/level-engine.js:107), so this PR does not newly expose it. Filed to
     Backlog, unverified.

Missing tests: **1 added** (above, with the real chip; its second-pointer half is the declined pre-existing part).
**2 declined** with finding 2. **3 added in part** (the stem element survives an Esc and a tool switch); the ring across
arm/drop is declined with finding 3. **4 declined:** AO's browser clicks an element's centre and cannot aim 5px inside
a cell's edge; the claim rests on `#vines{pointer-events:none}` with only `body.growing #vines .grip` re-enabling them
(index.html), the edge-press test, and the owner's playtest step 4.

Mutation checks after the round: no refusal → 1 fails; re-render on every change → 1; refusal kept but the `!pull`
guard dropped → 0 (equivalent now: with the refusal, only `resetTransient()` can change `activeTool` mid-pull, and the
level load re-renders the field anyway). 20/20 pass on the fix.
