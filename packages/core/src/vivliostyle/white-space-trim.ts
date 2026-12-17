/**
 * Copyright 2026 Vivliostyle Foundation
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
 * @fileoverview WhiteSpaceTrim - CSS white-space-trim property support.
 */
import * as Base from "./base";
import * as Css from "./css";
import * as Diff from "./diff";
import * as Display from "./display";
import * as LayoutHelper from "./layout-helper";
import * as Vtree from "./vtree";

/**
 * The white-space-trim property is not implemented by most browsers, so
 * Vivliostyle removes the white space from the generated view text itself.
 * The trimming is done before layout so that line breaking (including the
 * soft wrap opportunities) sees the trimmed text.
 */

type TrimKeywords = {
  before: boolean;
  after: boolean;
  inner: boolean;
};

type BoxKind = "inline" | "inlineAtomic" | "block" | "contents" | "none";

type ElementInfo = {
  kind: BoxKind;
  applies: boolean;
  blockContainer: boolean;
  trim: TrimKeywords;
  fragmentIndex: number;
  normalizedDisplay: string;
  browserDisplayResolved: boolean;
};

const elementInfos = new WeakMap<Element, ElementInfo>();

/**
 * Whether `discard-after` or `discard-inner` applies to some element
 * registered so far. Every element view is registered when it is created,
 * before the text after it is processed, so until then the white space at the
 * start of a text cannot be trimmed, and the checks are skipped without
 * reading computed styles. This matters because the UA stylesheet sets
 * `discard-before` on footnote calls and noterefs, which turns on the
 * trimming work in every document.
 */
let discardAfterInUse = false;
let discardInnerInUse = false;

/**
 * Whether the registered info of the element shows that the trim keyword does
 * not apply to it. Resolving the browser's display value in getElementInfo()
 * can only drop trim keywords, not add them, so the computed style read can be
 * skipped then.
 */
function isTrimKeywordRegisteredOff(
  element: Element,
  keyword: keyof TrimKeywords,
): boolean {
  const info = elementInfos.get(element);
  return !!info && !info.trim[keyword];
}

const NON_ATOMIC_INLINE_DISPLAY =
  /^(inline|ruby|ruby-base|ruby-text|ruby-base-container|ruby-text-container)$/;
const BLOCK_CONTAINER_DISPLAY =
  /^(block|inline-block|list-item|flow-root|table-cell|table-caption)$/;
const LEADING_DOCUMENT_WHITE_SPACE = /^[ \t\r\n\f]+/;
const TRAILING_DOCUMENT_WHITE_SPACE = /[ \t\r\n\f]+$/;
const COLLAPSIBLE_SPACE = /^[ \t]*$/;

const replacedTags: { [key: string]: boolean } = {
  ...Base.mediaTags,
  input: true,
  select: true,
  textarea: true,
  progress: true,
  meter: true,
  br: true,
  hr: true,
};

function isReplacedElement(element: Element): boolean {
  return !!replacedTags[element.localName];
}

function collectTrimTokens(value: Css.Val, tokens: Css.Ident[]): boolean {
  if (value instanceof Css.Ident) {
    tokens.push(value);
    return true;
  }
  if (value instanceof Css.SpaceList) {
    if (!value.values.length) {
      return false;
    }
    return value.values.every((child) => collectTrimTokens(child, tokens));
  }
  return false;
}

function parseValidTrimValue(
  value: Css.Val | null | undefined,
): TrimKeywords | null {
  if (!value) {
    return null;
  }
  const tokens: Css.Ident[] = [];
  if (!collectTrimTokens(value, tokens) || !tokens.length) {
    return null;
  }
  if (tokens.length === 1 && tokens[0].name.toLowerCase() === "none") {
    return { before: false, after: false, inner: false };
  }
  const trim = { before: false, after: false, inner: false };
  for (const token of tokens) {
    switch (token.name.toLowerCase()) {
      case "discard-before":
        if (trim.before) {
          return null;
        }
        trim.before = true;
        break;
      case "discard-after":
        if (trim.after) {
          return null;
        }
        trim.after = true;
        break;
      case "discard-inner":
        if (trim.inner) {
          return null;
        }
        trim.inner = true;
        break;
      default:
        return null;
    }
  }
  return trim;
}

/**
 * Validate a computed `white-space-trim` value and resolve `inherit`. Returns
 * the canonical keyword list, or null for `none` / invalid values. Since the
 * property is not inherited, `unset` and invalid values resolve to `none`.
 */
