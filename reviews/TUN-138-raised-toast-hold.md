# TUN-138 — Keep the "Still signing in" message on screen when another message arrives at once

Branch `ao/signin-toast/root` · Size S (label and section agree) · `needs-owner`

## Plan (Claude)

- **Approach:** `toast` in `js/helpers.js` remembers whether the toast on screen is raised (`toastRaised`). An
  ordinary toast that arrives while it is raised is not shown; it is held (`toastHeld`, the latest one only,
  as a later toast replaces an earlier one today). When the raised toast's 2.6 s end, the held toast is shown
  as if it had just arrived: ordinary layer, its own full 2.6 s. With nothing held, the toast fades as today.
  A raised toast still replaces whatever is showing and restarts the timer, as today; a held toast waits for
  the last raised one to end. With no raised toast showing, every line runs as today.
- **Files:** `js/helpers.js` (`toast`, its state, and `toastEl` on its own line, as the ticket suggests);
  `tests/signin-song-load.test.mjs` (TUN-135's source check of `toast` read the old one-line body).
- **Tests:** a new `tests/raised-toast.test.mjs` runs `js/helpers.js` on its own in a small sandbox with a
  recording element and a fake clock: raised then ordinary within 2.6 s (the raised text and layer stay for
  their whole 2.6 s; the ordinary one appears at 2.6 s, not raised, and lasts 2.6 s); several ordinary ones
  (the latest is shown); raised over raised; and ordinary toasts with no raised one (unchanged timing, text
  and class).

## Owner's decisions

1. *What happens to an ordinary toast that arrives while the raised one shows?* — **option 1: hold it and
   show it when the raised one ends, on its usual layer.** Ordinary toasts with no raised one showing behave
   exactly as today. The owner, relayed by the orchestrator, 2026-11-30. This was the `needs-owner`
   checkpoint.
2. *D7, round 4's open Medium (the cloud-row checks read the shared `cloudResting` flag)* — **option B: fix it in this
   PR, per action**: a later success on the same song retires its held warning for good; if only an unrelated call
   succeeds, the player still gets a factual line that the Load or Delete failed, with no stale claim about the
   cloud's current state. The owner, relayed by the orchestrator, 2026-11-30, 11:29 AM.
3. *D8, a fifth GPT round on that fix* — **yes, one, the last.** The owner, relayed by the orchestrator, 2026-11-30,
   11:30 AM.
4. *D11, what to do with round 5's two Mediums* — **B2, plus one more GPT round, the sixth and last**: make GPT's two
   fixes with its four tests in this PR. The owner, relayed by the orchestrator, 2026-11-30. (Recorded with TUN-156;
   the round-5 answers below were written before the decision.)

## PR review

### Round 1 (`gpt-6.2-astra`, `ask.sh`, on `2e5dea1`) — changes requested

<details><summary>GPT's review, verbatim</summary>

**Changes requested** on `2e5dea11bdabc81e32b2e08248347fab95df5469`.

**Medium — A failed Share retry shows “Saving to the cloud…” after the request has finished.** Cloud-share failures also raise a toast. I reproduced this with a signed-in player sharing a large song. The first request returned `full`. I retried 200 ms later while “Your cloud is full” was still visible. The retry’s “Saving…” message was held, then the second `full` response restarted the raised failure. At 2,800 ms, the failure gave way to “Saving to the cloud…” for another 2.6 seconds, with both requests already finished. The held progress message should expire when its own request settles. Unrelated held messages should still be delivered. [js/helpers.js:18] · [js/save-share.js:178] · [js/save-share.js:183]

**Missing regression test.** Drive those two Share attempts through `shareSong` with the real toast helper and a fake clock. Return `full` for both requests, the second at 200 ms. Assert that the raised failure is visible at 2,799 ms and the toast is hidden at 2,800 ms. The existing cloud-share test records calls to `toast`, so it cannot detect the delayed message. [tests/cloud-resting.test.mjs:182]

All 17 focused tests passed. I reproduced the regression in memory and edited no files.

</details>

My answers:

1. **Medium, a retried Share's "Saving…" shows after its failure — agreed, fixed, by a different mechanism from GPT's.**
   The ticket's premise that only the sign-in refusal raises a toast was wrong: `shareSong`'s failures are raised
   too (TUN-111, TUN-145). GPT asks for a held message to expire when its own request settles; that needs every
   caller to say when its message is stale. Instead, holding now only *delays* a toast: any later toast still
   replaces it, as it would have on screen before this PR, so a raised toast arriving after a held one drops
   it (`toastHeld=null` on every toast shown). That passes GPT's scenario exactly. **Where I depart from GPT:** an
   unrelated ordinary toast held before a second raised one is dropped too, not delivered. Before this PR the
   second raised toast replaced it on screen just the same, so no message is lost that wasn't lost before; a
   message held *after* the latest raised toast is still shown.
2. **Missing test — added as asked:** `tests/raised-toast.test.mjs`, "a retried Share that fails again…", drives
   the game's own `shareSong` twice (the cloud full both times, the retry at 200 ms) with the real `toast` and a
   fake clock: raised failure at 2,799 ms, nothing at 2,800 ms or after. Also added: a raised toast over a raised
   one drops the earlier held message, and a message held after the second raised one is still shown.
   Removing `toastHeld=null` fails two tests.

### Round 2 (`gpt-6.2-astra`, `ask.sh`, on `865e896`) — changes requested

<details><summary>GPT's review, verbatim</summary>

**Changes requested** on `865e8966e082462a1aed433086dc43a123a1ffe2`. All 33 focused tests passed. The two-`full` retry from round 1 is fixed. I reproduced three remaining cases in memory with the real toast helper and a fake clock.

1. **Medium — A successful Share retry can still show “Saving to the cloud…” after the upload finishes.** I returned `full` at 0 ms, then returned a cloud ID on retry at 200 ms. With clipboard access unavailable or `writeText` rejected, `copyLink` supplied the correct URL through `prompt()`. After dismissing it, “Saving…” appeared at 2,600 ms. A pending clipboard write produced the same stale message until the write resolved. Expire that request’s held progress when the upload settles, independently of clipboard completion. [js/save-share.js:178] · [js/save-share.js:156]

   **Missing test.** Drive both Shares through the real `shareSong` and `copyLink`. For unavailable and rejected clipboard access, assert that the prompt receives the minted URL, the original failure is still raised at 2,599 ms, and the toast is hidden at 2,600 ms. For a clipboard write still pending at 2,600 ms, assert the same hidden state, then resolve it and assert “Link copied” appears on the ordinary layer.

2. **Medium — A second refusal silently drops an unrelated Load error.** I started three cloud Loads before sign-in. The first song arrived during sign-in and raised the refusal at 0 ms. The second Load returned missing at 200 ms, holding “Couldn't load that song.” The third song arrived at 1,200 ms and raised the refusal again. At 3,800 ms the toast disappeared. On `main`, the player had 1,000 ms to see the Load error before the third response. On this head, the player gets zero. The later refusal should restart its own timer and preserve the still-relevant Load error. [js/helpers.js:17] · [js/save-share.js:256]

   **Missing test.** Give the three Loads the response order above. Assert the refusal is raised at 3,799 ms, the missing-song error appears on the ordinary layer at 3,800 ms, and it clears at 6,400 ms. The current raised-over-raised test expects the loss this case exposes.

3. **Low — A held Share instruction can first tell the player to sign in after sign-in succeeds.** With sign-in pending, Load raised “Still signing in.” Sharing a large saved melody at 200 ms, before Cognito supplied the user, held the guest instruction. Sign-in then succeeded. At 2,600 ms, with `signedIn()` already true, the toast first displayed “sign in (🏡 Home) to share it from the cloud.” Recheck that instruction’s condition before displaying it. [js/save-share.js:177] · [js/helpers.js:20]

   **Missing test.** Hold sign-in pending, trigger the Load refusal and the guest Share instruction, then complete sign-in before 2,600 ms without another toast. Assert the refusal is raised at 2,599 ms and the toast is hidden at 2,600 ms. If the player is still a guest at expiry, assert the instruction appears on its ordinary layer.

I found no ordinary toast caller that shortens the raised timer. These reproductions checked text, layer, and timing in the harness. Browser paint was unverified. No files were edited.

</details>

My answers — finding 2 shows round 1's mechanism (drop the held message on a later raised toast) traded one loss for
another, so it is replaced, as GPT asked in round 1: a held message is kept across a later raised toast, and the
caller of a line that can go stale says so. `toast(msg, above, stillTrue)`: `stillTrue`, optional, is asked only when
a held line would show; a line it denies, or that throws, is dropped. Ordinary toasts with no raised one showing
never reach it.

1. **Medium, a successful retry's "Saving…" after the upload — agreed, fixed:** `shareSong` passes `()=>saving`,
   cleared in a `finally` as soon as `cloudSongCreate` settles, before `copyLink`. Tests added as asked: no clipboard
   and a refused write (the prompt gets the minted URL; raised at 2,599 ms, nothing at 2,600 ms), and a write still
   pending at 2,600 ms (nothing, then "Link copied" on the ordinary layer when it resolves).
2. **Medium, a second refusal drops a Load error — agreed, fixed:** round 1's `toastHeld=null` is gone. Test added
   with GPT's timings (raised at 3,799 ms, the error at 3,800 ms on the ordinary layer, cleared at 6,400 ms). **Part
   declined:** it drives `toast` with the three answers' toasts in that order rather than three real cloud Loads
   through `openMelodies`: the Loads' only part in it is those calls, their refusal path is covered by
   `tests/signin-song-load.test.mjs`, and the timing lives in `toast`.
3. **Low, the guest's "sign in to share" after sign-in — agreed, fixed:** `shareSong` passes `()=>!signedIn()`; a lookup
   that throws drops the line. Tests: the sign-in finishing at 1,000 ms (raised at 2,599 ms, nothing at 2,600 ms); still a
   guest (the line, not raised).

Also: a test that `stillTrue` is asked once, only when a held line would show, never for a toast shown at once.
Mutation audit, each mutant against `tests/raised-toast.test.mjs`: ignoring `stillTrue` fails 6; round 1's drop
restored fails 1; the upload never settling fails 4; the guest line unchecked fails 1. Focused files (toast, sign-in,
garden card, cloud resting, share limit, backend handlers, cloud sync): 184/184.

**Re-review: skipped** (the owner's delegation, 2026-11-30): round 2 found Mediums and a Low, no High, and each fix
is what GPT asked.

### Round 3 (`gpt-6.2-astra`, `ask.sh`, on `2543566`) — changes requested

Run at the coordinator's decision (2026-11-30): round 2's fixes were a new mechanism no round had read.

<details><summary>GPT's review, verbatim</summary>

**Changes requested** on `2543566b0e6113d7bd9019486585485ca79c6c0e`. All 38 focused tests passed. The three round‑2 fixes hold, and I found no change to ordinary toast timing or layering when no raised toast is showing. I reproduced the following cases in memory. No files were edited.

1. **Medium — A successful Delete retry can first tell the player to “try again later” after the song is already gone.** At 0 ms, Share returned `full` and raised its failure. At 200 ms, deleting a cloud song returned 503, holding “The cloud is resting just now — try again later.” At 1,000 ms, retrying Delete returned 204, the refreshed list was empty, and `cloudResting` was false. At 2,600 ms, the held instruction appeared anyway. The cloud Load failure uses the same unconditional wording. Preserve feedback about a failed request, but recheck any claim about the cloud’s *current* state before first displaying it. **Regression test:** drive those Delete responses through the Jukebox row. Assert the Share failure is still raised at 2,599 ms and the recovered cloud produces no “try again later” instruction at 2,600 ms. With the cloud still resting, assert the held instruction appears on its ordinary layer. [js/save-share.js:260] · [js/save-share.js:258] · [js/cloud.js:28]

2. **Low — A `stillTrue` callback can erase a newer toast.** I held a line whose predicate called `toast("new refusal", true)` and returned `false`. At 2,600 ms the new refusal was already hidden. Its timer and raised state were still active, so subsequent ordinary messages could wait behind an invisible refusal. I also reproduced the converse: a predicate emitted a newer ordinary toast and returned `true`, and the older held text immediately overwrote it. Neither current production predicate emits a toast, so this is a helper-contract defect. **Regression test:** run both callbacks at expiry, including a throw after emitting the refusal. Assert the nested toast has the requested text and layer at 2,600 and 5,199 ms, then clears at 5,200 ms. [js/helpers.js:19] · [js/helpers.js:21]

3. **Low — A held lesson cue can first appear after the player has acted on it.** In *Call the Band*, I held “Listen — the garden answers your tune in harmony…” behind a raised toast, then advanced to *Finish the Path*. At 2,600 ms playback had stopped, but the listening instruction appeared. In *Finish the Path* itself, I held “Nice — next one!”, pressed Next, and saw the old cue first appear on the following step. **Regression tests:** start the raised toast at 0 ms, trigger the reveal or step completion at 200 ms, and press Next at 1,000 ms. Assert the raised line at 2,599 ms and no old cue at 2,600 ms. A player who stays on the completed step should still receive its cue. [js/packages.js:17] · [js/level-engine.js:48] · [js/level-engine.js:183]

4. **Low — A shared-song toast can outlive the Studio visit its caller already guards.** I resolved a `#song=` request in the Studio at 200 ms while a raised toast was showing, then opened *Wake the Seeds* at 1,000 ms. “A song from a friend!” first appeared over that lesson at 2,600 ms. The callback checks `songLoadToken` and the Studio scope when the response arrives. Deferring its toast introduces a second point where those conditions matter, for both its success and error lines. **Regression test:** use that sequence and assert no shared-song toast appears at expiry after navigation. With the same Studio visit still active, assert the ordinary message appears. [js/boot.js:56] · [js/boot.js:58] · [js/boot.js:60]

**Two additional missing tests, both Low.** Both cases behaved correctly on this head.

- Hold a guarded A, then replace it with unguarded B. At expiry, assert A’s predicate was never called and B shows on the ordinary layer. Reverse the setup with unguarded A and guarded B returning false. Assert B’s predicate runs once and neither line shows. The existing replacement test uses only unguarded messages. [tests/raised-toast.test.mjs:102]
- Retry Share at 200 ms and leave the **upload** pending through 2,600 ms. Assert the original failure is raised at 2,599 ms, “Saving to the cloud…” appears on the ordinary layer at 2,600 ms, and resolving the upload as `full` immediately replaces it with the raised failure. An always-false upload predicate would pass the existing settled-upload cases. [tests/raised-toast.test.mjs:170]

**Declined part accepted.** I separately drove three real `openMelodies` Load handlers with controlled network responses and sign-in pending when the responses landed. I observed the raised refusal at 3,799 ms, the ordinary missing-song error at 3,800 ms, and a hidden toast at 6,400 ms. The direct helper test accurately represents that sequence. Browser paint was outside this harness review. [tests/raised-toast.test.mjs:116]

</details>

My answers:

1. **Medium, a successful Delete retry's held "try again later" — agreed, fixed.** Both of a cloud row's
   `CLOUD_RESTING.song` lines (🗑 and ▶ Load) pass `()=>cloudResting`: the line claims the cloud's state now, and
   `cloudCall` sets that flag on every answer. A Load's "Couldn't load that song." (no such song) is about the
   request, and stays unconditional. Tests: through the real Jukebox cloud row, a 503 then a successful retry
   (nothing at 2,600 ms) and a cloud still resting (the line, ordinary); the same for ▶ Load.
2. **Low, a `stillTrue` that makes a toast — agreed, fixed:** `toastSeq` counts toasts; if the check made one,
   `toastEnd` leaves it standing and drops the held line. Tests as asked: a raised toast then false, a raised toast
   then a throw, an ordinary toast then true; each stands for its 2.6 s (2,600 and 5,199 ms) and clears at 5,200 ms.
3. **Low, a held lesson cue after the player moved on — agreed, not fixed here:** the callers are in
   `js/packages.js` and `js/level-engine.js`, which TUN-132 is changing today. Filed to Backlog: TUN-156.
4. **Low, a held shared-song toast after the Studio visit — agreed, not fixed here:** `js/boot.js`, which TUN-139
   is changing today. Filed with 3 in TUN-156.
5. **Missing tests (Low) — both added:** a guarded line replaced by an unguarded one (its check never asked) and
   the reverse (the later check asked once, nothing shown); a retried Share whose upload is still out at
   2,600 ms ("Saving…" shown, ordinary; the failure replaces it at once, raised).
6. **Declined part — accepted by GPT** ("The direct helper test accurately represents that sequence").

Mutation audit, each against `tests/raised-toast.test.mjs`, all caught: ignore `stillTrue` (12 fail), round 1's
drop (1), no re-entrancy guard (3), upload never settles (4), "Saving…" always stale (1), guest line unchecked
(1), Load's resting line unchecked (1), Delete's (1). Focused files: 192/192.

**Re-review: none.** This is round 3 of 4; it found one Medium and Lows, no High. Under the coordinator's terms
for this round, the quick ones are fixed and the work goes to READY. A fourth round is the owner's call.

### Round 4, the last of 4 (`gpt-6.2-astra`, `ask.sh`, on `55e0be9`) — changes requested; its Medium is OPEN, awaiting the owner (D7)

Run at the coordinator's decision (2026-11-30): round 3's fixes changed two callers and the helper. Its terms: no behaviour patch after this round, whatever it found.

<details><summary>GPT's review, verbatim</summary>

**Changes requested** on `55e0be953ce542acdffde6a819db1e8d2287709b`. All 46 focused tests passed. I reproduced one remaining behavior issue in memory using the real Jukebox handlers, cloud response handling, and toast helper. I found no defect in the `toastSeq` guard. No files were edited.

### Behavior finding

**Medium — An unrelated progress save can revive a resolved Delete warning or suppress feedback for a failed action.** Both Jukebox predicates check the shared `cloudResting` flag at expiry. A background `PUT /progress` updates that same flag, independently of what happened to the song. [Delete handler](js/save-share.js:262) · [Load handler](js/save-share.js:260) · [Progress save](js/cloud.js:128)

- **Resolved Delete.** Share returned `409` at 0 ms. Delete returned `503` at 200 ms, then its retry returned `204` at 1,000 ms and the refreshed list was empty. A progress save returned `503` at 1,200 ms. The Share failure stayed raised through 2,599 ms. At 2,600 ms, the old Delete instruction appeared on the ordinary layer and told the player to try again after the song was already gone.
- **Unresolved Delete or Load.** With the same Share and initial `503`, I skipped the retry and let the progress save return `200`. At 2,600 ms the toast disappeared. I reproduced this with both row buttons. The song action had still failed, and the player received no feedback about it.

A successful retry for the same song should retire its held warning permanently. If only an unrelated call succeeds, the player should still get factual feedback that their Load or Delete failed, without a stale claim about the cloud’s current state.

### Missing tests

1. **Medium — Exercise both progress-save sequences above.** Drive the row handlers and `cloudPush` with controlled responses. Assert the Share failure is raised at 2,599 ms. At 2,600 ms, expect no Delete warning after the confirmed deletion, and an ordinary action-failure message when the Load or Delete was never retried. The current Load recovery test assigns `cloudResting = false` directly. [Delete tests](tests/raised-toast.test.mjs:368) · [Load test](tests/raised-toast.test.mjs:391)
2. **Low, test only — Pin the unconditional missing-song branch through the real Load button.** Raise a Share failure at 0 ms, then have Load return the API’s `404 {"error":"not found"}` at 200 ms. Assert the Share failure is raised at 2,599 ms, “⚠️ Couldn't load that song.” appears on the ordinary layer at 2,600 ms, and it clears at 5,200 ms. The current head handles this correctly. An in-memory mutation that incorrectly added `()=>cloudResting` to this branch still passed all 46 focused tests. [Missing-song branch](js/save-share.js:259) · [Existing immediate-call assertion](tests/cloud-resting.test.mjs:124)

</details>

My answers:

1. **Medium, the cloud-row "resting" checks read the shared `cloudResting` flag — OPEN, awaiting the owner's
   decision (D7, Review 2, 2026-11-30).** I agree it is real: a background progress save changes that flag
   whatever happened to the song, so the check can revive a warning for a song already deleted, or drop the only
   word that a Load or Delete failed. No behaviour was changed after this round. The options put to the owner:
   - **A (my recommendation):** merge as it is; this finding goes to TUN-156, fixed there per action — a later
     success on the same song retires its warning; otherwise a factual "couldn't load / delete that song" line.
   - **B:** that per-action fix in this PR, landing after the last GPT round, so unreviewed by GPT.
   - **C:** make the two cloud-row lines unconditional again (round 3's stale "try again later" after a
     successful retry returns, but no failure goes unsaid).
   - **D:** revisit option 1 (hold): each round found another line that can go stale while it waits; option 2
     (drop) has no staleness but loses the line.
2. **Missing test, both progress-save sequences (Medium) — open with finding 1:** it tests the fix the owner picks.
3. **Missing test, the unconditional "⚠️ Couldn't load that song." through the real ▶ Load (Low, test only) —
   added:** the real `cloudSongGet` meets the API's `404 {"error":"not found"}` behind a raised Share failure:
   raised at 2,599 ms, the line on the ordinary layer at 2,600 ms, cleared at 5,200 ms. GPT's mutant (adding
   `()=>cloudResting` to that branch) now fails it.

### After round 4 — the owner's D7 (option B), fixed in this PR

1. **Medium, the shared `cloudResting` flag — fixed per action (D7, option B).** A cloud row's failed Load or Delete
   still says "☁️ The cloud is resting just now — try again later." at once, as before. If it waits behind a raised
   toast, its check (`cloudRowFailed` in `js/save-share.js`) no longer reads `cloudResting`: it compares a count of
   that action's successes on that song (`cloudRowWins`, keyed "load:<id>" / "delete:<id>", bumped by
   `cloudRowWon`) with the count when it failed. Higher: dropped for good. Equal: it shows the plain fact instead —
   "☁️ That song didn't load from the cloud." / "☁️ That song wasn't deleted from the cloud." — through a small
   helper extension: a `stillTrue` that returns a string is shown in the held line's place. Ordinary toasts with no
   raised one showing never reach it.
