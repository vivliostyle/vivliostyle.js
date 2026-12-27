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

import * as task from "../../../src/vivliostyle/task";
import * as layout from "../../../src/vivliostyle/layout";
import * as layoutHelper from "../../../src/vivliostyle/layout-helper";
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

  describe("captions in the state of a table (Issue #2912)", function () {
    let formattingContext, caption;

    beforeEach(function () {
      formattingContext = new table.TableFormattingContext(
        null,
        document.createElement("table"),
      );
      const viewNode = document.createElement("caption");
      viewNode.textContent = "Caption";
      document.createElement("table").appendChild(viewNode);
      caption = new table.TableCaptionView(viewNode, "bottom");
      formattingContext.captions = [caption, null];
    });

    it("are restored", function () {
      const state = formattingContext.saveState();
      formattingContext.captions[0] = null;
      formattingContext.restoreState(state);
      expect(formattingContext.captions).toEqual([caption, null]);
      formattingContext.captions[0] = null;
      formattingContext.restoreState(state);
      expect(formattingContext.captions).toEqual([caption, null]);
    });

    it("are copied to keep the columns laid out so far", function () {
      const fragment = caption.viewNode.parentNode;
      caption.viewNode.innerHTML = 'Caption <a href="#id">link</a>';
      const hrefHandler = jasmine.createSpy("hrefHandler");
      formattingContext.keepFragments([fragment], hrefHandler);
      const [copy, noCaption] = formattingContext.captions;
      expect(noCaption).toBe(null);
      expect(copy.viewNode).not.toBe(caption.viewNode);
      expect(copy.viewNode.textContent).toBe("Caption link");
      expect(copy.side).toBe("bottom");
      expect(caption.viewNode.parentNode).toBe(fragment);

      copy.viewNode.querySelector("a").dispatchEvent(new Event("click"));
      expect(hrefHandler).toHaveBeenCalledTimes(1);
    });

    it("that are links are copied with the listener", function () {
      const link = document.createElement("a");
      const fragment = document.createElement("div");
      fragment.appendChild(link);
      const hrefHandler = jasmine.createSpy("hrefHandler");
      formattingContext.captions = [new table.TableCaptionView(link, "bottom")];
      formattingContext.keepFragments([fragment], hrefHandler);
      formattingContext.captions[0].viewNode.dispatchEvent(new Event("click"));
      expect(hrefHandler).toHaveBeenCalledTimes(1);
    });

    it("are not copied if they are not in the columns", function () {
      const { captions } = formattingContext;
      formattingContext.keepFragments([document.createElement("div")], null);
      expect(formattingContext.captions).toEqual(captions);
    });

    it("are kept when the table is laid out again in the same place", function () {
      const column = { breakPositions: [], fragmentLayoutConstraints: [] };
      const nodeContext = new vtree.NodeContext(
        formattingContext.tableSourceNode,
        null,
        0,
        formattingContext,
      );
      const retryer = new table.LayoutRetryer(formattingContext, null);
      formattingContext.captions = [];
      retryer.saveState(nodeContext, column);
      formattingContext.captions = [caption];
      retryer.restoreState(nodeContext, column);
      expect(formattingContext.captions).toEqual([caption]);
    });
  });

  describe("row overflow from cell layout constraints", function () {
    var formattingContext, column, strategy, rowContext, checkPoint, cell;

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
      formattingContext.addCellFragment(0, 0, {
        cellNodeContext: { viewNode: sourceCell },
        pseudoColumn: {
          getColumn: function () {
            return {
              breakPositions: [new layout.BoxBreakPosition([checkPoint], 0)],
              layoutConstraint: layoutConstraint,
            };
          },
        },
      });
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