export function resolveWhiteSpaceTrim(
  value: Css.Val | null | undefined,
  inherited: string | null | undefined,
): string | null {
  if (!value) {
    return null;
  }
  if (Css.isDefaultingValue(value)) {
    return value.toString().trim().toLowerCase() === "inherit"
      ? (inherited ?? null)
      : null;
  }
  const trim = parseValidTrimValue(value);
  if (!trim) {
    return null;
  }
  const keywords: string[] = [];
  if (trim.before) {
    keywords.push("discard-before");
  }
  if (trim.after) {
    keywords.push("discard-after");
  }
  if (trim.inner) {
    keywords.push("discard-inner");
  }
  return keywords.length ? keywords.join(" ") : null;
}

function parseTrimString(value: string): TrimKeywords {
  const words = value.toLowerCase().split(/\s+/);
  return {
    before: words.includes("discard-before"),
    after: words.includes("discard-after"),
    inner: words.includes("discard-inner"),
  };
}

function isOutOfFlowForTrim(element: Element): boolean {
  if (LayoutHelper.isOutOfFlow(element)) {
    return true;
  }
  const float = (element as HTMLElement).style?.float;
  return !!float && float.trim().toLowerCase() !== "none";
}

const computedCollapseModes = new WeakMap<Element, Vtree.Whitespace | null>();

function whitespaceFromCollapseValue(value: string): Vtree.Whitespace | null {
  switch (value.trim().toLowerCase()) {
    case "collapse":
    case "discard":
      return Vtree.Whitespace.IGNORE;
    case "preserve-breaks":
      return Vtree.Whitespace.NEWLINE;
    case "preserve":
    case "preserve-spaces":
    case "break-spaces":
      return Vtree.Whitespace.PRESERVE;
    default:
      return null;
  }
}

/**
 * Resolve the collapsibility of white space from the browser's computed
 * white-space-collapse value, which also reflects an author declaration of
 * that property (e.g. `white-space-collapse: break-spaces`). Falls back to
 * Vivliostyle's own white-space mode when the browser does not support the
 * property.
 */
function getEffectiveWhitespaceMode(
  element: Element,
  fallback: Vtree.Whitespace,
): Vtree.Whitespace {
  let mode = computedCollapseModes.get(element);
  if (mode === undefined) {
    const window = element.ownerDocument?.defaultView;
    if (window) {
      mode = whitespaceFromCollapseValue(
        window
          .getComputedStyle(element)
          .getPropertyValue("white-space-collapse"),
      );
    } else {
      mode = null;
    }
    computedCollapseModes.set(element, mode);
  }
  return mode ?? fallback;
}

function getDisplayValue(
  element: Element,
  computedStyle?: { [key: string]: Css.Val },
): string {
  const display = computedStyle?.["display"];
  if (display) {
    return display.toString().trim().toLowerCase();
  }
  const inlineDisplay = (element as HTMLElement).style?.display;
  if (inlineDisplay) {
    return inlineDisplay.trim().toLowerCase();
  }
  const window = element.ownerDocument?.defaultView;
  return window ? window.getComputedStyle(element).display : "";
}

const DISPLAY_COMPONENT_KEYWORDS = new Set([
  "inline",
  "block",
  "run-in",
  "flow",
  "flow-root",
  "flex",
  "grid",
  "table",
  "ruby",
  "list-item",
]);

/**
 * Normalize a multi-keyword `display` value to the equivalent legacy display
 * keyword used by the classifier below. Unknown combinations are returned
 * unchanged so that they are not treated as block containers.
 */
function normalizeDisplayForTrim(display: string): string {
  const lower = display.trim().toLowerCase();
  const tokens = lower.split(/\s+/).filter(Boolean);
  if (tokens.length <= 1) {
    return tokens[0] === "flow" ? "block" : (tokens[0] ?? "");
  }
  if (!tokens.every((token) => DISPLAY_COMPONENT_KEYWORDS.has(token))) {
    return lower;
  }
  const inline = tokens.includes("inline");
  const listItem = tokens.includes("list-item");
  if (tokens.includes("run-in")) {
    return "run-in";
  }
  if (tokens.includes("ruby")) {
    return inline ? "ruby" : "block-ruby";
  }
  if (tokens.includes("flex")) {
    return inline ? "inline-flex" : "flex";
  }
  if (tokens.includes("grid")) {
    return inline ? "inline-grid" : "grid";
  }
  if (tokens.includes("table")) {
    return inline ? "inline-table" : "table";
  }
  if (tokens.includes("flow-root")) {
    return inline ? "inline-block" : "flow-root";
  }
  if (tokens.includes("flow") || listItem) {
    if (inline) {
      return "inline";
    }
    return listItem ? "list-item" : "block";
  }
  return lower;
}

