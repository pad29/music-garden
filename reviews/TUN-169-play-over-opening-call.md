# TUN-169 — Play a Question & Answer call once when ▶ Play is pressed just as the level's opening melody is due

Branch `orchestrator/music-garden-98/root` · Size S · built on TUN-155 (`reviews/TUN-155-listen-press-dragged-off.md`, design A)

## Plan (Claude)

**Cause.** The automatic call is booked at 350 ms and ▶ Play fades nothing, so a click after that plays the field's call over it.
Following each Play press until its click was tried in PR #253 and came out: every review round found another order of events.

**One rule for every Play press, with no press followed** (TUN-155's design A, extended to Play). ▶ Play *takes the call over* when its
own sweep will play all of it: the stage has a call, every note of it is on the field, and the sweep starts at the first column. Then

1. **the click fades the automatic copy** (`hushOpening()`, as Listen's click does) before the field starts. The fade is 15 ms and the
   field's first note comes 30 ms after the click;
2. **the press restarts a pause that is running** (`openingPress()`, as Listen's does), so an ordinary click comes before the call
   begins, and a press dragged off still leaves the call to play once, 350 ms after the press.

Otherwise ▶ Play does what it does on `main`: an echo level (the phrase is not on the field: fading it for an empty field would leave
silence), a cursor pinned past the start, a call the player has taken a note out of. This is the scope GPT recommended in TUN-155's
design review 1, finding 9: "Play fades it only when the field actually supplies the call from its beginning." The rule is read afresh at
the press and at the click, so a cloud move in between changes nothing.

**Unchanged:** a Play press while Space holds Listen cancels the melody and loses it if dragged off (TUN-132 D12); a press on ■ Stop and
a right-click hold nothing; Jam and the reveals fade nothing.

**The ticket's constraint** "a fix defers the booking; it never silences booked notes" rested on booked notes being out of reach. TUN-155
gave the automatic copy a gain of its own, and the owner accepted its fade for Listen and for a level change (D28), with Play doubling
the call only "until TUN-169". Deferring alone meets the ticket's first case and none of the three in its third comment.

**Files.** `js/level-engine.js` (the comment block), `js/playback.js` (`start()`'s first column gets a name, the click and the press),
`tests/opening-melody.test.mjs`; `DESIGN.md` and `README.md` (both say that Play fades nothing).

**Tests**, under both resume behaviours: the ticket's four; its second comment (■ Stop that a redraw turns into ▶ Play); its three
Space-and-cloud sequences; a slow press; an echo level, a pinned cursor and a missing call note as on `main`; a frozen clock.
**Two existing tests change:** "TUN-132 round 3: ▶ Play pressed with no Space press on Listen, then dragged off" expects the call at
350 ms with Play held from 200 ms, and it now comes at 550 ms (the ticket foresaw this); "TUN-155 ▶ Play fades nothing, as on main"
pinned the double this ticket removes.

## Design checkpoint

No stop. The ticket is not `needs-owner`, and the rule follows from two decisions of the owner's: "The melody should play once", and
D28. That a slow Play press can cut the call short is the one thing worth the owner's ear; it is under *Choices*.

## Choices I made that the owner might overrule

- ▶ Play clicked after the call has begun gives a cut beginning and then the field, call and all, as 🔊 Listen does since D28. The
  alternative is what `main` does: both at once.
- On an echo level, or with the cursor pinned past the start, Play and the automatic melody can still sound together, as on `main`.

## Build and tests (Claude)

Built as planned: `playHasCall()` and `startCol()` in `js/playback.js`, about eight lines of code. No press is remembered and no new state is kept.

- **On TUN-155's code** (5ced767) the new tests for the ticket's case, both comments' cases, the drag-off's new time and the slow press all
  fail. Three pass there, as they should: ■ Stop, "not taken over", and Jam with Listen's own copy pin what does not change.
- **The ticket's cases, counted as notes heard:** the first case, ■ Stop turned ▶ Play, the base Space case and the late click after an
  interruption give the field's four and nothing else. The press held across 🏠 Home gives one note of the automatic call and then the
  field's four: the click comes 30 ms after that note begins.
- **Mutations:** 13, on every new condition, all caught.
- **Two existing tests changed**, as the plan says. "TUN-155 ▶ Play fades nothing" is replaced: its four sequences are in the new tests,
  except a Listen drag at 100 ms with Play at 440 ms, which books nothing automatic either way.

## In a real browser

Headless Chrome, a throwaway profile, native mouse, touch and keys through DevTools; every note booked was recorded, with the gain of the
automatic copy. Ten gestures on `http://`, five of them and the echo level on `file://`. Times are ms from the entry; the script's input
lands 20 to 40 ms late, so they are what the page saw.

- No press, or a right press at 228: the automatic call once, whole, at its own time.
- Pressed at 337, released on Play at 461, and a touch tap from 353 to 404: the field's call only; no automatic copy is ever booked.
- Pressed at 345 and dragged off: the call once, whole, first note at 821.
- A slow press, 238 to 1,040: two notes of the automatic call, its gain at 0, then the field's call whole from 1,070. A click at 721, and
  Enter on Play at 728: one note, then the field's.
- Space on Listen, Play pressed over it and dragged off: silence, as D12 decided.
- An echo level, Play clicked at 719: the phrase plays on, whole.

Not checked: sound by ear, a real phone, Safari, Firefox, the cloud-move cases (tests only).

## PR review — round 1 of 4 (gpt-6.3-astra, through `ask.sh`), on 43ccea9

Run before the pull request exists, on the diff against PR #253's head (5ced767), which is what the pull request will contain.

<details><summary>GPT's review, verbatim</summary>

## 1. Changes required before merge

1. **High — A same-stage cloud redraw can silence both copies.** Enter Q&A 6/9, press Play at 360 ms, click at 400 ms, cloud redraw onto the same stage at 410 ms. Play fades the automatic copy by 415 ms. `resetTransient()` stops the field before its first attack at 430 ms. `openingFor()` preserves the spent entry. **HEAD gives zero notes, base gives four.** See `js/playback.js:370`, `js/level-engine.js:40,80`.
2. **Medium — Moving the cursor during a press can lose the opening.** Press Play at 300 ms, pin column 8 with another finger at 380 ms, click at 400 ms. The press postponed the opening, but the click spends it despite starting beyond the call. HEAD gives zero notes, base gives four. See `js/playback.js:370,392`.
3. **Medium — A context without `state` loses its booked call.** On the legacy context explicitly supported by `clockRuns()`, press at 360 ms and click at 400 ms. The automatic copy fades, but `pump()` requires `state==="running"` and never books the field. HEAD gives zero notes, base gives four. See `js/playback.js:212,370`.

## 2. Missing tests

- **Required:** Each sequence above under both resume behaviours.
- **Required:** Assert zero automatic bookings before the 340→360 ms click. The current audible-note assertion alone passes if postponement is removed but fading remains.
- **Optional:** Enable Loop, pin column 15, click at 400 ms. The wrap plays the whole call over the automatic copy. I measured eight notes on both revisions. This is an existing exception to the chosen first-column rule.

## 3. Documentation errors

`DESIGN.md:197` and `README.md:150` overstate that Play otherwise leaves the automatic melody alone. It still spends pending openings unconditionally. The review record also overlooks the same-stage redraw after the click.

I agree that D28 and the private gain justify retiring the prohibition on silencing booked notes when the replacement actually plays.

## 4. Verification

All 27 selected tests passed. In-memory comparisons against `5ced767` reproduced all three regressions under both resume behaviours and confirmed the ticket’s 340→360 ms case improves from eight notes to four. I found no disagreement between `startCol()` and the initial transport column on shipped Q&A levels.

No files changed. No full suite, browser or audible playback checks performed.

Changes requested at 43ccea96c4afbcadfcec7544719baa9523effdc7

</details>

### My answers — finding 3, the missing test and the docs fixed; **I disagree that 1 and 2 need a change**

I reproduced all three, and ran the nearest sequences on 5ced767 as well. Notes heard:

| | 5ced767 | 43ccea9 |
|---|---:|---:|
| 1. Play clicked at 400, the same stage redrawn at 410 | 4 | 0 |
| the same, clicked at 340, redrawn at 350 | **0** | 0 |
| 2. Play pressed at 300, cursor pinned at 380, clicked at 400 | 4 | 0 |
| the same with the first press on Listen, dragged off | **0** | 0 |
| the same, Play pressed at 200, pinned at 250, clicked at 300 | **0** | 0 |
| 3. No `state`: Play pressed at 360, clicked at 400 | 4 | 0 |

1. **High, a same-stage redraw after the click can silence both. The fact is right; I disagree with the severity and that it must change.** ▶ Play
   spends the call, and a redraw of the same stage stops the field and does not give a spent call back: that is TUN-132's rule, and the base already
   gives nothing when the click comes before 350 ms. This change makes a click after 350 ms follow the same rule. Total silence needs a cloud load
   to land within 30 ms of the click on the audio clock (later, part of the call is heard; while the clock is interrupted that can be longer in real time), and Listen and Play both still work. Giving the call back would mean
   remembering what a stopped sweep had sounded, against that rule.
2. **Medium, pinning the cursor during the press. The fact is right; I disagree that it must change.** Any ▶ Play click spends a call that has not
   begun, wherever the cursor is (TUN-125), and the base loses it the same way in the two neighbouring rows. It needs a second finger on the cursor
   during the press. Avoiding it means remembering which press postponed the call, which is the tracking that came out of PR #253.
3. **Medium, a context without `state`. Agreed, fixed.** ▶ Play never sounds on such a context at all (`pump()`), so Play does not take the call over
   there. Tested in both forms, booked and still pending at the press.

**Missing tests.** Finding 3's sequence and the count of automatic bookings before the click are added; 1 and 2 are not, for the reasons above. The optional
Loop case (eight notes before and after this change) stays as it is: the sweep does not start at the call.

**Docs. Agreed, corrected:** Play leaves a *booked* melody alone and spends one still pending.

## PR review — round 2 of 4 (gpt-6.3-astra, through `ask.sh`), on dbb2456 — a re-review

Run, not skipped: round 1 required changes, and I disputed two of its findings, one of them High.

<details><summary>GPT's review, verbatim</summary>

1. **Previous findings**
   - **1 — Downgrade to Low, non-blocking.** The regression is real, but Play spends the entry and a same-stage redraw stops playback. Restoring the call would change TUN-132’s semantics. The neighboring baseline case supports that interpretation.
   - **2 — Withdraw.** The press and click independently evaluate the field. Spending the postponed call after the cursor moves follows TUN-125 and D28’s decision against press tracking.
   - **3 — Fixed.** The new guard preserves the automatic copy on contexts without `state`. Both resume models pass.

2. **New required changes:** None.

3. **Missing tests:** None required. Optional coverage for findings 1 and 2, including an interrupted clock during the redraw.

4. **Documentation:** README and DESIGN corrections are sound. Minor correction to the review record at line 129 — the 30 ms window is **audio-clock time**. I reproduced silence with a click at 400 ms and redraw at 1,000 ms while interrupted.

5. **Verification:** All 29 selected tests passed. In-memory HEAD probes reproduced both disputed cases under both resume models. I relied on the supplied baseline measurements. No full suite, browser or audible playback checks. No files changed.

Approved at dbb2456b14609a94c74542cc1c3f1107bb5a5747

</details>

### My answers

Approved, with nothing required. Both disagreements are settled: GPT moved finding 1 from High to Low, non-blocking, and withdrew finding 2. Its correction to
this record (the 30 ms is audio-clock time) is made above. The optional tests for 1 and 2 are not added: they would pin a loss nobody wants.

## Round 3: skipped (2026-12-26)

Two of the four rounds are used. After the approval of dbb2456 the branch took in `origin/main` twice, and no code of this ticket's changed:

- **c3f1896 (#253):** the code this was built on. The merge changed no file.
- **932217a (#258 TUN-158, #259 TUN-160):** merged without conflicts. In the game, #258 changes what a cloud load does to rewards, the power card and Home's map
  (`rewardLater`, `dropRewards`, `renderPkgs`). It touches neither `js/playback.js` nor the opening melody's clock, booking or fade, nor `openingFor` or
  `resetTransient`; nothing it adds starts or stops the field or the melody, it only withholds rewards an old garden earned. #259 changes tests alone.

So there is nothing new to review. The Low that stands from round 1 (a same-stage cloud redraw right after the ▶ Play click) is as it was: #258 does not change it.

**Skipped again after 05534a4 (#260 TUN-170, 2026-12-26).** `origin/main` came in a third time, without conflicts. #260 changes only tests, their helper and
docs; no game file differs from ae21699, the head before it. Still two of four rounds used.
