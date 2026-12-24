# TUN-159 — Treat a cloud save whose fields can't be restored as a failed load

Branch `orchestrator/cloud-save-load/root` · PR #239

## Plan (Claude)
- **The defect:** `loadableProgress` (`js/cloud.js`) checks only the shape (an object with a `packages`
  object). The GET returns old rows as stored. A row with a field the restore can't use is stored on the
  device and then throws partway through `applyProgress`. Examples: a level of `0.5` (`setPlayScope` clamps
  the range but keeps the fraction, so `stages[0.5]` is undefined), or `metRegions: {}` (`.includes`).
- **Approach — refuse, as the ticket prefers:** one pure check, `restoreProblem(p)`, names the first field
  the restore can't use, or returns `""`. `loadableProgress` also requires it to be empty. So a row it
  names takes TUN-106's failed load, which already exists: nothing is applied or stored, writes stay off,
  the panel says the cloud is resting, and the child plays this device's garden. The field goes to the
  console only, for whoever is helping. Nothing is rounded or repaired, so the cloud copy stays as it is.
- **The rules** come from every reader on the restore path. That is `applyProgress`, `ensureInstruments`,
  `restoreLastPackage`/`setPlayScope`, `pkgProg`/`savePackageProgress`, `regionFriend`/`regionStage`,
  `greetRegionFriend`, `widestPalette`, `applyMix` and the map. `null` counts as absent, because every one
  of these readers already falls back to its default on it.
  - `packages.<id>`: a record (a plain object). An array or a scalar is refused: `pkgProg` returns it, and
    a save's fields are then lost (an array's named fields don't survive JSON) or never written. Inside a
    record, `level`, `maxLevel` and `done` must be whole numbers from 0 to 200, the server's own
    `LEVEL_MAX`, and `completed` must be a boolean.
  - `current` must not be a name that `PACKAGES` only inherits (`constructor`, `__proto__`…). Those pass
    `PACKAGES[c]`, and `setPlayScope` then reads `.levels` of a function. An id the catalog doesn't know
    already falls back to Garden Basics, and still does.
  - `companion.type` must not be a name that `COMPANIONS` only inherits (`regionStage` reads `.stages`).
  - `metRegions` and `colors` must be arrays (`.includes` / `.push`).
  - The `settings.mix` gains `voice`, `band` and `drums` must be finite numbers from 0 to 2, the sliders'
    0–200%. A gain that isn't finite makes `applyMix` throw on the audio graph.
- **Not checked, because each one restores:** `instruments`. A missing or odd value is rebuilt by
  `ensureInstruments`' migration (TUN-139's GPT finding 5: never turn it into `[]`). A toolbox
  (`loadScopeToolbox` drops damaged tools, TUN-15). `settings.voice`, `tempo`, `speak` and `click` (the
  select and the range input take an odd value as their default; `clickModeFrom` and `speakOn` read
  defaults). `name` (`keepLocalName`), `updatedAt`, unknown keys, and catalog ids the game no longer has.
  **A level past a package's end** is allowed (up to 200). `setPlayScope` clamps it, as it does for a
  local save, and packages can shrink. Refusing it would lock that player out of a garden that restores.
- **Tests.** (1) `tests/cloud-sync.test.mjs`: the unrestorable rows join the existing `FAILURES` table.
  Each pushes nothing, now or on a later save, keeps this device's progress and shows the resting panel.
  (2) A table of rows that must still load: well-formed, `null` fields, a level past the end, a missing or
  odd `instruments`, an unknown `current`. Each applies, so nobody is locked out. (3)
  `tests/garden-card.test.mjs`, Home's real form, with the fractional level and the `metRegions: {}` rows:
  the sign-in counts, the device save survives byte for byte, the panel reports the failed load, and a
  later local save sends no PUT.
- **Risk:** a rule that is too strict locks a player out of their cloud garden on every device until the
  row is repaired. Test (2) guards that. Rows outside these rules that every later PUT would refuse
  (`checkProgress`) are the noted-not-fixed below.

## Built
As planned: `restoreProblem` and `loadableShape` in `js/cloud.js`; `loadableProgress` requires both. The
failed-load branch notes the field in the console (only for a 200 it could read). Docs: `backend/README.md`
(the failed-load bullet, including that the panel's "reloading brings your cloud garden back" can't come
true for a refused row until it is repaired), `tests/README.md`.

