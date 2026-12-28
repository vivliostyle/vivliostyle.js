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
import * as CssTokenizer from "../../../src/vivliostyle/css-tokenizer";
import * as Display from "../../../src/vivliostyle/display";
import * as Exprs from "../../../src/vivliostyle/exprs";

describe("display", function () {
  // A multi-keyword `display` value that the browser supports is kept as
  // parsed, e.g., as a Css.SpaceList of idents.
  function parseDisplay(text) {
    return CssParser.parseValue(
      new Exprs.LexicalScope(null),
      new CssTokenizer.Tokenizer(text, null),
      "",
    );
  }

  describe("normalizeDisplay", function () {
    for (const [text, expected] of [
      ["block", "block"],
      ["flow", "block"],
      ["flow-root", "flow-root"],
      ["inline-block", "inline-block"],
      ["block flow", "block"],
      ["block flow-root", "flow-root"],
      ["flow-root block", "flow-root"],
      ["inline flow-root", "inline-block"],
      ["flow-root list-item", "flow-root"],
      ["list-item flow-root", "flow-root"],
      ["block flow-root list-item", "flow-root"],
      ["inline flow-root list-item", "inline-block"],
      ["block list-item", "list-item"],
      ["flow list-item", "list-item"],
      ["inline list-item", "inline"],
      ["inline flex", "inline-flex"],
      ["block grid", "grid"],
      ["inline table", "inline-table"],
      ["block ruby", "block-ruby"],
      ["Flow-Root List-Item", "flow-root"],
    ]) {
      it(`normalizes "${text}" to "${expected}"`, function () {
        expect(Display.normalizeDisplay(parseDisplay(text)))
          .withContext("parsed value")
          .toBe(expected);
        expect(Display.normalizeDisplay(text))
          .withContext("string")
          .toBe(expected);
      });
    }

    it("does not take escaped, no-break-spaced or non-ASCII idents for keywords", function () {
      // e.g., `--d: flow-root\ list-item; display: var(--d)`, which is one
      // ident, or Css.getName() of a two-keyword string
      for (const display of [
        parseDisplay("flow-root\\ list-item"),
        parseDisplay("block flow-root\\ list-item"),
        Css.getName("flow-root list-item"),
        // A no-break space is no CSS white space
        parseDisplay("flow-root\u00a0list-item"),
        Css.getName("\u00a0flow-root"),
        // Not ASCII case-insensitively equal to "block" (Kelvin sign)
        parseDisplay("bloc\u212a flow-root"),
      ]) {
        expect(Display.normalizeDisplay(display))
          .withContext(display.toString())
          .not.toBe("flow-root");
        expect(Display.establishesBFC(display))
          .withContext(display.toString())
          .toBeFalse();
        expect(Display.isBlockLevel(display))
          .withContext(display.toString())
          .toBeFalse();
      }
    });

    it("keeps unknown combinations", function () {
      expect(Display.normalizeDisplay("block foo")).toBe("block foo");
    });

    // Not validated when substituted for var(), e.g.,
    // `--d: block flow flow-root; display: var(--d)`
    for (const text of [
      "block flow flow-root",
      "block inline",
      "flow flow-root",
      "flex list-item",
      "block grid list-item",
      "list-item list-item",
      "block block",
      "inline flow-root list-item flow",
    ]) {
      it(`keeps the invalid combination "${text}"`, function () {
        expect(Display.normalizeDisplay(parseDisplay(text))).toBe(text);
        expect(Display.establishesBFC(parseDisplay(text))).toBeFalse();
        expect(Display.isBlockLevel(parseDisplay(text))).toBeFalse();
      });
    }

    it("does not take a quoted string for a keyword", function () {
      // e.g., `--d: "flow-root" list-item; display: var(--d)`
      const display = parseDisplay('"flow-root" list-item');
      expect(Display.normalizeDisplay(display)).toBe('"flow-root" list-item');
      expect(Display.establishesBFC(display)).toBeFalse();
      expect(Display.isBlockLevel(display)).toBeFalse();
    });

    it("gives an empty string for a value that is no display type", function () {
      expect(Display.normalizeDisplay(null)).toBe("");
      expect(Display.normalizeDisplay(undefined)).toBe("");
      expect(Display.normalizeDisplay(new Css.Numeric(1, "px"))).toBe("");
    });
  });

  describe("establishesBFC", function () {
    for (const text of [
      "flow-root",
      "block flow-root",
      "flow-root list-item",
      "block flow-root list-item",
      "inline flow-root",
      "inline flow-root list-item",
      "inline-block",
      "block flex",
      "inline grid",
    ]) {
      it(`is true for display: ${text}`, function () {
        expect(Display.establishesBFC(parseDisplay(text))).toBeTrue();
        expect(Display.establishesBFC(text)).withContext("string").toBeTrue();
      });
    }

    for (const text of [
      "block",
      "block flow",
      "list-item",
      "flow list-item",
      "inline",
      "inline list-item",
      "inline flow",
      "block ruby",
      "table",
    ]) {
      it(`is false for display: ${text}`, function () {
        expect(Display.establishesBFC(parseDisplay(text))).toBeFalse();
      });
    }

    for (const text of ["block flow", "flow list-item", "block list-item"]) {
      it(`is true for display: ${text} with overflow: hidden`, function () {
        expect(
          Display.establishesBFC(
            parseDisplay(text),
            null,
            null,
            Css.ident.hidden,
          ),
        ).toBeTrue();
      });
    }

    it("is false for display: inline list-item with overflow: hidden", function () {
      expect(
        Display.establishesBFC(
          parseDisplay("inline list-item"),
          null,
          null,
          Css.ident.hidden,
        ),
      ).toBeFalse();
    });

    it("is true for a display left to the browser", function () {
      // e.g., SVG and MathML elements without a specified display
      expect(Display.establishesBFC(undefined)).toBeTrue();
      expect(Display.establishesBFC(null)).toBeTrue();
    });
  });

  describe("blockify", function () {
    for (const [text, expected] of [
      ["inline", "block"],
      ["inline-flex", "flex"],
      ["list-item", "list-item"],
      ["inline flex", "flex"],
      ["inline flow-root", "block"],
      ["inline list-item", "list-item"],
      ["block flex", "block flex"],
      ["flow-root list-item", "flow-root list-item"],
    ]) {
      it(`blockifies "${text}" to "${expected}"`, function () {
        expect(Display.blockify(parseDisplay(text)).toString()).toBe(expected);
      });
    }

    it("gives block for no display", function () {
      expect(Display.blockify(null).toString()).toBe("block");
    });
  });

  describe("isBlockLevel", function () {
    for (const text of [
      "block flow",
      "block flow-root",
      "flow-root list-item",
      "block list-item",
      "block flex",
      "block grid",
      "block table",
    ]) {
      it(`is true for display: ${text}`, function () {
        expect(Display.isBlockLevel(parseDisplay(text))).toBeTrue();
        expect(Display.isBlockLevel(text)).withContext("string").toBeTrue();
      });
    }

    for (const text of [
      "inline flow-root",
      "inline flow-root list-item",
      "inline list-item",
      "inline flex",
      "block ruby",
    ]) {
      it(`is false for display: ${text}`, function () {
        expect(Display.isBlockLevel(parseDisplay(text))).toBeFalse();
      });
    }
  });
});
