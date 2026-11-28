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
