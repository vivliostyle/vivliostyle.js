#!/usr/bin/env node
// Randomized test of cross-references (target-counter(), target-text()) laid
// out again together with other pagination features. See README.md.
import fs from "node:fs";
import path from "node:path";
import { generate, staticReferencesCss } from "./generate.mjs";
import { launch, render, startServer } from "./harness.mjs";
import { collectValues, comparePages, consistency } from "./check.mjs";
import { commonUsage, parseArgs, prepareCore } from "./options.mjs";

const usage = `Usage: node packages/core/test/cross-reference-fuzz/run.mjs [options] <from> [<to>]
       node packages/core/test/cross-reference-fuzz/run.mjs [options] --seeds <n,n,...>

Generates a document for each seed from <from> to <to> (default: <from>),
lays it out and checks its cross-references. Writes one JSON line per seed to
<out>/results-<from>-<to>.jsonl (results-seeds.jsonl with --seeds) and keeps
the files of the failing cases in <out>/cases/<seed>/. Exits with 1 if a seed
fails.

Options:
  --seeds <n,n,...>
                 Run these seeds instead of a range.
  --jobs <n>     Browsers laying out cases in parallel (default: 4).
  --no-on-demand Skip the check of rendering pages on demand.
  --keep-passing Keep the files of the passing cases too.
${commonUsage}`;

const { positional, opts, fail } = parseArgs(process.argv.slice(2), usage, {
  seeds: "",
  jobs: "4",
  noOnDemand: false,
  keepPassing: false,
});
const seeds = [];
let resultsName;
if (opts.seeds) {
  // Each seed once: the cases of a seed share their directory.
  seeds.push(...new Set(opts.seeds.split(",").map(Number)));
  if (!seeds.every(Number.isSafeInteger))
    fail(`Invalid value for --seeds: ${opts.seeds}`);
  resultsName = "results-seeds.jsonl";
} else {
  const from = Number(positional[0]);
  const to = Number(positional[1] ?? from);
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from > to) {
    console.error(usage);
    process.exit(2);
  }
  for (let s = from; s <= to; s++) seeds.push(s);
  resultsName = `results-${from}-${to}.jsonl`;
}
const jobs = Number(opts.jobs);
if (!Number.isInteger(jobs) || jobs < 1)
  fail(`Invalid value for --jobs: ${opts.jobs}`);
const casesDir = path.join(opts.outDir, "cases");

function writeVariant(c, variant, referencesCss) {
  const dir = path.join(casesDir, String(c.seed), variant);
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, content] of Object.entries(c.files))
    fs.writeFileSync(path.join(dir, name), content);
  fs.writeFileSync(path.join(dir, "references.css"), referencesCss);
}

