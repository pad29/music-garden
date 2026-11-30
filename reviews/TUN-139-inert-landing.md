# TUN-139 — Don't open the Studio underneath the landing screen

Branch `ao/inert-landing/root` · PR (to come)

## Owner's decisions
1. *Design checkpoint (`needs-owner`) — which way?* — **Option 1: make the page behind the landing screen
   inert while it is up, as the garden card does. No ☰, no Jukebox.** The landing form must stay fully usable
   by keyboard; what the tests can't reach goes on the owner's checklist as keyboard steps. The owner, relayed
   by the orchestrator, 2026-11-30.

## Plan (Claude)
- **The bug:** the landing screen (`#landingoverlay`, z 70) covers the page to the pointer, but ☰
  (`#sidetoggle`, z 41) stays in the tab order — it is the page's first focusable element, so a fresh
  visitor's first Tab lands on it. Enter opens the menu, 🎵 Jukebox opens *above* the landing (later in the
  DOM, same z), and ▶ Play / ▶ Load open the Studio *under* the landing.
- **The fix (`js/boot.js`):** `setLandingModal(on)`, the landing's copy of `setCardModal`'s pattern
  (`js/garden-card.js`): while the landing is up, every child of `<body>` except the landing itself, the
  toast (no control, and a refusal must still be read — TUN-135) and scripts is made `inert`; only what this
  set made inert is given back. `showLanding` turns it on; `hideLanding` turns it off — so ▶ Start playing
  (then the companion picker) and a successful sign-in give the page back exactly as today, and a failed
  sign-in keeps it inert, the landing still up.
- **Not changed:** `overlayUp` (`js/playback.js`) already lists `landingoverlay`, so keyboard shortcuts
  already sleep under it; Escape's rungs above that check only touch the hidden Studio. No Tab trap inside
  the landing (the card has one as a fallback for browsers without `inert`; every browser the game supports
  has it) — Tab past the landing's last control goes to the browser's own controls, as on any page. Focus is
  not moved on show: the first Tab reaches ▶ Start playing.
- **Tests (`tests/landing-modal.test.mjs`):** the landing inerts the page behind it (☰ and the menu among
  it), not itself or the toast, and leaves what was already inert alone; ▶ Start playing gives it back and
  the companion picker is not inert; a failed sign-in keeps the page inert, a successful one gives it back;
  showing it twice then hiding it gives everything back once.
- **What tests can't reach:** native Tab order and `inert`'s effect in a browser. The browser check confirms
  ☰ leaves the accessibility tree and the first Tab lands on the landing; the full Tab walk is on the owner's
  checklist.

## Build and checks
- `setLandingModal` in `js/boot.js`, called from `showLanding` and `hideLanding`, as planned.
  `tests/landing-modal.test.mjs`: 5 tests; three mutations each caught (drop the `showLanding` call: 5 fail;
  drop the toast's exemption: 1 fails; drop the `hideLanding` call: 4 fail).
- **Browser (AO's, this worktree, `js/boot.js` byte-checked against the server), a fresh profile:**
  - *Fixed:* with the landing up, the accessibility tree's interactive controls are ▶ Start playing and
    ☁️ Sign in to resume only. Tab, Enter → the landing goes and the companion picker is up, ☰ back in the tree.
    Reload; Tab, Tab, Enter → the sign-in form, whose six controls (two boxes, 👁️ Show, Sign in, ← Back,
    Lost your card?) are the only ones in the tree. No page errors.
  - *Unfixed (`HEAD`'s `js/boot.js` served in its place, then restored):* with the landing up, the whole Studio
    is in the tree, ☰ first; Tab, Enter → ☰'s menu opens (`expanded=true`) with the landing still up.
- **Not reached:** the Tab walk *inside* the sign-in form and past its last control, and a sign-in that fails
  in a browser (it needs a network round trip to the sign-in service) — the owner's keyboard steps, and
  `landing-modal.test.mjs`'s failed-sign-in test.
