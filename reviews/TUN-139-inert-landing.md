# TUN-139 — Don't open the Studio underneath the landing screen

Branch `ao/inert-landing/root` · PR #223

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
- **Not reached:** the Tab walk *inside* the sign-in form and past its last control — the owner's keyboard
  steps. (This first check also left out a refused sign-in, wrongly saying it needed the network: an empty-box
  refusal needs none, and round 2's browser check below covers it.)

## PR review

### Round 1 (`gpt-6.2-astra`, `ask.sh`, on `eac1f56`) — changes requested
<details><summary>GPT's review, verbatim</summary>

## Required changes

1. **High — Keep the landing visibly in front of a restored finale.** Open the game signed out, without a share hash or companion, with `packages.intro` saved at `{level: 12, done: 12}`. Boot renders the thirteenth and final intro level, which opens Congratulations, then shows the landing. Both overlays are at z-index 70 and Congratulations comes later in the DOM. The PR makes its buttons inert, but the card still paints over Start and Sign in. Activating Start by keyboard then releases Congratulations above the companion picker. Defer the reward card until the player has passed the landing and picker. [js/boot.js:37](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/boot.js:37) · [js/boot.js:118](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/boot.js:118) · [js/level-engine.js:95](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/level-engine.js:95) · [index.html:938](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/index.html:938)
2. **High — A rejected landing sign-in can still enter a level underneath it.** Sign in from the landing with an account saved on a different level. If another tab changes the account after `applyProgress()` and before `finish()` checks ownership, the pull has already switched levels and can start narration. Sign-in then reports failure and leaves the landing displayed. The repository already has a test for this exact ordering, but it only checks the form and sync state. Resolve the landing sign-in outcome before committing the visible level transition. Preserve the successful resume. [js/cloud.js:232](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/cloud.js:232) · [js/boot.js:137](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/boot.js:137) · [tests/garden-card.test.mjs:1098](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/tests/garden-card.test.mjs:1098)
3. **Medium — Test the first-load gate against the controls the game actually wired.** The fixture installs its body children *after* boot. Its `sidetoggle`, `sidetools`, and `moverlay` are different objects from the ones the game looked up. Every behavioral test then calls `showLanding()` by hand. Change the first-load gate to set only `landingoverlay.style.display = "flex"` and all five new tests still pass, even though the original keyboard route reopens. Install the same elements in the body and ID lookup before boot, and assert the state produced by the gate itself. [tests/landing-modal.test.mjs:29](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/tests/landing-modal.test.mjs:29) · [tests/landing-modal.test.mjs:51](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/tests/landing-modal.test.mjs:51) · [js/boot.js:145](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/boot.js:145)

## Missing tests

1. Boot with the companion-less finale save above. Check that the landing is the only visible overlay. Press Start and check that the companion picker is the only visible overlay until a companion is chosen.
2. Drive the real landing sign-in with a progress pull for a different level. Switch the cached account immediately after the pull is accepted, as the existing race test does. On rejection, assert the original level is still active, no loaded-level narration started, and the landing is the only visible overlay. Repeat without the switch and verify the saved level resumes once.
3. On the owner’s keyboard checklist, walk forward and backward through Start, Sign in, and all six form controls. Submit empty boxes to exercise a refusal without a network request. Walk past both ends again and check that ☰ never expands, Jukebox stays hidden, and playback stays stopped. Then use Back and activate Start. [js/cloud.js:309](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/cloud.js:309)

Static review of `0792516...eac1f56`. I did not execute PR code or edit files. GitHub CLI access and the public API were unavailable, so I could not verify the PR body or its owner checklist.

</details>

**My answers:**
1. **High, a restored finale's card paints over the landing — agreed in part.** The landing must be the only
   thing in front while it is up, and a card that boot's first render opens (it runs before the gate) came later
   in the DOM at the same z-index. Fixed in my area: `#landingoverlay` now has z-index 71 (`index.html`), in front
   of every other overlay and still under the garden card (90) and a raised toast (95); the card waits under the
   landing, inert, and is live again once the landing goes. **Declined: deferring the reward card until after the
   companion picker.** That is `renderLevel`'s finale block in `js/level-engine.js` (another worker's area
   today), the state needs a save with no companion on an unfinished finale — the companion is only ever set
   (`pickCompanion`) and entering a finale counts it done at once, so only a hand-made save or one older than
   companions (2026-06-12) has it — and a card over the picker after ▶ Start playing is what an unfixed build
   shows for that save today.
