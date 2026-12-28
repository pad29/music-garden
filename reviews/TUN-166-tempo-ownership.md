# TUN-166 — Stop a Jukebox tune's or a famous reveal's tempo being saved as the player's own

Size **M**, `needs-owner`. Started from a design review of who owns the tempo, before any code (TUN-159's D20).

## Plan (Claude)

### The problem, as the player meets it
The Tempo slider is one number with two meanings: *what plays now*, and *what the player chose*. The game keeps the
player's number apart only while a famous **reveal** has borrowed the slider (`tempoOnLoan`). Everything else that moves
the slider in code looks, to the next settings save, like a choice. Measured on `50f551f` in the test harness, the
player's own tempo set to 108 by hand each time, then read-aloud toggled:

| What happened after 108 was set | Plays at | Saved as the player's | Should be saved |
|---|---|---|---|
| *Taps* from the Jukebox | 40 | **40** | 108 |
| any other song loaded, written at 150 | 150 | **150** | question 1 |
| a *Taps* reveal | 40 | 108 | 108 |
| a reveal, then undo | 108 | 108 | 108 |
| a reveal, 120 by hand, undo | 108 | **108** | 120 |
| a reveal, 120 by hand, undo, redo | 40 | **40** | 120 |
| a reveal, the Ballad groove (78), undo, redo | 40 | **40** | 78 |
| a seed planted, 120 by hand, undo the seed | 108 | **108** | 120 |
| a reveal, then a song written at 150 | 150 | 108 | question 1 |
| an arc reveal that turns the band on (`runReveal({jam:true})`) | 116 | **116** | 108 |

The last row is a third path, in neither the ticket nor review 11: the *game* calls `applyGrooveTempo()`, which ends the
loan as though the player had picked the band. The song row changes with what was played before it (150 or 108): the
sign that the rule is spread over the call sites. Two more from reading the code: a quest's draft is put on the field
with `applySong`, so opening a quest makes its tempo the player's too; and nothing puts the slider back after a reveal,
so the next level still plays at *Taps*' 40 (question 2).

### The rule
**The player's tempo is its own value, and only the player's actions (and a garden being loaded) write it.** The slider
is only what plays now. This turns today's rule around: instead of remembering the player's number while something
borrows the slider, always keep it, and let anything move the slider.

- `js/playback.js`: `let ownTempo` replaces `tempoOnLoan`; `playerTempo()` returns it. "Borrowed" needs no flag, no
  start and no end: it is simply the slider differing from `ownTempo`.
- **Writers of `ownTempo`, the whole list:** the slider's `oninput` (and `onchange`); a groove the player picks and the
  Jam button (`applyGrooveTempo`, as today); boot, after the stored tempo is on the dial; `applyProgress`, when the
  loaded garden has a tempo (TUN-164's rule); and, if question 1 is answered (a), loading a song of the player's own.
- **Everything else only moves the slider:** a reveal, the Jukebox, a link, undo and redo, a quest's draft, and an arc
  reveal's band (`runReveal` gets a tempo move that is not a choice).

| Path | Slider | The player's tempo |
|---|---|---|
| Slider moved by hand; groove picked; Jam pressed | the new tempo | **the new tempo** (as today) |
| Boot; a cloud garden with a tempo | the stored tempo | **the stored tempo** (as today) |
| A cloud garden without a tempo | unchanged | unchanged (as today; TUN-129) |
| Famous reveal | the tune's | unchanged (as today) |
| Jukebox tune; shared `#s=` / `#song=` link | the song's | unchanged (**fix**) |
| My Melodies, rescued sprout, own cloud song | the song's | question 1 |
| The finale's or a quest's hand-off to the Studio; a quest's draft | the song's | question 1 |
| Undo, redo | the snapshot's | unchanged (**fix**) |
| Arc reveal with the band | the band's | unchanged (**fix**) |

### Files and functions
`js/playback.js` (`ownTempo`, `playerTempo`, `applyGrooveTempo`, `oninput`/`onchange`), `js/famous.js` (`placeFamous`
drops its borrowing), `js/packages.js` (`runReveal`), `js/cloud.js` (`applyProgress`), `js/boot.js` (seed `ownTempo`),
`js/persistence.js` (comments). `applySong` and `restoreSnapshot` need **no** change for (b) or for undo; option (a) adds
one line at the callers that open the player's own songs, never inside `applySong`. No saved format changes, and no
scheduling code is touched, so the playback goldens should not move (checked, not assumed).

### Alternatives rejected
- **Lend from more places** (Jukebox, links, undo, redo each set `tempoOnLoan`): every new path must remember to, which
  is how this bug came back; and undo would need the loan in its snapshots, where a hand-set tempo between undo and redo
  still has to win over the snapshot's.
- **Do not write the tempo on an unrelated save:** it would fix the save, but the live answer would stay wrong, and the
  next slider or groove save, or a cloud load, would still have to know whose number it is.

### Tests that would prove it
Every row of the first table, through the real handlers where the harness can reach them: saved settings, the cloud
upload, and a reload. The ticket's case (108, *Taps*, read-aloud, reload: 108). Review 11's missing test 2, by hand and
with a groove. A link. The arc reveal's band. A quest's draft. TUN-164's test kept, its assertions moved from the loan
to the player's tempo. Playback still at the tune's own tempo, and a shared song still carrying the slider's. A guard
that only the listed places write `ownTempo`. Then the browser: *Taps*, read-aloud, reload.

### Risks
- Undo now leaves the slider and the saved tempo apart after a tempo change (row 8: plays at 108, saved 120, a reload
  shows 120). Undo moved the slider before too; only what is saved changes.
- Existing tests that set `tempoEl.value` directly and expect it to be the player's must act as a player instead.
- `js/` load order: `ownTempo` is seeded in `boot.js`, before any level renders.

### Questions for the owner
1. **Is a loaded song's tempo the player's choice?** (a) the player's own songs (My Melodies, the rescued sprout, their
   cloud songs, a hand-off to the Studio) set the player's tempo; the Jukebox and links do not. (b) No loaded song does:
   only the slider, a groove, or Jam. **My pick: (b)**: loading a song is choosing a song, not a speed for every later
   level, and it is one rule with no exceptions. The song still plays, saves and shares at its own tempo either way.
2. **When does the borrowed tempo leave the slider?** (a) As today: it stays until the player moves the slider, picks a
   groove, loads a song or reloads, so the level after *Taps* plays at 40. (b) It goes back to the player's tempo on
   entering a level or an empty Studio; the tune still replays at its own while it is on the field. **My pick: (b).**
