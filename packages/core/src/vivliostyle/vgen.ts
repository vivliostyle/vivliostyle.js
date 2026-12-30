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
 * @fileoverview Vgen - View tree generator.
 */
import * as Asserts from "./asserts";
import * as Base from "./base";
import * as Break from "./break";
import * as Counters from "./counters";
import * as Css from "./css";
import * as CssCascade from "./css-cascade";
import * as CssPage from "./css-page";
import * as CssLogicalUtil from "./css-logical-util";
import * as CssParser from "./css-parser";
import * as CssTokenizer from "./css-tokenizer";
import * as CssProp from "./css-prop";
import * as CssStyler from "./css-styler";
import * as Diff from "./diff";
import * as Display from "./display";
import * as Exprs from "./exprs";
import { canPrecedeFirstLetter, type FirstLetterOptions } from "./first-letter";
import { ROOT_ELEMENT_ATTR } from "./canvas-background";
import { markFixedBackground } from "./fixed-background";
import * as Font from "./font";
import { fontMetricProperties, type FontProperties } from "./font-metrics";
import * as LayoutHelper from "./layout-helper";
import * as RubyEmphasis from "./ruby-emphasis";
import * as Logging from "./logging";
import * as Matchers from "./matchers";
import * as Net from "./net";
import * as PageFloats from "./page-floats";
import * as PageType from "./page-type";
import * as Plugin from "./plugin";
import * as PseudoElement from "./pseudo-element";
import * as RepetitiveElement from "./repetitive-element";
import * as Scripts from "./scripts";
import * as SemanticFootnote from "./semantic-footnote";
import * as Task from "./task";
import * as TaskUtil from "./task-util";
import * as TextPolyfill from "./text-polyfill";
import * as TextCombineUpright from "./text-combine-upright";
import * as TextTransform from "./text-transform";
import * as Urls from "./urls";
import * as Vtree from "./vtree";
import * as WhiteSpaceTrim from "./white-space-trim";
import * as Layout from "./layout";
import { XmlDoc, type Vtree as VtreeTypes } from "./types";
import { addBaseToSrcdoc } from "./xml-doc";

const namespacePrefixMap: { [key: string]: string } = {};
const xhtmlElementsRenderedAsDiv = new Set([
  "base",
  "body",
  // The browser would add a default summary to each part of an element divided
  // across pages (Issue #2764)
  "details",
  "head",
  "html",
  "link",
  "meta",
  "script",
  "style",
  "title",
]);

/**
 * Whether resolving the font size needs the metrics of the font (and thus its
 * properties, which are read from the computed style).
 */
function usesFontMetrics(fontSize: Css.Numeric): boolean {
  return /^(ex|cap|ch|ic)$/.test(fontSize.unit);
}

const currentFontRelativeUnitPattern = /^(em|ex|cap|ch|ic)$/i;

class CurrentFontRelativeLengthVisitor extends Css.Visitor {
  found = false;

  override visitNumeric(numeric: Css.Numeric): Css.Val | null {
    this.found ||= currentFontRelativeUnitPattern.test(numeric.unit);
    return null;
  }
}

function hasCurrentFontRelativeLength(value: Css.Val): boolean {
  // This is checked for every property of every element, and most values are
  // a single length or keyword. Only lists and functions contain values that
  // Css.Visitor visits.
  if (value instanceof Css.Numeric) {
    return currentFontRelativeUnitPattern.test(value.unit);
  }
  if (!(
    value instanceof Css.SpaceList ||
    value instanceof Css.CommaList ||
    value instanceof Css.Func
  )) {
    return false;
  }
  const visitor = new CurrentFontRelativeLengthVisitor();
  value.visit(visitor);
  return visitor.found;
}

/**
 * Scales the lengths in units of the current font (em, ex, cap, ch, ic) that
 * the browser resolves, to undo the font-size adjustment by layoutUnitAdj.
 * Without this, a box sized with such a unit shrinks with the adjusted font
 * and loses the room the adjustment makes for the text, e.g. 20 characters in
 * a `20ic` box wrap. (Issue #1590)
 *
 * `em` resolves against the adjusted font size itself, while the other units
 * resolve against the font metrics, which the browser may take from a smaller
 * font size, so each unit has its own factor.
 */
class FontSizeAdjustmentCompensator extends Css.FilterVisitor {
  scaledNegative = false;

  constructor(private readonly getFactor: (unit: string) => number) {
    super();
  }

  override visitNumeric(numeric: Css.Numeric): Css.Val {
    const unit = numeric.unit.toLowerCase();
    const factor = /^(em|ex|cap|ch|ic)$/.test(unit) ? this.getFactor(unit) : 1;
    if (factor === 1) {
      return numeric;
    }
    this.scaledNegative ||= numeric.num < 0;
    return new Css.AnyToken(`calc(${numeric.toString()} * ${factor})`);
  }
}

/**
 * Whether a font-size declaration of a view element carries the font-size
 * adjustment by layoutUnitAdj: true for a generated
 * `calc(<length> - var(--viv-layoutUnitAdj))`, null for a value that takes
 * the adjustment of the parent font size along (a percentage, a relative unit
 * or keyword, or a CSS-wide value that means inheritance), and false for any
 * other value, e.g. `clamp(16px, 16px, 16px)`, which is not adjusted.
 * (Issue #1590)
 */
function fontSizeCarriesAdjustment(declaration: string): boolean | null {
  if (/-\s*var\(--viv-layoutUnitAdj\)\s*\)\s*$/.test(declaration)) {
    return true;
  }
  if (
    /^(inherit|unset)$/i.test(declaration.trim()) ||
    /%|\d(em|ex|cap|ch|ic|lh)\b|\b(larger|smaller)\b/i.test(declaration)
  ) {
    return null;
  }
  return false;
}

/**
 * The view elements whose font-size declaration looks as if it took the
 * adjustment of the parent font size along (see fontSizeCarriesAdjustment()),
 * but resolves to a length that the adjustment does not change, e.g.
 * `clamp(16px, 1em, 24px)` with a 16px parent, whose 16px minimum wins.
 * (Issue #1590)
 */
const fontSizesWithoutParentAdjustment = new WeakSet<Element>();

function getWebKitMarkerListStyleType(markerContent: Css.Val): Css.Str | null {
  if (markerContent instanceof Css.Str) {
    return markerContent;
  }
  if (markerContent instanceof Css.SpaceList) {
    const parts: string[] = [];
    for (const item of markerContent.values) {
      if (item instanceof Css.Str) {
        parts.push(item.str);
      } else {
        return null;
      }
    }
    if (parts.length > 0) {
      return new Css.Str(parts.join(""));
    }
  }
  return null;
}

function getWebKitMarkerListStyleImage(markerContent: Css.Val): Css.URL | null {
  if (markerContent instanceof Css.URL) {
    return markerContent;
  }
  if (
    markerContent instanceof Css.SpaceList &&
    markerContent.values[0] instanceof Css.URL &&
    markerContent.values
      .slice(1)
      .every((item) => item instanceof Css.Str && item.str.trim() === "")
  ) {
    return markerContent.values[0];
  }
  return null;
}

// The element in whose first line ::marker of each list item generated as an
// element is put, if it is not the list item, and the list item of the marker
// put in each such element (see ViewFactory.placeMarkerElement())
const markerElementTargets = new WeakMap<Element, Element>();
const movedMarkerHosts = new WeakMap<Element, Element>();

/**
 * The first child node of the element that is an element or text that is
 * not white space.
 */
function firstContentChild(
  element: Element,
  styler: CssStyler.AbstractStyler,
): Node | null {
  for (let child = element.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      const display = CssCascade.getProp(
        styler.getStyle(child as Element, false),
        "display",
      )?.value;
      if (display !== Css.ident.none) {
        return child;
      }
    } else if (child.nodeType === Node.TEXT_NODE && !Vtree.canIgnore(child)) {
      return child;
    }
  }
  return null;
}

/** The computed display value of a child of a table or row group */
function getTableChildDisplay(style: CssCascade.ElementStyle): string {
  const value = (name: string) => CssCascade.getProp(style, name)?.value;
  return `${
    Display.getComputedDisplayValue(
      value("display") as Css.Ident,
      value("position") as Css.Ident,
      value("float"),
      false,
    ).display
  }`;
}

function isCaptionOrColumn(display: string): boolean {
  return /^table-(caption|column)/.test(display);
}

/**
 * The template for the anonymous boxes that the table or row group needs, or
 * null: a row if it has table cells without a table row, or a row and a cell if
 * it has only other content. Captions and columns of a table are put before the
 * row, if they are before or after the content. This is not supported if there
 * is something else outside the anonymous row, e.g. other rows.
 */
function getAnonymousTableTemplate(
  isTable: boolean,
  element: Element,
  style: CssCascade.ElementStyle,
  styler: CssStyler.AbstractStyler,
): string | null {
  const pseudoMap = CssCascade.getStyleMap(style, "_pseudos");
  const getPseudoStyles = (name: string) => {
    const style = pseudoMap?.[name];
    const content = style && CssCascade.getProp(style, "content")?.value;
    return content && Vtree.nonTrivialContent(content) ? [style] : [];
  };
  let hasCaption = false;
  let hasContent = false;
  let hasCell = false;
  let contentEnded = false;
  for (const item of [
    ...getPseudoStyles("before"),
    ...element.childNodes,
    ...getPseudoStyles("after"),
  ]) {
    let display = "inline";
    if (item instanceof Element) {
      display = getTableChildDisplay(styler.getStyle(item, false));
    } else if (!(item instanceof Node)) {
      display = getTableChildDisplay(item);
    } else if (item.nodeType !== Node.TEXT_NODE || Vtree.canIgnore(item)) {
      continue;
    }
    if (display === "none") {
      continue;
    }
    if (isTable && item instanceof Element && isCaptionOrColumn(display)) {
      hasCaption = true;
      contentEnded = hasContent;
      continue;
    }
    // An element with `display: contents` may contain a caption or rows.
    if (contentEnded || /^(contents|table-(?!cell))/.test(display)) {
      // Usually at the first child, so not all rows of a table are looked at.
      return null;
    }
    hasContent = true;
    hasCell ||= display === "table-cell";
  }
  const prefix = hasCaption ? "table-caption-and-" : "table-";
  if (hasCell) {
    return `${prefix}row`;
  }
  return hasContent &&
    element.namespaceURI !== Base.NS.SVG &&
    element.namespaceURI !== Base.NS.MATHML &&
    !REPLACED_ELEMENTS.has(element.localName) &&
    element.localName !== "fieldset" && // The legend must be its child.
    !PseudoElement.getPseudoName(element)
    ? `${prefix}row-and-cell`
    : null;
}

// The elements whose content is not rendered as their children
const REPLACED_ELEMENTS = new Set([
  "audio",
  "button",
  "canvas",
  "embed",
  "iframe",
  "img",
  "input",
  "meter",
  "object",
  "progress",
  "select",
  "textarea",
  "video",
]);

/**
 * The element in whose first line ::marker of the list item generated as an
 * element is put (see ViewFactory.placeMarkerElement()), or null if the
 * native ::marker is used instead.
 */
function markerElementTarget(
  element: Element,
  pseudos: CssCascade.ElementStyleMap,
  styler: CssStyler.AbstractStyler,
  context: Exprs.Context,
  writingMode: string,
  direction: string,
): Element | null {
  // The inside marker before a block is in its own line, as the native one
  // is
  if (
    (pseudos["marker"]["list-style-position"] as CssCascade.CascadeValue)
      ?.value !== Css.ident.outside
  ) {
    return element;
  }
  const value = (
    style: CssCascade.ElementStyle,
    name: string,
  ): Css.Val | undefined => {
    const val = CssCascade.getProp(style, name)?.value;
    return val && !Css.isDefaultingValue(val) ? val : undefined;
  };
  const isOutOfFlow = (style: CssCascade.ElementStyle): boolean => {
    const float = value(style, "float");
    const position = value(style, "position");
    const flow = value(style, "flow-into");
    return (
      (!!float && float !== Css.ident.none) ||
      (!!position &&
        position !== Css.ident.static &&
        position !== Css.ident.relative) ||
      (!!flow && flow !== Css.ident.none)
    );
  };
  let target = element;
  let targetPseudos: CssCascade.ElementStyleMap | undefined = pseudos;
  for (;;) {
    // The outside marker before ::before is in the line of ::before, unless
    // ::before is a block
    const before = targetPseudos?.["before"];
    if (
      before &&
      Vtree.nonTrivialContent(
        (before["content"] as CssCascade.CascadeValue | undefined)?.value,
      ) &&
      !isOutOfFlow(before)
    ) {
      return Display.isInlineLevel(value(before, "display") ?? Css.ident.inline)
        ? target
        : null;
    }
    const child = firstContentChild(target, styler);
    if (child?.nodeType !== Node.ELEMENT_NODE) {
      break;
    }
    const block = child as Element;
    const style = styler.getStyle(block, false);
    const display = value(style, "display") ?? Css.ident.inline;
    if (Display.isInlineLevel(display)) {
      break;
    }
    if (
      (display !== Css.ident.block && display !== Css.ident.flow_root) ||
      isOutOfFlow(style)
    ) {
      // E.g., a table, a nested list, or a block out of the flow
      return null;
    }
    if (
      block.namespaceURI !== Base.NS.XHTML ||
      REPLACED_ELEMENTS.has(block.localName) ||
      block.getAttribute("data-math-typeset") === "true" ||
      (value(style, "behavior") ?? Css.ident.none) !== Css.ident.none
    ) {
      // A block whose content is not rendered as its children, e.g., SVG
      return null;
    }
    if (
      ["overflow-x", "overflow-y"].some(
        (name) =>
          (value(style, name) ?? Css.ident.visible) !== Css.ident.visible,
      )
    ) {
      // The block would clip the marker
      return null;
    }
    const blockDirection = value(style, "direction");
    if (
      CssCascade.resolveWritingMode(
        style as { [key: string]: CssCascade.CascadeValue },
        context,
        writingMode,
      ) !== writingMode ||
      (blockDirection && blockDirection.toString() !== direction)
    ) {
      // The lines of a block in another writing mode or direction do not
      // start at the start edge of the list item
      return null;
    }
    target = block;
    targetPseudos = CssCascade.getStyleMap(style, "_pseudos");
  }
  // An empty block has no line for the marker
  return target === element || firstContentChild(target, styler)
    ? target
    : null;
}

// Inherited properties that the browser's style of ::marker generated as an
// element sets (see VivliostylePolyfillCss), the ones on which the line of
// the marker depends, and shorthands of other ones
const markerOwnInheritedProps = new Set([
  "direction",
  "font-variant",
  "font-variant-numeric",
  "text-indent",
  "text-wrap",
  "writing-mode",
]);

/**
 * Make ::marker moved from the list item to the block that it starts with
 * (see ViewFactory.placeMarkerElement()) inherit the properties from the
 * list item, as the native ::marker does, instead of from the block, unless
 * the marker has its own value. The inherited values are compared on probes
 * with the font size of the marker in the list item and in the block, since
 * some of them depend on the font size, e.g., a line height given as a
 * number.
 */
function inheritMovedMarkerStyle(
  marker: HTMLElement,
  listItem: Element,
  parent: Element,
  ownStyle: CssCascade.ElementStyle,
  computedStyle: { [key: string]: Css.Val },
): void {
  const document = marker.ownerDocument;
  // The probes carry the marker's own values relative to the parent's, e.g.,
  // a percentage or `bolder`
  const relativeProps = ["font-size", "font-weight"];
  const probes = [listItem, parent].map((container) => {
    const probe = document.createElementNS(
      Base.NS.XHTML,
      "span",
    ) as HTMLElement;
    for (const name of relativeProps) {
      const value = marker.style.getPropertyValue(name);
      if (value) {
        probe.style.setProperty(name, value);
      }
    }
    container.appendChild(probe);
    return probe;
  });
  const [listItemStyle, parentStyle] = probes.map((probe) =>
    document.defaultView.getComputedStyle(probe),
  );
  // `inherit` and `unset` inherit from the list item too
  const isOwn = (value: Css.Val | undefined): boolean =>
    !!value &&
    !(value instanceof Css.Ident && /^(inherit|unset)$/i.test(value.name));
  for (const name in CssCascade.inheritedProps) {
    if (
      // The probe in the list item has the marker's own value resolved
      // against the list item
      !relativeProps.includes(name) &&
      (isOwn(computedStyle[name]) ||
        // The polyfilled ones are not in the computed style
        isOwn(CssCascade.getProp(ownStyle, name)?.value) ||
        markerOwnInheritedProps.has(name))
    ) {
      continue;
    }
    const value = listItemStyle.getPropertyValue(name);
    if (value !== parentStyle.getPropertyValue(name)) {
      marker.style.setProperty(name, value);
    }
  }
  for (const probe of probes) {
    probe.remove();
  }
}

/**
 * Whether each image of `list-style-image` has a natural size, or null if it
 * could not be loaded, by URL (see ViewFactory.checkMarkerImage()).
 */
const markerImagesSized = new Map<string, boolean | null>();

/**
 * How the image of `list-style-image` is shown as the marker:
 * - "content": as `content: <image> " "` of the native ::marker
 * - "native": as the `list-style-image` of the list item
 * - "element": as `list-style-image` in a ::marker generated as an element, or
 *   "native" if it cannot be placed (see ViewFactory.placeMarkerElement())
 *
 * `content` has no default size for an image without a natural size, e.g., an
 * SVG image with neither `width` nor `height`, or a gradient, unlike
 * `list-style-image` (Issue #2696). However, the space that Chromium puts
 * after the image of `list-style-image` is not enlarged by `zoom`, so it is
 * lost in the zoomed view (see `--viv-outputPixelRatio`).
 * @returns null if the marker is not the image of `list-style-image`
 */
function markerImageMethod(computedStyle: {
  [key: string]: Css.Val;
}): "content" | "native" | "element" | null {
  const image = CssCascade.getMarkerListStyleImage(
    computedStyle["--viv-marker-content"],
  );
  if (!image) {
    return null;
  }
  if (Base.browserType !== "chromium") {
    return "native";
  }
  if (!(image instanceof Css.URL)) {
    // Only the browser knows whether the image of another function, e.g.,
    // `image-set()`, can be shown
    return /-gradient$/.test((image as Css.Func).name) &&
      CSS.supports("list-style-image", image.toString())
      ? "element"
      : "native";
  }
  const sized = markerImagesSized.get(image.url);
  return sized ? "content" : sized === null ? "native" : "element";
}

/**
 * Whether the marker is left to the `list-style-image` of the list item, if it
 * is not generated as an element (see markerImageMethod())
 */
function usesListStyleImage(computedStyle: { [key: string]: Css.Val }) {
  const method = markerImageMethod(computedStyle);
  return method === "native" || method === "element";
}

function applyWebKitMarkerFallback(computedStyle: {
  [key: string]: Css.Val;
}): boolean {
  if (Base.browserType !== "webkit") {
    return false;
  }

  const markerContent = computedStyle["--viv-marker-content"];
  if (!markerContent) {
    return false;
  }

  const listStyleImage = getWebKitMarkerListStyleImage(markerContent);
  if (listStyleImage) {
    computedStyle["list-style-type"] = Css.ident.none;
    computedStyle["list-style-image"] = listStyleImage;
    delete computedStyle["--viv-marker-content"];
    return true;
  }

  const listStyleType = getWebKitMarkerListStyleType(markerContent);
  if (listStyleType) {
    computedStyle["list-style-type"] = listStyleType;
    computedStyle["list-style-image"] = Css.ident.none;
    return true;
  }

  return false;
}

function textTransformForNode(context: Vtree.NodeContext) {
  const parent = context.sourceNode.parentElement?.localName;
  return parent === "style" ||
    parent === "script" ||
    parent === "textarea" ||
    parent === "option"
    ? undefined
    : context.inheritedProps["text-transform"];
}

function precedingInlineText(context: Vtree.NodeContext): string {
  const parent = context.parent?.viewNode;
  if (!parent) return "";
  const last = parent.lastChild;
  if (last) return TextPolyfill.inlineNeighbor(last, true, true)?.data ?? "";
  return context.parent.inline
    ? (TextPolyfill.inlineNeighbor(parent, true)?.data ?? "")
    : "";
}

export type CustomRenderer = (
  p1: Element,
  p2: Element,
  p3: { [key: string]: Css.Val },
) => Task.Result<Element | null>;

export interface CustomRendererFactory {
  makeCustomRenderer(xmldoc: XmlDoc.XMLDocHolder): CustomRenderer;
}

/**
 * Creates an epubReadingSystem object in the iframe.contentWindow.navigator
 * when load event fires.
 */
export function initIFrame(iframe: HTMLIFrameElement): void {
  iframe.addEventListener(
    "load",
    () => {
      // the load event fires only when the iframe has a browsing context
      iframe.contentWindow!.navigator["epubReadingSystem"] = {
        name: "adapt",
        version: "0.1",
        layoutStyle: "paginated",
        hasFeature: function (name, version) {
          switch (name) {
            case "mouse-events":
              return true;
          }
          return false;
        },
      };
    },
    false,
  );
}

/**
 * Chromium does not apply the zoom of the page containers, which emulates a
 * high pixel ratio, to embedded documents when it prints them. Set the same
 * zoom in the document. (Issue #2726)
 */
export function zoomEmbeddedDocumentInPrint(
  element: HTMLIFrameElement | HTMLObjectElement,
  zoom: number,
): void {
  element.addEventListener("load", () => {
    // null if the document is of another origin
    const doc = element.contentDocument;
    if (doc?.documentElement) {
      const rootZoom =
        parseFloat(
          doc.defaultView?.getComputedStyle(doc.documentElement)["zoom"],
        ) || 1;
      const style = doc.createElementNS(Base.NS.XHTML, "style");
      style.textContent = `@media print { :root { zoom: ${zoom * rootZoom} !important } }`;
      (doc.head ?? doc.documentElement).appendChild(style);
    }
  });
}

export interface StylerProducer {
  getStylerForDoc(xmldoc: XmlDoc.XMLDocHolder): CssStyler.AbstractStyler;
}

/**
 * Whether percentage block sizes of the children of an element with the
 * display value resolve against it: not for boxless and non-atomic inline
 * elements, which are not containing blocks.
 */
function isPercentageBasis(
  elem: Element,
  display: string | null | undefined,
): boolean {
  return (
    // Has a viewport of its own, although it is inline by default
    elem.localName === "svg" ||
    !/^(contents|inline|ruby(-.*)?)$/.test(Display.normalizeDisplay(display))
  );
}

/**
 * The element of the containing block of an in-flow element in the view.
 */
function getContainingBlockElement(elem: Element): Element | null {
  let parent = elem.parentElement;
  while (
    parent &&
    !isPercentageBasis(
      parent,
      parent.ownerDocument.defaultView?.getComputedStyle(parent).display,
    )
  ) {
    parent = parent.parentElement;
  }
  return parent;
}

/**
 * Returns whether a percentage block size of the element resolves, i.e. the
 * block sizes of its containing blocks up to the column are definite as
 * specified lengths or resolving percentages. Other block sizes, e.g. auto
 * or max-content, are treated as indefinite.
 */
function isPercentageBlockSizeDefinite(
  elem: Element,
  blockSizeP: string,
  columnElement: Element,
): boolean {
  let parent = getContainingBlockElement(elem);
  for (
    ;
    parent && parent !== columnElement;
    parent = getContainingBlockElement(parent)
  ) {
    const size = Base.getCSSProperty(parent, blockSizeP);
    if (!size.includes("%")) {
      return isDefiniteBlockSize(size);
    }
  }
  // The column has a definite block size.
  return !!parent;
}

/**
 * Whether a block size is not `auto` or a content-based keyword. A percentage
 * is definite only when isPercentageBlockSizeDefinite() returns true.
 */
function isDefiniteBlockSize(size: string): boolean {
  return /\d/.test(size) && !/content/.test(size);
}

/**
 * Replace the percentages in the block size properties of a box with lengths.
 * They are rounded down, so that boxes that fill a page together still do.
 * Absolutely positioned boxes are left as they are, because they may have
 * another containing block.
 */
function resolvePercentageBlockSizes(
  elem: Element,
  blockSizeP: string,
  containingBlockSize: number,
): void {
  if (/^(absolute|fixed)$/.test(Base.getCSSProperty(elem, "position"))) {
    return;
  }
  for (const prop of [blockSizeP, `min-${blockSizeP}`, `max-${blockSizeP}`]) {
    const value = Base.getCSSProperty(elem, prop);
    if (value.includes("%")) {
      const resolved = value.replace(
        /([\d.]+)%/g,
        (_, percentage) =>
          `${Math.floor(Number(percentage) * containingBlockSize) / 100}px`,
      );
      Base.setCSSProperty(elem, prop, resolved);
    }
  }
}

/**
 * The total size of the padding and border of a box in its block direction
 */
function getBlockEdgeSize(
  style: CSSStyleDeclaration,
  vertical: boolean,
): number {
  const edges = vertical
    ? [
        style.paddingLeft,
        style.paddingRight,
        style.borderLeftWidth,
        style.borderRightWidth,
      ]
    : [
        style.paddingTop,
        style.paddingBottom,
        style.borderTopWidth,
        style.borderBottomWidth,
      ];
  return edges.reduce((size, edge) => size + parseFloat(edge), 0);
}

/**
 * The size of the content box of an element limited by its `max-height`
 * (vertical) or `max-width`, or Infinity if not limited by a length.
 */
function getMaxContentBoxSize(elem: Element | null, vertical: boolean): number {
  const style = elem && elem.ownerDocument.defaultView?.getComputedStyle(elem);
  const maxSize = style?.[vertical ? "maxHeight" : "maxWidth"];
  if (!maxSize?.endsWith("px")) {
    return Infinity;
  }
  const minSize = style[vertical ? "minHeight" : "minWidth"];
  const size = Math.max(
    parseFloat(maxSize),
    minSize.endsWith("px") ? parseFloat(minSize) : 0,
  );
  return style.boxSizing === "border-box"
    ? Math.max(size - getBlockEdgeSize(style, !vertical), 0)
    : size;
}

/**
 * Limit the inline size of an orthogonal flow in the view so that its margin
 * box fits in the page area, and its text wraps there. (Issue #2647, #2550)
 * The maximum size of its containing block limits it too. (Issue #2594)
 */
export function limitOrthogonalSize(
  elem: Element,
  vertical: boolean,
  { pageAreaWidth, pageAreaHeight }: Exprs.Context,
): void {
  const pageAreaSize = vertical ? pageAreaHeight : pageAreaWidth;
  const style = elem.ownerDocument.defaultView?.getComputedStyle(elem);
  if (
    pageAreaSize == null ||
    !style ||
    LayoutHelper.REPLACED_OR_CONTROL.test(elem.localName)
  ) {
    return;
  }
  const maxSizeName = vertical ? "max-height" : "max-width";
  const maxSize = style.getPropertyValue(maxSizeName);
  if (maxSize !== "none" && !/\d/.test(maxSize)) {
    return; // content-based keyword
  }
  let available = Display.isAbsolutelyPositioned(Css.getName(style.position))
    ? pageAreaSize
    : Math.min(
        pageAreaSize,
        getMaxContentBoxSize(getContainingBlockElement(elem), vertical),
      );
  for (const margin of vertical
    ? ["margin-top", "margin-bottom"]
    : ["margin-left", "margin-right"]) {
    // The used value of an auto margin depends on the content, which is not
    // there yet.
    if (Base.getCSSProperty(elem, margin) !== "auto") {
      available -= parseFloat(style.getPropertyValue(margin));
    }
  }
  if (style.boxSizing !== "border-box") {
    available -= getBlockEdgeSize(style, !vertical);
  }
  const limit = `${Math.max(available, 0)}px`;
  Base.setCSSProperty(
    elem,
    maxSizeName,
    maxSize === "none" ? limit : `min(${maxSize}, ${limit})`,
  );
}

let wrapBeforeAfterSupported: boolean | undefined;

/**
 * Whether the browser supports the `wrap-before` and `wrap-after` properties.
 * Where it does not, they are not passed to the browser, but polyfilled for
 * inline boxes by ViewFactory.applyWrapBeforeAfter().
 */
function supportsWrapBeforeAfter(): boolean {
  wrapBeforeAfterSupported ??= Base.checkIfPropertySupported("", "wrap-before");
  return wrapBeforeAfterSupported;
}

/**
 * The polyfilled `wrap-before` or `wrap-after` value: "avoid" for `avoid` and
 * `avoid-line`, "line" for `line`, or null for the others (`auto`, and
 * `avoid-flex` and `flex`, which apply to flex items only).
 */
function getPolyfilledWrapValue(value: Css.Val | undefined): string | null {
  switch (value instanceof Css.Ident ? value.name.toLowerCase() : null) {
    case "avoid":
    case "avoid-line":
      return "avoid";
    case "line":
      return "line";
    default:
      return null;
  }
}

// Inline-level elements that are atomic, or have no content of their own,
// even with `display: inline`
const atomicInlineTags = new Set([
  ...Object.keys(Base.mediaTags),
  "br",
  "button",
  "input",
  "meter",
  "progress",
  "select",
  "textarea",
  "wbr",
]);

function isInlineWrapper(display: Css.Val): boolean {
  return /^(inline|inline flow|flow inline|contents)$/i.test(
    display.toString(),
  );
}

/** Box and layout properties, which do not apply to `::first-line` */
const notFirstLineProps =
  /^(margin|padding|border|inset|(top|right|bottom|left|display|position|float|clear|writing-mode|direction)$)/;

/**
 * Whether the property on `::first-letter` takes priority over the same
 * property on the inline boxes that the first letter is in.
 */
function isOverriddenByFirstLetter(name: string): boolean {
  return CssCascade.isInherited(name) && !name.startsWith("--");
}

/**
 * Override the properties of an inline box that `::first-letter` specifies.
 * `::first-letter` is inside the inline boxes that the first letter is in, but
 * its view is outside them. (Issue #2514)
 */
function giveWayToFirstLetter(
  computedStyle: { [key: string]: Css.Val },
  letterStyle: { [key: string]: Css.Val },
): void {
  if (
    Display.isAbsolutelyPositioned(computedStyle["position"] as Css.Ident) ||
    isFloatSide(computedStyle["float"])
  ) {
    return; // not in the first letter
  }
  const isUnset = (name: string, noneValue: string) =>
    !letterStyle[name] ||
    CssCascade.hasKeywordName(letterStyle[name], "initial") ||
    CssCascade.hasKeywordName(letterStyle[name], "unset") ||
    CssCascade.hasKeywordName(letterStyle[name], noneValue);
  const hasBackground =
    !isUnset("background-color", "transparent") ||
    !isUnset("background-image", "none");
  for (const name of Object.keys(computedStyle)) {
    if (name.startsWith("background-")) {
      if (hasBackground) {
        computedStyle[name] = Css.ident.initial;
      }
      continue;
    }
    const letterValue = letterStyle[name];
    if (
      !letterValue ||
      !isOverriddenByFirstLetter(name) ||
      CssCascade.isInheritingValue(name, letterValue) ||
      (Css.isDefaultingValue(letterValue) &&
        !CssCascade.hasKeywordName(letterValue, "initial"))
    ) {
      continue;
    }
    if (name === "font-size") {
      const value = computedStyle[name];
      const isRelative = (val: Css.Val) =>
        val instanceof Css.Numeric
          ? /^(%|em|ex|cap|ch|ic|lh)$/.test(val.unit)
          : val instanceof Css.Ident
            ? /^(larger|smaller)$/i.test(val.name)
            : !(val instanceof Css.Num); // not `0`
      if (isRelative(letterValue)) {
        if (
          letterValue instanceof Css.Numeric &&
          /^(%|em)$/.test(letterValue.unit) &&
          value instanceof Css.Numeric &&
          !isRelative(value)
        ) {
          const ratio =
            letterValue.unit === "%" ? letterValue.num / 100 : letterValue.num;
          computedStyle[name] = new Css.Numeric(value.num * ratio, value.unit);
        }
        continue;
      }
    }
    // Set the value: a link or <b> has a style of the browser to override
    computedStyle[name] = Css.ident.inherit;
  }
}

/**
 * Resolve `inherit` of properties that are not inherited by default, from the
 * parent in the source. This is only for elements whose parent in the view is
 * another one: floats, which can get a wrapper, running elements, elements in
 * the generated boxes of a table, and roots, e.g. page floats and footnotes.
 * (Issue #3003)
 * @param computeStyle Returns the physical properties of a cascaded style.
 */
export function inheritFromSource(
  computedStyle: { [key: string]: Css.Val },
  nodeContext: Vtree.NodeContext,
  mainStyler: CssStyler.AbstractStyler,
  computeStyle: (style: CssCascade.ElementStyle) => {
    [key: string]: Css.Val;
  },
): void {
  if (
    nodeContext.parent &&
    !nodeContext.floatSide &&
    computedStyle["position"] !== Css.ident.fixed && // also running elements
    !/^-vivliostyle-table-/.test(
      (nodeContext.parent.viewNode as Element)?.className,
    )
  ) {
    return;
  }
  const { inherit, initial } = Css.ident;
  for (const name in computedStyle) {
    if (
      name === "display" || // Another table cell would not be laid out as such.
      CssCascade.isInherited(name)
    ) {
      continue;
    }
    let node: Node | null = nodeContext.sourceNode;
    let shadow = nodeContext.shadowContext;
    while (node && computedStyle[name] === inherit) {
      if (shadow?.root === node) {
        node = shadow.owner;
        shadow = shadow.parentShadow;
      } else {
        node = node.parentNode;
      }
      if (shadow?.root !== node || !node) {
        const styler = (shadow?.styler ??
          mainStyler) as CssStyler.AbstractStyler;
        computedStyle[name] =
          (node?.nodeType === 1 &&
            computeStyle(styler.getStyle(node as Element, false))[name]) ||
          initial;
      }
    }
  }
}

function isScrollContainer(computedStyle: { [key: string]: Css.Val }): boolean {
  return ["overflow-x", "overflow-y"].some((name) =>
    /^(hidden|auto|scroll|overlay)$/i.test(String(computedStyle[name])),
  );
}

/**
 * Browsers do not divide a scroll container between columns, but move it to
 * the next column as a whole. Clip the content of an in-flow block without
 * making it a scroll container, unless that can change its size, or hide
 * content that is scrolled in the block direction. (Issue #2746)
 */
function makeScrollContainerDivisible(
  nodeContext: Vtree.NodeContext,
  computedStyle: { [key: string]: Css.Val },
): void {
  const isSpecified = (name: string) =>
    !!computedStyle[name] && !/^(auto|none)$/.test(String(computedStyle[name]));
  const blockSize = nodeContext.vertical ? "width" : "height";
  if (
    nodeContext.inline ||
    nodeContext.floatSide ||
    atomicInlineTags.has((nodeContext.sourceNode as Element).localName) ||
    !isScrollContainer(computedStyle) ||
    Display.isListItem(nodeContext.display) ||
    !(
      nodeContext.flexBreaks ||
      /^(block|flow-root)$/.test(
        Display.normalizeDisplay(computedStyle["display"]),
      )
    ) ||
    Display.isAbsolutelyPositioned(computedStyle["position"] as Css.Ident) ||
    (isFlexOrGridItem(nodeContext) &&
      nodeContext.parent.flexBreaks !== "items") ||
    ["float", blockSize, "max-" + blockSize, "aspect-ratio"].some(isSpecified)
  ) {
    return;
  }
  for (const name of ["x", "y", "block", "inline", "clip-margin"]) {
    delete computedStyle["overflow-" + name];
  }
  computedStyle["overflow"] = Css.ident.clip;
  if (!nodeContext.flexBreaks) {
    computedStyle["display"] = Css.ident.flow_root;
  }
}

/**
 * Load the images in a value of a property.
 * @param fetchers the array to which the fetchers of the images are added
 */
function loadImages(
  value: Css.Val,
  fetchers: TaskUtil.Fetcher<string>[],
  crossOrigin: string | null = null,
): void {
  value.visit(
    new (class extends Css.FilterVisitor {
      override visitURL(url: Css.URL): Css.Val {
        const image = new Image();
        image.crossOrigin = crossOrigin;
        fetchers.push(
          Net.loadElement(image, Base.resolveWptResourceURL(url.url)),
        );
        return url;
      }
    })(),
  );
}

function isFloatSide(floatSide: Css.Val | null | undefined): boolean {
  return (
    floatSide instanceof Css.SpaceList ||
    floatSide === Css.ident.left ||
    floatSide === Css.ident.right ||
    floatSide === Css.ident.top ||
    floatSide === Css.ident.bottom ||
    floatSide === Css.ident.inline_start ||
    floatSide === Css.ident.inline_end ||
    floatSide === Css.ident.block_start ||
    floatSide === Css.ident.block_end ||
    floatSide === Css.ident.snap_block ||
    floatSide === Css.ident.snap_inline ||
    floatSide === Css.ident.inside ||
    floatSide === Css.ident.outside ||
    floatSide === Css.ident.footnote
  );
}

function isFlexOrGridItem(nodeContext: Vtree.NodeContext): boolean {
  let parent = nodeContext.parent;
  while (parent?.display === "contents") {
    parent = parent.parent;
  }
  return /(^|[ -])(flex|grid)( |$)/i.test(String(parent?.display));
}

