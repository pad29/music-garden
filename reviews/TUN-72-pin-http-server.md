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
  0 fail — on `9da794b` and again after each round's fixes. CI green on `9da794b` and `f1b6f09`.
- **On-disk mutation audit of `tests/ao-launch.test.mjs`**, as in `reviews/2026-11-08-ao-launch-json.md`:
  each fault written to the real file, the test run, the file restored. All 25 red — the earlier ten (a
  second configuration, `-a 0.0.0.0`, no `-a`, `-p 8377`, a fixed url port, a `localhost` url,
  `readyTimeoutMs: 60000`, no `-c-1`, `cwd: ".."`, no `--yes`) and seven new: in `.ao/launch.json`,
  plain `http-server`, `@14`, `@latest`, and `@14.1.2` with the fallback left on 14.1.1; in
  `browser.md`, the fallback unpinned, the fallback on 14.1.2 with `launch.json` left on 14.1.1, and the
  fallback's `npx` line removed; and GPT's five from round 1 (below): `serve` inserted after `--yes`,
  `--yes` moved after the package, the fallback command commented out, deleted with a pinned example
  left elsewhere in the doc, and without `--yes`; and round 2's two: the spec duplicated at index 2,
  and the fallback's block moved under a heading after the bullet; and round 3's: the same heading and
  block indented one space. Putting round 2's item boundary back into the test also turns it red. Round
  2's two must-pass variants —
  an older pinned example before the fallback, extra spaces between the command's words — stay green.
  The test also passes with `browser.md` in LF and CRLF.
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

### Round 2 — on `f1b6f09`: changes requested

<details><summary>GPT's review, verbatim</summary>

**Request changes on `f1b6f09`.** Both unattended commands use `http-server@14.1.1`, and the human commands stay plain. The remaining issues are in the tests.

1. **Medium — Round 1 finding 1 is partially resolved.** The three requested negative cases are present. The extractor can still accept a fallback bullet with no command of its own. I moved its entire Bash block under a new top-level `## Example` heading immediately after the bullet. The matcher accepted it because the only boundary it checks is a line beginning with `- `. Bound the search to the fallback list item. **Add a negative case** where the bullet has no fence and the next heading contains the pinned command. [tests/ao-launch.test.mjs:19]

2. **Medium — Round 1 finding 2 is resolved, but the fix dropped the duplicate-package check.** The new assertions catch both `serve` inserted before the pin and `--yes` moved after it. However, inserting a *second* `http-server@14.1.1` immediately after the first now satisfies every launch assertion. The previous count rejected it. This changes what AO serves because `http-server` 14.1.1 takes its first positional argument as the document root, so the duplicate wins over the trailing `.`. Keep the new position check and restore the uniqueness check. **Add a negative case** that duplicates `runtimeArgs[1]` at index 2. [tests/ao-launch.test.mjs:45] · [http-server 14.1.1 CLI source](https://github.com/http-party/http-server/blob/v14.1.1/bin/http-server#L132-L135)

3. **Low — The fallback fault cases can mutate the wrong line.** Their replacement regex still searches the whole document. With a valid `npx --yes` example before the fallback, the comment mutation edits the example and `assert.throws` fails because the real fallback is intact. Two spaces between `npx` and `--yes` also break the mutation setup, although the command and the fallback matcher both accept them. Target the command inside the identified block or use small fixtures for the mutations. **Add positive cases** for an earlier example and for extra whitespace between the command words. [tests/ao-launch.test.mjs:95]

**Low — Round 1 finding 3 is resolved.** The guide says AO’s port “may change at every start,” makes the storage consequence conditional on a port change, and retains the instruction to create data on the server being tested. [browser.md:42]

**Verification note — not required.** I checked the Markdown matching rules with independent in-memory fixtures. The current document matched with LF and CRLF, and an empty document was rejected. The full-suite result and 22/22 on-disk audit are the author’s recorded checks. I did not run the PR code or edit any files.

</details>

My answers:

1. **Medium — agreed, fixed.** `fallbackCommands` now finds the bash block only inside the fallback's
   list item, which ends at the first line that is neither blank nor indented (a bullet, a heading, plain
   text). Negative cases: no block, with the pinned command in a block under the next heading; and the
   block emptied, with the same heading after it.
2. **Medium — agreed, fixed.** `serverContract` keeps the position checks and again requires exactly one
   `http-server` argument. Negative case: `runtimeArgs[1]` duplicated at index 2.
3. **Low — agreed, fixed.** The fallback's fault cases now run on small fixtures (`fallbackDoc`), each
   mutation on the fallback's own command, so none can land on another line. Positive cases: an earlier
   block with an older pinned version, extra whitespace between the command's words, CRLF, and a trailing
   comment. The real `browser.md` is still checked against `.ao/launch.json`, and against a bumped copy.

Missing tests listed: the negative case in 1, the negative case in 2, the two positive cases in 3 — all
added.

### Round 3 — on `43d2104`: changes requested

<details><summary>GPT's review, verbatim</summary>

**Request changes on `43d2104`.** Both unattended commands use `http-server@14.1.1`, the human commands stay plain, and the port and storage wording is accurate. One gap remains in the fallback test.

1. **Medium — Round 2 finding 1 is partially resolved.** A flush-left `## Example` now ends the fallback item. With **one leading space** before the heading and each line of its fenced example, Markdown still places the example outside the `- ` item, which requires two columns of indentation for a child block. The extractor treats any leading whitespace as sufficient, so it accepts the example’s pinned command even though the fallback has no command of its own. **Add one negative case:** reuse the existing `block: false` fixture and prefix every nonblank line of `elsewhere` with one space. `fallbackMatches` must throw. Use the fallback item’s content indentation when bounding the search. [tests/ao-launch.test.mjs:20](https://github.com/pad29/music-garden/blob/43d2104/tests/ao-launch.test.mjs#L20) · [CommonMark list-item rules](https://spec.commonmark.org/0.31.2/#list-items)
2. **Medium — Round 2 finding 2 is resolved.** The launch check requires `--yes` and the pinned package in the first two positions, counts package arguments, and includes the requested mutation that duplicates `runtimeArgs[1]` at index 2. [Launch assertions](https://github.com/pad29/music-garden/blob/43d2104/tests/ao-launch.test.mjs#L45) · [Duplicate-package case](https://github.com/pad29/music-garden/blob/43d2104/tests/ao-launch.test.mjs#L151)
3. **Low — Round 2 finding 3 is resolved.** The fault cases now supply their own command directly. Positive fixtures cover an earlier older-version example and extra whitespace between command words. The real guide is still checked against the launch configuration. [tests/ao-launch.test.mjs](https://github.com/pad29/music-garden/blob/43d2104/tests/ao-launch.test.mjs#L109)

**Verification note — not required.** I reviewed both commit diffs without executing PR code or editing files. The full-suite result and on-disk mutation audit are the author’s recorded checks.

</details>

My answers:

1. **Medium — agreed, fixed.** The list item now ends at the first non-blank line indented less than the
   bullet's content column (two, after `- `), so a heading or block one space in is outside it, as
   Markdown reads it. Negative case added: the `block: false` fixture with every non-blank line of the
   example after it indented one space. With round 2's boundary put back, the test fails.
2. **Medium (round 2's finding 2) — resolved**, GPT says; nothing to do.
3. **Low (round 2's finding 3) — resolved**, GPT says; nothing to do.

Missing tests listed: the one negative case in 1 — added.
