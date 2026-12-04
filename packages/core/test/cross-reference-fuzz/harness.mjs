// Harness: a local server for the core builds, the viewer resources and the
// generated cases, and a function that lays out a case in headless Chromium
// and extracts the data of each page.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";
import { repoRoot } from "../../../../scripts/core-build.mjs";

const harnessHtml = `<!doctype html>
<html><head><meta charset="utf-8"><title>Cross-reference fuzz</title>
<style>html,body{margin:0;height:100%}#vp{width:100%;height:100%;position:relative}</style>
<script>
document.write('<script src="/builds/' + encodeURIComponent(new URLSearchParams(location.search).get("build")) + '"><\\/script>');
</script>
</head><body><div id="vp"></div><script>
const q = new URLSearchParams(location.search);
const viewer = new vivliostyle.CoreViewer(
  { viewportElement: document.getElementById("vp"), userAgentRootURL: new URL("/resources/", location.href).href },
  { renderAllPages: q.get("all") !== "0", autoResize: false, pageViewMode: "singlePage" },
);
window.__viewer = viewer;
window.__errors = [];
window.__nav = null;
viewer.addListener("error", (p) => window.__errors.push(String(p.content && (p.content.error || p.content))));
viewer.addListener("nav", (p) => { window.__nav = { epage: p.epage, epageCount: p.epageCount, first: p.first, last: p.last }; });
viewer.addListener("readystatechange", () => { window.__ready = viewer.readyState; });
const src = q.get("src");
if (q.get("load") === "document") viewer.loadDocument({ url: src });
else viewer.loadPublication(src);
</script></body></html>`;

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

/**
 * Starts a server on a free local port: /harness.html, /builds/ (the core
 * builds in `buildsDir`), /resources/ (the viewer's UA resources) and /cases/
 * (`casesDir`).
 */
