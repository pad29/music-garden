# TUN-143 — Keep a sounding vine's glow when the field redraws during playback

Branch `ao/vine-glow/root` · Size S · AO session `music-garden-69` · follow-up to TUN-137
(`reviews/TUN-137-hide-vine-grips-stamp.md`, GPT's round-1 PR review)

## Plan (Claude)

- **The bug.** `paintCol()` (`js/playback.js`) adds `.ringing` to the stem element it finds and sets a timer
  that removes it from *that element*. Any `renderVines()` while the note sounds — a plant (`setCell`), a dig,
  the 🧺 Scoop arming or leaving, an undo — builds fresh stems with no glow, and the timer later clears the
  detached old one.
- **Approach.** The glow lives by **note id**, not on the element: `ringVine(id, ms)` in `js/grid.js` (beside
  `renderVines`, which loads first) records the id in a `vineRings` map with a fresh token, lights the
  displayed stem, and sets ONE timer for the original duration that, when its token is still the live one,
  forgets the id and clears whichever stem is displayed *then* (looked up by id). `renderVines()` draws a
  stem whose id is in the map with `.ringing`. The end time travels with the id (the timer), so a carried
  glow cannot outlive its note; nothing re-renders anything, so nothing re-renders inside a pull (§16 2c).
- **A re-ring** of the same note while it still glows (a loop shorter than the vine) takes a new token, so
  the first ring's timer no longer turns the second ring dark early — the same §16 2c rule.
- **Duration is unchanged:** `min(notated, ringCeiling)` stays in `paintCol`, which hands it to `ringVine`.
- **Tests** (`tests/vine-glow-redraw.test.mjs`, on `tests/helpers/vine-grips-fixtures.mjs`): with `playing`
  true and `anchorSPT` positive, `paintCol` lights a 3-step vine; the ring timer's ms is
  `min(notated, ceiling)`; a plant, the Scoop armed and left, and a stamp armed and dropped each keep the
  *displayed* stem ringing; the other timers coming due leave it ringing; the ring timer clears it; a
  re-render after that draws it dark. A re-ring keeps it lit past the first ring's timer.

## Tests (Claude, before the PR review)

- `tests/vine-glow-redraw.test.mjs`, 3 tests, all with `playing` true and a positive `anchorSPT`: the ring timer
  is the one with ms `min(notated, ringCeiling)`; a plant (`setCell`), the Scoop armed and left, a stamp armed and
  dropped, then an undo (which stops playback; the sounding note rings out) each keep the *displayed* stem
  `.ringing`; every other timer — paintCol's and the redraws' — leaves it lit; the original ring timer clears the
  displayed stem; a redraw and a plant after that draw nothing lit. A re-ring is not ended by the first ring's
  timer. A vine dug up mid-ring: its timer is harmless and nothing is lit.
- **Mutation audit (Claude):** each caught by the new file — glow not copied on redraw (the old behaviour), the
  id never forgotten (a copied glow that never expires), the timer clearing only the original element, no re-ring
  token, a ring that never ends.
- Ran locally: the 27 test files that touch playback or vines (391 pass); the full suite runs in CI.
- Browser: preview served this branch's `js/grid.js` byte for byte; the Studio loads with no page errors. The glow
  itself can't be read from AO's browser (no page JS) — it is the owner's playtest.
