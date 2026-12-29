/**
 * Copyright 2013 Google, Inc.
 * Copyright 2015 Daishinsha Inc.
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
 * @fileoverview Vtree - Basic view tree data structures and support utilities.
 */
import * as Base from "./base";
import * as Break from "./break";
import * as Constants from "./constants";
import * as Css from "./css";
import * as CssLogicalUtil from "./css-logical-util";
import * as CssProp from "./css-prop";
import * as Diff from "./diff";
import * as Exprs from "./exprs";
import type { FirstLetterOptions } from "./first-letter";
import * as GeometryUtil from "./geometry-util";
import * as TaskUtil from "./task-util";
import { assert } from "./asserts";
import {
  CssStyler,
  PageFloats,
  PseudoElement,
  Selectors,
  Vtree,
  XmlDoc,
} from "./types";

export const delayedProps = {
  transform: true,
  "transform-origin": true,
  translate: true,
  rotate: true,
  scale: true,
};

export const delayedPropsIfRelativePositioned = {
  top: true,
  bottom: true,
  left: true,
  right: true,
};

/**
 * Move a float with `position: relative`, which Column.layoutFloat() placed
 * with `position: absolute`, by its specified offsets. (Issue #2613)
 */
function shiftRelativePositionedFloat(
  target: Element,
  offsets: { [name: string]: string },
  clientLayout: ClientLayout,
): void {
  if (!target.parentElement) {
    return; // removed, e.g., because it did not fit in the page
  }
  const isAuto = (value: string) => !value || /^auto$/i.test(value);
  const { direction } = clientLayout.getElementComputedStyle(
    target.parentElement,
  );
  for (const [start, end] of [
    ["left", "right"],
    ["top", "bottom"],
  ]) {
    // If both are specified, `top` wins, and `left` or `right` depending on
    // the direction of the containing block
    const [winner, other] =
      start === "left" && direction === "rtl" ? [end, start] : [start, end];
    const specified = isAuto(offsets[winner]) ? other : winner;
    const offset = offsets[specified];
    if (isAuto(offset) || offset === "0") {
      continue;
    }
    const placed = isAuto(Base.getCSSProperty(target, start)) ? end : start;
    const position = Base.getCSSProperty(target, placed);
    const sign = specified === placed ? "+" : "-";
    Base.setCSSProperty(target, placed, `calc(${position} ${sign} ${offset})`);
  }
}

export class DelayedItem {
  constructor(
    public target: Element,
    public name: string,
    public value: Css.Val,
  ) {}
}

export type PageHyperlinkEvent = {
  type: string;
  target;
  currentTarget;
  anchorElement: Element;
  href: string;
};

export type Trigger = {
  observer: string;
  event: string;
  action: string;
  ref: string;
};

export const actions = {
  show: function (obj) {
    obj.style.visibility = "visible";
  },
  hide: function (obj) {
    obj.style.visibility = "hidden";
  },
  play: function (obj) {
    obj.currentTime = 0;
    obj.play();
  },
  pause: function (obj) {
    obj.pause();
  },
  resume: function (obj) {
    obj.play();
  },
  mute: function (obj) {
    obj.muted = true;
  },
  unmute: function (obj) {
    obj.muted = false;
  },
};

export function makeListener(
  refs: Element[],
  action: string,
): EventListener | null {
  const actionFn = actions[action];
  if (actionFn) {
    return () => {
      for (let k = 0; k < refs.length; k++) {
        try {
          actionFn(refs[k]);
        } catch {}
      }
    };
  }
  return null;
}

export class Page extends Base.SimpleEventTarget {
  private static AUTO_PAGE_WIDTH_ATTRIBUTE: string =
    "data-vivliostyle-auto-page-width";
  private static AUTO_PAGE_HEIGHT_ATTRIBUTE: string =
    "data-vivliostyle-auto-page-height";
  pageAreaElement: HTMLElement | null = null;
  delayedItems: DelayedItem[] = [];
  hrefHandler: (e: Event) => void;
  elementsById: { [key: string]: Element[] } = {};
  // The IDs that each element was registered with, and whether references can
  // target it by them
  private registeredIds = new WeakMap<Element, Map<string, boolean>>();
  private firstLetterOptions = new WeakMap<Element, FirstLetterOptions>();
  dimensions: { width: number; height: number } = { width: 0, height: 0 };
  isFirstPage: boolean = false;
  isLastPage: boolean = false;
  isBlankPage: boolean = false;
  isAutoPageWidth: boolean = true;
  isAutoPageHeight: boolean = true;
  spineIndex: number = 0;
  position: LayoutPosition | null = null;
  offset: number = -1;
  side: Constants.PageSide | null = null;
  fetchers: TaskUtil.Fetcher<{}>[] = [];
  marginBoxes: {
    top: { [key: string]: Container };
    bottom: { [key: string]: Container };
    left: { [key: string]: Container };
    right: { [key: string]: Container };
  } = { top: {}, bottom: {}, left: {}, right: {} };
  pageFloatLayoutContext: PageFloats.AttachedPageFloatLayoutContext | null =
    null;
  pageType: string | null = null;
  // Source elements of the SVG in elements with `display: none` on this page
  // (see ViewFactory.createHiddenSVG())
  hiddenSVGs = new Set<Element>();

  constructor(
    public readonly container: HTMLElement,
    public readonly bleedBox: HTMLElement,
  ) {
    super();
    this.hrefHandler = (e: Event) => {
      const anchorElement = e.currentTarget as Element;
      const href =
        anchorElement.getAttribute("href") ||
        anchorElement.getAttributeNS(Base.NS.XLINK, "href");
      if (href) {
        const evt = {
          type: "hyperlink",
          target: null,
          currentTarget: null,
          anchorElement,
          href,
          preventDefault() {
            e.preventDefault();
          },
        };
        this.dispatchEvent(evt);
      }
    };
  }

  setAutoPageWidth(isAuto: boolean) {
    this.isAutoPageWidth = isAuto;
    if (isAuto) {
      this.container.setAttribute(Page.AUTO_PAGE_WIDTH_ATTRIBUTE, "true");
    } else {
      this.container.removeAttribute(Page.AUTO_PAGE_WIDTH_ATTRIBUTE);
    }
  }

  setAutoPageHeight(isAuto: boolean) {
    this.isAutoPageHeight = isAuto;
    if (isAuto) {
      this.container.setAttribute(Page.AUTO_PAGE_HEIGHT_ATTRIBUTE, "true");
    } else {
      this.container.removeAttribute(Page.AUTO_PAGE_HEIGHT_ATTRIBUTE);
    }
  }

  /**
   * @param firstLetterOptions The properties of the source element that the
   *     first-letter text of its content depends on. The view element can be
   *     laid out away from the ancestors that they are inherited from, e.g.
   *     as a page float or a footnote.
   */
  registerElementWithId(
    element: Element,
    id: string,
    isReferenceTarget = true,
    firstLetterOptions: FirstLetterOptions | null = null,
  ) {
    const arr = this.elementsById[id];
    if (!arr) {
      this.elementsById[id] = [element];
    } else {
      arr.push(element);
    }
    let ids = this.registeredIds.get(element);
    if (!ids) {
      ids = new Map();
      this.registeredIds.set(element, ids);
    }
    ids.set(id, isReferenceTarget && ids.get(id) !== false);
    if (firstLetterOptions) {
      this.firstLetterOptions.set(element, firstLetterOptions);
    }
  }

  /**
   * Copy an element that was generated for this or another page, with its links,
   * the registration of its elements with IDs, and the styles that are not
   * applied until the end of the page.
   */
  copyElement(element: Element, originalPage: Page): Element {
    const copy = element.cloneNode(true) as Element;
    const originals = [element, ...element.querySelectorAll("*")];
    const copies = [copy, ...copy.querySelectorAll("*")];
    originals.forEach((original, i) => {
      originalPage.registeredIds
        .get(original)
        ?.forEach((isReferenceTarget, id) => {
          this.registerElementWithId(
            copies[i],
            id,
            isReferenceTarget,
            originalPage.firstLetterOptions.get(original),
          );
        });
      if (original.localName === "a") {
        copies[i].addEventListener("click", this.hrefHandler, false);
      }
    });
    if (originalPage === this) {
      for (const { target, name, value } of [...this.delayedItems]) {
        const i = originals.indexOf(target);
        if (i >= 0) {
          this.delayedItems.push(new DelayedItem(copies[i], name, value));
        }
      }
    }
    return copy;
  }

