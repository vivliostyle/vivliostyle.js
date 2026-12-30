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
 * @fileoverview The canvas background: the background of the root element (or
 * of the body element when the root has none), which is painted over the whole
 * page and positioned and sized relative to the root element's box.
 * (Issue #2615)
 */
import * as Base from "./base";
import * as Net from "./net";
import * as Vtree from "./vtree";

export const CANVAS_BACKGROUND_ATTR = "data-vivliostyle-canvas-background";
export const ROOT_ELEMENT_ATTR = "data-vivliostyle-root";

/** Split a computed value, but not in parentheses and quotation marks. */
function split(value: string, separator: "," | " "): string[] {
  const parts = [""];
  let depth = 0;
  for (const token of value.match(/"[^"\\]*(?:\\.[^"\\]*)*"|./g) ?? []) {
    if (token === separator && depth === 0) {
      parts.push("");
    } else {
      depth += token === "(" ? 1 : token === ")" ? -1 : 0;
      parts[parts.length - 1] += token;
    }
  }
  return parts.map((part) => part.trim());
}

type Box = { left: number; top: number; width: number; height: number };

/**
 * The box of an element selected by `background-origin` (border-box,
 * padding-box or content-box).
 */
function getBox(
  rect: Vtree.ClientRect,
  style: CSSStyleDeclaration,
  origin: string,
): Box {
  let left = rect.left;
  let top = rect.top;
  let right = rect.right;
  let bottom = rect.bottom;
  if (origin !== "border-box") {
    left += parseFloat(style.borderLeftWidth) || 0;
    top += parseFloat(style.borderTopWidth) || 0;
    right -= parseFloat(style.borderRightWidth) || 0;
    bottom -= parseFloat(style.borderBottomWidth) || 0;
    if (origin === "content-box") {
      left += parseFloat(style.paddingLeft) || 0;
      top += parseFloat(style.paddingTop) || 0;
      right -= parseFloat(style.paddingRight) || 0;
      bottom -= parseFloat(style.paddingBottom) || 0;
    }
  }
  return { left, top, width: right - left, height: bottom - top };
}

/**
 * Round a length to 1/10000 px, fine enough not to move a half-pixel edge.
 */
function round(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/**
 * Convert a length or a percentage position in one axis from the root
 * element's positioning area to the page's positioning area. `offset` is the
 * distance of the root's positioning area from the page's, and `rootSize` and
 * `pageSize` are their sizes in the axis. Percentages refer to the positioning
 * area minus the image size, so the difference between the areas adds the same
 * share of `rootSize - pageSize` as the percentage.
 */
function convertPosition(
  value: string,
  offset: number,
  rootSize: number,
  pageSize: number,
): string {
  // Convert percentages inside the expression before adding the offset, so
  // that min(), max() and clamp() choose about the root element's positioning
  // area: in the page's area a term p% means p/100 * (pageSize - imageSize),
  // so calc(p% + p/100 * (rootSize - pageSize)px) means the same in the root
  // element's area. (Review: Convert percentages before adding the root offset)
  const areaDelta = rootSize - pageSize;
  const converted = value.replace(/(-?[\d.]+)%/g, (percentage, num) => {
    const shift = (parseFloat(num) / 100) * areaDelta;
    return Math.abs(shift) < 0.005
      ? percentage
      : `calc(${percentage} + ${round(shift)}px)`;
  });
  if (Math.abs(offset) < 0.005) {
    return converted;
  }
  return `calc(${converted} + ${round(offset)}px)`;
}

/**
 * Convert a background-size value of one layer from the root element's
 * positioning area to the page's. A gradient has no intrinsic dimensions, so
 * its `auto` dimensions are the positioning area size, and `cover`/`contain`
 * are that size too.
 */
function convertSize(
  value: string,
  rootWidth: number,
  rootHeight: number,
  isGradient: boolean,
): string {
  if (value === "cover" || value === "contain") {
    return isGradient ? `${round(rootWidth)}px ${round(rootHeight)}px` : value;
  }
  if (!/%/.test(value) && (value === "auto" || value === "auto auto")) {
    return isGradient ? `${round(rootWidth)}px ${round(rootHeight)}px` : value;
  }
  const [widthValue = "auto", heightValue = "auto"] = split(value, " ");
  const convert = (part: string, areaSize: number) => {
    if (part === "auto") {
      return isGradient ? `${round(areaSize)}px` : "auto";
    }
    return part.replace(
      /(-?[\d.]+)%/g,
      (_, num) => `${round((parseFloat(num) / 100) * areaSize)}px`,
    );
  };
  const width = convert(widthValue, rootWidth);
  const height = convert(heightValue, rootHeight);
  return `${width} ${height}`;
}

/**
 * Position and size the canvas background on a page relative to the root
 * element's box, as CSS Backgrounds 3 §2.11.1 requires, instead of relative to
 * the page area or page box that paints it. Called after the page layout is
 * done, when the box of the root element on the page is known.
 */
export function positionCanvasBackground(
  page: Vtree.Page,
  clientLayout: Vtree.ClientLayout,
): void {
  const element = page.container.querySelector<HTMLElement>(
    `[${CANVAS_BACKGROUND_ATTR}]`,
  );
  const rootElement = page.container.querySelector<HTMLElement>(
    `[${ROOT_ELEMENT_ATTR}]`,
  );
  if (!element || !rootElement) {
    return;
  }
  const style = clientLayout.getElementComputedStyle(element);
  const rootStyle = clientLayout.getElementComputedStyle(rootElement);
  if (style.display === "none" || rootStyle.display === "none") {
    return;
  }

  const images = split(style.backgroundImage, ",");
  if (!images.length || images.every((image) => image === "none")) {
    return;
  }
  const layer = (value: string, index: number) => {
    const list = split(value, ",");
    return list[index % list.length] ?? "";
  };
  const getLayers = (value: string) => images.map((_, i) => layer(value, i));
  const origins = getLayers(style.backgroundOrigin);
  const attachments = getLayers(style.backgroundAttachment);
  const sizes = getLayers(style.backgroundSize);
  const positionsX = getLayers(style.backgroundPositionX);
  const positionsY = getLayers(style.backgroundPositionY);

  const rect = clientLayout.getElementClientRect(element);
  const rootRect = clientLayout.getElementClientRect(rootElement);
  const setSizes = () =>
    Base.setCSSProperty(element, "background-size", sizes.join(", "));

  images.forEach((image, i) => {
    if (!image || image === "none" || attachments[i] === "fixed") {
      return;
    }
    const origin = origins[i];
    const rootBox = getBox(rootRect, rootStyle, origin);
    const pageBox = getBox(rect, style, origin);
    const offsetX = rootBox.left - pageBox.left;
    const offsetY = rootBox.top - pageBox.top;
    const isGradient = /^[-\w]*gradient\(/.test(image);

    positionsX[i] = convertPosition(
      positionsX[i],
      offsetX,
      rootBox.width,
      pageBox.width,
    );
    positionsY[i] = convertPosition(
      positionsY[i],
      offsetY,
      rootBox.height,
      pageBox.height,
    );

    const size = sizes[i];
    if (size === "cover" || size === "contain") {
      if (isGradient) {
        sizes[i] = convertSize(size, rootBox.width, rootBox.height, true);
      } else {
        const url = /^url\("(.*)"\)$/.exec(image)?.[1].replace(/\\(.)/g, "$1");
        if (url) {
          const img = new Image();
          img.addEventListener("load", () => {
            const { naturalWidth, naturalHeight } = img;
            if (naturalWidth && naturalHeight) {
              const ratio = Math[size === "cover" ? "max" : "min"](
                rootBox.width / naturalWidth,
                rootBox.height / naturalHeight,
              );
              sizes[i] =
                `${round(naturalWidth * ratio)}px ` +
                `${round(naturalHeight * ratio)}px`;
              setSizes();
            }
          });
          page.fetchers.push(Net.loadElement(img, url));
        }
      }
    } else {
      sizes[i] = convertSize(size, rootBox.width, rootBox.height, isGradient);
    }
  });

  // Set the two axes, not the `background-position` shorthand: the browser
  // treats the shorthand as a shorthand of these, and the longhands are what
  // the axes above were read from, possibly set by the author.
  Base.setCSSProperty(element, "background-position-x", positionsX.join(", "));
  Base.setCSSProperty(element, "background-position-y", positionsY.join(", "));
  setSizes();
}
