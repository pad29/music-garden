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

## PR review — round 2 (`gpt-6.2-astra`, head `60095ce`, delta `379079d..60095ce`)

**Verdict: CHANGES REQUESTED.** GPT: "All three round‑1 findings are fixed. Two booking-to-paint cases can still
make a redraw preserve the wrong glow."

<details><summary>GPT's findings and missing tests, verbatim</summary>

1. **Medium — Undo can restore a glowing vine whose attack was never booked.** Let `pump()` book an empty column. Before it paints, use the Scoop to move a held vine horizontally into that column. `paintCol()` reads the edited grid and gives the moved vine the empty column's attack timestamp. Undo the move just after that timestamp. Stop retains the ring as already sounding, and Undo redraws the vine lit at its original position. The horizontal move plays no preview, and the booked column contained no note. The queue needs the IDs of the held notes actually booked for that column. [js/playback.js:216] · [js/playback.js:251] · [js/tray.js:72]

2. **Medium — A tempo change after booking but before paint gives the copied glow the wrong expiry.** Book an eight-step music-box vine at 120 BPM, then lower the tempo to 60 before paint. The booked hold is two seconds. `retime()` updates `anchorSPT`, so `paintCol()` installs a four-second ring timer. An unrelated plant after the sound ends redraws the vine lit for the remainder. The timing mismatch predates this delta, but the PR now carries it across redraws. Capturing the existing `min(notated, ringCeiling)` duration beside the booked note ID preserves the intended timeout. A retime *after* paint is safe because both the timestamp and timer are already fixed. [js/playback.js:188] · [js/playback.js:256] · [js/playback.js:301]

Missing tests:

1. Book an empty column through `pump()`, move a held vine horizontally into it before `paintDue()`, and undo just after the booked time. Check that the moved stem stays dark at paint and the restored stem stays dark after Undo.
2. Book the eight-step vine at 120 BPM, retime to 60 before paint, and redraw after paint. Verify the displayed stem stays lit until the original 2,000 ms timer fires, clears then, and stays dark on another redraw.
3. Give one note ID two overlapping rings, one already sounding and one painted ahead of its attack. Stop in that gap and redraw. Fire the canceled ring's callback first and verify the displayed stem stays lit until the sounding ring's original callback clears it. The current tests exercise overlap and cancellation separately, so deleting the whole ID when any one ring is canceled would pass both. [tests/vine-glow-redraw.test.mjs:105] · [tests/vine-glow-redraw.test.mjs:140]

GPT also: "The existing tests meet the standing displayed-stem requirement and cover all four round‑1 cases. I found no mutation-while-iterating defect. Stop and `begin()` use the same strict `>` cutoff and clock reading for gains and rings. `pump()` is the sole production paint-queue writer, count-in creates no vine paints of its own, and stale paints skip ring creation. This was a static review."

</details>

**My answers**

