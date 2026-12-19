---
name: resolve-issue
description: "Resolve a Vivliostyle.js GitHub issue end-to-end. Use when: reproducing a bug, fixing an issue, creating test case from issue, verifying issue behavior, debugging rendering problems. Fetches issue content, creates an HTML test file, reproduces the bug with the dev server and the browser tooling available in the agent environment (Playwright is installed in the repo), and verifies the fix."
argument-hint: "GitHub issue number or URL (e.g. #1879 or https://github.com/vivliostyle/vivliostyle.js/issues/1879)"
---

# Resolve a Vivliostyle.js Issue

Fetch a GitHub issue, create a minimal test case, visually confirm the bug, fix the code, and verify the fix using the dev server and the browser tooling available in your environment. See "Visual Testing" in AGENTS.md; no particular editor integration or MCP server is required.

## Procedure

### 1. Fetch the Issue

- Parse the issue number from the user's input (e.g., `#1879`, `1879`, or a full GitHub URL).
- Fetch the issue with `gh issue view <number> --repo vivliostyle/vivliostyle.js --comments`, or with the GitHub or web-fetch tool provided by your environment.
- Extract the following from the issue body:
  - **Test HTML**: Look for HTML code blocks, embedded test cases, or links to reproducible examples.
  - **Expected vs actual behavior**: Understand what the bug is.
  - **CSS properties or features involved**: Identify the area of the engine affected.

### 2. Create the Test File

- Create an HTML test file in `packages/core/test/files/`.
- **File naming**: Use kebab-case derived from the issue topic, e.g., `float-clear.html`, `footnote-in-table.html`. Only add the issue number if the name would otherwise collide with an existing file (e.g., `float-clear-issue1879.html`).
- **File content rules**:
  - Self-contained HTML with inline `<style>` — no external dependencies.
  - Include `@page` rules with explicit size for consistent rendering (e.g., `@page { size: 200mm 150mm; }`).
  - Keep the test case minimal — only enough content to demonstrate the bug.
  - Add a comment at the top referencing the issue: `<!-- Test case for Issue #NNNN: brief description -->`.
- If the issue provides a test URL or external HTML, adapt it into a self-contained local file.
- If the issue only describes the problem without HTML, create a minimal reproduction from the description.

### 3. Register in file-list.js

- Open `packages/core/test/files/file-list.js`.
- Add an entry in the appropriate category (usually "General" or a relevant existing category).
- Format: `{ file: "filename.html", title: "Description (Issue #NNNN)" }`.
- Place the entry near related test files if applicable.

### 4. Start the Dev Server

- Check if `yarn dev` is already running: a running server records its URL in `packages/viewer/.cache/dev-server.json`. Running `yarn dev` again reports the running server and exits without starting another one.
- If not running, start `yarn dev` in the background from the workspace root.
- Wait for the server to be ready at http://localhost:3300/core/test/files/ and for `packages/viewer/lib/js/vivliostyle-viewer-dev.js` to be built.

### 5. Reproduce the Bug Visually

Use the browser tooling available in your environment (see "Visual Testing" in AGENTS.md for a ready-to-use Playwright screenshot command). A browser integration is not required: Playwright is installed in the repo and can be used from a short script or its CLI.

1. **Open the test file**:
   - URL: `http://localhost:3300/viewer/lib/vivliostyle-viewer-dev.html#src=../../core/test/files/<filename>.html`
   - Do NOT add `&debug=true` (causes flickering during rendering).

2. **Wait for rendering to complete**:
   - The viewer sets `data-vivliostyle-viewer-status="complete"` on `<body>` when rendering finishes. Wait for that attribute rather than a fixed delay, and check whether `#vivliostyle-message-dialog` has the `vivliostyle-message-dialog-shown` class (or `aria-hidden="false"`); the element itself is always in the DOM.

3. **Capture the current state**:
   - Take a screenshot with your browser tool, or with Playwright, and inspect it. Save temporary outputs under `artifacts/` (ignored by git).
   - Query the page DOM with the same tool when you need a text-based view.

4. **For multi-page documents**:
   - Send `ArrowDown` to go to the next page and `ArrowUp` to go to the previous one, then capture each page.
   - Use `Home` / `End` to jump to first/last page.

5. **Confirm the bug**:
   - Compare the rendered output against the expected behavior described in the issue.
   - Report what is observed vs what is expected.
   - If the bug is NOT reproduced, check whether the issue requires specific conditions (viewport size, multi-column, specific CSS features) and adjust the test case.
   - If the issue needs browser-level diagnostics such as console logs, network requests, performance traces, or device emulation, use the browser tool or Playwright APIs for that part of the investigation.

### 6. Report Reproduction Results

Summarize:

