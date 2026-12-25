# TUN-165 — Show "<1%" on a mixer slider that is quiet but not muted

Branch `orchestrator/mixer-quiet-label/root`

## Owner's decisions
1. *Work it from Backlog* — the owner, 2026-12-24, relayed by the coordinator. Size S (label and section agree).
2. *PR review rounds (D24)* — the owner, 2026-12-24, relayed by the coordinator: at most four GPT PR review rounds
   for this ticket, counting the first; the worker runs or skips a re-review after fixes without asking (a skip, or
   resuming an interrupted round, uses no round). Stop, pushing no further fixes, if round 4 is not clean, a new High
   or Blocker appears in round 2 or later, or the approach should change. Every run and skip is recorded here.

## Plan (Claude)
- **Approach:** the mixer's labels (`mixLabels`, `js/save-share.js`) read only the slider, which holds whole
  percents. A label now also looks at its own stored gain: above 0 and below 0.01 it reads `<1%`; otherwise it reads
  the slider, as today. All three callers (opening the mixer or loading a garden, moving a slider, Reset) set the gain
  before they draw the labels, so no caller changes. No gain is written, rounded or sent differently.
- **0.005 to just under 0.01** rounds to 1 on the slider and read `1%` before. The ticket asks for `<1%` on every
  volume above 0 and below 1%, so these read `<1%` too; the slider stays at 1.
- **Tests** (`tests/cloud-sync.test.mjs`, beside TUN-159's mixer tests): the three states on each of the three buses;
  the edges; all 201 whole percents; opening the mixer and moving another slider leave the live and stored gain;
  moving the slider and Reset.
- **Docs:** `DESIGN.md`'s mixer entry (it said 0.004 is "shown as 0%"), `tests/README.md`.
- **Risk:** low. The label column is 46px wide and already fits `200%`.

## Build and checks
- Built as planned.
- **Browser** (Orchestrator's desktop browser, a throwaway copy of this branch seeded with Melody 0.004, Band 0,
  Drums 0.3; the served `js/save-share.js` byte-compared with the branch's): the mixer opened on `<1%`, `0%`, `30%`,
  each on one line. Band moved one step: `<1%`, `1%`, `30%`. Melody moved up a step read `1%`, back down `0%`. Reset:
  `100%` on all three. No page errors.
- **Not verified:** the phone; the sound of a volume below 1%, by ear.

## GPT's PR review (`gpt-6.3-astra`, `ask.sh`) — 1 round run, 1 skipped, of at most four
**Round 1**, on `8d32ba3b264321caabfe1c2bd430795c3610357d`, verbatim:

> ## 1. Required changes
>
> None. No correctness defects or invariant violations found.
>
> ## 2. Missing tests
>
> None required. The focused TUN-165 test passed (1/1).
>
> **Optional:** In `tests/cloud-sync.test.mjs:612`, assert the labels immediately after a cloud load completes with the mixer already open. The existing D18 test checks slider positions but leaves label refresh unasserted.
>
> ## 3. Verdict
>
> **Approved** — `8d32ba3b264321caabfe1c2bd430795c3610357d`
>
> The `<1%` treatment for gains from `0.005` to just below `0.01` matches the ticket. Gain precision, slider positioning, persistence, and Reset behavior remain intact.
>
> Owner desktop and phone checks remain pending. I ran only the authorized focused test.

Claude: the optional test was not added. TUN-159's open-mixer test already asserts the labels right after a cloud load.

**Skipped** — the re-review after taking in `main` at `a786aa9` (TUN-167, TUN-156), 2026-12-24. Reason: the merge had no
conflicts, and the branch's own change against `main` is line for line the one round 1 approved; only this record was
added. The approval names `8d32ba3`, not the merged head.