function computeElementInfo(
  element: Element,
  display: string,
  trim: TrimKeywords,
  fragmentIndex: number,
  browserDisplayResolved = false,
): ElementInfo {
  display = normalizeDisplayForTrim(display);
  const replaced = isReplacedElement(element);
  let kind: BoxKind;
  if (display === "none") {
    kind = "none";
  } else if (display.split(/\s+/).includes("contents")) {
    kind = "contents";
  } else if (replaced) {
    kind = Display.isInlineLevel(display) ? "inlineAtomic" : "block";
  } else if (NON_ATOMIC_INLINE_DISPLAY.test(display)) {
    kind = "inline";
  } else if (Display.isInlineLevel(display)) {
    kind = "inlineAtomic";
  } else {
    kind = "block";
  }
  const inlineBox = !replaced && NON_ATOMIC_INLINE_DISPLAY.test(display);
  const blockContainer = !replaced && BLOCK_CONTAINER_DISPLAY.test(display);
  const applies = inlineBox || blockContainer;
  if (applies) {
    discardAfterInUse ||= trim.after;
    discardInnerInUse ||= trim.inner;
  }
  return {
    kind,
    applies,
    blockContainer,
    trim: applies ? trim : { before: false, after: false, inner: false },
    fragmentIndex,
    normalizedDisplay: display,
    browserDisplayResolved,
  };
}

function getBrowserDisplayValue(element: Element): string | null {
  if (!element.isConnected) {
    return null;
  }
  const window = element.ownerDocument?.defaultView;
  if (!window) {
    return null;
  }
  const display = window.getComputedStyle(element).display;
  return display ? display.trim().toLowerCase() : null;
}

export type InlineWhiteSpaceTrimUsage = "none" | "used" | "deferred";

const inlineTrimDeclarations = new WeakMap<
  Document,
  InlineWhiteSpaceTrimUsage
>();

function getStyleWhiteSpaceTrimUsage(style: string): InlineWhiteSpaceTrimUsage {
  if (!/white-space/i.test(style)) {
    return "none";
  }
  let deferred = false;
  for (const declaration of style.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon < 0) {
      continue;
    }
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const value = declaration.slice(colon + 1).toLowerCase();
    if (property === "white-space-trim") {
      if (value.includes("discard-") || value.includes("var(")) {
        return "used";
      }
    } else if (property === "white-space") {
      if (value.includes("discard-")) {
        return "used";
      }
      if (value.includes("var(")) {
        deferred = true;
      }
    }
  }
  return deferred ? "deferred" : "none";
}

/**
 * Whether the document has an inline style declaration that may require
 * white-space-trim processing. "deferred" means that a white-space var() may
 * resolve to a trim value later. The result is cached per document.
 */
export function getInlineWhiteSpaceTrimUsage(
  document: Document | null | undefined,
): InlineWhiteSpaceTrimUsage {
  if (!document) {
    return "none";
  }
  let result = inlineTrimDeclarations.get(document);
  if (result === undefined) {
    result = "none";
    for (const element of document.querySelectorAll("[style]")) {
      const style = element.getAttribute("style");
      if (!style) {
        continue;
      }
      const usage = getStyleWhiteSpaceTrimUsage(style);
      if (usage === "used") {
        result = "used";
        break;
      }
      if (usage === "deferred") {
        result = "deferred";
      }
    }
    inlineTrimDeclarations.set(document, result);
  }
  return result;
}

export function registerViewElement(
  element: Element,
  computedStyle: { [key: string]: Css.Val },
  fragmentIndex = 1,
  resolvedTrim?: string | null,
): void {
  const trim =
    resolvedTrim !== undefined
      ? resolvedTrim
      : resolveWhiteSpaceTrim(computedStyle["white-space-trim"], null);
  const info = computeElementInfo(
    element,
    getDisplayValue(element, computedStyle),
    parseTrimString(trim ?? ""),
    fragmentIndex,
  );
  elementInfos.set(element, info);
}

