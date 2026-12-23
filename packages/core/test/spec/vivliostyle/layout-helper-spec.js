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
 */

import * as adapt_layouthelper from "../../../src/vivliostyle/layout-helper";
import * as DomUtil from "../../util/dom";

function createClientLayout({ lineHeight = "20px" } = {}) {
  return {
    getElementComputedStyle: () => ({ lineHeight }),
  };
}

function createElement() {
  const container = DomUtil.getDummyContainer();
  const element = document.createElement("div");
  container.appendChild(element);
  return element;
}

/**
 * Create `<div><span>...</span></div>` (with an extra `em` inside the span
 * when `innerLineHeight` is given) and return the innermost element, i.e. the
 * element containing the text.
 */
function createInlineChain({
  blockLineHeight,
  spanLineHeight,
  innerLineHeight,
}) {
  const container = DomUtil.getDummyContainer();
  const block = document.createElement("div");
  block.style.display = "block";
  block.style.lineHeight = blockLineHeight;
  const span = document.createElement("span");
  span.style.display = "inline";
  span.style.lineHeight = spanLineHeight;
  block.appendChild(span);
  let target = span;
  if (innerLineHeight !== undefined) {
    const inner = document.createElement("em");
    inner.style.display = "inline";
    inner.style.lineHeight = innerLineHeight;
    span.appendChild(inner);
    target = inner;
  }
  container.appendChild(block);
  return target;
}

function createClientLayoutFromStyles() {
  return {
    getElementComputedStyle: (element) => ({
      lineHeight: element.style.lineHeight,
      display: element.style.display,
    }),
  };
}

function createRect({ left, top, right, bottom }) {
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
  };
}