2. **Missing test, both progress-save sequences — added**, through the real row buttons, `cloudSongDelete`,
   `cloudSongGet` and `cloudPush` with a stubbed `fetch`: a Delete retried successfully then a failed progress
   save (nothing at 2,600 ms, though `cloudResting` is true); a Delete and a Load never retried, with a progress save
   that succeeds, fails, or doesn't happen (the fact, ordinary, 2,600–5,199 ms, cleared at 5,200 ms). Also: a failure
   with no raised toast still says "resting" at once; a Load's success retires its own failure, not a Delete's; the
   helper's string return.
3. The round-4 test-only case stays (added in `66154fd`).

Mutation audit, against `tests/raised-toast.test.mjs`, 12/12 caught, among them: a Load's or a Delete's success not
counted, one key for both actions, the claim kept instead of the fact, back to the shared flag, the helper ignoring a
returned string; GPT's round-4 mutant on the missing-song line, caught. Focused files: 214/214.

### Round 5, the owner's last (D8) (`gpt-6.2-astra`, `ask.sh`, on `38de783`) — changes requested

<details><summary>GPT's review, verbatim</summary>

**Changes requested** on `38de7830240b6d48d24004be3833b70c3503ba45`. All 54 focused tests passed. The round-4 progress-save cases are fixed, and I found no defect in the helper’s string-return handling. I reproduced two behavior issues in memory. No files were edited.

