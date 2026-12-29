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
import * as task from "../../../src/vivliostyle/task";
import * as layout from "../../../src/vivliostyle/layout";
import * as geometryUtil from "../../../src/vivliostyle/geometry-util";
import * as layoutHelper from "../../../src/vivliostyle/layout-helper";
import * as layoutUtil from "../../../src/vivliostyle/layout-util";
import * as breakPosition from "../../../src/vivliostyle/break-position";
import * as table from "../../../src/vivliostyle/table";
import * as vtree from "../../../src/vivliostyle/vtree";

describe("table", function () {
  describe("whole-table layout constraints", function () {
    var strategy, column, checkPoint, state;

    beforeEach(function () {
      var sourceTable = document.createElement("table");
      var formattingContext = new table.TableFormattingContext(
        null,
        sourceTable,
      );
      checkPoint = new vtree.NodeContext(
        document.createTextNode("Text before a forbidden footnote call"),
        null,
        0,
        formattingContext,
      );
      checkPoint.viewNode = checkPoint.sourceNode;
      column = {
        maybePeelOff: (nodeContext) => task.newResult(nodeContext),
        postLayoutBlock: jasmine.createSpy("postLayoutBlock"),
        layoutConstraint: {
          allowLayout: jasmine.createSpy("allowLayout").and.returnValue(true),
        },
      };
      strategy = new table.EntireTableLayoutStrategy(formattingContext, column);
      state = { nodeContext: checkPoint };
    });

    it("checks constraints after the rendered checkpoints have been processed", function () {
      column.postLayoutBlock.and.callFake(function () {
        column.layoutConstraint.allowLayout.and.returnValue(false);
      });
      strategy.startNonElementNode(state);
      strategy.postLayoutBlockContents(state);

      expect(strategy.violatesLayoutConstraint).toBe(true);
      expect(column.layoutConstraint.allowLayout).toHaveBeenCalled();
      expect(strategy.checkPoints.length).toBe(0);

      column.layoutConstraint.allowLayout.and.returnValue(true);
      column.postLayoutBlock.and.stub();
      strategy.startNonElementNode(state);
      strategy.postLayoutBlockContents(state);
      expect(strategy.violatesLayoutConstraint).toBe(true);
    });

    it("accepts a whole table whose rendered checkpoints satisfy the constraints", function () {
      strategy.startNonElementNode(state);
      strategy.postLayoutBlockContents(state);

      expect(column.postLayoutBlock).toHaveBeenCalled();
      expect(column.layoutConstraint.allowLayout).toHaveBeenCalled();
      expect(strategy.violatesLayoutConstraint).toBe(false);
    });
  });

  describe("captions of a divided table (Issues #2912, #2952)", function () {
    let formattingContext, page, top, bottom;

    function createPage() {
      const container = document.createElement("div");
      return new vtree.Page(container, container);
    }

    function createCaption(side) {
      const viewNode = document.createElement("caption");
      viewNode.textContent = `Caption at the ${side}`;
      return new table.TableCaptionView(viewNode, side, page);
    }

    // Lay out a fragment, and return its captions
    function layOutFragment(
      pageOfFragment = page,
      root = document.createElement("table"),
    ) {
      const processor = new table.TableLayoutProcessor();
      formattingContext.getRootViewNode = () => root;
      spyOn(processor, "addColGroups").and.callFake(() => {
        throw "end";
      });
      expect(() =>
        processor.doLayout(
          { formattingContext },
          { layoutContext: { page: pageOfFragment } },
        ),
      ).toThrow("end");
      return root.children;
    }

    const textOf = (captions) => [...captions].map((e) => e.textContent);

    beforeEach(function () {
      formattingContext = new table.TableFormattingContext(
        null,
        document.createElement("table"),
      );
      page = createPage();
      top = createCaption("top");
      bottom = createCaption("bottom");
    });

    it("are placed again when the first fragment is laid out again", function () {
      const state = formattingContext.saveState();
      // Found in the first layout of the table, after the state was saved
      formattingContext.captions = [top, bottom];
      for (let i = 0; i < 2; i++) {
        const first = layOutFragment();
        expect([...first]).toEqual([top.viewNode, bottom.viewNode]);
        const second = layOutFragment();
        expect(textOf(first)).toEqual(["Caption at the top"]);
        expect(textOf(second)).toEqual(["Caption at the bottom"]);
        formattingContext.restoreState(state);
      }
    });

    it("stay in the other fragments when a fragment is laid out again", function () {
      formattingContext.captions = [bottom];
      layOutFragment();
      const state = formattingContext.saveState();
      const layouts = [1, 2].map(() => {
        formattingContext.restoreState(state);
        return [layOutFragment(), layOutFragment()];
      });
      for (const [second, third] of layouts) {
        expect(textOf(second)).toEqual([]);
        expect(textOf(third)).toEqual(["Caption at the bottom"]);
      }
    });

    it("are not repeated if a fragment is laid out again in the same element", function () {
      formattingContext.captions = [top, bottom];
      layOutFragment();
      const state = formattingContext.saveState();
      const root = document.createElement("table");
      for (let i = 0; i < 2; i++) {
        formattingContext.restoreState(state);
        expect(textOf(layOutFragment(page, root))).toEqual([
          "Caption at the bottom",
        ]);
      }
      layOutFragment();
      expect(textOf(root.children)).toEqual([]);
    });

    it("are removed from the page if the table is continued on the next page", function () {
      formattingContext.captions = [top, bottom];
      const captions = layOutFragment();
      formattingContext.removeContentForLastFragment();
      expect(textOf(captions)).toEqual(["Caption at the top"]);
    });

    it("are registered on the page where they are displayed (Issue #2923)", function () {
      bottom.viewNode.innerHTML =
        '<a href="#x" data-vivliostyle-id="name-a">1</a><b data-vivliostyle-id="b">2</b>';
      const [a, b] = bottom.viewNode.children;
      const options = {};
      page.registerElementWithId(a, "a", true, options);
      page.registerElementWithId(a, "name-a", true, options);
      page.registerElementWithId(b, "b", false);
      formattingContext.captions = [bottom];
      layOutFragment();

      const nextPage = createPage();
      const onHyperlink = jasmine.createSpy("hyperlink");
      nextPage.addEventListener("hyperlink", onHyperlink);
      const [copy] = layOutFragment(nextPage);
      nextPage.container.appendChild(copy);
      const [copyOfA, copyOfB] = copy.children;
      expect(nextPage.getReferenceTargets("a")).toEqual([copyOfA]);
      expect(nextPage.getReferenceTargets("name-a")).toEqual([copyOfA]);
      expect(nextPage.getFirstLetterOptions(copyOfA)).toBe(options);
      expect(nextPage.elementsById["b"]).toEqual([copyOfB]);
      expect(nextPage.getReferenceTargets("b")).toEqual([]);
      copyOfA.click();
      expect(onHyperlink).toHaveBeenCalledTimes(1);
    });

    it("have the styles that are applied at the end of the page", function () {
      bottom.viewNode.innerHTML = "<b>1</b>";
      const value = css.ident.auto;
      page.delayedItems.push(
        new vtree.DelayedItem(bottom.viewNode, "top", value),
        new vtree.DelayedItem(bottom.viewNode.firstChild, "left", value),
        new vtree.DelayedItem(top.viewNode, "top", value),
      );
      formattingContext.captions = [bottom];
      layOutFragment();

      // The next column of the page
      const [copy] = layOutFragment();
      expect(
        page.delayedItems.slice(3).map(({ target, name }) => [target, name]),
      ).toEqual([
        [copy, "top"],
        [copy.firstChild, "left"],
      ]);

      // They have been applied to the caption at the end of the page.
      const nextPage = createPage();
      layOutFragment(nextPage);
      expect(nextPage.delayedItems).toEqual([]);
    });

    it("are laid out again on the next page if their text has changed", function () {
      const other = new table.TableFormattingContext(
        null,
        formattingContext.tableSourceNode,
      );
      formattingContext.captions = [top, bottom];
      other.captions = [createCaption("bottom")];
      expect(formattingContext.isSameLayoutAs(other)).toBe(true);
      other.captions[0].viewNode.textContent += " p. 2";
      expect(formattingContext.isSameLayoutAs(other)).toBe(false);
    });
  });

  it("finds the formatting contexts of the boxes that are continued", function () {
    const createContext = (chunkPositions) => ({
      getStateChunkPositions: () => chunkPositions,
    });
    const createPosition = (formattingContexts, after) =>
      new vtree.ChunkPosition({
        steps: formattingContexts.map((formattingContext) => ({
          formattingContext,
        })),
        after,
      });
    const ended = createContext([]);
    const nested = createContext([]);
    const outer = createContext([
      createPosition([ended], true),
      createPosition([nested], false),
    ]);
    const other = createContext([]);
    expect([
      ...layoutUtil.getContinuedFormattingContexts([
        createPosition([null, outer, outer, null], false),
        createPosition([other, other], true),
        createPosition([ended, null], true),
      ]),
    ]).toEqual([outer, nested, other]);
  });

  describe("Divided cells that are pseudo-elements (Issue #2937)", function () {
    const row = document.createElement("tr");
    // Created anew each time the row is laid out
    const createStep = (name, owner = row) => {
      const node = document.createElement("span");
      node.setAttribute("data-adapt-pseudo", name);
      return { node, shadowContext: { owner }, fragmentIndex: 1 };
    };
    let strategy, cell;

    beforeEach(function () {
      cell = { anchorColumnIndex: 0 };
      strategy = Object.create(table.TableLayoutStrategy.prototype);
      strategy.formattingContext = {
        cellBreakPositions: [
          { cell, cellNodePosition: { steps: [createStep("before")] } },
        ],
        getRowByIndex: () => ({ cells: [cell] }),
      };
    });

    it("are found by the row and the pseudo-element name", function () {
      const find = ({ node, shadowContext }) =>
        strategy.findBrokenCellAtSlot(0, { sourceNode: node, shadowContext });
      expect(find(createStep("before"))?.index).toBe(0);
      expect(find(createStep("after"))).toBe(null);
      expect(find(createStep("before", document.createElement("tr")))).toBe(
        null,
      );
      expect(find({ node: document.createElement("td") })).toBe(null);
    });

    it("have no element offset", function () {
      const getElementOffset = jasmine.createSpy("getElementOffset");
      strategy.column = { layoutContext: { xmldoc: { getElementOffset } } };
      strategy.registerCellFragmentIndex();
      expect(getElementOffset).not.toHaveBeenCalled();
    });
  });

  it("continues a divided row in its first unfinished cell (Issue #3067)", function () {
    const createStates = (row, cells) => {
      const formattingContext = {};
      const steps = [{ node: row, formattingContext }];
      const cellBreakPositions = cells.map(([cell, primary]) => ({
        cellNodePosition: { steps: [{ node: cell }, ...steps], after: false },
        breakChunkPosition: { primary },
      }));
      return [
        { steps, after: false },
        [formattingContext, { cellBreakPositions }],
      ];
    };
    const wrapper = { node: "wrapper" };
    const finished = { steps: [wrapper], after: true };
    const notStarted = { steps: [wrapper], after: false };
    const inText = { steps: [{ node: "text" }, wrapper], after: false };
    const [innerRow, innerState] = createStates("inner row", [
      ["td", finished],
      ["td", inText],
    ]);
    const inNestedTable = { ...innerRow, steps: [...innerRow.steps, wrapper] };
    const get = (cells) => {
      const [row, state] = createStates("row", cells);
      const states = new Map([state, innerState]);
      return [row, table.getPositionInDividedRow(row, states)];
    };

    const getNodes = (cells) => get(cells)[1].steps.map(({ node }) => node);
    expect(
      getNodes([
        ["td1", finished],
        ["td2", inText],
      ]),
    ).toEqual(["text", "wrapper", "td2", "row"]);
    expect(getNodes([["td1", inNestedTable]])).toEqual(
      "text,wrapper,td,inner row,wrapper,td1,row".split(","),
    );

    let position = get([
      ["td1", notStarted],
      ["td2", inText],
    ])[1];
    expect(position.steps[0].node).toBe("td1");
    expect(position.after).toBe(false);

    position = get([
      ["td1", finished],
      ["td2", finished],
    ])[1];
    expect(position.steps[0].node).toBe("td2");
    expect(position.after).toBe(true);

    // The break is before the row.
    let [row, result] = get([]);
    expect(result).toBe(row);
    expect(table.getPositionInDividedRow(row, null)).toBe(row);
  });

  it("skips the contents of captions in the layout of a divided table (Issue #2910)", function () {
    const formattingContext = new table.TableFormattingContext(
      null,
      document.createElement("table"),
    );
    const strategy = new table.TableLayoutStrategy(formattingContext, {
      layoutContext: {},
    });
    const root = document.createElement("table");
    const caption = root.appendChild(document.createElement("caption"));
    const nodeContext = new vtree.NodeContext(
      caption,
      null,
      0,
      formattingContext,
    );
    nodeContext.viewNode = caption;
    nodeContext.display = "table-caption";
    nodeContext.inline = false;
    const state = { nodeContext };

    strategy.startNonInlineElementNode(state);
    expect(state.nodeContext.sourceNode).toBe(caption);
    expect(state.nodeContext.after).toBe(true);
    expect(root.childNodes.length).toBe(0);
  });

  it("lays out a table that is a page float as a table (Issue #2927)", function () {
    const root = document.createElement("table");
    const caption = root.appendChild(document.createElement("caption"));
    const context = new table.TableFormattingContext(null, root);
    const column = Object.create(layout.Column.prototype);
    column.isFloat = true;
    column.layoutConstraint = { allowLayout: () => true };
    column.pageFloatLayoutContext = { isInvalidated: () => false };
    spyOn(column, "layoutFloatOrFootnote").and.returnValue(
      task.newResult(null),
    );
    const strategy = new table.EntireTableLayoutStrategy(context, column);
    const start = (element, parent, display) => {
      const nodeContext = new vtree.NodeContext(element, parent, 0, context);
      nodeContext.viewNode = element;
      nodeContext.display = display;
      nodeContext.inline = false;
      nodeContext.floatSide = "top";
      nodeContext.floatReference = "page";
      strategy.startNonInlineElementNode({
        nodeContext,
        leadingEdgeContexts: [],
      });
      return nodeContext;
    };
    const tableContext = start(root, null, "table");
    expect(column.layoutFloatOrFootnote).not.toHaveBeenCalled();

    start(caption, tableContext, "table-caption");
    expect(column.layoutFloatOrFootnote).toHaveBeenCalledTimes(1);
  });

  it("stops the first layout at a footnote for which the page is laid out again (Issue #2981)", async function () {
    const root = document.createElement("table");
    const context = new table.TableFormattingContext(null, root);
    const footnote = document.createElement("span");
    const tableContext = new vtree.NodeContext(root, null, 0, context);
    const nodeContext = new vtree.NodeContext(footnote, tableContext, 0, null);
    nodeContext.viewNode = footnote;
    nodeContext.inline = false;
    nodeContext.formattingContext = context;
    const nextInTree = jasmine.createSpy("nextInTree");
    const column = {
      layoutContext: { nextInTree },
      layoutConstraint: { allowLayout: () => true },
      asFloatNodeContext: () => nodeContext,
      layoutFloatOrFootnote: () => task.newResult(nodeContext),
      pageFloatLayoutContext: { isInvalidated: () => true },
      collectElementsOffset: () => [],
    };
    nodeContext.floatSide = "footnote";
    context.initializeRepetitiveElements = () => {};
    const result = await new Promise((resolve) => {
      task.start(() =>
        new table.TableLayoutProcessor()
          .doInitialLayout(nodeContext, column)
          .thenAsync((result) => {
            resolve(result);
            return task.newResult(true);
          }),
      );
    });
    expect(result).toBe(nodeContext);
    expect(nextInTree).not.toHaveBeenCalled();
  });

  it("stops the layout of a divided table at a row if the page is laid out again (Issue #3048)", function () {
    const root = document.createElement("table");
    const context = new table.TableFormattingContext(null, root);
    const column = {
      stopAtOverflow: true,
      pageFloatLayoutContext: { isInvalidated: () => true },
    };
    const strategy = new table.TableLayoutStrategy(context, column);
    expect(column.stopAtOverflow).toBe(false);
    const state = { nodeContext: {}, break: false };

    strategy.startTableRow(state);
    expect(state.break).toBe(true);
    expect(column.stopAtOverflow).toBe(true);
    expect(strategy.inRow).toBe(false);
  });

  it("collects the cells of a fragment in the order of the rows (Issue #3048)", function () {
    const context = new table.TableFormattingContext(null, null);
    const createFragment = () => {
      const column = {};
      return { column, pseudoColumn: { getColumn: () => column } };
    };
    const [first, second, spanning] = [0, 0, 0].map(createFragment);
    context.addCellFragment(1000, 0, first);
    // A row-spanning cell from the previous page
    context.addCellFragment(998, 1, spanning);
    context.addCellFragment(1001, 0, second);

    const rowIndices = (rowCount) =>
      context.getCellFragmentsOfRows(rowCount).map(([rowIndex]) => rowIndex);
    expect(rowIndices(Infinity)).toEqual([998, 1000, 1001]);
    expect(rowIndices(1000)).toEqual([998]);
    expect(context.findRowIndexOfColumn(spanning.column)).toBe(998);
    expect(context.findRowIndexOfColumn(second.column)).toBe(1001);
    expect(context.findRowIndexOfColumn(null)).toBeUndefined();
    expect(context.findRowIndexOfColumn({})).toBeUndefined();
  });

  describe("nested tables in the first layout of a table", function () {
    let nestedTable, strategy, state;

    function skipNestedTable(nodeContextAfter, isInvalidated = false) {
      const context = new table.TableFormattingContext(
        null,
        document.createElement("table"),
      );
      const nodeContext = new vtree.NodeContext(
        nestedTable,
        null,
        0,
        new table.TableFormattingContext(null, nestedTable),
      );
      nodeContext.viewNode = nestedTable;
      nodeContext.display = "table";
      nodeContext.inline = false;
      strategy = new table.EntireTableLayoutStrategy(context, {
        buildDeepElementView: () => task.newResult(nodeContextAfter),
        pageFloatLayoutContext: { isInvalidated: () => isInvalidated },
      });
      state = { nodeContext };
      strategy.startNonInlineElementNode(state);
      return state.nodeContext;
    }

    beforeEach(function () {
      nestedTable = document.createElement("table");
    });

    it("continue after the nested table", function () {
      const nodeContextAfter = { sourceNode: nestedTable, overflow: false };
      expect(skipNestedTable(nodeContextAfter)).toBe(nodeContextAfter);
      expect(strategy.violatesLayoutConstraint).toBe(false);
      expect(state.break).toBe(false);
    });

    it("stop the layout if the page is going to be laid out again (Issue #2981)", function () {
      skipNestedTable(null, true);
      expect(state.break).toBe(true);
    });

    it("continue after the nested table if its layout stops at a footnote (Issue #2908)", function () {
      const nodeContext = skipNestedTable(null);
      expect(nodeContext.sourceNode.localName).toBe("table");
      expect(nodeContext.viewNode).toBe(nodeContext.sourceNode);
      expect(nodeContext.after).toBe(true);
      expect(strategy.violatesLayoutConstraint).toBe(false);
    });

    it("continue after the nested table if a footnote call in it is not allowed on the page (Issue #2925)", function () {
      const call = nestedTable.appendChild(document.createElement("span"));
      const nodeContext = skipNestedTable({ sourceNode: call, overflow: true });
      expect(nodeContext.sourceNode).toBe(nestedTable);
      expect(nodeContext.after).toBe(true);
      expect(strategy.violatesLayoutConstraint).toBe(true);
    });
  });

  describe("row overflow from cell layout constraints", function () {
    var formattingContext, column, strategy, rowContext, checkPoint, cell;
    var cellFragment;

    beforeEach(function () {
      var sourceTable = document.createElement("table");
      var sourceRow = document.createElement("tr");
      var sourceCell = document.createElement("td");
      sourceTable.appendChild(sourceRow);
      sourceRow.appendChild(sourceCell);
      formattingContext = new table.TableFormattingContext(null, sourceTable);
      formattingContext.addRow(0, new table.TableRow(0, sourceRow));
      formattingContext.addCell(0, 0, sourceCell);
      cell = formattingContext.getRowByIndex(0).cells[0];
      rowContext = new vtree.NodeContext(sourceRow, null, 0, formattingContext);
      rowContext.display = "table-row";
      rowContext.inline = false;
      rowContext.after = true;
      rowContext.viewNode = sourceRow;
      checkPoint = new vtree.NodeContext(
        document.createTextNode("Cell text"),
        rowContext,
        1,
        formattingContext,
      );
      checkPoint.overflow = true;
      var layoutConstraint = {
        allowLayout: jasmine.createSpy("allowLayout").and.returnValue(false),
      };
      column = {
        stopAtOverflow: true,
        breakPositions: [],
        checkOverflowAndSaveEdge: jasmine
          .createSpy("checkOverflowAndSaveEdge")
          .and.returnValue(false),
        layoutConstraint: layoutConstraint,
        nodeContextOverflowingDueToRepetitiveElements: null,
      };
      cellFragment = {
        cellNodeContext: { viewNode: sourceCell },
        pseudoColumn: {
          getColumn: function () {
            return {
              breakPositions: [new layout.BoxBreakPosition([checkPoint], 0)],
              layoutConstraint: layoutConstraint,
            };
          },
        },
      };
      formattingContext.addCellFragment(0, 0, cellFragment);
      strategy = new table.TableLayoutStrategy(formattingContext, column);
      strategy.currentRowIndex = 0;
    });

    function finishRow() {
      var state = {
        nodeContext: rowContext,
        onStartEdges: false,
        break: false,
      };
      strategy.afterNonInlineElementNode(state).get();
      return state;
    }

    it("stops a geometrically fitting row when a cell checkpoint violates a constraint", function () {
      var state = finishRow();

      expect(column.checkOverflowAndSaveEdge).toHaveBeenCalledWith(
        rowContext,
        null,
      );
      expect(rowContext.overflow).toBe(true);
      expect(state.break).toBe(true);
      expect(column.stopAtOverflow).toBe(true);
    });

    it("keeps rendering a spanning row when checkpoint overflow is only geometric", function () {
      cell.rowSpan = 2;
      column.layoutConstraint.allowLayout.and.returnValue(true);

      var state = finishRow();

      expect(rowContext.overflow).toBe(false);
      expect(state.break).toBe(false);
      expect(column.stopAtOverflow).toBe(false);
    });

    it("can break inside a row without cells (Issue #2916)", function () {
      var emptyRow = document.createElement("tr");
      rowContext.sourceNode.parentNode.appendChild(emptyRow);
      formattingContext.addRow(1, new table.TableRow(1, emptyRow));
      rowContext = new vtree.NodeContext(emptyRow, null, 0, formattingContext);
      rowContext.display = "table-row";
      rowContext.inline = false;
      rowContext.after = true;
      rowContext.viewNode = emptyRow;
      strategy.currentRowIndex = 1;
      strategy
        .afterNonInlineElementNode({
          nodeContext: rowContext,
          onStartEdges: true,
          break: false,
        })
        .get();

      expect(column.breakPositions.length).toBe(1);
      expect(
        column.breakPositions[0] instanceof table.InsideTableRowBreakPosition,
      ).toBe(true);
      expect(column.breakPositions[0].rowIndex).toBe(1);
      expect(column.breakPositions[0].beforeNodeContext.after).toBe(false);
    });

    it("stops after a row with a forced break in a cell (Issue #2904)", function () {
      column.layoutConstraint.allowLayout.and.returnValue(true);
      cellFragment.hasForcedBreak = true;

      expect(finishRow().break).toBe(true);
      expect(rowContext.overflow).toBe(true);
      expect(column.breakPositions.at(-1).isContentOverflown).toBe(true);
    });

    it("marks the position of a forced break before a row (Issue #2904)", function () {
      const row = document.createElement("tr");
      rowContext.sourceNode.after(row);
      formattingContext.addRow(1, new table.TableRow(1, row));
      formattingContext.rows[1].breakBefore = "page";
      const nodeContext = new vtree.NodeContext(row, null, 0);
      nodeContext.viewNode = row;
      const beforeRow = { forcedBreakType: null };
      column.breakPositions.push({ forcedBreakType: null });
      column.checkOverflowAndSaveEdgeAndBreakPosition = () =>
        column.breakPositions.push(beforeRow);
      column.layoutContext = { processFragmentedBlockEdge: () => {} };
      column.pageFloatLayoutContext = { isInvalidated: () => false };
      column.lastAfterPosition = "end of the block before the table";
      const state = { nodeContext, lastAfterNodeContext: rowContext };
      strategy.startTableRow(state).get();

      expect(state.break).toBe(true);
      expect(column.pageBreakType).toBe("page");
      expect(beforeRow.forcedBreakType).toBe("page");
      expect(column.breakPositions[0].forcedBreakType).toBeNull();
      // If a footnote is deferred, the row before the break is not laid out
      // again. (Issue #2961)
      expect(column.lastAfterPosition).toBeNull();
    });

    it("continues to the last row that a cell with a forced break spans", function () {
      column.layoutConstraint.allowLayout.and.returnValue(true);
      cellFragment.hasForcedBreak = true;
      cell.rowSpan = 2;
      formattingContext.addRow(
        1,
        new table.TableRow(1, rowContext.sourceNode.cloneNode()),
      );
      rowContext.sourceNode.after(formattingContext.rows[1].sourceNode);

      expect(finishRow().break).toBe(false);
    });
  });

  describe("forced breaks (Issue #2904)", function () {
    let formattingContext, strategy, tableContext;

    function contextOf(display, parent, breaks = {}) {
      const element = document.createElement("div");
      parent?.sourceNode.appendChild(element);
      const nodeContext = new vtree.NodeContext(
        element,
        parent,
        0,
        formattingContext,
      );
      nodeContext.display = display;
      nodeContext.inline = false;
      nodeContext.viewNode = element;
      nodeContext.breakBefore = breaks.before ?? null;
      nodeContext.breakAfter = breaks.after ?? null;
      return nodeContext;
    }

    function layOut(nodeContext, contents) {
      const state = { nodeContext, leadingEdgeContexts: [] };
      nodeContext.after = false;
      strategy.startNonInlineElementNode(state);
      contents?.();
      nodeContext.after = true;
      strategy.afterNonInlineElementNode(state);
    }

    function addGroup(breaks, rows, display = "table-row-group") {
      const group = contextOf(display, tableContext, breaks);
      layOut(group, () =>
        rows.forEach((rowBreaks) =>
          layOut(contextOf("table-row", group, rowBreaks)),
        ),
      );
    }

    const breaksOfRows = () =>
      formattingContext.rows.map(({ breakBefore, breakAfter }) => [
        breakBefore,
        breakAfter,
      ]);

    beforeEach(function () {
      const sourceTable = document.createElement("div");
      formattingContext = new table.TableFormattingContext(null, sourceTable);
      formattingContext.initializeRepetitiveElements("horizontal-tb");
      tableContext = contextOf("table", null);
      tableContext.sourceNode = sourceTable;
      strategy = new table.EntireTableLayoutStrategy(formattingContext, {
        layoutConstraint: { allowLayout: () => true },
        asFloatNodeContext: () => null,
      });
    });

    it("passes the breaks of a row group to its first and last rows", function () {
      addGroup({ before: "page", after: "left" }, [{}, {}, {}]);
      addGroup({ before: "recto" }, [{}]);
      addGroup({}, [{}]);
      expect(breaksOfRows()).toEqual([
        ["page", null],
        [null, null],
        [null, "left"],
        ["recto", null],
        [null, null],
      ]);
    });

    it("combines the breaks of the row group and the row", function () {
      addGroup({ before: "avoid", after: "page" }, [
        { before: "page" },
        { after: "avoid" },
      ]);
      expect(breaksOfRows()).toEqual([
        ["page", null],
        [null, "page"],
      ]);
    });

    it("ignores the break between the header and the first row", function () {
      addGroup({}, [{}], "table-header-group");
      addGroup({ before: "page" }, [{}]);
      addGroup({ before: "page" }, [{}]);
      expect(breaksOfRows()).toEqual([
        [null, null],
        ["page", null],
      ]);
    });

    it("does not pass the break of the repeated header to a row without a group", function () {
      addGroup({ before: "page" }, [{}], "table-header-group");
      layOut(contextOf("table-row", tableContext));
      expect(breaksOfRows()).toEqual([[null, null]]);
    });

    it("passes the breaks of a header group that is not repeated", function () {
      addGroup({}, [{}], "table-header-group");
      addGroup({}, [{}]);
      addGroup({ before: "page" }, [{}], "table-header-group");
      expect(breaksOfRows()).toEqual([
        [null, null],
        ["page", null],
      ]);
    });

    /** The break in a row whose cells are broken at the forced breaks */
    function createBreakInRow(...forcedBreakTypes) {
      const cells = forcedBreakTypes.map((forcedBreakType) => ({
        cellNodeContext: {
          breakPenalty: 1,
          sourceNode: document.createElement("td"),
        },
        hasForcedBreakInside: !!forcedBreakType,
        findAcceptableBreakPosition: () => ({
          breakPosition: { forcedBreakType, getMinBreakPenalty: () => 3 },
        }),
      }));
      return new table.InsideTableRowBreakPosition(
        0,
        { breakPenalty: 1 },
        {
          getRowByIndex: () => null,
          getCellsFallingOnRow: () => cells,
          getCellFragmentOfCell: (cell) => cell,
        },
      );
    }

    it("does not avoid a forced break in a cell of the row", function () {
      expect(createBreakInRow("page", null).getMinBreakPenalty()).toBe(6);
    });

    it("does not look for a break in the cells before the row can be broken (Issue #3043)", function () {
      const breakPosition = createBreakInRow(null, null);
      const column = { breakPositions: [] };
      expect(breakPosition.getMinBreakPenalty()).toBe(2);
      expect(breakPosition.findAcceptableBreak(column, 1)).toBeNull();
      expect(breakPosition.acceptableCellBreakPositions).toBeNull();
      expect(breakPosition.getMinBreakPenalty()).toBe(2);
    });

    it("tells the column the strongest forced break in the cells", function () {
      const breakTypeInCells = (...forcedBreakTypes) => {
        const column = { pageBreakTypeInCells: null };
        createBreakInRow(...forcedBreakTypes).breakPositionChosen(column);
        return column.pageBreakTypeInCells;
      };
      expect(breakTypeInCells(null, null)).toBeNull();
      expect(breakTypeInCells(null, "column")).toBe("column");
      expect(breakTypeInCells("page", "column", null)).toBe("page");
      expect(breakTypeInCells("column", "recto")).toBe("recto");
    });

    it("passes the break after the last row to the table", function () {
      addGroup({}, [{ after: "page" }]);
      addGroup({ after: "left" }, [{}]);
      formattingContext.propagateBreakAfter(tableContext);
      expect(tableContext.breakAfter).toBe("left");
    });

    it("does not pass the break before the footer to the table", function () {
      addGroup({ after: "page" }, [{}]);
      addGroup({}, [{}], "table-footer-group");
      formattingContext.propagateBreakAfter(tableContext);
      expect(tableContext.breakAfter).toBeNull();
    });
  });

  describe("column widths of a table laid out again (Issue #2346)", function () {
    var sourceTable;

    beforeEach(function () {
      sourceTable = document.createElement("table");
    });

    function createFormattingContext(colWidths) {
      var formattingContext = new table.TableFormattingContext(
        null,
        sourceTable,
      );
      formattingContext.colWidths = colWidths;
      return formattingContext;
    }

    function createChunkPositionInTable(formattingContext) {
      var nodePosition = vtree.newNodePositionFromNode(sourceTable);
      nodePosition.steps[0].formattingContext = formattingContext;
      return new vtree.ChunkPosition(nodePosition);
    }

    function createPositionInTable(formattingContext) {
      return createPosition(createChunkPositionInTable(formattingContext));
    }

    function createPosition(chunkPosition) {
      var flowPosition = new vtree.FlowPosition();
      flowPosition.positions.push(
        new vtree.FlowChunkPosition(
          chunkPosition,
          new vtree.FlowChunk(
            "body",
            sourceTable,
            0,
            0,
            0,
            false,
            false,
            true,
            null,
          ),
        ),
      );
      var layoutPosition = new vtree.LayoutPosition();
      layoutPosition.flowPositions.body = flowPosition;
      return layoutPosition;
    }

    it("compares the column widths of the formatting contexts of the same table", function () {
      var formattingContext = createFormattingContext([46, 43]);
      expect(
        formattingContext.isSameLayoutAs(createFormattingContext([46, 43])),
      ).toBe(true);
      expect(
        formattingContext.isSameLayoutAs(createFormattingContext([46, 48])),
      ).toBe(false);
      expect(
        formattingContext.isSameLayoutAs(createFormattingContext(null)),
      ).toBe(true);
    });

    it("finds a position in a table laid out with other column widths", function () {
      var formattingContext = createFormattingContext([46, 43]);
      var position = createPositionInTable(formattingContext);
      expect(
        position.hasSameFormattingContextLayouts(
          createPositionInTable(formattingContext),
        ),
      ).toBe(true);
      expect(
        position.hasSameFormattingContextLayouts(
          createPositionInTable(createFormattingContext([46, 43])),
        ),
      ).toBe(true);
      expect(
        position.hasSameFormattingContextLayouts(
          createPositionInTable(createFormattingContext([46, 48])),
        ),
      ).toBe(false);
    });

    it("finds a nested table in a broken cell laid out with other column widths", function () {
      // The outer table has the same column widths; the nested table broken
      // in its broken cell is held by the state saved at each position.
      var outer = createFormattingContext([302]);
      function createPosition(innerColWidths) {
        var position = createPositionInTable(outer);
        var cellBreakPositions = [
          {
            breakChunkPosition: createChunkPositionInTable(
              createFormattingContext(innerColWidths),
            ),
          },
        ];
        position.formattingContextStates = new Map([
          [outer, { cellBreakPositions }],
        ]);
        return position;
      }
      // The current state of the outer table, e.g. of a later page, has
      // other widths and must not be compared.
      outer.cellBreakPositions = [
        {
          breakChunkPosition: createChunkPositionInTable(
            createFormattingContext([46, 99]),
          ),
        },
      ];
      var position = createPosition([46, 43]);
      expect(
        position.hasSameFormattingContextLayouts(createPosition([46, 43])),
      ).toBe(true);
      expect(
        position.hasSameFormattingContextLayouts(createPosition([46, 48])),
      ).toBe(false);
    });

    it("finds a position in a table whose broken cells are broken at other positions (Issue #2354)", function () {
      // The next page starts at the same row, but continues its cells from
      // the break positions held by the state saved at each position.
      var formattingContext = createFormattingContext([46, 43]);
      var cellContent = document.createElement("div");
      cellContent.textContent = "Mollit velit incididunt aliqua commodo";
      function createPosition(offsetInNode) {
        var position = createPositionInTable(formattingContext);
        var nodePosition = vtree.newNodePositionFromNode(
          cellContent.firstChild,
        );
        nodePosition.offsetInNode = offsetInNode;
        position.formattingContextStates = new Map([
          [
            formattingContext,
            {
              cellBreakPositions: [
                { breakChunkPosition: new vtree.ChunkPosition(nodePosition) },
              ],
            },
          ],
        ]);
        return position;
      }
      var position = createPosition(24);
      expect(position.hasSameFormattingContextLayouts(createPosition(24))).toBe(
        true,
      );
      expect(position.hasSameFormattingContextLayouts(createPosition(0))).toBe(
        false,
      );
    });

    it("reads the state of each pair of formatting contexts once, also when steps share them", function () {
      // Each table is broken in a broken cell of the next one, and the steps
      // of the table, its row group and its row share its formatting context.
      function createNestedTables(depth) {
        var contexts = [];
        var chunkPosition = null;
        for (var i = 0; i < depth; i++) {
          var formattingContext = createFormattingContext([46, 43]);
          if (chunkPosition) {
            formattingContext.cellBreakPositions = [
              { breakChunkPosition: chunkPosition },
            ];
          }
          chunkPosition = createChunkPositionInTable(formattingContext);
          var step = chunkPosition.primary.steps[0];
          chunkPosition.primary.steps.push(
            Object.assign({}, step),
            Object.assign({}, step),
          );
          spyOn(formattingContext, "getStateChunkPositions").and.callThrough();
          contexts.push(formattingContext);
        }
        return { position: createPosition(chunkPosition), contexts: contexts };
      }
      var tables = createNestedTables(8);
      var otherTables = createNestedTables(8);
      expect(
        tables.position.hasSameFormattingContextLayouts(otherTables.position),
      ).toBe(true);
      tables.contexts.forEach(function (formattingContext) {
        expect(formattingContext.getStateChunkPositions).toHaveBeenCalledTimes(
          1,
        );
      });
    });
  });

  it("does not regard the boxes that exclude a page float as content before the table (Issue #2963)", function () {
    const element = document.createElement("div");
    const tableElement = document.createElement("table");
    element.append(tableElement);
    const column = Object.assign(Object.create(layout.Column.prototype), {
      element,
      viewDocument: document,
      clientLayout: { pixelRatio: 1 },
      floatSpacers: [],
      vertical: false,
      rtl: false,
      width: 260,
      height: 200,
      startEdge: 0,
      endEdge: 260,
      beforeEdge: 0,
      afterEdge: 200,
      footnoteEdge: 200,
      // A page float at the top of the page, and the area below it
      exclusionBands: [
        new geometryUtil.Band(0, 60, 260, 260),
        new geometryUtil.Band(60, 200, 0, 260),
      ],
      adjustColumnBlockSizeForBlockEndFloats: () => {},
    });
    column.createFloats();
    expect(tableElement.previousSibling).not.toBeNull();

    const processor = new table.TableLayoutProcessor();
    expect(processor.hasInFlowContentBefore(tableElement, column)).toBe(false);
    tableElement.before(document.createElement("p"));
    expect(processor.hasInFlowContentBefore(tableElement, column)).toBe(true);
  });

  it("finds the anonymous rows of row groups, which have the same source node (Issue #2936)", function () {
    const formattingContext = new table.TableFormattingContext(null, null);
    const sourceNode = document.createElement("div");
    const contexts = [1, 2].map(() => ({
      sourceNode,
      shadowContext: { owner: document.createElement("div") },
    }));
    contexts.forEach(({ shadowContext }, i) => {
      formattingContext.addRow(
        i,
        new table.TableRow(i, sourceNode, shadowContext.owner),
      );
    });
    expect(
      contexts.map((context) => formattingContext.findRowIndex(context)),
    ).toEqual([0, 1]);
    expect(
      formattingContext.findRowIndex({ sourceNode, shadowContext: null }),
    ).toBe(-1);
  });

  it("ends row-spanning cells at the end of their row group (Issue #2886)", function () {
    const context = new table.TableFormattingContext(
      null,
      document.createElement("table"),
    );
    const cell = (rowSpan) => {
      const td = document.createElement("td");
      td.rowSpan = rowSpan;
      return td;
    };
    context.addCell(0, 0, cell(3));
    context.addCell(0, 1, cell(1));
    context.addCell(1, 0, cell(1));
    context.clipRowSpans(1);
    expect(context.getRowSpanningCellsOverflowingTheRow(1)).toEqual([]);
    expect(context.getRowByIndex(0).cells[0].rowSpan).toBe(2);

    context.addCell(2, 0, cell(1));
    context.addCell(2, 1, cell(1));
    expect(
      context.getCellsFallingOnRow(2).map((c) => c.anchorColumnIndex),
    ).toEqual([0, 1]);
  });

  it("continues cells with rowspan=0 to the end of their row group (Issue #2928)", function () {
    const context = new table.TableFormattingContext(
      null,
      document.createElement("table"),
    );
    const td = document.createElement("td");
    td.rowSpan = 0;
    context.addCell(0, 0, td);
    for (const rowIndex of [1, 2]) {
      context.addCell(rowIndex, 0, document.createElement("td"));
    }
    expect(context.getRowByIndex(2).cells[0].anchorColumnIndex).toBe(1);
    context.clipRowSpans(2);
    expect(context.getRowByIndex(0).cells[0].rowSpan).toBe(3);
  });

  it("keeps a row-spanning cell in all its rows if another cell overlaps it", function () {
    const context = new table.TableFormattingContext(
      null,
      document.createElement("table"),
    );
    const addCell = (rowIndex, columnIndex, attributes) =>
      context.addCell(
        rowIndex,
        columnIndex,
        Object.assign(document.createElement("td"), attributes),
      );
    const getCells = (rowIndex) =>
      context
        .getCellsFallingOnRow(rowIndex)
        .map((cell) => [cell.rowIndex, cell.anchorColumnIndex]);
    addCell(0, 0, {});
    addCell(0, 1, { rowSpan: 3 });
    addCell(1, 0, { colSpan: 3, rowSpan: 3 });
    addCell(2, 0, {});
    addCell(3, 0, {});
    expect(getCells(0)).toEqual([
      [0, 0],
      [0, 1],
    ]);
    expect(getCells(1)).toEqual([
      [1, 0],
      [0, 1],
    ]);
    expect(getCells(2)).toEqual([
      [1, 0],
      [0, 1],
      [2, 3],
    ]);
    // The overlapping cell keeps its columns after the end of the other one.
    expect(getCells(3)).toEqual([
      [1, 0],
      [3, 3],
    ]);
  });

  it("counts the columns after overlapping cells", function () {
    const context = new table.TableFormattingContext(
      null,
      document.createElement("table"),
    );
    const strategy = new table.EntireTableLayoutStrategy(context, null);
    const rows = [
      [{}, { rowSpan: 4 }],
      [{ colSpan: 3, rowSpan: 2 }],
      [],
      [{}, {}, { colSpan: 2 }],
    ];
    rows.forEach((cells, rowIndex) => {
      cells.forEach((attributes, columnIndex) => {
        const viewNode = Object.assign(
          document.createElement("td"),
          attributes,
        );
        strategy.countColumns({ viewNode });
        context.addCell(rowIndex, columnIndex, viewNode);
      });
      strategy.endColumnsOfRow();
    });
    expect(
      context.getRowByIndex(3).cells.map((cell) => cell.anchorColumnIndex),
    ).toEqual([0, 2, 3]);
    expect(context.columnCount).toBe(5);
  });

  it("measures the columns of a table whose last row is spanned past its end (Issue #2928)", function () {
    const root = document.body.appendChild(document.createElement("table"));
    root.style.borderSpacing = "0";
    root.innerHTML = `<tr><td rowspan="0" style="padding: 0; width: 30px"></td>
      <td style="padding: 0; width: 50px"></td></tr><tr><td></td></tr>`;
    const context = new table.TableFormattingContext(null, root);
    context.writingMode = "horizontal-tb";
    context.columnCount = 2;
    context.lastRowViewNode = root.rows[1];
    new table.TableLayoutProcessor().normalizeColGroups(context, root, {
      clientLayout: {
        getElementClientRect: (element) => element.getBoundingClientRect(),
        getElementComputedStyle: (element) => getComputedStyle(element),
        pixelRatio: 1,
      },
    });
    root.remove();
    expect(context.colWidths).toEqual([30, 50]);
    expect(root.rows.length).toBe(2);
    expect(root.tBodies.length).toBe(1);
  });

  it("counts the headers of nested tables in all cells above a row (Issue #2919)", function () {
    const context = new table.TableFormattingContext(
      null,
      document.createElement("table"),
    );
    const addCell = (rowIndex, columnIndex, rowSpan, headerHeight) => {
      const td = document.createElement("td");
      td.rowSpan = rowSpan;
      context.addCell(rowIndex, columnIndex, td);
      const offset = {
        calculateOffset: () => headerHeight,
        calculateMinimumOffset: () => 0,
      };
      const constraint = {
        flagmentLayoutConstraintType: "RepetitiveElementsOwner",
        getRepetitiveElements: () => offset,
      };
      const column = {
        fragmentLayoutConstraints: headerHeight ? [constraint] : [],
      };
      context.addCellFragment(rowIndex, columnIndex, {
        pseudoColumn: { getColumn: () => column },
      });
    };
    addCell(0, 0, 1, 0);
    addCell(0, 1, 1, 20);
    addCell(0, 2, 1, 30);
    addCell(0, 3, 2, 50);
    addCell(1, 0, 1, 0);
    addCell(2, 0, 1, 20);
    addCell(3, 0, 1, 0);
    addCell(3, 1, 1, 30);
    addCell(4, 0, 2, 10);

    const calculateOffset = (rowCount) =>
      breakPosition.calculateOffset(
        null,
        context.collectElementsOffsetOfRows(rowCount),
      ).current;
    expect(calculateOffset(0)).toBe(0);
    // The cell that spans the second row is beside it.
    expect(calculateOffset(1)).toBe(30);
    expect(calculateOffset(2)).toBe(50);
    // The rows after it are higher because of cells in different columns.
    expect(calculateOffset(3)).toBe(70);
    expect(calculateOffset(4)).toBe(100);
    // After the table, also with a rowspan larger than the number of the rows
    expect(calculateOffset()).toBe(110);
  });

  describe("displayTableHeadersAndFootersAsRowGroups", function () {
    var container;

    beforeEach(function () {
      container = document.createElement("div");
      document.body.appendChild(container);
    });

    afterEach(function () {
      container.remove();
    });

    function createTable(parent, childNames) {
      var tableElement = document.createElement("table");
      childNames.forEach(function (name) {
        var child = document.createElement(name);
        if (name === "thead" || name === "tbody" || name === "tfoot") {
          var row = child.appendChild(document.createElement("tr"));
          row.appendChild(document.createElement("td")).textContent = name;
        }
        tableElement.appendChild(child);
      });
      parent.appendChild(tableElement);
      return tableElement;
    }

    function inlineDisplays(tableElement) {
      return Array.from(tableElement.children).map(function (child) {
        return child.localName + ":" + child.style.display;
      });
    }

    it("displays the header and footer groups of a table in a non-root multi-column element as row groups", function () {
      var multiColumn = container.appendChild(document.createElement("div"));
      multiColumn.style.columnCount = "2";
      var tableElement = createTable(
        multiColumn.appendChild(document.createElement("div")),
        ["caption", "colgroup", "thead", "tbody", "tfoot"],
      );
      layoutHelper.displayTableHeadersAndFootersAsRowGroups(tableElement);
      expect(inlineDisplays(tableElement)).toEqual([
        "caption:",
        "colgroup:",
        "thead:table-row-group",
        "tbody:",
        "tfoot:table-row-group",
      ]);
    });

    it("does not change tables outside non-root multi-column elements", function () {
      var tableElement = createTable(container, ["thead", "tbody", "tfoot"]);
      layoutHelper.displayTableHeadersAndFootersAsRowGroups(tableElement);
      expect(inlineDisplays(tableElement)).toEqual([
        "thead:",
        "tbody:",
        "tfoot:",
      ]);

      var rootColumn = container.appendChild(document.createElement("div"));
      rootColumn.setAttribute("data-vivliostyle-column", "true");
      rootColumn.style.columnCount = "2";
      tableElement = createTable(rootColumn, ["thead", "tbody", "tfoot"]);
      layoutHelper.displayTableHeadersAndFootersAsRowGroups(tableElement);
      expect(inlineDisplays(tableElement)).toEqual([
        "thead:",
        "tbody:",
        "tfoot:",
      ]);
    });

    it("does not change a header or footer group that a row group would display elsewhere", function () {
      var multiColumn = container.appendChild(document.createElement("div"));
      multiColumn.style.columnWidth = "10em";
      var tableElement = createTable(multiColumn, ["tfoot", "tbody", "thead"]);
      layoutHelper.displayTableHeadersAndFootersAsRowGroups(tableElement);
      expect(inlineDisplays(tableElement)).toEqual([
        "tfoot:",
        "tbody:",
        "thead:",
      ]);
    });

    it("does not change a header group that a caption displayed as a row group precedes", function () {
      var multiColumn = container.appendChild(document.createElement("div"));
      multiColumn.style.columnCount = "2";
      var tableElement = createTable(multiColumn, [
        "caption",
        "thead",
        "tbody",
      ]);
      tableElement.firstElementChild.style.display = "table-row-group";
      layoutHelper.displayTableHeadersAndFootersAsRowGroups(tableElement);
      expect(inlineDisplays(tableElement)).toEqual([
        "caption:table-row-group",
        "thead:",
        "tbody:",
      ]);
    });

    it("does not change a header or footer group when another group of the same kind would take its place", function () {
      var multiColumn = container.appendChild(document.createElement("div"));
      multiColumn.style.columnCount = "2";
      var tableElement = createTable(multiColumn, [
        "thead",
        "tbody",
        "tbody",
        "tfoot",
      ]);
      tableElement.children[1].style.display = "table-header-group";
      tableElement.children[2].style.display = "table-footer-group";
      layoutHelper.displayTableHeadersAndFootersAsRowGroups(tableElement);
      expect(inlineDisplays(tableElement)).toEqual([
        "thead:",
        "tbody:table-header-group",
        "tbody:table-footer-group",
        "tfoot:",
      ]);
    });

    it("does not change tables with text directly in them or with a child of display: contents", function () {
      var multiColumn = container.appendChild(document.createElement("div"));
      multiColumn.style.columnCount = "2";
      var tableElement = createTable(multiColumn, ["thead", "tbody"]);
      tableElement.insertBefore(
        document.createTextNode("Text"),
        tableElement.firstChild,
      );
      layoutHelper.displayTableHeadersAndFootersAsRowGroups(tableElement);
      expect(inlineDisplays(tableElement)).toEqual(["thead:", "tbody:"]);

      tableElement = createTable(multiColumn, ["thead", "tbody"]);
      tableElement.lastElementChild.style.display = "contents";
      layoutHelper.displayTableHeadersAndFootersAsRowGroups(tableElement);
      expect(inlineDisplays(tableElement)).toEqual([
        "thead:",
        "tbody:contents",
      ]);
    });

    it("does not change groups in an element of display: contents", function () {
      var multiColumn = container.appendChild(document.createElement("div"));
      multiColumn.style.columnCount = "2";
      var tableElement = createTable(multiColumn, ["tbody"]);
      var wrapper = tableElement.appendChild(document.createElement("div"));
      wrapper.style.display = "contents";
      var thead = wrapper.appendChild(document.createElement("thead"));
      thead
        .appendChild(document.createElement("tr"))
        .appendChild(document.createElement("td"));
      layoutHelper.displayTableHeadersAndFootersAsRowGroups(container);
      expect(thead.style.display).toBe("");
    });

    it("changes the tables nested in the table", function () {
      var tableElement = createTable(container, ["thead", "tbody"]);
      var cell = tableElement.querySelector("tbody td");
      var multiColumn = cell.appendChild(document.createElement("div"));
      multiColumn.style.columnCount = "2";
      var nestedTable = createTable(multiColumn, ["thead", "tbody", "tfoot"]);
      layoutHelper.displayTableHeadersAndFootersAsRowGroups(tableElement);
      expect(inlineDisplays(tableElement)).toEqual(["thead:", "tbody:"]);
      expect(inlineDisplays(nestedTable)).toEqual([
        "thead:table-row-group",
        "tbody:",
        "tfoot:table-row-group",
      ]);
    });
  });

  describe("InsideTableRowBreakPosition#findAcceptableBreak", function () {
    function isRowBroken(breakPosition, isStart, formattingContext) {
      const rowContext = { breakPenalty: 0 };
      const cell = {
        findAcceptableBreakPosition: () => ({
          breakPosition,
          nodeContext: { overflow: false },
        }),
        pseudoColumn: {
          isStartNodeContext: () => isStart,
          isLastAfterNodeContext: () => false,
        },
      };
      const rowBreakPosition = new table.InsideTableRowBreakPosition(
        0,
        rowContext,
        {
          getCellsFallingOnRow: () => [cell],
          getCellFragmentOfCell: (c) => c,
          getRowByIndex: () => ({ cells: [cell] }),
          ...formattingContext,
        },
      );
      const column = { breakPositions: [rowBreakPosition] };
      return rowBreakPosition.findAcceptableBreak(column, 0) === rowContext;
    }

    it("breaks the row only if there is a break inside a cell", function () {
      expect(isRowBroken({}, false)).toBe(true);
      expect(isRowBroken({}, true)).toBe(false);
    });

    it("breaks the row if a row of a nested table at the start of the cell is broken (Issue #2906)", function () {
      const nested = new table.InsideTableRowBreakPosition(0, {}, {});
      expect(isRowBroken(nested, true)).toBe(true);
    });

    it("does not break a row without cells if cells before it continue (Issue #2947)", function () {
      for (const unfinished of [true, false]) {
        const hasUnfinishedCells = () => unfinished;
        const getRowByIndex = () => ({ cells: [] });
        expect(isRowBroken({}, false, { hasUnfinishedCells })).toBe(true);
        expect(
          isRowBroken({}, false, { hasUnfinishedCells, getRowByIndex }),
        ).toBe(!unfinished);
      }
    });
  });

  describe("TableFormattingContext#hasUnfinishedCells", function () {
    // Row 0: a cell with rowspan=3 and a cell; rows 1 and 2: no cells
    let formattingContext, cellEnd;
    beforeEach(function () {
      const root = document.createElement("table");
      formattingContext = new table.TableFormattingContext(null, root);
      for (let i = 0; i < 3; i++) {
        const row = root.appendChild(document.createElement("tr"));
        formattingContext.addRow(i, new table.TableRow(i, row));
      }
      cellEnd = { isLast: true, overflow: false };
      const spanningCellEnd = { isLast: false, overflow: false };
      [spanningCellEnd, cellEnd].forEach((end, columnIndex) => {
        const cell = document.createElement("td");
        cell.rowSpan = end === cellEnd ? 1 : 3;
        formattingContext.addCell(0, columnIndex, cell);
        formattingContext.addCellFragment(0, columnIndex, {
          findAcceptableBreakPosition: () => ({ nodeContext: end }),
          pseudoColumn: { isLastAfterNodeContext: ({ isLast }) => isLast },
        });
      });
    });

    it("looks at the cells of the rows before rows without cells (Issue #2947)", function () {
      for (const isLast of [true, false]) {
        cellEnd.isLast = isLast;
        expect(formattingContext.hasUnfinishedCells(0)).toBe(!isLast);
        expect(formattingContext.hasUnfinishedCells(1)).toBe(!isLast);
      }
      // The cell with rowspan ends in the last row.
      cellEnd.isLast = true;
      expect(formattingContext.hasUnfinishedCells(2)).toBe(true);
    });

    it("can treat cells with all their content out of the column as unfinished (Issue #2947)", function () {
      cellEnd.overflow = true;
      expect(formattingContext.hasUnfinishedCells(1)).toBe(false);
      expect(formattingContext.hasUnfinishedCells(1, false)).toBe(true);
    });
  });

  describe("TableLayoutStrategy#layoutCell", function () {
    let cellElement, nodeContext, formattingContext, strategy, cell, column;
    beforeEach(function () {
      cellElement = document.createElement("td");
      nodeContext = new vtree.NodeContext(cellElement, null, 0);
      nodeContext.viewNode = cellElement;
      formattingContext = new table.TableFormattingContext(
        null,
        document.createElement("table"),
      );
      column = {
        breakPositions: [],
        calculateClonedPaddingBorder: () => 0,
        layoutContext: { clone: () => ({}) },
      };
      strategy = new table.TableLayoutStrategy(formattingContext, column);
      formattingContext.addRow(0, new table.TableRow(0, null));
      formattingContext.addCell(0, 0, cellElement);
      cell = formattingContext.getRowByIndex(0).cells[0];
    });

    it("restores the alignment of the cell (Issue #2949)", function () {
      spyOn(layout.PseudoColumn.prototype, "layout").and.callFake(() => {
        cellElement.style.verticalAlign = "top"; // by layoutPageFloat()
        return task.newResult(null);
      });
      for (const value of ["middle", ""]) {
        cellElement.style.verticalAlign = value;
        strategy
          .layoutCell(cell, nodeContext, { primary: { steps: [] } }, null)
          .get();
        expect(cellElement.style.verticalAlign).toBe(value);
      }
    });

    it("records a forced break in a nested table (Issue #3043)", function () {
      const layoutResult = task.newResult(null);
      spyOn(layout.PseudoColumn.prototype, "layout").and.returnValue(
        layoutResult,
      );
      for (const hasForcedBreakInside of [true, false]) {
        column.breakPositions = [
          new table.InsideTableRowBreakPosition(
            0,
            {},
            {
              getCellsFallingOnRow: () => [{ hasForcedBreakInside }],
              getCellFragmentOfCell: (c) => c,
            },
          ),
        ];
        strategy
          .layoutCell(cell, nodeContext, { primary: { steps: [] } }, null)
          .get();
        const cellFragment = formattingContext.getCellFragmentOfCell(cell);
        expect(cellFragment.hasForcedBreak).toBe(false);
        expect(cellFragment.hasForcedBreakInside).toBe(hasForcedBreakInside);
      }
    });
  });

  describe("isAfterTable (Issue #2368)", function () {
    var container, wrapper, sourceTable, sourceRow, following, host, afterHost;

    beforeEach(function () {
      // <div>
      //   <div class="wrapper"><table><tr/></table></div>
      //   <p class="following"/>
      //   <div class="host"/>
      //   <p class="after-host"/>
      // </div>
      container = document.createElement("div");
      wrapper = container.appendChild(document.createElement("div"));
      sourceTable = wrapper.appendChild(document.createElement("table"));
      sourceRow = sourceTable.appendChild(document.createElement("tr"));
      following = container.appendChild(document.createElement("p"));
      host = container.appendChild(document.createElement("div"));
      afterHost = container.appendChild(document.createElement("p"));
    });

    function nodeContextOf(sourceNode, shadowContext, after) {
      var nodeContext = new vtree.NodeContext(sourceNode, null, 0, null);
      nodeContext.shadowContext = shadowContext;
      nodeContext.after = !!after;
      return nodeContext;
    }

    function shadowOf(owner, parentShadow) {
      return new vtree.ShadowContext(
        owner,
        owner,
        null,
        parentShadow,
        null,
        vtree.ShadowType.ROOTLESS,
        null,
      );
    }

    function pseudoElementOf(owner, parentShadow) {
      var pseudoElement = document.implementation
        .createHTMLDocument("")
        .createElement("span");
      return nodeContextOf(pseudoElement, shadowOf(owner, parentShadow));
    }

    function isAfterTable(nodeContext, tableShadow) {
      return table.isAfterTable(
        nodeContext,
        nodeContextOf(sourceTable, tableShadow || null),
        sourceTable,
      );
    }

    it("is true at the end of the table and of an element that contains it", function () {
      expect(isAfterTable(nodeContextOf(sourceTable, null, true))).toBe(true);
      expect(isAfterTable(nodeContextOf(wrapper, null, true))).toBe(true);
    });

    it("is false at the start of the table and of an element that contains it", function () {
      expect(isAfterTable(nodeContextOf(sourceTable, null, false))).toBe(false);
      expect(isAfterTable(nodeContextOf(wrapper, null, false))).toBe(false);
    });

    it("is false inside the table and true in the content that follows it", function () {
      expect(isAfterTable(nodeContextOf(sourceRow, null, true))).toBe(false);
      expect(isAfterTable(nodeContextOf(following, null, false))).toBe(true);
    });

    describe("with the table in the container of the contents of a cell (Issue #2906)", function () {
      var cellContainer;

      beforeEach(function () {
        cellContainer = document.createElement("div");
      });

      function isAfterTableInCell(position, tableShadow) {
        var tableContext = nodeContextOf(sourceTable, tableShadow);
        tableContext.parent = nodeContextOf(wrapper, tableShadow);
        tableContext.parent.parent = nodeContextOf(
          cellContainer,
          shadowOf(container, tableShadow),
        );
        return table.isAfterTable(position, tableContext, sourceTable);
      }

      it("is true at the end of the container", function () {
        var isAfter = (owner, after) =>
          isAfterTableInCell(
            nodeContextOf(cellContainer, shadowOf(owner, null), after),
            null,
          );
        expect(isAfter(container, true)).toBe(true);
        expect(isAfter(container, false)).toBe(false);
        // The container of another cell, which has the same source node
        expect(isAfter(sourceRow, true)).toBe(false);
      });

      it("is false at the end of the container in another copy of included content", function () {
        var isAfter = (includeHost) =>
          isAfterTableInCell(
            nodeContextOf(
              cellContainer,
              shadowOf(container, shadowOf(includeHost, null)),
              true,
            ),
            shadowOf(host, null),
          );
        expect(isAfter(host)).toBe(true);
        expect(isAfter(afterHost)).toBe(false);
      });
    });

    it("counts a position in a pseudo-element by the element that owns it", function () {
      expect(isAfterTable(pseudoElementOf(sourceTable, null))).toBe(false);
      expect(isAfterTable(pseudoElementOf(sourceRow, null))).toBe(false);
      expect(isAfterTable(pseudoElementOf(wrapper, null))).toBe(false);
      expect(isAfterTable(pseudoElementOf(following, null))).toBe(true);
    });

    describe("with the table in included content whose source precedes its host", function () {
      var includeShadow;

      beforeEach(function () {
        includeShadow = shadowOf(host, null);
      });

      it("compares positions in the shadow tree of the table", function () {
        expect(
          isAfterTable(nodeContextOf(sourceRow, includeShadow), includeShadow),
        ).toBe(false);
        expect(
          isAfterTable(
            nodeContextOf(sourceTable, includeShadow, true),
            includeShadow,
          ),
        ).toBe(true);
        expect(
          isAfterTable(nodeContextOf(following, includeShadow), includeShadow),
        ).toBe(true);
      });

      it("counts a position in a pseudo-element in the shadow tree by the element that owns it", function () {
        expect(
          isAfterTable(
            pseudoElementOf(sourceRow, includeShadow),
            includeShadow,
          ),
        ).toBe(false);
        expect(
          isAfterTable(
            pseudoElementOf(following, includeShadow),
            includeShadow,
          ),
        ).toBe(true);
      });

      it("is false outside the shadow tree of the table", function () {
        expect(
          isAfterTable(nodeContextOf(afterHost, null), includeShadow),
        ).toBe(false);
        expect(
          isAfterTable(nodeContextOf(host, null, true), includeShadow),
        ).toBe(false);
      });
    });
  });
});
