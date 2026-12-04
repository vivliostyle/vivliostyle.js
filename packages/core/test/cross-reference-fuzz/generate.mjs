// Generates random test documents that combine cross-references
// (target-counter() and target-text()) with other pagination features.
// Each case has two variants with the same HTML, so that the source offsets of
// all elements are the same in both:
//   R: references.css uses target-counter() and target-text()
//   S: references.css (written later from R's final values) uses the values
//      as literal strings
//
// A seed always generates the same document: do not change the order in which
// the random streams are used, or known seeds stop reproducing.

export function rng(seed) {
  let s = seed >>> 0 || 1;
  const next = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  return {
    next,
    int: (a, b) => a + Math.floor(next() * (b - a + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
  };
}

const words = (
  "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore " +
  "magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo " +
  "consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint " +
  "occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum"
).split(" ");

export const FEATURES = [
  "named", // chapters on a named page with other margins
  "tocNamed", // TOC on a named page with other margins
  "breakBefore", // chapters with break-before: page/recto/verso/left/right
  "leftRight", // :left/:right pages with different content widths
  "first", // :first page with a larger top margin
  "nth", // :nth(1) of the chapter page group with a larger top margin
  "pageFloats", // page floats (top/bottom) with references to them
  "footnotes", // footnotes, some containing references
  "running", // string-set running heads
  "pagesTotal", // counter(pages) in a margin box
  "multicol", // two-column chapters
  "vertical", // vertical-rl writing mode
  "widows", // widows/orphans 3, break-after: avoid, break-inside: avoid
  "leader", // leader() in the TOC
  "targetText", // target-text() in the TOC and in text
  "backRefs", // references to earlier targets
  "cssFloats", // inline-start floats in paragraphs
  "table", // tables with repeated headers and references in cells
  "figCounter", // target-counter(attr(href), figure)
  "pageCounterStyle", // TOC page numbers in lower-roman
];

// Features decided from a separate random stream, so that adding them does not
// change the documents generated for the features above.
export const EXTRA_FEATURES = [
  "runningElements", // position: running() headers shown with element(), some with references
];

/**
 * Generates the case of a seed. `opts.features` (names from FEATURES and
 * EXTRA_FEATURES) and `opts.crossSpine` (one document per chapter in a
 * publication) override the random choices.
 */
export function generate(seed, opts = {}) {
  const r = rng(seed * 7919 + 17);
  const f = {};
  for (const name of FEATURES)
    f[name] = opts.features ? opts.features.includes(name) : r.chance(0.4);
  const r2 = rng(seed * 104729 + 31);
  for (const name of EXTRA_FEATURES)
    f[name] = opts.features ? opts.features.includes(name) : r2.chance(0.4);
  const text2 = (n) => {
    const w = [];
    for (let i = 0; i < n; i++) w.push(r2.pick(words));
    return w.join(" ");
  };
  const crossSpine = opts.crossSpine ?? r.chance(0.3);
  const text = (n) => {
    const w = [];
    for (let i = 0; i < n; i++) w.push(r.pick(words));
    return w.join(" ");
  };
  const title = () => {
    const t = text(r.int(1, r.chance(0.3) ? 14 : 5));
    return t[0].toUpperCase() + t.slice(1);
  };

  const nChap = r.int(2, 6);
  const chapters = [];
  let figNo = 0;
  for (let c = 1; c <= nChap; c++) {
    const ch = {
      id: `s${c}`,
      title: title(),
      blocks: [],
      file: crossSpine ? `c${c}.html` : "index.html",
    };
    const nBlocks = r.int(1, 6);
    for (let b = 0; b < nBlocks; b++) {
      const kind =
        f.pageFloats && r.chance(0.3)
          ? "figure"
          : f.table && r.chance(0.15)
            ? "table"
            : "p";
      if (kind === "figure") {
        figNo++;
        ch.blocks.push({
          kind,
          id: `f${figNo}`,
          height: r.int(8, 40),
          float: r.pick(["top", "bottom", "top", "snap-block"]),
        });
      } else if (kind === "table") {
        ch.blocks.push({ kind, rows: r.int(3, 14) });
      } else {
        ch.blocks.push({
          kind,
          words: r.int(8, 70),
          refs: r.int(0, 2),
          fn: f.footnotes && r.chance(0.35),
        });
      }
    }
    chapters.push(ch);
  }
  const targets = [
    ...chapters.map((ch) => ({
      id: ch.id,
      kind: "h",
      file: ch.file,
      title: ch.title,
    })),
    ...chapters.flatMap((ch) =>
      ch.blocks
        .filter((b) => b.kind === "figure")
        .map((b) => ({ id: b.id, kind: "fig", file: ch.file })),
    ),
  ];

  // References: { id, cls, target (id), parts of the ::after content }
  const refs = [];
  const newRef = (cls, targetId, parts) => {
    const id = `r${refs.length + 1}`;
    refs.push({ id, cls, target: targetId, parts });
    return id;
  };
  const pageCounterFn = f.pageCounterStyle
    ? "target-counter(attr(href), page, lower-roman)"
    : "target-counter(attr(href), page)";
  const hrefTo = (fromFile, t) =>
    crossSpine && fromFile !== t.file ? `${t.file}#${t.id}` : `#${t.id}`;

  const refHtml = (fromFile, cls, t, label, inRunning = false) => {
    let parts;
    if (cls === "tt")
      parts = [
        { lit: ' "«" ' },
        { fn: "target-text(attr(href), content)" },
        { lit: ' "»"' },
      ];
    else if (cls === "fig")
      parts = [
        { lit: ' " Fig. [" ' },
        { fn: "target-counter(attr(href), figure)" },
        { lit: ' "]"' },
      ];
    else
      parts = [
        { lit: ' " [" ' },
        { fn: "target-counter(attr(href), page)" },
        { lit: ' "]"' },
      ];
    const id = newRef(cls, t.id, parts);
    if (inRunning) refs.at(-1).inRunning = true;
    return `<a class="ref ${cls}" data-ref="${id}" href="${hrefTo(fromFile, t)}">${label}</a>`;
  };

  // Running header of a chapter (runningElements): where it is in the chapter
  // (0: before the heading, 1: after it, 2: before a later block, if any), and
  // its content, possibly with a reference and the page number.
  const runningHeads = chapters.map((ch) => {
    if (!f.runningElements || !r2.chance(0.85)) return null;
    const where = r2.pick([0, 0, 0, 1, 2]);
    const at =
      where === 2 && ch.blocks.length > 1
        ? r2.int(1, ch.blocks.length - 1)
        : null;
    let ref = null;
    if (r2.chance(0.6)) {
      const t = r2.chance(0.5)
        ? targets.find((x) => x.id === ch.id)
        : r2.pick(targets);
      let cls = "pg";
      if (t.kind === "fig" && f.figCounter && r2.chance(0.5)) cls = "fig";
      else if (t.kind === "h" && r2.chance(0.4)) cls = "tt";
      ref = { cls, t };
    }
    return {
      where: at === null ? Math.min(where, 1) : 2,
      at,
      label: text2(r2.int(1, 3)),
      ref,
      page: r2.chance(0.3),
    };
  });
  const runningHeadHtml = (ch, ci) => {
    const rh = runningHeads[ci];
    let h = `<p class="rh">${rh.label}`;
    if (rh.ref)
      h += ` ${refHtml(ch.file, rh.ref.cls, rh.ref.t, text2(1), true)}`;
    if (rh.page) h += ` <span class="rhpg"></span>`;
    return h + `</p>`;
  };

  // --- TOC
  const tocFile = crossSpine ? "toc.html" : "index.html";
  let toc = `<nav class="toc"><h1 class="toc-title">Contents</h1><ol>`;
  for (const t of targets.filter((t) => t.kind === "h")) {
    let parts = [];
    if (f.leader) parts.push({ lit: ' leader(".")' });
    if (f.targetText && r.chance(0.6))
      parts.push(
        { lit: ' " «" ' },
        { fn: "target-text(attr(href), content)" },
        { lit: ' "»"' },
      );
    parts.push({ lit: ' " [" ' }, { fn: pageCounterFn }, { lit: ' "]"' });
    const id = newRef("toc", t.id, parts);
    const label = f.targetText ? text(r.int(1, 3)) : t.title;
    toc += `<li><a class="ref toc" data-ref="${id}" href="${hrefTo(tocFile, t)}">${label}</a></li>`;
  }
  toc += `</ol></nav>`;

  // --- Chapters
  const chapterHtml = (ch, ci) => {
    let h = `<section class="chap" id="sec-${ch.id}">`;
    const rh = runningHeads[ci];
    if (rh?.where === 0) h += runningHeadHtml(ch, ci);
    h += `<h1 id="${ch.id}" data-tgt="${ch.id}">${ch.title}</h1>`;
    if (rh?.where === 1) h += runningHeadHtml(ch, ci);
    for (const [bi, b] of ch.blocks.entries()) {
      if (rh?.where === 2 && rh.at === bi) h += runningHeadHtml(ch, ci);
      if (b.kind === "figure") {
        h += `<figure class="pf pf-${b.float}" id="${b.id}" data-tgt="${b.id}" style="height: ${b.height}mm"><figcaption>${text(r.int(1, 6))}</figcaption></figure>`;
      } else if (b.kind === "table") {
        h += `<table><thead><tr><th>Head</th><th>Ref</th></tr></thead><tbody>`;
        for (let i = 0; i < b.rows; i++) {
          const t = r.pick(targets);
          h += `<tr><td>${text(r.int(1, 6))}</td><td>${r.chance(0.4) ? refHtml(ch.file, t.kind === "h" && f.targetText && r.chance(0.5) ? "tt" : "pg", t, "see") : text(1)}</td></tr>`;
        }
        h += `</tbody></table>`;
      } else {
        const ws = text(b.words).split(" ");
        const slots = [];
        for (let i = 0; i < b.refs; i++) slots.push(r.int(0, ws.length - 1));
        for (const s of slots.sort((a, b) => b - a)) {
          // Forward or backward reference.
          const later = targets.filter(
            (t) =>
              t.kind === "fig" ||
              chapters.indexOf(chapters.find((c) => c.id === t.id)) > ci,
          );
          const earlier = targets.filter((t) => !later.includes(t));
          const pool =
            f.backRefs && earlier.length && r.chance(0.5)
              ? earlier
              : later.length
                ? later
                : targets;
          const t = r.pick(pool);
          let cls = "pg";
          if (t.kind === "fig" && f.figCounter && r.chance(0.5)) cls = "fig";
          else if (t.kind === "h" && f.targetText && r.chance(0.5)) cls = "tt";
          ws.splice(s + 1, 0, refHtml(ch.file, cls, t, text(r.int(1, 2))));
        }
        if (b.fn) {
          const fnRef = r.chance(0.5)
            ? refHtml(ch.file, "pg", r.pick(targets), "cf.")
            : "";
          ws.splice(
            r.int(0, ws.length),
            0,
            `<span class="fn">${text(r.int(4, 25))} ${fnRef}</span>`,
          );
        }
        if (f.cssFloats && r.chance(0.3)) {
          ws.unshift(
            `<span class="cf" style="height: ${r.int(5, 20)}mm"></span>`,
          );
        }
        h += `<p>${ws.join(" ")}</p>`;
      }
    }
    h += `</section>`;
    return h;
  };

  // --- CSS
  let base = `@page { size: 100mm 80mm; margin: 10mm 10mm; font-size: 9pt;
  @bottom-right { content: "‹" counter(page) "›"; font-size: 6pt; } }
html { font: 9pt/1.4 serif; }
body { margin: 0; }
h1 { font-size: 12pt; margin: 2mm 0; }
p { margin: 0 0 1.5mm; }
.toc ol { margin: 0; padding-left: 5mm; }
.toc-title { margin-top: 0; }
figure { margin: 0; background: #ddd; counter-increment: figure; }
figcaption::before { content: "Fig. " counter(figure) ": "; }
table { border-collapse: collapse; margin: 1mm 0; }
td, th { border: 0.5pt solid; padding: 0.5mm 1mm; }
`;
  if (f.named)
    base += `.chap { page: chap; }\n@page chap { margin: 14mm 8mm 8mm 12mm; }\n`;
  if (f.tocNamed)
    base += `.toc { page: front; }\n@page front { margin: 8mm 14mm; }\n`;
  if (f.breakBefore) {
    chapters.forEach((ch) => {
      const v = r.pick([
        "page",
        "recto",
        "verso",
        "left",
        "right",
        "auto",
        "page",
      ]);
      base += `#sec-${ch.id} { break-before: ${v}; }\n`;
    });
  }
  if (f.leftRight)
    base += `@page :left { margin-left: 18mm; margin-right: 6mm; }\n@page :right { margin-left: 8mm; margin-right: 8mm; }\n`;
  if (f.first) base += `@page :first { margin-top: 24mm; }\n`;
  if (f.nth)
    base += f.named
      ? `@page chap:nth(1) { margin-top: 22mm; }\n`
      : `@page :nth(2) { margin-top: 20mm; }\n`;
  base += `@page :blank { @top-center { content: "BLANK"; } }\n`;
  if (f.pageFloats)
    base += `.pf-top { float: top; float-reference: page; }\n.pf-bottom { float: bottom; float-reference: page; }\n.pf-snap-block { float: snap-block; float-reference: page; }\n`;
  if (f.footnotes) base += `.fn { float: footnote; font-size: 7pt; }\n`;
  if (f.running)
    base += `.chap h1 { string-set: chap content(); }\n@page { @top-left { content: string(chap); font-size: 6pt; } }\n`;
  if (f.pagesTotal)
    base += `@page { @top-right { content: counter(page) " of " counter(pages); font-size: 6pt; } }\n`;
  if (f.multicol)
    base += `.chap { columns: 2; column-gap: 4mm; }\n.chap h1 { column-span: all; }\n`;
  if (f.vertical) base += `:root { writing-mode: vertical-rl; }\n`;
  if (f.widows)
    base += `p { widows: 3; orphans: 3; }\nh1 { break-after: avoid; }\n.toc li { break-inside: avoid; }\n`;
  if (f.cssFloats)
    base += `.cf { float: left; width: 10mm; background: #ccc; margin-right: 1mm; }\n`;
  if (f.table) base += `thead { display: table-header-group; }\n`;
  if (f.runningElements) {
    const keyword = r2.pick(["", "", ", start", ", last", ", first-except"]);
    base += `.rh { position: running(rh); margin: 0; font-size: 6pt; }\n.rhpg::before { content: "p. " counter(page); }\n`;
    base += `@page { @bottom-center { content: element(rh${keyword}); } }\n`;
  }

  const htmlDoc = (body) =>
    `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>Cross-reference case ${seed}</title>` +
    `<link rel="stylesheet" href="base.css"><link rel="stylesheet" href="references.css"></head>\n<body>${body}</body></html>\n`;

  const files = {};
  if (crossSpine) {
    files["toc.html"] = htmlDoc(toc);
    chapters.forEach((ch, i) => (files[ch.file] = htmlDoc(chapterHtml(ch, i))));
    files["publication.json"] = JSON.stringify(
      {
        "@context": ["https://schema.org", "https://www.w3.org/ns/pub-context"],
        type: "Book",
        name: `Cross-reference case ${seed}`,
        readingOrder: [
          { url: "toc.html", rel: "contents" },
          ...chapters.map((ch) => ({ url: ch.file })),
        ],
      },
      null,
      1,
    );
  } else {
    files["index.html"] = htmlDoc(toc + chapters.map(chapterHtml).join(""));
  }
  files["base.css"] = base;
  // One rule per reference (the TOC references differ in their parts), made
  // after the chapters, which create the other references.
  const referencesCss = refs
    .map(
      (ref) =>
        `a[data-ref="${ref.id}"]::after { content:${ref.parts.map((p) => (p.lit !== undefined ? p.lit : " " + p.fn)).join("")}; }`,
    )
    .join("\n");
  return {
    seed,
    features: Object.keys(f).filter((k) => f[k]),
    crossSpine,
    entry: crossSpine ? "publication.json" : "index.html",
    load: crossSpine ? "publication" : "document",
    files,
    referencesCss,
    refs,
    targets,
  };
}

/**
 * references.css of the S variant: each target-*() function replaced by its
 * value (`values`: reference id -> values in the order of the functions).
 */
export function staticReferencesCss(c, values) {
  const q = (s) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  return c.refs
    .map((ref) => {
      const vals = values.get(ref.id) ?? [];
      let k = 0;
      const content = ref.parts
        .map((p) => (p.lit !== undefined ? p.lit : " " + q(vals[k++] ?? "??")))
        .join("");
      return `a[data-ref="${ref.id}"]::after { content:${content}; }`;
    })
    .join("\n");
}
