# TUN-161 — Tighten the landing's stacking test and finish TUN-139's review record

Branch `orchestrator/stacking-test/root` · PR #237

Follow-up to TUN-139 (PR #223): GPT's two round-4 Lows, which the owner sent here (D14, 2026-11-30). No change
in `js/` or `index.html`.

## Owner's decisions
1. *Selected from Backlog for today* — the owner, relayed by the coordinator (music-garden-5), 2026-12-13. Size S
   (the ticket's label and section agree).
2. *GPT's round 4, the last under today's cap, was not clean: (A) merge as it is, (B) narrow the two doc claims
   first, (C) fix all four and run a fifth round, or (D) change approach?* — **(C):** fix round 4's four findings with
   a test each, within the ticket's scope (tests and docs only), and run GPT's review once more: one round beyond the
   cap of four, authorized by the owner. If round 5 is not clean, stop; no sixth round without the owner. The owner
   (D7), in chat, relayed by the coordinator, 2026-12-13, about 4:45 PM Pacific.
3. *GPT's round 5, the owner's extra round, was not clean: (A) merge `1d88bc5` as it is and file a Backlog ticket for
   its five findings, (B) fix them and run a sixth round, or (C) refuse the markup `index.html` doesn't use rather than
   read it, then one round?* — **(A):** merge `1d88bc5`'s code as it is, and track round 5's five findings in one
   Backlog ticket, TUN-163. The owner (D9), at the 7:00 PM Pacific review, relayed by the coordinator, 2026-12-13,
   about 7:18 PM Pacific.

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

## PR review

### Round 1 (`gpt-6.2-astra`, `ask.sh`, on `99c7796`) — changes requested
<details><summary>GPT's review, verbatim (its links to local file paths kept as given)</summary>

## Required changes

The four mutations named in TUN-161 are covered. The diff leaves `js/` and `index.html` unchanged. D9 and D14 are recorded, and the corrected refusal description agrees with `doLandingSignIn()`, which returns before `hideLanding()`.

1. **Medium — Honor `!important` within a declaration block.** Append `#congratsoverlay { z-index:72 !important; z-index:1 }`. Congratulations gets 72 in the browser, but the checker takes the last declaration and sees 1. Inline styles have the reverse error. With `style="display:none; z-index:1; z-index:72"`, the checker takes the first declaration and misses the winning 72. [Stylesheet declarations](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:204) · [Inline declarations](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:217)

2. **Medium — Preserve declarations on a rule that also contains a nested rule.** Append `#congratsoverlay { z-index:72; & .card { color:inherit } }`. The browser applies 72 to Congratulations. The block scanner visits only the inner `.card` body, finds no z-index there, and silently skips the outer declaration. A small parser can reject unsupported nesting when it would otherwise drop a z-index. [Block scanner](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:201)

3. **Medium — Handle CSS escapes inside attribute values or reject them explicitly.** Append the literal CSS `[id="congrats\6f verlay"] { z-index:72 }`. The escape decodes to `o`, so the selector matches `congratsoverlay`. The checker accepts the selector, compares the undecoded string with the ID, and returns “no.” The existing unreadable-selector mutant covers an escape outside brackets only. [Attribute matching](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:185)

4. **Medium — Distinguish declaration text from quoted content.** Append `#congratsoverlay { z-index:72; --note:"z-index:1;" }`. The custom property has no effect on stacking. The regex nevertheless finds a second declaration inside the string and reports 1, concealing the actual 72. [Declaration matcher](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:195)

5. **Low — Narrow the README’s raised-toast claim or check the toast’s winning declaration.** Append `.toast.above.show { z-index:60 }`. `toast()` adds `show` when displaying the raised toast, so 60 wins. The test still reads 95 from the exact `.toast.above` rule. Narrowing the paragraph to that comparison satisfies the ticket without expanding the checker. [Toast check](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:230) · [Toast classes](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/js/helpers.js:19) · [README claim](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/README.md:155)

6. **Low — Make the removal mutant independent of formatting.** Reformat the existing rule as `#landingoverlay { z-index: 71; }` and the mutation suite fails before it exercises a single case. The fixture requires an exact source string, including spaces. Locate the rule independently of spacing so an equivalent edit stays green and removing the declaration still fails. [Removal mutant](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:248)

## Missing tests

| Case to add | Expected result |
|---|---|
| The stylesheet and inline duplicate declarations in finding 1 | Both fail the stacking check. Also check that `z-index:1 !important; z-index:72` on Congratulations passes when 1 wins. |
| The nested ID rule in finding 2 | Fails on the outer 72 or explicitly reports unsupported nesting. |
| The escaped attribute selector in finding 3 | Fails on Congratulations or explicitly reports the unsupported escape. |
| The quoted custom property in finding 4 | Fails with the real 72. The same custom property alone passes. |
| The `.toast.above.show` override in finding 5 | Fails if the README retains its effective-toast-order claim. |
| The reformatted landing rule in finding 6 | Passes intact. Removing it still triggers the stacking failure. |

I reviewed `7dd81e1...99c7796` statically. I executed no PR code or tests and edited no files.

CHANGES REQUESTED on 99c7796

</details>

**My answers:** all six agreed, all fixed; nothing disputed.
1. **Medium, `!important` within a block and duplicate inline declarations — agreed, fixed.** Declarations are now
   split properly (outside strings and brackets); a block's z-index is its last `!important` one, else its last —
   in the sheet and in an inline `style` alike.
2. **Medium, a nested rule hides the outer declaration — agreed, fixed.** The sheet is now read by a small
   brace scanner (strings and comments skipped) that keeps each block's own declarations apart from the blocks
   inside it, so the outer `z-index:72` is read. A z-index in a style rule nested inside another, or inside
   `@keyframes`, fails the check as unreadable (it can't resolve `&`).
3. **Medium, escapes in attribute values — agreed, fixed by rejecting them.** Any backslash in a z-index rule's
   selector fails the check; so does a character reference in an overlay's attributes.
4. **Medium, a z-index inside a string — agreed, fixed** by the same declaration parsing: only a declaration
   named `z-index` counts.
5. **Low, the raised toast's winning rule — agreed, fixed by checking it** rather than narrowing the claim: the
   toast is matched as `toast()` shows it (`js/helpers.js`), a `div` with classes `toast above show`, through
   the same cascade.
6. **Low, the removal mutant depends on formatting — agreed, fixed.** The landing's rule is found by a
   spacing-free pattern (exactly once); a reformatted copy passes, and removing it from that copy is caught.

**Missing tests — all six added** to *the z-order check catches…*: an earlier `!important` (caught) and its
mirror `z-index:1 !important; z-index:72` (not flagged); inline `z-index:1; z-index:72` (caught) and the mirror
(not flagged); the nested rule (caught on the outer 72); the escaped attribute value (caught as unreadable); the
quoted custom property after a real 72 (caught) and alone (not flagged); `.toast.above.show { z-index:60 }`
(caught); the reformatted landing rule (passes) and its removal (caught). Each mutant's failing assertion read off
one by one: each fails for its own reason.

### Round 2 (`gpt-6.2-astra`, `ask.sh`, delta `99c7796..78059b5`) — changes requested
<details><summary>GPT's review, verbatim (its links to local file paths kept as given)</summary>

All six round-1 findings are resolved for their reported cases. The new head handles duplicate declarations and `!important`, preserves the outer declaration beside a nested rule, rejects the escaped attribute selector, ignores declaration text inside a quoted string, catches `.toast.above.show { z-index:60 }`, and detects removal of the reformatted landing rule. The four ticket mutations are covered. D9, D14, the round-4 review and answers, and the refusal correction are present. The PR changes neither `js/` nor `index.html`.

## Required changes and missing tests

Each numbered item gives the regression case to add and its expected result.

1. **Medium — Catch escapes before discarding declarations.** Append `#congratsoverlay { z\-index:72 }`. The escaped hyphen spells `z-index` in CSS, but the declaration-name regex drops the entire declaration. A second case, `#congratsoverlay { --marker:\(; z-index:72 }`, defeats the splitter because it counts the escaped `(` as an opening parenthesis and misses the following semicolon. Both should fail on 72 or explicitly report an unsupported escape. [Declaration splitter and matcher](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:199)

2. **Medium — Preserve CSS comment boundaries in stylesheet and inline declarations.** Give `#mixoverlay` the inline style `display:none; /* modal */ z-index:72`. The browser applies 72, but the matcher skips the declaration because it starts with `/`. The stylesheet has the converse problem. Append `#congratsoverlay { z-index:72; z-index:1/**/0 }`. The browser discards the invalid two-token value and keeps 72. The scanner deletes the comment, joins the tokens into `10`, and passes. Add both as failing cases. [Stylesheet comment handling](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:226) · [Inline declaration handling](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:262)

3. **Medium — Validate CSS integer syntax before converting the value.** Append `#congratsoverlay { z-index:72; z-index:0x1 }`. A browser ignores `0x1` as an invalid `z-index` and keeps 72. JavaScript’s `Number("0x1")` returns 1, so the checker passes. This mutant should fail, either on 72 or on the unreadable value. [Value conversion](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:212)

4. **Medium — Detect omitted styles and overlays during HTML scanning.** Add a second `<STYLE>#congratsoverlay { z-index:72 }</STYLE>`. HTML recognizes the element, but the case-sensitive regex skips it. Separately, add `<div id="rewardoverlay" class="over&#108;ay"></div>` and `#rewardoverlay { z-index:72 }`. The browser decodes the class to `overlay`. The checker filters the element out before its character-reference assertion, and the ten original overlays still satisfy the count. Both fixtures should fail. [Style extraction](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:241) · [Overlay discovery](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:252)

5. **Medium — Cover the second class order of a visible raised toast, or narrow the README claim.** Append `[class="toast show above"] { z-index:60 !important }`. When a raised toast replaces an ordinary toast that is still visible, `show` is already present and `toast()` appends `above`. The rule wins, putting the toast below the landing. The checker only constructs `class="toast above show"` and passes. Add this failing case if the README retains its raised-toast ordering claim. [Toast class updates](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/js/helpers.js:19) · [Toast fixture](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:277) · [README claim](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/README.md:156)

6. **Low — Remove the new inline fixture’s exact-format dependency.** Change only `style="display:none"` to `style="display: none"` on Congratulations. The page behaves identically, but the fixture assertion fails before any mutant runs. Locate the opening tag by ID and replace its style value independently of spacing and attribute order. The reformatted fixture should pass intact and fail after adding inline `z-index:1; z-index:72`. [Inline mutation fixture](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:295)

I reviewed `99c7796..78059b5` and the full PR against `7dd81e1` statically. I executed no PR code or tests and edited no files.

CHANGES REQUESTED on 78059b5

</details>

**My answers:** all six agreed, all fixed; nothing disputed. Two rounds of parser holes, so rather than patch each
form, the reader now refuses whatever it can't read in general (a narrower grammar, not a bigger parser):
1. **Medium, escapes before declarations are split — agreed, fixed in general:** any backslash left in a sheet or
   a `style` attribute (outside comments) fails the check. Neither `index.html` nor `vendor/fonts/fonts.css` has one.
2. **Medium, comment boundaries — agreed, fixed:** a comment becomes a space, as CSS keeps its token boundary, in the
   sheet and in an inline `style` alike (strings respected). `z-index:1/**/0` now reads `1 0`, which fails as
   unreadable; the inline `/* modal */ z-index:72` is read.
3. **Medium, CSS integers — agreed, fixed:** a z-index value must be an integer (optional sign) or `auto`; `0x1`
   fails as unreadable.
4. **Medium, styles and overlays the HTML scan could miss — agreed, fixed, and widened:** `<style>` is found in any
   case; linked local style sheets (`vendor/fonts/fonts.css` today) are read in document order too, and a linked
   sheet from elsewhere fails; a sheet with a `media` attribute counts as conditional. Overlays are found among
   every start tag, any element; a character reference in any tag's id or class fails the check.
5. **Medium, the raised toast's other class order — agreed, fixed:** both `toast above show` and
   `toast show above` are checked.
6. **Low, the inline fixture's exact format — agreed, fixed:** Congratulations' tag is found by its id, whatever its
   spacing and attribute order; its style respaced passes, and inline `z-index:1; z-index:72` on it is caught.

**Missing tests — all added:** an escaped `z\-index` and an escaped `\(` (caught: escape); a comment inside the
inline style (caught on 72) and a z-index only in an inline comment (not flagged); `z-index:1/**/0` and `0x1` after
72 (caught: unreadable); an upper-case `<STYLE>` (caught on 72); `class="over&#108;ay"` (caught: character
reference); a `<section>` overlay (caught on 72); `[class="toast show above"] { z-index:60 !important }` (caught);
a linked sheet from elsewhere (caught); Congratulations' tag respaced (passes) with an inline 72 (caught); a signed
`+5` (not flagged). Each failing assertion read off one by one: each fails for its own reason.

### Round 3 (`gpt-6.2-astra`, `ask.sh`, delta `78059b5..37b2a88`) — changes requested
<details><summary>GPT's review, verbatim (its links to local file paths kept as given)</summary>

All six round-2 findings are resolved for their reported cases. **Changes are still required.** The checker can miss an ordinary ID rule that raises an overlay, and it can accept a landing rule that exists only in an HTML comment.

### Round-2 findings

| Finding | Result on `37b2a88` |
|---|---|
| 1. Escaped declarations | Resolved. Both escaped forms fail before declaration splitting. |
| 2. CSS comments | Resolved for both reported cases. The inline comment exposes the following 72, and `1/**/0` is rejected. The inline regression uses Congratulations and exercises the same code path as Mix. |
| 3. Integer syntax | Resolved. `0x1` is rejected before numeric conversion. |
| 4. Uppercase style and encoded overlay class | Resolved. The second `<STYLE>` is read, and the encoded class is rejected before overlay filtering. |
| 5. Raised-toast class order | Resolved. The checker evaluates both orders, including `toast show above`. |
| 6. Respaced inline fixture | Resolved for the requested spacing and attribute-order changes. The respaced control and its inline 72 mutant are present. |

### Required changes and missing tests

1. **Medium — Recognize HTML tag boundaries when discovering overlays and sheets.** Add `<div title="2 > 1" id="rewardoverlay" class="overlay"></div>` and `#rewardoverlay { z-index:72 }`. The tag scan stops at the quoted `>`, so it misses the new overlay. The ten original overlays still satisfy the count. A second case hits an explicit ticket requirement: move the live `#landingoverlay { z-index:71 }` rule into `<!-- <style>#landingoverlay { z-index:71 }</style> -->` after the real sheet. The browser falls back to 70, but the checker still reads 71 from the comment. Add both as failing cases. The repository already has a quote-aware start-tag pattern. [Overlay discovery](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:284) · [Sheet discovery](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:235) · [Existing tag pattern](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/helpers/vendor.mjs:67)

2. **Medium — Restore the character-reference guard on inline styles.** Give Mix `style="display:none; z&#45;index:72"`. HTML decodes the property name to `z-index`. The checker splits at the reference’s semicolon and finds no such declaration. This regresses from `78059b5`, which rejected a character reference in any overlay attribute. Add this mutant and require failure on 72 or an explicit unreadable-reference diagnostic. The repository already has `decodeRefs`. [Inline style reader](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:294) · [Existing decoder](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/helpers/vendor.mjs:115)

3. **Medium — Preserve CSS token boundaries without changing selector meaning.** Add `#congratsoverlay { background:url(a/*b); z-index:72; /* end */ }`. Inside that unquoted URL, `/*` is literal. The scanner treats it as the start of a comment and erases the real 72 through `/* end */`. This must fail. Add `.stage/**/.overlay { z-index:99 }` as a passing control. It requires both classes on the same element, but inserting a space turns it into a descendant selector and makes the checker reject the landing. The repository’s vendor tests already cover the URL spelling. [Comment handling](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:216) · [Existing URL case](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/vendor.test.mjs:175)

4. **Low — Narrow the README’s “winning z-index” claim to explicit `z-index` declarations.** Append `#cardoverlay { all:initial; position:fixed }`. The later rule resets the card’s z-index to `auto`, while the checker continues to report 90. Narrowing the README and test comment is sufficient for this ticket. If the effective-cascade claim is retained, add this as a failing mutant. [Declaration filter](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:245) · [README claim](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/README.md:154)

5. **Low — Make the mutation helpers accept markup the checker already supports.** Change the main sheet’s closing tag to `</STYLE>`. The intact checker reads the sheet, but `withCss` inserts nothing and the first mutation assertion fails. Changing Congratulations to `style='display:none'` likewise makes the inline replacement a no-op. Add both as passing baseline controls, then verify that each helper actually inserts its 72 and that the checker rejects it. [CSS and inline mutation helpers](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:326)

6. **Low — Keep linked-sheet reads inside the repository.** `<link rel="stylesheet" href="../outside.css">` passes the local-sheet check and reaches `readFileSync` outside the checkout. The result then depends on the reviewer’s filesystem. Reject a resolved path outside the repository before reading it. Add a case that expects the explicit rejection even when the file is absent, plus a repository-local sheet fixture containing `#congratsoverlay { z-index:72 }` that must fail on 72. The current external-URL mutant does not exercise a successful local read containing a stacking rule. [Linked-sheet reader](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:232)

I reviewed `78059b5..37b2a88` and the full PR against `7dd81e1` statically. The four ticket mutations are present. D9, D14, the round-4 review and answers, and the refusal correction are recorded. The PR changes neither `js/` nor `index.html`. I executed no PR code or tests and edited no files.

CHANGES REQUESTED on 37b2a88

</details>

**My answers:** all six agreed, all fixed; nothing disputed. The reader now reads the page the way the HTML parser
does, reusing `tests/helpers/vendor.mjs`' quote-aware `TAG` and `ATTR` (now exported) and its `decodeRefs`, rather
than growing a second set of patterns.
1. **Medium, HTML tag boundaries — agreed, fixed:** start tags are read with quoted values consumed whole, so
   `title="2 > 1"` no longer ends the tag; HTML comments and script bodies are skipped before sheets and overlays are
   found, so a `<style>` only inside `<!-- … -->` is not read.
2. **Medium, a character reference in an inline style — agreed, fixed by decoding:** each tag's id, class and style
   are decoded with `decodeRefs`; one it can't decode fails the check. `z&#45;index:72` on Mix reads as 72 and is
   caught, and `class="over&#108;ay"` now reads as an overlay (round 2's case is still caught, on its 72).
3. **Medium, comment boundaries without changing selectors — agreed, fixed:** a comment now leaves nothing in its
   place, as in CSS; strings and unquoted `url(…)` are kept whole (inside either, `/*` is text); a comment between
   two name characters (`1/**/0`) fails as unreadable. `.stage/**/.overlay` reads as `.stage.overlay` and is not
   flagged; `url(a/*b); z-index:72` is caught on 72.
4. **Low, `all` resets z-index — agreed, fixed by reading it** rather than narrowing the claim: `all:initial` and
   `all:unset` set z-index to auto (read as 0); any other `all` value fails as unreadable. The README says the
   z-index comes from `z-index` and `all` declarations.
5. **Low, helpers that silently do nothing — agreed, fixed:** every mutation helper asserts it changed the page;
   `withCss` finds `</style>` in any case; the inline helper finds the tag by id, any quoting, and replaces a single-
   or double-quoted style. Controls: an upper-case `</STYLE>` and a single-quoted style both pass, and a 72 through
   each helper on them is caught.
6. **Low, linked sheets outside the repository — agreed, fixed:** a linked sheet's href must be a plain relative
   path that resolves inside the repository, checked before reading; `../outside.css` fails. A local sheet's rules
   are exercised through an injected reader (`checkLandingStacking(html, readSheet)`) rather than a fixture file:
   `#congratsoverlay { z-index:72 }` in it is caught, and a harmless one passes.

**Missing tests — all added** (each listed above as a case; each failing assertion read off one by one).

**The trend, for the owner:** three rounds, each finding new ways a text reader can be fooled (no High in any). Round
4 is the last under today's cap; if it is not clean, I stop and report rather than patch again.

### Round 4 (`gpt-6.2-astra`, `ask.sh`, delta `37b2a88..749f974`) — changes requested; the last round under the cap of four
<details><summary>GPT's review, verbatim (its links to local file paths kept as given)</summary>

`749f974` catches all four mutations named in TUN-161. Two round‑3 findings remain partially resolved, and the checker can still accept both a live `#congratsoverlay` rule at 72 and a landing rule that exists only in inert markup.

### Round‑3 findings

| # | Result on `749f974` |
|---|---|
| 1. HTML tag boundaries | Resolved for both reported cases. The quoted `>` preserves the reward overlay, and a sheet inside an actual HTML comment no longer supplies the landing’s 71. |
| 2. Inline character references | The checker decodes Mix’s `z&#45;index:72` and rejects 72. The regression assertion still accepts any `AssertionError`, so it does not pin the requested diagnostic. |
| 3. CSS token boundaries | Resolved for both reported cases. `url(a/*b)` preserves the following 72, and `.stage/**/.overlay` remains a compound selector. |
| 4. `all` resetting the card | Resolved. The later `all:initial` sets the card’s modeled z-index to 0 and fails the comparison. |
| 5. Mutation helpers | Partially resolved. The helpers handle the two generated fixtures, but the mutation suite still fails if either requested spelling is already in `index.html`. |
| 6. Repository-local sheet reads | Partially resolved. `../outside.css` is rejected before reading, and the injected local-sheet tests cover 72 and 5. The path check does not resolve filesystem links. |

### Required changes and missing tests

1. **Medium — Distinguish live stylesheet text from inert HTML.** Add `<style><!--` followed by `#congratsoverlay { z-index:72 }` and then `--></style>`. CSS accepts those markers around a top-level rule. The global HTML-comment replacement erases the rule before the checker sees it. In the other direction, move the landing’s only 71 rule into `<template><style>#landingoverlay { z-index:71 }</style></template>`. The checker counts the inert sheet and accepts 71 while the live landing falls back to 70. Add both as failing cases. Explicit rejection of unsupported markup is sufficient here. Narrow the README’s “as the HTML parser would” claim to the contexts the scanner handles. [HTML scan](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:240) · [README](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/README.md:154)

2. **Medium — Preserve CSS token boundaries through declaration splitting.** Add `#congratsoverlay { background:url(tile[.svg); z-index:72 }`. The `[` is part of the unquoted URL. `splitTop` counts it as an opening bracket, skips the declaration separator, and loses the 72. Also add `#congratsoverlay { z-index:72; z-index:+/**/1 }`. The browser discards the invalid second value, but comment removal joins `+` and `1`, so the checker accepts 1. Both cases should fail on 72 or an explicit unsupported-syntax diagnostic. The header’s “comments as spaces” description also needs correcting. [Declaration splitter](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:203) · [Comment scanner](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:221) · [Header](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:148)

3. **Low — Make the fixture checks work when the source already uses the target spelling.** With `</STYLE>` in the real page, `upperEnd` replaces it with itself and `changed` throws. With Congratulations already using `style='display:none'`, constructing `singleQuoted` likewise throws. Exercise the fixture setup with each spelling already present. The intact page should pass, then the inserted 72 should fail on Congratulations. Construct the mutants before `assert.throws` so a helper assertion cannot satisfy the checker assertion. Pin the decoded Mix case to its 72 diagnostic as well. [Fixture setup](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:379) · [Mutation assertions](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:443)

4. **Low — Check the linked sheet’s filesystem destination before reading.** A relative href such as `local.css` passes the URL-prefix check even when that path is a symlink to a sheet outside the checkout. `readFileSync` then follows it. Compare canonical filesystem paths before reading and retain the early rejection for a missing `../outside.css`. Add a case with an in-repository link pointing to an external fixture and require the repository-boundary diagnostic. [Linked-sheet reader](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:256)

The full PR records D9, D14, the TUN‑139 round‑4 review and answers, and the corrected refusal outcome. Its diff contains no changes to `js/` or `index.html`. I reviewed both requested Git ranges statically, ran no PR code or tests, and edited no files.

CHANGES REQUESTED on 749f974

</details>

**My answers:** all four agreed and fixed, under the owner's **C** (decision 2 above), after the round was first held
unpatched under the coordinator's stop rule. Nothing in `js/` or `index.html`.
1. **Medium, live sheets vs inert markup — agreed, fixed.** `startTags` now reads the page in order: an HTML comment
   is skipped only outside raw text; the bodies of `<style>`, `<script>`, `<title>`, `<textarea>`, `<noscript>` and
   the like are raw text, never tags or comments; a `<template>`'s content is skipped whole. In CSS, `<!--` and `-->`
   are ignored between rules and refused inside a block. The README and the header no longer say "as the HTML parser
   would": they name the contexts read, and say it is not a full parser.
2. **Medium, token boundaries in declaration splitting — agreed, fixed.** Strings and unquoted `url(…)` are opaque to
   the comment stripper, the declaration splitter and the block scanner alike (`opaqueEnd`), so `url(tile[.svg)` no
   longer hides the next declaration. A comment that would join two tokens fails, now including a sign and its
   number (`+/**/1`). The header's stale "comments as spaces" is corrected.
3. **Low, fixture checks — agreed, fixed.** The upper-case `</STYLE>` and single-quoted style fixtures are idempotent
   and are run on pages that already use each spelling (twice over); every mutant is built before its
   `assert.throws`; and every mutant is pinned to its own message — the decoded Mix case to
   `#mixoverlay's style attribute": 72`.
4. **Low, symlinked sheets — agreed, fixed.** `readLocal(href, root)` refuses a path outside `root` as written before
   reading, then follows links on disk (`realpathSync`) and refuses a real path outside the real root. A new test
   builds a stand-in repository in a temporary folder, with a junction leading outside: the linked sheet through it
   fails with the boundary message, `../outside/x.css` and a missing `../missing.css` fail before any read, and a
   sheet inside is read.

**Missing tests — all added:** `<style><!-- … --></style>` (caught on 72); the landing's rule only in a `<template>`,
as a `<textarea>`'s text, or in a `<noscript>` (each caught: the landing falls to 70); `url(tile[.svg); z-index:72`
(caught) and with 5 (not flagged); `+/**/1` (caught); `<!--` inside a block (caught); a `<template>`'s sheet and
overlay, a sheet in an HTML comment, a `<textarea>`'s text (none flagged); the fixture pages; the symlink test. Each
fix was also undone in a throwaway copy, one at a time — the template skip, url() opacity, the sign-joining rule,
the comment markers, the real-path check, raw text beyond `<style>` — and its test failed each time.

### Round 5 (`gpt-6.2-astra`, `ask.sh`, on `1d88bc5`; this round's own changes `749f974..409d905`) — changes requested; the owner's extra round
<details><summary>GPT's review, verbatim (its links to local file paths kept as given)</summary>

`1d88bc5` catches all four mutations named in TUN-161. Two variations on the round‑4 cases still let the checker accept a live Congratulations rule at 72.

| Round‑4 finding | Result on `1d88bc5` |
|---|---|
| 1. Live CSS and inert HTML | **Partially resolved.** The `<!-- … -->` stylesheet and the plain `<template>` cases have the requested assertions. Template delimiters inside HTML comments can still make the scanner skip a live sheet. |
| 2. CSS token boundaries | **Partially resolved.** `url(tile[.svg)` preserves the following declaration, and `+/**/1` triggers the intended diagnostic. URL recognition still depends on a 64-character lookahead. |
| 3. Fixture setup and diagnostics | **Resolved for the requested cases.** The uppercase end tag and single-quoted style fixtures work when applied twice. The mutants are constructed before `failsWith`, and the decoded Mix case requires Mix’s inline 72 diagnostic. |
| 4. Linked-sheet filesystem boundary | **Resolved.** The reader checks containment before filesystem access, checks the canonical destination, then reads that destination. The junction or symlink fixture requires the boundary diagnostic. |

### Required changes and missing tests

1. **Medium — Keep template depth tied to actual tags.** Insert the following in the head. The middle sheet is live. The `nest` regex counts the first comment’s `<template>` as an opening tag and skips across the sheet until the second template ends. Add this as a mutant that must fail on Congratulations at 72 or an explicit unsupported-template diagnostic. Either outcome fits a small parser. [Template scanner](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:280)

   ```html
   <template><!-- <template> --></template>
   <style>#congratsoverlay { z-index:72 }</style>
   <template><!-- </template> --></template>
   ```

2. **Medium — Remove the fixed lookahead for unquoted URLs.** Take the existing `background:url(tile[.svg); z-index:72` mutant and insert 64 spaces immediately after `url(`. That whitespace is legal. `opaqueEnd` no longer sees the first URL character, so `splitTop` counts `[` as an opening bracket and misses the semicolon before `z-index`. Add the padded case and require the Congratulations 72 diagnostic. [URL recognition](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:215)

3. **Low — Make the remaining formatting controls idempotent.** Change Congratulations’ real attribute to `style="display: none"`. The intact page has the same behavior, but `withCongratsStyle("display: none")` now fails its `changed` assertion before the mutant runs. The reformatted landing fixture has the same problem when the source already uses its exact multiline spelling. Exercise both source spellings. Each intact page should pass, followed by the intended failure when Congratulations gets 72 or the landing rule is removed. [Style fixture](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:446) · [Landing fixture](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:458)

4. **Low — Pin broad-selector diagnostics independently of overlay order.** Insert `<div id="welcomeoverlay" class="overlay" hidden></div>` before the first existing overlay. The intact stacking check passes. The `.overlay { z-index:72 }` mutant then correctly reports `#welcomeoverlay`, but its assertion requires `#compoverlay`. The grouped attribute test at 71 has the same dependency. Add this ordering as a control and require the offending selector and value, or use a fixture with a fixed overlay order. [Mutation expectations](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:508)

5. **Low — Isolate the filesystem fixture from the page’s stylesheet spelling.** Change `href="vendor/fonts/fonts.css"` to the equivalent `href="./vendor/fonts/fonts.css"`. The real reader resolves the same file, but the junction test routes it to the temporary repository and fails with `ENOENT` before exercising the boundary. Add that equivalent href as a passing case, or exercise `readLocal` directly against the stand-in repository. [Fixture reader](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-80/tests/landing-modal.test.mjs:551)

I reviewed both requested Git ranges statically. The TUN‑139 record includes D9, D14, the round‑4 review and answers, and the corrected refusal outcome. The full PR changes neither `js/` nor `index.html`. I ran no PR code or tests and edited no files.

CHANGES REQUESTED on 1d88bc5

</details>

**GPT's verdict on the merged code: CHANGES REQUESTED on `1d88bc5`, with 2 Medium and 3 Low findings open.** Not
patched: under D7, a round 5 that isn't clean stops the review, with no sixth round without the owner; the owner then
chose to merge and track them (decision 3 above, D9 = A) in Backlog ticket **TUN-163**. All five agreed as real limits
of the reader or its fixtures; none is in `index.html` or the game, and none is a High.
1. **Medium, template depth from `<template>` text inside an HTML comment** — agreed. `startTags`' nesting count reads
   tags with a regex and doesn't skip comments, so a commented `<template>` opens a level. Not patched.
2. **Medium, the 64-character lookahead for unquoted `url(`** — agreed. `opaqueEnd` looks only 64 characters ahead for
   the first character after `url(`; longer whitespace defeats it. Not patched.
3. **Low, two more formatting fixtures** — agreed. `withCongratsStyle("display: none")` and the reformatted landing
   rule assert the page changed, so a page already in that spelling fails the fixture. Not patched.
4. **Low, broad-selector mutants pinned to overlay order** — agreed. The `.overlay` and grouped-attribute mutants name
   `#compoverlay`, the first overlay after the landing today. Not patched.
5. **Low, the symlink test routes the page's own sheet by its exact href** — agreed. Not patched.

**Missing tests:** none added; each case goes with its finding to TUN-163.
**Checks on `1d88bc5`:** CI's syntax check and full suite green; local syntax check and full suite: 1538 tests,
1533 pass, 0 fail, 5 skipped.
