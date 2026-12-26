# TUN-158 — Don't let a cloud load leave the old garden's rewards or map choices live

Branch `orchestrator/cloud-load-reset/root` · PR #258 · Size M (label and section agree)

## Plan (Claude)

**The rule.** `applyProgress` (`js/cloud.js`) is the one place a pulled garden replaces the one on screen: boot's
resume and both sign-in forms end there, in one synchronous step. So it is where what the old garden still has coming
is dropped, and where an open map is redrawn. A load that fails, is refused, or finds an empty account never reaches
it: the device's garden stays, and so do its rewards.

**1. Rewards (`js/level-engine.js`, `js/packages.js`, `js/cloud.js`).**
- `rewardLater(fn, ms)` schedules a reward's callback and keeps its timer. `dropRewards()` clears those timers and
  the three rewards still waiting behind a card (`pendingReveal`, `pendingFamous`, `pendingEvolve`).
- `rewardLater` takes the place of `setTimeout` at: `closePow`'s surprise reveal (350 ms) and famous reveal (450 ms),
  `dismissCongrats`'s evolution (250 ms), `stageComplete`'s famous reveal for a level with no power card (700 ms),
  and the two timers of a Tower's reveal already under way (`structureReveal`: the 🏛️ that rises, and its close).
- `applyProgress` calls `dropRewards()` first, before anything of the loaded garden is drawn: its own render can
  raise the loaded garden's Congratulations card and evolution, which must live. `pendingEvolve` matters because
  `resetTransient` clears the other two but not it: a power card or Congratulations card still up when the load lands
  would evolve the loaded garden's companion when closed.
- **Cancelled, not checked.** A check would need an identity for "the garden that earned this". The stage is shared
  by the catalog. `onThisStep()` (TUN-156) is new at every drawing, so it would also stop a reward after an ordinary
  redraw, a wider change than this ticket. Clearing the timers at the load touches the load only. `closePow`'s
  `curStage()===at` test stays: it is what drops a reveal after ordinary navigation.

**2. The map (`js/cloud.js`, `js/home.js`).**
- `applyProgress` ends with `if(homeUp()) renderPkgs();`, beside the quest invitation it already redraws. The map is
  rebuilt inside `#pkglist`, so the old box and its Continue go with it. The sign-in form lives in `#authbox` and
  `applyProgress` doesn't touch it. The garden-name box is not redrawn either: the name stays this device's (TUN-93).
- `renderPkgs` also hides the hover tip: it hangs on `<body>`, says "3/9 levels — click to resume" of the old garden,
  and the map that would have hidden it is gone.
- The box closes; it does not reopen on the same territory. `openPkg` gets no lock check: `?dev`'s jump opens
  locked levels through it on purpose, and no stale button is left to need one.

**Not covered, on purpose.**
- A reveal that began *before* the load: its drawing, lights and later lines stop, as today, but notes already handed
  to the audio clock ring out. That is how the game leaves any level mid-tune, and there is no way to unbook a voice
  short of new audio plumbing. The ticket names scheduled callbacks. To be filed to Backlog.
- A power card or Congratulations card standing at boot's load stays up, and closing it now does nothing more. D6
  (TUN-139) discards the Congratulations card on a counted form sign-in only.
- A quest finale's hand-off (TUN-140), the landing and sign-in order (TUN-139), the opening melody (TUN-155).

**Tests** — new file `tests/cloud-load-leftovers.test.mjs`, the whole game on a fake clock, through the real buttons
and, for the map, the real `onSignedIn(false)` with its GET held:
1. Claim *River Crossing Song*'s power card, load another garden on the same stage at 200 ms, pass 450 ms: no reveal,
   the loaded field unchanged, no notes booked. Control: with no load, the tune is planted and plays.
2. The same for a surprise reveal (*Call the Band*, 350 ms).
3. Dismiss a Congratulations card with an evolution queued, load a garden with another companion within 250 ms: no
   evolution. Again with the card still up at the load and closed after it, and the same for a power card.
4. The loaded garden's own finale still raises its card and evolves its companion.
5. A Tower's reveal under way: nothing rises and nothing settles after the load.
6. A failed load, and an empty account, leave the claimed reward to play.
7. The map: select a territory while boot's load is out, resolve a garden where it is locked. The old Continue is
   gone, the territory's box says what to finish first, the hover tip is hidden, and a mounted sign-in form is the
   same element with its words. Home closed: the map is not drawn.