1. **Agreed — fixed as GPT proposed.** `bookedRings(col)` (`js/playback.js`, beside `holdOf`) lists the vines a
   column's booking sounds — the same rows and hold as `bookColumn`'s `playRow(…, holdOf)` — each with its glow ms;
   `pump()` puts it on the paint-queue entry beside `sounds`, and `paintCol(col, stale, booked)` lights exactly those
   ids. A paint with no booking (a direct `paintCol` call, as TUN-137's tests make) reads the column as it is now,
   through the same helper.
2. **Agreed — fixed by the same change:** the ms is `min(holdOf×1000, ringCeiling×1000)` taken at booking, so a
   `retime()` before the paint does not re-time the glow.
   **One consequence, stated plainly:** paintCol no longer requires the stem to be displayed before it records a ring
   (the old `stemOf(n.id)` guard). A booked vine dug up between booking and paint now records its ring, so an undo
   while it still sounds restores it lit — which is what it is doing. GPT did not ask for this, so it goes to a
   round-3 re-review.

Missing tests — **all three added**: (1) `bookAhead()` books empty column 3 through the real `pump()`, the real
Scoop `trayMove(0,3)` moves the vine into it, `paintDue()` paints it — dark — and an undo just after the attack time
restores it dark; (2) booked at the current tempo, then the tempo slider halved and the real `Transport.retime()`
before `paintDue()`: the ring's timer is the booked hold (and none at the new tempo's), lit through a plant, dark
when it fires and on another redraw (a 3-step vine at 108 BPM rather than GPT's 8 steps at 120 — the same case);
(3) one note with a sounding ring and an unsounded one: ■ Stop, redraw, the cancelled ring's callback first → still
lit, the sounding ring's → dark.

**Mutation audit, round 2 (Claude):** the 11 earlier mutations re-run, plus three — the paint reading the grid
instead of the booking; rings losing their attack time; `paintDue` dropping the booking. All caught. A fourth —
timing the glow by the live `secPerTick()` inside `bookedRings` — survives because it is equivalent: at booking
`secPerTick()` equals the frozen `anchorSPT`; the paint-reads-the-grid mutation is the one that would expose it.

**Round 3 re-review: yes.** Round 2 found only Mediums, but dropping the `stemOf` guard changes behaviour beyond what
GPT asked, and the owner's delegation for 2026-11-28 sends such a fix back to GPT.

## PR review — round 3 (`gpt-6.2-astra`, head `830d43c`, delta `60095ce..830d43c`)

**Verdict: CHANGES REQUESTED.** GPT: "Both round-two findings are fixed for their reported cases. The Scoop test would
catch a paint that rereads the edited grid. The tempo test would catch a paint that recomputes the hold after
`retime()`. The standing redraw test still checks the displayed stem before and after the original timeout."

<details><summary>GPT's findings and missing tests, verbatim</summary>

### Findings

1. **Medium — A field shrink can still make Undo restore a sounding vine dark.** On a 32-column field, book a held vine at column 20, then remove the last 16 columns before paint. The audio booking survives. When the paint comes due, the `col>=COLS` guard returns before recording the ring. Undo the shrink while the note sounds and the original ID comes back dark. Dropping `stemOf` was correct for a dig, but recording the ring still depends on its old column being drawable. A related loss occurs if Undo runs after the audio attack but before a delayed paint callback. `Transport.end()` keeps the sounding gain and discards its unpainted queue entry. [js/playback.js:252](https://github.com/pad29/music-garden/blob/830d43c/js/playback.js#L252) · [js/playback.js:296](https://github.com/pad29/music-garden/blob/830d43c/js/playback.js#L296)

2. **Medium — The sampled duration can be calculated for a different pitch from the one played.** `playRow` sounds `MIDI[r]`. `bookedRings` passes the stored `n.pitch` to `ringCeiling`. A valid v3 pentatonic song can store pitch 48, which projects to the bottom row at 60. For guitar, playback uses the C4 sample at its native rate, while the ceiling calculation treats that sample as playing an octave down and gives it twice the duration. With a sufficiently long hold, a redraw leaves the stem glowing after the recording ends. The test helper repeats the same `n.pitch` assumption. [js/playback.js:180](https://github.com/pad29/music-garden/blob/830d43c/js/playback.js#L180) · [js/audio.js:189](https://github.com/pad29/music-garden/blob/830d43c/js/audio.js#L189) · [tests/vine-glow-redraw.test.mjs:34](https://github.com/pad29/music-garden/blob/830d43c/tests/vine-glow-redraw.test.mjs#L34)

3. **Medium — The timeout still expires relative to paint time.** The queue now knows both the attack time and the duration, but `ringVine` starts a full-duration timeout when paint runs. A paint 100 ms late therefore leaves the displayed stem lit 100 ms past the booked end. In the other direction, at 120 BPM a level-swung column painted at its straight time expires 250 ms early. This can be fixed while preserving the existing unswung column paint. The existing swung test stops before the attack, so it cannot detect early expiry during uninterrupted playback. [js/playback.js:263](https://github.com/pad29/music-garden/blob/830d43c/js/playback.js#L263) · [js/grid.js:303](https://github.com/pad29/music-garden/blob/830d43c/js/grid.js#L303)

4. **Medium — A tempo increase can disconnect the booked sound while the preserved glow continues.** Book an eight-step music-box vine at 40 BPM, raise the tempo to 180 before paint, and keep playback running. The new ring correctly retains six seconds. Gain cleanup uses the live tempo, however, so it disconnects that column on the first pump after roughly 4.33 seconds. A plant at five seconds redraws a lit stem over silence. The added retime test slows the tempo, which only lengthens the cleanup window. [js/playback.js:237](https://github.com/pad29/music-garden/blob/830d43c/js/playback.js#L237)

I found no row-selection mismatch for locked rows, `revealHarm`, Jam, or drums. `bookColumn` plays each occupied melody row, and the accompaniment calls add no vine IDs. The direct-call fallback still serves the stamp tests. I found no new re-render inside a pull.

The surviving `secPerTick()` mutation is **not equivalent on every production path**. A `#song=` response can arrive after the player starts playback in the Studio. `applySong()` assigns the incoming tempo without calling `Transport.retime()`, so subsequent bookings can have a live slider value different from `anchorSPT`. The current use of `holdOf` correctly follows the audio booking in that case. [js/boot.js:51](https://github.com/pad29/music-garden/blob/830d43c/js/boot.js#L51) · [js/save-share.js:87](https://github.com/pad29/music-garden/blob/830d43c/js/save-share.js#L87)

### Missing tests

1. Book a vine, dig it up **before** paint, paint while its stem is absent, then undo after the attack. Check that the restored stem lights and clears at the booked end. Repeat with column 20 removed by a 32-to-16 shrink. The existing dig test starts after the ring has already been recorded.
2. Book a vine, advance the audio clock just past its attack without running `paintDue`, then undo an unrelated plant. Check that the restored stem stays lit for the remaining hold and clears at the booked end.
3. Load a held pitch-48 pentatonic note with a ready, one-second C4 guitar buffer. Book it at a slow tempo, redraw, and verify expiry at one second. Derive the expectation from the buffer and the row playback rate.
4. Let a swung vine play through to expiry, and separately paint a straight vine 100 ms late. In both cases, advance the audio clock and verify the displayed stem clears at `sounds + booked duration`. Keep `actx.currentTime` consistent with the time passed to `paintDue`.
5. Book the six-second vine at 40 BPM, retime to 180 before paint, and run the pump through five seconds with playback active. Verify that the booked column’s gains remain connected while its stem glows.
6. Repeat the mixed-ring Stop test with the **sounding callback first**. The stem must go dark immediately, before the canceled callback runs. The current callback order lets an implementation that skips cancellation whenever an ID has two rings pass this test. [tests/vine-glow-redraw.test.mjs:245](https://github.com/pad29/music-garden/blob/830d43c/tests/vine-glow-redraw.test.mjs#L245)

Static review only. I did not execute the PR code or edit files.

</details>

**My answers**

1. **Agreed — fixed.** `paintCol()` records the booking's rings *before* its drawability guard (`col>=COLS`), so a
   column the field shrank under still rings; and `Transport.end()` records the rings of queued entries whose attack
   had already sounded (`!(p.sounds>ct)`) before it discards the queue.
2. **Agreed — fixed** (it predates this PR): `bookedRings()` asks `ringCeiling()` for `MIDI[r]`, the pitch `playRow`
   sounds, not the stored `n.pitch`.
3. **Agreed — fixed** (it also predates this PR): `ringVine(id, ms, at)` counts the ring from its attack —
   `ms + (at − nowSec())×1000`, at least 0 — so a swung column painted early runs to its swung attack + its hold,
   and a late paint has less left to run. A ring with no attack time (a direct call) runs its full `ms`.
4. **Agreed it is a bug; not fixed here — filed as TUN-146** ("Keep a held note sounding to its end when the tempo
   is raised mid-song"). The gain cleanup's window uses the live tempo, which cuts the *sound* of a note booked at a
   slower tempo; it is a scheduler bug that predates the PR, and the glow following the booked hold is right. Test 5
   belongs to that ticket.
- **The "equivalent" mutation:** GPT is right and I was wrong — `applySong()` sets the tempo without `retime()`, so
  the slider and `anchorSPT` can disagree while booking. A test now covers it, and that mutation is caught.

Missing tests — **added 1, 2, 3, 4 and 6** (5 goes with TUN-146): dug up, and cut off by a 32→16 shrink, before the
paint → an undo while it sounds restores it lit until the booked end; the attack sounded before the paint came due,
then an undo → lit for the rest of its ring; a sampled voice with a 0.3 s recording at the row's pitch and the note
stored an octave down → the glow is the row's recording; a 100 ms late paint and a level-swung column painted at its
straight time → the timer runs to attack + hold; the mixed rings with the sounding callback first → dark at once; and
the tempo set without `retime()` → the booked tick length times the glow. `boot()` in the fixture now takes extra
elements, for a Voice menu that remembers its choice.

**Mutation audit, round 3 (Claude):** 18 mutations, all caught — the 14 before (the "equivalent" one now included)
and the ceiling of the stored pitch, rings only for a drawable column, Stop dropping a sounded-but-unpainted ring, and
a timer counted from the paint.

**No round-4 re-review**, under the owner's delegation for 2026-11-28: round 3 found only Mediums, and each fix is the
one GPT asked for. The head is therefore not GPT-approved: three rounds, each finding new Mediums further from the
ticket's core. The owner decides whether to spend round 4 (the cap).

## PR review — round 4 of 4 (`gpt-6.2-astra`, head `1281791`, delta `830d43c..1281791`)

The coordinator ran round 4 under the owner's delegation. **Verdict: CHANGES REQUESTED.** It was not clean and it is
the cap, so #208 stopped at `1281791` for the owner. The owner chose a follow-up PR with one review (about 7:30 PM,
relayed by the coordinator).

<details><summary>Round 4, verbatim</summary>

**CHANGES REQUESTED on head `1281791`.** I found no change to audio booking or gain cancellation across Play, Stop, loops, Jam, swing, count-in, famous reveals, Listen, level or song changes, or tempo drags. Two glow errors remain when paints are delayed.

### Findings

1. **Medium — A coalesced paint can lose a vine that is still sounding.** At 180 BPM, columns are about 167 ms apart. A normal 250 ms hidden-tab wake can drain two due entries together. If the first starts an eight-step vine, `paintDue()` discards its entry and passes only the last to `paintCol()`. Returning to the tab or redrawing shows a dark stem while the note is still audible. With a larger backlog, `stale` suppresses even the last entry’s rings. This leaves a gap in the round-3 fix: Stop preserves the sounding ring if it runs before the queue drains, but cannot recover it afterward. Ring bookkeeping needs to inspect every drained entry while the playhead and transient effects can still coalesce. [js/playback.js:245](https://github.com/pad29/music-garden/blob/1281791/js/playback.js#L245) · [js/playback.js:254](https://github.com/pad29/music-garden/blob/1281791/js/playback.js#L254)

2. **Low — Stop can relight a vine after its sound has ended.** If a queued attack and its entire sampled duration have elapsed before Stop or Undo, `Transport.end()` passes it to `ringVine()`. That function records the ring and lights the stem before computing the remaining time. A zero-delay timeout clears it in a later task, so Undo can redraw the expired stem lit. Check the remaining duration before recording or lighting the ring. Several tests currently require a timer for an already-expired setup ring. [js/playback.js:297](https://github.com/pad29/music-garden/blob/1281791/js/playback.js#L297) · [js/grid.js:302](https://github.com/pad29/music-garden/blob/1281791/js/grid.js#L302) · [tests/vine-glow-redraw.test.mjs:371](https://github.com/pad29/music-garden/blob/1281791/tests/vine-glow-redraw.test.mjs#L371)

### Missing tests

1. Queue a long vine followed by an empty column. Advance the audio clock until both paints are due while the vine still sounds. Run `paintDue()`, redraw, and verify the displayed stem stays lit until its original booked end. Repeat with enough backlog to set `stale`.
2. Leave three booked vines unpainted at Stop: one expired, one still sounding, and one with a future attack. Redraw **before firing any timer** and verify only the sounding vine is lit. Fire its remaining-duration timer and verify it goes dark. This also covers the new Stop loop’s future-attack guard, which the existing painted-attack cancellation tests do not reach.

By static inspection, the new tests would catch the specific round-3 bugs they name, including the stored-pitch error and expiry measured from paint. The gain-cleanup issue is unchanged and remains with TUN-146. I did not execute PR code or edit files.

</details>

## Follow-up PR (on top of #208) — round 4's two findings

Branch `ao/vine-glow/delayed-paints`, from #208's head `1281791`.

1. **Medium — agreed, fixed.** `paintDue()` now rings every entry it drains (`ringBooked(p)`, in the loop), the
   `stale` backlog included; `paintCol()` lights booked vines no longer, and reads the column itself only for a direct
   call with no booking. `Transport.end()` uses the same `ringBooked()` for its sounded-but-unpainted entries.
2. **Low — agreed, fixed.** `ringVine()` returns before recording or lighting a ring that has an attack time and no
   time left (`left<=0`). A direct call has no attack time, so it keeps its full `ms` (TUN-137's tests paint with a
   zero tick length and expect a ring).

Missing tests — **both added**: through the real `pump()`, a tab waking 300 ms and 600 ms late (one paint for two
columns, then a `stale` backlog) → the vine in the coalesced column is lit through a redraw until its booked end; and
■ Stop with three vines booked but unpainted (over, sounding, not yet begun) → before any timer, only the sounding one
is lit, with the only timer, for what is left of it. The tests' `paint()` helper now queues its entry and drains it
with the game's own `paintDue()`; a ring with no time left is expected to set no timer.

**Mutation audit (Claude):** 21 mutations over both glow test files, all caught — round 3's set where it still
applies, plus: only the last drained entry rings (before the fix), and the same even when stale; an expired ring still
lights; Stop rings a future attack (round 4 noted no test reached that guard); a direct paint rings nothing.

### Follow-up review — its one round (`gpt-6.2-astra`, head `5431aee`, delta `1281791..5431aee`)

**Verdict: CHANGES REQUESTED** — two Lows. GPT confirmed round 4's findings are fixed and found no sound change.

<details><summary>Verbatim</summary>

**CHANGES REQUESTED on head `5431aee`.**

**Sound and ordinary visible play.** I found no audio change across Play, Stop, loops, Jam, swing, count-in, `playFamous`, Listen, level changes, song loads, or tempo drags. An on-time foreground paint still lights each booked vine once. A foreground stall can now show a still-sounding vine that coalescing previously left dark. The playhead, flashes, and blooms still use only the last drained column. TUN-146’s gain-cleanup behavior is unchanged. [js/playback.js:249](https://github.com/pad29/music-garden/blob/5431aee/js/playback.js#L249)

**Round 4.** The coalesced-paint finding is fixed, including stale backlogs. The Stop fix handles attacks already past their deadline, with one exact-deadline exception below. Both new tests would fail against `1281791`. The coalesced test would see the first vine dark after redraw. The Stop test would see the expired vine lit before any timer fired.

### Findings

1. **Low — Stop or Undo can still relight a vine at its exact booked end.** Take a five-step vine at 120 BPM with `sounds = 1.502` and `ms = 1250`. Its booked end is `2.752`. With the audio clock at exactly `2.752`, `ms + (sounds - nowSec()) * 1000` evaluates to `2.2737367544323206e-13`. The `left <= 0` guard misses it, so `ringVine` records the ring, lights the stem, and queues a timeout. An Undo redraw in the same task shows the expired vine lit. Computing the deadline first, `(at + ms / 1000 - nowSec()) * 1000`, gives zero for this case. [js/grid.js:303](https://github.com/pad29/music-garden/blob/5431aee/js/grid.js#L303)

2. **Low — The expired-paint helper can pass its “no timer” assertion when a zero-delay timer was queued.** It searches for a timer whose delay equals the *negative* `left`. With `left = -100`, a `0` ms timer lands in `others`, the assertion passes, and the helper returns a fabricated no-op ring callback. The dedicated Stop test correctly checks the total timer count. [tests/vine-glow-redraw.test.mjs:44](https://github.com/pad29/music-garden/blob/5431aee/tests/vine-glow-redraw.test.mjs#L44)

### Missing tests

1. Put the five-step booking above in the unpainted Stop queue and set the clock to `2.752`. Stop and redraw before firing any callback. Assert the displayed stem is dark and no ring timer was queued.
2. Drain an already-expired booking through `paintDue()` with `left` clearly negative. Before firing callbacks, check the displayed stem and explicitly reject a zero-delay timer. This exercises the helper’s faulty assertion.
3. In the 600 ms stale-backlog test, also put a distinct held vine in the **last** drained column. Verify both stems survive redraw and clear at their respective booked ends. The current fixture leaves the last column empty, so an implementation that restores earlier rings but still suppresses the final stale column’s ring would pass. [tests/vine-glow-redraw.test.mjs:481](https://github.com/pad29/music-garden/blob/5431aee/tests/vine-glow-redraw.test.mjs#L481)

Static review of both diffs. I checked the floating-point example independently. I did not execute PR code or edit files.

</details>

**Decision (the coordinator, 8:52 PM, under the owner's delegation):** apply both Lows exactly as GPT described, with
**no further GPT round**. So these two fixes are not GPT-reviewed.

1. **Low 1 — fixed as GPT wrote it:** `ringVine()` computes the deadline first, `(at + ms/1000 − nowSec())×1000`, so
   the exact booked end gives 0 and the `left<=0` guard holds. The ■ Stop test gained the exact-deadline case with
   GPT's own numbers (attack 1.502 s, a 1250 ms ring, the clock at 2.752 s): dark before any timer, no timer queued.
2. **Low 2 — fixed:** the tests' `paint()` helper, for a ring with no time left, now rejects any zero-delay timer and
   checks that no ring was recorded for the note (the paint's own flash and bloom timers are all positive).

Missing tests: 1 (the exact deadline at Stop) and 2 (the helper rejecting a zero-delay timer) are in; **3 (a held vine
in the last column of the stale backlog) is not** — it was not part of the decision, and the coordinator asked for
the two Lows only.

**Mutation audit (Claude):** 22, all caught — the 21 above plus the old `ms+(at−now)` formula (the float edge). The
"an expired ring still lights" mutation now fails 13 tests instead of 9: the stronger helper catches it too.
