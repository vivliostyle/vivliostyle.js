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
 * @fileoverview Page types (the `page` property) of elements, determined from
 * their styles before they are laid out.
 */

import * as Css from "./css";
import * as Display from "./display";
import * as Exprs from "./exprs";
import * as Vtree from "./vtree";
import { CssCascade, CssStyler } from "./types";

function getValue(
  style: CssCascade.ElementStyle | null | undefined,
  name: string,
  context: Exprs.Context,
): Css.Val | null {
  const value = (style?.[name] as CssCascade.CascadeValue)?.evaluate(
    context,
    name,
  );
  return value && !Css.isDefaultingValue(value) ? value : null;
}

/**
 * @returns the `display` value of a box in the normal flow, or null if the
 *     element has no box or is out of flow
 */
export function getNormalFlowDisplay(
  style: CssCascade.ElementStyle | null | undefined,
  context: Exprs.Context,
): Css.Ident | null {
  const display = (getValue(style, "display", context) ??
    Css.ident.inline) as Css.Ident;
  if (display === Css.ident.none) {
    return null;
  }
  if (display.toString() === "contents") {
    // `position` and `float` have no effect without a box.
    return display;
  }
  const position = getValue(style, "position", context);
  const float = getValue(style, "float", context) ?? Css.ident.none;
  return Display.isRunning(position) ||
    Display.isAbsolutelyPositioned(position) ||
    float !== Css.ident.none
    ? null
    : display;
}

/**
 * @returns the page type that the `page` property specifies, or null
 */
export function getExplicitPageType(
  style: CssCascade.ElementStyle | null | undefined,
  context: Exprs.Context,
): string | null {
  const pageType = getValue(style, "page", context)?.toString();
  return !pageType || pageType.toLowerCase() === "auto" ? null : pageType;
}

/**
 * @returns the block-level element in the normal flow at the start of the
 *     content of the element, or null if the content starts otherwise
 */
export function getFirstInFlowChildElement(
  element: Element,
  styler: CssStyler.AbstractStyler,
  context: Exprs.Context,
): Element | null {
  for (let node = element.firstChild; node; node = node.nextSibling) {
    if (node.nodeType === Node.TEXT_NODE && !Vtree.canIgnore(node)) {
      return null;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const child = node as Element;
      const display = getNormalFlowDisplay(
        styler.getStyle(child, false),
        context,
      );
      if (display) {
        return Display.isInlineLevel(display) ? null : child;
      }
    }
  }
  return null;
}

/**
 * An element starts with the page type of its first in-flow child, of the
 * first in-flow child of that child, and so on. All the items of a flex
 * container with the row direction are at its start, so it has the page type
 * of the first item with one.
 *
 * @param inRow whether the parent of the element is such a container
 * @returns the descendant that specifies the page type, or null
 */
export function getStartPageTypeElement(
  element: Element,
  styler: CssStyler.AbstractStyler,
  context: Exprs.Context,
  inRow = false,
): Element | null {
  const style = styler.getStyle(element, false);
  const display = Display.normalizeDisplay(getValue(style, "display", context));
  const isRow =
    display === "contents"
      ? inRow // The children are items
      : display === "flex" &&
        !["flex-direction", "flex-flow"].some((name) =>
          /column/i.test(String(getValue(style, name, context))),
        );
  const children = isRow
    ? Array.from(element.children)
    : [getFirstInFlowChildElement(element, styler, context)];
  for (const child of children) {
    const childStyle = child && styler.getStyle(child, false);
    const childDisplay = child && getNormalFlowDisplay(childStyle, context);
    if (childDisplay && !Display.isInlineLevel(childDisplay)) {
      const found =
        getStartPageTypeElement(child, styler, context, isRow) ??
        (getExplicitPageType(childStyle, context) ? child : null);
      if (found) {
        return found;
      }
    }
  }
  return null;
}
