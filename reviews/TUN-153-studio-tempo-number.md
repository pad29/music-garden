# TUN-153 — Show the tempo number in the Studio, as it shows on the levels

Size **S** (label and section agree). The ticket asks for the cause first: real on production's Studio, or
an artefact of the Dev jump or AO's browser. **Finding, as measured on 2026-12-13: an artefact of AO's
browser.** No game code changed. Production's Studio is the owner's check.

## Cause (Claude, 2026-12-13)

**In that run, AO's browser made the page hidden, then visible again, after each of its commands.** The game
drops the Tempo number when the page hides (`js/playback.js`, `dropTempoTip` on `visibilitychange`,
TUN-148's *nothing survives either*: a hidden page can swallow a release). The two input paths fail
differently:

- **Keyboard:** the key handler updates the tip at once (its text read `109`), and the hidden event a few
  milliseconds later hides it again — nothing shows it was ever painted.
- **Hover:** the resting mouse starts the 450 ms pause (`TIP_PAUSE_MS`), and the hidden event cancels that
  timer (`stopTempoHover`), so the hover number never appears at all.

Level 1 and the Studio (by the Dev jump) failed alike. Why TUN-150's level-1 check on 2026-11-30 showed the
number is not known.

**Evidence.** AO's browser cannot run page code, so a throwaway copy of the game in the system temp
directory (never in this worktree: `git archive HEAD` unpacked there, one extra `<script>` added after the
last game script, served with `npx --yes http-server <dir> -p 8482 -c-1 -a 127.0.0.1 -s` — loopback only,
no caching; the served probe script was fetched and showed its own first line, a weaker check than the
byte comparison `browser.md`'s `curl -fsS … | cmp - <file>` line makes, which the warning there now asks
for) drew a fixed panel listing `tempoTip`'s
state, the tip's `hidden` and computed style, `document.hasFocus()`, `document.hidden`, and a log of window
focus/blur, `visibilitychange`, and the slider's focus, keydown and pointer events. Opened in AO's browser
(Electron 44, Chrome 152), 1600×900 screenshots.

1. **Without the probe, on `7dd81e1`'s files:** level 1 shows no number either — Voice focused, Tab, three
   ArrowRight presses (the slider read 111), and a resting mouse on the slider. A field cell's note tip
   shows on hover, so hover itself works.
2. **Probe, game unchanged:** the log reads `tempo keydown ArrowRight` at 47.970, `visibility hidden` at
   47.976, `visibility visible` at 48.009. A hidden/visible pair followed each `press`, `focus`, `hover` and
   `screenshot`, with no window `blur`. After it: `key:false`, tip `hidden=true`, its text `109`.
3. **Probe, with AO's `visibilitychange` stopped at the document, before the game's window listener** (a
   probe-only switch, in a second page of the temp copy):
   - level 1, Tab and ArrowRight: **111** over the thumb, `key:true`;
   - Studio by the Dev jump, Tab and ArrowRight: **112** over the thumb, `key:true`;
   - Studio by the Dev jump, a resting mouse on the slider after the pause: **112**, `hover:true`.
4. **The two ways into the Studio share their setup:** the Dev jump's Studio entry calls `openStudio()`
   (`js/boot.js`, the `devpkg` handler), the function the World map's **▶ Open Studio** button calls
   (`js/home.js`). The map route itself was not driven: its SVG cells are out of AO's browser's reach (no
   accessible element, no clicks by position).

**Not verified:** production's Studio in a real browser (the ticket's owner step); the World map route; a
phone; Firefox and Safari.

**Test:** `tests/tempo-tip.test.mjs` pins the guard this rests on — a page made visible leaves the number
up; a hidden page drops it until the next arrow key, and cancels a pending hover (GPT's round 1).

## Owner's decisions

1. *Not a bug in the game: what happens to TUN-153?* — **A, close it and merge this record**: the owner, in
   chat, relayed by the coordinator (`music-garden-5`), 2026-12-13, about 4:47 PM Pacific.
2. *Keep the warning in `.claude/skills/work-ticket/browser.md` and the pointer in TUN-150's record?* —
   **yes, keep it**: the owner, in chat, relayed by the coordinator, 2026-12-13, about 4:49 PM Pacific.

## PR review, round 1 (`gpt-6.2-astra`, via `ask.sh`) — on `ff0ec78`: changes requested

Verbatim on PR #238 (comment of 2026-12-13). All agreed; the coordinator gave the go for the fixes.

1. **Medium — narrow the AO browser warning** (it added `click`, "every command", "every level"; scope it to
   the observed commands and version; say a missing state *can* have this cause, and check first). Agreed:
   the warning now says exactly that, and how to check.
2. **Medium — qualify the route conclusion and the TUN-150 pointer.** Agreed: "by either route", "the route
   cannot matter" and the pointer's "not a bug" became the measured result and the shared `openStudio()`;
   the untried map route and November's level-1 result are stated as unknown.
3. **Low — the hover timeline** (the hidden event cancels the hover timer; `109` proves a DOM update, not a
   paint). Agreed: keyboard and hover described separately.
4. **Low — the overlay side check** (the tip's cream digits would dim under the backdrop). Agreed: the aside
   is removed.
- **Missing test (Low) — a visibility-guard case.** Added (see *Test*), and mutation-checked.

## PR review, round 2 (`gpt-6.2-astra`, via `ask.sh`) — on `9695ef3`: changes requested

Verbatim on PR #238 (comment of 2026-12-13). Round 1's findings resolved except the overlay recap; no missing
tests. Both agreed; the coordinator gave the go.

1. **Low — the overlay recap** still said what was sampled. Agreed: the clause is gone.
2. **Low — the probe command** lacked the loopback and no-cache flags, and a byte check of the served probe.
   Agreed, and it corrects the record too: the command above is what ran, and the warning in `browser.md`
   now names both steps.

## PR review, round 3 (`gpt-6.2-astra`, via `ask.sh`) — **approved on `bff06fe`**

Verbatim: "Approved on bff06fed7bd9996243a982f5e79e2e1263972b52". Both round-2 findings resolved; no new
findings; no missing tests.

## After the approval — not reviewed by GPT

GPT approved `bff06fe`. **Everything below came after that approval and was not GPT-reviewed** (the
coordinator's decision, under the owner's delegation, 2026-12-13: round 4 skipped, not used — three rounds).

- The merge of `origin/main` at `0df8ac4`, which brought TUN-72's rule that agents run `http-server` pinned.
- One word in `.claude/skills/work-ticket/browser.md`, so the warning agrees with that rule:
  `npx --yes http-server <dir> -p <port> -c-1 -a 127.0.0.1` became
  `npx --yes http-server@14.1.1 <dir> -p <port> -c-1 -a 127.0.0.1` (TUN-72's form, as in `.ao/launch.json`).
- *Evidence* above keeps the unpinned command: it records what ran on 2026-12-13, not an instruction.
