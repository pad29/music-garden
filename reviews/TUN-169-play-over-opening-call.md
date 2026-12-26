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
