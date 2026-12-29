/**
 * Copyright 2016 Daishinsha Inc.
 * Copyright 2019 Vivliostyle Foundation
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
 * @fileoverview Table - Table formatting context and layout.
 */
import * as Asserts from "./asserts";
import * as Base from "./base";
import * as Break from "./break";
import * as BreakPosition from "./break-position";
import * as Css from "./css";
import * as LayoutHelper from "./layout-helper";
import * as LayoutProcessor from "./layout-processor";
import * as LayoutRetryers from "./layout-retryers";
import * as LayoutUtil from "./layout-util";
import * as PageFloats from "./page-floats";
import * as Plugin from "./plugin";
import * as PseudoElement from "./pseudo-element";
import * as RangeClientRects from "./range-client-rects";
import * as RepetitiveElementImpl from "./repetitive-element";
import * as Task from "./task";
import * as Vgen from "./vgen";
import * as VtreeImpl from "./vtree";
import * as Layout from "./layout";
import {
  FormattingContextType,
  FragmentLayoutConstraintType,
  Layout as LayoutType,
  RepetitiveElement,
  Table,
  Vtree,
} from "./types";

export class TableRow {
  cells: TableCell[] = [];
  breakBefore: string | null = null;
  breakAfter: string | null = null;

  constructor(
    public readonly rowIndex: number,
    public readonly sourceNode: Node | null,
    public readonly shadowOwner: Element | null = null,
  ) {}

  addCell(cell: TableCell) {
    this.cells.push(cell);
  }
}

export class TableCell {
  colSpan: number;
  rowSpan: number;

  constructor(
    public readonly rowIndex: number,
    public readonly columnIndex: number,
    // Differs from columnIndex where cells above span rows and keep their
    // slots in this row taken.
    public readonly anchorColumnIndex: number,
    viewElement: Element,
  ) {
    const { colSpan = 1, rowSpan = 1 } = viewElement as HTMLTableCellElement;
    this.colSpan = colSpan;
    // rowspan="0" is for the rest of the row group, see clipRowSpans()
    this.rowSpan = rowSpan || Infinity;
    if (rowSpan === 0) {
      // WebKit gives a cell with rowspan="0" a wrong height when rows are added
      // after it. Use the largest value in HTML. (Issue #2928)
      (viewElement as HTMLTableCellElement).rowSpan = 65534;
    }
  }
}

export class TableSlot {
  constructor(
    public readonly rowIndex: number,
    public readonly columnIndex: number,
    public readonly cell: TableCell,
  ) {}
}

export class TableCellFragment {
  pseudoColumn: Layout.PseudoColumn;
  empty: boolean = false;
  /** Whether the contents continue after a forced break */
  hasForcedBreak: boolean = false;
  /** Like `hasForcedBreak`, or there is such a cell in a nested table */
  hasForcedBreakInside: boolean = false;

  constructor(
    public readonly column: Layout.Column,
    pseudoColumnContainer: HTMLElement,
    public readonly cellNodeContext: Vtree.NodeContext,
    /** Where the cell was broken on the previous page, or null */
    public readonly startPosition: BrokenTableCellPosition | null,
  ) {
    this.pseudoColumn = new Layout.PseudoColumn(
      column,
      pseudoColumnContainer,
      cellNodeContext,
    );
    this.pseudoColumn.getColumn().tableCell = pseudoColumnContainer.closest(
      "[style*='display: table-cell']",
    );
  }

  findAcceptableBreakPosition(): Layout.BreakPositionAndNodeContext {
    const element = this.cellNodeContext.viewNode as HTMLElement;
    const { verticalAlign, alignContent } = element.style;
    if (verticalAlign !== "top" && verticalAlign !== "baseline") {
      Base.setCSSProperty(element, "vertical-align", "top");
    }
    if (alignContent && alignContent !== "normal") {
      Base.setCSSProperty(element, "align-content", "normal");
    }
    const bp = this.measureWithContainerBoxes(() =>
      this.pseudoColumn.findAcceptableBreakPosition(),
    );
    Base.setCSSProperty(element, "vertical-align", verticalAlign);
    if (alignContent && alignContent !== "normal") {
      Base.setCSSProperty(element, "align-content", alignContent);
    }
    return bp;
  }

  /**
   * The break position at the end of the cell, for a cell that is complete
   * in the fragment. (Issue #2325)
   */
  findEndBreakPosition(): Layout.BreakPositionAndNodeContext {
    return this.pseudoColumn.findEndBreakPosition();
  }

  /**
   * Measure the contents of the cell in the boxes generated around them, if
   * they have been removed for percentage block sizes. In them, the boxes with
   * percentages are only as high as their own contents, as after a break in
   * the row: one filling the cell, e.g. with a background, does not prevent it.
   */
  measureWithContainerBoxes<T>(measure: () => T): T {
    const element = this.pseudoColumn.getColumnElement() as HTMLElement;
    if (element.style.display !== "contents") {
      return measure();
    }
    const container = element.firstElementChild as HTMLElement;
    fixReplacedElementBlockSizes(
      element,
      this.cellNodeContext.vertical,
      this.column.clientLayout,
    );
    LayoutHelper.setTableCellContainerBoxes(container, true);
    const result = measure();
    LayoutHelper.setTableCellContainerBoxes(container, false);
    return result;
  }
}

/**
 * Keep the used block sizes of the replaced elements with percentages. They
 * would have their natural sizes without the block size of the table cell.
 */
function fixReplacedElementBlockSizes(
  root: Element,
  vertical: boolean,
  clientLayout: Vtree.ClientLayout,
): void {
  const blockSizeP = vertical ? "width" : "height";
  const elements = [...root.querySelectorAll("[style*='%']")].filter(
    (element) =>
      LayoutHelper.REPLACED_OR_CONTROL.test(element.localName) &&
      LayoutHelper.hasPercentageBlockSize(element, blockSizeP),
  );
  // Read all the sizes before any of them is changed
  const blockSizes = elements.map(
    (element) => clientLayout.getElementComputedStyle(element)[blockSizeP],
  );
  elements.forEach((element, i) => {
    Base.setCSSProperty(element, blockSizeP, blockSizes[i]);
    Base.setCSSProperty(element, `min-${blockSizeP}`, "");
    Base.setCSSProperty(element, `max-${blockSizeP}`, "");
  });
}

export class TableCaptionView {
  /**
   * @param page The page that the view node was generated for
   */
  constructor(
    public readonly viewNode: Element,
    public readonly side: string,
    public readonly page: VtreeImpl.Page,
  ) {}
}

/**
 * The value of the forced break that the cells are broken at, if any
 */
function getForcedBreakTypeInCells(
  cellBreakPositions: Layout.BreakPositionAndNodeContext[],
): string | null {
  return cellBreakPositions
    .map((bp) => bp.breakPosition.forcedBreakType)
    .reduce(Break.resolveEffectiveBreakValue, null);
}

export class BetweenTableRowBreakPosition
  extends BreakPosition.EdgeBreakPosition
{
  private formattingContext: TableFormattingContext;

  acceptableCellBreakPositions: Layout.BreakPositionAndNodeContext[] | null =
    null;
  private rowIndex: number | null = null;

  constructor(
    position: Vtree.NodeContext,
    breakOnEdge: string | null,
    overflows: boolean,
    columnBlockSize: number,
  ) {
    super(position, breakOnEdge, overflows, columnBlockSize);
    this.formattingContext =
      position.formattingContext as TableFormattingContext;
  }

  override findAcceptableBreak(
    column: Layout.Column,
    penalty: number,
  ): Vtree.NodeContext | null {
    const breakNodeContext = super.findAcceptableBreak(column, penalty);
    if (penalty < this.getMinBreakPenalty()) {
      return null;
    }
    // If any cell has remaining content, this between-row break would lose it
    // because finishBreak for between-row breaks only saves break positions
    // for row-spanning cells. An InsideTableRowBreakPosition should be used
    // instead. (Issue #1663)
    if (this.formattingContext.hasUnfinishedCells(this.getRowIndex())) {
      return null;
    }
    return breakNodeContext;
  }

  override getMinBreakPenalty(): number {
    let penalty = super.getMinBreakPenalty();
    this.getAcceptableCellBreakPositions().forEach((bp) => {
      penalty += bp.breakPosition.getMinBreakPenalty();
    });
    const cellFragments = this.getCellFragments();
    penalty += Math.max(
      0,
      ...cellFragments.map((cf) => cf.cellNodeContext.breakPenalty),
    );
    return penalty;
  }

  getAcceptableCellBreakPositions(): Layout.BreakPositionAndNodeContext[] {
    if (!this.acceptableCellBreakPositions) {
      const formattingContext = this.formattingContext;
      const cellFragments = this.getCellFragments();
      this.acceptableCellBreakPositions = cellFragments.map((cellFragment) =>
        cellFragment.findAcceptableBreakPosition(),
      );
    }
    return this.acceptableCellBreakPositions;
  }

  override breakPositionChosen(column: Layout.Column): void {
    column.pageBreakTypeInCells = getForcedBreakTypeInCells(
      this.getAcceptableCellBreakPositions(),
    );
  }

  private getRowIndex(): number {
    if (this.rowIndex != null) {
      return this.rowIndex;
    }
    return (this.rowIndex = this.formattingContext.findRowIndex(this.position));
  }

  private getCellFragments() {
    return this.formattingContext
      .getRowSpanningCellsOverflowingTheRow(this.getRowIndex())
      .map(
        this.formattingContext.getCellFragmentOfCell,
        this.formattingContext,
      );
  }
}

export class InsideTableRowBreakPosition
  extends BreakPosition.AbstractBreakPosition
{
  acceptableCellBreakPositions: Layout.BreakPositionAndNodeContext[] | null =
    null;

  constructor(
    public readonly rowIndex: number,
    public readonly beforeNodeContext: Vtree.NodeContext,
    public readonly formattingContext: TableFormattingContext,
  ) {
    super();
  }

  override findAcceptableBreak(
    column: Layout.Column,
    penalty: number,
  ): Vtree.NodeContext | null {
    const isFirst = this === column.breakPositions[0]; // Fix for issue #1458, case 2
    if (!isFirst && penalty < this.getMinBreakPenalty()) {
      return null;
    }
    // Without cells in the row, only the rows before it can tell that it is out
    // of the column. (Issue #2947)
    if (
      !this.formattingContext.getRowByIndex(this.rowIndex).cells.length &&
      this.formattingContext.hasUnfinishedCells(this.rowIndex - 1, false)
    ) {
      return null;
    }
    const cellFragments = this.getCellFragments();
    const acceptableCellBreakPositions = this.getAcceptableCellBreakPositions();
    if (!isFirst && penalty < this.getMinBreakPenalty()) {
      return null;
    }
    const foundBreakInsideCell = acceptableCellBreakPositions.some(
      (bp, index) => {
        const pseudoColumn = cellFragments[index].pseudoColumn;
        return (
          !isBrokenAtStart(pseudoColumn, bp) &&
          !pseudoColumn.isLastAfterNodeContext(bp.nodeContext)
        );
      },
    );
    this.beforeNodeContext.overflow = acceptableCellBreakPositions.some(
      (bp) => bp.nodeContext.overflow,
    );
    if (foundBreakInsideCell) {
      return this.beforeNodeContext;
    } else {
      return null;
    }
  }

  /**
   * Until the breaks in the cells are looked for, this is only the penalty for
   * a break in the row.
   */
  override getMinBreakPenalty(): number {
    const cellFragments = this.getCellFragments();
    const rowPenalty =
      this.beforeNodeContext.breakPenalty +
      Math.max(
        0,
        ...cellFragments.map((cf) => cf.cellNodeContext.breakPenalty),
      );
    if (
      !this.acceptableCellBreakPositions &&
      rowPenalty > 0 &&
      !cellFragments.some((cf) => cf.hasForcedBreakInside)
    ) {
      // Looking for a break in a cell removes the content after it, which would
      // be lost if a break after the row is chosen.
      return rowPenalty;
    }
    let penalty = 0;

    const breakPositions = this.getAcceptableCellBreakPositions();
    this.forcedBreakType = getForcedBreakTypeInCells(breakPositions);
    // `break-inside: avoid` does not prevent a forced break.
    if (!this.forcedBreakType) {
      penalty += rowPenalty;
    }

    // If there is a box break in a row-spanning cell, do not add penalty.
    // This is to prevent the cell content from disappearing due to the situation
    // that a box break occurs in a row-spanning cell but the row break fails.
    // (Issue #1403)
    const foundBoxBreakInRowSpanningCell = breakPositions.some((bp, i) => {
      const { rowSpan = 1 } = cellFragments[i].cellNodeContext
        .sourceNode as HTMLTableCellElement;
      return (
        bp.breakPosition instanceof Layout.BoxBreakPosition && rowSpan !== 1
      );
    });

    breakPositions.forEach((bp, i) => {
      let penalty1 = bp.breakPosition.getMinBreakPenalty();
      if (
        foundBoxBreakInRowSpanningCell &&
        bp.breakPosition instanceof BreakPosition.EdgeBreakPosition &&
        bp.breakPosition.overflows &&
        penalty1 >= 3
      ) {
        // When a box break occurs in a row-spanning cell, the height of the row group decreases,
        // and the overflows flag that was set before the box break may be no longer valid.
        // So,check the overflow again, and if the cell does not overflow, reduce the penalty.
        // (Issue #1403)
        const overflows = cellFragments[i].measureWithContainerBoxes(() =>
          cellFragments[i].column.checkOverflowAndSaveEdge(
            bp.nodeContext,
            null,
          ),
        );
        if (!overflows) {
          penalty1 -= 3;
        }
      }
      penalty += penalty1;
    });
    return penalty;
  }

  getAcceptableCellBreakPositions(): Layout.BreakPositionAndNodeContext[] {
    if (!this.acceptableCellBreakPositions) {
      const cellFragments = this.getCellFragments();
      this.acceptableCellBreakPositions = cellFragments.map((cellFragment) =>
        cellFragment.findAcceptableBreakPosition(),
      );
    }
    return this.acceptableCellBreakPositions;
  }

  override breakPositionChosen(column: Layout.Column): void {
    column.pageBreakTypeInCells = getForcedBreakTypeInCells(
      this.getAcceptableCellBreakPositions(),
    );
  }

  getCellFragments(): TableCellFragment[] {
    return this.formattingContext
      .getCellsFallingOnRow(this.rowIndex)
      .map(
        this.formattingContext.getCellFragmentOfCell,
        this.formattingContext,
      );
  }
}

/**
 * Whether the break is before all contents of the cell in this fragment. If
 * they start with a broken row of a nested table and the row is broken again,
 * the node is the same, but the break is inside the row.
 */
function isBrokenAtStart(
  pseudoColumn: Layout.PseudoColumn,
  { breakPosition, nodeContext }: Layout.BreakPositionAndNodeContext,
): boolean {
  return (
    pseudoColumn.isStartNodeContext(nodeContext) &&
    !(breakPosition instanceof InsideTableRowBreakPosition)
  );
}

export type BrokenTableCellPosition = {
  cellNodePosition: Vtree.NodePosition;
  breakChunkPosition: Vtree.ChunkPosition;
  cell: TableCell;
};

/**
 * Get the position where the content of a table row that is divided between
 * pages continues: in the first cell that is not finished, or at the end of
 * the last cell. Other positions are returned as they are.
 * @param states The states of the formatting contexts at the position
 */
