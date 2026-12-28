# TUN-122 — Don't let a second device fill an account's empty cloud garden

Branch `orchestrator/cloud-garden-overwrite/root` · PR #265 · Size M · `needs-owner`

## Plan (Claude)

**The problem.** A child makes an account on a laptop and the first upload fails. The cloud copy is empty.
They sign in on a phone. `signedInRun` (`js/cloud.js`) reads `null`, sets `cloudSync="ready"` and uploads
the phone's garden, often a brand-new one. The laptop's next load pulls that and replaces the real garden.

**What `null` really says.** Only "this account has no garden yet". It does not say who should supply the
first one. Today every device that sees `null` supplies its own: Home's sign-in, the landing's, and boot's
resume of a stored session. The rule needs one more fact: *is the garden on this device the one the account
was made with?* Only the device can know that, so it is recorded on the device.

**The approach (option B, with a way out; "B2" below).**

1. **A record on the device that made the account.** A new `Store` key, `firstGarden`, holds one account's
   `sub`: the account whose first garden is the one on this device.
   - `createGarden` (`js/garden-card.js`) writes it as soon as the new account's `sub` is known: from
     `cogSignUp`'s answer, from the recovery sign-in after a lost answer, or, when sign-up gave no id, from
     the sign-in that follows. All come before the upload, so a failed upload, a closed page or a failed
     sign-in still leaves the record.
   - It is cleared when any cloud garden is loaded over this device's (the `if(cloud)` branch of
     `signedInRun`): the garden here is then no longer the one that account was made with. So a laptop that
     made ann's account, then loaded bea's garden, never seeds ann's account with bea's garden.
   - Signing out keeps it: signing in again on the same laptop must still send the garden up.
   - It is never uploaded. It is not in `progress`.
2. **A fourth thing a load can find.** `cloudSync` gains `"waiting"`: signed in, the cloud answered `null`,
   and this device's record does not name this account. `cloudPush` and `scheduleCloud` already refuse
   anything but `"ready"`, so nothing goes up, now or on a later save. The player plays on this device's
   garden. The next load or sign-in asks the cloud again.
   - A `null` with the record naming this account uploads, exactly as today.
   - `onSignedIn(true)` (sign-up, and the card's *Try again*) is unchanged: it uploads without asking.
   - A failed load is unchanged (`"unreachable"`, TUN-106). The record never turns one into a write.
3. **Saying so.** The signed-in row in Home says, for `"waiting"`: *"🌱 This account's garden isn't in the
   cloud yet. It may still be on the device where you made the account: open the game there first. What you
   play here stays on this device. When your garden arrives, reloading here opens it in place of this one."*
   The landing's sign-in shows the same words, with *Play here for now*, before the landing goes: on a
   fresh phone nothing else would tell the child, since Home is closed. *Play here for now* continues as
   *Start* does, so a fresh phone still gets its friend picker. `onSignedIn` returns
   `{ signedIn:true, saved:false, waiting:true }`.
4. **The way out (what separates B2 from B1).** Beside those words in Home, a button: *Use this device's
   garden*. It asks first, with `confirm()` as `?reset` does: *"Make the garden on this device your
   account's garden? If your real garden is on another device, this one will take its place there too. OK
   uses this one. Cancel keeps waiting."* On OK it reads the cloud again. Still `null`: it writes the record,
   and uploads. A garden has arrived meanwhile: it is loaded instead, and nothing is uploaded. The read
   failed: nothing is uploaded. It runs through `signedInRun`, so TUN-128's run and account checks hold.

**Files.** `js/cloud.js` (`signedInRun`, `renderAuth`, the comment on `cloudSync`, the words and the
button), `js/garden-card.js` (`createGarden`), `js/boot.js` and `index.html` (the landing's message),
`tests/cloud-sync.test.mjs`, and a garden-card test. Docs: `DESIGN.md` § 11b (what the device stores, the
line that names this ticket, the two-device story) and `README.md`'s row for `js/cloud.js`.

**No backend change.** The API, the stored row and the sign-up trigger stay as they are.

**Tests.**
1. Two devices, one fake server: the laptop signs up and its PUT fails; the phone signs in, reads `null`,
   sends no PUT, now or after a save; the laptop reloads, keeps its garden and sends it; the phone reloads
   and gets the laptop's garden.
2. The same with the laptop's page closed before its sign-in, and with the sign-up's answer lost.
3. A new account on one device: the sign-up uploads, later saves sync, a reload loads.
4. The laptop signs out and in again with the cloud still empty: it uploads.
5. The laptop loads another account's garden, then signs in to the first: it waits, uploading nothing.
6. The button: Cancel sends nothing; OK sends once and later saves sync; a garden that arrived first is
   loaded and not overwritten; a failed read sends nothing; an account switched meanwhile sends nothing.
7. The words, in Home and on the landing; no claim of syncing while waiting; the form is never drawn over.
8. The existing explicit-`null` tests (the plain one, D18's, TUN-128 round 3's) say which device they are.
Each new guard gets a mutation check: remove it, and a test must fail.

**Alternatives.**
- **A) Ask the child at every such sign-in.** No dead end, and the smallest change. But it puts the risky
  choice in front of a child at the moment they want to play, on the device that is usually the wrong one,
  and one tap loses the real garden. A device resuming a stored session would ask at page load.
- **B1) Never upload from a sign-in, with no button.** The safest for the laptop's garden. But if the
  laptop is lost, broken or cleared, the account can never hold a garden, and the only way on is a new one.
- **C) Mark the account as waiting on the server.** Needs a backend change and a deploy. It adds nothing: an
  empty row already means "waiting", and the server still cannot tell which device is asking, so the
  device's own record is needed anyway.

**Risks and limits.**
- **Devices signed in before this ships have no record.** An account whose first upload failed before then,
  opened on its own laptop, waits instead of uploading, until the button is pressed. Letting a record-less
  resume upload would keep them moving, but a phone whose first load failed and whose next one reads `null`
  looks exactly the same, so the bug would come back through it. Accounts with a cloud garden are untouched.
- **A small window stays open.** The button reads, then writes. A laptop's upload landing between the two
  is overwritten. Closing it needs a conditional write on the server (a backend change): not proposed here.
- **After OK on the phone, the laptop's next load replaces its garden**, as the question warned. Keeping
  both is merging, which the ticket excludes.
