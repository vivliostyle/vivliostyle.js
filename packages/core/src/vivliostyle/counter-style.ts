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

/**
 * Not implemented:
 *
 * - Support using <image> in <symbol>
 *     https://drafts.csswg.org/css-counter-styles/#typedef-symbol
 *
 * - Make the disclosure-open/closed values respond to writing modes
 *     https://drafts.csswg.org/css-counter-styles/#disclosure-open
 *   CounterStyle.format may require the writing mode as an argument.
 *   It may be necessary to extend it so that the caller can obtain the writing mode.
 *
 * - Support using <image> in symbols()
 *     https://drafts.csswg.org/css-counter-styles/#symbols-function
 */

import * as Css from "./css";
import * as CssCascade from "./css-cascade";
import * as Exprs from "./exprs";
import { UserAgentCounterStylesCss } from "./assets";

type SetElement<T> = T extends ReadonlySet<infer U> ? U : never;

/**
 * Count the grapheme clusters in a string. Per CSS Counter Styles Level 3,
 * character counting for descriptors like `pad` is defined in terms of
 * grapheme clusters, not Unicode code points.
 *
 * @see https://drafts.csswg.org/css-counter-styles/#counter-style-pad
 */
const graphemeSegmenter = new Intl.Segmenter(undefined, {
  granularity: "grapheme",
});

function graphemeClusterCount(s: string): number {
  if (s === "") return 0;
  let count = 0;

  for (const _ of graphemeSegmenter.segment(s)) count++;
  return count;
}

/**
 * @see https://drafts.csswg.org/css-counter-styles-3/#non-overridable-counter-style-names
 */
const nonOverridableNameList = [
  "decimal",
  "disc",
  "square",
  "circle",
  "disclosure-open",
  "disclosure-closed",
] as const;
const nonOverridableNames: ReadonlySet<
  (typeof nonOverridableNameList)[number]
> = new Set(nonOverridableNameList);

const cjkLonghandNameList = [
  "simp-chinese-informal",
  "simp-chinese-formal",
  "trad-chinese-informal",
  "trad-chinese-formal",
  "cjk-ideographic",
  "korean-hangul-formal",
  "korean-hanja-informal",
  "korean-hanja-formal",
] as const;

/**
 * The names of the predefined counter styles, and `none`, which are matched
 * case-insensitively while the other names are case-sensitive. The user agent
 * style sheet also has `lower-russian` and `upper-russian`, which the
 * specification does not define.
 * @see https://drafts.csswg.org/css-counter-styles/#typedef-counter-style-name
 */
const predefinedNames: ReadonlySet<string> = new Set([
  "none",
  ...nonOverridableNameList,
  ...cjkLonghandNameList,
  "ethiopic-numeric",
  ...Array.from(
    UserAgentCounterStylesCss.matchAll(
      /^@counter-style (?!lower-russian|upper-russian)(\S+)/gm,
    ),
    (match) => match[1],
  ),
]);

function normalizeName(name: string): string {
  // ASCII case-insensitive, unlike toLowerCase() of the whole name
  const lowerName = name.replace(/[A-Z]/g, (char) => char.toLowerCase());
  return predefinedNames.has(lowerName) ? lowerName : name;
}

function validateNameForDefinition(name: string): boolean {
  return (
    validateCounterStyleName(Css.getName(name)) &&
    !nonOverridableNames.has(
      // @ts-expect-error check membership
      name,
    )
  );
}

/**
 * Whether the value is a <custom-ident>, which excludes the CSS-wide keywords
 * and `default`.
 */
function isCustomIdent(value: Css.Val): value is Css.Ident {
  return (
    value instanceof Css.Ident &&
    !Css.isDefaultingValue(value) &&
    value.name.toLowerCase() !== "default"
  );
}

const systemsDefinedBySingleIdentList = [
  "cyclic",
  "numeric",
  "alphabetic",
  "symbolic",
  "additive",
  "fixed",
] as const;
const systemsDefinedBySingleIdent: ReadonlySet<
  (typeof systemsDefinedBySingleIdentList)[number]
> = new Set(systemsDefinedBySingleIdentList);

const systemsDefinedBySpaceListList = [
  // [ fixed <integer> ]
  "fixed",
  // [ extends <counter-style-name> ]
  "extends",
] as const;
const systemsDefinedBySpaceList: ReadonlySet<
  (typeof systemsDefinedBySpaceListList)[number]
> = new Set(systemsDefinedBySpaceListList);

const notCaseInsensitiveMatchForNoneBrand = Symbol();
/**
 * @see https://drafts.csswg.org/css-counter-styles/#typedef-counter-style-name
 */
type CounterStyleName = Css.Ident & {
  [notCaseInsensitiveMatchForNoneBrand]: unknown;
};
function validateCounterStyleName(value: Css.Val): value is CounterStyleName {
  return isCustomIdent(value) && value.name.toLowerCase() !== "none";
}
function extractCounterStyleName(name: CounterStyleName): string {
  return normalizeName(name.name);
}

/**
 * @see https://drafts.csswg.org/css-counter-styles/#descdef-counter-style-system
 */
type CyclicSystemValue = Css.Ident & { name: "cyclic" };
type FixedSystemValue =
  | (Css.Ident & { name: "fixed" })
  | (Css.SpaceList & { values: [Css.Ident & { name: "fixed" }, Css.Int] });
type SymbolicSystemValue = Css.Ident & { name: "symbolic" };
type AlphabeticSystemValue = Css.Ident & { name: "alphabetic" };
type NumericSystemValue = Css.Ident & { name: "numeric" };
type AdditiveSystemValue = Css.Ident & { name: "additive" };
type ExtendsSystemValue = Css.SpaceList & {
  values: [Css.Ident & { name: "extends" }, CounterStyleName];
};

type SystemDescriptorValue =
  | CyclicSystemValue
  | FixedSystemValue
  | SymbolicSystemValue
  | AlphabeticSystemValue
  | NumericSystemValue
  | AdditiveSystemValue
  | ExtendsSystemValue;

function validateSystem(value: Css.Val): value is SystemDescriptorValue {
  if (value instanceof Css.Ident) {
    return systemsDefinedBySingleIdent.has(
      // @ts-expect-error check membership
      value.name,
    );
  }
  if (value instanceof Css.SpaceList && value.values.length === 2) {
    const first = value.values[0];
    const second = value.values[1];
    if (first instanceof Css.Ident) {
      const name = first.name;
      return (
        systemsDefinedBySpaceList.has(
          // @ts-expect-error check membership
          name,
        ) &&
        ((name === "fixed" && second instanceof Css.Int) ||
          (name === "extends" && validateCounterStyleName(second)))
      );
    }
  }
  return false;
}

// Descriptors type with specific system value
type SystemDescriptors<T extends SystemDescriptorValue> =
  CssCascade.ElementStyle & {
    system: CssCascade.CascadeValue & { value: T };
  };

type CyclicDescriptors = SystemDescriptors<CyclicSystemValue>;
type FixedDescriptors = SystemDescriptors<FixedSystemValue>;
type SymbolicDescriptors =
  CssCascade.ElementStyle | SystemDescriptors<SymbolicSystemValue>;
type AlphabeticDescriptors = SystemDescriptors<AlphabeticSystemValue>;
type NumericDescriptors = SystemDescriptors<NumericSystemValue>;
type AdditiveDescriptors = SystemDescriptors<AdditiveSystemValue>;
type ExtendsDescriptors = SystemDescriptors<ExtendsSystemValue>;

function isCyclicDescriptors(
  descriptors: CssCascade.ElementStyle,
): descriptors is CyclicDescriptors {
  const system = getDescriptorValue(descriptors, "system");
  return system instanceof Css.Ident && system.name === "cyclic";
}

function isFixedDescriptors(
  descriptors: CssCascade.ElementStyle,
): descriptors is FixedDescriptors {
  const system = getDescriptorValue(descriptors, "system");
  if (system instanceof Css.Ident && system.name === "fixed") {
    return true;
  }
  if (system instanceof Css.SpaceList && system.values.length === 2) {
    const [first, second] = system.values;
    return (
      first instanceof Css.Ident &&
      first.name === "fixed" &&
      second instanceof Css.Int
    );
  }
  return false;
}