  isReferenceTarget(element: Element, id: string): boolean {
    return this.registeredIds.get(element)?.get(id) !== false;
  }

  /**
   * Returns the properties for the first-letter text that the element was
   * registered with, or an empty object if it was registered without them.
   */
  getFirstLetterOptions(element: Element): FirstLetterOptions {
    return this.firstLetterOptions.get(element) ?? {};
  }

  /**
   * The elements with the ID on this page that references can target. While
   * the page is laid out, elements removed from it, e.g. a page float moved
   * to the next page, are left out: references after them must not take
   * this page for theirs. (Issue #2323)
   */
  getReferenceTargets(id: string): Element[] {
    return (this.elementsById[id] || []).filter(
      (element) =>
        this.isReferenceTarget(element, id) && this.container.contains(element),
    );
  }

  finish(triggers: Trigger[], clientLayout: ClientLayout): void {
    // Remove ID of elements which eventually did not fit in the page
    // (Some nodes may have been removed after registration if they did not fit
    // in the page)
    Object.keys(this.elementsById).forEach((id) => {
      const elems = this.elementsById[id];
      for (let i = 0; i < elems.length;) {
        if (this.container.contains(elems[i])) {
          i++;
        } else {
          elems.splice(i, 1);
        }
      }
      if (elems.length === 0) {
        delete this.elementsById[id];
      }
    });
    const list = this.delayedItems;
    const floatOffsets = new Map<Element, { [name: string]: string }>();
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (
        item.target === this.container &&
        item.name === "transform" &&
        !this.isAutoPageWidth &&
        !this.isAutoPageHeight
      ) {
        // When fixed page size is specified, cancel the transform property
        // set at OPFView.makePage() for the specified viewport size
        // (e.g. `<meta name="viewport" content="width=1307, height=1920"/>`)
        // to avoid wrong page resizing.
        continue;
      }
      if (
        delayedPropsIfRelativePositioned[item.name] &&
        item.target.hasAttribute("data-viv-float")
      ) {
        const offsets = floatOffsets.get(item.target) ?? {};
        offsets[item.name] = item.value.toString();
        floatOffsets.set(item.target, offsets);
        continue;
      }
      Base.setCSSProperty(item.target, item.name, item.value.toString());
    }
    floatOffsets.forEach((offsets, target) => {
      shiftRelativePositionedFloat(target, offsets, clientLayout);
    });

    // use size of the container of the PageMasterInstance
    const rect = clientLayout.getElementClientRect(this.container);
    this.dimensions.width = rect.width;
    this.dimensions.height = rect.height;
    for (let i = 0; i < triggers.length; i++) {
      const trigger = triggers[i];
      const refs = this.elementsById[trigger.ref];
      const observers = this.elementsById[trigger.observer];
      if (refs && observers) {
        const listener = makeListener(refs, trigger.action);
        if (listener) {
          for (let k = 0; k < observers.length; k++) {
            observers[k].addEventListener(trigger.event, listener, false);
          }
        }
      }
    }
  }
}

export type Spread = {
  left: Page | null;
  right: Page | null;
};

export const Whitespace = Vtree.Whitespace;
export type Whitespace = Vtree.Whitespace; // eslint-disable-line no-redeclare

/**
 * Resolves Whitespace value from a value of 'white-space' property
 * @param whitespace The value of 'white-space' property
 */
export function whitespaceFromPropertyValue(
  whitespace: string,
): Whitespace | null {
  switch (whitespace.trim().toLowerCase()) {
    case "normal":
    case "nowrap":
      return Whitespace.IGNORE;
    case "pre-line":
      return Whitespace.NEWLINE;
    case "pre":
    case "pre-wrap":
    case "break-spaces":
      return Whitespace.PRESERVE;
    default:
      return null;
  }
}

/**
 * Resolves Whitespace value from a value of 'white-space-collapse' property.
 * @param collapse The value of 'white-space-collapse' property
 */
export function whitespaceFromCollapseValue(
  collapse: string,
): Whitespace | null {
  switch (collapse.trim().toLowerCase()) {
    case "collapse":
    case "discard":
      return Whitespace.IGNORE;
    case "preserve-breaks":
      return Whitespace.NEWLINE;
    case "preserve":
    case "preserve-spaces":
    case "break-spaces":
      return Whitespace.PRESERVE;
    default:
      return null;
  }
}

/**
 * Whether a value of the 'white-space-collapse' property preserves the line
 * breaks in the text as forced line breaks.
 * @param collapse The value of 'white-space-collapse' property
 */
export function preservesLineBreaks(collapse: string): boolean {
  return ["preserve", "preserve-breaks", "break-spaces"].includes(
    collapse.trim().toLowerCase(),
  );
}

/**
 * Resolves a legacy `white-space` shorthand keyword from the values of its
 * `white-space-collapse` and `text-wrap-mode` longhands. Returns null when the
 * combination has no legacy keyword (for example, `preserve-breaks nowrap`).
 */
export function legacyWhiteSpaceValue(
  collapseValue: string,
  wrapValue: string,
): string | null {
  const collapse = collapseValue.trim().toLowerCase();
  const wrap = wrapValue.trim().toLowerCase();
  if (
    collapse === wrap &&
    /^(initial|inherit|unset|revert|revert-layer|revert-rule)$/.test(collapse)
  ) {
    return collapse;
  }
  switch (collapse) {
    case "collapse":
      if (wrap === "wrap") {
        return "normal";
      }
      if (wrap === "nowrap") {
        return "nowrap";
      }
      break;
    case "preserve":
      if (wrap === "wrap") {
        return "pre-wrap";
      }
      if (wrap === "nowrap") {
        return "pre";
      }
      break;
    case "preserve-breaks":
      if (wrap === "wrap") {
        return "pre-line";
      }
      break;
    case "break-spaces":
      if (wrap === "wrap") {
        return "break-spaces";
      }
      break;
  }
  return null;
}

export function canIgnore(node: Node | null, whitespace?: Whitespace): boolean {
  if (!node || node.nodeType === Node.COMMENT_NODE) {
    return true;
  }
  if (node.nodeType == 1) {
    return false;
  }
  return canIgnoreText(node.textContent, whitespace);
}

export function canIgnoreText(text: string, whitespace?: Whitespace): boolean {
  switch (whitespace) {
    case Whitespace.PRESERVE:
      return text.length == 0;
    case Whitespace.NEWLINE:
      return !!text.match(/^[ \t]*$/);
    case Whitespace.IGNORE:
    default:
      return !!text.match(/^[ \t\r\n\f]*$/);
  }
}

/**
 * The text written at the end of a view text node where a line is broken
 * across pages or columns (the hyphenate character of a hyphenated word), and
 * the source text it replaces (a soft hyphen).
 */
const breakInsertedTexts = new WeakMap<
  Text,
  { inserted: string; replaced: string }
>();

/**
 * Record the text written at the end of a view text node at a break.
 */
export function setBreakInsertedText(
  textNode: Text,
  inserted: string,
  replaced: string,
): void {
  if (inserted || replaced) {
    breakInsertedTexts.set(textNode, { inserted, replaced });
  } else {
    breakInsertedTexts.delete(textNode);
  }
}

// Preserve the text before width conversion for target-text(), including
// when the spacing polyfill splits it or a page break truncates it.
// Only nodes with special case mappings need this extra map. Each view
// code unit carries its source string (empty for expansion continuations).
export const caseSources = new WeakMap<Diff.Change[] | Text, string[]>();

/** Split a processed offset into the source offset of the character it falls
 * in and the code units of that character's expansion before it. */
export function sourceCaseOffset(
  mapping: string[],
  processedOffset: number,
): [number, number] {
  let start = processedOffset;
  while (start > 0 && mapping[start] === "") start--;
  return [mapping.slice(0, start).join("").length, processedOffset - start];
}

/** Translate a source boundary into the rebuilt run, including all
 * continuation code units of the last consumed character, then move into
 * the expansion of the next character by `partial` code units if it still
 * has as many. */
export function processedCaseOffset(
  mapping: string[],
  sourceOffset: number,
  partial = 0,
): number {
  let processed = 0;
  while (
    processed < mapping.length &&
    (sourceOffset > 0 || !mapping[processed])
  ) {
    sourceOffset -= mapping[processed++].length;
  }
  while (partial-- > 0 && mapping[processed + 1] === "") processed++;
  return processed;
}