2. **High, a rejected landing sign-in can still switch the level underneath — not fixed here, filed: TUN-154.**
   It is real in principle, but it is `signedInRun`'s ordering in `js/cloud.js` (apply, then check ownership),
   which TUN-128 settled over four rounds; it needs another tab to change the account at that moment, and it
   predates this PR. With this PR the landing stays in front and the page behind it inert, so the player is not
   left with a reachable Studio — but the level and possibly its narration have changed; TUN-154 covers that.
3. **Medium, the tests bypass the first-load gate — agreed, fixed.** `<body>`'s children, the overlays and ☰
   are now the same objects in `<body>` and in the game's id lookups, in place before boot, and every element
   the scripts make is a real one (so the toast keeps `inert`). The tests read what the gate's own
   `showLanding` did. GPT's mutation (the gate sets only `display:flex`) now fails 4 of 6.

**Missing tests:**
1. *Finale save at boot* — added: the card is up and inert under the landing, live after ▶ Start playing; and a
   CSS test that the landing's z-index is above every other overlay's and below the card's and the raised
   toast's. Not added: "the picker is the only visible overlay until a companion is chosen" (the deferral I
   declined, above).
2. *A landing sign-in pulling a different level, rejected after the pull* — not added: TUN-154.
3. *The owner's keyboard walk, forward and back, empty-box refusal, ☰ never expands, Jukebox hidden, playback
   stopped* — added to the owner's checklist (steps 2–4). The empty-box refusal is also in
   `landing-modal.test.mjs`.

**Mutations after the fixes (each caught):** the gate sets only `display:flex` (4 fail); `showLanding` without
the modal (5 fail); the toast not exempt (2 fail); `hideLanding` without the modal (4 fail); no landing z-index
(1 fails).
(The z-index test of this round was a source scan that GPT's round 2 showed could be fooled; it was rewritten
then — see round 2, finding 4.)

### Round 2 (`gpt-6.2-astra`, `ask.sh`, on `e28592f`) — changes requested
<details><summary>GPT's review, verbatim</summary>

## Required changes

1. **High — Resolve the landing sign-in before applying the account’s progress. I reject the TUN-154 deferral.** Start on intro level 0 and sign in to an account saved at level 4. If the cached account changes after `applyProgress()` and before `finish()`, the form reports failure, but level 4 is already active, its progress is in local storage, and its narration can already be playing. The existing race test supplies exactly that ordering. Making the controls inert cannot prevent those effects. TUN-154 records the defect, but the owner’s condition still applies to this PR. [js/cloud.js:230](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/cloud.js:230) · [tests/garden-card.test.mjs:1098](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/tests/garden-card.test.mjs:1098)
2. **High — Discard the guest’s Congratulations card when sign-in resumes a different level.** Boot with the PR’s companion-less `{level: 12, done: 12}` intro save, then use the now-visible Sign in button to resume an account on intro level 0. Boot has already opened Congratulations. The successful pull renders level 0, then `hideLanding()` makes the old card interactive. The player sees “You completed” over the account’s first level, and the card’s Studio button takes the *current* level’s song. This needs no second tab. I accept the narrow decline on changing what **Start playing** does after the landing closes. It does not cover carrying a guest reward across a successful account switch. [js/boot.js:138](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/boot.js:138) · [js/level-engine.js:225](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/level-engine.js:225) · [js/level-engine.js:232](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/level-engine.js:232)
3. **Medium — Exercise a visible Sign in button and assert the actual empty-box refusal.** The revised fixture fixes round‑1 finding 3 for ☰ and Jukebox. Its sign-in test still boots without Cognito, so the game hides `landingSignin` and the test calls its `onclick` directly. It also accepts any nonempty status, including the `Signing in…` text set *before* validation. The test can pass if Sign in is permanently hidden or if empty submission leaves the child staring at `Signing in…`. The review record should also correct its claim that this browser refusal requires a network round trip. [tests/landing-modal.test.mjs:91](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/tests/landing-modal.test.mjs:91) · [js/boot.js:117](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/boot.js:117) · [reviews/TUN-139-inert-landing.md:46](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/reviews/TUN-139-inert-landing.md:46)
4. **Low — Verify the finale’s effective paint order.** Adding the valid rule `#congratsoverlay { z-index: 72; }` puts Congratulations back above the landing. The new test still passes because its selector scan requires `{` immediately after the ID and a digit immediately after `z-index:`. Put this exact restored-finale case on the browser checklist or check the effective styles in a browser. The review record currently credits the source scan with proving more than it does. [tests/landing-modal.test.mjs:143](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/tests/landing-modal.test.mjs:143) · [reviews/TUN-139-inert-landing.md:93](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/reviews/TUN-139-inert-landing.md:93)