export function setViewElementFragmentIndex(
  element: Element,
  fragmentIndex: number,
): void {
  const info = elementInfos.get(element);
  if (info) {
    info.fragmentIndex = fragmentIndex;
  } else {
    const browserDisplay = getBrowserDisplayValue(element);
    const display = browserDisplay ?? getDisplayValue(element);
    const window = element.ownerDocument?.defaultView;
    const trim = window
      ? parseTrimString(
          window.getComputedStyle(element).getPropertyValue("white-space-trim"),
        )
      : { before: false, after: false, inner: false };
    elementInfos.set(
      element,
      computeElementInfo(
        element,
        display,
        trim,
        fragmentIndex,
        !!browserDisplay,
      ),
    );
  }
}

function getElementInfo(element: Element): ElementInfo {
  let info = elementInfos.get(element);
  if (!info) {
    const browserDisplay = getBrowserDisplayValue(element);
    const display = browserDisplay ?? getDisplayValue(element);
    const window = element.ownerDocument?.defaultView;
    const trim = window
      ? parseTrimString(
          window.getComputedStyle(element).getPropertyValue("white-space-trim"),
        )
      : { before: false, after: false, inner: false };
    info = computeElementInfo(element, display, trim, 1, !!browserDisplay);
    elementInfos.set(element, info);
  } else if (!info.browserDisplayResolved) {
    const browserDisplay = getBrowserDisplayValue(element);
    if (browserDisplay) {
      const normalizedBrowserDisplay = normalizeDisplayForTrim(browserDisplay);
      if (
        normalizedBrowserDisplay === info.normalizedDisplay ||
        (Display.isInlineLevel(info.normalizedDisplay) &&
          !Display.isInlineLevel(normalizedBrowserDisplay) &&
          normalizedBrowserDisplay !== "none" &&
          normalizedBrowserDisplay !== "contents")
      ) {
        info = computeElementInfo(
          element,
          browserDisplay,
          info.trim,
          info.fragmentIndex,
          true,
        );
        elementInfos.set(element, info);
      } else {
        info.browserDisplayResolved = true;
      }
    }
  }
  return info;
}

type ViewTextRecord = {
  scope: object;
  sourceNode: Node;
  changes: Diff.Change[];
  whitespace: Vtree.Whitespace;
  processedStart: number;
};

const viewTextRecords = new WeakMap<Text, ViewTextRecord>();

export function registerViewText(
  scope: object,
  viewNode: Text,
  sourceNode: Node,
  changes: Diff.Change[],
  whitespace: Vtree.Whitespace,
  processedStart: number,
): void {
  viewTextRecords.set(viewNode, {
    scope,
    sourceNode,
    changes,
    whitespace,
    processedStart,
  });
}

function getViewTextWhitespace(node: Text): Vtree.Whitespace {
  const record = viewTextRecords.get(node);
  const parent = node.parentElement;
  let fallback = record?.whitespace;
  if (fallback === undefined) {
    const window = node.ownerDocument?.defaultView;
    if (parent && window) {
      const value = window.getComputedStyle(parent).whiteSpace;
      fallback =
        Vtree.whitespaceFromPropertyValue(value) ?? Vtree.Whitespace.IGNORE;
    } else {
      fallback = Vtree.Whitespace.IGNORE;
    }
  }
  return parent ? getEffectiveWhitespaceMode(parent, fallback) : fallback;
}

type SourceTrimState = {
  leading: number;
  trailing: number;
  leadingDecided: boolean;
};

const sourceTrimStates = new WeakMap<object, WeakMap<Node, SourceTrimState>>();

function getSourceTrimState(scope: object, node: Node): SourceTrimState {
  let states = sourceTrimStates.get(scope);
  if (!states) {
    states = new WeakMap();
    sourceTrimStates.set(scope, states);
  }
  let state = states.get(node);
  if (!state) {
    state = { leading: 0, trailing: 0, leadingDecided: false };
    states.set(node, state);
  }
  return state;
}

function isDocumentWhiteSpace(text: string): boolean {
  return !/[^ \t\r\n\f]/.test(text);
}

function leadingWhiteSpaceLength(text: string): number {
  const match = text.match(LEADING_DOCUMENT_WHITE_SPACE);
  return match ? match[0].length : 0;
}

function trailingWhiteSpaceLength(text: string): number {
  const match = text.match(TRAILING_DOCUMENT_WHITE_SPACE);
  return match ? match[0].length : 0;
}

function isCollapsibleWhitespace(
  text: string,
  whitespace: Vtree.Whitespace,
): boolean {
  switch (whitespace) {
    case Vtree.Whitespace.IGNORE:
      return !/[^ \t\r\n\f]/.test(text);
    case Vtree.Whitespace.NEWLINE:
      return COLLAPSIBLE_SPACE.test(text);
    case Vtree.Whitespace.PRESERVE:
      return text.length === 0;
    default:
      return false;
  }
}

