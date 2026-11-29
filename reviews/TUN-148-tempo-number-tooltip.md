# TUN-148 — Show the tempo number when hovering over the Tempo slider

Branch `ao/tempo-tooltip/root` · PR (pending) · Size S

## Owner's decisions

1. *Design checkpoint (`needs-owner`)* — the owner named the ticket for 2026-11-29 and answered both open
   questions before work began (relayed by the orchestrator, 2026-11-29, 3:50 PM Central), so the plan below
   builds without a further stop.
2. *What should a touch player see?* — **A**: the number while a finger drags the slider, hidden on release.
3. *What does it say?* — **A**: the number alone, for example "40".
4. Also from the owner: same style and pause as the note-name tooltip in `js/grid.js`; the number comes
   from the slider itself after every path that changes the tempo without the player touching it, with a
   test for each path; keyboard and screen-reader players get the number too.

## Plan (Claude)

- **One tip element**, `<span id="tempoTip" class="notetip" hidden aria-hidden="true">` at the end of
  `<body>` — the note-name tip's class, so the same look. `aria-hidden`: the native range already announces
  its own value to a screen reader, and a second copy would be read twice.
- **One source of truth.** The tip's text is always `tempoEl.value`, read when it is drawn. The slider's
  `value` setter is wrapped once (on the element, delegating to the inherited setter) so that every
  assignment from code — groove, famous loan, song load, undo/redo restore, cloud and boot settings, and
  any added later — redraws a visible tip. No call site changes.
- **When it shows** (in `js/playback.js`, beside `tempoEl.oninput` — nowhere near `pump()`, which TUN-146
  is changing): mouse or pen resting on the slider for the note tip's pause (`TIP_PAUSE_MS`, hoisted from
  `js/grid.js` so the two can't drift); a mouse drag, at once; a finger on the slider (`touchstart` →
  `touchend`/`touchcancel`); keyboard focus (`:focus-visible`) or an arrow key on the slider. Hidden when
  none holds — pointer left, button released, finger lifted, blur. Hover listens to `pointerenter` with
  `pointerType` ≠ touch, so the compatibility mouse events after a tap can't leave a tip on a phone.
- **Placement:** above the thumb (`notetip`'s own `translate(-50%,-100%)`), recomputed on every redraw so it
  follows a drag; redrawn on scroll and resize.
- **Tests** (`tests/tempo-tip.test.mjs`; the harness's `#tempo` gains recorded listeners): hover after the
  pause and not before; mouse drag shows at once and follows `input`; leave/release hides; touch shows on
  touchstart, follows, hides on touchend and touchcancel, and a touch-typed pointerenter never shows it;
  keyboard focus and arrows show it, blur hides it; and with the tip up, each programmatic path redraws it
  to the slider's value — groove pick, famous reveal (loan), its undo (the loan's return) and redo, song
  load, cloud settings, boot settings — plus "nothing else changes": `playerTempo`, the saved setting and
  the shared song read the same as without the tip.

## Build notes (Claude)

- Built as planned. One addition the plan didn't foresee: `tests/load-gate.test.mjs` requires every event
  the game listens for to be declared input or not. `pointerenter` joins `LOAD_GATE_EVENTS` (input, like its
  partner `pointerleave`); `focus` joins the test's `NOT_INPUT` beside `blur` (a browser default the gate
  leaves alone, and the tip's focus handler only draws).
- The thumb's position assumes the native thumb is about 16px wide; the tip may sit a pixel or two off its
  centre in another browser.

## Tests

- `tests/tempo-tip.test.mjs`, 17 tests at `f71d52a` (23 after round 1): hover pause (and the shared constant), pen, leave-before-pause,
  mouse drag (press, `input`, off-slider, release, cancel), position at 40 and 180, touch (finger down,
  drag, lift, cancel; touch-typed pointer events never hover), keyboard (Tab, a click's focus, arrows,
  Home/End/PageUp/PageDown, blur), the markup (aria-hidden, outside the label, no `aria-valuetext`), one per
  programmatic path (groove, famous loan, undo, redo, song load, cloud settings, boot settings), a hidden tip
  staying hidden, and clamping/loan/save/share unchanged.
- Run locally: the new file plus tempo-fixes, persistence, click, cloud-sync, groove, site-headers,
  game-scripts, load-order-review, hostile-links, vine-glow-redraw, famous-meter, signin-song-load, vendor,
  load-gate, contributing, packages-detailed, workflow-refs — all pass. The full suite is CI's (over 30
  minutes on this machine).
