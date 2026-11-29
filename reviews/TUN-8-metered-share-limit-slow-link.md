# TUN-8 — Test a metered song at the share-link size limit and a slow #song= load

Size **S** (label and `## Size` agree). Not `needs-owner`; no open questions. **Tests only** — no source
change; a real bug a test exposes is filed, not fixed here.

## Plan (Claude)

- **One test file, `tests/share-limit-slow-link.test.mjs`, two tests,** both through the game's real paths:
  1. **A metered song at `SHARE_MAX`.** A 3/4 song with a pickup (origin 2) is built in the Studio so that
     its link is **exactly 1,800** characters, and the same song one tempo digit longer is the first length
     past it (**1,802** — base64url never ends a link at 1,801). *(As built after round 1: 1,799, 1,800 and
     1,802-character encoded payloads, fixed rather than searched for, in a guitar voice.)* The test's own oracle encodes the expected
     nine-slot wire form, so the fixture is found without trusting `packSong`. Pressing the real 🔗 Share
     button: at the limit the player gets a `#s=` link; a fresh game booted on that link opens the Studio
     with the meter, the origin and every note. Past it, signed out: the "too big for a link — sign in"
     line and no link; signed in: the song goes to the cloud *with its meter*, and the link is `#song=`.
     The unmetered twin of the past-the-limit song fits, so slot 8's bytes are what tip it.
  2. **A slow `#song=` answer.** The game boots on `#song=` with a cloud answer the test holds open (a
     per-test `fetch` in `loadGame`'s `setup`, as `tests/cloud-resting.test.mjs` does — the harness keeps
     no `fetch`). Three orders, each from a fresh boot: (a) the player walks into a package level, then the
     answer arrives — the level, its undo history, the status line and the meter are untouched;
     (b) the player walks into a level **and back into the Studio**, then the answer arrives — the Studio
     stays as they left it (only the token tells this apart: the scope is the Studio again); (c) control —
     the player stays in the Studio, and the song lands with its meter, so (a) and (b) are not vacuous.
- **Mutation audit, `tests/share-limit-slow-link-mutations.mjs`,** the `famous-meter-mutations.mjs` pattern
  (the shared in-memory hook; a fault must fail its named test with an assertion, not a crash): drop slot 8;
  `<=` → `<` at `SHARE_MAX`; `unpackSong` ignoring slot 8; remove the token check; remove both checks;
  `renderLevel` no longer bumping the token.
- **Docs:** `tests/README.md` gets the audit's section; `SAVE-SHARE.md` and `EDITOR-DESIGN.md` §17 point at
  the tests where they describe slot 8 and `songLoadToken`.
- **Not here:** a `#song=` answer that arrives during a sign-in, or over edits made in the Studio while it
  was out — TUN-141, filed 2026-11-28, unchanged on `main`.

## PR review — round 1 (`gpt-6.2-astra`, through `ask.sh`), on `048babb`

**Verdict: CHANGES REQUESTED** — four Medium, one Low, two missing tests. No Blocker or High, so by the
owner's delegation for 2026-11-28 the fixes are not re-reviewed: they do only what GPT asked.

<details><summary>GPT's review, verbatim</summary>

**CHANGES REQUESTED** on `048babbcaef8a646f581708f4c5c0dec37fbab49`.

1. **Medium — The 1,800-character fixture depends on an instrument value the Studio does not produce.** The fixture uses `voice: ""`, and the harness’s default `#instr` stub returns `""` after every write. With a selector that remembers its value, I measured **1,808** for the same song. Studio entry selects `guitar`, and loading a song with an empty voice leaves it selected. A mutation that drops slot 8 whenever the melody has a voice passed both new tests. Use a stateful `instr` in the sender and recipient and size the fixture with an actual voice. [Boundary fixture, line 40](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:40>) · [Existing instrument stub, line 21](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/shared-link-instrument.test.mjs:21>)

