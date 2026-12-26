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

import * as Base from "../../../src/vivliostyle/base";
import * as RubyEmphasis from "../../../src/vivliostyle/ruby-emphasis";
import * as Layout from "../../../src/vivliostyle/layout";
import * as LayoutHelper from "../../../src/vivliostyle/layout-helper";
import * as Css from "../../../src/vivliostyle/css";
import * as CssCascade from "../../../src/vivliostyle/css-cascade";
import * as CssParser from "../../../src/vivliostyle/css-parser";
import * as DomUtil from "../../util/dom";

function paragraph() {
  const element = document.createElement("p");
  element.style.cssText =
    "margin: 0; border: 0; padding: 0; font: 20px/34px serif";
  element.innerHTML =
    '<span style="text-emphasis: sesame">文字</span><br><span style="text-emphasis: sesame">文字</span>';
  DomUtil.getDummyContainer().appendChild(element);
  return element;
}

// WebKit recognizes the ruby display values only on native ruby elements, so
// the view generation renders CSS ruby spans as those elements there.
function cssRubyTag(display) {
  if (Base.browserType !== "webkit") return "span";
  return { ruby: "ruby", "ruby-base": "rb", "ruby-text": "rt" }[display];
}

function measuredLayout(
  block,
  { start = 4, end = 0, internal = 0, blockShift = 0, fail = false } = {},
) {
  const children = block.querySelectorAll("span");
  const isOff = () => children[0].style.textEmphasisStyle === "none";
  return {
    getElementComputedStyle: (element) => window.getComputedStyle(element),
    getElementClientRect: () => {
      const height = 68 + (isOff() ? 0 : start + end + internal);
      const top = isOff() ? 0 : blockShift;
      return {
        top,
        bottom: top + height,
        left: 0,
        right: 200,
        width: 200,
        height,
      };
    },
    getRangeClientRects: (range) => {
      if (fail && isOff()) throw new Error("measurement failed");
      const index = range.startContainer.parentElement === children[0] ? 0 : 1;
      const top =
        7 + index * 34 + (isOff() ? 0 : blockShift + start + index * internal);
      return [
        { top, bottom: top + 20, left: 0, right: 40, width: 40, height: 20 },
      ];
    },
  };
}