export function getPositionInDividedRow(
  position: Vtree.NodePosition,
  states: LayoutUtil.FormattingContextStates | null,
): Vtree.NodePosition {
  const { node, formattingContext } = position.steps[0];
  const state: TableState | undefined = states?.get(formattingContext);
  if (position.after || !state?.cellBreakPositions) {
    return position;
  }
  const cells = state.cellBreakPositions.filter(
    ({ cellNodePosition }) => cellNodePosition.steps[1]?.node === node,
  );
  // The position after the content of a finished cell has only the step of the
  // content wrapper, which is not in the source document.
  const next =
    cells.find(
      ({ breakChunkPosition: { primary } }) =>
        primary.steps.length > 1 || !primary.after,
    ) ?? cells.at(-1);
  if (!next) {
    return position;
  }
  const { cellNodePosition } = next;
  const { primary } = next.breakChunkPosition;
  if (primary.steps.length === 1) {
    return { ...cellNodePosition, after: primary.after };
  }
  // The steps of the cell and the row give a position in generated content
  // its host.
  const steps: Vtree.NodePosition["steps"] = [
    ...primary.steps,
    cellNodePosition.steps[0],
    ...position.steps,
  ];
  return getPositionInDividedRow({ ...primary, steps }, states);
}

type TableState = {
  cellBreakPositions: BrokenTableCellPosition[];
  topCaptionsPlaced: boolean;
  bottomCaptionViews: Element[];
};

/**
 * The break value collected from the rows, except `avoid-page` or
 * `avoid-column` if it does not apply to the column (Issue #584).
 */
function getApplicableBreakValue(
  value: string | null | undefined,
  column: Layout.Column,
): string | null {
  return value && value !== column.layoutContext.ignoredAvoidBreakValue
    ? value
    : null;
}

/**
 * @param tableSourceNode Source node of the table
 */
export class TableFormattingContext
  extends RepetitiveElementImpl.RepetitiveElementsOwnerFormattingContext
  implements Table.TableFormattingContext
{
  formattingContextType: FormattingContextType = "Table";
  writingMode: string = "horizontal-tb";
  vertical: boolean = false;
  /** Number of columns, including those only in the header or footer */
  columnCount: number = 0;
  tableWidth: number = 0;
  captions: TableCaptionView[] = [];
  /** If the captions at the top are in a previous fragment */
  topCaptionsPlaced: boolean = false;
  /** The captions at the bottom of the fragment laid out last */
  bottomCaptionViews: Element[] = [];
  /** The copies of the captions at the bottom in all fragments */
  readonly bottomCaptionCopies = new WeakSet<Element>();
  colGroups: DocumentFragment | null = null;
  colWidths: number[] | null = null;
  inlineBorderSpacing: number = 0;
  rows: TableRow[] = [];
  slots: TableSlot[][] = [];
  /** The cell fragments in the current page or column, by row index */
  cellFragments: Map<number, TableCellFragment[]> = new Map();
  lastRowViewNode: Element | null = null;
  cellBreakPositions: BrokenTableCellPosition[] = [];
  repetitiveElements: RepetitiveElement.RepetitiveElements | null = null;

  constructor(
    parent: Vtree.FormattingContext | null,
    public readonly tableSourceNode: Element,
  ) {
    super(parent, tableSourceNode);
  }

  override getName(): string {
    return "Table formatting context (Table.TableFormattingContext)";
  }

  override isFirstTime(
    nodeContext: Vtree.NodeContext,
    firstTime: boolean,
  ): boolean {
    if (!firstTime) {
      return firstTime;
    }
    switch (nodeContext.display) {
      case "table-row": {
        // Check both cellBreakPositions and fragmentIndex to determine if this
        // is the first time laying out this row (issue #1663).
        // Previous-fragment row-spanning cells are laid out separately before
        // the current row; they should not make the row itself a continuation.
        const rowIndex = this.findRowIndex(nodeContext);
        return (
          this.cellBreakPositions.every((p) =>
            this.isPreviousFragmentRowSpanningCellBreakPosition(p, rowIndex),
          ) && nodeContext.fragmentIndex <= 1
        );
      }
      case "table-cell": {
        // For cells, check if this cell's source node is in cellBreakPositions
        // or if fragmentIndex indicates this is a continuation (issue #1663).
        // A table-cell directly under the table participates in an anonymous
        // row, so a continued table fragment must not make a fresh cell look
        // like a continuation fragment.
        if (nodeContext.fragmentIndex > 1) {
          return false;
        }
        if (
          nodeContext.parent?.display === "table-row" &&
          nodeContext.parent.fragmentIndex > 1
        ) {
          return false;
        }
        // Check if this cell's sourceNode is in cellBreakPositions
        return !this.cellBreakPositions.some(
          (p) => p.cellNodePosition.steps[0].node === nodeContext.sourceNode,
        );
      }
      default:
        return firstTime;
    }
  }

  override getParent(): Vtree.FormattingContext | null {
    return this.parent;
  }

  /**
   * The break after the last row is after the table, unless the footer comes
   * after the row.
   */
  propagateBreakAfter(tableNodeContext: Vtree.NodeContext) {
    if (!this.getRepetitiveElements()?.isFooterRegistered()) {
      tableNodeContext.breakAfter = Break.resolveEffectiveBreakValue(
        this.rows.at(-1)?.breakAfter,
        tableNodeContext.breakAfter,
      );
    }
  }

  finishFragment() {
    this.cellFragments = new Map();
  }

  /** Clear what was found in the layout of the entire table */
  clearRows() {
    this.columnCount = -1;
    this.captions = [];
    this.topCaptionsPlaced = false;
    this.rows = [];
    this.slots = [];
  }

  addRow(rowIndex: number, row: TableRow) {
    this.rows[rowIndex] = row;
    this.getRowSlots(rowIndex);
  }

  getRowSlots(rowIndex: number): TableSlot[] {
    let rowSlots = this.slots[rowIndex];
    if (!rowSlots) {
      rowSlots = this.slots[rowIndex] = [];
      if (rowIndex > 0) {
        // The cells that span this row
        this.getRowSpanningCellsOverflowingTheRow(rowIndex - 1)
          .sort((cell1, cell2) => cell1.rowIndex - cell2.rowIndex)
          .forEach((cell) => this.addSlots(rowIndex, cell));
      }
    }
    return rowSlots;
  }

  private addSlots(rowIndex: number, cell: TableCell) {
    const rowSlots = this.getRowSlots(rowIndex);
    const columnUpper = cell.anchorColumnIndex + cell.colSpan;
    for (let i = cell.anchorColumnIndex; i < columnUpper; i++) {
      // The cell can overlap one that spans this row from a row before it
      rowSlots[i] ??= new TableSlot(rowIndex, i, cell);
    }
  }

  addCell(rowIndex: number, columnIndex: number, viewElement: Element) {
    let row = this.rows[rowIndex];
    if (!row) {
      this.addRow(rowIndex, new TableRow(rowIndex, null));
      row = this.rows[rowIndex];
    }
    const rowSlots = this.getRowSlots(rowIndex);
    let anchorColumnIndex = 0;
    while (rowSlots[anchorColumnIndex]) {
      anchorColumnIndex++;
    }
    const cell = new TableCell(
      rowIndex,
      columnIndex,
      anchorColumnIndex,
      viewElement,
    );
    row.addCell(cell);
    this.addSlots(rowIndex, cell);
  }

  /**
   * End the cells that span past the last row of their row group there, as
   * browsers do. (Issue #2886)
   */
  clipRowSpans(lastRowIndex: number) {
    this.slots[lastRowIndex]?.forEach(({ cell }) => {
      cell.rowSpan = Math.min(cell.rowSpan, lastRowIndex + 1 - cell.rowIndex);
    });
  }

  getRowByIndex(index: number): TableRow {
    const row = this.rows[index];
    Asserts.assert(row);
    return row;
  }

  findRowIndex(nodeContext: Vtree.NodeContext): number {
    return this.rows.findIndex((row) =>
      isSameSourceNode(row.sourceNode, row.shadowOwner, nodeContext),
    );
  }

  private isPreviousFragmentRowSpanningCellBreakPosition(
    cellBreakPosition: BrokenTableCellPosition,
    rowIndex: number,
  ): boolean {
    const cell = cellBreakPosition.cell;
    return (
      rowIndex >= 0 &&
      cell.rowIndex < rowIndex &&
      cell.rowIndex + cell.rowSpan > rowIndex
    );
  }

  addCellFragment(
    rowIndex: number,
    columnIndex: number,
    cellFragment: TableCellFragment,
  ) {
    let list = this.cellFragments.get(rowIndex);
    if (!list) {
      this.cellFragments.set(rowIndex, (list = []));
    }
    list[columnIndex] = cellFragment;
  }

  getCellsFallingOnRow(rowIndex: number): TableCell[] {
    const rowSlots = this.getRowSlots(rowIndex);
    return rowSlots.reduce((uniqueCells, slot) => {
      if (!uniqueCells.includes(slot.cell)) {
        return uniqueCells.concat(slot.cell);
      } else {
        return uniqueCells;
      }
    }, [] as TableCell[]);
  }

  getRowSpanningCellsOverflowingTheRow(rowIndex: number): TableCell[] {
    return this.getCellsFallingOnRow(rowIndex).filter(
      (cell) => cell.rowIndex + cell.rowSpan - 1 > rowIndex,
    );
  }

  /**
   * Check if any cell that ends in the row has content that wasn't fully
   * rendered. This happens when page floats (footnotes) reduce available space
   * during a retry, causing cell content to overflow within the row even though
   * the row boundary appears acceptable. (Issue #1663) If the row has no cells,
   * the cells of the last row before it that has cells are checked.
   * @param allowOverflow whether a cell with all its content out of the column
   *     counts as finished
   */
  hasUnfinishedCells(rowIndex: number, allowOverflow = true): boolean {
    // All cells that fall on rows without cells fall on the row before them, too.
    let i = rowIndex;
    while (i > 0 && !this.getRowByIndex(i).cells.length) {
      i--;
    }
    return this.getCellsFallingOnRow(i).some((cell) => {
      const cellFragment = this.getCellFragmentOfCell(cell);
      if (cell.rowIndex + cell.rowSpan - 1 > rowIndex || !cellFragment) {
        return false;
      }
      const { nodeContext } = cellFragment.findAcceptableBreakPosition();
      return (
        (!allowOverflow && nodeContext.overflow) ||
        !cellFragment.pseudoColumn.isLastAfterNodeContext(nodeContext)
      );
    });
  }

  getCellFragmentOfCell(cell: TableCell): TableCellFragment {
    return this.cellFragments.get(cell.rowIndex)?.[cell.columnIndex];
  }

  /**
   * @return the cell fragments that start in the first rows of the table, with
   *     the row indices, in the order of the rows
   */
  getCellFragmentsOfRows(rowCount: number): [number, TableCellFragment[]][] {
    return [...this.cellFragments]
      .filter(([rowIndex]) => rowIndex < rowCount)
      .sort(([a], [b]) => a - b);
  }

  /**
   * @return the index of the row where the cell laid out in the column starts
   */
  findRowIndexOfColumn(column: Layout.Column | null): number | undefined {
    for (const [rowIndex, cellFragments] of this.cellFragments) {
      if (
        cellFragments.some(
          (cellFragment) => cellFragment.pseudoColumn.getColumn() === column,
        )
      ) {
        return rowIndex;
      }
    }
    return undefined;
  }

  /**
   * The offsets of the cells that end in the first rows of the table.
   * @param rowCount the number of the rows; all the rows if omitted
   */
  collectElementsOffsetOfRows(
    rowCount = this.rows.length,
  ): RepetitiveElement.ElementsOffset[] {
    const cells: ElementsOffsetOfTableRows["cells"][number][] = [];
    for (const [startRow, cellFragments] of this.getCellFragmentsOfRows(
      rowCount,
    )) {
      cellFragments.forEach((cellFragment, index) => {
        const { rowSpan } = this.rows[startRow].cells[index];
        const endRow = Math.min(startRow + rowSpan, this.rows.length);
        const elements: RepetitiveElement.ElementsOffset[] = [];
        this.collectElementsOffsetFromColumn(
          cellFragment.pseudoColumn.getColumn(),
          elements,
        );
        // A cell that spans the next row is beside it.
        if (elements.length > 0 && endRow <= rowCount) {
          cells.push({ elements, startRow, endRow });
        }
      });
    }
    return [new ElementsOffsetOfTableRows(cells)];
  }

  private collectElementsOffsetFromColumn(
    column: LayoutType.Column,
    repetitiveElements: RepetitiveElement.ElementsOffset[],
  ) {
    column.fragmentLayoutConstraints.forEach((constraint) => {
      if (
        RepetitiveElement.isInstanceOfRepetitiveElementsOwnerLayoutConstraint(
          constraint,
        )
      ) {
        const repetitiveElement = constraint.getRepetitiveElements();
        repetitiveElements.push(repetitiveElement);
      }
      if (Table.isInstanceOfTableRowLayoutConstraint(constraint)) {
        constraint
          .getElementsOffsetsForTableCell(null)
          .forEach((repetitiveElement) => {
            repetitiveElements.push(repetitiveElement);
          });
      }
    });
  }

  override saveState(): TableState {
    return {
      cellBreakPositions: [...this.cellBreakPositions],
      topCaptionsPlaced: this.topCaptionsPlaced,
      bottomCaptionViews: this.bottomCaptionViews,
    };
  }

  /**
   * The continuation of the table is laid out with the column widths measured
   * at its start, which can change when the start is laid out again, e.g.
   * with the resolved values of target-counter() (Issue #2346), and with copies
   * of the captions generated there.
   */
  isSameLayoutAs(other: Vtree.FormattingContext): boolean {
    if (!(other instanceof TableFormattingContext)) {
      return true;
    }
    const colWidths = this.colWidths;
    const otherColWidths = other.colWidths;
    if (this.getBottomCaptionText() !== other.getBottomCaptionText()) {
      return false;
    }
    return (
      !colWidths ||
      !otherColWidths ||
      (colWidths.length === otherColWidths.length &&
        colWidths.every((width, i) => width === otherColWidths[i]))
    );
  }

  private getBottomCaptionText(): string {
    return this.captions
      .filter(({ side }) => side !== "top")
      .map(({ viewNode }) => viewNode.textContent)
      .join("\n");
  }

  /**
   * The break positions of the broken cells, which hold the formatting
   * contexts of nested tables broken in them (Issue #2313).
   * @param state A state saved by saveState(); the current state if omitted
   */
  getStateChunkPositions(state?: TableState): Vtree.ChunkPosition[] {
    return (state ?? this).cellBreakPositions.map((p) => p.breakChunkPosition);
  }

  override restoreState(state: TableState) {
    // Create a fresh copy to prevent the saved state from being mutated
    // during subsequent layout attempts (issue #1667).
    this.cellBreakPositions = [...state.cellBreakPositions];
    this.topCaptionsPlaced = state.topCaptionsPlaced;
    this.bottomCaptionViews = state.bottomCaptionViews;
  }

  /**
   * The captions at the bottom are shown in the last fragment only. Remove them
   * from this one.
   */
  removeContentForLastFragment(): void {
    for (const view of this.bottomCaptionViews) {
      view.remove();
    }
  }
}

/**
 * The height that the repeated headers and footers in the cells add to the
 * rows of a table. The cells of any column can make a row higher. (Issue #2919)
 */
