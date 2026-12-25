# TUN-156 — Don't show a waiting message after the player has moved on from what it was about

Branch `orchestrator/stale-waiting-message/root` · Size S (label and section agree)

## Plan (Claude)

- **Approach:** the callers pass `toast`'s existing `stillTrue` check (TUN-138), built from state the game
  already keeps. No change to the hold, and none to an ordinary toast with no raised one showing.
  - **Lesson cues:** `ev`, the step's record of what the player has done, is a new object each time a step is
    drawn (`resetTransient`), and only then. `onThisStep()` in `js/goal-helpers.js` remembers it and answers whether
    it is still the current one. So a cue is dropped after Next, another level, the Studio or a quest, after a visit
    elsewhere and back, and after a sign-in's pull redraws the same step: that empties the garden the cue spoke of.
    A comparison of level and step numbers would miss the last two.
  - **Which cues:** the step-complete line, "Level complete!", "You did it", and the arc reveals' opening and
    closing lines. A reveal takes its check when it starts, not when its closing line is fired: arc III's comes from a
    timer that can fire after the player has moved on.
  - **Shared song:** the `#song=` callback already asks "still in that Studio visit?" (`songLoadToken`, the Studio
    scope) when the answer arrives. The same question, named `here`, goes with both of its lines.
  - **"🔓 Unlocked: …"** (added while building; the tests showed it): it names the controls of the level just entered.
    Held from a Studio visit, it said Fuse and Drums were unlocked over a lesson that has neither. Its check is the
    level visit (`songLoadToken`, new at each `renderLevel`), so moving on a step within the level keeps it.
  - **Left alone:** lines about the player's garden or bag, true wherever they are (a new or grown friend, "New pair",
    "Saved", "Link copied").
- **TUN-138's round-6 Lows:** `""` from a check is documented as dropping the line, like any other falsy answer: an
  empty toast on screen would tell the player nothing. The regression test for a success before the click. D11 and
  round 6 in TUN-138's record.
- **Files:** `js/goal-helpers.js`, `js/level-engine.js`, `js/packages.js`, `js/boot.js`, `js/helpers.js` (a comment);
  `tests/raised-toast.test.mjs`; `README.md`'s file map; `reviews/TUN-138-raised-toast-hold.md`.
- **Tests:** the real callers with the real `toast` on a fake clock: raised at 0 ms, the cue or song at 200 ms,
  navigation at 1,000 ms, nothing at 2,600 ms; and with no navigation, the line at 2,600 ms on the ordinary layer.

No owner decision came up, so no stop at the design checkpoint.

## Build and checks (Claude)

- Mutation audit, in throwaway copies, against this ticket's tests: 17 mutants — each check removed, "Unlocked" checked
  per step, the step told apart by position or by stage object instead of by drawing, `onThisStep` always false, the
  arc III check taken when its timer fires, the song's check without its token, `""` shown, and GPT's round-6 mutant
  (the success count always zero). All caught; the song's token survived the first run, as the Studio's own "Unlocked"
  line hid it, so that test now mutes that line.
- Browser: a throwaway copy of the branch with a probe script that raises the real "Still signing in" toast, then drives
  the real level code on the page. *Finish the Path*'s cue and *Call the Band*'s "Listen": staying, the line shows
  after the raised one, on the ordinary layer; after Next / Next level, nothing shows. The Studio's shared-song line was
  not driven in the browser (it needs a cloud answer); the tests boot the real link handler for it.
- No shipped level reaches "Level complete!" (every level with goals has a power card, shown instead) or "You did it" (no
  package's last level has goals). The first one's test takes the card away; the second's makes the level the last.

## PR review

Rounds: at most four (D24, the owner, 2026-12-24); each run or skip is recorded here with its reason.

### Round 1 (`gpt-6.3-astra`, `ask.sh`, on `f5c50d8`) — changes requested

Run: the loop's own PR review.

<details><summary>GPT's review, verbatim</summary>

Changes requested on f5c50d8beee7bc36a018130c6142404df4e67df7

### Findings

1. **Medium — `js/level-engine.js:227`, `js/packages.js:9`**. A reveal can acquire the identity of the wrong draw. I reproduced this with a raised toast at 0 ms, completing *Call the Band* and closing its power card at 200 ms, then `applyProgress()` redrawing that same level at 400 ms. The stage object still matches, so the reveal starts at 550 ms and captures the new `ev`. At 2,600 ms, “Listen — the garden answers your tune in harmony…” appears over a field containing zero notes. Capture the originating draw before the 350 ms delay and carry that identity into the held reveal checks. Preserve ordinary-toast behavior.

2. **Low — `js/packages.js:30`, `tests/raised-toast.test.mjs:739–741`**. An already-stale Tower timer can erase a valid waiting cue. I started the reveal at 200 ms, entered *Finish the Path* at 1,000 ms and completed its first step at 1,400 ms. At 1,790 ms, “You built that!” replaced the waiting “Nice — next one!” and subsequently failed its check. Nothing appeared at 2,600 ms. Prevent an already-obsolete delayed reveal from submitting a replacement while a raised toast is showing. Keep the existing hold policy. The current Tower test actually expects the Studio’s valid unlock line to be lost.

3. **Low — `tests/raised-toast.test.mjs:659`**. The leave-and-return test passes even with `onThisStep` replaced by an always-true check. Entering the Studio replaces the original cue with its unlock message, which then expires on returning. I verified this mutation in memory. Use an intermediate level without an unlock toast, or suppress the Studio unlock as the shared-song tests do.

4. **Low — `reviews/TUN-156-stale-waiting-message.md:45–46`, `tests/raised-toast.test.mjs:693`**. The records say both completion tests remove the power card. The “You did it” case deliberately retains it and truncates the level list at line 699. Correct both descriptions.

### Missing tests

1. **Medium** — Close the power card, redraw the same stage during the 350 ms delay, and verify that the old reveal cue never appears at expiry.
2. **Low** — Complete a new step before the previous Tower’s closing timer fires. Verify the new step’s cue survives on the ordinary layer.
3. **Low** — Leave and return to the same lesson step without an intervening ordinary toast. Verify the original cue is dropped.

All 61 focused tests passed. I verified the failure sequences with additional in-memory probes. The full suite was not run, and the working tree remains unchanged.

</details>

My answers — all four agreed, all three missing tests added:

1. **Medium, a reveal takes the identity of the wrong drawing — fixed.** `closePow` takes `onThisStep()` when the card
   closes and hands it to the reveal, 350 ms later, for its lines' checks. The reveal still plays on a redrawn level,
   as before; only its waiting line goes.
2. **Low, a stale Tower timer takes a valid cue's place — fixed**, for every reveal line (`revealToast` in
   `js/packages.js`): with a raised toast showing, a line whose step is gone isn't handed to `toast`. The hold itself is
   unchanged, and with nothing raised the line shows at once, as before (now tested).
3. **Low, the leave-and-return test passes with an always-true check — fixed:** it goes by a level with no entry line.
4. **Low, the records misdescribe the "You did it" test — corrected**, here and in the test's comment.

These tests now run the game's own `toast`, not a copy beside it: finding 2's fix reads its state. Audit repeated with
mutants for the new code (the card's drawing not passed on, a stale line taking the slot, a reveal checked only on
arrival, a stale line silent with nothing raised, `onThisStep` always true): 21 of 21 caught.

**Round 2: run** — round 1's Medium changed the reveal path.
