/**
 * Copyright 2017 Daishinsha Inc.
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
import * as BreakPosition from "../../../src/vivliostyle/break-position";
import * as adapt_diff from "../../../src/vivliostyle/diff";
import * as Footnotes from "../../../src/vivliostyle/footnotes";
import * as PageFloats from "../../../src/vivliostyle/page-floats";
import * as Table from "../../../src/vivliostyle/table";
import * as adapt_layout from "../../../src/vivliostyle/layout";
import * as adapt_layoutprocessor from "../../../src/vivliostyle/layout-processor";
import * as Task from "../../../src/vivliostyle/task";
import * as Vgen from "../../../src/vivliostyle/vgen";
import * as adapt_vtree from "../../../src/vivliostyle/vtree";
import * as adapt_css from "../../../src/vivliostyle/css";
import * as adapt_csscasc from "../../../src/vivliostyle/css-cascade";
import * as vivliostyle_matchers from "../../../src/vivliostyle/matchers";

describe("layout", function () {
  it("finds the footnotes that have been placed before a preceding one (Issue #2935)", function () {
    const createFloat = (order, parentPageFloat = null) => ({
      parentPageFloat,
      getOrder: () => order,
    });
    const pageFloat = createFloat(0);
    const [first, second, third, deferred] = [1, 2, 3, 4].map((order) =>
      createFloat(order),
    );
    const inPageFloat = createFloat(5, pageFloat);
    const withLinePolicy = Object.assign(
      Object.create(Footnotes.Footnote.prototype),
      createFloat(6),
      { footnotePolicy: adapt_css.ident.line },
    );
    const column = Object.create(adapt_layout.Column.prototype);
    // The column can be the area of a page float, whose context is detached
    column.pageFloatLayoutContext = {
      getPageFloatLayoutContext: () => ({
        getDeferredPageFloatContinuations: () => [{ float: deferred }],
      }),
    };
    const floats = [first, third, deferred, inPageFloat, withLinePolicy];
    const fragment = { continuations: floats.map((float) => ({ float })) };
    expect(column.getFollowingFloats(second, fragment)).toEqual([third]);
  });

  it("keeps the height of a float with an image in shape-outside unless it is as tall as its lines (Issue #2918)", function () {
    if (Base.browserType === "webkit") {
      pending("WebKit always keeps the height");
    }
    const column = Object.create(adapt_layout.Column.prototype);
    column.clientLayout = { layoutUnitPerPixel: 64 };
    const linesHeight = (6 * Math.floor(15.99 * 64)) / 64;
    expect(column.fitHeightToLines(100, 15.99)).toBeCloseTo(100 - 6 / 64);
    expect(column.fitHeightToLines(100, 15.99, true)).toBe(100);
    expect(column.fitHeightToLines(96, 15.99, true)).toBe(linesHeight);
  });

  it("restores the position of a vertical column that is measured again after a footnote (Issue #2965)", function () {
    const element = document.createElement("div");
    element.style.position = "absolute";
    element.style.left = "30px";
    document.body.append(element);
    const column = Object.assign(Object.create(adapt_layout.Column.prototype), {
      element,
      clientLayout: {
        pixelRatio: 1,
        getElementClientRect: (e) => e.getBoundingClientRect(),
      },
      vertical: true,
      writingMode: "vertical-rl",
      left: 30,
      top: 0,
      width: 200,
      height: 100,
      originX: 0,
      originY: 0,
      snapHeight: 0,
      repetitiveElementsBlockSizeReduction: 0,
      getInsetLeft: () => 0,
      getInsetTop: () => 0,
      innerShape: null,
      paddingTop: 0,
      paddingRight: 0,
      paddingBottom: 0,
      paddingLeft: 0,
      getExclusions: () => [],
    });
    column.measure();
    const edges = [column.beforeEdge, column.afterEdge];
    // A footnote of 50px
    column.footnoteEdge = column.afterEdge + 50;
    column.adjustColumnBlockSizeForBlockEndFloats();
    expect(element.style.width).toBe("150px");
    expect(element.style.left).toBe("80px");

    column.measure();
    expect(element.style.width).toBe("200px");
    expect(element.style.left).toBe("30px");
    expect([column.beforeEdge, column.afterEdge]).toEqual(edges);
    element.remove();
  });

  it("removes the first content of the last attempt if nothing fits in the column (Issue #2941)", async function () {
    const layoutContext = new Base.SimpleEventTarget();
    const column = Object.create(adapt_layout.Column.prototype);
    Object.assign(column, {
      chunkPositions: [],
      element: document.createElement("div"),
      layoutContext,
      pseudoParent: {},
      pageFloatLayoutContext: { isInvalidated: () => false },
      isZeroBlockSizeRegion: () => false,
      isFullWithPageFloats: () => false,
      // After an element on the page before
      openAllViews: () => Task.newResult({ after: true, viewNode: null }),
      resetBlockSizeReductionForRepetitiveElements: () => {},
      restoreColumnBlockSize: () => {},
    });
    const attempts = [1, 2].map(() => ({ viewNode: {} }));
    const retryer = adapt_layout.ColumnLayoutRetryer.prototype;
    spyOn(retryer, "layout").and.callFake(function (position) {
      this.initialFormattingContextStates = new Map();
      for (const nodeContext of [{ viewNode: null }, ...attempts]) {
        this.restoreState(position, column);
        for (const context of [nodeContext, { viewNode: {} }]) {
          layoutContext.dispatchEvent({
            type: "nextInTree",
            nodeContext: context,
          });
        }
      }
      return Task.newResult(null);
    });
    column.breakPositions = [];
    column.fragmentLayoutConstraints = [];
    column.doFinishBreak = jasmine
      .createSpy("doFinishBreak")
      .and.returnValue(Task.newResult(null));
    await new Promise((resolve) => {
      Task.start(() =>
        column.layout({ primary: {} }, true).thenAsync(() => {
          resolve();
          return Task.newResult(true);
        }),
      );
    });
    expect(column.doFinishBreak.calls.mostRecent().args[2]).toBe(attempts[1]);
    expect(layoutContext.listeners.nextInTree).toEqual([]);
  });

  it("does not resume before the text that precedes a forced break (Issue #2961)", async function () {
    const skipEdges = async (leadingEdge, forcedBreakValue) => {
      const column = Object.create(adapt_layout.Column.prototype);
      Object.assign(column, {
        lastAfterPosition: "end of the last block",
        pageBreakType: null,
        breakPositions: [],
        layoutContext: { processFragmentedBlockEdge: () => {} },
        hasFixedPositionAncestor: () => false,
      });
      const parentView = document.createElement("div");
      parentView.textContent = "New page";
      const nodeContext = {
        after: false,
        inline: true,
        viewNode: parentView.firstChild,
        breakBefore: "page",
        formattingContext: new adapt_layoutprocessor.BlockFormattingContext(
          null,
        ),
        parent: { viewNode: parentView, parent: null },
      };
      await new Promise((resolve) => {
        Task.start(() =>
          column
            .skipEdges(nodeContext, leadingEdge, forcedBreakValue)
            .thenAsync(() => {
              resolve();
              return Task.newResult(true);
            }),
        );
      });
      expect(column.pageBreakType).toBe("page");
      return column.lastAfterPosition;
    };
    // After text in this column
    expect(await skipEdges(false, null)).toBe(null);
    // Nothing is in this column yet, e.g. if a footnote is deferred again.
    expect(await skipEdges(true, "page")).toBe("end of the last block");
  });

  describe("leading white space and comments", function () {
    it("ignores comment data even when white space is preserved", function () {
      const mode = adapt_vtree.Whitespace.PRESERVE;
      expect(adapt_vtree.canIgnore(document.createComment("note"), mode)).toBe(
        true,
      );
      expect(adapt_vtree.canIgnore(document.createTextNode(" "), mode)).toBe(
        false,
      );
    });

    function firstLetterPosition(sourceNode, lineBreaksPreserved = false) {
      const parent = new adapt_vtree.NodeContext(
        sourceNode.parentNode,
        null,
        0,
        null,
      );
      parent.firstPseudo = new adapt_vtree.FirstPseudo(null, 0);
      const position = adapt_vtree.NodeContext.childOf(sourceNode, parent, 1);
      position.viewNode = sourceNode.cloneNode();
      position.lineBreaksPreserved = lineBreaksPreserved;
      return position;
    }

    it("continues to the first letter across comments without changing the source", function () {
      const paragraph = document.createElement("p");
      paragraph.innerHTML = " <!--note--><!---->\t<!--more-->Test";
      const original = paragraph.innerHTML;
      const column = Object.create(adapt_layout.Column.prototype);
      const peelOff = jasmine.createSpy("peelOff");
      column.layoutContext = Object.create(Vgen.ViewFactory.prototype);
      column.layoutContext.peelOff = peelOff;
      for (const node of paragraph.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE) continue;
        const position = firstLetterPosition(node);
        column.maybePeelOff(position, 0);
        if (node === paragraph.lastChild) {
          expect(peelOff).toHaveBeenCalledOnceWith(position, 1);
          expect(position.viewNode.data).toBe("T");
        } else {
          expect(peelOff).not.toHaveBeenCalled();
        }
      }
      expect(paragraph.innerHTML).toBe(original);
    });

    it("continues to the first letter after punctuation in another node (Issue #2698)", function () {
      const paragraph = document.createElement("p");
      paragraph.innerHTML = "“<!---->‘<!---->T’est";
      const letterView = document.createElement("span");
      letterView.setAttribute("data-adapt-pseudo", "first-letter");
      document.createElement("p").append(letterView);
      const column = Object.create(adapt_layout.Column.prototype);
      const peelOff = jasmine.createSpy("peelOff");
      column.layoutContext = Object.create(Vgen.ViewFactory.prototype);
      column.layoutContext.peelOff = peelOff;
      for (const node of paragraph.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE) continue;
        const position = firstLetterPosition(node);
        position.parent.viewNode = letterView;
        letterView.append(position.viewNode);
        column.maybePeelOff(position, 0);
        if (node === paragraph.lastChild) {
          expect(peelOff).toHaveBeenCalledOnceWith(position, 2);
        } else {
          expect(peelOff).not.toHaveBeenCalled();
        }
      }
      expect(letterView.textContent).toBe("“‘T’");
      expect(letterView.parentNode).not.toBeNull();
    });

    ["\n", "\f"].forEach(function (lineBreak) {
      it(`ignores a collapsible ${JSON.stringify(lineBreak)} before text with preserved line breaks`, function () {
        const paragraph = document.createElement("p");
        paragraph.append(lineBreak, "Test");
        const letterView = document.createElement("span");
        letterView.append(lineBreak);
        const position = firstLetterPosition(paragraph.lastChild, true);
        position.parent.viewNode = letterView;
        letterView.append(position.viewNode);
        const column = Object.create(adapt_layout.Column.prototype);
        const peelOff = jasmine.createSpy("peelOff");
        column.layoutContext = { peelOff };
        column.maybePeelOff(position, 0);
        expect(peelOff).toHaveBeenCalledOnceWith(position, 1);
      });
    });

    it("removes the first-letter box if punctuation is not followed by a letter", function () {
      const paragraph = document.createElement("p");
      paragraph.innerHTML = "“<!---->‘";
      const letterView = document.createElement("span");
      letterView.setAttribute("data-adapt-pseudo", "first-letter");
      const view = document.createElement("p");
      view.append(letterView);
      const column = Object.create(adapt_layout.Column.prototype);
      column.layoutContext = Object.create(Vgen.ViewFactory.prototype);
      column.layoutContext.peelOff = (position) => {
        position.viewNode.remove();
      };
      for (const node of [paragraph.firstChild, paragraph.lastChild]) {
        const position = firstLetterPosition(node);
        position.parent.viewNode = letterView;
        letterView.append(position.viewNode);
        column.maybePeelOff(position, 0);
      }
      expect(view.innerHTML).toBe("“");
    });

    it("continues through inline wrappers but stops at breaks and atomic boxes", function () {
      const paragraph = document.createElement("p");
      const column = Object.create(adapt_layout.Column.prototype);
      const factory = Object.create(Vgen.ViewFactory.prototype);
      factory.styler = {
        getStyle: (element) => ({
          display: {
            evaluate: () =>
              adapt_css.getName(element.style.display || "inline"),
          },
        }),
      };
      column.layoutContext = factory;
      function continues(html) {
        paragraph.innerHTML = " " + html;
        factory.peelOff = jasmine.createSpy("peelOff");
        column.maybePeelOff(firstLetterPosition(paragraph.firstChild), 0);
        return !factory.peelOff.calls.any();
      }
      expect(continues("<span>TEST</span>")).toBe(true);
      expect(
        continues("<!--note--><span></span><em><span>TEST</span></em>"),
      ).toBe(true);
      expect(continues('<span style="display:contents">TEST</span>')).toBe(
        true,
      );
      expect(continues('<span style="display:none">Ignored</span>TEST')).toBe(
        true,
      );
      expect(
        continues('<span style="display:none">Ignored</span><br>TEST'),
      ).toBe(false);
      expect(continues("<span><br>TEST</span>")).toBe(false);
      expect(continues("<img>TEST")).toBe(false);
      expect(continues('<span style="display:inline-block">TEST</span>')).toBe(
        false,
      );
      expect(continues("<span></span>")).toBe(false);
    });

    it("can count an atomic inline box and ignore white space (Issue #2743)", function () {
      const factory = Object.create(Vgen.ViewFactory.prototype);
      const display = (value) => ({
        display: new adapt_csscasc.CascadeValue(adapt_css.getName(value), 1),
      });
      factory.styler = {
        getStyle: (element) =>
          element.style.display ? display(element.style.display) : {},
      };
      const paragraph = document.createElement("p");
      const follows = (html) => {
        paragraph.innerHTML = " " + html;
        return factory.hasFollowingInlineText(
          firstLetterPosition(paragraph.firstChild),
          true,
        );
      };
      expect(follows("<!---->Text")).toBe(true);
      expect(follows("<span>Text</span>")).toBe(true);
      expect(follows("<img>")).toBe(true);
      expect(follows('<span style="display: inline-block"></span>')).toBe(true);
      expect(follows("<wbr>Text")).toBe(true);
      expect(follows("<wbr>")).toBe(false);
      expect(follows("<br>Text")).toBe(false);
      expect(follows('<div style="display: block">Text</div>')).toBe(false);
      expect(follows("<!----> <!---->\n")).toBe(false);
      expect(follows("<span> </span>")).toBe(false);

      // A preserved newline ends the line.
      const text = document.createTextNode(" \nText");
      paragraph.replaceChildren(" ", document.createComment(""), text);
      for (const preserved of [true, false]) {
        const position = firstLetterPosition(paragraph.firstChild, preserved);
        position.parent.lineBreaksPreserved = preserved;
        expect(factory.hasFollowingInlineText(position, true)).toBe(!preserved);
      }

      // Text after the containing block is not on the same line.
      paragraph.innerHTML = "<b> </b>";
      const container = document.createElement("div");
      container.append(paragraph, "Text");
      const block = firstLetterPosition(paragraph);
      const inline = adapt_vtree.NodeContext.childOf(
        paragraph.firstChild,
        block,
        1,
      );
      const space = adapt_vtree.NodeContext.childOf(
        paragraph.firstChild.firstChild,
        inline,
        2,
      );
      for (const isInline of [true, false]) {
        block.inline = isInline;
        expect(factory.hasFollowingInlineText(space, true)).toBe(isInline);
      }
    });

    it("stops when a writing-mode change makes an inline atomic", function () {
      const factory = Object.create(Vgen.ViewFactory.prototype);
      const paragraph = document.createElement("p");
      paragraph.innerHTML = " <span>Test</span>";
      factory.styler = {
        getStyle: () => ({
          "writing-mode": new adapt_csscasc.CascadeValue(
            adapt_css.getName("vertical-rl"),
            1,
          ),
        }),
      };
      const space = firstLetterPosition(paragraph.firstChild);
      expect(factory.hasFollowingInlineText(space)).toBe(false);
      space.parent.writingMode = space.writingMode = "vertical-rl";
      expect(factory.hasFollowingInlineText(space)).toBe(true);
    });

    it("uses the active region when deciding whether an inline is atomic", function () {
      const factory = Object.create(Vgen.ViewFactory.prototype);
      const paragraph = document.createElement("p");
      paragraph.innerHTML = " <span>Test</span>";
      factory.styler = {
        getStyle: () => ({
          _regions: {
            sidebar: {
              display: new adapt_csscasc.CascadeValue(
                adapt_css.ident.inline_block,
                1,
              ),
            },
          },
        }),
      };
      const space = firstLetterPosition(paragraph.firstChild);
      factory.regionIds = ["sidebar"];
      expect(factory.hasFollowingInlineText(space)).toBe(false);
      factory.regionIds = [];
      expect(factory.hasFollowingInlineText(space)).toBe(true);
    });

    it("checks the generated boxes of upcoming inlines in content order", function () {
      const factory = Object.create(Vgen.ViewFactory.prototype);
      const paragraph = document.createElement("p");
      const image = new adapt_css.URL("icon.svg");
      const text = new adapt_css.Str("Word");
      function follows(name, content, inner = "") {
        paragraph.innerHTML = " <span>" + inner + "</span>Test";
        factory.styler = {
          getStyle: () => ({
            _pseudos: {
              [name]: { content: new adapt_csscasc.CascadeValue(content, 0) },
            },
          }),
        };
        return factory.hasFollowingInlineText(
          firstLetterPosition(paragraph.firstChild),
        );
      }
      expect(follows("before", image)).toBe(false);
      expect(follows("after", image)).toBe(false);
      expect(follows("after", image, "Inside")).toBe(true);
      expect(
        follows(
          "before",
          new adapt_css.SpaceList([new adapt_css.Str(" "), image]),
        ),
      ).toBe(false);
      expect(follows("before", new adapt_css.SpaceList([text, image]))).toBe(
        true,
      );
    });

    it("looks through a generated space and the content slot but stops at a generated image", function () {
      const factory = Object.create(Vgen.ViewFactory.prototype);
      const owner = document.createElement("p");
      owner.innerHTML = "<span>Test</span>";
      const root = document.createElement("span");
      const before = document.createElement("span");
      before.textContent = " ";
      root.append(before, document.createElementNS(Base.NS.SHADOW, "content"));
      const shadowStyler = {
        getStyle: jasmine.createSpy().and.returnValue({}),
      };
      factory.styler = { getStyle: jasmine.createSpy().and.returnValue({}) };
      const letter = new adapt_vtree.NodeContext(root, null, 0, null);
      letter.firstPseudo = new adapt_vtree.FirstPseudo(null, 0);
      letter.shadowContext = new adapt_vtree.ShadowContext(
        owner,
        root,
        null,
        null,
        null,
        adapt_vtree.ShadowType.ROOTLESS,
        shadowStyler,
      );
      const generated = adapt_vtree.NodeContext.childOf(before, letter, 1);
      const space = adapt_vtree.NodeContext.childOf(
        before.firstChild,
        generated,
        2,
      );
      expect(factory.hasFollowingInlineText(space)).toBe(true);
      expect(factory.styler.getStyle).toHaveBeenCalledOnceWith(
        owner.firstChild,
        false,
      );
      expect(shadowStyler.getStyle).not.toHaveBeenCalled();
      const image = document.createElement("img");
      before.append(image);
      expect(factory.hasFollowingInlineText(space)).toBe(false);
      expect(shadowStyler.getStyle).toHaveBeenCalledOnceWith(image, false);
      expect(space.after).toBe(false);
      expect(generated.after).toBe(false);
    });

    it("recognizes an image in the pending ::after of a whitespace-only inline", function () {
      const factory = Object.create(Vgen.ViewFactory.prototype);
      const paragraph = document.createElement("p");
      paragraph.innerHTML = "<span> </span>Test";
      const inline = paragraph.firstChild;
      const letter = firstLetterPosition(inline).parent;
      const wrapper = adapt_vtree.NodeContext.childOf(inline, letter, 1);
      const space = adapt_vtree.NodeContext.childOf(
        inline.firstChild,
        wrapper,
        2,
      );
      const after = document.createElement("span");
      after.setAttribute("data-adapt-pseudo", "after");
      const sibling = adapt_vtree.NodeContext.childOf(after, wrapper, 3);
      sibling.shadowContext = {
        styler: {
          getStyle: () => ({
            content: new adapt_csscasc.CascadeValue(
              new adapt_css.URL("icon.svg"),
              0,
            ),
          }),
        },
      };
      space.shadowSibling = sibling;
      expect(factory.hasFollowingInlineText(space)).toBe(false);
      expect(space.shadowSibling).toBe(sibling);
      expect(sibling.parent).toBe(wrapper);
    });

    it("stops at a preserved line break before a comment", function () {
      const paragraph = document.createElement("p");
      paragraph.innerHTML = "\n<!--note-->Test";
      const position = firstLetterPosition(paragraph.firstChild, true);
      const column = Object.create(adapt_layout.Column.prototype);
      const peelOff = jasmine.createSpy("peelOff");
      column.layoutContext = Object.create(Vgen.ViewFactory.prototype);
      column.layoutContext.peelOff = peelOff;
      column.maybePeelOff(position, 0);
      expect(peelOff).toHaveBeenCalledOnceWith(position, 0);
    });
  });

  describe("adapt_layout.TextNodeBreaker", function () {
    var breaker;
    var textNode, nodeContext;
    beforeEach(function () {
      breaker = new adapt_layout.TextNodeBreaker();

      textNode = {
        length: 17,
        data: "abcdeabcde\u00ADf ghij",
        replaceData: function () {},
      };
      spyOn(textNode, "replaceData").and.callThrough();

      nodeContext = new adapt_vtree.NodeContext(
        {},
        null,
        3,
        new adapt_layoutprocessor.BlockFormattingContext(null),
      );
      nodeContext.preprocessedTextContent = [
        [0, "abcdeabcde"],
        [1, "\u00AD"],
        [0, "f gh"],
        [1, "\u00AD"],
        [0, "j"],
      ];
      nodeContext.hyphenateCharacter = "_";
      nodeContext.offsetInNode = 0;
    });
    afterEach(function () {
      textNode.replaceData.calls.reset();
    });

    describe("#breakTextNode", function () {
      it("increments `offsetInNode` when nodeContext#after is true.", function () {
        nodeContext.after = true;
        var newContext = breaker.breakTextNode(textNode, nodeContext, 8);
        expect(newContext.offsetInNode).toEqual(17);
        expect(newContext.preprocessedTextContent).toEqual(
          newContext.preprocessedTextContent,
        );
        expect(textNode.replaceData).not.toHaveBeenCalled();
      });
      it("adds the length of the view text node to `offsetInNode` when nodeContext#after is true and the view text node starts in the middle of the source text.", function () {
        // The view text continued from the previous page
        nodeContext.after = true;
        nodeContext.offsetInNode = 6;
        textNode.data = "abcde­f ghij";
        textNode.length = 11;
        var newContext = breaker.breakTextNode(textNode, nodeContext, 8);
        expect(newContext.offsetInNode).toEqual(17);
      });
      it("removes characters after split point and inserts a hyphenation character when splits a text node at the soft-hyphen character.", function () {
        var newContext = breaker.breakTextNode(textNode, nodeContext, 13);
        expect(newContext.offsetInNode).toEqual(11);
        expect(newContext.preprocessedTextContent).toEqual(
          newContext.preprocessedTextContent,
        );
        expect(textNode.replaceData).toHaveBeenCalledWith(10, 7, "_");
      });
      it("removes characters after split point but does not insert a hyphenation character when splits a text node at the soft-hyphen character and NodeContext#breakWord is true.", function () {
        nodeContext.breakWord = true;
        var newContext = breaker.breakTextNode(textNode, nodeContext, 13);
        expect(newContext.offsetInNode).toEqual(11);
        expect(newContext.preprocessedTextContent).toEqual(
          newContext.preprocessedTextContent,
        );
        expect(textNode.replaceData).toHaveBeenCalledWith(10, 7, "");
      });
      it("removes characters after split point but does not insert a hyphenation character when splits a text node at the space character.", function () {
        var newContext = breaker.breakTextNode(textNode, nodeContext, 15);
        expect(newContext.offsetInNode).toEqual(13);
        expect(newContext.preprocessedTextContent).toEqual(
          newContext.preprocessedTextContent,
        );
        expect(textNode.replaceData).toHaveBeenCalledWith(13, 4, "");
      });
      it("removes characters after split point and inserts a hyphenation character when splits a text node at the normal character.", function () {
        var newContext = breaker.breakTextNode(textNode, nodeContext, 10);
        expect(newContext.offsetInNode).toEqual(8);
        expect(newContext.preprocessedTextContent).toEqual(
          newContext.preprocessedTextContent,
        );
        expect(textNode.replaceData).toHaveBeenCalledWith(8, 9, "_");
      });
      it("removes characters after split point but does not insert a hyphenation character when splits a text node at the normal character and NodeContext#breakWord is true.", function () {
        nodeContext.breakWord = true;
        var newContext = breaker.breakTextNode(textNode, nodeContext, 10);
        expect(newContext.offsetInNode).toEqual(8);
        expect(newContext.preprocessedTextContent).toEqual(
          newContext.preprocessedTextContent,
        );
        expect(textNode.replaceData).toHaveBeenCalledWith(8, 9, "");
      });
      it("records the inserted hyphenation character, so that the source text of the view text node can be read (Issue #2329).", function () {
        var node = document.createTextNode("abcdeabcde\u00ADf ghij");
        breaker.breakTextNode(node, nodeContext, 10);
        expect(node.data).toEqual("abcdeabc_");
        expect(adapt_vtree.getSourceText(node)).toEqual("abcdeabc");

        node = document.createTextNode("abcdeabcde\u00ADf ghij");
        breaker.breakTextNode(node, nodeContext, 13);
        expect(node.data).toEqual("abcdeabcde_");
        expect(adapt_vtree.getSourceText(node)).toEqual("abcdeabcde\u00AD");

        node = document.createTextNode("abcdeabcde\u00ADf ghij");
        breaker.breakTextNode(node, nodeContext, 15);
        expect(node.data).toEqual("abcdeabcde\u00ADf ");
        expect(adapt_vtree.getSourceText(node)).toEqual("abcdeabcde\u00ADf ");
      });
      it("inserts a zero width joiner after the soft hyphen in the source text when the view text node starts in the middle of it.", function () {
        // The view of an Arabic word with a soft hyphen, split from the source
        // text after an ideograph (e.g., by the text-spacing polyfill)
        textNode.data = "\u0627\u0628\u00AD\u062C\u062F";
        textNode.length = 5;
        nodeContext.preprocessedTextContent = [
          [0, "\u6F22\u0627\u0628\u00AD\u062C\u062F"],
        ];
        nodeContext.offsetInNode = 1;
        var newContext = breaker.breakTextNode(textNode, nodeContext, 5);
        expect(newContext.offsetInNode).toEqual(4);
        expect(
          adapt_diff
            .restoreNewText(newContext.preprocessedTextContent)
            .slice(newContext.offsetInNode),
        ).toEqual("\u200D\u062C\u062F");
      });
      it("inserts a zero width joiner after the soft hyphen in the change containing it.", function () {
        textNode.data = "\u0627\u0628\u00AD\u062C\u062F";
        textNode.length = 5;
        nodeContext.preprocessedTextContent = [
          [0, "ab"],
          [1, "\u00AD"],
          [0, "\u0627\u0628\u00AD\u062C\u062F"],
        ];
        nodeContext.offsetInNode = 3;
        var newContext = breaker.breakTextNode(textNode, nodeContext, 5);
        expect(newContext.offsetInNode).toEqual(6);
        expect(newContext.preprocessedTextContent[2][1]).toEqual(
          "\u0627\u0628\u00AD\u200D\u062C\u062F",
        );
      });
    });
  });

  describe("BlockLayoutProcessor#clearOverflownViewNodes", function () {
    it("clears text after a break at a full-width space (Issue #2393)", function () {
      const line = document.createElement("p");
      line.innerHTML = "Ａ<viv-ts-space>  </viv-ts-space>Ｂ";
      const space = line.querySelector("viv-ts-space");
      adapt_layoutprocessor.blockLayoutProcessor.clearOverflownViewNodes(
        null,
        null,
        { viewNode: space.firstChild },
        false,
      );
      expect(line.textContent).toBe("Ａ  ");
    });

    function layOutFloat(floatSide) {
      const parent = document.createElement("section");
      const floatElement = document.createElement("figure");
      parent.appendChild(floatElement);
      const nodeContext = new adapt_vtree.NodeContext(
        {},
        null,
        0,
        new adapt_layoutprocessor.BlockFormattingContext(null),
      );
      nodeContext.viewNode = floatElement;
      nodeContext.floatSide = floatSide;
      // Taken before the float is laid out, as the start of a column is.
      const initialNodeContext = nodeContext.copy();
      const column = Object.create(adapt_layout.Column.prototype);
      column.findFootnoteCallElement = () => null;
      const anchor = column.setFloatAnchorViewNode(nodeContext).viewNode;
      parent.appendChild(document.createElement("p"));
      return { parent, anchor, initialNodeContext };
    }

    it("clears from the anchor of a page float laid out after the node context was taken (Issue #2328)", function () {
      const { parent, anchor, initialNodeContext } = layOutFloat("top");
      expect(initialNodeContext.viewNode.parentNode).toBe(null);
      expect(anchor.parentNode).toBe(parent);

      adapt_layoutprocessor.blockLayoutProcessor.clearOverflownViewNodes(
        null,
        null,
        initialNodeContext,
        true,
      );
      expect(parent.childNodes.length).toBe(0);
    });

    it("removes only the content after the anchor when the float is kept", function () {
      const { parent, anchor, initialNodeContext } = layOutFloat("top");
      adapt_layoutprocessor.blockLayoutProcessor.clearOverflownViewNodes(
        null,
        null,
        initialNodeContext,
        false,
      );
      expect(Array.from(parent.childNodes)).toEqual([anchor]);
    });

    it("does not map the view node of a footnote to its anchor", function () {
      const { parent, initialNodeContext } = layOutFloat("footnote");
      adapt_layoutprocessor.blockLayoutProcessor.clearOverflownViewNodes(
        null,
        null,
        initialNodeContext,
        true,
      );
      expect(parent.childNodes.length).toBe(2);
    });
  });

  describe("Column#isBreakAfterEmptyElements", function () {
    let root;

    beforeEach(function () {
      root = document.createElement("div");
      root.style.cssText = "width: 300px; position: absolute";
      document.body.appendChild(root);
    });

    afterEach(function () {
      root.remove();
    });

    // Whether only empty elements come before the break at `.b`
    function isAfterEmpty(
      html,
      { after = false, inCell, inline, vertical = false } = {},
    ) {
      root.innerHTML = html;
      const column = Object.create(adapt_layout.Column.prototype);
      column.element = root;
      column.vertical = vertical;
      column.pseudoParent = inCell ? {} : null;
      column.clientLayout = new Vgen.DefaultClientLayout({
        layoutBox: root,
        window,
      });
      const position = { viewNode: root.querySelector(".b"), after };
      return column.isBreakAfterEmptyElements(
        inline
          ? new adapt_layout.BoxBreakPosition([position], 0)
          : new BreakPosition.EdgeBreakPosition(position, null, false, 0),
      );
    }

    const box = '<div class="b">box</div>';

    for (const empty of [
      "<div></div>",
      "<span></span>",
      '<a id="a"></a> <!-- comment -->',
      '<p style="margin: 0"><span></span></p>',
      '<div></div><div style="position: absolute">absolute</div>',
    ]) {
      it(`returns true after ${empty}`, function () {
        expect(isAfterEmpty(empty + box)).toBe(true);
        expect(isAfterEmpty(`${empty}<section>${box}</section>`)).toBe(true);
        expect(isAfterEmpty(`<section>${empty}</section>${box}`)).toBe(true);
      });
    }

    for (const content of [
      "<p>text</p>",
      "text",
      "&nbsp;",
      "<br>",
      '<div style="height: 1px"></div>',
      '<div style="margin-top: 1px"></div>',
      '<div style="width: 0; height: 1px"></div>',
      '<div style="height: 0">overflow</div>',
      '<span style="display: inline-block"></span>',
      '<span style="margin-left: 1px"></span>',
      '<img style="width: 0; height: 9px">',
      '<img style="width: 9px; height: 0">',
      '<img style="display: block; width: 0; height: 9px">',
      '<div style="white-space: pre">\n</div>',
      '<div style="float: left"></div>',
      '<span data-adapt-spec="1"></span>',
    ]) {
      it(`returns false after ${content}`, function () {
        expect(isAfterEmpty(content + box)).toBe(false);
        expect(isAfterEmpty(`${content}<div></div>${box}`)).toBe(false);
        expect(isAfterEmpty(`${content}<section>${box}</section>`)).toBe(false);
      });
    }

    it("checks the block size in vertical writing", function () {
      root.style.writingMode = "vertical-rl";
      const vertical = true;
      const lines = (style) => `<div style="${style}"></div>${box}`;
      expect(isAfterEmpty(lines("height: 1px"), { vertical })).toBe(true);
      expect(isAfterEmpty(lines("width: 1px"), { vertical })).toBe(false);
      const image = `<img style="width: 9px; height: 0">${box}`;
      expect(isAfterEmpty(image, { vertical })).toBe(false);
    });

    it("returns false for preserved white space", function () {
      root.style.whiteSpace = "pre-wrap";
      expect(isAfterEmpty(`<div></div>\n${box}`)).toBe(false);
      root.style.whiteSpace = "pre-line";
      expect(isAfterEmpty(`<div></div>\n${box}`)).toBe(false);
      expect(isAfterEmpty(`<div></div> ${box}`)).toBe(true);
      root.style.textWrapMode = "nowrap";
      expect(isAfterEmpty(`<div></div>\n${box}`)).toBe(false);
    });

    it("returns false if a box around the break has space at the start", function () {
      const inBox = (style) =>
        `<section style="${style}"><div></div><div>${box}</div></section>`;
      expect(isAfterEmpty(inBox(""))).toBe(true);
      expect(isAfterEmpty(inBox("padding-bottom: 9px"))).toBe(true);
      expect(isAfterEmpty(inBox("padding-top: 9px"))).toBe(false);
      expect(isAfterEmpty(inBox("border-top: 1px solid"))).toBe(false);
      expect(isAfterEmpty(inBox("margin-top: 9px"))).toBe(false);
    });

    it("checks the element itself for a break after it", function () {
      const empty = '<div class="b"></div>';
      expect(isAfterEmpty(empty, { after: true })).toBe(true);
      expect(isAfterEmpty(box, { after: true })).toBe(false);
    });

    it("checks all the inline content for a break in it", function () {
      const empty = '<span></span><span class="b"></span>';
      expect(isAfterEmpty(empty, { inline: true })).toBe(true);
      expect(isAfterEmpty(`text${empty}`, { inline: true })).toBe(false);
      expect(
        isAfterEmpty('<span class="b">text</span>', { inline: true }),
      ).toBe(false);
    });

    it("returns false in a table cell", function () {
      expect(isAfterEmpty(`<div></div>${box}`, { inCell: true })).toBe(false);
    });

    it("returns false for the break position of an entire table, which is for a break in the table", function () {
      root.innerHTML = '<table class="b"></table>';
      const column = Object.create(adapt_layout.Column.prototype);
      column.element = root;
      const position = { viewNode: root.firstChild, after: false };
      expect(
        column.isBreakAfterEmptyElements(
          new Table.EntireTableBreakPosition(position),
        ),
      ).toBe(false);
    });
  });

  describe("Column#getEdgeBetweenCssFloats", function () {
    function createElement(style) {
      const element = document.createElement("div");
      element.setAttribute("style", style);
      return element;
    }

    // The edge of a break before `content`, after a float placed by
    // layoutFloat() and one placed by the browser, which ends at 150
    function getEdge(content, floatEdge, { after = false, dir = 1 } = {}) {
      const column = Object.create(adapt_layout.Column.prototype);
      const breakPosition = { position: { viewNode: content, after } };
      const placed = createElement("position: absolute");
      placed.setAttribute("data-viv-float", "left");
      Object.assign(column, {
        vertical: dir < 0,
        writingMode: dir < 0 ? "vertical-rl" : "horizontal-tb",
        clientLayout: {
          getElementClientRect: () => ({
            left: 150,
            top: 0,
            right: 200,
            bottom: 150,
            width: 50,
            height: 150,
          }),
        },
        getBoxDir: () => dir,
        cssFloatAfterEdges: new Map([[placed, floatEdge]]),
        floatsBeforeBreakPositions: new Map([
          [breakPosition, [createElement("float: left"), placed]],
        ]),
      });
      return column.getEdgeBetweenCssFloats(breakPosition);
    }

    it("returns the block-end edge of the floats before the break", function () {
      const float = createElement("float: left");
      expect(getEdge(float, 100)).toBe(150);
      expect(getEdge(float, 170)).toBe(170);
    });

    it("works in vertical-rl", function () {
      const float = createElement("float: left");
      expect(getEdge(float, 170, { dir: -1 })).toBe(150);
      expect(getEdge(float, 100, { dir: -1 })).toBe(100);
    });

    it("returns NaN for a break that is not before a float", function () {
      expect(getEdge(createElement("display: block"), 100)).toBeNaN();
      expect(getEdge(createElement("position: absolute"), 100)).toBeNaN();
      expect(getEdge(document.createTextNode("text"), 100)).toBeNaN();
      expect(
        getEdge(createElement("float: left"), 100, { after: true }),
      ).toBeNaN();
    });
  });

  describe("Column#isBreakInRow", function () {
    let root;

    beforeEach(function () {
      root = document.createElement("div");
      root.style.cssText = "width: 300px; position: absolute";
      document.body.appendChild(root);
    });

    afterEach(function () {
      root.remove();
    });

    // Whether the break between two floats is in a row of floats
    function isInRow(style1, style2, { vertical = false, setUp } = {}) {
      if (vertical) {
        root.style.cssText =
          "height: 300px; position: absolute; writing-mode: vertical-rl";
      }
      root.innerHTML = `<div style="${style1}"></div><div style="${style2}"></div>`;
      const [float1, float2] = root.children;
      const breakPosition = { position: { viewNode: float2, after: false } };
      const column = Object.create(adapt_layout.Column.prototype);
      Object.assign(column, {
        vertical,
        writingMode: vertical ? "vertical-rl" : "horizontal-tb",
        clientLayout: {
          getElementClientRect: (element) => element.getBoundingClientRect(),
          getElementClientRects: (element) => [...element.getClientRects()],
          getElementComputedStyle: (element) =>
            window.getComputedStyle(element),
          adjustLengthValue: (value) => value,
        },
        getBoxDir: () => (vertical ? -1 : 1),
        isTallerThanColumn: () => false,
        cssFloatsBesidePrevious: new WeakSet(),
        floatsBeforeBreakPositions: new Map([[breakPosition, [float1]]]),
      });
      setUp?.(column, float2);
      const result = column.isBreakInRow(breakPosition);
      expect(root.children.length).toBe(2);
      return result;
    }

    const float = "float: left; width: 100px; height: 50px;";

    it("compares the block-start edges of floats placed by the browser", function () {
      expect(isInRow(float, float)).toBe(true);
      expect(isInRow(float, `${float} margin-top: 10px`)).toBe(true);
      expect(isInRow(`${float} margin-top: 10px`, float)).toBe(true);
      expect(isInRow(float, `${float} float: right`)).toBe(true);
      expect(isInRow(float, `${float} width: 200px`)).toBe(true);
      expect(isInRow(float, `${float} width: 201px`)).toBe(false);
      expect(isInRow(float, `${float} margin-left: 101px`)).toBe(false);
      expect(isInRow(float, `${float} clear: left`)).toBe(false);
      const relative = `${float} position: relative; top: 10px`;
      expect(isInRow(relative, relative)).toBe(true);
      expect(isInRow(relative, float)).toBe(true);
      expect(isInRow(float, `${relative}; clear: left`)).toBe(false);
    });

    it("works in vertical-rl", function () {
      const vertical = true;
      expect(isInRow(float, float, { vertical })).toBe(true);
      expect(isInRow(float, `${float} height: 251px`, { vertical })).toBe(
        false,
      );
    });

    it("uses the result of layoutFloat()", function () {
      const placed = `${float} position: absolute`;
      const setUp = (column, element) => {
        element.setAttribute("data-viv-float", "left");
        column.cssFloatsBesidePrevious.add(element);
      };
      expect(isInRow(placed, placed, { setUp })).toBe(true);
      expect(
        isInRow(placed, placed, {
          setUp: (column, element) =>
            element.setAttribute("data-viv-float", "left"),
        }),
      ).toBe(false);
    });

    it("returns false before a float taller than the column and before other boxes", function () {
      const setUp = (column) => {
        column.isTallerThanColumn = () => true;
      };
      expect(isInRow(float, float, { setUp })).toBe(false);
      expect(isInRow(float, "display: block")).toBe(false);
    });
  });

  describe("Column in flex containers (Issue #594)", function () {
    let root;

    beforeEach(function () {
      root = document.createElement("div");
      document.body.appendChild(root);
    });

    afterEach(function () {
      root.remove();
    });

    function createColumn(writingMode) {
      const vertical = writingMode !== "horizontal-tb";
      return Object.assign(Object.create(adapt_layout.Column.prototype), {
        vertical,
        writingMode,
        clientLayout: {
          getElementClientRect: (element) => element.getBoundingClientRect(),
          getElementComputedStyle: (element) =>
            window.getComputedStyle(element),
          adjustLengthValue: (value) => value,
        },
        getBoxDir: () => (vertical ? -1 : 1),
        floatsBeforeBreakPositions: new Map(),
      });
    }

    // The items that are in the line of the item before them
    function getItemsInLines(style, writingMode = "horizontal-tb") {
      root.style.cssText = `position: absolute; display: flex; flex-wrap: wrap; inline-size: 100px; writing-mode: ${writingMode}; ${style}`;
      root.innerHTML =
        '<i style="inline-size: 20px"></i><i style="inline-size: 60px"></i>' +
        '<b style="position: absolute; inline-size: 5px"></b>' +
        '<i style="inline-size: 90px"></i><i style="inline-size: 30px"></i>' +
        '<i style="inline-size: 30px; margin-inline-start: -10px"></i>';
      const column = createColumn(writingMode);
      const items = [...root.querySelectorAll("i")];
      items.forEach((item, i) => {
        item.style.blockSize = `${10 + i}px`;
      });
      const isInRow = (item, after) =>
        column.isBreakInRow({
          position: { viewNode: item, after, parent: { flexBreaks: "lines" } },
        });
      const result = items.map((item) => isInRow(item, false));
      expect(items.map((item) => isInRow(item, true))).toEqual([
        ...result.slice(1),
        false,
      ]);
      return result;
    }

    it("limits the minimum block size to the column", function () {
      const getBlockSize = (writingMode, style) => {
        root.style.cssText = `position: absolute; top: 0; left: 0; width: 200px; height: 200px; writing-mode: ${writingMode}`;
        root.innerHTML = `<div style="padding: 10px; ${style}"></div>`;
        const column = createColumn(writingMode);
        column.footnoteEdge = column.vertical ? 50 : 150;
        column.limitMinBlockSize(root.firstChild);
        const rect = root.firstChild.getBoundingClientRect();
        return column.vertical ? rect.width : rect.height;
      };
      for (const writingMode of ["horizontal-tb", "vertical-rl"]) {
        expect(getBlockSize(writingMode, "")).toBe(20);
        expect(getBlockSize(writingMode, "min-block-size: 130px")).toBe(150);
        expect(getBlockSize(writingMode, "min-block-size: 140px")).toBe(150);
        expect(
          getBlockSize(
            writingMode,
            "min-block-size: 300px; box-sizing: border-box",
          ),
        ).toBe(150);
      }
    });

    it("finds the items in the same line", function () {
      const expected = [false, true, false, false, true];
      for (const style of [
        "",
        "align-items: flex-end",
        "justify-content: center; gap: 5px",
        "justify-content: space-between; gap: 10px",
        "flex-direction: row-reverse; gap: 10px",
        "direction: rtl; gap: 10px",
        "direction: rtl; flex-direction: row-reverse; gap: 10px",
      ]) {
        expect(getItemsInLines(style)).withContext(style).toEqual(expected);
        for (const mode of ["vertical-rl", "sideways-lr"]) {
          if (CSS.supports("writing-mode", mode)) {
            expect(getItemsInLines(style, mode))
              .withContext(`${mode}; ${style}`)
              .toEqual(expected);
          }
        }
      }
    });

    it("finds the lines of items with large margins", function () {
      root.style.cssText =
        "position: absolute; display: flex; flex-wrap: wrap; inline-size: 100px";
      root.innerHTML =
        '<i style="width: 20px; height: 9px; margin-right: 80px"></i>' +
        '<i style="width: 20px; height: 9px; margin-left: 80px"></i>';
      const column = createColumn("horizontal-tb");
      expect(column.isInFlexLine(root.lastChild, false)).toBe(false);
      root.style.inlineSize = "200px";
      expect(column.isInFlexLine(root.lastChild, false)).toBe(true);
    });

    it("restores as much of the margin of an item as fits", function () {
      const getMargin = (footnoteEdge) => {
        root.style.cssText =
          "position: absolute; top: 0; display: flex; flex-direction: column";
        root.innerHTML =
          '<div data-viv-margin-discard="block-start block-end" style="height: 50px; margin-bottom: 20px"></div>';
        const item = root.firstChild;
        const column = createColumn("horizontal-tb");
        column.footnoteEdge = footnoteEdge;
        column.restoreEndMargin(item);
        expect(item.getAttribute("data-viv-margin-discard")).toBe(
          "block-start",
        );
        return window.getComputedStyle(item).marginBottom;
      };
      expect(getMargin(100)).toBe("20px");
      expect(getMargin(70)).toBe("20px");
      expect(getMargin(65)).toBe("15px");
      expect(getMargin(50)).toBe("0px");
      // It is moved to the next column anyway.
      expect(getMargin(40)).toBe("20px");
    });
  });

  describe("Column#removeBreakPositionsInside", function () {
    it("keeps the break positions before the float", function () {
      const root = document.createElement("div");
      root.innerHTML = "<p></p><div><p></p><p></p></div>";
      const [before, float] = root.children;
      const position = (viewNode) => ({
        getNodeContext: () => viewNode && { viewNode },
      });
      const column = Object.create(adapt_layout.Column.prototype);
      const kept = [position(null), position(before), position(float)];
      column.breakPositions = [
        ...kept,
        position(float.firstChild),
        position(null),
        position(float.lastChild),
      ];
      column.removeBreakPositionsInside(float);
      expect(column.breakPositions).toEqual(kept);
    });
  });

  describe("Column#layout on a page full of page floats (Issue #2967)", function () {
    function expectLaidOut(pseudoParent, expected, done) {
      const column = Object.create(adapt_layout.Column.prototype);
      Object.assign(column, {
        chunkPositions: [],
        element: document.createElement("div"),
        pseudoParent,
        isZeroBlockSizeRegion: () => false,
        isFullWithPageFloats: () => true,
        openAllViews: jasmine
          .createSpy("openAllViews")
          .and.returnValue({ then: () => {} }),
      });
      Task.start(() => {
        column.layout({ primary: { steps: [{}, {}], after: false } }, true);
        expect(column.openAllViews.calls.any()).toBe(expected);
        done();
        return Task.newResult(true);
      });
    }

    it("does not lay out the content of a column", function (done) {
      expectLaidOut(null, false, done);
    });

    it("lays out the content of a table cell, so that it has break positions", function (done) {
      expectLaidOut({}, true, done);
    });
  });

  describe("PseudoColumn#findAcceptableBreakPosition", function () {
    // Break positions after three blocks, at the given edges, in a column
    // that ends at 100
    function findBreak(edges, penalties = []) {
      const column = Object.create(adapt_layout.Column.prototype);
      Object.assign(column, {
        forceNonfitting: true,
        pseudoParent: {},
        floatsBeforeBreakPositions: new Map(),
        isOverflown: (edge) => edge > 100,
        getBoxDir: () => 1,
        getOffsetByRepetitiveElements: () => 0,
        collectElementsOffset: () => [],
      });
      const createPosition = (edge, breakPenalty = 0) => {
        const position = {
          viewNode: document.createElement("div"),
          after: true,
          offsetInNode: 0,
          overflow: false,
          parent: { breakPenalty, formattingContext: {} },
          copy: () => position,
        };
        const breakPosition = new BreakPosition.EdgeBreakPosition(
          position,
          null,
          false,
          0,
        );
        breakPosition.edge = edge;
        breakPosition.isEdgeUpdated = true;
        return breakPosition;
      };
      column.breakPositions = edges.map((edge, i) =>
        createPosition(edge, penalties[i]),
      );
      const pseudoColumn = Object.create(adapt_layout.PseudoColumn.prototype);
      pseudoColumn.column = column;
      const start = createPosition(0).position;
      start.after = false;
      pseudoColumn.startNodeContexts = [start];
      // For the break position at the start, created in the method
      spyOn(
        BreakPosition.EdgeBreakPosition.prototype,
        "updateEdge",
      ).and.callFake(function () {
        this.isEdgeUpdated = true;
      });
      const { nodeContext } = pseudoColumn.findAcceptableBreakPosition();
      return column.breakPositions.findIndex(
        (breakPosition) => breakPosition.position === nodeContext,
      );
    }

    it("takes the last position that fits", function () {
      expect(findBreak([50, 90, 110])).toBe(1);
    });

    it("takes the first position when none of them fits", function () {
      expect(findBreak([110, 130, 150])).toBe(0);
    });

    it("prefers not losing contents to avoiding a break", function () {
      expect(findBreak([110, 130, 150], [1, 0, 0])).toBe(0);
    });

    it("ignores overflow during the layout that constraints allow (Issue #2914)", function () {
      const checkPoints = [
        { overflow: true, allowed: true },
        { overflow: true, allowed: false },
        { overflow: false, allowed: true },
      ];
      const position = { copy: () => position, overflow: false };
      let overflows;
      const pseudoColumn = Object.create(adapt_layout.PseudoColumn.prototype);
      pseudoColumn.startNodeContexts = [position];
      pseudoColumn.column = {
        breakPositions: [new adapt_layout.BoxBreakPosition(checkPoints, 0)],
        layoutConstraint: { allowLayout: ({ allowed }) => allowed },
        findAcceptableBreakPosition() {
          overflows = checkPoints.map(({ overflow }) => overflow);
          return { breakPosition: this.breakPositions[0], nodeContext: null };
        },
        findEdgeBreakPosition: () => position,
      };
      spyOn(
        BreakPosition.EdgeBreakPosition.prototype,
        "findAcceptableBreak",
      ).and.returnValue(null);
      pseudoColumn.findAcceptableBreakPosition();
      expect(overflows).toEqual([false, true, false]);
    });

    it("does not take a position after content that constraints do not allow", function () {
      const position = { copy: () => position, overflow: false };
      const pseudoColumn = Object.create(adapt_layout.PseudoColumn.prototype);
      pseudoColumn.startNodeContexts = [position];
      const createLine = (overflow, allowed) =>
        new adapt_layout.BoxBreakPosition([{ overflow, allowed }], 0);
      const breakPositions = [
        createLine(true, true),
        createLine(true, false),
        createLine(true, true),
        createLine(false, true),
      ];
      const expected = breakPositions.slice(0, 2);
      let found;
      pseudoColumn.column = {
        breakPositions,
        layoutConstraint: { allowLayout: ({ allowed }) => allowed },
        findAcceptableBreakPosition() {
          found = [...this.breakPositions];
          return { breakPosition: found.at(-1), nodeContext: null };
        },
        findEdgeBreakPosition: () => position,
      };
      spyOn(
        BreakPosition.EdgeBreakPosition.prototype,
        "findAcceptableBreak",
      ).and.returnValue(null);
      pseudoColumn.findAcceptableBreakPosition();
      expect(found).toEqual(expected);
    });
  });

  describe("Column#findAcceptableBreakPosition in a box that the browser has moved (Issue #2945)", function () {
    let box, column, line;
    beforeEach(function () {
      box = document.createElement("div");
      box.innerHTML = "<span>line</span>";
      box.style.breakInside = "avoid";
      const parent = { viewNode: box, inline: false, parent: null };
      line = { viewNode: box.firstChild, inline: true, parent };
      column = Object.create(adapt_layout.Column.prototype);
      column.forceNonfitting = true;
      spyOn(column, "isBreakBesideCssFloat").and.returnValue(false);
      spyOn(column, "isBreakAfterEmptyElements").and.returnValue(false);
      spyOn(column, "findBoxBreakPosition").and.callFake(() =>
        box.style.breakInside === "auto" ? line : null,
      );
    });

    // Without and with `break-inside: avoid`
    for (const penalty of [0, 1]) {
      it(`divides the box if no break is found (penalty ${penalty})`, function () {
        const breakPosition = new adapt_layout.BoxBreakPosition(
          [line],
          penalty,
        );
        column.breakPositions = [breakPosition];
        expect(column.findAcceptableBreakPosition(penalty)).toBe(null);
        expect(box.style.breakInside).toBe("avoid");
        expect(column.findAcceptableBreakPosition()).toEqual({
          breakPosition,
          nodeContext: line,
        });
      });
    }

    it("divides the box only if a break before it is out of the column", function () {
      for (const overflow of [false, true]) {
        const edge = new BreakPosition.EdgeBreakPosition(
          line,
          null,
          overflow,
          0,
        );
        spyOn(edge, "getMinBreakPenalty").and.returnValue(3);
        spyOn(edge, "findAcceptableBreak").and.callFake((column, penalty) =>
          penalty < 3 ? null : line,
        );
        const inBox = new adapt_layout.BoxBreakPosition([line], 1);
        column.breakPositions = [edge, inBox];
        expect(column.findAcceptableBreakPosition().breakPosition).toBe(
          overflow ? inBox : edge,
        );
        expect(box.style.breakInside).toBe(overflow ? "auto" : "avoid");
      }
    });

    it("separates the boxes that are joined by avoid values (Issue #3022)", function () {
      const element = document.createElement("div");
      element.innerHTML =
        '<div style="break-after: avoid"></div><div style="break-before: avoid; break-inside: avoid"></div>' +
        '<div style="display: table-cell"><p style="break-before: avoid"></p></div>' +
        '<div style="column-count: 2"><p style="break-before: avoid"></p></div>';
      column.element = element;
      column.writingMode = "horizontal-tb";
      column.clientLayout = {
        // The browser moves the first box to the next column (see BIG_GAP in
        // layout-helper.ts) if it is joined with the second.
        getElementClientRect: () =>
          element.querySelector(
            ":scope > [style*='break-after'], :scope > [style*='break-before']",
          )
            ? { left: 100000, right: 100100, top: 0, bottom: 150 }
            : { left: 0, right: 100, top: 0, bottom: 150 },
        getElementComputedStyle: (element) => window.getComputedStyle(element),
      };
      spyOn(column, "calculateClonedPaddingBorder").and.returnValue(0);
      spyOn(column, "getEdgeBetweenCssFloats").and.returnValue(NaN);
      spyOn(column, "isBreakInRow").and.returnValue(false);
      spyOn(column, "collectElementsOffset").and.returnValue([]);
      spyOn(column, "isOverflown").and.callFake((edge) => edge > 200);
      const position = {
        viewNode: element.firstChild,
        after: true,
        inline: false,
        parent: null,
      };
      column.breakPositions = [
        new BreakPosition.EdgeBreakPosition(position, "avoid", false, 100150),
      ];
      column.beforeEdge = 0;
      column.footnoteEdge = 200;
      spyOn(column, "findEdgeBreakPosition").and.returnValue(position);

      column.isFootnote = true;
      expect(column.findAcceptableBreakPosition().nodeContext.overflow).toBe(
        true,
      );
      column.isFootnote = false;
      expect(column.findAcceptableBreakPosition().nodeContext.overflow).toBe(
        false,
      );
      expect(column.breakPositions[0].computedBlockSize).toBe(200);
      expect(element.children[1].style.breakBefore).toBe("");
      expect(element.children[1].style.breakInside).toBe("avoid");
      for (const paragraph of element.querySelectorAll("p")) {
        expect(paragraph.style.breakBefore).toBe("avoid");
      }
    });

    it("does not divide a footnote that can move to the next page", function () {
      column.isFootnote = true;
      column.breakPositions = [new adapt_layout.BoxBreakPosition([line], 1)];
      expect(column.findAcceptableBreakPosition()).toBe(null);
      expect(box.style.breakInside).toBe("avoid");
    });
  });

  describe("Column#doLayout at a forced break (Issue #2904)", function () {
    async function layOutToForcedBreak(display, tableCell) {
      const next = new adapt_vtree.NodeContext(
        document.createElement("p"),
        null,
        0,
      );
      next.display = display;
      const column = Object.create(adapt_layout.Column.prototype);
      Object.assign(column, {
        tableCell,
        pageFloatLayoutContext: { isInvalidated: () => false },
        getOffsetByRepetitiveElements: () => 0,
        computedBlockSize: 0,
        layoutNext() {
          this.pageBreakType = "page";
          return Task.newResult(next);
        },
      });
      const { nodeContext } = await new Promise((resolve) => {
        Task.start(() =>
          column.doLayout(next.copy(), true).thenAsync((result) => {
            resolve(result);
            return Task.newResult(true);
          }),
        );
      });
      expect(nodeContext).toBe(next);
      return column.breakPositions.map((bp) => bp.position.sourceNode);
    }

    it("saves the position in a table cell, where the row is broken", async function () {
      const cell = document.createElement("td");
      expect((await layOutToForcedBreak("block", cell)).length).toBe(1);
      expect(await layOutToForcedBreak("table-row", cell)).toEqual([]);
    });

    it("does not save the position outside table cells", async function () {
      expect(await layOutToForcedBreak("block", null)).toEqual([]);
    });
  });

  describe("Column#layoutPageFloat at a footnote past the page end (Issue #2925)", function () {
    function layOutFootnote(
      stopAtOverflow,
      isInvalidated = false,
      isLocked = false,
    ) {
      const call = document.createElement("span");
      const nodeContext = new adapt_vtree.NodeContext(call, null, 0);
      nodeContext.floatSide = "footnote";
      nodeContext.viewNode = call;
      const nodeContextAfter = nodeContext.copy();
      nodeContextAfter.after = true;
      const pageFloatLayoutContext = jasmine.createSpyObj("context", {
        deferPageFloat: undefined,
        findPageFloatByNodePosition: {},
        findPageFloatFragment: null,
        hasPrecedingFloatsDeferredToNext: false,
        isForbidden: false,
        isInvalidated,
        isLocked,
        markPageFloatAnchorSeen: undefined,
        registerPageFloatAnchor: undefined,
      });
      pageFloatLayoutContext.getPageFloatLayoutContext = () =>
        pageFloatLayoutContext;
      pageFloatLayoutContext.container = {};
      pageFloatLayoutContext.floatFragments = [];
      const column = Object.create(adapt_layout.Column.prototype);
      Object.assign(column, {
        stopAtOverflow,
        pageFloatLayoutContext,
        nodeContextOverflowingDueToRepetitiveElements: nodeContext,
        setFloatAnchorViewNode: () => nodeContextAfter,
        tableCell: document.createElement("td"),
        pseudoParent: { tableCell: document.createElement("td") },
        clientLayout: {
          getElementClientRect: () => ({
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
          }),
        },
        isOverflown: () => true,
      });
      const result = column.layoutPageFloat(nodeContext);
      return { column, result, nodeContextAfter, pageFloatLayoutContext };
    }

    it("moves the footnote to the next page and goes on with the content of a table cell", function () {
      const { result, nodeContextAfter, pageFloatLayoutContext } =
        layOutFootnote(false);
      expect(result.get()).toBe(nodeContextAfter);
      expect(pageFloatLayoutContext.deferPageFloat).toHaveBeenCalled();
    });

    it("aligns the table cells to the top before it finds the position of the call (Issue #2949)", function () {
      const { column } = layOutFootnote(false);
      expect(column.tableCell.style.verticalAlign).toBe("top");
      expect(column.pseudoParent.tableCell.style.verticalAlign).toBe("top");
    });

    it("stops elsewhere", function () {
      expect(layOutFootnote(true).result.get()).toBe(null);
    });

    it("does nothing if the page is going to be laid out again (Issue #2981)", function () {
      const { result, nodeContextAfter, pageFloatLayoutContext } =
        layOutFootnote(false, true);
      expect(result.get()).toBe(nodeContextAfter);
      expect(pageFloatLayoutContext.deferPageFloat).not.toHaveBeenCalled();
    });

    it("moves the footnote to the next page while the columns are balanced (Issue #3078)", function () {
      const { result, nodeContextAfter, pageFloatLayoutContext } =
        layOutFootnote(true, false, true);
      expect(result.get()).toBe(nodeContextAfter);
      expect(pageFloatLayoutContext.deferPageFloat).toHaveBeenCalled();
    });
  });

  describe("Column#layoutUnbreakable (Issue #2971)", function () {
    function createNodeContext(name, parent, position = "static") {
      const viewNode = document.createElement(name);
      viewNode.style.position = position;
      const nodeContext = new adapt_vtree.NodeContext(viewNode, parent, 0);
      nodeContext.viewNode = viewNode;
      nodeContext.inline = name === "span";
      return nodeContext;
    }

    function layOut(nodeContext) {
      const column = Object.create(adapt_layout.Column.prototype);
      column.buildViewToNextBlockEdge = jasmine
        .createSpy("buildViewToNextBlockEdge")
        .and.callFake((position, checkPoints) => {
          checkPoints.push(position);
          return Task.newResult(position);
        });
      column.postLayoutBlock = jasmine.createSpy("postLayoutBlock");
      column.buildDeepElementView = jasmine.createSpy("buildDeepElementView");
      column.layoutUnbreakable(nodeContext);
      return column;
    }

    it("lays out the inline content of an out-of-flow box at once", function () {
      const block = createNodeContext("div", null);
      for (const name of ["div", "span"]) {
        const box = createNodeContext(name, block, "absolute");
        const content = createNodeContext(
          "span",
          createNodeContext("span", box),
        );
        const column = layOut(content);
        expect(column.buildViewToNextBlockEdge).toHaveBeenCalledOnceWith(
          content,
          [content],
          box.viewNode,
        );
        expect(column.postLayoutBlock).toHaveBeenCalledOnceWith(content, [
          content,
        ]);
        expect(column.buildDeepElementView).not.toHaveBeenCalled();
      }
    });

    it("lays out other elements alone", function () {
      const block = createNodeContext("div", null);
      const box = createNodeContext("div", null, "absolute");
      for (const nodeContext of [
        createNodeContext("span", block),
        createNodeContext("span", block, "absolute"),
        createNodeContext("div", box),
      ]) {
        const column = layOut(nodeContext);
        expect(column.buildDeepElementView).toHaveBeenCalledOnceWith(
          nodeContext,
        );
        expect(column.buildViewToNextBlockEdge).not.toHaveBeenCalled();
      }
    });
  });

  describe("Column#skipEdges at the text of a running element (Issue #2983)", function () {
    it("lays out the text without a break at it", async function () {
      const viewNode = document.createElement("p");
      viewNode.style.position = "fixed";
      viewNode.textContent = "text";
      const formattingContext =
        new adapt_layoutprocessor.BlockFormattingContext(null);
      const box = { viewNode, parent: null, formattingContext };
      const text = {
        after: false,
        inline: true,
        viewNode: viewNode.firstChild,
        breakBefore: "page",
        formattingContext,
        parent: box,
      };
      const column = Object.create(adapt_layout.Column.prototype);
      Object.assign(column, { breakPositions: [], pageBreakType: null });
      spyOn(column, "layoutUnbreakable").and.returnValue(Task.newResult(null));
      spyOn(column, "checkOverflowAndSaveEdgeAndBreakPosition").and.returnValue(
        false,
      );
      const result = await new Promise((resolve) => {
        Task.start(() =>
          column.skipEdges(text, true, null).thenAsync((nodeContext) => {
            resolve(nodeContext);
            return Task.newResult(true);
          }),
        );
      });
      expect(result).toBe(null);
      expect(column.layoutUnbreakable).toHaveBeenCalledOnceWith(text);
      expect(column.pageBreakType).toBe(null);
    });
  });

  describe("Column#skipEdges at a forced break after a running element (Issue #2994)", function () {
    it("removes the content after the running element", async function () {
      const parentView = document.createElement("div");
      parentView.innerHTML =
        '<p>text</p><p style="position: fixed">header</p><p></p>';
      const [before, running, after] = parentView.children;
      const formattingContext =
        new adapt_layoutprocessor.BlockFormattingContext(null);
      const createNodeContext = (viewNode, breakBefore) => {
        const nodeContext = new adapt_vtree.NodeContext(viewNode, null, 0);
        return Object.assign(nodeContext, {
          viewNode,
          breakBefore,
          formattingContext,
          inline: false,
        });
      };
      const runningEnd = createNodeContext(running, null);
      runningEnd.after = true;
      const nodeContexts = [
        createNodeContext(running, null),
        runningEnd,
        createNodeContext(after, "page"),
      ];
      const column = Object.create(adapt_layout.Column.prototype);
      Object.assign(column, {
        breakPositions: [],
        pageBreakType: null,
        layoutConstraint: { allowLayout: () => true },
        element: parentView,
        writingMode: "horizontal-tb",
        nextInTree: () => Task.newResult(nodeContexts.shift()),
      });
      const result = await new Promise((resolve) => {
        Task.start(() =>
          column
            .skipEdges(nodeContexts.shift(), false, null)
            .thenAsync((nodeContext) => {
              resolve(nodeContext);
              return Task.newResult(true);
            }),
        );
      });
      expect(result.viewNode).toBe(running);
      expect(column.pageBreakType).toBe("page");
      expect([...parentView.children]).toEqual([before]);
    });
  });

  describe("Column#buildViewToNextBlockEdge (Issue #2971)", function () {
    it("stops at the end of the specified inline box", function (done) {
      const nodeContexts = ["a", "b", "c", "d"].map((name) => {
        const viewNode = document.createElement(name);
        const nodeContext = new adapt_vtree.NodeContext(viewNode, null, 0);
        nodeContext.viewNode = viewNode;
        nodeContext.inline = true;
        nodeContext.after = true;
        return nodeContext;
      });
      const column = Object.create(adapt_layout.Column.prototype);
      column.layoutConstraint = { allowLayout: () => true };
      column.maybePeelOff = (position) => Task.newResult(position);
      column.nextInTree = (position) =>
        Task.newResult(nodeContexts[nodeContexts.indexOf(position) + 1]);
      const layOut = (endBox) =>
        column.buildViewToNextBlockEdge(nodeContexts[0], [], endBox);
      Task.start(() =>
        layOut(nodeContexts[2].viewNode).thenAsync((end) => {
          expect(end).toBe(nodeContexts[2]);
          return layOut().thenAsync((end) => {
            expect(end).toBeUndefined();
            done();
            return Task.newResult(true);
          });
        }),
      );
    });
  });

  describe("Column#takeOutEmptyBlockAtEnd (Issue #2976)", function () {
    function takeOut(html, blockSize = 0, properties = {}) {
      const body = document.createElement("div");
      body.innerHTML = html;
      let nodeContext = new adapt_vtree.NodeContext(body, null, 0);
      nodeContext.viewNode = body;
      for (
        let node = body.querySelector("section");
        node;
        node = node.firstElementChild
      ) {
        nodeContext = new adapt_vtree.NodeContext(node, nodeContext, 0);
        nodeContext.viewNode = node;
        nodeContext.inline = false;
      }
      Object.assign(nodeContext, properties);
      const column = Object.create(adapt_layout.Column.prototype);
      column.vertical = false;
      column.clientLayout = {
        getElementClientRect: () => ({
          left: 0,
          top: 500,
          right: 100,
          bottom: 500 + blockSize,
          width: 100,
          height: blockSize,
        }),
      };
      const result = column.takeOutEmptyBlockAtEnd(nodeContext);
      const positioned = body.querySelector("[style]");
      expect(positioned?.style.position).toBe(result ? "absolute" : undefined);
      return positioned?.localName;
    }

    it("takes out the outermost empty block at the end", function () {
      expect(takeOut("<p>text</p><section></section> ")).toBe("section");
      expect(
        takeOut(
          "<p>text</p><section>\n<p></p><!-- c --></section><script>1</script>",
        ),
      ).toBe("section");
      expect(takeOut("<section><p></p></section>")).toBe("section");
    });

    it("keeps an empty block with a size or before other content", function () {
      expect(takeOut("<section></section>", 5)).toBe(undefined);
      for (const html of [
        "<section></section><p>text</p>",
        "<section></section><p></p>",
        "<section></section>&nbsp;",
        "<section>&nbsp;</section>",
        "<section><p></p></section><img>",
        "<section><p></p><p></p></section>",
        "<section><p>text</p></section>",
      ]) {
        expect(takeOut(html)).withContext(html).toBe(undefined);
      }
    });

    it("keeps an empty block before generated content", function () {
      expect(takeOut("<section></section>", 0, { shadowSibling: {} })).toBe(
        undefined,
      );
      expect(takeOut("<section></section>", 0, { nodeShadow: {} })).toBe(
        undefined,
      );
    });
  });

  describe("Column#layoutPageFloat at a page float in another one (Issue #1675)", function () {
    it("registers the anchor, by which the page float is kept on the page", function () {
      const nodeContext = new adapt_vtree.NodeContext(
        document.createElement("div"),
        null,
        0,
      );
      nodeContext.floatSide = "top";
      nodeContext.viewNode = nodeContext.sourceNode;
      const float = {};
      const context = jasmine.createSpyObj("context", {
        findPageFloatByNodePosition: float,
        findPageFloatFragment: null,
        hasPrecedingFloatsDeferredToNext: false,
        isForbidden: false,
        isInvalidated: false,
        isLocked: false,
        markPageFloatAnchorSeen: undefined,
        registerPageFloatAnchor: undefined,
      });
      context.getPageFloatLayoutContext = () => context;
      const column = Object.create(adapt_layout.Column.prototype);
      Object.assign(column, {
        pageFloatLayoutContext: context,
        clientLayout: {
          getElementClientRect: () => ({
            left: 0,
            right: 0,
            top: 0,
            bottom: 0,
          }),
        },
        setFloatAnchorViewNode: () => nodeContext,
        isOverflown: () => false,
        layoutPageFloatInner: () => Task.newResult(true),
      });
      spyOn(
        PageFloats.PageFloatLayoutStrategyResolver.prototype,
        "findByNodeContext",
      ).and.returnValue({ findPageFloatFragment: () => null });

      expect(column.layoutPageFloat(nodeContext).get()).toBe(null);
      expect(context.registerPageFloatAnchor).toHaveBeenCalledOnceWith(
        float,
        nodeContext.viewNode,
      );
    });
  });

  describe("Page floats and footnotes in footnotes that share an area", function () {
    it("have the footnote around them as the parent, not the first one of the area", async function () {
      const positions = [{}, {}];
      const generatingNodePositions = [];
      const floatArea = {
        pageFloatLayoutContext: {},
        getRootViewNodeCount: () => 0,
        layout: () => {
          generatingNodePositions.push(
            floatArea.pageFloatLayoutContext.generatingNodePosition,
          );
          return Task.newResult(null);
        },
      };
      const column = Object.create(adapt_layout.Column.prototype);
      column.createPageFloatArea = () => Task.newResult(floatArea);
      column.pageFloatLayoutContext = {
        getPageFloatPlacementCondition: () => null,
        setFloatAreaDimensions: () => null,
      };
      await new Promise((resolve) => {
        Task.start(() =>
          column
            .layoutSinglePageFloatFragment(
              positions.map((nodePosition) => ({ float: { nodePosition } })),
            )
            .thenAsync(() => {
              resolve();
              return Task.newResult(true);
            }),
        );
      });
      expect(generatingNodePositions.length).toBe(2);
      generatingNodePositions.forEach((position, i) =>
        expect(position).toBe(positions[i]),
      );
    });

    it("are found after a footnote has been moved to the area", function () {
      const createArea = () => {
        const area = Object.create(adapt_layout.PageFloatArea.prototype);
        return Object.assign(area, {
          element: document.createElement("div"),
          rootViewNodes: [],
          floatMargins: [],
          pageFloatLayoutContext: jasmine.createSpyObj("context", [
            "addPageFloatAnchorsFrom",
          ]),
          applyCompactFootnoteDisplay: () => {},
          updateComputedBlockSizeForFootnoteArea: () => {},
        });
      };
      const [area, other] = [createArea(), createArea()];
      area.appendContentFrom(other);
      expect(
        area.pageFloatLayoutContext.addPageFloatAnchorsFrom,
      ).toHaveBeenCalledOnceWith(other.pageFloatLayoutContext);
    });
  });

  describe("PageFloatArea#updateComputedBlockSizeForFootnoteArea", function () {
    for (const writingMode of ["horizontal-tb", "vertical-rl", "vertical-lr"]) {
      it(`ignores a footnote removed from the area (${writingMode}, Issue #2967)`, function () {
        const element = document.createElement("div");
        element.style.cssText = `position: absolute; left: 50px; top: 50px; writing-mode: ${writingMode}`;
        element.innerHTML =
          '<div style="inline-size: 100px; block-size: 30px"></div>';
        document.body.appendChild(element);
        const vertical = writingMode !== "horizontal-tb";
        const area = Object.create(adapt_layout.PageFloatArea.prototype);
        const clientLayout = new Vgen.DefaultClientLayout({
          layoutBox: document.body,
          window,
        });
        const { left, right, top } = clientLayout.getElementClientRect(element);
        Object.assign(area, {
          element,
          vertical,
          writingMode,
          clientLayout,
          beforeEdge: vertical
            ? writingMode === "vertical-rl"
              ? right
              : left
            : top,
          rootViewNodes: [
            document.createElement("div"),
            element.firstElementChild,
          ],
        });
        area.updateComputedBlockSizeForFootnoteArea();
        element.remove();
        expect(area.computedBlockSize).toBe(30);
      });
    }
  });

  describe("A footnote of which nothing fits on the page (Issue #2955)", function () {
    async function layOutFootnote(footnotePolicy) {
      const footnote = new Footnotes.Footnote(
        null,
        "page",
        "body",
        footnotePolicy,
        null,
        null,
      );
      const floatArea = {
        pageFloatLayoutContext: {},
        element: document.createElement("div"),
        isFootnote: true,
        computedBlockSize: 0,
        getRootViewNodeCount: () => 0,
        applyCompactFootnoteDisplay: () => {},
        layout: () => Task.newResult({}),
      };
      const pageContext = {
        footnoteMaxBlockSize: null,
        initFootnoteRetryFromEmptyFragment() {
          const isFirst = this.footnoteMaxBlockSize === null;
          this.footnoteMaxBlockSize = 30;
          return isFirst;
        },
      };
      const column = Object.create(adapt_layout.Column.prototype);
      column.createPageFloatArea = jasmine
        .createSpy("createPageFloatArea")
        .and.callFake(() => Task.newResult(floatArea));
      column.pageFloatLayoutContext = {
        getPageFloatPlacementCondition: () => null,
        getPageFloatLayoutContext: () => pageContext,
        setFloatAreaDimensions: jasmine.createSpy("setFloatAreaDimensions"),
      };
      const result = await new Promise((resolve) => {
        Task.start(() =>
          column
            .layoutSinglePageFloatFragment(
              [{ float: footnote }],
              null,
              null,
              true,
            )
            .thenAsync((result) => {
              resolve(result);
              return Task.newResult(true);
            }),
        );
      });
      expect(column.createPageFloatArea).toHaveBeenCalledTimes(2);
      return {
        result,
        setFloatAreaDimensions:
          column.pageFloatLayoutContext.setFloatAreaDimensions,
      };
    }

    for (const policy of ["auto", "line"]) {
      it(`has no area on the page after a retry with a smaller size with \`footnote-policy: ${policy}\``, async function () {
        const { result, setFloatAreaDimensions } = await layOutFootnote(
          adapt_css.ident[policy],
        );
        expect(result.pageFloatFragment).toBe(null);
        expect(setFloatAreaDimensions).not.toHaveBeenCalled();
      });
    }
  });

  describe("Column#doFinishBreak", function () {
    it("leaves the line of a footnote call on the page if nothing comes before it (Issue #2957)", async function () {
      const nodePosition = {};
      const nodeContext = {
        viewNode: null,
        toNodePosition: () => nodePosition,
      };
      const pageContext = PageFloats.PageFloatLayoutContext.createWithContainer(
        {},
        PageFloats.RootPageFloatLayoutContext.createRoot(),
        "page",
        null,
        null,
        adapt_css.ident.horizontal_tb,
        adapt_css.ident.ltr,
      );
      spyOn(pageContext, "invalidate");
      // The call of the second footnote comes first in the document.
      const constraints = [2, 1].map(
        (order) =>
          new Footnotes.LineFootnotePolicyLayoutConstraint(
            { floatReference: "page", nodePosition, getOrder: () => order },
            null,
            false,
            { getPageFloatLayoutContext: () => pageContext },
          ),
      );
      constraints.forEach((constraint) =>
        pageContext.addLayoutConstraint(constraint, "page"),
      );
      const column = Object.assign(
        Object.create(adapt_layout.Column.prototype),
        {
          pageFloatLayoutContext: { isInvalidated: () => false },
          layoutConstraint: new adapt_layout.AllLayoutConstraint(constraints),
          forceNonfitting: true,
          finishBreak: () => Task.newResult(true),
        },
      );
      const finishBreak = () =>
        new Promise((resolve) => {
          Task.start(() =>
            column
              .doFinishBreak(null, nodeContext, nodeContext, 0)
              .thenAsync((result) => {
                resolve(result);
                return Task.newResult(true);
              }),
          );
        });

      // The page is laid out again without the constraint of the first call.
      expect(await finishBreak()).toBe(null);
      expect(pageContext.invalidate).toHaveBeenCalledTimes(1);
      expect(pageContext.getLayoutConstraints()).toEqual([constraints[0]]);

      // Not needed if the column can be left empty
      column.isNonFirstColumn = true;
      expect(await finishBreak()).toBe(nodeContext);
      column.isNonFirstColumn = false;
      column.forceNonfitting = false;
      expect(await finishBreak()).toBe(nodeContext);
      expect(pageContext.invalidate).toHaveBeenCalledTimes(1);
    });
  });

  describe("Column#layoutPageFloatInner", function () {
    let column, context, pageContext;

    function createFloat(parentPageFloat, floatReference = "column") {
      return Object.assign(
        new PageFloats.PageFloat(null, floatReference, "top", null, "body"),
        { parentPageFloat },
      );
    }

    function createFragment(...floats) {
      return {
        floatReference: floats[0].floatReference,
        continuations: floats.map((float) => ({ float })),
      };
    }

    function layoutPageFloatInner(float) {
      return new Promise((resolve) => {
        Task.start(() =>
          column
            .layoutPageFloatInner({ float }, null, null, null)
            .thenAsync((success) => {
              resolve(success);
              return Task.newResult(true);
            }),
        );
      });
    }

    beforeEach(function () {
      const removeFloatDeferredToNext = () => {};
      pageContext = {
        invalidate: jasmine.createSpy("invalidate"),
        removeFloatDeferredToNext,
      };
      context = {
        floatFragments: [],
        effectiveParent: null,
        generatingNodePosition: null,
        hasFloatFragments: (condition) =>
          context.floatFragments.some(condition),
        getStashedFloatFragments: () => [],
        getPageFloatLayoutContext: (reference) =>
          reference === "page" ? pageContext : { removeFloatDeferredToNext },
        stashEndFloatFragments: () => {},
        discardStashedFragments: () => {},
        restoreStashedFragments: () => {},
        addPageFloatFragment: () => {},
        deferPageFloat: jasmine.createSpy("deferPageFloat"),
        removePageFloatFragment: jasmine.createSpy("removePageFloatFragment"),
      };
      column = Object.create(adapt_layout.Column.prototype);
      column.pageFloatLayoutContext = context;
      column.layoutSinglePageFloatFragment = jasmine
        .createSpy("layoutSinglePageFloatFragment")
        .and.callFake(() =>
          Task.newResult({ floatArea: null, pageFloatFragment: null }),
        );
    });

    it("removes only the new footnotes of a page float that does not fit (Issue #2921)", async function () {
      const pageFloat = createFloat(null);
      const nestedFloat = createFloat(pageFloat);
      const footnote = createFloat(null, "page");
      const newFootnotes = [pageFloat, nestedFloat, pageFloat].map((parent) =>
        createFloat(parent, "page"),
      );
      const ownFragment = createFragment(newFootnotes[0], newFootnotes[1]);
      context.floatFragments = [
        createFragment(footnote),
        ownFragment,
        createFragment(createFloat(footnote, "page")),
        createFragment(createFloat(pageFloat, "page")),
      ];
      let footnoteCount = 2;
      column.layoutSinglePageFloatFragment.and.callFake(() => {
        newFootnotes
          .slice(0, footnoteCount)
          .forEach((float) => pageFloat.newFloatsInside.add(float));
        return Task.newResult({ floatArea: null, pageFloatFragment: null });
      });
      expect(await layoutPageFloatInner(pageFloat)).toBe(false);
      expect(pageContext.invalidate).not.toHaveBeenCalled();
      expect(context.removePageFloatFragment.calls.allArgs()).toEqual([
        [ownFragment, true],
      ]);
      expect(context.deferPageFloat).toHaveBeenCalledTimes(1);

      // A new footnote in an area with other footnotes stays until the end of
      // the page layout, so the columns must be laid out again.
      context.floatFragments.push(createFragment(footnote, newFootnotes[2]));
      footnoteCount = 3;
      expect(await layoutPageFloatInner(pageFloat)).toBe(false);
      expect(context.removePageFloatFragment.calls.allArgs()).toEqual([
        [ownFragment, true],
        [ownFragment, true],
      ]);
      expect(pageContext.invalidate).toHaveBeenCalledTimes(1);
    });

    it("divides a page float if only its own footnotes are on the page (Issue #2921)", async function () {
      const isDivided = async (float) => {
        await layoutPageFloatInner(float);
        return column.layoutSinglePageFloatFragment.calls.mostRecent().args[3];
      };
      const pageFloat = createFloat(null);
      expect(await isDivided(pageFloat)).toBe(true);
      context.floatFragments = [createFragment(createFloat(pageFloat))];
      expect(await isDivided(pageFloat)).toBe(true);
      context.floatFragments = [createFragment(createFloat(null))];
      expect(await isDivided(pageFloat)).toBe(false);
    });

    it("lays out the page again after new footnotes of a page float in a column (Issue #2921)", async function () {
      const pageFloat = createFloat(null);
      const footnote = createFloat(pageFloat, "page");
      let hasNewFootnote = true;
      column.layoutSinglePageFloatFragment.and.callFake(([{ float }]) => {
        const result = {
          floatArea: null,
          pageFloatFragment: createFragment(float),
          newPosition: null,
        };
        if (float === footnote || !hasNewFootnote) {
          return Task.newResult(result);
        }
        context.generatingNodePosition = {};
        return column
          .layoutPageFloatInner({ float: footnote }, null, null, null)
          .thenAsync(() => {
            expect(pageContext.invalidate).not.toHaveBeenCalled();
            context.generatingNodePosition = null;
            return Task.newResult(result);
          });
      });
      expect(await layoutPageFloatInner(pageFloat)).toBe(true);
      expect(pageContext.invalidate).toHaveBeenCalledTimes(1);

      hasNewFootnote = false;
      expect(await layoutPageFloatInner(pageFloat)).toBe(true);
      expect(pageContext.invalidate).toHaveBeenCalledTimes(1);
    });

    it("does not lay out the column again after a page float in the column of the page float itself (Issue #2921)", async function () {
      const pageFloat = createFloat(null);
      const innerFloat = createFloat(pageFloat);
      column.layoutSinglePageFloatFragment.and.returnValue(
        Task.newResult({
          floatArea: null,
          pageFloatFragment: createFragment(innerFloat),
          newPosition: null,
        }),
      );
      context.generatingNodePosition = {};
      const outerContext = context.getPageFloatLayoutContext("column");
      context.getPageFloatLayoutContext = () => outerContext;
      expect(await layoutPageFloatInner(innerFloat)).toBe(true);
      expect([...pageFloat.newFloatsInside]).toEqual([innerFloat]);

      pageFloat.newFloatsInside.clear();
      context.removeFloatDeferredToNext = () => {};
      context.getPageFloatLayoutContext = () => context;
      expect(await layoutPageFloatInner(innerFloat)).toBe(true);
      expect([...pageFloat.newFloatsInside]).toEqual([]);
    });
  });

  describe("adapt_layout.resolveHyphenateCharacter", function () {
    it("returns a value of `hyphenateCharacter` in the nodeContext.", function () {
      expect(
        adapt_layout.resolveHyphenateCharacter({
          hyphenateCharacter: "a",
          parent: { hyphenateCharacter: "b" },
        }),
      ).toEqual("a");
    });
    it("returns a value of `hyphenateCharacter` in the parent nodeContext if nodeContext's `hyphenateCharacter` is undefined.", function () {
      expect(
        adapt_layout.resolveHyphenateCharacter({
          parent: { hyphenateCharacter: "b" },
        }),
      ).toEqual("b");
    });
    it("returns a default value if `hyphenateCharacter` of nodeContext and parent nodeContext are undefined.", function () {
      expect(adapt_layout.resolveHyphenateCharacter({})).toEqual("-");
    });
  });
});

describe("selectors", function () {
  const NthFragmentMatcher = vivliostyle_matchers.NthFragmentMatcher;
  const AllMatcher = vivliostyle_matchers.AllMatcher;
  const AnyMatcher = vivliostyle_matchers.AnyMatcher;
  const MatcherBuilder = vivliostyle_matchers.MatcherBuilder;
  const mergeViewConditionalStyles = adapt_csscasc.mergeViewConditionalStyles;
  const registerFragmentIndex = adapt_layout.registerFragmentIndex;
  const clearFragmentIndices = adapt_layout.clearFragmentIndices;

  beforeEach(function () {
    clearFragmentIndices();
  });

  describe("NthFragmentMatcher", function () {
    describe("#matches", function () {
      describe("nth-fragment(2n+1)", function () {
        var matcher = new NthFragmentMatcher(100, 2, 1);
        it("matches 1", function () {
          registerFragmentIndex(100, 1);
          expect(matcher.matches()).toBe(true);
        });
        it("does not match 2", function () {
          registerFragmentIndex(100, 2);
          expect(matcher.matches()).toBe(false);
        });
        it("matches 3", function () {
          registerFragmentIndex(100, 3);
          expect(matcher.matches()).toBe(true);
        });
        it("does not match 4", function () {
          registerFragmentIndex(100, 4);
          expect(matcher.matches()).toBe(false);
        });
        it("matches 5", function () {
          registerFragmentIndex(100, 5);
          expect(matcher.matches()).toBe(true);
        });
        it("does not match 6", function () {
          registerFragmentIndex(100, 6);
          expect(matcher.matches()).toBe(false);
        });
        it("does not match 1 when nodeContext.fragmentSelectorIds does not include fragmentSelectorId", function () {
          expect(matcher.matches()).toBe(false);
        });
      });
      describe("nth-fragment(1)", function () {
        var matcher = new NthFragmentMatcher(100, 0, 1);
        it("matches 1", function () {
          registerFragmentIndex(100, 1);
          expect(matcher.matches()).toBe(true);
        });
        it("does not match 2", function () {
          registerFragmentIndex(100, 2);
          expect(matcher.matches()).toBe(false);
        });
        it("does not match 3", function () {
          registerFragmentIndex(100, 3);
          expect(matcher.matches()).toBe(false);
        });
        it("does not match 4", function () {
          registerFragmentIndex(100, 4);
          expect(matcher.matches()).toBe(false);
        });
        it("does not match 5", function () {
          registerFragmentIndex(100, 5);
          expect(matcher.matches()).toBe(false);
        });
        it("does not match 6", function () {
          registerFragmentIndex(100, 6);
          expect(matcher.matches()).toBe(false);
        });
      });
      describe("nth-fragment(4)", function () {
        var matcher = new NthFragmentMatcher(100, 0, 4);
        it("does not match 1", function () {
          registerFragmentIndex(100, 1);
          expect(matcher.matches()).toBe(false);
        });
        it("does not match 2", function () {
          registerFragmentIndex(100, 2);
          expect(matcher.matches()).toBe(false);
        });
        it("does not match 3", function () {
          registerFragmentIndex(100, 3);
          expect(matcher.matches()).toBe(false);
        });
        it("matches 4", function () {
          registerFragmentIndex(100, 4);
          expect(matcher.matches()).toBe(true);
        });
        it("does not match 5", function () {
          registerFragmentIndex(100, 5);
          expect(matcher.matches()).toBe(false);
        });
        it("does not match 6", function () {
          registerFragmentIndex(100, 6);
          expect(matcher.matches()).toBe(false);
        });
      });
      describe("nth-fragment(n)", function () {
        var matcher = new NthFragmentMatcher(100, 1, 0);
        it("matches 1", function () {
          registerFragmentIndex(100, 1);
          expect(matcher.matches()).toBe(true);
        });
        it("matches 2", function () {
          registerFragmentIndex(100, 2);
          expect(matcher.matches()).toBe(true);
        });
        it("matches 3", function () {
          registerFragmentIndex(100, 3);
          expect(matcher.matches()).toBe(true);
        });
        it("matches 4", function () {
          registerFragmentIndex(100, 4);
          expect(matcher.matches()).toBe(true);
        });
        it("matches 5", function () {
          registerFragmentIndex(100, 5);
          expect(matcher.matches()).toBe(true);
        });
        it("matches 6", function () {
          registerFragmentIndex(100, 6);
          expect(matcher.matches()).toBe(true);
        });
      });
      describe("nth-fragment(2n)", function () {
        var matcher = new NthFragmentMatcher(100, 2, 0);
        it("does not match 1", function () {
          registerFragmentIndex(100, 1);
          expect(matcher.matches()).toBe(false);
        });
        it("matches 2", function () {
          registerFragmentIndex(100, 2);
          expect(matcher.matches()).toBe(true);
        });
        it("does not match 3", function () {
          registerFragmentIndex(100, 3);
          expect(matcher.matches()).toBe(false);
        });
        it("matches 4", function () {
          registerFragmentIndex(100, 4);
          expect(matcher.matches()).toBe(true);
        });
        it("does not match 5", function () {
          registerFragmentIndex(100, 5);
          expect(matcher.matches()).toBe(false);
        });
        it("matches 6", function () {
          registerFragmentIndex(100, 6);
          expect(matcher.matches()).toBe(true);
        });
      });
    });
  });

  describe("AllMatcher", function () {
    describe("#matches", function () {
      it("matches If all matchers return true", function () {
        var matcher = new AllMatcher([
          {
            matches: function () {
              return true;
            },
          },
          {
            matches: function () {
              return true;
            },
          },
          {
            matches: function () {
              return true;
            },
          },
        ]);
        expect(matcher.matches()).toBe(true);
      });
      it("does not match if some matchers return false", function () {
        var matcher = new AllMatcher([
          {
            matches: function () {
              return true;
            },
          },
          {
            matches: function () {
              return false;
            },
          },
          {
            matches: function () {
              return true;
            },
          },
        ]);
        expect(matcher.matches()).toBe(false);
      });
    });
  });

  describe("AnyMatcher", function () {
    describe("#matches", function () {
      it("matches If some matchers return true", function () {
        var matcher = new AnyMatcher([
          {
            matches: function () {
              return false;
            },
          },
          {
            matches: function () {
              return true;
            },
          },
          {
            matches: function () {
              return false;
            },
          },
        ]);
        expect(matcher.matches()).toBe(true);
      });
      it("does not match if all matchers return false", function () {
        var matcher = new AnyMatcher([
          {
            matches: function () {
              return false;
            },
          },
          {
            matches: function () {
              return false;
            },
          },
          {
            matches: function () {
              return false;
            },
          },
        ]);
        expect(matcher.matches()).toBe(false);
      });
    });
  });

  describe("#mergeViewConditionalStyles", function () {
    it("merge styles associated with a fragment selector if the fragment selector matches a nodeContext", function () {
      var style = {
        _viewConditionalStyles: [
          {
            matcher: new NthFragmentMatcher(100, 2, 1),
            styles: {
              display: new adapt_csscasc.CascadeValue(adapt_css.ident.block, 0),
              visivility: new adapt_csscasc.CascadeValue(
                adapt_css.ident.hidden,
                0,
              ),
            },
          },
          {
            matcher: new NthFragmentMatcher(200, 2, 1),
            styles: {
              display: new adapt_csscasc.CascadeValue(
                adapt_css.ident.inline,
                1,
              ),
            },
          },
        ],
      };

      var cascMap = {};
      registerFragmentIndex(100, 3, 0);
      mergeViewConditionalStyles(cascMap, {}, style, {});
      expect(cascMap["display"].evaluate({}, "display").toString()).toBe(
        "block",
      );
      expect(cascMap["visivility"].evaluate({}, "visivility").toString()).toBe(
        "hidden",
      );

      cascMap = {};
      registerFragmentIndex(100, 2, 0);
      registerFragmentIndex(200, 5, 0);
      mergeViewConditionalStyles(cascMap, {}, style, {});
      expect(cascMap["display"].evaluate({}, "display").toString()).toBe(
        "inline",
      );
      expect(cascMap["visivility"]).toBe(undefined);

      cascMap = {};
      registerFragmentIndex(100, 3, 0);
      registerFragmentIndex(200, 3, 0);
      mergeViewConditionalStyles(cascMap, {}, style, {});
      expect(cascMap["display"].evaluate({}, "display").toString()).toBe(
        "inline",
      );
      expect(cascMap["visivility"].evaluate({}, "visivility").toString()).toBe(
        "hidden",
      );
    });

    it("do nothing if the fragment selector does not match a nodeContext", function () {
      var style = {
        _viewConditionalStyles: [
          {
            matcher: {
              matches: function () {
                return false;
              },
            },
            styles: {
              display: new adapt_csscasc.CascadeValue(adapt_css.ident.block, 0),
              visivility: new adapt_csscasc.CascadeValue(
                adapt_css.ident.hidden,
                0,
              ),
            },
          },
          {
            matcher: {
              matches: function () {
                return false;
              },
            },
            styles: {
              display: new adapt_csscasc.CascadeValue(
                adapt_css.ident.inline,
                1,
              ),
            },
          },
        ],
      };
      var cascMap = {};
      registerFragmentIndex(100, 2, 0);
      mergeViewConditionalStyles(cascMap, {}, style, {});
      expect(cascMap["visivility"]).toBe(undefined);
      expect(cascMap["display"]).toBe(undefined);
    });

    it("do nothing if styles associated with fragment selectors are not registered", function () {
      var style = {};
      var cascMap = {};
      registerFragmentIndex(100, 3, 0);
      registerFragmentIndex(200, 3, 0);
      mergeViewConditionalStyles(cascMap, {}, style, {});
      expect(cascMap["visivility"]).toBe(undefined);
      expect(cascMap["display"]).toBe(undefined);
    });
  });
});