export class ElementsOffsetOfTableRows
  implements RepetitiveElement.ElementsOffset
{
  constructor(
    /** The cells, in the order of the rows where they start */
    private readonly cells: {
      elements: RepetitiveElement.ElementsOffset[];
      startRow: number;
      endRow: number;
    }[],
  ) {}

  /** @override */
  calculateOffset(nodeContext: Vtree.NodeContext): number {
    return this.calculateOffsetOfRows(
      nodeContext,
      (offsets) => offsets.current,
    );
  }

  /** @override */
  calculateMinimumOffset(nodeContext: Vtree.NodeContext): number {
    return this.calculateOffsetOfRows(
      nodeContext,
      (offsets) => offsets.minimum,
    );
  }

  private calculateOffsetOfRows(
    nodeContext: Vtree.NodeContext,
    resolver: (offsets: { current: number; minimum: number }) => number,
  ): number {
    const rowOffsets = [0];
    const raise = (row: number, offset: number) => {
      rowOffsets[row] = Math.max(rowOffsets[row] ?? 0, offset);
    };
    let row = 0;
    for (const { elements, startRow, endRow } of this.cells) {
      for (; row < startRow; row++) {
        raise(row + 1, rowOffsets[row]);
      }
      const offsets = BreakPosition.calculateOffset(nodeContext, elements);
      raise(endRow, rowOffsets[startRow] + resolver(offsets));
    }
    return rowOffsets.reduce((a, b) => Math.max(a, b));
  }
}

/**
 * Whether the repeated header of a table is kept in the view while a fragment
 * of the table is laid out (see RepetitiveElements#setHeaderInView): in a
 * non-root multi-column element, whose columns the browser balances (Issue
 * #2362). Not for a table laid out in a table cell.
 */
function isHeaderKeptInView(column: Layout.Column, viewNode: Node): boolean {
  return (
    !column.pseudoParent &&
    !!LayoutHelper.findAncestorNonRootMultiColumn(viewNode)
  );
}

function getTableFormattingContext(
  formattingContext: Vtree.FormattingContext | null,
): TableFormattingContext {
  Asserts.assert(formattingContext instanceof TableFormattingContext);
  return formattingContext as TableFormattingContext;
}

function isTableRowGrouping(display: string | null): boolean {
  return (
    display === "table-row-group" ||
    display === "table-header-group" ||
    display === "table-footer-group"
  );
}

function isTableRoot(display: string | null): boolean {
  return display === "table" || display === "inline-table";
}

function isValidParentOfTableRow(display: string | null): boolean {
  return isTableRowGrouping(display) || isTableRoot(display);
}

function skipNestedTable(
  state: LayoutUtil.RenderedActiveLayoutIteratorState,
  formattingContext: TableFormattingContext,
  column: Layout.Column,
): Task.Result<boolean> | null {
  const nodeContext = state.nodeContext;
  const display = nodeContext.display;
  const parentDisplay = nodeContext.parent ? nodeContext.parent.display : null;

  // Is inline-table nested in another table?
  let isNestedInlineTable = false;
  if (
    parentDisplay === "inline-table" &&
    !(nodeContext.formattingContext instanceof TableFormattingContext)
  ) {
    for (let nc = nodeContext.parent; nc; nc = nc.parent) {
      if (nc.formattingContext instanceof TableFormattingContext) {
        isNestedInlineTable = nc.formattingContext === formattingContext;
        break;
      }
    }
  }
  const isNestedTable =
    isNestedInlineTable ||
    (isTableRowGrouping(display) &&
      !isTableRoot(parentDisplay) &&
      parentDisplay !== "contents") ||
    (display === "table-row" && !isValidParentOfTableRow(parentDisplay)) ||
    (display === "table-cell" &&
      parentDisplay !== "table-row" &&
      !isValidParentOfTableRow(parentDisplay)) ||
    (nodeContext.formattingContext instanceof TableFormattingContext &&
      nodeContext.formattingContext !== formattingContext);
  if (isNestedTable) {
    return column
      .buildDeepElementView(nodeContext)
      .thenAsync((nodeContextAfter) => {
        if (nodeContextAfter?.sourceNode !== nodeContext.sourceNode) {
          // Stopped at a footnote or page float, for which the page is laid out
          // again, or at a footnote call that is not allowed on this page.
          // Continue after the nested table.
          const overflow = !!nodeContextAfter?.overflow;
          nodeContextAfter = nodeContext.modify();
          nodeContextAfter.after = true;
          nodeContextAfter.overflow = overflow;
        }
        state.nodeContext = nodeContextAfter;
        return Task.newResult(true);
      });
  } else {
    return null;
  }
}

function layoutFloatOrFootnoteIfNeeded(
  column: Layout.Column,
  state: LayoutUtil.RenderedActiveLayoutIteratorState,
): Task.Result<boolean> | null {
  // Not for the table itself if it is the content of the page float area
  const nodeContext = column.asFloatNodeContext(state.nodeContext);
  if (
    !nodeContext ||
    !(
      PageFloats.isPageFloat(nodeContext.floatReference) ||
      nodeContext.floatSide === "footnote"
    )
  ) {
    return null;
  }
  return column
    .layoutFloatOrFootnote(nodeContext)
    .thenAsync((nextNodeContext) => {
      if (nextNodeContext) {
        state.nodeContext = nextNodeContext;
      }
      return Task.newResult(true);
    });
}

export class EntireTableLayoutStrategy extends LayoutUtil.EdgeSkipper {
  rowIndex: number = -1;
  columnIndex: number = 0;
  inRow: boolean = false;
  checkPoints: Vtree.RenderedNodeContext[] = [];
  inHeaderOrFooter: boolean = false;
  // To count the columns: the next column in the row, and how many rows the
  // cells of previous rows still span in each column
  private nextColumn: number = 0;
  private remainingRowSpans: number[] = [];
  private rowGroupBreakBefore: string | null = null;
  violatesLayoutConstraint: boolean = false;

  constructor(
    public readonly formattingContext: TableFormattingContext,
    public readonly column: Layout.Column,
  ) {
    super();
  }

  override startNonInlineElementNode(
    state: LayoutUtil.RenderedActiveLayoutIteratorState,
  ): void | Task.Result<boolean> {
    const formattingContext = this.formattingContext;
    const r = skipNestedTable(state, formattingContext, this.column);
    if (r) {
      return r.thenAsync((cont) => {
        this.violatesLayoutConstraint ||= state.nodeContext.overflow;
        return this.stopIfInvalidated(state, cont);
      });
    }
    this.postLayoutBlockContents(state);
    const nodeContext = state.nodeContext;
    this.checkLayoutConstraint(nodeContext);
    const floatResult = layoutFloatOrFootnoteIfNeeded(this.column, state);
    if (floatResult) {
      return floatResult.thenAsync((cont) =>
        this.stopIfInvalidated(state, cont),
      );
    }
    const display = nodeContext.display;
    const repetitiveElements = formattingContext.getRepetitiveElements();
    if (isTableRowGrouping(display)) {
      this.endColumnsOfRow(true);
      if (this.isRowGroupOfTable(nodeContext)) {
        // For rows before it without a row group
        formattingContext.clipRowSpans(this.rowIndex);
      }
      // The break before the first row is before the table, not between the
      // header and the row.
      this.rowGroupBreakBefore =
        this.rowIndex < 0 && repetitiveElements.isHeaderRegistered()
          ? null
          : nodeContext.breakBefore;
    } else if (display === "table-row" && this.nextColumn > 0) {
      // End the anonymous row of the cells before this row
      this.endColumnsOfRow();
    }
    switch (display) {
      case "table":
        formattingContext.inlineBorderSpacing = nodeContext.inlineBorderSpacing;
        break;
      case "table-caption": {
        const captionView = new TableCaptionView(
          nodeContext.viewNode as Element,
          nodeContext.captionSide,
          this.column.layoutContext.page,
        );
        formattingContext.captions.push(captionView);
        break;
      }
      case "table-header-group":
        if (
          !repetitiveElements.isHeaderRegistered() &&
          !repetitiveElements.isHeaderReleased
        ) {
          repetitiveElements.setHeaderNodeContext(nodeContext);
        }
        // Also if it is already registered, in an earlier layout of the table
        this.inHeaderOrFooter = repetitiveElements.isHeaderSourceNode(
          nodeContext.sourceNode,
        );
        return Task.newResult(true);
      case "table-footer-group":
        if (!repetitiveElements.isFooterRegistered()) {
          repetitiveElements.setFooterNodeContext(nodeContext);
        }
        this.inHeaderOrFooter = repetitiveElements.isFooterSourceNode(
          nodeContext.sourceNode,
        );
        return Task.newResult(true);
      case "table-row":
        if (!this.inHeaderOrFooter) {
          this.inRow = true;
          this.rowIndex++;
          this.columnIndex = 0;
          formattingContext.addRow(
            this.rowIndex,
            new TableRow(
              this.rowIndex,
              nodeContext.sourceNode,
              nodeContext.shadowContext?.owner,
            ),
          );
          // Capture the breakBefore of the row, and of the row group if this is
          // its first row, for forced break detection
          formattingContext.rows[this.rowIndex].breakBefore =
            Break.resolveEffectiveBreakValue(
              this.rowGroupBreakBefore,
              nodeContext.breakBefore,
            );
          this.rowGroupBreakBefore = null;
          if (!repetitiveElements.firstContentSourceNode) {
            repetitiveElements.firstContentSourceNode =
              nodeContext.sourceNode as Element;
          }
        }
        break;
    }
    return super.startNonInlineElementNode(state);
  }

  /** Not for a row group in a cell */
  private isRowGroupOfTable(nodeContext: Vtree.NodeContext): boolean {
    let parent = nodeContext.parent;
    while (parent?.display === "contents") {
      parent = parent.parent;
    }
    return parent?.sourceNode === this.formattingContext.tableSourceNode;
  }

  override afterNonInlineElementNode(
    state: LayoutUtil.RenderedActiveLayoutIteratorState,
  ): void | Task.Result<boolean> {
    const formattingContext = this.formattingContext;
    const nodeContext = state.nodeContext;
    const display = nodeContext.display;
    const clientLayout = this.column.clientLayout;
    this.postLayoutBlockContents(state);
    this.checkLayoutConstraint(nodeContext);
    if (nodeContext.sourceNode === formattingContext.tableSourceNode) {
      // For rows without a row group
      formattingContext.clipRowSpans(this.rowIndex);
      // A table that is divided is laid out again, except for its repeated rows
      LayoutHelper.useNativeFirstLinesIn(
        formattingContext.getRootViewNode(nodeContext) as Element,
      );
      resolvePercentagesInTableCells(
        [formattingContext.getRootViewNode(nodeContext) as Element],
        nodeContext,
        this.column,
      );
      const computedStyle = clientLayout.getElementComputedStyle(
        formattingContext.getRootViewNode(nodeContext) as Element,
      );
      formattingContext.tableWidth = parseFloat(
        computedStyle[formattingContext.vertical ? "height" : "width"],
      );
      formattingContext.getRepetitiveElements().lastContentSourceNode =
        state.lastAfterNodeContext &&
        (state.lastAfterNodeContext.sourceNode as Element);
      formattingContext.propagateBreakAfter(nodeContext);
      state.break = true;
    } else {
      if (isTableRowGrouping(display)) {
        this.endColumnsOfRow(true);
        this.rowGroupBreakBefore = null;
        // Not for the repeated header and footer
        if (!this.inHeaderOrFooter && this.isRowGroupOfTable(nodeContext)) {
          formattingContext.clipRowSpans(this.rowIndex);
          const lastRow = formattingContext.rows[this.rowIndex];
          if (lastRow && nodeContext.breakAfter) {
            lastRow.breakAfter = Break.resolveEffectiveBreakValue(
              lastRow.breakAfter,
              nodeContext.breakAfter,
            );
          }
        }
      } else if (display === "table-row") {
        this.endColumnsOfRow();
      }
      switch (display) {
        case "table-header-group":
        case "table-footer-group":
          if (this.inHeaderOrFooter) {
            this.inHeaderOrFooter = false;
            return Task.newResult(true);
          }
          break;
        case "table-row":
          if (!this.inHeaderOrFooter) {
            formattingContext.lastRowViewNode = nodeContext.viewNode as Element;
            this.inRow = false;
            // Capture row's own breakAfter for forced break detection
            const row = formattingContext.rows[this.rowIndex];
            if (row && nodeContext.breakAfter) {
              row.breakAfter = Break.resolveEffectiveBreakValue(
                row.breakAfter,
                nodeContext.breakAfter,
              );
            }
          }
          break;
        case "table-cell":
          if (!this.inHeaderOrFooter) {
            if (!this.inRow) {
              this.rowIndex++;
              this.columnIndex = 0;
              this.inRow = true;
              formattingContext.getRepetitiveElements().firstContentSourceNode ??=
                nodeContext.sourceNode as Element;
            }
            const elem = nodeContext.viewNode as Element;
            formattingContext.addCell(this.rowIndex, this.columnIndex, elem);
            this.columnIndex++;
            fixTableCellWrapperForBaseline(elem);
            // Propagate cell break values to the row for forced break detection
            const cellRow = formattingContext.rows[this.rowIndex];
            if (cellRow) {
              if (nodeContext.breakBefore) {
                cellRow.breakBefore = Break.resolveEffectiveBreakValue(
                  cellRow.breakBefore,
                  nodeContext.breakBefore,
                );
              }
              if (nodeContext.breakAfter) {
                cellRow.breakAfter = Break.resolveEffectiveBreakValue(
                  cellRow.breakAfter,
                  nodeContext.breakAfter,
                );
              }
            }
          }
          this.countColumns(nodeContext);
          break;
      }
    }
    return super.afterNonInlineElementNode(state);
  }

  private endColumnsOfRow(endOfRowGroup = false) {
    this.nextColumn = 0;
    this.remainingRowSpans = endOfRowGroup
      ? []
      : this.remainingRowSpans.map((n) => n - 1);
  }

  /**
   * Update the number of columns for a cell. (Issue #2884)
   */
  private countColumns(cellNodeContext: Vtree.NodeContext) {
    const { colSpan = 1, rowSpan = 1 } =
      cellNodeContext.viewNode as HTMLTableCellElement;
    while (this.remainingRowSpans[this.nextColumn] > 0) {
      this.nextColumn++;
    }
    // Columns that are only in the span of a header, as with colspan="100",
    // have no width in the automatic table layout.
    const countOnlyFirst =
      colSpan > 1 &&
      this.inHeaderOrFooter &&
      this.column.clientLayout.getElementComputedStyle(
        this.formattingContext.getRootViewNode(cellNodeContext) as Element,
      ).tableLayout !== "fixed";
    this.formattingContext.columnCount = Math.max(
      this.formattingContext.columnCount,
      this.nextColumn + (countOnlyFirst ? 1 : colSpan),
    );
    for (let i = 0; i < colSpan; i++) {
      // rowspan="0" is for the rest of the row group. The cell can overlap one
      // that spans more rows.
      this.remainingRowSpans[this.nextColumn] = Math.max(
        this.remainingRowSpans[this.nextColumn] ?? 0,
        rowSpan || Infinity,
      );
      this.nextColumn++;
    }
  }

  override startIgnoredTextNode(
    state: LayoutUtil.RenderedActiveLayoutIteratorState,
  ): void | Task.Result<boolean> {
    return this.peelOffFirstLetter(state);
  }

  override startNonElementNode(
    state: LayoutUtil.RenderedActiveLayoutIteratorState,
  ): void | Task.Result<boolean> {
    this.registerCheckPoint(state);
    return this.peelOffFirstLetter(state);
  }

  /**
   * End a `::first-letter` after the first letter (Issue #2548)
   */
  private peelOffFirstLetter(
    state: LayoutUtil.RenderedActiveLayoutIteratorState,
  ): Task.Result<boolean> {
    return this.column
      .maybePeelOff(state.nodeContext, 0)
      .thenAsync((nodeContext) => {
        if (nodeContext !== state.nodeContext) {
          if (this.checkPoints.at(-1)?.viewNode.parentNode === null) {
            // The text is moved out of ::first-letter
            this.checkPoints.pop();
          }
          state.nodeContext = nodeContext;
          if (VtreeImpl.asRenderedNodeContext(nodeContext)) {
            this.registerCheckPoint(state);
          }
        }
        return Task.newResult(true);
      });
  }

