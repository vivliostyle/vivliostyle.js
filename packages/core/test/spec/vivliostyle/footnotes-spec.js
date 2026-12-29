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

import * as css from "../../../src/vivliostyle/css";
import * as cssCascade from "../../../src/vivliostyle/css-cascade";
import * as footnotes from "../../../src/vivliostyle/footnotes";
import * as layoutProcessor from "../../../src/vivliostyle/layout-processor";
import * as pageFloats from "../../../src/vivliostyle/page-floats";
import * as pseudoElement from "../../../src/vivliostyle/pseudo-element";
import * as types from "../../../src/vivliostyle/types";
import * as vgen from "../../../src/vivliostyle/vgen";
import * as vtree from "../../../src/vivliostyle/vtree";

describe("footnotes", function () {
  it("find the paragraph for footnote-policy: line from ::before or ::after (Issue #1367)", function () {
    const paragraph = document.createElement("p");
    paragraph.innerHTML = "<a>link</a>";
    const link = paragraph.firstChild;
    const formattingContext = new layoutProcessor.BlockFormattingContext(null);
    const linkContext = new vtree.NodeContext(link, null, 0, formattingContext);
    const after = document.createElement("span");
    pseudoElement.setPseudoName(after, "after");
    const footnoteContext = new vtree.NodeContext(
      after,
      linkContext,
      0,
      formattingContext,
    );
    footnoteContext.floatSide = "footnote";
    footnoteContext.shadowContext = { owner: link };
    const container = { element: document.createElement("div") };
    const { PAGE, REGION } = pageFloats.FloatReference;
    const context = [PAGE, REGION].reduce(
      (parent, floatReference) =>
        pageFloats.PageFloatLayoutContext.createWithContainer(
          container,
          parent,
          floatReference,
          "body",
          null,
          null,
          null,
        ),
      pageFloats.RootPageFloatLayoutContext.createRoot(),
    );
    const footnote = new footnotes.FootnoteLayoutStrategy()
      .createPageFloat(footnoteContext, context, {
        layoutContext: { isColumnFootnoteArea: () => false },
      })
      .get();
    expect(footnote.policyAnchorNode).toBe(paragraph);
  });

  describe("FootnoteLayoutStrategy#createPageFloat", function () {
    const { COLUMN, PAGE, REGION } = pageFloats.FloatReference;

    function createFootnote(columnFootnoteArea, hasOneContainer) {
      const pageContext = { hasSameContainerAs: () => hasOneContainer };
      const added = [];
      const footnote = new footnotes.FootnoteLayoutStrategy()
        .createPageFloat(
          {
            sourceNode: document.createElement("span"),
            toNodePosition: () => ({ steps: [] }),
          },
          {
            flowName: "body",
            getPageFloatLayoutContext: (floatReference) =>
              floatReference === PAGE ? pageContext : {},
            addPageFloat: (float) => added.push(float),
          },
          {
            layoutContext: { isColumnFootnoteArea: () => columnFootnoteArea },
          },
        )
        .get();
      expect(added).toEqual([footnote]);
      return footnote;
    }

    it("uses the columns only with `float-reference: column`", function () {
      expect(createFootnote(false, false).floatReference).toBe(REGION);
      expect(createFootnote(false, true).floatReference).toBe(PAGE);
      expect(createFootnote(true, false).floatReference).toBe(COLUMN);
      expect(createFootnote(true, true).floatReference).toBe(PAGE);
    });
  });

  describe("ViewFactory#isColumnFootnoteArea", function () {
    const area = (value) => ({
      "float-reference": new cssCascade.CascadeValue(css.getName(value), 0),
    });

    function createFactory(applyVarFilter = () => {}) {
      const factory = Object.create(vgen.ViewFactory.prototype);
      factory.styler = { cascade: { applyVarFilter } };
      return factory;
    }

    it("substitutes var() without changing the shared style", function () {
      const applyVarFilter = jasmine
        .createSpy("applyVarFilter")
        .and.callFake(([style]) => {
          // Custom properties of the footnote area are used, too
          expect(style["--reference"]).toBe("column");
          expect(style._pseudos).toBeUndefined();
          Object.assign(style, area("column"));
        });
      const factory = createFactory(applyVarFilter);
      const getStyle = () => ({
        ...area("var(--reference)"),
        "--reference": "column",
        _pseudos: { before: {} },
      });
      factory.footnoteStyle = getStyle();
      expect(factory.isColumnFootnoteArea()).toBe(true);
      expect(applyVarFilter).toHaveBeenCalledTimes(1);
      expect(factory.footnoteStyle).toEqual(getStyle());
    });

    it("prefers the footnote area of the page", function () {
      const factory = createFactory();
      factory.footnoteStyle = {};
      expect(factory.isColumnFootnoteArea()).toBe(false);

      factory.footnoteStyle = area("column");
      expect(factory.isColumnFootnoteArea()).toBe(true);

      factory.cascadedPageStyle = {};
      expect(factory.isColumnFootnoteArea()).toBe(true);

      factory.cascadedPageStyle = { _footnoteArea: { area: area("page") } };
      expect(factory.isColumnFootnoteArea()).toBe(false);

      factory.cascadedPageStyle = { _footnoteArea: { area: area("column") } };
      expect(factory.isColumnFootnoteArea()).toBe(true);

      // A keyword substituted from a custom property keeps its case
      factory.cascadedPageStyle = { _footnoteArea: { area: area("COLUMN") } };
      expect(factory.isColumnFootnoteArea()).toBe(true);
    });
  });

  describe("line-policy constraints after table re-layout", function () {
    var container, context, formattingContext, sourceNote, sourcePosition;

    beforeEach(function () {
      container = document.createElement("div");
      document.body.appendChild(container);
      context = pageFloats.PageFloatLayoutContext.createWithContainer(
        { element: container, vertical: false },
        pageFloats.RootPageFloatLayoutContext.createRoot(),
        pageFloats.FloatReference.PAGE,
        "body",
        null,
        null,
        null,
      );
      formattingContext = new layoutProcessor.BlockFormattingContext(null);
      sourceNote = document.createElement("span");
      var tableContext = new vtree.NodeContext(
        document.createElement("table"),
        null,
        0,
        formattingContext,
      );
      var cellContext = new vtree.NodeContext(
        document.createElement("td"),
        tableContext,
        0,
        formattingContext,
      );
      sourcePosition = new vtree.NodeContext(
        sourceNote,
        cellContext,
        0,
        formattingContext,
      ).toNodePosition();
    });

    afterEach(function () {
      container.remove();
    });

    function viewNode(top, bottom) {
      var node = document.createElement("span");
      container.appendChild(node);
      var rect = {
        left: 0,
        right: 20,
        top: top,
        bottom: bottom,
        width: 20,
        height: bottom - top,
      };
      spyOn(node, "getBoundingClientRect").and.returnValue(rect);
      spyOn(node, "getClientRects").and.returnValue([rect]);
      return node;
    }

    function registerFootnote(position) {
      var float = new footnotes.Footnote(
        position,
        pageFloats.FloatReference.PAGE,
        "body",
        css.ident.line,
        null,
        sourceNote,
      );
      context.addPageFloat(float);
      return float;
    }

    function forbidFootnote(float, anchor) {
      context.registerPageFloatAnchor(float, anchor);
      new footnotes.FootnoteLayoutStrategy().forbid(float, context);
      return context.getLayoutConstraints()[0];
    }

    function currentCall(sourceNode, parent) {
      var nodeContext = new vtree.NodeContext(
        sourceNode,
        parent,
        0,
        formattingContext,
      );
      nodeContext.floatSide = "footnote";
      nodeContext.viewNode = viewNode(20, 30);
      return nodeContext;
    }

    it("keeps a forbidden call constrained when its pseudo-column position is shorter and moves earlier", function () {
      var float = registerFootnote(sourcePosition);
      var constraint = forbidFootnote(float, viewNode(90, 100));
      var call = currentCall(sourceNote, null);

      expect(call.toNodePosition().steps.length).toBeLessThan(
        sourcePosition.steps.length,
      );
      expect(constraint.allowLayout(call)).toBe(false);
      call.after = true;
      expect(constraint.allowLayout(call)).toBe(false);
    });

    it("keeps both edges of a forbidden pseudo-element call constrained", function () {
      // Issue #747: a call in pseudo-element content is registered by its
      // host's position, which toNodePosition() substitutes only for the
      // before position.
      var host = new vtree.NodeContext(
        document.createElement("span"),
        null,
        0,
        formattingContext,
      );
      var call = currentCall(document.createElement("span"), host);
      call.shadowType = types.Vtree.ShadowType.ROOTLESS;
      call.shadowContext = { styler: { style: { _pseudos: {} } } };
      var float = registerFootnote(call.toNodePosition());
      var constraint = forbidFootnote(float, viewNode(90, 100));

      expect(constraint.allowLayout(call)).toBe(false);
      call.after = true;
      expect(constraint.allowLayout(call)).toBe(false);
      expect(call.after).toBe(true);
    });

    it("distinguishes the footnotes of ::before and ::after of an element (Issue #3055)", function () {
      var host = new vtree.NodeContext(
        document.createElement("span"),
        null,
        0,
        formattingContext,
      );
      var calls = ["before", "after"].map(function (name) {
        var element = document.createElement("span");
        element.setAttribute("data-adapt-pseudo", name);
        var call = currentCall(element, host);
        call.shadowType = types.Vtree.ShadowType.ROOTLESS;
        call.shadowContext = { styler: { style: { _pseudos: {} } } };
        return call;
      });
      var floats = calls.map(function (call) {
        return registerFootnote(call.toNodePosition());
      });
      calls.forEach(function (call, i) {
        expect(context.findPageFloatByNodePosition(call.toNodePosition())).toBe(
          floats[i],
        );
      });
      var constraint = forbidFootnote(floats[1], viewNode(90, 100));

      expect(constraint.allowLayout(calls[0])).toBe(true);
      expect(constraint.allowLayout(calls[1])).toBe(false);
      expect(constraint.allowLayout(host)).toBe(false);

      // without the page float context to look up the footnote
      constraint = new footnotes.LineFootnotePolicyLayoutConstraint(
        floats[1],
        null,
      );
      expect(constraint.allowLayout(calls[0])).toBe(true);
      expect(constraint.allowLayout(calls[1])).toBe(false);
      expect(constraint.allowLayout(host)).toBe(false);
    });

    it("allows another footnote that uses the same shadow template with a different owner", function () {
      var firstOwner = new vtree.NodeContext(
        document.createElement("a"),
        null,
        0,
        formattingContext,
      );
      var secondOwner = new vtree.NodeContext(
        document.createElement("a"),
        null,
        0,
        formattingContext,
      );
      var firstCall = currentCall(sourceNote, firstOwner);
      var secondCall = currentCall(sourceNote, secondOwner);
      var firstFloat = registerFootnote(firstCall.toNodePosition());
      registerFootnote(secondCall.toNodePosition());
      var constraint = forbidFootnote(firstFloat, viewNode(90, 100));

      expect(constraint.allowLayout(firstCall)).toBe(false);
      expect(constraint.allowLayout(secondCall)).toBe(true);
      firstCall.after = true;
      secondCall.after = true;
      expect(constraint.allowLayout(firstCall)).toBe(false);
      expect(constraint.allowLayout(secondCall)).toBe(true);
    });

    it("allows content before the call when its previous anchor has been removed", function () {
      var float = registerFootnote(sourcePosition);
      var anchor = document.createElement("span");
      container.appendChild(anchor);
      anchor.remove();
      var constraint = forbidFootnote(float, anchor);
      var preceding = new vtree.NodeContext(
        document.createElement("p"),
        null,
        0,
        formattingContext,
      );
      preceding.inline = false;
      preceding.viewNode = viewNode(40, 50);

      expect(constraint.allowLayout(preceding)).toBe(true);
      expect(constraint.allowLayout(currentCall(sourceNote, null))).toBe(false);
    });

    it("preserves geometric line constraints with a live anchor and no float context", function () {
      var constraint = new footnotes.LineFootnotePolicyLayoutConstraint(
        registerFootnote(sourcePosition),
        viewNode(90, 100),
        false,
      );
      var preceding = currentCall(document.createElement("span"), null);
      var following = currentCall(document.createElement("span"), null);
      following.viewNode = viewNode(100, 110);

      expect(constraint.allowLayout(preceding)).toBe(true);
      expect(constraint.allowLayout(following)).toBe(false);
    });

    it("does not limit the content in the cells and columns beside the call", function () {
      // Two columns with two cells in each
      container.innerHTML = [0, 1]
        .map(
          () =>
            `<div data-vivliostyle-column="true">${'<div style="display: table-cell"></div>'.repeat(2)}</div>`,
        )
        .join("");
      const boxes = [...container.querySelectorAll("div")];
      const inlineRanges = [
        [0, 100],
        [0, 50],
        [50, 100],
        [120, 220],
        [120, 170],
        [170, 220],
      ];
      const footnote = registerFootnote(sourcePosition);
      for (const writingMode of ["horizontal-tb", "vertical-rl"]) {
        const isVertical = writingMode !== "horizontal-tb";
        // The line of the call is at 90px to 100px
        const setRect = (node, [start, end], before, after) => {
          const rect = isVertical
            ? new DOMRect(-after, start, after - before, end - start)
            : new DOMRect(start, before, end - start, after - before);
          node.getBoundingClientRect = () => rect;
          node.getClientRects = () => [rect];
        };
        boxes.forEach((box, i) => setRect(box, inlineRanges[i], 0, 300));
        const createLine = (box, before, after) => {
          const node = document.createElement("span");
          boxes[box].append(node);
          setRect(node, inlineRanges[box], before, after);
          return node;
        };
        const constraint = new footnotes.LineFootnotePolicyLayoutConstraint(
          footnote,
          createLine(2, 90, 100),
          writingMode,
        );
        const isAllowed = (box, before) => {
          const line = currentCall(document.createElement("span"), null);
          line.viewNode = createLine(box, before, before + 10);
          return constraint.allowLayout(line);
        };
        const allowed = (before) =>
          boxes.map((_, box) => isAllowed(box, before));
        expect(allowed(80))
          .withContext(writingMode)
          .toEqual([true, true, true, true, true, true]);
        expect(allowed(100))
          .withContext(writingMode)
          .toEqual([false, true, false, true, true, true]);
      }
    });
  });
});
