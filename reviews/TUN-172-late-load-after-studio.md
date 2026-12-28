# TUN-172 — Play the level's opening melody when a late cloud load lands after the player has opened the Studio

Branch `orchestrator/late-load-melody/root` · Size S · found by GPT's test pass on TUN-155

## Plan (Claude)

**Cause.** A page load starts quiet (`openingQuiet`), and only `playerEnters()` ends that. `openPkg`, Next and a quest call it;
`enterStudio` does not, though the comment, `DESIGN.md` and D7 all count the Studio as the player's navigation.

**Fix.** `enterStudio` calls `playerEnters()`, as `openPkg` does and in the same place (after the sign-in check, so a refused entry
changes nothing), when the player opened the Studio: ▶ Open Studio, a saved melody or a Jukebox tune, a finale's or a quest's song
carried there. All of them already come through `enterStudio(true)`. Its parameter, `discover`, now decides two things, so it is
renamed `byPlayer`.

**A shared-song link stays silent.** It opens the Studio at boot through `enterStudio(false)`: the page's own draw, with no act of
the player's in this page. By D7 ("let's just say always silence") an account's level that lands after it is silent until 🔊 Listen.
It stays so until the player navigates; from then on, the link makes no difference. *Found while testing:* a page opened by a
link does not resume the account at all (`js/boot.js`, the first-load gate), so today no late load follows a link and the rule
cannot be heard. The tests start that resume themselves, to hold the rule if boot ever changes.

**Files.** `js/home.js`; `tests/opening-melody.test.mjs` (`pageLoad` takes a URL hash); `DESIGN.md`, `README.md`.

**Tests**, under both resume behaviours: the ticket's sequence, timed; the account landing back on the level the reload silenced; a
saved melody opened instead of ▶ Open Studio; behind 🏠 Home; a reload with no navigation; both kinds of link, silent, and Listen
after it; a link and then the player's own Studio.

## Design checkpoint

No stop: not `needs-owner`, no open question, and both rules used here are the owner's (D7, and "I think it should play").

## Choices I made that the owner might overrule

- A shared-song link's Studio is not the player's navigation, so it leaves the page silent. Not audible today (above).
- A saved melody or a Jukebox tune opened in the Studio counts as navigating, as ▶ Open Studio does.

## Build and tests (Claude)

Built as planned: one line and a renamed parameter in `js/home.js`. Six tests, each under both resume behaviours.

- **On today's code** the four that need the fix fail (eight runs). The link's silence and the refused entry pass there, as they
  should: they pin what must not change.
- **Mutations:** 6, all caught: no call; a link counts too; only a link counts; `leaveOpening()` in its place; the call before the
  sign-in check; the link given the instrument card.
- **A reload with no navigation** was already covered ("a signed-in reload on 6/9, a tap, then the cloud save lands on another
  level"), and is unchanged.
- **Browser** (local preview, this branch's `js/home.js` byte-compared): the Studio opened from the `?dev` list, which calls
  `openStudio()`, with its line and the guitar's card; a `#s=` link opened it with the friend's line and no card. No page errors.
- **Not verified:** the ticket's own sequence in a browser. It needs a signed-in session, and sign-in works only on production.
  Sound by ear.
- **Suite:** 1,804 of 1,812 pass, 6 skipped, 2 fail, on a machine running several sessions (20 minutes; normally far less). Both are
  time limits: a 480 ms budget in `backend-cloud-switch` and a child process timed out in `game-scripts-hook-review`. Each file
  passes when run alone. CI runs the whole suite on its own machine.

## PR review (gpt-6.3-astra, fresh, through `ask.sh`)

PR #271. **Round 1**, on 7e56030, verbatim:

> **Required changes:** None. All Studio callers are correctly classified. Calling `playerEnters()` before `leaveHome()` prevents stale melodies from being released. No duplicate playback or timing regression found.
>
> **Missing tests:** None. Both resume behaviours are covered, including shared links and the expected first note at 920 ms.
>
> **Verification:** 202/202 opening-melody tests passed. Full suite and browser audio were not independently verified.
>
> **APPROVED on 7e56030f8b6be7ec27e4944233df6d782ab74832**

**Round 2 skipped** (the owner's standing delegation, 2026-12-28): the only commit after 7e56030 adds this section. No code, test or
other document changes. One round used of four.

## Taking in `main` after TUN-173 (#264), 2026-12-28

- **Conflict:** `README.md` only. TUN-173 changed the Narration line and this branch the Opening melody line just below it. Kept
  TUN-173's Narration line and this branch's Opening melody line, word for word.
- **Merged cleanly:** `DESIGN.md` (both entries kept) and every `js/` file. TUN-173 changes when the story is hushed, this branch when
  the opening melody may play. Neither touches the other's functions, and `js/home.js` and `js/level-engine.js` are only changed here.
- **GPT not asked again** (the standing delegation): the resolution is one documentation line, and no game logic conflicted. The
  approval above is on 7e56030, before this merge. Still one round used of four.
- **Checks on the merged files:** syntax check clean; `opening-melody` and `narration` together 252 of 252; whole suite 1832 pass,
  6 skipped, 0 fail. The suite took two runs: the first was stopped by a 30-minute limit on a busy machine, inside its last file,
  `workflow-scripts`, which was then run whole on its own.