  override afterNonElementNode(
    state: LayoutUtil.RenderedActiveLayoutIteratorState,
  ): void | Task.Result<boolean> {
    this.registerCheckPoint(state);
  }

  override startInlineElementNode(
    state: LayoutUtil.RenderedActiveLayoutIteratorState,
  ): void | Task.Result<boolean> {
    this.registerCheckPoint(state);
  }

  override afterInlineElementNode(
    state: LayoutUtil.RenderedActiveLayoutIteratorState,
  ): void | Task.Result<boolean> {
    this.registerCheckPoint(state);
  }

  registerCheckPoint(state: LayoutUtil.RenderedActiveLayoutIteratorState) {
    const nodeContext = state.nodeContext;
    if (!LayoutHelper.isSpecialNodeContext(nodeContext)) {
      this.checkPoints.push(nodeContext.clone());
    }
  }

  postLayoutBlockContents(state: LayoutUtil.RenderedActiveLayoutIteratorState) {
    if (this.checkPoints.length > 0) {
      this.column.postLayoutBlock(state.nodeContext, this.checkPoints);
      this.checkPoints.forEach((checkPoint) => {
        this.checkLayoutConstraint(checkPoint);
      });
    }
    this.checkPoints = [];
  }

  /**
   * Do not lay out the rest of the table if the page is going to be laid out
   * again for a page float or footnote in the table. (Issue #2981)
   */
  private stopIfInvalidated(
    state: LayoutUtil.LayoutIteratorState,
    cont: boolean,
  ): Task.Result<boolean> {
    state.break = this.column.pageFloatLayoutContext.isInvalidated();
    return Task.newResult(cont);
  }

  private checkLayoutConstraint(nodeContext: Vtree.NodeContext): void {
    if (!this.column.layoutConstraint.allowLayout(nodeContext)) {
      // Finish collecting the table structure, then use fragmented layout to
      // enforce constraints such as a forbidden line-policy footnote anchor.
      this.violatesLayoutConstraint = true;
    }
  }
}

export class TableLayoutStrategy extends LayoutUtil.EdgeSkipper {
  private static ignoreList: { [key: string]: boolean } = {
    "table-caption": true,
    "table-column-group": true,
    "table-column": true,
  };
  inRow: boolean = false;
  currentRowIndex: number = -1;
  currentColumnIndex: number = 0;
  originalStopAtOverflow: boolean;
  inHeader: boolean = false;
  inFooter: boolean = false;
  private rowsBeforeFooter: Vtree.NodeContext | null = null;
  private didExtractRowSpanningCellBreakPositions: boolean = false;

  constructor(
    public readonly formattingContext: TableFormattingContext,
    public readonly column: Layout.Column,
  ) {
    super(true);
    this.originalStopAtOverflow = column.stopAtOverflow;
    column.stopAtOverflow = false;
  }

  override startNonInlineElementNode(
    state: LayoutUtil.RenderedActiveLayoutIteratorState,
  ): void | Task.Result<boolean> {
    if (TableLayoutStrategy.ignoreList[state.nodeContext.display]) {
      // The view from the first layout is used. The contents are skipped, too:
      // a footnote in a caption would lose its call. (Issue #2910)
      state.nodeContext.viewNode.remove();
      const nodeContextAfter = state.nodeContext.modify();
      nodeContextAfter.after = true;
      state.nodeContext = nodeContextAfter as Vtree.RenderedNodeContext;
      return Task.newResult(true);
    }
    const floatResult = layoutFloatOrFootnoteIfNeeded(this.column, state);
    if (floatResult) {
      return floatResult;
    }
    return super.startNonInlineElementNode(state);
  }

  resetColumn() {
    this.column.stopAtOverflow = this.originalStopAtOverflow;
  }

  getColSpanningCellWidth(cell: TableCell): number {
    const colWidths = this.formattingContext.colWidths;
    Asserts.assert(colWidths);
    let width = 0;
    for (let i = 0; i < cell.colSpan; i++) {
      width += colWidths[cell.anchorColumnIndex + i];
    }
    width += this.formattingContext.inlineBorderSpacing * (cell.colSpan - 1);
    return width;
  }

  layoutCell(
    cell: TableCell,
    cellNodeContext: Vtree.NodeContext,
    startChunkPosition: Vtree.ChunkPosition,
    startPosition: BrokenTableCellPosition | null,
  ): Task.Result<boolean> {
    const rowIndex = cell.rowIndex;
    const columnIndex = cell.columnIndex;
    const colSpan = cell.colSpan;
    const cellViewNode = cellNodeContext.viewNode as HTMLTableCellElement;
    if (cellViewNode.rowSpan === 0) {
      cellViewNode.rowSpan = cell.rowSpan;
    }
    if (colSpan > 1) {
      Base.setCSSProperty(cellViewNode, "box-sizing", "border-box");
      Base.setCSSProperty(
        cellViewNode,
        this.formattingContext.vertical ? "height" : "width",
        `${this.getColSpanningCellWidth(cell)}px`,
      );
    }
    const pseudoColumnContainer =
      cellViewNode.ownerDocument.createElement("div");
    cellViewNode.appendChild(pseudoColumnContainer);
    const cellFragment = new TableCellFragment(
      this.column,
      pseudoColumnContainer,
      cellNodeContext,
      startPosition,
    );
    this.formattingContext.addCellFragment(rowIndex, columnIndex, cellFragment);
    if (
      startChunkPosition.primary.steps.length === 1 &&
      startChunkPosition.primary.after
    ) {
      // Contents of the cell have ended in the previous fragment
      cellFragment.empty = true;
      const cellElement = cellNodeContext.sourceNode as Element;
      if (
        !cellElement.firstElementChild &&
        !/[^ \t\r\n\f]/.test(cellElement.textContent)
      ) {
        // The template for table cells is not used here. Let
        // `hideEmptyTableCells()` find the cell. (Issue #2581)
        pseudoColumnContainer.className =
          LayoutHelper.TABLE_CELL_CONTAINER.slice(1);
      }
    }
    const { style } = cellViewNode as HTMLElement;
    const { verticalAlign } = style;
    return cellFragment.pseudoColumn
      .layout(startChunkPosition, true)
      .thenAsync((endPosition) => {
        // It can have been changed by layoutPageFloat().
        style.verticalAlign = verticalAlign;
        const { pageBreakType, breakPositions } =
          cellFragment.pseudoColumn.getColumn();
        cellFragment.hasForcedBreak = !!endPosition && !!pageBreakType;
        cellFragment.hasForcedBreakInside =
          cellFragment.hasForcedBreak ||
          breakPositions.some(
            (bp) =>
              bp instanceof InsideTableRowBreakPosition &&
              bp.getCellFragments().some((cf) => cf.hasForcedBreakInside),
          );
        fixTableCellWrapperForBaseline(cellViewNode);
        return Task.newResult(true);
      });
  }

  /**
   * Find the break position for the cell at the given slot index.
   * Returns the break position and its index in cellBreakPositions, or null if not found.
   * Uses sourceNode matching instead of sequential index to support layout retry (issue #1663).
   */
  findBrokenCellAtSlot(
    slotIndex: number,
    nodeContext: Vtree.NodeContext,
  ): { position: BrokenTableCellPosition; index: number } | null {
    const cellBreakPositions = this.formattingContext.cellBreakPositions;
    for (let i = 0; i < cellBreakPositions.length; i++) {
      const p = cellBreakPositions[i];
      if (
        p.cell.anchorColumnIndex === slotIndex &&
        isSameSourceNode(
          p.cellNodePosition.steps[0].node,
          p.cellNodePosition.steps[0].shadowContext?.owner,
          nodeContext,
        )
      ) {
        return { position: p, index: i };
      }
    }
    return null;
  }

  private extractRowSpanningCellBreakPositions(): BrokenTableCellPosition[][] {
    if (this.didExtractRowSpanningCellBreakPositions) {
      return [];
    }
    const cellBreakPositions = this.formattingContext.cellBreakPositions;
    if (cellBreakPositions.length === 0) {
      return [];
    }
    const rowSpanningCellBreakPositions: BrokenTableCellPosition[][] = [];
    cellBreakPositions.forEach((p) => {
      const cell = p.cell;
      const rowIndex = cell.rowIndex;
      // Only extract cells that actually span into the current row
      // (i.e., rowIndex < currentRowIndex AND rowIndex + rowSpan > currentRowIndex)
      // Fix for issue #1663: Don't extract cells that are entirely in previous rows
      if (
        rowIndex < this.currentRowIndex &&
        rowIndex + cell.rowSpan > this.currentRowIndex
      ) {
        let arr = rowSpanningCellBreakPositions[rowIndex];
        if (!arr) {
          arr = rowSpanningCellBreakPositions[rowIndex] = [];
        }
        arr.push(p);
      }
    });
    this.didExtractRowSpanningCellBreakPositions =
      rowSpanningCellBreakPositions.length > 0;
    return rowSpanningCellBreakPositions;
  }

  layoutRowSpanningCellsFromPreviousFragment(
    state: LayoutUtil.RenderedActiveLayoutIteratorState,
  ): Task.Result<boolean> {
    const formattingContext = this.formattingContext;
    const rowSpanningCellBreakPositions =
      this.extractRowSpanningCellBreakPositions();
    const rowCount = rowSpanningCellBreakPositions.reduce((s) => s + 1, 0);
    if (rowCount === 0) {
      return Task.newResult(true);
    }
    const layoutContext = this.column.layoutContext;
    const currentRow = state.nodeContext;
    currentRow.viewNode.remove();
    const frame = Task.newFrame<boolean>(
      "layoutRowSpanningCellsFromPreviousFragment",
    );
    let cont = Task.newResult(true);
    let spanningCellRowIndex = 0;
    const occupiedSlotIndices: number[] = [];
    rowSpanningCellBreakPositions.forEach((rowCellBreakPositions) => {
      cont = cont.thenAsync(() => {
        // Is it always correct to assume steps[1] to be the row?
        // A table row under layout always sits below its table element context.
        const rowNodeContext = VtreeImpl.makeNodeContextFromNodePositionStep(
          rowCellBreakPositions[0].cellNodePosition.steps[1],
          (currentRow as Vtree.ChildNodeContext).parent,
        );
        return layoutContext.setCurrent(rowNodeContext, false).thenAsync(() => {
          // the row was rendered in the previous fragment and re-renders here
          const rowElementContext =
            VtreeImpl.asElementNodeContext(rowNodeContext);
          Asserts.assert(rowElementContext);
          const rowViewNode = rowElementContext.viewNode;
          let cont1 = Task.newResult(true);
          let columnIndex = 0;

          function addDummyCellUntil(upperColumnIndex) {
            while (columnIndex < upperColumnIndex) {
              if (!occupiedSlotIndices.includes(columnIndex)) {
                const dummy = rowViewNode.ownerDocument.createElement("td");
                Base.setCSSProperty(dummy, "padding", "0");
                rowViewNode.appendChild(dummy);
              }
              columnIndex++;
            }
          }
          rowCellBreakPositions.forEach((cellBreakPosition) => {
            cont1 = cont1.thenAsync(() => {
              const cell = cellBreakPosition.cell;
              addDummyCellUntil(cell.anchorColumnIndex);
              const cellNodePosition = cellBreakPosition.cellNodePosition;
              const cellNodeContext =
                VtreeImpl.makeNodeContextFromNodePositionStep(
                  cellNodePosition.steps[0],
                  rowNodeContext,
                );
              cellNodeContext.offsetInNode = cellNodePosition.offsetInNode;
              cellNodeContext.after = cellNodePosition.after;
              cellNodeContext.fragmentIndex =
                cellNodePosition.steps[0].fragmentIndex + 1;
              return layoutContext
                .setCurrent(cellNodeContext, false)
                .thenAsync(() => {
                  const breakChunkPosition =
                    cellBreakPosition.breakChunkPosition;
                  for (let i = 0; i < cell.colSpan; i++) {
                    occupiedSlotIndices.push(columnIndex + i);
                  }
                  columnIndex += cell.colSpan;
                  return this.layoutCell(
                    cell,
                    cellNodeContext,
                    breakChunkPosition,
                    cellBreakPosition,
                  ).thenAsync(() => {
                    (cellNodeContext.viewNode as HTMLTableCellElement).rowSpan =
                      cell.rowIndex +
                      cell.rowSpan -
                      this.currentRowIndex +
                      rowCount -
                      spanningCellRowIndex;
                    return Task.newResult(true);
                  });
                });
            });
          });
          return cont1.thenAsync(() => {
            addDummyCellUntil(formattingContext.columnCount);
            spanningCellRowIndex++;
            return Task.newResult(true);
          });
        });
      });
    });
    cont.then(() => {
      layoutContext
        .setCurrent(currentRow, true, state.atUnforcedBreak)
        .then(() => {
          frame.finish(true);
        });
    });
    return frame.result();
  }

  startTableRow(
    state: LayoutUtil.RenderedActiveLayoutIteratorState,
  ): Task.Result<boolean> {
    if (this.inHeader || this.inFooter) {
      return Task.newResult(true);
    }
    if (this.column.pageFloatLayoutContext.isInvalidated()) {
      // Do not lay out the rest of the table if the page is going to be laid
      // out again for a page float or footnote in the rows before. (Issue #3048)
      this.resetColumn();
      state.break = true;
      return Task.newResult(true);
    }
    const nodeContext = state.nodeContext;
    const formattingContext = this.formattingContext;
    if (this.currentRowIndex < 0) {
      this.currentRowIndex = formattingContext.findRowIndex(nodeContext);
    } else {
      this.currentRowIndex++;
    }
    this.currentColumnIndex = 0;
    this.inRow = true;
    return this.layoutRowSpanningCellsFromPreviousFragment(state).thenAsync(
      () => {
        this.registerCellFragmentIndex();

        // Merge pre-collected cell/row break values with state.breakAtTheEdge,
        // except avoid-page or avoid-column if it does not apply here
        let breakAtEdge = state.breakAtTheEdge;
        if (this.currentRowIndex > 0) {
          const prevRow = formattingContext.rows[this.currentRowIndex - 1];
          breakAtEdge = Break.resolveEffectiveBreakValue(
            breakAtEdge,
            getApplicableBreakValue(prevRow?.breakAfter, this.column),
          );
        }
        const currentRow = formattingContext.rows[this.currentRowIndex];
        breakAtEdge = Break.resolveEffectiveBreakValue(
          breakAtEdge,
          getApplicableBreakValue(currentRow?.breakBefore, this.column),
        );

        // Check for forced break before this row
        if (!state.leadingEdge && Break.isForcedBreakValue(breakAtEdge)) {
          const { breakPositions } = this.column;
          const previousBreakPosition = breakPositions.at(-1);
          this.column.checkOverflowAndSaveEdgeAndBreakPosition(
            state.lastAfterNodeContext,
            null,
            true,
            breakAtEdge,
          );
          const breakPosition = breakPositions.at(-1);
          if (breakPosition !== previousBreakPosition) {
            // For the outer cell if this is a nested table
            breakPosition.forcedBreakType = breakAtEdge;
          }
          nodeContext.viewNode?.remove();
          // Set block-end box-break flags on the table and its ancestors
          // since doFinishBreak skips finishBreak when pageBreakType is set
          if (state.lastAfterNodeContext) {
            this.column.layoutContext.processFragmentedBlockEdge(
              state.lastAfterNodeContext,
              this.column,
            );
          }
          this.column.pageBreakType = breakAtEdge;
          // The rows before the break must not be laid out again from the last
          // position, which is before the table. (Issue #2961)
          this.column.lastAfterPosition = null;
          this.resetColumn();
          state.break = true;
          return Task.newResult(true);
        }

        const overflown = this.column.checkOverflowAndSaveEdgeAndBreakPosition(
          state.lastAfterNodeContext,
          null,
          true,
          breakAtEdge,
        );
        if (
          overflown &&
          formattingContext.getRowSpanningCellsOverflowingTheRow(
            this.currentRowIndex - 1,
          ).length === 0
        ) {
          this.resetColumn();
          nodeContext.overflow = true;
          state.break = true;
        }
        return Task.newResult(true);
      },
    );
  }