export const untransformedText = new WeakMap<Text, string>();

// Width conversion preserves UTF-16 offsets, including after truncation.
export function getUntransformedText(node: Text): string {
  return untransformedText.get(node)?.slice(0, node.length) ?? node.data;
}

// The text nodes split from a tracked text node, in order, shared by them
const trackedSplitTexts = new WeakMap<Text, Text[]>();

/**
 * Keep track of the text nodes split from the text node, for
 * `restoreSplitText()`, until `untrackSplitText()` is called.
 * @return false if it is already tracked
 */
export function trackSplitText(node: Text): boolean {
  if (trackedSplitTexts.has(node)) {
    return false;
  }
  trackedSplitTexts.set(node, [node]);
  return true;
}

/** Release the text nodes, some of which may have been removed. */
export function untrackSplitText(node: Text): void {
  for (const text of trackedSplitTexts.get(node) ?? []) {
    trackedSplitTexts.delete(text);
  }
}

/** Record that a text node was split into the nodes, which start with it. */
export function setSplitTexts(nodes: Text[]): void {
  const tracked = trackedSplitTexts.get(nodes[0]);
  if (!tracked) {
    return;
  }
  tracked.splice(tracked.indexOf(nodes[0]), 1, ...nodes);
  for (const node of nodes) {
    trackedSplitTexts.set(node, tracked);
  }
}

/**
 * Undo what the text polyfill did to the text node: take it out of the
 * elements (`viv-*`) wrapping it in the parent, and put back the text split
 * from it while it is tracked. White space trimmed since then is not restored.
 */
export function restoreSplitText(node: Text, parent: Node | null): void {
  let outer: ChildNode = node;
  while (
    outer.parentElement &&
    outer.parentElement !== parent &&
    outer.parentElement.localName.startsWith("viv-")
  ) {
    outer = outer.parentElement;
  }
  if (outer !== node && outer.parentNode === parent) {
    outer.replaceWith(node);
  }

  const tracked = trackedSplitTexts.get(node);
  const following = tracked?.splice(tracked.indexOf(node) + 1);
  if (!following?.length) {
    return;
  }
  const nodes = [node, ...following];
  const data = nodes.map((text) => text.data).join("");
  if (untransformedText.has(node)) {
    untransformedText.set(node, nodes.map(getUntransformedText).join(""));
  }
  if (caseSources.has(node)) {
    caseSources.set(
      node,
      nodes.flatMap((text) => caseSources.get(text).slice(0, text.length)),
    );
  }
  node.data = data;
  for (const text of following) {
    trackedSplitTexts.delete(text);
    text.remove();
  }
}

/**
 * The source text of a view text node, without the text written at a break
 * (Issue #2329).
 */
export function getSourceText(textNode: Text): string {
  const data = textNode.data;
  const record = breakInsertedTexts.get(textNode);
  const source = caseSources.get(textNode);
  const original = getUntransformedText(textNode);
  const prefix = (end: number) =>
    source ? source.slice(0, end).join("") : original.slice(0, end);
  if (!record || !data.endsWith(record.inserted)) {
    return source ? prefix(data.length) : original;
  }
  return prefix(data.length - record.inserted.length) + record.replaced;
}

export class Flow {
  forcedBreakOffsets = [] as number[];

  constructor(
    public readonly flowName: string,
    public readonly parentFlowName: string | null,
    public readonly formattingContext: FormattingContext,
  ) {}
}

export class FlowChunk {
  startPage: number = -1;

  constructor(
    public flowName: string,
    public element: Element,
    public startOffset: number,
    public priority: number,
    public linger: number,
    public exclusive: boolean,
    public repeated: boolean,
    public last: boolean,
    public breakBefore: string | null,
  ) {}

  isBetter(other: FlowChunk): boolean {
    if (!this.exclusive) {
      return false;
    }
    if (!other.exclusive) {
      return true;
    }
    if (this.priority > other.priority) {
      return true;
    }
    return this.last;
  }
}

export type ClientRect = Vtree.ClientRect;

export function clientrectIncreasingTop(
  r1: ClientRect,
  r2: ClientRect,
): number {
  return r1.top - r2.top;
}

export function clientrectDecreasingRight(
  r1: ClientRect,
  r2: ClientRect,
): number {
  return r2.right - r1.right;
}

/**
 * Interface to read the position assigned to the elements and ranges by the
 * browser.
 */
export type ClientLayout = Vtree.ClientLayout;

/**
 * Styling, creating a single node's view, etc.
 */
export type LayoutContext = Vtree.LayoutContext;

/**
 * Formatting context.
 */
export type FormattingContext = Vtree.FormattingContext;

export type NodePositionStep = Vtree.NodePositionStep;
export type RootNodePositionStep = Vtree.RootNodePositionStep;

export function isSameNodePositionStep(
  nps1: NodePositionStep | null,
  nps2: NodePositionStep | null,
): boolean {
  if (nps1 === nps2) {
    return true;
  }
  if (!nps1 || !nps2) {
    return false;
  }
  return (
    (nps1.node === nps2.node ||
      // Fix for issue #869
      (!!nps1.shadowContext &&
        !!nps2.shadowContext &&
        nps1.shadowType === Vtree.ShadowType.ROOTLESS &&
        nps2.shadowType === Vtree.ShadowType.ROOTLESS &&
        (nps1.node as Element)?.outerHTML ===
          (nps2.node as Element)?.outerHTML)) &&
    nps1.shadowType === nps2.shadowType &&
    isSameShadowContext(nps1.shadowContext, nps2.shadowContext) &&
    isSameShadowContext(nps1.nodeShadow, nps2.nodeShadow) &&
    isSameNodePositionStep(nps1.shadowSibling, nps2.shadowSibling)
  );
}

export type NodePosition = Vtree.NodePosition;

export function isSameNodePosition(
  np1: NodePosition | null,
  np2: NodePosition | null,
): boolean {
  if (np1 === np2) {
    return true;
  }
  if (!np1 || !np2) {
    return false;
  }
  if (
    np1.offsetInNode !== np2.offsetInNode ||
    np1.processedOffset !== np2.processedOffset ||
    np1.floatPseudoName !== np2.floatPseudoName ||
    np1.after !== np2.after ||
    np1.steps.length !== np2.steps.length
  ) {
    return false;
  }
  for (let i = 0; i < np1.steps.length; i++) {
    if (!isSameNodePositionStep(np1.steps[i], np2.steps[i])) {
      return false;
    }
  }
  return true;
}

export function newNodePositionFromNode(node: Node): NodePosition {
  const step: RootNodePositionStep = {
    node,
    shadowType: ShadowType.NONE,
    shadowContext: null,
    nodeShadow: null,
    shadowSibling: null,
    formattingContext: null,
    fragmentIndex: 0,
    fragmentedBlockSize: null,
  };
  return {
    steps: [step],
    offsetInNode: 0,
    after: false,
    preprocessedTextContent: null,
  };
}

export function newNodePositionFromNodeContext(
  nodeContext: Vtree.NodeContext,
  initialFragmentIndex: number | null,
): NodePosition {
  const step: RootNodePositionStep = {
    node: nodeContext.sourceNode,
    shadowType: ShadowType.NONE,
    shadowContext: nodeContext.shadowContext,
    nodeShadow: null,
    shadowSibling: null,
    formattingContext: nodeContext.formattingContext,
    fragmentIndex:
      initialFragmentIndex != null
        ? initialFragmentIndex
        : nodeContext.fragmentIndex,
    fragmentedBlockSize: nodeContext.fragmentedBlockSize,
  };
  return {
    steps: [step],
    offsetInNode: 0,
    after: false,
    preprocessedTextContent: nodeContext.preprocessedTextContent,
  };
}

export function makeNodeContextFromNodePositionStep(
  step: NodePositionStep,
  parent: Vtree.NodeContext,
): NodeContext {
  const parentContext = parent as NodeContext;
  const nodeContext = new NodeContext(
    step.node,
    parentContext,
    0,
    step.formattingContext ?? parentContext.formattingContext,
  );
  nodeContext.blockContainer = blockContainerForChildrenOf(parentContext);
  applyNodePositionStep(nodeContext, step);
  nodeContext.shadowSibling = step.shadowSibling
    ? makeNodeContextFromNodePositionStep(step.shadowSibling, parent.copy())
    : null;
  return nodeContext;
}

