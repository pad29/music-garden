# TUN-160 — Find why the progress-validation test crashed once in CI while crafting tools

Branch `orchestrator/progress-test-crash/root`

## Owner's decisions
1. *Selected from Backlog for today* — the owner, relayed by the coordinator (music-garden-5), 2026-12-26. Size S
   (the ticket's label and section agree). No `needs-owner` label, and no owner question came up at the checkpoint.

## What it was
**Neither of the ticket's two candidates.** The game's field and row count never disagreed, and the fixture is
right. V8 13.6, the JavaScript engine in Node 24, compiled a stale row count into `lastCol()`.

- **It was not a one-off.** The same stack failed `main` four hours after the ticket's run: run 46517273566,
  2026-11-30, `7dd81e1`. Both on Node 24.22.3.
- **The stack already rules the game out.** `gridState` had just called `colCount(15)` without a crash; `lastCol`
  called it again, with nothing in between, and it threw.
- **Reproduced** on GitHub's Linux runners, the real test file in a loop: 10 crashes in 2,142 runs (both failing
  commits and today's `main`), then 9 in 1,674 with logging. About 1 in 200, always this stack. It never showed on
  Windows, nor when the one test ran alone (0 in 1,144): V8 compiles `lastCol` early only after the file's other
  tests have made it hot.
- **The state at each of the 9 logged crashes:** *Standing Towers*, the palette just changed from 14 rows to 10;
  `ROWS`, `MIDI` and `grid` all 10; the same `colCount(15)` and `gridState()` called again at once, both right. V8's
  log, the same in all 6 that were traced: Maglev starts compiling `lastCol`, a tracked variable changes, the
  compile finishes, and the compiled code then bails out with "out of bounds" just before the crash.
- **The cause, read in V8's source** (Node 24.22.3 and 24.24.0 are the same here). V8 treats a top-level `let` as a
  constant until it is first reassigned. On the main thread, `ROWS = 14` stores the value and only then marks the
  variable as no longer constant (`contexts.cc`). Maglev, on its background thread, can see "constant", read 14, and
  then ask to be told of changes; that request is refused, because the mark has flipped by now, and
  `TrySpecializeLoadScriptContextSlot` (`maglev-graph-builder.cc`) ignores the refusal. TurboFan asks first and
  checks the answer. So 14 stays in the compiled code, harmless until the next 10-row palette.
- **How sure:** the stale value, the compiler and the function are observed. The exact interleaving is read from the
  source and fits every observation, but I did not replay it on demand: aimed fuzzing on Windows never hit it.

**Can a player hit it?** Only in a browser on V8 13.6 or a little older (Chrome 136, spring 2025, and before). V8
13.7 rewrote this code: its branch and Node 26's V8 14.6 no longer have it. The game is unchanged.

## Plan (Claude)
- **Approach:** turn Maglev off where the tests load the game: `v8.setFlagsFromString("--no-maglev")` at the top of
  `tests/harness.mjs`. One line covers CI and every contributor's machine, whichever way a test file is run. It
  removes the faulty compiler; nothing is caught or retried. The other compilers stay on.
- **Not chosen:** the flag in `checks.yml` (a local run would stay exposed); `--no-const-tracking-let` (Maglev
  ignores the same refusal for its other tracked kinds); Node 26 in CI (the project pins Node 24, as on the owner's
  machine); a change in `js/` (nothing there is wrong).
- **Test:** `tests/game-scripts.test.mjs`, *importing the harness turns V8's Maglev compiler off, and leaves TurboFan
  on*: a child process per case, read through V8's `--trace-opt` log, with a control that does reach Maglev.
- **Docs:** `tests/README.md` § Gotchas.

## Build and checks
- Built as planned: `tests/harness.mjs` (one line and its reason), the test, `tests/README.md`. Nothing in `js/`,
  `index.html` or `.github/`.
- **The fix, measured in CI** (run 51984813911, Node 24.22.3, side by side, the whole test file each time): fixed
  harness **0 crashes in 1,918 runs**; unfixed control **6 in 645**. Over every unfixed run: 25 in 4,461, about 1 in
  180, at which rate 1,918 clean runs would be luck about twice in 100,000. The earlier runs: 51980773385 (10 in
  2,142, and 0 in 363 with `--no-maglev`), 51982049583 (the logged ones).
- The stress workflow ran from a scratch branch, `orchestrator/progress-test-crash/stress`, since deleted; it is not
  in this pull request.
- The new test fails with the harness's line commented out.
- The ticket's 50-run loop, on Windows: `tests/backend-validate.test.mjs`, 50 of 50 pass. (Windows never showed the crash,
  so the CI runs above are the evidence.)
