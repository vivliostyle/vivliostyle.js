/**
 * Copyright 2017 Daishinsha Inc.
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

import * as CssPage from "../../../src/vivliostyle/css-page";
import * as adapt_csscasc from "../../../src/vivliostyle/css-cascade";
import * as adapt_css from "../../../src/vivliostyle/css";
import * as adapt_exprs from "../../../src/vivliostyle/exprs";
import * as adapt_cssparse from "../../../src/vivliostyle/css-parser";
import * as adapt_csstok from "../../../src/vivliostyle/css-tokenizer";
import * as adapt_cssvalid from "../../../src/vivliostyle/css-validator";
import * as adapt_task from "../../../src/vivliostyle/task";
import * as vivliostyle_logging from "../../../src/vivliostyle/logging";
import * as Vtree from "../../../src/vivliostyle/vtree";

describe("css-validator", function () {
  function cascadeParserHandler(validatorSet) {
    const scope = new adapt_exprs.LexicalScope(null);
    const dispatchHandler = new adapt_cssparse.DispatchParserHandler(
      scope,
      (owner) =>
        new adapt_csscasc.CascadeParserHandler(
          scope,
          owner,
          null,
          null,
          null,
          validatorSet,
          null,
        ),
    );
    return dispatchHandler.initialSlave;
  }

  function parseCascade(cssText, done, callback, baseURL = null) {
    var handler = cascadeParserHandler(adapt_cssvalid.baseValidatorSet());
    handler.owner.startStylesheet(adapt_cssparse.StylesheetFlavor.AUTHOR);
    adapt_task.start(function () {
      adapt_cssparse
        .parseStylesheetFromText(cssText, handler.owner, baseURL, null)
        .then(function (result) {
          expect(result).toBe(true);
          callback(handler.finish(), handler);
          done();
        });
      return adapt_task.newResult(true);
    });
  }

  describe("white-space-trim property (Issue #2396)", function () {
    it("accepts the discard keywords", function (done) {
      parseCascade(
        "div { white-space-trim: discard-before discard-after; }",
        done,
        function (cascade) {
          const style = cascade.tags.get("div").style;
          expect(style["white-space-trim"]?.value.toString()).toBe(
            "discard-before discard-after",
          );
        },
      );
    });

    it("accepts keywords case-insensitively", function (done) {
      parseCascade(
        "div { WHITE-SPACE-TRIM: DISCARD-BEFORE DISCARD-AFTER; }",
        done,
        function (cascade) {
          const style = cascade.tags.get("div").style;
          expect(style["white-space-trim"]?.value.toString()).toBe(
            "discard-before discard-after",
          );
        },
      );
    });

    it("is reset by a white-space declaration", function (done) {
      parseCascade(
        "div { white-space-trim: discard-before; white-space: pre; }",
        done,
        function (cascade) {
          const style = cascade.tags.get("div").style;
          expect(style["white-space"]).toBeUndefined();
          expect(style["white-space-collapse"]?.value.toString()).toBe(
            "preserve",
          );
          expect(style["text-wrap-mode"]?.value.toString()).toBe("nowrap");
          expect(style["white-space-trim"]?.value.toString()).toBe("none");
        },
      );
    });

    it("can be declared after a white-space declaration", function (done) {
      parseCascade(
        "div { white-space: pre; white-space-trim: discard-inner; }",
        done,
        function (cascade) {
          const style = cascade.tags.get("div").style;
          expect(style["white-space-collapse"]?.value.toString()).toBe(
            "preserve",
          );
          expect(style["text-wrap-mode"]?.value.toString()).toBe("nowrap");
          expect(style["white-space-trim"]?.value.toString()).toBe(
            "discard-inner",
          );
        },
      );
    });
  });

  describe("wrap-before and wrap-after properties (Issue #2397)", function () {
    it("accepts the keywords", function (done) {
      parseCascade(
        "div { wrap-before: avoid-line; wrap-after: line; }" +
          "span { wrap-before: avoid; wrap-after: auto; }",
        done,
        function (cascade) {
          const style = (tag) => cascade.tags.get(tag).style;
          expect(style("div")["wrap-before"]?.value.toString()).toBe(
            "avoid-line",
          );
          expect(style("div")["wrap-after"]?.value.toString()).toBe("line");
          expect(style("span")["wrap-before"]?.value.toString()).toBe("avoid");
          expect(style("span")["wrap-after"]?.value.toString()).toBe("auto");
        },
      );
    });

    it("accepts avoid-flex and flex only if the browser supports them", function (done) {
      parseCascade(
        "p { wrap-before: avoid-flex; wrap-after: flex; }",
        done,
        function (cascade) {
          const style = cascade.tags.get("p").style;
          expect(style["wrap-before"]?.value.toString()).toBe(
            CSS.supports("wrap-before", "avoid-flex")
              ? "avoid-flex"
              : undefined,
          );
          expect(style["wrap-after"]?.value.toString()).toBe(
            CSS.supports("wrap-after", "flex") ? "flex" : undefined,
          );
        },
      );
    });

    it("accepts keywords case-insensitively", function (done) {
      parseCascade(
        "div { WRAP-BEFORE: AVOID-LINE; Wrap-After: Line; }",
        done,
        function (cascade) {
          const style = cascade.tags.get("div").style;
          expect(style["wrap-before"]?.value.toString().toLowerCase()).toBe(
            "avoid-line",
          );
          expect(style["wrap-after"]?.value.toString().toLowerCase()).toBe(
            "line",
          );
        },
      );
    });

    it("rejects invalid values", function (done) {
      parseCascade(
        "div { wrap-before: always; wrap-after: avoid line; }",
        done,
        function (cascade) {
          const style = cascade.tags.get("div").style;
          expect(style["wrap-before"]).toBeUndefined();
          expect(style["wrap-after"]).toBeUndefined();
        },
      );
    });
  });

  describe("legacy white-space fallback", function () {
    it("maps longhand combinations to legacy keywords", function () {
      expect(Vtree.legacyWhiteSpaceValue("collapse", "wrap")).toBe("normal");
      expect(Vtree.legacyWhiteSpaceValue("collapse", "nowrap")).toBe("nowrap");
      expect(Vtree.legacyWhiteSpaceValue("preserve", "wrap")).toBe("pre-wrap");
      expect(Vtree.legacyWhiteSpaceValue("preserve", "nowrap")).toBe("pre");
      expect(Vtree.legacyWhiteSpaceValue("preserve-breaks", "wrap")).toBe(
        "pre-line",
      );
      expect(Vtree.legacyWhiteSpaceValue("break-spaces", "wrap")).toBe(
        "break-spaces",
      );
    });

    it("returns null for combinations without a legacy keyword", function () {
      expect(
        Vtree.legacyWhiteSpaceValue("preserve-breaks", "nowrap"),
      ).toBeNull();
      expect(Vtree.legacyWhiteSpaceValue("preserve-spaces", "wrap")).toBeNull();
      expect(Vtree.legacyWhiteSpaceValue("discard", "wrap")).toBeNull();
      expect(Vtree.legacyWhiteSpaceValue("break-spaces", "nowrap")).toBeNull();
    });

    it("passes through a shared CSS-wide keyword", function () {
      expect(Vtree.legacyWhiteSpaceValue("inherit", "inherit")).toBe("inherit");
      expect(Vtree.legacyWhiteSpaceValue("initial", "initial")).toBe("initial");
      expect(Vtree.legacyWhiteSpaceValue("unset", "unset")).toBe("unset");
    });

    it("accepts keywords case-insensitively", function () {
      expect(Vtree.legacyWhiteSpaceValue("PRESERVE", "NOWRAP")).toBe("pre");
      expect(Vtree.legacyWhiteSpaceValue("Collapse", "Wrap")).toBe("normal");
      expect(Vtree.legacyWhiteSpaceValue("INHERIT", "inherit")).toBe("inherit");
      expect(Vtree.whitespaceFromPropertyValue("PRE-LINE")).toBe(
        Vtree.Whitespace.NEWLINE,
      );
    });

    it("tells whether a white-space-collapse value preserves line breaks", function () {
      for (const collapse of ["preserve", "preserve-breaks", "Break-Spaces"]) {
        expect(Vtree.preservesLineBreaks(collapse))
          .withContext(collapse)
          .toBe(true);
      }
      for (const collapse of ["collapse", "discard", "preserve-spaces"]) {
        expect(Vtree.preservesLineBreaks(collapse))
          .withContext(collapse)
          .toBe(false);
      }
    });
  });

  describe("white-space-trim usage detection", function () {
    function validate(validatorSet, name, text) {
      const scope = new adapt_exprs.LexicalScope(null);
      validatorSet.validatePropertyAndHandleShorthand(
        name,
        adapt_cssparse.parseValue(
          scope,
          new adapt_csstok.Tokenizer(text, null),
          "",
        ),
        false,
        scope,
        {
          simpleProperty() {},
          invalidPropertyValue() {},
          unknownProperty() {},
        },
      );
    }

    it("does not flag ordinary white-space declarations", function () {
      const validatorSet = adapt_cssvalid.baseValidatorSet();
      validate(validatorSet, "white-space", "pre");
      validate(validatorSet, "white-space-trim", "none");
      expect(validatorSet.whiteSpaceTrimUsed).toBe(false);
    });

    it("flags trim declarations and shorthand trim components", function () {
      const validatorSet = adapt_cssvalid.baseValidatorSet();
      validate(validatorSet, "white-space", "normal");
      expect(validatorSet.whiteSpaceTrimUsed).toBe(false);
      validate(validatorSet, "white-space-trim", "DISCARD-BEFORE");
      expect(validatorSet.whiteSpaceTrimUsed).toBe(true);
    });

    it("flags a shorthand with trim components", function () {
      const validatorSet = adapt_cssvalid.baseValidatorSet();
      validate(validatorSet, "white-space", "PRESERVE NOWRAP DISCARD-BEFORE");
      expect(validatorSet.whiteSpaceTrimUsed).toBe(true);
    });

    it("defers white-space declarations that use var()", function () {
      const validatorSet = adapt_cssvalid.baseValidatorSet();
      validate(validatorSet, "white-space", "var(--ws)");
      expect(validatorSet.whiteSpaceTrimUsed).toBe(false);
      expect(validatorSet.whiteSpaceTrimDeferred).toBe(true);

      const trimValidatorSet = adapt_cssvalid.baseValidatorSet();
      validate(trimValidatorSet, "white-space-trim", "var(--trim)");
      expect(trimValidatorSet.whiteSpaceTrimUsed).toBe(true);
    });
  });

  describe("white-space shorthand (CSS Text 4)", function () {
    function expectLonghands(cssText, expected, done) {
      parseCascade(cssText, done, function (cascade) {
        const style = cascade.tags.get("div").style;
        expect(style["white-space"]).toBeUndefined();
        expect(style["white-space-collapse"]?.value.toString()).toBe(
          expected.collapse,
        );
        expect(style["text-wrap-mode"]?.value.toString()).toBe(expected.wrap);
        expect(style["white-space-trim"]?.value.toString()).toBe(expected.trim);
      });
    }

    it("maps normal", function (done) {
      expectLonghands(
        "div { white-space: normal; }",
        { collapse: "collapse", wrap: "wrap", trim: "none" },
        done,
      );
    });

    it("maps pre", function (done) {
      expectLonghands(
        "div { white-space: pre; }",
        { collapse: "preserve", wrap: "nowrap", trim: "none" },
        done,
      );
    });

    it("maps pre-wrap", function (done) {
      expectLonghands(
        "div { white-space: pre-wrap; }",
        { collapse: "preserve", wrap: "wrap", trim: "none" },
        done,
      );
    });

    it("maps pre-line", function (done) {
      expectLonghands(
        "div { white-space: pre-line; }",
        { collapse: "preserve-breaks", wrap: "wrap", trim: "none" },
        done,
      );
    });

    it("maps nowrap", function (done) {
      expectLonghands(
        "div { white-space: nowrap; }",
        { collapse: "collapse", wrap: "nowrap", trim: "none" },
        done,
      );
    });

    it("maps break-spaces", function (done) {
      expectLonghands(
        "div { white-space: break-spaces; }",
        { collapse: "break-spaces", wrap: "wrap", trim: "none" },
        done,
      );
    });

    it("accepts longhand components in any order", function (done) {
      expectLonghands(
        "div { white-space: preserve nowrap discard-before; }",
        { collapse: "preserve", wrap: "nowrap", trim: "discard-before" },
        done,
      );
    });

    it("accepts legacy keywords and property names case-insensitively", function (done) {
      expectLonghands(
        "div { WHITE-SPACE: PRE-WRAP; }",
        { collapse: "preserve", wrap: "wrap", trim: "none" },
        done,
      );
    });

    it("accepts longhand components case-insensitively", function (done) {
      expectLonghands(
        "div { white-space: PRESERVE NOWRAP DISCARD-BEFORE; }",
        { collapse: "preserve", wrap: "nowrap", trim: "discard-before" },
        done,
      );
    });

    it("can be overridden by a later longhand declaration", function (done) {
      parseCascade(
        "div { white-space: pre; white-space-collapse: collapse; }",
        done,
        function (cascade) {
          const style = cascade.tags.get("div").style;
          expect(style["white-space-collapse"]?.value.toString()).toBe(
            "collapse",
          );
          expect(style["text-wrap-mode"]?.value.toString()).toBe("nowrap");
          expect(style["white-space-trim"]?.value.toString()).toBe("none");
        },
      );
    });
  });

  it("accepts full-width alone or with one case transform (Issue #2393)", function (done) {
    parseCascade(
      `a { text-transform: full-width }
       b { text-transform: uppercase full-width }
       i { text-transform: full-width capitalize }
       p { text-transform: lowercase; text-transform: full-width none }
       s { text-transform: none; text-transform: uppercase full-width lowercase }`,
      done,
      function (cascade) {
        const transform = (tag) =>
          cascade.tags.get(tag).style["text-transform"].value.toString();
        expect(transform("a")).toBe("full-width");
        expect(transform("b")).toBe("uppercase full-width");
        expect(transform("i")).toBe("full-width capitalize");
        expect(transform("p")).toBe("lowercase");
        expect(transform("s")).toBe("none");
      },
    );
  });

  it("accepts full-width with full-size-kana only when supported (Issue #2393)", function (done) {
    const values = {
      a: "full-width full-size-kana",
      b: "full-size-kana full-width",
      i: "uppercase full-size-kana full-width",
    };
    parseCascade(
      Object.entries(values)
        .map(
          ([tag, value]) =>
            `${tag} { text-transform: lowercase; text-transform: ${value} }`,
        )
        .join("\n"),
      done,
      function (cascade) {
        for (const [tag, value] of Object.entries(values)) {
          expect(cascade.tags.get(tag).style["text-transform"].value.toString())
            .withContext(value)
            .toBe(CSS.supports("text-transform", value) ? value : "lowercase");
        }
      },
    );
  });

  describe("ic length unit (Issue #2197)", function () {
    it("expands an ic margin into all four longhands", function (done) {
      parseCascade("span { margin: 0.125ic; }", done, function (cascade) {
        const style = cascade.tags.get("span").style;
        for (const side of ["top", "right", "bottom", "left"]) {
          expect(style[`margin-${side}`]?.value.toString()).toBe("0.125ic");
        }
      });
    });

    it("preserves signed ic margins when expanding mixed units", function (done) {
      parseCascade(
        "span { margin: -0.125ic 2px 1ic 0; }",
        done,
        function (cascade) {
          const style = cascade.tags.get("span").style;
          expect(style["margin-top"]?.value.toString()).toBe("-0.125ic");
          expect(style["margin-right"]?.value.toString()).toBe("2px");
          expect(style["margin-bottom"]?.value.toString()).toBe("1ic");
          expect(style["margin-left"]?.value.toString()).toBe("0");
        },
      );
    });

    it("accepts ic in other length shorthands", function (done) {
      parseCascade("span { padding: 1ic 2ic; }", done, function (cascade) {
        const style = cascade.tags.get("span").style;
        expect(style["padding-top"]?.value.toString()).toBe("1ic");
        expect(style["padding-right"]?.value.toString()).toBe("2ic");
        expect(style["padding-bottom"]?.value.toString()).toBe("1ic");
        expect(style["padding-left"]?.value.toString()).toBe("2ic");
      });
    });
  });

  describe("math functions in shorthands (Issue #2736)", function () {
    // The longhands with the values, or null if the declaration is invalid
    function expand(name, text, ruleType) {
      const scope = new adapt_exprs.LexicalScope(null);
      const value = adapt_cssparse.parseValue(
        scope,
        new adapt_csstok.Tokenizer(text, null),
        "",
      );
      let style = {};
      const invalid = () => {
        style = null;
      };
      adapt_cssvalid
        .baseValidatorSet()
        .validatePropertyAndHandleShorthand(name, value, false, scope, {
          ruleType,
          simpleProperty: (name, value) => {
            style[name] = value.toString();
          },
          unknownProperty: invalid,
          invalidPropertyValue: invalid,
        });
      return style;
    }

    it("accepts lengths and percentages", function () {
      expect(expand("margin", "clamp(5px,1em,20px) auto")).toEqual({
        "margin-top": "clamp(5px,1em,20px)",
        "margin-right": "auto",
        "margin-bottom": "clamp(5px,1em,20px)",
        "margin-left": "auto",
      });
      expect(expand("padding-block", "min(5%,20px)")).toEqual({
        "padding-block-start": "min(5%,20px)",
        "padding-block-end": "min(5%,20px)",
      });
      expect(expand("border-radius", "MIN(5px,9px) / max(1px,2%)")).toEqual(
        jasmine.objectContaining({
          "border-top-left-radius": "min(5px,9px) max(1px,2%)",
        }),
      );
      expect(expand("margin", "min(5pvw,20px)")).toEqual(
        jasmine.objectContaining({ "margin-left": "min(5pvw,20px)" }),
      );
    });

    it("distinguishes lengths, percentages and numbers", function () {
      expect(expand("border-top", "max(1px,2px) solid red")).toEqual({
        "border-top-width": "max(1px,2px)",
        "border-top-style": "solid",
        "border-top-color": "red",
      });
      expect(expand("columns", "max(1,2) min(10em,200px)")).toEqual({
        "column-width": "min(10em,200px)",
        "column-count": "max(1,2)",
      });
      expect(
        expand("font", "max(300,500) clamp(1px,2em,20px)/max(1,2) serif"),
      ).toEqual(
        jasmine.objectContaining({
          "font-weight": "max(300,500)",
          "font-size": "clamp(1px,2em,20px)",
          "line-height": "max(1,2)",
        }),
      );
      expect(expand("border-width", "min(5%,10px)")).toBe(null);
    });

    it("rejects invalid functions", function () {
      for (const text of [
        "min(1px,2)",
        "min(red,1px)",
        "clamp(1px,2px)",
        "max(1s,2s)",
        "min()",
        "foo(1px)",
      ]) {
        expect(expand("margin", text)).withContext(text).toBe(null);
      }
    });

    it("allows rounding strategies in @page (Issue #3031)", function () {
      for (const strategy of ["up", "down", "nearest", "TO-ZERO"]) {
        const text = `calc(round(${strategy},16px,5px) + 1px)`;
        expect(expand("margin", text, "page"))
          .withContext(text)
          .not.toBe(null);
      }
    });

    it("rejects functions that the engine cannot evaluate in @page", function () {
      for (const text of [
        "calc(1px * sin(1))",
        "calc(round(up,16px,1px * sin(1)) + 1px)",
        "calc(round(up,16px,5px,1px) + 1px)",
        "calc(round(up) + 1px)",
        "calc(env(foo,1px) + 1px)",
      ]) {
        expect(expand("margin", text, "page"))
          .withContext(text)
          .toBe(null);
        expect(expand("margin-top", text, "page"))
          .withContext(text)
          .toBe(null);
        expect(expand("margin", text)).withContext(text).not.toBe(null);
      }
      expect(expand("column-count", "round(up,1.1,sin(1))", "page")).toBe(null);
      expect(expand("margin", "calc(1em * pi)", "page")).not.toBe(null);
      // Functions of the engine (Issue #3030)
      expect(expand("margin", "calc(1px * floor(9.5))", "page")).not.toBe(null);
      expect(expand("margin-top", "calc(1px * CEIL(9.5))", "page")).not.toBe(
        null,
      );
      expect(expand("margin", "calc(-epubx-expr(1px) + 1px)", "page")).not.toBe(
        null,
      );
      expect(
        expand("border", "1px solid rgb(from red calc(r / 2) g b)", "page"),
      ).not.toBe(null);
    });

    it("accepts a calc() font size without a font weight", function () {
      expect(expand("font", "calc(1em + 2px) serif")).toEqual(
        jasmine.objectContaining({
          "font-weight": "normal",
          "font-size": "calc(1em + 2px)",
          "font-family": "serif",
        }),
      );
      expect(expand("font", "calc(400) serif")).toBe(null);
    });
  });

  describe("browser viewport length units", function () {
    it("rejects browser-only viewport units in float-min-wrap-block and retains the valid cutoff", function (done) {
      spyOn(vivliostyle_logging.logger, "warn");
      const units = ["s", "l", "d"].flatMap((prefix) =>
        ["vw", "vh", "vi", "vb", "vmin", "vmax"].map((unit) => prefix + unit),
      );
      parseCascade(
        units
          .map(
            (unit) =>
              `.${unit} { float-min-wrap-block: 42px; float-min-wrap-block: 10${unit}; float-min-wrap-block: calc(10${unit} + 1px); }`,
          )
          .join("\n"),
        done,
        (cascade) => {
          for (const unit of units) {
            const cutoff =
              cascade.classes.get(unit).style["float-min-wrap-block"].value;
            expect(cutoff.unit).withContext(unit).toBe("px");
            expect(cutoff.num).withContext(unit).toBe(42);
            expect(Number.isFinite(cutoff.num)).withContext(unit).toBe(true);
          }
        },
      );
    });

    it("rejects browser-only viewport units in engine-evaluated page descriptors", function (done) {
      spyOn(vivliostyle_logging.logger, "warn");
      const units = ["s", "l", "d"].flatMap((prefix) =>
        ["vw", "vh", "vi", "vb", "vmin", "vmax"].map((unit) => prefix + unit),
      );
      parseCascade(
        units
          .flatMap((unit) =>
            [`1${unit}`, `calc(1${unit} + 1px)`].map(
              (value, index) =>
                `.${unit}-${index} {size:300px 400px;size:${value} 400px;bleed:3px;bleed:${value};crop-offset:10px;crop-offset:${value};}`,
            ),
          )
          .join("\n"),
        done,
        (cascade) => {
          for (const unit of units)
            for (const index of [0, 1]) {
              const style = cascade.classes.get(`${unit}-${index}`).style;
              expect(style.size.value.toString())
                .withContext(`${unit}/${index}`)
                .toBe("300px 400px");
              const context = new adapt_exprs.Context(
                new adapt_exprs.LexicalScope(null),
                800,
                600,
                16,
                20,
              );
              const evaluated = CssPage.evaluatePageSizeAndBleed(
                CssPage.resolvePageSizeAndBleed(style),
                context,
              );
              expect(evaluated).withContext(`${unit}/${index}`).toEqual({
                pageWidth: 300,
                pageHeight: 400,
                bleed: 3,
                bleedOffset: 7,
                cropOffset: 10,
              });
            }
        },
      );
    });

    it("rejects viewport units in engine-only page length properties", function (done) {
      spyOn(vivliostyle_logging.logger, "warn");
      parseCascade(
        ["svw", "svh", "dvw", "lvh"]
          .map(
            (unit) =>
              `.case-${unit} { -epubx-min-page-width:42px; -epubx-min-page-width:10${unit}; min-page-height:43px; min-page-height:10${unit}; snap-width:44px; snap-width:10${unit}; snap-height:45px; snap-height:10${unit}; }`,
          )
          .join("\n"),
        done,
        (cascade) => {
          for (const unit of ["svw", "svh", "dvw", "lvh"]) {
            const style = cascade.classes.get(`case-${unit}`).style;
            for (const [name, value] of [
              ["min-page-width", "42px"],
              ["min-page-height", "43px"],
              ["snap-width", "44px"],
              ["snap-height", "45px"],
            ]) {
              expect(style[name]?.value.toString())
                .withContext(`${unit}: ${name}`)
                .toBe(value);
            }
          }
        },
      );
    });

    it("rejects unsupported page geometry before replacing valid declarations", function () {
      const scope = new adapt_exprs.LexicalScope(null);
      const validatorSet = adapt_cssvalid.baseValidatorSet();
      let style = {};
      const receiver = {
        ruleType: "page",
        simpleProperty(name, value) {
          style[name] = value;
        },
        invalidPropertyValue() {},
        unknownProperty() {},
      };
      const validate = (name, text) =>
        validatorSet.validatePropertyAndHandleShorthand(
          name,
          adapt_cssparse.parseValue(
            scope,
            new adapt_csstok.Tokenizer(text, null),
            "",
          ),
          false,
          scope,
          receiver,
        );

      for (const [name, valid, unsupported] of [
        ["border-top", "5px solid", "1svw solid"],
        ["border-block-width", "6px", "1svw"],
        ["border-inline-width", "7px", "1svw"],
        ["min-width", "8px", "1svw"],
        ["max-width", "9px", "1svw"],
        ["min-height", "10px", "1svh"],
        ["max-height", "11px", "1svh"],
        ["min-block-size", "12px", "1svh"],
        ["max-block-size", "13px", "1svh"],
        ["min-inline-size", "14px", "1svw"],
        ["max-inline-size", "15px", "1svw"],
        ["top", "16px", "1svh"],
        ["inset-inline-start", "17px", "1svw"],
        ["columns", "18px 2", "1svw 2"],
        ["column-gap", "19px", "1svw"],
        ["column-rule", "20px solid", "1svw solid"],
        ["column-rule-width", "21px", "1svw"],
        [
          "shape-inside",
          "rectangle(0px, 0px, 100px, 100px)",
          "rectangle(0px, 0px, 10svw, 100px)",
        ],
        [
          "shape-outside",
          "rectangle(0px, 0px, 100px, 100px)",
          "rectangle(0px, 0px, 10svw, 100px)",
        ],
      ]) {
        style = {};
        validate(name, valid);
        expect(Object.keys(style).length).withContext(name).toBeGreaterThan(0);
        const expected = { ...style };
        validate(name, unsupported);
        expect(style).withContext(name).toEqual(expected);
      }
      receiver.ruleType = undefined;
      validate("shape-outside", "inset(1svw)");
      expect(style["shape-outside"].toString()).toBe("inset(1svw)");
      // The old and the standard syntax (Issue #1425)
      for (const value of [
        "ellipse(50%,55%,46%,46%)",
        "ellipse(44% 40% at 51% 54%)",
        "circle(closest-side at center)",
        "circle(calc(10px + 5%))",
        "circle()",
        "ellipse()",
        "polygon(0% 30%,50% 12%,100% 100%)",
      ]) {
        validate("shape-outside", value);
        expect(style["shape-outside"].toString()).toBe(value);
      }
      style = {};
      validate("shape-outside", "circle(-20px)");
      expect(style["shape-outside"]).toBeUndefined();
    });

    it("expands margin and padding while preserving all small, large and dynamic units", function (done) {
      const units = ["s", "l", "d"].flatMap((prefix) =>
        ["vw", "vh", "vi", "vb", "vmin", "vmax"].map((unit) => prefix + unit),
      );
      parseCascade(
        units
          .map(
            (unit) =>
              `.${unit} { margin: -1${unit} 2${unit}; padding: 1${unit}; }`,
          )
          .join("\n"),
        done,
        function (cascade) {
          for (const unit of units) {
            const style = cascade.classes.get(unit).style;
            for (const side of ["top", "right", "bottom", "left"]) {
              const margin = side === "top" || side === "bottom" ? -1 : 2;
              expect(style[`margin-${side}`]?.value.toString())
                .withContext(`${unit}: margin-${side}`)
                .toBe(`${margin}${unit}`);
              expect(style[`padding-${side}`]?.value.toString())
                .withContext(`${unit}: padding-${side}`)
                .toBe(`1${unit}`);
            }
          }
        },
      );
    });
  });

  describe("background shorthand regression", function () {
    it("keeps color in cascade for a semicolonless declaration", function (done) {
      parseCascade("h1 { color: blue }", done, function (cascade) {
        expect(cascade.tags.get("h1")).toBeDefined();
        expect(cascade.tags.get("h1").style.color).toBeDefined();
      });
    });

    it("keeps background-color in cascade for a semicolonless declaration", function (done) {
      parseCascade("ul { background: green }", done, function (cascade) {
        expect(cascade.tags.get("ul")).toBeDefined();
        expect(cascade.tags.get("ul").style["background-color"]).toBeDefined();
      });
    });

    it("keeps background-color in cascade when semicolonless declarations precede nested rules", function (done) {
      parseCascade(
        "ul { background: green } li:has(strong) { display: none; :has(> &) { background: red; } }",
        done,
        function (cascade) {
          expect(cascade.tags.get("ul")).toBeDefined();
          expect(
            cascade.tags.get("ul").style["background-color"],
          ).toBeDefined();
        },
      );
    });

    function expectBackground(background, expected, done) {
      parseCascade(`p { background: ${background} }`, done, (cascade) => {
        const style = cascade.tags.get("p").style;
        for (const name in expected) {
          expect(style[name].value.toString()).toBe(expected[name]);
        }
      });
    }

    it("accepts space and round, and two keywords (Issue #2655)", function (done) {
      expectBackground(
        "url(a.png) 0 0 / 30px space, url(b.png) round no-repeat, repeat-x red",
        {
          "background-repeat": "space,round no-repeat,repeat-x",
          "background-color": "red",
        },
        done,
      );
    });

    it("uses a single box keyword for origin and clip (Issue #2636)", function (done) {
      expectBackground(
        "url(a.png) content-box, url(b.png), padding-box red border-box",
        {
          "background-origin": "content-box,padding-box,padding-box",
          "background-clip": "content-box,border-box,border-box",
        },
        done,
      );
    });

    it("uses the text keyword only for background-clip", function (done) {
      expectBackground(
        "text red",
        { "background-origin": "padding-box", "background-clip": "text" },
        done,
      );
    });
  });

  describe("border-image shorthand (Issue #2673)", function () {
    const names = ["slice", "width", "outset", "repeat"];
    const cases = {
      1: "1 | 1 | 0 | stretch",
      "1 / 2": "1 | 2 | 0 | stretch",
      "1 / 2 / 3px round": "1 | 2 | 3px | round",
      "1 / / 3px": "1 | 1 | 3px | stretch",
      "1 fill // 3px 4px round": "1 fill | 1 | 3px 4px | round",
      // Invalid values are ignored
      "1 /": null,
      "1 / /": null,
      "1 / 2 /": null,
      "/ 2 / 3": null,
      "/ / 3": null,
      "1 / / 2 / 3": null,
      "1 / 2 / / 3": null,
      "1 round / / 3": null,
    };
    for (const value in cases) {
      it(`parses "${value}"`, function (done) {
        parseCascade(
          `p { border-image: 7 / 7 / 7 space; border-image: url(a.png) ${value} }`,
          done,
          (cascade) => {
            const style = cascade.tags.get("p").style;
            expect(
              names
                .map((name) => style[`border-image-${name}`].value.toString())
                .join(" | "),
            ).toBe(cases[value] ?? "7 | 7 | 7 | space");
          },
        );
      });
    }
  });

  describe("strings in image-set() (Issue #2602)", function () {
    const base = "https://example.com/css/style.css";
    const cases = {
      'image-set("a.png" 1x, "/b.png" 2x)':
        'image-set(url("https://example.com/css/a.png") 1x,url("https://example.com/b.png") 2x)',
      'image-set("a.png")': 'image-set(url("https://example.com/css/a.png"))',
      '-webkit-image-set("../a.png" 1x)':
        '-webkit-image-set(url("https://example.com/a.png") 1x)',
      'image-set("a.png" type("image/png") 1x)':
        'image-set(url("https://example.com/css/a.png") type("image/png") 1x)',
      'image-set("#a" 1x)': `image-set(url("${base}#a") 1x)`,
      'image-set(url("a.png") 1x)':
        'image-set(url("https://example.com/css/a.png") 1x)',
    };
    for (const value in cases) {
      it(`resolves the URLs of ${value}`, function (done) {
        parseCascade(
          `p { background-image: ${value} }`,
          done,
          (cascade) => {
            const style = cascade.tags.get("p").style;
            expect(style["background-image"].value.toString()).toBe(
              cases[value],
            );
          },
          base,
        );
      });
    }
  });

  describe("CSS-wide keywords as names (Issue #2699)", function () {
    const cases = {
      content: [
        "counter(inherit)",
        "counter(UNSET)",
        "counter(default)",
        'counters(revert, ".")',
        '"a" counter(initial)',
        "counter(c, inherit)",
        "target-counter(url(#a), inherit)",
        "string(inherit)",
      ],
      "counter-increment": ["inherit 2", "c inherit"],
      "counter-reset": ["a initial"],
      "counter-set": ["default 1"],
      "font-family": ["inherit, serif", "serif, unset"],
      "string-set": ['inherit "x"'],
    };
    for (const name in cases) {
      for (const value of cases[name]) {
        it(`rejects "${name}: ${value}"`, function (done) {
          parseCascade(`p { ${name}: ${value} }`, done, (cascade) => {
            expect(cascade.tags.get("p")?.style[name]).toBeUndefined();
          });
        });
      }
    }

    it("accepts them alone, and other names", function (done) {
      const valid = {
        content: "counter(none)",
        "counter-increment": "inherit",
        "font-family": "unset",
        "flow-into": "inherit",
        page: "initial",
        position: "inherit",
        "string-set": "initial",
        "list-style-type": "revert",
      };
      const css = Object.keys(valid).map((name) => `${name}: ${valid[name]}`);
      parseCascade(`p { ${css.join("; ")} }`, done, (cascade) => {
        const style = cascade.tags.get("p").style;
        for (const name in valid) {
          expect(style[name]?.value.toString())
            .withContext(name)
            .toBe(valid[name]);
        }
      });
    });
  });

  describe("symbols() in counter functions (Issue #2662)", function () {
    const cases = {
      'counter(c, symbols("*" "†"))': true,
      'counter(c, symbols(cyclic "*"))': true,
      'counters(c, ".", symbols(numeric "0" "1")) leader(".")': true,
      'target-counter(url(#a), c, symbols(fixed "a"))': true,
      'target-counters(url(#a), c, ".", symbols(alphabetic "a" "b"))': true,
      "counter(c, symbols())": false,
      "counter(c, symbols(cyclic))": false,
      "counter(c, symbols(a b))": false,
      'counter(c, symbols(numeric "0"))': false,
      'counter(c, symbols(alphabetic "a"))': false,
      'counter(c, symbols(additive "a" "b"))': false,
      'target-counter(url(#a), c, symbols(numeric "0"))': false,
    };
    for (const value in cases) {
      it(`${cases[value] ? "accepts" : "rejects"} ${value}`, function (done) {
        parseCascade(`p { content: ${value} }`, done, (cascade) => {
          expect(!!cascade.tags.get("p")?.style["content"]).toBe(cases[value]);
        });
      });
    }
  });

  describe("numbers with a decimal point (Issue #2625)", function () {
    it("does not accept 2.0 as an integer", function (done) {
      parseCascade(
        "p { z-index: 1; z-index: 2.0; order: 1; order: -2.0; grid-row-start: 1; grid-row-start: 2.0 }",
        done,
        (cascade) => {
          const style = cascade.tags.get("p").style;
          expect(style["z-index"].value.toString()).toBe("1");
          expect(style["order"].value.toString()).toBe("1");
          expect(style["grid-row-start"].value.toString()).toBe("1");
        },
      );
    });

    it("accepts it as a number", function (done) {
      parseCascade(
        "p { font-weight: 400; font-weight: 700.0; line-height: 2.0; tab-size: 4.0 }",
        done,
        (cascade) => {
          const style = cascade.tags.get("p").style;
          expect(style["font-weight"].value.toString()).toBe("700");
          expect(style["line-height"].value.toString()).toBe("2");
          expect(style["tab-size"].value.toString()).toBe("4");
        },
      );
    });
  });

  describe("shorthand values outside the grammar (Issue #2773, Issue #2740)", function () {
    const cases = [
      [
        "outline: auto red",
        { "outline-style": "auto", "outline-color": "red" },
      ],
      [
        'text-emphasis: "x" red',
        { "text-emphasis-style": '"x"', "text-emphasis-color": "red" },
      ],
      ["columns: calc(1px * 60) 3", { "column-count": "3" }],
      // The longhands have internal names
      ["inset-inline: calc(10px)", { "inline-start": "calc(10px)" }],
      // Invalid values are ignored
      ["outline: auto auto", { "outline-style": "dotted" }],
      ["outline: red blue", { "outline-style": "dotted" }],
    ];
    for (const [declaration, expected] of cases) {
      it(`parses "${declaration}"`, function (done) {
        parseCascade(
          `p { outline: dotted; ${declaration} }`,
          done,
          (cascade) => {
            const style = cascade.tags.get("p").style;
            for (const name in expected) {
              expect(style[name].value.toString()).toBe(expected[name]);
            }
          },
        );
      });
    }

    it("takes the longhands that only the browser knows (Issue #2446)", function (done) {
      parseCascade(
        `p { columns: 4; columns: 2 / 100px }
        q { columns: auto 100px }
        s { columns: 4; columns: 2 / 100px 50px }`,
        done,
        (cascade) => {
          const get = (tag, name) =>
            cascade.tags.get(tag).style[name]?.value.toString();
          const supported = CSS.supports("column-height", "100px");
          expect(get("p", "column-count")).toBe(supported ? "2" : "4");
          expect(get("p", "column-height")).toBe(
            supported ? "100px" : undefined,
          );
          expect(get("q", "column-width")).toBe("100px");
          expect(get("q", "column-count")).toBe("auto");
          expect(get("s", "column-count")).toBe("4");
        },
      );
    });

    it("takes a calc() number in columns for the count", function (done) {
      parseCascade("p { columns: calc(1 + 1) }", done, (cascade) => {
        const style = cascade.tags.get("p").style;
        expect(style["column-width"].value.toString()).toBe("auto");
        expect(style["column-count"].value.toString()).not.toBe("auto");
      });
    });
  });

  describe("browser shorthand expansion", function () {
    it("expands place-items into longhands", function (done) {
      parseCascade(
        "div { place-items: center start; }",
        done,
        function (cascade) {
          expect(cascade.tags.get("div")).toBeDefined();
          expect(cascade.tags.get("div").style["align-items"]).toBeDefined();
          expect(cascade.tags.get("div").style["justify-items"]).toBeDefined();
          expect(
            cascade.tags.get("div").style["align-items"].value.toString(),
          ).toBe("center");
          expect(
            cascade.tags.get("div").style["justify-items"].value.toString(),
          ).toBe("start");
        },
      );
    });

    it("preserves cascade order when longhands override browser shorthand expansion", function (done) {
      parseCascade(
        "div { place-items: center start; justify-items: stretch; }",
        done,
        function (cascade) {
          expect(cascade.tags.get("div")).toBeDefined();
          expect(cascade.tags.get("div").style["align-items"]).toBeDefined();
          expect(cascade.tags.get("div").style["justify-items"]).toBeDefined();
          expect(
            cascade.tags.get("div").style["align-items"].value.toString(),
          ).toBe("center");
          expect(
            cascade.tags.get("div").style["justify-items"].value.toString(),
          ).toBe("stretch");
        },
      );
    });

    it("propagates CSS-wide values from browser shorthands to their longhands", function (done) {
      parseCascade("div { place-items: initial; }", done, function (cascade) {
        expect(cascade.tags.get("div")).toBeDefined();
        expect(cascade.tags.get("div").style["align-items"]).toBeDefined();
        expect(cascade.tags.get("div").style["justify-items"]).toBeDefined();
        expect(cascade.tags.get("div").style["align-items"].value).toBe(
          adapt_css.ident.initial,
        );
        expect(cascade.tags.get("div").style["justify-items"].value).toBe(
          adapt_css.ident.initial,
        );
      });
    });

    it("caches non-shorthand properties after the first browser probe miss", function () {
      var validatorSet = adapt_cssvalid.baseValidatorSet();
      spyOn(validatorSet, "expandBrowserShorthand").and.callThrough();

      expect(validatorSet.getShorthand("accent-color", "red")).toBeNull();
      expect(validatorSet.getShorthand("accent-color", "blue")).toBeNull();
      expect(validatorSet.expandBrowserShorthand).toHaveBeenCalledTimes(1);
    });

    it("does not probe the browser for properties Vivliostyle validates itself", function () {
      var validatorSet = adapt_cssvalid.baseValidatorSet();
      spyOn(validatorSet, "expandBrowserShorthand").and.callThrough();

      // These are shorthands in the browser CSSOM, but Vivliostyle looks them
      // up by their own name after the cascade. (Issue #2116)
      expect(
        validatorSet.getShorthand("background-position", "var(--pos)"),
      ).toBeNull();
      // white-space is modeled as an explicit shorthand, so it is never
      // discovered through the browser's shorthand expansion.
      expect(
        validatorSet.getShorthand("white-space", "var(--ws)"),
      ).not.toBeNull();
      expect(validatorSet.expandBrowserShorthand).not.toHaveBeenCalled();
    });

    it("looks properties up case-insensitively", function () {
      var validatorSet = adapt_cssvalid.baseValidatorSet();
      spyOn(validatorSet, "expandBrowserShorthand").and.callThrough();

      // CSS property names are ASCII case-insensitive, so a name that kept the
      // author's casing must not fall through to browser expansion. (Issue #2116)
      expect(
        validatorSet.getShorthand("BACKGROUND-POSITION", "var(--pos)"),
      ).toBeNull();
      expect(
        validatorSet.getShorthand("Border-Spacing", "var(--bs)"),
      ).toBeNull();
      expect(validatorSet.expandBrowserShorthand).not.toHaveBeenCalled();

      // Vivliostyle's own shorthands are found regardless of casing too.
      expect(validatorSet.getShorthand("MARGIN")).toBe(
        validatorSet.getShorthand("margin"),
      );
    });

    it("stores var() declarations of mixed-case properties under the lowercased name", function (done) {
      parseCascade(
        "div { BORDER-SPACING: var(--bs); }",
        done,
        function (cascade) {
          expect(cascade.tags.get("div")).toBeDefined();
          expect(cascade.tags.get("div").style["border-spacing"]).toBeDefined();
          expect(
            cascade.tags.get("div").style["BORDER-SPACING"],
          ).toBeUndefined();
        },
      );
    });

    it("stores properties validated by the browser under the lowercased name (Issue #2633)", function (done) {
      parseCascade(
        "div { OVERFLOW-X: hidden; --Custom: 1 }",
        done,
        function (cascade) {
          expect(Object.keys(cascade.tags.get("div").style).sort()).toEqual([
            "--Custom",
            "overflow-x",
          ]);
        },
      );
    });

    it("follows the order of overflow and its longhands (Issue #2748)", function (done) {
      parseCascade(
        `.a { overflow: hidden; overflow-y: scroll; overflow: visible }
        .b { overflow: visible !important; overflow-y: scroll }
        .c { overflow: hidden scroll; overflow-x: clip }
        .d { overflow: -epubx-expr(page-number == 1 ? "visible" : "hidden") }
        .e { overflow: hidden; overflow: none }`,
        done,
        function (cascade) {
          const overflow = (name) =>
            Object.entries(cascade.classes.get(name).style).map(
              ([prop, value]) => `${prop}: ${value.value}`,
            );
          expect(overflow("a")).toEqual([
            "overflow-x: visible",
            "overflow-y: visible",
          ]);
          expect(overflow("b")).toEqual([
            "overflow-x: visible",
            "overflow-y: visible",
          ]);
          expect(overflow("c")).toEqual([
            "overflow-x: clip",
            "overflow-y: scroll",
          ]);
          expect(overflow("d")).toEqual([
            jasmine.stringMatching(/^overflow-x: -epubx-expr\(/),
            jasmine.stringMatching(/^overflow-y: -epubx-expr\(/),
          ]);
          expect(overflow("e")).toEqual([
            "overflow-x: hidden",
            "overflow-y: hidden",
          ]);
        },
      );
    });

    it("does not cache a browser shorthand miss for unresolved var values", function () {
      var validatorSet = adapt_cssvalid.baseValidatorSet();
      spyOn(validatorSet, "expandBrowserShorthand").and.callFake(
        function (name, value) {
          if (name !== "place-items") {
            return null;
          }
          if (value === "var(--items)") {
            return null;
          }
          if (value === "center start") {
            return {
              propList: ["align-items", "justify-items"],
              values: {
                "align-items": "center",
                "justify-items": "start",
              },
            };
          }
          return null;
        },
      );

      expect(
        validatorSet.getShorthand("place-items", "var(--items)"),
      ).toBeNull();
      expect(
        validatorSet.getShorthand("place-items", "center start"),
      ).not.toBeNull();
      expect(validatorSet.expandBrowserShorthand).toHaveBeenCalledTimes(2);
    });

    it("accepts browser shorthands with comma-list syntax", function (done) {
      parseCascade(
        "div { transition: opacity 1s ease, transform 2s linear; }",
        done,
        function (cascade) {
          expect(cascade.tags.get("div")).toBeDefined();
          expect(
            cascade.tags.get("div").style["transition-property"],
          ).toBeDefined();
          expect(
            cascade.tags.get("div").style["transition-duration"],
          ).toBeDefined();
          expect(
            cascade.tags
              .get("div")
              .style["transition-property"].value.toString(),
          ).toBe("opacity,transform");
          expect(
            cascade.tags
              .get("div")
              .style["transition-duration"].value.toString(),
          ).toBe("1s,2s");
        },
      );
    });

    it("lets all reset browser shorthand longhands that are not in ValidationTxt", function (done) {
      parseCascade(
        "div { transition: opacity 1s ease; all: initial; }",
        done,
        function (cascade) {
          expect(cascade.tags.get("div")).toBeDefined();
          expect(
            cascade.tags.get("div").style["transition-property"],
          ).toBeDefined();
          expect(
            cascade.tags.get("div").style["transition-duration"],
          ).toBeDefined();
          expect(
            cascade.tags.get("div").style["transition-property"].value,
          ).toBe(adapt_css.ident.initial);
          expect(
            cascade.tags.get("div").style["transition-duration"].value,
          ).toBe(adapt_css.ident.initial);
        },
      );
    });

    it("does not enumerate browser properties while creating the base validator set", function () {
      spyOn(window, "getComputedStyle").and.callThrough();

      adapt_cssvalid.baseValidatorSet();

      expect(window.getComputedStyle).not.toHaveBeenCalled();
    });

    it("reuses cached browser property names for repeated all lookups", function () {
      var validatorSet = adapt_cssvalid.baseValidatorSet();
      spyOn(validatorSet, "getBrowserPropertyNamesForAll").and.callThrough();

      expect(validatorSet.getShorthand("all")).not.toBeNull();
      expect(validatorSet.getShorthand("all")).not.toBeNull();
      expect(validatorSet.getBrowserPropertyNamesForAll).toHaveBeenCalledTimes(
        1,
      );
    });

    it("filters cached browser property names against later shorthand registrations", function () {
      var validatorSet = adapt_cssvalid.baseValidatorSet();

      validatorSet.allPropertyNames = null;
      validatorSet.browserPropertyNamesForAll = [
        "inset",
        "transition-property",
      ];

      expect(validatorSet.getPropertiesForAll()).not.toContain("inset");
      expect(validatorSet.getPropertiesForAll()).toContain(
        "transition-property",
      );
    });

    it("does not keep browser shorthand names in all after refresh", function (done) {
      parseCascade(
        "div { all: initial; position: absolute; top: 0; right: 0; }",
        done,
        function (cascade) {
          expect(cascade.tags.get("div")).toBeDefined();
          expect(cascade.tags.get("div").style["inset"]).toBeUndefined();
          expect(
            cascade.tags.get("div").style["inset-block-start"],
          ).toBeUndefined();
          expect(
            cascade.tags.get("div").style["inset-block-end"],
          ).toBeUndefined();
          expect(
            cascade.tags.get("div").style["inset-inline-start"],
          ).toBeUndefined();
          expect(
            cascade.tags.get("div").style["inset-inline-end"],
          ).toBeUndefined();
          expect(
            cascade.tags.get("div").style["position"].value.toString(),
          ).toBe("absolute");
          expect(cascade.tags.get("div").style["top"].value.toString()).toBe(
            "0",
          );
          expect(cascade.tags.get("div").style["right"].value.toString()).toBe(
            "0",
          );
        },
      );
    });

    it("keeps self-referential custom property declarations through the parser path", function (done) {
      parseCascade("div { --a: var(--a, red); }", done, function (cascade) {
        expect(cascade.tags.get("div")).toBeDefined();
        expect(cascade.tags.get("div").style["--a"]).toBeDefined();
        expect(cascade.tags.get("div").style["--a"].value.toString()).toBe(
          "var(--a,red)",
        );
      });
    });
  });

  describe("invalid selector list recovery", function () {
    it("drops an invalid selector list instead of salvaging later selectors", function (done) {
      parseCascade(
        "p { background: lime; } foo % address, p { background: red; }",
        done,
        function (cascade) {
          expect(cascade.tags.get("p")).toBeDefined();
          expect(cascade.tags.get("p").style["background-color"]).toBeDefined();
          expect(
            cascade.tags.get("p").style["background-color"].value.toString(),
          ).toBe("lime");
        },
      );
    });

    it("drops an invalid selector list even when it uses !important", function (done) {
      parseCascade(
        "foo % address, p { background: red ! important; } p { background: lime; }",
        done,
        function (cascade) {
          expect(cascade.tags.get("p")).toBeDefined();
          expect(cascade.tags.get("p").style["background-color"]).toBeDefined();
          expect(
            cascade.tags.get("p").style["background-color"].value.toString(),
          ).toBe("lime");
        },
      );
    });
  });

  describe("contextually invalid selectors", function () {
    it("invalidates selectors continued after pseudo-elements inside :is()", function (done) {
      parseCascade(
        ":is(*, ::before) * { color: purple; }",
        done,
        function (_cascade, handler) {
          expect(handler.invalid).toBe(true);
        },
      );
    });

    it("invalidates pseudo-elements continued after pseudo-elements inside :is()", function (done) {
      parseCascade(
        ":is(*, ::before)::after { color: purple; }",
        done,
        function (_cascade, handler) {
          expect(handler.invalid).toBe(true);
        },
      );
    });
  });

  describe("typed attr() nested grammar regression", function () {
    it("accepts attr() with a type in math functions", function (done) {
      parseCascade(
        `div {
          width: max(attr(data-w type(<length>)));
          height: min(attr(data-h px), 100px);
          line-height: max(attr(data-n type(<number>)), 1.5);
          flex-grow: max(sign(attr(data-a type(<angle>))), 1);
          margin-left: max(foo-attr(1px));
        }`,
        done,
        function (cascade) {
          const style = cascade.tags.get("div").style;
          expect(style["width"]).toBeDefined();
          expect(style["height"]).toBeDefined();
          expect(style["line-height"]).toBeDefined();
          expect(style["flex-grow"]).toBeDefined();
          expect(style["margin-left"]).toBeUndefined();
        },
      );
    });

    it("accepts typed attr() inside string-set content lists", function (done) {
      parseCascade(
        'div { string-set: chapter attr(data-title type(<string>), "fallback"); }',
        done,
        function (cascade) {
          expect(cascade.tags.get("div")).toBeDefined();
          expect(cascade.tags.get("div").style["string-set"]).toBeDefined();
        },
      );
    });

    it("rejects unsupported attr() type() syntax inside string-set content lists", function (done) {
      parseCascade(
        'div { string-set: chapter attr(data-title type(<transform-list>), "fallback"); }',
        done,
        function (cascade, handler) {
          expect(handler.invalid).toBe(true);
          expect(cascade.tags.get("div")).toBeDefined();
          expect(cascade.tags.get("div").style["string-set"]).toBeUndefined();
        },
      );
    });
  });

  describe("typed attr() helper regression", function () {
    it("returns null for unsupported type() syntax", function () {
      expect(
        adapt_cssvalid.parseAttrValue(
          new adapt_exprs.LexicalScope(null),
          "rotate(30deg)",
          { kind: "syntax", syntax: "<transform-list>" },
        ),
      ).toBeNull();
    });

    it("parses frequency syntax using lowercase normalized units", function () {
      var value = adapt_cssvalid.parseAttrValue(
        new adapt_exprs.LexicalScope(null),
        "1kHz",
        {
          kind: "syntax",
          syntax: "<frequency>",
        },
      );
      expect(value && value.toString()).toBe("1khz");
    });
  });

  describe("page viewport units", function () {
    it("accepts a math function with an internal page viewport unit", function (done) {
      // A browser does not know the `pv*` units of this engine, so
      // `CSS.supports()` rejects a value that uses one although this engine
      // resolves it, e.g. against the size of the page box: the check is made
      // with such a unit replaced by a length, so `width: min(2pvw, 50px)` is
      // a valid width here. (Review)
      parseCascade("div { width: min(2pvw, 50px); }", done, function (cascade) {
        expect(cascade.tags.get("div").style["width"]).toBeDefined();
        expect(cascade.tags.get("div").style["width"].value.toString()).toBe(
          "min(2pvw,50px)",
        );
      });
    });

    it("rejects a math function that mixes types with the internal unit", function (done) {
      // The internal unit is replaced by a length, so the rest of the value is
      // checked as written: `min(2pvw, 1)` mixes a length and a number and is
      // invalid, as it is for the browser. (Review)
      parseCascade("div { width: min(2pvw, 1); }", done, function (cascade) {
        expect(cascade.tags.get("div").style["width"]).toBeUndefined();
      });
    });

    it("rejects an unknown function with the internal unit", function (done) {
      parseCascade("div { width: foo(2pvw); }", done, function (cascade) {
        expect(cascade.tags.get("div").style["width"]).toBeUndefined();
      });
    });
  });

  describe("ValidatorSet", function () {
    it("should parse simple validator and simple rule", function (done) {
      var validatorSet = new adapt_cssvalid.ValidatorSet();
      validatorSet.initBuiltInValidators();
      validatorSet.parse("foo-or = bar | [ baz || biz ];");
      var handler = cascadeParserHandler(validatorSet);
      var warnListener = jasmine.createSpy("warn listener");
      vivliostyle_logging.logger.addListener(
        vivliostyle_logging.LogLevel.WARN,
        warnListener,
      );
      adapt_task.start(function () {
        adapt_cssparse
          .parseStylesheetFromText(
            ".test { foo-or: bar; }\n.test2 { foo-or: baz biz; }",
            handler.owner,
            null,
            null,
          )
          .then(function (result) {
            expect(result).toBe(true);
            expect(warnListener).not.toHaveBeenCalled();
            done();
          });
        return adapt_task.newResult(true);
      });
    });

    it("rejects invalid single values for text-autospace-like nested alternates", function () {
      var validatorSet = new adapt_cssvalid.ValidatorSet();
      validatorSet.initBuiltInValidators();
      validatorSet.parse(
        "foo = normal | auto | no-autospace | [[ ideograph-alpha || ideograph-numeric || punctuation ] || [ insert | replace ]];",
      );

      expect(
        adapt_css.getName("x").visit(validatorSet.validators.get("foo")),
      ).toBe(null);
    });

    it("accepts valid single values for text-autospace-like nested alternates", function () {
      var validatorSet = new adapt_cssvalid.ValidatorSet();
      validatorSet.initBuiltInValidators();
      validatorSet.parse(
        "foo = normal | auto | no-autospace | [[ ideograph-alpha || ideograph-numeric || punctuation ] || [ insert | replace ]];",
      );

      expect(
        adapt_css
          .getName("punctuation")
          .visit(validatorSet.validators.get("foo")),
      ).not.toBe(null);
    });

    it("should parse simple validator that compare values case-insensitively.", function (done) {
      var validatorSet = new adapt_cssvalid.ValidatorSet();
      validatorSet.initBuiltInValidators();
      validatorSet.parse("foo = bAr | Baz | bIZ ;");
      var handler = cascadeParserHandler(validatorSet);
      var warnListener = jasmine.createSpy("warn listener");
      vivliostyle_logging.logger.addListener(
        vivliostyle_logging.LogLevel.WARN,
        warnListener,
      );
      adapt_task.start(function () {
        adapt_cssparse
          .parseStylesheetFromText(
            ".test { foo: bar; }\n" +
              ".test2 { foo: BAR; }" +
              ".test3 { foo: Bar; }" +
              ".test4 { foo: bAr; }" +
              ".test5 { foo: baR; }" +
              ".test6 { foo: BAZ; }" +
              ".test6 { foo: biz; }" +
              "",
            handler.owner,
            null,
            null,
          )
          .then(function (result) {
            expect(result).toBe(true);
            expect(warnListener).not.toHaveBeenCalled();
            done();
          });
        return adapt_task.newResult(true);
      });
    });

    it("should parse selector functions through the dispatch owner", function (done) {
      var validatorSet = adapt_cssvalid.baseValidatorSet();
      var handler = cascadeParserHandler(validatorSet);
      handler.owner.startStylesheet(adapt_cssparse.StylesheetFlavor.USER_AGENT);
      var warnListener = jasmine.createSpy("warn listener");
      vivliostyle_logging.logger.addListener(
        vivliostyle_logging.LogLevel.WARN,
        warnListener,
      );
      adapt_task.start(function () {
        adapt_cssparse
          .parseStylesheetFromText(
            '@namespace epub "http://www.idpf.org/2007/ops";\n:not(a[epub|type~="noteref"], a[epub\\:type~="noteref"], a[role~="doc-noteref"])::footnote-call { content: counter(footnote); }',
            handler.owner,
            null,
            null,
          )
          .then(function (result) {
            expect(result).toBe(true);
            expect(warnListener).not.toHaveBeenCalled();
            done();
          });
        return adapt_task.newResult(true);
      });
    });
    it("should parse semantic footnote noteref default selectors", function (done) {
      var validatorSet = adapt_cssvalid.baseValidatorSet();
      var handler = cascadeParserHandler(validatorSet);
      handler.owner.startStylesheet(adapt_cssparse.StylesheetFlavor.USER_AGENT);
      var warnListener = jasmine.createSpy("warn listener");
      vivliostyle_logging.logger.addListener(
        vivliostyle_logging.LogLevel.WARN,
        warnListener,
      );
      adapt_task.start(function () {
        adapt_cssparse
          .parseStylesheetFromText(
            '@namespace epub "http://www.idpf.org/2007/ops";\na[epub|type="noteref"]:not(sup > *, :has(> sup)),\na[epub\\:type="noteref"]:not(sup > *, :has(> sup)),\na[role="doc-noteref"]:not(sup > *, :has(> sup)) { font-size: 0.75em; vertical-align: super; line-height: 0; }',
            handler.owner,
            null,
            null,
          )
          .then(function (result) {
            expect(result).toBe(true);
            expect(warnListener).not.toHaveBeenCalled();
            done();
          });
        return adapt_task.newResult(true);
      });
    });
    it("should parse validator and space rule", function (done) {
      var validatorSet = new adapt_cssvalid.ValidatorSet();
      validatorSet.initBuiltInValidators();
      validatorSet.parse("foo = SPACE(IDENT+);");
      var handler = cascadeParserHandler(validatorSet);
      var warnListener = jasmine.createSpy("warn listener");
      vivliostyle_logging.logger.addListener(
        vivliostyle_logging.LogLevel.WARN,
        warnListener,
      );
      adapt_task.start(function () {
        adapt_cssparse
          .parseStylesheetFromText(
            ".test { foo: bar; }\n.test2 { foo: bar baz boo; }",
            handler.owner,
            null,
            null,
          )
          .then(function (result) {
            expect(result).toBe(true);
            expect(warnListener).not.toHaveBeenCalled();
            done();
          });
        return adapt_task.newResult(true);
      });
    });

    it("should parse validator and comma rule", function (done) {
      var validatorSet = new adapt_cssvalid.ValidatorSet();
      validatorSet.initBuiltInValidators();
      validatorSet.parse("foo = COMMA( IDENT+ );");
      var handler = cascadeParserHandler(validatorSet);
      var warnListener = jasmine.createSpy("warn listener");
      vivliostyle_logging.logger.addListener(
        vivliostyle_logging.LogLevel.WARN,
        warnListener,
      );
      adapt_task.start(function () {
        adapt_cssparse
          .parseStylesheetFromText(
            ".test { foo: bar,baz; }\n .test2{ foo: bar; }",
            handler.owner,
            null,
            null,
          )
          .then(function (result) {
            expect(result).toBe(true);
            expect(warnListener).not.toHaveBeenCalled();
            done();
          });
        return adapt_task.newResult(true);
      });
    });

    it("should parse validator and complex comma rule", function (done) {
      var validatorSet = new adapt_cssvalid.ValidatorSet();
      validatorSet.initBuiltInValidators();
      validatorSet.parse("foo-comma = none | COMMA( [ bar | baz ]+ );");
      var handler = cascadeParserHandler(validatorSet);
      var warnListener = jasmine.createSpy("warn listener");
      vivliostyle_logging.logger.addListener(
        vivliostyle_logging.LogLevel.WARN,
        warnListener,
      );
      adapt_task.start(function () {
        adapt_cssparse
          .parseStylesheetFromText(
            ".test { foo-comma: none; }\n.test2 { foo-comma: bar,baz; }\n .test3 { foo-comma: bar; }",
            handler.owner,
            null,
            null,
          )
          .then(function (result) {
            expect(result).toBe(true);
            expect(warnListener).not.toHaveBeenCalled();
            done();
          });
        return adapt_task.newResult(true);
      });
    });

    it("should parse validator and complex space rule", function (done) {
      var validatorSet = new adapt_cssvalid.ValidatorSet();
      validatorSet.initBuiltInValidators();
      validatorSet.parse("spacefoo = none | SPACE( [ bar | baz ]+ );");
      var handler = cascadeParserHandler(validatorSet);
      var warnListener = jasmine.createSpy("warn listener");
      vivliostyle_logging.logger.addListener(
        vivliostyle_logging.LogLevel.WARN,
        warnListener,
      );
      adapt_task.start(function () {
        adapt_cssparse
          .parseStylesheetFromText(
            ".test { spacefoo: none; }\n.test2 { spacefoo: bar baz; }\n .test3 { spacefoo: bar; }",
            handler.owner,
            null,
            null,
          )
          .then(function (result) {
            expect(result).toBe(true);
            expect(warnListener).not.toHaveBeenCalled();
            done();
          });
        return adapt_task.newResult(true);
      });
    });
    it("should parse rule that contains function", function (done) {
      var validatorSet = new adapt_cssvalid.ValidatorSet();
      validatorSet.initBuiltInValidators();
      var validation_txt =
        "THE_VALUE = SPACE(IDENT+);\n" +
        "PRED_VALUE = [ fff | SPACE(bb bz)];" +
        "THE_FUNCTION = the-function(PRED_VALUE? THE_VALUE+);\n" +
        "AC_VALUES = STRING | THE_FUNCTION;" +
        "accept-function = COMMA(AC_VALUES+);";

      validatorSet.parse(validation_txt);
      var handler = cascadeParserHandler(validatorSet);
      var warnListener = jasmine.createSpy("warn listener");
      vivliostyle_logging.logger.addListener(
        vivliostyle_logging.LogLevel.WARN,
        warnListener,
      );
      adapt_task.start(function () {
        adapt_cssparse
          .parseStylesheetFromText(
            ".test { accept-function: the-function(foo bar); }\n" +
              ".test2 { accept-function: the-function(foo bar, bar baz); }\n" +
              ".test3 { accept-function: the-function(fff, foo bar, bar baz); }\n" +
              ".test4 { accept-function: the-function(bb bz, foo bar, bar baz); }",
            handler.owner,
            null,
            null,
          )
          .then(function (result) {
            expect(result).toBe(true);
            expect(warnListener).not.toHaveBeenCalled();
            done();
          });
        return adapt_task.newResult(true);
      });
    });
    it("should parse rule that contains slash", function (done) {
      var validatorSet = new adapt_cssvalid.ValidatorSet();
      validatorSet.initBuiltInValidators();
      validatorSet.parse("foo = bar( SPACE( POS_NUM [ SLASH POS_NUM ]? ) );");
      var handler = cascadeParserHandler(validatorSet);
      var warnListener = jasmine.createSpy("warn listener");
      vivliostyle_logging.logger.addListener(
        vivliostyle_logging.LogLevel.WARN,
        warnListener,
      );
      adapt_task.start(function () {
        adapt_cssparse
          .parseStylesheetFromText(
            ".test { foo: bar( 10 / 10 ) ; }\n" + ".test2 { foo: bar( 10 ) ; }",
            handler.owner,
            null,
            null,
          )
          .then(function (result) {
            expect(result).toBe(true);
            expect(warnListener).not.toHaveBeenCalled();
            done();
          });
        return adapt_task.newResult(true);
      });
    });
    it("should parse font shorthand rule", function (done) {
      var validatorSet = new adapt_cssvalid.ValidatorSet();
      validatorSet.initBuiltInValidators();
      validatorSet.parse(
        "PPLENGTH = POS_LENGTH | ZERO | POS_PERCENTAGE;" +
          "FAMILY = SPACE(IDENT+) | STRING;" +
          "FAMILY_LIST = COMMA( FAMILY+ );" +
          "font-family = FAMILY_LIST;" +
          "font-size = xx-small | x-small | small | medium | large | x-large | xx-large | larger | smaller | PPLENGTH | POS_NUM;" +
          "font-style = normal | italic | oblique;" +
          "font-variant = normal | small-caps;" +
          "font-weight = normal | bold | bolder | lighter | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;" +
          "font-stretch = normal | wider | narrower | ultra-condensed | extra-condensed | condensed | semi-condensed | semi-expanded | expanded | extra-expanded | ultra-expanded;" +
          "line-height = normal | POS_NUM | PPLENGTH;" +
          "\n\n" +
          "DEFAULTS\n\n" +
          "font-family: serif;" +
          "font-style: normal;" +
          "font-size: medium;" +
          "font-variant: normal;" +
          "line-height: normal;" +
          "font-weight: normal;" +
          "\n\n" +
          "SHORTHANDS\n\n" +
          "font = FONT font-style font-variant font-weight font-stretch ;",
      );
      var handler = cascadeParserHandler(validatorSet);
      var warnListener = jasmine.createSpy("warn listener");
      vivliostyle_logging.logger.addListener(
        vivliostyle_logging.LogLevel.WARN,
        warnListener,
      );
      adapt_task.start(function () {
        adapt_cssparse
          .parseStylesheetFromText(
            ".test  { font: 80% sans-serif ; }\n" +
              '.test2 { font: 12px/14px "Times" ; }\n' +
              '.test3 { font: oblique small-caps bold 12px/14px "Times" ; }\n' +
              '.test4 { font: small-caps oblique 12px "Times" ; }\n' +
              '.test5 { font: oblique small-caps bold ultra-condensed 12px/14px "Times" ; }\n' +
              '.test6 { font: small-caps wider oblique 12px "Times" ; }\n' +
              ".test7 { font: status-bar ; }",
            handler.owner,
            null,
            null,
          )
          .then(function (result) {
            expect(result).toBe(true);
            expect(warnListener).not.toHaveBeenCalled();
            done();
          });
        return adapt_task.newResult(true);
      });
    });
  });
});
