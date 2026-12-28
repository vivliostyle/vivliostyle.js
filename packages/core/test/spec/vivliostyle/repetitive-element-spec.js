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

import * as repetitiveElement from "../../../src/vivliostyle/repetitive-element";
import * as Vtree from "../../../src/vivliostyle/vtree";
import * as DomUtil from "../../util/dom";

describe("repetitive-element", function () {
  it("removes the original header with its own formatting context (Issue #3028)", function () {
    const owner =
      new repetitiveElement.RepetitiveElementsOwnerFormattingContext(
        null,
        document.createElement("div"),
      );
    owner.initializeRepetitiveElements(false);
    const createHeader = () => {
      const header = new Vtree.NodeContext(
        document.createElement("div"),
        new Vtree.NodeContext(owner.rootSourceNode, null, 0),
        0,
      );
      header.parent.formattingContext = owner;
      header.formattingContext = {};
      header.repeatOnBreak = "header";
      header.viewNode = document.createElement("div");
      document.createElement("div").appendChild(header.viewNode);
      return header;
    };
    const header = createHeader();
    owner.getRepetitiveElements().setHeaderNodeContext(header);
    const processor =
      new repetitiveElement.RepetitiveElementsOwnerLayoutProcessor();
    const other = createHeader();
    processor.startNonInlineElementNode(other);
    expect(other.viewNode.parentNode).not.toBe(null);
    processor.startNonInlineElementNode(header);
    expect(header.viewNode.parentNode).toBe(null);
  });

  it("reserves no room for elements out of the flow (Issue #1237)", function () {
    const getOffset = (style) => {
      const viewNode = document.createElement("div");
      viewNode.style.cssText = `height: 20px; ${style}`;
      DomUtil.getDummyContainer().appendChild(viewNode);
      const elements = new repetitiveElement.RepetitiveElements(
        false,
        document.createElement("div"),
      );
      elements.headerViewNode = elements.footerViewNode = viewNode;
      elements.updateHeight({
        element: document.createElement("div"),
        clientLayout: {
          getElementClientRect: (element) => element.getBoundingClientRect(),
          getElementComputedStyle: (element) =>
            window.getComputedStyle(element),
        },
        getComputedMargin: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
      });
      viewNode.remove();
      return elements.calculateOffset(null);
    };
    expect(getOffset("")).toBe(40);
    expect(getOffset("position: relative")).toBe(40);
    expect(getOffset("position: absolute")).toBe(0);
    expect(getOffset("position: fixed")).toBe(0);
  });

  describe("header kept in the view (Issue #2362)", function () {
    function createRepetitiveElements() {
      const elements = new repetitiveElement.RepetitiveElements(
        false,
        document.createElement("table"),
      );
      // Measured by updateHeight() in a layout
      elements.headerHeight = 20;
      elements.isSkipFooter = true;
      return elements;
    }

    function createHeaderInView() {
      const header = document.createElement("thead");
      DomUtil.getDummyContainer().appendChild(header);
      return header;
    }

    it("excludes the header height from the offsets while the header is in the view", function () {
      const elements = createRepetitiveElements();
      elements.enableSkippingHeader = false;
      expect(elements.calculateOffset(null)).toBe(20);
      expect(elements.calculateMinimumOffset(null)).toBe(20);

      const header = createHeaderInView();
      elements.setHeaderInView(header);
      expect(elements.calculateOffset(null)).toBe(0);
      expect(elements.calculateMinimumOffset(null)).toBe(0);
      header.remove();
    });

    it("includes the header height again when the header is gone from the view", function () {
      const elements = createRepetitiveElements();
      const header = createHeaderInView();
      elements.setHeaderInView(header);
      expect(elements.calculateOffset(null)).toBe(0);

      // The layout is retried from a position before the header
      header.remove();
      expect(elements.calculateOffset(null)).toBe(20);
    });

    it("removes the header from the view with setHeaderInView(null)", function () {
      const elements = createRepetitiveElements();
      const header = createHeaderInView();
      elements.setHeaderInView(header);
      elements.setHeaderInView(null);
      expect(header.isConnected).toBe(false);
      expect(elements.calculateOffset(null)).toBe(20);
    });

    function createTable(html) {
      const table = document.createElement("table");
      table.innerHTML = html;
      DomUtil.getDummyContainer().appendChild(table);
      return table;
    }

    function createTableFormattingContext(elements) {
      return {
        formattingContextType: "Table",
        getRepetitiveElements: () => elements,
      };
    }

    it("keeps the header in the view as an inserted copy would be", function () {
      const elements = createRepetitiveElements();
      const table = createTable(
        "<caption>Caption</caption> <colgroup><col></colgroup> " +
          "<thead><tr><th>Head</th></tr></thead>" +
          "<tbody><tr><td>Row</td></tr></tbody>",
      );
      const header = table.querySelector("thead");
      expect(
        repetitiveElement.keepHeaderInView(
          createTableFormattingContext(elements),
          header,
        ),
      ).toBe(true);
      // Displayed as a row group, so that the browser does not repeat it in
      // each column when printing, and marked as special, so that its text
      // is taken once for target-text()
      expect(header.style.display).toBe("table-row-group");
      expect(header.hasAttribute("data-adapt-spec")).toBe(true);
      expect(elements.calculateOffset(null)).toBe(0);
      table.remove();
    });

    it("does not keep a header that is not where a copy would be inserted", function () {
      const elements = createRepetitiveElements();
      const table = createTable(
        "<tbody><tr><td>Row</td></tr></tbody>" +
          "<thead><tr><th>Head</th></tr></thead>",
      );
      const header = table.querySelector("thead");
      // The HTML parser keeps the thead after the tbody here
      expect(header.previousElementSibling.localName).toBe("tbody");
      expect(
        repetitiveElement.keepHeaderInView(
          createTableFormattingContext(elements),
          header,
        ),
      ).toBe(false);
      expect(header.style.display).toBe("");
      expect(header.hasAttribute("data-adapt-spec")).toBe(false);
      expect(elements.calculateOffset(null)).toBe(20);
      table.remove();
    });

    it("forgets the header in the view for the next fragment", function () {
      const elements = createRepetitiveElements();
      const header = createHeaderInView();
      elements.setHeaderInView(header);
      elements.prepareLayoutFragment();
      expect(header.isConnected).toBe(true);
      expect(elements.calculateOffset(null)).toBe(20);
      header.remove();
    });
  });

  describe("positions in pseudo-elements (Issue #2959)", function () {
    let owner, elements;

    beforeEach(function () {
      owner = document.createElement("div");
      owner.innerHTML =
        "<p></p><table><tr><td></td></tr><tr><td></td></tr></table>";
      const rows = owner.querySelectorAll("tr");
      elements = new repetitiveElement.RepetitiveElements(
        false,
        owner.querySelector("table"),
      );
      elements.lastContentSourceNode = rows[1];
      // Measured by updateHeight() in a layout
      elements.footerHeight = 20;
      elements.footerNodePosition = {};
    });

    const createShadow = (shadowOwner, parentShadow = null) =>
      new Vtree.ShadowContext(shadowOwner, null, null, parentShadow, null);

    // The source node of a pseudo-element is not in the document.
    const createPosition = (name, shadowOwner, after, inText = false) => {
      const element = document.createElement("span");
      element.setAttribute("data-adapt-pseudo", name);
      element.textContent = "text";
      return {
        sourceNode: inText ? element.firstChild : element,
        shadowContext: createShadow(shadowOwner),
        after,
      };
    };

    function expectPosition(shadowOwner, name, offset, isAfterLastContent) {
      for (const after of [false, true]) {
        for (const inText of [false, true]) {
          const position = createPosition(name, shadowOwner, after, inText);
          expect(elements.calculateOffset(position)).toBe(offset);
          expect(elements.isAfterLastContent(position)).toBe(
            isAfterLastContent,
          );
        }
      }
    }

    it("are in the table if the element is in it", function () {
      const [first, last] = owner.querySelectorAll("td");
      for (const element of [first, last, first.parentNode]) {
        expectPosition(element, "before", 20, false);
        expectPosition(element, "after", 20, false);
      }
    });

    it("are in the table if they belong to the table", function () {
      const table = owner.querySelector("table");
      expectPosition(table, "before", 20, false);
      expectPosition(table, "after", 20, true);
    });

    it("are before or after the table if they belong to an ancestor", function () {
      expectPosition(owner, "before", 0, false);
      expectPosition(owner, "after", 20, true);
    });

    it("are around the table in a box that contains the content of an ancestor", function () {
      // e.g. the box in a table cell that contains a nested table
      const box = document.createElement("div");
      const firstLine = document.createElement("span");
      firstLine.setAttribute("data-adapt-pseudo", "first-line");
      for (const sourceNode of [box, firstLine]) {
        for (const after of [false, true]) {
          const position = {
            sourceNode,
            shadowContext: createShadow(owner),
            after,
          };
          expect(elements.calculateOffset(position)).toBe(after ? 20 : 0);
          expect(elements.isAfterLastContent(position)).toBe(after);
        }
      }
    });

    it("in nested shadow trees are in the outermost element", function () {
      // Instances of the same template in different elements
      const [sourceNode, innerOwner] = ["b", "i"].map((name) =>
        document.createElement(name),
      );
      const offsetIn = (outerOwner) =>
        elements.calculateOffset({
          sourceNode,
          shadowContext: createShadow(innerOwner, createShadow(outerOwner)),
          after: false,
        });
      expect(offsetIn(owner.querySelector("p"))).toBe(0);
      expect(offsetIn(owner.querySelector("td"))).toBe(20);
    });

    it("are not in the table if the element is before it", function () {
      expectPosition(owner.querySelector("p"), "after", 0, false);
    });

    it("in the same shadow tree as the table are compared in it", function () {
      const root = document.createElement("div");
      root.innerHTML = "<p></p><table><tr><td></td></tr></table>";
      const inShadow = new repetitiveElement.RepetitiveElements(
        false,
        root.querySelector("table"),
      );
      inShadow.footerHeight = 20;
      const offsetAt = (selector) =>
        inShadow.calculateOffset({
          sourceNode: root.querySelector(selector),
          shadowContext: createShadow(owner),
          after: false,
        });
      expect(offsetAt("td")).toBe(20);
      expect(offsetAt("p")).toBe(0);
    });
  });
});
