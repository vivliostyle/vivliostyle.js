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
 * @fileoverview Display - CSS Display Module
 */
import * as Css from "./css";

export const FLOW_ROOT_ATTR = "data-vivliostyle-flow-root";

export function isFlowRoot(element: Element): boolean {
  return element.getAttribute(FLOW_ROOT_ATTR) === "true";
}

/**
 * 'Blockify' a display value.
 * cf. https://drafts.csswg.org/css-display/#transformations
 *     https://drafts.csswg.org/css2/visuren.html#dis-pos-flo
 */
export function blockify(display: Css.Ident): Css.Ident {
  if (
    (display as Css.Val) instanceof Css.SpaceList &&
    !isInlineLevel(display)
  ) {
    return display;
  }
  const displayStr = isListItem(display)
    ? "list-item"
    : normalizeDisplay(display) || "block";
  let blockifiedStr: string;
  switch (displayStr) {
    case "inline-flex":
      blockifiedStr = "flex";
      break;
    case "inline-grid":
      blockifiedStr = "grid";
      break;
    case "inline-table":
      blockifiedStr = "table";
      break;
    case "initial":
    case "unset":
    case "inline":
    case "table-row-group":
    case "table-column":
    case "table-column-group":
    case "table-header-group":
    case "table-footer-group":
    case "table-row":
    case "table-cell":
    case "table-caption":
    case "inline-block":
      blockifiedStr = "block";
      break;
    default:
      blockifiedStr = displayStr;
  }
  return Css.getName(blockifiedStr);
}

/**
 * Judge if the generated box is absolutely positioned.
 */
export function isAbsolutelyPositioned(
  position: Css.Val | null | undefined,
): boolean {
  return position === Css.ident.absolute || position === Css.ident.fixed;
}

/**
 * Check if the position value is 'running()'.
 * https://drafts.csswg.org/css-gcpm/#running-elements
 */
export function isRunning(position: Css.Val | null | undefined): boolean {
  return position instanceof Css.Func && position.name === "running";
}

/**
 * Get computed values of display, position and float.
 * cf. https://drafts.csswg.org/css-display/#transformations
 *     https://drafts.csswg.org/css2/visuren.html#dis-pos-flo
 *     https://drafts.csswg.org/css-writing-modes/#block-flow
 */
export function getComputedDisplayValue(
  display: Css.Ident,
  position: Css.Ident,
  float: Css.Val,
  isRoot: boolean,
  writingModeChanged = false,
): { display: Css.Ident; position: Css.Ident; float: Css.Val } {
  if (display === Css.ident.none) {
    // no need to convert values when 'display' is 'none'
  } else if (isAbsolutelyPositioned(position)) {
    float = Css.ident.none;
    display = blockify(display);
  } else if (
    (float && float !== Css.ident.none && !Css.isDefaultingValue(float)) ||
    isRoot
  ) {
    display = blockify(display);
  } else if (
    writingModeChanged &&
    /^(inline|inline flow|flow inline|initial|unset)$/i.test(String(display))
  ) {
    // An in-flow inline box with a writing mode different from its parent's
    // becomes an inline-block
    display = Css.ident.inline_block;
  }
  return { display, position, float };
}

/**
 * Judges if the generated box is block.
 */
export function isBlock(
  display: Css.Ident,
  position: Css.Ident,
  float: Css.Val,
  isRoot: boolean,
): boolean {
  return (
    getComputedDisplayValue(display, position, float, isRoot).display ===
    Css.ident.block
  );
}

function isDisplayType(
  display: Css.Val | string | null | undefined,
): display is Css.Ident | Css.SpaceList | string {
  return (
    display instanceof Css.Ident ||
    display instanceof Css.SpaceList ||
    typeof display === "string"
  );
}

/**
 * Keywords that a multi-keyword `display` value is made of.
 * cf. https://drafts.csswg.org/css-display/#the-display-properties
 */
const DISPLAY_OUTSIDE_KEYWORDS = new Set(["block", "inline", "run-in"]);
const DISPLAY_INSIDE_KEYWORDS = new Set([
  "flow",
  "flow-root",
  "table",
  "flex",
  "grid",
  "ruby",
]);

/**
 * Check a multi-keyword `display` value against the grammar
 * `[ <display-outside> || <display-inside> ] | <display-listitem>`, where
 * `<display-listitem>` is `<display-outside>? && [ flow | flow-root ]? &&
 * list-item`. A value substituted for `var()` is not validated, and the
 * browser rejects an invalid one.
 */
function isValidMultiKeywordDisplay(tokens: string[]): boolean {
  if (new Set(tokens).size !== tokens.length) {
    return false;
  }
  const outside = tokens.filter((token) => DISPLAY_OUTSIDE_KEYWORDS.has(token));
  const inside = tokens.filter((token) => DISPLAY_INSIDE_KEYWORDS.has(token));
  const listItem = tokens.includes("list-item");
  return (
    outside.length + inside.length + (listItem ? 1 : 0) === tokens.length &&
    outside.length <= 1 &&
    inside.length <= 1 &&
    (!listItem || !inside.length || /^flow(-root)?$/.test(inside[0]))
  );
}