export function makeRootNodeContextFromNodePositionStep(
  step: RootNodePositionStep,
  flowRootFormattingContext: FormattingContext,
): NodeContext {
  const nodeContext = new NodeContext(
    step.node,
    null,
    0,
    step.formattingContext ?? flowRootFormattingContext,
  );
  applyNodePositionStep(nodeContext, step);
  nodeContext.shadowSibling = step.shadowSibling;
  return nodeContext;
}

function applyNodePositionStep(
  nodeContext: NodeContext,
  step: NodePositionStep,
): void {
  nodeContext.shadowType = step.shadowType;
  nodeContext.shadowContext = step.shadowContext;
  nodeContext.nodeShadow = step.nodeShadow;
  nodeContext.fragmentIndex = step.fragmentIndex + 1;
  nodeContext.fragmentedBlockSize = step.fragmentedBlockSize;
}

export function rootStepOfNodePosition(
  position: Vtree.NodePosition,
): RootNodePositionStep {
  return position.steps.at(-1) as RootNodePositionStep;
}

export const ShadowType = Vtree.ShadowType;
export type ShadowType = Vtree.ShadowType; // eslint-disable-line no-redeclare

/**
 * Data about shadow tree instance.
 */
export class ShadowContext implements Vtree.ShadowContext {
  subShadow: ShadowContext | null = null;

  constructor(
    public readonly owner: Element,
    public readonly root: Element,
    public readonly xmldoc: XmlDoc.XMLDocHolder | null,
    public readonly parentShadow: ShadowContext | null,
    superShadow: ShadowContext | null,
    public readonly type: ShadowType,
    public readonly styler: CssStyler.AbstractStyler,
  ) {
    if (superShadow) {
      superShadow.subShadow = this;
    }
  }

  equals(other: ShadowContext): boolean {
    if (!other) {
      return false;
    }
    return (
      this.owner === other.owner &&
      this.xmldoc === other.xmldoc &&
      this.type === other.type &&
      isSameShadowContext(this.parentShadow, other.parentShadow)
    );
  }
}

export function isSameShadowContext(
  sc1: Vtree.ShadowContext | null,
  sc2: Vtree.ShadowContext | null,
): boolean {
  return sc1 === sc2 || (!!sc1 && !!sc2 && sc1.equals(sc2));
}

/**
 * Information about :first-letter or :first-line pseudoelements
 * @param count 0 - first-letter, 1 or more - first line(s)
 * @param style computed style of the pseudoelement
 */
export class FirstPseudo implements Vtree.FirstPseudo {
  constructor(
    public readonly outer: FirstPseudo | null,
    public readonly count: number,
    public readonly style: { [key: string]: Css.Val } = {},
  ) {}
}

/**
 * NodeContext represents a position in the document + layout-related
 * information attached to it. When after=false and offsetInNode=0, the
 * position is inside the element (node), but just before its first child.
 * When offsetInNode>0 it represents offset in the textual content of the
 * node. When after=true it represents position right after the last child
 * of the node. boxOffset is incremented by 1 for any valid node position.
 */
export class NodeContext implements Vtree.NodeContext {
  // position itself
  offsetInNode: number = 0;
  after: boolean = false;
  shadowType: ShadowType;

  // parent's shadow type
  shadowContext: Vtree.ShadowContext | null;
  nodeShadow: Vtree.ShadowContext | null = null;
  shadowSibling: NodeContext | null = null;

  // next "sibling" in the shadow tree
  // other stuff
  shared: boolean = false;
  inline: boolean = true;
  overflow: boolean = false;
  breakPenalty: number;
  display: string | null = null;
  floatReference: PageFloats.FloatReference;
  floatSide: string | null = null;
  clearSide: string | null = null;
  floatMinWrapBlock: Css.Numeric | null = null;
  columnSpan: Css.Val | null = null;
  captionSide: string = "top";
  inlineBorderSpacing: number = 0;
  blockBorderSpacing: number = 0;
  /** Whether the box is laid out as a whole, e.g. a flex container */
  flexContainer: boolean = false;
  /**
   * Where the box can be broken if it is a flex container: between and inside
   * its items, which are laid out like blocks, only between its lines, or
   * nowhere (null)
   */
  flexBreaks: "items" | "lines" | null = null;
  whitespace: Whitespace;
  lineBreaksPreserved: boolean;
  /**
   * Resolved white-space-trim keywords for this element, or null when none.
   * This property is not inherited; it is used only to resolve an explicit
   * `inherit` on descendants.
   */
  whiteSpaceTrim: string | null = null;
  hyphenateCharacter: string | null;
  breakWord: boolean;
  establishesBFC: boolean = false;
  containingBlockForAbsolute: boolean = false;
  breakBefore: string | null = null;
  breakAfter: string | null = null;
  startMarginTruncatable: boolean = false;
  viewNode: Element | Text | null = null;
  clearSpacer: Element | null = null;
  inheritedProps: { [key: string]: number | string | Css.Val | undefined };
  writingMode: string;
  get vertical(): boolean {
    return !!this.writingMode && this.writingMode !== "horizontal-tb";
  }

  set vertical(value: boolean) {
    // Retain the full mode when only its orientation is assigned. Older
    // geometry callers can still initialize a horizontal or vertical-rl box.
    if (!this.writingMode || value !== this.vertical) {
      this.writingMode = value ? "vertical-rl" : "horizontal-tb";
    }
  }

  direction: string;
  firstPseudo: FirstPseudo | null;
  lang: string | null = null;
  preprocessedTextContent: Diff.Change[] | null = null;
  repeatOnBreak: string | null = null;
  pluginProps: {
    [key: string]: string | number | undefined | null | (number | null)[];
  } = {};
  fragmentIndex: number = 1;
  fragmentedBlockSize: number | null = null;
  afterIfContinues: Selectors.AfterIfContinues | null = null;
  footnotePolicy: Css.Ident | null = null;
  pageType: string | null;
  blockContainer: ElementNodeContext | null = null;

  static childOf(
    sourceNode: Node,
    parent: NodeContext,
    boxOffset: number,
  ): ChildNodeContext {
    const nodeContext = new NodeContext(
      sourceNode,
      parent,
      boxOffset,
      parent.formattingContext,
    );
    nodeContext.blockContainer = blockContainerForChildrenOf(parent);
    return nodeContext as ChildNodeContext;
  }

  static siblingOf(
    sourceNode: Node,
    sibling: NodeContext,
    boxOffset: number,
  ): NodeContext {
    const parent = sibling.parent;
    const nodeContext = new NodeContext(
      sourceNode,
      parent,
      boxOffset,
      (parent ?? sibling).formattingContext,
    );
    nodeContext.blockContainer = sibling.blockContainer;
    return nodeContext;
  }

  constructor(
    public sourceNode: Node,
    public parent: NodeContext | null,
    public boxOffset: number,
    public formattingContext: FormattingContext,
  ) {
    this.shadowType = ShadowType.NONE;
    this.shadowContext = parent ? parent.shadowContext : null;
    this.breakPenalty = parent ? parent.breakPenalty : 0;
    this.floatReference = PageFloats.FloatReference.INLINE;
    this.whitespace = parent ? parent.whitespace : Whitespace.IGNORE;
    this.lineBreaksPreserved = parent ? parent.lineBreaksPreserved : false;
    this.hyphenateCharacter = parent ? parent.hyphenateCharacter : null;
    this.breakWord = parent ? parent.breakWord : false;
    this.inheritedProps = parent ? parent.inheritedProps : {};
    this.writingMode = parent ? parent.writingMode : "horizontal-tb";
    this.vertical = parent ? parent.vertical : false;
    this.direction = parent ? parent.direction : "ltr";
    this.firstPseudo = parent ? parent.firstPseudo : null;
    this.pageType = parent ? parent.pageType : null;
  }

