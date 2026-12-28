# TUN-173 — Let a level's spoken introduction go on when ▶ Play is pressed

Branch `orchestrator/intro-voice-play/root` · Size S (label and section agree) · `needs-owner`

## Plan (Claude)

**Cause.** `start()` in `js/playback.js` calls `stopSpeech()` for every way playback begins. 🔊 Listen goes through `playPhrase()`, which
does not.

**Approach**, for the ticket's suggested answers (1A, 2A). Who may keep the voice is *passed* to `start()`, never inferred, as its count-in
already is: ▶ Play's click calls `start({countIn:true, keepVoice:true})`, and `start()` calls `stopSpeech()` unless `keepVoice` is set. Jam,
a reveal, the Jukebox and the quests' own playback buttons pass nothing, so they stop the voice as today. `beginCompletionSession()` reads
only `versionId` and `purpose` from the same options. `stopSpeech()`, `narrate()` and `narrateSeq` do not change, so TUN-112's one voice
stands: ▶ Play never starts a voice, it only stops ending one.

**What follows from that**

- *The clip and the browser's voice* both go on. A clip still loading at the click plays when it arrives. If it turns out to be missing,
  the browser's voice reads the story, once: `curClip` is still that clip. Today the click silences both.
- *▶ Play before the story has begun* (the 1.4 s after an instrument card closes): the story is read when it is due, over the field. That is
  what `main` does already, since `start()` never cancelled that wait. A story that TUN-126 puts after the melody would follow the same rule.
- *Still stop the voice:* another level or step, Read aloud off, closing an instrument card. None goes through `start()`.
- *A reveal* that starts after a level is won still ends the story, under 2A.
- *■ Stop* does not stop the voice today, and still does not. TUN-174's restart is a click on ▶ Play too: if it calls `start()`, it passes
  `keepVoice` as well. Whichever pull request is second checks this.

**Files** (as planned; PR review round 1 added four more). `js/playback.js` (two lines and the comment); `tests/narration.test.mjs`; `DESIGN.md` and `README.md` (the narration entries).

**Tests**, on the real buttons' handlers, with the fake voices of `tests/narration.test.mjs`:

1. ▶ Play while a clip sounds, on an echo level, a plain level and a Question & Answer level: the clip is not paused, no second voice, and
   the field plays.
2. The same with the clip still loading, with a clip that proves missing after the click, and with the browser's voice already reading:
   `speechSynthesis.cancel` is not called.
3. 🔊 Listen while a clip sounds, and while the browser's voice reads.
4. After ▶ Play: another level, the next step and Read aloud off each stop the voice.
5. Jam, a reveal, the Jukebox and the quests' playback stop it (2A).

**Browser.** Real clicks on Garden Basics 2/13 and 5/13 and Question & Answer 6/9, recording whether the narration element is paused.

**Risks.** Whether voice and music can both be followed is for the owner's ear. A phone may treat the clip and the music differently from a
laptop; 🔊 Listen has the same mix there today, so it is a fair preview of 1A.

## Where the other answers would differ

- **1B, one of the two quieter while both sound.** The size becomes M, with a GPT design review first. Lowering the voice's `volume` may do
  nothing on an iPhone, so the music would give way instead: the field's buses lowered while a voice is reading, and raised when it ends,
  fails, or is stopped. The browser's fallback voice needs its own end events, and the mixer's settings must survive.
- **2B, every start leaves the voice going.** Smaller in code: `stopSpeech()` leaves `start()` and there is no flag. More is heard: the story
  goes on over a reveal ("You made that!"), a quest's narrator over both paths being compared and over the finale, and a first-visit
  instrument card's introduction over a Jukebox song. Test 5 turns round.

## Choices I made that the owner might overrule

- 🏠 Home opened over an ordinary level leaves the voice going, with ▶ Play pressed or not, as `main` does without it: the field plays on
  under Home too. Leaving a quest for Home stops both. The alternative is that Home always stops the voice.
