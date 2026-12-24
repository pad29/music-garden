# 2026-12-24 — Workers run on Claude Opus 5.6, the orchestrator on Claude Fable 5.2

Branch `orchestrator/worker-model-docs/root` · ad hoc, no ticket (the owner, 2026-12-24: *"New versions of
models got released. Let's update workers to use Opus 5.6, and GPT reviews to use Astra 6.3."*). No size
was given; the orchestrator's brief set the steps: change the docs, run the checks, at most one GPT PR
review round.

The owner added, later the same day, after the PR review below: *"Let's have coordinator use Fable 5.2"*.
The orchestrator relayed it and asked for it in the same PR (§ Addition).

## Plan (Claude)
1. Confirm the setting took effect before any edit: the worker's own model id, and the project config.
2. `CLAUDE.md` § AO, *Model settings*, and § Planning's spawn command: `claude-opus-5-5` →
   `claude-opus-5-6`. The orchestrator and reviewer facts stay as they are.
3. Search the rest of the repository for live mentions. Leave history alone:
   `reviews/2026-11-10-cost-effective-workflow.md` and `REVIEW-LOG.md`.
4. Tests only if one covers the Claude model names.

## Done
- The orchestrator changed Orchestrator's worker setting on 2026-12-24; this branch changes no setting.
  Read back here: workers `claude-opus-5-6`, orchestrator `claude-sonnet-5-5` (until the
  addition), reviewer `gpt-6.3-astra`, all at effort high. This session, the first worker on the new
  setting, reports itself as `claude-opus-5-6`.
- Both places in `CLAUDE.md` changed. The search found no other live mention of the worker model's
  version: the remaining ones say only "Opus", which is still true.
- The GPT half of the request needed nothing: GPT work has been on `gpt-6.3-astra` since PR #244
  (`reviews/2026-12-14-gpt-6-3-astra.md`).
- No test named a Claude model: the one-model guard in `tests/workflow-scripts.test.mjs` covers GPT ids
  only. The PR review asked for one, and it was added (below).

## Addition — the orchestrator's model
- The orchestrator changed its own setting from `claude-sonnet-5-5` to `claude-fable-5-2`, effort high;
  read back here. This branch changes no setting.
- `CLAUDE.md`: the *Model settings* note, and the roles list at the top — *"**The AO orchestrator** (Claude
  Sonnet) only coordinates"* now says Claude Fable. Only the model fact changed; what the orchestrator
  does is as it was.
- The search found no other live mention, and no sentence giving Sonnet as a reason for a policy or a cost.

## PR review (GPT)
Through `ask.sh`, `gpt-6.3-astra`, one round, on `66aa1b9`. Verbatim:

> ## Required changes
>
> 1. **Low — `reviews/2026-12-24-opus-5-6-workers.md:3`** — Correct the branch name to
>    `orchestrator/worker-model-docs/root`. The Git reflog confirms that the recorded branch was renamed
>    before the reviewed commit.
>
> ## Missing tests
>
> 1. **Low — `tests/workflow-scripts.test.mjs:1696`** — Add a consistency check that the worker model in
>    `CLAUDE.md` § Model settings matches the planning command's `--model` argument. Changing only the
>    planning command back to `claude-opus-5-5` should fail. The existing guard covers GPT only. Derive the
>    expected worker ID from the documentation to avoid hard-coding a version.
>
> ## Verdict
>
> **Request changes — Low severity.**
>
> Both active Opus references correctly specify 5.6. The rewrapped paragraph preserves every orchestrator
> and reviewer fact. No stale live instructions were found, GPT remains on Astra 6.3, and historical
> records are untouched.
>
> `git diff --check` passed. Review was read-only. No tests were executed.
>
> Reviewed head `66aa1b9e42a88582131463c83ecd796d1f9143fb`.

Claude's answers:
1. **Agreed, fixed.** The record had the branch's name from the start of the session; the reflog shows the
   rename, which this session did not make.
2. **Agreed, added:** *"the planning session's spawn command names the workers' model from CLAUDE.md
   § Model settings"*. No version is hard-coded. Mutation-checked in a copy of the tree: the planning
   command alone at 5.5, the setting alone at 5.5, and the command without `--model` each fail it.

No second round: the orchestrator's brief allows one. GPT has not reviewed the commit with these
fixes, nor the addition above, which came after the round.
