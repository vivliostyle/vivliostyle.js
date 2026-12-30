/**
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
 * @fileoverview LayoutHelper - Helper functions of Layout.
 */
import * as Base from "./base";
import * as CssLogicalUtil from "./css-logical-util";
import * as Display from "./display";
import * as RangeClientRects from "./range-client-rects";
import * as RubyEmphasis from "./ruby-emphasis";
import * as TextCombineUpright from "./text-combine-upright";
import * as VtreeImpl from "./vtree";
import { Layout, Vtree } from "./types";

/**
 * A large gap value used to separate columns when using the browser's
 * multi-column feature for page/column breaking.
 * This value should be significantly larger than any objects in the layout
 * to prevent overlapping content between columns, but not too large to cause
 * problems with browser rendering limits.
 */
const BIG_GAP = 100000;

/**
 * Enable page/column breaking using the browser's multi-column feature.
 * This function sets CSS properties on the column element to create a
 * single-column (column-count: 1) that splits into multiple columns
 * when content overflows the column's size. The large column gap
 * (column-gap) ensures that the browser creates new columns
 * apart from the original column position, and it helps determine
 * page/column breaking positions in our layout processing.
 */
export function setBrowserColumnBreaking(column: Vtree.Container): void {
  const style = column.element.style;
  style.columnGap = `${BIG_GAP - (column.vertical ? column.height : column.width)}px`;
  style.columnFill = "auto";
  style.columnCount = "1";
  // Workaround for Safari/WebKit(< 26.2) bug (column-count: 1 should create a multi-column container)
  // https://bugs.webkit.org/show_bug.cgi?id=299836
  style.columnWidth = "0";
}

/**
 * Disable the browser's multi-column feature for page/column breaking.
 * This function resets the CSS properties set by `setBrowserColumnBreaking`.
 */
export function unsetBrowserColumnBreaking(
  columnOrElement: Vtree.Container | HTMLElement,
): void {
  const columnElement =
    "element" in columnOrElement ? columnOrElement.element : columnOrElement;
  const style = columnElement.style;
  style.columnWidth = "";
  style.columnCount = "";
  style.columnGap = "";
  style.columnFill = "";
}

/**
 * Disable the browser's multi-column feature at the end of the layout of a
 * column, and keep the block-size of the multi-column boxes in it that the end
 * of the column limited. Otherwise, the browser would not divide a box with
 * `break-inside: avoid` among their columns any more, and the box would extend
 * beyond the page. (Issue #2435)
 */
export function finishBrowserColumnBreaking(column: Layout.Column): void {
  const boxes = Array.from(
    column.element.querySelectorAll<HTMLElement>('[style*="column-"]'),
  )
    .filter(
      (element) =>
        hasNonRootMultiColumnStyle(element) &&
        !findAncestorNonRootMultiColumn(element.parentElement),
    )
    .map((element) => {
      if (element.style.maxBlockSize) {
        // The block-end border and padding may have been removed.
        limitMultiColumnBlockSize(element, column);
      }
      const computedStyle =
        column.clientLayout.getElementComputedStyle(element);
      return {
        element,
        computedStyle,
        size: parseFloat(computedStyle.blockSize),
      };
    });
  unsetBrowserColumnBreaking(column);
  for (const { element, computedStyle, size } of boxes) {
    const { style } = element;
    const limited = parseFloat(style.maxBlockSize) < size + 1;
    style.maxBlockSize = "";
    if (limited) {
      // WebKit would add an empty column for the margin past the page end.
      let node = element.lastChild;
      while (node) {
        const whitespace = VtreeImpl.whitespaceFromPropertyValue(
          column.clientLayout.getElementComputedStyle(node.parentElement)
            .whiteSpace,
        );
        if (VtreeImpl.canIgnore(node, whitespace)) {
          node = node.previousSibling;
        } else {
          (node as HTMLElement).style?.setProperty("margin-block-end", "0");
          node = node.lastChild;
        }
      }
    }
    // Without the limit, WebKit can balance the columns differently, even if
    // the size is not different at this point.
    if (limited || parseFloat(computedStyle.blockSize) > size + 1) {
      // Not `block-size`, which would enable percentage heights in the box, and
      // not the logical property, see limitMultiColumnBlockSize().
      Base.setCSSProperty(
        element,
        CssLogicalUtil.isVertical(computedStyle.writingMode)
          ? "max-width"
          : "max-height",
        `${size + 1 / column.clientLayout.layoutUnitPerPixel}px`,
      );
    }
  }
}

/**
 * Check if the browser's multi-column feature is being used for page/column breaking.
 */
export function isUsingBrowserColumnBreaking(column: Vtree.Container): boolean {
  return column.element.style.columnCount === "1";
}

/**
 * Mark the column as a root column for Vivliostyle layout processing.
 */
export function setAsRootColumn(column: Vtree.Container): void {
  column.element.setAttribute("data-vivliostyle-column", "true");
}

/**
 * Check if the client rectangle of an element or range is located
 * in a column beyond the current one due to the browser's column breaking.
 *
 * @param rect - The client rectangle to check.
 * @param writingMode - Writing mode; legacy booleans select vertical-rl or horizontal-tb.
 * @return the number of columns the end edge of the rectangle is after the current column.
 */
export function checkIfBeyondColumnBreaks(
  rect: Vtree.ClientRect,
  writingMode: boolean | string,
): number {
  const vertical =
    typeof writingMode === "boolean"
      ? writingMode
      : CssLogicalUtil.isVertical(writingMode);

  const distance = vertical
    ? Math.max(Math.abs(rect.top), Math.abs(rect.bottom))
    : Math.max(Math.abs(rect.left), Math.abs(rect.right));
  return Math.round(distance / BIG_GAP);
}

/**
 * Whether the node is in a table whose start the browser moved to a later
 * column, i.e. beyond the column breaks of the column being laid out.
 */
export function isInTableMovedToLaterColumn(
  node: Node | null,
  clientLayout: Vtree.ClientLayout,
  writingMode: boolean | string,
): boolean {
  for (
    let element =
      node?.nodeType === 1 ? (node as Element) : node?.parentElement;
    element;
    element = element.parentElement
  ) {
    const display = clientLayout.getElementComputedStyle(element).display;
    if (display === "table" || display === "inline-table") {
      const rect = clientLayout.getElementClientRects(element)[0];
      return !!rect && checkIfBeyondColumnBreaks(rect, writingMode) > 0;
    }
  }
  return false;
}

/**
 * Adjust the client rectangle of an element or range to account for
 * the browser's column breaking.
 * This function modifies the rectangle's coordinates to ensure that
 * if the rectangle is located in a column beyond the current one,
 * its position in the block-progression direction is moved accordingly
 * so that overflow checks can be performed based solely on the
 * block-progression position.
 *
 * @param rect - The client rectangle to check.
 * @param writingMode - Writing mode; legacy booleans select vertical-rl or horizontal-tb.
 * @return the number of columns the start edge of the rectangle is after the current column.
 */
export function adjustRectForColumnBreaking(
  rect: Vtree.ClientRect,
  writingMode: boolean | string,
): number {
  const vertical =
    typeof writingMode === "boolean"
      ? writingMode
      : CssLogicalUtil.isVertical(writingMode);
  const blockReversed =
    typeof writingMode === "boolean"
      ? writingMode
      : CssLogicalUtil.isBlockReversed(writingMode);

  const columnOverEnd = checkIfBeyondColumnBreaks(rect, writingMode);
  if (columnOverEnd === 0) {
    return 0;
  }
  const distanceStart = vertical
    ? Math.min(Math.abs(rect.top), Math.abs(rect.bottom))
    : Math.min(Math.abs(rect.left), Math.abs(rect.right));
  const columnOverStart = Math.round(distanceStart / BIG_GAP);
  const shiftStart = columnOverStart * BIG_GAP;
  let shiftEnd = columnOverEnd * BIG_GAP;
  if (vertical) {
    const inlineSign = rect.top < -BIG_GAP / 2 ? -1 : 1;
    if (inlineSign < 0) {
      rect.bottom += shiftStart;
      rect.top += shiftEnd;
    } else {
      rect.top -= shiftStart;
      rect.bottom -= shiftEnd;
    }
    if (rect.bottom < rect.top) {
      if (inlineSign < 0) rect.top -= BIG_GAP;
      else rect.bottom += BIG_GAP;
    }
    if (blockReversed) {
      rect.right -= shiftStart;
      rect.left -= shiftEnd;
    } else {
      rect.left += shiftStart;
      rect.right += shiftEnd;
    }
  } else if (rect.left < -BIG_GAP / 2) {
    // columns are right to left
    rect.right += shiftStart;
    rect.left += shiftEnd;
    if (rect.left > rect.right) {
      rect.left -= BIG_GAP;
    }
    rect.top += shiftStart;
    rect.bottom += shiftEnd;
  } else {
    // columns are left to right
    rect.left -= shiftStart;
    rect.right -= shiftEnd;
    if (rect.right < rect.left) {
      rect.right += BIG_GAP;
    }
    rect.top += shiftStart;
    rect.bottom += shiftEnd;
  }
  rect.width = rect.right - rect.left;
  rect.height = rect.bottom - rect.top;

  return columnOverStart;
}

