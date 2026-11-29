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

No real trigger is known (the Cognito library's storage falls back to memory on any error), so nothing
can be staged by hand: the tests are the evidence.
