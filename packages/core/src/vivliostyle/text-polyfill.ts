/**
 * Copyright 2021 Vivliostyle Foundation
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
 *
 * @fileoverview TextPolyfill - CSS text-spacing and hanging-punctuation support.
 */
import * as Asserts from "./asserts";
import * as Base from "./base";
import * as Break from "./break";
import * as Css from "./css";
import * as Display from "./display";
import * as LayoutHelper from "./layout-helper";
import * as NativeTextSpacing from "./native-text-spacing";
import * as Plugin from "./plugin";
import * as PseudoElement from "./pseudo-element";
import * as RangeClientRects from "./range-client-rects";
import * as TextCombineUpright from "./text-combine-upright";
import * as TextTransform from "./text-transform";
import * as Vtree from "./vtree";

type PropertyValue = string | number | Css.Val | undefined;

/**
 * Get the CSS value of the property value with the keywords in lowercase.
 * The keywords keep their case when substituted by `var()`.
 */
function keywordsFromPropertyValue(
  value: PropertyValue,
  defaultValue: Css.Ident,
): Css.Val {
  const lowerCase = (val: Css.Val): Css.Val =>
    val instanceof Css.Ident
      ? Css.getName(val.name.toLowerCase())
      : val instanceof Css.SpaceList
        ? new Css.SpaceList(val.values.map(lowerCase))
        : val;
  return value instanceof Css.Val
    ? lowerCase(value)
    : typeof value === "string"
      ? Css.getName(value.toLowerCase())
      : defaultValue;
}

type HangingPunctuation = {
  first: boolean;
  forceEnd: boolean; // force-end
  allowEnd: boolean; // allow-end
  last: boolean;
};

const HANGING_PUNCTUATION_NONE: HangingPunctuation = {
  first: false,
  forceEnd: false,
  allowEnd: false,
  last: false,
};

function hangingPunctuationFromPropertyValue(
  value: PropertyValue,
): HangingPunctuation {
  const cssval = keywordsFromPropertyValue(value, Css.ident.none);

  if (cssval === Css.ident.none) {
    return HANGING_PUNCTUATION_NONE;
  }
  const values = cssval instanceof Css.SpaceList ? cssval.values : [cssval];
  const hangingPunctuation: HangingPunctuation = Object.create(
    HANGING_PUNCTUATION_NONE,
  );

  for (const val of values) {
    if (val instanceof Css.Ident) {
      switch (val.name) {
        case "first":
          hangingPunctuation.first = true;
          break;
        case "force-end":
          hangingPunctuation.forceEnd = true;
          hangingPunctuation.allowEnd = false;
          break;
        case "allow-end":
          hangingPunctuation.forceEnd = false;
          hangingPunctuation.allowEnd = true;
          break;
        case "last":
          hangingPunctuation.last = true;
          break;
      }
    }
  }
  return hangingPunctuation;
}

function isHangingPunctuationNone(
  hangingPunctuation: HangingPunctuation,
): boolean {
  return (
    !hangingPunctuation.first &&
    !hangingPunctuation.last &&
    !hangingPunctuation.forceEnd &&
    !hangingPunctuation.allowEnd
  );
}

type SpacingTrim = {
  trimStart: boolean; // trim-start
  spaceFirst: boolean; // space-first
  trimEnd: boolean; // trim-end
  allowEnd: boolean; // allow-end
  trimAdjacent: boolean; // trim-adjacent
  trimAll: boolean; // trim-all
};

/**
 * text-spacing-trim: space-all
 * space-all = space-start space-end space-adjacent
 */
const SPACING_TRIM_NONE: SpacingTrim = {
  trimStart: false,
  spaceFirst: false,
  trimEnd: false,
  allowEnd: false,
  trimAdjacent: false,
  trimAll: false,
};

/**
 * text-spacing-trim: normal
 * normal = space-start allow-end trim-adjacent
 */
const SPACING_TRIM_NORMAL: SpacingTrim = {
  trimStart: false,
  spaceFirst: false,
  trimEnd: false,
  allowEnd: true,
  trimAdjacent: true,
  trimAll: false,
};

/**
 * text-spacing-trim: trim-both
 * trim-both = trim-start trim-end trim-adjacent
 *
 * NOTE: Values `trim-auto` (deprecated) and `auto` are treated as `trim-both`.
 */
const SPACING_TRIM_BOTH: SpacingTrim = {
  trimStart: true,
  spaceFirst: false,
  trimEnd: true,
  allowEnd: false,
  trimAdjacent: true,
  trimAll: false,
};

/**
 * text-spacing-trim: trim-all
 *
 * Fullwidth opening, closing and middle dot punctuation is set half-width
 * regardless of its position in the line and adjacent characters. The other
 * flags are set as for `trim-both`, which applies where the polyfill does not
 * trim the punctuation (e.g., with hanging-punctuation).
 */
const SPACING_TRIM_ALL: SpacingTrim = {
  ...SPACING_TRIM_BOTH,
  trimAll: true,
};

function spacingTrimFromPropertyValue(value: PropertyValue): SpacingTrim {
  const cssval = keywordsFromPropertyValue(value, Css.ident.normal);

  if (cssval === Css.ident.normal) {
    return SPACING_TRIM_NORMAL;
  }
  if (cssval === Css.ident.auto) {
    return SPACING_TRIM_BOTH;
  }
  const values = cssval instanceof Css.SpaceList ? cssval.values : [cssval];
  const textSpacing: SpacingTrim = Object.create(SPACING_TRIM_NORMAL);

  for (const val of values) {
    if (val instanceof Css.Ident) {
      switch (val.name) {
        case "trim-both":
        case "trim-auto":
          return SPACING_TRIM_BOTH;
        case "trim-all":
          return SPACING_TRIM_ALL;
        case "space-all":
          return SPACING_TRIM_NONE;
        case "trim-start":
          textSpacing.trimStart = true;
          textSpacing.spaceFirst = false;
          break;
        case "space-start":
          textSpacing.trimStart = false;
          textSpacing.spaceFirst = false;
          break;
        case "space-first":
          textSpacing.trimStart = false;
          textSpacing.spaceFirst = true;
          break;
        case "trim-end":
          textSpacing.trimEnd = true;
          textSpacing.allowEnd = false;
          break;
        case "space-end":
          textSpacing.trimEnd = false;
          textSpacing.allowEnd = false;
          break;
        case "allow-end":
          textSpacing.trimEnd = false;
          textSpacing.allowEnd = true;
          break;
        case "trim-adjacent":
          textSpacing.trimAdjacent = true;
          break;
        case "space-adjacent":
          textSpacing.trimAdjacent = false;
          break;
      }
    }
  }

  return textSpacing;
}

type Autospace = {
  ideographAlpha: boolean;
  ideographNumeric: boolean;
  // TODO: add support for:
  //   punctuation: boolean;
  //   replace: boolean;
};

/**
 * text-autospace: no-autospace (none)
 */
const AUTOSPACE_NONE: Autospace = {
  ideographAlpha: false,
  ideographNumeric: false,
};

/**
 * text-autospace: normal
 */
const AUTOSPACE_NORMAL: Autospace = {
  ideographAlpha: true,
  ideographNumeric: true,
};

function autospaceFromPropertyValue(value: PropertyValue): Autospace {
  const cssval = keywordsFromPropertyValue(value, Css.ident.normal);

  if (cssval === Css.ident.normal || cssval === Css.ident.auto) {
    return AUTOSPACE_NORMAL;
  }
  if (cssval === Css.ident.none) {
    return AUTOSPACE_NONE;
  }

  const values = cssval instanceof Css.SpaceList ? cssval.values : [cssval];
  const autospace: Autospace = Object.create(AUTOSPACE_NONE);

  for (const val of values) {
    if (val instanceof Css.Ident) {
      switch (val.name) {
        case "no-autospace":
          return AUTOSPACE_NONE;
        case "ideograph-alpha":
          autospace.ideographAlpha = true;
          break;
        case "ideograph-numeric":
          autospace.ideographNumeric = true;
          break;
      }
    }
  }

  return autospace;
}

function autospaceToCSS(autospace: Autospace): string {
  return autospace.ideographAlpha
    ? autospace.ideographNumeric
      ? "normal"
      : "ideograph-alpha"
    : autospace.ideographNumeric
      ? "ideograph-numeric"
      : "no-autospace";
}

function isSpacingTrimNone(spacingTrim: SpacingTrim): boolean {
  return (
    !spacingTrim.trimStart &&
    !spacingTrim.spaceFirst &&
    !spacingTrim.trimEnd &&
    !spacingTrim.allowEnd &&
    !spacingTrim.trimAdjacent
  );
}

/**
 * Get the text-spacing-trim value that browsers may support natively for the
 * spacing trim, or null if there is no such value.
 */
function spacingTrimToNativeCSS(spacingTrim: SpacingTrim): string | null {
  if (isSpacingTrimNone(spacingTrim)) {
    return "space-all";
  }
  // `trim-all` is not supported by browsers (Issue #2214)
  if (spacingTrim.trimAll) {
    return null;
  }
  // `trim-end` is processed by the polyfill (see processTextSpacing())
  if (
    (spacingTrim.allowEnd || spacingTrim.trimEnd) &&
    spacingTrim.trimAdjacent
  ) {
    return spacingTrim.trimStart
      ? "trim-start"
      : spacingTrim.spaceFirst
        ? "space-first"
        : "normal";
  }
  return null;
}

function isTextSpacingNone(
  autospace: Autospace,
  spacingTrim: SpacingTrim,
): boolean {
  return (
    !autospace.ideographAlpha &&
    !autospace.ideographNumeric &&
    isSpacingTrimNone(spacingTrim)
  );
}

/**
 * Check if the element with the display value lets its content participate in
 * the inline formatting context of its parent: it generates no box or an
 * inline box that is not atomic. The text inside and outside an atomic inline,
 * such as an inline-block, does not adjoin (CSS Text 4 § 8.4.1).
 */
function sharesInlineFormattingContext(display: string): boolean {
  if (display === "contents" || display.startsWith("ruby")) {
    return true;
  }
  // An inline box or a ruby container with two or more keywords, e.g.,
  // "inline list-item" and "inline ruby", which are kept as specified if the
  // browser supports them
  const keywords = display.split(" ");
  return (
    keywords.includes("inline") &&
    keywords.every((keyword) => /^(inline|flow|ruby|list-item)$/.test(keyword))
  );
}

/**
 * Check if the display value generates an atomic inline, such as an
 * inline-block.
 */
function isAtomicInline(display: string | null): boolean {
  return (
    !!display &&
    Display.isInlineLevel(display) &&
    !sharesInlineFormattingContext(display)
  );
}

/**
 * Find the block container establishing the inline formatting context that
 * the node participates in.
 */
function findBlockContainer(node: Node): HTMLElement | null {
  const window = node.ownerDocument?.defaultView;
  if (!window) {
    return null;
  }
  for (let elem = node.parentElement; elem; elem = elem.parentElement) {
    if (elem.hasAttribute("data-vivliostyle-column")) {
      return elem;
    }
    const { display } = window.getComputedStyle(elem);
    if (!sharesInlineFormattingContext(display)) {
      return elem;
    }
  }
  return null;
}

/**
 * Get the direction of the punctuation text node, or null if it differs from
 * the direction of its block container.
 *
 * Text spacing and hanging punctuation are designed for CJK typesetting.
 * Right-to-left and bidirectional text is supported only to the extent that
 * the punctuation does not overlap other text: it is assumed to be laid out
 * in the direction of its block container, so it is not processed where its
 * own direction differs (e.g., in an element with `dir="rtl"` in
 * left-to-right text), since it may not face the edge of the line there.
 */
function getTextDirection(textNode: Text): "ltr" | "rtl" | null {
  const window = textNode.ownerDocument.defaultView;
  const { direction } = window.getComputedStyle(textNode.parentElement);
  const block = findBlockContainer(textNode);
  if (block && window.getComputedStyle(block).direction !== direction) {
    return null;
  }
  return direction === "rtl" ? "rtl" : "ltr";
}

/**
 * Check if the punctuation text node is laid out on the line-end side of the
 * preceding in-flow character, or the character is not on the same line.
 * In bidi text, a closing bracket paired with an opening bracket in a run of
 * the opposite direction is laid out on the other side, where hanging would
 * make it overlap the preceding text. Characters displaced from the line
 * (e.g., by vertical-align) are skipped.
 */
function isAfterPrecedingCharacter(
  textNode: Text,
  rtl: boolean,
  vertical: boolean,
): boolean {
  const document = textNode.ownerDocument;
  const window = document.defaultView;
  const rect = RangeClientRects.getClientRectsOfNode(textNode)[0];
  const block = findBlockContainer(textNode);
  if (!rect || !block) {
    return true;
  }
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  walker.currentNode = textNode;
  for (let node = walker.previousNode(); node; node = walker.previousNode()) {
    const match = node.textContent.match(/\S\s*$/u);
    if (!match) {
      continue;
    }
    let skip = false;
    for (
      let e = node.parentElement;
      e && e !== block && !e.contains(textNode);
      e = e.parentElement
    ) {
      const style = window.getComputedStyle(e);
      const hasRelativeOffset =
        style.position === "relative" &&
        [style.top, style.right, style.bottom, style.left].some(
          (value) =>
            value !== "auto" &&
            (!Number.isFinite(Number.parseFloat(value)) ||
              Number.parseFloat(value) !== 0),
        );
      if (
        (style.position !== "static" &&
          (style.position !== "relative" || hasRelativeOffset)) ||
        style.float !== "none" ||
        (style.verticalAlign !== "baseline" &&
          parseFloat(style.verticalAlign) !== 0) ||
        style.display === "ruby-text"
      ) {
        skip = true;
        break;
      }
    }
    if (skip) {
      continue;
    }
    const prevRect = RangeClientRects.getClientRectsBetween(
      RangeClientRects.at(node, match.index),
      RangeClientRects.at(node, match.index + match[0].trimEnd().length),
    )[0];
    if (!prevRect) {
      continue;
    }
    const center = (r: DOMRect, x: boolean) =>
      x ? r.left + r.width / 2 : r.top + r.height / 2;
    if (
      Math.abs(center(prevRect, vertical) - center(rect, vertical)) >
      (vertical ? rect.width : rect.height) / 2
    ) {
      // Not on the same line
      return true;
    }
    // For sideways-lr, the inline direction of ltr is bottom-to-top
    const reversed =
      rtl !==
      (window.getComputedStyle(textNode.parentElement).writingMode ===
        "sideways-lr");
    return center(rect, !vertical) > center(prevRect, !vertical) !== reversed;
  }
  return true;
}

/**
 * Check if any inline ancestor of the punctuation text node, up to its block
 * container, has non-zero border or padding on the side facing the
 * line-start (or line-end) edge. Such border or padding between the
 * punctuation and the edge of the line prevents hanging-punctuation `first`
 * (or `last`). (Issue #2194)
 */
