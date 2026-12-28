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
import * as Css from "../../../src/vivliostyle/css";
import * as CssCascade from "../../../src/vivliostyle/css-cascade";
import * as CssStyler from "../../../src/vivliostyle/css-styler";
import * as Exprs from "../../../src/vivliostyle/exprs";

describe("css-styler", function () {
  describe("counter snapshots at the end of an element (Issue #2419)", function () {
    function createStyler(counters) {
      const styler = Object.create(CssStyler.Styler.prototype);
      styler.counterSnapshots = [];
      styler.initialCounters = { chapter: [0] };
      styler.cascade = {
        counters,
        counterResets: Object.create(null),
      };
      styler.lastOffset = 0;
      return styler;
    }

    it("records the counters when the scope of a nested counter ends", function () {
      const counters = { chapter: [2, 10] };
      const styler = createStyler(counters);
      styler.recordCounterSnapshot(5, counters, ["chapter"]);

      // A child element without counter changes ends.
      styler.lastOffset = 9;
      styler["recordCounterSnapshotAtElementEnd"]();
      expect(styler.counterSnapshots.length).toBe(1);

      // The element that created the nested counter ends.
      counters["chapter"] = [2];
      styler.lastOffset = 12;
      styler["recordCounterSnapshotAtElementEnd"]();
      expect(styler.counterSnapshots.length).toBe(2);
      expect(styler.getCounterSnapshotAtOffset(20).counters).toEqual({
        chapter: [2],
      });
      // A page starting inside the element still takes the nested counter.
      expect(styler.getCounterSnapshotAtOffset(11).counters).toEqual({
        chapter: [2, 10],
      });
    });

    it("puts the end of an element before the next element at the same offset", function () {
      const counters = { page: [1] };
      const styler = createStyler(counters);
      styler.recordCounterSnapshot(5, counters, ["page"]);

      // The ::after of the element sets the counter, and the next element
      // starts right at the end of the element.
      counters["page"] = [20];
      styler.lastOffset = 12;
      styler["recordCounterSnapshotAtElementEnd"]();
      styler.recordCounterSnapshot(12, counters, []);
      expect(styler.counterSnapshots.length).toBe(3);
      expect(styler.getCountersBeforeOffset(12)).toEqual({ page: [20] });
    });

    it("gives the counters before an element", function () {
      const counters = { chapter: [1] };
      const styler = createStyler(counters);
      styler.recordCounterSnapshot(5, counters, ["chapter"]);
      expect(styler.getCountersBeforeOffset(5)).toEqual({ chapter: [0] });
      expect(styler.getCountersBeforeOffset(6)).toEqual({ chapter: [1] });
    });
  });

  describe("columns of the root and body elements (Issue #2461)", function () {
    // The elements that keep their columns, which are not moved to the page
    function elementsWithColumns(html, body) {
      const styler = Object.create(CssStyler.Styler.prototype);
      styler.root = { namespaceURI: Base.NS.XHTML };
      styler.context = {};
      styler.rootStyle = {};
      styler.bodyPropagatedStyle = {};
      styler.topElementStyles = [];
      styler.validatorSet = {
        backgroundProps: new Map(),
        layoutProps: new Map([["column-count", Css.ident.auto]]),
      };
      const elements = [html, body].map((declarations, index) => {
        const style = {};
        for (const [name, value] of Object.entries(declarations)) {
          style[name] =
            value instanceof CssCascade.CascadeValue
              ? value
              : new CssCascade.CascadeValue(value, 0);
        }
        styler.postprocessTopStyle(style, index === 1);
        return !!style["column-count"];
      });
      expect(!!styler.rootStyle["column-count"]).toBe(!elements.includes(true));
      return elements;
    }
    const columns = { "column-count": new Css.Int(2) };
    const px = new Css.Numeric(300, "px");

    it("moves the columns to the page", function () {
      expect(elementsWithColumns({}, columns)).toEqual([false, false]);
      expect(elementsWithColumns(columns, {})).toEqual([false, false]);
      for (const width of [
        Css.ident.auto,
        Css.ident.inherit,
        new Css.Numeric(100, "%"),
      ]) {
        expect(elementsWithColumns({}, { ...columns, width })).toEqual([
          false,
          false,
        ]);
      }
      expect(elementsWithColumns({}, { ...columns, height: px })).toEqual([
        false,
        false,
      ]);
    });

    it("keeps the columns of elements with a specified inline size", function () {
      for (const size of [
        { width: px },
        { width: new Css.Numeric(60, "%") },
        { "inline-size": px },
        { height: px, "writing-mode": Css.getName("vertical-rl") },
      ]) {
        expect(elementsWithColumns({}, { ...columns, ...size })).toEqual([
          false,
          true,
        ]);
        expect(elementsWithColumns({ ...columns, ...size }, {})).toEqual([
          true,
          false,
        ]);
        expect(elementsWithColumns(size, columns)).toEqual([false, true]);
      }
    });

    it("uses the writing mode of the element", function () {
      const horizontal = { "writing-mode": Css.getName("horizontal-tb") };
      const vertical = { "writing-mode": Css.getName("vertical-rl") };
      const elementsWithSizedBody = (size) =>
        elementsWithColumns(horizontal, { ...columns, ...vertical, ...size });
      expect(elementsWithSizedBody({ height: px })).toEqual([false, true]);
      expect(elementsWithSizedBody({ width: px })).toEqual([false, false]);

      // The writing mode of the body element is used for the root element too.
      const verticalBody = { ...columns, ...vertical };
      expect(elementsWithColumns({ width: px }, verticalBody)).toEqual([
        false,
        false,
      ]);
      expect(elementsWithColumns({ height: px }, verticalBody)).toEqual([
        false,
        true,
      ]);
    });

    it("uses the size that wins in the cascade", function () {
      const important = new CssCascade.CascadeValue(Css.ident.auto, 1);
      for (const [name, other] of [
        ["width", "inline-size"],
        ["inline-size", "width"],
      ]) {
        expect(
          elementsWithColumns(
            {},
            { ...columns, [name]: px, [other]: important },
          ),
        ).toEqual([false, false]);
        expect(
          elementsWithColumns(
            {},
            {
              ...columns,
              [name]: Css.ident.auto,
              [other]: new CssCascade.CascadeValue(px, 1),
            },
          ),
        ).toEqual([false, true]);
      }
    });
  });

  describe("overflow of the root and body elements (Issue #2633)", function () {
    function overflowAfterPropagation(html, body, namespaceURI) {
      const styler = Object.create(CssStyler.Styler.prototype);
      styler.root = { namespaceURI: namespaceURI ?? Base.NS.XHTML };
      styler.context = {};
      styler.rootStyle = {};
      styler.bodyPropagatedStyle = {};
      styler.topElementStyles = [];
      styler.validatorSet = {
        backgroundProps: new Map(),
        layoutProps: new Map(),
      };
      return [html, body].map((declarations, index) => {
        const style = {};
        for (const [name, value] of Object.entries(declarations)) {
          const idents = value.split(" ").map((ident) => Css.getName(ident));
          style[name] = new CssCascade.CascadeValue(
            idents.length > 1 ? new Css.SpaceList(idents) : idents[0],
            0,
          );
        }
        styler.postprocessTopStyle(style, index === 1);
        return Object.keys(style).filter((name) => name.startsWith("overflow"));
      });
    }

    it("removes the overflow of the body element", function () {
      for (const name of ["overflow-x", "overflow-y"]) {
        for (const value of ["hidden", "scroll", "auto", "clip"]) {
          expect(overflowAfterPropagation({}, { [name]: value })).toEqual([
            [],
            [],
          ]);
        }
      }
      for (const value of ["visible", "VISIBLE", "initial", "revert"]) {
        expect(
          overflowAfterPropagation(
            { "overflow-x": value },
            { "overflow-x": "hidden" },
          ),
        ).toEqual([[], []]);
      }
    });

    it("removes only the overflow of the root element if both have it", function () {
      for (const name of ["overflow-x", "overflow-y"]) {
        expect(
          overflowAfterPropagation(
            { [name]: "hidden" },
            { "overflow-x": "hidden" },
          ),
        ).toEqual([[], ["overflow-x"]]);
      }
      expect(
        overflowAfterPropagation(
          { "overflow-x": "visible", "overflow-y": "hidden" },
          { "overflow-x": "hidden" },
        ),
      ).toEqual([[], ["overflow-x"]]);
    });

    it("keeps the overflow of the body element with containment", function () {
      for (const containment of [
        { contain: "paint" },
        { "container-type": "inline-size" },
        { "content-visibility": "auto" },
      ]) {
        expect(
          overflowAfterPropagation(containment, { "overflow-x": "hidden" }),
        ).toEqual([[], ["overflow-x"]]);
        expect(
          overflowAfterPropagation(
            {},
            { "overflow-x": "hidden", ...containment },
          ),
        ).toEqual([[], ["overflow-x"]]);
      }
      expect(
        overflowAfterPropagation(
          { "overflow-x": "hidden", contain: "paint" },
          { contain: "none" },
        ),
      ).toEqual([[], []]);
      expect(
        overflowAfterPropagation(
          {},
          { "overflow-x": "hidden", contain: "NONE" },
        ),
      ).toEqual([[], []]);
    });

    it("keeps the overflow of an SVG root element", function () {
      expect(
        overflowAfterPropagation(
          { "overflow-x": "hidden" },
          {},
          Base.NS.SVG,
        )[0],
      ).toEqual(["overflow-x"]);
    });
  });

  describe("root sizes", function () {
    it("determines the root font size and the root line height in two steps", function () {
      const context = new Exprs.Context(
        new Exprs.LexicalScope(null),
        800,
        600,
        16,
        20,
      );
      const styler = Object.create(CssStyler.Styler.prototype);
      styler.context = context;
      const style = {
        "font-size": new CssCascade.CascadeValue(new Css.Numeric(32, "px"), 0),
        "line-height": new CssCascade.CascadeValue(new Css.Num(3), 0),
      };

      const rootFontSize = styler["determineRootFontSize"](style);
      expect(rootFontSize).toBe(32);
      expect(context.rootFontSize).toBe(32);
      expect(context.rootLineHeight).toBe(16 * Exprs.fallbackLineHeightRatio);

      style["line-height"] = new CssCascade.CascadeValue(new Css.Num(2), 0);
      styler["determineRootLineHeight"](style, rootFontSize);
      expect(context.rootLineHeight).toBe(64);
    });
  });
});
