# TUN-166 — Stop a Jukebox tune's or a famous reveal's tempo being saved as the player's own

Size **M**, `needs-owner`. Started from a design review of who owns the tempo, before any code (TUN-159's D20).

## Plan (Claude)

### The problem, as the player meets it
The Tempo slider is one number with two meanings: *what plays now*, and *what the player chose*. The game keeps the
player's number apart only while a famous **reveal** has borrowed the slider (`tempoOnLoan`). Everything else that moves
the slider in code looks, to the next settings save, like a choice. Measured on `50f551f` in the test harness, the
player's own tempo set to 108 by hand each time, then read-aloud toggled:

| What happened after 108 was set | Plays at | Saved as the player's | Should be saved |
|---|---|---|---|
| *Taps* from the Jukebox | 40 | **40** | 108 |
| any other song loaded, written at 150 | 150 | **150** | question 1 |
| a *Taps* reveal | 40 | 108 | 108 |
| a reveal, then undo | 108 | 108 | 108 |
| a reveal, 120 by hand, undo | 108 | **108** | 120 |
| a reveal, 120 by hand, undo, redo | 40 | **40** | 120 |
| a reveal, the Ballad groove (78), undo, redo | 40 | **40** | 78 |
| a seed planted, 120 by hand, undo the seed | 108 | **108** | 120 |
| a reveal, then a song written at 150 | 150 | 108 | question 1 |
| an arc reveal that turns the band on (`runReveal({jam:true})`) | 116 | **116** | 108 |

The last row is a third path, in neither the ticket nor review 11: the *game* calls `applyGrooveTempo()`, which ends the
loan as though the player had picked the band. The song row changes with what was played before it (150 or 108): the
sign that the rule is spread over the call sites. Two more from reading the code: a quest's draft is put on the field
with `applySong`, so opening a quest makes its tempo the player's too; and nothing puts the slider back after a reveal,
so the next level still plays at *Taps*' 40 (question 2).

### The rule
**The player's tempo is its own value, and only the player's actions (and a garden being loaded) write it.** The slider
is only what plays now. This turns today's rule around: instead of remembering the player's number while something
borrows the slider, always keep it, and let anything move the slider.

- `js/playback.js`: `let ownTempo` replaces `tempoOnLoan`; `playerTempo()` returns it. "Borrowed" needs no flag, no
  start and no end: it is simply the slider differing from `ownTempo`.
- **Writers of `ownTempo`, the whole list:** the slider's `oninput` (and `onchange`); a groove the player picks and the
  Jam button (`applyGrooveTempo`, as today); boot, after the stored tempo is on the dial; `applyProgress`, when the
  loaded garden has a tempo (TUN-164's rule); and, if question 1 is answered (a), loading a song of the player's own.
- **Everything else only moves the slider:** a reveal, the Jukebox, a link, undo and redo, a quest's draft, and an arc
  reveal's band (`runReveal` gets a tempo move that is not a choice).

| Path | Slider | The player's tempo |
|---|---|---|
| Slider moved by hand; groove picked; Jam pressed | the new tempo | **the new tempo** (as today) |
| Boot; a cloud garden with a tempo | the stored tempo | **the stored tempo** (as today) |
| A cloud garden without a tempo | unchanged | unchanged (as today; TUN-129) |
| Famous reveal | the tune's | unchanged (as today) |
| Jukebox tune; shared `#s=` / `#song=` link | the song's | unchanged (**fix**) |
| My Melodies, rescued sprout, own cloud song | the song's | question 1 |
| The finale's or a quest's hand-off to the Studio; a quest's draft | the song's | question 1 |
| Undo, redo | the snapshot's | unchanged (**fix**) |
| Arc reveal with the band | the band's | unchanged (**fix**) |

### Files and functions
`js/playback.js` (`ownTempo`, `playerTempo`, `applyGrooveTempo`, `oninput`/`onchange`), `js/famous.js` (`placeFamous`
drops its borrowing), `js/packages.js` (`runReveal`), `js/cloud.js` (`applyProgress`), `js/boot.js` (seed `ownTempo`),
`js/persistence.js` (comments). `applySong` and `restoreSnapshot` need **no** change for (b) or for undo; option (a) adds
one line at the callers that open the player's own songs, never inside `applySong`. No saved format changes, and no
scheduling code is touched, so the playback goldens should not move (checked, not assumed).

### Alternatives rejected
- **Lend from more places** (Jukebox, links, undo, redo each set `tempoOnLoan`): every new path must remember to, which
  is how this bug came back; and undo would need the loan in its snapshots, where a hand-set tempo between undo and redo
  still has to win over the snapshot's.
- **Do not write the tempo on an unrelated save:** it would fix the save, but the live answer would stay wrong, and the
  next slider or groove save, or a cloud load, would still have to know whose number it is.

### Tests that would prove it
Every row of the first table, through the real handlers where the harness can reach them: saved settings, the cloud
upload, and a reload. The ticket's case (108, *Taps*, read-aloud, reload: 108). Review 11's missing test 2, by hand and
with a groove. A link. The arc reveal's band. A quest's draft. TUN-164's test kept, its assertions moved from the loan
to the player's tempo. Playback still at the tune's own tempo, and a shared song still carrying the slider's. A guard
that only the listed places write `ownTempo`. Then the browser: *Taps*, read-aloud, reload.

### Risks
- Undo now leaves the slider and the saved tempo apart after a tempo change (row 8: plays at 108, saved 120, a reload
  shows 120). Undo moved the slider before too; only what is saved changes.
- Existing tests that set `tempoEl.value` directly and expect it to be the player's must act as a player instead.
- `js/` load order: `ownTempo` is seeded in `boot.js`, before any level renders.

### Questions for the owner
1. **Is a loaded song's tempo the player's choice?** (a) the player's own songs (My Melodies, the rescued sprout, their
   cloud songs, a hand-off to the Studio) set the player's tempo; the Jukebox and links do not. (b) No loaded song does:
   only the slider, a groove, or Jam. **My pick: (b)**: loading a song is choosing a song, not a speed for every later
   level, and it is one rule with no exceptions. The song still plays, saves and shares at its own tempo either way.
2. **When does the borrowed tempo leave the slider?** (a) As today: it stays until the player moves the slider, picks a
   groove, loads a song or reloads, so the level after *Taps* plays at 40. (b) It goes back to the player's tempo on
   entering a level or an empty Studio; the tune still replays at its own while it is on the field. **My pick: (b).**

## Design review (`gpt-6.3-astra`, `ask.sh` fresh, read-only, on the plan at `160f0c2` / code `50f551f`) — sound with changes (one High)
<details><summary>GPT's review, verbatim</summary>

## 1. Findings

1. **High — The proposed level-entry reset conflicts with TUN-129.** Set 108, reveal Taps at 40, then load a cloud garden without a tempo. `applyProgress()` leaves the slider alone but calls `renderLevel()`. An unconditional reset there would move it to 108, contradicting the plan’s unchanged/unchanged row. Preserve both values through this path. `js/cloud.js:249,260–261`, `js/level-engine.js:101–122`, `reviews/TUN-166-tempo-ownership.md:49,89–91`.

2. **Medium — “Entering an empty Studio” is not a distinct render path.** Play Taps, then load a v3 song with an absent or invalid tempo. `openStudioWith()` renders an empty Studio before applying the song. A generic reset changes playback from 40 to 108 despite the existing rule that an unusable song tempo leaves the slider alone. `resetTransient()` also runs between lesson steps and during quest repaints. Make the reset an explicit navigation decision. `js/home.js:73–91`, `js/save-share.js:68–71,87`, `js/level-engine.js:147,371–376`, `js/quest-shell.js:290–295`.

3. **Medium — The two slider handlers can disagree about whose number they commit.** While dragging to 120, a delayed `#song=` response or reward can set the slider to 40 before release. If the subsequent `change` rereads the dial into `ownTempo`, it promotes the programmatic value. Capture the actual player input and prevent a stale release from adopting an intervening write. Verify native event behavior before relying on it. `js/playback.js:417,490`, `js/boot.js:64–72`, `js/level-engine.js:224,248`.

4. **Medium — Option 1(a) can reintroduce the original bug through recovery.** Play Jukebox Taps, plant one seed, wait for autosave, load the rescued sprout, toggle read-aloud. The saved preference becomes 40. The same laundering occurs through Save → My Melodies. Neither the storage location nor a Studio hand-off proves the player selected that speed. `js/doc-model.js:190–196,302–306`, `js/save-share.js:19,190–192,239–251`, `js/level-engine.js:269–272`.

5. **Medium — The plan conflates choosing a tempo with persisting it.** Pick Ballad at 78 and reload immediately. Today the previous saved tempo returns. Neither the groove handler nor Jam-on saves settings. Preserve that timing. Jam-off changes neither number. The scripted arc band must change only playback, and only when Jam was previously off. `js/playback.js:394–410`, `js/packages.js:11–20`, `js/persistence.js:24–32`.

6. **Low — Quest classification is inconsistent and incomplete.** The plan calls a draft borrowed in prose and undecided in its table. Start a quest at a personal 96 and its default 108 appears. Switching comparison paths applies another song directly, bypassing `questPaintField()`. Neither action chooses a preference. A manual tempo change still writes the draft and invalidates its playback credit. `js/quest-run.js:377–384,453,477–488`, `js/quest-shell.js:258–263,403–406`, `reviews/TUN-166-tempo-ownership.md:42,53`.

**Architecture:** Keep the separate player tempo. Extending the loan requires every programmatic writer to participate. Reading only `progress.settings.tempo` loses unsaved groove choices. Seed the independent number from the normalized dial at boot and on an accepted cloud tempo, including legacy numeric strings.

**Undo:** Leave the player number alone, including ordinary edits. Plant at 108, choose 120, undo the seed. The existing snapshot restores playback to 108. The explicit preference remains 120. Changing which song properties ordinary undo restores is a separate editor decision. `js/doc-model.js:146–162,205–218,229–240`.

## 2. Complete termination rules

| Event | Player number | Slider |
|---|---|---|
| Manual tempo choice | Adopt chosen BPM | Chosen BPM |
| Explicit groove selection or Jam-on | Adopt groove BPM | Groove BPM |
| Boot or accepted cloud tempo | Adopt normalized BPM | Same BPM |
| Fresh package/level entry or deliberately opened blank Studio, under 2(b) | Unchanged | Return to player BPM |
| Another reveal, song, link, quest draft/path, finale hand-off, undo or redo | Unchanged | Replace with applicable song/snapshot BPM |
| Scripted band activation | Unchanged | Groove BPM if Jam was off |

A replacement can end one borrowing and begin another. Equal numbers need no special state.

**Neither value changes solely because of** Stop, replay, Jam-off, Home opening or closing, an unrelated save, Clear, automatic groove normalization, a refused or stale load, or a cloud load without tempo. Preserve existing behavior for missing song tempos. Do not reset on an ordinary lesson-step transition.

## 3. Owner decisions

- **Q1 — (b).** Every song load borrows. This includes personal songs, rescued sprouts, both finale hand-offs and quest drafts. It changes the historical persistence of ordinary loads, so the owner should explicitly accept that consequence.
- **Q2 — (b), with the navigation exceptions above.** A fresh activity should start at the preferred speed. Keep the arrangement’s speed while it remains on the field.
- **Jam-on — retain existing ownership for this ticket.** The button applies a potentially game-selected groove, so it is a weaker expression of intent than picking one. Changing that behavior belongs with TUN-11. No additional owner decision is necessary here.

## 4. Missing tests

1. Home sign-in during a 108 → 40 reveal, load 96, then Jukebox Taps and mixer/read-aloud. Assert actual stored and uploaded 96.
2. Repeat with absent, null, refused and stale cloud responses. Preserve both pre-load numbers.
3. Boot with no setting, fractional local tempo and legacy cloud `"96"`. Verify numeric ownership after normalization.
4. Exercise both link formats, including a delayed response during a slider drag and a response discarded after navigation.
5. Taps → ordinary song with missing/invalid tempo. Verify unchanged playback and preference.
6. Taps → edit → rescued sprout and separately Save → Load. Verify 40 in the song and 108 in settings.
7. Separate fresh level, lesson step, Home round-trip, blank Studio, package finale and quest finale transitions.
8. Quest A/B with distinct tempos, switch, reselect, resume, manually change tempo, undo and offer. Check draft, playback credit, artifact and preference independently.
9. Explicit groove and Jam-on/off versus scripted band with Jam initially on/off. Check immediate reload separately from reload after a settings save.
10. Undo reveal, change tempo **between undo and redo**, redo, then leave the level. Repeat with an ordinary seed edit and automatic meter-driven groove fallback.

Read-only review. No files changed or tests run.

**Verdict: sound with changes.**

</details>

### My answers (design review)
No finding is disputed, and GPT gives the same answer as the plan to both owner questions. Findings 2–5 were checked
against today's code in the harness.
1. **High, the level-entry reset would also fire on a cloud load without a tempo — agreed.** The plan did not say where
   the reset goes; inside `renderLevel()` it would be wrong. It goes at the player's own entries only (amendment 1).
   The High is about question 2's option (b), not about keeping the player's tempo apart.
2. **Medium, "an empty Studio" is not a separate path — agreed.** After *Taps*, a song with no tempo leaves the slider at
   40 today, and must still. The Studio resets only when it is opened with no song.
3. **Medium, the slider's two handlers can disagree — agreed.** In the harness: drag to 120, a song lands at 40, release:
   40 is saved today. Fix: only `oninput` writes the player's tempo and `onchange` only saves it, so a release cannot
   adopt a number the player did not choose. The browser's real event order is still to be checked.
4. **Medium, option 1(a) brings the bug back through recovery — agreed; it is the main reason for 1(b).** In the harness:
   Jukebox *Taps*, one seed planted, and the song carries 40; loaded back, then read-aloud toggled: 40 is saved.
5. **Medium, choosing a tempo is not saving it — agreed.** Ballad picked: the player's tempo is 78 at once, and the stored
   one stays 108 until the next settings save. That timing is kept, for grooves and for Jam.
6. **Low, quests are classified inconsistently — agreed.** A draft, a path switch and both finale hand-offs are song
   loads: they move only the slider. A tempo set by hand in a quest still writes the draft and is the player's.

Missing tests 1–10: agreed, all to be added; 7 and the reset half of 10 depend on question 2.

### The plan, as amended
1. **If question 2 is (b)**, the slider returns to the player's tempo at three places, and nowhere inside `renderLevel`,
   `renderStage` or `resetTransient`: opening a package's level (`openPkg`), *Next* onto a new level (`nextBtn`, not a
   lesson step), and opening the Studio with no song. A cloud load, a lesson step, a quest repaint, Home and back, and a
   song without a tempo leave the slider alone.