### Behavior findings

1. **Medium — An older response can report failure after a successful retry.** With Share’s failure raised at 0 ms, I clicked Delete at 200 ms and left its response pending. A second click at 1,000 ms deleted the song and refreshed the list. The first request returned `503` at 1,200 ms. At 2,600 ms, “That song wasn’t deleted from the cloud” appeared over the empty list. I reproduced the same ordering with Load: the retry opened the song in the Studio, then the older failure produced “That song didn’t load from the cloud.” `cloudRowFailed` reads the success count when the failure **returns**, so it includes the retry’s success in its baseline. A held warning needs to account for successes since its request **started**. [Count snapshot] · [Load handler] · [Delete handler]

2. **Medium — The Delete message states an outcome the client cannot verify.** In a separate, single-click case, I let the backend handler delete the song, then simulated the connection dropping before the browser received its successful response. `cloudSongDelete` returned `false`. At 2,600 ms the player saw “That song wasn’t deleted from the cloud,” although it was gone. There was no retry or response-order race. “Couldn’t confirm that the song was deleted” would be factual for both a rejected request and a lost response. [Held Delete wording] · [Client error handling] · [Backend deletion]

### Missing tests

- **Overlapping attempts, for each row button.** Use the timing in finding 1. Assert the retry deleted or opened the song, Share’s failure is still raised at 2,599 ms, and the older request’s failure message never appears.
- **Lost Delete response.** Remove the song in the backing store, then reject `fetch` before delivering the response. Assert the held message reports that deletion could not be confirmed.
- **Two different song IDs.** Hold a failed Delete for song A, then successfully delete song B. At 2,600 ms, A’s feedback must appear on the ordinary layer. An in-memory mutation that keyed successes only by action passed all 54 tests. [Single-song fixture]
- **A second success on the same song.** Successfully Load A once, reopen the list, then hold a failed Load of A behind a raised toast and retry successfully. At expiry, the held failure must disappear. An in-memory mutation that set the success count to `1` on every success also passed all 54 tests. [Load retry test]

