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

import { VivliostylePolyfillCss } from "../../../src/vivliostyle/assets";
import * as Css from "../../../src/vivliostyle/css";
import * as Counters from "../../../src/vivliostyle/counters";
import { Column, TextNodeBreaker } from "../../../src/vivliostyle/layout";
import * as NativeTextSpacing from "../../../src/vivliostyle/native-text-spacing";
import {
  transformGeneratedContent,
  TextSpacingPolyfill,
  splitCheckPoint,
} from "../../../src/vivliostyle/text-polyfill";
import * as Task from "../../../src/vivliostyle/task";
import * as TextTransform from "../../../src/vivliostyle/text-transform";
import { ViewFactory } from "../../../src/vivliostyle/vgen";
import * as Vtree from "../../../src/vivliostyle/vtree";
import notoSerifCjkJpSubset from "../../files/fonts/NotoSerifCJKjp/noto-serif-cjk-jp-subset.woff2";

describe("text-polyfill", function () {
  const polyfill = new TextSpacingPolyfill();
  // The inline style is not kept if the browser does not support it
  const hasTrimProperty = CSS.supports("text-spacing-trim", "normal");
  const cjkFontFamily = "Noto Serif CJK JP Subset";
  let cjkFontFace;
  let element;

  const defaultProps = {
    "text-autospace": "no-autospace",
    "text-spacing-trim": "space-all",
    "hanging-punctuation": "none",
  };

  const textRunRoundingAllowance = "1px";

  /**
   * Create check points for the view element, whose children are text nodes
   * or inline elements having text nodes. The text-spacing properties of the
   * inline elements are given by `data-props` attributes in JSON.
   */
  function createCheckPoints(
    props = {},
    { lang = "ja", vertical = false } = {},
  ) {
    const blockContext = new Vtree.NodeContext(
      document.createElement("p"),
      null,
      0,
    );
    blockContext.viewNode = element;
    blockContext.inline = false;
    blockContext.display = "block";
    blockContext.lang = lang;
    blockContext.vertical = vertical;
    blockContext.inheritedProps = { ...defaultProps, ...props };
    const points = [];
    let boxOffset = 1;
    function visit(viewNode, parentContext) {
      for (const child of Array.from(viewNode.childNodes)) {
        if (child.nodeType === Node.TEXT_NODE) {
          const source = document.createTextNode(child.data);
          const point = new Vtree.NodeContext(source, parentContext, boxOffset);
          point.viewNode = child;
          points.push(point);
          boxOffset += child.length;
          const after = point.copy().modify();
          after.after = true;
          after.boxOffset = boxOffset++;
          points.push(after);
        } else {
          const context = new Vtree.NodeContext(
            document.createElement(child.localName),
            parentContext,
            boxOffset++,
          );
          context.viewNode = child;
          context.inline = true;
          context.display = child.style.display || null;
          context.inheritedProps = {
            ...parentContext.inheritedProps,
            ...JSON.parse(child.dataset.props ?? "{}"),
          };
          points.push(context);
          visit(child, context);
          const after = context.copy().modify();
          after.after = true;
          after.boxOffset = boxOffset++;
          points.push(after);
        }
      }
    }
    visit(element, blockContext);
    return { blockContext, points };
  }

  function layout(html, props) {
    element.innerHTML = html;
    const { blockContext, points } = createCheckPoints(props);
    polyfill.postLayoutBlock(blockContext, points);
    return points;
  }

  beforeAll(async function () {
    cjkFontFace = document.createElement("style");
    cjkFontFace.textContent = `@font-face {
      font-family: "${cjkFontFamily}";
      src: url("${notoSerifCjkJpSubset}") format("woff2");
    }`;
    document.head.appendChild(cjkFontFace);
    await document.fonts.load(`16px "${cjkFontFamily}"`);
  });

  afterAll(function () {
    cjkFontFace.remove();
  });

  beforeEach(function () {
    element = document.createElement("p");
    element.lang = "ja";
    element.style.cssText = `font:16px "${cjkFontFamily}",serif;width:20em`;
    document.body.appendChild(element);
  });

  afterEach(function () {
    element.remove();
  });

  describe("native text spacing and fallback", function () {
    it("does not split text when all spacing is disabled, even without native support", function () {
      spyOn(CSS, "supports").and.returnValue(false);
      const points = layout("「日本語」ABCと123、“Latin”。");
      expect(element.childNodes.length).toBe(1);
      expect(element.textContent).toBe("「日本語」ABCと123、“Latin”。");
      expect(points.length).toBe(2);
    });

    it("uses native autospace without inserting thin spaces or splitting text", function () {
      if (!NativeTextSpacing.supportsAutospace(document, "normal")) {
        pending("native autospace unavailable");
      }
      layout("日本語ABC日本語123", { "text-autospace": "normal" });
      expect(element.style.getPropertyValue("text-autospace")).toBe("normal");
      expect(element.childNodes.length).toBe(1);
    });

    it("sets the spacing of an element with display: contents on its parent box (Issue #2608)", function () {
      const properties = hasTrimProperty
        ? ["text-autospace", "text-spacing-trim"]
        : ["text-autospace"];
      const normal = {
        "text-autospace": "normal",
        "text-spacing-trim": "normal",
      };
      const values = () =>
        properties.map((name) => element.style.getPropertyValue(name));
      const contents = (html, props = {}) =>
        `<span style="display: contents" data-props='${JSON.stringify(props)}'>${html}</span>`;
      const reset = () =>
        properties.forEach((name) => element.style.removeProperty(name));

      layout(contents("Text"), normal);
      const childStyle = element.firstChild.style;
      expect(values()).toEqual(
        properties.map((name) => childStyle.getPropertyValue(name)),
      );
      expect(values()[0]).toBe(
        CSS.supports("text-autospace", "normal") ? "normal" : "",
      );

      reset();
      layout(contents(contents("Text")), normal);
      expect(values()[0]).toBe(childStyle.getPropertyValue("text-autospace"));

      // The same values written in another way, or the initial values
      for (const value of ["NORMAL", undefined]) {
        reset();
        layout(contents("Text", { "text-autospace": value ?? "normal" }), {
          ...normal,
          "text-autospace": value === undefined ? value : "normal",
        });
        expect(values()[0]).toBe(childStyle.getPropertyValue("text-autospace"));
      }

      // The parent has other text spacing
      reset();
      layout(contents("Text", normal));
      expect(values().join("")).toBe("");

      // Not display: contents
      layout("<span>Text</span>", normal);
      expect(values().join("")).toBe("");

      // The parent has its own text
      layout(`${contents("Text", normal)}Text`);
      expect(values()[0]).toBe(
        CSS.supports("text-autospace", "normal") ? "no-autospace" : "",
      );
    });

    it("keeps the source offset of the after check point of split text", function () {
      spyOn(CSS, "supports").and.callFake(
        (property, value) => value !== "ideograph-alpha",
      );
      const points = layout("日本ABC", { "text-autospace": "ideograph-alpha" });
      const after = points.find(
        (p) => p.after && p.viewNode.nodeType === Node.TEXT_NODE,
      );
      expect(after.viewNode.data).toBe("ABC");
      // A break after the text, e.g. at the end of a table cell, is after
      // the whole source text
      const nodeContext = TextNodeBreaker.instance.breakTextNode(
        after.viewNode,
        after,
        after.boxOffset,
        points,
        points.indexOf(after),
        false,
      );
      expect(nodeContext.offsetInNode).toBe(5);
    });

    it("falls back for an unsupported autospace value", function () {
      spyOn(CSS, "supports").and.callFake(
        (property, value) => value !== "ideograph-alpha",
      );
      layout("日本語ABC日本語123", { "text-autospace": "ideograph-alpha" });
      expect(element.style.getPropertyValue("text-autospace")).toBe(
        "no-autospace",
      );
      expect(element.querySelectorAll("viv-ts-thin-sp").length).toBe(2);
      expect(element.textContent).toBe("日本語ABC日本語123");
    });

    it("does not split punctuation for an autospace-only fallback", function () {
      spyOn(CSS, "supports").and.returnValue(false);
      layout("「日本語ABC」。", { "text-autospace": "ideograph-alpha" });
      expect(element.childNodes.length).toBe(3);
      expect(element.firstChild.data).toBe("「日本語");
      expect(element.lastChild.data).toBe("ABC」。");
    });

    it("processes hanging punctuation with or without native trimming", function () {
      element.textContent = "「日本語」";
      const native = NativeTextSpacing.supportsTrim(
        element,
        "trim-start",
        "ja",
        false,
      );
      layout("「日本語」「日本語」", {
        "text-spacing-trim": "trim-both",
        "hanging-punctuation": new Css.SpaceList([
          Css.getName("first"),
          Css.getName("last"),
        ]),
      });
      if (hasTrimProperty) {
        expect(element.style.getPropertyValue("text-spacing-trim")).toBe(
          native ? "trim-start" : "space-all",
        );
      }
      const opens = element.querySelectorAll("viv-ts-open");
      const closes = element.querySelectorAll("viv-ts-close");
      expect(opens[0].className).toBe("viv-hang-first");
      expect(closes[closes.length - 1].className).toBe("viv-hang-last");
      if (native) {
        // Only the hanging punctuation is processed by the polyfill
        expect(opens.length).toBe(1);
        expect(closes.length).toBe(1);
        expect(element.childNodes.length).toBe(3);
      }
    });

    it("falls back throughout the inline formatting context", function () {
      if (!hasTrimProperty) {
        pending("text-spacing-trim unavailable");
      }
      // `space-end` has no native equivalent
      layout(
        '「日本語」<span data-props=\'{"text-spacing-trim":"normal"}\'>「日本語」</span>',
        {
          "text-spacing-trim": new Css.SpaceList([
            Css.getName("trim-start"),
            Css.getName("space-end"),
          ]),
        },
      );
      expect(element.style.getPropertyValue("text-spacing-trim")).toBe(
        "space-all",
      );
      expect(
        element
          .querySelector("span")
          .style.getPropertyValue("text-spacing-trim"),
      ).toBe("space-all");
    });

    it("does not retain line-end wrappers after fallback-font ascent changes", function () {
      element.lang = "en";
      element.style.cssText = "font:25px Times,serif;width:400px";
      const style = document.createElement("style");
      style.textContent = VivliostylePolyfillCss;
      document.head.appendChild(style);
      try {
        element.textContent = "贰、陆、";
        if (!NativeTextSpacing.supportsTrim(element, "normal", "en", false)) {
          pending("native text-spacing-trim unavailable");
        }
        for (const text of ["贰、", "陆、"]) {
          element.textContent = text;
          const { blockContext, points } = createCheckPoints(
            { "text-spacing-trim": "normal" },
            { lang: "en" },
          );
          polyfill.postLayoutBlock(blockContext, points);
          expect(element.querySelector("viv-ts-close")).toBeNull();
          expect(element.textContent).toBe(text);
        }
      } finally {
        style.remove();
      }
    });

    it("inserts spacing that does not need more space in the block direction (Issue #2897)", async function () {
      const style = document.createElement("style");
      style.textContent = VivliostylePolyfillCss;
      document.head.appendChild(style);
      try {
        await document.fonts.load('16px "-viv-ts-sp"');
        for (const writingMode of [
          "horizontal-tb",
          "vertical-rl",
          "vertical-lr",
        ]) {
          for (const className of ["", "viv-ts-nobreak", "viv-ts-zero"]) {
            // 10 lines in a column with the size of 10 lines
            element.style.cssText = `writing-mode: ${writingMode}; font: 16px/24px serif; block-size: 240px; inline-size: 100px; column-count: 1; column-gap: 500px; column-fill: auto; orphans: 1; widows: 1`;
            element.innerHTML =
              `<div>あ<viv-ts-thin-sp class="${className}"></viv-ts-thin-sp>1</div>`.repeat(
                10,
              );
            const starts = Array.from(element.children, (line) => {
              const rect = line.getBoundingClientRect();
              return writingMode === "horizontal-tb" ? rect.left : rect.top;
            });
            expect(Math.max(...starts) - Math.min(...starts))
              .withContext(`${writingMode} ${className}`)
              .toBe(0);
          }
        }
      } finally {
        style.remove();
      }
    });

    it("uses native trim-start for trim-both", function () {
      element.textContent = "「日本語」";
      if (!NativeTextSpacing.supportsTrim(element, "trim-start", "ja", false)) {
        pending("native text-spacing-trim unavailable");
      }
      layout("「日本語」「日本語」", { "text-spacing-trim": "trim-both" });
      expect(element.style.getPropertyValue("text-spacing-trim")).toBe(
        "trim-start",
      );
      // The closing punctuation at the end of the line is set half-width
      expect(element.querySelector("viv-ts-close").className).toBe(
        "viv-ts-trim",
      );
      expect(element.querySelector("viv-ts-open")).toBeNull();
    });

    it("does not trim the closing punctuation set half-width by the polyfill again", function () {
      element.style.width = "auto";
      element.textContent = "」";
      if (!NativeTextSpacing.supportsTrim(element, "trim-start", "ja", false)) {
        pending("native text-spacing-trim unavailable");
      }
      // The last two characters do not fit on the first line even with the
      // closing bracket at half-width, but would if the browser also set it
      // half-width at the end of the line (allow-end)
      const probe = document.createElement("span");
      probe.style.whiteSpace = "nowrap";
      probe.textContent = "あいうえおかきくけこ";
      element.replaceChildren(probe);
      const width = probe.getBoundingClientRect().width;
      element.style.width = `${width + 4}px`;
      const style = document.createElement("style");
      style.textContent = VivliostylePolyfillCss;
      document.head.appendChild(style);
      try {
        layout("あいうえおかきくけこ」", { "text-spacing-trim": "trim-both" });
        const close = element.querySelector("viv-ts-close");
        expect(close?.className).toBe("viv-ts-trim");
        const range = document.createRange();
        range.setStart(element.firstChild, 0);
        range.setEnd(element.firstChild, 1);
        const firstCharacter = range.getBoundingClientRect();
        expect(close.getBoundingClientRect().top).toBeGreaterThan(
          (firstCharacter.top + firstCharacter.bottom) / 2,
        );
      } finally {
        style.remove();
      }
    });

    it("processes a block laid out beyond the column to the end", function () {
      spyOn(CSS, "supports").and.returnValue(false);
      // The block is in the next column as a whole (e.g., moved there by
      // `break-inside: avoid`), and may fit in the column after processing
      element.style.position = "absolute";
      element.style.left = "100000px";
      layout("あいう「えお」かき「くけ」こ", { "text-spacing-trim": "normal" });
      expect(element.querySelectorAll("viv-ts-open").length).toBe(2);
      expect(element.querySelectorAll("viv-ts-close").length).toBe(2);
    });

    it("stops processing at the text beyond the column in a block starting in the column", function () {
      spyOn(CSS, "supports").and.returnValue(false);
      // The text beyond the column is processed again in the next column
      // (Issue #1256)
      layout(
        'あいう「えお」<span style="position:relative;left:100000px">か「き」く</span>',
        { "text-spacing-trim": "normal" },
      );
      expect(element.querySelectorAll("viv-ts-open").length).toBe(2);
      expect(element.querySelectorAll("viv-ts-close").length).toBe(1);
    });

    it("does not measure the text detached beyond the lookahead", function () {
      spyOn(CSS, "supports").and.returnValue(false);
      element.append("日本語。", "次の文");
      const { blockContext, points } = createCheckPoints({
        "text-spacing-trim": "normal",
      });
      // The text after the full stop is detached as a deferred tail
      element.lastChild.remove();
      expect(() =>
        polyfill.postLayoutBlock(blockContext, points),
      ).not.toThrow();
    });

    /**
     * Check that the full stop after the text is set half-width at the end of
     * the line, where it fits only at half-width (allow-end) and the run of
     * the text that may not be separated from it by a line break moves to the
     * next line otherwise.
     * @param html the HTML of the text, if it has markup
     * @param className the class of the punctuation set half-width
     */
    function expectHalfWidthAtLineEnd(
      firstLine,
      nextLine,
      html = `${firstLine}。${nextLine}`,
      className = "viv-ts-auto",
    ) {
      element.style.width = "auto";
      element.textContent = "。";
      if (!NativeTextSpacing.supportsTrim(element, "normal", "ja", false)) {
        pending("native text-spacing-trim unavailable");
      }
      const probe = document.createElement("span");
      probe.style.whiteSpace = "nowrap";
      probe.textContent = firstLine;
      element.replaceChildren(probe);
      const width = probe.getBoundingClientRect().width;
      element.style.width = `${width + 8.5}px`;
      // The polyfill styles the punctuation by the class
      const style = document.createElement("style");
      style.textContent = VivliostylePolyfillCss;
      document.head.appendChild(style);
      try {
        layout(html, {
          "text-autospace": "no-autospace",
          "text-spacing-trim": "normal",
        });
        const close = Array.from(element.querySelectorAll("viv-ts-close")).find(
          (elem) => elem.textContent === "。",
        );
        expect(close?.className).toBe(className);
        const range = document.createRange();
        range.selectNodeContents(element.firstChild);
        expect(close.getBoundingClientRect().top).toBeCloseTo(
          range.getBoundingClientRect().top,
          0,
        );
      } finally {
        style.remove();
      }
    }

    it("sets the punctuation after an unbreakable word half-width at the end of a line", function () {
      expectHalfWidthAtLineEnd("あいうえおかabcdef", "さしすせそ");
    });

    it("sets the punctuation after words joined by a no-break space half-width at the end of a line", function () {
      expectHalfWidthAtLineEnd("あいうえおかabc\u00A0def", "さしすせそ");
    });

    it("sets the punctuation after ideographs with keep-all half-width at the end of a line", function () {
      element.style.wordBreak = "keep-all";
      expectHalfWidthAtLineEnd("さしすせそ、あいうえおかきくけ", "たちつてと");
    });

    it("sets the punctuation in nonwrapping text half-width at the end of a line", function () {
      // The space after the punctuation set by `viv-ts-auto` does not hang at
      // the end of a line in nonwrapping text
      expectHalfWidthAtLineEnd(
        "ああいうえおかきくけ",
        "さしす",
        'ああ<span style="white-space:nowrap">いうえおかきくけ。</span>さしす',
        "viv-ts-trim",
      );
    });

    it("sets the punctuation half-width at the end of a line after inserting the spacing before the text", async function () {
      element.style.width = "auto";
      element.textContent = "。";
      if (!NativeTextSpacing.supportsTrim(element, "normal", "ja", false)) {
        pending("native text-spacing-trim unavailable");
      }
      // The full stop fits at full width until the spacing is inserted at the
      // boundary between `A` and `あ`, where the native text-autospace does
      // not insert it
      const probe = document.createElement("span");
      probe.style.whiteSpace = "nowrap";
      probe.innerHTML = "<code>A</code>あいうえおかきく。";
      element.replaceChildren(probe);
      const width = probe.getBoundingClientRect().width;
      element.style.width = `${width + 1}px`;
      const style = document.createElement("style");
      style.textContent = VivliostylePolyfillCss;
      document.head.appendChild(style);
      try {
        await document.fonts.load('16px "-viv-ts-sp"');
        layout(
          `<code data-props='{"text-autospace":"no-autospace"}'>A</code>あいうえおかきく。さしす`,
          { "text-autospace": "normal", "text-spacing-trim": "normal" },
        );
        expect(element.querySelectorAll("viv-ts-thin-sp").length).toBe(1);
        const close = Array.from(element.querySelectorAll("viv-ts-close")).find(
          (elem) => elem.textContent === "。",
        );
        expect(close?.className).toBe("viv-ts-auto");
        // On the first line with the text before it
        const range = document.createRange();
        range.selectNodeContents(close.previousSibling);
        expect(close.getBoundingClientRect().top).toBeCloseTo(
          range.getBoundingClientRect().top,
          0,
        );
      } finally {
        style.remove();
      }
    });

    it("preserves the offsets of split text nodes", function () {
      spyOn(CSS, "supports").and.returnValue(false);
      const points = layout(
        '<span data-props=\'{"text-autospace":"normal"}\'>日本語ABC</span>',
      );
      const textPoints = points.filter(
        (p) => p.viewNode.nodeType === 3 && !p.after,
      );
      expect(textPoints.map((p) => p.viewNode.data)).toEqual(["日本語", "ABC"]);
      expect(textPoints.map((p) => p.boxOffset)).toEqual([2, 5]);
      expect(textPoints.map((p) => p.offsetInNode)).toEqual([0, 3]);
      // The after check point refers to the last text node
      const afterPoint = points.find(
        (p) => p.viewNode.nodeType === 3 && p.after,
      );
      expect(afterPoint.viewNode).toBe(textPoints[1].viewNode);
    });

    it("preserves UTF-16 source and box offsets when splitting a resumed view", function () {
      element.textContent = "😀「字́」ABC";
      const source = document.createTextNode(element.textContent);
      const parent = new Vtree.NodeContext(
        document.createElement("p"),
        null,
        0,
      );
      parent.viewNode = element;
      const point = new Vtree.NodeContext(source, parent, 31);
      point.viewNode = element.firstChild;
      point.offsetInNode = 7;
      const result = splitCheckPoint(point, [2, 3, 5, 6]);
      let offset = 0;
      result.forEach((p) => {
        expect(p.sourceNode).toBe(source);
        expect(p.offsetInNode).toBe(7 + offset);
        expect(p.boxOffset).toBe(31 + offset);
        offset += p.viewNode.length;
      });
      expect(result.map((p) => p.viewNode.data)).toEqual([
        "😀",
        "「",
        "字́",
        "」",
        "ABC",
      ]);
      expect(source.data).toBe("😀「字́」ABC");
      expect(point.offsetInNode).toBe(7);
    });

    it("does not split generated content using native autospace", function () {
      if (!NativeTextSpacing.supportsAutospace(document, "normal")) {
        pending("native autospace unavailable");
      }
      element.textContent = "日本語ABC「引用」";
      polyfill.processGeneratedContent(
        element,
        Css.ident.normal,
        Css.getName("space-all"),
        Css.ident.none,
        "ja",
        false,
      );
      expect(element.childNodes.length).toBe(1);
      expect(element.style.getPropertyValue("text-autospace")).toBe("normal");
    });
  });

  describe("text-transform: full-width (Issue #2393)", function () {
    it("maps only width variants and keeps offsets through voiced kana", function () {
      const text = "Az09!~ ｢ｶﾞﾊﾟ｣｡ ﾡￂ￩ ¥₩⦅⦆ ①㎝😀";
      const result = TextTransform.toFullWidth(text, true);
      expect(result).toBe(
        "Ａｚ０９！～　「カ\u3099ハ\u309a」。　ㄱㅏ←　￥￦｟｠　①㎝😀",
      );
      expect(result.length).toBe(text.length);
      expect(TextTransform.toFullWidth(" a  b\t\n", false)).toBe(" ａ  ｂ\t\n");
    });

    it("expands case mappings before converting widths", function () {
      const convert = (mode) =>
        TextTransform.toFullWidth(
          TextTransform.prepareCase("ß ﬃ", "full-width " + mode, "de"),
          false,
        );
      expect(convert("uppercase")).toBe("ＳＳ ＦＦＩ");
      expect(convert("capitalize")).toBe("Ｓｓ Ｆｆｉ");
    });

    it("preserves source and resume offsets inside a case expansion", function (done) {
      element.textContent = "aßz";
      const { points } = createCheckPoints({
        "text-transform": "uppercase full-width",
      });
      const point = points[0].modify();
      const factory = Object.create(ViewFactory.prototype);
      Task.start(() => {
        factory.createTextNodeView(point).then(() => {
          point.viewNode = factory.viewNode;
          expect(point.viewNode.data).toBe("ａＳＳｚ");
          expect(Vtree.getSourceText(point.viewNode)).toBe("aßz");
          const mapping = Vtree.caseSources.get(point.preprocessedTextContent);
          expect(Vtree.processedCaseOffset(mapping, 2)).toBe(3);
          expect(Vtree.processedCaseOffset(["ß", "", "x"], 1)).toBe(2);
          // A line break inside the expansion resumes inside it
          expect(Vtree.sourceCaseOffset(mapping, 2)).toEqual([1, 1]);
          expect(Vtree.sourceCaseOffset(mapping, 3)).toEqual([2, 0]);
          expect(Vtree.processedCaseOffset(mapping, 1, 1)).toBe(2);
          // ... unless the rebuilt run does not expand the character
          expect(Vtree.processedCaseOffset(["a", "ß", "z"], 1, 1)).toBe(1);
          for (const offset of [1, 2, 3]) {
            point.offsetInNode = offset;
            expect(
              Column.prototype.calculateOffsetInNodeForNodeContext(
                point.toNodePosition(),
              ),
            ).toBe(offset);
          }
          done();
        });
        return Task.newResult(true);
      });
    });

    it("resumes after the expanded first letter when rebuilding with inherited uppercase", function (done) {
      element.textContent = "ßx";
      const { points } = createCheckPoints({
        "text-transform": "uppercase full-width",
      });
      const point = points[0].modify();
      point.pluginProps["peeledSourceOffset"] = [1, 0];
      const factory = Object.create(ViewFactory.prototype);
      Task.start(() => {
        factory.createTextNodeView(point).then(() => {
          expect(factory.viewNode.data).toBe("ｘ");
          expect(point.offsetInNode).toBe(2);
          done();
        });
        return Task.newResult(true);
      });
    });

    it("widens whitespace-only runs between inline content but not between blocks or flex items", function () {
      if (TextTransform.nativeFullWidth) {
        pending("native full-width");
      }
      const props = { "text-transform": "full-width" };
      layout("a<span>b</span> <span>c</span>", props);
      expect(element.querySelectorAll("viv-ts-space").length).toBe(1);
      layout("A<span> </span>B<em><span> </span></em>C", props);
      expect(element.querySelectorAll("viv-ts-space").length).toBe(2);
      layout(
        '<span style="display: block">a</span> <span style="display: block">b</span>',
        props,
      );
      expect(element.querySelector("viv-ts-space")).toBeNull();
      element.style.display = "flex";
      layout("\n<span>a</span> <span>b</span>\n", props);
      expect(element.querySelector("viv-ts-space")).toBeNull();
      expect(element.children.length).toBe(2);
    });

    it("resumes inside an expansion broken across the first line", function (done) {
      element.textContent = "Aßx";
      const { points } = createCheckPoints({
        "text-transform": "uppercase full-width",
      });
      const point = points[0].modify();
      // ::first-line ended after "ＡＳ", the first half of "ß"
      point.pluginProps["peeledSourceOffset"] = [1, 1];
      const factory = Object.create(ViewFactory.prototype);
      Task.start(() => {
        factory.createTextNodeView(point).then(() => {
          expect(factory.viewNode.data).toBe("Ｓｘ");
          expect(point.offsetInNode).toBe(2);
          done();
        });
        return Task.newResult(true);
      });
    });

    it("uses inline context for capitalization and maps Turkic combining dots", function () {
      expect(
        TextTransform.prepareCase(
          "ß",
          "capitalize full-width",
          "de",
          () => "a",
        ),
      ).toBe("ß");
      for (const lang of ["tr", "az"]) {
        expect(
          TextTransform.prepareCase(
            "I\u0307 I İ",
            "lowercase full-width",
            lang,
          ),
        ).toBe("i ı i");
      }
    });

    it("keeps running subtrees intact and reapplies case and whitespace on updates", function () {
      element.innerHTML =
        'A<span data-viv-running-clone><span data-vivliostyle-target-text="x">Header</span></span><span data-vivliostyle-target-text="y"></span>';
      const transform = new Css.SpaceList([
        Css.getName("uppercase"),
        Css.getName("full-width"),
      ]);
      Counters.markGeneratedCounters(element, transform, "de");
      transformGeneratedContent(element, transform, "de");
      expect(element.textContent).toBe("ＡHeader");
      Counters.updateGeneratedText(element.querySelector("span span"), "Next");
      const counter = element.lastElementChild;
      counter.style.whiteSpace = "pre";
      Counters.updateGeneratedText(counter, "ß A");
      expect(element.textContent).toBe("ＡNextＳＳ　Ａ");
      element.querySelector("[data-viv-running-clone]").appendChild(counter);
      counter.style.whiteSpace = "normal";
      counter.style.wordSpacing = "10px";
      Counters.updateGeneratedText(counter, "ß B");
      expect(counter.textContent).toBe("ＳＳ Ｂ");
      if (!TextTransform.nativeFullWidth) {
        expect(
          counter.querySelector("viv-ts-space").style.wordSpacing,
        ).toContain("10px");
      }
    });

    it("converts marker strings without modifying URLs", function () {
      const url = new Css.URL("icon.png");
      const content = new Css.SpaceList([url, new Css.Str("A1.")]);
      const result = TextTransform.transformMarker(
        content,
        Css.getName("full-width"),
        "ja",
      );
      expect(result.values[0]).toBe(url);
      expect(result.values[1].str).toBe("Ａ１．");
    });

    it("preserves Lithuanian dots and titlecases ŉ", function () {
      expect(
        TextTransform.prepareCase("I\u0301", "lowercase full-width", "lt"),
      ).toBe("i\u0307\u0301");
      expect(
        TextTransform.prepareCase("ŉ", "capitalize full-width", "nl"),
      ).toBe("ʼN");
    });

    it("combines adjacent marker strings before case and whitespace processing", function () {
      const marker = new Css.SpaceList([new Css.Str("a"), new Css.Str("ß  B")]);
      const result = TextTransform.transformMarker(
        marker,
        "capitalize full-width",
        "de",
        "normal",
      );
      expect(result.values[0].str).toBe("ａß　Ｂ");
      expect(marker.values[1].str).toBe("ß  B");
    });

    it("retains word boundaries and source text when updating generated content", function () {
      element.innerHTML = 'a<span data-vivliostyle-target-text="t">ß</span>';
      const mode = new Css.SpaceList([
        Css.getName("capitalize"),
        Css.getName("full-width"),
      ]);
      Counters.markGeneratedCounters(
        element,
        mode,
        "de",
        JSON.stringify(["none", "trim-all", "force-end", false]),
      );
      transformGeneratedContent(element, mode, "de");
      const span = element.lastElementChild;
      expect(span.textContent).toBe("ß");
      Counters.updateGeneratedText(span, "ß (ß)");
      expect(span.textContent).toBe("ß （Ｓｓ）");
      const walker = document.createTreeWalker(span, NodeFilter.SHOW_TEXT);
      let original = "";
      while (walker.nextNode())
        original += Vtree.getSourceText(walker.currentNode);
      expect(original).toBe("ß (ß)");
    });

    it("refreshes source text even when the rendered width mapping is unchanged", function () {
      const span = document.createElement("span");
      element.appendChild(span);
      span.setAttribute("data-vivliostyle-target-text", "t");
      Counters.markFullWidthCounter(span);
      Counters.updateGeneratedText(span, "A");
      expect(Vtree.getSourceText(span.firstChild)).toBe("A");
      expect(Counters.updateGeneratedText(span, "Ａ")).toBe(false);
      expect(Vtree.getSourceText(span.firstChild)).toBe("Ａ");
    });

    it("keeps singleton spacing keywords as identifiers on late updates", function () {
      const span = document.createElement("span");
      element.appendChild(span);
      span.setAttribute("data-vivliostyle-target-text", "t");
      Counters.markFullWidthCounter(
        span,
        "full-width",
        "ja",
        undefined,
        JSON.stringify(["normal", "auto", "allow-end last", false]),
      );
      const spy = spyOn(
        TextSpacingPolyfill.prototype,
        "processGeneratedContent",
      );
      Counters.updateGeneratedText(span, "A");
      const [, auto, trim, hang] = spy.calls.mostRecent().args;
      expect(auto).toBe(Css.getName("normal"));
      expect(trim).toBe(Css.getName("auto"));
      expect(hang instanceof Css.SpaceList).toBe(true);
      expect(hang.toString()).toBe("allow-end last");
    });

    it("uses the transformed view for trimming and autospace, keeping source positions", function (done) {
      const source = "漢A1字(ｶﾞ､)次";
      element.textContent = source;
      const { blockContext, points } = createCheckPoints({
        "text-spacing-trim": "trim-all",
        "text-autospace": "ideograph-alpha",
      });
      const factory = Object.create(ViewFactory.prototype);
      factory.transferPolyfilledInheritedProps(blockContext, {
        "text-transform": Css.getName("full-width"),
      });
      const point = new Vtree.NodeContext(
        points[0].sourceNode,
        blockContext,
        1,
      );
      Task.start(() => {
        factory.createTextNodeView(point).then(() => {
          point.viewNode = factory.viewNode;
          element.replaceChildren(point.viewNode);
          const after = point.copy().modify();
          after.after = true;
          after.boxOffset += source.length;
          const views = [point, after];
          polyfill.postLayoutBlock(blockContext, views);
          expect(element.textContent).toBe("漢Ａ１字（カ\u3099、）次");
          expect(point.sourceNode.data).toBe(source);
          expect(element.querySelector("viv-ts-open")?.textContent).toBe("（");
          expect(element.querySelector("viv-ts-thin-sp")).toBeNull();
          expect(
            views
              .filter((p) => !p.after)
              .map((p) => Vtree.getSourceText(p.viewNode))
              .join(""),
          ).toBe(source);
          expect(views.at(-1).offsetInNode + views.at(-1).viewNode.length).toBe(
            source.length,
          );
          done();
        });
        return Task.newResult(true);
      });
    });

    it("collapses spaces across spans but preserves pre-wrap in generated content", async function () {
      const style = document.createElement("style");
      style.textContent = VivliostylePolyfillCss;
      document.head.appendChild(style);
      try {
        await document.fonts.load('16px "-viv-ts-sp"');
        for (const mode of [
          "normal",
          "pre-line",
          "nowrap",
          "pre-wrap",
          "pre",
          "break-spaces",
        ]) {
          element.style.whiteSpace = mode;
          element.style.textTransform = TextTransform.browserValue(
            Css.getName("full-width"),
          ).toString();
          element.innerHTML = "  A <span>  B</span>  ";
          polyfill.processGeneratedContent(
            element,
            Css.getName("no-autospace"),
            Css.getName("space-all"),
            Css.ident.none,
            "ja",
            false,
            Css.getName("full-width"),
          );
          const range = document.createRange();
          range.selectNodeContents(element);
          const width = range.getBoundingClientRect().width;
          const preserved =
            Vtree.whitespaceFromPropertyValue(mode) ===
            Vtree.Whitespace.PRESERVE;
          element.textContent = preserved ? "　　Ａ　　　Ｂ　　" : "Ａ　Ｂ";
          range.selectNodeContents(element);
          expect(width)
            .withContext(mode)
            .toBeCloseTo(range.getBoundingClientRect().width, 0);
        }
      } finally {
        style.remove();
      }
    });
  });

  describe("ASCII hanging punctuation at block edges (Issue #2192)", function () {
    let style;

    beforeEach(function () {
      style = document.createElement("style");
      style.textContent = VivliostylePolyfillCss;
      document.head.appendChild(style);
    });

    afterEach(function () {
      style.remove();
    });

    for (const native of [true, false]) {
      describe(
        native ? "with native trimming" : "without native trimming",
        function () {
          beforeEach(function () {
            if (native) {
              if (!hasTrimProperty) {
                pending("native trimming unavailable");
              }
            } else {
              spyOn(CSS, "supports").and.returnValue(false);
            }
          });

          const firstLast = new Css.SpaceList([
            Css.getName("first"),
            Css.getName("last"),
          ]);

          for (const [open, close] of [
            ["(", ")"],
            ["[", "]"],
            ["{", "}"],
            ['"', '"'],
            ["'", "'"],
          ]) {
            it(`hangs ${open} and ${close} within a text node`, function () {
              const text = `${open}Text (inside), it's [quoted].${close}`;
              layout(text, { "hanging-punctuation": firstLast });
              expect(element.querySelector(".viv-hang-first").textContent).toBe(
                open,
              );
              expect(element.querySelector(".viv-hang-last").textContent).toBe(
                close,
              );
              expect(element.childNodes.length).toBe(3);
              expect(element.childNodes[1].data).toBe(
                "Text (inside), it's [quoted].",
              );
              expect(element.textContent).toBe(text);
            });
          }

          it("handles text between positioned boxes", function () {
            const box =
              '<b><span style="position:absolute;display:block">注</span></b>';
            layout(`${box}(Text)${box}`, { "hanging-punctuation": firstLast });
            expect(element.querySelector(".viv-hang-first")?.textContent).toBe(
              "(",
            );
            expect(element.querySelector(".viv-hang-last")?.textContent).toBe(
              ")",
            );
          });

          it("handles nested inlines between collapsible white space", function () {
            layout(" \n<span><em>(Text)</em></span> \n", {
              "hanging-punctuation": firstLast,
            });
            expect(element.querySelectorAll(".viv-hang-first").length).toBe(1);
            expect(element.querySelectorAll(".viv-hang-last").length).toBe(1);
          });

          it("hangs last punctuation before trailing collapsible white space", function () {
            for (const html of [
              "(Text) \n",
              "<span>「Text」</span> \t<span> \n</span> ",
            ]) {
              layout(html, { "hanging-punctuation": firstLast });
              expect(element.querySelectorAll(".viv-hang-last").length).toBe(1);
            }
          });

          it("respects preserved spaces and segment breaks after punctuation", function () {
            for (const [whitespace, css, tail, hangs] of [
              [Vtree.Whitespace.PRESERVE, "pre", " ", false],
              [Vtree.Whitespace.NEWLINE, "pre-line", "\n", false],
              [Vtree.Whitespace.NEWLINE, "pre-line", " \t", true],
            ]) {
              element.style.whiteSpace = css;
              element.innerHTML = `<span>(Text)</span>${tail}`;
              const { blockContext, points } = createCheckPoints({
                "hanging-punctuation": firstLast,
              });
              for (const point of points) {
                point.whitespace = whitespace;
              }
              polyfill.postLayoutBlock(blockContext, points);
              expect(element.querySelectorAll(".viv-hang-last").length)
                .withContext(css + JSON.stringify(tail))
                .toBe(hangs ? 1 : 0);
            }
          });

          it("does not hang before content following collapsible white space", function () {
            layout("Text<span>)</span> \n<span>tail</span>", {
              "hanging-punctuation": firstLast,
            });
            expect(element.querySelector(".viv-hang-last")).toBeNull();
          });

          it("does not hang at the interior edges of forced lines", function () {
            layout("(First)<br>(Last)", { "hanging-punctuation": firstLast });
            expect(element.querySelectorAll(".viv-hang-first").length).toBe(1);
            expect(element.querySelectorAll(".viv-hang-last").length).toBe(1);
            expect(element.firstChild.textContent).toBe("(");
            expect(element.lastChild.textContent).toBe(")");
            expect(element.childNodes[1].data).toBe("First)");
            expect(element.childNodes[3].data).toBe("(Last");
          });

          it("keeps combining marks with the hanging punctuation", function () {
            layout("(\u0301Text)\u0301", { "hanging-punctuation": firstLast });
            expect(element.querySelector(".viv-hang-first").textContent).toBe(
              "(\u0301",
            );
            expect(element.querySelector(".viv-hang-last").textContent).toBe(
              ")\u0301",
            );
          });

          it("only splits the requested edges in ASCII-heavy text", function () {
            const inside = "Text (inside), it's [quoted]. ".repeat(20);
            for (const value of ["none", "first", "last"]) {
              layout(`(${inside})`, { "hanging-punctuation": value });
              expect(element.childNodes.length).toBe(value === "none" ? 1 : 2);
              expect(element.querySelectorAll(".viv-hang-first").length).toBe(
                value === "first" ? 1 : 0,
              );
              expect(element.querySelectorAll(".viv-hang-last").length).toBe(
                value === "last" ? 1 : 0,
              );
            }
          });

          it("preserves inline border and padding suppression", function () {
            layout(
              '<span style="border-inline-start:2px solid">(Text</span>' +
                '<span style="padding-inline-end:4px">text)</span>',
              { "hanging-punctuation": firstLast },
            );
            expect(element.querySelector(".viv-hang-first")).toBeNull();
            expect(element.querySelector(".viv-hang-last")).toBeNull();
          });

          it("splits generated ASCII content only at its edges", function () {
            element.textContent = '"Text (inside)"';
            polyfill.processGeneratedContent(
              element,
              Css.getName("no-autospace"),
              Css.getName("space-all"),
              firstLast,
              "en",
              false,
            );
            expect(element.querySelector(".viv-hang-first").textContent).toBe(
              '"',
            );
            expect(element.querySelector(".viv-hang-last").textContent).toBe(
              '"',
            );
            expect(element.childNodes.length).toBe(3);
          });
        },
      );
    }
  });

  describe("text-spacing-trim: trim-all and fullwidth colon punctuation", function () {
    let style;

    beforeEach(async function () {
      style = document.createElement("style");
      style.textContent = VivliostylePolyfillCss;
      document.head.appendChild(style);
      // The spaces of `viv-hang-end` and `viv-ts-auto` have the width of the
      // fallback font until the font is loaded, which depends on whether the
      // tests run before have used it
      await document.fonts.load('16px "-viv-ts-sp"');
    });

    afterEach(function () {
      style.remove();
    });

    it("sets all the fullwidth punctuation half-width by the polyfill", function () {
      layout("「国（国）国、国・国。国：国」", {
        "text-spacing-trim": "trim-all",
      });
      if (hasTrimProperty) {
        // Browsers do not support trim-all (Issue #2214)
        expect(element.style.getPropertyValue("text-spacing-trim")).toBe(
          "space-all",
        );
      }
      const opens = element.querySelectorAll("viv-ts-open");
      const closes = element.querySelectorAll("viv-ts-close");
      const middles = element.querySelectorAll("viv-ts-middle");
      expect(Array.from(opens, (e) => e.textContent)).toEqual(["「", "（"]);
      expect(Array.from(closes, (e) => e.textContent)).toEqual([
        "）",
        "、",
        "。",
        "」",
      ]);
      expect(Array.from(middles, (e) => e.textContent)).toEqual(["・", "："]);
      for (const elem of [...opens, ...closes, ...middles]) {
        expect(elem.className).toBe("viv-ts-trim");
      }
      // 7 ideographs and 8 half-width punctuation
      const marker = document.createElement("span");
      element.append(marker);
      expect(
        marker.getBoundingClientRect().left -
          element.getBoundingClientRect().left,
      ).toBeCloseTo(7 * 16 + 8 * 8, 0);
      expect(element.textContent).toBe("「国（国）国、国・国。国：国」");
    });

    it("classifies the fullwidth colon and dot punctuation by language", function () {
      element.lang = "zh-Hans";
      element.innerHTML = "国：国、国";
      const { blockContext, points } = createCheckPoints(
        { "text-spacing-trim": "trim-all" },
        { lang: "zh-Hans" },
      );
      polyfill.postLayoutBlock(blockContext, points);
      expect(element.querySelectorAll("viv-ts-middle").length).toBe(0);
      expect(element.querySelectorAll("viv-ts-close").length).toBe(2);
    });

    it("does not trim the fullwidth colon punctuation not rotated in vertical text", function () {
      element.style.writingMode = "vertical-rl";
      element.style.height = element.style.width;
      element.style.width = "";
      for (const [lang, text, trimmed] of [
        ["ja", "国：国；国", ["："]],
        ["zh-Hant", "國：國；國", []],
        ["zh-Hans", "国：国；国", []],
      ]) {
        element.lang = lang;
        element.innerHTML = text;
        const { blockContext, points } = createCheckPoints(
          { "text-spacing-trim": "trim-all" },
          { lang, vertical: true },
        );
        polyfill.postLayoutBlock(blockContext, points);
        expect(
          Array.from(
            element.querySelectorAll(".viv-ts-trim"),
            (e) => e.textContent,
          ),
        )
          .withContext(lang)
          .toEqual(trimmed);
      }
    });

    it("does not trim the fullwidth colon punctuation not rotated in vertical text with trim-both", function () {
      // Vivliostyle's own implementation
      spyOn(CSS, "supports").and.returnValue(false);
      for (const vertical of [false, true]) {
        element.style.writingMode = vertical ? "vertical-rl" : "";
        element.lang = "zh-Hans";
        element.innerHTML = "国国：";
        const { blockContext, points } = createCheckPoints(
          { "text-spacing-trim": "trim-both" },
          { lang: "zh-Hans", vertical },
        );
        polyfill.postLayoutBlock(blockContext, points);
        // Closing punctuation at the end of the block in horizontal text
        expect(
          Array.from(
            element.querySelectorAll(".viv-ts-trim"),
            (e) => e.textContent,
          ),
        )
          .withContext(vertical ? "vertical" : "horizontal")
          .toEqual(vertical ? [] : ["："]);
      }
    });

    it("trims the fullwidth colon punctuation set sideways in vertical text", function () {
      element.style.writingMode = "vertical-rl";
      element.style.textOrientation = "sideways";
      element.style.height = element.style.width;
      element.style.width = "";
      for (const value of ["trim-all", "trim-both"]) {
        element.lang = "zh-Hans";
        element.innerHTML = "国：国；";
        const { blockContext, points } = createCheckPoints(
          { "text-spacing-trim": value },
          { lang: "zh-Hans", vertical: true },
        );
        polyfill.postLayoutBlock(blockContext, points);
        // trim-both trims only the closing punctuation at the end of the
        // block
        expect(
          Array.from(
            element.querySelectorAll("viv-ts-close.viv-ts-trim"),
            (e) => e.textContent,
          ),
        )
          .withContext(value)
          .toEqual(value === "trim-all" ? ["：", "；"] : ["；"]);
      }
    });

    it("does not trim the half-width punctuation at the end of the block that does not hang", function () {
      element.style.fontFeatureSettings = '"palt"';
      for (const value of ["trim-all", "trim-both"]) {
        layout("あいうえお。", {
          "text-spacing-trim": value,
          "hanging-punctuation": "allow-end",
        });
        const range = document.createRange();
        range.selectNodeContents(element);
        const stop = Array.from(element.querySelectorAll("viv-ts-close")).find(
          (e) => e.textContent === "。",
        );
        expect(stop?.className ?? "")
          .withContext(value)
          .toBe("");
        // The full stop keeps its advance
        const marker = document.createElement("span");
        element.append(marker);
        const stopRange = document.createRange();
        const text = element.lastChild.previousSibling;
        stopRange.selectNodeContents(stop ?? text);
        expect(
          marker.getBoundingClientRect().left -
            stopRange.getBoundingClientRect().left,
        )
          .withContext(value)
          .toBeGreaterThan(4);
      }
    });

    it("ignores absolutely positioned elements when checking for a forced line break before the text (Issue #2534)", function () {
      // Vivliostyle's own implementation
      spyOn(CSS, "supports").and.returnValue(false);
      const abs = '<span style="position:absolute;display:inline">注</span>';
      for (const [before, trimmed] of [
        [`あ${abs}`, false],
        [`あ<br>${abs}`, true],
        [`あ<br>${abs} ${abs}`, true],
        [`あ<br>${abs} ${abs} ${abs}`, true],
        [`あ${abs} ${abs} ${abs}`, false],
        [`あ<b>い${abs}</b>`, false],
        [`あ<b>い<br>${abs}</b>`, true],
        [`あ<br><b>${abs}</b>`, true],
        [`あ<b>${abs}</b>`, false],
        [`あ<br><b><i>${abs}</i> </b>${abs}`, true],
        // The white space of the preceding element is preserved
        ['あ<br><span style="white-space:pre"> </span>', false],
        [`あ<span style="white-space:pre">い\n</span>${abs}`, true],
        [`あ<span style="white-space:pre-line">い\n </span>${abs}`, true],
        [`あ<span>い\n</span>${abs}`, false],
      ]) {
        element.innerHTML = `${before}「漢字」`;
        const { blockContext, points } = createCheckPoints({
          "text-spacing-trim": "trim-start",
        });
        // The text is processed separately from the content before it
        const index = points.findIndex(
          (p) => p.viewNode === element.lastChild && !p.after,
        );
        polyfill.postLayoutBlock(blockContext, points.slice(index));
        expect(
          Array.from(
            element.querySelectorAll(".viv-ts-trim"),
            (e) => e.textContent,
          ),
        )
          .withContext(before)
          .toEqual(trimmed ? ["「"] : []);
      }
    });

    it("accepts keywords in any case, as substituted by var()", function () {
      layout("国（国）国・国", {
        "text-spacing-trim": Css.getName("TRIM-ALL"),
      });
      expect(element.querySelectorAll(".viv-ts-trim").length).toBe(3);
      layout("国国国国国国国国国国国国国国国国国国国国、", {
        "text-spacing-trim": Css.getName("Trim-Both"),
        "hanging-punctuation": new Css.SpaceList([Css.getName("FORCE-END")]),
      });
      expect(element.querySelector("viv-ts-close").className).toBe(
        "viv-hang-end",
      );
    });

    it("sets the punctuation that hangs half-width where it does not hang after the line is fitted again", function () {
      element.style.width = `calc(4em + ${textRunRoundingAllowance})`;
      for (const value of ["force-end", "allow-end"]) {
        layout("国国。国。", {
          "text-spacing-trim": "trim-all",
          "hanging-punctuation": value,
        });
        // The first full stop is processed at the end of the first line, but
        // the following text moves to the line when the last one is
        // processed
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        const lefts = [];
        while (walker.nextNode()) {
          const node = walker.currentNode;
          for (let i = 0; i < node.length; i++) {
            if (node.data[i] === "国") {
              const range = document.createRange();
              range.setStart(node, i);
              range.setEnd(node, i + 1);
              lefts.push(range.getBoundingClientRect().left);
            }
          }
        }
        expect(lefts.length).withContext(value).toBe(3);
        // 2 ideographs and the half-width full stop before the third
        // ideograph
        expect(lefts[2] - lefts[0])
          .withContext(value)
          .toBeCloseTo(2.5 * 16, 0);
        // The last full stop fits in the line when it is half-width, so it
        // hangs only with force-end
        const closes = element.querySelectorAll("viv-ts-close");
        expect(closes[closes.length - 1].className)
          .withContext(value)
          .toBe(value === "force-end" ? "viv-hang-end" : "viv-ts-trim");
      }
      // The last full stop does not fit in the line even when it is
      // half-width, so it hangs with allow-end
      layout("国国国国。", {
        "text-spacing-trim": "trim-all",
        "hanging-punctuation": "allow-end",
      });
      expect(element.querySelector("viv-ts-close").className).toBe(
        "viv-hang-end",
      );
    });

    it("hangs punctuation at the end of the last line in an inline-block (Issue #2972)", function () {
      // The inline-block is aligned by the baseline of its last line, so the
      // punctuation stays at the same place when it moves to the line before
      for (const writingMode of [
        "horizontal-tb",
        "vertical-rl",
        "vertical-lr",
      ]) {
        const line = document.createElement("div");
        line.style.writingMode = writingMode;
        line.innerHTML =
          '<span style="display:inline-block;inline-size:9px;block-size:100px"></span>';
        element.before(line);
        line.append(element);
        element.style.cssText = `display:inline-block;margin:0;font:16px/20px "${cjkFontFamily}";inline-size:calc(4em + ${textRunRoundingAllowance})`;
        element.innerHTML = "国国国国。";
        const { blockContext, points } = createCheckPoints(
          { "hanging-punctuation": "allow-end" },
          { vertical: writingMode !== "horizontal-tb" },
        );
        polyfill.postLayoutBlock(blockContext, points);
        expect(element.querySelector("viv-ts-close")?.className)
          .withContext(writingMode)
          .toBe("viv-hang-end");
        // There is only one line
        expect(Math.min(element.offsetWidth, element.offsetHeight))
          .withContext(writingMode)
          .toBe(20);
        line.replaceWith(element);
      }
    });

    it("does not include the space added by text-align: justify in the advance of the punctuation that hangs", function () {
      if (!CSS.supports("text-justify", "none")) {
        pending("Safari does not support text-justify");
      }
      // The line with the punctuation, before it hangs, is 11px shorter than
      // the line length
      const spacer =
        '<span style="display:inline-block;inline-size:5px;block-size:5px"></span>';
      for (const writingMode of ["horizontal-tb", "vertical-rl"]) {
        const vertical = writingMode !== "horizontal-tb";
        element.style.cssText = `writing-mode:${writingMode};margin:0;font:16px/20px "${cjkFontFamily}";inline-size:calc(4em + ${textRunRoundingAllowance});text-align:justify;text-indent:1em`;
        for (const [value, html, className, name] of [
          [
            "allow-end",
            `国国国国国国国。${spacer}国国国国国`,
            "viv-hang-end",
            "--viv-ts-advance",
          ],
          [
            "first",
            `「国${spacer}国国国国`,
            "viv-hang-first",
            "--viv-ts-shift",
          ],
        ]) {
          element.innerHTML = html;
          const { blockContext, points } = createCheckPoints(
            { "hanging-punctuation": value },
            { vertical },
          );
          polyfill.postLayoutBlock(blockContext, points);
          const hanging = element.querySelector(`.${className}`);
          expect(hanging).withContext(`${writingMode} ${value}`).not.toBeNull();
          expect(
            parseFloat(
              (value === "first"
                ? hanging.firstElementChild
                : hanging
              ).style.getPropertyValue(name),
            ),
          )
            .withContext(`${writingMode} ${value}`)
            .toBeCloseTo(16, 0);
        }
      }
    });

    it("does not hang punctuation in the middle of a full line in vertical text", function () {
      // Firefox rounds the advances to whole pixels in vertical text
      element.style.cssText = `writing-mode:vertical-rl;margin:0;font:15.9833px/20px "${cjkFontFamily}";inline-size:64px`;
      element.innerHTML = "国国。国国国";
      const { blockContext, points } = createCheckPoints(
        { "hanging-punctuation": "force-end" },
        { vertical: true },
      );
      polyfill.postLayoutBlock(blockContext, points);
      expect(element.querySelector(".viv-hang-end")).toBeNull();
    });

    it("centers the fullwidth dot punctuation in Traditional Chinese that does not hang", function () {
      element.lang = "zh-Hant";
      element.innerHTML = "國。國";
      const { blockContext, points } = createCheckPoints(
        {
          "text-spacing-trim": "trim-all",
          "hanging-punctuation": "force-end",
        },
        { lang: "zh-Hant" },
      );
      polyfill.postLayoutBlock(blockContext, points);
      const close = element.querySelector("viv-ts-close");
      expect(close.className).toBe("viv-ts-trim");
      expect(close.hasAttribute("data-viv-ts-middle")).toBe(true);
      const range = document.createRange();
      range.setStart(element.firstChild, 0);
      range.setEnd(element.firstChild, 1);
      const start = range.getBoundingClientRect().right;
      const innerRect = close.firstChild.getBoundingClientRect();
      // Centered in the half-width advance, as with trim-all alone
      expect(innerRect.left + innerRect.width / 2 - start).toBeCloseTo(4, 0);
    });

    it("does not trim the half-width punctuation that does not hang", function () {
      element.style.fontFeatureSettings = '"palt"';
      layout("あいうえお、かきくけこ。", {
        "text-spacing-trim": "trim-all",
        "hanging-punctuation": "force-end",
      });
      // The character after the comma does not overlap it
      const rectOf = (char) => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode;
          const index = node.data.indexOf(char);
          if (index >= 0) {
            const range = document.createRange();
            range.setStart(node, index);
            range.setEnd(node, index + 1);
            return range.getBoundingClientRect();
          }
        }
        return null;
      };
      expect(rectOf("か").left - rectOf("、").left).toBeGreaterThan(4);
    });

    it("centers the middle dot punctuation in the half-width advance", function () {
      layout("国・国", { "text-spacing-trim": "trim-all" });
      const middle = element.querySelector("viv-ts-middle");
      const inner = middle.firstChild;
      const outerRect = middle.getBoundingClientRect();
      const innerRect = inner.getBoundingClientRect();
      // The full-width glyph box is centered on the half-width advance
      expect(innerRect.left + innerRect.width / 2 - outerRect.left).toBeCloseTo(
        outerRect.width / 2,
        0,
      );
    });
  });

  describe("text-autospace at element boundaries", function () {
    const none = 'data-props=\'{"text-autospace":"no-autospace"}\'';
    const normal = 'data-props=\'{"text-autospace":"normal"}\'';

    // Whether the native autospace inserts the spacing at the end of a ruby,
    // outside the ruby (Chromium), where the polyfill leaves it
    function autospacesAfterRuby() {
      return (
        NativeTextSpacing.supportsAutospace(document, "normal") &&
        NativeTextSpacing.autospacesAfterRubyOutside(document)
      );
    }

    it("does not insert autospace across white space between elements", function () {
      layout("<span>日本</span> <span>ABC</span>", {
        "text-autospace": "normal",
      });
      expect(element.querySelector("viv-ts-thin-sp")).toBeNull();
      expect(element.childNodes[1].textContent).toBe(" ");
    });

    it("ignores ruby annotations when spacing adjacent base text", function () {
      layout(
        'a<ruby style="display:ruby">　あ　<rt style="display:ruby-text">ああ</rt></ruby>a',
        {
          "text-autospace": "normal",
        },
      );
      expect(element.querySelector("viv-ts-thin-sp")).toBeNull();

      layout(
        'a<ruby style="display:ruby">あ<rt style="display:ruby-text">ああ</rt></ruby>a',
        {
          "text-autospace": "normal",
        },
      );
      const spaces = element.querySelectorAll("viv-ts-thin-sp");
      expect(spaces.length).toBe(2);
      spaces.forEach((space) => expect(space.parentNode).toBe(element));
    });

    it("keeps annotation neighbor searches within their ruby text", function () {
      layout(
        'a<ruby style="display:ruby">あ<rt style="display:ruby-text"><span>あ</span><span>A</span></rt></ruby>b<ruby style="display:ruby">い<rt style="display:ruby-text">い</rt></ruby>c',
        { "text-autospace": "normal" },
      );
      const annotations = element.querySelectorAll("rt");
      expect(annotations[0].querySelectorAll("viv-ts-thin-sp").length).toBe(1);
      expect(annotations[1].querySelector("viv-ts-thin-sp")).toBeNull();
      expect(element.querySelectorAll(":scope > viv-ts-thin-sp").length).toBe(
        4,
      );
    });

    it("hangs punctuation in a positioned box in the text (Issue #2971)", function () {
      for (const value of ["last", "force-end"]) {
        const [before, end] =
          value === "last" ? ["あ「い", "」"] : ["あい", "。"];
        layout(
          `あ${end}<b><span style="position:absolute;display:block" data-props='{"hanging-punctuation":"${value}"}'>${before}${end}</span></b>う${end}`,
          {},
        );
        const hanging = element.querySelectorAll(
          ".viv-hang-last, .viv-hang-end",
        );
        expect(hanging.length).withContext(value).toBe(1);
        expect(hanging[0]?.textContent).withContext(value).toBe(end);
        expect(hanging[0]?.closest("span")).withContext(value).not.toBeNull();
      }
    });

    it("looks for the adjacent text beyond a positioned box", function () {
      layout(
        'a<b><span style="position:absolute;display:block">b</span></b>あ',
        { "text-autospace": "normal" },
      );
      expect(element.querySelectorAll("viv-ts-thin-sp").length).toBe(1);
      expect(element.querySelector("span viv-ts-thin-sp")).toBeNull();
    });

    it("scans ruby annotation checkpoints in linear time", function () {
      function countCheckpointReads(count) {
        element.innerHTML =
          '<ruby style="display:ruby">あ<rt style="display:ruby-text">あ</rt></ruby>'.repeat(
            count,
          );
        const { blockContext, points } = createCheckPoints({
          "text-autospace": "normal",
        });
        let reads = 0;
        for (const point of points) {
          let node = point.viewNode;
          Object.defineProperty(point, "viewNode", {
            configurable: true,
            get() {
              reads++;
              return node;
            },
            set(value) {
              node = value;
            },
          });
        }
        polyfill.postLayoutBlock(blockContext, points);
        return reads;
      }
      const small = countCheckpointReads(40);
      const large = countCheckpointReads(80);
      expect(large).toBeLessThan(small * 2.8);
    });

    it("trims punctuation at the start of a ruby annotation", function () {
      spyOn(CSS, "supports").and.returnValue(false);
      for (const value of ["trim-start", "trim-both"]) {
        layout(
          '<ruby style="display:ruby">漢<rt style="display:ruby-text">「かん」</rt></ruby>後',
          {
            "text-spacing-trim": value,
          },
        );
        expect(
          element.querySelector("rt viv-ts-open.viv-ts-trim"),
        ).not.toBeNull();
      }
    });

    it("does not treat direct ruby text container content as base text", function () {
      spyOn(CSS, "supports").and.returnValue(false);
      layout(
        '<ruby style="display:ruby">　あ　<rtc style="display:ruby-text-container">ああ</rtc></ruby>a',
        {
          "text-autospace": "normal",
        },
      );
      expect(element.querySelector(":scope > viv-ts-thin-sp")).toBeNull();
    });

    it("ignores replaced elements in nested annotations when spacing outer annotations", function () {
      spyOn(CSS, "supports").and.returnValue(false);
      layout(
        '<ruby style="display:ruby">漢<rtc style="display:ruby-text-container">あ<rt style="display:ruby-text"><img width="1" height="1">い</rt>a</rtc></ruby>',
        {
          "text-autospace": "normal",
        },
      );
      expect(element.querySelector("rtc > viv-ts-thin-sp")).not.toBeNull();
    });

    it("hangs annotation-ending punctuation only before collapsible whitespace", function () {
      for (const [whitespace, css, tail, hangs] of [
        [Vtree.Whitespace.IGNORE, "normal", " ", true],
        [Vtree.Whitespace.IGNORE, "normal", " あ", false],
        [Vtree.Whitespace.PRESERVE, "pre", " ", false],
        [Vtree.Whitespace.NEWLINE, "pre-line", "\n", false],
        [Vtree.Whitespace.NEWLINE, "pre-line", " ", true],
      ]) {
        element.innerHTML = `<ruby style="display:ruby">漢<rt style="display:ruby-text;white-space:${css}"><span>あ」</span>${tail}</rt></ruby>後`;
        const { blockContext, points } = createCheckPoints({
          "hanging-punctuation": Css.getName("last"),
        });
        for (const point of points) point.whitespace = whitespace;
        polyfill.postLayoutBlock(blockContext, points);
        expect(element.querySelectorAll("rt .viv-hang-last").length)
          .withContext(css + JSON.stringify(tail))
          .toBe(hangs ? 1 : 0);
      }
    });

    it("trims punctuation at the end of a ruby annotation", function () {
      spyOn(CSS, "supports").and.returnValue(false);
      for (const value of ["trim-end", "trim-both"]) {
        layout(
          '<ruby style="display:ruby">あ<rt style="display:ruby-text">あ」</rt></ruby>後',
          {
            "text-spacing-trim": value,
          },
        );
        expect(
          element.querySelector("rt viv-ts-close.viv-ts-trim"),
        ).not.toBeNull();
      }
    });

    it("skips replaced elements in annotations when spacing base text", function () {
      spyOn(CSS, "supports").and.returnValue(false);
      layout(
        '<ruby style="display:ruby">あ<rt style="display:ruby-text">あ<img width="1" height="1">あ</rt></ruby>a',
        {
          "text-autospace": "normal",
        },
      );
      expect(element.querySelector(":scope > viv-ts-thin-sp")).not.toBeNull();
    });

    describe("at ruby boundaries", function () {
      let style;

      beforeEach(async function () {
        // The thin spaces are styled by the polyfill
        style = document.createElement("style");
        style.textContent = VivliostylePolyfillCss;
        document.head.appendChild(style);
        await document.fonts.load('16px "-viv-ts-sp"');
      });

      afterEach(function () {
        style.remove();
      });

      // Get the rect of the first occurrence of the character in the base
      // text
      function rectOfChar(char) {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode;
          const index = node.data.indexOf(char);
          if (index >= 0 && !node.parentElement.closest("rt")) {
            const range = document.createRange();
            range.setStart(node, index);
            range.setEnd(node, index + 1);
            return range.getBoundingClientRect();
          }
        }
        return null;
      }

      // The base text directly in the ruby, or in <rb>
      for (const [name, base] of [
        ["", (text) => text],
        [" (<rb>)", (text) => `<rb style="display:ruby-base">${text}</rb>`],
      ]) {
        it(`stops the annotation overhanging Latin letters${name}`, function () {
          // The overhang of the annotation slightly wider than the base
          // leaves less than the spacing, and stopping it leaves enough
          // (Firefox, which does not overhang, is not distinguished)
          layout(
            `ABC<ruby style="display:ruby">${base("漢")}<rt style="display:ruby-text">かんじ</rt></ruby>DEF`,
            { "text-autospace": "normal" },
          );
          const thinSps = element.querySelectorAll("viv-ts-thin-sp");
          expect(thinSps.length).toBe(2);
          thinSps.forEach((thinSp) =>
            expect(thinSp.className).toBe("viv-ts-zero"),
          );
        });

        it(`does not insert the spacing where the wider annotation keeps the text apart${name}`, function () {
          // The annotation extends beyond the base more than the spacing,
          // even after overhanging the kana, also with fonts whose kana are
          // narrower (e.g., on Linux)
          const html = `あ<ruby style="display:ruby">${base("PHP")}<rt style="display:ruby-text">ぴーえいちぴーぴーえいちぴー</rt></ruby>による`;
          layout(html, { "text-autospace": "no-autospace" });
          const left = rectOfChar("H").left;
          const next = rectOfChar("よ").left;
          layout(html, { "text-autospace": "normal" });
          expect(element.querySelector("viv-ts-thin-sp")).toBeNull();
          // Nor does the native autospace
          expect(rectOfChar("H").left - left)
            .withContext("base")
            .toBeCloseTo(0, 0);
          expect(rectOfChar("よ").left - next)
            .withContext("following text")
            .toBeCloseTo(0, 0);
        });
      }

      it("does not measure one of consecutive <rb> elements as the whole base", function () {
        spyOn(CSS, "supports").and.returnValue(false);
        // Browsers pair the bases with the first annotation, which is much
        // wider than 漢 but not than ABC漢
        layout(
          '<ruby style="display:ruby"><rb style="display:ruby-base">ABC</rb><rb style="display:ruby-base">漢</rb><rt style="display:ruby-text">かんじかん</rt><rt style="display:ruby-text">かんじ</rt></ruby>DEF',
          { "text-autospace": "normal" },
        );
        expect(element.querySelector("ruby").nextSibling?.localName).toBe(
          "viv-ts-thin-sp",
        );
      });

      it("does not measure an annotation with elements", function () {
        // The annotation in a smaller font is narrower than the base
        layout(
          'あ<ruby style="display:ruby">PHP<rt style="display:ruby-text"><span style="font-size:0.1em">ぴーえいちぴーぴーえいちぴー</span></rt></ruby>による',
          { "text-autospace": "normal" },
        );
        expect(element.querySelector("ruby").previousSibling?.localName).toBe(
          "viv-ts-thin-sp",
        );
      });

      it("checks the alignment of <rb>", function () {
        if (!CSS.supports("ruby-align", "start")) {
          pending("ruby-align unsupported");
        }
        // The base aligned at the start of the annotation is not apart from
        // the text before it
        layout(
          'あ<ruby style="display:ruby"><rb style="display:ruby-base;ruby-align:start">PHP</rb><rt style="display:ruby-text">ぴーえいちぴーぴーえいちぴー</rt></ruby>による',
          { "text-autospace": "normal" },
        );
        expect(element.querySelector("ruby").previousSibling?.localName).toBe(
          "viv-ts-thin-sp",
        );
      });

      it("does not measure collapsible white space in an annotation", function () {
        // The annotation of a single kana is narrower than the base
        layout(
          'あ<ruby style="display:ruby">PHP<rt style="display:ruby-text">\n            ぴ\n          </rt></ruby>による',
          { "text-autospace": "normal" },
        );
        expect(element.querySelector("ruby").previousSibling?.localName).toBe(
          "viv-ts-thin-sp",
        );
      });

      it("does not measure an annotation out of flow", function () {
        layout(
          'あ<ruby style="display:ruby">PHP<rt style="display:ruby-text;position:absolute">ぴーえいちぴーぴーえいちぴー</rt></ruby>による',
          { "text-autospace": "normal" },
        );
        if (
          getComputedStyle(element.querySelector("rt")).display === "ruby-text"
        ) {
          // WebKit does not position an annotation
          pending("annotation in flow");
        }
        expect(element.querySelector("ruby").previousSibling?.localName).toBe(
          "viv-ts-thin-sp",
        );
      });

      it("measures an annotation with its word spacing", function () {
        // The annotation with the negative word spacing is narrower than the
        // base
        layout(
          'あ<ruby style="display:ruby">PHP<rt style="display:ruby-text;word-spacing:-1em">ぴ ぴ ぴ ぴ ぴ ぴ ぴ</rt></ruby>による',
          { "text-autospace": "normal" },
        );
        expect(element.querySelector("ruby").previousSibling?.localName).toBe(
          "viv-ts-thin-sp",
        );
      });

      it("does not measure an annotation with font-size-adjust", function () {
        if (!CSS.supports("font-size-adjust", "0.1")) {
          pending("font-size-adjust unsupported");
        }
        // The annotation adjusted to a smaller font is narrower than the base
        layout(
          'あ<ruby style="display:ruby">PHP<rt style="display:ruby-text;font-size-adjust:0.1">ぴーえいちぴーぴーえいちぴー</rt></ruby>による',
          { "text-autospace": "normal" },
        );
        expect(element.querySelector("ruby").previousSibling?.localName).toBe(
          "viv-ts-thin-sp",
        );
      });

      it("measures fullwidth spaces at the ends of an annotation", function () {
        // The annotation with the fullwidth spaces, which are not collapsed,
        // keeps the text apart from the base
        layout(
          'あ<ruby style="display:ruby">PHP<rt style="display:ruby-text">\n            \u3000\u3000\u3000\u3000ぴ\u3000\u3000\u3000\u3000\n          </rt></ruby>による',
          { "text-autospace": "normal" },
        );
        expect(element.querySelector("ruby").previousSibling?.nodeType).toBe(
          Node.TEXT_NODE,
        );
      });

      it("stops the native spacing after a ruby after a separate fullwidth space", function () {
        if (!autospacesAfterRuby()) {
          pending("native autospace at the end of a ruby unavailable");
        }
        // The fullwidth space before the ruby is in its own text node, as
        // split by the polyfill. Chromium keeps the native spacing after the
        // ruby, which is stopped (in vertical text, it would draw the
        // following character over the base).
        element.style.writingMode = "vertical-rl";
        element.style.height = "20em";
        const ruby = document.createElement("ruby");
        ruby.style.display = "ruby";
        ruby.innerHTML =
          'PHP<rt style="display:ruby-text">ぴーえいちぴーぴーえいちぴー</rt>';
        element.replaceChildren("あ", "\u3000", ruby, "による");
        const { blockContext, points } = createCheckPoints(
          { "text-autospace": "normal" },
          { vertical: true },
        );
        polyfill.postLayoutBlock(blockContext, points);
        const thinSp = element.querySelector("ruby").nextSibling;
        expect(thinSp?.localName).toBe("viv-ts-thin-sp");
        expect(thinSp.className).toBe("viv-ts-zero");
      });

      it("measures the whole base split by the polyfill", function () {
        spyOn(CSS, "supports").and.returnValue(false);
        // The annotation is wider than 漢 but narrower than the whole base,
        // which the polyfill splits at ABC|漢
        layout(
          'ABC<ruby style="display:ruby">ABC漢<rt style="display:ruby-text">かんじ</rt></ruby>DEF',
          { "text-autospace": "normal" },
        );
        expect(element.querySelector("ruby").nextSibling?.localName).toBe(
          "viv-ts-thin-sp",
        );
      });

      it("stops the native spacing that Chromium keeps after a ruby at the start of a block", function () {
        if (!autospacesAfterRuby()) {
          pending("native autospace at the end of a ruby unavailable");
        }
        // Chromium inserts the native spacing even if it is disabled on the
        // ruby base
        layout(
          '<ruby style="display:ruby">PHP<rt style="display:ruby-text">ぴーえいちぴーぴーえいちぴー</rt></ruby>による',
          { "text-autospace": "normal" },
        );
        const thinSp = element.querySelector("ruby").nextSibling;
        expect(thinSp?.localName).toBe("viv-ts-thin-sp");
        expect(thinSp.className).toBe("viv-ts-zero");
      });

      it("inserts the spacing where the line breaks", function () {
        const html =
          'あいうえ<ruby style="display:ruby">PHP<rt style="display:ruby-text">ぴー</rt></ruby>による';
        layout(html, { "text-autospace": "no-autospace" });
        const start = element.getBoundingClientRect().left;
        // Room for the spacing before the ruby, but not for に
        const right = element
          .querySelector("ruby")
          .getBoundingClientRect().right;
        element.style.width = `${right - start + 8}px`;
        layout(html, { "text-autospace": "no-autospace" });
        const left = rectOfChar("よ").left;
        layout(html, { "text-autospace": "normal" });
        expect(rectOfChar("に").top).toBeGreaterThan(rectOfChar("あ").top);
        expect(element.querySelector("ruby").nextSibling?.localName).toBe(
          "viv-ts-thin-sp",
        );
        // No spacing at the start of the line (Chromium adds the native
        // spacing to に)
        expect(rectOfChar("よ").left).toBeCloseTo(left, 0);
      });

      it("allows a line break before a ruby whose base starts with a letter", function () {
        element.style.width = "6.5em";
        layout(
          'あいうえおか<ruby style="display:ruby">PHP<rt style="display:ruby-text">ぴー</rt></ruby>です',
          { "text-autospace": "normal" },
        );
        // か is not moved to the next line with the ruby (Chromium does not
        // break between the space of the spacing and the ruby)
        expect(rectOfChar("か").top).toBeCloseTo(rectOfChar("あ").top, 0);
        expect(rectOfChar("P").top).toBeGreaterThan(rectOfChar("か").top);
      });
    });

    it("preserves punctuation boundaries in a ruby formatting context", function () {
      layout(
        'あ」　<ruby style="display:ruby">あ<rt style="display:ruby-text">ああ</rt></ruby>　「あ',
        {
          "text-autospace": "normal",
        },
      );
      expect(element.firstChild.textContent).toBe("あ");
      expect(element.firstChild.nextSibling.textContent).toBe("」");
    });

    it("inserts the spacing around an element with no-autospace if the parent has normal", function () {
      layout(`日本<code ${none}>span</code>語`, { "text-autospace": "normal" });
      const thinSps = element.querySelectorAll("viv-ts-thin-sp");
      expect(thinSps.length).toBe(2);
      thinSps.forEach((thinSp) => expect(thinSp.parentNode).toBe(element));
      expect(element.textContent).toBe("日本span語");
    });

    it("does not insert the spacing around an element in a parent with no-autospace", function () {
      layout(`abc<span ${normal}>日本</span>def`);
      expect(element.querySelectorAll("viv-ts-thin-sp").length).toBe(0);
    });

    it("does not insert the spacing between elements with normal in a parent with no-autospace", function () {
      // Both children enable the native autospace, which would insert the
      // spacing at the boundary
      layout(`<span ${normal}>日本</span><span ${normal}>ABC日本</span>`);
      const spans = element.querySelectorAll("span");
      const native = NativeTextSpacing.supportsAutospace(document, "normal");
      // WebKit determines it by the parent instead, which disables it
      const byContainer = NativeTextSpacing.autospacesByContainer(document);
      if (native && !byContainer) {
        expect(spans[1].style.getPropertyValue("text-autospace")).toBe(
          "no-autospace",
        );
      }
      // Only the spacing inside the second element is inserted, by the
      // native autospace if it is left enabled there
      const thinSps = element.querySelectorAll("viv-ts-thin-sp");
      expect(thinSps.length).toBe(native && byContainer ? 0 : 1);
      if (thinSps.length) {
        expect(thinSps[0].parentNode).toBe(spans[1]);
      }
    });

    it("inserts the spacing outside an element with no-autospace that contains ideographs", function () {
      layout(`<span ${none}>日本</span>abc`, { "text-autospace": "normal" });
      const thinSp = element.querySelector("viv-ts-thin-sp");
      expect(thinSp.parentNode).toBe(element);
      expect(thinSp.previousSibling.localName).toBe("span");
    });

    it("inserts the spacing at an element boundary after text directly in the parent", function () {
      // The native autospace may be added to the first character of the
      // element, which is left at the start of a line after a line break
      layout("日本<span>span</span>", { "text-autospace": "normal" });
      const thinSp = element.querySelector("viv-ts-thin-sp");
      expect(thinSp.parentNode).toBe(element);
      expect(thinSp.nextSibling.localName).toBe("span");
    });

    it("leaves the spacing between text nodes in the same element to the native autospace", function () {
      if (!NativeTextSpacing.supportsAutospace(document, "normal")) {
        pending("native autospace unavailable");
      }
      element.replaceChildren("日本", "ABC");
      const { blockContext, points } = createCheckPoints({
        "text-autospace": "normal",
      });
      polyfill.postLayoutBlock(blockContext, points);
      // WebKit does not insert the native spacing between text nodes
      expect(element.querySelectorAll("viv-ts-thin-sp").length).toBe(
        NativeTextSpacing.autospacesAcrossTextNodes(document) ? 0 : 1,
      );
    });

    it("inserts the spacing across an empty element", function () {
      layout("日本<b></b>ABC", { "text-autospace": "normal" });
      const thinSp = element.querySelector("viv-ts-thin-sp");
      expect(thinSp?.parentNode).toBe(element);
      expect(thinSp.nextSibling.localName).toBe("b");
    });

    it("does not insert the spacing where only the following element enables it in a parent with no-autospace", function () {
      layout(`日本<span ${normal}>ABC</span>`);
      expect(element.querySelectorAll("viv-ts-thin-sp").length).toBe(0);
      // Firefox would insert the native spacing determined by the following
      // side
      if (
        NativeTextSpacing.supportsAutospace(document, "normal") &&
        NativeTextSpacing.autospacesByFollowingSide(document)
      ) {
        expect(
          element
            .querySelector("span")
            .style.getPropertyValue("text-autospace"),
        ).toBe("no-autospace");
      }
    });

    it("inserts the spacing outside an element ending at the boundary", function () {
      // The native autospace would be rendered within the element
      layout("<u>日本</u>abc", { "text-autospace": "normal" });
      const thinSp = element.querySelector("viv-ts-thin-sp");
      expect(thinSp.parentNode).toBe(element);
      expect(thinSp.previousSibling.localName).toBe("u");
    });

    // Get the width of the content of the element
    function getContentWidth() {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getBoundingClientRect().width;
    }

    // Get the width of the content of the element without any spacing
    function getContentWidthWithoutAutospace() {
      for (const elem of [element, ...element.querySelectorAll("*")]) {
        elem.style.setProperty("text-autospace", "no-autospace");
      }
      for (const thinSp of element.querySelectorAll("viv-ts-thin-sp")) {
        thinSp.style.display = "none";
      }
      return getContentWidth();
    }

    for (const [name, style] of [
      ["margin", "margin:0 2px"],
      ["border", "border:1px solid"],
      ["padding", "padding:0 2px"],
    ]) {
      it(`does not insert the spacing across non-zero ${name}`, function () {
        layout(`日本<code style="${style}">ABC</code>語`, {
          "text-autospace": "normal",
        });
        expect(element.querySelectorAll("viv-ts-thin-sp").length).toBe(0);
        // Nor does the native autospace, which browsers insert there
        const width = getContentWidth();
        expect(getContentWidthWithoutAutospace()).toBeCloseTo(width, 1);
      });
    }

    it("does not insert the spacing across non-zero padding of an ancestor", function () {
      layout(
        '<span style="padding:0 2px"><b>ABC</b></span>日本<i>日本</i><span style="padding:0 2px"><b>ABC</b></span>',
        { "text-autospace": "normal" },
      );
      expect(element.querySelectorAll("viv-ts-thin-sp").length).toBe(0);
      const width = getContentWidth();
      expect(getContentWidthWithoutAutospace()).toBeCloseTo(width, 1);
    });

    it("inserts the spacing only where no margin, border, or padding intervenes", async function () {
      layout(
        '日本<code style="border-inline-start:1px solid">ABC日本</code>ABC語',
        { "text-autospace": "normal" },
      );
      const code = element.querySelector("code");
      // Outside the end of the element without border, but not outside its
      // start with border
      expect(code.nextSibling?.localName).toBe("viv-ts-thin-sp");
      expect(code.previousSibling?.localName).not.toBe("viv-ts-thin-sp");
      // The native autospace, if available, inserts one of the spacings
      // between ABC and 日 inside the element and between ABC and 語 outside
      // it, depending on the element where it is disabled (the paragraph in
      // WebKit, see processTextSpacing())
      const native = NativeTextSpacing.supportsAutospace(document, "normal");
      expect(element.querySelectorAll("viv-ts-thin-sp").length).toBe(
        native ? 2 : 3,
      );
      // The thin spaces are styled by the polyfill
      const style = document.createElement("style");
      style.textContent = VivliostylePolyfillCss;
      document.head.appendChild(style);
      try {
        await document.fonts.load('16px "-viv-ts-sp"');
        // 3 spacings (1/8 of 16px) in total
        const width = getContentWidth();
        expect(width - getContentWidthWithoutAutospace()).toBeCloseTo(6, 0);
      } finally {
        style.remove();
      }
    });

    // The text inside and outside an atomic inline does not adjoin (CSS Text
    // 4 § 8.4.1)
    for (const display of [
      "inline-block",
      "inline-table",
      "inline-flex",
      "inline-grid",
    ]) {
      it(`does not insert the spacing across the boundaries of ${display}`, function () {
        layout(
          `日本<span style="display:${display}">ABC</span>語 ABC<span style="display:${display}">日本</span>DEF`,
          { "text-autospace": "normal" },
        );
        expect(element.querySelectorAll("viv-ts-thin-sp").length).toBe(0);
        // Nor does the native autospace
        const width = getContentWidth();
        expect(getContentWidthWithoutAutospace()).toBeCloseTo(width, 1);
      });
    }

    it("inserts the spacing inside an inline-block but not at its boundaries", function () {
      layout(
        '日本<span style="display:inline-block"><b>ABC</b>日本<b>ABC</b></span>語',
        { "text-autospace": "normal" },
      );
      const inlineBlock = element.querySelector("span");
      const thinSps = element.querySelectorAll("viv-ts-thin-sp");
      expect(thinSps.length).toBe(2);
      thinSps.forEach((thinSp) => expect(thinSp.parentNode).toBe(inlineBlock));
    });

    it("does not insert the spacing between adjacent inline-blocks", async function () {
      const box =
        '<span style="display:inline-block;inline-size:2.5em;text-align:end">';
      layout(`2026年${box}3月</span>${box}12日</span>発行`, {
        "text-autospace": "normal",
      });
      expect(element.querySelectorAll(":scope > viv-ts-thin-sp").length).toBe(
        0,
      );
      // The spacing between the digits and the ideographs inside the boxes is
      // kept, by the native autospace if available
      const style = document.createElement("style");
      style.textContent = VivliostylePolyfillCss;
      document.head.appendChild(style);
      try {
        await document.fonts.load('16px "-viv-ts-sp"');
        const range = document.createRange();
        const widths = () =>
          Array.from(element.querySelectorAll("span"), (span) => {
            range.selectNodeContents(span);
            return range.getBoundingClientRect().width;
          });
        const [width1, width2] = widths();
        getContentWidthWithoutAutospace();
        const [width1Without, width2Without] = widths();
        // 1/8 of 16px each
        expect(width1 - width1Without).toBeCloseTo(2, 0);
        expect(width2 - width2Without).toBeCloseTo(2, 0);
      } finally {
        style.remove();
      }
    });

    it("does not trim punctuation adjacent to the text in an inline-block", function () {
      spyOn(CSS, "supports").and.returnValue(false);
      layout("あ」「い", { "text-spacing-trim": "normal" });
      expect(element.querySelector("viv-ts-open").className).toBe(
        "viv-ts-trim",
      );
      // The opening bracket after the inline-block is not adjacent to the
      // closing bracket in it
      layout('<span style="display:inline-block">あ」</span>「い', {
        "text-spacing-trim": "normal",
      });
      expect(element.querySelector(":scope > viv-ts-open").className).toBe("");
    });

    // Not atomic inlines. vgen keeps two or more keywords as specified if the
    // browser supports them, which may serialize them differently (e.g.,
    // `inline ruby` as `ruby`), so the display is set on the checkpoints.
    for (const display of ["inline list-item", "inline flow", "inline ruby"]) {
      it(`inserts the spacing across the boundaries of ${display}`, function () {
        element.innerHTML = "日本<span>ABC</span>語";
        const { blockContext, points } = createCheckPoints({
          "text-autospace": "normal",
        });
        const span = element.querySelector("span");
        for (const point of points) {
          if (point.viewNode === span) {
            point.display = display;
          }
        }
        polyfill.postLayoutBlock(blockContext, points);
        expect(element.querySelectorAll(":scope > viv-ts-thin-sp").length).toBe(
          2,
        );
      });
    }

    it("processes the punctuation at the edges of the text nested in an inline-block as at the edges of a block", function () {
      spyOn(CSS, "supports").and.returnValue(false);
      const style = document.createElement("style");
      style.textContent = VivliostylePolyfillCss;
      document.head.appendChild(style);
      try {
        // The inline-block is a block container, at whose start the opening
        // bracket is trimmed, as in the text directly in an inline-block
        layout('Text<span style="display:inline-block"><b>「Text</b></span>', {
          "text-spacing-trim": "trim-start",
        });
        expect(element.querySelector("viv-ts-open").className).toBe(
          "viv-ts-trim",
        );
        // and at whose end the closing parenthesis hangs
        layout('Text <span style="display:inline-block"><b>(Text)</b></span>', {
          "hanging-punctuation": "last",
        });
        expect(element.querySelectorAll(".viv-hang-last").length).toBe(1);
        // also with the text outside the inline-block on both sides
        const html =
          'Text <span style="display:inline-block"><b>(Text)</b></span> Text';
        layout(html, { "hanging-punctuation": "first" });
        expect(element.querySelectorAll(".viv-hang-first").length).toBe(1);
        layout(html, { "hanging-punctuation": "last" });
        expect(element.querySelectorAll(".viv-hang-last").length).toBe(1);
        // and with collapsible white space at the start of the inline-block
        layout(
          'Text <span style="display:inline-block"> <b>(Text)</b></span> Text',
          { "hanging-punctuation": "first" },
        );
        expect(element.querySelectorAll(".viv-hang-first").length).toBe(1);
      } finally {
        style.remove();
      }
    });

    it("checks the line position of punctuation next to an inline-block", async function () {
      spyOn(CSS, "supports").and.returnValue(false);
      element.style.width = `calc(10em + ${textRunRoundingAllowance})`;
      const style = document.createElement("style");
      style.textContent = VivliostylePolyfillCss;
      document.head.appendChild(style);
      try {
        await document.fonts.load('16px "-viv-ts-sp"');
        const box = '<span style="display:inline-block">国国</span>';
        // The opening bracket at the start of the second line is trimmed
        layout(`国国国国国国国国${box}「国」`, {
          "text-spacing-trim": "trim-start",
        });
        const open = element.querySelector(":scope > viv-ts-open");
        const range = document.createRange();
        range.setStart(open.nextSibling, 0);
        range.setEnd(open.nextSibling, 1);
        expect(
          range.getBoundingClientRect().left -
            element.getBoundingClientRect().left,
        ).toBeCloseTo(8, 0);
        // The opening bracket after an inline-block ending with ruby is not
        // trimmed in the middle of a line, where the annotation may be lower
        // than the top of the bracket
        layout(
          '国<span style="display:inline-block">国<ruby>国<rt>こく</rt></ruby></span>「国」',
          { "text-spacing-trim": "trim-start" },
        );
        expect(element.querySelector(":scope > viv-ts-open").className).toBe(
          "",
        );
        // The full stop at the end of the first line hangs
        layout(`国国国国国国国国国国。${box}`, {
          "hanging-punctuation": "allow-end",
        });
        expect(element.querySelector("viv-ts-close").className).toBe(
          "viv-hang-end",
        );
      } finally {
        style.remove();
      }
    });
  });

  describe("NativeTextSpacing.supportsTrim", function () {
    it("does not accept unsupported trim syntax merely because fonts can trim", function () {
      spyOn(CSS, "supports").and.returnValue(false);
      expect(
        NativeTextSpacing.supportsTrim(element, "normal", "ja", false),
      ).toBe(false);
    });

    it("rejects a font whose full-width punctuation does not actually trim", function () {
      spyOn(CSS, "supports").and.returnValue(true);
      element.style.fontFamily = "unsupported-probe-font";
      element.textContent = "「日本語」";
      spyOn(Element.prototype, "getBoundingClientRect").and.callFake(
        function () {
          return new DOMRect(0, 0, this.textContent.length * 16, 16);
        },
      );
      expect(
        NativeTextSpacing.supportsTrim(element, "normal", "ja", false),
      ).toBe(false);
    });

    it("checks fallback glyphs as well as supported glyphs in the same font cascade", function () {
      spyOn(CSS, "supports").and.returnValue(true);
      element.style.fontFamily = "mixed-probe-font";
      element.textContent = "「日本語」";
      spyOn(Element.prototype, "getBoundingClientRect").and.callFake(
        function () {
          const trims =
            this.style.getPropertyValue("text-spacing-trim") === "normal" &&
            this.textContent.includes("「");
          return new DOMRect(
            0,
            0,
            this.textContent.length * 16 - (trims ? 8 : 0),
            16,
          );
        },
      );
      expect(
        NativeTextSpacing.supportsTrim(element, "normal", "ja", false),
      ).toBe(false);
    });

    it("checks adjacent pairs of punctuation from different fonts", function () {
      spyOn(CSS, "supports").and.returnValue(true);
      element.style.fontFamily = "pair-probe-font";
      element.textContent = "国。「国";
      // Only identical punctuation (from the same font) is trimmed
      spyOn(Element.prototype, "getBoundingClientRect").and.callFake(
        function () {
          const trims =
            this.style.getPropertyValue("text-spacing-trim") === "normal" &&
            /([。「])\1/u.test(this.textContent);
          return new DOMRect(
            0,
            0,
            this.textContent.length * 16 - (trims ? 8 : 0),
            16,
          );
        },
      );
      expect(
        NativeTextSpacing.supportsTrim(element, "normal", "ja", false),
      ).toBe(false);
    });

    // Width of the text with `’` and `·` narrow, reduced if `trims`
    function mixedWidth(text, trims) {
      const width = [...text].reduce(
        (w, c) => w + ("’·".includes(c) ? 8 : 16),
        0,
      );
      return new DOMRect(0, 0, width - (trims ? 8 : 0), 16);
    }

    it("checks a full-width punctuation before a narrow middle dot", function () {
      spyOn(CSS, "supports").and.returnValue(true);
      element.style.fontFamily = "narrow-dot-probe-font";
      element.textContent = "国。·国";
      // Only identical punctuation is trimmed
      spyOn(Element.prototype, "getBoundingClientRect").and.callFake(
        function () {
          return mixedWidth(
            this.textContent,
            this.style.getPropertyValue("text-spacing-trim") === "normal" &&
              /([。「])\1/u.test(this.textContent),
          );
        },
      );
      expect(
        NativeTextSpacing.supportsTrim(element, "normal", "ja", false),
      ).toBe(false);
    });

    it("does not check an opening punctuation after a narrow closing quotation mark", function () {
      if (!hasTrimProperty) {
        pending("text-spacing-trim unavailable");
      }
      spyOn(CSS, "supports").and.returnValue(true);
      element.style.fontFamily = "narrow-quote-probe-font";
      element.textContent = "国’「国";
      // `’「` is not trimmed, as by the polyfill (Issue #1003)
      spyOn(Element.prototype, "getBoundingClientRect").and.callFake(
        function () {
          return mixedWidth(
            this.textContent,
            this.style.getPropertyValue("text-spacing-trim") === "normal" &&
              /([。「])\1/u.test(this.textContent),
          );
        },
      );
      expect(
        NativeTextSpacing.supportsTrim(element, "normal", "ja", false),
      ).toBe(true);
    });

    it("checks a full-width punctuation before a narrow middle dot across elements", function () {
      if (!hasTrimProperty) {
        pending("text-spacing-trim unavailable");
      }
      element.innerHTML = '国。<span style="font-family: probe-c">·国</span>';
      // Only punctuation from the same font is trimmed
      spyOn(Element.prototype, "getBoundingClientRect").and.callFake(
        function () {
          const fonts = new Set(
            [...this.children].map((child) => child.style.fontFamily),
          );
          return mixedWidth(
            this.textContent,
            this.style.getPropertyValue("text-spacing-trim") === "normal" &&
              fonts.size <= 1,
          );
        },
      );
      expect(
        NativeTextSpacing.supportsTrimPair(
          element,
          "。",
          element.querySelector("span"),
          "·",
          "ja",
          false,
        ),
      ).toBe(false);
    });

    it("checks a pair of punctuation across elements with different fonts", function () {
      if (!hasTrimProperty) {
        pending("text-spacing-trim unavailable");
      }
      element.innerHTML =
        '漢。<span style="font-family: probe-a">「漢</span>' +
        '<span style="font-family: probe-b">「漢</span>';
      const [span1, span2] = element.querySelectorAll("span");
      // Only punctuation from the same font is trimmed
      spyOn(Element.prototype, "getBoundingClientRect").and.callFake(
        function () {
          const fonts = new Set(
            [...this.children].map((child) => child.style.fontFamily),
          );
          const trims =
            this.style.getPropertyValue("text-spacing-trim") === "normal" &&
            fonts.size <= 1;
          return new DOMRect(
            0,
            0,
            this.textContent.length * 16 - (trims ? 8 : 0),
            16,
          );
        },
      );
      expect(
        NativeTextSpacing.supportsTrimPair(
          element,
          "。",
          span1,
          "「",
          "ja",
          false,
        ),
      ).toBe(false);
      span2.style.fontFamily = "probe-a";
      expect(
        NativeTextSpacing.supportsTrimPair(
          span1,
          "「",
          span2,
          "「",
          "ja",
          false,
        ),
      ).toBe(true);
    });

    it("does not check an opening punctuation after other characters across elements", function () {
      element.innerHTML =
        '漢<span style="font-family: probe-a">「引用」</span>';
      // Nothing is trimmed: a pair that needs trimming would fail
      spyOn(Element.prototype, "getBoundingClientRect").and.callFake(
        function () {
          return new DOMRect(0, 0, this.textContent.length * 16, 16);
        },
      );
      expect(
        NativeTextSpacing.supportsTrimPair(
          element,
          "漢",
          element.querySelector("span"),
          "「",
          "ja",
          false,
        ),
      ).toBe(true);
    });

    it("uses a separate font capability check for vertical text", function () {
      if (!hasTrimProperty) {
        pending("text-spacing-trim unavailable");
      }
      spyOn(CSS, "supports").and.returnValue(true);
      element.style.fontFamily = "vertical-probe-font";
      element.textContent = "「日本語」";
      spyOn(Element.prototype, "getBoundingClientRect").and.callFake(
        function () {
          const trims =
            this.style.getPropertyValue("text-spacing-trim") === "normal";
          return new DOMRect(
            0,
            0,
            this.textContent.length * 16 - (trims ? 8 : 0),
            this.textContent.length * 16,
          );
        },
      );
      expect(
        NativeTextSpacing.supportsTrim(element, "normal", "ja", false),
      ).toBe(true);
      expect(
        NativeTextSpacing.supportsTrim(element, "normal", "ja", true),
      ).toBe(false);
    });
  });

  describe("NativeTextSpacing.autospacesAfterRubyOutside", function () {
    it("lays out a ruby only when checked, not to check the native autospace in text", function () {
      // Laying out a ruby annotation changes the layout of other content in
      // the document in Chromium 153
      const frame = document.createElement("iframe");
      document.body.appendChild(frame);
      try {
        const frameDocument = frame.contentDocument;
        const createElement = spyOn(
          frameDocument,
          "createElement",
        ).and.callThrough();
        NativeTextSpacing.supportsAutospace(frameDocument, "normal");
        NativeTextSpacing.autospacesAcrossTextNodes(frameDocument);
        NativeTextSpacing.autospacesByFollowingSide(frameDocument);
        NativeTextSpacing.autospacesByContainer(frameDocument);
        expect(createElement).not.toHaveBeenCalledWith("ruby");
        const result =
          NativeTextSpacing.autospacesAfterRubyOutside(frameDocument);
        expect(createElement).toHaveBeenCalledWith("ruby");
        expect(NativeTextSpacing.autospacesAfterRubyOutside(document)).toBe(
          result,
        );
        expect(frameDocument.body.childNodes.length).toBe(0);
      } finally {
        frame.remove();
      }
    });
  });
});