  resetView(): void {
    if (this.pluginProps["outsideFirstLetter"]) {
      this.firstPseudo = this.parent?.firstPseudo ?? null;
    }
    this.inline = true;
    this.breakPenalty = this.parent ? this.parent.breakPenalty : 0;
    this.viewNode = null;
    this.clearSpacer = null;
    this.offsetInNode = 0;
    this.after = false;
    this.display = null;
    this.floatReference = PageFloats.FloatReference.INLINE;
    this.floatSide = null;
    this.clearSide = null;
    this.floatMinWrapBlock = null;
    this.columnSpan = null;
    this.flexContainer = false;
    this.flexBreaks = null;
    this.whitespace = this.parent ? this.parent.whitespace : Whitespace.IGNORE;
    this.lineBreaksPreserved = this.parent
      ? this.parent.lineBreaksPreserved
      : false;
    this.whiteSpaceTrim = null;
    this.hyphenateCharacter = this.parent
      ? this.parent.hyphenateCharacter
      : null;
    this.breakWord = this.parent ? this.parent.breakWord : false;
    this.breakBefore = null;
    this.breakAfter = null;
    this.startMarginTruncatable = false;
    this.nodeShadow = null;
    this.establishesBFC = false;
    this.containingBlockForAbsolute = false;
    this.writingMode = this.parent ? this.parent.writingMode : "horizontal-tb";
    this.vertical = this.parent ? this.parent.vertical : false;
    this.nodeShadow = null;
    this.preprocessedTextContent = null;
    if (this.parent) {
      this.formattingContext = this.parent.formattingContext;
    }
    this.repeatOnBreak = null;
    this.pluginProps = {};
    this.fragmentIndex = 1;
    this.fragmentedBlockSize = null;
    this.afterIfContinues = null;
    this.footnotePolicy = null;
    this.pageType = this.parent ? this.parent.pageType : null;
  }

  private cloneItem(): this {
    const np = new NodeContext(
      this.sourceNode,
      this.parent,
      this.boxOffset,
      this.formattingContext,
    ) as this;
    np.offsetInNode = this.offsetInNode;
    np.after = this.after;
    np.nodeShadow = this.nodeShadow;
    np.shadowType = this.shadowType;
    np.shadowContext = this.shadowContext;
    np.shadowSibling = this.shadowSibling;
    np.inline = this.inline;
    np.breakPenalty = this.breakPenalty;
    np.display = this.display;
    np.floatReference = this.floatReference;
    np.floatSide = this.floatSide;
    np.clearSide = this.clearSide;
    np.floatMinWrapBlock = this.floatMinWrapBlock;
    np.columnSpan = this.columnSpan;
    np.captionSide = this.captionSide;
    np.inlineBorderSpacing = this.inlineBorderSpacing;
    np.blockBorderSpacing = this.blockBorderSpacing;
    np.establishesBFC = this.establishesBFC;
    np.containingBlockForAbsolute = this.containingBlockForAbsolute;
    np.flexContainer = this.flexContainer;
    np.flexBreaks = this.flexBreaks;
    np.whitespace = this.whitespace;
    np.lineBreaksPreserved = this.lineBreaksPreserved;
    np.whiteSpaceTrim = this.whiteSpaceTrim;
    np.hyphenateCharacter = this.hyphenateCharacter;
    np.breakWord = this.breakWord;
    np.breakBefore = this.breakBefore;
    np.breakAfter = this.breakAfter;
    np.viewNode = this.viewNode;
    np.clearSpacer = this.clearSpacer;
    np.firstPseudo = this.firstPseudo;
    np.writingMode = this.writingMode;
    np.vertical = this.vertical;
    np.overflow = this.overflow;
    np.preprocessedTextContent = this.preprocessedTextContent;
    np.repeatOnBreak = this.repeatOnBreak;
    np.pluginProps = { ...this.pluginProps };
    np.fragmentIndex = this.fragmentIndex;
    np.fragmentedBlockSize = this.fragmentedBlockSize;
    np.afterIfContinues = this.afterIfContinues;
    np.footnotePolicy = this.footnotePolicy;
    np.pageType = this.pageType;
    np.startMarginTruncatable = this.startMarginTruncatable;
    np.blockContainer = this.blockContainer;
    return np;
  }

  modify(): this {
    if (!this.shared) {
      return this;
    }
    return this.cloneItem();
  }

  copy(): this {
    let np: NodeContext | null = this;
    do {
      if (np.shared) {
        break;
      }
      np.shared = true;
      np = np.parent;
    } while (np);
    return this;
  }

  clone(): this {
    const np = this.cloneItem();
    const chain: NodeContext[] = [np];
    let npc: NodeContext = np;
    let npp: NodeContext | null;
    while ((npp = npc.parent) != null) {
      npp = npp.cloneItem();
      npc.parent = npp;
      npc = npp;
      chain.push(npp);
    }
    for (let i = chain.length - 2; i >= 0; i--) {
      chain[i].blockContainer = blockContainerForChildrenOf(chain[i + 1]);
    }
    return np;
  }

  toNodePositionStep(): NodePositionStep {
    return {
      node: this.sourceNode,
      shadowType: this.shadowType,
      shadowContext: this.shadowContext,
      nodeShadow: this.nodeShadow,
      shadowSibling: this.shadowSibling
        ? this.shadowSibling.toNodePositionStep()
        : null,
      formattingContext: this.formattingContext,

      // fragmentIndex needs to be reset to 0 if this viewNode has been removed
      // from the view tree by forced break processing. (Issue #1557)
      fragmentIndex:
        this.viewNode?.parentNode === null ? 0 : this.fragmentIndex,
      fragmentedBlockSize: this.fragmentedBlockSize,
    };
  }

  toNodePosition(): NodePosition {
    // Fix for issue #703
    // A float or footnote context inside a pseudo-element shadow is always a
    // descended one: restored heads keep the constructor's default float
    // fields and live roots carry no shadow context.
    // The position after such a float (its anchor) is not replaced with the
    // host element: "after the host" would skip the host's content following
    // a ::before float when layout resumes there. (Issue #747)
    const floatInPseudoContent =
      !this.after &&
      this.shadowType === Vtree.ShadowType.ROOTLESS &&
      (this.floatReference !== PageFloats.FloatReference.INLINE ||
        this.floatSide === "footnote") &&
      (this.shadowContext?.styler as PseudoElement.PseudoelementStyler)
        ?.style?.["_pseudos"]
        ? (this as ChildNodeContext)
        : null;
    const steps: NodePositionStep[] = [];
    let nc = classifyNodeContext(
      floatInPseudoContent ? floatInPseudoContent.parent : this,
    );
    while (hasParent(nc)) {
      // We need fully "peeled" path, so don't record first-XXX pseudoelement
      // containers
      if (!nc.firstPseudo || nc.parent.firstPseudo === nc.firstPseudo) {
        steps.push(nc.toNodePositionStep());
      }
      nc = classifyNodeContext(nc.parent);
    }
    const actualOffsetInNode = this.preprocessedTextContent
      ? Diff.resolveOriginalIndex(
          this.preprocessedTextContent,
          this.offsetInNode,
        )
      : this.offsetInNode;
    return {
      steps: [...steps, toRootNodePositionStep(nc)],
      offsetInNode: actualOffsetInNode,
      ...(this.preprocessedTextContent &&
      caseSources.has(this.preprocessedTextContent)
        ? { processedOffset: this.offsetInNode }
        : {}),
      // Distinguishes the floats of ::before and ::after (Issue #3055)
      ...(floatInPseudoContent
        ? {
            floatPseudoName: (this.sourceNode as Element).getAttribute(
              "data-adapt-pseudo",
            ),
          }
        : {}),
      after: this.after,
      preprocessedTextContent: this.preprocessedTextContent,
    };
  }

  isInsideBFC(): boolean {
    let parent = skippedFirstLetter(this)?.parent ?? this.parent;
    while (parent) {
      // establishesBFC is false for tables (`table`, `inline-table`,
      // `inline table`, etc.), which have their own formatting context, and for
      // table rows and row groups, whose contents are in an anonymous cell.
      if (
        parent.establishesBFC ||
        /^([a-z]+[- ])?table/i.test(parent.display)
      ) {
        return true;
      }
      parent = parent.parent;
    }
    return false;
  }

  getContainingBlockForAbsolute(): Vtree.ElementNodeContext | null {
    let parent = this.parent;
    while (parent) {
      if (parent.containingBlockForAbsolute) {
        return asElementNodeContext(parent);
      }
      parent = parent.parent;
    }
    return null;
  }

  belongsTo(formattingContext: FormattingContext): boolean {
    return (
      this.formattingContext === formattingContext &&
      !!this.parent &&
      this.parent.formattingContext === formattingContext
    );
  }
}

export type ChildNodeContext = NodeContext & Vtree.ChildNodeContext;

export function asChildNodeContext(
  nc: Vtree.NodeContext,
): ChildNodeContext | null {
  return nc.parent !== null ? (nc as ChildNodeContext) : null;
}

