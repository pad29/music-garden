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
