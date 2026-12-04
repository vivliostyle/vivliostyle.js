# Cross-reference fuzz test

A randomized test of cross-references (`target-counter()` and `target-text()`) whose pages are laid out again when the values change, combined with other pagination features: named pages, `:left`/`:right`/`:first`/`:nth()`/`:blank` pages, forced breaks, page floats, footnotes, `string-set`, running elements, `counter(pages)`, multi-column, vertical writing, widows/orphans, leaders, tables and CSS floats, in single documents and in publications with one document per chapter.

Each seed generates a small document (`generate.mjs`); the same seed always generates the same document. The runner lays it out with the given Vivliostyle core in headless Chromium (Playwright) and checks:

1. **Fixed point**: the layout with the references resolved by the core (R) must equal the layout of the same HTML in which each `target-*()` function is replaced by the value R shows, as a literal string (S), if S is self-consistent. The variants differ only in `references.css`, so the source offsets of all elements are the same.
2. **Consistency**: each value R shows must match where its target is: the page counter of the page with the target's first fragment (shown as `‹n›` in a margin box), the figure number, or the heading text.
3. **On demand**: with `renderAllPages: false`, after stepping through all pages with "next" once (forward references show `??` in this first pass, by design), a second pass from the first page must show the same pages as R, and so must the pages the viewer keeps after it.

## Usage

```bash
yarn test:cross-reference-fuzz 1 600                      # seeds 1 to 600
yarn test:cross-reference-fuzz --seeds 780,1954           # some seeds
yarn test:cross-reference-fuzz 1 600 --core v2.47.0       # another core version
node packages/core/test/cross-reference-fuzz/iterate.mjs 780   # fixed point or cycle?
```

- `--core <git-ref|worktree>`: the core to test, built from the working tree (default) or a git ref, e.g. `v2.47.0`, `master`, `HEAD~1`. Builds of git refs are cached by commit in `artifacts/cross-reference-fuzz/builds/` (the same build code as `yarn test:layout-perf`, in `scripts/core-build.mjs`).
- `--jobs <n>`: browsers laying out cases in parallel (default: 4). Each worker has its own browser: pages laid out at once in one browser stall, as the background pages are throttled.
- `--features <a,b,...>`, `--cross <0|1>`: generate cases with exactly these features, as single documents (0) or publications (1), instead of random choices.
- `--no-on-demand`: skip check 3.
- `--keep-passing`: keep the files of the passing cases too.
- `--out <dir>`: output directory (default: `artifacts/cross-reference-fuzz`). Runs at the same time whose seeds overlap need different output directories: a run replaces the files of each of its seeds in `cases/<seed>/` and deletes them if the seed passes.

Run with `--help` for all options. The tests need the Chromium of Playwright (`npx playwright install chromium`). A run of 1200 seeds takes about 20–25 minutes with 4 jobs on an 8-core machine.

Results: one JSON line per seed in `<out>/results-<from>-<to>.jsonl` (`results-seeds.jsonl` with `--seeds`). For each failing seed, `<out>/cases/<seed>/` holds the R and S variants (`index.html` or `publication.json` with the chapter files, `base.css`, `references.css`), `meta.json` and the extracted page data (`pages.json`). The command exits with 1 if a seed fails.

To look at a case in the Vivliostyle Viewer of `yarn dev`, copy it under `packages/core/test/files/` (do not commit it), e.g. `cp -R artifacts/cross-reference-fuzz/cases/780 packages/core/test/files/tmp-780`, and open `http://localhost:3300/viewer/lib/vivliostyle-viewer-dev.html#src=../../core/test/files/tmp-780/R/index.html` (`R/publication.json` for a publication). Add `&renderAllPages=false` for rendering on demand.

## Statuses

| Status                  | Meaning                                                                                                                                        |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `pass`                  | All checks pass.                                                                                                                               |
| `fixed-point-diff`      | R differs from S, and S is consistent: S is a fixed point that R should have reached.                                                          |
| `no-fixed-point`        | R differs from S, and S is not consistent. Run `iterate.mjs` to see whether the values reach a fixed point or a cycle.                         |
| `inconsistent`          | A value in R does not match where its target is.                                                                                               |
| `unresolved`            | A reference in R shows `??`, or its `::after` content is missing or cannot be parsed.                                                          |
| `running-copies-differ` | The copies of a running element with a reference show different values on different pages.                                                     |
| `on-demand-diff`        | The second pass of rendering on demand, or the pages kept after it, differ from R (also an empty or repeated page, or a different page count). |
| `error`                 | The viewer reported an error.                                                                                                                  |
| `harness-error`         | The harness failed, e.g. a timeout (a layout that does not end).                                                                               |

A seed can have several statuses, separated by commas.

## Triage

Not every failure is a bug:

- **Cycles**: when a target moves to another page because of the values of references, the values can alternate between two layouts. The core holds a target that moved back and forth ([#2309](https://github.com/vivliostyle/vivliostyle.js/pull/2309)), so R shows one of them, which is consistent but not a fixed point (`no-fixed-point`); `iterate.mjs` then reports a cycle of two steps.
- **Exact fits**: R holds the values of `target-*()` in spans, which shift glyph advances by a fraction of a pixel compared to the plain text of S. Where a line fits within about 0.01px, R and S can wrap it differently (`fixed-point-diff`); the leader search, which measures with a temporary 1px margin before the leader, can then fill a whole line in one variant. The checks compare the pages with the spans removed, allow rects to differ by 1px and leaders by one dot, but the layout itself can still differ. A line that wraps differently can also make a table row or a block taller in one variant, so that it breaks elsewhere. To confirm, give the line 0.01px more or less room in copies of R and S, e.g. with a negative or positive `margin-inline-end` on the block, or with a `letter-spacing` of about ±0.0005px on the text (a negative `margin-inline-end` on an inline box does not give the line more room in Chromium): an exact fit makes R and S change places.
- A difference in R can also come from S: the static layout has its own bugs, e.g. in features unrelated to cross-references.

Compare with an earlier version (`--core`) to see whether a failure is a regression.

### Known results

On master at 5be56b2da (2026-12-04), seeds 1–6600 pass except:

- 780, 1954, 2532: cycles of two layouts (`no-fixed-point`).
- 2536, 3269, 3546, 5244, 5792: exact fits (`fixed-point-diff`).
- 6463: `string()` and `element()` on a page with only deferred page floats and footnotes take the next page's assignment ([#2375](https://github.com/vivliostyle/vivliostyle.js/issues/2375); `fixed-point-diff`; also v2.47.0). Passes since [#2382](https://github.com/vivliostyle/vivliostyle.js/pull/2382).
