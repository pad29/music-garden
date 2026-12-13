# TUN-72 — Pin http-server where agents run it, and fix work-ticket § 6's port wording

Branch `orchestrator/pin-http-server/root` · PR (to come)

The two notes GPT left, not required, on PR #86's review (`reviews/2026-11-08-ao-launch-json.md`, which
stays as it was: it records http-server as unpinned, and that was true when written).

## Plan (Claude)

- `.ao/launch.json`'s `runtimeArgs` and the fallback block in `work-ticket/browser.md` (§ 6's browser
  bullet moved there after the ticket was filed) run `http-server@14.1.1` — the owner's 1A, 2B.
- `browser.md`: AO picks a port "that may change at every start", not "a new one at every start" —
  eleven starts on eleven ports do not prove a port is never reused. The stored-data bullet is unchanged:
  it already says to make data on the server you test it on.
- `tests/ao-launch.test.mjs`: the pattern accepted plain `http-server` or an exact version; now only an
  exact version, with unpinned, major-only and `@latest` specs as new fault cases. A new test reads the
  fallback's `npx` line from `browser.md` and requires the same spec as `.ao/launch.json`, so a bump that
  touches one place fails until it touches both.
- Docs: README's `.ao/launch.json` row and `tests/README.md`'s passage on the test name the pin.

**Why the human commands stay plain** (`AGENTS.md` § Commands, `README.md` § Quick start,
`CONTRIBUTING.md`, `MAKING-QUESTS.md`, `tools/goldens/README.md` § Re-capturing): the owner's 2B. A
person runs them at a terminal, sees the version npx prints and any error, and can retry; nothing
unattended depends on what they serve. The pin is for the two places an agent runs http-server with no
one watching, where only 14.1.1 was measured under AO.

## Owner's decisions

1. *Pin http-server, and how tightly?* — **A, exactly `http-server@14.1.1`**: the owner, planning
   session, 2026-11-12 (on the ticket).
2. *Everywhere, or only where agents run it?* — **B, only `.ao/launch.json` and § 6's fallback**: the
   owner, same session.

## Verification (Claude)

- `node tools/check-syntax.mjs` OK (31 scripts); `node --test "tests/*.test.mjs"` 1531 pass, 5 skipped,
  0 fail.
- **On-disk mutation audit of `tests/ao-launch.test.mjs`**, as in `reviews/2026-11-08-ao-launch-json.md`:
  each fault written to the real file, the test run, the file restored. All 17 red — the earlier ten (a
  second configuration, `-a 0.0.0.0`, no `-a`, `-p 8377`, a fixed url port, a `localhost` url,
  `readyTimeoutMs: 60000`, no `-c-1`, `cwd: ".."`, no `--yes`) and seven new: in `.ao/launch.json`,
  plain `http-server`, `@14`, `@latest`, and `@14.1.2` with the fallback left on 14.1.1; in
  `browser.md`, the fallback unpinned, the fallback on 14.1.2 with `launch.json` left on 14.1.1, and the
  fallback's `npx` line removed.
- **`work-ticket` § 6 run as written, on the pinned spec's first start:** `ao preview start` →
  `ready game http://127.0.0.1:59395/index.html?dev` in 3 s, its log showing a fresh install
  (`npm warn deprecated whatwg-encoding@2.0.0 …`) and `http-server version: 14.1.1`; `curl | cmp`
  byte-identical for `.ao/launch.json`, `browser.md` and `tests/ao-launch.test.mjs`; `ao browser open`;
  the landing screen, no page errors, all 31 `js/` scripts fetched (server log); `ao preview stop`, the
  port refused.
- **Not verified:** the fallback block run by hand (it is the same `npx` spec AO just ran, with the
  same flags); `ao preview start` on macOS or Linux.
