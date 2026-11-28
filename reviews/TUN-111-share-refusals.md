# TUN-111 — Say a song is too big to share, or the cloud is full

Size **S** (label and `## Size` agree). Not `needs-owner`; no open questions.

## Plan (Claude)

- **`js/cloud.js` `cloudSongCreate`** returns the stored song (`{ id, … }`) as now; **`"too big"`** for a
  `413` and **`"full"`** for a `409`; `null` for everything else (any other status, a 200 without an id, a
  thrown fetch, no token). A `413`/`409` is the cloud answering, so it reports `done(true)`: the panel
  must not say the cloud is resting. The status alone decides — unlike `songGone`'s 404, no gateway
  or cost switch answers `409`, and any `413` really does mean the request was too big.
- **`js/save-share.js` `shareSong`** shows one line per answer, kept in a small `SHARE_REFUSED` table beside
  it; the rest keeps `CLOUD_RESTING.share` (the line TUN-87 put where the ticket's "today's line" was).
  The edit stays inside `shareSong` and a constant above it, away from `loadSong` (TUN-135 edits it today).
- **Wording** — calm, no status codes, no ⚠️ (TUN-87 dropped warning signs from cloud lines):
  - too big: "🌱 This song is too big to share, even from the cloud — try a shorter one."
  - full: "☁️ Your cloud is full — delete a song under ☁️ In the cloud in the 🎵 Jukebox to make room."
  - the rest: "☁️ The cloud is resting just now — try sharing this song again later." (unchanged)
- **Tests** (`tests/cloud-resting.test.mjs`, its per-test `fetch`): `cloudSongCreate` at `200`, `413`, `409`,
  `429` and a thrown fetch, with `cloudResting` after each; `shareSong`'s toast for each; a refused share
  leaves no `cloudId` on the song, so the next press asks again.
- **Docs:** `backend/README.md`'s list of cloud messages; `SAVE-SHARE.md` § 6.

Choices the owner might overrule: the ticket's draft named "🎵 Melodies", but the button is now labelled
**🎵 Jukebox** (`index.html:654`) and cloud songs sit under "☁️ In the cloud" in it, so the line names what
the player sees. "even from the cloud" is there because the signed-out line for the same song says it is
too big *for a link* and to sign in to share from the cloud.

## PR review — round 1 (`gpt-6.2-astra`, through `ask.sh`), on `a21c6e0`

Verdict: **Changes requested.** GPT's findings, verbatim:

<details><summary>GPT's round-1 review</summary>

1. **Medium — A token lookup error leaves the player at “Saving to the cloud…”.** `cloudSongCreate` awaits `freshToken()` before entering its `try`. I reproduced this with a signed-in user whose `getSession()` throws. `shareSong` rejected, no request was sent, `cloudResting` stayed false, and the saving toast was the only message. Move token acquisition inside the existing `try`. Add a test with that throwing session and assert that create returns `null`, sharing shows the resting line, and no link is copied or cached. [js/cloud.js:136]

2. **Medium — The Jukebox can cover the refusal message.** A saved melody’s share button calls `shareSong` while the Jukebox stays open. The toast sits at `z-index:60` underneath the overlay at `70`. With a full account, the long list puts the opaque Jukebox panel over the center of the toast, precisely when the player needs to read where to delete a song. Show the refusal above the open Jukebox or inside its panel. Add a browser check at a phone viewport with the Jukebox open, tap a local melody’s share button, return `409`, and verify the whole instruction is readable. The current toast spy cannot catch this. [js/save-share.js:176] · [Jukebox share button js/save-share.js:232] · [stacking rules index.html:396]

3. **Low — The `200` test misses the success message the ticket asks it to cover.** The test replaces `copyLink` and asserts that the only toast is “Saving to the cloud…”. The handler test already uses a recording clipboard and the real `copyLink`. After its successful retry, assert that the final toast is “🔗 Link copied — paste it to a friend!” alongside the existing `#song=` assertion. [tests/cloud-resting.test.mjs:170] · [tests/backend-handlers.test.mjs:295]

4. **Low — Two docs describe the wrong state transition.** They say a refusal leaves the panel or `cloudResting` alone. A current `413` or `409` calls `done(true)`, which **clears** a previous resting flag and can redraw Home. That behavior follows TUN-87, and the new test explicitly requires it. Update both passages to say the refusal counts as the cloud answering, subject to the existing call-order guard. [backend/README.md:510] · [tests/README.md:153]

Status-only handling is sound for this route. The handler checks the 17 KB request limit before parsing, then the 16 KB stored-song limit, then the account count. Either size refusal warrants the shorter-song instruction. API Gateway adds CORS headers to integration responses for allowed origins. A readable gateway-generated `413` also supports that instruction, while a CORS-blocked response reaches the fetch-error path. The owner’s live browser check remains pending because the preview origin is outside the allowlist.

`shareSong` is the only runtime caller. Its failure lookup receives only `null` or the two fixed strings, so no prototype key is reachable through the response body. Existing cloud IDs take the early link path, and a refusal assigns none. “Jukebox” and “In the cloud” match the visible labels.

</details>

My answers:

1. **Agree — fixed.** `freshToken()` moved inside the `try`; a lookup that throws is the cloud not reached. New test *"a sign-in lookup that throws while sharing is the cloud not reached…"*: create returns `null`, `cloudResting` true, the resting line, no request, no link, no `cloudId`. It fails with the lookup outside the `try`.
2. **Agree — fixed, more broadly than asked.** `.toast` goes from `z-index:60` to `75`: above `.overlay` (70), below `.maptip` (80) and `#cardoverlay` (90). This was older than this PR — even "🔗 Link copied" from a Jukebox row sat under the panel — and it changes every toast shown over an overlay, not only this one; so round 2 reviews it. New test *"a toast shows above the Jukebox overlay"* pins the order from `index.html`. **Not done: the phone-viewport browser check.** The Browser panel has no viewport or script control and its screenshots need the panel on screen; the owner's checklist carries it on the preview instead (a small song's "🔗 Link copied" from a Jukebox row, same toast, same stacking).
3. **Agree — added** to the handler test after the successful retry.
4. **Agree — fixed** in `backend/README.md` and `tests/README.md`: a refusal counts as the cloud answering — never sets resting, clears it like a success.

### Round-1 fix 2, revised before round 2 (coordinator, 2026-11-28 3:15 PM)

The coordinator pointed out that TUN-135 (PR #198, merging after this one) already has an opt-in for this: `toast(msg, above)` raises one toast (`.toast.above`, `z-index:95`, the page's highest), and its test asserts an ordinary toast stays at 60. Raising every toast to 75 would have broken that test at merge and changed every toast's layer, which is TUN-138's question for the owner. So `.toast` is back at 60; `js/helpers.js`'s `toast` and the `.toast.above` rule are copied byte for byte from #198, so it merges onto this cleanly; and only `shareSong`'s outcome line (too big, full or resting) is raised. Its older lines — the signed-out "too big for a link", "Saving to the cloud…" and `copyLink`'s "🔗 Link copied" — keep their layer. The tests assert the outcome is raised and the rest are not, and that `.toast.above` sits over `.overlay` while `.toast` stays under it.
