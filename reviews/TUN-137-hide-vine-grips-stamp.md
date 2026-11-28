# TUN-137 — Hide vine grips while a Toolbox stamp is armed

Branch `ao/vine-grips-stamp/root` · Size S · AO session `music-garden-65` · follow-up to TUN-16
(`reviews/TUN-16-hide-vine-grips.md`)

## Plan (Claude)

*Superseded in part by round 2 (below): the grips are hidden by a `body.stamping` class and CSS, not by a
`renderVines()` condition and re-render; the plan is kept as written for the record.*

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
- **Answered (2026-11-28, 3:51 PM — the owner: "yes one more round"):** GPT's round 3 (the cap) was not clean — one Medium, three missing tests, no
  High. Merge `2fcb32b` as is and fold the Medium into TUN-142 and the `.ringing` test into TUN-143 (recommended); or
  authorize a fourth round (the `hasPointerCapture` guard and tests 1 and 3); or send it to a design review.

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

## PR review, round 2 — GPT (gpt-6.2-astra, `ask.sh fresh read-only`), on `54d1dd4`

Verbatim:

> ## Required changes
>
> 1. **High — A detached grip can now lock the player out of stamping.** In Studio, start a pull with undo history available, press Ctrl+Z while holding the grip, then release over an empty cell. Undo rebuilds the field. The release misses `#vines`, so `pull` still refers to the detached grip. Every subsequent Toolbox click says “Let go of the vine first,” even though the player has already released it. The stale `pull` predates this PR. The stamp lockout begins with round 2’s `if(pull)` guard. Retire the stale gesture without writing its old length onto the restored note, while keeping the refusal for a live grip. [js/editing.js:250](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/js/editing.js:250) · [js/doc-model.js:215](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/js/doc-model.js:215)
> 2. **Medium — Arming or dropping a stamp still cuts short a sounding stem’s highlight.** Play a held Studio note and pick up a chip halfway through it. On the PR base, picking up the chip left the highlighted stem in place. At this head, `setActiveTool()` replaces it with a plain stem while the note continues sounding. Pressing Esc to drop the chip has the same effect. The existing timer still targets the detached element. Preserve the sounding stem and its expiry when updating the grips. The new test explicitly requires stem replacement on both transitions, so it also needs to change. [js/editing.js:245](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/js/editing.js:245) · [js/playback.js:251](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/js/playback.js:251) · [tests/vine-grips-stamp.test.mjs:152](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/tests/vine-grips-stamp.test.mjs:152)
>
> ## Missing tests
>
> 1. **Stamp after an interrupted pull.** With a crafted chip and undo history, start a drag, undo before release, and release over an empty cell without delivering `pointerup` to `#vines`. Press the rendered chip and stamp. Assert that the chip arms, one stamp lands, and the restored note keeps its restored duration. This catches both the new lockout and a cleanup that rewinds the restored note by ID.
> 2. **Highlight through arm, drop, and expiry.** Sound a held note, arm a chip, then drop it before the highlight expires. Assert that the displayed stem remains `.ringing` through both transitions, the grips disappear and return, and the original timeout clears the displayed highlight. This catches premature removal and a copied highlight that never expires.
> 3. **Refusal before the first drag movement.** Press a grip and activate a rendered chip before moving past the drag threshold. Assert that the refusal is shown, `activeTool` remains null, and the original grip stays attached. Release without moving and assert that no grow was journaled and the chip now arms. The current test moves a full column before pressing the chip, so a guard weakened to `if (pull?.armed)` passes it. [tests/vine-grips-stamp.test.mjs:105](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/tests/vine-grips-stamp.test.mjs:105)
>
> Static review of `54d1dd4f7722b41fb7e22d1beaddf5cb0e083576`. No PR code was executed and no files were changed.
>
> CHANGES REQUESTED

### My answers (in the next commit)

Both findings are right, and both came from the same design choice — hiding the grips by re-rendering the vines. So
instead of patching it again, I changed the mechanism:

