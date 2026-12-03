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