- Whether the bug was reproduced.
- What the test file shows (screenshot evidence).
- The test file location and viewer URL for manual inspection.

---

## Phase 2: Fix the Issue

### 7. Analyze the Root Cause

- Based on the reproduced behavior and the CSS features involved, identify the relevant source files in `packages/core/src/vivliostyle/`.
- Key entry points by area (use your agent's file-search tool to explore):
  - **CSS parsing**: `css-parser.ts`, `css-cascade.ts`, `css-styler.ts`
  - **Layout/pagination**: `layout.ts`, `layout-processor.ts`, `page-floats.ts`
  - **Floats/exclusions**: `layout.ts` (float functions), `page-floats.ts`
  - **Footnotes**: `layout.ts` (footnote functions)
  - **Columns**: `columns.ts`, `layout-processor.ts`
  - **Page margins/running elements**: `page-master.ts`, `vgen.ts`
  - **Counters/target-counter**: `counters.ts`
- Check recent commits and related issues or pull requests for notes from similar past fixes.

### 8. Implement the Fix

- Edit the relevant source files in `packages/core/src/vivliostyle/`.
- `yarn dev` auto-rebuilds on save. Wait for both the core and viewer rebuilds before checking the result; a stale viewer bundle can make a fix appear ineffective.
- Keep changes minimal and focused on the specific bug.

### 9. Verify the Fix Visually

1. Reload the test page (or wait for the dev server to reload it).
2. Take new screenshots with the same browser tooling as Step 5.
3. Compare with the pre-fix screenshots from Step 5.
4. Confirm the expected behavior now matches.
5. If multi-page, check all pages again.
6. If behavior is still unclear, use browser diagnostics (console, network, performance) for deeper investigation.

### 10. Check for Regressions

- Look at related test files in `packages/core/test/files/` to ensure similar features still work.
- If the fix touches layout/pagination logic, open a few related test cases from the Test Cases page (`http://localhost:3300/core/test/files/`) with the same browser tooling.

### 11. Run Lint and Tests

```bash
yarn lint
yarn test:core
```

- If tests fail, diagnose whether the failure is pre-existing or caused by the fix.
- If the fix intentionally changes behavior, update affected tests.

### 12. Run Layout Regression Test

Run the layout regression test against the local dev server to check for visual regressions across all test entries:

Before running, remove any leftover `artifacts/layout-regression/triage.yaml` from earlier work (or use a clean `--out-dir`). The script uses the newer of this working file and the committed `scripts/layout-regression-triage.yaml`, so a newer leftover from another task can still affect this check; an older leftover is ignored automatically.

```bash
yarn test:layout-regression --actual-viewer dev --baseline-viewer canary
```

- This compares the local dev build against the canary (latest deployed) version.
- After the run completes, read `artifacts/layout-regression/report.md` for a summary.
- If differences are found:
  - Check whether they are caused by the fix (expected improvement) or unintended regressions.
  - Review diff images in `artifacts/layout-regression/diff/` if needed.
  - Use `--title-includes` or `--file` filters to re-run specific entries for closer inspection. Pass `--out-dir artifacts/layout-regression-partial` for these filtered runs so the full-run report and triage file are not overwritten by an incomplete result.
- See `docs/layout-regression-test.md` for full options and triage workflow.

### 13. Update the Documentation

- If the change adds or changes support for a CSS feature (a property, value, selector, at-rule, or function), or changes a documented limitation, update **both** `docs/supported-css-features.md` (English) and `docs/ja/supported-css-features.md` (Japanese) in the same pull request. Keep the two in step: same section, same entries, same notes and links.
- Put the entry under the section of the spec level that defines the feature (e.g., a value added in CSS Writing Modes 4 goes under "CSS Writing Modes 4", creating the section if needed). Note what Vivliostyle implements itself where browsers lack support, known limitations, and a link to the issue.
- Likewise update `docs/vivliostyle-viewer.md` / `docs/ja/vivliostyle-viewer.md` or `docs/api.md` / `docs/ja/api.md` when viewer options or the public API change.

### 14. Record Findings

- If the root cause or fix approach is reusable, summarize it in the issue or pull request so the next contributor can find it.

## Notes

- The dev server (`yarn dev`) auto-rebuilds on source changes and auto-reloads the viewer. Once it's running, any code fix will be reflected by reloading the page.
- Test files in `packages/core/test/files/` appear in the test case list at `http://localhost:3300/core/test/files/`.
- If the issue references an EPUB or external URL, you can also test directly via `http://localhost:3300/viewer/lib/vivliostyle-viewer-dev.html#src=<URL>` without creating a local file.
- This skill does not depend on a particular editor or agent. Use the browser tooling available in your environment (see "Visual Testing" in AGENTS.md); Playwright is installed in the repo if your agent has no browser tool.
