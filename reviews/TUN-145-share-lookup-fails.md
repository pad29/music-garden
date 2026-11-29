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