- ▶ Play leaves whatever is being read, a famous tune's spoken credit included, as 🔊 Listen does. A credit not yet begun is still dropped
  by ▶ Play, as today.

## Owner's decisions

1. *Should the voice stay at full loudness while the field plays?* A) Yes, as under 🔊 Listen (suggested) · B) No, make one quieter — **A**: the
   owner, 2026-12-28 (D36, relayed by the coordinator).
2. *Which other ways of starting playback leave the voice going?* A) Only ▶ Play changes (suggested) · B) All of them — **A**, ▶ Play
   inside a quest included, while the quest's own playback buttons still stop the voice: the owner, 2026-12-28 (D36, relayed by the
   coordinator).

## Build and tests (Claude)

Built as planned: `start()` calls `stopSpeech()` unless it is passed `keepVoice`, and ▶ Play's click passes it. 13 new tests in
`tests/narration.test.mjs` (26 after PR review round 4), on the real buttons' handlers, with the real `start()`.

- **On `main`'s behaviour** 8 of them fail: every one that presses ▶ Play and expects the voice to go on. The 🔊 Listen tests pass there, as
  they should: nothing covered it before.
- **Mutations:** 7, all caught: `main`'s call put back, the voice never stopped, ▶ Play's flag dropped, the flag given to a quest's "Play the
  whole song", to hearing a path and to the finale, and 🔊 Listen made to stop the voice.

## In a real browser

Headless desktop Chrome, a throwaway profile, native mouse clicks through DevTools, on `http://`; the narration element's own events were
recorded.