The current **71** rule itself has the intended order. `Signing in…` is inside the landing. The raised TUN-135 toast remains visible at 95. Instrument and power cards can wait behind the form without blocking sign-in. The note tip belongs to the grid, and the map tip at 80 is shown by pointer movement on the map, which is inert while the landing is up. I found no landing action that needs either tip or the garden card. [index.html:408](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/index.html:408) · [js/boot.js:134](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/boot.js:134) · [js/home.js:315](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/home.js:315)

## Missing tests

1. Drive the real landing sign-in through the existing account-switch race with a different saved level and narration enabled. On refusal, assert the original active level and local save, zero loaded-level narration, and the landing still in front. Repeat with ownership retained and assert one successful resume.
2. Boot the PR’s finale fixture and successfully sign in to an account on intro level 0. Assert that level 0 is active and the guest’s Congratulations card and its Studio action are gone.
3. Boot with Cognito available and no cached session. Verify Sign in is visible, open the form, submit empty boxes, and assert the exact refusal and zero authentication calls. Keep the forward and backward native Tab walk on the owner’s checklist.
4. In a browser, boot the finale fixture and verify that the pointer reaches both landing buttons. Raising Congratulations to 72 must fail that check.

Static review of `eac1f56..e28592f`. I executed no PR code and edited no files.

</details>

**My answers:**
1. **High, resolve the landing sign-in before applying progress; GPT rejects the TUN-154 deferral — still
   declined here, the owner decides.** Between `signedInRun`'s last ownership check after its await and
   `applyProgress()` nothing awaits, so the account can only change there inside one synchronous step; the
   TUN-128 test fakes it by patching `applyProgress`. It predates this PR and is `js/cloud.js`'s sign-in
   ordering. Two rounds in a row found a High, so this went to the owner as options (2026-11-30, 10:20).
2. **High, a guest's boot Congratulations card survives a successful sign-in to another level — disputed,
   the owner decides.** True for the hand-made save (no companion, an unfinished finale): my round-1 z-index
   keeps that card under the landing, and a successful sign-in then uncovers it over the account's level.
   Normal play can't make that save (the companion is only ever set; entering a finale counts it done at once;
   `finaleQuiet` is set only on the way into the Studio, which is no package). Same report to the owner.
3. **Medium, a visible Sign in and the exact empty-box refusal — agreed, fixed.** New test: the sign-in
   library there with no session stored, so the gate shows the landing with ☁️ Sign in visible; the form
   opens; empty boxes give exactly *"Type your garden name and the four secret words from your card."*, nothing
   sent, ← Back enabled again, the page still inert. The record's "needs a network round trip" is corrected
   (above). Browser, this worktree (`js/boot.js` and `index.html` byte-checked against the server): Tab, Tab,
   Enter, then Tab ×3, Enter on the empty form — the refusal shows on the landing; only the form's six controls
   are reachable before and after; no page errors.
4. **Low, the z-index scan can be fooled — agreed, fixed.** The test now parses every CSS rule in `index.html`
   (spacing, comments and grouped selectors allowed) and fails if any rule naming another overlay sets a
   z-index at or above the landing's. **Not done: the browser check of the restored finale's paint order** —
   staging it needs a hand-made save, and this browser can't write storage or run page code; it stays under
   *Not verified*.

**Missing tests:** (1) not added — finding 1, owner's decision; (2) not added — finding 2, owner's decision;
(3) added (above), and the Tab walk stays on the owner's checklist; (4) not added — needs a hand-made save in a
browser; the CSS test is the stand-in.

**Mutations (each caught):** GPT's `#congratsoverlay { z-index: 72; }` (1 fails); a grouped
`#moverlay, .x { z-index:80 }` (1 fails); ☁️ Sign in always hidden (1 fails); a refusal left as *Signing in…*
(2 fail).
