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
 *
 * @fileoverview FirstLetter - Text of the ::first-letter pseudo-element.
 */

const typographicCharacterUnitSegmenter = new Intl.Segmenter(undefined, {
  granularity: "grapheme",
});

// TODO: Add the letter combinations of other languages. The Dutch "ij" is the
// example that the specification gives:
// https://drafts.csswg.org/css-pseudo-4/#first-letter-pattern
const FIRST_LETTER_COMBINATIONS_BY_PRIMARY_LANGUAGE = new Map([
  ["nl", /^(?:ij|IJ)$/],
]);

/**
 * The Unicode properties of a typographic character unit are those of the
 * base character of its grapheme cluster, except that a cluster with an
 * enclosing mark is a symbol (So) and a cluster of marks on a space separator
 * is a symbol (Sk):
 * https://drafts.csswg.org/css-text-3/#character-properties
 */
const FIRST_LETTER_UNIT = /\p{Me}|^[\p{L}\p{N}\p{S}]|^\p{Zs}./su;
const PUNCTUATION_UNIT = /^\p{P}/u;
const OPENING_OR_DASH_PUNCTUATION_UNIT = /^[\p{Ps}\p{Pd}]/u;
const SPACE_SEPARATOR_UNIT = /^\p{Zs}$/u;
const WHITE_SPACE_UNIT = /^[ \t\r\n\f]+$/;
const LINE_BREAK = /[\r\n\f]/;
const IDEOGRAPHIC_SPACE = "\u3000";
const WORD_SEPARATOR_SPACES = [" ", "\u00a0"];

/**
 * The properties of a text that its first-letter text depends on.
 */
export type FirstLetterOptions = {
  /**
   * The content language of the text as a BCP 47 language tag. A letter
   * combination that the language treats as one letter, such as the Dutch
   * "ij", is taken as the first letter.
   */
  lang?: string | null;
  /**
   * Whether the white space processing of the text preserves its line breaks.
   * The text after a preserved line break is not on the first formatted line.
   */
  lineBreaksPreserved?: boolean;
};

/**
 * Returns the first-letter text that `text` starts with: the first letter,
 * which is a typographic character unit of the Letter, Number or Symbol
 * general categories, together with the punctuation before and after it and
 * the white space leading to it. Returns an empty string if `text` does not
 * start with a first-letter text.
 *
 * https://drafts.csswg.org/css-pseudo-4/#first-letter-pattern
 *
 * @param text The text at the start of the first formatted line of a block.
 */
export function firstLetterText(
  text: string,
  { lang = null, lineBreaksPreserved = false }: FirstLetterOptions = {},
): string {
  const letterCombination =
    lang &&
    FIRST_LETTER_COMBINATIONS_BY_PRIMARY_LANGUAGE.get(
      lang.split("-")[0].toLowerCase(),
    );
  let end = 0;
  let firstLetter = "";
  let firstLetterEnd = 0;
  let punctuationSeen = false;
  for (const {
    segment: unit,
    index,
  } of typographicCharacterUnitSegmenter.segment(text)) {
    if (!firstLetter) {
      if (FIRST_LETTER_UNIT.test(unit)) {
        firstLetter = unit;
        firstLetterEnd = end = index + unit.length;
      } else if (PUNCTUATION_UNIT.test(unit)) {
        punctuationSeen = true;
      } else if (WHITE_SPACE_UNIT.test(unit)) {
        if (lineBreaksPreserved && LINE_BREAK.test(unit)) {
          return "";
        }
      } else if (
        !SPACE_SEPARATOR_UNIT.test(unit) ||
        (punctuationSeen && unit === IDEOGRAPHIC_SPACE)
      ) {
        return "";
      }
    } else if (
      letterCombination &&
      index === firstLetterEnd &&
      letterCombination.test(firstLetter + unit)
    ) {
      firstLetter += unit;
      firstLetterEnd = end = index + unit.length;
    } else if (FIRST_LETTER_UNIT.test(unit)) {
      break;
    } else if (PUNCTUATION_UNIT.test(unit)) {
      if (OPENING_OR_DASH_PUNCTUATION_UNIT.test(unit)) {
        break;
      }
      end = index + unit.length;
    } else if (
      !SPACE_SEPARATOR_UNIT.test(unit) ||
      unit === IDEOGRAPHIC_SPACE ||
      WORD_SEPARATOR_SPACES.includes(unit)
    ) {
      break;
    }
  }
  return text.slice(0, end);
}

/**
 * Whether the text has only white space and punctuation that can precede the
 * first letter in the first-letter text, so that the first letter can be in
 * the text after it, e.g., in another inline element. (Issue #2698)
 */
export function canPrecedeFirstLetter(
  text: string,
  lineBreaksPreserved = false,
): boolean {
  const options = { lineBreaksPreserved };
  return (
    !firstLetterText(text, options) && !!firstLetterText(text + "a", options)
  );
}