describe("ruby and emphasis boundary leading", () => {
  const startLeading = Base.browserType === "firefox" ? null : "7";
  // The start margin of annotations on the first line of a column, and on the
  // other lines. In WebKit, both depend on the ascent and descent of the font.
  // (Issue #2891)
  const negativeMargin = jasmine.stringMatching(/^-/);
  const startMargin =
    { chromium: "-7px", webkit: negativeMargin }[Base.browserType] ?? "";
  const lineMargin = Base.browserType === "webkit" ? jasmine.any(String) : "";
  const emphasisEnabled = Base.browserType === "chromium";
  // The fixtures write annotation styles directly (e.g. insertAdjacentHTML),
  // not through Base.setCSSProperty() as the view generation does, so the
  // document is registered as annotated for each spec.
  beforeEach(() => {
    Base.markAnnotatedDocument(document);
  });

  it("registers documents in which emphasis styles are set", () => {
    const doc = document.implementation.createHTMLDocument("");
    const element = doc.createElement("span");
    doc.body.appendChild(element);
    Base.setCSSProperty(element, "color", "red");
    expect(Base.isAnnotatedDocument(doc)).toBe(false);
    Base.setCSSProperty(element, "text-emphasis-style", "sesame");
    expect(Base.isAnnotatedDocument(doc)).toBe(true);

    const doc2 = document.implementation.createHTMLDocument("");
    const element2 = doc2.createElement("span");
    doc2.body.appendChild(element2);
    // [style*="text-emphasis"] also matches a value.
    Base.setCSSProperty(element2, "--x", "text-emphasis");
    expect(Base.isAnnotatedDocument(doc2)).toBe(true);
  });

  it("skips documents without annotations", () => {
    const doc = document.implementation.createHTMLDocument("");
    const root = doc.createElement("div");
    root.setAttribute("data-vivliostyle-column", "true");
    doc.body.appendChild(root);
    const block = doc.createElement("p");
    block.insertAdjacentHTML(
      "beforeend",
      '<span style="text-emphasis:sesame">文字</span>',
    );
    root.appendChild(block);
    const layout = actualLayout();
    spyOn(layout, "getElementComputedStyle").and.callThrough();
    spyOn(layout, "getElementClientRect").and.callThrough();
    RubyEmphasis.adjustAnnotationsForNodes(
      [{ viewNode: block, inline: false }],
      layout,
    );
    expect(layout.getElementComputedStyle).not.toHaveBeenCalled();
    expect(layout.getElementClientRect).not.toHaveBeenCalled();
  });
  it("maps both components of emphasis-position according to writing-mode", () => {
    expect(RubyEmphasis.emphasisSide("horizontal-tb", "under right")).toBe(
      "end",
    );
    expect(RubyEmphasis.emphasisSide("vertical-rl", "under right")).toBe(
      "start",
    );
    expect(RubyEmphasis.emphasisSide("vertical-lr", "under right")).toBe("end");
    expect(RubyEmphasis.emphasisSide("horizontal-tb", "over left")).toBe(
      "start",
    );
    expect(RubyEmphasis.emphasisSide("vertical-rl", "over left")).toBe("end");
    expect(RubyEmphasis.emphasisSide("vertical-lr", "over left")).toBe("start");
  });

  function ruby(writingMode = "horizontal-tb", position = "over") {
    const element = document.createElement("ruby");
    element.style.cssText = `font: 20px/34px serif; writing-mode: ${writingMode}; ruby-position: ${position}`;
    element.innerHTML = "文字<rt>もじ</rt>";
    DomUtil.getDummyContainer().appendChild(element);
    return element;
  }

  const rtStyle = () => ({ display: Css.getName("ruby-text") });
  it("finds annotations on the block-start side of the base", () => {
    const isStartSide = (display, rubyPosition, writingMode, html) => {
      const ruby = document.createElement("ruby");
      ruby.innerHTML = html ?? "base<rt>text</rt>";
      return RubyEmphasis.isStartSideAnnotation(ruby.querySelector("rt"), {
        getElementComputedStyle: () => ({ display, rubyPosition, writingMode }),
      });
    };
    expect(isStartSide("ruby-text", "over", "horizontal-tb")).toBe(true);
    expect(isStartSide("ruby-text", "over", "vertical-rl")).toBe(true);
    expect(isStartSide("ruby-text", "over", "vertical-lr")).toBe(false);
    expect(isStartSide("ruby-text", "under", "horizontal-tb")).toBe(false);
    expect(isStartSide("ruby-text", "under", "vertical-lr")).toBe(true);
    expect(isStartSide("inline", "over", "horizontal-tb")).toBe(false);
    // Without support for the unprefixed property
    expect(isStartSide("ruby-text", undefined, "vertical-lr")).toBe(false);
    // The initial value of Firefox
    expect(isStartSide("ruby-text", "alternate", "horizontal-tb")).toBe(true);
    expect(
      isStartSide(
        "ruby-text",
        "alternate",
        "horizontal-tb",
        "base<rtc><rt>text</rt></rtc>",
      ),
    ).toBe(false);
  });

  it("uses ruby base metrics, ignores normal zero, and honors nonzero/auto margins", () => {
    const element = ruby();
    const rt = element.querySelector("rt");
    RubyEmphasis.prepareRubyAnnotation(rt, element, rtStyle(), window);
    expect(rt.getAttribute("data-viv-ruby-start")).toBe(startLeading);
    expect(rt.style.marginBlockStart).toBe("");
    for (const value of [
      new Css.Numeric(3, "px"),
      new Css.Int(3),
      Css.ident.auto,
    ]) {
      rt.style.marginBlockStart = "";
      rt.removeAttribute("data-viv-ruby-start");
      RubyEmphasis.prepareRubyAnnotation(
        rt,
        element,
        { ...rtStyle(), "margin-top": value },
        window,
      );
      expect(rt.hasAttribute("data-viv-ruby-start")).toBeFalse();
      expect(rt.style.marginBlockStart).toBe("");
    }
    for (const value of [Css.numericZero, new Css.Int(0), new Css.Num(0)]) {
      rt.style.marginBlockStart = "";
      rt.removeAttribute("data-viv-ruby-start");
      RubyEmphasis.prepareRubyAnnotation(
        rt,
        element,
        { ...rtStyle(), "margin-top": value },
        window,
      );
      expect(rt.getAttribute("data-viv-ruby-start")).toBe(startLeading);
      expect(rt.style.marginBlockStart).toBe("");
    }
  });

  it("honors important zero margins in stylesheets and style attributes", () => {
    for (const priority of [
      CssParser.SPECIFICITY_AUTHOR_IMPORTANT,
      CssParser.SPECIFICITY_STYLE_IMPORTANT,
      CssParser.SPECIFICITY_USER_IMPORTANT,
    ]) {
      const element = ruby();
      const rt = element.querySelector("rt");
      RubyEmphasis.prepareRubyAnnotation(
        rt,
        element,
        { ...rtStyle(), "margin-top": Css.numericZero },
        window,
        element,
        undefined,
        {
          "margin-top": new CssCascade.CascadeValue(Css.numericZero, priority),
        },
      );
      expect(rt.hasAttribute("data-viv-ruby-start")).toBeFalse();
      expect(rt.style.marginBlockStart).toBe("");
    }
  });

  it("compensates CSS ruby spans like native ruby elements", () => {
    const element = document.createElement(cssRubyTag("ruby"));
    element.style.cssText = "display: ruby; font: 20px/34px serif";
    element.innerHTML = `<${cssRubyTag("ruby-base")} style="display: ruby-base">ルビ</${cssRubyTag("ruby-base")}><${cssRubyTag("ruby-text")} style="display: ruby-text; font-size: 50%; line-height: 1">るび</${cssRubyTag("ruby-text")}>`;
    DomUtil.getDummyContainer().appendChild(element);
    const text = element.lastElementChild;
    RubyEmphasis.prepareRubyAnnotation(text, element, rtStyle(), window);
    expect(text.getAttribute("data-viv-ruby-start")).toBe(startLeading);
    expect(text.style.marginBlockStart).toBe("");
    text.style.marginBlockStart = "";
    text.removeAttribute("data-viv-ruby-start");
    RubyEmphasis.prepareRubyAnnotation(
      text,
      element,
      { ...rtStyle(), "margin-block-start": Css.numericZero },
      window,
    );
    expect(text.getAttribute("data-viv-ruby-start")).toBe(startLeading);
    expect(text.style.marginBlockStart).toBe("");
    text.style.marginBlockStart = "";
    text.removeAttribute("data-viv-ruby-start");
    RubyEmphasis.prepareRubyAnnotation(
      text,
      element,
      { ...rtStyle(), "margin-block-start": Css.numericZero },
      window,
      element,
      undefined,
      {
        "margin-block-start": new CssCascade.CascadeValue(
          Css.numericZero,
          CssParser.SPECIFICITY_AUTHOR_IMPORTANT,
        ),
      },
    );
    expect(text.hasAttribute("data-viv-ruby-start")).toBeFalse();
    expect(text.style.marginBlockStart).toBe("");
  });

  it("excludes CSS multi-level ruby before later annotations are rendered", () => {
    const source = document.createElement("span");
    source.innerHTML =
      '<span class="base">ルビ</span><span class="text">るび</span><span class="complex">later annotation</span>';
    for (const display of [
      "ruby",
      "ruby-text-container",
      "ruby-base-container",
    ]) {
      const element = ruby();
      const text = element.querySelector("rt");
      RubyEmphasis.prepareRubyAnnotation(
        text,
        element,
        rtStyle(),
        window,
        source,
        (child) => (child.className === "complex" ? display : "inline"),
      );
      expect(text.style.marginBlockStart).toBe("");
    }
  });

  it("maps under and vertical-lr ruby to the appropriate block side", () => {
    for (const [mode, position, side] of [
      ["horizontal-tb", "under", "end"],
      ["vertical-rl", "over", "start"],
      ["vertical-lr", "over", "end"],
      ["vertical-lr", "under", "start"],
    ]) {
      const element = ruby(mode, position);
      const rt = element.querySelector("rt");
      RubyEmphasis.prepareRubyAnnotation(rt, element, rtStyle(), window);
      expect(rt.getAttribute(`data-viv-ruby-${side}`)).toBe(
        side === "start" ? startLeading : "7",
      );
      expect(rt.style.marginBlockStart).toBe("");
      expect(rt.style.marginBlockEnd).toBe("");
    }
  });

  it("does not compensate inter-character ruby, positioned rt, or insufficient line-height", () => {
    const element = ruby("horizontal-tb", "inter-character");
    const rt = element.querySelector("rt");
    RubyEmphasis.prepareRubyAnnotation(
      rt,
      element,
      {
        ...rtStyle(),
        "ruby-position": Css.getName("inter-character"),
      },
      window,
    );
    expect(rt.style.marginBlockStart).toBe("");
    element.style.rubyPosition = "over";
    RubyEmphasis.prepareRubyAnnotation(
      rt,
      element,
      { ...rtStyle(), position: Css.ident.absolute },
      window,
    );
    expect(rt.style.marginBlockStart).toBe("");
    element.style.lineHeight = "20px";
    RubyEmphasis.prepareRubyAnnotation(rt, element, rtStyle(), window);
    expect(rt.style.marginBlockStart).toBe("");
  });

  const actualLayout = () => ({
    getElementComputedStyle: (element) => getComputedStyle(element),
    getElementClientRect: (element) => element.getBoundingClientRect(),
    getElementClientRects: (element) => Array.from(element.getClientRects()),
    getRangeClientRects: (range) => Array.from(range.getClientRects()),
  });

  function column(mode = "horizontal-tb") {
    const root = document.createElement("div");
    root.setAttribute("data-vivliostyle-column", "true");
    root.style.cssText = `position:absolute;width:300px;height:204px;left:10px;writing-mode:${mode};font-size:20px;line-height:34px`;
    DomUtil.getDummyContainer().appendChild(root);
    return root;
  }

  function addRuby(root, position = "over", css = false) {
    const element = css
      ? document.createElement(cssRubyTag("ruby"))
      : document.createElement("ruby");
    element.style.cssText = `display:ruby;ruby-position:${position}`;
    element.innerHTML = css
      ? `<${cssRubyTag("ruby-base")} style="display:ruby-base">文字</${cssRubyTag("ruby-base")}><${cssRubyTag("ruby-text")} style="display:ruby-text;font-size:50%;line-height:1">もじ</${cssRubyTag("ruby-text")}>`
      : '文字<rt style="font-size:50%;line-height:1">もじ</rt>';
    root.appendChild(element);
    RubyEmphasis.prepareRubyAnnotation(
      element.lastChild,
      element,
      rtStyle(),
      window,
    );
    return element;
  }

  function nodes(block) {
    return [{ viewNode: block, inline: false }];
  }

  it("does not measure ordinary text without annotation candidates", () => {
    const root = column();
    const block = document.createElement("p");
    block.textContent = "Ordinary text";
    root.appendChild(block);
    const layout = actualLayout();
    spyOn(layout, "getRangeClientRects").and.callThrough();
    spyOn(layout, "getElementClientRect").and.callThrough();
    RubyEmphasis.adjustAnnotationsForNodes(nodes(block), layout);
    expect(RubyEmphasis.blockEndAllowance(block, layout, false)).toBe(0);
    expect(layout.getRangeClientRects).not.toHaveBeenCalled();
    expect(layout.getElementClientRect).not.toHaveBeenCalled();
  });

  it("defers ruby margins until layout and adjusts the first base line", () => {
    for (const mode of ["horizontal-tb", "vertical-rl"])
      for (const css of [false, true]) {
        const root = column(mode);
        const block = document.createElement("p");
        block.style.cssText = "margin:0;padding:0";
        root.appendChild(block);
        const first = addRuby(block, "over", css);
        block.appendChild(document.createElement("br"));
        const second = addRuby(block, "over", css);
        expect(first.lastChild.style.marginBlockStart).toBe("");
        RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
        expect(first.lastChild.style.marginBlockStart).toEqual(startMargin);
        expect(second.lastChild.style.marginBlockStart).toEqual(lineMargin);
        RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
        expect(first.lastChild.style.marginBlockStart).toEqual(startMargin);
        expect(second.lastChild.style.marginBlockStart).toEqual(lineMargin);
      }
  });

  it("does not move a ruby line following a replaced first line", () => {
    const root = column();
    const block = document.createElement("p");
    block.style.margin = "0";
    root.appendChild(block);
    const image = document.createElement("img");
    image.width = 20;
    image.height = 20;
    block.appendChild(image);
    block.appendChild(document.createElement("br"));
    const element = addRuby(block);
    RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
    expect(element.lastChild.style.marginBlockStart).toEqual(lineMargin);
  });

  for (const mode of ["horizontal-tb", "vertical-rl"]) {
    for (const type of [
      "img",
      "inline-block",
      "inline-flex",
      "inline-grid",
      "inline-table",
      "input",
    ]) {
      it(`uses a leading ${type}'s outer line in ${mode}`, () => {
        for (const wraps of [false, true]) {
          const root = column(mode);
          root.style.inlineSize = "100px";
          const block = document.createElement("p");
          block.style.cssText = "margin:0;padding:0";
          root.appendChild(block);
          const atomic = document.createElement(
            type === "img" || type === "input" ? type : "span",
          );
          atomic.style.cssText = `inline-size:${wraps ? "100%" : "12px"};block-size:16px;border:0;padding:0;`;
          if (type.startsWith("inline-")) atomic.style.display = type;
          if (type === "img") {
            atomic.src =
              "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='16'/%3E";
          }
          block.appendChild(atomic);
          const element = addRuby(block);
          const layout = actualLayout();
          const range = document.createRange();
          range.selectNodeContents(element.firstChild);
          const base = range.getBoundingClientRect();
          const box = atomic.getBoundingClientRect();
          const overlap =
            mode === "horizontal-tb"
              ? Math.min(base.bottom, box.bottom) - Math.max(base.top, box.top)
              : Math.min(base.right, box.right) - Math.max(base.left, box.left);
          expect(overlap > 0)
            .withContext(wraps ? "wrapped" : "same line")
            .toBe(!wraps);
          RubyEmphasis.adjustAnnotationsForNodes(nodes(block), layout);
          expect(element.lastChild.style.marginBlockStart).toEqual(
            wraps ? lineMargin : startMargin,
          );
        }
      });
    }
  }

  it("preserves first-line ruby inside paragraph, ancestor and column start borders", () => {
    for (const mode of ["horizontal-tb", "vertical-rl", "vertical-lr"])
      for (const where of ["paragraph", "ancestor", "column"])
        for (const css of [false, true]) {
          const root = column(mode);
          const wrapper = document.createElement("div");
          root.appendChild(wrapper);
          const block = document.createElement("p");
          block.style.cssText = "margin:0;padding:0";
          wrapper.appendChild(block);
          const border =
            where === "paragraph" ? block : where === "column" ? root : wrapper;
          border.style.borderBlockStart = "1px solid";
          const element = addRuby(
            block,
            mode === "vertical-lr" ? "under" : "over",
            css,
          );
          const native = element.lastChild.getBoundingClientRect().toJSON();
          RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
          expect(element.lastChild.style.marginBlockStart).toBe("");
          expect(element.lastChild.getBoundingClientRect().toJSON()).toEqual(
            native,
          );
        }
  });

  it("compensates emphasis only when it shares the atomic prefix's first line", () => {
    for (const mode of ["horizontal-tb", "vertical-rl"]) {
      for (const type of ["img", "inline-block"]) {
        for (const wraps of [false, true]) {
          const root = column(mode);
          root.style.inlineSize = "100px";
          const block = document.createElement("p");
          block.style.cssText = "margin:0;padding:0";
          const atomic = document.createElement(
            type === "img" ? "img" : "span",
          );
          atomic.style.cssText = `inline-size:${wraps ? "100%" : "12px"};block-size:16px;border:0;padding:0;`;
          if (type === "inline-block") atomic.style.display = type;
          block.appendChild(atomic);
          block.insertAdjacentHTML(
            "beforeend",
            '<span style="text-emphasis:sesame">文字</span>',
          );
          root.appendChild(block);
          RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
          expect(block.hasAttribute("data-viv-emphasis-adjust"))
            .withContext(`${mode}, ${type}, wraps=${wraps}`)
            .toBe(emphasisEnabled && !wraps);
        }
      }
    }
  });

  it("ignores page box borders for first-line ruby", () => {
    for (const mode of ["horizontal-tb", "vertical-rl", "vertical-lr"]) {
      const root = column(mode);
      const page = document.createElement("div");
      page.setAttribute("data-vivliostyle-page-box", "true");
      page.style.cssText = `writing-mode:${mode};border-block-start:1px solid`;
      root.replaceWith(page);
      page.appendChild(root);
      const element = addRuby(root, mode === "vertical-lr" ? "under" : "over");
      RubyEmphasis.adjustAnnotationsForNodes(nodes(root), actualLayout());
      expect(element.lastChild.style.marginBlockStart).toEqual(startMargin);
    }
  });

  it("excludes separate formatting contexts but keeps ordinary block ancestors", () => {
    for (const mode of ["horizontal-tb", "vertical-rl"]) {
      for (const rule of [
        "display:flow-root",
        "display:inline-block",
        "display:flex",
        "display:grid",
        "display:table",
        "display:table-cell",
        "overflow:hidden",
        "overflow:auto",
        "float:left",
        "position:absolute",
      ]) {
        const root = column(mode);
        const wrapper = document.createElement("div");
        wrapper.style.cssText = rule;
        root.appendChild(wrapper);
        const block = document.createElement("p");
        block.style.margin = "0";
        wrapper.appendChild(block);
        const element = addRuby(block);
        RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
        expect(element.lastChild.style.marginBlockStart)
          .withContext(rule)
          .toBe("");
      }
      for (const rule of [
        "display:block",
        "position:relative",
        "overflow:clip",
        "display:contents",
      ]) {
        const root = column(mode);
        const wrapper = document.createElement("div");
        wrapper.style.cssText = rule;
        root.appendChild(wrapper);
        const element = addRuby(wrapper);
        RubyEmphasis.adjustAnnotationsForNodes(nodes(wrapper), actualLayout());
        expect(element.lastChild.style.marginBlockStart)
          .withContext(rule)
          .toEqual(startMargin);
      }
    }
  });

  it("keeps source formatting boundaries after the view display is rewritten", () => {
    for (const establishesBFC of [true, false]) {
      const root = column();
      const wrapper = document.createElement("div");
      root.appendChild(wrapper);
      const element = addRuby(wrapper);
      RubyEmphasis.adjustAnnotationsForNodes(nodes(wrapper), actualLayout());
      expect(element.lastChild.style.marginBlockStart).toEqual(startMargin);
      RubyEmphasis.registerViewContext(
        wrapper,
        {
          establishesBFC,
          floatSide: null,
          formattingContext: {},
          parent: { formattingContext: {} },
        },
        Css.ident._static,
      );
      RubyEmphasis.adjustAnnotationsForNodes(nodes(wrapper), actualLayout());
      expect(element.lastChild.style.marginBlockStart).toBe("");
    }
  });

  it("ignores preceding float and positioned subtrees, including rewritten floats and empty lines", () => {
    for (const rule of [
      "float:left",
      "position:absolute",
      "position:fixed",
      "display:none",
      "rewritten-float",
    ]) {
      const root = column();
      const prefix = document.createElement("div");
      prefix.innerHTML = '<br><img width="20" height="20">浮動テキスト';
      if (rule === "rewritten-float") {
        RubyEmphasis.registerViewContext(
          prefix,
          {
            establishesBFC: true,
            floatSide: "left",
            parent: null,
          },
          Css.ident._static,
        );
        prefix.style.cssText = "float:none;position:static;display:block";
      } else prefix.style.cssText = rule;
      root.appendChild(prefix);
      const block = document.createElement("p");
      block.style.margin = "0";
      root.appendChild(block);
      const element = addRuby(block);
      RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
      expect(element.lastChild.style.marginBlockStart)
        .withContext(rule)
        .toEqual(startMargin);
    }
  });

  it("applies the same root formatting context and page-border policy to emphasis", () => {
    const root = column();
    const page = document.createElement("div");
    page.setAttribute("data-vivliostyle-page-box", "true");
    page.style.borderTop = "1px solid";
    root.replaceWith(page);
    page.appendChild(root);
    const wrapper = document.createElement("div");
    root.appendChild(wrapper);
    const block = paragraph();
    wrapper.appendChild(block);
    block.style.position = "relative";
    RubyEmphasis.adjustEmphasisBlock(block, measuredLayout(block), true);
    expect(block.hasAttribute("data-viv-emphasis-adjust")).toBe(
      emphasisEnabled,
    );
    wrapper.style.display = "flow-root";
    RubyEmphasis.adjustEmphasisBlock(block, measuredLayout(block), true);
    expect(block.hasAttribute("data-viv-emphasis-adjust")).toBeFalse();
    wrapper.style.display = "block";
    RubyEmphasis.adjustEmphasisBlock(block, measuredLayout(block), true);
    expect(block.hasAttribute("data-viv-emphasis-adjust")).toBe(
      emphasisEnabled,
    );
  });

  it("does not exclude ruby for end borders or zero-width start borders", () => {
    for (const mode of ["horizontal-tb", "vertical-rl"])
      for (const border of ["end", "zero", "none"]) {
        const root = column(mode);
        const block = document.createElement("p");
        block.style.margin = "0";
        root.appendChild(block);
        if (border === "end") block.style.borderBlockEnd = "1px solid";
        else
          block.style.borderBlockStart =
            border === "zero" ? "0 solid" : "1px none";
        const element = addRuby(block);
        RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
        expect(element.lastChild.style.marginBlockStart).toEqual(startMargin);
      }
  });

  it("restores a ruby margin when a start border becomes present", () => {
    const root = column();
    const block = document.createElement("p");
    block.style.margin = "0";
    root.appendChild(block);
    const element = addRuby(block);
    RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
    expect(element.lastChild.style.marginBlockStart).toEqual(startMargin);
    block.style.borderTop = "1px solid";
    RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
    expect(element.lastChild.style.marginBlockStart).toBe("");
    // A sliced continuation discards the used start border.
    block.style.setProperty("border-block-start-width", "0", "important");
    RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
    expect(element.lastChild.style.marginBlockStart).toEqual(startMargin);
  });

  it("ignores the internal page-area border but honors transparent author borders", () => {
    const root = column();
    root.setAttribute("data-vivliostyle-page-area", "true");
    root.style.border = "20px solid transparent";
    const block = document.createElement("p");
    block.style.margin = "0";
    root.appendChild(block);
    const element = addRuby(block);
    RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
    expect(element.lastChild.style.marginBlockStart).toEqual(startMargin);
    block.style.borderTop = "1px solid transparent";
    RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
    expect(element.lastChild.style.marginBlockStart).toBe("");
  });

  it("does not extend root measurement into following non-root columns", () => {
    const root = column();
    const block = document.createElement("p");
    block.style.margin = "0";
    root.appendChild(block);
    addRuby(block, "under");
    const nested = document.createElement("div");
    nested.style.columnCount = "2";
    root.appendChild(nested);
    const original = root.style.cssText;
    RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
    expect(root.style.cssText).toBe(original);
  });

  it("does not mistake a line following an empty line for the column start", () => {
    const root = column();
    const block = document.createElement("p");
    block.style.cssText = "margin:0";
    block.innerHTML = "<br>";
    root.appendChild(block);
    const element = addRuby(block);
    RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
    expect(element.lastChild.style.marginBlockStart).toBe("");
  });

  // Only WebKit does not let the ruby on the first line of a paragraph use the
  // leading after the previous line. (Issue #2891)
  const image = `<img style="width: 20px; height: SIZE" src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>">`;
  for (const [title, prefix, usesLeading, blockStyle = ""] of [
    ["a paragraph", "<p>前の行</p>", true],
    ["nested blocks", "<div><div><p>前の行</p></div> </div>\n", true],
    ["text without a paragraph", "前の行", true],
    ["margins", `<p style="margin-block-end: 9px">前の行</p>`, true],
    ["an empty block", "<p>前の行</p><p></p>", true],
    ["ruby on the other side", "<p>前の<ruby>行<rt>x</rt></ruby></p>", true],
    ["smaller leading", `<p style="line-height: 26px">前の行</p>`, true],
    ["insufficient leading", `<p style="line-height: 24px">前の行</p>`, true],
    ["no leading", `<p style="line-height: 1">前の行</p>`, false],
    [
      "a character image",
      `<p>前の${image.replace("SIZE", "20px")}行</p>`,
      true,
    ],
    ["a larger image", `<p>${image.replace("SIZE", "40px")}行</p>`, false],
    [
      "superscripts",
      `<p>前の行<sup style="font-size: 50%; line-height: 0">1</sup></p>`,
      true,
    ],
    ["larger text", `<p>前の<b style="font-size: 30px">行</b></p>`, true],
    [
      "ruby on the same side",
      `<p>前の<ruby style="ruby-position: under">行<rt>x</rt></ruby></p>`,
      false,
    ],
    [
      "ruby on the same side of an earlier line",
      `<p><ruby style="ruby-position: under">行<rt>x</rt></ruby><br>前の行</p>`,
      true,
    ],
    [
      "ruby on the same side before a wrapped line",
      `<p style="width: 60px"><ruby style="ruby-position: under">行<rt>x</rt></ruby>前の行前の行</p>`,
      true,
    ],
    [
      "a larger image on an earlier line",
      `<p>${image.replace("SIZE", "40px")}<br>前の行</p>`,
      true,
    ],
    [
      "emphasis marks on an earlier line",
      `<p><b style="text-emphasis: dot; text-emphasis-position: under right">行</b><br>前の行</p>`,
      true,
    ],
    [
      "emphasis marks on the last line",
      `<p>前の行<br><b style="text-emphasis: dot; text-emphasis-position: under right">行</b></p>`,
      false,
    ],
    [
      "text in a wrapper with `display: contents`",
      `<p>前の<span style="display: contents">行</span></p>`,
      true,
    ],
    [
      "ruby on the same side in such a wrapper",
      `<p>前の<span style="display: contents"><ruby style="ruby-position: under">行<rt>x</rt></ruby></span></p>`,
      false,
    ],
    [
      "ruby on the same side in such a wrapper on an earlier line",
      `<p><span style="display: contents"><ruby style="ruby-position: under">行<rt>x</rt></ruby></span><br>前の行</p>`,
      true,
    ],
    [
      "a paragraph in such a wrapper",
      `<div style="display: contents"><p>前の行</p></div>`,
      false,
    ],
    ["a border", `<p style="border-block-end: 1px solid">前の行</p>`, false],
    [
      "an inline border",
      `<p>前の<span style="border-block-end: 7px solid">行</span></p>`,
      false,
    ],
    ["a specified inline size", `<p style="width: 100%">前の行</p>`, true],
    ["an automatic size", `<p style="height: auto">前の行</p>`, true],
    ["a specified size", `<p style="height: 60px">前の行</p>`, false],
    ["a table", "<table><tr><td>前の行</td></tr></table>", false],
    ["a border of the block", "<p>前の行</p>", false, "border-top: 1px solid"],
    ["a negative margin", "<p>前の行</p>", false, "margin-block-start: -5px"],
    [
      "text outside a clipped block",
      "<p>前の行</p>",
      false,
      "overflow: hidden",
    ],
    [
      "text in another direction",
      "<p>前の行</p>",
      false,
      "writing-mode: vertical-rl",
    ],
  ]) {
    it(`uses the leading before a paragraph after ${title}`, () => {
      const root = column();
      root.innerHTML = prefix;
      root.querySelectorAll("p").forEach((p) => {
        p.style.marginBlockStart = "0";
        p.style.marginBlockEnd ||= "0";
      });
      const block = document.createElement("p");
      block.style.cssText = `margin: 0; ${blockStyle}`;
      root.appendChild(block);
      const first = addRuby(block);
      block.appendChild(document.createElement("br"));
      const second = addRuby(block);
      const margin =
        Base.browserType === "webkit" && usesLeading ? negativeMargin : "";
      for (let i = 0; i < 2; i++) {
        RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
        expect(first.lastChild.style.marginBlockStart).toEqual(margin);
        expect(second.lastChild.style.marginBlockStart).toEqual(lineMargin);
      }
    });
  }

  // Returns the margins of the ruby on two lines after another paragraph.
  function marginsInBox(boxStyle, wrapperStyle = "") {
    const root = column();
    root.style.lineHeight = "34px";
    root.innerHTML = `<p style="margin: 0">前の行</p>
      <section><div><p style="margin: 0">前の行</p>
        <p style="margin: 0"><span></span></p></div></section>`;
    const box = root.querySelector("div");
    const block = box.lastElementChild;
    const wrapper = block.firstChild;
    wrapper.style.cssText = wrapperStyle;
    const first = addRuby(wrapper);
    wrapper.appendChild(document.createElement("br"));
    const second = addRuby(wrapper);
    // The annotations are prepared before the style of the box is known.
    box.style.cssText = boxStyle;
    for (const element of [block, box, box.parentElement]) {
      RubyEmphasis.adjustAnnotationsForNodes(nodes(element), actualLayout());
    }
    return [first, second].map((ruby) => ruby.lastChild.style.marginBlockStart);
  }

  it("does not use the leading of a flex or grid item beside the paragraph (Issue #2891)", () => {
    for (const style of [
      "display: flex",
      "display: grid; grid-template-columns: 1fr 1fr",
    ]) {
      expect(marginsInBox(style)).withContext(style).toEqual(["", lineMargin]);
    }
  });

  it("does not change ruby in nested columns of a block (Issue #2891)", () => {
    expect(marginsInBox("column-count: 2")).toEqual(["", ""]);
  });

  it("finds the first line in a wrapper with `display: contents` (Issue #2891)", () => {
    const margins = marginsInBox("");
    expect(margins[0]).toEqual(
      Base.browserType === "webkit" ? negativeMargin : "",
    );
    expect(marginsInBox("", "display: contents")).toEqual(margins);
  });

  it("adds space only if ruby does not fit between the lines (Issue #2891)", () => {
    // The other browsers depend on the ascent and descent of the font.
    if (Base.browserType !== "webkit") return;
    for (const mode of ["horizontal-tb", "vertical-rl"]) {
      for (const lineHeight of [24, 26, 30, 32, 34, 40]) {
        const root = column(mode);
        root.style.lineHeight = `${lineHeight}px`;
        const block = document.createElement("p");
        block.style.cssText = "margin:0;padding:0";
        block.textContent = "前の行";
        root.appendChild(block);
        const next = block.cloneNode();
        root.appendChild(next);
        const elements = [addRuby(next)];
        next.appendChild(document.createElement("br"));
        elements.push(addRuby(next));
        const layout = actualLayout();
        RubyEmphasis.adjustAnnotationsForNodes(nodes(block), layout);
        RubyEmphasis.adjustAnnotationsForNodes(nodes(next), layout);
        const range = document.createRange();
        const center = (node) => {
          range.selectNodeContents(node);
          const rect = range.getBoundingClientRect();
          return mode === "horizontal-tb"
            ? (rect.top + rect.bottom) / 2
            : -(rect.left + rect.right) / 2;
        };
        const lines = [block, ...elements].map((e) => center(e.firstChild));
        for (const i of [1, 2]) {
          const context = `${mode} ${lineHeight} ${i}`;
          // The font sizes of the base and the annotation are 20px and 10px.
          const distance = lines[i] - lines[i - 1];
          expect(Math.abs(distance - Math.max(lineHeight, 30)))
            .withContext(`${context} ${distance}`)
            .toBeLessThan(0.2);
          const annotation = center(elements[i - 1].lastChild);
          expect(annotation - lines[i - 1])
            .withContext(context)
            .toBeGreaterThan(14.8);
          expect(lines[i] - annotation)
            .withContext(context)
            .toBeGreaterThan(14.8);
        }
      }
    }
  });

  it("selects only first-line annotations in naturally wrapped rb/rt segments", () => {
    const root = column();
    root.style.width = "80px";
    const block = document.createElement("p");
    block.style.cssText = "margin:0";
    const ruby = document.createElement("ruby");
    ruby.style.rubyPosition = "over";
    block.appendChild(ruby);
    root.appendChild(block);
    for (let i = 0; i < 12; i++) {
      ruby.insertAdjacentHTML(
        "beforeend",
        '<rb>文字</rb><rt style="font-size:50%;line-height:1">もじ</rt>',
      );
    }
    for (const rt of ruby.querySelectorAll("rt"))
      RubyEmphasis.prepareRubyAnnotation(rt, ruby, rtStyle(), window);
    RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
    const annotations = [...ruby.querySelectorAll("rt")];
    expect(annotations[0].style.marginBlockStart).toEqual(startMargin);
    expect(annotations.at(-1).style.marginBlockStart).toEqual(lineMargin);
    if (Base.browserType !== "webkit") {
      expect(
        annotations.filter((rt) => rt.style.marginBlockStart).length,
      ).toBeLessThan(annotations.length);
    }
  });

  it("keeps opposing under/over ruby spacing in the same or adjacent paragraphs", () => {
    for (const mode of ["horizontal-tb", "vertical-rl"])
      for (const separate of [false, true]) {
        const root = column(mode);
        const first = document.createElement("p");
        first.style.cssText = "margin:0;padding:0";
        root.appendChild(first);
        const under = addRuby(first, "under");
        const second = separate ? first.cloneNode(false) : first;
        if (separate) root.appendChild(second);
        else first.appendChild(document.createElement("br"));
        const over = addRuby(second, "over");
        const position = (element) => {
          const range = document.createRange();
          range.selectNodeContents(element.firstChild);
          const rect = range.getBoundingClientRect();
          return mode === "horizontal-tb" ? rect.top : -rect.right;
        };
        const interval = position(over) - position(under);
        RubyEmphasis.adjustAnnotationsForNodes(
          nodes(first).concat(nodes(second)),
          actualLayout(),
        );
        expect(under.lastChild.style.marginBlockEnd).toBe("");
        if (!separate && Base.browserType === "webkit") {
          // Two annotations of 10px still fit between the bases of 20px.
          expect(position(over) - position(under)).toBeGreaterThan(40);
          expect(over.lastChild.style.marginBlockStart).toEqual(lineMargin);
        } else {
          expect(position(over) - position(under)).toBeCloseTo(interval, 1);
          expect(over.lastChild.style.marginBlockStart).toBe("");
        }
      }
  });

  it("preserves opposing ruby when the first line contains both sides", () => {
    const root = column();
    const block = document.createElement("p");
    block.style.margin = "0";
    root.appendChild(block);
    const firstOver = addRuby(block, "over");
    const firstUnder = addRuby(block, "under");
    block.appendChild(document.createElement("br"));
    const nextOver = addRuby(block, "over");
    const top = (e) => {
      const r = document.createRange();
      r.selectNodeContents(e.firstChild);
      return r.getBoundingClientRect().top;
    };
    const gap = top(nextOver) - top(firstUnder);
    RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
    expect(firstOver.lastChild.style.marginBlockStart).toEqual(startMargin);
    expect(firstUnder.lastChild.style.marginBlockEnd).toBe("");
    expect(nextOver.lastChild.style.marginBlockStart).toEqual(lineMargin);
    if (Base.browserType === "webkit") {
      expect(top(nextOver) - top(firstUnder)).toBeGreaterThan(40);
    } else {
      expect(top(nextOver) - top(firstUnder)).toBeCloseTo(gap, 1);
    }
  });

  it("leaves all non-root ruby and emphasis, measurement sizes and following flow unchanged", () => {
    for (const mode of ["horizontal-tb", "vertical-rl"]) {
      const root = column(mode);
      const nested = document.createElement("div");
      nested.style.cssText = "column-count:2;column-fill:auto;column-gap:20px";
      const block = paragraph();
      root.appendChild(nested);
      nested.appendChild(block);
      const over = addRuby(block);
      const under = addRuby(block, "under");
      const original = [
        root.style.cssText,
        nested.style.cssText,
        block.style.cssText,
      ];
      RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
      expect(over.lastChild.hasAttribute("data-viv-ruby-start")).toBeFalse();
      expect(under.lastChild.hasAttribute("data-viv-ruby-end")).toBeFalse();
      expect(block.hasAttribute("data-viv-emphasis-adjust")).toBeFalse();
      expect([
        root.style.cssText,
        nested.style.cssText,
        block.style.cssText,
      ]).toEqual(original);
      expect(
        RubyEmphasis.blockEndAllowance(
          root,
          actualLayout(),
          mode === "vertical-rl",
        ),
      ).toBe(0);
    }
  });

  it("measures the edge of a text node without a parent element", () => {
    // A text node directly in a shadow root has no parentElement, which
    // calculateEdge() passes on to adjustRubyEndRects().
    const host = document.createElement("div");
    host.style.cssText = "font: 20px/34px serif";
    DomUtil.getDummyContainer().appendChild(host);
    try {
      const text = document.createTextNode("text");
      host.attachShadow({ mode: "open" }).appendChild(text);
      expect(text.parentElement).toBeNull();
      const edge = LayoutHelper.calculateEdge(
        { viewNode: text, after: true, inline: true, parent: null },
        actualLayout(),
        0,
        false,
      );
      expect(edge).toEqual(jasmine.any(Number));
      const rect = {
        top: 0,
        bottom: 40,
        left: 0,
        right: 40,
        width: 40,
        height: 40,
      };
      RubyEmphasis.adjustRubyEndRects([rect], null, false);
      expect(rect.bottom).toBe(40);
    } finally {
      host.remove();
    }
  });

  it("does not let previously prepared end metadata escape from non-root columns", () => {
    const root = column();
    const nested = document.createElement("div");
    nested.style.columnCount = "2";
    root.appendChild(nested);
    const under = addRuby(root, "under");
    nested.appendChild(under);
    const rect = {
      top: 0,
      bottom: 40,
      left: 0,
      right: 40,
      width: 40,
      height: 40,
    };
    RubyEmphasis.adjustRubyEndRects([rect], under.lastChild, false);
    expect(rect.bottom).toBe(40);
    expect(RubyEmphasis.blockEndAllowance(root, actualLayout(), false)).toBe(0);
  });

  it("corrects start emphasis only with an explicit first-fragment context and without accumulation", () => {
    const block = paragraph();
    const layout = measuredLayout(block);
    const original = block.firstChild.style.cssText;
    RubyEmphasis.adjustEmphasisBlock(block, layout);
    expect(block.hasAttribute("data-viv-emphasis-adjust")).toBeFalse();
    RubyEmphasis.adjustEmphasisBlock(block, layout, true);
    expect(block.style.getPropertyValue("--viv-emphasis-start")).toBe(
      emphasisEnabled ? "-4px" : "",
    );
    RubyEmphasis.adjustEmphasisBlock(block, layout, true);
    expect(block.style.getPropertyValue("--viv-emphasis-start")).toBe(
      emphasisEnabled ? "-4px" : "",
    );
    expect(block.firstChild.style.cssText).toBe(original);
    RubyEmphasis.adjustEmphasisBlock(block, layout, false);
    expect(getComputedStyle(block).marginBlockStart).toBe("0px");
    expect(block.hasAttribute("data-viv-emphasis-adjust")).toBeFalse();
  });

  it("preserves decorated starts and increased internal leading", () => {
    for (const property of [
      "padding-block-start",
      "border-block-start",
      "margin-block-start",
    ]) {
      const block = paragraph();
      block.style.setProperty(
        property,
        property.includes("border") ? "2px solid" : "2px",
      );
      RubyEmphasis.adjustEmphasisBlock(block, measuredLayout(block), true);
      expect(block.hasAttribute("data-viv-emphasis-adjust")).toBeFalse();
    }
    const block = paragraph();
    RubyEmphasis.adjustEmphasisBlock(
      block,
      measuredLayout(block, { internal: 4 }),
      true,
    );
    expect(block.hasAttribute("data-viv-emphasis-adjust")).toBeFalse();
  });

  it("restores emphasis compensation when an ancestor start border is present", () => {
    const root = column();
    const wrapper = document.createElement("div");
    const block = paragraph();
    root.appendChild(wrapper);
    wrapper.appendChild(block);
    const layout = measuredLayout(block);
    RubyEmphasis.adjustEmphasisBlock(block, layout, true);
    expect(block.hasAttribute("data-viv-emphasis-adjust")).toBe(
      emphasisEnabled,
    );
    wrapper.style.borderTop = "1px solid";
    RubyEmphasis.adjustEmphasisBlock(block, layout, true);
    expect(block.hasAttribute("data-viv-emphasis-adjust")).toBeFalse();
    expect(getComputedStyle(block).marginBlockStart).toBe("0px");
  });

  it("caps start compensation and never adds an end margin", () => {
    const block = paragraph();
    RubyEmphasis.adjustEmphasisBlock(
      block,
      measuredLayout(block, { start: 15, end: 7 }),
      true,
    );
    if (emphasisEnabled) {
      expect(
        parseFloat(block.style.getPropertyValue("--viv-emphasis-start")),
      ).toBeCloseTo(-7, 1);
    } else {
      expect(block.hasAttribute("data-viv-emphasis-adjust")).toBeFalse();
      expect(block.style.getPropertyValue("--viv-emphasis-start")).toBe("");
    }
    expect(block.style.marginBlockEnd).toBe("");
    expect(block.style.getPropertyValue("--viv-emphasis-end")).toBe("");
  });

  it("restores temporary styles even when first-line measurement fails", () => {
    const block = paragraph();
    const original = block.firstChild.style.cssText;
    const measure = () =>
      RubyEmphasis.adjustEmphasisBlock(
        block,
        measuredLayout(block, { fail: true }),
        true,
      );
    if (emphasisEnabled) expect(measure).toThrowError("measurement failed");
    else expect(measure).not.toThrow();
    expect(block.firstChild.style.cssText).toBe(original);
    expect(block.style.inlineSize).toBe("");
  });

  it("retains native under annotation margins and bounds end ink when choosing a break", () => {
    for (const vertical of [false, true]) {
      const root = column(vertical ? "vertical-rl" : "horizontal-tb");
      const under = addRuby(root, "under");
      const annotationStyle = under.lastChild.style.cssText;
      RubyEmphasis.adjustAnnotationsForNodes(nodes(root), actualLayout());
      expect(under.lastChild.style.cssText).toBe(annotationStyle);
      const rect = {
        top: 0,
        bottom: 40,
        left: 0,
        right: 40,
        width: 40,
        height: 40,
      };
      RubyEmphasis.adjustRubyEndRects([rect], under.lastChild, vertical);
      expect(vertical ? rect.left : rect.bottom).toBe(vertical ? 7 : 33);
      RubyEmphasis.finishAnnotationLayout(root, actualLayout());
    }
  });

  it("permits end ink only on an undecorated last annotated line", () => {
    const root = column();
    const block = document.createElement("p");
    block.style.cssText = "margin:0;padding:0;border:0";
    root.appendChild(block);
    const under = addRuby(block, "under");
    let end = 103;
    const layout = {
      ...actualLayout(),
      getElementClientRect: (e) => ({
        bottom: e === under.lastChild ? end : 100,
        left: 0,
      }),
    };
    expect(RubyEmphasis.blockEndAllowance(block, layout, false)).toBe(7);
    end = 70;
    expect(RubyEmphasis.blockEndAllowance(block, layout, false)).toBe(0);
    end = 103;
    block.style.paddingBottom = "1px";
    expect(RubyEmphasis.blockEndAllowance(block, layout, false)).toBe(0);
    block.style.paddingBottom = "0";
    block.style.borderBottom = "1px solid";
    expect(RubyEmphasis.blockEndAllowance(block, layout, false)).toBe(0);
  });

  it("groups disjoint under annotation rects with their bases without trimming their end", () => {
    for (const vertical of [false, true]) {
      for (const css of [false, true]) {
        const root = column(vertical ? "vertical-rl" : "horizontal-tb");
        const under = addRuby(root, "under", css);
        const base = {
          top: vertical ? 0 : 100,
          bottom: vertical ? 40 : 120,
          left: vertical ? 100 : 0,
          right: vertical ? 120 : 40,
          width: vertical ? 20 : 40,
          height: vertical ? 40 : 20,
        };
        const rect = {
          top: vertical ? 10 : 127,
          bottom: vertical ? 30 : 137,
          left: vertical ? 83 : 10,
          right: vertical ? 95 : 30,
          width: vertical ? 12 : 20,
          height: vertical ? 20 : 10,
        };
        const annotationStyle = under.lastChild.style.cssText;
        RubyEmphasis.adjustRubyEndRects([rect], under.lastChild, vertical);
        const end = vertical ? rect.left : rect.bottom;
        const measured = {
          ...actualLayout(),
          getRangeClientRects: () => [base],
        };
        const columnLayout = Object.create(Layout.Column.prototype);
        columnLayout.vertical = vertical;
        columnLayout.getRangeBoxes = () => [base, rect];
        expect(
          columnLayout.findLinePositions([{ viewNode: under }]),
        ).toHaveSize(2);
        RubyEmphasis.includeRubyBaseInLineRects(
          [rect],
          under.lastChild,
          measured,
          vertical,
        );
        expect(columnLayout.findLinePositions([{ viewNode: under }])).toEqual([
          end,
        ]);
        expect(vertical ? rect.left : rect.bottom).toBe(end);
        expect(under.lastChild.style.cssText).toBe(annotationStyle);
      }
    }
  });

  it("does not group excluded or unrelated annotation rectangles", () => {
    const root = column();
    const under = addRuby(root, "under");
    const rect = {
      top: 127,
      bottom: 130,
      left: 100,
      right: 120,
      width: 20,
      height: 3,
    };
    const original = { ...rect };
    const layout = {
      ...actualLayout(),
      getRangeClientRects: () => [
        { top: 100, bottom: 120, left: 0, right: 40, width: 40, height: 20 },
      ],
    };
    RubyEmphasis.includeRubyBaseInLineRects(
      [rect],
      under.lastChild,
      layout,
      false,
    );
    expect(rect).toEqual(original);
    const nested = document.createElement("div");
    nested.style.columnCount = "2";
    root.appendChild(nested);
    nested.appendChild(under);
    rect.left = 10;
    rect.right = 30;
    const nestedOriginal = { ...rect };
    RubyEmphasis.includeRubyBaseInLineRects(
      [rect],
      under.lastChild,
      layout,
      false,
    );
    expect(rect).toEqual(nestedOriginal);
  });

  it("extends only the root measurement area and restores its size and start", () => {
    for (const mode of ["horizontal-tb", "vertical-rl"]) {
      const root = column(mode);
      const block = document.createElement("p");
      block.style.margin = "0";
      root.appendChild(block);
      addRuby(block, "under");
      const before = root.style.cssText;
      RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
      // WebKit keeps the size and disables the browser's column breaking
      // instead, which the column layout unsets after the break is found.
      const webkit = Base.browserType === "webkit";
      expect(
        mode === "horizontal-tb" ? root.style.height : root.style.width,
      ).toBe(
        mode === "horizontal-tb"
          ? webkit
            ? "204px"
            : "211px"
          : webkit
            ? "300px"
            : "307px",
      );
      expect(root.style.columnCount).toBe(webkit ? "auto" : "");
      RubyEmphasis.finishAnnotationLayout(root, actualLayout());
      LayoutHelper.unsetBrowserColumnBreaking(root);
      expect(root.style.cssText).toBe(before);
    }
  });

  it("disables WebKit's column breaking for ruby on any line in vertical writing (Issue #2891)", () => {
    for (const mode of ["horizontal-tb", "vertical-rl", "vertical-lr"]) {
      const root = column(mode);
      const block = document.createElement("p");
      block.style.margin = "0";
      block.append("前の行", document.createElement("br"));
      root.appendChild(block);
      addRuby(block, mode === "vertical-lr" ? "under" : "over");
      root.style.columnCount = "1";
      RubyEmphasis.adjustAnnotationsForNodes(nodes(block), actualLayout());
      expect(root.style.columnCount)
        .withContext(mode)
        .toBe(
          Base.browserType === "webkit" && mode !== "horizontal-tb"
            ? "auto"
            : "1",
        );
    }
  });
});