/**
 * Check if a block-end edge, measured with adjustRectForColumnBreaking(), is
 * in a later column than the current one due to the browser's column breaking.
 */
export function isEdgeInLaterColumn(
  edge: number,
  column: Layout.Column,
): boolean {
  return column.getBoxDir() * (edge - column.afterEdge) > BIG_GAP / 2;
}

/**
 * @return true if the block size of the element does not depend on its content
 */
export function hasSpecifiedBlockSize(
  { style }: HTMLElement,
  vertical: boolean,
): boolean {
  const [size, maxSize] = vertical
    ? [style.width, style.maxWidth]
    : [style.height, style.maxHeight];
  return (!!size && size !== "auto") || (!!maxSize && maxSize !== "none");
}

/**
 * @return true if the box clips its content in the block direction, and the
 *     content cannot be reached by scrolling
 */
export function clipsBlockOverflow(
  { display, overflowX, overflowY, contain }: CSSStyleDeclaration,
  vertical: boolean,
): boolean {
  const overflow = vertical ? overflowX : overflowY;
  return (
    !/^(inline|contents)$/.test(display) &&
    (/^(hidden|clip)$/.test(overflow) ||
      (overflow === "visible" && /paint|content|strict/.test(contain)))
  );
}

/**
 * @return true if the block size of the element does not depend on its content,
 *     and the content is visible outside it
 */
export function canContentExceedBlockSize(
  element: HTMLElement,
  vertical: boolean,
  clientLayout: Vtree.ClientLayout,
): boolean {
  return (
    hasSpecifiedBlockSize(element, vertical) &&
    clientLayout.getElementComputedStyle(element).overflow === "visible"
  );
}

/**
 * Adjust multiple client rectangles for column breaking.
 */
export function adjustRectsForColumnBreaking(
  rects: Vtree.ClientRect[],
  writingMode: boolean | string,
): void {
  for (let i = 0; i < rects.length; i++) {
    adjustRectForColumnBreaking(rects[i], writingMode);
  }
}

/**
 * Adjust the block-direction size of the client rectangles of a text run to
 * the height of the line box the text is on.
 *
 * Browsers return the font's ascent + descent for the client rects of a text
 * range, regardless of the line-height. When the line-height is smaller than
 * that (e.g. `line-height: 1` with a font whose ascent + descent is 1.16em),
 * the last line of a fragmentainer (page or column) sticks out of the page
 * area even though its line box fits, and the line is pushed to the next
 * page/column. Correct this by measuring line positions and character edges
 * with the line box instead of the glyph box. (Issue #2163)
 *
 * A text run's glyph box and its line box share the same block-direction
 * center (the half-leading is distributed above and below the glyph box), so
 * the line box is obtained by resizing the glyph box symmetrically around its
 * center to the line box height, which is the largest line-height among the
 * inline boxes containing the text and the strut of the block container (see
 * `getLineBoxHeight()`). Using only the line-height of the element that
 * contains the text would shrink the rects below the line box when an ancestor
 * inline box or the block container has a larger line-height, which makes the
 * line fit although its line box overflows the fragmentainer. If the line box
 * height cannot be determined, the rects are left unchanged (see
 * `getLineBoxHeight()`).
 *
 * Note that this must be applied only to the rects of a single text run: the
 * rects of replaced elements and inline-level boxes (e.g. inline-block) are
 * their own boxes and are not affected by line-height.
 *
 * The computed line-height and the client rects are in the same coordinate
 * space, so no conversion of the line-height is needed: the layout box is
 * laid out at scale 1 (the high pixel ratio emulation cancels the `zoom` of
 * the layout box with an inverse `transform: scale()`, and the output scale
 * of the viewer only affects the display after layout). Other layout code
 * also compares computed lengths (e.g. margins) with measured rects directly.
 */
export function adjustTextRectsForLineHeight(
  rects: Vtree.ClientRect[],
  element: Element | null,
  clientLayout: Vtree.ClientLayout,
  writingMode: boolean | string,
): void {
  const vertical =
    typeof writingMode === "boolean"
      ? writingMode
      : CssLogicalUtil.isVertical(writingMode);

  if (!element || !rects.length) {
    return;
  }
  const lineHeight = getLineBoxHeight(element, clientLayout);
  // `getLineBoxHeight()` returns 0 when the line box height cannot be
  // determined (e.g. when a containing box has `line-height: normal`). The
  // rects must then be left unchanged: the used value of `normal` is derived
  // from the font metrics of the box and may be larger than the numeric
  // line-heights of the other boxes, so resizing the rects would shrink them
  // below the line box.
  if (!(lineHeight > 0)) {
    return;
  }
  for (const rect of rects) {
    if (vertical) {
      if (!(rect.width > lineHeight)) {
        continue;
      }
      const center = (rect.left + rect.right) / 2;
      rect.left = center - lineHeight / 2;
      rect.right = center + lineHeight / 2;
      rect.width = lineHeight;
    } else {
      if (!(rect.height > lineHeight)) {
        continue;
      }
      const center = (rect.top + rect.bottom) / 2;
      rect.top = center - lineHeight / 2;
      rect.bottom = center + lineHeight / 2;
      rect.height = lineHeight;
    }
  }
}

/**
 * Whether the view element is a replaced element, including one replaced by an
 * image in the `content` property (e.g. a link).
 */
export function isMediaElement(element: Element): boolean {
  return (
    !!Base.mediaTags[element.localName] ||
    element.hasAttribute("data-viv-content-image")
  );
}

/**
 * Ordinary inline elements also expose font-sized client rects, even without
 * padding or borders. Normalize those just like text, but retain decorated
 * border boxes and atomic/replaced elements, whose extents must still fit.
 */
export function adjustInlineRectsForLineHeight(
  rects: Vtree.ClientRect[],
  element: Element,
  clientLayout: Vtree.ClientLayout,
  writingMode: boolean | string,
): void {
  const vertical =
    typeof writingMode === "boolean"
      ? writingMode
      : CssLogicalUtil.isVertical(writingMode);

  RubyEmphasis.adjustRubyEndRects(rects, element, writingMode);
  if (isMediaElement(element) || /^r(uby|[bt]c?)$/.test(element.localName)) {
    return;
  }
  const style = clientLayout.getElementComputedStyle(element);
  if (style.display !== "inline") {
    return;
  }
  const decorations = vertical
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
  if (decorations.some((value) => parseFloat(value) > 0)) {
    return;
  }
  adjustTextRectsForLineHeight(rects, element, clientLayout, vertical);
}

/**
 * Get the height of the line box the text in the given element is on: the
 * largest computed line-height among the inline boxes that contain the text
 * and the strut of the block container, i.e. the line-height of the nearest
 * ancestor that is not an inline box. Elements with `display: contents`
 * generate no box, so they do not contribute: the walk continues with their
 * ancestors, whose boxes contain the text.
 *
 * Returns 0 if the height cannot be determined, i.e. when one of those boxes
 * has a non-numeric line-height (e.g. `normal`): the used value is derived
 * from the font metrics of the box and may be larger than the numeric
 * line-heights of the other boxes.
 */
function getLineBoxHeight(
  element: Element,
  clientLayout: Vtree.ClientLayout,
): number {
  let lineHeight = 0;
  for (let el: Element | null = element; el; el = el.parentElement) {
    const style = clientLayout.getElementComputedStyle(el);
    if (style.display === "contents") {
      // `display: contents` generates no box: its line-height does not
      // contribute to the line box, so the walk continues with its ancestors.
      continue;
    }
    const value = parseFloat(style.lineHeight);
    if (!(value >= 0)) {
      // Non-numeric (e.g. `normal`): the line box height is unknown.
      return 0;
    }
    if (value > lineHeight) {
      lineHeight = value;
    }
    if (style.display !== "inline") {
      // The block container (or the atomic inline-level box, e.g.
      // inline-block or ruby text) provides the strut of the line box, and
      // the boxes outside it are on other lines.
      break;
    }
  }
  return lineHeight;
}

/**
 * Get the client rectangle of an element, adjusted for column breaking.
 */
