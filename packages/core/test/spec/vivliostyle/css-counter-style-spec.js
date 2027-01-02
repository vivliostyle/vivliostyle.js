/**
 * Copyright 2025 Vivliostyle Foundation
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

import * as adapt_cssvalid from "../../../src/vivliostyle/css-validator";
import * as adapt_ops from "../../../src/vivliostyle/ops";
import * as adapt_css from "../../../src/vivliostyle/css";
import * as adapt_cssparse from "../../../src/vivliostyle/css-parser";
import * as adapt_csstok from "../../../src/vivliostyle/css-tokenizer";
import * as adapt_expr from "../../../src/vivliostyle/exprs";
import * as adapt_task from "../../../src/vivliostyle/task";
import { UserAgentCounterStylesCss } from "../../../src/vivliostyle/assets";

describe("css-counter-style", function () {
  /**
   * @param {() => any} done
   * @param {string} css
   * @param {(result: boolean, counterStyles: typeof adapt_ops.StyleParserHandler.prototype.counterStyles, applyConditions: (viewportWidth: number) => any) => any} fn
   */
  function parseStylesheet(done, css, fn) {
    var validatorSet = adapt_cssvalid.baseValidatorSet();
    var handler = new adapt_ops.StyleParserHandler(validatorSet);
    adapt_task.start(function () {
      adapt_cssparse
        .parseStylesheetFromText(css, handler, "", null)
        .then(function (result) {
          const applyConditions = (viewportWidth) =>
            handler.counterStyles.applyConditions(
              new adapt_expr.Context(
                handler.rootScope,
                viewportWidth,
                600,
                16,
                20,
              ),
            );
          applyConditions(800);
          fn(result, handler.counterStyles, applyConditions);
          done();
        });
      return adapt_task.newResult(true);
    });
  }

  describe("cyclic system", function () {
    it("should format positive values with single symbol", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: cyclic; symbols: "*"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(1)).toBe("*");
          expect(style.format(2)).toBe("*");
          expect(style.format(100)).toBe("*");
        },
      );
    });

    it("should cycle through multiple symbols", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: cyclic; symbols: "A" "B" "C"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          // ((value - 1) mod N)
          expect(style.format(1)).toBe("A"); // (1-1) mod 3 = 0
          expect(style.format(2)).toBe("B"); // (2-1) mod 3 = 1
          expect(style.format(3)).toBe("C"); // (3-1) mod 3 = 2
          expect(style.format(4)).toBe("A"); // (4-1) mod 3 = 0
          expect(style.format(5)).toBe("B"); // (5-1) mod 3 = 1
          expect(style.format(6)).toBe("C"); // (6-1) mod 3 = 2
          expect(style.format(7)).toBe("A"); // (7-1) mod 3 = 0
        },
      );
    });

    it("should handle negative values", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: cyclic; symbols: "A" "B" "C"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          // negative values also cycle
          expect(style.format(-1)).toBe("B"); // ((-1)-1) mod 3 = -2 mod 3 = 1
          expect(style.format(-2)).toBe("A"); // ((-2)-1) mod 3 = -3 mod 3 = 0
          expect(style.format(-3)).toBe("C"); // ((-3)-1) mod 3 = -4 mod 3 = 2
          expect(style.format(0)).toBe("C"); // ((0)-1) mod 3 = -1 mod 3 = 2
        },
      );
    });

    it("should work with built-in disc style", function (done) {
      parseStylesheet(done, "", function (result, counterStyles) {
        expect(result).toBeTruthy();
        var disc = counterStyles.getStyle("disc");
        expect(disc).not.toBeNull();
        if (!disc) return;
        expect(disc.format(1)).toBe("\u2022"); // bullet
        expect(disc.format(2)).toBe("\u2022");
      });
    });

    it("should work with built-in circle style", function (done) {
      parseStylesheet(done, "", function (result, counterStyles) {
        expect(result).toBeTruthy();
        var circle = counterStyles.getStyle("circle");
        expect(circle).not.toBeNull();
        if (!circle) return;
        expect(circle.format(1)).toBe("\u25E6"); // white bullet
      });
    });

    it("should work with built-in square style", function (done) {
      parseStylesheet(done, "", function (result, counterStyles) {
        expect(result).toBeTruthy();
        var square = counterStyles.getStyle("square");
        expect(square).not.toBeNull();
        if (!square) return;
        expect(square.format(1)).toBe("\u25AA"); // black small square
      });
    });
  });

  describe("fixed system", function () {
    it("should format values starting from 1 by default", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: fixed; symbols: "A" "B" "C"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(1)).toBe("A");
          expect(style.format(2)).toBe("B");
          expect(style.format(3)).toBe("C");
        },
      );
    });

    it("should fallback for values outside range", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: fixed; symbols: "A" "B" "C"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          // Values outside range [1, 3] fall back to decimal
          expect(style.format(0)).toBe("0");
          expect(style.format(-1)).toBe("-1");
          expect(style.format(4)).toBe("4");
          expect(style.format(100)).toBe("100");
        },
      );
    });

    it("should support custom first symbol value", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: fixed 5; symbols: "A" "B" "C"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(5)).toBe("A");
          expect(style.format(6)).toBe("B");
          expect(style.format(7)).toBe("C");
          // Outside range
          expect(style.format(4)).toBe("4");
          expect(style.format(8)).toBe("8");
        },
      );
    });

    it("should support negative first symbol value", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: fixed -2; symbols: "A" "B" "C"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(-2)).toBe("A");
          expect(style.format(-1)).toBe("B");
          expect(style.format(0)).toBe("C");
          // Outside range
          expect(style.format(-3)).toBe("-3");
          expect(style.format(1)).toBe("1");
        },
      );
    });

    it("should work with single symbol", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: fixed; symbols: "*"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(1)).toBe("*");
          expect(style.format(2)).toBe("2"); // fallback
        },
      );
    });

    it("should default first symbol value to 1", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: fixed; symbols: "X" "Y"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          // Default first symbol value is 1
          expect(style.format(1)).toBe("X");
          expect(style.format(2)).toBe("Y");
          expect(style.format(0)).toBe("0"); // fallback
        },
      );
    });
  });

  describe("symbolic system", function () {
    it("should format with single symbol repeating", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: symbolic; symbols: "*"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(1)).toBe("*");
          expect(style.format(2)).toBe("**");
          expect(style.format(3)).toBe("***");
          expect(style.format(4)).toBe("****");
        },
      );
    });

    it("should cycle through symbols and increase repetition", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: symbolic; symbols: "*" "†"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          // First pass (length 1)
          expect(style.format(1)).toBe("*");
          expect(style.format(2)).toBe("†");
          // Second pass (length 2)
          expect(style.format(3)).toBe("**");
          expect(style.format(4)).toBe("††");
          // Third pass (length 3)
          expect(style.format(5)).toBe("***");
          expect(style.format(6)).toBe("†††");
        },
      );
    });

    it("should work with three symbols", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: symbolic; symbols: "A" "B" "C"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          // First pass (length 1)
          expect(style.format(1)).toBe("A");
          expect(style.format(2)).toBe("B");
          expect(style.format(3)).toBe("C");
          // Second pass (length 2)
          expect(style.format(4)).toBe("AA");
          expect(style.format(5)).toBe("BB");
          expect(style.format(6)).toBe("CC");
          // Third pass (length 3)
          expect(style.format(7)).toBe("AAA");
          expect(style.format(8)).toBe("BBB");
          expect(style.format(9)).toBe("CCC");
        },
      );
    });

    it("should fallback for non-positive values", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: symbolic; symbols: "*"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          // symbolic is only defined for strictly positive values
          expect(style.format(0)).toBe("0");
          expect(style.format(-1)).toBe("-1");
          expect(style.format(-5)).toBe("-5");
        },
      );
    });

    it("should be the default system", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { symbols: "X"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          // Default system is symbolic - uses symbolic formatting
          expect(style.format(1)).toBe("X");
          expect(style.format(2)).toBe("XX");
          expect(style.format(3)).toBe("XXX");
        },
      );
    });
  });

  describe("additive system", function () {
    it("should format simple additive values", function (done) {
      parseStylesheet(
        done,
        "@counter-style test { system: additive; additive-symbols: 5 V, 1 I; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(1)).toBe("I");
          expect(style.format(2)).toBe("II");
          expect(style.format(3)).toBe("III");
          expect(style.format(4)).toBe("IIII");
          expect(style.format(5)).toBe("V");
          expect(style.format(6)).toBe("VI");
          expect(style.format(7)).toBe("VII");
          expect(style.format(10)).toBe("VV");
        },
      );
    });

    it("should format Roman numeral style", function (done) {
      parseStylesheet(
        done,
        "@counter-style test { system: additive; additive-symbols: 1000 M, 500 D, 100 C, 50 L, 10 X, 5 V, 1 I; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(1)).toBe("I");
          expect(style.format(3)).toBe("III");
          expect(style.format(5)).toBe("V");
          expect(style.format(6)).toBe("VI");
          expect(style.format(10)).toBe("X");
          expect(style.format(50)).toBe("L");
          expect(style.format(100)).toBe("C");
          expect(style.format(500)).toBe("D");
          expect(style.format(1000)).toBe("M");
          expect(style.format(2023)).toBe("MMXXIII");
          expect(style.format(1666)).toBe("MDCLXVI");
        },
      );
    });

    it("should handle zero with zero-weight tuple", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: additive; additive-symbols: 5 V, 1 I, 0 "zero"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(0)).toBe("zero");
        },
      );
    });

    it("should fallback for zero without zero-weight tuple", function (done) {
      parseStylesheet(
        done,
        "@counter-style test { system: additive; additive-symbols: 5 V, 1 I; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(0)).toBe("0");
        },
      );
    });

    it("should fallback for negative values", function (done) {
      parseStylesheet(
        done,
        "@counter-style test { system: additive; additive-symbols: 5 V, 1 I; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(-1)).toBe("-1");
          expect(style.format(-5)).toBe("-5");
        },
      );
    });

    it("should fallback for unrepresentable values", function (done) {
      parseStylesheet(
        done,
        "@counter-style test { system: additive; additive-symbols: 3 C, 2 B; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          // 1 cannot be represented (no weight 1)
          expect(style.format(1)).toBe("1");
          expect(style.format(2)).toBe("B");
          expect(style.format(3)).toBe("C");
          // 7 = 3 + 3 + 1, but 1 cannot be represented
          expect(style.format(7)).toBe("7");
        },
      );
    });

    it("should handle symbol-first order in tuple", function (done) {
      parseStylesheet(
        done,
        "@counter-style test { system: additive; additive-symbols: V 5, I 1; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(6)).toBe("VI");
        },
      );
    });
  });

  describe("numeric system", function () {
    it("should format binary numbers", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: numeric; symbols: "0" "1"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(0)).toBe("0");
          expect(style.format(1)).toBe("1");
          expect(style.format(2)).toBe("10");
          expect(style.format(3)).toBe("11");
          expect(style.format(42)).toBe("101010");
        },
      );
    });

    it("should format trinary numbers", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: numeric; symbols: "0" "1" "2"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(1)).toBe("1");
          expect(style.format(2)).toBe("2");
          expect(style.format(3)).toBe("10");
          expect(style.format(4)).toBe("11");
          expect(style.format(5)).toBe("12");
          expect(style.format(6)).toBe("20");
        },
      );
    });

    it("should handle negative values with negative sign", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: numeric; symbols: "0" "1" "2"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(-1)).toBe("-1");
          expect(style.format(-3)).toBe("-10");
        },
      );
    });
  });

  describe("alphabetic system", function () {
    it("should format like spreadsheet columns", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: alphabetic; symbols: "○" "●"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          // From EXAMPLE 5 in the spec
          expect(style.format(1)).toBe("○");
          expect(style.format(2)).toBe("●");
          expect(style.format(3)).toBe("○○");
          expect(style.format(4)).toBe("○●");
          expect(style.format(5)).toBe("●○");
          expect(style.format(6)).toBe("●●");
          expect(style.format(7)).toBe("○○○");
        },
      );
    });

    it("should fallback for non-positive values", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: alphabetic; symbols: "A" "B"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          // alphabetic range is [1, Infinity]
          expect(style.format(0)).toBe("0");
          expect(style.format(-1)).toBe("-1");
        },
      );
    });
  });

  describe("negative descriptor", function () {
    it("should use custom negative prefix", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: numeric; symbols: "0" "1" "2" "3" "4" "5" "6" "7" "8" "9"; negative: "(" ")"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(-2)).toBe("(2)");
          expect(style.format(-1)).toBe("(1)");
          expect(style.format(0)).toBe("0");
          expect(style.format(1)).toBe("1");
        },
      );
    });
  });

  describe("pad descriptor", function () {
    it("should pad with zeros", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: numeric; symbols: "0" "1" "2" "3" "4" "5" "6" "7" "8" "9"; pad: 3 "0"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(1)).toBe("001");
          expect(style.format(20)).toBe("020");
          expect(style.format(300)).toBe("300");
          expect(style.format(4000)).toBe("4000");
        },
      );
    });

    it("should account for negative sign in padding", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: numeric; symbols: "0" "1" "2" "3" "4" "5" "6" "7" "8" "9"; pad: 3 "0"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(-5)).toBe("-05");
        },
      );
    });

    // Regression test for #1624: the pad descriptor must count grapheme
    // clusters, not Unicode code points. A composite emoji such as the
    // family ZWJ sequence is one grapheme cluster but several code points,
    // and using its code-point count for `pad` produces an over-padded
    // counter representation.
    it("should count grapheme clusters in the pad symbol (single composite emoji)", function (done) {
      parseStylesheet(
        done,
        // family emoji = U+1F468 U+200D U+1F469 U+200D U+1F467 U+200D U+1F466
        // It is 1 grapheme cluster but 7 code points.
        '@counter-style test { system: numeric; symbols: "0" "1" "2" "3" "4" "5" "6" "7" "8" "9"; pad: 5 "👨‍👩‍👧‍👦"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          var family = "👨‍👩‍👧‍👦";
          // value "1" has 1 grapheme; we need 5 → 4 pad symbols + "1".
          // Each pad symbol is one cluster, so we prepend 4 of them
          // (not just 1, which is what the old code-point counter produced).
          expect(style.format(1)).toBe(family + family + family + family + "1");
        },
      );
    });

    it("should count grapheme clusters in the initial representation", function (done) {
      parseStylesheet(
        done,
        // Symbols are themselves multi-code-point emoji graphemes. They must
        // contribute 1 to the length each, otherwise padding will be too short.
        '@counter-style test { system: cyclic; symbols: "👍🏽"; pad: 3 "0"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          // value 1 → "👍🏽" (1 grapheme, 2 code points), pad to 3 → "00👍🏽"
          expect(style.format(1)).toBe("00👍🏽");
        },
      );
    });

    it("should count grapheme clusters in negative prefix and suffix", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: numeric; symbols: "0" "1" "2" "3" "4" "5" "6" "7" "8" "9"; negative: "👍🏽" "👎🏽"; pad: 5 "0"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          // value -5 → negative affixes contribute 2 graphemes total, so pad to 5
          // yields two zeros between the prefix and the numeric representation.
          expect(style.format(-5)).toBe("👍🏽005👎🏽");
        },
      );
    });
  });

  describe("fallback mechanism", function () {
    it("should use decimal CounterStyle for fallback", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: fixed; symbols: "A"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          var decimal = counterStyles.getStyle("decimal");
          expect(style).not.toBeNull();
          expect(decimal).not.toBeNull();
          if (!style || !decimal) return;
          // Value 2 is outside fixed range [1, 1], falls back to decimal
          expect(style.format(2)).toBe(decimal.format(2));
          expect(style.format(100)).toBe(decimal.format(100));
          expect(style.format(-50)).toBe(decimal.format(-50));
        },
      );
    });
  });

  describe("extends system", function () {
    it("should use algorithm from extended style", function (done) {
      parseStylesheet(
        done,
        "@counter-style test { system: extends decimal; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          var decimal = counterStyles.getStyle("decimal");
          expect(style).not.toBeNull();
          expect(decimal).not.toBeNull();
          if (!style || !decimal) return;
          expect(style.format(1)).toBe(decimal.format(1));
          expect(style.format(42)).toBe(decimal.format(42));
          expect(style.format(-7)).toBe(decimal.format(-7));
        },
      );
    });

    it("should allow overriding negative descriptor", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: extends decimal; negative: "(" ")"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(-5)).toBe("(5)");
          expect(style.format(5)).toBe("5");
        },
      );
    });

    it("should allow overriding pad descriptor", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: extends decimal; pad: 3 "0"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(1)).toBe("001");
          expect(style.format(42)).toBe("042");
        },
      );
    });

    it("should inherit negative from extended style if not specified", function (done) {
      parseStylesheet(
        done,
        '@counter-style base { system: numeric; symbols: "0" "1" "2" "3" "4" "5" "6" "7" "8" "9"; negative: "[" "]"; } @counter-style test { system: extends base; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(-5)).toBe("[5]");
        },
      );
    });

    it("should fall back to decimal if extended style does not exist", function (done) {
      parseStylesheet(
        done,
        "@counter-style test { system: extends nonexistent; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          var decimal = counterStyles.getStyle("decimal");
          expect(style).not.toBeNull();
          expect(decimal).not.toBeNull();
          if (!style || !decimal) return;
          expect(style.format(42)).toBe(decimal.format(42));
        },
      );
    });

    it("should handle chain of extends", function (done) {
      parseStylesheet(
        done,
        '@counter-style a { system: extends b; } @counter-style b { system: extends c; } @counter-style c { system: numeric; symbols: "0" "1"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var styleA = counterStyles.getStyle("a");
          var styleC = counterStyles.getStyle("c");
          expect(styleA).not.toBeNull();
          expect(styleC).not.toBeNull();
          if (!styleA || !styleC) return;
          // a extends b extends c (numeric binary)
          expect(styleA.format(3)).toBe(styleC.format(3)); // "11" in binary
          expect(styleA.format(5)).toBe(styleC.format(5)); // "101" in binary
        },
      );
    });

    it("should handle extends cycle (2 styles) by falling back to decimal", function (done) {
      parseStylesheet(
        done,
        "@counter-style a { system: extends b; } @counter-style b { system: extends a; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var styleA = counterStyles.getStyle("a");
          var styleB = counterStyles.getStyle("b");
          var decimal = counterStyles.getStyle("decimal");
          expect(styleA).not.toBeNull();
          expect(styleB).not.toBeNull();
          expect(decimal).not.toBeNull();
          if (!styleA || !styleB || !decimal) return;
          // Both should fall back to decimal due to cycle
          expect(styleA.format(42)).toBe(decimal.format(42));
          expect(styleB.format(42)).toBe(decimal.format(42));
        },
      );
    });

    it("should handle extends cycle (3 styles) by falling back to decimal", function (done) {
      parseStylesheet(
        done,
        "@counter-style a { system: extends b; } @counter-style b { system: extends c; } @counter-style c { system: extends a; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var styleA = counterStyles.getStyle("a");
          var styleB = counterStyles.getStyle("b");
          var styleC = counterStyles.getStyle("c");
          var decimal = counterStyles.getStyle("decimal");
          expect(styleA).not.toBeNull();
          expect(styleB).not.toBeNull();
          expect(styleC).not.toBeNull();
          expect(decimal).not.toBeNull();
          if (!styleA || !styleB || !styleC || !decimal) return;
          // All should fall back to decimal due to cycle
          expect(styleA.format(42)).toBe(decimal.format(42));
          expect(styleB.format(42)).toBe(decimal.format(42));
          expect(styleC.format(42)).toBe(decimal.format(42));
        },
      );
    });

    it("should handle self-extending style by falling back to decimal", function (done) {
      parseStylesheet(
        done,
        "@counter-style a { system: extends a; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var styleA = counterStyles.getStyle("a");
          var decimal = counterStyles.getStyle("decimal");
          expect(styleA).not.toBeNull();
          expect(decimal).not.toBeNull();
          if (!styleA || !decimal) return;
          // Self-reference is a cycle
          expect(styleA.format(42)).toBe(decimal.format(42));
        },
      );
    });

    it("should keep the descriptors of the intermediate styles in a chain (Issue #2448)", function (done) {
      parseStylesheet(
        done,
        '@counter-style a { system: extends b; prefix: "("; } @counter-style b { system: extends c; suffix: ") "; range: 1 5; fallback: d; } @counter-style c { system: extends decimal; pad: 3 "0"; negative: "~"; suffix: "!"; } @counter-style d { system: cyclic; symbols: "*"; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(counterStyles.formatMarker("a", 2)).toBe("(002) ");
          expect(counterStyles.formatMarker("a", 6)).toBe("(*) ");
          expect(counterStyles.formatMarker("b", 2)).toBe("002) ");
          expect(counterStyles.formatMarker("c", -2)).toBe("~02!");
        },
      );
    });

    it("should not inherit range or fallback if range is auto or fallback is an unknown name", function (done) {
      parseStylesheet(
        done,
        "@counter-style b { system: extends decimal; range: 1 3; fallback: lower-latin; } @counter-style lower-latin { system: alphabetic; symbols: a b c d e; } @counter-style auto { system: extends b; range: auto; } @counter-style unknown { system: extends b; fallback: foo; } @counter-style inherit-both { system: extends b; } @counter-style c { system: cyclic; symbols: x; range: 1 3; } @counter-style auto-cyclic { system: extends c; range: auto; } @counter-style extends-auto { system: extends auto-cyclic; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(counterStyles.format("auto", 5)).toBe("5");
          expect(counterStyles.format("unknown", 5)).toBe("5");
          expect(counterStyles.format("inherit-both", 5)).toBe("e");
          expect(counterStyles.format("auto-cyclic", 5)).toBe("x");
          expect(counterStyles.format("extends-auto", -1)).toBe("x");
        },
      );
    });

    it("should treat only the styles in a cycle as extending decimal (Issue #2448)", function (done) {
      // WPT css/css-counter-styles/counter-style-at-rule/system-extends-invalid
      parseStylesheet(
        done,
        "@counter-style a { system: extends b; prefix: a; } @counter-style b { system: extends c; suffix: b; } @counter-style c { system: extends b; pad: 2 c; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(counterStyles.formatMarker("a", 1)).toBe("a1b");
          expect(counterStyles.formatMarker("b", 2)).toBe("2b");
          expect(counterStyles.formatMarker("c", 3)).toBe("c3. ");
        },
      );
    });

    it("should inherit auto range from extended symbolic system", function (done) {
      parseStylesheet(
        done,
        '@counter-style base { system: symbolic; symbols: "X"; } @counter-style test { system: extends base; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          var decimal = counterStyles.getStyle("decimal");
          expect(style).not.toBeNull();
          expect(decimal).not.toBeNull();
          if (!style || !decimal) return;
          // symbolic range is [1, Infinity], so 0 and negative should fall back
          expect(style.format(1)).toBe("X");
          expect(style.format(2)).toBe("XX");
          expect(style.format(0)).toBe(decimal.format(0)); // fallback
          expect(style.format(-1)).toBe(decimal.format(-1)); // fallback
        },
      );
    });

    it("should inherit auto range from extended additive system", function (done) {
      parseStylesheet(
        done,
        "@counter-style base { system: additive; additive-symbols: 5 V, 1 I, 0 N; } @counter-style test { system: extends base; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          var decimal = counterStyles.getStyle("decimal");
          expect(style).not.toBeNull();
          expect(decimal).not.toBeNull();
          if (!style || !decimal) return;
          // additive range is [0, Infinity], so negative should fall back
          expect(style.format(0)).toBe("N");
          expect(style.format(1)).toBe("I");
          expect(style.format(6)).toBe("VI");
          expect(style.format(-1)).toBe(decimal.format(-1)); // fallback
        },
      );
    });

    it("should match predefined symbolic styles case-insensitively", function (done) {
      // @see https://drafts.csswg.org/css-counter-styles/#extends-system
      // > If the specified <counter-style-name> is an ASCII case-insensitive match
      // > for disc, circle, square, disclosure-open, or disclosure-closed ...
      parseStylesheet(
        done,
        '@counter-style test { system: extends DISC; suffix: ") "; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          var disc = counterStyles.getStyle("disc");
          expect(style).not.toBeNull();
          expect(disc).not.toBeNull();
          if (!style || !disc) return;
          // Should inherit algorithm from disc (cyclic with bullet symbol)
          expect(style.format(1)).toBe("\u2022");
          expect(style.format(2)).toBe("\u2022");
          // But with custom suffix
          expect(style.formatMarker(1).slice(-2)).toBe(") ");
        },
      );
    });
  });

  describe("ethiopic-numeric system", function () {
    // https://drafts.csswg.org/css-counter-styles-3/#ethiopic-numeric-counter-style
    it("should have ethiopic-numeric as a built-in counter style", function (done) {
      parseStylesheet(done, "", function (result, counterStyles) {
        expect(result).toBeTruthy();
        expect(counterStyles.getStyle("ethiopic-numeric")).toBeDefined();
      });
    });

    it("should format 1 as ፩ (U+1369)", function (done) {
      parseStylesheet(done, "", function (result, counterStyles) {
        expect(result).toBeTruthy();
        var style = counterStyles.getStyle("ethiopic-numeric");
        expect(style).not.toBeNull();
        if (!style) return;
        expect(style.format(1)).toBe("\u1369");
      });
    });

    it("should format single-digit numbers correctly", function (done) {
      parseStylesheet(done, "", function (result, counterStyles) {
        expect(result).toBeTruthy();
        var style = counterStyles.getStyle("ethiopic-numeric");
        expect(style).not.toBeNull();
        if (!style) return;
        expect(style.format(2)).toBe("\u136A"); // ፪
        expect(style.format(3)).toBe("\u136B"); // ፫
        expect(style.format(4)).toBe("\u136C"); // ፬
        expect(style.format(5)).toBe("\u136D"); // ፭
        expect(style.format(6)).toBe("\u136E"); // ፮
        expect(style.format(7)).toBe("\u136F"); // ፯
        expect(style.format(8)).toBe("\u1370"); // ፰
        expect(style.format(9)).toBe("\u1371"); // ፱
      });
    });

    it("should format tens correctly", function (done) {
      parseStylesheet(done, "", function (result, counterStyles) {
        expect(result).toBeTruthy();
        var style = counterStyles.getStyle("ethiopic-numeric");
        expect(style).not.toBeNull();
        if (!style) return;
        expect(style.format(10)).toBe("\u1372"); // ፲
        expect(style.format(20)).toBe("\u1373"); // ፳
        expect(style.format(30)).toBe("\u1374"); // ፴
        expect(style.format(40)).toBe("\u1375"); // ፵
        expect(style.format(50)).toBe("\u1376"); // ፶
        expect(style.format(60)).toBe("\u1377"); // ፷
        expect(style.format(70)).toBe("\u1378"); // ፸
        expect(style.format(80)).toBe("\u1379"); // ፹
        expect(style.format(90)).toBe("\u137A"); // ፺
      });
    });

    it("should format two-digit numbers correctly", function (done) {
      parseStylesheet(done, "", function (result, counterStyles) {
        expect(result).toBeTruthy();
        var style = counterStyles.getStyle("ethiopic-numeric");
        expect(style).not.toBeNull();
        if (!style) return;
        expect(style.format(11)).toBe("\u1372\u1369"); // ፲፩
        expect(style.format(25)).toBe("\u1373\u136D"); // ፳፭
        expect(style.format(99)).toBe("\u137A\u1371"); // ፺፱
      });
    });

    it("should format 100 as ፻ (U+137B)", function (done) {
      parseStylesheet(done, "", function (result, counterStyles) {
        expect(result).toBeTruthy();
        var style = counterStyles.getStyle("ethiopic-numeric");
        expect(style).not.toBeNull();
        if (!style) return;
        // 100: groups [00, 1], group1 is most significant with value 1, so digits removed
        // group1 (odd index, original value 1 != 0) gets U+137B
        expect(style.format(100)).toBe("\u137B");
      });
    });

    it("should format hundreds correctly", function (done) {
      parseStylesheet(done, "", function (result, counterStyles) {
        expect(result).toBeTruthy();
        var style = counterStyles.getStyle("ethiopic-numeric");
        expect(style).not.toBeNull();
        if (!style) return;
        expect(style.format(200)).toBe("\u136A\u137B"); // ፪፻
        expect(style.format(300)).toBe("\u136B\u137B"); // ፫፻
        expect(style.format(999)).toBe("\u1371\u137B\u137A\u1371"); // ፱፻፺፱
      });
    });

    it("should format 10000 as ፼ (U+137C)", function (done) {
      parseStylesheet(done, "", function (result, counterStyles) {
        expect(result).toBeTruthy();
        var style = counterStyles.getStyle("ethiopic-numeric");
        expect(style).not.toBeNull();
        if (!style) return;
        // 10000: groups [00, 00, 1]
        // group2: most significant with value 1, digits removed
        // group2 (even index != 0) gets U+137C
        // group1: value 0, no separator
        // group0: value 0, digits removed
        expect(style.format(10000)).toBe("\u137C");
      });
    });

    it("should format spec example 78010092 correctly", function (done) {
      parseStylesheet(done, "", function (result, counterStyles) {
        expect(result).toBeTruthy();
        var style = counterStyles.getStyle("ethiopic-numeric");
        expect(style).not.toBeNull();
        if (!style) return;
        // 78010092: groups [92, 00, 01, 78] (indices 0, 1, 2, 3)
        // group3 (78): ፸፰, odd index with value != 0, gets ፻
        // group2 (01): even index (not most significant, not odd), value 1 stays → ፩, even != 0 gets ፼
        // group1 (00): value 0, odd index but original value 0 so no separator
        // group0 (92): ፺፪, index 0 so no separator
        // Result: ፸፰፻፩፼፺፪
        expect(style.format(78010092)).toBe(
          "\u1378\u1370\u137B\u1369\u137C\u137A\u136A",
        );
      });
    });

    it("should format spec example 780100000092 correctly", function (done) {
      parseStylesheet(done, "", function (result, counterStyles) {
        expect(result).toBeTruthy();
        var style = counterStyles.getStyle("ethiopic-numeric");
        expect(style).not.toBeNull();
        if (!style) return;
        // 780100000092: groups [92, 00, 00, 00, 01, 78] (indices 0, 1, 2, 3, 4, 5)
        // group5 (78): ፸፰, odd index with value != 0, gets ፻
        // group4 (01): even index (not most significant), value 1 → ፩, even != 0 gets ፼
        // group3 (00): value 0, odd index but original value 0 so no separator
        // group2 (00): value 0, even != 0 gets ፼
        // group1 (00): value 0, odd index but original value 0 so no separator
        // group0 (92): ፺፪, index 0 so no separator
        // Result: ፸፰፻፩፼፼፺፪
        expect(style.format(780100000092)).toBe(
          "\u1378\u1370\u137B\u1369\u137C\u137C\u137A\u136A",
        );
      });
    });

    it("should use range 1 to infinity (fallback for 0 and negative)", function (done) {
      parseStylesheet(done, "", function (result, counterStyles) {
        expect(result).toBeTruthy();
        var style = counterStyles.getStyle("ethiopic-numeric");
        var decimal = counterStyles.getStyle("decimal");
        expect(style).not.toBeNull();
        expect(decimal).not.toBeNull();
        if (!style || !decimal) return;
        // 0 and negative values should fall back to decimal
        expect(style.format(0)).toBe(decimal.format(0));
        expect(style.format(-1)).toBe(decimal.format(-1));
        expect(style.format(-100)).toBe(decimal.format(-100));
      });
    });

    it("should have suffix '/ ' (U+002F U+0020)", function (done) {
      parseStylesheet(done, "", function (result, counterStyles) {
        expect(result).toBeTruthy();
        var style = counterStyles.getStyle("ethiopic-numeric");
        expect(style).not.toBeNull();
        if (!style) return;
        expect(style.formatMarker(1).slice(-2)).toBe("/ ");
      });
    });

    it("should be extendable with system: extends", function (done) {
      parseStylesheet(
        done,
        '@counter-style my-ethiopic { system: extends ethiopic-numeric; suffix: ") "; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("my-ethiopic");
          expect(style).not.toBeNull();
          if (!style) return;
          // Should use ethiopic-numeric algorithm
          expect(style.format(1)).toBe("\u1369");
          expect(style.format(100)).toBe("\u137B");
          // But with custom suffix
          expect(style.formatMarker(1)).toBe("\u1369) ");
        },
      );
    });
  });

  describe("Chinese longhand counter styles", function () {
    // https://drafts.csswg.org/css-counter-styles-3/#limited-chinese
    describe("simp-chinese-informal", function () {
      it("should be a built-in counter style", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(counterStyles.getStyle("simp-chinese-informal")).toBeDefined();
        });
      });

      it("should format 0 as 零", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("simp-chinese-informal");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(0)).toBe("零");
        });
      });

      it("should format single-digit numbers correctly", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("simp-chinese-informal");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(1)).toBe("一");
          expect(style.format(2)).toBe("二");
          expect(style.format(3)).toBe("三");
          expect(style.format(4)).toBe("四");
          expect(style.format(5)).toBe("五");
          expect(style.format(6)).toBe("六");
          expect(style.format(7)).toBe("七");
          expect(style.format(8)).toBe("八");
          expect(style.format(9)).toBe("九");
        });
      });

      it("should format 10-19 without tens digit (informal rule)", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("simp-chinese-informal");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(10)).toBe("十");
          expect(style.format(11)).toBe("十一");
          expect(style.format(12)).toBe("十二");
          expect(style.format(19)).toBe("十九");
        });
      });

      it("should format 20-99 with tens digit", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("simp-chinese-informal");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(20)).toBe("二十");
          expect(style.format(21)).toBe("二十一");
          expect(style.format(50)).toBe("五十");
          expect(style.format(99)).toBe("九十九");
        });
      });

      it("should format hundreds correctly", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("simp-chinese-informal");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(100)).toBe("一百");
          expect(style.format(101)).toBe("一百零一");
          expect(style.format(110)).toBe("一百一十");
          expect(style.format(111)).toBe("一百一十一");
          expect(style.format(120)).toBe("一百二十");
        });
      });

      it("should format thousands correctly", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("simp-chinese-informal");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(1000)).toBe("一千");
          expect(style.format(1001)).toBe("一千零一");
          expect(style.format(1010)).toBe("一千零一十");
          expect(style.format(1100)).toBe("一千一百");
          expect(style.format(1111)).toBe("一千一百一十一");
          expect(style.format(9999)).toBe("九千九百九十九");
        });
      });

      it("should format negative numbers correctly", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("simp-chinese-informal");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(-1)).toBe("负一");
          expect(style.format(-10)).toBe("负十");
          expect(style.format(-100)).toBe("负一百");
          expect(style.format(-1000)).toBe("负一千");
        });
      });

      it("should have suffix '、' (U+3001)", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("simp-chinese-informal");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.formatMarker(1).slice(-1)).toBe("\u3001");
        });
      });
    });

    describe("simp-chinese-formal", function () {
      it("should be a built-in counter style", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(counterStyles.getStyle("simp-chinese-formal")).toBeDefined();
        });
      });

      it("should format single-digit numbers with formal characters", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("simp-chinese-formal");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(1)).toBe("壹");
          expect(style.format(2)).toBe("贰");
          expect(style.format(3)).toBe("叁");
        });
      });

      it("should NOT apply informal 10-19 rule (formal style)", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("simp-chinese-formal");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(10)).toBe("壹拾");
          expect(style.format(11)).toBe("壹拾壹");
          expect(style.format(19)).toBe("壹拾玖");
        });
      });

      it("should format hundreds with formal markers", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("simp-chinese-formal");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(100)).toBe("壹佰");
          expect(style.format(111)).toBe("壹佰壹拾壹");
        });
      });

      it("should format thousands with formal markers", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("simp-chinese-formal");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(1000)).toBe("壹仟");
          expect(style.format(1111)).toBe("壹仟壹佰壹拾壹");
        });
      });
    });

    describe("trad-chinese-informal", function () {
      it("should be a built-in counter style", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(counterStyles.getStyle("trad-chinese-informal")).toBeDefined();
        });
      });

      it("should format numbers same as simp-chinese-informal (same digits)", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("trad-chinese-informal");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(1)).toBe("一");
          expect(style.format(10)).toBe("十");
          expect(style.format(11)).toBe("十一");
          expect(style.format(100)).toBe("一百");
          expect(style.format(1111)).toBe("一千一百一十一");
        });
      });

      it("should use traditional negative sign 負", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("trad-chinese-informal");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(-1)).toBe("負一");
          expect(style.format(-100)).toBe("負一百");
        });
      });
    });

    describe("trad-chinese-formal", function () {
      it("should be a built-in counter style", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(counterStyles.getStyle("trad-chinese-formal")).toBeDefined();
        });
      });

      it("should use traditional formal characters", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("trad-chinese-formal");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(1)).toBe("壹");
          expect(style.format(2)).toBe("貳"); // Traditional form
          expect(style.format(3)).toBe("參"); // Traditional form
          expect(style.format(6)).toBe("陸"); // Traditional form
        });
      });

      it("should NOT apply informal 10-19 rule", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("trad-chinese-formal");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(10)).toBe("壹拾");
          expect(style.format(11)).toBe("壹拾壹");
        });
      });

      it("should use traditional negative sign 負", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("trad-chinese-formal");
          expect(style).not.toBeNull();
          if (!style) return;
          expect(style.format(-1)).toBe("負壹");
        });
      });
    });

    describe("cjk-ideographic", function () {
      it("should be a built-in counter style (legacy)", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(counterStyles.getStyle("cjk-ideographic")).toBeDefined();
        });
      });

      it("should be identical to trad-chinese-informal", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var cjk = counterStyles.getStyle("cjk-ideographic");
          var trad = counterStyles.getStyle("trad-chinese-informal");
          expect(cjk).not.toBeNull();
          expect(trad).not.toBeNull();
          if (!cjk || !trad) return;
          expect(cjk.format(1)).toBe(trad.format(1));
          expect(cjk.format(10)).toBe(trad.format(10));
          expect(cjk.format(11)).toBe(trad.format(11));
          expect(cjk.format(100)).toBe(trad.format(100));
          expect(cjk.format(1111)).toBe(trad.format(1111));
          expect(cjk.format(-1)).toBe(trad.format(-1));
        });
      });
    });

    describe("names without -informal, and korean-hangul (Issue #2459)", function () {
      it("should format values", function (done) {
        parseStylesheet(
          done,
          UserAgentCounterStylesCss,
          function (result, counterStyles) {
            expect(result).toBeTruthy();
            var expected = {
              japanese: ["六千一", "十一、", "マイナス一"],
              "korean-hangul": ["육천일", "일십일, ", "마이너스 일"],
              "korean-hanja": ["六千一", "十一, ", "마이너스 一"],
              "simp-chinese": ["六千零一", "十一、", "负一"],
              "trad-chinese": ["六千零一", "十一、", "負一"],
            };
            for (var name in expected) {
              expect([
                counterStyles.format(name, 6001),
                counterStyles.formatMarker(name, 11),
                counterStyles.format(name, -1),
              ])
                .withContext(name)
                .toEqual(expected[name]);
            }
          },
        );
      });

      it("should be matched case-insensitively", function (done) {
        parseStylesheet(
          done,
          UserAgentCounterStylesCss,
          function (result, counterStyles) {
            expect(result).toBeTruthy();
            expect(counterStyles.format("Japanese", 11)).toBe("十一");
            expect(counterStyles.format("TRAD-CHINESE", 11)).toBe("十一");
          },
        );
      });

      it("should be able to be redefined by extending the old names", function (done) {
        parseStylesheet(
          done,
          UserAgentCounterStylesCss +
            '@counter-style japanese { system: extends japanese-informal; suffix: ". "; }' +
            '@counter-style trad-chinese { system: extends cjk-ideographic; suffix: ". "; }',
          function (result, counterStyles) {
            expect(result).toBeTruthy();
            expect(counterStyles.formatMarker("japanese", 11)).toBe("十一. ");
            expect(counterStyles.formatMarker("trad-chinese", 11)).toBe(
              "十一. ",
            );
          },
        );
      });
    });

    describe("values beyond 9999 (Issue #2443)", function () {
      it("should use group markers", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var values = [1e4, 12345, 1e8, 1e12];
          var expected = {
            "simp-chinese-informal": [
              "一万",
              "一万二千三百四十五",
              "一亿",
              "一万亿",
            ],
            "simp-chinese-formal": [
              "壹万",
              "壹万贰仟叁佰肆拾伍",
              "壹亿",
              "壹万亿",
            ],
            "trad-chinese-informal": [
              "一萬",
              "一萬二千三百四十五",
              "一億",
              "一兆",
            ],
            "trad-chinese-formal": [
              "壹萬",
              "壹萬貳仟參佰肆拾伍",
              "壹億",
              "壹兆",
            ],
          };
          for (var name in expected) {
            expect(
              values.map((value) => counterStyles.format(name, value)),
            ).toEqual(expected[name]);
          }
          expect(counterStyles.format("cjk-ideographic", 1e4)).toBe("一萬");
        });
      });

      it("should collapse zeros across groups", function (done) {
        parseStylesheet(done, "", function (result, counterStyles) {
          expect(result).toBeTruthy();
          var expected = {
            10001: "一万零一",
            10010: "一万零十",
            10100: "一万零一百",
            11000: "一万一千",
            100000: "十万",
            101000: "十万一千",
            110011: "十一万零十一",
            10000000: "一千万",
            10010000: "一千零一万",
            100000001: "一亿零一",
            100001000: "一亿零一千",
            100100000: "一亿零十万",
            100010001: "一亿零一万零一",
            2147483647: "二十一亿四千七百四十八万三千六百四十七",
            1000000010000: "一万亿零一万",
            1001001001001: "一万亿零十亿零一百万一千零一",
          };
          for (var value in expected) {
            expect(
              counterStyles.format("simp-chinese-informal", Number(value)),
            ).toBe(expected[value]);
          }
          expect(counterStyles.format("simp-chinese-formal", 100000)).toBe(
            "壹拾万",
          );
          expect(counterStyles.format("simp-chinese-informal", -10010)).toBe(
            "负一万零十",
          );
        });
      });

      it("should use the fallback style from 10^16", function (done) {
        parseStylesheet(
          done,
          "@counter-style cjk-decimal { system: numeric; range: 0 infinite; symbols: 〇 一 二 三 四 五 六 七 八 九; } @counter-style test { system: extends simp-chinese-informal; range: infinite infinite; }",
          function (result, counterStyles) {
            expect(result).toBeTruthy();
            for (var name of ["simp-chinese-informal", "test"]) {
              expect(counterStyles.format(name, 1e16 - 2)).toBe(
                "九千九百九十九万亿九千九百九十九亿九千九百九十九万九千九百九十八",
              );
              expect(counterStyles.format(name, 1e16)).toBe(
                "一" + "〇".repeat(16),
              );
              expect(counterStyles.format(name, -1e16)).toBe(
                "-10000000000000000",
              );
            }
          },
        );
      });
    });

    it("should be extendable with system: extends", function (done) {
      parseStylesheet(
        done,
        '@counter-style my-chinese { system: extends simp-chinese-informal; suffix: ") "; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("my-chinese");
          expect(style).not.toBeNull();
          if (!style) return;
          // Should use simp-chinese-informal algorithm
          expect(style.format(1)).toBe("一");
          expect(style.format(10)).toBe("十");
          expect(style.format(100)).toBe("一百");
          // But with custom suffix
          expect(style.formatMarker(1).slice(-2)).toBe(") ");
        },
      );
    });
  });

  describe("Korean styles beyond 9999 (Issue #2658)", function () {
    // Expected values are those of the WPT extended-range references
    var names = [
      "korean-hangul-formal",
      "korean-hanja-informal",
      "korean-hanja-formal",
    ];
    var rows = {
      9999: ["구천구백구십구", "九千九百九十九", "九仟九百九拾九"],
      10000: ["일만", "萬", "壹萬"],
      10001: ["일만 일", "萬 一", "壹萬 壹"],
      12345: [
        "일만 이천삼백사십오",
        "萬 二千三百四十五",
        "壹萬 貳仟參百四拾五",
      ],
      100000: ["일십만", "十萬", "壹拾萬"],
      110000: ["일십일만", "十一萬", "壹拾壹萬"],
      100000000: ["일억", "一億", "壹億"],
      100000001: ["일억 일", "一億 一", "壹億 壹"],
      100010000: ["일억 일만", "一億 萬", "壹億 壹萬"],
      110000000: ["일억 일천만", "一億 千萬", "壹億 壹仟萬"],
      1000000000000: ["일조", "一兆", "壹兆"],
      "-10000": ["마이너스 일만", "마이너스 萬", "마이너스 壹萬"],
    };

    it("should use group markers and separate the groups", function (done) {
      parseStylesheet(
        done,
        UserAgentCounterStylesCss,
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          for (var value in rows) {
            expect(
              names.map((name) => counterStyles.format(name, Number(value))),
            )
              .withContext(value)
              .toEqual(rows[value]);
          }
          expect(counterStyles.formatMarker("korean-hangul", 10000)).toBe(
            "일만, ",
          );
          expect(counterStyles.format("korean-hanja", 10000)).toBe("萬");
        },
      );
    });

    it("should use the fallback style from 10^16", function (done) {
      parseStylesheet(
        done,
        UserAgentCounterStylesCss,
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          for (var name of names) {
            expect(counterStyles.format(name, -1e16)).toBe(
              "-10000000000000000",
            );
          }
        },
      );
    });
  });

  describe("counter style names (Issue #2436)", function () {
    it("should match predefined names case-insensitively", function (done) {
      parseStylesheet(
        done,
        "@counter-style hiragana { system: alphabetic; symbols: あ い; } @counter-style Decimal-Leading-Zero { system: extends decimal; pad: 3 '0'; } @counter-style a { system: extends HiRaGaNa; } @counter-style b { system: fixed; symbols: x; fallback: Hiragana; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(counterStyles.format("Hiragana", 2)).toBe("い");
          expect(counterStyles.format("decimal-leading-zero", 1)).toBe("001");
          expect(counterStyles.format("DECIMAL-leading-zero", 1)).toBe("001");
          expect(counterStyles.format("Simp-Chinese-Informal", 1)).toBe("一");
          expect(counterStyles.format("Ethiopic-Numeric", 100)).toBe("\u137B");
          expect(counterStyles.formatMarker("None", 1)).toBe("");
          expect(counterStyles.format("a", 2)).toBe("い");
          expect(counterStyles.format("b", 2)).toBe("い");
        },
      );
    });

    it("should match custom names case-sensitively", function (done) {
      parseStylesheet(
        done,
        "@counter-style custom { system: cyclic; symbols: a; } @counter-style Custom { system: cyclic; symbols: b; } @counter-style test { system: extends CUSTOM; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(counterStyles.format("custom", 1)).toBe("a");
          expect(counterStyles.format("Custom", 1)).toBe("b");
          expect(counterStyles.getStyle("CUSTOM")).toBeNull();
          expect(counterStyles.format("test", 1)).toBe("1");
        },
      );
    });

    it("should match names not defined by the specification case-sensitively", function (done) {
      parseStylesheet(
        done,
        "@counter-style lower-russian { system: cyclic; symbols: a; } @counter-style Lower-Russian { system: cyclic; symbols: b; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(counterStyles.format("lower-russian", 1)).toBe("a");
          expect(counterStyles.format("Lower-Russian", 1)).toBe("b");
        },
      );
    });

    it("should ignore the case of ASCII letters only", function (done) {
      // U+212A KELVIN SIGN, whose lowercase is "k"
      parseStylesheet(
        done,
        "@counter-style khmer { system: cyclic; symbols: a; } @counter-style \u212Ahmer { system: cyclic; symbols: b; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(counterStyles.format("Khmer", 1)).toBe("a");
          expect(counterStyles.format("\u212Ahmer", 1)).toBe("b");
        },
      );
    });

    it("should not redefine non-overridable names in any case", function (done) {
      parseStylesheet(
        done,
        "@counter-style Decimal { system: cyclic; symbols: a; } @counter-style DISC { system: cyclic; symbols: a; } @counter-style None { system: cyclic; symbols: a; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(counterStyles.format("decimal", 1)).toBe("1");
          expect(counterStyles.format("Decimal", 1)).toBe("1");
          expect(counterStyles.format("disc", 1)).toBe("\u2022");
          expect(counterStyles.format("none", 1)).toBe("");
        },
      );
    });
  });

  describe("rules that do not define a counter style (Issue #2437)", function () {
    [
      "system: cyclic;",
      "system: fixed;",
      "system: fixed invalid;",
      "system: symbolic;",
      "",
      "system: numeric;",
      "system: numeric; symbols: A;",
      "system: numeric; symbols: A inherit;",
      "system: alphabetic;",
      "system: alphabetic; symbols: A;",
      "system: alphabetic; symbols: A INHERIT;",
      "system: cyclic; symbols: revert-layer;",
      "system: cyclic; symbols: Default;",
      "system: extends inherit;",
      "system: extends DEFAULT;",
      "system: cyclic; additive-symbols: 1 A;",
      "system: additive;",
      "system: additive; symbols: A B;",
      "system: additive; additive-symbols: 1 initial;",
      "system: extends upper-roman; symbols: A B;",
      "system: extends upper-roman; additive-symbols: 1 A;",
    ].forEach(function (descriptors) {
      it("should ignore a rule with `" + descriptors + "`", function (done) {
        parseStylesheet(
          done,
          "@counter-style test { " + descriptors + " suffix: ':'; }",
          function (result, counterStyles) {
            expect(result).toBeTruthy();
            expect(counterStyles.getStyle("test")).toBeNull();
            expect(counterStyles.formatMarker("test", 1)).toBe("1. ");
          },
        );
      });
    });

    ["inherit", "INITIAL", "revert-layer", "default"].forEach(function (name) {
      it("should not accept the reserved name `" + name + "`", function (done) {
        parseStylesheet(
          done,
          "@counter-style " +
            name +
            " { system: cyclic; symbols: x; } @counter-style a { system: cyclic; symbols: a; } @counter-style test { system: fixed; symbols: b; fallback: a; fallback: " +
            name +
            "; }",
          function (result, counterStyles) {
            expect(result).toBeTruthy();
            expect(counterStyles.getStyle(name)).toBeNull();
            expect(counterStyles.format("test", 2)).toBe("a");
          },
        );
      });
    });

    it("should not override a valid rule of the same name", function (done) {
      parseStylesheet(
        done,
        "@counter-style test { system: cyclic; symbols: A; } @counter-style test { system: numeric; symbols: B; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(counterStyles.format("test", 1)).toBe("A");
        },
      );
    });

    it("should keep the suffix of a valid rule that cannot represent a value", function (done) {
      parseStylesheet(
        done,
        "@counter-style test { system: fixed; symbols: A; suffix: ':'; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(counterStyles.formatMarker("test", 1)).toBe("A:");
          expect(counterStyles.formatMarker("test", 2)).toBe("2:");
        },
      );
    });
  });

  describe("rules in conditional rules (Issue #2970)", function () {
    const rule = (name, symbol) =>
      `@counter-style ${name} { system: cyclic; symbols: ${symbol}; }`;

    it("should ignore the rules whose condition is false", function (done) {
      parseStylesheet(
        done,
        `${rule("a", "A")}
        @media not all { ${rule("a", "X")} ${rule("b", "X")} }
        @media (max-width: 700px) { ${rule("a", "X")} ${rule("cjk-decimal", "X")} }
        @media all { @media not all { ${rule("a", "X")} } }`,
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(counterStyles.format("a", 1)).toBe("A");
          expect(counterStyles.getStyle("b")).toBeNull();
          expect(counterStyles.format("cjk-decimal", 1)).not.toBe("X");
        },
      );
    });

    it("should use the rules whose condition is true", function (done) {
      parseStylesheet(
        done,
        `${rule("a", "X")}
        @media all { ${rule("a", "A")} }
        @media (min-width: 700px) { ${rule("b", "B")} }`,
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(counterStyles.format("a", 1)).toBe("A");
          expect(counterStyles.format("b", 1)).toBe("B");
        },
      );
    });

    it("should follow a change of the condition", function (done) {
      parseStylesheet(
        done,
        `${rule("a", "A")}
        @media (min-width: 700px) {
          ${rule("a", "W")} ${rule("b", "W")} ${rule("ethiopic-numeric", "W")}
        }`,
        function (result, counterStyles, applyConditions) {
          expect(result).toBeTruthy();
          const names = ["a", "b", "ethiopic-numeric"];
          const format = () =>
            names.map((name) => counterStyles.format(name, 1));
          expect(format()).toEqual(["W", "W", "W"]);
          applyConditions(600);
          expect(format()).toEqual(["A", "1", "\u1369"]);
          applyConditions(800);
          expect(format()).toEqual(["W", "W", "W"]);
        },
      );
    });

    it("should prefer the rules in later layers and outside of layers", function (done) {
      parseStylesheet(
        done,
        `@layer one, two;
        @layer two { ${rule("a", "TWO")} @media not all { ${rule("b", "X")} } }
        @layer one { ${rule("a", "ONE")} ${rule("b", "ONE")} }
        ${rule("c", "C")}
        @layer two { ${rule("c", "TWO")} }`,
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(
            ["a", "b", "c"].map((name) => counterStyles.format(name, 1)),
          ).toEqual(["TWO", "ONE", "C"]);
        },
      );
    });
  });

  describe("math functions in descriptors (Issue #2438)", function () {
    it("should evaluate calc() and other math functions to integers", function (done) {
      parseStylesheet(
        done,
        "@counter-style a { system: extends decimal; range: calc(2 - sign(100em - 1px)) calc(5 + sign(1rem)), min(8, 9) max(8, calc(4 * 2.4)); pad: calc(3 + sign(100em - 1px)) '*'; } @counter-style b { system: fixed calc(1 + 1); symbols: g h; } @counter-style c { system: additive; additive-symbols: calc(2 + sign(100em - 1px)) c, 2 b, max(0, 1) a; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          function format(name) {
            return [1, 2, 3, 6, 7, 8, 10, 11].map((value) =>
              counterStyles.format(name, value),
            );
          }
          expect(format("a")).toEqual([
            "***1",
            "***2",
            "***3",
            "***6",
            "7",
            "***8",
            "**10",
            "11",
          ]);
          expect(format("b").slice(0, 4)).toEqual(["1", "g", "h", "6"]);
          expect(format("c").slice(0, 4)).toEqual(["a", "b", "c", "cc"]);
        },
      );
    });

    it("should clamp calculations to the range of the descriptor", function (done) {
      parseStylesheet(
        done,
        "@counter-style a { system: extends decimal; pad: 2 '0'; pad: calc(-1) '0'; } @counter-style b { system: extends decimal; pad: 2 '0'; pad: -1 '0'; } @counter-style c { system: additive; additive-symbols: 1 a, calc(-1) z; } @counter-style d { system: extends decimal; pad: 3 '0'; range: calc(-2) calc(-1); } @counter-style e { system: fixed calc(-1); symbols: g h; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(counterStyles.format("a", 1)).toBe("1");
          expect(counterStyles.format("b", 1)).toBe("01");
          expect(counterStyles.format("c", 0)).toBe("z");
          expect(counterStyles.format("c", 2)).toBe("aa");
          expect(counterStyles.format("d", -2)).toBe("-02");
          expect(counterStyles.format("d", 1)).toBe("1");
          expect(counterStyles.format("e", -1)).toBe("g");
          expect(counterStyles.format("e", 0)).toBe("h");
        },
      );
    });

    it("should reject calculations that are not an integer", function (done) {
      parseStylesheet(
        done,
        "@counter-style test { system: extends decimal; pad: 2 '0'; pad: calc(3px) '0'; pad: calc(3em) '0'; pad: calc(1 / 0) '0'; pad: foo(3) '0'; }",
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          expect(counterStyles.format("test", 1)).toBe("01");
        },
      );
    });

    [
      "floor(3)",
      "ceil(3)",
      "calc(1 + floor(2))",
      "max(3, floor(2))",
      "sign(1px + 2)",
      "calc(2 + sign(1px + 2))",
      "max(1px, 3)",
      "sign(3, 4)",
      // depends on the page area, which is not known when parsing
      "calc(3 + sign(100vw - 1px))",
      "calc(3 + sign(100vmin - 1px))",
      "calc(3 + sign(100svh - 1px))",
    ].forEach(function (value) {
      it("should reject `" + value + "`", function (done) {
        parseStylesheet(
          done,
          "@counter-style test { system: extends decimal; pad: 2 '0'; pad: " +
            value +
            " '0'; }",
          function (result, counterStyles) {
            expect(result).toBeTruthy();
            expect(counterStyles.format("test", 1)).toBe("01");
          },
        );
      });
    });
  });

  describe("symbols() (Issue #2662)", function () {
    const cases = {
      'symbols("*" "†")': ["*", "†", "**", "††"],
      'symbols(symbolic "*" "†")': ["*", "†", "**", "††"],
      'symbols(cyclic "*" "†")': ["*", "†", "*", "†"],
      'symbols(fixed "a" "b")': ["a", "b", "3", "4"],
      'symbols(alphabetic "a" "b")': ["a", "b", "aa", "ab"],
      'symbols(alphabetic "A" "B")': ["A", "B", "AA", "AB"],
      'symbols(numeric "0" "1")': ["1", "10", "11", "100"],
      'SYMBOLS(CYCLIC "*")': ["*", "*", "*", "*"],
      // Not enough symbols
      'symbols(numeric "0")': ["1", "2", "3", "4"],
      "symbols()": ["1", "2", "3", "4"],
    };

    it("defines an anonymous counter style", function (done) {
      parseStylesheet(done, "", function (result, counterStyles) {
        for (const text in cases) {
          const value = adapt_cssparse.parseValue(
            null,
            new adapt_csstok.Tokenizer(
              text,
              new adapt_cssparse.ParserHandler(null),
            ),
            "",
          );
          const name = counterStyles.getStyleName(value);
          expect([1, 2, 3, 4].map((n) => counterStyles.format(name, n)))
            .withContext(text)
            .toEqual(cases[text]);
        }
      });
    });

    it("returns other names as they are", function (done) {
      parseStylesheet(done, "", function (result, counterStyles) {
        expect(counterStyles.getStyleName(undefined)).toBe("decimal");
        expect(counterStyles.getStyleName(adapt_css.getName("disc"))).toBe(
          "disc",
        );
      });
    });
  });

  describe("formatMarker", function () {
    it("should include prefix and suffix", function (done) {
      parseStylesheet(
        done,
        '@counter-style test { system: numeric; symbols: "0" "1" "2" "3" "4" "5" "6" "7" "8" "9"; prefix: "("; suffix: ") "; }',
        function (result, counterStyles) {
          expect(result).toBeTruthy();
          var style = counterStyles.getStyle("test");
          expect(style).not.toBeNull();
          if (!style) return;
          // format() should NOT include prefix/suffix
          expect(style.format(1)).toBe("1");
          expect(style.format(42)).toBe("42");
          // formatMarker() should include prefix and suffix
          expect(style.formatMarker(1)).toBe("(1) ");
          expect(style.formatMarker(42)).toBe("(42) ");
        },
      );
    });
  });
});