function extractFixedFirstSymbolValue(descriptors: FixedDescriptors): number {
  const system = getDescriptorValue(descriptors, "system") as FixedSystemValue;
  if (system instanceof Css.Ident) {
    return 1;
  }
  return system.values[1].num;
}

function isAlphabeticDescriptors(
  descriptors: CssCascade.ElementStyle,
): descriptors is AlphabeticDescriptors {
  const system = getDescriptorValue(descriptors, "system");
  return system instanceof Css.Ident && system.name === "alphabetic";
}

function isNumericDescriptors(
  descriptors: CssCascade.ElementStyle,
): descriptors is NumericDescriptors {
  const system = getDescriptorValue(descriptors, "system");
  return system instanceof Css.Ident && system.name === "numeric";
}

function isAdditiveDescriptors(
  descriptors: CssCascade.ElementStyle,
): descriptors is AdditiveDescriptors {
  const system = getDescriptorValue(descriptors, "system");
  return system instanceof Css.Ident && system.name === "additive";
}

function isExtendsDescriptors(
  descriptors: CssCascade.ElementStyle,
): descriptors is ExtendsDescriptors {
  const system = getDescriptorValue(descriptors, "system");
  if (system instanceof Css.SpaceList && system.values.length === 2) {
    const [first, second] = system.values;
    return (
      first instanceof Css.Ident &&
      first.name === "extends" &&
      validateCounterStyleName(second)
    );
  }
  return false;
}

function extractExtendsBaseName(descriptors: ExtendsDescriptors): string {
  const system = getDescriptorValue(
    descriptors,
    "system",
  ) as ExtendsSystemValue;
  return extractCounterStyleName(system.values[1]);
}

/**
 * @see https://drafts.csswg.org/css-counter-styles/#typedef-symbol
 */
type SymbolType = Css.Str | Css.Ident;
function validateSymbol(value: Css.Val): value is SymbolType {
  return value instanceof Css.Str || isCustomIdent(value);
}
function extractSymbol(symbol: SymbolType): string {
  // > Identifiers are rendered as strings containing the same characters.
  return symbol instanceof Css.Str ? symbol.str : symbol.name;
}

/**
 * @see https://drafts.csswg.org/css-counter-styles/#descdef-counter-style-negative
 */
type NegativeDescriptorValue =
  SymbolType | (Css.SpaceList & { values: [SymbolType, SymbolType] });
function validateNegative(value: Css.Val): value is NegativeDescriptorValue {
  if (validateSymbol(value)) {
    return true;
  }
  if (value instanceof Css.SpaceList && value.values.length === 2) {
    const first = value.values[0];
    const second = value.values[1];
    return validateSymbol(first) && validateSymbol(second);
  }
  return false;
}
type Negative = Readonly<{ prefix: string; suffix: string | null }>;
function extractNegative(negative: NegativeDescriptorValue): Negative {
  if (validateSymbol(negative)) {
    return { prefix: extractSymbol(negative), suffix: null };
  } else {
    const first = negative.values[0];
    const second = negative.values[1];
    return {
      prefix: extractSymbol(first),
      suffix: extractSymbol(second),
    };
  }
}

type RangeBound = Css.Int | (Css.Ident & { name: "infinite" });
function validateRangeBound(value: Css.Val): value is RangeBound {
  return (
    value instanceof Css.Int ||
    (value instanceof Css.Ident && value.name === "infinite")
  );
}
function extractRangeBound(bound: RangeBound, isLower: boolean): number {
  return bound instanceof Css.Int ? bound.num : isLower ? -Infinity : Infinity;
}

const upperAtOrAboveLowerBrand = Symbol();
type RangeTuple = Css.SpaceList & {
  values: [RangeBound, RangeBound] & {
    [upperAtOrAboveLowerBrand]: unknown;
  };
};
function validateRangeTuple(value: Css.Val): value is RangeTuple {
  if (!(value instanceof Css.SpaceList && value.values.length === 2)) {
    return false;
  }
  const first = value.values[0];
  const second = value.values[1];
  if (!(validateRangeBound(first) && validateRangeBound(second))) {
    return false;
  }
  const lower = extractRangeBound(first, true);
  const upper = extractRangeBound(second, false);
  if (lower > upper) {
    return false;
  }
  return true;
}
function extractRangeTuple(tuple: RangeTuple): RangeItem {
  return {
    lower: extractRangeBound(tuple.values[0], true),
    upper: extractRangeBound(tuple.values[1], false),
  };
}

/**
 * @see https://drafts.csswg.org/css-counter-styles/#descdef-counter-style-range
 */
type RangeDescriptorValue =
  | (Css.Ident & { name: "auto" })
  | RangeTuple
  | (Css.CommaList & { values: [RangeTuple, ...RangeTuple[]] });
function validateRange(value: Css.Val): value is RangeDescriptorValue {
  return (
    (value instanceof Css.Ident && value.name === "auto") ||
    validateRangeTuple(value) ||
    (value instanceof Css.CommaList &&
      value.values.length >= 1 &&
      value.values.every((tuple) => validateRangeTuple(tuple)))
  );
}
type RangeItem = Readonly<{ lower: number; upper: number }>;
type Range = readonly [RangeItem, ...RangeItem[]];
function extractRange(range: RangeDescriptorValue): Range | "auto" {
  if (range instanceof Css.Ident) {
    return "auto";
  }
  // > The range of the counter style is the union of all the ranges defined in the list.
  const tuples = validateRangeTuple(range) ? [range] : range.values;
  return tuples.map((tuple) => extractRangeTuple(tuple)) as unknown as Range;
}

const nonNegativeBrand = Symbol();
type NonNegativeInt = Css.Int & { [nonNegativeBrand]: unknown };
/**
 * <integer [0,inf]> && <symbol>
 * @see https://drafts.csswg.org/css-counter-styles/#descdef-counter-style-pad
 * @see https://drafts.csswg.org/css-counter-styles/#descdef-counter-style-additive-symbols
 */
type NonNegativeIntAndSymbolSet = Css.SpaceList & {
  values: [NonNegativeInt, SymbolType] | [SymbolType, NonNegativeInt];
};
function validateNonNegativeIntAndSymbolSet(
  value: Css.Val,
): value is NonNegativeIntAndSymbolSet {
  if (!(value instanceof Css.SpaceList && value.values.length === 2)) {
    return false;
  }
  const first = value.values[0];
  const second = value.values[1];
  return (
    (first instanceof Css.Int && first.num >= 0 && validateSymbol(second)) ||
    (validateSymbol(first) && second instanceof Css.Int && second.num >= 0)
  );
}
function extractNonNegativeIntAndSymbolSet(
  set: NonNegativeIntAndSymbolSet,
): readonly [number, string] {
  const [first, second] = set.values;
  return first instanceof Css.Int
    ? [first.num, extractSymbol(second as SymbolType)]
    : [(second as NonNegativeInt).num, extractSymbol(first as SymbolType)];
}

/**
 * @see https://drafts.csswg.org/css-counter-styles/#descdef-counter-style-pad
 */
type PadDescriptorValue = NonNegativeIntAndSymbolSet;
function validatePad(value: Css.Val): value is PadDescriptorValue {
  return validateNonNegativeIntAndSymbolSet(value);
}
type Pad = Readonly<{ minLength: number; symbol: string }>;
function extractPad(pad: PadDescriptorValue): Pad {
  const [minLength, symbol] = extractNonNegativeIntAndSymbolSet(pad);
  return { minLength, symbol };
}

/**
 * @see https://drafts.csswg.org/css-counter-styles/#descdef-counter-style-symbols
 */
type SymbolsDescriptorValue =
  | SymbolType
  | (Omit<Css.SpaceList, "values"> & {
      values: readonly [SymbolType, ...SymbolType[]];
    });
