/**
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
 * @fileoverview BreakPosition - Definitions of BreakPosition.
 */
import * as Break from "./break";
import * as LayoutHelper from "./layout-helper";
import * as RangeClientRects from "./range-client-rects";
import { Layout, RepetitiveElement, Vtree } from "./types";

/**
 * Potential breaking position.
 */
export type BreakPosition = Layout.BreakPosition;

export abstract class AbstractBreakPosition
  implements Layout.AbstractBreakPosition
{
  isContentOverflown: boolean = false;
  forcedBreakType: string | null = null;

  abstract findAcceptableBreak(
    column: Layout.Column,
    penalty: number,
  ): Vtree.NodeContext | null;

  abstract getMinBreakPenalty(): number;

  calculateOffset(column): { current: number; minimum: number } {
    return calculateOffset(
      this.getNodeContext(),
      column.collectElementsOffset(),
    );
  }

  /** @override */
  breakPositionChosen(column: Layout.Column): void {}

  getNodeContext(): Vtree.NodeContext | null {
    return null;
  }
}

export function calculateOffset(
  nodeContext: Vtree.NodeContext | null,
  elementsOffsets: RepetitiveElement.ElementsOffset[],
): { current: number; minimum: number } {
  return {
    current: elementsOffsets.reduce(
      (val, repetitiveElement) =>
        val + repetitiveElement.calculateOffset(nodeContext),
      0,
    ),
    minimum: elementsOffsets.reduce(
      (val, repetitiveElement) =>
        val + repetitiveElement.calculateMinimumOffset(nodeContext),
      0,
    ),
  };
}

/**
 * Potential edge breaking position.
 */
