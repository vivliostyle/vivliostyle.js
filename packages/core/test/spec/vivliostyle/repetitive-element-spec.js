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
import * as DomUtil from "../../util/dom";

describe("repetitive-element", function () {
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
});
