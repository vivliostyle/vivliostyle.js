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
 * @fileoverview CSS Text full-width transformation.
 */
import * as Base from "./base";
import * as Css from "./css";
import * as TextCombineUpright from "./text-combine-upright";

export function isFullWidth(
  value: Css.Val | string | number | undefined,
): boolean {
  return !!value && /(?:^| )full-width(?: |$)/i.test(value.toString());
}

// WebKit transforms spaces before white-space collapsing (Issue #2393).
export const nativeFullWidth =
  Base.browserType !== "webkit" &&
  typeof CSS !== "undefined" &&
  CSS.supports("text-transform", "full-width");

export function browserValue(value: Css.Val): Css.Val {
  if (nativeFullWidth || !isFullWidth(value)) {
    return value;
  }
  // Keep the case transform, resetting any inherited transform if needed.
  const remaining = value
    .toString()
    .toLowerCase()
    .split(" ")
    .filter((v) => v !== "full-width");
  return remaining.length
    ? new Css.SpaceList(remaining.map(Css.getName))
    : Css.ident.none;
}

/**
 * The browser can case-map fullwidth Latin letters directly. Handle cases
 * that instead produce narrow Latin letters (including expansions like
 * ß -> SS) before mapping widths. Do this during text preprocessing so
 * pagination accounts for changes in length.
 */
export function prepareCase(
  text: string,
  value: Css.Val | string | number | undefined,
  lang: string | null,
  previous?: () => string,
  mapping?: { source?: string[] },
): string {
  if (!isFullWidth(value)) return text;
  const transform = value.toString().toLowerCase();
  const lithuanian = /^lt(-|$)/i.test(lang);
  const turkic = /^(tr|az)(-|$)/i.test(lang);
  let copied = 0;
  function map(ch: string, offset: number, result: string): string {
    if (mapping && ch !== result) {
      const source = (mapping.source ??= []);
      while (copied < offset) source.push(text[copied++]);
      source.push(ch);
      for (let i = 1; i < result.length; i++) source.push("");
      copied += ch.length;
    }
    return result;
  }
  function finish(result: string): string {
    if (mapping?.source) {
      while (copied < text.length) mapping.source.push(text[copied++]);
    }
    return result;
  }
  if (transform.includes("lowercase")) {
    return finish(
      text.replace(
        lithuanian
          ? /[IJĮÌÍĨ]\p{M}*|[İK]/gu
          : turkic
            ? /I\p{M}*|[İK]/gu
            : /[İK]/g,
        (ch, offset) =>
          map(
            ch,
            offset,
            lithuanian
              ? ch.toLocaleLowerCase("lt")
              : turkic
                ? ch.toLocaleLowerCase("tr")
                : ch.toLowerCase(),
          ),
      ),
    );
  }
  const capitalize = transform.includes("capitalize");
  if (!capitalize && !transform.includes("uppercase")) return text;
  return finish(
    text.replace(/[ißıŉſǰẖ-ẚﬀ-ﬆ]/g, (ch, offset) => {
      if (ch === "i" && !turkic) return ch;
      if (
        capitalize &&
        /[\p{L}\p{N}\p{M}]$/u.test(
          offset
            ? text.slice(Math.max(0, offset - 2), offset)
            : (previous?.() ?? ""),
        )
      )
        return ch;
      const upper = turkic && ch === "i" ? "İ" : ch.toUpperCase();
      return map(
        ch,
        offset,
        capitalize && ch !== "ŉ"
          ? upper[0] + upper.slice(1).toLowerCase()
          : upper,
      );
    }),
  );
}

// Unicode <wide> and <narrow> decomposition mappings outside ASCII.
// Use only the width mapping, not NFKC, which would also change other
// characters (e.g. the compatibility jamo) and compose kana with dakuten.
const wideForms = new Map<string, string>();
function addRange(start: number, forms: string): void {
  for (const form of forms) {
    wideForms.set(String.fromCharCode(start++), form);
  }
}
addRange(
  0xff61,
  "。「」、・ヲァィゥェォャュョッーアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン\u3099\u309a",
);
addRange(
  0xffa0,
  "\u3164ㄱㄲㄳㄴㄵㄶㄷㄸㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅃㅄㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ",
);
addRange(0xffc2, "ㅏㅐㅑㅒㅓㅔ");
addRange(0xffca, "ㅕㅖㅗㅘㅙㅚ");
addRange(0xffd2, "ㅛㅜㅝㅞㅟㅠ");
addRange(0xffda, "ㅡㅢㅣ");
addRange(0xffe8, "│←↑→↓■○");
for (const [i, char] of Array.from("¢£¬¯¦¥₩").entries()) {
  wideForms.set(char, String.fromCharCode(0xffe0 + i));
}
wideForms.set("⦅", "｟");
wideForms.set("⦆", "｠");

/**
 * Transform the view, leaving the source and its UTF-16 offsets intact.
 * Even with native support the spacing polyfill must see the transformed
 * letters, digits and punctuation before deciding where to split the text.
 */
export function toFullWidth(
  text: string,
  preserveSpaces: boolean,
  combinedDigits = 0,
): string {
  // With `text-combine-upright: digits`, the runs of more than one digit
  // that are combined keep their ASCII digits, while a lone digit is
  // transformed (CSS Writing Modes 4 § 9.1.3.1).
  const kept = new Set<number>();
  for (const [start, end] of TextCombineUpright.findDigitRuns(
    text,
    combinedDigits,
  )) {
    if (end - start > 1) {
      for (let i = start; i < end; i++) kept.add(i);
    }
  }
  return text.replace(/[ -~¢£¬¯¦¥₩⦅⦆\uff61-\uffee]/g, (ch, offset) => {
    if (kept.has(offset)) {
      return ch;
    }
    if (ch === " ") {
      return preserveSpaces ? "\u3000" : ch;
    }
    const code = ch.charCodeAt(0);
    return code <= 0x7e
      ? String.fromCharCode(code + 0xfee0)
      : (wideForms.get(ch) ?? ch);
  });
}

// Native markers have no view text nodes. Convert just their strings
// before WebKit derives its list-style-type fallback.
export function transformMarker(
  content: Css.Val,
  transform: Css.Val | string | number,
  lang: string | null,
  whitespace = "pre",
): Css.Val {
  if (content instanceof Css.SpaceList) {
    const items: Css.Val[] = [];
    for (const item of content.values) {
      const last = items.at(-1);
      if (item instanceof Css.Str && last instanceof Css.Str) {
        items[items.length - 1] = new Css.Str(last.str + item.str);
      } else items.push(item);
    }
    return new Css.SpaceList(
      items.map((item) => transformMarker(item, transform, lang, whitespace)),
    );
  }
  if (!(content instanceof Css.Str)) return content;
  let text = content.str;
  if (whitespace === "normal" || whitespace === "nowrap")
    text = text.replace(/[ \t\n\r]+/g, " ");
  if (whitespace === "pre-line") text = text.replace(/[ \t]+/g, " ");
  return new Css.Str(toFullWidth(prepareCase(text, transform, lang), true));
}