export class EdgeBreakPosition
  extends AbstractBreakPosition
  implements Layout.EdgeBreakPosition
{
  overflowIfRepetitiveElementsDropped: boolean;
  /** Whether the edge is measured. To be cleared when the layout changes. */
  isEdgeUpdated: boolean = false;
  private edge: number = 0;
  private isInFloatRow: boolean = false;
  edgeWhenSaved: number = NaN;
  /** Whether the break is in the element at the position, not before it. */
  readonly isInside: boolean = false;

  constructor(
    public readonly position: Vtree.NodeContext,
    public readonly breakOnEdge: string | null,
    public overflows: boolean,
    public computedBlockSize: number,
  ) {
    super();
    this.overflowIfRepetitiveElementsDropped = overflows;
  }

  override findAcceptableBreak(
    column: Layout.Column,
    penalty: number,
  ): Vtree.NodeContext | null {
    this.updateOverflows(column);
    if (penalty < this.getMinBreakPenalty()) {
      return null;
    }
    return column.findEdgeBreakPosition(this);
  }

  override getMinBreakPenalty(): number {
    if (!this.isEdgeUpdated) {
      throw new Error("EdgeBreakPosition.prototype.updateEdge not called");
    }
    if (this.forcedBreakType) {
      return this.overflows ? 3 : 0;
    }
    const preferDropping =
      this.isFirstContentOfRepetitiveElementsOwner() &&
      !this.overflowIfRepetitiveElementsDropped;
    return (
      (Break.isAvoidBreakValue(this.breakOnEdge) || this.isInFloatRow ? 1 : 0) +
      (this.overflows && !preferDropping ? 3 : 0) +
      (this.position.parent ? this.position.parent.breakPenalty : 0)
    );
  }

  private updateEdge(column: Layout.Column) {
    const clonedPaddingBorder = column.calculateClonedPaddingBorder(
      this.position,
    );
    const edgeAtForcedBreak = this.calculateEdgeAtForcedBreak(column);
    if (!isNaN(edgeAtForcedBreak)) {
      this.forcedBreakType = column.pageBreakType;
      this.edge = edgeAtForcedBreak + clonedPaddingBorder;
      this.isEdgeUpdated = true;
      return;
    }
    this.edge =
      LayoutHelper.calculateEdge(
        this.position,
        column.clientLayout,
        0,
        column.writingMode,
      ) + clonedPaddingBorder;
    if (
      this.position.after &&
      !isNaN(this.edgeWhenSaved) &&
      column.isOverflown(this.edge) &&
      !column.isOverflown(this.edgeWhenSaved) &&
      LayoutHelper.isInTableMovedToLaterColumn(
        this.position.viewNode,
        column.clientLayout,
        column.writingMode,
      )
    ) {
      // The browser moved the whole table to a later column because content
      // after this position overflows (Firefox does so in a non-root
      // multi-column element), so the edge measured now is not where the
      // break would be: take the edge measured when the position was saved.
      this.edge = this.edgeWhenSaved;
    }

    const edgeBeforeBoxInLaterColumn =
      !this.position.after && !this.position.inline
        ? LayoutHelper.calculateEdgeBeforeBoxInLaterColumn(
            this.position.viewNode as Element,
            column.clientLayout,
            column.writingMode,
          )
        : NaN;
    const edgeBetweenCssFloats = column.getEdgeBetweenCssFloats(this);
    if (!isNaN(edgeBetweenCssFloats)) {
      this.edge = edgeBetweenCssFloats + clonedPaddingBorder;
    } else if (!isNaN(edgeBeforeBoxInLaterColumn)) {
      // The box was moved to a later column as a whole by the browser's
      // column breaking (e.g., it starts exactly at the end of the column):
      // measure the break before it at the end of the preceding box.
      // (Issue #2298)
      this.edge = edgeBeforeBoxInLaterColumn + clonedPaddingBorder;
    } else if (!this.position.after && !this.position.inline) {
      // Subtract marginBlockStart from the edge (Issue #611)
      const marginBlockStart = column.parseComputedLength(
        column.clientLayout.getElementComputedStyle(
          this.position.viewNode as Element,
        ).marginBlockStart,
      );
      this.edge -= column.getBoxDir() * marginBlockStart;
    } else if (
      this.position.after &&
      this.position.shadowContext?.root.id === "table-cell"
    ) {
      // Add table's borderBlockEnd etc. to the edge
      const cell = column.element.parentElement;
      const table = cell?.closest(
        "table, [style*='display: table;']",
      ) as HTMLElement;
      if (table) {
        const collapse = table.style.borderCollapse === "collapse";
        let padding = 0;
        let border = 0;
        for (let elem = cell; elem; elem = elem.parentElement) {
          const style = column.clientLayout.getElementComputedStyle(elem);
          if (elem === cell || (elem === table && !collapse)) {
            padding += column.parseComputedLength(style.paddingBlockEnd);
          }
          if (elem === table && !collapse) {
            padding += column.parseComputedLength(
              style.borderSpacing.replace(/^\S+ (\S+)$/, "$1"),
            );
          }
          if (collapse) {
            border = Math.max(
              border,
              column.parseComputedLength(style.borderBlockEndWidth),
            );
          } else if (elem === cell || elem === table) {
            border += column.parseComputedLength(style.borderBlockEndWidth);
          }
          if (elem === table) break;
        }
        this.edge += column.getBoxDir() * (padding + border);
      }
    }

    this.isInFloatRow = column.isBreakInFloatRow(this);
    this.isEdgeUpdated = true;
  }

  /**
   * The node after a forced break in a table cell has been removed from the
   * view. Returns the end of the content before it, or NaN if this is not the
   * position of such a break.
   */
  private calculateEdgeAtForcedBreak(column: Layout.Column): number {
    if (
      !column.pageBreakType ||
      !LayoutHelper.isOrphan(this.position.viewNode)
    ) {
      return NaN;
    }
    let parent = this.position.parent;
    while (parent && LayoutHelper.isOrphan(parent.viewNode)) {
      parent = parent.parent;
    }
    if (!parent) {
      return NaN;
    }
    const { clientLayout, writingMode } = column;
    const direction = column.getBoxDir();
    const edges = RangeClientRects.getLayoutClientRectsOfNodeContents(
      clientLayout,
      parent.viewNode,
    ).map((rect) => {
      LayoutHelper.adjustRectForColumnBreaking(rect, writingMode);
      return direction * column.getAfterEdge(rect);
    });
    return direction * Math.max(...edges);
  }

  private updateOverflows(column: Layout.Column) {
    if (!this.isEdgeUpdated) {
      this.updateEdge(column);
    }
    const edge = this.edge;
    const offsets = this.calculateOffset(column);
    this.overflowIfRepetitiveElementsDropped = column.isOverflown(
      edge + column.getBoxDir() * offsets.minimum,
    );
    this.overflows = this.position.overflow = column.isOverflown(
      edge + column.getBoxDir() * offsets.current,
    );
  }

  override getNodeContext(): Vtree.NodeContext {
    return this.position;
  }

  private isFirstContentOfRepetitiveElementsOwner(): boolean {
    const nodeContext = this.getNodeContext();
    if (!nodeContext || !nodeContext.parent) {
      return false;
    }
    const { formattingContext } = nodeContext.parent;
    if (
      !RepetitiveElement.isInstanceOfRepetitiveElementsOwnerFormattingContext(
        formattingContext,
      )
    ) {
      return false;
    }

    const repetitiveElements = formattingContext.getRepetitiveElements();
    if (!repetitiveElements) {
      return false;
    }
    return repetitiveElements.isFirstContentNode(nodeContext);
  }
}
