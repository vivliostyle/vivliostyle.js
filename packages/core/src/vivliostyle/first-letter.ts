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

// TODO: Tailor the typographic character unit to the content language for
// languages other than Japanese and English (e.g. the Dutch "ij"):
// https://drafts.csswg.org/css-pseudo-4/#first-letter-pattern
const typographicCharacterUnitSegmenter = new Intl.Segmenter(undefined, {
  granularity: "grapheme",
});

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
 * Returns the first-letter text that `text` starts with: the first letter,
 * which is a typographic character unit of the Letter, Number or Symbol
 * general categories, together with the punctuation before and after it and
 * the white space leading to it. Returns an empty string if `text` does not
 * start with a first-letter text.
 *
 * https://drafts.csswg.org/css-pseudo-4/#first-letter-pattern
 *
 * @param text The text at the start of the first formatted line of a block.
 * @param lineBreaksPreserved Whether the white space processing of `text`
 *     preserves its line breaks. The text after a preserved line break is not
 *     on the first formatted line.
 */
export function firstLetterText(
  text: string,
  lineBreaksPreserved = false,
): string {
  let end = 0;
  let firstLetterSeen = false;
  let punctuationSeen = false;
  for (const {
    segment: unit,
    index,
  } of typographicCharacterUnitSegmenter.segment(text)) {
    if (!firstLetterSeen) {
      if (FIRST_LETTER_UNIT.test(unit)) {
        firstLetterSeen = true;
        end = index + unit.length;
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