async function runCase(browser, origin, build, seed) {
  const c = generate(seed, {
    features: opts.features,
    crossSpine: opts.crossSpine,
  });
  const res = {
    seed,
    features: c.features,
    crossSpine: c.crossSpine,
    status: "pass",
    notes: [],
  };
  const caseDir = path.join(casesDir, String(seed));
  fs.rmSync(caseDir, { recursive: true, force: true });
  fs.mkdirSync(caseDir, { recursive: true });
  fs.writeFileSync(
    path.join(caseDir, "meta.json"),
    JSON.stringify(
      {
        seed,
        features: c.features,
        crossSpine: c.crossSpine,
        entry: c.entry,
        load: c.load,
      },
      null,
      1,
    ),
  );
  const url = (variant) => `${origin}/cases/${seed}/${variant}/${c.entry}`;

  // R: the references resolved by the core.
  writeVariant(c, "R", c.referencesCss);
  const R = await render(browser, origin, url("R"), { build, load: c.load });
  res.pagesR = R.pages.length;
  if (R.errors.length)
    res.notes.push(`R errors: ${R.errors.join(" | ").slice(0, 300)}`);
  const { values, problems, runningProblems } = collectValues(c, R.pages);
  res.notes.push(...problems.map((p) => `R: ${p}`));
  res.notes.push(...runningProblems.map((p) => `R: ${p}`));
  res.consistencyR = consistency(c, R.pages, values);

  // S: R's values as literal strings. If S is consistent too, it is a fixed
  // point of the layout, which R must equal.
  writeVariant(c, "S", staticReferencesCss(c, values));
  const S = await render(browser, origin, url("S"), { build, load: c.load });
  res.pagesS = S.pages.length;
  if (S.errors.length)
    res.notes.push(`S errors: ${S.errors.join(" | ").slice(0, 300)}`);
  res.consistencyS = consistency(c, S.pages, values);
  res.fixedPoint = comparePages(R.pages, S.pages);

  // On demand: the second pass through the pages must equal R.
  let O;
  if (!opts.noOnDemand) {
    O = await render(browser, origin, url("R"), {
      build,
      load: c.load,
      all: false,
    });
    res.onDemand = comparePages(R.pages, O.pages);
    res.onDemandFinal = comparePages(R.pages, O.finalPages);
    if (O.errors.length)
      res.notes.push(`On-demand errors: ${O.errors.join(" | ").slice(0, 300)}`);
  }

  const bad = [];
  if (R.errors.length || S.errors.length || O?.errors.length) bad.push("error");
  if (problems.length) bad.push("unresolved");
  if (runningProblems.length) bad.push("running-copies-differ");
  if (res.fixedPoint.diffs.length)
    bad.push(res.consistencyS.length ? "no-fixed-point" : "fixed-point-diff");
  if (res.consistencyR.length) bad.push("inconsistent");
  if (res.onDemand?.diffs.length || res.onDemandFinal?.diffs.length)
    bad.push("on-demand-diff");
  if (bad.length) {
    res.status = bad.join(",");
    fs.writeFileSync(
      path.join(caseDir, "pages.json"),
      JSON.stringify({
        R: R.pages,
        S: S.pages,
        onDemand: O?.pages,
        onDemandFinal: O?.finalPages,
      }),
    );
  } else if (!opts.keepPassing) {
    fs.rmSync(caseDir, { recursive: true, force: true });
  }
  return res;
}

const { buildsDir, build } = await prepareCore(opts);
fs.mkdirSync(casesDir, { recursive: true });
const resultsFile = path.join(opts.outDir, resultsName);
const out = fs.createWriteStream(resultsFile);
const { server, origin } = await startServer({ casesDir, buildsDir });
const queue = [...seeds];
const counts = {};
const failed = [];
try {
  await Promise.all(
    Array.from({ length: Math.min(jobs, seeds.length) }, async () => {
      const browser = await launch();
      try {
        while (queue.length) {
          const seed = queue.shift();
          let res;
          try {
            res = await runCase(browser, origin, build, seed);
          } catch (e) {
            res = {
              seed,
              status: "harness-error",
              notes: [String(e).slice(0, 500)],
            };
          }
          counts[res.status] = (counts[res.status] ?? 0) + 1;
          if (res.status !== "pass") failed.push(`${seed} (${res.status})`);
          out.write(JSON.stringify(res) + "\n");
          console.log(
            `${seed}: ${res.status} [${(res.features ?? []).join(" ")}${res.crossSpine ? " cross-spine" : ""}] pages R=${res.pagesR} S=${res.pagesS}`,
          );
        }
      } finally {
        await browser.close();
      }
    }),
  );
} finally {
  await new Promise((resolve) => out.end(resolve));
  server.close();
}
console.log(`\nCore: ${opts.core} (${build})`);
console.log(`Summary: ${JSON.stringify(counts)}`);
console.log(`Results: ${path.relative(process.cwd(), resultsFile)}`);
if (failed.length) {
  failed.sort((a, b) => parseInt(a) - parseInt(b));
  console.log(`Failed: ${failed.join(", ")}`);
  console.log(`Cases: ${path.relative(process.cwd(), casesDir)}/<seed>/`);
  process.exitCode = 1;
}
