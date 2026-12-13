# TUN-72 — Pin http-server where agents run it, and fix work-ticket § 6's port wording

Branch `orchestrator/pin-http-server/root` · PR #236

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
  0 fail — on `9da794b` and again after round 1's fixes. CI green on `9da794b`.
- **On-disk mutation audit of `tests/ao-launch.test.mjs`**, as in `reviews/2026-11-08-ao-launch-json.md`:
  each fault written to the real file, the test run, the file restored. All 22 red — the earlier ten (a
  second configuration, `-a 0.0.0.0`, no `-a`, `-p 8377`, a fixed url port, a `localhost` url,
  `readyTimeoutMs: 60000`, no `-c-1`, `cwd: ".."`, no `--yes`) and seven new: in `.ao/launch.json`,
  plain `http-server`, `@14`, `@latest`, and `@14.1.2` with the fallback left on 14.1.1; in
  `browser.md`, the fallback unpinned, the fallback on 14.1.2 with `launch.json` left on 14.1.1, and the
  fallback's `npx` line removed; and GPT's five from round 1 (below): `serve` inserted after `--yes`,
  `--yes` moved after the package, the fallback command commented out, deleted with a pinned example
  left elsewhere in the doc, and without `--yes`. The test also passes with `browser.md` in LF and CRLF.
- **`work-ticket` § 6 run as written, on the pinned spec's first start:** `ao preview start` →
  `ready game http://127.0.0.1:59395/index.html?dev` in 3 s, its log showing a fresh install
  (`npm warn deprecated whatwg-encoding@2.0.0 …`) and `http-server version: 14.1.1`; `curl | cmp`
  byte-identical for `.ao/launch.json`, `browser.md` and `tests/ao-launch.test.mjs`; `ao browser open`;
  the landing screen, no page errors, all 31 `js/` scripts fetched (server log); `ao preview stop`, the
  port refused.
- **Not verified:** the fallback block run by hand (it is the same `npx` spec AO just ran, with the
  same flags); `ao preview start` on macOS or Linux.

## PR review (`gpt-6.2-astra`, through `ask.sh`)

### Round 1 — on `9da794b`: changes requested

<details><summary>GPT's review, verbatim</summary>

**Request changes on `9da794b`.** Both launch commands use `http-server@14.1.1`, and I found no additional unattended invocation. Three changes are required.

1. **Medium — Check the executable command in the fallback block.** The matcher scans all of `browser.md`. I commented out the fallback’s `npx` line and all six tests still passed. They also passed when I deleted that line and put a pinned example elsewhere in the document. Restrict the check to the Bash block under “If `ao preview start` fails” and require an active `npx --yes` command there. Add negative cases for a commented command, a missing command with a matching example elsewhere, and a missing `--yes`. The current command passed with both LF and CRLF. [tests/ao-launch.test.mjs:16]
2. **Medium — Check which package `npx` actually runs.** The launch test counts matching strings anywhere in `runtimeArgs`. I inserted `serve` between `--yes` and `http-server@14.1.1`. All six tests passed, although `npx` would select `serve` and pass the pinned spec to it as an argument. Moving `--yes` after the package also passed, where it can no longer control `npx`’s install prompt. Assert that the argument list begins with `--yes` followed by the pinned spec, use that position for the fallback comparison, and add both mutations as negative cases. [tests/ao-launch.test.mjs:35]
3. **Low — Make the stored-data wording conditional too.** The browser instructions still say data made before a restart “stays behind with the old port.” If AO reuses the port, the browser sees the same origin and its existing `localStorage`. Qualify that sentence with “if the port changes” and keep the instruction to create data on the server being tested. [browser.md:42]

**Verification note — not required.** I ran the focused test file at the reviewed head and reproduced all 17 recorded failures using in-memory mutations. The full-suite result and first pinned AO start are the author’s recorded checks. I did not independently repeat those or the on-disk audit. [Review record]

</details>

My answers:

1. **Medium — agreed, fixed.** `fallbackCommands` reads only the bash block of the "If `ao preview start`
   fails" bullet (and checks the block is that bullet's own), strips `#` comments, and requires exactly
   one `npx` command there, whose next two words are `--yes` and `.ao/launch.json`'s spec. GPT's three
   cases are in the test and in the on-disk audit, all red.
2. **Medium — agreed, fixed.** `serverContract` requires `runtimeArgs[0] === "--yes"` and
   `runtimeArgs[1]` an exact `http-server@x.y.z`; the fallback is compared with `runtimeArgs[1]`. Both
   mutations are fault cases, and red on disk.
3. **Low — agreed, fixed.** `browser.md`: "when a restart of `ao preview start` changes the port, what you
   made before it stays behind with the old one: make it on the server you test it on".

Missing tests listed: the five negative cases in 1 and 2 — all added.