8. A mutation audit of each changed line. A real browser: both surfaces, with a stubbed cloud answer.

**Files:** `js/cloud.js`, `js/level-engine.js`, `js/packages.js`, `js/home.js`, the new test file, `README.md` (the file
map; the cloud-load rule), this file. No narration, asset, backend or format change.

**Risks.** `renderPkgs` calls `pkgProg` for every package, which adds empty records to the live progress; opening Home
already does that. `level-engine.js` is also being edited by TUN-155, in the opening-melody code; no line is shared.

**Owner questions:** none. The ticket lists none and is not `needs-owner`.

## Design review (`gpt-6.3-astra`, `ask.sh`) — changes requested
<details><summary>GPT's review, verbatim</summary>

**Changes requested.** The cancellation and map-redraw strategy is sound, but the plan misses one interaction between old and new reward cards.

### Findings

1. **Medium — An old power card can claim the loaded garden’s evolution.** `js/level-engine.js:115,225–226,244–245,326–329`; plan lines 18–21, 40–41. Leave a power card open during boot’s pull. Load an unfinished *Free Steps* finale. `dropRewards()` clears the old flag, but the new finale sets `pendingEvolve` again. The old power card sits above Congratulations (`index.html:412,944,978`). Claiming it immediately evolves Flutter and consumes the new card’s reward. Smallest fix: hide the outgoing power card when applying replacement progress, before rendering. Leave the broader Congratulations dismissal policy to TUN-154.

2. **Medium — The proposed evolution tests can pass without queuing an evolution.** `js/level-engine.js:109–115,304–308`; `js/persistence.js:44`; plan lines 49–51. Entering the intro finale sets `completed=true` before `companionStageShown` is calculated. The subsequent `checkEvolve()` sees no increase. Likewise, *Call the Band* is not an arc boundary. Use an unfinished non-intro finale for Congratulations and *Hold the Pulse* for the power card. Assert `pendingEvolve` before dismissal and prove the no-load control actually evolves.

3. **Low — The plan misstates the shipped sign-in behavior.** Plan lines 40–41; `reviews/TUN-139-inert-landing.md:17–21,579–598`. D9 deferred D6’s implementation to TUN-154. A successful landing sign-in can still uncover a guest Congratulations card. Correct the description. **Outside scope** for implementation.

4. **Low — The file list omits the design record.** Plan lines 59–60; `AGENTS.md:137–141`. Add a short `DESIGN.md` update recording the replacement boundary and audio limitation.

### Decisions reviewed

- **Cancellation:** Agree with cancelling at `applyProgress`. Keep the existing navigation checks. Remove timer IDs when they fire so ordinary play doesn't accumulate them indefinitely. A simpler alternative is one shared `rewardLater` wrapper capturing `progress` by reference and checking it on expiry, since `js/cloud.js:318` replaces that object. Either approach avoids changing ordinary redraw behavior.
- **Already-booked audio:** Fair to defer. `js/famous.js:280–295` books the entire arrangement upfront, so even notes that haven't started yet can sound after replacement. Describe that explicitly in the Backlog ticket. Cancelling those voices requires wider audio changes. Keep Tower's delayed effects cancellable, but leave its DOM-removal timer alone.
- **Map:** Safe as proposed. `#pkglist` and `#authbox` are separate. Home's successful form submission redraws the map twice (`js/cloud.js:443`), which is redundant but harmless. Landing's existing redraw remains appropriate. Closing the box satisfies the ticket. No global lock check in `openPkg` is needed.

### Missing tests

- Old power card still open → loaded finale earns Congratulations → evolution occurs exactly once, on dismissal of the new card.
- Exercise the 700 ms no-power branch by removing the fixture's power card. Queue a fresh reward after replacement and verify the old timer cannot consume it.
- Same-stage ordinary redraw without progress replacement preserves the existing reward behavior.
- Verify the map's actual attached button disappears, then reselect the locked land. Also test an unlocked land whose Continue destination changes.
- Mount a separate Home sign-in form **before boot’s session lookup resolves**. Preserve the exact form and both input values through the pull. Once the GET is already outstanding, the normal panel shows the signed-in row.
- For surprise reveals, spy on `runReveal` or `start` directly. An empty field and zero recorded pitched notes alone don't prove playback never started.

Static review only. No files edited, tests run, or game launched.

</details>