function validateSymbols(value: Css.Val): value is SymbolsDescriptorValue {
  return (
    validateSymbol(value) ||
    (value instanceof Css.SpaceList &&
      value.values.length >= 1 &&
      value.values.every((val) => validateSymbol(val)))
  );
}
function extractSymbols(
  symbols: SymbolsDescriptorValue,
): readonly [string, ...string[]] {
  return validateSymbol(symbols)
    ? [extractSymbol(symbols)]
    : (symbols.values.map((symbol) => extractSymbol(symbol)) as [
        string,
        ...string[],
      ]);
}

/**
 * @see https://drafts.csswg.org/css-counter-styles/#additive-tuple
 */
type AdditiveTuple = NonNegativeIntAndSymbolSet;
const strictlyDescendingWeightOrderBrand = Symbol();
/**
 * @see https://drafts.csswg.org/css-counter-styles/#descdef-counter-style-additive-symbols
 */
type AdditiveSymbolsDescriptorValue =
  | AdditiveTuple
  | (Omit<Css.CommaList, "values"> & {
      values: [AdditiveTuple, ...AdditiveTuple[]] & {
        [strictlyDescendingWeightOrderBrand]: unknown;
      };
    });
function validateAdditiveSymbols(
  value: Css.Val,
): value is AdditiveSymbolsDescriptorValue {
  if (validateNonNegativeIntAndSymbolSet(value)) {
    return true;
  }
  if (value instanceof Css.CommaList && value.values.length >= 1) {
    let prevWeight = Infinity;
    for (const set of value.values) {
      if (!validateNonNegativeIntAndSymbolSet(set)) {
        return false;
      }
      const [weight] = extractNonNegativeIntAndSymbolSet(set);
      // must be in strictly descending weight order
      if (weight >= prevWeight) {
        return false;
      }
      prevWeight = weight;
    }
    return true;
  }
  return false;
}
type AdditiveSymbol = Readonly<{ weight: number; symbol: string }>;
function extractAdditiveSymbols(
  additiveSymbols: AdditiveSymbolsDescriptorValue,
): readonly [AdditiveSymbol, ...AdditiveSymbol[]] {
  if (validateNonNegativeIntAndSymbolSet(additiveSymbols)) {
    const [weight, symbol] = extractNonNegativeIntAndSymbolSet(additiveSymbols);
    return [{ weight, symbol }];
  } else {
    return additiveSymbols.values.map((set) => {
      const [weight, symbol] = extractNonNegativeIntAndSymbolSet(set);
      return { weight, symbol };
    }) as [AdditiveSymbol, ...AdditiveSymbol[]];
  }
}

const speakAsIdentList = [
  "auto",
  "bullets",
  "numbers",
  "words",
  "spell-out",
] as const;
const speakAsIdents: ReadonlySet<(typeof speakAsIdentList)[number]> = new Set(
  speakAsIdentList,
);

/**
 * @see https://drafts.csswg.org/css-counter-styles/#descdef-counter-style-speak-as
 */
type SpeakAsDescriptorValue =
  | (Css.Ident & {
      name: SetElement<typeof speakAsIdents>;
    })
  | CounterStyleName;
function validateSpeakAs(value: Css.Val): value is SpeakAsDescriptorValue {
  return (
    (value instanceof Css.Ident &&
      speakAsIdents.has(
        // @ts-expect-error check membership
        value.name,
      )) ||
    validateCounterStyleName(value)
  );
}

/**
 * Replaces the em unit with px. It is relative to the initial font size, as a
 * descriptor does not belong to an element.
 */
class EmToPxVisitor extends Css.FilterVisitor {
  override visitNumeric(numeric: Css.Numeric): Css.Val {
    return numeric.unit === "em"
      ? new Css.Numeric(numeric.num * Exprs.defaultUnitSizes["em"], "px")
      : numeric;
  }
}

/**
 * Replaces calc() and other math functions with their value as an integer.
 */
class MathFunctionVisitor extends Css.FilterVisitor {
  constructor(private readonly minValue: number) {
    super();
  }

  override visitFunc(func: Css.Func): Css.Val {
    // The expression evaluator also accepts what is not valid in CSS, e.g.
    // floor(3) and sign(1px + 2). z-index is a property that takes an integer.
    if (!CSS.supports("z-index", func.toString())) {
      return func;
    }
    // The page area is not known here, so that viewport units are left
    // unresolved and make the descriptor invalid.
    const context = new Exprs.Context(
      new Exprs.LexicalScope(null),
      NaN,
      NaN,
      Exprs.defaultUnitSizes["em"],
      Exprs.defaultUnitSizes["lh"],
    );
    const value = CssCascade.evaluateCSSToCSS(
      context,
      new Css.Func("calc", [func.visit(new EmToPxVisitor())]),
    );
    return value instanceof Css.Num && Number.isFinite(value.num)
      ? new Css.Int(Math.max(this.minValue, Math.round(value.num)))
      : func;
  }
}

/**
 * Evaluates the math functions in the value of a descriptor, all of which are
 * integers. The other functions are left as they are. A result out of the range
 * of the descriptor is clamped to it, while such a literal is invalid.
 */
export function evaluateDescriptorValue(name: string, value: Css.Val): Css.Val {
  const isNonNegative = name === "pad" || name === "additive-symbols";
  return value.visit(new MathFunctionVisitor(isNonNegative ? 0 : -Infinity));
}

/**
 * @see https://drafts.csswg.org/css-counter-styles/
 */
export function validateDescriptorValue(name: string, value: Css.Val): boolean {
  switch (name) {
    case "system":
      return validateSystem(value);
    case "negative":
      return validateNegative(value);
    case "prefix":
    case "suffix":
      return validateSymbol(value);
    case "range":
      return validateRange(value);
    case "pad":
      return validatePad(value);
    case "fallback":
      return validateCounterStyleName(value);
    case "symbols":
      return validateSymbols(value);
    case "additive-symbols":
      return validateAdditiveSymbols(value);
    case "speak-as":
      return validateSpeakAs(value);
    default:
      // accept without validation
      return true;
  }
}

function getDescriptorValue(
  descriptors: CssCascade.ElementStyle,
  name: string,
): Css.Val | null {
  const cascadeValue = (
    descriptors[name] as CssCascade.CascadeValue | undefined
  )?.value;
  if (cascadeValue == null) {
    return null;
  }
  return cascadeValue;
}

/**
 * Whether a `@counter-style` rule has the symbols that its system needs.
 * Otherwise, the rule does not define a counter style.
 * @see https://drafts.csswg.org/css-counter-styles/#counter-style-system
 */
function hasRequiredSymbols(descriptors: CssCascade.ElementStyle): boolean {
  const symbols = getDescriptorValue(descriptors, "symbols");
  const additiveSymbols = getDescriptorValue(descriptors, "additive-symbols");
  if (isExtendsDescriptors(descriptors)) {
    return !symbols && !additiveSymbols;
  }
  if (isAdditiveDescriptors(descriptors)) {
    return !!additiveSymbols;
  }
  const count =
    symbols instanceof Css.SpaceList ? symbols.values.length : symbols ? 1 : 0;
  const minCount =
    isAlphabeticDescriptors(descriptors) || isNumericDescriptors(descriptors)
      ? 2
      : 1;
  return count >= minCount;
}

function isInRange(value: number, range: Range): boolean {
  // > The range of the counter style is the union of all the ranges defined in the list.
  return range.some(({ lower, upper }) => value >= lower && value <= upper);
}

type CounterStyleStoreMap = Map<string, CounterStyle>;

function getDecimal(store: CounterStyleStoreMap): CounterStyle {
  let decimal = store.get("decimal");
  if (!decimal) {
    decimal = CounterStyle.createDecimal(store);
    store.set("decimal", decimal);
  }
  return decimal;
}

abstract class CounterStyle {
  protected readonly _store: CounterStyleStoreMap;

  #negative: Negative | null;
  #prefix: string | null;
  #suffix: string | null;
  #range: Range | "auto" | null;
  #pad: Pad | null;
  #fallbackName: string | null;
  #symbols: readonly [string, ...string[]] | null;
  #additiveSymbols: readonly [AdditiveSymbol, ...AdditiveSymbol[]] | null;

