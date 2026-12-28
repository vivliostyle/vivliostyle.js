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

import * as adapt_css from "../../../src/vivliostyle/css";
import * as adapt_csscasc from "../../../src/vivliostyle/css-cascade";
import * as adapt_cssparse from "../../../src/vivliostyle/css-parser";
import * as adapt_csstok from "../../../src/vivliostyle/css-tokenizer";
import * as adapt_exprs from "../../../src/vivliostyle/exprs";
import * as vivliostyle_css_page from "../../../src/vivliostyle/css-page";
import {
  PageBoxInstance,
  RootPageBox,
} from "../../../src/vivliostyle/page-master";
import * as adapt_task from "../../../src/vivliostyle/task";

describe("css-page", function () {
  var module = vivliostyle_css_page;
  var expected;

  describe("resolvePageSizeAndBleed", function () {
    beforeEach(function () {
      expected = {
        width: adapt_css.fullWidth,
        height: adapt_css.fullHeight,
        bleed: adapt_css.numericZero,
        bleedOffset: adapt_css.numericZero,
        cropOffset: adapt_css.numericZero,
      };
    });

    it("has fullWidth and fullHeight when nothing specified", function () {
      var resolved = module.resolvePageSizeAndBleed({});
      expect(resolved).toEqual(expected);
    });

    it("uses default dimensions when a second size component remains unevaluated", function () {
      var resolved = module.resolvePageSizeAndBleed({
        size: new adapt_csscasc.CascadeValue(
          new adapt_css.SpaceList([
            new adapt_css.Numeric(300, "px"),
            new adapt_css.Func("max", [new adapt_css.Numeric(500, "px")]),
          ]),
          0,
        ),
      });
      expect(resolved).toEqual(expected);
    });

    it("discards browser-only viewport units introduced after variable substitution", function () {
      for (const unit of ["svw", "lvh", "dvi", "dvmax"]) {
        const declaration = new adapt_csscasc.CascadeValue(
          new adapt_css.Numeric(1, unit),
          0,
        );
        const resolved = module.resolvePageSizeAndBleed({
          size: declaration,
          bleed: declaration,
          "crop-offset": declaration,
        });
        expect(resolved).withContext(unit).toEqual(expected);
        const context = new adapt_exprs.Context(
          new adapt_exprs.LexicalScope(null),
          800,
          600,
          16,
          20,
        );
        expect(module.evaluatePageSizeAndBleed(resolved, context))
          .withContext(unit)
          .toEqual({
            pageWidth: 800,
            pageHeight: 600,
            bleed: 0,
            bleedOffset: 0,
            cropOffset: 0,
          });
      }
    });

    it("has fullWidth and fullHeight when size=auto", function () {
      var resolved = module.resolvePageSizeAndBleed({
        size: new adapt_csscasc.CascadeValue(adapt_css.ident.auto, 0),
      });
      expect(resolved).toEqual(expected);
    });

    it("has the same width and height when only one length is specified in size property", function () {
      var resolved = module.resolvePageSizeAndBleed({
        size: new adapt_csscasc.CascadeValue(
          new adapt_css.Numeric(10, "cm"),
          0,
        ),
      });
      expected.width = new adapt_css.Numeric(10, "cm");
      expected.height = new adapt_css.Numeric(10, "cm");
      expect(resolved).toEqual(expected);
    });

    it("has the width and height specified in size property", function () {
      var resolved = module.resolvePageSizeAndBleed({
        size: new adapt_csscasc.CascadeValue(
          new adapt_css.SpaceList([
            new adapt_css.Numeric(10, "cm"),
            new adapt_css.Numeric(12, "cm"),
          ]),
          0,
        ),
      });
      expected.width = new adapt_css.Numeric(10, "cm");
      expected.height = new adapt_css.Numeric(12, "cm");
      expect(resolved).toEqual(expected);
    });

    it("has fullWidth and fullHeight when portrait of landscape is specified alone in size property", function () {
      var resolved = module.resolvePageSizeAndBleed({
        size: new adapt_csscasc.CascadeValue(adapt_css.getName("portrait"), 0),
      });
      expect(resolved).toEqual(expected);

      resolved = module.resolvePageSizeAndBleed({
        size: new adapt_csscasc.CascadeValue(adapt_css.ident.landscape, 0),
      });
      expect(resolved).toEqual(expected);
    });

    it("has the width and height of the paper size specified in size property", function () {
      var resolved = module.resolvePageSizeAndBleed({
        size: new adapt_csscasc.CascadeValue(adapt_css.getName("A5"), 0),
      });
      expected.width = new adapt_css.Numeric(148, "mm");
      expected.height = new adapt_css.Numeric(210, "mm");
      expect(resolved).toEqual(expected);

      resolved = module.resolvePageSizeAndBleed({
        size: new adapt_csscasc.CascadeValue(
          new adapt_css.SpaceList([
            adapt_css.getName("A5"),
            adapt_css.getName("portrait"),
          ]),
          0,
        ),
      });
      expected.width = new adapt_css.Numeric(148, "mm");
      expected.height = new adapt_css.Numeric(210, "mm");
      expect(resolved).toEqual(expected);

      resolved = module.resolvePageSizeAndBleed({
        size: new adapt_csscasc.CascadeValue(
          new adapt_css.SpaceList([
            adapt_css.getName("A5"),
            adapt_css.ident.landscape,
          ]),
          0,
        ),
      });
      expected.width = new adapt_css.Numeric(210, "mm");
      expected.height = new adapt_css.Numeric(148, "mm");
      expect(resolved).toEqual(expected);
    });

    it("has the default bleed offset value when 'crop' and/or 'cross' value is specified in 'marks' property", function () {
      var resolved = module.resolvePageSizeAndBleed({
        marks: new adapt_csscasc.CascadeValue(adapt_css.ident.none, 0),
      });
      expect(resolved).toEqual(expected);

      expected.bleedOffset = module.defaultBleedOffset;

      resolved = module.resolvePageSizeAndBleed({
        bleed: new adapt_csscasc.CascadeValue(adapt_css.numericZero, 0), // if bleed=auto, it computes to 6pt (see below)
        marks: new adapt_csscasc.CascadeValue(adapt_css.ident.crop, 0),
      });
      expect(resolved).toEqual(expected);

      resolved = module.resolvePageSizeAndBleed({
        marks: new adapt_csscasc.CascadeValue(adapt_css.ident.cross, 0),
      });
      expect(resolved).toEqual(expected);

      resolved = module.resolvePageSizeAndBleed({
        bleed: new adapt_csscasc.CascadeValue(adapt_css.numericZero, 0), // if bleed=auto, it computes to 6pt (see below)
        marks: new adapt_csscasc.CascadeValue(
          new adapt_css.SpaceList([
            adapt_css.ident.crop,
            adapt_css.ident.cross,
          ]),
          0,
        ),
      });
      expect(resolved).toEqual(expected);
    });

    it("has the bleed value specified in 'bleed' property when it is specified with a concrete length", function () {
      var resolved = module.resolvePageSizeAndBleed({
        bleed: new adapt_csscasc.CascadeValue(
          new adapt_css.Numeric(5, "mm"),
          0,
        ),
      });
      expected.bleed = new adapt_css.Numeric(5, "mm");
      expect(resolved).toEqual(expected);
    });

    it("'auto' bleed value computes to 6pt if 'marks' has 'crop'", function () {
      expected.bleedOffset = module.defaultBleedOffset;
      expected.bleed = new adapt_css.Numeric(6, "pt");

      var resolved = module.resolvePageSizeAndBleed({
        marks: new adapt_csscasc.CascadeValue(adapt_css.ident.crop, 0),
      });
      expect(resolved).toEqual(expected);

      resolved = module.resolvePageSizeAndBleed({
        bleed: new adapt_csscasc.CascadeValue(adapt_css.ident.auto, 0),
        marks: new adapt_csscasc.CascadeValue(adapt_css.ident.crop, 0),
      });
      expect(resolved).toEqual(expected);
    });

    it("'auto' bleed value computes to zero if 'marks' does not has 'crop'", function () {
      var resolved = module.resolvePageSizeAndBleed({
        bleed: new adapt_csscasc.CascadeValue(adapt_css.ident.auto, 0),
        marks: new adapt_csscasc.CascadeValue(adapt_css.ident.cross, 0),
      });
      expected.bleedOffset = module.defaultBleedOffset;
      expected.bleed = adapt_css.numericZero;
      expect(resolved).toEqual(expected);
    });
  });

  it("lets margin boxes inherit resolved page quotes and keeps local declarations", function () {
    const scope = new adapt_exprs.LexicalScope(null);
    const pageQuotes = new adapt_csscasc.CascadeValue(
      new adapt_css.Func("var", [adapt_css.getName("--quotes")]),
      0,
    );
    const localQuotes = new adapt_csscasc.CascadeValue(adapt_css.ident.none, 0);
    const pageMaster = new module.PageRuleMaster(
      scope,
      new RootPageBox(scope),
      {
        quotes: pageQuotes,
        [module.marginBoxesKey]: {
          "top-left": {},
          "top-right": { quotes: localQuotes },
        },
      },
    );
    const marginBoxes = pageMaster.children.filter(
      (box) => box instanceof module.PageMarginBoxPartition,
    );
    expect(pageMaster.specified.quotes).toBe(pageQuotes);
    expect(marginBoxes[0].specified.quotes).toBeUndefined();
    expect(marginBoxes[1].specified.quotes).toBe(localQuotes);
  });

  it("ignores the position property on page-margin boxes (Issue #2503)", function () {
    const value = (val) => new adapt_csscasc.CascadeValue(val, 1);
    const { relative, inherit } = adapt_css.ident;
    const partition = Object.create(module.PageMarginBoxPartition.prototype);
    for (const position of [relative, inherit]) {
      partition.marginBoxName = "top-left";
      partition.specified = {};
      partition.applySpecified({
        position: value(relative),
        "z-index": value(new adapt_css.Int(1)),
        [module.marginBoxesKey]: {
          "top-left": { position: value(position), "z-index": value(inherit) },
        },
      });
      expect(partition.specified["position"]).toBeUndefined();
      expect(partition.specified["z-index"].value.num).toBe(1);
    }
  });

  describe("math functions in page boxes (Issue #2738)", function () {
    function evaluate(name, text) {
      const scope = new adapt_exprs.LexicalScope(null);
      const context = new adapt_exprs.Context(scope, 400, 300, 16);
      const instance = Object.create(PageBoxInstance.prototype);
      instance.pageBox = { scope };
      instance.style = {};
      instance.cascaded = {
        [name]: new adapt_csscasc.CascadeValue(
          adapt_cssparse.parseValue(
            scope,
            new adapt_csstok.Tokenizer(text, null),
            "",
          ),
          1,
        ),
      };
      instance.resolveStyle(context);
      if (name === "column-count") {
        instance.style["width"] = new adapt_css.Numeric(100, "px");
        instance.initColumns();
      }
      return instance.getPropAsNumber(context, name);
    }

    it("evaluates font-relative units and percentages", function () {
      expect(evaluate("margin-left", "calc(5% + 1em)")).toBe(36);
      expect(evaluate("margin-top", "clamp(10px, 10%, 20px)")).toBe(20);
      expect(evaluate("padding-left", "max(1em, 5px)")).toBe(16);
    });

    it("evaluates floor() and ceil() (Issue #3030)", function () {
      expect(evaluate("margin-left", "calc(1em * floor(100px / 1em))")).toBe(
        96,
      );
      expect(evaluate("margin-left", "calc(1px * CEIL(9.5))")).toBe(10);
    });

    it("ignores a calculated page size of zero or less", function () {
      for (const text of ["-16px 300px", "300px 0px"]) {
        const { width, height } = module.resolvePageSizeAndBleed({
          size: new adapt_csscasc.CascadeValue(
            adapt_cssparse.parseValue(
              new adapt_exprs.LexicalScope(null),
              new adapt_csstok.Tokenizer(text, null),
              "",
            ),
            1,
          ),
        });
        expect(width).withContext(text).toBe(adapt_css.fullWidth);
        expect(height).withContext(text).toBe(adapt_css.fullHeight);
      }
    });

    it("does not change border-image properties", function () {
      const scope = new adapt_exprs.LexicalScope(null);
      const instance = Object.create(PageBoxInstance.prototype);
      instance.pageBox = { scope };
      instance.style = {};
      const value = adapt_cssparse.parseValue(
        scope,
        new adapt_csstok.Tokenizer("max(1, 2)", null),
        "",
      );
      instance.cascaded = {
        "border-image-width": new adapt_csscasc.CascadeValue(value, 1),
      };
      instance.resolveStyle(new adapt_exprs.Context(scope, 400, 300, 16));
      expect(instance.style["border-image-width"].toString()).toBe("max(1,2)");
    });

    it("clamps negative results except for margins", function () {
      expect(evaluate("margin-left", "min(-5px, 3px)")).toBe(-5);
      expect(evaluate("padding-left", "min(-5px, 3px)")).toBe(0);
      expect(evaluate("border-left-width", "calc(5px - 1em)")).toBe(0);
      // calc(100px - 200px) that was already evaluated
      expect(evaluate("width", "-100px")).toBe(0);
    });

    it("rounds column-count to an integer of 1 or more", function () {
      expect(evaluate("column-count", "max(1.2, 1.4)")).toBe(1);
      expect(evaluate("column-count", "2.5")).toBe(3);
      expect(evaluate("column-count", "min(0, 2)")).toBe(1);
      expect(evaluate("column-count", "3")).toBe(3);
      expect(evaluate("column-count", "round(up, 1.1, 1)")).toBe(2);
    });

    it("evaluates round() with a rounding strategy (Issue #3031)", function () {
      for (const [args, expected] of [
        ["up, 9.1px, 2px", 10],
        ["up, -9.1px, 2px", -8],
        ["down, 1em, 7px", 14],
        ["down, -9.1px, -2px", -10],
        ["down, 30px, 0.1px", 30],
        ["to-zero, 9.9px, 2px", 8],
        ["to-zero, -9.9px, 2px", -8],
        ["nearest, 9.1px, 2px", 10],
        ["DOWN, 10%, 1em", 32],
        ["up, round(down, 9.9px, 2px) + 1px, 5px", 10],
        ["to-zero, 5px, infinity * 1px", 0],
      ]) {
        expect(evaluate("margin-left", `round(${args})`))
          .withContext(args)
          .toBeCloseTo(expected);
      }
      expect(
        evaluate(
          "margin-left",
          "calc(340px - round(down, 340px, 28px) + 1px * round(up, 5.5))",
        ),
      ).toBe(10);
    });
  });

  describe("resolveCurrentColor (Issue #2973)", function () {
    function resolve(properties) {
      const style = {};
      for (const name in properties) {
        style[name] = new adapt_csscasc.CascadeValue(
          adapt_cssparse.parseValue(
            null,
            new adapt_csstok.Tokenizer(properties[name], null),
            "",
          ),
          1,
        );
      }
      const result = vivliostyle_css_page.resolveCurrentColor(style);
      return Object.fromEntries(
        Object.entries(result).map(([name, { value }]) => [name, `${value}`]),
      );
    }

    it("uses the color for borders and the outline without a color", function () {
      const result = resolve({
        color: "green",
        "border-top-style": "solid",
        "border-left-color": "red",
        "border-right-color": "initial",
      });
      expect(result["border-top-color"]).toBe("green");
      expect(result["border-bottom-color"]).toBe("green");
      expect(result["border-left-color"]).toBe("red");
      expect(result["border-right-color"]).toBe("green");
      expect(result["outline-color"]).toBe("green");
      expect(result["border-top-style"]).toBe("solid");
    });

    it("replaces currentcolor in all properties", function () {
      const result = resolve({
        color: "green",
        "border-top-color": "currentColor",
        "background-image": "linear-gradient(currentcolor, white)",
      });
      expect(result["border-top-color"]).toBe("green");
      expect(result["background-image"]).toBe("linear-gradient(green,white)");
    });

    it("keeps the cascade order of the replaced values", function () {
      const value = new adapt_csscasc.CascadeValue(
        adapt_css.getName("currentcolor"),
        3,
      );
      const layered = new adapt_csscasc.CascadeValue(
        adapt_css.ident.initial,
        5,
      );
      const result = vivliostyle_css_page.resolveCurrentColor({
        color: new adapt_csscasc.CascadeValue(adapt_css.getName("green"), 1),
        "border-top-color": value,
        "border-left-color": layered,
      });
      expect(`${result["border-top-color"].value}`).toBe("green");
      expect(result["border-top-color"].priority).toBe(3);
      expect(`${result["border-left-color"].value}`).toBe("green");
      expect(result["border-left-color"].priority).toBe(5);
      expect(result["border-right-color"].priority).toBe(0);
    });

    it("changes nothing without a valid color or with currentcolor in the color", function () {
      for (const color of [
        undefined,
        "currentcolor",
        "inherit",
        "color-mix(in srgb,currentcolor,white)",
        "10px",
      ]) {
        const properties = { "border-top-color": "currentcolor" };
        if (color) {
          properties.color = color;
        }
        expect(resolve(properties)).toEqual(properties);
      }
    });
  });

  describe("resolveEmInPageStyle", function () {
    function resolve(props, marginBox) {
      const toStyle = (props) =>
        Object.fromEntries(
          Object.entries(props).map(([name, text]) => [
            name,
            new adapt_csscasc.CascadeValue(
              adapt_cssparse.parseValue(
                null,
                new adapt_csstok.Tokenizer(text, null),
                "",
              ),
              0,
            ),
          ]),
        );
      const style = toStyle(props);
      if (marginBox) {
        style[module.marginBoxesKey] = { "top-left": toStyle(marginBox) };
      }
      module.resolveEmInPageStyle(
        style,
        new adapt_exprs.Context(null, 800, 600, 16),
      );
      const box = style[module.marginBoxesKey]?.["top-left"];
      return (name) => (marginBox ? box : style)[name].value.toString();
    }

    it("uses the font size of the page context", function () {
      const value = resolve({
        "margin-left": "2em",
        "margin-top": "calc(1em + 10px)",
        "margin-right": "2rem",
        "font-size": "200%",
      });
      expect(value("font-size")).toBe("32px");
      expect(value("margin-left")).toBe("64px");
      expect(value("margin-top")).toBe("calc(32px + 10px)");
      expect(value("margin-right")).toBe("2rem");
    });

    it("uses the root font size if none is specified", function () {
      expect(resolve({ "margin-left": "2em" })("margin-left")).toBe("32px");
      expect(
        resolve({ "font-size": "inherit", "margin-left": "2em" })(
          "margin-left",
        ),
      ).toBe("32px");
    });

    it("keeps an absolute font size keyword", function () {
      const value = resolve({ "font-size": "xx-large", "margin-left": "1em" });
      expect(value("font-size")).toBe("xx-large");
      expect(value("margin-left")).toBe("32px");
    });

    it("leaves a font size in lh, ex and so on to the browser", function () {
      const value = resolve(
        { "font-size": "40px", "line-height": "80px" },
        { "font-size": "1lh", width: "1em" },
      );
      expect(value("font-size")).toBe("1lh");
      expect(value("width")).toBe("1em");
    });

    it("ignores a negative font size", function () {
      const value = resolve(
        { "font-size": "40px" },
        { "font-size": "-10px", width: "1em" },
      );
      expect(value("width")).toBe("40px");
    });

    it("does not change the page size and custom properties", function () {
      const value = resolve({
        "font-size": "20px",
        size: "10em 20em",
        "--x": "1em",
      });
      expect(value("size")).toBe("10em 20em");
      expect(value("--x")).toBe("1em");
    });

    it("uses the font size of a margin box", function () {
      const value = resolve(
        { "font-size": "20px" },
        { "font-size": "2em", width: "3em" },
      );
      expect(value("font-size")).toBe("40px");
      expect(value("width")).toBe("120px");
      expect(resolve({ "font-size": "20px" }, { width: "3em" })("width")).toBe(
        "60px",
      );
    });
  });

  describe("resolvePageOrientation", function () {
    function style(value) {
      return value
        ? {
            "page-orientation": new adapt_csscasc.CascadeValue(
              adapt_css.getName(value),
              0,
            ),
          }
        : {};
    }

    it("resolves the page-orientation descriptor (Issue #1993)", function () {
      expect(module.resolvePageOrientation(style(null))).toBe("upright");
      expect(module.resolvePageOrientation(style("upright"))).toBe("upright");
      expect(module.resolvePageOrientation(style("rotate-left"))).toBe(
        "rotate-left",
      );
      expect(module.resolvePageOrientation(style("rotate-right"))).toBe(
        "rotate-right",
      );
      expect(module.resolvePageOrientation(style("inherit"))).toBe("upright");
    });
  });

  describe("PageParserHandler", function () {
    var pageProps, handler;

    function createHandler() {
      const scope = new adapt_exprs.LexicalScope(null);
      const dispatchHandler = new adapt_cssparse.DispatchParserHandler(
        scope,
        () => new adapt_cssparse.ParserHandler(scope),
      );
      return delegatePageRule(dispatchHandler);
    }

    function delegatePageRule(owner) {
      return owner.delegateTo(
        (delegation) =>
          new vivliostyle_css_page.PageParserHandler(
            owner.scope,
            owner,
            null,
            null,
            pageProps,
            delegation,
          ),
      );
    }

    beforeEach(function () {
      pageProps = {};
      handler = createHandler();
    });

    it("does not handle the rules around an invalid @page rule (Issue #2631)", function (done) {
      const { owner } = handler;
      const outer = owner.initialSlave;
      const properties = [];
      owner.takeBack(handler.delegation);
      outer.startPageRule = () => delegatePageRule(owner).startPageRule();
      outer.property = (name) => properties.push(name);
      spyOn(owner, "errorMsg");
      const invalidPageRules = [
        "@page :foo { margin: 0 }",
        "@page * { margin: 0 }",
        "@page # { margin: 0 }",
        "@page , { margin: 0 }",
        "@page :foo, { margin: 0 }",
        "@page *, { margin: 0 }",
        "@page;",
        "@page #;",
        "@page :foo;",
      ];
      const css = invalidPageRules.map((rule, i) => `p { a${i}: 0 } ${rule}`);
      adapt_task.start(() => {
        adapt_cssparse
          .parseStylesheetFromText(`${css.join(" ")} p { b: 0 }`, owner)
          .then(() => {
            expect(properties).toEqual([
              ...invalidPageRules.map((_, i) => `a${i}`),
              "b",
            ]);
            expect(owner.slave).toBe(outer);
            done();
          });
        return adapt_task.newResult(true);
      });
    });

    it("'bleed' and 'marks' specified in @page rule without page selectors are effective", function () {
      handler.startSelectorRule();
      handler.startRuleBody();
      handler.simpleProperty("size", new adapt_css.Numeric(100, "px"));
      handler.simpleProperty("bleed", new adapt_css.Numeric(10, "px"));
      handler.simpleProperty("marks", adapt_css.ident.crop);
      handler.endRule();

      expect(pageProps[""].size.value).toEqual(
        new adapt_css.Numeric(100, "px"),
      );
      expect(pageProps[""].bleed.value).toEqual(
        new adapt_css.Numeric(10, "px"),
      );
      expect(pageProps[""].marks.value).toBe(adapt_css.ident.crop);
    });

    it("'bleed' and 'marks' specified in @page rules with page selectors are ignored", function () {
      handler.startSelectorRule();
      handler.pseudoclassSelector("left", null);
      handler.startRuleBody();
      handler.simpleProperty("size", new adapt_css.Numeric(120, "px"));
      handler.simpleProperty("bleed", new adapt_css.Numeric(20, "px"));
      handler.simpleProperty("marks", adapt_css.ident.cross);
      handler.endRule();

      handler = createHandler();
      handler.startSelectorRule();
      handler.startRuleBody();
      handler.simpleProperty("size", new adapt_css.Numeric(100, "px"));
      handler.simpleProperty("bleed", new adapt_css.Numeric(10, "px"));
      handler.simpleProperty("marks", adapt_css.ident.crop);
      handler.endRule();

      handler = createHandler();
      handler.startSelectorRule();
      handler.pseudoclassSelector("right", null);
      handler.startRuleBody();
      handler.simpleProperty("size", new adapt_css.Numeric(130, "px"));
      handler.simpleProperty("bleed", new adapt_css.Numeric(30, "px"));
      handler.simpleProperty("marks", adapt_css.ident.cross);
      handler.endRule();

      // multiple selectors separated by comma
      handler = createHandler();
      handler.startSelectorRule();
      handler.pseudoclassSelector("first", null);
      handler.nextSelector();
      handler.tagSelector(null, "foo");
      handler.startRuleBody();
      handler.simpleProperty("size", new adapt_css.Numeric(140, "px"));
      handler.simpleProperty("bleed", new adapt_css.Numeric(40, "px"));
      handler.simpleProperty("marks", adapt_css.ident.cross);
      handler.endRule();

      // a selector with a name and multiple page pseudo classes
      handler = createHandler();
      handler.startSelectorRule();
      handler.pseudoclassSelector("left", null);
      handler.pseudoclassSelector("first", null);
      handler.tagSelector(null, "bar");
      handler.startRuleBody();
      handler.simpleProperty("size", new adapt_css.Numeric(150, "px"));
      handler.simpleProperty("bleed", new adapt_css.Numeric(50, "px"));
      handler.simpleProperty("marks", adapt_css.ident.cross);
      handler.endRule();

      expect(pageProps[""].size.value).toEqual(
        new adapt_css.Numeric(100, "px"),
      );
      expect(pageProps[""].bleed.value).toEqual(
        new adapt_css.Numeric(10, "px"),
      );
      expect(pageProps[""].marks.value).toBe(adapt_css.ident.crop);

      expect(pageProps[":left"].size.value).toEqual(
        new adapt_css.Numeric(120, "px"),
      );
      expect(pageProps[":left"].bleed.value).toEqual(
        new adapt_css.Numeric(10, "px"),
      );
      expect(pageProps[":left"].marks.value).toBe(adapt_css.ident.crop);

      expect(pageProps[":right"].size.value).toEqual(
        new adapt_css.Numeric(130, "px"),
      );
      expect(pageProps[":right"].bleed.value).toEqual(
        new adapt_css.Numeric(10, "px"),
      );
      expect(pageProps[":right"].marks.value).toBe(adapt_css.ident.crop);

      expect(pageProps[":first"].size.value).toEqual(
        new adapt_css.Numeric(140, "px"),
      );
      expect(pageProps[":first"].bleed.value).toEqual(
        new adapt_css.Numeric(10, "px"),
      );
      expect(pageProps[":first"].marks.value).toBe(adapt_css.ident.crop);

      expect(pageProps["foo"].size.value).toEqual(
        new adapt_css.Numeric(140, "px"),
      );
      expect(pageProps["foo"].bleed.value).toEqual(
        new adapt_css.Numeric(10, "px"),
      );
      expect(pageProps["foo"].marks.value).toBe(adapt_css.ident.crop);

      expect(pageProps["bar:first:left"].size.value).toEqual(
        new adapt_css.Numeric(150, "px"),
      );
      expect(pageProps["bar:first:left"].bleed.value).toEqual(
        new adapt_css.Numeric(10, "px"),
      );
      expect(pageProps["bar:first:left"].marks.value).toBe(
        adapt_css.ident.crop,
      );
    });

    it(":nth(An+B of <page-type>) has higher specificity than page type selector", function () {
      handler.startSelectorRule();
      handler.pseudoclassSelector("nth", [2, 1, "chapter"]);
      handler.startRuleBody();
      handler.simpleProperty("size", new adapt_css.Numeric(100, "px"));
      handler.endRule();

      handler = createHandler();
      handler.startSelectorRule();
      handler.tagSelector(null, "chapter");
      handler.startRuleBody();
      handler.simpleProperty("size", new adapt_css.Numeric(200, "px"));
      handler.endRule();

      expect(pageProps[":nth(2n+1 of chapter)"].size.priority).toBeGreaterThan(
        pageProps["chapter"].size.priority,
      );
    });
  });
});
