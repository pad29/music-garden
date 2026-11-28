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
  the first ring's timer no longer turns the second ring dark early — the same §16 2c rule. *(Round 1
  replaced the token with a list of live rings — below.)*
- **Duration is unchanged:** `min(notated, ringCeiling)` stays in `paintCol`, which hands it to `ringVine`.
- **Tests** (`tests/vine-glow-redraw.test.mjs`, on `tests/helpers/vine-grips-fixtures.mjs`): with `playing`
  true and `anchorSPT` positive, `paintCol` lights a 3-step vine; the ring timer's ms is
  `min(notated, ceiling)`; a plant, the Scoop armed and left, and a stamp armed and dropped each keep the
  *displayed* stem ringing; the other timers coming due leave it ringing; the ring timer clears it; a
  re-render after that draws it dark. A re-ring keeps it lit past the first ring's timer.

## Tests (Claude, before the PR review)

- (Round 0.) `tests/vine-glow-redraw.test.mjs`, 3 tests, all with `playing` true and a positive `anchorSPT`: the ring timer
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

## PR review — round 1 (`gpt-6.2-astra`, head `379079d`)

**Verdict: CHANGES REQUESTED.** GPT: "The plant, Scoop, and stamp test meets the standing redraw requirements. It
sets `playing` to true, checks a positive ring duration, proves the plant detached the original stem, and inspects
the displayed stem before and after firing the original timeout. A further redraw checks that the glow stays off."

<details><summary>GPT's findings and missing tests, verbatim</summary>

1. **Medium — A shorter second ring cuts off a longer first ring's glow.** Stop after an eight-step vine starts, trim it to two steps, and replay it before the first sound ends. Both attacks can still be sounding. The second token replaces the first, so the two-step timeout removes `.ringing` while the eight-step attack is still ringing. The re-ring test uses equal durations and fires the first timeout first, so it covers only one expiry order. Keeping a count of active rings per note would handle either order. [js/grid.js:298] · [tests/vine-glow-redraw.test.mjs:88]

2. **Medium — Undo can restore a glowing stem for an attack that Stop silenced before it began.** `paintDue` can paint 20 ms early, and a swung column is painted at its straight time even though its audio starts later. Undo in that interval calls `Transport.end()`, which mutes the future attack, then rebuilds the field. The new map lights the restored stem for the full duration of a note the player never hears. Carrying the glow through Undo is correct for an attack that has started. A painted attack whose booking was canceled must lose its ring. [js/playback.js:216] · [js/playback.js:233] · [js/playback.js:286] · [js/grid.js:308]

3. **Low — A grip pull can create a visible stem that misses its active ring.** While a held note sounds, trim it to one step so the redraw removes its stem. Before the original timeout, pull its grip back out to two steps. `pointerdown` creates a plain `.stem`, and `pointermove` makes it visible without consulting `vineRings`. It stays dark under the pointer, then lights on release when `renderVines()` runs. Apply the active ring when creating the temporary stem. This requires no redraw during the pull. [js/editing.js:20] · [js/editing.js:35] · [js/grid.js:308]

Missing tests:

1. Re-ring one note with a shorter second duration. Redraw, fire the second timeout first, and verify the displayed stem stays lit through another redraw. Fire the first timeout and verify it goes dark.
2. Paint a booked, swung vine before its audio onset, then undo an unrelated plant while the audio clock is still before that onset. Verify the booking is muted and the restored vine is dark. Keep the existing already-sounding Undo case.
3. Trim a ringing vine to one step, then pull it back to two before expiry. Verify the displayed stem is lit while the pointer still holds the grip, and that the original timeout clears it without detaching the grip.
4. Strengthen the dig-up test by planting **and growing** a replacement at the same cell *before* the old timeout. Verify the replacement starts dark, sound it, then fire the old timeout and verify the replacement stays lit until its own timeout. The current test replants a one-step seed after expiry, so there is no replacement stem to inspect.

GPT also: "I found no ID collision on song load or level change. New notes receive monotonically allocated IDs, and undo restores the original IDs. `trayPaint` reaches `renderVines`, and `choiceUp()` gates grips only. I found no `AGENTS.md` hard-invariant conflict. This was a static review."

</details>

**My answers**

1. **Agreed — fixed.** A note keeps a *list* of live rings (`vineRings`: id → `[{at}]`); `endRing()` removes one and
   darkens the stem only when the list is empty, in either order. A list rather than a count, so a ring can also be
   removed by identity (answer 2).
2. **Agreed — fixed, slightly wider than asked.** Each ring records its attack's swung audio time: `pump()` puts
   `sounds: tick2time(bookTick+swingTicks(bookCol))` — `bookColumn()`'s own formula — on the paint-queue entry,
   `paintDue()` hands it to `paintCol()`, and `Transport.end()` calls `endUnsoundedRings(ct)` beside the gains it
   zeroes (`e.when>ct`). Being in `Transport.end()`, it covers a plain ■ Stop in the same gap too (pre-existing,
   not only the undo GPT named), and `begin()`, which calls `end()`. A ring with no attack time (a direct
   `paintCol` call) counts as already sounding.
3. **Agreed — fixed.** The grip pull's pre-made stem is created with `.ringing` when its note has a live ring; the
   ring's timer clears it in place (it finds the stem by id). No redraw in the pull.

Missing tests — **all four added** to `tests/vine-glow-redraw.test.mjs`, plus one: (1) the shorter re-ring, both
expiry orders; (2) a vine painted 80 ms before its attack, silenced by an undo of an unrelated plant *and* by
■ Stop — the booking muted (a recording gain), the vine dark, a redraw keeps it dark — against the already-sounding
■ Stop case, which rings out; and **through the real `pump()`**: a level-swung vine on column 2 booked and painted at
its straight time, ■ Stop before the swung attack → dark; (3) trim to a seed, pull back out, lit under the held grip,
the original timer clears it without detaching the grip or replacing the stem; (4) dig up, plant and grow a
replacement before the old timeout — dark, then its own ring, untouched by the old timer.

**Mutation audit, round 1 (Claude):** 11 mutations, each caught — the glow not copied on redraw; the id never
forgotten; last ring wins (the old token); the first ring to end darkens; Stop keeping unsounded rings; the cancel
threshold off; the pull's stem dark; a ring that never ends; `paintDue` dropping the attack time; the attack time
unswung; Stop ending every ring (sounding ones included). The two pass-through mutations survived until the
`pump()` test was added.
