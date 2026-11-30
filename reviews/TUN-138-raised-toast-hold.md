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
