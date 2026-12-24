# Vivliostyle.js AI Coding Guide

## Generative AI Policy

This project discloses its generative AI usage in [`AI_POLICY.md`](AI_POLICY.md). Agents must follow that policy:

- Add an `Assisted-by:` trailer naming the agent and the exact model version to every commit that contains AI-generated changes, in the Linux-kernel format `Assisted-by: AGENT_NAME:MODEL_VERSION` (model version in lowercase, hyphen-separated words), e.g. `Assisted-by: Claude Code:claude-opus-5-5`. Do not add a `Co-authored-by:` trailer for the AI.
- When drafting a pull request description, include the same `Assisted-by:` line in the body, and describe the human/AI division of labor (what was delegated to the AI, and what the human contributor designed, decided, reviewed, and verified) inside a `<details>` block, following the example in `AI_POLICY.md`.
- Never emit code that reproduces third-party copyrighted material.

Project-wide agent guidance lives in this file; task-specific workflows live in `.agents/skills/`. `CLAUDE.md` is a symlink to `AGENTS.md`, and `.claude/skills` is a symlink to `.agents/skills`, so agents that read those locations see the same guidance. Agents that do not load skills automatically can read the relevant `SKILL.md` directly. Edit the files in the repository, not the symlinks.

## Architecture

**Lerna monorepo** with 3 packages:

- **`packages/core`**: Typesetting engine. Exports `CoreViewer`. Built with esbuild.
- **`packages/viewer`**: Web UI. Uses Knockout.js, Rollup, Gulp.
- **`packages/react`**: React wrapper. Built with microbundle.

## Build Commands

```bash
yarn build          # Build all packages
yarn dev            # Watch (excludes react)
yarn dev:react      # Watch (excludes viewer)
yarn lint           # Lint
yarn test           # Test
```

**Critical**: Core must build first—viewer/react depend on it via symlinks.

## Development Workflows

### Core Unit Testing

