# TUN-153 — Show the tempo number in the Studio, as it shows on the levels

Size **S** (label and section agree). The ticket asks for the cause first: real on production's Studio, or
an artefact of the Dev jump or AO's browser. **Finding: an artefact of AO's browser.** No game code changed.

## Cause (Claude, 2026-12-13)

**AO's browser makes the page hidden, then visible again, around every command it runs.** The game hides the
Tempo number when the page hides (`js/playback.js`, `dropTempoTip` on `visibilitychange`, TUN-148's
*nothing survives either*: a hidden page can swallow a release). So the number is drawn by the key press or
the hover, then dropped a few milliseconds later, before the screenshot. It is the same on level 1 and in
the Studio, by either route.

**Evidence.** AO's browser cannot run page code, so a throwaway copy of the game in the system temp
directory (never in this worktree) loaded one extra script: a fixed panel listing `tempoTip`'s state, the
tip's `hidden` and computed style, `document.hasFocus()`, `document.hidden`, and a log of window
focus/blur, `visibilitychange`, and the slider's focus, keydown and pointer events. Served on its own port,
opened in AO's browser (Electron 44, Chrome 152), 1600×900 screenshots.

1. **Without the probe, on `7dd81e1`'s files:** level 1 shows no number either — Voice focused, Tab, three
   ArrowRight presses (the slider read 111), and a resting mouse on the slider. A field cell's note tip
   shows on hover, so hover itself works. TUN-150's check (2026-11-30) saw the number on level 1; today
   level 1 and the Studio fail alike.
2. **Probe, game unchanged:** the log reads `tempo keydown ArrowRight` at 47.970, `visibility hidden` at
   47.976, `visibility visible` at 48.009. A hidden/visible pair follows every AO command (press, focus,
   hover, screenshot), with no window `blur`. After it: `key:false`, tip `hidden=true`, its text `109` —
   it was drawn, then dropped.
3. **Probe, with AO's `visibilitychange` stopped before it reaches the window** (a probe-only switch, in a
   second page of the temp copy):
   - level 1, Tab and ArrowRight: **111** over the thumb, `key:true`;
   - Studio by the Dev jump, Tab and ArrowRight: **112** over the thumb, `key:true`;
   - Studio by the Dev jump, a resting mouse on the slider after the pause: **112**, `hover:true`.
4. **The route cannot matter:** the Dev jump's Studio entry calls `openStudio()` (`js/boot.js`, the
   `devpkg` handler), the function the World map's **▶ Open Studio** button calls (`js/home.js`). The map's
   SVG cells are out of AO's browser's reach (no accessible element, no clicks by position), so the map
   route itself was not driven.

**Not verified:** production's Studio in a real browser (the ticket's owner step); a phone; Firefox and
Safari.

**Side check, nothing found:** with the Studio's *New instrument* card up, the tip looked undimmed. The
overlay's backdrop is `rgba(62,58,57,.42)`, the tip's own colour, so the tip under it looks the same; the
page around it measured 244 → 168, as that backdrop gives.

## Owner's decisions

1. *Not a bug in the game: what happens to TUN-153?* — **A, close it and merge this record**: the owner, in
   chat, relayed by the coordinator (`music-garden-5`), 2026-12-13, about 4:47 PM Pacific.
2. *Keep the warning in `.claude/skills/work-ticket/browser.md` and the pointer in TUN-150's record (commit
   `61ec3fb`)?* — **open**; the commit stays until the owner answers (coordinator, 2026-12-13).
