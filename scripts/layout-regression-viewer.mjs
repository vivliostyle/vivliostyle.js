#!/usr/bin/env node

// Writes the image comparison viewer for a layout regression report:
//
//   viewer.html     the page, identical for every report
//                   (a copy of layout-regression-viewer.html)
//   viewer-data.js  the compact report data it shows
//
// The data is made from report.json and the page images next to it, so the
// viewer can also be (re)generated for an existing report:
//
//   node scripts/layout-regression-viewer.mjs <report dir> [<output dir>]
//
// Data format (schema 1). Everything optional is left out when empty.
//
//   mode, generatedAt, labels: { actual, baseline }
//   links       [{ label, href }] shown in the header
//   sourceBase  source URL of a test = sourceBase + (files[0] ?? name)
//   viewerUrls  viewer URL templates; "{}" stands for the source URL.
//               [0] is the default of the actual side, [1] of the baseline side
//   outcomes    [{ category, change, actual, baseline }], referred to by index
//   images      { base, names }. The URL of an image is base + names[index],
//               relative to the data file. A null name means that the image
//               is not available.
//   tests[]
//     name             test name (WPT path, or title in version-diff mode)
//     id               only when it is not the position in tests (from 1)
//     outcome          index of outcomes, 0 when left out
//     files            source files, when they differ from the name
//     refs             references as URLs relative to the test, "/" being
//                      sourceBase, with a leading "!" for "!=" references
//     urls             [actual, baseline] indexes of viewerUrls,
//                      when they differ from [0, 1]
//     pageCountChanged true when reported so
//     images           { <capture>: [index of images.names for each page] }
//     pages            { <capture>: [page numbers to compare] }, only when the
//                      test selects pages (WPT page_ranges)
//     diffs            { <comparison>: [[n, diffPixels]] } for the pages found to
//                      differ, n being the position in the compared pages (from
//                      1) and diffPixels null when the page sizes differ
//     errors           [{ side, ref, message, timeout }]
//
//   Captures are "a" (the test in the actual viewer), "b" (the test in the
//   baseline viewer), and "a1", "b1", "a2"... (its references in each viewer).
//   Comparisons are "ab" (baseline vs actual viewer) and "a1", "b1", "a2"...
//   (reference vs test in one viewer). Reftest mode has only the "a" side.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const viewerHtmlPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "layout-regression-viewer.html",
);

/** The directories of the page images, by capture side. */
const captureDirs = {
  "version-diff": { a: "actual", b: "baseline" },
  reftest: { a: "test", aRefs: "reference" },
  "reftest-diff": {
    a: "actual",
    b: "baseline",
    aRefs: "actual-reference",
    bRefs: "baseline-reference",
  },
};

/**
 * List the page images of a report.
 * Returns a Map: entry id → { capture: [path relative to the report] }.
 */
function listPageImages(reportDir, mode) {
  const images = new Map();
  for (const [key, dir] of Object.entries(captureDirs[mode])) {
    const absDir = path.join(reportDir, dir);
    if (!fs.existsSync(absDir)) {
      continue;
    }
    // <id>-<category>-<title>[-r<reference>]-p<page>.png
    const pattern = key.endsWith("Refs")
      ? /^(\d+)-.*-r(\d+)-p\d+\.png$/
      : /^(\d+)-.*-p\d+\.png$/;
    const matches = fs
      .readdirSync(absDir)
      .sort()
      .map((name) => name.match(pattern))
      .filter(Boolean);
    for (const [name, id, reference] of matches) {
      const capture = reference ? `${key[0]}${Number(reference)}` : key;
      const captures = images.get(id) || {};
      (captures[capture] ||= []).push(`${dir}/${name}`);
      images.set(id, captures);
    }
  }
  return images;
}