**Tests:** syntax check OK (31 scripts); the suite 1,566 pass, 0 fail, 5 skipped. New: 20 refused rows in
`FAILURES` (each: no PUT now or after a later save, this device's progress, the resting panel), one test that
each leaves the device save byte for byte, the level on screen and one console note naming the field (and a
shape failure says "its shape"), 13 `RESTORABLE` rows that still load, the past-the-end clamp, and Home's real
form with the 0.5 level and `metRegions: {}` rows (`garden-card.test.mjs`). **Mutation audit:** 18 mutations
of the rules (each rule dropped, loosened or made too strict; the console note dropped), each run against the
TUN-159 tests: all 18 killed. **Browser:** the game boots from this worktree with no errors (the served
`js/cloud.js` byte-compared), and the landing offers ☁️ Sign in to resume. **Not verified:** a real cloud
sign-in with an unrestorable row (needs an account and a doctored row in the production table, neither
allowed here). Whether any such rows exist in the table has still not been checked.

## Noted, not fixed
- A row this check lets through can still hold something `checkProgress` refuses on a `PUT`: unknown top-level
  keys, a `null` package record, a package or `current` the catalog no longer has, odd `instruments`. It
  restores, but every save that visit is refused, so the panel says the cloud is resting and the cloud copy
  never catches up. GPT raised it in TUN-139 (Design 2 review, finding 6). Out of scope here (it is the save
  path, not the load); filed as TUN-162 (Backlog, `needs-owner`).

## PR review round 1 (`gpt-6.2-astra`, `ask.sh`, on `8f9efdf`) — changes requested
<details><summary>GPT's review, verbatim</summary>

## Changes required

1. **High — The validator itself can throw, and a non-string ID can pass it.** With `current: { "toString": 0 }`, the `cat[k]` lookup throws during property-key conversion. The run never reaches `"unreachable"`. Home and the landing report a general sign-in failure, while boot leaves a rejected promise and the panel on “loading.” Separately, `current: ["studio"]` resolves to an own catalog entry but bypasses both strict string checks that exclude the Studio. The player can see **“You completed Studio!”**, and the render saves Studio progress as a package. This repeats TUN-139 finding 4. Check the ID’s type before lookup, including for `companion.type`. Preserve the fallback for an unknown string ID. [js/cloud.js:51](./js/cloud.js#L51) · [js/play-scope.js:89](./js/play-scope.js#L89) · [js/play-scope.js:16](./js/play-scope.js#L16) · [js/level-engine.js:111](./js/level-engine.js#L111)

2. **High — Voice and tempo can throw after the device save has been replaced.** An otherwise ordinary row with `settings.tempo: { "toString": 0 }` passes validation. Assigning it to the range input throws during DOM string conversion, before the browser can apply its range fallback. The same value in `settings.voice` fails at the instrument catalog lookup during legacy migration or at the select setter when instruments are already present. At that point the pulled row is in `mg_progress`, sync is `"ready"`, and the next boot reads the same bad setting before it can retry the cloud load. Refuse unusable control values before storage. [js/cloud.js:59](./js/cloud.js#L59) · [js/cloud.js:255](./js/cloud.js#L255) · [js/cloud.js:189](./js/cloud.js#L189) · [js/playback.js:13](./js/playback.js#L13) · [js/boot.js:25](./js/boot.js#L25)

3. **High — The object applied can expose fields the validator never inspected.** `cloudCopy` uses `Object.assign({}, p)`. An own `__proto__` member in parsed JSON can therefore change the copy’s prototype. For example, settings under that member are absent from `p.settings` during validation but visible to `applyProgress` after copying. The stored JSON omits those inherited settings, so live and stored state can already disagree when the audio restore fails. Preserve own-data-property semantics when copying, or refuse that member before copying. [js/cloud.js:59](./js/cloud.js#L59) · [js/cloud.js:134](./js/cloud.js#L134) · [js/cloud.js:190](./js/cloud.js#L190)

4. **High — A toolbox that passes the existing shape filter can still throw during rendering.** `isToolShape` bounds `offs`, but `midis` has only a minimum length and a finiteness check. A saved pair with a sufficiently long finite pitch list reaches `pairSpan`, which spreads the entire list into `Math.max` and `Math.min`. Exceeding the engine’s argument limit throws while drawing the bag, after the row is stored and writes are enabled. Preserve TUN-15’s accepted legacy tools with unequal offset and pitch counts. The failure here is the unbounded argument list. [js/palettes.js:43](./js/palettes.js#L43) · [js/palettes.js:55](./js/palettes.js#L55) · [js/editing.js:232](./js/editing.js#L232) · [js/persistence.js:64](./js/persistence.js#L64)

5. **Medium — An array can suppress instrument migration without restoring any earned instrument.** Take a garden with Footsteps progress, a saved `pluck` voice, and `instruments: [null]`. The array skips migration. The picker exposes only the music box, even though the same garden with a missing instrument field recovers marimba and guitar. This is a player-visible partial restore before any PUT. Refuse unusable array entries while preserving the existing migration for missing and non-array values. The implementation preserves that migration today, but its test would also pass if a future change replaced the earned set with just the music box. [js/cloud.js:44](./js/cloud.js#L44) · [js/playback.js:45](./js/playback.js#L45) · [tests/cloud-sync.test.mjs:260](./tests/cloud-sync.test.mjs#L260)

6. **Medium — The documented null-settings behavior differs from what the player hears.** Sign in from a device with narration off and melody gain zero, then load a row with `settings: null`. `applyProgress` skips the settings block, leaving narration off and melody muted. A fresh boot of the same row starts with narration on and unit gain. Keep null loadable, but resolve the live defaults consistently. The current acceptance test checks only the level, packages, and instruments. [js/cloud.js:43](./js/cloud.js#L43) · [js/cloud.js:189](./js/cloud.js#L189) · [js/audio.js:4](./js/audio.js#L4) · [js/boot.js:30](./js/boot.js#L30)

For rows the validator **actually refuses**, all three entry points reach the shared return before `Store.set`, `applyProgress`, or write enablement. The panel reads `"unreachable"`, and both write gates remain closed. One qualification matters for the tests: the forms subsequently draw the map, and `renderPkgs()` calls `pkgProg()` to create missing **local** package records in memory. That draw does not store the refused row. I found no historical writer that emitted values rejected by the new numeric, boolean, or gain bounds. The separate accepted-row/failed-PUT trade-off is already recorded under TUN-162. [js/cloud.js:247](./js/cloud.js#L247) · [js/cloud.js:278](./js/cloud.js#L278) · [js/home.js:221](./js/home.js#L221) · [js/persistence.js:8](./js/persistence.js#L8)

## Missing tests

1. Drive the malformed catalog IDs and control values above through Home’s real form. Assert counted sign-in, the exact resting-load message, unchanged device bytes and live controls, and one GET after a later local save. For `["studio"]`, also assert that no Studio completion is awarded. Exercise voice with instruments present and absent.
2. Use parsed JSON with an own `__proto__` member. Assert that no unvalidated setting reaches the live controls and that the stored and applied settings agree. For the oversized toolbox case, assert that a refusal occurs before bag rendering or storage. Keep a valid unequal-count legacy tool as the positive control.
3. Run a fractional-level **200** through the real landing form and cached-session boot. The existing cases use a network exception and a 503. Snapshot boot’s device save after its normal local render and before releasing the GET. Assert the local stage and settings survive, no account story or opening plays, the resting panel survives redraw, and a later save sends no PUT. Exercise the landing’s real map draw. [tests/cloud-sync.test.mjs:680](./tests/cloud-sync.test.mjs#L680) · [tests/garden-card.test.mjs:715](./tests/garden-card.test.mjs#L715)
4. Load a legacy Footsteps garden with `pluck` and missing, then object-valued, `instruments`. Assert that marimba and guitar are unlocked in both live and stored progress. Use `[null]` as the refusal case. Load null settings over a muted device and compare the resulting controls with fresh boot.
5. Correct two false positives in the table tests. The “Infinity” fixture goes through `JSON.stringify`, so it exercises `null` a second time. Add a negative finite gain for the lower bound. Also assert the exact field path for each refusal. The current regular expression accepts `current` as the diagnostic for every bad gain or package level. [tests/cloud-sync.test.mjs:13](./tests/cloud-sync.test.mjs#L13) · [tests/cloud-sync.test.mjs:65](./tests/cloud-sync.test.mjs#L65) · [tests/cloud-sync.test.mjs:242](./tests/cloud-sync.test.mjs#L242)

**Verdict: Changes requested on `8f9efdf`.** Read-only source and history review. No PR code or tests executed.

</details>

### My answers (round 1)
1. **High, catalog ids that aren't strings — agreed.** `current` and `companion.type` must be strings when
   present (an unknown string still falls back); a non-string is refused before any lookup, so no
   conversion can throw and `["studio"]` can't reach the Studio.
2. **High, voice and tempo that can't be converted — agreed.** `settings.voice` must be a string and
   `settings.tempo` a number or a string when present (older clients may have stored the range input's
   string), so neither the select, the range input nor the instrument lookup converts an object.
3. **High, an own `__proto__` member — agreed.** A row carrying one is now refused at load, so nothing the
   check didn't read can reach the game.
4. **High, a tool with an unbounded pitch list — agreed.** A saved tool whose `midis` is a list longer than
   128 entries (more than MIDI's notes) is refused; TUN-15's legacy tools with unequal counts stay
   loadable (positive control).
5. **Medium, `instruments: [null]` suppresses the migration — agreed.** An `instruments` list must hold only
   strings; a missing or non-list value is still left to `ensureInstruments`' migration (test: a legacy
   Footsteps garden with `pluck` gets marimba and guitar, live and stored).
6. **Medium, null settings keep this device's live settings — disagreed.** A missing `settings` does
   exactly the same today, and what a cloud profile with no saved settings should do to this device's
   voice, tempo, mix and read-aloud is the owner's open question in TUN-129 (Backlog). Not changed here.

**Missing tests:** 1–5 to be added as listed (the Infinity fixture really was `null` after `clone`; the
diagnostic assertion becomes the exact field path; a negative gain is added); 4's null-settings half is
TUN-129's, as finding 6.

**Stopped here** (owner's rule for TUN-159: a High in any round goes to the coordinator before any push or
another round).

### Round 1 fix (prepared while the owner decided whether to continue)
`restoreProblem` now also refuses a non-string `current` or `companion.type`, a voice that isn't a string, a
tempo that is neither a number nor a string, an own `__proto__` member, a saved tool (one `loadScopeToolbox`
would keep) with more than 128 pitches, and an `instruments` list holding anything but names. No value is
converted to a string inside the check. (The plan's *Not checked* list above is as first planned: voice, tempo and an
instruments list are checked now.)
**Tests:** every refused row now asserts its exact field and the unchanged live controls; new rows for each rule
above, a negative gain, and a real `Infinity` (the old fixture became `null` through `clone`); `RESTORABLE` adds
TUN-15's legacy unequal-count tool, a tempo kept as a string, unknown instrument names; a legacy Footsteps +
`pluck` garden with a missing or object `instruments` gets marimba and guitar, live, stored and sent; the
fractional-level row through boot's own resume (held, snapshot after boot's render) and the landing's sign-in
(the real map drawn); Home's real form with the round's rows (no Studio, no completion card, controls kept).
Syntax OK; suite 1,584 pass, 0 fail, 5 skipped. Mutation audit: 30 mutations (each rule dropped, loosened or
made too strict), all killed.

## PR review round 2 (`gpt-6.2-astra`, `ask.sh`, on `33a25eb`) — changes requested
<details><summary>GPT's review, verbatim</summary>

## Changes required

1. **High — A saved tempo can pass validation, play at a different speed, and be overwritten in the cloud.** `settings.tempo: 96.5` passes both `restoreProblem` and the backend validator. The tempo slider has a one-BPM step, so it plays at 97 while `progress.settings.tempo` still says 96.5. Changing only the instrument then snapshots 97 and queues a valid PUT. A saved tempo of `0` takes another path through the same guard: `applyProgress` skips the assignment and leaves the device’s previous tempo playing. Refuse a present tempo the control cannot represent. A legacy `"96"` can still restore exactly. [js/cloud.js:71](./js/cloud.js#L71) · [js/cloud.js:201](./js/cloud.js#L201) · [index.html:725](./index.html#L725) · [js/persistence.js:31](./js/persistence.js#L31) · [backend/src/validate.mjs:218](./backend/src/validate.mjs#L218)

2. **Medium — A malformed companion can count as chosen while no companion appears.** A row with `current: "intro"` and `companion: "sprout"` passes because the guard checks `.type` only on records. `regionFriend` reads `.type` from the string, finds no friend, and `syncCompanion` hides the card. The row replaces the device garden. On a subsequent signed-out boot, the same truthy string skips the landing where the player could choose a starter. Refuse a present, non-record companion. This requires no change to sign-in ordering or the landing screen. [js/cloud.js:64](./js/cloud.js#L64) · [js/level-engine.js:301](./js/level-engine.js#L301) · [js/level-engine.js:313](./js/level-engine.js#L313) · [js/boot.js:147](./js/boot.js#L147)

3. **Medium — The color and visited-region lists still accept entries their readers cannot use.** A garden resumed in Intro with `colors: ["F", ["B"]]` loads successfully, but opening Studio gives the player the narrower pentatonic palette because `widestPalette` cannot find `"B"`. Likewise, resuming Footsteps with `metRegions: [["pulse-woods"]]` replays the first-visit greeting, appends `"pulse-woods"`, and commits during restore. Both effects occur before any backend rejection of a later PUT. Apply the same string-entry rule used for instruments, preserving unknown string IDs. [js/cloud.js:65](./js/cloud.js#L65) · [js/packages.js:1501](./js/packages.js#L1501) · [js/level-engine.js:338](./js/level-engine.js#L338)

4. **Medium — A valid cloud tempo can inherit the previous garden’s tempo when the player next saves.** If a famous tune borrowed the dial while the device was at 108 BPM, loading a cloud garden at 96 sets the dial to 96 but leaves `tempoOnLoan` at 108. Toggling read-aloud then saves 108 to the loaded account. This path predates the delta. It concerns an explicitly saved, valid tempo, so TUN-129’s decision about *absent* settings does not resolve it. Applying the saved tempo must also end the previous garden’s loan. [js/famous.js:264](./js/famous.js#L264) · [js/cloud.js:201](./js/cloud.js#L201) · [js/playback.js:9](./js/playback.js#L9) · [js/play-scope.js:158](./js/play-scope.js#L158) · [js/persistence.js:31](./js/persistence.js#L31)

Round‑1 findings **1–5 are closed for their reported cases**: non-string catalog IDs, throwing voice and tempo conversions, the top-level `__proto__` copy, the unbounded pitch spread, and `[null]` suppressing instrument migration. I accept deferring **6** to TUN-129. The comment that every reader restores its default on `null` should still be corrected. I found no historical game writer that produced a value newly refused by this delta, and no new runtime regression attributable to it. [js/cloud.js:44](./js/cloud.js#L44)

## Missing tests

1. Through Home’s form, return `96.5`, `0`, and `"96"` as separate saved tempos. The first two must preserve device bytes and live tempo, show the full resting-load message, and leave only the GET after a later save. The third must load and play at 96.
2. Drive the malformed companion, color list, and region list from findings 2–3 through Home. Check the exact refused field, the original live garden, unchanged storage, and zero PUTs. For Footsteps, also assert that no first-visit greeting or commit occurs.
3. Start a famous-tune tempo loan at 108, load a valid 96-BPM garden, toggle read-aloud, and check the dial, stored settings, and PUT body all say 96.
4. Make the new positive and negative controls observe the behavior they claim. Assert the unequal-count legacy tool’s exact offsets and pitches in both the live bag and stored toolbox. The current test would pass if both silently dropped it. Give Home’s voice test a stateful instrument select initialized to a distinctive voice. Its current generic stub reads `""` before and after every assignment. [tests/cloud-sync.test.mjs:283](./tests/cloud-sync.test.mjs#L283) · [tests/garden-card.test.mjs:731](./tests/garden-card.test.mjs#L731) · [tests/harness.mjs:35](./tests/harness.mjs#L35)
5. Complete the landing and boot assertions for the fractional-level 200. Observe opening-melody playback past its 350 ms timer as well as narration, and compare the landing’s live controls before and after submission. Counting `narrate()` calls cannot detect `playPhrase()`. [tests/cloud-sync.test.mjs:321](./tests/cloud-sync.test.mjs#L321) · [tests/cloud-sync.test.mjs:343](./tests/cloud-sync.test.mjs#L343) · [js/level-engine.js:33](./js/level-engine.js#L33) · [js/level-engine.js:48](./js/level-engine.js#L48)

Read-only source and history review. No PR code or tests executed.

**Verdict: Changes requested on `33a25eb`.**

</details>

### My answers (round 2)
1. **High, a tempo the slider can't show (`96.5`, `0`) — fix agreed; severity disputed (I'd call it Low).** No game
   version wrote a fractional tempo (it saves the slider's whole-number value), and the effect is half a BPM; but
   refusing it is cheap and consistent: a present tempo must be a whole number from 40 to 180, or a string of one.
2. **Medium, a companion that isn't a record — agreed:** a present, non-record companion is refused.
3. **Medium, list entries that aren't names (`colors`, `metRegions`) — agreed:** the instruments rule (strings
   only, unknown names kept) applies to both.
4. **Medium, a famous tune's tempo loan carried into a loaded garden — real, but out of scope (proposed):** it
   predates this PR and concerns a valid row, not one the restore can't use; proposed as its own Backlog ticket
   rather than widening this one. The owner decides.
Missing tests 1–3 and 5 to be added (3 only if 4 is taken here); 4 agreed (assert the legacy tool's exact
offsets and pitches live and stored; a stateful instrument select in Home's voice test).

**Stopped here** (owner's rule for TUN-159: a High in any round goes to the coordinator before any push or
another round).

### Round 2 fix (prepared while the owner decides D8)
`restoreProblem` also refuses a tempo that isn't a whole number from 40 to 180 (older saves' string of one, such
as `"96"`, still loads), a companion that is present but not a record, and `colors` or `metRegions` lists holding
anything but names (unknown names still load). The header comment no longer says every reader restores its
default on `null`: a null `settings`, like a missing one, leaves this device's settings (TUN-129). Finding 4 is
drafted as a Backlog ticket for the owner, unfiled.
**Tests:** refused rows for tempos `96.5`, `0`, `39`, `181`, `"fast"`, `"96.5"`, a string or list companion, and
lists holding lists; restorable rows for tempos `40` and `"180"` and unknown names in both lists; Home's real form
with the tempo, companion and list rows (a stateful voice select holding a real voice, so a lost voice would
show), and with a `"96"` tempo that loads and plays at 96 in the account's voice; the legacy unequal-count tool
asserted exactly in the live bag, the store and the PUT; boot's resume and the landing's sign-in also count the
opening melody past its 350 ms (the landing's control, an ordinary garden on Garden Basics 5, shows one) and the
landing compares the live controls. Mutation audit: 13 more mutations of the new rules, all killed (40 in all
across both rounds, counting the round-1 audit re-run on this code).
Syntax OK; suite 1,599 pass, 0 fail, 5 skipped. The owner chose to continue after round 2's High (D8).

## PR review round 3 (`gpt-6.2-astra`, `ask.sh`, on `5beba92`) — changes requested
<details><summary>GPT's review, verbatim</summary>

## Changes required

1. **Medium — A companion record with no type still counts as a chosen starter.** A 200 response with `current: "intro"` and `companion: {}` passes the new record check. `badId` accepts the missing `type`, the cloud row replaces the device save, and `regionFriend` finds no companion to display. On the next signed-out boot, the truthy record skips the landing where the player can choose a starter. `{type: null}` takes the same path. Round‑2 finding 2 is closed for strings and arrays, but the player-visible failure remains. Require a string `type` on a present companion record. A missing or null companion and a retired string ID can keep their existing behavior. [js/cloud.js:68](https://github.com/pad29/music-garden/blob/5beba92/js/cloud.js#L68) · [js/level-engine.js:301](https://github.com/pad29/music-garden/blob/5beba92/js/level-engine.js#L301) · [js/boot.js:147](https://github.com/pad29/music-garden/blob/5beba92/js/boot.js#L147)

2. **Medium — A malformed settings container bypasses every settings check and can be overwritten with device preferences.** Consider an otherwise ordinary row with `settings: [{"tempo":96,"voice":"piano","speak":false}]`. `restoreProblem` skips the array. `applyProgress` then enters its truthy settings branch, keeps the device’s tempo and voice, and turns narration on. The panel reports a successful load. Toggling read-aloud calls `saveUserSettings`, which replaces the array with a valid settings record containing the device’s tempo and voice and queues it for upload. Refuse a present, non-record `settings` before storage. This leaves TUN-129’s decision about absent settings open. [js/cloud.js:74](https://github.com/pad29/music-garden/blob/5beba92/js/cloud.js#L74) · [js/cloud.js:209](https://github.com/pad29/music-garden/blob/5beba92/js/cloud.js#L209) · [js/play-scope.js:158](https://github.com/pad29/music-garden/blob/5beba92/js/play-scope.js#L158) · [js/persistence.js:31](https://github.com/pad29/music-garden/blob/5beba92/js/persistence.js#L31)

3. **Low — The backend documentation now gives the wrong diagnosis for a refused tempo.** It says only rows stored before `checkProgress` can contain a value the client refuses. An otherwise valid PUT with `settings.tempo: 96.5` passes the current backend’s finite-number range check. This head then refuses the resulting GET. Correct the claim that these rows must predate validation. [backend/README.md:505](https://github.com/pad29/music-garden/blob/5beba92/backend/README.md#L505) · [backend/src/validate.mjs:218](https://github.com/pad29/music-garden/blob/5beba92/backend/src/validate.mjs#L218) · [js/cloud.js:79](https://github.com/pad29/music-garden/blob/5beba92/js/cloud.js#L79)

**Round‑2 disposition.** Findings 1 and 3 are closed. The guard refuses `96.5`, `0`, and non-string list entries before storage or write enablement. It accepts `"96"` and unknown string list entries. The unequal-count tool test now checks its exact contents in the live bag, storage, and PUT. I accept deferring finding 4, the tempo loan, to a separate ticket. It occurs with a valid row and predates this PR. I found no historical writer that produced a value newly refused by the delta, no new runtime regression, and no additional restore-time throw. This was a read-only source and history review. I did not execute PR code or tests. [js/cloud.js:67](https://github.com/pad29/music-garden/blob/5beba92/js/cloud.js#L67) · [tests/cloud-sync.test.mjs:393](https://github.com/pad29/music-garden/blob/5beba92/tests/cloud-sync.test.mjs#L393)

## Missing tests

1. Submit `{}` and `{type: null}` as separate companions through Home, then submit the settings array from finding 2 over a device with a distinctive voice and tempo. Assert the exact refused field, unchanged device bytes and live controls, the full resting-load message, and only the GET after a later local save. Keep `companion: null`, a retired string type, and `settings: null` as acceptance controls.
2. For Home’s malformed Footsteps row, count first-visit toasts and `commitProgress` calls **during submission**, before the intentional later save. Require zero of each. Home’s current assertion also stops before the resting message’s final sentence. [tests/garden-card.test.mjs:731](https://github.com/pad29/music-garden/blob/5beba92/tests/garden-card.test.mjs#L731) · [tests/garden-card.test.mjs:761](https://github.com/pad29/music-garden/blob/5beba92/tests/garden-card.test.mjs#L761)
3. Exercise the voice selector’s claimed conversion behavior. `Object.assign` reads the source getter once and copies `"marimba"` into a plain writable property. The setter never reaches the returned element. A known voice persists, but an unknown assignment also persists, and an object bypasses DOM string conversion. Assert that an unknown option clears the selection. Set and assert the initial 123 BPM through `g.tempoEl` too. The harness gives its built-in tempo range precedence over `extra.tempo`. [tests/garden-card.test.mjs:712](https://github.com/pad29/music-garden/blob/5beba92/tests/garden-card.test.mjs#L712) · [tests/harness.mjs:233](https://github.com/pad29/music-garden/blob/5beba92/tests/harness.mjs#L233)
4. Give the landing’s Garden Basics 5 control a running audio clock and count `openingSoon` and `playPhrase` separately. Scheduling alone satisfies `openings > 0` today, even if playback never occurs. Require the valid control to reach `playPhrase` after 350 ms and the refused row to reach neither function. Give boot and landing a stateful instrument selector so their live-control comparisons can detect a voice change. [tests/cloud-sync.test.mjs:370](https://github.com/pad29/music-garden/blob/5beba92/tests/cloud-sync.test.mjs#L370) · [js/level-engine.js:44](https://github.com/pad29/music-garden/blob/5beba92/js/level-engine.js#L44) · [tests/harness.mjs:35](https://github.com/pad29/music-garden/blob/5beba92/tests/harness.mjs#L35)

**Verdict: Changes requested on `5beba92`.**

</details>

### My answers (round 3)
1. **Medium, a companion record without a string `type` — agreed:** a present companion must be a record whose
   `type` is a string (a retired name still loads; a missing or null companion keeps its behaviour).
2. **Medium, a `settings` that isn't a record — agreed:** a present, non-record `settings` is refused; `null` and a
   missing `settings` stay loadable (TUN-129's question).
3. **Low, the backend doc's claim that refused rows must predate validation — agreed:** a tempo of 96.5 passes
   today's `checkProgress`; the doc is corrected to say most, not all, such values are refused on a `PUT`.
Missing tests 1–4 agreed, including two faults in my own test fixtures: the voice select lost its setter through
`Object.assign`, and the harness's own tempo range took precedence over the 123 BPM one I passed.

### Round 3 fix
`restoreProblem` also refuses a companion record whose `type` isn't a string (`{}`, `{type: null}`) and a
`settings` that is present but not a record; `null` and missing settings, a null companion and a retired
companion name still load. `backend/README.md` no longer says refused rows must predate `checkProgress`.
**Tests:** the new refused rows (table and Home's form, over a device at 123 BPM with the marimba); the voice
select stand-in is now an accessor on the element (its own test: a known voice sticks, an unknown one empties
it, an object that can't convert throws); Home's refused rows count commits and greetings during the submission
(zero), with a control — a valid Footsteps garden not yet greeted there greets and saves — and assert the whole
failed-load message; boot and the landing count scheduling and playback separately on a running clock, the
landing's control (Garden Basics 5) reaching playback after 350 ms; both use the stateful voice select.
Mutation audit: 5 more mutations of the new rules, all killed; the earlier audits re-run on this code, every
mutation still applicable killed.

## PR review round 4 (`gpt-6.2-astra`, `ask.sh`, on `a54c79b`) — changes requested
<details><summary>GPT's review, verbatim</summary>

1. **Medium — A malformed mixer can still replace the cloud mix with this device’s settings.** An otherwise valid row with `settings.mix: false` passes `restoreProblem`. `applyProgress` skips the mixer assignment, so a device with muted drums keeps them muted while Home reports “loaded from cloud.” Toggling read-aloud then saves the device’s mix into the account and queues a valid PUT. Refuse a present, non-null mixer that isn’t a record before enabling writes. The existing acceptance test for `mix: "loud"` checks the level and instruments but never checks the mix. [js/cloud.js:84](https://github.com/pad29/music-garden/blob/a54c79b/js/cloud.js#L84) · [js/cloud.js:213](https://github.com/pad29/music-garden/blob/a54c79b/js/cloud.js#L213) · [js/persistence.js:31](https://github.com/pad29/music-garden/blob/a54c79b/js/persistence.js#L31) · [tests/cloud-sync.test.mjs:123](https://github.com/pad29/music-garden/blob/a54c79b/tests/cloud-sync.test.mjs#L123)

2. **Medium — Changing the band slider can overwrite an untouched melody gain.** Both the backend and the restore guard accept `settings.mix.voice: 0.004`. The audio restore applies that gain, but opening the mixer displays melody at 0%. Moving only the band slider reads **all three** sliders back, mutes the melody, and saves `voice: 0` to the cloud. A gain the mixer cannot represent has the same round-trip problem as the fractional tempo from round 2. Refuse it before storage while preserving every gain the game’s whole-percent sliders actually write. [backend/src/validate.mjs:222](https://github.com/pad29/music-garden/blob/a54c79b/backend/src/validate.mjs#L222) · [js/cloud.js:84](https://github.com/pad29/music-garden/blob/a54c79b/js/cloud.js#L84) · [js/audio.js:6](https://github.com/pad29/music-garden/blob/a54c79b/js/audio.js#L6) · [js/save-share.js:288](https://github.com/pad29/music-garden/blob/a54c79b/js/save-share.js#L288)

3. **Medium — An empty companion type still skips the starter picker.** The new check closes the reported `{}` and `{type: null}` cases. `{type: ""}` still passes. On an intro garden, `regionFriend` finds no friend and `syncCompanion` hides the card. The stored companion object is truthy, so the next signed-out boot skips the landing where the player could choose one. Refusing an empty ID preserves the agreed behavior for retired names. [js/cloud.js:69](https://github.com/pad29/music-garden/blob/a54c79b/js/cloud.js#L69) · [js/level-engine.js:301](https://github.com/pad29/music-garden/blob/a54c79b/js/level-engine.js#L301) · [js/boot.js:147](https://github.com/pad29/music-garden/blob/a54c79b/js/boot.js#L147)

The other two round-3 findings are closed. A non-record `settings` now reaches the failed-load return before storage or write enablement. The backend documentation correctly identifies `96.5` as a tempo the server accepts. The revised tests distinguish opening playback from scheduling and count Home’s greetings and commits during submission. I found no additional restore-time throw, no historical game writer that produced a value newly refused by this delta, and no runtime regression introduced by `a54c79b`. This was a read-only source and history review. I did not execute PR code or tests. [js/cloud.js:76](https://github.com/pad29/music-garden/blob/a54c79b/js/cloud.js#L76) · [js/cloud.js:270](https://github.com/pad29/music-garden/blob/a54c79b/js/cloud.js#L270) · [backend/README.md:505](https://github.com/pad29/music-garden/blob/a54c79b/backend/README.md#L505)

## Missing tests

1. Submit `settings.mix: false` and `settings.mix: []` separately through Home over a device with muted drums. Require the `settings.mix` diagnostic, unchanged device bytes and live gains, the full resting-load message, and only the GET after toggling read-aloud.
2. Submit a melody gain of `0.004` and require refusal at `settings.mix.voice`. As a compatibility control, load `0.29`, open the mixer, and move only the band slider. Assert the melody gain remains `0.29` in audio state, storage, and the PUT body.
3. Submit `companion: {type: ""}` through Home and require refusal at `companion.type`, preservation of the device starter, and no later PUT. Keep `{type: "retired-friend"}` as the acceptance control.

**Verdict: Changes requested on `a54c79b`.**

</details>

### My answers (round 4) — not built: the fourth round was the last before the owner
1. **Medium, a mixer that isn't a record (`mix: false`) — agreed.** It should be refused; my own acceptance row
   for `mix: "loud"` was wrong to call it restorable.
2. **Medium, a gain the whole-percent sliders can't show (`0.004`) — agreed.** The same round trip as round 2's
   tempo: refuse a gain that isn't a whole percent from 0 to 200%.
3. **Medium, a companion type of `""` — agreed.** Refuse an empty name; a retired name still loads.
None is a throw: each is a setting or a starter misapplied, then saved over the cloud copy by a later save.
The pattern across rounds (6, 4, 3, 3 findings; High in rounds 1–2, Medium since) is more shapes of the same
two fields, `settings` and `companion`, so a fifth round would be better spent on one rule for each than on
three more patches.

## Owner's decisions
1. *Round 1 found Highs: continue today or stop?* — **continue** (D6): the owner, relayed by the coordinator,
   2026-12-13, about 4:40 PM PT.
2. *Round 2 found a High: continue, stop, or restart from a design review?* — **continue** (D8), and rounds up to
   the fourth became the coordinator's call, a fifth the owner's: the owner, relayed, 2026-12-13, about 4:48 PM PT.
3. *Round 4 is not clean: a fifth round, or stop here?* — **A: round 5, with one rule each for the applied
   settings and the companion** (D10 part 1): the owner at Review 2, relayed by the coordinator, 2026-12-13, about
   7:18 PM PT.
4. *The famous-tune tempo loan (round 2, finding 4): a separate Backlog ticket, or fixed here?* — **A: a separate
   Backlog ticket** (D10 part 2), same time.
5. *What a missing or null `settings` does to this device's settings (round 1, finding 6)* — TUN-129, open there.

### Option A, prepared (owner's D10 pending: built only if the answer is A)
One rule each for the settings the restore applies as stored and for `companion`: such a setting must be one the
game's own controls could have saved, and a companion record must name a starter. Closes round 4's three
findings as a class. **Narrowed after the suite:** a first version also refused a read-aloud that isn't a
boolean and a click outside `off`/`in`/`both`. That broke TUN-12's test "a reload after pulling an unknown click
value still reads off", a settled decision (TUN-12, reviewed with GPT: an odd click restores as "off", and
`speak` already falls back to its default). Both are restored as TUN-12 decided, and a restorable row now pins it.

**Values the rule newly refuses** (each against every writer in the game's history — `git log -S` over
`index.html` and `js/`: the four forms of the settings writer, `progress.settings={voice:instrEl.value,
tempo:+tempoEl.value|playerTempo(), mix:mix[, speak:speakOn][, click:clickMode]}`, the mixer's
`mix.<bus>=+slider.value/100` and Reset's 1, and `progress.companion={type}` with `type` from
`Object.keys(COMPANIONS)` — `pickCompanion`, the only writer):
| Field | Newly refused | Could a game writer have produced it? |
|---|---|---|
| `settings.mix` | present but not a record (`false`, `[]`, `"loud"`, `5`) | No: always the `mix` object |
| `settings.mix.voice/band/drums` | a number from 0 to 2 that isn't a whole percent (`0.004`, `0.295`) | No: always slider ÷ 100 (0–200 whole) or 1 |
| `companion.type` | `""` | No: only a key of `COMPANIONS` |
Unchanged, and still loading: any voice string (a retired voice such as `pluck` is migrated), a tempo kept as
a string, an odd read-aloud or click (TUN-12's fallback), a missing or null `settings` or `mix`, a retired
companion name, unknown keys.
**Tests:** the new refused rows through the table (exact field) and Home's real form over a device with its
drums muted, where toggling read-aloud — a real settings save — sends nothing and saves the device's own mix;
restorable rows for slider gains (29%, 1%, 199%), read-aloud on and off, every click value, and an odd read-aloud
and click; the mixer round trip (load 29% melody, open the mixer, move only the band slider: 29% stays in the
audio state, storage and the PUT). Mutation audit: 11 mutations of the final rules (two of them reintroduce the
read-aloud and click refusals), all killed; the earlier audits re-run, every one still applicable killed.
Syntax OK; suite 1,616 pass, 0 fail, 5 skipped.

## PR review round 5 (`gpt-6.2-astra`, `ask.sh`, on `49b065a`) — changes requested
<details><summary>GPT's review, verbatim</summary>

1. **Medium — An explicit empty voice lets this device overwrite a legacy setting.** Load an otherwise valid Intro garden with `settings.voice: ""` through Home on a device playing marimba. The backend accepts `""`, the guard accepts it, and `applyProgress` skips `setVoice` because the string is falsy. Home reports “loaded from cloud” while marimba keeps playing. Toggling read-aloud then saves marimba into the account. There is a compatibility reason to keep this row loadable. The original game assigned an imported song’s voice directly to the select, and its settings writer could save `""` after an unmatched option cleared the selection. Route an explicitly empty voice through the existing music-box fallback. [Backend acceptance](https://github.com/pad29/music-garden/blob/49b065a/backend/src/validate.mjs#L217) · [Restore reader](https://github.com/pad29/music-garden/blob/49b065a/js/cloud.js#L219) · [Voice fallback](https://github.com/pad29/music-garden/blob/49b065a/js/playback.js#L12) · [Settings writer](https://github.com/pad29/music-garden/blob/49b065a/js/persistence.js#L31) · [Historical select assignment](https://github.com/pad29/music-garden/blob/be32387/index.html#L1430) · [Historical writer](https://github.com/pad29/music-garden/blob/be32387/index.html#L1412)

2. **Medium — A whitespace-only companion type still skips the starter picker.** An Intro row with `companion: {type: " "}` passes the new empty-string check. `regionFriend` finds no starter, `syncCompanion` hides the card, and the truthy companion record makes the next signed-out boot skip the picker. Refuse a type consisting entirely of whitespace at `companion.type`. The picker’s historical keys contain no blank name, and a retired ID such as `"retired-friend"` can retain its accepted behavior. [Restore guard](https://github.com/pad29/music-garden/blob/49b065a/js/cloud.js#L71) · [Companion lookup](https://github.com/pad29/music-garden/blob/49b065a/js/level-engine.js#L301) · [Card visibility](https://github.com/pad29/music-garden/blob/49b065a/js/level-engine.js#L313) · [Boot decision](https://github.com/pad29/music-garden/blob/49b065a/js/boot.js#L147)

**Round 4’s three reported cases are closed.** Non-record mixers, sub-percent gains such as `0.004`, and the exact empty companion type reach the failed-load return before storage or write enablement. The 29% control exercises the real mixer handlers and checks the resulting PUT. I found no historical game control that produced a value newly refused between `a54c79b` and `49b065a`, no additional restore-time throw, and no runtime regression introduced by that delta. Findings 1 and 2 are remaining paths through the guard. This was a read-only source and history review. I did not run PR code, tests, or a live sign-in. [Mixer rules](https://github.com/pad29/music-garden/blob/49b065a/js/cloud.js#L90) · [Failed-load return](https://github.com/pad29/music-garden/blob/49b065a/js/cloud.js#L277) · [29% round-trip test](https://github.com/pad29/music-garden/blob/49b065a/tests/cloud-sync.test.mjs#L421)

## Missing tests

1. Start Home on marimba and submit an otherwise valid row with an explicit `settings.voice: ""`. Require a successful load with music box selected. Toggle only read-aloud and assert `musicbox` in both local storage and the PUT body.
2. Seed and persist a device garden with Sprout chosen and drums muted. Submit `{type: ""}` and `{type: " "}` separately through Home. Require the `companion.type` diagnostic, unchanged device bytes and live starter, the full resting-load message, and only the GET after toggling read-aloud. The current Home fixture seeds a level and live controls but never gives the device a starter to preserve. [Home fixture](https://github.com/pad29/music-garden/blob/49b065a/tests/garden-card.test.mjs#L759)

**Verdict: Changes requested on `49b065a`.**

</details>

### My answers (round 5) — not built: a sixth round is the owner's decision
1. **Medium, an explicit empty voice — real, but proposed for TUN-129, not here.** GPT is right that the original
   game could save `""`, so the row must stay loadable. Its fix applies a default (the music box) to a valid legacy
   row: a change to how settings are applied, which is TUN-129's question, not a field the restore can't use.
2. **Medium, a whitespace-only companion name — agreed:** refuse a type that is blank after trimming; no game
   version wrote one. Missing test 2 agreed (Home's fixture should seed a device starter, so its preservation shows).

## Owner's decisions (continued)
6. *Review 5 is not clean: a sixth round, stop here, or a design review?* — **A: fix both here, then a sixth
   review** (D11): the owner, relayed by the coordinator, 2026-12-13, about 7:50 PM PT. I had proposed TUN-129 for
   finding 1 (the empty voice); the owner chose to fix it here. Earlier options as asked (D11): Options: (A) a sixth
   round, fixing both (~30 min plus the round); (B) stop: take `49b065a`, merge `origin/main`, re-run, hand off In
   Review, file finding 2 as a small Backlog ticket and add finding 1 to TUN-129 (recommended); (C) a design review
   of the settings and companion contract (M).

### Round 5 fix (D11: A)
1. **The empty voice:** `applyProgress` now applies any saved voice string, so an explicitly empty one goes
   through `setVoice`'s existing music-box fallback; the row keeps loading. (I had proposed TUN-129 for it; the
   owner chose to fix it here.) `boot.js`'s own read of a stored voice is unchanged.
2. **A blank starter name:** a companion `type` that is blank after trimming is refused at `companion.type`.
**Tests:** GPT's two missing tests — Home on the marimba loads a garden saved with `voice: ""`, selects the music
box, and toggling read-aloud stores and sends `musicbox`; Home's refused rows now run over a device with its own
starter (Sprout) and drums muted, keep that starter, and for the starter rows the console names
`companion.type` (rows `{type: ""}`, `{type: " "}`). The table adds a spaces and a tab name, and an empty voice as
restorable. Mutation audit: 3 more (the empty voice skipped again, a blank name passing, an empty voice
refused), all killed.

## PR review round 6 (`gpt-6.2-astra`, `ask.sh`, on `2e80b36`) — changes requested
<details><summary>GPT's review, verbatim</summary>

1. **Medium — An open mixer can overwrite two restored gains when the player changes only one.** On a signed-in reload, open the mixer while the progress GET is pending. Suppose the device shows Melody and Drums at 100%, and the cloud row holds 29% and 50%. `applyProgress` updates `mix` and the audio buses, but the open sliders still show 100%. Moving only Band to 80% makes `onMixSlide` read all three sliders and PUT `{voice: 1, band: 0.8, drums: 1}`. This predates the round‑6 delta and is a remaining half-restore of a valid row. Refresh the open mixer’s sliders and labels when applying the saved mix. [js/boot.js:146](https://github.com/pad29/music-garden/blob/2e80b36/js/boot.js#L146) · [js/cloud.js:222](https://github.com/pad29/music-garden/blob/2e80b36/js/cloud.js#L222) · [js/save-share.js:288–293](https://github.com/pad29/music-garden/blob/2e80b36/js/save-share.js#L288-L293)

2. **Low — The refusal test persists Sprout before it mutes the drums.** The byte-for-byte comparison therefore covers a save containing Sprout, but the saved bytes never contained the mute that the test was asked to preserve. The assertion after toggling read-aloud checks a fresh settings save made from the live controls. [tests/garden-card.test.mjs:759–764](https://github.com/pad29/music-garden/blob/2e80b36/tests/garden-card.test.mjs#L759-L764) · [js/persistence.js:30–32](https://github.com/pad29/music-garden/blob/2e80b36/js/persistence.js#L30-L32)

**Both round‑5 runtime findings are closed.** An explicit empty voice reaches `setVoice`, selects `musicbox`, and the Home test checks `musicbox` in both storage and the later PUT. Empty and whitespace-only companion types return `companion.type` before storage or write enablement. I found no historical picker that wrote a newly refused name, no additional restore-time throw, and no runtime regression introduced by `2d99a08`. This was a read-only source and history review. I did not execute the PR, tests, or a live sign-in. [Voice reader](https://github.com/pad29/music-garden/blob/2e80b36/js/cloud.js#L221) · [Voice fallback](https://github.com/pad29/music-garden/blob/2e80b36/js/playback.js#L12-L14) · [Home voice test](https://github.com/pad29/music-garden/blob/2e80b36/tests/garden-card.test.mjs#L804-L820) · [Companion guard](https://github.com/pad29/music-garden/blob/2e80b36/js/cloud.js#L71) · [Failed-load return](https://github.com/pad29/music-garden/blob/2e80b36/js/cloud.js#L278-L281) · [Historical picker and writer](https://github.com/pad29/music-garden/blob/be32387/index.html#L1294-L1299)

## Missing tests

1. Hold the signed-in boot GET, open the mixer at 100% on all buses, then release a row with gains `{voice: 0.29, band: 1, drums: 0.5}`. Without closing the mixer, assert that the Melody and Drums sliders and labels show 29% and 50%. Move only Band to 80% and require `{voice: 0.29, band: 0.8, drums: 0.5}` in live state, storage, and the PUT. The existing test opens the mixer after the pull completes. [tests/cloud-sync.test.mjs:424–443](https://github.com/pad29/music-garden/blob/2e80b36/tests/cloud-sync.test.mjs#L424-L443)
2. For each of `{type: ""}` and `{type: " "}`, persist Sprout and the muted drums together. Assert `companion.type === "sprout"` and `settings.mix.drums === 0` in `mg_progress` **before** capturing the bytes. Keep the existing diagnostic, unchanged-byte, live-state, full-panel-message, and GET-only assertions. [tests/garden-card.test.mjs:755–800](https://github.com/pad29/music-garden/blob/2e80b36/tests/garden-card.test.mjs#L755-L800)

**Verdict: Changes requested on `2e80b36`.**

</details>

### My answers (round 6) — not built: a seventh review is the owner's decision
1. **Medium, a mixer left open during a signed-in reload — real, proposed as its own ticket.** GPT says it predates
   this PR and concerns a valid garden: not a field the restore can't use, but the same class as TUN-164 (a valid
   load leaving the previous garden's state live). The fix is small (refresh an open mixer when the saved mix is
   applied).
2. **Low, the refusal test saves the starter before muting the drums — agreed.** The byte-for-byte check never
   covered the mute; a test-only fix.

## Owner's decisions (continued)
7. *Review 6 is not clean: a seventh review, stop here, or a design review?* — **A: fix both here, then a seventh
   review** (D13): the owner, relayed by the coordinator, 2026-12-13, about 8:35 PM PT. I had proposed a separate
   ticket for finding 1; the owner chose to fix it here. Options as asked (D13): Options: (A) a
   seventh review, fixing both (~25 min plus the round); (B) stop: hand off In Review on `2e80b36`, file finding 1
   as a Backlog ticket, and leave finding 2 for it or add a test-only commit (recommended); (C) a design review.

### Round 6 fix (D13: A)
1. **A mixer left open during a load:** `applyProgress` now refreshes the mixer's sliders and labels after
   applying the saved mix (`syncMixSliders`), so an open mixer shows the loaded gains and moving one slider keeps
   the other two. (I had proposed its own ticket; the owner chose to fix it here.)
2. **The fixture's order:** Home's refused-row test now saves the device's starter and muted drums together
   (`saveUserSettings`) and asserts both in `mg_progress` before taking the byte snapshot.
**Tests:** GPT's missing test 1 — boot's load held, the mixer opened at 100% on every bus, a garden with 29%, 100%
and 50% released: the open sliders and labels show 29% and 50%, and moving only the band slider to 80% gives
29%, 80% and 50% live, stored and sent (it fails without the fix); missing test 2 as above. Syntax OK; suite
1,624 pass, 0 fail, 5 skipped.

## PR review round 7 (`gpt-6.2-astra`, `ask.sh`, on `bf90d32`) — changes requested
<details><summary>GPT's review, verbatim</summary>

1. **Medium — The new mixer refresh can interrupt a valid restore.** On a signed-in reload, suppose the device has a damaged Melody gain whose numeric conversion throws. Boot copies that gain into `mix`. A valid cloud garden with `settings: {voice: "piano", tempo: 96}` supplies no replacement mix. With audio still uninitialized, `applyMix()` returns, but the new `syncMixSliders()` converts the device gain even while the mixer is closed. It throws **after** the cloud row is stored and writes are enabled, **before** the loaded level appears. Refresh the sliders when a saved mix is applied. This regression is new in `bf90d32`. [js/boot.js:28](https://github.com/pad29/music-garden/blob/bf90d32/js/boot.js#L28) · [js/audio.js:5](https://github.com/pad29/music-garden/blob/bf90d32/js/audio.js#L5) · [js/cloud.js:222–229](https://github.com/pad29/music-garden/blob/bf90d32/js/cloud.js#L222-L229) · [js/save-share.js:288](https://github.com/pad29/music-garden/blob/bf90d32/js/save-share.js#L288) · [js/cloud.js:283–291](https://github.com/pad29/music-garden/blob/bf90d32/js/cloud.js#L283-L291)

2. **Medium — An open Home map can save the device’s old resume level over the loaded one.** During the signed-in boot GET, open Home and select Garden Basics with `intro.level` at `1`. Its **Continue** button captures the device’s package record. Release a valid cloud row with `intro.level` at `3`. `applyProgress` refreshes Home’s quest card but leaves the selected map action in place. Pressing **Continue** opens index `1`, and `renderLevel()` saves that index into the loaded garden and queues a PUT. Refresh the open map and invalidate its old action when the cloud garden is applied. This path predates round 7. [js/home.js:297–308](https://github.com/pad29/music-garden/blob/bf90d32/js/home.js#L297-L308) · [js/cloud.js:229–231](https://github.com/pad29/music-garden/blob/bf90d32/js/cloud.js#L229-L231) · [js/home.js:64–70](https://github.com/pad29/music-garden/blob/bf90d32/js/home.js#L64-L70) · [js/persistence.js:40–47](https://github.com/pad29/music-garden/blob/bf90d32/js/persistence.js#L40-L47)

3. **Low — The mixer test opens the mixer before the GET starts.** `holdBoot` suspends the first Cognito session lookup. The GET receives an immediate answer after `releaseBoot()`. The test detects stale sliders across a load, but a refresh performed only before dispatching the GET could pass it and still fail for a player who opens the mixer while the request is outstanding. [tests/cloud-sync.test.mjs:179–195](https://github.com/pad29/music-garden/blob/bf90d32/tests/cloud-sync.test.mjs#L179-L195) · [tests/cloud-sync.test.mjs:448–455](https://github.com/pad29/music-garden/blob/bf90d32/tests/cloud-sync.test.mjs#L448-L455)

**Both round‑6 findings are closed for their reported cases.** Applying saved gains now updates all three sliders and labels before a Band edit reads them. For both blank companion types, Home’s test now verifies Sprout and muted drums in `mg_progress` before capturing the bytes, then checks the full resting message and GET-only traffic after later saves. I found no value an older game writer actually produced that this change newly refuses. This was a read-only source and history review. I did not run the suite or a live sign-in. [Mixer reader](https://github.com/pad29/music-garden/blob/bf90d32/js/save-share.js#L285-L293) · [Device fixture](https://github.com/pad29/music-garden/blob/bf90d32/tests/garden-card.test.mjs#L748-L766) · [Refusal assertions](https://github.com/pad29/music-garden/blob/bf90d32/tests/garden-card.test.mjs#L782-L803)

## Missing tests

1. Boot with the existing `THROWS` fixture as the device’s Melody gain, audio uninitialized, and the mixer closed. Return a valid cloud row with an explicit voice and tempo, no `mix` field, and a different level. Require that level on screen and the successful-load message.
2. Hold the boot GET, open the real Home map, and select Garden Basics at device index `1`. Release cloud index `3`. Without closing Home, continue from the map and require index `3` on screen, in `mg_progress`, and in the PUT.
3. In the mixer test, defer the GET response itself. Assert that the GET is recorded and `cloudSync` is `"loading"` before opening the mixer. Then release the row and keep the existing slider, label, live-state, storage, and PUT assertions.

**Verdict: Changes requested on `bf90d32`.**

</details>

### My answers (round 7) — not built: an eighth review is the owner's decision
1. **Medium, the mixer refresh can interrupt a valid restore — agreed: a regression my round-6 fix introduced.** The
   refresh runs on every load, even when the loaded garden saves no mix. The fix is to refresh only when a saved
   mix is applied. **`bf90d32` should not be merged as it is.**
2. **Medium, an open Home map keeps the device's old Continue — real, pre-existing, and already Backlog TUN-158**
   ("Don't let a cloud load leave the old garden's rewards or map choices live", from TUN-139's GPT finding 6).
   Proposed: leave it to TUN-158.
3. **Low, the mixer test opens the mixer before the GET is sent — agreed;** test-only (defer the GET response
   itself, assert the GET recorded and `cloudSync` "loading" before opening the mixer).

## Owner's decisions (continued)
8. *Review 7 is not clean: an eighth review, revert the round-6 mixer change, or wait?* — **A: fix 1 and 3 here,
   leave 2 to TUN-158, and an eighth review tonight** (D15): the owner, relayed by the coordinator, 2026-12-13,
   about 9:00 PM PT. Options as asked: (A) an eighth review, with 1 and 3 fixed here and 2 left to
   TUN-158 (recommended); (B) without another review, revert the round-6 mixer refresh (the code returns to the
   `2e80b36` code round 6 reviewed), keep the fixture fix, file the open-mixer issue, and hand off; (C) leave the PR
   at `bf90d32` until decided — not to be merged as it is.

### Round 7 fix (D15: A)
1. **The regression:** `applyProgress` refreshes the mixer (`syncMixSliders`) only inside the branch that applies a
   saved mix. A garden with no saved mix leaves the mixer alone; it already shows this device's mix.
2. **An open Home map:** left to TUN-158, by the owner's decision.
3. **The mixer test's timing:** the test now holds the load's own GET and asserts it is out (`cloudSync`
   "loading") before opening the mixer, then releases it.
**Tests:** GPT's missing test 1 — a device whose stored melody gain can't be converted loads a garden with no saved
mix: the loaded level is on screen and the panel says "loaded from cloud" (it fails with the round-6 refresh
put back); missing test 3 as above; missing test 2 is TUN-158's.
Syntax OK; suite 1,625 pass, 0 fail, 5 skipped.

## PR review round 8 (`gpt-6.2-astra`, `ask.sh`, on `c3f4326`) — changes requested
<details><summary>GPT's review, verbatim</summary>

1. **Medium — A valid cloud garden can still be stored without reaching the screen.** Round‑7 finding 1 is closed for its reported case: with audio uninitialized and no cloud `mix`, the restore skips the sliders and reaches the loaded level. One path remains. Start the same signed-in reload with the device’s damaged Melody gain and click a grid cell while the GET is pending. `initAudio()` creates `actx` and `voiceBus` before the gain conversion throws, leaving both set. When the valid row arrives, `applyProgress()` skips `syncMixSliders()` but still calls `applyMix()`. The same conversion throws again. By then the cloud row is in `mg_progress` and writes are enabled, but the device’s old level is still on screen. A later package save can write that old level into the loaded row and queue a PUT. Move `applyMix()` inside the saved-mix branch too. This unconditional audio call predates the PR. [Grid action](https://github.com/pad29/music-garden/blob/c3f4326/js/editing.js#L146-L150) · [Audio initialization and gain reader](https://github.com/pad29/music-garden/blob/c3f4326/js/audio.js#L5-L35) · [Restore call](https://github.com/pad29/music-garden/blob/c3f4326/js/cloud.js#L221-L231) · [Write enablement and storage](https://github.com/pad29/music-garden/blob/c3f4326/js/cloud.js#L284-L292) · [Package save](https://github.com/pad29/music-garden/blob/c3f4326/js/persistence.js#L40-L47) · [Pre-PR call](https://github.com/pad29/music-garden/blob/7dd81e1/js/cloud.js#L167)

Round‑7 finding 3 is closed. The test records the GET and asserts `"loading"` before opening the mixer, then releases the response and checks the sliders, labels, live gains, storage, and PUT. Finding 2 remains with TUN‑158 under D15. I found no historical game-written value newly refused and no regression introduced by the round‑8 delta. This was a read-only source and history review. I did not run the suite or perform a live sign-in. [Deferred-GET test](https://github.com/pad29/music-garden/blob/c3f4326/tests/cloud-sync.test.mjs#L443-L464) · [Closed-mixer regression test](https://github.com/pad29/music-garden/blob/c3f4326/tests/cloud-sync.test.mjs#L467-L477)

## Missing tests

1. Hold the boot GET with device level `1` and `THROWS` as the stored Melody gain. Exercise the grid action and capture its initialization error. Release a valid cloud row at level `3` with voice and tempo but no `mix`. Require the rendered level title to show level 4, the panel to say “loaded from cloud,” and a subsequent package save to retain index `3` in both `mg_progress` and the PUT.

**Verdict: Changes requested on `c3f4326`.**

</details>

### My answer (round 8) — not built: a ninth review is the owner's decision
1. **Medium, `applyMix()` runs on every load — real, pre-existing (GPT says so).** It needs a damaged gain already
   in this device's own save, a grid tap during the load (which starts the audio), and a loaded garden with no mix.
   The fix is one line (`applyMix()` inside the saved-mix branch). It is not about a cloud garden the restore can't
   use; proposed as a Backlog ticket.

## Owner's decisions (continued)
9. *Review 8 is not clean: a ninth review, or hand off with the finding filed?* — **A: the one-line fix and a ninth
   review tonight, the last** (D16): the owner, relayed by the coordinator, 2026-12-13, about 9:10 PM PT. Options as
   asked: (A) a ninth
   review, with the one-line fix and GPT's test; (B) hand off `c3f4326` In Review and file the finding to Backlog
   (recommended); (C) wait.

### Round 8 fix (D16: A)
`applyProgress` applies the mix to the audio (`applyMix`) only inside the branch that applies a saved mix, as the
mixer refresh already was: a garden with no mix of its own keeps this device's, already applied, and a gain this
device can't use is never met during a load. **Test:** GPT's missing test — a held load, a device at level 1 whose
stored melody gain can't be used, the audio started during the load and failing on that gain, a cloud garden at
level 3 with no mix: level 3 on screen, "loaded from cloud", and a later package save keeps level 3 stored and sent
(it fails without the fix). Syntax OK; suite 1,626 pass, 0 fail, 5 skipped.

## PR review round 9 (`gpt-6.2-astra`, `ask.sh`, on `05b4d51`) — changes requested (High)
<details><summary>GPT's review, verbatim</summary>

**The round‑8 runtime finding is closed on `05b4d51`.** With the GET pending and audio initialization already interrupted, a cloud row without `mix` now skips both gain readers and reaches `restoreLastPackage()` and `renderLevel()`. I found no regression introduced by moving `applyMix()` inside that branch. [js/cloud.js:221–234](https://github.com/pad29/music-garden/blob/05b4d51/js/cloud.js#L221-L234)

1. **High — A settings save can make a previously loadable cloud garden unrestorable on every device.** Start with Melody gain `0.004` in this device’s stored mix. Load a valid cloud garden with piano, tempo `96`, and no `mix`, then toggle read-aloud. `saveUserSettings()` copies the retained `0.004` into the outgoing garden. The backend accepts that gain and replaces the cloud row. On the next GET, `gainOk()` refuses the exact value this client just uploaded. The player has gone from “loaded from cloud” to a garden every device refuses. Check the outgoing settings before replacing the cloud copy. This failure depends on a damaged device value. I found no historical slider that *generated* `0.004`, but the pre-PR settings writer also copied a retained gain verbatim. [Boot reader](https://github.com/pad29/music-garden/blob/05b4d51/js/boot.js#L28) · [Settings writer](https://github.com/pad29/music-garden/blob/05b4d51/js/persistence.js#L30-L32) · [Backend acceptance](https://github.com/pad29/music-garden/blob/05b4d51/backend/src/validate.mjs#L219-L223) · [Load refusal](https://github.com/pad29/music-garden/blob/05b4d51/js/cloud.js#L49-L54) · [Historical writer](https://github.com/pad29/music-garden/blob/7dd81e1/js/persistence.js#L30-L32)

2. **Medium — A restored level’s opening melody can still throw on the damaged device gain.** Start the signed-in boot GET with `THROWS` as the device’s Melody gain and audio untouched. While it is pending, enter Garden Basics from Home at device index `1`. That entry enables opening melodies. Now return a valid cloud row for *Answer the Garden* with no `mix`. The level renders and the panel reports success. Its 350 ms opening timer then calls `initAudio()`, which reads the damaged gain and throws before creating `reverb`. Later notes reuse the incomplete context and try to connect to the missing node. This audio defect predates the delta, but here the loaded stage itself triggers it. A damaged device gain must not leave audio initialization half-finished. [Package entry](https://github.com/pad29/music-garden/blob/05b4d51/js/home.js#L64-L70) · [Loaded stage](https://github.com/pad29/music-garden/blob/05b4d51/js/packages.js#L79-L85) · [Opening timer and reader](https://github.com/pad29/music-garden/blob/05b4d51/js/level-engine.js#L31-L43) · [Audio initialization](https://github.com/pad29/music-garden/blob/05b4d51/js/audio.js#L5-L35) · [Note playback](https://github.com/pad29/music-garden/blob/05b4d51/js/audio.js#L151-L152)

3. **Low — The round‑9 test can pass with the device’s old level title still on screen.** It calls `initAudio()` directly and asserts `levelIdx === 3`. `setPlayScope()` assigns that index before `renderStage()` writes the title. If the cloud restore skipped `renderLevel()`, the panel, explicit package save, storage, and PUT assertions could all pass while the title still showed level 2. The requested screen assertion remains missing. [tests/cloud-sync.test.mjs:489–498](https://github.com/pad29/music-garden/blob/05b4d51/tests/cloud-sync.test.mjs#L489-L498) · [Index assignment](https://github.com/pad29/music-garden/blob/05b4d51/js/play-scope.js#L28) · [Title writer](https://github.com/pad29/music-garden/blob/05b4d51/js/level-engine.js#L133-L137)

## Missing tests

1. Seed device Melody at `0.004`, load a valid row with no `mix`, and toggle read-aloud. Pass every emitted PUT through the real backend validator and use the last accepted body as a fresh device’s GET response. Require the cloud garden to remain loadable.
2. Hold the boot GET with `THROWS` and audio uninitialized. Enter device index `1` from Home, release *Answer the Garden* with no `mix`, and fire its opening timer. Require the opening and a subsequent grid note to complete with a usable audio graph.
3. In the round‑9 test, exercise `cellClick()` while the GET is outstanding and capture its initialization error. Supply a `levelTitle` element that retains `innerHTML`. Require the title to change from `Level 2/` to `Level 4/` before the explicit package save. Keep the panel, storage, and PUT assertions.

This was a read-only source and history review. I found no newly refused value generated by the historical controls. The suite results are the author’s reported run. Live sign-in remains unverified.

**Verdict: Changes requested on `05b4d51`.**

</details>

### My answers (round 9) — not built: the ninth review was the last tonight
1. **High, a settings save can make a loadable garden unrestorable on every device — agreed; this PR causes it.**
   Round 4's whole-percent gain rule (D10) refuses on load a gain the client itself still saves and the server
   accepts; a device can hold one from an old cloud row it pulled before this PR. Proposed fix: drop the
   whole-percent refusal and keep any number from 0 to 2, so the client never refuses what it uploads. Round 4's
   Medium (a sub-percent gain becomes 0 when another slider moves) then reopens, as its own Backlog ticket.
   **`05b4d51` must not be merged as it is.**
2. **Medium, a damaged device gain leaves the audio setup half-finished — real, pre-existing, device-side:**
   proposed as a Backlog ticket (with review 8's device-gain finding).
3. **Low, the round-9 test asserts the level index, not the title — agreed;** test-only.

## Owner's decisions (continued)
10. *Review 9 found a High: fix it now unreviewed, stop for tonight and fix with a tenth review tomorrow, or a
    design review?* — **A: stop tonight; restart from a GPT design review of the mixer-volume rule** (D17): the
    owner, relayed by the coordinator, 2026-12-13, about 9:40 PM PT — "Run the GPT design review of the volume rule
    first, keep #239 as a draft, and nothing merges tonight." Options as asked (D17): Recommended: stop for tonight; tomorrow, the fix for 1 and 3 and a tenth review.

## Design (Claude) — one volume rule across load, writes and server (D17: A; not built)

**The invariant.** The game never refuses on load what it can itself upload, and, as far as the client can make it
so, never refuses what the server has already accepted and stored. In sets: *what the game can upload* ⊆ *what the
server accepts* (the server is the gate), and *what the game can upload* ⊆ *what the load accepts* (no lockout by
the game's own hand).

**The facts the rule must account for** (source, `05b4d51`):
- **Server** (`checkProgress`, `backend/src/validate.mjs`): `settings.mix` a record of `voice`/`band`/`drums`, each a
  finite number from 0 to 2; `settings.tempo` a finite number from 40 to 180 (fractions accepted).
- **Load** (`restoreProblem`, `js/cloud.js`, this PR): a gain must be a whole percent from 0 to 2 (`gainOk`); a tempo a
  whole number from 40 to 180 or a string of one. These two "can the control show it" rules (round 2 for the tempo,
  round 4 for the gains) are **the only places where the server accepts what the load refuses**. Every other field
  the load checks is refused by the server at least as strictly (verified field by field against `checkProgress`).
- **Writes — two paths, one sink.** (1) `saveUserSettings` (`js/persistence.js`) writes the *live* controls:
  `mix:mix` (the live object, verbatim), `tempo:playerTempo()` (the range input's value, always a whole number:
  the control quantises). (2) Every other save — package progress, greetings, instruments — goes through
  `commitProgress`, which sends `progress.settings` **as stored**, without reading a control. Both reach the cloud
  only through `cloudPush`, which sends `cloudCopy(progress)`.
- **Where a device's values come from.** The sliders (`onMixSlide`: slider value / 100, whole percent), Reset (1),
  a cloud load (now checked by the load rule), and **this device's own stored save**, which boot copies unchecked
  (`mix=Object.assign(mix, progress.settings.mix)`, `js/boot.js`). A device that pulled an old row before this PR
  holds whatever that row held — a sub-percent gain, a fractional tempo, or a gain that isn't a number at all.
- **Old cloud rows.** Any row the server accepted before this PR may hold a sub-percent gain or a fractional tempo;
  this PR's load refuses it on every device, and no client can repair it (the load never applies it).
- **The mixer** (`js/save-share.js`): `syncMixSliders` shows each gain rounded to a whole percent; `onMixSlide`
  reads **all three** sliders back on any move — so an untouched sub-percent gain becomes its rounded value (round
  4's Medium: 0.004 becomes 0).
- **Audio** (`js/audio.js`): `initAudio` creates the context and buses, then `applyMix`; a gain whose conversion
  throws stops it halfway, before the reverb (round 9's Medium); later notes then reach missing nodes.

**Candidate directions** (presented without a preference):
- **D1 — The load accepts what the server accepts, for these two fields.** `gainOk` becomes "a finite number from 0
  to 2" and the tempo "a finite number from 40 to 180" (or older saves' string of one), as `checkProgress`. The
  load still refuses what the restore can't use (non-numbers, out of range). Old rows load again. A sub-percent gain
  plays as stored; a fractional tempo plays at the slider's nearest step (round 2's High: the garden says 96.5,
  the slider plays 97, and a later settings save writes 97). Round 4's Medium is closed in the mixer: `onMixSlide`
  updates only the slider that moved, so an untouched gain keeps its exact value.
- **D2 — Check the outgoing copy before replacing the cloud copy** (GPT's round-9 suggestion). Keep the load's
  representability rules; in `cloudPush` (the single sink, both write paths), run `restoreProblem` on
  `cloudCopy(progress)` before sending. When it fails: (D2a) send nothing — the device keeps its garden, the cloud
  copy stays, and the panel must say something true (it isn't the cloud resting); or (D2b) normalise the outgoing
  copy (round a gain to a whole percent, a tempo to a whole number) and send that. Old rows stay refused.
- **D3 — The device holds only values its controls can show.** Quantise at the device: when boot reads its own save
  and when a load is applied, round each gain to a whole percent and the tempo to a whole number (a value that isn't
  a usable number becomes the default). Keep the load's representability rules. Uploads are then representable by
  construction; D2's check can stay as a safety net. Old rows stay refused unless the load also quantises (which is
  normalising a cloud field — what the ticket's constraint argues against).
- **D4 — The server refuses what the load refuses.** `checkProgress` requires whole-percent gains and whole-number
  tempos. A device's bad upload is then refused by the server (the cloud copy stays; the device's saves fail until
  its values change). **A backend change and deploy: the owner's decision; no agent deploys.** Old stored rows are
  unchanged and stay refused by the load.

**Common to every direction:**
- **A damaged value already on the device** (not a finite number from 0 to 2): the audio must not stop halfway.
  Either boot treats such a gain as the default when it reads the device's save (repairing the device's own copy,
  which the server would refuse to take anyway), or `applyMix` applies the default for an unusable gain without
  changing the stored value. Either way `initAudio` completes.
- **Round 4's Medium** (an untouched sub-percent gain becomes 0 when another slider moves): `onMixSlide` updates only
  the moved slider's gain (under D1 this is the whole fix; under D3 there is no sub-percent gain left to lose).
- **A test of the invariant itself:** every outgoing `cloudCopy` the tests produce (settings saves, package saves,
  mixer moves, Reset, over devices seeded with odd stored values) is passed through the real `checkProgress`; each
  body it accepts must pass `loadableProgress`.

**Open questions for the owner** (with GPT's review, below): which direction; whether a device's own damaged gain
may be repaired at boot; whether a fractional tempo may play at the slider's step (D1) or must be refused (D2–D4);
and, for D4, whether to change and deploy the backend.

### Design review (`gpt-6.2-astra`, `ask.sh`, read-only, on draft `d6cb870` / code `05b4d51`) — changes requested
<details><summary>GPT's design review, verbatim</summary>

**Changes requested. Keep #239 in draft.** I would accept finite mixer gains from `0` through `2` and preserve each gain until the player edits that bus or presses Reset. I would keep the whole-BPM cloud-load rule and block an outgoing fractional tempo at `cloudPush`. The distinction follows the code. The mixer already has an exact saved value independent of its slider. Playback takes its tempo directly from the stepped slider.

## Findings

1. **High — D1 restores volume correctly but reintroduces the round-2 tempo overwrite.** With saved Melody `0.004`, the audio bus uses the gain even though the slider displays `0%`. Updating only Band can preserve Melody exactly in the following save. With saved tempo `96.5`, the range input takes `97`, `stepDur()` plays at `97`, and changing only read-aloud saves `97` back to the account. D1 therefore passes its proposed loadability test while changing the player’s garden. Require two properties for these settings: every successful PUT from this client can be loaded on a fresh device, and an unrelated edit preserves an explicitly saved, supported value. `playerTempo()` also has a loan branch. Its ordinary source and the value captured for a loan both come from the dial. That qualification requires no change to TUN-164. [Mixer and Reset](https://github.com/pad29/music-garden/blob/05b4d51/js/save-share.js#L285) · [Audio gains](https://github.com/pad29/music-garden/blob/05b4d51/js/audio.js#L4) · [Tempo input](https://github.com/pad29/music-garden/blob/05b4d51/index.html#L725) · [Playback duration](https://github.com/pad29/music-garden/blob/05b4d51/js/playback.js#L103) · [Settings snapshot](https://github.com/pad29/music-garden/blob/05b4d51/js/persistence.js#L30) · [Loan capture](https://github.com/pad29/music-garden/blob/05b4d51/js/famous.js#L264)

2. **High — The design omits the first upload, where D3 can fail before the player touches a control.** `saveUserSettings()` replaces `progress.settings` and calls `commitProgress()`. Package, greeting and instrument saves commit the existing in-memory settings. There is also a direct `cloudPush()` on sign-up and after a GET returns explicit `null`. Seed a guest with tempo `96.5`. Boot sets the dial to `97` but leaves `progress.settings.tempo` at `96.5`. The first upload can store `96.5` immediately. The same distinction applies to a gain repaired only in live `mix`. `cloudPush` really is the single network sink. Any outgoing guard belongs after its asynchronous account/readiness checks, on the same snapshot that will be serialized. The backend README’s claim that the game never saves `96.5` is false for this pass-through path. [Boot assignments](https://github.com/pad29/music-garden/blob/05b4d51/js/boot.js#L25) · [Commit and settings writers](https://github.com/pad29/music-garden/blob/05b4d51/js/persistence.js#L19) · [PUT body](https://github.com/pad29/music-garden/blob/05b4d51/js/cloud.js#L169) · [Direct first upload](https://github.com/pad29/music-garden/blob/05b4d51/js/cloud.js#L295) · [Backend README](https://github.com/pad29/music-garden/blob/05b4d51/backend/README.md#L503)

3. **Medium — “Only gains and tempo” is correct for rows accepted by today’s `checkProgress`. It is false for rows the server can already hold.** Before TUN-83, the progress handler could store a parsed request without field validation. Today’s GET still reads old rows without running `checkProgress`, removing the top-level player name. A historical row can therefore contain `packages.intro.level: 0.5`, `companion: {}`, or `metRegions: {}`. TUN-159 **requires** refusal for those rows. There is no evidence here about their prevalence in production. Likewise, a nonnumeric device gain could come from a pre-validator row or damaged local storage. Today’s validator could never have accepted it. [Historical PUT](https://github.com/pad29/music-garden/blob/be32387/backend/src/progress.mjs#L21) · [Current GET and PUT](https://github.com/pad29/music-garden/blob/05b4d51/backend/src/progress-api.mjs#L25) · [Load checks](https://github.com/pad29/music-garden/blob/05b4d51/js/cloud.js#L49)

   | Fields checked on load | Writer and current-server comparison |
   |---|---|
   | Root, `packages`, own `__proto__`, package IDs and records, `current` | Initialization and package saves create records and write the active package ID. The server requires records, known IDs and allowed keys. Its accepted values pass the load checks, including `studio`, which follows the existing Intro resume fallback. [Initialization](https://github.com/pad29/music-garden/blob/05b4d51/js/persistence.js#L6) · [Resume](https://github.com/pad29/music-garden/blob/05b4d51/js/play-scope.js#L87) · [Validator](https://github.com/pad29/music-garden/blob/05b4d51/backend/src/validate.mjs#L185) |
   | `level`, `maxLevel`, `done`, `completed`, package `toolbox` | Package saves write indices, completion writes counts, and the dev unlock writes the same types. The server requires integers `0–200` and a boolean. It caps each tool’s pitch list at eight, well below the load refusal above 128 for a tool the client would retain. [Package save](https://github.com/pad29/music-garden/blob/05b4d51/js/persistence.js#L40) · [Completion](https://github.com/pad29/music-garden/blob/05b4d51/js/level-engine.js#L217) · [Dev unlock](https://github.com/pad29/music-garden/blob/05b4d51/js/boot.js#L79) · [Validator](https://github.com/pad29/music-garden/blob/05b4d51/backend/src/validate.mjs#L182) |
   | `companion.type`, `metRegions`, `colors`, `instruments` | The picker writes a catalog key, greeting appends a region, the color package writes `["F","B"]`, and migration, discovery and dev relock write instrument lists. All server-accepted names satisfy the load checks. [Picker and greeting](https://github.com/pad29/music-garden/blob/05b4d51/js/level-engine.js#L335) · [Colors](https://github.com/pad29/music-garden/blob/05b4d51/js/persistence.js#L45) · [Instrument writers](https://github.com/pad29/music-garden/blob/05b4d51/js/playback.js#L45) · [Dev relock](https://github.com/pad29/music-garden/blob/05b4d51/js/boot.js#L102) · [Validator](https://github.com/pad29/music-garden/blob/05b4d51/backend/src/validate.mjs#L229) |
   | `settings`, `voice`, `mix`, its three gains, `tempo` | The settings action writes a record with the selected voice, live mix and player tempo. Other uploads can carry stored settings verbatim. The server’s allowed containers and voices, including `""`, pass the load guard. The two differences in the server-to-load direction are **numeric sub-percent gains and numeric fractional BPM**. Legacy integer tempo strings go the other direction. Click and speak retain TUN-12’s fallbacks. [Settings writer](https://github.com/pad29/music-garden/blob/05b4d51/js/persistence.js#L30) · [Load rules](https://github.com/pad29/music-garden/blob/05b4d51/js/cloud.js#L77) · [Validator](https://github.com/pad29/music-garden/blob/05b4d51/backend/src/validate.mjs#L213) |

4. **Medium — An `applyMix()`-only fallback leaves the mixer broken on the damaged device.** Opening the mixer calls `syncMixSliders()` first. Its multiplication can throw on the same stored `{toString: 0}` before the overlay opens. A later settings snapshot can also copy that object back into progress. Validate the three named gains as numbers before either consumer sees them. A device gain outside the finite `0–2` domain can use the existing default `1`. Preserve valid siblings, especially a deliberate mute at `0`. If the design promises repaired uploads, repair the affected field in device progress as well as live `mix`. Keep this device repair out of the cloud-load path, where an invalid present gain must still take the failed-load outcome. The proposed moved-slider-only fix is sound for round 4. Its remaining UI limitation is concrete: `0.004` still reads `0%` while Melody has a nonzero gain. A `<1%` label would distinguish that state from mute. [Boot copy](https://github.com/pad29/music-garden/blob/05b4d51/js/boot.js#L28) · [Mixer opening and input](https://github.com/pad29/music-garden/blob/05b4d51/js/save-share.js#L285) · [Partial audio initialization](https://github.com/pad29/music-garden/blob/05b4d51/js/audio.js#L25) · [Cloud refusal before storage](https://github.com/pad29/music-garden/blob/05b4d51/js/cloud.js#L282)

5. **Medium — The proposed invariant test can pass when every save disappears.** “Each body the server accepts must pass `loadableProgress`” is true if the client emits zero PUTs, if every PUT gets rejected, or if an unrelated edit changes `0.004` to a perfectly loadable `0`. Assert expected PUT counts, server acceptance and the exact surviving values. Use the validator’s rebuilt `text` as a second device’s GET response, as the real handler stores that text. For intentional refusals, assert the prior cloud bytes, local play and the visible status. The current audio regression test also positively requires the initialization error that this design is meant to remove. [Design test](https://github.com/pad29/music-garden/blob/d6cb870/reviews/TUN-159-unrestorable-cloud-save.md#L600) · [Stored representation](https://github.com/pad29/music-garden/blob/05b4d51/backend/src/progress-api.mjs#L29) · [Current error assertion](https://github.com/pad29/music-garden/blob/05b4d51/tests/cloud-sync.test.mjs#L487)

### Direction comparison

| Direction | Both write paths, seeded devices and old rows | Player effect and cost |
|---|---|---|
| **D1 — widen load** | Covers both writers and the direct first upload for both current-server numeric mismatches. Old numeric rows load. | Low cost for gains with moved-slider-only editing. Fractional tempo plays rounded and an unrelated save overwrites it. Reject D1 as written. |
| **D2a — withhold the PUT** | At `cloudPush`, covers scheduled and direct uploads from odd devices. Existing refused rows stay refused. Use `loadableProgress` if checking the whole row. `restoreProblem` alone assumes `packages` exists. | Preserves the cloud bytes, but one setting can hold back all new progress. Give the player a truthful device-only status and a way to resume saving. The sign-up card’s existing **Try again** repeats the same bad body until something changes. A failed GET must keep its separate, unconditional write block. [Shape prerequisite](https://github.com/pad29/music-garden/blob/05b4d51/js/cloud.js#L40) · [Panel](https://github.com/pad29/music-garden/blob/05b4d51/js/cloud.js#L310) · [Card retry](https://github.com/pad29/music-garden/blob/05b4d51/js/garden-card.js#L143) |
| **D2b — round the outgoing copy** | Can make new numeric uploads loadable on every path. Existing refused rows stay refused. `cloudCopy()` is shallow. Editing `copy.settings.mix.voice` can also mutate device progress and the live mix. | Even a correctly detached copy silently gives the second device a different garden. `0.004 → 0` is a mute. Reject. [Shallow copy](https://github.com/pad29/music-garden/blob/05b4d51/js/cloud.js#L164) · [Live mix reference](https://github.com/pad29/music-garden/blob/05b4d51/js/persistence.js#L31) |
| **D3 — quantize the device** | Covers new uploads only if it updates uploadable `progress.settings` before the first push as well as live controls. Strict load still refuses old fractional rows before `applyProgress` runs. | Irreversibly changes playable local gains on boot. Applying the same rounding before cloud validation would reverse the ticket’s refusal decision. Defaulting a genuinely unusable device gain is justified separately. |
| **D4 — tighten the server** | Prevents future accepted fractional writes from every client. Both writers can still send them and receive a refusal. Existing rows survive unchanged and still fail to load. | An older open page or seeded device can repeatedly fail to sync unrelated progress. A tighter PUT rule buys no recovery for existing accounts. Requires an owner-controlled backend deployment and a compatibility decision for older writers. [Backend compatibility rule](https://github.com/pad29/music-garden/blob/05b4d51/backend/src/validate.mjs#L7) · [Deployment constraint](https://github.com/pad29/music-garden/blob/05b4d51/AGENTS.md#L53) |

## Missing tests

1. Seed device Melody `0.004`, load a valid garden with no mix, then toggle read-aloud. Require a PUT accepted by real `checkProgress`. Feed its stored text to a fresh device and require the correct level, Melody `0.004`, and a successful load. Repeat with a package save carrying stored settings.
2. Hold the GET, open the mixer, then release a row with Melody `0.004` and Drums `0.295`. Move only Band to `80%`. Assert all three live gains, audio-bus values within audio precision, local bytes and PUT values. Explicitly moving Melody to a whole-percent value must change it. Reset must change all three to `1`. The existing slider double calls listeners without an event, so supply the actual input target or bind the handler per slider. [Current slider double](https://github.com/pad29/music-garden/blob/05b4d51/tests/cloud-sync.test.mjs#L424)
3. Seed `progress.settings.tempo = 96.5` before sign-up, then repeat with an explicit-null GET. Under the recommended rule, require zero PUTs, a truthful card/panel, and local progress retained. Choose `97` explicitly and require a successful save. Separately return an existing cloud row with `96.5`. Require unchanged device bytes and controls, the resting-load panel, and zero PUTs even after later local edits.
4. Seed device Melody with `{toString: 0}`, Band `0`, and Drums `0.295`. Open the mixer and exercise a real grid action during a held GET. Release *Answer the Garden* with no mix, fire its opening timer, then play another note. Require a usable reverb path, the visible title changing from `Level 2/` to `Level 4/`, and both valid sibling gains preserved. Check a package-only upload as well as a settings upload. Repeat with the damaged gain **in the cloud response** and require refusal before storage. [Title writer](https://github.com/pad29/music-garden/blob/05b4d51/js/level-engine.js#L133) · [Opening timer case](https://github.com/pad29/music-garden/blob/d6cb870/reviews/TUN-159-unrestorable-cloud-save.md#L511)
5. Keep positive controls for all 201 slider gains `n/100`, numeric BPM `40` and `180`, and legacy `"96"` on load. Keep an old fractional **level** as the refusal control. Run the mixer and tempo cases in a real browser before merge so native range behavior and Web Audio are exercised.

## Recommended direction

**Choose D1 for gains and D2a for a fractional outgoing tempo.** Accept and preserve every finite gain in `0–2`. Update only the bus the player moves. Default only unusable device gains. Keep fractional cloud tempos on TUN-106’s failed-load path, and ensure this client cannot create another such row through either a scheduled or first upload. This leaves a known cost: an existing fractional-tempo cloud row remains unavailable. The alternative that genuinely recovers it is to support fractional BPM through playback, display and persistence together. Widening the load predicate alone cannot do that.

This choice needs no backend deployment or new progress field. Keep the browser code in its existing classic scripts and compare it with the real backend validator in tests. I reviewed draft `d6cb870` against code head `05b4d51` read-only. I ran no game code or tests and did not inspect production rows.

</details>

### My answers (design review)
1. **High, D1 reintroduces round 2's tempo overwrite — agreed.** Volume and tempo differ in the code: the mixer keeps
   an exact gain apart from its slider; playback takes its tempo from the stepped slider (`stepDur`). A sub-percent
   gain is restorable as stored; a fractional tempo is not. The rule is split accordingly.
2. **High, the first upload and the pass-through path — agreed.** Sign-up and an explicit-null load call
   `cloudPush` directly with the stored settings; package saves send them verbatim. Any outgoing check belongs in
   `cloudPush`, after its account and readiness checks, on the exact copy it serialises. The backend README's "the
   game never saves one" (a tempo of 96.5) is false for this path and is corrected in the build.
3. **Medium, rows written before TUN-83 can hold anything — agreed, as a correction of my fact.** "Only the gains
   and the tempo" holds for rows today's `checkProgress` accepts; older rows can hold any shape, and the ticket
   requires refusing those (a level of 0.5, `companion: {}`, `metRegions: {}`). No change to that.
4. **Medium, an `applyMix`-only fallback leaves the mixer broken — agreed.** An unusable device gain (not a finite
   number from 0 to 2) is cleaned at boot, before the mixer or the audio reads it, in the live mix and in the device's
   stored settings, to the default 1; valid siblings (a deliberate mute at 0) are kept; never on the cloud-load path,
   where an unusable gain still takes the failed-load outcome. The `<1%` label is a small UI choice, offered to the
   owner.
5. **Medium, the invariant test can pass when every save disappears — agreed.** The tests assert PUT counts, server
   acceptance through the real `checkProgress`, the exact surviving values, and feed the validator's stored text to a
   second device's load; intentional refusals assert the prior cloud bytes, local play and the visible status.
**Recommended direction — agreed, with one addition.** Gains: D1 (accept and keep any finite gain from 0 to 2; the
mixer updates only the bus the player moves). Tempo: keep the whole-BPM load rule and block a fractional outgoing
tempo in `cloudPush` (D2a). **Addition:** a fractional tempo in this device's *own* save already plays at the
slider's step, so boot can align the stored value with the dial (a device-only repair, as for an unusable gain);
the outgoing block then stays a safety net instead of a state a player can get stuck in. Missing tests 1–5 are
the build's test list.

### Owner's decisions (D18, open) — for the build
1. **Direction:** (a) gains D1 + tempo D2a with the boot alignment (recommended); (b) the same without the boot
   alignment (a device holding a fractional tempo then uploads nothing until its tempo is changed, with a truthful
   status); (c) support fractional BPM end to end (playback, display, save), the only way to recover an existing
   fractional-tempo cloud row — larger.
2. **Repair a device's own unusable gain or fractional tempo at boot?** Recommended: yes (the server would refuse to
   take an unusable gain anyway; a fractional tempo already plays at the dial's step).
3. **Existing cloud rows with a fractional tempo stay refused (a known cost).** Whether any exist is unchecked; a
   read-only scan of the production table is the owner's to run or authorise.
4. **A `<1%` mixer label** for a gain between 0 and 1%: optional.
No backend change or deploy is needed for (a) or (b).

**Estimate for the build:** about 3 hours — code about 45 minutes, tests about 1.5 hours (the validator round trip,
per-slider mixer, first-upload tempo, device repair, the audio case with the visible title), a browser check of the
mixer and tempo before merge — then 2–3 PR review rounds. This is M-sized work now (the plan and its design review
are this section).

## Owner's decisions (continued)
11. *D18 (the five questions above)* — the owner, relayed by the coordinator, 2026-12-14: **"D18: go with your
    picks. 18.1 (a) after the short GPT follow-up, 18.2 yes, 18.3 accept the cost, 18.4 Backlog ticket, 18.5 up to 3
    rounds."** Taken over by AO session `music-garden-85` from `music-garden-83`.
    - **18.1 = (a):** gains accept and keep any finite number from 0 to 2, and the mixer changes only the slider the
      player moves; tempo keeps the whole-number rule on cloud load; an outgoing fractional tempo is blocked in
      `cloudPush` on the exact copy it sends; start-up aligns this device's own stored fractional tempo with the
      dial. The start-up alignment came after GPT's design review, so GPT gets one short follow-up on it first; a
      High, or advice against it, stops the build and goes back to the owner.
    - **18.2 = yes:** at start-up, an unusable gain in this device's own save becomes the default, valid siblings
      kept; never on the cloud-load path, where it stays a failed load.
    - **18.3:** existing cloud gardens with a fractional tempo stay refused — **a known, accepted cost**. No look at
      production data; none is authorised.
    - **18.4:** the below-1% mixer label is not part of this PR; the owner files the Backlog ticket.
    - **18.5:** up to 3 GPT PR review rounds for the build.

## Design follow-up: the start-up tempo alignment (`gpt-6.2-astra`, `ask.sh` fresh, read-only, on `575f060`) — sound with changes
Asked (D18.1): is aligning this device's stored tempo with the dial at start-up sound, next to GPT's own missing test 3
and its D3 remark ("Irreversibly changes playable local gains on boot")? The prompt gave the alignment rule (a stored
tempo that isn't what the dial plays becomes the dial's number; in memory; never on the cloud-load path), the
`cloudPush` block as a safety net with a distinct panel line, the 18.2 gain repair, and a revised test 3.
<details><summary>GPT's follow-up, verbatim</summary>

1. **Medium — The upload block is reachable.** Sign-in can load a legacy `"96"` after boot. The dial plays 96, but `progress.settings.tempo` stays a string, and the package save triggered by `applyProgress()` queues it for upload. An explicit `tempo: null` also passes the load check and fails the proposed own-key upload check. Keep the artificial post-boot `96.5` test for both direct uploads, and add a real legacy GET → blocked scheduled PUT → slider change → accepted PUT. The revised pre-boot and refused-cloud-row cases are sound. [Cloud load and apply](https://github.com/pad29/music-garden/blob/575f060/js/cloud.js#L291) · [Package save on render](https://github.com/pad29/music-garden/blob/575f060/js/level-engine.js#L108)

2. **Medium — The proposed boot assignment changes playback for some damaged saves.** Stored numeric `0` currently leaves the dial at 108. Assigning it selects 40. Preserve the old truthiness check when assigning numbers and strings, then read the dial back. Skipping unsafe types also changes some previously coercible values, such as `[96]`, to 108. For `96.5` itself, I agree with alignment: it already plays at 97. The original fraction is lost **during ordinary boot**, because `renderLevel()` saves package progress. Compare failed-GET device bytes with the post-boot baseline. I found no conflict with the famous-tune loan, quest change handler, reset order, or existing tempo assertions. [Boot sequence](https://github.com/pad29/music-garden/blob/575f060/js/boot.js#L24) · [Tempo control](https://github.com/pad29/music-garden/blob/575f060/index.html#L725)

3. **Medium — The blocked result must reach the sign-up card.** The modal makes the panel and slider inaccessible, and **Try again** repeats the same body. For this result, focus **Done** and tell the player to close the card and change Tempo. Say the **whole garden** is saved only on this device and changing Tempo lets the game *retry*. Keep writes enabled and `cloudResting` unchanged. Clear the warning after a successful progress PUT or an account change. [Card behavior](https://github.com/pad29/music-garden/blob/575f060/js/garden-card.js#L143)

sound with changes

</details>

### My answers (design follow-up) — no High, no advice against: built with these changes
1. **Medium, the upload block is reachable — agreed.** A cloud garden whose tempo is the legacy string `"96"` loads
   (the load accepts it), plays at 96, and keeps the string, which the server's `num()` refuses; an explicit
   `tempo: null` loads too and is refused by the server. My claim that the block is unreachable was wrong. The block
   checks an own `settings.tempo` that isn't a whole number from 40 to 180 — null and strings included — and the
   tests add GPT's real path: a legacy GET, a blocked scheduled PUT, a slider change, an accepted PUT. The artificial
   post-boot 96.5 stays for the two direct uploads (sign-up, explicit-null GET).
2. **Medium, the boot assignment changes playback for some damaged saves — agreed.** The dial is assigned exactly as
   before — the same truthy test, so a stored `0` leaves it where it is — inside a `try`, so a conversion that throws
   leaves the dial as it was and a coercible value like `[96]` still plays 96; then the stored tempo becomes the
   dial's number whenever the two differ. The rounded value reaches the device's storage during ordinary boot (the
   first `renderLevel` saves package progress), so the failed-load tests compare device bytes with the post-boot
   baseline, as they already do.
3. **Medium, the blocked result must reach the sign-up card — agreed.** `cloudPush` returns a distinct "held"
   result; the sign-up card says the whole garden is kept on this device only for now, and that pressing Done and
   moving the Tempo slider lets the game try again; Done gets the focus, and there is no Try again for this result
   (it would send the same body). Writes stay on, `cloudResting` is unchanged, and the panel's held line clears after
   a successful progress PUT or an account change.

## Built (D18: (a), with the design follow-up's three changes)
- **Gains** (`js/cloud.js` `restoreProblem`): `gainOk` is any number from 0 to 2, as `checkProgress` takes it — a
  0.004 or 0.295 gain loads and is kept exactly. Round 4's whole-percent refusal is gone.
- **Mixer** (`js/save-share.js`): each slider has its own handler and changes only its own gain (`onMixSlide(k,s)`);
  an untouched 0.004 stays 0.004; Reset still sets all three to 1. No `<1%` label (18.4).
- **Start-up, this device's own save only** (`js/boot.js`): the dial takes the stored tempo as before (the same
  truthy test, now inside a `try`), and the stored tempo then becomes the dial's number whenever they differ (96.5 →
  97, `"96"` → 96, 300 → 180, a stored 0 or an object → the dial's own 108). Each stored gain that is a number from 0
  to 2 is kept exactly; any other becomes 1, live and in the save; only the three gains are kept, and a mix that
  isn't a record is dropped. Never on the cloud-load path, where an unusable gain or a fractional tempo is still a
  failed load.
- **The outgoing block** (`js/cloud.js` `cloudPush`, `tempoHeld`): after the account and readiness checks, on the copy
  it serialises, an own `settings.tempo` that isn't a whole number from 40 to 180 (null and strings included) sends
  nothing and returns `"held"`. Not an outage: `cloudResting` is unchanged and writes stay on. The signed-in panel
  says "your garden is kept on this device for now: its tempo can't go up to the cloud as it is. Move the Tempo
  slider, and the game tries again."; a save that goes up, or a new sign-in, clears it.
- **The sign-up card** (`js/garden-card.js`): a held upload says "Your account is made, but your whole garden is kept
  only on this device for now: its tempo can't go up to the cloud as it is. Press Done, then move the Tempo slider,
  and the game will try again."; Done has the focus; no Try again (it would send the same garden).
- **Docs:** `backend/README.md` — the false "the game never saves one" is corrected, the accepted cost (18.3) and
  the held upload are described (documentation only: no backend change or deploy); `DESIGN.md`'s mixer entry and
  `tests/README.md`'s cloud-sync paragraph.

**Tests** (GPT's five missing tests, as the follow-up revised test 3), every upload through the real
`checkProgress` and its stored text loaded on a fresh device: (1) a device 0.004 through a settings save, and a
loaded garden's 0.004/0.295 through a package save; (2) the held load, the open mixer, 0.004/0.295 loaded, only Band
moved — live, audio buses, storage and PUT; Melody moved; Reset; (3) six stored tempos before boot, through sign-up
and an explicit-null load; an artificial post-boot 96.5 held on both direct uploads, a later package save held too,
then the slider sends it; the real legacy `"96"` and `null` cloud rows held until a settings save; an account change
clears the held line; (4) a damaged device gain with Band 0 and Drums 0.295 — the mixer, a grid note during the held
load, the visible title from `Level 2/` to `Level 4/`, the loaded stage's opening (`openingDue` called directly on a
running clock) and a later note; settings and package-only uploads; non-record stored mixes dropped; the same damaged
gain in a cloud row refused before storage; (5) all 201 slider gains, 40 and 180, legacy `"96"`, and the fractional
level still refused. `garden-card.test.mjs`: the held card. Two rows changed: the refused 0.004/0.295 rows became a
restorable row; the Home-form row "a melody gain the sliders can't show" became a gain whose conversion throws.
The old round-8 test that required `initAudio` to throw on the damaged gain is replaced by (4).
**Mutation audit (mine):** 11 mutations of the fixes, every one killed by a D18 test (two survived a first pass —
dropping a non-record mix, and resets of the held line on sign-out that made no visible difference; the first got
its test, the second was removed in favour of the sign-in reset, which a test now pins).
**Browser check (AO's browser, a throwaway copy of this worktree's files in the temp directory — `js/boot.js`,
`js/cloud.js`, `js/save-share.js` byte-compared as served — plus a page that seeded and a page that read
`mg_progress`):** a device save with tempo 96.5 and mix `{voice: 0.004, band: {"toString":0}, drums: 0.295}` →
the game started with no page errors, the Tempo slider at 97, Level 2 on screen, and boot's own save stored
`tempo=97, mix={"voice":0.004,"band":1,"drums":0.295}`. **Not checked in a browser:** any click in the page — a
grid tap (the audio start) and the mixer's sliders — because each click waited for a person's approval in
Orchestrator and none came within 90 seconds; Web Audio's real gains; the held panel line and sign-up card (no
account in a worker's browser, and no backend reachable from it); `file://` (not touched by this change). These go
on the owner's playtest list.
Suite on the build: syntax OK; 1,635 pass, 0 fail, 5 skipped.

## PR review round 10 — D18 build round 1 of 3 (`gpt-6.2-astra`, `ask.sh` fresh, read-only, on `2aa5d74`) — changes requested (High)
<details><summary>GPT's review, verbatim</summary>

## Changes required

1. **High — An unrelated mixer edit can overwrite the cloud garden’s saved tempo.** Start as a guest at 108 BPM, play a famous-tune reward, then sign in through Home to a garden saved at 96 BPM with Melody `0.004`. The restore sets the dial to 96 but leaves the guest’s `tempoOnLoan` at 108. Moving only Band calls `saveUserSettings()`, which reads 108 from `playerTempo()`. The PUT passes the new guard and the real validator. The next device plays at 108. The stale loan predates D18, but this exact garden was refused on `05b4d51` and now loads and can be overwritten. Applying an explicit cloud tempo must also supersede the previous garden’s loan. [Loan capture](https://github.com/pad29/music-garden/blob/2aa5d74/js/famous.js#L264) · [Cloud restore](https://github.com/pad29/music-garden/blob/2aa5d74/js/cloud.js#L237) · [Tempo used for saving](https://github.com/pad29/music-garden/blob/2aa5d74/js/playback.js#L9) · [Mixer save](https://github.com/pad29/music-garden/blob/2aa5d74/js/save-share.js#L293)

2. **Medium — A failed retry leaves Home blaming a tempo the player already corrected.** Load legacy `"96"`, let the scheduled save be held, move Tempo to 97, then have the PUT return `503`. The request contains a valid 97 and `cloudResting` becomes true. `_tempoHeld` also remains true, and the panel gives it precedence. The player is told to move Tempo again while the cloud is unavailable. This regresses TUN-87’s outage message. The retry outcome must be visible even if the held flag is retained until a successful PUT. [PUT completion](https://github.com/pad29/music-garden/blob/2aa5d74/js/cloud.js#L189-L193) · [Panel precedence](https://github.com/pad29/music-garden/blob/2aa5d74/js/cloud.js#L329) · [Documented outage behavior](https://github.com/pad29/music-garden/blob/2aa5d74/backend/README.md#L495-L502)

3. **Low — The opening-melody test passes if the loaded stage never schedules or plays its opening.** The test taps the grid but never enters the package from Home, so boot’s `openingQuiet` rule still silences the opening. It then calls `openingDue()` itself, supplies fallback notes if the stage has none, and makes no assertion that a note was booked. The new visible-title assertion closes round 9’s Low. The requested opening-timer regression remains untested. [Test](https://github.com/pad29/music-garden/blob/2aa5d74/tests/cloud-sync.test.mjs#L515-L525) · [Entry and timer rules](https://github.com/pad29/music-garden/blob/2aa5d74/js/level-engine.js#L31-L48) · [Home package entry](https://github.com/pad29/music-garden/blob/2aa5d74/js/home.js#L64-L70)

4. **Low — The documented validator round trip covers only some D18 uploads.** The mixer test validates Band’s PUT, then checks only three JSON fields for Melody and Reset. An invalid field elsewhere in either body would pass. The package-save test also starts with a PUT already queued by the cloud restore’s `renderLevel()`. Removing its explicit `savePackageProgress()` call still leaves one PUT carrying the expected level and gains. The tests establish the basic `0.004` round trip, but overstate which actions and bodies they verify. [Mixer assertions](https://github.com/pad29/music-garden/blob/2aa5d74/tests/cloud-sync.test.mjs#L604-L611) · [Package-save assertion](https://github.com/pad29/music-garden/blob/2aa5d74/tests/cloud-sync.test.mjs#L573-L583) · [Save queued during render](https://github.com/pad29/music-garden/blob/2aa5d74/js/level-engine.js#L108) · [Test documentation](https://github.com/pad29/music-garden/blob/2aa5d74/tests/README.md#L121-L125)

5. **Low — The build record gives the wrong boot BPM for a plain object.** A stored `{}` converts to `"[object Object]"` without throwing. The native range input sanitizes that invalid text to its midpoint, **110** for this dial. The documented 108 applies to the tested object whose conversion *throws*, leaving the initial value intact. Boot itself correctly reads back the dial. The record and test double conflate those cases. [Build record](https://github.com/pad29/music-garden/blob/2aa5d74/reviews/TUN-159-unrestorable-cloud-save.md#L760) · [Range markup](https://github.com/pad29/music-garden/blob/2aa5d74/index.html#L725) · [Test double](https://github.com/pad29/music-garden/blob/2aa5d74/tests/harness.mjs#L113-L119) · [HTML range sanitization](https://html.spec.whatwg.org/multipage/input.html#range-state-(type=range))

## Missing tests

1. Establish the 108 BPM guest loan through a famous tune, sign in through Home to the 96 BPM garden, and move only Band. Require a new PUT accepted by `checkProgress`, then load its stored text on a fresh device and assert 96 BPM, Melody `0.004`, and the edited Band gain.
2. Load legacy `"96"` and drain the save queued by the restore itself. Require zero PUTs and the held line. Move Tempo to 97, return `503`, and assert the resting panel, retained local progress, and unchanged cloud bytes. Let a later save succeed and assert that both warnings clear.
3. During a pending boot GET, enter Garden Basics from Home at device index 1. Release *Answer the Garden*, fire the **captured 350 ms callback**, and assert that its three echo notes were booked. Keep the title transition, usable reverb, and subsequent grid-note assertions.
4. Drain the restore’s pending save before the package action, advance to a distinguishable level, and require one additional PUT containing that level. For Band, Melody, and Reset, require one PUT per action, validate each complete body, and restore its exact gains on a fresh device.
5. Hold a push’s token lookup while the settings change. Release it and assert that the body checked and sent reflects the settings at release. Also start a new sign-in directly from a held run without calling `doSignOut()` first. The existing sign-out/sign-in sequence cannot distinguish clearing the line at sign-out from clearing it in `signedInRun()`. [Existing lifetime test](https://github.com/pad29/music-garden/blob/2aa5d74/tests/cloud-sync.test.mjs#L671-L678)
6. Check a plain `{}` and the throwing object separately against a native Tempo input. Require the dial and stored values to agree at 110 and 108 respectively.

The round-9 gain lockout and device-side audio initialization defect are closed in the code. The first-upload guard checks the outgoing copy after account verification, and I found no caller treating `"held"` as a successful PUT. The card focuses Done, failed cloud loads still disable writes, and the boot repairs follow `?reset` and stay off the cloud-load path. I found no additional quest tempo-commit regression or new exploitable disclosure in the reviewed docs and tests.

This was a read-only source review. The suite result is the author’s **1,635 passed, 0 failed, 5 skipped**. Native mixer interaction, audible playback, and the signed-in UI remain unverified in a browser.

**Changes requested on `2aa5d74`**

</details>

### My answers (round 10) — not built: a High stops the build rounds for the owner
1. **High, an unrelated mixer edit can save a famous tune's borrowed tempo over the loaded garden's — real; it is
   TUN-164's defect, which the owner ruled a separate ticket (D10, part 2, 2026-12-13).** It is not caused by D18:
   on `main` and on `05b4d51` the same happens to any valid garden with a saved tempo (a 29% melody, say) after a
   famous tune borrowed the slider. GPT's point is that D18 makes more gardens loadable (one with a 0.004 gain), so
   the defect now reaches gardens that `05b4d51` refused. The fix is TUN-164's one rule — applying a cloud tempo
   ends the loan (`tempoOnLoan=null` where `applyProgress` sets the dial) — with GPT's missing test 1. **Whether to
   fold TUN-164 in here, or keep D10.2 and merge with it open, is the owner's decision.**
2. **Medium, a failed retry after the held tempo was corrected keeps the held line over the outage line — agreed.**
   Fix: clear the held flag as soon as a body passes the check and is sent, whatever the answer; the outcome is then
   `cloudResting`'s, as TUN-87 says. Missing test 2.
3. **Low, the opening test calls `openingDue` itself — agreed;** test-only (missing test 3: Home entry, the captured
   350 ms callback, three echo notes booked). I listed it as a departure in *Built*.
4. **Low, the validator round trip covers only some uploads — agreed;** test-only (missing test 4).
5. **Low, the record's 108 for a plain object — agreed:** in a browser `{}` converts to `"[object Object]"`, which
   the range input sanitises to its midpoint 110; 108 holds only for the object whose conversion throws (the dial
   keeps its starting value). The test harness's range stub uses the starting value for both; the record's *Built*
   list is corrected by this note, and missing test 6 checks the two cases apart.
Missing test 5 (a held token lookup; a new sign-in straight from a held run) — agreed, test-only.

## Owner's decisions (continued)
12. *D19, open — build round 1 (review 10) found a High that is TUN-164's stale tempo loan, now reaching gardens D18
    made loadable.* Options: **(A)** fold TUN-164's one rule into this PR (applying a cloud tempo ends the loan; GPT's
    missing test 1), fix 2–6 here, then build round 2 of 3 — superseding D10.2 for this PR (recommended: one line, its
    test already specified, and D18 widens the defect's reach); **(B)** keep D10.2: fix 2–6 here, build round 2 of 3,
    and leave the High to TUN-164; **(C)** stop and restart from a design review (the 2026-11-27 rule).
    **Answered — A** (D19): the owner, relayed by the coordinator, Monday 2026-12-14, about 5:56 PM PT: **"D19: go
    with A — fold the TUN-164 fix into #239, fix 2–5, run round 2. I'll merge #244 now; have #239 take in main so the
    remaining reviews run on 6.3."** This supersedes D10 part 2 for this PR only.

### Round 10 fix (D19: A)
1. **TUN-164's rule** (`js/cloud.js` `applyProgress`): applying a loaded garden's tempo ends a famous tune's loan
   (`tempoOnLoan=null`), so the next settings save keeps the garden's tempo. Missing test 1: a guest at 108 lends it
   to Taps, signs in to a garden at 96 with Melody 0.004, then moves only Band (and, separately, toggles read-aloud):
   one PUT, taken by the server, 96 on a fresh device with Melody 0.004 and the edited Band.
2. **The held line no longer hides the outage line** (`cloudPush`): the held flag clears as soon as a checked body is
   sent, whatever the answer, and the panel is redrawn. Missing test 2: legacy `"96"`, the restore's own save held,
   Tempo moved to 97, a 503 — the resting line, the cloud copy unchanged, 97 kept on this device; a later good save
   clears both.
3. **Test-only:** the opening test now enters Garden Basics from Home during the held load, loads *Answer the Garden*
   (index 4, `Level 5/`: rounds 8–9's "level 3 → `Level 4/`" was *Finish the Path*, which has no opening), fires the
   stage's own captured 350 ms timer, and asserts its three echo notes were booked.
4. **Test-only:** the package-save and mixer tests drain the restore's own queued save first; one PUT per action
   (package save to a new level; Band, Melody, Reset), each whole body through `checkProgress`, each restored on a
   fresh device.
5. **Record and harness:** a stored `{}` plays 110 in a browser (the range input's midpoint), and an object whose
   conversion throws leaves 108; the harness's Tempo range now sanitizes as a native one does, and the boot test
   checks both. Missing test 5: a push waiting for its token checks the garden as it is when the token returns (held
   → sent, sent → held); a new sign-in straight from a held run shows its own failed save as resting, and its own
   good load as loaded.
**Mutation audit (mine):** the earlier 11 plus the three new fixes: 14 mutations, all killed by the D18/TUN-164 tests
(one survived a first pass — the held flag's reset at a new sign-in, made redundant for uploads by fix 2 — and is now
pinned by the held-then-load case).
**Merged `origin/main` `08f7f0e`** (PR #244: GPT work moves to `gpt-6.3-astra`; tooling, docs and a workflow test, no
game code). Suite on the merged head: syntax OK; 1,639 pass, 0 fail, 5 skipped.
**Model change:** review 10 ran on `gpt-6.2-astra`; from build round 2 (review 11) every GPT job runs on
`gpt-6.3-astra`, the model `CLAUDE.md` names since #244 — on the owner's instruction (D19: "have #239 take in main so
the remaining reviews run on 6.3").

## PR review round 11 — D18 build round 2 of 3 (`gpt-6.3-astra`, `ask.sh` fresh, read-only, on `7eeb9fd`) — changes requested (High)
<details><summary>GPT's review, verbatim</summary>

## Changes required

1. **High — A Jukebox tune can still overwrite the loaded garden’s tempo.** Start with a famous-reward loan from 108, load a garden at 96, play *Taps* from the Jukebox, then toggle read-aloud. The load clears the loan. The Jukebox sets the dial to 40 through `applySong()` without establishing a new loan. `playerTempo()` consequently saves 40 locally and to the cloud. The Jukebox defect predates D19, but clearing the existing loan exposes this path to it. This violates TUN-164’s explicit constraint. [Cloud restore](https://github.com/pad29/music-garden/blob/7eeb9fd/js/cloud.js#L239-L241) · [Jukebox playback](https://github.com/pad29/music-garden/blob/7eeb9fd/js/save-share.js#L205-L235) · [Song tempo assignment](https://github.com/pad29/music-garden/blob/7eeb9fd/js/save-share.js#L85-L87) · [Saved tempo](https://github.com/pad29/music-garden/blob/7eeb9fd/js/playback.js#L8-L9)

2. **Medium — Undo and redo can restore a borrowed tempo without its protection.** Load 96, earn the Taps reveal, set Tempo manually to 120, undo the reveal, redo it, then toggle read-aloud. The manual edit ended the loan. Redo restores 40 without reinstating it, so the settings save records 40. This is a pre-existing violation of the constraint the current review explicitly asks to check. Ordinary undo/redo without the intervening manual change is safe. [Snapshot and restore](https://github.com/pad29/music-garden/blob/7eeb9fd/js/doc-model.js#L205-L218) · [Redo](https://github.com/pad29/music-garden/blob/7eeb9fd/js/doc-model.js#L237-L242) · [Manual tempo](https://github.com/pad29/music-garden/blob/7eeb9fd/js/playback.js#L409)

3. **Medium — Home can still blame a corrected tempo.** After a legacy `"96"` upload is held, change Tempo to 97 and open Home before the debounce fires. The flag clears when the PUT starts, but the existing panel waits for the response before redrawing. A stalled request leaves the obsolete instruction visible indefinitely. Worse, an offline token refresh returns before clearing the flag, so even a completed failed retry hides the outage behind the held line. [Token failure and PUT](https://github.com/pad29/music-garden/blob/7eeb9fd/js/cloud.js#L174-L194) · [Panel precedence](https://github.com/pad29/music-garden/blob/7eeb9fd/js/cloud.js#L330-L335) · [Documented behavior](https://github.com/pad29/music-garden/blob/7eeb9fd/backend/README.md#L517-L525)

4. **Low — The opening test still overstates what it proves.** It records arguments before calling `playPhrase()`. Removing the actual note-booking loop leaves its three-note assertion passing. The timer double also retains callbacks after cancellation, and the subsequent grid click has no note assertion. [Changed test](https://github.com/pad29/music-garden/blob/7eeb9fd/tests/cloud-sync.test.mjs#L506-L531) · [Actual booking](https://github.com/pad29/music-garden/blob/7eeb9fd/js/goal-helpers.js#L84-L85) · [Existing recording pattern](https://github.com/pad29/music-garden/blob/7eeb9fd/tests/opening-melody.test.mjs#L112)

5. **Low — The delayed-token test can accept a stale outgoing snapshot.** It mutates `progress.settings.tempo` in place. Moving the shallow `cloudCopy(progress)` before the token await would still pass because both copies share `settings`. A real settings save replaces that object. The test therefore misses the precise ordering regression it claims to catch. [Test](https://github.com/pad29/music-garden/blob/7eeb9fd/tests/cloud-sync.test.mjs#L753-L762) · [Shallow copy](https://github.com/pad29/music-garden/blob/7eeb9fd/js/cloud.js#L169) · [Settings replacement](https://github.com/pad29/music-garden/blob/7eeb9fd/js/persistence.js#L30-L32)

## Missing tests

1. Exercise the 108-to-96 loan through **Home’s actual sign-in form**, including a reveal already playing. The new test calls `onSignedIn()` directly. Verify the Band and read-aloud saves, then separately verify Jukebox Taps cannot overwrite 96.
2. After loading 96, reveal Taps, choose 120 manually, undo and redo, then toggle read-aloud. Require playback at 40 and the saved preference at 120. Repeat with a player-selected groove. Check that absent-tempo and refused loads preserve the existing loan.
3. After correcting a held tempo, inspect the already-visible panel while the PUT remains pending. Separately fail token refresh with the account still cached. Require the appropriate status and eventual recovery.
4. Capture cancellable opening timers and record `voice()` calls. Require three correctly timed echo notes and the subsequent grid note.
5. Replace the entire settings object during the token wait, in both directions. Inspect the first attempted upload before draining any newly queued save.
6. Verify `{}` and the throwing object on a native range input. The revised harness matches the [HTML range sanitization rule](https://html.spec.whatwg.org/multipage/input.html#range-state-(type=range)) for these cases, but the added test exercises only the double.

**Round 10 disposition.** Findings 1 and 2 are closed for their exact reported scenarios. Finding 3 is partially closed. Findings 4 and 5 are closed. Missing tests 2 and 4 are satisfied, 1, 3 and 5 are partial, and 6 lacks native verification. I found no existing test weakened by the range change, no additional regression on refused or absent-tempo loads, and no new exploitable disclosure.

Read-only source review. No files changed or PR code executed. The suite result remains the author’s 1,639 passed, 0 failed, 5 skipped.

**Changes requested on `7eeb9fd`**

</details>

### My answers (round 11) — not built: a High stops the build rounds for the owner
1. **High, a Jukebox tune can overwrite the loaded garden's tempo — real, and older than this PR.** `applySong` sets
   the dial from a Jukebox tune (`FAMOUS_TEMPO`) without a loan, so on `main` today, for any player with no loan
   (the usual case), playing *Taps* from the Jukebox and then toggling read-aloud saves 40 as their tempo — no cloud
   load needed. The TUN-164 rule only removes a stale loan that masked it in this one scenario. The fix belongs to
   who owns the tempo (a tune's loan versus the player's choice) across the Jukebox and song loads: outside
   TUN-159's subject and TUN-164's stated *Done looks like* (a cloud load), but inside TUN-164's constraint.
2. **Medium, undo/redo can restore a borrowed tempo without its loan — real, older than this PR** (a manual tempo
   between the reveal's undo and redo). Same family as 1.
3. **Medium, Home can still show the held line for a corrected tempo — agreed; partly mine.** The panel is not
   redrawn when the flag clears at send time, only after the answer; and an offline token returns before the check,
   so the held line hides the outage. Fix: run the check before the offline return, and clear the flag and redraw
   the moment a checked copy passes.
4. **Low, the opening test records arguments before booking — agreed;** test-only (record `voice()` calls; cancellable
   timers; assert the later grid note).
5. **Low, the token-wait test mutates `settings` in place — agreed;** test-only (replace the settings object).
Missing tests 1–6 — agreed (1 and 2 depend on the answer to D20).

## Owner's decisions (continued)
13. *D20, open — build round 2 (review 11) found a High: a Jukebox tune's tempo is saved as the player's (older than
    this PR; three rounds running have now found a High: 9, 10, 11).* Options: **(A)** fix 3–5 here, file 1–2 as one
    Backlog ticket (a famous tune's tempo saved as the player's: Jukebox, song loads, undo/redo), and run round 3, the
    last, quoting 1–2 as filed — GPT may still rate 1 a High, which would stop at the owner again (recommended: 1–2
    happen on `main` without any cloud load, and this PR's own findings are small); **(B)** stop and restart from a
    design review of who owns the tempo (a tune's loan versus the player's choice) across famous reveals, the Jukebox,
    song loads, undo/redo and cloud loads — the 2026-11-27 rule for rounds that keep finding a High; this PR waits;
    **(C)** fix 1–5 all here and run round 3.
    **Answered — A** (D20): the owner, relayed by the coordinator, Monday 2026-12-14: **"D20 = A. Fix 3–5 in #239, file
    1–2 as one Backlog ticket that starts from a tempo-ownership design review, and run round 3 on gpt-6.3-astra. I
    tried the Taps in production and the tempo does come back as 40 on reload."**

### Round 11 fix (D20: A)
Findings 1 and 2 are filed as **TUN-166** (Backlog, `needs-owner`, M: "Stop a Jukebox tune's or a famous reveal's
tempo being saved as the player's own"), which starts from a GPT design review of who owns the tempo, by the owner's
D20; the Jukebox, `applySong` and undo/redo are untouched here.
3. **The held line no longer outlives a corrected tempo** (`cloudPush`): the tempo check runs before the offline
   answer, and once a checked copy passes, the held flag clears and the panel is redrawn at once — before any answer.
   Missing test 3: with the save still out, the held line is gone; offline (the account still cached), the panel says
   the cloud is resting; both recover on a good save.
4. **Test-only:** the opening test records the booked `voice()` calls (three, at the echo's pitches, one column
   apart) with cancellable timer doubles, and a later grid note sounds (missing test 4).
5. **Test-only:** the token-wait test replaces the whole settings object, both ways, as a settings save does (missing
   test 5); a copy taken before the wait now fails it (checked by mutation).
Missing test 1, this PR's half: TUN-164 through Home's real sign-in form, with *Taps* playing on a borrowed 108 when
the garden at 96 loads; a Band move and a read-aloud toggle each send one PUT the server takes, keeping 96. (The
Jukebox half, and missing test 2, belong to TUN-166.) Missing test 6: in a real browser (AO's, a throwaway copy of
this worktree's files, `js/boot.js` byte-compared as served), a stored `{}` started the game with the slider and the
stored tempo at 110, and an object whose conversion throws at 108, with no page errors.
**Mutation audit (mine):** 15 mutations, all killed by the D18/TUN-164 tests — the 11 from the build, TUN-164's rule,
and four for finding 3 and the token-wait order (no redraw on clearing; no clearing; the offline answer before the
check; the copy taken before the token wait).
Suite on the fix: syntax OK; 1,641 pass, 0 fail, 5 skipped. `origin/main` unchanged (`08f7f0e`).

## PR review round 12 — D18 build round 3 of 3, the last (`gpt-6.3-astra`, `ask.sh` fresh, read-only, on `a495f32`) — changes requested (High)
<details><summary>GPT's review, verbatim</summary>

## Changes required

1. **High — A corrected save can be sent after the redraw revokes its permission to write.** Load legacy `"96"`, let the upload be held, then correct it to 97. If the initial account check succeeds but the new `renderAuth()` sees another account or a sign-out, it calls `dropSync()`. `cloudPush()` proceeds to PUT with the old token anyway. Its next run check happens after the request. This violates TUN-128’s write boundary. Recheck the run and readiness after the redraw, before sending. [cloudPush](https://github.com/pad29/music-garden/blob/a495f32/js/cloud.js#L174-L195) · [Redraw](https://github.com/pad29/music-garden/blob/a495f32/js/cloud.js#L325-L330) · [Revocation](https://github.com/pad29/music-garden/blob/a495f32/js/cloud.js#L144-L147)

2. **Medium — Home can still blame a corrected tempo during a stalled token lookup.** After correcting a held `"96"` to 97, open Home while the retry awaits `freshId()`. The saved settings already contain 97, but `_tempoHeld` remains true throughout the debounce and potentially indefinitely during token refresh. The new test stalls the PUT only. Review 11’s finding 3 is closed for its two reported outcomes, but this earlier wait still exposes the misleading instruction. [Settings save](https://github.com/pad29/music-garden/blob/a495f32/js/persistence.js#L30-L32) · [Token wait and clearing](https://github.com/pad29/music-garden/blob/a495f32/js/cloud.js#L174-L189) · [Panel](https://github.com/pad29/music-garden/blob/a495f32/js/cloud.js#L331-L335)

3. **Low — The test documentation incorrectly promises a resting message during a stalled PUT.** Starting from a successful GET, the corrected upload clears `_tempoHeld` while `cloudResting` remains false. The panel says “progress syncs across your devices” until a failure actually arrives. The new test checks only that the held line disappears during this interval. Correct the documentation and assert the intended pending status. [Documentation](https://github.com/pad29/music-garden/blob/a495f32/tests/README.md#L124-L126) · [Status calculation](https://github.com/pad29/music-garden/blob/a495f32/js/cloud.js#L30-L32) · [Test](https://github.com/pad29/music-garden/blob/a495f32/tests/cloud-sync.test.mjs#L757-L778)

4. **Low — The Home-form test overstates its persistence checks.** Its assertion labelled “the device’s save” reads `g.progress`, not `mg_progress`. The read-aloud check also passes if that action merely resends Band’s unchanged settings. Check the stored settings and the changed `speak` value in the second accepted body. [Home-form test](https://github.com/pad29/music-garden/blob/a495f32/tests/garden-card.test.mjs#L1371-L1378) · [Read-aloud handler](https://github.com/pad29/music-garden/blob/a495f32/js/play-scope.js#L156-L158)

## Missing tests

1. Correct a held tempo and make the real clearing redraw the first account check to observe another user, then nobody. Require sync off, zero PUTs, and no further writes when the original account returns without a fresh load.
2. Correct a held tempo, suspend the retry’s token lookup, and reopen Home. Require the obsolete slider instruction to disappear before releasing the lookup. Exercise successful and offline completion.
3. Fail token refresh **while the legacy tempo is still invalid**, with the account cached. Require `"held"`, zero PUTs, unchanged `cloudResting`, writes enabled, and the held message. The current offline test corrects the tempo first.
4. Assert the precise panel status while the corrected PUT is pending, then after failure and recovery.
5. Through Home’s form, inspect `mg_progress` after each settings action and verify the read-aloud toggle changes `speak` in both storage and the accepted PUT while preserving 96 BPM and the edited gains.

Review 11’s findings 4 and 5 are closed. Missing tests 4 and 5 are satisfied, and I accept the recorded native-browser verification for test 6. The in-scope half of test 1 reaches Home’s real form. I found no caller mistaking `"held"` for success or an outage, and no new exploitable disclosure in the changed documentation or tests. TUN-166 remains deferred under D20.

Read-only source review. No files changed or PR code executed. The suite result remains the author’s 1,641 passed, 0 failed, 5 skipped.

**Changes requested on `a495f32`**

</details>

### My answers (round 12) — not built: the third build round was the last (D18.5)
1. **High, a corrected save can be sent after the redraw revokes its right to write — agreed; new, and caused by my
   round-11 fix (`a495f32`).** The early `renderAuth()` that clears the held line can find the account gone or
   replaced and call `dropSync()`, and `cloudPush` then sends with the old token; its next run check comes after the
   request. A TUN-128 write-boundary regression. Fix (not built): re-check the run and readiness after that redraw,
   before sending — or clear the flag without redrawing there. Missing test 1.
2. **Medium, the held line stays during the debounce and a stalled token lookup — agreed; it extends review 11's
   finding 3 to an earlier window** (the flag clears only once the push runs its check, after `freshId()`). Fix (not
   built): clear the flag when a settings save writes a whole tempo, or check the stored settings when the panel draws.
   Missing tests 2 and 3.
3. **Low, `tests/README.md` promises a resting line while a PUT is pending — agreed:** while it is pending the panel
   says "progress syncs across your devices" until a failure arrives. Doc and test (missing test 4).
4. **Low, the Home-form test reads `g.progress`, not `mg_progress`, and doesn't check `speak` changed — agreed;**
   test-only (missing test 5).
None of the four repeats TUN-166's findings (GPT: "TUN-166 remains deferred under D20").

## Owner's decisions (continued)
14. *D21, asked after build round 3 (review 12), the last under D18.5, found a High — the fourth round running with one
    (9, 10, 11, 12).* Options: **(A)** one more capped pass: fix the High the way GPT names, fix the two Lows, move the
    Medium to a Backlog ticket, run one more GPT round, and if that round finds a High, #239 stops and restarts from a
    design review; **(B)** stop now and restart from a design review; **(C)** merge as is.
    **Answered — A** (D21): the owner, relayed by the coordinator, 2026-12-24: **"D21: A. Go with one more capped pass
    on #239."** Taken over by AO session `music-garden-87` from `music-garden-85`. **Stop rule:** round 13 is the last
    whatever it says; nothing is built after it. The next owner question is D22.

### Round 12 fix (D21: A)
**Merged `origin/main` `c76a4bd`** (#246: the worker and orchestrator models; docs and a workflow test, no game code).
1. **High, fixed** (`cloudPush`): after the redraw that clears the held line, the run and readiness are checked again,
   and a run the redraw ended sends nothing. GPT's re-check, not the alternative (clear the flag without redrawing):
   without that redraw the held line would stay up while a save is out, which is review 11's finding 3. Missing test 1:
   the real clearing redraw is the first to see another player, then nobody — sync off, no PUT, no outage reported, and
   nothing goes up when the account returns until a fresh load.
   *(Correction note, D22: my round 13 answer names this point too, but it makes no claim about the status shown while the
   save is out, and stands as written. What shows once the held line goes is in the note on point 3.)*
2. **Medium, not fixed here — deferred by D21 to TUN-167** (Backlog, S: "Stop Home asking for a new tempo once the
   player has already moved the Tempo slider"), which starts from a small design of when the held line shows and clears.
   Missing test 2 is in the ticket. **Missing test 3 is added here instead:** it passes with no source change (offline
   with the tempo still unusable: `"held"`, no PUT, `cloudResting` as it was, writes on, the held line).
3. **Low, fixed:** `tests/README.md` now says the panel says progress syncs while the corrected save is out, and that
   only a failed or offline save says the cloud is resting. Missing test 4: the exact status while the PUT is pending,
   after a 503, and after recovery.
   *(Correction note, D22: too broad. The panel says progress syncs while that save is out only if no earlier cloud call
   had failed; after one, such as a song list, it says the cloud is resting until a good answer. See round 13.)*
4. **Low, fixed, test-only:** the Home-form test reads `mg_progress` itself after each action and compares its settings
   with the accepted PUT's; the read-aloud toggle must turn `speak` from true to false in both, keeping 96 BPM and the
   edited gains (missing test 5).
**Mutation audit (mine):** 18 mutations of the fix, the held upload and the paths the new tests read (each in its own
copy, run against the D18, TUN-164 and TUN-128 tests): 16 killed. The two survivors each keep only half of the
re-check (the run, or readiness) and are equivalent: `dropSync` always changes both. Dropping the re-check, or putting it
before the redraw, is killed by missing test 1's test alone; answering "held" as a good call by missing test 3's alone.
Suite on the fix, `origin/main` merged: syntax OK; 1,644 pass, 0 fail, 5 skipped. No browser check: the change is
reached only while signed in, and a worker's browser has no account.

## PR review round 13 — D21's one capped pass, the last (`gpt-6.3-astra`, `ask.sh` fresh, read-only, on `9d4b711`) — changes requested (one Low; no High, no Medium)
<details><summary>GPT's review, verbatim</summary>

## Changes required

1. **Low — The corrected documentation still overstates the pending-save status. New in this delta.** Load a legacy `"96"` garden, let its upload be held, then open Melodies while the song-list request returns 503. Correct the tempo to 97 and stall the PUT. Clearing `_tempoHeld` exposes the existing `cloudResting === true`, so Home says the cloud is resting throughout the pending PUT. No progress save has failed. The revised documentation and review record promise that progress syncs during this interval. Qualify that statement with the prior cloud status. The production behavior is consistent with TUN-87 and needs no change. [Test documentation](https://github.com/pad29/music-garden/blob/9d4b711/tests/README.md#L124-L127) · [Review record](https://github.com/pad29/music-garden/blob/9d4b711/reviews/TUN-159-unrestorable-cloud-save.md#L1044-L1046) · [Cloud status](https://github.com/pad29/music-garden/blob/9d4b711/js/cloud.js#L30-L32) · [Panel precedence](https://github.com/pad29/music-garden/blob/9d4b711/js/cloud.js#L332-L338) · [Backend documentation](https://github.com/pad29/music-garden/blob/9d4b711/backend/README.md#L497-L502)

## Missing tests

1. Start with a held legacy tempo. Make `cloudSongList()` return 503, then correct the tempo and suspend its PUT. Require the held line to disappear, the resting line to remain, and the sync claim to return after a successful PUT. This distinguishes clearing the tempo warning from resetting the cloud's status. [Pending-save test](https://github.com/pad29/music-garden/blob/9d4b711/tests/cloud-sync.test.mjs#L757-L789) · [Existing song-failure test](https://github.com/pad29/music-garden/blob/9d4b711/tests/cloud-sync.test.mjs#L1175-L1191)

## Round 12 disposition

| Finding | Assessment |
|---|---|
| 1 — Revoked write permission | **Closed.** The new guard precedes the PUT and rejects a run ended by the redraw. |
| 3 — Stalled PUT documentation | **Original scenario closed.** The replacement wording introduces the narrower Low above. |
| 4 — Home-form persistence | **Closed.** Both actions now compare actual `mg_progress` settings with validator-accepted bodies and verify the `speak` transition. |

The [write boundary](https://github.com/pad29/music-garden/blob/9d4b711/js/cloud.js#L174-L197) is intact on the reviewed paths. The invalid-tempo branch sends nothing, the corrected branch rechecks ownership, and the offline branch sends nothing. [signedInRun](https://github.com/pad29/music-garden/blob/9d4b711/js/cloud.js#L318-L325) rejects superseded runs before interpreting the result, and [the card](https://github.com/pad29/music-garden/blob/9d4b711/js/garden-card.js#L78-L82) distinguishes held from saved.

The [redraw wrapper](https://github.com/pad29/music-garden/blob/9d4b711/tests/cloud-sync.test.mjs#L793-L813) is fair. It changes the simulated shared account between two reads and leaves the real redraw responsible for revocation. It proves the behavior upon observing that change, without claiming to reproduce browser scheduling.

I found no new runtime regression, AGENTS.md violation, or worsening of the owner-deferred issues. No High or Medium findings remain in scope.

Read-only source review. No files changed or PR code executed. Verification results remain the author's.

**Changes requested on 9d4b711**

</details>

### My answers (round 13) — not built: D21's stop rule
1. **Low, the documentation still overstates the status while a corrected save is out — agreed; new, from my round-12
   doc fix.** The held line sits in front of `cloudResting`. If another cloud call failed earlier (a song list, say), that
   line shows once the held line clears, before any progress save has failed. So `tests/README.md`, and points 1 and 3 of
   *Round 12 fix* above, are true only when no earlier call had failed. The game's behaviour is right (TUN-87: any failed
   call sets the line, the next good one clears it); only the words are too broad. Not changed here: nothing is built
   after round 13. Fix, if the owner wants it: qualify that sentence of `tests/README.md`.
Missing test 1 (a failed song list, then the corrected save out, then a good save) — agreed, not added, for the same reason.
By D21 a High would have stopped #239 for a design review; there is none.

## Owner's decisions (continued)
15. *D22, open — round 13, the last under D21, has no High and no Medium: one Low (a sentence in `tests/README.md`) and one
    missing test, both unbuilt. Does #239 leave draft and merge?* **(A)** fix that sentence and add that test first, with no
    game code and no further GPT round, then ready to merge (recommended: small, and the doc is then true);
    **(B)** merge as it is, the Low left open; **(C)** neither yet. TUN-164 is built in this PR and closes with it only
    after a clean review (D19): GPT's verdict is still "changes requested", so whether this counts is part of the answer.
    **Answered — A** (D22): the owner, relayed by the coordinator, 2026-12-24, about 12:15 PM Central: **"D22. A"**
    **Still open:** whether round 13 counts as the clean review D19 asks for before TUN-164 is settled with this PR. The
    owner's answer doesn't cover it; the coordinator is asking. The next owner question is D23.

### Round 13 fix (D22: A)
No game code, and no GPT round: **GPT has not seen this change.** Its last verdict stays "Changes requested on 9d4b711",
for the one Low.
1. **Low, fixed:** `tests/README.md` now says the panel, while the corrected save is out, shows what the last cloud answer
   left: progress syncs, or the cloud is resting if an earlier call had failed. Correction notes stand beside points 1 and
   3 of *Round 12 fix*.
2. **Missing test 1, added:** a held legacy `"96"`, `cloudSongList()` answered 503 (the held line still speaks first), the
   tempo corrected and its PUT kept waiting: the held line goes, the resting line stays, no sync claim; a good answer to
   the PUT brings the sync claim back. It passes on the game code as it was.
**Does the new test catch what it is for?** Four mutations of `js/cloud.js`, each in its own copy. Resetting the cloud's
status when the held line clears — the mix-up GPT described — fails this test and no other D18 or TUN-87 test. The held
line never clearing, a good save not ending the resting line, and the resting line speaking before the held one each fail
it too.
**Suite** (`origin/main` still `c76a4bd`): syntax OK. The whole suite was run in parallel slices to save time: 1,640
pass, 5 fail, 5 skipped. All 5 failures were in `gpt-lock-extra.test.mjs`, which this PR doesn't touch, from too many
shells starting at once; that file run alone passes (25 pass, 0 fail, 1 skipped). So every test passed: 1,645, 5 skipped.
