# TUN-123 — Stop two sessions from both taking the GPT lock at the same instant

Branch `ao/gpt-lock-race/root` · Size S

## Cause (as found, 2026-11-27)

`try_acquire` let whoever's `mkdir "$lock"` exited 0 write its claim, trusting `mkdir` to be atomic —
of two sessions, exactly one exit 0. On GitHub's `ubuntu-latest` it is not:

1. Every failing run (44834473078 on 2026-11-20, 44994059550, 45719118471, 45940498646 on 2026-11-27)
   ran on the runner image **`ubuntu-26.04`** (release `ubuntu26/20261116.202`).
2. Ubuntu 26.04's default `coreutils` is uutils' Rust rewrite: package `rust-coreutils`
   `0.10.0-1ubuntu2~26.04.1` (and `0.8.0-0ubuntu3`), per Launchpad.
3. uutils `mkdir` 0.10.0 (`src/uu/mkdir/src/mkdir.rs`) checks `path.exists()` first and fails *File
   exists* if so; otherwise it calls `mkdir(2)`, and on **any** error, `Err(_) if path.is_dir() =>
   Ok(())`. Two processes both pass the `exists()` check; one's `mkdir(2)` creates the directory, the
   other's gets `EEXIST`, sees a directory, and **exits 0 too**.
4. Upstream: uutils issue #13970, *"mkdir: exits 0 despite EEXIST from the kernel under concurrent
   invocation (breaks mkdir-as-mutex)"*, reported on Ubuntu 26.04's 0.8.0; fixed by commit `bf423f388`
   (2026-08-28, *"mkdir: do not ignore EEXIST on non-recursive creation"*), first released in 0.11.0.
   GitHub's compare shows the fix is not in 0.10.0 or 0.8.0.

Then the logs follow. Both "winners" write `$lock/owner` (`>` truncates), so the claims overwrite each
other: in run 44994059550 each read back its own name and both printed `acquired` (a loser's
`holder()` read 11, its `cat` then read 10). In runs 44834473078 and 45719118471 a winner read back
someone else's name, took the failure path, and `rm -rf "$lock"` removed the lock the other winner held
— which then failed to write `$lock/name` (*"line 48: …/lock/name: No such file or directory"*) and
still printed `acquired`, with no lock behind it.

Not the cause: Git Bash on Windows, whose `mkdir` is GNU coreutils (MSYS2) and atomic; the `[ ! -e ]`
retry, which still calls `mkdir`; the test, whose sandboxes are separate directories per round.

## Plan (Claude)

- **Don't trust any external `mkdir` to pick the winner.** The claim decides: write `$lock/owner` with
  bash's own `noclobber` (`set -C`), which opens with `O_CREAT|O_EXCL` — atomic in the kernel on Linux,
  and through Cygwin/MSYS2 on Windows — and needs no outside binary. Of any number of sessions whose
  `mkdir` exited 0, exactly one creates `owner`; the rest find it there and answer busy (75).
- `mkdir` still makes the directory, and only a session whose `mkdir` exited 0 tries to claim: a
  directory with no claim stays *held by a session still writing its claim*, as now — never taken over.
- **The failure path removes only an unclaimed lock.** If the claim fails and no `owner` exists (a real
  write error), `rmdir` — which removes an empty directory only — instead of `rm -rf`. A claimed lock is
  never removed by `acquire`; the old post-write `holder` check goes (`O_EXCL` makes it redundant).
- An empty `owner` (the instant between its creation and the write) reads as *still writing its claim*.
- Tests (`tests/workflow-scripts.test.mjs`): a fake `mkdir` that exits 0 on an existing directory, as
  uutils 0.10.0 can — concurrent and sequential sessions, exactly one gets the lock and its claim is
  never overwritten or removed (fails on the old script every time); the many-at-once test runs 200
  rounds on CI (Linux), 3 locally; an empty `owner` reads as held; a claim that cannot be written is an
  error that leaves nothing behind.

## Without the fix, on CI

Head `ffe99e4` (the tests alone, on the old script), *Checks* run 46045638364, `ubuntu-26.04`: 1257/1261
— the three new tests fail. With the fake `mkdir`, the late session also got the lock (`actual: 0,
expected: 75`); an empty claim read as `held by ` with no name; a claim that could not be written leaked
bash's own *"line 42: …/owner: No such file or directory"* (a failed redirection is reported before its
`2>/dev/null` applies). The 200 real-race rounds **passed** (11.7 s): the race is rare — four failures
in the recorded runs of 3 rounds each — so the fake, which ignores `EEXIST` every time, is what shows the
mechanism; the 200 rounds guard against it coming back.

## PR review, round 1 (`gpt-6.2-astra`, `ask.sh` fresh read-only) — head `e047c66`

The GPT lock taken with `origin/main`'s `gpt-lock.sh` and released after; exit 0. Verdict: **Changes requested**.

<details><summary>GPT's review, verbatim</summary>

