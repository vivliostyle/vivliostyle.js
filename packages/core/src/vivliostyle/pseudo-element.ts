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
 * @fileoverview PseudoElement - CSS pseudo elements.
 */
import * as Base from "./base";
import * as Css from "./css";
import * as CssCascade from "./css-cascade";
import * as CssStyler from "./css-styler";
import * as Exprs from "./exprs";
import * as Vtree from "./vtree";
import { PseudoElement } from "./types";

export const document = new DOMParser().parseFromString(
  `<root xmlns="${Base.NS.SHADOW}"/>`,
  "text/xml",
);

/**
 * Pseudoelement names in the order they should be inserted in the shadow DOM,
 * empty string is the place where the element's DOM children are processed.
 */
export const pseudoNames = [
  "footnote-marker",
  "marker",
  "first-5-lines",
  "first-4-lines",
  "first-3-lines",
  "first-2-lines",
  "first-line",
  "first-letter",
  "before",
  "footnote-call",
  "",
  /* content */
  "after",
];

export const PSEUDO_ATTR = "data-adapt-pseudo";

export function getPseudoName(element: Element): string {
  return element.getAttribute(PSEUDO_ATTR) || "";
}

export function setPseudoName(element: Element, name: string): void {
  element.setAttribute(PSEUDO_ATTR, name);
}

export class PseudoelementStyler implements PseudoElement.PseudoelementStyler {
  contentProcessed: { [key: string]: boolean } = {};

  // The ::after style is first asked for only after all of the element's
  // descendants are processed.
  private afterStyleTaken = false;

  constructor(
    public readonly element: Element,
    public style: CssCascade.ElementStyle,
    public readonly styler: CssStyler.AbstractStyler,
    public readonly context: Exprs.Context,
    public readonly exprContentListener: Vtree.ExprContentListener,
  ) {}

  /** @override */
  getStyle(element: Element, deep: boolean): CssCascade.ElementStyle {
    const pseudoName = getPseudoName(element);
    if (!this.afterStyleTaken && pseudoName?.endsWith("after")) {
      this.style = this.styler.getStyle(this.element, true);
      this.afterStyleTaken = true;
    }
    const pseudoMap = CssCascade.getStyleMap(this.style, "_pseudos");
    const style = pseudoMap?.[pseudoName] || ({} as CssCascade.ElementStyle);
    if (pseudoName.startsWith("first-") && !style["x-first-pseudo"]) {
      let nest = 1;
      let r: RegExpMatchArray | null;
      if (pseudoName == "first-letter") {
        nest = 0;
      } else if ((r = pseudoName.match(/^first-([0-9]+)-lines$/)) != null) {
        nest = (r[1] as any) - 0;
      }
      style["x-first-pseudo"] = new CssCascade.CascadeValue(
        new Css.Int(nest),
        0,
      );
    }
    return style;
  }

  /** @override */
  processContent(
    element: Element,
    styles: { [key: string]: Css.Val },
    nodeContext: Vtree.NodeContext,
  ) {
    const pseudoName = getPseudoName(element);
    if (!this.contentProcessed[pseudoName]) {
      this.contentProcessed[pseudoName] = true;
      let target = element;
      if (pseudoName === "marker") {
        target = processMarker(element, styles);
      }
      const contentVal = styles["content"];
      if (
        Vtree.nonTrivialContent(contentVal) &&
        // The view element shows it (see ViewFactory.createElementView())
        !(Vtree.getReplacingImage(contentVal) instanceof Css.Func)
      ) {
        contentVal.visit(
          new Vtree.ContentPropertyHandler(
            target,
            this.context,
            contentVal,
            this.exprContentListener,
          ),
        );
      }
    }
  }
}

export const MARKER_OUTSIDE_CLASS = "_viv-marker-outside";
export const MARKER_OUTSIDE_CONTENT_CLASS = "_viv-marker-outside-content";
export const MARKER_IMAGE_CLASS = "_viv-marker-image";

/**
 * ::marker generated as an element (see
 * CascadeInstance.processMarkerElementProps()). Return the element that
 * receives the marker content. The content of an outside marker is wrapped
 * in a single flex item of the zero-size inline-flex marker box, so that it
 * overflows the box on the start side. The image of `list-style-image`, the
 * first item of the content, is shown by the native ::marker of a list item
 * in the marker box, followed by the rest of the content, a space.
 */
function processMarker(
  element: Element,
  styles: { [key: string]: Css.Val },
): Element {
  const outside = styles["list-style-position"] === Css.ident.outside;
  delete styles["list-style-position"];
  const items =
    styles["content"] instanceof Css.SpaceList ? styles["content"].values : [];
  const image = items[0] instanceof Css.Str ? null : items[0];
  if (!outside && !image) {
    return element;
  }
  const content = element.ownerDocument.createElementNS(Base.NS.XHTML, "span");
  if (outside) {
    element.classList.add(MARKER_OUTSIDE_CLASS);
    content.classList.add(MARKER_OUTSIDE_CONTENT_CLASS);
  }
  if (image) {
    content.classList.add(MARKER_IMAGE_CLASS);
    styles["content"] = new Css.SpaceList(items.slice(1));
  }
  element.appendChild(content);
  return content;
}
