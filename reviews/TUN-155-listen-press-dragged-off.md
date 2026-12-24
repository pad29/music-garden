# TUN-155 — Keep a level's opening melody when a press on 🔊 Listen is dragged off and brings no click

Branch `orchestrator/listen-drag-melody/root` · Size S · follows TUN-132 (`reviews/TUN-132-opening-melody-gaps.md`)

## Plan (Claude)

**Cause.** A primary `pointerdown` on 🔊 Listen *cancels* the pending opening. A press that brings no click (dragged
off) has then lost it (the ticket's case 1). And because it cancels only what is pending at that instant, a cloud move
to another stage during the press books that stage's opening under the pointer, and Listen's click books it again
(case 2, the ticket's first comment). The Space path does neither: it *defers* the booking (TUN-132).

**Approach.** The pointer defers too, through the same `bookOpening` / `openingReady`.

- `openingPointers`, a map from `pointerId` to that press. While it holds any, `bookOpening` keeps a due phrase aside.
  The entry's timer, the suspended half-second and interruptions keep their meaning.
- Listen's click (or ▶ Play's) spends the opening and ends every press: one copy, as today.
- The abandon signal is the window's `pointerup` / `pointercancel` (capture), matched by `pointerId`, so another finger
  ends nothing. The press ends **350 ms after** the release, not one task after it: on a touch screen the click is a
  separate event that may come later than the next task, and an opening booked between the two would be heard twice.
  A phrase kept aside plays then; one not yet due keeps its own time.
- A release can be lost (the window left with the button down): the window's `blur` ends the press the same way, and
  so do leaving 🏠 Home and the player's own navigation, at once. No later entry stays held.
- Case 3 (the ticket's second comment: ▶ Play pressed while Space holds Listen, and a cloud move during that press):
  that press still cancels what is pending on its own stage and still loses it if dragged off, as the owner decided
  (TUN-132 D12). It now also holds what a *new* stage brings while it is down, so Play's click is the only copy there.

**Files.** `js/level-engine.js` (the opening block), `js/playback.js` (the Listen and Play `pointerdown` handlers, the
window listeners), `tests/opening-melody.test.mjs`; `DESIGN.md` and `README.md` (both describe the rule). The event
types are all declared in the load gate already.

**Tests**, each under both resume behaviours: dragged off before and after the deadline; a completed press inside and
across it, with a late touch click; a right-click; GPT's two cloud-move cases from the ticket; another pointer's release;
a second press before the first one's 350 ms are up; a cancelled press; a lost release (window blur, Home,
navigation); a dragged-off press over a suspended wait and behind Home.

**Out of scope, unchanged:** the keyboard path, TUN-133, TUN-157, and a ▶ Play press with no Space down.

## Build and tests (Claude)

Built as planned, with one change the mutation check forced: a click does **not** end the presses (the plan said it
would). Every press ends 350 ms after its own release anyway, and a second pointer still down on Listen must go on
holding (a test covers it).

- **Against `main`'s code**, the drag-off, cancelled-press and lost-release tests and both cloud-move tests fail, under
  both resume behaviours. The completed-press and right-click tests pass there too: they pin what already worked, so
  "fails on today's code" cannot hold for them.
- **Mutation check:** 20 mutations, one or more per new line, each on its own copy of the tree. All fail a test.
- **A real browser** (headless Chrome, native mouse and touch input through DevTools, throwaway profile, the page's
  `playPhrase` counted), on `http://` and `file://`: no press; mouse dragged off on 6/9 and on Garden Basics 5/13; a click
  inside the 350 ms; a press held 200 → 700 ms; a right press; a tap; a touch the browser took for a scroll. One
  melody each time. `main` gives none for the two mouse drag-offs and the touch scroll. A tap's click came 9 to 18 ms
  after its `pointerup`, which is why the press does not end on the next task.
- **Two TUN-132 test edits:** the fake buttons' events now carry a `pointerId`, and one test's title no longer says the
  pointer press "cancels". No assertion changed.

**Noticed, not fixed here:** a ▶ Play press with no Space down that spans the 350 ms deadline books a Question & Answer
call twice, on `main` too. Filed as TUN-169.

## Choices I made that the owner might overrule

- After a dragged-off press the melody waits 350 ms from the release, so it can start later than its usual moment.
  The alternative, playing it at once on release, risks two copies when a touch's click arrives late.
- The third case (▶ Play over a Space press, across a cloud move) is fixed with the same deferral. D12's rule for the
  same stage is unchanged and now has a test with a real release.

## Owner's decisions

- **D24, 2026-12-24 (relayed by the coordinator):** further GPT PR review rounds after fixes may be run or skipped
  without asking, up to four rounds for this ticket, the first included. Stop and report if round 4 is not clean, if a
  new High or Blocker appears in round 2 or later, or to change the approach.
