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
