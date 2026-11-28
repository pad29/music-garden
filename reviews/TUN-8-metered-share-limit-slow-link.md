# TUN-8 — Test a metered song at the share-link size limit and a slow #song= load

Size **S** (label and `## Size` agree). Not `needs-owner`; no open questions. **Tests only** — no source
change; a real bug a test exposes is filed, not fixed here.

## Plan (Claude)

- **One test file, `tests/share-limit-slow-link.test.mjs`, two tests,** both through the game's real paths:
  1. **A metered song at `SHARE_MAX`.** A 3/4 song with a pickup (origin 2) is built in the Studio so that
     its link is **exactly 1,800** characters, and the same song one tempo digit longer is the first length
     past it (**1,802** — base64url never ends a link at 1,801). The test's own oracle encodes the expected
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
