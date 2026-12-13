# TUN-161 — Tighten the landing's stacking test and finish TUN-139's review record

Branch `orchestrator/stacking-test/root` · PR (below)

Follow-up to TUN-139 (PR #223): GPT's two round-4 Lows, which the owner sent here (D14, 2026-11-30). No change
in `js/` or `index.html`.

## Owner's decisions
1. *Selected from Backlog for today* — the owner, relayed by the coordinator (music-garden-5), 2026-12-13. Size S
   (the ticket's label and section agree).

## Plan (Claude)
- **The z-order test** (`tests/landing-modal.test.mjs`, *the landing paints in front of every other overlay…*)
  stops finding rules by the text `#<id>`. It reads each overlay `<div>`'s tag, id, classes and attributes from
  `index.html`, and matches each z-index rule's selector against them: the last compound of each selector in a
  group, so an id, an attribute selector, a class or a grouped selector all count. A rule that only *might*
  apply — reached through an ancestor, a pseudo-class, an attribute other than `id`/`class` (JS may set those:
  `inert`, `style`), or inside an `@media` block — counts against every other overlay; on the landing or the
  garden card it fails the test, which can't tell their z-index then. The landing's and the card's z-index are
  the winning rule by importance, specificity and order. A selector the test can't read fails it. It cannot
  see a z-index set from JS (none is today).
- **A second test** runs the same check on `index.html` with each mutation the ticket names —
  `#congratsoverlay { z-index: 72; }`, `[id="congratsoverlay"] { z-index: 72; }`, `#moverlay, .x { z-index:80 }`,
  the landing's own rule removed — and a few more selector forms, and expects each to fail.
- **Docs:** `tests/README.md`'s *The landing screen is modal* paragraph says what the test now proves and what
  it can't see. `reviews/TUN-139-inert-landing.md` gains D9 and D14 under *Owner's decisions*, a *Round 4*
  section (GPT's review verbatim, from the ticket, and the answers), and the corrected refused-sign-in sentence
  in *Option (d)*, marked as corrected.

## Build and checks
- `tests/landing-modal.test.mjs`: the z-order test as planned (`checkLandingStacking`), and a new test,
  *the z-order check catches another overlay raised by any selector form…*. Caught, each for its own reason (the
  failing assertion read off one by one): the ticket's four — `#congratsoverlay { z-index: 72; }`,
  `[id="congratsoverlay"] { z-index: 72; }`, `#moverlay, .x { z-index:80 }`, the landing's rule removed — and
  `div[id^=congrats]`, `[class~='overlay'][id$="OVERLAY" i]` at 71, a later `.overlay{z-index:72}`, an ancestor
  (`body.cardopen #homeoverlay`), a pseudo-class (`#compoverlay:not(.x)`), `.overlay[inert]`, a rule inside
  `@media`, `.overlay` with `!important`, a more specific landing rule at 60, and an unreadable selector. Not
  flagged: a rule inside an overlay (`#congratsoverlay .card`), another element's, a `::after`, a landing rule
  that loses to its own, a custom property `--my-z-index`.
- No change in `js/` or `index.html`. Nothing for the browser: the change is a test and records.
- Syntax check passes. Full suite: 1536 tests, 1531 pass, 0 fail, 5 skipped.
- **Not verified:** the restored finale's paint order in a browser (out of scope; TUN-139's *Not verified*).
