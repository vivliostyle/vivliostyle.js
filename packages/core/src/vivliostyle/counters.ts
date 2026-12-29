/**
 * Copyright 2016 Daishinsha Inc.
 * Copyright 2019 Vivliostyle Foundation
 *
 * Vivliostyle.js is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * Vivliostyle.js is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with Vivliostyle.js.  If not, see <http://www.gnu.org/licenses/>.
 *
 * @fileoverview Counters, named strings, and running elements
 */
import * as Asserts from "./asserts";
import * as Base from "./base";
import * as Css from "./css";
import * as CssCascade from "./css-cascade";
import * as CssProp from "./css-prop";
import * as CssStyler from "./css-styler";
import * as Exprs from "./exprs";
import * as FirstLetter from "./first-letter";
import * as TextPolyfill from "./text-polyfill";
import * as TextTransform from "./text-transform";
import * as Vgen from "./vgen";
import * as Vtree from "./vtree";
import { Layout } from "./types";

// These generated spans can be updated after layout, including in clones
// of running elements. Retain the width transform when replacing the text.
const fullWidthAttribute = "data-viv-full-width";

export function markFullWidthCounter(
  element: Element,
  transform = "full-width",
  lang?: string | null,
  whitespace?: Vtree.Whitespace,
  spacing?: string,
): void {
  if (
    element.hasAttribute(PAGES_COUNTER_ATTR) ||
    element.hasAttribute(PAGE_COUNTER_ATTR) ||
    element.hasAttribute(NAMED_STRING_PAGE_COUNTER_ATTR) ||
    element.hasAttribute(TARGET_COUNTER_ATTR) ||
    element.hasAttribute(TARGET_TEXT_ATTR)
  ) {
    element.setAttribute(fullWidthAttribute, transform);
    if (spacing) element.setAttribute("data-viv-generated-spacing", spacing);
    if (lang) element.setAttribute("data-viv-transform-lang", lang);
    if (whitespace != null)
      element.setAttribute("data-viv-transform-space", String(whitespace));
  }
}

export function markGeneratedCounters(
  container: Element,
  transform: Css.Val,
  lang: string | null,
  spacing?: string,
): void {
  for (const span of container.querySelectorAll("span")) {
    if (!span.closest("[data-viv-running-clone]"))
      markFullWidthCounter(
        span,
        transform.toString(),
        lang,
        undefined,
        spacing,
      );
  }
}

// Running elements may be cloned before insertion. Save their whitespace
// mode when available and otherwise use the current computed style.
export function updateGeneratedText(node: Element, value: string): boolean {
  const transform = node.getAttribute(fullWidthAttribute);
  const lang = node.getAttribute("data-viv-transform-lang");
  const saved = node.getAttribute("data-viv-transform-space");
  const whitespace =
    saved != null
      ? Number(saved)
      : transform
        ? TextPolyfill.generatedWhitespace(node)
        : null;
  const expected = transform
    ? TextTransform.toFullWidth(
        TextTransform.prepareCase(
          value,
          transform,
          lang,
          () => TextPolyfill.inlineNeighbor(node, true)?.data ?? "",
        ),
        whitespace === Vtree.Whitespace.PRESERVE,
      )
    : value;
  const changed = node.textContent !== expected;
  if (!changed && (!transform || getSourceTextContent(node) === value))
    return false;
  if (transform) {
    // Chromium may reuse the old Text node for textContent assignments,
    // retaining stale entries in the source and case maps.
    node.replaceChildren(value);
    TextPolyfill.transformGeneratedContent(node, transform, lang, whitespace);
    TextPolyfill.refreshGeneratedSpacing(node as HTMLElement, lang);
  } else {
    node.textContent = value;
  }
  return changed;
}

/**
 * Clone counter values.
 */
function cloneCounterValues(
  counters: CssCascade.CounterValues,
): CssCascade.CounterValues {
  const result = Object.create(null) as CssCascade.CounterValues;
  Object.keys(counters).forEach((name) => {
    result[name] = Array.from(counters[name]);
  });
  return result;
}

/**
 * Decode CSS string escape sequences.
 * e.g., `\22` → `"`, `\A` → newline, `\\` → `\`
 */
function decodeCssString(s: string): string {
  return s.replace(/\\([0-9a-fA-F]{1,6})\s?|\\(.)/g, (_, hex, ch) => {
    if (hex) {
      return String.fromCodePoint(parseInt(hex, 16));
    }
    return ch;
  });
}

/**
 * The text content of a node, without the hyphens written where its lines
 * are broken across pages or columns (Issue #2329).
 */
function getSourceTextContent(node: Node): string {
  let text = "";
  const walker = node.ownerDocument.createTreeWalker(
    node,
    NodeFilter.SHOW_TEXT,
  );
  while (walker.nextNode()) {
    text += Vtree.getSourceText(walker.currentNode as Text);
  }
  return text;
}

/**
 * Whether the element is ::first-letter or ::first-line, which has a part of
 * the content of an element, unlike the other pseudo-elements.
 */
function isFirstLetterOrLine(element: Element): boolean {
  return !!element.getAttribute("data-adapt-pseudo")?.startsWith("first-");
}

/**
 * Extract text content from an element for a specific pseudo-element.
 * @param element The DOM element to extract text from
 * @param pseudoElement The pseudo-element type: "content", "before", "after" or "marker"
 * @returns The extracted text, or empty string if not found
 */
function extractPseudoElementText(
  element: Element,
  pseudoElement: "content" | "before" | "after" | "marker",
): string {
  if (pseudoElement === "content") {
    // Get main content (excluding ::before and ::after)
    return extractFragmentsContentText([element]);
  } else if (pseudoElement === "marker") {
    // ::footnote-marker inside, generated as a child of the footnote element,
    // also of a footnote that is a list item, with or without its own
    // ::marker. Not of a descendant, e.g., an unreferenced footnote aside,
    // which stays in the flow with its ::footnote-marker
    const footnoteMarker = element.querySelector(
      `:scope > [data-adapt-pseudo="footnote-marker"]`,
    );
    if (footnoteMarker) {
      return getSourceTextContent(footnoteMarker);
    }
    // Native ::marker: read from --viv-marker-content CSS custom property.
    // The property is always set as an inline style on the element itself
    // (via computedStyle in vgen.ts), so element.style is sufficient.
    // Avoid getComputedStyle here as it can cause unwanted style computation
    // side effects on unrelated elements (e.g., canvas image-orientation).
    // Read it before the marker elements below, which may be of nested list
    // items, so that e.g. `content: none` gives no text
    const markerContent =
      (element as HTMLElement).style?.getPropertyValue("--viv-marker-source") ||
      (element as HTMLElement).style?.getPropertyValue("--viv-marker-content");
    if (markerContent) {
      // Extract only string components from the CSS content value.
      // e.g., url(icon.png) "1. " → "1. " (url() tokens are ignored)
      const stringMatches = markerContent.match(
        /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g,
      );
      return (stringMatches ?? [])
        .map((s) => decodeCssString(s.substring(1, s.length - 1)))
        .join("");
    }
    // Marker generated as an element (see
    // CascadeInstance.processMarkerElementProps()), whose list item has no
    // --viv-marker-content
    const pseudoElem = element.querySelector(`[data-adapt-pseudo="marker"]`);
    return pseudoElem ? getSourceTextContent(pseudoElem) : "";
  } else {
    // Extract ::before or ::after content
    const [pseudoElem, ...others] = element.querySelectorAll(
      `[data-adapt-pseudo="${pseudoElement}"]`,
    );
    if (!pseudoElem) {
      return "";
    }
    // The rest of it is in another box, outside ::first-letter, if
    // ::first-letter ends in it
    const getOriginatingElement = (pseudo: Element) => {
      let parent = pseudo.parentElement;
      while (isFirstLetterOrLine(parent)) {
        parent = parent.parentElement;
      }
      return parent;
    };
    const originatingElement = getOriginatingElement(pseudoElem);
    const rest = others.filter(
      (other) =>
        isBoxBrokenAt(other, "start") &&
        getOriginatingElement(other) === originatingElement,
    );
    return [pseudoElem, ...rest].map(getSourceTextContent).join("");
  }
}

/**
 * The text of an element for target-text(), by pseudo-element.
 */
function extractTargetText(element: Element): {
  [pseudoElement: string]: string;
} {
  return {
    content: extractPseudoElementText(element, "content"),
    before: extractPseudoElementText(element, "before"),
    after: extractPseudoElementText(element, "after"),
    marker: extractPseudoElementText(element, "marker"),
  };
}

/**
 * The content text of an element split into fragments, excluding the text of
 * pseudo-elements. The copies of repeated elements, e.g. table headers and
 * footers repeated on each page, are taken once: a header from the first
 * fragment that has it, and a footer from the last one (Issue #2311). The
 * hyphen written at the end of a fragment broken in a word is not taken
 * (Issue #2329).
 */
function extractFragmentsContentText(
  fragments: Element[],
  withoutFooters = false,
): string {
  const pieces: { text: string; repeated?: string; footer?: boolean }[] = [];
  const walk = (node: Node, piece: { text: string } | null) => {
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = Vtree.getSourceText(child as Text);
        if (piece) {
          piece.text += text;
        } else {
          pieces.push({ text });
        }
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const elem = child as Element;
        if (
          elem.hasAttribute("data-adapt-pseudo") &&
          !isFirstLetterOrLine(elem)
        ) {
          continue;
        }
        const repeated =
          !piece && elem.hasAttribute("data-adapt-spec")
            ? elem.getAttribute(Base.ELEMENT_OFFSET_ATTR)
            : null;
        if (repeated) {
          const repeatedPiece = {
            text: "",
            repeated,
            footer:
              elem.localName === "tfoot" ||
              (elem as HTMLElement).style?.display === "table-footer-group",
          };
          pieces.push(repeatedPiece);
          walk(elem, repeatedPiece);
        } else {
          walk(elem, piece);
        }
      }
    }
  };
  for (const fragment of fragments) {
    walk(fragment, null);
  }
  const kept = new Map<string, number>();
  pieces.forEach((piece, index) => {
    if (piece.repeated && (piece.footer || !kept.has(piece.repeated))) {
      kept.set(piece.repeated, index);
    }
  });
  return pieces
    .filter(
      (piece, index) =>
        !piece.repeated ||
        (kept.get(piece.repeated) === index &&
          !(withoutFooters && piece.footer)),
    )
    .map((piece) => piece.text)
    .join("");
}

/**
 * The text of the ::before or ::after pseudo-element of an element itself (not
 * of a descendant), or null if it has none in this fragment.
 */
function getOwnPseudoElementText(
  element: Element,
  pseudoElement: "before" | "after",
): string | null {
  for (const child of element.children) {
    if (child.getAttribute("data-adapt-pseudo") === pseudoElement) {
      return getSourceTextContent(child);
    }
  }
  return null;
}

/**
 * Whether a fragment of a box (block or inline) continues from a fragment on
 * an earlier page or column, or into one on a later page or column.
 */
function isBoxBrokenAt(element: Element, edge: "start" | "end"): boolean {
  const flags = (element.getAttribute("data-viv-box-break") ?? "").split(/\s+/);
  return flags.includes(`block-${edge}`) || flags.includes(`inline-${edge}`);
}

/**
 * Class representing a reference by target-counter(s).
 * @param targetId ID of the referenced element (transformed by
 *     DocumentURLTransformer to handle a reference across multiple source
 *     documents)
 * @param resolved If the reference is already resolved or not
 */
export class TargetCounterReference {
  pageCounters: CssCascade.CounterValues | null = null;
  spineIndex: number = -1;
  pageIndex: number = -1;

  constructor(
    public readonly targetId: string,
    public resolved: boolean,
  ) {}

  equals(other: TargetCounterReference): boolean {
    if (this === other) {
      return true;
    }
    if (!other) {
      return false;
    }
    return (
      this.targetId === other.targetId &&
      this.resolved === other.resolved &&
      this.spineIndex === other.spineIndex &&
      this.pageIndex === other.pageIndex
    );
  }

  /**
   * Returns if the reference is resolved or not.
   */
  isResolved(): boolean {
    return this.resolved;
  }

  /**
   * Marks that this reference is resolved.
   */
  resolve() {
    this.resolved = true;
  }

  /**
   * Marks that this reference is unresolved.
   */
  unresolve() {
    this.resolved = false;
  }
}

class CounterListener implements CssCascade.CounterListener {
  constructor(
    public readonly counterStore: CounterStore,
    public readonly baseURL: string,
  ) {}

  /** @override */
  countersOfId(
    id: string,
    counters: CssCascade.CounterValues,
    resets?: CssCascade.CounterResetRecords,
  ) {
    id = this.counterStore.documentURLTransformer.transformFragment(
      id,
      this.baseURL,
    );
    this.counterStore.countersById[id] = counters;
    if (resets) {
      this.counterStore.counterResetsById[id] = resets;
    } else {
      delete this.counterStore.counterResetsById[id];
    }
  }

  getExprContentListener(): Vtree.ExprContentListener {
    return this.counterStore.getExprContentListener();
  }
}

/**
 * Map for named string name, element offset, and the string value.
 * The value is normally a plain string, but when the `string-set` value
 * contains page-based counters it is kept as a `Css.Val` content list so the
 * counters can be resolved per page (Issue #1997).
 */
type NamedRunningValues = {
  [name: string]: { [elementOffset: number]: string | Css.Val };
};

/**
 * A `named-string-*` native expression that also exposes the stored content
 * list so page-based counters can be rendered as patchable nodes (Issue #1997).
 */
type NamedStringNative = Exprs.Native & {
  getContentList?: () => Css.Val | null;
};

/**
 * The range of element offsets of a page, for the assignments of running
 * values on it. A blank page has the offset before the next page's start.
 * A page that has no element from its start offset on, e.g. only page floats
 * and footnotes deferred from earlier pages, has an empty range (`lastOffset`
 * < `startOffset`): the element at its start offset is laid out on a later
 * page. (Issue #2375)
 */
function getPageOffsetRange(page: Vtree.Page): {
  startOffset: number;
  lastOffset: number;
} {
  if (page.isBlankPage) {
    return { startOffset: page.offset - 1, lastOffset: page.offset - 1 };
  }
  const startOffset = page.offset;
  const lastElementOffset = Math.max(
    -1,
    ...Array.from(
      page.container.querySelectorAll(`[${Base.ELEMENT_OFFSET_ATTR}]`),
    ).map((e) => parseInt(e.getAttribute(Base.ELEMENT_OFFSET_ATTR), 10)),
  );
  return {
    startOffset,
    lastOffset:
      lastElementOffset >= startOffset ? lastElementOffset : startOffset - 1,
  };
}

class CounterResolver implements CssCascade.CounterResolver {
  styler: CssStyler.Styler | null = null;
  namedStringValues: NamedRunningValues = Object.create(null);
  runningElements: NamedRunningValues = Object.create(null);