/** Split the test path into its directory and the rest. */
function splitDir(testPath) {
  const end = testPath.replace(/[?#].*/, "").lastIndexOf("/") + 1;
  return [testPath.slice(0, end), testPath.slice(end)];
}

function relativeReference(testPath, referencePath) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(referencePath)) {
    return referencePath;
  }
  const [testDir] = splitDir(testPath);
  if (referencePath.startsWith(testDir)) {
    return referencePath.slice(testDir.length);
  }
  const [parentDir] = splitDir(testDir.slice(0, -1));
  if (parentDir && referencePath.startsWith(parentDir)) {
    return `../${referencePath.slice(parentDir.length)}`;
  }
  return `/${referencePath}`;
}

function makeIndexer(values) {
  const indexes = new Map();
  return (value) => {
    const key = JSON.stringify(value);
    if (!indexes.has(key)) {
      indexes.set(key, values.length);
      values.push(value);
    }
    return indexes.get(key);
  };
}

function toUrlTemplate(viewerUrl, sourceUrl) {
  const index = viewerUrl.indexOf(sourceUrl);
  return index < 0
    ? viewerUrl
    : `${viewerUrl.slice(0, index)}{}${viewerUrl.slice(index + sourceUrl.length)}`;
}

/** The part of the source URLs that is common to all tests, or "". */
function findSourceBase(report) {
  if (report.options.mode !== "version-diff") {
    return report.options.wptBaseUrl;
  }
  for (const { sourceUrl, file } of report.entries) {
    if (sourceUrl !== file[0] && sourceUrl.endsWith(file[0])) {
      return sourceUrl.slice(0, -file[0].length);
    }
  }
  return "";
}

const toDiffs = (pages) =>
  pages.map((p) => [p.page, p.dimensionMismatch ? null : p.diffPixels]);

function collectDiffs({ difference, actualStatus }, report) {
  const diffs = {};
  if (!difference) {
    return diffs;
  }
  if (report.options.mode !== "reftest" && difference.pages.length > 0) {
    diffs.ab = toDiffs(difference.pages);
  }
  // In reftest-diff mode, the failing comparisons of the actual side come first.
  // The labels alone do not tell the sides apart, since they can be the same.
  let side = actualStatus === "FAIL" ? "a" : "b";
  let previousIndex = -1;
  for (const comparison of difference.comparisons || []) {
    const { referenceIndex, pages } = comparison;
    if (
      referenceIndex <= previousIndex ||
      (comparison.side && comparison.side !== report.labels.actual)
    ) {
      side = "b";
    }
    previousIndex = referenceIndex;
    if (pages.length > 0) {
      diffs[`${side}${referenceIndex + 1}`] = toDiffs(pages);
    }
  }
  return diffs;
}

function collectErrors(entry) {
  return (entry.errors || [])
    .flatMap((item) => item.sideErrors || [item])
    .map(({ side, referenceFile, error }) => ({
      side,
      ...(referenceFile ? { ref: referenceFile } : {}),
      message: error.message,
      ...(error.timeout ? { timeout: true } : {}),
    }));
}

/**
 * Build the viewer data.
 *
 * @param report The parsed report.json.
 * @param options.reportDir The directory of report.json and the page images.
 * @param options.imageBase Prefix of the image URLs, relative to the data file.
 * @param options.resolveImage Maps the path of an image, relative to reportDir,
 *   to its name after imageBase, or to null when it is not made available.
 * @param options.links The links in the header.
 */