- `yarn test:core` or `cd packages/core/test && yarn test` (Karma + Jasmine, headless browser)
- `TEST_BROWSER=Firefox yarn test:core` / `TEST_BROWSER=WebKit yarn test:core` for the other browsers (WebKit is Playwright's build: `npx playwright install webkit` first)
- `yarn test:core-local` or `cd packages/core/test && yarn test-local` (Karma + Jasmine, manual browser for debugging)
- Tests live in `packages/core/test/spec/vivliostyle/*-spec.js`

### Interactive Development Workflow

- **Core+Viewer dev**: `yarn dev` at root → starts http://localhost:3300/core/test/files/ (Test cases) and opens it in a browser. If the server is already running, `yarn dev` reports it and exits; the URL is also recorded in `packages/viewer/.cache/dev-server.json`.
- **Test files**: Add HTML to `packages/core/test/files/` + entry in `file-list.js` (appears in Test cases)

### Visual Testing

Use the browser automation available in your agent environment. Codex, Claude Code, DSH, and other agents may provide different browser tools; this repository does not require or prefer a particular editor integration or MCP server. The repo's regression tools use Playwright, which is a root devDependency (`npx playwright install chromium` once if the browser is missing), so a Playwright command or short script is available when your agent has no browser tool.

**Quick single-page check**:

1. Start the dev server in the background: `yarn dev` (it exits if the server is already running).
2. Open the test in a browser tool, or capture it with Playwright's CLI from the repo root:

   ```bash
   npx playwright screenshot --viewport-size='1200,900' \
     --wait-for-selector='body[data-vivliostyle-viewer-status="complete"]' \
     'http://localhost:3300/viewer/lib/vivliostyle-viewer-dev.html#src=../../core/test/files/<test>.html' \
     artifacts/check.png
   ```

   The viewer sets `data-vivliostyle-viewer-status="complete"` on `<body>` when rendering finishes; wait for that rather than a fixed delay. If you use a browser tool, also check whether `#vivliostyle-message-dialog` has the `vivliostyle-message-dialog-shown` class (or `aria-hidden="false"`); the element itself is always in the DOM.

3. Inspect the screenshot. Save temporary outputs under `artifacts/`, which is ignored by git.
4. For a text-based view of the rendered document, query the page DOM with your browser tool or a short Playwright script.

**Multi-page test**:

- Send `ArrowDown` for the next page and `ArrowUp` for the previous page; use `Home` / `End` for the first/last page. Capture each page to verify pagination.
- With a browser tool, use its screenshot and DOM tools. Without one, use a short Playwright script or `yarn test:layout-regression --actual-viewer dev --baseline-viewer canary --file <test>`, which captures every page of a test under `artifacts/layout-regression/actual/`.

**Bug fix workflow**:

1. Record the current state with screenshots (all pages if multi-page).
2. Modify core source code (`packages/core/src/`).
3. `yarn dev` rebuilds core and viewer and reloads the page. Wait for the viewer bundle (`packages/viewer/lib/js/vivliostyle-viewer-dev.js`) to be rebuilt before taking new screenshots; otherwise you may see the old result.
4. Take new screenshots and compare with the pre-fix state.
5. Iterate until the bug is resolved.

**Browser diagnostics**:

- If your environment provides a browser tool (for example Chrome DevTools MCP), use it for console messages, network inspection, performance traces, Lighthouse audits, heap snapshots, or device and network emulation.
- Without such a tool, use Playwright's APIs (`page.on("console")`, `page.on("request")`, `context.tracing` for Playwright tracing, or `browser.startTracing()` for a Chromium performance trace) or `yarn test:layout-perf profile` for CPU profiles.
- For visual regression checks, use `yarn test:layout-regression` / `yarn test:reftest` rather than ad hoc comparisons; they already capture and diff page screenshots.

**Test URLs**:

- Test cases: http://localhost:3300/core/test/files/
- Local test:
  - With test file: `http://localhost:3300/viewer/lib/vivliostyle-viewer-dev.html#src=../../core/test/files/<test>.html`
  - With any URL: `http://localhost:3300/viewer/lib/vivliostyle-viewer-dev.html#src=<URL>`
- Note: Omit `&debug=true` for visual testing to avoid flickering during render process

## Naming Conventions

- File names match class names: `CoreViewer` → `core-viewer.ts`
- kebab-case files, PascalCase imports
- No abbreviations except initialisms (EPUB, PDF)

## Key Files

- **Public API**: `vivliostyle.ts` re-exports all public APIs
- **CoreViewer**: Main viewer class in `core-viewer.ts`
- **CSS**: `css-parser.ts` → `css-cascade.ts` → `css-styler.ts`
- **Layout**: `layout.ts`, `layout-processor.ts`, `adaptive-viewer.ts`
- **Build**: `lerna.json`, `gulpfile.js`, `rollup.config.js`

## Release Process

1. `yarn lint && yarn test && yarn build`
2. Version: `yarn version:prerelease` / `yarn version:graduate` / `yarn version:bump` (creates local commit + tag, does NOT push)
3. Optionally edit `CHANGELOG.md`
4. `yarn version:push` (amends commit, retags, pushes — CI then publishes to npm and creates GitHub Release)

## Code Review Before Commit

Before every commit of code changes, review the diff you are about to commit and fix the problems you find. Repeat until no new valid findings remain.

- Applies to every commit, including fixes for review comments and CI failures, not only the first one in a branch.
- Look for correctness bugs, regressions, missing edge cases, and missing tests. Check that the fix itself introduces no new problems.
- Use your tool's code-review feature if it has one (e.g. `/code-review` in Claude Code or `/review` in Codex); otherwise review the diff carefully yourself.
- If a finding is intentionally not fixed, note why in the pull request.
- Also run `yarn lint` and the relevant tests; the review does not replace them.

## Commit Message Guidelines

Follow [Conventional Commits](https://conventionalcommits.org):

- **Format**: `<type>[optional scope]: <description>`
- **Types**:
  - `feat:` New feature
  - `fix:` Bug fix
  - `perf:` Performance improvement
  - `chore:` Maintenance (deps, config, etc.)
  - `docs:` Documentation only
  - `refactor:` Code restructuring
  - `test:` Test updates
- **Scope**: Package name for react/viewer (`fix(react):`, `feat(viewer):`). Core package changes omit scope.
- **Description**: Imperative mood, start with a capital letter, no period
- **Issue**: Reference with `Closes #1234` or `Fixes #1234`
- **Examples**:
  - `fix: Fix footnotes in tables being ignored`
  - `feat(viewer): Add dark mode support`
  - `chore(deps): Bump lodash from 4.17.21 to 4.17.23`

### Layout Regression Testing

Compare rendering results between two Vivliostyle viewer versions to detect visual regressions. See `docs/layout-regression-test.md` for full documentation.

```bash
yarn test:layout-regression                              # canary vs stable (default)
yarn test:layout-regression --actual-viewer dev           # local dev vs canary
yarn test:layout-regression --title-includes "Issue #1879" # filter by title
yarn test:layout-regression --file float-clear.html       # filter by file
yarn test:layout-regression --limit 1                     # smoke check
```

- Results: `artifacts/layout-regression/report.md`, `diff/*.png`
- Triage:
  - `yarn test:layout-regression:triage --show-pending` — list pending entries
  - `yarn test:layout-regression:triage:save` — persist decisions to `scripts/layout-regression-triage.yaml`
  - `yarn test:layout-regression:triage:check` — release gate
  - For the end-to-end workflow (new-test `approvedViewer`, pruning stale working entries, committing the triage file, and post-merge cleanup), use the `triage-layout-regression` skill (`.agents/skills/triage-layout-regression/SKILL.md`).

### Layout Performance

Measure, profile, and compare the layout of a document with core builds from git refs, the working tree, or deployed viewers. See the `improve-layout-performance` skill for the workflow.

```bash
yarn test:layout-perf measure --src <url|path> --runs 5 core:v2.45.2 core:master core:worktree
yarn test:layout-perf profile --src <url|path> before=core:master after=core:worktree
yarn test:layout-perf compare --src <url|path> --repeat 2 core:master core:worktree
```

- Results: `artifacts/layout-perf/` (builds cached by commit, CPU profiles, differing pages)
- Pass private documents with `--src` only; never commit them or their output

### Cross-Reference Fuzz Test

Randomized test of `target-counter()`/`target-text()` relayout combined with other pagination features. See `packages/core/test/cross-reference-fuzz/README.md` for the checks, statuses, triage and known results.

```bash
yarn test:cross-reference-fuzz 1 600                  # seeds 1–600, working tree core
yarn test:cross-reference-fuzz --seeds 780 --core v2.47.0
node packages/core/test/cross-reference-fuzz/iterate.mjs 780   # fixed point or cycle
```

- Results: `artifacts/cross-reference-fuzz/results-*.jsonl`, failing cases in `cases/<seed>/`
- Not every failure is a bug (two-layout cycles, exact-fit line wraps): triage before filing

## Common Pitfalls

- `yarn test:core` transpiles TypeScript on the fly. The viewer/react builds and the layout regression/performance tools consume built bundles, so run `yarn build` (or `yarn dev` / `yarn dev:react` for the target package) before those checks.
- A squash-merged PR branch is not an ancestor of `master`, so `git branch -d` refuses even though the PR is merged. After confirming the PR is merged and `git diff --stat master..<branch>` is empty, delete it with `git branch -D <branch>` and run `git fetch --prune`.
- Node ≥20 required
- Root tsconfig.json only excludes `node_modules` and `artifacts` (large generated files there crash the TypeScript server of editors)—each package has its own

## Code Search

Use your agent's file-search and file-reading tools to explore the codebase. Search by identifier for names and by concept for behavior, and read a file before editing it.
