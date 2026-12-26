# TUN-155 — Keep a level's opening melody when a press on 🔊 Listen is dragged off and brings no click

Branch `orchestrator/listen-drag-melody/root` · Size S · follows TUN-132 (`reviews/TUN-132-opening-melody-gaps.md`)

> **Start at *Design A — "postpone and yield"*, near the end.** The owner chose it on 2026-12-24 (D28); it was built on
> 2026-12-26, and *Build of design A*, after it, records that. Everything before *Design A* is the history of the approach
> it replaced (tracking each press on Listen); none of that code is left.

## Plan (Claude)

**Cause.** A primary `pointerdown` on 🔊 Listen *cancels* the pending opening. A press that brings no click (dragged
off) has then lost it (the ticket's case 1). And because it cancels only what is pending at that instant, a cloud move
to another stage during the press books that stage's opening under the pointer, and Listen's click books it again
(case 2, the ticket's first comment). The Space path does neither: it *defers* the booking (TUN-132).

**Approach.** The pointer defers too, through the same `bookOpening` / `openingReady`.

- `openingPointers`, a map from `pointerId` to that press. While it holds any, `bookOpening` keeps a due phrase aside.
  The entry's timer, the suspended half-second and interruptions keep their meaning.
- Listen's click (or ▶ Play's) spends the opening and ends every press: one copy, as today.
- The abandon signal is the window's `pointerup` / `pointercancel` (capture), matched by `pointerId`, so another finger
  ends nothing. The press ends **350 ms after** the release, not one task after it: on a touch screen the click is a
  separate event that may come later than the next task, and an opening booked between the two would be heard twice.
  A phrase kept aside plays then; one not yet due keeps its own time.
- A release can be lost (the window left with the button down): the window's `blur` ends the press the same way, and
  so do leaving 🏠 Home and the player's own navigation, at once. No later entry stays held.
- Case 3 (the ticket's second comment: ▶ Play pressed while Space holds Listen, and a cloud move during that press):
  that press still cancels what is pending on its own stage and still loses it if dragged off, as the owner decided
  (TUN-132 D12). It now also holds what a *new* stage brings while it is down, so Play's click is the only copy there.

**Files.** `js/level-engine.js` (the opening block), `js/playback.js` (the Listen and Play `pointerdown` handlers, the
window listeners), `tests/opening-melody.test.mjs`; `DESIGN.md` and `README.md` (both describe the rule). The event
types are all declared in the load gate already.

**Tests**, each under both resume behaviours: dragged off before and after the deadline; a completed press inside and
across it, with a late touch click; a right-click; GPT's two cloud-move cases from the ticket; another pointer's release;
a second press before the first one's 350 ms are up; a cancelled press; a lost release (window blur, Home,
navigation); a dragged-off press over a suspended wait and behind Home.

**Out of scope, unchanged:** the keyboard path, TUN-133, TUN-157, and a ▶ Play press with no Space down.

## Build and tests (Claude)

Built as planned, with one change the mutation check forced: a click does **not** end the presses (the plan said it
would). Every press ends 350 ms after its own release anyway, and a second pointer still down on Listen must go on
holding (a test covers it).

- **Against `main`'s code**, the drag-off, cancelled-press and lost-release tests and both cloud-move tests fail, under
  both resume behaviours. The completed-press and right-click tests pass there too: they pin what already worked, so
  "fails on today's code" cannot hold for them.
- **Mutation check:** 20 mutations, one or more per new line, each on its own copy of the tree. All fail a test.
- **A real browser** (headless Chrome, native mouse and touch input through DevTools, throwaway profile, the page's
  `playPhrase` counted), on `http://` and `file://`: no press; mouse dragged off on 6/9 and on Garden Basics 5/13; a click
  inside the 350 ms; a press held 200 → 700 ms; a right press; a tap; a touch the browser took for a scroll. One
  melody each time. `main` gives none for the two mouse drag-offs and the touch scroll. A tap's click came 9 to 18 ms
  after its `pointerup`, which is why the press does not end on the next task.
- **Two TUN-132 test edits:** the fake buttons' events now carry a `pointerId`, and one test's title no longer says the
  pointer press "cancels". No assertion changed.

**Noticed, not fixed here:** a ▶ Play press with no Space down that spans the 350 ms deadline books a Question & Answer
call twice, on `main` too. Filed as TUN-169.

## Choices I made that the owner might overrule

- After a dragged-off press the melody waits 350 ms from the release, so it can start later than its usual moment.
  The alternative, playing it at once on release, risks two copies when a touch's click arrives late.
- The third case (▶ Play over a Space press, across a cloud move) is not in this PR since D26: ▶ Play has `main`'s
  handler back, and a cloud load during that press can still play the new stage's call twice, as on `main` (TUN-169).

## Owner's decisions

- **D24, 2026-12-24 (relayed by the coordinator):** further GPT PR review rounds after fixes may be run or skipped
  without asking, up to four rounds for this ticket, the first included. Stop and report if round 4 is not clean, if a
  new High or Blocker appears in round 2 or later, or to change the approach.
- **D26, 2026-12-24 (relayed by the coordinator): option B** of the three under *PR review — round 4*, below. With a stop
  rule: one fifth round only, and if it is not clean, no more patches that night; the PR stays an open draft and waits for
  a design review.

- **D27, 2026-12-24 (relayed by the coordinator):** no merge of PR #253 with round 5's finding open and no more patches;
  a design review instead.
- **D28, 2026-12-24 (relayed by the coordinator): design A, "postpone and yield"**, described near the end of this record.
  A+, C and D are not chosen. The owner said yes to all three of its costs:
  1. A started automatic melody may be faded out, by Listen's click or by moving to another level.
  2. A late or long press on Listen may give a cut beginning and then the full melody; held until the melody has finished,
     it plays again on release.
  3. Pressing ▶ Play soon after the melody starts still plays the call twice, as on `main`, until TUN-169.

  Recorded only that night; the build is for another day and a fresh worker.

## PR review — round 1 (gpt-6.3-astra, through `ask.sh`), on b9ba243

<details><summary>GPT's review, verbatim</summary>

## 1. Required changes before merge

**1. Medium — closing Home can release a Listen press that is still down.**  
[`js/level-engine.js:56`](https://github.com/pad29/music-garden/blob/b9ba243/js/level-engine.js#L56) unconditionally clears `openingPointers`. Covering Listen with an overlay does not establish that the pointer was released.

On Question & Answer 6/9, with the clock running:

- 200 ms — press Listen and keep the mouse down.
- 400 ms — move focus away and open Home using the keyboard.
- 1,000 ms — close Home using the keyboard, still holding the mouse.
- 1,350 ms — the automatic call books four notes.
- 1,400 ms — release over Listen, delivering its click. Four more notes book.

**PR: 8 notes. Main: 4.** I reproduced the booking counts under both resume modes. The same cleanup assumption exists in `playerEnters()` for Next, where both revisions double the destination call.

Preserve the distinction between a lost release and a pointer that remains physically down. The existing lost-release tests must continue to pass.

**2. Medium — window blur can prematurely end a completed Listen press.**  
[`js/level-engine.js:68–71`](https://github.com/pad29/music-garden/blob/b9ba243/js/level-engine.js#L68-L71) schedules unconditional release cleanup on window blur. Returning with the button still down cannot revoke that cleanup.

- 200 ms — press Listen.
- 300 ms — the window loses focus, without `pointerup` or `pointercancel`.
- 400 ms — return and deliver a matching `pointermove` with `buttons: 1`.
- 650 ms — the blur cleanup books the opening despite the continuing press.
- 700 ms — release on Listen and click.

**PR: 8 notes. Main: 4.** Both resume modes. The matching pointer movement supplies positive evidence that the press survived. The implementation ignores it.

These first two findings concern event sequences reproduced in the harness. I did not independently establish which native browsers preserve the click across each focus transition. The [Pointer Events targeting rules](https://www.w3.org/TR/pointerevents3/#event-dispatch) do not make an intervening overlay equivalent to cancellation.

**3. Medium — the cloud-move tests accept an automatic copy in place of Listen’s click.**  
[`tests/opening-melody.test.mjs:1462–1473`](https://github.com/pad29/music-garden/blob/b9ba243/tests/opening-melody.test.mjs#L1462-L1473) and [1504–1512](https://github.com/pad29/music-garden/blob/b9ba243/tests/opening-melody.test.mjs#L1504-L1512) check silence before release, then count notes at 3,000 ms.

I disabled Listen’s click for pointer-held echo stages **in memory**. All four targeted cloud-move tests still passed. The automatic opening supplied the missing copy 350 ms later.

For the single-pointer sequence, main books three notes at the destination deadline and another three on click. The actual PR correctly books zero and then three. The mutant books zero at both points and three later. The tests must distinguish those outcomes.

**4. Low — an unrelated focus change postpones a dragged-off opening.**  
[`openingKeyGone()`](https://github.com/pad29/music-garden/blob/b9ba243/js/level-engine.js#L62-L64) consumes `openingReady` even when `openingKeyDown` is zero. That variable now also holds pointer-deferred phrases.

Press Listen at 300 ms, drag off and release at 400 ms, then Tab away at 700 ms. No Space press occurs.

**PR: zero notes at 750 ms, four at 1,050 ms. Main: zero throughout.** Without Tab, the PR books four at 750 ms as documented. An unrelated blur should leave the pointer’s release deadline alone.

## 2. Missing tests

Run each timing case under both `RESUME_MODES`.

| Priority | Concrete case |
|---|---|
| Required | Home opens and closes while Listen remains physically held, followed by a matching release and click. Assert zero before the click and four immediately afterward. |
| Required | Window blur, refocus, matching movement with `buttons: 1`, then release and click after the blur cleanup deadline. Retain the existing genuinely lost-release control. |
| Required | In both Listen cloud-move tests, assert the destination echo **immediately after `onclick()`**, then again after all timers drain. |
| Required | Drag off at 400 ms, Tab away at 700 ms without Space, assert silence at 749 ms and one call at 750 ms. |
| Required | Replace or supplement the early-release test at [1435–1440](https://github.com/pad29/music-garden/blob/b9ba243/tests/opening-melody.test.mjs#L1435-L1440) with down at 100 ms and up at 150 ms. Assert the exact intended booking time before advancing to 3,000 ms. |
| Optional | Start Jam at 50 ms, hold Space on Listen at 100 ms, press Stop at 200 ms, cloud-move to Q&A 6/9 at 250 ms, release at 650 ms. The redraw turns Stop into Play. I measured eight notes on both revisions. This is a pre-existing adjacent case worth filing separately. |
| Optional | In the dragged-off-then-Play test, advance the audio clock and pump through the four call notes, as the cloud-move Play test already does. |

## 3. Documentation accuracy

- **README.md:150 and DESIGN.md:197** say a pending opening keeps its original time. A press at 100 ms released at 150 ms actually moves audible booking from 350 to **500 ms**, even though it ended before the original deadline. The timer fires on schedule, but the pointer grace period still withholds the phrase. Both documents should explain that distinction.
- Both documents describe playback 350 ms after release. Finding 4 contradicts that timing.
- The early-release test’s title claims playback at the original 350 ms deadline. Its down and up both occur at zero, making the two deadlines coincide, and its assertion occurs only at 3,000 ms.
- The review record’s initial statement that a click ends every press is explicitly corrected in its build section. I consider that adequately documented.

## Verification

- Confirmed HEAD `b9ba243ddf5421c604ab70dcf4967a847e9cd977` against main `8dfa185`.
- **32/32 TUN-155 tests passed.**
- Compared additional event sequences against both revisions in memory under both resume modes.
- Confirmed the four targeted tests survive the missing-click mutation.
- `git diff --check` passed. No files changed.

I did not run the full suite, independently reproduce the reported browser gestures, or verify CI, audible playback, Safari, Firefox or a physical phone.

Changes requested at b9ba243

</details>

### My answers — all four agreed; fixed in the commit after b9ba243

1. **Medium — closing Home can release a press still down. Agreed; fixed where there is anything to see.** Leaving
   Home and `playerEnters()` no longer end a press. They put it **in doubt** (`openingPointersDoubt`): it ends 350 ms
   later unless its pointer is seen moving with the button down (`openingPointerMoves`). Next, which doubles on `main`
   too, is covered with it. **The limit, plainly:** GPT's sequence with *no pointer movement at all* after Close still
   gives two copies. Up to the click it is event for event the sequence of the TUN-132 M1 test (a press dragged off
   whose release is never delivered, then Close), which expects the call after Close. Nothing tells the two apart, and
   guessing "still down" would silence every later entry after a release that really was lost.
2. **Medium — window blur can end a press that survives it. Agreed; fixed** by the same rule: a move with the button
   down takes the press out of doubt. A pointer that moves with no button down ends its press, so a lost release
   heals at the first mouse movement as well.
3. **Medium — the cloud-move tests accept an automatic copy in place of the click's. Agreed; fixed.** They now count
   right after the click, and again at the end. GPT's mutant (Listen's click silent on a pointer-held echo) fails them.
4. **Low — an unrelated blur postpones a dragged-off opening. Agreed; fixed:** `openingKeyGone` does nothing when no
   Space press is down. It is one guard in the keyboard path; a Space press behaves as before.

**Missing tests:** all five required ones are added, under both resume behaviours; Home and blur with the movement that
tells a held press from a lost one. The early release now pins 100 → 150 ms to 500 ms exactly. Of the two optional ones,
the Play test now pumps the field's four notes, and the ■ Stop case (on `main` too) went to TUN-169.

**Docs:** agreed; `DESIGN.md` and `README.md` now say "at its own time, or 350 ms after the release if that is later".

**Verification:** `tests/opening-melody.test.mjs` with `tests/load-gate.test.mjs`: 154 of 154. 25 mutations, GPT's among
them, all caught.
The real-Chrome check was repeated on this code, on `http://` and `file://`, with two more gestures: dragged off at
once, and Listen held with the mouse while Home opens and closes, then released on it. One melody in all ten; in the
Home case nothing before the release.

## PR review — round 2 (gpt-6.3-astra, through `ask.sh`), on 0c74e09 — a re-review

Run, not skipped (D24): round 1 required changes. No new High or Blocker, so the work went on.

<details><summary>GPT's review, verbatim</summary>

## Round 2 verdict

**Changes requested.** Two of the four round-one findings are fully resolved. The Home case still doubles the melody, and the new pointer tracking introduces a regression involving an unrelated drag.

I reviewed only `b9ba243..0c74e09` and compared the relevant event sequences against `origin/main` (`8dfa185`) and both PR revisions in memory.

### 1. Round-one findings

| Finding | Verdict | Reason |
|---|---|---|
| 1. Home ends a held press | **Partially resolved** | Matching movement after Close prevents the double. The original stationary sequence still books eight notes. |
| 2. Window blur ends a held press | **Resolved as reported** | The matching `buttons: 1` movement cancels the cleanup timer. The original reproduction now books four notes. A stationary press retains the same limitation as finding 1. |
| 3. Cloud tests accept a missing click | **Resolved** | Both tests count immediately after `onclick()`. I repeated the missing-click mutation in memory and all four targeted cases failed. |
| 4. Unrelated blur postpones playback | **Resolved** | The `!p` guard prevents a focus change without Space from consuming `openingReady`. The new test pins playback at 750 ms. |

### 2. Required changes before merge

**1. Medium — A stationary completed press still doubles the opening.**

[`js/level-engine.js:57–59,73–79`](https://github.com/pad29/music-garden/blob/0c74e09839db4749d3237abb33dad391622e2ef3/js/level-engine.js#L57)

On Question & Answer 6/9, with a running clock, I reproduced the original sequence under both resume modes.

| Time | Event | Main | HEAD |
|---|---|---:|---:|
| 200 ms | Listen down | 0 | 0 |
| 400 ms | Focus leaves Listen, Home opens | 0 | 0 |
| 1,000 ms | Close by keyboard, mouse still held | 0 | 0 |
| 1,350 ms | Cleanup and opening deadlines | 0 | 4 |
| 1,400 ms | Release on Listen and click | 4 | **8** |

The same result occurs with matching movement at 1,375 ms. The cleanup has already discarded the press by then.

**Introduced by the delta?** No. Present on `b9ba243`, still unresolved on HEAD.

The author's ambiguity argument is valid **until the click**. In fact, the existing lost-release test at [`tests/opening-melody.test.mjs:1578–1582`](https://github.com/pad29/music-garden/blob/0c74e09839db4749d3237abb33dad391622e2ef3/tests/opening-melody.test.mjs#L1578) demonstrates it more directly than M1 does.

That ambiguity explains why the automatic booking cannot simply wait indefinitely. It does not establish that the subsequent matching click must book a second copy. Retain enough information to distinguish a late completion of the expired press from a fresh Listen activation, or obtain an explicit decision accepting this exception to the completed-press requirement.

**2. Medium — An unrelated new drag can revive a lost Listen press and hold the next stage's opening.**

[`js/level-engine.js:71–79`](https://github.com/pad29/music-garden/blob/0c74e09839db4749d3237abb33dad391622e2ef3/js/level-engine.js#L71) and [`js/playback.js:377–380`](https://github.com/pad29/music-garden/blob/0c74e09839db4749d3237abb33dad391622e2ef3/js/playback.js#L377)

`openingPointerMoves()` treats matching movement with the primary button down as evidence of the original press continuing. It ignores an intervening `pointerdown` elsewhere, which establishes that this is a new press.

Reproduced under both resume modes, starting with the first Q&A 6/9 step completed and Next available.

- 200 ms — press Listen, pointer ID 1. Its release goes unheard.
- 1,000 ms — activate Next by keyboard.
- 1,100 ms — a new primary `pointerdown` on the page background, ID 1, with no intervening zero-button movement.
- 1,150 ms — `pointermove`, ID 1, `buttons: 1`.
- 2,100 ms — release that unrelated drag.

| Notes booked by | Main | `b9ba243` | HEAD |
|---|---:|---:|---:|
| 1,350 ms | 4 | 4 | **0** |
| 2,449 ms | 4 | 4 | **0** |
| 2,450 ms | 4 | 4 | 4 |

**Introduced by the delta? Yes.** The new movement listener cancels the previous press's cleanup timer. The unrelated drag takes ownership of the destination's opening for as long as it remains down.

A fresh `pointerdown` must distinguish a new press from movement belonging to the old one, including when the new target is outside Listen and Play.

### 3. Missing tests

Run these under both `RESUME_MODES`.

| Priority | Concrete case |
|---|---|
| **Required** | Original stationary Home sequence above. Assert exactly one total call after release and click. Retain the lost-release control. |
| **Required** | Lost Listen release, Next, new same-ID background press and drag. Assert four notes at 1,350 ms and still four after the unrelated release. |
| **Required** | After cleanup expires, a genuinely fresh Listen press and click must still replay normally. This guards against suppressing legitimate playback when fixing finding 1. |
| Optional | Window blur at 300 ms, no movement, release and click at 700 ms. HEAD currently books eight notes against main's four. |
| Optional | Cloud-move drag-off branch at line 1483. Assert `onceRunning` immediately at 1,050 ms. Currently it advances through that deadline and checks only at 3,000 ms. |

### 4. Documentation accuracy

The corrected early-release timing in [`DESIGN.md:197`](https://github.com/pad29/music-garden/blob/0c74e09839db4749d3237abb33dad391622e2ef3/DESIGN.md#L197) and [`README.md:150`](https://github.com/pad29/music-garden/blob/0c74e09839db4749d3237abb33dad391622e2ef3/README.md#L150) is accurate for ordinary isolated presses.

Two qualifications remain:

- The statements that a held press defers booking until its click and replaces the automatic copy overstate the guarantee. Both documents describe the cleanup heuristic, but neither explains that a stationary completed press can produce two copies.
- DESIGN's “Leaving the window” is broader than the implementation. The listener observes window `blur`, not the pointer crossing the window boundary.

### Verification

- Confirmed HEAD `0c74e09839db4749d3237abb33dad391622e2ef3`.
- **148/148 opening-melody tests passed.**
- Independently reproduced both required findings under both resume modes.
- Independently confirmed the missing-click mutation is caught.
- `git diff --check b9ba243 HEAD` flags four trailing-space Markdown line breaks in the verbatim review record. Nonblocking.
- No files changed. I did not run the full suite, repeat the other mutations, verify CI, or independently establish native-browser click delivery across the focus transitions. The reproduction counts are harness booking counts.

Changes requested at 0c74e09839db4749d3237abb33dad391622e2ef3

</details>

### My answers — both agreed; fixed in the commit after 0c74e09

1. **Medium — a stationary completed press still doubles. Agreed; the limit I stated in round 1 is gone.** GPT is right
   that the ambiguity ends at the click: a click names its pointer. A press given up on is remembered
   (`openingGivenUp`) with the stage whose opening has played since. The click that ends it adds no copy when that
   stage is still the one on screen (`openingPressHeard`). After a cloud move it plays the new stage's phrase, and a fresh
   press or a key's click plays as always. **What is left:** a browser whose click events carry no `pointerId` still
   gives two copies in this sequence. Chrome's carry it (checked, below); Safari and Firefox were not checked.
2. **Medium, introduced by round 1's fix — an unrelated drag can revive a lost press. Agreed; fixed.** A new
   `pointerdown` of the same pointer, anywhere, proves the older press is over (`openingPointerAgain`). A press already in
   doubt keeps its time, so GPT's sequence gives the call at 1,350 ms, as on `main`.

**Missing tests:** all three required and both optional ones are added, under both resume behaviours, with four more: a
cloud move after the opening was heard; a press seen still held whose release is then lost; a click more than 350 ms
after its release; a new drag on the same step.

**Docs:** agreed; both now describe the click that adds no copy and its browser limit, and `DESIGN.md` says "the window
losing the focus".

**Verification:** 170 of 170 in `tests/opening-melody.test.mjs` with `tests/load-gate.test.mjs`. 35 mutations, all
caught; four that first survived led to two lines being removed and two tests added. Real Chrome, `http://` and
`file://`: one melody in each of eleven gestures, among them a mouse held on Listen without moving after the window
lost the focus (a dispatched `blur`), then released on it.

## PR review — round 3 (gpt-6.3-astra, through `ask.sh`), on 2d37a66 — a re-review

Run, not skipped (D24): round 2 required changes. No new High or Blocker, so the work went on.

<details><summary>GPT's review, verbatim</summary>

## Round 3 verdict

**Changes requested.** Both round 2 reproductions are fixed on browsers whose clicks carry `pointerId`. I found one new regression and one remaining double-booking case.

I reviewed `0c74e09..2d37a66` and compared the relevant event sequences against `origin/main` (`8dfa185`), round 2 and HEAD in memory.

## 1. Round 2 findings

| Finding | Verdict | Evidence |
|---|---|---|
| Stationary completed Listen press doubles | **Resolved with the stated browser limitation** | Home and window-blur reproductions both book four notes instead of eight. A fresh press still replays. Without a click `pointerId`, HEAD still books eight. |
| Unrelated drag revives a lost press | **Resolved** | The new same-ID background press preserves the cleanup deadline. Four notes book at 1,350 ms, with no additional copy after release. |

Both results held under both resume modes.

## 2. Required changes before merge

### 1. Medium — A previous entry can swallow the current entry's Listen click

[`js/level-engine.js:52,89`](js/level-engine.js#L52) and [`js/playback.js:374`](js/playback.js#L374).

`openingGivenUp` remembers the stage object. Re-entering the same level through Continue creates a fresh entry but reuses that object.

Reproduced on Question & Answer 6/9 with a running clock.

| Time | Event |
|---|---|
| 200 ms | Press Listen and keep the mouse down. |
| 400 ms | Open Home by keyboard. |
| 1,000 ms | Close Home by keyboard. |
| 1,350 ms | HEAD books the original entry's opening. |
| 1,500 ms | Open Home again. |
| 3,000 ms | Use another pointer to Continue the same level. |
| 3,100 ms | Release the original mouse over Listen, delivering its matching click. |

Counting only the **new entry**:

| Revision | At click | At 3,350 ms |
|---|---:|---:|
| Main | 4 | 4 |
| Round 2 | 4 | 4 |
| HEAD | **0** | 4 |

The automatic opening masks the missing click. Reopen Home at 3,200 ms and HEAD remains silent through 5,000 ms, while main and round 2 have already played the click's four notes.

**Introduced by this delta? Yes.** A player can reach it on a touchscreen laptop using the mouse and touch together.

The late-click guard needs to distinguish entries of the same stage while preserving suppression across redraws of the same entry.

### 2. Medium — The late-completion fix misses Play pressed over Space during a cloud move

[`js/level-engine.js:80`](js/level-engine.js#L80) and [`js/playback.js:365,374,392`](js/playback.js#L365).

The new bookkeeping remembers both kinds of pointer press. Only Listen's click consults it.

Reproduced starting on Garden Basics 5/13, with the signed-in cloud load outstanding.

| Time | Event |
|---|---|
| 100 ms | Hold Space on Listen. |
| 200 ms | Press Play, moving focus off Listen. |
| 250 ms | Cloud progress lands on Question & Answer 6/9. |
| 400 ms | Release Play. |
| 750 ms | The release timeout books the automatic call. |
| 800 ms | The delayed matching Play click starts the field. |

After pumping the transport, **main, round 2 and HEAD each book eight notes**, two complete calls. Moving the click to 700 ms gives HEAD four.

I also reproduced eight notes with a stationary Play press, window blur at 300 ms and release/click at 700 ms.

**Introduced by this delta? No.** The new late-click handling leaves this explicitly included cloud-move case unresolved. A player can reach it through the same delayed-touch or focus-loss conditions that the delta addresses for Listen. This is the Space-held Play case, outside the exclusions for TUN-169.

Preserve Play's actual transport action while preventing the duplicate call, or obtain an explicit decision accepting this exception.

## 3. Missing tests

Run each under both `RESUME_MODES`.

| Priority | Concrete case |
|---|---|
| **Required** | Finding 1. Re-enter the same stage through Continue after a held press's opening has played. Assert four new notes immediately on the matching click and exactly four after the deadline. |
| **Required** | Finding 2. Play over Space, cloud move, release at 400 ms and matching click at 800 ms. Assert that the transport starts and the pumped field plus automatic melody total one call. |
| **Required** | The same Play/cloud sequence with window blur at 300 ms, stationary hold and matching release/click at 700 ms. |
| Optional | A same-stage redraw after the opening has played, followed by the original late click. It must remain suppressed. |
| Optional | Repeated completed touch presses with distinct IDs. Verify that completed presses do not accumulate indefinitely. |

On the last point, I simulated 100 ordinary completed presses with distinct IDs. After entering another level and hearing its opening, `openingPressHeard()` returned true for **all 100 historical IDs**. The new map retains completed clicks and revisits them on every automatic opening. This is a new, low-severity lifecycle issue.

## 4. Documentation accuracy

- **DESIGN.md:197** correctly describes the missing-`pointerId` limitation and now accurately identifies window focus loss. Its Play/cloud guarantee remains too broad given finding 2.
- **README.md:150** describes suppression by the click's `pointerId`, but does not explicitly state that browsers without it still double, despite the review record saying both documents explain that limitation.
- Both entries imply that suppression belongs to the current entry. Finding 1 demonstrates that the implementation can carry it across a fresh entry.

## Verification

- Confirmed the requested HEAD.
- **164/164 opening-melody tests passed.**
- Independently reproduced both round 2 fixes and both remaining findings under both resume modes.
- `git diff --check 0c74e09 HEAD` passed. No files changed.
- I did not run the full suite, repeat the reported mutation audit, verify CI or independently establish native-browser delivery of the additional event sequences. The reproduction counts are harness booking counts.

Changes requested at 2d37a66301121da3a5ab88b87948287ee39e8c31

</details>

### My answers — all agreed; fixed in the commit after 2d37a66

1. **Medium, introduced by round 2's fix — a previous entry can swallow the current entry's click. Agreed; fixed.** The
   mark no longer names a stage. It says "this entry's opening has played", and every new entry resets it
   (`leaveOpening`). A redraw of the same stage is no new entry, so it keeps the mark (GPT's optional test, added).
2. **Medium — ▶ Play over Space during a cloud move still doubles when the click is late or the press in doubt. Agreed;
   fixed by GPT's first route, not by asking for an exception.** Play's click cannot be made silent, since the field holds
   the call. So this press keeps nothing aside: an opening that comes due while Play may still click is lost, which
   is the owner's own rule for this gesture (TUN-132 D12), now applied to the new stage too. **This changes what round 1
   built:** a drag-off after a cloud move gave the new melody once, and now gives none. The ticket asks only that the
   call is not doubled. A melody that comes due after the press is over plays as usual, and the player's own
   navigation ends such a press.
3. **Low — ended presses pile up in the map. Agreed; fixed.** A click forgets a press given up on, and any new press
   forgets every released one.

**Missing tests:** the three required and the two optional ones are added, under both resume behaviours, with two more: what a
Play press does *not* cost, and a suspended wait that outlives it.

**Docs:** agreed; both files now say "this entry's", `README.md` names the browser limit, and the Play sentence says
what is lost.

**Beyond GPT's list.** Three rounds each found another order of the same few events, so I stopped adding cases by hand
and fuzzed them: random gestures (a press on Listen, or on Play over Space; blur, Home, a cloud move, re-entry, a
move with the button down; then a click, a late click, a drag-off, a cancel or a lost release), checking that no entry
is heard twice for one press, that a click is never silent in an unheard entry, and that a Listen press never leaves
the last entry silent. 15,414 gestures on this code: none broke a rule. The same script on 2d37a66 finds both of round
3's Mediums (165 of 5,571). It models Chrome's events in the harness, runs one resume behaviour and a running clock,
and is not committed.

**Verification:** 182 of 182 in `tests/opening-melody.test.mjs` with `tests/load-gate.test.mjs`. 45 mutations, all caught.
Real Chrome, `http://` and `file://`: one melody in each of eleven gestures.

## PR review — round 4 (gpt-6.3-astra, through `ask.sh`), on e47e7fd — the last round D24 allows

Run, not skipped: round 3 required changes. Rounds used: 4 of 4, none skipped, none interrupted.

<details><summary>GPT's review, verbatim</summary>

# Round 4 verdict — Changes requested

The exact round 3 Medium reproductions are fixed. I found three regressions in this delta and one remaining double-booking case.

I reviewed `2d37a66..e47e7fd` and compared additional event sequences against `origin/main` (`8dfa185`), round 3 and HEAD in memory. All reported results reproduced under both resume modes.

## 1. Round 3 findings

| Finding | Verdict | Evidence |
|---|---|---|
| Previous entry swallows the current entry's Listen click | **Resolved** | Re-entering the same stage now books four notes immediately on click and still has four after the deadline. A same-entry redraw preserves suppression. |
| Late or doubted Play press doubles the cloud destination | **Partially resolved** | Both original reproductions now book four notes. Clock recovery between cleanup and click still produces eight. |
| Ended presses accumulate | **Partially resolved** | Ordinary completed presses are cleaned up. Releases and cancellations arriving after the doubt timeout remain recorded as unreleased. |

## 2. Required changes before merge

### 1. Medium — A released Play press can silence an unrelated cloud entry

**Introduced by this delta.** `js/level-engine.js:53,83–92`

Starting on Garden Basics 5/13 with the signed-in cloud pull outstanding:

| Time | Event |
|---|---|
| 100 ms | Hold Space on Listen. |
| 200 ms | Press Play, moving focus off Listen. |
| 300 ms | Window loses focus. |
| 650 ms | The doubt timeout expires. |
| 700 ms | Return and move the pointer with its button down. |
| 800 ms | Release off Play, without a click. |
| 1,500 ms | Cloud progress lands on Q&A 6/9. |

**Main: 4 notes. Round 3: 4. HEAD: 0.**

`openingPointerEnds()` looks only in `openingPointers`. Once the timeout has moved the press into `openingGivenUp`, its actual release is ignored. The retained `play:true` subsequently vetoes the new opening.

I reproduced the same failure with `pointercancel`, with Home opened and closed by keyboard instead of window blur, and with another pointer pressing afterward.

A player can reach this by switching windows during a drag, returning, releasing elsewhere and leaving the mouse stationary. D12 does not explain losing a stage entered well after that release.

The same lifecycle defect retained **20 of 20** distinct Listen presses released or cancelled after their doubt timeouts, even after another pointer pressed.

### 2. Medium — Navigation forgets a Play press that remains physically down

**Introduced by this delta.** `js/level-engine.js:34–36`

- Enter Garden Basics 5/13 with the cloud pull outstanding.
- At 100 ms hold Space on Listen, then press Play at 200 ms.
- Open Home by keyboard at 400 ms.
- Continue the same package using another input at 1,300 ms.
- At 1,400 ms move the original pointer with `buttons:1`.
- At 1,500 ms cloud progress lands on Q&A 6/9.
- At 2,000 ms release over Play and deliver its click.

| Revision | Before click | After pumping |
|---|---:|---:|
| Main | 4 | 8 |
| Round 3 | 0 | 4 |
| HEAD | 4 | 8 |

`playerEnters()` deletes the Play record unconditionally. Even positive evidence that the original button remains down cannot restore it.

I also reproduced this with keyboard Next on a completed Q&A step, without Home or a cloud load. A touchscreen laptop or combined keyboard/mouse interaction can produce these sequences.

### 3. Medium — An unrelated pointer defeats Listen's late-click suppression

**Introduced by this delta.** `js/level-engine.js:91–97`

On Q&A 6/9:

- 200 ms — press Listen with pointer 7.
- 260 ms — release it.
- 610 ms — the automatic opening books four notes.
- 620 ms — an unrelated pointer presses elsewhere.
- 700 ms — pointer 7's delayed Listen click arrives.

**Main: 4 notes. Round 3: 4. HEAD: 8.**

The new cleanup deletes every released record, including the record needed to recognize the still-outstanding click. Removing the unrelated press restores the correct result.

I reproduced this across a cloud move too. A player using touch and mouse together can trigger the event order if the touch click is delayed. Native delivery of this particular ordering remains unverified.

### 4. Medium — Clock recovery can still double the Play/cloud call

**Pre-existing, unresolved by this delta.** `js/level-engine.js:46–62,85`

Use round 3's Play/cloud reproduction, adding a clock interruption:

| Time | Event |
|---|---|
| 100 ms | Hold Space on Listen. |
| 200 ms | Press Play. |
| 250 ms | Cloud moves to Q&A 6/9. |
| 400 ms | Release Play. |
| 500 ms | Audio clock becomes interrupted. |
| 600 ms | Opening becomes due and waits. |
| 750 ms | Play's record expires. |
| 760 ms | Clock recovers and books the automatic call. |
| 800 ms | Delayed Play click starts the field. |

**Main, round 3 and HEAD each book eight notes.** A suspended clock recovering at the same time gives the same result.

The new loss rule runs only when `bookOpening()` executes. By recovery, the press has been forgotten.

A delayed touch click coinciding with audio recovery can expose this. The manual click occurs on a running clock, so this is distinct from TUN-157's manual request during an interruption.

## 3. Missing tests

Run each under both `RESUME_MODES`.

| Priority | Concrete case |
|---|---|
| **Required** | Finding 1, with both `pointerup` and `pointercancel` after doubt expires. Assert four notes on the subsequent cloud entry. |
| **Required** | Repeat that lifecycle with distinct pointer IDs, then another press. Assert released records do not accumulate. |
| **Required** | Finding 2, preserving the positive `buttons:1` movement after Continue. Assert silence before Play's click and four notes after pumping. |
| **Required** | Finding 3, inserting an unrelated pointerdown into the existing slow-touch test. Assert exactly four notes after the matching click. |
| **Required** | Finding 4, with interrupted and suspended clocks. Assert Play starts and the complete booking count is four. |
| Optional | Keyboard Next while Play remains held over a Space press, followed by matching movement and release. |

**File for later:** native-browser characterization of interleaved delayed touch clicks, and the already disclosed limitation on browsers whose clicks lack `pointerId`. Keep TUN-169's ordinary Play and Stop cases separate.

## 4. Documentation accuracy

- **`DESIGN.md:197` and `README.md:150`** correctly describe entry-local suppression and now acknowledge the missing-`pointerId` limitation.
- Both overstate late-click protection. Finding 3 doubles even when the matching click carries the correct ID.
- Both describe the Play/cloud loss as applying while Play may still click. Finding 1 loses a later opening after a definite cancellation or release. Findings 2 and 4 allow duplicates while a click remains outstanding.
- The review record's assertion that any new press forgets every released one is false for releases delivered after the doubt timeout.

## Verification

- Confirmed the requested HEAD.
- **176/176 opening-melody tests passed.**
- Independently reproduced the findings under both resume modes.
- `git diff --check 2d37a66 HEAD` passed.
- No files changed.

I did not run the full suite, repeat the mutation audit or unpublished fuzz, verify CI, or independently establish native-browser delivery of the additional sequences. The counts above are harness booking counts.

Changes requested at e47e7fd84b099a1d51a3b6fc9a811726f4edc70d

</details>

### Where this stops

I reproduced all four Mediums in the harness, on e47e7fd and on `main` (notes booked; four is right):

| Finding | `main` | e47e7fd | What it takes |
|---|---:|---:|---|
| 1. A released ▶ Play press silences a later level | 4 | **0** | Space held on Listen, Play pressed, the window left and come back to, release off Play, then a cloud load |
| 2. Navigation forgets a Play press still held | 8 | 8 | Space on Listen, Play held across Home and Continue, then a cloud load |
| 3. Another pointer lets a late Listen click double | 4 | **8** | a touch click more than 350 ms after its release, with another pointer pressing in between |
| 4. The clock recovers between release and a late Play click | 8 | 8 | Space on Listen, Play, a cloud load, an audio interruption, a click 400 ms late |

I agree with all four, and nothing is fixed after this round (D24). Three of the four (1, 2, 4) come from one part: **▶ Play
pressed over a Space press, across a cloud move**, the ticket's third case. The ticket's own case (Listen dragged off)
and its second case (Listen held across a cloud move) have no open finding except 3.

**Options for the owner:**

- **A) Merge as it is**, the four findings to Backlog. The everyday cases are fixed. Findings 1 and 3 are new
  against `main`, in gestures few players will ever make.
- **B) Take the third case out of this PR**, giving ▶ Play `main`'s handler back, and move it to TUN-169, which is
  about ▶ Play presses and needs one design for all of them. That removes finding 1, leaves 2 and 4 as they are on
  `main`, and deletes code. Fix finding 3 by remembering a released press for a short fixed time instead of until any
  other press. Then one more GPT round, the fifth, on that delta. **My pick.**
- **C) Fix all four here**, with a fifth round. Not recommended: each round has found one more order of events in the Play
  part, and TUN-132 went through the same with its pointer carry.

## After round 4 — option B (D26)

- **▶ Play over a Space press has `main`'s handler back.** Finding 1 goes with the code that caused it; findings 2 and 4 are
  as on `main` (eight notes there and here) and belong to TUN-169. The three tests of that case went with it; the two
  D12 tests (a Play press dragged off loses the stage's melody) stay and pass.
- **Finding 3, fixed.** A press that ended with no click is remembered for two seconds after its release
  (`OPENING_LATE_CLICK_MS`), not until any other press. GPT's sequence gives four notes, and is a test.
- **Presses that piled up (round 4, under finding 1), fixed.** A release or cancel that comes only after the doubt ran out
  now counts as the press's release, so the next new press two seconds on forgets it. One still held is remembered
  however long. Both are tests.
- **Checked:** 38 mutations, all caught (three more had survived, and I removed their guards as unreachable; **that was
  wrong for one of them**, see round 5); 27,065 random Listen gestures, with a second pointer pressing before a late click, none silent or
  doubled (the fuzz no longer presses ▶ Play); headless Chrome, eleven gestures on `http://` and `file://`, one melody each.

## PR review — round 5 (gpt-6.3-astra, through `ask.sh`), on 92892ac — the one further round D26 allows

Verbatim:

# Round 5 verdict — Changes requested

D26 removes the Play regression and fixes the reported late-click reproduction. I found one new regression in the remaining Listen handler. It suppresses genuine repeat clicks when another mouse button stays down.

## 1. Round 4 findings

I replayed all four sequences against `origin/main` (`9af490c`), round 4 and HEAD under both resume modes. Counts are notes booked. One Q&A call contains four notes.

| Finding | Main | Round 4 | HEAD | Verdict |
|---|---:|---:|---:|---|
| 1. Released Play press silences a later cloud entry | 4 | 0 | 4 | **Resolved.** Both release and cancellation pass. Play no longer creates a retained press. |
| 2. Navigation forgets held Play | 8 | 8 | 8 | **As on main.** TUN-169 under D26. |
| 3. Unrelated pointer defeats late Listen click suppression | 4 | 8 | 4 | **Resolved for the reported sequence.** The cloud-move variant also passes. The two-second limit matters below. |
| 4. Clock recovery doubles Play/cloud | 8 | 8 | 8 | **As on main.** Both interrupted and suspended recovery belong to TUN-169. |

The additional accumulation problem under finding 1 is fixed for delivered `pointerup` and `pointercancel` events. I reproduced zero retained records after cleanup for each of 20 distinct presses.

## 2. Required change before merge

### 1. Low — A fresh Listen click can be swallowed as an old press's late click

**Introduced by this delta.** [level-engine.js, lines 86–93](https://github.com/pad29/music-garden/blob/92892ac8a083a0d785f3af325a9b977625b9c004/js/level-engine.js#L86-L93) and [playback.js, lines 374–382](https://github.com/pad29/music-garden/blob/92892ac8a083a0d785f3af325a9b977625b9c004/js/playback.js#L374-L382).

On Question & Answer 6/9, with the clock running and mouse pointer ID 1 throughout:

| Time | Event |
|---|---|
| 200 ms | Press left on Listen. |
| 220 ms | Also depress the right button, keeping left down. |
| 260 ms | Release left off Listen, keeping right down. `pointermove` reports `button:0, buttons:2`. No click. |
| 610 ms | The automatic opening plays. |
| 1,600 ms | Move back onto Listen with right still down. |
| 1,800–1,860 ms | Press and release left on Listen. Deliver its click. |
| 3,200–3,260 ms | Repeat the left click, still holding right. |

Cumulative bookings under both resume modes:

| Revision | Opening | First fresh click | Second fresh click |
|---|---:|---:|---:|
| Main | 0 | 4 | 8 |
| `e47e7fd` | 4 | 8 | 12 |
| HEAD | 4 | **4** | **4** |

The same reproduction works with the middle button held instead of right. Releasing all buttons and making an ordinary fresh press restores playback.

**Cause.** With another button depressed, the new primary-button press arrives as `pointermove`, not `pointerdown`. Consequently, `openingPointerAgain()` never runs. HEAD's `openingPointerMoves()` ignores the released record, and `openingPressClicks()` keeps returning its old `heard` flag.

This event distinction is specified in [Pointer Events §4.1.1.1](https://www.w3.org/TR/pointerevents3/#chorded-button-interactions). Chromium's [pointer event handling](https://raw.githubusercontent.com/chromium/chromium/main/third_party/blink/renderer/core/input/pointer_event_manager.cc) and [click dispatch](https://raw.githubusercontent.com/chromium/chromium/main/third_party/blink/renderer/core/input/mouse_event_manager.cc) also distinguish these button transitions from click delivery.

A player can reach this by accidentally holding another mouse button during a drag, then trying Listen again. Both subsequent explicit activations disappear.

Recognize a fresh primary-button transition during a chorded interaction while preserving suppression of genuinely delayed clicks. Simply restoring round 4's deletion on every zero-primary-button movement would reintroduce another double-booking case.

I reproduced the handler behavior in the harness. I did not independently exercise this gesture with native mouse input.

### File for later

- **Extreme delayed clicks.** Repeat round 4 finding 3 with release at 260 ms, another pointerdown at 2,261 ms and the matching click at 2,350 ms. Main books four notes and HEAD books eight. Moving the unrelated press one millisecond earlier gives HEAD four. This is the explicit retention boundary. I would characterize native delivery before requiring indefinite retention.
- **Lost-release record retention.** After blur and expiry of doubt, a matching `pointermove` with `buttons:0` and no delivered release leaves `over` at `Infinity`. With 20 distinct IDs, HEAD retains all 20 after a later unrelated press. Round 4 retained none. These records do not defer playback, and real-world accumulation requires distinct IDs with lost releases, so I would treat this as follow-up cleanup.
- Keep the unchanged Play/cloud cases in TUN-169 and the disclosed missing-`pointerId` browser limitation separate.

## 3. Missing tests

Run the timing cases under both resume modes.

| Priority | Concrete case |
|---|---|
| **Required** | The chorded-button reproduction above. Assert four notes at 610 ms, eight after the first fresh click and twelve after the second. |
| **Required** | Press at 200 ms, release at 260 ms, automatic opening at 610 ms, matching ordinary movement with `button:-1, buttons:0` at 620 ms, delayed click at 700 ms. Assert four total. HEAD passes and round 4 books eight. This guards the fix against indiscriminate record deletion. |
| Optional | Release at 260 ms and unrelated pointerdown at 2,260 versus 2,261 ms. Pin the intended retention boundary. |
| Optional | Blur, doubt expires, matching zero-button movement without `pointerup`, then another pointerdown more than two seconds later. Check record cleanup. |
| Optional | Preserve round 4 finding 1's full Play/cloud sequence with both release and cancellation, asserting the subsequent four-note opening. The removal resolves it, but the replacement tests exercise Listen records only. |

## 4. Documentation accuracy

- **DESIGN.md:197 and README.md:150** correctly restore the Play/cloud qualification under TUN-169.
- Both overstate late-click protection. Even a click carrying the correct pointer ID can double after the two-second retention boundary and an intervening pointerdown.
- README's statement that a new press of the same pointer starts afresh is too broad given finding 1. That is guaranteed for a new `pointerdown`.
- The ordinary isolated drag-off timing, reload silence and missing-`pointerId` qualification agree with the implementation.

## Verification

- Confirmed the requested HEAD.
- **174/174 opening-melody tests passed.**
- Independently replayed the reported findings and additional sequences in memory under both resume modes.
- Both requested diff checks passed. The worktree is clean.
- `origin/main` advanced during review to `9af490c`. The apparent TUN-167 removals in the two-endpoint comparison are newer main changes, absent from the PR's merge-base diff.

I did not run the full suite, repeat the unpublished fuzz or mutation audit, verify CI, or independently verify native-browser gestures. No files changed.

Changes requested at 92892ac8a083a0d785f3af325a9b977625b9c004

### Where this stops

**Not clean, so nothing is patched after this round (D26).** The PR stays an open draft and waits for a design review.

I agree with the finding and reproduced it in the harness (notes booked at the opening, after the first click, after the
second): `main` 0, 4, 8; e47e7fd 4, 8, 12; 92892ac **4, 4, 4**. It is my own regression. Round 4's code forgot a given-up
press as soon as its pointer moved with the primary button up. I took that guard out while preparing option B, because its
mutation survived and I reasoned that a new press always begins with a `pointerdown`. With another mouse button held it
does not: it arrives as a `pointermove`. Neither the fuzz nor the Chrome gestures hold two buttons.

**For the design review:**

- GPT's warning holds: putting the guard back as it was lets an ordinary move between a release and a late click bring back
  the second copy. What ends a remembered press is the primary button going *down* again, by `pointerdown` or by a move.
- GPT's two required tests, and the two documentation points: `DESIGN.md` and `README.md` overstate the late-click
  protection (two seconds, then another press), and `README.md`'s "a new press of the same pointer starts afresh" is true
  only of a `pointerdown`.
- Its two items to file for later are recorded above and not filed: both belong to code that is not on `main`.
- Five rounds have each found something in how presses are followed, so the question to settle first is whether the
  late-click protection is worth its cost, or a press given up on may simply play a second copy.

---

# Design A — "postpone and yield" (chosen 2026-12-24, D28; built 2026-12-26)

## The problem, for a reader starting here

A level's opening melody (an echo level's phrase, or a Question & Answer call) plays by itself once, about 350 ms after the
level appears. On `main`, pressing 🔊 Listen cancels it at the `pointerdown`, because Listen's click will play it. If the
player slides off the button, no click comes and the level stays silent.

This branch tried to fix that by following each press from pointer down to click. Five GPT reviews each found another order
of events it got wrong. The cause is always the same: a booked melody could not be taken back, so the code had to know
whether a press would still bring a click, and later which press a click belonged to. Browsers do not say either reliably.
Design A needs neither answer.

## The design

The automatic melody is a guest: it gives way to Listen. No press is followed.

1. **Postpone.** A primary `pointerdown` on Listen no longer cancels a pending melody. If its 350 ms timer
   (`openingTimer`) is running and the audio clock is running, the 350 ms start again. In every other state the press
   changes nothing: a suspended or interrupted wait keeps its expiry (`openingWaits`, `openingUntil`), a timer pending on a
   clock that is not running keeps its time, and what Space keeps aside (`openingReady`) stays aside.
2. **A volume node per automatic copy.** `bookOpening` books the melody through a gain node of its own. It is the only
   route from that copy's `voice()` outputs to `voiceBus` and `reverb`, for synths, samples and the loading fallback alike.
3. **Yield to Listen.** Listen's click (pointer, Space or Enter) always plays its phrase. First it fades a live automatic
   copy: an explicit ramp of about 15 ms on that node's own context clock, from its `currentTime`. Then the node is
   forgotten. A node of another audio context is ignored.
4. **Yield to another level.** A real entry change fades the old entry's melody too. A redraw of the same stage does not.
   So two automatic copies never overlap.
5. **Unchanged:** the Space path (TUN-132), silence after a reload until Listen (D7), ▶ Play over a held Space cancelling the
   melody and losing it if dragged off (TUN-132 D12), Home (leaving it starts the pause afresh), the suspended half-second.

**▶ Play does not fade anything (TUN-169).** Mind where the fade goes: `spendOpening()` is called by Listen's click *and* by
Play, so the fade belongs in Listen's click, not there. An entry change already goes through `leaveOpening()`.

There are no window listeners, no `pointerId`, no timers per press and no remembered presses. Expect 25 to 35 lines in
`js/level-engine.js`, `js/playback.js`, `js/goal-helpers.js` and `js/audio.js`.

**What it overrides in the ticket (D28):** "it never silences booked notes" no longer holds, and "a completed press spanning the
deadline still books Listen's copy only" becomes cost 2 above.

## What each case does

The row numbers are the ones GPT's reviews use. "In turn": two full copies, one after the other. "Cut start": the first notes
are heard, then the full melody.

| # | Case (where it was found) | `main` | Design A |
|---|---|---|---|
| 1 | Listen dragged off, released elsewhere (the ticket) | silence | one |
| 2 | A touch taken over for a scroll | silence | one |
| 3 | Listen held across a cloud move to another level | two at once | one; cut start or in turn if held past the new level's melody |
| 4 | Home opened and closed with Listen held, then the click (rounds 1, 2) | one | cut start, or in turn if the melody had finished |
| 5 | The window loses focus with Listen held, then the click (round 1) | one | the same as 4 |
| 6 | Tests that accept an automatic copy for the click's (round 1) | – | assert right after the click |
| 7 | An unrelated focus change delays the melody (round 1) | – | cannot occur; see open point (b) |
| 8 | A new drag revives a lost press (round 2) | one | cannot occur, nothing is held |
| 9 | An older entry's press swallows this entry's click (round 3) | one | cannot occur, no click is swallowed |
| 10 | Ended presses pile up (rounds 3, 4) | – | cannot occur, none are kept |
| 11 | A slow touch's late click, another pointer in between (round 4) | one | cut start |
| 12 | A click more than two seconds late (round 5) | one | cut start, or in turn |
| 13 | Another mouse button held, Listen clicked again (round 5) | plays each time | plays each time |
| 14 | A released Play press silences a later level (round 4) | one | one |
| 15 | Play over Space across a cloud move (the ticket's third case) | two at once | as on `main`: TUN-169 |
| 16 | The same, Play held across a navigation (round 4) | two at once | as on `main`: TUN-169 |
| 17 | The same, the clock recovers before a late Play click (round 4) | two at once | as on `main`: TUN-169 |
| 18 | Play pressed at 340 ms, clicked at 360 ms, no Space | two at once | as on `main`: TUN-169 |
| 19 | ■ Stop pressed, a redraw makes it Play, then the click | two at once | as on `main`: TUN-169 |
| 20 | Play over Space on one level, dragged off (D12) | silence | silence, unchanged |
| 21 | An ordinary press held through the melody (design review 1) | one | in turn (cost 2) |
| 22 | Listen dragged off, then Play clicked at 500 ms (design review 2) | one | two at once (cost 3); see open point (a) |

## Still open, for whoever builds it

**(a) First, have GPT check one measurement.** GPT's second design review calls row 22 a newly introduced regression (its finding
1, High). I measured `main` (a786aa9) in the test harness: on Question & Answer 6/9 with a running clock and **Listen never
touched**, Play clicked at 500 ms already books eight notes, four automatic and four from the field.

| Play clicked at 500 ms | `main` | this branch |
|---|---:|---:|
| Listen untouched | **8** | 8 |
| Listen pressed at 100 ms and dragged off at 150 ms | 4 | 8 |

So my reading is that `main` avoids the double after a drag-off only because it has lost the melody, and that any fix of this
ticket brings back the overlap TUN-169 is about. **GPT has not seen or checked this measurement.** The build starts with GPT's
check of it. The owner has accepted the outcome (D28, item 3) on the strength of my reading.

**(b) GPT's note on round 1's unrelated-focus delay.** In its second design review, under A+, GPT wrote that it "needs an explicit
guard because main's `openingKeyGone(0)` can consume pointer-held `openingReady`". It went unanswered in my report that
night. My answer now, not checked by GPT: it concerns A+, where a pointer press keeps a melody aside in `openingReady`. In A only
a Space press does, and there `openingKeyDown` is set, so a blur with no Space press finds nothing to consume. Have GPT confirm
that with (a), and keep the test: drag off Listen, then Tab away before the melody; its time does not move.

**(c) The tests GPT requires before merge**, from its first design review, and where each goes:

| GPT's test | Severity | Where |
|---|---|---|
| Empty echo field and pinned Q&A cursor, Play before and after the first attack | High | **TUN-169**, if Play is ever to fade the melody. Here: one test that Play books and fades exactly what `main` does |
| Suspended expiry at 850 versus 851 ms, with repeated presses, Home and interruption recovery | High | here |
| Long completed Listen press through the entire phrase | High | here; the outcome is two full copies in turn (D28, item 2) |
| Cloud move after the previous automatic booking, with same-stage redraw and fresh re-entry | High | here |
| Synth, decoded sample and loading fallback routing, dry output and reverb separately | Medium | here |
| Fade immediately before an attack, during it, and across a frozen clock | Medium | here |
| Rows 1–20 under both resume modes, advancing audio time and pumping the entire field | Medium | rows 1–14 and 20 here; **15–19 to TUN-169** |
| Real-browser audible checks on HTTP and `file://`, with touch, repeated clicks, D7, D12 and Stop | Medium | here; what only an ear can judge goes to the owner's playtest |

Three more, from the second review and round 5:

- Suspended from entry, Listen pressed at 300 ms and dragged off, an unrelated tap at 1,000 ms: silence (its finding 3).
- Round 5's second mouse button: each fresh click plays.
- Round 5's delayed click after ordinary movement: the click plays, and the automatic copy is faded.

Tests that count booked notes must count what can be *heard*: booked and not faded. Some TUN-125 and TUN-132 tests assert that
nothing is booked while the press is down; list each one that changes, and why.

**(d) Practical.**

- Take the press tracking out first: `js/level-engine.js`, `js/playback.js`, `DESIGN.md` and `README.md` go back to `main`'s
  versions, on this same PR. Of the tests, keep those that describe what the player hears.
- `main` has moved since this branch last merged it (8dfa185), in `js/level-engine.js` and `README.md` among others.
- The ticket says size S. With `js/audio.js` and new audible tests in it, I would call it M.
- GPT has not reviewed the design in exactly the form above. Points 1 (nothing changes unless the clock is running) and 4 take
  the remedies of its second review.
- My estimate was 60 to 75 minutes and one or two GPT rounds.

## How the design got here

- **The first draft** also let Play's click fade the melody, and restarted a suspended wait on a press. GPT's first review
  removed both.
- **Alternatives, not chosen.** *A+*: A, and the melody also waits while Listen is held, with one remembered press. *B*: a click on
  Listen while the melody sounds does nothing. *C*: repair only round 5's finding, or drop the late-click protection, on the
  old approach. *D*: leave `main` as it is.

## Design review 1 (gpt-6.3-astra, through `ask.sh`), 2026-12-24, 9:06 PM Central — on the first draft

<details><summary>GPT's review, verbatim</summary>

**Verdict — the gain approach is worth pursuing, but the proposed rule has two serious regressions.** I would reject the draft as written. Reviewed against `origin/main` at `a786aa9`, without running tests or changing files.

### 1. Wrong assumptions

1. **High — Play does not necessarily replace the opening.** Enter *Answer the Garden* with an empty field. The opening books at 350 ms. Click Play at 400 ms. Main plays the three-note echo. The proposal fades it before its first note and plays an empty field. **The player hears nothing.** Q&A has the same problem if the cursor is pinned beyond the call. `start()` honors that pin.

2. **High — `releaseOpening()` renews a live suspended wait.** Suspended at 350 ms, expiry at 850 ms. Listen down at 800 ms, drag off. `releaseOpening()` clears the wait and schedules another deadline at 1,150 ms, potentially granting another half-second until 1,650 ms. An unrelated tap at 1,400 ms can now play the stale melody. This defeats TUN-132's expiry rationale. A pointer press must preserve the existing absolute expiry.

3. **Medium — one gain controls every voice, but cannot retract existing reverb.** Synth, decoded samples and loading fallbacks all converge on `out` in `voice()`. Route that exclusively through the private gain, then to both existing destinations. The shared convolver already holds up to 1.6 seconds of sound. Its [reverb tail](https://www.w3.org/TR/webaudio-1.0/#tail-time) survives the fade. A note starting during the 15 ms ramp can also sound briefly. “Never two at once” and “notes not yet begun never sound” are false literally.

4. **Medium — the gain needs an entry lifetime.** Listen down at 100 ms, automatic booking at 450 ms, cloud move at 500 ms, destination booking at 850 ms, click at 900 ms. Overwriting the gain leaves the first melody audible underneath the destination. Main cancelled that first melody. Specify retirement on entry changes, preserving same-entry redraws.

5. **Medium — a frozen clock freezes the fade too.** Schedule against the gain's own context clock, with an explicit ramp start. On recovery, the fade resumes alongside scheduled audio. Manual Listen during interruption retains TUN-157's uncertainty. Main never replaces an initialized context, but a future replacement must discard stale handles and ignore old context callbacks.

### 2. The case table overclaims

6. **High — rows 3–5, 11–12 and 15–19 cannot promise one full copy.** Hold Listen at 200 ms for five seconds. The automatic phrase finishes, then the click plays it again. Main plays once. This requires neither a lost release nor an exotic browser. Row 12 acknowledges it but understates its reach.

7. **Medium — row 15 already has a cut start in the recorded reproduction.** Cloud entry at 250 ms, booking at 600 ms, first attack at 720 ms, Play click at 800 ms. Row 11 likewise starts at 670 ms before its 700 ms click. Row 18 works for the unchanged, unpinned Q&A field.

8. **Medium — repeated abandoned presses can postpone indefinitely.** Down at 300, 600, 900 ms and so on continually resets the timer. Home adds another restart. An already-booked opening gets no postponement whatsoever.

### 3. Simpler design

9. **Medium — retain yield, narrow its scope.** Postpone only an actual pending timer. Preserve clock waits and Space deferral. Give each automatic entry a cancellable gain. Listen always replaces it. Play fades it only when the field actually supplies the call from its beginning. Retire the previous gain on entry change. Keep D7 and D12.

   **B** is preferable only if uninterrupted automatic playback outweighs genuine repeat clicks. It still needs press tracking and leaves TUN-169 unresolved. **C** knowingly restores overlapping copies. I would choose neither.

### 4. Costs requiring owner agreement

10. **High — the owner must approve a changed definition of “once.”** The draft admits cut starts but also permits two complete renditions from one ordinary held press. Approval is needed for that, silencing booked notes, and cutting already-playing openings on navigation. D26 also separated Play into TUN-169. Combining the work requires an explicit scope decision.

11. **Low — fifteen lines is optimistic.** Entry retirement, expiry preservation, Play eligibility, audio-clock handling and meaningful gain-aware tests are substantive work. Booking counts alone cannot establish audible behavior.

### 5. Required before merge

- **High** — Empty echo field and pinned Q&A cursor, Play before and after the first attack.
- **High** — Suspended expiry at 850 versus 851 ms, including repeated presses, Home and interruption recovery.
- **High** — Long completed Listen press through the entire phrase, with the owner-approved outcome.
- **High** — Cloud move after the previous automatic booking, including same-stage redraw and fresh re-entry.
- **Medium** — Synth, decoded sample and loading fallback routing, checking dry output and reverb separately.
- **Medium** — Fade immediately before an attack, during it, and across a frozen clock.
- **Medium** — Rows 1–20 under both resume modes, advancing audio time and pumping the entire field.
- **Medium** — Real-browser audible checks on HTTP and `file://`, including touch, repeated clicks, D7, D12 and Stop.

**Sound with the changes above**

</details>

### My answers

1. **High, Play does not necessarily replace the opening. Agreed;** my draft was wrong. Play fades nothing here.
2. **High, a live suspended wait is renewed. Agreed.** A press leaves it and its expiry alone.
3. **Medium, one gain cannot retract existing reverb. Agreed.** The reverb of a note already heard stays. Listen's first note
   comes 120 ms after the click, so the 15 ms fade is over by then.
4. **Medium, the gain needs an entry lifetime. Agreed on the fault.** I first kept `main`'s behaviour, a started melody finishing in the next
   level. After GPT's second review (its finding 10) **I took its remedy**, and the owner said yes to it (D28, item 1).
5. **Medium, a frozen clock freezes the fade too. Agreed.** The fade runs on the node's own clock and resumes with the
   notes. Listen during an interruption stays TUN-157's.
6. **High, the table cannot promise one full copy. Agreed,** and it is worse than `main`. The owner accepted it (D28, item 2).
7. **Medium, rows 11 and 15 already have a cut start. Agreed;** the table above is corrected.
8. **Medium, repeated abandoned presses can postpone indefinitely. True, but I rejected it as a problem:** each restart needs a deliberate
   press on Listen, and the melody plays 350 ms after the last. GPT withdrew it as a required change (second review,
   finding 11).
9. **Medium, retain yield, narrow its scope. Agreed,** and Play is out completely (D26), not only where the field lacks the call. B
   and C are not taken, as GPT advises.
10. **High, the owner must approve a changed definition of "once". Agreed;** D28 does.
11. **Low, fifteen lines is optimistic. Agreed:** 25 to 35, and tests of what can be heard.

## Design review 2 (gpt-6.3-astra, through `ask.sh`), 2026-12-24, 9:11 PM Central — on A as revised, and A+

What GPT read as A had two differences from the design above: a press restarted a pending timer even when the clock was not running, and a
level change did not fade the melody.

<details><summary>GPT's review, verbatim</summary>

**I would choose A.** Both designs make Play worse in one ordinary sequence. A+ also lets a single missing event silence a later level.

Reviewed against `origin/main` at `a786aa9`. No tests run or files changed. Times below assume a running clock unless stated otherwise.

## 1. Faults in A

1. **High — Play doubles where main plays once. Also affects A+.** On Q&A 6/9, press Listen at 100 ms, drag off at 150, click Play at 500 with count-in off. Main plays the field once. A books the automatic call at 450, A+ at 350. Their first notes sound at 570 and 470 respectively, against the field starting at 530. Both give eight notes instead of four. **Unchanged Play code does not mean unchanged Play behavior.** This regression needs resolution under D26.

2. **High — an ordinary completed press can give two complete renditions.** Press Listen at 200 ms, hold five seconds, release on Listen. The automatic phrase finishes before the click plays another. Main gives one. No lost event, cloud load or unusual browser behavior is needed. A shorter hold gives a false start instead.

3. **Medium — postponement can extend the suspended-clock opportunity.** Suspended from entry, Listen down at 300 ms, drag off, unrelated tap at 1,000. A starts waiting at 650 and accepts recovery until 1,150. Without postponement the expiry was 850. The live-wait fix is correct, but postponing the initial deadline still permits the surprise TUN-132 sought to avoid.

4. **Medium — the gain cannot guarantee a clean replacement.** Book at 550 ms, click at 665. The first attack at 670 falls inside the fade. A fragment can reach both outputs, and the shared reverb survives. The proposed routing covers synth, samples and loading fallback correctly.

## 2. Faults in A+

5. **High — a lost release can silence an unrelated entry indefinitely.** Touch Listen at 200 ms, lose the release without window blur, cloud-move at 500. The destination becomes due at 850 and stays aside. Another finger taps the garden at 1,500. Still silent. Main plays the destination. Even a matching mouse move with `buttons:0` cannot heal this design. Require a bounded escape from an orphaned hold.

6. **Medium — the stated 350 ms recovery is conditional.** Press at 200 ms, release at 260, unrelated pointer down at 620, delayed click at 700 (round 4 finding 3). The timer remains due at 350, so the first attack is **470**, not 730. The player hears 230 ms before the restart. A gives a shorter fragment beginning at 670. Neither needs the unrelated pointer to fail.

7. **Medium — blur and Home still abandon physical presses.** Down at 200, blur at 300, matching movement with `buttons:1` at 400, click at 700. A+ ignores the movement and can sound from 470. Round 1's blur finding returns audibly. In the exact rounds 1–2 Home sequence, booking at 1,350 and clicking at 1,400 is safe audibly because the first attack is at 1,470. Move the click to 1,600 and the false start returns.

8. **Medium — the wrong pointer can end a hold.** Pointer 7 down on Listen at 100, pointer 8 down at 150, pointer 7 releases and clicks at 200. That click clears pointer 8's hold. Cloud entry at 250, automatic attack at 720, pointer 8 clicks at 1,000. Another false start. Matching releases by ID does not protect against unconditional click cleanup.

9. **Low — a different mouse button controls recovery.** Repeat round 5's left-down, right-down, left-up-off sequence at 200/220/260 ms. Leave right held for ten seconds. No automatic melody until right comes up. Genuine left clicks still work, so round 5's swallowed clicks **do not** return.

**Other prior findings.** Round 2's unrelated drag cannot revive a cleared hold. Round 3's swallowed re-entry click and accumulated records disappear. Round 4's released-Play veto disappears, and its existing Play/cloud doubles remain as on main. Round 1's unrelated-focus delay needs an explicit guard because main's `openingKeyGone(0)` can consume pointer-held `openingReady`.

## 3. Findings I reconsidered

10. **Medium — finding 4, keep, with narrower reasoning.** Book at 450, cloud move at 500, destination booking at 850, click at 900. The old melody first sounds at 570, entirely in the wrong level. Fading at 850 fixes overlapping automatic copies but still teaches the wrong phrase for 280 ms. A destination without an opening lets it finish. Retire the gain on actual entry changes, preserving same-entry redraws.

11. **Low — finding 8, withdraw as a required change.** Abandoned presses at 300, 600 and 900 postpone booking until 1,250. Every extension requires another deliberate Listen press, and recovery after the last is bounded. That is defensible. A+ has the more serious indefinite delay from one press.

## 4. Owner decisions

12. **High — A.** Does a five-second completed Listen press count as an explicit replay after an automatic rendition? If yes, accept the two copies and shorter false starts. If “once” includes that gesture, reject A as specified.

13. **High — A+.** When a press remains physically held and a lost release are indistinguishable, which failure is preferable? A bounded timeout eventually permits a false start. The proposed unlimited hold permits permanent silence across a cloud move. I would reject the latter.

14. **High — both.** Decide whether the newly introduced Listen-drag-then-Play double in finding 1 is acceptable under D26, and whether an old entry may start sounding after the destination appears. D7 and D12 themselves survive both designs.

A: Sound with the changes above
A+: Sound with the changes above
I would build: A, because its ordinary long-press compromise is predictable and a missing pointer event cannot silence future levels.

</details>

### My answers

1. **High, Play doubles where `main` plays once. The sequence is real; I disagree that A introduces the overlap.** See open point
   (a): `main` does it whenever Listen is not touched. GPT has not checked that.
2. **High, an ordinary completed press can give two renditions. Agreed;** accepted by the owner (D28, item 2).
3. **Medium, postponing can extend the suspended-clock opportunity. Agreed.** A press restarts the pause only while the clock runs.
4. **Medium, the gain cannot guarantee a clean replacement. Agreed, as a limit.** A click just before a note's attack can let a
   fragment through, and reverb stays.
5. **High, in A+ a lost release can silence an unrelated entry. Agreed.** It is why I recommended A over A+.
6. **Medium, A+'s 350 ms recovery is conditional. Agreed.** For A it means what GPT says: a short fragment before the restart.
7. **Medium, A+ still abandons physical presses at blur and Home. Agreed;** A+ is not chosen.
8. **Medium, in A+ the wrong pointer can end a hold. Agreed;** A+ is not chosen.
9. **Low, in A+ a different mouse button controls recovery. Agreed;** A+ is not chosen.
10. **Medium, the gain retires on an entry change. Agreed now;** design point 4.
11. **Low, repeated presses: withdrawn by GPT** as a required change.
12. **High, A's owner decision. Answered:** yes (D28, item 2).
13. **High, A+'s owner decision. Not needed;** A+ is not chosen.
14. **High, both designs' owner decision. Answered:** the double after a drag-off stays until TUN-169 (D28, item 3), and an old melody is
    faded on a level change (D28, item 1).

The note under finding 9, on round 1's unrelated-focus delay, is open point (b).

---

# Build of design A (2026-12-26, a fresh session)

The owner's standing delegation (D24) was reused on 2026-12-26, relayed by the coordinator: up to four GPT PR review rounds,
the first included; stop if round 4 is not clean, if a new High or Blocker appears in round 2 or later, or to change the
approach. The count starts afresh with this build.

## Before building: GPT's check of the Play measurement (open points a and b)

The measurement was repeated on `main`'s code with the audio clock moving. Question & Answer 6/9, times in ms from the entry, the
same under both resume modes; "A" is `main` with the one effect design A has on this sequence.

| | Notes | Automatic attacks | Field attacks |
|---|---:|---|---|
| 1. `main`, Listen untouched, Play clicked at 400 | 8 | 469, 747, 1025, 1302 | 430, 708, 986, 1263 |
| 2. `main`, Listen untouched, Play at 500 | 8 | 469, 747, 1025, 1302 | 530, 808, 1086, 1363 |
| 3. `main`, Listen down 100, dragged off 150, Play at 500 | 4 | none | 530, 808, 1086, 1363 |
| 4. A, the same gesture as 3 | 8 | 569, 847, 1125, 1402 | 530, 808, 1086, 1363 |
| 5. `main`, Listen untouched, Play at 340 | 4 | none | 370, 648, 926, 1203 |
| 6. A, Listen down 100, dragged off 150, Play at 440 | 4 | none | 470, 748, 1026, 1303 |

GPT (`gpt-6.3-astra`, fresh, read-only), verbatim. Its question 3 was whether the form to be built has a Blocker or High the record does
not list:

> **Q1 — WITHDRAW the High finding.** Verified both `js/` diffs are empty. Reproduced all six rows under both resume modes.
>
> The measurement is fair for scheduled notes. It simulates A’s timer restart without assuming the resulting overlap. One minor error: the fake audio clock advances after timer callbacks, making automatic attacks 1 ms early. Correcting that in memory preserved every count and confirmed matching pitches.
>
> The identical gesture genuinely changes from four notes to eight. But main already exhibits the same overlap with Listen untouched. D28 explicitly accepts this consequence until TUN-169. **Severity now: informational, no prerequisite to building A.**
>
> **Q2 — Confirmed.** Only `bookOpening()` populates `openingReady`, and only while `openingKeyDown` is nonzero. A pointer-only blur therefore cannot restart the timer. The guard concerned A+ exclusively. Keep the regression test.
>
> **Q3 — None.** No additional High or Blocker found in the recorded design.
>
> Q1: WITHDRAW (informational). Q2: Confirmed, no guard needed. Q3: None.

So its High of the second design review is withdrawn, and nothing had to be settled before the build.

## What was built

- The press tracking is out: `js/level-engine.js`, `js/playback.js` and the docs went back to `main`'s versions first, and `origin/main`
  was merged in.
- **Postpone:** `openingPress()`, from Listen's primary `pointerdown`. **A gain per automatic copy:** `bookOpening()`. **Yield:**
  `hushOpening()`, from Listen's click and from `leaveOpening()`.
- **Two departures from the text above, both smaller than it.** `js/audio.js` and `js/goal-helpers.js` are untouched: `bookOpening()` borrows
  `voiceBus` and `reverb` for the length of the booking, as `bookColumn()` does, so every voice follows without a new parameter. And
  the code is about 20 lines, not 25 to 35.
- Two comments and two doc sentences said a dragged-off Play press is lost "as Listen's is: TUN-155". Listen's no longer is; they now
  name the owner's D12.

## Tests

- **The fake audio changed:** its clock moves with the timers, its gain nodes keep what is written to them, and `copies()` counts the notes
  that are *heard*: booked, and not faded before they begin.
- **Existing tests whose assertions changed: three.**
  1. TUN-132 L1, Space down and then a pointer press on Listen, dragged off, then blur: expected silence, because the press cancelled. A press
     leaves what Space keeps aside, so the call now plays once after the pause.
  2. TUN-132 (Low), Listen during a live suspended wait: expected nothing *booked* before the click. Now nothing has *sounded* before it, and one
     phrase is heard.
  3. "Listen plays the melody every time it is pressed": the last click came while the automatic copy was about to begin, and counted two booked copies.
     It now comes after the melody.
- **New:** 30 cases under both resume modes (two of them ported from GPT's test pass, below), and two that need one. Of GPT's table in (c): all its rows marked "here", with the row for Play
  as "books and fades exactly what `main` does". Rows 15 to 19 are TUN-169's.
- **Mutations:** 24, on every new line, and five more after GPT's test pass and round 1. All caught.

## GPT's test pass (gpt-6.3-astra, fresh, through `ask.sh`)

Verbatim:

**Two findings, both reproduced on HEAD and `origin/main` under both resume modes. No new regression attributable to TUN-155 found.**

1. **Medium — Studio navigation leaves the next cloud entry silent.** Reload signed in on Q&A 6/9 with the cloud response pending. At 0 ms open Home → Studio. At 450 ms let the cloud load Garden Basics 5/13. Expected three echo attacks at 920, 1198 and 1476 ms. Actual zero. Studio never clears `openingQuiet`. Main behaves identically.

2. **Medium — An earlier Listen overlaps the next level’s automatic melody.** Enter Q&A 6/9 at 0 ms, press Listen at 100 ms, interrupt the clock and click at 150 ms. Cloud moves to Garden Basics 5/13 at 450 ms. Recover at 1000 ms. Expected only the destination echo. Actual seven attacks, with both phrases starting together at 1120 ms. Main behaves identically. This is a design gap because only automatic copies can be faded.

**Weak tests.** Five selected TUN-155 cases survived an in-memory mutation reversing pitch order. `copies()` sorts pitches independently of attack times. The 15 ms fade test also survived removing Listen’s replacement phrase while interrupted. Both weaknesses reproduced under both modes.

**Added** [opening-melody-yield.test.mjs](tests/opening-melody-yield.test.mjs). Ran the requested command. **8 tests, 4 passed, 4 failed**, with both findings deliberately left red. The passing cases caught all four targeted mutations. No other files changed.

Additional probes found no routing leak or stale automatic copy across Jam, power-card reveal, Next, quests, Studio or sign-in.

**Unverified:** audible sound, native browser event delivery and touch hardware. No browser or full-suite run attempted.

### My answers

1. **Medium, the Studio leaves the next cloud entry silent. Agreed, not fixed here.** Reproduced on `main` and on this branch with GPT's
   test. It is not about Listen and not new, so it is filed: TUN-172.
2. **Medium, an earlier Listen overlaps the next level's melody. Agreed on the fact; I would not call it a gap to close here.** D28 lets the
   *automatic* melody be faded. Listen's own copy is the player's, and what Listen does during an interruption is TUN-157's question, so the case is
   recorded there. `main` also doubled the *automatic* melody in this sequence; design A fixes that half, and GPT's test of it is kept.
3. **Weak tests. Agreed, fixed.** `starts()` now gives each note's pitch with its time, so a reversed phrase fails; the fade test asserts Listen's
   whole phrase, after recovery on the frozen clock.
4. **The added file is not kept as a file.** It carried a second harness of about 60 lines. Its two passing cases (four of the eight tests) are ported
   into `tests/opening-melody.test.mjs`; the two failing ones belong to the tickets above.

## In a real browser

Headless Chrome, a throwaway profile, native mouse, touch and keys through DevTools, the melody bus recorded. All fourteen gestures on `http://`,
eleven on `file://` (not there: the touch scroll, Space, Play then Stop).

- No press, a mouse drag-off, a right click, a touch the browser took for a scroll: the four notes once.
- A quick click, a quick tap, Space held from 200 to 600 ms: Listen's copy only.
- A slow click (150 to 1,000 ms) and Enter at 700 ms: the melody stops, the bus reads 0.000 just before Listen's first note, then the whole phrase.
- Held until 3,300 ms: two whole copies in turn. Clicks at 2,500 and 4,600 ms: one more copy each.
- Another level at 700 ms: one note heard, then nothing. D12's Play press over Space, slid off: silence, as decided.

Not checked: sound by ear, a real phone, Safari, Firefox.

## PR review of design A — round 1 of 4 (gpt-6.3-astra, through `ask.sh`), on ccb551c

Verbatim:

1. **Changes required before merge** — No runtime defect found. The borrowed buses are restored correctly, and the three changed assertions are justified by D28. All 59 selected tests passed.

2. **Missing tests**
   - **Medium, required** — `tests/opening-melody.test.mjs:1621–1635` does not prove that a pending timer keeps its deadline on an existing stopped clock. `suspendedNav()` has no audio context at the 300 ms press, and the interrupted case recovers after either possible deadline. Initialize a suspended context before entry, drag off at 300 ms, then verify recovery at 850 ms plays once and 851 ms stays silent. Separately, interrupt at 200 ms, drag off at 300 ms, recover at 400 ms and assert immediate booking. Main cancels both melodies.

3. **Documentation errors**
   - **Low** — `js/level-engine.js:57–58` says notes not yet begun are never heard. The new fade test explicitly expects a fragment when clicking at 664 ms before the 670 ms attack. Only attacks at or beyond the fade’s end are suppressed.
   - **Low** — `DESIGN.md:197` and `README.md:150` should specify that postponement requires both a pending timer and a running audio clock.
   - **Low** — `tests/opening-melody.test.mjs:1650` overstates “before the melody the field only.” Its own 100 ms drag-off and 500 ms Play case expects both copies before the first automatic attack at 570 ms. Main gives only the field for that gesture. This is the accepted D28 outcome.

Changes requested at ccb551c6a6e8caa2575d9063b8485fb7f06cdf94

### My answers — all agreed; fixed in the commit after ccb551c

- **Missing test (Medium, required).** Added, both halves, under both resume modes. GPT is right that the clock check was tested only with no
  audio context at all. A mutation that restarts the pause whenever a context exists, running or not, survived before and fails the new test.
- **The code comment, the two docs and the test title (Low).** Corrected in GPT's sense.