export function buildViewerData(
  report,
  { reportDir, imageBase = "", resolveImage = (name) => name, links = [] },
) {
  const { mode } = report.options;
  const sourceBase = findSourceBase(report);
  const pageImages = listPageImages(reportDir, mode);

  // Number the outcomes from the most frequent one.
  const outcomeOf = (entry) => ({
    category: entry.category,
    change: entry.changeType,
    actual: entry.actualStatus,
    baseline: entry.baselineStatus,
  });
  const outcomeCounts = new Map();
  for (const entry of report.entries) {
    const key = JSON.stringify(outcomeOf(entry));
    outcomeCounts.set(key, (outcomeCounts.get(key) || 0) + 1);
  }
  const outcomes = [...outcomeCounts]
    .sort((a, b) => b[1] - a[1])
    .map(([key]) => key);

  const viewerUrls = [];
  const viewerUrlIndex = makeIndexer(viewerUrls);
  const imageNames = [];
  const imageIndex = makeIndexer(imageNames);

  const tests = report.entries.map((entry, i) => {
    const test = { name: entry.title };
    const set = (key, value) => {
      if (Object.keys(value).length > 0) {
        test[key] = value;
      }
    };

    if (Number(entry.id) !== i + 1) {
      test.id = entry.id;
    }
    const outcome = outcomes.indexOf(JSON.stringify(outcomeOf(entry)));
    if (outcome > 0) {
      test.outcome = outcome;
    }

    const sourceFile = entry.sourceUrl.startsWith(sourceBase)
      ? entry.sourceUrl.slice(sourceBase.length)
      : entry.sourceUrl;
    if (entry.file.length > 1 || sourceFile !== entry.title) {
      test.files = [sourceFile, ...entry.file.slice(1)];
    }

    set(
      "refs",
      (entry.references || []).map(
        ({ referenceFile, relation }) =>
          (relation === "!=" ? "!" : "") +
          relativeReference(entry.title, referenceFile),
      ),
    );

    const urls = [entry.actualUrl];
    if (mode !== "reftest") {
      urls.push(entry.baselineUrl);
    }
    const urlIndexes = urls.map((url) =>
      viewerUrlIndex(toUrlTemplate(url, entry.sourceUrl)),
    );
    if (urlIndexes.some((index, side) => index !== side)) {
      test.urls = urlIndexes;
    }

    if (entry.difference?.pageCountMismatch) {
      test.pageCountChanged = true;
    }

    const images = {};
    for (const [capture, files] of Object.entries(
      pageImages.get(entry.id) || {},
    )) {
      const names = files.map(resolveImage);
      if (names.some((name) => name !== null)) {
        images[capture] = names.map(imageIndex);
      }
    }
    set("images", images);
    set("pages", entry.selectedPages || {});
    set("diffs", collectDiffs(entry, report));
    set("errors", collectErrors(entry));
    return test;
  });

  return {
    schema: 1,
    mode,
    generatedAt: report.generatedAt,
    labels: report.labels,
    links,
    sourceBase,
    viewerUrls,
    outcomes: outcomes.map((key) => JSON.parse(key)),
    images: { base: imageBase, names: imageNames },
    tests,
  };
}

/** JSON with one test per line, so that versions of a file diff well. */
export function stringifyViewerData({ tests, ...data }) {
  const lines = tests.map((test) => JSON.stringify(test)).join(",\n");
  return `${JSON.stringify(data).slice(0, -1)},"tests":[\n${lines}\n]}`;
}

/** Write viewer.html and viewer-data.js for the report in reportDir. */
export function writeViewer(reportDir, outDir = reportDir) {
  const report = JSON.parse(
    fs.readFileSync(path.join(reportDir, "report.json"), "utf8"),
  );
  const relativeDir = path
    .relative(outDir, reportDir)
    .split(path.sep)
    .map(encodeURIComponent)
    .join("/");
  const base = relativeDir ? `${relativeDir}/` : "";
  const data = buildViewerData(report, {
    reportDir,
    imageBase: base,
    links: [
      { label: "Table", href: `${base}report.html` },
      { label: "JSON", href: `${base}report.json` },
      { label: "Markdown", href: `${base}report.md` },
      { label: "Triage", href: `${base}triage.yaml` },
    ],
  });

  fs.mkdirSync(outDir, { recursive: true });
  const viewerPath = path.join(outDir, "viewer.html");
  fs.copyFileSync(viewerHtmlPath, viewerPath);
  // A script instead of a JSON file, because pages opened from file:// cannot
  // fetch files but can load scripts.
  fs.writeFileSync(
    path.join(outDir, "viewer-data.js"),
    `showReport(${stringifyViewerData(data)});\n`,
    "utf8",
  );
  return viewerPath;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [reportDir, outDir] = process.argv.slice(2);
  if (!reportDir || reportDir.startsWith("-")) {
    console.error(
      "Usage: node scripts/layout-regression-viewer.mjs <report dir> [<output dir>]",
    );
    process.exit(1);
  }
  console.log(writeViewer(reportDir, outDir));
}