export type RootNodeContext = NodeContext & Vtree.RootNodeContext;

export function classifyNodeContext(
  nc: Vtree.NodeContext,
): ChildNodeContext | RootNodeContext {
  return nc.parent !== null
    ? (nc as ChildNodeContext)
    : (nc as RootNodeContext);
}

export function hasParent(
  nc: ChildNodeContext | RootNodeContext,
): nc is ChildNodeContext {
  return nc.parent !== null;
}

export function toRootNodePositionStep(
  root: RootNodeContext,
): RootNodePositionStep {
  return { ...root.toNodePositionStep(), shadowSibling: root.shadowSibling };
}

export type TextNodeContext = NodeContext & Vtree.TextNodeContext;

/** The ::first-letter box bypassed by a preceding out-of-flow element.
 * Keep the source ancestry intact so traversal resumes inside the pseudo.
 */
export function skippedFirstLetter(
  node: Vtree.NodeContext,
): Vtree.NodeContext | null {
  if (!node.pluginProps["outsideFirstLetter"]) {
    return null;
  }
  let letter = node.parent;
  while (letter?.parent && letter.parent.firstPseudo === letter.firstPseudo) {
    letter = letter.parent;
  }
  return letter;
}

export function asTextNodeContext(
  nc: Vtree.NodeContext,
): TextNodeContext | null {
  return nc.parent !== null && nc.viewNode?.nodeType === 3
    ? (nc as TextNodeContext)
    : null;
}

export type RenderedNodeContext = NodeContext & Vtree.RenderedNodeContext;
export type ElementNodeContext = NodeContext & Vtree.ElementNodeContext;
export type FloatNodeContext = NodeContext & Vtree.FloatNodeContext;
export type ClearNodeContext = NodeContext & Vtree.ClearNodeContext;
export type AfterIfContinuesNodeContext = NodeContext &
  Vtree.AfterIfContinuesNodeContext;

export function asElementNodeContext(
  nc: Vtree.NodeContext,
): ElementNodeContext | null {
  return nc.viewNode !== null && nc.viewNode.nodeType === 1
    ? (nc as ElementNodeContext)
    : null;
}

export function asFloatNodeContext(
  nc: Vtree.NodeContext,
): FloatNodeContext | null {
  return nc.floatSide !== null && nc.viewNode?.nodeType === 1
    ? (nc as FloatNodeContext)
    : null;
}

export function asClearNodeContext(
  nc: Vtree.NodeContext,
): ClearNodeContext | null {
  return nc.clearSide !== null && nc.viewNode?.nodeType === 1
    ? (nc as ClearNodeContext)
    : null;
}

export function asAfterIfContinuesNodeContext(
  nc: Vtree.NodeContext,
): AfterIfContinuesNodeContext | null {
  return nc.afterIfContinues !== null && nc.viewNode?.nodeType === 1
    ? (nc as AfterIfContinuesNodeContext)
    : null;
}

export function asRenderedNodeContext(
  nc: Vtree.NodeContext,
): RenderedNodeContext | null {
  return asElementNodeContext(nc) ?? asTextNodeContext(nc);
}

export type ContainedElementNodeContext = NodeContext &
  Vtree.ContainedElementNodeContext;

export function blockContainerForChildrenOf(
  parent: NodeContext,
): ElementNodeContext | null {
  const element = asElementNodeContext(parent);
  return element && !(parent.inline && parent.blockContainer)
    ? element
    : parent.blockContainer;
}

export class ChunkPosition implements Vtree.ChunkPosition {
  floats: NodePosition[] | null = null;

  constructor(public primary: NodePosition) {}

  clone(): ChunkPosition {
    const result = new ChunkPosition(this.primary);
    if (this.floats) {
      result.floats = [];
      for (let i = 0; i < this.floats.length; ++i) {
        result.floats[i] = this.floats[i];
      }
    }
    return result;
  }

  isSamePosition(other: ChunkPosition): boolean {
    if (!other) {
      return false;
    }
    if (this === other) {
      return true;
    }
    if (!isSameNodePosition(this.primary, other.primary)) {
      return false;
    }
    if (this.floats) {
      if (!other.floats || this.floats.length !== other.floats.length) {
        return false;
      }
      for (let i = 0; i < this.floats.length; i++) {
        if (!isSameNodePosition(this.floats[i], other.floats[i])) {
          return false;
        }
      }
    } else if (other.floats) {
      return false;
    }
    return true;
  }
}

export class FlowChunkPosition {
  constructor(
    public chunkPosition: ChunkPosition,
    public readonly flowChunk: FlowChunk,
  ) {}

  clone(): FlowChunkPosition {
    return new FlowChunkPosition(this.chunkPosition.clone(), this.flowChunk);
  }

  isSamePosition(other: FlowChunkPosition): boolean {
    return (
      !!other &&
      (this === other || this.chunkPosition.isSamePosition(other.chunkPosition))
    );
  }
}

export class FlowPosition {
  positions: FlowChunkPosition[] = [];
  startBreakType: string | null = null;
  breakAfter: string | null = null;

  clone(): FlowPosition {
    const newfp = new FlowPosition();
    const arr = this.positions;
    const newarr = newfp.positions;
    for (let i = 0; i < arr.length; i++) {
      newarr[i] = arr[i].clone();
    }
    newfp.startBreakType = this.startBreakType;
    newfp.breakAfter = this.breakAfter;
    return newfp;
  }

  isSamePosition(other: FlowPosition): boolean {
    if (this === other) {
      return true;
    }
    if (!other || this.positions.length !== other.positions.length) {
      return false;
    }
    for (let i = 0; i < this.positions.length; i++) {
      if (!this.positions[i].isSamePosition(other.positions[i])) {
        return false;
      }
    }
    return true;
  }

  hasContent(offset: number): boolean {
    return (
      this.positions.length > 0 &&
      this.positions[0].flowChunk.startOffset <= offset
    );
  }
}

export class LayoutPosition {
  /**
   * One-based, incremented before layout.
   */
  page: number = 0;
  flows: { [key: string]: Flow } = {};
  flowPositions: { [key: string]: FlowPosition } = {};
  isBlankPage: boolean = false;

  /**
   * flowPositions is built up to this offset.
   */
  highestSeenOffset: number = 0;

  /**
   * The states of the formatting contexts (e.g. the broken cells of a table)
   * at this position, saved when it was reached at the end of a page, to be
   * restored when the next page is laid out again from this position. The
   * formatting contexts are shared with the positions laid out later, which
   * change their states (Issue #2313).
   */
  formattingContextStates: Map<FormattingContext, any> | null = null;

  // FIXME: This properties seem to be not used
  highestSeenNode: Node | null = null;
  lookupPositionOffset: number | null = null;

  clone(): LayoutPosition {
    const newcp = new LayoutPosition();
    newcp.page = this.page;
    newcp.isBlankPage = this.isBlankPage;
    newcp.highestSeenNode = this.highestSeenNode;
    newcp.highestSeenOffset = this.highestSeenOffset;
    newcp.lookupPositionOffset = this.lookupPositionOffset;
    newcp.flows = this.flows;
    for (const name in this.flowPositions) {
      newcp.flowPositions[name] = this.flowPositions[name].clone();
    }
    return newcp;
  }

  isSamePosition(other: LayoutPosition | null): boolean {
    if (this === other) {
      return true;
    }
    if (
      !other ||
      this.page !== other.page
      // Removed:
      //   || this.highestSeenOffset !== other.highestSeenOffset
      // to prevent unnecessary re-layout (Issue #681-case2)
    ) {
      return false;
    }
    const thisFlowNames = Object.keys(this.flowPositions);
    const otherFlowNames = Object.keys(other.flowPositions);
    if (thisFlowNames.length !== otherFlowNames.length) {
      return false;
    }
    for (const flowName of thisFlowNames) {
      if (
        !this.flowPositions[flowName].isSamePosition(
          other.flowPositions[flowName],
        )
      ) {
        return false;
      }
    }
    return true;
  }

