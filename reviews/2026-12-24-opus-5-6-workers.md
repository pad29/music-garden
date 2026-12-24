# 2026-12-24 — Workers run on Claude Opus 5.6

Branch `orchestrator/music-garden-86/root` · ad hoc, no ticket (the owner, 2026-12-24: *"New versions of
models got released. Let's update workers to use Opus 5.6, and GPT reviews to use Astra 6.3."*). No size
was given; the orchestrator's brief set the steps: change the docs, run the checks, at most one GPT PR
review round.

## Plan (Claude)
1. Confirm the setting took effect before any edit: the worker's own model id, and the project config.
2. `CLAUDE.md` § AO, *Model settings*, and § Planning's spawn command: `claude-opus-5-5` →
   `claude-opus-5-6`. The orchestrator and reviewer facts stay as they are.
3. Search the rest of the repository for live mentions. Leave history alone:
   `reviews/2026-11-10-cost-effective-workflow.md` and `REVIEW-LOG.md`.
4. Tests only if one covers the Claude model names.

## Done
- The orchestrator changed Orchestrator's worker setting on 2026-12-24; this branch changes no setting.
  Read back here: workers `claude-opus-5-6`, orchestrator `claude-sonnet-5-5`, reviewer `gpt-6.3-astra`,
  all at effort high. This session, the first worker on the new setting, reports itself as
  `claude-opus-5-6`.
- Both places in `CLAUDE.md` changed. The search found no other live mention of the worker model's
  version: the remaining ones say only "Opus", which is still true.
- The GPT half of the request needed nothing: GPT work has been on `gpt-6.3-astra` since PR #244
  (`reviews/2026-12-14-gpt-6-3-astra.md`).
- No test names a Claude model — the one-model guard in `tests/workflow-scripts.test.mjs` covers GPT ids
  only — so no test changed.

## PR review (GPT)
