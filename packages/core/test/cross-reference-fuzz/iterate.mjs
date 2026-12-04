#!/usr/bin/env node
// Iterates static layouts of a case from the values of R's layout, to tell
// whether the values reach a fixed point or a cycle. See README.md.
import fs from "node:fs";
import path from "node:path";
import { generate, staticReferencesCss } from "./generate.mjs";
import { launch, render, startServer } from "./harness.mjs";
import { expectedValues } from "./check.mjs";
import { commonUsage, parseArgs, prepareCore } from "./options.mjs";

const usage = `Usage: node packages/core/test/cross-reference-fuzz/iterate.mjs [options] <seed>

Lays out the case of <seed> with its references resolved by the core (R), then
repeatedly with the values that the previous layout should have shown as
literal strings, until the values stop changing (a fixed point) or repeat
those of an earlier step (a cycle). Writes the steps to
<out>/cases/<seed>/I<step>/.

Options:
  --steps <n>    Maximum number of static layouts (default: 8).
${commonUsage}`;

const { positional, opts } = parseArgs(process.argv.slice(2), usage, {
  steps: "8",
});
const seed = Number(positional[0]);
if (!Number.isSafeInteger(seed)) {
  console.error(usage);
  process.exit(2);
}
const casesDir = path.join(opts.outDir, "cases");
const c = generate(seed, {
  features: opts.features,
  crossSpine: opts.crossSpine,
});
const writeStep = (name, referencesCss) => {
  const dir = path.join(casesDir, String(seed), name);
  fs.mkdirSync(dir, { recursive: true });
  for (const [file, content] of Object.entries(c.files))
    fs.writeFileSync(path.join(dir, file), content);
  fs.writeFileSync(path.join(dir, "references.css"), referencesCss);
  return `/cases/${seed}/${name}/${c.entry}`;
};
const key = (values) => JSON.stringify([...values.entries()]);
// A layout with viewer errors may have stopped early: its values mean nothing.
const failed = (name, layout) => {
  if (!layout.errors.length) return false;
  console.error(
    `${name}: viewer errors: ${layout.errors.join(" | ").slice(0, 300)}`,
  );
  process.exitCode = 1;
  return true;
};

const { buildsDir, build } = await prepareCore(opts);
const { server, origin } = await startServer({ casesDir, buildsDir });
const browser = await launch();
try {
  const R = await render(
    browser,
    origin,
    origin + writeStep("R", c.referencesCss),
    {
      build,
      load: c.load,
    },
  );
  const steps = failed("R", R) ? 0 : Number(opts.steps);
  let values = expectedValues(c, R.pages);
  const seen = [key(values)];
  if (steps)
    console.log(
      `R: ${R.pages.length} pages; step 1 uses the values R should show`,
    );
  for (let step = 1; step <= steps; step++) {
    const src = origin + writeStep(`I${step}`, staticReferencesCss(c, values));
    const S = await render(browser, origin, src, { build, load: c.load });
    if (failed(`step ${step}`, S)) break;
    const next = expectedValues(c, S.pages);
    const changed = c.refs
      .filter(
        (r) =>
          JSON.stringify(next.get(r.id)) !== JSON.stringify(values.get(r.id)),
      )
      .map((r) => `${r.id}: ${values.get(r.id)} → ${next.get(r.id)}`);
    console.log(
      `step ${step}: ${S.pages.length} pages, ${changed.length} values change${changed.length ? `: ${changed.slice(0, 12).join(", ")}` : ""}`,
    );
    if (!changed.length) {
      console.log(`Fixed point at step ${step}.`);
      break;
    }
    const k = key(next);
    const j = seen.indexOf(k);
    if (j >= 0) {
      console.log(
        `Cycle: the values after step ${step} equal those ${j ? `after step ${j}` : "R should show"}.`,
      );
      break;
    }
    seen.push(k);
    values = next;
  }
} finally {
  await browser.close();
  server.close();
}