2. **Medium — The boundary test follows a changed limit and never shares a metered song just below it.** I changed `SHARE_MAX` to `1796` and both tests passed. Changing `<=` to `===` also passed. The exact-limit case earns its place because it catches `<`. Keep it and exercise **1,799, 1,800 and 1,802** against fixed expectations. The docs should call these *encoded payload lengths*. The URL also contains its base and `#s=`, so the statement that a link cannot be 1,801 characters is false for a complete URL. [Fixture search, line 46](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:46>) · [SAVE-SHARE.md, line 107](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/SAVE-SHARE.md:107>)

3. **Medium — The signed-in assertion accepts a broken cloud link.** Changing `cloudLink` to emit `#wrong=cloud-1` passed both tests because line 111 calls the same helper to construct the expected URL. The inline recipient checks the hash independently, but discards the copied URL’s destination. Use a known HTTPS game location and a recording clipboard, then check the destination and literal fragment of the URL the Share button delivers. [Link capture, line 63](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:63>) · [Cloud-link assertion, line 111](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:111>)

4. **Medium — The slow-fetch stub accepts a different song, method and origin.** I replaced the real GET with `POST ./songs/unrelated`. Both tests passed, including the successful-load control. The POST stub for sharing likewise checks only a path suffix and method. A per-test `window.fetch` is a sound seam here, but the harness convention requires it to answer only the cloud API. Record and assert the complete request against the configured HTTPS API, including the method and `slow1` ID. [Slow-fetch stub, line 123](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:123>) · [Share POST stub, line 58](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:58>) · [Harness convention, line 371](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/README.md:371>)

5. **Low — A discarded response can still interrupt the player with a misleading message.** `untouched` rejects only messages containing `from a friend`. I added the cloud-resting toast immediately before the stale-response return, and both tests passed. Snapshot the status and toast recordings after navigation and the edit, immediately before answering, and assert that the answer adds nothing. [Stale-response assertion, line 148](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:148>)

I ran both new tests and the mutation audit on Node 24.15.0. Both tests passed and all eight declared faults were caught. The named baselines ran, the anchors passed their uniqueness checks, and the escaped `#` matched the TAP output. The token-only removal failed on return to the Studio, and removing the whole guard failed in the level. The request really was pending during navigation. Dropping slot 8 or zeroing its origin, however, failed at the direct encoder comparison on line 75, before the Share button was pressed. Moving that comparison after the recipient assertions would let the audit demonstrate the player-facing failure. I found no new game defect on the two ticketed paths. I ran the focused tests and audit only.

**MISSING TESTS**

- **Playable boundary fixtures.** With the existing generator, `guitar`, 167 notes and two holds, tempo 99 with the last drum hit at column 6 gives **1,799**. Moving that hit to 18 gives **1,800**. Raising tempo to 100 gives **1,802**. Share all three through the button. Assert that the first two reopen with guitar, 3/4, origin 2 and the same music. For the third, assert the guest refusal and the signed-in clipboard URL ending in literal `#song=cloud-1` at the expected game destination. This catches the voice-dependent slot loss, equality-only cutoff, shifted ceiling and broken cloud fragment.
- **Verified slow request and silent discard.** Extend the existing three orderings to require exactly one `GET` to the configured API’s `/songs/slow1` before navigation or release. In both stale cases, require zero additional statuses or toasts after release. Keep the successful Studio control. This catches a wrong endpoint, method or ID and a stale callback that still tells the player the cloud is resting.

</details>

### My answers

1. **Medium — fixture voice `""`.** Agreed. `#instr` is now a select that keeps its value (as
   `shared-link-instrument.test.mjs` has), in the sharer's game and the friend's; the songs are guitar songs, and
   the friend's Studio must reopen in guitar. The voice-only slot-8 drop GPT used is now in the audit, caught.
2. **Medium — the boundary follows a moved limit; no "just under".** Agreed. Fixed fixtures at 1,799, 1,800 and
   1,802 encoded characters, no search; `SHARE_MAX === 1800` pinned last, so a moved limit fails first on what the
   player gets. `===` for `<=` and `SHARE_MAX=1796` are in the audit, caught. The docs and test say *encoded
   payload* now; GPT is right that a whole URL can be 1,801 characters.