2. `ownTempo` is written by `oninput`, never by `onchange`.
3. Every song load is a loan under 1(b), quest drafts and hand-offs included.
4. Jam keeps today's ownership (TUN-11). The arc reveal's band moves only the slider, and only if Jam was off.

## Owner's decisions
**D40** (the coordinator's number for both questions), given by the owner in chat during Review 1 on 2026-12-28, relayed by
the coordinator, verbatim: *"D40: Q1:B, Q2:B"*.
1. *D1, is a loaded song's tempo the player's choice?* **(b): no loaded song's is.** Only the slider, a groove or Jam sets
   the player's tempo. This changes one thing on purpose: loading one of your own songs and then changing any setting
   used to save that song's tempo as yours, and no longer does. Rejected: **(a)** the player's own songs set it.
2. *D2, when does a borrowed tempo leave the slider?* **(b): also on entering a level or opening the Studio with no song,**
   where the slider returns to the player's tempo. Rejected: **(a)** as before, only when something else replaced it.

## The build
As amended, on `main` at `92ea450` (TUN-173 merged in). Three things the plan did not say:
- **The band's speed is its own function.** `playAtGrooveTempo()` moves the slider; `applyGrooveTempo()` does that *and*
  records the player's choice. The arc reveal calls the first; the groove control and Jam call the second.
- **The `?dev` level jump returns the slider too.** It is a level entry, and the owner playtests with it; without this, it
  would show a tune's tempo where the map would not. Dev-only.
- **The empty Studio returns it after it opens, not before,** so a refused entry (a sign-in is out) moves nothing.

Existing tests that set the slider directly and meant "the player did this" now fire its `input` too. New tests:
`tests/own-tempo.test.mjs` (the plan's table, the ticket's case, GPT's missing tests 3–10) and two in
`tests/cloud-sync.test.mjs` (missing tests 1 and 2).
