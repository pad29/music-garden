# TUN-170 — Find why two workflow-script test files don't finish on the Windows development machine

Branch `orchestrator/windows-test-hang/root` · size S

## What it is (measured 2026-12-26)

**Slowness, not a hang.** One wrapped run of `gpt-lock-extra.test.mjs` kept advancing until it was stopped,
and another session's run of the two files alone finished in 40 minutes. The time goes into *starting
bash*: a lock command starts or forks bash many times, and on this machine every start or fork of Git's
`usr/bin/bash.exe` is held for about 0.1–0.3 s while using almost no processor time.

| Start + 5 forks, no other suite running, processor at 4% | Time |
|---|---|
| `usr/bin/bash.exe` | 1.1–1.4 s |
| the same bytes in a temporary folder, also named `bash.exe` | 0.07–0.08 s |
| `usr/bin/dash.exe` (same folder, same Cygwin runtime) | 0.05 s |

- `usr/bin/sh.exe`, the same bytes in the same folder, is not held either. So the cause belongs to that one
  path on this machine, not to Cygwin, the tests or the scripts. **What holds it is not known**: no
  compatibility flag or per-program setting was found, and the virus scanner was not shown to be it.
- The holds mostly queue: eight starts at once took 3.6 s against 1.1 s for one. So parallel sessions do
  slow each other, but the tests share no lock, folder or fake tool, and one session alone is slow too.
- The scripts themselves pay it: `gpt-lock.sh status` took 1.3–1.6 s, `acquire` 2.5–2.9 s.

## Plan (Claude)

- **Approach:** on Windows, run the tests' bash through Git's `usr/bin/sh.exe` with `argv[0]` set to `bash`:
  the same program, in bash mode (`BASH=/usr/bin/bash`, POSIX mode off), without the hold. Only when its
  bytes equal `bash.exe`'s; otherwise Git's `bash.exe`, as today. The scripts under test do not change.
- **Files:** a new `tests/helpers/bash.mjs` (finds bash, starts it, gives the fakes their first line), used
  by both test files, the fakes and the staged hooks. Linux and CI keep plain `bash`.
- **Tests:** the helper's bash is in bash mode; it falls back when `sh.exe` differs or is missing; same
  number of tests run as before; time each file alone, then the full suite.
- **Rejected:** more parallel tests (the holds queue, and other sessions would pay); a copy of `bash.exe`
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
- The same 105 tests run in the two files as on `main`; the skips are the five that need Linux.
- `tests/README.md` § Tests says how long a Windows run takes, why, and how to check it if it is slow
  again. `AGENTS.md` § Commands needs no Windows exception: a session runs the whole suite.
- Not found, and outside the repository: what holds `usr/bin/bash.exe` on this machine. It also slows
  every session's own shell and each real lock command.

