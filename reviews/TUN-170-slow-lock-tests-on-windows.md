# TUN-170 — Find why two workflow-script test files don't finish on the Windows development machine

Branch `orchestrator/windows-test-hang/root` · PR #260 · size S

## What it is (measured 2026-12-26)

**Slowness, not a hang.** One wrapped run of `gpt-lock-extra.test.mjs` kept advancing until it was stopped,
and another session's run of the two files alone finished in 40 minutes. The time goes into *starting
bash*: a lock command starts or forks bash many times, and on this machine Git's `usr/bin/bash.exe`
measured 0.1–0.3 s per start or fork, averaged over short loops, while using almost no processor time.

| Start + 5 forks, no other suite running, processor at 4% | Time |
|---|---|
| `usr/bin/bash.exe` | 1.1–1.4 s |
| the same bytes in a temporary folder, also named `bash.exe` | 0.07–0.08 s |
| `usr/bin/dash.exe` (same folder, same Cygwin runtime) | 0.05 s |

- `usr/bin/sh.exe`, the same bytes in the same folder, is not slow either. So the slowdown goes with that one
  path on this machine; something in how the runtime treats that path is not excluded. **The cause is not known**: no
  compatibility flag or per-program setting was found, and the virus scanner was not shown to be it.
- Starts slow each other: eight at once took 3.6 s, against 1.1 s for one. So parallel sessions do too, but the tests share no lock, folder or fake tool, and one session alone is slow too.
- The scripts themselves pay it: `gpt-lock.sh status` took 1.3–1.6 s, `acquire` 2.5–2.9 s.

## Plan (Claude)

- **Approach:** on Windows, run the tests' bash through Git's `usr/bin/sh.exe` with `argv[0]` set to `bash`:
  the same program, in bash mode (`BASH=/usr/bin/bash`, POSIX mode off), without the delay. Only when its
  bytes equal `bash.exe`'s; otherwise Git's `bash.exe`, as today. The scripts under test do not change.
- **Files:** a new `tests/helpers/bash.mjs` (finds bash, starts it, gives the fakes their first line), used
  by both test files, the fakes and the staged hooks. Linux and CI keep plain `bash`.
- **Tests:** the helper's bash is in bash mode; it falls back when `sh.exe` differs or is missing; same
  number of tests run as before; time each file alone, then the full suite.
- **Rejected:** more parallel tests (starts slow each other, so other sessions would pay); a copy of `bash.exe`
  in a temporary folder (starts a stray unsigned program); skipping on Windows (the ticket rules it out).
- **Risk:** a session's own shell still runs `bash.exe`, so these tests no longer time what a session feels.

## Result (Windows, Node 24.15.0, Git 2.56.1)

| Run | Before | After |
|---|---|---|
| `gpt-lock-extra.test.mjs`, alone | — | 59 s |
| `workflow-scripts.test.mjs`, alone | — | 174 s |
| both files | 40 min (under load; one start-up timeout, which passed alone) | 5 min 23 s for each of two copies running at once, as two sessions would; no failures |
| the whole suite, one session | did not finish | 5 min 20 s: 1,690 tests, 1,685 passed, 5 skipped, 0 failed |

- The one test that took 58 s under load ("one waiter survives two lost links…") takes about 4.5 s.
- The same 105 tests run in the two files as on `main`; the five skipped need POSIX behaviour
  (permissions, `ulimit -f`, a tab in a file name).
- `tests/README.md` § Tests says how long a Windows run takes, why, and how to check it if it is slow
  again. `AGENTS.md` § Commands needs no Windows exception: a session runs the whole suite.
- Not found, and outside the repository: what slows `usr/bin/bash.exe` on this machine. It also slows
  every session's own shell and each real lock command.

## PR review (`gpt-6.3-astra`, `ask.sh` fresh read-only)

### Round 1 — head `b10e996`, 2026-12-26: changes requested

<details><summary>GPT's findings, verbatim</summary>

**Changes requested** on `b10e996bafccdb5e98b054880b96394bcb92b6b4`.