  protected constructor(
    store: CounterStyleStoreMap,
    descriptors: CssCascade.ElementStyle,
  ) {
    this._store = store;

    const negative = getDescriptorValue(descriptors, "negative");
    this.#negative =
      negative && validateNegative(negative) ? extractNegative(negative) : null;

    const prefix = getDescriptorValue(descriptors, "prefix");
    this.#prefix =
      prefix && validateSymbol(prefix) ? extractSymbol(prefix) : null;

    const suffix = getDescriptorValue(descriptors, "suffix");
    this.#suffix =
      suffix && validateSymbol(suffix) ? extractSymbol(suffix) : null;

    const range = getDescriptorValue(descriptors, "range");
    this.#range = range && validateRange(range) ? extractRange(range) : null;

    const pad = getDescriptorValue(descriptors, "pad");
    this.#pad = pad && validatePad(pad) ? extractPad(pad) : null;

    const fallbackName = getDescriptorValue(descriptors, "fallback");
    this.#fallbackName =
      fallbackName && validateCounterStyleName(fallbackName)
        ? extractCounterStyleName(fallbackName)
        : null;

    const symbols = getDescriptorValue(descriptors, "symbols");
    this.#symbols =
      symbols && validateSymbols(symbols) ? extractSymbols(symbols) : null;

    const additiveSymbols = getDescriptorValue(descriptors, "additive-symbols");
    this.#additiveSymbols =
      additiveSymbols && validateAdditiveSymbols(additiveSymbols)
        ? extractAdditiveSymbols(additiveSymbols)
        : null;
  }

  static create(
    store: CounterStyleStoreMap,
    descriptors: CssCascade.ElementStyle,
  ): CounterStyle {
    if (isCyclicDescriptors(descriptors)) {
      return new Cyclic(store, descriptors);
    }
    if (isFixedDescriptors(descriptors)) {
      return new Fixed(store, descriptors);
    }
    if (isAlphabeticDescriptors(descriptors)) {
      return new Alphabetic(store, descriptors);
    }
    if (isNumericDescriptors(descriptors)) {
      return new Numeric(store, descriptors);
    }
    if (isAdditiveDescriptors(descriptors)) {
      return new Additive(store, descriptors);
    }
    if (isExtendsDescriptors(descriptors)) {
      return new Extends(store, descriptors);
    }
    // default
    return new Symbolic(store, descriptors);
  }

  static #DECIMAL_DESCRIPTORS: CssCascade.ElementStyle | null = null;
  static #getDecimalDescriptors(): CssCascade.ElementStyle {
    return (CounterStyle.#DECIMAL_DESCRIPTORS ??= {
      system: new CssCascade.CascadeValue(Css.getName("numeric"), 0),
      symbols: new CssCascade.CascadeValue(
        new Css.SpaceList([
          new Css.Str("0"),
          new Css.Str("1"),
          new Css.Str("2"),
          new Css.Str("3"),
          new Css.Str("4"),
          new Css.Str("5"),
          new Css.Str("6"),
          new Css.Str("7"),
          new Css.Str("8"),
          new Css.Str("9"),
        ]),
        0,
      ),
    });
  }
  static createDecimal(store: CounterStyleStoreMap): CounterStyle {
    return new Numeric(
      store,
      CounterStyle.#getDecimalDescriptors() as NumericDescriptors,
    );
  }

  static #DISC_DESCRIPTORS: CssCascade.ElementStyle | null = null;
  static #getDiscDescriptors(): CssCascade.ElementStyle {
    return (CounterStyle.#DISC_DESCRIPTORS ??= {
      system: new CssCascade.CascadeValue(Css.getName("cyclic"), 0),
      symbols: new CssCascade.CascadeValue(new Css.Str("\u2022"), 0),
      suffix: new CssCascade.CascadeValue(new Css.Str(" "), 0),
    });
  }
  static createDisc(store: CounterStyleStoreMap): CounterStyle {
    return new Cyclic(
      store,
      CounterStyle.#getDiscDescriptors() as CyclicDescriptors,
    );
  }

  static #SQUARE_DESCRIPTORS: CssCascade.ElementStyle | null = null;
  static #getSquareDescriptors(): CssCascade.ElementStyle {
    return (CounterStyle.#SQUARE_DESCRIPTORS ??= {
      system: new CssCascade.CascadeValue(Css.getName("cyclic"), 0),
      symbols: new CssCascade.CascadeValue(new Css.Str("\u25AA"), 0),
      suffix: new CssCascade.CascadeValue(new Css.Str(" "), 0),
    });
  }
  static createSquare(store: CounterStyleStoreMap): CounterStyle {
    return new Cyclic(
      store,
      CounterStyle.#getSquareDescriptors() as CyclicDescriptors,
    );
  }

  static #CIRCLE_DESCRIPTORS: CssCascade.ElementStyle | null = null;
  static #getCircleDescriptors(): CssCascade.ElementStyle {
    return (CounterStyle.#CIRCLE_DESCRIPTORS ??= {
      system: new CssCascade.CascadeValue(Css.getName("cyclic"), 0),
      symbols: new CssCascade.CascadeValue(new Css.Str("\u25E6"), 0),
      suffix: new CssCascade.CascadeValue(new Css.Str(" "), 0),
    });
  }
  static createCircle(store: CounterStyleStoreMap): CounterStyle {
    return new Cyclic(
      store,
      CounterStyle.#getCircleDescriptors() as CyclicDescriptors,
    );
  }

  static #DISCLOSURE_OPEN_DESCRIPTORS: CssCascade.ElementStyle | null = null;
  static #getDisclosureOpenDescriptors(): CssCascade.ElementStyle {
    return (CounterStyle.#DISCLOSURE_OPEN_DESCRIPTORS ??= {
      system: new CssCascade.CascadeValue(Css.getName("cyclic"), 0),
      symbols: new CssCascade.CascadeValue(new Css.Str("\u25BE"), 0),
      suffix: new CssCascade.CascadeValue(new Css.Str(" "), 0),
    });
  }
  static createDisclosureOpen(store: CounterStyleStoreMap): CounterStyle {
    return new Cyclic(
      store,
      CounterStyle.#getDisclosureOpenDescriptors() as CyclicDescriptors,
    );
  }

  static #DISCLOSURE_CLOSED_DESCRIPTORS: CssCascade.ElementStyle | null = null;
  static #getDisclosureClosedDescriptors(): CssCascade.ElementStyle {
    return (CounterStyle.#DISCLOSURE_CLOSED_DESCRIPTORS ??= {
      system: new CssCascade.CascadeValue(Css.getName("cyclic"), 0),
      symbols: new CssCascade.CascadeValue(new Css.Str("\u25B8"), 0),
      suffix: new CssCascade.CascadeValue(new Css.Str(" "), 0),
    });
  }
  static createDisclosureClosed(store: CounterStyleStoreMap): CounterStyle {
    return new Cyclic(
      store,
      this.#getDisclosureClosedDescriptors() as CyclicDescriptors,
    );
  }

  static #NONE_DESCRIPTORS: CssCascade.ElementStyle | null = null;
  static #getNoneDescriptors(): CssCascade.ElementStyle {
    return (CounterStyle.#NONE_DESCRIPTORS ??= {
      system: new CssCascade.CascadeValue(Css.getName("cyclic"), 0),
      symbols: new CssCascade.CascadeValue(new Css.Str(""), 0),
      suffix: new CssCascade.CascadeValue(new Css.Str(""), 0),
    });
  }
  static createNone(store: CounterStyleStoreMap): CounterStyle {
    return new Cyclic(
      store,
      CounterStyle.#getNoneDescriptors() as CyclicDescriptors,
    );
  }

  static get CJK_LONGHAND_NAMES(): typeof CjkLonghand.NAMES {
    return CjkLonghand.NAMES;
  }
  static createCjkLonghand(
    store: CounterStyleStoreMap,
    name: SetElement<typeof CjkLonghand.NAMES>,
  ): CounterStyle {
    return new CjkLonghand(store, name);
  }

  static createEthiopicNumeric(store: CounterStyleStoreMap): CounterStyle {
    return new EthiopicNumeric(store);
  }

  protected _getNegative(): Negative | null {
    return this.#negative;
  }
  protected static _getNegativeFrom(style: CounterStyle): Negative | null {
    return style._getNegative();
  }
  #getNegative(): Negative {
    return this._getNegative() ?? { prefix: "-", suffix: null };
  }

  protected _getPrefix(): string | null {
    return this.#prefix;
  }
  protected static _getPrefixFrom(style: CounterStyle): string | null {
    return style._getPrefix();
  }
  #getPrefix(): string {
    return this._getPrefix() ?? "";
  }

  protected _getSuffix(): string | null {
    return this.#suffix;
  }
  protected static _getSuffixFrom(style: CounterStyle): string | null {
    return style._getSuffix();
  }
  #getSuffix(): string {
    return this._getSuffix() ?? ". ";
  }

  protected abstract _getAutoRange(): Range;
  protected static _getAutoRangeFrom(style: CounterStyle): Range {
    return style._getAutoRange();
  }
  protected _getRange(): Range | null {
    return this.#range === "auto" ? this._getAutoRange() : this.#range;
  }
  protected static _getRangeFrom(style: CounterStyle): Range | null {
    return style._getRange();
  }
  #getRange(): Range {
    return this._getRange() ?? this._getAutoRange();
  }

  protected _getPad(): Pad | null {
    return this.#pad;
  }
  protected static _getPadFrom(style: CounterStyle): Pad | null {
    return style._getPad();
  }
  #getPad(): Pad {
    return this._getPad() ?? { minLength: 0, symbol: "" };
  }

  protected _getFallback(): CounterStyle | null {
    return this.#fallbackName != null
      ? (this._store.get(this.#fallbackName) ?? getDecimal(this._store))
      : null;
  }
  protected static _getFallbackFrom(style: CounterStyle): CounterStyle | null {
    return style._getFallback();
  }
  #getFallback(): CounterStyle {
    return this._getFallback() ?? getDecimal(this._store);
  }

  protected _getSymbols(): readonly [string, ...string[]] | null {
    return this.#symbols;
  }

  protected _getAdditiveSymbols():
    readonly [AdditiveSymbol, ...AdditiveSymbol[]] | null {
    return this.#additiveSymbols;
  }

  /**
   * @see https://drafts.csswg.org/css-counter-styles-3/#generate-a-counter
   * @see https://drafts.csswg.org/css-counter-styles-3/#counter-style-pad
   */
  #applyPadding(initialRep: string, usesNegative: boolean): string {
    const { minLength, symbol: padSymbol } = this.#getPad();
    if (minLength === 0 || padSymbol === "") {
      return initialRep;
    }

    const { prefix: negPrefix, suffix: negSuffix } = this.#getNegative();
    const negativeLength = usesNegative
      ? graphemeClusterCount(negPrefix) +
        (negSuffix ? graphemeClusterCount(negSuffix) : 0)
      : 0;

    const diff = minLength - graphemeClusterCount(initialRep) - negativeLength;
    if (diff <= 0) {
      return initialRep;
    }

    const padLength = graphemeClusterCount(padSymbol);
    const count = Math.ceil(diff / padLength);
    return padSymbol.repeat(count) + initialRep;
  }

  /**
   * @see https://drafts.csswg.org/css-counter-styles-3/#use-a-negative-sign
   */
  protected abstract _usesNegativeSign(value: number): boolean;
  protected static _useNegativeSignFrom(
    style: CounterStyle,
    value: number,
  ): boolean {
    return style._usesNegativeSign(value);
  }

  /**
   * @see https://drafts.csswg.org/css-counter-styles-3/#generate-a-counter
   */
  protected abstract _generateInitialRepresentation(
    value: number,
  ): string | null;
  protected static _generateInitialRepresentationFrom(
    style: CounterStyle,
    value: number,
  ): string | null {
    return style._generateInitialRepresentation(value);
  }

  /**
   * Format a counter value to its string representation.
   * @see https://drafts.csswg.org/css-counter-styles-3/#generate-a-counter
   */
  format(value: number): string {
    return this.#format(value, new Set());
  }
  #format(value: number, visited: Set<CounterStyle>): string {
    // Detect fallback loop
    if (visited.has(this)) {
      // Clear the visited set when falling back to decimal to avoid infinite recursion
      return getDecimal(this._store).#format(value, new Set());
    }
    visited.add(this);

    if (!isInRange(value, this.#getRange())) {
      const fallback = this.#getFallback();
      return fallback.#format(value, visited);
    }

    const usesNegative = this._usesNegativeSign(value);
    const absValue = usesNegative ? Math.abs(value) : value;

    const initialRep = this._generateInitialRepresentation(absValue);
    if (initialRep === null) {
      const fallback = this.#getFallback();
      return fallback.#format(value, visited);
    }

    let padded = this.#applyPadding(initialRep, usesNegative);

    if (usesNegative) {
      const { prefix: negPrefix, suffix: negSuffix } = this.#getNegative();
      padded = negPrefix + padded + (negSuffix ?? "");
    }

    return padded;
  }

  /**
   * Format a counter value with prefix and suffix for use in ::marker.
   * Unlike format(), this includes the prefix and suffix descriptors.
   * @see https://drafts.csswg.org/css-counter-styles-3/#counter-style-prefix
   * @see https://drafts.csswg.org/css-counter-styles-3/#counter-style-suffix
   */
  formatMarker(value: number): string {
    return this.#getPrefix() + this.format(value) + this.#getSuffix();
  }
}