  private registerCellFragmentIndex() {
    const cells = this.formattingContext.getRowByIndex(
      this.currentRowIndex,
    ).cells;
    cells.forEach((cell) => {
      // Use proper lookup by cell reference instead of array index,
      // since cellBreakPositions may contain entries from multiple rows
      // after the fix for issue #1663.
      const cellBreakPosition = this.formattingContext.cellBreakPositions.find(
        (p) => p.cell === cell,
      );
      const tdNodeStep = cellBreakPosition?.cellNodePosition.steps[0];
      // Pseudo-elements have no offset, as in ViewFactory.createElementView()
      if (tdNodeStep && !tdNodeStep.shadowContext) {
        const offset = (
          this.column.layoutContext as Vgen.ViewFactory
        ).xmldoc.getElementOffset(tdNodeStep.node as Element);
        Layout.registerFragmentIndex(offset, tdNodeStep.fragmentIndex + 1, 1);
      }
    });
  }

  startTableCell(
    state: LayoutUtil.RenderedActiveLayoutIteratorState,
  ): Task.Result<boolean> {
    if (this.inHeader || this.inFooter) {
      return Task.newResult(true);
    }
    const nodeContext = state.nodeContext;
    if (!this.inRow) {
      if (this.currentRowIndex < 0) {
        this.currentRowIndex = 0;
      } else {
        this.currentRowIndex++;
      }
      this.currentColumnIndex = 0;
      this.inRow = true;
    }
    const cell = this.formattingContext.getRowByIndex(this.currentRowIndex)
      .cells[this.currentColumnIndex];
    if (!cell) {
      // Fix for Issue #712
      state.break = true;
      return Task.newResult(true);
    }
    const afterNodeContext = nodeContext.copy().modify();
    afterNodeContext.after = true;
    state.nodeContext = afterNodeContext;
    const frame = Task.newFrame<boolean>("startTableCell");
    let cont: Task.Result<Vtree.ChunkPosition>;
    // Use sourceNode matching instead of sequential index to support layout retry (issue #1663)
    const brokenCell = this.findBrokenCellAtSlot(
      cell.anchorColumnIndex,
      nodeContext,
    );
    if (brokenCell) {
      const cellBreakPosition = brokenCell.position;
      // Remove the consumed entry from cellBreakPositions so that
      // subsequent rows are not affected by stale entries.
      // (Old code used cellBreakPositions.shift() which consumed entries.)
      this.formattingContext.cellBreakPositions.splice(brokenCell.index, 1);
      nodeContext.fragmentIndex =
        cellBreakPosition.cellNodePosition.steps[0].fragmentIndex + 1;
      cont = Task.newResult(cellBreakPosition.breakChunkPosition);
    } else {
      cont = this.column
        .nextInTree(nodeContext, state.atUnforcedBreak)
        .thenAsync((nextNodeContext) => {
          const nextViewNode = nextNodeContext.viewNode;
          if (nextViewNode) {
            nodeContext.viewNode.removeChild(nextViewNode);
          }
          const startNodePosition = VtreeImpl.newNodePositionFromNodeContext(
            nextNodeContext,
            0,
          );
          return Task.newResult(new VtreeImpl.ChunkPosition(startNodePosition));
        });
    }
    cont.then((startChunkPosition) => {
      Asserts.assert(nodeContext);
      this.layoutCell(
        cell,
        nodeContext,
        startChunkPosition,
        brokenCell?.position ?? null,
      ).then(() => {
        this.afterNonInlineElementNode(state);
        this.currentColumnIndex++;
        frame.finish(true);
      });
    });
    return frame.result();
  }

  startNonInlineBox(
    state: LayoutUtil.RenderedActiveLayoutIteratorState,
  ): Task.Result<boolean> {
    const r = skipNestedTable(
      state,
      getTableFormattingContext(this.formattingContext),
      this.column,
    );
    if (r) {
      return r;
    }
    const nodeContext = state.nodeContext;
    const repetitiveElements = this.formattingContext.getRepetitiveElements();
    const display = nodeContext.display;
    if (
      display === "table-header-group" &&
      repetitiveElements &&
      repetitiveElements.isHeaderSourceNode(nodeContext.sourceNode)
    ) {
      this.inHeader = true;
      return Task.newResult(true);
    } else if (
      display === "table-footer-group" &&
      repetitiveElements &&
      repetitiveElements.isFooterSourceNode(nodeContext.sourceNode)
    ) {
      this.inFooter = true;
      this.rowsBeforeFooter = state.lastAfterNodeContext;
      return Task.newResult(true);
    } else if (display === "table-row") {
      return this.startTableRow(state);
    } else if (display === "table-cell") {
      return this.startTableCell(state);
    } else {
      return Task.newResult(true);
    }
  }

  /**
   * A row without cells can have the end of cells of the rows before it, which
   * may be divided there. (Issue #2916)
   */
  override endEmptyNonInlineBox(
    state: LayoutUtil.RenderedActiveLayoutIteratorState,
  ): Task.Result<boolean> {
    return this.endNonInlineBox(state);
  }

  endNonInlineBox(
    state: LayoutUtil.RenderedActiveLayoutIteratorState,
  ): Task.Result<boolean> {
    const nodeContext = state.nodeContext;
    const display = nodeContext.display;
    if (display === "table-row") {
      this.inRow = false;
      if (!this.inHeader && !this.inFooter) {
        const beforeNodeContext = nodeContext.copy().modify();
        beforeNodeContext.after = false;
        const bp = new InsideTableRowBreakPosition(
          this.currentRowIndex,
          beforeNodeContext,
          this.formattingContext,
        );
        this.column.breakPositions.push(bp);
      }
    }
    return Task.newResult(true);
  }

  afterNonInlineElementNode(
    state: LayoutUtil.RenderedActiveLayoutIteratorState,
  ): void | Task.Result<boolean> {
    const nodeContext = state.nodeContext;
    const repetitiveElements = this.formattingContext.getRepetitiveElements();
    const display = nodeContext.display;
    if (display === "table-header-group") {
      if (
        repetitiveElements &&
        !repetitiveElements.allowInsertRepeatitiveElements &&
        repetitiveElements.isHeaderSourceNode(nodeContext.sourceNode)
      ) {
        this.inHeader = false;
        const keptInView =
          !repetitiveElements.isSkipHeader &&
          isHeaderKeptInView(this.column, nodeContext.viewNode) &&
          RepetitiveElementImpl.keepHeaderInView(
            this.formattingContext,
            nodeContext.viewNode as Element,
          );
        if (!keptInView) {
          nodeContext.viewNode.remove();
        }
      } else {
        Base.setCSSProperty(
          nodeContext.viewNode as Element,
          "display",
          "table-row-group",
        );
      }
    } else if (display === "table-footer-group") {
      if (
        repetitiveElements &&
        !repetitiveElements.allowInsertRepeatitiveElements &&
        repetitiveElements.isFooterSourceNode(nodeContext.sourceNode)
      ) {
        this.inFooter = false;
        nodeContext.viewNode.remove();
        const rowsBefore = this.rowsBeforeFooter;
        if (rowsBefore && !LayoutHelper.isOrphan(rowsBefore.viewNode)) {
          // The footer is between row groups. As it is not in the view, a break
          // before the next row is after the rows before the footer.
          const cont = super.afterNonInlineElementNode(state);
          const pending =
            cont && cont.isPending() ? cont : Task.newResult(true);
          return pending.thenAsync(() => {
            state.lastAfterNodeContext = rowsBefore;
            return Task.newResult(true);
          });
        }
      } else {
        Base.setCSSProperty(
          nodeContext.viewNode as Element,
          "display",
          "table-row-group",
        );
      }
    }
    if (nodeContext.sourceNode === this.formattingContext.tableSourceNode) {
      resolvePercentagesInTableCells(
        [this.formattingContext.getRootViewNode(nodeContext) as Element],
        nodeContext,
        this.column,
      );
      nodeContext.overflow = this.column.checkOverflowAndSaveEdge(
        nodeContext,
        null,
      );
      this.formattingContext.propagateBreakAfter(nodeContext);
      nodeContext.breakAfter = getApplicableBreakValue(
        nodeContext.breakAfter,
        this.column,
      );
      this.resetColumn();
      state.break = true;
    } else if (display === "table-row" && !this.inHeader && !this.inFooter) {
      const cont = super.afterNonInlineElementNode(state);
      const pending = cont && cont.isPending() ? cont : Task.newResult(true);
      return pending.thenAsync(() => {
        if (!state.break) {
          // A rowspan can be larger than the number of rows in the row group.
          const nextRow = this.formattingContext.rows[this.currentRowIndex + 1];
          const isLastRowInGroup =
            nextRow?.sourceNode?.parentNode !==
            nodeContext.sourceNode.parentNode;
          const endsInThisRow = (cell: TableCell) =>
            isLastRowInGroup ||
            cell.rowIndex + cell.rowSpan - 1 === this.currentRowIndex;
          const cells = this.formattingContext
            .getCellsFallingOnRow(this.currentRowIndex)
            .filter(endsInThisRow)
            .map((cell) => this.formattingContext.getCellFragmentOfCell(cell))
            .filter((fragment) => !!fragment)
            .map((fragment) => fragment.cellNodeContext.viewNode as Element);
          resolvePercentagesInTableCells(cells, nodeContext, this.column);
          const overflown = this.column.checkOverflowAndSaveEdge(
            nodeContext,
            null,
          );
          // Pseudo-columns render beyond denied checkpoints to collect cell
          // breaks. Propagate those constraints even when the row fits.
          const overflownInsideCell = this.formattingContext
            .getCellsFallingOnRow(this.currentRowIndex)
            .some((cell) => {
              const fragment =
                this.formattingContext.getCellFragmentOfCell(cell);
              const pseudoColumn = fragment?.pseudoColumn.getColumn();
              if (
                (fragment?.hasForcedBreak ||
                  pseudoColumn?.breakPositions.some(
                    (bp) => bp.isContentOverflown,
                  )) &&
                endsInThisRow(cell)
              ) {
                // For the outer cell if this is a nested table
                this.column.breakPositions.at(-1).isContentOverflown = true;
                return true;
              }
              return pseudoColumn?.breakPositions.some(
                (position) =>
                  position instanceof Layout.BoxBreakPosition &&
                  position.checkPoints.some(
                    (point) =>
                      point.overflow &&
                      !pseudoColumn.layoutConstraint.allowLayout(point),
                  ),
              );
            });
          const repetitiveElements =
            this.formattingContext.getRepetitiveElements();
          const overflownDueToRepetitiveElements =
            this.column.nodeContextOverflowingDueToRepetitiveElements ===
            nodeContext;
          // Keep this guard broad. During repetitive-element retry passes the
          // footer may already be marked skipped in the current state even
          // though footer dropping is still the mechanism that resolves the
          // overflow for this table fragment.
          const canResolveByDroppingFooter =
            !overflown &&
            !overflownInsideCell &&
            overflownDueToRepetitiveElements &&
            !!repetitiveElements?.isFooterRegistered();
          if (
            overflown ||
            overflownInsideCell ||
            overflownDueToRepetitiveElements
          ) {
            // Catch row overflow as soon as the row finishes; otherwise the
            // next row start detects it one row too late and content can drift
            // into the page margin before the break is taken. (Issue #1902)
            if (
              !canResolveByDroppingFooter &&
              (overflownInsideCell ||
                this.formattingContext.getRowSpanningCellsOverflowingTheRow(
                  this.currentRowIndex,
                ).length === 0)
            ) {
              this.resetColumn();
              nodeContext.overflow = true;
              state.break = true;
            }
          }
        }
        return Task.newResult(true);
      });
    } else {
      return super.afterNonInlineElementNode(state);
    }
    return Task.newResult(true);
  }
}

type TableLayoutOption = {
  calculateBreakPositionsInside: boolean;
};
type TableLayoutOptionCacheEntry = {
  root: Node;
  shadowOwner: Element | undefined;
  tableLayoutOption: TableLayoutOption;
};
const tableLayoutOptionCache: TableLayoutOptionCacheEntry[] = [];

/**
 * Whether the node, with the owner of its shadow tree if it is in one, is the
 * source node of the node context. A pseudo-element is created anew each time
 * the element that owns it is laid out, so it is identified by that element and
 * the pseudo-element name, as in ViewFactory.isSameNodePositionStep().
 * Otherwise the layout option of a table would never be found when the layout
 * rejected by EntireTableLayoutConstraint is retried, and the same layout would
 * be rejected and retried forever. (Issue #2405) The anonymous rows of all row
 * groups have the same source node. (Issue #2936)
 */
function isSameSourceNode(
  node: Node | null,
  shadowOwner: Element | null | undefined,
  { sourceNode, shadowContext }: Vtree.NodeContext,
): boolean {
  if (!node || (shadowOwner ?? null) !== (shadowContext?.owner ?? null)) {
    return false;
  }
  if (node === sourceNode || !shadowContext) {
    return node === sourceNode;
  }
  const pseudoName = PseudoElement.getPseudoName(node as Element);
  return (
    !!pseudoName &&
    pseudoName === PseudoElement.getPseudoName(sourceNode as Element)
  );
}

/**
 * Returns the layout option for the table at the node context and removes it
 * from the cache.
 */
function takeTableLayoutOption(
  tableNodeContext: Vtree.NodeContext,
): TableLayoutOption | null {
  const i = tableLayoutOptionCache.findIndex((entry) =>
    isSameSourceNode(entry.root, entry.shadowOwner, tableNodeContext),
  );
  if (i < 0) {
    return null;
  }
  return tableLayoutOptionCache.splice(i, 1)[0].tableLayoutOption;
}

export class TableLayoutProcessor implements LayoutProcessor.LayoutProcessor {
  private layoutEntireTable(
    nodeContext: Vtree.NodeContext,
    column: Layout.Column,
  ): Task.Result<{
    nodeContext: Vtree.NodeContext | null;
    violatesLayoutConstraint: boolean;
  }> {
    const formattingContext = getTableFormattingContext(
      nodeContext.formattingContext,
    );
    const strategy = new EntireTableLayoutStrategy(formattingContext, column);
    const { layoutContext } = column;
    const iterator = new LayoutUtil.LayoutIterator(strategy, layoutContext);
    // The break values of the rows collected here are used in other columns
    // too. (Issue #584)
    const { ignoredAvoidBreakValue } = layoutContext;
    layoutContext.ignoredAvoidBreakValue = null;
    return iterator.iterate(nodeContext).thenAsync((nodeContextAfter) => {
      layoutContext.ignoredAvoidBreakValue = ignoredAvoidBreakValue;
      if (nodeContextAfter) {
        nodeContextAfter.breakAfter = getApplicableBreakValue(
          nodeContextAfter.breakAfter,
          column,
        );
      }
      return Task.newResult({
        nodeContext: nodeContextAfter,
        violatesLayoutConstraint: strategy.violatesLayoutConstraint,
      });
    });
  }

