# TUN-146 — Keep a held note sounding to its end when the tempo is raised mid-song

Branch `ao/held-note-tempo/root` · Size S · filed from TUN-143's round-3 PR review, finding 4
(`reviews/TUN-143-keep-vine-glow.md`)

## Plan (Claude)

- **Cause.** `pump()` disconnects a column's gains once `colGains[0].when < ct - gcLag`, with
  `gcLag = MAX_VINE*stepDur()/1000 + GC_TAIL` — the **live** tempo. A held note's length is
  `durationTicks*anchorSPT`, frozen when it is booked. Raise the tempo while it rings and the window
  shrinks under it: an eight-step vine booked at 40 BPM holds 6 s, and at 180 BPM the window is ~4.33 s.
- **Fix.** `bookColumn()` records the column's own end with its gains: `until = t + MAX_VINE` columns at
  the booking tempo (`TICKS_PER_COL*anchorSPT`, the same frozen tick length every hold in that column was
  booked with) `+ GC_TAIL`. Every hold is capped at `MAX_VINE` columns, so this outlives every note the
  column sounded. It is still derived (no flat constant), and at a steady tempo it is exactly today's
  window, so nothing changes for a song whose tempo is not touched.
- **Clean-up.** `pump()` disconnects every entry whose `until` has passed, keeping the rest in booking
  order (an in-place compaction rather than popping the head): after a tempo raise, the columns booked at
  the faster tempo end before the slow column booked ahead of them, and they are freed on their own
  schedule rather than waiting behind it. `Transport.end()` still reads `when`; the FIFO order by `when`
  the count-in comment relies on is kept.
- **Why the ceiling and not each column's longest hold:** the old window also covered every column's
  non-vine sound (jam, drums, the harmony tone, reverb sends). Shrinking it to the longest hold would cut
  those to `GC_TAIL` — a behaviour change the ticket does not ask for. The ceiling keeps it unchanged.
- **Tests.** `tests/held-note-tempo.test.mjs`, through the real `pump()` with a clocked audio stub: an
  eight-step vine booked at 40 BPM, tempo raised to 180 (slider + `Transport.retime()`), `pump()` every
  25 ms past 9 s: column 0's gains stay connected until its booked end plus `GC_TAIL`, then are
  disconnected; columns booked at 180 are disconnected on their own (shorter) window, before column 0's;
  a steady-tempo run frees each column at exactly the old window; and a lowered tempo keeps the booked
  window. The playback goldens must stay content-identical (`tools/goldens/`).
- **Out of scope:** the vine glow (TUN-143), vine pulls (TUN-142), note lengths, `MAX_VINE`. The tempo
  slider's handlers (TUN-148 is in them today) are not touched.

Design checkpoint: S, not `needs-owner`, no open questions — build.

## PR review — round 1 (`gpt-6.2-astra`, head `318142c`, PR #216)

**Verdict: changes requested.** *"I found no production path on `318142c` where cleanup cuts a supported note short.
The new test would catch the original 4.33-second cutoff, but it can also pass without booking a six-second note."*

### Findings
1. **Medium — Make the regression test observe the booking and raise the tempo during the hold.** *"`playRow` is a
   no-op, and the test obtains its six-second expectation by calling `holdOf` separately. If `bookColumn` dropped the
   hold argument, the music box would play a short note and every new cleanup assertion would still pass. Also,
   `retime()` runs with the audio clock 60 ms before the attack."* — **Agreed.** `playRow` now records the row,
   attack and hold `bookColumn` hands it, and the tempo is raised 100 ms after the attack.
2. **Medium — Cover the case where the slider and booking anchor already disagree.** *"Replacing
   `TICKS_PER_COL * anchorSPT` in the new deadline with `stepDur() / 1000` would pass all three new tests. A shared
   cloud song can finish loading during playback and set the slider to 180 while the anchor still books at 40."* —
   **Agreed.** New test; the code already used `anchorSPT`, so no code change.
3. **Low — Correct the claimed ordering dependency.** *"`Transport.end()` checks every entry's `when`, and
   `bookCountIn()` uses a separate gain. … Remove that claim."* — **Agreed.** Removed from `pump()`'s comment and the
   test; the FIFO rationale above `bookCountIn` and in EDITOR-DESIGN §16's click paragraph, which this change made
   historical, now says so.

### Missing tests (all three added, `tests/held-note-tempo.test.mjs`)
1. Record the row, attack and 6 s hold passed to `playRow`; pump to attack + 0.10 s, raise to 180 and retime; all
   five gains connected through attack + 9 s, cut on the next pump — the first test, strengthened.
2. 40 BPM anchor, slider at 180 without retiming, then book the vine: survives attack + 4.5 s, cut after
   attack + 9 s — new test.
3. An eight-step vine on level-swung column 2 at 40 BPM: connected between straight + 9 s and attack + 9 s, then
   cut — new test.

Mutations run by me after the fixes (each fails the file): the unfixed `js/playback.js` (3 tests fail; cut at
4.35 s), `until` from `stepDur()` (fails the slider/anchor test at 4.34 s), `until` from the straight tick (fails
the swing test at 8.27 s), the hold dropped from `playRow` (4 fail).

**Re-review: skipped** — the round found only Medium and Low, and the fixes are tests and comments with no change in
behaviour (the delegation of 2026-11-29). The head after this round is therefore **not** GPT-approved.
