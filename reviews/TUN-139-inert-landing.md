# TUN-139 — Don't open the Studio underneath the landing screen

Branch `ao/inert-landing/root` · PR #223

## Owner's decisions
1. *Design checkpoint (`needs-owner`) — which way?* — **Option 1: make the page behind the landing screen
   inert while it is up, as the garden card does. No ☰, no Jukebox.** The landing form must stay fully usable
   by keyboard; what the tests can't reach goes on the owner's checklist as keyboard steps. The owner, relayed
   by the orchestrator, 2026-11-30.
2. *GPT's round-2 Highs: (a) keep the mechanism and dispute them, (b) widen this change to fix both here, or
   (c) revert round 1's z-index* — **(b): fix both here.** (1) The sign-in ordering in `js/cloud.js`, so that a
   landing sign-in rejected at the last instant cannot already have switched the level or started its story
   underneath; (2) a guest's Congratulations card is discarded on sign-in, so it cannot come alive over the
   signed-in account's first level. Decision 1 stands: nothing behind the landing can be reached. A change of
   approach, so a design and GPT's design review first. TUN-154 is done here. The owner (D6), relayed by the
   orchestrator, 2026-11-30, 11:20 AM.
3. *Round 3 and the design reviews kept finding Highs in the widening: (a) or (d)?* (*My assessment (12:08)* and
   *Option (d)*, below) — **(d): land the landing fix without the widening.** `js/cloud.js` and its tests are
   `main`'s again; the landing's inert page, its z-index and their tests stay; the sign-in ordering and the
   guest's card go to TUN-154, re-scoped design-first. This replaces decision 2's "TUN-154 is done here". The
   owner (D9), 2026-11-30, 12:36 PM. *(Added by TUN-161, 2026-12-13: round 4 found it missing.)*
4. *Round 4's two Lows (below)* — **merge PR #223 as it is; the two Lows go to a follow-up with no behaviour
   change**, TUN-161. The owner (D14), 2026-11-30, 1:19 PM. *(Added by TUN-161, 2026-12-13.)*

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

## Design, widened scope (Claude) — owner's decision 2

**1. Decide a pull's sign-in before applying it (`signedInRun`, `js/cloud.js`).** Today the pull branch stores
the pulled progress (`Store.set`), applies it (`applyProgress()`: settings, `restoreLastPackage`, `renderLevel`
— which may read the level's story aloud — and `renderQuestHome`), may call `enterPlay()`, and only then calls
`finish()`, which decides the outcome: `owns()` (this run still holds the tab, and the shared session still
names its account), then the panel redraw `renderAuth(status)`, which itself ends the run (`dropSync`) if it
finds the account lost. So a sign-in that `finish()` rejects has already changed the level, the save and
possibly started narration. New order, all in the same synchronous step after the pull's `await`:
`const out=finish("loaded from cloud",{signedIn:true,saved:true}); if(!out.signedIn) return out;` and only then
`keepLocalName` → `Store.set` → `narrateReady` → `applyProgress()` → `enterPlay()` as today, returning `out`. A
rejected sign-in now leaves the game, its save and its sound exactly as they were; a counted one resumes the
level once, as today. `renderAuth(status)` drawing before the apply is safe: it reads the sync state
(`cloudSync`, `cloudResting`, the account), not `progress`. An account change *after* the outcome is decided is
any later change: TUN-128's checks at every later write still refuse it. Covers Home's form, the landing's and
boot's resume (all pull through here); the garden card pushes (`uploadLocal`) and applies nothing.

**2. A card the replaced progress raised is discarded when a pull is applied (`applyProgress`, `js/cloud.js`,
its only caller is the pull above).** Before re-rendering, close the reward cards — the Congratulations card
(`congratsoverlay`) and the power card (`powoverlay`) — and drop what they would release on closing
(`pendingEvolve`, `pendingFamous`; `pendingReveal` is already dropped by `renderLevel`), without their close
handlers' side effects (no Home, no Studio, no evolve). If the account's own level is a finale not yet counted
done, `renderLevel` raises that account's own card afresh — correct. With the landing (z 71, the page inert)
and a guest's boot card under it: the sign-in discards the guest's card, then `hideLanding()` uncovers only
the account's level (or its own card).

**Tests (`tests/landing-modal.test.mjs`, and the TUN-128 race test in `tests/garden-card.test.mjs`).**
- A landing sign-in whose account changes at the last instant — between the accepted pull and the outcome
  (`loadableProgress` wrapped to switch the account), and inside the outcome's own redraw (`renderAuth`
  wrapped to switch it first) — is no sign-in, and leaves the active level, the stored progress, the settings
  and `narrate` calls exactly as before, the landing up and the page inert.
- The same sign-in with ownership kept resumes the pulled level once (one `narrate` of its story, when
  read-aloud is on), the landing goes, the page is given back.
- The finale fixture (no companion, an unfinished finale), then a successful landing sign-in to an account on
  intro level 0: the Congratulations card is gone (display none, its Studio button unreachable), level 0 active.
  And an account whose own save is an unfinished finale gets its own card.
- The TUN-128 round-3 test (`garden-card.test.mjs`) patches `applyProgress` to switch the account *after* the
  apply. Under the new order that switch comes after a counted sign-in, so the test moves its switch to the
  last instant before the outcome (as above) and keeps its assertions — no sign-in, the form and its words
  intact — and adds that nothing was applied.

**Alternatives considered.** Snapshotting the game and rolling back on rejection (heavier, and narration can't
be un-said). Re-checking `owns()` after the apply and undoing (same). Deferring the boot render of a finale
until after the landing (round 1's suggestion; `js/level-engine.js`, another worker's area today, and it would
not cover a card raised before a Home sign-in). Discarding *every* overlay the old progress raised, the
instrument card included (an instrument discovery belongs to the region, and the account's render re-raises its
own; left as a question for the review).

**Risks.** The panel text is drawn before `renderLevel` (one synchronous step; nothing paints between).
`finish()` returning success before the apply means an exception inside `applyProgress` would leave a counted
sign-in with a half-applied game — the same as today, where it would have thrown before `finish()`.

## Design review (`gpt-6.2-astra`, `ask.sh`, on `9a0068d`) — changes requested
<details><summary>GPT's design review, verbatim</summary>

**Changes requested.** Moving `finish()` before `applyProgress()` fixes the two rejection points inside `finish()`. It leaves a later rejection in the real sign-in path, after the account’s level has been stored, rendered, and narrated.

## Findings

