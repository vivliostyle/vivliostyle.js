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
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with Vivliostyle.js. If not, see <http://www.gnu.org/licenses/>.
 */

import * as Base from "../../../src/vivliostyle/base";
import * as Css from "../../../src/vivliostyle/css";
import * as CssCascade from "../../../src/vivliostyle/css-cascade";
import * as CssParser from "../../../src/vivliostyle/css-parser";
import * as CssTokenizer from "../../../src/vivliostyle/css-tokenizer";
import * as CssValidator from "../../../src/vivliostyle/css-validator";
import * as Display from "../../../src/vivliostyle/display";
import * as Exprs from "../../../src/vivliostyle/exprs";
import { FontMetrics } from "../../../src/vivliostyle/font-metrics";
import * as PseudoElement from "../../../src/vivliostyle/pseudo-element";
import * as Task from "../../../src/vivliostyle/task";
import * as Vgen from "../../../src/vivliostyle/vgen";
import * as Vtree from "../../../src/vivliostyle/vtree";

// Firefox can quantize both independently measured values by one layout unit.
// Allow two 1/60px units, plus CSSOM decimal serialization, when comparing them.
function expectFontMetricLength(actual, expected) {
  expect(Math.abs(actual - expected)).toBeLessThan(2 / 60 + 0.0001);
}

