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
- After round 2: 27 tests in `tempo-tip.test.mjs`; the browser check is in round 2's section (headless
  Chrome, as AO's browser would not start).
- **Not verified** (GPT's round-2 missing test 6): iOS Safari (drag to 40, lift, wait past 450ms), Firefox's
  native capture (hover, drag off the slider, release with no further movement), and a screen reader
  speaking each number once (focus at 40, step to 41). No such device or reader here; the screen reader is
  an optional step on the owner's checklist.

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

## PR review, round 2 (`gpt-6.2-astra`, through `ask.sh`, on `6341c2d`)

<details><summary>GPT's review, verbatim — CHANGES REQUESTED</summary>

Round‑1 findings **1, 3 and 5 are fixed** for the reported cases. **2, 4 and 6 are partially fixed.** I reviewed the delta and the full PR at `6341c2d` as source. I did not edit files or execute the PR.

| Round‑1 finding | Result at `6341c2d` |
|---|---|
| 1. Finger release after keyboard use or pending hover | **Fixed for both sequences.** `fingerOnTempo()` clears the previous key state, hover state and timer. The next arrow shows the number again. |
| 2. Drag ownership and cleanup | **Partial.** A secondary button cannot start a drag. An unrelated release leaves the owner alone, and window blur or document hide clears state. A second qualifying press can still overwrite the owner. Native off-slider release remains unverified. |
| 3. Pointer Events without Touch Events | **Fixed for a single finger.** Touch `pointerdown`, native `input`, and matching `pointerup` or `pointercancel` now suffice. The handlers preserve native range manipulation. |
| 4. Position after song load | **Partial.** The queued frame catches `syncMeterUI()` after a tempo assignment. An accepted song can also change meter while preserving tempo, which skips that assignment entirely. |
| 5. Painting over a reward card | **Fixed in CSS.** `#tempoTip` is at 50, below `.overlay` at 70. The real-browser paint check is still outstanding. |
| 6. Focus during loading | **Partial.** Window capture now suppresses the focus handler while the gate is closed and preserves native focus. Opening the gate does not reconcile a slider that already has keyboard focus. |

### Findings and decisions on the declines

1. **Medium — `js/playback.js:426`, `js/playback.js:434` — A second contact can end the first drag’s tip.** Put finger A on Tempo, put finger B on the same slider, then lift B. B overwrites `touchP`, and its `touchend` clears `touchT`. The next `input` from A finds no reason to show the number. A mouse drag followed by a pen press has the same overwrite at line 427. Preserve the initiating pointer ID until its matching end. On the Touch Events path, track the initiating touch identifier and inspect `changedTouches` on release or cancellation.

2. **Medium — `js/playback.js:436` — Focus caused by a touch can restore the keyboard flag.** Starting a finger gesture clears `key`, but a focus event from that gesture can set it again when `:focus-visible` matches. This can happen with an always-show-focus preference. A compatibility focus arriving after lift can also reopen the tip. Track the input that caused focus through the touch interaction, including delayed focus, and let genuine keyboard navigation show the number again. Keep the native focus indicator. [Selectors Level 4](https://www.w3.org/TR/selectors-4/#the-focus-visible-pseudo) · [Touch Events and compatibility mouse events](https://www.w3.org/TR/touch-events/#mouse-events)

3. **Medium — `js/playback.js:413` — A metered song can still move Tempo away from its number.** Let the focus frame finish in an unmetered Studio, then load a metered v3 song with `time.tempo` omitted. `js/save-share.js:87` preserves the slider value, while line 96 still reveals Pick-up. No tempo draw schedules another measurement. **I contest the wrapper decline.** A positioned container can hold an explicit `<label for="tempo">`, the range and an `aria-hidden` tip as siblings. That keeps the accessible name “Tempo” and lets layout carry the number with the thumb. [Accessible Name Computation](https://www.w3.org/TR/accname-1.2/#computation-steps)

4. **Medium — `js/load-gate.js:35` — Reading an already-focused tempo requires another action after boot.** A player can Tab to Tempo while scripts load and leave focus there. Successful boot restores the saved tempo, removes the gate and emits no new focus event. **I contest the focus-reconciliation decline.** An arrow changes the setting the player came to read. When the gate opens successfully, check whether Tempo is the active, keyboard-focused control and draw its current value without moving focus or changing tempo.

### Tests still missing

1. **Medium — `tests/tempo-tip.test.mjs:119`.** Press with A, press with B on Tempo, release or cancel B, then deliver native `input` from A. Assert the number follows A until A ends. Cover two fingers through Pointer Events alone, Touch Events alone and both together, plus mouse A and pen B.
2. **Medium — `tests/tempo-tip.test.mjs:119`.** Start a drag with hover pending, hide the document, and omit `pointerup`. After the hover deadline, restore visibility and assert the tip stays hidden. Also check capture loss off-slider with hover pending through the deadline.
3. **Medium — `tests/tempo-tip.test.mjs:200`.** Start with Tempo unfocused and `:focus-visible` matching. Deliver touch-caused focus during the gesture and, separately, just after release. Assert the number stays hidden after lift and returns on keyboard navigation.
4. **Medium — `tests/tempo-tip.test.mjs:145`.** In a real browser, focus Tempo in an unmetered Studio, let the first frame finish, then load a metered song at a width where Pick-up moves the range. Run once with a tempo and once without. Check the number against the final thumb without scrolling or resizing. With focus retained, open a power card and verify it paints above the number.
5. **Medium — `tests/tempo-tip.test.mjs:274`.** Focus Tempo after its handler is installed while the gate is still closed. Assert native focus succeeds and the tip stays hidden. With a saved tempo of 96, successful boot should display `96` without a keypress. A later script failure should leave it hidden. The current test only checks event-name membership.
6. **Medium — `reviews/TUN-148-tempo-number-tooltip.md:62`.** Record the native checks still outstanding. On iOS Safari, drag to 40, lift and wait past 450 ms. In Firefox, hover long enough to show the tip, drag outside and release under native capture with no further mouse movement. With a screen reader, focus at 40 and increment to 41, confirming each actual number is spoken once. The recording-timer test resolves round‑1’s separate hover-delay request. [Pointer Events capture-release ordering](https://www.w3.org/TR/pointerevents/#implicit-release-of-pointer-capture)

CHANGES REQUESTED

</details>

### Decision and my answers (fixed in the next head)

No High; four Mediums; GPT contested both of my round-1 declines. Under the coordinator's stop rule nothing
was fixed until a decision. I then agreed with GPT on all four, so no disagreement was left for the owner,
and the coordinator chose my option A (2026-11-29, about 4:20 PM): fix all four, then round 3.

1. **Medium — a second contact ends the first drag's tip.** Agreed, fixed: each of `drag`, `touchP`
   (pointerId) and `touchT` (the touch identifier, matched in `changedTouches` on end) belongs to the
   contact that began it until that contact ends; a second finger, a pen or a second finger's cancel
   changes nothing.
2. **Medium — a touch-caused focus restores the keyboard flag.** Agreed, fixed: any press on the slider
   sets `pointerFocus`; a focus counts as the keyboard's only with `:focus-visible` and no press since the
   last key press anywhere (a window `keydown` capture listener clears it). An arrow still shows the number.
3. **Medium — a metered song moves Tempo away from its number; GPT contests my wrapper decline.** GPT was
   right: an explicit `<label for="tempo">Tempo</label>` and a positioned `#tempoBox` holding the range
   and the `aria-hidden` tip as siblings keep the accessible name "Tempo". Built that way: the tip is
   `position:absolute` in the box, its `left` a `calc()` of the value alone, so layout carries it wherever
   the row moves. The measuring code it replaces — `getBoundingClientRect`, the next-frame re-measure and the
   scroll and resize listeners — is gone. `label.ctl`'s rule now also covers `#tempoCtl`, so the control
   keeps the row's layout.
4. **Medium — an already-focused slider needs a key after boot; GPT contests my decline.** Agreed, fixed:
   `tempoTipAfterGate()` runs on `DOMContentLoaded`, after the gate's own listener has opened it, and shows
   the number if the gate is open and Tempo has the keyboard's focus. A shut gate (a script failed) shows
   nothing.

Missing tests: 1, 2, 3 and 5 added in harness form (two contacts in Pointer Events, Touch Events, both,
mouse-then-pen and a cancelled second finger; a hidden page and a lost capture off the slider, each through
the hover deadline; a touch-caused focus during and after the gesture, then a key; the gate opening on a
focused slider at the saved 96, and a shut gate). 4: the browser check below, plus a harness test that a
metered song with no tempo keeps the number and that no measuring code is left. 6: still *Not verified*
(below). Mutation-checked: letting a second finger overwrite `touchP` or `touchT`, dropping the
`pointerFocus` check, or dropping the gate check, each fails its test.

### Browser check (on the round-3 head's files, before commit)

AO's browser failed again (`AGENT_BROWSER_START_FAILED`, one attempt). Instead, headless Chrome 
through the DevTools protocol, with a throwaway profile, on this worktree's preview server, and on
production (`tunegarden.game`, without the fix) for comparison; the Studio's first-visit cards dismissed
by their own buttons.

- **Accessible name:** the slider is role `slider`, name **"Tempo"**, value 108, on both builds.
- **Layout unchanged:** at 360px the Tempo control is 181px wide, the settings row 324×158px, and the
  action row 262px in two lines — identical on both builds. At 1280px the settings row is one 36px line.
- **1280px:** no tip at 150ms of hover, "108" at 650ms; drag to the ends reads 40 and 180; released off the
  slider, hidden; after picking 💗 Ballad, hover reads 78; Tab-focus shows 78, → shows 79, blur hides it.
  The tip's centre is within 2px of the thumb's every time.
- **360px with touch emulation:** finger down shows the number, dragging to the left end reads 40, and
  after the lift and the hover pause nothing is left. Every other step as at 1280px.
- Production shows no number at any step (no `#tempoTip`).

## PR review, round 3 (`gpt-6.2-astra`, through `ask.sh`, on `648384d`)

<details><summary>GPT's review, verbatim — CHANGES REQUESTED</summary>

Round‑2 findings **1 and 2 are partially fixed. Findings 3 and 4 are fixed for their reported cases.** I reviewed `6341c2d..648384d` and the full PR against `f1a3c99` as source. I made no edits and did not execute the PR. Browser observations below come from the author’s review record.

| Round‑2 finding | Result at `648384d` |
|---|---|
| 1. A second contact can end the first drag | **Partial.** Two fingers now retain the initiating ID through either event API or both. Mouse A followed by pen B also passes the ownership check. A finger followed by a pen can still acquire two owners. |
| 2. Touch-caused focus can restore the keyboard flag | **Partial.** Direct presses on the range now suppress focus during the gesture and after lift. Presses on its label and presses while the load gate is closed bypass that tracking. |
| 3. A metered song can move Tempo away from its number | **Fixed in source.** The range and tip share `#tempoBox`. Revealing Pick-up moves them together even when `time.tempo` is absent. The explicit label preserves the accessible name “Tempo.” |
| 4. An already keyboard-focused slider needs another action after boot | **Fixed in source.** The gate’s `DOMContentLoaded` listener runs first. On successful boot, the tip reads the restored value from the focused range. A failed load keeps the gate closed. The integration test remains missing. |

### Findings

1. **Medium — `js/playback.js:428`. A pen can take over an active finger drag.** Hold finger A on Tempo, press pen B on the range, then lift A first. B acquires `drag` because that branch checks only `drag === null`. Ending both of A’s touch events leaves B keeping the number visible. A pen `pointerenter` during A’s gesture can also arm a hover timer that survives A’s lift. While a finger owns Tempo, ignore non-touch drag starts and hover timers from another pointer. Preserve the existing rule that a finger takes over an earlier mouse hover.

2. **Medium — `js/playback.js:426`. A mouse drag can leave the keyboard’s number stuck on screen.** Tab to Tempo, press the thumb with the mouse, drag outside and release. The range already has focus, so the press need not cause a blur. It sets `pointerFocus` but leaves `key` true. Even after `pointerleave` and the matching `pointerup`, `tempoTipOn()` still returns true. Clear the keyboard display flag when a primary mouse or pen press takes over. The next navigation key can restore it.

3. **Medium — `js/playback.js:442`, `js/playback.js:453`. Two touch paths still produce a persistent keyboard tip.** With always-visible focus enabled, tap the **Tempo label** from another control. On platforms where label activation focuses the range, the press goes to the label and the focus goes to the range. The range’s press handler never sets `pointerFocus`. The same problem occurs on a direct tap completed during loading. The gate swallows the press, allows native focus, then the new boot callback sees `:focus-visible` and shows the number after lift. Record the input that caused focus for both the label and range, including while the gate is closed. Use that information when the gate opens, while preserving native focus and the successful Tab case. [HTML label activation](https://html.spec.whatwg.org/multipage/forms.html#the-label-element) · [Selectors Level 4 focus-indication preferences](https://www.w3.org/TR/selectors-4/#the-focus-visible-pseudo)

4. **Low — `index.html:71`, `index.html:72`. The wrapper changes the tip’s appearance.** The note-name tip is attached to `body`. The Tempo tip now paints through both `.settings` opacity `.95` and `#tempoCtl` opacity `.92`, giving its background and text about 87% combined opacity. Apply the dimming to the controls themselves so the anchored tip can paint with the same colors and opacity as the note-name tip.

### Tests still missing

| Severity | Location | Concrete case |
|---|---|---|
| Medium · test-only | `tests/tempo-tip.test.mjs:243` | Hold finger A, enter and press with pen B, then lift A first. Verify the tip hides and stays hidden past 450 ms. Separately, Tab to Tempo, mouse-drag outside and release without a blur. Verify it hides and returns on the next arrow. |
| Medium · test-only | `tests/tempo-tip.test.mjs:289` | With always-visible focus enabled, tap the word **Tempo** from another control. Verify label activation focuses the native range, the tip stays hidden after lift, and a keyboard increment shows the new value. |
| Medium · test-only | `tests/tempo-tip.test.mjs:306` | Delay a script after `playback.js` and start with saved tempo 96. Tab to Tempo while the gate is closed. Verify native focus and a hidden tip, then let boot finish and verify `96` appears without another key. Repeat with a script failure and with a touch tap before successful boot. Both should stay hidden. The current test opens the gate in setup, toggles a boolean and calls the helper directly. |
| Medium · test-only | `tests/tempo-tip.test.mjs:273` | Hide **and restore** the document mid-drag with no release. Verify the tip stays hidden past the deadline. For off-slider capture loss, deliver `lostpointercapture` with hover still pending. The current test sends `pointerleave` first, which already cancels the timer. |
| Medium · test-only | `reviews/TUN-148-tempo-number-tooltip.md:210` | In a real browser, keyboard-focus Tempo in an unmetered Studio and load a metered song at a width where Pick-up moves the range. Run once with tempo and once without it. Check the tip against the final thumb without scrolling or resizing, then open a power card with focus retained and verify the card paints above the number. The Chrome record covers ordinary slider positioning and card dismissal, but omits these cases. |
| Medium · test-only | `reviews/TUN-148-tempo-number-tooltip.md:64` | The three native checks are accurately recorded as pending. On **iOS Safari**, drag to 40, lift and wait past 450 ms. In **Firefox**, hover until visible, drag outside under native capture and release without further movement. With a **screen reader**, focus at 40 and increment to 41, verifying each actual number is spoken once. |

CHANGES REQUESTED

</details>

### Decision and my answers (fixed in the next head)

No High; three Mediums in source, one Low, six test-only Mediums. Under the coordinator's stop rule nothing
was fixed until the owner chose **option A** (2026-11-29, about 5:00 PM): fix F1, F2, F3's label part and F4,
add the harness forms of missing tests 1, 3 and 4, keep 5 and 6 as browser / *Not verified*, decline F3's
load-time part, then round 4 — the last, after which nothing more is fixed.

1. **Medium — a pen takes over an active finger drag.** Agreed, fixed: while a finger holds the slider
   (`fingerHoldsTempo()`), a mouse or pen press starts no drag and a mouse or pen `pointerenter` arms no
   hover. A finger still takes over an earlier hover.
2. **Medium — a mouse drag leaves the keyboard's number.** Agreed, fixed: a primary mouse or pen press
   clears the keyboard flag, as a finger does; the next navigation key brings it back.
3. **Medium — label taps and load-time taps count as keyboard focus.**
   - *The label:* agreed, fixed. The label has `id="tempoLabel"`; a `pointerdown` or `touchstart` on it sets
     `pointerFocus`, so the focus the label gives the slider is the press's.
   - *A tap during loading:* **declined** (the owner's option A). The gate swallows that press at the
     window before any handler hears it, so recording it would need the gate itself to remember swallowed
     presses — a change to the load gate for a case that needs an always-show-focus preference, a tap in
     the moment between `playback.js` running and the page finishing loading, and focus left on the slider.
     What the player then sees is the number shown, as for a Tab, until they leave the slider — no wrong
     number and nothing stuck past a blur.
4. **Low — the tip is dimmed to about 87%.** Agreed, fixed: `.settings` no longer has `opacity:.95` and
   `#tempoCtl` no `.92`; `.settings > label.ctl`, Tempo's label and its range take `opacity:.874` (.95 × .92)
   each, so every control looks as before and the tip paints at full strength. Measured in Chrome: the
   tip's effective opacity 1; Voice's and the word Tempo's 0.874, as on production.

Missing tests: 1 (a pen during a finger drag, through either API; a mouse drag on a keyboard-focused
slider released off it), 3 (a press or tap on the label, then the slider's focus, with focus rings always
shown) and 4 (the page hidden and shown again mid-drag; a capture lost with a hover pending, with and without
the boundary `pointerleave`) added. My reading of the last: with no `pointerleave` after the capture is
released the pointer is still over the slider, so its hover number showing is right. A test that the row's
dimming moved onto the controls. 5 and 6 stay browser / *Not verified*. Mutation-checked: each of the four
source fixes, removed, fails its test. `tempo-tip.test.mjs` now has 32 tests.

### Browser check (on the round-4 head's files, before commit)

Headless Chrome as before, 1280 and 360px, against production: the name is "Tempo" and the row layout is
identical; every checklist step behaves as before (touch included at 360px); clicking the word "Tempo"
focuses the slider and shows no number; the tip's effective opacity is 1.

## PR review, round 4 — the last (`gpt-6.2-astra`, through `ask.sh`, on `06c7b0a`)

<details><summary>GPT's review, verbatim — CHANGES REQUESTED</summary>

**F1, F2 and F4 are fixed for their reported cases. F3 is fixed for a label tap from another control. I accept the owner’s load-time exception.** One post-load label case remains, and the opacity fix introduced a layering regression. I found no Blocker or High issue.

I reviewed `648384d..06c7b0a` and the full change against `f1a3c99` as source. I made no edits and did not execute the PR. Browser measurements below are the author’s. The full diff preserves the native range as the tempo source and leaves the scheduling, save and share paths intact.

| Round-3 finding | Ruling at `06c7b0a` |
|---|---|
| F1 · Pen enters or presses during a finger drag | **Fixed.** Both non-touch entry points check `fingerHoldsTempo()`. Lifting the finger leaves neither a pen drag nor a pending hover in the reported sequence. `js/playback.js:423–430` |
| F2 · Mouse drag retains the keyboard number | **Fixed.** A primary mouse or pen press that acquires the drag clears `key`. Off-slider release can now hide the tip while the range retains focus. The next arrow restores it. `js/playback.js:429–430` |
| F3 · Label or load-time tap counts as keyboard focus | **Label tap from another control fixed.** The label records the press before activation focuses the range. **Load-time behavior remains.** The gate suppresses the press, and successful boot can show the current value until blur. `js/playback.js:433–434`, `js/playback.js:457–459` |
| F4 · Tip dimmed by its ancestors | **Fixed.** Dimming now applies to the label and range. The author measured effective tip opacity `1` in Chrome. `index.html:71–76` |

**Decline accepted, Low residual impact.** The load-time tap can happen any time after the range is rendered, including before `playback.js` runs. The consequence is still limited to showing the correct number on a focused control until blur. I would keep the gate as implemented. The as-built statement that a press *never* counts as keyboard focus should say “after the load gate opens.” `DESIGN.md:194`

### Remaining source findings

1. **Medium — Tapping the label can preserve an existing keyboard tip.** Tab to Tempo so its number is visible, then tap the word **Tempo** on a platform that keeps the associated range focused throughout label activation. `pressedTempoLabel` sets `pointerFocus`, but the already-true `key` flag survives. With no blur or fresh focus event, the number stays visible after lift. Clear `key` and redraw on a primary label press. Preserve native label activation and let the next arrow restore the tip. `js/playback.js:433–434`

2. **Low — The number can paint over the open side menu.** Removing opacity from `.settings` and `#tempoCtl` also removed their stacking contexts. The tip’s `z-index:50` now outranks the fixed menu at `40` and the narrow-screen transport band at `30` wherever they overlap. The power card at `70` still wins. Add `isolation:isolate` to `.settings` to retain full opacity and contain the tip’s paint order. `index.html:71`, `index.html:86`, `index.html:130`, `index.html:585`

3. **Low — One hovering device can cancel another’s tip.** Rest a mouse over Tempo until the number appears, then move a hovering pen onto and off the range while the mouse stays still. The pen’s `pointerleave` clears the single shared hover flag and timer. The stationary mouse gets no new enter event, so its number stays hidden. Track qualifying hover pointers by ID and clear their shared display only when the last one leaves. `js/playback.js:424–426`

4. **Low — A stylus reported through Touch Events can end a mouse drag’s tip.** Start a mouse drag, move outside the range while holding the button, then touch Tempo with a pen on a browser that emits both pen Pointer Events and stylus Touch Events. The pen `pointerdown` respects the existing owner, but its `touchstart` unconditionally runs `fingerOnTempo()`, clearing the mouse drag. Lifting the pen then hides the number while the mouse is still dragging. Keep a `touchType:"stylus"` contact from taking the finger path when the pen is already handled through Pointer Events. `js/playback.js:421`, `js/playback.js:440–442`. [Touch Events `touchType`](https://www.w3.org/community/reports/touchevents/CG-FINAL-touch-events-20240704/#dom-touch-touchtype)

### Tests still missing

| Severity | Location | Concrete case |
|---|---|---|
| Medium · test-only | `tests/tempo-tip.test.mjs:361` | With always-visible focus enabled, tap the label from another control, then repeat with Tempo already keyboard-focused and its tip visible. Verify native range focus, hidden after lift and after 450 ms, then an actual increment from `40` to `41` with `41` visible. The harness supplies `focus` itself and never increments the value. The Chrome record covers a label **click**. |
| Medium · test-only | `tests/tempo-tip.test.mjs:308` | Delay a script after `playback.js`. With saved tempo `96`, Tab to Tempo, verify native focus and a hidden tip, then release the script and verify `96` appears without another key. Repeat with a failed script and verify it stays hidden. For the accepted touch exception, verify blur clears any number shown after successful boot. The existing test opens the gate in setup, changes a boolean and calls the helper directly. |
| Medium · test-only | `reviews/TUN-148-tempo-number-tooltip.md:200` | Keyboard-focus Tempo in unmetered Studio at a width where Pick-up moves it. Load a metered song once with tempo and once without. Check the number over the **final** thumb without scrolling or resizing. Open a power card with focus retained and verify the card paints above the number. |
| Medium · test-only | `reviews/TUN-148-tempo-number-tooltip.md:64` | **iOS Safari:** drag to `40`, lift and wait past 450 ms. **Firefox:** hover until visible, drag outside under native capture, release and hold the pointer still. The tip should stay hidden. **Screen reader:** focus at `40`, increment to `41`, and verify each actual value is spoken once. |
| Low · test-only | `index.html:585`, `js/playback.js:426`, `js/playback.js:440` | Exercise the three Low source cases above. At a narrow width, overlap a focused tip with the open menu and check paint order. With mouse and pen hovering, remove the pen and check that the mouse retains the number. During an off-slider mouse drag, deliver a pen press plus stylus `touchstart`/`touchend` and verify subsequent mouse input still displays the value until mouse release. |

The hide-and-restore harness case is covered. I also accept the two capture-loss harness cases. Hover may continue when the pointer remains over the slider, and the new test delivers `lostpointercapture` **before** the off-slider `pointerleave`. The outstanding Firefox check establishes which boundary events the native range actually delivers without further movement. [Pointer Events capture-release ordering](https://www.w3.org/TR/pointerevents3/#implicit-release-of-pointer-capture)

CHANGES REQUESTED

</details>

### Outcome

No Blocker or High. GPT accepted the owner's decline (a tap during page load) as a Low leftover, and asked
for one wording change in `DESIGN.md`. It left one Medium (a tap on the word "Tempo" keeps the keyboard's
number) and three Lows (the number over the open ☰ menu on narrow screens; two hovering devices; a stylus
through Touch Events during a mouse drag). By the owner's instruction nothing was fixed after round 4, the
cap.

## Owner's decisions (continued)

5. *Round 2, both of my declines contested* — **A**: accept GPT's wrapper and the gate-open number, fix all
   four, round 3 (the coordinator, 2026-11-29, about 4:20 PM, once no disagreement was left).
6. *Round 3* — **A**: fix F1, F2, F3's label part and F4; decline F3's load-time part; round 4 as the last
   (the owner, 2026-11-29, about 5:00 PM).
7. *Round 4 (D6)* — **A**: playtest `06c7b0a` as it is and merge if it passes; the open items go to one
   Backlog ticket, **TUN-150** "Hide the tempo number when the word Tempo is tapped, and keep it under the
   open side menu" (the owner, 2026-11-29, 4:57 PM).
