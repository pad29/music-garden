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