describe("vgen", function () {
  it("distinguishes multi-column elements from the columns of table cells", function () {
    const factory = Object.create(Vgen.ViewFactory.prototype);
    const parent = document.createElement("div");
    const nodeContext = { parent: { viewNode: parent } };
    function isInside(columns, minColumnCount) {
      parent.style.columns = columns;
      return factory.isInsideNonRootMultiColumn(nodeContext, minColumnCount);
    }
    expect(isInside("", 2)).toBe(false);
    expect(isInside("1", 2)).toBe(false);
    expect(isInside("1")).toBe(true);
    expect(isInside("2", 2)).toBe(true);
    expect(isInside("100px", 2)).toBe(true);
  });

  it("checks all text before a block child when creating first-line and first-letter", function () {
    const factory = Object.create(Vgen.ViewFactory.prototype);
    const element = document.createElement("div");
    const styler = {
      getStyle: (element) => ({
        display: new CssCascade.CascadeValue(
          element.hidden ? Css.ident.none : Css.ident.block,
          0,
        ),
      }),
    };
    function shadow(name, leading) {
      element.innerHTML = leading + "<div>Block</div>";
      factory.getPseudoMap = () => ({ [name]: {} });
      return factory.createPseudoelementShadow(
        {},
        element,
        false,
        { _pseudos: { [name]: {} } },
        { display: Css.ident.block },
        styler,
        null,
        null,
        null,
      );
    }
    for (const name of ["first-letter", "first-line"]) {
      expect(shadow(name, " <!--note-->")).toBeNull();
      expect(shadow(name, " <span hidden>Ignored</span> ")).toBeNull();
      expect(shadow(name, " <span hidden>Ignored</span>Text")).not.toBeNull();
      expect(shadow(name, "Text<!----> ")).not.toBeNull();
    }
  });

  describe("::first-letter and ::first-line in a nested box (Issue #2431, Issue #2432, Issue #2486, Issue #2623)", function () {
    const cascadeValue = (name) =>
      new CssCascade.CascadeValue(Css.getName(name), 0);

    /**
     * Create the shadow tree of a div with a red, floated ::first-letter, or a
     * red ::first-line.
     * @param html elements with their display and float in class names
     * @returns whether the div generates the pseudo-element itself, and the ids
     *     of the elements that received its style
     */
    const generated = (name, { dataset }) => ({
      [name]: {
        content: new CssCascade.CascadeValue(new Css.Str(dataset[name]), 0),
      },
    });

    function getFirstPseudoBoxes(
      name,
      html,
      pseudos = {},
      childPseudos,
      display = "block",
    ) {
      const element = document.createElement("div");
      element.innerHTML = html;
      const styles = new Map();
      for (const child of element.querySelectorAll("*")) {
        const [display, float = "none"] = child.className.split("/");
        styles.set(child, {
          display: cascadeValue(display || "inline"),
          float: cascadeValue(float),
          "writing-mode": cascadeValue(child.dataset.writingMode || "inherit"),
          _pseudos: {
            ...childPseudos,
            ...(child.dataset.before && generated("before", child)),
            ...(child.dataset.after && generated("after", child)),
          },
        });
      }
      const letter = {
        color: cascadeValue("red"),
        float: cascadeValue("left"),
      };
      const factory = Object.create(Vgen.ViewFactory.prototype);
      const shadow = factory.createPseudoelementShadow(
        { writingMode: "horizontal-tb" },
        element,
        false,
        { _pseudos: { [name]: letter, ...pseudos } },
        { display: Css.getName(display) },
        { getStyle: (element) => styles.get(element) },
        null,
        null,
        null,
      );
      const boxes = [];
      for (const [child, style] of styles) {
        const received = style._pseudos?.[name];
        if (received?.color?.value === Css.getName("red")) {
          boxes.push(child.id + (received.float ? "" : " without float"));
        }
      }
      return [
        !!shadow?.root.querySelector(
          `[${PseudoElement.PSEUDO_ATTR}="${name}"]`,
        ),
        boxes,
      ];
    }

    const getFirstLetterBoxes = (...args) =>
      getFirstPseudoBoxes("first-letter", ...args);

    it("passes the style to the first block or ruby box", function () {
      for (const [html, id] of [
        ["<p id=a class=block>A</p><p id=b class=block>B</p>", "a"],
        ["<!-- c --><p id=a class=list-item>A</p>", "a"],
        ["<p class=none>N</p><p id=a class=flow-root>A</p>", "a"],
        ["<p class=block/left>F</p><p id=a class=block>A</p>", "a"],
        ["<b class=contents><p id=a class=block>A</p></b>", "a"],
        ["<ruby id=a class=ruby>A<rt>a</rt></ruby>", "a without float"],
        ["<i><b></b><ruby id=a class=ruby>A</ruby></i>", "a without float"],
        [
          '<b data-before=" "></b><ruby id=a class=ruby>A</ruby>',
          "a without float",
        ],
      ]) {
        expect(getFirstLetterBoxes(html))
          .withContext(html)
          .toEqual([false, [id]]);
      }
    });

    it("does not pass the style to other boxes, or after text", function () {
      for (const [html, own] of [
        ["<p id=a class=table>A</p>", false],
        ["<p id=a class=inline-block>A</p>", false],
        ["text <p id=a class=block>A</p>", true],
        ["<b>text</b><ruby id=a class=ruby>A</ruby>", true],
        ["<img><p id=a class=block>A</p>", false],
        ["<b><img></b>text", false],
        ["<br>text", false],
        ["<img class=contents>text", true],
        ["<picture class=inline><img></picture>text", false],
        ["<picture class=inline><img class=inline/left></picture>text", true],
        ["<p id=a class=block/left>F</p>text", true],
        ["<q data-before=x><ruby id=a class=ruby>A</ruby></q>", true],
        ["<b data-after=x></b><ruby id=a class=ruby>A</ruby>", true],
        ["<b data-after=x></b><p id=a class=block>A</p>", true],
        [
          "<b data-writing-mode=vertical-rl><ruby id=a class=ruby>A</ruby></b>",
          false,
        ],
      ]) {
        expect(getFirstLetterBoxes(html)).withContext(html).toEqual([own, []]);
      }
    });

    it("ignores the pseudo-element of boxes that are no block containers", function () {
      for (const display of ["flex", "inline-grid", "table", "contents"]) {
        for (const html of ["<p class=block>A</p>", "<b>A</b>"]) {
          expect(getFirstLetterBoxes(html, {}, undefined, display))
            .withContext(display + html)
            .toEqual([false, []]);
        }
      }
    });

    it("does not override the style of the box, or pass over ::before", function () {
      const html = "<p id=a class=block>A</p>";
      const childPseudos = { "first-letter": { color: cascadeValue("blue") } };
      expect(getFirstLetterBoxes(html, {}, childPseudos)).toEqual([false, []]);
      const before = (text) =>
        generated("before", { dataset: { before: text } });
      expect(getFirstLetterBoxes(html, before("x"))).toEqual([true, []]);
      expect(getFirstLetterBoxes(html, before(""))).toEqual([false, ["a"]]);
    });

    it("passes the style of ::first-line to the first block only", function () {
      for (const [html, own, boxes] of [
        ["<p id=a class=block>A</p><p id=b class=block>B</p>", false, ["a"]],
        [
          "<p class=block/left>F</p><p id=a class=list-item>A</p>",
          false,
          ["a"],
        ],
        ["<table id=a class=table></table>", false, []],
        ["text <p id=a class=block>A</p>", true, []],
        ["<ruby id=a class=ruby>A<rt>a</rt></ruby>", true, []],
        ["<b id=a class=inline-block>A</b>", true, []],
        ["<img>text", true, []],
      ]) {
        expect(getFirstPseudoBoxes("first-line", html))
          .withContext(html)
          .toEqual([own, boxes]);
      }
      for (const display of ["ruby", "ruby-text"]) {
        expect(
          getFirstPseudoBoxes("first-line", "text", {}, undefined, display),
        )
          .withContext(display)
          .toEqual([false, []]);
      }
    });
  });

  it("preserves the language and resolved link of a descendant moved before the letter", function () {
    const factory = Object.create(Vgen.ViewFactory.prototype);
    factory.document = document;
    factory.page = {
      hrefHandler: jasmine
        .createSpy()
        .and.callFake((event) => event.preventDefault()),
    };
    const letter = {
      firstPseudo: { count: 0, style: { color: Css.getName("red") } },
    };
    const anchor = document.createElement("a");
    anchor.style.color = "inherit"; // overridden by ::first-letter
    anchor.id = "original";
    anchor.lang = "fr";
    anchor.dir = "ltr";
    anchor.href = "#resolved";
    factory.viewport = { window };
    factory.xmldoc = { url: document.URL };
    factory.styler = {
      getStyle: () => ({
        color: new CssCascade.CascadeValue(Css.getName("green"), 0),
      }),
    };
    factory.nodeContext = { parent: { firstPseudo: { count: 0 } } };
    factory.getParentComputedMetrics = () => ({ fontSize: 32, lineHeight: 40 });
    factory.applyComputedStyles(anchor, {
      "font-size": new Css.Numeric(1.5, "em"),
      "line-height": new Css.Numeric(1.2, "lh"),
    });
    const note = document.createElement("i");
    const wrapper = factory.wrapFirstLetterSibling(
      { parent: { viewNode: anchor, parent: letter } },
      letter,
      note,
    );
    expect(wrapper.localName).toBe("a");
    expect(wrapper.id).toBe("");
    expect(wrapper.getAttribute("href")).toBe("#resolved");
    expect(wrapper.lang).toBe("fr");
    expect(wrapper.dir).toBe("ltr");
    expect(wrapper.style.fontSize).toBe("1.5em");
    expect(wrapper.style.lineHeight).toBe("1.2lh");
    expect(wrapper.style.color).toBe("green");
    note.click();
    expect(factory.page.hrefHandler).toHaveBeenCalledTimes(1);
  });

  describe("ids", function () {
    const transform = (id) => `viv-id-2-${id}`;
    let root, factory;

    beforeEach(function () {
      root = document.createElement("div");
      root.innerHTML =
        '<svg id="svg"><title id="title">Title</title></svg>' +
        '<p id="html">HTML</p><p id="html">HTML</p>';
      factory = Object.create(Vgen.ViewFactory.prototype);
      factory.documentURLTransformer = {
        transformFragment: transform,
        transformId: transform,
      };
      factory.xmldoc = {
        url: "doc",
        getElement: (url) => root.querySelector(`[id="${url.slice(1)}"]`),
      };
      factory.page = jasmine.createSpyObj("page", ["registerElementWithId"]);
    });

    it("registers the view elements without adding an anchor", function () {
      Array.from(root.querySelectorAll("[id]"), (element, i) => {
        const view = element.cloneNode(false);
        factory.registerElementWithId(element, view, element.id, {});
        expect(view.childNodes.length).toBe(0);
        expect(view.getAttribute("data-vivliostyle-id")).toBe(
          transform(element.id),
        );
        // Only the first element with the id is a reference target.
        expect(factory.page.registerElementWithId).toHaveBeenCalledWith(
          view,
          transform(element.id),
          i < 3,
          {},
        );
      });
    });

    it("transforms the ids in attributes that refer to elements", function () {
      expect(factory.transformIdReferences("title")).toBe(transform("title"));
      expect(factory.transformIdReferences(" html  svg\nnone title")).toBe(
        ` ${transform("html")}  ${transform("svg")}\nnone ${transform("title")}`,
      );
      expect(factory.transformIdReferences("")).toBe("");
      // Only ASCII whitespace separates the ids.
      root.querySelector("svg").id = "a\u00a0b";
      expect(factory.transformIdReferences("a\u00a0b title")).toBe(
        `${transform("a\u00a0b")} ${transform("title")}`,
      );
    });
  });

  describe("getBreakTypeAt", function () {
    let factory, box;

    function breakTypeAfter(startBreakType) {
      factory.context = {
        currentLayoutPosition: { flowPositions: { body: { startBreakType } } },
      };
      return factory.getBreakTypeAt(box);
    }

    beforeEach(function () {
      const view = document.createElement("div");
      view.innerHTML = "<p></p>";
      factory = Object.create(Vgen.ViewFactory.prototype);
      factory.flowName = "body";
      factory.viewport = { window };
      const { documentElement, body } = document;
      factory.viewRoot = body;
      const root = new Vtree.NodeContext(documentElement, null, 0, null);
      root.viewNode = view;
      box = Vtree.NodeContext.childOf(body, root, 1);
      box.viewNode = view.firstChild;
    });

    it("is a forced break at the beginning of the document", function () {
      expect(breakTypeAfter(null)).toBe("page");
      expect(breakTypeAfter("auto")).toBe("page");
    });

    it("is an unforced break if a margin moved the box from an empty column", function () {
      expect(breakTypeAfter("start-margin")).toBe("auto");
    });

    it("is no break if the block-start side is not that of the column (Issue #3035)", function () {
      box.writingMode = "vertical-rl";
      expect(breakTypeAfter("start-margin")).toBe(null);
      factory.viewRoot = document.body.appendChild(
        document.createElement("div"),
      );
      factory.viewRoot.style.writingMode = "vertical-rl";
      expect(breakTypeAfter("start-margin")).toBe("auto");
      box.writingMode = "sideways-rl";
      expect(breakTypeAfter("start-margin")).toBe("auto");
      box.writingMode = "vertical-lr";
      expect(breakTypeAfter("start-margin")).toBe(null);
      factory.viewRoot.remove();
      expect(breakTypeAfter("start-margin")).toBe("auto");
    });
  });

  describe("createHiddenSVG", function () {
    function create(
      html,
      factory,
      hidden = ":scope > *",
      source = document.createElement("div"),
    ) {
      source.innerHTML = html;
      const parent = new Vtree.NodeContext(source, null, 0, null);
      parent.viewNode = document.createElement("div");
      const nodeContext = Vtree.NodeContext.childOf(
        source.querySelector(hidden),
        parent,
        1,
      );
      // Create view elements without styles
      factory.setCurrent = function (context, firstTime) {
        expect(firstTime).toBe(true);
        expect(this.creatingHiddenSVG).toBe(true);
        this.nodeContext = context;
        this.sourceNode = context.sourceNode;
        this.viewNode = context.sourceNode.cloneNode(false);
        context.viewNode = this.viewNode;
        context.parent.viewNode.appendChild(this.viewNode);
        return Task.newResult(true);
      };
      factory.createHiddenSVG(nodeContext);
      // The layout does not see the hidden elements.
      expect(parent.viewNode.childNodes.length).toBe(0);
      expect(nodeContext.viewNode).toBeNull();
      expect(factory.viewNode).toBeFalsy();
      expect(factory.creatingHiddenSVG).toBeFalsy();
      return nodeContext;
    }

    let factory;

    beforeEach(function () {
      factory = Object.create(Vgen.ViewFactory.prototype);
      factory.document = document;
      const container = document.createElement("div");
      factory.page = new Vtree.Page(container, container);
    });

    it("puts SVG elements with ids at the end of the page", function (done) {
      Task.start(function () {
        const { container } = factory.page;
        const svg =
          '<svg><symbol id="s" data-adapt-eloff="3"><g><path></path></g></symbol></svg>';
        const nodeContext = create(
          `<p>Text ${svg}<svg></svg><i id="i">Text<svg id="t"><svg id="u"></svg></svg></i></p>`,
          factory,
        );
        expect(factory.nodeContext).toBe(nodeContext);
        expect(factory.sourceNode).toBe(nodeContext.sourceNode);
        expect(container.childNodes.length).toBe(1);
        expect(container.firstChild.style.display).toBe("none");
        // The offsets would tell that the elements are on the page.
        expect(container.firstChild.innerHTML).toBe(
          svg.replace(' data-adapt-eloff="3"', "") +
            '<svg id="t"><svg id="u"></svg></svg>',
        );

        // The layout may visit the element again.
        factory.createHiddenSVG(nodeContext);
        expect(container.childNodes.length).toBe(1);
        done();
        return Task.newResult(true);
      });
    });

    it("does not create style elements", function (done) {
      Task.start(function () {
        create("<svg id='s'><style>a { fill: red }</style></svg>", factory);
        expect(factory.page.container.innerHTML).toContain('id="s"');
        expect(factory.page.container.querySelector("style")).toBeNull();
        done();
        return Task.newResult(true);
      });
    });

    it("creates style elements of an SVG document", function (done) {
      Task.start(function () {
        const { documentElement } = new DOMParser().parseFromString(
          '<svg xmlns="http://www.w3.org/2000/svg"/>',
          "image/svg+xml",
        );
        create(
          "<g id='s'><style>a { fill: red }</style></g>",
          factory,
          undefined,
          documentElement,
        );
        expect(factory.page.container.querySelector("style").textContent).toBe(
          "a { fill: red }",
        );
        done();
        return Task.newResult(true);
      });
    });

    it("does not change the page name", function (done) {
      Task.start(function () {
        const nodeContext = create("<svg id='s'></svg>", factory);
        nodeContext.parent.pageType = "a";
        factory.page.hiddenSVGs.clear();
        const { setCurrent } = factory;
        factory.setCurrent = function (context, firstTime) {
          expect(context.pageType).toBeUndefined();
          return setCurrent.call(this, context, firstTime);
        };
        factory.createHiddenSVG(nodeContext);
        expect(nodeContext.parent.pageType).toBe("a");
        done();
        return Task.newResult(true);
      });
    });

    it("finds SVG elements in a hidden element in a foreignObject", function (done) {
      Task.start(function () {
        create(
          '<svg><foreignObject><p><svg id="s"></svg></p></foreignObject></svg>',
          factory,
          "p",
        );
        expect(factory.page.container.firstChild.innerHTML).toBe(
          '<svg id="s"></svg>',
        );
        done();
        return Task.newResult(true);
      });
    });

    it("ignores elements without SVG to refer to", function (done) {
      Task.start(function () {
        for (const html of [
          '<p id="p">Text</p>',
          "<svg><path></path></svg>",
          '<p id="p"><svg></svg></p>',
        ]) {
          create(html, factory);
        }
        expect(factory.page.container.childNodes.length).toBe(0);
        done();
        return Task.newResult(true);
      });
    });
  });

  describe("limitOrthogonalSize", function () {
    let parent;
    beforeEach(function () {
      parent = document.createElement("div");
      parent.style.cssText = "width: 200px; box-sizing: border-box";
      document.body.appendChild(parent);
    });
    afterEach(function () {
      parent.remove();
    });

    function getMaxSize(cssText, vertical = false, localName = "div") {
      const elem = document.createElement(localName);
      elem.style.cssText = `font-size: 20px; ${cssText}`;
      parent.appendChild(elem);
      const context = { pageAreaWidth: 700, pageAreaHeight: 500 };
      Vgen.limitOrthogonalSize(elem, vertical, context);
      return vertical ? elem.style.maxHeight : elem.style.maxWidth;
    }

    it("limits the size to the page area", function () {
      expect(getMaxSize("")).toBe("700px");
      expect(getMaxSize("", true)).toBe("500px");
    });
    it("leaves room for margins, borders and paddings", function () {
      const style =
        "margin: 100px auto 0 10px; padding: 0 10% 0 calc(1em + 2px); border-left: solid; border-right: 5px none;";
      expect(getMaxSize(style)).toBe("645px");
      expect(getMaxSize(style, true)).toBe("400px");
      expect(getMaxSize(`${style} box-sizing: inherit`)).toBe("690px");
      expect(getMaxSize("margin-left: 800px")).toBe("0px");
    });
    it("does not leave room for auto margins of an empty box", function () {
      const style = "position: absolute; inset: 0; width: max-content;";
      expect(getMaxSize(`${style} margin: auto`)).toBe("700px");
      expect(getMaxSize(`${style} margin: 0 auto 0 10px`)).toBe("690px");
    });
    it("does not apply to replaced elements", function () {
      expect(getMaxSize("", false, "img")).toBe("");
    });
    it("keeps a specified limit", function () {
      expect(getMaxSize("max-width: 50%")).toBe("min(50%, 700px)");
      expect(getMaxSize("max-width: max-content")).toBe("max-content");
      expect(getMaxSize("max-width: initial")).toBe("700px");
    });
  });

  describe("orthogonal inline sizing", function () {
    function compute(
      mode,
      parentSize,
      display,
      size,
      parentDisplay = "",
      ratio = "",
      ancestorSize = "",
      options = {},
    ) {
      const scope = new Exprs.LexicalScope(null);
      scope.defineName("left-page", new Exprs.Const(scope, false));
      const context = new Exprs.Context(scope, 800, 600, 16);
      context.style = { pageScope: scope };
      context.pageAreaWidth = 700;
      context.pageAreaHeight = 500;
      const vertical = mode !== "horizontal-tb";
      const dimension = vertical ? "height" : "width";
      const parent = document.createElement("div");
      parent.style[dimension] = parentSize;
      parent.style.aspectRatio = ratio;
      parent.style.display = parentDisplay;
      parent.style.overflow = parentDisplay === "block" ? "hidden" : "";
      if (ratio && ratio !== "auto") {
        parent.style[vertical ? "width" : "height"] = "100px";
      }
      const ancestor = document.createElement("div");
      ancestor.style[dimension] = ancestorSize;
      ancestor.appendChild(parent);
      Object.assign(ancestor.style, options.ancestorStyle);
      const source = document.createElement(
        display === "inline" ? "progress" : "div",
      );
      const factory = Object.create(Vgen.ViewFactory.prototype);
      Object.assign(factory, {
        context,
        nodeContext: {
          parent: { viewNode: parent },
          isInsideBFC: () => !!parentDisplay,
        },
        sourceNode: source,
        xmldoc: { root: document.createElement("html") },
        regionIds: [],
      });
      const style = {
        "writing-mode": new CssCascade.CascadeValue(Css.getName(mode), 1),
        display: new CssCascade.CascadeValue(Css.getName(display), 1),
      };
      if (size) {
        style[dimension] = new CssCascade.CascadeValue(size, 1);
      }
      for (const name of ["float", "position"]) {
        if (options[name])
          style[name] = new CssCascade.CascadeValue(
            Css.getName(options[name]),
            1,
          );
      }
      options.configure?.({ parent, ancestor, factory });
      const result = {};
      try {
        factory.computeStyle(
          vertical ? "horizontal-tb" : "vertical-lr",
          false,
          style,
          result,
        );
        return result[options.resultName ?? dimension];
      } finally {
        ancestor.remove();
      }
    }

    it("bounds repeated percentage/ratio resolution in deeply nested wrappers", function () {
      let reads = 0;
      const result = compute(
        "vertical-lr",
        "100%",
        "block",
        undefined,
        "",
        "1 / 1",
        "",
        {
          configure({ parent, ancestor }) {
            let child = parent;
            for (let i = 0; i < 20; i++) {
              child.style.cssText = "width:100%;height:100%;aspect-ratio:1/1";
              const style = child.style;
              Object.defineProperty(child, "style", {
                get() {
                  if (++reads > 500)
                    throw new Error("Repeated sizing states exceeded bound");
                  return style;
                },
              });
              const wrapper = document.createElement("div");
              ancestor.appendChild(wrapper);
              wrapper.appendChild(child);
              child = wrapper;
            }
          },
        },
      );
      expect(result).toBe(Css.ident.max_content);
      expect(reads).toBeLessThan(500);
    });
    it("marks an auto size to be limited", function () {
      const isLimited = (size) =>
        !!compute("horizontal-tb", "", "block", size, "", "", "", {
          resultName: "--viv-limit-inline-size",
        });
      expect(isLimited()).toBe(true);
      expect(isLimited(new Css.Numeric(900, "px"))).toBe(false);
    });
    it("does not read ancestor styles without a writing-axis change", function () {
      expect(
        compute("horizontal-tb", "", "block", undefined, "", "", "", {
          configure({ parent, factory }) {
            const original = factory.computeStyle;
            factory.computeStyle = function (_mode, ...args) {
              return original.call(this, "horizontal-tb", ...args);
            };
            Object.defineProperty(parent, "style", {
              get() {
                throw new Error("Unnecessary ancestor traversal");
              },
            });
          },
        }),
      ).toBeUndefined();
    });
    for (const display of [
      Css.getName("inline-grid"),
      Css.getName("inline-flex"),
    ]) {
      it(`establishes a browser formatting context for ${display}`, function () {
        expect(Display.establishesBFC(display)).toBeTrue();
      });
    }
    for (const mode of [
      "vertical-rl",
      "vertical-lr",
      "sideways-rl",
      "sideways-lr",
      "horizontal-tb",
    ]) {
      it(`preserves percentages against a definite containing block in ${mode}`, function () {
        const percent = new Css.Numeric(100, "%");
        expect(compute(mode, "100px", "block", percent)).toEqual(percent);
      });
      it(`preserves auto sizing and available margin space in ${mode}`, function () {
        expect(compute(mode, "200px", "block")).toBeUndefined();
        expect(compute(mode, "200px", "block", Css.ident.auto)).toBe(
          Css.ident.auto,
        );
      });
      it(`keeps intrinsic inline control sizing in ${mode}`, function () {
        expect(compute(mode, "", "inline")).toBeUndefined();
      });
      it(`lets browser formatting contexts resolve orthogonal sizes in ${mode}`, function () {
        expect(compute(mode, "", "block", undefined, "flex")).toBeUndefined();
        const percent = new Css.Numeric(100, "%");
        expect(compute(mode, "", "block", percent, "flex")).toEqual(percent);
      });
      it(`preserves percentage resolution with a parent aspect ratio in ${mode}`, function () {
        const percent = new Css.Numeric(100, "%");
        expect(compute(mode, "", "block", percent, "", "1 / 1")).toEqual(
          percent,
        );
      });
      it(`retains fallback inside indefinite ordinary BFCs in ${mode}`, function () {
        for (const display of ["flow-root", "block"]) {
          const expected = new Css.Numeric(
            mode === "horizontal-tb" ? 700 : 500,
            "px",
          );
          expect(
            compute(mode, "", "block", new Css.Numeric(100, "%"), display),
          ).toEqual(expected);
        }
      });
      it(`treats an auto aspect ratio as omitted in ${mode}`, function () {
        expect(compute(mode, "", "block", undefined, "", "auto")).toBe(
          Css.ident.max_content,
        );
      });
      it(`resolves parent percentage bases before suppressing fallback in ${mode}`, function () {
        const percent = new Css.Numeric(100, "%");
        for (const parentSize of ["100%", "calc(100% - 10px)"]) {
          expect(compute(mode, parentSize, "block", percent)).toEqual(
            new Css.Numeric(mode === "horizontal-tb" ? 700 : 500, "px"),
          );
          expect(
            compute(mode, parentSize, "block", percent, "", "", "200px"),
          ).toEqual(percent);
        }
      });
      it(`skips boxless and inline parents when finding the containing block in ${mode}`, function () {
        const percent = new Css.Numeric(100, "%");
        const fallback = new Css.Numeric(
          mode === "horizontal-tb" ? 700 : 500,
          "px",
        );
        for (const display of ["contents", "inline"]) {
          expect(compute(mode, "100px", "block", percent, display)).toEqual(
            fallback,
          );
          expect(
            compute(mode, "", "block", percent, display, "", "200px"),
          ).toEqual(percent);
          expect(
            compute(mode, "100%", "block", percent, "", "", "200px", {
              ancestorStyle: { display },
            }),
          ).toEqual(fallback);
        }
      });
      it(`uses the ratio after an unresolved percentage becomes auto in ${mode}`, function () {
        const percent = new Css.Numeric(100, "%");
        for (const parentSize of ["100%", "calc(100% - 10px)"]) {
          expect(
            compute(mode, parentSize, "block", percent, "", "1 / 1"),
          ).toEqual(percent);
        }
      });
      it(`uses normalized display for blockified inline fallback in ${mode}`, function () {
        for (const options of [{ float: "left" }, { position: "absolute" }]) {
          expect(
            compute(mode, "", "inline", undefined, "", "", "", options),
          ).toBe(Css.ident.max_content);
        }
      });
      it(`retains fallback for degenerate preferred ratios in ${mode}`, function () {
        for (const ratio of ["0 / 1", "1 / 0", "0 / 0", "auto 0 / 1"]) {
          expect(compute(mode, "", "block", undefined, "", ratio)).toBe(
            Css.ident.max_content,
          );
        }
      });
      it(`ignores host flex/grid styles beyond viewRoot in ${mode}`, function () {
        for (const display of ["flex", "grid"]) {
          expect(
            compute(mode, "", "block", undefined, "", "", "", {
              configure({ ancestor, factory }) {
                factory.viewRoot = ancestor;
                const host = document.createElement("div");
                host.style.display = display;
                host.appendChild(ancestor);
              },
            }),
          ).toBe(Css.ident.max_content);
        }
      });
      it(`recognizes writing-mode-induced inline-block parents in ${mode}`, function () {
        const percent = new Css.Numeric(100, "%");
        for (const display of ["inline", "inline-block"]) {
          expect(
            compute(mode, "100px", "block", percent, display, "", "", {
              configure({ parent, ancestor }) {
                const vertical = mode !== "horizontal-tb";
                ancestor.style.writingMode = mode;
                parent.style.writingMode = vertical
                  ? "horizontal-tb"
                  : "vertical-lr";
                document.body.append(ancestor);
                expect(getComputedStyle(parent).display).toBe("inline-block");
              },
            }),
          ).toEqual(percent);
        }
      });
      it(`retains fallback for indefinite wrappers inside flex/grid items in ${mode}`, function () {
        const fallback = new Css.Numeric(
          mode === "horizontal-tb" ? 700 : 500,
          "px",
        );
        for (const display of ["flex", "grid"]) {
          for (const wrapper of ["flow-root", "block"]) {
            expect(
              compute(
                mode,
                "",
                "block",
                new Css.Numeric(100, "%"),
                wrapper,
                "",
                "200px",
                {
                  configure({ ancestor }) {
                    const layout = document.createElement("div");
                    layout.style.display = display;
                    layout.append(ancestor);
                  },
                },
              ),
            ).toEqual(fallback);
          }
          expect(
            compute(mode, "", "block", undefined, "", "", "", {
              ancestorStyle: { display },
            }),
          ).toBeUndefined();
        }
      });
      it(`retains the page-area fallback for indefinite blocks in ${mode}`, function () {
        expect(compute(mode, "", "block")).toBe(Css.ident.max_content);
        expect(compute(mode, "", "block", new Css.Numeric(100, "%"))).toEqual(
          new Css.Numeric(mode === "horizontal-tb" ? 700 : 500, "px"),
        );
      });
    }
  });

  it("computes the display of an inline box with a writing mode different from its parent's to inline-block", function () {
    const scope = new Exprs.LexicalScope(null);
    scope.defineName("left-page", new Exprs.Const(scope, false));
    const context = new Exprs.Context(scope, 800, 600, 16);
    context.style = { pageScope: scope };
    const factory = Object.create(Vgen.ViewFactory.prototype);
    Object.assign(factory, {
      context,
      nodeContext: { parent: { viewNode: document.createElement("p") } },
      sourceNode: document.createElement("span"),
      xmldoc: { root: document.createElement("html") },
      regionIds: [],
    });
    const computeDisplay = (parentMode, mode, display, float = "none") => {
      const result = {};
      factory.computeStyle(
        parentMode,
        false,
        {
          "writing-mode": new CssCascade.CascadeValue(Css.getName(mode), 1),
          display: new CssCascade.CascadeValue(
            display.includes(" ")
              ? new Css.SpaceList(
                  display.split(" ").map((name) => Css.getName(name)),
                )
              : Css.getName(display),
            1,
          ),
          float: new CssCascade.CascadeValue(Css.getName(float), 1),
        },
        result,
      );
      return result.display.toString();
    };
    expect(computeDisplay("vertical-rl", "horizontal-tb", "inline")).toBe(
      "inline-block",
    );
    expect(computeDisplay("horizontal-tb", "vertical-rl", "inline")).toBe(
      "inline-block",
    );
    expect(computeDisplay("vertical-rl", "vertical-lr", "inline")).toBe(
      "inline-block",
    );
    expect(computeDisplay("vertical-rl", "vertical-rl", "inline")).toBe(
      "inline",
    );
    // including the values equivalent to inline, which are kept as specified
    for (const display of [
      "inline flow",
      "flow inline",
      "initial",
      "unset",
      "INLINE",
    ]) {
      expect(computeDisplay("vertical-rl", "horizontal-tb", display)).toBe(
        "inline-block",
      );
    }
    // Other display types and out-of-flow boxes are not inline-blockified
    expect(computeDisplay("vertical-rl", "horizontal-tb", "block")).toBe(
      "block",
    );
    expect(computeDisplay("vertical-rl", "horizontal-tb", "inline-flex")).toBe(
      "inline-flex",
    );
    expect(
      computeDisplay("vertical-rl", "horizontal-tb", "inline", "left"),
    ).toBe("block");
  });

  it("preserves em and lh for a browser-resolved font shorthand", function () {
    const scope = new Exprs.LexicalScope(null);
    const context = new Exprs.Context(scope, 800, 600, 16, 20);
    const parent = document.createElement("div");
    const actual = parent.appendChild(document.createElement("div"));
    const reference = parent.appendChild(document.createElement("div"));
    parent.style.cssText = "font:16px/20px serif";
    reference.style.cssText = "font:10svw/1.5 serif;width:1em;height:1lh";
    document.body.append(parent);
    const computedStyle = {
      width: new Css.Numeric(1, "em"),
      height: new Css.Numeric(1, "lh"),
    };
    CssValidator.baseValidatorSet().validatePropertyAndHandleShorthand(
      "font",
      CssParser.parseValue(
        scope,
        new CssTokenizer.Tokenizer("10svw/1.5 serif", null),
        "",
      ),
      false,
      scope,
      {
        simpleProperty(name, value) {
          computedStyle[name] = value;
        },
        invalidPropertyValue() {
          fail("font shorthand rejected");
        },
        unknownProperty() {
          fail("font shorthand unrecognized");
        },
      },
    );
    const factory = Object.create(Vgen.ViewFactory.prototype);
    Object.assign(factory, {
      context,
      viewport: { window, layoutUnitAdj: 0 },
      xmldoc: { url: document.URL },
      sourceNode: actual,
      nodeContext: { parent: { viewNode: parent } },
    });
    try {
      factory.applyComputedStyles(actual, computedStyle);
      expect(actual.style.width).toBe("1em");
      expect(actual.style.height).toBe("1lh");
      for (const name of ["fontSize", "lineHeight", "width", "height"]) {
        expectFontMetricLength(
          parseFloat(getComputedStyle(actual)[name]),
          parseFloat(getComputedStyle(reference)[name]),
        );
      }
    } finally {
      parent.remove();
    }
  });

  it("takes the root font size and line height for a footnote area laid out before the root element on the page (Issue #2349)", function () {
    // The page box is in the page container, nested in the layout box, and
    // holds the bleed box (see OPFView), here without any inherited style.
    const pageBox = document.createElement("div");
    const bleedBox = pageBox.appendChild(document.createElement("div"));
    const pageArea = bleedBox.appendChild(document.createElement("div"));
    document.body.append(pageBox);
    const factory = Object.create(Vgen.ViewFactory.prototype);
    Object.assign(factory, {
      context: { rootFontSize: 12, rootLineHeight: 16.8, initialFontSize: 16 },
      viewport: { window, layoutUnitAdj: 0, layoutUnitPerPixel: 64 },
      page: { pageAreaElement: pageArea },
    });
    try {
      // The root element is not laid out on the page yet: the page box has
      // the browser defaults.
      expect(factory.getFootnoteAreaInheritedMetrics()).toEqual({
        fontSize: 12,
        lineHeight: 16.8,
      });
      // The root element is laid out on the page: its inherited properties
      // are set on the page box.
      pageBox.style.fontSize = "10px";
      pageBox.style.lineHeight = "15px";
      expect(factory.getFootnoteAreaInheritedMetrics()).toEqual({
        fontSize: 10,
        lineHeight: 15,
      });
    } finally {
      pageBox.remove();
    }
  });

  it("resolves dependent em using a font size measured in the parent font", function () {
    const parent = document.createElement("div");
    parent.style.cssText = 'font:32px "Courier New"';
    const child = parent.appendChild(document.createElement("span"));
    child.style.fontSize = "2cap";
    document.body.append(parent);
    const context = new Exprs.Context(
      new Exprs.LexicalScope(null),
      800,
      600,
      16,
      20,
    );
    context.fontMetrics = new FontMetrics(document);
    const factory = Object.create(Vgen.ViewFactory.prototype);
    Object.assign(factory, {
      context,
      viewport: { window },
      nodeContext: { parent: { viewNode: parent } },
      getParentComputedMetrics: () => ({ fontSize: 32, lineHeight: 40 }),
    });
    try {
      expectFontMetricLength(
        factory.getEmUnitSize("margin-left", new Css.Numeric(2, "cap")),
        parseFloat(getComputedStyle(child).fontSize),
      );
    } finally {
      parent.remove();
    }
  });

  it("compensates font-relative lengths for the font-size adjustment (Issue #1590)", function () {
    // A large adjustment makes an uncompensated length differ by far more
    // than the tolerance.
    const layoutUnitAdj = 0.25;
    const parent = document.createElement("div");
    parent.style.cssText = `font:16px monospace;--viv-layoutUnitAdj:${layoutUnitAdj}px`;
    const child = parent.appendChild(document.createElement("div"));
    const calcChild = parent.appendChild(document.createElement("div"));
    const reference = parent.appendChild(document.createElement("div"));
    reference.style.cssText =
      "width:20ch;line-height:2ch;margin-left:calc(10em + 10ch)";
    document.body.append(parent);
    const context = new Exprs.Context(
      new Exprs.LexicalScope(null),
      800,
      600,
      16,
      20,
    );
    context.fontMetrics = new FontMetrics(document);
    const factory = Object.create(Vgen.ViewFactory.prototype);
    Object.assign(factory, {
      context,
      viewport: { window, layoutUnitAdj, layoutUnitPerPixel: 64 },
      xmldoc: { url: document.URL },
      sourceNode: child,
      nodeContext: { parent: { viewNode: parent } },
      getParentComputedMetrics: () => ({ fontSize: 16, lineHeight: 20 }),
    });
    try {
      factory.applyComputedStyles(child, {
        "font-size": new Css.Numeric(16, "px"),
        "line-height": new Css.Numeric(2, "ch"),
        width: new Css.Numeric(20, "ch"),
      });
      factory.applyComputedStyles(calcChild, {
        "font-size": new Css.Numeric(16, "px"),
        "margin-left": CssParser.parseValue(
          context.scope,
          new CssTokenizer.Tokenizer("calc(10em + 10ch)", null),
          "",
        ),
      });
      const referenceStyle = getComputedStyle(reference);
      expect(parseFloat(getComputedStyle(child).fontSize)).toBe(
        16 - layoutUnitAdj,
      );
      expectFontMetricLength(
        parseFloat(getComputedStyle(child).width),
        parseFloat(referenceStyle.width),
      );
      // The line height is still adjusted once, like a px line height.
      expectFontMetricLength(
        parseFloat(getComputedStyle(child).lineHeight),
        parseFloat(referenceStyle.lineHeight) - layoutUnitAdj,
      );
      expectFontMetricLength(
        parseFloat(getComputedStyle(calcChild).marginLeft),
        parseFloat(referenceStyle.marginLeft),
      );
    } finally {
      parent.remove();
    }
  });

  it("compensates font metrics by their ratio measured in Firefox (Issue #1590)", function () {
    if (Base.browserType !== "firefox") {
      pending("Only Firefox scales the units by measured font metrics.");
    }
    // Firefox rounds font metrics to 1/60 px at each font size, e.g. a 0.5em
    // ch of 7.875px at 15.75px to 7.8833px, so the compensation must follow
    // the measured metrics, not the font sizes. The metrics are stubbed to
    // make the test independent of the fonts installed.
    const layoutUnitAdj = 0.25;
    const fontSize = 16 - layoutUnitAdj;
    const parent = document.createElement("div");
    parent.style.cssText = `font:16px monospace;--viv-layoutUnitAdj:${layoutUnitAdj}px`;
    const child = parent.appendChild(document.createElement("div"));
    const reference = parent.appendChild(document.createElement("div"));
    reference.style.fontSize = `${fontSize}px`;
    document.body.append(parent);
    const context = new Exprs.Context(
      new Exprs.LexicalScope(null),
      800,
      600,
      16,
      20,
    );
    const factory = Object.create(Vgen.ViewFactory.prototype);
    Object.assign(factory, {
      context,
      viewport: { window, layoutUnitAdj, layoutUnitPerPixel: 60 },
      xmldoc: { url: document.URL },
      sourceNode: child,
      nodeContext: { parent: { viewNode: parent } },
      getParentComputedMetrics: () => ({ fontSize: 16, lineHeight: 20 }),
    });
    const compensate = (metric, value) => {
      context.measureFontUnit = (unit, size) =>
        unit === "ch" ? metric(size) : null;
      factory.applyComputedStyles(child, {
        "font-size": new Css.Numeric(16, "px"),
        "margin-left": CssParser.parseValue(
          context.scope,
          new CssTokenizer.Tokenizer(value, null),
          "",
        ),
      });
      return parseFloat(getComputedStyle(child).marginLeft);
    };
    const resolve = (value) => {
      reference.style.marginLeft = value;
      return parseFloat(getComputedStyle(reference).marginLeft);
    };
    try {
      // The same ch at both font sizes leaves ch as it is, while em is scaled.
      expectFontMetricLength(
        compensate(() => 8, "calc(10em + 10ch)"),
        resolve("calc(160px + 10ch)"),
      );
      // Otherwise ch is scaled by the metric at the unadjusted font size over
      // that at the adjusted one.
      expectFontMetricLength(
        compensate((size) => (size === 16 ? 8 : 7.75), "20ch"),
        resolve(`calc(20ch * ${8 / 7.75})`),
      );
      // Without the metrics, the units are scaled like em.
      for (const metric of [null, 0]) {
        expectFontMetricLength(
          compensate(() => metric, "20ch"),
          resolve(`calc(20ch * ${16 / fontSize})`),
        );
      }
    } finally {
      parent.remove();
    }
  });

  it("leaves letter-spacing and word-spacing in proportion to the adjusted font (Issue #1590)", function () {
    // They are added to the advances of the text, e.g. `letter-spacing: 1ch`
    // in WPT css/css-text/tab-size/tab-size-spacing-002.html is compared with
    // the advance of a space in a monospace font.
    const layoutUnitAdj = 0.25;
    const parent = document.createElement("div");
    parent.style.cssText = `font:16px monospace;--viv-layoutUnitAdj:${layoutUnitAdj}px`;
    const child = parent.appendChild(document.createElement("div"));
    const reference = parent.appendChild(document.createElement("div"));
    reference.style.cssText = `font-size:${16 - layoutUnitAdj}px;letter-spacing:1ch;word-spacing:calc(1em + 1ch)`;
    document.body.append(parent);
    const context = new Exprs.Context(
      new Exprs.LexicalScope(null),
      800,
      600,
      16,
      20,
    );
    context.fontMetrics = new FontMetrics(document);
    const factory = Object.create(Vgen.ViewFactory.prototype);
    Object.assign(factory, {
      context,
      viewport: { window, layoutUnitAdj, layoutUnitPerPixel: 64 },
      xmldoc: { url: document.URL },
      sourceNode: child,
      nodeContext: { parent: { viewNode: parent } },
      getParentComputedMetrics: () => ({ fontSize: 16, lineHeight: 20 }),
    });
    try {
      factory.applyComputedStyles(child, {
        "font-size": new Css.Numeric(16, "px"),
        "letter-spacing": new Css.Numeric(1, "ch"),
        "word-spacing": CssParser.parseValue(
          context.scope,
          new CssTokenizer.Tokenizer("calc(1em + 1ch)", null),
          "",
        ),
      });
      const childStyle = getComputedStyle(child);
      const referenceStyle = getComputedStyle(reference);
      expect(childStyle.letterSpacing).toBe(referenceStyle.letterSpacing);
      expect(childStyle.wordSpacing).toBe(referenceStyle.wordSpacing);
    } finally {
      parent.remove();
    }
  });

  it("keeps negative font-relative lengths that a property rejects invalid (Issue #1590)", function () {
    // The browser rejects a negative max-height, e.g. `max-height: -1ex` in
    // WPT css/CSS2/normal-flow/max-height-078.xht, while it accepts calc() of
    // the length and clamps it to zero.
    const layoutUnitAdj = 0.25;
    const parent = document.createElement("div");
    parent.style.cssText = `font:16px monospace;--viv-layoutUnitAdj:${layoutUnitAdj}px`;
    const child = parent.appendChild(document.createElement("div"));
    const reference = parent.appendChild(document.createElement("div"));
    reference.style.marginLeft = "-10em";
    reference.style.setProperty(
      "-webkit-text-stroke-width",
      "calc(-1em + 20px)",
    );
    document.body.append(parent);
    const context = new Exprs.Context(
      new Exprs.LexicalScope(null),
      800,
      600,
      16,
      20,
    );
    context.fontMetrics = new FontMetrics(document);
    const factory = Object.create(Vgen.ViewFactory.prototype);
    Object.assign(factory, {
      context,
      viewport: { window, layoutUnitAdj, layoutUnitPerPixel: 64 },
      xmldoc: { url: document.URL },
      sourceNode: child,
      nodeContext: { parent: { viewNode: parent } },
      getParentComputedMetrics: () => ({ fontSize: 16, lineHeight: 20 }),
    });
    try {
      factory.applyComputedStyles(child, {
        "font-size": new Css.Numeric(16, "px"),
        "max-height": new Css.Numeric(-1, "ch"),
        // A top-level em length is converted to px before the compensation.
        "margin-left": CssParser.parseValue(
          context.scope,
          new CssTokenizer.Tokenizer("calc(-10em)", null),
          "",
        ),
        // The browser knows this property only with the prefix that
        // Base.setCSSProperty() adds.
        "text-stroke-width": CssParser.parseValue(
          context.scope,
          new CssTokenizer.Tokenizer("calc(-1em + 20px)", null),
          "",
        ),
      });
      expect(getComputedStyle(child).maxHeight).toBe("none");
      // A negative length that the property accepts is still compensated.
      expectFontMetricLength(
        parseFloat(getComputedStyle(child).marginLeft),
        parseFloat(getComputedStyle(reference).marginLeft),
      );
      expectFontMetricLength(
        parseFloat(
          getComputedStyle(child).getPropertyValue("-webkit-text-stroke-width"),
        ),
        parseFloat(
          getComputedStyle(reference).getPropertyValue(
            "-webkit-text-stroke-width",
          ),
        ),
      );
    } finally {
      parent.remove();
    }
  });

  it("compensates for the font size that Chromium uses for font metrics (Issue #1590)", function () {
    if (Base.browserType !== "chromium") {
      pending("Only Chromium floors the font size used for font metrics.");
    }
    // Chromium floors the font size scaled by the device pixel ratio (the
    // zoom of the layout) for the font metrics, e.g. 16px - 0.0025px to
    // 15.99px at a ratio of 1 and to 15.995px at 2, and further truncates it
    // to 15.984375px (a multiple of 1/64 px) on Linux. Compensating only the
    // adjustment would leave the ch box about 0.05px or more narrower than the
    // reference. em resolves against the font size itself, which is not
    // floored, so compensating it like ch would make the subtraction about
    // 0.08px or more smaller than the reference. The font size without the
    // adjustment is quantized as well, e.g. 15.333px to 15.33px, the same as
    // 15.333px - 0.0025px, so a ch length at that size must stay as it is.
    // ic falls back to em for a font without 水 (e.g. a monospace font), and
    // then resolves against the font size itself like em.
    const layoutUnitAdj = 0.0025;
    const parent = document.createElement("div");
    parent.style.cssText = `font:16px monospace;--viv-layoutUnitAdj:${layoutUnitAdj}px`;
    const child = parent.appendChild(document.createElement("div"));
    const emChild = parent.appendChild(document.createElement("div"));
    const fractionalChild = parent.appendChild(document.createElement("div"));
    const icChild = parent.appendChild(document.createElement("div"));
    const reference = parent.appendChild(document.createElement("div"));
    reference.style.cssText =
      "width:40ch;margin-left:calc(960px - 40em);margin-right:calc(960px - 40ic)";
    const fractionalReference = parent.appendChild(
      document.createElement("div"),
    );
    fractionalReference.style.cssText =
      "font-size:15.333px;margin-left:calc(960px - 40ch)";
    document.body.append(parent);
    const context = new Exprs.Context(
      new Exprs.LexicalScope(null),
      800,
      600,
      16,
      20,
    );
    context.fontMetrics = new FontMetrics(document);
    const factory = Object.create(Vgen.ViewFactory.prototype);
    Object.assign(factory, {
      context,
      viewport: {
        window,
        layoutUnitAdj,
        layoutUnitPerPixel: 64 * window.devicePixelRatio,
      },
      xmldoc: { url: document.URL },
      sourceNode: child,
      nodeContext: { parent: { viewNode: parent } },
      getParentComputedMetrics: () => ({ fontSize: 16, lineHeight: 20 }),
    });
    try {
      factory.applyComputedStyles(child, {
        "font-size": new Css.Numeric(16, "px"),
        width: new Css.Numeric(40, "ch"),
      });
      factory.applyComputedStyles(emChild, {
        "font-size": new Css.Numeric(16, "px"),
        "margin-left": CssParser.parseValue(
          context.scope,
          new CssTokenizer.Tokenizer("calc(960px - 40em)", null),
          "",
        ),
      });
      factory.applyComputedStyles(icChild, {
        "font-size": new Css.Numeric(16, "px"),
        "margin-right": CssParser.parseValue(
          context.scope,
          new CssTokenizer.Tokenizer("calc(960px - 40ic)", null),
          "",
        ),
      });
      factory.applyComputedStyles(fractionalChild, {
        "font-size": new Css.Numeric(15.333, "px"),
        "margin-left": CssParser.parseValue(
          context.scope,
          new CssTokenizer.Tokenizer("calc(960px - 40ch)", null),
          "",
        ),
      });
      const referenceStyle = getComputedStyle(reference);
      expect(
        Math.abs(
          parseFloat(getComputedStyle(child).width) -
            parseFloat(referenceStyle.width),
        ),
      ).toBeLessThan(0.02);
      expect(
        Math.abs(
          parseFloat(getComputedStyle(emChild).marginLeft) -
            parseFloat(referenceStyle.marginLeft),
        ),
      ).toBeLessThan(0.02);
      expect(
        Math.abs(
          parseFloat(getComputedStyle(fractionalChild).marginLeft) -
            parseFloat(getComputedStyle(fractionalReference).marginLeft),
        ),
      ).toBeLessThan(0.02);
      expect(
        Math.abs(
          parseFloat(getComputedStyle(icChild).marginRight) -
            parseFloat(referenceStyle.marginRight),
        ),
      ).toBeLessThan(0.02);
    } finally {
      parent.remove();
    }
  });

  it("compensates lengths only for an inherited font size that is adjusted (Issue #1590)", function () {
    const layoutUnitAdj = 0.25;
    const lengths = "calc(960px - 40em)";
    const context = new Exprs.Context(
      new Exprs.LexicalScope(null),
      800,
      600,
      16,
      20,
    );
    context.fontMetrics = new FontMetrics(document);
    const container = document.createElement("div");
    container.style.cssText = `font-family:monospace;--viv-layoutUnitAdj:${layoutUnitAdj}px`;
    document.body.append(container);
    // An absolute font size in a function is not adjusted, so the em of a
    // child resolves against the specified 16px already. The generated
    // adjusted declaration of 16.25px computes to 16px as well, but em must
    // be the 16.25px that is specified.
    const cases = [
      ["clamp(16px, 16px, 16px)", "16px"],
      [`calc(16.25px - var(--viv-layoutUnitAdj))`, "16.25px"],
    ];
    try {
      for (const [declaration, specified] of cases) {
        const parent = container.appendChild(document.createElement("div"));
        parent.style.fontSize = declaration;
        const child = parent.appendChild(document.createElement("div"));
        const reference = container.appendChild(document.createElement("div"));
        reference.style.cssText = `font-size:${specified};margin-left:${lengths}`;
        const factory = Object.create(Vgen.ViewFactory.prototype);
        Object.assign(factory, {
          context,
          viewport: { window, layoutUnitAdj, layoutUnitPerPixel: 64 },
          xmldoc: { url: document.URL },
          sourceNode: child,
          nodeContext: { parent: { viewNode: parent } },
        });
        factory.applyComputedStyles(child, {
          "margin-left": CssParser.parseValue(
            context.scope,
            new CssTokenizer.Tokenizer(lengths, null),
            "",
          ),
        });
        expectFontMetricLength(
          parseFloat(getComputedStyle(child).marginLeft),
          parseFloat(getComputedStyle(reference).marginLeft),
        );
      }
    } finally {
      container.remove();
    }
  });

  it("compensates lengths under a font-size function only when it keeps the adjustment (Issue #1590)", function () {
    const layoutUnitAdj = 0.25;
    const lengths = "calc(960px - 40em)";
    const context = new Exprs.Context(
      new Exprs.LexicalScope(null),
      800,
      600,
      16,
      20,
    );
    context.fontMetrics = new FontMetrics(document);
    const parseValue = (text) =>
      CssParser.parseValue(
        context.scope,
        new CssTokenizer.Tokenizer(text, null),
        "",
      );
    const createFactory = (sourceNode, parent) => {
      const factory = Object.create(Vgen.ViewFactory.prototype);
      return Object.assign(factory, {
        context,
        viewport: { window, layoutUnitAdj, layoutUnitPerPixel: 64 },
        xmldoc: { url: document.URL },
        sourceNode,
        nodeContext: { parent: { viewNode: parent } },
      });
    };
    const container = document.createElement("div");
    container.style.cssText = `font-family:monospace;font-size:calc(16.25px - var(--viv-layoutUnitAdj));--viv-layoutUnitAdj:${layoutUnitAdj}px`;
    document.body.append(container);
    // The 16.25px of the container is adjusted to 16px. An absolute argument
    // that wins over the em, e.g. the 16.25px minimum of the first clamp(),
    // gives a font size that the adjustment does not change, while the em of
    // the last clamp() wins and keeps the adjustment.
    const cases = [
      ["clamp(16.25px, 1em, 24px)", "16.25px"],
      ["max(12px, 0.5em)", "12px"],
      ["clamp(10px, 1em, 24px)", "16.25px"],
    ];
    try {
      for (const [declaration, specified] of cases) {
        const parent = container.appendChild(document.createElement("div"));
        const child = parent.appendChild(document.createElement("div"));
        const reference = container.appendChild(document.createElement("div"));
        reference.style.cssText = `font-size:${specified};margin-left:${lengths}`;
        createFactory(parent, container).applyComputedStyles(parent, {
          "font-size": parseValue(declaration),
        });
        createFactory(child, parent).applyComputedStyles(child, {
          "margin-left": parseValue(lengths),
        });
        expectFontMetricLength(
          parseFloat(getComputedStyle(child).marginLeft),
          parseFloat(getComputedStyle(reference).marginLeft),
        );
      }
      // An element that declares the inherited font size, e.g. with
      // `font-size: inherit`, compensates its lengths like one that does not
      // declare it.
      for (const keyword of [Css.ident.inherit, Css.ident.unset]) {
        const element = container.appendChild(document.createElement("div"));
        const reference = container.appendChild(document.createElement("div"));
        reference.style.cssText = `font-size:16.25px;margin-left:${lengths}`;
        createFactory(element, container).applyComputedStyles(element, {
          "font-size": keyword,
          "margin-left": parseValue(lengths),
        });
        expectFontMetricLength(
          parseFloat(getComputedStyle(element).marginLeft),
          parseFloat(getComputedStyle(reference).marginLeft),
        );
      }
    } finally {
      container.remove();
    }
  });

  it("measures the font metrics of font-family: initial in the initial font (Issue #1590)", function () {
    if (Base.browserType !== "chromium") {
      pending("Only Chromium floors the font size used for font metrics.");
    }
    const layoutUnitAdj = 0.0025;
    const fontFamily = '"Hiragino Sans", "Noto Sans CJK JP", "Yu Gothic"';
    const context = new Exprs.Context(
      new Exprs.LexicalScope(null),
      800,
      600,
      16,
      20,
    );
    context.fontMetrics = new FontMetrics(document);
    const parent = document.createElement("div");
    parent.lang = "en";
    parent.style.cssText = `font-family:${fontFamily};font-size:calc(16px - var(--viv-layoutUnitAdj));--viv-layoutUnitAdj:${layoutUnitAdj}px`;
    const child = parent.appendChild(document.createElement("div"));
    const reference = parent.appendChild(document.createElement("div"));
    reference.style.cssText = "font-size:16px;font-family:initial;width:40ic";
    document.body.append(parent);
    const factory = Object.create(Vgen.ViewFactory.prototype);
    Object.assign(factory, {
      context,
      viewport: {
        window,
        layoutUnitAdj,
        layoutUnitPerPixel: 64 * window.devicePixelRatio,
      },
      xmldoc: { url: document.URL },
      sourceNode: child,
      nodeContext: { parent: { viewNode: parent } },
    });
    try {
      // ic resolves against the quantized font size for a font that has 水,
      // e.g. a Japanese font, and falls back to em for one that does not,
      // e.g. the initial font for English in a headless browser. The child
      // must be measured in the initial font, not in the parent's one.
      if (
        factory.isFontMetricQuantized("ic", {
          "font-family": fontFamily,
          lang: "en",
        }) === factory.isFontMetricQuantized("ic", { lang: "en" })
      ) {
        pending("Needs a Japanese font and an initial font without 水.");
      }
      factory.applyComputedStyles(child, {
        "font-family": Css.ident.initial,
        width: new Css.Numeric(40, "ic"),
      });
      expect(
        Math.abs(
          parseFloat(getComputedStyle(child).width) -
            parseFloat(getComputedStyle(reference).width),
        ),
      ).toBeLessThan(0.02);
    } finally {
      parent.remove();
    }
  });

  it("uses parent normal metrics for font-size while re-resolving inherited normal for ordinary lh", function () {
    const parent = document.createElement("div");
    parent.style.cssText = 'font:37px/normal "Courier New";margin-left:1lh';
    const child = parent.appendChild(document.createElement("div"));
    const reference = parent.appendChild(document.createElement("div"));
    reference.style.cssText = "font-size:16px;font-family:Arial;width:1lh";
    document.body.append(parent);
    const context = new Exprs.Context(
      new Exprs.LexicalScope(null),
      800,
      600,
      16,
      20,
    );
    context.fontMetrics = new FontMetrics(document);
    const factory = Object.create(Vgen.ViewFactory.prototype);
    Object.assign(factory, {
      context,
      viewport: { window, layoutUnitAdj: 0, layoutUnitPerPixel: 64 },
      xmldoc: { url: document.URL },
      sourceNode: child,
      nodeContext: { parent: { viewNode: parent } },
    });
    try {
      expectFontMetricLength(
        factory.getLineHeightUnitSize("font-size"),
        parseFloat(getComputedStyle(parent).marginLeft),
      );
      factory.applyComputedStyles(child, {
        "font-family": new Css.Str("Arial"),
        "font-size": new Css.Numeric(16, "px"),
        width: new Css.Numeric(1, "lh"),
      });
      expectFontMetricLength(
        parseFloat(getComputedStyle(child).width),
        parseFloat(getComputedStyle(reference).width),
      );
      expect(getComputedStyle(child).lineHeight).toBe("normal");
      const metrics = factory.getComputedFontMetrics(child, {
        fontSize: 37,
        lineHeight: 99,
      });
      expectFontMetricLength(
        metrics.lineHeight,
        parseFloat(getComputedStyle(reference).width),
      );
    } finally {
      parent.remove();
    }
  });

  it("preserves normal for explicit line-height resets on the source root", function () {
    for (const keyword of [
      Css.ident.initial,
      Css.ident.inherit,
      Css.ident.unset,
    ]) {
      const context = new Exprs.Context(
        new Exprs.LexicalScope(null),
        800,
        600,
        16,
        20,
      );
      context.fontMetrics = new FontMetrics(document);
      const source = document.createElement("html");
      const style = { "line-height": new CssCascade.CascadeValue(keyword, 1) };
      const factory = {
        context,
        regionIds: [],
        styler: { getStyle: () => style },
      };
      const result = Vgen.ViewFactory.prototype.inheritFromSourceParent.call(
        factory,
        { sourceNode: source, shadowContext: null, parent: null },
        style,
      ).elementStyle;
      expect([Css.ident.initial, Css.ident.normal]).toContain(
        result["line-height"].value,
      );
    }
  });

  describe("getFlexBreaks (Issue #2442)", function () {
    function getFlexBreaks(style, childStyle = {}, beforeStyle = {}) {
      const element = document.createElement("div");
      element.innerHTML = " <p></p> ";
      const mapValues = (style, toValue) =>
        Object.fromEntries(
          Object.entries(style).map(([name, value]) => [name, toValue(value)]),
        );
      const toStyle = (style) =>
        mapValues(style, (value) => ({ value: Css.getName(value) }));
      return Vgen.ViewFactory.prototype.getFlexBreaks.call(
        null,
        { parent: null },
        element,
        {
          getStyle: (e) =>
            e === element
              ? { _pseudos: { before: toStyle(beforeStyle) } }
              : toStyle(childStyle),
        },
        mapValues(style, Css.getName),
      );
    }

    it("finds where the container can be broken", function () {
      const column = { "flex-direction": "column" };
      expect(getFlexBreaks(column)).toBe("items");
      expect(getFlexBreaks({ ...column, "flex-wrap": "initial" })).toBe(
        "items",
      );
      expect(getFlexBreaks({ "flex-wrap": "wrap" })).toBe("lines");
      expect(
        getFlexBreaks({ "flex-direction": "unset", "flex-wrap": "WRAP" }),
      ).toBe("lines");
    });

    it("keeps other containers whole", function () {
      const column = { "flex-direction": "column" };
      expect(getFlexBreaks({})).toBe(null);
      expect(getFlexBreaks({ "flex-direction": "inherit" })).toBe(null);
      expect(getFlexBreaks({ ...column, "flex-wrap": "wrap" })).toBe(null);
      expect(getFlexBreaks({ ...column, height: "inherit" })).toBe(null);
      expect(getFlexBreaks({ ...column, width: "inherit" })).toBe("items");
      expect(getFlexBreaks(column, { display: "contents" })).toBe(null);
      expect(getFlexBreaks(column, { order: "1" })).toBe(null);
      expect(getFlexBreaks(column, {}, { order: "1" })).toBe(null);
    });
  });

  describe("inheritFromSourceParent", function () {
    function inherit(
      fontSize,
      lineHeight,
      parentFamily,
      currentFamily,
      options = {},
    ) {
      const scope = new Exprs.LexicalScope(null);
      const context = new Exprs.Context(scope, 800, 600, 16, 20);
      context.fontMetrics = new FontMetrics(document);
      const value = (text, priority = 1) =>
        new CssCascade.CascadeValue(
          CssParser.parseValue(
            scope,
            new CssTokenizer.Tokenizer(text, null),
            "",
          ),
          priority,
        );
      const root = document.createElement("div");
      const parent = root.appendChild(document.createElement("p"));
      const footnote = parent.appendChild(document.createElement("span"));
      const currentStyle = {
        "font-size": value(fontSize),
        "line-height": value(lineHeight),
      };
      for (const [name, text] of Object.entries(options.properties || {})) {
        currentStyle[name] = value(text);
      }
      if (currentFamily)
        currentStyle["font-family"] = value(currentFamily, options.ownPriority);
      if (options.region)
        currentStyle._regions = {
          footnote: Object.fromEntries(
            Object.entries(options.region).map(([name, text]) => [
              name,
              value(text),
            ]),
          ),
        };
      if (options.conditional)
        currentStyle._viewConditionalStyles = [
          {
            matcher: { matches: () => true },
            styles: Object.fromEntries(
              Object.entries(options.conditional).map(([name, text]) => [
                name,
                value(text),
              ]),
            ),
          },
        ];
      const parentStyle = {
        "font-size": value("20px"),
        "line-height": value(options.parentLineHeight || "1.5"),
      };
      if (parentFamily)
        parentStyle["font-family"] = value(
          parentFamily,
          options.parentPriority,
        );
      if (options.parentFontWeight)
        parentStyle["font-weight"] = value(options.parentFontWeight);
      if (options.parentConditional)
        parentStyle._viewConditionalStyles = [
          {
            matcher: {
              matches: () => options.parentConditionalMatches !== false,
            },
            styles: Object.fromEntries(
              Object.entries(options.parentConditional).map(([name, text]) => [
                name,
                value(text),
              ]),
            ),
          },
        ];
      if (options.parentRegion)
        parentStyle._regions = {
          footnote: Object.fromEntries(
            Object.entries(options.parentRegion).map(([name, text]) => [
              name,
              value(text, 10000),
            ]),
          ),
        };
      const styles = new Map([
        [root, { "font-size": value("16px"), "line-height": value("40px") }],
        [parent, parentStyle],
        [footnote, currentStyle],
      ]);
      const factory = {
        context,
        regionIds: [],
        isFootnote: true,
        styler: { getStyle: (element) => styles.get(element) },
      };
      return Vgen.ViewFactory.prototype.inheritFromSourceParent.call(
        factory,
        { sourceNode: footnote, shadowContext: null, parent: null },
        currentStyle,
      ).elementStyle;
    }

    it("uses ancestor view-conditional metrics without the child's region rules", function () {
      const parent = document.createElement("div");
      const child = parent.appendChild(document.createElement("span"));
      document.body.append(parent);
      try {
        for (const matches of [true, false]) {
          parent.style.cssText = matches
            ? "font:700 28px/60px Arial"
            : 'font:20px/30px "Courier New"';
          for (const fontSize of ["2cap", "1lh"]) {
            child.style.cssText = `font-family:Courier New;font-size:${fontSize}`;
            const style = inherit(
              fontSize,
              "normal",
              '"Courier New"',
              '"Courier New"',
              {
                parentConditionalMatches: matches,
                parentConditional: {
                  "font-family": "Arial",
                  "font-size": "28px",
                  "font-weight": "700",
                  "line-height": "60px",
                },
                parentRegion: {
                  "font-family": "Verdana",
                  "font-size": "80px",
                  "line-height": "90px",
                },
              },
            );
            expectFontMetricLength(
              style["font-size"].value.num,
              parseFloat(getComputedStyle(child).fontSize),
            );
          }
        }
      } finally {
        parent.remove();
      }
    });

    it("uses parent font metrics for font-size and current metrics for line-height", function () {
      const parent = document.createElement("div");
      parent.style.cssText = 'font:20px "Courier New"';
      const child = parent.appendChild(document.createElement("span"));
      child.style.cssText =
        "font-family:Arial;font-size:calc(2cap + 1px);line-height:3cap";
      document.body.append(parent);
      try {
        const native = getComputedStyle(child);
        const style = inherit(
          "calc(2cap + 1px)",
          "3cap",
          '"Courier New"',
          "Arial",
        );
        const context = new Exprs.Context(
          new Exprs.LexicalScope(null),
          800,
          600,
          16,
          20,
        );
        const size = CssCascade.evaluateCSSToCSS(
          context,
          style["font-size"].value,
          "font-size",
        );
        const height = CssCascade.evaluateCSSToCSS(
          context,
          style["line-height"].value,
          "line-height",
        );
        expectFontMetricLength(size.num, parseFloat(native.fontSize));
        expectFontMetricLength(height.num, parseFloat(native.lineHeight));
        expect(style["font-family"].value.toString()).toBe("Arial");
      } finally {
        parent.remove();
      }
    });

    it("does not let inherited font priority override a footnote region declaration", function () {
      const style = inherit(
        "calc(2cap + 1px)",
        "normal",
        '"Courier New"',
        null,
        { parentPriority: 10000, region: { "font-family": "Arial" } },
      );
      const context = new Exprs.Context(
        new Exprs.LexicalScope(null),
        800,
        600,
        16,
        20,
      );
      const merged = CssCascade.flattenCascadedStyle(style, context, [], true);
      expect(merged["font-family"].value.toString()).toBe("Arial");
      const probe = document.createElement("span");
      probe.style.cssText = 'font:20px "Courier New";margin-left:2cap';
      document.body.append(probe);
      try {
        expectFontMetricLength(
          CssCascade.evaluateCSSToCSS(
            context,
            style["font-size"].value,
            "font-size",
          ).num,
          parseFloat(getComputedStyle(probe).marginLeft) + 1,
        );
      } finally {
        probe.remove();
      }
    });

    it("keeps own font declarations authoritative and lets view conditions replace inheritance", function () {
      const context = new Exprs.Context(
        new Exprs.LexicalScope(null),
        800,
        600,
        16,
        20,
      );
      const own = inherit("16px", "normal", '"Courier New"', "Verdana", {
        ownPriority: 10000,
        parentPriority: 20000,
        region: { "font-family": "Arial" },
      });
      expect(
        CssCascade.flattenCascadedStyle(own, context, [], true)[
          "font-family"
        ].value.toString(),
      ).toBe("Verdana");
      const conditional = inherit("16px", "normal", '"Courier New"', null, {
        parentPriority: 10000,
        conditional: { "font-family": "Arial" },
      });
      expect(
        CssCascade.flattenCascadedStyle(conditional, context, [], true)[
          "font-family"
        ].value.toString(),
      ).toBe("Arial");
    });

    it("uses winning region and view fonts for dependent lengths after resolving font-size", function () {
      const parent = document.createElement("div");
      parent.style.cssText = 'font:20px "Courier New"';
      const child = parent.appendChild(document.createElement("span"));
      document.body.append(parent);
      try {
        for (const rule of ["region", "conditional"]) {
          for (const size of ["20px", "calc(2cap + 1px)"]) {
            child.style.cssText = `font-family:Arial;font-size:${size};line-height:2cap;letter-spacing:1cap`;
            const native = getComputedStyle(child);
            const style = inherit(size, "2cap", '"Courier New"', null, {
              parentPriority: 10000,
              [rule]: { "font-family": "Arial" },
              properties: { "letter-spacing": "1cap" },
            });
            const context = new Exprs.Context(
              new Exprs.LexicalScope(null),
              800,
              600,
              16,
              20,
            );
            for (const [name, nativeValue] of [
              ["font-size", native.fontSize],
              ["line-height", native.lineHeight],
              ["letter-spacing", native.letterSpacing],
            ]) {
              const actual = CssCascade.evaluateCSSToCSS(
                context,
                style[name].value,
                name,
              );
              expectFontMetricLength(actual.num, parseFloat(nativeValue));
            }
          }
        }
      } finally {
        parent.remove();
      }
    });

    it("leaves metric lengths for the winning region or view font-size to resolve", function () {
      for (const rule of ["region", "conditional"]) {
        for (const fontSize of ["40px", "2em"]) {
          const style = inherit("20px", "normal", '"Courier New"', null, {
            parentPriority: 10000,
            [rule]: { "font-size": fontSize },
            properties: { "letter-spacing": "1cap" },
          });
          expect(style["letter-spacing"].value.toString())
            .withContext(`${rule}: ${fontSize}`)
            .toBe("1cap");
          const flattened = CssCascade.flattenCascadedStyle(
            style,
            new Exprs.Context(new Exprs.LexicalScope(null), 800, 600, 16, 20),
            [],
            rule === "region",
          );
          expect(flattened["font-size"].value.toString())
            .withContext(`${rule}: ${fontSize}`)
            .toBe(fontSize);
        }
      }
    });

    it("leaves metric lengths for a relative winning region or view font-weight to resolve", function () {
      for (const rule of ["region", "conditional"]) {
        const style = inherit("20px", "2cap", '"Courier New"', null, {
          parentFontWeight: "900",
          [rule]: { "font-weight": "lighter" },
          properties: { "letter-spacing": "1cap" },
        });
        expect(style["line-height"].value.toString())
          .withContext(`${rule}: line-height`)
          .toBe("2cap");
        expect(style["letter-spacing"].value.toString())
          .withContext(`${rule}: letter-spacing`)
          .toBe("1cap");
        const flattened = CssCascade.flattenCascadedStyle(
          style,
          new Exprs.Context(new Exprs.LexicalScope(null), 800, 600, 16, 20),
          [],
          rule === "region",
        );
        expect(flattened["font-weight"].value.toString())
          .withContext(`${rule}: font-weight`)
          .toBe("lighter");
      }
    });

    it("resolves source-parent lh before deferring current-font terms", function () {
      const sourceParent = document.createElement("div");
      const renderingParent = document.createElement("div");
      sourceParent.style.cssText = "font:20px/60px Arial";
      renderingParent.style.cssText = "font:16px/12px Arial";
      const reference = sourceParent.appendChild(
        document.createElement("span"),
      );
      const actual = renderingParent.appendChild(
        document.createElement("span"),
      );
      document.body.append(sourceParent, renderingParent);
      try {
        for (const rule of ["region", "conditional"]) {
          for (const override of [
            { "font-size": "40px" },
            { "font-weight": "lighter" },
          ]) {
            const size = override["font-size"] || "20px";
            reference.style.cssText = `font-size:${size};font-weight:100;line-height:calc(1lh + 1cap)`;
            const style = inherit("20px", "calc(1lh + 1cap)", "Arial", null, {
              parentLineHeight: "60px",
              [rule]: override,
            });
            const lineHeight = style["line-height"].value.toString();
            expect(lineHeight).toContain("60px");
            expect(lineHeight).toContain("1cap");
            expect(lineHeight).not.toMatch(/\blh\b/);
            actual.style.cssText = `font-size:${size};font-weight:100;line-height:${lineHeight}`;
            expectFontMetricLength(
              parseFloat(getComputedStyle(actual).lineHeight),
              parseFloat(getComputedStyle(reference).lineHeight),
            );
          }
        }
      } finally {
        sourceParent.remove();
        renderingParent.remove();
      }
    });

    it("uses source-parent normal metrics before applying the child's different font", function () {
      const parent = document.createElement("div");
      parent.style.cssText = 'font:20px/normal "Courier New";margin-left:1lh';
      document.body.append(parent);
      try {
        const expected = parseFloat(getComputedStyle(parent).marginLeft);
        for (const lineHeight of ["normal", "1lh", "calc(1lh + 2px)"]) {
          const style = inherit("1lh", lineHeight, '"Courier New"', "Arial", {
            parentLineHeight: "normal",
          });
          expectFontMetricLength(style["font-size"].value.num, expected);
          if (lineHeight === "normal") {
            expect(style["line-height"].value).toBe(Css.ident.normal);
          } else {
            expectFontMetricLength(
              style["line-height"].value.num,
              expected + (lineHeight.includes("calc") ? 2 : 0),
            );
          }
        }
      } finally {
        parent.remove();
      }
    });

    it("resolves an lh font size before applying its own line height", function () {
      const style = inherit("1lh", "1");
      expect(style["font-size"].value.toString()).toBe("30px");
      expect(style["line-height"].value.toString()).toBe("1");
    });

    it("resolves both lh declarations against the source parent", function () {
      const style = inherit("1lh", "2lh");
      expect(style["font-size"].value.toString()).toBe("30px");
      expect(style["line-height"].value.toString()).toBe("60px");
    });

    it("keeps the source parent line height for a font size calculation", function () {
      const style = inherit("calc(1lh + 2px)", "1");
      const fontSize = CssCascade.evaluateCSSToCSS(
        new Exprs.Context(new Exprs.LexicalScope(null), 800, 600, 16, 20),
        style["font-size"].value,
        "font-size",
      );
      expect(fontSize.toString()).toBe("32px");
      expect(style["line-height"].value.toString()).toBe("1");
    });
  });

  describe("inheritFromSource (Issue #3003)", function () {
    const { inherit, initial, fixed } = Css.ident;
    const root = document.createElement("div");
    root.innerHTML = "<div><div><p></p></div></div>";
    const p = root.querySelector("p");
    const cascValue = (value) => new CssCascade.CascadeValue(value, 0);
    const styles = new Map([
      [root, { "box-sizing": cascValue(Css.getName("border-box")) }],
      [root.firstChild, { "box-sizing": cascValue(inherit) }],
      [
        p.parentNode,
        {
          "box-sizing": cascValue(inherit),
          "border-block-start-style": cascValue(Css.getName("solid")),
        },
      ],
    ]);
    const styler = { getStyle: (element) => styles.get(element) };
    // As if the styles contained logical properties
    const computeStyle = (style) =>
      Object.fromEntries(
        Object.entries(style).map(([name, { value }]) => [
          name.replace("block-start", "top"),
          value,
        ]),
      );
    const getStyle = (props) => ({
      "box-sizing": inherit,
      "border-top-style": inherit,
      "border-left-style": inherit,
      "border-right-style": Css.ident.none,
      display: inherit,
      color: inherit,
      ...props,
    });
    const getResult = (nodeContext, props) => {
      const style = getStyle(props);
      Vgen.inheritFromSource(
        style,
        { sourceNode: p, shadowContext: null, ...nodeContext },
        styler,
        computeStyle,
      );
      return style;
    };
    const resolved = getStyle({
      "box-sizing": Css.getName("border-box"),
      "border-top-style": Css.getName("solid"),
      "border-left-style": initial,
    });
    const viewNode = document.createElement("div");
    const parent = { viewNode };

    it("resolves inherit for elements with another parent in the view", function () {
      const cellBox = document.createElement("div");
      cellBox.className = "-vivliostyle-table-cell-container";
      expect(getResult({ parent: { viewNode: cellBox } })).toEqual(resolved);
      expect(getResult({ parent: null })).toEqual(resolved);
      expect(getResult({ parent, floatSide: "left" })).toEqual(resolved);
      expect(getResult({ parent }, { position: fixed })).toEqual({
        ...resolved,
        position: fixed,
      });
    });

    it("takes the values of the owner of a shadow tree", function () {
      const shadowRoot = document.createElement("div");
      const sourceNode = shadowRoot.appendChild(document.createElement("span"));
      const shadowContext = {
        root: shadowRoot,
        owner: p.parentNode,
        parentShadow: null,
        styler: { getStyle: () => ({}) },
      };
      expect(getResult({ parent: null, sourceNode, shadowContext })).toEqual(
        resolved,
      );
    });

    it("leaves other elements to the browser", function () {
      expect(getResult({ parent })).toEqual(getStyle());
    });
  });

  describe("Table cells without a table row (Issue #2936)", function () {
    function getTemplate(
      display,
      childDisplays,
      pseudos = {},
      pseudoContent = new Css.Str("text"),
      element = document.createElement("div"),
    ) {
      const toStyle = (value) => ({
        display: new CssCascade.CascadeValue(Css.getName(value), 0),
      });
      const styles = new Map();
      childDisplays.forEach((childDisplay) => {
        const child = element.appendChild(document.createElement("div"));
        styles.set(child, toStyle(childDisplay));
      });
      const pseudoStyles = Object.entries(pseudos).map(([name, value]) => [
        name,
        {
          ...toStyle(value),
          content: new CssCascade.CascadeValue(pseudoContent, 0),
        },
      ]);
      const viewFactory = Object.create(Vgen.ViewFactory.prototype);
      viewFactory.createRefShadow = (url) =>
        Task.newResult(url.replace(/.*#/, ""));
      viewFactory.createPseudoelementShadow = (...args) => args.at(-1);
      return new Promise((resolve) => {
        Task.start(() =>
          viewFactory
            .createShadows(
              null,
              element,
              false,
              { _pseudos: Object.fromEntries(pseudoStyles) },
              { display: Css.getName(display) },
              { getStyle: (child) => styles.get(child) },
              null,
              null,
            )
            .thenAsync((template) => {
              resolve(template);
              return Task.newResult(true);
            }),
        );
      });
    }

    it("puts the cells of a table or row group in a row", async function () {
      for (const display of ["table", "table-row-group"]) {
        for (const children of [
          ["table-cell", "table-cell"],
          ["none", "table-cell", "block"],
        ]) {
          expect(await getTemplate(display, children)).toBe("table-row");
        }
      }
      expect(
        await getTemplate("table", ["table-cell"], { before: "table-cell" }),
      ).toBe("table-row");
      expect(await getTemplate("table", [], { after: "table-cell" })).toBe(
        "table-row",
      );
      // The pseudo-element is not generated.
      expect(
        await getTemplate(
          "table",
          ["table-cell"],
          { before: "table-caption" },
          Css.ident.none,
        ),
      ).toBe("table-row");
    });

    it("puts the content of a table or row group without cells in a cell (Issue #373)", async function () {
      for (const display of ["table", "table-row-group"]) {
        for (const children of [["block"], ["none", "inline", "block"]]) {
          expect(await getTemplate(display, children)).toBe(
            "table-row-and-cell",
          );
        }
      }
      for (const children of [["block"], []]) {
        expect(await getTemplate("table", children, { before: "inline" })).toBe(
          "table-row-and-cell",
        );
      }
      const getTemplateOf = (html) => {
        const parent = document.createElement("div");
        parent.innerHTML = html;
        return getTemplate("table", [], {}, undefined, parent.firstChild);
      };
      expect(await getTemplateOf("<div> text</div>")).toBe(
        "table-row-and-cell",
      );
      for (const html of [
        "<div> <!-- comment --></div>",
        "<button>text</button>",
        "<fieldset>text</fieldset>",
        "<svg>text</svg>",
        "<math>text</math>",
      ]) {
        expect(await getTemplateOf(html))
          .withContext(html)
          .toBe(null);
      }
    });

    it("puts captions and columns before the row (Issue #3011)", async function () {
      for (const [content, template] of [
        ["table-cell", "table-caption-and-row"],
        ["block", "table-caption-and-row-and-cell"],
      ]) {
        for (const children of [
          ["table-caption", content],
          [content, content, "none", "table-caption"],
          ["table-column-group", "table-column", content, "table-caption"],
        ]) {
          expect(await getTemplate("table", children)).toBe(template);
        }
      }
      expect(
        await getTemplate("table", ["table-cell", "table-caption"], {
          before: "table-cell",
        }),
      ).toBe("table-caption-and-row");
    });

    it("does not if there is content that is not in a row, or no content", async function () {
      for (const [display, children, pseudos] of [
        ["table", ["table-cell", "table-row"]],
        ["table", ["table-cell", "table-caption", "table-cell"]],
        ["table", ["table-column", "block", "table-caption", "block"]],
        ["table", ["table-caption", "block"], { before: "inline" }],
        ["table", ["table-caption", "table-row"]],
        ["table", ["table-caption"]],
        ["table-row-group", ["table-caption", "table-cell"]],
        ["table", ["table-cell", "contents"]],
        ["table", ["table-cell"], { before: "table-caption" }],
        ["table", ["block", "table-row"]],
        ["table", ["none"]],
        ["table", [], { before: "none" }],
        ["table-row", ["table-cell"]],
      ]) {
        expect(await getTemplate(display, children, pseudos)).toBe(null);
      }
      expect(await getTemplate("table-cell", [])).toBe("table-cell");
    });
  });

  describe("DefaultClientLayout", function () {
    it("returns the displayed position of rows in vertical tables (Issue #2893)", function () {
      const row = (text) =>
        `<div style="display: table-row;"><div style="display: table-cell;">${text}</div></div>`;
      const table = (rows) =>
        `<div style="display: table; border-spacing: 0px;">
          <div style="display: table-header-group;">${row("a<br>b")}</div>
          <div style="display: table-row-group;">${rows}</div>
        </div>`;
      for (const writingMode of ["vertical-rl", "vertical-lr"]) {
        const layoutBox = document.createElement("div");
        layoutBox.style.cssText = `position: absolute; left: 0; top: 0; width: 400px; height: 200px; font: 10px/20px Arial; writing-mode: ${writingMode};`;
        layoutBox.innerHTML = table(row("c") + row(table(row("d"))));
        document.body.appendChild(layoutBox);
        const clientLayout = new Vgen.DefaultClientLayout({
          layoutBox,
          window,
          pixelRatio: 1,
          scaleRatio: 1,
          layoutUnitPerPixel: 1,
        });
        // Distance of the block-start edge from the start of the layout box
        const getStart = (rect) =>
          writingMode === "vertical-rl" ? 400 - rect.right : rect.left;

        expect(
          Array.from(
            layoutBox.querySelectorAll("[style*='display: table-row;']"),
          ).map((e) => getStart(clientLayout.getElementClientRect(e))),
        ).toEqual([0, 40, 60, 60, 100]);

        const cells = layoutBox.querySelectorAll(
          "[style*='display: table-cell;']",
        );
        const range = document.createRange();
        const textStarts = Array.from(cells)
          .filter((cell) => !cell.querySelector("div"))
          .map((cell) => {
            range.selectNodeContents(cell);
            return getStart(clientLayout.getRangeClientRects(range)[0]);
          });
        [0, 40, 60, 100].forEach((start, i) => {
          expect(textStarts[i]).toBeGreaterThanOrEqual(start);
          expect(textStarts[i]).toBeLessThan(start + 20);
        });
        layoutBox.remove();
      }
    });
  });

  describe("zoomEmbeddedDocumentInPrint (Issue #2726)", function () {
    it("zooms the embedded document in print only", function (done) {
      const iframe = document.createElement("iframe");
      iframe.srcdoc = '<html style="zoom: 2"><p>Text</p>';
      Vgen.zoomEmbeddedDocumentInPrint(iframe, 8);
      iframe.addEventListener("load", () => {
        const doc = iframe.contentDocument;
        const [rule] = doc.styleSheets[0].cssRules;
        expect(rule.media.mediaText).toBe("print");
        expect(rule.cssRules[0].style.zoom).toBe("16");
        expect(doc.defaultView.getComputedStyle(doc.documentElement).zoom).toBe(
          "2",
        );
        iframe.remove();
        done();
      });
      document.body.appendChild(iframe);
    });
  });
});
