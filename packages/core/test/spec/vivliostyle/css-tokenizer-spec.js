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

import * as adapt_csstok from "../../../src/vivliostyle/css-tokenizer";

const { Tokenizer, TokenType } = adapt_csstok;

describe("css-tokenizer", function () {
  function tokensOf(text) {
    const tokenizer = new Tokenizer(text, { error: () => {} });
    const tokens = [];
    for (
      let token = tokenizer.token();
      token.type !== TokenType.EOF;
      token = tokenizer.token()
    ) {
      tokens.push([TokenType[token.type], token.num, token.text]);
      tokenizer.consume();
    }
    return tokens;
  }

  it("takes an exponent as a part of the number (Issue #2545)", function () {
    for (const text of ["3e2px", "3E+2px", "3000.0e-1px", ".3e3px"]) {
      expect(tokensOf(text))
        .withContext(text)
        .toEqual([["NUMERIC", 300, "px"]]);
    }
    expect(tokensOf("5e1%")).toEqual([["NUMERIC", 50, "%"]]);
    expect(tokensOf("1e3")).toEqual([["NUM", 1000, ""]]);
    expect(tokensOf("1e+1e3")).toEqual([["NUMERIC", 10, "e3"]]);
    expect(tokensOf("1e+1.5")).toEqual([
      ["NUM", 10, ""],
      ["NUM", 0.5, ""],
    ]);
    // Not an exponent without a digit after the dot, and invalid in `An+B`
    expect(tokensOf("3.e+2px")[0]).toEqual(["NUMERIC", 3, "e"]);
    expect(tokensOf("3.e2px")).toEqual([["NUMERIC", 3, "e2px"]]);
    expect(tokensOf("1e0n")).toEqual([["NUMERIC", 1, "e0n"]]);
    expect(tokensOf("1e10n")).toEqual([["NUMERIC", 1, "e10n"]]);
    expect(tokensOf("2em")).toEqual([["NUMERIC", 2, "em"]]);
    expect(tokensOf("2e+x")[0]).toEqual(["NUMERIC", 2, "e"]);
  });

  it("takes white space after a hex escape as its end (Issue #2552)", function () {
    for (const space of [" ", "\t", "\n", "\r", "\r\n", "\f"]) {
      const context = JSON.stringify(space);
      expect(tokensOf(`c\\6F${space}l\\00006f${space}r`))
        .withContext(context)
        .toEqual([["IDENT", 0, "color"]]);
      expect(tokensOf(`\\6F${space}${space}r`))
        .withContext(context)
        .toEqual([
          ["IDENT", 0, "o"],
          ["IDENT", 0, "r"],
        ]);
    }
  });

  it("takes a class name that starts with an escape (Issue #2493)", function () {
    for (const [text, name] of [
      [".\\31 b", "1b"],
      [".\\31 \\33", "13"],
      [".\\(b", "(b"],
      [".\\-b", "-b"],
      [".-\\31 b", "-1b"],
      [".\\3042", "あ"],
    ]) {
      expect(tokensOf(text))
        .withContext(text)
        .toEqual([["CLASS", 0, name]]);
    }
    expect(tokensOf("-\\31 b")).toEqual([["IDENT", 0, "-1b"]]);
  });

  it("does not end an identifier at a hyphen after an escape", function () {
    for (const [text, type, name] of [
      [".md\\:text-lg", "CLASS", "md:text-lg"],
      [".md\\:-mt-1\\.5", "CLASS", "md:-mt-1.5"],
      [".\\32xl\\:w-\\[10px\\]", "CLASS", "2xl:w-[10px]"],
      ["#a\\:b-c", "HASH", "a:b-c"],
      ["\\62order-left", "IDENT", "border-left"],
      ["l\\69near-gradient(", "FUNC", "linear-gradient"],
    ]) {
      expect(tokensOf(text))
        .withContext(text)
        .toEqual([[type, 0, name]]);
    }
  });
});
