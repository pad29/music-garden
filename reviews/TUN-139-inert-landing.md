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