- **Previews cannot reach the cloud** (the backend's CORS list), so the owner's playtest is on production,
  after the merge, as the ticket says. Before it, the browser check uses a stand-in for the cloud.

## Design review (`gpt-6.3-astra`)

`ask.sh fresh read-only`, effort high, 2026-12-28, on the plan above. Prompt: the whole ticket verbatim, the
plan by path, the area's review records. Usage: in 824,075 (cached 758,208), out 5,208.

<details><summary>GPT's design review, verbatim</summary>

1. **Blocker — The device record does not identify the garden being uploaded.**  
   `js/cloud.js` — `signedInRun`, `cloudPush`. `js/persistence.js` — `Store`, `commitProgress`. `js/boot.js` — `resetFromUrl`.

   Open two guest tabs. Tab A progresses to level 10, creates Ann’s account, records her `sub`, and fails its upload. Tab B still has level 1 in memory. Sign into Ann there. It reads `null`, finds Ann’s shared record and silently uploads level 1. Every TUN-128 account check passes. Tab A’s next reload loses level 10.

   A confirmed `?reset` produces the same problem in one tab. It replaces `progress` before boot resumes the session, leaving `firstGarden` intact. Signing out and playing as a guest, or playing locally under another waiting account, also changes what the record supposedly identifies.

   **Required change.** Remove automatic authorization based solely on `sub`. Require explicit recovery after a fresh sign-in or implement a verifiable association with the actual local garden. Test two independent game contexts sharing storage, accepted and declined reset, and intervening guest and other-account play.

2. **Blocker — A failed first upload leaves a writer alive indefinitely.**  
   `js/cloud.js:324–331` — `signedInRun`, `cloudPush`, `scheduleCloud`. `js/garden-card.js:51–82` — `createGarden`.

   The laptop’s first PUT fails. Its run remains `"ready"`. The child presses Done. On the phone, they explicitly choose to use its garden and successfully upload it. Hours later, the laptop changes a setting and silently overwrites the phone’s garden without another GET. The reverse is possible after a failed phone takeover. The card’s *Try again* also calls `onSignedIn(true)` unconditionally.

   This window lasts for the lifetime of the page. It is considerably wider than the acknowledged GET-to-PUT race.

   **Required change.** Distinguish an unconfirmed first save from established sync. After an unsuccessful first PUT, prevent ordinary scheduled writes until a fresh read resolves the situation. Recheck before card retries and recovery attempts. Test both directions, including a PUT that committed but whose acknowledgment was lost, and a delayed save after the other device succeeded.

3. **High — The second GET cannot establish that the cloud is still empty.**  
   `backend/src/progress-api.mjs` — `makeProgressHandler`. `backend/src/progress.mjs` — `GetCommand`. `js/cloud.js` — `cloudPull`.

   A laptop PUT succeeds, but the phone’s subsequent GET can still return `null`. The handler does not request a strongly consistent read. [DynamoDB GetItem defaults to eventual consistency](https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_GetItem.html). The handler also returns `null` for a present row with absent or null data. PUT replaces the row unconditionally.

   **Required change.** Describe `null` as an observation, never ownership or exclusive permission. Test a stale `null` after a successful PUT. An absolute guarantee against competing first writes **requires a backend change**, specifically an atomic conditional first write. Keep that outside this ticket and state the residual limitation explicitly. Option C could provide enforceable protection with server-side ownership evidence and conditional writes. Dismissing it as adding nothing is unwarranted.

4. **High — Lost sign-up answers and closed pages do not always leave a record.**  
   `js/garden-card.js:51–78,136–154` — `createGarden`, `go.onclick`. `js/boot.js:159–164` — first-load gate.

   Cognito creates the account, but its answer is lost. The child closes the page before pressing *Try again*. The only evidence of the uncertain attempt was `a.uncertain` in memory. On reopening, neither a `sub` record nor a signed-in session necessarily exists. The same applies when sign-up returned no ID and the following sign-in failed. Even with a recorded `sub`, closing before sign-in does not make boot authenticate that account.

   **Required change.** Separate recovery within the surviving card from recovery after reopening. The latter needs the card credentials and an explicit choice if ownership cannot be established. Split plan test 2 into these cases. Never persist the secret words to bridge the gap.

5. **High — Storage failure can leave valid-looking permission beside unrelated progress.**  
   `js/persistence.js:2–7,19–22` — `Store`, progress initialization, `commitProgress`. `js/cloud.js:320` — `signedInRun`.

   `Store.set` returns `false` on failure. `Store.get` silently supplies its default on read or parse failure. A large progress save can fail while a small marker succeeds. A later reload then supplies older progress or a starter garden under the correct `sub`. A failed marker invalidation can likewise leave stale permission. Conversely, a failed marker creation strands the original garden in waiting.

   **Required change.** Fail closed on missing, unreadable, inconsistent or unsuccessfully persisted evidence. Do not promise durable local saving when it failed. Test blocked storage, quota exhaustion, malformed progress, and separate failures of marker creation and invalidation. Removing the persistent authorization marker avoids most of this machinery.

6. **High — The recovery button needs its own account and navigation safeguards.**  
   `js/cloud.js:280–305,333–346,397–419` — `onSignedIn`, `signedInRun`, `renderAuth`, `signInWith`. `js/home.js` — `leaveHome`, `openPkg`, `enterStudio`.

   Ann’s waiting row is visible. Another tab signs in Bea before Ann presses the button. Calling the resume form of `signedInRun` would select Bea. Calling the internal function directly also bypasses `_syncRunOut` bookkeeping. During a slow recheck, the child could leave Home for the Studio and have the returned garden replace what they just opened.

   **Required change.** Bind the action to the displayed run, name and `sub`, reject stale controls, and pass the captured account through the public run wrapper. Hold the existing navigation lock through completion, prevent duplicate submissions, and release it on every outcome. Test a switch before clicking, during confirmation, during GET and during token acquisition, plus reopening and leaving Home.

7. **High — The proposed confirmation authorizes the opposite of one possible result.**  
   `js/cloud.js` — proposed recovery handler, `signedInRun`, `applyProgress`.

   A child plays locally on the phone while waiting. They choose *Use this device’s garden*. The laptop’s copy has arrived meanwhile. The proposed handler immediately loads it, discarding the phone’s work even though the child explicitly selected that work.

   **Required change.** On discovering an existing garden during recovery, stop before replacing either copy and explain what happened. Offer an explicit choice to load the cloud garden or keep playing locally with writes blocked. This requires no merging. A failed recheck must also leave a clear retry path without granting permission.

8. **Medium — The landing cannot receive the proposed result, and boot bypasses the warning.**  
   `js/cloud.js:397–419` — `signInWith`. `js/boot.js:133–164` — `doLandingSignIn`, first-load gate. `js/level-engine.js:361–370` — `showCompPicker`, `pickCompanion`.

   `signInWith` reduces successful outcomes to `{ok:true}`. Adding `waiting` to `onSignedIn` alone loses it. A returning phone with a cached session skips the landing entirely. Reloading before choosing a friend can therefore leave the child on the level with no warning, no picker and narration still disabled. A pre-release session without a marker has the same visibility problem.

   **Required change.** Propagate the waiting result through `signInWith` and handle it on boot resume too. Clear and mask credentials immediately after successful authentication, retain modal focus while explaining the wait, and provide a way to continue locally or sign out. Preserve existing companions and start narration once at the appropriate point. Test reload before and after friend selection, stored sessions without records, and shared-link precedence.

9. **Medium — The test inventory misses existing dependencies on automatic seeding.**  
   `tests/cloud-sync.test.mjs:957,1461,1477,2231` and `tests/garden-card.test.mjs:570,895,1022,1258`.

   These tests depend on a `null` response enabling writes or producing a saved status. Several would otherwise lose their original coverage when adjusted to expect waiting. The garden-card fixture also stubs `onSignedIn` by default, so a passing card test can bypass the protection entirely.

   **Required change.** Audit every successful-null fixture. Preserve tests of writable runs using established cloud progress or an explicitly authorized first save. Add separate waiting assertions for zero immediate PUTs, zero queued timers, direct `cloudPush` refusal, repeated reloads and unchanged local progress. Drive the two-device regression through the real card, real sign-in handlers and boot, with persisted storage and a shared fake server. Include the lost-acknowledgment case requested in TUN-93.

10. **Low — The implementation boundaries and acceptance procedure need tightening.**  
    `AGENTS.md` — hard invariants and verification. `index.html`, `js/boot.js`, `js/persistence.js`, `DESIGN.md` §11b.

    Moving a garden identifier into serialized `progress` would send it through `cloudCopy`, which strips only `name`, violating the backend schema constraint. An inline landing handler would violate CSP. Switching the network off before Cognito finishes could also make the owner’s playtest exercise failed account creation instead of failed upload.

    **Required change.** Keep any local evidence outside uploaded progress, use `Store` and classic-script event wiring, and document retention after sign-out. Specify that the production playtest must establish account creation before interrupting the progress PUT. Retain syntax, full-suite and real-browser checks. No backend or deployment work belongs in this ticket.

### Recommended owner decision

**A, with the choice deferred until the child deliberately requests recovery.** Automatically upload on genuine sign-up. On every ordinary sign-in or resume that reads `null`, wait without writing. Explain the situation and offer an explicitly confirmed *Use this device’s garden* action in Home.

This preserves the useful part of B2 without its unreliable device record. It also handles older accounts, cleared storage and lost sign-up answers uniformly. The cost is one explicit recovery action on the original laptop after a failed upload and reload. The ticket requires that reload to preserve the garden, and this satisfies it. B1 remains viable if the owner prefers permanent loss of recovery over permitting a mistaken takeover.

**Sound to build once the required changes are made — yes, subject to the owner’s decision and explicit acceptance of the remaining server-side race.**

</details>

## My answers

1. **Blocker, the record does not identify the garden — agreed.** The record names an account; the garden it
   vouches for can change under it (a second tab, `?reset`, guest play after signing out). Tying it to the
   garden itself is more machinery than the bug deserves. **The record is dropped.** No load uploads by itself.
2. **Blocker, a failed first upload leaves a writer alive — agreed.** Confirmed by reading: `signedInRun` sets
   `cloudSync="ready"` before the first PUT and nothing takes it back when that PUT fails, so every later save
   on that page sends the whole garden unread. The revised plan reads before each retry of a first save.
3. **High, the second GET proves nothing absolute — agreed**, and confirmed: the handler sends no
   `ConsistentRead`, and PUT is unconditional. **I withdraw "C adds nothing":** a conditional first write on
   the server would close the race that no client rule can. I still don't recommend C *as the ticket words it*:
   it needs a backend change and deploy, and the server still needs evidence of which device made the account.
4. **High, lost sign-up answers and closed pages — agreed.** Gone with the record: a reopened page is an
   ordinary sign-in with the card, which waits and offers the button.
5. **High, storage failures — agreed**, gone with the record. How the game reports a failed local save is
   older than this ticket and not changed by it.
6. **High, the button's account and navigation safeguards — agreed**, taken as written.
7. **High, the confirmation can do the opposite — agreed.** My plan loaded the arrived garden over the one the
   child had just chosen. It now stops and asks.
8. **Medium, the landing and boot — agreed**, taken as written.
9. **Medium, the test inventory — agreed.** The tests it names do lean on a `null` load that uploads.
10. **Low, boundaries and the playtest — agreed.** The playtest cuts the network after the account is made.

**The recommendation — I changed mine to GPT's.** I had recommended B2. GPT recommends A, asked only when the
child reaches for it. Its cost is real: on the original laptop, a garden whose first upload failed no longer
goes up by itself at the next page load; the child must press the button once. I accept that, because every
automatic rule tried here had a sequence that uploads the wrong garden.

## Revised plan (Claude) — for the owner's answer A

1. **Sign-up uploads, as today.** Only the card's own upload (`onSignedIn(true)`) sends without being asked.
2. **Any other load that finds `null` waits**: Home's sign-in, the landing's, and boot's resume, on every
   device, the laptop included. `cloudSync="waiting"`; no upload, no queued save; the garden here is untouched.
3. **The words and the button**, in Home's signed-in row and on the landing: *"🌱 Your garden isn't in the cloud
   yet. Is it on another device? Leave this one, and press the button there. What you play here stays on this
   device."* and *Use this device's garden*, which asks first and says that a garden on another device will be
   replaced there too. The landing also offers *Play here for now*, which goes on to the friend picker when the
   device has no friend yet. A resume at page load that waits says so as well, not only in Home.
4. **The button** is tied to the account and run it was drawn for, holds Home as a sign-in does, and works
   once. It reads the cloud again first. Still `null`: it uploads. A garden is there now: neither copy is
   touched, and the child chooses *Open the cloud garden* or *Keep playing here* (uploads stay off). The read
   failed: nothing is sent, and the button stays.
5. **A first save is not settled until one succeeds.** If the sign-up's or the button's upload fails, each later
   try (the next save, the card's *Try again*) reads first. `null`: it sends. The copy we sent is already there
   (a lost acknowledgment): settled. Any other garden: it stops, as in 4. After one success, saves go as today.
6. **Tests:** GPT's lists in findings 1, 2, 6, 7, 8 and 9, driven through the real card, the real sign-in
   handlers and boot, with two game contexts and one fake server; and a mutation check on each new guard.

Still size M, at its upper end. **No backend change is needed for this.** What it leaves open, by design: two
devices sending a first garden at almost the same moment, where the later one wins. Only a conditional write on
the server closes that; it would be a separate ticket.

## Owner's decisions

Both: the owner, 2026-12-28 (D37), relayed by the project's coordinating session.

1. *What should a device do when it signs in and finds no cloud garden?* — **A**: wait, upload nothing, and offer
   *Use this device's garden*, which warns first. No backend change. (The others were B, never upload from a sign-in
   and offer no button; and C, mark the account on the server.)
2. *With A, is the remaining race acceptable (two devices sending a first garden at almost the same moment)?* —
   **yes**, for now. The server's side is TUN-177, in Backlog.
3. *PR review round 2 found a new High, which ends the loop. How should the first save be finished?* — **A**: the owner,
   2026-12-28 (D42), relayed by the project's coordinating session. If round 3 is not clean, the work stops for good.
   - **A)** Go back to a short design of the first save as **one attempt at a time**, reviewed by GPT before it is
     built; then PR review round 3, and stop for good if it is not clean.
   - **B)** Patch the seven findings one by one, then round 3 with the same stop.

