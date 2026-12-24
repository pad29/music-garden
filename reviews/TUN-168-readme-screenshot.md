# TUN-168 — Show the owner's new screenshot at the top of the README

Branch `orchestrator/readme-screenshot/root` · size S

## Plan (Claude)

- **Approach:** the owner's capture replaces `.github/screenshot.png`, byte for byte, at the same path;
  the `<img>` alt text describes the new picture. Same path, so `CREDITS.md` and `LICENSE-CC-BY-SA.md`
  stay true unedited; the repository map's `.github/` row says whose capture it is.
- **Replace, not add, is the coordinator's default, not an owner decision** — the owner said "add", and
  the README already had a picture. The PR opens with this, so the owner can ask for both.
- **Metadata:** the PNG's chunks are `IHDR`, `sRGB`, `gAMA`, `pHYs`, `IDAT`, `IEND`, with nothing after
  `IEND`. No text, EXIF or time chunk; the three extra ones say only how to show the colours and at what
  pixel density. Nothing to strip.
- **Width:** 480 px stays — the width TUN-98 chose so the opening's commands stay near the first screen.
  The new picture (1427×717) is 241 px tall there, the old one (1600×760) 228. It has no transparent
  pixel, so GitHub's dark theme cannot show through.
- **Tests:** none to add — prose and a picture. Syntax check, the suite, and the README as github.com
  serves it on this branch.
