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

import * as Base from "../../../src/vivliostyle/base";
import * as adapt_layouthelper from "../../../src/vivliostyle/layout-helper";
import * as Vgen from "../../../src/vivliostyle/vgen";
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
  it("isSpecialInlineNodeContext() ignores `flow` in the display value (Issue #3059)", function () {
    const isSpecial = (display, vertical = false) =>
      adapt_layouthelper.isSpecialInlineNodeContext({
        display,
        vertical,
        parent: { vertical: false },
      });
    for (const display of ["inline", "inline flow", "flow inline", "block"]) {
      expect(isSpecial(display)).withContext(display).toBe(false);
    }
    expect(isSpecial("inline", true)).toBe(true);
    expect(isSpecial("inline-block")).toBe(true);
    expect(isSpecial("ruby")).toBe(true);
  });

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

  describe("limitMultiColumnBlockSize (Issue #1821)", function () {
    // A page of 300 x 100 with 10 lines of 20px after the first line, in two
    // columns of 100px
    function layoutMultiColumn({
      writingMode,
      direction,
      css = "",
      exclusionBands = [],
    }) {
      const vertical = writingMode !== "horizontal-tb";
      const layoutBox = document.createElement("div");
      layoutBox.style.cssText = `position: absolute; left: 0; top: 0; inline-size: 300px; block-size: 100px; font: 10px/20px Arial; writing-mode: ${writingMode}; direction: ${direction};`;
      layoutBox.innerHTML = `<div>first</div>
        <div style="column-count: 2; column-gap: 10px; inline-size: 210px; ${css}">${"<div>line</div>".repeat(10)}</div>`;
      document.body.appendChild(layoutBox);
      const clientLayout = new Vgen.DefaultClientLayout({
        layoutBox,
        window,
        pixelRatio: 1,
        scaleRatio: 1,
        layoutUnitPerPixel: 1,
      });
      const width = vertical ? 100 : 300;
      const boxDir = writingMode === "vertical-rl" ? -1 : 1;
      const column = {
        element: layoutBox,
        clientLayout,
        vertical,
        writingMode,
        width,
        height: vertical ? 300 : 100,
        beforeEdge: boxDir < 0 ? width : 0,
        exclusionBands,
        getBoxDir: () => boxDir,
        getBeforeEdge: (rect) =>
          vertical ? (boxDir < 0 ? rect.right : rect.left) : rect.top,
      };
      adapt_layouthelper.setAsRootColumn(column);
      adapt_layouthelper.setBrowserColumnBreaking(column);
      const multiColumn = layoutBox.lastElementChild;
      adapt_layouthelper.limitMultiColumnBlockSize(multiColumn, column);
      return { layoutBox, clientLayout, column, multiColumn };
    }

    for (const writingMode of ["horizontal-tb", "vertical-rl", "vertical-lr"]) {
      for (const direction of ["ltr", "rtl"]) {
        it(`divides the lines into pages in the order of the columns (${writingMode}, ${direction})`, function () {
          const { layoutBox, clientLayout, column, multiColumn } =
            layoutMultiColumn({ writingMode, direction });
          const lines = Array.from(multiColumn.children);
          const range = document.createRange();
          for (const getRect of [
            (line) => clientLayout.getElementClientRect(line),
            (line) => clientLayout.getElementClientRects(line)[0],
            (line) => {
              range.selectNodeContents(line);
              return clientLayout.getRangeClientRects(range)[0];
            },
          ]) {
            const pages = lines.map((line) =>
              adapt_layouthelper.checkIfBeyondColumnBreaks(
                getRect(line),
                writingMode,
              ),
            );
            expect(pages).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 1, 1]);
          }

          // Break before the ninth line
          lines.slice(8).forEach((line) => line.remove());
          adapt_layouthelper.finishBrowserColumnBreaking(column);
          expect(multiColumn.style.maxBlockSize).toBe("");
          expect(
            parseFloat(getComputedStyle(multiColumn).blockSize),
          ).toBeLessThan(82);
          // Percentage heights are still `auto` (Issue #3085)
          lines[0].style.blockSize = "100%";
          expect(getComputedStyle(lines[0]).blockSize).toBe("20px");
          layoutBox.remove();
        });
      }
    }

    for (const [css, gap] of [
      ["column-gap: normal;", 10],
      ["column-gap: 0;", 0],
      ["column-gap: 30px;", 30],
    ]) {
      it(`finds the columns with "${css}"`, function () {
        const { layoutBox, clientLayout, multiColumn } = layoutMultiColumn({
          writingMode: "horizontal-tb",
          direction: "ltr",
          css: `${css} inline-size: ${20 + gap}px;`,
        });
        // Two columns of 10px on each of the two pages
        multiColumn.innerHTML = "<div>x</div>".repeat(16);
        const pages = Array.from(multiColumn.children, (line) =>
          adapt_layouthelper.checkIfBeyondColumnBreaks(
            clientLayout.getElementClientRect(line),
            "horizontal-tb",
          ),
        );
        expect(pages).toEqual([...Array(8).fill(0), ...Array(8).fill(1)]);
        layoutBox.remove();
      });
    }

    if (Base.browserType !== "webkit") {
      return;
    }

    for (const [writingMode, pageStart] of [
      ["horizontal-tb", 0],
      ["vertical-lr", 0],
      ["vertical-rl", -100],
    ]) {
      const limit = writingMode === "horizontal-tb" ? 40 : 39.8;
      it(`ends the element before a narrow page float (Issue #3074) (${writingMode})`, function () {
        for (const [x1, y1, blockSize] of [
          [150, 60, limit],
          // Not beside a float
          [0, 60, 80],
          // Floats with the full width: before another float, and at the end
          [300, 60, limit],
          [300, 99.9, 80],
        ]) {
          const { layoutBox, multiColumn } = layoutMultiColumn({
            writingMode,
            direction: "ltr",
            exclusionBands: [
              { x1, x2: 300, y1: pageStart + y1, y2: pageStart + 100 },
            ],
          });
          expect(parseFloat(multiColumn.style.maxBlockSize)).toBeCloseTo(
            blockSize,
            1,
          );
          layoutBox.remove();
        }
      });
    }

    it("removes the margins at the page end only", function () {
      for (const [content, margins] of [
        ["<div><p>a</p><p>b</p> </div>\n", ["", "0px"]],
        ["<div><p>a</p><p>b</p></div>text", ["", ""]],
        ["<div><p>a</p><p>b</p></div>&nbsp;", ["", ""]],
        [`<div style="white-space: pre"><p>a</p><p>b</p>\n</div>`, ["", ""]],
      ]) {
        const { layoutBox, multiColumn, column } = layoutMultiColumn({
          writingMode: "horizontal-tb",
          direction: "ltr",
        });
        multiColumn.innerHTML = `<div style="height: 400px"></div>${content}`;
        adapt_layouthelper.finishBrowserColumnBreaking(column);
        expect(
          Array.from(multiColumn.querySelectorAll("p")).map(
            (p) => p.style.marginBlockEnd,
          ),
        ).toEqual(margins);
        layoutBox.remove();
      }
    });

    it("does not move the rects of positioned boxes", function () {
      for (const [html, moved] of [
        [`<div style="position: absolute; left: 230px; top: 0">a</div>`, false],
        [
          `<div style="position: absolute; left: 230px; top: 0"><p>a</p></div>`,
          false,
        ],
        [
          `<div style="position: absolute; left: 230px; top: 0" data-viv-float="left">a</div>`,
          true,
        ],
      ]) {
        const { layoutBox, clientLayout, multiColumn } = layoutMultiColumn({
          writingMode: "horizontal-tb",
          direction: "ltr",
        });
        multiColumn.insertAdjacentHTML("beforeend", html);
        const box = multiColumn.lastElementChild;
        const element = box.firstElementChild ?? box;
        const range = document.createRange();
        range.selectNodeContents(element);
        for (const rect of [
          clientLayout.getElementClientRect(element),
          clientLayout.getElementClientRects(element)[0],
          clientLayout.getRangeClientRects(range)[0],
        ]) {
          expect(rect.left > 300)
            .withContext(html)
            .toBe(moved);
        }
        layoutBox.remove();
      }
    });

    // Whether the content of the box continues on the next page. Two columns
    // have eight lines.
    for (const [name, html, continues] of [
      ["text that fits", "line<br>".repeat(7) + "line", false],
      ["text", "line<br>".repeat(8) + "line", true],
      ["inline boxes", `<b>${"line<br>".repeat(8)}</b><i>line</i>\n`, true],
      [
        "text before a positioned box",
        "line<br>".repeat(8) + `line<b style="position: absolute">b</b>`,
        true,
      ],
      [
        "a positioned box beside the columns",
        `line<b style="position: absolute; left: 230px">b</b>`,
        false,
      ],
      [
        "a line that overflows",
        `<pre>${"long".repeat(20)} <b>text</b> <i>text</i></pre>`,
        false,
      ],
      [
        "an inline box that overflows",
        `<span style="white-space: nowrap">${"long".repeat(20)} <b>text</b></span>`,
        false,
      ],
      [
        "raw text after an inline box that overflows",
        `<b style="white-space: pre">${"long".repeat(20)}</b>text`,
        false,
      ],
      [
        "a forced break",
        `a<div style="break-before: column">b</div><div style="break-before: column">c</div>`,
        true,
      ],
    ]) {
      it(`measures the end of a box with ${name}`, function () {
        const { layoutBox, clientLayout, multiColumn } = layoutMultiColumn({
          writingMode: "horizontal-tb",
          direction: "ltr",
        });
        multiColumn.innerHTML = html;
        for (const element of [
          multiColumn,
          ...multiColumn.querySelectorAll("pre, pre *, span, span *"),
        ]) {
          expect(
            adapt_layouthelper.checkIfBeyondColumnBreaks(
              clientLayout.getElementClientRect(element),
              "horizontal-tb",
            ),
          )
            .withContext(element.localName)
            .toBe(continues ? 1 : 0);
        }
        layoutBox.remove();
      });
    }

    it("measures a float that continues after its block", function () {
      const { layoutBox, clientLayout, multiColumn } = layoutMultiColumn({
        writingMode: "horizontal-tb",
        direction: "ltr",
      });
      multiColumn.innerHTML = `${"<div>line</div>".repeat(5)}
        <div><span style="float: left">${"line<br>".repeat(6)}</span>text</div>`;
      expect(
        adapt_layouthelper.checkIfBeyondColumnBreaks(
          clientLayout.getElementClientRect(multiColumn.querySelector("span")),
          "horizontal-tb",
        ),
      ).toBe(1);
      layoutBox.remove();
    });

    it("does not change a smaller specified size", function () {
      for (const [css, maxBlockSize] of [
        ["", "80px"],
        ["padding: 5px;", "75px"],
        ["padding: 5px; box-sizing: border-box;", "85px"],
        [`height: 60px;`, ""],
        [`max-height: 60px;`, ""],
        [`height: 200px;`, "80px"],
        // Its block size is the width
        ["writing-mode: vertical-rl; width: 240px; height: 60px;", ""],
        // Not divided by the browser's column breaking
        ["position: absolute; height: 200px;", ""],
      ]) {
        const { layoutBox, multiColumn } = layoutMultiColumn({
          writingMode: "horizontal-tb",
          direction: "ltr",
          css,
        });
        expect(multiColumn.style.maxBlockSize).toBe(maxBlockSize);
        layoutBox.remove();
      }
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