export class ViewFactory
  extends Base.SimpleEventTarget
  implements Vtree.LayoutContext
{
  private static SVG_URL_ATTRIBUTES: string[] = [
    "color-profile",
    "clip-path",
    "cursor",
    "filter",
    "marker",
    "marker-start",
    "marker-end",
    "marker-mid",
    "fill",
    "stroke",
    "mask",
  ];
  private static svgLengthAttributeRegExp =
    /^([xy][12]?|[cdf][xy]|f?r|r[xy]|ref[XY]|width|height|marker(Width|Height)|textLength|startOffset|baseline-shift|font-size|(letter|word)-spacing|stroke-(width|dasharray|dashoffset))$/;
  private static FOOTNOTE_CALL_OWNER_ATTR = "data-viv-footnote-call-owner";
  document: Document;
  exprContentListener: Vtree.ExprContentListener;
  private computedStyleParentFontSizeOverride: number | null = null;
  private computedStyleParentLineHeightOverride: number | null = null;
  // The view element that the element being styled inherits from, if it is
  // not the parent view element: the list item, for ::marker moved to the
  // block that the list item starts with (see placeMarkerElement())
  private computedStyleParentViewNodeOverride: Element | null = null;

  // provided by layout
  ignoredAvoidBreakValue: string | null = null;
  nodeContext: Vtree.NodeContext | null = null;
  viewRoot: Element | null = null;
  isFootnote: boolean = false;
  sourceNode: Node | null = null;
  offsetInNode: number = 0;
  private creatingHiddenSVG: boolean = false;

  // computed
  // TODO: only set it on NodeContext
  viewNode: Element | Text | null = null;

  constructor(
    public readonly flowName: string,
    public readonly context: Exprs.Context,
    public readonly viewport: Viewport,
    public readonly styler: CssStyler.Styler,
    public readonly regionIds: string[] | null,
    public readonly xmldoc: XmlDoc.XMLDocHolder,
    public readonly docFaces: Font.DocumentFaces,
    public readonly footnoteStyle: CssCascade.ElementStyle,
    public readonly stylerProducer: StylerProducer,
    public readonly page: Vtree.Page,
    public readonly customRenderer: CustomRenderer,
    public readonly fallbackMap: { [key: string]: string },
    public readonly documentURLTransformer: Base.DocumentURLTransformer,
    public readonly pageProps?: { [key: string]: CssCascade.ElementStyle },
    public readonly cascadedPageStyle?: CssCascade.ElementStyle | null,
    private readonly semanticFootnoteFirstRefOffsets: Map<
      string,
      number
    > = new Map(),
    private readonly semanticFootnoteFirstRefOffsetsInitialized: {
      value: boolean;
    } = { value: false },
  ) {
    super();
    this.document = viewport.document;
    this.exprContentListener = styler.counterListener.getExprContentListener();
    if (!styler.validatorSet.whiteSpaceTrimUsed) {
      const inlineUsage = WhiteSpaceTrim.getInlineWhiteSpaceTrimUsage(
        xmldoc?.document,
      );
      if (inlineUsage === "used") {
        // Also catch trim values in inline style attributes up front, so view
        // generation can skip all trimming work when the document does not
        // use white-space-trim.
        styler.validatorSet.whiteSpaceTrimUsed = true;
      } else if (inlineUsage === "deferred") {
        styler.validatorSet.whiteSpaceTrimDeferred = true;
      }
    }
  }

  /** @override */
  clone(): Vtree.LayoutContext {
    return new ViewFactory(
      this.flowName,
      this.context,
      this.viewport,
      this.styler,
      this.regionIds,
      this.xmldoc,
      this.docFaces,
      this.footnoteStyle,
      this.stylerProducer,
      this.page,
      this.customRenderer,
      this.fallbackMap,
      this.documentURLTransformer,
      this.pageProps,
      this.cascadedPageStyle,
      this.semanticFootnoteFirstRefOffsets,
      this.semanticFootnoteFirstRefOffsetsInitialized,
    );
  }

  private getNormalFlowDisplay(
    style: CssCascade.ElementStyle,
    inheritedWritingMode?: string,
  ): Css.Ident | null {
    const display = PageType.getNormalFlowDisplay(style, this.context);
    if (
      display &&
      display.toString() !== "contents" &&
      inheritedWritingMode &&
      style["writing-mode"]
    ) {
      const mode = CssCascade.resolveWritingMode(
        { "writing-mode": CssCascade.getProp(style, "writing-mode") },
        this.context,
        inheritedWritingMode,
      );
      return Display.getComputedDisplayValue(
        display,
        Css.ident.static,
        Css.ident.none,
        false,
        mode !== inheritedWritingMode,
      ).display;
    }
    return display;
  }

  // An upcoming inline has no shadow tree yet. Inspect its generated
  // content in tree order without evaluating counters or creating views.
  private generatedFirstLetterText(
    style: CssCascade.ElementStyle | undefined,
    writingMode: string,
  ): boolean | null {
    if (!style) return null;
    const content = CssCascade.getProp(style, "content")?.value;
    if (!Vtree.nonTrivialContent(content)) return null;
    const display = this.getNormalFlowDisplay(style, writingMode);
    if (!display) return null;
    if (!isInlineWrapper(display)) return false;
    for (const item of content instanceof Css.SpaceList
      ? content.values
      : [content]) {
      if (item instanceof Css.URL) return false;
      if (!(item instanceof Css.Str) || !Vtree.canIgnoreText(item.str))
        return true;
    }
    return null;
  }

  /**
   * Look past comments and inline wrappers, stopping at atomic boxes and breaks.
   * @param anyContent whether an atomic inline box counts as text, and
   *     ignorable white space does not
   */
  hasFollowingInlineText(
    position: Vtree.NodeContext,
    anyContent: boolean = false,
  ): boolean {
    // Follow the same shadow:content slots as layout, without building views
    // or advancing the live position.
    const afterStyles = new Map<Node, CssCascade.ElementStyle>();
    let cursor = position.copy().modify();
    cursor.after = true;
    while (cursor.parent?.firstPseudo === position.firstPseudo) {
      // nextPositionInTree may update the resumed sibling's box offset.
      cursor.shadowSibling?.copy();
      const next = this.nextPositionInTree(cursor, null);
      if (!next || next.firstPseudo !== position.firstPseudo) {
        return false;
      }
      cursor = next;
      if (cursor.after) {
        if (anyContent && !cursor.inline) {
          return false; // the end of the containing block
        }
        const after = this.generatedFirstLetterText(
          afterStyles.get(cursor.sourceNode),
          cursor.writingMode,
        );
        if (after !== null) return after;
        continue;
      }
      const node = cursor.sourceNode;
      if (node.nodeType === Node.TEXT_NODE) {
        if (anyContent) {
          if (Vtree.canIgnore(node, cursor.whitespace)) {
            continue;
          }
          if (
            cursor.lineBreaksPreserved &&
            /^[ \t]*\n/.test(node.textContent)
          ) {
            return false; // the line ends before the text
          }
        }
        return true;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) {
        continue;
      }
      const element = node as Element;
      const styler = cursor.shadowContext?.styler ?? this.styler;
      const style = styler.getStyle(element, false);
      const display = this.getNormalFlowDisplay(
        CssCascade.flattenCascadedStyle(
          style,
          this.context,
          this.regionIds,
          this.isFootnote,
        ),
        cursor.writingMode,
      );
      if (!display) {
        cursor = cursor.modify();
        cursor.after = true;
      } else if (
        (atomicInlineTags.has(element.localName) &&
          !(anyContent && element.localName === "wbr")) ||
        !isInlineWrapper(display)
      ) {
        return (
          anyContent &&
          element.localName !== "br" &&
          Display.isInlineLevel(display)
        );
      } else if (cursor.shadowContext && PseudoElement.getPseudoName(element)) {
        // The slot can resume at an existing ::after whose content has
        // not yet been materialized (e.g. after a whitespace-only child).
        const generated = this.generatedFirstLetterText(
          style,
          cursor.writingMode,
        );
        if (generated !== null) return generated;
      } else if (!cursor.nodeShadow) {
        const pseudos = this.getPseudoMap(
          style,
          this.regionIds,
          this.isFootnote,
          cursor,
          this.context,
        );
        const before = this.generatedFirstLetterText(
          pseudos?.before,
          cursor.writingMode,
        );
        if (before !== null) return before;
        if (pseudos?.after) afterStyles.set(element, pseudos.after);
      }
    }
    return false;
  }

  /**
   * Find the first box inside an element that is not a plain inline box.
   * @return null if there is text before it, or undefined if there is no
   *     content at all
   */
  private findFirstBox(
    root: Element,
    styler: CssStyler.AbstractStyler,
    writingMode: string,
  ): { element: Element; display: Css.Val } | null | undefined {
    for (let child = root.firstChild; child; child = child.nextSibling) {
      if (Vtree.canIgnore(child)) {
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) {
        return null;
      }
      const element = child as Element;
      const elementStyle = styler.getStyle(element, false);
      const style = CssCascade.flattenCascadedStyle(
        elementStyle,
        this.context,
        this.regionIds,
        this.isFootnote,
      );
      const display = this.getNormalFlowDisplay(style, writingMode);
      if (!display) {
        continue; // not displayed, or out of flow
      }
      const isAtomic =
        atomicInlineTags.has(element.localName) &&
        element.localName !== "picture"; // its image is the box
      if (isAtomic && Display.normalizeDisplay(display) === "contents") {
        continue; // not displayed
      }
      if (isAtomic || !isInlineWrapper(display)) {
        return { element, display };
      }
      const pseudoMap = CssCascade.getStyleMap(elementStyle, "_pseudos");
      const hasGeneratedText = (name: string) =>
        this.generatedFirstLetterText(pseudoMap?.[name], writingMode) !== null;
      if (hasGeneratedText("before")) {
        return null;
      }
      const box = this.findFirstBox(element, styler, writingMode);
      if (box !== undefined) {
        return box;
      }
      if (hasGeneratedText("after")) {
        return null;
      }
    }
    return undefined;
  }

  /**
   * If the first letter or the first line of an element is in a block inside
   * it, or the first letter is in a ruby, give that box the style of the
   * pseudo-element, unless it has its own. The box then generates the
   * pseudo-element. (Issue #2431, Issue #2432, Issue #2486, Issue #2623)
   * @return true if the element does not generate the pseudo-element itself
   */
  private passFirstPseudoToChild(
    name: "first-letter" | "first-line",
    nodeContext: Vtree.NodeContext,
    element: Element,
    display: Css.Val,
    style: CssCascade.ElementStyle,
    styler: CssStyler.AbstractStyler,
    pseudoMap: CssCascade.ElementStyleMap,
  ): boolean {
    const isFirstLine = name === "first-line";
    const elementDisplay = Display.normalizeDisplay(display);
    if (
      /^contents$|(flex|grid|table)$/.test(elementDisplay) ||
      (isFirstLine && elementDisplay.startsWith("ruby"))
    ) {
      return true; // not a block container
    }
    const textBefore = this.generatedFirstLetterText(
      pseudoMap["before"],
      nodeContext.writingMode,
    );
    const box = textBefore
      ? null
      : this.findFirstBox(element, styler, nodeContext.writingMode);
    if (!box || (isFirstLine && Display.isInlineLevel(box.display))) {
      return false;
    }
    const boxDisplay = Display.normalizeDisplay(box.display);
    const isRuby = /^ruby(-base(-container)?)?$/.test(boxDisplay);
    if (
      textBefore === null &&
      // "inline" is an inline list item here
      (isRuby || /^(block|flow-root|list-item|inline)$/.test(boxDisplay)) &&
      !atomicInlineTags.has(box.element.localName)
    ) {
      const boxStyle = styler.getStyle(box.element, false);
      const boxPseudos = CssCascade.getMutableStyleMap(boxStyle, "_pseudos");
      if (!boxPseudos[name]) {
        const pseudoStyle = {
          ...CssCascade.getStyleMap(style, "_pseudos")[name],
        };
        if (isRuby) {
          // Keep the letter with its annotation
          delete pseudoStyle["float"];
        } else if (!isFirstLine && style["--viv-initialLetter"]) {
          boxStyle["--viv-initialLetter"] = style["--viv-initialLetter"];
        }
        boxPseudos[name] = pseudoStyle;
      }
    }
    return true;
  }

  /** Where a flex container with an automatic block size can be broken */
  private getFlexBreaks(
    nodeContext: Vtree.NodeContext,
    element: Element,
    styler: CssStyler.AbstractStyler,
    computedStyle: { [key: string]: Css.Val },
  ): Vtree.NodeContext["flexBreaks"] {
    // `inherit` is not resolved, so that the container is kept whole.
    const getKeyword = (name: string, initial: string) => {
      const value = String(computedStyle[name] ?? initial).toLowerCase();
      return /^(initial|unset)$/.test(value) ? initial : value;
    };
    const direction = getKeyword("flex-direction", "row");
    const wrap = getKeyword("flex-wrap", "nowrap");
    const isColumn = direction === "column" && wrap === "nowrap";
    const pseudos = CssCascade.getStyleMap(
      styler.getStyle(element, false),
      "_pseudos",
    );
    if (
      !(isColumn || (/^row(-reverse)?$/.test(direction) && wrap === "wrap")) ||
      computedStyle[nodeContext.vertical ? "width" : "height"] ===
        Css.ident.inherit ||
      // An orthogonal flow
      (nodeContext.parent &&
        nodeContext.parent.vertical !== nodeContext.vertical) ||
      pseudos?.["before"]?.["order"] ||
      pseudos?.["after"]?.["order"] ||
      Array.from(element.childNodes).some((child) => {
        if (child.nodeType !== Node.ELEMENT_NODE) {
          // Text beside other items
          return !isColumn && !Vtree.canIgnore(child);
        }
        const { order, display } = styler.getStyle(child as Element, false);
        return order || String(display?.value) === "contents";
      })
    ) {
      return null;
    }
    return isColumn ? "items" : "lines";
  }

  private readonly firstChildPageTypes = new Map<Element, string | null>();

  /** The page name that an element starts with because of its descendants */
  private getFirstChildPageType(
    element: Element,
    styler: CssStyler.AbstractStyler,
  ): string | null {
    const { context } = this;
    let pageType = this.firstChildPageTypes.get(element);
    if (pageType === undefined) {
      const child = PageType.getStartPageTypeElement(element, styler, context);
      pageType =
        child &&
        PageType.getExplicitPageType(styler.getStyle(child, false), context);
      this.firstChildPageTypes.set(element, pageType);
    }
    return pageType;
  }

  /**
   * Apply the `page` property of an in-flow block-level box, and break before
   * the box if its page name differs from that of the content before it.
   */
  private applyPageType(
    nodeContext: Vtree.NodeContext,
    element: Element,
    computedStyle: { [key: string]: Css.Val },
  ): void {
    const { cascade } = this.styler;
    const pageVal = computedStyle["page"];
    const specifiedPageType =
      pageVal && !Css.isDefaultingValue(pageVal) ? pageVal.toString() : null;
    const hasExplicitPageType =
      !!specifiedPageType && specifiedPageType.toLowerCase() !== "auto";
    let pageType = nodeContext.pageType;
    if (hasExplicitPageType) {
      pageType = nodeContext.pageType = specifiedPageType;
    } else if (
      !nodeContext.parent &&
      (nodeContext.shadowContext ||
        nodeContext.display === "table-header-group" ||
        nodeContext.display === "table-footer-group")
    ) {
      // Keep currentPageType for shadowContext (Fix for issue #1233)
      pageType = nodeContext.pageType = cascade.currentPageType;
    }
    if (nodeContext.fragmentIndex !== 1) {
      if (hasExplicitPageType) {
        pageType = cascade.currentPageType ?? pageType;
      }
    } else if (
      hasExplicitPageType ||
      nodeContext.flexContainer ||
      nodeContext.flexBreaks === "lines" ||
      (cascade.currentPageType !== pageType && !nodeContext.shadowContext)
    ) {
      // The box starts with the page name of its first child.
      const styler = nodeContext.shadowContext?.styler ?? this.styler;
      pageType =
        this.getFirstChildPageType(
          element,
          styler as CssStyler.AbstractStyler,
        ) ?? pageType;
    }
    this.syncPageTypeBoundary(nodeContext, pageType);
    if (nodeContext.flexContainer || nodeContext.flexBreaks === "lines") {
      // There is no page break between items side by side, so all the contents
      // have the same page name.
      nodeContext.pageType = undefined;
    }
  }

  private syncPageTypeBoundary(
    nodeContext: Vtree.NodeContext,
    pageType: string | null,
  ): void {
    const { cascade } = this.styler;
    if (cascade.currentPageType === pageType) {
      return;
    }
    if (
      nodeContext.fragmentIndex === 1 &&
      !Break.isSpreadBreakValue(nodeContext.breakBefore)
    ) {
      nodeContext.breakBefore = "page";
    }
    // Fix for issue #1309
    if (pageType !== cascade.previousPageType) {
      cascade.previousPageType = cascade.currentPageType;
    }
    cascade.currentPageType = pageType;
  }

  private syncTextNodePageTypeBoundary(nodeContext: Vtree.NodeContext): void {
    if (
      nodeContext.sourceNode.nodeType !== Node.TEXT_NODE ||
      Vtree.canIgnore(nodeContext.sourceNode) ||
      nodeContext.fragmentIndex !== 1 ||
      nodeContext.pageType === undefined
    ) {
      return;
    }
    this.syncPageTypeBoundary(nodeContext, nodeContext.pageType);
  }

  private syncSemanticFootnoteCounterToTarget(element: Element): void {
    if (
      element.localName !== "a" ||
      !SemanticFootnote.isSemanticFootnoteNoterefElement(element) ||
      !SemanticFootnote.shouldGenerateSemanticFootnote(
        element,
        this.xmldoc.url,
        (noteref) => this.xmldoc.getElementOffset(noteref),
        this.semanticFootnoteFirstRefOffsets,
        this.semanticFootnoteFirstRefOffsetsInitialized,
      )
    ) {
      return;
    }
    const footnoteCounter = element.getAttribute(
      CssCascade.FOOTNOTE_COUNTER_ATTR,
    );
    if (!footnoteCounter) {
      return;
    }
    const target = SemanticFootnote.resolveSemanticFootnoteTarget(
      element,
      this.xmldoc.url,
      (reference) => this.xmldoc.getElement(reference),
    );
    if (target) {
      target.setAttribute(CssCascade.FOOTNOTE_COUNTER_ATTR, footnoteCounter);
    }
  }

  createPseudoelementShadow(
    nodeContext: Vtree.NodeContext,
    element: Element,
    isRoot: boolean,
    cascStyle: CssCascade.ElementStyle,
    computedStyle: { [key: string]: Css.Val },
    styler: CssStyler.AbstractStyler,
    context: Exprs.Context,
    parentShadow: Vtree.ShadowContext | null,
    subShadow: Vtree.ShadowContext | null,
  ): Vtree.ShadowContext | null {
    const pseudoMap = this.getPseudoMap(
      cascStyle,
      this.regionIds,
      this.isFootnote,
      nodeContext,
      context,
    );
    if (
      !pseudoMap ||
      // The value would be lost if its text were in a pseudo-element
      // (Issue #2513)
      element.localName === "textarea"
    ) {
      return subShadow;
    }
    const addedNames: string[] = [];
    const root = PseudoElement.document.createElementNS(Base.NS.SHADOW, "root");
    let att = root;
    const suppressSemanticNoterefContent =
      SemanticFootnote.isSemanticFootnoteNoterefElement(element) &&
      !!pseudoMap["footnote-call"] &&
      Vtree.nonTrivialContent(
        (pseudoMap["footnote-call"]["content"] as CssCascade.CascadeValue)
          ?.value,
      );
    for (const name of PseudoElement.pseudoNames) {
      let elem: Element;
      if (name) {
        if (!pseudoMap[name]) {
          continue;
        }
        const isSemanticFootnote =
          SemanticFootnote.isSemanticFootnoteElement(element);
        const isSemanticFootnoteContentInclude =
          element.namespaceURI === Base.NS.SHADOW &&
          element.localName === "include" &&
          element.classList.contains("-vivliostyle-footnote-content");
        if (
          name == "footnote-call" &&
          !SemanticFootnote.isSemanticFootnoteNoterefElement(element)
        ) {
          continue;
        }
        if (
          name == "footnote-marker" &&
          !(
            isSemanticFootnote ||
            isSemanticFootnoteContentInclude ||
            (isRoot && this.isFootnote)
          ) &&
          !this.nodeContext?.pluginProps["nestedFootnoteDetached"] // (Issue #1352)
        ) {
          continue;
        }
        if (name.startsWith("first-")) {
          const display = computedStyle["display"];
          if (!display || display === Css.ident.inline) {
            continue;
          }
          if (
            this.passFirstPseudoToChild(
              name as "first-letter" | "first-line",
              nodeContext,
              element,
              display,
              cascStyle,
              styler,
              pseudoMap,
            )
          ) {
            continue;
          }
        }
        if (
          name === "before" ||
          name === "after" ||
          name === "footnote-call" ||
          name === "footnote-marker"
        ) {
          const content = pseudoMap[name]["content"] as CssCascade.CascadeValue;
          const allowFootnoteEmptyPseudo =
            (name === "before" || name === "after") &&
            ((computedStyle["float"] as Css.Val) === Css.ident.footnote ||
              isSemanticFootnote ||
              isSemanticFootnoteContentInclude) &&
            !!content;
          if (
            !content ||
            (!Vtree.nonTrivialContent(content.value) &&
              !allowFootnoteEmptyPseudo)
          ) {
            continue;
          }
        }
        addedNames.push(name);
        elem = PseudoElement.document.createElementNS(Base.NS.XHTML, "span");
        PseudoElement.setPseudoName(elem, name);
      } else {
        if (suppressSemanticNoterefContent) {
          continue;
        }
        elem = PseudoElement.document.createElementNS(
          Base.NS.SHADOW,
          "content",
        );
      }
      att.appendChild(elem);
      if (name.startsWith("first-")) {
        att = elem;
      }
    }
    if (!addedNames.length) {
      return subShadow;
    }
    const shadowStyler = new PseudoElement.PseudoelementStyler(
      element,
      cascStyle,
      styler,
      context,
      this.exprContentListener,
    );
    const pseudoShadow = new Vtree.ShadowContext(
      element,
      root,
      null,
      parentShadow,
      subShadow,
      Vtree.ShadowType.ROOTLESS,
      shadowStyler,
    );
    return subShadow || pseudoShadow;
  }

  getPseudoMap(
    cascStyle: CssCascade.ElementStyle,
    regionIds: string[] | null,
    isFootnote: boolean,
    nodeContext: Vtree.NodeContext,
    context: Exprs.Context,
  ): CssCascade.ElementStyleMap | null {
    const pseudoMap = CssCascade.getStyleMap(cascStyle, "_pseudos");
    if (!pseudoMap) {
      return null;
    }
    const computedPseudoStyleMap: CssCascade.ElementStyleMap = {};
    for (const key in pseudoMap) {
      const computedPseudoStyle: { [key: string]: CssCascade.CascadeValue } =
        (computedPseudoStyleMap[key] = {});
      CssCascade.mergeStyle(computedPseudoStyle, pseudoMap[key], context);
      CssCascade.mergeViewConditionalStyles(
        computedPseudoStyle,
        context,
        pseudoMap[key],
      );
      CssCascade.forEachStylesInRegion(
        pseudoMap[key],
        regionIds,
        isFootnote,
        (regionId, regionStyle) => {
          CssCascade.mergeStyle(computedPseudoStyle, regionStyle, context);
          CssCascade.forEachViewConditionalStyles(
            regionStyle,
            (viewConditionalStyles) => {
              CssCascade.mergeStyle(
                computedPseudoStyle,
                viewConditionalStyles,
                context,
              );
            },
          );
        },
      );
    }
    return computedPseudoStyleMap;
  }

  createRefShadow(
    href: string,
    type: Vtree.ShadowType,
    element: Element,
    parentShadow: Vtree.ShadowContext | null,
    subShadow: Vtree.ShadowContext | null,
  ): Task.Result<Vtree.ShadowContext | null> {
    const frame: Task.Frame<Vtree.ShadowContext | null> =
      Task.newFrame("createRefShadow");
    this.xmldoc.store.load(href).then((refDocParam) => {
      const refDoc = refDocParam;
      if (refDoc) {
        const refElement = refDoc.getElement(href);
        if (refElement) {
          const refStyler = this.stylerProducer.getStylerForDoc(refDoc);
          subShadow = new Vtree.ShadowContext(
            element,
            refElement,
            refDoc,
            parentShadow,
            subShadow,
            type,
            refStyler,
          );
        }
      }
      frame.finish(subShadow);
    });
    return frame.result();
  }

  createShadows(
    nodeContext: Vtree.NodeContext,
    element: Element,
    isRoot: boolean,
    cascStyle: CssCascade.ElementStyle,
    computedStyle: { [key: string]: Css.Val },
    styler: CssStyler.AbstractStyler,
    context: Exprs.Context,
    shadowContext: Vtree.ShadowContext | null,
  ): Task.Result<Vtree.ShadowContext | null> {
    const frame: Task.Frame<Vtree.ShadowContext | null> =
      Task.newFrame("createShadows");
    const shadow: Vtree.ShadowContext | null = null;
    const templateURLVal = computedStyle["template"];
    let cont: Task.Result<Vtree.ShadowContext | null>;
    if (
      templateURLVal instanceof Css.URL ||
      templateURLVal === Css.ident.footnote
    ) {
      if (
        templateURLVal !== Css.ident.footnote ||
        SemanticFootnote.shouldGenerateSemanticFootnote(
          element,
          this.xmldoc.url,
          (noteref) => this.xmldoc.getElementOffset(noteref),
          this.semanticFootnoteFirstRefOffsets,
          this.semanticFootnoteFirstRefOffsetsInitialized,
        )
      ) {
        const url =
          templateURLVal instanceof Css.URL
            ? templateURLVal.url
            : `${Base.userAgentXmlURL}#footnote`;
        cont = this.createRefShadow(
          url,
          Vtree.ShadowType.ROOTLESS,
          element,
          shadowContext,
          shadow,
        );
      } else {
        cont = Task.newResult(shadow);
      }
    } else {
      cont = Task.newResult(shadow);
    }
    cont.then((shadow) => {
      let cont1: Task.Result<Vtree.ShadowContext | null> | null = null;
      if (element.namespaceURI == Base.NS.SHADOW) {
        if (element.localName == "include") {
          let href = element.getAttribute("href");
          let xmldoc: XmlDoc.XMLDocHolder = this.xmldoc;
          if (href) {
            xmldoc = shadowContext?.xmldoc ?? this.xmldoc;
          } else if (shadowContext) {
            if (shadowContext.owner.namespaceURI == Base.NS.XHTML) {
              href = shadowContext.owner.getAttribute("href");
            } else {
              href = shadowContext.owner.getAttributeNS(Base.NS.XLINK, "href");
            }
            xmldoc = shadowContext.parentShadow?.xmldoc ?? this.xmldoc;
          }
          if (href) {
            href = href.startsWith("#")
              ? Base.resolveReferenceURL(href, xmldoc.url)
              : xmldoc.resolveURL(href);
            cont1 = this.createRefShadow(
              href,
              Vtree.ShadowType.ROOTED,
              element,
              shadowContext,
              shadow,
            );
          }
        }
      }
      if (cont1 == null) {
        cont1 = Task.newResult(shadow);
      }
      let cont2: Task.Result<Vtree.ShadowContext | null> | null = null;
      cont1.then((shadow) => {
        const { display } = computedStyle;
        const template =
          display === Css.ident.table_cell
            ? "table-cell"
            : /^table(-row-group)?$/.test(`${display}`)
              ? getAnonymousTableTemplate(
                  display === Css.ident.table,
                  element,
                  cascStyle,
                  styler,
                )
              : null;
        if (template) {
          cont2 = this.createRefShadow(
            `${Base.userAgentXmlURL}#${template}`,
            Vtree.ShadowType.ROOTLESS,
            element,
            shadowContext,
            shadow,
          );
        } else {
          cont2 = Task.newResult(shadow);
        }
        cont2.then((shadow) => {
          shadow = this.createPseudoelementShadow(
            nodeContext,
            element,
            isRoot,
            cascStyle,
            computedStyle,
            styler,
            context,
            shadowContext,
            shadow,
          );
          frame.finish(shadow);
        });
      });
    });
    return frame.result();
  }

  /** @override */
  setViewRoot(viewRoot: Element, isFootnote: boolean) {
    this.viewRoot = viewRoot;
    this.isFootnote = isFootnote;
  }

  /**
   * @return used writing mode
   */
  computeStyle(
    inheritedWritingMode: string,
    rtl: boolean,
    style: CssCascade.ElementStyle,
    computedStyle: { [key: string]: Css.Val },
    cascadedMargins?: { [key: string]: CssCascade.CascadeValue },
  ): string {
    const context = this.context;
    const cascMap = CssCascade.flattenCascadedStyle(
      style,
      context,
      this.regionIds,
      this.isFootnote,
    );
    const isRoot = !this.nodeContext?.parent;
    if (isRoot) {
      // Ensure that writing-mode and direction are set on the root element,
      // except when the values are propagated from the body element. That
      // propagation is done on used values rather than computed values
      // (CSS Writing Modes spec), so it must not affect the root element's
      // computed style; otherwise the values would be inherited by the page
      // context (e.g., page margin boxes). (Issue #1122)
      const rootWritingMode = this.styler.rootStyle[
        "writing-mode"
      ] as CssCascade.CascadeValue;
      if (
        !cascMap["writing-mode"] &&
        rootWritingMode &&
        this.styler.bodyPropagatedStyle["writing-mode"] !== rootWritingMode
      ) {
        cascMap["writing-mode"] = rootWritingMode;
      }
      const rootDirection = this.styler.rootStyle[
        "direction"
      ] as CssCascade.CascadeValue;
      if (
        !cascMap["direction"] &&
        rootDirection &&
        this.styler.bodyPropagatedStyle["direction"] !== rootDirection
      ) {
        cascMap["direction"] = rootDirection;
      }
    }
    const verticalParent = inheritedWritingMode !== "horizontal-tb";
    const writingMode = CssCascade.resolveWritingMode(
      cascMap,
      context,
      inheritedWritingMode,
    );
    const vertical = writingMode !== "horizontal-tb";
    // When writing-mode is propagated from the body element to the root
    // element as a used value (CSS Writing Modes spec), the root element's
    // used writing mode is the propagated one although its computed style is
    // unchanged. Return the used value verticality for the root so that the
    // body element is not treated as a writing-mode change (which would
    // cause the vertical-in-horizontal treatment (Issue #1264), e.g.,
    // `inline-size: auto` becoming `max-content`). (Issue #1122 follow-up)
    let usedWritingMode = writingMode;
    if (isRoot && !vertical) {
      const rootWritingModeCasc = this.styler.rootStyle[
        "writing-mode"
      ] as CssCascade.CascadeValue;
      if (
        rootWritingModeCasc &&
        this.styler.bodyPropagatedStyle["writing-mode"] === rootWritingModeCasc
      ) {
        usedWritingMode = CssCascade.resolveWritingMode(
          { "writing-mode": rootWritingModeCasc },
          context,
          writingMode,
        );
      }
    }
    const verticalChanged = !isRoot && vertical !== verticalParent;
    // Only use the page-area fallback when the containing block does not
    // supply the orthogonal inline size. A definite size must remain under
    // browser control, including percentage resolution and available space
    // after margins. (Issue #1264)
    let useOrthogonalFallback = false;
    if (verticalChanged) {
      const inlineSizeName = vertical ? "height" : "width";
      const displays = new Map<HTMLElement, string>();
      const getDisplay = (element: HTMLElement): string => {
        let display = displays.get(element);
        if (display === undefined) {
          display = element.style?.display ?? "";
          if (
            /^(inline|ruby|ruby-base|ruby-text|ruby-base-container|ruby-text-container)$/.test(
              display,
            )
          ) {
            // Orthogonal inline boxes can be inline-blockified even though
            // their specified view style still says display:inline.
            display =
              element.ownerDocument.defaultView?.getComputedStyle(element)
                .display || display;
          }
          displays.set(element, display);
        }
        return display;
      };
      const findContainingBlock = (
        element: HTMLElement | null,
      ): HTMLElement | null => {
        // Boxless and non-atomic inline ancestors do not establish the
        // containing block for these block-level orthogonal flow roots.
        while (
          element &&
          element !== this.viewRoot &&
          /^(contents|inline|ruby|ruby-base|ruby-text|ruby-base-container|ruby-text-container)$/.test(
            getDisplay(element),
          )
        ) {
          element = element.parentElement;
        }
        return element === this.viewRoot ? null : element;
      };
      const containingBlock = findContainingBlock(
        this.nodeContext?.parent?.viewNode as HTMLElement,
      );
      const isFlexOrGrid = (element: HTMLElement | null): boolean =>
        !!element &&
        element !== this.viewRoot &&
        /^(inline-)?(grid|flex)$/.test(getDisplay(element));
      const hasLayoutSizing = (element: HTMLElement): boolean =>
        isFlexOrGrid(element) ||
        isFlexOrGrid(findContainingBlock(element.parentElement));
      // Cache all four states per element for this decision. Percentage and
      // ratio dependencies otherwise revisit the same ancestors exponentially.
      const definiteSizes = new Map<HTMLElement, Map<string, boolean>>();
      const hasDefiniteSize = (
        element: HTMLElement | null,
        dimension: "width" | "height",
        allowAspectRatio = true,
      ): boolean => {
        if (!element || element === this.viewRoot) {
          return false;
        }
        const key = `${dimension}:${allowAspectRatio}`;
        let cached = definiteSizes.get(element);
        const cachedValue = cached?.get(key);
        if (cachedValue !== undefined) {
          return cachedValue;
        }
        if (!cached) {
          cached = new Map();
          definiteSizes.set(element, cached);
        }
        const style = element.style;
        const size = style?.[dimension] ?? "";
        let definite = hasLayoutSizing(element);
        if (!definite && size.includes("%")) {
          // An unresolved percentage behaves as auto, so a preferred ratio
          // may still supply this axis from a definite opposite dimension.
          definite = hasDefiniteSize(
            findContainingBlock(element.parentElement),
            dimension,
          );
        } else if (
          !definite &&
          size &&
          !/^(auto|min-content|max-content|fit-content|stretch|inherit|initial|unset|revert)/.test(
            size,
          )
        ) {
          definite = true;
        }
        if (!definite && allowAspectRatio) {
          const components = (style?.aspectRatio ?? "")
            .replace(/\bauto\b/g, "")
            .trim()
            .split("/");
          const numerator = Number(components[0]);
          const denominator =
            components.length === 1 ? 1 : Number(components[1]);
          // Degenerate ratios behave as auto and supply no preferred size.
          definite =
            numerator > 0 &&
            Number.isFinite(numerator) &&
            denominator > 0 &&
            Number.isFinite(denominator) &&
            hasDefiniteSize(
              element,
              dimension === "height" ? "width" : "height",
              false,
            );
        }
        cached.set(key, definite);
        return definite;
      };
      // Flex/grid sizing only crosses the item/container boundary. An
      // ordinary auto-sized descendant does not acquire a definite basis
      // merely because some distant ancestor participates in that layout.
      useOrthogonalFallback = !hasDefiniteSize(containingBlock, inlineSizeName);
    }
    rtl = CssCascade.isRtl(cascMap, context, rtl);

    const transform = (
      name: string,
      cascVal: CssCascade.CascadeValue,
    ): Css.Val => {
      // The percent value of inline-size on vertical-in-horizontal or
      // horizontal-in-vertical block needs to be resolved against the
      // page area height or width. (Fix for issue #1264)
      let percentRef: number | undefined;
      if (useOrthogonalFallback) {
        if (vertical) {
          if (/^(min-|max-)?(height|inline-size)$/.test(name)) {
            percentRef = context.pageAreaHeight ?? undefined;
          }
        } else {
          if (/^(min-|max-)?(width|inline-size)$/.test(name)) {
            percentRef = context.pageAreaWidth ?? undefined;
          }
        }
      }
      let value = cascVal.evaluate(context, name, percentRef, vertical);
      if (name == "font-family" || name == "--viv-marker-font-family") {
        value = this.docFaces.filterFontFamily(value);
      }
      return value;
    };

    const isLeftPage = !!new Exprs.Named(
      (context as any).style.pageScope,
      "left-page",
    ).evaluate(context);

    CssCascade.convertToPhysical(
      cascMap,
      computedStyle,
      writingMode,
      rtl,
      isLeftPage,
      transform,
    );

    if (
      cascadedMargins &&
      computedStyle["display"] === Css.getName("ruby-text")
    ) {
      // Keep the winning margin's importance through the same physical/logical
      // resolution as its value, including shorthand, layers and page sides.
      const margins: { [key: string]: CssCascade.CascadeValue } = {};
      for (const name in cascMap) {
        if (name.startsWith("margin-")) {
          margins[name] = cascMap[name];
        }
      }
      CssCascade.convertToPhysical(
        margins,
        cascadedMargins,
        writingMode,
        rtl,
        isLeftPage,
        (_name, value) => value,
      );
    }

    if (Display.isRunning(computedStyle["position"])) {
      // Running elements
      computedStyle["position"] = Css.ident.fixed;
      computedStyle["visibility"] = Css.ident.hidden;
      return usedWritingMode;
    }

    // Compute values of display, position and float
    const position = computedStyle["position"] as Css.Ident;
    const float = computedStyle["float"];
    const display =
      (computedStyle["display"] as Css.Ident) ||
      (this.sourceNode &&
      (this.sourceNode as Element).namespaceURI === Base.NS.XHTML
        ? Css.ident.inline
        : undefined); // leave it to the browser for MathML and SVG
    const displayValues = Display.getComputedDisplayValue(
      display,
      position,
      float,
      this.sourceNode === this.xmldoc.root,
      !isRoot && writingMode !== inheritedWritingMode,
    );
    ["display", "position", "float"].forEach((name) => {
      if (displayValues[name]) {
        computedStyle[name] = displayValues[name];
      }
    });
    if (
      Display.isAbsolutelyPositioned(position) &&
      displayValues.display !== display
    ) {
      computedStyle["--viv-unblockified-display"] = display ?? Css.empty;
    }
    if (
      useOrthogonalFallback &&
      Display.isBlockLevel(computedStyle["display"])
    ) {
      // The auto value of inline-size on vertical-in-horizontal or
      // horizontal-in-vertical block is changed to max-content.
      // (Fix for issue #1264)
      const inlineSize = computedStyle[vertical ? "height" : "width"];
      if (!inlineSize || inlineSize === Css.ident.auto) {
        computedStyle[vertical ? "height" : "width"] = Css.ident.max_content;
        // See limitOrthogonalSize()
        computedStyle["--viv-limit-inline-size"] = Css.ident._true;
      }
    }

    return usedWritingMode;
  }

  /**
   * Whether the element is a box of its own, not divided between lines.
   * Form controls are left out, because they do not inherit the font etc.
   */
  private isBoxInInline(
    element: Element,
    style: CssCascade.ElementStyle,
    writingMode: string,
  ): boolean {
    if (atomicInlineTags.has(element.localName)) {
      return element.localName in Base.mediaTags;
    }
    const display = this.getNormalFlowDisplay(style, writingMode);
    return (
      !display ||
      !(isInlineWrapper(display) || display.toString().startsWith("ruby"))
    );
  }

  /** The `::first-line` that the node is in, not in another box in it */
  private getFirstLineContext(
    nodeContext: Vtree.NodeContext,
  ): Vtree.NodeContext | null {
    let p = nodeContext.parent;
    while (
      p?.inline &&
      PseudoElement.getPseudoName(p.sourceNode as Element) !== "first-line"
    ) {
      p = p.parent;
    }
    return p?.inline ? p : null;
  }

  /**
   * A box in the first line does not inherit from `::first-line`, as in
   * Chromium and WebKit. (Issue #2846)
   * @param elementStyle the style with the values inherited from the source
   *     ancestors, to be changed
   */
  private excludeFirstLineStyle(
    elementStyle: CssCascade.ElementStyle,
    nodeContext: Vtree.NodeContext,
    firstLine: Vtree.NodeContext,
  ): void {
    const getStyle = (p: Vtree.NodeContext) =>
      CssCascade.flattenCascadedStyle(
        (p.shadowContext?.styler ?? this.styler).getStyle(
          p.sourceNode as Element,
          false,
        ),
        this.context,
        this.regionIds,
        this.isFootnote,
      );
    for (const name in getStyle(firstLine)) {
      if (CssCascade.isInherited(name) && !elementStyle[name]) {
        // No ancestor specifies it
        elementStyle[name] = new CssCascade.CascadeValue(Css.ident.initial, 0);
      }
    }
    if (nodeContext.parent !== firstLine) {
      return;
    }
    for (const name in elementStyle) {
      const value = elementStyle[name];
      if (
        value instanceof CssCascade.CascadeValue &&
        value.value === Css.ident.inherit
      ) {
        elementStyle[name] = value.withValue(
          getStyle(firstLine.parent)[name]?.value ?? Css.ident.initial,
        );
      }
    }
  }

  private inheritFromSourceParent(
    nodeContext: Vtree.NodeContext,
    elementStyle: CssCascade.ElementStyle,
  ): {
    lang: string | null;
    elementStyle: CssCascade.ElementStyle;
  } {
    let node: Node | null = nodeContext.sourceNode;
    const styles: CssCascade.ElementStyle[] = [];
    const styleLanguages: (string | null)[] = [];
    const styledElements: Element[] = [];
    let lang: string | null = null;
    const isFootnoteContentInclude =
      node instanceof Element &&
      node.namespaceURI === Base.NS.SHADOW &&
      node.localName === "include" &&
      node.classList.contains("-vivliostyle-footnote-content");
    const shouldSkipAncestorMarkerProps =
      this.isFootnote && (!nodeContext.parent || isFootnoteContentInclude);
    const getPseudoName = (node: Node) =>
      PseudoElement.getPseudoName(node as Element);

    // TODO: this is hacky. We need to recover the path through the shadow
    // trees, but we do not have the full shadow tree structure at this point.
    // This code handles coming out of the shadow trees, but does not go back in
    // (through shadow:content element).
    let shadowContext = nodeContext.shadowContext;

    // For semantic footnotes, the wrapper generated from
    // <s:include class="-vivliostyle-footnote-content"> should inherit from
    // the referenced footnote's source parent, not from the noteref owner.
    // (Issue #1770)
    if (
      node instanceof Element &&
      node.namespaceURI === Base.NS.SHADOW &&
      node.localName === "include" &&
      node.classList.contains("-vivliostyle-footnote-content")
    ) {
      const owner = shadowContext?.owner;
      if (
        owner instanceof Element &&
        SemanticFootnote.isSemanticFootnoteNoterefElement(owner)
      ) {
        const href =
          owner.getAttribute("href") ||
          owner.getAttributeNS(Base.NS.XLINK, "href");
        if (href) {
          const resolvedHref = Base.resolveReferenceURL(href, this.xmldoc.url);
          const target = this.xmldoc.getElement(resolvedHref);
          if (
            target &&
            SemanticFootnote.isSemanticFootnoteElement(target) &&
            target.parentNode?.nodeType === 1
          ) {
            node = target.parentNode;
            shadowContext = null;
          }
        }
      }
    }

    let steps = -1;
    while (node && node.nodeType == 1) {
      const shadow = shadowContext;
      const shadowRoot = shadow !== null && shadow.root == node;
      const semanticFootnoteRootInRootedShadow =
        shadowRoot &&
        shadow.type == Vtree.ShadowType.ROOTED &&
        SemanticFootnote.isSemanticFootnoteElement(node as Element);
      if (
        (!shadowRoot ||
          shadow.type == Vtree.ShadowType.ROOTLESS ||
          semanticFootnoteRootInRootedShadow) &&
        // `::before` as a box in the first line does not inherit from
        // `::first-line` (see excludeFirstLineStyle())
        !(
          styles.length > 0 &&
          getPseudoName(node) === "first-line" &&
          getPseudoName(nodeContext.sourceNode) !== "first-letter"
        )
      ) {
        const styler = shadow
          ? (shadow.styler as CssStyler.AbstractStyler)
          : this.styler;
        const nodeStyle = styler.getStyle(node as Element, false);
        styles.push(nodeStyle);
        styledElements.push(node as Element);
        const nodeLanguage = Base.getLangAttribute(node as Element);
        styleLanguages.push(nodeLanguage);
        lang = lang || nodeLanguage;
      }
      if (shadowRoot && !semanticFootnoteRootInRootedShadow) {
        node = shadow.owner;
        shadowContext = shadow.parentShadow;
      } else {
        node = node.parentNode;
        steps++;
      }
    }

    // When reconstructing inherited values for detached/transcluded nodes,
    // keep declarations on the current element (including region-specific
    // rules such as :footnote-content) authoritative over ancestor-derived
    // inherited values.
    const blockedInheritedByCurrent = new Set<string>();
    // Whether the current element's font size (including region rules) wins
    // over the inherited font size.
    let currentDeclaresFontSize = false;
    // Whether the current element's own cascaded style declares font-size.
    const fontSizeFromOwnStyle = !!(
      styles.length > 0 && CssCascade.getProp(styles[0], "font-size")
    );
    // Whether the current element's line height (including region rules) uses
    // the `lh` unit, which is resolved against the inherited line height.
    let currentDeclaresLineHeight = false;
    // Whether the current element's own cascaded style declares line-height.
    const lineHeightFromOwnStyle = !!(
      styles.length > 0 && CssCascade.getProp(styles[0], "line-height")
    );
    const flattenedCurrentStyle = styles.length
      ? CssCascade.flattenCascadedStyle(
          styles[0],
          this.context,
          this.regionIds,
          this.isFootnote,
        )
      : {};
    const sourceFontSize = styles.length
      ? CssCascade.getProp(styles[0], "font-size")
      : null;
    const winningFontSize = flattenedCurrentStyle["font-size"];
    const hasWinningFontSizeOverride =
      !!winningFontSize && winningFontSize !== sourceFontSize;
    const sourceFontWeight = styles.length
      ? CssCascade.getProp(styles[0], "font-weight")
      : null;
    const winningFontWeight = flattenedCurrentStyle["font-weight"];
    const winningRelativeFontWeight =
      winningFontWeight &&
      winningFontWeight !== sourceFontWeight &&
      (CssCascade.hasKeywordName(winningFontWeight.value, "bolder") ||
        CssCascade.hasKeywordName(winningFontWeight.value, "lighter"));
    if (styles.length > 0) {
      const currentFontSize = flattenedCurrentStyle["font-size"]?.evaluate(
        this.context,
        "font-size",
      );
      const fontSizeUsesLineHeight =
        !!currentFontSize && CssCascade.usesLineHeightUnit(currentFontSize);
      for (const name in flattenedCurrentStyle) {
        if (!CssCascade.isInherited(name)) {
          continue;
        }
        const value = flattenedCurrentStyle[name].evaluate(this.context, name);
        if (
          value &&
          // A value that takes the parent value, e.g. `--x: INHERIT; color:
          // var(--x)`, must not block the inherited value. (Review)
          !CssCascade.isInheritingValue(name, value) &&
          value !== Css.empty &&
          !Css.isRollbackValue(value)
        ) {
          if (name === "font-size") {
            // A relative font size (em/%/lh units, a calc() of them, or the
            // relative keywords "larger"/"smaller") is resolved against the
            // inherited value, so the inherited font size must still be
            // accumulated. It is only the priority of the accumulated value
            // that must not beat the declaration; see below. (Issue #2174)
            currentDeclaresFontSize = true;
          } else if (
            // An `lh` unit of a line height refers to the line height of the
            // parent, so the inherited line height must still be accumulated as
            // well. The declaration replaces the accumulated value, but only
            // the priority of the accumulated value is lowered below when the
            // declaration is not in the element's own cascaded style. (Review)
            name === "line-height" &&
            // An own line-height must not block the source parent's value
            // while resolving `font-size: 1lh`. Font size is processed first,
            // then this element's line-height replaces the inherited value.
            (fontSizeUsesLineHeight ||
              CssCascade.usesLineHeightUnit(value) ||
              // A line height that the browser rejects is inherited as well,
              // so the inherited line height must still be accumulated for a
              // descendant that resolves the `lh` unit. (Review)
              CssCascade.isInvalidLineHeight(this.context, value))
          ) {
            currentDeclaresLineHeight = true;
          } else if (!fontMetricProperties.includes(name)) {
            // Font traits of the source parent are needed to resolve this
            // element's font-relative font-size before its own traits apply.
            blockedInheritedByCurrent.add(name);
          }
        }
      }
    }

    const isRoot = steps === 0;
    const fontSize = this.context.queryUnitSize("em", isRoot);
    const props = {
      "font-size": new CssCascade.CascadeValue(
        new Css.Numeric(fontSize, "px"),
        0,
      ),
      // The initial value that every source ancestor chain starts from, so
      // that detached content inherits `normal` from a source that declares no
      // line-height.
      "line-height": new CssCascade.CascadeValue(Css.ident.normal, 0),
    } as CssCascade.ElementStyle;
    const inheritanceVisitor = new CssCascade.InheritanceVisitor(
      props,
      this.context,
    );
    let inheritedLanguage = this.context.fontLanguage;
    for (let i = styles.length - 1; i >= 0; --i) {
      let style = styles[i];
      if (
        styledElements[i].localName === "table" &&
        styledElements[i].namespaceURI === Base.NS.XHTML &&
        /^-(webkit|moz)-/i.test(
          CssCascade.getProp(props, "text-align")?.value.toString(),
        )
      ) {
        // Browsers do not let tables inherit the alignment of blocks.
        // (Issue #2872)
        props["text-align"] = new CssCascade.CascadeValue(
          Css.getName("start"),
          0,
        );
      }
      // Ancestors use their own view conditions, without the detached child's
      // region rules. Their computed font settings form the child's metrics.
      // Without view-conditional styles, an ancestor's flattened style is its
      // own style, so it is not flattened (this runs for every ancestor).
      const fontStyle =
        i === 0
          ? flattenedCurrentStyle
          : (style["_viewConditionalStyles"] as unknown[] | undefined)?.length
            ? CssCascade.flattenCascadedStyle(style, this.context, null, false)
            : null;
      // The current element's font-size still uses the source-parent basis;
      // its winning region/view traits apply after font-size is resolved.
      const fontProperties =
        i === 0
          ? fontMetricProperties
          : ["font-size", "line-height", ...fontMetricProperties];
      if (fontStyle) {
        for (const name of fontProperties) {
          if (fontStyle[name] && fontStyle[name] !== style[name]) {
            // Copy the style only when a value differs: it is only read below.
            if (style === styles[i]) {
              style = { ...styles[i] };
            }
            style[name] = fontStyle[name];
          }
        }
      }
      const currentLanguage = styleLanguages[i] ?? inheritedLanguage;
      inheritanceVisitor.fontLanguage = inheritedLanguage;
      const propList: string[] = [];
      for (const propName in style) {
        if (CssCascade.isInherited(propName)) {
          propList.push(propName);
        }
      }
      propList.sort(Css.processingOrderFn);
      let fontSize: Css.Val | undefined;
      let lineHeight: Css.Val | undefined;
      // The font size of the level above, which a relative line height that was
      // accumulated so far is resolved against: the font-relative units of a
      // line height refer to the parent's metrics, and this level's own font
      // size has not been applied here yet. (Review)
      const parentFontSize = inheritanceVisitor.getInheritedFontSize();
      // Capture normal before this level changes the accumulated font traits.
      const declaredLineHeight = CssCascade.getProp(
        style,
        "line-height",
      )?.value;
      const parentLineHeight =
        declaredLineHeight && CssCascade.usesLineHeightUnit(declaredLineHeight)
          ? inheritanceVisitor.getInheritedLineHeight(parentFontSize)
          : null;

      for (const name of propList) {
        if (
          i > 0 &&
          shouldSkipAncestorMarkerProps &&
          name.startsWith("--viv-marker-")
        ) {
          continue;
        }
        if (i > 0 && blockedInheritedByCurrent.has(name)) {
          continue;
        }
        inheritanceVisitor.fontLanguage =
          name === "font-size" ? inheritedLanguage : currentLanguage;
        inheritanceVisitor.setPropName(name);
        const prop = CssCascade.getProp(style, name);
        let prop1 = prop;
        if (CssCascade.hasKeywordName(prop.value, "initial")) {
          // `initial` means use the CSS initial value, not inherit from
          // ancestor. This is needed for `all: initial` to work on elements
          // detached from their source parent (e.g. footnotes). (Issue #1696)
          if (name === "font-size") {
            // The initial font size is materialized as a length, because it is
            // the base of the dependent values of the element, e.g. an `em`
            // unit of another declaration: `font-size: initial` is the (medium)
            // initial font size. (Issue #2174 follow-up)
            props[name] = prop.withValue(
              new Css.Numeric(this.context.initialFontSize, "px"),
            );
          } else {
            // The keyword itself is kept as the accumulated value. Removing it
            // would make the detached element inherit from the synthetic view
            // parent instead of using the initial value, e.g.
            // `color: initial` under a footnote area that inherits the color
            // of the page would be rendered in that color instead of the
            // initial one. (Review)
            props[name] = prop;
          }
        } else if (CssCascade.isInheritingValue(name, prop.value)) {
          const inherited = CssCascade.getProp(props, name);
          if (inherited) {
            // `inherit` is the inherited value. Materializing it with the
            // priority of this declaration lets it compete with a declaration
            // that is not in the element's own cascaded style, e.g. a region
            // rule, as any other declaration of the element would. (Issue
            // #2174)
            props[name] = prop.withValue(inherited.value);
          } else {
            // No source ancestor declares the property, so the value that the
            // element inherits is the initial one. Materializing `initial`
            // instead of leaving the declaration out makes the generated node
            // use that value rather than the one of the synthetic view parent,
            // e.g. a `color: inherit` footnote under a region rule such as
            // `:footnote-content { color: red }`. (Review)
            props[name] = prop.withValue(Css.ident.initial);
          }
        } else if (!Css.isDefaultingValue(prop.value)) {
          if (
            i === 0 &&
            name !== "font-size" &&
            (hasWinningFontSizeOverride || winningRelativeFontWeight) &&
            hasCurrentFontRelativeLength(prop.value)
          ) {
            // The browser applies the winning region/view font-size or
            // relative font-weight after this walk. Leave dependent units
            // intact so they resolve against those final font metrics,
            // including relative region sizes against the rendering parent.
            prop1 = prop;
            if (
              name === "line-height" &&
              CssCascade.usesLineHeightUnit(prop.value)
            ) {
              const inheritedLineHeight = parentLineHeight;
              if (inheritedLineHeight != null) {
                // Only current-font terms are deferred. lh in line-height
                // still refers to the source parent's line height.
                prop1 = prop.filterValue(
                  new CssCascade.LineHeightUnitReplacer(inheritedLineHeight),
                );
              }
            }
          } else if (
            name === "font-size" &&
            i === styles.length - 1 &&
            this.context.isRelativeRootFontSize &&
            this.context.rootFontSize != null
          ) {
            // Fix for issue #608, #549
            prop1 = prop.withValue(
              new Css.Numeric(this.context.rootFontSize, "px"),
            );
          } else if (
            name === "line-height" &&
            i === styles.length - 1 &&
            ((prop.value instanceof Css.Numeric &&
              (prop.value.unit === "lh" || prop.value.unit === "rlh")) ||
              this.context.isRootLineHeightFromRelativeCalc)
          ) {
            // line-height with lh or rlh unit on root element
            prop1 = prop.withValue(
              new Css.Numeric(this.context.rootLineHeight, "px"),
            );
          } else if (
            name === "line-height" &&
            prop.value instanceof Css.Numeric &&
            prop.value.unit === "lh"
          ) {
            // line-height with an lh unit, which refers to the line height of
            // the parent. The line height that was accumulated for the parent
            // is used for the current element and for a source ancestor alike:
            // on detached content the rendered parent is the synthetic one
            // (e.g. the footnote area), whose line height is not the one that
            // the element inherits in the source document. Resolved level by
            // level, a detached descendant that resolves an lh unit of its own
            // finds a length instead of falling back to the root line height. A
            // `font-size` with an lh unit is left to the inheritance visitor,
            // which resolves it against the line height that was accumulated
            // for the source parent. (Issue #2174 follow-up, Review)
            const lhUnitSize = parentLineHeight;
            if (lhUnitSize != null) {
              prop1 = prop.withValue(
                new Css.Numeric(prop.value.num * lhUnitSize, "px"),
              );
            }
          } else if (
            name === "line-height" &&
            prop.value instanceof Css.Func &&
            CssCascade.usesLineHeightUnit(prop.value)
          ) {
            // A computed line height whose `lh` unit refers to the line height
            // of the parent, e.g. `line-height: calc(1lh + 10px)`. It is
            // resolved here, level by level, against the line height that was
            // accumulated for the parent so far, so that the unit does not
            // fall back to the preferred line height when a descendant
            // resolves its own `lh` unit. (Review)
            const inheritedLineHeight = parentLineHeight;
            const inheritedFontSize = inheritanceVisitor.getInheritedFontSize();
            if (inheritedLineHeight != null && inheritedFontSize != null) {
              const px = CssCascade.resolveLineHeightValueToPx(
                this.context,
                prop.value,
                inheritedFontSize,
                inheritedLineHeight,
                {
                  ...CssCascade.getFontMetricProperties(props, this.context),
                  lang: currentLanguage || "",
                },
              );
              if (px != null) {
                prop1 = prop.withValue(new Css.Numeric(px, "px"));
              }
            }
          } else if (!Css.isCustomPropName(name)) {
            prop1 = prop.filterValue(inheritanceVisitor);
          }

          if (name === "font-weight") {
            // A weight that a var() substitution made invalid is rejected by
            // the browser, which keeps the inherited weight, so the accumulated
            // weight must not be replaced by it: a relative keyword
            // (`bolder`/`lighter`) of a detached descendant is resolved against
            // the inherited weight. (Review)
            if (CssCascade.isInvalidFontWeight(this.context, prop1.value)) {
              const inheritedFontWeight = CssCascade.getProp(props, name);
              if (inheritedFontWeight) {
                prop1 = prop1.withValue(inheritedFontWeight.value);
              }
            }
          }

          if (name === "line-height") {
            // A line height that a var() substitution made invalid is rejected
            // by the browser, which keeps the inherited line height, so the
            // accumulated value must not be replaced by it: a descendant that
            // resolves the `lh` unit (`font-size: 1lh`) then uses the line
            // height it inherits instead of the preferred line height.
            // (Review)
            if (CssCascade.isInvalidLineHeight(this.context, prop1.value)) {
              const inheritedLineHeight = CssCascade.getProp(props, name);
              if (inheritedLineHeight) {
                prop1 = prop1.withValue(inheritedLineHeight.value);
              }
            }
          }

          if (name === "font-size") {
            // `initial`, `inherit` and `unset` are handled above and the
            // keywords are resolved by the visitor, so every other value is
            // either a length or invalid. An invalid one, e.g. a unitless
            // number, an unknown identifier or a negative length that a var()
            // substitution put into the declaration, is rejected by the
            // browser, which inherits the parent font size instead; keep the
            // value that was accumulated for the source parent, so that the
            // dependent values of the element are not resolved against the
            // initial font size. (Review)
            if (prop1.value instanceof Css.Numeric && prop1.value.num < 0) {
              // `font-size` has a non-negative computed-value range, so a
              // negative value is clamped to zero. A negative literal length
              // is invalid instead and is turned into `unset` by the cascade,
              // which the walk materializes as the inherited font size.
              prop1 = prop1.withValue(new Css.Numeric(0, "px"));
            } else if (
              CssCascade.resolveFontSizeValueToPx(this.context, prop1.value) ==
                null &&
              // A valid value that cannot be resolved here, e.g. the `math`
              // keyword or a unit that only the browser resolves, is preserved
              // instead of being replaced by the inherited value. (Review)
              !CssCascade.isValidUnresolvedFontSize(this.context, prop1.value)
            ) {
              const inheritedFontSize = CssCascade.getProp(props, name);
              if (inheritedFontSize) {
                prop1 = prop1.withValue(inheritedFontSize.value);
              }
            }
          }

          if (name === "font-size") {
            fontSize = prop1.value;
          } else if (name === "line-height") {
            lineHeight = prop1.value;
          }

          props[name] = prop1;
        }
      }
      inheritedLanguage = currentLanguage;
    }
    if (currentDeclaresFontSize && !fontSizeFromOwnStyle) {
      const inheritedFontSize = props["font-size"] as
        CssCascade.CascadeValue | undefined;
      // The font size comes from a declaration that is not in the element's
      // own cascaded style, e.g. a region rule such as
      // `aside[role="doc-footnote"]:footnote-content { font-size: 0.9em }`.
      // Such a declaration replaces the inherited value, so the inherited
      // value is kept only as a low-priority placeholder (the same priority
      // as the initial value the walk starts with). Only the priority is
      // affected: a declaration of a region rule resolves in the context that
      // it is rendered in, as the styles of the `@page` margin boxes do and as
      // the default `font-size: 0.9em` of Vivliostyle's own footnote styles
      // relies on; it is not resolved against the source parent, unlike a
      // declaration of the element itself. (Issue #2174)
      if (inheritedFontSize) {
        props["font-size"] = new CssCascade.CascadeValue(
          inheritedFontSize.value,
          0,
        );
      }
    }
    if (currentDeclaresLineHeight && !lineHeightFromOwnStyle) {
      const inheritedLineHeight = props["line-height"] as
        CssCascade.CascadeValue | undefined;
      // A line height that uses the `lh` unit needs the inherited line height to
      // resolve the unit, but when the declaration comes from outside the
      // element's own cascaded style, e.g. a region rule such as
      // `aside[role="doc-footnote"]:footnote-content { line-height: 1lh }`, the
      // inherited value is kept only as a low-priority placeholder, so that it
      // cannot beat the declaration of the region rule (an `!important` value
      // of an ancestor would otherwise win). Only the priority is affected: as
      // for the font size above, the declaration of the region rule resolves in
      // the context that it is rendered in. (Review)
      if (inheritedLineHeight) {
        props["line-height"] = new CssCascade.CascadeValue(
          inheritedLineHeight.value,
          0,
        );
      }
    }
    // Ancestor traits were needed for source-parent font-size calculations.
    // Their priorities must not compete with declarations on this element,
    // including region and view-conditional rules merged after this walk.
    for (const name of fontMetricProperties) {
      const inherited = CssCascade.getProp(props, name);
      if (inherited && !CssCascade.getProp(styles[0], name)) {
        props[name] = new CssCascade.CascadeValue(inherited.value, 0);
      }
    }
    for (const sname in elementStyle) {
      if (!CssCascade.isInherited(sname)) {
        props[sname] = elementStyle[sname];
      }
    }
    return { lang, elementStyle: props };
  }

  resolveURL(url: string): string {
    url = this.xmldoc.resolveURL(url);
    return this.fallbackMap[url] || url;
  }

  inheritLangAttribute(nodeContext: Vtree.NodeContext) {
    nodeContext.lang =
      Base.getLangAttribute(nodeContext.sourceNode as Element) ||
      (nodeContext.parent && nodeContext.parent.lang) ||
      nodeContext.lang;
  }

  transferPolyfilledInheritedProps(
    nodeContext: Vtree.NodeContext,
    computedStyle: { [key: string]: Css.Val },
    parentProps = nodeContext.parent?.inheritedProps,
  ) {
    const polyfilledInheritedProps =
      CssCascade.getPolyfilledInheritedProps().filter(
        (name) => computedStyle[name],
      );
    if (polyfilledInheritedProps.length) {
      let props = nodeContext.inheritedProps;
      if (parentProps) {
        props = nodeContext.inheritedProps = {};
        for (const n in parentProps) {
          props[n] = parentProps[n];
        }
      }
      polyfilledInheritedProps.forEach((name) => {
        const value = computedStyle[name];
        if (value) {
          if (Css.isDefaultingValue(value)) {
            if (value === Css.ident.initial) {
              props[name] = undefined;
            }
          } else if (value instanceof Css.Int) {
            props[name] = (value as Css.Int).num;
          } else if (value instanceof Css.Ident) {
            props[name] = (value as Css.Ident).name;
          } else if (value instanceof Css.Numeric) {
            const numericVal = value as Css.Numeric;
            switch (numericVal.unit) {
              case "dpi":
              case "dpcm":
              case "dppx":
                props[name] =
                  numericVal.num * Exprs.defaultUnitSizes[numericVal.unit];
                break;
              default:
                props[name] = value;
            }
          } else {
            props[name] = value;
          }
          if (
            ![
              "widows",
              "orphans",
              "text-transform",
              "text-combine-upright",
            ].includes(name)
          ) {
            // Note: widows and orphans are polyfilled for page and
            // root multi-column, but they should be left to the browser
            // for multi-column boxes inside body. (Issue #1182)
            delete computedStyle[name];
          }
        }
      });
    }
  }

  resolveFormattingContext(
    nodeContext: Vtree.NodeContext,
    firstTime: boolean,
    display: Css.Val | null | undefined,
    position: Css.Ident | null | undefined,
    float: Css.Val | null | undefined,
    isRoot: boolean,
  ) {
    const hooks: Plugin.ResolveFormattingContextHook[] = Plugin.getHooksForName(
      Plugin.HOOKS.RESOLVE_FORMATTING_CONTEXT,
    );
    for (let i = 0; i < hooks.length; i++) {
      const formattingContext = hooks[i](
        nodeContext,
        firstTime,
        display,
        position,
        float,
        isRoot,
      );
      if (formattingContext) {
        nodeContext.formattingContext = formattingContext;
        return;
      }
    }
  }

  /**
   * Transform the ids in an attribute that refers to elements, such as `for`
   * and `aria-labelledby`.
   */
  private transformIdReferences(value: string): string {
    return value.replace(/[^ \t\n\f\r]+/g, (id) =>
      this.xmldoc.getElement(`#${id}`)
        ? this.documentURLTransformer.transformId(id, this.xmldoc.url)
        : id,
    );
  }

  /**
   * Register the view element with the id on the page, so that references find
   * it.
   */
  private registerElementWithId(
    element: Element,
    result: Element,
    id: string,
    firstLetterOptions: FirstLetterOptions,
  ): void {
    if (this.creatingHiddenSVG) {
      return; // no target of links and cross-references
    }
    const uniqueId = this.documentURLTransformer.transformFragment(
      id,
      this.xmldoc.url,
    );
    result.setAttribute("data-vivliostyle-id", uniqueId);

    // A fragment resolves to the first matching source element.
    // Retain every element for navigation and triggers, but do not
    // let later duplicates supply cross-reference snapshots.
    const target = this.xmldoc.getElement(`#${id}`);
    this.page.registerElementWithId(
      result,
      uniqueId,
      !target || target === element,
      firstLetterOptions,
    );
  }

  /**
   * Preserve inline ancestry outside the letter's styles, including
   * inherited properties and effects that apply to the entire subtree.
   * Avoid duplicating IDs, inline decorations or generated content.
   */
  private wrapFirstLetterSibling(
    node: Vtree.NodeContext,
    letter: VtreeTypes.NodeContext,
    view: Element,
  ): Element {
    for (let p = node.parent; p && p !== letter; p = p.parent) {
      const original = p.viewNode as HTMLElement;
      if (!original?.style) continue;
      // Use the view's resolved link, including its transformed fragment.
      const anchor =
        original.localName === "a" && original.hasAttribute("href");
      const wrapper = this.document.createElement(anchor ? "a" : "span");
      for (const name of ["lang", "dir", "title"]) {
        const value = original.getAttribute(name);
        if (value !== null) wrapper.setAttribute(name, value);
      }
      if (anchor) {
        for (const name of [
          "href",
          "target",
          "rel",
          "download",
          "hreflang",
          "referrerpolicy",
        ]) {
          const value = original.getAttribute(name);
          if (value !== null) wrapper.setAttribute(name, value);
        }
        wrapper.addEventListener("click", this.page.hrefHandler, false);
      }
      for (const name of Array.from(original.style)) {
        if (
          name === "position" ||
          name === "display" ||
          name === "opacity" ||
          name === "filter" ||
          name === "clip-path" ||
          name === "mix-blend-mode" ||
          name === "isolation" ||
          name === "z-index" ||
          name.startsWith("mask-") ||
          CssCascade.isInherited(name)
        ) {
          wrapper.style.setProperty(
            name,
            original.style.getPropertyValue(name),
          );
        }
      }
      const styler = p.shadowContext?.styler ?? this.styler;
      const style = CssCascade.flattenCascadedStyle(
        styler.getStyle(p.sourceNode as Element, false),
        this.context,
        this.regionIds,
        this.isFootnote,
      );
      // Restore the properties that ::first-letter overrides in the original
      for (const name of Object.keys(letter.firstPseudo.style)) {
        let value =
          isOverriddenByFirstLetter(name) &&
          style[name]?.evaluate(this.context, name);
        if (value && name === "font-family") {
          value = this.docFaces.filterFontFamily(value);
        }
        if (value) wrapper.style.setProperty(name, value.toString());
      }
      if (p.containingBlockForAbsolute) {
        // Resolve em offsets against the wrapper's own font, not the
        // enlarged first-letter font of the original fragment.
        for (const name of Object.keys(
          Vtree.delayedPropsIfRelativePositioned,
        )) {
          const value = style[name]?.evaluate(this.context, name);
          if (value)
            this.page.delayedItems.push(
              new Vtree.DelayedItem(wrapper, name, value),
            );
        }
      }
      wrapper.appendChild(view);
      view = wrapper;
    }
    return view;
  }

  /**
   * @return holding true if children should be processed
   */
  /**
   * Decide where ::marker of the list item that the cascade prepares to be
   * generated as an element (see CascadeInstance.processMarkerElementProps())
   * is put: in the first line of the list item, as the native ::marker is,
   * which may be in the block that the list item starts with, or in the block
   * that the block starts with, and so on. The blocks are known by their
   * cascaded display, which is not known yet when the list item is cascaded.
   * The marker put in a block is generated as ::marker of the block, with the
   * style of the marker of the list item. If the marker cannot be put there,
   * e.g., if the list item starts with a table or a nested list, the native
   * ::marker is used instead.
   * @returns the cascaded style of the element with the ::marker to generate
   */
  private placeMarkerElement(
    nodeContext: Vtree.NodeContext,
    element: Element,
    elementStyle: CssCascade.ElementStyle,
    computedStyle: { [key: string]: Css.Val },
    styler: CssStyler.AbstractStyler,
  ): CssCascade.ElementStyle {
    const pseudos = CssCascade.getStyleMap(elementStyle, "_pseudos");
    if (pseudos?.["marker"]) {
      const imageMethod = markerImageMethod(computedStyle);
      const target =
        imageMethod && imageMethod !== "element"
          ? null
          : markerElementTarget(
              element,
              pseudos,
              styler,
              this.context,
              nodeContext.writingMode,
              nodeContext.direction,
            );
      if (target) {
        // No native marker
        computedStyle["list-style-type"] = Css.ident.none;
        computedStyle["list-style-image"] = Css.ident.none;
        for (const name in computedStyle) {
          if (name.startsWith("--viv-marker-")) {
            delete computedStyle[name];
          }
        }
      }
      if (target === element) {
        markerElementTargets.delete(element);
        return elementStyle;
      }
      if (target) {
        markerElementTargets.set(element, target);
        movedMarkerHosts.set(target, element);
      } else {
        markerElementTargets.delete(element);
      }
      const { marker: _, ...otherPseudos } = pseudos;
      return { ...elementStyle, _pseudos: otherPseudos };
    }
    const host = movedMarkerHosts.get(element);
    if (host && markerElementTargets.get(host) === element) {
      return {
        ...elementStyle,
        _pseudos: {
          ...pseudos,
          marker: CssCascade.getStyleMap(
            styler.getStyle(host, false),
            "_pseudos",
          )["marker"],
        },
      };
    }
    return elementStyle;
  }

  /**
   * Load the image of `list-style-image` used as the marker, if how to show it
   * depends on whether it has a natural size (see markerImageMethod()).
   */
  private checkMarkerImage(computedStyle: {
    [key: string]: Css.Val;
  }): Task.Result<boolean> {
    const image = computedStyle["list-style-image"];
    if (
      !(image instanceof Css.URL) ||
      markerImageMethod(computedStyle) !== "element" ||
      markerImagesSized.has(image.url)
    ) {
      return Task.newResult(true);
    }
    const frame: Task.Frame<boolean> = Task.newFrame("checkMarkerImage");
    const imageElement = new Image();
    Net.loadElement(imageElement, image.url)
      .get()
      .then(() => {
        const continuation = frame.suspend();
        const finish = (sized: boolean) => {
          markerImagesSized.set(
            image.url,
            imageElement.naturalWidth ? sized : null,
          );
          continuation.schedule(true);
        };
        // Rejected for an SVG image without a natural size
        createImageBitmap(imageElement).then(
          (bitmap) => {
            bitmap.close();
            finish(true);
          },
          () => finish(false),
        );
      });
    return frame.result();
  }

  /**
   * The context of the list item whose ::marker is moved to the block that it
   * starts with, if the element is the marker (see placeMarkerElement()).
   */
  private movedMarkerHostContext(
    nodeContext: Vtree.NodeContext,
    element: Element,
  ): Vtree.NodeContext | null {
    const owner = nodeContext.shadowContext?.owner;
    if (!owner || PseudoElement.getPseudoName(element) !== "marker") {
      return null;
    }
    const host = movedMarkerHosts.get(owner);
    if (!host || markerElementTargets.get(host) !== owner) {
      return null;
    }
    for (let nc = nodeContext.parent; nc; nc = nc.parent) {
      if (nc.sourceNode === host) {
        return nc;
      }
    }
    return null;
  }

  private createElementView(
    nodeContext: Vtree.NodeContext,
    firstTime: boolean,
  ): Task.Result<boolean> {
    let needToProcessChildren = true;
    const frame: Task.Frame<boolean> = Task.newFrame("createElementView");

    // Figure out element's styles
    let element = this.sourceNode as Element;
    const styler = nodeContext.shadowContext
      ? nodeContext.shadowContext.styler
      : this.styler;
    let elementStyle = styler.getStyle(element, false);
    this.syncSemanticFootnoteCounterToTarget(element);
    if (!nodeContext.shadowContext) {
      const offset = this.xmldoc.getElementOffset(element);
      Matchers.NthFragmentMatcher.registerFragmentIndex(
        offset,
        nodeContext.fragmentIndex,
        0,
      );
    }
    const computedStyle: { [key: string]: Css.Val } = {};
    const cascadedMargins: { [key: string]: CssCascade.CascadeValue } = {};
    const semanticFootnoteStyleAccess: SemanticFootnote.SemanticFootnoteStyleAccess =
      {
        getStyle: (target) => this.styler.getStyle(target, false),
        getProp: (style, propName) =>
          style ? CssCascade.getProp(style, propName) : null,
        getStyleMap: (style, mapName) => CssCascade.getStyleMap(style, mapName),
        getMutableStyleMap: (style, mapName) =>
          CssCascade.getMutableStyleMap(style, mapName),
        createCascadeValue: (value, priority) =>
          new CssCascade.CascadeValue(value, priority),
        filterFootnoteMarkerContent: (content, target) =>
          content.filterValue(
            new CssCascade.ContentPropVisitor(
              this.styler.cascade,
              target,
              this.styler.cascade.counterResolver,
              this.styler.elementWindow.currentStyle,
              "footnote-marker",
            ),
          ).value,
      };
    if (PseudoElement.getPseudoName(element) === "first-line") {
      elementStyle = Object.fromEntries(
        Object.entries(
          CssCascade.flattenCascadedStyle(
            elementStyle,
            this.context,
            this.regionIds,
            this.isFootnote,
          ),
        ).filter(([name]) => !notFirstLineProps.test(name)),
      );
    }
    if (!nodeContext.parent) {
      const inheritedValues = this.inheritFromSourceParent(
        nodeContext,
        elementStyle,
      );
      elementStyle = inheritedValues.elementStyle;
      nodeContext.lang = inheritedValues.lang;
    }
    const positionCV: CssCascade.CascadeValue = elementStyle["position"];
    const floatCV: CssCascade.CascadeValue = elementStyle["float"];
    const floatReferenceCV: CssCascade.CascadeValue =
      elementStyle["float-reference"];
    const floatReference =
      floatCV &&
      !Css.isDefaultingValue(floatCV.value) &&
      floatCV.value !== Css.ident.none &&
      floatReferenceCV &&
      !Css.isDefaultingValue(floatReferenceCV.value)
        ? PageFloats.floatReferenceOf(floatReferenceCV.value.toString())
        : null;
    const isSemanticFootnoteInRootedShadow =
      !!nodeContext.shadowContext &&
      nodeContext.shadowContext.type === Vtree.ShadowType.ROOTED &&
      SemanticFootnote.isSemanticFootnoteElement(element);
    // A float in an inline element is moved to the block parent by the layout
    // (Layout.Column#layoutFloat), so it must not depend on the inheritance
    // from the inline ancestors either. (Issue #1479) Not in a footnote area,
    // since the source ancestors would miss its region rules such as
    // `:footnote-content { font-size: ... }`. Whether it floats is decided by
    // the winning value, which may come from a view-conditional rule such as
    // `::nth-fragment()`.
    const styleInInline =
      !this.isFootnote && nodeContext.parent?.inline
        ? CssCascade.flattenCascadedStyle(
            elementStyle,
            this.context,
            this.regionIds,
            false,
          )
        : null;
    const floatInInline = styleInInline?.["float"]?.evaluate(
      this.context,
      "float",
    );
    const isFloatInInline =
      !!floatInInline &&
      !Css.isDefaultingValue(floatInInline) &&
      floatInInline !== Css.ident.none &&
      floatInInline !== Css.ident.footnote;
    const firstLine =
      styleInInline &&
      floatInInline !== Css.ident.footnote &&
      this.isBoxInInline(element, styleInInline, nodeContext.parent.writingMode)
        ? this.getFirstLineContext(nodeContext)
        : null;
    if (
      nodeContext.parent &&
      (Display.isRunning(positionCV?.value) ||
        // repeated on other pages
        (positionCV && CssCascade.hasKeywordName(positionCV.value, "fixed")) ||
        (floatReference && PageFloats.isPageFloat(floatReference)) ||
        isSemanticFootnoteInRootedShadow ||
        isFloatInInline ||
        firstLine)
    ) {
      // Detached or transcluded content should inherit from the source tree,
      // not from the synthetic view parent.
      const inheritedValues = this.inheritFromSourceParent(
        nodeContext,
        elementStyle,
      );
      elementStyle = inheritedValues.elementStyle;
      nodeContext.lang = inheritedValues.lang;
      if (firstLine) {
        this.excludeFirstLineStyle(elementStyle, nodeContext, firstLine);
      }
    }
    elementStyle = SemanticFootnote.mergeSemanticFootnoteIncludeStyle(
      element,
      elementStyle,
      nodeContext.shadowContext,
      this.xmldoc.url,
      (reference) => this.xmldoc.getElement(reference),
      CssCascade.FOOTNOTE_COUNTER_ATTR,
      semanticFootnoteStyleAccess,
    );
    elementStyle = SemanticFootnote.mergeSemanticFootnoteRootStyle(
      element,
      elementStyle,
      nodeContext.shadowContext,
      this.context,
      semanticFootnoteStyleAccess,
    );
    nodeContext.writingMode = this.computeStyle(
      nodeContext.writingMode,
      nodeContext.direction === "rtl",
      elementStyle,
      computedStyle,
      cascadedMargins,
    );
    nodeContext.vertical = nodeContext.writingMode !== "horizontal-tb";
    if (nodeContext.parent?.firstPseudo?.count === 0) {
      giveWayToFirstLetter(computedStyle, nodeContext.parent.firstPseudo.style);
    }
    if (
      floatReference &&
      PageFloats.isPageFloat(floatReference) &&
      computedStyle["display"] === Css.ident.block
    ) {
      // Fix page float margin collapsing issue (Issue #1282)
      computedStyle["display"] = Css.ident.flow_root;
    }
    styler.processContent(element, computedStyle, nodeContext);
    if (
      PseudoElement.getPseudoName(element) === "footnote-call" &&
      !Vtree.nonTrivialContent(computedStyle["content"])
    ) {
      // A footnote call with `content: none` is not generated, as with
      // ::before and ::after, though its empty view is kept as the anchor of
      // the footnote. It must not remove the white space before it or join
      // the text around it (e.g., by the UA default white-space-trim and
      // wrap-before).
      delete computedStyle["white-space-trim"];
      delete computedStyle["wrap-before"];
      delete computedStyle["wrap-after"];
    }
    // ::marker moved from the list item to the block that it starts with
    // inherits from the list item (see placeMarkerElement())
    const markerHostContext = this.movedMarkerHostContext(nodeContext, element);
    if (markerHostContext) {
      nodeContext.inheritedProps = markerHostContext.inheritedProps;
    }
    this.transferPolyfilledInheritedProps(
      nodeContext,
      computedStyle,
      markerHostContext?.inheritedProps,
    );
    this.inheritLangAttribute(nodeContext);
    if (markerHostContext) {
      nodeContext.lang = markerHostContext.lang;
    }
    if (computedStyle["direction"]) {
      nodeContext.direction = computedStyle["direction"].toString();
    }

    // Sort out the properties
    const flow = computedStyle["flow-into"];
    if (flow && flow.toString() != this.flowName) {
      // foreign flow, don't create a view
      frame.finish(false);
      return frame.result();
    }
    if (!Scripts.allowScripts && element.localName === "script") {
      // An SVG script would run in the view.
      frame.finish(false);
      return frame.result();
    }
    if (
      element.localName === "script" &&
      element.namespaceURI === Base.NS.XHTML
    ) {
      Scripts.loadScript(
        element as HTMLScriptElement,
        this.viewport.window,
      ).thenFinish(frame);
      return frame.result();
    }

    let display: Css.Val | null | undefined = computedStyle["display"];

    if (
      SemanticFootnote.isSemanticFootnoteElement(element) &&
      !isSemanticFootnoteInRootedShadow &&
      element.hasAttribute(SemanticFootnote.SEMANTIC_FOOTNOTE_REFERENCED_ATTR)
    ) {
      // displayed as the footnote
      frame.finish(false);
      return frame.result();
    }

    if (Css.isDefaultingValue(display)) {
      if (display === Css.ident.initial || display === Css.ident.unset) {
        display = Css.ident.inline;
      } else if (display === Css.ident.inherit) {
        display = nodeContext.parent?.display
          ? Css.getName(nodeContext.parent.display)
          : null;
      } else {
        display = null;
      }
    }
    if (display === Css.ident.none && !this.creatingHiddenSVG) {
      // no content
      this.createHiddenSVG(nodeContext).then(() => {
        frame.finish(false);
      });
      return frame.result();
    }
    const isFlexItem =
      nodeContext.parent?.flexBreaks && element.localName !== "br";
    if (isFlexItem) {
      // Page breaks are possible before and after flex items.
      if (!display || Display.isInlineLevel(display)) {
        // The page names of inline elements are ignored (see page-type.ts).
        delete computedStyle["page"];
      }
      display = Display.blockify(display as Css.Ident);
      if (element.localName !== "math") {
        // The browser gives math elements `display: block math`.
        computedStyle["display"] = display;
      }
    }
    if (display?.toString() === "contents") {
      // No box is generated, so its children are not out of flow.
      delete computedStyle["position"];
      delete computedStyle["float"];
    }
    const isRoot = nodeContext.parent == null;
    const blockSize = computedStyle[nodeContext.vertical ? "width" : "height"];
    // Issue #1999: fixed-size grid boxes used as synthetic page references
    // must stay whole. Once fragmented, continuation fragments lose the block
    // size and later reference pages collapse.
    const displayType = Display.normalizeDisplay(display);
    const isFixedSize =
      !!blockSize &&
      !(blockSize === Css.ident.auto || Css.isDefaultingValue(blockSize));
    nodeContext.flexBreaks =
      displayType === "flex" && !isFixedSize
        ? this.getFlexBreaks(nodeContext, element, styler, computedStyle)
        : null;
    nodeContext.flexContainer =
      (displayType === "flex" && !nodeContext.flexBreaks) ||
      (displayType === "grid" && isFixedSize) ||
      // The items in a line are not broken.
      nodeContext.parent?.flexBreaks === "lines";
    const shadowResult = this.checkMarkerImage(computedStyle).thenAsync(() => {
      elementStyle = this.placeMarkerElement(
        nodeContext,
        element,
        elementStyle,
        computedStyle,
        styler,
      );
      return this.createShadows(
        nodeContext,
        element,
        isRoot,
        elementStyle,
        computedStyle,
        styler,
        this.context,
        nodeContext.shadowContext,
      );
    });
    shadowResult.then((shadowParam) => {
      nodeContext.nodeShadow = shadowParam;
      const position = computedStyle["position"] as Css.Ident;
      let floatSide: Css.Val | null = computedStyle["float"];
      if (
        Display.isAbsolutelyPositioned(position) ||
        (isFloatSide(floatSide) && !isFlexOrGridItem(nodeContext))
      ) {
        // The page names in out-of-flow boxes do not affect the page.
        nodeContext.pageType = undefined;
      }
      if (
        nodeContext.firstPseudo?.count === 0 &&
        (Display.isAbsolutelyPositioned(position) ||
          (floatSide &&
            floatSide !== Css.ident.none &&
            floatSide !== Css.ident.footnote &&
            !Css.isDefaultingValue(floatSide)))
      ) {
        // Out-of-flow descendants do not supply the originating block's letter.
        nodeContext.firstPseudo = null;
        nodeContext.pluginProps["outsideFirstLetter"] = 1;
      }
      let clearSide: Css.Ident | null = computedStyle["clear"] as Css.Ident;
      const writingMode = Css.getName(nodeContext.writingMode);
      const parentWritingMode = Css.getName(
        nodeContext.parent?.writingMode ?? nodeContext.writingMode,
      );
      const isFlowRoot = Display.isFlowRoot(element);
      const columnCount = computedStyle["column-count"];
      const columnWidth = computedStyle["column-width"];
      const isMultiColumn =
        (columnCount &&
          columnCount !== Css.ident.auto &&
          !Css.isDefaultingValue(columnCount)) ||
        (columnWidth &&
          columnWidth !== Css.ident.auto &&
          !Css.isDefaultingValue(columnWidth));
      nodeContext.establishesBFC = Display.establishesBFC(
        display,
        position,
        floatSide,
        isScrollContainer(computedStyle) ? Css.ident.hidden : null,
        writingMode,
        parentWritingMode,
        isMultiColumn || isFlowRoot,
      );
      nodeContext.containingBlockForAbsolute =
        Display.establishesCBForAbsolute(position);
      if (
        nodeContext.isInsideBFC() &&
        floatSide !== Css.ident.footnote &&
        !(floatReference && PageFloats.isPageFloat(floatReference))
      ) {
        // When the element is already inside a block formatting context
        // (except one from the root), float and clear can be controlled by
        // the browser and we don't need to care.
        floatSide = null;
        clearSide = null;
        if (nodeContext.parent?.flexBreaks) {
          // `float` has no effect on flex items.
          delete computedStyle["float"];
        }
      }
      let footnoteDisplay: Css.Val | null = null;
      let usesOutsideFootnoteMarker = false;
      const isFootnoteBodyInFootnoteArea =
        this.isFootnote &&
        (!nodeContext.parent ||
          nodeContext.pluginProps["nestedFootnoteDetached"] ||
          isSemanticFootnoteInRootedShadow);
      const semanticFootnoteStyle =
        SemanticFootnote.getSemanticFootnoteStyleState(
          element,
          nodeContext.shadowContext,
          semanticFootnoteStyleAccess,
        );
      SemanticFootnote.refreshSemanticFootnoteMarkerContent(
        semanticFootnoteStyle.sourceStyle,
        computedStyle,
        this.context,
      );
      footnoteDisplay = semanticFootnoteStyle.footnoteDisplay;
      // The UA ::marker rule resets text-transform. Explicit inheritance
      // is resolved when the marker properties are extracted.
      const markerTransform = computedStyle["--viv-marker-text-transform"];
      const marker = computedStyle["--viv-marker-content"];
      if (
        marker &&
        TextTransform.isFullWidth(markerTransform) &&
        !usesListStyleImage(computedStyle)
      ) {
        computedStyle["--viv-marker-source"] = marker;
        computedStyle["--viv-marker-content"] = TextTransform.transformMarker(
          marker,
          markerTransform,
          nodeContext.lang,
          computedStyle["--viv-marker-white-space"]?.toString(),
        );
        computedStyle["--viv-marker-text-transform"] =
          TextTransform.browserValue(markerTransform);
      }

      const floatSideName = isFloatSide(floatSide)
        ? floatSide.toString()
        : null;
      let floating = floatSideName !== null;
      if (floatSide) {
        // Don't want to set it in view DOM CSS.
        delete computedStyle["float"];
        if (floatSide === Css.ident.footnote) {
          footnoteDisplay =
            computedStyle["footnote-display"] || footnoteDisplay;
          usesOutsideFootnoteMarker = Vtree.nonTrivialContent(
            computedStyle["--viv-marker-content"],
          );
          if (isFootnoteBodyInFootnoteArea) {
            // Root of the footnote body being rendered in footnote area.
            // Nested footnote inside a footnote area: render as a detached block
            // entry, with call marker handled separately. (Issue #1352)
            floating = false;
            const footnoteDisplayName = footnoteDisplay?.toString();
            if (footnoteDisplayName) {
              computedStyle["--viv-footnote-display"] =
                Css.getName(footnoteDisplayName);
            }
            display = usesOutsideFootnoteMarker
              ? Css.getName("list-item")
              : footnoteDisplayName === "inline" ||
                  footnoteDisplayName === "compact"
                ? Css.ident.inline
                : Css.ident.block;
            computedStyle["display"] = display;
          } else {
            // Footnote body in main flow (not yet in footnote area):
            // render inline (only the call marker is visible), but keep
            // the blockified display variable so nodeContext.inline stays
            // false — layout needs this to collect the float properly.
            computedStyle["display"] = Css.ident.inline;
          }
        }
      }
      if (
        isFootnoteBodyInFootnoteArea &&
        SemanticFootnote.isSemanticFootnoteElement(element)
      ) {
        usesOutsideFootnoteMarker =
          usesOutsideFootnoteMarker ||
          Vtree.nonTrivialContent(computedStyle["--viv-marker-content"]);
        const footnoteDisplayName = footnoteDisplay?.toString();
        if (footnoteDisplayName) {
          computedStyle["--viv-footnote-display"] =
            Css.getName(footnoteDisplayName);
        }
        if (usesOutsideFootnoteMarker) {
          display = computedStyle["display"] = Css.getName("list-item");
        }
        if (
          !usesOutsideFootnoteMarker &&
          (footnoteDisplayName === "inline" ||
            footnoteDisplayName === "compact")
        ) {
          display = computedStyle["display"] = Css.ident.inline;
        }
      }
      if (clearSide) {
        if (clearSide === Css.ident.inherit) {
          if (nodeContext.parent && nodeContext.parent.clearSide) {
            clearSide = Css.getName(nodeContext.parent.clearSide);
          }
        }
        if (
          clearSide === Css.ident.left ||
          clearSide === Css.ident.right ||
          clearSide === Css.ident.top ||
          clearSide === Css.ident.bottom ||
          clearSide === Css.ident.inline_start ||
          clearSide === Css.ident.inline_end ||
          clearSide === Css.ident.block_start ||
          clearSide === Css.ident.block_end ||
          clearSide === Css.ident.inside ||
          clearSide === Css.ident.outside ||
          clearSide === Css.ident.both ||
          clearSide === Css.ident.all ||
          clearSide === Css.ident.same ||
          clearSide === Css.ident.column ||
          clearSide === Css.ident.region ||
          clearSide === Css.ident.page
        ) {
          delete computedStyle["clear"];
          // It applies to floats and block-level boxes in the flow, not to
          // inline-level boxes, internal table boxes and `display: contents`.
          if (
            floating ||
            (display &&
              !Display.isAbsolutelyPositioned(position) &&
              !Display.isInlineLevel(display) &&
              !/^(table-.*|contents)$/.test(display.toString()))
          ) {
            nodeContext.clearSide = clearSide.toString();
          } else if (
            element.localName === "br" &&
            !/^(same|column|region|page)$/.test(clearSide.toString())
          ) {
            // It also applies to `br`. Leave it to the browser, like the HTML
            // `clear` attribute. (Issue #2447)
            computedStyle["clear"] =
              clearSide === Css.ident.both || clearSide === Css.ident.all
                ? Css.ident.both
                : Css.getName(
                    PageFloats.resolveInlineFloatDirection(
                      clearSide.toString(),
                      nodeContext.writingMode,
                      nodeContext.direction,
                      this.page.side,
                    ),
                  );
          }
        }
      }
      const isListItem =
        Display.isListItem(display) &&
        !!(
          computedStyle["ua-list-item-count"] ||
          computedStyle["--viv-marker-content"]
        );
      for (const name of ["break-before", "break-after", "break-inside"]) {
        if (
          this.ignoredAvoidBreakValue &&
          CssCascade.hasKeywordName(
            computedStyle[name],
            this.ignoredAvoidBreakValue,
          ) &&
          // The contents of table cells are laid out in one column.
          !this.isInsideNonRootMultiColumn(nodeContext, 2)
        ) {
          computedStyle[name] = Css.ident.auto;
        }
      }
      const breakInside = computedStyle["break-inside"];
      if (
        floating ||
        (breakInside &&
          !Css.isDefaultingValue(breakInside) &&
          breakInside !== Css.ident.auto)
      ) {
        nodeContext.breakPenalty++;
      }
      if (
        display &&
        display !== Css.ident.inline &&
        Display.isInlineLevel(display)
      ) {
        // Don't break inside ruby, inline-block, etc.
        nodeContext.breakPenalty++;
      }
      // An absolutely positioned child is out of flow even when its display
      // is block-level (for example, flex). Keep it in the inline parent's
      // layout traversal so a page break cannot separate them. (#2162)
      const isAbsolutelyPositionedInInline =
        position === Css.ident.absolute && !!nodeContext.parent?.inline;
      nodeContext.inline =
        (!floating && !display) ||
        (!isFlexItem &&
          (Display.isInlineLevel(display) ||
            Display.isRubyInternalDisplay(display))) ||
        isAbsolutelyPositionedInInline;
      nodeContext.display = display ? display.toString() : "inline";
      nodeContext.floatSide = floating ? floatSideName : null;
      if (
        nodeContext.inline &&
        nodeContext.pageType !== undefined &&
        !isFlexOrGridItem(nodeContext) &&
        (LayoutHelper.REPLACED_OR_CONTROL.test(element.localName) ||
          LayoutHelper.isSpecialInlineNodeContext(nodeContext))
      ) {
        // Like text, it has the page name of its parent. Its contents cannot
        // be broken.
        this.syncPageTypeBoundary(nodeContext, nodeContext.pageType);
        nodeContext.pageType = undefined;
      }
      nodeContext.floatReference =
        floatReference || PageFloats.FloatReference.INLINE;
      const floatMinWrapBlock = computedStyle["float-min-wrap-block"];
      nodeContext.floatMinWrapBlock =
        floatMinWrapBlock && !Css.isDefaultingValue(floatMinWrapBlock)
          ? (floatMinWrapBlock as Css.Numeric)
          : null;

      // Leaves handling of multicol specified on non-root/body elements to the browser
      const insideNonRootMultiColumn =
        this.isInsideNonRootMultiColumn(nodeContext);

      const columnSpan = computedStyle["column-span"];
      nodeContext.columnSpan =
        !insideNonRootMultiColumn &&
        columnSpan &&
        !Css.isDefaultingValue(columnSpan)
          ? columnSpan
          : null;
      if (
        nodeContext.columnSpan &&
        CssCascade.hasKeywordName(nodeContext.columnSpan, "all")
      ) {
        // The browser would span the multi-column box that is only used to
        // find the page and column breaks. The box still contains the margins
        // and floats of its children, as with `column-span: all`.
        delete computedStyle["column-span"];
        if (Display.normalizeDisplay(computedStyle["display"]) === "block") {
          computedStyle["display"] = Css.ident.flow_root;
        }
      }
      if (!nodeContext.inline) {
        const breakAfter = computedStyle["break-after"];
        if (
          breakAfter &&
          !Css.isDefaultingValue(breakAfter) &&
          !(insideNonRootMultiColumn && breakAfter === Css.ident.column)
        ) {
          nodeContext.breakAfter = this.getPageBreakValue(
            breakAfter,
            nodeContext,
          );
          if (Break.forcedBreakValues[nodeContext.breakAfter]) {
            // delete computedStyle["break-after"];

            // Instead of deleting, set to "column" so that the browser can handle it.
            computedStyle["break-after"] = Css.ident.column;
          }
        }
        const breakBefore = computedStyle["break-before"];
        if (
          breakBefore &&
          !Css.isDefaultingValue(breakBefore) &&
          !(insideNonRootMultiColumn && breakBefore === Css.ident.column)
        ) {
          nodeContext.breakBefore = this.getPageBreakValue(
            breakBefore,
            nodeContext,
          );
          if (Break.forcedBreakValues[nodeContext.breakBefore]) {
            if (this.isAtStartOfPage()) {
              delete computedStyle["break-before"];
            } else {
              // Set to "column" so that the browser can handle it.
              computedStyle["break-before"] = Css.ident.column;
            }
          }
          if (nodeContext.fragmentIndex !== 1) {
            nodeContext.breakBefore = null;
          }
        }
        if (nodeContext.pageType !== undefined) {
          this.applyPageType(nodeContext, element, computedStyle);
        }
        if (
          this.getStartBreakType() === Break.START_MARGIN_BREAK &&
          this.isAtStartOfPage()
        ) {
          // The forced break was before the empty column.
          nodeContext.breakBefore = null;
        }
      }
      nodeContext.captionSide =
        (computedStyle["caption-side"] &&
          computedStyle["caption-side"].toString()) ||
        "top";
      const borderCollapse = computedStyle["border-collapse"];
      if (!borderCollapse || borderCollapse === Css.getName("separate")) {
        const borderSpacing = computedStyle["border-spacing"];
        let inlineBorderSpacing: Css.Val;
        let blockBorderSpacing: Css.Val;
        if (borderSpacing) {
          if (borderSpacing instanceof Css.SpaceList) {
            inlineBorderSpacing = borderSpacing.values[0];
            blockBorderSpacing = borderSpacing.values[1];
          } else {
            inlineBorderSpacing = blockBorderSpacing = borderSpacing;
          }
          if (inlineBorderSpacing.isNumeric()) {
            nodeContext.inlineBorderSpacing = Css.toNumber(
              inlineBorderSpacing,
              this.context,
            );
          }
          if (blockBorderSpacing.isNumeric()) {
            nodeContext.blockBorderSpacing = Css.toNumber(
              blockBorderSpacing,
              this.context,
            );
          }
        }
      }
      const footnotePolicy =
        (computedStyle["footnote-policy"] as Css.Ident) ||
        semanticFootnoteStyle.footnotePolicy;
      if (footnotePolicy && !Css.isDefaultingValue(footnotePolicy)) {
        computedStyle["--viv-footnote-policy"] = footnotePolicy;
      }
      nodeContext.footnotePolicy =
        footnotePolicy && !Css.isDefaultingValue(footnotePolicy)
          ? footnotePolicy
          : null;
      const firstPseudo = computedStyle["x-first-pseudo"] as Css.Int;
      if (
        firstPseudo &&
        // The browser finds the first line in such a box (Issue #2499)
        !(firstPseudo.num > 0 && LayoutHelper.isInUndividedBox(nodeContext))
      ) {
        const outerPseudo = nodeContext.parent
          ? nodeContext.parent.firstPseudo
          : null;
        nodeContext.firstPseudo = new Vtree.FirstPseudo(
          outerPseudo,
          /** Css.Int */
          firstPseudo.num,
          computedStyle,
        );
      }
      if (!nodeContext.inline) {
        this.processAfterIfcontinues(
          nodeContext,
          element,
          elementStyle,
          styler,
          this.context,
        );
      }
      const whiteSpaceCollapse = computedStyle["white-space-collapse"];
      if (whiteSpaceCollapse) {
        const collapse =
          whiteSpaceCollapse === Css.ident.initial
            ? "collapse"
            : whiteSpaceCollapse.toString();
        const whitespaceValue = Vtree.whitespaceFromCollapseValue(collapse);
        if (whitespaceValue !== null) {
          nodeContext.whitespace = whitespaceValue;
          nodeContext.lineBreaksPreserved = Vtree.preservesLineBreaks(collapse);
        }
      }
      if (this.whiteSpaceTrimUsed) {
        nodeContext.whiteSpaceTrim = WhiteSpaceTrim.resolveWhiteSpaceTrim(
          computedStyle["white-space-trim"],
          nodeContext.parent?.whiteSpaceTrim,
        );
      }
      const hyphenateCharacter = computedStyle["hyphenate-character"];
      if (hyphenateCharacter && hyphenateCharacter instanceof Css.Str) {
        nodeContext.hyphenateCharacter = hyphenateCharacter.str;
      }
      const wordBreak = computedStyle["word-break"];
      const lineBreak = computedStyle["line-break"];
      const overflowWrap = computedStyle["overflow-wrap"];
      if (
        wordBreak === Css.ident.break_all ||
        lineBreak === Css.ident.anywhere ||
        overflowWrap === Css.ident.break_word ||
        overflowWrap === Css.ident.anywhere
      ) {
        nodeContext.breakWord = true;
      }

      // Resolve formatting context
      this.resolveFormattingContext(
        nodeContext,
        firstTime,
        display,
        position,
        floatSide,
        isRoot,
      );
      if (nodeContext.parent) {
        firstTime = nodeContext.parent.formattingContext.isFirstTime(
          nodeContext,
          firstTime,
        );
      }
      if (!nodeContext.inline) {
        nodeContext.repeatOnBreak = this.processRepeatOnBreak(computedStyle);
        if (nodeContext.parent?.flexBreaks !== "lines") {
          this.findAndProcessRepeatingElements(nodeContext, element, styler);
        }
      }

      // Create the view element
      let custom = false;
      let isInOtherNamespace = false;
      let inner: Element | null = null;
      const fetchers: TaskUtil.Fetcher<string>[] = [];
      let ns = element.namespaceURI;
      let tag = element.localName;
      let originalTag = tag;
      if (ns == Base.NS.XHTML) {
        // WebKit recognizes these roles only on native HTML ruby elements.
        // Render CSS ruby spans with those native elements.
        if (Base.browserType === "webkit" && tag === "span") {
          if (display === Css.getName("ruby")) {
            tag = "ruby";
          } else if (display === Css.getName("ruby-base")) {
            tag = "rb";
          } else if (display === Css.getName("ruby-text")) {
            tag = "rt";
          }
        }
        if (xhtmlElementsRenderedAsDiv.has(tag)) {
          tag = "div";
        } else if (tag == "vide_") {
          tag = "video";
        } else if (tag == "audi_") {
          tag = "audio";
        } else if (tag == "object") {
          custom = true;
        }
        if (
          element.hasAttribute(PseudoElement.PSEUDO_ATTR) &&
          element.hasAttribute("src") &&
          computedStyle["content"] instanceof Css.URL
        ) {
          tag = "img";
        }
      } else if (ns == Base.NS.epub) {
        tag = "span";
        ns = Base.NS.XHTML;
      } else if (ns == Base.NS.SHADOW) {
        ns = Base.NS.XHTML;
        tag = nodeContext.inline ? "span" : "div";
      } else {
        custom = true;
        if (ns !== Base.NS.SVG && ns !== Base.NS.MATHML) {
          // An element in another namespace cannot have styles in the view
          // (Issue #2492)
          isInOtherNamespace = true;
          ns = Base.NS.XHTML;
          tag = "span";
        }
      }
      if (isListItem) {
        // `content: none` alone hides the native ::marker, and keeps the
        // list-style-type that descendants may inherit for their own native
        // ::marker, e.g., a bullet of a nested list item. WebKit before
        // Safari 27.3 does not support content on ::marker, and
        // `list-style-type: none` would be inherited, so make no list item
        // there.
        const markerContent = computedStyle["--viv-marker-content"];
        const markerNone = markerContent === Css.ident.none;
        // Keep display: list-item so the browser's native ::marker is used.
        if (firstTime && !(markerNone && Base.browserType === "webkit")) {
          tag = "li";
          if (usesListStyleImage(computedStyle)) {
            // Leave the image to list-style-image
            delete computedStyle["--viv-marker-content"];
          } else if (markerContent && !markerNone) {
            // We control marker content via --viv-marker-content CSS custom
            // property. WebKit cannot render content on ::marker, so fall
            // back to list-style-* when the resolved marker can be expressed
            // there. (Issue #2017)
            if (!applyWebKitMarkerFallback(computedStyle)) {
              computedStyle["list-style-type"] = Css.ident.none;
              computedStyle["list-style-image"] = Css.ident.none;
            }
          } else if (
            !markerNone &&
            Base.browserType === "chromium" &&
            computedStyle["list-style-position"] === Css.ident.inside &&
            /^disclosure-/.test(computedStyle["list-style-type"]?.toString())
          ) {
            computedStyle["--viv-marker-disclosure"] = Css.ident.inside;
          }
        } else {
          // Subsequent fragments, or no marker in WebKit: no marker, but
          // still a flow root for `flow-root list-item` (see establishesBFC())
          const displayKeyword = Display.normalizeDisplay(display);
          display =
            displayKeyword === "flow-root" || displayKeyword === "inline-block"
              ? Css.getName(displayKeyword)
              : Display.isInlineLevel(display)
                ? Css.ident.inline
                : Css.ident.block;
          computedStyle["display"] = display;
          tag = "div";
        }
      } else if (tag == "body" || tag == "li") {
        tag = "div";
      } else if (tag == "q") {
        tag = "span";
      }
      if (computedStyle["behavior"]) {
        const behavior = computedStyle["behavior"].toString();
        if (behavior != "none") {
          custom = true;
        }
      }
      if (
        (element as HTMLElement).dataset &&
        element.getAttribute("data-math-typeset") === "true"
      ) {
        custom = true;
      }
      // An image in the `content` property replaces the element. An img element
      // shows it, unless that would lose a link. (Issue #2470)
      const replacingImage =
        ns === Base.NS.XHTML &&
        !custom &&
        !/^(html|body)$/.test(originalTag) &&
        !/^(table-|contents$)/i.test(display?.toString())
          ? Vtree.getReplacingImage(computedStyle["content"])
          : null;
      if (
        replacingImage &&
        tag !== "a" &&
        // WebKit does not paint a gradient as the content of an img element
        !(
          Base.browserType === "webkit" &&
          /^[^(]*-gradient\(/i.test(replacingImage.toString())
        )
      ) {
        tag = "img";
      }
      const parentNode = nodeContext.parent
        ? nodeContext.parent.viewNode
        : null;
      const customResult = custom
        ? this.customRenderer(element, parentNode as Element, computedStyle)
        : Task.newResult<Element | null>(null);
      const elemResult = customResult.thenAsync((result) => {
        if (result && result.localName !== "object") {
          // Including the handler of an EPUB media type for an object element
          return Task.newResult<Element | null>(result);
        }
        return this.isEmbeddedImage(element).thenAsync((isImage) => {
          if (isImage) {
            // The size of an image in an object or embed element is not known
            // before the element is in the document, and Chromium prints an SVG
            // image there at a wrong size, or not at all if it is not on the
            // displayed page. Render it as an img element. (Issue #2712)
            tag = "img";
            custom = false;
            result = null;
          }
          return Task.newResult(result);
        });
      });
      elemResult.then((result) => {
        if (result) {
          if (custom) {
            needToProcessChildren =
              result.getAttribute("data-adapt-process-children") == "true";
            // A custom-rendered subtree (e.g. MathML imported for MathJax)
            // keeps the source's style attributes instead of being styled
            // through Base.setCSSProperty(), which registers the documents
            // with annotation styles (see ruby-emphasis.ts).
            if (
              result.matches('[style*="text-emphasis"]') ||
              result.querySelector('[style*="text-emphasis"]')
            ) {
              Base.markAnnotatedDocument(result.ownerDocument);
            }
            // The UA stylesheet selects on the style keys instead of on the
            // style attributes (see Base.STYLE_KEYS_ATTR).
            Base.updateStyleKeysFromStyleAttributes(result);
          }
        } else if (
          computedStyle["display"] === Css.ident.none &&
          !this.creatingHiddenSVG
        ) {
          // No element should be created if display:none is set.
          // (Fix issue #924)
          frame.finish(false);
          return;
        } else {
          result = this.createElement(ns, tag);
        }

        if (
          !isRoot &&
          isMultiColumn &&
          computedStyle["column-fill"] === Css.ident.auto
        ) {
          const blockSize = nodeContext.vertical
            ? computedStyle["width"]
            : computedStyle["height"];
          if (
            !blockSize ||
            blockSize === Css.ident.auto ||
            Css.isDefaultingValue(blockSize)
          ) {
            // To make `column-fill: auto` with auto block size work on non-root multi-column,
            // we change it to `balance` here, and after layout, we change it back.
            // (Issue #1720, #1758)
            result.setAttribute("data-viv-saved-column-fill", "auto");
            computedStyle["column-fill"] = Css.ident.balance;
          }
        }

        if (tag != originalTag) {
          result.setAttribute("data-vivliostyle-original-tag", originalTag);
          if (originalTag === "html" || originalTag === "body") {
            result.role = "presentation";
          }
        }
        if (
          element === this.xmldoc.root &&
          this.xmldoc.body &&
          Display.normalizeDisplay(display) === "block"
        ) {
          // The html element contains the margins of its children. Not for
          // other root elements, which may begin with text: the box would take
          // the text-indent of its first line. (Issue #2616)
          result.setAttribute("data-viv-contain-margin", "");
        }
        if (tag == "a" || (isInOtherNamespace && originalTag === "a")) {
          result.addEventListener("click", this.page.hrefHandler, false);
        }
        if (inner) {
          this.applyPseudoelementStyle(nodeContext, "inner", inner);
          result.appendChild(inner);
        }
        if (
          result.localName == "iframe" &&
          result.namespaceURI == Base.NS.XHTML
        ) {
          initIFrame(result as HTMLIFrameElement);
        }
        if (
          /^(iframe|object)$/.test(result.localName) &&
          result.namespaceURI == Base.NS.XHTML &&
          this.viewport.pixelRatio > 0 &&
          Base.browserType === "chromium"
        ) {
          zoomEmbeddedDocumentInPrint(
            result as HTMLIFrameElement | HTMLObjectElement,
            this.viewport.pixelRatio,
          );
        }
        const imageResolution = nodeContext.inheritedProps[
          "image-resolution"
        ] as number | undefined;
        const images: {
          image: HTMLElement;
          element: HTMLElement;
          fetcher: TaskUtil.Fetcher<string>;
        }[] = [];
        const cssWidth = computedStyle["width"];
        const cssHeight = computedStyle["height"];
        const attrWidth = element.getAttribute("width");
        const attrHeight = element.getAttribute("height");
        const hasAutoWidth =
          cssWidth === Css.ident.auto || (!cssWidth && !attrWidth);
        const hasAutoHeight =
          cssHeight === Css.ident.auto || (!cssHeight && !attrHeight);
        const attributes = element.attributes;
        const attributeCount = attributes.length;
        let delayedSrc: string | null = null;
        let delayedAlt: string | null = null;
        if (tag == "img" && originalTag == "object") {
          // The fallback content describes the image
          delayedAlt =
            element.textContent?.trim() ||
            element.querySelector("img[alt]")?.getAttribute("alt") ||
            null;
        }

        // Workaround for issue #1439
        // `<tr><a id="…"></a><td>…` causes table layout issue, so change to
        // `<tr><td><a id="…"></a>…`
        const parentLastElementChild = (
          nodeContext.parent?.viewNode as Element | null
        )?.lastElementChild;
        if (
          display === Css.ident.table_cell &&
          parentLastElementChild?.localName === "a"
        ) {
          result.appendChild(parentLastElementChild);
        }

        for (let i = 0; i < attributeCount; i++) {
          const attribute = attributes[i];
          const attributeNS = attribute.namespaceURI;
          let attributeName = attribute.localName;
          let attributeValue = attribute.value;
          if (!attributeNS) {
            if (isInOtherNamespace && !/^(id|class)$/.test(attributeName)) {
              continue; // it must not act as an HTML attribute, like `hidden`
            }
            if (!Scripts.allowScripts && attributeName.startsWith("on")) {
              continue; // don't propagate JavaScript code
            }
            if (attributeName == "style") {
              continue; // we do styling ourselves
            }
            if (
              replacingImage &&
              /^(src|srcset|sizes|loading)$/.test(attributeName)
            ) {
              continue; // the image is replaced
            }
            if (attributeName == Base.STYLE_KEYS_ATTR) {
              continue; // the keys come from the styles that we set
            }
            if (
              attributeName === "data-viv-float" ||
              attributeName === LayoutHelper.DIVIDED_FLOAT_ATTR
            ) {
              // Marks the CSS floats laid out by Column.layoutFloat(), or
              // divided at the page break; one in the source must not make an
              // element a float. (Issue #2285)
              continue;
            }
            if (
              attributeName === "media" &&
              tag === "source" &&
              ns === Base.NS.XHTML &&
              element.parentElement?.localName === "picture"
            ) {
              // Evaluate the media query on <source> inside <picture>
              // using Vivliostyle's media context (print mode by default).
              // The browser evaluates media queries in screen mode,
              // so we need to adjust the media attribute to match.
              try {
                const scope = this.context.rootScope;
                const handler = new CssParser.ParserHandler(scope);
                const tokenizer = new CssTokenizer.Tokenizer(
                  attributeValue,
                  handler,
                );
                const condExpr = CssParser.parseMediaQuery(
                  tokenizer,
                  handler,
                  "",
                );
                if (condExpr) {
                  const matches = condExpr.toExpr().evaluate(this.context);
                  if (matches) {
                    // Media matches: remove the media attribute so the
                    // browser uses this source unconditionally.
                    continue;
                  } else {
                    // Media doesn't match: prevent browser from using
                    // this source.
                    attributeValue = "not all";
                  }
                }
              } catch {
                // If parsing fails, leave the attribute as-is.
              }
            }
            // The name of an HTML `a` element is a link target like an id, but
            // the names of other elements, such as `input`, are not.
            if (
              attributeValue &&
              (attributeName == "id" ||
                (attributeName == "name" &&
                  originalTag == "a" &&
                  ns == Base.NS.XHTML))
            ) {
              if (tag != originalTag && !element.hasAttribute("id")) {
                // An `a` element rendered as a list item is not a link target
                // by its name.
                attributeName = "id";
              }
              result.setAttribute(
                attributeName,
                this.documentURLTransformer.transformId(
                  attributeValue,
                  this.xmldoc.url,
                ),
              );
              // Collect ids on the page (only first time).
              if (firstTime) {
                this.registerElementWithId(element, result, attributeValue, {
                  lang: nodeContext.lang,
                  lineBreaksPreserved: nodeContext.lineBreaksPreserved,
                });
              }
              continue;
            }

            if (
              attributeName == "data" &&
              tag == "img" &&
              originalTag == "object"
            ) {
              attributeName = "src";
            }
            // TODO: understand the element we are working with.
            if (
              attributeName == "src" ||
              attributeName == "href" ||
              attributeName == "poster"
            ) {
              attributeValue = this.resolveURL(attributeValue);
              if (attributeName === "href") {
                attributeValue = this.documentURLTransformer.transformHref(
                  attributeValue,
                  this.xmldoc.url,
                );
              } else {
                // Convert WPT raw.githack.com URLs to wpt.live for resource
                // attributes (src, poster) so dynamic endpoints work.
                attributeValue = Base.resolveWptResourceURL(attributeValue);
              }
              // Convert about:blank to data:text/html, so iframes and other
              // embedded elements load natively without stalling on a missed
              // load event.
              if (attributeName === "src") {
                attributeValue = Base.convertAboutBlankURL(attributeValue);
              }
            } else if (attributeName == "srcdoc" && tag == "iframe") {
              attributeValue = addBaseToSrcdoc(
                attributeValue,
                this.xmldoc.baseURL,
              );
            } else if (attributeName == "srcset") {
              attributeValue = attributeValue
                .split(",")
                .map((entry) => {
                  const parts = entry.trim().split(/\s+/);
                  const url = Base.resolveWptResourceURL(
                    this.resolveURL(parts[0]),
                  );
                  return parts.length > 1
                    ? `${url} ${parts.slice(1).join(" ")}`
                    : url;
                })
                .join(",");
            } else if (
              attributeName === "data" &&
              custom &&
              tag === "object" &&
              result.hasAttribute("data")
            ) {
              // the data attribute is already set in OPFView.makeObjectView()
              continue;
            } else if (
              /^(for|form|headers|list|popovertarget|commandfor|aria-(activedescendant|controls|describedby|details|errormessage|flowto|labelledby|owns))$/.test(
                attributeName,
              )
            ) {
              attributeValue = this.transformIdReferences(attributeValue);
            }
            if (
              attributeName === "poster" &&
              tag === "video" &&
              ns === Base.NS.XHTML
            ) {
              const image = new Image();
              const fetcher = Net.loadElement(image, attributeValue);
              if (hasAutoWidth && hasAutoHeight) {
                fetchers.push(fetcher);
                images.push({
                  image,
                  element: result as HTMLElement,
                  fetcher,
                });
              } else {
                this.page.fetchers.push(fetcher);
              }
            }
          } else if (attributeNS == "http://www.w3.org/2000/xmlns/") {
            continue; // namespace declaration (in Firefox)
          } else if (attributeNS == Base.NS.XLINK) {
            if (attributeName == "href") {
              attributeValue = this.documentURLTransformer.transformHref(
                this.resolveURL(attributeValue),
                this.xmldoc.url,
              );
            }
          }
          if (this.isSVGUrlAttribute(attributeName)) {
            attributeValue = Urls.transformURIs(
              attributeValue,
              this.xmldoc.url,
              this.documentURLTransformer,
              // A fragment alone refers to this document, whatever its base
              // URL is.
              (url) => (url.startsWith("#") ? url : this.resolveURL(url)),
            );
          }
          if (
            ns === Base.NS.SVG &&
            !attributeNS &&
            ViewFactory.svgLengthAttributeRegExp.test(attributeName)
          ) {
            attributeValue = this.convertLengthsInSVGAttribute(
              attributeValue,
              nodeContext.vertical,
            );
          }
          if (attributeNS) {
            const attributePrefix = namespacePrefixMap[attributeNS];
            if (attributePrefix) {
              attributeName = `${attributePrefix}:${attributeName}`;
            }
          }
          if (
            attributeName == "src" &&
            !attributeNS &&
            (tag == "img" || tag == "input") &&
            ns == Base.NS.XHTML
          ) {
            // HTML img element should start loading only once all
            // attributes are assigned.
            delayedSrc = attributeValue;
          } else if (
            attributeName == "alt" &&
            !attributeNS &&
            tag == "img" &&
            ns == Base.NS.XHTML
          ) {
            // The alt attribute should be assigned after the src attribute
            // to avoid the image box size being determined by the alt text.
            // (Issue #1343)
            delayedAlt = attributeValue;
          } else if (
            attributeName == "href" &&
            tag == "image" &&
            ns == Base.NS.SVG &&
            (attributeNS == Base.NS.XLINK || !attributeNS)
          ) {
            // For SVG2 namespace-less href, also set the href attribute
            // on the element since loadElement only sets xlink:href.
            if (!attributeNS) {
              result.setAttribute(attributeName, attributeValue);
            }
            this.page.fetchers.push(Net.loadElement(result, attributeValue));
          } else {
            // When the document is not XML document (e.g. non-XML HTML)
            // attributeNS can be null
            if (attributeNS) {
              result.setAttributeNS(attributeNS, attributeName, attributeValue);
            } else {
              try {
                result.setAttribute(attributeName, attributeValue);
              } catch (err) {
                Logging.logger.warn(err);
              }
            }
          }
        }
        if (firstTime && !element.getAttribute("id")) {
          // Id generated for an element with a CSS bookmark
          const generatedId = Base.getGeneratedId(element);
          if (generatedId) {
            result.setAttribute(
              "id",
              this.documentURLTransformer.transformId(
                generatedId,
                this.xmldoc.url,
              ),
            );
            this.registerElementWithId(element, result, generatedId, {
              lang: nodeContext.lang,
              lineBreaksPreserved: nodeContext.lineBreaksPreserved,
            });
          }
        }
        if (replacingImage) {
          result.setAttribute("data-viv-content-image", "");
        }
        if (replacingImage instanceof Css.URL && tag === "img") {
          delayedSrc = Base.resolveWptResourceURL(
            this.resolveURL(replacingImage.url),
          );
          const content = computedStyle["content"];
          if (content instanceof Css.SpaceList) {
            // Alternative text after a slash
            const strings = content.values.filter((v) => v instanceof Css.Str);
            if (strings.length) {
              delayedAlt = strings.map((v) => (v as Css.Str).str).join("");
            }
          }
          // Without a broken image icon if it cannot be loaded (Issue #2664)
          delayedAlt ??= "";
        } else if (replacingImage) {
          loadImages(replacingImage, fetchers);
        }
        if (delayedSrc) {
          const image = tag === "input" ? new Image() : result;
          const hasImageResolution =
            imageResolution > 0 && imageResolution !== 1;
          const usesSrcset =
            hasImageResolution &&
            tag === "img" &&
            !(image as HTMLImageElement).srcset &&
            element.parentElement?.localName !== "picture";
          if (usesSrcset) {
            // The browser divides the natural size by the resolution, so that
            // size limits keep the aspect ratio. With a width descriptor, the
            // src attribute is ignored. (Issue #607)
            const url = delayedSrc
              .replace(/[\t\n\r]/g, "")
              .replace(/^ +| +$/g, "")
              .replace(/[ \f]|,$/g, encodeURIComponent);
            (image as HTMLImageElement).sizes = `${1000 / imageResolution}px`;
            (image as HTMLImageElement).srcset = `${url} 1000w`;
          }
          const imageFetcher = Net.loadElement(image, delayedSrc, delayedAlt);
          if (image !== result) {
            (result as HTMLImageElement).src = delayedSrc;
          }
          const isInsideRunningElement = (): boolean => {
            // Check if the image is inside a position:fixed or running element
            // which is converted to position:fixed.
            if (computedStyle["position"] === Css.ident.fixed) {
              return true;
            }
            for (
              let p = nodeContext.parent?.viewNode as HTMLElement | null;
              p && p !== this.viewRoot;
              p = p.parentElement
            ) {
              if (p.style?.["position"] === "fixed") {
                return true;
              }
            }
            return false;
          };
          const hasFixedBlockSize = (): boolean => {
            // A percentage or a keyword is usually same as auto, which means
            // the size is not determined until the image is loaded.
            const blockSize = nodeContext.vertical ? cssWidth : cssHeight;
            const attrBlockSize = nodeContext.vertical ? attrWidth : attrHeight;
            return blockSize
              ? blockSize.isNumeric() && (blockSize as Css.Numeric).unit !== "%"
              : /^\s*\d[\d.]*(?![\d.%])/.test(attrBlockSize);
          };
          if (
            !hasAutoWidth &&
            !hasAutoHeight &&
            hasFixedBlockSize() &&
            !isInsideRunningElement()
          ) {
            // No need to wait for the image, does not affect layout
            this.page.fetchers.push(imageFetcher);
          } else {
            if (
              hasAutoWidth &&
              hasAutoHeight &&
              hasImageResolution &&
              !usesSrcset
            ) {
              images.push({
                image: image as HTMLElement,
                element: result as HTMLElement,
                fetcher: imageFetcher,
              });
            }
            fetchers.push(imageFetcher);
          }
        } else if (
          !delayedSrc &&
          tag === "img" &&
          ns === Base.NS.XHTML &&
          ((result as HTMLImageElement).srcset ||
            element.parentElement?.localName === "picture")
        ) {
          // <img srcset="..."> without src, or <img> inside <picture>:
          // wait for the image to load.
          // Use page.fetchers (not layout-blocking fetchers) because the
          // image source may only be resolved after DOM insertion (e.g.,
          // <picture><source srcset="..."><img></picture>).
          this.page.fetchers.push(Net.loadElement(result));
        }
        if (!replacingImage || delayedSrc) {
          delete computedStyle["content"];
        }

        // Preload marker images referenced via --viv-marker-content or
        // list-style-image so that pagination waits for them, avoiding late
        // reflow.
        const markerContent =
          computedStyle["--viv-marker-content"] ||
          (isListItem && computedStyle["list-style-image"]);
        if (markerContent) {
          const markerValues =
            markerContent instanceof Css.SpaceList
              ? markerContent.values
              : [markerContent];
          for (const v of markerValues) {
            if (v instanceof Css.URL && v.url) {
              fetchers.push(Net.loadElement(new Image(), v.url));
            }
          }
        }

        if (
          (nodeContext.floatSide || isFloatSide(computedStyle["float"])) &&
          computedStyle["shape-outside"]
        ) {
          // Lines are broken along the shape of the image. The browser has it
          // at once if it was last loaded in the same mode. (Issue #2535)
          loadImages(computedStyle["shape-outside"], fetchers, "anonymous");
        }

        // Wait for the content of object, embed and iframe elements to load.
        // This ensures embedded documents (including their images and
        // resources) are fully rendered.
        // Use result.localName instead of tag because custom renderer may
        // convert <object> to <iframe> (e.g., for bound content).
        if (
          result.namespaceURI === Base.NS.XHTML &&
          ((result.localName === "object" && result.hasAttribute("data")) ||
            (/^(embed|iframe)$/.test(result.localName) &&
              result.hasAttribute("src")))
        ) {
          // Force eager loading of loading="lazy" to prevent blocking.
          if ((result as HTMLIFrameElement).loading === "lazy") {
            (result as HTMLIFrameElement).loading = "eager";
          }
          const fetcher = Net.loadElement(result);
          fetcher.element = result;
          this.page.fetchers.push(fetcher);
        }

        makeScrollContainerDivisible(nodeContext, computedStyle);
        this.preprocessElementStyle(nodeContext, computedStyle);
        inheritFromSource(computedStyle, nodeContext, this.styler, (style) => {
          const parentStyle: { [key: string]: Css.Val } = {};
          this.computeStyle(
            nodeContext.writingMode,
            nodeContext.direction === "rtl",
            style,
            parentStyle,
          );
          return parentStyle;
        });
        // The relative lengths of the moved marker, e.g., `font-size: 0.8em`,
        // are relative to the list item
        this.computedStyleParentViewNodeOverride =
          (markerHostContext?.viewNode as Element) ?? null;
        try {
          this.applyComputedStyles(
            result,
            computedStyle,
            nodeContext.whiteSpaceTrim,
          );
        } finally {
          this.computedStyleParentViewNodeOverride = null;
        }
        if (
          nodeContext.inline &&
          nodeContext.parent?.vertical &&
          (LayoutHelper.REPLACED_OR_CONTROL.test(result.localName) ||
            /^inline-/.test(Display.normalizeDisplay(display)))
        ) {
          LayoutHelper.keepAtomicInlineInColumn(result as HTMLElement);
        }
        if (markerHostContext?.viewNode && nodeContext.parent?.viewNode) {
          inheritMovedMarkerStyle(
            result as HTMLElement,
            markerHostContext.viewNode as Element,
            nodeContext.parent.viewNode as Element,
            elementStyle,
            computedStyle,
          );
          if (markerHostContext.lang !== nodeContext.parent.lang) {
            result.setAttribute("lang", markerHostContext.lang ?? "");
          }
        }
        this.applyWrapBeforeAfter(
          result,
          computedStyle,
          nodeContext,
          firstTime,
        );
        if (
          result.localName === "span" &&
          TextTransform.isFullWidth(
            nodeContext.inheritedProps["text-transform"],
          )
        ) {
          Counters.markFullWidthCounter(
            result,
            nodeContext.inheritedProps["text-transform"].toString(),
            nodeContext.lang,
            nodeContext.whitespace,
            JSON.stringify([
              nodeContext.inheritedProps["text-autospace"]?.toString(),
              nodeContext.inheritedProps["text-spacing-trim"]?.toString(),
              nodeContext.inheritedProps["hanging-punctuation"]?.toString(),
              nodeContext.vertical,
            ]),
          );
        }
        RubyEmphasis.registerViewContext(result, nodeContext, position);
        if (computedStyle["ruby-position"]) {
          result.setAttribute(
            "data-viv-ruby-position",
            computedStyle["ruby-position"].toString(),
          );
        }
        RubyEmphasis.prepareRubyAnnotation(
          result,
          nodeContext.parent?.viewNode as HTMLElement | null,
          computedStyle,
          this.viewport.window,
          nodeContext.parent?.sourceNode as Element | null,
          (source) =>
            CssCascade.getProp(styler.getStyle(source, false), "display")
              ?.evaluate(this.context, "display")
              .toString(),
          cascadedMargins,
        );

        this.resolvePercentageInFragmentedBlock(result, nodeContext);
        if (nodeContext.inline) {
          if (!firstTime) {
            Break.setBoxBreakFlag(result, "inline-start");
            if (Break.isCloneBoxDecorationBreak(result)) {
              Break.setBoxBreakFlag(result, "clone");
            }
          }
        } else {
          if (!firstTime) {
            const blockSizeP = nodeContext.vertical ? "width" : "height";
            const blockSize = Base.getCSSProperty(result, blockSizeP);
            if (blockSize) {
              if (
                nodeContext.display === "table-cell" &&
                isDefiniteBlockSize(blockSize) &&
                !blockSize.includes("%")
              ) {
                (result as HTMLElement).style.setProperty(
                  "--viv-table-cell-block-size",
                  blockSize,
                );
              }
              // When a box with a specified block size is fragmented,
              // the fragmented box should not have the block size.
              // If the box is table-row, set a very small block size
              // (0 does not work in Firefox, so use 0.01px instead)
              // to prevent the row block size from expanding due to
              // large rowspanning cells.
              Base.setCSSProperty(
                result,
                blockSizeP,
                nodeContext.display === "table-row" ? "0.01px" : "",
              );
            }
            Base.setCSSProperty(result, `min-${blockSizeP}`, "");
            Break.setBoxBreakFlag(result, "block-start");
            if (Break.isCloneBoxDecorationBreak(result)) {
              Break.setBoxBreakFlag(result, "clone");
            } else {
              Break.removeTextBoxTrim(result, "start");
            }
            Break.setMarginDiscardFlag(result, "block-start");
          } else if (
            !Display.isAbsolutelyPositioned(computedStyle["position"])
          ) {
            const marginBreak = computedStyle["margin-break"];

            // Detect forced or unforced break at this point
            // to handle margin-break properly.
            const breakType = this.getBreakTypeAt(nodeContext);
            const anyBreak = breakType !== null;
            const unforcedBreak = breakType === "auto";
            const truncatable =
              marginBreak !== Css.ident.keep &&
              anyBreak &&
              !nodeContext.floatSide &&
              // Items side by side stay aligned.
              (nodeContext.parent?.flexBreaks === "items" ||
                !isFlexOrGridItem(nodeContext));
            if (
              (marginBreak === Css.ident.discard && anyBreak) ||
              (truncatable && unforcedBreak)
            ) {
              Break.setMarginDiscardFlag(result, "block-start");
            } else {
              nodeContext.startMarginTruncatable =
                truncatable &&
                this.getStartBreakType() !== Break.START_MARGIN_BREAK;
            }
          }
        }
        if (isListItem) {
          if (computedStyle["ua-list-item-count"]) {
            result.setAttribute(
              "value",
              computedStyle["ua-list-item-count"].stringValue(),
            );
          }
        }

        this.viewNode = result;
        if (fetchers.length) {
          TaskUtil.waitForFetchers(fetchers).then(() => {
            if (imageResolution !== undefined && imageResolution > 0) {
              this.modifyElemDimensionWithImageResolution(
                images,
                imageResolution,
                computedStyle,
                nodeContext.vertical,
              );
            }
            frame.finish(needToProcessChildren);
          });
        } else {
          frame.timeSlice().then(() => {
            frame.finish(needToProcessChildren);
          });
        }
      });
    });
    return frame.result();
  }

  /**
   * Check whether an HTML object or embed element shows an image.
   */
  private isEmbeddedImage(element: Element): Task.Result<boolean> {
    const url =
      element.namespaceURI !== Base.NS.XHTML
        ? null
        : element.localName === "object"
          ? element.getAttribute("data")
          : element.localName === "embed"
            ? element.getAttribute("src")
            : null;
    if (
      !url ||
      !/^\s*(image\/.*)?$/i.test(element.getAttribute("type") ?? "")
    ) {
      return Task.newResult(false);
    }
    const src = Base.resolveWptResourceURL(this.resolveURL(url));
    const image = new Image();
    return Net.loadElement(image, src)
      .get()
      .thenAsync(() => Task.newResult(image.naturalWidth > 0));
  }

  /**
   * Check if the current position is at the start of a page.
   * This is used to determine whether a forced break should be ignored.
   * (Issue #1608)
   */
  private isAtStartOfPage(): boolean {
    for (let nc = this.nodeContext; nc?.parent && !nc.after; nc = nc.parent) {
      let node =
        nc === this.nodeContext && !nc.viewNode
          ? nc.parent.viewNode?.lastChild
          : nc.viewNode?.previousSibling;
      while (
        node &&
        (Vtree.canIgnore(node, nc.parent.whitespace) ||
          LayoutHelper.isOutOfFlow(node))
      ) {
        node = node.previousSibling;
      }
      if (node) {
        return false;
      }
    }
    return true;
  }

  /**
   * Check if the current element is inside multi-column element
   * that is not root or body element in the source tree.
   *
   * Note: vivliostyle handles multi-column on the root and body element on its own,
   * but leaves it to the browser to handle other multi-column.
   * This check is for such non-root/body multi-column.
   *
   * @param minColumnCount 2 to exclude multi-column elements with only one
   *     column, e.g. those used to lay out the contents of table cells
   */
  private isInsideNonRootMultiColumn(
    nodeContext: Vtree.NodeContext,
    minColumnCount = 1,
  ): boolean {
    const element = nodeContext.parent?.viewNode as Element;
    const multiColumn =
      element && LayoutHelper.findAncestorNonRootMultiColumn(element);
    return (
      !!multiColumn &&
      !(
        parseFloat((multiColumn as HTMLElement).style.columnCount) <
        minColumnCount
      )
    );
  }

  /**
   * The break value for breaks between pages. Inside non-root multi-column
   * elements, `avoid-column` avoids them, too, but the value in the style is
   * kept, because the browser breaks the columns there. (Issue #584)
   */
  private getPageBreakValue(
    value: Css.Val,
    nodeContext: Vtree.NodeContext,
  ): string {
    return Break.isAvoidBreakValue(value.toString()) &&
      this.isInsideNonRootMultiColumn(nodeContext, 2)
      ? "avoid"
      : value.toString();
  }

  /**
   * Check if the current position is at a forced or unforced break
   * (Fix for Issue #690)
   *
   * @param nodeContext
   * @returns forced break type, or "auto" for unforced break, or null for not break
   */
  private getBreakTypeAt(nodeContext: Vtree.NodeContext): string | null {
    // Skip break detection for tables; fragmentation is handled by table.ts
    if (this.isInsideTable(nodeContext)) {
      return null;
    }
    const startBreakType = this.getStartBreakType();
    for (
      let nc: Vtree.NodeContext | null = nodeContext;
      nc && !nc.after;
      nc = nc.parent
    ) {
      if (Break.isForcedBreakValue(nc.breakBefore)) {
        return nc.breakBefore; // forced break
      }
      const parent = nc.parent;
      if (
        nc.fragmentIndex === 1 &&
        !parent &&
        startBreakType !== Break.START_MARGIN_BREAK
      ) {
        if (nc.sourceNode === nc.sourceNode.ownerDocument?.documentElement) {
          // beginning of document
          return "page";
        } else {
          // page floats, etc.
          return null;
        }
      }
      if (!parent) {
        // Empty if the column is not in the document, e.g. for a table cell
        const columnWritingMode = this.viewport.window.getComputedStyle(
          this.viewRoot,
        ).writingMode;
        if (
          columnWritingMode &&
          CssLogicalUtil.toPhysical("block-start", columnWritingMode) !==
            CssLogicalUtil.toPhysical("block-start", nodeContext.writingMode)
        ) {
          // The block-start edge of a box with another writing mode than the
          // column is not at the break. (Issue #3035)
          return null;
        }
        continue;
      }
      if (parent.floatSide) {
        // inside float, not break (Issue #1282)
        return null;
      }
      const parentViewNode = parent.viewNode as Element;
      if (parentViewNode) {
        // Check the content before the computed style, which forces a style
        // recalculation.
        let node = parentViewNode?.firstChild;
        while (
          node &&
          (Vtree.canIgnore(node, parent.whitespace) ||
            (!nc.floatSide && LayoutHelper.isOutOfFlow(node)))
        ) {
          node = node.nextSibling;
        }
        if (node && node !== nc.viewNode) {
          // parent's viewNode already has other content
          return null;
        }
        const style = this.viewport.window.getComputedStyle(parentViewNode);
        const paddingBlockStart = parseFloat(style.paddingBlockStart);
        const borderBlockStartWidth = parseFloat(style.borderBlockStartWidth);
        if (paddingBlockStart || borderBlockStartWidth) {
          // parent's viewNode has block-start padding or border
          return null;
        }
      }
    }

    if (Break.isForcedBreakValue(startBreakType)) {
      return startBreakType; // forced break
    } else {
      return "auto"; // unforced break
    }
  }

  /**
   * The break before the current column, "auto" for an unforced break, or null
   * at the start of the flow.
   */
  private getStartBreakType(): string | null {
    return (
      (
        this.context as Exprs.Context & {
          currentLayoutPosition: Vtree.LayoutPosition | null;
        }
      )?.currentLayoutPosition?.flowPositions[this.flowName]?.startBreakType ??
      null
    );
  }

  private isInsideTable(nodeContext: Vtree.NodeContext): boolean {
    for (
      let nc: Vtree.NodeContext | null = nodeContext;
      nc && !nc.after;
      nc = nc.parent
    ) {
      if (nc.display && nc.display.startsWith("table")) {
        return true;
      }
    }
    return false;
  }

  private processAfterIfcontinues(
    nodeContext: Vtree.NodeContext,
    element: Element,
    cascStyle: CssCascade.ElementStyle,
    styler: CssStyler.AbstractStyler,
    context: Exprs.Context,
  ) {
    const pseudoMap = this.getPseudoMap(
      cascStyle,
      this.regionIds,
      this.isFootnote,
      nodeContext,
      context,
    );
    if (!pseudoMap) {
      return;
    }
    if (
      pseudoMap["after-if-continues"] &&
      pseudoMap["after-if-continues"]["content"]
    ) {
      const shadowStyler = new PseudoElement.PseudoelementStyler(
        element,
        cascStyle,
        styler,
        context,
        this.exprContentListener,
      );
      nodeContext.afterIfContinues = new Layout.AfterIfContinues(
        element,
        shadowStyler,
      );
    }
  }

  isSVGUrlAttribute(attributeName: string): boolean {
    return ViewFactory.SVG_URL_ATTRIBUTES.includes(attributeName.toLowerCase());
  }

  /**
   * Convert lengths relative to the font of the root element or to the page,
   * which the browser would take from the viewer's document, to px.
   * (Issue #2649)
   */
  private convertLengthsInSVGAttribute(
    value: string,
    vertical: boolean,
  ): string {
    return value.replace(
      // not in an identifier, such as `--width2rem`
      /(?<![-\w\\\u0080-\uffff])([+-]?(?:\d*\.)?\d+(?:e[+-]?\d+)?)([a-z]+)/gi,
      (length, num: string, unit: string) => {
        unit = unit.toLowerCase();
        const unitSize =
          Exprs.isRootFontRelativeLengthUnit(unit) ||
          Exprs.isViewportRelativeLengthUnit(unit)
            ? this.context.queryUnitSize(unit, false, vertical)
            : NaN;
        return isNaN(unitSize) ? length : `${parseFloat(num) * unitSize}px`;
      },
    );
  }

  modifyElemDimensionWithImageResolution(
    images: {
      image: HTMLElement;
      element: HTMLElement;
      fetcher: TaskUtil.Fetcher<string>;
    }[],
    imageResolution: number,
    computedStyle: { [key: string]: Css.Val },
    isVertical: boolean,
  ) {
    images.forEach((param) => {
      if (param.fetcher.get().get() === "load") {
        const img = param.image;
        let scaledWidth = (img as HTMLImageElement).width / imageResolution;
        let scaledHeight = (img as HTMLImageElement).height / imageResolution;
        const elem = param.element;
        if (scaledWidth > 0 && scaledHeight > 0) {
          if (computedStyle["box-sizing"] === Css.ident.border_box) {
            if (computedStyle["border-left-style"] !== Css.ident.none) {
              scaledWidth += Css.toNumber(
                computedStyle["border-left-width"],
                this.context,
              );
            }
            if (computedStyle["border-right-style"] !== Css.ident.none) {
              scaledWidth += Css.toNumber(
                computedStyle["border-right-width"],
                this.context,
              );
            }
            if (computedStyle["border-top-style"] !== Css.ident.none) {
              scaledHeight += Css.toNumber(
                computedStyle["border-top-width"],
                this.context,
              );
            }
            if (computedStyle["border-bottom-style"] !== Css.ident.none) {
              scaledHeight += Css.toNumber(
                computedStyle["border-bottom-width"],
                this.context,
              );
            }
          }
          if (imageResolution > 1) {
            const maxWidth = computedStyle["max-width"] || Css.ident.none;
            const maxHeight = computedStyle["max-height"] || Css.ident.none;
            if (maxWidth === Css.ident.none && maxHeight === Css.ident.none) {
              Base.setCSSProperty(elem, "max-width", `${scaledWidth}px`);
            } else if (
              maxWidth !== Css.ident.none &&
              maxHeight === Css.ident.none
            ) {
              Base.setCSSProperty(elem, "width", `${scaledWidth}px`);
            } else if (
              maxWidth === Css.ident.none &&
              maxHeight !== Css.ident.none
            ) {
              Base.setCSSProperty(elem, "height", `${scaledHeight}px`);
            } else {
              // maxWidth != none && maxHeight != none
              Asserts.assert(maxWidth.isNumeric());
              Asserts.assert(maxHeight.isNumeric());
              const numericMaxWidth = maxWidth as Css.Numeric;
              const numericMaxHeight = maxHeight as Css.Numeric;
              if (numericMaxWidth.unit !== "%") {
                Base.setCSSProperty(
                  elem,
                  "max-width",
                  `${Math.min(
                    scaledWidth,
                    Css.toNumber(numericMaxWidth, this.context),
                  )}px`,
                );
              } else if (numericMaxHeight.unit !== "%") {
                Base.setCSSProperty(
                  elem,
                  "max-height",
                  `${Math.min(
                    scaledHeight,
                    Css.toNumber(numericMaxHeight, this.context),
                  )}px`,
                );
              } else {
                if (isVertical) {
                  Base.setCSSProperty(elem, "height", `${scaledHeight}px`);
                } else {
                  Base.setCSSProperty(elem, "width", `${scaledWidth}px`);
                }
              }
            }
          } else if (imageResolution < 1) {
            const minWidth = computedStyle["min-width"] || Css.numericZero;
            const minHeight = computedStyle["min-height"] || Css.numericZero;
            Asserts.assert(minWidth.isNumeric());
            const numericMinWidth = minWidth as Css.Numeric;
            const numericMinHeight = minHeight as Css.Numeric;
            if (numericMinWidth.num === 0 && numericMinHeight.num === 0) {
              Base.setCSSProperty(elem, "min-width", `${scaledWidth}px`);
            } else if (
              numericMinWidth.num !== 0 &&
              numericMinHeight.num === 0
            ) {
              Base.setCSSProperty(elem, "width", `${scaledWidth}px`);
            } else if (
              numericMinWidth.num === 0 &&
              numericMinHeight.num !== 0
            ) {
              Base.setCSSProperty(elem, "height", `${scaledHeight}px`);
            } else {
              // minWidth != 0 && minHeight != 0
              if (numericMinWidth.unit !== "%") {
                Base.setCSSProperty(
                  elem,
                  "min-width",
                  `${Math.max(
                    scaledWidth,
                    Css.toNumber(numericMinWidth, this.context),
                  )}px`,
                );
              } else if (numericMinHeight.unit !== "%") {
                Base.setCSSProperty(
                  elem,
                  "min-height",
                  `${Math.max(
                    scaledHeight,
                    Css.toNumber(numericMinHeight, this.context),
                  )}px`,
                );
              } else {
                if (isVertical) {
                  Base.setCSSProperty(elem, "height", `${scaledHeight}px`);
                } else {
                  Base.setCSSProperty(elem, "width", `${scaledWidth}px`);
                }
              }
            }
          }
        }
      }
    });
  }

  private preprocessElementStyle(
    nodeContext: Vtree.NodeContext,
    computedStyle: { [key: string]: Css.Val },
  ) {
    const hooks: Plugin.PreProcessElementStyleHook[] = Plugin.getHooksForName(
      Plugin.HOOKS.PREPROCESS_ELEMENT_STYLE,
    );
    hooks.forEach((hook) => {
      hook(nodeContext, computedStyle);
    });
  }

  private findAndProcessRepeatingElements(
    nodeContext: Vtree.NodeContext,
    element: Element,
    styler: CssStyler.AbstractStyler,
  ) {
    for (
      let child: Node | null = element.firstChild;
      child;
      child = child.nextSibling
    ) {
      if (child.nodeType !== 1) {
        continue;
      }
      const computedStyle: { [key: string]: Css.Val } = {};
      const elementStyle = styler.getStyle(child as Element, false);
      this.computeStyle(
        nodeContext.writingMode,
        nodeContext.direction === "rtl",
        elementStyle,
        computedStyle,
      );
      const processRepeatOnBreak = this.processRepeatOnBreak(computedStyle);
      if (!processRepeatOnBreak) {
        continue;
      }
      if (
        nodeContext.formattingContext instanceof
          RepetitiveElement.RepetitiveElementsOwnerFormattingContext &&
        !nodeContext.belongsTo(nodeContext.formattingContext)
      ) {
        return;
      }
      const parent = nodeContext.parent;
      const parentFormattingContext = parent ? parent.formattingContext : null;
      nodeContext.formattingContext =
        new RepetitiveElement.RepetitiveElementsOwnerFormattingContext(
          parentFormattingContext,
          nodeContext.sourceNode as Element,
        );
      (
        nodeContext.formattingContext as RepetitiveElement.RepetitiveElementsOwnerFormattingContext
      ).initializeRepetitiveElements(nodeContext.writingMode);
      return;
    }
  }

  private processRepeatOnBreak(computedStyle: { [key: string]: Css.Val }) {
    let repeatOnBreak = computedStyle["repeat-on-break"];
    if (repeatOnBreak !== Css.ident.none) {
      if (
        repeatOnBreak === Css.ident.auto ||
        Css.isDefaultingValue(repeatOnBreak)
      ) {
        if (computedStyle["display"] === Css.ident.table_header_group) {
          repeatOnBreak = Css.ident.header;
        } else if (computedStyle["display"] === Css.ident.table_footer_group) {
          repeatOnBreak = Css.ident.footer;
        } else {
          repeatOnBreak = Css.ident.none;
        }
      }
      if (repeatOnBreak && repeatOnBreak !== Css.ident.none) {
        return repeatOnBreak.toString();
      }
    }
    return null;
  }

  /**
   * Whether the document declares white-space-trim values that need the
   * per-node trimming work in ViewFactory.
   */
  private get whiteSpaceTrimUsed(): boolean {
    return !!this.styler?.validatorSet?.whiteSpaceTrimUsed;
  }

  private get whiteSpaceTrimRecordsNeeded(): boolean {
    return (
      this.whiteSpaceTrimUsed ||
      !!this.styler?.validatorSet?.whiteSpaceTrimDeferred
    );
  }

  private createTextNodeView(
    nodeContext: Vtree.NodeContext,
  ): Task.Result<boolean> {
    const frame: Task.Frame<boolean> = Task.newFrame("createTextNodeView");
    this.preprocessTextContent(nodeContext).then((preprocessedTextContent) => {
      let offsetInNode = this.offsetInNode || 0;
      const peeled = nodeContext.pluginProps["peeledSourceOffset"];
      if (Array.isArray(peeled)) {
        const [sourceOffset, partial] = peeled as [number, number];
        const mapping = Vtree.caseSources.get(preprocessedTextContent);
        offsetInNode = mapping
          ? Vtree.processedCaseOffset(mapping, sourceOffset, partial)
          : sourceOffset;
        this.offsetInNode = nodeContext.offsetInNode = offsetInNode;
        delete nodeContext.pluginProps["peeledSourceOffset"];
      }
      const fullText = Diff.restoreNewText(preprocessedTextContent);
      const textContent = fullText.slice(offsetInNode);
      const textNode = document.createTextNode(textContent);
      // `text-combine-upright: digits` in vertical HTML text (not SVG)
      const combinedDigits =
        TextCombineUpright.isVerticalTypographicMode(nodeContext.writingMode) &&
        (nodeContext.parent?.viewNode as Element | undefined)?.namespaceURI ===
          Base.NS.XHTML
          ? TextCombineUpright.digitsLimit(
              nodeContext.inheritedProps["text-combine-upright"],
            )
          : 0;
      // The run of digits broken before this text continues in it
      const preceding =
        combinedDigits && /[0-9]+$/.exec(fullText.slice(0, offsetInNode));
      if (preceding) {
        TextCombineUpright.precedingDigits.set(textNode, preceding[0]);
      }
      if (TextTransform.isFullWidth(textTransformForNode(nodeContext))) {
        // Whether a run of digits is combined depends on the whole run, which
        // may start before this text (width conversion preserves the
        // offsets)
        const transformed = TextTransform.toFullWidth(
          preceding ? fullText : textContent,
          nodeContext.whitespace === Vtree.Whitespace.PRESERVE,
          combinedDigits,
        ).slice(preceding ? offsetInNode : 0);
        if (transformed !== textContent) {
          Vtree.untransformedText.set(textNode, textContent);
          textNode.data = transformed;
        }
      }
      const source = Vtree.caseSources.get(preprocessedTextContent);
      if (source) Vtree.caseSources.set(textNode, source.slice(offsetInNode));
      this.viewNode = textNode;
      if (this.whiteSpaceTrimRecordsNeeded) {
        WhiteSpaceTrim.registerViewText(
          this.styler,
          this.viewNode,
          nodeContext.sourceNode,
          preprocessedTextContent,
          nodeContext.whitespace,
          offsetInNode,
        );
      }
      frame.finish(true);
    });
    return frame.result();
  }

  private preprocessTextContent(
    nodeContext: Vtree.NodeContext,
  ): Task.Result<Diff.Change[]> {
    if (nodeContext.preprocessedTextContent != null) {
      return Task.newResult(nodeContext.preprocessedTextContent);
    }
    let originl: string;
    let textContent = (originl = nodeContext.sourceNode.textContent ?? "");
    const frame: Task.Frame<Diff.Change[]> = Task.newFrame(
      "preprocessTextContent",
    );
    const hooks: Plugin.PreProcessTextContentHook[] = Plugin.getHooksForName(
      Plugin.HOOKS.PREPROCESS_TEXT_CONTENT,
    );
    let index = 0;
    frame
      .loop(() => {
        if (index >= hooks.length) {
          return Task.newResult(false);
        }
        return hooks[index++](nodeContext, textContent).thenAsync(
          (processedText) => {
            textContent = processedText;
            return Task.newResult(true);
          },
        );
      })
      .then(() => {
        if (
          this.whiteSpaceTrimUsed &&
          (nodeContext.sourceNode.nodeType === 3 ||
            nodeContext.sourceNode.nodeType === 4)
        ) {
          const parentViewNode = nodeContext.parent?.viewNode;
          const viewParent =
            parentViewNode?.nodeType === 1
              ? (parentViewNode as Element)
              : this.viewRoot;
          textContent = WhiteSpaceTrim.trimProcessedText(
            this.styler,
            nodeContext.sourceNode,
            nodeContext,
            textContent,
            viewParent,
          );
        }
        const mapping: { source?: string[] } = {};
        textContent = TextTransform.prepareCase(
          textContent,
          textTransformForNode(nodeContext),
          nodeContext.parent?.lang,
          () => precedingInlineText(nodeContext),
          mapping,
        );
        const preprocessedTextContent = Diff.diffChars(originl, textContent);
        if (mapping.source)
          Vtree.caseSources.set(preprocessedTextContent, mapping.source);
        nodeContext.preprocessedTextContent = preprocessedTextContent;
        frame.finish(preprocessedTextContent);
      });
    return frame.result();
  }

  /**
   * @return holding true if children should be processed
   */
  createNodeView(
    nodeContext: Vtree.NodeContext,
    firstTime: boolean,
  ): Task.Result<boolean> {
    const frame: Task.Frame<boolean> = Task.newFrame("createNodeView");
    let result: Task.Result<boolean>;
    let needToProcessChildren = true;
    if (nodeContext.sourceNode.nodeType == 1) {
      result = this.createElementView(nodeContext, firstTime);
    } else {
      const parent = nodeContext.sourceNode.parentElement;
      if (
        nodeContext.sourceNode.nodeType == 8 ||
        (parent?.localName === "details" &&
          parent.namespaceURI === Base.NS.XHTML &&
          !parent.hasAttribute("open"))
      ) {
        // Comment node, or text hidden in a closed details element, whose
        // child elements are hidden by the user agent style sheet
        this.viewNode = null;
        result = Task.newResult(true);
      } else {
        result = this.createTextNodeView(nodeContext);
      }
    }
    result.then((processChildren) => {
      needToProcessChildren = processChildren;
      nodeContext.viewNode = this.viewNode;
      if (this.viewNode) {
        const isPseudo = (node: Node | null, name: string): boolean =>
          node?.nodeType === 1 &&
          PseudoElement.getPseudoName(node as Element) === name;
        const p = nodeContext.parent;
        // A first-letter pseudo-element view is only generated below its
        // originating element's context, so a context bearing one has a parent.
        const pFirstLetter =
          p &&
          isPseudo(this.viewNode, "after") &&
          isPseudo(p.viewNode, "first-letter")
            ? (p as Vtree.ChildNodeContext)
            : null;
        let parent = p
          ? pFirstLetter &&
            !canPrecedeFirstLetter(pFirstLetter.viewNode.textContent)
            ? (pFirstLetter.parent.viewNode as Element) // Fix for issue #1175
            : (p.viewNode as Element)
          : this.viewRoot;
        const letter = Vtree.skippedFirstLetter(nodeContext);
        const before = letter?.viewNode;
        if (before?.parentElement) {
          parent = before.parentElement;
        } else if (nodeContext.pluginProps["nestedFootnoteDetached"]) {
          // Nested footnote, attach to the root (Issue #1352)
          parent = this.viewRoot;
        }
        if (parent) {
          if (
            nodeContext.inline &&
            // ignore whitespace text node
            !(this.viewNode.nodeType === 3 && Vtree.canIgnore(this.viewNode)) &&
            !parent.hasChildNodes() &&
            Break.getBoxBreakFlags(parent).includes("block-start")
          ) {
            Break.setBoxBreakFlag(parent, "text-start");
          }
          if (before?.parentElement === parent) {
            const view = this.wrapFirstLetterSibling(
              nodeContext,
              letter,
              this.viewNode as Element,
            );
            parent.insertBefore(view, before);
          } else {
            parent.appendChild(this.viewNode);
          }
          if (
            nodeContext.shadowContext &&
            nodeContext.sourceNode.nodeType === 1 &&
            (this.viewNode as Element).matches(
              LayoutHelper.TABLE_CELL_CONTAINER,
            )
          ) {
            this.applyTableCellTextStyle(
              this.viewNode as HTMLElement,
              nodeContext.vertical,
            );
          }
          if (
            this.viewNode.nodeType === 1 &&
            Base.getCSSProperty(
              this.viewNode as Element,
              "--viv-limit-inline-size",
            )
          ) {
            limitOrthogonalSize(
              this.viewNode as Element,
              nodeContext.vertical,
              this.context,
            );
          }
          if (
            parent.namespaceURI === Base.NS.SVG &&
            this.viewNode.nodeType === 3 &&
            ["text", "tspan", "textPath"].includes(parent.localName) &&
            !TextTransform.nativeFullWidth &&
            nodeContext.whitespace !== Vtree.Whitespace.PRESERVE &&
            TextTransform.isFullWidth(textTransformForNode(nodeContext)) &&
            /[ \t\n]/.test(this.viewNode.textContent)
          ) {
            TextPolyfill.widenSvgSpaces(this.viewNode as Text);
          }
          if (this.viewNode.nodeType === 1) {
            const viewElement = this.viewNode as Element;
            if (this.whiteSpaceTrimUsed) {
              WhiteSpaceTrim.setViewElementFragmentIndex(
                viewElement,
                nodeContext.fragmentIndex,
              );
              WhiteSpaceTrim.trimBeforeElement(viewElement);
            }
          }
          if (isPseudo(this.viewNode, "first-line")) {
            this.applyFirstLineMetricsToBlock(
              this.viewNode as HTMLElement,
              parent as HTMLElement,
            );
            if (LayoutHelper.isInUndividedBox(nodeContext)) {
              LayoutHelper.useNativeFirstLine(this.viewNode as HTMLElement);
            }
          }

          // Fix overflow caused by forced column breaks
          LayoutHelper.fixOverflowAtForcedColumnBreak(this.viewNode);
        }
      }
      frame.finish(needToProcessChildren);
    });
    return frame.result();
  }

  /** @override */
  setCurrent(
    nodeContext: Vtree.NodeContext,
    firstTime: boolean,
    atUnforcedBreak?: boolean,
  ): Task.Result<boolean> {
    this.nodeContext = nodeContext;
    this.sourceNode = nodeContext.sourceNode;
    this.offsetInNode = nodeContext.offsetInNode;
    this.viewNode = null;
    return this.createNodeView(nodeContext, firstTime);
  }

  /**
   * The first child of the source node to process, or null for an img element,
   * because the fallback content of an object element rendered as an img element
   * is not used.
   * @param nodeContext the context of the source node, or a descendant of it in
   *     its shadow tree, e.g., for ::first-line
   */
  private firstSourceChild(
    nodeContext: Vtree.NodeContext | null,
    sourceNode: Node,
  ): Node | null {
    while (nodeContext && nodeContext.sourceNode !== sourceNode) {
      nodeContext = nodeContext.parent;
    }
    return (nodeContext?.viewNode as Element | null)?.localName === "img"
      ? null
      : sourceNode.firstChild;
  }

  /**
   * Create the SVG elements with ids in an element with `display: none`. Other
   * elements can refer to them, e.g., to a symbol by a `use` element. They are
   * hidden at the end of the page and unknown to the layout. (Issue #2640)
   */
  private createHiddenSVG(nodeContext: Vtree.NodeContext): Task.Result<void> {
    const source = nodeContext.sourceNode as Element;
    const { page } = this;
    const elements = (
      source.namespaceURI === Base.NS.SVG
        ? [source]
        : Array.from(source.getElementsByTagNameNS(Base.NS.SVG, "svg")).filter(
            // not in another one of these elements
            (svg) => !source.contains(svg.parentElement.closest("svg")),
          )
    ).filter(
      (element) =>
        (element.hasAttribute("id") || element.querySelector("[id]")) &&
        !page.hiddenSVGs.has(element),
    );
    if (!elements.length || !nodeContext.parent) {
      return Task.newResult(undefined);
    }
    const frame: Task.Frame<void> = Task.newFrame("createHiddenSVG");
    const container = this.createElement(Base.NS.SVG, "svg") as SVGElement;
    container.style.display = "none";
    const parent = nodeContext.parent.clone();
    parent.viewNode = container;
    // It must not change the current page name.
    parent.pageType = undefined;
    const isHTML =
      source.ownerDocument.documentElement.namespaceURI === Base.NS.XHTML;
    const nodes: [Node, Vtree.NodeContext][] = elements.map((element) => [
      element,
      parent,
    ]);
    this.creatingHiddenSVG = true;
    frame
      .loop(() => {
        const next = nodes.shift();
        if (!next) {
          return Task.newResult(false);
        }
        if (isHTML && (next[0] as Element).localName === "style") {
          // The cascade has the rules (see OPSDocStore.loadStyleForDoc()). As
          // a style element, they would also apply to the viewer and other
          // documents.
          return Task.newResult(true);
        }
        const context = Vtree.NodeContext.childOf(
          next[0],
          next[1],
          nodeContext.boxOffset,
        );
        context.shadowContext = nodeContext.shadowContext;
        return this.setCurrent(context, true).thenAsync((processChildren) => {
          if (context.viewNode && processChildren) {
            nodes.push(
              ...Array.from(
                next[0].childNodes,
                (child): [Node, Vtree.NodeContext] => [child, context],
              ),
            );
          }
          return Task.newResult(true);
        });
      })
      .then(() => {
        this.creatingHiddenSVG = false;
        this.nodeContext = nodeContext;
        this.sourceNode = source;
        this.offsetInNode = nodeContext.offsetInNode;
        this.viewNode = null;
        for (const element of container.querySelectorAll(
          `[${Base.ELEMENT_OFFSET_ATTR}]`,
        )) {
          // It does not tell which part of the document is on the page.
          element.removeAttribute(Base.ELEMENT_OFFSET_ATTR);
        }
        for (const element of elements) {
          page.hiddenSVGs.add(element);
        }
        page.container.appendChild(container);
        frame.finish();
      });
    return frame.result();
  }

  processShadowContent(pos: Vtree.ChildNodeContext): Vtree.NodeContext {
    if (
      pos.shadowContext == null ||
      (pos.sourceNode as Element).localName != "content" ||
      (pos.sourceNode as Element).namespaceURI != Base.NS.SHADOW
    ) {
      return pos;
    }
    const boxOffset = pos.boxOffset;
    const shadow = pos.shadowContext;

    // content that will be inserted
    let contentNode: Node | null;
    let contentShadowType: Vtree.ShadowType;
    const forCaption = (pos.sourceNode as Element).className === "caption";
    const contentShadow =
      (!forCaption && shadow.subShadow) || shadow.parentShadow;
    if (shadow.subShadow && !forCaption) {
      // If there is a nested shadow, insert that nested shadow's content
      // at this <shadow:content> slot.
      contentNode = shadow.subShadow.root;
      contentShadowType = shadow.subShadow.type;
      if (contentShadowType == Vtree.ShadowType.ROOTLESS) {
        contentNode = contentNode.firstChild;
      }
    } else {
      contentNode = this.skipToSlot(
        this.firstSourceChild(pos.parent, shadow.owner),
        pos.parent,
      );
      contentShadowType = Vtree.ShadowType.ROOTLESS;
    }
    const nextSibling = pos.sourceNode.nextSibling;
    let nextPos: Vtree.NodeContext | null;
    if (nextSibling) {
      pos.sourceNode = nextSibling;
      pos.resetView();
      nextPos = pos;
    } else if (pos.shadowSibling) {
      nextPos = pos.shadowSibling;
    } else {
      nextPos = null;
    }
    if (contentNode) {
      const r = Vtree.NodeContext.childOf(contentNode, pos.parent, boxOffset);
      r.shadowContext = contentShadow;
      r.shadowType = contentShadowType;
      r.shadowSibling = nextPos;
      return this.processShadowContent(r);
    }
    if (nextPos === null) {
      nextPos = pos.parent.modify();
      nextPos.after = true;
    }
    nextPos.boxOffset = boxOffset;
    return nextPos;
  }

  /**
   * In the anonymous boxes of a table with captions or columns, these are in the
   * table and the other children in the row. Skip those of the other kind.
   */
  private skipToSlot(
    child: Node | null,
    parent: Vtree.NodeContext,
  ): Node | null {
    const table = child?.parentNode;
    const inTable = !!table && parent.sourceNode === table;
    let shadow = inTable ? parent.nodeShadow : parent.shadowContext;
    while (shadow && shadow.owner !== table) {
      shadow = shadow.parentShadow; // the shadow tree of the anonymous cell
    }
    if (shadow?.root.id.startsWith("table-caption-")) {
      const styler = shadow.parentShadow?.styler ?? this.styler;
      const isBeforeRow = (node: Node) =>
        node instanceof Element &&
        isCaptionOrColumn(getTableChildDisplay(styler.getStyle(node, false)));
      while (child && isBeforeRow(child) !== inTable) {
        child = child.nextSibling;
      }
    }
    return child;
  }

  private nextPositionInTree(
    pos: Vtree.NodeContext,
    preprocessedTextContent: Diff.Change[] | null,
  ): Vtree.NodeContext | null {
    let boxOffset = pos.boxOffset + 1; // offset for the next position
    if (pos.after) {
      // root, that was the last possible position
      let cur = Vtree.asChildNodeContext(pos);
      if (!cur) {
        return null;
      }

      // we are done with this sourceNode, see if there is a next sibling,
      // unless this is the root of the shadow tree
      if (cur.shadowType != Vtree.ShadowType.ROOTED) {
        const next = this.skipToSlot(cur.sourceNode.nextSibling, cur.parent);
        if (next) {
          cur = cur.modify();

          // keep shadowType
          cur.boxOffset = boxOffset;
          cur.sourceNode = next;
          cur.resetView();
          return this.processShadowContent(cur);
        }
      }

      // if no viable siblings, check if there are shadow siblings
      if (cur.shadowSibling) {
        // our next position is the element after shadow:content in the parent
        // shadow tree
        const sibling = cur.shadowSibling.modify();
        sibling.boxOffset = boxOffset;
        return sibling;
      }

      // if not rootless shadow, move to the "after" position for the parent
      const afterParent = cur.parent.modify();
      afterParent.boxOffset = boxOffset;
      afterParent.after = true;
      return afterParent;
    } else {
      const replaced =
        pos.viewNode?.nodeType === 1 &&
        (pos.viewNode as Element).hasAttribute("data-viv-content-image");

      // any shadow trees?
      if (pos.nodeShadow && !replaced) {
        let shadowNode: Node | null = pos.nodeShadow.root;
        if (pos.nodeShadow.type == Vtree.ShadowType.ROOTLESS) {
          shadowNode = shadowNode.firstChild;
        }
        if (shadowNode) {
          const sr = Vtree.NodeContext.childOf(shadowNode, pos, boxOffset);
          sr.shadowContext = pos.nodeShadow;
          sr.shadowType = pos.nodeShadow.type;
          return this.processShadowContent(sr);
        }
      }

      // any children?
      const child = !replaced && this.firstSourceChild(pos, pos.sourceNode);
      if (child) {
        return this.processShadowContent(
          Vtree.NodeContext.childOf(child, pos, boxOffset),
        );
      }

      // no children - was there text content?
      if (preprocessedTextContent) {
        const content = Diff.restoreNewText(preprocessedTextContent);
        boxOffset += content.length - 1 - pos.offsetInNode;
      }
      pos = pos.modify();
      pos.boxOffset = boxOffset;
      pos.after = true;
      return pos;
    }
  }

  /**
   * The value of FOOTNOTE_CALL_OWNER_ATTR of the call of the footnote
   */
  private getFootnoteCallOwner({
    sourceNode,
    shadowContext,
  }: Vtree.NodeContext): string {
    const pseudoName = PseudoElement.getPseudoName(sourceNode as Element);
    const element = pseudoName ? shadowContext.owner : (sourceNode as Element);
    return `${this.xmldoc.getElementOffset(element)}${pseudoName}`;
  }

  /**
   * Find a footnote-call element immediately before the given view node.
   */
  private findImmediateFootnoteCallSibling(
    footnoteNodeContext: Vtree.NodeContext,
  ): Element | null {
    const owner = this.getFootnoteCallOwner(footnoteNodeContext);
    const viewNode = footnoteNodeContext.viewNode;
    if (!viewNode) {
      return null;
    }
    let prev: Node | null = viewNode.previousSibling;
    while (prev) {
      if (prev.nodeType === Node.TEXT_NODE) {
        if ((prev.textContent ?? "").trim().length === 0) {
          prev = prev.previousSibling;
          continue;
        }
        return null;
      }
      if (prev.nodeType === Node.ELEMENT_NODE) {
        const prevElem = prev as Element;
        return PseudoElement.getPseudoName(prevElem) === "footnote-call" &&
          prevElem.getAttribute(ViewFactory.FOOTNOTE_CALL_OWNER_ATTR) === owner
          ? prevElem
          : null;
      }
      return null;
    }
    return null;
  }

  /**
   * True for semantic footnotes that already provide a noteref call in source
   * (EPUB or DPUB-ARIA pattern), so an extra ::footnote-call must not be inserted.
   */
  private isSemanticFootnoteElement(footnoteNodeContext: Vtree.NodeContext) {
    const sourceNode = footnoteNodeContext.sourceNode;
    return (
      sourceNode instanceof Element &&
      SemanticFootnote.isSemanticFootnoteElement(sourceNode)
    );
  }

  private getFootnoteStyle({
    sourceNode,
    shadowContext,
  }: Vtree.NodeContext): CssCascade.ElementStyle {
    return (shadowContext?.styler ?? this.styler).getStyle(
      sourceNode as Element,
      false,
    );
  }

  /**
   * Whether ::before or ::after that is a footnote has a specified
   * ::footnote-call (Issue #1367)
   */
  private hasNestedFootnoteCall(footnoteNodeContext: Vtree.NodeContext) {
    return (
      !!PseudoElement.getPseudoName(
        footnoteNodeContext.sourceNode as Element,
      ) &&
      !!CssCascade.getStyleMap(
        this.getFootnoteStyle(footnoteNodeContext),
        "_pseudos",
      )?.["footnote-call"]
    );
  }

  /**
   * Insert a footnote-call NodeContext before the footnote element.
   * The footnote-call will be processed as a normal inline element,
   * then shadowSibling will lead to the footnote element.
   * (Issue #868)
   */
  private insertFootnoteCall(
    footnoteNodeContext: Vtree.NodeContext,
  ): Task.Result<Vtree.NodeContext> {
    const frame: Task.Frame<Vtree.NodeContext> =
      Task.newFrame("insertFootnoteCall");

    // Create a pseudo source node for footnote-call
    const footnoteCallSourceNode = PseudoElement.document.createElementNS(
      Base.NS.XHTML,
      "span",
    );
    PseudoElement.setPseudoName(footnoteCallSourceNode, "footnote-call");
    footnoteCallSourceNode.setAttribute(
      ViewFactory.FOOTNOTE_CALL_OWNER_ATTR,
      this.getFootnoteCallOwner(footnoteNodeContext),
    );

    // Create NodeContext for footnote-call with the same parent as footnote
    const footnoteCallContext = Vtree.NodeContext.siblingOf(
      footnoteCallSourceNode,
      footnoteNodeContext,
      footnoteNodeContext.boxOffset,
    );

    // Set up properties for inline element
    footnoteCallContext.inline = true;

    // Create shadow context for footnote-call styling
    // Use the footnote element's styler to get ::footnote-call styles
    const shadowStyler = new PseudoElement.PseudoelementStyler(
      footnoteNodeContext.sourceNode as Element,
      this.getFootnoteStyle(footnoteNodeContext),
      this.styler,
      this.context,
      this.exprContentListener,
    );
    footnoteCallContext.shadowContext = new Vtree.ShadowContext(
      footnoteNodeContext.sourceNode as Element,
      footnoteCallSourceNode, // Use the span directly as root, not a shadow:root
      null,
      footnoteNodeContext.parent?.shadowContext || null,
      null,
      Vtree.ShadowType.ROOTLESS,
      shadowStyler,
    );

    // Set up shadow sibling to return to footnote after footnote-call is done
    footnoteCallContext.shadowSibling =
      footnoteNodeContext as Vtree.NodeContext;

    // Increment footnote's boxOffset since footnote-call takes one position
    (footnoteNodeContext as Vtree.NodeContext).boxOffset++;

    // Remove the footnote element's viewNode from DOM if it was already created
    // (setCurrent was called before we detected this is a footnote)
    if (footnoteNodeContext.viewNode?.parentNode) {
      footnoteNodeContext.viewNode.parentNode.removeChild(
        footnoteNodeContext.viewNode,
      );
    }

    // Now create the view for footnote-call
    this.setCurrent(footnoteCallContext, true, false).then(
      (processChildren) => {
        // If processChildren is true and the source node has children (generated content),
        // let the normal layout flow process them by NOT setting after=true.
        // This ensures text-spacing polyfill is applied via postLayoutBlock.
        if (processChildren && footnoteCallSourceNode.hasChildNodes()) {
          // Return the footnote-call context as-is to process children
          frame.finish(footnoteCallContext);
        } else {
          // No children to process, mark as done
          const modified = footnoteCallContext.modify();
          modified.after = true;
          if (!footnoteCallContext.viewNode) {
            modified.inline = true;
          }
          frame.finish(modified);
        }
      },
    );

    return frame.result();
  }

  /** @override */
  nextInTree(
    position: Vtree.NodeContext,
    atUnforcedBreak?: boolean,
  ): Task.Result<Vtree.NodeContext | null> {
    const preprocessResult: Task.Result<Diff.Change[] | null> =
      !position.after && position.sourceNode.nodeType != 1
        ? this.preprocessTextContent(position)
        : Task.newResult<Diff.Change[] | null>(null);
    return preprocessResult.thenAsync((preprocessedTextContent) =>
      this.nextInTreeWithPreprocessedText(
        position,
        preprocessedTextContent,
        atUnforcedBreak,
      ),
    );
  }

  private nextInTreeWithPreprocessedText(
    position: Vtree.NodeContext,
    preprocessedTextContent: Diff.Change[] | null,
    atUnforcedBreak?: boolean,
  ): Task.Result<Vtree.NodeContext | null> {
    const nextPosition = this.nextPositionInTree(
      position,
      preprocessedTextContent,
    );
    if (!nextPosition || nextPosition.after) {
      if (
        nextPosition?.after &&
        nextPosition.sourceNode.nodeType === 1 &&
        nextPosition.viewNode?.nodeType === 1 &&
        this.whiteSpaceTrimUsed
      ) {
        WhiteSpaceTrim.trimAfterElement(nextPosition.viewNode as Element);
      }
      if (nextPosition?.after) {
        this.fitFloatToLines(nextPosition);
      }
      return Task.newResult<Vtree.NodeContext | null>(nextPosition);
    }
    this.syncTextNodePageTypeBoundary(nextPosition);
    let nodeContext = nextPosition;
    const frame: Task.Frame<Vtree.NodeContext | null> =
      Task.newFrame("nextInTree");
    this.setCurrent(nodeContext, true, atUnforcedBreak).then(
      (processChildren) => {
        if (!nodeContext.viewNode || !processChildren) {
          nodeContext = nodeContext.modify();
          nodeContext.after = true; // skip
          if (!nodeContext.viewNode) {
            nodeContext.inline = true;
          }
          this.fitFloatToLines(nodeContext);
        }

        // Issue #868: Insert footnote-call before footnote element
        // Only insert if footnote-call hasn't been processed yet for this footnote.
        // Skip semantic EPUB/DPUB footnotes because the call already exists in
        // source HTML as a noteref link (no extra ::footnote-call is needed).
        // Also skip pseudo-elements (shadowContext exists) because they are not in the
        // source document tree (PR #1607 follow-up fix), unless their ::footnote-call
        // is specified (Issue #1367).
        if (
          nodeContext.floatSide === "footnote" &&
          !(this.isFootnote && !nodeContext.parent) &&
          !nodeContext.after &&
          !nodeContext.pluginProps["footnoteCallProcessed"] &&
          (!nodeContext.shadowContext ||
            this.hasNestedFootnoteCall(nodeContext)) &&
          !this.isSemanticFootnoteElement(nodeContext)
        ) {
          const existingFootnoteCall =
            this.findImmediateFootnoteCallSibling(nodeContext);
          if (existingFootnoteCall?.parentNode) {
            existingFootnoteCall.parentNode.removeChild(existingFootnoteCall);
          }
          if (this.isFootnote && nodeContext.parent) {
            // Detach nested footnote content into footnote area while keeping
            // the call marker in the parent footnote text. (Issue #1352)
            nodeContext.pluginProps["nestedFootnoteDetached"] = 1;
          }
          // Mark as processed to avoid infinite loop when returning via shadowSibling
          nodeContext.pluginProps["footnoteCallProcessed"] = 1;
          // Return footnote-call first, footnote will be processed via shadowSibling
          this.insertFootnoteCall(nodeContext).then((footnoteCallContext) => {
            this.dispatchEvent({
              type: "nextInTree",
              nodeContext: footnoteCallContext,
            } as any);
            frame.finish(footnoteCallContext);
          });
          return;
        }

        this.dispatchEvent({ type: "nextInTree", nodeContext } as any);
        frame.finish(nodeContext);
      },
    );
    return frame.result();
  }

  /**
   * Lines are slightly shorter than specified (--viv-layoutUnitAdj, and the
   * rounding to the layout unit). If a float placed by the browser is as tall
   * as a whole number of lines, change its block-end margin by the difference.
   * Otherwise it narrows the line after the lines beside it, or a shape with
   * percentages narrows a line too many. For other floats, see
   * Column.fitHeightToLines() in layout.ts. (Issue #2723, Issue #2844)
   */
  private fitFloatToLines(nodeContext: Vtree.NodeContext): void {
    const { floatSide, parent, viewNode } = nodeContext;
    const { window, layoutUnitAdj, layoutUnitPerPixel } = this.viewport;
    if (
      !layoutUnitAdj ||
      floatSide ||
      !LayoutHelper.isCssFloat(viewNode) ||
      LayoutHelper.isDividedFloat(viewNode) ||
      isFlexOrGridItem(nodeContext)
    ) {
      return;
    }
    const float = viewNode as HTMLElement;
    const { width, height } = float.getBoundingClientRect();
    const [size, startMargin, endMargin] = !parent?.vertical
      ? [height, "margin-top", "margin-bottom"]
      : /-lr$/.test(parent.writingMode)
        ? [width, "margin-left", "margin-right"]
        : [width, "margin-right", "margin-left"];
    const style = window.getComputedStyle(float);
    const margin = parseFloat(style.getPropertyValue(endMargin));
    const outerSize =
      size + parseFloat(style.getPropertyValue(startMargin)) + margin;
    const lineHeight = parseFloat(
      window.getComputedStyle(float.parentElement).lineHeight,
    );
    const lineCount = Math.round(outerSize / lineHeight);
    // Each line is shorter by one to three layout units. A float beside
    // many lines that is half a pixel taller is not as tall as the lines.
    const maxExcess =
      lineCount / layoutUnitPerPixel +
      Math.min((lineCount * 2 + 1) / layoutUnitPerPixel, 0.5);
    if (!(Math.abs(outerSize - lineCount * lineHeight) <= maxExcess)) {
      return;
    }
    // Measure a line, because its height depends on the device pixel ratio
    const probe = float.ownerDocument.createElement("div");
    probe.style.cssText = "position: absolute; visibility: hidden";
    probe.appendChild(float.ownerDocument.createElement("br"));
    float.parentElement.appendChild(probe);
    const line = probe.getBoundingClientRect();
    probe.remove();
    const excess =
      outerSize - lineCount * (parent?.vertical ? line.width : line.height);
    if (excess) {
      const newMargin = margin - excess;
      // Margins are rounded towards zero
      const correction = (Math.sign(newMargin) * 0.5) / layoutUnitPerPixel;
      Base.setCSSProperty(float, endMargin, `${newMargin + correction}px`);
    }
  }

  addImageFetchers(bg: Css.Val) {
    addImageFetchersToPage(bg, this.page);
  }

  /**
   * The ::first-line span only affects its own inline box, while the strut of
   * the first line box (and a forced break ending the line) still uses the
   * block's font. Copy the span's metrics to the block so that the UA
   * stylesheet applies them to the block's real ::first-line, and the browser
   * lays out the first line box as for native ::first-line.
   */
  private applyFirstLineMetricsToBlock(
    span: HTMLElement,
    block: HTMLElement,
  ): void {
    if (!span.style || !block.style) {
      return;
    }
    const window = span.ownerDocument.defaultView;
    if (!window) {
      return;
    }
    const spanStyle = window.getComputedStyle(span);
    const blockStyle = window.getComputedStyle(block);
    // font-family and font-size inherit as computed values, so the resolved
    // values can be forwarded.
    for (const [propName, customPropName] of [
      ["font-family", "--viv-firstLineFontFamily"],
      ["font-size", "--viv-firstLineFontSize"],
    ]) {
      const value = spanStyle.getPropertyValue(propName);
      if (value && value !== blockStyle.getPropertyValue(propName)) {
        Base.setCSSProperty(block, customPropName, value);
        if (propName === "font-size") {
          // The span inherits from the real ::first-line, so a relative
          // font-size (e.g. `200%`) on the span must be resolved now, or it
          // would be applied twice.
          span.style.fontSize = value;
        }
      }
    }
    // A unitless line-height inherits as a number, so forward the span's
    // specified value only. A resolved length would be inherited by inline
    // children with other font sizes instead of the number.
    const lineHeight = span.style.getPropertyValue("line-height");
    if (lineHeight) {
      Base.setCSSProperty(block, "--viv-firstLineLineHeight", lineHeight);
    }
  }

  /**
   * Polyfill `wrap-before` and `wrap-after` on a non-atomic inline box if the
   * browser does not support them: `avoid` and `avoid-line` put U+2060 WORD
   * JOINER at the start or end of the box, and `line` an empty block, which
   * forces a line break (see VivliostylePolyfillCss). They are generated by
   * the browser's `::before` and `::after` pseudo-elements of the view
   * element (Vivliostyle generates its own pseudo-elements as elements), set
   * by the `data-viv-wrap-before` and `data-viv-wrap-after` attributes.
   * `wrap-before` is not set on the fragments after the first, and the CSS
   * excludes `wrap-after` from the fragments before the last (with
   * `data-viv-box-break~="inline-end"`). On a ruby, only the word joiner
   * is used, since a block in it does not break the line. `avoid-flex` and
   * `flex` are left to the browser.
   */
  private applyWrapBeforeAfter(
    element: Element,
    computedStyle: { [key: string]: Css.Val },
    nodeContext: Vtree.NodeContext,
    firstTime: boolean,
  ): void {
    // Two or more keywords, e.g., "inline flow", are kept as specified if the
    // browser supports them
    const display = String(nodeContext.display);
    const isRuby = /^(ruby|inline ruby|ruby inline)$/i.test(display);
    const getValue = (name: string): string | null => {
      const value = getPolyfilledWrapValue(computedStyle[name]);
      return isRuby && value === "line" ? null : value;
    };
    let wrapBefore = firstTime ? getValue("wrap-before") : null;
    if (wrapBefore === "line" && this.isAtBlockStart(nodeContext)) {
      // A forced line break at the start of the block makes no line, and the
      // empty block before the text would take the first line, losing its
      // text-indent and ::first-line in Firefox and WebKit
      wrapBefore = null;
    }
    const wrapAfter = getValue("wrap-after");
    if (
      (!wrapBefore && !wrapAfter) ||
      supportsWrapBeforeAfter() ||
      !nodeContext.inline ||
      (!/^(inline|inline flow|flow inline)$/i.test(display) && !isRuby) ||
      Display.isAbsolutelyPositioned(computedStyle["position"]) ||
      element.namespaceURI !== Base.NS.XHTML ||
      atomicInlineTags.has(element.localName) ||
      // A flex or grid item is blockified
      isFlexOrGridItem(nodeContext)
    ) {
      return;
    }
    if (wrapBefore) {
      element.setAttribute("data-viv-wrap-before", wrapBefore);
    }
    if (wrapAfter) {
      element.setAttribute("data-viv-wrap-after", wrapAfter);
    }
  }

  /**
   * Check if nothing that makes a line is before the view of the node context
   * in its block container, among the views generated so far (the view of the
   * node context is not appended to its parent yet).
   */
  private isAtBlockStart(nodeContext: Vtree.NodeContext): boolean {
    let nc = nodeContext.parent;
    let node = nc?.viewNode?.lastChild ?? null;
    while (nc) {
      for (; node; node = node.previousSibling) {
        if (this.makesLineContent(node, nc.whitespace)) {
          return false;
        }
      }
      if (
        !/^(inline|inline flow|flow inline|contents)$/i.test(String(nc.display))
      ) {
        return true;
      }
      node = nc.viewNode?.previousSibling ?? null;
      nc = nc.parent;
    }
    return true;
  }

  /**
   * Check if the view node is in-flow content that makes a line (a line box
   * with nothing of it is treated as zero-height): text that is not
   * collapsible white space, an atomic inline, such as an image or an
   * inline-block, even if empty, or an inline box with such content or with
   * non-zero inline-start or inline-end margin, border or padding. The
   * anchor element inserted for an element with an ID is absolutely
   * positioned, so it makes no line.
   */
  private makesLineContent(node: Node, whitespace: Vtree.Whitespace): boolean {
    if (node.nodeType !== 1) {
      return !Vtree.canIgnore(node, whitespace);
    }
    const style = this.viewport.window.getComputedStyle(node as Element);
    if (style.display === "none") {
      return false;
    }
    if (style.display !== "contents") {
      // `display: contents` generates no box, so float and position do not
      // apply to it
      if (
        style.float !== "none" ||
        style.position === "absolute" ||
        style.position === "fixed"
      ) {
        return false;
      }
      if (
        style.display !== "inline" ||
        atomicInlineTags.has((node as Element).localName)
      ) {
        return true;
      }
    }
    if (
      style.display === "inline" &&
      [
        style.marginInlineStart,
        style.marginInlineEnd,
        style.borderInlineStartWidth,
        style.borderInlineEndWidth,
        style.paddingInlineStart,
        style.paddingInlineEnd,
      ].some((value) => parseFloat(value) !== 0)
    ) {
      return true;
    }
    const childWhitespace =
      Vtree.whitespaceFromCollapseValue(style.whiteSpaceCollapse || "") ??
      Vtree.whitespaceFromPropertyValue(style.whiteSpace) ??
      whitespace;
    return Array.from(node.childNodes).some((child) =>
      this.makesLineContent(child, childWhitespace),
    );
  }

  applyComputedStyles(
    target: Element,
    computedStyle: { [key: string]: Css.Val },
    resolvedWhiteSpaceTrim?: string | null,
  ) {
    if (this.whiteSpaceTrimUsed) {
      WhiteSpaceTrim.registerViewElement(
        target,
        computedStyle,
        this.nodeContext?.fragmentIndex ?? 1,
        resolvedWhiteSpaceTrim,
      );
    }
    const bg = computedStyle["background-image"];
    if (bg) {
      this.addImageFetchers(bg);
      markFixedBackground(target, computedStyle["background-attachment"]);
    }
    const borderImageSource = computedStyle["border-image-source"];
    if (borderImageSource) {
      this.addImageFetchers(borderImageSource);
    }
    const listStyleImage = computedStyle["list-style-image"];
    if (listStyleImage) {
      this.addImageFetchers(listStyleImage);
    }
    const maskImage = computedStyle["mask-image"];
    if (maskImage) {
      this.addImageFetchers(maskImage);
    }
    const clipPath = computedStyle["clip-path"];
    if (clipPath) {
      this.addImageFetchers(clipPath);
    }
    const filter = computedStyle["filter"];
    if (filter) {
      this.addImageFetchers(filter);
    }
    const markerContent = computedStyle["--viv-marker-content"];
    if (markerContent) {
      this.addImageFetchers(markerContent);
    }
    const isRelativePositioned =
      computedStyle["position"] === Css.ident.relative;
    const isRoot =
      this.nodeContext?.parent === null &&
      this.sourceNode?.parentElement === null &&
      !!this.viewRoot?.parentElement;
    if (isRoot) {
      // The canvas background is positioned and sized relative to the root
      // element's box. (Issue #2615)
      target.setAttribute(ROOT_ELEMENT_ATTR, "");
    }

    // If the resolved longhands have a legacy white-space keyword, pass that
    // shorthand to the browser instead of the longhands. Older browsers that
    // do not support the CSS Text 4 longhands understand the shorthand, and
    // the final computed style is the same where the longhands are supported.
    // The longhands are skipped below when the shorthand is set. Combinations
    // without a legacy keyword are passed as longhands.
    const whiteSpaceCollapse = computedStyle["white-space-collapse"];
    const textWrapMode = computedStyle["text-wrap-mode"];
    const whiteSpaceShorthand =
      whiteSpaceCollapse && textWrapMode
        ? Vtree.legacyWhiteSpaceValue(
            whiteSpaceCollapse.toString(),
            textWrapMode.toString(),
          )
        : null;
    if (whiteSpaceShorthand) {
      if (isRoot && this.page.pageAreaElement) {
        Base.setCSSProperty(
          // the page area element is always nested in bleed box and container
          this.page.pageAreaElement.parentElement!.parentElement!,
          "white-space",
          whiteSpaceShorthand,
        );
        Base.setCSSProperty(
          this.viewport.layoutBox,
          "white-space",
          whiteSpaceShorthand,
        );
      } else {
        Base.setCSSProperty(target, "white-space", whiteSpaceShorthand);
      }
    }

    const propList = Object.keys(computedStyle);
    propList.sort(Css.processingOrderFn);
    let fontSize: Css.Val | undefined;
    let lineHeight: Css.Val | undefined;
    // Whether this element's own font size carries the adjustment by
    // layoutUnitAdj, or null when it takes that of the parent along.
    let ownFontSizeAdjusted: boolean | null = null;

    for (const propName of propList) {
      if (
        whiteSpaceShorthand &&
        (propName === "white-space-collapse" || propName === "text-wrap-mode")
      ) {
        continue;
      }
      if (propertiesNotPassedToDOM[propName]) {
        continue;
      }
      if (
        (propName === "wrap-before" || propName === "wrap-after") &&
        !supportsWrapBeforeAfter()
      ) {
        // Polyfilled by applyWrapBeforeAfter()
        continue;
      }
      let value = computedStyle[propName];
      if (propName === "display") {
        // The browser needs the display value before the blockification to
        // determine the static position of an absolutely positioned box: an
        // inline-level box stays in the line. (Issue #2534)
        const unblockified = computedStyle["--viv-unblockified-display"];
        if (
          unblockified &&
          value === Display.blockify(unblockified as Css.Ident)
        ) {
          value = unblockified;
        }
      }
      if (!value || (value === Css.empty && !Css.isCustomPropName(propName))) {
        continue;
      }
      if (propName === "text-transform") {
        value = TextTransform.browserValue(value);
      } else if (propName === "text-combine-upright") {
        value = TextCombineUpright.browserValue(value);
      }
      value = value.visit(
        new CssProp.UrlTransformVisitor(
          this.xmldoc.url,
          this.documentURLTransformer,
        ),
      );
      if (value instanceof Css.Numeric) {
        if (value.unit === "em") {
          // In the properties of ::marker, `em` is relative to the font size
          // of the marker, which the browser resolves.
          const emUnitSize =
            propName.startsWith("--viv-marker-") &&
            propName !== "--viv-marker-font-size"
              ? null
              : this.getEmUnitSize(propName, fontSize);
          if (emUnitSize != null) {
            value = new Css.Numeric(value.num * emUnitSize, "px");
          }
        } else if (value.unit === "lh") {
          const lhUnitSize = this.getLineHeightUnitSize(
            propName,
            fontSize,
            lineHeight,
          );
          if (lhUnitSize != null) {
            value = new Css.Numeric(value.num * lhUnitSize, "px");
          }
        } else if (Exprs.needUnitConversion(value.unit)) {
          // font-size for the root element is already converted to px
          value = Css.convertNumericToPx(value, this.context);
        }
      }

      const isFontSizeOrLineHeight =
        propName === "font-size" || propName === "line-height";
      if (isFontSizeOrLineHeight) {
        if (propName === "font-size") {
          fontSize = value;
        } else {
          lineHeight = value;
        }
      }

      // Adjust font-size and line-height to prevent rounding issues
      // when calculating the size of text and line boxes. (Issue #1590)
      //
      // Chromium and Firefox round to the nearest multiple of LayoutUnit
      // (the smallest unit of length in the browser) when positioning boxes,
      // which may cause the box size to be slightly larger than specified,
      // resulting in text not fitting in the specified number of characters/lines.
      // To prevent this, we adjust the font size and line height to be
      // 1 LayoutUnit less.
      const adjustsValue =
        isFontSizeOrLineHeight &&
        !!this.viewport.layoutUnitAdj &&
        value instanceof Css.Numeric &&
        value.unit !== "%" &&
        value.unit !== "em" &&
        value.unit !== "lh";

      if (propName === "font-size" && this.viewport.layoutUnitAdj) {
        ownFontSizeAdjusted = adjustsValue
          ? true
          : fontSizeCarriesAdjustment(value.toString());
        if (
          ownFontSizeAdjusted == null &&
          value instanceof Css.Func &&
          this.resolvesWithoutParentAdjustment(value)
        ) {
          ownFontSizeAdjusted = false;
          fontSizesWithoutParentAdjustment.add(target);
        } else {
          fontSizesWithoutParentAdjustment.delete(target);
        }
      }

      // Font-size and line-height values that are not adjusted, e.g. calc(),
      // stay smaller by resolving against the adjusted font. Compensating them
      // would undo the adjustment.
      if (
        this.viewport.layoutUnitAdj &&
        !Css.isCustomPropName(propName) &&
        (adjustsValue || !isFontSizeOrLineHeight) &&
        // Letter-spacing and word-spacing are added to the advances of the
        // text, which shrink with the adjusted font, and stay in proportion
        // to them, e.g. `letter-spacing: 1ch` to the advance of a space in a
        // monospace font, which tab-size is measured in. Shrinking them takes
        // no room away from the text.
        propName !== "letter-spacing" &&
        propName !== "word-spacing" &&
        hasCurrentFontRelativeLength(value) &&
        // The font that the units resolve against (the parent's one for
        // font-size) may not be adjusted, e.g. that of a parent with
        // `font-size: clamp(16px, 16px, 16px)`.
        ((propName === "font-size" ? null : ownFontSizeAdjusted) ??
          this.isInheritedFontSizeAdjusted())
      ) {
        value = this.compensateFontSizeAdjustment(
          value,
          propName,
          fontSize,
          computedStyle,
          target,
        );
      }

      if (adjustsValue) {
        value = new Css.AnyToken(
          `calc(${value.toString()} - var(--viv-layoutUnitAdj))`,
        );
      }

      if (
        Vtree.delayedProps[propName] ||
        (isRelativePositioned &&
          Vtree.delayedPropsIfRelativePositioned[propName])
      ) {
        // Set it after page layout is done.
        this.page.delayedItems.push(
          new Vtree.DelayedItem(target, propName, value),
        );
        continue;
      }
      const inheritedPropsMovedToPageBox =
        isRoot &&
        !!this.page.pageAreaElement &&
        CssCascade.isInherited(propName);
      if (inheritedPropsMovedToPageBox) {
        // Fix for Issue #568
        Base.setCSSProperty(
          // the page area element is always nested in bleed box and container
          this.page.pageAreaElement.parentElement!.parentElement!,
          propName,
          value.toString(),
        );
        // Also propagate to the layout box so that page float areas laid out
        // there (e.g. during stash re-layout before the root element is
        // processed on the new page) inherit the correct values. (Issue #1752)
        // Exclude writing-mode and direction: these affect page box positioning
        // inside the layout box (e.g. vertical-rl right-aligns children) and
        // are already set on the page box when needed.
        if (propName !== "writing-mode" && propName !== "direction") {
          Base.setCSSProperty(
            this.viewport.layoutBox,
            propName,
            value.toString(),
          );
        }
      }
      // The root element's inherited properties are moved to the page box
      // (the page context inherits from the root element), but properties that
      // UA stylesheets set with lang/dir attribute rules must also be set on
      // the root's own view element, which has those attributes copied from
      // the source root element. Otherwise the UA value matching the root's
      // view element would win over the author's value and be inherited by
      // all content. (Fix for issue #2167)
      if (!inheritedPropsMovedToPageBox || uaLangDirInheritedProps[propName]) {
        Base.setCSSProperty(target, propName, value.toString());
      }
    }
  }

  /**
   * Scales the lengths in units of the current font in a value to what the
   * browser resolves them to without the font-size adjustment: em against the
   * font size, and the other units against the font metrics of the font size
   * quantized by the browser. (Issue #1590)
   */
  private compensateFontSizeAdjustment(
    value: Css.Val,
    propName: string,
    fontSize: Css.Val | undefined,
    computedStyle: { [key: string]: Css.Val },
    target: Element,
  ): Css.Val {
    // A CSS-wide value that means inheritance, e.g. `font-size: inherit`,
    // takes the parent font size, as no declaration does.
    const emUnitSize = this.getEmUnitSize(
      propName,
      fontSize instanceof Css.Ident && /^(inherit|unset)$/i.test(fontSize.name)
        ? undefined
        : fontSize,
    );
    const adjustedEmUnitSize =
      emUnitSize != null ? emUnitSize - this.viewport.layoutUnitAdj : 0;
    if (!(adjustedEmUnitSize > 0)) {
      return value;
    }
    const emFactor = emUnitSize / adjustedEmUnitSize;
    // Firefox rounds the font metrics to its layout unit (1/60 px) at each
    // font size, e.g. 1ch of a font whose zero is 0.5em is 7.8833px at
    // 15.75px instead of 7.875px, so a factor from the font sizes misses by
    // that rounding times the number of units. Its viewport is not zoomed
    // (no pixelRatio emulation), so the metrics measured at both sizes are
    // what the browser resolves the units to.
    const measuresFontMetrics = Base.browserType === "firefox";
    const fontMetricFactor =
      this.getFontMetricsSize(emUnitSize) /
      this.getFontMetricsSize(adjustedEmUnitSize);
    let fontProperties: FontProperties | undefined;
    const compensator = new FontSizeAdjustmentCompensator((unit) => {
      if (
        unit === "em" ||
        (!measuresFontMetrics && fontMetricFactor === emFactor)
      ) {
        return emFactor;
      }
      fontProperties ??= this.getCurrentFontProperties(
        propName,
        computedStyle,
        target,
      );
      if (measuresFontMetrics) {
        const size = this.context.measureFontUnit(
          unit,
          emUnitSize,
          fontProperties,
        );
        const adjustedSize = this.context.measureFontUnit(
          unit,
          adjustedEmUnitSize,
          fontProperties,
        );
        return size != null &&
          size > 0 &&
          adjustedSize != null &&
          adjustedSize > 0
          ? size / adjustedSize
          : emFactor;
      }
      return this.isFontMetricQuantized(unit, fontProperties)
        ? fontMetricFactor
        : emFactor;
    });
    const compensated = value.visit(compensator);
    // A negative length is invalid for a property that accepts only
    // non-negative lengths, e.g. `max-height: -1ex`, and the browser rejects
    // the declaration, while it accepts calc() of the length and clamps it to
    // zero. Such a value is kept as it is, so that it stays invalid. It is
    // checked under the names that Base.setCSSProperty() sets, e.g.
    // `-webkit-text-stroke-width` for `text-stroke-width`.
    if (compensator.scaledNegative) {
      const text = Css.withoutPageViewportUnits(value.toString());
      if (
        !Base.getPrefixedPropertyNames(propName)?.some((name) =>
          CSS.supports(name, text),
        )
      ) {
        return value;
      }
    }
    return compensated;
  }

  /**
   * Whether the font size that an element inherits from its view parent
   * carries the adjustment by layoutUnitAdj, found from the nearest font-size
   * declaration of the parent and its ancestors (the font size of the root
   * element is declared on the page box). (Issue #1590)
   */
  private isInheritedFontSizeAdjusted(): boolean {
    for (
      let node: Element | null = this.getParentViewNode();
      node;
      node = node.parentElement
    ) {
      const declaration = getInlineStyle(node)?.fontSize;
      if (declaration) {
        const adjusted = fontSizesWithoutParentAdjustment.has(node)
          ? false
          : fontSizeCarriesAdjustment(declaration);
        if (adjusted != null) {
          return adjusted;
        }
      }
    }
    return false;
  }

  /**
   * Whether a font-size function of the parent font size resolves to the same
   * length with and without the adjustment of the parent font size by
   * layoutUnitAdj, e.g. `clamp(16px, 1em, 24px)` with a 16px parent, so that
   * the font size of the element is not adjusted. (Issue #1590)
   */
  private resolvesWithoutParentAdjustment(fontSize: Css.Func): boolean {
    const parentFontSize = this.getParentComputedMetrics(
      this.getParentViewStyle(),
    ).fontSize;
    if (parentFontSize == null) {
      return false;
    }
    const size = CssCascade.resolveFontSizeValueToPx(
      this.context,
      fontSize,
      parentFontSize,
    );
    return (
      size != null &&
      size ===
        CssCascade.resolveFontSizeValueToPx(
          this.context,
          fontSize,
          parentFontSize - this.viewport.layoutUnitAdj,
        )
    );
  }

  /**
   * Returns the properties of the font that the units of the current font in
   * a value of a property resolve against: the parent's font for font-size,
   * and for the others the parent's font with the element's own font
   * properties.
   */
  private getCurrentFontProperties(
    propName: string,
    computedStyle: { [key: string]: Css.Val },
    target: Element,
  ): FontProperties {
    const properties = this.getFontProperties(this.getParentViewStyle());
    if (propName !== "font-size") {
      for (const name of fontMetricProperties) {
        const value = computedStyle[name];
        if (!value) {
          continue;
        }
        if (Css.canonicalWideKeyword(value) === Css.ident.initial) {
          // The probe has the initial value of a property it is not given,
          // while the other CSS-wide values keep the parent's value: these
          // properties are inherited.
          delete properties[name];
        } else if (!Css.isDefaultingValue(value)) {
          properties[name] = value.toString();
        }
      }
      const lang = Base.getLangAttribute(target);
      if (lang != null) {
        properties.lang = lang;
      }
    }
    return properties;
  }

  /**
   * Whether the browser resolves a unit of the font metrics (ex, cap, ch, ic)
   * of a font against the quantized font size (see getFontMetricsSize()). It
   * does when it takes the metric from the font, e.g. ic from the advance of
   * 水, but not when the font lacks it and the unit falls back to em, e.g. ic
   * for a Latin font, which then resolves against the font size itself. The
   * quantized size is the same for 100px and 100.002px at device pixel ratios
   * up to 4, while the font size itself differs. (Issue #1590)
   */
  private isFontMetricQuantized(
    unit: string,
    fontProperties: FontProperties,
  ): boolean {
    const size = this.context.measureFontUnit(unit, 100, fontProperties);
    const largerSize = this.context.measureFontUnit(
      unit,
      100.002,
      fontProperties,
    );
    return (
      size == null || largerSize == null || Math.abs(largerSize - size) < 5e-4
    );
  }

  /**
   * Returns the size of the font whose metrics (ex, cap, ch, ic) the browser
   * uses for a font size. Chromium floors the zoomed font size to a multiple
   * of 1/100 px (FontDescription::EffectiveFontSize()), and on Linux, ChromeOS
   * and Android, Skia's Fontations backend further truncates it to a multiple
   * of 1/64 px, like FreeType. So the metrics of a font size adjusted by
   * layoutUnitAdj can shrink by more than the adjustment. (Issue #1590)
   * @param fontSize font size in px
   */
  private getFontMetricsSize(fontSize: number): number {
    if (Base.browserType !== "chromium") {
      return fontSize;
    }
    const zoom = this.viewport.layoutUnitPerPixel / 64;
    // The small epsilons keep a size that is a multiple of the unit from
    // being floored to the next lower one by floating-point error.
    let size = Math.floor(fontSize * zoom * 100 + 1e-6) / 100;
    if (/\b(Linux|CrOS|Android)\b/.test(navigator.userAgent)) {
      size = Math.floor(size * 64 + 1e-6) / 64;
    }
    return size / zoom;
  }

  /**
   * Parse a CSS value with "px" unit plus layoutUnitAdj.
   * This is to get accurate font-size and line-height values from computed style
   * that have been set with minus layoutUnitAdj.
   * @param val CSS value string
   * @returns parsed and adjusted value in px, or null if cannot parse as "px" unit, e.g. "normal"
   */
  private parsePlusLayoutUnitAdj(
    val: string,
    inlineVal?: () => string | null | undefined,
  ): number | null {
    if (val.endsWith("px")) {
      const parsedVal = parseFloat(val);
      if (!isNaN(parsedVal)) {
        if (parsedVal === 0) {
          // A length is serialized as `calc(<length> - var(--viv-layoutUnitAdj))`,
          // and when the result is negative the browser clamps it to `0px`.
          // Adding the adjustment back would then turn an exact zero into
          // 1/64px (or 1/60px), so the length in front of the adjustment is
          // used instead. The declaration is only looked up for a zero value:
          // the lookup may walk the ancestors, and a value that is not zero
          // does not need it. (Review)
          const inline = inlineVal?.() ?? null;
          const base =
            inline != null ? parseLayoutUnitAdjustedValue(inline) : null;
          return base != null && base > 0 ? base : 0;
        }
        return (
          Math.round(
            (parsedVal + this.viewport.layoutUnitAdj) *
              this.viewport.layoutUnitPerPixel,
          ) / this.viewport.layoutUnitPerPixel
        );
      }
    }
    return null;
  }

  private getFootnoteAreaInheritedMetrics(): {
    fontSize: number | null;
    lineHeight: number | null;
  } {
    const pageContextElement = this.page.pageAreaElement?.parentElement
      ?.parentElement as HTMLElement | null;
    const inlineStyle = getInlineStyle(pageContextElement);
    // The page context inherits from the root element, whose inherited
    // properties are set on the page box when the root element is laid out on
    // the page (Issue #568). A footnote area laid out before that, e.g. of a
    // footnote moved to the page, takes the font size and line height of the
    // root element from the context: the page box then inherits from the
    // layout box, whose style is removed when any spine item is complete
    // (Issue #2349).
    const pageContextStyle =
      pageContextElement && inlineStyle?.fontSize
        ? this.viewport.window.getComputedStyle(pageContextElement)
        : null;
    const fontSize =
      // A font size of 0 is valid and must not fall through to the defaults.
      (pageContextStyle
        ? this.parsePlusLayoutUnitAdj(
            pageContextStyle.fontSize,
            () => inlineStyle?.fontSize,
          )
        : null) ??
      this.context.rootFontSize ??
      this.context.initialFontSize;
    const lineHeight =
      // A line height of 0 is valid and must not fall through to the defaults.
      (pageContextStyle
        ? this.parsePlusLayoutUnitAdj(
            pageContextStyle.lineHeight,
            () => inlineStyle?.lineHeight,
          )
        : null) ??
      this.measureNormalLineHeight(
        pageContextStyle,
        fontSize,
        pageContextElement,
      ) ??
      this.context.rootLineHeight ??
      fontSize * Exprs.fallbackLineHeightRatio;
    return { fontSize, lineHeight };
  }

  private getComputedFontMetrics(
    element: Element,
    fallback: { fontSize: number | null; lineHeight: number | null },
  ): { fontSize: number | null; lineHeight: number | null } {
    const style = this.viewport.window.getComputedStyle(element);
    const inlineStyle = getInlineStyle(element);
    const fontSize =
      this.parsePlusLayoutUnitAdj(style.fontSize, () =>
        this.getLayoutUnitAdjustedBase(
          element,
          inlineStyle?.fontSize,
          "fontSize",
        ),
      ) ?? fallback.fontSize;
    const lineHeight =
      this.parsePlusLayoutUnitAdj(style.lineHeight, () =>
        this.getLayoutUnitAdjustedBase(
          element,
          inlineStyle?.lineHeight,
          "lineHeight",
        ),
      ) ??
      this.measureNormalLineHeight(style, fontSize, element) ??
      fallback.lineHeight ??
      (fontSize != null ? fontSize * Exprs.fallbackLineHeightRatio : null);
    return { fontSize, lineHeight };
  }

  /**
   * The inline declaration that the given inline value of an element has to be
   * read with to recover a length that the browser rounded down to zero: the
   * value of the element itself, or, because an element without a declaration
   * of its own inherits the length, the one of the nearest ancestor that has a
   * generated declaration. A declaration that is not an adjusted length, e.g.
   * `font-size: 0`, is kept, so that it cannot be replaced by an ancestor
   * value. (Review)
   */
  private getLayoutUnitAdjustedBase(
    element: Element | null,
    inlineVal: string | null | undefined,
    propName: "fontSize" | "lineHeight",
  ): string | null {
    if (inlineVal) {
      if (parseLayoutUnitAdjustedValue(inlineVal) != null) {
        return inlineVal;
      }
      // A CSS-wide value that means inheritance, e.g. the `font-size: inherit`
      // of this element itself, is not a length of its own: the search
      // continues with the ancestors, as it does for such a value of one of
      // them. (Review)
      if (!/^(inherit|unset)$/i.test(inlineVal.trim())) {
        return null;
      }
    }
    for (
      let node: Element | null = element?.parentElement ?? null;
      node;
      node = node.parentElement
    ) {
      // Only a chain in which the length rounded down to zero everywhere can
      // have inherited it from a generated declaration further up; an ancestor
      // whose computed value is not zero declares a length of its own.
      const computed = this.viewport.window.getComputedStyle(node)[propName];
      if (!(computed === "normal" || parseFloat(computed) === 0)) {
        return null;
      }
      const inline = getInlineStyle(node)?.[propName];
      if (inline) {
        if (parseLayoutUnitAdjustedValue(inline) != null) {
          return inline;
        }
        // A CSS-wide value that means inheritance, e.g. the `font-size:
        // inherit` of an element whose own length is the rounded down one, is
        // not a length of its own: the search continues with the ancestors,
        // whose chain rounded down to zero as well. (Review)
        if (!/^(inherit|unset)$/i.test(inline.trim())) {
          return null;
        }
      }
    }
    return null;
  }

  private getParentViewNode(): Element | null {
    if (this.computedStyleParentViewNodeOverride) {
      return this.computedStyleParentViewNodeOverride;
    }
    return this.nodeContext?.parent?.viewNode?.nodeType === 1
      ? (this.nodeContext.parent.viewNode as Element)
      : null;
  }

  private getParentViewStyle(): CSSStyleDeclaration | null {
    const parentNode = this.getParentViewNode();
    return parentNode
      ? this.viewport.window.getComputedStyle(parentNode)
      : null;
  }

  private getParentComputedMetrics(parentStyle: CSSStyleDeclaration | null): {
    fontSize: number | null;
    lineHeight: number | null;
  } {
    const parentNode = this.getParentViewNode();
    const inlineStyle = getInlineStyle(parentNode);
    const fontSize =
      this.computedStyleParentFontSizeOverride ??
      (parentStyle
        ? this.parsePlusLayoutUnitAdj(parentStyle.fontSize, () =>
            this.getLayoutUnitAdjustedBase(
              parentNode,
              inlineStyle?.fontSize,
              "fontSize",
            ),
          )
        : this.context.rootFontSize);
    return {
      fontSize,
      lineHeight:
        this.computedStyleParentLineHeightOverride ??
        (parentStyle
          ? (this.parsePlusLayoutUnitAdj(parentStyle.lineHeight, () =>
              this.getLayoutUnitAdjustedBase(
                parentNode,
                inlineStyle?.lineHeight,
                "lineHeight",
              ),
            ) ??
            this.measureNormalLineHeight(parentStyle, fontSize, parentNode))
          : this.context.rootLineHeight),
    };
  }

  private getFontProperties(
    style: CSSStyleDeclaration | null,
    element: Element | null = this.getParentViewNode(),
  ): FontProperties {
    if (!style) return this.context.rootFontProperties;
    const properties: FontProperties = {};
    for (const name of fontMetricProperties)
      properties[name] = style.getPropertyValue(name);
    while (element) {
      const lang = Base.getLangAttribute(element);
      if (lang != null) {
        properties.lang = lang;
        break;
      }
      element = element.parentElement;
    }
    return properties;
  }

  private measureNormalLineHeight(
    style: CSSStyleDeclaration | null,
    fontSize: number | null,
    element: Element | null,
  ): number | null {
    return style?.lineHeight === "normal" && fontSize != null
      ? this.context.measureFontUnit(
          "lh",
          fontSize,
          this.getFontProperties(style, element),
        )
      : null;
  }

  /**
   * Get "lh" unit size in px
   * @return line-height in px, or null if cannot be determined
   */
  private getLineHeightUnitSize(
    propName: string,
    fontSize: Css.Val | undefined,
    lineHeight: Css.Val | undefined,
  ): number | null {
    // Inline ancestors can be reused outside ::first-letter. Keep the
    // relative unit so each fragment resolves it against its own parent.
    if (this.nodeContext?.parent?.firstPseudo?.count === 0) return null;
    const parentStyle = this.getParentViewStyle();
    const parentMetrics = this.getParentComputedMetrics(parentStyle);
    const parentLineHeight = parentMetrics.lineHeight;

    if (propName === "line-height" || propName === "font-size") {
      // For line-height property or for font-size property, return parent line-height.
      // Note: parentLineHeight may be null (cannot determine).
      return parentLineHeight;
    }

    // Font-size relative line-height value
    let lineHeightNum: number | null = null;

    if (lineHeight) {
      if (
        lineHeight instanceof Css.Num ||
        (lineHeight instanceof Css.Numeric &&
          (lineHeight.unit === "em" || lineHeight.unit === "%"))
      ) {
        // The line-height is relative to the font-size
        lineHeightNum =
          lineHeight instanceof Css.Numeric && lineHeight.unit === "%"
            ? lineHeight.num / 100
            : lineHeight.num;
      } else {
        if (
          lineHeight instanceof Css.Numeric &&
          /^(ex|cap|ch|ic)$/.test(lineHeight.unit)
        ) {
          // These units use this element's font, not the root font of the
          // page context. Let the browser resolve lh from its computed style.
          return null;
        }
        if (lineHeight instanceof Css.Numeric && lineHeight.unit !== "lh") {
          const unitSize = this.context.queryUnitSize(lineHeight.unit, false);
          if (unitSize != null) {
            // Return line-height in px
            return lineHeight.num * unitSize;
          }
        }
        return null; // cannot determine
      }
    }

    if (lineHeightNum == null) {
      // Try to get font-size relative line-height value from ancestor elements
      for (
        let viewNode: Node | null | undefined =
          this.nodeContext?.parent?.viewNode;
        viewNode && viewNode.nodeType === 1;
        viewNode = viewNode.parentNode
      ) {
        const ancestorLH = (viewNode as HTMLElement)?.style?.lineHeight;
        if (ancestorLH) {
          // Found line-height style in ancestor
          if (/^[0-9.]+$/.test(ancestorLH)) {
            // If it's a number without unit, it's relative to font-size
            lineHeightNum = parseFloat(ancestorLH);
          }
          break;
        }
      }
    }

    if (lineHeightNum != null) {
      // The line-height is relative to the font-size
      if (fontSize && !(fontSize instanceof Css.Numeric)) {
        return null; // cannot determine
      }
      const parentFontSize = parentMetrics.fontSize;
      if (fontSize instanceof Css.Numeric) {
        const fontSizePx = CssCascade.convertFontSizeToPx(
          fontSize,
          parentFontSize,
          this.context,
          undefined,
          usesFontMetrics(fontSize)
            ? this.getFontProperties(parentStyle)
            : undefined,
        );
        if (fontSizePx.unit !== "px" || !Number.isFinite(fontSizePx.num)) {
          return null; // cannot determine
        }
        return lineHeightNum * fontSizePx.num;
      } else {
        if (parentFontSize == null) {
          return null;
        }
        return lineHeightNum * parentFontSize;
      }
    }
    // Inherited normal is re-resolved in this element's font. Let the browser
    // resolve ordinary lh lengths after all of this element's font traits apply.
    if (parentStyle?.lineHeight === "normal") return null;
    // parentLineHeight may be null (cannot determine)
    return parentLineHeight;
  }

  /**
   * Get "em" unit size in px
   * @return font-size in px, or null if cannot be determined
   */
  private getEmUnitSize(
    propName: string,
    fontSize: Css.Val | undefined,
  ): number | null {
    // Inline ancestors can be reused outside ::first-letter. Keep the
    // relative unit so each fragment resolves it against its own parent.
    if (this.nodeContext?.parent?.firstPseudo?.count === 0) return null;
    // The font size may differ between the first line and the others.
    if (LayoutHelper.hasNativeFirstLine(this.nodeContext?.parent?.viewNode)) {
      return null;
    }
    const parentStyle = this.getParentViewStyle();
    const parentFontSize = this.getParentComputedMetrics(parentStyle).fontSize;

    if (propName === "font-size" || fontSize == null) {
      // For font-size property or when font-size is not specified, return parent font-size.
      // Note: parentFontSize may be null (cannot determine).
      return parentFontSize;
    }
    if (fontSize instanceof Css.Numeric) {
      // When font-size is specified, convert it to px
      const fontSizePx = CssCascade.convertFontSizeToPx(
        fontSize,
        parentFontSize,
        this.context,
        undefined,
        usesFontMetrics(fontSize)
          ? this.getFontProperties(parentStyle)
          : undefined,
      );
      if (fontSizePx.unit === "px" && Number.isFinite(fontSizePx.num)) {
        return fontSizePx.num;
      }
    }
    return null; // cannot determine
  }

  /** @override */
  applyPseudoelementStyle(
    nodeContext: Vtree.NodeContext,
    pseudoName: string,
    target: Element,
  ): void {
    if (nodeContext.after) {
      return;
    }
    const element = this.sourceNode as Element;
    const styler = nodeContext.shadowContext
      ? (nodeContext.shadowContext.styler as CssStyler.AbstractStyler)
      : this.styler;
    let elementStyle = styler.getStyle(element, false);
    const pseudoMap = CssCascade.getStyleMap(elementStyle, "_pseudos");
    if (!pseudoMap) {
      return;
    }
    elementStyle = pseudoMap[pseudoName];
    if (!elementStyle) {
      return;
    }
    const computedStyle: { [key: string]: Css.Val } = {};
    nodeContext.writingMode = this.computeStyle(
      nodeContext.writingMode,
      nodeContext.direction === "rtl",
      elementStyle,
      computedStyle,
    );
    nodeContext.vertical = nodeContext.writingMode !== "horizontal-tb";
    const content = computedStyle["content"];
    if (Vtree.nonTrivialContent(content)) {
      content.visit(
        new Vtree.ContentPropertyHandler(
          target,
          this.context,
          content,
          this.exprContentListener,
        ),
      );
      delete computedStyle["content"];
    }
    this.applyComputedStyles(
      target,
      computedStyle,
      this.whiteSpaceTrimUsed
        ? WhiteSpaceTrim.resolveWhiteSpaceTrim(
            computedStyle["white-space-trim"],
            nodeContext.whiteSpaceTrim,
          )
        : undefined,
    );
  }

  /** @override */
  peelOff(
    nodeContext: Vtree.ChildNodeContext,
    nodeOffset: number,
  ): Task.Result<Vtree.NodeContext> {
    const frame: Task.Frame<Vtree.NodeContext> = Task.newFrame("peelOff");
    const firstPseudo = nodeContext.firstPseudo;
    let offsetInNode = nodeContext.offsetInNode;
    const after = nodeContext.after;
    if (nodeOffset > 0) {
      offsetInNode += nodeOffset;
    } else if (!after && nodeContext.viewNode && offsetInNode == 0) {
      const parent = nodeContext.viewNode.parentNode;
      if (parent) {
        parent.removeChild(nodeContext.viewNode);
      }
    }
    // The rebuilt text outside ::first-letter/::first-line may have a
    // different case mapping. Resume at the corresponding source boundary,
    // within the expansion of a character if a line breaks inside it.
    const source =
      nodeContext.preprocessedTextContent &&
      Vtree.caseSources.get(nodeContext.preprocessedTextContent);
    const sourceOffset = source
      ? Vtree.sourceCaseOffset(source, offsetInNode)
      : [offsetInNode, 0];
    const boxOffset = nodeContext.boxOffset + nodeOffset;

    // arr collects the chain strictly below its container, innermost first
    const arr: Vtree.NodeContext[] = [];
    let container: Vtree.NodeContext = nodeContext;
    for (
      let parent: Vtree.NodeContext | null = nodeContext.parent;
      parent && parent.firstPseudo === firstPseudo;
      parent = container.parent
    ) {
      arr.push(container);
      container = parent;
    }
    for (const pn of arr) {
      if (pn.viewNode?.nodeType === 1 && !(pn === nodeContext && after)) {
        // The box is split and continues in the view rebuilt below, which
        // gets the `wrap-after` (see applyWrapBeforeAfter())
        (pn.viewNode as Element).removeAttribute("data-viv-wrap-after");
      }
    }
    let shadowSibling = container.shadowSibling;
    let i = arr.length - 1;
    let rebuilt: Vtree.NodeContext | null = null;
    frame
      .loop(() => {
        while (i >= 0) {
          const pn = arr[i];
          const parentContext = rebuilt ?? container.parent;
          const child = new Vtree.NodeContext(
            pn.sourceNode,
            parentContext,
            boxOffset,
            (parentContext ?? container).formattingContext,
          );
          child.blockContainer =
            parentContext && Vtree.blockContainerForChildrenOf(parentContext);
          if (i == 0) {
            child.offsetInNode = offsetInNode;
            if (
              !after &&
              pn.sourceNode.nodeType === 3 &&
              (source ||
                TextTransform.isFullWidth(
                  child.inheritedProps["text-transform"],
                ))
            ) {
              child.pluginProps["peeledSourceOffset"] = sourceOffset;
            }
            child.after = after;
          }
          child.shadowType = pn.shadowType;
          child.shadowContext = pn.shadowContext;
          child.nodeShadow = pn.nodeShadow;
          child.shadowSibling = pn.shadowSibling ?? shadowSibling;
          if (firstPseudo && child.shadowSibling?.firstPseudo === firstPseudo) {
            // Resume generated content under the rebuilt parent. Returning
            // to the old ::first-letter or ::first-line here can lose the next
            // text node or put the content before it.
            const old = child.shadowSibling;
            const sibling = Vtree.NodeContext.siblingOf(
              old.sourceNode,
              child,
              boxOffset,
            );
            sibling.shadowContext = old.shadowContext;
            sibling.shadowType = old.shadowType;
            sibling.shadowSibling = old.shadowSibling;
            child.shadowSibling = sibling;
          }
          shadowSibling = null;
          rebuilt = child;
          i--;
          const result = this.setCurrent(child, false);
          if (result.isPending()) {
            return result;
          }
        }
        return Task.newResult(false);
      })
      .then(() => {
        frame.finish(rebuilt ?? nodeContext.parent);
      });
    return frame.result();
  }

  createElement(ns: string | null, tag: string): Element {
    if (ns == Base.NS.XHTML) {
      return this.document.createElement(tag);
    }
    return this.document.createElementNS(ns, tag);
  }

  private getFootnoteAreaStyle(): CssCascade.ElementStyle {
    const footnoteAreaMap =
      this.cascadedPageStyle &&
      CssCascade.getStyleMap(this.cascadedPageStyle, CssPage.footnoteAreaKey);
    // Styles defined in @page @footnote override any top-level @footnote.
    return footnoteAreaMap?.["area"] ?? this.footnoteStyle;
  }

  /** @override */
  isColumnFootnoteArea(): boolean {
    // Substitute var() in a copy, because the top-level @footnote is shared by
    // the documents with the same style sheets.
    const style = { ...this.getFootnoteAreaStyle(), _pseudos: undefined };
    this.styler.cascade.applyVarFilter([style], null);
    return CssCascade.hasKeywordName(
      CssCascade.getProp(style, "float-reference")?.value,
      "column",
    );
  }

  /** @override */
  applyFootnoteStyle(
    inheritedWritingMode: string,
    rtl: boolean,
    target: Element,
  ): Task.Result<string> {
    const computedStyle: { [key: string]: Css.Val } = {};
    const fetchers: TaskUtil.Fetcher<string>[] = [];

    const footnoteStyle = this.getFootnoteAreaStyle();
    const pseudoMap = CssCascade.getStyleMap(footnoteStyle, "_pseudos");
    const writingMode = this.computeStyle(
      inheritedWritingMode,
      rtl,
      footnoteStyle,
      computedStyle,
    );
    // The used mode can be propagated from body while the page context's
    // computed mode stays horizontal. Match the browser's fragmentainer to
    // the resolved geometry rather than inheriting its unrelated DOM mode.
    computedStyle["writing-mode"] = Css.getName(writingMode);
    const inheritedMetrics = this.getFootnoteAreaInheritedMetrics();
    if (!computedStyle["font-size"] && inheritedMetrics.fontSize != null) {
      computedStyle["font-size"] = new Css.Numeric(
        inheritedMetrics.fontSize,
        "px",
      );
    }
    delete computedStyle["content"];
    const prevFontSizeOverride = this.computedStyleParentFontSizeOverride;
    const prevLineHeightOverride = this.computedStyleParentLineHeightOverride;
    // @footnote and @footnote::before resolve em/lh units from the page context,
    // not from the noteref that triggered semantic footnote generation.
    this.computedStyleParentFontSizeOverride = inheritedMetrics.fontSize;
    this.computedStyleParentLineHeightOverride = inheritedMetrics.lineHeight;
    try {
      const footnoteWhiteSpaceTrim = this.whiteSpaceTrimUsed
        ? WhiteSpaceTrim.resolveWhiteSpaceTrim(
            computedStyle["white-space-trim"],
            null,
          )
        : undefined;
      this.applyComputedStyles(target, computedStyle, footnoteWhiteSpaceTrim);
      const targetMetrics = this.getComputedFontMetrics(
        target,
        inheritedMetrics,
      );
      this.computedStyleParentFontSizeOverride = targetMetrics.fontSize;
      this.computedStyleParentLineHeightOverride = targetMetrics.lineHeight;
      if (pseudoMap && pseudoMap["before"]) {
        const pseudoStyle = pseudoMap["before"];
        const hasSpecifiedDisplay = !!CssCascade.getProp(
          pseudoStyle,
          "display",
        );
        const childComputedStyle: { [key: string]: Css.Val } = {};
        const span = this.createElement(Base.NS.XHTML, "span");
        PseudoElement.setPseudoName(span, "before");
        target.appendChild(span);
        this.computeStyle(writingMode, rtl, pseudoStyle, childComputedStyle);
        if (!hasSpecifiedDisplay) {
          childComputedStyle["display"] = Css.ident.block;
        }

        const contentCascadeValue = CssCascade.getProp(pseudoStyle, "content");
        if (contentCascadeValue) {
          const contentElement =
            this.sourceNode?.nodeType === 1
              ? (this.sourceNode as Element)
              : this.xmldoc.root;
          childComputedStyle["content"] = contentCascadeValue
            .filterValue(
              new CssCascade.ContentPropVisitor(
                this.styler.cascade,
                contentElement,
                this.styler.cascade.counterResolver,
                this.styler.elementWindow.currentStyle,
                "before",
              ),
            )
            .evaluate(this.context, "content");
        }

        const content = childComputedStyle["content"];
        if (Vtree.nonTrivialContent(content)) {
          content.visit(
            new Vtree.ContentPropertyHandler(
              span,
              this.context,
              content,
              this.exprContentListener,
            ),
          );

          const images = span.querySelectorAll("img[src]");
          for (let i = 0; i < images.length; i++) {
            const image = images[i] as HTMLImageElement;
            const src = image.getAttribute("src");
            if (!src) {
              continue;
            }
            const fetcher = Net.loadElement(image, src);
            fetchers.push(fetcher);
            this.page.fetchers.push(fetcher);
          }

          const rootSrc = span.getAttribute("src");
          if (rootSrc) {
            let image = span.querySelector("img") as HTMLImageElement | null;
            if (!image) {
              image = this.document.createElement("img");
              image.setAttribute("src", rootSrc);
              span.appendChild(image);
            }
            const fetcher = Net.loadElement(image, rootSrc, "");
            fetchers.push(fetcher);
            this.page.fetchers.push(fetcher);
          }
        }
        delete childComputedStyle["content"];
        this.applyComputedStyles(
          span,
          childComputedStyle,
          this.whiteSpaceTrimUsed
            ? WhiteSpaceTrim.resolveWhiteSpaceTrim(
                childComputedStyle["white-space-trim"],
                footnoteWhiteSpaceTrim,
              )
            : undefined,
        );
        if (this.whiteSpaceTrimUsed) {
          WhiteSpaceTrim.trimGeneratedContent(span);
        }
        const childTransform = childComputedStyle["text-transform"];
        const transform =
          !childTransform ||
          childTransform === Css.ident.inherit ||
          childTransform === Css.ident.unset
            ? computedStyle["text-transform"]
            : childTransform;
        if (TextTransform.isFullWidth(transform)) {
          Counters.markGeneratedCounters(
            span,
            transform,
            Base.getLangAttribute(this.xmldoc.root),
          );
          TextPolyfill.transformGeneratedContent(
            span,
            transform,
            Base.getLangAttribute(this.xmldoc.root),
          );
        }
      }
    } finally {
      this.computedStyleParentFontSizeOverride = prevFontSizeOverride;
      this.computedStyleParentLineHeightOverride = prevLineHeightOverride;
    }
    if (fetchers.length) {
      return TaskUtil.waitForFetchers(fetchers).thenReturn(writingMode);
    }
    return Task.newResult(writingMode);
  }

  /**
   * Adjusts the specified block size of a box fragmented at its block-end
   * edge. A box whose specified block size takes it beyond the fragmentainer
   * should not keep that block size, so it is unset. (Issue #980)
   * Note: This is a temporary fix; the total block size of the fragments
   * should be the same as the original box.
   * A box that ends within the fragmentainer keeps its block size: unsetting
   * it would move the content laid out before the break, e.g. children with
   * percentage block sizes, such as those of `html, body { height: 100% }`.
   * (Issue #583)
   */
  private adjustFragmentedBlockSize(
    elem: HTMLElement,
    nodeContext: Vtree.NodeContext,
    column: Layout.Column,
  ): void {
    const blockSizeP = nodeContext.vertical ? "width" : "height";
    const blockSize = Base.getCSSProperty(elem, blockSizeP);
    if (
      (!blockSize || blockSize === "auto") &&
      !Base.getCSSProperty(elem, `min-${blockSizeP}`)
    ) {
      return;
    }
    // Boxes of and in tables are still adjusted by the table layout after
    // this, e.g. rowspans of fragmented cells and the size of their contents,
    // and the cell paddings and borders follow them, so they may not fit as
    // measured here. Table cell contents are laid out in pseudo columns.
    let inTable = !!column.pseudoParent;
    for (
      let nc: Vtree.NodeContext | null = nodeContext;
      nc && !inTable;
      nc = nc.parent
    ) {
      inTable = /^(inline-)?table/.test(nc.display ?? "");
    }
    if (!inTable && nodeContext.vertical === column.vertical) {
      // The browser's column breaking may still put a box going beyond the
      // fragmentainer into the next browser column, which the adjusted
      // rectangle counts as overflow in the block direction.
      const rect = LayoutHelper.getElementClientRectAdjusted(
        column.clientLayout,
        elem,
        column.writingMode,
      );
      const blockEndEdge = !column.vertical
        ? rect.bottom
        : column.getBoxDir() < 0
          ? rect.left
          : rect.right;
      // Repeated headers and footers are inserted after this, as the overflow
      // checks in layout take into account.
      const repetitiveElementsOffset = column
        .collectElementsOffset()
        .reduce((sum, offset) => sum + offset.calculateOffset(nodeContext), 0);
      if (
        !column.isOverflown(
          blockEndEdge + column.getBoxDir() * repetitiveElementsOffset,
        )
      ) {
        // Keep the used size of a resolved percentage, which may resolve
        // differently later, e.g. against the column size reduced for
        // footnotes until the end of the column layout. Other block sizes
        // are kept as specified, not to make an indefinite one definite.
        if (
          blockSize.includes("%") &&
          isPercentageBlockSizeDefinite(elem, blockSizeP, column.element)
        ) {
          Base.setCSSProperty(
            elem,
            blockSizeP,
            this.viewport.window
              .getComputedStyle(elem)
              .getPropertyValue(blockSizeP),
          );
        }
        return;
      }
    }
    if (nodeContext.fragmentedBlockSize !== null) {
      for (const descendant of elem.querySelectorAll<HTMLElement>(
        "[style*='%']",
      )) {
        if (getContainingBlockElement(descendant) === elem) {
          resolvePercentageBlockSizes(
            descendant,
            blockSizeP,
            nodeContext.fragmentedBlockSize,
          );
        }
      }
    }
    Base.setCSSProperty(elem, blockSizeP, "");
    Base.setCSSProperty(elem, `min-${blockSizeP}`, "");
  }

  /**
   * Keep the block size that a box has before it is broken, for the percentage
   * block sizes of its children in this and the following fragments.
   */
  private saveFragmentedBlockSize(
    elem: HTMLElement,
    nodeContext: Vtree.NodeContext,
    column: Layout.Column,
  ): void {
    const blockSizeP = nodeContext.vertical ? "width" : "height";
    const blockSize = Base.getCSSProperty(elem, blockSizeP);
    if (
      // Removed from the view, as it moves to the next fragment as a whole
      !elem.isConnected ||
      nodeContext.display?.includes("table") ||
      !isDefiniteBlockSize(blockSize) ||
      (blockSize.includes("%") &&
        !isPercentageBlockSizeDefinite(elem, blockSizeP, column.element))
    ) {
      return;
    }
    const isClone = Break.isCloneBoxDecorationBreak(elem);
    if (isClone) {
      // Browsers differ in whether the padding and border added to each
      // fragment are part of the block size, so measure without them.
      Base.setCSSProperty(elem, "box-decoration-break", "slice");
    }
    // Not the computed height, which is that of the first browser column in
    // Firefox when the browser has broken the box between columns
    const style = this.viewport.window.getComputedStyle(elem);
    const borderBoxSize = column.clientLayout
      .getElementClientRects(elem)
      .reduce(
        (sum, rect) => sum + (nodeContext.vertical ? rect.width : rect.height),
        0,
      );
    if (isClone) {
      Base.setCSSProperty(elem, "box-decoration-break", "clone");
    }
    nodeContext.fragmentedBlockSize = Math.max(
      borderBoxSize - getBlockEdgeSize(style, nodeContext.vertical),
      0,
    );
  }

  /**
   * Resolve the percentage block sizes of a box whose containing block
   * continues from the previous fragment, where the containing block has no
   * block size of its own in the view. (Issue #2687)
   */
  private resolvePercentageInFragmentedBlock(
    elem: Element,
    nodeContext: Vtree.NodeContext,
  ): void {
    let parent = nodeContext.parent;
    while (
      parent &&
      !isPercentageBasis(parent.sourceNode as Element, parent.display)
    ) {
      parent = parent.parent;
    }
    if (!parent) {
      return;
    }
    const blockSizeP = parent.vertical ? "width" : "height";
    if (parent.fragmentedBlockSize !== null) {
      resolvePercentageBlockSizes(elem, blockSizeP, parent.fragmentedBlockSize);
    } else {
      this.resolvePercentageInTableCell(
        elem,
        blockSizeP,
        parent.viewNode as Element,
      );
    }
  }

  /**
   * Apply the properties of a table cell that affect its lines, but are not
   * inherited, to the box generated around its contents. (Issue #2619)
   */
  private applyTableCellTextStyle(
    container: HTMLElement,
    vertical: boolean,
  ): void {
    const cell = container.closest<HTMLElement>(
      "[style*='display: table-cell']",
    );
    if (!cell?.style.unicodeBidi && !cell?.style.textOverflow) {
      return;
    }
    const { unicodeBidi, textOverflow, overflowX, overflowY } =
      this.viewport.window.getComputedStyle(cell);
    Base.setCSSProperty(container, "unicode-bidi", unicodeBidi);
    if (
      textOverflow !== "clip" &&
      (vertical ? overflowY : overflowX) !== "visible"
    ) {
      Base.setCSSProperty(container, "text-overflow", textOverflow);
      Base.setCSSProperty(
        container,
        vertical ? "overflow-y" : "overflow-x",
        "clip",
      );
    }
  }

  /**
   * Let the percentage block sizes of a box, if it has any and is in a table
   * cell, resolve against the cell. (Issue #2453)
   */
  private resolvePercentageInTableCell(
    elem: Element,
    blockSizeP: string,
    containingBlock: Element,
  ): void {
    const isReplaced = LayoutHelper.REPLACED_OR_CONTROL.test(elem.localName);
    let container = containingBlock;
    if (isReplaced) {
      // An image in a box with a percentage also depends on the cell
      while (
        container &&
        LayoutHelper.hasPercentageBlockSize(container, blockSizeP)
      ) {
        container = container.parentElement;
      }
    }
    if (
      !container?.matches(LayoutHelper.TABLE_CELL_CONTAINER) ||
      !LayoutHelper.hasPercentageBlockSize(elem, blockSizeP)
    ) {
      return;
    }
    const cell = container.closest<HTMLElement>(
      "[style*='display: table-cell']",
    );
    const cellBlockSize = cell?.style.getPropertyValue(
      "--viv-table-cell-block-size",
    );
    if (!cellBlockSize) {
      container.setAttribute(LayoutHelper.PERCENTAGE_IN_TABLE_CELL, "");
      if (
        isReplaced ||
        container.closest(
          "[style*='display: table-header-group'], [style*='display: table-footer-group']",
        )
      ) {
        // The size of an image is necessary for the layout of the cell.
        // Table headers and footers are not broken between pages.
        LayoutHelper.setTableCellContainerBoxes(container, false);
      }
    } else if (isReplaced && container === containingBlock) {
      // The cell continues from the previous fragment without its block size.
      // Other boxes than replaced elements are as high as their contents.
      resolvePercentageBlockSizes(
        elem,
        blockSizeP,
        this.getTableCellContentBlockSize(cell, cellBlockSize, blockSizeP),
      );
    }
  }

  /**
   * The size in px of the content box that a table cell has with the specified
   * block size when it is not broken.
   */
  private getTableCellContentBlockSize(
    cell: HTMLElement,
    blockSize: string,
    blockSizeP: string,
  ): number {
    // A broken cell has no padding and border at the break
    const boxBreakFlags = Break.getBoxBreakFlags(cell);
    Break.setBoxBreakFlags(cell, []);
    // This property takes any length, and its computed value is in px
    Base.setCSSProperty(cell, "scroll-margin-top", blockSize);
    const style = this.viewport.window.getComputedStyle(cell);
    let size = parseFloat(style.scrollMarginTop);
    if (style.boxSizing === "border-box") {
      size -= getBlockEdgeSize(style, blockSizeP === "width");
    }
    Base.setCSSProperty(cell, "scroll-margin-top", "");
    Break.setBoxBreakFlags(cell, boxBreakFlags);
    return Math.max(size, 0);
  }

  /** @override */
  processFragmentedBlockEdge(
    nodeContext: Vtree.NodeContext,
    column: Layout.Column,
    forcedBreak = false,
  ) {
    const nodeContext1 =
      !nodeContext.inline && nodeContext.after
        ? nodeContext.parent
        : nodeContext;
    // Fix for problem with math (Issue #1038)
    let isBeforeBlock = false;
    if (
      nodeContext.inline &&
      nodeContext.after &&
      !nodeContext.shadowContext &&
      nodeContext.sourceNode.nextSibling?.nodeType === 1
    ) {
      const nextElem = nodeContext.sourceNode.nextSibling as Element;
      const display = CssCascade.getProp(
        this.styler.getStyle(nextElem, false),
        "display",
      )?.value.toString();
      isBeforeBlock =
        (display && !Display.isInlineLevel(display)) ||
        (nextElem.getAttribute("data-math-typeset") === "true" &&
          /^\s*(\$\$|\\\[)/.test(nextElem.textContent));
    }

    let blockNestCount = 0;
    for (let nc = nodeContext1; nc; nc = nc.parent) {
      if (nc.viewNode?.nodeType !== 1) continue;

      const elem = nc.viewNode as HTMLElement;
      if (!elem.style) continue;

      if (nc.inline) {
        Break.setBoxBreakFlag(elem, "inline-end");
        if (Break.isCloneBoxDecorationBreak(elem)) {
          const extentBefore = nc.vertical
            ? elem.offsetWidth
            : elem.offsetHeight;
          Break.setBoxBreakFlag(elem, "clone");
          const extentAfter = nc.vertical
            ? elem.offsetWidth
            : elem.offsetHeight;
          if (extentAfter > extentBefore) {
            // Workaround for Chrome box-decoration-break:clone problem
            this.fixClonedBoxDecorationOverflow(elem);
          }
        }
      } else {
        // Before the flag removes the block-end padding and border
        this.saveFragmentedBlockSize(elem, nc, column);
        Break.setBoxBreakFlag(elem, "block-end");
        if (Break.isCloneBoxDecorationBreak(elem)) {
          // Set before measuring the box in adjustFragmentedBlockSize(), as
          // the cloned block-end padding and border stay.
          Break.setBoxBreakFlag(elem, "clone");
        } else {
          Break.removeTextBoxTrim(elem, "end");
        }
        this.adjustFragmentedBlockSize(elem, nc, column);
        if (!blockNestCount++) {
          if (nc !== nodeContext1 && !forcedBreak) {
            const { textAlign } = this.viewport.window.getComputedStyle(elem);
            if (textAlign === "justify" && !isBeforeBlock) {
              // Workaround for the problem that text-align-last:justify is
              // not only effective at the last line of the block but also
              // effective at lines just before child block-level or `<br>`
              // elements.
              const elem2 = this.createChildAnonymousBlockIfNeeded(elem);
              if (elem2) {
                if (elem2 !== elem) {
                  // child anonymous block created
                  Break.setBoxBreakFlags(elem2, [
                    "block-start",
                    "text-start",
                    "block-end",
                    "text-end",
                    "justify",
                  ]);
                } else {
                  Break.setBoxBreakFlag(elem, "text-end");
                  Break.setBoxBreakFlag(elem, "justify");
                }
              } else {
                // text-align-last:justify is not necessary (`<br>` at very last)
                // or not appropriate (e.g. the last `<br>` is in middle of nested inline)
                Break.setBoxBreakFlag(elem, "text-end");
              }
            } else {
              Break.setBoxBreakFlag(elem, "text-end");
            }
          }
        }
        Break.setMarginDiscardFlag(elem, "block-end");
      }
    }
    const container = forcedBreak ? nodeContext : nodeContext.parent;
    if (container && !nodeContext.inline) {
      this.keepClonedBoxesInPage(container, column);
    }
  }

  /**
   * Keep the boxes with `box-decoration-break: clone` in the page when the
   * margin of the content before the break does not fit there. The browser
   * truncates that margin, if at all, only until the end of the layout of the
   * column, when its column breaking is disabled.
   */
  private keepClonedBoxesInPage(
    nodeContext: Vtree.NodeContext,
    column: Layout.Column,
  ): void {
    const boxes: HTMLElement[] = [];
    for (let nc = nodeContext; nc; nc = nc.parent) {
      const elem = nc.viewNode as HTMLElement | null;
      if (
        elem &&
        !nc.inline &&
        // The items of a flex container would shrink
        !nc.display?.includes("flex") &&
        Break.isCloneBoxDecorationBreak(elem)
      ) {
        boxes.unshift(elem);
      }
    }
    const { clientLayout, vertical } = column;
    const dir = column.getBoxDir();
    let end = column.footnoteEdge;
    const contentEnd = end - column.calculateClonedPaddingBorder(nodeContext);
    const lastChild = boxes.at(-1)?.lastElementChild;
    const rects = lastChild
      ? clientLayout.getElementClientRects(lastChild)
      : [];
    if (
      rects.length > 1 ||
      rects.some((rect) => dir * (column.getAfterEdge(rect) - contentEnd) >= 1)
    ) {
      // Not only the margin but the content itself, such as a large image
      return;
    }
    for (const box of boxes) {
      const [rect] = clientLayout.getElementClientRects(box);
      if (!rect || dir * (end - column.getAfterEdge(rect)) >= 1) {
        continue;
      }
      const style = clientLayout.getElementComputedStyle(box);
      const size =
        dir * (end - column.getBeforeEdge(rect)) -
        (style.boxSizing === "border-box"
          ? 0
          : getBlockEdgeSize(style, vertical));
      // Not the logical property, see LayoutHelper.limitMultiColumnBlockSize()
      Base.setCSSProperty(
        box,
        vertical ? "max-width" : "max-height",
        `${size}px`,
      );
      end -=
        dir *
        (parseFloat(style.paddingBlockEnd) +
          parseFloat(style.borderBlockEndWidth));
    }
  }

  private fixClonedBoxDecorationOverflow(elem: HTMLElement): void {
    const computedStyle = this.viewport.window.getComputedStyle(elem);
    const paddingInlineEnd = parseFloat(computedStyle.paddingInlineEnd);
    const borderInlineEndWidth = parseFloat(computedStyle.borderInlineEndWidth);
    const adjust = -(paddingInlineEnd + borderInlineEndWidth);
    if (!isNaN(adjust)) {
      elem.style.marginInlineEnd = `${adjust}px`;
    }
  }

  private createChildAnonymousBlockIfNeeded(
    elem: HTMLElement,
  ): HTMLElement | null {
    const checkForcedLineBreakElem = (elem1: Element): boolean | null => {
      const { display, position, float } =
        this.viewport.window.getComputedStyle(elem1);
      if (elem1.localName === "ruby" || Base.mediaTags[elem1.localName]) {
        return false;
      }
      if (
        elem1.localName === "br" ||
        // `wrap-after: line` (see applyWrapBeforeAfter())
        (elem1.getAttribute("data-viv-wrap-after") === "line" &&
          !Break.getBoxBreakFlags(elem1).includes("inline-end"))
      ) {
        return true;
      }
      if (
        (display === "inline" || display === "contents") &&
        elem1.hasChildNodes()
      ) {
        const lastChild = elem1.lastElementChild;
        const isLastChildAtEnd =
          lastChild &&
          (!lastChild.nextSibling ||
            (lastChild.nextSibling === elem1.lastChild &&
              Vtree.canIgnore(lastChild.nextSibling)));
        for (
          let child = lastChild;
          child;
          child = child.previousElementSibling
        ) {
          const found = checkForcedLineBreakElem(child);
          if (found && child === lastChild && isLastChildAtEnd) {
            return true;
          }
          if (
            found ||
            found === null ||
            child.getAttribute("data-viv-wrap-before") === "line"
          ) {
            // forced line break is found at middle of nested inline
            return null;
          }
        }
        return false;
      }
      if (
        display === "none" ||
        position === "absolute" ||
        position === "fixed" ||
        (float && float !== "none") ||
        elem1.hasAttribute(LayoutHelper.SPECIAL_ATTR)
      ) {
        const prevElem = elem1.previousElementSibling;
        if (
          prevElem &&
          (prevElem.nextSibling === elem1 ||
            (prevElem.nextSibling === elem1.previousSibling &&
              Vtree.canIgnore(prevElem.nextSibling)))
        ) {
          return checkForcedLineBreakElem(prevElem);
        }
        return false;
      }
      if (!display || Display.isInlineLevel(display)) {
        return false;
      }
      return true;
    };

    let forcedBreakElem: Element | null = null;
    // Whether the forced line break is before forcedBreakElem
    // (`wrap-before: line`), not after it
    let breaksBefore = false;
    for (
      let child = elem.lastElementChild;
      child;
      child = child.previousElementSibling
    ) {
      const found = checkForcedLineBreakElem(child);
      if (found) {
        forcedBreakElem = child;
        break;
      }
      if (found === null) {
        // forced line break is found at middle of nested inline
        return null;
      }
      if (child.getAttribute("data-viv-wrap-before") === "line") {
        forcedBreakElem = child;
        breaksBefore = true;
        break;
      }
    }

    if (!forcedBreakElem) {
      // forced line break is not found
      return elem;
    }

    if (
      !breaksBefore &&
      forcedBreakElem === elem.lastElementChild &&
      (!forcedBreakElem.nextSibling ||
        (forcedBreakElem.nextSibling === elem.lastChild &&
          Vtree.canIgnore(forcedBreakElem.nextSibling)))
    ) {
      // forced line break is found at very last
      return null;
    }

    const anonymousBlock = elem.ownerDocument.createElement("span");
    anonymousBlock.className = "viv-anonymous-block";

    for (
      let node: Node | null = breaksBefore
          ? forcedBreakElem
          : forcedBreakElem.nextSibling,
        nextNode: Node | null = null;
      node;
      node = nextNode
    ) {
      nextNode = node.nextSibling;
      anonymousBlock.appendChild(node);
    }
    elem.appendChild(anonymousBlock);
    return anonymousBlock;
  }

  /** @override */
  convertLengthToPx(
    numeric: Css.Numeric,
    viewNode: Node,
    clientLayout: Vtree.ClientLayout,
  ): number | Css.Numeric {
    const num = numeric.num;
    const unit = numeric.unit;
    if (Exprs.isFontRelativeLengthUnit(unit) || /^(ex|cap|ch|ic)$/.test(unit)) {
      let elem: Node | null = viewNode;
      while (elem && elem.nodeType !== 1) {
        elem = elem.parentNode;
      }
      Asserts.assert(elem);
      const style = clientLayout.getElementComputedStyle(elem as Element);
      const fontSize = parseFloat(style["font-size"]);
      const properties: FontProperties = {};
      for (const name of fontMetricProperties) properties[name] = style[name];
      return CssCascade.convertFontRelativeLengthToPx(
        numeric,
        fontSize,
        this.context,
        properties,
      ).num;
    } else {
      const unitSize = this.context.queryUnitSize(unit, false);
      if (unitSize) {
        return num * unitSize;
      } else {
        return numeric;
      }
    }
  }

  /**
   * Returns if two NodePositionStep are equivalent.
   */
  isSameNodePositionStep(
    step1: Vtree.NodePositionStep,
    step2: Vtree.NodePositionStep,
  ): boolean {
    if (step1.shadowContext) {
      if (!step2.shadowContext) {
        return false;
      }
      const elem1 =
        step1.node.nodeType === 1
          ? (step1.node as Element)
          : (step1.node.parentElement as Element);
      const elem2 =
        step2.node.nodeType === 1
          ? (step2.node as Element)
          : (step2.node.parentElement as Element);
      return (
        step1.shadowContext.owner === step2.shadowContext.owner &&
        PseudoElement.getPseudoName(elem1) ===
          PseudoElement.getPseudoName(elem2)
      );
    } else {
      return step1.node === step2.node;
    }
  }

  /** @override */
  isSameNodePosition(
    nodePosition1: Vtree.NodePosition,
    nodePosition2: Vtree.NodePosition,
  ): boolean {
    return (
      nodePosition1.offsetInNode === nodePosition2.offsetInNode &&
      nodePosition1.processedOffset === nodePosition2.processedOffset &&
      nodePosition1.after == nodePosition2.after &&
      nodePosition1.steps.length === nodePosition2.steps.length &&
      nodePosition1.steps.every((step1, i) => {
        const step2 = nodePosition2.steps[i];
        return this.isSameNodePositionStep(step1, step2);
      })
    );
  }
}

export const propertiesNotPassedToDOM = {
  "bookmark-label": true,
  "bookmark-level": true,
  "bookmark-state": true,
  "float-min-wrap-block": true,
  "float-reference": true,
  "flow-into": true,
  "flow-linger": true,
  "flow-options": true,
  "flow-priority": true,
  "footnote-display": true,
  "footnote-policy": true,
  "margin-break": true,
  page: true,
  "white-space-trim": true,
  "--viv-unblockified-display": true,
};

/**
 * Inherited properties that UA stylesheets set with rules matching the lang
 * and dir attributes (e.g. `[lang|=ja] { text-emphasis-position: over right }`
 * and `[lang|=ja] { text-underline-position: right }` from the css-text-decor-4
 * default stylesheet, and the dir-attribute-to-direction mapping in HTML
 * rendering). These attributes are copied from the source root element to its
 * view element, so these properties must also be set on the root's view
 * element when the root's inherited properties are moved to the page box
 * (Issue #568), or the UA value would win over the author's value for all
 * content (Issue #2167). Other inherited properties must not be set on the
 * root's view element: parent-relative values (e.g. `font-size: larger`)
 * declared on both nested elements would be resolved twice and compound.
 */
export const uaLangDirInheritedProps: { [key: string]: boolean } = {
  "text-emphasis-position": true,
  "text-underline-position": true,
  direction: true,
};

const TABLE_ROW_IN_GROUP_SELECTOR =
  "[style*='-group;'] > [style*='display: table-row;']";

export class DefaultClientLayout implements Vtree.ClientLayout {
  /** Whether the browser misplaces table rows; null if it is not known yet */
  private static misplacesTableRows: boolean | null =
    Base.browserType === "webkit" ? null : false;

  layoutBox: Element;
  window: Window;
  pixelRatio: number;
  scaleRatio: number;
  layoutUnitPerPixel: number;

  constructor(viewport: Viewport) {
    this.layoutBox = viewport.layoutBox;
    this.window = viewport.window;
    this.pixelRatio = viewport.pixelRatio;
    this.scaleRatio = viewport.scaleRatio;
    this.layoutUnitPerPixel = viewport.layoutUnitPerPixel;
  }

  private subtractOffsets(
    rect: Vtree.ClientRect,
    originRect: { left: number; top: number },
  ): Vtree.ClientRect {
    const viewportLeft = originRect.left;
    const viewportTop = originRect.top;
    return {
      left: rect.left - viewportLeft,
      top: rect.top - viewportTop,
      right: rect.right - viewportLeft,
      bottom: rect.bottom - viewportTop,
      width: rect.width,
      height: rect.height,
    } as Vtree.ClientRect;
  }

  /**
   * The offset of the layout box to subtract from the client rects of the node.
   *
   * In `vertical-rl` tables, WebKit returns wrong client rects for the rows and
   * their content: they are off by the difference between the block sizes of
   * the table and the row group, e.g. if there is a table header. The rows are
   * displayed at the right position. (Issue #2893)
   */
  private getOriginRect(node: Node): { left: number; top: number } {
    const { left, top } = this.layoutBox.getBoundingClientRect();
    let tableRowOffset = 0;
    if (DefaultClientLayout.misplacesTableRows !== false) {
      const element =
        node.nodeType === 1 ? (node as Element) : node.parentElement;
      let row = element?.closest(TABLE_ROW_IN_GROUP_SELECTOR);
      while (row) {
        const rowGroup = row.parentElement;
        const table = rowGroup.parentElement;
        if (
          this.getElementComputedStyle(table).writingMode === "vertical-rl" &&
          (DefaultClientLayout.misplacesTableRows ??=
            this.checkMisplacedTableRows())
        ) {
          // The sum for the case that the table is divided into columns
          const [tableSize, rowGroupSize] = [table, rowGroup].map((e) =>
            Array.from(e.getClientRects()).reduce((sum, r) => sum + r.width, 0),
          );
          tableRowOffset += tableSize - rowGroupSize;
        }
        row = table.closest(TABLE_ROW_IN_GROUP_SELECTOR);
      }
    }
    return { left: left + tableRowOffset, top };
  }

  private checkMisplacedTableRows(): boolean {
    const table = this.layoutBox.ownerDocument.createElement("table");
    table.style.cssText = "position: absolute; writing-mode: vertical-rl;";
    table.innerHTML =
      "<tbody><tr><td>0</td></tr></tbody><tbody><tr><td>0</td></tr></tbody>";
    this.layoutBox.appendChild(table);
    const rowGroup = table.firstElementChild;
    const misplaced =
      rowGroup.firstElementChild.getBoundingClientRect().right >
      rowGroup.getBoundingClientRect().right + 1;
    table.remove();
    return misplaced;
  }

  /** @override */
  getRangeClientRects(range: Range): Vtree.ClientRect[] {
    const container = range.commonAncestorContainer;
    const rects = LayoutHelper.moveRectsInOverflowColumns(
      container.nodeType === 1
        ? (container as Element)
        : container.parentElement,
      Array.from(range.getClientRects()),
    );
    const originRect = this.getOriginRect(container);
    return rects.map((rect) => this.subtractOffsets(rect, originRect));
  }

  /** @override */
  getElementClientRect(element: Element): Vtree.ClientRect {
    const htmlElement = element as HTMLElement;
    const rect = htmlElement.getBoundingClientRect() as Vtree.ClientRect;
    if (
      rect.left === 0 &&
      rect.top === 0 &&
      rect.right === 0 &&
      rect.bottom === 0
    ) {
      // getBoundingClientRect() returns 0,0,0,0 for WBR element (Chrome)
      // (Fix for issue #802)
      return rect;
    }
    const originRect = this.getOriginRect(element);
    return this.subtractOffsets(
      LayoutHelper.getClientRectInLimitedMultiColumn(element) ?? rect,
      originRect,
    );
  }

  /**
   * @param element element to measure
   * @return the client rects of the element's own boxes relative to the layout
   *     box, i.e. its border box fragments, without the rects of its contents
   * @override
   */
  getElementClientRects(element: Element): Vtree.ClientRect[] {
    const rects = LayoutHelper.moveRectsInOverflowColumns(
      element.parentElement,
      Array.from(element.getClientRects()),
      element,
    );
    const originRect = this.getOriginRect(element);
    return rects.map((rect) => this.subtractOffsets(rect, originRect));
  }

  /** @override */
  getElementComputedStyle(element: Element): CSSStyleDeclaration {
    return this.window.getComputedStyle(element, null);
  }

  /**
   * Adjust length value with rendering precision.
   * @param value Length value to adjust
   * @return Adjusted length value
   * @override
   */
  adjustLengthValue(value: number): number {
    return this.layoutUnitPerPixel
      ? Math.floor(value * this.layoutUnitPerPixel) / this.layoutUnitPerPixel
      : value;
  }
}

export class Viewport {
  document: Document;
  root: HTMLElement;
  private outerZoomBox: HTMLElement;
  contentContainer: HTMLElement;
  layoutBox: HTMLElement;
  width: number;
  height: number;
  scaleRatio: number = 1;
  layoutUnitPerPixel: number = 64;
  layoutUnitAdj: number = 0;

  constructor(
    public readonly window: Window,
    public readonly fontSize: number,
    public readonly pixelRatio: number,
    opt_root?: HTMLElement,
    opt_width?: number,
    opt_height?: number,
  ) {
    this.document = window.document;
    this.root = opt_root || this.document.body;

    if (this.root.hasAttribute("data-vivliostyle-toc-box")) {
      // TOC viewport does not need zoom box and layout box.
      this.outerZoomBox = this.contentContainer = this.layoutBox = this.root;
      this.width = opt_width || this.root.clientWidth;
      this.height = opt_height || this.root.clientHeight;
      return;
    }

    let outerZoomBox = this.root.firstElementChild as HTMLElement;
    if (!outerZoomBox) {
      outerZoomBox = this.document.createElement("div");
      outerZoomBox.setAttribute("data-vivliostyle-outer-zoom-box", "true");
      outerZoomBox.role = "presentation";
      this.root.appendChild(outerZoomBox);
    }
    let contentContainer = outerZoomBox.firstElementChild as HTMLElement;
    if (!contentContainer) {
      contentContainer = this.document.createElement("div");
      contentContainer.setAttribute(
        "data-vivliostyle-spread-container",
        "true",
      );
      contentContainer.role = "presentation";
      outerZoomBox.appendChild(contentContainer);
    }

    if (pixelRatio > 0 && CSS.supports("zoom", "8")) {
      // Emulate high pixel ratio using zoom and transform:scale().
      // Workaround for issue #419 (minimum border width too thick)
      // and #1076 (layout depends on device pixel ratio).
      //
      // CSS variables --viv-outputPixelRatio, --viv-devicePixelRatio,
      // and --viv-outputScale are used in zoom and transform property values
      // to emulate high pixel ratio output.
      // (see VivliostyleViewportCss in assets.ts)
      Base.setCSSProperty(this.root, "--viv-outputPixelRatio", `${pixelRatio}`);
      Base.setCSSProperty(
        this.root,
        "--viv-devicePixelRatio",
        `${window.devicePixelRatio}`,
      );

      this.scaleRatio = pixelRatio / window.devicePixelRatio;
    }

    // Determine layout unit per CSS pixel and adjustment value needed for
    // accurate layout of text and line boxes to avoid rounding issues
    // based on browser type. (Issue #1590)
    switch (Base.browserType) {
      case "chromium":
        this.layoutUnitPerPixel =
          64 * (this.pixelRatio || window.devicePixelRatio);
        this.layoutUnitAdj = 1 / this.layoutUnitPerPixel;
        break;
      case "firefox":
        this.layoutUnitPerPixel = 60;
        this.layoutUnitAdj = 1 / this.layoutUnitPerPixel;
        break;
      case "webkit":
      default:
        // WebKit uses 1/64 px layout unit, but it seems to floor
        // the position values instead of rounding them,
        // so text overflow does not occur without adjustment.
        this.layoutUnitPerPixel = 64;
        this.layoutUnitAdj = 0;
    }
    if (this.layoutUnitAdj) {
      Base.setCSSProperty(
        this.root,
        "--viv-layoutUnitAdj",
        `${this.layoutUnitAdj}px`,
      );
    }

    let layoutBox = outerZoomBox.nextElementSibling as HTMLElement;
    if (!layoutBox) {
      layoutBox = this.document.createElement("div");
      layoutBox.setAttribute("data-vivliostyle-layout-box", "true");
      layoutBox.role = "presentation";
      this.root.appendChild(layoutBox);
    }
    this.outerZoomBox = outerZoomBox;
    this.contentContainer = contentContainer;
    this.layoutBox = layoutBox;
    this.width =
      opt_width ||
      parseFloat(window.getComputedStyle(this.root).width) ||
      this.root.offsetWidth ||
      window.innerWidth;
    this.height =
      opt_height ||
      parseFloat(window.getComputedStyle(this.root).height) ||
      this.root.offsetHeight ||
      window.innerHeight;

    // Use the fallbackPageSize if window size is 0 or browser is in headless mode.
    const fallbackPageSize = {
      // compromise between A4 (210mm 297mm) and letter (8.5in 11in)
      width: 794, // 210mm (8.27in)
      height: 1056, // 279.4mm (11in)
    };
    const isHeadlessBrowser =
      (!window.outerWidth && !window.outerHeight) ||
      /Headless/.test(navigator.userAgent) ||
      (navigator.webdriver &&
        window.innerWidth === 800 &&
        window.innerHeight === 600);

    if (!this.width || (!opt_width && isHeadlessBrowser)) {
      this.width = fallbackPageSize.width;
    }
    if (!this.height || (!opt_height && isHeadlessBrowser)) {
      this.height = fallbackPageSize.height;
    }
  }

  /**
   * Reset zoom.
   */
  resetZoom() {
    Base.setCSSProperty(this.outerZoomBox, "width", "");
    Base.setCSSProperty(this.outerZoomBox, "height", "");
    Base.setCSSProperty(this.contentContainer, "width", "");
    Base.setCSSProperty(this.contentContainer, "height", "");
    Base.setCSSProperty(this.contentContainer, "transform", "");
  }

  /**
   * Zoom viewport.
   * @param width Overall width of contents before scaling (px)
   * @param height Overall height of contents before scaling (px)
   * @param scale Factor to which the viewport will be scaled.
   */
  zoom(width: number, height: number, scale: number) {
    Base.setCSSProperty(this.root, "--viv-outputScale", `${scale}`);
    Base.setCSSProperty(this.outerZoomBox, "width", `${width * scale}px`);
    Base.setCSSProperty(this.outerZoomBox, "height", `${height * scale}px`);
    Base.setCSSProperty(this.contentContainer, "width", `${width}px`);
    Base.setCSSProperty(this.contentContainer, "height", `${height}px`);
  }

  /**
   * Remove all pages inside the viewport.
   */
  clear() {
    const root = this.root;
    while (root.lastChild) {
      root.removeChild(root.lastChild);
    }
  }
}

/**
 * Recursively walk a CSS value tree and push image-load fetchers for any
 * URL values found. Used to preload images referenced by background-image,
 * border-image-source, filter, etc.
 */
export function addImageFetchersToPage(val: Css.Val, page: Vtree.Page): void {
  if (val instanceof Css.CommaList) {
    for (const v of val.values) {
      addImageFetchersToPage(v, page);
    }
  } else if (val instanceof Css.URL) {
    const url = Base.resolveWptResourceURL(val.url);
    page.fetchers.push(Net.loadElement(new Image(), url));
  } else if (val instanceof Css.Func) {
    for (const v of val.values) {
      addImageFetchersToPage(v, page);
    }
  } else if (val instanceof Css.SpaceList) {
    for (const v of val.values) {
      addImageFetchersToPage(v, page);
    }
  }
}

/**
 * The inline style declaration of an element, or null when it has none.
 */
function getInlineStyle(element: Element | null): CSSStyleDeclaration | null {
  return element ? ((element as HTMLElement).style ?? null) : null;
}

/**
 * The length in front of the layout unit adjustment of a serialized
 * `calc(<length>px - var(--viv-layoutUnitAdj))`, or null when the value does
 * not have that form. (Issue #2174 follow-up)
 */
function parseLayoutUnitAdjustedValue(val: string): number | null {
  const match =
    /^calc\(\s*(-?\d*\.?\d+(?:e[-+]?\d+)?)px\s*-\s*var\(--viv-layoutUnitAdj\)/i.exec(
      val.trim(),
    );
  if (!match) {
    return null;
  }
  const parsed = parseFloat(match[1]);
  return isNaN(parsed) ? null : parsed;
}
