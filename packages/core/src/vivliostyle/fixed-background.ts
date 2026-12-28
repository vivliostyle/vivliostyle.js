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
 * @fileoverview Fixed backgrounds, i.e. `background-attachment: fixed`.
 */
import * as Base from "./base";
import * as Css from "./css";
import * as Net from "./net";
import * as Vtree from "./vtree";

const FIXED_BACKGROUND_ATTR = "data-viv-fixed-background";

/**
 * Mark an element with a background that is or may be fixed, for
 * positionFixedBackgrounds().
 */
export function markFixedBackground(
  element: Element,
  attachment: Css.Val | null | undefined,
): void {
  if (/\b(fixed|inherit)\b/i.test(String(attachment))) {
    element.setAttribute(FIXED_BACKGROUND_ATTR, "");
  }
}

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

/** Whether the element or an ancestor of it on the page is transformed */
export function isTransformed(
  element: Element,
  page: Vtree.Page,
  clientLayout: Vtree.ClientLayout,
): boolean {
  for (let e = element; e && e !== page.container; e = e.parentElement) {
    const { transform, translate, rotate, scale, willChange } =
      clientLayout.getElementComputedStyle(e);
    if (
      [transform, translate, rotate, scale].some((v) => v && v !== "none") ||
      /\btransform\b/.test(willChange)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Position the fixed backgrounds on a page whose layout is finished relative to
 * the page box, including the page margins. Browsers treat them as `scroll`,
 * because the pages are in a transformed container. (Issue #2579)
 *
 * This is not for transformed elements, whose background is not fixed in
 * browsers either, and not for elements divided into lines or columns, which
 * would need a different position for each part.
 */
export function positionFixedBackgrounds(
  page: Vtree.Page,
  clientLayout: Vtree.ClientLayout,
): void {
  const elements = page.container.querySelectorAll(
    `[${FIXED_BACKGROUND_ATTR}]`,
  );
  if (!elements.length) {
    return;
  }
  const bleedBoxRect = clientLayout.getElementClientRect(page.bleedBox);
  const bleed = parseFloat(
    clientLayout.getElementComputedStyle(page.bleedBox).paddingTop,
  );
  const pageLeft = bleedBoxRect.left + bleed;
  const pageTop = bleedBoxRect.top + bleed;
  const pageWidth = bleedBoxRect.width - bleed * 2;
  const pageHeight = bleedBoxRect.height - bleed * 2;

  // Descendants first, because they may inherit the values changed here
  for (const element of [...elements].reverse()) {
    const style = clientLayout.getElementComputedStyle(element);
    const rects = clientLayout.getElementClientRects(element);
    if (
      !/\bfixed\b/.test(style.backgroundAttachment) ||
      !rects.length || // not displayed
      // In Firefox, the rect of a table is followed by those of its captions.
      (rects.length > 1 && !/table$/.test(style.display)) ||
      isTransformed(element, page, clientLayout)
    ) {
      continue;
    }
    const { left, top, width, height } = rects[0];
    const images = split(style.backgroundImage, ",");
    const getLayers = (value: string) => {
      const layers = split(value, ",");
      return images.map((_, i) => layers[i % layers.length]);
    };
    const attachments = getLayers(style.backgroundAttachment);
    const origins = getLayers(style.backgroundOrigin);
    const sizes = getLayers(style.backgroundSize);
    const positionsX = getLayers(style.backgroundPositionX);
    const positionsY = getLayers(style.backgroundPositionY);
    const setSizes = () =>
      Base.setCSSProperty(element, "background-size", sizes.join());

    images.forEach((image, i) => {
      if (attachments[i] !== "fixed") {
        return;
      }
      // Percentages of a position refer to the size of the positioning area,
      // which is the border box of the element now, minus that of the image.
      const getPosition = (
        position: string,
        pageSize: number,
        size: number,
        offset: number,
      ) => {
        const value = position.replace(
          /-?[\d.]+%/g,
          (p) => `(${p} + ${(parseFloat(p) / 100) * (pageSize - size)}px)`,
        );
        return `calc(${value} - ${offset}px)`;
      };
      attachments[i] = "scroll";
      origins[i] = "border-box";
      positionsX[i] = getPosition(
        positionsX[i],
        pageWidth,
        width,
        left - pageLeft,
      );
      positionsY[i] = getPosition(
        positionsY[i],
        pageHeight,
        height,
        top - pageTop,
      );

      const isGradient = /^[-\w]*gradient\(/.test(image);
      const size = sizes[i];
      if (size !== "cover" && size !== "contain") {
        const [sizeX, sizeY = "auto"] = split(size, " ");
        const getSize = (value: string, pageSize: number) =>
          value === "auto" && isGradient
            ? `${pageSize}px`
            : value.replace(
                /([\d.]+)%/g,
                (_, num: string) => `${(parseFloat(num) / 100) * pageSize}px`,
              );
        sizes[i] = `${getSize(sizeX, pageWidth)} ${getSize(sizeY, pageHeight)}`;
      } else if (isGradient) {
        sizes[i] = `${pageWidth}px ${pageHeight}px`;
      } else {
        const url = /^url\("(.*)"\)$/.exec(image)?.[1].replace(/\\(.)/g, "$1");
        if (url) {
          const img = new Image();
          img.addEventListener("load", () => {
            const { naturalWidth, naturalHeight } = img;
            if (naturalWidth && naturalHeight) {
              const ratio = Math[size === "cover" ? "max" : "min"](
                pageWidth / naturalWidth,
                pageHeight / naturalHeight,
              );
              sizes[i] = `${naturalWidth * ratio}px ${naturalHeight * ratio}px`;
              setSizes();
            }
          });
          page.fetchers.push(Net.loadElement(img, url));
        }
      }
    });
    Base.setCSSProperty(element, "background-attachment", attachments.join());
    Base.setCSSProperty(element, "background-origin", origins.join());
    Base.setCSSProperty(
      element,
      "background-position",
      positionsX.map((x, i) => `${x} ${positionsY[i]}`).join(),
    );
    setSizes();
  }
}
