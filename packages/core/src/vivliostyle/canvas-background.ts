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

/** Get the URL painted by a url() or image-set() layer. For image-set(), this
 * is the candidate the page's pixel ratio selects. */
function getImageUrl(image: string): string | null {
  const match = /^url\("((?:[^"\\]|\\.)*)"\)$/.exec(image);
  if (match) {
    return match[1].replace(/\\(.)/g, "$1");
  }
  if (!image.startsWith("image-set(")) {
    return null;
  }
  const candidates: { url: string; density: number }[] = [];
  for (const candidate of split(image.slice("image-set(".length, -1), ",")) {
    const candidateMatch =
      /^url\("((?:[^"\\]|\\.)*)"\)(?:\s+([\d.]+)(?:dppx|x))?/.exec(candidate);
    if (candidateMatch) {
      candidates.push({
        url: candidateMatch[1].replace(/\\(.)/g, "$1"),
        density: candidateMatch[2] ? parseFloat(candidateMatch[2]) : 1,
      });
    }
  }
  if (!candidates.length) {
    return null;
  }
  const ratio = window.devicePixelRatio || 1;
  const sufficient = candidates.filter((c) => c.density >= ratio);
  const chosen = sufficient.length
    ? sufficient.reduce((a, b) => (a.density <= b.density ? a : b))
    : candidates.reduce((a, b) => (a.density >= b.density ? a : b));
  return chosen.url;
}

/** Resolve a converted length, possibly a calc() expression, to pixels. */
function resolveLength(value: string, doc: Document | null): number | null {
  const pxMatch = /^(-?[\d.]+)px$/.exec(value.trim());
  if (pxMatch) {
    return parseFloat(pxMatch[1]);
  }
  if (!doc) {
    return null;
  }
  const host = doc.body ?? doc.documentElement;
  if (!host) {
    return null;
  }
  const probe = doc.createElement("div");
  probe.style.cssText =
    "position:absolute;visibility:hidden;pointer-events:none;";
  probe.style.width = value;
  host.appendChild(probe);
  const computed = doc.defaultView?.getComputedStyle(probe).width ?? "";
  probe.remove();
  const resolved = parseFloat(computed);
  return Number.isFinite(resolved) && /px$/.test(computed) ? resolved : null;
}

/**
 * Resolve `background-repeat: round` against the root element's box: the
 * browser would otherwise round tiles against the page area. Calculated sizes
 * are resolved to used lengths before fitting, and auto dimensions keep their
 * intrinsic aspect ratio when the other axis is rounded. Returns the adjusted
 * size and the repeat value to use so the browser does not round the adjusted
 * tile again. (Review: Resolve round background tiles against the root box)
 */
