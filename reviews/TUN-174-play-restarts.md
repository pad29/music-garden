# TUN-174 — Start the notes again when ▶ Play is clicked while the field is already playing

Branch `orchestrator/play-restart/root` · Size: labelled S, **worked as M** · `needs-owner`

**Why M.** The ticket says option A is an M "if that needs more than a small change to the row". It does (measured below): the phone's
row has to be re-spaced, and the transport needs a way to cut notes that are already sounding, which ■ Stop never does.

## Owner's decisions

The three questions are with the owner (D35, 2026-12-28). **Open.** The plan is for the suggested answers.

1. How is playback stopped? **Open** — planned for A (a separate ■ Stop).
2. Where does a restart begin? **Open** — planned for "where ▶ Play starts today".
3. A count-in again on a restart? **Open** — planned for yes.

## Plan (Claude)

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
- **A scripted reveal:** `stop()` runs `revealRestore`, so the restart is a plain ▶ Play with the player's own Loop and Jam, as two clicks
  give today.
- **Listening goals:** `ev.played` is set when playback starts from the first column, as today; a restart from a pinned cursor or later bars
  earns none. A quest's pass needs the whole span in one session, and a restart opens a new one: half of one run and half of the next is no pass.
- **TUN-173** (the voice under ▶ Play; PR #264, built in parallel) passes `keepVoice:true` from ▶ Play's click to `start()`, which otherwise stops the
  voice. A restart must pass it too, or the second click cuts the story. It does so by construction: a first click and a restart share one
  `start()` call, so the flag is written once. `stop({cut:true})` never reaches the voice, which does not play through the field's gains.
  Whichever pull request merges second keeps `countIn` and `keepVoice` on that one call, and adds the test: ▶ Play clicked twice while a
  story is being read leaves the voice going.

**If the owner answers otherwise**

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

## Choices I made that the owner might overrule

- ■ Stop is always there, dimmed when nothing plays, so that ▶ Play never moves under the finger.
- On a phone it is the ■ alone.
- A restart cuts the old notes (15 ms fade); ■ Stop still lets them ring out.