  /**
   * Returns if the content after this position is laid out the same as after
   * the other position, the same position in an earlier layout, as far as the
   * formatting contexts at the positions are concerned, e.g. a table whose
   * column widths changed when its start was laid out again (Issue #2346), or
   * whose broken cells are broken at other positions (Issue #2354).
   * @param nodePositions Other positions after which to compare the content
   *     as well, e.g. those where page floats continue, with their states in
   *     formattingContextStates too
   * @param otherNodePositions The corresponding positions of the other
   */
  hasSameFormattingContextLayouts(
    other: LayoutPosition,
    nodePositions: Vtree.NodePosition[] = [],
    otherNodePositions: Vtree.NodePosition[] = [],
  ): boolean {
    // The steps of a box and its descendants can share a formatting context,
    // e.g. those of a table, its row group and row: compare each pair once.
    const comparedPairs = new Map<FormattingContext, Set<FormattingContext>>();
    const isSameLayout = (
      nodePosition: Vtree.NodePosition,
      otherNodePosition: Vtree.NodePosition,
    ): boolean => {
      const steps = nodePosition.steps;
      const otherSteps = otherNodePosition.steps;
      for (let j = 0; j < steps.length && j < otherSteps.length; j++) {
        const fc = steps[j].formattingContext;
        const otherFc = otherSteps[j].formattingContext;
        if (!fc || !otherFc) {
          continue;
        }
        let compared = comparedPairs.get(fc);
        if (!compared) {
          compared = new Set();
          comparedPairs.set(fc, compared);
        }
        if (compared.has(otherFc)) {
          continue;
        }
        compared.add(otherFc);
        if (
          fc !== otherFc &&
          fc.isSameLayoutAs &&
          !fc.isSameLayoutAs(otherFc)
        ) {
          return false;
        }
        // The positions held by the states saved at the positions, e.g. the
        // break positions in the broken cells of a table, where the next page
        // continues them, and the formatting contexts of the nested boxes at
        // them, e.g. of a nested table broken in a broken table cell. The
        // current states may be those of later pages.
        const nested =
          fc.getStateChunkPositions?.(this.formattingContextStates?.get(fc)) ??
          [];
        const otherNested =
          otherFc.getStateChunkPositions?.(
            other.formattingContextStates?.get(otherFc),
          ) ?? [];
        if (nested.length !== otherNested.length) {
          return false;
        }
        for (let k = 0; k < nested.length; k++) {
          if (
            !nested[k].isSamePosition(otherNested[k]) ||
            !isSameLayout(nested[k].primary, otherNested[k].primary)
          ) {
            return false;
          }
        }
      }
      return true;
    };
    for (const flowName in this.flowPositions) {
      const positions = this.flowPositions[flowName].positions;
      const otherPositions = other.flowPositions[flowName]?.positions ?? [];
      for (let i = 0; i < positions.length && i < otherPositions.length; i++) {
        if (
          !isSameLayout(
            positions[i].chunkPosition.primary,
            otherPositions[i].chunkPosition.primary,
          )
        ) {
          return false;
        }
      }
    }
    for (
      let i = 0;
      i < nodePositions.length && i < otherNodePositions.length;
      i++
    ) {
      if (!isSameLayout(nodePositions[i], otherNodePositions[i])) {
        return false;
      }
    }
    return true;
  }

  /**
   * @param name flow name.
   */
  hasContent(name: string, offset: number): boolean {
    const flowPos = this.flowPositions[name];
    if (!flowPos) {
      return false;
    }
    return flowPos.hasContent(offset);
  }

  startSideOfFlow(name: string): string {
    const startBreakType = this.flowPositions[name]?.startBreakType;
    return startBreakType && Break.isSpreadBreakValue(startBreakType)
      ? startBreakType
      : "any";
  }

  firstFlowChunkOfFlow(name: string): FlowChunk | null {
    const flowPos = this.flowPositions[name];
    if (!flowPos) {
      return null;
    }
    const flowChunkPosition = flowPos.positions[0];
    if (!flowChunkPosition) {
      return null;
    }
    return flowChunkPosition.flowChunk;
  }
}

export function copyGeometry(
  from: Vtree.ContainerGeometry,
  to: Vtree.ContainerGeometry,
): void {
  to.left = from.left;
  to.top = from.top;
  to.marginLeft = from.marginLeft;
  to.marginRight = from.marginRight;
  to.marginTop = from.marginTop;
  to.marginBottom = from.marginBottom;
  to.borderLeft = from.borderLeft;
  to.borderRight = from.borderRight;
  to.borderTop = from.borderTop;
  to.borderBottom = from.borderBottom;
  to.paddingLeft = from.paddingLeft;
  to.paddingRight = from.paddingRight;
  to.paddingTop = from.paddingTop;
  to.paddingBottom = from.paddingBottom;
  to.width = from.width;
  to.height = from.height;
  to.originX = from.originX;
  to.originY = from.originY;
  to.snapWidth = from.snapWidth;
  to.snapHeight = from.snapHeight;
  to.writingMode =
    from.writingMode ?? (from.vertical ? "vertical-rl" : "horizontal-tb");
  to.vertical = from.vertical;
  to.rtl = from.rtl;
  to.borderBoxSizing = from.borderBoxSizing;
}

export class Container implements Vtree.Container {
  left: number = 0;
  top: number = 0;
  marginLeft: number = 0;
  marginRight: number = 0;
  marginTop: number = 0;
  marginBottom: number = 0;
  borderLeft: number = 0;
  borderRight: number = 0;
  borderTop: number = 0;
  borderBottom: number = 0;
  paddingLeft: number = 0;
  paddingRight: number = 0;
  paddingTop: number = 0;
  paddingBottom: number = 0;
  width: number = 0;
  height: number = 0;
  originX: number = 0;
  originY: number = 0;
  exclusions: GeometryUtil.Shape[] | null = null;
  innerShape: GeometryUtil.Shape | null = null;
  computedBlockSize: number = 0;
  snapWidth: number = 0;
  snapHeight: number = 0;
  snapOffsetX: number = 0;
  snapOffsetY: number = 0;
  writingMode: string = "horizontal-tb";
  get vertical(): boolean {
    return !!this.writingMode && this.writingMode !== "horizontal-tb";
  }

  set vertical(value: boolean) {
    // Retain the full mode when only its orientation is assigned. Older
    // geometry callers can still initialize a horizontal or vertical-rl box.
    if (!this.writingMode || value !== this.vertical) {
      this.writingMode = value ? "vertical-rl" : "horizontal-tb";
    }
  }

  rtl: boolean = false;
  borderBoxSizing: boolean = false;

  constructor(public element: HTMLElement) {}

  getInsetTop() {
    return (
      this.marginTop +
      (this.borderBoxSizing ? 0 : this.borderTop + this.paddingTop)
    );
  }

  getInsetBottom() {
    return (
      this.marginBottom +
      (this.borderBoxSizing ? 0 : this.borderBottom + this.paddingBottom)
    );
  }

  getInsetLeft() {
    return (
      this.marginLeft +
      (this.borderBoxSizing ? 0 : this.borderLeft + this.paddingLeft)
    );
  }

  getInsetRight() {
    return (
      this.marginRight +
      (this.borderBoxSizing ? 0 : this.borderRight + this.paddingRight)
    );
  }

  getInsetBefore() {
    if (this.vertical) {
      return this.getBoxDir() < 0 ? this.getInsetRight() : this.getInsetLeft();
    } else {
      return this.getInsetTop();
    }
  }

  getInsetAfter() {
    if (this.vertical) {
      return this.getBoxDir() < 0 ? this.getInsetLeft() : this.getInsetRight();
    } else {
      return this.getInsetBottom();
    }
  }

  getInsetStart() {
    if (this.vertical) {
      return this.getInlineDir() < 0
        ? this.getInsetBottom()
        : this.getInsetTop();
    } else {
      return this.rtl ? this.getInsetRight() : this.getInsetLeft();
    }
  }

  getInsetEnd() {
    if (this.vertical) {
      return this.getInlineDir() < 0
        ? this.getInsetTop()
        : this.getInsetBottom();
    } else {
      return this.rtl ? this.getInsetLeft() : this.getInsetRight();
    }
  }

  getBeforeEdge(box: ClientRect): number {
    return this.vertical
      ? this.getBoxDir() < 0
        ? box.right
        : box.left
      : box.top;
  }

  getAfterEdge(box: ClientRect): number {
    return this.vertical
      ? this.getBoxDir() < 0
        ? box.left
        : box.right
      : box.bottom;
  }

  getStartEdge(box: ClientRect): number {
    return this.vertical
      ? this.getInlineDir() < 0
        ? box.bottom
        : box.top
      : this.getInlineDir() < 0
        ? box.right
        : box.left;
  }