function roundToTiles(
  sizeValue: string,
  repeatValue: string,
  rootWidth: number,
  rootHeight: number,
  natural: { width: number; height: number } | null,
  doc: Document | null,
): [string, string] {
  const [xRepeat = "repeat", yRepeat = xRepeat] = split(repeatValue, " ");
  const [xSize = "auto", ySize = "auto"] = split(sizeValue, " ");
  const autoWidth = xSize === "auto";
  const autoHeight = ySize === "auto";
  let width = xSize;
  let height = ySize;
  if (natural && (autoWidth || autoHeight)) {
    if (autoWidth && autoHeight) {
      width = `${round(natural.width)}px`;
      height = `${round(natural.height)}px`;
    } else if (autoWidth) {
      const h = resolveLength(height, doc);
      if (h !== null) {
        width = `${round((h * natural.width) / natural.height)}px`;
      }
    } else {
      const w = resolveLength(width, doc);
      if (w !== null) {
        height = `${round((w * natural.height) / natural.width)}px`;
      }
    }
  }
  let repeatX = xRepeat;
  let repeatY = yRepeat;
  const fit = (
    value: string,
    areaSize: number,
  ): { size: string; fitted: boolean } => {
    const tile = resolveLength(value, doc);
    if (tile === null || tile <= 0 || areaSize <= 0) {
      return { size: value, fitted: false };
    }
    const count = Math.max(1, Math.round(areaSize / tile));
    return { size: `${round(areaSize / count)}px`, fitted: true };
  };
  if (repeatX === "round" && width !== "auto") {
    const fitted = fit(width, rootWidth);
    width = fitted.size;
    if (fitted.fitted) {
      repeatX = "repeat";
      if (autoHeight && natural) {
        const w = resolveLength(width, doc);
        if (w !== null) {
          height = `${round((w * natural.height) / natural.width)}px`;
        }
      }
    }
  }
  if (repeatY === "round" && height !== "auto") {
    const fitted = fit(height, rootHeight);
    height = fitted.size;
    if (fitted.fitted) {
      repeatY = "repeat";
      if (autoWidth && natural) {
        const h = resolveLength(height, doc);
        if (h !== null) {
          width = `${round((h * natural.width) / natural.height)}px`;
        }
      }
    }
  }
  const repeat = repeatX === repeatY ? repeatX : `${repeatX} ${repeatY}`;
  return [`${width} ${height}`, repeat];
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
  const repeats = getLayers(style.backgroundRepeat);
  const positionsX = getLayers(style.backgroundPositionX);
  const positionsY = getLayers(style.backgroundPositionY);

  const rect = clientLayout.getElementClientRect(element);
  const rootRect = clientLayout.getElementClientRect(rootElement);
  const setSizes = () =>
    Base.setCSSProperty(element, "background-size", sizes.join(", "));
  const setRepeats = () =>
    Base.setCSSProperty(element, "background-repeat", repeats.join(", "));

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
    const url = isGradient ? null : getImageUrl(image);
    const size = sizes[i];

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

    const hasRound = /(^|\s)round(\s|$)/.test(repeats[i] ?? "");
    const applySize = (
      value: string,
      natural: { width: number; height: number } | null = null,
    ) => {
      if (hasRound) {
        const [roundSize, roundRepeat] = roundToTiles(
          value,
          repeats[i],
          rootBox.width,
          rootBox.height,
          natural,
          element.ownerDocument,
        );
        sizes[i] = roundSize;
        repeats[i] = roundRepeat;
        setRepeats();
      } else {
        sizes[i] = value;
      }
      setSizes();
    };

    if (size === "cover" || size === "contain") {
      if (isGradient) {
        applySize(convertSize(size, rootBox.width, rootBox.height, true));
      } else if (url) {
        const img = new Image();
        img.addEventListener("load", () => {
          const { naturalWidth, naturalHeight } = img;
          if (naturalWidth && naturalHeight) {
            const ratio = Math[size === "cover" ? "max" : "min"](
              rootBox.width / naturalWidth,
              rootBox.height / naturalHeight,
            );
            applySize(
              `${round(naturalWidth * ratio)}px ` +
                `${round(naturalHeight * ratio)}px`,
            );
          }
        });
        page.fetchers.push(Net.loadElement(img, url));
      }
    } else {
      const converted = convertSize(
        size,
        rootBox.width,
        rootBox.height,
        isGradient,
      );
      if (url && hasRound && /\bauto\b/.test(converted)) {
        const img = new Image();
        img.addEventListener("load", () => {
          const { naturalWidth, naturalHeight } = img;
          if (naturalWidth && naturalHeight) {
            applySize(converted, {
              width: naturalWidth,
              height: naturalHeight,
            });
          }
        });
        page.fetchers.push(Net.loadElement(img, url));
      } else {
        applySize(converted);
      }
    }
  });

  // Set the two axes, not the `background-position` shorthand: the browser
  // treats the shorthand as a shorthand of these, and the longhands are what
  // the axes above were read from, possibly set by the author.
  Base.setCSSProperty(element, "background-position-x", positionsX.join(", "));
  Base.setCSSProperty(element, "background-position-y", positionsY.join(", "));
  setSizes();
}
