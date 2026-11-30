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
   `#world` emblems before the row (their `filter` makes layer-0 contexts too) still paint under it, as
   flex `order` puts the row after them on narrow screens and the DOM does on desktop.
3. **`DESIGN.md`'s Tempo-number entry** says a press's focus never counts as the keyboard's "after the load
   gate opens", that a press on the word hides a keyboard number already showing, and that the number
   paints under the ☰ menu and the pinned band.

**Tests** in `tests/tempo-tip.test.mjs`: a keyboard-shown number hidden by a mouse press and by a tap on the
label with no focus event after it, back on the next arrow; a right-button press leaves it; `.settings`
isolates and is not dimmed, and the band and menu sit above layer 0. Each mutation-checked (revert the line,
see the test fail). The existing round-3 opacity test's `.settings` pattern takes the new declaration.