export async function startServer({ casesDir, buildsDir }) {
  const roots = {
    "/builds/": buildsDir,
    "/resources/": path.join(repoRoot, "packages/viewer/resources"),
    "/cases/": casesDir,
  };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    res.setHeader("Cache-Control", "no-store");
    if (url.pathname === "/harness.html") {
      res.writeHead(200, { "Content-Type": contentTypes[".html"] });
      res.end(harnessHtml);
      return;
    }
    for (const [prefix, dir] of Object.entries(roots)) {
      if (!url.pathname.startsWith(prefix)) continue;
      const file = path.resolve(
        dir,
        decodeURIComponent(url.pathname.slice(prefix.length)),
      );
      const rel = path.relative(dir, file);
      if (
        rel.startsWith("..") ||
        path.isAbsolute(rel) ||
        !fs.existsSync(file) ||
        fs.statSync(file).isDirectory()
      )
        break;
      res.writeHead(200, {
        "Content-Type":
          contentTypes[path.extname(file)] || "application/octet-stream",
      });
      fs.createReadStream(file).pipe(res);
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

/**
 * Launches headless Chromium. Use one browser per worker: several pages laid
 * out at once in one browser stall, as the background pages are throttled.
 */
export function launch() {
  return chromium.launch({
    headless: true,
    args: [
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
    ],
  });
}

// Extracts the data of one page container. Runs in the page.
function extractPage(orig) {
  // Measure a copy of the page in which the values of target-counter() and
  // target-text() are plain text, as in the static variant (S): the spans that
  // hold them shift glyph advances by a fraction of a pixel. The page itself
  // stays as it is, because the viewer can still write into it (on-demand
  // rendering).
  const display = orig.style.display;
  const p = orig.cloneNode(true);
  for (const s of [
    ...p.querySelectorAll(
      "[data-vivliostyle-target-counter],[data-vivliostyle-target-text]",
    ),
  ].reverse()) {
    const parent = s.parentNode;
    s.replaceWith(...s.childNodes);
    parent.normalize();
  }
  orig.style.display = "none";
  orig.after(p);
  p.style.display = "block";
  const norm = (s) => s.replace(/\s+/g, " ").trim();
  const text = norm(p.innerText || "");
  const o = p.getBoundingClientRect();
  // Leave out hidden elements, e.g. the originals of running elements, which
  // are out of the flow (position: fixed) and not shown.
  const rects = [...p.querySelectorAll("[data-adapt-eloff]")]
    .filter((e) => getComputedStyle(e).visibility !== "hidden")
    .map((e) => {
      const b = e.getBoundingClientRect();
      return `${e.localName}@${e.getAttribute("data-adapt-eloff")} ${[
        b.x - o.x,
        b.y - o.y,
        b.width,
        b.height,
      ]
        .map((v) => Math.round(v * 4) / 4)
        .join(",")}`;
    })
    .join("\n");
  // References: a elements with data-ref="<id>", and their ::after text.
  // Leave out hidden ones, in the originals of running elements: only their
  // copies in margin boxes are shown.
  const refs = [];
  for (const a of p.querySelectorAll("a[data-ref]")) {
    if (getComputedStyle(a).visibility === "hidden") continue;
    const after = a.querySelector('[data-adapt-pseudo="after"]');
    refs.push({
      ref: a.getAttribute("data-ref"),
      after: after ? norm(after.textContent) : null,
    });
  }
  // Targets: elements with data-tgt="<id>" (the caller takes the first
  // fragment of each).
  const targets = [...p.querySelectorAll("[data-tgt]")].map((e) => ({
    id: e.getAttribute("data-tgt"),
    text: norm(e.textContent).slice(0, 200),
  }));
  // The page counter, shown as "‹n›" in a margin box.
  const m = /‹([^›]*)›/.exec(text);
  const pageCounter = m ? m[1] : null;
  p.remove();
  orig.style.display = display;
  const spine = Number(p.getAttribute("data-vivliostyle-spine-index"));
  const pageIndex = Number(p.getAttribute("data-vivliostyle-page-index"));
  const side = p.getAttribute("data-vivliostyle-page-side");
  return { spine, pageIndex, side, text, rects, refs, targets, pageCounter };
}

/**
 * Lays out `src` with the core `build` (a file in the builds directory).
 * With `all`, all pages are rendered at once and returned as `pages`.
 * Otherwise, pages are rendered on demand: the harness steps through them
 * with "next" twice, from the first page each time, and returns the pages
 * shown in the first pass (`firstPass`) and the second (`pages`), and all
 * pages after that (`finalPages`). In the first pass, forward references show
 * "??" until their targets are laid out, by design.
 */
export async function render(
  browser,
  origin,
  src,
  { build, load = "document", all = true, timeoutMs = 60000 },
) {
  const context = await browser.newContext({
    viewport: { width: 1000, height: 1000 },
  });
  try {
    const page = await context.newPage();
    const q = new URLSearchParams({ src, load, all: all ? "1" : "0", build });
    await page.goto(`${origin}/harness.html?${q}`);
    const fn = `(${extractPage.toString()})`;
    const allPages = async () => {
      const pages = await page.evaluate(
        (fn) =>
          [
            ...document.querySelectorAll("[data-vivliostyle-page-container]"),
          ].map(eval(fn)),
        fn,
      );
      return pages.sort(
        (a, b) => a.spine - b.spine || a.pageIndex - b.pageIndex,
      );
    };
    if (all) {
      await page.waitForFunction(
        () => window.__ready === "complete" || window.__errors.length,
        undefined,
        { timeout: timeoutMs, polling: 50 },
      );
      const errors = await page.evaluate(() => window.__errors);
      return { pages: await allPages(), errors };
    }
    // On demand: capture each page once it is shown (nav event; on-demand
    // rendering does not reach readyState "complete") and its content has
    // settled.
    const waitNav = () =>
      page.waitForFunction(
        () => window.__nav || window.__errors.length,
        undefined,
        { timeout: timeoutMs, polling: 50 },
      );
    const visible = () =>
      page.evaluate((fn) => {
        const f = eval(fn);
        const shown = [
          ...document.querySelectorAll("[data-vivliostyle-page-container]"),
        ].filter((p) => p.style.display !== "none");
        return {
          data: shown.map(f),
          nav: window.__nav,
          errors: window.__errors.length,
        };
      }, fn);
    const stepThrough = async () => {
      const pages = [];
      for (let i = 0; i < 300; i++) {
        await waitNav();
        let prev = null;
        let cur;
        for (let k = 0; k < 40; k++) {
          cur = await visible();
          const key = JSON.stringify(cur.data);
          if (key === prev) break;
          prev = key;
          await page.waitForTimeout(100);
        }
        if (cur.errors) break;
        pages.push(cur.data[0] ?? null);
        if (!cur.nav || cur.nav.last) break;
        await page.evaluate(() => {
          window.__nav = null;
          window.__viewer.navigateToPage("next");
        });
      }
      return pages;
    };
    const firstPass = await stepThrough();
    await page.evaluate(() => {
      window.__nav = null;
      window.__viewer.navigateToPage("first");
    });
    const pages = await stepThrough();
    const errors = await page.evaluate(() => window.__errors);
    return { pages, firstPass, finalPages: await allPages(), errors };
  } finally {
    await context.close();
  }
}
