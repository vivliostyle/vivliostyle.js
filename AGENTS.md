# Vivliostyle.js AI Coding Guide

## Generative AI Policy

This project discloses its generative AI usage in [`AI_POLICY.md`](AI_POLICY.md).
Agents must follow that policy:

- Add an `Assisted-by:` trailer naming the agent and the exact model version to every
  commit that contains AI-generated changes, in the Linux-kernel format
  `Assisted-by: AGENT_NAME:MODEL_VERSION` (model version in lowercase, hyphen-separated
  words), e.g. `Assisted-by: GitHub Copilot Chat:gpt-5.6-luna`. Do not add a
  `Co-authored-by:` trailer for the AI.
- When drafting a pull request description, include the same `Assisted-by:` line in the
  body, and describe the human/AI division of labor (what was delegated to the AI, and
  what the human contributor designed, decided, reviewed, and verified) inside a
  `<details>` block, following the example in `AI_POLICY.md`.
- Never emit code that reproduces third-party copyrighted material.

Agent guidance for this repository lives only in this file. `CLAUDE.md` is a symlink to
`AGENTS.md` so every agent reads the same source; edit `AGENTS.md` to extend the guide.
Likewise, `.claude/skills` is a symlink to `.agents/skills`.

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

- **Core+Viewer dev**: `yarn dev` at root → auto-opens http://localhost:3300/core/test/files/ (Test cases)
- **Test files**: Add HTML to `packages/core/test/files/` + entry in `file-list.js` (appears in Test cases)

### Visual Testing with VS Code Integrated Browser

Use the VS Code integrated browser for routine rendering checks and bug reproduction. It is usually faster for iterative work because the agent can navigate, inspect the page state, send keys, and capture screenshots with less overhead than Chrome DevTools MCP.

**Single Page Test**:

1. Start dev server: `yarn dev` (background)
2. Open test in browser: Navigate to the viewer URL with the test file
3. Wait for rendering: Use the integrated browser page state tools to confirm the rendered content is present
4. Capture results: Take a screenshot to verify rendering
5. Check structure: Use the page snapshot/read tools when a text-based view of the page is useful

**Multi-Page Test**:

1. Navigate to test URL
2. Take screenshot of first page
3. Navigate pages: Send `ArrowDown` for next page and `ArrowUp` for previous
4. Capture each page to verify pagination
5. Use `Home` / `End` to jump to first/last page

**Bug Fix Workflow**:

1. Record current state with screenshots (all pages if multi-page)
2. Modify core source code (`packages/core/src/`)
3. `yarn dev` auto-rebuilds → viewer auto-reloads
4. Reload browser page if needed
5. Take new screenshots and compare with pre-fix state
6. Iterate until bug is resolved

**When to Use Chrome DevTools MCP Instead**:

- Use Chrome DevTools MCP when you need browser diagnostics that the integrated browser does not expose directly, such as console messages, network inspection, performance traces, Lighthouse audits, heap snapshots, or device and network emulation.
- For straightforward local rendering verification, prefer the integrated browser and only switch to Chrome DevTools MCP when the bug requires deeper browser-level investigation.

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

## Key Files (Use semantic_search/grep_search to explore)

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
- Use your tool's code-review feature if it has one (e.g. `/code-review` in Claude Code); otherwise review the diff carefully yourself.
- If a finding is intentionally not fixed, note why in the pull request.
- Also run `yarn lint` and the relevant tests; the review does not replace them.

## Commit Message Guidelines

Follow [Conventional Commits](https://conventionalcommits.org):

- **Format**: `<type>[optional scope]: <description>`
- **Types**:
  - `feat:` New feature
  - `fix:` Bug fix
  - `chore:` Maintenance (deps, config, etc.)
  - `docs:` Documentation only
  - `refactor:` Code restructuring
  - `test:` Test updates
- **Scope**: Package name for react/viewer (`fix(react):`, `feat(viewer):`). Core package changes omit scope.
- **Description**: Imperative mood, lowercase, no period
- **Issue**: Reference with `closes #1234` or `fixes #1234`
- **Examples**:
  - `fix: Fix footnotes in tables being ignored`
  - `feat(viewer): Add dark mode support`
  - `chore(deps): bump lodash from 4.17.21 to 4.17.23`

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
- Triage: `yarn test:layout-regression:triage --show-pending`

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

- Build before testing: `yarn build` (tests don't transpile TS)
- Core changes → rebuild before viewer/react see them
- Node ≥20 required
- Root tsconfig.json is empty—each package has its own

## Code Search

Use `semantic_search` for concepts, `grep_search` for names, `read_file` for details.