export function getElementClientRectAdjusted(
  clientLayout: Vtree.ClientLayout,
  element: Element,
  writingMode: boolean | string,
): Vtree.ClientRect {
  const rect = clientLayout.getElementClientRect(element);
  const columnOver = adjustRectForColumnBreaking(rect, writingMode);

  if (columnOver > 0) {
    let style = clientLayout.getElementComputedStyle(element);
    if (
      style.display.startsWith("table") &&
      !findAncestorNonRootMultiColumn(element)
    ) {
      // For now, browser's column breaking for tables does not work well,
      // so we disable it and use our own fragmentation logic for tables
      // unless the table is inside a non-root multi-column element, which
      // requires the browser's column breaking.
      //
      // Firefox bug: Tables do not break (fragment) in CSS Multi-column Layout
      //   https://bugzilla.mozilla.org/show_bug.cgi?id=888257
      //
      // Chromium also has a bug on table fragmentation:
      //   https://issues.chromium.org/issues/458852795

      const columnElem = element.closest(
        "[data-vivliostyle-column]",
      ) as HTMLElement;
      if (columnElem) {
        unsetBrowserColumnBreaking(columnElem);

        const rect2 = clientLayout.getElementClientRect(element);
        return rect2;
      }
    }
  }
  return rect;
}

/**
 * The edge of a break before a block-level box that the browser's column
 * breaking has moved to a later column as a whole: a monolithic box that does
 * not fit in the rest of the column, including one that starts exactly at
 * the end of the column. The client rect of such a box is in that column, so
 * its block-start edge is measured as overflowing, while the break before it
 * leaves only the preceding content in the column. Returns the block-end edge
 * of the preceding in-flow block-level sibling, where the box would start in
 * the column, or NaN when the box is in the current column or there is no
 * such sibling (e.g., the box is the first child, or text, an inline-level
 * box, whose line box is not measured here, or an element without a box of
 * its own, such as `display: contents`, comes before it). (Issue #2298)
 */
export function calculateEdgeBeforeBoxInLaterColumn(
  element: Element | null,
  clientLayout: Vtree.ClientLayout,
  writingMode: boolean | string,
): number {
  if (
    element?.nodeType !== 1 ||
    adjustRectForColumnBreaking(
      clientLayout.getElementClientRect(element),
      writingMode,
    ) === 0
  ) {
    return NaN;
  }
  const whitespace = element.parentElement
    ? VtreeImpl.whitespaceFromPropertyValue(
        clientLayout.getElementComputedStyle(element.parentElement).whiteSpace,
      )
    : null;
  let prev = element.previousSibling;
  while (prev && !(prev.nodeType === 1 && !isOutOfFlow(prev))) {
    if (prev.nodeType === 3 && !VtreeImpl.canIgnore(prev, whitespace)) {
      // Text before the box, including a no-break space or white space
      // preserved by `white-space`, which is on a line.
      return NaN;
    }
    prev = prev.previousSibling;
  }
  if (
    !prev ||
    // Not an inline-level box, nor an element without a box of its own
    // (`display: contents`), whose client rect does not give the edge.
    !Display.isBlockLevel(
      clientLayout.getElementComputedStyle(prev as Element).display,
    )
  ) {
    return NaN;
  }
  const rect = getElementClientRectAdjusted(
    clientLayout,
    prev as Element,
    writingMode,
  );
  const vertical =
    typeof writingMode === "boolean"
      ? writingMode
      : CssLogicalUtil.isVertical(writingMode);
  const blockReversed =
    typeof writingMode === "boolean"
      ? writingMode
      : CssLogicalUtil.isBlockReversed(writingMode);
  return vertical ? (blockReversed ? rect.left : rect.right) : rect.bottom;
}

/**
 * Clear forced column breaks between two nodes.
 * This is used to prevent unnecessary blank pages.
 */
export function clearForcedColumnBreaks(prevNode: Node, currNode: Node): void {
  if (prevNode.nodeType === 1) {
    const elem = prevNode as HTMLElement;
    if (elem.style?.breakAfter === "column") {
      elem.style.breakAfter = "";
    }
  }
  if (currNode.nodeType === 1) {
    const elem = currNode as HTMLElement;
    if (elem.style?.breakBefore === "column") {
      elem.style.breakBefore = "";
    }
  }
}

/**
 * Check if an element has non-root multi-column styles (column-count or
 * column-width) set on its inline style.
 *
 * NOTE: Do not use `instanceof HTMLElement` for the check because it does
 * not work when the node is inside an iframe. (Issue #1000)
 */
export function hasNonRootMultiColumnStyle(element: Element): boolean {
  const style = (element as HTMLElement).style;
  if (!style) return false;
  return (
    !isNaN(parseFloat(style.columnCount)) ||
    !isNaN(parseFloat(style.columnWidth))
  );
}

/**
 * Check if the given element or any of its descendants establishes a
 * non-root multi-column layout (via inline style).
 */