describe("layout-helper", function () {
  describe("isOutOfPagedFlow", function () {
    it("is false for in-flow content and a float that can be divided", function () {
      const element = document.createElement("div");
      expect(adapt_layouthelper.isOutOfPagedFlow(element)).toBe(false);
      element.style.float = "left";
      expect(adapt_layouthelper.isOutOfPagedFlow(element)).toBe(true);
      adapt_layouthelper.setDividedFloat(element);
      expect(adapt_layouthelper.isOutOfPagedFlow(element)).toBe(false);
      expect(adapt_layouthelper.isOutOfFlow(element)).toBe(true);
    });

    it("is true for absolutely positioned elements", function () {
      const element = document.createElement("div");
      element.style.position = "absolute";
      expect(adapt_layouthelper.isOutOfPagedFlow(element)).toBe(true);
      expect(adapt_layouthelper.isOutOfPagedFlow(null)).toBe(false);
    });
  });

  describe("isInTableMovedToLaterColumn", function () {
    function createTableCell() {
      const container = DomUtil.getDummyContainer();
      const table = document.createElement("table");
      const row = table.insertRow();
      const cell = row.insertCell();
      cell.textContent = "cell";
      container.appendChild(table);
      return { table, cell };
    }

    function createClientLayoutWithRect(element, rect) {
      return {
        getElementComputedStyle: (e) => window.getComputedStyle(e),
        getElementClientRects: (e) => (e === element ? [rect] : []),
      };
    }

    it("is true for a node in a table that starts beyond the column breaks", function () {
      const { table, cell } = createTableCell();
      const clientLayout = createClientLayoutWithRect(
        table,
        createRect({ left: 100002, top: 2, right: 100146, bottom: 90 }),
      );

      expect(
        adapt_layouthelper.isInTableMovedToLaterColumn(
          cell.firstChild,
          clientLayout,
          "horizontal-tb",
        ),
      ).toBe(true);
    });

    it("is false for a node in a table that starts in the column", function () {
      const { table, cell } = createTableCell();
      const clientLayout = createClientLayoutWithRect(
        table,
        createRect({ left: 2, top: 60, right: 146, bottom: 100090 }),
      );

      expect(
        adapt_layouthelper.isInTableMovedToLaterColumn(
          cell,
          clientLayout,
          "horizontal-tb",
        ),
      ).toBe(false);
    });

    it("is false for a node not in a table", function () {
      const element = createElement();
      const clientLayout = createClientLayoutWithRect(
        element,
        createRect({ left: 100002, top: 2, right: 100146, bottom: 90 }),
      );

      expect(
        adapt_layouthelper.isInTableMovedToLaterColumn(
          element,
          clientLayout,
          "horizontal-tb",
        ),
      ).toBe(false);
    });
  });

  describe("findAnnotatedRubyNodeContext", function () {
    const paragraph = { display: "block", parent: null };

    // Returns the node context of the ruby and the check points in it.
    function createRuby(rubyDisplay, annotationDisplay, parent = paragraph) {
      const viewNode = document.createElement("ruby");
      viewNode.innerHTML = "base<rt>text</rt>";
      const ruby = { display: rubyDisplay, parent, viewNode };
      const annotation = {
        display: annotationDisplay,
        parent: ruby,
        viewNode: viewNode.lastChild,
      };
      const baseText = { parent: ruby, viewNode: viewNode.firstChild };
      const annotationText = {
        parent: annotation,
        viewNode: viewNode.lastChild.firstChild,
      };
      return {
        ruby,
        baseText,
        annotationText,
        checkPoints: [ruby, baseText, annotation, annotationText],
      };
    }

    const find = adapt_layouthelper.findAnnotatedRubyNodeContext;

    it("finds the ruby containing the base text or the annotation text", function () {
      for (const display of ["ruby", "inline ruby"]) {
        const { ruby, baseText, annotationText, checkPoints } = createRuby(
          display,
          "ruby-text",
        );
        expect(find(baseText, checkPoints)).toBe(ruby);
        expect(find(annotationText, checkPoints)).toBe(ruby);
      }
    });

    it("ignores a ruby whose annotation is hidden or laid out as base text", function () {
      const inline = createRuby("ruby", "inline");
      expect(find(inline.baseText, inline.checkPoints)).toBe(null);
      const { ruby, baseText } = createRuby("ruby", "ruby-text");
      expect(find(baseText, [ruby, baseText])).toBe(null);
    });

    it("finds the outermost one of nested rubies", function () {
      const outer = createRuby("ruby", "ruby-text");
      const inner = createRuby("ruby", "ruby-text", outer.ruby);
      outer.ruby.viewNode.prepend(inner.ruby.viewNode);
      expect(
        find(inner.baseText, [...outer.checkPoints, ...inner.checkPoints]),
      ).toBe(outer.ruby);
    });

    it("does not find the ruby from itself or from the text around it", function () {
      const { ruby, checkPoints } = createRuby("ruby", "ruby-text");
      expect(find(ruby, checkPoints)).toBe(null);
      expect(find({ parent: paragraph }, checkPoints)).toBe(null);
    });
  });

  describe("adjustTextRectsForLineHeight", function () {
    it("shrinks a rect taller than the line-height symmetrically around its center", function () {
      const element = createElement();
      const clientLayout = createClientLayout({ lineHeight: "20px" });
      const rect = createRect({ left: 0, top: 0, right: 100, bottom: 30 });

      adapt_layouthelper.adjustTextRectsForLineHeight(
        [rect],
        element,
        clientLayout,
        false,
      );

      expect(rect.top).toBe(5);
      expect(rect.bottom).toBe(25);
      expect(rect.height).toBe(20);
      // The inline-direction size and position are unchanged.
      expect(rect.left).toBe(0);
      expect(rect.right).toBe(100);
    });

    it("leaves a rect that is not taller than the line-height unchanged", function () {
      const element = createElement();
      const clientLayout = createClientLayout({ lineHeight: "20px" });
      const rect = createRect({ left: 0, top: 2, right: 100, bottom: 18 });

      adapt_layouthelper.adjustTextRectsForLineHeight(
        [rect],
        element,
        clientLayout,
        false,
      );

      expect(rect).toEqual(
        createRect({ left: 0, top: 2, right: 100, bottom: 18 }),
      );
    });

    it("shrinks the block-direction size in vertical writing-mode", function () {
      const element = createElement();
      const clientLayout = createClientLayout({ lineHeight: "20px" });
      const rect = createRect({ left: 0, top: 0, right: 30, bottom: 100 });

      adapt_layouthelper.adjustTextRectsForLineHeight(
        [rect],
        element,
        clientLayout,
        true,
      );

      expect(rect.left).toBe(5);
      expect(rect.right).toBe(25);
      expect(rect.width).toBe(20);
      // The inline-direction size and position are unchanged.
      expect(rect.top).toBe(0);
      expect(rect.bottom).toBe(100);
    });

    it("uses the line box height: the strut of the block container", function () {
      // The block container's line-height (the strut) is larger than the
      // line-height of the span containing the text, so the line box is as
      // high as the strut.
      const span = createInlineChain({
        blockLineHeight: "30px",
        spanLineHeight: "10px",
      });
      const clientLayout = createClientLayoutFromStyles();
      const rect = createRect({ left: 0, top: 0, right: 100, bottom: 40 });

      adapt_layouthelper.adjustTextRectsForLineHeight(
        [rect],
        span,
        clientLayout,
        false,
      );

      expect(rect.top).toBe(5);
      expect(rect.bottom).toBe(35);
      expect(rect.height).toBe(30);
    });

    it("does not shrink a rect below the line box height", function () {
      // A glyph box smaller than the line box must stay unchanged even when
      // the line-height of the element containing the text is smaller.
      const span = createInlineChain({
        blockLineHeight: "30px",
        spanLineHeight: "10px",
      });
      const clientLayout = createClientLayoutFromStyles();
      const rect = createRect({ left: 0, top: 0, right: 100, bottom: 11 });

      adapt_layouthelper.adjustTextRectsForLineHeight(
        [rect],
        span,
        clientLayout,
        false,
      );

      expect(rect).toEqual(
        createRect({ left: 0, top: 0, right: 100, bottom: 11 }),
      );
    });

    it("uses the line box height: an ancestor inline box", function () {
      // A larger line-height of an inline ancestor (here the span) raises the
      // line box as well, even when the element containing the text (the em)
      // has a smaller line-height.
      const em = createInlineChain({
        blockLineHeight: "10px",
        spanLineHeight: "30px",
        innerLineHeight: "10px",
      });
      const clientLayout = createClientLayoutFromStyles();
      const rect = createRect({ left: 0, top: 0, right: 100, bottom: 40 });

      adapt_layouthelper.adjustTextRectsForLineHeight(
        [rect],
        em,
        clientLayout,
        false,
      );

      expect(rect.top).toBe(5);
      expect(rect.bottom).toBe(35);
      expect(rect.height).toBe(30);
    });

    it("leaves rects unchanged when the strut has line-height: normal", function () {
      // The used value of `normal` may be larger than the numeric
      // line-heights of the other boxes (e.g. a 10px span inside a block whose
      // strut is `normal`), so the line box height cannot be determined and
      // the rects must be left unchanged instead of being shrunk below the
      // line box.
      const span = createInlineChain({
        blockLineHeight: "normal",
        spanLineHeight: "10px",
      });
      const clientLayout = createClientLayoutFromStyles();
      const rect = createRect({ left: 0, top: 0, right: 100, bottom: 40 });

      adapt_layouthelper.adjustTextRectsForLineHeight(
        [rect],
        span,
        clientLayout,
        false,
      );

      expect(rect).toEqual(
        createRect({ left: 0, top: 0, right: 100, bottom: 40 }),
      );
    });

    it("leaves rects unchanged when an inline ancestor has line-height: normal", function () {
      const em = createInlineChain({
        blockLineHeight: "10px",
        spanLineHeight: "normal",
        innerLineHeight: "10px",
      });
      const clientLayout = createClientLayoutFromStyles();
      const rect = createRect({ left: 0, top: 0, right: 100, bottom: 40 });

      adapt_layouthelper.adjustTextRectsForLineHeight(
        [rect],
        em,
        clientLayout,
        false,
      );

      expect(rect).toEqual(
        createRect({ left: 0, top: 0, right: 100, bottom: 40 }),
      );
    });

    it("skips display: contents elements when measuring the line box", function () {
      // A `display: contents` element generates no box, so its line-height does
      // not contribute to the line box: only its child (the element containing
      // the text) and the strut of the block container do.
      const container = DomUtil.getDummyContainer();
      const block = document.createElement("div");
      block.style.display = "block";
      block.style.lineHeight = "10px";
      const contents = document.createElement("div");
      contents.style.display = "contents";
      contents.style.lineHeight = "100px";
      const span = document.createElement("span");
      span.style.display = "inline";
      span.style.lineHeight = "10px";
      contents.appendChild(span);
      block.appendChild(contents);
      container.appendChild(block);
      const clientLayout = createClientLayoutFromStyles();
      const rect = createRect({ left: 0, top: 0, right: 100, bottom: 40 });

      adapt_layouthelper.adjustTextRectsForLineHeight(
        [rect],
        span,
        clientLayout,
        false,
      );

      expect(rect.top).toBe(15);
      expect(rect.bottom).toBe(25);
      expect(rect.height).toBe(10);
    });

    it("ignores line-height: normal", function () {
      const element = createElement();
      const clientLayout = createClientLayout({ lineHeight: "normal" });
      const rect = createRect({ left: 0, top: 0, right: 100, bottom: 30 });

      adapt_layouthelper.adjustTextRectsForLineHeight(
        [rect],
        element,
        clientLayout,
        false,
      );

      expect(rect).toEqual(
        createRect({ left: 0, top: 0, right: 100, bottom: 30 }),
      );
    });

    it("ignores zero line-height", function () {
      const element = createElement();
      const clientLayout = createClientLayout({ lineHeight: "0px" });
      const rect = createRect({ left: 0, top: 0, right: 100, bottom: 30 });

      adapt_layouthelper.adjustTextRectsForLineHeight(
        [rect],
        element,
        clientLayout,
        false,
      );

      expect(rect).toEqual(
        createRect({ left: 0, top: 0, right: 100, bottom: 30 }),
      );
    });

    it("does nothing without an element or rects", function () {
      const clientLayout = createClientLayout({ lineHeight: "20px" });
      const rect = createRect({ left: 0, top: 0, right: 100, bottom: 30 });

      expect(() => {
        adapt_layouthelper.adjustTextRectsForLineHeight(
          [rect],
          null,
          clientLayout,
          false,
        );
        adapt_layouthelper.adjustTextRectsForLineHeight(
          [],
          createElement(),
          clientLayout,
          false,
        );
      }).not.toThrow();
      expect(rect).toEqual(
        createRect({ left: 0, top: 0, right: 100, bottom: 30 }),
      );
    });
  });
});