function trailingCollapsibleWhiteSpaceLength(
  text: string,
  whitespace: Vtree.Whitespace,
): number {
  switch (whitespace) {
    case Vtree.Whitespace.IGNORE: {
      const match = text.match(/[ \t\r\n\f]+$/);
      return match ? match[0].length : 0;
    }
    case Vtree.Whitespace.NEWLINE: {
      const match = text.match(/[ \t]+$/);
      return match ? match[0].length : 0;
    }
    case Vtree.Whitespace.PRESERVE:
      return 0;
    default:
      return 0;
  }
}

function trimViewTextData(viewNode: Text, start: number, end: number): void {
  const data = viewNode.data;
  const newData = data.slice(0, start) + data.slice(end);
  if (newData === data) {
    return;
  }
  // A preserved space may already be displayed as U+3000. Keep the
  // pre-transform text aligned for further trimming and target-text().
  if (Vtree.untransformedText.has(viewNode)) {
    const original = Vtree.getUntransformedText(viewNode);
    Vtree.untransformedText.set(
      viewNode,
      original.slice(0, start) + original.slice(end),
    );
  }
  Vtree.caseSources.get(viewNode)?.splice(start, end - start);
  viewNode.data = newData;
  const record = viewTextRecords.get(viewNode);
  if (!record) {
    return;
  }
  const processed = Diff.restoreNewText(record.changes);
  const newProcessed =
    processed.slice(0, record.processedStart + start) +
    processed.slice(record.processedStart + end);
  const state = getSourceTrimState(record.scope, record.sourceNode);
  const removedStart = record.processedStart + start;
  Vtree.caseSources.get(record.changes)?.splice(removedStart, end - start);
  const removedEnd = record.processedStart + end;
  if (removedStart === 0) {
    state.leading += end - start;
  } else if (removedEnd === processed.length) {
    state.trailing += end - start;
  }
  const newChanges = Diff.diffChars(
    record.sourceNode.textContent ?? "",
    newProcessed,
  );
  record.changes.length = 0;
  record.changes.push(...newChanges);
}

/** Remove `count` characters from the start of a view text node. */
function trimViewTextLeading(viewNode: Text, count: number): void {
  count = Math.min(count, viewNode.data.length);
  if (count > 0) {
    trimViewTextData(viewNode, 0, count);
  }
}

/** Remove `count` characters from the end of a view text node. */
function trimViewTextTrailing(viewNode: Text, count: number): void {
  count = Math.min(count, viewNode.data.length);
  if (count > 0) {
    trimViewTextData(
      viewNode,
      viewNode.data.length - count,
      viewNode.data.length,
    );
  }
}

type Segment =
  { kind: "view"; node: Text } | { kind: "current"; length: number };

function hasInnerTrimAncestor(viewParent: Element): boolean {
  if (!discardInnerInUse) {
    return false;
  }
  let element: Element | null = viewParent;
  while (element) {
    const info = getElementInfo(element);
    if (info.applies && info.trim.inner && info.fragmentIndex === 1) {
      return true;
    }
    if (info.kind === "contents" || info.kind === "inline") {
      element = element.parentElement;
      continue;
    }
    break;
  }
  return false;
}

/**
 * Trim the whitespace at the beginning of the text about to be inserted at the
 * end of `viewParent`. Returns the number of characters removed from the
 * beginning of `currentText`. The whitespace in preceding view text nodes may
 * also be trimmed.
 */