export function containsNonRootMultiColumn(element: Element): boolean {
  if (
    !element.hasAttribute("data-vivliostyle-column") &&
    hasNonRootMultiColumnStyle(element)
  ) {
    return true;
  }
  for (const descendant of element.querySelectorAll("*")) {
    if (
      !descendant.hasAttribute("data-vivliostyle-column") &&
      hasNonRootMultiColumnStyle(descendant)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Find the nearest ancestor element that establishes a multi-column
 * layout but is not the root column element.
 */
export function findAncestorNonRootMultiColumn(node: Node): Element | null {
  for (
    let elem = node.nodeType === 1 ? (node as Element) : node.parentElement;
    elem;
    elem = elem.parentElement
  ) {
    const style = (elem as HTMLElement).style;
    if (!style) {
      break;
    }
    if (elem.hasAttribute("data-vivliostyle-column")) {
      // This is the root column element.
      break;
    }
    if (hasNonRootMultiColumnStyle(elem as HTMLElement)) {
      return elem;
    }
    if (style.position === "absolute") {
      break;
    }
  }
  return null;
}

function getBorderAndPadding(
  style: CSSStyleDeclaration,
  axis: "Block" | "Inline",
  side: "Start" | "End",
): number {
  return (
    parseFloat(style[`border${axis}${side}Width`]) +
    parseFloat(style[`padding${axis}${side}`])
  );
}

/**
 * If the node is a non-root multi-column element, limit it to the current
 * column of the browser's column breaking in WebKit.
 *
 * WebKit fills the first columns of all fragments of a nested multi-column
 * element before the second ones, so the text on the page would not be in
 * order. With the limit, the content that does not fit is placed in more
 * columns beside the element. (Issue #1821)
 *
 * The limit is also the start of a page float before the end of the column,
 * e.g. at a corner, because the element would be moved after it as a whole.
 */
export function limitMultiColumnBlockSize(
  node: Node | null,
  column: Layout.Column,
): void {
  if (
    Base.browserType !== "webkit" ||
    // Not supported in the cells of a divided table
    column.pseudoParent ||
    !isUsingBrowserColumnBreaking(column) ||
    node?.nodeType !== 1 ||
    !hasNonRootMultiColumnStyle(node as Element) ||
    findAncestorNonRootMultiColumn(node.parentElement) ||
    // Not divided by the browser's column breaking
    isInPositionedBox(node as Element, column.element)
  ) {
    return;
  }
  const element = node as HTMLElement;
  // Only this function sets the logical property in the view. Without a block
  // size, the element is not moved after a page float.
  element.style.maxBlockSize = "0";
  const { clientLayout, vertical, writingMode } = column;
  const rect = clientLayout.getElementClientRects(element)[0];
  element.style.maxBlockSize = "";
  if (!rect || checkIfBeyondColumnBreaks(rect, writingMode)) {
    return;
  }
  const style = clientLayout.getElementComputedStyle(element);
  if (CssLogicalUtil.isVertical(style.writingMode) !== vertical) {
    return;
  }
  const columnStyle = clientLayout.getElementComputedStyle(column.element);
  const start = getBorderAndPadding(style, "Block", "Start");
  const dir = column.getBoxDir();
  const elementStart = dir * column.getBeforeEdge(rect);
  const columnEnd = dir * column.beforeEdge + parseFloat(columnStyle.blockSize);
  const [inlineStart, inlineEnd] = vertical
    ? [rect.top, rect.bottom]
    : [rect.left, rect.right];
  const narrowBand = column.exclusionBands.find(
    ({ x1, x2, y1 }) =>
      y1 > elementStart + 1 &&
      // The column ends before a float with the full width
      y1 < columnEnd - 1 &&
      (x1 > inlineStart + 2 || x2 < inlineEnd - 2),
  );
  // The exclusion float of the page float can start 0.1px before the band in
  // vertical writing mode, see Column.createFloat().
  const end = narrowBand ? narrowBand.y1 - (vertical ? 0.2 : 0) : columnEnd;
  const contentLimit = end - elementStart - start;
  const limit =
    style.boxSizing === "border-box"
      ? start + contentLimit + getBorderAndPadding(style, "Block", "End")
      : contentLimit;
  const specifiedSize = vertical ? element.style.width : element.style.height;
  if (
    contentLimit > 0 &&
    !(parseFloat(style.maxBlockSize) <= limit) &&
    !(parseFloat(specifiedSize) >= 0 && parseFloat(style.blockSize) <= limit)
  ) {
    element.style.maxBlockSize = `${limit}px`;
  }
}

function isInPositionedBox(element: Element, ancestor: Element): boolean {
  for (let e = element; e && e !== ancestor; e = e.parentElement) {
    if (isPositionedOutOfFlow(e)) {
      return true;
    }
  }
  return false;
}

/**
 * Find the element with a limit set by limitMultiColumnBlockSize() that
 * contains the content of the given element.
 * @param measured the measured element. Positioned boxes are not in the columns.
 */
function findLimitedMultiColumn(
  container: Element | null,
  measured: Element | null,
): HTMLElement | null {
  const element =
    Base.browserType === "webkit" &&
    container?.closest<HTMLElement>('[style*="max-block-size"]');
  return element && !isInPositionedBox(measured, element) ? element : null;
}

/**
 * Move the client rects in the columns beside an element limited by
 * limitMultiColumnBlockSize() to the later columns of the browser's column
 * breaking, where the content would be without the limit.
 * @param container the element that contains the measured content
 * @param measured the element itself if it is measured, not its content
 */
export function moveRectsInOverflowColumns(
  container: Element | null,
  rects: Vtree.ClientRect[],
  measured = container,
): Vtree.ClientRect[] {
  // There are no rects if the content is not in the view any more.
  const element =
    rects.length > 0 && findLimitedMultiColumn(container, measured);
  if (!element) {
    return rects;
  }
  const style = element.ownerDocument.defaultView.getComputedStyle(element);
  if (
    parseFloat(style.blockSize) + 1 < parseFloat(element.style.maxBlockSize) &&
    !element.querySelector(
      '[style*="break-before: column"], [style*="break-after: column"]',
    )
  ) {
    // All content fits, so there are no columns beside the element.
    return rects;
  }
  const vertical = CssLogicalUtil.isVertical(style.writingMode);
  const reversed = CssLogicalUtil.isInlineReversed(
    style.writingMode,
    style.direction === "rtl",
  );
  const startOf = (rect: Vtree.ClientRect) =>
    vertical
      ? reversed
        ? -rect.bottom
        : rect.top
      : reversed
        ? -rect.right
        : rect.left;
  // The used value of `normal` is 1em.
  const gap = parseFloat(
    style.columnGap === "normal" ? style.fontSize : style.columnGap,
  );
  const start = getBorderAndPadding(style, "Inline", "Start");
  const paddingInSize =
    style.boxSizing === "border-box"
      ? start + getBorderAndPadding(style, "Inline", "End")
      : 0;
  const pitch = parseFloat(style.inlineSize) - paddingInSize + gap;
  const contentStart = startOf(element.getClientRects()[0]) + start;
  const indexOf = (rect: Vtree.ClientRect) => {
    const offset = startOf(rect) - contentStart;
    return offset > BIG_GAP / 2 ? 0 : Math.floor((offset + gap / 2) / pitch);
  };
  // Content that overflows a line, e.g. in `pre`, is not in a later column than
  // the block with the line. A float can continue after the end of its block.
  let lastIndex = Infinity;
  for (let e = measured; e && e !== element; e = e.parentElement) {
    if (isCssOutOfFlow(e)) break;
    if (e.parentElement === element) {
      const indexes = Array.from(e.getClientRects()).map(indexOf);
      if (indexes.length > 0) lastIndex = Math.max(...indexes);
    }
  }
  return rects.map((rect) => {
    const index = Math.min(indexOf(rect), lastIndex);
    if (index <= 0) {
      return rect;
    }
    const shift = index * (BIG_GAP - pitch) * (reversed ? -1 : 1);
    const [x, y] = vertical ? [0, shift] : [shift, 0];
    return new DOMRect(rect.left + x, rect.top + y, rect.width, rect.height);
  });
}

/**
 * The client rects of the last in-flow content of a limited multi-column
 * element, moved to the later columns.
 */
function getLastContentRects(multiColumn: Element): Vtree.ClientRect[] {
  let node = multiColumn.lastChild;
  for (; node; node = node.previousSibling) {
    const rects = Array.from(RangeClientRects.getClientRectsOfNode(node));
    if (rects.length > 0 && !isPositionedOutOfFlow(node)) {
      const measured = node.nodeType === 1 ? (node as Element) : multiColumn;
      return moveRectsInOverflowColumns(multiColumn, rects, measured);
    }
  }
  return [];
}

/**
 * The bounding client rect of an element limited by
 * limitMultiColumnBlockSize(), including the end of its content, or of an
 * element in it, or null for other elements.
 */
export function getClientRectInLimitedMultiColumn(
  element: Element,
): Vtree.ClientRect | null {
  const multiColumn = findLimitedMultiColumn(element, element);
  if (!multiColumn) {
    return null;
  }
  const ownRects: Vtree.ClientRect[] = Array.from(element.getClientRects());
  const rects =
    element === multiColumn
      ? ownRects.concat(getLastContentRects(element))
      : moveRectsInOverflowColumns(element.parentElement, ownRects, element);
  if (!rects.length) {
    return null;
  }
  const left = Math.min(...rects.map((rect) => rect.left));
  const top = Math.min(...rects.map((rect) => rect.top));
  const right = Math.max(...rects.map((rect) => rect.right));
  const bottom = Math.max(...rects.map((rect) => rect.bottom));
  return new DOMRect(left, top, right - left, bottom - top);
}

/**
 * Fix overflow caused by forced column breaks in non-root multi-column elements.
 */
export function fixOverflowAtForcedColumnBreak(node: Node): void {
  if (node.nodeType !== 1) {
    return;
  }
  const element = node as HTMLElement;
  const elementStyle = element.style;
  const breakBeforeColumn = elementStyle?.breakBefore === "column";
  const prevElem = element.previousElementSibling as HTMLElement;
  const breakAfterColumn = prevElem && prevElem.style?.breakAfter === "column";
  if (!breakBeforeColumn && !breakAfterColumn) {
    return;
  }
  const nonRootMultiColumn = findAncestorNonRootMultiColumn(element);
  if (!nonRootMultiColumn) {
    return;
  }
  const multiColumnStyle =
    nonRootMultiColumn.ownerDocument.defaultView.getComputedStyle(
      nonRootMultiColumn,
    );
  const { writingMode, direction, columnGap, fontSize } = multiColumnStyle;
  const vertical = CssLogicalUtil.isVertical(writingMode);
  const isRtl = CssLogicalUtil.isInlineReversed(
    writingMode,
    direction === "rtl",
  );
  const halfGap = (parseFloat(columnGap) || parseFloat(fontSize) || 16) / 2;

  // Check if the element is overflowing the multi-column box
  const multiColumnRect = nonRootMultiColumn.getBoundingClientRect();
  const elementRect = element.getBoundingClientRect();
  const columnOverflow = vertical
    ? isRtl
      ? elementRect.bottom < multiColumnRect.top - halfGap
      : elementRect.top > multiColumnRect.bottom + halfGap
    : isRtl
      ? elementRect.right < multiColumnRect.left - halfGap
      : elementRect.left > multiColumnRect.right + halfGap;
  if (columnOverflow) {
    // Fix overflow by removing the forced breaks and adding a large margin.
    // This large margin will cause a page break in our layout processing.
    if (breakBeforeColumn) {
      elementStyle.breakBefore = "";
    }
    if (breakAfterColumn && prevElem) {
      prevElem.style.breakAfter = "";
    }
    elementStyle.marginBlockStart = `${BIG_GAP}px`;
  }
}

/**
 * Check if the root column's content overflows.
 *
 * Note: This check is based on the root column's trailing content
 * (lastElementChild), not only on a specific target element.
 */
export function checkRootColumnOverflow(column: Layout.Column): number {
  const element = column.element.lastElementChild;
  const rect = element && column.clientLayout.getElementClientRect(element);
  if (!rect) {
    return 0;
  }
  const columnOver = checkIfBeyondColumnBreaks(rect, column.writingMode);
  return columnOver;
}

/**
 * Fix multi-column box with `column-fill: auto` that was changed to `column-fill: balance`
 * for layout processing, by restoring `column-fill: auto` and setting block-size to prevent overflow.
 */
export function fixAutoFillMultiColumnBox(
  element: HTMLElement,
  column: Layout.Column,
): void {
  if (element.getAttribute("data-viv-saved-column-fill") !== "auto") {
    return;
  }
  if (checkRootColumnOverflow(column)) {
    // Do not restore `column-fill: auto` if root-column overflow already exists
    // even with `column-fill: balance`.
    return;
  }
  const { clientLayout } = column;
  const computedStyle = clientLayout.getElementComputedStyle(element);
  const vertical = CssLogicalUtil.isVertical(computedStyle.writingMode);
  const blockSize1 = parseFloat(computedStyle.blockSize);
  const getInlineExtent = () =>
    vertical ? element.scrollHeight : element.scrollWidth;
  const inlineExtent1 = getInlineExtent();
  // An additional column is after a column gap. Hanging punctuation can be
  // outside of the box, too, but not more than the font size.
  const tolerance = Math.max(
    parseFloat(computedStyle.columnGap) || 0,
    parseFloat(computedStyle.fontSize),
  );
  // The column can be smaller than usual because of footnotes and page floats.
  const columnStyle = clientLayout.getElementComputedStyle(column.element);
  const rect1 = clientLayout.getElementClientRect(element);
  const maxBlockSize =
    blockSize1 +
    parseFloat(columnStyle.blockSize) -
    column.getBoxDir() * (column.getAfterEdge(rect1) - column.beforeEdge);

  // Restore `column-fill: auto` and check if it overflows.
  // If it overflows, find a non-overflow block-size by binary search.
  element.style.columnFill = "auto";
  let blockSize2 = parseFloat(computedStyle.blockSize);
  if (
    blockSize2 <= 0 ||
    (element.parentElement &&
      findAncestorNonRootMultiColumn(element.parentElement))
  ) {
    // When the multicol has no in-flow content or is nested inside another
    // multicol container, skip setting an explicit block-size. Setting one
    // overrides the browser's natural height and prevents proper sizing in
    // the parent multicol's fragmentation context. (Issue #1916)
    element.removeAttribute("data-viv-saved-column-fill");
    return;
  }
  const layoutUnitAdj = 1 / column.clientLayout.layoutUnitPerPixel;
  if (
    isUsingBrowserColumnBreaking(column) &&
    vertical === column.vertical &&
    !isInPositionedBox(element, column.element) &&
    // Half of a layout unit, for rounding errors
    blockSize2 > maxBlockSize + layoutUnitAdj / 2
  ) {
    // Do not try a block-size that exceeds the space left in the root column.
    // Chromium hangs if it exceeds the space by less than about a pixel.
    blockSize2 = maxBlockSize - layoutUnitAdj;
  }
  let blockSize = NaN;
  element.style.blockSize = `${blockSize2}px`;
  if (!checkRootColumnOverflow(column)) {
    blockSize = parseFloat(computedStyle.blockSize);
    if (blockSize < blockSize2) {
      // `computedStyle.blockSize` may return a smaller value than the set `blockSize2` due to rounding,
      // which can cause unexpected column breaking in the multi-column box. So we need to adjust it.
      // (Issue #1773)
      blockSize = blockSize2 + layoutUnitAdj;
      element.style.blockSize = `${blockSize}px`;
    }
  } else {
    element.style.blockSize = `${blockSize1}px`;
    if (!checkRootColumnOverflow(column)) {
      // `blockSize1` is non-overflow and `blockSize2` is overflow.
      // Search the largest non-overflow value in [blockSize1, blockSize2].
      const delta = 1 / (column.clientLayout.pixelRatio || 1);
      let ok = blockSize1;
      let ng = blockSize2;
      while (ng - ok > delta) {
        const mid = (ok + ng) / 2;
        element.style.blockSize = `${mid}px`;
        if (checkRootColumnOverflow(column)) {
          ng = mid;
        } else {
          ok = mid;
        }
      }
      blockSize = ok;
      element.style.blockSize = `${blockSize}px`;
    }
  }
  // With an unbreakable box, `column-fill: auto` can need more columns than
  // `column-fill: balance`, and the additional column is outside of the box.
  if (isNaN(blockSize) || getInlineExtent() > inlineExtent1 + tolerance) {
    // Fallback for unexpected cases where overflow is not resolved while reducing
    // block-size down to the original balanced size.
    // Restore the stable `balance` state and keep data-viv-saved-column-fill="auto"
    // for diagnostics and possible later retry.
    element.style.blockSize = "";
    element.style.columnFill = "balance";
    return;
  }
  // Successfully restored `column-fill: auto`.
  element.removeAttribute("data-viv-saved-column-fill");
}

export function fixAutoFillMultiColumnBoxes(column: Layout.Column): void {
  // Restore `column-fill: auto` and set block-size for elements with data-viv-saved-column-fill="auto"
  const elements = column.element.querySelectorAll(
    '[data-viv-saved-column-fill="auto"]',
  );
  for (const element of elements) {
    fixAutoFillMultiColumnBox(element as HTMLElement, column);
  }
}

/**
 * Display the header and footer groups (`thead`, `tfoot`) of the tables in
 * non-root multi-column elements in the container as row groups. When
 * printing, Chromium repeats them in each column of a multi-column element,
 * which it does not on screen, so the PDF output differed from the viewer and
 * from the layout (Issue #2362). Vivliostyle repeats them itself at the page
 * breaks it makes, not at the column breaks of a non-root multi-column
 * element, which the browser makes. This runs at the end of the layout of a
 * column, so it covers every way a table is laid out or built.
 */
export function displayTableHeadersAndFootersAsRowGroups(
  container: Element,
): void {
  const tables = new Set<Element>();
  container.querySelectorAll("thead, tfoot").forEach((group) => {
    const table = group.parentElement;
    if (table && !tablesWithHeaderAndFooterChecked.has(table)) {
      tables.add(table);
    }
  });
  tables.forEach((table) => {
    tablesWithHeaderAndFooterChecked.add(table);
    displayTableHeaderAndFooterAsRowGroups(table);
  });
}

/**
 * The tables already checked by displayTableHeadersAndFootersAsRowGroups().
 * A column is laid out once per flow chunk, and the tables laid out by an
 * earlier chunk are complete, so they are not checked again.
 */
const tablesWithHeaderAndFooterChecked = new WeakSet<Element>();

/**
 * Display the `thead` and `tfoot` of a table in a non-root multi-column
 * element as row groups where a row group displays them at the same place:
 * a `thead` displayed before all rows and a `tfoot` after them, when no other
 * header or footer group would take their place. Tables with text directly
 * in them, which makes anonymous rows (e.g. in XHTML), or with a child of
 * `display: contents`, whose children may be rows or groups, are left
 * unchanged.
 */
function displayTableHeaderAndFooterAsRowGroups(table: Element): void {
  // Check the inline styles of the ancestors before any computed style.
  if (!findAncestorNonRootMultiColumn(table)) {
    return;
  }
  const view = table.ownerDocument.defaultView;
  const tableDisplay = view?.getComputedStyle(table).display;
  if (
    (tableDisplay !== "table" && tableDisplay !== "inline-table") ||
    Array.from(table.childNodes).some(
      (node) => node.nodeType === Node.TEXT_NODE && !VtreeImpl.canIgnore(node),
    )
  ) {
    return;
  }
  const children = Array.from(table.children);
  const displays = children.map(
    (child) => view?.getComputedStyle(child).display,
  );
  if (displays.includes("contents")) {
    return;
  }
  children.forEach((child, index) => {
    let display: string;
    let siblingDisplays: string[];
    if (child.localName === "thead") {
      display = "table-header-group";
      siblingDisplays = displays.slice(0, index);
    } else if (child.localName === "tfoot") {
      display = "table-footer-group";
      siblingDisplays = displays.slice(index + 1);
    } else {
      return;
    }
    if (
      displays[index] === display &&
      displays.every((other, i) => i === index || other !== display) &&
      siblingDisplays.every(
        (other) =>
          other === "table-caption" ||
          other === "table-column-group" ||
          other === "table-column" ||
          other === "none",
      )
    ) {
      Base.setCSSProperty(child, "display", "table-row-group");
    }
  });
}

/**
 * Measure the line containing a BR or an out-of-flow element's static anchor,
 * using the containing inline's font rather than the positioned box's size.
 */
function calculateInlineAnchorEdge(
  element: Element,
  clientLayout: Vtree.ClientLayout,
  writingMode: boolean | string,
): number {
  const vertical =
    typeof writingMode === "boolean"
      ? writingMode
      : CssLogicalUtil.isVertical(writingMode);
  const blockReversed =
    typeof writingMode === "boolean"
      ? writingMode
      : CssLogicalUtil.isBlockReversed(writingMode);

  const marker = element.ownerDocument.createElement("span");
  element.before(marker);
  const markerRect = clientLayout.getElementClientRect(marker);
  marker.remove();
  if (
    markerRect &&
    (markerRect.right > markerRect.left || markerRect.bottom > markerRect.top)
  ) {
    const rects = [markerRect];
    adjustRectsForColumnBreaking(rects, writingMode);
    adjustTextRectsForLineHeight(
      rects,
      element.parentElement,
      clientLayout,
      vertical,
    );
    const edge = vertical
      ? blockReversed
        ? rects[0].left
        : rects[0].right
      : rects[0].bottom;
    if (Number.isFinite(edge)) {
      return edge;
    }
  }
  return NaN;
}

/** Elements that are atomic inline boxes also with `display: inline` */
export const REPLACED_OR_CONTROL =
  /^(img|svg|video|canvas|iframe|object|embed|input|select|textarea|button|audio)$/;

/**
 * WebKit compares the height of an atomic inline box, not its width, with the
 * rest of the column in vertical writing modes, and moves the line of a tall
 * box to the next column, except if the box is, e.g., a stacking context.
 * (Issue #2778)
 */
export function keepAtomicInlineInColumn(element: HTMLElement): void {
  if (Base.browserType === "webkit") {
    element.style.isolation = "isolate";
  }
}

/**
 * Whether a box, except an absolutely positioned one, which may have another
 * containing block, has a percentage in its block size properties.
 */
export function hasPercentageBlockSize(
  element: Element,
  blockSizeP: string,
): boolean {
  return (
    !/^(absolute|fixed)$/.test(Base.getCSSProperty(element, "position")) &&
    [blockSizeP, `min-${blockSizeP}`, `max-${blockSizeP}`].some((prop) =>
      Base.getCSSProperty(element, prop).includes("%"),
    )
  );
}

/** Set to the blocks whose `::first-line` is left to the browser */
const FIRST_LINE_ATTR = "data-viv-first-line";

/** The element of the template for table cells, around their contents */
export const TABLE_CELL_CONTAINER = ".-vivliostyle-table-cell-container";

/**
 * Set to the element of the template for table cells when the block size of a
 * box in the cell is a percentage of that of the cell
 */
export const PERCENTAGE_IN_TABLE_CELL = "data-viv-percentage-in-table-cell";

/**
 * Remove or restore the boxes generated around the contents of a table cell.
 * Without them, the percentage block sizes of the contents resolve against the
 * cell. (Issue #2453)
 * @param container the element of the template for table cells
 */
export function setTableCellContainerBoxes(
  container: Element,
  hasBoxes: boolean,
): void {
  Base.setCSSProperty(
    container,
    "display",
    hasBoxes ? "flow-root" : "contents",
  );
  const parent = container.parentElement;
  if (parent && parent.style.display !== "table-cell") {
    // The element of the pseudo-column for the contents
    Base.setCSSProperty(parent, "display", hasBoxes ? "" : "contents");
  }
  // The browser finds the first line only in an element with a box
  const cell = container.closest("[style*='display: table-cell']");
  const [from, to] = hasBoxes ? [cell, container] : [container, cell];
  const firstLine = from?.getAttribute(FIRST_LINE_ATTR);
  if (firstLine && to) {
    to.setAttribute(FIRST_LINE_ATTR, firstLine);
    from.removeAttribute(FIRST_LINE_ATTR);
  }
}

/**
 * Remove the boxes generated around the contents of the table cells with
 * `empty-cells: hide` whose contents take no space. With them, the browser
 * would not take any cell for empty. It is done when the page has been laid
 * out. (Issue #2581)
 */
export function hideEmptyTableCells(root: Element): void {
  [...root.querySelectorAll<HTMLElement>(TABLE_CELL_CONTAINER)]
    .filter(
      (container) =>
        (!container.offsetHeight || !container.offsetWidth) &&
        getComputedStyle(container).emptyCells === "hide",
    )
    .forEach((container) => setTableCellContainerBoxes(container, false));
}

/**
 * Check if the node is, or is directly in, an inline element that is raised,
 * e.g. with `vertical-align: super`. It ends above the end of its line.
 */
export function isInRaisedInline(node: Node): boolean {
  const element = node.nodeType === 1 ? (node as Element) : node.parentElement;
  const style = (element as HTMLElement | null)?.style;
  return (
    !!style &&
    Display.isInlineLevel(style.display) &&
    /^([\d\.]|super|(text-)?top)/.test(style.verticalAlign)
  );
}

/**
 * Calculate the position of the "after" edge in the block-progression.
 * Returns the edge position in pixels if it was determined successfully,
 * and returns NaN if the position could not be determined and the node
 * should be considered zero-height.
 * @param includeRaised return the edge of a raised inline, too, instead of NaN
 */
export function calculateEdge(
  nodeContext: Vtree.NodeContext,
  clientLayout: Vtree.ClientLayout,
  extraOffset: number,
  writingMode: boolean | string,
  includeRaised = false,
): number {
  const vertical =
    typeof writingMode === "boolean"
      ? writingMode
      : CssLogicalUtil.isVertical(writingMode);
  const blockReversed =
    typeof writingMode === "boolean"
      ? writingMode
      : CssLogicalUtil.isBlockReversed(writingMode);

  const node = nodeContext.viewNode;
  if (!node) {
    return NaN;
  }

  // Inline traversal also visits absolutely positioned annotations (#2162).
  // Measure only their in-flow anchor when the block position is static. This
  // keeps leading annotations, such as line numbers, with the following line.
  // Explicitly positioned inline annotations must not contribute their shifted
  // edges. Block-level positioned boxes and floats still need their own edges
  // for page-break selection.
  let outOfFlowContext: Vtree.NodeContext | null = null;
  for (
    let context: Vtree.NodeContext | null = nodeContext;
    context;
    context = context.parent
  ) {
    if (context.inline && isCssOutOfFlow(context.viewNode)) {
      outOfFlowContext = context;
    }
  }
  if (outOfFlowContext) {
    const element = outOfFlowContext.viewNode as HTMLElement;
    const style = element.style;
    const blockStart =
      (vertical ? (blockReversed ? style.right : style.left) : style.top) ||
      style.insetBlockStart;
    const blockEnd =
      (vertical ? (blockReversed ? style.left : style.right) : style.bottom) ||
      style.insetBlockEnd;
    if (
      style.position === "absolute" &&
      (!blockStart || blockStart === "auto") &&
      (!blockEnd || blockEnd === "auto")
    ) {
      return calculateInlineAnchorEdge(element, clientLayout, writingMode);
    }
    return NaN;
  }

  // NOTE: Do not replace `node.nodeType === 1` with `node instanceof Element`,
  // which does not work when the node is inside iframe. (Issue #1000)

  const element = node.nodeType === 1 ? (node as Element) : node.parentElement;
  if (element && element.namespaceURI === Base.NS.XHTML) {
    if (
      element.localName === "wbr" ||
      (!includeRaised && isInRaisedInline(node))
    ) {
      // Avoid incorrect edge calculation at WBR element,
      // or inline element with positive vertical-align (issue #811).
      return NaN;
    }
  }
  if (node === element) {
    // For BR elements, measure the line position by inserting a temporary
    // marker element BEFORE the BR. This is necessary because
    // getBoundingClientRect() on consecutive BRs reports the same rect
    // (the line they're ON), so the binary search can't distinguish them.
    // By measuring before each BR, we get the after-edge of the line
    // the BR is on, which correctly differentiates consecutive BRs:
    // the first BR's line fits while the second BR's blank line overflows.
    // (issue #1685)
    if (element.localName === "br") {
      // Use the line-height-adjusted marker so a fitting line does not leave
      // its BR on the next page as an extra blank line. (Issue #2163)
      return calculateInlineAnchorEdge(element, clientLayout, writingMode);
    }
    if (nodeContext.after || !nodeContext.inline) {
      if (
        nodeContext.after &&
        !nodeContext.inline &&
        element.querySelector("ruby")
      ) {
        // Workaround for issue #987 (unnecessary break caused by ruby)
        const parentNode = element.parentNode;
        const nextSibling = element.nextSibling;
        parentNode.removeChild(element);
        parentNode.insertBefore(element, nextSibling);
      }
      const cbox = getElementClientRectAdjusted(
        clientLayout,
        element,
        writingMode,
      );
      if (
        cbox.left === 0 &&
        cbox.top === 0 &&
        cbox.right === 0 &&
        cbox.bottom === 0
      ) {
        // getBoundingClientRect() returns 0,0,0,0 for WBR element (Chrome)
        // (Fix for issue #802)
        return NaN;
      }
      if (cbox.right >= cbox.left && cbox.bottom >= cbox.top) {
        if (nodeContext.after) {
          if (nodeContext.inline) {
            // An inline may span several lines. Adjust each fragment, not
            // their bounding rectangle, which would collapse several lines
            // to a single line-height.
            const rects = clientLayout.getElementClientRects(element);
            adjustRectsForColumnBreaking(rects, writingMode);
            adjustInlineRectsForLineHeight(
              rects,
              element,
              clientLayout,
              writingMode,
            );
            if (rects.length) {
              return vertical
                ? blockReversed
                  ? Math.min(...rects.map((rect) => rect.left))
                  : Math.max(...rects.map((rect) => rect.right))
                : Math.max(...rects.map((rect) => rect.bottom));
            }
          }
          const allowance = nodeContext.inline
            ? 0
            : RubyEmphasis.blockEndAllowance(
                element,
                clientLayout,
                writingMode,
              );
          return vertical
            ? blockReversed
              ? cbox.left + allowance
              : cbox.right - allowance
            : cbox.bottom - allowance;
        } else {
          return vertical ? (blockReversed ? cbox.right : cbox.left) : cbox.top;
        }
      }
    }
    return NaN;
  } else {
    let edge = NaN;
    const length = node.textContent.length;
    if (!length) {
      return NaN;
    }
    if (nodeContext.after) {
      extraOffset += length;
    }
    if (extraOffset >= length) {
      extraOffset = length - 1;
    }
    let boxes = RangeClientRects.getLayoutClientRectsBetween(
      clientLayout,
      RangeClientRects.at(node, extraOffset),
      RangeClientRects.at(node, extraOffset + 1),
    );

    // Adjust boxes' positions for column breaking
    adjustRectsForColumnBreaking(boxes, writingMode);

    // Measure the character edge with the line box instead of the glyph box
    // when the line-height is smaller than the font's ascent + descent.
    // (Issue #2163)
    adjustTextRectsForLineHeight(boxes, element, clientLayout, vertical);
    RubyEmphasis.adjustRubyEndRects(boxes, element, writingMode);

    // Prefer non-zero-area rects for stable edge calculation.
    // Fallback to block-direction-only rects only in preformatted contexts
    // for blank lines (issue #1685).
    const boxesWithArea = boxes.filter(
      (box) => box.right > box.left && box.bottom > box.top,
    );
    if (boxesWithArea.length > 0) {
      boxes = boxesWithArea;
    } else {
      const whiteSpace = element
        ? clientLayout.getElementComputedStyle(element).whiteSpace
        : "";
      const canUseZeroInlineSizeRect =
        whiteSpace === "pre" ||
        whiteSpace === "pre-wrap" ||
        whiteSpace === "pre-line" ||
        whiteSpace === "break-spaces";
      boxes = canUseZeroInlineSizeRect
        ? boxes.filter((box) =>
            vertical ? box.right > box.left : box.bottom > box.top,
          )
        : [];
    }
    if (!boxes.length) {
      return NaN;
    }
    if (vertical) {
      edge = blockReversed
        ? Math.min(...boxes.map((box) => box.left))
        : Math.max(...boxes.map((box) => box.right));
    } else {
      edge = Math.max(...boxes.map((box) => box.bottom));
    }
    return edge;
  }
}

export function getElementHeight(
  element: Element,
  column: Layout.Column,
  writingMode: boolean | string,
): number {
  const vertical =
    typeof writingMode === "boolean"
      ? writingMode
      : CssLogicalUtil.isVertical(writingMode);

  const usingBrowserColumnBreaking = isUsingBrowserColumnBreaking(column);
  if (usingBrowserColumnBreaking) {
    unsetBrowserColumnBreaking(column);
  }
  // The element can be divided between the columns of a multi-column element.
  const rects = findAncestorNonRootMultiColumn(element)
    ? column.clientLayout.getElementClientRects(element)
    : [column.clientLayout.getElementClientRect(element)];
  if (usingBrowserColumnBreaking) {
    setBrowserColumnBreaking(column);
  }
  const size = rects.reduce(
    (sum, rect) => sum + (vertical ? rect.width : rect.height),
    0,
  );
  const margin = column.getComputedMargin(element);
  return vertical
    ? size + margin["left"] + margin["right"]
    : size + margin["top"] + margin["bottom"];
}

export function isOrphan(node: Node | null): boolean {
  while (node) {
    if (node.parentNode === node.ownerDocument) {
      return false;
    }
    node = node.parentNode;
  }
  return true;
}

export function removeFollowingSiblings(
  parentNode: Node | null,
  viewNode: Node,
): void {
  if (!parentNode) {
    return;
  }
  for (
    let lastChild = parentNode.lastChild, prevSibling = lastChild;
    lastChild !== viewNode;
    lastChild = prevSibling
  ) {
    prevSibling = lastChild.previousSibling;
    if (
      lastChild.nodeType === 1 &&
      (lastChild as Element).hasAttribute("data-vivliostyle-float-box-moved") &&
      (viewNode as HTMLElement).style?.display === "inline" &&
      !isPositionedOutOfFlow(viewNode)
    ) {
      // Do not remove float box moved after parent inline (Issue #1383, #1422)
      continue;
    }
    parentNode.removeChild(lastChild);
  }
}

/**
 * The anchors that replaced the view nodes of page floats in the flow, keyed
 * by the removed view nodes.
 */
const pageFloatAnchors = new WeakMap<Node, Element>();

/**
 * Records that the anchor replaced the view node of a page float, which is
 * removed from the flow.
 */
export function setPageFloatAnchor(viewNode: Node, anchor: Element): void {
  pageFloatAnchors.set(viewNode, anchor);
}

/**
 * The node in the flow for the view node: the anchor of a page float whose
 * view node was removed from the flow, or the view node itself. A node
 * context taken before the float was laid out, e.g. the start of a column,
 * still has the removed view node. (Issue #2328)
 */
export function viewNodeInFlow(viewNode: Element | Text): Element | Text {
  return (!viewNode.parentNode && pageFloatAnchors.get(viewNode)) || viewNode;
}

/**
 * Marks an element as "special". It should not be used in bbox calculations.
 */
export const SPECIAL_ATTR = "data-adapt-spec";

export function isSpecial(e: Element): boolean {
  return !!e.getAttribute(SPECIAL_ATTR);
}

export function isOutOfFlow(node: Node | null): boolean {
  if (!(node?.nodeType === 1)) return false;
  const e = node as HTMLElement;
  if (isSpecial(e)) return true;
  return isCssOutOfFlow(node);
}

export const DIVIDED_FLOAT_ATTR = "data-viv-divided-float";

/**
 * Mark a CSS float placed by the browser as one that can be divided at the page
 * break like in-flow content, since it is taller than the page. (Issue #2500)
 */
export function setDividedFloat(element: Element): void {
  element.setAttribute(DIVIDED_FLOAT_ATTR, "");
}

export function isDividedFloat(node: Node | null): boolean {
  return (
    node?.nodeType === 1 && (node as Element).hasAttribute(DIVIDED_FLOAT_ATTR)
  );
}

/**
 * Check if the contents of the element cannot be divided at a page break
 * because it is out-of-flow. Unlike with isOutOfFlow(), a float taller than
 * the page is not included.
 */
export function isOutOfPagedFlow(node: Node | null): boolean {
  return isOutOfFlow(node) && !isDividedFloat(node);
}

/**
 * Check if element is `position: absolute` or `fixed` and not a CSS float,
 * which `Column.layoutFloat()` also makes `position: absolute` and marks with
 * `data-viv-float`. Unlike a block-level box, such an element does not end
 * the line it is in: inline content after it continues the line.
 */
export function isPositionedOutOfFlow(node: Node | null): boolean {
  if (!(node?.nodeType === 1)) return false;
  const e = node as HTMLElement;
  const position = e.style?.position;
  return (
    (position === "absolute" || position === "fixed") &&
    !e.hasAttribute("data-viv-float")
  );
}

/**
 * Check if element is out-of-flow due to CSS positioning or float.
 * Unlike isOutOfFlow(), this does not check for special marker elements.
 */
export function isCssOutOfFlow(node: Node): boolean {
  if (!(node?.nodeType === 1)) return false;
  const e = node as HTMLElement;
  const position = e.style?.position;
  if (position === "absolute" || position === "fixed") {
    return true;
  }
  const float = e.style?.float;
  return (
    float === "left" ||
    float === "right" ||
    float === "inline-start" ||
    float === "inline-end"
  );
}

/**
 * Check if element is a CSS float, placed by `Column.layoutFloat()` or by the
 * browser.
 */
export function isCssFloat(node: Node | null): boolean {
  return !!node && isCssOutOfFlow(node) && !isPositionedOutOfFlow(node);
}

const FLOAT_SPACER_ATTR = "data-viv-float-spacer";
const floatsBySpacer = new WeakMap<Element, HTMLElement>();

/**
 * Set the float that putFloatsInSpacers() moves into the spacer at its place.
 */
export function setFloatOfSpacer(spacer: Element, float: Element): void {
  spacer.setAttribute(FLOAT_SPACER_ATTR, "");
  floatsBySpacer.set(spacer, float as HTMLElement);
}

/**
 * Move floats, which are absolutely positioned during the layout, into their
 * spacers, which are floats of the browser, when the layout of a page is
 * finished. The browser then paints text over them, not behind them.
 */
export function putFloatsInSpacers(
  container: Element,
  clientLayout: Vtree.ClientLayout,
): void {
  for (const spacer of container.querySelectorAll<HTMLElement>(
    `[${FLOAT_SPACER_ATTR}]`,
  )) {
    const float = floatsBySpacer.get(spacer);
    if (!container.contains(float) || spacer.style.display === "none") {
      // The spacer is hidden if the browser cannot put it where the float is.
      continue;
    }
    const { style } = float;
    if (spacer.style.getPropertyValue("shape-outside")) {
      // The border box of the spacer is that of the float, not its margin box.
      const spacerStyle = clientLayout.getElementComputedStyle(spacer);
      for (const side of ["top", "right", "bottom", "left"]) {
        const inset =
          parseFloat(spacerStyle.getPropertyValue(`border-${side}-width`)) +
          parseFloat(spacerStyle.getPropertyValue(`padding-${side}`));
        style.setProperty(`margin-${side}`, `${-inset}px`);
      }
    }
    style.setProperty("position", "static");
    style.setProperty("float", "left");
    spacer.appendChild(float);
    // The spacer has content of the document now.
    spacer.removeAttribute(SPECIAL_ATTR);
  }
}

/**
 * Check if element has position:fixed. Used to identify running elements
 * (position:running() rendered as position:fixed) without matching
 * position:absolute elements. (Issue #1833, #1869, #1870)
 */
export function isFixedPositioned(node: Node | null): boolean {
  if (!(node?.nodeType === 1)) return false;
  return (node as HTMLElement).style?.position === "fixed";
}

export function isSpecialNodeContext(nodeContext: Vtree.NodeContext): boolean {
  const viewNode = nodeContext?.viewNode;
  return viewNode?.nodeType === 1 && isSpecial(viewNode as Element);
}

export function isSpecialInlineDisplay(display: string): boolean {
  return (
    display !== "inline" &&
    (Display.isInlineLevel(display) || Display.isRubyInternalDisplay(display))
  );
}

/**
 * Whether the node context is an atomic inline, such as an inline-block, or an
 * inline with an orthogonal writing mode. Its content must not be broken.
 */
export function isSpecialInlineNodeContext(
  nodeContext: Vtree.NodeContext,
): boolean {
  return (
    Display.isInlineLevel(nodeContext.display) &&
    // e.g. "inline flow"
    (Display.normalizeDisplay(nodeContext.display) !== "inline" ||
      nodeContext.vertical !== nodeContext.parent?.vertical)
  );
}

export function findAncestorSpecialInlineNodeContext(
  nodeContext: Vtree.NodeContext,
): Vtree.ElementNodeContext | null {
  for (let p = nodeContext.parent; p; p = p.parent) {
    if (isSpecialInlineNodeContext(p)) {
      return VtreeImpl.asElementNodeContext(p);
    }
  }
  return null;
}

/**
 * Whether the browser can find the first line of the block: it is in an atomic
 * inline or out-of-flow box, which is not divided between pages.
 */
export function isInUndividedBox(nodeContext: Vtree.NodeContext): boolean {
  for (let p = nodeContext.parent; p; p = p.parent) {
    if (isSpecialInlineNodeContext(p) || isOutOfPagedFlow(p.viewNode)) {
      return true;
    }
  }
  return false;
}

const nativeFirstLineStyles = new WeakMap<Document, string[]>();

/**
 * Leave the first line to the browser in a box that is not divided between
 * pages: move the style of the `::first-line` view element to the real
 * `::first-line` of its block. (Issue #2499)
 */
export function useNativeFirstLine(firstLine: HTMLElement): void {
  const block = firstLine.parentElement;
  const cssText = firstLine.style?.cssText;
  if (
    !block ||
    !cssText ||
    // In the inline element of `::first-n-lines()`
    block.hasAttribute("data-adapt-pseudo")
  ) {
    return;
  }
  const document = firstLine.ownerDocument;
  const styles = nativeFirstLineStyles.get(document) ?? [];
  nativeFirstLineStyles.set(document, styles);
  let index = styles.indexOf(cssText);
  if (index < 0) {
    index = styles.push(cssText) - 1;
    const id = "vivliostyle-first-line-css";
    let styleElement = document.getElementById(id);
    if (!styleElement) {
      styleElement = document.createElement("style");
      styleElement.id = id;
      document.head.appendChild(styleElement);
    }
    styleElement.append(
      `[${FIRST_LINE_ATTR}="${index}"]::first-line { ${cssText} }\n`,
    );
  }
  block.setAttribute(FIRST_LINE_ATTR, String(index));
  firstLine.removeAttribute("style");
}

/** Whether the node is in a block changed by `useNativeFirstLine()` */
export function hasNativeFirstLine(viewNode: Node | null | undefined): boolean {
  return (
    viewNode?.nodeType === 1 &&
    !!(viewNode as Element).closest(`[${FIRST_LINE_ATTR}]`)
  );
}

export function useNativeFirstLinesIn(root: Element): void {
  root
    .querySelectorAll<HTMLElement>('[data-adapt-pseudo="first-line"]')
    .forEach(useNativeFirstLine);
}

/**
 * Returns the outermost ruby with an annotation that contains the node context.
 * A ruby whose annotation has `display: none` or `display: inline` is laid out
 * as plain text.
 */
export function findAnnotatedRubyNodeContext(
  nodeContext: Vtree.NodeContext,
  checkPoints: Vtree.RenderedNodeContext[],
): Vtree.ElementNodeContext | null {
  let found: Vtree.NodeContext | null = null;
  for (let p = nodeContext.parent; p; p = p.parent) {
    if (
      Display.normalizeDisplay(p.display) === "ruby" &&
      checkPoints.some(
        (cp) =>
          (cp.display === "ruby-text" ||
            cp.display === "ruby-text-container") &&
          p.viewNode.contains(cp.viewNode),
      )
    ) {
      found = p;
    }
  }
  return found && VtreeImpl.asElementNodeContext(found);
}

/**
 * Returns the outermost atomic inline (see `findAncestorSpecialInlineNodeContext`)
 * that is the node context itself or one of its ancestors.
 */
export function findOutermostSpecialInlineNodeContext(
  nodeContext: Vtree.NodeContext,
): Vtree.ElementNodeContext | null {
  let found: Vtree.NodeContext | null = null;
  for (let nc: Vtree.NodeContext | null = nodeContext; nc; nc = nc.parent) {
    if (isSpecialInlineNodeContext(nc)) {
      found = nc;
    }
  }
  return found && VtreeImpl.asElementNodeContext(found);
}

export function textSpacingWrapperOf(node: Element | Text): Element | null {
  const inner = node.parentElement;
  if (
    inner?.localName === "viv-ts-space" ||
    inner?.localName === TextCombineUpright.TCY_ELEMENT
  ) {
    return inner;
  }
  return inner?.localName === "viv-ts-inner" ? inner.parentElement : null;
}

export function findLastTextNodeInElement(element: Node): Node | null {
  let node: Node | null = element;
  while (node) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent.length > 0) {
      return node;
    }
    if (node.lastChild) {
      node = node.lastChild;
    } else {
      while (node && !node.previousSibling) {
        node = node.parentNode;
        if (node === element || !node) {
          return null;
        }
      }
      node = node?.previousSibling || null;
    }
  }
  return null;
}

/**
 * Whether percentage block sizes of the children of an element with the
 * display value resolve against it: not for boxless and non-atomic inline
 * elements, which are not containing blocks.
 */
export function isPercentageBasis(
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
export function getContainingBlockElement(elem: Element): Element | null {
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
export function isPercentageBlockSizeDefinite(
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
export function isDefiniteBlockSize(size: string): boolean {
  return /\d/.test(size) && !/content/.test(size);
}