- **`setActiveTool()` toggles `body.stamping`; `index.html` hides every grip under it** (`body.stamping #vines .grip
  { display:none }`, right after `body.lookonly`'s rule, which does the same at the smallest zoom). `renderVines()` goes
  back to TUN-16's condition (`grow && !trayMode && !choiceUp()`). Arming, switching, dropping a stamp and an idle Esc
  now replace **no** element in `#vines`.
- **2. Medium — agreed, fixed by the above.** No stem is replaced, so a sounding stem keeps its `.ringing` and the timer
  clears the element it was set on. Test: arming, switching, dropping (Esc and chip) and an idle Esc leave
  `vines.children` the same objects. (The harness's stems have no real `classList`, so element identity is what is
  asserted: the highlight and its timer live on that element.) The round-1 test that required stem replacement is gone.
- **1. High — agreed, fixed.** The refusal now checks `pullHolds()`: a pull whose grip is still in `#vines`. A pull
  stranded by an undo mid-drag (TUN-142, its grip re-rendered away) no longer locks the Toolbox; nothing is written to
  any note. Test (GPT's missing test 1): drag, undo before release, the grip detached and `pull` stranded; the rendered
  chip arms, one stamp lands, the restored note keeps its restored length. Retiring the stranded `pull` itself stays
  with TUN-142, whose design question (cancel, commit or refuse) is the owner's.
- **Missing test 3 — added:** a chip pressed on a grip held still (before the drag threshold) is refused, the release
  journals nothing, and the chip then arms. A guard weakened to `pull.armed` fails it (checked).
- **Missing test 2:** covered as element identity across arm and drop (above); the harness cannot observe `.ringing`.
- New: a contract test that `index.html` has the `body.stamping` rule **after** the growing rule (equal specificity —
  authored earlier, it would be a silent no-op, as the `lookonly` comment warns).

Mutation checks after the round (both grip files, 24 tests): no class toggle → 8 fail; no CSS rule → 1; refusal on any
`pull` (the stale lockout) → 1; no refusal → 2; refusal only past the threshold → 1; the setter re-rendering again → 3;
Esc / Fuse / `resetTransient()` / `enterTray()` back to the raw assignment → 1 each. 24/24 pass on the fix.

## PR review, round 3 — GPT (gpt-6.2-astra, `ask.sh fresh read-only`), on `2fcb32b`

Verbatim:

> ## Required changes
>
> 1. **Medium — An attached grip can still lock the Toolbox after capture is lost.** Hold a grip, switch windows, and release in the other window. If capture is lost and `#vines` receives neither `pointerup` nor `pointercancel`, the grip stays attached and `pullHolds()` keeps returning true. Back in the game, pressing a chip says “Let go of the vine first” after the player has already let go. The Scoop code already accounts for this interruption. The stale pull predates the PR, but refusing the chip is a new consequence. Store the initiating `pointerId` and check `grip.hasPointerCapture(pointerId)` in the stamp guard. That check works immediately after capture is set, including before the drag threshold, and leaves TUN-142’s cancellation decision open. [js/editing.js:246](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/js/editing.js:246) · [js/tray.js:154](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/js/tray.js:154) · [Pointer Events §5](https://www.w3.org/TR/pointerevents3/#extensions-to-the-element-interface)
>
> ## Tests I find missing
>
> 1. **Lose capture with the grip still attached.** Press a grip, release its capture, then release the pointer over an empty cell. Activate the rendered chip and verify one stamp lands. The undo test detaches the grip, so it passes with the current `parentNode` guard. [tests/vine-grips-stamp.test.mjs:185](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/tests/vine-grips-stamp.test.mjs:185)
> 2. **Hit-test the same seed-edge coordinate before and after arming.** At editable zoom, verify a point five pixels inside the seed’s right edge hits the grip, then the cell after arming. Press there and verify one undo removes the added note and preserves the original seed. Commenting out the new CSS rule leaves its text visible to the regex, `shown()` still reports zero grips, and the test still calls `cellClick()` directly. All three checks can therefore pass with a visible grip intercepting that press. [tests/vine-grips-stamp.test.mjs:24](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/tests/vine-grips-stamp.test.mjs:24) · [tests/vine-grips-stamp.test.mjs:96](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/tests/vine-grips-stamp.test.mjs:96)
> 3. **Observe `.ringing` through arm, drop, and expiry.** Paint a held note, arm and drop the chip, and assert the displayed stem retains `.ringing` until the original timeout clears it. The identity test starts with a silent stem. A repaint conditional on `playing`, or an in-place removal of `.ringing`, would pass it. [tests/vine-grips-stamp.test.mjs:119](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/tests/vine-grips-stamp.test.mjs:119) · [js/playback.js:251](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/js/playback.js:251)
>
> The CSS itself is correct at this head. The stamping rule wins by source order, and `display:none` removes the grip and its pseudo-element from hit-testing. A fresh mouse press or touch on the cell therefore targets the cell, and the pinch filter sees that target. `lookonly` independently keeps grips hidden, choice pickers still omit them, and the rule leaves stems and `.tsel` alone. I found no production assignment that desynchronizes `activeTool` and `body.stamping` across boot, level changes, valid quest entry, or scope toolbox reloads. This was a static review. I executed no PR code and changed no files. [index.html:230](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/index.html:230) · [CSS Display §2](https://www.w3.org/TR/css-display-3/#the-display-properties)
>
> CHANGES REQUESTED

### My reading — not patched (three-round cap; the owner decides)

1. **Medium — agreed it is real, and narrow.** It needs pointer capture lost with neither `pointerup` nor
   `pointercancel` reaching `#vines` (a window switch mid-drag). The stranded pull predates this PR (TUN-142's family);
   the new consequence is the chip answering "Let go of the vine first" until the player taps any leaf once (a new
   press starts, then ends, a fresh pull). GPT's fix — store the `pointerId`, check `grip.hasPointerCapture()` — is
   small, and belongs with TUN-142's design if the owner merges as is.
- Missing test 1 pairs with the Medium. Missing test 2 needs a real browser hit test, which the Node harness cannot do
  and AO's browser cannot aim; it is the owner's playtest step 4. GPT is right that a commented-out rule would still
  satisfy the CSS regex. Missing test 3 is doable with a real `classList` in the fixture — TUN-143's test.

Browser check on `2fcb32b` (AO preview, files byte-checked): Studio, Fuse → *Open pair*; armed → `body.stamping` set,
no leaf on either seed; Esc → class cleared, both leaves back; no console errors. CI green on `2fcb32b`.

### Round 3 fixed — the owner authorized a fourth round (2026-11-28, 3:51 PM, through the coordinator)

- **Medium — fixed as GPT named it.** The pull stores the `pointerId` that started it, and `pullHolds()` also asks
  `pull.grip.hasPointerCapture(pull.pointerId)` (a browser without it falls back to the grip still being in `#vines`).
  A pull that lost capture with its grip attached no longer locks the Toolbox. Test 1 (added): the game captures the
  pointer on press; capture is then released with the grip still attached and no release reaching `#vines`; the
  rendered chip arms and one stamp lands. Without the capture check, it fails (checked).
- **Test 3 — added:** the fixture now gives every div a real `classList` and a switchable `setTimeout` (the game's
  vm context keeps its own, out of `mock.timers`' reach). The game's own `paintCol()` lights the vine's stem; arming and
  dropping a stamp keep the same stem, still `.ringing`; firing the timers `paintCol` set clears it. A setter that
  re-renders fails it, and so does one that strips `.ringing` in place (checked).
- **Test 2 — still the owner's playtest step 4** (the owner's instruction): a real hit test needs a browser that can aim
  inside a cell.
- The fixture's divs now also keep pointer capture as a browser does: lost when the element leaves the DOM.

26/26 in both grip files; 134/134 with the related suites.

## PR review, round 4 — GPT (gpt-6.2-astra, `ask.sh fresh read-only`), on `264847f`

Verbatim:

> ## Required changes
>
> 1. **Low — Make the fixture’s `className` and `classList` reflect the same value.** A stamp transition that assigns `stem.className = "stem"` would clear `.ringing` in a browser. In the fixture, `"ringing"` survives in a separate `Set`, so the new test passes through arm, drop, and expiry. Have both properties read and write the same class tokens. [tests/helpers/vine-grips-fixtures.mjs:59](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/tests/helpers/vine-grips-fixtures.mjs:59)
>
> The production capture check is correct for mouse, touch, and pen. The handler calls `setPointerCapture(e.pointerId)` before assigning `pull`, in the same synchronous handler. `hasPointerCapture` sees successful capture immediately, even before `gotpointercapture` fires. A chip therefore cannot arm while the tracked grip retains capture for that pointer. The browser clears capture after dispatching `pointerup` or `pointercancel`. If the query is unavailable or throws, the attachment fallback conservatively refuses the chip while the grip remains attached. [js/editing.js:17](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/js/editing.js:17) · [js/editing.js:248](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/js/editing.js:248) · [W3C capture query](https://www.w3.org/TR/pointerevents3/#extensions-to-the-element-interface) · [W3C implicit release](https://www.w3.org/TR/pointerevents3/#implicit-release-of-pointer-capture)
>
> ## Tests I find missing
>
> 1. **Use a pointer ID other than `1` across capture and loss.** With ID `7`, press the rendered chip before the first move and verify refusal. Release capture for `7` with the grip attached, press the chip again, and verify both notes land in column 9 in one `stamp` transaction. Every current grip event uses ID `1`, so `hasPointerCapture(1)` passes while allowing a chip to arm during a captured touch or pen drag with another ID. The current post-loss assertion also counts the transaction label without checking either note. [tests/helpers/vine-grips-fixtures.mjs:142](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/tests/helpers/vine-grips-fixtures.mjs:142) · [tests/vine-grips-stamp.test.mjs:227](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/tests/vine-grips-stamp.test.mjs:227)
> 2. **Exercise arm and drop during active playback.** The new test calls `paintCol` with `playing` false and `anchorSPT` still zero. Its trapped callback therefore models a zero-delay highlight. A setter that calls `renderVines()` only when `playing` passes this test and cuts off the highlight during playback. Exercise both transitions with `playing` true and a positive note duration, then verify the original timer clears the displayed stem. [tests/vine-grips-stamp.test.mjs:239](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/tests/vine-grips-stamp.test.mjs:239) · [js/playback.js:255](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/js/playback.js:255)
> 3. **Exercise the attachment fallback.** Set `grip.hasPointerCapture` to `undefined` before activating the chip. Verify refusal while the held grip is attached and successful arming after a rebuild detaches it. Returning `false` in the catch would pass the current suite and allow arming during a held drag on that fallback path. [js/editing.js:249](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-65/js/editing.js:249)
>
> This was a static review. I executed no PR code and changed no files. The five-pixel edge hit test remains the owner’s playtest step 4.
>
> CHANGES REQUESTED

### Outcome

Not approved, and not patched in PR #199: four rounds was the cap the owner set. The owner playtested (all five
steps passed) and merged #199 on 2026-11-28 (main `2efc67a`). GPT's round-4 items went into a test-only follow-up PR,
agreed with the owner, with no GPT round of its own (the coordinator's choice: it implements GPT's own list):

- **Low — fixed:** the fixture's `className` and `classList` share one token set, as in a browser. A setter that resets
  a stem's `className` in place now fails both `.ringing` tests (checked); on the old fixture it passed.
- **Test 1 — added:** pointer id 7 across capture and loss — refused before the first move while 7 holds the grip,
  arms once 7's capture is gone, and both notes of the pair land in column 9 in one `stamp`. A guard asking
  `hasPointerCapture(1)` fails it (checked).
- **Test 2 — added:** the glow during active playback — `playing` on and `anchorSPT` set as `play()` leaves them, so
  the ring's timer has a real, positive duration; arming and dropping keep the same stem, still `.ringing`; the
  original timer clears it. A setter that re-renders only while playing fails it (checked).
- **Test 3 — added:** the `hasPointerCapture` fallback — with the method missing, a held, attached grip still refuses
  the chip; once an undo's rebuild detaches it, the chip arms. A catch returning `false` fails it (checked).
- The 5px hit test stays the owner's playtest (step 4, passed).