## What was built, and where it differs from the revised plan

`js/cloud.js` (`FIRST_GARDEN`, `_firstSave`, `cloudChoice`), `js/boot.js` (`showLandingWait`, `resumeSession`),
`js/garden-card.js` and `index.html`, as the revised plan says, except:

- **No *Keep playing here* button** beside *Open the cloud garden*: the words say the garden here is still here and
  can be played, and doing nothing is that choice.
- **A cloud garden that can't be restored** found by the read before a first save ends as the ordinary failed load
  does (TUN-106): nothing is sent, and no *Open* is offered.
- **An account check right after the question was written, then removed:** its mutant survived, because the run
  itself checks the account before it reads or sends.

**Tests:** 13 new in `garden-card.test.mjs`, one new in `cloud-sync.test.mjs`; the older ones that leaned on a `null`
load uploading now press the button. **Mutation check:** 20 mutants of the new guards; 19 caught (one only after its test
was tightened: the retired toolbox in the comparison), and the twentieth was the redundant check above.

**Browser:** two separate profiles of headless Edge against a stand-in sign-in service and cloud, 11 steps, no page errors:
a failed first upload; the phone told on the landing and sending nothing, even after a save; the reopened laptop at its
level; Cancel sending nothing and OK sending the laptop's garden; the phone's late press leaving the cloud garden as it
was; *Open the cloud garden* bringing it. Phone-size screenshots of the landing and the World map row looked at. **Not
checked:** the real cloud (previews can't reach it), a real phone, `file://`.

## PR review (`gpt-6.3-astra`, through `ask.sh`)

### Round 1 of at most 4 — head `9758bfb` — changes requested

<details><summary>GPT's findings, verbatim</summary>

## 1. Required changes

1. **Blocker — A delayed sign-up can still overwrite an established cloud garden.**  
   `js/garden-card.js:64–82`, `js/cloud.js:205–214,376–377`

   The laptop creates the account successfully, then stalls during `cogSignIn`. The child uses the saved card on a phone, signs in, confirms **Use this device's garden**, and successfully saves. Much later, the laptop finishes authenticating. Its `fresh` flag is still true, so it sends an unconditional PUT over the phone's garden.

   This requires no simultaneous writes or stale server read. The phone's upload can have finished hours earlier. Require a read before the sign-up upload too, retaining automatic upload when that read returns `null`. The owner's accepted TUN-177 race remains unchanged.

2. **High — The lost-acknowledgment comparison can authorize overwriting an unrestorable garden.**  
   `js/cloud.js:22–23,218–224`

   `gardenText` represents objects as arrays of key-value pairs. Consequently, `{}` and `[]` have identical representations. Send a first garden containing `settings:{}`, lose the response, then receive an otherwise identical garden containing `settings:[]` on retry. `loadableShape` passes, the comparison matches, `_firstSave` clears, and the PUT proceeds. `restoreProblem` would have rejected that garden.

   Require `loadableProgress` before recognizing any returned copy as this tab's, and preserve JSON value types in the comparison. TUN-159's refusal must apply to this path as well.

3. **High — A confirmed first save can keep reporting failure indefinitely.**  
   `js/cloud.js:218–246,377–386`, `js/garden-card.js:82–87,157–160`

   The first PUT commits but its acknowledgment is lost. The player presses **Try again** without changing anything. GET returns the exact current garden. The implementation recognizes it, clears `_firstSave`, then submits another PUT anyway. If PUTs continue failing while GETs succeed, the card keeps saying the garden isn't in the cloud and offers another retry indefinitely.

   Treat a read confirming the current copy as success. Send another PUT only when there is newer progress to upload, preserving the existing `_pushSeq` guarantee.

4. **Medium — A successful background first save leaves Home claiming the garden is missing.**  
   `js/cloud.js:45–47,214–225,245–246,399–400`

   A sign-up PUT fails. The child presses Done and makes another save with Home visible. The retry's GET succeeds, clearing `cloudResting` and redrawing Home while `_firstSave` is still set. Home now says the garden isn't in the cloud yet. The PUT succeeds and clears `_firstSave`, but `done(true)` skips the redraw because `cloudResting` is already false.

   The same stale message can follow correction of a held tempo. Redraw the signed-in row when first-save status changes, independently of outage status, respecting the existing form and account guards.

5. **Medium — A temporary token-refresh failure removes the recovery button.**  
   `js/cloud.js:338–347,418–427`

   Leave a waiting account open until its token expires. Go offline and press **Use this device's garden**. The initial `freshId` returns `{}` with the cached account still present. `signedInRun` has already reset sync to `off`, and `cloudChoice` finally redraws the guest panel. The child loses the retry button despite still having the same cached account.

   Preserve the waiting state and retry affordance on an offline lookup for the same account. Continue revoking the run when the account actually disappears or changes.

6. **Medium — The new landing Sign out can sign out another child.**  
   `js/boot.js:140–143`, `js/cloud.js:136`

   Ann reaches the waiting landing. Another tab signs in Bea. Ann presses the landing's **Sign out**. `doSignOut()` retrieves the current shared user and signs out Bea. The new landing action has none of the account binding used by `cloudChoice`.

   Bind the waiting landing's account-affecting action to the run, name and subject that produced it. A stale landing must not sign out the replacement account.

7. **Medium — A superseding Home sign-in can leave narration disabled.**  
   `js/boot.js:170–173`, `js/cloud.js:493–496,521–524`

   Boot resumes Ann's stored session with its first lookup held. The player opens Home and signs in Bea, whose account returns `null`. Ann's resume is correctly invalidated. Bea's Home handler renders the map but never calls `enterPlay`. Closing Home leaves `narrateReady` false, with no opening story.

   The existing test at `tests/garden-card.test.mjs:1265–1295` already constructs this ordering. Finish the waiting transition for Home too, starting narration exactly once when appropriate and preserving the companion-picker and instrument-card rules.

8. **Medium — The failure messages assert facts the client cannot know.**  
   `js/cloud.js:51,60,68`, `js/garden-card.js:13`, `DESIGN.md:343`

   A committed PUT whose response is lost produces “your garden isn't in the cloud yet.” The new test at `tests/garden-card.test.mjs:1542` explicitly asserts that statement while simultaneously proving the garden arrived. A failed button recheck likewise cannot establish continued emptiness.

   Distinguish a last-observed empty account from an unconfirmed save or failed recheck. For the latter, use wording such as “We couldn't check whether your garden was saved. Keep this page open and try again.” Correct the design document's corresponding assertion.

9. **Low — The backend operating documentation is now inaccurate.**  
   `backend/README.md:485–486,497–515`

   After a failed first upload, ordinary saves now issue additional GETs. A successful GET returning `null` no longer replaces local progress, and the first-save failure message differs from the documented one. Update the request-frequency explanation and failure behavior.

## 2. Missing tests

1. **Delayed original sign-up.** Hold the laptop's authentication after account creation, complete the phone's confirmed upload, then release the laptop. Assert no laptop PUT, both gardens preserved, and an explicit Open choice.
2. **Malformed apparent acknowledgment.** Return the previously sent garden with `settings:{}` changed to `settings:[]`. Assert `unreachable`, zero further PUTs, and unchanged local progress.
3. **Lost acknowledgment with unchanged progress.** Commit the first PUT, lose its response, allow GETs and reject subsequent PUTs. Try again must settle successfully without another PUT.
4. **Background settlement.** Keep Home open through a failed first PUT, successful recheck and successful scheduled PUT. Assert that the missing-garden message disappears without reopening Home. Repeat after correcting a held tempo.
5. **Offline recovery lookup.** Fail the button's initial token refresh while the cached identity remains unchanged. Assert waiting, usable retry, released navigation lock and zero writes. Restore connectivity and retry successfully.
6. **Stale landing.** Replace Ann with Bea, including a replacement subject under the same username, before pressing landing Sign out. Assert that Bea remains signed in.
7. **Superseded boot narration.** Extend the existing held-boot/Home test through closing Home. Assert one local story, no story from the superseded account, and no duplicate narration after its late completion.
8. **Real debounce coverage.** Replace the direct `cloudPush()` shortcut in `tests/garden-card.test.mjs:1421` with a controlled execution of the scheduled 900 ms callback. The current helper leaves the real timer queued and can pass even if normal scheduling stops working.
9. **Transient account loss during recheck.** Have the lookup observe a missing or replacement account, then restore the original account before the awaiting caller resumes. Assert no PUT and revoked authority. This specifically exercises the `pull.lost` guard independently of the later `accountIs` check.

## Notes

- The ordinary sign-in and resume paths correctly stop automatic uploads on an explicit `null`.
- The accepted near-simultaneous first-write race remains outside this review's requested changes.
- The new waiting landing has no height limit or scrolling container. Check both actions on a short landscape phone viewport.
- This was a read-only static review. I did not execute the PR's scripts, tests or browser build.

## 3. Verdict

**Changes requested** — `9758bfbd39800b3e49e642e5101fb9cdaae92600`

</details>

**My answers.** I agree with all nine, and added all nine tests.

1. **Blocker, a delayed sign-up — fixed.** The upload the card makes now reads first too, always; the "account made a
   moment ago" exemption is gone, and the code is simpler for it. This changes the revised plan's item 1 (*sign-up
   uploads, as today*) only by that read: a sign-up still uploads unasked when the cloud answers `null`.