3. **Medium — the cloud link checked against `cloudLink` itself.** Agreed. The game is served at a known
   `https://` address and the real `copyLink` writes to a recording clipboard; each copied URL is checked
   literally (`<game>#s=<payload>`, `<game>#song=cloud-1`), and the friend boots on the hash of the copied URL.
   The `#wrong=` fragment is in the audit, caught.
4. **Medium — the stubs accept any song, method and origin.** Agreed. Both stubs answer exactly one request —
   `POST <API>/songs` and `GET <API>/songs/slow1`, `<API>` being `AUTH.apiUrl`, asserted `https://` — record it,
   and throw on anything else; the slow test asserts the one GET before the player moves, and that it is never
   repeated. GPT's `POST ./songs/unrelated` is in the audit, caught.
5. **Low — a discarded answer could still toast.** Agreed. Statuses and toasts are counted just before the
   answer, and a dropped answer must add none. GPT's resting-toast fault is in the audit, caught.
- **GPT's note on the order of assertions** (slot-8 faults failed at the encoder comparison, before Share):
  agreed; the exact-payload comparison now comes after the friend's Studio is checked, so dropping slot 8
  fails on "the meter came along".
- **Missing tests:** both added, as above (the three fixtures through the button, with GPT's measured lengths;
  the verified request and the silent discard in all three orders).

Audit after round 1: **14 faults caught across 2 green tests** (was 8). Nothing declined.

## PR review — round 2 (`gpt-6.2-astra`, through `ask.sh`), on `30cbcd8`

Asked for by the coordinator under the owner's delegation (the deliverable is tests, and round 1 found them
weak in five places). **Verdict: CHANGES REQUESTED** — all six of round 1's surviving faults confirmed caught,
each by a behavioural assertion; four new Medium, three new Low, six missing tests. No Blocker or High.

<details><summary>GPT's review, verbatim</summary>

**CHANGES REQUESTED** on `30cbcd89699351c76a4fa7b2d25a4d6f1c724b18`.

**A. Round-1 faults**

The audit caught 14/14 faults. I also ran each of the six below independently and checked its first failing assertion.

| Fault | Result |
|---|---|
| Drop slot 8 only for a voiced melody | **Caught.** The friend opens the copied 1,799-character payload and gets `undefined` for the meter instead of `3/4`. This fails before the encoder comparison. [Test line 92](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:92>) |
| `SHARE_MAX = 1796` | **Caught.** Pressing Share at 1,799 produces zero clipboard writes. The test expects one. [Test line 83](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:83>) |
| `===` for `<=` | **Caught.** The just-under case fails on the missing clipboard write at 1,799. [Test line 83](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:83>) |
| `#wrong=cloud-1` | **Caught.** The recorded clipboard URL differs from the literal expected game URL ending in `#song=cloud-1`. [Test line 118](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:118>) |
| `POST ./songs/unrelated` | **Caught.** Before navigation, the recorded request differs from the expected single `GET` to the configured API’s `/songs/slow1`. [Test line 141](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:141>) |
| Resting toast before the stale return | **Caught.** Releasing the answer in the level adds one toast to the post-navigation recording. The assertion expects none. [Test line 161](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:161>) |

**Findings**

1. **Medium — Both stale cases require an edit after navigation.** Replacing the entire token/scope guard with `if (journal.length) return` passed both tests. I reran that mutant with just the level edit omitted and the friend’s song overwrote the untouched level. That is the exact arrival order in the ticket. Add a clean level-entry case and retain the edited case for undo coverage. [Test line 173](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:173>)

2. **Medium — A signed-in player can upload every fitting song.** Changing the inline condition to `!signedIn() && enc.length <= SHARE_MAX` passed both tests. The two fitting fixtures run as a guest, and the account is installed only for the oversized fixture. Exercise one fitting fixture while signed in and require the inline clipboard URL and zero requests. [Test line 113](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:113>)