/**
 * @see https://drafts.csswg.org/css-counter-styles-3/#cyclic-system
 */
class Cyclic extends CounterStyle {
  constructor(store: CounterStyleStoreMap, descriptors: CyclicDescriptors) {
    super(store, descriptors);
  }

  protected override _getAutoRange(): Range {
    return [{ lower: -Infinity, upper: Infinity }];
  }

  protected override _usesNegativeSign(_: number): boolean {
    return false;
  }

  protected override _generateInitialRepresentation(
    value: number,
  ): string | null {
    const symbols = this._getSymbols();
    // > If the system is cyclic, the symbols descriptor must contain at least one counter symbol,
    // > otherwise the rule does not define a counter style (but is still a valid rule).
    if (!symbols || symbols.length === 0) {
      return null;
    }
    const n = symbols.length;
    // to get proper mathematical modulo for negative values
    const idx = (((value - 1) % n) + n) % n;
    return symbols[idx];
  }
}

/**
 * @see https://drafts.csswg.org/css-counter-styles-3/#fixed-system
 */
class Fixed extends CounterStyle {
  #firstSymbolValue: number;

  constructor(store: CounterStyleStoreMap, descriptors: FixedDescriptors) {
    super(store, descriptors);
    this.#firstSymbolValue = extractFixedFirstSymbolValue(descriptors);
  }

  protected override _getAutoRange(): Range {
    return [{ lower: -Infinity, upper: Infinity }];
  }

  protected override _usesNegativeSign(_: number): boolean {
    return false;
  }

  protected override _generateInitialRepresentation(
    value: number,
  ): string | null {
    const symbols = this._getSymbols();
    // > If the system is fixed, the symbols descriptor must contain at least one counter symbol,
    // > otherwise the rule does not define a counter style (but is still a valid rule).
    if (!symbols || symbols.length === 0) {
      return null;
    }
    const idx = value - this.#firstSymbolValue;
    return symbols[idx] ?? null;
  }
}

/**
 * @see https://drafts.csswg.org/css-counter-styles-3/#symbolic-system
 */
class Symbolic extends CounterStyle {
  // Symbolic is the default system, so it accepts any ElementStyle
  // (including those without a system descriptor)
  constructor(store: CounterStyleStoreMap, descriptors: SymbolicDescriptors) {
    super(store, descriptors);
  }

  protected override _getAutoRange(): Range {
    return [{ lower: 1, upper: Infinity }];
  }

  protected override _usesNegativeSign(value: number): boolean {
    return value < 0;
  }

  protected override _generateInitialRepresentation(
    value: number,
  ): string | null {
    const symbols = this._getSymbols();
    // > If the system is symbolic, the symbols descriptor must contain at least one counter symbol,
    // > otherwise the rule does not define a counter style (but is still a valid rule).
    if (!symbols || symbols.length === 0) {
      return null;
    }
    // > This system is defined only over strictly positive counter values.
    if (value < 1) {
      return null;
    }
    const n = symbols.length;
    const chosen = symbols[(value - 1) % n];
    const count = Math.ceil(value / n);
    return chosen.repeat(count);
  }
}

