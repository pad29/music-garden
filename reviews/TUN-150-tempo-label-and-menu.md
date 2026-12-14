# TUN-150 — Hide the tempo number when the word Tempo is tapped, and keep it under the open side menu

Size **S** (label and section agree). The three items GPT left open in TUN-148's PR review, round 4
(`reviews/TUN-148-tempo-number-tooltip.md`, *PR review, round 4*): its Medium 1, its Low 2, and the
`DESIGN.md` wording. Its Lows 3 and 4 stay out of scope (the ticket's *Out of scope*).

## Plan (Claude)

1. **A press on the word "Tempo" hides a keyboard number** (GPT's Medium). `pressedTempoLabel` in
   `js/playback.js` still records the press as the pointer's (`pointerFocus`, for any button, as now), and on
   a primary press (`pointerdown` with `button === 0`) or a `touchstart` it also clears `tempoTip.key` and
   redraws. Native label activation is untouched: the handler stays passive and adds no listener, so
   `LOAD_GATE_EVENTS` needs nothing new. The next arrow key brings the number back (the slider's own
   `keydown`, unchanged). A right-button press opens no label activation and leaves the number.
2. **The number paints under the open ☰ menu and the pinned band** (GPT's Low). `isolation:isolate` on
   `.settings` (GPT's suggestion). It makes the row a stacking context at layer 0 without dimming it, so the
   tip's `z-index:50` counts only inside the row: `#topband` (30, sticky on narrow screens) and `#sidetools`
   (40), both siblings of the row, paint over it. Toasts, cards and overlays (55 and up) still win. The
   `#world` emblems (their `filter` makes layer-0 contexts too): on narrow screens flex `order` puts the row
   after them, so the tip paints over them; on desktop the DOM puts them after the row, so they paint later,
   but they sit below the row and the tip rises above it, so nothing overlaps (corrected after GPT's round 1,
   Low 1).
3. **`DESIGN.md`'s Tempo-number entry** says a press's focus never counts as the keyboard's "after the load
   gate opens", that a press on the word hides a keyboard number already showing, and that the number
   paints under the ☰ menu and the pinned band.

**Tests** in `tests/tempo-tip.test.mjs`: a keyboard-shown number hidden by a mouse press and by a tap on the
label with no focus event after it, back on the next arrow; a right-button press leaves it; `.settings`
isolates and is not dimmed, and the band and menu sit above layer 0. Each mutation-checked (revert the line,
see the test fail). The existing round-3 opacity test's `.settings` pattern takes the new declaration.

## PR review, round 1 (`gpt-6.2-astra`, through `ask.sh`, on `1e6029f`)

<details><summary>GPT's review, verbatim — CHANGES REQUESTED</summary>

I reviewed `0792516..1e6029f`. The label handler and CSS fix both satisfy the reported cases in source. I found two Low changes to make before approval.

1. **Low — The plan gets desktop paint order backwards.** At 1280px in a package with unlit emblems, `.settings` comes first at `index.html:692` and `#world` follows at `index.html:756`. The filtered emblems therefore paint later than the isolated row. That has no apparent visual consequence in this layout because the strip is below the row and the tip extends upward. At widths up to 1000px, the plan’s reasoning holds because `#world` has order 5 and `.settings` has order 6. Correct the desktop explanation at `reviews/TUN-150-tempo-label-and-menu.md:19`. The CSS can stay. [CSS Flexbox paint order](https://www.w3.org/TR/css-flexbox-1/#painting)

2. **Low — The stacking test can pass with the original menu bug restored.** Move the intact `#tempoCtl` immediately outside `.settings`. The assertions still find the isolated row, the menu, the band, and the slider beside its tip. But the tip’s `z-index:50` now escapes the row and can cover the menu at 40 again. At `tests/tempo-tip.test.mjs:494`, assert that `#tempoCtl` is inside the settings row’s matching closing tag. Mutation-check it by moving the control just past that tag and verifying the test fails. Also require the menu lookup at line 499 to succeed before comparing positions, since `-1 < band` passes.

**One additional missing test.** At `tests/tempo-tip.test.mjs:391`, the test name promises hover and drag coverage, but the test only starts a drag. Add a hover-only case on a hybrid device. Let the mouse hover timer fire over the range, tap the word with a finger, and verify the number remains visible until the mouse leaves. This catches a label handler that unnecessarily calls `stopTempoHover()` while still passing the drag case.

The runtime behavior checks out. A primary label press clears only `key`, so a live drag or hover can still display the number. An ordinary pen-tip press follows the primary-button path, while a pen barrel-button `pointerdown` follows the secondary-button path. Neither listener cancels native label activation. Both event types are already gated, the accessible name remains “Tempo,” and the scheduler is untouched. `DESIGN.md:194` accurately qualifies the focus rule with “after the load gate opens.” [Pointer Events button definitions](https://www.w3.org/TR/pointerevents3/#the-button-property)

Studio controls and row wrapping leave the tip inside the same isolated row. The menu, sticky band, toasts, cards and overlays retain their intended priority, and isolation preserves full tip opacity. I reviewed source only. The 35 passing tests and mutation results are author-reported. The owner’s phone-sized playtest remains pending. For a conclusive check, open ☰ and keyboard-focus Tempo with the menu still open so that both are visible where they overlap. A tip that disappears on blur cannot demonstrate paint order.

CHANGES REQUESTED

</details>

### My answers (fixed in the next head)

No Blocker, High or Medium. All three agreed and fixed; none changes what the player sees, so by the owner's
delegation for today (2026-11-30) **no re-review**: round 1 is the only PR-review round.

1. *Low — desktop paint order in the plan:* agreed. On desktop `#world` follows the row in the DOM and paints
   after it; nothing overlaps because the emblems sit below the row and the tip rises above it. Plan item 2
   corrected in place, marked as corrected. The CSS stays, as GPT says.
2. *Low — the stacking test passes with Tempo moved out of the row:* agreed. The test now finds the settings
   row's own closing tag by counting `<div>`s and requires `#tempoCtl` and `#tempoTip` inside it, and requires
   the menu lookup to succeed before comparing positions. Mutation: Tempo's control moved to just past the
   row's closing tag — the test fails.
3. *Missing test — a hybrid device's resting mouse:* added to "a press on the label leaves a mouse's own hover
   or drag number alone": the mouse's hover number is up, a finger taps the word (`pointerdown` and
   `touchstart`), the number stays through another pause, and goes when the mouse leaves. Mutation:
   `stopTempoHover()` in the label handler — the test fails.

Tests: `tests/tempo-tip.test.mjs` 35/35 (the 32 from TUN-148 plus 3 new), `tests/load-gate*.test.mjs` pass.
Eight mutations, each caught: label press keeps `key`; no redraw; every `pointerdown` primary; `touchstart` not
primary; isolation removed; the row dimmed; Tempo moved out of the row; the label press stopping the hover.
Full suite: CI.

### Browser check (AO's browser, 1280×720, local server on `1e6029f`'s files)

- Level 1 (*Wake the Seeds*), Tab from Voice onto Tempo, then an arrow: the number ("111") over the thumb at
  full strength, with the fix and with `.settings`' isolation taken out — the same picture.
- **Not reached:** a narrow width (AO's browser has no viewport control), so the menu-over-number paint order
  is the tests' and the owner's phone-sized step. A real label tap with the slider keeping its focus.
- **Seen, not this change:** in the Studio (reached by the `?dev` jump), the same Tab and arrow show no number
  (the focus ring is on and the thumb moves), with the row's isolation and without it, so it predates TUN-150.
  A resting mouse showed none there either, but hover was not compared on level 1. Filed to Backlog, not
  fixed here. *Later (TUN-153, 2026-12-13): measured then, AO's browser hid the page after its commands
  and the game dropped the number, on level 1 and in the Studio alike; held back, the number showed in both.
  Why level 1 showed it here is not known. `reviews/TUN-153-studio-tempo-number.md`.*