function trimLeadingWhiteSpace(
  viewParent: Element,
  currentWhitespace: Vtree.Whitespace,
  currentText: string,
): number {
  const currentLead = leadingWhiteSpaceLength(currentText);
  const innerTrim = hasInnerTrimAncestor(viewParent);
  const canDiscardAfter =
    discardAfterInUse &&
    currentLead > 0 &&
    currentWhitespace !== Vtree.Whitespace.PRESERVE;
  if (!innerTrim && !canDiscardAfter) {
    return 0;
  }

  const segments: Segment[] = [];
  let removedCurrent = 0;
  if (currentLead > 0) {
    segments.push({ kind: "current", length: currentLead });
  }

  const addViewSegment = (node: Text) => {
    if (!node.data) {
      return;
    }
    segments.push({ kind: "view", node });
  };

  const trimAllSegments = () => {
    for (const segment of segments) {
      if (segment.kind === "view") {
        trimViewTextLeading(segment.node, segment.node.data.length);
      } else {
        removedCurrent += segment.length;
      }
    }
    segments.length = 0;
  };

  const trimBlockLeadingSegments = () => {
    if (segments.length === 0) {
      return;
    }
    const ordered = segments.slice().reverse();
    let run = "";
    for (const segment of ordered) {
      if (segment.kind === "view") {
        run += segment.node.data;
      } else {
        run += currentText.slice(
          removedCurrent,
          removedCurrent + segment.length,
        );
      }
    }
    const lastNewline = run.lastIndexOf("\n");
    if (lastNewline < 0) {
      return;
    }
    let removeCount = lastNewline + 1;
    for (const segment of ordered) {
      if (removeCount <= 0) {
        break;
      }
      if (segment.kind === "view") {
        const take = Math.min(removeCount, segment.node.data.length);
        trimViewTextLeading(segment.node, take);
        removeCount -= take;
      } else {
        const take = Math.min(removeCount, segment.length);
        removedCurrent += take;
        segment.length -= take;
        removeCount -= take;
      }
    }
  };

  const isRunCollapsible = (): boolean => {
    for (const segment of segments) {
      if (segment.kind === "view") {
        if (
          !isCollapsibleWhitespace(
            Vtree.getUntransformedText(segment.node),
            getViewTextWhitespace(segment.node),
          )
        ) {
          return false;
        }
      } else {
        const text = currentText.slice(
          removedCurrent,
          removedCurrent + segment.length,
        );
        if (
          !isCollapsibleWhitespace(
            text,
            getEffectiveWhitespaceMode(viewParent, currentWhitespace),
          )
        ) {
          return false;
        }
      }
    }
    return true;
  };

  const walkPreviousSiblings = (
    container: Element,
    start: Node | null,
  ): boolean => {
    // Returns true when the start of the container's content is reached,
    // false when non-white-space content or a boundary stops the walk.
    let node = start;
    while (node) {
      if (node.nodeType === 3) {
        const textNode = node as Text;
        const data = Vtree.getUntransformedText(textNode);
        if (data.length === 0) {
          node = node.previousSibling;
          continue;
        }
        if (isDocumentWhiteSpace(data)) {
          addViewSegment(textNode);
          node = node.previousSibling;
          continue;
        }
        return false;
      }
      if (node.nodeType === 1) {
        const element = node as Element;
        if (isOutOfFlowForTrim(element)) {
          node = node.previousSibling;
          continue;
        }
        const info = getElementInfo(element);
        if (info.kind === "none") {
          node = node.previousSibling;
          continue;
        }
        if (info.kind === "contents") {
          if (!walkPreviousSiblings(element, element.lastChild)) {
            return false;
          }
          node = node.previousSibling;
          continue;
        }
        if (info.kind === "inline") {
          if (
            info.applies &&
            info.trim.after &&
            segments.length > 0 &&
            isRunCollapsible()
          ) {
            trimAllSegments();
          }
          if (!walkPreviousSiblings(element, element.lastChild)) {
            return false;
          }
          node = node.previousSibling;
          continue;
        }
        // Atomic inline or block-level box: it is not part of this inline
        // formatting context's white space run.
        if (info.kind === "inlineAtomic" && info.applies && info.trim.after) {
          if (segments.length > 0 && isRunCollapsible()) {
            trimAllSegments();
          }
          return false;
        }
        return false;
      }
      node = node.previousSibling;
    }
    return true;
  };

  let container: Element | null = viewParent;
  let node: Node | null = container.lastChild;
  while (container) {
    if (!walkPreviousSiblings(container, node)) {
      break;
    }
    const info = getElementInfo(container);
    if (info.kind === "contents") {
      // No box: continue with the parent formatting context.
    } else if (info.kind === "inline") {
      if (info.applies && info.trim.inner && info.fragmentIndex === 1) {
        trimAllSegments();
      }
    } else {
      if (info.blockContainer && info.trim.inner && info.fragmentIndex === 1) {
        trimBlockLeadingSegments();
      }
      break;
    }
    const parent = container.parentElement;
    if (!parent) {
      break;
    }
    node = container.previousSibling;
    container = parent;
  }
  return removedCurrent;
}

