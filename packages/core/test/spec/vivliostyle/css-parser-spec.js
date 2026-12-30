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

import * as adapt_cssparse from "../../../src/vivliostyle/css-parser";
import * as adapt_cssnesting from "../../../src/vivliostyle/css-nesting";
import * as adapt_csstok from "../../../src/vivliostyle/css-tokenizer";
import * as adapt_exprs from "../../../src/vivliostyle/exprs";
import * as adapt_task from "../../../src/vivliostyle/task";

describe("css-tokenizer", function () {
  function tokensOf(text) {
    const tokenizer = new adapt_csstok.Tokenizer(text, { error: () => {} });
    const tokens = [];
    for (;;) {
      const token = tokenizer.token();
      if (token.type === adapt_csstok.TokenType.EOF) {
        return tokens;
      }
      tokens.push([token.type, token.text]);
      tokenizer.consume();
    }
  }

  const { URL, IDENT, INVALID, STR, C_PAR } = adapt_csstok.TokenType;

  it("reads url() up to the closing parenthesis (Issue #2845)", function () {
    expect(tokensOf("url(a{b[c.png) x")).toEqual([
      [URL, "a{b[c.png"],
      [IDENT, "x"],
    ]);
    expect(tokensOf("url( {{A}} ) x")).toEqual([
      [URL, "{{A}}"],
      [IDENT, "x"],
    ]);
    for (const url of ["url( { test )", "url(a(b)", "url(a b\\) { c)"]) {
      expect(tokensOf(`${url} x`)).toEqual([
        [INVALID, jasmine.any(String)],
        [IDENT, "x"],
      ]);
    }
    // Not a URL token but a function with a string
    expect(tokensOf("url('a' 'b)') x").slice(1)).toEqual([
      [STR, "b)"],
      [C_PAR, jasmine.any(String)],
      [IDENT, "x"],
    ]);
  });

  function stringOf(text) {
    const token = new adapt_csstok.Tokenizer(text, {
      error: () => {},
    }).token();
    return token.type === adapt_csstok.TokenType.STR ? token.text : null;
  }

  it("removes escaped newlines in strings (Issue #2531)", function () {
    expect(stringOf('"a\\\nb"')).toBe("ab");
    expect(stringOf("'a\\\r\nb\\\r c'")).toBe("ab c");
    expect(stringOf('"a\\a\nb"')).toBe("a\nb");
    expect(stringOf('"a\\\\b\\"c"')).toBe('a\\b"c');
    expect(stringOf('"a\\\fb"')).toBe("ab");
    expect(stringOf('"a\nb"')).toBe(null);
    expect(stringOf('"a\\\r\fb"')).toBe(null);
    expect(stringOf('"a\\\\\nb"')).toBe(null);
  });

  it("closes a string at the end of the input (Issue #2577)", function () {
    expect(stringOf('"a b')).toBe("a b");
    expect(stringOf("'a\\\n b")).toBe("a b");
    expect(stringOf('"a\\')).toBe("a");
    expect(stringOf('"a\\\\')).toBe("a\\");
    expect(stringOf('"a\fb')).toBe(null);
  });
});