  private getColumnWidths(
    tableElement: Element,
    columnCount: number,
    writingMode: string,
    clientLayout: Vtree.ClientLayout,
  ): number[] {
    const vertical = writingMode !== "horizontal-tb";
    const doc = tableElement.ownerDocument;
    // In its own row group, where no cell of the rows before it can span the
    // dummy row (Issue #2928)
    const dummyRowGroup = tableElement.appendChild(doc.createElement("tbody"));
    const dummyRow = dummyRowGroup.appendChild(doc.createElement("tr"));
    const dummyCells: HTMLTableCellElement[] = [];
    for (let i = 0; i < columnCount; i++) {
      const cell = doc.createElement("td");
      // Columns that are only in the span of a header can have no width
      cell.style.padding = "0";
      dummyRow.appendChild(cell);
      dummyCells.push(cell);
    }
    const colWidths = dummyCells.map((cell) => {
      const rect = LayoutHelper.getElementClientRectAdjusted(
        clientLayout,
        cell,
        writingMode,
      );
      const width = vertical ? rect["height"] : rect["width"];
      // Workaround for issue #958
      // Non-integer width causes problem, so return rounded-up value.
      return Math.ceil(width);
    });
    dummyRowGroup.remove();
    return colWidths;
  }

  private getColGroupElements(tableElement: Element): Element[] {
    const colGroups: Element[] = [];
    let child = tableElement.firstElementChild;
    while (child) {
      if (child.localName === "colgroup") {
        colGroups.push(child);
      }
      child = child.nextElementSibling;
    }
    return colGroups;
  }

  private normalizeAndGetColElements(colGroups: Element[]): Element[] {
    const cols: Element[] = [];
    colGroups.forEach((colGroup) => {
      // Replace colgroup[span=n] with colgroup with n col elements
      let span = (colGroup as any).span;
      colGroup.removeAttribute("span");
      let col = colGroup.firstElementChild;
      while (col) {
        if (col.localName === "col") {
          // Replace col[span=n] with n col elements
          let s = (col as any).span;
          col.removeAttribute("span");
          span -= s;
          while (s-- > 1) {
            const cloned = col.cloneNode(true) as Element;
            colGroup.insertBefore(cloned, col);
            cols.push(cloned);
          }
          cols.push(col);
        }
        col = col.nextElementSibling;
      }
      while (span-- > 0) {
        col = colGroup.ownerDocument.createElement("col");
        colGroup.appendChild(col);
        cols.push(col);
      }
    });
    return cols;
  }

  private addMissingColElements(
    cols: Element[],
    colGroups: Element[],
    columnCount: number,
    tableElement: Element,
  ) {
    if (cols.length < columnCount) {
      const colGroup = tableElement.ownerDocument.createElement("colgroup");
      colGroups.push(colGroup);
      for (let i = cols.length; i < columnCount; i++) {
        const col = tableElement.ownerDocument.createElement("col");
        colGroup.appendChild(col);
        cols.push(col);
      }
    }
  }

  /**
   * Measure width of columns and normalize colgroup and col elements so that
   * each column has a corresponding col element with the width specified.
   */
  normalizeColGroups(
    formattingContext: TableFormattingContext,
    tableElement: Element,
    column: Layout.Column,
  ) {
    const vertical = formattingContext.vertical;
    const lastRow = formattingContext.lastRowViewNode;
    if (!lastRow) {
      return;
    }
    formattingContext.lastRowViewNode = null;
    const doc = lastRow.ownerDocument;
    const fragment = doc.createDocumentFragment();

    // Count columns
    const columnCount = formattingContext.columnCount;
    if (!(columnCount > 0)) {
      formattingContext.colGroups = fragment;
      return;
    }

    // Measure column widths
    const colWidths = (formattingContext.colWidths = this.getColumnWidths(
      tableElement,
      columnCount,
      formattingContext.writingMode,
      column.clientLayout,
    ));

    // Normalize colgroup and col elements
    const colGroups = this.getColGroupElements(tableElement);
    const cols = this.normalizeAndGetColElements(colGroups);

    // Add missing col elements for remaining columns
    this.addMissingColElements(cols, colGroups, columnCount, tableElement);

    // Assign width to col elements
    cols.forEach((col, i) => {
      // WebKit gives columns with 0px a width of 16px in some cases.
      Base.setCSSProperty(
        col,
        vertical ? "height" : "width",
        `${colWidths[i] === 0 ? 0.01 : colWidths[i]}px`,
      );
    });
    colGroups.forEach((colGroup) => {
      fragment.appendChild(colGroup.cloneNode(true));
    });
    formattingContext.colGroups = fragment;
  }

  doInitialLayout(
    nodeContext: Vtree.NodeContext,
    column: Layout.Column,
  ): Task.Result<Vtree.NodeContext | null> {
    const formattingContext = getTableFormattingContext(
      nodeContext.formattingContext,
    );
    formattingContext.writingMode = nodeContext.writingMode;
    formattingContext.vertical = nodeContext.vertical;
    formattingContext.initializeRepetitiveElements(nodeContext.writingMode);
    const tableLayoutOption = takeTableLayoutOption(nodeContext);
    const frame = Task.newFrame<Vtree.NodeContext | null>(
      "TableLayoutProcessor.doInitialLayout",
    );
    const initialNodeContext = nodeContext.copy();
    this.layoutEntireTable(nodeContext, column).then((result) => {
      const nodeContextAfter = result.nodeContext;
      if (column.pageFloatLayoutContext.isInvalidated()) {
        frame.finish(nodeContextAfter);
        return;
      }
      const tableElement = nodeContextAfter.viewNode as Element;

      // CSS 2.1 §13.3.3: The first row's break-before propagates to the
      // table.  If the first row has a forced break-before and the table is
      // not at the leading edge of the page/column, trigger a page break
      // before the table so it moves to the next page.
      const firstRow = formattingContext.rows[0];
      if (
        firstRow &&
        Break.isForcedBreakValue(firstRow.breakBefore) &&
        this.hasInFlowContentBefore(tableElement, column)
      ) {
        tableElement.parentNode?.removeChild(tableElement);
        column.pageBreakType = firstRow.breakBefore;
        // The same applies to text right before the table. (Issue #2961)
        column.lastAfterPosition = null;
        frame.finish(initialNodeContext);
        return;
      }

      const tableBBox = LayoutHelper.getElementClientRectAdjusted(
        column.clientLayout,
        tableElement,
        column.writingMode,
      );
      const offset =
        column.getBoxDir() *
        BreakPosition.calculateOffset(
          nodeContext,
          column.collectElementsOffset(),
        ).current;
      const edge = column.getAfterEdge(tableBBox) + offset;
      if (
        !column.isOverflown(edge) &&
        !result.violatesLayoutConstraint &&
        (!tableLayoutOption ||
          !tableLayoutOption.calculateBreakPositionsInside) &&
        !this.hasForcedBreakInRows(formattingContext) &&
        !this.hasForcedBreakInCells(tableElement) &&
        !this.hasUnfinishedFirstLine(tableElement) &&
        !this.hasContentPastPageEnd(tableElement, column, offset)
      ) {
        column.breakPositions.push(
          new EntireTableBreakPosition(initialNodeContext),
        );
        frame.finish(nodeContextAfter);
        return;
      }
      this.normalizeColGroups(formattingContext, tableElement, column);
      frame.finish(null);
    });
    return frame.result();
  }

  /**
   * Check if a `::first-line` in the table includes more than one line. It is
   * ended after the first line only when the cells are laid out separately.
   * One without a style is left to the browser. (Issue #2499, Issue #2507)
   */
  private hasUnfinishedFirstLine(tableElement: Element): boolean {
    return [
      ...tableElement.querySelectorAll(
        `[${PseudoElement.PSEUDO_ATTR}="first-line"][style]`,
      ),
    ].some((firstLine) => firstLine.getClientRects().length > 1);
  }

  /**
   * Check if a box with a specified block size in a table that ends within the
   * page has content past the end of the page. (Issue #2708)
   * @param offset for the repeated elements after the table
   */
  private hasContentPastPageEnd(
    tableElement: Element,
    column: Layout.Column,
    offset: number,
  ): boolean {
    const { vertical, clientLayout, writingMode } = column;
    const boxes = tableElement.querySelectorAll<HTMLElement>(
      `[style*="${vertical ? "width" : "height"}"]`,
    );
    return [...boxes].some((box) => {
      if (
        !LayoutHelper.canContentExceedBlockSize(box, vertical, clientLayout)
      ) {
        return false;
      }
      return RangeClientRects.getLayoutClientRectsOfNodeContents(
        clientLayout,
        box,
      ).some((rect) => {
        LayoutHelper.adjustRectForColumnBreaking(rect, writingMode);
        return column.isOverflown(column.getAfterEdge(rect) + offset);
      });
    });
  }

