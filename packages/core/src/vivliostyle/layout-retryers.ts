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
 * @fileoverview LayoutRetryers - Definitions of LayoutRetryer.
 */
import * as Asserts from "./asserts";
import * as Base from "./base";
import * as LayoutUtil from "./layout-util";
import * as Task from "./task";
import { Layout, Vtree } from "./types";
import { restoreSplitText, trackSplitText, untrackSplitText } from "./vtree";

/**
 * The number of times a layout is retried before the retries are taken for an
 * endless loop (Issue #2405). The test files need at most 7 retries.
 */
const MAX_LAYOUT_RETRIES = 1000;

/**
 * @abstract
 */
export abstract class AbstractLayoutRetryer {
  initialBreakPositions: Layout.BreakPosition[] | null = null;
  initialFormattingContextStates: LayoutUtil.FormattingContextStates | null =
    null;
  initialPosition: Vtree.NodeContext | null = null;
  initialFragmentLayoutConstraints: Layout.FragmentLayoutConstraint[] | null =
    null;

  layout(
    nodeContext: Vtree.NodeContext,
    column: Layout.Column,
  ): Task.Result<Vtree.NodeContext | null> {
    this.prepareLayout(nodeContext, column);
    const viewNode = nodeContext.viewNode;
    // A nested layout can start at the same text, which is then tracked until
    // the outer layout is accepted.
    if (
      viewNode?.nodeType !== Node.TEXT_NODE ||
      !trackSplitText(viewNode as Text)
    ) {
      return this.tryLayout(nodeContext, column);
    }
    return this.tryLayout(nodeContext, column).thenAsync((positionAfter) => {
      untrackSplitText(viewNode as Text);
      return Task.newResult(positionAfter);
    });
  }

  private tryLayout(
    nodeContext: Vtree.NodeContext,
    column: Layout.Column,
    retryCount: number = 0,
  ): Task.Result<Vtree.NodeContext | null> {
    if (retryCount > MAX_LAYOUT_RETRIES) {
      throw new Base.LayoutLoopError(
        `Layout loop detected: the layout was retried ${MAX_LAYOUT_RETRIES} times`,
      );
    }
    const frame = Task.newFrame<Vtree.NodeContext | null>(
      "AbstractLayoutRetryer.tryLayout",
    );
    this.saveState(nodeContext, column);
    const mode = this.resolveLayoutMode(nodeContext);
    mode.doLayout(nodeContext, column).then((positionAfter) => {
      let accepted = mode.accept(positionAfter, column);
      accepted = mode.postLayout(
        positionAfter,
        this.initialPosition,
        column,
        accepted,
      );
      if (accepted) {
        frame.finish(positionAfter);
      } else {
        Asserts.assert(this.initialPosition);
        this.clearNodes(this.initialPosition);
        this.restoreState(nodeContext, column);
        this.tryLayout(this.initialPosition, column, retryCount + 1).thenFinish(
          frame,
        );
      }
    });
    return frame.result();
  }

  /**
   * @abstract
   */
  abstract resolveLayoutMode(nodeContext: Vtree.NodeContext): Layout.LayoutMode;

  prepareLayout(nodeContext: Vtree.NodeContext, column: Layout.Column) {}

  clearNodes(initialPosition: Vtree.NodeContext) {
    const viewNode =
      initialPosition.viewNode ?? initialPosition.parent?.viewNode;
    if (!viewNode) {
      return;
    }
    if (viewNode.nodeType === Node.TEXT_NODE) {
      // The layout can resume in the middle of a text. Restore its view node,
      // which is laid out again without being created again.
      restoreSplitText(
        viewNode as Text,
        initialPosition.parent?.viewNode ?? null,
      );
    }
    let child: Node | null;
    while ((child = viewNode.lastChild)) {
      viewNode.removeChild(child);
    }
    let sibling: ChildNode | null;
    while ((sibling = viewNode.nextSibling)) {
      sibling.remove();
    }
  }

  saveState(nodeContext: Vtree.NodeContext, column: Layout.Column) {
    this.initialPosition = nodeContext.copy();
    this.initialBreakPositions = [...column.breakPositions];
    this.initialFragmentLayoutConstraints = [
      ...column.fragmentLayoutConstraints,
    ];
    this.initialFormattingContextStates = new Map();
    LayoutUtil.saveFormattingContextState(
      nodeContext.formattingContext,
      this.initialFormattingContextStates,
    );
  }

  restoreState(nodeContext: Vtree.NodeContext, column: Layout.Column) {
    column.breakPositions = this.initialBreakPositions;
    column.fragmentLayoutConstraints = this.initialFragmentLayoutConstraints;
    LayoutUtil.restoreFormattingContextStates(
      this.initialFormattingContextStates,
    );
  }
}
