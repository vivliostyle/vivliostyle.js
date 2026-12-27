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

import * as BreakPosition from "../../../src/vivliostyle/break-position";
import * as DomUtil from "../../util/dom";

// The column gap of the browser's column breaking (BIG_GAP in layout-helper.ts)
const BIG_GAP = 100000;

function createRect(left, top, right, bottom) {
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
  };
}

/**
 * A table with two rows in a non-root multi-column element. Returns the table
 * and the rows.
 */
function createTableInMultiColumn() {
  const container = DomUtil.getDummyContainer();
  const multiColumn = document.createElement("div");
  multiColumn.style.columnCount = "2";
  const table = document.createElement("table");
  const tbody = document.createElement("tbody");
  const rows = [0, 1].map((i) => {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.textContent = `row ${i}`;
    row.appendChild(cell);
    tbody.appendChild(row);
    return row;
  });
  table.appendChild(tbody);
  multiColumn.appendChild(table);
  container.appendChild(multiColumn);
  return { table, rows };
}

/**
 * A column of 200px block size whose client layout gives the rects in the map.
 */
function createColumn(rects) {
  return {
    clientLayout: {
      getElementClientRect: (element) => ({ ...rects.get(element) }),
      getElementClientRects: (element) => [{ ...rects.get(element) }],
      getElementComputedStyle: (element) => window.getComputedStyle(element),
    },
    writingMode: "horizontal-tb",
    calculateClonedPaddingBorder: () => 0,
    getEdgeBetweenCssFloats: () => NaN,
    isBreakInFloatRow: () => false,
    collectElementsOffset: () => [],
    isOverflown: (edge) => edge > 200,
    getBoxDir: () => 1,
    getAfterEdge: (rect) => rect.bottom,
    findEdgeBreakPosition: (bp) => bp.position,
  };
}

function createPositionAfter(viewNode) {
  return {
    viewNode,
    after: true,
    inline: false,
    parent: null,
    shadowContext: null,
  };
}

describe("break-position", function () {
  describe("EdgeBreakPosition", function () {
    it("avoids a break in a row of floats like an avoid value (Issue #2742)", function () {
      const viewNode = document.createElement("div");
      const getPenalty = (breakOnEdge, isInFloatRow) => {
        const column = createColumn(
          new Map([[viewNode, createRect(0, 0, 100, 100)]]),
        );
        column.isBreakInFloatRow = () => isInFloatRow;
        const bp = new BreakPosition.EdgeBreakPosition(
          createPositionAfter(viewNode),
          breakOnEdge,
          false,
          0,
        );
        bp.findAcceptableBreak(column, 0);
        return bp.getMinBreakPenalty();
      };
      expect(getPenalty(null, false)).toBe(0);
      expect(getPenalty(null, true)).toBe(1);
      expect(getPenalty("avoid", false)).toBe(1);
      expect(getPenalty("avoid", true)).toBe(1);
    });

    it("takes the edge measured when saved when the browser moved the whole table to a later column", function () {
      const { table, rows } = createTableInMultiColumn();
      // Firefox moves a table that overflows the column as a whole to the
      // next column (Issue #2313 fixture after PR #2367).
      const column = createColumn(
        new Map([
          [table, createRect(BIG_GAP, 0, BIG_GAP + 100, 150)],
          [rows[0], createRect(BIG_GAP, 0, BIG_GAP + 100, 90)],
        ]),
      );
      const bp = new BreakPosition.EdgeBreakPosition(
        createPositionAfter(rows[0]),
        null,
        false,
        0,
      );
      bp.edgeWhenSaved = 180;

      expect(bp.findAcceptableBreak(column, 0)).toBe(bp.position);
      expect(bp.overflows).toBe(false);
    });

    it("measures the edge again when the edge was not kept when saved", function () {
      const { table, rows } = createTableInMultiColumn();
      const column = createColumn(
        new Map([
          [table, createRect(BIG_GAP, 0, BIG_GAP + 100, 150)],
          [rows[0], createRect(BIG_GAP, 0, BIG_GAP + 100, 90)],
        ]),
      );
      const bp = new BreakPosition.EdgeBreakPosition(
        createPositionAfter(rows[0]),
        null,
        false,
        0,
      );

      expect(bp.findAcceptableBreak(column, 0)).toBeNull();
      expect(bp.overflows).toBe(true);
    });

    it("measures the edge again when the table starts in the column", function () {
      const { table, rows } = createTableInMultiColumn();
      // The table starts in the column and the row is in a later column, as
      // when the rows before it moved there.
      const column = createColumn(
        new Map([
          [table, createRect(0, 100, 100, 200)],
          [rows[1], createRect(BIG_GAP, 0, BIG_GAP + 100, 90)],
        ]),
      );
      const bp = new BreakPosition.EdgeBreakPosition(
        createPositionAfter(rows[1]),
        null,
        false,
        0,
      );
      bp.edgeWhenSaved = 180;

      expect(bp.findAcceptableBreak(column, 0)).toBeNull();
      expect(bp.overflows).toBe(true);
    });
  });

  describe("at a forced break in a table cell (Issue #2904)", function () {
    // The element after the break and its parent have been removed from the
    // view. The content before it has two lines.
    function breakAfterLines(rects) {
      const container = document.createElement("div");
      DomUtil.getDummyContainer().appendChild(container);
      const parent = { viewNode: container, parent: null };
      const removedParent = { viewNode: document.createElement("div"), parent };
      const position = {
        viewNode: document.createElement("p"),
        parent: removedParent,
        after: false,
        breakPenalty: 0,
      };
      removedParent.viewNode.appendChild(position.viewNode);
      // In a box with `break-inside: avoid`
      parent.breakPenalty = removedParent.breakPenalty = 1;
      removedParent.formattingContext = {};
      const column = createColumn(new Map());
      column.pageBreakType = "page";
      column.clientLayout.getRangeClientRects = (range) => {
        expect(range.startContainer).toBe(container);
        return rects;
      };
      const bp = new BreakPosition.EdgeBreakPosition(position, null, false, 0);
      const nodeContext = bp.findAcceptableBreak(column, 0);
      expect(bp.overflows).toBe(nodeContext === null);
      expect(bp.forcedBreakType).toBe("page");
      return nodeContext === position;
    }

    it("is accepted if the content before it fits, also in a box to avoid breaks in", function () {
      const first = createRect(0, 0, 100, 180);
      const last = createRect(0, 180, 100, 200);
      expect(breakAfterLines([first, last])).toBe(true);
    });

    it("overflows if the content before it does not fit", function () {
      const first = createRect(0, 0, 100, 200);
      const last = createRect(BIG_GAP, 0, BIG_GAP + 100, 20);
      expect(breakAfterLines([first, last])).toBe(false);
    });
  });
});