3. **Medium — The signed-in POST can lose the credentials or the music and still earn a link.** Removing `Authorization` and replacing the uploaded song’s tracks with `[]` each passed independently. The stub issues `cloud-1` in both cases, and the assertions inspect only meter and origin in the body. Check the fixture’s bearer token and compare the posted song’s palette, time and tracks with the oversized fixture. [POST stub, line 65](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:65>) · [Body assertions, line 116](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:116>)

4. **Medium — The 1,802 measurement checks only the test encoder.** Changing production base64url encoding to remove a single trailing `=` passed both tests. The two fitting fixtures still match exactly, but the game now measures **1,803** for the oversized fixture. I confirmed that adding a production-length assertion exposes `1803 !== 1802`. Restore the production-to-oracle comparison after the player-facing checks, preserving their failure order. [Test line 105](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:105>)

5. **Low — A failed stale response can still interrupt the level.** Applying the guard only when `res` is truthy passed both tests. A late 503 then takes the resting-toast branch after the player has moved. Let the existing deferred reply return a 503 in one stale ordering and reuse the silence assertions. [Reply fixture, line 148](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:148>)

6. **Low — “Never repeated” is unchecked after a successful load.** Issuing a second `cloudSongGet(id)` immediately after applying the control song passed both tests. I added the post-answer count in memory and observed `2 !== 1`. Assert the final request list in the successful control too. [Test line 193](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:193>) · [Review claim, line 77](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/reviews/TUN-8-metered-share-limit-slow-link.md:77>)

7. **Low — Two size explanations overgeneralize.** Replacing `guitar` with `""` removes six JSON bytes and eight encoded characters for these fixtures. Other voice names have different lengths. The comment that each note costs eight JSON bytes also overlooks single-digit columns. Qualify the voice measurement as guitar-specific and describe the fixture by its measured totals. [Tests README, line 627](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/README.md:627>) · [Fixture comment, line 44](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:44>)

**MISSING TESTS**

- Enter `intro` with the GET pending, make no edit, then return the valid 6/8 song. Require unchanged level music, meter and empty undo history. This catches the edit-dependent guard.
- Share the 1,800-character fixture while signed in. Require the exact `#s=` clipboard URL and zero POSTs. This catches signed-in fitting songs going to the cloud.
- In the existing signed-in 1,802 case, require `Bearer t` and the complete musical content in the POST. This catches an unauthorized upload and an upload with empty tracks.
- After the existing oversized outcomes, compare `g.encodeSong(over())` with the independently verified 1,802-character payload. This catches retained padding.
- Release a 503 after entering the level. Require zero new statuses or toasts. This catches the stale-error bypass.
- After the successful Studio control settles, require exactly the original GET. This catches a duplicate request issued on success.

I ran the focused tests, the audit and the additional in-memory probes on Node 24.15.0. The PR changes no game files. I made no edits and did not run the full suite.

</details>

### My answers

1. **Medium — both stale cases edit after navigating** (`if(journal.length) return` passed). Agreed: a clean
   entry — the ticket's own order, no edit, ↶ Undo stays empty — is added beside the edited one. The
   `journal.length` guard is in the audit, caught.
2. **Medium — a signed-in player could upload every fitting song.** Agreed: signed in, the 1,800 song must still
   copy the same `#s=` link and send nothing. In the audit, caught.
3. **Medium — the POST could lose the token or the music.** Agreed: the upload must carry `Bearer t` and the
   whole song (palette, time, tracks). Both faults in the audit, caught.
4. **Medium — the 1,802 measurement checked only the test's encoder.** Agreed: `encodeSong(over())` is compared
   with the documented format, last, after the player-facing outcomes. The kept-padding fault is in the
   audit, caught.
5. **Low — a late failure could still interrupt the level.** Agreed: a 503 released in a level must add no
   status or toast. The `res &&` guard is in the audit, caught.
6. **Low — "never repeated" unchecked after a successful load.** Agreed: the control asserts the one request
   after the song lands. The second-request fault is in the audit, caught.