/**
 * @see https://drafts.csswg.org/css-counter-styles-3/#alphabetic-system
 */
class Alphabetic extends CounterStyle {
  constructor(store: CounterStyleStoreMap, descriptors: AlphabeticDescriptors) {
    super(store, descriptors);
  }

  protected override _getAutoRange(): Range {
    return [{ lower: 1, upper: Infinity }];
  }

  protected override _usesNegativeSign(value: number): boolean {
    return value < 0;
  }

  protected override _generateInitialRepresentation(
    value: number,
  ): string | null {
    const symbols = this._getSymbols();
    // > If the system is alphabetic, the symbols descriptor must contain at least two counter symbols,
    // > otherwise the rule does not define a counter style (but is still a valid rule).
    if (!symbols || symbols.length < 2) {
      return null;
    }
    // > This system is defined only over strictly positive counter values.
    if (value < 1) {
      return null;
    }
    const n = symbols.length;
    let s = "";
    let v = value;
    while (v !== 0) {
      v = v - 1;
      s = symbols[v % n] + s;
      v = Math.floor(v / n);
    }
    return s;
  }
}

/**
 * @see https://drafts.csswg.org/css-counter-styles-3/#numeric-system
 */
class Numeric extends CounterStyle {
  constructor(store: CounterStyleStoreMap, descriptors: NumericDescriptors) {
    super(store, descriptors);
  }

  protected override _getAutoRange(): Range {
    return [{ lower: -Infinity, upper: Infinity }];
  }

  protected override _usesNegativeSign(value: number): boolean {
    return value < 0;
  }

  protected override _generateInitialRepresentation(
    value: number,
  ): string | null {
    const symbols = this._getSymbols();
    // > If the system is numeric, the symbols descriptor must contain at least two counter symbols,
    // > otherwise the rule does not define a counter style (but is still a valid rule).
    if (!symbols || symbols.length < 2) {
      return null;
    }
    const n = symbols.length;
    if (value === 0) {
      return symbols[0];
    }
    let s = "";
    let v = value;
    while (v !== 0) {
      s = symbols[v % n] + s;
      v = Math.floor(v / n);
    }
    return s;
  }
}

/**
 * @see https://drafts.csswg.org/css-counter-styles-3/#additive-system
 */
class Additive extends CounterStyle {
  constructor(store: CounterStyleStoreMap, descriptors: AdditiveDescriptors) {
    super(store, descriptors);
  }

  protected override _getAutoRange(): Range {
    return [{ lower: 0, upper: Infinity }];
  }

  protected override _usesNegativeSign(value: number): boolean {
    return value < 0;
  }

  protected override _generateInitialRepresentation(
    value: number,
  ): string | null {
    const tuples = this._getAdditiveSymbols();
    // > If the system is additive, the additive-symbols descriptor must contain at least one additive tuple,
    // > otherwise the rule does not define a counter style (but is still a valid rule).
    if (!tuples || tuples.length === 0) {
      return null;
    }

    let s = "";

    if (value === 0) {
      const zeroTuple = tuples.find((t) => t.weight === 0);
      return zeroTuple ? zeroTuple.symbol : null;
    }

    let remaining = value;
    for (const tuple of tuples) {
      const { weight, symbol } = tuple;
      if (weight === 0 || weight > remaining) {
        continue;
      }
      const reps = Math.floor(remaining / weight);
      s += symbol.repeat(reps);
      remaining -= weight * reps;
      if (remaining === 0) {
        return s;
      }
    }

    return null;
  }
}

/**
 * @see https://drafts.csswg.org/css-counter-styles/#extends-system
 */
class Extends extends CounterStyle {
  #baseName: string;

  constructor(store: CounterStyleStoreMap, descriptors: ExtendsDescriptors) {
    super(store, descriptors);
    this.#baseName = extractExtendsBaseName(descriptors);
  }

