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
import * as Css from "../../../src/vivliostyle/css";
import * as CssProp from "../../../src/vivliostyle/css-prop";

describe("css-prop", function () {
  describe("UrlTransformVisitor", function () {
    it("transforms only the URLs with a fragment", function () {
      const visitor = new CssProp.UrlTransformVisitor("doc.html", {
        transformHref: (url, baseURL) => `#${baseURL}-${url}`,
      });
      const transform = (url) => new Css.URL(url).visit(visitor).url;
      expect(transform("doc.html#a")).toBe("#doc.html-doc.html#a");
      // An image, even if the file is also a document of the publication
      expect(transform("cover.svg")).toBe("cover.svg");
    });
  });
});
