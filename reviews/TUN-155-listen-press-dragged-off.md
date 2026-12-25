# TUN-155 — Keep a level's opening melody when a press on 🔊 Listen is dragged off and brings no click

Branch `orchestrator/listen-drag-melody/root` · Size S · follows TUN-132 (`reviews/TUN-132-opening-melody-gaps.md`)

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