1. **Blocker — [.claude/gpt/gpt-lock.sh:90](.claude/gpt/gpt-lock.sh#L90). A release can overwrite the next holder’s claim.** A’s `rm -rf` succeeds. Before A checks `[ ! -e "$lock" ]`, B acquires the freed lock and starts its job. A now sees B’s directory, enters the recovery branch, and writes A’s ID over B’s `owner` at line 94. A’s next acquire returns `acquired (already yours)` while B is still running. This works with a correct `mkdir` on either platform. A successful removal must complete the release. Recovery after a genuine removal failure must also preserve any successor’s claim.

2. **High — [.claude/gpt/gpt-lock.sh:61](.claude/gpt/gpt-lock.sh#L61). A losing acquire can remove another session’s directory.** B gets the false-success `mkdir`, then loses the exclusive open to A. Pause B there. A releases, and C creates the directory for its next claim. Before C opens `owner`, B resumes, sees no `owner`, and successfully runs `rmdir` on **C’s** directory. C’s claim now fails. `rmdir` protects a published claim, but it does not establish who created an empty directory. This violates the ticket’s explicit cleanup requirement. Cleanup needs proof that the failed attempt owns the directory it removes.

3. **High — [.claude/gpt/gpt-lock.sh:44](.claude/gpt/gpt-lock.sh#L44). A failed claim write can be reported as contention or success.** The exclusive open can create `owner` and then `printf` can fail, for example when the filesystem is full. With an empty file, `acquire` reports busy and `wait` retries a lock nobody acquired. If a partial write contains the session ID and its following space, `holder` returns that ID and line 69 reports success. Distinguish losing the exclusive create from failing to publish a claim after winning it. The latter must exit 1 and clean up only state the attempt owns. The test at [tests/workflow-scripts.test.mjs:163](tests/workflow-scripts.test.mjs#L163) creates no directory, so it passes even if cleanup is deleted entirely.

4. **Medium — [.claude/gpt/gpt-lock.sh:68](.claude/gpt/gpt-lock.sh#L68). The hand-clear instructions can name a different session from the busy message.** If A releases and B acquires between `holder` and `claim_text`, the message says B holds the lock but tells the operator to check whether A is gone before clearing it. `status` makes the same two reads in reverse order at line 99. Derive the displayed claim and the session to check from one read. The manual-clear policy can stay as decided.

For the ordinary `owner` file, the platform premise checks out. Bash 5.x uses `O_EXCL` when the initial `stat` fails and rejects an existing regular file. Git for Windows’ MSYS2 runtime maps `O_CREAT|O_EXCL` to `FILE_CREATE`. The comment at line 42 overstates this for existing **nonregular** targets, which Bash can open without `O_EXCL`. None of the four findings depends on that exception. This was a source review of `e047c66` against `f565da9`. I did not run the tests. [Bash `noclobber_open`](https://sources.debian.org/src/bash/5.2.37-2/redir.c/#L664) · [Git for Windows MSYS2 file-open implementation](https://github.com/git-for-windows/msys2-runtime/blob/main/winsup/cygwin/fhandler/base.cc#L569-L574)

**Missing tests**

- Make a sandbox `rm` perform A’s real removal, acquire as B, then return success to A. Assert A reports `released`, B’s claim survives byte-for-byte, and A’s next acquire returns 75. Also exercise failed removal with a successor claim present before recovery. The Windows busy-directory test has no contender during recovery.
- Force the A/B/C ordering from finding 2 with barriers. Assert B leaves C’s directory intact, C can finish acquiring, and B cannot release C’s lock.
- Inject a write failure **after** exclusive creation in a real sandbox lock directory. Cover both zero bytes and a partial `"<session> "` claim. Assert `acquire` and `wait` exit 1, no `[GPT]` rename occurs, and a fresh session can subsequently acquire.
- Force a handoff between claim reads in busy `acquire` and `status`. Assert the holder shown and the session named in the manual-clear instructions always agree.

**Changes requested**

</details>

### My answers

1. **Blocker — a release can overwrite the next holder's claim. Agreed; fixed.** Pre-existing (the old
   script had the same `rm -rf … && [ ! -e ]` then `printf >`), and real with a correct `mkdir`.
   `release` now trusts `rm -rf`'s own exit status — once it succeeds, whatever is there is the next
   holder's — and, when it fails, puts the claim back through `claim` (`O_EXCL`), never over another
   session's. Git Bash's `rm -rf` on a busy directory exits 1 (checked: *"Device or resource busy"*,
   exit 1, the owner file already gone), so its status is reliable on Windows too. If the claim then
   names another session, this one holds nothing and gets `released`; if no claim could be put back,
   an error with the hand-clearing instructions.
2. **High — a losing acquire can `rmdir` another session's directory. Agreed; fixed.** A claim that was
   not created now removes nothing: with a claim there it is contention; with none, `error: could not
   write …` and exit 1, the directory left alone (it may be a session about to claim; if not, it reads
   as *still writing its claim* and is cleared by hand, as decision 9 has it).
3. **High — a claim created but not written reads as busy, or as success. Agreed; fixed.** `claim`
   opens the file (`3>`, under `set -C`) separately from writing it, so it knows whether it created
   the file: created but not written → it is this attempt's own, so it removes it, then the directory
   if that is then empty, and exits 1.
4. **Medium — busy and status read the claim twice. Agreed; fixed.** `read_claim` reads it once; the
   holder shown and the session named in the hand-clearing line come from that one read.

GPT's note that `noclobber` opens an existing **non-regular** file without `O_EXCL`: agreed, and the
comment now says "of any number of sessions claiming at once exactly one creates it", which holds for
the regular file the lock uses; nothing ever makes `owner` a FIFO or device but a test (below).

**Missing tests — added:**
- A release whose `rm` lets a successor in before it reads back: `released`, the successor's claim
  byte for byte, the next acquire busy — and the same with a failed removal (Windows-style: owner
  gone, directory left) and a successor claim present before recovery. Both fail on `e047c66`.
- *A claim that cannot be created removes nothing* (read-only directory standing for another
  session's, not yet claimed): exit 1, the directory intact, still *writing its claim*, not this
  session's to release. Linux/macOS only, so not run against `e047c66`: by reading, its `rmdir` (and
  `origin/main`'s `rm -rf`) removes that empty directory, which the test asserts is still there.
- *A claim created but not written*: `owner` a symlink to `/dev/full`, so it opens and takes no bytes
  — `acquire` and `wait` exit 1, no `[GPT]` rename, the lock free, a fresh session acquires.
  Linux/macOS only. The partial-claim variant (`"<session> "` written, then failure) runs the same
  branch — any failed write removes the claim, whatever it holds — and can't be staged.
- **Not added:** forcing a hand-off *between* the two claim reads of finding 4. There is now one
  read, so there is no "between"; staging it would need a hook inside the script.

## Tests

- CI (`ubuntu-26.04`), heads `5decc25` and `eb8c021`: 1264/1265, one skipped (the Windows-only
  busy-directory release) — with the many-at-once test at 200 rounds and the fake-`mkdir` test's
  concurrent part at 200 rounds, every round passing. Without the fix (head `ffe99e4`, run
  46045638364): 3 failed. Round 2's head: on PR #190.
- Git Bash on Windows, after round 2: the gpt-lock tests 14/16, the two Linux-only ones skipped; the
  release-race tests fail on `e047c66`, the cut-short and still-being-written ones on `eb8c021`. The
  many-round Windows loop's result is on PR #190.
- Not verified: the Linux-only read-only-directory test against the old script (by reading only); a
  partial write staged for real (the reader's rule is tested with a cut-short file); a release between
  a lost exclusive create and the check after it.
- Second GPT round: run on the owner's yes — below; a third, on the owner's yes, after it.

## PR review, round 2 (`gpt-6.2-astra`, `ask.sh` fresh read-only) — head `eb8c021`

The owner's yes (D3). The GPT lock taken with origin/main's script and released after; exit 0. The prompt carried round 1 verbatim, what changed, and the delta `e047c66..eb8c021`. Verdict: **Changes requested**.

<details><summary>GPT's review, verbatim</summary>

1. **High — `.claude/gpt/gpt-lock.sh:56` — A failed writer can still remove another session’s directory.** A creates the directory and pauses before opening `owner`. B’s racing `mkdir` also returns 0. B creates `owner`, its write fails, and line 56 removes both the file and **A’s directory**. A resumes and cannot create its claim. This needs neither a release nor a third session. Creating `owner` proves ownership of that file only. The decision at line 79 to leave an unclaimed directory in place is correct. Apply the same ownership rule at line 56.

2. **High — `.claude/gpt/gpt-lock.sh:85` — Another invocation can accept a partial claim before cleanup.** Suppose a failed write for `music-garden-10` leaves `music-garden-1` on disk. Before line 56 unlinks it, an acquire by `music-garden-1` reads those bytes, recognizes itself, and returns `acquired (already yours)`. Cleanup then frees the lock while that session believes it holds it. A partial `"<session> "` likewise fools a concurrent retry by that session. Line 103 also accepts the partial ID for release. Publish a complete claim atomically, or require evidence of a complete record before granting either ownership operation. The failed writer itself now exits 1 correctly.

3. **High — `.claude/gpt/gpt-lock.sh:114` — Failed release can give hand-clear instructions for the wrong session.** A’s removal fails after unlinking `owner`. B wins the exclusive open and pauses before writing its ID. A’s recovery open fails, its one read sees an empty file, and it tells the operator to clear the lock once **A** is gone. B can finish acquiring and still be running when that condition is met. An unreadable or incomplete claim must not authorize clearing based on A’s identity. The `released` result at line 113 is correct when a complete claim identifies B. The successful-`rm` branch and the single-read busy/status messages also fix their round-1 findings.

4. **Medium — `.claude/gpt/gpt-lock.sh:79` — Ordinary contention can terminate `wait` with a filesystem error.** B loses the exclusive open to A’s regular `owner`. A releases before B reaches the existence check. B now reports `could not write` and `wait` exits 1 even though the lock is free. Preserve the distinction between a lost exclusive create and a genuine creation error. Looking up the pathname afterward cannot recover the original reason.

5. **Medium — `tests/workflow-scripts.test.mjs:249` — The write-failure test rewards deleting an entry the acquire did not create.** The fixture creates the `owner` symlink before calling `acquire`. Bash opens the existing character device without `O_EXCL`, sets `made=1`, and the test requires cleanup to unlink the fixture’s symlink. It never exercises exclusive creation of a regular file or a partial write. Against `e047c66`, the old holder read can also hang reading `/dev/full`, which supplies zero bytes indefinitely. Replace the fixture with a bounded write failure on a newly created regular file. The read-only-directory test, by contrast, does catch the old `rmdir` because its parent is writable. [Bash `noclobber_open`](https://sources.debian.org/src/bash/5.2.37-2/redir.c/#L664) · [Linux `full(4)`](https://man7.org/linux/man-pages/man4/full.4.html)

The brace group itself is sound in Bash 5.x, including Git Bash. A failed fd 3 redirection skips the group, so `made` stays empty. Every normal return passes through `set +C`. That does clear an *inherited* `noclobber` setting for the rest of the script, but executing the script cannot change the invoking shell’s setting. I reviewed `eb8c021` against `f565da9` by source inspection. I did not run tests or access AO or the real lock.

**Missing tests**

- Pause A after its real `mkdir`. Give B the false-success `mkdir` and inject a zero-byte write failure after B creates a regular `owner`. Assert B exits 1 without renaming, A’s directory survives, and A finishes acquiring. Exercise `wait` as well as `acquire`.
- Use a sandbox `BASH_ENV` wrapper for the claim’s `printf` to write a partial ID, signal a barrier, and return failure. While paused, try `acquire` and `release` as the matching shorter session. Repeat with `"<session> "` and a same-session retry. Neither may claim ownership. Verify a fresh session can acquire after cleanup.
- During failed release, pause B after its exclusive open and before its write. Assert A’s diagnostic never directs clearing based on A being gone, then let B finish and verify its claim survives.
- Let A release after B loses the exclusive open and before B checks the pathname. Assert B’s `wait` can acquire on retry. Keep the genuine creation-error case exiting 1.
- In both release-race tests, save B’s exact claim **inside the `rm` hook**, immediately after B acquires. Compare those bytes after A returns. Both tests catch the `e047c66` overwrite, but the current byte-for-byte baseline at line 202 is taken after release has already returned.
- For busy `acquire` and `status`, have sandbox `cat`/`cut` wrappers change the fixture from A to B immediately after serving the first owner read. Assert the displayed holder and the session named in the hand-clear instruction agree. This catches reintroduction of the two-read bug without a production hook.

**Changes requested**

</details>

### My answers

1. **High — a failed writer can still remove another session's directory. Agreed; fixed.** A claim
   created but not written removes only its own `owner` file, never the directory. Cost: on a full
   disk with a correct `mkdir`, the empty directory stays and reads as *still writing its claim*,
   cleared by hand (decision 9).
2. **High — another invocation can accept a partial claim. Agreed; fixed** by requiring evidence of a
   complete record: `read_claim` — bash's `read`, which succeeds only on a newline-terminated line,
   holding `<session> <time>` — is the only way any command learns the holder, so a claim cut short
   names nobody: not *already yours*, not releasable, *still writing its claim*.
3. **High — a failed release can give hand-clear instructions for the wrong session. Agreed; fixed.**
   After a failed removal, any `owner` file that is not this session's complete claim — complete or
   still being written — means this session holds nothing: `released`, no hand-clearing lines.
4. **Medium — ordinary contention can end `wait` with a filesystem error. Agreed; fixed** without
   errno: a claim not created, with no claim there, retries the whole acquire once. The race GPT
   describes (the winner released already) then acquires or answers busy; a real creation error fails
   twice and exits 1, as the read-only-directory test shows.
5. **Medium — the write-failure test rewards deleting an entry the acquire did not create. Agreed;
   replaced.** A file-size limit of 0 (`ulimit -f 0`, `SIGXFSZ` ignored) lets bash create a regular
   `owner` with `O_EXCL` and fails its write; no `/dev/full`.

**Missing tests — added:** a failed writer (file-size limit 0, `acquire` and `wait`) leaves the other
session's directory, removes only its own file, renames nothing, and the other session finishes
acquiring (Linux/macOS); a claim cut short (`music-garden-1` of `music-garden-10`, and
`"music-garden-10 "`) is never *already yours* nor releasable; a failed release that finds a claim
still being written says `released` and never names itself to clear; both release-race tests now save
the successor's claim inside the `rm` hook. The cut-short and still-being-written tests fail on
`eb8c021` (run on Git Bash). **Not added:** a release between a lost exclusive create and the check
after it — no outside command runs between them to hook (the claim's `date` runs only after the open
succeeds); `cat`/`cut` wrappers for the two-read bug — the claim is now read once, by the `read`
builtin.

## PR review, round 3 (`gpt-6.2-astra`, `ask.sh` fresh read-only) — head `39a4600`

The owner's yes (D8). The GPT lock taken with origin/main's script (`wait`), released after; exit 0. The prompt carried rounds 1 and 2 verbatim, what changed, and the delta `eb8c021..1ac8fc9`. Verdict: **Changes requested**.

<details><summary>GPT's review, verbatim</summary>

1. **Blocker — `.claude/gpt/gpt-lock.sh:115` — Two releases by the same session can delete a successor’s live lock.** Both releases can pass the ownership check at line 111 before either reaches `rm`. The first removes A’s lock, B acquires and starts work, then A’s delayed second `rm -rf` removes B’s lock. C can now acquire while B is running. This predates the round-2 delta and works with a correct `mkdir` on either platform. The destructive step needs to apply only to the claim that the release validated.

2. **High — `.claude/gpt/gpt-lock.sh:118` — Failed-release recovery can claim a later session’s directory.** Start with the failed-removal handoff already modeled at `tests/workflow-scripts.test.mjs:217`. B acquires after A’s `rm` unlinks `owner`. Pause A before recovery, let B release, then let C create a fresh directory and pause before opening `owner`. A resumes and successfully writes **A’s** claim into **C’s** directory. C gets `busy`, and the lock again names A even though B already acquired and released it. Exclusive creation protects an existing file. Recovery also needs to establish that it is acting on the directory whose removal failed.

3. **Medium — `.claude/gpt/gpt-lock.sh:85` — The retry still confuses contention and filesystem errors in both directions.** With an ordinary `mkdir`, B can create the directory and then fail to create `owner` with `ENOSPC`. The recursive call gets `EEXIST` on B’s empty directory and returns 75. `wait` can spend its entire budget on a write error. The read-only-directory test masks this path by making **every** `mkdir` return success. Conversely, two successive holders can each release between B’s lost exclusive open and line 84, making the second handoff exit 1 at line 86. Even with a correct `mkdir`, a single release between the existence checks at lines 72 and 90 can terminate `wait` with exit 1. The recursion is bounded and propagates its result without a second acquire or rename. The remaining defect is how it determines the reason for failure.

4. **Medium — `.claude/gpt/gpt-lock.sh:122` — Release can report success after restoring its own claim.** Line 118 discards `claim`’s return value. For example, A can acquire normally, then release under `umask 0777`. If removal fails after unlinking `owner`, recovery can create a mode-`000` file and write A’s complete claim through the open descriptor. For an unprivileged user, `read_claim` then fails, `[ -e "$lock/owner" ]` succeeds, and A prints `released`. Other sessions remain blocked. Preserve the recovery result and distinguish a failed read from an observed successor writing its claim.

Round 2 did fix the partial-ID case. The old writer supplied the terminating newline, and a CR in a CRLF record comes after the timestamp, outside the session ID. Line 33 checks for a space and a newline, so `"<session> \n"` also passes, but a truncated prefix of the normal record cannot supply that final newline. Removing only the failed writer’s regular file and leaving the directory for hand clearing is consistent with decision 9.

**Missing tests**

- Pause one A release after its ownership check, finish a second A release, and acquire as B. Resume the first release. Assert B’s exact claim survives and C receives 75.
- Extend the partial-`rm` hook so B acquires **and releases**, then pause C after its real `mkdir`. Resume A’s recovery. Assert C finishes acquiring and A cannot release C’s lock.
- Have the first real `mkdir` create a non-writable directory and retain ordinary `EEXIST` behavior afterward. As a non-root user, assert both `acquire` and `wait` exit 1 immediately. Separately, force consecutive handoffs before the owner checks and assert `wait` retries and renames the eventual winner once.
- Run failed-release recovery under `umask 0777` as a non-root user. Assert it exits 1, then restore read permission in the fixture and verify the claim still names A.
- In the mid-claim test, keep the successor’s file descriptor open across A’s recovery, then finish writing through it and release as B. The current fixture verifies that an empty file remains at the pathname. The `ulimit -f 0` and cut-short fixtures do exercise their respective zero-byte write and reader cases.

I reviewed `39a4600` by source inspection. I did not run tests, invoke AO, or access the real lock.

**Changes requested**

</details>

### My answers (work in progress when the owner stopped it)

All four agreed. Committed as work in progress on the branch, **never reviewed by GPT**:

1. **Blocker — two releases by one session can delete a successor's lock. Agreed.** It **predates this
   PR**: `origin/main`'s release (`h=$(holder)` … `rm -rf "$lock"`) has the same window. Release now
   takes the lock off its path in one step (`mv -T "$lock" "$lock.released.<me>.<pid>"`, a rename),
   then reads the claim it took; if that claim is another session's, it renames it back. Test: *two
   releases by one session never take the next holder's lock* (a hook inside `ao session rename`).
2. **High — failed-release recovery can claim a later session's directory. Agreed;** gone with the
   recovery itself: a release that cannot rename the lock (Windows' busy directory — checked: Git
   Bash's `mv -T` exits 1 and moves nothing) has changed nothing, so it reports *still held* and never
   writes a claim.
3. **Medium — the retry confuses contention and filesystem errors. Agreed.** A claim not made, with
   the lock still there, is now an error at once (no retry); with the lock gone, one retry, then busy
   75. The same once-more applies when `mkdir` failed and the lock vanished before the check. Test
   (Linux/macOS): an ordinary `mkdir` whose directory refuses files — `acquire` and `wait` exit 1 at
   once.
4. **Medium — release can report success after restoring its own claim. Agreed;** gone with the
   recovery (no claim is ever restored).

Missing tests: 1 and 3 (the first half) added as above, plus *a release whose leftover can't be
deleted still releases*. Not added: 2, 4 and 5 (their code path no longer exists); the consecutive
hand-offs of 3 (no outside command to hook between the steps).

## Where this stands (2026-11-27, 11:37 AM PT)

**The owner's decision (D11, A, through the coordinator): "stop patching and restart TUN-123 from a
design review."** No fourth GPT round; no further changes to `gpt-lock.sh` today; PR #190 does not
merge — it is a draft. The work restarts another day from a GPT design review of the lock.

- **Settled and evidenced:** the cause (§ Cause) and the core fix — a claim created with `O_EXCL`
  decides who holds the lock, not `mkdir`. Rounds 1–3 found nothing wrong with that; every finding was
  in the paths around it.
- **Fixed and reviewed:** round 1's four findings, re-reviewed in round 2; round 2's five, re-reviewed
  in round 3 (round 3: "Round 2 did fix the partial-ID case"; leaving the directory after a failed
  write "is consistent with decision 9").
- **Fixed, not reviewed:** round 3's four, above (work in progress on the branch).
- **Open:** every round found new interleavings in release and in the failure paths — round 3's
  Blocker among them, which predates this PR — because each fix is a path-based step on a directory
  other sessions can remove and recreate. That is a design question, not a patch.

**What the design review should start from:** this file; the cause; the `O_EXCL` claim as the one
mechanism that has held; the thirteen findings of rounds 1–3, most of them interleavings, as the
requirements a design must survive (a test each); decision 9 (no automatic break); both platforms
(Git Bash's GNU tools; uutils on `ubuntu-26.04`); and the question it never answered — whether the
lock should be a **file** with an atomic claim (no directory to remove and recreate), or keep the
directory and make every removal a rename aside, as the work in progress began to.

**Windows 200-round loop:** never completed. It was stopped twice — once because the script was
about to change under it, once when round 2's fixes changed it again — and was not restarted after
round 3. The 200-round evidence is Linux CI's (heads `e047c66`, `5decc25`, `eb8c021`, `39a4600`).

---

# Restart (2026-11-28) — from a design review

Session `music-garden-68`, branch `ao/gpt-lock-race-2/root`. Replaces draft PR #190, whose head
(`5b52077`) stays as the record above. The owner's D11: restart from a design review; rounds 1–3's
thirteen findings are the requirements, one test each.

## Design (Claude)

**Mechanism: the lock is one regular file, created and written by bash itself.** Not a directory, and
no external binary decides anything. Of yesterday's two candidates — a lock file with an atomic claim,
or a directory whose every removal is a rename aside — the file wins: every finding of rounds 1–3 came
from a step between a check and an act on a *directory* that other sessions could remove and recreate
(rmdir, recover, put back, retry). A file has no second object inside it, so acquire's decision is one
system call and release's removal is one system call; rename-aside would add a third object and a
put-back path, which is where round 3's High lived.

The file is `$GPT_LOCK_DIR` (the variable keeps its name, so every caller and the hand-clearing
`rm -rf "<path>"` stay valid; its value is now a file's path). Its content is one line,
`<session-id> <YYYY-MM-DDTHH:MM:SSZ>\n` — the claim. The script sets `umask 022`.

- **acquire** — one step decides: bash opens the path with `noclobber` (`set -C`, so `O_CREAT|O_EXCL`
  for a path that does not exist — bash's own open, in the kernel on Linux and through MSYS2's
  `FILE_CREATE` on Windows; no `mkdir`, `ln` or `mv` of any coreutils), inside a `$( … 2>&1 )` under
  `LC_ALL=C` that prints `made` once the open succeeded and `written` once the one `printf` of the
  claim succeeded. Then, from that output alone (no second look at the path to infer what happened):
  - `made` + `written` → **acquired** (0); the `[GPT]` rename, best effort, as now.
  - `made`, no `written` → this attempt created the file and could not write it (disk full, quota,
    file-size limit, killed subshell): it removes **the file it created** (`rm -f`) and exits 1. Safe
    because nobody else removes a file that does not hold *their own complete* claim (release's rule,
    below), and a cut-short claim is nobody's.
  - no `made`, bash said `cannot overwrite existing file` (its noclobber `EEXIST`), or the path is a
    directory (a lock the old, `mkdir`-based script made, during the change-over) → **contention**: read
    the claim **once**; mine → `acquired (already yours)` (0); another's → `busy: held by <claim>` +
    how to clear it naming the same holder (75); no complete claim → `busy: held by a session still
    writing its claim` (75); gone by now → `busy: …` all the same (75; `wait` retries next minute). It
    removes nothing.
  - no `made`, anything else (no such directory, permission, read-only filesystem) → `error: could not
    create <path>: <bash's message>` (1). `wait` exits at once.
- **reading the claim** — one `read -r` of the first line, accepted only if it matches
  `^<id> <timestamp>$` with its newline (bash's `read` fails on a line with none). A cut-short claim —
  empty, `music-garden-1` of `music-garden-10`, `"music-garden-10 "` — is no one's: never *already
  yours*, never releasable, shown as *still writing its claim*. A directory is read at `<path>/owner`
  (the old format). Session IDs are checked at start against `^[A-Za-z0-9._-]+$`, so the claim's first
  field is unambiguous. The timestamp comes from bash's own `printf '%(…)T'`, so no `date` can fail
  between the open and the write.
- **wait** — unchanged: `acquire` each minute while it answers 75, up to 90 tries.
- **release** — read the claim once; not a complete claim naming this session → `not yours: held by
  <holder | nobody | a session still writing its claim>` (1), nothing touched. Mine → `rm -f` the file
  (a directory of the old format: `rm -rf`, the old release). `rm` succeeded → `released` (0), then the
  rename back (best effort: the current AO name with its `[GPT] ` prefix stripped — no `name` file).
  `rm` failed → nothing changed (unlinking a file is atomic), so `error: could not remove <path>; it is
  still held by <me>` (1). Release never creates or writes a claim, so it has no recovery path.
- **status** — read the claim once: `held by <claim>` / `held by a session still writing its claim`,
  each with how to clear it naming the same holder; else `free`.
- **The hand-clearing rule is unchanged** (decision 9): nothing is broken automatically; a holder that
  died — or died between creating the file and writing it — leaves a lock the owner clears by hand.

**Deliberately not handled:**

1. **One session's own lock commands running at the same time** (two `release`s, or `release` with
   `acquire`). The lock orders sessions, not one session's commands: each session runs its lock
   commands one at a time, as `CLAUDE.md` § Cost has it (acquire → job → release). A session that
   releases twice at once can remove the next holder's lock — round 3's Blocker — exactly as a session
   that releases while its own job still runs lets a second job start; no lock design can stop either,
   and guarding it (a per-session release mutex, or a rename aside with a put-back) adds the very steps
   that kept failing. It predates this work (`origin/main`'s release has it).
2. A process killed between creating the file and writing it: an empty lock, *still writing its
   claim*, cleared by hand.
3. A lock path someone replaced by hand with a symlink, FIFO or device (`noclobber` opens an existing
   non-regular file without `O_EXCL`); a network filesystem without atomic `O_EXCL`. `$HOME` is local.
4. During the change-over, a session on the old script: exclusion holds both ways (old `mkdir` fails on
   the file — GNU with `EEXIST`, uutils 0.10.0 on `exists()` or because the file is not a directory;
   the new open fails on the directory), and old-format locks are read and released as above; the old
   script's own races stay until every worktree has merged this.
5. `busy` reported for a lock freed an instant after the failed open: honest at the instant; `wait`
   retries (its cadence is out of scope).

## The thirteen findings, and the cause, against this design

| # | Finding (round, severity) | Why it cannot happen now | Test |
|---|---|---|---|
| Cause | uutils `mkdir` 0.10.0 exits 0 on `EEXIST` under a race (`ubuntu-26.04`) | No `mkdir` (or any coreutils) decides; bash's own `O_EXCL` open does | fake `mkdir`/`ln`/`mv` on PATH that exit 0 change nothing; the many-at-once test, 200 rounds on Linux CI and on Windows Git Bash |
| 1.1 | Blocker — a release can overwrite the next holder's claim | Release never writes a claim | release, successor acquires, the old holder's next acquire is busy and the successor's claim is byte-identical |
| 1.2 | High — a losing acquire can remove another session's directory | A losing acquire removes nothing; only a file this attempt `made` is ever removed by acquire | a lock being written (empty file) survives a contending acquire byte for byte |
| 1.3 | High — a failed claim write reads as contention or success | `made` without `written` is an error (1) that removes its own file; a cut-short claim is no one's | file-size limit 0 (Linux): `acquire` and `wait` exit 1, no `[GPT]` rename, lock free, a fresh session acquires |
| 1.4 | Medium — busy/status read the claim twice | One read; holder shown and holder named in the clear line come from it | busy and status: the two lines name the same holder |
| 2.1 | High — a failed writer can remove another's directory | No directory; a failed writer created the file it removes (`O_EXCL`), and no one else removes an incomplete claim | concurrent normal and size-limited sessions (Linux): whoever reports `acquired` still has its claim on disk afterwards |
| 2.2 | High — another invocation can accept a partial claim | Strict reader: complete line with newline, `<id> <timestamp>` | `music-garden-1`, `"music-garden-10 "`, empty: not *already yours*, not releasable, *still writing* |
| 2.3 | High — a failed release names the wrong session to clear | A failed `rm` changed nothing; the claim still names this session | release with a read-only parent (Linux, non-root): exit 1, claim byte-identical, status names the holder |
| 2.4 | Medium — contention vs filesystem error mixed up in `wait` | Classified from the open's own error, not a later look at the path | missing parent directory and read-only parent: `acquire` and `wait` exit 1 at once; a held lock: 75 |
| 2.5 | Medium — the write-failure test rewarded deleting the fixture's entry | The test makes the acquire create a fresh regular file and fail its write (`ulimit -f 0`) | the 1.3 test, checking no fixture entry exists beforehand |
| 3.1 | Blocker — two releases by one session can delete a successor's lock | **Not handled** — deliberately (above, 1) | none; the contract is in the header and `CLAUDE.md` § Cost |
| 3.2 | High — failed-release recovery can claim a later session's directory | No recovery path: release never creates | the 2.3 test (nothing is created; the claim is the holder's own bytes) |
| 3.3 | Medium — the retry mixes up contention and errors both ways | No retry; classification from the open's error | the 2.4 test, plus 75 while held |
| 3.4 | Medium — release reports success after restoring its claim under `umask 0777` | No restore; `released` only when `rm` succeeded; `umask 022` set by the script | acquire and release under the caller's `umask 0777` both work, and others can read the claim |

Tests that need POSIX permissions or `ulimit -f` (1.3, 2.1, 2.3) are Linux/macOS-only — on Windows
neither stages (checked: this machine's bash does not stop the write under `ulimit -f 0`); the rest run
on both. Old-format interplay (a directory lock read as held, and released by its holder) gets its own
test.

## GPT design review, round 1 (`gpt-6.2-astra`, `ask.sh` fresh read-only) — 2026-11-28

The GPT lock taken with origin/main's script (`wait`, 3:00–3:03 PM), released after; exit 0. Verdict: **Changes requested** (2 Blocker, 3 High, 2 Medium).

<details><summary>GPT's review, verbatim</summary>

1. **Blocker — Two releases by A can still admit C while B is running.** Both releases read A’s complete claim. The first unlinks it. B acquires and starts its job. The second unlinks B’s file. C acquires. Every individual filesystem operation succeeded. The stated exception for overlapping commands within one session therefore weakens the guarantee **between** sessions. A’s job can already have ended before either release starts. `CLAUDE.md` specifies when to release and explicitly permits a background `wait`. It supplies no mutual exclusion between invocations. [Cost contract](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/CLAUDE.md:236) · [Design exception](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/reviews/TUN-123-gpt-lock-race.md:347)

   The simplest fix I see within this design is an exclusive per-session guard. Take it **before reading ownership** and hold it through unlink. A duplicate that cannot enter performs no mutation. Use the same guard around one acquire attempt through publication or cleanup, and drop it before `wait` sleeps. A guard left by a dead process follows the existing hand-clear policy. This needs no put-back. Yesterday’s rename-aside still exposes B’s pathname as free while A inspects what it moved. Its test checks B’s bytes after restoration, by which time C could already be running.

2. **Blocker — A delayed old acquire can delete a new-format holder’s file.** Two old invocations pass the uutils `mkdir` race. Pause one immediately after `mkdir` returns success. The other publishes its claim, runs its job, and releases normally. New-format B acquires the now-free path. The paused old invocation resumes. Its write to `lock/owner` fails because `lock` is B’s regular file. Its next action is `rm -rf "$lock"`, which deletes B’s live claim. Different sessions can now run concurrently even if every session issues its own commands serially. The design correctly describes a fresh old `mkdir` encountering an already-present file. It misses an old invocation already past `mkdir`. [Destructive path on main](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/.claude/gpt/gpt-lock.sh:44) · [uutils 0.10.0 `mkdir` source](https://raw.githubusercontent.com/uutils/coreutils/0.10.0/src/uu/mkdir/src/mkdir.rs)

   Require a coordinated cutover or first deploy a compatible script to every participating worktree and drain invocations of the old one, **including background waiters**. An instant at which `status` says `free` is insufficient. If live coexistence is a requirement, the proposed protocol does not meet it. Old `status` also reports `free` for a new file, and old busy output cannot identify its holder. Add both-direction tests using the actual old script, including the paused-old-acquire case above. The sandbox can force that ordering on either platform.

3. **High — Bash can create an empty lock despite reporting that it could not overwrite the path.** The ordinary regular-file premise checks out. Bash 5.3 rejects an existing regular file at `stat`. After a failed `stat`, it opens with `O_EXCL` and maps an `EEXIST` from that open to `NOCLOBBER_REDIRECT`, which produces `cannot overwrite existing file`. A separate `LC_ALL=C` assignment executed *inside the subshell before the redirection* sets Bash’s own locale. Git for Windows’ MSYS2 runtime maps `O_CREAT|O_EXCL` to `FILE_CREATE`, which fails if the name exists. That is a sound winner election for an absent path contested only by regular-file creators on the stated local filesystems. [Bash 5.3 redirection source](https://gitea.psi.ch/pmodules/bash/raw/commit/b8c60bc9ca365f8261fa97900b6fa939f6ebc303/redir.c) · [Bash locale source](https://gitea.psi.ch/pmodules/bash/src/commit/b8c60bc9ca365f8261fa97900b6fa939f6ebc303/locale.c) · [MSYS2 open implementation](https://github.com/git-for-windows/msys2-runtime/blob/main/winsup/cygwin/fhandler/base.cc#L569-L574) · [Microsoft `FILE_CREATE` semantics](https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/ntifs/nf-ntifs-ntcreatefile)

   A legacy directory takes a different branch. Bash sees the directory at `stat`. The holder removes it. Bash then opens with `O_CREAT` still set and `O_EXCL` clear, creating an empty regular file. Its subsequent `fstat` rejects that regular file, closes it, and returns the noclobber error. The brace group never runs. The contender reports busy, nobody owns the file, and every later waiter is stuck. This follows from the source and requires no crashed process. There is also a shorter classification race if the design uses a later `[ -d "$lock" ]` to recognize `EISDIR` and the directory vanishes before that test. [Bash `noclobber_open`](https://gitea.psi.ch/pmodules/bash/src/commit/b8c60bc9ca365f8261fa97900b6fa939f6ebc303/redir.c#L653)

   I would use the Node runtime the script already invokes. A small helper can call `fs.openSync(path, 'wx')` unconditionally, write through the returned descriptor, and classify the operation’s error code directly. That cuts the preliminary type-dependent open, English diagnostic parsing, and both progress markers. Verify the actual error code for an occupied legacy directory on each supported platform. For the Bash proposal, a deterministic test of the internal `stat`/`open` interval needs syscall-level instrumentation. A fake executable on `PATH` cannot pause it. [Node filesystem flags](https://nodejs.org/api/fs.html#file-system-flags) · [libuv’s Windows `CREATE_NEW` mapping](https://raw.githubusercontent.com/libuv/libuv/v1.x/src/win/fs.c)

4. **High — `made` without `written` does not establish that the claim is incomplete.** The writer can write the entire line, including its newline, and die before emitting `written`. While the parent is deciding what to do, a same-ID acquire can legitimately read the complete line and report `already yours`. The parent then removes its lock. A same-ID release followed by B acquiring makes the parent’s delayed cleanup delete **B’s** lock. This is distinct from a short write, for which the newline rule works. [Acquire and cleanup design](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/reviews/TUN-123-gpt-lock-race.md:310)

   Keep known write failure distinct from loss of the writer’s acknowledgement. Serialize same-ID operations through cleanup. On an ambiguous death, leave the claim for inspection under decision 9. If confirmed cleanup itself fails, return 1 and report the remaining pathname. Add three cases: stop after creation but before `made`, stop after the full line but before `written`, and fail the cleanup unlink. A sandbox writer hook can stage the last two on both platforms. A zero-byte file-size limit exercises none of those boundaries.

5. **High — Failed removal of a legacy directory can destroy the only evidence needed for retry.** The new release reads A from `owner`, then runs `rm -rf`. On Windows, a process with that directory as its working directory can prevent the final directory removal **after `owner` has been deleted**. The proposed error says A still holds it. `status` can no longer name A, and even after the obstruction disappears, A’s next release refuses the incomplete claim. Yesterday’s record already documents this exact filesystem behavior. [Recorded Windows result](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/reviews/TUN-123-gpt-lock-race.md:90) · [Existing Windows regression](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/tests/workflow-scripts.test.mjs:195)

   After old invocations are drained, the guarded legacy release can rename the validated directory to a unique sibling on the same filesystem and clean up that private path. A failed rename leaves the original claim available for retry. There is no reason to put anything back. Keep the existing Windows working-directory test by **seeding a legacy directory**. Its current setup calls `acquire`, which under the redesign would create a file unsuitable as a process working directory. Separately test failed unlink of a new file.

6. **Medium — Several proposed tests pass on the defective script, or fail solely because the fixture uses the new representation.** Use each historical implementation’s native lock layout when checking whether a test detects the original defect. In the table, R1, R2 and R3 refer to the reviewed heads `e047c66`, `eb8c021` and `39a4600`. The final unreviewed branch head is `5b52077`. These are source-based expectations except where the review record already reports a run. [Original findings and test results](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/reviews/TUN-123-gpt-lock-race.md:65) · [Proposed test table](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/reviews/TUN-123-gpt-lock-race.md:367)

   | Requirement | Does the design close it? | Test that distinguishes the behavior |
   |---|---|---|
   | **Cause — false-success `mkdir`** | Yes for new regular-file contenders. The recorded cause is specific and supported by the uutils source. | Keep the prior fake that **really creates the first directory**, then reports success on an existing directory. Main admits the late contender. A bare `exit 0` on the first call makes main fail for a different reason. Drop fake `ln` and `mv` from the cause test. Run 200 real rounds per proposed platform, checking one success, all other exits 75, the winner’s on-disk claim, and its successful release. Earlier Linux stress also passed on main. |
   | **1.1 — release overwrites successor** | Yes for the historical overwrite. New release writes no claim. | Sequential release-then-acquire passes on main. Have the `rm` hook perform the real removal, acquire B, save B’s bytes **inside the hook**, then return to A. Assert A reports released, B’s bytes survive, and A’s next acquire returns 75. Catches main/R1 on either platform. |
   | **1.2 — losing acquire removes successor’s directory** | Yes for a new invocation that lost the regular-file open. It has no cleanup to perform. | A static empty file surviving a contender also passes on main. Stage B’s loss, A’s release, and C’s new but incomplete claim before B continues. Assert C can finish and release. For R1, use its directory layout and false-success `mkdir`. A sandbox barrier can stage this on either platform. |
   | **1.3 — failed write appears busy or owned** | Yes for an observed short or failed write. Ambiguous writer death remains finding 4 above. | Use the real Linux `ulimit -f 0` case with `SIGXFSZ` ignored, for both `acquire` and `wait`. R1 misclassifies it. Assert exit 1, no rename, and a later acquisition. Use a targeted `BASH_ENV` writer hook for a partial prefix and failure on both platforms. |
   | **1.4 — two reads name different holders** | Yes if both message lines use the same captured record. | A stable holder passes main/R1. In sandbox `cut`/`cat` wrappers, serve A on the first owner read and switch to B before the next one. Check both `status` and busy `acquire`. This works on both platforms without a production hook. |
   | **2.1 — failed writer removes another creator’s directory** | The original foreign-directory deletion disappears. Cleanup of a reused pathname still needs findings 1 and 4 addressed. | “Whoever acquired still owns it” passes vacuously if nobody acquired. Pause A after its real directory creation, let B obtain false `mkdir` success and fail its write, then require A to finish. This catches R2. Use the real limit on Linux and an injected writer failure on either platform. |
   | **2.2 — partial ID accepted** | Yes for truncated prefixes of the specified record. | Keep the fixtures. Exercise the **matching shorter ID** for the partial `music-garden-1` and the **same ID** for `music-garden-10 `. Require acquire 75, release 1 and incomplete status. Add a complete-looking timestamp without its newline, and a malformed timestamp with a newline. Main/R2 fail the prefix cases in their native layout. Both platforms. |
   | **2.3 — failed release names the wrong holder** | Yes for a single guarded unlink of a regular file. False for the proposed legacy removal. | Read-only parent plus unchanged bytes is a good non-root Linux unlink test. It misses R2’s partial removal. Inject loss of legacy `owner`, pause B with its descriptor open, let A return, then let B finish and release. A must never authorize clearing based on A. Portable hook, plus the real Windows case in finding 5. |
   | **2.4 — contention ends `wait` with error** | Yes for a regular-file noclobber collision if the result survives the handoff. Conditional for legacy directories. | Static missing-parent and held-lock cases already pass main. Force B’s collision, let A release before B classifies it, and require B’s `wait` to retry and eventually acquire. R2 fails the lost-open ordering. Use a sandbox barrier on the attempt result. Missing parent is portable. Permission denial needs a non-root POSIX fixture or a Windows ACL. |
   | **2.5 — write test deletes its own fixture** | Yes. Starting with an absent path corrects the test. | Assert initial absence, actual creation of a regular file by this attempt, then a bounded failure. Never precreate a symlink or device. This is a correction to the test fixture and need not make every historical script fail. Real limit on Linux, injected failure on Git Bash. |
   | **3.1 — duplicate release deletes successor** | **No.** | Pause A after validation and run a second A release and B acquire. C must remain excluded throughout. Main/R3 fail. Against `5b52077`, also run C **inside the stale release’s `mv` hook while B is off-path**. Its existing after-put-back assertion misses that interval. Both platforms. |
   | **3.2 — recovery claims a later directory** | Yes for the original recovery write, which is gone. | A static failed unlink can pass R3. Force partial removal, B acquire and release, then pause C after directory creation and before publication. Resume A. C must finish and A must lack release authority. Catches R3 with portable hooks. |
   | **3.3 — retry misclassifies both ways** | Yes for new regular-file opens with an operation-local collision result. The later directory check would reintroduce the problem. | For R3, make its **first real** `mkdir` create a directory that refuses `owner`, with normal `EEXIST` thereafter. Require immediate exit 1 and zero sleeps on non-root Linux. Separately force **two consecutive** lost-open handoffs and require eventual acquisition with one winner rename. Static “held → 75” covers neither ordering. Handoff barriers are portable. |
   | **3.4 — false release under `umask 0777`** | Yes for the specific restore-and-misread path. There is no restore in the new file protocol. | Acquiring and releasing under 0777 tests the new creation mode. To catch R3, **acquire normally**, release under 0777, and inject failure after legacy `owner` was removed. Check exit status and holder after restoring fixture readability. Use non-root Linux for the permission assertion. A fake failed unlink can check result handling on either platform. |

7. **Medium — Operator-visible behavior needs two additional acceptance cases.** First, create a new-format stale claim and exercise `status`, busy `acquire`, `wait`, and the printed hand-clear command end to end. The existing dead-holder fixture always creates a directory. Also distinguish verified absence from an unreadable path in `status`. Only verified absence warrants `free`. Second, make fake AO actually update its `displayName` on rename. Today it only appends to `renames.log`, so a release can appear to restore the original name without ever observing a `[GPT]` prefix. Test a non-default name, failure of `ao session ls` during release, and an already-prefixed name. If lookup fails, skipping the best-effort rename preserves more information than replacing a custom name with the session ID. [Sandbox AO behavior](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/tests/workflow-scripts.test.mjs:42) · [Dead-holder fixture](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/tests/workflow-scripts.test.mjs:151)

I reviewed the design, the historical scripts and tests, and the platform source. I made no edits and ran no lock operations or stress rounds. The previous Linux 200-round results apply to yesterday’s design. The record says the Windows loop did not complete.

**Changes requested**

</details>

### My answers to design round 1

1. **Blocker — two releases by one session admit a third. Agreed; handled** with GPT's suggestion: a
   per-session guard, `<lock>.cmd.<session>`, created exclusively (`wx`) before a release reads the
   claim and removed after its last step, and around each single acquire attempt (dropped before
   `wait` sleeps). A command that cannot take its session's guard changes nothing and exits 1, naming
   the guard to delete if no command of that session is running. A dead command's guard blocks only
   its own session. This withdraws "deliberately not handled, 1".
2. **Blocker — a delayed old acquire can delete a new-format holder's file. Disagreed, with no
   change.** The scenario needs two old invocations whose `mkdir` *both* succeed — uutils' false
   success. The one shared lock lives in the owner's `$HOME` on Windows, where every worktree's script
   runs under Git Bash, whose `mkdir` is GNU coreutils and atomic (§ Cause); there the only old
   invocation past `mkdir` is the lock's true creator, and nothing else removes its directory (the new
   release refuses a directory without its own complete claim). CI, where uutils runs, gives every
   test its own sandbox lock and one script version. So no drain of old invocations is needed, and a
   test would have to run a script that leaves the repository on merge. Old `status` saying `free` for
   a new-format lock is cosmetic and lasts until each worktree merges `main`; old `acquire` still
   answers busy (its `mkdir` fails, its `holder` read finds no `owner`). Recorded as a known limit.
3. **High — bash's noclobber can create an empty lock on a legacy directory's removal. Agreed;
   replaced.** GPT's diagnosis (bash's `stat`-then-open without `O_EXCL` for a non-regular file)
   stands; noclobber goes. The claim moves to Node, which the script already runs, and goes one step
   further than `openSync('wx')`: Node writes the whole claim to the session's private file
   `<lock>.new.<session>.<pid>` (`wx`), then publishes it with **`fs.linkSync(private, lock)`** —
   `link(2)` on Linux, `CreateHardLinkW` on Windows — which creates the name with its complete content
   in one step, or fails `EEXIST` if anything (file or directory) is there. The outcome is the error
   code itself: none → acquired; `EEXIST` → contention; anything else → error. Checked on this machine
   with Windows Node: link onto a file → `EEXIST`, onto a directory → `EEXIST`, missing parent →
   `ENOENT`. No English message, no markers, no later look at the path.
4. **High — `made` without `written` does not prove the claim is incomplete. Agreed; gone.** With
   link publication a lock never exists without its complete claim, and **acquire never removes
   anything at the lock path** — only its own private file, before or after the link. A write that
   fails fails on the private file, and the shared path was never touched.
5. **High — failed removal of a legacy directory loses its claim. Agreed; fixed** as GPT suggests:
   release takes any lock — file or legacy directory — off its path with one `fs.renameSync(lock,
   <lock>.released.<session>.<pid>)`, then deletes that private copy. A failed rename (Windows' busy
   directory: checked, `EBUSY`, nothing moved) changed nothing, so the claim is still there to retry;
   a copy that cannot be deleted holds nothing, and release says so. The Windows busy-directory test
   stays, on a seeded legacy directory.
6. **Medium — several tests pass on the defective scripts. Agreed in part.** Fixed: the cause test
   uses yesterday's fake `mkdir` that really creates the first directory and exits 0 on an existing
   one (it must fail on `main`'s script, and I will run it there); the failed-writer race requires a
   winner, not "at most one"; the cut-short cases read as the matching shorter ID and the same ID, plus
   a complete-looking line without its newline and a malformed timestamp with one; the successor's
   claim is saved inside the hook. **Declined:** making every test fail on yesterday's heads `e047c66`,
   `eb8c021`, `39a4600` in their own layouts — the paths those findings lived in (a claim written into
   a directory, recovery, put-back, retry) do not exist in this design, so the tests that matter are
   the ones that pin this design's single steps; staging a pause *inside* Node's link or rename needs
   a production hook, which I will not add.
7. **Medium — operator-visible cases. Agreed.** The fake `ao` now applies renames to the
   `displayName` it reports; tests for a non-default name, an already-prefixed name, and `ao session
   ls` failing during release (the rename is skipped, never replaced by the ID); a new-format stale
   claim through `status`, busy `acquire`, `wait` and the printed hand-clear command; `status` says
   `free` only on `ENOENT`, and an unreadable lock is an error naming the code.

## Design, revised after round 1 (Claude)

`gpt-lock.sh` stays the entry point and the message-maker; every filesystem step that decides
anything is one call in one small Node program inside it (`node -e`, as `display_name` already is),
which reports the Node error code. The lock is `$GPT_LOCK_DIR` (a file; the variable keeps its name).
Claim: `<session> <YYYY-MM-DDTHH:MM:SSZ>\n`. A legacy lock (the old script's) is a directory with
the claim in `owner`. Paths given to Node are native (`cygpath -w` on Git Bash).

- **guard** (every command but `status`): `openSync(<lock>.cmd.<me>, 'wx')`, its pid written in it;
  `EEXIST` → `error: another gpt-lock command of <me> is running; if none is, delete <guard>` (1),
  nothing else done. Removed (`unlinkSync`) by the command that made it, as its last step; `wait`
  takes and drops it around each attempt.
- **acquire** (one attempt): write the claim to `<lock>.new.<me>.<pid>` (`wx`); fail → delete that
  private file, `error: could not write …` (1). Then `linkSync(private, lock)`; delete the private
  file either way (a leftover holds nothing). Link succeeded → `acquired` (0) and the `[GPT]` rename.
  `EEXIST` → read the claim once: mine → `acquired (already yours)` (0); another's → `busy: held by
  <claim>` + the hand-clear lines naming the same holder (75); none complete → `busy: held by a
  session still writing its claim` (75; only a legacy directory without `owner`, or a hand-made file,
  can be that now); gone already → `busy: the lock changed hands as it was read` (75). Any other code
  → `error: could not create <lock>: <code>` (1); `wait` exits at once.
- **read** (one call): a file → its content; a directory → `<dir>/owner`. A claim counts only if the
  whole content's first line matches `^<id> <timestamp>$` *and* ends in its newline. `ENOENT` on the
  lock → no lock; any other error → `error: cannot read <lock>: <code>` (1) from `status`.
- **release**: guard; read once; not a complete claim naming me → `not yours: held by …` (1),
  nothing touched. Mine → `renameSync(lock, <lock>.released.<me>.<pid>)`: fail → `error: could not
  release <lock> (<code>); it is still held by <me>` (1), nothing changed. Succeeded → delete the
  private copy (`rmSync`, recursive for a legacy directory; failure → a warning naming it, still
  `released`), `released` (0), then the rename back: the current AO name with `[GPT] ` stripped, or
  no rename if `ao` cannot say.
- **status**: read once → `held by …` with the hand-clear lines, `free` (only on `ENOENT`), or the
  read error (1). No guard: it changes nothing.
- **wait**: unchanged (acquire each minute while 75, 90 tries).
- **Unchanged:** decision 9 (no automatic break); the hand-clear line `rm -rf "<lock>"`.

**Deliberately not handled:** a lock path someone replaced by hand with a symlink; filesystems
without hard links or atomic `link`/`rename` (FAT, some network drives: `acquire` then fails with
the code, it does not misreport); a process killed while holding its session's guard (that session's
commands stop with the guard's path to delete); old-script races during the change-over, which need
uutils' `mkdir` and so cannot reach the shared lock on the owner's Git Bash (round 1's finding 2).

**The findings again, against the revision:** the cause and 1.1–3.4 as in the table above, except:
1.2, 1.3, 2.1, 2.5 and design-round finding 4 — acquire never removes anything at the lock path, and
a failed write fails on a private file; 2.3, 3.2 and design-round finding 5 — release is one rename,
which either took the holder's own claim off the path or changed nothing; 2.4, 3.3 and design-round
finding 3 — the outcome is the call's error code; 3.1 and design-round finding 1 — the per-session
guard; 1.4 and design-round finding 7 — one read, `free` only on `ENOENT`.

Tests (Git Bash and Linux CI unless marked): the many-at-once test, 200 rounds on CI and on Windows by
hand; the cause test (fake `mkdir` that creates then false-succeeds; also fails on `main`); a held
lock never overwritten; release-then-successor inside the hook; a stale claim end to end; cut-short
claims (four shapes); legacy directory read, busy, released by its holder; the Windows busy legacy
directory (Windows only); a guard held → release and acquire change nothing; a failed private write
(Linux: `ulimit -f 0`) → 1, no rename, lock free; racing failed and normal writers (Linux) → exactly
one normal winner, its claim on disk; missing parent → 1 at once for `acquire` and `wait`; a
read-only parent (Linux) → acquire 1 at once, and release 1 with the claim byte-identical; caller's
`umask 0777`; the AO-name cases of finding 7; `status` on an unreadable lock (Linux).

## GPT design review, round 2 (`gpt-6.2-astra`, `ask.sh` fresh read-only) — 2026-11-28

The GPT lock taken with origin/main's script (`wait`), released after; exit 0. The prompt carried round 1 by reference to this file, my answers and the revision. Verdict: **Changes requested** (1 Blocker, 2 High, 3 Medium).

<details><summary>GPT's review, verbatim</summary>

Hard-link publication is sound on the two stated local filesystems. Once the private regular file has been fully written and closed, `linkSync(private, lock)` publishes the complete claim in one step. An existing file or legacy directory occupies the destination name. Linux specifies that the existing name survives, and the recorded NTFS checks confirm `EEXIST` for both cases on the owner’s machine. Same-volume rename-aside also fixes the Windows busy-directory failure. **The blocker is that an old command can still delete what the new command published.** [Linux `link(2)`](https://man7.org/linux/man-pages/man2/link.2.html) · [Microsoft `CreateHardLinkW`](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-createhardlinkw) · [Node 24’s Windows libuv implementation](https://raw.githubusercontent.com/nodejs/node/v24.x/deps/uv/src/win/fs.c)

1. **Blocker — An old `acquire` can delete a new holder’s file on the owner’s Windows setup.** The exact round-1 example used uutils. The conclusion that GNU `mkdir` makes coexistence safe is wrong. This ordering uses ordinary GNU `mkdir`, one `$HOME` lock, no hand clearing, and serial commands within each session:

   1. Old A finishes its job and runs `release`. Its `rm -rf` succeeds. Pause A before its `[ ! -e "$lock" ]` check.
   2. Old B creates a fresh directory and writes B to `owner`. Pause B before its `holder` readback.
   3. A resumes. It sees B’s directory, writes **A** into B’s `owner`, and returns 1 saying A still holds the lock. A retries `release`. The directory now names A, so the retry removes it and succeeds.
   4. New C publishes its regular file and starts its job. B resumes its readback. `lock/owner` cannot be read through C’s regular file, so B takes the old failure branch and runs `rm -rf "$lock"`. D can acquire while C is running.

   **Change:** Coordinate one cutover across worktrees. Drain old invocations, including background `wait`s, and prevent another old command from starting before enabling the new protocol. A `free` snapshot is insufficient. **Test on both platforms:** Stage this ordering against the actual old script using sandbox barriers around A’s first `rm` and B’s `cut`. This is a migration counterexample to record. Keeping every historical head in permanent CI adds little. [Old acquire cleanup](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/.claude/gpt/gpt-lock.sh:42) · [Old release recovery](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/.claude/gpt/gpt-lock.sh:76)

2. **High — The guard protects a release after it enters, but a delayed duplicate can release the same session’s next job.** A finishes job 1 and issues two releases. One is descheduled before its first guard open. The other releases job 1. A later acquires for job 2. The delayed invocation now takes the free guard, reads a valid A claim, and releases job 2. B can start while job 2 runs. Both releases were issued after job 1 ended. The guard *does* close historical finding 3.1’s precise interleaving, where both releases had already validated A before B acquired.

   **Change:** Specify who prevents an outstanding release from one job surviving into the next acquisition by that session. The smallest contract is to require the caller to join all prior release invocations before reacquiring. If the lock itself must tolerate delayed duplicates across jobs, `release` needs an acquisition token supplied by its caller. Reading a token from the current lock at release time has the same defect. **Test on both:** Pause an old-job release immediately before guard entry and resume it after same-ID reacquisition. Separately pause a release *after* validation and verify a duplicate cannot enter or disturb the successor. [Guard and release design](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/reviews/TUN-123-gpt-lock-race.md:508)

3. **High — An ordinary guard failure can strand a live session, and the recorded PID can point to a process that already exited.** `openSync('wx')` can succeed and the ensuing PID write can fail. A guard left on that path makes every later `acquire`, `release`, and `wait` by A exit 1. If A already holds the public lock, every other session remains excluded too. Also, if the PID belongs to a short-lived `node -e` helper, it can be gone while Bash is still inside the guarded command. Clearing the guard on that evidence lets a second A command enter. The first command’s final unlink can then remove the second command’s guard.

   **Change:** Drop the PID write unless the named process owns the entire guarded interval. Track successful exclusive creation separately, clean up on every ordinary exit from that point, and allow only the creator to unlink once. Keep the guard through the AO rename. If final guard cleanup fails, report the exact guard path **and whether public acquisition or release already succeeded**. Manual clearing requires the guarded command and any child still performing its work to have ended. **Test on both:** Inject failure immediately after guard creation and at final unlink. Verify recovery for the same ID, preservation of a pre-existing guard, and the public lock’s actual state. A `wait` hitting its own occupied guard must exit 1 with zero sleeps. A `wait` sleeping after public contention must hold no guard. [Guard lifecycle](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/reviews/TUN-123-gpt-lock-race.md:508)

4. **Medium — PID-based sibling names do not establish ownership.** A private file can survive a crash or cleanup failure. On PID reuse, `wx` then fails with `EEXIST`. The proposed “fail → delete that private file” removes an entry this attempt never created. The release destination has a related problem. `renameSync` can replace an existing destination file, and an old nonempty destination directory can prevent an otherwise valid legacy release. [Acquire and release paths](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/reviews/TUN-123-gpt-lock-race.md:512) · [Linux `rename(2)`](https://man7.org/linux/man-pages/man2/rename.2.html) · [Windows libuv rename flags](https://raw.githubusercontent.com/libuv/libuv/v1.x/src/win/fs.c)

   **Change:** Clean up a private file only after its exclusive open succeeded. A simpler acquire can use the exclusively created **session guard itself** as the staging file, write the claim through its descriptor, close it, link it, and finally unlink the guard name. Never modify its contents after linking. For release, a guarded `unlinkSync` suffices for a new-format regular file. Reserve rename-aside for legacy directories, into a fresh private directory with an absent destination. **Test on both:** Seed a colliding sibling with sentinel bytes and require them to survive. Force private cleanup failure after successful publication or removal and verify the reported result and successor’s claim.

5. **Medium — Reading a legacy claim requires two filesystem operations with different error meanings.** A reader can get `EISDIR` at `lock`, then `ENOENT` at `lock/owner` while the legacy directory is still present. Reporting `free` would be wrong. Alternatively, the directory can be released and replaced by a regular claim between those reads. The child lookup can then return `ENOTDIR`. A waiter that already got `EEXIST` from publication can exit 1 on an ordinary handoff. The revision specifies a vanished path but leaves this type change unresolved.

   **Change:** Classify errors by the operation and path that produced them. A top-level `ENOENT` can produce `free`. A missing legacy `owner` after observing a directory can conservatively report an incomplete claim. A directory-to-file handoff can produce “changed hands” and 75 for the contender. Preserve genuine read errors such as `EACCES`, and derive both hand-clear lines from the same captured claim. **Test on both:** Stage a stable empty legacy directory, a directory-to-file handoff between reads, and two successive handoffs during one `wait`. Require eventual acquisition and exactly one winner rename. Exercise real unreadability as non-root on Linux or inject the read error on either platform. [Read specification](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/reviews/TUN-123-gpt-lock-race.md:515)

6. **Medium — Two proposed failure tests can pass without reaching the operation under review.** With `ulimit -f 0`, the **guard PID write** can fail before any private claim write. With a read-only parent, `release` cannot create its guard, so exit 1 and byte-identical claim data prove nothing about failed rename. The current `wait` test likewise exhausts one waiter, releases the holder, and starts a *different* waiter. [Proposed tests](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/reviews/TUN-123-gpt-lock-race.md:547) · [Current wait test](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/tests/workflow-scripts.test.mjs:230)

   **Change:** Assert that the targeted operation was reached. On **both platforms**, a sandbox-only Node preload can wrap the real `fs` method, filter by operation and path, and pause immediately before or after the real call. No pause inside a syscall or production hook is necessary. Add these cases:

   - Fail a claim write after exclusive creation, once with zero bytes and once after a prefix. Require exit 1 for `acquire` and `wait`, no AO rename, and successful acquisition by a fresh session. Keep the real Linux size-limit case when it reaches the claim write.
   - Fail public removal **after** guard admission and ownership validation. Require the original claim to remain readable and releasable on retry. Keep the real Windows busy-directory case with a seeded legacy directory.
   - Pause immediately after real public removal, let B acquire, and save B’s exact bytes **there**. Resume A with private cleanup succeeding and failing. B’s bytes must survive and C must receive 75.
   - In the 200-round run, require one exit 0, every loser 75, the winner’s complete on-disk claim, and successful release by that winner. The recorded Linux rounds exercised yesterday’s implementation. [Node preload option](https://nodejs.org/api/cli.html#--require-module)

**Disposition of the earlier findings**

| Requirement | Round-2 disposition |
|---|---|
| Cause | **Closed for revised contenders.** The uutils false-success branch is documented in source, and revised election bypasses it. Keep the fake that really creates the first directory and demonstrates failure on main. [uutils 0.10.0 source](https://raw.githubusercontent.com/uutils/coreutils/0.10.0/src/uu/mkdir/src/mkdir.rs) |
| PR 1.1 / 1.2 / 1.3 / 1.4 | **Closed in the revised protocol:** no release recovery write, no acquire deletion at the public path, no publication of a partial write, and one captured claim for both diagnostic lines. Old 1.1 remains reachable during coexistence. |
| PR 2.1 / 2.2 / 2.3 | **Closed after cutover:** failed private writes leave foreign directories alone, truncated records confer no authority, and failed legacy rename preserves `owner`. |
| PR 2.4 / 2.5 | **Partial:** publication preserves the original collision code, but the subsequent legacy read can still abort `wait`. The write-failure fixture still needs proof that it reached the claim write. |
| PR 3.1 / 3.2 / 3.3 / 3.4 | **3.1 closed for overlapping validated releases**, with the cross-job limit in finding 2. **3.2 and 3.4 closed** by eliminating recovery. **3.3 partial** for the legacy handoff in finding 5. Carry forward the explicit creation-mode rule and verify under caller `umask 0777`. |
| Design round 1, findings 1–7 | **1** closed for its original interleaving. **2** open on Windows. **3, 4, 5** closed for the cited noclobber, ambiguous-publication cleanup, and busy-directory defects. **6** partial because failure-stage coverage is missing. **7** addressed for AO names and new-format stale claims, partial for legacy status and handoffs. |

This was a read-only design review. The revised script does not yet exist, so the interleavings above are source-derived and the revised 200-round result is pending.

**Changes requested**

</details>

### My answers to design round 2 (the last pre-approved design round; from here, build)

1. **Blocker — an old `acquire` can delete a new holder's file, on the owner's Windows setup.
   Agreed that the ordering is real; disagreed that it is this change's Blocker; no code change; the
   cut-over goes to the owner.** GPT's chain starts with step 3 — old A's release writing A over old
   B's fresh claim — which is round 1's Blocker 1.1 *in `origin/main`'s script*, and by the end of step
   3 old B is already running with no lock behind it, before any new-format session takes part. The
   new script cannot reach into an old script's `rm -rf`; what it can do is not add a hazard of its
   own, and it adds none. The exposure ends as each worktree merges `main` (every worker does before
   its next PR). How to cut over — merge as is, or drain GPT jobs first — is a coordination decision,
   sent to the owner with options; no test against the old script, which leaves the repository on merge.
2. **High — a delayed duplicate release can release the same session's next job. Disagreed; a
   contract, written down.** The release was issued before the session's next acquire and is still not
   running when that acquire returns and the next job starts. A lock cannot tell a stale release from a
   current one without a token the caller keeps — an interface change for every caller (`CLAUDE.md`,
   the skills, the briefs), out of this ticket's scope. The header now says it: a session never
   acquires while an earlier release of its own may still be running. The guard does close round 3's
   finding 3.1 as GPT confirms.
3. **High — guard failures can strand a session. Agreed in part.** No PID is written (the guard is
   empty, or holds the claim being staged — 4 below), so there is no PID to mislead and no write to
   fail after a bare guard is created. Only the command that created the guard removes it, once, in a
   `finally`. If that removal fails, the command says so, naming the guard and what it did
   (`acquired` / `released` / nothing). **Declined:** keeping the guard through the AO rename — the
   rename is cosmetic, not lock state, and the guard would then span two more processes.
4. **Medium — PID-based sibling names do not prove ownership. Agreed; fixed** as GPT suggests:
   acquire stages the claim **in the guard itself** — created `wx`, the claim written through its
   descriptor, closed, linked to the lock, then the guard name unlinked; nothing is written after the
   link, and a file is only ever removed by the command whose `wx` open created it. Release unlinks a
   new-format lock (`unlinkSync`, one step); a legacy directory is renamed into a fresh private
   directory (`mkdtempSync`) so the destination is always absent, then deleted.
5. **Medium — a legacy read is two operations. Agreed; fixed:** the reader classifies by which
   operation failed and retries the whole read (up to three times) when the lock changed type between
   them (`ENOTDIR`, or `ENOENT` on `owner` with no directory left); a stable directory without `owner`
   reads as *still writing its claim*; a top-level `ENOENT` is the only `free`.
6. **Medium — two failure tests could pass without reaching their operation. Agreed; fixed** with
   GPT's suggestion, a sandbox-only Node preload (`NODE_OPTIONS=--require`) that wraps the real `fs`
   call for one path: fail the claim write after zero bytes and after a prefix (both platforms); fail
   release's unlink after admission and validation (both); after A's real unlink, run B's acquire and
   save B's bytes there (both); swap a legacy directory for a file between the two reads (both). Each
   test asserts the targeted call was reached. `wait`: a fake `sleep` that counts its calls and can
   release the holder mid-wait.

## Build (Claude) — where it departs from the revised design

Built as revised, with design round 2's answers. Departures, each deliberate:

- **The guard is the staging file** (round 2, finding 4): no `<lock>.new.*` file exists; the claim is
  written into the guard through the descriptor its `wx` open returned, the descriptor is closed, the
  guard is linked to the lock, and the guard's name is unlinked in a `finally`.
- **Release unlinks a new-format lock** (`unlinkSync`); only a legacy directory is renamed, into a
  fresh `mkdtempSync` directory. A failed `unlinkSync` or `renameSync` reports `could not release …
  (<code>); it is still held by <me>`.
- **The reader retries up to three times** when a legacy lock changes type between its two reads; a
  third change reads as `changed` — `busy … changed hands` (75) for a contender, `not yours: held by
  nobody` for a release, and `status` says to run it again.
- **A guard the command could not remove** is reported after the result, naming the guard and what the
  command did (`the lock is yours` / `the lock was not taken` / `released` / `nothing released`).
- `display_name` and the AO rename are unchanged, outside the guard.
- **Test helpers:** a sandbox-only Node preload (`NODE_OPTIONS=--require`) wraps one `fs` call for one
  file name, once, and logs that it was reached; the fake `sleep` counts its calls and can run a
  one-shot hook; the fake `ao` applies renames to the `displayName` it reports.

**Tests against main's script:** the cause test (*with a mkdir that exits 0 on an existing directory…*)
fails on `origin/main`'s script where the bug is — the late session got the lock: `actual: 0, expected:
75` — and passes on this one (Git Bash, checked).

## Owner's decisions

- **D5 — the cut-over (2026-11-28, through the coordinator, 3:5x PM): option B, the strict drain.**
  The owner merges the new lock last, only while no GPT job is running and no session holds or waits
  on the old lock; after the merge, every live worker merges `origin/main` before its next GPT call.
  The coordinator enforces it at merge time. (Options were: A, merge as is and tell workers to merge
  `main`; B, strict drain; C, a new lock path — not recommended.) This answers design round 2's
  finding 1 operationally; the script is unchanged by it.
- **Design round 2's finding 2 (High, a delayed duplicate release across the session's next job),
  which I declined:** shown to the owner, not decided; the PR review's verdict on it goes to the owner.

## GPT test pass (`gpt-6.2-astra`, `ask.sh` fresh workspace-write) — 2026-11-28

A first attempt (3:46 PM) was stopped part-way to give the GPT lock to TUN-137, on the coordinator's word; nothing of it was kept. The fresh run, 4:00–4:15 PM, under the lock taken with origin/main's script, released after; exit 0. It added `tests/gpt-lock-extra.test.mjs` (29 tests).

<details><summary>GPT's report, verbatim</summary>

Added 29 tests in [gpt-lock-extra.test.mjs](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/tests/gpt-lock-extra.test.mjs). On Windows 11 with Git Bash and Node 24.15.0, **22 passed, 5 failed, and 2 were skipped**. All five failures are script defects. This was the only file changed. Every lock invocation used a temporary sandbox and fake `ao`.

**The staged races preserved mutual exclusion.** Exactly one session won each of the three simultaneous-acquire rounds. A duplicate release was refused after ownership validation. A successor’s exact claim survived even when the previous holder failed to remove its guard. One waiter also survived two consecutive handoffs, held no guard during either sleep, and acquired on its third attempt.

| Severity | Failing case | Actual result |
|---|---|---|
| Medium | [Case-distinct session IDs](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/tests/gpt-lock-extra.test.mjs:344) | Windows resolves the guards for `A` and `a` to the same file. `A` won, but `a` exited **1** instead of **75** and offered a command that would delete `A`’s live guard. |
| Medium | [Hand-clear command for a literal dollar sign](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/tests/gpt-lock-extra.test.mjs:313) | For a lock named `invoice $YEAR`, `status` printed the path in double quotes. Copying that command would expand `$YEAR` and could remove a different path. The test inspected the command without executing it. |
| Medium | [Guard cleanup failure inside `wait`](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/tests/gpt-lock-extra.test.mjs:164) | After a busy attempt failed to remove its guard with `EBUSY`, `wait` slept once, encountered its own leftover guard, and exited 1 saying another command was running. It discarded the original cleanup warning. The holder’s claim survived. |
| Low | [Leading dash in a valid ID](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/tests/gpt-lock-extra.test.mjs:305) | Session `-v` acquired and released correctly. Node interpreted the ID as its version flag during display-name lookup. The AO name became `[GPT] v24.15.0` on acquire and `v24.15.0` on release. |
| Low | [Failed cleanup after a failed legacy rename](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/tests/gpt-lock-extra.test.mjs:326) | Injected `EBUSY` at rename and `EACCES` at cleanup left an empty `lock.released-*` directory. The diagnostic omitted its path. The original claim survived and release succeeded on retry. |

**One source-only defect, Low.** A POSIX lock path containing a literal newline truncates the legacy cleanup warning because Bash takes only the first line of Node’s result. Windows cannot create the newline or tab filenames, so those two tests were skipped. [Result parser](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/.claude/gpt/gpt-lock.sh:134)

**One deliberate departure I disagree with.** After three legacy type changes, `release` prints `not yours: held by nobody`. The test passes against the documented behavior, but the reader established only that ownership changed during observation. The refusal is correct. Its message should say ownership could not be determined. [Changed-hands tests](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/tests/gpt-lock-extra.test.mjs:225)

The existing suite initially recorded **16 passed, 2 fixture-setup failures, and 4 POSIX skips**. Both affected tests passed on isolated reruns, giving 18 distinct Windows passes. I used `GPT_LOCK_ROUNDS=3`. The review record documents the original `mkdir` cause and now records the owner’s strict-drain cutover decision. [Cause](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/reviews/TUN-123-gpt-lock-race.md:5) · [Cutover decision](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-68/reviews/TUN-123-gpt-lock-race.md:684)

</details>

### My answers to the test pass

All five failing cases were reproduced as GPT reported and fixed; the file is kept.

1. **Medium — case-distinct IDs share a guard on Windows. Agreed; fixed:** session IDs must be lower
   case and start with a letter or digit (`^[a-z0-9][a-z0-9._-]*$`), as AO's are, so no two sessions'
   guards are one file on a case-blind filesystem. GPT's case-collision test is replaced by refusals
   of `A`, `Mix.ed`, `-v` and `.x` in its invalid-ID test.
2. **Medium — the hand-clear command expands `$`. Agreed; fixed:** every printed command quotes its
   path in single quotes (`shq`), `'` escaped; GPT's test now also checks the exact command.
3. **Medium — `wait` loses its own stuck guard's warning. Agreed; fixed:** a busy attempt whose guard
   could not be removed now exits 1 (not 75) with the warning, so `wait` stops at once and says why. GPT's
   row expecting 75 for a plain `acquire` in that state is changed to 1: busy is wrong when the session
   cannot even start its next attempt.
4. **Low — a leading dash. Agreed; fixed** by 1 (refused). GPT's dash test is removed.
5. **Low — the leftover private directory after a failed legacy rename is not named. Agreed; fixed:**
   the release error now carries the path, printed as a warning.
6. **Low (by reading) — a lock path with a newline truncates a warning. Declined:** the lock path is
   `$HOME/...` or `GPT_LOCK_DIR`; a newline in it is not a case worth parsing for. GPT's newline test is
   removed; its tab test is kept (Linux-only), as the result parser keeps the rest of the line whole.
7. **GPT's disagreement — after three type changes release said "held by nobody". Agreed:** it now
   says `not yours: the lock changed hands as it was read; try again`.

Also changed in GPT's file: its sandboxes moved from `tests/` to the OS temp directory (a crashed run
would have left them in the repository), and its session IDs lower-cased. GPT also reported that on its
first run of the existing suite two tests failed in fixture setup and passed on rerun; it did not say
which, and neither my runs (Git Bash, all 63) nor CI's have seen it — noted, not chased.

**Tests after the fixes (Git Bash):** the gpt-lock tests of both files, 43/48 pass, 5 skipped (the four
POSIX-only tests of `workflow-scripts.test.mjs` and GPT's tab test).

## PR review, round 1 on #205 (`gpt-6.2-astra`, `ask.sh` fresh read-only) — head `235868e`

The GPT lock taken with origin/main's script (4:24 PM), released after (4:27); exit 0. Verdict: **Changes requested** (1 High, 2 Medium, 1 Low); on the owner's question (design round 2, finding 2): acceptable as a documented caller contract.

<details><summary>GPT's review, verbatim</summary>

**High — The printed hand-clear command can delete a live successor’s lock.** The new handoff test already stages the failure. `status` reads A, A releases, and B acquires before `status` returns. The output still tells the owner to check A and run `rm -rf` on the public path. If A has since exited and has no review running, both printed conditions are true. Following the instructions removes B’s claim and lets C acquire while B is working. Reading the claim once fixed the disagreement between the two output lines. It did not make the command safe to use later. Route manual clearing of an identified holder through an ownership check under that holder’s guard. Reserve unconditional removal for a coordinated drain when the holder cannot be identified or the guard itself needs clearing. **Missing test:** extend the existing handoff case to execute the printed recovery command inside the sandbox after B acquires. Require B’s exact claim to survive and C to receive 75. Keep the existing case where clearing a genuinely stale claim succeeds. [Hand-clear instructions](https://github.com/pad29/music-garden/blob/235868eb8724b09a8392aeffb81713dff92051b8/.claude/gpt/gpt-lock.sh#L156-L167) · [Existing handoff test](https://github.com/pad29/music-garden/blob/235868eb8724b09a8392aeffb81713dff92051b8/tests/gpt-lock-extra.test.mjs#L178-L189)

**Medium — A Node diagnostic can turn a successful acquisition into exit 1.** `lockop` merges stderr into stdout and treats the first line as the result. For example, with `NODE_OPTIONS=--inspect=0`, Node prints its inspector address to stderr at startup, then the helper publishes the claim and prints `acquired`. Bash parses the inspector banner, returns an error, and skips the `[GPT]` rename. The caller sees failure while every other session is locked out. The same parsing error can report failure after a successful release. Parse stdout alone, preserve stderr for diagnostics, and check the helper’s exit status. **Missing test:** use a sandbox preload that writes a diagnostic to stderr before the operation. Require acquire and release to return 0, perform their renames, and leave the expected public state after each command. [Result parser](https://github.com/pad29/music-garden/blob/235868eb8724b09a8392aeffb81713dff92051b8/.claude/gpt/gpt-lock.sh#L139-L148) · [Node inspector output](https://nodejs.org/api/cli.html#--inspect-publish-uidstderrhttp)

**Medium — A trailing slash on `GPT_LOCK_DIR` breaks a previously valid configuration.** On Linux, with `GPT_LOCK_DIR=/tmp/example/lock/`, the guard becomes `/tmp/example/lock/.cmd.a`. When the lock is free, guard creation fails with `ENOENT`. When a legacy directory exists, release creates its private destination *inside* the directory it is about to rename, so the holder cannot release it. Normalize the lock pathname before deriving the guard and release-directory names. **Missing test:** use a sandbox override ending in `/`. Exercise acquire and release from a free path, then seed a legacy directory and require its holder to release it with no leftovers. [Path setup](https://github.com/pad29/music-garden/blob/235868eb8724b09a8392aeffb81713dff92051b8/.claude/gpt/gpt-lock.sh#L37-L49) · [Guard creation](https://github.com/pad29/music-garden/blob/235868eb8724b09a8392aeffb81713dff92051b8/.claude/gpt/gpt-lock.sh#L92-L99) · [Legacy release](https://github.com/pad29/music-garden/blob/235868eb8724b09a8392aeffb81713dff92051b8/.claude/gpt/gpt-lock.sh#L120-L128)

**Low — The 200-round test does not establish that each winner successfully released.** It checks the word `released`, ignores the exit code, and checks a leftover list that deliberately excludes the public lock. The next round uses a new pathname. A round that prints `released` but leaves its claim behind can therefore pass. **Missing assertion:** in every round, require release exit 0 and verify that the public path is absent before advancing. [Stress-test assertions](https://github.com/pad29/music-garden/blob/235868eb8724b09a8392aeffb81713dff92051b8/tests/workflow-scripts.test.mjs#L114-L135)

**Owner’s question — Acceptable as a documented caller contract.** Before reacquiring, the session must wait for **every release it previously issued** to finish, including one that has yet to enter the guard. At that point the delayed-duplicate scenario is excluded. If the caller permits such a release to survive into job 2, it presents exactly the same session ID and command as job 2’s legitimate release. Reading the current claim again cannot distinguish them. I would keep the callers’ commands and accept the header contract. The guard covers the separate historical race between releases that have reached ownership validation. [Caller contract](https://github.com/pad29/music-garden/blob/235868eb8724b09a8392aeffb81713dff92051b8/.claude/gpt/gpt-lock.sh#L14-L28) · [Validated-release regression test](https://github.com/pad29/music-garden/blob/235868eb8724b09a8392aeffb81713dff92051b8/tests/gpt-lock-extra.test.mjs#L366-L384)

I reviewed the five changed files at `235868eb8724b09a8392aeffb81713dff92051b8` against `origin/main`. The record identifies the original `mkdir` failure, and hard-link publication addresses that cause. I accept D5’s strict drain for cutover. This was a source review. I made no edits, ran no lock commands or tests, and did not independently verify the pending current-head runs.

Changes requested

</details>

### My answers to PR review round 1

1. **High — the printed hand-clear command can delete a successor's lock. Agreed; fixed.** For a named
   holder the line is now `AO_SESSION_ID=<holder> bash '<script>' release`: a release as that holder,
   which removes only a claim that is still its own, under its guard — so a line printed before the lock
   changed hands refuses (`not yours: held by <successor>`). Only a lock that names no holder (empty or
   cut-short claim, legacy directory without `owner`) gets `rm -rf '<lock>'`, with the condition "once no
   session is running a gpt-lock command or a GPT job". Decision 9 holds: nothing is broken
   automatically; the owner still runs the line by hand. Tests: GPT's handoff test now runs the printed
   line after `b` acquired (`b`'s bytes survive, `c` gets 75); a new test does the same with a stale
   claim, and checks the outright line for an anonymous lock; the dead-holder test runs the new line.
2. **Medium — a Node diagnostic on stderr turns success into exit 1. Agreed; fixed:** the result is read
   from Node's stdout alone (stderr passes through to the caller), and a non-zero exit from Node is an
   error. Test: a preload that prints an inspector-style line to stderr; acquire and release exit 0, the
   claim is published and removed, both renames happen.
3. **Medium — a trailing slash on `GPT_LOCK_DIR`. Agreed; fixed:** trailing slashes are stripped before
   the guard and private names are derived. Test: acquire and release through `lock/`, the same lock as
   `lock`, and a legacy directory released through `lock/` with nothing left beside it.
4. **Low — the 200-round test did not check each release. Agreed; fixed:** every round requires the
   winner's release to exit 0 and the lock to be gone.

**On the owner's question:** GPT's verdict on design round 2's finding 2 is "Acceptable as a documented
caller contract." The header contract stays.

All three new tests fail on `235868e`'s script and pass on this one (Git Bash, checked).

## PR review, round 2 on #205 (`gpt-6.2-astra`, `ask.sh` fresh read-only) — head `24a469d`

The GPT lock taken with origin/main's script (4:35 PM), released after (4:37); exit 0. The prompt carried round 1, what changed, and the delta `235868e..24a469d`. Verdict: **Changes requested** (1 High, 3 Medium); round 1's four findings: fixed.

<details><summary>GPT's review, verbatim</summary>

I reviewed `235868eb8724b09a8392aeffb81713dff92051b8` through `24a469dc8995675715499895efcfadaf8abe8dbd`, including the full lock script at the new head. The guarded release fixes the A-to-B handoff race. The printed recovery command still depends on which shell runs it.

| Round‑1 finding | Disposition |
|---|---|
| High — hand-clear can delete B’s claim | **Fixed for the reported interleaving.** When the command reaches the same lock, release as A takes A’s guard, sees B, and refuses. The handoff test now executes the command, checks B’s exact bytes, and requires C to receive 75. |
| Medium — Node stderr can turn success into failure | **Fixed.** `lockop` parses stdout alone and requires a zero Node exit status. The diagnostic test checks both operations, both AO renames, and the public lock state. |
| Medium — trailing slash breaks acquire and legacy release | **Fixed for lock filenames.** Normalization happens before the guard and private paths are derived. The test covers contention through the slash-free spelling and release of a legacy directory. |
| Low — stress test can miss a failed release | **Fixed.** Each round checks exit 0, the `released` message, and absence of the public path before advancing. |

**Required changes and missing tests**

1. **High — Bind the printed command to the lock that produced it.** `GPT_LOCK_DIR=/tmp/alternate/lock` can be set for just the `status` invocation. Pasting its named-holder command in the very same shell then releases against the default lock. If both paths contain a claim for A, the command reports `released`, removes the unrelated claim, and leaves the inspected lock in place. The current recovery tests inherit `sb.env`, which masks this. Print the absolute, shell-quoted lock path as an explicit `GPT_LOCK_DIR` assignment on the named-holder command. Use the absolute path for anonymous recovery too. **Test:** Put A claims at two paths inside one sandbox. Obtain the line for the first using a relative override, then run it from another directory with the second path in the environment. Require only the first claim to disappear and the second to remain byte-identical. [Recovery command at the reviewed head](https://github.com/pad29/music-garden/blob/24a469dc8995675715499895efcfadaf8abe8dbd/.claude/gpt/gpt-lock.sh#L165-L173)

2. **Medium — Resolve the script path for a bare-filename invocation.** From `.claude/gpt`, `bash gpt-lock.sh status` leaves `self` as `gpt-lock.sh` on Linux. The `*/*` branch is skipped. Pasting the line from the repository root can fail or invoke another file with that name. `shq` handles shell quoting once the intended path is known. Resolve the actual script to an absolute path for this invocation too, and make directory resolution independent of `CDPATH`. **Test:** Invoke a sandbox copy as `bash gpt-lock.sh status` from a directory whose name contains a space, an apostrophe, and a literal `$`. Execute the printed line from another directory on Git Bash and Linux and require the stale sandbox claim to be released. [Script path resolution](https://github.com/pad29/music-garden/blob/24a469dc8995675715499895efcfadaf8abe8dbd/.claude/gpt/gpt-lock.sh#L39-L45)

3. **Medium — Give a recoverable instruction for a legacy holder that `release` rejects.** A legacy `owner` line beginning with `A` and followed by a valid timestamp passes `claimRe`. `status` therefore prints `AO_SESSION_ID=A … release`, but the script rejects `A` before reading the lock. Every retry leaves the stale directory in place. Keep the lowercase admission rule and route an unreleasable holder to the coordinated-drain recovery instructions. **Test:** Seed that legacy directory, verify the diagnostic identifies the recorded holder and requires a drain, then prove the printed recovery works inside the sandbox. [Session validation and claim parsing](https://github.com/pad29/music-garden/blob/24a469dc8995675715499895efcfadaf8abe8dbd/.claude/gpt/gpt-lock.sh#L49-L67)

4. **Medium — Reject a filesystem root as a lock path.** The slash loop correctly preserves `/`. The problem comes afterward. On Linux, `status` can read `/` as a legacy directory with no `owner` and print `rm -rf '/'`. A Git Bash drive root can likewise produce a recursive removal instruction for `/c`. Draining GPT sessions does nothing to make a drive root disposable. Reject root paths before lock I/O or recovery output. **Test:** Exercise the path validation for `/`, repeated root slashes, and a Windows drive root using isolated path-validation cases. Require an error and no removal instruction, without running a lock operation on a real root. [Path setup](https://github.com/pad29/music-garden/blob/24a469dc8995675715499895efcfadaf8abe8dbd/.claude/gpt/gpt-lock.sh#L39-L45) · [Anonymous recovery](https://github.com/pad29/music-garden/blob/24a469dc8995675715499895efcfadaf8abe8dbd/.claude/gpt/gpt-lock.sh#L165-L173)

This was a static review. I made no edits, ran no lock commands or tests, and did not independently verify the current-head stress run or CI result. The documented caller contract for delayed duplicate releases remains acceptable.

Changes requested

</details>

### My answers to PR review round 2

1. **High — bind the printed line to its lock. Agreed; fixed:** the lock path is made absolute (a
   relative `GPT_LOCK_DIR` is taken from the current directory) and printed into the line:
   `GPT_LOCK_DIR='<lock>' AO_SESSION_ID=<holder> bash '<script>' release`. Test: two locks claimed by
   the same holder; the line printed for the first (relative override) is run from another directory
   with the second in the environment — only the first is cleared, the second byte-identical.
2. **Medium — a bare-name invocation prints a relative script path. Agreed; fixed:** the script's
   directory is always resolved (`CDPATH` cleared). Test: a copy run as `bash gpt-lock.sh status`, with
   `CDPATH=/`, from a directory named `it's $HOME dir`; its line, run from elsewhere, releases.
3. **Medium — a legacy holder the script refuses gets an unusable line. Agreed; fixed:** a claim whose
   holder is not a valid session ID gets the drain line (`no session can release as <holder>; once no
   session is running a gpt-lock command or a GPT job, clear it: rm -rf '<lock>'`). Test: an old-format
   claim by `Music-Garden-3`; its line clears it.
4. **Medium — a filesystem root as the lock path. Agreed; fixed:** `/` (and repeated slashes) and a Git
   Bash drive root (`/c`, so `C:\`) are refused before any lock I/O. Test: `/`, `///`, `/c`, `/c/`, and on
   Windows `C:\`, `C:/`, for status, acquire and release — exit 1, no `rm -rf` printed.

All four new tests fail on `24a469d`'s script and pass on this one (Git Bash, checked; running them on
the old script created nothing at `/` or `C:\`, checked).

## PR review, round 3 on #205 (`gpt-6.2-astra`, `ask.sh` fresh read-only) — head `b5f58bd`

The GPT lock taken with origin/main's script (4:44 PM), released after (4:45); exit 0. The prompt carried round 2, what changed, and the delta `24a469d..b5f58bd`. Verdict: **Changes requested** (1 High, 1 Medium, 1 Low); round 2: three fixed, the root check partial.

<details><summary>GPT's review, verbatim</summary>

Three round-2 findings are fixed at `b5f58bd1cf8d65c78773e65ee6d7f9b73ee9b978`. Filesystem-root rejection is partial. I found no regression in guarded release or the A-to-B handoff.

| Round-2 finding | Disposition |
|---|---|
| Bind recovery to the inspected lock | **Fixed for the reported case.** The printed command carries the absolute, shell-quoted `GPT_LOCK_DIR`. The regression test changes both the working directory and the inherited override, then checks the second claim byte-for-byte. |
| Resolve a bare script filename | **Fixed.** The script resolves `./gpt-lock.sh` with `CDPATH` cleared. The test executes the printed command from another directory and verifies release. |
| Recover a legacy claim with an inadmissible holder ID | **Fixed.** The diagnostic names the recorded holder, requires a full drain, and prints a command that the test uses to clear the legacy directory. One **Low** documentation correction remains. The header still says outright removal happens only when the claim names no holder. It should also mention a named holder whose ID `release` rejects. [Script header](https://github.com/pad29/music-garden/blob/b5f58bd1cf8d65c78773e65ee6d7f9b73ee9b978/.claude/gpt/gpt-lock.sh#L30-L36) |
| Reject filesystem roots | **Partial.** The listed literal spellings are rejected. The check also rejects ordinary Linux lock paths and misses other spellings of a root. |

**Required code changes and missing tests**

1. **High — Stop on a failed lock-path conversion.** If `cygpath -u` fails with empty stdout, line 41 assigns an empty string to `lock` and execution continues. The new relative-path branch turns that into `$PWD/`, then strips the slash. From a worktree with no `owner` file, `status` can consequently identify the worktree itself as an incomplete legacy lock and print a recursive removal command for it. Check conversion success and nonempty output before using the result, including the conversion back to the native path. **Test case:** In the sandbox, make a fake `cygpath` fail with empty stdout for the supplied lock. Require exit 1, no lock operation, and no recovery command. [Path conversion and fallback](https://github.com/pad29/music-garden/blob/b5f58bd1cf8d65c78773e65ee6d7f9b73ee9b978/.claude/gpt/gpt-lock.sh#L39-L49)

2. **Medium — Validate roots according to the host’s path rules.** On Linux, `/x` is a valid lock filename, but `/[A-Za-z]` rejects it as a drive root. Conversely, `/tmp/..` passes the check and `status` can read the POSIX root as a legacy directory. A Windows UNC share root such as `//server/share` also misses both patterns and can produce a recursive removal instruction for the share. **Test cases:** Accept `/x` in POSIX path validation, reject `/tmp/..` there, and reject a UNC share root in Windows path validation. Exercise these as path strings with lock I/O stubbed. The current test passes real roots to the script, so a regression in the guard can reach the host filesystem before the assertion fails. [Root check](https://github.com/pad29/music-garden/blob/b5f58bd1cf8d65c78773e65ee6d7f9b73ee9b978/.claude/gpt/gpt-lock.sh#L43-L49) · [Root test](https://github.com/pad29/music-garden/blob/b5f58bd1cf8d65c78773e65ee6d7f9b73ee9b978/tests/workflow-scripts.test.mjs#L694-L710)

This was a read-only source review. I made no edits and ran no lock commands or tests. The current-head Windows stress run and Linux CI were pending in the supplied evidence.

Changes requested

</details>

### My answers to PR review round 3

1. **High — a failed path conversion becomes the current directory. Agreed; fixed:** every `cygpath`
   conversion (lock path both ways, the script's path) is checked for success and non-empty output;
   otherwise `error: could not convert …` and exit 1 before anything else. Test: a fake `cygpath` that
   fails, and one that prints nothing — `status`, `acquire` and `release` exit 1, nothing printed names a
   lock, nothing is made in the current directory.
2. **Medium — roots by the host's own path rules. Agreed; fixed:** my hand-written `/<letter>` pattern
   is gone (it refused `/x` on Linux). Refused before any lock I/O: `/` itself (on Git Bash, its install
   directory), any path with a `.` or `..` part, and whatever Node's `path.resolve` makes its own parent
   (`C:\`, `\server\share`, `/`). Test (read-only `status` only, so even a regression could not touch a
   root): `/`, `///`, `/tmp/..`, `/tmp/./x`, and on Windows `/c`, `/c/`, `C:\`, `C:/`,
   `//no-such-server.invalid/share` refused; `/gpt-lock-no-such-file-x` reads `free`. Known cost: a
   relative `GPT_LOCK_DIR` written `./lock` is refused too (write `lock`).
3. **Low — the header's outright-removal sentence. Agreed; fixed.**

Both changed tests fail on `b5f58bd`'s script and pass on this one (Git Bash, checked).

## PR review, round 4 on #205 (`gpt-6.2-astra`, `ask.sh` fresh read-only) — head `90e92b8` — the last round under the cap

The GPT lock taken with origin/main's script (4:55 PM), released after (4:56); exit 0. The prompt carried round 3, what changed, and the delta `b5f58bd..90e92b8`. Verdict: **Changes requested** (1 High; 2 Low missing tests). Round 3: the High and the Low fixed, the Medium partial.

<details><summary>GPT's review, verbatim</summary>

**High — Git Bash can still print a recovery command that removes the wrong directory.** With `GPT_LOCK_DIR='C:\work\locks\..'`, `cygpath -u` can normalize the input to `/c/work` before the script checks for `..`. The native root check then accepts `C:\work`. If that directory has no `owner` file, `status` treats it as an incomplete legacy lock and prints `rm -rf '/c/work'`. A full drain would still leave the owner deleting the work directory. Check the original `$given` for `.` and `..` components before conversion, recognizing both Windows separators on Git Bash. Keep the native root check afterward. This finding follows from the script and Git for Windows’ path-conversion source. [Script path checks](https://github.com/pad29/music-garden/blob/90e92b8d615c2dedccb1d8453293a267d607c96b/.claude/gpt/gpt-lock.sh#L40-L65) · [Git for Windows conversion](https://github.com/git-for-windows/msys2-runtime/blob/main/winsup/cygwin/mount.cc#L930-L947) · [Dot-component normalization](https://github.com/git-for-windows/msys2-runtime/blob/main/winsup/cygwin/path.cc#L1494-L1521)

| Round‑3 finding | Round‑4 disposition |
|---|---|
| High — failed path conversion | **Fixed.** All three `cygpath` calls require success and nonempty output before the result is used. |
| Medium — host-specific root validation | **Partial.** The code accepts Linux `/x` and rejects the listed roots. The Windows native-path case above bypasses the separate dot-component check. |
| Low — header description of outright removal | **Fixed.** The header covers both an absent holder and a holder ID that `release` refuses, and states the drain requirement. |

**Missing tests**

- **High, for the path defect.** In a Git Bash sandbox, create `work\locks` and supply the absolute native string ending in `\work\locks\..`, preserving the literal `..` when constructing the test input. Require `status` to exit 1 before lock I/O and print no recovery command.
- **Low, for the Linux regression.** Exercise exactly `/x` with lock I/O stubbed. Require validation to pass. The current `/gpt-lock-no-such-file-x` would also pass the old single-letter rejection rule. Use the same stub for the root cases so a regression cannot read a real root. [Root tests](https://github.com/pad29/music-garden/blob/90e92b8d615c2dedccb1d8453293a267d607c96b/tests/workflow-scripts.test.mjs#L694-L712)
- **Low, for conversion coverage.** Let the first conversion succeed, then inject failure or empty output specifically at the script-path conversion and, separately, at the native lock-path conversion. Require exit 1 before lock I/O. The current fake always stops at the first call. [Conversion test](https://github.com/pad29/music-garden/blob/90e92b8d615c2dedccb1d8453293a267d607c96b/tests/workflow-scripts.test.mjs#L716-L737)

I reviewed the three-file delta and the complete script at `90e92b8d615c2dedccb1d8453293a267d607c96b`. I found no regression in acquisition, guarded release, or the A-to-B handoff. This was a read-only source review. I ran no lock commands or tests and did not independently verify the pending Windows stress run or Linux CI.

Changes requested

</details>

### Not patched: the cap

Round 4 was the last round the owner allowed (four, raised from three on 2026-11-28); it was not clean,
so nothing was changed after it. **The High is real**, checked by hand on Git Bash with a read-only
`status` on a temp directory: `GPT_LOCK_DIR='<tmp>\work\locks\..'` is turned by `cygpath -u` into
`<tmp>/work/` before the script's `..` check sees it, and `status` prints `rm -rf '<tmp>/work'`. It needs
a hand-set `GPT_LOCK_DIR` containing `..`: nothing sets that variable but the tests, and the default path
is fixed. `status` only prints; nothing was deleted. The two Lows are missing tests (`/x` and the roots
with lock I/O stubbed; a conversion failure at the second and third `cygpath` calls).

**Where the Highs were:** every PR-review round's High (rounds 1–4) was in the printed recovery line or
the path handling that feeds it; the lock itself — hard-link acquire, guarded release, the A-to-B
handoff — was confirmed in every round ("no regression in acquisition, guarded release, or the A-to-B
handoff", round 4).

## Owner's decisions (continued)

- **D-next — open (2026-11-28, 5:00 PM): what to do with #205 at `90e92b8`, not GPT-approved.**
  - **A (recommended):** one more round past the cap, on a smaller surface: the script never prints a
    pasteable `rm -rf`. A lock no session can release by name (no complete claim, or a refused ID — in
    practice only an old-format directory during the cut-over, which D5's drain prevents) gets its path
    and what to check instead; the given path is checked for `.` and `..` before conversion; GPT's two
    missing tests. About 45 minutes, one GPT round and CI.
  - **B:** merge `90e92b8` as is, the High filed as a Backlog ticket.
  - **C:** leave #205 unmerged today; resume another day from this file.

## Resume state (for a session that picks this up)

- **Branch** `ao/gpt-lock-race-2/root`; PR #205 (ready for review), replacing draft #190 (left open for
  the owner to close). Main `4bdf9fe` merged in.
- **Script and tests** as of `90e92b8`; this section is a docs-only commit after it.
- **Rounds used:** design review 2 (pre-approved), test pass 1, PR review 4 of 4.
- **Next step on A:** in `.claude/gpt/gpt-lock.sh`, `how_to_clear` — replace the `rm -rf` branch with the
  path and what to check (no pasteable command); before the `cygpath` block, refuse `$given` with a `.`
  or `..` part (both `/` and `\` separators); add GPT round 4's three tests; re-run the gpt-lock tests of
  both files, merge `origin/main`, push, the Windows 200-round loop on the CRLF checkout, then one GPT
  re-review quoting round 4. **On B:** file the High with `file-ticket` and hand off READY. **On C:** stop.

## Owner's answer, and what was done (option A)

- **D-next — answered (owner, Review 2, through the coordinator, 2026-11-28): A.** One more GPT round
  (round 5, authorised for this plan) on a smaller surface.

### Round 4's findings, answered under A

1. **High — `..` folded by `cygpath` before the check. Agreed; fixed:** the path *as given* is checked for
   a `.` or `..` part before any conversion, with `\` read as `/` too. The later check stays. Test: `…\work\locks\..`,
   `…/work/locks/..` and `…\work\locks\..\` on Windows, `…/work/locks/..` and `…/../` on Linux, for
   status, acquire and release — exit 1, nothing removed or named, no lock I/O (stubbed), the parent intact.
2. **Low — `/x` and the roots with lock I/O stubbed. Agreed; added:** a sandbox preload makes every fs
   call of the lock's Node program throw `ESTUB` and log itself; roots get exit 1 with no lock I/O at all;
   `/x` on Linux passes validation and reaches the (stubbed) read. On Git Bash `/x` is drive `X:` — a
   root, rightly refused — so there the same check uses `/xy` (`C:\Git\xy`).
3. **Low — a failure at the second and third `cygpath` call. Agreed; added** (stubbed I/O): both stop at
   that call with exit 1. This passes on `90e92b8` too: round 3's fix already checked every conversion;
   the finding was missing coverage.

**The smaller surface (the owner's A):** the script never prints a pasteable removal command. The only
command it prints is the guarded release as a named holder. A lock no session can release by name (no
complete claim, or a claim by an ID the script refuses) gets: "no session can release this lock by name
… Once no session is running a gpt-lock command or a GPT job, check by hand that this path is a GPT lock
— a one-line claim file, or an old-format directory holding only an owner file — and delete it:" and
`path: '<lock>'`. The two guard messages name the guard file to delete by hand instead of printing
`rm -f`. Tests: the anonymous and refused-ID cases assert no removal command and the exact path; GPT's
`$` test now checks the `path:` line.

The new tests for 1 and the surface fail on `90e92b8`'s script and pass on this one (Git Bash, checked).

## PR review, round 5 on #205 (`gpt-6.2-astra`, `ask.sh` fresh read-only) — head `2fc3ec6` — the one round the owner authorised for option A

The GPT lock taken with origin/main's script (8:45 PM), released after (8:46); exit 0. The prompt asked first whether any printed command can still remove something it should not, and carried rounds 1–4 and the delta `90e92b8..2fc3ec6`. Verdict: **Changes requested** (2 High, 2 Medium); round 4: all three fixed.

<details><summary>GPT's review, verbatim</summary>

**Yes. The printed named-holder `release` command can delete unrelated files, and the manual recovery text can direct the owner to delete a successor’s claim.** The literal `rm` commands are gone. The remaining risks come from what `release` accepts and what the text tells the owner to verify.

1. **High — The named release accepts a directory with unrelated contents.** Suppose the configured directory contains a valid legacy `owner` record for departed session A and a `notes` file. `status` prints the release command for A. Both AO checks can pass. `release` reads `owner`, renames the entire directory, and recursively deletes it, including `notes`. A regular file with a valid claim on its first line and unrelated content afterward also passes. Require the complete lock shape at release time and limit legacy cleanup to known entries. **Missing tests:** (a) a valid legacy `owner` plus a sibling file, and (b) a regular file with a valid first line plus trailing data. In each case, require recovery to preserve the original path and contents. [Claim recognition](https://github.com/pad29/music-garden/blob/2fc3ec6d708b59aaa48bf8d47738d565652977e7/.claude/gpt/gpt-lock.sh#L96-L115) · [Release](https://github.com/pad29/music-garden/blob/2fc3ec6d708b59aaa48bf8d47738d565652977e7/.claude/gpt/gpt-lock.sh#L142-L159)

2. **High — The anonymous recovery text also describes a live successor.** One operator clears the anonymous lock. B acquires and is between `acquire` returning and its GPT job starting. A second operator following the earlier message can truthfully find no running lock command or GPT job and see exactly the one-line claim the message says to delete. Require a coordinated pause on new acquisitions through cleanup and a fresh `status` under that pause. A named holder must end the anonymous cleanup procedure. **Missing test:** replace an anonymous fixture with B’s claim after capturing the diagnostic. Require the instructions to direct a fresh check and to stop manual deletion on that result. [Manual recovery text](https://github.com/pad29/music-garden/blob/2fc3ec6d708b59aaa48bf8d47738d565652977e7/.claude/gpt/gpt-lock.sh#L191-L200)

3. **Medium — A guard-name collision can direct deletion of another lock.** If B uses `L.cmd.a` as its lock path, A’s command against `L` sees `EEXIST` at its guard path. Once A’s command exits, the printed condition for deleting that “guard file” is satisfied while B still owns it. Report the occupied path and require independent confirmation that it belongs to the failed operation before advising cleanup. **Missing test:** put B’s claim at A’s derived guard path and require a collision diagnostic that gives no deletion instruction based solely on A being idle. [Guard creation](https://github.com/pad29/music-garden/blob/2fc3ec6d708b59aaa48bf8d47738d565652977e7/.claude/gpt/gpt-lock.sh#L122-L126) · [Guard diagnostic](https://github.com/pad29/music-garden/blob/2fc3ec6d708b59aaa48bf8d47738d565652977e7/.claude/gpt/gpt-lock.sh#L224-L226)

4. **Medium — The new manual check leaves two known stale states without a recovery instruction.** A zero-byte file has no claim line, and an empty legacy directory has no `owner` file. Neither satisfies the printed check. Give the owner an explicit next step when provenance cannot be established from contents, while preserving the coordinated pause above. **Missing tests:** check the complete guidance separately for a zero-byte file and an ownerless legacy directory. [Diagnostic](https://github.com/pad29/music-garden/blob/2fc3ec6d708b59aaa48bf8d47738d565652977e7/.claude/gpt/gpt-lock.sh#L194-L198)

**All three round‑4 findings are fixed.** The original path is checked before conversion with both separators recognized. The root cases use stubbed lock I/O, Linux exercises exactly `/x`, and separate tests inject failure and empty output at conversions two and three. I found no delta regression in ordinary acquisition, guarded release, or the named A-to-B handoff. [Path validation](https://github.com/pad29/music-garden/blob/2fc3ec6d708b59aaa48bf8d47738d565652977e7/.claude/gpt/gpt-lock.sh#L43-L68) · [Regression cases](https://github.com/pad29/music-garden/blob/2fc3ec6d708b59aaa48bf8d47738d565652977e7/tests/workflow-scripts.test.mjs#L703-L804)

This was a read-only source review of the four-file delta and full script at `2fc3ec6d708b59aaa48bf8d47738d565652977e7`. I ran no lock commands or tests and did not independently verify Linux CI or the Windows stress run.

Changes requested

</details>

### Not patched: round 5 was the last authorised round

Nothing changed after round 5, as the owner's instruction for option A said. All four findings are in
the stuck-lock recovery path — what `release` will delete for a malformed lock (High 1), and what the
manual-recovery text and the guard message tell the owner (High 2, Medium 3, Medium 4). Each needs a state
the script never writes itself (a lock directory holding extra files, a lock file with trailing data, a
`GPT_LOCK_DIR` set to another session's guard name) or a second operator acting on a stale message. The
lock itself — hard-link acquire, guarded release, the handoff — was confirmed in every round 1–5.

## Owner's decisions (continued)

- **Round-5 decision — open (2026-11-28, 8:47 PM).**
  - **A:** carry over: a design review of only the stuck-lock recovery path (what the script prints, and
    what `release` deletes for a malformed lock), then build and review it.
  - **B:** merge #205 as is, round 5's four findings filed as one Backlog ticket. For: on every finding of
    rounds 1–5 it is safer than `main`, whose script has the original two-holder race and prints a bare
    `rm -rf` for any stuck lock. Against: it merges with two open GPT Highs.

## Resume state (updated)

- **Branch** `ao/gpt-lock-race-2/root`; PR #205; script and tests as of `2fc3ec6`; main `4bdf9fe` in.
- **Rounds used:** design review 2, test pass 1, PR review 5 (the cap of 4, plus the one the owner
  authorised for A). Another round needs the owner.
- **Next step on A:** design the recovery path from round 5's four findings (validate the full lock shape
  before a named release removes anything — a one-line file, or a directory holding only `owner`; tell
  the owner to re-run `status` under a pause on new acquisitions before any hand deletion; name a guard
  collision without advising deletion; give the zero-byte and ownerless-directory cases a next step), GPT
  design review, build, one PR review. **On B:** file round 5 with `file-ticket`, hand off READY with the
  open Highs stated.

## Owner's decision on round 5, and the follow-up

- **D16 (owner, 2026-11-28, Review 3, through the coordinator): B — merge #205 tonight, under the strict
  drain (D5).** Informed by a GPT comparison of `origin/main`'s script with `2fc3ec6` (posted verbatim on
  PR #205), whose verdict was "Safer tonight: 2fc3ec6".
- **Follow-up: TUN-147** — "Make the GPT lock's stuck-lock recovery safe for every lock shape and every
  operator" (Backlog; M; design review first). It carries round 5's two Highs and two Mediums verbatim,
  the comparison's points where #205 is worse than `main` (a lock file with trailing data, the guard-name
  collision, the two stale states without a usable instruction, a leftover guard on the default path),
  and GPT's advice for a stuck-lock incident until then: "pause new acquisitions through cleanup, obtain
  fresh status, and establish what the path contains before acting on recovery output."
- **Windows 200 rounds on the final script `2fc3ec6`** (CRLF checkout, Git Bash): 200/200, 10 batches of
  20, 8:45–9:14 PM.
