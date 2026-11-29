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
