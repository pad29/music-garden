# TUN-167 — Stop Home asking for a new tempo once the player has already moved the Tempo slider

Size S (label and section agree). Background: `reviews/TUN-159-unrestorable-cloud-save.md`, review rounds 10–13 and D21.

## Plan (Claude)

**Cause.** The line follows a flag (`_tempoHeld`) that only an upload's check sets and clears. The fact it reports is in
the stored settings, which are right as soon as the slider moves. Each earlier fix moved the check earlier in the
upload; whatever the upload still waits for before the check keeps the old line up.

**The one rule.** *The held line shows exactly when this tab may write the cloud copy (`cloudSync` is "ready") and the
garden's tempo, as it is now, is one the cloud can't take back.* `renderAuth` works it out from `progress` each time it
draws. No upload, timer or lookup decides it. `_tempoHeld` stays, but means only "the panel, as last drawn, shows the
held line", so a panel on screen can be redrawn when that stops being true.

| Moment | What the panel says, and why |
|---|---|
| An old garden with an unusable tempo has just loaded, before its first upload | Held, from the first draw. Today it says progress syncs until the first upload's check, however long the sign-in lookup takes: the same defect the other way round |
| The upload is held | Held (nothing to redraw if it already says so) |
| The slider moved, Home closed, then opened | Not held: opening Home redraws |
| The slider moved while Home is open (the keyboard reaches it behind Home) | Not held: the save that stores the tempo redraws the panel |
| The save's 900 ms wait; the sign-in lookup (out, stalled) | Not held. What the last cloud answer left: progress syncs, or the cloud is resting |
| The lookup answers offline | Resting |
| The upload is out | Not held; what the last cloud answer left |
| It succeeds / fails | Progress syncs / resting |
| Offline, or a failed song call, while the tempo is still unusable | Held: the tempo is what the player can put right (as today) |
| Sign-out | The guest panel |
| A new sign-in | Loading, then the rule again, on the garden it loaded |
| The load failed ("unreachable") | The load's resting line: the tab may not write, so the tempo holds nothing back |
| A redraw finds the account gone or replaced | Sync ends and the guest panel shows, as today (TUN-128) |

**Files.** `js/cloud.js` only: `renderAuth` (the rule), `scheduleCloud` (the redraw while Home is open), `cloudPush` (the
flag's new meaning). Right after a load the line is followed by the usual "— loaded from cloud", until the next redraw:
both are true, and existing tests hold that note for gardens with a tempo kept as text.

**Safety.** `cloudPush` keeps its redraw and the run check after it (review 12's High). The new redraw is in
`scheduleCloud`, after the timer is set and with nothing being sent: if it finds the account gone, `dropSync` clears that
timer. It is drawn only over the signed-in row, never over a sign-in form.

**Tests** (`tests/cloud-sync.test.mjs`): the ticket's test (lookup suspended, Home reopened, then success and offline);
the slider moved while Home is open, and that redraw finding another account or nobody; the first draw after a load,
with the first upload's lookup suspended; a failed load of a garden while this device's tempo is unusable. Every
existing test passes unchanged.

**Alternative rejected:** clearing the flag in `saveUserSettings`. It closes the reported window but leaves two owners
of one fact, and the line still can't show before the first upload's check.

**Design checkpoint:** no owner question. Not `needs-owner`; the words, what the cloud accepts and what is held are
unchanged.

## Built (Claude)

As planned. **Mutation audit** (each in its own copy of the repo, against the TUN-167, D18, TUN-128 and TUN-87 tests; the
unmutated copy passes all 62): 8 mutations, 5 killed at once — an upload-set flag instead of the rule, no redraw while Home
is open, that redraw drawn over a sign-in form, no redraw when an upload is held, no run check after `cloudPush`'s redraw.
Three survived. Two are equivalent: the flag without its "ready" test (the panel's text and `scheduleCloud` test it
themselves), and the flag not reset on a guest draw (every reader also needs the signed-in row). The third was a gap: a
redraw on every save, tempo corrected or not. The test now requires a package save to leave the drawn row alone.

**Browser** (AO's, on a throwaway copy of the game served with this branch's `js/cloud.js`, byte-compared). A worker has no
account, so a stand-in sign-in library signed one player in, answered the load with a garden at `"96"`, and never answered
a lookup once the stored tempo was corrected. Moving the slider by keyboard behind an open Home changed the panel at
once; so did correcting it with Home closed and reopening Home. The same steps on `main`'s `js/cloud.js` still showed the
slider instruction. Not checked: the real sign-in service.
