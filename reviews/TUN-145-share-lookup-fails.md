# TUN-145 — Say the cloud is resting when the sign-in lookup itself fails while sharing a big song

Size **S** (label and `## Size` agree). Not `needs-owner`; no open questions. From GPT's round-2 review
of TUN-111 (PR #201), Medium 1 — `reviews/TUN-111-share-refusals.md`; the owner's D7 (2026-11-28)
accepted its decline there and asked for this ticket.

## Plan (Claude)

- **`js/save-share.js` `shareSong`** asks `signedIn()` inside its own `try`. A lookup that throws is the
  cloud not reached, exactly as a throwing token lookup inside `cloudSongCreate` already is: it reports
  a failed cloud call (`cloudCall()(false)`, so the panel's resting line follows TUN-87's newest-call
  rule) and shows `CLOUD_RESTING.share` raised (`toast(…, true)`, TUN-135's opt-in), then returns — no
  "Saving…", no request, no link, no `cloudId`. A lookup that returns no user keeps today's sign-in line.
- **`signedIn()` is unchanged** (`js/cloud.js`): its other callers — Melodies' cloud section, the auth
  panel — get what they got before. The other cloud calls' own lookups are out of scope.
- **Tests** (`tests/cloud-resting.test.mjs`, beside TUN-111's share tests, its per-test `fetch`; no global
  `fetch`): (1) `getCurrentUser()` throws on its first read → `shareSong` resolves, the one toast is the
  resting line, raised; `cloudResting` goes from false to true; no request, no link, no `cloudId`.
  (2) `getCurrentUser()` returns `null` → the sign-in line, not raised; no request; `cloudResting` left
  as it was.
- **Docs:** `backend/README.md` § Limits and budget, the "Sharing a big song" bullet.

No real trigger is known, so nothing can be staged by hand: the tests are the evidence. (Corrected after
PR review round 1, finding 2: the Cognito library falls back to an in-memory store only when its *initial*
storage probe throws; once the probe succeeds, `getCurrentUser()` reads that store directly, and a later
read error would propagate.)

## PR review — round 1 (`gpt-6.2-astra`, through `ask.sh`), on `7001595`

Verdict: **Changes requested.** GPT's findings, verbatim:

<details><summary>GPT's round-1 review</summary>

**Changes requested** on `7001595f10891ef026a9cf02e6ec839f506907b1`.

1. **Medium — A repeated lookup failure still silences the share.** I reproduced this after a successful sign-in, with Home’s signed-in row rendered and `cloudResting` false. When `getCurrentUser()` kept throwing, `cloudCall()(false)` set `cloudResting` to true and called `renderAuth()`. That cleared the panel and read the account again. The second throw escaped before `toast(CLOUD_RESTING.share, true)` ran. `shareSong` rejected, the player saw zero toasts, and Home’s account panel was empty. Make the failure path resolve and show the raised resting line even when the redraw cannot read the account. Preserve the existing cloud-call ordering and keep the panel usable. [js/save-share.js:174] · [js/cloud.js:28] · [js/cloud.js:248]

2. **Low — The review record overstates Cognito’s storage fallback.** The vendored library falls back to memory if its *initial storage probe* throws. After that probe succeeds, `getCurrentUser()` calls the selected store’s `getItem()` directly. A later read error propagates. Scope “falls back to memory on any error” to the initialization probe. The statement that no real-world trigger is known can stand. [reviews/TUN-145-share-lookup-fails.md:23] · [vendored storage probe] · [vendored account lookup]

**Missing test.** Start with a successful sign-in and a rendered account row, then make every `getCurrentUser()` read throw. Share an oversized, uncached song. Assert that sharing resolves, emits exactly the raised resting line, sets `cloudResting`, leaves Home’s account panel populated, sends no request, copies no link, and assigns no `cloudId`. Keep the existing first-read-only case because it also verifies a successful retry. [tests/cloud-resting.test.mjs:211]

The syntax check and all 95 targeted tests passed at the reviewed head. I reproduced the failure separately in the test harness. Small songs and cached cloud IDs still return before the lookup, and the existing sequence and run guards cover older in-flight results. No files changed.

</details>

My answers:

1. **Agree — fixed.** `shareSong` now shows the raised resting line first, then reports the failed call, with
   a throw from the panel's redraw contained there (`cloudResting` is set before `cloudCall`'s redraw runs,
   so the cloud is still marked resting). `renderAuth` (`js/cloud.js`) now reads the account (TUN-128's
   `accountIs` check) **before** it clears the panel, so a lookup that throws leaves the panel as it was
   instead of blank. With no throw, the order changes nothing: the check never touched the panel or the
   flags it resets. This is a change to a shared function, beyond `shareSong`: it helps every redraw that
   meets a throwing lookup, and changes nothing else. The panel then still shows its previous line while
   `cloudResting` is true, until the next redraw that can read the account.
2. **Agree — fixed** above, and in the PR body. The commit message of `7001595` and the ticket's *Why* say
   the same overstated thing; a commit message cannot be changed without rewriting history, and the
   ticket's text is the owner's, so both are left as they are and the correction is recorded here.

**Missing test — added** in `tests/cloud-sync.test.mjs` (its `cloudGame` has a real signed-in Home panel):
"TUN-145: a big share while every account lookup throws says the cloud is resting, raised, and leaves
Home's panel as it was". The first-read-only case is kept. Mutation audit: the old `renderAuth` order fails
it on the panel; the round-0 `shareSong` fails it too (the share rejects).

Only a Medium and a Low, so by the owner's delegation for 2026-11-29 no re-review is required — but the
`renderAuth` reorder changes behaviour beyond `shareSong`, so a re-review is run (round 2).

## PR review — round 2 (`gpt-6.2-astra`, through `ask.sh`), on `badc986`

Verdict: **Changes requested.** GPT's findings, verbatim:

<details><summary>GPT's round-2 review</summary>

**Changes requested** on `badc98686a046eeff29e3ba77a4cbe56826a4075`. The oversized share now resolves and shows exactly the raised resting line when both account reads throw. I reproduced two regressions in other `renderAuth` callers.

1. **Medium — A failed share can interrupt level completion.** Sign in to an empty cloud account so Home shows “saved to cloud,” then make account reads throw and share an oversized song. The failed redraw preserves `_authSaysSaved` and `_authShowsSignedIn`. Every subsequent local progress save calls `renderAuth()` through `scheduleCloud()` and throws after the local write. I reproduced this twice in succession, then reproduced `stageComplete()` throwing after setting `levelDone` and before revealing **Next level**. A status refresh must let local play continue and retire the “saved to cloud” claim once newer progress is queued. [js/cloud.js:247] · [js/cloud.js:130] · [js/level-engine.js:182]

   **Missing test:** Start with the “saved to cloud” row, fail the oversized share with persistent lookup errors, then complete a previously unfinished level. Assert that completion returns, local progress records the level, **Next level** appears, and the stale saved claim is gone.

2. **Medium — Closing Home can leave the filled passphrase attached to the hidden panel.** Submit Home’s sign-in form and make account reads start throwing while the progress GET is in flight. The sign-in settles with `authBusy` zero, `cloudOn` true, and the form available for retry. Pressing **Close** hides Home before `renderAuth()` reads the account. I verified that the throw now leaves the filled input attached to the hidden panel. The previous render order detached it. Home’s exit cleanup must still remove or clear the passphrase when the account is unreadable. [js/home.js:11] · [js/cloud.js:247]

   **Missing test:** Hold the sign-in progress GET, make subsequent account reads throw, release the GET, and wait for the form to become usable again. Press **Close** and assert that Home is hidden and contains no filled passphrase input.

The syntax check and all seven targeted test files passed. I found no behavior change in the `renderAuth` callers when the lookup succeeds. No files were edited.

</details>

My answers:

1. **and 2. Agree — fixed by undoing round 1's `renderAuth` reorder.** Both regressions came from it: the
   old order clears the panel and resets its flags before it reads the account, which is what retires the
   "saved to cloud" claim and detaches the form. `js/cloud.js` is now identical to `main`; the PR changes
   only `shareSong` again, as the ticket's constraint asks. `shareSong` keeps its round-1 fix (the line
   first, the redraw's throw contained), so the share still resolves with the raised resting line.
   **This partly reverses my round-1 answer:** I now decline round 1's "keep the panel usable" for the
   panel itself. With a lookup that keeps throwing, Home's panel goes blank, as it does on `main` after
   *any* cloud call's redraw — saves, loads, lists — not only a share. Fixing it means deciding what the
   panel says when the account can't be read, a TUN-128 question with more than one defensible answer:
   filed as **TUN-149** (Backlog, `needs-owner`, M), with both of these findings as its traps.

**Missing tests — added**, in `tests/cloud-sync.test.mjs`:
- Finding 1: the round-1 test now starts from the "saved to cloud" row, and after the failed share asserts
  no stale "saved to cloud", then a progress save (`commitProgress()`, the call `stageComplete()` reaches
  through `markPackageLevelDone()`) does not throw, keeps the level on this device, redraws nothing, and
  queues its cloud save. I drive `commitProgress()` directly instead of a whole level: it is the call that
  threw, and the cloud-sync harness has no level on screen.
- Finding 2: "closing Home while the account lookup throws still empties the panel, so no passphrase stays
  in it" — a stand-in filled form in the signed-in panel, every lookup throwing, `closeHome()`: Home is
  hidden and the panel holds nothing. Simpler than GPT's held-GET sign-in: what matters is the order inside
  `renderAuth`, which this reaches directly. (`closeHome()` still throws there, as on `main`: TUN-149.)

Mutation audit: with round 1's `renderAuth` put back, both tests fail; with the round-0 `shareSong`, the
share test fails. 97/97 in `tests/cloud-resting.test.mjs` + `tests/cloud-sync.test.mjs`.

**Re-review skipped:** round 2 found only Mediums, and the fix returns `renderAuth` to `main` rather than
changing behaviour beyond what GPT asked (owner's delegation, 2026-11-29). So the head is **not
GPT-approved**: round 2's findings are answered above, unreviewed by GPT.

## PR review — round 3 (`gpt-6.2-astra`, through `ask.sh`), on `5304ff3`

Run at the coordinator's request (2026-11-29), in place of the skip above: so that the final head has a
verdict, and GPT could rule on round 2's partial decline and the TUN-149 deferral. Verdict: **Approved**,
and GPT **accepts** the deferral. Verbatim:

<details><summary>GPT's round-3 review</summary>

**Approved** PR #214 at `5304ff36e884c28cf3b839de9f2fe5fdf7e5a566`. TUN-145 is complete. No required changes or missing tests.

An oversized, uncached share resolves when the lookup throws, including when Home’s redraw throws on a second lookup. It shows exactly the raised resting line, marks the cloud resting, sends no request, copies no link, and leaves `meta.cloudId` unset. A lookup that returns no user keeps the existing sign-in line and preserves the prior resting state. The backend README describes both outcomes accurately.

I verified that an older in-flight request succeeding after the failed share cannot clear the resting state, both within the same sign-in run and after that run was replaced. Small songs and cached cloud IDs still produce their links without reading the account.

**I accept deferral of the blank panel to TUN-149.** This share can now trigger the existing redraw failure, but `js/cloud.js` is byte-for-byte identical to the base. The regression tests cover the two concrete consequences from round 2: local progress is stored and its cloud save queued after the failed share, and closing Home detaches the filled form. Choosing what Home should display while the account is unreadable belongs in the shared panel fix.

The syntax check and all **97 targeted tests** passed. No files were edited.

</details>

No changes, no missing tests. **`5304ff3` is GPT-approved, in round 3 of at most 4.** This entry is the
only change after it, and by the coordinator's decision it gets no GPT round of its own: it only records
the round.
