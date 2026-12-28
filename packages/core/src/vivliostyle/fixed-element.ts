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
 * @fileoverview Fixed positioning, i.e. `position: fixed`.
 */
import * as Base from "./base";
import * as Counters from "./counters";
import * as CssCascade from "./css-cascade";
import { isTransformed } from "./fixed-background";
import * as Vtree from "./vtree";

/** Set on the elements with `position: fixed`, not on running elements */
export const FIXED_ELEMENT_ATTR = "data-viv-fixed";

const COPY_ATTR = "data-viv-fixed-copy";

type FixedElement = {
  element: HTMLElement;
  /** Identifies the element in the source document */
  key: string;
  /** Element offset in the source document */
  offset: number;
  pageIndex: number;
  /** The position of the box if it is not specified */
  staticPosition: { left?: string; top?: string };
};

function getKey(element: Element): string {
  const offset = element
    .closest(`[${Base.ELEMENT_OFFSET_ATTR}]`)
    ?.getAttribute(Base.ELEMENT_OFFSET_ATTR);
  return `${offset} ${element.getAttribute("data-adapt-pseudo") ?? ""}`;
}

/**
 * The elements with `position: fixed` in a document. They are displayed on all
 * pages of the document. Since they do not affect the layout, copies are added
 * to the other pages when the page with the element is finished, and to each
 * page finished later. (Issue #563)
 */
export class FixedElements {
  private readonly elements = new Map<string, FixedElement>();
  private readonly pages: {
    page: Vtree.Page;
    counters: CssCascade.CounterValues;
  }[] = [];

  /** @param pageIndex The index of the page in the document */
  finishPage(
    page: Vtree.Page,
    pageIndex: number,
    counterStore: Counters.CounterStore,
    clientLayout: Vtree.ClientLayout,
  ): void {
    const container = page.pageAreaElement?.parentElement;
    if (!container) {
      return;
    }
    this.pages[pageIndex] = {
      page,
      counters: Counters.cloneCounterValues(counterStore.currentPageCounters),
    };
    const newElements: FixedElement[] = [];
    for (const element of container.querySelectorAll<HTMLElement>(
      `[${FIXED_ELEMENT_ATTR}]`,
    )) {
      const { offsetParent, parentElement } = element;
      if (
        // The containing block is another one, e.g. a transformed element.
        (offsetParent === undefined // not an HTML element
          ? isTransformed(parentElement, page, clientLayout)
          : offsetParent !== container) ||
        // It is copied with the outer fixed or running element.
        container.contains(parentElement.closest('[style*="position: fixed"]'))
      ) {
        continue;
      }
      const { style } = element;
      const isAuto = (value: string) => !value || value === "auto";
      const rect = clientLayout.getElementClientRect(element);
      const containerRect = clientLayout.getElementClientRect(container);
      const { marginLeft, marginTop } =
        clientLayout.getElementComputedStyle(element);
      const staticPosition: FixedElement["staticPosition"] = {};
      if (isAuto(style.left) && isAuto(style.right)) {
        staticPosition.left = `${rect.left - containerRect.left - parseFloat(marginLeft)}px`;
      }
      if (isAuto(style.top) && isAuto(style.bottom)) {
        staticPosition.top = `${rect.top - containerRect.top - parseFloat(marginTop)}px`;
      }
      const key = getKey(element);
      const fixedElement: FixedElement = {
        element,
        key,
        offset: parseInt(key, 10),
        pageIndex,
        staticPosition,
      };
      this.elements.set(key, fixedElement);
      newElements.push(fixedElement);
    }
    const byOffset = (a: FixedElement, b: FixedElement) => a.offset - b.offset;
    newElements.sort(byOffset);
    this.pages.forEach((_, i) => {
      if (i !== pageIndex) {
        this.addCopies(i, newElements, counterStore);
      }
    });
    this.addCopies(
      pageIndex,
      [...this.elements.values()].sort(byOffset),
      counterStore,
    );
  }

  /** @param fixedElements Sorted in the order of the source */
  private addCopies(
    pageIndex: number,
    fixedElements: FixedElement[],
    counterStore: Counters.CounterStore,
  ): void {
    if (!fixedElements.length) {
      return;
    }
    const { page, counters } = this.pages[pageIndex];
    const { pageAreaElement } = page;
    const container = pageAreaElement.parentElement;
    const keysOnPage = new Set(
      [...container.querySelectorAll(`[${FIXED_ELEMENT_ATTR}]`)].map(getKey),
    );
    for (const fixedElement of fixedElements) {
      const { element, key, offset, staticPosition } = fixedElement;
      pageAreaElement
        .querySelector(`:scope > [${COPY_ATTR}="${key}"]`)
        ?.remove();
      if (keysOnPage.has(key)) {
        continue;
      }
      const copy = element.cloneNode(true) as HTMLElement;
      copy.setAttribute(COPY_ATTR, key);
      Object.assign(copy.style, staticPosition);
      for (const node of [copy, ...copy.querySelectorAll("*")]) {
        node.removeAttribute(FIXED_ELEMENT_ATTR);
        node.removeAttribute(Base.ELEMENT_OFFSET_ATTR);
        if (node.localName === "a") {
          node.addEventListener("click", page.hrefHandler, false);
        }
      }
      counterStore.updateCopiedElement(copy, counters);
      // Copies of elements from earlier pages are before the content, others
      // after it, both in the order of the source, i.e. the painting order.
      const children = [...pageAreaElement.children];
      const contentIndex = children.findIndex(
        (child) => !child.hasAttribute(COPY_ATTR),
      );
      const [siblings, end] =
        fixedElement.pageIndex < pageIndex && contentIndex >= 0
          ? [children.slice(0, contentIndex), children[contentIndex]]
          : [children.slice(contentIndex + 1), null];
      const next = siblings.find(
        (sibling) => parseInt(sibling.getAttribute(COPY_ATTR), 10) > offset,
      );
      pageAreaElement.insertBefore(copy, next ?? end);
    }
  }
}