7. **Low — two size explanations overgeneralise.** Agreed: the fixture comment gives the measured totals, and
   tests/README says the eight characters are these guitar fixtures', other voices differ.
- **Missing tests:** all six added, as above.

Audit after round 2: **21 faults caught across 2 green tests** (was 14). Nothing declined. No round 3 run
yet: only Medium and Low again, and the fixes do just what GPT asked.

## PR review — round 3 (`gpt-6.2-astra`, through `ask.sh`), on `0dc6a0b`

Asked for by the coordinator under the owner's delegation, with its two questions: is any fault on the two
ticketed paths left, material or a refinement; and is the PR acceptable to merge as tests-only work. The call
took two hours (17:16–19:16). **Verdict: CHANGES REQUESTED** — two Medium (material), one Low (refinement);
merge as tests-only: "NO" until the two Mediums are fixed.

<details><summary>GPT's review, verbatim</summary>

**CHANGES REQUESTED** on `0dc6a0b43d10a15286c39d8eeed12e85bd8c486d`.

**(1) Remaining faults.** Four independent game-code mutations passed both focused tests. Three are **MATERIAL** to the slow-link behavior. A stale response can overwrite a Studio the player returned to without editing, change the instrument in a level, or change its palette and clear the player’s melody. The fourth is a **FURTHER REFINEMENT** for the share test. Its upload stub accepts a song missing `v`, but two existing backend tests catch that regression. I found no material gap in the 1,799 / 1,800 / 1,802 cutoff or the fitting song’s meter and origin round trip.

**(2) Acceptable to merge as tests-only work? NO.** I would require two changes to the slow-link test: exercise a clean return to the Studio, and give the late song a voice and palette that would visibly change the destination level. The PR changes no game files.

### Findings

1. **Medium · MATERIAL — A clean return to the Studio can accept the stale song.** The return-to-Studio case always makes an edit. I replaced the token/scope guard with `if (!isStudioScope() || journal.length) return;`. Both tests passed. In the same run setup, removing only `b.edit()` made the unchanged-game baseline pass and the mutant fail: the friend’s 6/8 song replaced the fresh Studio. Keep the edited case and add the clean return. [tests/share-limit-slow-link.test.mjs:213](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:213>)

2. **Medium · MATERIAL — Part of the stale song can land in the level before the guard runs.** The response uses the level’s pentatonic palette and an empty voice, and the slow fixture’s instrument selector does not retain writes. I independently applied the response’s palette and its nonempty voice before the guard. Both mutants passed both tests. Changing the response to diatonic exposed the first mutant: switching palettes clears the edited melody. Giving it a kalimba voice and using the existing stateful selector exposed the second: the level’s instrument changed. Each stronger fixture passed against the unchanged game and failed the corresponding mutant at the existing song-snapshot assertion. Use both distinguishing values in the slow fixture. [tests/share-limit-slow-link.test.mjs:140](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:140>) · [Response fixture:154](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:154>)

3. **Low · FURTHER REFINEMENT — The upload stub can issue a link for a song the API rejects.** I changed the Share path to upload only `palette`, `time` and `tracks`. Both focused tests passed and the stub issued `cloud-1`. The backend validator rejected that exact body with `why: "v"`, and two existing backend-handler tests failed under the mutation. An optional local improvement is to validate the posted song before returning the fake ID. Existing coverage makes this unnecessary for merge. [tests/share-limit-slow-link.test.mjs:71](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:71>) · [backend/src/validate.mjs:89](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/backend/src/validate.mjs:89>)

### MISSING TESTS

- **Clean Studio return.** Hold the GET, enter `intro`, return to the Studio, make no edit, then release the valid response. Require the same Studio song, empty Undo and no new status or toast. This catches the scope-plus-edit-history guard.
- **Late song with a different palette and voice.** Enter `intro` and plant a note while the GET is pending. Return a diatonic kalimba song with a stateful instrument selector installed. Require the original palette, planted note and level voice after release. This catches both pre-guard mutations independently and can strengthen the existing edited-level case.

