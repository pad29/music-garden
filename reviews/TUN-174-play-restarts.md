# TUN-174 — Start the notes again when ▶ Play is clicked while the field is already playing

Branch `orchestrator/play-restart/root` · Size: labelled S, planned as M, **built as S after the owner's answer** · `needs-owner`

**Read *The plan under D35* for what was built.** *Plan* and *Design review* below it are for option A, which the owner did not choose; they are kept as they were.

**Why M at first.** The ticket says option A is an M "if that needs more than a small change to the row". It does (measured below): the phone's
row has to be re-spaced, and the transport needs a way to cut notes that are already sounding, which ■ Stop never does.

## Owner's decisions

**D35** (2026-12-28, given in chat during the owner's first review, relayed by the coordinator), verbatim: **"D35: C, A, A"**

1. How is playback stopped? **C:** "Keep today's behaviour, and make the change to '■ Stop' easier to see, so that a click does what the label says." The plan was for A.
2. Where does a restart begin? **A:** where ▶ Play starts today.
3. A count-in again on a restart? **A:** yes, when the click is set to count in.

This replaces the ticket's "the notes should always repeat" for a click made while the field plays.

**D43 and D39** (2026-12-28, in chat during the owner's second review, relayed by the coordinator), verbatim: **"D43: A, D39: yes"**

- **D39** (GPT's design findings 2 and 3, both High, which I scoped out): **yes.** Finding 3 stays out of this ticket, as TUN-175 in Backlog. The owner has not asked for a ticket about finding 2 (■ Stop while a card or Home covers it), so none is filed.
- **D43** (after round 4 of the pull request review): **A.** Push the two test fixes, and run one more GPT round on that difference only. No sixth round: if it is not clean, what is still open in the tests becomes a Backlog ticket, unless it is a High or a Blocker or touches game code, which goes back to the owner.

## The plan under D35 (Claude)

1. **The clicks do not change.** While the field plays, a click on the button stops it. While it does not, a click starts it.
2. **The button gets a colour of its own while it reads ■ Stop** (`--stop`, a dark berry red), from the moment `start()` changes the label (so
   during a count-in too) until `stop()` changes it back. The two are set in the same place, so they cannot disagree, whatever starts or ends
   playback. Its size, place and words stay as they are. It is darker than the green as well as another hue, so it does not rest on
   telling red from green.
3. **How answers 2 and 3 apply.** Under C no single click restarts the field: a restart is ■ Stop, then ▶ Play. That ▶ Play is an ordinary one, so
   it already starts at the chosen bars, a pinned cursor or the first column, and is already counted in when the click is set to. No code
   changes for either; tests now hold both.

**Files:** `js/playback.js` (two lines), `index.html` (two colours, two rules), `tests/play-stop-button.test.mjs`, `DESIGN.md`, `README.md`.

**Size: S again.** The reasons for M (a re-spaced phone row, cutting notes that sound) belonged to option A.

**GPT's re-review of the changed design: skipped** (standing delegation). An S plan gets no design review in the loop. What is left is a colour on an
existing state, with nothing in the scheduler, the credit or the layout. The pull request review reads the same few lines as built code, and the
queue is shared.

**GPT's twelve findings under C**

| # | Severity | Under C |
|---|---|---|
| 1 | High | **No longer applies as written:** no click restarts. What is left is today's behaviour: ■ Stop pressed in the instant after a quest pass ends, before the scheduler's next wake, cancels that pass uncredited. Noted on TUN-175. |
| 2 | High | **No longer applies as written:** there is no separate ■ Stop. The fact stands for today's one button, which a card or Home covers while the field plays. The owner: no ticket asked for (D39). |
| 3 | High | **No longer applies as written:** no restart path. The fact stands for any ▶ Play after a failed save: TUN-175, where the owner leaves it (D39). |
| 4 | Medium | **No longer applies as written.** The interrupted count-in is today's behaviour: TUN-176. |
| 5 | Medium | **No longer applies:** nothing is cut, so ■ Stop lets sounding notes ring out as today. ▶ Play pressed at once after it starts over that ring, as today. |
| 6 | Medium | **No longer applies:** no reveal behaves differently. |
| 7 | Medium | **No longer applies:** one button, so the opening-melody tests stay as they are. |
| 8 | Medium | **No longer applies:** it was about option B. |
| 9 | Medium | **Still applies, though the scheduler is untouched:** the bookings are compared before and after. |
| 10 | Low | **Applies in part:** the row is not re-spaced, but it is measured at the phone widths to show it did not move. |
| 11 | Low | **No longer applies:** no gain is written differently. |
| 12 | Low | **Applies in part:** the second click is ■ Stop, and the voice goes on under it. TUN-173's tests hold that for the clip. |

## Pull request review (gpt-6.3-astra, through `ask.sh`)

Cap: four rounds. AO's native reviewer is out of service.

### Round 1, on 5a22711: changes requested

<details><summary>GPT's review, verbatim</summary>

**1. Required changes**

**Medium — `tests/play-stop-button.test.mjs:19–24,71,87,99` — The Stop tests can pass while scheduled audio continues.** `run()` advances only while `g.playing` is true. After Stop, `run(1)` does nothing, and the fake gains discard cancellation writes. I confirmed this with an in-memory mutation removing `Transport.end()` from `stop()`. All six new tests still passed. A player could see green Play while the remaining count-in clicks sound.

Record gain automation and verify that Stop silences pending attacks and count-in clicks before another Play can clear them. Preserve the existing rule that sounding notes ring out.

**Low — `tests/play-stop-button.test.mjs:14,43` — The initial-state assertion supplies its own expected answer.** The fixture hardcodes `▶ Play` and an empty class list. An accidental `class="stop"` in `index.html` would give players a red Play button on entry while this test passed. Derive the fixture’s initial state from the actual markup or assert that markup separately.

**2. Missing tests**

- Stop during a count-in after the first click, with subsequent clicks already scheduled. Verify cancellation and the return to green Play before replaying.
- Stop with a future column already booked. Verify that its pending attacks are muted while an already sounding column is allowed to ring.
- Verify that the shipped `#play` initially reads `▶ Play` and lacks the `stop` class.

**3. Verdict**

CHANGES REQUESTED at 5a227112514950cf1bda4b0a8726d9e7a5ffcb35

**Notes**

I found no production-code regression. The label, class and click handler agree across the transport paths. TUN-173’s `keepVoice` behavior remains intact.

The phone rules, active state, focus outline and regional themes do not override the new background. White on Stop measures 6.40:1 contrast, and Stop against Play measures 2.03:1.

The new tests, narration tests and opening-melody tests passed. I did not run the full suite or independently verify rendering on a physical phone. The workspace remains unchanged.

</details>

| Finding | Severity | My answer |
|---|---|---|
| The Stop tests pass while scheduled audio goes on | Medium | **Agreed, fixed.** I had not tested it, and GPT's own break (`stop()` without `Transport.end()`) passed all six tests. The fake gains now keep what is written to them, and the clock runs on after ■. That break fails two tests now. |
| The fixture supplies its own first state | Low | **Agreed, fixed.** The button's label and classes are read from `index.html`. |
| Missing: ■ in a count-in after its first click | — | **Added:** the clicks still to come are at 0, the one heard is not, and no note follows. |
| Missing: ■ with a later column booked | — | **Added:** its five gains are at 0 by its attack, and the sounding column's are never written. |
| Missing: the shipped `#play` reads ▶ Play without the class | — | **Added,** in the first test. |

No game code changed after round 1.

### Round 2, on c57bbe4: changes requested

<details><summary>GPT's review, verbatim</summary>

**1. Required changes**

**Medium — `tests/play-stop-button.test.mjs:22,110` — The ring-out assertion misses disconnected gains.** I introduced an in-memory mutation that disconnects every column’s gains in `Transport.end()`. All eight tests passed. This would cut off sounding notes immediately, violating the behavior the new test promises to preserve.

Record `disconnect()` calls and assert that all five gains of the sounding column remain connected after Stop. `tests/held-note-tempo.test.mjs:26` provides an existing pattern.

**Low — `tests/play-stop-button.test.mjs:106` — The new booking loop can hang indefinitely.** If Play fails to start or playback stops before booking the second column, `pump()` returns without making progress. The synchronous loop never exits, leaving CI to hit its 20-minute job timeout.

Bound the simulated waiting time and assert that two columns were booked before examining their gains.

**2. Missing tests**

- Extend the existing pending-column case to verify that Stop leaves every sounding gain connected. A mutation that disconnects those gains must fail the test.

**3. Verdict**

CHANGES REQUESTED at c57bbe42d688c05372632cc0d20e9e26d18b5fc9

**Notes**

The review record accurately describes the changes and the original mutation results. I independently confirmed that removing `Transport.end()` fails exactly two tests. Mutations affecting the initial label, initial class, individual pending gains, sounding gain automation and count-in cancellation also failed for the intended reasons.

All eight unmodified tests passed. No game code changed in round two. I did not run the full suite. The workspace remains unchanged.

</details>

| Finding | Severity | My answer |
|---|---|---|
| The ring-out assertion misses disconnected gains | Medium | **Agreed, fixed.** The fake gains record `disconnect()`, and the sounding column's five must still be connected after ■. GPT's break fails that test now. This is the missing test it lists, too. |
| The new booking loop can hang | Low | **Agreed, fixed,** in the quest test's loop as well: both wait at most 30 s of the test's own clock, then fail. With ▶ Play broken so that it never starts, the file fails in seconds. |

No game code changed after round 2.

### Round 3, on ebd3ebd: changes requested

<details><summary>GPT's review, verbatim</summary>

**1. Required changes**

**Medium — `tests/play-stop-button.test.mjs:21–23,112` — Direct gain writes escape the ring-out assertion.** I modified `Transport.end()` in memory to set every column’s `g.gain.value = 0`. All eight tests passed, although this would immediately silence sounding notes.

Give the fake gain a `value` setter that records writes at the simulated current time. I verified this fix in memory. All eight original tests passed, and the mutation failed specifically at the sounding-column assertion.

**2. Missing tests**

- Extend the existing pending-column case to detect direct `gain.value` assignments that silence sounding notes, alongside the existing automation and disconnection checks.

**3. Verdict**

CHANGES REQUESTED at ebd3ebd7b0fe559fae48f97ffef753002e747c3d

**Notes**

Both round-two findings are closed. Disconnecting all gains or just one sounding gain fails the intended assertion. Preventing playback from starting or stalling after one booking produces bounded failures.

The review record accurately describes the round-two fixes. Removing `Transport.end()` still fails exactly two tests.

All eight unmodified tests passed. I found no production-code regression, did not run the full suite, and left the workspace unchanged.

</details>

| Finding | Severity | My answer |
|---|---|---|
| Direct gain writes escape the ring-out assertion | Medium | **Agreed, fixed more widely.** Rounds 2 and 3 each found one more way to silence a note that the fake did not see. So the fake now records everything done to a gain, and the test holds that ■ does nothing at all to the sounding column's five gains, nor to the five shared buses and the master they play into. GPT's break fails it, and so do a fade, one gain disconnected, and a muted bus. This is the missing test it lists, too. |

No game code changed after round 3. The skill stops after three rounds; the coordinator's kickoff for this ticket allows four.

### Round 4, on 17f83ab: changes requested

<details><summary>GPT's review, verbatim</summary>

**1. Required changes**

**Medium — `tests/play-stop-button.test.mjs:24–27,117` — The fake gain treats gradual fades as immediate silence.** I replaced the pending-column mute with `setTargetAtTime(0, ct, 0.1)` in memory. All eight tests passed. Under [Web Audio’s specified behavior](https://www.w3.org/TR/webaudio-1.0/#dom-audioparam-settargetattime), the pending attack would retain at least 30% gain within the 120 ms lookahead.

Keep logging every method, but only credit modeled automation as proof of silence. Unsupported automation should fail the assertion.

**Low — `tests/play-stop-button.test.mjs:115–118` — The new snapshot loses the previous connection check.** I removed `gv.connect(V)` from `bookColumn()` in memory. All eight tests passed, although the melody path was disconnected from the outset. The previous revision caught this mutation.

Assert that all five sounding gains are connected before taking the snapshot. Retain the unchanged-log assertion across Stop.

**2. Missing tests**

- Verify that a gradual fade leaving a pending attack audible fails the pending-column assertion.
- Verify that the sounding column starts with all five gains connected before testing whether Stop leaves them untouched.

**3. Verdict**

CHANGES REQUESTED at 17f83ab91b91cd19c6da8ff0a8b3e07ae4168a01

**Notes**

The round-three finding is closed. Direct gain writes, a sounding-gain fade, disconnecting one sounding gain, and muting a shared bus or master each failed specifically at line 118. The review record accurately reports those results.

I verified both proposed fixes in memory. All eight original tests passed, and both newly identified mutations failed at their intended assertions.

No production-code regression found. I did not run the full suite. The workspace remains unchanged.

</details>

| Finding | Severity | My answer |
|---|---|---|
| The fake gain treats gradual fades as immediate silence | Medium | **Agreed, fixed** after the owner's D43. Only a plain set counts towards a gain's value; after anything else the value is unknown, which is no proof of silence. GPT's break fails the pending-column test. |
| The new snapshot loses the previous connection check | Low | **Agreed, fixed.** The sounding column's five gains must each have been connected, and nothing more, before ■ is pressed. GPT's break fails there. |

These are the two missing tests it lists, too. No game code changed after round 4, except that `main` was merged in (e24ddf7, TUN-172).

### Round 5

On the difference in the tests only, by the owner's D43. Its verdict is in the pull request, since a commit after it would be a new head.

## Plan (Claude), for option A — not built

**One rule: a click on ▶ Play is always the same click.** While the field plays it first ends the run that is going, then does exactly what
a first click does: the same start column, count-in, completion session and opening-melody rule. Nothing remembers that it was a restart.

1. **`playBtn.onclick`** (`js/playback.js`):
   - if playing: credit what has already been heard (`completionDispatch({type:"clock", now})`, as `pump()` does before its own `stop()`:
     a pass whose end has sounded, up to one 25 ms wake ago, would otherwise be cancelled uncredited), then `stop({cut:true})`;
   - then, playing or not, as today: `if(playHasCall()) hushOpening(); spendOpening(); start({countIn:true})`.
2. **Cutting the first run** (`Transport.end(cut)`). Today `end()` zeroes columns booked but not yet sounded and lets sounding notes ring
   out; a vine can ring for seconds. With `cut`, every column still sounding fades to 0 over 15 ms through the gains it already has (melody,
   jam, drums, reverb send, click). The new run's first note is 30 ms after the click (`ANCHOR_PAD`). The reverb of what was heard stays, as
   with `hushOpening`. The vines' glow goes out with the sound, and discarded paints light nothing. ■ Stop, undo and level changes still
   ring out as today.
   - **Trap:** a column stays in `colGains` for seconds after it was silenced. A second click must not write 1 to a gain an earlier click
     or ■ took to 0: that would sound a burst. So a silenced column is marked once and never written again.
3. **A separate ■ Stop** (`#stop`, after ▶ Play in `#actionRow`): `if(playing) stop()`. ▶ Play's label never changes.
   - **Always in the row, dimmed when nothing plays, lit while the field plays.** Measured in Chrome: a ■ Stop that appears moves ▶ Play 46 px
     left on a laptop, so a second click at the right of where ▶ was lands on ■ and stops the notes: the fault this ticket is about.
   - Dimmed by `aria-disabled` and style, not `disabled`: a `disabled` button drops the keyboard's focus when the field ends by itself.
   - **Phone.** The Studio's row must stay on one line where it is one today: at 375 px (277 px of room) and 390 px (292), its four buttons
     take 275. "■ Stop" in words wraps it and costs the field 39 px. So up to 1000 px the button is the ■ alone, 34 px wide, named "Stop" for
     a screen reader, and the row's side padding goes from 9 to 4 px and its gap from 5 to 4: measured, 270 px in all, one line at both.
     (Padding 5 wraps at 375.) At 360 px the Studio's row is two lines today and stays two.
4. **`pointerdown` on ▶ Play** loses its `playing` guard, which was there because the button could be ■ Stop. ■ Stop gets no listener:
   a press on it holds nothing (TUN-132 round 4, TUN-169).

**What this decides for the ticket's traps**

- **Jam:** a click on ▶ Play restarts the field with the band; Jam and Loop stay on, and turning off a Jam that started the playback still
  stops it, as after ■ then ▶ today.
- **A scripted reveal** (`runReveal()`; other rewards play outside the transport: finding 6)**:** `stop()` runs `revealRestore`, so the restart is a plain ▶ Play with the player's own Loop and Jam, as two clicks
  give today.
- **Listening goals:** `ev.played` is set when playback starts from the first column, as today; a restart from a pinned cursor or later bars
  earns none. A quest's pass needs the whole span in one session, and a restart opens a new one: half of one run and half of the next is no pass.
- **TUN-173** (the voice under ▶ Play; PR #264, built in parallel) passes `keepVoice:true` from ▶ Play's click to `start()`, which otherwise stops the
  voice. A restart must pass it too, or the second click cuts the story. It does so by construction: a first click and a restart share one
  `start()` call, so the flag is written once. `stop({cut:true})` never reaches the voice, which does not play through the field's gains.
  Whichever pull request merges second keeps `countIn` and `keepVoice` on that one call, and adds the test: ▶ Play clicked twice while a
  story is being read leaves the voice going.

**If the owner answers otherwise** (1B is corrected by finding 8)

- **1B** (one button; a click restarts on levels only): no `#stop` and no row change. The click is `if(playing && isStudioScope()) stop()`, else
  the restart above; the label turns to ■ Stop in the Studio only. A level then has no direct way to stop: Loop off and wait, or Jam off. That
  misses the ticket's "can still stop playback at any moment".
- **1C** (keep the toggle): none of 1, 2 or 4. Only the look of the button while it is ■ Stop changes (a colour of its own). It does not do
  what the owner asked for ("the notes should always repeat").
- **2 otherwise** (always from the first column): `start()` takes the column from its options, and the cursor pin and bars need a decision.
- **3 = no:** `countIn:!wasPlaying` in that `start()` call.

**Files.** `index.html` (button, styles), `js/playback.js`, `js/grid.js` (end a ring that is sounding), tests, `DESIGN.md`, `README.md`,
`EDITOR-DESIGN.md` where they say ▶ and ■ are one button.

**Tests.** New `tests/play-restart.test.mjs`, on the page harness and its audio clock:

- a click during playback: the field is booked again from its first column, 30 ms after the click, with no third click; every column of the first
  run is at 0 before that; a second and third quick click never raise a silenced gain;
- ■ Stop during playback, during a count-in, and with nothing playing; sounding notes still ring out under it; the labels and `aria-disabled` after
  ▶, ■, the natural end and a level change;
- Loop on (stays on, wraps, ■ ends it); Jam on (started by its button, and on over ▶);
- chosen bars, a pinned cursor, and the count-in counted again;
- a scripted reveal interrupted; a vine's glow;
- a quest: a pass heard to its end just before the click is credited once; a click half-way credits nothing, and the next whole pass does;
- a Question & Answer level: a click while Jam plays and the call is pending or sounding follows TUN-169's rule.

Existing tests that use a second ▶ click as ■ (`tests/opening-melody.test.mjs`) press ■ Stop instead. In a real browser: the row at 360, 390, 412,
844 and 1366 px, repeated clicks at one spot, and `file://`.

**Risks.** The 15 ms fade is a judgement for the ear. The four buttons of the phone's pinned row are 10 px narrower each, and 4 px apart. Holding Enter on ▶
repeats the click, so the field restarts until the key is up (today it flips between playing and stopped).

## Choices in the option A plan — not built

- ■ Stop is always there, dimmed when nothing plays, so that ▶ Play never moves under the finger.
- On a phone it is the ■ alone.
- A restart cuts the old notes (15 ms fade); their reverb still dies away over the new start. ■ Stop still lets them ring out.
- While a card or Home covers the row, ■ Stop is covered too, as today's button is.

## Design review (gpt-6.3-astra, through `ask.sh`), on ec8cb32, of the option A plan

Verdict: "Plan sound with changes".

<details><summary>GPT's findings, verbatim</summary>

1. **High — A completed quest pass can still be lost on restart.** `reviews/TUN-174-play-restarts.md:22–23`, `js/playback.js:213–233`, `js/completion.js:15–25`. At 120 BPM, suppose the last column has been booked, the pass ends at 4.030 s, and the last pump ran at 3.900 s. Its horizon was 4.020 s, so it booked no boundary. The main thread stalls, and Play's click runs at 4.040 s before the next pump. The proposed `clock` dispatch drains an empty queue, then `stop()` cancels a fully heard pass. Handle a due boundary whose final column was already booked. Avoid blindly calling `pump()` to catch up, since it can book overdue, unheard columns. Test both sides of this distinction.

2. **High — The separate Stop can be inaccessible while playback continues.** `reviews/TUN-174-play-restarts.md:32–39`, `js/level-engine.js:205–225`, `index.html:88,412,978–986`, `js/home.js:7–21`. Complete a looping level's last goal by pressing Play. `checkLevel()` immediately raises the power card over the transport. Alternatively, start a Studio loop and open Home. The overlay intercepts taps, and the loop continues. The player must dismiss the overlay before reaching Stop. This is inherited behavior, but the proposed layout cannot establish the ticket's “at any moment” guarantee. Explicitly resolve overlay behavior or record the exception for the owner.

3. **High — A failed quest edit can credit music the player never heard.** `reviews/TUN-174-play-restarts.md:49–50,79`, `js/doc-model.js:190–201`, `js/completion.js:145–161`, `js/quest-run.js:56–63`. During playback, edit a note without changing the song length and have the storage write fail. The edit cancels the old session, but the live field retains the change. Press Play again and let it finish after storage recovers. The replacement session uses the stored version's revision and checks only its span. It can credit the old song and describe it to the child. The existing unsaved-edit guard protects advancement, but does not prevent this false receipt. Test the restart with an outstanding edit and refuse evidence for that version until it is saved.

4. **Medium — The plan treats the audio clock and the count-in display as synchronized.** `reviews/TUN-174-play-restarts.md:19,74–77`, `js/playback.js:141–158,209–213,299–302`. Interrupt audio on a phone, then restart a metered Studio song with count-in enabled. `bookCountIn()` schedules the clicks on the frozen audio clock and the numbers on wall-clock timers. Wait through the count, then recover audio. The display has already counted to four before the first audible click. Stop during that interval also leaves the last counting message on screen. Test interruption, delayed resume, restart during the count, and Stop during the replacement count.

5. **Medium — The fade does not guarantee the literal no-overlap requirement.** `reviews/TUN-174-play-restarts.md:25–31,72–73`, `js/audio.js:35–40,151–152`, `js/playback.js:189–206`. Restart immediately after a loud chord. Zeroing its five column gains stops further input, but the shared convolver can continue emitting the old chord through its 1.6-second impulse response. The proposed gain assertions all pass while that sound overlaps the restart. The plan acknowledges this intentionally. Record it as an owner-visible exception to the acceptance criterion and include a listening check with a loud sustained chord followed by a quiet or empty beginning.

6. **Medium — The scripted-reveal claim covers only one playback mechanism.** `reviews/TUN-174-play-restarts.md:47–48,78`, `js/packages.js:11–33`, `js/famous.js:267–295,301–309`. Claim a famous-tune reward and press Play during its automatic sweep. `playFamous()` has booked the entire arrangement directly, outside `Transport`, with `playing` false. Play clears its visual timers and starts the field while the original notes continue. `structureReveal()` likewise schedules outside the transport. Distinguish these existing exceptions from `runReveal()` in the plan and acceptance tests. Otherwise a passing reveal test gives misleading assurance.

7. **Medium — The opening-melody migration needs a different cloud-move assertion.** `reviews/TUN-174-play-restarts.md:40–41,80–82`, `tests/opening-melody.test.mjs:1357–1378,1728–1737,1793–1800`. Press Stop during Jam, let a cloud move redraw onto Question & Answer, then release over Stop. With separate controls, that click must remain an idle Stop and leave the new automatic call alone. The existing test expects the same physical button to become Play and start the field. Simply substituting Stop for the second click cannot preserve that expectation. Also test a Play press during Jam with Space held on Listen, including dragging off. That newly reaches the cancellation branch.

8. **Medium — Option B is described incorrectly for quests.** `reviews/TUN-174-play-restarts.md:59–61`, `js/play-scope.js:35–37`, `js/save-share.js:196–200`, `js/playback.js:397–403`. Start a looping quest and press the proposed single button again. `isStudioScope()` is false, so the quest restarts and has no direct Stop. “Levels only” would require distinguishing package scope from quest scope. The Jukebox correctly resolves to Studio. Also, switching Jam off stops playback only when Jam originally started it. Option C's description is accurate.

9. **Medium — The verification plan omits the required scheduler goldens.** `reviews/TUN-174-play-restarts.md:67–83`, `AGENTS.md:133–134`, `tools/goldens/README.md:18–43`. Implement the proposed changes to `Transport.end()`, run the listed tests and browser checks, and the required before-and-after scheduler comparison is still missing. Add it explicitly. The goldens cover booking behavior, so retain the separate gain and audible-cut tests too.

10. **Low — The phone verification skips its most sensitive measured width.** `reviews/TUN-174-play-restarts.md:36–39,82–86`, `index.html:87–100,128–130`. A 375 px phone has only seven pixels of measured spare width under the proposal, yet the browser matrix jumps from 360 to 390. Test 375, increased text size, the fixed menu's hit area, and repeated taps near the right edge of Play. Verify keyboard focus through natural completion and that the icon-only Stop exposes its name and disabled state. The claimed fit at 375 deserves a regression check.

11. **Low — The gain test can miss the precise resurrection bug the plan identifies.** `reviews/TUN-174-play-restarts.md:30–31,72–73`, `tests/opening-melody.test.mjs:31–39`, `js/playback.js:290,303–312`. Play, Stop before a booked attack, Play again, then restart while the old entry remains in `colGains`. The existing fake gain's `silentAt` returns the first zero forever, even if a subsequent write restores gain to one. Assert the complete automation history for all five routes, including the implicit second `end()` inside `begin()`. Include a swung column whose metronome has already sounded but whose melody has not.

12. **Low — TUN-173's integration is sound, but its regression test should cover both narration paths.** `reviews/TUN-174-play-restarts.md:51–55`, `js/playback.js:333,362–371`, `js/play-scope.js:143–149`. Start narration, click Play twice, and verify that neither click pauses the existing clip or cancels browser speech when narration has fallen back to synthesis. Sharing the single `start({countIn:true,keepVoice:true})` call is the simplest design. A test covering only a successfully loaded MP3 could miss cancellation of the fallback.

Plan sound with changes

</details>

### My answers

| # | GPT's severity | My answer |
|---|---|---|
| 1 | High | **Agreed, changed.** The click also records the end of a pass whose last column was booked and whose end time has gone by (`bookCol>=loopB()`, no `endTime` yet, `tick2time(bookTick)<=now`), then drains. It never calls `pump()`. Tests on both sides: last column booked, and not booked. |
| 2 | High | **The fact is right; I disagree that this ticket must change it.** A card or Home over the transport covers today's one button the same way, and closing it brings ■ Stop back. Stopping or muting under an overlay is a new rule for every overlay. Recorded as an exception to "at any moment", for the owner to see. |
| 3 | High | **The fact is right, reproduced on today's code; I disagree that it belongs here.** Any ▶ Play after a failed save opens that session, a first click included: the restart adds no new way in. Filed as TUN-175 (Backlog). |
| 4 | Medium | **The fact is right, and it is so today** for a first ▶ Play and for ■. Restart during the count and ■ during the second count are tested here. The interrupted clock and the message left on screen go to TUN-176 (Backlog). |
| 5 | Medium | **Agreed.** The reverb of the old notes (up to 1.6 s, quiet) is under *Choices* as an exception to "no note sounding over", and a loud held chord before an empty start is on the playtest list. |
| 6 | Medium | **Agreed on the wording.** The plan's reveal line is about `runReveal()` only. A famous tune's sweep and `structureReveal()` play outside the transport, with `playing` false: ▶ Play over them is a first click, and stays as it is. |
| 7 | Medium | **Agreed, tests changed.** ■ pressed, a cloud move, then released: the click is an idle Stop and the new level's call plays once by itself. Added: ▶ pressed while Jam plays and Space holds Listen, clicked and dragged off. |
| 8 | Medium | **Agreed, option B corrected:** quests are not the Studio, so under B as I wrote it a looping quest has no direct stop either; and Jam off stops playback only if Jam started it. B would need the owner to say what a quest does. |
| 9 | Medium | **Agreed.** The scheduler's bookings are captured before and after in headless Chrome, with the recipe in `tools/goldens/README.md`. |
| 10 | Low | **Agreed.** 375 px, larger text, ☰'s hit area, taps at ▶'s right edge, and focus and name of ■ through the natural end are in the browser check. |
| 11 | Low | **Agreed.** The tests assert each gain's whole write history on all five routes: after a 0, never anything above 0. A swung column with a metronome tick is one of the cases. |
| 12 | Low | **Agreed.** The voice test for whichever pull request is second covers the clip and the browser's own voice. |

**Open disagreements with GPT: 2 and 3**, both High in its words. I accept the facts and dispute that this ticket has to fix them.
