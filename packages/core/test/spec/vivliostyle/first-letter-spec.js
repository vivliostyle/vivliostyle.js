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

import * as FirstLetter from "../../../src/vivliostyle/first-letter";

describe("first-letter", function () {
  describe("firstLetterText", function () {
    function expectFirstLetterTexts(cases) {
      for (const [text, expected] of cases) {
        expect(FirstLetter.firstLetterText(text))
          .withContext(JSON.stringify(text))
          .toBe(expected);
      }
    }

    it("takes a letter, a number or a symbol as the first letter", function () {
      expectFirstLetterTexts([
        ["Abc", "A"],
        ["\u898b\u51fa\u3057", "\u898b"],
        ["67 million", "6"],
        ["\u2460\u9805\u76ee", "\u2460"],
        ["\u25a0\u898b\u51fa\u3057", "\u25a0"],
        ["\u25cf\u9805\u76ee", "\u25cf"],
        ["$100", "$"],
        ["+1", "+"],
        ["^abc", "^"],
        ["\u2192\u6b21", "\u2192"],
      ]);
    });

    it("returns an empty string when the text has no first letter", function () {
      expectFirstLetterTexts([
        ["", ""],
        ["   ", ""],
        ["\u300c\u300d", ""],
        ["\u200babc", ""],
      ]);
    });

    it("includes the punctuation before the first letter and the spaces in between", function () {
      expectFirstLetterTexts([
        ["\u300c\u898b\u51fa\u3057", "\u300c\u898b"],
        ["\u201c\u2018Abc", "\u201c\u2018A"],
        ["\u203b\u6ce8Po", "\u203b\u6ce8"],
        ["\u300c\u25a0\u898b\u51fa\u3057", "\u300c\u25a0"],
        ["\u00ab Abc", "\u00ab A"],
        ["\u00ab\u00a0Abc", "\u00ab\u00a0A"],
        ["\u00ab\u202fAbc", "\u00ab\u202fA"],
        ["\u2014 Abc", "\u2014 A"],
        ["\u00ab\n  Abc", "\u00ab\n  A"],
      ]);
    });

    it("has no first-letter text when an ideographic space separates the punctuation from the first letter", function () {
      expectFirstLetterTexts([
        ["\u300c\u3000\u898b\u51fa\u3057", ""],
        ["\u3000\u300c\u3000\u898b\u51fa\u3057", ""],
      ]);
    });

    it("includes the punctuation after the first letter except opening punctuation and dashes", function () {
      expectFirstLetterTexts([
        ["A.bc", "A."],
        ["A)bc", "A)"],
        ["A\u201d!bc", "A\u201d!"],
        ["\u898b\u300d\u3002\u51fa\u3057", "\u898b\u300d\u3002"],
        ["\u25a0\u3002\u898b\u51fa\u3057", "\u25a0\u3002"],
        ["1. \u9805\u76ee", "1."],
        ["A(bc", "A"],
        ["A-bc", "A"],
        ["A\u2014bc", "A"],
        ["A.(bc", "A."],
      ]);
    });

    it("includes the spaces before the punctuation after the first letter except word separators and ideographic spaces", function () {
      expectFirstLetterTexts([
        ["A\u2009!bc", "A\u2009!"],
        ["A\u202f!bc", "A\u202f!"],
        ["A\u2009\u2009!\u2009?bc", "A\u2009\u2009!\u2009?"],
        ["A\u2009bc", "A"],
        ["A !bc", "A"],
        ["A\u00a0!bc", "A"],
        ["A\n!bc", "A"],
        ["\u898b\u3000\u3002\u51fa\u3057", "\u898b"],
      ]);
    });

    it("includes the white space leading to the first-letter text", function () {
      expectFirstLetterTexts([
        ["\n    Abc", "\n    A"],
        ["\tAbc", "\tA"],
        ["\r\nAbc", "\r\nA"],
        ["\u00a0Abc", "\u00a0A"],
        ["\u2003Abc", "\u2003A"],
        ["\u3000\u543e\u8f29\u306f", "\u3000\u543e"],
        ["\u3000\u300c\u898b\u51fa\u3057", "\u3000\u300c\u898b"],
        ["  \u00ab Abc", "  \u00ab A"],
      ]);
    });

    it("has no first-letter text after a preserved line break", function () {
      for (const text of ["\nAbc", "\r\nAbc", "  \n  Abc", "\u00ab\nAbc"]) {
        expect(FirstLetter.firstLetterText(text, { lineBreaksPreserved: true }))
          .withContext(JSON.stringify(text))
          .toBe("");
      }
    });

    it("keeps the spaces and tabs before the first letter when line breaks are preserved", function () {
      const options = { lineBreaksPreserved: true };
      expect(FirstLetter.firstLetterText("   Abc", options)).toBe("   A");
      expect(FirstLetter.firstLetterText("\tAbc", options)).toBe("\tA");
      expect(FirstLetter.firstLetterText("A.\nbc", options)).toBe("A.");
    });

    it("takes the Dutch ij as one first letter in Dutch", function () {
      for (const lang of ["nl", "nl-NL", "nl-SR", "NL-be"]) {
        for (const [text, expected] of [
          ["ijsselmeer", "ij"],
          ["IJsselmeer", "IJ"],
          ["\u201cIJsselmeer\u201d", "\u201cIJ"],
          ["ij.s", "ij."],
          ["\u0133sselmeer", "\u0133"],
        ]) {
          expect(FirstLetter.firstLetterText(text, { lang }))
            .withContext(`${lang}: ${JSON.stringify(text)}`)
            .toBe(expected);
        }
      }
    });

    it("takes only the i of other letter sequences in Dutch", function () {
      for (const [text, expected] of [
        ["Ijotalen", "I"],
        ["iJs", "i"],
        ["ik", "i"],
        ["i.js", "i."],
        ["ij\u0301s", "i"],
        ["jij", "j"],
      ]) {
        expect(FirstLetter.firstLetterText(text, { lang: "nl" }))
          .withContext(JSON.stringify(text))
          .toBe(expected);
      }
    });

    it("takes only the i of ij in the other languages", function () {
      for (const lang of ["en", "ja", "nln", "", null, undefined]) {
        expect(FirstLetter.firstLetterText("IJsselmeer", { lang }))
          .withContext(String(lang))
          .toBe("I");
      }
    });

    it("treats a grapheme cluster as one typographic character unit", function () {
      expectFirstLetterTexts([
        ["e\u0301bc", "e\u0301"],
        ["\u0915\u093e\u092e", "\u0915\u093e"],
        ["\u0915\u094d\u200d\u0937bc", "\u0915\u094d\u200d\u0937"],
        ["\u304b\u3099\u304d", "\u304b\u3099"],
        [
          "\ud83d\udc68\u200d\ud83d\udc69\u200d\ud83d\udc67abc",
          "\ud83d\udc68\u200d\ud83d\udc69\u200d\ud83d\udc67",
        ],
        ["\u203c\ufe0fAbc", "\u203c\ufe0fA"],
        ["A.\ufe00bc", "A.\ufe00"],
      ]);
    });

    it("takes a cluster with an enclosing mark as a symbol", function () {
      expectFirstLetterTexts([
        ["A\u20ddbc", "A\u20dd"],
        ["1\ufe0f\u20e3abc", "1\ufe0f\u20e3"],
        ["!\u20ddbc", "!\u20dd"],
        ["A!\u20ddbc", "A"],
      ]);
    });

    it("takes a space separator with combining marks as a symbol", function () {
      expectFirstLetterTexts([
        ["\u00a0\u0301Abc", "\u00a0\u0301"],
        [" \u0308Abc", " \u0308"],
      ]);
    });

    it("has no first-letter text when the text starts with a mark without a base", function () {
      expectFirstLetterTexts([["\u0301Abc", ""]]);
    });
  });

  describe("canPrecedeFirstLetter", function () {
    it("accepts only white space and punctuation (Issue #2698)", function () {
      for (const text of ["", " ", "\n", "“", "「『", " “‘", "« ", "…"]) {
        expect(FirstLetter.canPrecedeFirstLetter(text))
          .withContext(text)
          .toBe(true);
      }
      for (const text of ["a", "“a", "1", "$", "「\u3000"]) {
        expect(FirstLetter.canPrecedeFirstLetter(text))
          .withContext(text)
          .toBe(false);
      }
      expect(FirstLetter.canPrecedeFirstLetter("“\n", true)).toBe(false);
    });
  });
});
