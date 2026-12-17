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
 * @fileoverview CSS Writing Modes `text-combine-upright: digits` (Issue #2394).
 *
 * No browser supports `digits`, so the browser gets `none`, and the polyfill
 * wraps each combined run of digits in a `viv-tcy` element that has
 * `text-combine-upright: all`.
 */
import * as Css from "./css";

export const TCY_ELEMENT = "viv-tcy";

/**
 * The digits just before a view text node in its source text, when the text
 * node is resumed after a break in a run of digits, which is then not
 * combined (see TextSpacingPolyfill.postLayoutBlock())
 */
export const precedingDigits = new WeakMap<Text, string>();

/**
 * The maximum number of digits combined by the value, or 0 if the value is
 * not `digits`.
 */
export function digitsLimit(
  value: Css.Val | string | number | undefined,
): number {
  if (!value) return 0;
  const match = /^digits(?: (\d+))?$/i.exec(value.toString().trim());
  if (!match) return 0;
  const limit = match[1] ? parseInt(match[1], 10) : 2;
  // Integers outside the range 2-4 are invalid.
  return limit >= 2 && limit <= 4 ? limit : 0;
}

/**
 * Whether the text in the writing mode is in vertical typographic mode, in
 * which text-combine-upright has effect, not in the sideways writing modes.
 */
export function isVerticalTypographicMode(
  writingMode: string | null | undefined,
): boolean {
  return /^(vertical-|tb)/.test(writingMode ?? "");
}

export function browserValue(value: Css.Val): Css.Val {
  return digitsLimit(value) ? Css.ident.none : value;
}

/**
 * The [start, end) offsets of each maximal run of ASCII digits that has at
 * most `limit` digits. A run at the start or end of the text is excluded if
 * the adjacent text continues it (see `before` and `after`), since the run
 * then crosses a box boundary.
 */
export function findDigitRuns(
  text: string,
  limit: number,
  before = "",
  after = "",
): [number, number][] {
  const runs: [number, number][] = [];
  if (!limit) return runs;
  for (const match of text.matchAll(/[0-9]+/g)) {
    const start = match.index;
    const end = start + match[0].length;
    if (
      end - start > limit ||
      (start === 0 && /[0-9]$/.test(before)) ||
      (end === text.length && /^[0-9]/.test(after))
    ) {
      continue;
    }
    runs.push([start, end]);
  }
  return runs;
}