2. **High, the comparison — fixed**, both ways asked: records and lists are told apart, and the garden read back must be
   one the game can restore. Mutating the second alone is not caught: once the comparison is right, it is a second lock.
3. **High, a confirmed save that keeps failing — fixed.** A read that finds the current garden is a success; only newer
   play is sent.
4. **Medium, Home's stale line — fixed.** The row is redrawn when the first garden is known to have arrived.
5. **Medium, offline — fixed**, and extended to *Open the cloud garden*, whose button was lost the same way when the
   cloud was down.
6. **Medium, the landing's Sign out — fixed** by account (name and `sub`), not by run: if the same account is still the
   one signed in, signing it out is what the player asked. Home's own Sign out has always acted on whoever the shared
   storage names, for every signed-in row; that is older than this ticket, and has its own: TUN-179.
7. **Medium, narration — fixed**: the friend picker for a device with no friend, or else the story, once.
8. **Medium, the words — fixed**: "may not be in the cloud yet" wherever a save's answer is unknown, and a separate line
   for a wait the cloud has stopped answering. "Isn't in the cloud yet" is said only after a read that found nothing.
9. **Low, the backend's document — fixed.**

The note on a short landscape screen: true, and the landing's older screens had it too. The card now scrolls.

**Checked again:** the older tests that expected a sign-up to send without reading now give it an empty account; their
TUN-128 claims are unchanged. 18 mutants of these fixes: 17 caught (one after a case was added for it), the other named
in 2. The two-device browser walk, 12 steps with the landscape one, no page errors.

### Round 2 of at most 4 — head `4961c51` — changes requested; the loop stopped here

<details><summary>GPT's findings, verbatim</summary>

## 1. Required changes

1. **High — An overlapping save can bypass the new validation and acknowledgment checks.**  
   `js/cloud.js:215–227,240–247`

   A first upload fails. Scheduled save A starts a GET and stalls. The player makes another change, and scheduled save B finishes its GET and successfully uploads the current garden. `firstArrived()` clears `_firstSave`. Now A's GET returns a 200 containing unrestorable progress. At line 219, the second `_firstSave` check skips the entire validation block, and A proceeds to PUT.

   The same ordering with A returning the exact current garden causes an unnecessary second PUT. This requires only one device. A first-save read already underway must have its result validated or be discarded when another save settles it.

2. **Medium — A second lost acknowledgment makes the card mistake its own garden for another device's.**  
   `js/cloud.js:225–226,240–241`, `js/garden-card.js:82–86,157–160`

   Upload level 10 successfully but lose the acknowledgment. Advance to level 11, as the existing test at `tests/garden-card.test.mjs:1555` does, and press **Try again**. GET confirms level 10. `firstArrived()` clears `_firstSave`, so the subsequent level-11 PUT is never recorded in `_firstSent`. Let that PUT commit and lose its acknowledgment too.

   The next **Try again** reads exactly the current level-11 garden, rejects it as unrecognized, enters `found`, and removes the retry button. Preserve evidence of the newer upload across retries, or recognize an exact, restorable current copy without unnecessarily declaring a conflict.

3. **Medium — A successful song request resurrects the incorrect empty-garden message.**  
   `js/cloud.js:45–47,51,60–62,70,425`

   The phone reads `null`. The laptop subsequently uploads its garden. The phone presses **Use this device's garden**, and its recheck fails. The new uncertainty message correctly appears. Now the phone successfully lists its cloud songs. `cloudCall()` clears `cloudResting`, redraws Home, and `cloudChoice()` again declares “Your garden isn't in the cloud yet.”

   No progress read established that. Keep the outcome of the progress recheck separate from general cloud availability. Also change the first-save messages promising that progress *goes up with your next save*. A successful retry can discover another garden and deliberately send nothing.

4. **Medium — A throwing account lookup can still remove the recovery action or leave write permission behind.**  
   `js/cloud.js:162–172,185,349–366,386–395,434–437`

   With the waiting row visible, confirm **Use this device's garden**. Let the initial lookup succeed, then have the recheck's `getSession()` throw synchronously once, with the same cached identity available afterward. `freshId()` rejects. Execution skips `backTo()`, the outer catch logs the error, and the final redraw finds `cloudSync==="ready"` with `_firstSave` set. The button disappears and the next scheduled save can upload without another press.

   The analogous failure during **Open the cloud garden** leaves the panel in `loading` with no operation outstanding. Handle rejected lookups as well as callbacks returning `{}`, preserving the retry action when the identity still matches and revoking authority otherwise.

5. **Medium — Landing Sign out still selects the account twice.**  
   `js/boot.js:145`, `js/cloud.js:138,148–153`

   Ann's landing handler calls `accountIs()` and validates Ann. Another tab selects Bea between that storage read and `doSignOut()`'s independent `getCurrentUser()` read. The second lookup returns Bea, and the handler signs her out.

   Bind the landing action to the identity being signed out and avoid selecting an unchecked user again. This concerns the new landing action specifically. Home's existing Sign out remains TUN-179.

6. **Medium — Two existing TUN-128 tests silently stopped exercising successful uploads.**  
   `tests/cloud-sync.test.mjs:1994–1999,2157–2160`  
   `reviews/TUN-122-empty-cloud-garden.md:384–385`

   Both fixtures still answer GET with `assert.fail("no read")`. The new sign-up GET triggers that assertion inside the mocked fetch, where `cloudPull()` catches it as a network error. Neither test reaches its intended successful PUT. Both can nevertheless pass their final account-loss assertions.

   Return `EMPTY()` from those GETs and explicitly assert that the successful PUT occurred before the account changes. Correct the review record's claim that all such fixtures were updated.

7. **Low — The operating documentation still contradicts the new behavior.**  
   `backend/README.md:517–520,634–635`, `README.md:169`, `DESIGN.md:343`

   After an outage, reload an account whose progress GET returns `null`. Local progress stays in place. The backend documentation still says that successful loads replace local progress “as every load does.” The root README makes the same unconditional claim. The design document also says offline recovery rows say only that the cloud cannot be asked, although the `found` row retains its previous garden description.

   Distinguish a successful load of restorable progress, an explicit `null`, and a failed recheck consistently.

### Notes

- The delayed sign-up overwrite from round one is fixed in the ordinary sequential path.
- The revised JSON comparison distinguishes arrays from objects. The additional restorability guard deserves an independent test.
- The background redraw, ordinary offline callback recovery, superseded Home narration, and controlled debounce changes address their original examples.
- I found no reason to reopen the owner's accepted TUN-177 race or the decision to keep the backend unchanged.

## 2. Missing tests

