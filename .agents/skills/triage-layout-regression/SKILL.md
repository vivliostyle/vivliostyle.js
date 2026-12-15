---
name: triage-layout-regression
description: "Triage Vivliostyle.js layout regression differences and persist the decisions. Use when: yarn test:layout-regression reports pending triage entries, you need to classify a difference as expected/regression/skip, set approvedViewer for a new test or intentional fix, save scripts/layout-regression-triage.yaml, or check triage before release."
argument-hint: "Test file, pending triage entry, PR number, or report path (for example: white-space-trim.html, #2399, or artifacts/layout-regression/report.md)"
---

# Triage Layout Regression

Turn the output of `yarn test:layout-regression` into lasting decisions in
`scripts/layout-regression-triage.yaml`. This skill covers the workflow around
the tool; the option reference is in `docs/layout-regression-test.md`.

## When to Use

- `yarn test:layout-regression` reports `N entry/entries need triage`.
- `yarn test:layout-regression:triage --show-pending` or `triage:check` shows
  pending or `regression` entries.
- A PR adds a new layout test or intentionally changes rendering.
- A merged PR needs its expected difference recorded after merge.

## Files and Decisions

- `artifacts/layout-regression/triage.yaml` — working template written by each
  run. It is not guaranteed to be the result of the last full run: a filtered
  run (`--file`, `--category`, `--limit`, or a non-version-diff mode) overwrites
  it, and a run with a different `--out-dir` writes elsewhere. Treat it as a
  local working file, not as the authoritative full result.
- `scripts/layout-regression-triage.yaml` — committed carry-over file used by
  CI and release checks.
- `decision`:
  - `regression` — a real bug introduced by the change. Fix the code; do not
    leave this entry in the committed file.
  - `expected` — intentional or known-correct difference (new feature, new
    test, fixed bug). Explain it in `notes`.
  - `skip` — noise or irrelevant difference.
- `approvedViewer` — viewer spec that is the baseline for this entry instead
  of the run's default baseline. For a new test or fixed difference, point it
  at a deployment with the expected rendering, usually the PR preview:
  `https://vivliostyle-git-<sanitized-branch>-vivliostyle.vercel.app/`.
  Use the real preview URL if the branch name was truncated or sanitized by
  Vercel.

## Procedure

### 1. Prepare the checkout

- Triage is persisted on the base branch (`master` for merged PRs). Switch to
  it and update before triaging after a merge:

  ```bash
  git fetch origin --prune
  git checkout master
  git pull --ff-only origin master
  ```

- If a merged feature branch is still local, verify that it has no remaining
  changes before deleting it:

  ```bash
  git diff --stat master..<branch>  # should be empty
  git branch -D <branch>            # -D is needed after a squash merge
  ```

  The remote branch is normally deleted by GitHub on merge.

### 2. Establish the full result and a current working triage file

- Check that the working result is complete before using it. For example,
  `artifacts/layout-regression/triage.yaml` may be left over from a partial run
  (`--file`, `--category`, `--limit`) or from an older run if that run used a
  different `--out-dir`. Inspect `report.md`/`report.json` for the actual and
  baseline viewers, the compared entry count, and the covered test files.
- For the final triage, use a full run with the intended viewer pair (or the
  full PR CI artifact; see below). Use a separate output directory for local
  iteration so that filtered runs do not overwrite the full-run triage file:

  ```bash
  yarn test:layout-regression --file <test> --out-dir artifacts/layout-regression-partial
  ```

- The tool uses the newer of the working
  `artifacts/layout-regression/triage.yaml` and the committed
  `scripts/layout-regression-triage.yaml` as the carry-over source. A working
  file older than the committed file (for example after pulling a triage
  update or switching branches) is ignored, so previously triaged tests do not
  become pending because of stale local data. The two files are not merged; if
  you have local decisions that must be kept, reconcile them before a pull or
  branch switch makes the committed baseline newer.

- Be especially careful after a release reset: if the committed file is `[]`
  or belongs to a new release, do not carry unrelated old local entries into
  the saved baseline. An entry with `approvedViewer` may still be re-appended
  even when the current run has no difference; that is intentional — it
  remembers the approved snapshot.

### 3. Inspect pending entries

```bash
yarn test:layout-regression:triage --show-pending
```

- Open `artifacts/layout-regression/report.md` and the diff images under
  `artifacts/layout-regression/diff/` to understand each difference.
- Compare `artifacts/layout-regression/triage.yaml` with the committed
  `scripts/layout-regression-triage.yaml`.
- If the working file contains unrelated entries carried over from earlier
  local runs, remove them before saving unless they are already active in the
  committed file. Starting a filtered run with a clean working triage file or
  with a separate `--out-dir` avoids this problem.

### 4. Check the PR CI result as well

Local layout regression and the PR CI layout regression do not necessarily
produce identical results. CI runs on Ubuntu with its own default fonts and,
for pull requests, compares the PR Vercel preview (actual) against `stable`
(baseline) by default. Local runs may use `dev`, `canary`, or another viewer
pair and may have different default fonts, so a difference can appear in only
one environment.

