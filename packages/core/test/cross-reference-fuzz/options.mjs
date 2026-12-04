// Command-line options shared by run.mjs and iterate.mjs.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { buildCore, repoRoot } from "../../../../scripts/core-build.mjs";
import { EXTRA_FEATURES, FEATURES } from "./generate.mjs";

export const commonUsage = `  --core <git-ref|worktree>
                 Vivliostyle core to test: built from a git ref (e.g. v2.47.0,
                 master, HEAD~1; cached by commit) or from the working tree
                 (default: worktree).
  --features <a,b,...>
                 Generate cases with exactly these features instead of random
                 ones: ${[...FEATURES, ...EXTRA_FEATURES].join(", ")}.
  --cross <0|1>  Generate single documents (0) or publications with one
                 document per chapter (1) instead of a random choice.
  --out <dir>    Output directory (default: artifacts/cross-reference-fuzz).
  --help         Show this help.`;

/**
 * Parses `argv` into positional arguments and options. `own` maps the names
 * of the command's own options to their default values (booleans are flags).
 */
export function parseArgs(argv, usage, own = {}) {
  const opts = {
    core: "worktree",
    features: undefined,
    crossSpine: undefined,
    outDir: path.join(repoRoot, "artifacts", "cross-reference-fuzz"),
    ...own,
  };
  const positional = [];
  const fail = (message) => {
    console.error(`${message}\n\n${usage}`);
    process.exit(2);
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) fail(`Missing value for ${a}`);
      return argv[++i];
    };
    if (a === "--help" || a === "-h") {
      console.log(usage);
      process.exit(0);
    } else if (a === "--core") opts.core = next();
    else if (a === "--features") {
      opts.features = next().split(",");
      const known = [...FEATURES, ...EXTRA_FEATURES];
      const unknown = opts.features.filter((f) => !known.includes(f));
      if (unknown.length) fail(`Unknown features: ${unknown.join(", ")}`);
    } else if (a === "--cross") {
      const v = next();
      if (v !== "0" && v !== "1") fail(`Invalid value for --cross: ${v}`);
      opts.crossSpine = v === "1";
    } else if (a === "--out") opts.outDir = path.resolve(next());
    else if (a.startsWith("--")) {
      const name = a.slice(2).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      if (!(name in own)) fail(`Unknown option: ${a}`);
      opts[name] = typeof own[name] === "boolean" ? true : next();
    } else positional.push(a);
  }
  return { positional, opts, fail };
}

/** Builds the core of `opts.core`; returns its file name in the builds dir. */
export async function prepareCore(opts) {
  const buildsDir = path.join(opts.outDir, "builds");
  console.log(`Building core (${opts.core})...`);
  if (opts.core !== "worktree") {
    const { file } = await buildCore(opts.core, buildsDir, { minify: true });
    return { buildsDir, build: file };
  }
  // Each case loads the build again, and every process would write the
  // working tree build to the same file: build it in a directory of this
  // process and lay out the cases with a copy named by its content, which
  // another run cannot change meanwhile (a run with the same build replaces
  // the copy at once, by renaming).
  fs.mkdirSync(buildsDir, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(buildsDir, "tmp-worktree-"));
  try {
    const { outfile } = await buildCore("worktree", tmpDir, { minify: true });
    const content = fs.readFileSync(outfile);
    const hash = crypto.createHash("sha256").update(content).digest("hex");
    const copy = `core-worktree-${hash.slice(0, 12)}.js`;
    fs.renameSync(outfile, path.join(buildsDir, copy));
    return { buildsDir, build: copy };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