  /**
   * The style that this one directly extends, which may extend another style
   * in turn. It is `decimal` if the name is unknown or this style is part of a
   * cycle.
   */
  #getBaseStyle(): CounterStyle {
    const baseStyle = this._store.get(this.#baseName);
    const visited = new Set<CounterStyle>();
    let style = baseStyle;
    while (style instanceof Extends && !visited.has(style)) {
      if (style === this) {
        return getDecimal(this._store);
      }
      visited.add(style);
      style = this._store.get(style.#baseName);
    }
    return baseStyle ?? getDecimal(this._store);
  }

  protected override _getNegative(): Negative | null {
    return (
      super._getNegative() ??
      CounterStyle._getNegativeFrom(this.#getBaseStyle())
    );
  }

  protected override _getPrefix(): string | null {
    return (
      super._getPrefix() ?? CounterStyle._getPrefixFrom(this.#getBaseStyle())
    );
  }

  protected override _getSuffix(): string | null {
    return (
      super._getSuffix() ?? CounterStyle._getSuffixFrom(this.#getBaseStyle())
    );
  }

  protected override _getAutoRange(): Range {
    return CounterStyle._getAutoRangeFrom(this.#getBaseStyle());
  }
  protected override _getRange(): Range | null {
    return (
      super._getRange() ?? CounterStyle._getRangeFrom(this.#getBaseStyle())
    );
  }

  protected override _getPad(): Pad | null {
    return super._getPad() ?? CounterStyle._getPadFrom(this.#getBaseStyle());
  }

  protected override _getFallback(): CounterStyle | null {
    return (
      super._getFallback() ??
      CounterStyle._getFallbackFrom(this.#getBaseStyle())
    );
  }

  protected override _usesNegativeSign(value: number): boolean {
    return CounterStyle._useNegativeSignFrom(this.#getBaseStyle(), value);
  }

  protected override _generateInitialRepresentation(
    value: number,
  ): string | null {
    return CounterStyle._generateInitialRepresentationFrom(
      this.#getBaseStyle(),
      value,
    );
  }
}

type CjkLonghandSetting = Readonly<{
  chars: Readonly<{
    digits: readonly [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    markers: readonly [string, string, string, string];
    groupMarkers: readonly [string, string, string, string];
    informal: boolean;
    korean?: boolean;
  }>;
  descriptors: CssCascade.ElementStyle;
}>;

function createCjkLonghandDescriptors(
  negative: string,
  suffix = "\u3001",
): CssCascade.ElementStyle {
  return {
    suffix: new CssCascade.CascadeValue(new Css.Str(suffix), 0),
    fallback: new CssCascade.CascadeValue(Css.getName("cjk-decimal"), 0),
    negative: new CssCascade.CascadeValue(new Css.Str(negative), 0),
  };
}

const KOREAN_NEGATIVE = "\uB9C8\uC774\uB108\uC2A4 ";

/**
 * @see https://drafts.csswg.org/css-counter-styles-3/#limited-chinese
 * @see https://drafts.csswg.org/css-counter-styles-3/#limited-korean
 * @see https://drafts.csswg.org/css-counter-styles-3/#extended-range-optional
 */
class CjkLonghand extends CounterStyle {
  static readonly #SIMP_CHINESE_INFORMAL_CHARS = {
    digits: [
      "\u96F6",
      "\u4E00",
      "\u4E8C",
      "\u4E09",
      "\u56DB",
      "\u4E94",
      "\u516D",
      "\u4E03",
      "\u516B",
      "\u4E5D",
    ],
    markers: ["", "\u5341", "\u767E", "\u5343"],
    groupMarkers: ["", "\u4E07", "\u4EBF", "\u4E07\u4EBF"],
    informal: true,
  } as const;
  static readonly #SIMP_CHINESE_FORMAL_CHARS = {
    digits: [
      "\u96F6",
      "\u58F9",
      "\u8D30",
      "\u53C1",
      "\u8086",
      "\u4F0D",
      "\u9646",
      "\u67D2",
      "\u634C",
      "\u7396",
    ],
    markers: ["", "\u62FE", "\u4F70", "\u4EDF"],
    groupMarkers: ["", "\u4E07", "\u4EBF", "\u4E07\u4EBF"],
    informal: false,
  } as const;
  static readonly #TRAD_CHINESE_INFORMAL_CHARS = {
    digits: [
      "\u96F6",
      "\u4E00",
      "\u4E8C",
      "\u4E09",
      "\u56DB",
      "\u4E94",
      "\u516D",
      "\u4E03",
      "\u516B",
      "\u4E5D",
    ],
    markers: ["", "\u5341", "\u767E", "\u5343"],
    groupMarkers: ["", "\u842C", "\u5104", "\u5146"],
    informal: true,
  } as const;
  static readonly #TRAD_CHINESE_FORMAL_CHARS = {
    digits: [
      "\u96F6",
      "\u58F9",
      "\u8CB3",
      "\u53C3",
      "\u8086",
      "\u4F0D",
      "\u9678",
      "\u67D2",
      "\u634C",
      "\u7396",
    ],
    markers: ["", "\u62FE", "\u4F70", "\u4EDF"],
    groupMarkers: ["", "\u842C", "\u5104", "\u5146"],
    informal: false,
  } as const;
  static readonly #KOREAN_HANGUL_FORMAL_CHARS = {
    digits: [
      "\uC601",
      "\uC77C",
      "\uC774",
      "\uC0BC",
      "\uC0AC",
      "\uC624",
      "\uC721",
      "\uCE60",
      "\uD314",
      "\uAD6C",
    ],
    markers: ["", "\uC2ED", "\uBC31", "\uCC9C"],
    groupMarkers: ["", "\uB9CC", "\uC5B5", "\uC870"],
    informal: false,
    korean: true,
  } as const;
  static readonly #KOREAN_HANJA_INFORMAL_CHARS = {
    digits: [
      "\u96F6",
      "\u4E00",
      "\u4E8C",
      "\u4E09",
      "\u56DB",
      "\u4E94",
      "\u516D",
      "\u4E03",
      "\u516B",
      "\u4E5D",
    ],
    markers: ["", "\u5341", "\u767E", "\u5343"],
    groupMarkers: ["", "\u842C", "\u5104", "\u5146"],
    informal: true,
    korean: true,
  } as const;
  static readonly #KOREAN_HANJA_FORMAL_CHARS = {
    digits: [
      "\u96F6",
      "\u58F9",
      "\u8CB3",
      "\u53C3",
      "\u56DB",
      "\u4E94",
      "\u516D",
      "\u4E03",
      "\u516B",
      "\u4E5D",
    ],
    markers: ["", "\u62FE", "\u767E", "\u4EDF"],
    groupMarkers: ["", "\u842C", "\u5104", "\u5146"],
    informal: false,
    korean: true,
  } as const;
  static readonly NAMES: ReadonlySet<(typeof cjkLonghandNameList)[number]> =
    new Set(cjkLonghandNameList);
  static #SETTINGS: ReadonlyMap<
    SetElement<typeof CjkLonghand.NAMES>,
    CjkLonghandSetting
  > | null = null;
  static #getSettings(): ReadonlyMap<
    SetElement<typeof CjkLonghand.NAMES>,
    CjkLonghandSetting
  > {
    return (CjkLonghand.#SETTINGS ??= new Map([
      [
        "simp-chinese-informal",
        {
          chars: CjkLonghand.#SIMP_CHINESE_INFORMAL_CHARS,
          descriptors: createCjkLonghandDescriptors("\u8D1F"),
        },
      ],
      [
        "simp-chinese-formal",
        {
          chars: CjkLonghand.#SIMP_CHINESE_FORMAL_CHARS,
          descriptors: createCjkLonghandDescriptors("\u8D1F"),
        },
      ],
      [
        "trad-chinese-informal",
        {
          chars: CjkLonghand.#TRAD_CHINESE_INFORMAL_CHARS,
          descriptors: createCjkLonghandDescriptors("\u8CA0"),
        },
      ],
      [
        "trad-chinese-formal",
        {
          chars: CjkLonghand.#TRAD_CHINESE_FORMAL_CHARS,
          descriptors: createCjkLonghandDescriptors("\u8CA0"),
        },
      ],
      [
        "cjk-ideographic",
        {
          chars: CjkLonghand.#TRAD_CHINESE_INFORMAL_CHARS,
          descriptors: createCjkLonghandDescriptors("\u8CA0"),
        },
      ],
      [
        "korean-hangul-formal",
        {
          chars: CjkLonghand.#KOREAN_HANGUL_FORMAL_CHARS,
          descriptors: createCjkLonghandDescriptors(KOREAN_NEGATIVE, ", "),
        },
      ],
      [
        "korean-hanja-informal",
        {
          chars: CjkLonghand.#KOREAN_HANJA_INFORMAL_CHARS,
          descriptors: createCjkLonghandDescriptors(KOREAN_NEGATIVE, ", "),
        },
      ],
      [
        "korean-hanja-formal",
        {
          chars: CjkLonghand.#KOREAN_HANJA_FORMAL_CHARS,
          descriptors: createCjkLonghandDescriptors(KOREAN_NEGATIVE, ", "),
        },
      ],
    ]));
  }

  #chars: CjkLonghandSetting["chars"];

  constructor(
    store: CounterStyleStoreMap,
    name: SetElement<typeof CjkLonghand.NAMES>,
  ) {
    const { chars, descriptors } = CjkLonghand.#getSettings().get(name)!;
    super(store, descriptors);
    this.#chars = chars;
  }

  protected override _getAutoRange(): Range {
    return [{ lower: -Infinity, upper: Infinity }];
  }

  protected override _usesNegativeSign(value: number): boolean {
    return value < 0;
  }

  protected override _generateInitialRepresentation(
    value: number,
  ): string | null {
    // Defined for less than 10^16. The fallback style is used for the others.
    if (value >= 1e16) {
      return null;
    }

    const { digits, markers, groupMarkers, informal, korean } = this.#chars;
    if (value === 0) {
      return digits[0];
    }

    let result = "";
    let pendingZero = false;
    // Groups of four digits, from the most significant one
    const groups = String(value).padStart(16, "0").match(/\d{4}/g)!;
    groups.forEach((group, i) => {
      // The Korean styles separate the groups with a space
      if (korean && result !== "" && group !== "0000") {
        result += " ";
      }
      for (let j = 0; j < 4; j++) {
        const digit = Number(group[j]);
        if (digit === 0) {
          // The Korean styles drop all zeros
          pendingZero = !korean && result !== "";
          continue;
        }
        // Collapse consecutive zeros, also across groups, into one
        if (pendingZero) {
          result += digits[0];
          pendingZero = false;
        }
        // Remove some ones (leave the marker) in the informal styles. Chinese:
        // the tens digit of a group with a value of 10-19. Korean: a one
        // before a digit marker, and a ten-thousands group with a value of 1.
        const dropOne =
          informal &&
          (korean
            ? digit === 1 && (j < 3 || (i === 2 && group === "0001"))
            : j === 2 && group.startsWith("001"));
        if (!dropOne) {
          result += digits[digit];
        }
        result += markers[3 - j];
      }
      if (group !== "0000") {
        // Drop the trailing zeros of the group
        pendingZero = false;
        result += groupMarkers[3 - i];
      }
    });

    return result;
  }
}

/**
 * @see https://drafts.csswg.org/css-counter-styles-3/#ethiopic-numeric-counter-style
 */
class EthiopicNumeric extends CounterStyle {
  static #DESCRIPTORS: CssCascade.ElementStyle | null = null;
  static #getDescriptors(): CssCascade.ElementStyle {
    return (EthiopicNumeric.#DESCRIPTORS ??= {
      range: new CssCascade.CascadeValue(
        new Css.SpaceList([new Css.Int(1), Css.getName("infinite")]),
        0,
      ),
      suffix: new CssCascade.CascadeValue(new Css.Str("/ "), 0),
    });
  }

  static readonly #TENS = [
    "", // 0
    "\u1372", // 10
    "\u1373", // 20
    "\u1374", // 30
    "\u1375", // 40
    "\u1376", // 50
    "\u1377", // 60
    "\u1378", // 70
    "\u1379", // 80
    "\u137A", // 90
  ] as const;

  static readonly #UNITS = [
    "", // 0
    "\u1369", // 1
    "\u136A", // 2
    "\u136B", // 3
    "\u136C", // 4
    "\u136D", // 5
    "\u136E", // 6
    "\u136F", // 7
    "\u1370", // 8
    "\u1371", // 9
  ] as const;

  static readonly #HUNDRED = "\u137B"; // U+137B (odd index separator / 100)
  static readonly #TEN_THOUSAND = "\u137C"; // U+137C (even index separator / 10000)

  constructor(store: CounterStyleStoreMap) {
    super(store, EthiopicNumeric.#getDescriptors());
  }

  protected override _getAutoRange(): Range {
    return [{ lower: 1, upper: Infinity }];
  }

  protected override _usesNegativeSign(_: number): boolean {
    // > The ethiopic-numeric counter style is defined for all positive non-zero numbers.
    return false;
  }

  protected override _generateInitialRepresentation(
    value: number,
  ): string | null {
    // > The ethiopic-numeric counter style is defined for all positive non-zero numbers.
    if (value < 1) {
      return null;
    }

    // Step 1: If the number is 1, return U+1369
    if (value === 1) {
      return EthiopicNumeric.#UNITS[1];
    }

    // Step 2: Split the number into groups of two digits, starting with the least significant
    const groups: number[] = [];
    let remaining = value;
    while (remaining > 0) {
      groups.push(remaining % 100);
      remaining = Math.floor(remaining / 100);
    }

    // groups[0] is least significant, groups[length-1] is most significant
    const numGroups = groups.length;

    // Build output from most significant to least significant
    let result = "";
    for (let i = numGroups - 1; i >= 0; i--) {
      const groupValue = groups[i];
      const isOddIndex = i % 2 === 1;
      const isMostSignificant = i === numGroups - 1;

      // Step 4: Determine if digits should be removed
      // - If the group has the value zero
      // - If the group is the most significant one and has the value 1
      // - If the group has an odd index and has the value 1
      const removeDigits =
        groupValue === 0 ||
        (isMostSignificant && groupValue === 1) ||
        (isOddIndex && groupValue === 1);

      // Step 5: For each remaining digit, substitute the relevant ethiopic character
      if (!removeDigits) {
        const tens = Math.floor(groupValue / 10);
        const units = groupValue % 10;
        result += EthiopicNumeric.#TENS[tens] + EthiopicNumeric.#UNITS[units];
      }

      // Step 6 & 7: Append separators
      if (isOddIndex) {
        // Step 6: For odd index groups, except those with original value 0, append U+137B
        if (groupValue !== 0) {
          result += EthiopicNumeric.#HUNDRED;
        }
      } else {
        // Step 7: For even index groups, except group 0, append U+137C
        if (i !== 0) {
          result += EthiopicNumeric.#TEN_THOUSAND;
        }
      }
    }

    return result;
  }
}