- Find the workflow run for the PR head commit:

  ```bash
  gh pr checks <PR> --repo vivliostyle/vivliostyle.js
  ```

  Alternatively, list runs for the PR head SHA:

  ```bash
  HEAD_SHA=$(gh pr view <PR> --repo vivliostyle/vivliostyle.js --json headRefOid --jq .headRefOid)
  gh run list --repo vivliostyle/vivliostyle.js \
    --workflow layout-regression.yml --event pull_request \
    --commit "$HEAD_SHA" --json databaseId,number,headSha,conclusion,url
  ```

- Download the CI artifact into a separate directory so that it does not
  overwrite the local working files:

  ```bash
  gh run download <run-id> --repo vivliostyle/vivliostyle.js \
    --name "layout-regression-<run number>" \
    --dir artifacts/layout-regression-ci
  ```

  The run number is the `number` field returned by `gh run list` (or
  `gh run view <run-id> --json number`). The workflow uploads the artifact as
  `layout-regression-<run number>`; it contains `report.md`, `report.json`,
  `triage.yaml`, screenshots, and diff images (retained for 30 days). The PR
  comment contains the report summary and may be truncated.

- The manual `workflow_dispatch` trigger has a `save-triage` job that commits
  the run's `triage.yaml` back to the repository. It runs only for full,
  unfiltered manual runs; runs with `category`, `limit`, or `skip_screenshots`
  skip it so a filtered run cannot replace the committed baseline with a
  subset.

- Review both the local full-run result and the CI artifact. Check whether CI
  reports differences that do not appear locally, or different `diffPages`.
  Triage decisions are matched by category, title, and type, so the same entry
  can share one decision in both environments. If CI has an entry that the
  local result does not have, add that entry (with its decision, notes, and
  `approvedViewer` if appropriate) to the working triage file or directly to
  `scripts/layout-regression-triage.yaml`; the local script does not import CI
  artifacts automatically. For environment-specific differences, explain in
  `notes` that they are local-only or CI-only. Treat a real rendering failure
  in either environment as `regression`.
- If the PR is already merged, the PR-head workflow artifacts normally remain
  available for 30 days; use them if available. Otherwise, run the workflow
  manually with the viewer specs you need to compare.

### 5. Classify and record

- For a real regression, fix the code and re-run the comparison. Only persist
  `expected` or `skip` decisions in the triage file.
- For an intentional difference, set `decision: expected` and add a short
  `notes` entry explaining the PR/issue and why the rendering is correct.
- For a new test added by a merged PR:
  1. Find the PR preview URL (the Vercel deployment or a `git-<branch>`
     preview) and verify that it contains the final PR code by rendering the
     new test and checking its new cases.
  2. Set `decision: expected`, add notes such as
     `New test added by PR #2399 (Issue #2396)`, and set `approvedViewer` to
     the preview URL.
  3. Once canary has the merged change, verify that actual canary matches the
     approved viewer:

     ```bash
     yarn test:layout-regression --actual-viewer canary --baseline-viewer stable --file <test>
     ```

     Expect `outcome=unchanged` (the entry is compared against
     `approvedViewer`). If canary has not been deployed with the change yet,
     the entry stays pending; wait for the deployment before finalizing.
- For an unmerged PR or local change, use the relevant local or PR viewer pair:

  ```bash
  yarn dev
  yarn test:layout-regression --actual-viewer dev --baseline-viewer canary --file <test>
  ```

  Use a filtered run while iterating; use the CI-equivalent viewer pair before
  persisting decisions, and check the PR CI result separately as described
  above.

### 6. Save and verify

```bash
yarn test:layout-regression:triage --show-pending  # must report 0 pending
yarn test:layout-regression:triage:save
yarn test:layout-regression:triage:check           # must pass
git diff -- scripts/layout-regression-triage.yaml  # only the intended entries
```

- `--show-pending` and `triage:check` exit with status 2 when entries are
  pending or `regression`; that is the check failing, not a tool crash.
- If you are working on an unmerged PR, push the triage update and wait for the
  layout-regression workflow to run again. Download the new CI artifact or
  check the PR comment to confirm that the CI result also reports 0 pending
  entries. If CI still reports a difference, triage that entry and repeat.
- Commit the persistent file following repository history:

  ```bash
  git add scripts/layout-regression-triage.yaml
  git commit -m "chore: update layout regression triage for #<PR> [skip ci]"
  ```

  Include the `Assisted-by:` trailer for AI-assisted work (see
  `AI_POLICY.md`). If the base branch requires pull requests, open a small
  follow-up PR instead of pushing directly.

- Do not edit source files while a layout regression run is in progress; the
  dev watcher may rebuild the viewer under the running comparison and cause
  spurious errors. Wait for the run to finish first.

## Release Check

`yarn test:layout-regression:triage:check` is run by the version scripts. Do
not leave `regression` or empty decisions in
`scripts/layout-regression-triage.yaml` before a release.