function trimInnerLeadingGeneratedContent(
  element: Element,
  blockRule: boolean,
): void {
  type Entry = { node: Text; length: number };
  const entries: Entry[] = [];
  let hitNonWhitespace = false;

  const walkLeading = (container: Element, start: Node | null): boolean => {
    let node = start;
    while (node) {
      if (node.nodeType === 3) {
        const textNode = node as Text;
        const data = Vtree.getUntransformedText(textNode);
        if (data.length === 0) {
          node = node.nextSibling;
          continue;
        }
        const length = leadingWhiteSpaceLength(data);
        if (length === 0) {
          hitNonWhitespace = true;
          return false;
        }
        entries.push({ node: textNode, length });
        if (length < data.length) {
          hitNonWhitespace = true;
          return false;
        }
        node = node.nextSibling;
        continue;
      }
      if (node.nodeType === 1) {
        const child = node as Element;
        if (isOutOfFlowForTrim(child)) {
          node = node.nextSibling;
          continue;
        }
        const childInfo = getElementInfo(child);
        if (childInfo.kind === "none") {
          node = node.nextSibling;
          continue;
        }
        if (childInfo.kind === "contents" || childInfo.kind === "inline") {
          if (!walkLeading(child, child.firstChild)) {
            return false;
          }
          node = node.nextSibling;
          continue;
        }
        hitNonWhitespace = true;
        return false;
      }
      node = node.nextSibling;
    }
    return true;
  };

  walkLeading(element, element.firstChild);
  if (!entries.length) {
    return;
  }
  if (!blockRule || !hitNonWhitespace) {
    for (const entry of entries) {
      trimViewTextLeading(entry.node, entry.length);
    }
    return;
  }
  let lastNewline = -1;
  let offset = 0;
  for (const entry of entries) {
    const newline = entry.node.data.lastIndexOf("\n", entry.length - 1);
    if (newline >= 0) {
      lastNewline = offset + newline;
    }
    offset += entry.length;
  }
  if (lastNewline < 0) {
    return;
  }
  let remaining = lastNewline + 1;
  for (const entry of entries) {
    const take = Math.min(remaining, entry.length);
    trimViewTextLeading(entry.node, take);
    remaining -= take;
    if (remaining <= 0) {
      break;
    }
  }
}

/**
 * Trim the leading and trailing white space of content inserted directly into
 * an element (for example `@footnote ::before` content or page-margin box
 * content), bypassing the normal text preprocessing and closing-element hooks.
 */
export function trimGeneratedContent(element: Element): void {
  const info = getElementInfo(element);
  if (!info.applies || !info.trim.inner || info.fragmentIndex !== 1) {
    return;
  }
  trimInnerLeadingGeneratedContent(element, info.blockContainer);
  trimAfterElement(element);
}

/**
 * Apply the white-space-trim rules for the text node being preprocessed.
 * `viewParent` is the element that the generated view text node will be
 * appended to.
 */
export function trimProcessedText(
  scope: object,
  sourceNode: Node,
  nodeContext: Vtree.NodeContext,
  text: string,
  viewParent: Element | null,
): string {
  if (
    !discardAfterInUse &&
    !discardInnerInUse &&
    !sourceTrimStates.get(scope)?.has(sourceNode)
  ) {
    // Nothing has been trimmed from this text yet, and nothing can be trimmed
    // from its start, which only discard-after and discard-inner do.
    return text;
  }
  const state = getSourceTrimState(scope, sourceNode);
  const total = text.length;
  const start = Math.min(state.leading, total);
  const end = Math.max(start, total - state.trailing);
  let result = text.slice(start, end);
  if (!state.leadingDecided && nodeContext.offsetInNode === 0 && viewParent) {
    state.leadingDecided = true;
    const removed = trimLeadingWhiteSpace(
      viewParent,
      nodeContext.whitespace,
      result,
    );
    if (removed > 0) {
      state.leading += removed;
      result = result.slice(removed);
    }
  }
  return result;
}

/**
 * Trim the collapsible white space before an element when it has
 * `white-space-trim: discard-before`.
 */
