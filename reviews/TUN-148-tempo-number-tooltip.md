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

- `tests/tempo-tip.test.mjs`, 17 tests: hover pause (and the shared constant), pen, leave-before-pause,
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