1. **High — `signInWith()` can still reject after the proposed commit.** Let A’s landing sign-in load level 4. Hold delivery of `onSignedIn()`’s result, then begin B’s Home sign-in. A resumes, sees `replaced()`, reports failure, and leaves the landing up. Under the proposed order, A has already written level 4 and started its story. The suite already models this exact result-delivery ordering, but its GET returns `null`, so it cannot catch an unwanted level transition. Carry the prepared pull to the continuation that makes the final submission-order decision. Check the submission, run, and cached account there, then apply synchronously while `authBusy` still covers the form’s draw. Keep boot’s run registered until its result is consumed. Preserve the existing rule that a superseded form reports replacement. [js/cloud.js:192](./js/cloud.js#L192) · [js/cloud.js:324](./js/cloud.js#L324) · [tests/garden-card.test.mjs:1058](./tests/garden-card.test.mjs#L1058)

2. **High — An apply error leaves Home saying “loaded from cloud” and destroys the retry form.** A historical GET can return `packages.intro.level: 0.5`. The server returns old rows as stored, `loadableProgress()` accepts that object, and `setPlayScope()` preserves the fraction. Rendering then indexes a nonexistent stage. With the proposed order, `finish()` has already detached Home’s form and drawn success, and `Store.set` has already persisted the bad level. `signInWith()` catches the error and the Home handler writes the failure into the detached form. The landing handler instead keeps the landing over partially applied progress. This is observably worse than the design’s “same as today” assessment. Validate or normalize the fields needed for restoration before touching the live game or store. Route an unusable row through the existing TUN-106 failed-load outcome, with writes disabled. Publish “loaded” only once the load has actually succeeded. [backend/src/progress-api.mjs:25](./backend/src/progress-api.mjs#L25) · [js/cloud.js:39](./js/cloud.js#L39) · [js/play-scope.js:28](./js/play-scope.js#L28) · [js/cloud.js:243](./js/cloud.js#L243) · [js/cloud.js:353](./js/cloud.js#L353)

3. **High — `applyProgress()` misses two successful sign-ins that uncover the guest’s Congratulations card.** Boot the companion-less finale fixture and sign in. A 503 or an unloadable body returns `signedIn:true, saved:false`. An explicit `null` seeds the account from the device and can return `signedIn:true, saved:true`. Neither branch calls `applyProgress()`. Both can make `hideLanding()` release the guest card. Under D6’s wording, discard that pre-existing Congratulations card on a counted **form sign-in**, including these outcomes. On a real replacement, discard it before rendering so the account can raise its own card. Keep a refused sign-in, Start playing, and the garden card’s sign-up upload on their existing paths. [js/cloud.js:224](./js/cloud.js#L224) · [js/cloud.js:234](./js/cloud.js#L234) · [js/boot.js:137](./js/boot.js#L137) · [js/garden-card.js:75](./js/garden-card.js#L75)

4. **Medium — Clearing pending reward variables does not cancel rewards already scheduled.** While a boot pull is outstanding, claim a power card on *River Crossing Song*. Let the account restore that same stage before the 450 ms famous-tune callback. `closePow()` has already copied the ID into its closure. `resetTransient()` clears `pendingFamous`, but the callback still passes `revealFamous()`’s same-stage check and plants and plays the guest’s tune in the restored field. The 350 ms reveal likewise compares a shared catalog stage object, and a dismissed Congratulations card can already have scheduled `playEvolve()` against whichever companion is current 250 ms later. If the design promises to discard outgoing reward effects, cancel those callbacks or check that the progress which earned them is still current. Discard the old effects before the account render can create new ones. [js/level-engine.js:207](./js/level-engine.js#L207) · [js/level-engine.js:226](./js/level-engine.js#L226) · [js/famous.js:301](./js/famous.js#L301)

5. **Medium — The proposed race injection cannot run as written.** `loadableProgress` is a top-level `const`. Assigning a wrapper through the harness invokes a setter that assigns to that constant and throws. Also, the existing successful landing test stubs `signInWith()`, and `cardGame()` normally replaces `onSignedIn()` with an upload stub. Use the real form and sync functions, and drive the switch through the fake account cache at the ownership read being tested. Keep distinct cases for a foreign Home form, where `mayDraw()` skips the redraw, and a submitting form, where the real redraw discovers the loss. [js/cloud.js:39](./js/cloud.js#L39) · [js/cloud.js:212](./js/cloud.js#L212) · [tests/harness.mjs:313](./tests/harness.mjs#L313) · [tests/garden-card.test.mjs:78](./tests/garden-card.test.mjs#L78) · [tests/landing-modal.test.mjs:107](./tests/landing-modal.test.mjs#L107)

6. **Medium — A boot pull can leave an actionable map from the previous progress.** Open Home during boot’s GET and select an unlocked territory. Let the GET return an account for which that territory is locked. `applyProgress()` redraws the quest invitation only. The existing Continue button retains the old package record, and `openPkg()` does not recheck the unlock. Home’s form calls `renderPkgs()` on success, but boot has no form continuation. The design is correct that `renderAuth()` does not read package progress. The stale surface is the adjacent map. Refresh an open map after successful replacement without disturbing a separately mounted sign-in form. This gap already exists on the PR head. [js/cloud.js:175](./js/cloud.js#L175) · [js/boot.js:144](./js/boot.js#L144) · [js/home.js:297](./js/home.js#L297) · [js/home.js:64](./js/home.js#L64)

7. **Low — The rationale for leaving an instrument card up is factually wrong.** Restore First Garden while a kalimba discovery card is open. `ensureInstruments()` refreshes the selector, and `restoreLastPackage()` restores package scope. Neither re-raises a discovery card. The *existing* card keeps its turn, and closing it reads the restored story once. TUN-112 explicitly tests that behavior, along with both companion-picker outcomes. Preserve those rules. Also record the separate quest-finale boundary. Offer can be activated behind Home during sign-in, and restoring package scope can leave that finale’s Studio button without its run. TUN-135 assigned that hand-off to TUN-140. D6 names Congratulations, so blanket dismissal of a quest finale with a typed song name would exceed the decision. [js/playback.js:45](./js/playback.js#L45) · [tests/narration.test.mjs:174](./tests/narration.test.mjs#L174) · [js/quest-shell.js:258](./js/quest-shell.js#L258) · [reviews/TUN-135-signin-song-load.md:266](./reviews/TUN-135-signin-song-load.md#L266)

## Missing tests

- **Late replacement with a real payload.** Extend the held-result test with distinct device, A, and B progress. Before releasing B, assert the original live level, exact stored `mg_progress`, settings, zero A story requests, zero A opening-note bookings after timers fire, and B’s same mounted form and lock. Let B return `null` and inspect its first PUT. Its body must contain the device garden that existed before A’s attempt. A subsequent cloud-write guard cannot undo an earlier local write. [tests/garden-card.test.mjs:1058](./tests/garden-card.test.mjs#L1058) · [js/persistence.js:19](./js/persistence.js#L19)
- **Successful sign-in without a replacement render.** Start each case with the guest finale actually displayed. Cover 503, malformed body, explicit `null`, and authentication refusal. Assert the card, landing, sync state, and PUT count separately. For a replacement that earns its own finale, use a *different package* and assert the displayed package name. Checking `display:flex` alone lets the old card pass. [tests/landing-modal.test.mjs:135](./tests/landing-modal.test.mjs#L135) · [js/level-engine.js:218](./js/level-engine.js#L218)
- **Home failure and boot refresh.** Submit the fractional-level GET through Home’s real form. Assert the device save survives, the panel reports the failed load, and a later local save sends no PUT. Separately, select a territory while boot’s GET is pending, resolve a profile where it is locked, and verify the old Continue action disappears. [js/cloud.js:224](./js/cloud.js#L224) · [js/home.js:307](./js/home.js#L307)
- **Reward timers across the same stage.** Claim the outgoing power card, apply the other profile on the same catalog stage, then advance beyond 450 ms. Assert no guest reveal, field replacement, or playback. Repeat with a queued evolution and a different account companion. [js/level-engine.js:207](./js/level-engine.js#L207)
- **PR #228 compatibility.** I checked its local branch at `151c072`. Its opening logic still distinguishes a deliberate form draw using `authBusy`. Moving apply past `signInWith()`’s `finally` would silently suppress a fresh-window sign-in’s opening. Use a level with an actual call and assert note bookings separately from `narrate()`. A successful landing sign-in gets one opening, a rejected one gets zero, boot remains quiet on reload, and a same-stage opening already heard through Listen stays spent. This ordering fix needs no change to #228’s playback handlers or the classic-script load order. [PR #228 opening logic](../music-garden-79/js/level-engine.js#L34) · [PR #228 Listen handler](../music-garden-79/js/playback.js#L374) · [js/cloud.js:329](./js/cloud.js#L329)

This was a static review of PR #223 at `9a0068d` and the local TUN-132 branch. I ran no repository commands, game code, or tests and edited no files. Native Tab order, paint order, and audible playback remain owner playtest checks.

</details>

**My answers, and the design as amended:**
1. **High, `signInWith()` can still reject after the commit — agreed.** For a form's sign-in the pull is no
   longer applied inside `signedInRun`: the run returns its counted outcome with the prepared application, and
   `signInWith` applies it only after its own last decision (`replaced()`, `r.signedIn`), then re-checks
   ownership in the same synchronous step, inside its `try` — so `authBusy` still covers the draw (PR #228's
   opening rule) and a superseded form still reports *replaced*. Boot's resume has no later decision: it
   applies inside the run, as today. (For the landing the replacing sign-in can't come from the page — it is
   inert — but Home's form shares the path, and the fix is the same.)
2. **High, an apply error after the success draw — agreed in part.** The order is now decide → apply → draw:
   the panel's "loaded from cloud" is drawn only after the apply, so an error in it leaves the form and its
   words as today, and the sign-in reports the usual failure. The ownership test that the draw itself makes is
   the same one decided just before, in the same synchronous step; if it ever failed after the apply, the
   sign-in has already counted and the tab's sync is dropped, as for any later change. **Declined: validating
   the pulled row's fields** (a historic fractional level) — it predates this PR and is the load's validation
   (TUN-106's area), not the landing; filed: TUN-159.
3. **High, sign-ins that count without replacing the progress — agreed.** The guest's Congratulations card is
   discarded on every counted form sign-in (`signInWith`, after its last decision, before any apply) — a 503,
   an unloadable body and an empty account included; then the apply may raise the account's own card. A
   refused sign-in, ▶ Start playing and the garden card's sign-up upload keep their paths.
4. **Medium, reward callbacks already scheduled — declined here, filed to Backlog.** They need a power card
   claimed while boot's resume is loading: no landing (boot resumes only with a session), and not the card D6
   names; filed: TUN-158. Only what the discarded Congratulations card would release (`pendingEvolve`) is dropped.
5. **Medium, the race injection can't run as written — agreed.** The tests drive the real forms and sync
   functions and switch the account through the fake session store at the read under test.
6. **Medium, a boot pull leaves an actionable map — declined here, filed: TUN-158** with finding 4: boot's
   resume, no landing, and it predates this PR.
7. **Low, the instrument-card rationale — agreed.** Corrected: the discard is the Congratulations card only.
   The instrument card keeps its TUN-112 turn, and the quest finale its TUN-140 boundary.

**Missing tests — planned:** late replacement with distinct device, A and B progress (the original level, the
exact stored save, no story, B's form; B's empty-account push carries the device garden); successful sign-ins
without a replacement (503, unloadable, empty account) and a refused one, each starting from the guest finale on
screen, the card's state asserted separately; a replacement that earns its own finale in a *different* package,
its name asserted; a landing sign-in that applies once, with one story read and the opening counted. Not
planned: the Home fractional-level case and the boot map refresh (declined, filed), the same-stage reward
timers (declined, filed).

## Build, widened scope
- `js/cloud.js`: `signedInRun`'s load is applied by a form's sign-in only once it counts (`load(before)`, run by
  `signInWith` after `replaced()` and `r.signedIn`, ownership checked again in the same step); boot's resume
  applies in the run as before. Decide → apply → draw. `discardCongrats()` runs on every counted form sign-in,
  before any apply.
- `tests/garden-card.test.mjs`: the TUN-128 round-3 test moves its account switch to the new last instant (after
  the sync run returns, before `signInWith` applies) and now also asserts nothing was applied, stored or read
  aloud; it fails on the old `js/cloud.js`.
- `tests/landing-modal.test.mjs`: 8 new tests (a counted sign-in; a replaced one with B's push; the guest card on
  a load, a 503, an unreadable body, an empty account; kept on a refusal; the account's own finale card).
- **Mutations (each caught, across `landing-modal` and `garden-card`):** the old `js/cloud.js` (6 fail); no
  discard without a load (3); no discard before a load (1); forms apply inside the run (3); no ownership
  re-check at the apply (1).
- 433/433 across the related suites. Not reachable by hand: a sign-in replaced or switched at the last instant
  (it needs two sign-ins or another tab inside one step) and the hand-made finale save — the tests above cover
  them. A successful sign-in can only be tried on production.

### Round 3 (`gpt-6.2-astra`, `ask.sh`, on `9da47b0`) — changes requested; stopped for the owner
<details><summary>GPT's review, verbatim</summary>

## Required changes

1. **High — A superseded form can overwrite the account it never resumed.** Use the PR’s held-result ordering. The device is on level 0, A’s GET returns level 4, and B starts signing in before A consumes the result. At that point `cloudSync` is already `"ready"` and `onSignedIn()` has cleared `_syncRunOut`. B therefore leaves A’s writer active. If B’s credentials are refused while A remains cached, A reports *replaced* and level 0 stays active. The next ordinary device save can PUT level 0 over A’s level 4. Keep a prepared form load in flight and unwritable until the form accepts it. The new test lets B succeed before releasing A, which hides this failure. [js/cloud.js:196](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/cloud.js:196) · [js/cloud.js:226](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/cloud.js:226) · [js/cloud.js:328](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/cloud.js:328) · [tests/landing-modal.test.mjs:224](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/tests/landing-modal.test.mjs:224)

2. **High — A refused landing sign-in can still store, render, and narrate the load. I reject the TUN-159 deferral for fields needed to restore the game.** Start with the guest finale card up. Return a historical Question & Answer level 6/9 save with read-aloud enabled and `metRegions: {}`. The GET serves historical rows as stored. The client accepts this one, discards the guest card, writes `mg_progress`, renders the account’s stage, requests its story, and schedules its opening. Then `greetRegionFriend()` calls `.includes()` on the object and throws. `signInWith()` returns failure and the landing stays up over the account’s level. The previously reported fractional intro level also still poisons the local save. Moving the success message after the draw fixes neither failure. Restoration-critical fields must be checked before the first live change. [backend/src/progress-api.mjs:25](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/backend/src/progress-api.mjs:25) · [js/cloud.js:242](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/cloud.js:242) · [js/level-engine.js:125](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/level-engine.js:125) · [js/level-engine.js:322](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/level-engine.js:322) · [js/cloud.js:345](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/cloud.js:345)

3. **High — Home puts back a retry form and then clears its passphrase as a success.** Submit Home’s form with a valid level-4 GET. Let the final `renderAuth("loaded from cloud")` be the first read to see another account, exactly as the existing TUN-128 test does for a 503. `finish()` drops sync, reattaches the submitting form, and returns `NO`. The new load callback ignores that result and returns `true`. Home consequently clears the passphrase and leaves the mounted form saying `Signing in…`, with sync off and level 4 already applied. Preserve one consistent outcome across the ownership decision, the draw, and the submit handler. Simply propagating `NO` after applying would reopen the round-2 defect. [js/cloud.js:215](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/cloud.js:215) · [js/cloud.js:242](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/cloud.js:242) · [js/cloud.js:372](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/cloud.js:372) · [tests/garden-card.test.mjs:996](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/tests/garden-card.test.mjs:996)

4. **Medium — Sign-ins without a prepared load skip the final account check.** Boot the guest finale, return a 503, and sign out in another tab after `onSignedIn()` resolves but before `signInWith()` consumes its result. No newer submission has started in this tab, so `replaced()` is false. The bare `signedIn:true` goes straight to `discardCongrats()`. The landing closes and the guest loses the card even though the cached session is gone. An unreadable body or a completed empty-account seed takes the same path. Check ownership at the form’s decision for these outcomes too. [js/cloud.js:225](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/cloud.js:225) · [js/cloud.js:250](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/cloud.js:250) · [js/cloud.js:343](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/js/cloud.js:343)

## Missing tests

1. Hold A’s valid level-4 result, submit B’s real Home form, and refuse B’s credentials while A remains cached. Release A, make an ordinary settings save, and advance past the push debounce. Assert zero PUTs to A, sync off, and the device garden intact. In the B-succeeds variant, compare the exact stored device save before B proceeds and B’s entire first PUT body with `cloudCopy(device)`. The current assertions would accept `{}` as B’s payload. [tests/landing-modal.test.mjs:221](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/tests/landing-modal.test.mjs:221)
2. Drive the fractional-level and malformed-`metRegions` rows through the real form. Assert the failed-load outcome, unchanged device save, level and settings, zero account narration and opening notes after timers fire, and no PUT on a later save. Assert the guest card separately according to whether the form counted the authentication.
3. Repeat the existing Home final-redraw loss test with a **200 and valid progress**. Check the mounted form’s identity, both values, message, enabled controls, sync state, and active level. A restored form with an empty password and `Signing in…` must fail. [tests/garden-card.test.mjs:999](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/tests/garden-card.test.mjs:999)
4. Hold each no-load result after the real sync function returns, then clear the cached session before delivery. Assert that the landing retains its words, the guest finale stays up and inert, and sync ends. For the corresponding owned results, assert zero PUTs for 503 and unreadable data, and exactly one seed PUT for `null`.
5. On the late-replacement path, use a stage with an opening and advance the audio timer past 350 ms. Assert zero booked notes for A independently of the narration count. The existing slow successful landing test already checks one complete opening on a running clock. [tests/landing-modal.test.mjs:230](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/tests/landing-modal.test.mjs:230) · [tests/opening-melody.test.mjs:654](C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-77/tests/opening-melody.test.mjs:654)

Boot still applies its pull inside its run. The garden card still consumes `{signedIn, saved}` on its upload path. The form applies inside the `authBusy` window used by PR #228 at local head `50c6811`. I accept the TUN-158 deferrals for boot’s stale map and previously scheduled rewards, and the existing **Start playing** decision.

Static review of `e77c01d...9da47b0`. I executed no PR code or tests and edited no files.

</details>

**Not patched:** a High again after the change of approach, so by the day's rule this goes to the owner with no
further patching (2026-11-30, 11:45). My assessment, sent with options (a) READY as is, (b) harden findings 1, 3
and 4 here and run round 4 as the last [recommended], (c) also validate restore-critical fields here (TUN-159),
(d) revert the widening:
1. **High, a superseded form leaves its run's writer on — agreed it is a real inconsistency** this PR's deferral
   introduced (an unapplied load leaves `cloudOn` set); the window it needs (between `onSignedIn` returning and
   `signInWith` continuing) is microtasks only, so a newer sign-in can't start there in a browser — but the fix
   is small: drop the run's sync whenever its prepared load isn't applied.
2. **High, malformed historic rows — still the TUN-159 decline**; GPT rejects it. It predates this PR; fixing it
   is the load's validation of every restore-critical field.
3. **High, Home's final redraw loss after the apply — agreed, small**; needs one consistent outcome across the
   decision, the draw and the form. Same microtask-only window.
4. **Medium, no-load outcomes skip the final ownership check — agreed, small.**

## Design 2 (Claude) — closing round 3's findings, for the owner's decision D9 (not built)

Two separable parts. Nothing here is implemented; the owner decides (b) Part A only, or (c) Parts A and B.

### Part A — one outcome for a form's sign-in (round-3 findings 1, 3, 4). Size: **S**.
The cause of all three: since the widening, `signedInRun` hands a form's *load* back for the form to apply, but
its other counted outcomes (a resting cloud, an unreadable body, an empty account seeded by a push) are still
drawn inside the run, and a result the form never accepts leaves the run's writer on. One mechanism replaces both:
- **Every counted outcome of a form's run comes back unapplied and undrawn**, as `{ signedIn, saved,
  accept(before), drop() }` (a `forForm` helper in `signedInRun`). Boot's resume and the garden card's upload
  (no form) keep drawing and applying inside the run, unchanged.
- **`accept(before)`** — run by `signInWith` after its last decision (`replaced()`, `r.signedIn`), inside its
  `try` (so `authBusy` still covers it, as PR #228 needs): checks ownership once more; if lost → `loseSync()`,
  returns false (not a sign-in, nothing applied or drawn, the form and its words stay). Otherwise: **no load** →
  draw (`finish`, which may still put the form back if the redraw finds the account lost — nothing was applied,
  so "not a sign-in" stays true) and only then `before()` (`discardCongrats`); **a load** → `before()`, store,
  apply, then draw with `counted`: a loss found by that draw is a later change — the sync ends and the panel
  shows it, the form is **not** put back, and the sign-in returns ok (finding 3: one outcome across the decision,
  the draw and the submit handler).
- **`drop()`** — run by `signInWith` on every way out that doesn't accept (`replaced()`, an exception): if the run
  is still the tab's, `loseSync()`, so an older sign-in never stays a writer for a garden it didn't put on screen
  (finding 1). (Its window — between `onSignedIn` returning and `signInWith` continuing — is microtasks only in a
  browser, but the state must be consistent whatever the timing.)
- Seeding an empty account (a PUT inside the run) still happens before the form's decision, as today; finding 1's
  test pins that B's seed carries exactly this device's garden.
- **Tests** (GPT's round-3 missing tests 1, 3, 4, 5): (1) A held, B's real Home sign-in **refused** while A stays
  cached → A says *replaced*, then an ordinary save past the push debounce → zero PUTs, sync off, the device
  garden intact; the B-succeeds variant compares B's whole first PUT body with `cloudCopy(device)`. (3) Home's
  form, a valid 200 load, the final redraw the first read to see another account → the mounted form's identity,
  values, message and enabled controls checked; the level applied, sync off, no form put back with an empty
  passphrase and *Signing in…*. (4) Each no-load result (503, unreadable, empty) held after the run returns, the
  session cleared before delivery → the landing keeps its words, the guest card stays up and inert, sync ends;
  with ownership kept: zero PUTs for 503 and unreadable, exactly one seed PUT for an empty account. (5) The late
  replacement on a stage with an opening, the audio clock advanced past 350 ms → zero notes booked for A.
- Mutations to run: accept without the ownership check; drop not called on `replaced()`; the counted draw
  putting the form back; no-load outcomes drawn inside the run.

### Part B — a pulled garden that can't be restored is never half-applied (round-3 finding 2). Size: **M**.
- **The defect** (predates this PR; TUN-159): the cloud returns old rows as stored. `loadableProgress` checks only
  the shape. Some fields, if odd, make the restore throw partway — after `Store.set` and part of the render, and
  possibly the story's first words: e.g. a level that isn't a whole number (`setPlayScope` clamps the range but
  not the fraction, so `stages[0.5]` is undefined), or `metRegions` that isn't an array (`greetRegionFriend`
  calls `.includes`).
- **Approach:** one pure function at the load boundary, `restorableCopy(cloud)`, run before the outcome is
  decided: it walks the fields the restore reads — `packages.*.level / done / maxLevel / completed`, `current`,
  `metRegions`, `instruments`, `colors`, `companion.type`, `settings.voice / tempo / mix / speak / click` — and
  makes each one the restore can't use into what a fresh garden would have, leaving everything else as stored.
  A garden whose shape is unusable (`loadableProgress` false) stays TUN-106's failed load.
- **Owner's question — refuse or normalise?** TUN-159 (filed by me) says "prefer refusing". Refusing keeps the
  cloud copy untouched but locks that player out of their cloud garden on every device (the panel says the cloud
  is resting, forever) until someone repairs the row. Normalising lets them in at once and repairs the row on the
  next save, changing only fields that could not have worked. **My recommendation: normalise** (round a level
  down, an odd list to empty, an odd setting to the default), and log once to the console.
- **Size M, not S:** the field audit has to be complete (every reader of `progress.*` on the restore path,
  `js/play-scope.js`, `js/level-engine.js`, `js/playback.js`, `js/persistence.js`), and each rule needs a test.
- **Tests** (GPT's round-3 missing test 2): the fractional level and the `metRegions: {}` rows, each through the
  real landing form and Home's form: the load restores (normalised) with no exception, the story read once; and a
  table test of `restorableCopy` over every field it touches, including that well-formed gardens pass unchanged
  (deep-equal) — the guard against locking anyone out.

### Estimates (if the owner answers at 12:45)
- **(b) Part A only:** build and tests about 45 minutes, round 4 about 15 → **READY about 2:00 PM**, i.e. the 3:30
  window, not 1:45. GPT's High 2 stays open, and GPT has rejected its deferral, so round 4 will not be clean.
- **(c) Parts A and B:** about 2 hours more with round 4 → **READY about 3:15 PM**, for the 3:30 window, if round 4
  is clean; otherwise GPT DONE at round 4 and the owner decides.

### Design review of Design 2 (`gpt-6.2-astra`, `ask.sh`, working tree on `2febf43`) — changes requested (both parts)
<details><summary>GPT's design review, verbatim</summary>

**Part A — changes requested. Part B — changes requested.** Part A closes round-3 finding 4 for the local game if every no-load result reaches the final ownership check. It still grants write permission too early and changes Home’s established outcome on a valid load. Part B can fix both reported malformed rows, but its field list and its account of when repairs reach the cloud are incomplete.

## Findings

1. **High · Part A — A can overwrite its cloud garden before `drop()` gets control.** Hold A’s level-4 result while the device is still on level 0. Make an ordinary settings save and let the 900 ms debounce expire **while A is held**. The design leaves `cloudSync` ready, so the PUT can carry level 0 to A. Releasing A, reporting replacement, and turning sync off cannot recover level 4. The proposed test saves only *after* release, so cleanup alone passes it. Keep a prepared form load registered as in flight and unwritable until acceptance. A newer submission must revoke it when that submission starts, even if its credentials later fail. Cleanup also needs to belong to the run independently of the returned object, since a rejected handoff gives `signInWith()` no `r.drop()` to call. [Design 2:369](reviews/TUN-139-inert-landing.md#L369) · [js/cloud.js:116](js/cloud.js#L116) · [js/cloud.js:196](js/cloud.js#L196) · [js/cloud.js:226](js/cloud.js#L226) · [existing throwing handoff:1064](tests/garden-card.test.mjs#L1064)

2. **High · Part A — The counted redraw fixes the blank retry form by taking the retry away.** Give Home a valid 200, then let its final `renderAuth()` be the first read to see another account. Design 2 deliberately applies the level, ends sync, removes the form, and clears its password. That is internally consistent, but TUN-128 explicitly included the **loaded-progress** branch in its rule that loss discovered by the final redraw preserves the submitting form and returns failure. The proposed 200 test would bless a change to that rule. Put the panel’s ownership decision before `discardCongrats`, `Store.set`, and the level draw. Preserve the exact mounted form on loss. Publish “loaded” after successful application, without making publication a second sign-in decision. Keep the ownership check when a foreign Home form prevents a panel redraw. A subsequent independent redraw can still end an accepted run. [Design 2:365](reviews/TUN-139-inert-landing.md#L365) · [TUN-128:418](reviews/TUN-128-tab-account-sync.md#L418) · [js/cloud.js:213](js/cloud.js#L213) · [js/cloud.js:257](js/cloud.js#L257) · [Home submit:369](js/cloud.js#L369)

3. **Medium · Part A — An uncounted sign-in can still store the guest garden remotely.** Return explicit `null`, let the seed PUT succeed, and clear the cached session before the form receives the result. The proposed final check correctly keeps the landing, its words, and the inert guest card. The account nevertheless contains the device garden. This is a pre-existing behavior that Design 2 explicitly retains. If the guarantee includes cloud storage, the form must accept before authorizing the seed, with the send still bound to that account. If the guarantee covers local restoration only, record the seed as an exception. Also recheck save freshness at publication. A held seed result can otherwise say “saved to cloud” after a newer local save has made that statement false. [Design 2:373](reviews/TUN-139-inert-landing.md#L373) · [js/cloud.js:124](js/cloud.js#L124) · [js/cloud.js:243](js/cloud.js#L243) · [js/cloud.js:258](js/cloud.js#L258)

4. **High · Part B — The restore contract omits package containers and readers beyond the level draw.** A historical `packages.intro: []` passes the outer shape check. `pkgProg()` returns that array, `savePackageProgress()` assigns named fields to it, and JSON serialization drops those fields. The level can render and narrate once while its stored package is still `[]`. A catalog lookup also needs an *own*, playable package ID. An inherited property name can pass `PACKAGES[current]` without providing stages. Specify accepted record shapes and catalog membership before applying anything. Include `loadScopeToolbox()` and its existing `isToolShape()` filtering, `applyMix()` and its individual numeric gains, `renderQuestHome()` and its completion reads, and the post-submit `renderPkgs()` map draw. The landing clears the password and calls that last reader **before** hiding itself. `updateTitle()` also reads a name, but `keepLocalName()` supplies it from the device, so it does not justify accepting a cloud name. [Design 2:393](reviews/TUN-139-inert-landing.md#L393) · [js/persistence.js:8](js/persistence.js#L8) · [js/persistence.js:59](js/persistence.js#L59) · [js/play-scope.js:87](js/play-scope.js#L87) · [js/audio.js:5](js/audio.js#L5) · [js/home.js:25](js/home.js#L25) · [js/home.js:220](js/home.js#L220) · [js/boot.js:140](js/boot.js#L140)

5. **High · Part B — “Odd list to empty” can erase earned instruments on a recoverable save.** Take a pre-reveal garden with a visited later region, intro progress, a saved `pluck` voice, and a missing or malformed `instruments` field. `ensureInstruments()` already reconstructs unlocks from those records and maps `pluck` to guitar. Supplying `[]` skips that migration and adds only the music box. The next progress write can persist the loss. Preserve the migration trigger or derive exactly the same set. Specify separate rules for absent, supported historical, and unusable values. A modern well-formed fixture passing deep equality proves none of those distinctions. [Design 2:401](reviews/TUN-139-inert-landing.md#L401) · [js/playback.js:12](js/playback.js#L12) · [js/playback.js:45](js/playback.js#L45)

6. **Medium · Part B — The owner is being offered the wrong persistence tradeoff.** A repaired level is saved by `renderLevel()` itself. With the writer ready, that commit schedules a whole-row PUT about 900 ms later, even if the child touches nothing. Conversely, a row with a repairable level and a preserved unknown top-level field can render successfully, then have every PUT refused by `checkProgress()`. “Repairs the row on the next save” promises both less immediate replacement and more reliable repair than the code provides. Refusal under TUN-106 still counts owned authentication, allows device play, and disables progress writes for that visit. Present the owner with those actual outcomes. Specify whether automatic whole-row replacement is authorized and what happens when a locally restorable row cannot be uploaded. [Design 2:398](reviews/TUN-139-inert-landing.md#L398) · [js/level-engine.js:92](js/level-engine.js#L92) · [js/persistence.js:19](js/persistence.js#L19) · [js/cloud.js:129](js/cloud.js#L129) · [backend/src/progress-api.mjs:25](backend/src/progress-api.mjs#L25) · [backend/src/validate.mjs:185](backend/src/validate.mjs#L185)

For normal counted paths, the proposed Congratulations ordering is sound. Discarding before a replacement render lets the account earn its own card. Discarding after an accepted no-load outcome removes the guest card. A restore exception after the discard still defeats that distinction, which is why Part A alone cannot satisfy D6. Boot can keep applying inside its run, and the garden card can keep consuming `{signedIn, saved}`. Synchronous form application inside `signInWith()`’s `try` preserves #228’s `authBusy` window. [js/cloud.js:314](js/cloud.js#L314) · [js/boot.js:146](js/boot.js#L146) · [js/garden-card.js:75](js/garden-card.js#L75) · [js/level-engine.js:28](js/level-engine.js#L28)

## Missing tests

1. **Test the writer on both sides of delivery.** Hold A’s valid result. Save and advance past 900 ms before releasing it. Repeat with B’s real Home credentials refused while A remains cached, and with delivery throwing before A receives its result. Assert zero A PUTs, the expected device changes only, and sync off after rejection. In the B-success case, compare the exact stored device save **before B proceeds**, compare B’s entire first PUT body with the independently captured `cloudCopy(device)`, then prove B can still save after A’s cleanup. [tests/landing-modal.test.mjs:218](tests/landing-modal.test.mjs#L218) · [tests/garden-card.test.mjs:1058](tests/garden-card.test.mjs#L1058)

2. **Make the Home 200 test distinguish the two product outcomes.** If TUN-128 stands, assert the same form is attached to `authbox`, both original values survive, the retry message and enabled buttons are correct, the device level and exact save survive, and sync is off. If the owner changes the rule, assert the guest panel is mounted, the old form is detached, the loaded level is active, and no queued PUT escapes. “No form put back with an empty passphrase and *Signing in…*” accepts too many broken states. [Design 2:377](reviews/TUN-139-inert-landing.md#L377) · [tests/garden-card.test.mjs:996](tests/garden-card.test.mjs#L996)

3. **Observe no-load results before delivery.** For 503, unreadable data, and `null`, record auth-panel draws while the result is held. Final landing and card assertions can pass after a premature redraw. Change the cache by both sign-out and same-name/different-sub replacement. For owned failed loads, make a later ordinary save, advance the debounce, and assert zero PUTs. For `null`, assert the exact seed count and body under the owner’s chosen timing, including a newer save before publication. [Design 2:380](reviews/TUN-139-inert-landing.md#L380) · [js/cloud.js:63](js/cloud.js#L63)

4. **Test restore outcomes through persistence and publication.** For normalization, use a distinctive account garden. Assert the exact corrected level, retained package progress, toolbox, instrument unlocks, settings, story identity, stored record, card identity, and eventual PUT body. A fallback that loads a fresh intro garden can narrate once and pass the proposed integration assertion. Exercise the map’s progress reads, which the landing tests currently stub out. Include a legacy migration, a non-record package, and a row that restores but fails PUT validation. For refusal, drive both forms and boot through the failed-load branch. Assert unchanged device progress and settings, zero account story or opening, and zero later PUTs. Assert the guest card separately according to whether authentication counted. [Design 2:405](reviews/TUN-139-inert-landing.md#L405) · [tests/landing-modal.test.mjs:201](tests/landing-modal.test.mjs#L201) · [tests/landing-modal.test.mjs:240](tests/landing-modal.test.mjs#L240)

5. **Make zero opening notes a meaningful assertion.** Use an account stage with a known call and a running clock. Keep Home closed when the timer fires, or leave Home and advance a fresh 350 ms. Otherwise Home can hold a wrongly scheduled opening and the zero-note assertion passes. Count actual note bookings independently of narration and retain the slow successful landing case as the positive control. [js/level-engine.js:35](js/level-engine.js#L35) · [tests/opening-melody.test.mjs:654](tests/opening-melody.test.mjs#L654)

**Sizing.** I would size Part A **M** with the run lifetime, writer gate, and Home contract included. Part B is **M** for preflight refusal with existing migrations preserved. The proposed normalization and automatic cloud repair need defined field rules and a verified write-back policy before the 3:15 readiness estimate is credible. This was a static design review of the working tree. I ran no game code, commands, or tests and edited no files. [Design estimates:410](reviews/TUN-139-inert-landing.md#L410)

## Questions only the owner can answer

1. Should a valid 200 lose Home’s retry form when the final panel redraw first discovers account loss? TUN-128 says to preserve it. Design 2 changes that decision for successful pulls.
2. May a landing sign-in that ultimately reports failure seed an empty cloud account with the device garden? D6 settles the local level and guest card. Design 2 retains a remote write before that decision.
3. For a damaged historical row, should Tune Garden preserve the cloud original and use device progress for this visit, or apply specified repairs and automatically replace the cloud row? If automatic repair is authorized, which earned progress may be discarded when it cannot be reconstructed?

</details>

**My answers (for the owner's D9; nothing built):**
1. **High, Part A, the writer is open while a form's result is held — agreed.** Part A gains a writer gate: a
   form's prepared load stays registered as the tab's run in flight (`_syncRunOut`) and unwritable (`cloudSync`
   not ready) until `accept`; a newer submission revokes it when it starts; cleanup belongs to the run, not the
   returned object.
2. **High, Part A, the counted redraw takes Home's retry away — agreed.** TUN-128's rule stands: the panel's
   ownership decision moves before the discard, the store and the render (a loss there keeps the mounted form,
   its words, and fails); after the apply, "loaded" is published without being a second decision. GPT's owner
   question 1 then needs no answer: the rule is kept.
3. **Medium, Part A, an empty account is seeded before the form decides — the owner's question 2.** It predates
   this PR (the seed is the account's own first save). My recommendation: record it as an exception, and recheck
   the save's freshness before saying "saved to cloud".
4. **High, Part B, the field list is incomplete — agreed** (package records that aren't objects, own catalog IDs,
   the toolbox, the mix gains, the quest card, the map after a landing sign-in).
5. **High, Part B, an odd `instruments` must not become `[]` — agreed:** absent or unusable stays absent, so the
   existing migration rebuilds it.
6. **Medium, Part B, the owner's trade-off was framed wrongly — agreed.** A repaired level is saved by the render
   at once and uploaded about 900 ms later; a row the backend's `checkProgress` refuses can't be repaired by
   upload at all. **I change my recommendation to refusing** (TUN-106's failed load: the account counts, the child
   plays this device's garden, writes are off for the visit), with migrations preserved.

**Sizes and estimates, revised:** Part A **M** (agreed with GPT). Part B **M** (refusal). If the owner answers at
12:45: (b) Part A → READY about 2:45 PM, for the 3:30 window; round 4 will still report finding 2 (Part B) open.
(c) Parts A and B → about 5:00 PM at the earliest — not credible for today's windows; Part B is better as TUN-159.

### Part A, revised after GPT's review (A1, A2, A3) — design only, not built
**The rule:** a form's sign-in run prepares its outcome but neither writes, stores, applies, draws nor reads aloud
anything until the form (`signInWith`) accepts it after its own last check; one that is never accepted ends with
the run.
- **A1 — the run stays in flight and unwritable until accepted.** For a form's run, `signedInRun` leaves
  `cloudSync` at `"loading"` (every cloud write — `scheduleCloud`, `cloudPush` — requires `"ready"`) and returns
  `{ signedIn, saved, accept(before) }`. `onSignedIn` keeps the run registered as the tab's run in flight
  (`_syncRunOut`) instead of clearing it when the run returns; `accept` and the run's own end clear it. So:
  (i) a save made while the result is undelivered sends nothing; (ii) a newer sign-in revokes it **when it
  starts** — `signInWith`'s existing `if(_syncRunOut && _syncRunOut===_cloudRun) dropSync()` — even if that
  newer sign-in is then refused; (iii) cleanup belongs to the run, not to the returned object: `signInWith`'s
  `replaced()` exit and its `catch` (a hand-off that threw before the form got `r`) both end the tab's run in
  flight if it is still this sign-in's (`dropSync` when `_syncRunOut===_cloudRun` and it was this submission's).
- **A2 — decide before anything changes; publish after.** `accept(before)`: (1) the decision —
  `run===_cloudRun && accountIs(who,sub)`, made whether or not a foreign Home form stops the panel being drawn;
  on a loss: `loseSync()`, return false, **nothing drawn, the mounted form and its words kept** (TUN-128's rule,
  unchanged, for the loaded branch too); (2) then `before()` (`discardCongrats`), then for a load `Store.set`,
  the apply and `enterPlay` as today; (3) `cloudSync="ready"`; (4) publication — `renderAuth(status)` when the
  panel may be drawn. Publication is not a second decision: a loss it finds (only possible if the apply itself
  changed the shared session) ends the sync like any later change, and the sign-in has counted. No-load outcomes
  (a resting cloud, an unreadable body) take steps (1), (2), (4), with `cloudSync` as the run set it.
- **A3 — an empty account (`GET` answers null). Written both ways; the owner's Q2 decides.**
  - **A3-keep (seed as a recorded exception):** the run seeds the account with this device's garden (the PUT)
    before the form decides, as today, and returns the outcome for `accept`. A sign-in that then isn't accepted
    leaves that account holding this device's garden as its first save — recorded in `DESIGN.md` §11b as the
    one write a not-counted sign-in may have made. At publication, "saved to cloud" only if no newer save was
    queued since the seed (`_pushSeq===push`, rechecked at `accept`).
  - **A3-accept-first:** the run returns `{ seed:true }` without pushing; `accept` decides (1), discards (2), sets
    `"ready"` (3), then **awaits** the seed push inside `signInWith`'s `try` (`authBusy` up), rechecks
    `owns()` and `_pushSeq===push` after it, and publishes "saved to cloud" or the resting text. The sign-in has
    counted at (1); a push that fails or finds the account gone is the cloud resting or a later change, not a
    refusal. Cost: the form's success arrives one network round trip later, as today's does.
  - My recommendation: **A3-keep** (it is that account's own first save, and the code stays as it is).
- **Tests** (GPT's missing tests 1, 2, 3 and 5 for Part A):
  (1) The writer on both sides of delivery: A's valid result held; a save, then the clock past 900 ms **before**
  release → zero PUTs for A; repeat with B's real Home credentials refused while A stays cached, and with the
  hand-off throwing → zero A PUTs, sync off; B-succeeds: the stored device save captured before B proceeds, B's
  whole first PUT body deep-equal to `cloudCopy(device)`, and B can still save afterwards.
  (2) Home's valid 200 with the decision finding the account lost: the same form object still in `authbox`, both
  values, the retry message, its buttons enabled, the device level and exact save, sync off.
  (3) No-load results held: auth-panel draws counted while held (zero); the cache changed by a sign-out and by a
  same-name/different-sub account; owned failed loads then a later save past the debounce → zero PUTs; null →
  the seed count and body under the chosen A3, including a newer save before publication.
  (5) Zero opening notes for A on a stage with a known call, a running clock, Home closed, with the slow
  successful landing case as the positive control.
- **Size M.** Estimate if the owner answers at 12:45: READY about 2:45 PM (A3-keep) or about 3:00 PM
  (A3-accept-first), for the 3:30 window.

### Re-check of the revised Part A (`gpt-6.2-astra`, `ask.sh`, working tree on `2febf43`) — changes requested (both A3 variants)
<details><summary>GPT's re-check, verbatim</summary>

**PART A — CHANGES REQUESTED for both A3 variants.** A1 closes the original overwrite for a held, valid GET. The revised design also puts the guest Congratulations discard on the correct side of the ownership decision and before the account can raise its own card. The following failures remain.

1. **High — A3-keep cannot enforce its one-PUT exception with the existing writer.** `cloudPush()` refuses to seed while `cloudSync` is `"loading"`. Setting it to `"ready"` for the seed also enables ordinary saves. Hold the seed response, change a setting, and advance 900 ms. A second PUT can reach the account before the form accepts. Closing the gate immediately after the seed still leaves a freshness bug: `scheduleCloud()` returns before incrementing `_pushSeq` while the gate is closed, so a later device save can go undetected and the panel can falsely say “saved to cloud.” Give the seed a single run- and account-bound send while the ordinary writer stays closed. Track device commits independently of queued PUTs, and queue any newer device progress once the form accepts. [Revised design:506](reviews/TUN-139-inert-landing.md#L506) · [js/cloud.js:116](js/cloud.js#L116) · [js/cloud.js:129](js/cloud.js#L129)

2. **High — A2 still calls the ownership-checking redraw after discarding the card.** The existing Home 503 test switches accounts on entry to the final `renderAuth()`. Under the proposed steps, acceptance succeeds, `discardCongrats()` runs, then `renderAuth()` detaches the form and discovers the loss. Home receives success and clears the password. This case involves **no apply at all**. Another tab can also change the shared cache between reads. Move the panel’s validating read into the pre-discard decision, including when a foreign form suppresses drawing. Publish the accepted status from that decision without calling the account-validating redraw again. Keep independent Home redraws able to revoke sync. [Revised design:497](reviews/TUN-139-inert-landing.md#L497) · [js/cloud.js:252](js/cloud.js#L252) · [tests/garden-card.test.mjs:996](tests/garden-card.test.mjs#L996) · [TUN-128 rule:418](reviews/TUN-128-tab-account-sync.md#L418)

3. **High — A stale form can revoke the run that replaced it.** Step (1) calls `loseSync()` for either a run mismatch or an account mismatch. `loseSync()` unconditionally drops the *current* run. If the garden card starts its own `onSignedIn(true, …)` while A’s form result is held, `_cloudRun` changes but `_signInSeq` does not. A can pass `replaced()`, enter `accept()`, and cancel the card’s upload. Check the run first. A stale run must return failure without touching sync, timers, or the panel. Only the still-current run may revoke itself on account loss. Apply the same distinction after an awaited seed. [Revised design:498](reviews/TUN-139-inert-landing.md#L498) · [js/cloud.js:88](js/cloud.js#L88) · [js/cloud.js:338](js/cloud.js#L338) · [js/garden-card.js:75](js/garden-card.js#L75)

4. **Medium — An accepted restore loses the save made by its own level draw.** Step (3) enables writes after `applyProgress()`. On a valid unfinished finale, `renderLevel()` marks the finale done, saves it, and raises the account’s Congratulations card. With sync still `"loading"`, the local commit succeeds but its cloud save is dropped. Reloading before another player action can pull the unfinished finale and award it again. Preserve the commit made during successful application and schedule it once the accepted run becomes ready. Owned failed loads must stay `"unreachable"` and schedule nothing. [Revised design:500](reviews/TUN-139-inert-landing.md#L500) · [js/level-engine.js:92](js/level-engine.js#L92) · [js/persistence.js:19](js/persistence.js#L19) · [js/cloud.js:129](js/cloud.js#L129)

5. **High — A3-accept-first changes the outcome of a lost session and leaves a superseded submit handler able to act.** The existing landing test holds the seed PUT, signs out, then releases it. It requires the landing and words to survive. The variant has already counted the sign-in and discarded the guest card. There is also a same-tab case: if B submits while A awaits the seed and B’s credentials fail, A can remain cached. Neither `owns()` nor `_pushSeq` proves A is still the latest submission. A’s late success can clear its words and hide the landing. The owner’s choice must explicitly cover loss **during** the seed as well as permission to send it. If acceptance is final before sending, complete the form’s success effects at acceptance and confine the later result to that run’s save status. Distinguish a superseded save from an outage, and prevent a thrown seed lookup from reaching the outer catch that reports sign-in failure after the discard. [Revised design:511](reviews/TUN-139-inert-landing.md#L511) · [tests/garden-card.test.mjs:747](tests/garden-card.test.mjs#L747) · [js/cloud.js:345](js/cloud.js#L345) · [js/boot.js:137](js/boot.js#L137)

Boot’s immediate resume and the garden card’s `{signedIn, saved}` result can retain their existing paths. Applying a valid form load synchronously inside `signInWith()`’s `try` preserves PR #228’s `authBusy` window. The proposed zero-note test has the necessary running clock, closed Home, and successful-opening control. [js/boot.js:146](js/boot.js#L146) · [js/garden-card.js:75](js/garden-card.js#L75) · [js/level-engine.js:28](js/level-engine.js#L28) · [Revised test plan:527](reviews/TUN-139-inert-landing.md#L527)

## Missing tests

- **A3-keep:** Hold the seed PUT itself, make an ordinary save, advance past 900 ms, and assert exactly one pre-accept PUT with the original body. Separately, save after the seed succeeds but before delivery. Assert no “saved to cloud” claim and, after acceptance, a PUT containing the newer progress.
- **A2:** Exercise both a valid 200 and a 503 with the pre-discard panel validation as the first read to see loss. Assert the exact mounted form, both values, enabled retry controls, unchanged device save, and intact guest card. On success, distinguish publication from a subsequent independent redraw. Retain the existing garden-card half of the final-redraw test.
- **Run cleanup:** Hold A, start the card’s real upload, then release or reject A while the card’s PUT is pending. Assert that the card receives the correct credit and its writer still works. For a throwing handoff with no successor, assert that A’s run registration is cleared as well as sync turned off.
- **Accepted restore:** Extend the existing account-finale case past the debounce without another player action. Assert that the PUT carries the account’s completed finale and that its own card remains visible. [tests/landing-modal.test.mjs:262](tests/landing-modal.test.mjs#L262)
- **A3-accept-first:** Hold the seed across sign-out, a refused B submission, and a successful B submission. Pin the agreed landing, password, guest-card, navigation-lock, and panel outcomes in each case. Include a thrown lookup and a successful seed overtaken by a newer save. The latter must produce neither a “saved” claim nor a false outage.

</details>

**My assessment (12:08):** the re-check confirms A1 and the Congratulations ordering, and finds four more Highs in
the form sign-in's state (a one-PUT seed channel the writer can't give today, the panel's validating redraw still
after the discard, a stale run revoking its successor, an accepted restore's own save dropped). Each pass on this
design has found new Highs in TUN-128's state machine: it does not converge in a day, and the 2:45 PM estimate
does not hold. Recommendation changed: **(d) land the landing fix without the widening** — `js/cloud.js` back to
`main`'s, the D6 tests out, the landing's inert page, z-index and their tests kept — and move the sign-in ordering
and the guest card to TUN-154, re-scoped as its own design-first ticket with this record; or **(a)** as before.

## Option (d), prepared locally for the owner's D9 (12:15) — the landing fix without the widening
- **In:** the page behind the landing is inert while it is up (`setLandingModal`, `js/boot.js`); the landing in
  front of every other overlay (`#landingoverlay{ z-index:71 }`, `index.html`); `tests/landing-modal.test.mjs`'s
  seven tests (as on `9a0068d`: the gate's own landing, Start playing, a refused and a counted sign-in, show/hide
  twice, a boot card waiting under the landing, the z-order); the docs for these.
- **Out:** the widening — `js/cloud.js` is `main`'s again (no load deferral, no `discardCongrats`), the D6 tests
  and the TUN-128 round-3 test's move are undone (`tests/garden-card.test.mjs` is `main`'s), and the D6 sentences
  in `DESIGN.md`, `README.md`, `tests/README.md`. The sign-in ordering and the guest card go to TUN-154,
  re-scoped design-first, carrying this record (its design reviews included).
- **Round 2's two Highs, exactly, with (d) merged:**
  1. *A landing sign-in whose account changes after `applyProgress()` and before `finish()`* — **production today
     behaves exactly this way** (`js/cloud.js` is `main`'s). It needs the shared session to change inside one
     synchronous step; (d) doesn't change when or whether it happens. If it happens, the level and possibly its
     story change under the landing and the landing stays; with (d) the page behind stays inert, so nothing more
     is reachable than in production — the same, not worse.
  2. *A guest's Congratulations card coming alive over the signed-in account's level* — **(d) makes this outcome
     reachable where production makes it unlikely**, for one state only: a save with no companion on an unfinished
     finale (only a hand-made save, or one from before 2026-06-12; normal play can't make it). In production that
     card paints over the landing and stays live, so the player meets and closes it first (the landing's buttons
     are under it to the pointer; only Tab reaches them). With (d) the card waits under the landing (z 71, inert);
     a sign-in that loads another level then uncovers it over that level, where its 🎵 Studio button takes the
     account's current song. A refused sign-in uncovers nothing: `doLandingSignIn` returns before `hideLanding`,
     so the card stays inert under the landing, which stays up. ▶ Start playing uncovers it over its own finale,
     as a card after the landing; a sign-in that loads another level uncovers it over that level, as above
     (TUN-154). *(Corrected by TUN-161, 2026-12-13, as GPT's round-4 finding 2 asked: this sentence first said a
     refused sign-in uncovers the card over its own finale, as Start playing does.)* Dropping z 71 would undo
     this but bring back round 1's finding 1 (the card painting over the landing). Owned by TUN-154.

## PR review, round 4 (`gpt-6.2-astra`, `ask.sh`, on `c36a773`) — changes requested; merged by the owner's D14
Two Lows, which the owner sent to a follow-up (decision 4). Recorded here by TUN-161, from the ticket's copy, whose
links to local file paths had been removed.

<details><summary>GPT's round-4 review, verbatim</summary>

## Required changes

1. **Low — Verify the restored finale's paint order.** The revised test catches round 2's `#congratsoverlay { z-index: 72; }` mutation. Append `[id="congratsoverlay"] { z-index: 72; }` instead and Congratulations paints above the landing while all seven tests can still pass. The scan only checks selectors containing the literal `#congratsoverlay`. Narrow the test README's claim and put the exact finale fixture on the owner's browser checklist. Check that both landing buttons are **visible** and usable. An inert card can still paint over a button that receives the click.
2. **Low — Record D9 and correct the refusal outcome.** "Owner's decisions" ends with D6 saying TUN-154 is done here. The last section still presents D9 as pending and says a refused sign-in uncovers Congratulations. On refusal, `doLandingSignIn()` returns before `hideLanding()`, so the card stays inert under the landing. Record the owner's 12:36 decision and distinguish refusal, Start, and a successful resume of another level.

**I accept the TUN-154 deferral.** The late account-loss race already exists on `main`. The stale guest card is a regression for the companion-less unfinished-finale save: a pointer user can now sign in first and encounter the guest's Studio action over the account's song. The owner explicitly accepted that outcome. I found no further runtime merge blocker. On the reachable paths, `setLandingModal()` releases the elements it claimed, the sign-in controls remain reachable, the garden card opens through Home after the landing is gone, and the raised toast remains above both. The current 71 rule orders the overlays correctly.

## Missing tests

1. **Restored finale in a browser.** Boot signed out with no companion and intro `{level: 12, done: 12}`. Verify the landing paints in front of Congratulations and both landing buttons can be activated by pointer.
2. **Native keyboard walk.** The new Cognito-present test covers opening Sign in, the exact empty-box refusal, and zero authentication calls. The owner's forward and reverse Tab walk through all six controls and past both ends remains pending. Repeat after refusal, then use Back and Start. Throughout the landing interaction, ☰ must stay closed and playback stopped.
3. **Deferred to TUN-154.** Keep both integration cases: late account loss with a different saved level, checking the device save and narration, and successful sign-in from the guest finale, checking the stale card and its Studio action.

Static review of `e77c01d...c36a773`. I executed no PR code or tests and edited no files.

CHANGES REQUESTED on c36a773

</details>

**My answers (TUN-161, 2026-12-13):**
1. **Low, the z-order scan misses other selector forms — agreed, done in TUN-161.** The test now matches every
   z-index rule's selector against each overlay's own tag, id, classes and attributes, and a second test checks
   that `[id="congratsoverlay"]`, a grouped `#moverlay, .x`, the landing's rule removed and nine more forms are
   each caught (`reviews/TUN-161-stacking-test.md`). The test README's claim is narrowed to what it proves.
   **Not done: the restored finale's browser check** — it needs a hand-made save and can't be staged by hand;
   TUN-161 leaves it out of scope, and it stays unverified.
2. **Low, D9 unrecorded and the refusal misstated — agreed, done in TUN-161.** D9 and D14 are decisions 3 and 4
   above; *Option (d)*'s refusal sentence is corrected in place, with a note.

**Missing tests:** (1) not added — the browser finale, as above; (2) stays the owner's keyboard walk (PR #223's
checklist); (3) TUN-154's.