1. **Overlapping first-save reads.** Hold A's GET, let B successfully upload, then resolve A with unrestorable progress. Assert no additional PUT. Repeat with A returning the exact current garden and assert no redundant PUT.
2. **Two consecutive lost acknowledgments.** Commit level 10, lose its answer, advance to 11, commit the retry and lose that answer too. The next card retry must report success without entering `found` or sending another PUT.
3. **Failed recheck followed by a successful song call.** Put another device's garden on the server, fail the waiting button's GET, then successfully list songs. Reopen Home and assert that it still expresses uncertainty and offers the recovery button.
4. **Rejected lookups during recovery.** For both Use and Open, throw once during each applicable session lookup, then restore the same cached identity. Assert a usable retry, released navigation lock, no unintended write authority, and successful recovery afterward.
5. **Landing Sign out between storage reads.** Return Ann from the validating lookup and Bea from the next lookup. Assert that Bea's session survives. Repeat with a reused username and different subject.
6. **Restore the two TUN-128 success fixtures.** Require an observed successful GET–PUT sequence before changing the account between the helper's return and its caller, and before the final redraw.
7. **Independently exercise `loadableProgress`.** Return an otherwise identical previously sent garden with an own top-level `__proto__` member created through JSON parsing. `restoreProblem` rejects it, while the comparison's `Object.assign` copy can discard that member. Require `unreachable` and zero further PUTs even when the comparison alone would match.

## 3. Verdict

**Changes requested** — `4961c51e33d6ecf2042fd76c93b0a469c3f9e7f2`

Read-only static review of the specified round-two delta. I verified the commit identities and inspected the implementation, tests and documentation. I did not execute the PR's scripts, tests or browser build. No files changed.

</details>

