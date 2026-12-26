# TUN-160 — Find why the progress-validation test crashed once in CI while crafting tools

Branch `orchestrator/progress-test-crash/root` · PR #259

## Owner's decisions
1. *Selected from Backlog for today* — the owner, relayed by the coordinator (music-garden-5), 2026-12-26. Size S
   (the ticket's label and section agree). No `needs-owner` label, and no owner question came up at the checkpoint.

## What it was
**Neither of the ticket's two candidates.** The game's field and row count never disagreed, and the fixture is
right. V8 13.6, the JavaScript engine in Node 24, compiled a stale row count into `lastCol()` (the evidence, and what is inferred, below).

- **It was not a one-off.** The same stack failed `main` four hours after the ticket's run: run 46517273566,
  2026-11-30, `7dd81e1`. Both on Node 24.22.3.
- **The stack already rules the game out.** `gridState` had just called `colCount(15)` without a crash; `lastCol`
  called it again, with nothing in between, and it threw.
- **Reproduced** on GitHub's Linux runners, the real test file in a loop: 10 crashes in 2,142 runs (both failing
  commits and today's `main`), then 9 in 1,674 with logging. About 1 in 200, always this stack. It never showed on
  Windows, nor when the one test ran alone (0 in 1,144), probably because V8 compiles
  `lastCol` early only once the file's other tests have made it hot.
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
- **How sure.** *Observed:* the crash is in Maglev's compiled `lastCol`, which bailed out with "out of bounds" while
  every live variable was right, and it goes away with Maglev off. *Inferred:* that the compiled row count was 14 (the
  log doesn't print it; it is the only other row count, and the palette just left), and the exact interleaving, which
  I read from the source. It fits every observation, but I could not replay it on demand: aimed fuzzing on Windows
  never hit it.

**Can a player hit it?** If the inference is right, only in a browser whose V8 has this code: V8 13.6 has it (Chrome
136, spring 2025); V8 13.7's branch and Node 26's V8 14.6 have rewritten it. I did not test a browser, or trace how
far back the code goes. The game is unchanged.

## Plan (Claude)
- **Approach:** turn Maglev off where the tests load the game: `v8.setFlagsFromString("--no-maglev")` at the top of
  `tests/harness.mjs`. One line covers CI and every contributor's machine, whichever way a test file is run. It
  removes the faulty compiler; nothing is caught or retried. The other compilers stay on.
- **Not chosen:** the flag in `checks.yml` (a local run would stay exposed); `--no-const-tracking-let` (Maglev
  ignores the same refusal for its other tracked kinds); Node 26 in CI (the project pins Node 24, as on the owner's
  machine); a change in `js/` (nothing there is wrong).
- **Test:** `tests/game-scripts.test.mjs`, *importing the harness turns V8's Maglev compiler off, and leaves TurboFan
  on*: a child process per case, read through V8's `--trace-opt` log, with a control that does reach Maglev.
  (Reworked after round 1: see *PR review*.)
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
- **The suite:** CI on `8a8cfc9` (Node 24.24.0): 1,688 tests, 1,687 pass, 0 fail, 1 skipped. On Windows: 95 of the 97 test
  files, 1,583 of 1,583 pass. The other two, `workflow-scripts.test.mjs` and `gpt-lock-extra.test.mjs`, did not finish
  there: 3 GPT-lock tests failed before I stopped the run. That is TUN-170's subject (they never load the game or the
  harness); CI ran both files green.

## PR review

### Round 1 (`gpt-6.3-astra`, `ask.sh`, on `8a8cfc9`) — changes requested
<details><summary>GPT's review, verbatim</summary>

1. **Medium — `tests/game-scripts.test.mjs:23–31`**  
   The regression test introduces another timing-dependent failure. It gives background compilation roughly 100 ms, then requires a completed TurboFan compilation. In an independent Node 24.15.0 probe with delayed recompilation, TurboFan started but produced no completion record before exit. The fix would fail this assertion. Add `--no-concurrent-recompilation` to both children and remove the timer-based waits. I verified that synchronous compilation produces the expected trace records.

2. **Medium — `tests/game-scripts.test.mjs:28–30`**  
   The skip condition assumes every V8 13.6 build supports Maglev. [Node 24’s build configuration](https://github.com/nodejs/node/blob/v24.22.3/configure.py#L53) enables it only on x64, ARM and ARM64, while [official Linux builds](https://github.com/nodejs/node/blob/v24.22.3/BUILDING.md#L150-L156) include ppc64le and s390x. Those builds cannot satisfy the control assertion. Check actual Maglev availability before requiring the control, while retaining a hard failure for an unreadable trace on a capable Node 24 build.

3. **Low — `reviews/TUN-160-maglev-stale-let.md:25–35`**  
   “The stale value … [is] observed” overstates the recorded evidence. The live values, successful preceding read, Maglev compilation and bounds bailout strongly support the diagnosis. They do not directly establish that the compiled loop bound was 14. The [Maglev source](https://github.com/nodejs/node/blob/v24.22.3/deps/v8/src/maglev/maglev-graph-builder.cc#L3191-L3205) supports the proposed race. Label the captured value and exact interleaving as inferences unless the trace actually exposes that value. Qualify the browser exposure claim accordingly.

4. **Low — `tests/harness.mjs:26–32`, `tests/README.md:389–393`**  
   The coverage claim has an exception. `tests/load-gate-url-review.test.mjs:6–15` executes `js/load-gate.js` directly without importing the harness. It cannot reach this palette crash, but contradicts the blanket guidance. Narrow the documentation to full-game loads or share the flag initialization with that loader. The backend fixture and mutation-audit children do import the harness before executing game scripts.

I found no competing game or fixture explanation for the reported stack. The harness is a reasonable place for the workaround. The review was read-only, with independent V8 probes on Windows Node 24.15.0. I did not execute the PR or independently reproduce its Linux stress results.

### Missing tests

- A deterministic compiler-tier check that remains valid when background compilation is delayed and fails when the workaround is removed.
- Coverage of the skip decision for a Maglev-disabled Node 24 build, distinct from an unexpected trace format on a capable build.

CHANGES REQUESTED

</details>

**Answers** — all agreed:
1. *Medium, the test depends on background timing* — **agreed, fixed.** The children run with
   `--no-concurrent-recompilation`, and the timers are gone.
2. *Medium, a Node 24 built without Maglev* — **agreed, fixed.** The test reads `v8_enable_maglev` from Node's own build
   configuration: it skips only where that is off, and a build that has Maglev but shows none in the log fails.
3. *Low, the record overstates* — **agreed, fixed.** *How sure* now separates observed from inferred, and the browser
   claim is qualified.
4. *Low, the coverage claim's exception* — **agreed, fixed.** The harness comment and `tests/README.md` now speak of tests
   that run the whole game, and name `load-gate-url-review.test.mjs` as the exception.

**Missing tests** — both added: the check compiles synchronously, so a delayed background compile can't reach it, and it
fails with the harness's line commented out; *the Maglev check skips only on a Node built without it, and fails on a log
it can't read* covers the decision. Run by hand on Node 24.15.0, 24.22.3 and 26.0.0 (both pass) and 22.15.0, whose
official Windows build has no Maglev (the first skips, the second passes).

### Round 2 (`gpt-6.3-astra`, `ask.sh`, on `3c39e6f`, the changes since `8a8cfc9`) — approved
No findings and no missing tests; the verdict, verbatim, is in PR #259's description.

### Round 3 — skipped, after merging `main`
`origin/main` moved to `64a33bb` (PR #253, TUN-155, and PR #258, TUN-158), so the approved head is no longer the branch's
latest. The merge had no conflicts. One of this branch's four files changed on both sides: `tests/README.md`, where `main`
edited the TUN-158 and TUN-155 paragraphs and this branch adds a separate bullet; both read as written. The other three
are byte for byte what GPT approved, and both test files `main` brings load the game through the harness. Skipped under
the owner's standing delegation: 2 rounds run, 1 skipped, cap 4.