/**
 * Normalize a `display` value to the equivalent single keyword, e.g.,
 * "inline flow-root" to "inline-block" and "block flex" to "flex".
 *
 * A multi-keyword value is kept as specified when the browser supports it,
 * and the browser's computed style serializes some of them as is, e.g.,
 * "flow-root list-item". The `list-item` keyword is dropped unless the result
 * is "list-item", e.g., "flow-root list-item" gives "flow-root" and
 * "inline list-item" gives "inline", so use isListItem() to check for it.
 * "block ruby" gives "block-ruby", which is no CSS keyword. Unknown or
 * invalid combinations (e.g., "block flow flow-root" substituted for `var()`)
 * are returned with ASCII letters lowercased but otherwise unchanged.
 */
export function normalizeDisplay(
  display: Css.Val | string | null | undefined,
): string {
  if (!isDisplayType(display)) {
    return "";
  }
  // Serialized with toString(), as the value is passed to the browser, so a
  // value substituted for `var()` keeps its quotes and escapes and is not
  // taken for keywords, e.g., `"flow-root" list-item` or `flow-root\ list-item`.
  // Split at CSS white space only: a no-break space is part of an ident.
  // Keywords match ASCII case-insensitively: toLowerCase() would also map,
  // e.g., the Kelvin sign (U+212A) to "k".
  const lower = (typeof display === "string" ? display : display.toString())
    .replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, "")
    .replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
  const tokens = lower.split(/[\t\n\f\r ]+/).filter(Boolean);
  if (tokens.length <= 1) {
    return tokens[0] === "flow" ? "block" : (tokens[0] ?? "");
  }
  if (!isValidMultiKeywordDisplay(tokens)) {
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

export function isInlineLevel(
  display: Css.Val | string | null | undefined,
): boolean {
  if (!isDisplayType(display)) {
    return false;
  }
  const displayStr = display.toString();
  switch (displayStr) {
    case "inline":
    case "inline-block":
    case "inline-flex":
    case "inline-grid":
    case "ruby":
    case "inline-table":
      return true;
    default:
      // For display values like "inline list-item"
      return displayStr.includes("inline");
  }
}

/**
 * Check if the display value includes "list-item", like "inline list-item".
 */
export function isListItem(
  display: Css.Val | string | null | undefined,
): boolean {
  if (!isDisplayType(display)) {
    return false;
  }
  const displayStr = display.toString();
  return displayStr.includes("list-item");
}

export function isBlockLevel(display: Css.Val | string | undefined): boolean {
  switch (normalizeDisplay(display)) {
    case "block":
    case "flex":
    case "grid":
    case "table":
    case "list-item":
    case "flow-root":
      return true;
    default:
      return false;
  }
}

export function isRubyInternalDisplay(
  display: Css.Val | string | null | undefined,
): boolean {
  if (!isDisplayType(display)) {
    return false;
  }
  switch (display.toString()) {
    case "ruby-base":
    case "ruby-text":
    case "ruby-base-container":
    case "ruby-text-container":
      return true;
    default:
      return false;
  }
}

/**
 * Judges if the generated box establishes a new block formatting context.
 * A multi-keyword `display` value is judged by its equivalent single keyword,
 * e.g., "flow-root list-item" as "flow-root" and "inline flow-root" as
 * "inline-block" (see normalizeDisplay()).
 */
export function establishesBFC(
  display: Css.Val | string | null | undefined,
  position: Css.Ident | null | undefined,
  float: Css.Val | null | undefined,
  overflow: Css.Ident | null | undefined,
  writingMode?: Css.Ident,
  parentWritingMode?: Css.Ident,
  isFlowRoot?: boolean,
): boolean {
  writingMode = writingMode || parentWritingMode || Css.ident.horizontal_tb;
  const displayKeyword = normalizeDisplay(display);
  return (
    // A display left to the browser, e.g., that of SVG and MathML elements,
    // has counted since PR #2240, which compared it with `==` to idents that
    // do not exist (`Css.ident.inline_flex` and `Css.ident.inline_grid`).
    // Kept so as not to change their layout.
    display == null ||
    !!isFlowRoot ||
    (!!float && float !== Css.ident.none && !Css.isDefaultingValue(float)) ||
    isAbsolutelyPositioned(position) ||
    displayKeyword === "inline-block" ||
    displayKeyword === "table-cell" ||
    displayKeyword === "table-caption" ||
    displayKeyword === "flex" ||
    displayKeyword === "inline-flex" ||
    displayKeyword === "grid" ||
    displayKeyword === "inline-grid" ||
    displayKeyword === "flow-root" ||
    ((displayKeyword === "block" || displayKeyword === "list-item") &&
      !!overflow &&
      overflow !== Css.ident.visible &&
      overflow !== Css.ident.clip &&
      !Css.isDefaultingValue(overflow)) ||
    (!!parentWritingMode && writingMode !== parentWritingMode)
  );
}

/**
 * Judges if the generated box establishes a containing block for descendant
 * boxes with 'position: absolute'.
 */
export function establishesCBForAbsolute(position: Css.Ident): boolean {
  return (
    position === Css.ident.relative ||
    position === Css.ident.absolute ||
    position === Css.ident.fixed
  );
}