1. **High — `tests/workflow-scripts.test.mjs:53–66, 73, 1043–1057`**. The sandbox inherits `BASH_ENV`. A startup file that prepends a directory containing real tools to PATH can defeat the fake-tool check. The prelude puts the fakes first, the check passes, then `execBash` starts another Bash that reads `BASH_ENV` again. `ask.sh` can consequently invoke real Codex, and the lock script can invoke real AO. This exposure predates the PR, but violates the explicit isolation requirement. Clear `BASH_ENV` throughout the workflow sandbox, including discovery and setup probes. Keep the helper’s deliberate startup-file test separate.

2. **High — `tests/helpers/bash.mjs:26–38, 48–49`**. A direct `GIT_BASH` override pointing at Git’s `usr/bin/bash.exe` can select a different executable for nested commands. Forcing `argv[0]` to `bash` makes `$BASH` depend on PATH, and the helper saves that result as `TEST_BASH`. I confirmed with a standalone shell probe that the same executable reported `/usr/bin/bash` normally and `/bin/bash` with the forced name and a different PATH. With WSL’s Bash first, this risks executing WSL. Pin nested execution to the selected Git installation and establish its PATH before probing.

3. **Medium — `tests/helpers/bash.mjs:18–20, 34–40`**. Discovery drops the previous workflow helper’s explicit `gitRoot/usr/bin/bash.exe` fallback. If the wrapper is unavailable and `sh.exe` is missing or different, a usable Git Bash can now be reported absent, silently skipping the shell tests. Additionally, an unreadable twin throws during import instead of falling back. Restore the direct Bash candidate and treat a failed byte comparison as an unavailable optimization.

4. **Medium — `tests/helpers/bash.mjs:26–30`**. The discovery probe inherits `BASH_ENV` and requires stdout to start with `ok `. A startup file printing a banner can therefore make installed Bash disappear from both files. This weakens `gpt-lock-extra` compared with its previous `--version` discovery. Linux also runs the probe twice, allowing the second result to disagree with the first. Use one clean probe and retain its result.

5. **Low — `reviews/TUN-170-slow-lock-tests-on-windows.md:9–22, 44–48` and `tests/README.md:22–25`**. The recorded measurements support a substantial path-dependent slowdown. They do not establish that *every* fork incurs the quoted delay or conclusively exclude runtime interaction. Qualify those conclusions and identify the 40-minute comparison as under load in the README. The five skipped tests require POSIX behavior, not specifically Linux.

**Missing tests**

1. Inherit a `BASH_ENV` that prepends a second temporary bin containing sentinel `ao` and `codex` executables. Verify that neither sentinel runs, including during nested execution.
2. Select Git’s direct `usr/bin/bash.exe` through `GIT_BASH`, with a competing Bash earlier on PATH. Verify both direct and nested interpreter identity.
3. Exercise discovery with a nonstandard Git root, no wrapper, and missing or unequal `sh.exe`. Verify that direct Git Bash is selected.
4. Exercise an unreadable twin, an invalid override, and genuine absence of Git Bash. Verify fallback or the appropriate skip without launching PATH’s Windows Bash.
5. Supply a noisy inherited `BASH_ENV` and verify that discovery still finds Bash on Windows and Linux.

The staged probes retain their exit-status handling, including `set -e` and `|| rc=$?`. The fail-closed gate remains intact, and I found no reduction in the configured CI race rounds.

I made no changes and ran no test suite, timing loop, or lock command.

</details>

**My answers — all five agreed, all five tests added** (`tests/bash-helper.test.mjs`):

1. **High — inherited `BASH_ENV`. Agreed; fixed.** The helper removes it from the test process, which every
   sandbox copies. The new test sets the trap GPT describes and runs two real tests from the file under it.
2. **High — `GIT_BASH` could nest another bash. Agreed; fixed.** Nested runs use the full path
   (`/usr/bin/bash` or `/usr/bin/sh`) inside the chosen Git, whose `usr/bin` goes first on PATH; a
   `GIT_BASH` outside a Git, such as WSL's, is passed over.
3. **Medium — the lost `usr/bin/bash.exe` fallback, and a throw on an unreadable twin. Agreed; fixed.**
4. **Medium — a noisy startup file hid bash, and Linux probed twice. Agreed; fixed.** One probe, after 1.
5. **Low — claims beyond the evidence. Agreed; reworded** here and in `tests/README.md`.

Two mutants — `BASH_ENV` kept, and the nested bash taken from PATH — each fail two of the new tests.

### Round 2 — head `f551528`, 2026-12-26: changes requested (no High, no Blocker)