</details>

My answers — stopped at the owner's terms (no patch after round 5); the owner's D11 chooses between merging
`38de783` as it is (A2), merging `66154fd` (C2), and these fixes (B2, prepared, not reviewed by GPT):

1. **Medium, an older response reports failure after a successful retry — agreed; B2 fix.** The success count is
   taken when the click starts: `cloudRowStart(key)` (replacing `cloudRowFailed`) reads it before the cloud call
   and returns the function that reports this attempt's failure.
2. **Medium, the Delete line states an outcome the client cannot verify — agreed; B2 fix, GPT's wording.** The held
   Delete line is "☁️ Couldn't confirm that song was deleted from the cloud." The Load line stays "☁️ That song didn't
   load from the cloud.": nothing opened, so it is true either way.
3. **Missing tests — all four added:** an older failure after a successful retry, for 🗑 and ▶ Load (nothing at
   2,600 ms); a lost Delete answer after the store deleted it ("Couldn't confirm…", ordinary); a failed Delete of A
   still shown after B is deleted; a failure held between two successes of the same Load retired.

Mutation audit, against `tests/raised-toast.test.mjs`, 17/17 caught, GPT's two surviving mutants (successes keyed by
action only; the count set to 1) among them, with "the count taken at the answer" and "the old Delete wording".

### Round 6, the owner's last (D11) (`gpt-6.2-astra`, `ask.sh`, on `9921153`) — approved

Added with TUN-156, from the two tickets' comments. GPT, as quoted on TUN-138: "Both round-5 Medium findings are
resolved. Load and Delete capture the success count before awaiting the request, so a successful retry retires an
older held failure even when that failure arrives last. A lost Delete response now produces '☁️ Couldn't confirm that
song was deleted from the cloud.'" Merged by the owner, 2026-11-30, as `31b0036`.

Its three Lows were left unpatched under the owner's terms and went to TUN-156, which quotes them in full:

1. **Behaviour, Low:** "A check returning an empty string drops the held toast. […]" — TUN-156 documents it: only a
   non-empty string replaces the line. A test pins it.
2. **Test, Low:** "A success before the click needs its own regression case. […]" — added in TUN-156.
3. **Record, Low:** "The review record leaves D11 undecided. […]" — this section, and decision 4 above.
