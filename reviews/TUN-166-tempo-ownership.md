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
3. *D3 (from PR review round 2), how is a hand-set tempo taken?* **D45**, the owner in chat during Review 2, about 5:15 PM Central
   on 2026-12-28, relayed by the coordinator, verbatim: *"D45: A, with GPT reading the proposal before it's built"*. **(a): when
   the browser commits it** (`change`), from the number the hand last set, and the drag tracking is deleted. Rejected: **(b)**
   keep the drag tracking and fix GPT's six findings in it; **(c)** delete it and take every `input`, leaving the older
   cancelled-drag faults to a ticket. See *The proposal (D45)*.
4. *D3 again, reopened by the design review of (a):* **settled by D47, below.** GPT finds (a) not sound, with four Highs it says cannot be settled
   inside it, so (a) is not built. **(a)** build it anyway and accept the wider losses; **(b)** as before; **(c)** delete the drag
   tracking and take every movement of the hand at once; **(d)** a new rule that holds songs and cloud loads back while the
   slider is held. **My pick: (c)**, changed from (a) by the replays. See *My answers (design review of D45)*.
   **D46**, the owner on 2026-12-28, 5:38 PM Central, relayed by the coordinator: option 2, GPT reads (c) and (d) as one design review and
   nothing is built; the owner then chooses. GPT backs neither. My pick became **(c) with one added rule** (C+).
   **D48**, the owner on 2026-12-28, 5:57 PM Central, relayed by the coordinator: option 1, GPT reads C+ and nothing is built. GPT finds it
   not sound. I withdraw C+; the options and my pick are in *My answers (design review of C+)*.
   **D47, settled:** the owner on 2026-12-28, relayed by the coordinator about 7:20 PM Central, verbatim: *"D47: go with 1."* Option 1 was
   **(c)**: every hand move of the slider counts at once, the drag tracking goes, and GPT's own design is filed as its own ticket
   (**TUN-182**, Backlog). GPT does not back (c); its objection stands above, unsoftened. **The owner accepts four faults, by name,
   and nothing beyond them:**
   1. Firefox, a drag cancelled while a tune has the slider: the tune's tempo is saved. `main` does this too, but there an undo
      repairs it and here it does not.
   2. A drag cancelled after a song landed on the drag's starting number: the cancelled number is saved. `main` does not do this.
   3. Another setting changed mid-drag stores the unfinished number, as on `main`.
   4. A choice finished just as a song lands may not be stored if the page is closed before the next settings change. `main` loses
      it outright.
   **D49**, the owner on 2026-12-28, 8:08 PM Central, relayed by the coordinator: option 1 of the three after PR review round 3. **The owner also
   accepts these three, as named, and nothing beyond the seven:**
   5. Firefox: a groove, Jam or cloud garden's tempo lands while the slider is held, and that drag is then cancelled: the number the
      drag began at becomes the player's, and in a signed-in garden it can replace the cloud's.
   6. A drag away and back to its first number is not stored until the next settings change (as on `main`).
   7. A phone drag the system cuts off stays the player's tempo, even after an undo. New here.

   **Open disagreement.** Fault 5 is GPT's High in round 3. It is accepted by the owner, not fixed, and GPT has not withdrawn it: *"Cancelling an
   earlier drag can overwrite a newer preference, including the cloud garden's"*; *"**Required change:** A cancelled earlier gesture must
   not supersede an intervening cloud tempo, groove selection or Jam-on choice. A genuine subsequent adjustment must still work."*;
   *"The existing D47 handlers cannot reliably distinguish those cases. That remains an objection to the selected design, even though
   the implementation follows it."*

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

## PR review round 1 of 4 (`gpt-6.3-astra`, `ask.sh` fresh, read-only, on `2354d7a`) — changes requested (two High)
<details><summary>GPT's review, verbatim</summary>

## Findings

1. **High — Cancelling a slider drag can make a borrowed tempo permanent.** `js/playback.js:424,460–482,497`, `js/persistence.js:31`  
   Set 108, play Jukebox Taps, drag the slider towards 120, cancel the drag with Escape in Firefox, then toggle read-aloud. Firefox can restore the drag’s starting value of 40 and emit another `input` event. The handler adopts 40 as `ownTempo`, and the toggle saves it. Firefox’s [range cancellation implementation](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3375-L3425) and [Escape and touch-cancellation handlers](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L4214-L4226) establish this event path.  
   **Required change:** Preserve the pre-drag preference across cancellation. Distinguish a cancelled gesture from a deliberate choice, without allowing cancellation to overwrite a subsequently loaded cloud preference.

2. **High — Boot can adopt a browser-restored borrowed value.** `js/boot.js:31–33`, `js/playback.js:7`, `index.html:725`  
   Start as a guest with no stored tempo, play Taps without changing any settings, reload with browser form-state restoration, then toggle read-aloud. If the browser restores 40 before boot, the absent setting skips line 31 and line 33 adopts 40. Firefox [saves modified input values and restores them during element creation](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L5927-L6004), including [range controls](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L6329-L6344). The harness always starts with the markup value.  
   **Required change:** Establish the initial dial from its declared default when there is no stored tempo, independently of browser-restored state. Preserve the existing normalization of stored values and the absence of an unset settings field.