I ran both focused tests and the probes through the repository’s in-memory hook on Node 24.15.0. The declared audit timed out once and passed **21/21** on rerun. I made no edits and did not run the full suite.

</details>

### My answers

1. **Medium — a clean return to the Studio.** Agreed: walking into a level and back into the Studio, with no
   edit, is added beside the edited return. `if(!isStudioScope() || journal.length) return;` is in the audit,
   caught.
2. **Medium — part of the late song landing before the guard.** Agreed: the late song is a diatonic kalimba
   song, and the slow-link games have the select that keeps its value, so a palette switch (which clears the
   field) or a voice change shows in the snapshot every stale case compares. Both of GPT's pre-guard faults
   are in the audit, caught; the control still lands the song.
3. **Low — the upload stub accepts a song without `v`.** Agreed, though GPT says the backend tests already
   catch it: one assertion, `v === 3`, and the fault in the audit, caught.
- **Missing tests:** both added, as above. The audit's per-test timeout is raised to 60 s, since GPT saw one
  run time out and the slow test now boots six games.

Audit after round 3: **25 faults caught across 2 green tests** (was 21). Nothing declined.

## PR review — round 4, the last (`gpt-6.2-astra`, through `ask.sh`), on `1584016`

**Verdict: CHANGES REQUESTED** — one Medium (material), one missing case; merge as tests-only: "NO" until it is
fixed. All four of round 3's faults confirmed caught; no material gap left in the share-limit test.

<details><summary>GPT's review, verbatim</summary>

**CHANGES REQUESTED** on `1584016ac99390b6ed4a2343b8a722fa61ff1561`.

**(1) Ticketed behaviours**

All four round-3 mutants are caught for the reasons claimed. I traced each to its assertion. The edit-history guard lets the stale song overwrite the clean Studio, failing the song snapshot. Applying the palette or voice early changes the edited level’s snapshot independently. Omitting `v` from the upload fails the explicit `v === 3` check. The 25/25 audit result is from your run. [Clean Studio return](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:225>) · [Snapshot assertion](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:170>) · [Upload assertion](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:127>)

- **Metered share limit — no remaining material gap found.** The 1,799- and 1,800-character links reopen with the meter and pickup intact. The 1,802-character case checks the signed-out message and the signed-in upload and copied cloud link.
- **Slow `#song=` load — one MATERIAL coverage gap.** A stale response can change the destination’s backing groove before the token check while every current assertion still passes. I confirmed this with an independent in-memory probe against the unchanged game and harness.

**(2) Acceptable to merge as tests-only work? NO.** I require one change: use the actual 6/8 Jig groove in the existing slow response and add its pre-guard write to the mutation audit. The PR changes no game files.

**Findings**

1. **Medium — MATERIAL.** The late song carries groove `0` (Pop), which every stale destination already has. In the probe, the unchanged game kept the level at Pop for either response. With the response’s groove applied before the guard, the current fixture still produced `0 → 0`. Changing only the incoming groove to Jig produced `0 → 6` while the player remained in `intro`. That changes the backing rhythm in a level the player has already entered. Select the groove tagged `6/8` in the fixture. The existing song snapshot already compares `time.groove` and will catch the regression. [tests/share-limit-slow-link.test.mjs:157](<C:/Users/pavel/.ao/data/worktrees/music-garden/music-garden-70/tests/share-limit-slow-link.test.mjs:157>)

**MISSING TESTS**

One missing case within the existing slow-link test: release a Jig response after entering the Pop level and require the level to retain Pop. No additional game boot or separate test is needed.

</details>

### What was done

Round 4 was the last the ticket allows, so I stopped and asked. The coordinator decided at 19:27, under the
owner's delegation, to **apply exactly the change GPT named, without a fifth GPT round**: the late song in the
slow response carries the groove tagged 6/8 (the Jig), and the groove written before the guard is in the audit,
caught. Nothing else changed. Audit: **26 faults caught across 2 green tests**. The head is not GPT-approved:
round 4 asked for this change, and the fix has not been reviewed.
