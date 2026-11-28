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