<details><summary>GPT's findings, verbatim</summary>

**Changes requested** on `f551528b05296dccff7dedf1a48ac1791e68fc13`.

1. **Medium — `tests/helpers/bash.mjs:29–43`.** `GIT_BASH` bypasses the twin check and the layout rule does not establish Git ownership. An override pointing at an unrelated MSYS2 `usr/bin/bash.exe` passes because the required sibling is the executable itself. An override pointing at `usr/bin/sh.exe` can also bypass byte equality. The probe accepts any successful command with nonempty stdout. Restrict overrides to recognized Git Bash executables and verify Bash identity before accepting them. The claim at `reviews/TUN-170-slow-lock-tests-on-windows.md:91–93` is consequently too broad.

2. **Medium — `tests/bash-helper.test.mjs:90–100`.** The integration test assumes that a working twin implies an available `bin/bash.exe` wrapper. With identical `usr/bin` executables and a missing wrapper, discovery correctly selects the twin, but the second iteration demands the missing wrapper and fails. Exercise the direct executable independently and condition the wrapper assertion on its availability.

3. **Low — `tests/bash-helper.test.mjs:114–118`.** The generated shell scripts interpolate temporary paths inside unescaped single quotes. A Windows profile or temporary directory containing an apostrophe breaks the sentinel fixture. Pass these paths through environment variables or quote them safely.

4. **Low — `reviews/TUN-170-slow-lock-tests-on-windows.md:21–22`.** Eight concurrent starts taking 3.6 seconds versus 1.1 seconds for one demonstrates contention. It does not establish that the delays *mostly queue*. Report the observed contention without assigning a mechanism.

**Missing tests**

1. Supply a non-Git `usr/bin/bash.exe`, an unequal `usr/bin/sh.exe` override, and a non-Bash executable beside Git Bash. Verify rejection and fallback, recording which candidates are probed.
2. Exercise a working twin and direct Bash with no wrapper. Verify that the integration test accepts this supported installation.
3. With a competing Bash first on PATH, exercise a fake's `#!/usr/bin/env bash` and a bare `bash` command. The current absolute-path assertions can pass if PATH prepending is removed while `TEST_BASH` remains pinned.
4. Make the noisy startup file leave a marker and assert that discovery never reads it. Moving `BASH_ENV` deletion until after discovery can currently escape the noisy-file test.
5. On Linux, count discovery invocations in a fresh process and require exactly one. Restoring the double probe currently escapes the new tests.

The inherited startup-file fix, direct fallback, unreadable-twin handling and single Linux probe are present. I found no recursion in the nested test run or reduction in CI race coverage. The README's revised timing and POSIX qualifications are supported.

Read-only review throughout. I ran no tests, timing loops or lock commands.

</details>

**My answers — all four agreed, all five tests added:**

1. **Medium — `GIT_BASH` took any program. Agreed; fixed**, though it concerns only a path set by hand: it
   must now be a `bash.exe` with Git for Windows' `cmd/git.exe` in place, and every candidate must report a
   bash version when started. This narrows my round 1 answer 2.
2. **Medium — a test demanded the `bin/bash.exe` wrapper. Agreed; fixed:** it uses the wrapper only if present.
3. **Low — temporary paths inside quoted shell text. Agreed; fixed:** they travel as environment variables.
4. **Low — "mostly queue" named a mechanism. Agreed; reworded.**

Three more mutants are caught: `BASH_ENV` removed only after the search for bash, `usr/bin` not put first on
PATH, and any `GIT_BASH` accepted. The single-start test is skipped on Windows; CI runs it, as a
Linux or macOS machine would.

### Round 3 — head `91ff377`, 2026-12-26: changes requested (no High, no Blocker)

<details><summary>GPT's findings, verbatim</summary>

**Changes requested** on `91ff377cedc201e192a38b015225100adf6d93b1`.

1. **Medium — `tests/helpers/bash.mjs:32–37`.** Override validation still accepts `<Git>/other/bash.exe` whenever `<Git>/cmd/git.exe` and `<Git>/usr/bin/bash.exe` exist. An unrelated Bash in that directory passes the version probe. Restrict overrides to the two recognized executable locations.