describe("css-parser", function () {
  describe("Parser", function () {
    var scope = new adapt_exprs.LexicalScope(null);
    var handler = new adapt_cssparse.DispatchParserHandler(
      scope,
      () => new adapt_cssparse.ParserHandler(scope),
    );

    beforeEach(function () {
      spyOn(handler, "error");
      spyOn(handler, "attributeSelector");
      spyOn(handler, "idSelector");
      spyOn(handler, "pseudoclassSelector");
      spyOn(handler, "startFuncWithSelector");
      spyOn(handler, "endFuncWithSelector");
      spyOn(handler, "pushSelectorText");
      spyOn(handler, "pseudoelementSelector");
    });

    function parse(done, text, fn) {
      var tokenizer = new adapt_csstok.Tokenizer(text, handler);

      adapt_task.start(function () {
        adapt_cssparse
          .parseStylesheet(tokenizer, handler, null, null)
          .then(function (result) {
            expect(result).toBe(true);
            fn();
            done();
          });
        return adapt_task.newResult(true);
      });
    }

    function parseSupports(done, text, fn) {
      spyOn(handler, "startWhenRule").and.callThrough();
      parse(done, text, function () {
        expect(handler.startWhenRule).toHaveBeenCalled();
        fn(handler.startWhenRule.calls.mostRecent().args[0]);
      });
    }

    function tokenize(text) {
      var tokenizer = new adapt_csstok.Tokenizer(text, handler);
      var tokens = [];
      while (true) {
        var token = tokenizer.token();
        tokens.push({
          type: token.type,
          text: token.text,
          position: token.position,
        });
        if (token.type === adapt_csstok.TokenType.EOF) {
          return tokens;
        }
        tokenizer.consume();
      }
    }

    function parseMediaQuery(text) {
      const mediaScope = new adapt_exprs.LexicalScope(null);
      const mediaHandler = new adapt_cssparse.ParserHandler(mediaScope);
      const tokenizer = new adapt_csstok.Tokenizer(text, mediaHandler);
      const expression = adapt_cssparse
        .parseMediaQuery(tokenizer, mediaHandler, "")
        .toExpr();
      return { expression, mediaScope };
    }

    describe("media queries", function () {
      it("represents value-less and value-bearing features separately", function () {
        const valueLess = parseMediaQuery("(color)").expression;
        const valueBearing = parseMediaQuery("(min-width: 600px)").expression;

        expect(valueLess).toEqual(jasmine.any(adapt_exprs.MediaBooleanTest));
        expect(valueLess.toString()).toBe("(color)");
        expect(valueBearing).toEqual(jasmine.any(adapt_exprs.MediaTest));
      });

      it("serializes escaped feature names as identifiers", function () {
        const valueLess = parseMediaQuery("(foo\\20 bar)").expression;
        const valueBearing = parseMediaQuery("(foo\\20 bar: 1)").expression;

        expect(valueLess.toString()).toBe("(foo\\20 bar)");
        expect(valueBearing.toString()).toBe("(foo\\20 bar:1)");
      });

      it("evaluates both feature variants in one condition", function () {
        const { expression, mediaScope } = parseMediaQuery(
          "(width) and (min-width: 600px)",
        );
        const context = new adapt_exprs.Context(mediaScope, 800, 600, 16, 20);

        expect(expression.evaluate(context)).toBe(true);
      });

      it("evaluates conditions as the browser does for print", function () {
        Object.entries({
          // Issue #2558
          "(min-width: 99999px) or (min-width: 0)": true,
          "(min-width: 99999px) or (max-width: 0)": false,
          // Issue #2643
          "not (max-width: 1px)": true,
          "(not (max-width: 1px))": true,
          "not (not (width))": true,
          "not (min-width: 0)": false,
          "(width) and (not (max-width: 1px))": true,
          "print and not (max-width: 1px)": true,
          // Issue #2559
          "(min-width: 0px), not (min-width: 0px)": true,
          "not (min-width: 0px), (min-width: 0px)": true,
          // `not` before a media type negates the whole query
          "not print": false,
          "not screen": true,
          "not print and (max-width: 1px)": true,
          "not print and (width) and (max-width: 1px)": true,
          "not print and (width)": false,
          "not print, print": true,
          // Issue #2557
          "not and": false,
          "not or": false,
          "not not": false,
          "not only": false,
          "not layer": false,
          // An unknown feature is neither true nor false
          "(foo)": false,
          "not (foo)": false,
          "not (foo: 1)": false,
          "not (foo > 1)": false,
          "not (width: foo)": false,
          "(foo) or (width)": true,
          "(not (grid)) and (not (grid))": true,
          "not ((grid) or (max-width: 1px))": true,
          "not ((foo) or (grid))": false,
          "not ((grid) or (foo))": false,
          "not ((foo) and (max-width: 1px))": true,
          "not ((max-width: 1px) and (foo))": true,
          "not ((foo) and (width))": false,
          "not ((width) and (foo))": false,
          "(foo\\29\\2c\\28 width)": false,
          "(foo\\29\\2c\\28 width: 1)": false,
          "(update)": false,
          "not (update)": true,
          "(update: none)": true,
          "not (orientation: bogus)": false,
          "(min-orientation: landscape)": false,
          "(monochrome = 0)": true,
          "(0 = monochrome)": true,
          "not (monochrome = 1)": true,
          // An invalid value or range is unknown
          "not (width > foo)": false,
          "not (0 < foo < 1)": false,
          "not (1px < width > 1px)": false,
          "not (900px < width < 1000px)": true,
          "not (700px < width < 1000px)": false,
          "(aspect-ratio > -1)": false,
          "not (max-aspect-ratio: -1)": false,
          "not (orientation = portrait)": false,
          "(min-width: 600)": false,
          "(min-width: calc(1px + 1px))": true,
          "(min-width: 1pvw)": true,
          "(max-width: 1pvw)": false,
          "(1pvw < width < 200pvw)": true,
          "not (width > 1pvw)": false,
          "(max-width: calc(1px - -1px))": false,
          "(min-resolution: calc(1dpi + 1dpi))": true,
          "(min-width)": false,
          // Issue #2561, Issue #2644
          aLL: true,
          "Print AND (Min-Width: 0)": true,
          "NOT (WIDTH > 1px)": false,
          // Issue #2642
          "(orientation: landscape)": true,
          "(orientation: portrait)": false,
          "(orientation)": true,
          "(min-aspect-ratio: 4/3)": true,
          "(aspect-ratio > 4/3)": false,
          "(min-monochrome: 0)": true,
          "(min-color-index: 0)": true,
          // Issue #2592, Issue #2593
          "(min-resolution: 1dpi)": true,
          "(min-resolution: calc(1dpi * 2))": true,
          "(max-resolution: 1dpi)": false,
          "(grid: 0)": true,
          "(grid)": false,
          "not (grid)": true,
          // Issue #2848
          "(min-width: 50%)": false,
          "(min-width: calc(50%))": false,
          "not (min-width: calc(50%))": false,
          "(width >= calc(1px + 1%))": false,
          "(resolution >= calc(sign(50%) * 1dpi))": false,
          "(50%)": false,
          "not (50%)": false,
          "not (0)": false,
        }).forEach(([query, expected]) => {
          const { expression, mediaScope } = parseMediaQuery(query);
          const context = new adapt_exprs.Context(mediaScope, 800, 600, 16, 20);
          expect(!!expression.evaluate(context))
            .withContext(query)
            .toBe(expected);
        });
      });

      it("rejects `not` mixed with `and` or `or`", function () {
        [
          "(width) and not (grid)",
          "(grid) or not (grid)",
          "(not (grid) and (width))",
        ].forEach((query) => {
          const mediaHandler = new adapt_cssparse.ParserHandler(
            new adapt_exprs.LexicalScope(null),
          );
          expect(
            adapt_cssparse.parseMediaQuery(
              new adapt_csstok.Tokenizer(query, mediaHandler),
              mediaHandler,
              "",
            ),
          )
            .withContext(query)
            .toBeNull();
        });
      });

      it("evaluates media feature ranges (Issue #2591)", function () {
        Object.entries({
          "(width > 799px)": true,
          "(width > 800px)": false,
          "(width >= 800px)": true,
          "(width < 800px)": false,
          "(width <= 800px)": true,
          "(width = 800px)": true,
          "(801px > width)": true,
          "(800px > width)": false,
          "(700px <= width <= 900px)": true,
          "(700px <= width < 800px)": false,
          "(800px < width <= 900px)": false,
          "(900px > width > 700px)": true,
          "(width >= 50em) and (height < calc(40em))": true,
          "(width >= 51em)": false,
          "(foo >= 0)": false,
          "(foo <= 0)": false,
          // Invalid ranges
          "(1px < width > 1px)": false,
          "(900px > width < 900px)": false,
          "(800px = width = 800px)": false,
          "(1px < width = 800px)": false,
          "(width > height)": false,
          "(height < width)": false,
          "(width = width)": false,
          "(1px < width > height)": false,
          "(1px < width < height)": false,
          // A name is not a value
          "(width: width)": false,
          "(min-width: height)": false,
          "(max-width: infinity)": false,
          // Calculations
          "(min-width: calc(pi * 200px))": true,
          "(min-width: calc(PI * 400px))": false,
          "(width < calc(infinity * 1px))": true,
          "(min-width: calc(NaN * 1px))": false,
          "(min-width: calc(foo * 1px))": false,
          "(min-width: calc(constructor))": false,
          "(min-width: calc(100px, 1000px))": false,
          '(min-width: calc("100"))': false,
          "(min-width: calc((pi) * 200px))": true,
          "(min-width: calc((pi) * 400px))": false,
          "(min-width: calc(-infinity * 1px))": true,
          "(max-width: calc(-infinity * 1px))": false,
          "(min-width: CALC(800px))": true,
          "(min-width: Calc(801px))": false,
          "(min-width: MAX(100px, 801px))": false,
        }).forEach(([text, expected]) => {
          const { expression, mediaScope } = parseMediaQuery(text);
          const context = new adapt_exprs.Context(mediaScope, 800, 600, 16, 20);
          context.rootFontSize = 10;
          expect(!!expression.evaluate(context))
            .withContext(text)
            .toBe(expected);
        });
      });
    });

    it("ignores <!-- and --> between rules (Issue #2563)", function (done) {
      spyOn(handler, "property");
      parse(
        done,
        "<!-- .a { color: red; } --> --> .b { color: red; } <!--",
        function () {
          expect(handler.property).toHaveBeenCalledTimes(2);
          expect(handler.error).not.toHaveBeenCalled();
        },
      );
    });

    describe("css nesting", function () {
      it("does not count brackets in url() without quotes (Issue #2845)", function () {
        expect(
          adapt_cssnesting.expandNesting(
            ".a { @media all { color: red; } } .b { src: url(a}b.png); } .c { src: url( { x ); } .d { color: red; }",
          ),
        ).toBe(
          "@media all { .a { color: red; } }\n.b { src: url(a}b.png); }\n.c { src: url( { x ); }\n.d { color: red; }",
        );
        // `#url` and `@url` are not functions
        for (const value of ['#url(a, ")")', '@url(a, ")")']) {
          expect(
            adapt_cssnesting.expandNesting(
              `.a { --x: ${value}; & b { color: red; } }`,
            ),
          ).toBe(`.a { --x: ${value}; }\n:is(.a) b { color: red; }`);
        }
      });

      it("does not end a rule at a brace in other brackets (Issue #2979)", function () {
        const nested = "#a { &.b { color: red; } }";
        const expanded = ":is(#a).b { color: red; }";
        for (const rules of [
          "#c { color: green; @foo [ color: red; } #c { color: red; } ]; }",
          "#c { color: green; foo ( } #c { color: red; } ); }",
          "#c { color: green; --x: { [ } ] ) }; }",
          "#c\\{\\( { color: green; }",
        ]) {
          expect(
            adapt_cssnesting.expandNesting(`${nested} ${rules} #d { x: y; }`),
          ).toBe(`${expanded}\n${rules}\n#d { x: y; }`);
        }
      });

      it("ends blocks without a closing brace at the end (Issue #2979)", function () {
        expect(
          adapt_cssnesting.expandNesting(
            "#a { &.b { color: red; } } @media all { #c { color: green; } #d { width: calc(1px; } }",
          ),
        ).toBe(
          ":is(#a).b { color: red; }\n@media all { #c { color: green; } #d { width: calc(1px; } }; } }",
        );
        expect(
          adapt_cssnesting.expandNesting("#a { color: red; &.b { color: green"),
        ).toBe("#a { color: red; }\n:is(#a).b { color: green; }");
      });

      it("expands nested selectors using :is() semantics", function () {
        expect(
          adapt_cssnesting.expandNesting(
            ".foo, #bar { > .baz, &.qux { color: red; } }",
          ),
        ).toBe(":is(.foo, #bar) > .baz, :is(.foo, #bar).qux { color: red; }");
      });

      it("keeps mixed declarations ordered around nested rules", function () {
        expect(
          adapt_cssnesting.expandNesting(
            ".foo, .foo::before { color: black; @media screen { color: white; } background: silver; }",
          ),
        ).toBe(
          ".foo, .foo::before { color: black; }\n@media screen { .foo, .foo::before { color: white; } }\n.foo, .foo::before { background: silver; }",
        );
      });

      it("wraps complex parent selectors with :is() when replacing &", function () {
        expect(
          adapt_cssnesting.expandNesting(
            "span > b { .test-4 section > & { color: red; } }",
          ),
        ).toBe(".test-4 section > :is(span > b) { color: red; }");
      });

      it("wraps compound-position ampersands with :is()", function () {
        expect(
          adapt_cssnesting.expandNesting(
            "div.test-14 { div& { color: green; } }",
          ),
        ).toBe("div:is(div.test-14) { color: green; }");
      });

      it("does not turn nested :has() replacements into matching selectors", function () {
        expect(
          adapt_cssnesting.expandNesting(
            "li:has(strong) { :has(> &) { background: red; } }",
          ),
        ).toBe(":has(> :where(:not(*))) { background: red; }");
      });

      it("keeps rules between <!-- and --> (Issue #2563)", function () {
        expect(
          adapt_cssnesting.expandNesting(
            "<!-- .foo { .bar { color: red; } } --> .baz { color: red; } <!--",
          ),
        ).toBe(
          "<!--\n:is(.foo) .bar { color: red; }\n-->\n.baz { color: red; }\n<!--",
        );
        expect(
          adapt_cssnesting.expandNesting(
            "@media print { <!-- .foo { .bar { color: red; } } }",
          ),
        ).not.toContain(":is(.foo) .bar");
      });

      it("parses nested rules without reporting syntax errors", function (done) {
        spyOn(handler, "property");
        parse(done, ".foo { .bar { color: red; } }", function () {
          expect(handler.error).not.toHaveBeenCalled();
          expect(handler.property).toHaveBeenCalled();
          expect(handler.property.calls.mostRecent().args[0]).toBe("color");
          expect(handler.property.calls.mostRecent().args[2]).toBe(false);
        });
      });

      it("parses forgiving nested selectors with unknown functions", function (done) {
        parse(
          done,
          ".does-not-exist { :is(.test-2, :unknown(div,&)) { color: green; } }",
          function () {
            expect(handler.error).not.toHaveBeenCalled();
          },
        );
      });

      it("captures recovered :has selector text after invalid selector items", function (done) {
        parse(done, ".foo:has(!, > .bar) {}", function () {
          var selectorTexts = handler.pushSelectorText.calls
            .allArgs()
            .map(function (args) {
              return args[0].trim();
            });
          expect(selectorTexts).toContain("> .bar");
          expect(
            selectorTexts.some(function (text) {
              return text.indexOf("!") >= 0;
            }),
          ).toBe(false);
        });
      });

      it("preserves invalid forgiving items during expansion", function () {
        expect(
          adapt_cssnesting.expandNesting(
            ".does-not-exist { :is(.test-1, !&) { color: green; } }",
          ),
        ).toBe(":is(.test-1, !:is(.does-not-exist)) { color: green; }");
      });

      it("does not replace escaped ampersands in nested selectors", function () {
        expect(
          adapt_cssnesting.expandNesting(
            ".foo { .bar\\&baz { color: green; } }",
          ),
        ).toBe(":is(.foo) .bar\\&baz { color: green; }");
      });

      it("does not split selector lists on escaped commas", function () {
        expect(
          adapt_cssnesting.expandNesting(
            ".foo { .bar\\,.baz { color: green; } }",
          ),
        ).toBe(":is(.foo) .bar\\,.baz { color: green; }");
      });

      it("returns declaration-only stylesheets unchanged", function () {
        expect(adapt_cssnesting.expandNesting("ul { background: green }")).toBe(
          "ul { background: green }",
        );
      });

      it("returns simple non-nested rules unchanged", function () {
        expect(adapt_cssnesting.expandNesting("h1 { color: blue }")).toBe(
          "h1 { color: blue }",
        );
      });

      it("preserves ideographic spaces inside string literals during expansion", function () {
        expect(
          adapt_cssnesting.expandNesting(
            '.toc::after { content: target-text(attr(href url), before) "　" target-text(attr(href url), content); }',
          ),
        ).toBe(
          '.toc::after { content: target-text(attr(href url), before) "　" target-text(attr(href url), content); }',
        );
      });

      it("preserves ASCII whitespace inside string literals during expansion", function () {
        expect(
          adapt_cssnesting.expandNesting(
            '.label::after { content: "  spaced   text  "; }',
          ),
        ).toBe('.label::after { content: "  spaced   text  "; }');
      });

      it("still expands nested rules with semicolonless declarations", function () {
        expect(
          adapt_cssnesting.expandNesting(
            ".foo { color: blue; .bar { background: green } }",
          ),
        ).toBe(".foo { color: blue; }\n:is(.foo) .bar { background: green; }");
      });

      it("still expands type selectors followed by pseudo-classes", function () {
        expect(
          adapt_cssnesting.expandNesting(".foo { a:hover { color: red; } }"),
        ).toBe(":is(.foo) a:hover { color: red; }");
      });

      it("still expands namespace-prefixed type selectors", function () {
        expect(
          adapt_cssnesting.expandNesting(".foo { |a { color: red; } }"),
        ).toBe(":is(.foo) |a { color: red; }");
      });

      it("keeps custom properties with a block in the value", function () {
        for (const value of ["foo{;}", "foo{a}bar", "hover{ color: red }"]) {
          expect(
            adapt_cssnesting.expandNesting(`p { --x:${value}; b { top: 0 } }`),
          ).toBe(`p { --x:${value}; }\n:is(p) b { top: 0; }`);
        }
      });

      it("parses semicolonless declarations after preprocessing", function (done) {
        spyOn(handler, "property");
        parse(done, "ul { background: green }", function () {
          expect(handler.error).not.toHaveBeenCalled();
          expect(handler.property).toHaveBeenCalled();
          expect(handler.property.calls.mostRecent().args[0]).toBe(
            "background",
          );
        });
      });

      it("parses simple semicolonless declarations after preprocessing", function (done) {
        spyOn(handler, "property");
        parse(done, "h1 { color: blue }", function () {
          expect(handler.error).not.toHaveBeenCalled();
          expect(handler.property).toHaveBeenCalled();
          expect(handler.property.calls.mostRecent().args[0]).toBe("color");
        });
      });
    });

    describe("empty and malformed declarations (Issue #2653)", function () {
      let events;

      beforeEach(function () {
        events = [];
        spyOn(handler, "property").and.callFake((name) => events.push(name));
        spyOn(handler, "startRuleBody").and.callFake(() => events.push("{"));
        spyOn(handler, "endRule").and.callFake(() => events.push("}"));
      });

      function parseStyleAttribute(text) {
        events.length = 0;
        handler.error.calls.reset();
        adapt_cssparse.parseStyleAttribute(
          new adapt_csstok.Tokenizer(text, handler),
          handler,
          "",
        );
        return events.join(" ");
      }

      it("ignores empty declarations in a style attribute", function () {
        expect(parseStyleAttribute("; color: green;; top: 0;")).toBe(
          "color top",
        );
        expect(parseStyleAttribute(" ; ")).toBe("");
        expect(handler.error).not.toHaveBeenCalled();
      });

      it("skips a malformed declaration in a style attribute", function () {
        for (const malformed of [
          ":red",
          "*zoom: 1",
          "foo",
          "10px",
          "(a; b) left: 0",
          "left: 0 }",
          "} left: 0",
          "{ left: 0; right: 0 } bottom: 0",
          ":foo(a; left: 0;)",
          "foo(a; bar(b); left: 0;)",
          "@x foo(a; left: 0;)",
          "@x } left: 0",
        ]) {
          expect(
            parseStyleAttribute(`color: green; ${malformed}; top: 0`),
          ).toBe("color top");
          expect(handler.error).toHaveBeenCalled();
        }
      });

      it("ends an at-rule in a style attribute at its block", function () {
        expect(
          parseStyleAttribute("color: green; @media all { left: 0 } top: 0"),
        ).toBe("color top");
        expect(parseStyleAttribute("color: green; @x; top: 0")).toBe(
          "color top",
        );
      });

      it("ignores empty declarations in every kind of rule", function (done) {
        parse(
          done,
          `p { ; color: green;; top: 0 }
          @page { ; margin: 0;; @top-left { ; content: "";; top: 0 }; left: 0 }
          @font-face { ; font-family: A;; src: url(a) }
          div { p { ; color: green;; top: 0 }; left: 0 }`,
          function () {
            expect(events.join(" ")).toBe(
              "{ color top } " +
                "{ margin { content top } left } " +
                "{ font-family src } " +
                "{ color top } { left }",
            );
            expect(handler.error).not.toHaveBeenCalled();
          },
        );
      });

      it("skips a malformed declaration in every kind of rule", function (done) {
        parse(
          done,
          `p { :red; color: green; *zoom: 1; top: 0; #x: 1 }
          @page { *zoom: 1; margin: 0; @top-left { :red; top: 0; foo } 10px; left: 0 }
          div { p { *zoom: 1; color: green; [a]; top: 0 } :red; left: 0 }`,
          function () {
            expect(events.join(" ")).toBe(
              "{ color top } " +
                "{ margin { top } left } " +
                "{ color top } { left }",
            );
          },
        );
      });

      it("ends an invalid @page rule at the semicolon (Issue #2631)", function (done) {
        parse(
          done,
          `@page; .a { top: 0 } @page a :first; .b { left: 0 }
          @page , { margin: 0; } .c { right: 0 } foo; .d { color: red } .e { bottom: 0 }
          @page # { margin: 0 } .f { height: 0 }
          @page # { margin: 0 } foo; .g { color: red } .h { width: 0 }
          @page #; .i { margin: 0 }`,
          function () {
            expect(events.join(" ")).toBe(
              "{ top } { left } { right } { bottom } { height } { width } { margin }",
            );
          },
        );
      });

      it("ends the rule after an unknown at-rule without a semicolon", function (done) {
        parse(
          done,
          "p { color: green; @x } .a { top: 0 } @page { left: 0; @x } .b { right: 0 }",
          function () {
            expect(events.join(" ")).toBe(
              "{ color } { top } { left } { right }",
            );
          },
        );
      });
    });

    describe("tokenizer recovery", function () {
      it("parses escaped characters in url() (Issue #2785)", function () {
        const { URL, IDENT } = adapt_csstok.TokenType;
        for (const [text, url] of [
          [String.raw`url("a\"b\\") x`, 'a"b\\'],
          [String.raw`url('a\'b(c)') x`, "a'b(c)"],
          [String.raw`url(a\)b\(\"\ c) x`, 'a)b(" c'],
          [String.raw`url("a\22 b\62") x`, 'a"bb'],
          [String.raw`url(\\) x`, "\\"],
          [String.raw`url( \)a ) x`, ")a"],
        ]) {
          const tokens = tokenize(text);
          expect(tokens[0].type).withContext(text).toBe(URL);
          expect(tokens[0].text).withContext(text).toBe(url);
          expect(tokens[1].type).withContext(text).toBe(IDENT);
        }
      });

      it("advances past standalone invalid delimiter characters after previous tokens", function () {
        var tokens = tokenize("a `");

        expect(
          tokens.map(function (token) {
            return token.type;
          }),
        ).toEqual([
          adapt_csstok.TokenType.IDENT,
          adapt_csstok.TokenType.INVALID,
          adapt_csstok.TokenType.EOF,
        ]);
        expect(tokens[0].text).toBe("a");
        expect(tokens[1].text).toBe("`");
        expect(tokens[2].position).toBe(3);
      });

      it("advances past repeated NUL bytes in misdecoded stylesheets", function () {
        var tokens = tokenize("@\u0000c\u0000h");

        expect(
          tokens
            .filter(function (token) {
              return token.type === adapt_csstok.TokenType.INVALID;
            })
            .map(function (token) {
              return token.text;
            }),
        ).toEqual(["\u0000", "\u0000"]);
        expect(
          tokens
            .filter(function (token) {
              return token.type === adapt_csstok.TokenType.IDENT;
            })
            .map(function (token) {
              return token.text;
            }),
        ).toEqual(["c", "h"]);
        expect(
          tokens.map(function (token) {
            return token.type;
          }),
        ).toEqual([
          adapt_csstok.TokenType.AT,
          adapt_csstok.TokenType.INVALID,
          adapt_csstok.TokenType.IDENT,
          adapt_csstok.TokenType.INVALID,
          adapt_csstok.TokenType.IDENT,
          adapt_csstok.TokenType.EOF,
        ]);
        expect(tokens[tokens.length - 1].position).toBe(5);
      });

      it("lets parser recovery reach the next selector after an invalid at-rule delimiter", function (done) {
        parse(done, "@foo `; #pass { color: green; }", function () {
          expect(handler.idSelector).toHaveBeenCalledWith("pass");
        });
      });
    });

    describe("@page selectors", function () {
      it("allows whitespace between @page and a leading pseudo-page", function (done) {
        parse(done, "@page :left { }", function () {
          expect(handler.error).not.toHaveBeenCalled();
          expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
            "left",
            null,
          );
        });
      });

      it("rejects a leading pseudo-page attached to @page", function (done) {
        parse(done, "@page: left { }", function () {
          expect(handler.error).toHaveBeenCalledWith(
            "E_CSS_PAGE_SELECTOR_SPACE",
            jasmine.anything(),
          );
          expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
        });
      });

      it("allows a pseudo-page attached to a named page", function (done) {
        parse(done, "@page chapter:left { }", function () {
          expect(handler.error).not.toHaveBeenCalled();
          expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
            "left",
            null,
          );
        });
      });

      it("rejects whitespace between a named page and its pseudo-page", function (done) {
        parse(done, "@page chapter :left { }", function () {
          expect(handler.error).toHaveBeenCalledWith(
            "E_CSS_PAGE_SELECTOR_SPACE",
            jasmine.anything(),
          );
          expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
        });
      });

      it("allows a leading pseudo-page immediately after a comma", function (done) {
        parse(done, "@page :first,:left { }", function () {
          expect(handler.error).not.toHaveBeenCalled();
        });
      });
    });

    describe("pseudoclass", function () {
      describe(":lang", function () {
        it("takes one identifier as an argument", function (done) {
          parse(done, ":lang(ja) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith("lang", [
              "ja",
            ]);
          });
        });

        it("error if no arguments are passed", function (done) {
          parse(done, ":lang() {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("error if invalid arguments are passed", function (done) {
          parse(done, ":lang(2) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });
      });

      describe(":dir", function () {
        it("takes one identifier as an argument", function (done) {
          parse(done, ":dir(rtl) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith("dir", [
              "rtl",
            ]);
          });
        });

        it("allows white space around the argument", function (done) {
          parse(done, ":dir( rtl ) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith("dir", [
              "rtl",
            ]);
          });
        });

        // Unlike :lang(), which errors out and cannot recover inside a
        // forgiving list, an invalid argument reaches the handler with an
        // empty params array (the same contract unknown functional
        // pseudo-classes follow). The handler can void the selector and an
        // enclosing forgiving list can recover.
        it("hands an empty argument list to the handler instead of erroring", function (done) {
          parse(done, ":dir() {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith("dir", []);
          });
        });

        it("consumes an argument that is not a single identifier", function (done) {
          parse(done, ":dir(ltr rtl) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith("dir", []);
          });
        });

        it("balances nested parentheses in an invalid argument", function (done) {
          parse(done, ":dir(a(b)) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith("dir", []);
          });
        });

        it("errors when the argument list is never closed", function (done) {
          parse(done, ":dir(rtl", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });
      });

      describe("function name case", function () {
        it("matches the selector functions case-insensitively", function (done) {
          parse(done, ":IS(.x) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.startFuncWithSelector).toHaveBeenCalledWith("is");
          });
        });

        it("matches :NOT() case-insensitively", function (done) {
          parse(done, ":NOT(.x) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.startFuncWithSelector).toHaveBeenCalledWith("not");
          });
        });

        it("matches :HAS() case-insensitively", function (done) {
          parse(done, ":HAS(q) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.startFuncWithSelector).toHaveBeenCalledWith("has");
          });
        });

        it("matches :lang() case-insensitively", function (done) {
          parse(done, ":LANG(ja) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith("lang", [
              "ja",
            ]);
          });
        });

        it("matches :nth-child() case-insensitively", function (done) {
          parse(done, ":NTH-CHILD(2n) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [2, 0],
            );
          });
        });
      });

      describe(":href-epub-type", function () {
        it("takes one identifier as an argument", function (done) {
          parse(done, ":href-epub-type(foo) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "href-epub-type",
              ["foo"],
            );
          });
        });

        it("error if no arguments are passed", function (done) {
          parse(done, ":href-epub-type() {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("error if invalid arguments are passed", function (done) {
          parse(done, ":href-epub-type(2) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });
      });

      describe(":nth-child", function () {
        it("can take 'odd' argument", function (done) {
          parse(done, ":nth-child(odd) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [2, 1],
            );
          });
        });

        it("can take 'even' argument", function (done) {
          parse(done, ":nth-child(even) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [2, 0],
            );
          });
        });

        it("reject '+-an' argument", function (done) {
          parse(done, ":nth-child(+-2n) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("reject '+-n' argument", function (done) {
          parse(done, ":nth-child(+-n) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("reject '+ an' argument", function (done) {
          parse(done, ":nth-child(+ 2n) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("can take 'n -0' argument", function (done) {
          parse(done, ":nth-child(n -0) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [1, 0],
            );
          });
        });

        it("reject 'n + -0' argument", function (done) {
          parse(done, ":nth-child(n + -0) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'n - -0' argument", function (done) {
          parse(done, ":nth-child(n - -0) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("can take 'n -a' argument", function (done) {
          parse(done, ":nth-child(n -3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [1, -3],
            );
          });
        });

        it("reject 'n + -a' argument", function (done) {
          parse(done, ":nth-child(n + -3) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'n - -a' argument", function (done) {
          parse(done, ":nth-child(n - -3) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("can take 'n+a' argument", function (done) {
          parse(done, ":nth-child(n+3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [1, 3],
            );
          });
        });

        it("can take 'n +a' argument", function (done) {
          parse(done, ":nth-child(n +3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [1, 3],
            );
          });
        });

        it("can take 'n + a' argument", function (done) {
          parse(done, ":nth-child(n + 3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [1, 3],
            );
          });
        });

        it("can take 'n - a' argument", function (done) {
          parse(done, ":nth-child(n - 3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [1, -3],
            );
          });
        });

        it("can take 'n - 0' argument", function (done) {
          parse(done, ":nth-child(n - 0) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [1, 0],
            );
          });
        });

        it("reject 'n b' argument", function (done) {
          parse(done, ":nth-child(n 2) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'n + +0' argument", function (done) {
          parse(done, ":nth-child(n + +0) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'n + +b' argument", function (done) {
          parse(done, ":nth-child(n + +3) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("can take 'n' argument", function (done) {
          parse(done, ":nth-child(n) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [1, 0],
            );
          });
        });

        it("can take 'n' argument with a plus sign", function (done) {
          parse(done, ":nth-child(+n) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [1, 0],
            );
          });
        });

        it("can take 'an' argument", function (done) {
          parse(done, ":nth-child(2n) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [2, 0],
            );
          });
        });

        it("can take '-an' argument", function (done) {
          parse(done, ":nth-child(-2n) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [-2, 0],
            );
          });
        });

        it("can take 'an' argument with a plus sign", function (done) {
          parse(done, ":nth-child(+2n) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [2, 0],
            );
          });
        });

        it("reject '+a n' argument", function (done) {
          parse(done, ":nth-child(+2 n) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'an+' argument", function (done) {
          parse(done, ":nth-child(2n+) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'an +' argument", function (done) {
          parse(done, ":nth-child(2n +) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("can take 'n' argument with a minus sign", function (done) {
          parse(done, ":nth-child(-n) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [-1, 0],
            );
          });
        });

        it("reject '- n' argument", function (done) {
          parse(done, ":nth-child(- n) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("can take '-n+b' argument", function (done) {
          parse(done, ":nth-child(-n+3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [-1, 3],
            );
          });
        });

        it("can take 'an -b' argument", function (done) {
          parse(done, ":nth-child(2n -1) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [2, -1],
            );
          });
        });

        it("can take 'an + b' argument", function (done) {
          parse(done, ":nth-child(2n + 3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [2, 3],
            );
          });
        });

        it("can take 'an- b' argument", function (done) {
          parse(done, ":nth-child(2n- 1) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [2, 1],
            );
          });
        });

        it("reject '+ an- b' argument", function (done) {
          parse(done, ":nth-child(+ 2n- 1) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'an- -b' argument", function (done) {
          parse(done, ":nth-child(2n- -1) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'an-' argument", function (done) {
          parse(done, ":nth-child(2n-) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'an -' argument", function (done) {
          parse(done, ":nth-child(2n -) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("reject '+ n-b' argument ", function (done) {
          parse(done, ":nth-child(+ n-3) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'n- +b' argument ", function (done) {
          parse(done, ":nth-child(n- +3) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'n- -b' argument ", function (done) {
          parse(done, ":nth-child(n- -3) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'n- -0' argument ", function (done) {
          parse(done, ":nth-child(n- -0) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("reject '+ an-b' argument ", function (done) {
          parse(done, ":nth-child(+ 2n-3) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("can take 'n-b' argument", function (done) {
          parse(done, ":nth-child(n-3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [1, -3],
            );
          });
        });

        it("can take '+n-b' argument", function (done) {
          parse(done, ":nth-child(+n-3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [1, -3],
            );
          });
        });

        it("can take 'an-b' argument", function (done) {
          parse(done, ":nth-child(2n-3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [2, -3],
            );
          });
        });

        it("can take '-n-b argument", function (done) {
          parse(done, ":nth-child(-n-10) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [-1, -10],
            );
          });
        });

        it("reject invalid identifier", function (done) {
          parse(done, ":nth-child(foo) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("can take 'b' argument", function (done) {
          parse(done, ":nth-child(3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [0, 3],
            );
          });
        });

        it("can take '+b' argument", function (done) {
          parse(done, ":nth-child(+3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [0, 3],
            );
          });
        });

        it("reject '+ b' argument", function (done) {
          parse(done, ":nth-child(+ 3) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("can take '-b' argument", function (done) {
          parse(done, ":nth-child(-3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "nth-child",
              [0, -3],
            );
          });
        });

        it("reject '- b' argument", function (done) {
          parse(done, ":nth-child(- 3) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });

        it("error if no arguments are passed", function (done) {
          parse(done, ":nth-child() {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoclassSelector).not.toHaveBeenCalled();
          });
        });
      });
      describe(":not", function () {
        it("can take type selector", function (done) {
          parse(done, ":not(h1) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.startFuncWithSelector).toHaveBeenCalledWith("not");
            expect(handler.endFuncWithSelector).toHaveBeenCalled();
          });
        });
        it("can take attribute selector", function (done) {
          parse(done, ":not([attr='foobar']) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.startFuncWithSelector).toHaveBeenCalledWith("not");
            expect(handler.endFuncWithSelector).toHaveBeenCalled();
          });
        });

        it("accepts ASCII-case-insensitive attribute selector flags", function (done) {
          parse(done, ":not([attr='OPEN' I]) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.attributeSelector).toHaveBeenCalledWith(
              "",
              "attr",
              adapt_csstok.TokenType.EQ,
              "OPEN",
              "i",
            );
          });
        });
        it("can take class selector", function (done) {
          parse(done, ":not(.klass) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.startFuncWithSelector).toHaveBeenCalledWith("not");
            expect(handler.endFuncWithSelector).toHaveBeenCalled();
          });
        });
        it("can take ID selector", function (done) {
          parse(done, ":not(#content) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.startFuncWithSelector).toHaveBeenCalledWith("not");
            expect(handler.endFuncWithSelector).toHaveBeenCalled();
          });
        });
        it("can take pseudo-class selector", function (done) {
          parse(done, ":not(:lang(ja)) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.startFuncWithSelector).toHaveBeenCalledWith("not");
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith("lang", [
              "ja",
            ]);
            expect(handler.endFuncWithSelector).toHaveBeenCalled();
          });
        });
        it("can take compound selector", function (done) {
          parse(done, ":not(div:lang(ja)) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.startFuncWithSelector).toHaveBeenCalledWith("not");
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith("lang", [
              "ja",
            ]);
            expect(handler.endFuncWithSelector).toHaveBeenCalled();
          });
        });
        it("can take adjacent selector", function (done) {
          parse(done, ":not(div + .foo) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.startFuncWithSelector).toHaveBeenCalledWith("not");
            expect(handler.endFuncWithSelector).toHaveBeenCalled();
          });
        });
        it("error if selector is invalid", function (done) {
          parse(done, ":not(.) {}", function () {
            expect(handler.startFuncWithSelector).toHaveBeenCalledWith("not");
            expect(handler.error).toHaveBeenCalled();
            expect(handler.endFuncWithSelector).toHaveBeenCalled();
          });
        });
        it("can take multiple selectors", function (done) {
          parse(done, ":not(div, .foo) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.startFuncWithSelector).toHaveBeenCalledWith("not");
            expect(handler.endFuncWithSelector).toHaveBeenCalled();
          });
        });
      });
      describe("pseudo-class followed by +", function () {
        it("should be parsed successfully", function (done) {
          parse(done, "div:empty + div {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoclassSelector).toHaveBeenCalledWith(
              "empty",
              null,
            );
          });
        });
      });
    });

    describe("pseudoelement", function () {
      describe("::nth-frgment", function () {
        it("can take 'odd' argument", function (done) {
          parse(done, "div::nth-fragment(odd) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [2, 1],
            );
          });
        });

        it("can take 'even' argument", function (done) {
          parse(done, "div::nth-fragment(even) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [2, 0],
            );
          });
        });

        it("reject '+-an' argument", function (done) {
          parse(done, "div::nth-fragment(+-2n) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("reject '+-n' argument", function (done) {
          parse(done, "div::nth-fragment(+-n) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("reject '+ an' argument", function (done) {
          parse(done, "div::nth-fragment(+ 2n) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("can take 'n -0' argument", function (done) {
          parse(done, "div::nth-fragment(n -0) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [1, 0],
            );
          });
        });

        it("reject 'n + -0' argument", function (done) {
          parse(done, "div::nth-fragment(n + -0) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'n - -0' argument", function (done) {
          parse(done, "div::nth-fragment(n - -0) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("can take 'n -a' argument", function (done) {
          parse(done, "div::nth-fragment(n -3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [1, -3],
            );
          });
        });

        it("reject 'n + -a' argument", function (done) {
          parse(done, "div::nth-fragment(n + -3) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'n - -a' argument", function (done) {
          parse(done, "div::nth-fragment(n - -3) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("can take 'n+a' argument", function (done) {
          parse(done, "div::nth-fragment(n+3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [1, 3],
            );
          });
        });

        it("can take 'n +a' argument", function (done) {
          parse(done, "div::nth-fragment(n +3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [1, 3],
            );
          });
        });

        it("can take 'n + a' argument", function (done) {
          parse(done, "div::nth-fragment(n + 3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [1, 3],
            );
          });
        });

        it("can take 'n - a' argument", function (done) {
          parse(done, "div::nth-fragment(n - 3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [1, -3],
            );
          });
        });

        it("can take 'n - 0' argument", function (done) {
          parse(done, "div::nth-fragment(n - 0) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [1, 0],
            );
          });
        });

        it("reject 'n b' argument", function (done) {
          parse(done, "div::nth-fragment(n 2) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'n + +0' argument", function (done) {
          parse(done, "div::nth-fragment(n + +0) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'n + +b' argument", function (done) {
          parse(done, "div::nth-fragment(n + +3) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("can take 'n' argument", function (done) {
          parse(done, "div::nth-fragment(n) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [1, 0],
            );
          });
        });

        it("can take 'n' argument with a plus sign", function (done) {
          parse(done, "div::nth-fragment(+n) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [1, 0],
            );
          });
        });

        it("can take 'an' argument", function (done) {
          parse(done, "div::nth-fragment(2n) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [2, 0],
            );
          });
        });

        it("can take '-an' argument", function (done) {
          parse(done, "div::nth-fragment(-2n) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [-2, 0],
            );
          });
        });

        it("can take 'an' argument with a plus sign", function (done) {
          parse(done, "div::nth-fragment(+2n) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [2, 0],
            );
          });
        });

        it("reject '+a n' argument", function (done) {
          parse(done, "div::nth-fragment(+2 n) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'an+' argument", function (done) {
          parse(done, "div::nth-fragment(2n+) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'an +' argument", function (done) {
          parse(done, "div::nth-fragment(2n +) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("can take 'n' argument with a minus sign", function (done) {
          parse(done, "div::nth-fragment(-n) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [-1, 0],
            );
          });
        });

        it("reject '- n' argument", function (done) {
          parse(done, "div::nth-fragment(- n) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("can take '-n+b' argument", function (done) {
          parse(done, "div::nth-fragment(-n+3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [-1, 3],
            );
          });
        });

        it("can take 'an -b' argument", function (done) {
          parse(done, "div::nth-fragment(2n -1) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [2, -1],
            );
          });
        });

        it("can take 'an + b' argument", function (done) {
          parse(done, "div::nth-fragment(2n + 3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [2, 3],
            );
          });
        });

        it("can take 'an- b' argument", function (done) {
          parse(done, "div::nth-fragment(2n- 1) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [2, 1],
            );
          });
        });

        it("reject '+ an- b' argument", function (done) {
          parse(done, "div::nth-fragment(+ 2n- 1) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'an- -b' argument", function (done) {
          parse(done, "div::nth-fragment(2n- -1) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'an-' argument", function (done) {
          parse(done, "div::nth-fragment(2n-) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'an -' argument", function (done) {
          parse(done, "div::nth-fragment(2n -) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("reject '+ n-b' argument ", function (done) {
          parse(done, "div::nth-fragment(+ n-3) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'n- +b' argument ", function (done) {
          parse(done, "div::nth-fragment(n- +3) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'n- -b' argument ", function (done) {
          parse(done, "div::nth-fragment(n- -3) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("reject 'n- -0' argument ", function (done) {
          parse(done, "div::nth-fragment(n- -0) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("reject '+ an-b' argument ", function (done) {
          parse(done, "div::nth-fragment(+ 2n-3) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("can take 'n-b' argument", function (done) {
          parse(done, "div::nth-fragment(n-3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [1, -3],
            );
          });
        });

        it("can take '+n-b' argument", function (done) {
          parse(done, "div::nth-fragment(+n-3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [1, -3],
            );
          });
        });

        it("can take 'an-b' argument", function (done) {
          parse(done, "div::nth-fragment(2n-3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [2, -3],
            );
          });
        });

        it("can take '-n-b argument", function (done) {
          parse(done, "div::nth-fragment(-n-10) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [-1, -10],
            );
          });
        });

        it("reject invalid identifier", function (done) {
          parse(done, "div::nth-fragment(foo) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("can take 'b' argument", function (done) {
          parse(done, "div::nth-fragment(3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [0, 3],
            );
          });
        });

        it("can take '+b' argument", function (done) {
          parse(done, "div::nth-fragment(+3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [0, 3],
            );
          });
        });

        it("reject '+ b' argument", function (done) {
          parse(done, "div::nth-fragment(+ 3) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("can take '-b' argument", function (done) {
          parse(done, "div::nth-fragment(-3) {}", function () {
            expect(handler.error).not.toHaveBeenCalled();
            expect(handler.pseudoelementSelector).toHaveBeenCalledWith(
              "nth-fragment",
              [0, -3],
            );
          });
        });

        it("reject '- b' argument", function (done) {
          parse(done, "div::nth-fragment(- 3) {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });

        it("error if no arguments are passed", function (done) {
          parse(done, "div::nth-fragment() {}", function () {
            expect(handler.error).toHaveBeenCalled();
            expect(handler.pseudoelementSelector).not.toHaveBeenCalled();
          });
        });
      });
    });

    describe("supports parsing", function () {
      it("preserves whitespace-only custom property values in @supports tests", function (done) {
        parseSupports(done, "@supports (--a: ) {}", function (expr) {
          expect(expr.expr.name).toBe("--a");
          expect(expr.expr.value).toBe(" ");
          expect(expr.expr.toString()).toBe("(--a: )");
        });
      });

      it("preserves leading and trailing whitespace in custom property @supports values", function (done) {
        parseSupports(done, "@supports (--a:  red ) {}", function (expr) {
          expect(expr.expr.name).toBe("--a");
          expect(expr.expr.value).toBe("  red ");
          expect(expr.expr.toString()).toBe("(--a:  red )");
        });
      });
    });

    describe("@font-feature-values and @font-palette-values parsing", function () {
      beforeEach(function () {
        spyOn(handler, "fontValuesRule");
        spyOn(handler, "startFontFaceRule");
      });

      it("passes the text of the rules", function (done) {
        parse(
          done,
          '@font-feature-values "A B", C { @styleset { x: 1; } } @font-palette-values --p { font-family: "}"; } @font-face { }',
          function () {
            expect(handler.fontValuesRule.calls.allArgs()).toEqual([
              ['@font-feature-values "A B", C { @styleset { x: 1; } }'],
              ['@font-palette-values --p { font-family: "}"; }'],
            ]);
            expect(handler.startFontFaceRule).toHaveBeenCalled();
            expect(handler.error).not.toHaveBeenCalled();
          },
        );
      });

      it("closes open blocks at the end of the style sheet", function (done) {
        parse(
          done,
          "@font-feature-values A { @styleset { x: 1; }",
          function () {
            expect(handler.fontValuesRule).toHaveBeenCalledWith(
              "@font-feature-values A { @styleset { x: 1; } /**/}",
            );
          },
        );
      });

      it("closes an open comment at the end of the style sheet", function (done) {
        parse(
          done,
          "@font-palette-values --p { font-family: A; /* open",
          function () {
            expect(handler.fontValuesRule).toHaveBeenCalledWith(
              "@font-palette-values --p { font-family: A; /* open /**/}",
            );
          },
        );
      });

      it("rejects a rule without a block", function (done) {
        parse(done, "@font-palette-values --p; @font-face { }", function () {
          expect(handler.fontValuesRule).not.toHaveBeenCalled();
          expect(handler.startFontFaceRule).toHaveBeenCalled();
          expect(handler.error).toHaveBeenCalled();
        });
      });
    });

    describe("@property parsing", function () {
      it("passes the text of the rule", function (done) {
        spyOn(handler, "propertyRule");
        const rule =
          '@property --a { syntax: "*"; inherits: false; initial-value: {}; }';
        parse(done, `${rule} @property --b;`, function () {
          expect(handler.propertyRule.calls.allArgs()).toEqual([[rule]]);
          expect(handler.error).toHaveBeenCalledTimes(1);
        });
      });
    });

    describe("@layer parsing", function () {
      beforeEach(function () {
        spyOn(handler, "startLayerRule");
        spyOn(handler, "layerStatementRule");
      });

      it("parses an anonymous layer block", function (done) {
        parse(done, "@layer { a { color: red } }", function () {
          expect(handler.startLayerRule).toHaveBeenCalledWith(null);
          expect(handler.error).not.toHaveBeenCalled();
        });
      });

      it("parses a named layer block", function (done) {
        parse(done, "@layer A { }", function () {
          expect(handler.startLayerRule).toHaveBeenCalledWith(["A"]);
          expect(handler.error).not.toHaveBeenCalled();
        });
      });

      it("parses a layer name with sub-layers", function (done) {
        parse(done, "@layer A.B.C { }", function () {
          expect(handler.startLayerRule).toHaveBeenCalledWith(["A", "B", "C"]);
          expect(handler.error).not.toHaveBeenCalled();
        });
      });

      it("parses the statement form", function (done) {
        parse(done, "@layer A, B.C, D;", function () {
          expect(handler.layerStatementRule).toHaveBeenCalledWith([
            ["A"],
            ["B", "C"],
            ["D"],
          ]);
          expect(handler.error).not.toHaveBeenCalled();
        });
      });

      it("rejects @layer without a name or block", function (done) {
        parse(done, "@layer;", function () {
          expect(handler.startLayerRule).not.toHaveBeenCalled();
          expect(handler.layerStatementRule).not.toHaveBeenCalled();
          expect(handler.error).toHaveBeenCalled();
        });
      });

      it("rejects a layer name with whitespace around the dot", function (done) {
        parse(done, "@layer A . B { }", function () {
          expect(handler.startLayerRule).not.toHaveBeenCalled();
          expect(handler.error).toHaveBeenCalled();
        });
      });

      it("rejects a block with multiple layer names", function (done) {
        parse(done, "@layer A, B { }", function () {
          expect(handler.startLayerRule).not.toHaveBeenCalled();
          expect(handler.layerStatementRule).not.toHaveBeenCalled();
          expect(handler.error).toHaveBeenCalled();
        });
      });

      it("reports the statement form in a context where it is not allowed without skipping the rest", function (done) {
        var slaveScope = new adapt_exprs.LexicalScope(null);
        var dispatch = new adapt_cssparse.DispatchParserHandler(
          slaveScope,
          (owner) =>
            new adapt_cssparse.SlaveParserHandler(slaveScope, owner, null),
        );
        spyOn(dispatch, "errorMsg");
        var tokenizer = new adapt_csstok.Tokenizer("@layer A;", dispatch);

        adapt_task.start(function () {
          adapt_cssparse
            .parseStylesheet(tokenizer, dispatch, null, null)
            .then(function () {
              expect(dispatch.errorMsg).toHaveBeenCalled();
              // A skipping handler would never be taken back, swallowing
              // everything that follows.
              expect(dispatch.slave).toBe(dispatch.initialSlave);
              done();
            });
          return adapt_task.newResult(true);
        });
      });
    });

    describe("@import with a cascade layer", function () {
      // Imported through `data:` URLs so that the async import path in
      // parseStylesheet() is actually taken.
      var emptySheet = '"data:text/css,"';

      beforeEach(function () {
        spyOn(handler, "startLayerRule");
      });

      it("wraps an anonymous layer around the imported style sheet", function (done) {
        parse(done, "@import " + emptySheet + " layer;", function () {
          expect(handler.startLayerRule).toHaveBeenCalledWith(null);
          expect(handler.error).not.toHaveBeenCalled();
        });
      });

      it("wraps a named layer around the imported style sheet", function (done) {
        parse(done, "@import " + emptySheet + " layer(A.B);", function () {
          expect(handler.startLayerRule).toHaveBeenCalledWith(["A", "B"]);
          expect(handler.error).not.toHaveBeenCalled();
        });
      });

      it("keeps the layer when the @import also has a media query", function (done) {
        parse(done, "@import " + emptySheet + " layer(A) print;", function () {
          expect(handler.startLayerRule).toHaveBeenCalledWith(["A"]);
          expect(handler.error).not.toHaveBeenCalled();
        });
      });

      it("puts the layer inside the conditions of the @import (Issue #2812)", function (done) {
        spyOn(handler, "startMediaRule");
        parse(
          done,
          "@import " + emptySheet + " layer(A) supports(color: red) print;",
          function () {
            expect(handler.startMediaRule).toHaveBeenCalledTimes(2);
            expect(handler.startMediaRule).toHaveBeenCalledBefore(
              handler.startLayerRule,
            );
          },
        );
      });

      it("does not carry the layer over to the next @import", function (done) {
        var text =
          "@import " + emptySheet + " layer(A); @import " + emptySheet + ";";
        parse(done, text, function () {
          expect(handler.startLayerRule.calls.allArgs()).toEqual([[["A"]]]);
          expect(handler.error).not.toHaveBeenCalled();
        });
      });

      it("rejects a layer name with whitespace around the dot", function (done) {
        parse(done, "@import " + emptySheet + " layer(A . B);", function () {
          expect(handler.startLayerRule).not.toHaveBeenCalled();
          expect(handler.error).toHaveBeenCalled();
        });
      });
    });

    describe("@import with a supports() condition", function () {
      var emptySheet = '"data:text/css,"';

      function conditionsOf(text, fn) {
        return function (done) {
          spyOn(handler, "startMediaRule");
          spyOn(handler, "startLayerRule");
          spyOn(handler, "endRule");
          parse(done, text.replace(/SHEET/g, emptySheet), function () {
            fn(
              handler.startMediaRule.calls
                .allArgs()
                .map(([expr]) => expr.expr.toString()),
            );
          });
        };
      }

      it(
        "takes a declaration without parentheses",
        conditionsOf(
          "@import SHEET supports(display: block);",
          (conditions) => {
            expect(conditions).toEqual(["(display:block)"]);
            expect(handler.endRule).toHaveBeenCalledTimes(1);
            expect(handler.error).not.toHaveBeenCalled();
          },
        ),
      );

      it(
        "takes the conditions of @supports",
        conditionsOf(
          "@import SHEET supports(not (display: foo));" +
            "@import SHEET supports((a: b) and (c: d));" +
            "@import SHEET supports(selector(a:is(b, c)));",
          (conditions) => {
            expect(conditions).toEqual([
              "not (display:foo)",
              "(a:b) and (c:d)",
              "selector(a:is(b, c))",
            ]);
            expect(handler.error).not.toHaveBeenCalled();
          },
        ),
      );

      it(
        "can be used with a layer and a media query",
        conditionsOf(
          "@import SHEET layer(A) supports(display: block) print;" +
            "@import SHEET print;",
          (conditions) => {
            expect(handler.startLayerRule.calls.allArgs()).toEqual([[["A"]]]);
            expect(conditions).toEqual(["(display:block)", "print", "print"]);
            expect(handler.endRule).toHaveBeenCalledTimes(4);
            expect(handler.error).not.toHaveBeenCalled();
          },
        ),
      );

      it(
        "ignores the @import if the condition is invalid",
        conditionsOf(
          "@import SHEET layer(A) supports((a: b) and);" +
            "@import SHEET screen;",
          (conditions) => {
            expect(conditions).toEqual(["screen"]);
            expect(handler.startLayerRule).not.toHaveBeenCalled();
            expect(handler.error).toHaveBeenCalled();
          },
        ),
      );
    });
  });
});