**A new High in round 2, so nothing further was fixed** (this ticket's stop rule). None of the seven is disputed.

**Reproduced by Claude** in a throwaway copy, with the tests' two-device stand-in cloud (none is in the suite yet):

- **Finding 1 (High): reproduced, and wider than written.** Save A's read is held; save B reads `null` and goes up; A's
  read then answers. A sends in all three cases tried: an answer the game can't restore, this device's own current
  garden, and **another device's garden, which A then overwrites**. It needs two saves of one tab overlapping while the
  account's first save is still unsettled, so it is rare; but it is this ticket's own bug.
- **Findings 2 and 3 (Medium): reproduced.** Finding 4 (Medium): reproduced for *Use this device's garden*, at each of
  its three lookups; for a throw at the second or third, the tab keeps its right to write.
- **Finding 6 (Medium): confirmed by reading.** Both tests answer the new read with a failure, so they never reach the
  upload they are about. The claim under round 1 that the TUN-128 tests' claims are unchanged was wrong for these two.
- **Findings 5 and 7: agreed on reading**, not reproduced.

**Why a design step, not seven patches (Claude's view).** Findings 1, 2 and 4 are one weakness: the first save's state is
spread over several flags, and overlapping saves each read and change them. Round 1's fixes patched its examples, and round
2 found the next ones. One first save at a time, with later saves waiting for its outcome, and one place that decides
that outcome (arrived, another garden is there, unknown), removes the overlap itself.

## The first save, as one attempt at a time (Claude's design, for D42 A)

### The problem

Until an account's first garden is known to be in the cloud, each save reads the cloud before it sends. Today that rule
is spread over `_firstSave`, `_firstPut` and `_firstSent`, and every overlapping save reads and changes them on its own.
Round 2 reproduced the results: a late save that skips the check and overwrites another device's garden (finding 1), a
card that takes its own garden for a stranger's (2), and a tab that keeps its right to write after a lookup throws (4).

Unchanged: the owner's A and "yes" (2026-12-28), no backend change, the TUN-177 race, newest-wins once settled.

### Rules

1. While the first garden is unsettled, at most one attempt is out in a run. `cloudPush` does not start a second: it
   marks "newer play is waiting" and shares the attempt's promise.
2. An attempt looks up the account, reads, decides, and perhaps sends. Only the attempt may settle the first garden, and
   it decides on its own read alone. No flag changed by another call can let it skip the decision.
3. It ends in exactly one outcome:

   | What it saw | Outcome | Then |
   |---|---|---|
   | tempo can't go up | held | nothing read or sent; still unsettled |
   | account gone or changed | lost | sync ends (`loseSync`) |
   | run replaced | stale | nothing at all |
   | no token, failed read, or anything thrown before the send | unread | nothing sent; still unsettled |
   | `null`, then the send succeeds | arrived | settled |
   | `null`, then the send fails, or throws | unknown | may have arrived; still unsettled |
   | a restorable garden equal to the one here now | arrived | settled, nothing sent |
   | a restorable garden equal to one this tab sent | arrived | settled; newer play goes up as an ordinary save |
   | any other restorable garden | found | nothing sent; the player chooses |
   | anything the game can't restore | unreachable | nothing sent (TUN-106, TUN-159) |

   Restorability is checked before either comparison.
4. When an attempt ends and newer play is waiting: after "arrived", one ordinary save, if the garden differs from the one
   that arrived. After "unread" or "unknown", one more attempt. After anything else, nothing. Each repeat needs a new save
   made meanwhile, so it cannot loop by itself.
5. "Equal to the one here now" needs no proof of who sent it: nothing would be overwritten and nothing lost.

### State

- `_first`: null once settled, else `{ out: promise or null, again: bool }`. It replaces `_firstSave` and `_firstPut`; an
  attempt returns `{ outcome, sent }`, and `sent` replaces `_firstPut`.
- `_sent = { sub, copies }`: every copy this tab sends for the account, ordinary saves included, not only while
  unsettled. This is finding 2: the level-11 save went up after settling and was never noted. An acknowledged save
  empties the list to itself. Capped at the last 20; past the cap the worst case is "found", which overwrites nothing.
- It survives a new run in the same tab (the card's Try again), and is dropped when the account changes.

### What the panel knows (finding 3)

- "waiting" carries `_cloudSeen`: "empty" after a progress read that answered `null`, "unknown" after a recheck that
  failed. Only progress reads set it. The words follow it, not `cloudResting`, so a song request can't change them.
- "found" keeps its words after a failed Open, with one more line that it couldn't be opened just now.
- "Goes up with your next save" becomes "the game tries again with your next save": a try may find another garden and send
  nothing.

### Lookups that throw (finding 4)

- `freshId`: a `getSession` that throws is treated as its error callback: same cached account means "can't refresh now",
  anything else means lost.
- If the cached account can't be read either, the attempt ends "unread": nothing is sent, and the account isn't called lost.
- For a button press (`opts.asked`), any throw ends with the row back in its earlier state, button and all, and no right
  to write. If the account no longer matches, sync ends.
- Not covered: the panel itself when reading the account throws (TUN-149).

### The landing's Sign out (finding 5)

- One lookup: take the user object once, check that object's name and `sub` against the account the landing waits for, and
  sign out that same object.
- A limit to state plainly: the library's `signOut` also clears the shared "last signed-in user" entry, whoever it names
  by then. The check and the clear run back to back with no await between, which is as narrow as the page can make it.

### Tests

Round 2's seven missing tests, each as GPT wrote it:

1. *Overlapping first-save reads*, in the three forms reproduced: the held read answers with an unrestorable garden, with
   our own current one, and with another device's. No send follows the late answer in any of them. With one attempt at a
   time the second save must also be seen to wait: never two reads out at once.
2. *Two lost acknowledgments in a row* (10, then 11): the next Try again says saved, sends nothing, and is not "found".
3. *A failed recheck, then a successful song call*: Home reopened still says it couldn't check, and has the button.
4. *Lookups that throw*, once at each lookup of Use and of Open: the button is back, Home is free, no right to write is
   left, and a second press succeeds.
5. *The landing's Sign out*, with Ann at the first lookup and Bea at the next, and the same name with another `sub`: Bea
   stays signed in.
6. *The two TUN-128 fixtures* answer the read with `null`, and assert that the send happened before the account changes.
7. *The restorability check alone*: our own copy read back with an own top-level `__proto__` member, which the comparison
   drops: "unreachable", and nothing more is sent.

And: one per row of the outcome table, one per branch of rule 4, and the cap on `_sent`. The TUN-87 tests that run a second
save while a sign-up's first save is out wait for the second before answering the first; that would hang once the second
waits for the first, so they answer the first and then await both. Their claim, that "saved to cloud" is never said over
newer play, stays. Mutants: each row, the one-at-a-time rule, the cap, each write of `_cloudSeen`.

### Docs (finding 7)

`backend/README.md`, `README.md` and `DESIGN.md` § 11b tell three answers apart: a restorable garden replaces the local
one; `null` replaces nothing and sends nothing; a failed read replaces nothing and says only that it couldn't check.

### Positions on the open points, for GPT to attack

1. **No time limit on an attempt.** A stalled attempt holds back later saves in that tab until the browser gives the
   request up. Play is still kept on the device, and a reload offers the button. A limit would have to abandon a send
   that may yet arrive, after the next attempt has read `null`.
2. **A replaced run's send may still be travelling** when a new run reads `null` and sends. Both are this tab's gardens;
   if the older lands last, the next save puts it right. Accepted, as for ordinary saves today.
3. **One more attempt after a failure, only when newer play is waiting** (rule 4). Today that newer save would have made
   its own try, so this loses nothing.
4. Open to GPT: can anything outside the attempt still settle the first garden, or send while it is unsettled? Is there a
   simpler shape with the same guarantees?

## Design review of the first save (`gpt-6.3-astra`) — "Build it with the changes above"

<details><summary>GPT's review, verbatim</summary>

# TUN-122 — Independent design review

**The one-at-a-time design removes the original overlapping-read defect within a run. I would require changes before implementation.** The main gaps concern who may join an attempt, what its result promises to callers, and when permission to retry survives a failure.

I reviewed the design and current implementation at `c73e962`, including both review rounds and the existing tests. This was a read-only static review. No files changed and no code was executed.

## 1. Findings — required changes

### 1. High — Joining an attempt can miss an account change and deadlock an existing TUN-128 test

[Design, rules 1–2](reviews/TUN-122-empty-cloud-garden.md#L506) · [Existing test](tests/cloud-sync.test.mjs#L1895)

1. Ann's first PUT is outstanding.
2. A newer save is scheduled. Another tab signs in Bea.
3. The newer save runs. Under rule 1, it sets `again` and returns the outstanding promise.
4. Ann returns to the shared storage before the original PUT answers.
5. The original attempt sees Ann, credits its success and retains write permission.

Today the newer save observes Bea and terminates Ann's run. The design removes that observation. The existing test also awaits the newer save before answering the original PUT, so it will hang under the proposed implementation.

**Require** a synchronous run and cached-account check before joining an outstanding attempt. An observed mismatch must immediately revoke the run and return failure without waiting for that attempt.

Keep the existing test's ordering. It establishes a different guarantee from the two TUN-87 tests the design proposes to reorder.

### 2. High — Rule 4 can retry a failed Use without another press

[Design, rules 3–4 and throwing lookups](reviews/TUN-122-empty-cloud-garden.md#L517) · [Current recovery path](js/cloud.js#L386-L396)

1. The player presses **Use this device's garden**.
2. The recheck stalls. A settings change queues a save and its debounce fires.
3. The second save sets `again`.
4. The recheck fails before any PUT.
5. Rule 4 orders another attempt because the outcome is `unread`. That attempt reads `null` and sends.

The design also says the button must return without write permission. These two instructions conflict. Depending on when `signedInRun` restores the row, the automatic retry can already be underway.

**Require** an explicit outcome policy by origin.

| Origin and outcome | Required behavior |
|---|---|
| Use, unread before sending | Restore waiting, discard pending retries, require another press |
| Sign-up, unread | Remain unsettled and eligible for a later checked attempt |
| Either, PUT attempted but unconfirmed | Retain evidence and require a read before another send |
| Either, held | Preserve D18's permission to retry after correction |

Apply the policy before dispatching any follow-up or resolving the caller's promise. Specify the same behavior for exceptions.

### 3. High — `arrived` does not establish that the current garden was saved

[Design, outcomes and state](reviews/TUN-122-empty-cloud-garden.md#L518-L538) · [Card's result handling](js/garden-card.js#L82-L87) · [Existing acknowledgment test](tests/garden-card.test.mjs#L1547-L1557)

1. Level 10 commits and its acknowledgment is lost.
2. The garden advances to level 11.
3. Try again reads level 10. The table returns `arrived`.
4. The ordinary level-11 PUT fails.

The first garden has arrived, but the card must retain Try again. Returning success from the attempt prematurely removes it.

There is a converse problem. If the ordinary follow-up increments `_pushSeq` as an independent save, the existing `signedInRun` comparison can reject a successful level-11 upload even when no further play occurred.

**Require** separate answers to these questions.

- Has the first garden been established?
- Has the caller's current progress actually been confirmed?

A previous-copy match must await the necessary current-copy upload for the card's result. Preserve TUN-87's invalidation by independently queued or begun saves. An internal continuation of the same save must not invalidate itself.

The proposed `{ outcome, sent }` contract does not specify enough to implement this reliably.

### 4. High — An attempt can hold the card or Home indefinitely

[Design, open point 1](reviews/TUN-122-empty-cloud-garden.md#L593-L595) · [Home's lock](js/cloud.js#L428-L438) · [Card's lock](js/garden-card.js#L138-L145)

1. Press Use or Try again.
2. The session lookup never calls back, the GET body stalls, or the PUT never settles.
3. The shared promise remains pending.
4. Home cannot close, or the modal card cannot be dismissed. Later saves join the same pending promise.

There is also a specific exception path. A deferred `getSession` callback receives an error and `cachedAccount()` throws inside that callback. A catch surrounding the original invocation does not catch this later exception. The promise can remain unresolved.

The proposed justification addresses abandoning a PUT. It does not justify an unbounded lookup or GET, or an indefinitely locked interface.

**Require** bounded waiting for the interactive operation, with guarded late completions. Catch exceptions inside asynchronous callbacks too. A stalled PUT must retain its uncertain-send evidence and must not silently authorize a competing first PUT.

A superseded run must release its callers even if its network operation never returns.

### 5. High — The proposed acceptance of late writes across runs can lose the newer garden

[Design, open point 2](reviews/TUN-122-empty-cloud-garden.md#L596-L597)

1. An unsettled background save reads `null` and sends level 10. Its PUT remains in transit.
2. The player signs out, advances locally to level 11, and signs back into the same account.
3. The new run reads `null`. The player explicitly chooses this device's garden.
4. Level 11 commits and is reported saved.
5. The old level-10 PUT arrives last.
6. The player reloads before making another save. The game loads level 10 over level 11.

“The next save puts it right” assumes the newer local garden survives until that save. Reload disproves it.

This is a same-tab ordering the client knows about. It is distinct from the accepted race between independent devices.

**Require** retaining knowledge of an outstanding first PUT across run replacement for the same subject. A replacement run must not begin a competing first write while that known send is outstanding. Its old continuation must remain unable to modify the replacement run's state or UI.

Document any residual uncertainty after a genuinely lost response separately.

### 6. Medium — The follow-up rule can duplicate a save or lose one at the handoff

[Design, rules 1, 3 and 4](reviews/TUN-122-empty-cloud-garden.md#L506-L529) · [Debounce](js/cloud.js#L256-L259)

Consider two orderings.

- A reads a previously sent copy while B has already marked `again`. The previous-copy row orders an ordinary save, and rule 4 independently orders an ordinary save.
- A's GET is outstanding. B changes progress and schedules its timer. A reads back the exact current garden or includes B in its PUT before B's timer fires. The outstanding timer subsequently starts an unnecessary ordinary PUT.

The opposite error is clearing the timer indiscriminately when A finishes, thereby dropping progress committed after A serialized its body.

**Require** one owner of the follow-up decision, an immutable representation of the garden actually confirmed, and a distinction between pending progress and progress already included in the attempt. Consume only the pending work that confirmation covers.

Clear `out` before starting a successor. Otherwise a successor that calls `cloudPush` can join its own predecessor's promise.

### 7. Medium — `_cloudSeen` misses failures before the progress read

[Design, panel state](reviews/TUN-122-empty-cloud-garden.md#L540-L546) · [Initial lookup](js/cloud.js#L349-L365) · [Existing offline test](tests/garden-card.test.mjs#L1670-L1688)

1. The phone reads `null` and records `empty`.
2. The laptop uploads.
3. The phone presses Use while its initial token refresh fails.
4. No progress GET occurs.
5. Only progress reads may update `_cloudSeen`, so it can remain `empty`.
6. A successful song request redraws Home.

The phone can again claim the garden is absent. The design fixes the failed-GET example but leaves the failed-before-GET example ambiguous.

**Require** recording the outcome of the entire progress-check operation, including failure to obtain its token. A failed Open likewise needs its own persistent indication independent of `cloudResting`.

Distinguish a failed check before sending from an unconfirmed PUT. The latter cannot say “nothing was sent.”

### 8. Medium — The table needs precedence and a second tempo check

[Design, outcome table](reviews/TUN-122-empty-cloud-garden.md#L510-L525) · [Current serialization guard](js/cloud.js#L228-L239) · [D18 tests](tests/cloud-sync.test.mjs#L714-L732)

1. An attempt starts with a usable tempo.
2. Its GET is delayed.
3. The garden acquires an unusable tempo.
4. GET returns `null`.

The `null` row says to send. The held row says nothing was read. Neither describes this state.

Similarly, a held tempo must not conceal an observed account replacement, and a failed refresh while the same account remains cached must not turn a held tempo into an outage.

**Require** explicit precedence. Check run ownership first, then account loss, then the applicable read and tempo conditions. Recheck the actual outgoing copy immediately before serialization. Allow a held outcome after a read, preserve the existing held-line behavior, and keep the corrected garden eligible for its checked retry.

### 9. Low — The documentation rule still conflates loads and first-save rechecks

[Design, documentation](reviews/TUN-122-empty-cloud-garden.md#L586-L589)

The proposed three-way description says a restorable garden replaces the local one and `null` sends nothing. Those statements describe ordinary loads. A first-save recheck behaves differently in both cases.

**Require** documenting ordinary sign-in/resume, authorized first-save recheck, and failed recovery separately. Include the distinction between `found` and `unreachable`, and the retained description after a failed Open.

## Notes — no separate required change

- **Landing Sign out.** Selecting and validating one user object addresses the unchecked second selection. I verified that the vendored library also removes `LastAuthUser` unconditionally and keys tokens by username. The stated limitation is real, including the reused-name case. The test should distinguish preventing selection of Bea from guaranteeing atomic cross-tab logout.
- **Exact current-copy equality.** I accept this position, provided restorability is checked first and equality uses the server's normalized representation.
- **One retry for genuinely newer play.** Reasonable once the authorization exception in finding 2 is explicit. It must not become a self-sustaining retry loop.
- **Simpler shape.** Keep an account-bound first-save coordinator with one outstanding operation, a pending progress revision and immutable sent-copy evidence. Let it alone decide settlement and follow-up. Have `signedInRun` translate its final result into the card or Home outcome. Retain an independent ordinary PUT helper that cannot settle first-save state. This avoids spreading ownership across `firstArrived`, `signedInRun` and multiple promise continuations.
- **Other send paths.** The production progress writers I found are `signedInRun` and the `scheduleCloud` timer, both through `cloudPush`. Song requests affect presentation. I found no independent progress PUT path that requires another coordinator.

## 2. Round 2 coverage

| # | Finding | Assessment |
|---|---|---|
| 1 | Overlapping first-save reads | **Covered** within a run. Cross-run sends and the handoff still need findings 5–6. |
| 2 | Two lost acknowledgments | **Not fully covered.** Recognition is fixed, but the card's result for the intervening ordinary save is unspecified. |
| 3 | Song request restores false empty message | **Not fully covered.** The failed GET is covered. A failed initial lookup is not. |
| 4 | Throwing recovery lookup | **Not fully covered.** The intended rollback is correct, but asynchronous exceptions and queued retries remain unresolved. |
| 5 | Landing Sign out selects twice | **Covered** for the original double-selection defect, subject to the documented SDK limitation. |
| 6 | Broken TUN-128 success fixtures | **Covered.** Both repairs are named. The independent joining-account test also needs protection. |
| 7 | Contradictory operating documentation | **Not fully covered.** Ordinary loads and authorized rechecks still need separate descriptions. |

## 3. Additional tests the design should name

All seven round-2 missing tests are listed. Keep them. The following are additional cases that the proposed row-by-row coverage does not establish.

1. **Account loss while joining.** Preserve [the existing TUN-128 test at line 1895](tests/cloud-sync.test.mjs#L1895), including its ordering. Repeat with nobody and a replacement subject.
2. **Queued save during failed Use.** Fire the real debounce while the recheck is held. Fail each lookup and the GET separately. Restore connectivity and assert zero automatic PUTs until a second confirmation.
3. **Previous copy confirmed, newer PUT fails.** Exercise 10 → 11 with a 503, a rejected fetch and a lost acknowledgment. Check the actual card buttons and message, then verify successful recovery.
4. **Follow-up accounting.** Change progress before serialization, after serialization, and after the response but before the caller consumes it. Exercise both fired and unfired timers. Assert exact request counts and final payloads.
5. **Stalled operations and callback throws.** Hold each lookup, GET body and PUT indefinitely. Throw from a deferred lookup callback. Verify released UI locks, settled callers and harmless late completions.
6. **Same-subject run replacement.** Hold the original first PUT, replace the run, attempt a newer first save and deliver responses in reverse order. Reload and verify the newer garden survives.
7. **Offline before GET, then successful songs.** Repeat the uncertainty test at every pre-read lookup for Use and Open, including reopening Home.
8. **Tempo changes during the first GET.** Exercise valid → held and held → corrected, with a concurrent account switch and with an offline refresh.
9. **Stale successor cleanup.** Replace the run between an attempt's completion and its follow-up. Assert no old retry, no clearing the new run's outstanding state, no stale status and no revocation of the new account.
10. **Repeated failures with newer play.** One additional save permits exactly one additional attempt. With no further play, failures stop generating requests.

For the two rewritten TUN-87 tests, explicitly assert that the second PUT occurred and failed. Moving the original response earlier alone could make their success assertions pass without exercising the intended failure.

## 4. Verdict

**Build it with the changes above.**

The central design is sound. The authorization, completion and lifetime rules need to be settled before implementation, particularly findings 1–5. None requires reopening option A, changing the backend or revisiting the accepted two-device race.

</details>

**My answers.** All nine agreed, none disputed. 4, 5 and part of 3 overturn positions the design took.

1. **High, joining — agreed.** A save that would join checks the account first, at once; a mismatch ends the run.
2. **High, Use retried unasked — agreed.** A pressed button that sent nothing goes back to waiting before anything else
   happens; saves that had joined are dropped with it.
3. **High, "arrived" is not "saved" — agreed.** They are two answers. The caller hears "saved" only when the garden confirmed
   is the garden here now, compared by content; a newer garden goes up first, as part of the same save.
4. **High, an attempt that hangs — agreed.** Each stage waits 20 seconds at most. A send that takes longer is still
   remembered as out. The lookups also catch what is thrown inside their callbacks.
5. **High, late sends across runs — agreed.** The tab remembers every send still out, by account, whatever run made it. A
   first save waits for them before it reads. Left over: a send whose connection broke may still arrive later; the page
   can't know.
6. **Medium, the follow-up — agreed.** One loop owns it. A queued save is cancelled only when what it would send is
   already confirmed, or is part of what goes up next.
7. **Medium, what the row knows — agreed.** It remembers whether the last press could be carried out, whatever stopped it.
8. **Medium, precedence — agreed.** Run, account, tempo, read; then the tempo once more, just before the send.
9. **Low, documents — agreed.** Three cases, told apart.

**Simpler than designed:** the list of sent copies is only capped, not emptied on success, since recognising an older copy
of our own can overwrite nothing foreign; and "unread" and "unknown" are one outcome, told apart by whether anything was sent.

## What was built for the first save

`js/cloud.js` follows the design as amended by the nine answers. `_first` holds the one attempt (`asked`: which button gave
permission; `sent`: whether anything went; `out`: the attempt under way; `again`: newer play joined it; `confirmed`: the
garden the cloud is known to have). `firstSave` starts an attempt or joins one, `firstAttempt` says how one ended, and
`firstRun` alone decides what follows:

| How it ended | What follows |
|---|---|
| arrived, or ours (this garden, or one this tab sent, was there) | Settled. "Saved" only if that garden is the one here now; newer play goes up once, as part of this save or by its own queued one |
| found (another garden), unreachable (one the game can't restore) | Nothing sent, now or later in this visit; Home says which |
| unsettled, after a press that sent nothing | Back to the row and its button; no later save sends |
| unsettled otherwise | One more try if newer play joined; else the next save tries, and reads again |
| held (tempo, D18) | Nothing sent, and not an outage |
| lost (account changed or gone) | The run ends (TUN-128) |

**Choices the design left open:** a wait is 20 seconds per attempt, not per call; a press on *Open the cloud garden* has the
same limit; only a garden confirmed by content counts as saved on the card.

**Tests.** The `TUN-122 first save` tests in `garden-card.test.mjs`, numbered by round 2 finding and by design case. Two
TUN-87 tests in `cloud-sync.test.mjs` were reordered, since a newer save now waits for the first; two TUN-128 fixtures there
now answer the read with an empty account and check that the PUT went (round 2, finding 6).

**Mutation check:** 28 mutants of the new code. The first run caught 25. The other three showed gaps in the tests, not the
code (a throw inside a lookup's callback after it had returned; a follow-up send that never answers; an account replaced just
as an attempt settles, with no newer play). Cases were added, and all three are now caught.

**Checks on the merged build** (`origin/main` with TUN-173 in): syntax check; full suite 1,863 tests, 1,856 passed, 6 skipped,
1 failed: a time-budget test of the backend's cost switch, untouched here, over its limit (472 ms) while other test runs
shared the machine. Its file passed alone straight after, 23 of 23. A two-device walk in headless Edge, with sign-in and
the cloud stood in for: every step passed, no page errors, a press with the cloud down and a save after it included.
Not checked: the real cloud, a real phone, `file://`.

### PR review round 3 of at most 4 — head `d3b6160` — changes requested; the loop stopped for good

`gpt-6.3-astra`, effort high, through `ask.sh`. Four High, one Medium, one Low, six missing tests. By the owner's stop rule
(D42) nothing below is fixed.

<details><summary>GPT's findings, verbatim</summary>

## 1. Required changes

1. **High — A timed-out first PUT can strand newer progress.**  
   `js/cloud.js:226–231,264–282,290–291,311–316`

   - Send level 10 and hold its PUT beyond 20 seconds.
   - Save level 11 while level 10 is outstanding. The save joins the attempt.
   - The first attempt times out. Its successor waits for the outstanding PUT and also times out.
   - Level 10 now commits successfully. Make no further edits and reload.

   Level 10 replaces level 11. The successor consumed the pending save without ever attempting to send it. The late completion merely removes the entry from `_sends`.

   **Require** retaining pending newer progress across the wait for a known outstanding send. When that send finishes, resume the checked save if the run and account still own it. Release interactive callers independently of that pending work.

   This requires neither a broken connection nor another device.

2. **High — The first save's internal follow-up can race a newer save.**  
   `js/cloud.js:242–255,267–274,324–327`

   - A first PUT of level 10 is outstanding. Level 11 joins it.
   - Level 10 succeeds. `firstRun` clears `_first` and starts `sendProgress(f)` for level 11.
   - Hold that follow-up PUT. Advance to level 12 and let its debounce fire. It now takes the ordinary save path.
   - Commit level 12 first, then level 11. Reload.

   The cloud contains level 11. The first-save operation was still awaiting its own follow-up when it allowed the competing writer.

   There is also a duplicate-send ordering. Hold the follow-up's token lookup, queue level 12, then release the lookup before its debounce fires. The follow-up includes level 12, but its timer subsequently sends level 12 again.

   **Require** keeping ownership of pending progress through the internal continuation, including its token lookup and PUT. Consume queued work covered by the confirmed copy and preserve anything newer. A timed-out continuation must not subsequently initiate an unchecked duplicate PUT when its token arrives.

3. **High — Timeout paths can forget an account loss.**  
   `js/cloud.js:201–214,258–266,286–303`

   - Ann's first-save GET stalls and the attempt times out. The sign-up run remains eligible to retry.
   - Another tab selects Bea.
   - The old GET returns. `cloudPull` observes Bea and returns `{ lost:true }`. Its `Promise.race` already finished, so nobody consumes that result.
   - Ann returns to shared storage. The next scheduled save can read and upload without a fresh sign-in.

   A related gap exists while waiting for `_sends`. A new attempt can spend its entire deadline waiting at line 291 and report an outage without checking the cached account. If the cloud was already marked resting, there need not even be a validating redraw.

   **Require** checking ownership before and after the outstanding-send wait, including timeout, and preserving an observed account loss from a late lookup or read while its original run remains current. Never revoke a replacement run.

4. **High — Interactive authentication and ordinary sign-in can still hold the interface indefinitely.**  
   `js/garden-card.js:57,64,72,141–145`; `js/cloud.js:423–424,442,567–582`

   - Fail a card upload. Press **Try again**.
   - `createGarden` reauthenticates because the failed upload cleared `a.signedIn`.
   - Let `cogSignIn` never settle. The 20-second protection is never reached. The modal remains busy and Done remains disabled.

   Similarly, submit Home's sign-in form and let authentication, the initial session lookup, or the GET body never finish. Ordinary sign-in uses `p=>p` at line 423. Even superseding that run does not settle the old promise or release its contribution to `authBusy`.

   These unbounded waits predate parts of this delta, but the agreed interactive-operation guarantee remains incomplete.

   **Require** bounded interactive waiting through authentication and progress loading, with guarded late completions and release of superseded callers. Preserve the card's existing uncertain-sign-up recovery semantics.

5. **Medium — A failed retry after a held tempo leaves Home displaying the wrong action.**  
   `js/cloud.js:279–282,296–303,439–440,481–484`

   - Press **Use this device's garden** with a held tempo. The operation returns `held`, retaining `_first` and its original `asked` value.
   - Correct the tempo with Home visible. Let the scheduled retry's GET fail.
   - `cloudCall` redraws the still-ready row. Line 280 subsequently changes the state to `waiting`, clears `_first` and returns without redrawing.

   Home can now promise another automatic attempt while `scheduleCloud` refuses every later save. The recovery button is absent until another redraw.

   **Require** publishing the waiting transition wherever it occurs, including background retries following a held outcome. The displayed explanation and available button must match the resulting write permission immediately.

6. **Low — The operating documentation still misstates two first-save outcomes.**  
   `backend/README.md:503–513`; `DESIGN.md:343`

   A read finding this tab's previous level-10 copy can require a level-11 PUT, which can fail. The backend document describes that read simply as “saved.” A Use PUT that receives no answer can also leave retry authority intact, despite the documentation saying an unanswered press sends nothing and retains its button.

   **Require** distinguishing confirmation of an older copy from confirmation of current progress, and a failed check before sending from an unconfirmed PUT.

### Notes — no separate change required

- I found no remaining bypass of restorability checking in the original overlapping-GET scenario.
- The landing action now validates and signs out the same user object. The previously documented Cognito storage limitation remains.
- I have excluded the settled TUN-177, TUN-179 and TUN-149 cases.
- This was a read-only static review of both specified diffs at the requested head. I did not execute PR code or rerun the suite.

## 2. Previous findings

### Round 2

| # | Finding | Assessment |
|---|---|---|
| 1 | Overlapping first-save reads | **Resolved.** Concurrent saves join the outstanding decision. |
| 2 | Two lost acknowledgments | **Resolved.** Ordinary follow-up copies are recorded and recognized. |
| 3 | Song success restores false empty message | **Resolved.** `_askFailed` survives unrelated cloud calls. |
| 4 | Throwing recovery lookup | **Resolved.** Synchronous and deferred callback exceptions are handled. |
| 5 | Landing Sign out selects twice | **Resolved.** One selected user object is used. |
| 6 | Broken TUN-128 success fixtures | **Resolved.** Both now require successful uploads before the switch. |
| 7 | Contradictory operating documentation | **Not fully resolved.** Ordinary loads are corrected. Required change 6 remains. |

### First-save design review

| # | Finding | Assessment |
|---|---|---|
| 1 | Account change while joining | **Resolved.** Joining checks the cached identity synchronously. |
| 2 | Failed Use retried without another press | **Resolved.** The unsent failure rolls back before processing joined work. |
| 3 | Arrival versus current garden saved | **Resolved.** The card awaits the newer upload and compares confirmed content. |
| 4 | Indefinite waits and late completions | **Not resolved.** Required changes 1, 3 and 4. |
| 5 | Known outstanding first PUT across runs | **Resolved.** Replacement first attempts wait for same-subject sends. |
| 6 | Follow-up ownership and debounce accounting | **Not resolved.** Required changes 1 and 2. |
| 7 | Failure before the progress read | **Resolved.** Initial lookup failures persist independently of song availability. |
| 8 | Account and tempo precedence | **Not fully resolved.** The second tempo check works. Required changes 3 and 5 remain. |
| 9 | Documentation of distinct recovery outcomes | **Not resolved.** Required change 6. |

## 3. Missing tests

1. **Late successful PUT after both deadlines.** Hold level 10, join level 11, expire both waits, then complete level 10. Make no additional edit. Require level 11 to reach the cloud and survive reload. The existing test at `tests/garden-card.test.mjs:1885–1889` makes another edit that masks this case.
2. **Third save during the internal follow-up.** Hold the level-11 follow-up, fire level 12's debounce, and attempt reverse completion. Require level 12 on reload.
3. **Follow-up token lookup and debounce.** Queue a newer garden during that lookup. Exercise the timer before and after lookup completion, including a late lookup after timeout. Require exactly one PUT of that garden.
4. **Account loss after timeout.** Let a timed-out GET observe nobody, Bea, or a replacement subject. Restore Ann before the next save. Require revoked authority and zero subsequent PUTs. Repeat during the outstanding-send wait.
5. **Interactive operations that never settle.** Hold card reauthentication, Home authentication, ordinary sign-in's session lookup and GET body individually. Verify released controls, `authBusy`, supersession and harmless late answers.
6. **Held Use followed by failed correction.** Keep Home open, correct the tempo, fail the checked retry, and inspect the existing panel without reopening it. Require the uncertainty message, operational Use button and zero automatic writes until reconfirmation.

## 4. Verdict

Changes requested d3b61605e2f6ed576c5baa73f35390d83bab585f

</details>

**My answers.** I agree with all six; none disputed. I ran 1 to 5 against the build in a throwaway copy, and each happens:

| # | What I saw |
|---|---|
| 1 | Level 10's send took over 20 s, level 11 was never sent, the cloud kept 10. A reload would bring 10 back. |
| 2 | Level 12 landed, then the held level 11 landed over it: cloud 11, device 12. |
| 3 | After the timeout the account changed and came back; the run stayed allowed to write, and the next save went up (after a read of the cloud). |
| 4 | The card's *Try again* with a sign-in that never answers: *Done* stays disabled. Home's sign-in with a read that never answers: Home can't be left. |
| 5 | The run is back to waiting, but the row still says the game tries again with the next save, and has no button. |

In none of the five did a garden from another device get replaced. 1 and 2 can cost this device's newest play. **Which are
new:** 1 is (before this PR every save went out at once). The race in 2 is in the live game for any two saves, by reading
`cloudPush` on `main`: nothing there orders them. GPT says parts of 4 predate this delta.

**Rounds:** 3 used, none skipped.

### Open question for the owner (after round 3)

Findings 1 and 2 are one weakness: only the first save is taken one at a time, and ordinary saves aren't. How should this go on?

- **A)** A new ticket, size L, that GPT designs: one queue for all of a device's progress saves, the first one included. This
  PR stays a draft until then, and takes that queue in place of its own first save. **My pick:** two rounds in a row found
  a new High in timing between saves, and a narrower fix leaves the ordinary saves racing.
- **B)** Fix the six findings here, then round 4, the last one allowed.
- **C)** Merge this as it is and file the six findings as tickets. It already stops the loss the ticket is about, but adds
  finding 1.

**Answered** (owner, 2026-12-28, relayed by the coordinator): "D44: A, new L ticket, #265 waits." The ticket is TUN-180, which
blocks this one. PR #265 stays a draft with round 3's six findings open, and takes TUN-180's queue in place of its own first
save. No more source work here until TUN-180 is in `main`.

**To resume then:** merge `origin/main`; replace `_first`, `firstSave`, `firstRun`, `firstAttempt`, `putProgress` and
`sendProgress` in `js/cloud.js` with the queue, keeping the rule that a first save reads before it sends; go through the six
findings with TUN-180's design, which says which of them are left for this PR; add their six tests; correct the two documents
(finding 6). One review round of the four is left.