  getEndEdge(box: ClientRect): number {
    return this.vertical
      ? this.getInlineDir() < 0
        ? box.top
        : box.bottom
      : this.getInlineDir() < 0
        ? box.left
        : box.right;
  }

  getInlineSize(box: ClientRect): number {
    return this.vertical ? box.bottom - box.top : box.right - box.left;
  }

  getBoxSize(box: ClientRect): number {
    return this.vertical ? box.right - box.left : box.bottom - box.top;
  }

  getBoxDir(): number {
    return CssLogicalUtil.isBlockReversed(this.writingMode) ? -1 : 1;
  }

  getInlineDir(): number {
    return CssLogicalUtil.isInlineReversed(this.writingMode, this.rtl) ? -1 : 1;
  }

  copyFrom(other: Container): void {
    this.element = other.element;
    copyGeometry(other, this);
    this.innerShape = other.innerShape;
    this.exclusions = other.exclusions;
    this.computedBlockSize = other.computedBlockSize;
  }

  setVerticalPosition(top: number, height: number): void {
    this.top = top;
    this.height = height;
    Base.setCSSProperty(this.element, "top", `${top}px`);
    Base.setCSSProperty(this.element, "height", `${height}px`);
  }

  setHorizontalPosition(left: number, width: number): void {
    this.left = left;
    this.width = width;
    Base.setCSSProperty(this.element, "left", `${left}px`);
    Base.setCSSProperty(this.element, "width", `${width}px`);
  }

  setBlockPosition(start: number, extent: number): void {
    if (this.vertical) {
      const outerExtent =
        extent +
        this.marginLeft +
        this.marginRight +
        (this.borderBoxSizing
          ? 0
          : this.paddingLeft +
            this.paddingRight +
            this.borderLeft +
            this.borderRight);
      this.setHorizontalPosition(
        this.getBoxDir() < 0 ? start - outerExtent : start,
        extent,
      );
    } else {
      this.setVerticalPosition(start, extent);
    }
  }

  setInlinePosition(start: number, extent: number): void {
    if (this.vertical) {
      if (this.getInlineDir() < 0) {
        const outerExtent =
          extent +
          this.marginTop +
          this.marginBottom +
          (this.borderBoxSizing
            ? 0
            : this.paddingTop +
              this.paddingBottom +
              this.borderTop +
              this.borderBottom);
        this.setVerticalPosition(
          start + outerExtent * this.getInlineDir(),
          extent,
        );
      } else {
        this.setVerticalPosition(start, extent);
      }
    } else if (this.getInlineDir() < 0) {
      const outerExtent =
        extent +
        this.marginLeft +
        this.marginRight +
        (this.borderBoxSizing
          ? 0
          : this.paddingLeft +
            this.paddingRight +
            this.borderLeft +
            this.borderRight);
      this.setHorizontalPosition(
        start + outerExtent * this.getInlineDir(),
        extent,
      );
    } else {
      this.setHorizontalPosition(start, extent);
    }
  }

  clear() {
    const parent = this.element;
    let c: Node | null;
    while ((c = parent.lastChild)) {
      parent.removeChild(c);
    }
  }

  getInnerShape(): GeometryUtil.Shape {
    const rect = this.getInnerRect();
    if (this.innerShape) {
      return this.innerShape.withOffset(rect.x1, rect.y1);
    }
    return GeometryUtil.shapeForRect(rect.x1, rect.y1, rect.x2, rect.y2);
  }

  getInnerRect(): GeometryUtil.Rect {
    const offsetX = this.originX + this.left + this.getInsetLeft();
    const offsetY = this.originY + this.top + this.getInsetTop();
    return new GeometryUtil.Rect(
      offsetX,
      offsetY,
      offsetX + this.width,
      offsetY + this.height,
    );
  }

  getPaddingRect(): GeometryUtil.Rect {
    const paddingX =
      this.originX + this.left + this.marginLeft + this.borderLeft;
    const paddingY = this.originY + this.top + this.marginTop + this.borderTop;
    const paddingWidth = this.paddingLeft + this.width + this.paddingRight;
    const paddingHeight = this.paddingTop + this.height + this.paddingBottom;
    return new GeometryUtil.Rect(
      paddingX,
      paddingY,
      paddingX + paddingWidth,
      paddingY + paddingHeight,
    );
  }

  getOuterShape(
    outerShapeProp: Css.Val | null,
    context: Exprs.Context | null,
  ): GeometryUtil.Shape | null {
    const rect = this.getOuterRect();
    return CssProp.toShape(
      outerShapeProp,
      rect.x1,
      rect.y1,
      rect.x2 - rect.x1,
      rect.y2 - rect.y1,
      context,
    );
  }

  getOuterRect(): GeometryUtil.Rect {
    const outerX = this.originX + this.left;
    const outerY = this.originY + this.top;
    const outerWidth = this.getInsetLeft() + this.width + this.getInsetRight();
    const outerHeight =
      this.getInsetTop() + this.height + this.getInsetBottom();
    return new GeometryUtil.Rect(
      outerX,
      outerY,
      outerX + outerWidth,
      outerY + outerHeight,
    );
  }
}

export type ExprContentListener = Vtree.ExprContentListener;

/**
 * Get the image that replaces the whole element or pseudo-element: `content`
 * is only one image, with or without alternative text.
 */
export function getReplacingImage(
  content: Css.Val | null | undefined,
): Css.URL | Css.Func | null {
  const image =
    content instanceof Css.SpaceList &&
    (content.values.length === 1 || content.values[1] === Css.slash)
      ? content.values[0]
      : content;
  return image instanceof Css.URL ||
    (image instanceof Css.Func &&
      /(-gradient|image-set|cross-fade)$/i.test(image.name) &&
      // The value of var() is not validated before
      CSS.supports("content", image.toString()))
    ? image
    : null;
}

export class ContentPropertyHandler extends Css.Visitor {
  constructor(
    public readonly elem: Element,
    public readonly context: Exprs.Context,
    public readonly rootContentValue: Css.Val,
    public readonly exprContentListener: ExprContentListener,
  ) {
    super();
  }

  private visitStrInner(str: string, node?: Node | null) {
    if (!node) {
      if (this.elem.lastChild?.nodeType === 3) {
        this.elem.lastChild.textContent += str;
        return;
      }
      node = this.elem.ownerDocument.createTextNode(str);
    }
    this.elem.appendChild(node);
  }

  override visitStr(str: Css.Str): Css.Val | null {
    this.visitStrInner(str.str);
    return null;
  }

  override visitURL(url: Css.URL): Css.Val | null {
    // The empty alt prevents a broken image icon if the image cannot be loaded
    // (Issue #2664)
    if (this.rootContentValue instanceof Css.URL) {
      this.elem.setAttribute("src", url.url);
      this.elem.setAttribute("alt", "");
    } else {
      const img = this.elem.ownerDocument.createElementNS(Base.NS.XHTML, "img");
      img.setAttribute("src", url.url);
      img.setAttribute("alt", "");
      this.elem.appendChild(img);
    }
    return null;
  }

  override visitSpaceList(list: Css.SpaceList): Css.Val | null {
    this.visitValues(list.values);
    return null;
  }

  override visitExpr(expr: Css.Expr): Css.Val | null {
    const ex = expr.toExpr();
    // When a named string (string()) holds a content list with page-based
    // counters, render that list so the counters become patchable nodes
    // instead of a frozen string (Issue #1997).
    if (ex instanceof Exprs.Native) {
      const native = ex as Exprs.Native & {
        getContentList?: () => Css.Val | null;
      };
      if (typeof native.getContentList === "function") {
        const contentList = native.getContentList();
        if (contentList) {
          contentList.visit(this);
          return null;
        }
      }
    }
    let val = ex.evaluate(this.context);
    if (typeof val === "string") {
      assert(this.elem.ownerDocument);
      const node = this.exprContentListener(ex, val, this.elem.ownerDocument);
      if (
        !node &&
        val &&
        ex instanceof Exprs.Native &&
        ex.str.startsWith("running-element-")
      ) {
        // Prevent wrong running element output when the element is not found (Issue #1196)
        val = "";
      }
      this.visitStrInner(val, node);
    }
    return null;
  }
}

export function nonTrivialContent(val: Css.Val | null | undefined): boolean {
  return (
    val != null &&
    val !== Css.empty &&
    val !== Css.ident.normal &&
    val !== Css.ident.none &&
    !Css.isDefaultingValue(val)
  );
}