3. **Medium — A delayed song can suppress the save of a completed drag.** `js/playback.js:424,497`, `js/boot.js:73`, `tests/own-tempo.test.mjs:122–125`  
   Start at 96, open a delayed `#song=` whose tempo is also 96, drag to 120, let the song arrive, release without moving again, then reload immediately. Chromium compares the current value with the value before the first user edit when [deciding whether to dispatch `change`](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/core/html/forms/text_control_element.cc#L405-L415). Both are now 96. The in-memory preference is 120, but the save handler need never run. The new test unconditionally invokes it and uses a song at 150.  
   **Required change:** Ensure a completed manual gesture persists its captured choice even when an intervening programmatic write suppresses native `change`. Preserve cancellation semantics and avoid duplicate quest edits.

4. **Low — Clearing quest runs misses a genuine level entry.** `js/boot.js:105–112`, `tests/own-tempo.test.mjs:229–230`  
   Enable `?dev`, choose 96, enter Firefly Crossing at its default 108, then press **Clear quest runs**. The successful clear calls `restoreLastPackage()` and renders the package at 108. Entering that same package from Home gives 96. The writer-count test currently enforces this omission.  
   **Required change:** Restore the player's tempo when a successful clear takes the player out of quest scope. Leave a failed clear untouched. Update the structural guard.

5. **Low — The documentation still conflates snapshot tempo with personal tempo.** `DESIGN.md:226`, `js/doc-model.js:146–147`  
   Reveal Taps from 108, choose 120, then undo. Playback returns to 108 while the player's tempo remains 120. Both passages say undo returns the player's tempo. That wording is now demonstrably wrong.  
   **Required change:** Describe undo as restoring the pre-reveal song tempo. Also qualify the Jam wording in `DESIGN.md:195`, `README.md:169` and `js/playback.js:6` as **turning Jam on**. Turning it off chooses nothing.

## Missing tests

1. **Cancelled borrowed drag.** Start at 108, borrow 40, drag to 120, cancel with Escape or touch cancellation, then save through read-aloud. Assert playback 40 and stored, uploaded and reloaded preference 108. Verify native browser events.

2. **Browser-restored slider at boot.** Prepopulate the live range with 40 before boot while its declared default remains 108 and settings contain no tempo. Assert playback and ownership 108, with the field remaining absent until a settings save.

3. **Delayed song matching the drag's starting value.** Exercise 96 → drag 120 → delayed song 96 → release with no native `change`. Assert immediate reload restores 120. Include the existing different-tempo variant and a cancellation control.

4. **Dev navigation.** Drive the actual `devjump` handler instead of matching its source text at `tests/own-tempo.test.mjs:147`. Extend `tests/quest-leftovers.test.mjs:128,175` with distinct personal and draft tempos for successful and failed clears.

5. **Quest undo, resume and offering.** At `tests/own-tempo.test.mjs:191–205`, the last selection is A, but the test injects B's audition receipt and offers A. It never checks the saved artifact or exercises undo. Edit B, undo an ordinary note after changing tempo, switch paths, resume, audition the selected path, offer it and inspect the stored artifact's tempo independently of the preference.

6. **Actual My Melodies round-trip.** `tests/own-tempo.test.mjs:95–103` clones `currentSong()` and calls `loadSong()` directly. Drive Save, inspect `getSaves()`, then invoke the saved row’s Load handler. Confirm the song retains 40 and settings retain 108.

7. **Entry during playback with a pending autosave.** Start Taps, edit, enter a package or blank Studio before the rescue timer fires, then advance the timers. Assert stopped playback, empty undo history, unchanged rescue slot, and the next opening phrase booked at the personal tempo. Include a lesson-step control.

The ordinary ownership split, cloud replacement, groove normalization and scripted-band changes otherwise look sound. I found no lost assertion in the edited existing tests. The navigation reset's ordering against `stop()` and `journalClear()` is sound on the covered paths.

Read-only review of the pinned commit. No files changed, tests run or PR code executed. The native-browser findings are based on browser implementation sources and static tracing, without a live reproduction.

Changes requested: 2354d7ab4c22bb1a3368aa6b19ae76b9187d7165

</details>

### My answers (PR review round 1)
All five findings and all seven missing tests: **agreed, none disputed.** The approach is unchanged; no other browser was
run, so the Firefox event order rests on GPT's reading of Firefox's source.
1. **High, a cancelled drag adopts the tune's tempo — agreed, fixed.** A drag remembers the number it began at and the
   player's own tempo then. An `input` that lands on the starting number gives the player's own back. So a drag that is
   cancelled, *or dragged back by hand to where it began*, chooses nothing; the browser sends no `change` for the second
   either. A cloud tempo or a groove that lands mid-drag becomes what a cancel goes back to. A key other than Escape
   ends the drag's memory, so the arrows can still choose that same number.
2. **High, boot adopts a number the browser restored — agreed, fixed.** Older than this ticket, and the same fault. The
   slider starts from the page's default before any stored tempo is applied, and `autocomplete="off"` asks the browser
   not to restore it. A guest with no stored tempo still has none until a settings save.
3. **Medium, a late song at the drag's starting number swallows the save — agreed, fixed.** The pointer's lift saves the
   choice if the browser's `change` has not by then. Settings only: the song on the field is not the player's edit.
4. **Low, Clear quest runs is an entry too — agreed, fixed**, for a clear that takes the player out of a quest.
5. **Low, "returns the player's tempo" — agreed, fixed** in `DESIGN.md`, `EDITOR-DESIGN.md` and `js/doc-model.js`; "turning
   Jam on" in the three places named.

**Missing tests, all added:** 1–3, 6, 7 and the `?dev` jump of 4 in `tests/own-tempo.test.mjs`; 1's upload in
`tests/cloud-sync.test.mjs`; 4's successful and failed clears in `tests/quest-leftovers.test.mjs`, which now checks the
tempo on every way out of a quest; 5 replaces the test's wrong receipt with a real edit, undo, resume and offer.

## PR review round 2 of 4 (`gpt-6.3-astra`, `ask.sh` fresh, read-only, on `f870def`) — changes requested (three High)
Run, not skipped: round 1's two High fixes added new gesture code. New Highs in round 2, so the work **stopped here**; no
fix has been written or pushed since `f870def`.
<details><summary>GPT's review, verbatim</summary>

## Findings

1. **High — An unrelated keypress defeats cancellation.** `js/playback.js:431–440`

   Set 108, play Taps, drag to 120, press and release Shift while holding the mouse, then press Escape in Firefox. Shift clears `tempoDrag`. Firefox restores 40 and fires `input`, which now adopts 40. Toggle read-aloud and reload.

   The same problem occurs when dragging back by hand after pressing Shift. Firefox handles [range adjustment keys](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3733-L3798) separately from [drag cancellation](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L4213-L4224).

   **Required change:** Preserve active gesture ownership across unrelated keys. Distinguish actual keyboard adjustments from pointer rollback. The underlying cancellation bug predates this PR.

2. **High — Cancellation does not necessarily produce a restoring `input`.** `js/playback.js:428–440,488–498,513`, `DESIGN.md:195`

   Two concrete sequences expose this.

   - In Firefox, start at 96, drag to 120, let a delayed song restore 96, press Escape, then lift. Firefox [only dispatches `input` when the value changes](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3403-L3425). Cancellation leaves the dial at 96 without another `input`. The fallback saves 120.
   - On a touchscreen, drag Taps from 40 to 120 and have the operating system interrupt the gesture. [Chromium's touch handler](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/core/html/forms/slider_thumb_element.cc#L331-L376) has no equivalent rollback on `touchcancel`. [iOS WebKit](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/shadow/SliderThumbElement.cpp#L327-L375) handles cancellation alongside release and can dispatch `change`. The former leaves 120 available to the next settings save. The latter can save it immediately.

   **Required change:** Handle cancellation explicitly, including cancellation without a restoring event and cancellation followed by native `change`. Preserve intervening cloud or groove choices. The touch vulnerability predates this PR. The fallback saving a cancelled gesture is new.

3. **High — A non-primary finger can still operate the native slider.** `js/playback.js:434–435`

   Play Taps with a preference of 108. Hold one finger elsewhere on the page. With another finger, drag the slider away from 40 and back to 40, then release and toggle read-aloud.

   The second finger fails the `isPrimary` check, but Chromium's native slider checks the number of touches **targeting the slider**, which can be one. Its `input` events therefore adopt 40 without a drag record. See [Chromium's implementation](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/core/html/forms/slider_thumb_element.cc#L351-L375) and the [primary-pointer definition](https://www.w3.org/TR/pointerevents3/#the-primary-pointer).

   **Required change:** Track the gesture the range actually accepts. Protect an existing gesture against replacement by another pointer, including a primary pointer of another type. The underlying unwanted adoption predates this PR.

4. **Medium — A completed gesture can save a later gesture twice.** `js/playback.js:439–440,513`

   Under main-thread load, release an ordinary drag at 100. Its native `change` saves 100. Begin another drag to 130 before the first release's timer runs. The old timer sees the new `tempoUnsaved` and saves 130. Releasing the second drag saves 130 again. Cancelling it instead can leave the provisional 130 stored.

   The [HTML event loop](https://html.spec.whatwg.org/multipage/webappapis.html#task-queues) allows user-interaction tasks to take precedence over timers.

   **Required change:** Associate pending saves with a specific gesture and invalidate its fallback on completion or cancellation. A previous release must never consume another gesture's pending choice.

5. **Medium — A release without `change` leaves stale drag ownership.** `js/playback.js:431–440,513`

   Start at 108, borrow 40, drag away and back, then release. Load a song at 41. Use an accessibility slider adjustment to select 40. The old `tempoDrag.dial` still equals 40, so the handler restores 108 instead of accepting the new choice. WebKit supports [direct accessibility value changes](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/accessibility/AccessibilitySlider.cpp#L133-L144) without a preceding keyboard event.

   **Required change:** Retire the gesture even when native `change` never arrives. The new accessibility test at `tests/own-tempo.test.mjs:123–124` exercises a preceding drag that *did* receive `change`.

6. **Medium — An unrelated settings save can preserve a subsequently cancelled choice.** `js/playback.js:10,431–432`, `js/persistence.js:30–32`

   On a hybrid device, drag Taps to 120 with a finger, use the mouse to change another setting while holding the drag, then return the slider to 40 and release. The other setting has already stored 120. Returning to 40 restores 108 in memory, clears `tempoUnsaved`, and can leave 120 on disk.

   **Required change:** Keep provisional drag values out of unrelated persistence, or reliably reconcile any intervening save on rollback. The comment describing `tempoUnsaved` is currently false because `saveUserSettings()` never clears it. The underlying provisional-save problem predates this PR.

## Missing tests

1. **Cancellation after an unrelated key.** Cover Shift followed by Escape, manual return, and delayed-song release. Include genuine arrow-key adjustments during a held drag.
2. **Cancellation without restoring `input`.** Exercise Firefox's matching delayed song followed by Escape and lift, Chromium touch cancellation without `change`, and WebKit cancellation followed by `change`. Assert ownership, storage, upload, reload, and quest edit count.
3. **Multiple pointers.** Cover a secondary finger operating the slider and overlapping primary mouse, pen and touch gestures.
4. **Cross-gesture timer isolation.** Start the second gesture before running the first gesture's queued fallback. Assert exactly one save per committed gesture and none for cancelled choices.
5. **Stale gesture and intervening save.** Exercise the sequences in findings 5 and 6.
6. **Quest artifact identity.** `tests/own-tempo.test.mjs:304` accepts any melody at 96. Locate the actual artifact through `meta.localId === run.artifact.artifactId`, matching `js/quest-run.js:303–306`. Include an unrelated saved melody at 96.
7. **Pending rescue and actual opening playback.** `tests/own-tempo.test.mjs:166–176` uses two empty destinations. Removing the timer cancellation can still pass because `js/doc-model.js:305` skips empty songs. Include a destination with preplaced notes, verify the pending timer existed, and capture actual opening note times instead of replacing `bookOpening` with a `stepDur()` read. Include the lesson-step control under the same conditions.

## Round 1 disposition

The boot reset, stored-value normalization, successful and failed quest clears, snapshot terminology, Jam-on wording, and actual My Melodies round-trip look sound. I accept the deliberate rule that dragging back to the starting number chooses nothing.

Round 1's cancellation and delayed-save findings remain partially open. The added tests cover the intended ordinary sequences, but the claim that all seven missing tests are covered is too strong. The cancellation guarantee in `DESIGN.md:195` and the corresponding review answers also overstate the implementation.

Read-only review of the pinned delta. No files changed, tests run, or PR code executed. Browser findings are based on implementation sources and static event tracing, without a live reproduction.

Changes requested: f870def0c5474b585b764fa6a436e2b232894c16

</details>

### My answers (PR review round 2)
All six findings and all seven missing tests: **agreed on the facts, none disputed.** By GPT's own account the faults under
1, 2 (touch), 3 and 6 are older than this pull request; 4, 5 and 2's saving of a cancelled drag came with round 1's fix.
All six are in one place, the drag tracking (`tempoDrag`, `tempoUnsaved`, the pointer and key listeners, the timer). It
guesses what the browser is doing with the slider, and each patch leaves another order of events. I would not patch it a
second time.

### Proposed instead (D3, open): take the tempo when the browser commits it
`input` only remembers the number the hand put there. `change`, which the browser sends when the player lets go and the
number has changed, makes that remembered number the player's own and saves it. A cloud garden, a groove or Jam in between
forgets it. No gesture tracking, key listener, pointer ids or timer; the tracking code is deleted. This replaces amendment 2
of the plan ("`ownTempo` is written by `oninput`, never by `onchange`") and keeps its reason: the release takes the number
from the hand, never the one a song put on the slider.

Tried in a throwaway copy, replaying the events GPT describes (not in real Firefox, Safari or on a phone):

| Sequence | `f870def` | Proposed |
|---|---|---|
| Escape cancels a drag, with or without Shift (R1.1, R2.1) | wrong when Shift was pressed | right |
| A late song at the starting number, then Escape (R2.2) | wrong | right |
| Touch interrupted, Chromium: no more events (R2.2) | wrong | right |
| Touch interrupted, iOS: `change` arrives, the slider stays at 120 (R2.2) | 120 | 120: the browser commits what the slider shows |
| A second finger, away and back (R2.3) | wrong | right |
| Another setting saved mid-drag, then rolled back (R2.6) | wrong | right |
| Stale timer, stale drag (R2.4, R2.5) | wrong in GPT's orders | the code is gone |
| A song lands mid-drag at another number, released | right | right |
| **A song lands mid-drag at exactly the starting number, released (R1.3, Medium)** | right | **the drag is lost; the slider shows the number the player had before it** |

The last row is the cost: a shared link still loading, a drag under way, and the song's tempo equal to the player's old one.
Existing tests that fire `input` without `change` would send both, as a release does.

## The proposal (D45), for GPT's design review before it is built
It replaces amendment 2 of the plan and the drag tracking in `f870def`. Everything else built stays: `ownTempo`, its other
writers, the three entries and the two `?dev` ones, boot from the page's default.

**The rule.** The hand's number is a *pick* until the browser commits it. `input` records the pick and plays at it. `change`
makes the pick the player's own and saves it. Anything else that sets the player's own drops the pick.

```js
let tempoPicked=null;   // what the player's hand last put on the slider, until the browser commits it with "change"
function keepOwnTempo(){ ownTempo=+tempoEl.value; tempoPicked=null; }                  // boot, a cloud tempo, a groove, Jam on
tempoEl.oninput=()=>{ tempoPicked=+tempoEl.value; Transport.retime(); drawTempoTip(); };
tempoEl.onchange=()=>{ if(tempoPicked!==null){ ownTempo=tempoPicked; tempoPicked=null; }
  saveUserSettings(); questCommitSetting("tempo"); };
```

**Deleted:** `tempoDrag`, `tempoUnsaved`, the slider's added `pointerdown` and `keydown` listeners, the window's added `pointerup`
listener and its timer. The Tempo number tip's own listeners (TUN-148, TUN-150) are not touched.

**What it means, case by case** (the table under *Proposed instead*, and these):
- A cancelled drag never counts where the browser sends no `change` for it. Where the slider stays at the dragged number (Chromium
  on an interrupted touch) it plays there until something moves it, and the player's own is unchanged. Where the browser does
  send `change` (iOS, as GPT reads it), it counts: the slider shows that number and the browser calls it chosen.
- A settings save mid-drag stores the player's own from before the drag.
- A song that lands mid-drag: `change` commits the pick, never the song's number. If the song's tempo is exactly the drag's
  starting number, no `change` comes and the drag is lost; the slider then shows that number, which the player had before
  unless a tune had the slider. Accepted by the owner in choosing (a).
- A cloud garden, a groove or Jam mid-drag drops the pick. If the hand then moves on, that is a new pick; if it only lets go,
  `change` saves what the garden or the groove set.
- A pick left behind by a cancel without `change` is harmless only if every later `change` has an `input` of its own before it.
  **This is the assumption to attack.**

**Alternatives not taken:** the pick dropped on `pointercancel`, `touchcancel` or Escape as well (listeners again, and the browsers
differ in the order); the number read from the dial at `change` (a song that landed mid-drag would become the player's).

**Tests:** round 1's two gesture tests are rewritten to this rule; the tests that fire `input` alone and mean a finished move
send `change` too; GPT's round 2 missing tests 1 to 5 as event sequences (6 and 7 are in `40dd391`); the writer guard moves
one writer from `oninput` to `onchange`. **Docs:** `DESIGN.md`'s cancelled-drag line and `README.md`'s list of writers.

## Design review of the proposal (D45) (`gpt-6.3-astra`, `ask.sh` fresh, read-only, on `037a7b8`) — not sound (four High)
<details><summary>GPT's review, verbatim</summary>

## Findings

**D45's central assumption is false.** A native range control can deliver a later `change` without a fresh `input`, and an intervening programmatic write can suppress `change` even when it writes a different number from the drag's starting value.

This is a read-only review of the current branch and browser implementation sources. I changed nothing and ran no tests. The browser sequences below are source-derived, without live reproduction.

### 1. High — Firefox can still save a famous tune's tempo after cancellation

`reviews/TUN-166-tempo-ownership.md:392–396,403–405,412–413`  
`js/playback.js:427–440,513`

1. Own 108, play Taps at 40.
2. Drag to 120 and hold the mouse down.
3. Press ArrowRight. Firefox changes the value to 121 and fires `input` and `change`. D45 commits 121.
4. Press Escape. Firefox cancels the still-active drag, restores its starting value of 40 and fires `input`. D45 records 40.
5. Release the mouse and Tab away. Firefox's blur check compares 40 with its last committed value, 121. The rollback counted as a user value change. It can therefore fire `change`, committing 40.
6. Reload. The player's preference is the famous tune's tempo.

Firefox maintains separate drag-start and change-comparison values. A keyboard adjustment updates the latter while the former survives. See its [keyboard adjustment](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3733-L3795), [drag cancellation](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3374-L3425), [blur handling](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3328-L3335) and [change decision](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L2614-L2644).

**Required change:** A rollback must not supply a pending preference to a subsequent commit. Clearing the pick on Escape alone is insufficient because the restorative `input` follows it.

**Cannot be settled with the proposed two handlers alone.** The rollback and a deliberate accessibility adjustment followed by blur can present the same `input`, `change` sequence.

### 2. High — Chromium can commit a cancelled pick on a subsequent, motionless touch

`reviews/TUN-166-tempo-ownership.md:373,392–396,412–413`  
`js/boot.js:68–77`, `js/save-share.js:87`

1. Start at 96 with a delayed `#song=` request.
2. Touch-drag to 120. The operating system interrupts the touch. No `change` arrives.
3. The song lands at 40.
4. Touch the slider at its minimum, already 40, and lift without moving it.
5. Chromium need not emit `input` for that touch. It nevertheless checks for a change on `touchend`. Its remembered pre-edit value can still be 96, and the live value is 40.
6. D45 commits the abandoned 120.

Chromium [skips an unchanged slider position](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/core/html/forms/slider_thumb_element.cc#L153-L160), [checks for a change on touchend but omits equivalent touchcancel handling](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/core/html/forms/slider_thumb_element.cc#L331-L376), and [retains its pre-edit value until the change check or user reversion](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/core/html/forms/text_control_element.cc#L372-L415). A [script assignment follows a different path from a user edit](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/core/html/forms/input_type.cc#L797-L824).

A second variant needs no song. Interrupt a drag from 40 to 120, then deliberately drag from 120 to 40. Chromium can regard that as a return to the first gesture's starting value and suppress the second gesture's `change`.

**Required change:** Retire cancelled picks independently of whether the browser emits a restoring event. Cover the next interaction as part of cancellation testing.

**Cannot be settled inside D45 as written.** The first sequence and an uninterrupted drag followed by a late song can produce identical application-visible `input`, programmatic write, `change` sequences. They require opposite ownership decisions.

### 3. High — WebKit loses completed choices for different-tempo songs too

`reviews/TUN-166-tempo-ownership.md:378–381,407–409`  
`tests/own-tempo.test.mjs:221–224`

1. Start at 96.
2. Drag to 120.
3. A delayed song lands at **150**.
4. Release without further movement.
5. Reload. The preference can still be 96.

WebKit's [programmatic value setter](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/HTMLInputElement.cpp#L1153-L1167) records the newly assigned value as its last form-control change value. Its [change dispatcher](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/HTMLTextFormControlElement.cpp#L264-L273) compares against that value. Thus the release compares 150 with 150. This applies to the [mouse release](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/shadow/SliderThumbElement.cpp#L211-L220) and [iOS touch release](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/shadow/SliderThumbElement.cpp#L327-L345) paths.

The existing test manufactures the very event whose availability is in question.

**Required change:** Preserve the completed choice across a different-tempo replacement. The owner accepted the matching-start loss only. WebKit broadens that loss to any intervening assignment that changes the dial.

**Cannot be settled with `change` as the sole commit signal while permitting those assignments.** This alone prevents approval under the stated decision.

### 4. High — Firefox can undo a cloud replacement on a stationary release

`reviews/TUN-166-tempo-ownership.md:393–395,410–411`  
`js/cloud.js:242–261`, `js/boot.js:163–165`

1. Resume a signed-in session at local 108 while the cloud garden is loading.
2. Drag to 120 and hold still.
3. The cloud garden arrives at 96. `keepOwnTempo()` adopts 96 and clears the pick.
4. Release at the same physical position, without moving again.
5. Firefox recomputes the slider's value from the release coordinates. It can emit a fresh `input` at 120, followed by `change`. D45 saves 120 over the loaded 96.

Firefox explicitly [resamples the release position before checking for change](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3359-L3373). The same issue applies to a groove or Jam-on replacement during a held gesture.

There is a related keyboard loss. Focus the slider at 108, let the cloud set 107, then press ArrowRight once. Firefox can compare the resulting 108 with the still-focused baseline of 108 and suppress `change`. The player deliberately chose 108, but ownership remains 107. See the [focused script setter](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L1744-L1764) and [change comparison](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L2629-L2641).

**Required change:** Define and enforce the precedence of an intervening ownership replacement against native release resampling. Preserve a genuine subsequent keyboard adjustment.

**Cannot be settled inside the proposed event-only distinction.** A release-generated `input` carries no indication that the hand stayed still.

### 5. Medium — An outstanding pick can create a false quest save failure

`reviews/TUN-166-tempo-ownership.md:395–396`  
`js/quest-shell.js:403–406`, `js/doc-model.js:191–202`, `js/quest-run.js:43–53,467`

1. In a quest draft at 108, hold a touch drag at 120.
2. On a hybrid device, plant a seed with the mouse while holding the drag.
3. The seed transaction calls `noteEdit()`. `currentSong()` already reads 120 from the live slider, so the stored draft now contains 120.
4. Release the slider at 120. D45 commits the preference and unconditionally calls `questCommitSetting("tempo")`.
5. The reducer rejects the identical song with `no-change`. `noteEdit()` treats that rejection as an unsaved edit.
6. Switching quest paths can now be refused as `unsaved-edit`, although the draft was saved successfully.

The same underlying problem exists when a release reaches an already-restored draft after undo or a path switch. A pending tempo belongs to no particular run, version or revision. The receiving draft can lose its playback session through `cancelCompletionSession("edit")` even when nothing changed.

**Required change:** Skip a redundant quest tempo transaction before cancelling playback credit. Verify that the commit applies to the draft actually edited. Keep genuine persistence failures protected.

This part **can** be fixed independently of gesture tracking. It is an existing interaction that D45 leaves exposed.

## Disposition of the earlier findings

| Earlier finding | Disposition under D45 |
|---|---|
| Round 1.1 — cancelled borrowed drag | **Partially settled.** Plain Firefox Escape works. Finding 1 still promotes the borrowed value. |
| Round 1.3 — matching delayed song | **Accepted exception.** The exact case is settled by D45. Finding 3 establishes an additional, unaccepted loss. |
| Round 2.1 — unrelated key | **Settled for Shift.** Shift no longer destroys ownership state. A genuine adjustment during the drag exposes finding 1. |
| Round 2.2 — cancellation without restoring input | **Partially settled.** The immediate fallback is gone. Chromium's outstanding edit survives cancellation. WebKit's native cancellation commit counts under the owner's rule. |
| Round 2.3 — non-primary finger | **Settled for the reported sequence.** There is no primary-pointer filter. Overlapping inputs still share one pending pick. |
| Round 2.4 — cross-gesture timer | **Settled.** The timer is deleted. |
| Round 2.5 — stale drag and accessibility adjustment | **Settled for the reported sequence.** A fresh accessibility `input` replaces the pick. The broader stale-pick assumption fails in finding 2. |
| Round 2.6 — unrelated settings save | **Settled for the reported sequence.** `saveUserSettings()` reads the committed `ownTempo`. Subsequent native blur commits remain a separate risk. |

## Other paths examined

- **Level entry and empty Studio** — `js/home.js:64–75`, `js/level-engine.js:376`, `js/boot.js:90,113`. They correctly restore the committed preference at entry. They leave an outstanding pick alive. A subsequent release can change ownership after the new field has already started at the old preference.
- **Undo and redo** — `js/doc-model.js:206–219`. The snapshot remains playback state. A pending pick survives the restore and is exposed to the same browser-dependent commit outcomes as a song landing.
- **Cloud without a tempo** — `js/cloud.js:249`. Neither value is replaced, consistent with TUN-129. Refused and stale loads should likewise leave the pending interaction alone.
- **Groove and Jam-on** — `js/playback.js:404–420`. Clearing the pick works until a browser supplies another `input`. Jam-off and scripted band activation correctly avoid taking ownership.
- **Wheel, pen and accessibility** — Firefox's [preference-gated wheel adjustment](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3850-L3881) uses the same change comparison as its keys. Pen interactions can follow compatibility mouse handling. [Chromium](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/modules/accessibility/ax_node_object.cc#L5069-L5081) and [WebKit](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/accessibility/AccessibilitySlider.cpp#L133-L142) explicitly request input and change for direct accessibility adjustments. [Firefox's accessibility setter](https://github.com/mozilla-firefox/firefox/blob/main/accessible/html/HTMLFormControlAccessible.cpp#L582-L588) can [defer change until blur](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L2403-L2421). A blanket blur cleanup would therefore introduce another loss.
- **Tempo tip** — `js/playback.js:441–512`. Its listeners are presentation-only. Leave them independent.

## Simpler alternative

There is **no equivalent two-event implementation** satisfying all the stated outcomes. Findings 1–3 demonstrate why. The [HTML event rules](https://html.spec.whatwg.org/multipage/input.html#common-input-element-events) provide no gesture identity on `change` and allow different commit timing.

Keep the independent `ownTempo`. If deleting gesture tracking is absolute, the simplest defensible alternative is to separate the slider's preview from an explicit preference commit, or to prevent programmatic replacements from overwriting a pending native edit until it is resolved. Either requires an additional interaction rule. Neither is equivalent to the owner's current one-cost decision.

I would return those concrete browser outcomes to the owner before building D45. Reading the dial on `change`, testing `isTrusted`, or adding a timeout does not resolve the ambiguity.

## Missing tests

1. **Firefox rollback after an actual adjustment.** Taps → drag → ArrowRight → Escape → release → blur. Repeat with an enabled wheel adjustment. Assert that 40 never becomes the preference.
2. **Chromium cancellation followed by a no-op interaction.** Interrupt at 120, load 40, touch the existing minimum and release. Also test a second completed drag to the first gesture's baseline.
3. **WebKit's different-tempo replacement.** Extend `tests/own-tempo.test.mjs:212–228` with 96 → 120 → 150 and no `change`. Include a control where the player moves again after the replacement.
4. **Cloud precedence.** Exercise stationary Firefox release resampling, a genuine subsequent movement, Escape, and the focused 108 → cloud 107 → ArrowRight case. Repeat the replacement cases with groove and Jam-on.
5. **Pending entry and undo.** Exercise a level, blank Studio, refused entry, lesson step, undo and redo between `input` and a possible `change`. Check both the current field and the next entry.
6. **Quest concurrency.** Plant a seed during a held drag, then release. Check `editRev`, `questUnsavedEdit`, playback credit, switching, resume and the saved artifact. Separately switch drafts before release.
7. **Accessibility and blur.** Exercise direct input with immediate change, focused input with deferred change, and a prior cancelled gesture. Confirm that a no-op adjustment cannot consume an old pick.
8. **Persistence independently of the read-aloud helper.** Inspect storage, actual cloud PUT contents and immediate reload before invoking `keeps()`. Its extra settings save can conceal a missing original commit.
9. **Native browser verification.** The harness's range stub at `tests/harness.mjs:122–136` reproduces value normalization and records listeners. It cannot establish native event ordering. Capture real sequences in Chromium, Firefox, desktop WebKit and iOS WebKit, including touch interruption and pen input. Record `input`, `change`, focus, blur, cancellation, release and intervening programmatic writes.

The strengthened artifact-identity and pending-rescue tests at `tests/own-tempo.test.mjs:166–192,307–324` address round 2's missing tests 6 and 7.

Not sound

</details>

### My answers (design review of D45)
**Agreed: the assumption I asked GPT to attack is false, and I have not built the proposal.** I replayed GPT's sequences in a
throwaway copy, as the events GPT reads from the browsers' source. No real Firefox, Safari or phone was used.

1. **High, Firefox's cancelled drag after an arrow key: agreed,** reproduced (40 saved). (c) has it too, and also the plain Escape
   that (a) gets right.
2. **High, Chromium's touch cut off and then tapped: agreed on the facts,** both variants reproduced under (a). Under (c) the
   second is right and the first saves 120. I disagree that saving 120 there is a High: the hand did put it there, and it is
   not the tune's tempo.
3. **High, Safari loses the drag whatever the song's tempo: agreed,** reproduced. It is the finding that decides against (a): the
   owner accepted this loss for one matching number, not for every song. Under (c) the choice is kept and is saved with the
   next setting; it is lost only if the page is closed or reloaded before that.
4. **High, a cloud load during a drag: agreed on the facts, disagreed in part.** Saving 120 when the player lets go at 120 is
   defensible, under either rule. The arrow key pressed after a load is a real loss under (a) (108 lost, 107 kept), and right under (c).
5. **Medium, a false "not saved" in a quest: agreed.** Reproduced on `main`'s own source, so it is older than this pull request
   and independent of the choice. It goes to its own ticket.

GPT's missing tests 1 to 8 wait for the answer. 9 (real browsers) cannot be done here beyond Chromium.

| Sequence (the player's own is 108 unless said) | (a) | (c) |
|---|---|---|
| Taps, then another setting (this ticket's bug) | right | right |
| Taps, then drag to 120 | right | right |
| Firefox: Taps, drag, Escape | right | **40 saved** |
| Firefox: Taps, drag, arrow key, Escape, Tab away (1) | **40 saved** | **40 saved** |
| Another setting saved mid-drag, then Escape | right | **40 saved** |
| Touch cut off at 120, song at 40, tap at 40 (2) | **120 saved** | 120 saved |
| Touch cut off at 120, then dragged to 40, no `change` (2) | **40 lost** | right |
| Song at another number mid-drag, no `change` (3) | **120 lost** | right, unless reloaded before the next save |
| Song at the starting number mid-drag, no `change` | **120 lost** | right, unless reloaded before the next save |
| Song mid-drag, `change` arrives | right | right |
| Cloud 96 mid-drag, released at 120 (4) | 120 | 120 |
| Cloud 107, then an arrow key to 108, no `change` (4) | **108 lost** | right |

**Why (c).** I picked (a) before, on a shorter table. Every 40 in (c)'s column is one thing: Firefox putting a cancelled drag back
where it started while a tune has the slider. As I read it the live game does the same (**wrong when an undo follows**: see the next review, finding 1). Under (a), ordinary finished choices
can be lost. (c) is the plan as the first design review settled it (amendment 2), it is the least code, and it needs no
guess about what the browser is doing. **(d)** would keep a song from landing under the hand, but does not settle 1 or the first
half of 2, and has to know when the slider is held, which is the tracking that failed in rounds 1 and 2. If (c) is chosen, its Firefox case
is recorded as accepted and goes to a Backlog ticket, and `DESIGN.md`'s cancelled-drag line is corrected.

## Design review of C and D (D46) (`gpt-6.3-astra`, `ask.sh` fresh, read-only, on `222d3f1`) — both not sound; GPT backs neither
The two proposals, as sent:
```
DESIGN C: every movement by hand counts at once. The drag tracking (tempoDrag, tempoUnsaved, the added pointerdown, keydown and
pointerup listeners, the timer) is deleted.
  function keepOwnTempo(){ ownTempo=+tempoEl.value; }        // boot, a cloud tempo, a groove, Jam on
  tempoEl.oninput=()=>{ ownTempo=+tempoEl.value; Transport.retime(); drawTempoTip(); };
  tempoEl.onchange=()=>{ saveUserSettings(); questCommitSetting("tempo"); };
Known faults: (i) Firefox puts a cancelled drag back where it started and sends `input`, so while a tune has the slider the
tune's tempo becomes the player's; (ii) where no `change` comes, the choice is held in memory and stored only by the next
settings save.

DESIGN D: C, plus one rule: while the slider is held, nothing the game loads in the background may land. Two loads can: a song
from a slow `#song=` link (js/boot.js) and a cloud garden (js/cloud.js applyProgress). The whole load waits, not only its tempo,
and lands as it does today once the slider is let go.
  "Held" starts at `pointerdown` on the slider. It ends at `pointerup` or `pointercancel` anywhere, `lostpointercapture`, or the
  window losing focus. The waiting load runs in a task after that, so the release's own `input` and `change` come first.
  The keyboard, a wheel and accessibility tools never count as held: each step is a finished choice, taken at once as in C.
  A second waiting load of the same kind replaces the first. The loads' own checks (still signed in, still the same place)
  run when they land, not when they arrive.
Known: it does nothing about C's fault (i), and it tracks the pointer again, though only to delay a load, never to decide
whose tempo it is.
```
<details><summary>GPT's review, verbatim</summary>

**I would back neither as written.** C is the better starting point. D introduces a second problem, coordinating asynchronous loads with native slider gestures, without fixing the ownership failure that matters most to this ticket.

I reviewed branch `222d3f1` against `origin/main` at `e24ddf7`. I also checked the browser implementation sources. This was a static review. I changed nothing, ran no tests and made no live browser reproductions.

## Disposition of option A's four Highs

| Option A finding | C | D |
|---|---|---|
| 1. Firefox cancellation after an arrow key | **Not settled.** The restoring `input` adopts 40 immediately. Plain Escape fails too. | **Not settled.** No load need intervene. |
| 2. Chromium interrupted touch followed by a motionless tap | **Partly settled.** There is no stale pending pick. The interrupted 120 is already the preference, and the later tap can save it. A subsequent deliberate return to 40 is recognized in memory. | **Partly settled.** Same outcome. Cancellation releases the waiting song and leaves 120 owned. |
| 3. WebKit loses a completed choice when a different-tempo song arrives | **Partly settled.** Ownership survives in memory. Immediate reload can still lose the choice. | **Partly settled.** The specified link case works if the hold is detected and the release finishes first. Other asynchronous replacements remain possible. |
| 4. Firefox stationary release reverses a cloud replacement | **Partly settled.** The stationary release still wins. The subsequent keyboard adjustment is recognized in memory, even without `change`. | **Partly settled.** A correctly deferred garden wins over the release. Groove and Jam replacements remain exposed. The keyboard persistence loss remains. |

C and D genuinely remove A's stale-pick mechanism. That does not establish that the resulting preference is correct or durable.

## Findings

### 1. High — Both — A cancelled famous tempo can survive even undoing the reveal

`js/playback.js:7–16,427–440,513`, `js/doc-model.js:206–233`, `js/persistence.js:30–32`

1. Own 108. Reveal Taps at 40.
2. Drag to 120 and press Escape in Firefox.
3. Firefox restores 40 and sends `input`. Both designs adopt 40.
4. Undo the reveal before making another settings save. The slider returns to 108.
5. Toggle read-aloud and reload. The preference is **40**.

**Main is better in this sequence.** At `origin/main:js/playback.js:8–9,421`, the first movement clears `tempoOnLoan`. Undo then restores 108 at `origin/main:js/doc-model.js:211`. The next settings save reads the live 108.

Claude is right about the simpler case. Without the undo, main also saves 40 after cancellation. This holds for both the Jukebox, which never established a loan, and a reveal, whose loan the first movement cleared.

The broader claim that C's fault is no worse than main is false. The independent preference makes the mistaken adoption survive subsequent playback corrections. It can also carry 40 into the next level.

Firefox's [drag cancellation and value handling](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3374-L3425) establish the restoring event.

**Required change:** A native rollback must not establish ownership of a borrowed number. I would fix this before merging. It is the precise class of corruption the ticket promises to eliminate.

### 2. High — Both — A cancelled drag can overwrite a newer player's choice

`js/playback.js:404–419,431–433`, `js/cloud.js:247–249`, `tests/cloud-sync.test.mjs:786–795`

Own 108, borrow 40, drag to 120, then pick Ballad at 78 using another input device. Firefox cancels the original drag and restores 40. Both designs discard 78.

Under C, substitute a cloud garden at 96 for Ballad. The next settings save can upload 40 over 96. The branch already has a test requiring the opposite outcome.

D protects that cloud sequence only when its hold works. It does nothing for Ballad or Jam-on. A stationary release can also manufacture another `input` from the release coordinates, as Firefox's [release implementation](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3359-L3373) shows.

**Main:** Same underlying fault. The cloud load or groove clears the loan, and the later native input wins.

**Required change:** An intervening explicit preference replacement must invalidate the earlier gesture's authority. A fresh adjustment afterwards may choose again.

### 3. Medium — Both — An interrupted movement can reach disk and the cloud without a completed choice

`js/playback.js:431–433,513`, `js/persistence.js:19–32`, `js/cloud.js:176–195,205`

Drag Taps from 40 to 120. While holding it, change read-aloud with another device. That saves 120 immediately. Hold for longer than the cloud debounce, then cancel or drag back to 40 without `change`.

The local copy and possibly the cloud say 120. Memory says 40. A reload and a level entry can consequently give different answers.

This also explains the Chromium motionless-tap case. The later `change` saves a preference that the first touch already established. Chromium's [touch handler](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/core/html/forms/slider_thumb_element.cc#L331-L376) distinguishes touch end from interruption.

**Main:** Same provisional-save exposure.

**Required change:** Keep an unfinished pointer adjustment out of unrelated settings saves. I would accept an interrupted touch retaining a genuinely hand-selected number if the owner explicitly chooses that rule. I would not describe it as cancellation choosing nothing.

### 4. High — D — The list of asynchronous slider writers is incomplete

`js/save-share.js:266–280,196`, `js/home.js:93–95`, `js/level-engine.js:245–248`, `js/famous.js:264,269–271`

There is a third asynchronous **song load**.

1. Open My Melodies and click Load on a cloud song at 150.
2. Close the list while its GET is outstanding.
3. Drag from 96 to 120.
4. The GET completes. Its handler calls `loadSong()` directly.
5. Release without moving and reload.

D's two proposed waiting points never see this load.

There is also a timed famous reveal. Close the power card for Canyon Resonance (`js/packages.js:730–735`) and begin dragging during the 450 ms before Taps arrives. The reveal writes 40 during the gesture.

WebKit's [script setter](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/HTMLInputElement.cpp#L1153-L1167) and [change comparison](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/HTMLTextFormControlElement.cpp#L264-L273) explain why these assignments can suppress the release save.

**Main:** Both writers already exist. Main can lose the completed choice too. C improves its survival in memory. D offers no additional protection here.

**Required change:** Withdraw D's guarantee or cover every asynchronous replacement, including the cloud row and delayed rewards. The latter substantially expands the ticket.

### 5. High — D — Pointer lifetime is not a reliable native slider transaction boundary

`js/playback.js:434–440,448–506`, `js/load-gate.js:17–21,35–38`

Consider a finger holding the slider while another finger lifts elsewhere. Ending on any `pointerup` releases the waiting load prematurely. Matching one pointer ID avoids that example but leaves simultaneous pointer types and secondary contacts to resolve.

There are further failures:

- A press before the load gate opens can start native interaction. The gate stops propagation and deliberately permits browser defaults. D can miss the press entirely.
- Capture can transfer while a contact remains down. `lostpointercapture` is evidence about capture, not physical release.
- Window blur can occur with the mouse still held.
- A second drag can begin before the first release's queued task runs. That task can land a load under the second drag.

The engines also use different machinery.

| Engine | Relevant native behavior |
|---|---|
| Chromium | Mouse dragging uses thumb capture. Touch handling uses target touches and a separate touch-end path. |
| Firefox | The native drag remembers its starting value and resamples mouse or touch release. Escape can cancel before physical release. |
| WebKit | Desktop mouse release and iOS touch handling have separate paths. The latter tracks an exclusive touch and handles cancellation alongside release. |

Pen input adds direct manipulation and compatibility mouse handling. The [Pointer Events specification](https://www.w3.org/TR/pointerevents3/#implicit-pointer-capture) permits capture changes and [delayed compatibility mouse events](https://www.w3.org/TR/pointerevents3/#compatibility-mapping-with-mouse-events). The [HTML event loop](https://html.spec.whatwg.org/multipage/webappapis.html#task-queues) does not make a timer a universal boundary after native form processing.

**Main:** No corresponding load-deferral failure.

**Required change:** Do not make successful loading depend on reconstructing native slider lifetime. D can estimate a hold across these engines. It cannot establish the guarantee it claims.

### 6. High — D — Delaying the cloud restoration changes the sync protocol

`js/cloud.js:108,148–149,280–325,391–419`, `js/persistence.js:19–32`

A cloud response arrives during a drag. If the implementation queues `applyProgress()` alone, `cloudSync` is already `"ready"` at line 315 and the cloud row is already stored at line 320. The release can snapshot the previous garden's live controls into the newly loaded garden and schedule an upload.

D explicitly says the whole load waits. Implementing that correctly requires delaying the surrounding `signedInRun()` transaction, including its completion.

Even then, there is a new behavioral difference. Suppose the cloud response contains 96, the player continues dragging from 120 to 130 after it arrives, and then releases. D saves 130 locally during `"loading"` and subsequently replaces it with 96. Main and C can retain the genuine later movement.

**Required change:** Specify the precedence of that later movement. Keep the run non-writable until restoration, recheck the run and cached account immediately before installation, and settle every discarded wait. Never publish success for an unapplied garden.

### 7. High — D — Waiting loads have no complete termination policy

`js/boot.js:68–79,163–165`, `js/level-engine.js:109,131`, `js/cloud.js:108,296–323,404–419`

| Event while waiting | Actual consequence |
|---|---|
| Sign-out or account replacement | The garden must be discarded. Check `_cloudRun` first, then account name and `sub`. An obsolete waiter must not revoke a newer run. A public song has no equivalent sign-out guard today. |
| Level entered | The link's `here()` rejects it through `songLoadToken`. A resumed cloud garden has **no** equivalent location guard. It may still replace the newly entered level. |
| Page closed | A discarded document loses its queued work. Any local save made while loading can remain on disk. No eventual timer is guaranteed. A cached page needs an explicit restoration policy. |
| Hold never ends | The song may never arrive. A garden may remain `"loading"` indefinitely, disabling uploads. A waiting form sign-in can also keep `authBusy` elevated. |
| Another response replaces the first | Discarding a callback without resolving its awaiting operation can strand the older sign-in. Response arrival order alone cannot decide which account owns the load. |

Main already permits an automatic cloud resume to replace a level entered while the request is outstanding. D extends that interval deliberately and potentially without bound. A form sign-in has different navigation guards from boot resume.

**Required change:** Define cancellation, replacement, page lifecycle and bounded recovery before building D. A timeout introduces another owner decision about whether to abandon the load or interrupt the gesture.

### 8. Medium — Both — A redundant quest commit can still falsely block switching paths

`js/quest-shell.js:403–406`, `js/doc-model.js:191–202`, `js/quest-run.js:43–53,467`

Drag quest B to 120. Plant a seed while holding the slider. The seed edit serializes 120 through `currentSong()`. Release. The tempo transaction submits the identical song, the reducer returns `no-change`, and `noteEdit()` records an unsaved edit. Switching paths can now be refused.

**Main:** Same behavior. Claude's decision to separate this issue is reasonable.

**Required change:** Skip redundant quest transactions before cancelling playback credit, while preserving genuine write failures. I accept a separate ticket for this existing defect. A replacement tempo design must not introduce additional duplicate transactions.

## What I would build instead

Keep `ownTempo`, D40's load and navigation decisions, and the branch's boot correction. Leave asynchronous loads on their existing paths.

For hand adjustments, I would separate **controlling a pointer gesture** from **observing a native range gesture**.

- Give pointer interaction an application-controlled drag surface, with one accepted pointer, explicit capture and no competing native drag underneath it. Retain the native range for keyboard and accessibility.
- During a pointer drag, preview the hand's value through the existing playback control. Keep the preference unchanged until a successful release.
- On release, commit the last genuine adjustment once. A cancellation or return to the starting number chooses nothing.
- A song or snapshot replacement may change playback without becoming the preference. A cloud tempo, selected groove or Jam-on supersedes the earlier gesture. A stale release cannot reverse it.
- Take genuine keyboard and accessibility adjustments directly, including adjustments for which `change` is suppressed. Deduplicate subsequent persistence and quest work.

This requires more control code than C. It also requires real accessibility and touch verification. Its advantage is that the game defines the pointer transaction it must recognize, while cloud restoration remains independent.

If that exceeds the owner's size budget, **C is the smaller compromise**. Its acceptance would need to explicitly include the newly persistent rollback in finding 1, the cloud overwrite in finding 2 and the immediate-reload losses. I would accept the existing quest issue and a narrowly documented interrupted-touch exception. I would not accept saving a cancelled famous tempo over a player's choice.

## Missing tests

1. **The main comparison.** Reveal Taps from 108, drag, Escape, undo, toggle read-aloud. Assert playback, preference, storage, uploaded tempo and reload all return 108. Repeat without undo and with a Jukebox load.
2. **Mixed cancellation.** Repeat with Shift, ArrowRight, wheel where enabled, manual return, touch cancellation and a later motionless tap. Check that a genuine subsequent choice of 40 remains possible.
3. **Replacement precedence.** During a drag, apply a valid cloud 96, Ballad 78 and Jam-on independently. Exercise stationary release, cancellation and a genuine fresh adjustment. Include absent, refused and stale cloud loads.
4. **All late writers.** Exercise `#song=` at both 96 and 150, a cloud My Melodies row after closing its overlay, the timed Taps reward, undo and redo. Verify the song's tempo independently of the saved preference.
5. **Durability.** Inspect `mg_progress`, the actual PUT body and immediate reload **before** calling `keeps()` at `tests/own-tempo.test.mjs:62–65`. Its extra settings save hides missing persistence.
6. **Concurrent saves.** Save read-aloud or mixer changes while dragging. Advance beyond the cloud debounce before cancellation. Assert that no provisional preference escaped.
7. **Pointer isolation.** Exercise a secondary finger, overlapping mouse and touch, pen, capture loss, blur, page hiding, a press spanning the load gate, and two consecutive gestures before queued work runs.
8. **Quest correctness.** Assert one edit per completed adjustment, no false `questUnsavedEdit`, preserved credit on cancellation, correct draft identity after switching, and the offered artifact's actual tempo.
9. **Native verification.** Record real event sequences in Chromium, Firefox, desktop Safari and iOS Safari, including physical touch interruption and pen where available. Verify keyboard and assistive adjustments. The harness can prove the game's response to an event sequence. It cannot prove which sequence a browser supplies.

Retain the existing boot normalization, ordinary ownership, reveal undo/redo, groove, navigation, rescue and artifact-identity tests. Do not weaken the cancellation assertions at `tests/own-tempo.test.mjs:111–128` or `tests/cloud-sync.test.mjs:786–795` merely to make either proposal pass.

C: Not sound  
D: Not sound  
I would back: neither

</details>

### My answers (design review of C and D)
I replayed what I could on `main` (`e24ddf7`), C and the addition below, in throwaway copies with the test harness. No real Firefox,
Safari or phone was used.

1. **High, both, a cancelled famous tempo outlives the undo: agreed, and I was wrong.** I had said C is no worse than the live game.
   Reveal, drag, Escape, undo, read-aloud: `main` keeps 108, C saves 40. Without the undo both save 40.
2. **High, both, a cancelled drag beats a newer choice: agreed for the cancel;** reproduced with Ballad, on `main` too.
   I disagree that a release at 120 after a load is wrong: the player let go there.
3. **Medium, both, an unfinished move can be saved: agreed,** the same on `main`. I would accept it here: it takes a second input
   device mid-drag, and the next settings save corrects it if memory is right.
4. **High, D, the list of late loads is incomplete: agreed.** A cloud row in My Melodies calls `loadSong()` straight from its request, and a
   famous reward arrives on a timer. This and 6 decide against D for me.
5. **High, D, "held" cannot be known reliably: agreed** from reading; not tested.
6. **High, D, delaying a cloud garden changes the sync: agreed.** `cloudSync` is `"ready"` before `applyProgress()` runs.
7. **High, D, waiting loads have no end: agreed.**
8. **Medium, both, the false "not saved" in a quest: agreed.** GPT accepts the separate ticket, TUN-181.

**I withdraw D. I no longer back C as written.** GPT's own alternative (the game runs the drag itself; the browser's slider stays
for keys and accessibility) is the thorough answer, but it is a new control with touch and accessibility checks on real
devices: a ticket of its own, probably L.

### C with one added rule, as first tried (written up as C+ below; GPT has not read this)
**While a tune has the slider, landing on the tune's own number chooses nothing,** until a move is finished (`change`). Every other
move by hand counts at once, as in C. The game remembers the number it last put there for a tune, and the player's own from before.
There is no tracking of pointers, keys or time. GPT accepted the same idea in round 1 ("dragging back to the starting number
chooses nothing").

What the next settings save stores, the player's own being 108:

| Sequence | `main` | C | C + rule |
|---|---|---|---|
| Taps, then read-aloud (this ticket's bug) | **40** | 108 | 108 |
| Reveal, drag to 120, Escape, undo (1) | 108 | **40** | 108 |
| Reveal or Jukebox, drag to 120, Escape (1) | **40** | **40** | 108 |
| The same, then a level | **40** | **40** | 108 |
| Taps, drag, pick Ballad (78), Escape (2) | **40** | **40** | 78 |
| Taps, drag to 120, read-aloud, Escape (3) | **40** | **40** | 108; 120 is stored until that save |
| Song at 150 lands mid-drag at 120, no `change` | **150** | 120 | 120; 108 is stored until that save |
| Taps, drag, arrow key, Escape, Tab away | **40** | **40** | **40** |
| Taps, drag, a song at 150 lands, Escape | **40** | **40** | **40** |
| 40 chosen on purpose: by keys, or after a finished move | 40 | 40 | 40 |
| Dragged away from 40 and back to it in one drag | 40 | 40 | 108, by the rule |

Trial result: the cloud suite passed; two tests in `tests/own-tempo.test.mjs` failed, both written for the drag tracking. One
reaches 40 by keys with no `change` in between, and stops there, so its later cases did not run. The other expects a save on
release when no `change` comes, the gap in the seventh row. GPT asks that such assertions not be weakened merely to pass.

## The proposal (C+), withdrawn after GPT's design review below
**Not built.** Kept as GPT read it; its replay claims and its last row are corrected below. Whether to go this way is the owner's choice (*Owner's decisions*, item 4). It is C, with one
rule more. Everything else on the branch stays: `ownTempo`, D40's loads and entries, the boot correction.

**The rule.** Every move of the slider by hand counts at once. The exception: while a song, a famous tune, an undo or the arc
reveal's band has put its tempo on the slider, a move that lands on exactly that number chooses nothing, and the player's own
goes back to what it was before. A finished move (`change`) ends the exception.

```js
let lentTempo=null, ownBefore=ownTempo;   // the number the game last put on the slider, and the player's own from before the hand moved it
function lendTempo(v){ tempoEl.value=v; lentTempo=+tempoEl.value; ownBefore=ownTempo; }     // a song, a reveal, undo and redo, the arc reveal's band
function keepOwnTempo(){ ownBefore=ownTempo=+tempoEl.value; }                               // boot, a cloud tempo, a groove, Jam on
function playAtOwnTempo(){ tempoEl.value=ownTempo; lentTempo=null; }                        // a level, an empty Studio
tempoEl.oninput=()=>{ ownTempo=+tempoEl.value===lentTempo ? ownBefore : +tempoEl.value; Transport.retime(); drawTempoTip(); };
tempoEl.onchange=()=>{ lentTempo=null; saveUserSettings(); questCommitSetting("tempo"); };
```
**Deleted:** `tempoDrag`, `tempoUnsaved`, the added `pointerdown`, `keydown` and `pointerup` listeners, and the timer. **Changed to call
`lendTempo`:** `applySong` (`js/save-share.js`), `placeFamous` (`js/famous.js`), `restoreSnapshot` (`js/doc-model.js`), `playAtGrooveTempo`.

**What it fixes that `main` gets wrong:** this ticket's bug; a cancelled drag of a tune's slider (Firefox's Escape), alone, before a
level or after picking a groove; a song landing mid-drag being saved as the player's. The table above has each, as replayed.

**What stays wrong, against `main`:**
| Case | `main` | C+ |
|---|---|---|
| Firefox: a tune's slider dragged, an arrow key mid-drag, Escape | the tune's tempo is saved | the same |
| Firefox: a tune's slider dragged, another song lands, Escape | the first tune's tempo is saved | the same |
| A song lands mid-drag and no `change` comes | the song's tempo is what the next save stores | the hand's number is, but not until that save |
| Another setting changed mid-drag, then Escape | 120 stored, then the tune's 40 | 120 stored, then the player's own |
| A touch the phone cuts off | the number under the finger counts | the same |
| Dragged off the tune's number and back in one drag | chooses it | chooses nothing: by the rule |
| **Worse than `main`:** after a tune, a groove, Jam or a cloud garden sets the tempo, and the first move after it goes to exactly the tune's number | chooses it | ignored once; a second move works. From reading the sketch, not replayed |

The last row can be closed by ending the exception at a groove, Jam or cloud load, but then Escape after one of them brings
finding 2 back. I would keep it as sketched: one ignored move, on one number, against a lost choice.

**GPT's eight findings on C and D:**
| Finding | C+ |
|---|---|
| 1. High: a cancelled famous tempo survives undoing the reveal | **Answered** for Escape and a restoring touch cancel; not after an arrow key mid-drag |
| 2. High: a cancelled drag overwrites a newer choice | **Answered** for the cancel (Ballad replayed; the cloud test passes). **Not** for a release that re-reads 120: I dispute that it is wrong |
| 3. Medium: an unfinished move can reach disk and the cloud | **Not answered;** memory is right and the next save corrects it. As on `main` |
| 4 to 7. High: D's late loads, hold, sync and waits | **Do not apply:** no load waits |
| 8. Medium: the false "not saved" in a quest | **Not answered here:** TUN-181 |

**Tests:** GPT's missing tests 1 to 6 and 8 as event sequences; 7 only where C+ has a rule for it; 9 needs real browsers. Of the
two tests that failed in the trial, the keys case gets the `change` that browsers send with each key. The late-song case
would assert what C+ does (right in memory, stored by the next save), and that is weaker than today's assertion: the owner
should know it. **Where to attack:** a real order of events in which a player's finished choice equals `lentTempo` and is
ignored, or a cancel that restores a number other than `lentTempo`.

## Design review of C+ (D48) (`gpt-6.3-astra`, `ask.sh` fresh, read-only, on `2d732d4`) — not sound (four High)
<details><summary>GPT's review, verbatim</summary>

**C+ is not sound.** Keep `ownTempo`, the owner's D40 decisions and the boot correction. Reject the proposed rule for recognizing a hand-set tempo.

The central problem is that the last number the game assigned, the starting number of a drag and the number a player deliberately chooses can all be different. C+ treats them as interchangeable.

I reviewed `2d732d4` against `origin/main` at `e24ddf7`, including the browser implementation sources. This was a read-only review. I changed nothing and ran no tests. The browser sequences below are source-derived, without live reproduction.

## 1. High — A finished keyboard choice can be ignored even when `change` arrives

`reviews/TUN-166-tempo-ownership.md:885–895,926–929`  
`js/boot.js:68–76`, `js/save-share.js:87`, `js/playback.js:431–433,513`

In Firefox:

1. Start at 108 with a delayed `#song=` request.
2. Tab to the slider while it still shows 108.
3. The song arrives at 107. C+ records `lentTempo=107`, `ownBefore=108`.
4. Press ArrowRight. The slider reaches 108. Firefox can suppress `change` because 108 is its focused comparison value.
5. Press ArrowLeft. The slider reaches 107. This time Firefox fires `input` **and `change`**.
6. C+ restores `ownBefore` on `input` and saves **108** on `change`.

The player deliberately chose 107. Playback says 107, the saved preference says 108, and entering another level exposes the discrepancy.

Firefox's [script setter](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L1744-L1764), [keyboard handler](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3733-L3795) and [change comparison](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L2614-L2644) establish the event order.

**Likelihood:** Low for this particular keyboard sequence. A more accessible variant starts at 180, receives Taps at 40, then uses End and Home. Neither requires simultaneous input devices.

**Main:** Correct. The second adjustment clears any loan and the save reads 107.

**Required change:** Recognize a genuine keyboard or accessibility adjustment independently of the last programmatic number. The proposal's assertion that browsers send `change` with each key is false.

**Cannot be settled inside C+ as written.**

## 2. High — The proposal's Ballad replay contradicts its own implementation

`reviews/TUN-166-tempo-ownership.md:869,890–898,912–915,921`  
`js/playback.js:404–419`, `js/packages.js:15`

The sketch explicitly changes `playAtGrooveTempo()` to call `lendTempo()`. The existing `applyGrooveTempo()` calls `playAtGrooveTempo()` followed by `keepOwnTempo()`.

Following those instructions literally gives this result.

| Event | `lentTempo` | `ownBefore` | `ownTempo` |
|---|---:|---:|---:|
| Taps | 40 | 108 | 108 |
| Drag to 120 | 40 | 108 | 120 |
| Ballad calls `lendTempo(78)` | 78 | 120 | 120 |
| Ballad calls `keepOwnTempo()` | 78 | 78 | 78 |
| Escape restores 40 | 78 | 78 | **40** |

The next settings save keeps 40. Jam-on has the same problem.

Conversely, a fresh adjustment to 40 after Ballad **works** under the literal sketch. The last row of the comparison table is therefore wrong for grooves and Jam.

The cloud case is different. `applyProgress()` assigns the slider directly before calling `keepOwnTempo()`, so the previous `lentTempo` survives.

The replay may be accurate for the throwaway implementation. It cannot establish the behavior of the published sketch.

**Likelihood:** Low for cancellation during a groove selection. Ordinary adjustment after choosing a groove is entirely plausible.

**Required change:** Separate the scripted band's playback assignment from the player's groove assignment. Specify both paths explicitly and reconcile the replay with the actual proposal before relying on it.

This particular inconsistency is fixable inside C+. The underlying cancellation problem remains.

## 3. High — A cancelled borrowed tempo still survives undo

`reviews/TUN-166-tempo-ownership.md:890–895,906–907,920`  
`js/playback.js:427–440,513`, `js/doc-model.js:206–233`, `js/persistence.js:30–32`

1. Own 108. Reveal Taps at 40.
2. Drag to 120.
3. Press ArrowRight. Firefox commits 121. C+ clears `lentTempo`.
4. Press Escape. Firefox restores 40 and emits `input`.
5. Undo the reveal. The slider returns to 108.
6. Toggle read-aloud and reload.

C+ saves **40**.

**Main saves 108** after that final toggle. Its slider once again contains 108.

Claude's comparison stops too early. Both versions can save 40 immediately after cancellation, but C+ makes that mistake survive a subsequent correction to playback. This is precisely the regression established in D46 finding 1.

There is an independent path without an arrow key.

1. Have a cloud My Melodies request outstanding.
2. Play Taps, then drag from 40 to 120.
3. The requested song arrives at 150, replacing `lentTempo`.
4. Escape restores the original drag's 40.
5. C+ adopts 40 because it differs from 150.

The cloud row can actually land this way through `js/save-share.js:266–268`. The asynchronous load does not use the shared-link location guard.

Firefox retains the [original drag-start value independently of the change baseline](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3337-L3425).

**Likelihood:** Low for arrow-plus-Escape, very low for the overlapping cloud-song example. Both are genuine paths to the exact corruption this ticket promises to eliminate.

**Required change:** A keyboard commit or intervening song assignment must not destroy the information needed to recognize a later native rollback.

**Cannot be settled inside C+.** Consider these two sequences as seen by its handlers.

| Deliberate selection | Cancellation |
|---|---|
| Drag through 120 to 121 | Drag to 120, ArrowRight to 121 |
| `change` at 121 | `change` at 121 |
| Home to 40 | Escape restores 40 |
| `change` at 40 | Blur can produce `change` at 40 |

The observable numeric inputs and changes can be identical. The required ownership decisions are opposite.

## 4. High — Cancellation can preserve an unfinished pick even without a restoring event

`reviews/TUN-166-tempo-ownership.md:890–895,908–910,922`  
`js/boot.js:68–76`, `js/save-share.js:87`, `js/persistence.js:30–32`

1. Start at 96 with a delayed song at 96.
2. Drag to 120.
3. The song arrives. C+ records `lentTempo=96`, **`ownBefore=120`**.
4. Press Escape in Firefox.
5. Toggle read-aloud.

Firefox need not emit any restoring `input`. The slider already contains 96. C+ consequently saves **120**.

There is a second variant. After the song arrives, move to 130 and then cancel. The restoring `input` at 96 now matches `lentTempo`, so C+ restores **120** from `ownBefore`.

In both cases, `ownBefore` contains an unfinished adjustment. The name overstates what the value represents.

Firefox [dispatches the restoring input only when the value changes](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3403-L3425).

**Main:** Saves 96 in this example. C+ is worse.

**Likelihood:** Low. Matching tempos are more plausible than a random coincidence might suggest because songs frequently retain the default tempo.

**Required change:** Preserve the preference from before the adjustment independently of subsequent playback assignments. Handle cancellation that produces no restoring event.

**Cannot be settled using C+'s two handlers and two remembered numbers.**

## 5. Medium — The stale exception loses genuine choices beyond the proposal's last row

`reviews/TUN-166-tempo-ownership.md:892–895,911–915`  
`js/cloud.js:247–249`, `index.html:725`

Start with Taps at 40. Let a cloud garden establish 96. Later, focus the slider and press Home.

C+ still remembers 40. It ignores the adjustment and saves 96, even though the player can hear and see 40.

This is particularly unfortunate because **40 is the slider's minimum**. Choosing it requires no precision. Home or a tap at the left endpoint is sufficient.

“ignored once; a second move works” is misleading. The slider already displays 40. Pressing Home again or tapping the same endpoint need not produce another `input`. The player must move away and come back.

Another variant needs no cloud load.

1. Play Taps.
2. Touch-drag to 120 on Chromium.
3. The operating system interrupts the touch without restoring the slider.
4. In a new gesture, deliberately return to 40.

C+ still remembers 40. It rejects the second gesture. Chromium can also suppress its `change` because it retained the first gesture's starting value. See its [touch handling](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/core/html/forms/slider_thumb_element.cc#L331-L376) and [change comparison](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/core/html/forms/text_control_element.cc#L372-L415).

**Main:** The next settings save recognizes the deliberate 40 in both examples.

**Likelihood:** Low for the cloud timing, plausible for an interrupted phone gesture. The intended groove version would expose an ordinary, untimed sequence to the same defect.

**Required change:** **End the standing exception at a groove, Jam-on or an accepted cloud tempo.** A completed replacement must leave the player free to choose every valid number. Preserve protection against an outstanding drag separately.

If restricted to Claude's two alternatives, I would end the exception there. I would not accept either alternative as a complete resolution of finding 2.

## 6. Medium — A stationary release is defensible in one case, but cannot establish the general rule

`reviews/TUN-166-tempo-ownership.md:840–841,921`  
`js/cloud.js:249–261`, `js/level-engine.js:107–110`, `js/playback.js:543–552`, `index.html:57,725–734`

**Claude has a reasonable argument for the exact 120 case.** If the hand deliberately selected 120, the slider's geometry stayed fixed and the player finished the gesture there, treating the release as confirmation of 120 is defensible. I would accept that precedence if the owner chooses it.

I withdraw the claim that this outcome alone is a High.

There are two qualifications.

First, it differs across browsers. Firefox can resample the pointer position on release. Other engines can retain the intervening assignment. The same physical action need not produce the same preference.

Second, the control can move underneath a stationary hand.

1. Drag to 120 while a signed-in garden resumes.
2. The cloud garden restores a level with different controls. For example, the groove picker disappears.
3. The centered, wrapping settings row reflows.
4. Release without moving the mouse.

Firefox computes the release value using the [current slider geometry](https://github.com/mozilla-firefox/firefox/blob/main/layout/forms/nsRangeFrame.cpp#L259-L338), through its [release handler](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3359-L3373). The resulting BPM may be neither 120 nor the cloud's 96. The player never selected that number.

The reflow outcome needs browser verification. The code permits it.

**Main:** Shares the native release exposure.

**Required change:** State the precedence explicitly. I recommend that a replacement preference wins until a genuine subsequent adjustment. If the owner prefers release confirmation, preserve the last actual adjustment and test layout changes.

C+ cannot distinguish release resampling from fresh movement.

## 7. Medium — The persistence gap is broader than “stored at the next save”

`reviews/TUN-166-tempo-ownership.md:908–910,922,926–929`  
`js/persistence.js:19–32,40–47`, `js/cloud.js:176–195,205`, `tests/own-tempo.test.mjs:130–142`

There are two separate defects.

**Completed choice lost.** Start at 96, drag to 120, receive a song at 150, release without further movement, close the page. WebKit can suppress `change` because the [script setter](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/HTMLInputElement.cpp#L1153-L1167) updates the value used by its [change comparison](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/HTMLTextFormControlElement.cpp#L264-L273). Reload returns 96.

**Unfinished choice persisted.** Drag Taps to 120, change another setting while holding the drag, wait beyond the 900 ms cloud debounce, then cancel. Even when C+ correctly restores 108 in memory, local storage and the server can already contain 120.

A package save does not repair either case. `commitProgress()` serializes the existing settings. A later package save can upload the incorrect number again. Closing the page or replacing the garden can remove the opportunity for repair altogether.

**Main:** Already has both classes of exposure. C+ improves the ordinary late-song case in memory. Finding 4 establishes a case where it makes cancellation worse.

**Likelihood:** Low for concurrent settings changes. More plausible for a slow song load followed by immediate departure.

**Required change:** Preserve completed manual choices through immediate reload. Keep unfinished adjustments out of unrelated saves, or obtain explicit acceptance of that existing exposure.

I would accept a narrowly documented concurrent-settings exception for this ticket. I would not accept a general claim that the next save repairs these faults.

## 8. Medium — The quest failure remains independent

`js/playback.js:513`, `js/quest-shell.js:403–406`, `js/doc-model.js:191–202`, `js/quest-run.js:43–49,467`

Drag quest B to 120, plant a seed while holding the slider, then release. The seed transaction has already serialized the new tempo. The release submits an identical song. The reducer returns `no-change`, `noteEdit()` marks an unsaved edit and switching to A can be refused.

**Main:** Same failure.

**Likelihood:** Low. It requires overlapping actions.

**Required change:** Keep TUN-181 separate. Prevent redundant transactions before invalidating playback credit, while preserving genuine write failures. TUN-166 must introduce no additional quest commits.

## Disposition of all eight D46 findings

Numbers below refer to the original D46 review at `reviews/TUN-166-tempo-ownership.md:663–796`.

| D46 finding | C+ disposition | Reason |
|---|---|---|
| 1. Cancelled famous tempo survives undo | **Partly settled** | Plain Escape works. Arrow plus Escape still corrupts the preference beyond undo. A replacement loan can also defeat protection. |
| 2. Cancellation beats a newer choice | **Partly settled** | The simple cloud test passes. The literal groove and Jam sketch fails. Cancellation of an initially unborrowed slider can also overwrite a cloud replacement. |
| 3. Unfinished adjustment reaches storage | **Not settled** | Immediate ownership still exposes provisional values. Memory is not always correct after cancellation. |
| 4. Missing asynchronous writers | **Settled** | C+ abandons D's selective waiting scheme. The proposed writer list covers the identified playback assignments. Their interaction with cancellation remains defective. |
| 5. Pointer lifetime cannot guarantee a hold | **Settled** | No load depends on reconstructing pointer lifetime. |
| 6. Delaying cloud restoration changes sync | **Settled** | The existing synchronous installation remains intact. |
| 7. Waiting loads lack termination rules | **Settled** | No waiting loads exist. |
| 8. False quest save failure | **Not settled** | Existing defect, reasonably assigned to TUN-181. |

The proposal is right about 4–8, except for its assertion under 3 that memory is necessarily correct. Its accounts of 1 and 2 are too favorable.

## What stays wrong against `origin/main`

The comparison at `reviews/TUN-166-tempo-ownership.md:903–915` is incomplete.

| Sequence | Main | C+ |
|---|---|---|
| Arrow, Escape, **undo**, unrelated save | 108 | **40** |
| Late song at starting 96, Escape, unrelated save | 96 | **120** |
| Same, further movement before Escape | 96 | **120** |
| Focus 108, song 107, ArrowRight, ArrowLeft | 107 | **108** |
| Taps, cloud 96, fresh Home adjustment | 40 | **96** |
| Interrupted touch at 120, new deliberate return to 40, unrelated save | 40 | **108** |
| Intentional return to borrowed 40 in the original drag | 40 on next save | 108 by policy |
| Ballad during Taps drag, Escape | 40 | **40 under the literal sketch**, contrary to the replay |
| Ballad after Taps, fresh choice of 40 | 40 | **40 under the literal sketch**, contrary to the last row |

The intended groove implementation would exchange the last two outcomes. Jam-on follows the same distinction.

Additionally:

- The two Firefox rows are accurate only for their truncated sequences. They omit the persistence regression after playback is corrected.
- The no-`change` row is accurate for a genuine completed drag. It is wrong as a general statement about cancellation.
- The concurrent-save row describes the simple rollback only.
- The interrupted-phone row assumes every phone retains the dragged value. Firefox can restore it, Chromium can retain it without committing, and [iOS WebKit can process cancellation alongside release](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/shadow/SliderThumbElement.cpp#L327-L375).
- The same-drag return is an acceptable policy difference. It should be described as such.

I exclude D40's deliberately approved song-load and navigation changes from the regression list.

## Merge decision

**Must fix before merge**

- A cancelled borrowed number becoming the persistent preference, including after an intervening keyboard adjustment or playback replacement.
- The inconsistency between the Ballad replay and the proposed call graph.
- A stale exception rejecting a genuine subsequent choice, including keyboard and accessibility adjustments.
- Cancellation adopting an unfinished adjustment through `ownBefore`.
- The undocumented widening of completed-choice persistence losses, unless explicitly accepted by the owner.

**I would accept for this ticket**

- Returning to the starting number within one uninterrupted drag chooses nothing.
- A genuinely hand-selected 120 surviving a stationary release under an explicitly chosen precedence rule.
- The existing narrow concurrent-settings persistence exposure, with owner acceptance and a follow-up.
- A documented interrupted-touch exception where the browser retains a genuinely hand-selected number.
- TUN-181 remaining separate.

The first four required fixes cannot collectively be established by C+'s numeric comparison. The design needs an independent distinction between an active adjustment, the committed preference and playback assignments. I would retain the earlier recommendation of application-controlled pointer adjustment with native keyboard and accessibility support if reliable cancellation is required. Leave cloud and song loading on their existing paths.

## Missing tests

1. **Persistent rollback regression.** Reveal Taps from 108, drag, ArrowRight, Escape, blur, undo, read-aloud. Check the slider, preference, stored settings, PUT body and reload separately. Repeat without undo and with Jukebox Taps.

2. **Finished choice matching the loan.** Focus at 108, install a song at 107, ArrowRight with `input` only, ArrowLeft with `input` and `change`. Require 107 immediately stored and uploaded. Repeat with End and Home.

3. **Replacement call graph.** Exercise the actual groove `onchange`, Jam button, `runReveal()` and cloud installation independently. Test cancellation during each and a fresh adjustment to the previous borrowed number afterward. Do not substitute direct calls to `keepOwnTempo()`.

4. **Cancellation without a restoring event.** Start at 96, drag to 120, install a song at 96, Escape without `input`. Repeat with an intermediate move to 130 and a restoring `input` at 96. Both must retain 96.

5. **Late writers.** Exercise matching and different-tempo `#song=` loads, cloud My Melodies rows after closing the list, delayed famous rewards, snapshots and quest repaints. Include genuine continued movement, stationary release and cancellation.

6. **Interrupted touch followed by another gesture.** Cover motionless taps, deliberate return to the original loan, second fingers and keyboard or accessibility adjustments without preceding pointer events.

7. **Durability.** Assert storage, actual PUT bodies and immediate reload **before** `keeps()` at `tests/own-tempo.test.mjs:62–65`. Its read-aloud toggle can conceal a missing save. Include a package save and cloud debounce before the corrective settings action.

8. **Replacement precedence.** Retain `tests/cloud-sync.test.mjs:786–795`. Add an initially unborrowed drag, a newer groove, Jam-on, a fresh adjustment after replacement and stationary release with a layout change.

9. **Quest behavior.** Preserve draft identity, edit counts, playback credit and the offered artifact's tempo. Include the existing duplicate-edit failure in TUN-181's coverage.

10. **Native verification.** Record actual event orders in Firefox, Chromium, desktop Safari and iOS Safari. Include physical touch interruption, keyboard, accessibility, and pen where available. The harness establishes the game's response to supplied events. It cannot establish that the browser supplies those events.

**The weaker late-song assertion is not acceptable as an equivalent replacement.** `tests/own-tempo.test.mjs:130–142` currently requires one save on completion without `change`. Changing it to require only correct memory and eventual persistence removes an observable guarantee. The owner can explicitly accept that narrower contract, including WebKit's different-tempo case, but the immediate-reload loss must remain visible in the test record and design documentation. D3 is still open.

Not sound

</details>

### My answers (design review of C+)
**I withdraw C+.** I replayed GPT's sequences in throwaway copies with the test harness, not in a real browser. All reproduce. The
number stored by the next settings save:

| Sequence | `main` | C | C+ as written | C+ as trialled |
|---|---|---|---|---|
| This ticket's bug: Taps, then another setting | **40** | 108 | 108 | 108 |
| 1. Song at 107, arrow right, arrow left to 107 | 107 | 107 | **108** | **108** |
| 1. From 180: Taps, End, Home to 40 | 40 | 40 | **180** | **180** |
| 2. Taps, drag, Ballad (78), Escape | **40** | **40** | **40** | 78 |
| 2. Taps, Ballad, then 40 chosen on purpose | 40 | 40 | 40 | **78** |
| 3. Reveal, drag, arrow key, Escape, undo | 108 | **40** | **40** | **40** |
| 3. Taps, drag, song at 150, Escape | **40** | **40** | **40** | **40** |
| 4. From 96: drag to 120, song at 96, Escape with no event | 96 | **120** | **120** | **120** |
| 4. The same, moved to 130 before Escape | 96 | 96 | **120** | **120** |
| 5. Taps, cloud garden at 96, Home to 40 | 40 | 40 | **96** | **96** |
| 5. Taps, touch cut off at 120, dragged back to 40 | 40 | 40 | **108** | **108** |

1. **High, a finished keyboard choice ignored: agreed.** New with C+. It decides against it: a player's finished choice is lost.
2. **High, the Ballad replay contradicts the sketch: agreed, my mistake.** The trial also changed `applyGrooveTempo()`; the
   sketch I wrote for GPT and the owner left that out. As written, C+ does not fix the Ballad case.
3. **High, a cancelled borrowed tempo survives undo: agreed.** I had reported the arrow-key case as "the same" as `main`; with an undo
   after it, it is worse.
4. **High, a cancel with no event keeps an unfinished pick: agreed.** C has the first form too, not the second.
5. **Medium, the exception outlives its reason: agreed.** 40 is the slider's end, so landing on it is easy.
6. **Medium, the release that re-reads the slider: agreed,** and GPT now accepts the plain 120 case. The moving-layout case is
   plausible and not checked.
7. **Medium, a choice not stored: agreed.** "The next save corrects it" is too strong: a level's save does not, and closing the page
   prevents it. That holds for C too.
8. **Medium, the quest failure: agreed,** TUN-181.

GPT's marks for its eight findings on C and D, under C+: 1 and 2 partly settled; 3 and 8 not settled; 4 to 7 settled.

**What this shows.** GPT proves that no rule that sees only `input`, `change` and the numbers can tell a cancelled drag from a
choice. Four designs have now failed on that one point. I would stop looking for a cheap rule. Either the game runs the drag itself (E), or a
cancelled drag is accepted as a known fault.

**My pick: C, with its cancelled-drag faults accepted by name, and E filed as its own ticket.** In every row where C is wrong, a
drag was cancelled. It never ignores a choice the player finished. It fixes the bug the owner met on the live game, which needs
only a Jukebox tune and one other setting. What the owner would be accepting:
- Firefox, a drag cancelled while a tune has the slider: the tune's tempo is saved. `main` does this too, but there an undo repairs it and in C it does not.
- A drag cancelled after a song landed on the drag's starting number: the cancelled number is saved. `main` does not do this.
- Another setting changed mid-drag stores the unfinished number, as on `main`.
- A choice finished just as a song lands may not be stored if the page is closed before the next settings change. `main` loses it outright.

**GPT disagrees.** On C it said "I would not accept saving a cancelled famous tempo over a player's choice", and it lists that as a must-fix
before merge for C+. It also called C "the smaller compromise" if E is too big. That disagreement is the owner's to settle. If C is
chosen, round 3's prompt must carry these faults as accepted, or it will only find them again.

## The build of (c) (D47)
On `main` at `0411016` (TUN-174 merged in). `keepOwnTempo()` is one assignment, `tempoEl.oninput` takes every move, `tempoEl.onchange`
saves. **Deleted:** `tempoDrag`, `tempoUnsaved`, the slider's added `pointerdown` and `keydown` listeners, the window's `pointerup`
listener and its timer. That removes the code all six findings of PR review round 2 were in; where a finding's outcome survives, it is one of the four
accepted faults or is named below. Unchanged: `ownTempo`, D40's loads and entries, the boot correction.

**One relative of fault 1, not named in the owner's four.** In Firefox, if a groove is picked, Jam is turned on or a cloud garden's tempo lands *while*
the slider is held, and that drag is then cancelled, the slider goes back to the number the drag began at and that number becomes the player's. The live game ends with the
same number (replayed in the harness for the groove, on `main` and here: 108 and 40, both the same). Reported to the coordinator, not
claimed as accepted. A touch the phone cuts off may also leave the slider at the number it had reached; it shows, plays and is kept, as on `main`.

**Tests.** The two drag-tracking tests in `tests/own-tempo.test.mjs` are replaced by: every move counts and its change saves it once, checked in
storage *before* any other save; a number chosen on purpose is never ignored, though a tune had put the same one there (GPT's
sequences that sank C+); a cancelled drag at the player's own number; and three tests that record the four faults as they are, for
TUN-182 to turn round. The cancelled-drag test in `tests/cloud-sync.test.mjs` kept the garden's 96, which (c) does not do. **It is weaker now, on purpose:** it
checks that a finished move after the garden landed is what is stored and uploaded. GPT asked for the old assertion to stay.

**Checked.** Full suite with `main` at `0411016`: 1,879 tests, 1,873 pass, 0 fail, 6 skipped. Seven deliberate breaks of the new lines, in a
throwaway copy: six caught; the seventh (a move of the slider no longer retimes what is playing) was caught by nothing, on `main` either, so the
first test now checks it. Browser, on these files: 110 set, *Taps* at 40, read-aloud off, reload: 110. A real drag off *Taps*' 40 to 155, reload: 155.
Not checked: Firefox, Safari, a phone, a screen reader, sound, sign-in on a preview.

## PR review round 3 of 4 (`gpt-6.3-astra`, `ask.sh` fresh, read-only, on `1582931`) — changes requested (one High)
<details><summary>GPT's review, verbatim</summary>

# PR #269 — TUN-166, review round 3

**Changes requested.** One High and two Medium findings outside the four accepted faults. One Low documentation finding.

Reviewed `15829313dbcb946fe699c1af216a2ac133eab2b2` against `origin/main` at `0411016`, including the TUN-166 delta since `f870def`. I excluded the merged TUN-173 and TUN-174 work.

The original Jukebox bug is fixed. The implementation follows design C as selected by D47. The remaining disagreement concerns the consequences of that design.

## 1. Findings requiring changes

### 1. High — Cancelling an earlier drag can overwrite a newer preference, including the cloud garden's

`js/playback.js:400–415,423–426,499` · `js/cloud.js:247–249` · `js/persistence.js:30–32`

This is the explicitly unaccepted relative of fault 1.

1. Start a signed-in session with local tempo 108 and a delayed cloud garden containing 96.
2. Drag the slider to 120 and hold it.
3. The cloud garden arrives. Both the slider and `ownTempo` become 96.
4. Cancel the original drag with Escape in Firefox.
5. Toggle read-aloud and allow the cloud save to finish.

The slider and `ownTempo` return to **108**. The settings save can overwrite the cloud's 96 with 108.

No borrowed song is necessary. Starting from Taps makes the consequence worse because the replacement can be **40**. Picking Ballad at 78 or turning Jam on during the drag exposes the same ownership error.

Firefox [records the drag's starting value](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3343-L3357) and [restores it on cancellation through the ordinary input path](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3374-L3425).

**Main:** Same underlying failure. A subsequent playback assignment can repair what main's next settings save reads. The independent preference here can preserve the mistaken choice across that assignment.

**Required change:** A cancelled earlier gesture must not supersede an intervening cloud tempo, groove selection or Jam-on choice. A genuine subsequent adjustment must still work.

The existing D47 handlers cannot reliably distinguish those cases. That remains an objection to the selected design, even though the implementation follows it.

### 2. Medium — A deliberate choice can fail to persist without any song arriving

`js/playback.js:426,499` · `tests/own-tempo.test.mjs:112–118`

1. Save 108.
2. Play Taps at 40.
3. In one continuous drag, move to 120 and deliberately return to 40.
4. Release and reload without changing another setting.

D47 recognizes 40 as the player's choice. Entering a level immediately uses 40. Reloading can instead restore **108**.

The test at line 115 supplies a `change` through `p.tempo(TAPS)`. Its assertion that the choice was saved by its own change therefore assumes the event whose absence causes the failure.

[Chromium compares against the value before the first user edit](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/core/html/forms/text_control_element.cc#L372-L415). [Firefox compares against its recorded starting value](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L2614-L2643). Both can suppress `change` here.

There is also a keyboard variant. Focus the slider at 108, let a cloud garden set it to 107, then press ArrowRight once. Firefox can retain the focused baseline of 108 through the [programmatic assignment](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L1744-L1764). The genuine adjustment restores ownership of 108 in memory without necessarily saving it.

Neither sequence is accepted fault 4. Neither requires a song to land during the adjustment.

**Main:** Same immediate-reload exposure. Round 2 deliberately treated a return to the starting value as choosing nothing. D47 expressly changes that rule, and the new test claims persistence.

**Required change:** Preserve a completed deliberate choice across reload even when the browser suppresses `change`, without treating cancellation as confirmation. Correct the test's claim about the event sequence.

### 3. Medium — An interrupted touch can establish a preference without any intervening settings save

`js/playback.js:423–426,499` · `js/doc-model.js:212` · `js/persistence.js:30–32`

1. Set 108 and plant a seed.
2. Start dragging the slider to 120 on a phone.
3. Have the operating system interrupt the gesture.
4. Undo the seed edit, restoring the slider to 108.
5. Toggle read-aloud and reload.

Where the interruption leaves the last input intact, this branch saves **120**, despite the slider having returned to 108.

[Chromium's touch handler](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/core/html/forms/slider_thumb_element.cc#L331-L376) has no corresponding rollback for `touchcancel`. [iOS WebKit handles cancellation alongside release](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/shadow/SliderThumbElement.cpp#L327-L375) and can dispatch `change`, allowing storage immediately on interruption.

This is outside all four accepted faults. There is no borrowed tune, matching incoming song, mid-drag settings change or completed choice coinciding with a song load.

**Main:** The interrupted value can be retained there too. In the seed-undo sequence, however, main's subsequent settings save reads the restored 108. This branch retains 120 independently. That is a regression beyond the simple comparison recorded at `reviews/TUN-166-tempo-ownership.md:1325`.

**Required change:** Prevent an interrupted adjustment from surviving as a preference when it was never completed. Handle both cancellation without another event and cancellation followed by native `change`.

### 4. Low — Several current comments and test descriptions overstate the guarantees

- `js/playback.js:423–425,499` describes browser cancellation as indistinguishable and `change` as a deliberate set. The two value handlers cannot reliably establish intent, but cancellation events do exist and cancellation can produce `change`.
- `tests/own-tempo.test.mjs:2,5–6` says “Jam pressed” and that saving always uses the read-aloud toggle. Jam **on** is the writer, and multiple tests now inspect the slider's own save or call `saveUserSettings()` directly.
- `tests/own-tempo.test.mjs:146` says “until the next save.” Only a **settings** save can reconcile the preference. A package save preserves the existing settings.
- `tests/README.md:144–146` makes an unconditional claim about a borrowed tempo never overwriting the cloud garden. Finding 1 contradicts it.

**Required change:** Qualify the guarantees and describe the actual handlers and test boundaries.

## 2. Accepted faults — separate from required changes

I am excluding these four faults from the reasons for requesting changes.

| Fault | Assessment |
|---|---|
| **Accepted fault 1** | Correctly demonstrated at `tests/own-tempo.test.mjs:136–140`. The cancellation adopts 40 in memory. A later settings save persists it. The statement about main's undo repairing it applies to an undoable reveal. A Jukebox load clears the journal. |
| **Accepted fault 2** | Correctly represented at lines 141–145. With no restoring input, the unfinished 120 survives independently of the slider's 96. Persistence follows the next settings save. |
| **Accepted fault 3** | Correctly represented at lines 146–149. The unfinished value can also reach the cloud and survive subsequent package saves. The test only establishes the local-storage case. |
| **Accepted fault 4** | Correctly represented for the matching-start case at lines 141–145. The wording in `DESIGN.md:195` appropriately allows a broader incoming-song case. WebKit can suppress `change` after a different-tempo assignment too. |

The combined test for faults 2 and 4 is legitimate as a test of the same observable application state. It does not establish that every browser produces the same event sequence on release and cancellation.

The general statement in `DESIGN.md:195` that the browser cannot tell the game a drag was cancelled is too broad. The reliable limitation is that `input` and `change` alone cannot establish the distinction.

## 3. Round 2 disposition

| # | Previous finding | Round 3 |
|---|---|---|
| 1 | Unrelated keypress defeats cancellation | **Gone as a tracking defect.** The borrowed-tempo cancellation outcome is accepted fault 1. |
| 2 | Cancellation without restoring `input` | **Partly accepted, partly still there.** Matching incoming song is accepted fault 2. Interrupted touch remains finding 3 above. |
| 3 | Non-primary finger bypasses tracking | **Gone as a tracking defect.** Every native input now follows the same rule. A deliberate return can still lose persistence, finding 2 above. |
| 4 | Previous release timer saves a later gesture | **Gone.** No fallback timer remains. |
| 5 | Release without `change` leaves stale drag ownership | **Gone.** No gesture record can reject a later accessibility adjustment. |
| 6 | Unrelated settings save preserves a subsequently cancelled choice | **Accepted fault 3.** The old reconciliation mechanism is gone. |

The two additional round 2 test requests concerning quest artifact identity and pending rescue/opening playback have been addressed satisfactorily. The artifact test now identifies the actual saved quest melody beside a decoy. The playback test checks a pending rescue, populated destinations and booked note times.

## 4. D47 conformity and the replaced cloud test

**The implementation matches D47.** I found no surviving `tempoDrag`, `tempoUnsaved`, ownership-related pointer listeners, key listener or release timer in active code or tests.

The remaining `tempoTip.drag`, pointer, touch and keyboard listeners at `js/playback.js:435–492` belong to the pre-existing tempo-number display. They do not participate in preference ownership. Earlier designs quoted in the historical review record are appropriate to retain.

The D40 song-loading distinction, level and empty-Studio resets, lesson-step exception, boot correction and separation of scripted versus player-selected groove tempo look sound.

The replacement at `tests/cloud-sync.test.mjs:786–795` is **accurate but materially weaker**:

- It verifies that the arriving 96 supersedes the unfinished 120.
- It verifies that a subsequent `input` **with `change`** at 40 stores and uploads 40.
- It does not verify cancellation, a subsequent input without change, or preservation of the garden after an unrelated settings save.

Its comment acknowledges the cancellation problem. The replacement is therefore honest about its coverage. It does not resolve finding 1, and the previous regression assertion was valuable.

The existing redundant quest transaction problem remains independently reproducible by static tracing through `js/quest-shell.js:406`, `js/doc-model.js:191–202` and `js/quest-run.js:49,467`. I continue to accept its separate treatment under TUN-181. I found no additional quest commit introduced here.

## 5. Missing tests

These are application-level cases the existing harness can exercise. Native event generation remains a separate verification matter.

1. **Cloud replacement followed by rollback.** Start at ordinary 108 and separately at borrowed 40. Input 120, apply cloud 96, supply the restoring input without `change`, then toggle read-aloud. Check ownership, stored progress, uploaded body and a fresh device. Preserve the genuine subsequent-choice control.
2. **Groove and Jam replacement.** Repeat the intervening replacement with Ballad and Jam-on. Check both cancellation and a genuine subsequent adjustment.
3. **Return without `change`.** Taps, input 120, input 40, no `change`. Check immediate ownership, storage before another save, level entry and reload separately. The current line 115 forces the successful path.
4. **Focused keyboard adjustment after cloud replacement.** Begin at 108, apply 107, input 108 without `change`. Check storage and reload separately from a later settings save.
5. **Interrupted touch consequences.** Exercise the application state after the last input, both with and without a subsequent `change`. Undo an ordinary seed edit and check ownership, storage and reload. Include a quest draft to distinguish preference persistence from song edits.
6. **Different-tempo late song without `change`.** Start at 96, input 120, receive 150, omit `change`. Assert playback and serialized song at 150, ownership at 120, storage still at 96 and the subsequent settings save at 120. The existing different-tempo case at lines 228–231 always calls release.
7. **Accepted fault 3 through cloud sync.** Save another setting mid-drag, flush the debounce, restore the starting input, perform a package save, then perform a settings save. Check which number each upload carries.
8. **Jam-on persistence in isolation.** At lines 279–287 the Jam branch replaces the selected tempo with 133 before the next settings save. Also test Jam-on followed directly by read-aloud, upload and reload.

For cases where the application requires a reliable cancellation or completion signal, the harness can test the resulting application logic once that distinction exists. Supplying invented native events cannot establish browser behavior.

### Unverified

- Firefox Escape, touch cancellation, focused keyboard adjustments and release-coordinate resampling.
- A stationary Firefox release when the cloud load changes the centered settings row's geometry. [Firefox calculates the release value using the current range geometry](https://github.com/mozilla-firefox/firefox/blob/main/layout/forms/nsRangeFrame.cpp#L259-L338), so a value the player never selected remains possible.
- Chromium and Safari touch interruption, multiple pointers, pen input and assistive adjustments.
- Real sign-in and cloud synchronization, phone interaction and sound by ear.

This was a read-only review. I inspected both diffs and browser implementation sources. I changed no files, ran no tests and executed no PR code. The reported suite and browser results are the author's evidence, not independent reproductions.

Changes requested on 15829313dbcb946fe699c1af216a2ac133eab2b2

</details>

### My answers (PR review round 3)
**Stopped here, nothing fixed:** the High is not one of the owner's four accepted faults, so it goes back to the owner first. GPT confirms the
ticket's bug is fixed and that the build is what D47 describes. I replayed its findings 1 to 3 in the test harness, on `main` and on this
branch, supplying the events GPT describes; no real Firefox, Safari or phone. The number stored by the next settings save:

| Finding | Sequence | `main` | This branch |
|---|---|---|---|
| 1 | 108, drag, cloud garden at 96 lands, cancel | 108 | 108 |
| 1 | *Taps*, drag, cloud garden at 96 lands, cancel | 40 | 40 |
| 1 | *Taps*, drag, *Ballad*, cancel, then a song at 150 loads | 150 | **40** |
| 2 | *Taps*, one drag to 120 and back to 40, no `change`: reload at once | 108 | 108 |
| 3 | 108, a seed, a touch cut off at 120, undo | 108 | **120** |

1. **High, a cancelled earlier drag replaces a newer cloud, groove or Jam tempo: agreed.** It is the case I named as outside the four. **I
   understated it** when I wrote that the live game ends on the same number: it does at that moment, but there a later song or undo moves the
   number the next save reads, and here the mistaken choice stays.
2. **Medium, a deliberate return to the drag's first number is not stored at once: agreed,** as on `main`. The next settings save stores
   it. My test supplies a `change` the browser may not send, so its claim is too strong.
3. **Medium, an interrupted touch outlives an undo: agreed.** New here: `main` stores 108.
4. **Low, comments and descriptions too strong: agreed,** all four.

**Missing tests:** all eight agreed; not added yet.

**No small fix covers 1 to 3.** GPT says so for the High, and four designs before it failed on the same point. TUN-182 is the cure for all three.

### After D49
**No game behaviour changed.** Findings 1 to 3 are accepted faults 5, 6 and 7. Finding 4 is fixed: the two comments in `js/playback.js`, the header and
titles in `tests/own-tempo.test.mjs`, `tests/README.md`, and `DESIGN.md`, which now lists all seven faults and blames `input` and `change`, not the browser.

**GPT's eight missing tests, all added.** 1 (cloud, from 108 and from 40, with a fresh move as the control), 4, 7 and the uploading half of 8 are in
`tests/cloud-sync.test.mjs`; 2, 3, 5 (with a quest's draft), 6 and the rest of 8 in `tests/own-tempo.test.mjs`. The test of a return to 40 no longer
claims a `change` within one drag. Each gives the game the events GPT traced; none proves that a browser sends them.

**One thing outside the seven, as worded:** the keyboard form of round 3's finding 2. The slider is focused at 108, a cloud garden sets it to 107, one arrow key brings it back to
108, and the browser may send no `change`: 108 is the player's, but stored only by the next settings save. Fault 6 says *a drag*.
Same outcome, same cause; reported to the coordinator, not claimed as accepted. Missing test 4 records it.

**Checked.** Full suite: 1887 tests, 1881 pass, 0 fail, 6 skipped. Browser: not repeated, as only comments changed in `js/`.

## PR review round 4 of 4 (`gpt-6.3-astra`, `ask.sh` fresh, read-only, on `e8dc65e`) — changes requested (no High; three Medium)
<details><summary>GPT's review, verbatim</summary>

# PR #269 — TUN-166, review round 4 of 4

**Changes requested.** Three Medium findings outside the seven accepted faults, one of which still needs real-browser confirmation. Two Low findings concern documentation and test coverage.

Reviewed `e8dc65e270835b5439075e0a6bfe7d979ac7582b` against `origin/main` at `0411016`, including the delta since `1582931`.

The original Jukebox bug is fixed. The implementation matches D40 and D47. I confirm that the only game-script changes since round 3 are comments.

## 1. Findings requiring changes

### 1. Medium — A completed keyboard adjustment can still be lost

`js/playback.js:427,488,500` · `js/cloud.js:249` · `tests/cloud-sync.test.mjs:817–821`

1. Resume a signed-in garden with local tempo 108 and a delayed cloud tempo of 107.
2. Focus the slider while it still displays 108.
3. Let the cloud garden arrive.
4. Press ArrowRight once, returning the slider to 108.
5. Reload without changing another setting.

The player deliberately chose 108. The game recognizes 108 in memory, but the saved preference remains **107**.

Firefox can preserve the focused comparison value through a [programmatic assignment](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L1744-L1764). Its [keyboard handler](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3733-L3795) applies the adjustment and then checks whether to dispatch `change`. The [comparison against the focused value](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L2614-L2644) can suppress that event.

This is outside accepted fault 6. There was no drag, cancellation or ambiguous completion. The player completed a single keyboard action.

**Main** has the same immediate-reload exposure.

**Required change** — Persist an actual completed keyboard adjustment even when native `change` is suppressed. Preserve ordinary keyboard operation, avoid duplicate settings writes and avoid manufacturing quest edits for keys that did not change the value.

I retain the Medium severity from round 3. The new test records the failure but does not resolve it.

### 2. Medium — Cancelling a drag can change a newly arrived song's tempo

`js/boot.js:68–77` · `js/save-share.js:19,87,187–192` · `js/playback.js:427`

1. Start at the player's own 96.
2. Open a delayed `#song=` link carrying a song at 150.
3. While waiting, drag the slider to 120.
4. Let the song arrive. It now occupies the Studio at 150.
5. Press Escape in Firefox.
6. Play, save or share the song.

Firefox can restore the drag's original **96**. The incoming song now plays and is serialized at **96**, despite the player cancelling the adjustment that preceded its arrival.

Firefox records the [starting value at drag initiation](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3343-L3357) and [restores that value on cancellation](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3374-L3425).

This is the converse of accepted fault 1. The drag began at the player's own tempo, and the incoming tune loses its tempo. Fault 2 requires the incoming song to land on the starting number. Fault 4 concerns a completed choice.

**Main** has the same playback and song-serialization failure.

**Required change** — Cancelling an adjustment that predates a different-tempo song load must preserve the incoming song's tempo and the previous personal preference. A genuine adjustment after arrival must still be allowed to change the song.

The new different-tempo test stops before the restoring `input` that exposes this case.

### 3. Medium — A stationary release can select a tempo the player never chose

`index.html:53,59,700–733` · `js/cloud.js:249–261` · `js/level-engine.js:107–110` · `js/playback.js:427,500`

This remains a source-supported browser risk requiring confirmation.

1. Resume a signed-in session on an early Garden Basics level without Groove visible.
2. Drag the slider to 120 and hold the mouse still.
3. Let the cloud garden restore a later level with Groove visible and tempo 96.
4. Allow the centered settings row to reflow.
5. Release without moving the mouse.

Firefox's [release handler](https://github.com/mozilla-firefox/firefox/blob/main/dom/html/HTMLInputElement.cpp#L3359-L3373) calculates the final value from the pointer position using the slider's [current geometry](https://github.com/mozilla-firefox/firefox/blob/main/layout/forms/nsRangeFrame.cpp#L259-L338).

Adding Groove can move the slider left underneath the pointer. The resulting value can be higher than 120, potentially reaching 180. The ordinary `input` and `change` handlers can then adopt, save and upload that value.

This is outside accepted fault 5 because the player released normally. It is also distinct from the previously discussed stationary release at an unchanged 120, which I consider a defensible interpretation of the player's choice.

**Main** shares the native release exposure.

**Required change** — Verify this scenario in Firefox with a genuine change in slider geometry. Prevent a layout displacement alone from establishing a new preference. The harness can exercise the resulting application logic, but cannot establish the browser's coordinate behavior.

I have not reproduced this in a running browser.

## 2. Round 3 finding 4 — documentation disposition

**Low — Substantially answered, with some remaining overstatements.**

| Round 3 objection | Round 4 assessment |
|---|---|
| Cancellation and `change` comments | **Answered.** `js/playback.js:423–427,500` correctly limits the distinction to the two value events and acknowledges interrupted touches and missing changes. |
| Jam pressed versus Jam on, and how saves are exercised | **Answered.** `tests/own-tempo.test.mjs:2–6` now describes those boundaries accurately. |
| “Until the next save” | **Answered.** Line 146 specifies a settings save. Lines 147–149 also demonstrate why a package save is insufficient. |
| Unconditional cloud protection | **Partly answered.** `tests/README.md:144–146` adds the cancellation exception, but its placement leaves the preceding TUN-164 guarantee unnecessarily ambiguous. |

Remaining corrections:

- `js/playback.js:3–5` and `tests/own-tempo.test.mjs:3–4` still say no later settings save can store the borrowed tempo as the player's. Restrict that guarantee to the programmatic assignment itself. Accepted faults 1 and 5 demonstrate the exception.
- `js/cloud.js:247–248` similarly promises that the next settings save never keeps the previous device's tempo, despite accepted fault 5.
- `DESIGN.md:195` correctly lists the seven accepted faults. Fault 6 should specify that storage waits **when the browser omits `change`**. The known keyboard exception should be documented separately if it remains.
- `tests/own-tempo.test.mjs:299–308` names Jam off but never invokes it. A separate test at line 315 does.
- `tests/cloud-sync.test.mjs:827` says Jam is turned on while Taps plays, although `plainStart()` disables playback at lines 773 and 799. The test establishes a loaded Taps arrangement, not an active transport.
- The umbrella comment at `tests/cloud-sync.test.mjs:797` should make clear that the keyboard case below is outside the accepted list.

The revised two-drag description at `tests/own-tempo.test.mjs:115` is accurate.

## 3. Audit of the eight requested tests

All eight scenarios are represented. **I consider five satisfactory for their requested application-level purpose and three incomplete.**

| # | Requested case | Assessment |
|---|---|---|
| 1 | Cloud replacement followed by rollback | **Satisfactory.** `cloud-sync:798–816` covers both starting values, ownership, local storage, validated uploads, fresh-device loading and a genuine subsequent adjustment. |
| 2 | Groove and Jam replacement | **Satisfactory.** `own-tempo:156–166` covers both replacements, ordinary and borrowed starting values, cancellation and subsequent genuine adjustment. |
| 3 | Return without `change` | **Incomplete.** `own-tempo:167–172` checks ownership, original storage, immediate reload and later saving. The level-entry assertion starts with the slider already at 40, so a broken level reset could pass. |
| 4 | Focused keyboard adjustment | **Incomplete.** `cloud-sync:817–821` checks the supplied input, storage, absence of upload and eventual settings save. It never boots from the pre-save profile. The assertion message claims a reload result that the test does not observe. |
| 5 | Interrupted touch and quest draft | **Incomplete.** `own-tempo:173–185` thoroughly checks the ordinary seed case. The quest branch checks the final draft but omits the intermediate draft state that distinguishes the two event sequences. |
| 6 | Different-tempo late song without `change` | **Satisfactory.** `own-tempo:151–155` checks playback, `currentSong()`, ownership, storage, immediate reload and reconciliation. |
| 7 | Accepted fault 3 through cloud sync | **Satisfactory.** `cloud-sync:822–826` checks all three uploads and confirms that the intervening package save really uploads. |
| 8 | Jam-on persistence in isolation | **Satisfactory for persistence.** `own-tempo:324–325` and `cloud-sync:827–831` cover local reload, upload and fresh-device loading. Neither exercises Jam joining running Taps playback. |

### Low — Tests that can pass with the described behavior broken

The following are concrete weaknesses in the assertions.

- **Test 1:** `garden()` never asserts that its borrowed fixture actually reached 40 before initiating the drag. The test supplies the expected restoration value independently. A broken Taps fixture could pass this particular test.
- **Test 2:** The Ballad branch loads the subsequent 150 BPM song without asserting that it landed. Removing that load would leave the assertions passing.
- **Test 3:** Move the playback slider independently to a different song tempo before entering the level. That would distinguish a genuine restoration from merely leaving the slider untouched.
- **Test 4:** Boot a fresh game from the stored 107 profile before invoking `x.setting()`. The supplied event sequence also contains no focus or key event, which matters if keyboard-specific handling is added.
- **Test 5:** Before undo, assert that the quest draft remains 96 without `change` and becomes 120 with `change`. Currently a spurious input-time quest commit could be hidden by the subsequent undo.
- **Test 8:** A defect limited to `playing === true` would escape both new persistence paths because both Jukebox helpers suppress `start()`.

These are weaknesses of the individual tests. Some corresponding defects would be caught elsewhere in the suite.

## 4. Remaining harness-level coverage

In addition to strengthening the tests above, I would add:

1. **Different-tempo song followed by restoring input.** Exercise finding 2 using the existing `songLandsMidDrag(t, 150)` helper. Check playback, personal preference, the serialized song and a subsequent settings save.
2. **Jam off with distinct tempos.** Turn Jam on, undo an earlier edit so playback and personal tempo differ, then turn Jam off. The current 133/133 case cannot detect an accidental adoption of the playback value on Jam-off.
3. **Jam joining active playback.** Use real `playSong()` as the existing test at `own-tempo:209–234` does. Assert that playback is active, turn Jam on, change read-aloud and reload.
4. **Cloud replacement followed only by `change`.** Apply 96 during an unfinished 120 adjustment, supply no further input, then supply `change`. Check that 96 remains the preference locally and in the uploaded body.
5. **Keyboard completion without native `change`.** Once fixed, assert immediate storage and upload, followed by reload, with controls for ordinary `input` plus `change`, an unrelated key and a key already at the range endpoint.

The geometry-dependent part of finding 3 requires a real browser. Inventing a different final `input` in the harness cannot prove that the pointer remained stationary.

## 5. Accepted faults — separate from required changes

I exclude all seven from my reasons for requesting changes.

| Accepted fault | Assessment |
|---|---|
| 1 | Correctly recorded. Undo on `main` repairs an undoable reveal. A Jukebox load itself clears the journal. |
| 2 | Correctly recorded. The unfinished preference survives until a settings save persists it. |
| 3 | Correctly recorded, including the cloud and subsequent package-save consequences. |
| 4 | Correctly recorded for matching and different-tempo arrivals without `change`. |
| 5 | **My previous High remains an open disagreement.** The new cloud test demonstrates that the incorrect replacement can reach another device. The owner has explicitly accepted it. |
| 6 | Correctly demonstrated for a drag returning to its starting value without `change`. The keyboard case remains separate. |
| 7 | Correctly demonstrated for the ordinary seed undo, with and without `change`. The quest coverage needs the intermediate assertion described above. |

I found no new redundant quest transaction introduced by this PR. The existing TUN-181 issue remains separate.

## Verification limits

This was a read-only review of both requested diffs, the relevant implementation, documentation, test harness and Firefox source. I changed no files and executed no PR code.

The reported 1,887-test suite result is the author's evidence. Firefox, Safari, phone interruption, screen-reader behavior, audio by ear and real cloud synchronization remain independently unverified.

The original defect is fixed. My reasons for withholding approval are the outstanding keyboard persistence failure, the incoming-song cancellation case and the unresolved stationary-release geometry risk. The seven accepted faults are excluded.

Changes requested on e8dc65e270835b5439075e0a6bfe7d979ac7582b

</details>

### My answers (PR review round 4)
**Stopped: this was the last round, and nothing has been fixed after it.** The owner decides. The fallback the coordinator named is that TUN-166
waits for TUN-182. GPT excludes the seven accepted faults from its reasons, and says again that the reported bug is fixed.

I replayed findings 1 and 2 in the test harness with the events GPT describes. `main` and this branch give the same numbers: in 1, 107
is stored until the next settings save, then 108; in 2, the song that arrived at 150 plays and shares at 96, and 96 is what settings store.

1. **Medium, a finished keyboard adjustment can be lost: agreed.** The case I had named as outside the seven. As on `main`.
2. **Medium, a cancelled drag changes a newly arrived song's tempo: agreed.** As on `main`.
3. **Medium, a still release after the row reflows: plausible, not confirmed.** GPT has not reproduced it, and neither have I. By GPT's account `main` shares it.
4. **Low, wording: agreed,** all of it.
5. **Low, tests that can pass with the behaviour broken: agreed,** and the five further cases are fair. Three of the eight tests I
   had called added are incomplete by GPT's audit (3, 4 and 5).

**Rounds:** 4 of 4 used, none skipped.
