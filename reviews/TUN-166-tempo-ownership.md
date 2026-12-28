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