function hasInlineBorderOrPaddingAtEdge(
  textNode: Text,
  edge: "start" | "end",
  rtl: boolean,
  vertical: boolean,
): boolean {
  const window = textNode.ownerDocument?.defaultView;
  if (!window) {
    return false;
  }
  // For sideways-lr, the inline-start is the bottom side
  const reversed =
    rtl !==
    (window.getComputedStyle(textNode.parentElement).writingMode ===
      "sideways-lr");
  const side = vertical
    ? reversed === (edge === "start")
      ? "bottom"
      : "top"
    : reversed === (edge === "start")
      ? "right"
      : "left";
  for (let elem = textNode.parentElement; elem; elem = elem.parentElement) {
    if (elem.hasAttribute("data-vivliostyle-column")) {
      break;
    }
    const style = window.getComputedStyle(elem);
    const { display } = style;
    if (display === "contents") {
      continue;
    }
    if (display !== "inline" && !display.startsWith("ruby")) {
      break;
    }
    if (
      parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0 ||
      parseFloat(style.getPropertyValue(`padding-${side}`)) > 0
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Force the block to be laid out from scratch.
 *
 * After the `viv-ts-*` elements are inserted or the text nodes are split, the
 * browser may reuse cached shaping results and break lines differently than
 * it does on a fresh layout, so measuring the block as-is would paginate
 * against a layout that changes later. (Issue #2142)
 */
function reshapeBlockContainer(element: HTMLElement): void {
  const savedFontKerning = element.style.fontKerning;
  const { fontKerning } =
    element.ownerDocument.defaultView.getComputedStyle(element);
  element.style.fontKerning = fontKerning === "none" ? "normal" : "none";
  element.offsetHeight; // force layout so that restoring the value re-shapes
  element.style.fontKerning = savedFontKerning;
}

const CHROMIUM_VO_TR_FALLBACK_PATTERN = /^[‘’“”〰﹙﹚﹛﹜﹝﹞〚〛]\p{M}*$/u;
const CHROMIUM_VO_TR_FALLBACK_OPEN_PATTERN = /^[‘“﹙﹛﹝〚]\p{M}*$/u;

function isChromiumVoTrFallback(text: string, vertical: boolean): boolean {
  return (
    Base.browserType === "chromium" &&
    vertical &&
    CHROMIUM_VO_TR_FALLBACK_PATTERN.test(text)
  );
}

function getChromiumVoTrFallbackTagName(
  text: string,
): "viv-ts-open" | "viv-ts-close" {
  // Reuse the existing open/close wrapper tags only to isolate the character.
  // Fallback-only nodes return before text-spacing/hanging classes are assigned,
  // so this tag choice does not change spacing behavior.
  return CHROMIUM_VO_TR_FALLBACK_OPEN_PATTERN.test(text)
    ? "viv-ts-open"
    : "viv-ts-close";
}

/**
 * Text spacing of the text in an element.
 *
 * The browser's native text-autospace and text-spacing-trim are used if
 * available (Issue #2151), and the polyfill processes the rest. The text is
 * split into separate text nodes only where the polyfill needs character
 * boundaries (Issue #1562).
 */
type Spacing = {
  autospace: Autospace;
  // The native text-autospace is used. The polyfill only inserts the spacing
  // at element boundaries where the native one does not (see
  // processTextSpacing()).
  nativeAutospace: boolean;
  spacingTrim: SpacingTrim;
  nativeTrimValue: string | null;
  // The native text-spacing-trim is used. The polyfill only processes the
  // punctuation that the browser does not set half-width at the end of a
  // line, the opening punctuation at the start of a continued block for
  // `space-first`, and the punctuation that may hang.
  nativeTrim: boolean;
  hangingPunctuation: HangingPunctuation;
  chromiumVoTrFallback: boolean;
  // The normalized language of the text (see NativeTextSpacing.normalizeLang())
  lang: string | null;
};

function isSpacingNone(spacing: Spacing): boolean {
  return (
    isHangingPunctuationNone(spacing.hangingPunctuation) &&
    isTextSpacingNone(spacing.autospace, spacing.spacingTrim)
  );
}

const CHROMIUM_VO_TR_FALLBACK_CHAR_PATTERN = /[‘’“”\u3030﹙﹚﹛﹜﹝﹞〚〛]/u;

/**
 * Resolve the text spacing of the text in the element, and set the native
 * text-autospace on the element. The native text-spacing-trim is set by
 * setNativeTrim().
 */
function resolveSpacing(
  element: HTMLElement,
  autospaceVal: PropertyValue,
  spacingTrimVal: PropertyValue,
  hangingPunctuationVal: PropertyValue,
  lang: string | null,
  vertical: boolean,
): Spacing {
  const autospace = autospaceFromPropertyValue(autospaceVal);
  const spacingTrim = spacingTrimFromPropertyValue(spacingTrimVal);
  const hangingPunctuation = hangingPunctuationFromPropertyValue(
    hangingPunctuationVal,
  );
  const chromiumVoTrFallback =
    Base.browserType === "chromium" &&
    vertical &&
    CHROMIUM_VO_TR_FALLBACK_CHAR_PATTERN.test(element.textContent) &&
    !(
      isHangingPunctuationNone(hangingPunctuation) &&
      isTextSpacingNone(autospace, spacingTrim)
    );
  const autospaceValue = autospaceToCSS(autospace);
  const nativeAutospace = NativeTextSpacing.supportsAutospace(
    element.ownerDocument,
    autospaceValue,
    vertical,
  );
  element.style.setProperty(
    "text-autospace",
    nativeAutospace ? autospaceValue : "no-autospace",
  );
  const nativeTrimValue = spacingTrimToNativeCSS(spacingTrim);
  // The Chromium vertical text fallback needs the punctuation not trimmed by
  // the browser.
  const nativeTrim =
    !!nativeTrimValue &&
    !chromiumVoTrFallback &&
    NativeTextSpacing.supportsTrim(element, nativeTrimValue, lang, vertical);
  return {
    autospace,
    nativeAutospace,
    spacingTrim,
    nativeTrimValue,
    nativeTrim,
    hangingPunctuation,
    chromiumVoTrFallback,
    lang,
  };
}

function setNativeTrim(
  element: HTMLElement,
  spacing: Spacing,
  nativeTrim: boolean,
): void {
  spacing.nativeTrim = nativeTrim;
  element.style.setProperty(
    "text-spacing-trim",
    nativeTrim ? spacing.nativeTrimValue : "space-all",
  );
}

/**
 * Set the native text spacing of an element with `display: contents` on the
 * parent box too, unless that has other text spacing. Chromium does not apply
 * kerning at the start and the end of an inline element next to text directly
 * in the element if the inherited properties differ. (Issue #2608)
 */
function shareSpacingWithParentBox(
  element: HTMLElement,
  textP: Vtree.TextNodeContext,
): void {
  if (textP.parent?.display !== "contents") {
    return;
  }
  let box = textP.parent;
  while (box?.display === "contents") {
    box = box.parent;
  }
  const properties = ["text-autospace", "text-spacing-trim"];
  const parentElement = box?.viewNode as HTMLElement | undefined;
  const spacingOf = ({ inheritedProps }: Vtree.NodeContext) =>
    autospaceToCSS(autospaceFromPropertyValue(inheritedProps[properties[0]])) +
    spacingTrimToNativeCSS(
      spacingTrimFromPropertyValue(inheritedProps[properties[1]]),
    );
  if (
    !parentElement?.style ||
    properties.some((name) => parentElement.style.getPropertyValue(name)) ||
    spacingOf(box) !== spacingOf(textP)
  ) {
    return;
  }
  for (const name of properties) {
    parentElement.style.setProperty(name, element.style.getPropertyValue(name));
  }
}

/**
 * Check if the native text-autospace on the element inserts the spacing of
 * the type (`ideograph-alpha` or `ideograph-numeric`).
 */
function hasNativeAutospace(elem: Element | null, type: string): boolean {
  if (!elem) {
    return false;
  }
  const value = elem.ownerDocument.defaultView
    .getComputedStyle(elem)
    .getPropertyValue("text-autospace");
  return value === "normal" || value.split(" ").includes(type);
}

// Boundaries around punctuation
const PUNCTUATION_BOUNDARY_PATTERN =
  /(?![()\[\]{}])[\p{Ps}\p{Pe}\p{Pf}\p{Pi}、。，．：；､｡\u3000\u3030]\p{M}*(?=\P{M})|.(?=(?![()\[\]{}])[\p{Ps}\p{Pe}\p{Pf}\p{Pi}、。，．：；､｡\u3000\u3030])/gsu;

// Boundaries around fullwidth middle dot punctuation, which is processed only
// for `trim-all` (the fullwidth colon and dot punctuation is included in
// PUNCTUATION_BOUNDARY_PATTERN)
const MIDDLE_DOT_BOUNDARY_PATTERN =
  /[\u00B7\u2027\u30FB]\p{M}*(?=\P{M})|.(?=[\u00B7\u2027\u30FB])/gsu;

// Boundaries between ideographs and non-ideographic letters or numerals
const IDEOGRAPH_ALPHA_BOUNDARY_PATTERN =
  /(?!\p{P})[\p{sc=Han}\u3041-\u30FF\u31C0-\u31FF]\p{M}*(?=(?![\p{sc=Han}\u3041-\u30FF\u31C0-\u31FF\uFF01-\uFF60])[\p{L}\p{Nd}])|(?![\p{sc=Han}\u3041-\u30FF\u31C0-\u31FF\uFF01-\uFF60])[\p{L}\p{Nd}]\p{M}*(?=(?!\p{P})[\p{sc=Han}\u3041-\u30FF\u31C0-\u31FF])/gsu;

const IDEOGRAPH_START_PATTERN =
  /^(?!\p{P})[\p{sc=Han}\u3041-\u30FF\u31C0-\u31FF]/u;
const IDEOGRAPH_END_PATTERN =
  /(?!\p{P})[\p{sc=Han}\u3041-\u30FF\u31C0-\u31FF]\p{M}*$/u;

/**
 * Get the type of text-autospace (`ideograph-alpha` or `ideograph-numeric`)
 * that applies at the boundary between the end of text1 and the start of
 * text2, or null if none applies.
 */
function getAutospaceType(
  text1: string,
  text2: string,
): "ideograph-alpha" | "ideograph-numeric" | null {
  if (IDEOGRAPH_END_PATTERN.test(text1)) {
    return /^(?![\p{sc=Han}ぁ-ヿ㇀-ㇿ！-｠])\p{L}/u.test(text2)
      ? "ideograph-alpha"
      : /^(?![！-｠])\p{Nd}/u.test(text2)
        ? "ideograph-numeric"
        : null;
  }
  if (IDEOGRAPH_START_PATTERN.test(text2)) {
    return /(?![\p{sc=Han}ぁ-ヿ㇀-ㇿ！-｠])\p{L}\p{M}*$/u.test(text1)
      ? "ideograph-alpha"
      : /(?![！-｠])\p{Nd}\p{M}*$/u.test(text1)
        ? "ideograph-numeric"
        : null;
  }
  return null;
}

function isAutospaceEnabled(
  autospace: Autospace,
  type: "ideograph-alpha" | "ideograph-numeric",
): boolean {
  return type === "ideograph-alpha"
    ? autospace.ideographAlpha
    : autospace.ideographNumeric;
}

/**
 * Get the text-autospace of the container element of the text, or the
 * fallback if the container is not found in the ancestors of the text.
 */
function getAutospaceOf(
  textP: Vtree.NodeContext,
  container: Element,
  fallback: Autospace,
): Autospace {
  for (let p = textP.parent; p; p = p.parent) {
    if (p.viewNode === container) {
      return autospaceFromPropertyValue(p.inheritedProps["text-autospace"]);
    }
  }
  return fallback;
}

/**
 * Get the innermost element containing both nodes.
 */
function getCommonAncestor(node1: Node, node2: Node): Element | null {
  let container = node1.parentElement;
  while (container && !container.contains(node2)) {
    container = container.parentElement;
  }
  return container;
}

/**
 * Find the ruby (`display: ruby`) in the container that contains the node.
 * The display of a view element is in its inline style, which is read before
 * the computed style, since this is called at every element boundary with
 * the spacing.
 */
function findRuby(node: Node, container: Element): HTMLElement | null {
  for (
    let elem = node.parentElement;
    elem && elem !== container;
    elem = elem.parentElement
  ) {
    const display =
      elem.style?.display ||
      (elem.localName === "ruby" &&
        elem.ownerDocument.defaultView.getComputedStyle(elem).display);
    if (display === "ruby") {
      return elem;
    }
  }
  return null;
}

/**
 * Check if non-zero margin, border, or padding intervenes between the end of
 * node1 and the start of node2, where no text-autospace is inserted (CSS Text
 * 4 § 8.4.1).
 */
function checkNonZeroMarginBorderPadding(node1: Node, node2: Node): boolean {
  const getStyle = (node: Node) =>
    node.ownerDocument.defaultView.getComputedStyle(node as Element);
  if (node1.nodeType === Node.ELEMENT_NODE) {
    const style = getStyle(node1);
    if (
      parseFloat(style.marginInlineEnd) ||
      parseFloat(style.borderInlineEndWidth) ||
      parseFloat(style.paddingInlineEnd)
    ) {
      return true;
    }
  }
  const parent1 = node1.parentElement;
  if (parent1 && !parent1.contains(node2)) {
    return checkNonZeroMarginBorderPadding(parent1, node2);
  }
  if (node2.nodeType === Node.ELEMENT_NODE) {
    const style = getStyle(node2);
    if (
      parseFloat(style.marginInlineStart) ||
      parseFloat(style.borderInlineStartWidth) ||
      parseFloat(style.paddingInlineStart)
    ) {
      return true;
    }
  }
  const parent2 = node2.parentElement;
  if (parent2 && !parent2.contains(node1)) {
    return checkNonZeroMarginBorderPadding(node1, parent2);
  }
  return false;
}

const OPENING_PUNCTUATION_START_PATTERN =
  /^[ \t\r\n\f]*[‘“〝（［｛｟\u2329〈《「『【〔〖〘〚]\p{M}*/u;

// Punctuation that may be processed at the end of a line
const LINE_END_PUNCTUATION_PATTERN =
  /[’”〞〟）］｝｠\u232A〉》」』】〕〗〙〛：；、。，．､｡]\p{M}*/gu;

// Characters before which closing punctuation is trimmed by `trim-adjacent`
const ADJACENT_CLOSING_START_PATTERN =
  /^[\p{Pe}\p{Pf}\u00B7\u2027\u30FB\u3000：；、。，．]/u;

/**
 * Check if the text in the text node is set sideways in vertical text, as in
 * horizontal text.
 */
function isSideways(textNode: Text): boolean {
  const style = textNode.ownerDocument.defaultView.getComputedStyle(
    textNode.parentElement,
  );
  return (
    style.textOrientation === "sideways" ||
    style.writingMode.startsWith("sideways")
  );
}

/**
 * Check if the text in the text node is fullwidth colon punctuation that is
 * not rotated in vertical text. It has no blank half along the inline axis to
 * be trimmed, so it is neither closing nor middle dot punctuation there. In
 * Japanese fonts, the fullwidth colon is rotated but the fullwidth semicolon
 * is not; in the others, neither is rotated. Both are rotated if the text is
 * set sideways.
 */
function isUnrotatedVerticalColon(
  text: string,
  lang: string | null,
  vertical: boolean,
  textNode: Text,
): boolean {
  return (
    vertical &&
    /^[：；]\p{M}*$/u.test(text) &&
    !(lang === "ja" && /^：/u.test(text)) &&
    !isSideways(textNode)
  );
}

/**
 * Check if the text is fullwidth closing punctuation other than brackets and
 * quotation marks, except the fullwidth colon punctuation that is not rotated
 * in vertical text. Chromium's native text-spacing-trim does not set it
 * half-width at the end of a line (`allow-end`), while it does so for
 * closing brackets and quotation marks.
 */
function isClosingMark(
  text: string,
  lang: string | null,
  vertical: boolean,
  textNode: Text,
): boolean {
  return (
    (lang === "zh-hans" &&
      /^[：；]\p{M}*$/u.test(text) &&
      !isUnrotatedVerticalColon(text, lang, vertical, textNode)) ||
    (lang !== "zh-hant" && /^[、。，．]\p{M}*$/u.test(text))
  );
}

/**
 * Check if the text is fullwidth middle dot punctuation, including the
 * fullwidth colon and dot punctuation that is centered depending on the
 * language (CSS Text 4 § 8.5.2), except the fullwidth colon punctuation that
 * is not rotated in vertical text.
 */
function isMiddleDotPunctuation(
  text: string,
  lang: string | null,
  vertical: boolean,
  textNode: Text,
): boolean {
  return (
    /^[\u00B7\u2027\u30FB]\p{M}*$/u.test(text) ||
    (lang !== "zh-hans" &&
      /^[：；]\p{M}*$/u.test(text) &&
      !isUnrotatedVerticalColon(text, lang, vertical, textNode)) ||
    (lang === "zh-hant" && /^[、。，．]\p{M}*$/u.test(text))
  );
}

function isClosingPunctuation(
  text: string,
  lang: string | null,
  vertical: boolean,
  textNode: Text,
): boolean {
  return (
    /^[’”〞〟）］｝｠\u232A〉》」』】〕〗〙〛]\p{M}*$/u.test(text) ||
    isClosingMark(text, lang, vertical, textNode)
  );
}

// Characters that cannot start a line (closing punctuation, etc.)
const NO_BREAK_BEFORE_PATTERN =
  /^[\p{Pe}\p{Pf}、。，．：；！？!?‼⁇⁈⁉・ゝゞヽヾ々〻､｡]/u;
// Characters before which a line may not break, also after a space: those
// that cannot start a line, word joiners, no-break spaces and hyphens, and
// ellipses (except with `line-break: anywhere`, or `loose` for ellipses)
const NO_BREAK_AFTER_SPACE_PATTERN = new RegExp(
  `${NO_BREAK_BEFORE_PATTERN.source}|^[\\u00A0\\u2007\\u2011\\u202F\\u2060\\uFEFF\\u2025\\u2026]`,
  "u",
);
// White space after which a line may break
const BREAKING_SPACE_PATTERN = /^[ \t\n\r\f\u200B]/u;
// Ideographs and kana before which a line may break, except with
// `word-break: keep-all`. Small kana and iteration marks are excluded, since
// a line may not break before them with `line-break: strict`.
const IDEOGRAPH_LINE_START_PATTERN =
  /^(?![ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ々〻])[\p{sc=Han}ぁ-ゖァ-ヺ]/u;
// Ideographs and kana after which a line may break, except with
// `word-break: keep-all`
const IDEOGRAPH_LINE_END_PATTERN = /^[\p{sc=Han}ぁ-ゖゝゞァ-ヺーヽヾ]/u;
// Fullwidth opening punctuation before which a line may break
const FULLWIDTH_OPENING_PATTERN = /^[（［｛｟\u2329〈《「『【〔〖〘〚〝]/u;
// Fullwidth closing punctuation after which a line may break
const FULLWIDTH_CLOSING_PATTERN =
  /^[）］｝｠\u232A〉》」』】〕〗〙〛〞〟、。，．､｡]/u;

/**
 * Check if a line may break between the two characters in wrapping text.
 * Only the certain line break opportunities are detected: after breaking white space, between
 * fullwidth closing punctuation and an ideograph or fullwidth opening
 * punctuation, and between ideographs unless `word-break: keep-all`. The
 * others (e.g., between ideographs and Latin letters, or within words with
 * `word-break: break-all`) are not.
 * @param breaksIdeographs whether a line may break between ideographs (i.e.,
 *   `word-break` is not `keep-all`)
 */
function isLineBreakOpportunity(
  prevChar: string,
  char: string,
  breaksIdeographs: boolean,
): boolean {
  if (BREAKING_SPACE_PATTERN.test(prevChar)) {
    // Not a no-break space (U+00A0, etc.)
    return !/^\s/u.test(char) && !NO_BREAK_BEFORE_PATTERN.test(char);
  }
  return (
    (FULLWIDTH_OPENING_PATTERN.test(char) ||
      IDEOGRAPH_LINE_START_PATTERN.test(char)) &&
    (FULLWIDTH_CLOSING_PATTERN.test(prevChar) ||
      (IDEOGRAPH_LINE_END_PATTERN.test(prevChar) &&
        IDEOGRAPH_LINE_START_PATTERN.test(char) &&
        breaksIdeographs))
  );
}

/**
 * Check if a <wbr> element, which is a line break opportunity even before a
 * word joiner, is between the node and the following node. A TreeWalker is
 * used, since a Range would add to the cost of later DOM mutations (see
 * RangeClientRects).
 */
function hasWbrBetween(node: Node, nextNode: Node): boolean {
  const document = node.ownerDocument;
  const walker = document.createTreeWalker(
    document,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
  );
  walker.currentNode = node;
  for (let n = walker.nextNode(); n && n !== nextNode; n = walker.nextNode()) {
    if ((n as Element).localName === "wbr") {
      return true;
    }
  }
  return false;
}

/**
 * Check if the element is a ruby annotation or annotation container, whose
 * text forms a separate text stream from its base and the surrounding text.
 */
function isRubyAnnotationElement(element: Element): boolean {
  const display = (element as HTMLElement).style?.display ?? "";
  return (
    /^(ruby-text|ruby-text-container)$/.test(display) ||
    ((element.localName === "rt" || element.localName === "rtc") && !display)
  );
}

/**
 * Check if U+2060 WORD JOINER polyfilled for `wrap-after: avoid` or
 * `wrap-before: avoid` (or `avoid-line`) is at the boundary between the node
 * and the following node: at the end of an element that contains the node and
 * not the following node, at the start of an element that contains the
 * following node and not the node, or in an element between them, e.g., an
 * empty inline (see ViewFactory.applyWrapBeforeAfter()). The word joiner is
 * generated content, so it is not in the text.
 */
function hasWordJoinerBetween(node: Node, nextNode: Node): boolean {
  const hasJoinerAtEnd = (elem: Element): boolean =>
    elem.getAttribute?.("data-viv-wrap-after") === "avoid" &&
    // Not on the fragments before the last (see VivliostylePolyfillCss)
    !Break.getBoxBreakFlags(elem).includes("inline-end");
  for (
    let n: Node | null = node;
    n && !n.contains(nextNode);
    n = n.parentNode
  ) {
    if (hasJoinerAtEnd(n as Element)) {
      return true;
    }
  }
  // The elements after the node in document order, up to the following node:
  // the ones that contain the following node start between the nodes, and
  // the others are wholly between them. A ruby annotation between them is in
  // another text stream (e.g., between the ruby base and the text after the
  // ruby), so its word joiners are not between them.
  const document = node.ownerDocument;
  const walker = document?.createTreeWalker(
    document,
    NodeFilter.SHOW_ELEMENT,
    (n) =>
      isRubyAnnotationElement(n as Element) && !n.contains(nextNode)
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  );
  if (!walker) {
    return false;
  }
  walker.currentNode = node;
  for (
    let n = walker.nextNode() as Element | null;
    n && n.compareDocumentPosition(nextNode) & Node.DOCUMENT_POSITION_FOLLOWING;
    n = walker.nextNode() as Element | null
  ) {
    if (node.contains(n)) {
      continue;
    }
    if (
      n.getAttribute("data-viv-wrap-before") === "avoid" ||
      (!n.contains(nextNode) && hasJoinerAtEnd(n))
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Check if a forced line break polyfilled for `wrap-before: line` is at the
 * start of the element (`atEnd` false), or one for `wrap-after: line` at the
 * end (`atEnd` true) (see ViewFactory.applyWrapBeforeAfter()).
 */
function hasForcedLineBreakAtEdge(elem: Element, atEnd: boolean): boolean {
  return atEnd
    ? elem.getAttribute("data-viv-wrap-after") === "line" &&
        !Break.getBoxBreakFlags(elem).includes("inline-end")
    : elem.getAttribute("data-viv-wrap-before") === "line";
}

/**
 * Get the rect of the characters from the offset to the end offset in the
 * text node, or undefined if they are not rendered (e.g., white space
 * collapsed at the end of a line).
 */
function getVisibleRect(
  textNode: Text,
  start: number,
  end: number,
): DOMRect | undefined {
  const rect = RangeClientRects.getClientRectsBetween(
    RangeClientRects.at(textNode, start),
    RangeClientRects.at(textNode, end),
  )[0];
  return rect?.width && rect.height ? rect : undefined;
}

function isOnDifferentLines(
  rect1: DOMRect,
  rect2: DOMRect,
  vertical: boolean,
): boolean {
  const center = (r: DOMRect) =>
    vertical ? r.left + r.width / 2 : r.top + r.height / 2;
  const size = (r: DOMRect) => (vertical ? r.width : r.height);
  return (
    Math.abs(center(rect1) - center(rect2)) >
    Math.min(size(rect1), size(rect2)) / 2
  );
}

// IDEOGRAPH_ALPHA_BOUNDARY_PATTERN without the global flag
const IDEOGRAPH_ALPHA_BOUNDARY_TEST = new RegExp(
  IDEOGRAPH_ALPHA_BOUNDARY_PATTERN.source,
  "su",
);

const measureContexts = new WeakMap<Document, CanvasRenderingContext2D>();

// Font properties that the canvas does not apply, with their initial values
// and the values that do not change the advances (Firefox sets `ruby` on
// <rt>, which selects glyphs for annotations)
const UNMEASURED_FONT_PROPERTIES: [string, RegExp][] = [
  ["font-size-adjust", /^(none)?$/],
  ["font-feature-settings", /^(normal)?$/],
  ["font-variant-east-asian", /^(normal|ruby)?$/],
  ["font-variation-settings", /^(normal)?$/],
  ["font-stretch", /^(normal|100%)?$/],
  ["font-variant-caps", /^(normal)?$/],
];

/**
 * Get the advance of the text in the font of the element, measured with a
 * canvas, so that the content is not laid out again. It is not exact, but
 * close with the font properties that the canvas applies. Return null if it
 * cannot be measured, e.g., with font features (such as `palt`) or
 * `font-size-adjust`.
 */
function measureTextAdvance(elem: Element, text: string): number | null {
  const document = elem.ownerDocument;
  const style = document.defaultView.getComputedStyle(elem);
  if (
    UNMEASURED_FONT_PROPERTIES.some(
      ([name, initial]) => !initial.test(style.getPropertyValue(name)),
    ) ||
    style.textTransform !== "none" ||
    style.getPropertyValue("text-orientation") === "upright" ||
    style.getPropertyValue("text-combine-upright") === "all"
  ) {
    return null;
  }
  let context = measureContexts.get(document);
  if (!context) {
    context = document.createElement("canvas").getContext("2d");
    if (!context) {
      return null;
    }
    measureContexts.set(document, context);
  }
  context.font = `${style.fontStyle === "italic" ? "italic " : ""}${
    style.fontWeight
  } ${style.fontSize} ${style.fontFamily}`;
  context.fontKerning = style.fontKerning as CanvasFontKerning;
  // The spacing is applied if the canvas supports it
  for (const name of ["letterSpacing", "wordSpacing"] as const) {
    const value = style[name] === "normal" ? "0px" : style[name];
    if (name in context) {
      context[name] = value;
    } else if (parseFloat(value)) {
      return null;
    }
  }
  return context.measureText(text).width;
}

// The type of autospace of the character (ideograph or not), or null if it is
// neither an ideograph nor a non-ideographic letter or numeral
function getAutospaceClass(char: string): "ideograph" | "alpha" | null {
  return IDEOGRAPH_START_PATTERN.test(char)
    ? "ideograph"
    : /^(?![\p{sc=Han}ぁ-ヿ㇀-ㇿ！-｠])[\p{L}\p{Nd}]/u.test(char)
      ? "alpha"
      : null;
}

/**
 * Check if the annotation of a ruby wider than its base keeps the text on the
 * other side of the boundary at least the spacing of text-autospace apart
 * from the base, after overhanging the text, at the boundary between the end
 * of text1 and the start of text2 at the end of ruby1 and/or the start of
 * ruby2. If so, the native spacing is disabled on the base text, which keeps
 * the overhang (a space character, even zero-width, reduces it in Chromium),
 * and "apart" is returned. If the overhang leaves less than the spacing,
 * "block-overhang" is returned if the annotations extend at least the
 * spacing beyond the bases, so that stopping the overhang leaves enough, or
 * "overhang" otherwise. "block-overhang" is also returned where Chromium
 * keeps the native spacing after a ruby whose base text disables it.
 *
 * Laying out the content again is costly, so the layout is not read: the
 * sizes of the annotation and the base are measured with a canvas, and the
 * annotation is assumed to overhang the text by up to half its font size
 * (Chromium and WebKit; Firefox does not overhang, where the spacing that
 * stops the overhang has no effect). The base is assumed to be centered on
 * the annotation. Only a base text node, or an <rb> of it, followed by its
 * annotation and without justification opportunities (e.g., a word of
 * letters or a single ideograph), which `ruby-align` does not distribute, is
 * supported.
 */
function checkRubyAnnotationSpacing(
  text1: Text,
  text2: Text,
  ruby1: HTMLElement | null,
  ruby2: HTMLElement | null,
  container: Element,
  type: "ideograph-alpha" | "ideograph-numeric",
): "apart" | "block-overhang" | "overhang" | null {
  const window = container.ownerDocument.defaultView;
  // Get the sibling of the node, skipping hidden elements (e.g., <rp>) and
  // empty text, and collapsible white space if skipsWhiteSpace
  const getSibling = (node: Node, next: boolean, skipsWhiteSpace = true) => {
    let sibling = next ? node.nextSibling : node.previousSibling;
    while (
      sibling &&
      (sibling.nodeType === Node.ELEMENT_NODE
        ? window.getComputedStyle(sibling as Element).display === "none"
        : sibling.nodeType === Node.TEXT_NODE &&
          (skipsWhiteSpace
            ? /^[ \t\r\n\f]*$/.test(sibling.textContent)
            : !sibling.textContent))
    ) {
      sibling = next ? sibling.nextSibling : sibling.previousSibling;
    }
    return sibling as HTMLElement | null;
  };
  // Get the annotation of the base text: the <rt> after the text or the <rb>
  // of the text in the ruby. The text must be the whole base, which may have
  // been split by the polyfill (see getSplitOffsets()). Consecutive <rb>
  // elements are not supported, which browsers do not pair with consecutive
  // <rt> elements.
  const getAnnotation = (text: Text, ruby: HTMLElement) => {
    const parent = text.parentElement;
    const base =
      parent === ruby
        ? text
        : parent?.localName === "rb" &&
            parent.parentElement === ruby &&
            parent.childNodes.length === 1
          ? parent
          : null;
    const previous = base && getSibling(base, false);
    if (previous && previous.localName !== "rt") {
      return null;
    }
    const annotation = base && getSibling(base, true);
    // The annotation is measured in its font, so its elements, which may
    // have other fonts or be hidden, are not supported
    if (
      annotation?.localName !== "rt" ||
      // An annotation out of flow (e.g., absolutely positioned) is not
      // laid out over the base
      window.getComputedStyle(annotation).display !== "ruby-text" ||
      Array.from(annotation.childNodes).some(
        (node) => node.nodeType !== Node.TEXT_NODE,
      ) ||
      (text.data.match(/[^]\p{M}*/gu)?.length > 1 &&
        /[\s\p{sc=Han}ぁ-ヿ㇀-ㇿ！-｠]/u.test(text.data)) ||
      [parent, annotation].some((elem) =>
        /^(start|end|left|right)$/.test(
          window.getComputedStyle(elem).getPropertyValue("ruby-align"),
        ),
      )
    ) {
      return null;
    }
    return annotation;
  };
  const annotation1 = ruby1 && getAnnotation(text1, ruby1);
  const annotation2 = ruby2 && getAnnotation(text2, ruby2);
  if ((ruby1 && !annotation1) || (ruby2 && !annotation2)) {
    return null;
  }
  // The sizes of the bases and how far the annotations extend beyond them
  const getSizes = (text: Text, annotation: HTMLElement | null) => {
    if (!annotation) {
      return { base: 0, extension: 0, overhang: 0 };
    }
    // Collapsible white space in the annotation (e.g., of the indentation
    // of the source) is not rendered. Preserved one is not supported.
    let content = annotation.textContent;
    if (/[ \t\r\n\f]/.test(content)) {
      const style = window.getComputedStyle(annotation);
      const collapse =
        style.getPropertyValue("white-space-collapse") ||
        (/^(pre|pre-wrap|break-spaces)$/.test(style.whiteSpace)
          ? "preserve"
          : "collapse");
      if (collapse !== "collapse") {
        return null;
      }
      content = content.replace(/[ \t\r\n\f]+/g, " ").replace(/^ | $/g, "");
    }
    const base = measureTextAdvance(text.parentElement, text.data);
    const size = measureTextAdvance(annotation, content);
    return base === null || size === null
      ? null
      : {
          base,
          extension: (size - base) / 2,
          overhang:
            parseFloat(window.getComputedStyle(annotation).fontSize) / 2,
        };
  };
  const sizes1 = getSizes(text1, annotation1);
  const sizes2 = getSizes(text2, annotation2);
  if (!sizes1 || !sizes2) {
    return null;
  }
  const style = window.getComputedStyle(container);
  const spacingSize = parseFloat(style.fontSize) / 8 - 0.01;
  // The canvas may measure the text differently from the layout
  const tolerance = 1 + Math.max(sizes1.base, sizes2.base) / 20;
  // The annotation must be wider than the base with the native spacing,
  // since the annotation narrower than that may be distributed over the base
  // with the spacing (Chromium), or not centered in the rect (Firefox)
  if (
    (annotation1 && sizes1.extension * 2 <= spacingSize + tolerance) ||
    (annotation2 && sizes2.extension * 2 <= spacingSize + tolerance)
  ) {
    return null;
  }
  const extension = sizes1.extension + sizes2.extension;
  if (extension - sizes1.overhang - sizes2.overhang - tolerance < spacingSize) {
    return extension >= spacingSize ? "block-overhang" : "overhang";
  }
  // Disable the native spacing on the element of the base text (e.g., <rb>)
  // and on the ruby, by which WebKit determines it at the end of the ruby,
  // unless the base text has its own spacing, for which the text is not
  // split (see getSplitOffsets())
  const elements = [
    ...new Set([
      annotation1 && text1.parentElement,
      annotation1 && ruby1,
      annotation2 && text2.parentElement,
      annotation2 && ruby2,
    ]),
  ].filter((elem) => elem && hasNativeAutospace(elem, type));
  if (
    elements.some((elem) =>
      IDEOGRAPH_ALPHA_BOUNDARY_TEST.test(
        Array.from(elem.childNodes)
          .filter((node) => node.nodeType === Node.TEXT_NODE)
          .map((node) => node.textContent)
          .join(""),
      ),
    )
  ) {
    return null;
  }
  // Chromium adds the native spacing after a ruby to the following
  // character. Disabling it on the base text stops it only if the character
  // before the ruby is of the same type of autospace as the following one, as
  // Chromium then determines the spacing by them.
  if (
    annotation1 &&
    !ruby2 &&
    elements.length &&
    hasNativeAutospace(text2.parentElement, type) &&
    NativeTextSpacing.autospacesAfterRubyOutside(container.ownerDocument)
  ) {
    const before = getSibling(ruby1, false, false);
    if (
      before?.nodeType !== Node.TEXT_NODE ||
      getAutospaceClass(before.textContent.match(/[^]\p{M}*$/u)[0]) !==
        getAutospaceClass(text2.data.match(/^[^]\p{M}*/u)[0])
    ) {
      return "block-overhang";
    }
  }
  for (const elem of elements) {
    elem.style.setProperty("text-autospace", "no-autospace");
  }
  if (elements.length) {
    // WebKit does not lay out a ruby again for the change of its
    // text-autospace, but does if its base text is inserted again
    for (const text of [annotation1 && text1, annotation2 && text2]) {
      text?.replaceWith(text);
    }
  }
  return "apart";
}

/**
 * Check if the text with the style does not wrap at soft wrap opportunities.
 */
function isNonWrapping(style: CSSStyleDeclaration): boolean {
  return (
    style.getPropertyValue("text-wrap-mode") === "nowrap" ||
    /^(nowrap|pre)$/.test(style.whiteSpace)
  );
}

/**
 * Check if the punctuation from the offset to the end offset is at the start
 * of a line together with the preceding characters that may not be separated
 * from it by a line break, so that it may have been moved to the next line
 * because it did not fit at the end of the line. Since not all the line break
 * opportunities are detected (see isLineBreakOpportunity()), this may return
 * true for punctuation that was not moved.
 */
function isNearLineStart(
  textNode: Text,
  start: number,
  end: number,
  vertical: boolean,
): boolean {
  const style = textNode.ownerDocument.defaultView.getComputedStyle(
    textNode.parentElement,
  );
  if (isNonWrapping(style)) {
    // No line break opportunity in the text: it may have been moved to the
    // next line with the preceding text in other nodes
    return true;
  }
  const breaksIdeographs = ["normal", "break-all", "break-word"].includes(
    style.wordBreak,
  );
  const text = textNode.data;
  // Characters (with combining marks) before the punctuation within a
  // bounded range
  const chars =
    text.slice(Math.max(0, start - 256), start).match(/[^]\p{M}*/gu) ?? [];
  // Find the start of the run of characters ending with the punctuation, in
  // which no line break opportunity is detected
  let i = chars.length;
  let runStart = start;
  for (let char = text.slice(start, end); i > 0; i--) {
    const prevChar = chars[i - 1];
    if (isLineBreakOpportunity(prevChar, char, breaksIdeographs)) {
      break;
    }
    runStart -= prevChar.length;
    char = prevChar;
  }
  // Check if the punctuation is on a different line from the last rendered
  // character before the run. If the run continues to the text in other
  // nodes or out of the range, it may be at the start of a line.
  const rect = getVisibleRect(textNode, start, end);
  for (let prevEnd = runStart; rect && i > 0; i--) {
    const prevStart = prevEnd - chars[i - 1].length;
    const prevRect = getVisibleRect(textNode, prevStart, prevEnd);
    if (prevRect) {
      return isOnDifferentLines(rect, prevRect, vertical);
    }
    prevEnd = prevStart;
  }
  return true;
}

/**
 * Check if the punctuation from the offset to the end offset is at the end of
 * a line, or may be so since the following text is in other nodes.
 */
function isAtLineEnd(
  textNode: Text,
  start: number,
  end: number,
  vertical: boolean,
): boolean {
  const rect = getVisibleRect(textNode, start, end);
  if (!rect) {
    return false;
  }
  for (const match of textNode.data.slice(end).matchAll(/[^]\p{M}*/gu)) {
    const nextStart = end + match.index;
    const nextRect = getVisibleRect(
      textNode,
      nextStart,
      nextStart + match[0].length,
    );
    if (nextRect) {
      return isOnDifferentLines(rect, nextRect, vertical);
    }
  }
  return true;
}

/**
 * Position of a text node in its block, as far as it is known before the text
 * spacing is processed. Each may be true for text not at the position.
 */
type TextPosition = {
  // The text may be at the start of the block
  mayBeFirstInBlock: boolean;
  // The text may be at the start of a block fragment that does not start a
  // line of the block (e.g., the block is continued from the previous column)
  mayBeContinued: boolean;
  // The text may be at the end of the block
  mayBeLastInBlock: boolean;
};

// Opening punctuation that hangs with hanging-punctuation `first`
const HANGING_FIRST_START_PATTERN =
  /^[ \t\r\n\f]*[\p{Ps}\p{Pf}\p{Pi}'"\u3000]\p{M}*/u;

// Closing punctuation that hangs with hanging-punctuation `last`
const HANGING_LAST_END_PATTERN =
  /[\p{Pe}\p{Pf}\p{Pi}'"]\p{M}*(?=[ \t\r\n\f]*$)/u;

// Punctuation that hangs with hanging-punctuation `force-end` or `allow-end`
const HANGING_END_PATTERN = /^[、。，．､｡]\p{M}*$/u;

/**
 * Find the first punctuation in the text node, after the offset, that the
 * polyfill needs to process at the end of a line on top of the native
 * text-spacing-trim (see processTextSpacing()), and return its start and end
 * offsets. The punctuation is found with the current layout one at a time,
 * since processing it changes the line breaks after it.
 * @param anywhere whether to find the punctuation regardless of its position
 *   in the line
 */
function findLineEndPunctuation(
  textNode: Text,
  spacing: Spacing,
  vertical: boolean,
  from: number,
  anywhere: boolean,
): [number, number] | null {
  const { allowEnd, trimEnd } = spacing.spacingTrim;
  const { hangingPunctuation, lang } = spacing;
  const hangsEnd = hangingPunctuation.forceEnd || hangingPunctuation.allowEnd;
  if (!spacing.nativeTrim || !(allowEnd || trimEnd || hangsEnd)) {
    return null;
  }
  const text = textNode.data;
  const pattern = new RegExp(LINE_END_PUNCTUATION_PATTERN);
  pattern.lastIndex = from;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    const start = match.index;
    const end = start + match[0].length;
    if (ADJACENT_CLOSING_START_PATTERN.test(text.slice(end))) {
      continue;
    }
    const hangs = hangsEnd && HANGING_END_PATTERN.test(match[0]);
    // The browser sets closing brackets and quotation marks half-width at
    // the end of a line if they do not otherwise fit (`allow-end`), but not
    // the other closing punctuation. It sets them full-width if they fit.
    const mayBePushed =
      hangs ||
      ((allowEnd || trimEnd) &&
        isClosingMark(match[0], lang, vertical, textNode));
    const mayBeAtEnd =
      hangs ||
      (trimEnd && isClosingPunctuation(match[0], lang, vertical, textNode));
    if (
      (mayBePushed || mayBeAtEnd) &&
      (anywhere ||
        (mayBePushed && isNearLineStart(textNode, start, end, vertical)) ||
        (mayBeAtEnd && isAtLineEnd(textNode, start, end, vertical)))
    ) {
      return [start, end];
    }
  }
  return null;
}

/**
 * Get the offsets where the text node needs to be split for the polyfill.
 * @param limit the offsets beyond this are not returned
 */
function getSplitOffsets(
  textNode: Text,
  spacing: Spacing,
  position: TextPosition,
  limit: number,
  splitRubyPunctuation = false,
): number[] {
  const text = textNode.data;
  const offsets: number[] = [];
  // Scan only the text up to the limit, since a long text node is processed
  // again in each column. The combining marks after the limit and the
  // following code point are included for the patterns to match the same.
  const scannedText = text.slice(
    0,
    limit + text.slice(limit).match(/^[\p{M}\uDC00-\uDFFF]*/u)[0].length + 2,
  );
  function addMatchEnds(pattern: RegExp): void {
    for (const match of scannedText.matchAll(pattern)) {
      offsets.push(match.index + match[0].length);
    }
  }
  // Separate the punctuation matched after optional leading white space
  function addMatch(match: RegExpMatchArray | null): void {
    if (match) {
      offsets.push(match[0].match(/^[ \t\r\n\f]*/)[0].length, match[0].length);
    }
  }
  // Chromium lays out ruby overhang at different fractional positions when
  // punctuation and adjacent characters share a text run. Keep the earlier
  // character boundaries in inline formatting contexts containing ruby.
  if (splitRubyPunctuation) {
    addMatchEnds(PUNCTUATION_BOUNDARY_PATTERN);
  }
  if (spacing.nativeTrim) {
    // The punctuation at the ends of lines is found later, one at a time
    // (see findLineEndPunctuation())
    if (position.mayBeContinued && spacing.spacingTrim.spaceFirst) {
      addMatch(text.match(OPENING_PUNCTUATION_START_PATTERN));
    }
  } else if (
    spacing.chromiumVoTrFallback ||
    !isSpacingTrimNone(spacing.spacingTrim) ||
    !isHangingPunctuationNone(spacing.hangingPunctuation)
  ) {
    addMatchEnds(PUNCTUATION_BOUNDARY_PATTERN);
    if (spacing.spacingTrim.trimAll) {
      addMatchEnds(MIDDLE_DOT_BOUNDARY_PATTERN);
    }
  }
  // Split hanging punctuation at block edges with or without native trimming.
  // ASCII brackets and quotes in the rest of the text need not be split.
  const { hangingPunctuation } = spacing;
  if (position.mayBeFirstInBlock && hangingPunctuation.first) {
    addMatch(text.match(HANGING_FIRST_START_PATTERN));
  }
  // If the text continues beyond the limit, so does its last punctuation
  if (
    position.mayBeLastInBlock &&
    hangingPunctuation.last &&
    limit >= text.length
  ) {
    const match = text.match(HANGING_LAST_END_PATTERN);
    if (match) {
      offsets.push(match.index, match.index + match[0].length);
    }
  }
  if (
    !spacing.nativeAutospace &&
    (spacing.autospace.ideographAlpha || spacing.autospace.ideographNumeric)
  ) {
    addMatchEnds(IDEOGRAPH_ALPHA_BOUNDARY_PATTERN);
  }
  return [...new Set(offsets)]
    .filter((offset) => offset > 0 && offset < text.length && offset <= limit)
    .sort((a, b) => a - b);
}

/**
 * Split the text node at the offsets, and return the text nodes.
 */
function splitTextNode(node: Text, offsets: number[]): Text[] {
  if (!offsets.length) {
    return [node];
  }
  const data = node.data;
  const nodes = [node];
  const original = Vtree.untransformedText.get(node);
  // Build the following text nodes off-tree instead of repeatedly splitting
  // the original node.
  const fragment = node.ownerDocument.createDocumentFragment();
  offsets.forEach((offset, i) => {
    const sibling = node.ownerDocument.createTextNode(
      data.slice(offset, offsets[i + 1]),
    );
    if (original) {
      Vtree.untransformedText.set(
        sibling,
        original.slice(offset, offsets[i + 1]),
      );
    }
    const source = Vtree.caseSources.get(node);
    if (source)
      Vtree.caseSources.set(sibling, source.slice(offset, offsets[i + 1]));
    fragment.appendChild(sibling);
    nodes.push(sibling);
  });
  node.data = data.slice(0, offsets[0]);
  node.after(fragment);
  Vtree.setSplitTexts(nodes);
  return nodes;
}

/**
 * Split the view text node of the check point at the offsets, and return the
 * check points for the text nodes, preserving the offsets in the source node
 * and the box offsets for pagination.
 */
export function splitCheckPoint(
  point: Vtree.RenderedNodeContext,
  offsets: number[],
): Vtree.RenderedNodeContext[] {
  const nodes = splitTextNode(point.viewNode as Text, offsets);
  if (nodes.length === 1) {
    return [point];
  }
  let offset = 0;
  return nodes.map((node) => {
    const p = point.copy().modify();
    p.viewNode = node;
    p.offsetInNode += offset;
    p.boxOffset += offset;
    offset += node.length;
    return p;
  });
}

/**
 * Get the offset in the long text node beyond which the text is more than a
 * column after the current column. It need not be processed now, since it
 * will be processed again in the next column. (Issue #1256)
 */
function getLookaheadLimit(textNode: Text, vertical: boolean): number {
  const length = textNode.length;
  if (length <= 1024) {
    return length;
  }
  const isBeyondLookahead = (offset: number): boolean => {
    const rect = RangeClientRects.getClientRectsBetween(
      RangeClientRects.at(textNode, offset),
      RangeClientRects.at(textNode, offset + 1),
    )[0];
    return (
      !!rect && LayoutHelper.checkIfBeyondColumnBreaks(rect, vertical) >= 2
    );
  };
  if (!isBeyondLookahead(length - 1)) {
    return length;
  }
  let low = 0;
  let high = length - 1;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (isBeyondLookahead(mid)) {
      high = mid;
    } else {
      low = mid + 1;
    }
  }
  return low;
}

// Give only the spaces that survive the browser's white-space processing
// a full advance. Replacing them with U+3000 before layout would prevent
// collapsing across inline boundaries and trimming at line edges.
function wrapCollapsibleSpaces(
  node: Text,
  whitespace: Vtree.Whitespace,
  split: (offsets: number[]) => Text[],
  limit = node.length,
  wordSpacing = getComputedStyle(node.parentElement).wordSpacing,
): void {
  if (
    TextTransform.nativeFullWidth ||
    whitespace === Vtree.Whitespace.PRESERVE ||
    node.parentElement.localName === "viv-ts-space"
  ) {
    return;
  }
  const pattern =
    whitespace === Vtree.Whitespace.NEWLINE ? /[ \t]+/g : /[ \t\r\n\f]+/g;
  const offsets: number[] = [];
  for (const match of node.data.matchAll(pattern)) {
    if (match.index >= limit) break;
    offsets.push(match.index, match.index + match[0].length);
  }
  if (!offsets.length) {
    return;
  }

  const nodes = split(offsets.filter((i) => i > 0 && i < node.length));
  for (let i = offsets[0] === 0 ? 0 : 1; i < nodes.length; i += 2) {
    const svg = node.parentElement.namespaceURI === Base.NS.SVG;
    const space = svg
      ? (node.ownerDocument.createElementNS(
          Base.NS.SVG,
          "tspan",
        ) as SVGTSpanElement)
      : node.ownerDocument.createElement("viv-ts-space");
    if (svg) {
      space.style.fontFamily = '"-viv-ts-sp"';
      // WebKit ignores word-spacing on SVG text. The space font has
      // a half-em advance, so double its size for a one-em space.
      space.style.fontSize = "2em";
    } else if (
      wordSpacing &&
      wordSpacing !== "normal" &&
      wordSpacing !== "0px"
    ) {
      space.style.wordSpacing = `calc(0.5em + ${wordSpacing})`;
    }
    nodes[i].before(space);
    space.appendChild(nodes[i]);
  }
}

/**
 * Whitespace-only text is rendered only between inline content. Elsewhere,
 * e.g., between blocks, table cells or flex items, an element wrapping it
 * would be rendered as an item or a cell, or as content.
 */
function isBetweenInlineContent(node: Text): boolean {
  const isInline = (n: Node | null) =>
    n?.nodeType === 3 ||
    (n?.nodeType === 1 &&
      /^(inline|ruby|contents)/.test(getComputedStyle(n as Element).display));
  return [true, false].every((before) => {
    const sibling = (n: Node) => (before ? n.previousSibling : n.nextSibling);
    let n: Node = node;
    // Look through inline ancestors, e.g., a space alone in a span
    while (!sibling(n) && isInline(n.parentElement)) n = n.parentElement!;
    return isInline(sibling(n));
  });
}

/** Get the white space processing mode of the element in the view. */
export function generatedWhitespace(element: Element): Vtree.Whitespace {
  const style = getComputedStyle(element);
  return (
    Vtree.whitespaceFromCollapseValue(style.whiteSpaceCollapse || "") ??
    Vtree.whitespaceFromPropertyValue(style.whiteSpace) ??
    Vtree.Whitespace.IGNORE
  );
}

// Walk the rendered inline tree, not hidden or detached source siblings.
export function inlineNeighbor(
  node: Node,
  before: boolean,
  includeSelf = false,
): Text | null {
  const sibling = (n: Node) => (before ? n.previousSibling : n.nextSibling);
  const edge = (n: Node) => (before ? n.lastChild : n.firstChild);
  let current: Node | null = node;
  let descend = includeSelf;
  while (current) {
    if (descend) {
      if (current.nodeType === 3 && current.textContent) return current as Text;
      if (current.nodeType === 1) {
        const el = current as HTMLElement;
        const display = el.style?.display;
        if (
          el.localName === "br" ||
          LayoutHelper.isPositionedOutOfFlow(el) ||
          (display && !["inline", "contents", "none"].includes(display))
        )
          return null;
        if (
          display !== "none" &&
          !["style", "script"].includes(el.localName) &&
          edge(el)
        ) {
          current = edge(el);
          continue;
        }
      }
    }
    const next = sibling(current);
    if (next) {
      current = next;
      descend = true;
      continue;
    }
    const parent: HTMLElement | null = current.parentElement;
    if (
      !parent ||
      LayoutHelper.isPositionedOutOfFlow(parent) ||
      !["inline", "contents"].includes(
        parent.style.display ||
          (parent.localName === "span" || parent.localName.startsWith("viv-")
            ? "inline"
            : "block"),
      )
    )
      return null;
    current = parent;
    descend = false;
  }
  return null;
}

export function widenSvgSpaces(node: Text): void {
  wrapCollapsibleSpaces(node, Vtree.Whitespace.IGNORE, (offsets) =>
    splitTextNode(node, offsets),
  );
}

/** Page margins and @footnote::before bypass normal text node creation. */
export function transformGeneratedContent(
  element: Element,
  textTransform: Css.Val | string,
  lang: string | null,
  whitespace = generatedWhitespace(element),
): void {
  const walker = element.ownerDocument.createTreeWalker(
    element,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    {
      acceptNode(node) {
        if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
        // Skip embedded clones, but still allow updating a counter within one.
        return (node as Element).matches(
          "[data-viv-running-clone],style,script",
        )
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_SKIP;
      },
    },
  );
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    nodes.push(walker.currentNode as Text);
  }
  const runs = nodes.map((node) => ({
    node,
    wordSpacing: getComputedStyle(node.parentElement).wordSpacing,
  }));
  for (const { node, wordSpacing } of runs) {
    const mapping: { source?: string[] } = {};
    const prepared = TextTransform.prepareCase(
      node.data,
      textTransform,
      lang,
      () => inlineNeighbor(node, true)?.data ?? "",
      mapping,
    );
    if (mapping.source) Vtree.caseSources.set(node, mapping.source);
    node.data = TextTransform.toFullWidth(
      prepared,
      whitespace === Vtree.Whitespace.PRESERVE,
    );
    if (prepared !== node.data) Vtree.untransformedText.set(node, prepared);
    wrapCollapsibleSpaces(
      node,
      whitespace,
      (offsets) => splitTextNode(node, offsets),
      node.length,
      wordSpacing,
    );
  }
}

/**
 * The outside marker generated as an element (see
 * CascadeInstance.processMarkerElementProps()) that contains the node. The
 * text of the list item after it is at the start of the line, as it is after
 * the native outside ::marker.
 */
function outsideMarkerOf(node: Node | null | undefined): HTMLElement | null {
  const element =
    node?.nodeType === Node.ELEMENT_NODE
      ? (node as Element)
      : node?.parentElement;
  return element?.closest(`.${PseudoElement.MARKER_OUTSIDE_CLASS}`) ?? null;
}

/**
 * Put each outside marker generated as an element (see
 * CascadeInstance.processMarkerElementProps()) at the start edge of the
 * content box of its list item, as the native outside marker is, regardless
 * of `text-indent` and `text-align` of the first line, and of the margin,
 * border, and padding of the block containing the first line. It is shifted
 * with relative positioning, which does not change the line.
 */
function alignOutsideMarkers(checkPoints: Vtree.RenderedNodeContext[]): void {
  const markers = new Set<HTMLElement>();
  for (const p of checkPoints) {
    const marker = outsideMarkerOf(p.viewNode);
    if (marker?.parentElement) {
      markers.add(marker);
    }
  }
  for (const marker of markers) {
    const window = marker.ownerDocument.defaultView;
    // The marker may be in the first block of the list item
    let item = marker.parentElement;
    while (
      item.parentElement &&
      !window.getComputedStyle(item).display.includes("list-item")
    ) {
      item = item.parentElement;
    }
    marker.style.removeProperty("position");
    marker.style.removeProperty("inset-inline-start");
    const style = window.getComputedStyle(item);
    const vertical = !style.writingMode.startsWith("horizontal");
    const reverse = style.direction === "rtl";
    const itemRect = item.getBoundingClientRect();
    const markerRect = marker.getBoundingClientRect();
    // The page may be scaled by the viewer. Measure the scale with the page
    // container, whose integral offsetWidth is less inexact than the item's.
    const container = item.closest(
      "[data-vivliostyle-page-container]",
    ) as HTMLElement | null;
    const scale = container?.offsetWidth
      ? container.getBoundingClientRect().width / container.offsetWidth
      : 1;
    const edge = (side: string) =>
      (parseFloat(style.getPropertyValue(`border-${side}-width`)) +
        parseFloat(style.getPropertyValue(`padding-${side}`))) *
      scale;
    // The distance from the content start edge to the marker in the inline
    // direction
    const shift = vertical
      ? reverse
        ? itemRect.bottom - edge("bottom") - markerRect.bottom
        : markerRect.top - (itemRect.top + edge("top"))
      : reverse
        ? itemRect.right - edge("right") - markerRect.right
        : markerRect.left - (itemRect.left + edge("left"));
    if (Math.abs(shift) >= 0.01) {
      marker.style.position = "relative";
      marker.style.setProperty("inset-inline-start", `${-shift / scale}px`);
    }
  }
}

export class TextSpacingPolyfill {
  getPolyfilledInheritedProps() {
    return ["hanging-punctuation", "text-autospace", "text-spacing-trim"];
  }

  processGeneratedContent(
    element: HTMLElement,
    autospaceVal: Css.Val,
    spacingTrimVal: Css.Val,
    hangingPunctuationVal: Css.Val,
    lang: string | null,
    vertical: boolean,
    textTransform?: Css.Val,
    refresh = false,
  ): void {
    if (TextTransform.isFullWidth(textTransform)) {
      transformGeneratedContent(element, textTransform, lang);
    }
    const spacing = resolveSpacing(
      element,
      autospaceVal,
      spacingTrimVal,
      hangingPunctuationVal,
      NativeTextSpacing.normalizeLang(lang),
      vertical,
    );
    setNativeTrim(element, spacing, spacing.nativeTrim);

    if (isSpacingNone(spacing)) {
      return;
    }

    const before = refresh ? inlineNeighbor(element, true) : null;
    const after = refresh ? inlineNeighbor(element, false) : null;
    const whiteSpaceSave = element.style.whiteSpace;
    if ((vertical ? element.offsetHeight : element.offsetWidth) === 0) {
      // Prevent wrong line wrapping
      element.style.whiteSpace = "pre";
    }

    // Generated content is short, so all the punctuation that may be
    // processed at the end of a line is split
    const findAllLineEndPunctuation = (node: Text): number[] => {
      const offsets: number[] = [];
      let found = findLineEndPunctuation(node, spacing, vertical, 0, true);
      while (found) {
        offsets.push(...found);
        found = findLineEndPunctuation(node, spacing, vertical, found[1], true);
      }
      return offsets;
    };
    const textWalker = element.ownerDocument.createTreeWalker(
      element,
      NodeFilter.SHOW_TEXT,
    );
    const textNodes: Text[] = [];
    while (textWalker.nextNode()) {
      textNodes.push(textWalker.currentNode as Text);
    }
    // Get all the offsets before splitting, which changes the layout
    textNodes
      .map((node, i) => ({
        node,
        offsets: [
          ...getSplitOffsets(
            node,
            spacing,
            {
              mayBeFirstInBlock: i === 0 && !before,
              mayBeContinued: false,
              mayBeLastInBlock: i === textNodes.length - 1 && !after,
            },
            node.length,
          ),
          ...findAllLineEndPunctuation(node),
        ]
          .filter((offset) => offset > 0 && offset < node.length)
          .sort((a, b) => a - b),
      }))
      .forEach(({ node, offsets }) => splitTextNode(node, offsets));

    const walker = element.ownerDocument.createTreeWalker(
      element,
      NodeFilter.SHOW_TEXT,
    );
    let prevNode: Text | null = before;
    let nextNode: Text | null = null;
    for (let node = walker.nextNode() as Text | null; node; node = nextNode) {
      nextNode = walker.nextNode() as Text | null;
      const following = nextNode ?? after;
      const isFirstInBlock = !prevNode;
      const isFirstAfterForcedLineBreak =
        !prevNode || prevNode.textContent.endsWith("\n");
      const isLastBeforeForcedLineBreak =
        !following || following.textContent.startsWith("\n");
      const isLastInBlock = !following;
      this.processTextSpacing(
        node,
        isFirstInBlock || isFirstAfterForcedLineBreak,
        isFirstInBlock,
        isFirstAfterForcedLineBreak,
        isLastBeforeForcedLineBreak,
        isLastInBlock,
        prevNode,
        following,
        spacing,
        () => spacing.autospace,
        vertical,
      );
      prevNode = node;
    }

    element.style.whiteSpace = whiteSpaceSave;
  }

  postLayoutBlock(
    nodeContext: Vtree.NodeContext,
    checkPoints: Vtree.RenderedNodeContext[],
  ): void {
    const isFirstFragment =
      !nodeContext ||
      (nodeContext.fragmentIndex === 1 && checkIfFirstInBlock());
    const isAfterForcedLineBreak =
      isFirstFragment || checkIfAfterForcedLineBreak();

    function isOutOfLine(node: Node): boolean {
      if (node?.nodeType !== 1) {
        return false;
      }
      const elem = node as HTMLElement;
      if (elem.hasAttribute(LayoutHelper.SPECIAL_ATTR)) {
        return true;
      }
      const { position, float } = elem.style ?? {};
      return (
        position === "absolute" ||
        position === "fixed" ||
        !!(float && float !== "none")
      );
    }

    function checkIfFirstInBlock(): boolean {
      const p = checkPoints[0];
      for (let pp: Vtree.NodeContext | null = p; ; pp = pp.parent) {
        if (!pp || !pp.inline) {
          if (pp?.fragmentIndex !== 1) {
            // This block is not the first fragment
            return false;
          }
          break;
        }
      }
      if (!p.inline) {
        // This is at the start of the block
        return true;
      }
      for (
        let prev = p.viewNode.previousSibling;
        prev;
        prev = prev.previousSibling
      ) {
        if (Vtree.canIgnore(prev, p.whitespace)) {
          continue;
        }
        if (!isOutOfLine(prev)) {
          return false;
        }
      }
      return true;
    }

    /**
     * Check if the node ends with a forced line break or is a block, or
     * return null if it has nothing in the line, e.g., an absolutely
     * positioned element or collapsible white space.
     */
    function endsWithForcedLineBreak(node: Node): boolean | null {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent;
        if (!text) {
          return null;
        }
        if (!/[ \t\r\n\f]$/.test(text)) {
          return false;
        }
        const whitespace = generatedWhitespace(node.parentElement);
        if (whitespace === Vtree.Whitespace.PRESERVE) {
          return text.endsWith("\n");
        }
        if (
          whitespace === Vtree.Whitespace.NEWLINE &&
          /\n[ \t\r\n\f]*$/.test(text)
        ) {
          return true;
        }
        return /^[ \t\r\n\f]*$/.test(text) ? null : false;
      }
      if (
        node.nodeType !== Node.ELEMENT_NODE ||
        LayoutHelper.isPositionedOutOfFlow(node)
      ) {
        return null;
      }
      const elem = node as HTMLElement;
      if (elem.localName === "br" || hasForcedLineBreakAtEdge(elem, true)) {
        return true;
      }
      const display = elem.style?.display;
      if (display && display !== "inline") {
        return !/^(inline|ruby)\b/.test(display);
      }
      return elem.lastChild
        ? endsWithForcedLineBreakBefore(elem.lastChild)
        : false;
    }

    /**
     * Check the node and, while they have nothing in the line, its previous
     * siblings.
     */
    function endsWithForcedLineBreakBefore(
      node: Node | null | undefined,
    ): boolean | null {
      for (; node; node = node.previousSibling) {
        const result = endsWithForcedLineBreak(node);
        if (result !== null) {
          return result;
        }
      }
      return null;
    }

    function checkIfAfterForcedLineBreak(): boolean {
      for (
        let p: Vtree.NodeContext | null = checkPoints[0];
        p && p.inline;
        p = p.parent
      ) {
        const result = endsWithForcedLineBreakBefore(
          p.viewNode?.previousSibling,
        );
        if (result !== null) {
          return result;
        }
      }
      return false;
    }

    function asTextCheckPoint(
      p: Vtree.RenderedNodeContext,
    ): Vtree.TextNodeContext | null {
      return !p.after && p.inline && !p.display
        ? Vtree.asTextNodeContext(p)
        : null;
    }

    // Get the text check point to be processed: a text node in the block,
    // not detached (see the deferred tails below) or ignorable
    function getTextToProcess(
      p: Vtree.RenderedNodeContext,
    ): Vtree.TextNodeContext | null {
      const textP = asTextCheckPoint(p);
      return textP?.viewNode.parentNode &&
        !Vtree.canIgnore(textP.viewNode, textP.whitespace)
        ? textP
        : null;
    }

    function getLang(textP: Vtree.TextNodeContext): string | null {
      return NativeTextSpacing.normalizeLang(
        textP.lang ??
          textP.parent.lang ??
          nodeContext?.lang ??
          nodeContext?.parent?.lang,
      );
    }

    // Wrap the runs of digits combined by `text-combine-upright: digits` in
    // vertical text before the text spacing is resolved, so that they are
    // processed as combined text (Issue #2394).
    // A run continued by the adjacent text crosses a box boundary, and is not
    // combined, if the adjacent text is also in an ancestor with `digits`
    // (CSS Writing Modes 4 § 9.1.1)
    const digitsTexts = new Set<Text>();
    for (const p of checkPoints) {
      const textP = getTextToProcess(p);
      if (
        textP &&
        // Not SVG text, which cannot contain the HTML element of combined
        // text
        textP.viewNode.parentElement?.namespaceURI === Base.NS.XHTML &&
        TextCombineUpright.digitsLimit(
          textP.inheritedProps["text-combine-upright"],
        )
      ) {
        digitsTexts.add(textP.viewNode);
      }
    }
    // The digits of the adjacent text before `text-transform: full-width`,
    // which keeps the digits to be combined
    const adjacentDigitsText = (node: Text, before: boolean): string => {
      const preceding = before && TextCombineUpright.precedingDigits.get(node);
      if (preceding) {
        return preceding;
      }
      const neighbor = inlineNeighbor(node, before);
      return neighbor && digitsTexts.has(neighbor)
        ? Vtree.getUntransformedText(neighbor)
        : "";
    };
    for (let index = checkPoints.length - 1; index >= 0; index--) {
      const textP = getTextToProcess(checkPoints[index]);
      if (
        !digitsTexts.has(textP?.viewNode) ||
        !TextCombineUpright.isVerticalTypographicMode(textP.writingMode)
      ) {
        continue;
      }
      const node = textP.viewNode;
      const limit = TextCombineUpright.digitsLimit(
        textP.inheritedProps["text-combine-upright"],
      );
      if (
        !limit ||
        node.parentElement?.localName === TextCombineUpright.TCY_ELEMENT
      ) {
        continue;
      }
      const runs = TextCombineUpright.findDigitRuns(
        node.data,
        limit,
        adjacentDigitsText(node, true),
        adjacentDigitsText(node, false),
      );
      if (TextTransform.isFullWidth(textP.inheritedProps["text-transform"])) {
        // The digits kept for a run that turns out to continue in the
        // adjacent text are not combined, and are transformed
        const starts = new Set(runs.map(([start]) => start));
        const data = node.data.replace(/[0-9]+/g, (digits, offset) =>
          starts.has(offset)
            ? digits
            : TextTransform.toFullWidth(digits, false),
        );
        if (data !== node.data) {
          if (!Vtree.untransformedText.has(node)) {
            Vtree.untransformedText.set(node, node.data);
          }
          node.data = data;
        }
      }
      if (!runs.length) {
        continue;
      }
      const runStarts = new Set(runs.map(([start]) => start));
      const points = splitCheckPoint(
        checkPoints[index],
        runs.flat().filter((offset) => offset > 0 && offset < node.length),
      );
      checkPoints.splice(index, 1, ...points);
      const last = points[points.length - 1];
      for (let j = index + points.length; j < checkPoints.length; j++) {
        if (checkPoints[j].after && checkPoints[j].viewNode === node) {
          const after = checkPoints[j].copy().modify();
          after.viewNode = last.viewNode;
          after.offsetInNode = last.offsetInNode;
          checkPoints[j] = after;
          break;
        }
      }
      let offset = 0;
      for (const point of points) {
        const text = point.viewNode as Text;
        if (runStarts.has(offset)) {
          const tcy = text.ownerDocument.createElement(
            TextCombineUpright.TCY_ELEMENT,
          );
          text.before(tcy);
          tcy.appendChild(text);
        }
        offset += text.length;
      }
    }

    // Resolve the text spacing of the text in each element. The native
    // text-spacing-trim is used only if all the text in the inline formatting
    // context can use it, since the browser cannot trim the punctuation
    // adjacent to the punctuation trimmed by the polyfill. The elements of
    // ignorable white space are included, since a different style from the
    // adjacent text may change the shaping of the text.
    const spacings = new Map<HTMLElement, Spacing>();
    const blockContainers = new Map<HTMLElement, HTMLElement>();
    const fallbackBlockContainers = new Set<HTMLElement>();
    // Find the block containers before resolveSpacing() sets the styles, so
    // that reading the computed styles does not recalculate them each time.
    const textCheckPoints = new Map<HTMLElement, Vtree.TextNodeContext>();
    const fullWidthSpaces: {
      index: number;
      point: Vtree.TextNodeContext;
      limit: number;
      wordSpacing: string;
    }[] = [];
    for (let index = 0; index < checkPoints.length; index++) {
      const textP = asTextCheckPoint(checkPoints[index]);
      const element = textP?.viewNode.parentElement;
      if (
        !element ||
        element.namespaceURI !== Base.NS.XHTML ||
        element.localName === "viv-ts-inner" ||
        element.dataset?.["mathTypeset"] === "true"
      ) {
        continue;
      }
      if (
        !TextTransform.nativeFullWidth &&
        !["style", "script", "textarea", "option"].includes(
          element.localName,
        ) &&
        TextTransform.isFullWidth(textP.inheritedProps["text-transform"]) &&
        textP.whitespace !== Vtree.Whitespace.PRESERVE &&
        /[ \t\r\n\f]/.test(textP.viewNode.data) &&
        (/[^ \t\r\n\f]/.test(textP.viewNode.data) ||
          isBetweenInlineContent(textP.viewNode))
      ) {
        fullWidthSpaces.push({
          index,
          point: textP,
          limit: getLookaheadLimit(textP.viewNode, textP.vertical),
          wordSpacing: getComputedStyle(element).wordSpacing,
        });
      }
      if (textCheckPoints.has(element)) continue;
      textCheckPoints.set(element, textP);
      blockContainers.set(
        element,
        findBlockContainer(textP.viewNode) ?? element,
      );
    }
    for (const [element, textP] of textCheckPoints) {
      const spacing = resolveSpacing(
        element,
        textP.inheritedProps["text-autospace"],
        textP.inheritedProps["text-spacing-trim"],
        textP.inheritedProps["hanging-punctuation"],
        getLang(textP),
        textP.vertical,
      );
      spacings.set(element, spacing);
      if (!spacing.nativeTrim) {
        fallbackBlockContainers.add(blockContainers.get(element));
      }
      // The browser does not take the text of the list item after its
      // outside marker to be at the start of the line
      const marker = outsideMarkerOf(element);
      if (marker?.parentElement) {
        fallbackBlockContainers.add(marker.parentElement);
      }
    }
    // Check the boundaries between the text in different elements, which the
    // checks for each element do not cover
    let prevTextP: Vtree.TextNodeContext | null = null;
    for (const p of checkPoints) {
      const textP = getTextToProcess(p);
      if (!textP) {
        continue;
      }
      const prevP = prevTextP;
      prevTextP = textP;
      if (!prevP) {
        continue;
      }
      const element1 = prevP.viewNode.parentElement;
      const element2 = textP.viewNode.parentElement;
      const spacing1 = spacings.get(element1);
      const spacing2 = spacings.get(element2);
      const blockContainer = blockContainers.get(element2);
      if (
        !spacing1 ||
        !spacing2 ||
        blockContainers.get(element1) !== blockContainer
      ) {
        continue;
      }
      const text1 = prevP.viewNode.data;
      const text2 = textP.viewNode.data;
      const char1 = text1.match(/.\p{M}*$/su)?.[0][0] ?? "";
      const char2 = text2[0] ?? "";
      // The browser does not trim adjacent punctuation across the word joiner
      // polyfilled for wrap-before or wrap-after (e.g., `。` before a footnote
      // call starting with `（`), even between the text in the same element
      // (e.g., with an empty inline between them), and may not trim
      // punctuation adjacent to one from another font. The language
      // classifies the first punctuation (e.g., `。` is middle punctuation in
      // Traditional Chinese).
      if (
        spacing1.nativeTrim &&
        spacing2.nativeTrim &&
        !fallbackBlockContainers.has(blockContainer) &&
        ((NativeTextSpacing.isTrimmedPair(char1, char2, spacing1.lang) &&
          hasWordJoinerBetween(prevP.viewNode, textP.viewNode)) ||
          (element1 !== element2 &&
            !NativeTextSpacing.supportsTrimPair(
              element1,
              char1,
              element2,
              char2,
              spacing2.lang,
              textP.vertical,
            )))
      ) {
        fallbackBlockContainers.add(blockContainer);
      }
      if (element1 === element2) {
        continue;
      }
      // The native text-autospace may insert the spacing at an element
      // boundary even if it is disabled on the innermost element containing
      // the boundary (see processTextSpacing()), or if non-zero margin,
      // border, or padding intervenes (CSS Text 4 § 8.4.1): Chromium does so
      // if it is enabled on both sides, Firefox if it is enabled on the
      // following side, and WebKit if it is enabled on the innermost element
      // containing the boundary. Use the polyfill for the text on the
      // following side then, or in Chromium for the text on the preceding
      // side if it is in the element on the following side, so as not to use
      // the polyfill for the whole text of the element, or in WebKit for the
      // text of the innermost element containing the boundary.
      const type = getAutospaceType(text1, text2);
      const container =
        type && getCommonAncestor(prevP.viewNode, textP.viewNode);
      if (!container) {
        continue;
      }
      const document = element2.ownerDocument;
      const byContainer = NativeTextSpacing.autospacesByContainer(document);
      const byFollowingSide =
        NativeTextSpacing.autospacesByFollowingSide(document);
      const enabled1 =
        spacing1.nativeAutospace &&
        isAutospaceEnabled(spacing1.autospace, type);
      const enabled2 =
        spacing2.nativeAutospace &&
        isAutospaceEnabled(spacing2.autospace, type);
      if (
        (byContainer
          ? hasNativeAutospace(container, type)
          : enabled2 && (enabled1 || byFollowingSide)) &&
        (!isAutospaceEnabled(
          getAutospaceOf(textP, container, spacing2.autospace),
          type,
        ) ||
          checkNonZeroMarginBorderPadding(prevP.viewNode, textP.viewNode))
      ) {
        const element = byContainer
          ? (container as HTMLElement)
          : !byFollowingSide && element2.contains(element1)
            ? element1
            : element2;
        const spacing = spacings.get(element);
        if (spacing) {
          spacing.nativeAutospace = false;
        }
        element.style.setProperty("text-autospace", "no-autospace");
      }
    }
    for (const [element, spacing] of spacings) {
      setNativeTrim(
        element,
        spacing,
        spacing.nativeTrim &&
          !fallbackBlockContainers.has(blockContainers.get(element)),
      );
    }
    for (const [element, textP] of textCheckPoints) {
      shareSpacingWithParentBox(element, textP);
    }

    const reshapeTargets = new Set<HTMLElement>();
    const splitBlockContainers = new Set<HTMLElement>();
    // Split the text check point at the index, and update the after check
    // point of the text node to refer to the last part. Its offsetInNode is
    // the offset of the view text node in the source node, as for the text
    // check point (see TextNodeBreaker.breakTextNode()).
    const splitAt = (
      index: number,
      offsets: number[],
    ): Vtree.RenderedNodeContext[] => {
      const original = checkPoints[index].viewNode;
      const blockContainer = blockContainers.get(original.parentElement);
      const points = splitCheckPoint(checkPoints[index], offsets);
      const last = points[points.length - 1];
      checkPoints.splice(index, 1, ...points);
      for (let j = index + points.length; j < checkPoints.length; j++) {
        if (checkPoints[j].after && checkPoints[j].viewNode === original) {
          const after = checkPoints[j].copy().modify();
          after.viewNode = last.viewNode;
          after.offsetInNode = last.offsetInNode;
          checkPoints[j] = after;
          break;
        }
      }
      if (blockContainer) {
        splitBlockContainers.add(blockContainer);
        reshapeTargets.add(blockContainer);
      }
      return points;
    };

    // Split from the end so that the recorded check point indices stay valid.
    for (const {
      index,
      point,
      limit,
      wordSpacing,
    } of fullWidthSpaces.reverse()) {
      wrapCollapsibleSpaces(
        point.viewNode,
        point.whitespace,
        (offsets) => splitAt(index, offsets).map((p) => p.viewNode as Text),
        limit,
        wordSpacing,
      );
    }

    // Ruby annotations and the inline boxes taken out of the flow form a
    // separate text stream from their bases and surrounding text; they are not
    // adjacent for text spacing. The annotation or the box containing each
    // element is cached, since it is looked up for every check point scanned
    // for the adjacent text, and the processing below does not move or restyle
    // the existing elements.
    const outOfLineBoxes = new Set(
      checkPoints.map((p) => p.viewNode).filter(isOutOfLine),
    );
    const separateStreams = new Map<Element, Element | null>();
    function separateStream(node: Node): Element | null {
      const element = node.parentElement;
      if (!element) {
        return null;
      }
      let annotation = separateStreams.get(element);
      if (annotation === undefined) {
        annotation =
          isRubyAnnotationElement(element) || outOfLineBoxes.has(element)
            ? element
            : separateStream(element);
        separateStreams.set(element, annotation);
      }
      return annotation;
    }

    // Split the text nodes where the polyfill needs character boundaries.
    // All the offsets are found before splitting, which changes the layout.
    const splits: { index: number; offsets: number[]; deferTail: boolean }[] =
      [];
    function getInFlowText(p: Vtree.RenderedNodeContext): Text | null {
      const text = getTextToProcess(p)?.viewNode ?? null;
      let element = text && separateStream(text);
      while (element && !outOfLineBoxes.has(element)) {
        element = separateStream(element);
      }
      return element ? null : text;
    }
    // The text of the list item after its outside marker is first
    const firstTextIndex = checkPoints.findIndex((p) => {
      const text = getInFlowText(p);
      return text && !outsideMarkerOf(text);
    });
    let lastTextIndex = checkPoints.length - 1;
    while (lastTextIndex >= 0 && !getInFlowText(checkPoints[lastTextIndex])) {
      lastTextIndex--;
    }
    const rubyBlocks = new Set<HTMLElement>();
    for (const p of checkPoints) {
      if (
        (p.display === "ruby" ||
          (!p.display && (p.viewNode as Element)?.localName === "ruby")) &&
        p.viewNode?.parentNode
      ) {
        const block = findBlockContainer(p.viewNode);
        if (block) rubyBlocks.add(block);
      }
    }
    checkPoints.forEach((p, index) => {
      const textP = getTextToProcess(p);
      const spacing = spacings.get(textP?.viewNode.parentElement);
      if (!spacing || isSpacingNone(spacing)) {
        return;
      }
      // The first or last text in an atomic inline, such as an inline-block,
      // or in a box taken out of the flow may be at the start or end of the
      // block (see the main loop below)
      let parent = textP.parent;
      while (
        parent &&
        (!parent.display || sharesInlineFormattingContext(parent.display))
      ) {
        parent = parent.parent;
      }
      const inSeparateBox =
        isAtomicInline(parent?.display) ||
        outOfLineBoxes.has(separateStream(textP.viewNode));
      const position: TextPosition = {
        mayBeFirstInBlock:
          (index === firstTextIndex && isFirstFragment) || inSeparateBox,
        mayBeContinued: index === firstTextIndex && !isAfterForcedLineBreak,
        mayBeLastInBlock: index === lastTextIndex || inSeparateBox,
      };
      const textNode = textP.viewNode;
      let limit = getLookaheadLimit(textNode, textP.vertical);
      const offsets = getSplitOffsets(
        textNode,
        spacing,
        position,
        limit,
        rubyBlocks.has(blockContainers.get(textNode.parentElement)),
      );
      // Separate the text beyond the lookahead, at a character boundary
      limit += textNode.data
        .slice(limit)
        .match(/^[\p{M}\uDC00-\uDFFF]*/u)[0].length;
      const deferTail = limit < textNode.length;
      if (deferTail && offsets[offsets.length - 1] !== limit) {
        offsets.push(limit);
      }
      if (offsets.length) {
        splits.push({ index, offsets, deferTail });
      }
    });
    const deferredNodes: Text[] = [];
    for (const { index, offsets, deferTail } of splits.reverse()) {
      const points = splitAt(index, offsets);
      if (deferTail) {
        deferredNodes.push(points[points.length - 1].viewNode as Text);
      }
    }

    // The text beyond the lookahead is not needed while processing the text
    // spacing. Keeping it in the document would make the browser lay out all
    // of it again for every change, so it is detached temporarily.
    const deferred = deferredNodes.map((node) => {
      const placeholder = node.ownerDocument.createComment("");
      node.replaceWith(placeholder);
      return { node, placeholder };
    });

    // The text checked for the punctuation to be processed at the end of a
    // line (see below)
    const lineEndChecked = new Set<Node>();
    let iFirst = -1;
    // Whether the text of the block starts beyond the current column
    let startsBeyondColumn: boolean | undefined;
    const checkStartsBeyondColumn = (): boolean => {
      if (startsBeyondColumn === undefined) {
        const first = checkPoints[iFirst];
        const rect = RangeClientRects.getClientRectsOfNode(first.viewNode)[0];
        startsBeyondColumn =
          !!rect &&
          LayoutHelper.checkIfBeyondColumnBreaks(rect, first.vertical) > 0;
      }
      return startsBeyondColumn;
    };
    try {
      for (let i = 0; i < checkPoints.length; i++) {
        const p = checkPoints[i];
        const textP = getTextToProcess(p);
        if (textP) {
          if (
            iFirst < 0 ||
            (outsideMarkerOf(checkPoints[iFirst].viewNode) &&
              !outsideMarkerOf(textP.viewNode))
          ) {
            // The text of the list item after its outside marker is first
            iFirst = i;
          }
          const element = textP.viewNode.parentElement;
          const spacing = spacings.get(element);
          if (
            !spacing ||
            (isSpacingNone(spacing) &&
              !IDEOGRAPH_START_PATTERN.test(textP.viewNode.data) &&
              !IDEOGRAPH_END_PATTERN.test(textP.viewNode.data))
          ) {
            // The text with no text spacing may still need the autospace at
            // the boundaries with adjacent text (see processTextSpacing())
            continue;
          }
          if (/\b(flex|grid)\b/.test(textP.parent.display ?? "")) {
            // Cannot process if parent is flex or grid. (Issue #926)
            continue;
          }
          // Separate the first punctuation that may need processing at the
          // end of a line, found with the current layout, so that the text is
          // processed again from the first part. The parts up to the
          // punctuation need not be checked again.
          const splitAtLineEndPunctuation = (): boolean => {
            const found = findLineEndPunctuation(
              textP.viewNode,
              spacing,
              textP.vertical,
              0,
              false,
            );
            const foundOffsets =
              found?.filter(
                (offset) => offset > 0 && offset < textP.viewNode.length,
              ) ?? [];
            if (!foundOffsets.length) {
              return false;
            }
            let end = 0;
            for (const point of splitAt(i, foundOffsets)) {
              end += (point.viewNode as Text).length;
              if (end <= found[1]) {
                lineEndChecked.add(point.viewNode);
              }
            }
            return true;
          };
          // The text is checked after the preceding text has been processed
          if (
            !lineEndChecked.has(textP.viewNode) &&
            splitAtLineEndPunctuation()
          ) {
            i--;
            continue;
          }
          let prevNode: Node | null = null;
          let nextNode: Node | null = null;
          let isFirstAfterBreak = i === iFirst;
          let isFirstInBlock = i === iFirst && isFirstFragment;
          let isFirstAfterForcedLineBreak =
            i === iFirst && isAfterForcedLineBreak;
          let isLastBeforeForcedLineBreak = false;
          let isLastInBlock = false;

          function checkIfFirstAfterForcedLineBreak(
            prevP: Vtree.NodeContext,
          ): boolean {
            if (prevP.viewNode?.nodeType === Node.ELEMENT_NODE) {
              // The element starts (`after` false) or ends (`after` true)
              // before the text
              return (
                (prevP.viewNode as Element).localName === "br" ||
                hasForcedLineBreakAtEdge(prevP.viewNode as Element, prevP.after)
              );
            }
            if (prevP.viewNode?.nodeType === Node.TEXT_NODE) {
              const prevTextNode = prevP.viewNode as Text;
              if (prevP.whitespace === Vtree.Whitespace.PRESERVE) {
                if (prevTextNode.textContent?.endsWith("\n")) {
                  return true;
                }
              } else if (prevP.whitespace === Vtree.Whitespace.NEWLINE) {
                if (/\n[ \t\r\n\f]*$/.test(prevTextNode.textContent)) {
                  return true;
                }
              }
              if (prevTextNode.previousElementSibling?.localName === "br") {
                return Vtree.canIgnore(prevTextNode, prevP.whitespace);
              }
            }
            return false;
          }

          function checkIfLastBeforeForcedLineBreak(
            nextP: Vtree.NodeContext,
          ): boolean {
            if (nextP.viewNode?.nodeType === Node.ELEMENT_NODE) {
              // The element starts (`after` false) or ends (`after` true)
              // after the text
              return (
                (nextP.viewNode as Element).localName === "br" ||
                hasForcedLineBreakAtEdge(nextP.viewNode as Element, nextP.after)
              );
            }
            if (nextP.viewNode?.nodeType === Node.TEXT_NODE) {
              const nextTextNode = nextP.viewNode as Text;
              if (nextP.whitespace === Vtree.Whitespace.PRESERVE) {
                if (nextTextNode.textContent?.startsWith("\n")) {
                  return true;
                }
              } else if (nextP.whitespace === Vtree.Whitespace.NEWLINE) {
                if (/^[ \t\r\n\f]*\n/.test(nextTextNode.textContent)) {
                  return true;
                }
              }
              if (nextTextNode.nextElementSibling?.localName === "br") {
                return Vtree.canIgnore(nextTextNode, nextP.whitespace);
              }
            }
            return false;
          }

          const annotation = separateStream(textP.viewNode);
          // Once an annotation's subtree ends, no later checkpoint can belong
          // to it. Stop there to avoid scanning the paragraph for every ruby.

          const inOutsideMarker = !!outsideMarkerOf(textP.viewNode);
          for (let prev = i - 1; prev >= 0; prev--) {
            const prevP = checkPoints[prev];
            if (!prevP.viewNode?.parentNode) {
              // Detached lookahead is not the edge of the text stream.
              break;
            }
            if (!inOutsideMarker && outsideMarkerOf(prevP.viewNode)) {
              // The outside marker is not in the line of the text
              continue;
            }
            if (annotation && prevP.viewNode === annotation && !prevP.after) {
              isFirstAfterBreak = true;
              isFirstInBlock = true;
              isFirstAfterForcedLineBreak = true;
              break;
            }
            if (
              annotation &&
              prevP.viewNode !== annotation &&
              !annotation.contains(prevP.viewNode)
            ) {
              break;
            }
            const prevAnnotation = separateStream(prevP.viewNode);
            if (
              (prevAnnotation && prevAnnotation !== annotation) ||
              (outOfLineBoxes.has(prevP.viewNode) && prev > 0)
            ) {
              continue;
            }
            if (checkIfFirstAfterForcedLineBreak(prevP)) {
              isFirstAfterForcedLineBreak = true;
              break;
            }
            if (
              !prevP.display &&
              prevP.viewNode.nodeType === Node.TEXT_NODE &&
              prevP.viewNode.textContent.length > 0
            ) {
              if (prevAnnotation !== annotation) {
                continue;
              }
              // Keep adjacent white space for autospace and line checks, but
              // look past ignorable text to find the start of the block.
              prevNode ||= prevP.viewNode;
              if (!Vtree.canIgnore(prevP.viewNode, prevP.whitespace)) {
                break;
              }
            }
            // Issue #868: Look inside footnote-call for the last text node.
            // BUT skip and look further back if we're inside that same footnote-call.
            if (
              prevP.viewNode?.nodeType === Node.ELEMENT_NODE &&
              PseudoElement.getPseudoName(prevP.viewNode as Element) ===
                "footnote-call"
            ) {
              if (prevP.viewNode.contains(textP.viewNode)) {
                continue;
              }
              const lastText = LayoutHelper.findLastTextNodeInElement(
                prevP.viewNode,
              );
              if (lastText) {
                prevNode ||= lastText;
                break;
              }
            }
            if (
              (prevP.display &&
                !sharesInlineFormattingContext(prevP.display)) ||
              (prevP.viewNode?.nodeType === Node.ELEMENT_NODE &&
                ((prevP.viewNode as Element).localName === "br" ||
                  Base.mediaTags[(prevP.viewNode as Element).localName]))
            ) {
              if (isAtomicInline(prevP.display)) {
                if (prevP.after) {
                  // The atomic inline before the text is used only to check
                  // the line position (see processTextSpacing())
                  prevNode ||= prevP.viewNode;
                } else {
                  // The text is first in the atomic inline, which is a block
                  // container
                  isFirstInBlock = true;
                }
              }
              break;
            }
            if (prev === 0) {
              isFirstAfterBreak = true;
              if (isFirstFragment) {
                isFirstInBlock = true;
                isFirstAfterForcedLineBreak = true;
              }
            }
          }
          for (let next = i + 1; next < checkPoints.length; next++) {
            const nextP = checkPoints[next];
            if (!nextP.viewNode?.parentNode) {
              // Detached lookahead is not the edge of the text stream.
              break;
            }
            if (
              annotation &&
              (nextP.viewNode === annotation ||
                !annotation.contains(nextP.viewNode))
            ) {
              isLastBeforeForcedLineBreak = true;
              // Only ignorable trailing text can be retained in nextNode
              // when the scan reaches the end of the annotation.
              isLastInBlock = true;
              break;
            }
            const nextAnnotation = separateStream(nextP.viewNode);
            if (
              (nextAnnotation && nextAnnotation !== annotation) ||
              (outOfLineBoxes.has(nextP.viewNode) &&
                next < checkPoints.length - 1)
            ) {
              continue;
            }
            if (checkIfLastBeforeForcedLineBreak(nextP)) {
              isLastBeforeForcedLineBreak = true;
              break;
            }
            if (
              nextP.viewNode !== textP.viewNode &&
              !nextP.display &&
              nextP.viewNode.nodeType === Node.TEXT_NODE &&
              nextP.viewNode.textContent.length > 0
            ) {
              if (nextAnnotation !== annotation) {
                continue;
              }
              // Keep adjacent white space for autospace and line checks, but
              // look past ignorable text to find the end of the block.
              nextNode ||= nextP.viewNode;
              if (!Vtree.canIgnore(nextP.viewNode, nextP.whitespace)) {
                break;
              }
            }
            if (
              (nextP.display &&
                !sharesInlineFormattingContext(nextP.display)) ||
              (nextP.viewNode?.nodeType === Node.ELEMENT_NODE &&
                ((nextP.viewNode as Element).localName === "br" ||
                  Base.mediaTags[(nextP.viewNode as Element).localName]))
            ) {
              if (
                next === checkPoints.length - 1 &&
                isOutOfLine(nextP.viewNode)
              ) {
                isLastInBlock = true;
              }
              if (isAtomicInline(nextP.display)) {
                if (!nextP.after) {
                  // The atomic inline after the text is used only to check
                  // the line position (see processTextSpacing())
                  nextNode ||= nextP.viewNode;
                } else {
                  // The text is last in the atomic inline, which is a block
                  // container
                  isLastInBlock = true;
                }
              }
              break;
            }
            if (next === checkPoints.length - 1) {
              isLastBeforeForcedLineBreak = true;
              isLastInBlock = true;
              for (
                let nextNext = nextP.viewNode.nextSibling;
                nextNext;
                nextNext = nextNext.nextSibling
              ) {
                if (!isOutOfLine(nextNext)) {
                  isLastInBlock = false;
                  break;
                }
              }
            }
          }
          if (
            Display.normalizeDisplay(textP.parent.display) === "inline-block"
          ) {
            // an inline-block box enclosing rendered checkpoints has its
            // element view
            const inlineBlock = Vtree.asElementNodeContext(textP.parent);
            Asserts.assert(inlineBlock);
            if (!isFirstInBlock) {
              let firstInInlineBlock = inlineBlock.viewNode.firstChild;
              while (Vtree.canIgnore(firstInInlineBlock, textP.whitespace)) {
                firstInInlineBlock = firstInInlineBlock.nextSibling;
              }
              if (textP.viewNode === firstInInlineBlock) {
                isFirstInBlock = true;
              }
            }
            if (!isLastInBlock) {
              let lastInInlineBlock = inlineBlock.viewNode.lastChild;
              while (Vtree.canIgnore(lastInInlineBlock, textP.whitespace)) {
                lastInInlineBlock = lastInInlineBlock.previousSibling;
              }
              if (textP.viewNode === lastInInlineBlock) {
                isLastInBlock = true;
              }
            }
          }
          const autospaceAt = (container: Element): Autospace =>
            getAutospaceOf(textP, container, spacing.autospace);
          const { columnOver, spacedBefore } = this.processTextSpacing(
            textP.viewNode,
            isFirstAfterBreak,
            isFirstInBlock,
            isFirstAfterForcedLineBreak,
            isLastBeforeForcedLineBreak,
            isLastInBlock,
            prevNode,
            nextNode,
            spacing,
            autospaceAt,
            textP.vertical,
          );
          reshapeTargets.add(blockContainers.get(element));
          if (columnOver > 0 && !checkStartsBeyondColumn()) {
            // Stop processing if the node is moved to next column
            // because it will be processed again in the next column.
            // (Issue #1256)
            // The block laid out beyond the column as a whole is processed
            // to the end (up to the lookahead), since it may fit in the
            // column after the processing (e.g., a block with
            // `break-inside: avoid` moved to the next column before its
            // punctuation is trimmed).
            break;
          }
          // The spacing inserted before the text may move its punctuation to
          // the next line, so it is checked again. The spacing is not
          // inserted again when the parts are processed.
          if (spacedBefore && splitAtLineEndPunctuation()) {
            i--;
          }
        }
      }
    } finally {
      for (const { node, placeholder } of deferred) {
        placeholder.replaceWith(node);
      }
    }
    for (const target of reshapeTargets) {
      if (
        splitBlockContainers.has(target) ||
        target.querySelector(
          "viv-ts-open, viv-ts-close, viv-ts-middle, viv-ts-thin-sp",
        )
      ) {
        reshapeBlockContainer(target);
      }
    }
    alignOutsideMarkers(checkPoints);
  }

  /**
   * Process the text spacing of the text node.
   * @param prevNode The text node before the text node, or the atomic inline
   *   before it, which is used only to check the line position since its text
   *   does not adjoin the text (CSS Text 4 § 8.4.1)
   * @param nextNode The text node after the text node, or the atomic inline
   *   after it
   * @returns `columnOver`: whether the text is beyond the column (see
   *   LayoutHelper.checkIfBeyondColumnBreaks()), and `spacedBefore`: whether
   *   the spacing of text-autospace is inserted before the text
   */
  private processTextSpacing(
    textNode: Text,
    isFirstAfterBreak: boolean,
    isFirstInBlock: boolean,
    isFirstAfterForcedLineBreak: boolean,
    isLastBeforeForcedLineBreak: boolean,
    isLastInBlock: boolean,
    prevNode: Node | null,
    nextNode: Node | null,
    spacing: Spacing,
    autospaceAt: (container: Element) => Autospace,
    vertical: boolean,
  ): { columnOver: number; spacedBefore: boolean } {
    const text = textNode.textContent;
    const document = textNode.ownerDocument;
    const { spacingTrim, nativeTrim, hangingPunctuation, lang } = spacing;
    let columnOver = 0;
    // The adjacent text, not an atomic inline
    const prevText = prevNode?.nodeType === Node.TEXT_NODE ? prevNode : null;
    const nextText = nextNode?.nodeType === Node.TEXT_NODE ? nextNode : null;

    // The client rects of the adjacent node: only the box of an atomic inline,
    // not the rects of its content, such as a ruby annotation
    function getClientRectsOfAdjacent(node: Node): DOMRectList {
      return node.nodeType === Node.ELEMENT_NODE
        ? (node as Element).getClientRects()
        : RangeClientRects.getClientRectsOfNode(node);
    }

    function isAtStartOfLine(): boolean {
      if (isFirstAfterBreak) {
        return true;
      }
      if (!prevNode) {
        return false;
      }
      const rect = RangeClientRects.getClientRectsOfNode(textNode)[0];
      if (!rect) {
        return false;
      }
      const prevRects = getClientRectsOfAdjacent(prevNode);
      const prevRect = prevRects[prevRects.length - 1];
      if (!prevRect) {
        return false;
      }
      columnOver ||= LayoutHelper.checkIfBeyondColumnBreaks(prevRect, vertical);
      return vertical
        ? rect.top < prevRect.top + prevRect.height - rect.width ||
            rect.left + rect.width < prevRect.left + rect.width / 10 ||
            rect.left > prevRect.left + prevRect.width - rect.width / 10
        : rect.left < prevRect.left + prevRect.width - rect.height ||
            rect.top > prevRect.top + prevRect.height - rect.height / 10 ||
            rect.top + rect.height < prevRect.top + rect.height / 10;
    }

    function isAtEndOfLine(): boolean {
      if (!nextNode) {
        return false;
      }
      const rect = RangeClientRects.getClientRectsOfNode(textNode)[0];
      if (!rect) {
        return false;
      }
      columnOver ||= LayoutHelper.checkIfBeyondColumnBreaks(rect, vertical);
      const nextRect = getClientRectsOfAdjacent(nextNode)[0];
      if (!nextRect) {
        return false;
      }
      return vertical
        ? rect.top + rect.height > nextRect.top + rect.width ||
            rect.left > nextRect.left + nextRect.width - rect.width / 10 ||
            rect.left + rect.width < nextRect.left + rect.width / 10
        : rect.left + rect.width > nextRect.left + rect.height ||
            rect.top + rect.height < nextRect.top + rect.height / 10 ||
            rect.top > nextRect.top + nextRect.height - rect.height / 10;
    }

    let chromiumVoTrFallbackOnly = false;
    let hangingFirst = false;
    let hangingLast = false;
    let hangingEnd = false;
    let tagName: "viv-ts-open" | "viv-ts-close" | "viv-ts-middle" | undefined;
    const needsChromiumVoTrFallback =
      spacing.chromiumVoTrFallback && isChromiumVoTrFallback(text, vertical);

    // Right-to-left text is supported only by hanging-punctuation `first` and
    // `last`, and CJK-specific spacing and hanging are left-to-right only
    // (see getTextDirection())
    let direction: "ltr" | "rtl" | null | undefined;
    function textDirection(): "ltr" | "rtl" | null {
      if (direction === undefined) {
        direction = getTextDirection(textNode);
      }
      return direction;
    }

    if (
      isFirstInBlock &&
      hangingPunctuation.first &&
      /^[\p{Ps}\p{Pf}\p{Pi}'"\u3000]\p{M}*$/u.test(text) &&
      textDirection() &&
      !hasInlineBorderOrPaddingAtEdge(
        textNode,
        "start",
        textDirection() === "rtl",
        vertical,
      )
    ) {
      // hanging-punctuation: first
      tagName = "viv-ts-open";
      hangingFirst = true;
    } else if (
      isLastInBlock &&
      hangingPunctuation.last &&
      /^[\p{Pe}\p{Pf}\p{Pi}'"]\p{M}*$/u.test(text) &&
      textDirection() &&
      !hasInlineBorderOrPaddingAtEdge(
        textNode,
        "end",
        textDirection() === "rtl",
        vertical,
      ) &&
      isAfterPrecedingCharacter(textNode, textDirection() === "rtl", vertical)
    ) {
      // hanging-punctuation: last
      tagName = "viv-ts-close";
      hangingLast = true;
    } else if (
      (hangingPunctuation.forceEnd || hangingPunctuation.allowEnd) &&
      /^[、。，．､｡]\p{M}*$/u.test(text) &&
      textDirection() === "ltr"
    ) {
      // hanging-punctuation: force-end | allow-end
      tagName = "viv-ts-close";
      hangingEnd = true;
    } else if (
      (nativeTrim
        ? // The browser sets it full-width at the start of the first line of
          // a block fragment, which may be continued from the previous column
          spacingTrim.spaceFirst &&
          isFirstAfterBreak &&
          !isFirstInBlock &&
          !isFirstAfterForcedLineBreak
        : spacingTrim.trimStart ||
          spacingTrim.spaceFirst ||
          spacingTrim.trimAdjacent) &&
      /^[‘“〝（［｛｟〈〈《「『【〔〖〘〚]\p{M}*$/u.test(text) &&
      textDirection() === "ltr"
    ) {
      // fullwidth opening punctuation
      tagName = "viv-ts-open";
    } else if (
      (nativeTrim
        ? // The browser does not set it half-width at the end of a line
          (spacingTrim.allowEnd &&
            isClosingMark(text, lang, vertical, textNode)) ||
          (spacingTrim.trimEnd &&
            isClosingPunctuation(text, lang, vertical, textNode))
        : (spacingTrim.trimEnd ||
            spacingTrim.allowEnd ||
            spacingTrim.trimAdjacent) &&
          isClosingPunctuation(text, lang, vertical, textNode)) &&
      textDirection() === "ltr"
    ) {
      // fullwidth closing punctuation
      tagName = "viv-ts-close";
    } else if (
      !nativeTrim &&
      spacingTrim.trimAll &&
      isMiddleDotPunctuation(text, lang, vertical, textNode) &&
      textDirection() === "ltr"
    ) {
      // fullwidth middle dot punctuation
      tagName = "viv-ts-middle";
    } else if (needsChromiumVoTrFallback) {
      tagName = getChromiumVoTrFallbackTagName(text);
      chromiumVoTrFallbackOnly = true;
    }

    if (tagName !== undefined) {
      if (textNode.parentElement?.localName === "viv-ts-inner") {
        // Already processed
        return { columnOver: 0, spacedBefore: false };
      }
      // Wrap the textNode as `<{tagName}><viv-ts-inner>{text}<viv-ts-inner></{tagName}>`
      const outerElem = document.createElement(tagName);
      const innerElem = document.createElement("viv-ts-inner");
      outerElem.appendChild(innerElem);
      textNode.before(outerElem);
      innerElem.appendChild(textNode);
      if (hangingFirst || hangingLast || hangingEnd) {
        // `text-align: justify` must not add space to the punctuation, whose
        // advance is measured below (not supported in Safari)
        innerElem.style.setProperty("text-justify", "none");
      }
      // The punctuation that may hang is marked with what the classes set
      // below do not change: with `trim-all`, it is set half-width where it
      // does not hang, and the fullwidth dot punctuation in Traditional
      // Chinese is centered when it is set half-width. This stays correct if
      // the line is fitted again after it is processed (see
      // VivliostylePolyfillCss).
      if (hangingEnd && spacingTrim.trimAll) {
        outerElem.setAttribute("data-viv-ts-trim-all", "");
      }
      if (
        hangingEnd &&
        isMiddleDotPunctuation(text, lang, vertical, textNode)
      ) {
        outerElem.setAttribute("data-viv-ts-middle", "");
      }

      if (needsChromiumVoTrFallback) {
        const textOrientation =
          document.defaultView.getComputedStyle(outerElem).textOrientation;
        if (textOrientation === "mixed") {
          innerElem.style.textOrientation = "sideways";
        }
      }

      if (chromiumVoTrFallbackOnly) {
        return { columnOver: 0, spacedBefore: false };
      }

      // Check if the punctuation is almost full width
      function checkFullWidth(elem: HTMLElement): boolean {
        const fontSize = parseFloat(
          document.defaultView.getComputedStyle(elem).fontSize,
        );
        const fullWidthThreshold = fontSize * 0.7;
        return (
          (vertical ? elem.offsetHeight : elem.offsetWidth) > fullWidthThreshold
        );
      }
      const isFullWidth = checkFullWidth(innerElem);

      // The full-width punctuation that may hang at the end of a line is
      // shifted by its advance instead of 1em (see VivliostylePolyfillCss),
      // since they differ in vertical text in Firefox, which rounds the
      // advance to whole pixels (Issue #2249)
      if (hangingEnd && isFullWidth) {
        const rect = innerElem.getBoundingClientRect();
        outerElem.style.setProperty(
          "--viv-ts-advance",
          `${vertical ? rect.height : rect.width}px`,
        );
      }

      // The position relative to the block container, which itself moves when
      // the number of its lines changes if it is, e.g., an inline-block, whose
      // last line is on the baseline (Issue #2972)
      let block: HTMLElement | null | undefined;
      function linePosition(): DOMRect {
        block ??= findBlockContainer(outerElem);
        const rect = outerElem.getBoundingClientRect();
        const blockRect = block?.getClientRects()[0];
        if (!blockRect) {
          return rect;
        }
        const { writingMode } = document.defaultView.getComputedStyle(block);
        const blockLeft = writingMode.endsWith("-rl")
          ? blockRect.right
          : blockRect.left;
        return new DOMRect(
          rect.left - blockLeft,
          rect.top - blockRect.top,
          rect.width,
          rect.height,
        );
      }

      function isOnLineAt(linePos: DOMRect): boolean {
        return !isOnDifferentLines(linePos, linePosition(), vertical);
      }

      // Set the closing punctuation half-width if it then moves to the end of
      // the previous line (allow-end). `viv-ts-auto` sets a space after it to
      // keep it full-width in the middle of a line, but the space does not
      // hang at the end of a line in nonwrapping text, so `viv-ts-trim` is
      // tried there.
      function trimIfMovedToLineEnd(isLast: boolean): void {
        // Font fallback and the added spacing can change the inline box's
        // ascent without moving it to another line. Comparing offsetTop (or
        // offsetLeft) exactly would retain an unnecessary wrapper, which can
        // itself change the punctuation's fallback font.
        const linePos = linePosition();
        outerElem.className = "viv-ts-auto";
        if (!isOnLineAt(linePos)) {
          return;
        }
        outerElem.className = "";
        if (isNonWrapping(document.defaultView.getComputedStyle(outerElem))) {
          outerElem.className = "viv-ts-trim";
          if (isOnLineAt(linePos) || (!isLast && !isAtEndOfLine())) {
            outerElem.className = "";
          }
        }
      }

      // The classes set below reduce the advance of the punctuation by
      // `--viv-ts-shift` (see VivliostylePolyfillCss): the closing
      // punctuation gets negative margin-inline-start, and its glyph is
      // shifted back to where it was with `position: relative`.
      // - Negative letter-spacing is not used, since browsers apply it on
      //   different sides of the glyph in RTL text, and CSS Text 4 does not
      //   apply it at the end of a line.
      // - Negative margin-inline-end is not used either, since Chromium
      //   wraps the line before the punctuation if it fits only after the
      //   reduction.
      // - An inline-block is not used, since it allows a line break before
      //   the punctuation, is reordered as a neutral character in bidi, and
      //   stops text decorations.

      // Set the advance of the punctuation to be cancelled by
      // hanging-punctuation `first` or `last`
      function setHangingShift(): void {
        const rect = innerElem.getBoundingClientRect();
        innerElem.style.setProperty(
          "--viv-ts-shift",
          `${vertical ? rect.height : rect.width}px`,
        );
      }

      if (isFullWidth || hangingFirst || hangingLast || hangingEnd) {
        if (tagName === "viv-ts-open") {
          if (hangingFirst) {
            setHangingShift();
            outerElem.className = "viv-hang-first";
          } else if (nativeTrim || spacingTrim.trimAll) {
            outerElem.className = "viv-ts-trim";
          } else if (isFirstInBlock || isFirstAfterForcedLineBreak) {
            if (spacingTrim.trimStart) {
              outerElem.className = "viv-ts-trim";
            } else {
              outerElem.className = "viv-ts-space";
            }
          } else if (
            !(spacingTrim.trimStart || spacingTrim.spaceFirst) &&
            isAtStartOfLine()
          ) {
            outerElem.className = "viv-ts-space";
          } else if (
            spacingTrim.trimAdjacent &&
            prevText &&
            /[\p{Ps}\p{Pi}\p{Pe}\p{Pf}\u00B7\u2027\u30FB\u3000：；、。，．]\p{M}*$/u.test(
              prevText.textContent,
            ) &&
            // exclude non-fullwidth closing punctuations (Issue #1003)
            (!/[\p{Pe}\p{Pf}]\p{M}*$/u.test(prevText.textContent) ||
              (prevText.parentElement?.localName === "viv-ts-inner" &&
                checkFullWidth(prevText.parentElement)))
          ) {
            outerElem.className = "viv-ts-trim";
          } else if (
            (spacingTrim.trimStart || spacingTrim.spaceFirst) &&
            isAtStartOfLine()
          ) {
            const linePos = linePosition();
            outerElem.className = "viv-ts-auto";
            if (isOnLineAt(linePos) && !isAtStartOfLine()) {
              // workaround for issues #1005 and #1010
              outerElem.className = "viv-ts-trim";
            }
          }
        } else if (tagName === "viv-ts-close") {
          if (hangingEnd && spacingTrim.trimAll && isFullWidth) {
            // With trim-all, whether the punctuation hangs at the end of a
            // line is determined with it set half-width, as it is elsewhere
            outerElem.className = "viv-ts-trim";
          }
          if (hangingLast) {
            setHangingShift();
            outerElem.className = "viv-hang-last";
          } else if (spacingTrim.trimAll && !hangingEnd) {
            outerElem.className = "viv-ts-trim";
          } else if (isLastInBlock || isLastBeforeForcedLineBreak) {
            const linePos = linePosition();
            if (hangingEnd) {
              outerElem.className = isFullWidth
                ? hangingPunctuation.allowEnd && spacingTrim.allowEnd
                  ? "viv-ts-auto"
                  : "viv-hang-end"
                : "viv-hang-end viv-hang-hw";
              if (hangingPunctuation.allowEnd && isOnLineAt(linePos)) {
                if (!isFullWidth) {
                  // The punctuation that is already half-width is not
                  // adjusted if it does not hang
                  outerElem.className = "";
                } else if (spacingTrim.trimEnd) {
                  outerElem.className = "viv-ts-trim";
                } else if (spacingTrim.allowEnd) {
                  outerElem.className = "viv-hang-end";
                  if (isOnLineAt(linePos)) {
                    outerElem.className = "";
                  }
                } else {
                  outerElem.className = "viv-ts-space";
                }
              }
            } else if (spacingTrim.trimEnd) {
              outerElem.className = "viv-ts-trim";
            } else if (spacingTrim.allowEnd) {
              trimIfMovedToLineEnd(true);
            } else {
              outerElem.className = "viv-ts-space";
            }
          } else if (
            nextText &&
            /^[\p{Pe}\p{Pf}\u00B7\u2027\u30FB\u3000：；、。，．]/u.test(
              nextText.textContent,
            )
          ) {
            if (isFullWidth && spacingTrim.trimAdjacent && !nativeTrim) {
              outerElem.className = "viv-ts-trim";
            }
          } else if (hangingEnd) {
            const atEnd = isAtEndOfLine();
            const atEndNoHang = atEnd && hangingPunctuation.allowEnd;
            if (!atEndNoHang) {
              outerElem.className = isFullWidth
                ? "viv-hang-end"
                : "viv-hang-end viv-hang-hw";
            }
            if (!isFullWidth) {
              if (!atEnd && !isAtEndOfLine()) {
                outerElem.className = "";
              }
            } else if (atEndNoHang && spacingTrim.trimEnd) {
              outerElem.className = "viv-ts-auto";
            } else if (!atEndNoHang && !isAtEndOfLine()) {
              outerElem.className = "";
            } else if (!atEnd && hangingPunctuation.allowEnd) {
              if (!spacingTrim.trimEnd) {
                outerElem.className = "viv-ts-space";
                if (!isAtEndOfLine()) {
                  if (spacingTrim.allowEnd) {
                    outerElem.className = "viv-ts-auto";
                    if (!isAtEndOfLine()) {
                      outerElem.className = "viv-hang-end";
                    }
                  } else {
                    outerElem.className = "viv-hang-end";
                  }
                }
              } else {
                outerElem.className = "viv-ts-auto";
                if (!isAtEndOfLine()) {
                  outerElem.className = "viv-hang-end";
                }
              }
            }
          } else if (spacingTrim.trimEnd || spacingTrim.allowEnd) {
            if (isAtEndOfLine()) {
              if (spacingTrim.allowEnd) {
                outerElem.className = "viv-ts-space";
              } else {
                outerElem.className = "viv-ts-auto";
              }
            } else {
              trimIfMovedToLineEnd(false);
            }
          }
          if (
            (outerElem.classList.contains("viv-ts-auto") ||
              outerElem.classList.contains("viv-hang-end")) &&
            !isLastInBlock &&
            !isLastBeforeForcedLineBreak &&
            nextText &&
            (NO_BREAK_AFTER_SPACE_PATTERN.test(nextText.textContent) ||
              hasWordJoinerBetween(outerElem, nextText)) &&
            !hasWbrBetween(outerElem, nextText) &&
            document.defaultView.getComputedStyle(outerElem).lineBreak !==
              "anywhere"
          ) {
            // The space set after the punctuation by these classes lets the
            // line break after it before any character, since browsers break
            // after a space, even where the line may not break without the
            // space (e.g., before U+2060 WORD JOINER). The punctuation that
            // the line may not break after is not at the end of a line.
            outerElem.className = "";
          }
          if (
            hangingEnd &&
            spacingTrim.trimAll &&
            isFullWidth &&
            (!outerElem.className || outerElem.className === "viv-ts-auto")
          ) {
            // With trim-all, the punctuation that does not hang is set
            // half-width as well. The space of `viv-ts-auto` is not used,
            // since it makes the punctuation full-width if the line is fitted
            // again and it is no longer at the end of the line.
            outerElem.className = "viv-ts-trim";
          }
        } else if (tagName === "viv-ts-middle") {
          outerElem.className = "viv-ts-trim";
        }
      }

      if (
        !outerElem.className &&
        // The wrapper of fullwidth punctuation is needed to check for the
        // trimming of the next punctuation by the polyfill (Issue #1003)
        (nativeTrim || !isFullWidth) &&
        !needsChromiumVoTrFallback
      ) {
        // Unwrap the punctuation that needs no adjustment (Issue #1562)
        outerElem.replaceWith(textNode);
      }
    }

    function checkUpright(elem: Element): boolean {
      const style = elem?.ownerDocument.defaultView?.getComputedStyle(elem);
      return (
        !!style &&
        (style.textOrientation === "upright" ||
          style.textCombineUpright === "all" ||
          style["-webkit-text-combine"] === "horizontal")
      );
    }

    // Insert the spacing of text-autospace at the boundary with the adjacent
    // text node. The spacing at element boundaries is determined by and
    // rendered within the innermost element that contains the boundary (CSS
    // Text 4 § 8.4). The boundary is processed with the text node on the
    // ideograph side. Return whether the spacing is inserted.
    function insertAutospace(adjacentNode: Node, isAfter: boolean): boolean {
      const type = isAfter
        ? getAutospaceType(text, adjacentNode.textContent)
        : getAutospaceType(adjacentNode.textContent, text);
      const container = type && getCommonAncestor(textNode, adjacentNode);
      if (!container) {
        return false;
      }
      const autospace = autospaceAt(container);
      if (
        !isAutospaceEnabled(autospace, type) ||
        (vertical &&
          adjacentNode.parentElement !== null &&
          checkUpright(adjacentNode.parentElement)) ||
        (isAfter
          ? checkNonZeroMarginBorderPadding(textNode, adjacentNode)
          : checkNonZeroMarginBorderPadding(adjacentNode, textNode))
      ) {
        return false;
      }
      // The native text-autospace is used only between adjacent text nodes
      // in the same element, since browsers differ at element boundaries:
      // Chromium may add the spacing to the following character instead of
      // the preceding one (e.g., if a space in another element precedes it in
      // the line), which leaves it at the start of the next line if the line
      // breaks there, does not remove it at the end of a line, and in
      // vertical text lays out a ruby base after the spacing overlapping the
      // preceding text; WebKit does not insert it at the start of an element
      // after text, even across an empty element or between text nodes (see
      // NativeTextSpacing), and puts the spacing at the end of an element
      // before the start of the element; Firefox determines it by the
      // following side. The spacing inserted here contains a space
      // character, which prevents the native one.
      if (
        (isAfter ? textNode.nextSibling : textNode.previousSibling) ===
          adjacentNode &&
        NativeTextSpacing.autospacesAcrossTextNodes(document) &&
        hasNativeAutospace(textNode.parentElement, type)
      ) {
        return false;
      }
      // At the boundaries of a ruby, no spacing is needed if the ruby
      // annotation wider than the base already keeps the text apart from the
      // base. Otherwise, an almost zero-width space (`viv-ts-zero`) stops the
      // overhang of the annotation if the annotation then keeps the text
      // apart, or the spacing is inserted.
      const precedingNode = (isAfter ? textNode : adjacentNode) as Text;
      const followingNode = (isAfter ? adjacentNode : textNode) as Text;
      const precedingRuby = findRuby(precedingNode, container);
      const followingRuby = findRuby(followingNode, container);
      const rubySpacing =
        (precedingRuby || followingRuby) &&
        checkRubyAnnotationSpacing(
          precedingNode,
          followingNode,
          precedingRuby,
          followingRuby,
          container,
          type,
        );
      if (rubySpacing === "apart") {
        return false;
      }
      let ref: ChildNode = textNode;
      while (ref.parentNode !== container) {
        ref = ref.parentElement;
      }
      const sibling = (isAfter ? ref.nextSibling : ref.previousSibling) as
        Element | undefined;
      if (sibling?.localName === "viv-ts-thin-sp") {
        // Already inserted before the text node was split
        return false;
      }
      // The word joiner polyfilled for wrap-before or wrap-after avoids the
      // line break at the boundary, not the spacing. Browsers do not apply
      // text-autospace across it, and break after a space even before it, so
      // the spacing is a no-break space there (`viv-ts-nobreak`).
      const noBreak = isAfter
        ? hasWordJoinerBetween(textNode, adjacentNode)
        : hasWordJoinerBetween(adjacentNode, textNode);
      const thinSp = document.createElement("viv-ts-thin-sp");
      if (rubySpacing === "block-overhang") {
        thinSp.classList.add("viv-ts-zero");
      }
      if (noBreak) {
        thinSp.classList.add("viv-ts-nobreak");
      }
      if (isAfter) {
        ref.after(thinSp);
        // Chromium does not break a line between a space in another element
        // and a ruby whose base starts with a letter or numeral, but does at
        // <wbr> before the space. <wbr> after the space would stop the ruby
        // annotation from overhanging the preceding text further.
        if (followingRuby && !noBreak) {
          thinSp.append(document.createElement("wbr"));
        }
      } else {
        ref.before(thinSp);
      }
      return true;
    }

    const spacedBefore =
      !!prevText &&
      IDEOGRAPH_START_PATTERN.test(text) &&
      insertAutospace(prevText, false);
    if (nextText && IDEOGRAPH_END_PATTERN.test(text)) {
      insertAutospace(nextText, true);
    }
    return { columnOver, spacedBefore };
  }

  registerHooks() {
    Plugin.registerHook(
      Plugin.HOOKS.POLYFILLED_INHERITED_PROPS,
      this.getPolyfilledInheritedProps.bind(this),
    );
    Plugin.registerHook(
      Plugin.HOOKS.POST_LAYOUT_BLOCK,
      this.postLayoutBlock.bind(this),
      true, // text-spacing must be processed before others (Issue #1105)
    );
  }
}

const textPolyfill = new TextSpacingPolyfill();
textPolyfill.registerHooks();

export function processGeneratedContent(
  element: HTMLElement,
  textAutospace: Css.Val,
  textSpacingTrim: Css.Val,
  hangingPunctuation: Css.Val,
  lang: string | null,
  vertical: boolean,
  textTransform?: Css.Val,
): void {
  textPolyfill.processGeneratedContent(
    element,
    textAutospace,
    textSpacingTrim,
    hangingPunctuation,
    lang,
    vertical,
    textTransform,
  );
}

// Restore the spacing context after a late counter/target-text replacement.
export function refreshGeneratedSpacing(
  element: HTMLElement,
  lang: string | null,
): void {
  const data = element.getAttribute("data-viv-generated-spacing");
  if (!data) return;
  const [auto, trim, hang, vertical] = JSON.parse(data);
  const keywords = (s: string) => {
    if (!s) return undefined;
    const values = s.split(" ").map(Css.getName);
    return values.length === 1 ? values[0] : new Css.SpaceList(values);
  };
  textPolyfill.processGeneratedContent(
    element,
    keywords(auto),
    keywords(trim),
    keywords(hang),
    lang,
    vertical,
    undefined,
    true,
  );
}
