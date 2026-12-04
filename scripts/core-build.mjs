/**
 * Builds of Vivliostyle core from git refs or the working tree, for the tools
 * that lay out documents with several core versions (scripts/layout-perf.mjs,
 * packages/core/test/cross-reference-fuzz).
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(__dirname, "..");
const coreDir = path.join(repoRoot, "packages/core");
// Change when the build settings change, to rebuild the cached bundles.
const buildFormat = 2;

function git(...args) {
  return execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" }).trim();
}

/**
 * Build the core as an IIFE bundle exposing the global `vivliostyle`.
 * `spec` is a git ref (e.g. "v2.45.2", "master", "HEAD~1") or "worktree".
 * A minified bundle is used for timing, as in production; an unminified one
 * with a source map for profiling, to get readable function names.
 * Builds of a commit are cached in `buildsDir` by its hash. The core's
 * tsconfig.json of the same revision is used, as its compiler options (e.g.
 * useDefineForClassFields) affect the generated code.
 */
export async function buildCore(spec, buildsDir, { minify }) {
  fs.mkdirSync(buildsDir, { recursive: true });
  let dir = coreDir;
  let key;
  if (spec === "worktree") {
    key = "worktree";
  } else {
    const sha = git("rev-parse", "--verify", `${spec}^{commit}`);
    key = sha.slice(0, 12);
    dir = path.join(buildsDir, `rev-${key}`);
    // Written after a complete extraction, so that a partial one is redone.
    const completeMarker = path.join(dir, ".complete");
    if (!fs.existsSync(completeMarker)) {
      // A directory of this process, so that runs at the same time do not
      // extract into the same one.
      const extractDir = path.join(buildsDir, `tmp-${key}-${process.pid}`);
      const tarFile = `${extractDir}.tar`;
      fs.rmSync(extractDir, { recursive: true, force: true });
      fs.mkdirSync(extractDir, { recursive: true });
      const paths = ["packages/core/src"];
      try {
        git("cat-file", "-e", `${sha}:packages/core/tsconfig.json`);
        paths.push("packages/core/tsconfig.json");
      } catch {
        // An old revision without the core's own tsconfig.json.
      }
      git("archive", "--format=tar", "-o", tarFile, sha, ...paths);
      execFileSync("tar", ["-xf", tarFile, "-C", extractDir]);
      fs.rmSync(tarFile);
      // Unless another run has completed the same extraction meanwhile.
      if (!fs.existsSync(completeMarker)) {
        fs.rmSync(dir, { recursive: true, force: true });
        fs.renameSync(path.join(extractDir, "packages/core"), dir);
        fs.writeFileSync(completeMarker, "");
      }
      fs.rmSync(extractDir, { recursive: true, force: true });
    }
  }
  const file = `core-${key}-b${buildFormat}${minify ? "" : "-dev"}.js`;
  const outfile = path.join(buildsDir, file);
  if (key === "worktree" || !fs.existsSync(outfile)) {
    // Build in a directory of this process and move the files into place at
    // once, so that a run at the same time never loads a partly written build.
    const tmpDir = path.join(buildsDir, `tmp-build-${process.pid}`);
    const tmpOutfile = path.join(tmpDir, file);
    fs.rmSync(tmpDir, { recursive: true, force: true });
    await esbuild.build({
      entryPoints: [path.join(dir, "src", "vivliostyle.ts")],
      tsconfig: fs.existsSync(path.join(dir, "tsconfig.json"))
        ? path.join(dir, "tsconfig.json")
        : undefined,
      bundle: true,
      format: "iife",
      globalName: "vivliostyle",
      define: { VIVLIOSTYLE_DEBUG: "false" },
      target: "es2022",
      minify,
      sourcemap: !minify,
      outfile: tmpOutfile,
      nodePaths: [
        path.join(repoRoot, "packages/core/node_modules"),
        path.join(repoRoot, "node_modules"),
      ],
      logLevel: "warning",
    });
    for (const name of fs.readdirSync(tmpDir))
      fs.renameSync(path.join(tmpDir, name), path.join(buildsDir, name));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  return { file, outfile, key };
}
