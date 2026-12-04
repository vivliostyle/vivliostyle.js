// Checks of the layouts of a case: the values its references show, whether
// they match where their targets are, and the differences between two
// layouts.

export function roman(n) {
  const table = [
    [1000, "m"],
    [900, "cm"],
    [500, "d"],
    [400, "cd"],
    [100, "c"],
    [90, "xc"],
    [50, "l"],
    [40, "xl"],
    [10, "x"],
    [9, "ix"],
    [5, "v"],
    [4, "iv"],
    [1, "i"],
  ];
  let s = "";
  for (const [v, c] of table)
    while (n >= v) {
      s += c;
      n -= v;
    }
  return s;
}

/**
 * The values of the target-*() functions of each reference (in their order),
 * read from the ::after text of the references on the pages. A reference in a
 * running element is shown on each page whose margin box shows the element:
 * all copies must show the same text (`runningProblems`).
 */
export function collectValues(c, pages) {
  const after = new Map();
  const running = new Set(
    c.refs.filter((ref) => ref.inRunning).map((ref) => ref.id),
  );
  const copies = new Map();
  for (const p of pages)
    for (const { ref, after: a } of p.refs) {
      if (running.has(ref)) {
        // Each copy holds the whole reference, so it must have the ::after.
        if (!copies.has(ref)) copies.set(ref, new Set());
        copies.get(ref).add(a);
        if (a !== null && !after.has(ref)) after.set(ref, a);
        continue;
      }
      // A reference split between pages: only its last fragment has the
      // ::after.
      if (a === null) continue;
      after.set(
        ref,
        after.has(ref) ? `${after.get(ref)} ${a}`.replace(/\s+/g, " ") : a,
      );
    }
  const values = new Map();
  const problems = [];
  const runningProblems = [];
  for (const [ref, texts] of copies)
    if (texts.has(null))
      problems.push(`${ref}: no ::after in a running element copy`);
    else if (texts.size > 1)
      runningProblems.push(
        `${ref}: running element copies differ: ${[...texts].map((t) => JSON.stringify(t)).join(" ")}`,
      );
  for (const ref of c.refs) {
    const s = after.get(ref.id);
    if (s === undefined) {
      // A running element may not be shown at all, e.g. with first-except.
      if (!running.has(ref.id)) problems.push(`${ref.id}: no ::after found`);
      continue;
    }
    const vals = [];
    let rest = s;
    for (const p of ref.parts) {
      if (p.fn === undefined) continue;
      const re = p.fn.startsWith("target-text") ? /«(.*?)»/ : /\[(.*?)\]/;
      const m = re.exec(rest);
      if (!m) {
        problems.push(`${ref.id}: cannot parse "${s}"`);
        break;
      }
      vals.push(m[1]);
      rest = rest.slice(m.index + m[0].length);
    }
    values.set(ref.id, vals);
    if (vals.some((v) => v.includes("??")))
      problems.push(`${ref.id}: unresolved "${s}"`);
  }
  return { values, problems, runningProblems };
}

/**
 * The values each reference should show in a layout: the page counter of the
 * page with the first fragment of its target, the figure number in the
 * target's caption, or the target heading's text. "??" for a missing target.
 */
export function expectedValues(c, pages) {
  const firstPage = new Map();
  const targetText = new Map();
  pages.forEach((p, i) => {
    for (const t of p.targets) {
      if (!firstPage.has(t.id)) {
        firstPage.set(t.id, i);
        targetText.set(t.id, t.text);
      }
    }
  });
  const values = new Map();
  for (const ref of c.refs) {
    const vals = [];
    for (const p of ref.parts) {
      if (p.fn === undefined) continue;
      const pi = firstPage.get(ref.target);
      let v;
      if (pi === undefined) v = "??";
      else if (p.fn.includes(", page")) {
        const pc = Number(pages[pi].pageCounter);
        v = p.fn.includes("lower-roman") ? roman(pc) : String(pc);
      } else if (p.fn.includes(", figure"))
        v = /Fig\. (\d+):/.exec(targetText.get(ref.target))?.[1];
      else v = c.targets.find((t) => t.id === ref.target)?.title;
      vals.push(v);
    }
    values.set(ref.id, vals);
  }
  return values;
}

/** Checks that each value shown matches where its target is. */
export function consistency(c, pages, values) {
  const expected = expectedValues(c, pages);
  const page = new Map();
  pages.forEach((p, i) => {
    for (const t of p.targets) if (!page.has(t.id)) page.set(t.id, i + 1);
  });
  const issues = [];
  for (const ref of c.refs) {
    const vals = values.get(ref.id);
    if (!vals) continue;
    if (!page.has(ref.target)) {
      issues.push(`${ref.id}: target ${ref.target} not found`);
      continue;
    }
    const fns = ref.parts.filter((p) => p.fn !== undefined);
    fns.forEach((p, k) => {
      const v = vals[k];
      const e = expected.get(ref.id)[k];
      if (v !== e)
        issues.push(
          `${ref.id} -> ${ref.target} (${p.fn.replace("attr(href), ", "")}): shows "${v}", target on page ${page.get(ref.target)} expects "${e}"`,
        );
    });
  }
  return issues;
}

// Rects equal within 1px: the span that holds a target-counter() value can
// shift glyph advances by a fraction of a pixel compared to a plain string.
function rectsClose(a, b) {
  if (a === b) return true;
  const la = a.split("\n");
  const lb = b.split("\n");
  if (la.length !== lb.length) return false;
  for (let i = 0; i < la.length; i++) {
    const [ka, va] = la[i].split(" ");
    const [kb, vb] = lb[i].split(" ");
    if (ka !== kb) return false;
    const xa = va.split(",").map(Number);
    const xb = vb.split(",").map(Number);
    if (xa.some((v, j) => Math.abs(v - xb[j]) > 1)) return false;
  }
  return true;
}

// Texts equal but for leader lengths that differ by one pattern: the leader
// search measures the content after the leader, whose target values R holds
// in spans, so a line that fits exactly takes one dot more or less.
function textsClose(a, b) {
  if (a === b) return true;
  const ta = a.split(/(\.{3,})/);
  const tb = b.split(/(\.{3,})/);
  return (
    ta.length === tb.length &&
    ta.every((t, i) =>
      i % 2 ? Math.abs(t.length - tb[i].length) <= 1 : t === tb[i],
    )
  );
}

/** Differences between the pages of two layouts, page by page. */
export function comparePages(a, b) {
  const diffs = [];
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i];
    const y = b[i];
    if (!x || !y) {
      diffs.push({
        page: i + 1,
        kind: "missing",
        a: x?.text?.slice(0, 120),
        b: y?.text?.slice(0, 120),
      });
      continue;
    }
    // The same page of the same document, on the same side.
    const position = (p) => `${p.spine}:${p.pageIndex} ${p.side}`;
    if (position(x) !== position(y)) {
      diffs.push({
        page: i + 1,
        kind: "position",
        a: position(x),
        b: position(y),
      });
      continue;
    }
    if (!textsClose(x.text, y.text))
      diffs.push({
        page: i + 1,
        kind: "text",
        a: x.text.slice(0, 300),
        b: y.text.slice(0, 300),
      });
    else if (!rectsClose(x.rects, y.rects))
      diffs.push({ page: i + 1, kind: "rects" });
  }
  return { count: [a.length, b.length], diffs };
}