**My answers, and the plan as amended** (this replaces the plan above where they differ):
1. **Medium, an old power card can claim the loaded garden's evolution — agreed.** The outgoing power card is taken
   down with the rewards it held, before the loaded garden is drawn. The Congratulations card stays TUN-154's.
2. **Medium, evolution tests that queue nothing — agreed.** The fixtures are an unfinished later-region finale and
   *Hold the Pulse*; each asserts `pendingEvolve` before the card is closed, and has a control that does evolve.
3. **Low, D6 misstated — agreed.** D6 is decided but not built: D9 moved it to TUN-154. So a Congratulations card
   standing at a load, by boot or by a form, stays up. Closing it no longer evolves anything the old garden earned.
4. **Low, `DESIGN.md` — agreed.** A short entry.

**The mechanism is GPT's simpler alternative, not my timer list.** `rewardLater(fn, ms)` remembers the `progress`
object that earned the reward and does nothing if another has taken its place. `signedInRun` is the only code that
replaces that object while the game runs. Nothing to collect, clear or let pile up. `dropRewards()` still clears what
waits behind a card, and takes the power card down.

**Missing tests:** all six taken.

**Checkpoint:** not `needs-owner`, and no owner decision came up, so no stop.

## Build and checks (Claude)

- Built as amended. New file `tests/cloud-load-leftovers.test.mjs`, 16 tests: boot's real resume with its GET held, the
  real card and map buttons, a fake clock; every case that expects nothing has a control where the reward does arrive.
- Mutation audit, in a throwaway copy: 16 mutants, all caught. Each guarded timer put back to a plain `setTimeout`; the
  identity check removed, or never true; `pendingEvolve` kept; the power card kept; `dropRewards` missing, or run after
  the draw; the map not redrawn, or drawn with Home closed; the panel redrawn with it; the hover tip kept.
- Browser: a throwaway copy of the branch with a stand-in session whose cloud answer the check releases.
  *River Crossing Song*'s card claimed, the load landing 200 ms later on the same level: Chirpy's garden, no seeds, no
  notes, 16 columns after 2 s. With no load: 26 seeds, 26 notes, 64 columns. The map: Stepping Stones tapped (8/9 levels,
  ▶ Continue, ↺ Restart, the hover tip), the cloud landed on a garden at Garden Basics 4: box, buttons and tip gone, and
  tapping the land again says "🔒 Finish first: Garden Basics, Follow the Fireflies". The land was tapped by an event the
  check sent to its shape (the browser tool can't point at one); every button was a real click.
- Filed: TUN-171, a tune already sounding rings out after the garden or level is left.
- **Not verified:** a real account against the live cloud, whose API answers only the production site; sound by ear.

## PR review

### Round 1 (`gpt-6.3-astra`, `ask.sh`, on `100a863`) — approved, no missing tests

> **Approved** — `100a863357ea23a88d252bddd51cf6d4dfd70df2`
>
> The implementation matches the amended plan and satisfies TUN-158. I found no required changes, missing tests, regressions, or conflicts with AGENTS.md.
>
> The `progress` identity check is sound. The only other replacement is `?reset` during boot, before play begins. Failed loads, empty accounts and sign-out preserve the current garden.
>
> **Optional — DESIGN.md:342.** Qualify the audio exception as applying to famous tunes and Tower reveals. Ordinary surprise reveals use the lookahead scheduler, which stops booking notes on replacement.
>
> Static review only. No files edited, tests run or game launched.

**My answer.** The optional remark — agreed, fixed: `DESIGN.md` now names the famous tune and the Tower's rise, and says the
other reveals stop at the load.

**Round 2: skipped.** The delta since the approved head is that sentence and this record; no code or test changed. The
owner's standing delegation (reused 2026-12-26) allows skipping a re-review. Rounds used: 1 of 4.

### After taking in `main` (TUN-155, `c3f1896`)

**GPT re-review: skipped.** The merge had no conflicts, and its files, this note aside, are exactly those of the trial merge
tested beforehand (git tree `aa6113d`), so there was nothing new to review. Rounds used: still 1 of 4.

**Tests on this merge.** The two slow tooling files, `tests/gpt-lock-extra.test.mjs` and `tests/workflow-scripts.test.mjs`,
are left to CI this time, which runs every file; the other 96 also run locally. On the trial merge the two ran locally:
99 passed, 5 skipped, and one timed out starting a process, then passed when run alone.