  /**
   * Check if any row inside the table has a forced break value
   * (propagated from cells or set on the row itself).
   */
  private hasForcedBreakInRows(
    formattingContext: TableFormattingContext,
  ): boolean {
    for (let i = 0; i < formattingContext.rows.length; i++) {
      const row = formattingContext.rows[i];
      if (!row) continue;
      // Skip the first row's breakBefore (break before the table, not inside)
      if (i > 0 && Break.isForcedBreakValue(row.breakBefore)) {
        return true;
      }
      // Skip the last row's breakAfter (break after the table, not inside)
      if (
        i < formattingContext.rows.length - 1 &&
        Break.isForcedBreakValue(row.breakAfter)
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Check if the content of any cell has a forced break, which is `column` in
   * the view (see ViewFactory.createElementView()).
   */
  private hasForcedBreakInCells(tableElement: Element): boolean {
    const inCell = `${LayoutHelper.TABLE_CELL_CONTAINER} [style*="break-`;
    return !!tableElement.querySelector(
      `${inCell}before: column"], ${inCell}after: column"]`,
    );
  }

  /**
   * Check if there is any in-flow content before the given view node.
   * Walks previous siblings at each ancestor level (up to the column root)
   * to determine whether the table is at the leading edge of the
   * page/column.
   */
  private hasInFlowContentBefore(
    viewNode: Node,
    column: Layout.Column,
  ): boolean {
    let node: Node | null = viewNode;
    while (node && node !== column.element) {
      let sibling = node.previousSibling;
      while (sibling) {
        if (sibling.nodeType === 1 && !LayoutHelper.isOutOfFlow(sibling)) {
          return true;
        }
        if (sibling.nodeType === 3 && !VtreeImpl.canIgnore(sibling)) {
          return true;
        }
        sibling = sibling.previousSibling;
      }
      node = node.parentNode;
    }
    return false;
  }

  addCaptions(
    formattingContext: TableFormattingContext,
    rootViewNode: Element,
    firstChild: Node | null,
    page: VtreeImpl.Page,
  ) {
    const isContinued = formattingContext.topCaptionsPlaced;
    formattingContext.bottomCaptionViews = [];
    for (const caption of formattingContext.captions) {
      const isAtTop = caption.side === "top";
      if (isAtTop && isContinued) {
        continue;
      }
      let view = caption.viewNode;
      if (isContinued) {
        // Not the same element as before, because the pages and columns can be
        // laid out again one by one. (Issues #2912, #2952)
        view = page.copyElement(view, caption.page);
        formattingContext.bottomCaptionCopies.add(view);
      }
      rootViewNode.insertBefore(view, firstChild);
      if (!isAtTop) {
        formattingContext.bottomCaptionViews.push(view);
      }
    }
    formattingContext.topCaptionsPlaced = true;
  }

  addColGroups(
    formattingContext: TableFormattingContext,
    rootViewNode: Element,
    firstChild: Node | null,
  ) {
    if (
      formattingContext.colGroups &&
      this.getColGroupElements(rootViewNode).length === 0
    ) {
      rootViewNode.insertBefore(
        formattingContext.colGroups.cloneNode(true),
        firstChild,
      );
      // Set table-layout to fixed so that the widths of the columns
      // are respected. (Fix for issue #1475)
      Base.setCSSProperty(rootViewNode, "table-layout", "fixed");
      Base.setCSSProperty(
        rootViewNode,
        formattingContext.vertical ? "height" : "width",
        `${formattingContext.tableWidth}px`,
      );
    }
  }

  removeColGroups(
    formattingContext: TableFormattingContext,
    rootViewNode: Element | null,
  ) {
    if (formattingContext.colGroups && rootViewNode) {
      const colGroups = this.getColGroupElements(rootViewNode);
      if (colGroups) {
        colGroups.forEach((colGroup) => {
          rootViewNode.removeChild(colGroup);
        });
      }
    }
  }

  doLayout(
    nodeContext: Vtree.NodeContext,
    column: Layout.Column,
  ): Task.Result<Vtree.NodeContext | null> {
    const formattingContext = getTableFormattingContext(
      nodeContext.formattingContext,
    );
    const rootViewNode = formattingContext.getRootViewNode(
      nodeContext,
    ) as Element;
    formattingContext.removeContentForLastFragment();
    // Also those of an earlier layout of this fragment
    for (const child of [...rootViewNode.children]) {
      if (formattingContext.bottomCaptionCopies.has(child)) {
        child.remove();
      }
    }
    const firstChild = rootViewNode.firstChild;
    this.addCaptions(
      formattingContext,
      rootViewNode,
      firstChild,
      column.layoutContext.page,
    );
    this.addColGroups(formattingContext, rootViewNode, firstChild);
    const strategy = new TableLayoutStrategy(formattingContext, column);
    const iterator = new LayoutUtil.LayoutIterator(
      strategy,
      column.layoutContext,
    );
    const frame = Task.newFrame<Vtree.NodeContext | null>(
      "TableFormattingContext.doLayout",
    );
    iterator.iterate(nodeContext).thenFinish(frame);
    return frame.result();
  }

  /** @override */
  layout(
    nodeContext: Vtree.NodeContext,
    column: Layout.Column,
    leadingEdge: boolean,
  ): Task.Result<Vtree.NodeContext | null> {
    const formattingContext = getTableFormattingContext(
      nodeContext.formattingContext,
    );
    const rootViewNode = formattingContext.getRootViewNode(nodeContext);
    if (!rootViewNode) {
      return column.buildDeepElementView(nodeContext);
    } else {
      if (leadingEdge) {
        const repetitiveElements = formattingContext.getRepetitiveElements();
        // Issue #1980: a table can resume at a new page/column from the middle
        // of its body, so it never passes through the table-root retry path
        // below. Header-only tables would then drop their repeated thead on the
        // first continuation page unless we preserve the header here. Keep
        // footer-bearing tables on the normal skip logic, because existing
        // fixtures intentionally drop header/footer when space is too tight.
        if (
          repetitiveElements &&
          nodeContext.sourceNode !== formattingContext.tableSourceNode &&
          !nodeContext.after &&
          !repetitiveElements.isFooterRegistered()
        ) {
          repetitiveElements.preventSkippingHeader();
        }
        RepetitiveElementImpl.appendHeaderToAncestors(
          nodeContext.parent,
          column,
        );
        if (
          repetitiveElements &&
          !repetitiveElements.allowInsertRepeatitiveElements &&
          nodeContext.sourceNode !== formattingContext.tableSourceNode &&
          !repetitiveElements.isAfterLastContent(nodeContext) &&
          isHeaderKeptInView(column, rootViewNode)
        ) {
          // The rest of the table, with rows: insert the header at the start
          // (Issue #2362), or remove it when it is to be skipped in a retry.
          if (repetitiveElements.isSkipHeader) {
            repetitiveElements.setHeaderInView(null);
          } else {
            return RepetitiveElementImpl.appendHeader(
              formattingContext,
              nodeContext,
              column,
              true,
            ).thenAsync(() =>
              new LayoutRetryer(formattingContext, this).layout(
                nodeContext,
                column,
              ),
            );
          }
        }
      }
      return new LayoutRetryer(formattingContext, this).layout(
        nodeContext,
        column,
      );
    }
  }

  /** @override */
  createEdgeBreakPosition(
    position: Vtree.NodeContext,
    breakOnEdge: string | null,
    overflows: boolean,
    columnBlockSize: number,
  ): LayoutType.EdgeBreakPosition {
    return new BetweenTableRowBreakPosition(
      position,
      breakOnEdge,
      overflows,
      columnBlockSize,
    );
  }

  /** @override */
  startNonInlineElementNode(nodeContext: Vtree.NodeContext): boolean {
    return false;
  }

  /** @override */
  afterNonInlineElementNode(
    nodeContext: Vtree.NodeContext,
    stopAtOverflow: boolean,
  ): boolean {
    adjustRowHeight(nodeContext);
    return false;
  }

  /** @override */
  finishBreak(
    column: Layout.Column,
    nodeContext: Vtree.NodeContext,
    forceRemoveSelf: boolean,
    endOfColumn: boolean,
  ): Task.Result<boolean> {
    const formattingContext = getTableFormattingContext(
      nodeContext.formattingContext,
    );
    // Before the block sizes of the table and its broken cells are removed
    const rootViewNode = formattingContext.getRootViewNode(nodeContext);
    if (rootViewNode) {
      fixReplacedElementBlockSizes(
        rootViewNode as Element,
        formattingContext.vertical,
        column.clientLayout,
      );
    }
    if (nodeContext.display === "table-row") {
      const rowIndex = formattingContext.findRowIndex(nodeContext);
      let cells: TableCell[];
      if (!nodeContext.after) {
        cells = formattingContext.getCellsFallingOnRow(rowIndex);
      } else {
        cells =
          formattingContext.getRowSpanningCellsOverflowingTheRow(rowIndex);
      }
      // Only remove entries for cells that are about to be re-broken,
      // preserving break positions from other rows (e.g., from previous pages).
      // Fix for issue #1663: unconditional reset lost previous-page break info
      // during layout retry.
      formattingContext.cellBreakPositions =
        formattingContext.cellBreakPositions.filter(
          (p) => !cells.includes(p.cell),
        );
      if (forceRemoveSelf) {
        // The row does not fit on this page. Continue its cells on the next
        // page from where they started on this page. (Issue #2882)
        cells.forEach((cell) => {
          const { startPosition } =
            formattingContext.getCellFragmentOfCell(cell);
          if (startPosition) {
            formattingContext.cellBreakPositions.push(startPosition);
          }
        });
        // Remove the rows added for the cells that span to this row, too
        const row = nodeContext.viewNode as Element;
        let previous: Element | null;
        while (
          (previous = row.previousElementSibling) &&
          column.clientLayout.getElementComputedStyle(previous).display ===
            "table-row"
        ) {
          previous.remove();
        }
        column.clearOverflownViewNodes(nodeContext, true);
        column.layoutContext.processFragmentedBlockEdge(nodeContext, column);
        formattingContext.finishFragment();
        return Task.newResult(true);
      }
      if (cells.length) {
        const frame = Task.newFrame<boolean>(
          "TableLayoutProcessor.finishBreak",
        );
        let i = 0;
        frame
          .loopWithFrame((loopFrame) => {
            if (i === cells.length) {
              loopFrame.breakLoop();
              return;
            }
            const cell = cells[i++];
            const cellFragment = formattingContext.getCellFragmentOfCell(cell);
            const cellBreakPosition =
              cellFragment.findAcceptableBreakPosition();
            const breakNodeContext = cellBreakPosition.nodeContext;
            const { breakPosition } = cellBreakPosition;
            const cellNodeContext = cellFragment.cellNodeContext;
            const cellNodePosition = cellNodeContext.toNodePosition();
            const breakChunkPosition = new VtreeImpl.ChunkPosition(
              breakNodeContext.toNodePosition(),
            );
            formattingContext.cellBreakPositions.push({
              cellNodePosition,
              breakChunkPosition,
              cell,
            } as BrokenTableCellPosition);
            const cellViewNode =
              cellNodeContext.viewNode as HTMLTableCellElement;
            cellFragment.column.layoutContext.processFragmentedBlockEdge(
              cellFragment.cellNodeContext,
              cellFragment.column,
            );
            if (rowIndex < cell.rowIndex + cell.rowSpan - 1) {
              cellViewNode.rowSpan = rowIndex - cell.rowIndex + 1;
            }
            if (!cellFragment.empty) {
              // Remove the contents if nothing fits on this page. They are laid
              // out again on the next page. (Issue #2882)
              const { pseudoColumn } = cellFragment;
              const removeAll = isBrokenAtStart(
                pseudoColumn,
                cellBreakPosition,
              );
              if (removeAll && !breakNodeContext.viewNode) {
                // The start is after a node on the previous page, e.g. <br>.
                const parent = breakNodeContext.parent?.viewNode as Element;
                parent?.replaceChildren();
              }
              pseudoColumn
                .finishBreak(
                  breakNodeContext,
                  removeAll ||
                    pseudoColumn.getColumn().isBreakBeforeText(breakPosition),
                  true,
                )
                .then(() => {
                  adjustCellHeight(
                    cellFragment,
                    formattingContext,
                    breakNodeContext,
                  );
                  loopFrame.continueLoop();
                });
            } else {
              loopFrame.continueLoop();
            }
          })
          .then(() => {
            column.clearOverflownViewNodes(nodeContext, false);
            column.layoutContext.processFragmentedBlockEdge(
              nodeContext,
              column,
            );
            adjustRowHeight(nodeContext);
            formattingContext.finishFragment();
            frame.finish(true);
          });
        return frame.result();
      }
    }
    adjustRowHeight(nodeContext);
    formattingContext.finishFragment();
    return LayoutProcessor.blockLayoutProcessor.finishBreak(
      column,
      nodeContext,
      forceRemoveSelf,
      endOfColumn,
    );
  }

  /** @override */
  clearOverflownViewNodes(
    column: Layout.Column,
    parentNodeContext: Vtree.NodeContext,
    nodeContext: Vtree.NodeContext,
    removeSelf: boolean,
  ) {
    LayoutProcessor.BlockLayoutProcessor.prototype.clearOverflownViewNodes(
      column,
      parentNodeContext,
      nodeContext,
      removeSelf,
    );
  }
}

function adjustCellHeight(
  cellFragment: TableCellFragment,
  formattingContext: TableFormattingContext,
  breakNodeContext: Vtree.NodeContext,
): void {
  const repetitiveElements = formattingContext.getRepetitiveElements();
  if (
    !repetitiveElements ||
    !(
      repetitiveElements.isHeaderRegistered() ||
      repetitiveElements.isFooterRegistered()
    ) // Fix for issue #1458, case 1
  ) {
    return;
  }
  const vertical = formattingContext.vertical;
  const column = cellFragment.column;
  const cellContentElement = cellFragment.pseudoColumn.getColumnElement();
  const cellElement = cellFragment.cellNodeContext.viewNode as Element;
  const cellElementRect = LayoutHelper.getElementClientRectAdjusted(
    column.clientLayout,
    cellElement,
    formattingContext.writingMode,
  );
  const padding = column.getComputedPaddingBorder(cellElement);
  if (vertical) {
    const width =
      column.getBoxDir() *
        (column.footnoteEdge - column.getBeforeEdge(cellElementRect)) -
      repetitiveElements.calculateOffset(breakNodeContext) -
      (column.getBoxDir() < 0 ? padding.right : padding.left);
    Base.setCSSProperty(cellContentElement, "max-width", `${width}px`);
  } else {
    const height =
      column.footnoteEdge -
      repetitiveElements.calculateOffset(breakNodeContext) -
      cellElementRect.top -
      padding.top;
    Base.setCSSProperty(cellContentElement, "max-height", `${height}px`);
  }
}

/**
 * When a table cell has vertical-align: baseline and its content wrapper
 * contains only out-of-flow children (position: absolute/fixed), the wrapper
 * generates a spurious baseline from whitespace text nodes. This causes the
 * browser's baseline alignment to incorrectly shift the absolutely positioned
 * elements' static positions. Fix by setting the wrapper to display: contents
 * so it becomes transparent to the box model and the browser can apply its
 * table-cell baseline static-position fix correctly.
 */
function fixTableCellWrapperForBaseline(cellViewNode: Element): void {
  // Find the table cell element (cellViewNode may be the wrapper div itself
  // due to the shadow/template model, not the <td>)
  const cellElement = cellViewNode.matches("td, th")
    ? cellViewNode
    : cellViewNode.closest("td, th");
  if (!cellElement) {
    return;
  }
  const cellStyle = (cellElement as HTMLElement).style;
  if (cellStyle.verticalAlign !== "baseline") {
    return;
  }
  const wrapper = cellElement.querySelector(LayoutHelper.TABLE_CELL_CONTAINER);
  if (!wrapper) {
    return;
  }
  const children = wrapper.children;
  if (children.length === 0) {
    return;
  }
  for (let i = 0; i < children.length; i++) {
    const pos = (children[i] as HTMLElement).style.position;
    if (pos !== "absolute" && pos !== "fixed") {
      return;
    }
  }
  Base.setCSSProperty(wrapper, "display", "contents");
}

/**
 * Let the percentage block sizes in table cells resolve against the cells, by
 * removing the boxes generated around the contents of the cells. It is done
 * when the cells have been laid out, since boxes with percentages can move
 * other contents out of the cell, e.g. a paragraph after a box with
 * `height: 100%`. If those would be lost out of the page, the boxes are
 * restored. In Firefox, which does not extend a cell for the contents of the
 * boxes with percentages, they are when any contents are out of the cell.
 */
function resolvePercentagesInTableCells(
  roots: Element[],
  nodeContext: Vtree.NodeContext,
  column: Layout.Column,
): void {
  const attribute = LayoutHelper.PERCENTAGE_IN_TABLE_CELL;
  const containers = roots.flatMap((root) => [
    ...root.querySelectorAll<HTMLElement>(`[${attribute}]`),
  ]);
  for (const container of containers) {
    container.removeAttribute(attribute);
    LayoutHelper.setTableCellContainerBoxes(container, false);
  }
  const vertical = nodeContext.vertical;
  for (const container of containers) {
    const cell = container.closest("[style*='display: table-cell']");
    // The size of the contents out of the cell
    const overflowSize = vertical
      ? cell.scrollWidth - cell.clientWidth
      : cell.scrollHeight - cell.clientHeight;
    if (overflowSize <= 0) {
      continue;
    }
    const cellRect = LayoutHelper.getElementClientRectAdjusted(
      column.clientLayout,
      cell,
      column.writingMode,
    );
    const offset = BreakPosition.calculateOffset(
      nodeContext,
      column.collectElementsOffset(),
    ).current;
    if (
      Base.browserType === "firefox" ||
      column.isOverflown(
        column.getAfterEdge(cellRect) +
          column.getBoxDir() * (overflowSize + offset),
      )
    ) {
      fixReplacedElementBlockSizes(cell, vertical, column.clientLayout);
      LayoutHelper.setTableCellContainerBoxes(container, true);
    }
  }
}

/**
 * Adjusts the height of a table row to prevent another preceding row
 * containing fragmented rowspanning cells and dummy empty cells which
 * should have zero height from having non-zero height due to
 * Chromium's behavior when rowspanning cells exist.
 * (Fix for issue #1458, case 3)
 *
 * @param nodeContext - node context of table or table-row
 */
function adjustRowHeight(nodeContext: Vtree.NodeContext): void {
  const display = nodeContext.display;
  if (display !== "table-row" && display !== "table") {
    return;
  }
  const elementContext = VtreeImpl.asElementNodeContext(nodeContext);
  Asserts.assert(elementContext);
  const tbodyElement =
    display === "table-row"
      ? elementContext.viewNode.parentElement
      : elementContext.viewNode.querySelector("tbody");
  if (!tbodyElement) {
    return;
  }
  // Find row elements that only have rowspanning cells and empty cells.
  let spanStartRows: NodeListOf<HTMLTableRowElement>;
  try {
    spanStartRows = tbodyElement.querySelectorAll(
      ":scope>tr:has(>:empty):not(:has(>:not([rowspan]:not([rowspan='1']),:empty)))",
    );
  } catch {
    // Do nothing if the browser does not support `:has()` to avoid error.
    // (Workaround for issue #1509)
    return;
  }
  if (spanStartRows.length === 0) {
    return;
  }
  const spanStartRowHeight = Array.from(spanStartRows).reduce(
    (totalHeight, rowElement) => {
      const rect = rowElement.getBoundingClientRect();
      const height = nodeContext.vertical ? rect.width : rect.height;
      return totalHeight + height;
    },
    0,
  );
  const spanStartLastRow = spanStartRows[spanStartRows.length - 1];
  const spanStartLastRowIndex = Array.from(tbodyElement.children).indexOf(
    spanStartLastRow,
  );
  const rowSpan = Array.from(spanStartLastRow.children).reduce((r, cell) => {
    const span = (cell as HTMLTableCellElement).rowSpan;
    return span > 1 &&
      spanStartLastRowIndex + span < tbodyElement.childElementCount
      ? Math.max(r, span)
      : r;
  }, 0);
  // Find the row element that needs to be adjusted.
  let rowToBeAdjusted = rowSpan
    ? tbodyElement.children[spanStartLastRowIndex + rowSpan - 1]
    : tbodyElement.lastElementChild;
  if (
    rowToBeAdjusted != tbodyElement.lastElementChild &&
    rowToBeAdjusted.querySelector(":scope>*>div>div")
  ) {
    for (
      let row: Element | null = rowToBeAdjusted;
      row && row !== tbodyElement.lastElementChild;
      row = row.nextElementSibling
    ) {
      if (row.querySelector(":scope>[rowspan]:not([rowspan='1'])")) {
        rowToBeAdjusted = row;
        break;
      }
    }
  }
  if (!rowToBeAdjusted.childElementCount) {
    // WebKit keeps the height of the preceding row if this row has no cells.
    return;
  }
  const rowRect = rowToBeAdjusted.getBoundingClientRect();
  const rowHeight = nodeContext.vertical ? rowRect.width : rowRect.height;
  const newRowHeight = spanStartRowHeight + rowHeight;
  Base.setCSSProperty(
    rowToBeAdjusted,
    nodeContext.vertical ? "width" : "height",
    `${newRowHeight}px`,
  );
}

export class LayoutRetryer extends LayoutRetryers.AbstractLayoutRetryer {
  constructor(
    private tableFormattingContext: TableFormattingContext,
    private readonly processor: TableLayoutProcessor,
  ) {
    super();
  }

  override resolveLayoutMode(
    nodeContext: Vtree.NodeContext,
  ): LayoutType.LayoutMode {
    const repetitiveElements =
      this.tableFormattingContext.getRepetitiveElements();
    if (!repetitiveElements || !repetitiveElements.doneInitialLayout) {
      return new LayoutEntireTable(this.tableFormattingContext, this.processor);
    } else {
      // The unconditional preserve-header path stays limited to table-root
      // retries; mid-table continuations are handled at the leading edge above.
      if (
        nodeContext.sourceNode ===
          this.tableFormattingContext.tableSourceNode &&
        !nodeContext.after
      ) {
        if (repetitiveElements) {
          repetitiveElements.preventSkippingHeader();
        }
      }
      return new LayoutFragmentedTable(
        this.tableFormattingContext,
        this.processor,
      );
    }
  }

  override clearNodes(initialPosition: Vtree.NodeContext) {
    super.clearNodes(initialPosition);
    const rootViewNode =
      this.tableFormattingContext.getRootViewNode(initialPosition);
    this.processor.removeColGroups(this.tableFormattingContext, rootViewNode);
  }

  override restoreState(nodeContext: Vtree.NodeContext, column: Layout.Column) {
    super.restoreState(nodeContext, column);
    this.tableFormattingContext.finishFragment();
  }
}

export class LayoutEntireTable extends RepetitiveElementImpl.LayoutEntireBlock {
  constructor(
    formattingContext: TableFormattingContext,
    public readonly processor: TableLayoutProcessor,
  ) {
    super(formattingContext);
  }

  override doLayout(
    nodeContext: Vtree.NodeContext,
    column: Layout.Column,
  ): Task.Result<Vtree.NodeContext | null> {
    return this.processor.doInitialLayout(nodeContext, column);
  }

  override postLayout(
    positionAfter: Vtree.NodeContext,
    initialPosition: Vtree.NodeContext,
    column: Layout.Column,
    accepted: boolean,
  ): boolean {
    super.postLayout(positionAfter, initialPosition, column, accepted);
    if (
      !accepted &&
      this.formattingContext.getRepetitiveElements()?.releaseTallHeader(column)
    ) {
      (this.formattingContext as TableFormattingContext).clearRows();
    }
    return accepted;
  }
}

export class EntireTableBreakPosition extends BreakPosition.EdgeBreakPosition {
  override readonly isInside = true;

  constructor(tableNodeContext: Vtree.NodeContext) {
    super(tableNodeContext, null, tableNodeContext.overflow, 0);
  }

  override getMinBreakPenalty(): number {
    if (!this.isEdgeUpdated) {
      throw new Error("EdgeBreakPosition.prototype.updateEdge not called");
    }
    return (
      (this.overflows ? 3 : 0) +
      (this.position.parent ? this.position.parent.breakPenalty : 0)
    );
  }

  override breakPositionChosen(column: Layout.Column): void {
    column.fragmentLayoutConstraints.push(
      new EntireTableLayoutConstraint(this.position.sourceNode),
    );
  }
}

export class EntireTableLayoutConstraint
  implements Layout.FragmentLayoutConstraint
{
  flagmentLayoutConstraintType: FragmentLayoutConstraintType = "EntireTable";

  constructor(public tableRootNode: Node) {}

  /** @override */
  allowLayout(
    nodeContext: Vtree.NodeContext,
    overflownNodeContext: Vtree.NodeContext,
    column: Layout.Column,
  ): boolean {
    // If the nodeContext overflows, any EntireTableLayoutConstraint should not
    // be registered in the first place. See
    // TableLayoutProcessor.prototype.doInitialLayout.

    Asserts.assert(!nodeContext.overflow);
    return false;
  }

  /** @override */
  nextCandidate(nodeContext: Vtree.NodeContext): boolean {
    return true;
  }

  /** @override */
  postLayout(
    allowed: boolean,
    positionAfter: Vtree.NodeContext,
    initialPosition: Vtree.NodeContext,
    column: Layout.Column,
  ) {
    tableLayoutOptionCache.push({
      root: positionAfter.sourceNode,
      shadowOwner: positionAfter.shadowContext?.owner,
      tableLayoutOption: {
        calculateBreakPositionsInside: true,
      } as TableLayoutOption,
    });
  }

  /** @override */
  finishBreak(
    nodeContext: Vtree.NodeContext,
    column: Layout.Column,
  ): Task.Result<boolean> {
    return Task.newResult(true);
  }

  /** @override */
  equalsTo(constraint: Layout.FragmentLayoutConstraint): boolean {
    return (
      constraint instanceof EntireTableLayoutConstraint &&
      constraint.tableRootNode === this.tableRootNode
    );
  }

  /** @override */
  getPriorityOfFinishBreak(): number {
    return 0;
  }
}

export class LayoutFragmentedTable
  extends RepetitiveElementImpl.LayoutFragmentedBlock
{
  constructor(
    formattingContext: TableFormattingContext,
    public readonly processor: TableLayoutProcessor,
  ) {
    super(formattingContext);
  }

  override doLayout(
    nodeContext: Vtree.NodeContext,
    column: Layout.Column,
  ): Task.Result<Vtree.NodeContext | null> {
    const repetitiveElements = this.formattingContext.getRepetitiveElements();
    if (
      repetitiveElements &&
      !repetitiveElements.isAfterLastContent(nodeContext)
    ) {
      const constraint = new TableRowLayoutConstraint(nodeContext);
      if (
        !column.fragmentLayoutConstraints.some((c) => constraint.equalsTo(c))
      ) {
        column.fragmentLayoutConstraints.unshift(constraint);
      }
    }
    const formattingContext = this.formattingContext as TableFormattingContext;
    const isRowContinued =
      formattingContext.cellBreakPositions.length > 0 &&
      LayoutHelper.isUsingBrowserColumnBreaking(column) &&
      !LayoutHelper.findAncestorNonRootMultiColumn(
        formattingContext.getRootViewNode(nodeContext) as Element,
      );
    if (!isRowContinued) {
      return this.processor.doLayout(nodeContext, column);
    }
    // The browser can move the rest of a broken row to its next column. As at
    // the break (see LayoutHelper.getElementClientRectAdjusted()), do without
    // the browser's column breaking, until the end of the table. (Issue #2882)
    LayoutHelper.unsetBrowserColumnBreaking(column);
    return this.processor.doLayout(nodeContext, column).thenAsync((result) => {
      if (
        result?.after &&
        result.sourceNode === formattingContext.tableSourceNode &&
        !result.overflow
      ) {
        LayoutHelper.setBrowserColumnBreaking(column);
      }
      return Task.newResult(result);
    });
  }
}

/**
 * Whether the position is after the table: at the end of the table or of an
 * element that contains it, or in the content that follows it. Positions are
 * compared in the shadow tree of the table (e.g. included content): a position
 * in a pseudo-element counts by the element that owns it, and is not after the
 * table if that element is the table or contains it. A position outside the
 * shadow tree of the table is not after the table, unless it is at the end of a
 * shadow element that contains the table, e.g. the container of the contents of
 * a table cell.
 */
export function isAfterTable(
  nodeContext: Vtree.NodeContext,
  tableNodeContext: Vtree.NodeContext | null,
  tableSourceNode: Node,
): boolean {
  const tableShadow = tableNodeContext?.shadowContext ?? null;
  const sourceNode = nodeContext.sourceNode;
  for (
    let ancestor = tableNodeContext?.parent;
    ancestor;
    ancestor = ancestor.parent
  ) {
    if (
      ancestor.sourceNode === sourceNode &&
      VtreeImpl.isSameShadowContext(
        ancestor.shadowContext,
        nodeContext.shadowContext,
      )
    ) {
      return nodeContext.after;
    }
  }
  let node = sourceNode;
  let shadow = nodeContext.shadowContext ?? null;
  while (shadow && shadow !== tableShadow) {
    node = shadow.owner;
    shadow = shadow.parentShadow ?? null;
  }
  if (!node || shadow !== tableShadow) {
    return false;
  }
  if (node === sourceNode && node.contains(tableSourceNode)) {
    return nodeContext.after;
  }
  const position = tableSourceNode.compareDocumentPosition(node);
  return (
    !!(position & Node.DOCUMENT_POSITION_FOLLOWING) &&
    !(position & Node.DOCUMENT_POSITION_CONTAINED_BY)
  );
}

export class TableRowLayoutConstraint
  extends RepetitiveElementImpl.RepetitiveElementsOwnerLayoutConstraint
  implements Table.TableRowLayoutConstraint
{
  flagmentLayoutConstraintType: FragmentLayoutConstraintType = "TableRow";
  cellFragmentLayoutConstraints: {
    constraints: Layout.FragmentLayoutConstraint[];
    breakPosition: Vtree.NodeContext | null;
  }[] = [];

  constructor(nodeContext: Vtree.NodeContext) {
    super(nodeContext);
  }

  override allowLayout(
    nodeContext: Vtree.NodeContext,
    overflownNodeContext: Vtree.NodeContext,
    column: Layout.Column,
  ): boolean {
    const repetitiveElements = this.getRepetitiveElements();
    if (!repetitiveElements) {
      return true;
    }
    if (column.pseudoParent) {
      return true;
    }
    if (LayoutHelper.isOrphan(this.nodeContext.viewNode)) {
      return true;
    }
    if (!repetitiveElements.isEnableToUpdateState()) {
      return true;
    }
    if (
      (overflownNodeContext && !nodeContext) ||
      (nodeContext && nodeContext.overflow)
    ) {
      return !RepetitiveElementImpl.isOverflowInsideRepetitiveElementsOwner(
        nodeContext,
        overflownNodeContext,
        repetitiveElements,
      );
    } else {
      return true;
    }
  }

  override nextCandidate(nodeContext: Vtree.NodeContext): boolean {
    const formattingContext = getTableFormattingContext(
      this.nodeContext.formattingContext,
    );
    const cellFragmentConstraints = this.collectCellFragmentLayoutConstraints(
      nodeContext,
      formattingContext,
    );
    if (
      cellFragmentConstraints.some((entry) =>
        entry.constraints.some((constraint) =>
          constraint.nextCandidate(nodeContext),
        ),
      )
    ) {
      return true;
    }
    return super.nextCandidate(nodeContext);
  }

  override postLayout(
    allowed: boolean,
    positionAfter: Vtree.NodeContext,
    initialPosition: Vtree.NodeContext,
    column: Layout.Column,
  ) {
    const formattingContext = getTableFormattingContext(
      this.nodeContext.formattingContext,
    );
    this.cellFragmentLayoutConstraints =
      this.collectCellFragmentLayoutConstraints(
        positionAfter,
        formattingContext,
      );
    this.cellFragmentLayoutConstraints.forEach((entry) => {
      entry.constraints.forEach((constraint) => {
        constraint.postLayout(
          allowed,
          entry.breakPosition,
          initialPosition,
          column,
        );
      });
    });
    if (!allowed) {
      const rootViewNode = formattingContext.getRootViewNode(this.nodeContext);
      new TableLayoutProcessor().removeColGroups(
        formattingContext,
        rootViewNode as Element,
      );
      this.removeDummyRowNodes(initialPosition);
    }
    super.postLayout(allowed, positionAfter, initialPosition, column);
  }

  override finishBreak(
    nodeContext: Vtree.NodeContext,
    column: Layout.Column,
  ): Task.Result<boolean> {
    getTableFormattingContext(this.nodeContext.formattingContext);
    const frame: Task.Frame<boolean> = Task.newFrame("finishBreak");
    const constraints = this.cellFragmentLayoutConstraints.flatMap((entry) =>
      entry.constraints.map((constraint) => ({
        constraint,
        breakPosition: entry.breakPosition,
      })),
    );
    let i = 0;
    frame
      .loop(() => {
        if (i < constraints.length) {
          const entry = constraints[i++];
          return entry.constraint
            .finishBreak(entry.breakPosition, column)
            .thenReturn(true);
        } else {
          return Task.newResult(false);
        }
      })
      .then(() => {
        frame.finish(true);
      });
    return frame
      .result()
      .thenAsync(() => super.finishBreak(nodeContext, column));
  }

  removeDummyRowNodes(nodeContext: Vtree.NodeContext) {
    if (
      !nodeContext ||
      nodeContext.display !== "table-row" ||
      !nodeContext.viewNode
    ) {
      return;
    }
    while ((nodeContext.viewNode as Element).previousElementSibling) {
      const dummyNode = (nodeContext.viewNode as Element)
        .previousElementSibling;
      if (dummyNode.parentNode) {
        dummyNode.parentNode.removeChild(dummyNode);
      }
    }
  }

  private collectCellFragmentLayoutConstraints(
    nodeContext: Vtree.NodeContext,
    formattingContext: TableFormattingContext,
  ): {
    constraints: Layout.FragmentLayoutConstraint[];
    breakPosition: Vtree.NodeContext | null;
  }[] {
    return this.getCellFragemnts(nodeContext, formattingContext).map(
      (entry) => ({
        constraints:
          entry.fragment.pseudoColumn.getColumn().fragmentLayoutConstraints,
        breakPosition: entry.breakPosition,
      }),
    );
  }

  private getCellFragemnts(
    nodeContext: Vtree.NodeContext,
    formattingContext: TableFormattingContext,
  ): {
    fragment: TableCellFragment;
    breakPosition: Vtree.NodeContext | null;
  }[] {
    let rowIndex = Number.MAX_VALUE;
    let breakRowIndex = -1;
    if (nodeContext && nodeContext.display === "table-row") {
      breakRowIndex = formattingContext.findRowIndex(nodeContext);
      rowIndex = breakRowIndex + 1;
    }
    // The cells in the rows before the row at the break, except those that
    // span to it, are complete in the fragment: their break positions are at
    // their ends. Finding breaks inside them by the positions of their lines
    // would break the text of a cell at the bottom of the first column of a
    // multi-column element, which continues in the next column. (Issue #2325)
    // All the cells are complete without a break (null), e.g. at the end of
    // the pseudo-column of a cell of an outer table, which lays out all the
    // contents of the cell, where the outer table finds the break later
    // (Issue #2365), and with a break after the table, e.g. in the content
    // that follows it, where the table ends in the fragment. (Issue #2368)
    const breakAfterTable =
      !nodeContext ||
      isAfterTable(
        nodeContext,
        this.nodeContext,
        formattingContext.tableSourceNode,
      );
    const cellFragmentsAtBreak =
      breakRowIndex > 0
        ? new Set(
            formattingContext
              .getCellsFallingOnRow(breakRowIndex)
              .map((cell) => formattingContext.getCellFragmentOfCell(cell)),
          )
        : null;
    const cellFragments: {
      fragment: TableCellFragment;
      breakPosition: Vtree.NodeContext | null;
    }[] = [];
    for (const [i, fragments] of formattingContext.getCellFragmentsOfRows(
      rowIndex,
    )) {
      fragments.forEach((cellFragment) => {
        const complete =
          breakAfterTable ||
          (i < breakRowIndex && !cellFragmentsAtBreak?.has(cellFragment));
        cellFragments.push({
          fragment: cellFragment,
          breakPosition: (complete
            ? cellFragment.findEndBreakPosition()
            : cellFragment.findAcceptableBreakPosition()
          ).nodeContext,
        });
      });
    }
    return cellFragments;
  }

  getElementsOffsetsForTableCell(
    column: Layout.Column | null,
  ): RepetitiveElement.ElementsOffset[] {
    const formattingContext = getTableFormattingContext(
      this.nodeContext.formattingContext,
    );
    return formattingContext.collectElementsOffsetOfRows(
      formattingContext.findRowIndexOfColumn(column),
    );
  }

  override equalsTo(constraint: Layout.FragmentLayoutConstraint): boolean {
    if (!(constraint instanceof TableRowLayoutConstraint)) {
      return false;
    }
    return (
      getTableFormattingContext(this.nodeContext.formattingContext) ===
      getTableFormattingContext(constraint.nodeContext.formattingContext)
    );
  }
}

const tableLayoutProcessor = new TableLayoutProcessor();

function resolveFormattingContextHook(
  nodeContext: Vtree.NodeContext,
  firstTime: boolean,
  display: Css.Ident,
  position: Css.Ident,
  floatSide: Css.Val,
  isRoot: boolean,
): TableFormattingContext | null {
  if (!firstTime) {
    return null;
  }
  const parent = nodeContext.parent;
  // The items in a line of a flex container are not divided. (Issue #594)
  if (display === Css.ident.table && parent?.flexBreaks !== "lines") {
    return new TableFormattingContext(
      parent ? parent.formattingContext : null,
      nodeContext.sourceNode as Element,
    );
  }
  return null;
}

function resolveLayoutProcessor(
  formattingContext,
): TableLayoutProcessor | null {
  if (formattingContext instanceof TableFormattingContext) {
    return tableLayoutProcessor;
  }
  return null;
}

Plugin.registerHook(
  Plugin.HOOKS.RESOLVE_FORMATTING_CONTEXT,
  resolveFormattingContextHook,
);

Plugin.registerHook(
  Plugin.HOOKS.RESOLVE_LAYOUT_PROCESSOR,
  resolveLayoutProcessor,
);
