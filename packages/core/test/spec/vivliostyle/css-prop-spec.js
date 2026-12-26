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
import * as CssParser from "../../../src/vivliostyle/css-parser";
import * as CssProp from "../../../src/vivliostyle/css-prop";
import * as CssTokenizer from "../../../src/vivliostyle/css-tokenizer";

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

  describe("toShape", function () {
    const context = { queryUnitSize: (unit) => ({ px: 1, em: 16 })[unit] };
    // The bounds of the shape in a box of 200px x 100px at (10, 20)
    const bounds = (text) => {
      const { points } = CssProp.toShape(
        CssParser.parseValue(null, new CssTokenizer.Tokenizer(text, null), ""),
        10,
        20,
        200,
        100,
        context,
      );
      const xs = points.map(({ x }) => x);
      const ys = points.map(({ y }) => y);
      return [
        Math.min(...xs) - 10,
        Math.min(...ys) - 20,
        Math.max(...xs) - 10,
        Math.max(...ys) - 20,
      ].map((value) => Math.round(value * 100) / 100);
    };

    it("supports the syntax of CSS Shapes (Issue #1425)", function () {
      expect(bounds("ellipse(44% 40% at 51% 54%)")).toEqual([14, 14, 190, 94]);
      expect(bounds("ellipse(1em farthest-side at left bottom)")).toEqual([
        0, 0, 16, 100,
      ]);
      expect(bounds("ellipse()")).toEqual([0, 0, 200, 100]);
      expect(bounds("circle()")).toEqual([50, 0, 150, 100]);
      expect(bounds("circle(20px)")).toEqual([80, 30, 120, 70]);
      expect(bounds("circle(20px at top)")).toEqual([80, 0, 120, 20]);
      expect(bounds("circle(20px at 0)")).toEqual([0, 30, 20, 70]);
      expect(bounds("circle(20px at center right)")).toEqual([
        180, 30, 200, 70,
      ]);
      expect(bounds("circle(20px at -50px 0)")).toEqual([0, 0, 0, 0]);
      expect(bounds("inset(10%)")).toEqual([20, 10, 180, 90]);
      expect(bounds("inset(10px 20px 0 30px round 5px)")).toEqual([
        30, 10, 180, 100,
      ]);
      expect(bounds("inset(60%)")).toEqual([120, 60, 120, 60]);
      expect(bounds("polygon(evenodd, 0 0, 50% 1em, 20px 100%)")).toEqual([
        0, 0, 100, 100,
      ]);
    });

    it("supports the old syntax", function () {
      expect(bounds("ellipse(51%, 54%, 44%, 40%)")).toEqual([14, 14, 190, 94]);
      expect(bounds("circle(50%, 50%, 20px)")).toEqual([80, 30, 120, 70]);
      expect(bounds("rectangle(10px, 20px, 50%, 50%)")).toEqual([
        10, 20, 110, 70,
      ]);
      expect(bounds("polygon(0%,30%, 50%,12%, 100%,100%)")).toEqual([
        0, 12, 200, 100,
      ]);
    });

    it("uses the box for other values", function () {
      for (const text of ["circle(20px at right 5px top 5px)", "foo()"]) {
        expect(bounds(text)).withContext(text).toEqual([0, 0, 200, 100]);
      }
    });
  });
});
