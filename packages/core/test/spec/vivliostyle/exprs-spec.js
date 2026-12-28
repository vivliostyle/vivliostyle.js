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

import * as Exprs from "../../../src/vivliostyle/exprs";

describe("exprs", function () {
  const scope = new Exprs.LexicalScope(null);
  const context = new Exprs.Context(scope, 800, 600, 16, 20);

  function evaluatePrefix(Operator, operand) {
    return new Operator(scope, new Exprs.Const(scope, operand)).evaluate(
      context,
    );
  }

  function evaluateInfix(Operator, lhs, rhs) {
    return new Operator(
      scope,
      new Exprs.Const(scope, lhs),
      new Exprs.Const(scope, rhs),
    ).evaluate(context);
  }

  function expectResult(actual, expected) {
    if (Number.isNaN(expected)) {
      expect(Number.isNaN(actual)).toBe(true);
    } else {
      expect(actual).toBe(expected);
    }
  }

  function mediaName(name) {
    return new Exprs.MediaName(scope, name);
  }

  describe("math functions of CSS Values 4", function () {
    function call(name, ...args) {
      return context
        .evalCall(
          scope,
          name,
          args.map((arg) => new Exprs.Const(scope, arg)),
          false,
        )
        .evaluate(context);
    }

    it("evaluates the stepped value functions", function () {
      // The values are evaluated in px by this expression language, so the
      // functions that an engine needs to resolve a CSS value are registered:
      // round() takes an optional step, mod() has the sign of the divisor and
      // rem() the sign of the dividend. (Review)
      expect(call("round", 20.5)).toBe(21);
      expect(call("round", 20, 7)).toBe(21);
      expect(call("round", 25, 7)).toBe(28);
      expect(call("mod", 20, 7)).toBe(6);
      // The minimum takes precedence when the bounds of clamp() are reversed.
      expect(call("clamp", 30, 20, 10)).toBe(30);
      expect(call("clamp", 10, 20, 30)).toBe(20);
      expect(call("clamp", 10, 5, 30)).toBe(10);
      // An argument that is not a number (the <rounding-strategy> keyword of
      // round() becomes a media name in this language) and an argument count
      // that the function does not accept make the call unevaluable, so that
      // the value is left to the browser instead of producing a wrong one.
      // (Review)
      expectResult(call("round", false, 20, 7), NaN);
      expectResult(call("round", false, 20), NaN);
      expectResult(call("round", 20, 7, 3), NaN);
      expectResult(call("clamp", 10, 20), NaN);
      expectResult(call("log", 100, 10, 2), NaN);
      expectResult(call("round", 20, 0), NaN);
      // The sign of the step does not matter: the multiples of a negative
      // step are the multiples of its absolute value, and a value exactly
      // between two of them is rounded up. (Review)
      expect(call("round", 3.5, -7)).toBe(7);
      expect(call("round", 3.5, 7)).toBe(7);
      expect(call("round", 10.5, -7)).toBe(14);
      // A step that is zero makes the result NaN, a negative one does not.
      expectResult(call("round", 20, -0), NaN);
      // A base of 1, 0 or a negative number makes the logarithm NaN, which
      // the division would not: log(100, 0) was the -0 of dividing by
      // Math.log(0) === -Infinity. (Review)
      expectResult(call("log", 100, 0), NaN);
      expectResult(call("log", 100, -10), NaN);
      expectResult(call("log", 100, 1), NaN);
      expect(call("log", 100, 0.5)).toBeLessThan(0);
      // An overflowing calculation is an infinity, which CSS preserves and
      // clamps to the range of the property: the callers that cannot
      // represent one reject it, the others clamp it. (Review)
      expect(call("exp", 1000)).toBe(Infinity);
      expect(call("pow", 10, 1000)).toBe(Infinity);
      expect(call("log", 0)).toBe(-Infinity);
      expect(call("log", 0, 0.5)).toBe(Infinity);
      // An infinity survives a nested call, so that a number valued property
      // can clamp it to its range: `abs(exp(1000))` is an infinity, not a NaN
      // that would leave the value unresolved. (Review)
      expect(call("abs", Infinity)).toBe(Infinity);
      expect(call("hypot", Infinity, 3)).toBe(Infinity);
      // An infinite argument of `hypot()` takes precedence over a NaN one, as
      // `Math.hypot()` implements it, so a font-weight that uses the call is
      // clamped to 1000 instead of inheriting. (Review)
      expect(call("hypot", Infinity, NaN)).toBe(Infinity);
      expectResult(call("hypot", NaN, 3), NaN);
      expectResult(call("hypot", NaN), NaN);
      expect(call("pow", 10, 1000)).toBe(Infinity);
      // The argument ranges of CSS Values 4 §10.3.1 for the stepped values:
      // an infinite step rounds a finite value to zero (and an infinite value
      // to NaN), and an infinite divisor returns the value itself, except for
      // a `mod()` whose value has the opposite sign. (Review)
      expect(call("round", 3.5, Infinity)).toBe(0);
      expect(call("round", Infinity, 7)).toBe(Infinity);
      expectResult(call("round", Infinity, Infinity), NaN);
      // An infinite step returns `0⁻` for a negative value and for `0⁻`
      // itself (CSS Values 4 §10.3.1), which a comparison with zero would take
      // for positive: `1 / round(-0, infinity)` must be -Infinity, and a
      // nested `round(-0, infinity)` of such a division stays `0⁻`. (Review)
      expect(Object.is(call("round", -0, Infinity), -0)).toBe(true);
      expect(Object.is(call("round", -0, -Infinity), -0)).toBe(true);
      expect(Object.is(1 / call("round", -0, Infinity), -Infinity)).toBe(true);
      expect(Object.is(call("round", -3.5, Infinity), -0)).toBe(true);
      expect(Object.is(call("round", 3.5, Infinity), 0)).toBe(true);
      for (const [strategy, positive, negative] of [
        ["nearest", 0, -0],
        ["up", Infinity, -0],
        ["down", 0, -Infinity],
        ["to-zero", 0, -0],
      ]) {
        const name = `round-${strategy}`;
        expect(call(name, 3.5, Infinity))
          .withContext(name)
          .toBe(positive);
        expect(call(name, -3.5, Infinity))
          .withContext(name)
          .toBe(negative);
        expect(call(name, 0, Infinity))
          .withContext(name)
          .toBe(0);
        expect(call(name, -0, Infinity))
          .withContext(name)
          .toBe(-0);
      }
      expect(call("rem", 7, Infinity)).toBe(7);
      expect(call("mod", 7, Infinity)).toBe(7);
      expectResult(call("mod", -7, Infinity), NaN);
      expectResult(call("mod", -7, -Infinity), -7);
      expectResult(call("mod", Infinity, 7), NaN);
      expect(call("mod", -1, 8)).toBe(7);
      expect(call("rem", -1, 8)).toBe(-1);
      // A modulus of operands as far apart as `mod(1e308, 1e-308)` stays
      // finite: the formula `a - b * Math.floor(a / b)` overflows there (`a /
      // b` is infinite), while the remainder of `%` is smaller than the
      // divisor in magnitude. (Review)
      var tinyMod = call("mod", 1e308, 1e-308);
      expect(Number.isFinite(tinyMod)).toBe(true);
      expect(Math.abs(tinyMod)).toBeLessThan(1e-308);
      expect(tinyMod).toBe(1e308 % 1e-308);
      // The sign rules are unchanged: `mod()` takes the sign of the divisor,
      // and a remainder of zero takes it as well.
      expect(call("mod", -7, 3)).toBe(2);
      expect(call("mod", 7, -3)).toBe(-2);
      expect(call("mod", -7, -3)).toBe(-1);
      expect(Object.is(call("mod", -8, 8), 0)).toBe(true);
      expect(Object.is(call("mod", 8, -8), -0)).toBe(true);
      // A remainder of zero carries the sign of the divisor as well, which the
      // subtraction alone loses for a negative divisor: `mod(0, -8)` must be
      // `-0`, so that a nested calculation (e.g. the `1 / mod(0, -8)` of an
      // expression) sees `-Infinity` rather than `+Infinity`. (Review)
      expect(Object.is(call("mod", 0, -8), -0)).toBe(true);
      expect(Object.is(call("mod", 0, 8), 0)).toBe(true);
      expect(Object.is(call("mod", -16, -8), -0)).toBe(true);
    });

    it("evaluates the sign-related and exponential functions", function () {
      expect(call("abs", -20)).toBe(20);
      expect(call("sign", -3)).toBe(-1);
      expect(call("hypot", 3, 4)).toBe(5);
      expect(call("pow", 2, 3)).toBe(8);
      expect(call("log", 100, 10)).toBeCloseTo(2, 10);
      expect(call("exp", 0)).toBe(1);
      expect(call("sqrt", 16)).toBe(4);
      expect(call("clamp", 10, 20, 30)).toBe(20);
    });
  });

  describe("media feature tests", function () {
    it("evaluates value-less features in a boolean context", function () {
      expect(
        new Exprs.MediaBooleanTest(scope, mediaName("width")).evaluate(context),
      ).toBe(true);
      expect(
        new Exprs.MediaBooleanTest(scope, mediaName("unknown")).evaluate(
          context,
        ),
      ).toBeNull();
      expect(
        new Exprs.MediaBooleanTest(scope, mediaName("min-width")).evaluate(
          context,
        ),
      ).toBeNull();

      const zeroWidthContext = new Exprs.Context(scope, 0, 600, 16, 20);
      expect(
        new Exprs.MediaBooleanTest(scope, mediaName("width")).evaluate(
          zeroWidthContext,
        ),
      ).toBe(false);
    });

    it("evaluates value-bearing features against their requested values", function () {
      [
        ["width", 800, true],
        ["width", 799, false],
        ["min-width", 799, true],
        ["min-width", 801, false],
        ["max-width", 801, true],
        ["max-width", 799, false],
      ].forEach(([name, value, expected]) => {
        expect(
          new Exprs.MediaTest(
            scope,
            mediaName(name),
            new Exprs.Numeric(scope, value, "px"),
          ).evaluate(context),
        ).toBe(expected);
      });
    });

    it("uses the initial font size for relative lengths (Issue #2669)", function () {
      const fontContext = new Exprs.Context(scope, 800, 600, 16, 20);
      fontContext.rootFontSize = 10;
      ["em", "rem"].forEach((unit) => {
        const evaluate = (name, num) =>
          new Exprs.MediaTest(
            scope,
            mediaName(name),
            new Exprs.Numeric(scope, num, unit),
          ).evaluate(fontContext);
        expect(evaluate("min-width", 50)).toBe(true);
        expect(evaluate("min-width", 51)).toBe(false);
        expect(evaluate("max-width", 49)).toBe(false);
        // Other expressions still use the font size of the root element
        expect(new Exprs.Numeric(scope, 2, unit).evaluate(fontContext)).toBe(
          20,
        );
      });
    });

    it("evaluates calc() (Issue #2488)", function () {
      const calc = (num) =>
        new Exprs.Call(scope, "calc", [new Exprs.Numeric(scope, num, "px")]);
      expect(
        new Exprs.MediaTest(scope, mediaName("min-width"), calc(799)).evaluate(
          context,
        ),
      ).toBe(true);
      expect(
        new Exprs.MediaTest(scope, mediaName("min-width"), calc(801)).evaluate(
          context,
        ),
      ).toBe(false);
    });

    it("does not evaluate the requested value of an unknown feature", function () {
      const evaluateValue = jasmine.createSpy("evaluateValue");
      const value = new Exprs.Native(scope, evaluateValue, "value");
      const test = new Exprs.MediaTest(scope, mediaName("unknown"), value);

      expect(test.evaluate(context)).toBeNull();
      expect(evaluateValue).not.toHaveBeenCalled();
    });
  });

  describe("Negate", function () {
    it("coerces expression result types to numbers", function () {
      [
        [2, -2],
        ["2", -2],
        [true, -1],
        [undefined, NaN],
      ].forEach(([operand, expected]) => {
        expectResult(evaluatePrefix(Exprs.Negate, operand), expected);
      });
    });
  });

  describe("relational operators", function () {
    it("compare two strings as strings and other result types as numbers", function () {
      [
        ["10", "2", true, true, false, false],
        ["10", 2, false, false, true, true],
        [false, true, true, true, false, false],
        [undefined, 0, false, false, false, false],
      ].forEach(([lhs, rhs, lt, le, gt, ge]) => {
        expect(evaluateInfix(Exprs.Lt, lhs, rhs)).toBe(lt);
        expect(evaluateInfix(Exprs.Le, lhs, rhs)).toBe(le);
        expect(evaluateInfix(Exprs.Gt, lhs, rhs)).toBe(gt);
        expect(evaluateInfix(Exprs.Ge, lhs, rhs)).toBe(ge);
      });
    });
  });

  describe("Add", function () {
    it("concatenates strings and otherwise adds numbers", function () {
      [
        [1, 2, 3],
        ["1", 2, "12"],
        [1, "2", "12"],
        [false, true, 1],
        [undefined, 1, NaN],
        ["value:", undefined, "value:undefined"],
      ].forEach(([lhs, rhs, expected]) => {
        expectResult(evaluateInfix(Exprs.Add, lhs, rhs), expected);
      });
    });
  });

  describe("numeric infix operators", function () {
    it("coerce expression result types to numbers", function () {
      [
        [Exprs.Subtract, [4, 4, -1, NaN]],
        [Exprs.Multiply, [12, 12, 2, NaN]],
        [Exprs.Divide, [3, 3, 0.5, NaN]],
        [Exprs.Modulo, [0, 0, 1, NaN]],
      ].forEach(([Operator, expectedResults]) => {
        [
          [6, 2],
          ["6", 2],
          [true, 2],
          [undefined, 2],
        ].forEach(([lhs, rhs], index) => {
          expectResult(
            evaluateInfix(Operator, lhs, rhs),
            expectedResults[index],
          );
        });
      });
    });
  });

  describe("font size", function () {
    it("uses a root font size of zero", function () {
      // A root font size of 0 is valid (`:root { font-size: 0 }`) and must not
      // fall back to the initial font size. (Issue #2174 follow-up)
      const zeroFontSizeContext = new Exprs.Context(scope, 800, 600, 16, 20);
      zeroFontSizeContext.rootFontSize = 0;
      expect(zeroFontSizeContext.fontSize()).toBe(0);
      expect(zeroFontSizeContext.queryUnitSize("em", false)).toBe(0);
      expect(zeroFontSizeContext.queryUnitSize("rem", false)).toBe(0);
    });
  });

  describe("non-finite numbers", function () {
    it("resolves calculation keywords case-insensitively", function () {
      expectResult(
        context.evalName(scope, "Infinity").evaluate(context),
        Infinity,
      );
      expectResult(
        context.evalName(scope, "infinity").evaluate(context),
        Infinity,
      );
      expectResult(context.evalName(scope, "NaN").evaluate(context), NaN);
    });
  });

  describe("Context#forgetVal", function () {
    it("evaluates a forgotten expression again (Issue #2315)", function () {
      let calls = 0;
      const native = new Exprs.Native(scope, () => ++calls, "count");
      const other = new Exprs.Native(scope, () => "kept", "other");
      expect(native.evaluate(context)).toBe(1);
      expect(native.evaluate(context)).toBe(1);
      other.evaluate(context);

      context.forgetVal(native);
      expect(native.evaluate(context)).toBe(2);
      expect(context.queryVal(scope, other.key)).toBe("kept");
    });
  });
});