export function trimBeforeElement(element: Element): void {
  if (isTrimKeywordRegisteredOff(element, "before")) {
    return;
  }
  const info = getElementInfo(element);
  if (
    !info.applies ||
    !info.trim.before ||
    info.fragmentIndex !== 1 ||
    isOutOfFlowForTrim(element)
  ) {
    return;
  }
  const parent = element.parentElement;
  if (!parent) {
    return;
  }
  const walkTrailing = (container: Element, start: Node | null): boolean => {
    // Returns true when the start of the container's content is reached,
    // false when non-white-space content or a boundary stops the walk.
    let node = start;
    while (node) {
      if (node.nodeType === 3) {
        const textNode = node as Text;
        const data = Vtree.getUntransformedText(textNode);
        if (data.length === 0) {
          node = node.previousSibling;
          continue;
        }
        const count = trailingCollapsibleWhiteSpaceLength(
          data,
          getViewTextWhitespace(textNode),
        );
        if (count > 0) {
          trimViewTextTrailing(textNode, count);
        }
        if (textNode.data.length === 0) {
          node = node.previousSibling;
          continue;
        }
        return false;
      }
      if (node.nodeType === 1) {
        const child = node as Element;
        if (isOutOfFlowForTrim(child)) {
          node = node.previousSibling;
          continue;
        }
        const childInfo = getElementInfo(child);
        if (childInfo.kind === "none") {
          node = node.previousSibling;
          continue;
        }
        if (childInfo.kind === "contents" || childInfo.kind === "inline") {
          if (!walkTrailing(child, child.lastChild)) {
            return false;
          }
          node = node.previousSibling;
          continue;
        }
        return false;
      }
      node = node.previousSibling;
    }
    return true;
  };

  let container: Element | null = parent;
  let node: Node | null = element.previousSibling;
  while (container) {
    if (!walkTrailing(container, node)) {
      break;
    }
    const containerInfo = getElementInfo(container);
    if (containerInfo.kind !== "inline" && containerInfo.kind !== "contents") {
      break;
    }
    const parentElement = container.parentElement;
    if (!parentElement) {
      break;
    }
    node = container.previousSibling;
    container = parentElement;
  }
}

/**
 * Trim the white space at the end of an element when it has
 * `white-space-trim: discard-inner`.
 */
export function trimAfterElement(element: Element): void {
  if (isTrimKeywordRegisteredOff(element, "inner")) {
    return;
  }
  const info = getElementInfo(element);
  if (!info.applies || !info.trim.inner) {
    return;
  }
  const blockRule = info.blockContainer;

  type Entry = { node: Text; length: number };
  const entries: Entry[] = [];
  let hitNonWhitespace = false;

  const walkTrailing = (container: Element, start: Node | null): boolean => {
    let node = start;
    while (node) {
      if (node.nodeType === 3) {
        const textNode = node as Text;
        const data = Vtree.getUntransformedText(textNode);
        if (data.length === 0) {
          node = node.previousSibling;
          continue;
        }
        const length = trailingWhiteSpaceLength(data);
        if (length === 0) {
          hitNonWhitespace = true;
          return false;
        }
        entries.push({ node: textNode, length });
        if (length < data.length) {
          hitNonWhitespace = true;
          return false;
        }
        node = node.previousSibling;
        continue;
      }
      if (node.nodeType === 1) {
        const child = node as Element;
        if (isOutOfFlowForTrim(child)) {
          node = node.previousSibling;
          continue;
        }
        const childInfo = getElementInfo(child);
        if (childInfo.kind === "none") {
          node = node.previousSibling;
          continue;
        }
        if (childInfo.kind === "contents" || childInfo.kind === "inline") {
          if (!walkTrailing(child, child.lastChild)) {
            return false;
          }
          node = node.previousSibling;
          continue;
        }
        hitNonWhitespace = true;
        return false;
      }
      node = node.previousSibling;
    }
    return true;
  };

  walkTrailing(element, element.lastChild);
  if (entries.length === 0) {
    return;
  }
  if (!blockRule || !hitNonWhitespace) {
    // Inline boxes discard all white space at the end, and a block container
    // containing only white space discards all of it.
    for (const entry of entries) {
      trimViewTextTrailing(entry.node, entry.length);
    }
    return;
  }
  // For block containers, discard from the first segment break after the
  // last non-white-space character.
  const ordered = entries.slice().reverse();
  let foundNewline = false;
  let trimCount = 0;
  for (const entry of ordered) {
    const data = entry.node.data;
    const suffixStart = data.length - entry.length;
    const newline = data.indexOf("\n", suffixStart);
    if (!foundNewline && newline >= 0) {
      foundNewline = true;
      trimCount = data.length - newline;
    } else if (foundNewline) {
      trimCount += entry.length;
    }
  }
  if (!foundNewline) {
    return;
  }
  let remaining = trimCount;
  for (let i = ordered.length - 1; i >= 0 && remaining > 0; i--) {
    const entry = ordered[i];
    const take = Math.min(remaining, entry.length);
    trimViewTextTrailing(entry.node, take);
    remaining -= take;
  }
}