- **Not verified:** the browser check. AO's browser refused to start ("A daemon … started concurrently with
  different daemon configuration", `AGENT_BROWSER_START_FAILED`) on the first try and the one retry, so the
  look, placement and the touch behaviour on a real page are the owner's playtest.

## PR review, round 1 (`gpt-6.2-astra`, through `ask.sh`, on `f71d52a`)

<details><summary>GPT's review, verbatim — CHANGES REQUESTED</summary>

1. **High — `js/playback.js:421` — A finger release can leave the number on screen.** Tab to Tempo, press an arrow, then drag the already-focused slider with a finger. `touchend` clears `touch`, but `key` stays true because focus never moved. A pending mouse-hover timer on a hybrid device can also reopen the tip after release. On touch start, cancel the timer and clear prior hover and keyboard display state. Let the next navigation key show the number again.

2. **Medium — `js/playback.js:417` — Drag ownership and cleanup are incomplete.** Any non-touch button starts a drag, and *any* window `pointerup` ends it, including another pointer’s release. Conversely, if the window loses focus during a drag and misses the release, `drag` survives even after `pointerleave`. Track the initiating primary-button `pointerId`, handle its release, cancellation and capture loss, and clear pending hover and drag state on window blur or document hide. Check an off-slider release with native range capture, where `pointerleave` can arrive **after** `pointerup`. [Pointer Events, implicit release of capture](https://www.w3.org/TR/pointerevents/#implicit-release-of-pointer-capture)

3. **Medium — `js/playback.js:420` — The touch path requires two event APIs.** A touch `pointerdown` is explicitly ignored. If a browser supplies touch Pointer Events without legacy `touchstart`, the native slider can change while every `input` redraw keeps the tip hidden. Use the touch pointer press as a valid start and end it on the matching release or cancellation. Preserve the browser’s native range manipulation. [Touch Events, legacy API guidance](https://www.w3.org/community/reports/touchevents/CG-FINAL-touch-events-20240704/)

4. **Medium — `js/playback.js:406` — A song load can put the right number over the wrong control.** `applySong()` assigns tempo at `js/save-share.js:87`, which immediately measures the thumb. It then calls `syncMeterUI()`, which can reveal the Pick-up control and move Tempo in the centered settings row. A focused tip stays at its old coordinates until another input, scroll or resize. Anchor the tip to a positioned wrapper around the range so it moves with the control when the row reflows.

5. **Medium — `index.html:1029` — The number can paint over a reward card.** The body-level tip and `.overlay` both have `z-index:70`, and the tip comes later in paint order. If a power card opens while Tempo has keyboard focus, `showPower()` displays the card without moving focus, so the number remains above it. Keep the tip in the settings row’s stacking context or explicitly dismiss it when an overlay covers the slider.

6. **Medium — `js/playback.js:423` — Keyboard focus bypasses the load gate.** Tab’s native focus change is intentionally allowed during loading. Once `playback.js` has installed this listener, that focus change draws the tip even if a later script fails and the gate stays shut. Keep native focus available, guard the tip handler with `loadGateOpen`, and reconcile an already keyboard-focused slider when the gate successfully opens.

### Missing tests

1. **High — `tests/tempo-tip.test.mjs:119`.** Start with keyboard focus and an arrow press, then touch-drag and release the same slider without a blur. Assert the number follows the drag, is hidden on release, stays hidden past 450 ms, and returns on the next arrow. Repeat with a mouse hover timer pending at touch start.
2. **Medium — `tests/tempo-tip.test.mjs:94`.** Start a primary drag with pointer A. Release pointer B and assert A’s tip still follows `input`. In separate runs, lose capture or blur the window without delivering A’s `pointerup`, then assert the tip stays hidden after the hover deadline. Also verify a secondary-button press does not start a drag.
3. **Medium — `tests/tempo-tip.test.mjs:121`.** Deliver touch `pointerdown`, native `input`, and matching `pointerup` with no legacy Touch Events. Assert visible, updated, then hidden. The current test explicitly expects the press to leave the number hidden.
4. **Medium — `tests/tempo-tip.test.mjs:191`.** In a real browser, keyboard-focus Tempo in an unmetered Studio, then open a metered song at a width where revealing Pick-up moves the slider. Assert the number and its position against the **final** thumb without firing scroll or resize. Open a power card with focus still on Tempo and verify the number does not paint over it.
5. **Medium — `tests/load-gate.test.mjs:47`.** Focus Tempo after its handler is installed but before the gate opens. Assert native focus succeeds and the tip stays hidden. On successful boot, assert the still-focused slider shows the saved value. In the failed-script case, assert it stays hidden.
6. **Medium — `reviews/TUN-148-tempo-number-tooltip.md:62`.** The native-browser check is still pending. On iOS Safari, drag to 40, lift, and wait past the hover delay. In Firefox, drag outside the range and release under native capture. With a screen reader, focus Tempo at 40 and increment to 41. Verify the two actual numbers are spoken and the visual tip adds no second announcement. The markup assertion at `tests/tempo-tip.test.mjs:158` cannot establish spoken output.
7. **Low — `tests/tempo-tip.test.mjs:53`.** Use a controlled timer to assert hidden at 449 ms and visible at 450 ms. The current immediate check followed by a 650 ms wait would pass with a 1 ms tempo delay, and the source assertion only checks how the *note* tip uses the constant.

CHANGES REQUESTED

</details>

### My answers (fixed in the next head)

1. **High — finger release leaves the keyboard's number.** Agreed. A finger (either event API) now clears
   the hover, its timer, a mouse drag and the keyboard state (`fingerOnTempo`); the next navigation key
   shows the number again.
2. **Medium — drag ownership.** Agreed. A drag is the primary-button press's `pointerId`; only that
   pointer's `pointerup`/`pointercancel`/`lostpointercapture` ends it, and a window `blur` or a hidden page
   drops everything. The `visibilitychange` half is not reachable in the harness (its `document` is a stub).
3. **Medium — touch needs two APIs.** Agreed. A touch `pointerdown` starts the touch case, ended by that
   finger's release or cancel; Touch Events still work, and with both the tip waits for both to lift.
4. **Medium — song load moves the row.** Agreed on the bug, **not on the fix**: a positioned wrapper would
   put the tip inside the slider's `<label>`, where it would join the slider's accessible name. Instead
   every draw measures once more on the next animation frame, after the same task's reflow. A reflow in a
   later task with no tempo change (the row moving under a focused slider) still waits for the next event;
   I judged that too rare to build for.
5. **Medium — paints over a card.** Agreed. `#tempoTip` is z-index 50: above the band (30) and side tools
   (40), under confetti, toasts, overlays and cards.
6. **Medium — focus bypasses the gate.** Agreed on gating: `focus` is now in `LOAD_GATE_EVENTS` (which also
   fixed CI: `load-gate-continuation-review.test.mjs` treats a `focus` listener as input; its computed-name
   fault example moves to `focusin`, still ungated). **Declined:** re-showing the tip for a slider that was
   keyboard-focused during loading once the gate opens — the next arrow key shows it.

Missing tests: 1, 2, 3 and 7 added as asked (7 with a recording `setTimeout`: exactly one 450ms timer, and
nothing until it fires). 4: the deferred re-measure is tested in the harness, the layering by the CSS
z-indexes; the real reflow and a power card over a focused slider need a browser. 5: a test that every
event the tip hears on the slider is gated (blur excepted: it only hides); the failed-script case is the
load gate's own tests. 6: the iOS Safari, Firefox and screen-reader checks are not available here — the
screen reader is an optional playtest step, iOS and Firefox stay under *Not verified*. Mutation-checked:
dropping the keyboard reset from `fingerOnTempo`, or ending a drag on any pointer's release, fails its test.
