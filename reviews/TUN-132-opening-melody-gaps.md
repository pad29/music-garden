# TUN-132 — Close the last timing gaps in a level's opening melody

Branch `ao/opening-melody/root` · Size M · follows TUN-125 (`reviews/TUN-125-opening-melody-once.md`, round 5)

The cases are GPT's round-5 findings on PR #178, quoted in the ticket. M2 (a field tap inside the half-second wait)
is TUN-133 and out of scope. The owner's decisions on TUN-125 (D7, D12, "always silence" after a reload) bind this.

## Plan (Claude)

All source changes stay in the opening block at the top of `js/level-engine.js` and the 🔊 Listen handlers in
`js/playback.js`. Nothing in `renderStage` (TUN-151's area today), `js/cloud.js`, `js/boot.js` or `js/home.js`.

**M1 — Listen after a quiet reload, then a sign-in onto the same stage, plays it again.** The sign-in's same-stage
exception (`openingSilenced && authBusy` in `openingFor`) revives an entry the reload silenced. Listen spends the
entry but leaves `openingSilenced` set. Fix: `cancelOpening()` — "spent" (Listen's press and click, ▶ Play) —
also clears `openingSilenced`. A spent entry is never revived. This covers ▶ Play on 6/9 after a quiet reload too
(its field plays the pre-placed call), the same gap one button over.

**M3 — Home revives an expired suspended wait.** Two routes: (a) the clock's `running` arrives while Home is up
after the half-second: `clockStarted` returns on `homeUp()` before it checks expiry, so `openingWaits` survives and
Close's `releaseOpening()` replays it; (b) no `running` at all: the wait expires, the player opens Home and closes
it, and `releaseOpening()` takes the stale `openingWaits`, whose new `openingDue` gets a fresh window and Close's
click starts the clock. Fix: expiry is checked first, everywhere the wait is read —
- `clockStarted`: if `performance.now() > openingUntil`, drop the wait (Home or not), before anything else;
- `releaseOpening`: the same check before it takes `openingWaits`.
And so that a wait whose clock **did** start behind Home inside its half-second (today's test "…and Home opened in the
same moment the clock starts") keeps its post-Close behaviour however long Home stays up: when `clockStarted` finds
the clock running with Home up, the wait becomes a Home hold (`openingUntil = Infinity`), as `openingDue` already
does for a phrase whose deadline finds Home up.

**M4 — an interruption that begins during a suspended wait inherits the half-second.** Fix: in `clockStarted`, a
`statechange` to `"interrupted"` while the wait is still live (not expired) sets `openingUntil = Infinity`, as an
interruption already in effect at the 350 ms deadline does. Expired first → dropped, never revived by a later
interruption.

**L1 — an abandoned keyboard Listen press spends the opening.** Today Space/Enter `keydown` calls `cancelOpening()`.
Fix: a key press on Listen **holds** the opening instead of spending it (a flag, `openingKeyHeld`):
- `keydown` (Space, Enter) sets it. While it is set, `openingDue` holds the melody (`openingWaits`, no deadline), as
  behind Home, and `clockStarted` holds it too (a `running` arriving mid-press);
- Listen's click clears it and spends the opening (as today), so a press that clicks gives Listen's copy only — the
  round-4 Space-spanning-the-deadline case stays at one;
- `blur` on Listen with the flag set (focus moved away, so the browser drops the press and sends no click) clears it
  and calls `releaseOpening()`: the opening plays once after the 350 ms pause, or is dropped if its half-second had
  already run out.
The flag is a property of the press, not of the entry: `leaveOpening` does not clear it (a cloud redraw onto another
stage mid-press must still be held, or that press would end in two copies).
The pointer path is unchanged (`pointerdown` still spends): an abandoned **pointer** press (down on Listen, dragged
off) also loses the opening. GPT never raised it; it is the same class as L1. I propose to leave it and file it to
Backlog rather than widen this ticket (it would need a document-level `pointerup`/`pointercancel` watch).

**L2 — an overlapping failed form sign-in makes the boot restore audible.** My reading of current `main`: TUN-128
(merged after GPT's round 5 on 43e0943) made `signInWith` drop an outstanding run at its start
(`if(_syncRunOut && _syncRunOut===_cloudRun) dropSync();`, `js/cloud.js:316`). In GPT's sequence the boot restore's
run is out when the form is submitted, so it is dropped and its pull never draws. I expect GPT's test to **pass on
today's code**. Plan: write GPT's test exactly as described (boot lookup or pull deferred, Home's form submitted,
authentication held then failed, the boot answer released, Close), confirm it, keep it as a regression test, and
mutation-check that removing the `dropSync()` line fails it. No source change for L2 unless the test fails. If it
fails, the fix is to make the exception specific to the form's draw: a flag set only around the form run's
`applyProgress()` in `js/cloud.js`, in place of the global `authBusy` in `openingFor`.

**Missing tests (Low):** (1) Listen while a real suspended wait is live — a deliberate entry's `openingDue` on a
suspended clock, Listen's `pointerdown`, `running`, the click → one manual phrase; (2) Enter activation — keydown
Enter just before 350 ms, its click dispatched on keydown, past the deadline → one phrase. Both should pass on
today's code (they pin behaviour, and they must keep passing after L1's change of the keydown path).

## Tests (`tests/opening-melody.test.mjs`)

One per case, written first and run on today's code; each of M1, M3 (a), M3 (b), M4, L1 must fail there. Timing tests
run under both resume behaviours (`RESUME_MODES`).
- M1: quiet reload on 6/9, Listen (pointerdown + click), Home, the form's sign-in onto 6/9, Close → total one.
  Variant: ▶ Play instead of Listen → zero automatic copies after Close.
- M3 (a): a navigated entry on a suspended clock whose `resume()` is refused (activation expired); 600 ms; Home; the
  clock starts (`running`) with Home up; Close; past the pause → zero.
- M3 (b): the same, with no `running` before Home; Close (a click, so the clock can start) → zero.
- M3 keep: the clock starts behind Home inside the half-second; Home stays up 2 s; Close → once.
- M4: a navigated entry on a suspended clock; `interrupted` at +200 ms; recover at +1000 ms → zero during, one after.
  Variant: `interrupted` after the half-second ran out → zero on recovery.
- L1: Space keydown at 340 ms, blur, keyup (no click) → one automatic call. Variants: blur after the deadline (held,
  then once); the completed press (keydown, click) → Listen's copy only; a press, then a cloud redraw onto another
  stage, then the click → Listen's copy only.
- L2: GPT's sequence (above) → silent after Close.
- The two Low tests.
Every new line mutation-checked by hand: remove it, a test fails.

## Risks

- `openingUntil` now changes in `clockStarted` (to Infinity) as well as in `openingDue`. A Home hold or an interruption
  hold has no deadline: if the clock never starts, the melody waits until the entry ends, as today's interruption
  hold does.
- `interrupted` → `suspended` → (no `running`) on iOS: with the hold at Infinity, a later unrelated tap's `resume()`
  could start the clock and bring the melody with it (M2's shape). Today an interruption at the deadline already
  has this property; I do not change it.
- The keyboard hold adds a third reason to hold (Home, an interruption, a key press). `releaseOpening` is the one
  exit for Home and the key press; if Home closes while a key is held (not reachable by keyboard focus, but by a
  script), `openingDue` re-checks the flag and holds again until blur or the click.

## Questions only the owner can answer

None. The pointer-abandon analogue of L1 goes to Backlog (above) unless GPT shows it belongs here.

## Design review (gpt-6.2-astra, through `ask.sh`), on the plan above

<details><summary>GPT's design review, verbatim</summary>

**M1, M3 and M4 close their reported sequences. L1 closes the Space→Tab sequence on a running clock, but its blur handler can give a suspended opening a second 500 ms window. L2 is already fixed.** I found no High or Blocker. Two Medium findings warrant changing the plan before implementation.

### Findings by case

| Case | Severity | Review |
|---|---|---|
| **M1 — Listen, then same-stage sign-in** | **Medium** | Clearing `openingSilenced` when Listen clicks or ▶ Play starts closes the double. Clearing it in every `cancelOpening()` call also introduces a lost opening. Reload silently on 6/9, press the primary pointer on Listen, drag off and release without a click, then sign in through Home onto 6/9 and Close. Today the sign-in plays once. Under the plan it plays zero times, although the player never heard the call. Keep pointerdown’s immediate cancellation of pending audio, but preserve the quiet-reload flag until an actual Listen click or Play start. This fits the edit boundary. [Opening state](js/level-engine.js:23) · [Listen handlers](js/playback.js:373) |
| **M3 — Home revives an expired wait** | **Medium** | The two expiry checks close both routes. A suspended wait started at entry time **350 ms** expires at **850 ms**. Open Home at 950 ms, then either deliver `running` behind Home or Close before delivering it. Both must stay silent. Conversely, `running` delivered behind Home at 800 ms earns the post-Close call even if Home stays open for seconds. Apply the expiry check only to `openingWaits`. A still-pending `openingNotes` timer has no 500 ms deadline, and `openingUntil` can contain zero or a previous entry’s timestamp. [Opening and release paths](js/level-engine.js:26) |
| **M4 — interruption during a suspended wait** | **Medium** | The change works if the `interrupted` notification is processed while the wait is live. Wait starts at 350 ms, interruption arrives at 550 ms, recovery arrives at 1,350 ms: zero bookings before recovery, one afterward. An interruption first delivered at 851 ms must leave the opening expired. Process this transition even while Space is held. The plan’s stated `interrupted → suspended → later resume` risk also becomes reachable for a mid-wait interruption. That follows from granting it the existing interruption behavior and does not require reopening D14. [Clock listener](js/level-engine.js:35) |
| **L1 — abandoned Space** | **Medium interaction; Low original defect** | Holding through 350 ms and releasing on blur fixes the reported running-clock case. Reusing Home’s `releaseOpening()` for every blur is the defect. It starts a fresh 350 ms timer, whose callback can grant another 500 ms. The concrete failures are below. [Proposed keyboard behavior](reviews/TUN-132-opening-melody-gaps.md:36) · [Current release implementation](js/level-engine.js:45) |
| **L2 — failed form overlaps boot restore** | **Low, already fixed** | I verified the claim with the current harness and an independently delayed first session lookup and authentication result. Releasing boot while the real `signInWith()` was still pending produced **zero `applyProgress` calls and zero phrases** after failure and Close. Making `dropSync()` a no-op in memory produced **one draw and one phrase** under the same ordering. |
| **Low test — Listen during a real suspended wait** | **Low** | Correct coverage, already green today. Establish the live wait at 350 ms, press the pointer at 450 ms, deliver and settle `running`, assert **zero notes before click**, then click and require one whole phrase on a running clock. In the dropped-resume model, `page.gesture()` alone cannot deliver `running`. Drive the fake clock transition explicitly. [Audio fake](tests/opening-melody.test.mjs:30) |
| **Low test — Enter activation** | **Low** | Correct coverage, also green today. At 340 ms deliver Enter keydown and its click in the same turn. Require the whole phrase **at the click**, then advance past 350 ms and require the total to stay one. The final count alone also accepts a lost manual click followed by an automatic call. The stub button does not synthesize native activation. [Button fake](tests/opening-melody.test.mjs:74) |

### The keyboard hold needs a different release rule

1. **Medium — blur renews a finite wait.** Start a refused suspended wait at 350 ms, due to expire at 850 ms. In the dropped-resume model, press Space at 700 ms and Tab away at 800 ms with the clock still suspended. The proposed release runs `openingDue()` again at 1,150 ms. If resume succeeds then, the call plays late. If resume is refused again, deliver `running` at 1,200 ms and the call still plays. Both are outside the original window. There was no Home visit and no interruption. This extends the half-second rule even with M2 left untouched.
2. **Medium — a timely recovery can also be lost.** Start the same wait, press Space at 450 ms, deliver `running` at 500 ms, keep holding, then Tab away at 900 ms. The call earned playback at 500 ms and must survive abandonment. Merely returning from `clockStarted()` while the key is held lets blur discard it as expired. Conversely, granting every key-held wait `Infinity` revives the first case. A third useful ordering is Space at 340 ms with the clock suspended at 350 ms. Taking the proposed no-deadline key branch there bypasses the ordinary resume attempt and cutoff altogether.
3. **Low — early abandonment moves an untouched timer.** Space at 340 ms and blur at 345 ms moves a running-clock opening from 350 to 695 ms under the plan. Nothing had yet prevented the original timer from doing its job. Leave that timer alone. Home Close is the operation with the established fresh 350 ms pause.

The simpler rule is for Space to **defer booking while the native click is still possible**. Let the entry timer, suspended cutoff and interruption notifications keep their usual meanings. If the clock qualifies while Space is down, retain the ready phrase. A click spends it. Blur releases only a phrase that was actually withheld, subject to Home still being visible and the clock still being eligible. Keep the press across a melody-to-melody redraw, while the entry continues to own the notes. Enter’s click already occurs on keydown, so it needs no persistent hold for the event order specified in this ticket.

### L2 ordering and scope

Boot calls `onSignedIn(false)` synchronously. `signedInRun()` allocates its run before its first await, and the wrapper records `_syncRunOut` before user input can interleave. A valid form submission invalidates that run before awaiting authentication. Both the first lookup and the pull check the run before progress can be applied. If boot draws first, `authBusy` is still zero at that draw. I found no other user-event ordering that produces round 5’s L2 on this tree. The proposed `cloud.js` fallback is outside today’s boundary and unnecessary. [Boot restore](js/boot.js:137) · [Run registration and checks](js/cloud.js:192) · [Form invalidation](js/cloud.js:315)

**Low — correct the planned L2 test order.** Release the **first session lookup while authentication is still pending**, settle boot, then fail authentication and Close. Failing authentication first clears `authBusy` and lets the test pass with `dropSync()` removed. Delaying only the pull also misses the exact UI path: by then `cloudOn` is true and opening Home shows the signed-in row. The existing cloud-sync test already demonstrates how to hold the first lookup. [Home auth rendering](js/cloud.js:243) · [Existing delayed-lookup test](tests/cloud-sync.test.mjs:1364)

**Low — pointer abandonment belongs in Backlog for an already-pending automatic opening.** That loss exists today and fixing drag-off or `pointercancel` generally would widen L1. The **new** quiet-reload → abandoned pointer → successful sign-in loss belongs in M1 now. Preserving the reload flag on pointerdown handles it without a document-wide pointer watcher.

### Tests still needed

- **Medium — distinguish the baseline failures from preservation tests.** M1, both M3 revival routes, live M4 and abandoned Space should fail today. L2, both requested Low tests, timely `running` behind Home, and interruption after expiry should pass today. For M3(b), keep `running` undelivered through Close so only `releaseOpening()` can reject the stale wait. Measure every “+500 ms” from the 350 ms callback.
- **Medium — exercise all three keyboard clock outcomes.** Test blur while the original suspended wait is live, blur after it expires without recovery, and blur after a timely `running` or `interrupted` notification. Include the held-key-at-350 case. Assert zero automatic bookings while frozen or interrupted. Run the timing cases under both resume models.
- **Low — make press cleanup observable.** After a completed Space click, enter another melody stage without a compensating blur and require its automatic opening. For the mid-press cloud redraw, use distinguishable phrases, advance beyond the **destination’s** 350 ms deadline before click, assert silence, then require only the destination phrase. Otherwise deleting the cross-redraw hold can still pass. Also exercise primary pointerdown spending the pending notes followed by keyboard blur, so blur cannot resurrect them.
- **Low — check overlapping holds at the actual release points.** If Space is abandoned while Home still covers a ready phrase, require silence through the blur and one call only after Close’s full pause. If interruption recovery arrives while Space is held, require silence through recovery, followed by one manual copy on click or one automatic copy on abandonment.
- **Low — mutation-check behavior that can differ.** The existing `leaveOpening()` already clears `openingSilenced`; retaining that assignment after moving it into unconditional cancellation makes one clear redundant. Likewise, the native-order Enter test cannot detect removal of an Enter-only hold that the same-turn click immediately clears. Remove redundant state changes instead of adding tests of internal flags.

All **57 existing opening-melody tests passed** on this tree. The L2 comparison ran in memory. No files changed. The full suite, native browser activation and owner guest playtest remain implementation checks. The findings above can be addressed within the opening block and Listen handlers, with `renderStage`, Home, boot, cloud and `file://` loading untouched.

Plan needs changes

</details>

(Its links' absolute worktree paths were made repo-relative; nothing else changed.) No High or Blocker.

### My answers — all agreed; the build follows the plan as amended here

1. **M1, Medium — clearing `openingSilenced` in every `cancelOpening()` loses the opening after an abandoned
   pointer press. Agreed.** Only an actual Listen click or the ▶ Play button marks the entry heard
   (`spendOpening()`); `pointerdown` still cancels what is pending, and leaves the reload's mark. Test added: a quiet
   reload, a pointer press on Listen with no click, a sign-in onto 6/9 → once after Close.
2. **M3, Medium — the expiry check applies to `openingWaits` only. Agreed.** `releaseOpening` drops a held wait whose
   half-second ran out, and never looks at a pending `openingNotes`. The 2 s Home test pins "running behind Home at
   800 ms earns the post-Close call".
3. **M4, Medium — handle `interrupted` even while Space is held. Agreed:** `clockStarted` checks expiry, then the
   interruption, before Home or a key press. The `interrupted → suspended → later resume` risk stays as the plan says
   (it is the existing interruption behaviour).
4. **L1, Medium ×2 and Low — blur must not renew a finite wait, must not lose a phrase that earned its booking, and
   must not move an untouched timer. Agreed; the keyboard hold is replaced by GPT's rule.** A Space press defers only
   the **booking**: the entry timer, the suspended half-second and interruptions keep their meaning. Where a phrase
   would be booked (`openingDue` on a running clock, `clockStarted` on `running`) while Space is down, it is kept
   aside instead (`openingReady`). The click spends it. Blur — focus moved, so no click will come — or a `keyup` that
   brought no click books the kept phrase through `openingDue` (Home still up → held; the clock gone → its wait), and
   nothing else. The key-down flag belongs to the press, so a redraw mid-press keeps it; the kept phrase belongs to the
   entry, so a redraw or a `pointerdown` drops it. Enter needs no hold: its click comes on keydown, which already
   spends it, so Enter leaves the keydown handler.
   The `keyup` exit is mine, not GPT's: without it, a Space press that ended with neither a click nor a blur would
   leave the flag set and hold every later opening. It runs one task after `keyup`, after the click a browser
   dispatches on release.
5. **L2, Low — already fixed; correct the test order. Agreed.** The test now holds boot's first session lookup (Home
   shows the guest row), submits the form with authentication held, releases the lookup, then fails authentication,
   then Close. No `cloud.js` fallback.
6. **Pointer abandonment, Low — Backlog. Agreed** (filed when the PR opens); the quiet-reload variant is in M1 (1).
7. **Tests, Medium and Low — all added:** the three keyboard clock outcomes and Space held at 350 ms, under both resume
   models; Space abandoned with Home up; an interruption recovering while Space is held; pointerdown then blur; a
   completed Space click then another entry; the mid-press redraw past the destination's deadline; the Enter test
   asserting the phrase at the click; the suspended-wait Listen test asserting nothing before the click.
8. **Mutation checks — remove redundant state changes. Agreed:** `leaveOpening` keeps its own clear of
   `openingSilenced` (it is no longer in `cancelOpening`); Enter's keydown hold is not added.

## Build and tests (Claude)

Built as amended above, inside the opening block of `js/level-engine.js` and the Listen handlers in `js/playback.js`
(plus ▶ Play's one call, `cancelOpening` → `spendOpening`). Nothing in `renderStage`, `js/cloud.js`, `js/boot.js` or
`js/home.js`.
- `spendOpening()` (Listen's click, ▶ Play) = `cancelOpening()` and clears `openingSilenced`. `cancelOpening()` (Listen's
  `pointerdown`, leaving) also drops the kept-aside phrase.
- `clockStarted()`: expiry first (dropped, Home or not), then `interrupted` (no deadline), then not running → wait, then
  Home (held, no deadline), then book. `releaseOpening()` drops a held wait whose half-second ran out.
- `bookOpening()`: books, or keeps the phrase aside (`openingReady`) while Space is down on Listen. Used by
  `openingDue()` on a running clock and by `clockStarted()`. `openingKeyPress()` on Space `keydown`;
  `openingKeyGone()` on `blur`, and one task after Space `keyup` (after the release's click, if one came), books what
  was kept aside through `openingDue()`. Enter is no longer in the keydown handler (its click comes on keydown).
- `tests/opening-melody.test.mjs`: 20 new tests (77 in all), all pass. On `main`'s code (0792516) 12 fail — every
  case M1, M3, M4, L1 — and 8 pass, by design: they pin what must not change (M1 after an abandoned pointer press, the
  clock starting behind Home in time, an interruption after expiry, a pointer press then blur, a completed Space
  press, L2, and the two Low tests). `pageLoad` gained `holdLookup` / `releaseLookup()` for L2.
- **L2: no source change.** GPT's test, in the order GPT corrected, passes on `main`; with TUN-128's `dropSync()` at
  the start of `signInWith` removed it fails ("the reload stays silent"). GPT confirmed the same in memory.
- Mutation checks, by a script: 18 mutations, one per new or changed line (each `clockStarted` branch, the release's
  expiry, each key handler, each line of `bookOpening` / `openingKeyGone`, `spendOpening`'s clear, Listen's and ▶ Play's
  `spendOpening`, `cancelOpening`'s drop of the kept-aside phrase). Every one fails at least one test.
- Docs: README's "Opening melody" line, DESIGN.md's "🔊 Listen & Echo" entry, `tests/README.md` (`holdLookup`).

## Test pass (gpt-6.2-astra, through `ask.sh`, workspace-write), on 7d17784

<details><summary>GPT's test-pass report, verbatim</summary>

**Five cases failed on `7d17784`, including two double bookings I also reproduced with trusted input in Chrome 158.** All 77 existing opening-melody tests passed, including your 20.

I added 12 scenarios and ran each under both `RESUME_MODES`. The focused file finished with **91 passed, 10 failed**. The full suite finished with **1,458 passed, 10 failed, 5 skipped**. All ten failures were the new tests. The syntax check passed for all 31 scripts. The only file changed was [opening-melody.test.mjs](tests/opening-melody.test.mjs:1091).

### Failing tests

Each row failed under **both** resume models. I found no High or Blocker.

| Severity | Test | Exact sequence and observed result |
|---|---|---|
| **Medium** | An old keyup task releases a second Space press | Complete Space on Q&A 6/9. Press Space again before the first keyup’s queued task runs. Let that task run, then redraw onto the echo stage and hold past its 350 ms deadline. The game booked **one echo while the second press was down and another on release**. Expected zero, then one. Chrome reproduced both bookings. |
| **Medium** | A primary Listen press spans a cloud move | Enter Q&A 6/9 with the boot pull outstanding. Press Listen at 300 ms. Let the pull move the player to the echo stage, keep the pointer down through its 350 ms deadline, then release on the same Listen button. The game booked **one destination echo at the deadline and another at the click**. The Node test exercised the cloud restore. Chrome reproduced the double with a controlled stage change and native pointer input. This also failed against `0792516`. |
| **Medium** | Manual Listen books on an interrupted clock | Hold Space through 350 ms on a running clock, interrupt it, then release Space and click Listen before recovery. The game booked **the entire manual call during interruption**. The total was already one before recovery and stayed one afterward. Expected zero bookings during interruption, then one on recovery. This is in the manual Listen path and also failed against `0792516`. I verified it with the audio fake. |
| **Low** | Enter consumes activation but Space still holds the next entry | Hold Space on Listen, press and release Enter, then redraw onto the echo stage while still holding Space. Chrome clicked once for Enter and sent **no click** on the eventual Space release. The destination booked **zero at 350 ms** and one only after Space went up. The same test passed against `0792516`. |
| **Low** | Close loses its fresh pause when Space already holds a ready call | Hold Space through 350 ms, open Home, leave it up for one second, then Close before Listen receives blur. Blur at Close +1 ms booked the call immediately. At **+1, +349, and +350 ms**, the observed counts were **1, 1, 1**. Expected **0, 0, 1**. I reproduced this in Chrome with scripted Home and Close followed by native Tab. Ordinary pointer navigation through Home remains unverified for this ordering. |

### Passing tests

Each row passed under **both** resume models.

| Test | Observed result |
|---|---|
| Space abandonment at the suspended cutoff | `running` or `interrupted` delivered exactly 500 ms into the wait preserved one call. At 501 ms it stayed silent. |
| Home Close at the suspended cutoff | Close at exactly 500 ms preserved one call after the full 350 ms pause. Close at 501 ms produced silence. |
| Clickless keyup racing the 350 ms timer | Both task orders produced exactly one automatic call. Neither booked at 349 ms. |
| Enter during Space, same-stage redraw, then blur | Enter booked one manual call immediately. The redraw restored the call on the field. Blur added nothing, and the following package played normally. |
| Redraw onto a stage with no melody | Hiding Listen and delivering blur discarded the old ready call. The next melody package opened once. Chrome also delivered native blur when the button became hidden. |
| Play and Stop, then the player’s Next | Play spent the held call. Key cleanup added nothing, and step two booked once at its own 350 ms deadline. |
| Same-stage form sign-in while Home holds the call | Close stayed blocked during authentication. The redraw restored the field, Home stayed silent, and the call played once exactly 350 ms after Close. |

**I would keep the clickless-keyup exit. Its callback needs to belong to the press that scheduled it.** Chrome delivered the ordinary Space click on release before cleanup, and the clickless timer race passed in either order. The failure occurred when the *next keydown* beat the previous cleanup. The Enter result also disproves the claim that eventual keyup or blur always clears `openingKeyDown` soon enough.

I disagree with **none of your 20 expected outcomes**. Two descriptions overstate what they establish. The completed-Space test waits for the cleanup task before the next entry, so it misses overlapping presses. The L2 test correctly expects silence, but `dropSync()` discards the released boot result before it draws. Its title says the restore lands on 6/9.

The native checks measured events and phrase bookings in headless Chrome. Audible output and a real iOS interruption remain unverified.

</details>

(Its links' absolute worktree paths were made repo-relative. GPT also tried to delete its own headless-Chrome
scratch folders under `tests/`; the sandbox refused, and none was left in the worktree.)

### My answers — GPT's 12 scenarios reviewed; 10 kept, 2 moved to Backlog tickets with their tests

1. **Medium — an old Space keyup task releases a second press. Agreed; fixed.** Each Space press has a number
   (`openingKeyDown=++openingKeyPresses`). `openingKeyUp()` captures it, and its task ends only that press:
   `openingKeyGone(p)` does nothing if a later press is down. Blur ends whatever press is down.
2. **Medium — a primary pointer press held across a cloud move books the destination twice. Agreed it is real; not
   fixed here.** It fails on `main` (0792516) too. It is the pointer version of L1: `pointerdown` still *cancels*
   instead of deferring, and deferring it needs the abandon signal that TUN-155 is about (a pointer released off the
   button reaches no Listen event). Fixing it here would widen this ticket's mechanism to the pointer path; it went
   to TUN-155 as a second case, with GPT's test verbatim. Removed from this file.
3. **Medium — a manual Listen books on an interrupted clock. Agreed it is real; out of scope.** It fails on `main`
   too, and it is 🔊 Listen's own playback (`playPhrase`), not the opening rule. What a Listen press during an iOS
   interruption should do has more than one defensible answer, so it is filed as TUN-157 (S, `needs-owner`), with
   GPT's test verbatim. Removed from this file.
4. **Low — Enter mid-Space consumes the activation, and Space then holds the next entry. Agreed; fixed.** It
   disproves my claim (departure 3 in the prompt) that `spendOpening` need not end the press: Listen's click ends it
   again (`openingKeyDown=0`).
5. **Low — Close loses its fresh pause when Space already kept a ready call aside. Agreed; fixed.**
   `releaseOpening()` takes a kept-aside phrase too, and gives it the pause from Close (a press still down when the
   pause ends keeps it aside again).
6. **The 7 passing scenarios: kept** (both resume models each): the 500/501 ms cutoffs for a Space abandonment and
   for Close; the keyup task racing the 350 ms timer; Enter during Space with a same-stage redraw; a redraw that hides
   Listen; Play then Next; a same-stage form redraw with Home holding the call.
7. **My test titles.** GPT: the completed-Space test "waits for the cleanup task before the next entry, so it misses
   overlapping presses" — GPT's own test (1) now covers those; and the L2 title "says the restore lands on 6/9" while
   `dropSync()` discards it first — retitled.
8. **GPT's verdict on my keyup exit: keep it, "its callback needs to belong to the press that scheduled it"** — done
   in (1).

### Verification after the test pass

`tests/opening-melody.test.mjs`: 97/97 (77, plus GPT's 10 scenarios under both resume models). GPT's three fixed
scenarios failed on 7d17784 (GPT's own run). Mutation script: 24 mutations, one per new or changed line, including
the press number, the keyup task's own-press check, Listen's click ending the press, and the release taking a
kept-aside phrase — every one fails at least one test.

## PR review — round 1 (gpt-6.2-astra, through `ask.sh`), on 151c072

<details><summary>GPT's review, verbatim</summary>

**Medium — clicking ▶ Play can book the Q&A call twice.** I reproduced this on `151c072` under both resume behaviours. It passes on main `0792516`.

1. Enter Q&A 6/9 with the clock running. Focus Listen and press Space at 340 ms.
2. At 350 ms the opening becomes ready. Keep Space down.
3. At 400 ms press the primary mouse button on ▶ Play. When Play takes focus, Listen’s `blur` handler books all four notes.
4. Release the mouse at 410 ms. Play’s `onclick` calls `spendOpening()`, but those four notes are already booked. The transport then plays the four pre-placed notes. I measured **eight note bookings on the PR and four on main**.

The Play press begins while the opening can still be spent. Preserve it through that focus transfer so a completed Play click produces only the field rendition. The existing Play/Next test calls `play.onclick()` directly and skips the blur that exposes the regression. [Listen blur handler](https://github.com/pad29/music-garden/blob/151c072/js/playback.js#L379-L381) · [Booking on blur](https://github.com/pad29/music-garden/blob/151c072/js/level-engine.js#L58-L60) · [Existing Play test](https://github.com/pad29/music-garden/blob/151c072/tests/opening-melody.test.mjs#L1213-L1222) · [Mouse-down focus order](https://www.w3.org/TR/uievents/event-algo.html#handle-native-mouse-down)

**Missing tests.** Add both endings of that gesture under both resume behaviours.

- **Completed Play press.** Use the timings above, deliver Listen’s blur before Play’s click, then advance the transport through the last call column. Require zero automatic bookings and exactly four field notes.
- **Abandoned Play press.** At 400 ms press Play and transfer focus as above, then drag off and release at 410 ms without clicking. Release Space away from Listen. Require one complete automatic call and a stopped transport. This guards against fixing the double by permanently spending the opening on Play’s pointerdown.

**Low — qualify the Space rule in both docs.** The README says a clickless press “books it,” and DESIGN says it is “booked then, once.” On a running clock, Space at 340 ms followed by blur at 345 ms books nothing at blur. The original timer books at 350 ms. On a suspended clock, an expired wait can produce silence throughout. Both behaviours are intentional and already tested. Say that abandonment releases only a phrase that was ready and withheld, subject to Home and the audio clock. This wording is new in the PR. The descriptions of same-stage sign-in, Home expiry, and mid-wait interruption otherwise match the code. [README](https://github.com/pad29/music-garden/blob/151c072/README.md#L150) · [DESIGN](https://github.com/pad29/music-garden/blob/151c072/DESIGN.md#L197) · [Early-blur regression](https://github.com/pad29/music-garden/blob/151c072/tests/opening-melody.test.mjs#L902-L911)

**TUN-155 and TUN-157 belong in Backlog.** TUN-155 concerns a pointer held **on Listen across a stage change**. The Play regression above occurs on one stage and is introduced by the new blur handler. TUN-157 concerns what a **manual** Listen request should do during an interruption and needs the owner’s playback decision. Both backlog cases also fail on main.

I verified all **97 focused tests** and the syntax check for **31 scripts** at `151c072`. The comparison above ran in memory. `placeCall(st.call)` still runs on every Q&A draw. No files changed. I could not verify the full-suite CI result for this head, and the owner’s audible guest playtest remains pending.

Changes requested at 151c072

</details>

### My answers — all agreed; fixed in the commit after 151c072

1. **Medium — Space held on Listen, then a ▶ Play press: the blur books the call, then Play plays the field's. Agreed;
   fixed.** A press that goes nowhere (blur, or a Space release with no click) no longer books the kept-aside phrase
   at once: it gives it the same 350 ms pause as leaving Home (`openingSoon`). A ▶ Play click inside that pause
   spends it (`spendOpening` clears the timer). An abandoned Play press plays it once, after the pause, with the
   transport stopped. Only a kept-aside phrase gets the pause: a pending timer keeps its time and a wait its
   half-second, as your design review asked. **The limit, stated plainly:** a ▶ Play press held down for more than
   350 ms after it took the focus would still give the call and then the field. Closing that needs a pointer
   abandon signal — TUN-155's mechanism. I judged a press that long, starting while Space is held on Listen, too
   narrow to widen this PR for; say if you disagree.
2. **Missing tests — both added**, under both resume models: the completed Play press (no automatic phrase, the
   transport started) and the abandoned one (nothing through +349 ms after the blur, one call at +350, transport
   stopped). The test counts automatic phrases through `playPhrase` rather than the transport's own notes. My L1
   tests that expected a booking at the blur now expect nothing at the blur, nothing at +349 ms, once at +350
   (`afterPause`).
3. **Low — the docs overstated the Space rule. Agreed; fixed.** README and DESIGN.md now say only a phrase that came
   due during the press is released, after the pause, with Home and the clock still deciding. A pending timer keeps
   its time, and a wait its half-second.
4. **TUN-155 and TUN-157 stay in Backlog**, as you ruled.

Verification: `tests/opening-melody.test.mjs` 98/98, stable over five runs. The new Play test fails on 151c072's
`openingKeyGone`, which booked at once. Mutation script: 25 mutations, the pause among them. Each fails at least one
test in four of five runs. In one run my count showed 24 kills and the survivor was not printed; three later runs
killed all 25.

## PR review — round 2 (gpt-6.2-astra, through `ask.sh`), on 50c6811 — a re-review

<details><summary>GPT's review, verbatim</summary>

**Medium — a completed Play press can still sound the Q&A call twice.** The 400–410 ms click from round 1 is fixed. The remaining regression also occurs with an ordinary 10 ms click. I measured eight note bookings at `50c6811` and four on main `e77c01d` for both failing sequences, under both resume models.

Enter Q&A 6/9 with the audio clock running. Focus Listen, press Space at 340 ms, and keep it down. The primary mouse press on Play transfers focus away from Listen.

| Play down → click | What happens at `50c6811` | PR / main note bookings |
|---|---|---|
| 400 → 410 ms | Listen’s blur starts a new pause. Play’s click spends the opening before that pause ends. | 4 / 4 |
| **345 → 355 ms** | At blur, the phrase is still pending. The original timer books all four notes at 350 ms while the mouse is down. The click starts the field five milliseconds later. | **8 / 4** |
| **400 → 751 ms** | The phrase came due at 350 ms while Space was down. Blur at 400 ms reschedules it for 750 ms. It books while the mouse is down, one millisecond before the click starts the field. | **8 / 4** |

Keep the opening spendable for the duration of a primary Play press that takes focus from a held Listen Space press. A completed click should produce only the field rendition. A release off Play should allow one automatic call and leave the transport stopped. An ordinary blur at 345 ms can still keep its original 350 ms deadline. The disclosed long hold is part of this same Medium finding. Both failures happen on one stage and pass on main, so I would keep them in TUN-132. TUN-155 and TUN-157 can stay in Backlog. [Opening timer and blur cleanup](https://github.com/pad29/music-garden/blob/50c6811/js/level-engine.js#L32-L62) · [Play and Listen handlers](https://github.com/pad29/music-garden/blob/50c6811/js/playback.js#L365-L381)

**Missing regression coverage — Medium.** Exercise the 345–355 ms and 400–751 ms gestures under both resume models. Deliver primary `pointerdown` on Play, then Listen’s blur, then either release on Play and click or release off it without a click. The current test starts at `listen.fire("blur")`, so even a fix that permanently spends the opening on Play’s `pointerdown` could pass its abandonment branch. For an abandoned press, require one complete automatic call and a stopped transport. Main loses that call because Space keydown cancels it. [Round‑1 regression test](https://github.com/pad29/music-garden/blob/50c6811/tests/opening-melody.test.mjs#L1248-L1271)

For a completed press, `playing === true` and zero `playPhrase` calls are insufficient to prove the four field notes sounded. `timers.advance(1000)` advances the opening timers while the fake audio clock stays at zero. On the fixed 400–410 ms path I counted **one** field note at that point and **four** after advancing `actx.currentTime` and running `pump()`. Assert zero automatic phrases and the four expected field notes through the last call column. [Fake clocks](https://github.com/pad29/music-garden/blob/50c6811/tests/opening-melody.test.mjs#L32-L74)

The README and DESIGN now qualify the Space rule. The merge preserved the opening block, Listen handlers, and `placeCall(st.call)` on Q&A draws. All 98 focused tests and the 31-script syntax check passed. The measurements above used the in-memory harness. I did not perform an audible browser check or change any files.

Changes requested at 50c6811

</details>

### My answers — all agreed; fixed in the commit after 50c6811

1. **Medium — a completed Play press can still sound the call twice (Play 345 → 355 ms; 400 → 751 ms). Agreed;
   fixed by the mechanism GPT described, replacing round 1's stopgap.** Round 1's pause covered only a click inside
   350 ms of the blur. It is not the fix any more; it stays only as the pause a kept-aside phrase gets when a press
   really ends with no click. The fix: a pointer press that takes the focus from a Space press on Listen **carries**
   that press until the pointer is released. Window capture listeners for `pointerdown`/`pointerup`/`pointercancel`
   (`openingPointer`) know a pointer is down when Listen's blur comes (`openingKeyBlur`). While carried, the entry's
   timer and the clock may come due, and the phrase is kept aside. Play's click spends it. A release with no click
   ends the press one task later (`openingKeyUp`, as for Space's keyup), and the kept-aside phrase plays after the
   pause, with the transport stopped. Round 1's stated limit (a Play press held past 350 ms) is gone with it. A blur
   with no pointer down (Tab) ends the press at once, as before.
2. **Missing coverage, Medium — agreed; added.** The test now drives the real gesture: `pointerdown` on the window
   (the game's own listener, through a recorded window in `pageLoad`), then Listen's blur, then `pointerup`, then
   Play's click or none. It covers GPT's three timings (345 → 355, 400 → 410, 400 → 751) × click/abandoned × both
   resume models. For a completed press it books the field through its end (fake `currentTime` moved on, `pump()`)
   and requires the call's four notes once, with no automatic phrase. Two more tests: Tab away with no pointer down
   ends the press at the blur, and a released carry carries nothing later (a right-press on Listen itself during a
   second Space press).
3. The `openingPointer` primary-button check I first wrote was removed. A secondary press elsewhere ends the same
   way, so the check could not be tested.
4. Docs: README and DESIGN.md say a pointer press that took the focus carries the press until it is released.

Verification: `tests/opening-melody.test.mjs` 100/100. The new Play test fails on 50c6811's code at 345 → 355 ms
(GPT's first failing timing). Mutation script: 32 mutations, one per new or changed line, all killed.

## PR review — round 3 (gpt-6.2-astra, through `ask.sh`), on bc05fb2 — a re-review

<details><summary>GPT's review, verbatim</summary>

The two round-2 mouse failures are fixed. At `bc05fb2`, all three requested single-pointer timings produce exactly four field notes on a completed Play click. Releasing off Play produces one automatic call and leaves the transport stopped. I found three ways the new listeners can release the wrong press or leave one held.

### Required changes

1. **Medium — another pointer can release the Play press.** On Q&A 6/9 with the clock running, hold Space on Listen at 100 ms. Press Play with the mouse at 200 ms, transferring focus. Put a finger on an inert part of the page at 220 ms and lift it at 270 ms, keeping the mouse down. The finger’s `pointerup` clears the carry. The automatic call books four notes at 350 ms, then the mouse click on Play at 400 ms produces four more. Delivering `pointercancel` for the finger gives the same result. I measured **8 notes on the PR and 4 on main** under both resume models. Record which `pointerId` took the focus and let only that pointer’s release or cancellation end the carry. [Pointer handling at `bc05fb2`](https://github.com/pad29/music-garden/blob/bc05fb2/js/level-engine.js#L63-L67)

2. **Medium — an old pointer release can end a newer Space press.** Start with Listen focused and **no key down**. At 50 ms, mouse down on Play. Listen’s blur sets `openingKeyCarried` even though there is no Space press to carry. Keep the mouse down, Tab back to Listen, and press Space at 250 ms. Release the mouse off Play at 300 ms. Its cleanup takes the Space press number *at release*, ends that new press, and lets the timer book the automatic call at 350 ms. Release Space on Listen at 400 ms and its click plays the call again. I measured **8 notes on the PR and 4 on main** under both models. A carry needs the Space press number from the blur. A blur with no Space down should create no carry, and releasing an older carry must leave a later press alone. [Press number and blur cleanup](https://github.com/pad29/music-garden/blob/bc05fb2/js/level-engine.js#L58-L68)

3. **Medium — losing the release outside the page can silence later entries.** Hold Space at 100 ms, mouse down on Play at 200 ms, switch away at 230 ms, and release both inputs in the other tab at 250 ms. If the game window receives blur but no terminal pointer event, its carry survives. Return by keyboard and enter *Answer the Garden* at 1,000 ms. At the new entry’s 1,350 ms deadline, the PR withholds its three-note echo for a press that already ended. I measured **0 destination notes on the PR and 3 on main** under both models. This was a simulated lost-release sequence. A browser that delivers `pointercancel` before leaving takes the working cleanup path. End the carry on window deactivation or page hiding as well, preserving the current entry’s Home and clock rules. The grid already handles this input-loss case. [Opening listeners](https://github.com/pad29/music-garden/blob/bc05fb2/js/playback.js#L373-L382) · [Grid gesture cleanup](https://github.com/pad29/music-garden/blob/bc05fb2/js/grid.js#L213-L217)

**Low — the primary-button distinction is observable.** Hold Space at 100 ms, deliver a secondary press elsewhere that blurs Listen at 200 ms, and release at 400 ms. On the PR, the 350 ms deadline passes silently and the call books at 750 ms. An ordinary blur at 200 ms leaves the original 350 ms deadline intact. Main loses the abandoned call altogether. I would restrict the carry to the primary Play activation that can spend the opening. A field or secondary press can then follow the ordinary blur rule, and Home’s own hold still applies while the map is up. Update the two docs to describe that scope. [Blur decision](https://github.com/pad29/music-garden/blob/bc05fb2/js/level-engine.js#L60-L68)

### Missing regression coverage

- **Medium — deliver the pointer event to Play itself.** The new `pointer()` calls only the window listener named `openingPointer`. I added a primary `pointerdown` listener to Play **in memory** that cancels the opening immediately. It breaks the real 345 → 355 ms abandoned press, yet **all 100 focused tests still passed**. Give the event a target and dispatch through window capture and the target’s registered listeners. Keep the four-note field assertion and the abandoned-press assertion. [Pointer helper](https://github.com/pad29/music-garden/blob/bc05fb2/tests/opening-melody.test.mjs#L118-L125) · [Play gesture test](https://github.com/pad29/music-garden/blob/bc05fb2/tests/opening-melody.test.mjs#L1252-L1285)
- **Medium — cover the three ownership failures above under both resume models.** For the first, exercise both a foreign `pointerup` and a foreign `pointercancel`, with a matching cancellation as the control. For the second, assert zero notes before the newer Space click. For the third, navigate by keyboard after returning and assert the destination echo at its own deadline.
- **Low — pin the secondary-press deadline.** Assert the booking at 350 ms while the secondary button is still held. A final count of one also accepts the delayed 750 ms result.

The specified touch order worked in the harness both before and after the deadline. Space still holds the opening through `pointerup`, then the compatibility `mousedown` blurs Listen and the ensuing Play click spends it. The load gate’s earlier capture listener swallows pointer input while closed and is removed when the gate opens. I found no separate defect in either path. [W3C compatibility event ordering](https://www.w3.org/TR/pointerevents3/#compatibility-mapping-with-mouse-events) · [Load gate](https://github.com/pad29/music-garden/blob/bc05fb2/js/load-gate.js#L17-L39)

All 100 focused tests and the 31-script syntax check passed. The comparisons used the game harness with the PR and main scripts loaded in memory. Native input and audible playback were unverified. No files changed.

Changes requested at bc05fb2

</details>

### My answers — the carry removed; a simpler rule; one disagreement with GPT, for the owner (D12)

Rounds 1, 2 and 3 each found a new edge in one gesture: Space held on 🔊 Listen, then a mouse press on ▶ Play. Round
2's pointer carry caused all three of round 3's Mediums (a foreign pointer's release ends it; a carry made with no
Space press ends a later one; a release lost outside the page leaves it held). I stopped patching it.

**The rule now:** a primary `pointerdown` on ▶ Play while a Space press is down on Listen cancels the opening, the
same way Listen's own `pointerdown` already does (`playBtn`'s `pointerdown` listener in `js/playback.js`). The window
pointer listeners, `openingPointer`, `openingKeyBlur` and `openingKeyCarried` are gone. Listen's blur ends the Space
press as before (round 1's 350 ms pause stays for a kept-aside phrase whose press really ends with no click).

- **Round 3, Mediums 1–3 and the Low: gone with the carry.** No window pointer state is left for another pointer, an
  old release or a lost release to disturb. GPT's Medium 2 and 3 sequences are now tests and pass under both resume
  models. Medium 1 has nothing left to reach: the game no longer listens to window pointer events.
- **Rounds 1–2, the double: still fixed.** Play's press cancels before its blur, so a completed click at 345 → 355,
  400 → 410 or 400 → 751 ms plays the field's call once (four notes, counted through `pump()`) and nothing automatic.
- **Missing coverage (Medium) — agreed; done:** the tests press ▶ Play itself (`play.fire("pointerdown")`, the
  listener the game registered), not a window stand-in. Added: Play pressed with no Space down keeps the opening's
  own deadline; a right-press on Play is no Play.

**The disagreement, plainly.** GPT, round 2: *"A release off Play should allow one automatic call and leave the
transport stopped."* GPT, round 3: *"I would restrict the carry to the primary Play activation that can spend the
opening."* Under my rule a ▶ Play press dragged off (while Space holds Listen) **loses** the opening. My reasons:
(1) `main` loses it too in this gesture, because its Space keydown cancels the opening (GPT, round 2: "Main loses that
call because Space keydown cancels it"), so nothing regresses against `main`. (2) It is the abandoned-pointer family
already in Backlog as TUN-155 (a Listen press dragged off loses it the same way). (3) Keeping that call alive is the
requirement that forced a pointer carry, and every version of the carry has had a new edge. The choice is the owner's
(D12, relayed by the coordinator): keep this rule, or go back to bc05fb2's carry and fix round 3's three Mediums there.

Verification: `tests/opening-melody.test.mjs` 101/101. Mutation checks: see the next section.

## PR review — round 4 (gpt-6.2-astra, through `ask.sh`), on a087a28 — the last round

The owner chose the simple rule before this round (D12, 12:34 PM, relayed by the coordinator: "D12: agree with (a)").
GPT was told so and asked not to re-open it. (My script filled the brief with two wrong facts: "0 of 28" mutations
killed so far and CI "could not read". In fact at least 3 were killed and CI was pending. Neither changes what GPT
reviewed; I told the coordinator at once.)

<details><summary>GPT's review, verbatim</summary>

**Medium — pressing ■ Stop cancels an unheard echo.** The new `pointerdown` handler also runs when the button says Stop. Its click then stops Jam without playing the echo. D12 covers a press on ▶ Play that can start the field. [Play/Stop and Jam handlers](https://github.com/pad29/music-garden/blob/a087a28/js/playback.js#L365-L394)

I reproduced this under both resume models. Enter *Answer the Garden* with the clock running, start Jam at 50 ms, hold Space on Listen at 100 ms, then press ■ Stop at 200 ms. Listen blurs. Release on Stop at 210 ms. The transport stops on all three revisions. At 350 ms, `bc05fb2` books the three-note echo. `a087a28` books zero and stays silent. **Main `e77c01d` also loses it**, because Space keydown already canceled the opening there.

Require `!playing` in the Play `pointerdown` guard. I verified that change in memory. Add the Stop regression under both resume models, including the second timing where Stop goes down at 400 ms and clicks at 410 ms. With the guard, the early press gives all three notes at 350 ms. The late press gives zero through 749 ms and all three at 750 ms. The transport stays stopped in both cases.

**Medium — the regression tests still skip the window events that caused two round-3 failures.** The 300 ms mouse release is represented by advancing time. The 230 ms window blur is omitted. I restored the old window listeners and blur handler **in memory**, keeping the new Play listener. All **101 tests passed**. Dispatching the events exposed both failures under both resume models. [Regression tests](https://github.com/pad29/music-garden/blob/a087a28/tests/opening-melody.test.mjs#L1295-L1319)

| Missing test | `a087a28` and main | With the old listeners restored |
|---|---|---|
| Play down at 50 ms, Tab back to Listen, Space down at 250, release off Play at 300, Space click at 400 | Zero notes before the click, four afterward | Four before, eight afterward |
| Space down at 100 ms, Play down at 200, window blur at 230, both inputs released elsewhere. Enter *Answer the Garden* at 1,000 | Three destination notes at 1,350 ms | Zero |

Deliver pointer events through registered window capture listeners and then to the target. Deliver window blur in the lost-release case. **Low — also pin the early secondary press.** Hold Space at 100 ms, right-press Play and blur Listen at 200, then keep the button down through 350. The head books four notes at 350. The restored listeners delay them until 750 after release at 400. Main books zero. The committed right-press test starts after the original deadline. [Right-press test](https://github.com/pad29/music-garden/blob/a087a28/tests/opening-melody.test.mjs#L1286-L1293)

**Medium consequence for TUN-155 — a cloud move during a held Play press can double the destination call.** Enter *Answer the Garden* with the boot pull outstanding. Hold Space at 100 ms, press Play at 200, and let the pull move the player to Q&A 6/9 at 250. Its automatic call books four notes at 600. Release on Play at 650 and the field books the same four again. I measured **eight on `a087a28`, eight on main, four on `bc05fb2`** under both models. This belongs with TUN-155’s existing cross-stage pointer case. The same-stage dragged-off behavior matches D12.

The committed head passed all 101 focused tests and the 31-script syntax check. The timing comparisons used Git objects in memory. No files changed. Native input, audible playback, and full-suite CI remain unverified. GitHub CLI could not read its configuration.

Changes requested at a087a28

</details>

### Owner's decisions (this ticket)

- **D12, 2026-11-30, 12:34 PM (relayed by the coordinator):** "D12: agree with (a)". Keep the simple rule: a ▶ Play
  press while Space holds Listen cancels the opening; a Play press dragged off loses it, as on `main` (TUN-155's
  family). The round-2 pointer carry is not coming back.
- **D13 (round 4 not clean).** The options were: (A) one small change, the `!playing` guard GPT verified in memory,
  plus GPT's Stop test and the three missing tests; (B) merge a087a28 as it is, with the rest to Backlog; (C) hold.
  **The owner, 2026-11-30, 1:18 PM (relayed by the coordinator): "A plus 5th GPT round".** Option A (below) is pushed,
  and GPT reviews it in a fifth round, beyond the cap of four, as the owner allowed. Nothing is patched after round 5,
  whatever it finds: its result goes to the owner at 3:30 PM.
- **D15 (round 5: two test-only findings).** The options were: (a) merge the pushed head as it is, with the two test
  changes to Backlog; (b) add them before merging. **The owner, 2026-11-30, 1:30 PM (relayed by the coordinator):
  (b).** The two test changes (below, round 5) are pushed with the merge of `main` ac0e8e1. No further GPT round.

### Option A, prepared (not reviewed by GPT; the cap of four rounds is reached)

1. **Medium — ■ Stop cancels an unheard echo. Agreed.** The Play listener cancels only when the button would start
   the field: `if(e.button===0 && openingKeyDown && !playing)`, exactly as GPT described. GPT's Stop regression is
   added under both resume models, at both timings (Stop 200 → 210: the echo at its own 350 ms; Stop 400 → 410:
   nothing through 749 ms, the echo at 750). The transport stays stopped. It fails on a087a28.
2. **Medium — tests skipped the window's own events. Agreed.** `pageLoad` records every listener the game registers on
   the window, and `win()` delivers an event to all of them. GPT's two sequences now dispatch the real
   `pointerdown`/`pointerup` and the window's `blur`. Both fail on bc05fb2's carry.
3. **Low — pin the early secondary press. Agreed; added.** It books at 350 ms with the right button still down, and it
   fails on bc05fb2.
4. **Medium, for TUN-155 — a cloud move during a held Play press doubles the destination call.** It fails on `main` too.
   Added to TUN-155 with GPT's sequence.

## PR review — round 5 (gpt-6.2-astra, through `ask.sh`), on bff4666 — the owner's fifth round (D13)

<details><summary>GPT's review, verbatim</summary>

The `!playing` guard fixes the Stop regression. I found two required test changes and no required runtime change.

**Medium — the off-button release test still passes against the regression it was meant to catch.** On Q&A 6/9, press Play at 50 ms, Tab back to Listen, press Space at 250 ms, release the pointer off Play at 300 ms, then release Space for a Listen click at 400 ms. The test delivers the 300 ms `pointerup`, but immediately advances the fake clock past 350 ms. The old handler’s zero-delay release task runs on a real timer and misses its turn before the opening deadline. The combined test fails against `bc05fb2` because its *second* scenario catches the lost-window-release bug. [Window-event test](https://github.com/pad29/music-garden/blob/bff4666/tests/opening-melody.test.mjs#L1361-L1387)

I isolated the first scenario. Counts below are notes booked before and after the Listen click, under both resume models.

| Runtime | Committed sequence | Release task runs at 300 ms before advancing |
|---|---:|---:|
| Old carry `bc05fb2` | 0 → 4 | **4 → 8** |
| Head `bff4666` | 0 → 4 | 0 → 4 |
| Main `31b0036` | — | 0 → 4 |

The missing coverage is that task ordering. Add `await realTurn()` immediately after the off-button `pointerup`, then check for zero notes at 350 ms and four after the 400 ms click. Main passes that sequence.

**Low — a failed assertion leaves the transport running and hangs the test process.** With the Space hold removed from `bookOpening`, press Space at 340 ms. The mutant books four notes at 350 ms. Press Play at 400 ms and click at 410 ms. The test then fails its “no automatic copy” assertion before reaching `g.stop()`. I reproduced the isolated failure in 206 ms. Node was still alive when I cut the run off at 12 seconds. The fake audio clock stays at zero while the transport keeps scheduling callbacks. Main passes this Play sequence. [Assertion and cleanup](https://github.com/pad29/music-garden/blob/bff4666/tests/opening-melody.test.mjs#L1264-L1273)

Require unconditional transport cleanup around the started-Play case, using `try/finally` or test teardown. With cleanup applied only in memory, the full focused mutant run finished in **18.7 seconds with 28 assertion failures out of 104**. That establishes a behavioral kill independently of the timeout. Targeted mutations disabling the press number, Space keydown handling, and Play pointerdown handling also produced assertion failures.

On the unchanged head, **104/104 focused tests and all 31 script syntax checks passed**. Under both resume models, Stop at 200 → 210 ms preserved the three-note echo at 350 ms. Stop at 400 → 410 ms preserved silence through 749 ms and the echo at 750 ms. The transport stayed stopped. The early right-press and window-blur regressions are covered. The toast merges did not touch the opening block or the Listen/Play handlers. No files changed. Full-suite CI and Cloudflare status are as reported by the owner. Audible browser behavior remains for the owner’s playtest.

Changes requested at bff4666

</details>

GPT required no runtime change. Its two findings are test-only. Under the stop rule nothing was pushed after round 5
until the owner chose D15 (b): add both test changes before merging. Tests only, nothing in `js/`:

1. **Medium — the off-button release test could pass against the carry. Agreed.** `await realTurn()` right after the
   off-button `pointerup` (300 ms), then nothing at 350 ms, nothing before the 400 ms click, and Listen's copy after
   it. Against bc05fb2's carry the first scenario alone now fails at the 350 ms check. Before, only the second
   scenario failed there.
2. **Low — a failed assertion left the transport running and hung the test process. Agreed.** The started-Play test
   stops the transport in a `finally`, however it ends.