  constructor(
    public readonly counterStore: CounterStore,
    public readonly baseURL: string,
    public readonly rootScope: Exprs.LexicalScope,
    public readonly pageScope: Exprs.LexicalScope,
  ) {}

  setStyler(styler: CssStyler.Styler): void {
    this.styler = styler;
  }

  private getFragment(url: string): string | null {
    const r = url.match(/^[^#]*#(.*)$/);
    return r ? r[1] : null;
  }

  private getTransformedId(url: string): string {
    let transformedId = this.counterStore.documentURLTransformer.transformURL(
      Base.resolveURL(url, this.baseURL),
      this.baseURL,
    );
    if (transformedId.startsWith("#")) {
      transformedId = transformedId.substring(1);
    }
    return transformedId;
  }

  /** @override */
  getPageCounterVal(
    name: string,
    format: (p1: number | null) => string,
  ): Exprs.Val {
    const getCounterNumber = () => {
      const values = this.counterStore.currentPageCounters[name];
      return values && values.length ? values.at(-1) : null;
    };

    const expr = new Exprs.Native(
      this.pageScope,
      () => format(getCounterNumber()),
      `page-counter-${name}`,
    );

    const arrayFormat = (arr: number[]) => {
      return format(arr.at(-1));
    };

    this.counterStore.registerPageCounterExpr(name, arrayFormat, expr);
    return expr;
  }

  /** @override */
  getPageCountersVal(
    name: string,
    format: (p1: number[]) => string,
  ): Exprs.Val {
    const getCounterNumbers = () => {
      return this.counterStore.currentPageCounters[name] || [];
    };

    const expr = new Exprs.Native(
      this.pageScope,
      () => format(getCounterNumbers()),
      `page-counters-${name}`,
    );
    this.counterStore.registerPageCounterExpr(name, format, expr);
    return expr;
  }

  /**
   * Returns (non page-based) counter values for an element with the specified
   * ID. Returns null if the style of the elements has not been calculated yet
   * (i.e. the element does not exit or it is in a source document which is not
   * loaded yet).
   * @param id Original ID value
   * @param transformedId ID transformed by DocumentURLTransformer to handle a
   *     reference across multiple source documents
   * @param lookForElement If true, look ahead for an element with the ID in the
   *     current source document when such an element has not appeared yet. Do
   *     not set to true during Styler.styleUntil is being called, since in that
   *     case Styler.styleUntil can be called again and may lead to internal
   *     inconsistency.
   */
  private getTargetCounters(
    id: string | null,
    transformedId: string,
    lookForElement: boolean,
  ): CssCascade.CounterValues | null {
    let targetCounters = this.counterStore.countersById[transformedId];
    if (!targetCounters && lookForElement && id) {
      this.styler.styleUntilIdIsReached(id);
      targetCounters = this.counterStore.countersById[transformedId];
    }
    return targetCounters || null;
  }

  private getTargetPageCounters(
    transformedId: string,
  ): CssCascade.CounterValues | null {
    return this.counterStore.getTargetPageCounters(transformedId);
  }

  private getTargetPageDocCounters(
    transformedId: string,
  ): CssCascade.CounterValues | null {
    return this.counterStore.getTargetPageDocCounters(transformedId);
  }

  private adjustCountersForCrossScope(
    name: string,
    elementCounters: number[],
    pageCounters: CssCascade.CounterValues | null,
    docStartCounters: CssCascade.CounterValues | null,
    transformedId: string,
  ): number[] {
    return this.counterStore.adjustCountersForCrossScope(
      name,
      elementCounters,
      pageCounters,
      docStartCounters,
      this.counterStore.getTargetPageControlledCounterNames(transformedId),
      ...this.counterStore.getTargetCounterResetKeys(transformedId, name),
    );
  }

  private getTargetPageText(
    transformedId: string,
    pseudoElement: string,
  ): string | null {
    return this.counterStore.getTargetPageText(transformedId, pseudoElement);
  }

  /** @override */
  getTargetCounterVal(
    url: string,
    name: string,
    format: (p1: number | null) => string,
  ): Exprs.Val {
    const id = this.getFragment(url);
    const transformedId = this.getTransformedId(url);

    // Always use a Native expression so the value is resolved at layout time.
    // This ensures page-controlled counters get the cross-scope adjustment
    // (pageControlledCounterNames may not be set during initial styling).
    const expr = new Exprs.Native(
      this.pageScope,
      () => {
        // Since this block is evaluated during layout, lookForElement
        // argument can be set to true.
        const counters = this.getTargetCounters(id, transformedId, true);

        if (counters) {
          const pageCountersOfTarget =
            this.getTargetPageCounters(transformedId);
          if (
            counters[name] &&
            !pageCountersOfTarget &&
            this.counterStore.isPageContextCounter(name)
          ) {
            // Issue #2419: the document value of a counter shared with the
            // page context, e.g. the page counter changed by elements, needs
            // the page of the target that has not been laid out yet.
            this.counterStore.saveReferenceOfCurrentPage(transformedId, false);
            return "??";
          }
          if (counters[name]) {
            const countersOfName = counters[name];
            // Apply cross-scope adjustment for page-controlled counters
            const pageCounters = pageCountersOfTarget;
            const docStartCounters =
              this.getTargetPageDocCounters(transformedId);
            const adjusted = this.adjustCountersForCrossScope(
              name,
              countersOfName,
              pageCounters,
              docStartCounters,
              transformedId,
            );
            if (pageCounters) {
              this.counterStore.resolveReference(transformedId);
            }
            return format(adjusted.at(-1) || null);
          } else {
            const pageCounters = this.getTargetPageCounters(transformedId);
            if (pageCounters) {
              // The target element has already been laid out.
              this.counterStore.resolveReference(transformedId);

              if (
                pageCounters[name] &&
                (this.counterStore.isPageContextCounter(name) ||
                  this.counterStore.getTargetPageControlledCounterNames(
                    transformedId,
                  )[name])
              ) {
                const pageCountersOfName = pageCounters[name];
                return format(pageCountersOfName.at(-1) || null);
              } else {
                // No corresponding counter with the name. The page counters
                // of a document counter are those of the elements at the
                // page start, which may not be in the scope of the target
                // (Issue #2419).
                return format(0);
              }
            } else {
              // The target element has not been laid out yet.
              this.counterStore.saveReferenceOfCurrentPage(
                transformedId,
                false,
              );
              return "??"; // TODO more reasonable placeholder?
            }
          }
        } else {
          // The style of target element has not been calculated yet.
          // (The element is in another source document that is not parsed
          // yet)
          this.counterStore.saveReferenceOfCurrentPage(transformedId, false);
          return "??"; // TODO more reasonable placeholder?
        }
      },
      `target-counter-${name}-of-${url}`,
    );

    this.counterStore.registerTargetCounterExpr(
      name,
      format,
      expr,
      transformedId,
    );
    return expr;
  }

  /** @override */
  getTargetCountersVal(
    url: string,
    name: string,
    format: (p1: number[]) => string,
  ): Exprs.Val {
    const id = this.getFragment(url);
    const transformedId = this.getTransformedId(url);
    const expr = new Exprs.Native(
      this.pageScope,
      () => {
        const pageCounters = this.getTargetPageCounters(transformedId);

        if (!pageCounters) {
          // The target element has not been laid out yet.
          this.counterStore.saveReferenceOfCurrentPage(transformedId, false);
          return "??"; // TODO more reasonable placeholder?
        } else {
          this.counterStore.resolveReference(transformedId);
          const elementCounters = this.getTargetCounters(
            id,
            transformedId,
            true,
          );
          const elementCountersOfName = elementCounters?.[name] || [];
          // Apply cross-scope adjustment for page-controlled counters
          const docStartCounters = this.getTargetPageDocCounters(transformedId);
          const adjusted = this.adjustCountersForCrossScope(
            name,
            elementCountersOfName,
            pageCounters,
            docStartCounters,
            transformedId,
          );
          if (adjusted.length) {
            return format(adjusted);
          }
          if (
            elementCounters &&
            !this.counterStore.isPageContextCounter(name) &&
            !this.counterStore.getTargetPageControlledCounterNames(
              transformedId,
            )[name]
          ) {
            // A document counter not in the scope of the target: the page
            // counters are those of the elements at the page start
            // (Issue #2419).
            return format([0]);
          }
          // Fall back to page-only counters if no element counters
          const pageCountersOfName = pageCounters[name] || [];
          return format(pageCountersOfName);
        }
      },
      `target-counters-${name}-of-${url}`,
    );
    this.counterStore.targetValueExprs.push(expr);
    return expr;
  }

  /** @override */
  getTargetTextVal(url: string, pseudoElement: string): Exprs.Val {
    const transformedId = this.getTransformedId(url);

    const expr = new Exprs.Native(
      this.pageScope,
      () => {
        // Handle first-letter separately
        if (pseudoElement === "first-letter") {
          // Respect pseudo-elements
          const beforeText = this.getTargetPageText(transformedId, "before");
          const contentText = this.getTargetPageText(transformedId, "content");
          const afterText = this.getTargetPageText(transformedId, "after");

          // Check if target element has been laid out
          if (
            beforeText === null &&
            contentText === null &&
            afterText === null
          ) {
            this.counterStore.saveReferenceOfCurrentPage(transformedId, false);
            return "??";
          }

          const text =
            (beforeText ?? "") + (contentText ?? "") + (afterText ?? "");
          this.counterStore.resolveReference(transformedId);

          return FirstLetter.firstLetterText(
            text,
            this.counterStore.getTargetFirstLetterOptions(transformedId),
          );
        }

        // For other pseudo-elements, get specific text
        let pageText = this.getTargetPageText(transformedId, pseudoElement);
        if (pageText !== null) {
          // The target element has already been laid out.
          this.counterStore.resolveReference(transformedId);
          return pageText;
        } else {
          // The target element has not been laid out yet.
          this.counterStore.saveReferenceOfCurrentPage(transformedId, false);
          return "??"; // TODO more reasonable placeholder?
        }
      },
      `target-text-${pseudoElement}-of-${url}`,
    );

    this.counterStore.registerTargetTextExpr(
      pseudoElement,
      expr,
      transformedId,
    );
    return expr;
  }

  /**
   * Get value of the CSS string() function
   * https://drafts.csswg.org/css-gcpm-3/#using-named-strings
   */
  getNamedStringVal(name: string, retrievePosition: string): Exprs.Val {
    const native = new Exprs.Native(
      this.pageScope,
      () =>
        this.getRunningValue(this.namedStringValues, name, retrievePosition),
      `named-string-${retrievePosition}-${name}`,
    );
    // Expose the stored content list (when the value contains page-based
    // counters) so ContentPropertyHandler can render the counters as patchable
    // nodes instead of a frozen string (Issue #1997).
    (native as NamedStringNative).getContentList = () =>
      this.getRunningContentList(name, retrievePosition);
    this.counterStore.runningValueExprs.push(native);
    return native;
  }

  /**
   * Get value of the CSS element() function
   * https://drafts.csswg.org/css-gcpm-3/#running-elements
   */
  getRunningElementVal(name: string, retrievePosition: string): Exprs.Val {
    const native = new Exprs.Native(
      this.pageScope,
      () => this.getRunningValue(this.runningElements, name, retrievePosition),
      `running-element-${retrievePosition}-${name}`,
    );
    this.counterStore.runningValueExprs.push(native);
    return native;
  }

  private getRunningValue(
    namedRunningValues: NamedRunningValues,
    name: string,
    retrievePosition: string,
  ): string {
    const raw = this.getRunningRawValue(
      namedRunningValues,
      name,
      retrievePosition,
    );
    if (typeof raw.value === "string") {
      return raw.value;
    }
    return this.contentListToString(
      this.resolveDeferredContentList(raw.value, raw.offset),
    );
  }

  /**
   * Get the stored content list for a named string used in the current page,
   * or null when the stored value is a plain string. Used to render page-based
   * counters inside named strings as patchable nodes (Issue #1997).
   */
  getRunningContentList(
    name: string,
    retrievePosition: string,
  ): Css.Val | null {
    const raw = this.getRunningRawValue(
      this.namedStringValues,
      name,
      retrievePosition,
    );
    if (typeof raw.value === "string") {
      return null;
    }
    return this.resolveDeferredContentList(raw.value, raw.offset);
  }

  /**
   * Resolve a stored named-string content list for rendering (Issue #1997).
   *
   * `counter(page)` (and any page-controlled counter other than `pages`) is
   * resolved against the page that actually contains the assignment element
   * (snapshot semantics, looked up by its element offset), but kept as a
   * patchable expression node so cross-spine repagination
   * (`adjustPageCountersOfLaterSpines` + `updatePageCounterNodesInPages`) can
   * update the rendered page number. `counter(pages)` is likewise kept as a
   * patchable expression filled with the final page count later.
   */
  private resolveDeferredContentList(val: Css.Val, offset: number): Css.Val {
    return this.freezePageCounters(val, offset);
  }

  private freezePageCounters(val: Css.Val, offset: number): Css.Val {
    if (val instanceof Css.Expr) {
      const ex = val.expr;
      if (ex instanceof Exprs.Native) {
        const m = /^page-counters?-(.+)$/.exec(ex.str);
        if (m) {
          if (m[1] === "pages") {
            // Total page count: keep as a patchable expression.
            return val;
          }
          // counter(page) (and other page-controlled counters): bind to the
          // assignment-page snapshot but keep it patchable so the rendered
          // page number is updated when later pagination shifts page numbers.
          const store = this.counterStore;
          const counterName = m[1];
          const format =
            store.getPageCounterFormat(ex) ||
            ((arr: number[]) => (arr.length ? String(arr.at(-1)) : ""));
          // The assignment element is in the same spine item as the current
          // page, whose margin boxes use this named string.
          const patchExpr = store.getOrCreateNamedStringPageCounterExpr(
            this.pageScope,
            store.currentPage.spineIndex,
            offset,
            counterName,
            format,
          );
          return new Css.Expr(patchExpr);
        }
      }
      return val;
    }
    if (val instanceof Css.SpaceList) {
      return new Css.SpaceList(
        val.values.map((v) => this.freezePageCounters(v, offset)),
      );
    }
    if (val instanceof Css.CommaList) {
      return new Css.CommaList(
        val.values.map((v) => this.freezePageCounters(v, offset)),
      );
    }
    return val;
  }

  /**
   * Best-effort conversion of a stored named-string content list to a string.
   * Page-based counters are evaluated against the current page counters; the
   * total page count (`counter(pages)`) is only finalized later by the DOM
   * patching in finishLastPage, so this is used only as a fallback when the
   * value is not rendered through ContentPropertyHandler.
   */
  private contentListToString(val: Css.Val): string {
    if (val instanceof Css.Str) {
      return val.stringValue();
    }
    if (val instanceof Css.Expr) {
      const ex = val.expr;
      if (ex instanceof Exprs.Native) {
        const result = ex.fn.call(null);
        return result == null ? "" : String(result);
      }
      return "";
    }
    if (val instanceof Css.SpaceList) {
      return val.values.map((v) => this.contentListToString(v)).join("");
    }
    if (val instanceof Css.CommaList) {
      return val.values.map((v) => this.contentListToString(v)).join("");
    }
    return "";
  }

  private getRunningRawValue(
    namedRunningValues: NamedRunningValues,
    name: string,
    retrievePosition: string,
  ): { value: string | Css.Val; offset: number } {
    const runningValues = namedRunningValues[name];
    if (!runningValues) {
      return { value: "", offset: -1 };
    }
    const offsets = Object.keys(runningValues)
      .map((a) => parseInt(a, 10))
      .sort(Base.numberCompare);

    const currentPage = this.counterStore.currentPage;
    if (!currentPage) {
      return { value: "", offset: -1 };
    }
    const { startOffset: pageStartOffset, lastOffset: pageLastOffset } =
      getPageOffsetRange(currentPage);

    let firstOffset = -1;
    let startOffset = -1;
    let lastOffset = -1;
    let firstExceptOffset = -1;

    for (let i = 0; i < offsets.length; i++) {
      const offset = offsets[i];
      const offsetPrev = i > 0 ? offsets[i - 1] : -1;
      const offsetNext = i < offsets.length - 1 ? offsets[i + 1] : -1;
      if (offset > pageLastOffset) {
        break;
      }
      if (offset >= pageStartOffset) {
        if (firstOffset < 0) {
          firstOffset = offset;
          firstExceptOffset = -1;
        }
        if (startOffset < 0) {
          if (offset === pageStartOffset) {
            startOffset = offset;
          } else {
            if (offsetPrev < firstOffset) {
              startOffset = offsetPrev;
            }
            // Check if the element at the offset is at beginning of the page
            const elementAtOffset = currentPage.container.querySelector(
              `[${Base.ELEMENT_OFFSET_ATTR}="${offset}"]`,
            );
            if (!elementAtOffset) {
              // title or meta elements are not output, but should be treated as start
              if (startOffset < 0) {
                startOffset = offset;
              }
            } else {
              let elementAtPageStartOffset =
                currentPage.container.querySelector(
                  `[${Base.ELEMENT_OFFSET_ATTR}="${pageStartOffset}"]`,
                );
              if (!elementAtPageStartOffset) {
                // The element at pageStartOffset is not found when page break occured
                // within an element, so use the ancestor element with offset 0 instead.
                elementAtPageStartOffset = currentPage.container.querySelector(
                  `[${Base.ELEMENT_OFFSET_ATTR}="0"]`,
                );
              }
              if (elementAtPageStartOffset) {
                // Find if the element at the offset is (the first child of)* the element at page start
                for (
                  let element: Element | null = elementAtPageStartOffset;
                  element;
                  // not the colgroup generated at the start of a table
                  element = element.querySelector(":scope > :not(colgroup)")
                ) {
                  if (element === elementAtOffset) {
                    startOffset = offset;
                    break;
                  }
                }
              }
            }
          }
        }
        lastOffset = offset;
      } else if (offsetNext > pageLastOffset || offsetNext < 0) {
        firstOffset = startOffset = lastOffset = firstExceptOffset = offset;
      }
    }

    const runningValue =
      runningValues[
        {
          first: firstOffset,
          start: startOffset,
          last: lastOffset,
          "first-except": firstExceptOffset,
        }[retrievePosition]
      ] || "";

    return {
      value: runningValue,
      offset: {
        first: firstOffset,
        start: startOffset,
        last: lastOffset,
        "first-except": firstExceptOffset,
      }[retrievePosition],
    };
  }

  /**
   * Set named string for the CSS string-set property
   * https://drafts.csswg.org/css-gcpm-3/#setting-named-strings-the-string-set-pro
   */
  setNamedString(
    name: string,
    stringValue: string | Css.Val,
    elementOffset: number,
  ): void {
    const values =
      this.namedStringValues[name] ||
      (this.namedStringValues[name] = Object.create(null));
    values[elementOffset] = stringValue;
    if (typeof stringValue !== "string") {
      // A deferred content list (contains page-based counters); enable
      // per-page counter snapshotting so the value can be resolved against the
      // page that actually contains the assignment element (Issue #1997).
      this.counterStore.hasDeferredNamedStrings = true;
    }
  }

  /**
   * Set running element
   * https://drafts.csswg.org/css-gcpm-3/#running-elements
   */
  setRunningElement(name: string, elementOffset: number): void {
    const values =
      this.runningElements[name] ||
      (this.runningElements[name] = Object.create(null));
    values[elementOffset] = String(elementOffset);
  }

  /** @override */
  setBookmark(
    element: Element,
    elementOffset: number,
    level: number,
    label: string,
    closed: boolean,
  ): void {
    if (Base.isTocBoxURL(this.baseURL)) {
      return;
    }
    let id = element.getAttribute("id");
    if (!id) {
      // The bookmark needs a link target. Generate an id before the view of
      // the element is created, so that the view gets the id used for
      // navigation and for PDF destinations. The id is not set on the source
      // element, so that it does not affect selector matching.
      id = Base.getGeneratedId(element);
      if (!id) {
        // Avoid an id or name already used in the document.
        const doc = element.ownerDocument;
        const baseId = `${Base.bookmarkIdPrefix}${elementOffset}`;
        id = baseId;
        for (
          let i = 1;
          doc.querySelector(`[id="${id}"], [name="${id}"]`);
          i++
        ) {
          id = `${baseId}-${i}`;
        }
        Base.setGeneratedId(element, id);
      }
    }
    this.counterStore.setBookmark(this.baseURL, {
      offset: elementOffset,
      level,
      label,
      closed,
      id,
    });
  }
}

/**
 * A bookmark generated by the CSS bookmark-level, bookmark-label and
 * bookmark-state properties.
 * https://drafts.csswg.org/css-content-3/#bookmark-generation
 */
export type Bookmark = {
  /** Offset of the element in its document */
  offset: number;
  /** bookmark-level value (1 or greater) */
  level: number;
  /** bookmark-label value as plain text */
  label: string;
  /** true if bookmark-state is closed */
  closed: boolean;
  /** id of the element */
  id: string;
};

/**
 * The last reset or set of the outermost instance of each counter shared with
 * the page context at a page start, and whether an element starting the page
 * did it (Issue #2419).
 */
export type PageStartCounterResets = {
  [key: string]: { key: string; atPageStart: boolean };
};

type PageContextCounterChanges = {
  /** The value before the elements starting the page */
  valueBefore: number;
  /** True if a reset or set before the page start gives the value */
  resetBefore: boolean;
  deltaBefore: number;
  /** The value after the elements starting the page */
  valueAtStart: number;
  /** True if a reset or set at the page start gives the value */
  resetAtStart: boolean;
  deltaAtStart: number;
};

export type PageDocCounterState = {
  counters: CssCascade.CounterValues | null;
  resets: PageStartCounterResets | null;
};

export class CounterStore {
  /**
   * Bookmarks of each document (keyed by document URL), in document order.
   */
  bookmarksByDocURL: { [docURL: string]: Bookmark[] } = Object.create(null);

  /**
   * Incremented whenever a bookmark is added or changed.
   */
  bookmarksVersion: number = 0;

  countersById: { [key: string]: CssCascade.CounterValues } =
    Object.create(null);
  // The page-controlled counter names of the page of each target, which
  // differ between pages with different counter rules (Issue #2341).
  pageControlledCounterNamesById: {
    [key: string]: { [key: string]: boolean };
  } = Object.create(null);
  pageCountersById: { [key: string]: CssCascade.CounterValues } =
    Object.create(null);
  // Issue #2419: the last resets of the counters shared with the page context
  // at each element with an ID, and at the start of the page where it was
  // laid out.
  counterResetsById: { [key: string]: CssCascade.CounterResetRecords } =
    Object.create(null);
  pageDocCounterResetsById: { [key: string]: PageStartCounterResets | null } =
    Object.create(null);
  pageDocCountersById: { [key: string]: CssCascade.CounterValues } =
    Object.create(null);
  // The first fragments of the targets, by spine index and element offset,
  // to complete the text of a target split across pages from its following
  // fragments (Issue #2311). An element can be a target under several ids
  // (id and name).
  private targetFirstFragments = new Map<
    string,
    { ids: Set<string>; pageIndex: number; firstFragment: Element }
  >();
  private targetFirstFragmentKeys = new Map<string, string>();
  /**
   * Look up the container of a laid-out page of a spine item; set by the
   * view that lays out the pages.
   */
  pageContainerLookup:
    ((spineIndex: number, pageIndex: number) => Element | null) | null = null;

  // Targets whose text in pageTextById is complete: recorded from a fragment
  // that holds the whole element, or completed from all its fragments.
  private completeTargetTextIds = new Set<string>();
  // Targets whose text changed when it was completed.
  private changedTargetTextIds = new Set<string>();
  pageTextById: { [key: string]: { [pseudoElement: string]: string } } =
    Object.create(null);
  private targetFirstLetterOptionsById: {
    [key: string]: FirstLetter.FirstLetterOptions;
  } = Object.create(null);
  currentPageDocCounters: CssCascade.CounterValues | null = null;
  previousPageDocCounters: CssCascade.CounterValues | null = null;
  currentPageDocCounterResets: PageStartCounterResets | null = null;
  previousPageDocCounterResets: PageStartCounterResets | null = null;
  /**
   * The outermost counters of the previous document, for the next document
   * to be styled (Issue #2419).
   */
  private inheritedDocumentCounters: CssCascade.DocumentCounterState | null =
    null;
  currentPageDocCounterChanges: { [key: string]: boolean } =
    Object.create(null);
  currentPageDocCounterChangeTypes: {
    [key: string]: "reset" | "set" | "increment";
  } = Object.create(null);
  currentPageCounters: CssCascade.CounterValues = Object.create(null);
  previousPageCounters: CssCascade.CounterValues = Object.create(null);
  // Finished-page values include @page counter resets, sets, and increments.
  // Keep them independently of IDs so every page can be patched after a shift.
  private pageCountersByPage = new WeakMap<
    Vtree.Page,
    CssCascade.CounterValues
  >();
  // Issue #2419: the document counters at the start of each finished page.
  /**
   * The pages where the page counter takes a value of its own instead of
   * continuing from the previous page: reset or set by the page context or by
   * an element (Issue #2419).
   */
  private pagesResettingPageCounter = new WeakSet<Vtree.Page>();
  private pageDocCounterStateByPage = new WeakMap<
    Vtree.Page,
    PageDocCounterState
  >();
  // Issue #1999: remember the page-counter base from before a page-local
  // override so later pages can resume the inherited sequence.
  pageCountersBeforeOverride: CssCascade.CounterValues = Object.create(null);
  // Issue #1997: per-page snapshot of the page counters, keyed by the page's
  // start element offset, recorded when each page is finished. Used to resolve
  // page-based counters in named strings (string-set) against the page that
  // actually contains the assignment element, regardless of which page first
  // uses the named string. Element offsets are numbered per source document,
  // so the snapshots are kept per spine index (Issue #2232).
  hasDeferredNamedStrings = false;
  // The expressions of string() and element(), whose values depend on the
  // content laid out on the page (Issue #2315).
  runningValueExprs: Exprs.Val[] = [];
  // The expressions of target-counter(), target-counters() and target-text(),
  // whose values depend on where the targets are laid out (Issue #2345).
  targetValueExprs: Exprs.Val[] = [];
  namedStringPageSnapshots: {
    [spineIndex: number]: {
      [startOffset: number]: {
        lastOffset: number;
        counters: CssCascade.CounterValues;
      };
    };
  } = Object.create(null);
  // Issue #1997: patchable counter(page) expressions used inside named strings,
  // keyed by the expression key. Each reads its value from the assignment-page
  // snapshot (via getPageCountersForOffset) so the rendered running-header page
  // number can be updated when cross-spine repagination shifts page numbers.
  namedStringPageCounterExprMap: {
    [exprKey: string]: {
      expr: Exprs.Val;
      spineIndex: number;
      offset: number;
      counterName: string;
      format: (p1: number[]) => string;
    };
  } = Object.create(null);
  currentPageCountersStack: CssCascade.CounterValues[] = [];
  private pageDocCounterStateStack: PageDocCounterState[] = [];
  pageIndicesById: {
    [key: string]: { spineIndex: number; pageIndex: number };
  } = Object.create(null);
  currentPage: Vtree.Page | null = null;
  newReferencesOfCurrentPage: TargetCounterReference[] = [];
  referencesToSolve: TargetCounterReference[] = [];
  referencesToSolveStack: TargetCounterReference[][] = [];
  unresolvedReferences: { [key: string]: TargetCounterReference[] } =
    Object.create(null);
  resolvedReferences: { [key: string]: TargetCounterReference[] } =
    Object.create(null);
  private referenceTargetIdsBySourcePage = new Map<
    number,
    Map<number, Set<string>>
  >();
  // The index in the publication of the first page of the spine item when
  // each reference target was laid out (see setCurrentSpinePageOffset), and
  // how the targets have moved, for the layout constraint (Issues #2306,
  // #2308).
  private targetSpinePageOffsets = new Map<string, number>();
  private targetsMovedLater = new Set<string>();
  private targetsHeldAtPage = new Set<string>();
  private targetsMovedDespiteHold = new Set<string>();
  // A target moved to the page finished last (see takeTargetMoved).
  private targetMovedToPage = false;
  private currentSpinePageOffset: number | null = null;
  // The number of pages written into counter(pages) by finishLastPage(), or
  // null before the last page has been finished.
  private finishedPageCount: number | null = null;
  // True when a page has been written with another number of pages since
  // finishLastPage() and the other pages are left to updateFinishedPages().
  private finishedPagesStale = false;
  private currentPageDocCountersBeforeStart: CssCascade.CounterValues | null =
    null;
  private pageContextCounterNames = new Set<string>(
    CssCascade.publicationCounterNames,
  );
  pageControlledCounterNames: { [key: string]: boolean } = Object.assign(
    Object.create(null),
    { page: true },
  );
  private pagesCounterExprs: {
    expr: Exprs.Val;
    format: (p1: number[]) => string;
  }[] = [];
  private pageCounterExprs: {
    expr: Exprs.Val;
    format: (p1: number[]) => string;
  }[] = [];

  private targetCounterExprs: {
    name: string;
    expr: Exprs.Val;
    format: (p1: number) => string;
    transformedId: string;
  }[] = [];

  private targetTextExprs: {
    pseudoElement: string;
    expr: Exprs.Val;
    transformedId: string;
  }[] = [];

  constructor(
    public readonly documentURLTransformer: Base.DocumentURLTransformer,
  ) {
    this.currentPageCounters["page"] = [0];
  }

  /**
   * Add or update the bookmark of the element at `bookmark.offset` in the
   * document `docURL`.
   */
  setBookmark(docURL: string, bookmark: Bookmark): void {
    const bookmarks =
      this.bookmarksByDocURL[docURL] || (this.bookmarksByDocURL[docURL] = []);
    let i = bookmarks.length;
    while (i > 0 && bookmarks[i - 1].offset > bookmark.offset) {
      i--;
    }
    const prev = i > 0 ? bookmarks[i - 1] : null;
    if (prev && prev.offset === bookmark.offset) {
      if (
        prev.level === bookmark.level &&
        prev.label === bookmark.label &&
        prev.closed === bookmark.closed &&
        prev.id === bookmark.id
      ) {
        return;
      }
      bookmarks[i - 1] = bookmark;
    } else {
      bookmarks.splice(i, 0, bookmark);
    }
    this.bookmarksVersion++;
  }

  hasBookmarks(): boolean {
    return Object.keys(this.bookmarksByDocURL).some(
      (url) => this.bookmarksByDocURL[url].length > 0,
    );
  }

  createCounterListener(baseURL: string): CssCascade.CounterListener {
    return new CounterListener(this, baseURL);
  }

  createCounterResolver(
    baseURL: string,
    rootScope: Exprs.LexicalScope,
    pageScope: Exprs.LexicalScope,
  ): CssCascade.CounterResolver {
    return new CounterResolver(this, baseURL, rootScope, pageScope);
  }

  setCurrentPage(page: Vtree.Page) {
    this.currentPage = page;
  }

  setInheritedDocumentCounters(
    state: CssCascade.DocumentCounterState | null,
  ): void {
    this.inheritedDocumentCounters = state;
  }

  takeInheritedDocumentCounters(): CssCascade.DocumentCounterState | null {
    const state = this.inheritedDocumentCounters;
    this.inheritedDocumentCounters = null;
    return state;
  }

  /**
   * The document counters at the start of the last page laid out, saved so
   * that re-rendering a page can restore them (Issue #2419).
   */
  getPageDocCounterState(): PageDocCounterState {
    return {
      counters: this.currentPageDocCounters
        ? cloneCounterValues(this.currentPageDocCounters)
        : null,
      resets: this.currentPageDocCounterResets
        ? { ...this.currentPageDocCounterResets }
        : null,
    };
  }

  restorePageDocCounterState(state: PageDocCounterState): void {
    this.currentPageDocCounters = state.counters
      ? cloneCounterValues(state.counters)
      : null;
    this.currentPageDocCounterResets = state.resets
      ? { ...state.resets }
      : null;
  }

  /**
   * @param countersBeforeStart The document counters before the elements
   *     starting the page, whose changes apply after those of the page context
   *     (Issue #2419)
   */
  setCurrentPageDocCounters(
    counters: CssCascade.CounterValues | null,
    changes: string[] | null,
    changeTypes?: { [key: string]: "reset" | "set" | "increment" },
    resets: PageStartCounterResets | null = null,
    countersBeforeStart: CssCascade.CounterValues | null = null,
  ) {
    this.currentPageDocCountersBeforeStart = countersBeforeStart
      ? cloneCounterValues(countersBeforeStart)
      : null;
    this.previousPageDocCounters = this.currentPageDocCounters
      ? cloneCounterValues(this.currentPageDocCounters)
      : null;
    this.currentPageDocCounters = counters
      ? cloneCounterValues(counters)
      : null;
    this.previousPageDocCounterResets = this.currentPageDocCounterResets;
    // A page without a document counter snapshot keeps the last resets, so
    // that the next page does not take an earlier reset for a new one.
    this.currentPageDocCounterResets = resets
      ? { ...resets }
      : this.currentPageDocCounterResets;
    this.currentPageDocCounterChanges = Object.create(null);
    this.currentPageDocCounterChangeTypes = changeTypes
      ? { ...changeTypes }
      : Object.create(null);
    if (changes) {
      changes.forEach((name) => {
        this.currentPageDocCounterChanges[name] = true;
      });
    }
  }

  setPageControlledCounterNames(names: string[]) {
    const map: { [key: string]: boolean } = Object.assign(Object.create(null), {
      page: true,
    });
    names.forEach((name) => {
      map[name] = true;
    });
    this.pageControlledCounterNames = map;
  }

  isPageControlledCounter(name: string): boolean {
    return (
      !!this.pageControlledCounterNames[name] ||
      this.pageContextCounterNames.has(name)
    );
  }

  /**
   * Register the counters of the `@page` rules of a document (Issue #2419).
   */
  registerPageContextCounterNames(names: Iterable<string>): void {
    for (const name of names) {
      this.pageContextCounterNames.add(name);
    }
  }

  getPageContextCounterNames(): Iterable<string> {
    return this.pageContextCounterNames;
  }

  /**
   * True for a counter shared by the page context and the elements of the
   * documents: `page` and the counters of `@page` rules (Issue #2419).
   */
  isPageContextCounter(name: string): boolean {
    return this.pageContextCounterNames.has(name);
  }

  /**
   * Adjust element counter values for cross-scope page-controlled counters.
   * The page counter operates at the outermost scope, so only the first
   * (outermost) counter value is adjusted. Returns the adjusted array.
   */
  adjustCountersForCrossScope(
    name: string,
    elementCounters: number[],
    pageCounters: CssCascade.CounterValues | null,
    docStartCounters: CssCascade.CounterValues | null,
    pageControlledCounterNames: { [key: string]: boolean },
    elementResetKey?: string,
    pageStartResetKey?: string,
  ): number[] {
    if (
      !(pageControlledCounterNames[name] || this.isPageContextCounter(name)) ||
      !pageCounters
    ) {
      return elementCounters;
    }
    if (
      elementCounters.length &&
      elementResetKey !== undefined &&
      elementResetKey !== pageStartResetKey
    ) {
      // Issue #2419: reset by an element after the page start, so the
      // element value does not depend on the page counter.
      return elementCounters;
    }
    const pageVals = pageCounters[name] || [];
    const pageVal = pageVals.length ? pageVals.at(-1) : 0;
    const docStartVals = docStartCounters?.[name] || [];
    const docStartVal = docStartVals.length ? docStartVals[0] : 0;
    if (!elementCounters.length) {
      return [pageVal];
    }
    const adjustedFirst = pageVal + (elementCounters[0] - docStartVal);
    return [adjustedFirst, ...elementCounters.slice(1)];
  }

  /**
   * The page-controlled counter names of the page of a target: those of the
   * current page if the target is laid out on it, or else those of the page
   * where it was laid out.
   */
  getTargetPageControlledCounterNames(id: string): {
    [key: string]: boolean;
  } {
    if (this.currentPage?.getReferenceTargets(id).length) {
      return this.pageControlledCounterNames;
    }
    return (
      this.pageControlledCounterNamesById[id] ?? this.pageControlledCounterNames
    );
  }

  /**
   * Returns page-based counter values for an element with the specified ID.
   * Returns null if the element has not been laid out yet.
   * @param transformedId ID transformed by DocumentURLTransformer to handle a
   *     reference across multiple source documents
   */
  getTargetPageCounters(
    transformedId: string,
  ): CssCascade.CounterValues | null {
    if (this.currentPage?.getReferenceTargets(transformedId).length) {
      return this.currentPageCounters;
    } else {
      return this.pageCountersById[transformedId] || null;
    }
  }

  /**
   * The keys of the last resets of a counter shared with the page context at
   * a target element and at the start of its page (Issue #2419).
   */
  getTargetCounterResetKeys(
    transformedId: string,
    name: string,
  ): [string | undefined, string | undefined] {
    const pageStartResets = this.currentPage?.getReferenceTargets(transformedId)
      .length
      ? this.currentPageDocCounterResets
      : this.pageDocCounterResetsById[transformedId];
    return [
      this.counterResetsById[transformedId]?.[name]?.key,
      pageStartResets?.[name]?.key,
    ];
  }

  /**
   * Returns document counter snapshot at the start of the page where the
   * target element was laid out. Returns null if the element has not been
   * laid out yet.
   */
  getTargetPageDocCounters(
    transformedId: string,
  ): CssCascade.CounterValues | null {
    if (this.currentPage?.getReferenceTargets(transformedId).length) {
      return this.currentPageDocCounters;
    } else {
      return this.pageDocCountersById[transformedId] || null;
    }
  }

  /**
   * Returns page-based text content for an element with the specified ID.
   * Returns null if the element has not been laid out yet.
   * @param transformedId ID transformed by DocumentURLTransformer to handle a
   *     reference across multiple source documents
   * @param pseudoElement Pseudo-element to extract text from (content, before, after, first-letter, marker)
   */
  getTargetPageText(
    transformedId: string,
    pseudoElement: string,
  ): string | null {
    const elements = this.currentPage?.getReferenceTargets(transformedId) ?? [];
    const completeText = this.getCompleteTargetText(transformedId);
    if (
      elements.length &&
      completeText &&
      (pseudoElement === "content" ||
        (pseudoElement === "after" &&
          (getOwnPseudoElementText(elements[0], "after") === null ||
            isBoxBrokenAt(elements[0], "end"))))
    ) {
      // The element can be the first fragment of a target split across
      // pages: use the content and ::after text completed in an earlier
      // layout (Issue #2311). The ::after text of a fragment that holds the
      // end of the element is read from the fragment.
      return completeText[pseudoElement] ?? "";
    }
    if (elements.length) {
      // Element is on current page - extract text for specific pseudo-element
      if (elements && elements.length > 0) {
        const element = elements[0];

        if (
          pseudoElement === "before" ||
          pseudoElement === "after" ||
          pseudoElement === "marker"
        ) {
          return extractPseudoElementText(element, pseudoElement);
        }
        // For content and other pseudo-elements, fall back to content (excluding ::before and ::after)
        return extractPseudoElementText(element, "content");
      }
      return "";
    } else {
      // Check if the ID exists in pageTextById
      // Need to distinguish between "not yet laid out" (undefined) and "empty text" ("")
      if (transformedId in this.pageTextById) {
        const textMap = this.pageTextById[transformedId];
        return textMap[pseudoElement] !== undefined
          ? textMap[pseudoElement]
          : textMap["content"] || "";
      }
      return null;
    }
  }

  /**
   * Returns the properties that the first-letter text of the element with the
   * specified ID depends on, or an empty object if the element has not been
   * laid out yet.
   * @param transformedId ID transformed by DocumentURLTransformer to handle a
   *     reference across multiple source documents
   */
  getTargetFirstLetterOptions(
    transformedId: string,
  ): FirstLetter.FirstLetterOptions {
    const element = this.currentPage?.getReferenceTargets(transformedId)?.[0];
    return element
      ? this.currentPage.getFirstLetterOptions(element)
      : (this.targetFirstLetterOptionsById[transformedId] ?? {});
  }

  /**
   * The values of a counter for target-counter() of a target that is laid
   * out, as CounterResolver.getTargetCounterVal() gets them: the counter
   * values of the element, adjusted for a page-controlled counter, or the
   * page-based counter values of its page. Not only the page-based ones:
   * those of the page also include the document counters at the page, e.g. a
   * figure counter of the figures before the target. (Issue #2341)
   * Returns null if the target is not laid out yet.
   */
  private getTargetCounterValues(id: string, name: string): number[] | null {
    const pageCounters = this.getTargetPageCounters(id);
    if (!pageCounters) {
      return null;
    }
    const counters = this.countersById[id];
    const elementCounters = counters?.[name];
    if (elementCounters) {
      return this.adjustCountersForCrossScope(
        name,
        elementCounters,
        pageCounters,
        this.getTargetPageDocCounters(id),
        this.getTargetPageControlledCounterNames(id),
        ...this.getTargetCounterResetKeys(id, name),
      );
    }
    if (
      counters &&
      !this.isPageContextCounter(name) &&
      !this.getTargetPageControlledCounterNames(id)[name]
    ) {
      // A document counter not in the scope of the target: the page counters
      // are those of the elements at the page start (Issue #2419).
      return [0];
    }
    return pageCounters[name] ?? null;
  }

  /**
   * The value of target-text() of a target that is laid out, as
   * CounterResolver.getTargetTextVal() gets it, or null if the target is not
   * laid out yet.
   */
  private getTargetTextValueOfLaidOutTarget(
    id: string,
    pseudoElement: string,
  ): string | null {
    if (pseudoElement === "first-letter") {
      const texts = ["before", "content", "after"].map((p) =>
        this.getTargetPageText(id, p),
      );
      if (texts.every((text) => text === null)) {
        return null;
      }
      return FirstLetter.firstLetterText(
        texts.join(""),
        this.getTargetFirstLetterOptions(id),
      );
    }
    return this.getTargetPageText(id, pseudoElement);
  }

  /**
   * Write the values of target-counter() and target-text() of the targets
   * laid out so far into the running elements in the margin boxes of the
   * page being laid out, before the margin boxes are sized. A running element
   * in a margin box is a copy of the element laid out earlier, e.g. before
   * its target on the same page, and the values written into it later (see
   * writeFinalPageValues()) may not fit in the size of the margin box. The
   * references are recorded for the page, as for those laid out in it, so
   * that the page is laid out again when a target is laid out or moves.
   * (Issue #2342)
   */
  updateRunningElementValues(root: Element): void {
    for (const node of root.querySelectorAll(
      `[${TARGET_COUNTER_IN_RUNNING_ATTR}]`,
    )) {
      const key = node.getAttribute(TARGET_COUNTER_ATTR);
      const expr = this.targetCounterExprs.find((o) => o.expr.key === key);
      if (expr?.transformedId) {
        const arr = this.getTargetCounterValues(expr.transformedId, expr.name);
        if (arr) {
          updateGeneratedText(node, expr.format(arr.at(-1)));
        }
        this.saveReferenceOfCurrentPage(expr.transformedId, !!arr);
      }
    }
    for (const node of root.querySelectorAll(
      `[${TARGET_TEXT_IN_RUNNING_ATTR}]`,
    )) {
      const key = node.getAttribute(TARGET_TEXT_ATTR);
      const expr = this.targetTextExprs.find((o) => o.expr.key === key);
      if (expr?.transformedId) {
        const text = this.getTargetTextValueOfLaidOutTarget(
          expr.transformedId,
          expr.pseudoElement,
        );
        if (text !== null) {
          updateGeneratedText(node, text);
        }
        this.saveReferenceOfCurrentPage(expr.transformedId, text !== null);
      }
    }
  }

  private definePageCounter(counterName: string, value: number) {
    if (this.isPageContextCounter(counterName)) {
      // The page context is outside all the documents, so its reset replaces
      // the counter instead of nesting one (Issue #2419).
      this.currentPageCounters[counterName] = [value];
      return;
    }
    if (this.currentPageCounters[counterName]) {
      this.currentPageCounters[counterName].push(value);
    } else {
      this.currentPageCounters[counterName] = [value];
    }
  }

  /**
   * Forcefully set the `page` page-based counter to the specified value.
   */
  forceSetPageCounter(pageNumber: number) {
    const counters = this.currentPageCounters["page"];
    if (!counters || !counters.length) {
      this.currentPageCounters["page"] = [pageNumber];
    } else {
      counters[counters.length - 1] = pageNumber;
    }
  }

  /**
   * Update the page-based counters with 'counter-reset' and 'counter-increment'
   * properties within the page context. Call before starting layout of the
   * page.
   */
  updatePageCounters(
    cascadedPageStyle: CssCascade.ElementStyle,
    context: Exprs.Context,
  ) {
    // Save page counters to previousPageCounters before updating
    this.previousPageCounters = cloneCounterValues(this.currentPageCounters);
    // Track document counter changes so page-controlled counters can be
    // advanced from the page-start snapshot without double counting.
    const docChanges = this.currentPageDocCounterChanges || {};
    const docChangeTypes = this.currentPageDocCounterChangeTypes || {};
    const docCounterInfo: {
      [key: string]: { delta: number; reset: boolean; value: number };
    } = Object.create(null);
    const pageContextChanges: { [key: string]: PageContextCounterChanges } =
      Object.create(null);
    if (this.currentPageDocCounters) {
      const prevDocCounters = this.previousPageDocCounters || {};
      for (const counterName in this.currentPageDocCounters) {
        if (this.isPageContextCounter(counterName)) {
          pageContextChanges[counterName] = this.getPageContextCounterChanges(
            counterName,
            prevDocCounters,
          );
          continue;
        }
        if (!docChanges[counterName]) {
          continue;
        }
        const docCounters = this.currentPageDocCounters[counterName];
        const docVal = docCounters.length ? docCounters.at(-1) : 0;
        const prevDocCountersOfName = prevDocCounters[counterName] || [];
        const prevDocVal = prevDocCountersOfName.length
          ? prevDocCountersOfName.at(-1)
          : 0;
        const delta = docVal - prevDocVal;
        const changeType = docChangeTypes[counterName];
        const isResetOrSet = changeType === "reset" || changeType === "set";
        docCounterInfo[counterName] = {
          delta,
          reset: isResetOrSet,
          value: docVal,
        };
      }
    }
    const skipIncrement: { [key: string]: boolean } = Object.create(null);
    let resetMap: { [key: string]: number } | undefined;
    let resetIsNone = false;
    const reset = cascadedPageStyle["counter-reset"] as CssCascade.CascadeValue;
    if (reset) {
      const resetVal = reset.evaluate(context);
      if (resetVal) {
        resetIsNone = resetVal === Css.ident.none;
        if (!resetIsNone) {
          resetMap = CssProp.toCounters(resetVal, { assign: true });
        }
      }
    }
    if (resetMap && "pages" in resetMap) {
      delete resetMap["pages"];
    }
    let setMap: { [key: string]: number } | undefined;
    const set = cascadedPageStyle["counter-set"] as CssCascade.CascadeValue;
    if (set) {
      const setVal = set.evaluate(context);
      if (setVal) {
        setMap = CssProp.toCounters(setVal, { assign: true });
      }
    }
    if (setMap && "pages" in setMap) {
      delete setMap["pages"];
    }
    const pageControlledNames: string[] = [];
    if (resetMap) {
      for (const resetCounterName in resetMap) {
        pageControlledNames.push(resetCounterName);
      }
    }
    if (setMap) {
      for (const setCounterName in setMap) {
        pageControlledNames.push(setCounterName);
      }
    }
    let incrementMap: { [key: string]: number } | undefined;
    const increment = cascadedPageStyle[
      "counter-increment"
    ] as CssCascade.CascadeValue;
    if (increment) {
      const incrementVal = increment.evaluate(context);
      if (incrementVal) {
        incrementMap = CssProp.toCounters(incrementVal);
      }
    }
    if (incrementMap && "pages" in incrementMap) {
      delete incrementMap["pages"];
    }

    // If 'counter-increment' for the builtin 'page' counter is absent, add it
    // with value 1. An element resetting it at the page start overrides it.
    if (!incrementMap) {
      incrementMap = Object.create(null) as { [key: string]: number };
    }
    if (!("page" in incrementMap)) {
      incrementMap["page"] = 1;
    }
    for (const incrementCounterName in incrementMap) {
      pageControlledNames.push(incrementCounterName);
    }
    this.setPageControlledCounterNames(pageControlledNames);
    // Start from previous page counters, then reconcile with document counters
    // so page-scoped and document-scoped counters stay consistent.
    const baseCounters = cloneCounterValues(this.previousPageCounters);
    if (resetIsNone) {
      // Issue #1999: clearing a page-local override must restore the
      // pre-override page-counter base instead of leaking the previous page's
      // overridden value into the next page.
      for (const counterName in this.pageCountersBeforeOverride) {
        baseCounters[counterName] = Array.from(
          this.pageCountersBeforeOverride[counterName],
        );
      }
    }
    if (this.currentPageDocCounters) {
      for (const counterName in this.currentPageDocCounters) {
        const contextChanges = pageContextChanges[counterName];
        if (contextChanges) {
          // The changes before the page start, which precede those of the
          // page context
          const counterValues = baseCounters[counterName];
          if (contextChanges.resetBefore || !counterValues?.length) {
            // A counter new to the page context starts from the value of
            // the document, e.g., from a reset on a root element.
            baseCounters[counterName] = [contextChanges.valueBefore];
          } else {
            counterValues[counterValues.length - 1] +=
              contextChanges.deltaBefore;
          }
          continue;
        }
        if (this.isPageControlledCounter(counterName)) {
          const info = docCounterInfo[counterName];
          if (info) {
            if (info.reset) {
              baseCounters[counterName] = [info.value];
              skipIncrement[counterName] = true;
            } else if (info.delta !== 0) {
              if (!baseCounters[counterName]) {
                baseCounters[counterName] = [0];
              }
              const counterValues = baseCounters[counterName];
              counterValues[counterValues.length - 1] += info.delta;
            }
          } else if (!baseCounters[counterName]) {
            // When a counter first becomes page-controlled, seed it from the
            // inherited document state so the page's own increment starts from
            // the current document value rather than from zero.
            baseCounters[counterName] = Array.from(
              this.currentPageDocCounters[counterName],
            );
          }
          continue;
        }
        baseCounters[counterName] = Array.from(
          this.currentPageDocCounters[counterName],
        );
      }
    }
    this.currentPageCounters = baseCounters;
    const countersBeforeOverride: CssCascade.CounterValues =
      Object.create(null);
    const rememberCounterBase = (counterName: string): void => {
      if (!Object.hasOwn(countersBeforeOverride, counterName)) {
        const counterValues = baseCounters[counterName];
        if (counterValues) {
          countersBeforeOverride[counterName] = Array.from(counterValues);
        }
      }
    };
    if (resetMap) {
      for (const resetCounterName in resetMap) {
        rememberCounterBase(resetCounterName);
        this.definePageCounter(resetCounterName, resetMap[resetCounterName]);
      }
    }
    for (const incrementCounterName in incrementMap) {
      if (skipIncrement[incrementCounterName]) {
        continue;
      }
      if (!this.currentPageCounters[incrementCounterName]) {
        this.definePageCounter(incrementCounterName, 0);
      }
      const counterValues = this.currentPageCounters[incrementCounterName];
      counterValues[counterValues.length - 1] +=
        incrementMap[incrementCounterName];
    }
    if (setMap) {
      // Match the standard counter update order:
      // counter-reset -> counter-increment -> counter-set.
      for (const setCounterName in setMap) {
        rememberCounterBase(setCounterName);
        if (!this.currentPageCounters[setCounterName]) {
          this.definePageCounter(setCounterName, setMap[setCounterName]);
        } else {
          const counterValues = this.currentPageCounters[setCounterName];
          counterValues[counterValues.length - 1] = setMap[setCounterName];
        }
      }
    }
    // The changes of the elements starting the page follow those of the page
    // context, so these elements show the value of the page.
    for (const counterName in pageContextChanges) {
      const { valueAtStart, resetAtStart, deltaAtStart } =
        pageContextChanges[counterName];
      const counterValues = this.currentPageCounters[counterName];
      if (resetAtStart || !counterValues?.length) {
        this.currentPageCounters[counterName] = [valueAtStart];
      } else {
        counterValues[counterValues.length - 1] += deltaAtStart;
      }
    }
    for (const counterName in countersBeforeOverride) {
      this.pageCountersBeforeOverride[counterName] = Array.from(
        countersBeforeOverride[counterName],
      );
    }
    if (this.currentPage) {
      const pageChanges = pageContextChanges["page"];
      if (
        (resetMap && "page" in resetMap) ||
        (setMap && "page" in setMap) ||
        pageChanges?.resetBefore ||
        pageChanges?.resetAtStart
      ) {
        this.pagesResettingPageCounter.add(this.currentPage);
      } else {
        this.pagesResettingPageCounter.delete(this.currentPage);
      }
    }
  }

  /**
   * True if the page counter takes a value of its own on any of the pages,
   * so that a change of the page count before them does not shift its values
   * on them and after them (Issue #2419).
   */
  resetsPageCounterOnAnyPage(pages: Vtree.Page[]): boolean {
    return pages.some((page) => this.pagesResettingPageCounter.has(page));
  }

  /**
   * The changes of the outermost instance of a counter shared with the page
   * context by the elements since the previous page start (Issue #2419),
   * split at the elements starting the page: those before it precede the
   * changes of the page context, and those of these elements follow them.
   * The elements change it anywhere, e.g., in the middle of the previous page
   * or at the end of the previous document.
   */
  private getPageContextCounterChanges(
    counterName: string,
    prevDocCounters: CssCascade.CounterValues,
  ): PageContextCounterChanges {
    const outermost = (counters: CssCascade.CounterValues | null): number => {
      const values = counters?.[counterName];
      return values?.length ? values[0] : 0;
    };
    const valueAtStartOfPage = outermost(this.currentPageDocCounters);
    const valueBeforeStart = this.currentPageDocCountersBeforeStart
      ? outermost(this.currentPageDocCountersBeforeStart)
      : valueAtStartOfPage;
    const reset = this.currentPageDocCounterResets?.[counterName];
    const prevReset = this.previousPageDocCounterResets?.[counterName];
    // A reset or set takes the value instead of adding the change.
    const isNewReset = !!reset && reset.key !== prevReset?.key;
    return {
      valueBefore: valueBeforeStart,
      resetBefore: isNewReset && !reset.atPageStart,
      deltaBefore: valueBeforeStart - outermost(prevDocCounters),
      valueAtStart: valueAtStartOfPage,
      resetAtStart: isNewReset && reset.atPageStart,
      deltaAtStart: valueAtStartOfPage - valueBeforeStart,
    };
  }

  /**
   * Save current page-based counters values and set them to the values passed
   * in. The saved counter values can be restored by popPageCounters method.
   */
  pushPageCounters(counters: CssCascade.CounterValues) {
    this.currentPageCountersStack.push(this.currentPageCounters);
    this.pageDocCounterStateStack.push(this.getPageDocCounterState());
    this.currentPageCounters = cloneCounterValues(counters);
  }

  /**
   * Restore previously saved page-based counter values.
   */
  popPageCounters() {
    this.currentPageCounters = this.currentPageCountersStack.pop();
    const docState = this.pageDocCounterStateStack.pop();
    if (docState) {
      this.restorePageDocCounterState(docState);
    }
  }

  /**
   * Resolve a reference with the specified ID.
   */
  resolveReference(id: string) {
    const unresolvedRefs = this.unresolvedReferences[id];
    let resolvedRefs = this.resolvedReferences[id];
    if (!resolvedRefs) {
      resolvedRefs = this.resolvedReferences[id] = [];
    }
    for (let i = 0; i < this.referencesToSolve.length;) {
      const ref = this.referencesToSolve[i];
      if (ref.targetId === id) {
        ref.resolve();
        this.referencesToSolve.splice(i, 1);
        if (unresolvedRefs) {
          const j = unresolvedRefs.indexOf(ref);
          if (j >= 0) {
            unresolvedRefs.splice(j, 1);
          }
        }
        resolvedRefs.push(ref);
      } else {
        i++;
      }
    }
    // Record the reference at its current source page as well as resolving
    // the old record. A rerender can move generated target-counter()/
    // target-text() content to another page; finishPage replaces the old
    // page's records with these newly observed references.
    this.saveReferenceOfCurrentPage(id, true);
  }

  /**
   * Save a reference appeared in the current page.
   * @param resolved If the reference is already resolved or not.
   */
  saveReferenceOfCurrentPage(id: string, resolved: boolean) {
    const ref = this.newReferencesOfCurrentPage.find(
      (ref) => ref.targetId === id,
    );
    if (!ref) {
      this.newReferencesOfCurrentPage.push(
        new TargetCounterReference(id, resolved),
      );
    } else if (!resolved && ref.isResolved()) {
      // Another reference to the target on this page is not resolved yet,
      // e.g. target-counters() of a target whose text for target-text() is
      // kept while its spine item is laid out again (Issue #2314): the page
      // must be laid out again when the target is laid out.
      ref.unresolve();
    }
  }

  /**
   * Record the text of a target for target-text() from its first fragment.
   * If the target is split across pages, its content and ::after text are
   * completed from its following fragments (Issue #2311).
   */
  private recordTargetText(
    id: string,
    spineIndex: number,
    pageIndex: number,
    element: Element,
  ) {
    this.targetFirstLetterOptionsById[id] =
      this.currentPage.getFirstLetterOptions(element);
    const offset = element.getAttribute(Base.ELEMENT_OFFSET_ATTR);
    const key = offset ? `${spineIndex}:${offset}` : null;
    const oldKey = this.targetFirstFragmentKeys.get(id);
    if (oldKey && oldKey !== key) {
      this.removeTargetFirstFragment(oldKey, id);
    }
    if (key) {
      const entry = this.targetFirstFragments.get(key);
      if (entry?.firstFragment === element) {
        entry.ids.add(id);
      } else {
        this.targetFirstFragments.set(key, {
          ids: new Set([id]),
          pageIndex,
          firstFragment: element,
        });
      }
      this.targetFirstFragmentKeys.set(id, key);
    } else {
      this.targetFirstFragmentKeys.delete(id);
    }
    const text = extractTargetText(element);
    const completeText = this.completeTargetTextIds.has(id)
      ? this.pageTextById[id]
      : undefined;
    const endsHere =
      getOwnPseudoElementText(element, "after") !== null &&
      !isBoxBrokenAt(element, "end");
    if (
      completeText &&
      !endsHere &&
      // A repeated footer at the end of a first fragment is part of the
      // complete text only at its end.
      completeText.content.startsWith(
        extractFragmentsContentText([element], true),
      )
    ) {
      // The target may be split (again or newly): keep its complete content
      // and ::after text from an earlier layout, since they are completed
      // again only when its last fragment is laid out, and take the text of
      // the pseudo-elements of this fragment.
      if (
        completeText.before !== text.before ||
        completeText.marker !== text.marker
      ) {
        this.changedTargetTextIds.add(id);
      }
      this.pageTextById[id] = {
        ...completeText,
        before: text.before,
        marker: text.marker,
      };
    } else {
      this.pageTextById[id] = text;
      if (isBoxBrokenAt(element, "end")) {
        this.completeTargetTextIds.delete(id);
      } else {
        // The element ends in this fragment, unless it is broken by a forced
        // break, whose text is then completed from its following fragments.
        this.completeTargetTextIds.add(id);
      }
    }
  }

  private removeTargetFirstFragment(key: string, id: string) {
    const entry = this.targetFirstFragments.get(key);
    entry?.ids.delete(id);
    if (entry && entry.ids.size === 0) {
      this.targetFirstFragments.delete(key);
    }
  }

  /**
   * Complete the text of the targets whose last fragment is on the current
   * page, from their fragments on the pages from the first fragment to this
   * one as they are laid out now. If one of these pages is not in the
   * document, e.g. because it is being laid out again, the text is completed
   * when the current page is laid out again.
   */
  private collectSplitTargetTexts(spineIndex: number, pageIndex: number) {
    const container = this.currentPage?.container;
    if (!container || this.targetFirstFragments.size === 0) {
      return;
    }
    // The last following fragment on this page of each target.
    const lastFragments = new Map<string, Element>();
    for (const fragment of container.querySelectorAll("[data-viv-box-break]")) {
      const offset = fragment.getAttribute(Base.ELEMENT_OFFSET_ATTR);
      const key = `${spineIndex}:${offset}`;
      if (
        offset &&
        isBoxBrokenAt(fragment, "start") &&
        this.targetFirstFragments.has(key)
      ) {
        lastFragments.set(key, fragment);
      }
    }
    for (const [key, lastFragment] of lastFragments) {
      const {
        ids,
        pageIndex: firstPageIndex,
        firstFragment,
      } = this.targetFirstFragments.get(key)!;
      if (
        isBoxBrokenAt(lastFragment, "end") ||
        pageIndex < firstPageIndex ||
        !firstFragment.isConnected
      ) {
        continue;
      }
      const offset = lastFragment.getAttribute(Base.ELEMENT_OFFSET_ATTR)!;
      const following: Element[] = [];
      let complete = true;
      for (let i = firstPageIndex; i <= pageIndex && complete; i++) {
        const pageContainer =
          i === pageIndex ? container : this.findPageContainer(spineIndex, i);
        if (pageContainer) {
          following.push(...this.getFollowingFragments(pageContainer, offset));
        } else {
          complete = false;
        }
      }
      if (!complete) {
        continue;
      }
      const fragments = [firstFragment, ...following];
      const text = extractTargetText(firstFragment);
      text.content = extractFragmentsContentText(fragments);
      // The element's own ::after can be split across fragments too.
      text.after = fragments
        .map((fragment) => getOwnPseudoElementText(fragment, "after") ?? "")
        .join("");
      for (const id of ids) {
        this.completeTargetTextIds.add(id);
        const old = this.pageTextById[id];
        if (!old || Object.keys(text).some((k) => old[k] !== text[k])) {
          this.pageTextById[id] = { ...text };
          this.changedTargetTextIds.add(id);
        }
      }
    }
  }

  /**
   * The fragments of the element at `offset` in `root` that continue from an
   * earlier fragment.
   */
  private getFollowingFragments(root: Element, offset: string): Element[] {
    return Array.from(
      root.querySelectorAll(`[${Base.ELEMENT_OFFSET_ATTR}="${offset}"]`),
    ).filter((fragment) => isBoxBrokenAt(fragment, "start"));
  }

  private findPageContainer(
    spineIndex: number,
    pageIndex: number,
  ): Element | null {
    const pageContainer =
      this.pageContainerLookup?.(spineIndex, pageIndex) ?? null;
    return pageContainer?.isConnected ? pageContainer : null;
  }

  /**
   * The complete text of a target, recorded from a fragment that holds the
   * whole element or completed from all its fragments, or null.
   */
  getCompleteTargetText(
    id: string,
  ): { [pseudoElement: string]: string } | null {
    return this.completeTargetTextIds.has(id)
      ? (this.pageTextById[id] ?? null)
      : null;
  }

  /**
   * Return and clear the targets whose text for target-text() changed when it
   * was completed from the following fragments of a split target. The
   * references laid out with the text of the first fragment need to be
   * updated.
   */
  takeChangedTargetTextIds(): Set<string> {
    const ids = new Set<string>();
    if (this.changedTargetTextIds.size > 0) {
      // Only the targets of target-text() references can have stale values.
      for (const { transformedId } of this.targetTextExprs) {
        if (this.changedTargetTextIds.has(transformedId)) {
          ids.add(transformedId);
        }
      }
      this.changedTargetTextIds.clear();
    }
    return ids;
  }

  /**
   * Finish the current page; elements with ID are collected and saved with
   * current page-based counter values internally.
   * @param spineIndex Index of the currently laid out spine item
   * @param pageIndex Index of the currently laid out page in its spine item
   */
  finishPage(spineIndex: number, pageIndex: number) {
    const spinePageOffset = this.currentSpinePageOffset;
    const pagePosition =
      spinePageOffset === null ? null : spinePageOffset + pageIndex;
    this.currentSpinePageOffset = null;
    this.pageCountersByPage.set(
      this.currentPage,
      cloneCounterValues(this.currentPageCounters),
    );
    this.pageDocCounterStateByPage.set(
      this.currentPage,
      this.getPageDocCounterState(),
    );
    const ids = Object.keys(this.currentPage.elementsById).filter(
      (id) => this.currentPage.getReferenceTargets(id).length > 0,
    );
    const movedTargetIds: string[] = [];
    if (ids.length > 0) {
      const currentPageCounters = cloneCounterValues(this.currentPageCounters);
      const currentPageDocCounters = this.currentPageDocCounters
        ? cloneCounterValues(this.currentPageDocCounters)
        : null;
      ids.forEach((id) => {
        this.pageCountersById[id] = currentPageCounters;
        this.pageControlledCounterNamesById[id] =
          this.pageControlledCounterNames;
        if (currentPageDocCounters) {
          this.pageDocCountersById[id] = currentPageDocCounters;
        }
        this.pageDocCounterResetsById[id] = this.currentPageDocCounterResets;

        // Capture text content for target-text()
        const elements = this.currentPage.getReferenceTargets(id);
        if (elements && elements.length > 0) {
          this.recordTargetText(id, spineIndex, pageIndex, elements[0]);
        }

        if (this.pageIndicesById[id]) {
          const move = this.compareWithTargetPage(id, pageIndex, pagePosition);
          if (move !== 0) {
            this.recordTargetMove(id, move > 0);
            movedTargetIds.push(id);
          }
        }
        this.pageIndicesById[id] = { spineIndex, pageIndex };
        if (spinePageOffset === null) {
          this.targetSpinePageOffsets.delete(id);
        } else {
          this.targetSpinePageOffsets.set(id, spinePageOffset);
        }
      });
    }
    this.collectSplitTargetTexts(spineIndex, pageIndex);
    this.discardReferencesFromPage(spineIndex, pageIndex);
    const prevPageCounters = this.previousPageCounters;
    let ref: TargetCounterReference | undefined;
    while ((ref = this.newReferencesOfCurrentPage.shift())) {
      ref.pageCounters = prevPageCounters;
      ref.spineIndex = spineIndex;
      ref.pageIndex = pageIndex;
      let arr: TargetCounterReference[];
      if (ref.isResolved()) {
        arr = this.resolvedReferences[ref.targetId];
        if (!arr) {
          arr = this.resolvedReferences[ref.targetId] = [];
        }
      } else {
        arr = this.unresolvedReferences[ref.targetId];
        if (!arr) {
          arr = this.unresolvedReferences[ref.targetId] = [];
        }
      }
      if (arr.every((r) => !ref.equals(r))) {
        arr.push(ref);
      }
      let targetIdsByPage = this.referenceTargetIdsBySourcePage.get(spineIndex);
      if (!targetIdsByPage) {
        targetIdsByPage = new Map();
        this.referenceTargetIdsBySourcePage.set(spineIndex, targetIdsByPage);
      }
      let targetIds = targetIdsByPage.get(pageIndex);
      if (!targetIds) {
        targetIds = new Set();
        targetIdsByPage.set(pageIndex, targetIds);
      }
      targetIds.add(ref.targetId);
    }
    // Unresolve the references to the moved targets after recording the
    // references of this page, which may have been resolved with the old page
    // of a target that moved to this page.
    for (const id of movedTargetIds) {
      this.unresolveReferences(id);
    }
    if (movedTargetIds.some((id) => !this.targetsMovedDespiteHold.has(id))) {
      this.targetMovedToPage = true;
    }
    if (this.hasDeferredNamedStrings && this.currentPage) {
      this.recordNamedStringPageSnapshot(spineIndex);
    }
    this.currentPage = null;
  }

  discardReferencesFromPage(spineIndex: number, pageIndex: number): void {
    const targetIdsByPage = this.referenceTargetIdsBySourcePage.get(spineIndex);
    const targetIds = targetIdsByPage?.get(pageIndex);
    if (!targetIds) {
      return;
    }
    const keepOtherPage = (ref: TargetCounterReference) =>
      ref.spineIndex !== spineIndex || ref.pageIndex !== pageIndex;
    for (const id of targetIds) {
      this.retainReferences(id, keepOtherPage);
    }
    this.referencesToSolve = this.referencesToSolve.filter(keepOtherPage);
    this.referencesToSolveStack = this.referencesToSolveStack.map((refs) =>
      refs.filter(keepOtherPage),
    );
    targetIdsByPage.delete(pageIndex);
    if (targetIdsByPage.size === 0) {
      this.referenceTargetIdsBySourcePage.delete(spineIndex);
    }
  }

  /**
   * Keep only the resolved/unresolved references of the target that satisfy
   * the given predicate, removing the arrays entirely when they become empty.
   */
  private retainReferences(
    id: string,
    keep: (ref: TargetCounterReference) => boolean,
  ): void {
    const resolved = (this.resolvedReferences[id] || []).filter(keep);
    const unresolved = (this.unresolvedReferences[id] || []).filter(keep);
    if (resolved.length) {
      this.resolvedReferences[id] = resolved;
    } else {
      delete this.resolvedReferences[id];
    }
    if (unresolved.length) {
      this.unresolvedReferences[id] = unresolved;
    } else {
      delete this.unresolvedReferences[id];
    }
  }

  isReferenceTracked(ref: TargetCounterReference): boolean {
    return (
      (this.resolvedReferences[ref.targetId] || []).includes(ref) ||
      (this.unresolvedReferences[ref.targetId] || []).includes(ref)
    );
  }

  /**
   * Record a snapshot of the current page counters keyed by the page's element
   * offset range, so page-based counters in named strings (string-set) can be
   * resolved against the page that contains the assignment element (Issue
   * #1997). Re-finishing a page (relayout) overwrites the previous snapshot.
   * The snapshots are kept per spine index, since element offsets are numbered
   * per source document (Issue #2232), and so they can be shifted together
   * with pageCountersById when a preceding spine's page count changes (see
   * adjustPageCountersOfLaterSpines).
   */
  private recordNamedStringPageSnapshot(spineIndex: number) {
    const { startOffset, lastOffset } = getPageOffsetRange(this.currentPage);
    if (lastOffset < startOffset) {
      // No element of the page: its snapshot would replace the one of the
      // page that has the element at the same start offset. (Issue #2375)
      return;
    }
    // Repagination (e.g. after target-text/TOC expansion) can change page
    // boundaries, so a previously recorded snapshot may now span a different
    // offset range. Drop only stale entries that start at/after the new page's
    // start offset (i.e. later pages) so getPageCountersForOffset never matches
    // an outdated later-page snapshot. Earlier-starting snapshots are kept: the
    // same element offset can legitimately appear on multiple consecutive pages
    // (a fragmented element, or a blank page using offset-1), and in that case
    // the earlier page's snapshot must remain the one returned so counter(page)
    // freezes to the assignment page (Issue #1997).
    const snapshots =
      this.namedStringPageSnapshots[spineIndex] ||
      (this.namedStringPageSnapshots[spineIndex] = Object.create(null));
    for (const key of Object.keys(snapshots)) {
      const existingStart = parseInt(key, 10);
      if (existingStart <= startOffset) continue;
      const existing = snapshots[existingStart];
      if (existingStart <= lastOffset && startOffset <= existing.lastOffset) {
        delete snapshots[existingStart];
      }
    }
    snapshots[startOffset] = {
      lastOffset,
      counters: cloneCounterValues(this.currentPageCounters),
    };
  }

  /**
   * Return the page counters captured for the finished page of the given spine
   * item whose element offset range contains the given offset, or null when no
   * such page has been finished yet (Issue #1997).
   */
  getPageCountersForOffset(
    spineIndex: number,
    offset: number,
  ): CssCascade.CounterValues | null {
    const snapshots = this.namedStringPageSnapshots[spineIndex];
    if (!snapshots) {
      return null;
    }
    // Snapshot keys are numeric page start offsets; Object.keys returns them in
    // ascending order, so once a page starts after the target offset no later
    // page can contain it.
    for (const key of Object.keys(snapshots)) {
      const startOffset = parseInt(key, 10);
      if (startOffset > offset) {
        break;
      }
      const snap = snapshots[startOffset];
      if (offset <= snap.lastOffset) {
        return snap.counters;
      }
    }
    return null;
  }

  /**
   * Adjust page counter snapshots for elements in spines after the specified
   * spine. Called when a preceding spine's page count changes (e.g. TOC
   * expands after target-text resolution), shifting all subsequent pages.
   */
  adjustPageCountersOfLaterSpines(
    expandedSpineIndex: number,
    pageDelta: number,
  ): void {
    if (pageDelta <= 0) return;
    // Multiple IDs on the same page share the same counter object reference
    // (assigned in finishPage). Use a Set to avoid adjusting the same object
    // multiple times.
    const adjusted = new Set<CssCascade.CounterValues>();
    for (const id of Object.keys(this.pageIndicesById)) {
      const idx = this.pageIndicesById[id];
      if (idx.spineIndex > expandedSpineIndex) {
        const counters = this.pageCountersById[id];
        if (counters && counters["page"] && !adjusted.has(counters)) {
          adjusted.add(counters);
          counters["page"] = counters["page"].map((v) => v + pageDelta);
        }
      }
    }
    // Issue #1997: keep named-string page snapshots (used to freeze
    // counter(page) for deferred named strings) in sync with the shifted page
    // numbers so running headers assigned in later spines stay correct.
    for (const key of Object.keys(this.namedStringPageSnapshots)) {
      const spineIndex = parseInt(key, 10);
      if (spineIndex <= expandedSpineIndex) continue;
      const snapshots = this.namedStringPageSnapshots[spineIndex];
      for (const startKey of Object.keys(snapshots)) {
        const snap = snapshots[parseInt(startKey, 10)];
        if (snap.counters["page"] && !adjusted.has(snap.counters)) {
          adjusted.add(snap.counters);
          snap.counters["page"] = snap.counters["page"].map(
            (v) => v + pageDelta,
          );
        }
      }
    }
  }

  /**
   * Drop references whose source page belongs to spine items that are about to
   * be rebuilt. Retain pageIndicesById so unresolved forward references can
   * still locate and render their targets while the suffix is reconstructed,
   * and the page counters and texts of the targets in the suffix, which are
   * updated when the targets are laid out again.
   */
  discardReferencesFromSpine(firstSpineIndex: number): void {
    const targetIds = new Set([
      ...Object.keys(this.resolvedReferences),
      ...Object.keys(this.unresolvedReferences),
    ]);

    const keepEarlierSource = (ref: TargetCounterReference) =>
      ref.spineIndex < firstSpineIndex;
    for (const id of targetIds) {
      this.retainReferences(id, keepEarlierSource);
    }

    for (const id of Object.keys(this.pageIndicesById)) {
      if (this.pageIndicesById[id].spineIndex >= firstSpineIndex) {
        // Keep the page counters of the target for target-counter() and its
        // text for target-text(): otherwise the references to it in earlier
        // spine items show "??" again while it is laid out again, and their
        // pages change size and make the following spine items laid out again
        // with each pass (Issues #2314, #2327). The references whose values
        // change are laid out again after the pass.
        const key = this.targetFirstFragmentKeys.get(id);
        if (key) {
          this.removeTargetFirstFragment(key, id);
          this.targetFirstFragmentKeys.delete(id);
        }
      }
    }

    for (const key of Object.keys(this.namedStringPageSnapshots)) {
      const spineIndex = parseInt(key, 10);
      if (spineIndex >= firstSpineIndex) {
        delete this.namedStringPageSnapshots[spineIndex];
      }
    }

    for (const spineIndex of this.referenceTargetIdsBySourcePage.keys()) {
      if (spineIndex >= firstSpineIndex) {
        this.referenceTargetIdsBySourcePage.delete(spineIndex);
      }
    }

    this.newReferencesOfCurrentPage =
      this.newReferencesOfCurrentPage.filter(keepEarlierSource);
    this.referencesToSolve = this.referencesToSolve.filter(keepEarlierSource);
    this.referencesToSolveStack = this.referencesToSolveStack.map((refs) =>
      refs.filter(keepEarlierSource),
    );
  }

  /**
   * Walk through target-counter DOM nodes in the given page containers and
   * update their text content from the current pageCountersById snapshots.
   */
  updateTargetCounterNodesInPages(
    pages: Vtree.Page[],
    changedTargetIds?: Set<string>,
  ): Set<Vtree.Page> {
    return this.updateGeneratedContentNodesInPages(
      pages,
      TARGET_COUNTER_ATTR,
      (key) => {
        const expr = this.targetCounterExprs.find((o) => o.expr.key === key);
        if (!expr || !expr.transformedId) {
          return null;
        }
        const arr = this.getTargetCounterValues(expr.transformedId, expr.name);
        if (!arr) {
          return null;
        }
        return {
          id: expr.transformedId,
          value: expr.format(arr.at(-1)),
        };
      },
      changedTargetIds,
    );
  }

  /**
   * Update target-text() nodes retained outside a rebuilt spine suffix.
   */
  updateTargetTextNodesInPages(
    pages: Vtree.Page[],
    changedTargetIds?: Set<string>,
    onlyTargetIds?: Set<string>,
  ): Set<Vtree.Page> {
    return this.updateGeneratedContentNodesInPages(
      pages,
      TARGET_TEXT_ATTR,
      (key) => {
        const expr = this.targetTextExprs.find((o) => o.expr.key === key);
        if (
          !expr ||
          !expr.transformedId ||
          (onlyTargetIds && !onlyTargetIds.has(expr.transformedId))
        ) {
          return null;
        }
        const text = this.pageTextById[expr.transformedId];
        if (!text) {
          return null;
        }
        return {
          id: expr.transformedId,
          value: this.getTargetTextValue(
            expr.transformedId,
            text,
            expr.pseudoElement,
          ),
        };
      },
      changedTargetIds,
    );
  }

  /**
   * The value of target-text() for the stored text of a target.
   */
  private getTargetTextValue(
    id: string,
    text: { [pseudoElement: string]: string },
    pseudoElement: string,
  ): string {
    if (pseudoElement === "first-letter") {
      const fullText =
        (text.before ?? "") + (text.content ?? "") + (text.after ?? "");
      return FirstLetter.firstLetterText(
        fullText,
        this.getTargetFirstLetterOptions(id),
      );
    }
    return text[pseudoElement] ?? "";
  }

  /**
   * Shared walker for patching generated-content nodes (target-counter/
   * target-text) in retained pages from the current target snapshots.
   */
  private updateGeneratedContentNodesInPages(
    pages: Vtree.Page[],
    attrName: string,
    resolveValue: (key: string | null) => { id: string; value: string } | null,
    changedTargetIds?: Set<string>,
  ): Set<Vtree.Page> {
    const changedPages = new Set<Vtree.Page>();
    for (const page of pages) {
      if (!page || !page.container) continue;
      const nodes = page.container.querySelectorAll(`[${attrName}]`);
      for (const node of nodes) {
        const resolved = resolveValue(node.getAttribute(attrName));
        if (!resolved) continue;
        if (updateGeneratedText(node, resolved.value)) {
          changedPages.add(page);
          changedTargetIds?.add(resolved.id);
        }
      }
    }
    return changedPages;
  }

  /**
   * Resolve page-level counter values for a page.
   *
   * Prefer the finished page's own post-increment snapshot. For pages without
   * one, use a canonical target's snapshot or the supplied starting counters.
   */
  private getPageCountersForPage(
    page: Vtree.Page,
    explicitCounters?: CssCascade.CounterValues | null,
  ): CssCascade.CounterValues | null {
    const pageCounters = this.pageCountersByPage.get(page);
    if (pageCounters) {
      return pageCounters;
    }
    const elementIds = Object.keys(page.elementsById);
    for (const elementId of elementIds) {
      if (!page.getReferenceTargets(elementId).length) continue;
      const counters = this.pageCountersById[elementId];
      if (counters) {
        return counters;
      }
    }
    // Fall back to explicit per-page counters (e.g. pageCounterStarts)
    if (explicitCounters) {
      return explicitCounters;
    }
    return null;
  }

  /**
   * Forget a counter of the document counters at the start of the last page,
   * e.g. the page counter that the startPage option sets (Issue #2419).
   */
  forgetPageDocCounter(name: string): void {
    if (this.currentPageDocCounters) {
      delete this.currentPageDocCounters[name];
    }
    if (this.currentPageDocCounterResets) {
      delete this.currentPageDocCounterResets[name];
    }
  }

  /**
   * Continue from the document counters at the start of a finished page,
   * e.g. the last page of the previous document (Issue #2419).
   */
  restoreFinishedPageDocCounterState(page: Vtree.Page): void {
    const state = this.pageDocCounterStateByPage.get(page);
    if (state) {
      this.restorePageDocCounterState(state);
    }
  }

  /**
   * Returns the page-based counter values of a finished page, including the
   * page's own @page counter resets, sets, and increments.
   */
  getFinishedPageCounters(page: Vtree.Page): CssCascade.CounterValues | null {
    const pageCounters = this.pageCountersByPage.get(page);
    return pageCounters ? cloneCounterValues(pageCounters) : null;
  }

  /**
   * Walk through page-counter DOM nodes in the given page containers and
   * update their text content from their finished-page counter snapshots.
   * Called after adjustPageCountersOfLaterSpines has shifted target snapshots.
   *
   * Pass the page-count change to shift the finished-page snapshots, and pass
   * page-start counters as a fallback for pages without a finished snapshot.
   */
  updatePageCounterNodesInPages(
    pages: Vtree.Page[],
    pageCountersByPage?: Array<CssCascade.CounterValues | null>,
    pageDelta = 0,
  ): void {
    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      if (!page?.container) continue;

      const pageCounters = this.pageCountersByPage.get(page);
      if (pageDelta && pageCounters?.["page"]) {
        pageCounters["page"] = pageCounters["page"].map((v) => v + pageDelta);
      }

      // Issue #1997: patch counter(page) nodes inside named strings from the
      // assignment-page snapshot (which adjustPageCountersOfLaterSpines has
      // already shifted), independent of this page's own page counters.
      const nsNodes = page.container.querySelectorAll(
        `[${NAMED_STRING_PAGE_COUNTER_ATTR}]`,
      );
      for (const node of nsNodes) {
        const key = node.getAttribute(NAMED_STRING_PAGE_COUNTER_ATTR);
        const entry = this.namedStringPageCounterExprMap[key];
        if (!entry) continue;
        const counters = this.getPageCountersForOffset(
          entry.spineIndex,
          entry.offset,
        );
        const values = counters?.[entry.counterName];
        if (values) {
          updateGeneratedText(node, entry.format(values));
        }
      }

      const counters = this.getPageCountersForPage(
        page,
        pageCountersByPage?.[i],
      );
      if (!counters) continue;

      const nodes = page.container.querySelectorAll(`[${PAGE_COUNTER_ATTR}]`);
      for (const node of nodes) {
        const key = node.getAttribute(PAGE_COUNTER_ATTR);
        const counterExpr = this.pageCounterExprs.find(
          (o) => o.expr.key === key,
        );
        if (!counterExpr) continue;
        const str = (counterExpr.expr as Exprs.Native)?.str;
        const counterName = str?.replace(/^page-counters?-/, "");
        const counterValues = counters[counterName];
        if (counterValues) {
          updateGeneratedText(node, counterExpr.format(counterValues));
        }
      }
    }
  }

  /**
   * Returns unresolved references pointing to the specified page.
   */
  getUnresolvedRefsToPage(page: Vtree.Page): {
    spineIndex: number;
    pageIndex: number;
    pageCounters: CssCascade.CounterValues | null;
    refs: TargetCounterReference[];
  }[] {
    let refs: TargetCounterReference[] = [];
    const ids = Object.keys(page.elementsById);
    ids.forEach((id) => {
      const idRefs = this.unresolvedReferences[id];
      if (idRefs) {
        refs = refs.concat(idRefs);
      }
    });
    refs.sort(
      (r1, r2) => r1.spineIndex - r2.spineIndex || r1.pageIndex - r2.pageIndex,
    );
    const result: {
      spineIndex: number;
      pageIndex: number;
      pageCounters: CssCascade.CounterValues | null;
      refs: TargetCounterReference[];
    }[] = [];
    let o: {
      spineIndex: number;
      pageIndex: number;
      pageCounters: CssCascade.CounterValues | null;
      refs: TargetCounterReference[];
    } | null = null;
    refs.forEach((ref) => {
      if (
        !o ||
        o.spineIndex !== ref.spineIndex ||
        o.pageIndex !== ref.pageIndex
      ) {
        o = {
          spineIndex: ref.spineIndex,
          pageIndex: ref.pageIndex,
          pageCounters: ref.pageCounters,
          refs: [ref],
        };
        result.push(o);
      } else {
        o.refs.push(ref);
      }
    });
    return result;
  }

  /**
   * Whether the page has references to targets that are not laid out yet.
   */
  hasReferencesToTargetsNotLaidOut(
    spineIndex: number,
    pageIndex: number,
  ): boolean {
    const targetIds = this.referenceTargetIdsBySourcePage
      .get(spineIndex)
      ?.get(pageIndex);
    return (
      !!targetIds && [...targetIds].some((id) => !this.pageIndicesById[id])
    );
  }

  /**
   * Save current references to solve and set them to the values passed in.
   * The saved references can be restored by popReferencesToSolve method.
   */
  pushReferencesToSolve(refs: TargetCounterReference[]) {
    this.referencesToSolveStack.push(this.referencesToSolve);
    this.referencesToSolve = refs;
  }

  /**
   * Restore previously saved references to solve.
   */
  popReferencesToSolve() {
    this.referencesToSolve = this.referencesToSolveStack.pop();
  }

  registerPageCounterExpr(
    name: string,
    format: (p1: number[]) => string,
    expr: Exprs.Val,
  ) {
    if (name === "pages") {
      this.pagesCounterExprs.push({ expr, format });
    } else {
      this.pageCounterExprs.push({ expr, format });
    }
  }

  /**
   * Return the format function registered for a page-counter expression, or
   * null if it is not a registered page counter (Issue #1997).
   */
  getPageCounterFormat(expr: Exprs.Val): ((p1: number[]) => string) | null {
    const found = this.pageCounterExprs.find((o) => o.expr === expr);
    return found ? found.format : null;
  }

  /**
   * Get (or lazily create) a patchable expression for a counter(page) used
   * inside a named string assigned at the given element offset in the given
   * spine item. The expression reads its value from the assignment-page
   * snapshot so it stays correct after cross-spine repagination shifts page
   * numbers (Issue #1997). The same (spineIndex, offset, counterName) always
   * reuses the same expression to avoid unbounded growth across margin-box
   * re-renders.
   */
  getOrCreateNamedStringPageCounterExpr(
    pageScope: Exprs.LexicalScope,
    spineIndex: number,
    offset: number,
    counterName: string,
    format: (p1: number[]) => string,
  ): Exprs.Val {
    for (const key in this.namedStringPageCounterExprMap) {
      const entry = this.namedStringPageCounterExprMap[key];
      if (
        entry.spineIndex === spineIndex &&
        entry.offset === offset &&
        entry.counterName === counterName
      ) {
        return entry.expr;
      }
    }
    const expr = new Exprs.Native(
      pageScope,
      () => {
        const counters =
          offset >= 0
            ? this.getPageCountersForOffset(spineIndex, offset)
            : null;
        const values =
          (counters || this.currentPageCounters)[counterName] || [];
        return format(values);
      },
      `named-string-page-counter-${counterName}`,
    );
    this.namedStringPageCounterExprMap[expr.key] = {
      expr,
      spineIndex,
      offset,
      counterName,
      format,
    };
    return expr;
  }
  registerTargetCounterExpr(
    name: string,
    format: (p1: number) => string,
    expr: Exprs.Val,
    transformedId: string,
  ) {
    this.targetCounterExprs.push({ name, expr, format, transformedId });
    this.targetValueExprs.push(expr);
  }

  registerTargetTextExpr(
    pseudoElement: string,
    expr: Exprs.Val,
    transformedId: string,
  ) {
    this.targetTextExprs.push({ pseudoElement, expr, transformedId });
    this.targetValueExprs.push(expr);
  }

  getExprContentListener(): Vtree.ExprContentListener {
    return this.exprContentListener.bind(this);
  }

  private exprContentListener(
    expr: Exprs.Val,
    val: string,
    document: Document,
  ) {
    if (expr instanceof Exprs.Native) {
      if (expr.str == "viv-leader") {
        const node = document.createElementNS(Base.NS.XHTML, "span");
        node.textContent = val;
        node.setAttribute("data-viv-leader", expr.key);
        node.setAttribute("data-viv-leader-value", val);
        return node;
      } else if (expr.str.startsWith("running-element-")) {
        const runningElem = val && this.findRunningElement(val, document);
        if (!runningElem) {
          return null;
        }
        const clonedElem = runningElem.cloneNode(true) as HTMLElement;
        clonedElem.setAttribute("data-viv-running-clone", "");
        this.fixPageCounterInCopiedElement(clonedElem);
        clonedElem.style.position = "";
        clonedElem.style.visibility = "";
        return clonedElem;
      } else if (expr.str.startsWith("target-counter-")) {
        const node = document.createElementNS(Base.NS.XHTML, "span");
        node.textContent = val;
        node.setAttribute(TARGET_COUNTER_ATTR, expr.key);
        return node;
      } else if (expr.str.startsWith("target-text-")) {
        const node = document.createElementNS(Base.NS.XHTML, "span");
        node.textContent = val;
        node.setAttribute(TARGET_TEXT_ATTR, expr.key);
        return node;
      } else if (expr.str.startsWith("named-string-page-counter-")) {
        // counter(page) inside a named string (Issue #1997): render as a
        // patchable span so cross-spine repagination can update its value.
        const node = document.createElementNS(Base.NS.XHTML, "span");
        node.textContent = val;
        node.setAttribute(NAMED_STRING_PAGE_COUNTER_ATTR, expr.key);
        return node;
      }
    }

    const foundPagesCounter =
      this.pagesCounterExprs.findIndex((o) => o.expr === expr) >= 0;
    const foundPageCounter =
      !foundPagesCounter &&
      this.pageCounterExprs.findIndex((o) => o.expr === expr) >= 0;

    if (foundPagesCounter || foundPageCounter) {
      const node = document.createElementNS(Base.NS.XHTML, "span");
      node.textContent = val;
      node.setAttribute(
        foundPagesCounter ? PAGES_COUNTER_ATTR : PAGE_COUNTER_ATTR,
        expr.key,
      );
      return node;
    } else {
      return null;
    }
  }

  /**
   * Find the laid-out running element at the given element offset. Element
   * offsets are numbered per source document while the pages of all source
   * documents share the viewport document, so search only the pages of the
   * current page's spine item (Issue #2232). The last match is used, which is
   * the one in the page being laid out if it is there.
   */
  private findRunningElement(
    offset: string,
    document: Document,
  ): Element | null {
    if (!this.currentPage) {
      return null;
    }
    const elemList = document.querySelectorAll(
      `[${Base.SPINE_INDEX_ATTR}="${this.currentPage.spineIndex}"] [${Base.ELEMENT_OFFSET_ATTR}="${offset}"]`,
    );
    return elemList.length ? elemList[elemList.length - 1] : null;
  }

  fixPageCounterInCopiedElement(runningElem: Element): void {
    const nodes = runningElem.querySelectorAll(`[${PAGE_COUNTER_ATTR}]`);
    for (const node of nodes) {
      const key = node.getAttribute(PAGE_COUNTER_ATTR);
      const counterExpr = this.pageCounterExprs.find((o) => o.expr.key === key);
      const str = (counterExpr?.expr as Exprs.Native).str;
      const counterName = str?.replace(/^page-counters?-/, "");
      const counterValues = this.currentPageCounters[counterName];
      if (counterValues) {
        updateGeneratedText(node, counterExpr.format(counterValues));
      }
    }
    const targetNodes = runningElem.querySelectorAll(
      `[${TARGET_COUNTER_ATTR}]`,
    );

    for (const node of targetNodes) {
      node.setAttribute(TARGET_COUNTER_IN_RUNNING_ATTR, true);
    }

    const targetTextNodes = runningElem.querySelectorAll(
      `[${TARGET_TEXT_ATTR}]`,
    );

    for (const node of targetTextNodes) {
      node.setAttribute(TARGET_TEXT_IN_RUNNING_ATTR, true);
    }
  }

  finishLastPage(viewport: Vgen.Viewport) {
    this.finishedPageCount = viewport.contentContainer.childElementCount;
    this.finishedPagesStale = false;
    this.writeFinalPageValues(viewport.root, this.finishedPageCount);
  }

  /**
   * Write the values that finishLastPage() writes into a page laid out after
   * the last page has been finished, e.g. a page laid out again for a
   * target-counter() reference on it, which would otherwise keep the
   * placeholder values (Issue #2310). If the number of pages has changed
   * since then, write them into all pages, or, with `deferOtherPages`, only
   * into this page and leave the other pages to updateFinishedPages(), e.g.
   * while a sequence of pages is laid out again and the number of pages
   * changes with each of them.
   */
  finishPageAfterLastPage(
    viewport: Vgen.Viewport,
    pageContainer: Element,
    deferOtherPages = false,
  ) {
    if (this.finishedPageCount === null) {
      return;
    }
    const pages = viewport.contentContainer.childElementCount;
    if (pages !== this.finishedPageCount) {
      if (!deferOtherPages) {
        this.finishLastPage(viewport);
        return;
      }
      this.finishedPagesStale = true;
    }
    this.writeFinalPageValues(pageContainer, pages);
  }

  /**
   * Write the final values into all pages if the number of pages has changed
   * since finishLastPage(), e.g. after the pages deferred by
   * finishPageAfterLastPage() have been laid out.
   */
  updateFinishedPages(viewport: Vgen.Viewport) {
    if (
      this.finishedPageCount !== null &&
      (this.finishedPagesStale ||
        viewport.contentContainer.childElementCount !== this.finishedPageCount)
    ) {
      this.finishLastPage(viewport);
    }
  }

  /**
   * Write the number of pages into counter(pages), and the final values of
   * target-counter() and target-text() into running elements, in `root`.
   */
  private writeFinalPageValues(root: Element, pages: number) {
    const nodes = root.querySelectorAll(`[${PAGES_COUNTER_ATTR}]`);
    for (const node of nodes) {
      const key = node.getAttribute(PAGES_COUNTER_ATTR);
      const i = this.pagesCounterExprs.findIndex((o) => o.expr.key === key);
      Asserts.assert(i >= 0);
      updateGeneratedText(node, this.pagesCounterExprs[i].format([pages]));
    }

    const runningNodes = root.querySelectorAll(
      `[${TARGET_COUNTER_IN_RUNNING_ATTR}]`,
    );

    for (const node of runningNodes) {
      const key = node.getAttribute(TARGET_COUNTER_ATTR);
      const expr = this.targetCounterExprs.find((o) => o.expr.key === key);
      if (expr && expr.transformedId) {
        const arr = this.getTargetCounterValues(expr.transformedId, expr.name);
        if (arr) {
          updateGeneratedText(node, expr.format(arr.at(-1)));
        }
      }
    }

    const runningTextNodes = root.querySelectorAll(
      `[${TARGET_TEXT_IN_RUNNING_ATTR}]`,
    );

    for (const node of runningTextNodes) {
      const key = node.getAttribute(TARGET_TEXT_ATTR);
      const expr = this.targetTextExprs.find((o) => o.expr.key === key);
      if (expr && expr.transformedId) {
        const text = this.pageTextById[expr.transformedId];
        if (text) {
          updateGeneratedText(
            node,
            this.getTargetTextValue(
              expr.transformedId,
              text,
              expr.pseudoElement,
            ),
          );
        }
      }
    }
  }

  createLayoutConstraint(pageIndex: number): Layout.LayoutConstraint {
    return new LayoutConstraint(
      this,
      pageIndex,
      this.currentSpinePageOffset === null
        ? null
        : this.currentSpinePageOffset + pageIndex,
    );
  }

  /**
   * Apply the growth of preceding spine items to the recorded target pages:
   * a target whose spine item now starts later has moved later. Only the
   * growth that a recorded offset does not include yet is applied, since an
   * offset also counts pending pages (Issue #2308).
   */
  updateTargetSpinePageOffsets(
    getSpinePageOffset: (spineIndex: number) => number | null,
  ): void {
    const offsetsBySpine = new Map<number, number | null>();
    for (const [id, offset] of this.targetSpinePageOffsets) {
      const spineIndex = this.pageIndicesById[id]?.spineIndex;
      if (spineIndex === undefined) {
        continue;
      }
      if (!offsetsBySpine.has(spineIndex)) {
        offsetsBySpine.set(spineIndex, getSpinePageOffset(spineIndex));
      }
      const newOffset = offsetsBySpine.get(spineIndex);
      if (newOffset !== null && newOffset > offset) {
        this.targetSpinePageOffsets.set(id, newOffset);
        this.recordTargetMove(id, true);
      }
    }
  }

  /**
   * Set the index in the publication of the first page of the spine item
   * whose page is laid out next, or null if it is not known (e.g. a preceding
   * spine item is not laid out yet). Applies to the layout constraint of the
   * page and to finishPage.
   */
  setCurrentSpinePageOffset(offset: number | null): void {
    this.currentSpinePageOffset = offset;
  }

  /**
   * Compare a page with the page on which the target was laid out last. A
   * negative value means the page is earlier. The page indices in the
   * publication are compared when both are known, since the target also moves
   * when the page count of a preceding spine item changes (Issue #2308).
   */
  private compareWithTargetPage(
    id: string,
    pageIndex: number,
    pagePosition: number | null,
  ): number {
    const targetPageIndex = this.pageIndicesById[id].pageIndex;
    const targetSpinePageOffset = this.targetSpinePageOffsets.get(id);
    if (pagePosition !== null && targetSpinePageOffset !== undefined) {
      return pagePosition - (targetSpinePageOffset + targetPageIndex);
    }
    return pageIndex - targetPageIndex;
  }

  /**
   * Record that a target moved to a later or an earlier page. Moving a target
   * changes its references, which can move it back: once it has moved later,
   * it may move earlier only once more, then it is held so that it does not
   * go back and forth between pages forever (b0288a35, Issues #2306, #2308).
   * The layout constraint is not checked everywhere, e.g. not on an element
   * after a forced break in a table cell (Issue #722), so a held target can
   * still move earlier (Issue #2361).
   */
  private recordTargetMove(id: string, later: boolean): void {
    if (later) {
      this.targetsMovedLater.add(id);
    } else if (this.targetsHeldAtPage.has(id)) {
      this.targetsMovedDespiteHold.add(id);
    } else if (this.targetsMovedLater.has(id)) {
      this.targetsHeldAtPage.add(id);
    }
  }

  /**
   * Returns if a target moved to the page finished last, e.g. after it was
   * held on another page, and clears the flag. The references to the target
   * are to be resolved again even if the page has been processed
   * (Issue #2355). Not for a target that has moved earlier while held, which
   * would go back and forth between pages forever.
   */
  takeTargetMoved(): boolean {
    const moved = this.targetMovedToPage;
    this.targetMovedToPage = false;
    return moved;
  }

  /**
   * Returns if the target may be laid out on the page: not on a page earlier
   * than its last page once it is held (see recordTargetMove).
   */
  allowTargetLayout(
    id: string,
    pageIndex: number,
    pagePosition: number | null,
  ): boolean {
    return (
      !this.pageIndicesById[id] ||
      !this.targetsHeldAtPage.has(id) ||
      this.compareWithTargetPage(id, pageIndex, pagePosition) >= 0
    );
  }

  unresolveReferencesForTargets(targetIds: Iterable<string>): void {
    for (const id of targetIds) {
      this.unresolveReferences(id);
    }
  }

  private unresolveReferences(id: string): void {
    const resolvedRefs = this.resolvedReferences[id];
    if (!resolvedRefs) {
      return;
    }
    let unresolvedRefs = this.unresolvedReferences[id];
    if (!unresolvedRefs) {
      unresolvedRefs = this.unresolvedReferences[id] = [];
    }
    let ref: TargetCounterReference | undefined;
    while ((ref = resolvedRefs.shift())) {
      ref.unresolve();
      unresolvedRefs.push(ref);
    }
  }
}

export const PAGES_COUNTER_ATTR = "data-vivliostyle-pages-counter";
export const PAGE_COUNTER_ATTR = "data-vivliostyle-page-counter";
// Issue #1997: marks a counter(page) node rendered inside a named string, so
// it is patched from the assignment-page snapshot (not the running header's
// own page) when page numbers shift after cross-spine repagination.
export const NAMED_STRING_PAGE_COUNTER_ATTR =
  "data-vivliostyle-named-string-page-counter";
export const TARGET_COUNTER_ATTR = "data-vivliostyle-target-counter";
export const TARGET_TEXT_ATTR = "data-vivliostyle-target-text";

export const TARGET_COUNTER_IN_RUNNING_ATTR =
  "data-vivliostyle-target-counter-in-running";
export const TARGET_TEXT_IN_RUNNING_ATTR =
  "data-vivliostyle-target-text-in-running";

class LayoutConstraint implements Layout.LayoutConstraint {
  constructor(
    public readonly counterStore: CounterStore,
    public readonly pageIndex: number,
    public readonly pagePosition: number | null,
  ) {}

  allowLayout(nodeContext: Vtree.NodeContext): boolean {
    const id = this.getReferencedTargetId(nodeContext);
    return (
      !id ||
      this.counterStore.allowTargetLayout(id, this.pageIndex, this.pagePosition)
    );
  }

  private getReferencedTargetId(nodeContext: Vtree.NodeContext): string | null {
    if (!nodeContext || nodeContext.after) {
      return null;
    }
    const viewNode = nodeContext.viewNode;
    if (!viewNode || viewNode.nodeType !== 1) {
      return null;
    }
    // Only the first fragment of an element has this attribute.
    const id = (viewNode as Element).getAttribute("data-vivliostyle-id");
    if (!id) {
      return null;
    }
    if (
      this.counterStore.currentPage &&
      !this.counterStore.currentPage.isReferenceTarget(viewNode as Element, id)
    ) {
      return null;
    }
    if (
      !this.counterStore.resolvedReferences[id] &&
      !this.counterStore.unresolvedReferences[id]
    ) {
      return null;
    }
    return id;
  }
}