2. **Medium — `tests/helpers/bash.mjs:32–37`.** The override check uses path equality to identify the override, so it also rejects an independently discovered candidate with the same path. Setting `GIT_BASH` to the byte-identical `sh.exe` suppresses the valid twin fallback and restores the expensive startup path. Validate the override separately from automatic discovery.

3. **Low — `reviews/TUN-170-slow-lock-tests-on-windows.md:33, 129–137`.** The plan still says “the holds queue.” The claim that every rejected program is passed over without being started also exceeds what the probe guarantees. And the single-start test runs on local Linux and macOS installations as well as CI. Correct all three statements.

**Missing tests**

1. Supply `<Git>/other/bash.exe` alongside the genuine executables and `cmd/git.exe`. Verify that discovery never probes it.
2. Set `GIT_BASH` to the matching twin and verify that automatic discovery still selects it after rejecting the override.
3. Exercise the actual version probe with a program named `bash` that exits successfully and prints unrelated nonempty output. The existing `true.exe` fixture is rejected before probing, so reverting the version check escapes it.
4. Exercise the integration test’s candidate selection with a working twin, direct Bash and no wrapper. The new fixture at `tests/bash-helper.test.mjs:69–70` tests discovery alone. Removing the filter at line 116 still escapes that fixture.
5. Run the sentinel fixture under a temporary directory containing an apostrophe, so restoring the old shell interpolation fails deterministically.

The round 2 wrapper and quoting fixes are present. The competing-PATH, startup-marker and single-probe tests address their respective regressions by inspection. I found no new Linux runtime regression or reduction in CI race coverage.

Read-only review throughout. I ran no tests, timing loops or lock commands.

</details>

**My answers — all three agreed, all five tests added:**

1. **Medium — a `bash.exe` elsewhere inside a Git was accepted. Agreed; fixed** at the root rather than with
   another condition: `GIT_BASH` counts only if it is exactly a Git's `bin/bash.exe` or `usr/bin/bash.exe`.
2. **Medium — the check on `GIT_BASH` also rejected a file the search had found itself. Agreed; fixed:** the
   override is checked on its own, before the search, which never looks at it.
3. **Low — three statements beyond the facts. Agreed; corrected** in the plan and in my round 2 answers.

Five more mutants are caught, one for each test.

### Round 4 — head `cef5c72`, 2026-12-26: changes requested (one Low, one missing test)

<details><summary>GPT's findings, verbatim</summary>

**Changes requested** on `cef5c7253dd69b7daf5c16a11e929ea5eba64960`.

1. **Low — `tests/helpers/bash.mjs:31–42, 48–49`.** `gitOf` validates an absolute, normalized path, but the selected executable retains the original `GIT_BASH` string. A relative override such as `..\Git\usr\bin\.\bash.exe` can pass discovery and then fail when `gpt-lock-extra.test.mjs:65` starts Bash from a temporary directory. [Windows libuv resolves relative executable paths against the child’s working directory](https://github.com/libuv/libuv/blob/v1.x/src/win/process.c). Retain the resolved executable path for probing and subsequent launches.

**Missing tests**

1. Supply a valid relative `GIT_BASH` override and verify that the selected executable remains the same when launched from a different working directory.

All three round 3 findings are closed. By inspection, all five requested regression cases catch their intended reversions. The corrected documentation is supported by the recorded evidence. I found no new Linux regression.

Read-only review throughout. I ran no tests, timing loops or lock commands.

</details>

**My answer — agreed; fixed after the owner's decision below.** A relative `GIT_BASH` typed by hand can pass the check and then not be
found from a sandbox's folder. `chooseWindowsBash` now keeps the resolved path, with the test GPT names: on
stand-in files everywhere, and on Windows by starting the real one from another folder. Round 4 was the last of the four the owner delegated for this
ticket, and it was not clean, so the work stopped until the owner answered.

### Round 5 — skipped

The owner's decision (D31, below): the fix is the one GPT asked for and touches only a path set by hand.
So GPT has not reviewed any commit after `cef5c72`.

Rounds run: 4. Reviews skipped: 1.

## Owner's decisions

1. *How to finish after round 4* — **A**: the owner, relayed by the coordinator (D31), 2026-12-26. The options: **A)** make the one-line fix with its test and skip a
   fifth review, since the fix is what GPT asked for and only touches a hand-set override; **B)** the same,
   then a fifth GPT round on that change alone; **C)** leave the finding unfixed. Claude's pick was **A**.
