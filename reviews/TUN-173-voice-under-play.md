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

**Files.** `js/playback.js` (two lines and the comment); `tests/narration.test.mjs`; `DESIGN.md` and `README.md` (the narration entries).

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
`tests/narration.test.mjs`, on the real buttons' handlers, with the real `start()`.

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

**Not verified:** the mix by ear, a phone, Safari, Firefox, and `file://` (no asset loading changed).

## PR review