| | `main`'s code | this branch |
|---|---|---|
| ▶ Play during the story: Garden Basics 2/13 and 5/13, Question & Answer 6/9 | paused at the click | goes on; the field plays |
| the same on 6/9, left alone | — | the clip reaches its own end |
| 🔊 Listen during the story: 5/13 and 6/9 | goes on | goes on |
| ▶ Play while the browser's voice reads (clips blocked) | cancelled | not cancelled, still speaking |
| Jam during the story | paused | paused |
| after ▶ Play: another level, Read aloud off (its button's own handler, not a mouse click) | — | paused |
| after ▶ Play: Jam joins (its button's own handler) | — | paused; the field plays on |
| in Firefly Crossing, read by the browser's voice: ▶ Play, then 🏠 Home (its button's own handler) | — | goes on, then stops with the field |

The last two rows and a repeat of all but the second were made on `60e14a4`, after PR review round 2; the code has not changed since.

**Not verified:** the mix by ear, a phone, Safari, Firefox, and `file://` (no asset loading changed).

## PR review

### Round 1 (`gpt-6.3-astra`, effort high, on `4ccdea5`): changes requested

<details><summary>GPT's review, verbatim</summary>

## Required changes

1. **High — A quest's previous story continues into the next phase.** `js/quest-run.js:453`, `js/quest-shell.js:290–300`. Resume a Firefly Crossing run whose first phase already qualifies for advancement. Press ▶ Play during narration, then **Make another way across**. The phase changes through `questPaintField()`, bypassing `renderStage()` and `stopSpeech()`. The previous phase's instructions continue over the new one. Stop the outgoing narration on successful advancement.

2. **Medium — Leaving a quest can leave its narrator speaking over Home.** `js/quest-shell.js:417–420`. Enter a quest, press ▶ Play during narration, then open Home. `leaveQuest()` stops the transport but leaves speech untouched. Previously Play had already silenced it. Stop narration on quest exit.

3. **Medium — A famous-tune reveal can inherit the level's narration.** `js/famous.js:270–275`, `js/level-engine.js:248`. Open *Breathing Grove*, immediately press Hint, Play, and claim the power card. The automatic reveal starts 450 ms later through `playFamous()`, which bypasses `start()` and never calls `stopSpeech()`. The introduction can continue over the reward. This contradicts the reveal guarantee in `reviews/TUN-173-voice-under-play.md:23`. Preserve the existing delayed-credit rules.

4. **Medium — The Jukebox regression test passes with the wrong playback policy.** `tests/narration.test.mjs:440–448`. The test disables `applyRegionInstrument()`. Entering the Studio then calls `narrate("")`, which already stops the old story before `start()` runs. Giving the Jukebox `keepVoice:true` would still pass. Exercise the first-visit guitar introduction that the review record explicitly identifies.

## Missing tests

1. Resume an advancement-ready quest, press Play during actual browser-voice fallback, advance, and assert cancellation of the outgoing narration.
2. Press Play during quest narration, leave through Home, and assert silence.
3. Complete *Breathing Grove* during narration and trigger its real delayed famous-tune reveal. Assert the story stops and the credit remains eligible.
4. Play a Jukebox song on first Studio entry with the guitar still locked. Assert its discovery narration is stopped by playback.
5. Exercise quest Play, whole-song playback, path audition and finale with `story.missing()` and cancellation counts. The current quest tests at `tests/narration.test.mjs:452–481` simulate successful baked clips, although shipped quest text uses browser speech.

## Notes

- The explicit `keepVoice` option is sound. The ordinary Play and Listen paths preserve narration without changing loudness, fallback selection or TUN-169's opening-call fade.
- `tests/narration.test.mjs:392` checks transport state only. The default harness audio clock cannot book field notes. Existing opening-melody tests and the author's browser evidence provide complementary coverage.
- No hard-invariant conflict found. This was a read-only source review of the requested SHA. I did not execute PR code or independently verify browser audio.

**CHANGES REQUESTED**

</details>

**My answers.** All four findings agreed, and all five missing tests added.

1. **High — a quest's story over its next phase: agreed, fixed.** `continue` calls `stopSpeech()` once the phase has advanced; a refused step
   leaves the voice alone. `main` has the same overlap when ▶ Play was not pressed, and that is fixed with it.
2. **Medium — a quest's narrator over Home: agreed, fixed** in `leaveQuest()`. Home over an ordinary level is a different case (*Choices*).
3. **Medium — a famous tune over the story: agreed, fixed** in `playFamous()`. `narrateSeq` does not move, so TUN-121's credit is still read.
4. **Medium — the Jukebox test proved nothing: agreed.** It now meets the guitar's card for real, and checks that its introduction had begun
   when `start()` was called.

**One GPT did not list, found while checking 3:** the Tower's reveal (`structureReveal()`) also sounds without `start()`. Fixed and tested.
(Round 2, finding 4: its level is won without ▶ Play, so this overlap was on `main` already.)

**Mutations on the round's changes:** 5, all caught: each of the four new calls taken out, and `keepVoice` given to the Jukebox. The quest
tests run twice, with the browser's voice (what a quest really uses) and with a baked clip.

**The suite:** the full local run on `4ccdea5` was stopped by its 15-minute limit, on a machine short of memory with other sessions'
suites running. It showed four failures, in tests that use a time budget or a mutation audit; CI's full run on the same commit passed. Each of the
four passed when run on its own.

### Round 2 (`gpt-6.3-astra`, effort high, on `11a6f6c`, the delta): changes requested

Run, not skipped: round 1's fixes touched four more source files. Nothing High or above, so the round goes on under the owner's delegation.

<details><summary>GPT's review, verbatim</summary>

## Required changes

1. **Medium — Jam can still inherit narration after Play.** `js/playback.js:400–404`, `tests/narration.test.mjs:442–450`. Open *Call the Band*, press ▶ Play during the introduction, then turn on Jam before the field finishes. Because `playing` is already true, Jam skips `start()` and therefore `stopSpeech()`. The band joins the field while the narrator continues. Previously Play had already silenced it. Stop narration when Jam is enabled during playback too, without restarting the transport.

2. **Medium — The quest silence assertions accept replacement narration.** `tests/narration.test.mjs:490–496, 513–520`. Replace `leaveQuest()`’s new `stopSpeech()` with `narrate(curStage().intro)`. Both Home cases still pass. The old voice is cancelled and a new clip starts, but `stopped()` checks neither new clips nor the current clip. The fake replacement clip never receives `missing()`, so the browser-voice count also stays unchanged. Assert that Home leaves no current or sounding clip and requests no replacement narration.

3. **Low — The Breathing Grove test can read a cancelled credit.** `tests/narration.test.mjs:468–477`. The fake timer returns `0` for every held callback and ignores cancellation. If the power-card callback called `clearFamousTimers()` immediately after `revealFamous(id)`, the test would still invoke the cancelled credit manually and pass. Use the cancellation-aware clock already implemented at lines 283–294 to advance through the reveal and credit.

4. **Low — The Tower explanation states a false prerequisite.** `tests/narration.test.mjs:464`, `DESIGN.md:207`. *Raise a Chorus* completes through crafting and previewing Towers. Neither step requires Play (`js/packages.js:138–149`). Craft the second Tower during narration and claim the card without ever pressing Play. The new cancellation is consistent with the owner's reveal policy, but describe it accurately as also fixing a pre-existing overlap.

## Missing tests

1. During *Call the Band* narration, press Play, then enable Jam while playback is running. Verify narration stops, Jam engages, and the transport continues without restarting. Cover both baked and fallback voices.
2. Strengthen the quest Home cases to reject replacement narration after cancellation.
3. Exercise Breathing Grove’s delayed credit with a clock that honours cancellation. Verify uninterrupted playback produces exactly one credit and pressing Play before it is due suppresses it.

## Notes

- The four round-one findings are addressed in the production code and Jukebox fixture. Successful quest advancement stops speech, refused advancement preserves it, and the famous reveal retains the existing credit eligibility guard.
- The ordinary-level Home decision is consistent with its overlay behavior. I found no new conflict with TUN-112, TUN-169 or `file://` loading.
- Read-only source review of the specified delta. I did not execute PR code or independently verify browser audio.

**CHANGES REQUESTED**

</details>

**My answers.** All four agreed, and the three missing tests added.

1. **Medium — Jam joining a field ▶ Play started: agreed, fixed.** Turning Jam on hushes the story itself; the field is not restarted. Every
   other sound in the game was then checked: what is left is the player's own tap on a choice or a tool, which never touched the voice.
2. **Medium — "silence" that accepts another reading: agreed.** The quest checks now ask for no current clip, none sounding and none new.
3. **Low — a cancelled credit read by hand: agreed.** The test runs on TUN-121's clock, now shared (`heldTimers()`), which honours
   `clearTimeout`; a second case presses ▶ Play before the credit is due, and it is dropped.
4. **Low — the Tower's level needs no ▶ Play: agreed**, and corrected in `DESIGN.md`, the test and above.

**Mutations:** 6, all caught, GPT's two among them: `leaveQuest()` reading the text again, and the credit cancelled as the reveal begins.

**Filed, not fixed:** a quest's next step is not read aloud at all (TUN-178).

### Round 3 (`gpt-6.3-astra`, effort high, on `60e14a4`, the delta): changes requested, in the tests only

Run, not skipped: round 2's fix changed what Jam does.

<details><summary>GPT's review, verbatim</summary>

## Required changes

1. **Low — Jam’s no-restart assertion misses a transport restart.** `tests/narration.test.mjs:474–478`. Press Play during *Call the Band*, then enable Jam. Replacing the in-play tempo adjustment with `Transport.begin(false)` would restart the sweep while both tests still pass. They spy on `start()` and `stop()`, but neither is needed to restart the transport. Monitor `Transport.begin()` and `Transport.end()` directly.

2. **Low — The uninterrupted credit test accepts a silenced credit.** `tests/narration.test.mjs:495–497`. Complete *Breathing Grove* and claim the card. If the delayed callback called `stopSpeech()` immediately after `narrate(f.credit)`, the test would pass despite the player hearing no credit. The revised assertion counts constructed clips and loses the previous sounding-clip check. Assert that the sole credit is current and unpaused.

3. **Low — The replay test cannot distinguish Play cancelling the credit from Stop cancelling it.** `tests/narration.test.mjs:494–496`. Move `clearFamousTimers()` from `start()` to `stop()`. The test still passes because it immediately calls `g.stop()` after pressing Play. A player who leaves the replay running would hear the unwanted credit. Advance beyond the credit deadline while playback remains active, then stop for cleanup.

## Missing tests

1. Strengthen both Jam cases to detect a direct transport restart and verify the fallback narrator is actually speaking through Play before Jam cancels it.
2. Strengthen both Breathing Grove cases to verify an uninterrupted credit remains audible and a continuing replay suppresses it without Stop.

## Notes

- The production Jam fix addresses the reported overlap. The quest Home assertions now reject replacement narration, the shared clock honours cancellation, and the Tower explanation is corrected.
- Read-only source review of the specified delta. I did not execute PR code or independently verify browser audio.

**CHANGES REQUESTED**

</details>

**My answers.** All three agreed, and both missing tests added. No game code changes.

1. **Low — a transport restart Jam's test would miss: agreed.** It now watches `Transport.begin()` and `Transport.end()`, and checks that the
   browser's voice was reading, uncancelled, through ▶ Play.
2. **Low — a credit begun and then silenced: agreed.** The credit must be the one clip sounding.
3. **Low — ■ Stop doing ▶ Play's work: agreed.** The replay is left running past the credit's time.

**Mutations:** GPT's three breakages, all caught.

### Round 4 (`gpt-6.3-astra`, effort high, on `4fcf843`, the delta): changes requested, in the tests only

Run, not skipped: the last of the four rounds agreed for this ticket.

<details><summary>GPT's review, verbatim</summary>

## Required changes

1. **Low — The fallback narrator can already be silent before Play.** `tests/narration.test.mjs:472–475`. Move `speechSynthesis.cancel()` in `speakStory()` immediately after `speechSynthesis.speak(u)`. The fallback test still passes. The utterance is logged, the cancellation happens before `watch()` takes its baseline, and Jam cancels again. Track the active utterance in the fake and assert that it remains active through Play.

2. **Low — The credit test still omits the current-clip assertion.** `tests/narration.test.mjs:499–500`. Set `curClip=null` immediately after `narrate(f.credit)` in the delayed callback. The credit remains unpaused, so the test passes. Turning Read aloud off then cannot silence it. Assert that `g.curClip` is the sole credit clip, as requested in round 3.

## Missing tests

1. Strengthen the fallback Jam case and uninterrupted credit case as described above.
2. Retain the previous early-Stop replay case alongside the continuing replay case (`tests/narration.test.mjs:496–501`). A credit timeout removed from `famousTimers` and guarded only by `!playing` passes both revised cases. Press Play during the reveal, stop before the deadline, then advance past it. The unwanted credit would be heard.

## Notes

- The transport spies catch the direct restart. The three specific mutations reported in the round 3 record are caught by inspection.
- No game code changed. Read-only review of the specified delta. I did not execute PR code or independently verify browser audio.

**CHANGES REQUESTED**

</details>

**My answers.** Both agreed, and both missing tests added. No game code changes.

1. **Low — a browser's voice already silent before ▶ Play: agreed.** The fake voice now keeps what it is in the middle of saying. Jam's test
   asks that it is still the story after ▶ Play, and nothing after Jam.
2. **Low — a credit that sounds but is not the current clip: agreed.** Round 3 asked for it and I had left it out. The test now asks that the
   credit is `curClip`, which is what turning Read aloud off stops.
3. **Missing test — a replay stopped early: agreed.** It is back as a third case, beside the replay left running.

**Mutations:** GPT's three breakages, all caught.

**The owner's decision (D41 = A, 2026-12-28, relayed by the coordinator):** push these test fixes and run a fifth round on them alone. If it is clean, or finds only
points about the tests, the review ends there, with no sixth round; anything about the game's code, or a High or Blocker, goes back to the owner.