/**
 * Where a `@counter-style` rule sits in the cascade, and the condition of the
 * conditional rules around it
 */
type CounterStyleRule = CssCascade.CascadePriority & {
  readonly condition: Exprs.Val | null;
};

export class CounterStyleStore {
  #store: CounterStyleStoreMap;

  /** The `@counter-style` rules */
  readonly #rules: (CounterStyleRule & {
    name: string;
    counterStyle: CounterStyle;
  })[] = [];

  /** The styles that do not come from `@counter-style` rules */
  readonly #predefined: CounterStyleStoreMap;

  constructor() {
    this.#store = new Map();

    this.#store.set("none", CounterStyle.createNone(this.#store));

    // non-overridable counter-style names
    // https://drafts.csswg.org/css-counter-styles/#non-overridable-counter-style-names
    this.#store.set("decimal", CounterStyle.createDecimal(this.#store));
    this.#store.set("disc", CounterStyle.createDisc(this.#store));
    this.#store.set("square", CounterStyle.createSquare(this.#store));
    this.#store.set("circle", CounterStyle.createCircle(this.#store));
    this.#store.set(
      "disclosure-open",
      CounterStyle.createDisclosureOpen(this.#store),
    );
    this.#store.set(
      "disclosure-closed",
      CounterStyle.createDisclosureClosed(this.#store),
    );

    // Chinese longhand styles
    // https://drafts.csswg.org/css-counter-styles/#limited-chinese
    for (const name of CounterStyle.CJK_LONGHAND_NAMES) {
      this.#store.set(name, CounterStyle.createCjkLonghand(this.#store, name));
    }

    // Ethiopic numeric counter style
    // https://drafts.csswg.org/css-counter-styles/#ethiopic-numeric-counter-style
    this.#store.set(
      "ethiopic-numeric",
      CounterStyle.createEthiopicNumeric(this.#store),
    );

    this.#predefined = new Map(this.#store);
  }

  /**
   * Add a `@counter-style` rule. It has no effect until `applyConditions()` is
   * called.
   */
  define(
    name: string,
    descriptors: CssCascade.ElementStyle,
    rule: CounterStyleRule,
  ): CounterStyle | null {
    name = normalizeName(name);
    if (!validateNameForDefinition(name) || !hasRequiredSymbols(descriptors)) {
      return null;
    }
    const counterStyle = CounterStyle.create(this.#store, descriptors);
    this.#rules.push({ ...rule, name, counterStyle });
    return counterStyle;
  }

  /**
   * Select the winning `@counter-style` rule of each name: the last one in the
   * order of the cascade (css-cascade-5 §6.4), without the rules in conditional
   * rules whose condition is false. (Issue #2970)
   */
  applyConditions(context: Exprs.Context): void {
    for (const { name } of this.#rules) {
      const predefined = this.#predefined.get(name);
      if (predefined) {
        this.#store.set(name, predefined);
      } else {
        this.#store.delete(name);
      }
    }
    const rules = this.#rules
      .filter(
        ({ condition }) =>
          !condition || CssCascade.isConditionMet(condition, context),
      )
      .sort(CssCascade.comparePriority);
    for (const { name, counterStyle } of rules) {
      this.#store.set(name, counterStyle);
    }
  }

  /**
   * Get the name to format a counter with from the last argument of counter()
   * and similar functions. The anonymous counter style of symbols() is defined
   * under its serialization, which no identifier in a style sheet equals in
   * practice. (Issue #2662)
   * @see https://drafts.csswg.org/css-counter-styles/#symbols-function
   */
  getStyleName(value: Css.Val | undefined): string {
    if (!value) {
      return "decimal";
    }
    if (!(value instanceof Css.Func) || !/^symbols$/i.test(value.name)) {
      return value.stringValue();
    }
    const name = value.toString();
    if (!this.#store.has(name)) {
      const symbols = value.values.flatMap((val) =>
        val instanceof Css.SpaceList ? val.values : [val],
      );
      const system =
        symbols[0] instanceof Css.Ident
          ? Css.getName((symbols.shift() as Css.Ident).name.toLowerCase())
          : Css.getName("symbolic");
      const descriptors = {
        system: new CssCascade.CascadeValue(system, 0),
        symbols: new CssCascade.CascadeValue(new Css.SpaceList(symbols), 0),
        suffix: new CssCascade.CascadeValue(new Css.Str(" "), 0),
      };
      if (!hasRequiredSymbols(descriptors)) {
        return "decimal";
      }
      this.#store.set(name, CounterStyle.create(this.#store, descriptors));
    }
    return name;
  }

  getStyle(name: string): CounterStyle | null {
    return this.#store.get(normalizeName(name)) ?? null;
  }

  /**
   * Format a counter value using the specified counter style.
   * @see https://drafts.csswg.org/css-counter-styles/
   */
  format(name: string, value: number): string {
    return (this.getStyle(name) ?? getDecimal(this.#store)).format(value);
  }

  /**
   * Format a counter value with prefix and suffix for use in ::marker.
   * Not yet in use, but will be used in the future. #732
   * @see https://drafts.csswg.org/css-counter-styles/
   */
  formatMarker(name: string, value: number): string {
    return (this.getStyle(name) ?? getDecimal(this.#store)).formatMarker(value);
  }
}
