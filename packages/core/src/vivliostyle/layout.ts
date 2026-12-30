/**
 * Copyright 2013 Google, Inc.
 * Copyright 2015 Daishinsha Inc.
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
 * @fileoverview Layout - Fills a column with styled content.
 * This file does not communicate with the styling system directly.
 * Instead it goes through the layout interface that gives it one view tree
 * node at a time.
 */
import * as LayoutRetryers from "./layout-retryers";
import * as Asserts from "./asserts";
import * as Shared from "./shared";
import * as Sizing from "./sizing";
import * as Break from "./break";
import * as Logging from "./logging";
import * as Diff from "./diff";
import * as Display from "./display";
import * as Base from "./base";
import * as BreakPosition from "./break-position";
import * as FirstLetter from "./first-letter";
import * as CssCascade from "./css-cascade";
import * as Css from "./css";
import * as CssLogicalUtil from "./css-logical-util";
import * as GeometryUtil from "./geometry-util";
import * as LayoutHelper from "./layout-helper";
import * as RubyEmphasis from "./ruby-emphasis";
import * as LayoutProcessor from "./layout-processor";
import * as PageFloats from "./page-floats";
import * as Plugin from "./plugin";
import * as Matchers from "./matchers";
import * as PseudoElement from "./pseudo-element";
import * as RangeClientRects from "./range-client-rects";
import * as SemanticFootnote from "./semantic-footnote";
import * as Task from "./task";
import * as Vgen from "./vgen";
import * as VtreeImpl from "./vtree";
import { Footnote, LineFootnotePolicyLayoutConstraint } from "./footnotes";
import {
  FragmentLayoutConstraintType,
  Layout,
  RepetitiveElement,
  Selectors,
  Table,
  Vtree,
} from "./types";

export const registerFragmentIndex =
  Matchers.NthFragmentMatcher.registerFragmentIndex;
export const clearFragmentIndices =
  Matchers.NthFragmentMatcher.clearFragmentIndices;

export class AfterIfContinues implements Selectors.AfterIfContinues {
  constructor(
    public readonly sourceNode: Element,
    public readonly styler: PseudoElement.PseudoelementStyler,
  ) {}

  createElement(
    column: Layout.Column,
    parentNodeContext: Vtree.ElementNodeContext,
  ): Task.Result<Element> {
    const doc = parentNodeContext.viewNode.ownerDocument;
    const viewRoot = doc.createElement("div");
    const pseudoColumn = new PseudoColumn(column, viewRoot, parentNodeContext);
    const initialPageBreakType = pseudoColumn.getColumn().pageBreakType;
    pseudoColumn.getColumn().pageBreakType = null;
    return pseudoColumn
      .layout(this.createNodePositionForPseudoElement(), true)
      .thenAsync(() => {
        this.styler.contentProcessed["after-if-continues"] = false;
        pseudoColumn.getColumn().pageBreakType = initialPageBreakType;
        const pseudoElement = viewRoot.firstChild as Element;
        Base.setCSSProperty(pseudoElement, "display", "block");
        return Task.newResult(pseudoElement);
      });
  }

  private createNodePositionForPseudoElement(): Vtree.ChunkPosition {
    const sourceNode = PseudoElement.document.createElementNS(
      Base.NS.XHTML,
      "div",
    );
    PseudoElement.setPseudoName(sourceNode, "after-if-continues");
    const shadowContext = this.createShadowContext(sourceNode);
    const step = {
      node: sourceNode,
      shadowType: shadowContext.type,
      shadowContext,
      nodeShadow: null,
      shadowSibling: null,
    };
    const nodePosition = {
      steps: [step],
      offsetInNode: 0,
      after: false,
      preprocessedTextContent: null,
    };
    return new VtreeImpl.ChunkPosition(nodePosition as any);
  }

  private createShadowContext(root: Element): Vtree.ShadowContext {
    return new VtreeImpl.ShadowContext(
      this.sourceNode,
      root,
      null,
      null,
      null,
      Vtree.ShadowType.ROOTED,
      this.styler,
    );
  }
}

export class AfterIfContinuesLayoutConstraint
  implements Selectors.AfterIfContinuesLayoutConstraint
{
  flagmentLayoutConstraintType: FragmentLayoutConstraintType =
    "AfterIfContinue";

  constructor(
    public nodeContext: Vtree.ElementNodeContext,
    public afterIfContinues: Selectors.AfterIfContinues,
    public pseudoElementHeight: number,
  ) {}

  /** @override */
  allowLayout(
    nodeContext: Vtree.NodeContext,
    overflownNodeContext: Vtree.NodeContext,
    column: Layout.Column,
  ): boolean {
    if (
      (overflownNodeContext && !nodeContext) ||
      (nodeContext && nodeContext.overflow)
    ) {
      return false;
    } else {
      return true;
    }
  }

  /** @override */
  nextCandidate(nodeContext: Vtree.NodeContext): boolean {
    return false;
  }

  /** @override */
  postLayout(
    allowed: boolean,
    positionAfter: Vtree.NodeContext,
    initialPosition: Vtree.NodeContext,
    column: Layout.Column,
  ) {}

  /** @override */
  finishBreak(
    nodeContext: Vtree.NodeContext,
    column: Layout.Column,
  ): Task.Result<boolean> {
    if (!this.getRepetitiveElements().affectTo(nodeContext)) {
      return Task.newResult(true);
    }
    return this.afterIfContinues
      .createElement(column, this.nodeContext)
      .thenAsync((element) => {
        this.nodeContext.viewNode.appendChild(element);
        return Task.newResult(true);
      });
  }

  getRepetitiveElements() {
    return new AfterIfContinuesElementsOffset(
      this.nodeContext,
      this.pseudoElementHeight,
    );
  }

  /** @override */
  equalsTo(constraint: Layout.FragmentLayoutConstraint): boolean {
    if (!(constraint instanceof AfterIfContinuesLayoutConstraint)) {
      return false;
    }
    return (
      this.afterIfContinues ==
      (constraint as AfterIfContinuesLayoutConstraint).afterIfContinues
    );
  }

  /** @override */
  getPriorityOfFinishBreak(): number {
    return 9;
  }
}

export class AfterIfContinuesElementsOffset
  implements Selectors.AfterIfContinuesElementsOffset
{
  constructor(
    public nodeContext,
    public pseudoElementHeight,
  ) {}

  /** @override */
  calculateOffset(nodeContext: Vtree.NodeContext): number {
    if (!this.affectTo(nodeContext)) {
      return 0;
    }
    return this.pseudoElementHeight;
  }

  /** @override */
  calculateMinimumOffset(nodeContext: Vtree.NodeContext): number {
    return this.calculateOffset(nodeContext);
  }

  affectTo(nodeContext: Vtree.NodeContext): boolean {
    if (!nodeContext) {
      return false;
    }
    const sourceNode = nodeContext.shadowContext
      ? nodeContext.shadowContext.owner
      : nodeContext.sourceNode;
    if (sourceNode === this.nodeContext.sourceNode) {
      return !!nodeContext.after;
    }
    for (let n = sourceNode.parentNode; n; n = n.parentNode) {
      if (n === this.nodeContext.sourceNode) {
        return true;
      }
    }
    return false;
  }
}

function processAfterIfContinuesOfNodeContext(
  nodeContext: Vtree.NodeContext | null,
  column: Layout.Column,
): Task.Result<Vtree.NodeContext | null> {
  const host =
    nodeContext && VtreeImpl.asAfterIfContinuesNodeContext(nodeContext);
  if (!host || host.after || column.asFloatNodeContext(host)) {
    return Task.newResult(nodeContext);
  }
  const afterIfContinues = host.afterIfContinues;
  const rendered = host;
  return afterIfContinues
    .createElement(column, rendered)
    .thenAsync((pseudoElement) => {
      const pseudoElementHeight = calculatePseudoElementHeight(
        rendered,
        column,
        pseudoElement,
      );
      column.fragmentLayoutConstraints.push(
        new AfterIfContinuesLayoutConstraint(
          rendered,
          afterIfContinues,
          pseudoElementHeight,
        ),
      );
      return Task.newResult(nodeContext);
    });
}

export function processAfterIfContinues(
  result: Task.Result<Vtree.NodeContext | null>,
  column: Layout.Column,
): Task.Result<Vtree.NodeContext | null> {
  return result.thenAsync((nodeContext) =>
    processAfterIfContinuesOfNodeContext(nodeContext, column),
  );
}

export function processAfterIfContinuesOfAncestors(
  nodeContext: Vtree.NodeContext,
  column: Layout.Column,
): Task.Result<boolean> {
  const frame: Task.Frame<boolean> = Task.newFrame(
    "processAfterIfContinuesOfAncestors",
  );
  let current: Vtree.NodeContext | null = nodeContext;
  frame
    .loop(() => {
      if (current !== null) {
        const result = processAfterIfContinuesOfNodeContext(current, column);
        current = current.parent;
        return result.thenReturn(true);
      } else {
        return Task.newResult(false);
      }
    })
    .then(() => {
      frame.finish(true);
    });
  return frame.result();
}

export function calculatePseudoElementHeight(
  nodeContext: Vtree.NodeContext,
  column: Layout.Column,
  pseudoElement: Element,
): number {
  const parentNode = nodeContext.viewNode as Element;
  parentNode.appendChild(pseudoElement);
  const height = LayoutHelper.getElementHeight(
    pseudoElement,
    column,
    nodeContext.vertical,
  );
  parentNode.removeChild(pseudoElement);
  return height;
}

/**
 * Represents a constraint on layout
 */
export type LayoutConstraint = Layout.LayoutConstraint;

/**
 * Represents a constraint that allows layout if all the constraints it contains
 * allow layout.
 */
export class AllLayoutConstraint implements LayoutConstraint {
  constructor(public readonly constraints: LayoutConstraint[]) {}

  /** @override */
  allowLayout(nodeContext: Vtree.NodeContext): boolean {
    return this.constraints.every((c) => c.allowLayout(nodeContext));
  }
}

/**
 * Represents constraints on laying out fragments
 */
export type FragmentLayoutConstraint = Layout.FragmentLayoutConstraint;

export type BreakPositionAndNodeContext = Layout.BreakPositionAndNodeContext;

/**
 * Potential breaking position inside CSS box (between lines).
 * @param checkPoints array of breaking points for breakable block
 */
export class BoxBreakPosition
  extends BreakPosition.AbstractBreakPosition
  implements Layout.BoxBreakPosition
{
  private alreadyEvaluated: boolean = false;
  breakNodeContext: Vtree.NodeContext | null = null;

  /** The float after which the last line continues. (Issue #2743) */
  floatInLastLine: HTMLElement | null = null;

  constructor(
    public readonly checkPoints: Vtree.RenderedNodeContext[],
    public readonly penalty: number,
  ) {
    super();
  }

  override findAcceptableBreak(
    column: Layout.Column,
    penalty: number,
  ): Vtree.NodeContext | null {
    if (penalty < this.getMinBreakPenalty()) {
      return null;
    }
    if (!this.alreadyEvaluated) {
      this.breakNodeContext = column.findBoxBreakPosition(this, penalty > 0);
      this.alreadyEvaluated =
        !!this.breakNodeContext || penalty > 0 || !!column.pseudoParent;
    }
    return this.breakNodeContext;
  }

  override getMinBreakPenalty(): number {
    return this.penalty;
  }

  override getNodeContext(): Vtree.NodeContext | null {
    return this.alreadyEvaluated
      ? this.breakNodeContext
      : this.checkPoints.at(-1);
  }
}

export function validateCheckPoints(
  checkPoints: Vtree.RenderedNodeContext[],
): void {
  for (let i = 1; i < checkPoints.length; i++) {
    const cp0 = checkPoints[i - 1];
    const cp1 = checkPoints[i];
    if (cp0 === cp1) {
      Logging.logger.warn("validateCheckPoints: duplicate entry");
    } else if (cp0.boxOffset >= cp1.boxOffset) {
      Logging.logger.warn("validateCheckPoints: incorrect boxOffset");
    } else if (cp0.sourceNode == cp1.sourceNode) {
      if (cp1.after) {
        if (cp0.after) {
          Logging.logger.warn("validateCheckPoints: duplicate after points");
        }
      } else {
        if (!cp0.after) {
          if (
            cp1.boxOffset - cp0.boxOffset !=
            cp1.offsetInNode - cp0.offsetInNode
          ) {
            Logging.logger.warn(
              "validateCheckPoints: boxOffset inconsistent with offsetInNode",
            );
          }
        }
      }
    }
  }
}

/**
 * An invisible box left at the place of a CSS float in the flow, as a float of
 * the browser, so that the content after it avoids the float. (Issue #1290)
 */
type FloatSpacer = {
  spacer: HTMLElement;
  floatSide: string;
  clearLR: string | null;
  /** The margin box of the float, rotated for vertical writing mode */
  floatHorBox: GeometryUtil.Rect;
  /** The browser cannot put the spacer where the float is */
  misplaced?: boolean;
  /** The smallest line height of the content beside the float */
  lineHeight: number;
  /** The properties of the float for its `shape-outside`, or null */
  shape: { [name: string]: string } | null;
};

/** The properties that determine the shape of a float with `shape-outside` */
const floatShapeProps = [
  "shape-outside",
  "shape-margin",
  "shape-image-threshold",
  ...["top", "right", "bottom", "left"].flatMap((side) => [
    `margin-${side}`,
    `border-${side}-width`,
    `padding-${side}`,
  ]),
  ...["top-left", "top-right", "bottom-right", "bottom-left"].map(
    (corner) => `border-${corner}-radius`,
  ),
];

/**
 * A float laid out in a column, recorded to be placed again later if its
 * block parent moves (Issue #1292).
 */
type PendingFloat = {
  element: HTMLElement;
  floatSide: string;
  /** The clear side of the float in geometry, or null */
  clearLR: string | null;
  parent: Vtree.NodeContext | null;
  /** The inline range available to the float (rotated coordinates) */
  x1: number;
  x2: number;
  /** The margin box at the static position (rotated coordinates) */
  staticFloatHorBox: GeometryUtil.Rect;
  /**
   * The margin box where the float element was placed (client coordinates),
   * to restore its position if it is not moved
   */
  floatBox: GeometryUtil.Rect;
  /** The block parent that may move, or null if it does not move */
  parentViewNode: Element | null;
  /** The block-start edge of the parent when the float was laid out */
  parentBlockStart: number;
  floatSpacer: FloatSpacer;
};

/**
 * A block with clearance. The clearance depends on the margins of its children
 * that collapse with its own, which are not known until its in-flow content is
 * reached. (Issue #2618)
 */
type PendingClearance = {
  element: Element;
  spacer: HTMLElement;
  /** The clear side in geometry */
  clearLR: string;
  /** Where the floats to clear end, except the pending ones */
  clearEdge: number;
};

/**
 * The float layout state before the first pending float (Issue #1292).
 */
type FloatLayoutState = {
  bands: GeometryUtil.Band[];
  leftFloatEdge: number;
  rightFloatEdge: number;
  bottommostFloatTop: number;
};

export class Column extends VtreeImpl.Container implements Layout.Column {
  last: Node | null;
  viewDocument: Document;
  // Issue #1842: true only for columns reached after automatic column overflow.
  isNonFirstColumn: boolean = false;
  isFloat: boolean = false;
  isFootnote: boolean = false;
  forceFootnote: boolean = false;
  startEdge: number = 0;
  endEdge: number = 0;
  beforeEdge: number = 0;
  afterEdge: number = 0;
  footnoteEdge: number = 0;
  chunkPositions: Vtree.ChunkPosition[] = [];
  bands: GeometryUtil.Band[];
  /** The bands without the CSS floats */
  exclusionBands: GeometryUtil.Band[];
  private floatSpacers: FloatSpacer[] = [];
  overflown: boolean = false;
  breakPositions: BreakPosition.BreakPosition[] = [];
  pageBreakType: string | null = null;
  pageBreakTypeInCells: string | null = null;
  forceNonfitting: boolean = true;
  pushedOutByStartMargin: boolean = false;
  leftFloatEdge: number = 0; // bottom of the bottommost left float
  rightFloatEdge: number = 0; // bottom of the bottommost right float
  bottommostFloatTop: number = 0; // Top of the bottommost float
  // A float divided at the end of the page is placed by the browser, and so
  // are the floats after it in the column. (Issue #2500)
  private leavesFloatsToBrowser: boolean = false;
  // The next layoutNext() lays out a float from its start again.
  private isFloatRestarted: boolean = false;
  /**
   * Floats laid out since the first float that may have to move with its
   * block parent (see resolvePendingFloats()), and the float layout state
   * before them.
   */
  private pendingFloats: PendingFloat[] = [];
  private stateBeforePendingFloats: FloatLayoutState | null = null;
  private pendingClearances: PendingClearance[] = [];
  stopAtOverflow: boolean = true;
  lastAfterPosition: Vtree.NodePosition | null = null;
  fragmentLayoutConstraints: FragmentLayoutConstraint[] = [];
  pseudoParent: Column | null = null;
  /**
   * The view element of the table cell, in the column for its contents
   */
  tableCell: Element | null = null;
  nodeContextOverflowingDueToRepetitiveElements: Vtree.NodeContext | null =
    null;
  /**
   * The edge last measured by checkOverflowAndSaveEdge() (with the block-end
   * insets of open ancestors suppressed), kept for the edge break position
   * saved at it by checkOverflowAndSaveEdgeAndBreakPosition() (see
   * EdgeBreakPosition#edgeWhenSaved).
   */
  private lastCheckedEdge: {
    nodeContext: Vtree.NodeContext;
    edge: number;
  } | null = null;
  blockDistanceToBlockEndFloats: number = NaN;
  /**
   * Block size by which the browser's column is reduced for the space of the
   * repeated elements (e.g. a table header) inserted when the column layout
   * finishes (see updateBlockSizeReductionForRepetitiveElements()).
   */
  private repetitiveElementsBlockSizeReduction: number = 0;
  lastLineStride: number = 0;
  breakAtTheEdgeBeforeFloat: string | null = null;
  /**
   * The node before which a break before the current line of a flex container
   * is, or null if the line is at the start of the column.
   */
  private flexLineStart: Vtree.RenderedNodeContext | null = null;
  /**
   * The edge before the current item of a flex container, if it seems to be in
   * the same line as the item before it. That is not known before its content
   * is laid out.
   */
  private flexItemEdge: {
    nodeContext: Vtree.RenderedNodeContext;
    /** The break value of the edge after the item before it */
    breakAfterPrevious: string | null;
  } | null = null;
  private lineFootnoteOverflowEdge: number | null = null;
  /**
   * Break positions saved before a text node (see skipEdges()). Unlike a
   * break inside text, whose text node ends at the break, the text node at
   * such a break moves to the next fragment, so it is removed when the break
   * is chosen. (Issue #2285)
   */
  private readonly breakBeforeTextPositions =
    new WeakSet<Layout.BreakPosition>();
  /**
   * The CSS floats before the content at each break position saved because
   * the content starts a line right after them (see
   * startsLineAfterOutOfFlow() and isBreakBesideCssFloat()).
   */
  private readonly floatsBeforeBreakPositions = new WeakMap<
    Layout.BreakPosition,
    Element[]
  >();
  /**
   * The block-end edge of the margin box of each CSS float placed by
   * layoutFloat(), in the client coordinates. Unlike the client rect of the
   * float element, it is not affected by the browser's column breaking.
   */
  private readonly cssFloatAfterEdges = new WeakMap<Element, number>();
  /**
   * The CSS floats processed by layoutFloat() that belong beside the preceding
   * float, also when they do not fit there in the block direction.
   */
  private readonly cssFloatsBesidePrevious = new WeakSet<Element>();

  readonly pageFloatLayoutContext: PageFloats.AttachedPageFloatLayoutContext;

  constructor(
    element: HTMLElement,
    public layoutContext: Vtree.LayoutContext,
    public clientLayout: Vtree.ClientLayout,
    public readonly layoutConstraint: LayoutConstraint,
    pageFloatLayoutContext: PageFloats.UnattachedPageFloatLayoutContext,
    geometry: Vtree.ContainerGeometry,
    innerShape: GeometryUtil.Shape | null,
    exclusions: GeometryUtil.Shape[],
    public flowRootFormattingContext: Vtree.FormattingContext,
  ) {
    super(element);

    // Mark this column (including subclasses such as PageFloatArea) as a root column for layout processing
    LayoutHelper.setAsRootColumn(this);

    this.last = element.lastChild;
    this.viewDocument = element.ownerDocument;
    this.pageFloatLayoutContext = pageFloatLayoutContext.withContainer(this);

    VtreeImpl.copyGeometry(geometry, this);
    this.innerShape = innerShape;
    this.exclusions = exclusions;
    // measure() writes the width/height CSS; a freshly created element's left/top
    // CSS is written by the caller before construction. An adopted container's
    // element keeps its existing position.
    this.exclusionBands = this.measure();
    this.floatSpacers = [];
    this.createFloats();
    this.bands = this.getInitialFloatBands();
  }

  getTopEdge(): number {
    return this.vertical
      ? this.getInlineDir() < 0
        ? this.endEdge
        : this.startEdge
      : this.beforeEdge;
  }

  getBottomEdge(): number {
    return this.vertical
      ? this.getInlineDir() < 0
        ? this.startEdge
        : this.endEdge
      : this.afterEdge;
  }

  getLeftEdge(): number {
    return this.vertical
      ? this.getBoxDir() < 0
        ? this.afterEdge
        : this.beforeEdge
      : this.rtl
        ? this.endEdge
        : this.startEdge;
  }

  getRightEdge(): number {
    return this.vertical
      ? this.getBoxDir() < 0
        ? this.beforeEdge
        : this.afterEdge
      : this.rtl
        ? this.startEdge
        : this.endEdge;
  }

  asFloatNodeContext(
    nodeContext: Vtree.NodeContext,
  ): Vtree.FloatNodeContext | null {
    const elementContext = VtreeImpl.asElementNodeContext(nodeContext);
    return elementContext &&
      !!elementContext.floatSide &&
      (!this.isFloat || !!elementContext.parent)
      ? (elementContext as Vtree.FloatNodeContext)
      : null;
  }

  stopByOverflow(nodeContext: Vtree.NodeContext): boolean {
    return this.stopAtOverflow && !!nodeContext && nodeContext.overflow;
  }

  private almostEquals(
    a: number,
    b: number,
    precision = this.clientLayout.pixelRatio === 0
      ? 0.5
      : 1.5 / (this.clientLayout.pixelRatio || 1),
  ): boolean {
    return Math.abs(a - b) < precision;
  }

  private getFloatLayoutUnit(): number {
    // Disable artificial float/clear compensation when pixelRatio=0 so
    // rendering follows native browser float precision without artificial
    // offsets. This is used for WPT reftests and also applies to environments
    // where pixelRatio emulation is unavailable. (Issue #1913)
    if (this.clientLayout.pixelRatio === 0) {
      return 0;
    }
    return 1 / (this.clientLayout.pixelRatio || 1);
  }

  private getFloatLayoutTolerance(floatUnit: number): number {
    // Even when compensation is disabled by pixelRatio=0, keep a 1px
    // tolerance so tiny DOM measurement deltas do not create a clearance
    // spacer. (Issue #1913)
    return floatUnit || 1;
  }

  isOverflown(edge: number, afterEdge = this.footnoteEdge): boolean {
    // Prevent incorrect overflow detection due to precision issues,
    // especially when the footnote edge is touching the edge of a
    // multi-column box, getBoundingClientRect() of its child element
    // spanning multiple columns may return a value that is slightly
    // (about 1.2/pixelRatio) beyond the parent multi-column box edge,
    // which may cause incorrect overflow detection and thus layout failure.
    // (Issue #1460)
    // Use a wider tolerance (1.5px) even when pixelRatio=0, because
    // multi-column measurement errors in exclusion shapes can make
    // footnoteEdge ~1.2px too small while the default 0.5px precision
    // (needed for float band snapping, Issue #1917) is too tight.
    // A zero block-size region only takes zero block-size content, so even
    // thin content must count as overflow there. (Issue #391)
    const precision = this.isZeroBlockSizeRegion()
      ? 0.01
      : 1.5 / (this.clientLayout.pixelRatio || 1);
    if (this.almostEquals(edge, afterEdge, precision)) {
      return false;
    }

    if (this.getBoxDir() < 0) {
      return edge < afterEdge;
    } else {
      return edge > afterEdge;
    }
  }

  getExclusions(): GeometryUtil.Shape[] {
    const pageFloatExclusions =
      this.pageFloatLayoutContext.getFloatFragmentExclusions();
    return this.exclusions.concat(pageFloatExclusions);
  }

  openAllViews(position: Vtree.NodePosition): Task.Result<Vtree.NodeContext> {
    const frame: Task.Frame<Vtree.NodeContext> = Task.newFrame("openAllViews");
    const steps = position.steps;
    this.layoutContext.setViewRoot(this.element, this.isFootnote);
    let stepIndex = steps.length - 1;
    let nodeContext: Vtree.NodeContext | null = null;
    frame
      .loop(() => {
        while (stepIndex >= 0) {
          const prevContext = nodeContext;
          if (prevContext) {
            // The rest of a float divided at the page break (Issue #2500)
            if (this.isInlineFloat(prevContext)) {
              this.leaveFloatToBrowser(prevContext);
            }
            if (this.isFloatPlacedByBrowser(prevContext)) {
              LayoutHelper.setDividedFloat(prevContext.viewNode as Element);
            }
          }
          nodeContext = prevContext
            ? VtreeImpl.makeNodeContextFromNodePositionStep(
                steps[stepIndex],
                prevContext,
              )
            : VtreeImpl.makeRootNodeContextFromNodePositionStep(
                VtreeImpl.rootStepOfNodePosition(position),
                this.flowRootFormattingContext,
              );
          if (stepIndex == 0) {
            nodeContext.offsetInNode =
              this.calculateOffsetInNodeForNodeContext(position);
            nodeContext.after = position.after;
            nodeContext.preprocessedTextContent =
              position.preprocessedTextContent;
            if (nodeContext.after) {
              break;
            }
          }
          const r = this.layoutContext.setCurrent(
            nodeContext,
            stepIndex == 0 && nodeContext.offsetInNode == 0,
          );
          stepIndex--;
          if (r.isPending()) {
            return r;
          }
        }
        return Task.newResult(false);
      })
      .then(() => {
        Asserts.assert(nodeContext);
        frame.finish(nodeContext);
      });
    return frame.result();
  }

  calculateOffsetInNodeForNodeContext(position: Vtree.NodePosition): number {
    if (position.processedOffset != null) return position.processedOffset;
    return position.preprocessedTextContent
      ? Diff.resolveNewIndex(
          position.preprocessedTextContent,
          position.offsetInNode,
        )
      : position.offsetInNode;
  }

  /**
   * @param count first-XXX nesting identifier
   */
  maybePeelOff(
    position: Vtree.NodeContext,
    count: number,
  ): Task.Result<Vtree.NodeContext> {
    if (
      position.firstPseudo &&
      position.inline &&
      !position.after &&
      position.firstPseudo.count == 0
    ) {
      // first char
      const textPosition = VtreeImpl.asTextNodeContext(position);
      if (textPosition) {
        const viewNode = textPosition.viewNode;
        const text = viewNode.textContent;
        let firstLetterContext = position.parent;
        while (
          firstLetterContext?.parent?.firstPseudo === position.firstPseudo
        ) {
          firstLetterContext = firstLetterContext.parent;
        }
        const firstLetterView = firstLetterContext?.viewNode as Element;
        // The text left in the pseudo-element before this text: white space
        // and punctuation. Its line breaks are not preserved ones, even if
        // those of this text are.
        const leadingText =
          firstLetterView?.textContent
            .slice(0, firstLetterView.textContent.length - text.length)
            .replace(/[\n\r\f]/g, " ") ?? "";
        let containingBlock = position.parent;
        while (containingBlock?.inline && !containingBlock.establishesBFC) {
          containingBlock = containingBlock.parent;
        }
        const firstLetterText = FirstLetter.firstLetterText(
          leadingText + text,
          {
            lang: containingBlock?.lang,
            lineBreaksPreserved: position.lineBreaksPreserved,
          },
        );
        // Leave leading white space and punctuation in the pseudo-element while
        // traversing comments and inline wrappers. A preserved break ends the
        // first line.
        if (
          FirstLetter.canPrecedeFirstLetter(
            leadingText + text,
            position.lineBreaksPreserved,
          ) &&
          this.layoutContext.hasFollowingInlineText(position)
        ) {
          return Task.newResult(position);
        }
        let firstLetterLength = Math.max(
          firstLetterText.length - leadingText.length,
          0,
        );
        if (firstLetterLength > 0) {
          const source = VtreeImpl.caseSources.get(viewNode);
          while (source?.[firstLetterLength] === "") firstLetterLength++;
          viewNode.textContent = text.slice(0, firstLetterLength);
        }
        const peeled = this.layoutContext.peelOff(
          textPosition,
          firstLetterLength,
        );
        if (
          !firstLetterLength &&
          firstLetterView?.nodeType === 1 &&
          PseudoElement.getPseudoName(firstLetterView) === "first-letter" &&
          FirstLetter.canPrecedeFirstLetter(firstLetterView.textContent)
        ) {
          firstLetterView.replaceWith(...firstLetterView.childNodes);
        }
        return peeled;
      }
    }
    return Task.newResult<Vtree.NodeContext>(position);
  }

  /**
   * Builds the view until a CSS box edge is reached.
   * @param position start source position.
   * @param checkPoints array to append possible breaking points.
   * @param endBox the inline box at the end of which to stop, if any.
   * @return holding box edge position reached or null if the source is exhausted.
   */
  buildViewToNextBlockEdge(
    position: Vtree.NodeContext,
    checkPoints: Vtree.RenderedNodeContext[],
    endBox: Node | null = null,
  ): Task.Result<Vtree.NodeContext> {
    let violateConstraint = false;
    const frame: Task.Frame<Vtree.NodeContext> = Task.newFrame(
      "buildViewToNextBlockEdge",
    );
    frame
      .loopWithFrame((bodyFrame) => {
        const renderedPos = VtreeImpl.asRenderedNodeContext(position);
        if (
          renderedPos &&
          !LayoutHelper.isSpecialNodeContext(renderedPos) &&
          // Prevent breaking inside SVG etc. (Issue #1406)
          renderedPos.viewNode.parentElement?.namespaceURI === Base.NS.XHTML
        ) {
          checkPoints.push(renderedPos.copy());

          // Prevent performance degradation when the text block is very large.
          // (Issue #1256)
          const CHECKPOINTS_THRESHOLD = 1000;
          if (checkPoints.length > CHECKPOINTS_THRESHOLD) {
            const element =
              renderedPos.viewNode.nodeType === 1
                ? (renderedPos.viewNode as Element)
                : renderedPos.viewNode.parentElement;
            const rect = this.clientLayout.getElementClientRect(element);

            // Check if the box position is beyond column breaks with
            // the browser's column breaking.
            const columnOver = LayoutHelper.checkIfBeyondColumnBreaks(
              rect,
              this.writingMode,
            );
            if (columnOver >= 2) {
              // When the box position is beyond two or more column breaks,
              // it should not be necessary to continue processing further
              // because it will be processed again in the next column.
              // Exit the loop
              bodyFrame.breakLoop();
              return;
            }
          }
        }
        this.maybePeelOff(position, 0).then((position1Param) => {
          const position1 = position1Param as Vtree.NodeContext;
          if (position1 !== position) {
            position = position1;
            if (checkPoints.at(-1)?.viewNode.parentNode === null) {
              // The text is moved out of ::first-letter
              checkPoints.pop();
            }
            const renderedPeeled = VtreeImpl.asRenderedNodeContext(position1);
            if (
              renderedPeeled &&
              !LayoutHelper.isSpecialNodeContext(renderedPeeled)
            ) {
              checkPoints.push(renderedPeeled.copy());
            }
          }
          this.nextInTree(position).then((positionParam) => {
            position = positionParam as Vtree.NodeContext;
            if (!position) {
              // Exit the loop
              bodyFrame.breakLoop();
              return;
            }
            if (
              violateConstraint ||
              !this.layoutConstraint.allowLayout(position)
            ) {
              violateConstraint = true;
              position = position.modify();
              position.overflow = true;
            }
            const floatNodeContext = this.asFloatNodeContext(position);
            if (
              floatNodeContext &&
              // Exclude normal floats (fix for issue #611)
              (PageFloats.isPageFloat(floatNodeContext.floatReference) ||
                floatNodeContext.floatSide === "footnote")
            ) {
              this.layoutFloatOrFootnote(floatNodeContext).then(
                (positionParam) => {
                  position = positionParam;
                  if (this.pageFloatLayoutContext.isInvalidated()) {
                    position = null;
                  }
                  if (!position) {
                    bodyFrame.breakLoop();
                    return;
                  }
                  if (position.pluginProps["lineFootnoteOverflow"]) {
                    bodyFrame.breakLoop();
                    return;
                  }
                  bodyFrame.continueLoop();
                },
              );
            } else if (
              !position.inline ||
              (position.after && endBox && position.viewNode === endBox)
            ) {
              // Exit the loop
              bodyFrame.breakLoop();
            } else {
              // Continue the loop
              bodyFrame.continueLoop();
            }
          });
        });
      })
      .then(() => {
        frame.finish(position);
      });
    return frame.result();
  }

  nextInTree(
    position: Vtree.NodeContext,
    atUnforcedBreak?: boolean,
  ): Task.Result<Vtree.NodeContext | null> {
    const cont = this.layoutContext.nextInTree(position, atUnforcedBreak);
    return processAfterIfContinues(cont, this);
  }

  /**
   * Builds the view for a single unbreakable element.
   * @param position start source position.
   * @return holding box edge position reached or null if the source is exhausted.
   */
  buildDeepElementView(
    position: Vtree.NodeContext,
  ): Task.Result<Vtree.NodeContext> {
    if (!position.viewNode) {
      return Task.newResult(position);
    }
    let checkPoints: Vtree.RenderedNodeContext[] = [];
    const sourceNode = position.sourceNode;
    const viewNode = position.viewNode;
    const frame: Task.Frame<Vtree.NodeContext> = Task.newFrame(
      "buildDeepElementView",
    );

    // TODO: end the loop based on depth, not sourceNode comparison
    frame
      .loopWithFrame((bodyFrame) => {
        const renderedPos = VtreeImpl.asRenderedNodeContext(position);
        if (
          renderedPos &&
          renderedPos.inline &&
          !LayoutHelper.isSpecialNodeContext(renderedPos)
        ) {
          checkPoints.push(renderedPos.copy());
        } else {
          if (checkPoints.length > 0) {
            this.postLayoutBlock(position, checkPoints);
          }
          checkPoints = [];
        }
        this.maybePeelOff(position, 0).then((position1Param) => {
          const position1 = position1Param as Vtree.NodeContext;
          if (position1 !== position) {
            let p: Vtree.NodeContext | null = position1;
            while (p && p.sourceNode != sourceNode) {
              p = p.parent;
            }
            if (p == null) {
              // outside of the subtree
              position = position1;
              bodyFrame.breakLoop();
              return;
            }
            const renderedPeeled = VtreeImpl.asRenderedNodeContext(position1);
            if (
              renderedPeeled &&
              !LayoutHelper.isSpecialNodeContext(renderedPeeled)
            ) {
              checkPoints.push(renderedPeeled.copy());
            }
          }
          this.nextInTree(position1).then((positionParam) => {
            position = positionParam as Vtree.NodeContext;
            if (!position || position.sourceNode == sourceNode) {
              bodyFrame.breakLoop();
              return;
            }
            if (!this.layoutConstraint.allowLayout(position)) {
              position = position.modify();
              position.overflow = true;
              if (this.stopAtOverflow) {
                bodyFrame.breakLoop();
                return;
              }
            }
            const floatNodeContext = this.asFloatNodeContext(position);
            if (
              floatNodeContext &&
              // A float preceding the first letter belongs to the outer
              // block, unlike normal nested floats (issue #611).
              (floatNodeContext.pluginProps["outsideFirstLetter"] ||
                PageFloats.isPageFloat(floatNodeContext.floatReference) ||
                floatNodeContext.floatSide === "footnote")
            ) {
              this.layoutFloatOrFootnote(floatNodeContext).then(
                (positionParam) => {
                  position = positionParam;
                  if (this.pageFloatLayoutContext.isInvalidated()) {
                    position = null;
                  }
                  if (!position) {
                    bodyFrame.breakLoop();
                    return;
                  }
                  bodyFrame.continueLoop();
                },
              );
              return;
            }
            bodyFrame.continueLoop();
          });
        });
      })
      .then(() => {
        if (checkPoints.length > 0) {
          this.postLayoutBlock(position, checkPoints);
        }
        if (viewNode.nodeType === 1) {
          LayoutHelper.useNativeFirstLinesIn(viewNode as Element);
        }
        frame.finish(position);
      });
    return frame.result();
  }

  /**
   * Create a single floating element (for exclusion areas).
   * @param ref container's child to insert float before (can be null).
   * @param side float side ("left" or "right").
   * @param width float inline dimension.
   * @param height float box progression dimension.
   * @return newly created float element.
   */
  // Geometry bands use top-to-bottom coordinates for the vertical inline
  // axis. In sideways-lr CSS float:left is at the bottom (line-left).
  private floatSideInGeometry(side: string): string {
    return this.writingMode === "sideways-lr"
      ? side === "left"
        ? "right"
        : side === "right"
          ? "left"
          : side
      : side;
  }

  createFloat(
    ref: Node | null,
    side: string,
    width: number,
    height: number,
  ): Element {
    const div = this.viewDocument.createElement("div");
    if (this.vertical) {
      if (height >= this.height) {
        height -= 0.1;
      }
      if (height < 1) {
        height = 0;
      }
      Base.setCSSProperty(div, "height", `${width}px`);
      Base.setCSSProperty(div, "width", `${height}px`);
    } else {
      if (width >= this.width) {
        width -= 0.1;
      }
      if (width < 1) {
        width = 0;
      }
      Base.setCSSProperty(div, "width", `${width}px`);
      Base.setCSSProperty(div, "height", `${height}px`);

      // In horizontal writing mode, WebKit rounds the top of a float down to a
      // whole pixel when it looks for the floats beside a line. Leave out the
      // first pixel, so that the float does not shorten the line before it.
      // (Issue #2705)
      if (Base.browserType === "webkit" && width > 0 && height > 2) {
        Base.setCSSProperty(div, "shape-outside", "inset(1px 0 0 0)");
      }
    }
    Base.setCSSProperty(div, "float", this.floatSideInGeometry(side));
    Base.setCSSProperty(div, "clear", this.floatSideInGeometry(side));

    // enable to visualize
    // Base.setCSSProperty(div, "background-color", "#50F0FF");
    this.element.insertBefore(div, ref);
    return div;
  }

  /**
   * Remove all the exclusion floats.
   */
  killFloats(): void {
    let c: Node | null = this.element.firstChild;
    while (c) {
      const nc = c.nextSibling;
      if (c.nodeType == 1) {
        const e = c as HTMLElement;
        const f = e.style.cssFloat;
        if (f == "left" || f == "right" || f === "none") {
          this.element.removeChild(e);
        } else {
          break;
        }
      }
      c = nc;
    }
    for (const { spacer } of this.floatSpacers) {
      spacer.style.display = "none";
    }
  }

  /**
   * Put the spacer of a CSS float where the float is.
   *
   * @returns false if the browser cannot put it there
   */
  private placeFloatSpacer(floatSpacer: FloatSpacer): boolean {
    const { spacer, floatSide, clearLR, floatHorBox, lineHeight, shape } =
      floatSpacer;
    const { style } = spacer;
    const width = floatHorBox.x2 - floatHorBox.x1;
    const maxY2 = this.getBoxDir() * this.afterEdge;
    const height = this.fitHeightToLines(
      Math.min(floatHorBox.y2, maxY2) - floatHorBox.y1,
      lineHeight,
      // The shape of an image has only its whole pixel rows. (Issue #2918)
      /(url|gradient|image-set)\(/.test(shape?.["shape-outside"]),
    );
    if (width < 0 || height < 0) {
      style.display = "none";
      return true;
    }
    style.cssText = "";
    style.setProperty(this.vertical ? "height" : "width", `${width}px`);
    style.setProperty(this.vertical ? "width" : "height", `${height}px`);
    style.setProperty("float", this.floatSideInGeometry(floatSide));
    if (clearLR) {
      this.setCssClear(spacer, clearLR);
    }
    if (shape && floatHorBox.y2 < maxY2 + 1) {
      // The boxes of the spacer are those of the float. The shape of a float
      // taller than the column does not fit the shorter spacer. (Issue #2535)
      style.setProperty("box-sizing", "border-box");
      style.setProperty("border", "0 solid transparent");
      for (const name in shape) {
        style.setProperty(name, shape[name]);
      }
      const margin = this.getComputedMargin(spacer);
      style.width = `${parseFloat(style.width) - margin.left - margin.right}px`;
      style.height = `${parseFloat(style.height) - margin.top - margin.bottom}px`;
    }
    return this.isSpacerInPlace(floatSpacer);
  }

  /**
   * Lines are slightly shorter than specified (--viv-layoutUnitAdj, and the
   * rounding to the layout unit). Make a spacer shorter by as much as the lines
   * beside it. Otherwise a float that is exactly as tall as these lines narrows
   * the next line. (Issue #1494, #1738, #2720)
   */
  private fitHeightToLines(
    height: number,
    lineHeight: number,
    keepUnlessLinesFit = false,
  ): number {
    const { layoutUnitPerPixel } = this.clientLayout;
    if (Base.browserType === "webkit" || lineHeight === Infinity) {
      return height;
    }
    const lineCount = Math.round(height / lineHeight);
    // Add 0.1 because the computed value is rounded to six digits.
    const linesHeight =
      (lineCount * Math.floor(lineHeight * layoutUnitPerPixel + 0.1)) /
      layoutUnitPerPixel;
    return Math.abs(height - linesHeight) <=
      (lineCount * 3 + 1) / layoutUnitPerPixel
      ? linesHeight
      : keepUnlessLinesFit
        ? height
        : height - lineCount / layoutUnitPerPixel;
  }

  /**
   * @returns the computed line height in px, or Infinity for `normal`
   */
  private getLineHeight(element: Element): number {
    const { lineHeight } = this.clientLayout.getElementComputedStyle(element);
    return parseFloat(lineHeight) || Infinity;
  }

  private getFloatShape(float: Element): FloatSpacer["shape"] {
    const style = this.clientLayout.getElementComputedStyle(float);
    return style.getPropertyValue("shape-outside") === "none"
      ? null
      : Object.fromEntries(
          floatShapeProps.map((name) => [name, style.getPropertyValue(name)]),
        );
  }

  private getHorBox(element: Element, withMargin = false): GeometryUtil.Rect {
    const { left, top, right, bottom } =
      LayoutHelper.getElementClientRectAdjusted(
        this.clientLayout,
        element,
        this.writingMode,
      );
    const box = new GeometryUtil.Rect(left, top, right, bottom);
    if (withMargin) {
      const margin = this.getComputedMargin(element);
      box.x1 -= margin.left;
      box.y1 -= margin.top;
      box.x2 += margin.right;
      box.y2 += margin.bottom;
    }
    return this.vertical ? GeometryUtil.rotateBox(box, this.getBoxDir()) : box;
  }

  private isSpacerInPlace(floatSpacer: FloatSpacer): boolean {
    if (this.pendingFloats.some((f) => f.floatSpacer === floatSpacer)) {
      // It can move until the content after the float is laid out, because the
      // margins of the empty parent collapse.
      return true;
    }
    const { spacer, floatHorBox, shape } = floatSpacer;
    const box = this.getHorBox(spacer, !!shape);
    return (
      Math.abs(box.x1 - floatHorBox.x1) < 1 &&
      Math.abs(box.y1 - floatHorBox.y1) < 1 &&
      // The box is larger if the browser divided the spacer into two columns.
      box.y2 < floatHorBox.y2 + 1
    );
  }

  /**
   * Check the spacers when more content has been laid out. If a line cannot
   * break beside a float in it, the browser moves the spacer to the next line
   * together with the words.
   *
   * @param node the first node of the content
   */
  private checkFloatSpacers(node: Node): void {
    if (this.floatSpacers.length === 0) {
      return;
    }
    const element =
      node.nodeType === 1 ? (node as Element) : node.parentElement;
    const lineHeight = this.getLineHeight(element);
    for (const floatSpacer of this.floatSpacers) {
      const { spacer, misplaced } = floatSpacer;
      if (!misplaced && spacer.isConnected && spacer.style.display !== "none") {
        if (
          lineHeight < floatSpacer.lineHeight &&
          this.getHorBox(element).y1 < floatSpacer.floatHorBox.y2 - 1
        ) {
          floatSpacer.lineHeight = lineHeight;
          this.placeFloatSpacer(floatSpacer);
        }
        if (!this.isSpacerInPlace(floatSpacer)) {
          this.avoidMisplacedFloat(floatSpacer);
        }
      }
    }
  }

  /**
   * Exclude a CSS float with the exclusion floats at the start of the column.
   */
  private avoidMisplacedFloat(floatSpacer: FloatSpacer): void {
    floatSpacer.misplaced = true;
    this.killFloats();
    this.createFloats();
  }

  /**
   * Create exclusion floats for a column.
   */
  createFloats(): void {
    const ref = this.element.firstChild;
    let bands = this.exclusionBands;
    const misplacedFloats = this.floatSpacers.filter(
      ({ spacer, misplaced }) => misplaced && spacer.isConnected,
    );
    if (misplacedFloats.length > 0) {
      bands = this.cloneBands(bands);
      const bandsBox = this.getFloatBandsBox();
      for (const { spacer, floatHorBox, floatSide } of misplacedFloats) {
        const { x1, y1, x2, y2 } = floatHorBox;
        const box = new GeometryUtil.Rect(x1, y1, x2, y2);
        const parentBox = this.getHorBox(spacer.parentElement);
        // The lines of a block that extends beyond the column (Issue #2569)
        // avoid the floats in the column only. Smaller widths are ignored below.
        if (floatSide === "left" && parentBox.x1 < bandsBox.x1 - 1) {
          box.x2 = Math.max(x2, bandsBox.x1 + 2);
        } else if (floatSide === "right" && parentBox.x2 > bandsBox.x2 + 1) {
          box.x1 = Math.min(x1, bandsBox.x2 - 2);
        }
        GeometryUtil.addFloatToBands(bandsBox, bands, box, null, floatSide);
      }
    }
    const x1 = this.vertical ? this.getTopEdge() : this.getLeftEdge();
    const x2 = this.vertical ? this.getBottomEdge() : this.getRightEdge();
    const y1 = this.getBoxDir() * this.beforeEdge;
    const y2 = this.getBoxDir() * this.afterEdge;
    let foundNonZeroWidthBand: GeometryUtil.Band | null = null;

    // First pass: adjust band edges to column edges if they are almost equal
    // to avoid creating unnecessary floats that may cause layout issues.
    // (Issue #1460)
    // In multi-column layout, getBoundingClientRect() of a child element
    // spanning multiple columns can be offset by ~1.2px from the parent
    // column box edges in all directions. Use wider tolerance for bands
    // that approximately span the full column width (indicating a content
    // area band affected by multi-column measurement offset), but keep
    // default tolerance for partial-width bands (e.g. flexbox alignment
    // exclusions) to avoid incorrectly snapping them. (Issue #1917)
    const widerPrecision = 1.5 / (this.clientLayout.pixelRatio || 1);
    for (const band of bands) {
      // Check if this band approximately spans the full column width
      // (both x edges are close to column edges within wider tolerance).
      // Such bands are likely affected by multi-column measurement offset
      // and need wider snapping precision.
      const isFullWidthBand =
        Math.abs(band.x1 - x1) < widerPrecision &&
        Math.abs(band.x2 - x2) < widerPrecision;
      const precision = isFullWidthBand ? widerPrecision : undefined;
      if (this.almostEquals(band.x1, x1, precision)) {
        band.x1 = x1;
      } else if (this.almostEquals(band.x1, x2, precision)) {
        band.x1 = x2;
      }
      if (this.almostEquals(band.x2, x2, precision)) {
        band.x2 = x2;
      } else if (this.almostEquals(band.x2, x1, precision)) {
        band.x2 = x1;
      }
      if (this.almostEquals(band.y1, y1, precision)) {
        band.y1 = y1;
      } else if (this.almostEquals(band.y1, y2, precision)) {
        band.y1 = y2;
      }
      if (this.almostEquals(band.y2, y2, precision)) {
        band.y2 = y2;
      } else if (this.almostEquals(band.y2, y1, precision)) {
        band.y2 = y1;
      }
    }

    // Compute float heights rounded to renderable precision and adjust at
    // boundaries between bands with different float widths to prevent text
    // from wrapping incorrectly due to sub-pixel float height rounding.
    // (Issue #1738)
    // This also fixes incorrect wrapping when float heights specified with
    // lh/rlh units slightly exceed actual line heights. (Issue #1494)
    // When pixelRatio=0, skip rounding/adjustment and keep native float
    // measurements as-is. (Issue #1913)
    const floatUnit = this.getFloatLayoutUnit();
    const floatHeights = bands.map((band) =>
      floatUnit > 0
        ? (Math.round(band.y2 / floatUnit) - Math.round(band.y1 / floatUnit)) *
          floatUnit
        : band.y2 - band.y1,
    );
    // Adjust float heights at boundaries between bands with different float
    // widths. When the next band has a wider float (more exclusion), extend
    // the current band's float height by one unit and shrink the next by one
    // unit. When the current band has a wider float, do the reverse.
    // This shifts the boundary so that the narrower-float band absorbs
    // sub-pixel rounding error, preventing text from appearing at an
    // unexpected position.
    // The loop includes one extra iteration (i === bands.length - 1) to
    // handle the boundary between the last band and the implicit area below
    // it where text flows at full width (no float exclusion).
    const widthDiffThreshold = 0.01;
    for (let i = 0; i < bands.length; i++) {
      // For the last band, compare against the column edges (x1, x2)
      // representing the implicit full-width area below all floats.
      const nextX1 = i < bands.length - 1 ? bands[i + 1].x1 : x1;
      const nextX2 = i < bands.length - 1 ? bands[i + 1].x2 : x2;
      const leftWidthDiff = nextX1 - bands[i].x1;
      const rightWidthDiff = bands[i].x2 - nextX2;

      let leftDir = 0;
      let rightDir = 0;
      if (leftWidthDiff > widthDiffThreshold) {
        leftDir = 1;
      } else if (leftWidthDiff < -widthDiffThreshold) {
        leftDir = -1;
      }
      if (rightWidthDiff > widthDiffThreshold) {
        rightDir = 1;
      } else if (rightWidthDiff < -widthDiffThreshold) {
        rightDir = -1;
      }
      const adjustDir =
        leftDir !== 0 && rightDir !== 0
          ? leftDir === rightDir
            ? leftDir
            : 0
          : leftDir || rightDir;

      if (floatUnit > 0 && adjustDir !== 0) {
        const delta = adjustDir * floatUnit;
        if (
          floatHeights[i] + delta >= 0 &&
          (i >= bands.length - 1 || floatHeights[i + 1] - delta >= 0)
        ) {
          floatHeights[i] += delta;
          if (i < bands.length - 1) {
            floatHeights[i + 1] -= delta;
          }
        }
      }
    }

    // Second pass: create float elements with adjusted heights
    for (let i = 0; i < bands.length; i++) {
      const band = bands[i];
      band.left = this.createFloat(ref, "left", band.x1 - x1, floatHeights[i]);
      band.right = this.createFloat(
        ref,
        "right",
        x2 - band.x2,
        floatHeights[i],
      );

      // Hacky workaround for issue #1071
      // (Top page float should not absorb margin/border/padding of the block below)
      if (band.x1 < x2 && band.x2 > x1) {
        foundNonZeroWidthBand = band;
      } else if (!foundNonZeroWidthBand) {
        Base.setCSSProperty(band.right, "float", "none");
        // It is no content before e.g. a table at the page start. (Issue #2963)
        band.right.setAttribute(LayoutHelper.SPECIAL_ATTR, "1");
      }
    }

    if (foundNonZeroWidthBand) {
      // Update footnoteEdge (Fix for issue #1298)
      const lastBand = bands.at(-1);
      // Use wider tolerance for the y2 comparison: in multi-column layout,
      // getBoundingClientRect() can report band edges ~1.2px off from the
      // actual column edge. The default 0.5px precision (pixelRatio=0) is
      // too tight here. (Issue #1460)
      const y2Precision = 1.5 / (this.clientLayout.pixelRatio || 1);
      if (
        foundNonZeroWidthBand !== lastBand &&
        (lastBand.y2 >= y2 || this.almostEquals(lastBand.y2, y2, y2Precision))
      ) {
        this.footnoteEdge = this.getBoxDir() * foundNonZeroWidthBand.y2;

        // Remove unnecessary floats that may cause layout issues
        // (Fix for issue #1662, #3045; Partial fix for issue #1490)
        const isFullWidth =
          foundNonZeroWidthBand.x1 === x1 && foundNonZeroWidthBand.x2 === x2;
        for (
          let i = bands.indexOf(foundNonZeroWidthBand) + (isFullWidth ? 0 : 1);
          i < bands.length;
          i++
        ) {
          const band = bands[i];
          this.element.removeChild(band.left);
          this.element.removeChild(band.right);
          band.left = null;
          band.right = null;
        }
      }
    }
    // Fix for footnotes/block-end-page-floats and table/multicol issue (#1662, #1460)
    this.adjustColumnBlockSizeForBlockEndFloats();
    for (const floatSpacer of this.floatSpacers) {
      const { spacer, misplaced } = floatSpacer;
      if (
        !misplaced &&
        spacer.isConnected &&
        !this.placeFloatSpacer(floatSpacer)
      ) {
        this.avoidMisplacedFloat(floatSpacer);
        return;
      }
    }
  }

  private adjustColumnBlockSizeForBlockEndFloats(): void {
    // During column balancing, this column is a child of the page-area
    // container re-laid out by ColumnBalancer. Skip CSS block-size adjustment
    // for those trial columns so balancing is based on the original fragmentainer
    // size, while keeping the adjustment for the final layout pass to avoid the
    // half-leading overlap regression. (Issue #1787, #1826)
    if (
      this.element.hasAttribute("data-vivliostyle-in-column-balancing") ||
      this.element.parentElement?.hasAttribute(
        "data-vivliostyle-in-column-balancing",
      )
    ) {
      return;
    }
    const initialBlockSize = this.vertical ? this.width : this.height;
    const blockSize =
      this.getBoxDir() * (this.footnoteEdge - this.beforeEdge) -
      (this.pseudoParent ? 0 : this.repetitiveElementsBlockSizeReduction);
    // Use wider tolerance (1.5px) for the same reason as isOverflown():
    // multi-column measurement errors can make footnoteEdge ~1.2px off,
    // which should not trigger column height adjustment. (Issue #1460)
    const precision = 1.5 / (this.clientLayout.pixelRatio || 1);
    if (
      blockSize > 0 &&
      blockSize < initialBlockSize &&
      !this.almostEquals(blockSize, initialBlockSize, precision)
    ) {
      const sizeProp = this.vertical ? "width" : "height";
      Base.setCSSProperty(this.element, sizeProp, `${blockSize}px`);
      if (this.getBoxDir() < 0) {
        const left = this.left + (initialBlockSize - blockSize);
        Base.setCSSProperty(this.element, "left", `${left}px`);
      }
      this.element.setAttribute(
        "data-vivliostyle-column-block-size-adjusted",
        "true",
      );
    }
  }

  /**
   * Restore the column block size reduced by adjustColumnBlockSizeForBlockEndFloats().
   */
  private restoreColumnBlockSize(): void {
    if (
      !this.element.hasAttribute("data-vivliostyle-column-block-size-adjusted")
    ) {
      return;
    }
    if (this.vertical) {
      Base.setCSSProperty(this.element, "width", `${this.width}px`);
      Base.setCSSProperty(this.element, "left", `${this.left}px`);
    } else {
      Base.setCSSProperty(this.element, "height", `${this.height}px`);
    }
    this.element.removeAttribute("data-vivliostyle-column-block-size-adjusted");
  }

  /**
   * Extend the boxes fragmented at the block-end edge of this column to the
   * end of the column, before footnotes and block-end page floats: "When a
   * box breaks, its content box extends to fill any remaining fragmentainer
   * extent (leaving room for any margins/borders/padding applied by
   * box-decoration-break: clone)". Call this when the column size is final,
   * i.e. after column balancing. (Issue #2391)
   * https://drafts.csswg.org/css-break/#box-splitting
   *
   * Each box also leaves room for the content after it in its ancestors, e.g.
   * repeated footers and ::after-if-continues pseudo-elements inserted at the
   * break, so that the content stays at the end of the fragment.
   *
   * @param columnsEnd The block-end edge of the content of the longest of the
   *   balanced columns, if beyond the end of this column.
   */
  fillFragmentedBoxes(columnsEnd?: number): void {
    if (this.pseudoParent || this.isFloat || this.isFootnote) {
      return;
    }
    // The fragmented boxes from the outermost one, not including the boxes in
    // a table, a multi-column element, a float or an orthogonal flow, which
    // have their own fragmentation or are not fragmented by this column.
    const boxes: HTMLElement[] = [];
    for (let parent: Element = this.element; ;) {
      const box = Array.from(parent.children)
        .filter((child) => {
          const flags = Break.getBoxBreakFlags(child);
          return flags.includes("block-end") || flags.includes("inline-end");
        })
        .at(-1) as HTMLElement | undefined;
      if (!box) {
        break;
      }
      const style = this.clientLayout.getElementComputedStyle(box);
      if (/^(contents|inline)$/.test(style.display)) {
        // A boxless or inline wrapper: the blocks in it are in the same flow.
        parent = box;
        continue;
      }
      if (
        !/^(block|flow-root|list-item)$/.test(style.display) ||
        style.float !== "none" ||
        /^(absolute|fixed)$/.test(style.position) ||
        style.columnCount !== "auto" ||
        style.columnWidth !== "auto" ||
        CssLogicalUtil.isVertical(style.writingMode) !== this.vertical ||
        CssLogicalUtil.isBlockReversed(style.writingMode) !==
          this.getBoxDir() < 0
      ) {
        break;
      }
      boxes.push(box);
      parent = box;
    }
    if (!boxes.length) {
      return;
    }
    const dir = this.getBoxDir();
    let columnEnd =
      this.beforeEdge + dir * (this.vertical ? this.width : this.height);
    if (columnsEnd !== undefined && dir * columnsEnd > dir * columnEnd) {
      columnEnd = columnsEnd;
    }
    // Footnotes and block-end page floats move footnoteEdge before the end
    // of the column at layout (afterEdge).
    if (
      dir * this.footnoteEdge < dir * this.afterEdge &&
      dir * this.footnoteEdge < dir * columnEnd
    ) {
      columnEnd = this.footnoteEdge;
    }
    const side = CssLogicalUtil.toPhysical("block-end", this.writingMode);
    const sizeProp = this.vertical ? "width" : "height";
    const getBlockEnd = (element: Element): number =>
      this.getAfterEdge(this.clientLayout.getElementClientRect(element));
    const getEndDecoration = (style: CSSStyleDeclaration): number =>
      (parseFloat(style.getPropertyValue(`border-${side}-width`)) || 0) +
      (parseFloat(style.getPropertyValue(`padding-${side}`)) || 0);

    // Extends the box to the target block-end edge, and returns whether it
    // reaches the edge.
    const extendBox = (
      box: HTMLElement,
      style: CSSStyleDeclaration,
      targetEnd: number,
    ): boolean => {
      const extent = dir * (targetEnd - getBlockEnd(box));
      if (extent <= 0.5) {
        return true;
      }
      // A box keeping its specified block size ends within the column, as
      // adjustFragmentedBlockSize() unset the size of one going beyond it.
      // The intrinsic sizes and a percentage that does not resolve behave as
      // auto in the block axis.
      const specifiedSize = Base.getCSSProperty(box, sizeProp);
      if (
        LayoutHelper.isDefiniteBlockSize(specifiedSize) &&
        (!specifiedSize.includes("%") ||
          LayoutHelper.isPercentageBlockSizeDefinite(
            box,
            sizeProp,
            this.element,
          ))
      ) {
        return false;
      }
      // A box stops at its maximum block size. A maximum other than a length,
      // e.g. a percentage, is not resolved here, and the box is not extended.
      const maxSize = style.getPropertyValue(`max-${sizeProp}`);
      if (maxSize !== "none" && !maxSize.endsWith("px")) {
        return false;
      }
      const size = parseFloat(style.getPropertyValue(sizeProp));
      const newSize =
        maxSize === "none"
          ? size + extent
          : Math.min(size + extent, parseFloat(maxSize));
      if (newSize > size + 0.5) {
        Base.setCSSProperty(box, `min-${sizeProp}`, `${newSize}px`);
      }
      return newSize > size + extent - 0.5;
    };

    // From the outermost box, extend each box to the end of the column, less
    // the content after it in its ancestors and their block-end borders and
    // paddings, which stay with `box-decoration-break: clone`. Extending a box
    // moves the content after it, but not the boxes in it. The block-end
    // margins at the break are discarded (data-viv-margin-discard).
    let trailingExtent = 0;
    boxes.forEach((box, i) => {
      const parentBox = boxes[i - 1];
      // The block-end margins of the content after the box do not collapse
      // through the block-end border or padding of its parent box, or out of
      // a parent box establishing a block formatting context.
      const parentStyle =
        parentBox && this.clientLayout.getElementComputedStyle(parentBox);
      const keepsMargins =
        !!parentStyle &&
        (getEndDecoration(parentStyle) > 0 ||
          parentStyle.display === "flow-root" ||
          [parentStyle.overflowX, parentStyle.overflowY].some(
            (overflow) => !/^(visible|clip)$/.test(overflow),
          ));
      const boxEnd = getBlockEnd(box);
      let contentEnd = boxEnd;
      // The content after the box in its parent box, also in the wrappers
      // between them.
      for (
        let e: Element = box;
        e !== (parentBox ?? this.element);
        e = e.parentElement
      ) {
        for (let sibling = e.nextElementSibling; sibling;) {
          const style = this.clientLayout.getElementComputedStyle(sibling);
          if (
            !/^(none|contents)$/.test(style.display) &&
            style.float === "none" &&
            !/^(absolute|fixed)$/.test(style.position)
          ) {
            const siblingEnd =
              getBlockEnd(sibling) +
              (keepsMargins
                ? dir *
                  (parseFloat(style.getPropertyValue(`margin-${side}`)) || 0)
                : 0);
            if (dir * siblingEnd > dir * contentEnd) {
              contentEnd = siblingEnd;
            }
          }
          sibling = sibling.nextElementSibling;
        }
      }
      trailingExtent += dir * (contentEnd - boxEnd);
      const style = this.clientLayout.getElementComputedStyle(box);
      if (extendBox(box, style, columnEnd - dir * trailingExtent)) {
        trailingExtent += getEndDecoration(style);
      } else {
        // The box ends within the column, and so do the content after it and
        // its block-end border and padding. Its content overflows it, and the
        // boxes there fill the column.
        trailingExtent = 0;
      }
    });
  }

  /**
   * Returns the block-end edge of the in-flow content of this column, at the
   * end of its line boxes. It can go beyond computedBlockSize, which measures
   * a line broken at the end of the column without the half-leading after it.
   */
  getContentBlockEnd(): number {
    const dir = this.getBoxDir();
    let end = this.beforeEdge;
    for (const child of Array.from(this.element.children)) {
      const style = this.clientLayout.getElementComputedStyle(child);
      if (
        /^(none|contents)$/.test(style.display) ||
        style.float !== "none" ||
        /^(absolute|fixed)$/.test(style.position)
      ) {
        continue;
      }
      const childEnd = this.getAfterEdge(
        this.clientLayout.getElementClientRect(child),
      );
      if (dir * childEnd > dir * end) {
        end = childEnd;
      }
    }
    return end;
  }

  /**
   * Reduce the block size of the browser's column by the space of the
   * repeated elements (e.g. a table header continued from the previous page)
   * that are inserted when the column layout finishes, before the content at
   * the given position. The overflow checks reserve the space, but the browser
   * lays out the content without it: a non-root multi-column element that
   * fits in the column is then balanced, and a break at the reserved edge
   * leaves the rest of its columns empty (or does not fit after the
   * insertion). With the reduced column, the browser breaks it where we do.
   * The reduction is set at the start of a non-root multi-column element and
   * is only decreased at the start of a following block-level element, e.g.
   * removed after the element of an ::after-if-continues pseudo-element, so
   * that the content laid out before stays in the browser's column.
   * (Issue #2356)
   * @param decreaseOnly true at the start of a block-level element that is
   *     not a non-root multi-column element
   */
  updateBlockSizeReductionForRepetitiveElements(
    nodeContext: Vtree.NodeContext,
    decreaseOnly: boolean,
  ): void {
    // A PseudoColumn's column (e.g. of a table cell) inherits the field from
    // its parent column through Object.create(); its element is not the
    // browser's column.
    if (this.pseudoParent || !LayoutHelper.isUsingBrowserColumnBreaking(this)) {
      return;
    }
    const { current } = BreakPosition.calculateOffset(
      nodeContext,
      this.collectElementsOffset(),
    );
    if (
      decreaseOnly
        ? current >= this.repetitiveElementsBlockSizeReduction
        : current === this.repetitiveElementsBlockSizeReduction
    ) {
      return;
    }
    this.repetitiveElementsBlockSizeReduction = current;
    this.restoreColumnBlockSize();
    this.adjustColumnBlockSizeForBlockEndFloats();
  }

  /**
   * Undo updateBlockSizeReductionForRepetitiveElements().
   */
  resetBlockSizeReductionForRepetitiveElements(): void {
    if (this.pseudoParent || !this.repetitiveElementsBlockSizeReduction) {
      return;
    }
    this.repetitiveElementsBlockSizeReduction = 0;
    this.restoreColumnBlockSize();
    this.adjustColumnBlockSizeForBlockEndFloats();
  }

  /**
   * @param nodeContext position after the block
   * @param checkPoints array of possible breaking points.
   * @param index index of the breaking point
   * @param boxOffset box offset
   * @return edge position
   */
  calculateEdge(
    nodeContext: Vtree.NodeContext | null,
    checkPoints: Vtree.RenderedNodeContext[],
    index: number,
    boxOffset: number,
  ): number {
    let edge: number;
    if (nodeContext && LayoutHelper.isOrphan(nodeContext.viewNode)) {
      return NaN;
    } else if (nodeContext && nodeContext.after && !nodeContext.inline) {
      edge = LayoutHelper.calculateEdge(
        nodeContext,
        this.clientLayout,
        0,
        this.writingMode,
      );
      if (!isNaN(edge)) {
        return edge;
      }
    }
    nodeContext = checkPoints[index];
    let offset = boxOffset - nodeContext.boxOffset;
    // A raised inline ends above the end of its line, so use the edge of the
    // content before it (Issue #811), unless it is on a later line. (Issue #2888)
    const laterEdge = this.getBoxDir() > 0 ? Math.max : Math.min;
    let raisedEdge = -this.getBoxDir() * Infinity;
    while (true) {
      const raised = LayoutHelper.isInRaisedInline(nodeContext.viewNode);
      edge = LayoutHelper.calculateEdge(
        nodeContext,
        this.clientLayout,
        offset,
        this.writingMode,
        raised,
      );
      if (!isNaN(edge)) {
        if (!raised) {
          break;
        }
        raisedEdge = laterEdge(raisedEdge, edge);
      } else if (offset > 0) {
        offset--;
        continue;
      }
      index--;
      if (index < 0) {
        edge = this.beforeEdge;
        break;
      }
      const cp = checkPoints[index];
      nodeContext = cp;
      if (cp.viewNode.nodeType != 1) {
        offset = cp.viewNode.textContent.length;
      }
    }
    return laterEdge(raisedEdge, edge);
  }

  /**
   * Parse CSS computed length (in pixels)
   * @param val CSS length in "px"
   * @return parsed and adjusted length value in pixels or 0 if not parsable
   */
  parseComputedLength(val: string): number {
    const r = val.match(/^(-?[0-9]*(\.[0-9]*)?)px$/);
    if (r) {
      return this.clientLayout.adjustLengthValue(parseFloat(r[0]));
    }
    return 0;
  }

  /**
   * Reads element's computed CSS margin.
   */
  getComputedMargin(element: Element): GeometryUtil.Insets {
    const style = this.clientLayout.getElementComputedStyle(element);
    const insets = new GeometryUtil.Insets(0, 0, 0, 0);
    if (style) {
      insets.left = this.parseComputedLength(style.marginLeft);
      insets.top = this.parseComputedLength(style.marginTop);
      insets.right = this.parseComputedLength(style.marginRight);
      insets.bottom = this.parseComputedLength(style.marginBottom);
    }
    return insets;
  }

  /**
   * Reads element's computed padding + borders.
   */
  getComputedPaddingBorder(element: Element): GeometryUtil.Insets {
    const style = this.clientLayout.getElementComputedStyle(element);
    const insets = new GeometryUtil.Insets(0, 0, 0, 0);
    if (style) {
      insets.left =
        this.parseComputedLength(style.borderLeftWidth) +
        this.parseComputedLength(style.paddingLeft);
      insets.top =
        this.parseComputedLength(style.borderTopWidth) +
        this.parseComputedLength(style.paddingTop);
      insets.right =
        this.parseComputedLength(style.borderRightWidth) +
        this.parseComputedLength(style.paddingRight);
      insets.bottom =
        this.parseComputedLength(style.borderBottomWidth) +
        this.parseComputedLength(style.paddingBottom);
    }
    return insets;
  }

  /**
   * Reads element's computed CSS insets(margins + border + padding or margins :
   * depends on box-sizing)
   */
  getComputedInsets(element: Element): GeometryUtil.Insets {
    const style = this.clientLayout.getElementComputedStyle(element);
    const insets = new GeometryUtil.Insets(0, 0, 0, 0);
    if (style) {
      if (style.boxSizing == "border-box") {
        return this.getComputedMargin(element);
      }
      insets.left =
        this.parseComputedLength(style.marginLeft) +
        this.parseComputedLength(style.borderLeftWidth) +
        this.parseComputedLength(style.paddingLeft);
      insets.top =
        this.parseComputedLength(style.marginTop) +
        this.parseComputedLength(style.borderTopWidth) +
        this.parseComputedLength(style.paddingTop);
      insets.right =
        this.parseComputedLength(style.marginRight) +
        this.parseComputedLength(style.borderRightWidth) +
        this.parseComputedLength(style.paddingRight);
      insets.bottom =
        this.parseComputedLength(style.marginBottom) +
        this.parseComputedLength(style.borderBottomWidth) +
        this.parseComputedLength(style.paddingBottom);
    }
    return insets;
  }

  /**
   * Set element's computed CSS insets to Column Container
   */
  setComputedInsets(element: Element, container: Layout.Column) {
    const style = this.clientLayout.getElementComputedStyle(element);
    if (style) {
      container.marginLeft = this.parseComputedLength(style.marginLeft);
      container.borderLeft = this.parseComputedLength(style.borderLeftWidth);
      container.paddingLeft = this.parseComputedLength(style.paddingLeft);
      container.marginTop = this.parseComputedLength(style.marginTop);
      container.borderTop = this.parseComputedLength(style.borderTopWidth);
      container.paddingTop = this.parseComputedLength(style.paddingTop);
      container.marginRight = this.parseComputedLength(style.marginRight);
      container.borderRight = this.parseComputedLength(style.borderRightWidth);
      container.paddingRight = this.parseComputedLength(style.paddingRight);
      container.marginBottom = this.parseComputedLength(style.marginBottom);
      container.borderBottom = this.parseComputedLength(
        style.borderBottomWidth,
      );
      container.paddingBottom = this.parseComputedLength(style.paddingBottom);
    }
  }

  /**
   * Set element's computed width and height to Column Container
   */
  setComputedWidthAndHeight(element: Element, container: Layout.Column) {
    const style = this.clientLayout.getElementComputedStyle(element);
    if (style) {
      container.width = this.parseComputedLength(style.width);
      container.height = this.parseComputedLength(style.height);
    }
  }

  /**
   * Layout a single unbreakable element, or the inline content of a box in an
   * out-of-flow element.
   */
  layoutUnbreakable(
    nodeContextIn: Vtree.NodeContext,
  ): Task.Result<Vtree.NodeContext | null> {
    if (
      nodeContextIn.inline &&
      !nodeContextIn.after &&
      !LayoutHelper.isOutOfPagedFlow(nodeContextIn.viewNode)
    ) {
      // The block or the out-of-flow box that contains the inline content
      let box = nodeContextIn.parent;
      while (box?.inline && !LayoutHelper.isOutOfPagedFlow(box.viewNode)) {
        box = box.parent;
      }
      if (this.isInOutOfPagedFlow(box)) {
        // Lay out all the inline content up to the end of the box at once:
        // text spacing etc. depend on the adjacent text and on the end of the
        // box. (Issue #2971)
        const checkPoints: Vtree.RenderedNodeContext[] = [];
        return this.buildViewToNextBlockEdge(
          nodeContextIn,
          checkPoints,
          box.viewNode,
        ).thenAsync((nodeContext) => {
          if (checkPoints.length > 0) {
            this.postLayoutBlock(nodeContext, checkPoints);
          }
          return Task.newResult(nodeContext);
        });
      }
    }
    return this.buildDeepElementView(nodeContextIn);
  }

  /**
   * Measure a CSS float laid out as an inline-block in the line.
   */
  private measureInlineFloat(
    element: Element,
    whitespace: Vtree.Whitespace,
  ): Vtree.ClientRect {
    // Collapsible spaces before the float hang at the end of the line if the
    // float is the last in it, so remove them while the line is laid out.
    // Otherwise the float would move to the next line. (Issue #2693)
    const spaces: { node: Text; data: string }[] = [];
    if (whitespace !== VtreeImpl.Whitespace.PRESERVE) {
      // Line breaks are preserved with `white-space: pre-line`.
      const trailingSpaces =
        whitespace === VtreeImpl.Whitespace.NEWLINE ? /[ \t]+$/ : /[ \t\r\n]+$/;
      let node = element.previousSibling;
      while (node) {
        if (node.nodeType === 3) {
          const text = node as Text;
          const { data } = text;
          const trimmed = data.replace(trailingSpaces, "");
          if (trimmed !== data) {
            spaces.push({ node: text, data });
            text.data = trimmed;
          }
          if (trimmed) {
            break;
          }
        } else if (!LayoutHelper.isOutOfFlow(node)) {
          break;
        }
        node = node.previousSibling;
      }
    }
    const rect = LayoutHelper.getElementClientRectAdjusted(
      this.clientLayout,
      element,
      this.writingMode,
    );
    if (this.clientLayout.getElementClientRects(element).length > 1) {
      // WebKit divides the float, even if it is an image, between browser
      // columns, which are far apart. (Issue #2727)
      const extent = this.getBlockExtent(element);
      if (!this.vertical) {
        rect.bottom = rect.top + extent;
      } else if (this.getBoxDir() < 0) {
        rect.left = rect.right + extent;
      } else {
        rect.right = rect.left + extent;
      }
    }
    for (const { node, data } of spaces) {
      node.data = data;
    }
    return rect;
  }

  private insertRepetitiveElementsBeforeFloat(
    float: Element,
  ): Task.Result<boolean> {
    const owners = this.pseudoParent
      ? []
      : this.fragmentLayoutConstraints.filter(
          (
            constraint,
          ): constraint is RepetitiveElement.RepetitiveElementsOwnerLayoutConstraint =>
            RepetitiveElement.isInstanceOfRepetitiveElementsOwnerLayoutConstraint(
              constraint,
            ) && constraint.needsInsertionBeforeFloat(float),
        );
    if (owners.length === 0) {
      return Task.newResult(true);
    }
    // The offsets at the break positions decrease by the size of the inserted
    // elements. Add it to the block sizes that were computed without them.
    const edges = this.breakPositions
      .filter((bp) => bp instanceof BreakPosition.EdgeBreakPosition)
      .map((bp) => ({ bp, offset: this.getOffsetByRepetitiveElements(bp) }));
    let cont = Task.newResult(true);
    for (const owner of owners) {
      cont = cont.thenAsync(() => owner.insertBeforeFloat(this));
    }
    return cont.thenAsync(() => {
      for (const { bp, offset } of edges) {
        bp.computedBlockSize += offset - this.getOffsetByRepetitiveElements(bp);
      }
      return Task.newResult(true);
    });
  }

  /**
   * Apply the opacity and the filters of the inline ancestors to a float that
   * is moved out of them. (Issue #2597)
   * @returns true if the inline ancestors have such effects
   */
  private applyInlineEffects(
    float: Element,
    inline: Vtree.NodeContext,
    blockParent: Vtree.NodeContext,
  ): boolean {
    const filters: string[] = [];
    let opacity = 1;
    const addEffects = (element: Element): boolean => {
      const style = this.clientLayout.getElementComputedStyle(element);
      if (style.filter !== "none") {
        if (opacity !== 1) {
          // The opacity of a descendant applies before this filter
          filters.push(`opacity(${opacity})`);
          opacity = 1;
        }
        filters.push(style.filter);
      }
      opacity *= Number(style.opacity);
      return style.filter !== "none" || style.opacity !== "1";
    };
    addEffects(float);
    let hasInlineEffects = false;
    for (let p = inline; p !== blockParent; p = p.parent) {
      hasInlineEffects = addEffects(p.viewNode as Element) || hasInlineEffects;
    }
    if (hasInlineEffects) {
      Base.setCSSProperty(float, "filter", filters.join(" ") || "none");
      Base.setCSSProperty(float, "opacity", String(opacity));
    }
    return hasInlineEffects;
  }

  /**
   * Layout a single float element.
   */
  layoutFloat(
    nodeContext: Vtree.RenderedNodeContext,
  ): Task.Result<Vtree.NodeContext | null> {
    if (this.leavesFloatsToBrowser) {
      const nodeContextMod = nodeContext.modify();
      this.leaveFloatToBrowser(nodeContextMod);
      return Task.newResult(nodeContextMod);
    }
    const frame: Task.Frame<Vtree.NodeContext | null> =
      Task.newFrame("layoutFloat");
    const element = nodeContext.viewNode as Element;
    const floatSide = this.resolveFloatSide(nodeContext, nodeContext.floatSide);
    // Mark the element as a CSS float: it is made `position: absolute` below,
    // like `position: absolute` elements. (Issue #2285)
    element.setAttribute("data-viv-float", floatSide);
    Base.setCSSProperty(element, "float", "none");
    // Keep the layout of a table, flex or grid container (Issue #2646)
    const display = Display.normalizeDisplay(nodeContext.display);
    Base.setCSSProperty(
      element,
      "display",
      /^(table|flex|grid)$/.test(display)
        ? `inline-${display}`
        : "inline-block",
    );
    Base.setCSSProperty(element, "vertical-align", "top");
    const built = this.insertRepetitiveElementsBeforeFloat(element).thenAsync(
      () => this.buildDeepElementView(nodeContext),
    );
    built.then((nodeContextAfter) => {
      // maybePeelOff can remove an empty ::first-letter box while building it.
      if (!element.parentNode) {
        frame.finish(nodeContextAfter);
        return;
      }
      const floatBBox = this.measureInlineFloat(
        element,
        nodeContext.parent?.whitespace,
      );
      const margin = this.getComputedMargin(element);
      let floatBox = new GeometryUtil.Rect(
        floatBBox.left - margin.left,
        floatBBox.top - margin.top,
        floatBBox.right + margin.right,
        floatBBox.bottom + margin.bottom,
      );
      if (
        this.isTallerThanColumn(element) &&
        this.isBreakableFloat(
          nodeContext,
          this.beforeEdge - this.getRectBeforeEdge(floatBox),
        )
      ) {
        // It never fits in a page: divide it. (Issue #2500)
        const nodeContextMod = nodeContext.modify();
        this.leaveFloatToBrowser(nodeContextMod);
        this.resetFloatToDivide(element);
        this.isFloatRestarted = true;
        frame.finish(nodeContextMod);
        return;
      }
      if (
        this.breakPositions.length === 0 &&
        this.isOverflown(this.getRectAfterEdge(floatBox))
      ) {
        this.moveToStaticPosition(floatBox, element);
      }
      let x1 = this.getInlineDir() < 0 ? this.endEdge : this.startEdge;
      let x2 = this.getInlineDir() < 0 ? this.startEdge : this.endEdge;
      const floatParent =
        VtreeImpl.skippedFirstLetter(nodeContext)?.parent ?? nodeContext.parent;
      let parent = floatParent;
      while (parent && parent.inline) {
        parent = parent.parent;
      }
      const parentRendered = parent && VtreeImpl.asRenderedNodeContext(parent);
      const spacer = this.viewDocument.createElement("div");
      spacer.setAttribute(LayoutHelper.SPECIAL_ATTR, "1");
      spacer.style.display = "none";
      element.after(spacer);
      let hasInlineEffects = false;
      if (parentRendered) {
        const parentViewNode = parentRendered.viewNode;
        // Position it at the parent element's edge.
        // We need to get the edge of the parent's content area, calling
        // getElementClientRect will also give us borders. Avoid it by creating
        // a temporary element and using it for measurment.
        const probe = parentViewNode.ownerDocument.createElement("div");
        probe.style.left = "0px";
        probe.style.top = "0px";
        if (this.vertical) {
          probe.style.bottom = "0px";
          probe.style.width = "1px";
        } else {
          probe.style.right = "0px";
          probe.style.height = "1px";
        }
        parentViewNode.appendChild(probe);
        const parentBox = LayoutHelper.getElementClientRectAdjusted(
          this.clientLayout,
          probe,
          this.writingMode,
        );
        const parentX1 =
          this.getInlineDir() < 0
            ? this.getEndEdge(parentBox)
            : this.getStartEdge(parentBox);
        const parentX2 =
          this.getInlineDir() < 0
            ? this.getStartEdge(parentBox)
            : this.getEndEdge(parentBox);
        // The parent extends beyond the column if it has a negative margin.
        // (Issue #2569) In multi-column layout, the measured edges can be
        // off by ~1.2px.
        if (parentX1 > x1 || parentX1 < x1 - 1.5) {
          x1 = parentX1;
        }
        if (parentX2 < x2 || parentX2 > x2 + 1.5) {
          x2 = parentX2;
        }
        parentViewNode.removeChild(probe);
        const floatBoxMeasure = this.vertical
          ? floatBox.y2 - floatBox.y1
          : floatBox.x2 - floatBox.x1;
        if (floatSide == "left") {
          x2 = Math.max(x2, x1 + floatBoxMeasure);
        } else {
          x1 = Math.min(x1, x2 - floatBoxMeasure);
        }

        // Move the float below the block parent.
        // Otherwise, if the float is attached to an inline box with 'position:
        // relative', the absolute positioning of the float gets broken, since
        // the inline parent can be pushed horizontally by exclusion floats
        // after the layout of the float is done.
        if (parent !== floatParent && !nodeContext.firstPseudo) {
          // Unless float is specified on ::first-letter (Fix for issue #923)
          // The inherited properties of the inline ancestors are set on the
          // float by the view factory (Vgen.ViewFactory#inheritFromSourceParent),
          // but the language is not a property. (Issue #1479)
          if (nodeContext.lang && nodeContext.lang !== parent.lang) {
            element.setAttribute("lang", nodeContext.lang);
          }
          hasInlineEffects = this.applyInlineEffects(
            element,
            floatParent,
            parent,
          );
          parentViewNode.appendChild(element);

          // Mark the moved float box so that it is not removed wrongly
          // when page breaking occurs inside the inline parent.
          // (Issue #1383, #1422)
          element.setAttribute("data-vivliostyle-float-box-moved", "true");
        }
      }

      let floatHorBox = floatBox;
      if (this.vertical) {
        floatHorBox = GeometryUtil.rotateBox(floatBox, this.getBoxDir());
      }
      // The static position before placement, kept for re-placement when the
      // parent moves (Issue #1292)
      const staticFloatHorBox = new GeometryUtil.Rect(
        floatHorBox.x1,
        floatHorBox.y1,
        floatHorBox.x2,
        floatHorBox.y2,
      );
      // Handle clear property on inline floats (Issue #1803)
      const clearLR = this.resolveFloatClearSide(nodeContext, floatSide);
      const previousTop = this.bottommostFloatTop * this.getBoxDir();
      let rowHorBox = floatHorBox;
      let placed = this.placeFloatHorBox(
        floatHorBox,
        x1,
        x2,
        floatSide,
        clearLR,
      );
      if (!placed) {
        // A float that does not fit in the column gets no position. Try a thin
        // box at the block-start edge of the preceding float instead.
        rowHorBox = new GeometryUtil.Rect(
          floatHorBox.x1,
          previousTop,
          floatHorBox.x2,
          previousTop + 1,
        );
        placed = this.placeFloatHorBox(rowHorBox, x1, x2, floatSide, clearLR);
        // The part of the float within the column determines its left or right
        // position. (Issue #2758)
        const { y1, y2 } = floatHorBox;
        floatHorBox.y2 = Math.min(y2, this.getBoxDir() * this.afterEdge);
        this.placeFloatHorBox(floatHorBox, x1, x2, floatSide, clearLR);
        floatHorBox.y1 = y1;
        floatHorBox.y2 = y2;
      }
      if (placed && rowHorBox.y1 - previousTop < 1) {
        this.cssFloatsBesidePrevious.add(element);
      }
      if (this.vertical) {
        floatBox = GeometryUtil.unrotateBox(floatHorBox, this.getBoxDir());
      }
      const insets = this.getComputedInsets(element);
      // Keep an auto or fixed block size. Percentages in the content must not be
      // resolved against the measured size (Issue #2713), and the block size of
      // a table does not include its caption. Percentages must not be resolved
      // again after the box is positioned. (Issue #2865)
      const blockSizeProp =
        nodeContext.vertical !== this.vertical ||
        LayoutHelper.REPLACED_OR_CONTROL.test(element.localName)
          ? null
          : this.vertical
            ? "width"
            : "height";
      const setSize = (prop: string, size: number) => {
        const specified = Base.getCSSProperty(element, prop);
        const relativeLimits = [`min-${prop}`, `max-${prop}`].filter((name) =>
          Base.getCSSProperty(element, name).includes("%"),
        );
        if (
          prop !== blockSizeProp ||
          (!/^(auto)?$/.test(specified) &&
            (specified.includes("%") || relativeLimits.length > 0))
        ) {
          Base.setCSSProperty(element, prop, `${size}px`);
        }
        for (const name of relativeLimits) {
          Base.setCSSProperty(element, name, `${size}px`);
        }
      };
      const { style } = element as HTMLElement;
      const computedStyle = this.clientLayout.getElementComputedStyle(element);
      for (const side of ["top", "right", "bottom", "left"]) {
        for (const name of [`margin-${side}`, `padding-${side}`]) {
          if (style.getPropertyValue(name).includes("%")) {
            style.setProperty(name, computedStyle.getPropertyValue(name));
          }
        }
      }
      setSize("width", floatBox.x2 - floatBox.x1 - insets.left - insets.right);
      setSize("height", floatBox.y2 - floatBox.y1 - insets.top - insets.bottom);
      const isRelative =
        Base.getCSSProperty(element, "position") === "relative";
      Base.setCSSProperty(element, "position", "absolute");
      Asserts.assert(nodeContext.display);
      Base.setCSSProperty(element, "display", nodeContext.display);
      // The margin box where the float element is actually placed
      const placedFloatBox = this.setFloatElementOffsets(
        element,
        floatBox,
        parent,
      );
      if (nodeContext.clearSpacer) {
        nodeContext.clearSpacer.remove();
        nodeContext.clearSpacer = null;
      }
      const floatBoxEdge = this.getRectAfterEdge(floatBox);
      const floatBoxTop = this.getRectBeforeEdge(floatBox);

      // TODO: subtract after margin when determining overflow.
      // The first float is accepted even if it overflows, except in a zero
      // block-size region, which must never take non-fitting content.
      // (Issue #391)
      if (
        !this.isOverflown(floatBoxEdge) ||
        (this.breakPositions.length == 0 && !this.isZeroBlockSizeRegion())
      ) {
        // no overflow
        const floatSpacer = {
          spacer,
          floatSide,
          clearLR,
          floatHorBox,
          lineHeight: this.getLineHeight(spacer),
          shape: this.getFloatShape(element),
        };
        const parentBlockStart = this.pseudoParent
          ? null
          : this.getMovableFloatParentBlockStart(parentRendered, element);
        if (this.pendingFloats.length === 0 && parentBlockStart !== null) {
          // Keep the state before this float so that the floats can be
          // placed again when they have to move later.
          this.stateBeforePendingFloats = this.getFloatLayoutState();
        }
        if (this.stateBeforePendingFloats && !this.pseudoParent) {
          if (parentBlockStart !== null) {
            // The static position is at the block-start of the parent.
            const extent = staticFloatHorBox.y2 - staticFloatHorBox.y1;
            staticFloatHorBox.y1 = this.getBoxDir() * parentBlockStart;
            staticFloatHorBox.y2 = staticFloatHorBox.y1 + extent;
          }
          this.pendingFloats.push({
            floatSpacer,
            element: element as HTMLElement,
            floatSide,
            clearLR,
            parent,
            x1,
            x2,
            staticFloatHorBox,
            floatBox: placedFloatBox,
            parentViewNode:
              parentBlockStart !== null
                ? (parentRendered.viewNode as Element)
                : null,
            parentBlockStart: parentBlockStart ?? 0,
          });
        }
        GeometryUtil.addFloatToBands(
          this.getFloatBandsBox(true),
          this.bands,
          floatHorBox,
          null,
          floatSide,
        );
        this.floatSpacers.push(floatSpacer);
        // Browsers other than Chromium do not apply the effects of inline
        // elements to the floats in them.
        if (!isRelative && !hasInlineEffects) {
          LayoutHelper.setFloatOfSpacer(spacer, element);
        }
        if (!this.placeFloatSpacer(floatSpacer)) {
          this.avoidMisplacedFloat(floatSpacer);
        }
        this.cssFloatAfterEdges.set(
          element,
          this.getRectAfterEdge(placedFloatBox),
        );
        this.updateFloatEdge(floatSide, floatBoxEdge);
        this.bottommostFloatTop = floatBoxTop;
        this.updateMaxReachedAfterEdge(floatBoxEdge);
        frame.finish(nodeContextAfter);
      } else {
        spacer.remove();
        nodeContext = nodeContext.modify();
        nodeContext.overflow = true;
        frame.finish(nodeContext);
      }
    });
    return frame.result();
  }

  /**
   * Resolve a side of an inline float to "left" or "right" in the geometry of
   * the float layout.
   */
  private resolveFloatSide(
    nodeContext: Vtree.NodeContext,
    side: string,
  ): string {
    return this.floatSideInGeometry(
      PageFloats.resolveInlineFloatDirection(
        side,
        nodeContext.writingMode,
        nodeContext.direction,
        (this.layoutContext as Vgen.ViewFactory).page.side,
      ),
    );
  }

  /**
   * Resolve the clear property of an inline float (Issue #1803)
   */
  private resolveFloatClearSide(
    nodeContext: Vtree.NodeContext,
    floatSide: string,
  ): string | null {
    const { clearSide } = nodeContext;
    return !clearSide
      ? null
      : /^(top|bottom|inside|outside|(block|inline)-(start|end))$/.test(
            clearSide,
          )
        ? this.resolveFloatSide(nodeContext, clearSide)
        : this.floatSideInGeometry(
            clearSide === "same"
              ? this.floatSideInGeometry(floatSide)
              : clearSide,
          );
  }

  /**
   * Whether the node is a CSS float for layoutFloat(), not a page float or
   * footnote.
   */
  private isInlineFloat(nodeContext: Vtree.NodeContext): boolean {
    return (
      !!this.asFloatNodeContext(nodeContext) &&
      nodeContext.floatSide !== "footnote" &&
      !PageFloats.isPageFloat(nodeContext.floatReference)
    );
  }

  /**
   * Whether the edge is beyond the end of the column. While columns are
   * balanced, they are shorter than usual: use the original block size.
   */
  private isBeyondOriginalColumn(edge: number): boolean {
    const originalBlockSize = parseFloat(
      this.element
        .closest("[data-vivliostyle-in-column-balancing]")
        ?.getAttribute("data-vivliostyle-in-column-balancing"),
    );
    return this.isOverflown(
      edge,
      originalBlockSize
        ? this.beforeEdge + this.getBoxDir() * originalBlockSize
        : this.afterEdge,
    );
  }

  /**
   * Move the measured box of the first float in the page, which does not fit in
   * it, to the line where the float is. The browser moved it to the next browser
   * column or divided it there. (Issue #2727)
   */
  private moveToStaticPosition(
    floatBox: GeometryUtil.Rect,
    element: Element,
  ): void {
    const probe = this.viewDocument.createElement("div");
    probe.style.display = "inline-block";
    // The block-start side of the line
    probe.style.verticalAlign =
      this.vertical && this.getBoxDir() > 0 ? "bottom" : "top";
    probe.style[this.vertical ? "height" : "width"] =
      `${this.vertical ? floatBox.y2 - floatBox.y1 : floatBox.x2 - floatBox.x1}px`;
    element.before(probe);
    Base.setCSSProperty(element, "display", "none");
    const rect = LayoutHelper.getElementClientRectAdjusted(
      this.clientLayout,
      probe,
      this.writingMode,
    );
    Base.setCSSProperty(element, "display", "inline-block");
    probe.remove();
    const shift = this.getBeforeEdge(rect) - this.getRectBeforeEdge(floatBox);
    if (this.vertical) {
      floatBox.x1 += shift;
      floatBox.x2 += shift;
    } else {
      floatBox.y1 += shift;
      floatBox.y2 += shift;
    }
  }

  /**
   * The distance from the before edge to the after edge of a float (negative
   * in `vertical-rl`). The float may be fragmented by the browser at the end of
   * the column, so add up the fragments.
   */
  private getBlockExtent(element: Element): number {
    return this.clientLayout
      .getElementClientRects(element)
      .reduce(
        (sum, rect) => sum + this.getAfterEdge(rect) - this.getBeforeEdge(rect),
        0,
      );
  }

  /**
   * Whether a float is too tall for any page
   */
  private isTallerThanColumn(element: Element): boolean {
    return (
      !this.isZeroBlockSizeRegion() &&
      this.isBeyondOriginalColumn(
        this.beforeEdge + this.getBlockExtent(element),
      )
    );
  }

  /**
   * Remove the contents of a float that does not fit in the page, to lay them
   * out again as those of a float that can be divided at the page break.
   */
  private resetFloatToDivide(element: Element): void {
    element.textContent = "";
    LayoutHelper.setDividedFloat(element);
    // Chromium keeps the column break it made in an element before the tall
    // float, e.g., between the lines of a heading with `break-after: avoid`.
    // Hide the column once to discard the old layout.
    const { style } = this.element as HTMLElement;
    const { display } = style;
    style.display = "none";
    this.clientLayout.getElementClientRect(this.element);
    style.display = display;
  }

  private removeBreakPositionsInside(element: Element): void {
    while (this.breakPositions.length > 0) {
      const viewNode = (
        this.breakPositions.at(-1) as BreakPosition.AbstractBreakPosition
      ).getNodeContext()?.viewNode;
      if (viewNode && (viewNode === element || !element.contains(viewNode))) {
        break;
      }
      this.breakPositions.pop();
    }
  }

  /**
   * Whether the float can be divided and has text or an image that is beyond
   * the end of the column when the float is moved by `offset`. When only the
   * box is, e.g., of a cover page extended to the page margins, the float is
   * kept whole.
   */
  private isBreakableFloat(
    nodeContext: Vtree.NodeContext,
    offset: number,
  ): boolean {
    if (
      !this.isBFC(nodeContext.formattingContext) ||
      nodeContext.flexContainer ||
      (nodeContext.sourceNode as Element).namespaceURI === Base.NS.SVG
    ) {
      return false;
    }
    const { viewNode } = nodeContext;
    const walker = viewNode.ownerDocument.createTreeWalker(
      viewNode,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    );
    while (walker.nextNode()) {
      const node = walker.currentNode;
      let rects: Vtree.ClientRect[] = [];
      if (node.nodeType === 3) {
        rects = RangeClientRects.getLayoutClientRectsOfNodeContents(
          this.clientLayout,
          node,
        );
        LayoutHelper.adjustTextRectsForLineHeight(
          rects,
          node.parentElement,
          this.clientLayout,
          this.writingMode,
        );
      } else if (
        LayoutHelper.REPLACED_OR_CONTROL.test((node as Element).localName)
      ) {
        rects = this.clientLayout.getElementClientRects(node as Element);
      }
      LayoutHelper.adjustRectsForColumnBreaking(rects, this.writingMode);
      if (
        rects.some(
          (rect) =>
            rect.width > 0 &&
            rect.height > 0 &&
            this.isBeyondOriginalColumn(this.getAfterEdge(rect) + offset),
        )
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Set the CSS clear property for the floats left to the browser.
   * @param clearSide the clear side in the geometry of the float layout
   */
  private setCssClear(element: Element, clearSide: string | null): void {
    // `clear: all` also clears page floats, and is not a CSS value.
    const side = clearSide === "all" ? "both" : clearSide;
    if (side && /^(left|right|both)$/.test(side)) {
      Base.setCSSProperty(element, "clear", this.floatSideInGeometry(side));
    }
  }

  /**
   * Let the browser place a CSS float, instead of layoutFloat().
   */
  private leaveFloatToBrowser(nodeContext: Vtree.NodeContext): void {
    const element = nodeContext.viewNode as Element;
    const floatSide = this.resolveFloatSide(nodeContext, nodeContext.floatSide);
    const clearSide = this.resolveFloatClearSide(nodeContext, floatSide);
    Base.setCSSProperty(element, "float", this.floatSideInGeometry(floatSide));
    this.setCssClear(element, clearSide);
    Base.setCSSProperty(element, "display", nodeContext.display);
    element.removeAttribute("data-viv-float");
    // Breaks inside a float are avoided only in layoutFloat().
    nodeContext.breakPenalty--;
    nodeContext.floatSide = null;
    nodeContext.clearSide = null;
    this.leavesFloatsToBrowser = true;
  }

  /**
   * Place a float box (rotated for vertical writing mode) in the inline range
   * x1-x2, below the top of the bottommost float, applying the clear property
   * of the float, and avoiding the floats in the bands.
   * Returns false if the float does not fit in the column; the box is then
   * left where clear and the bottommost float put it.
   */
  private placeFloatHorBox(
    floatHorBox: GeometryUtil.Rect,
    x1: number,
    x2: number,
    floatSide: string,
    clearLR: string | null,
  ): boolean {
    const dir = this.getBoxDir();
    const moveTo = (y: number) => {
      if (floatHorBox.y1 < y) {
        const boxExtent = floatHorBox.y2 - floatHorBox.y1;
        floatHorBox.y1 = y;
        floatHorBox.y2 = floatHorBox.y1 + boxExtent;
      }
    };
    moveTo(this.bottommostFloatTop * dir);

    // Handle clear property on inline floats (Issue #1803)
    if (clearLR) {
      let clearEdge = this.beforeEdge;
      if (clearLR !== "right") {
        clearEdge = dir * Math.max(clearEdge * dir, this.leftFloatEdge * dir);
      }
      if (clearLR !== "left") {
        clearEdge = dir * Math.max(clearEdge * dir, this.rightFloatEdge * dir);
      }
      moveTo(clearEdge * dir);
    }

    // box is rotated for vertical orientation
    // When compensation is enabled, extend box after-edge slightly so
    // positionFloat() does not reject a float that barely overflows due to
    // sub-pixel rounding when clear pushes it near the column boundary.
    // With pixelRatio=0 this stays unchanged (no extra extension).
    // (Issue #1803, #1913)
    const floatUnit = this.getFloatLayoutUnit();
    const box = new GeometryUtil.Rect(
      x1,
      dir * this.beforeEdge,
      x2,
      dir * this.afterEdge + floatUnit,
    );
    // Lines are slightly shorter than specified (--viv-layoutUnitAdj), so a
    // float after lines that are exactly as tall as the previous float is
    // measured slightly above the end of that float. It must be placed below
    // that float, not beside it. The tolerance is less than 1px, the smallest
    // height of a band. (Issue #2719)
    const tolerance = Math.min(this.getFloatLayoutTolerance(floatUnit), 0.5);
    return GeometryUtil.positionFloat(
      box,
      this.bands,
      floatHorBox,
      floatSide,
      tolerance,
    );
  }

  /**
   * The edge of a break between CSS floats: the block-end edge of the floats
   * before the break, or NaN for other breaks. The float after the break is
   * not measured: when it does not fit in the rest of the column, its client
   * rect can be in a later column of the browser. (Issue #2506)
   */
  getEdgeBetweenCssFloats(bp: Layout.EdgeBreakPosition): number {
    const floats = this.floatsBeforeBreakPositions.get(bp);
    const { viewNode, after } = bp.position;
    if (!floats?.length || after || !LayoutHelper.isCssFloat(viewNode)) {
      return NaN;
    }
    const dir = this.getBoxDir();
    return (
      dir *
      Math.max(
        ...floats.map(
          (float) =>
            dir *
            (this.cssFloatAfterEdges.get(float) ??
              this.getClientRectAfterEdge(float)),
        ),
      )
    );
  }

  /**
   * Whether an item of a flex container is in the same line as the item before
   * it, or the item after it if `after` is true.
   */
  private isInFlexLine(item: Element, after: boolean): boolean {
    let other = item;
    do {
      other = after ? other.nextElementSibling : other.previousElementSibling;
    } while (other && LayoutHelper.isOutOfFlow(other));
    if (!other) {
      return false;
    }
    const style = this.clientLayout.getElementComputedStyle(item.parentElement);
    const isReversed =
      ((style.direction === "rtl") !==
        (style.flexDirection === "row-reverse")) !==
      (style.writingMode === "sideways-lr");
    // The margin boxes of the items in a line do not overlap.
    const [first, second] = (
      after === isReversed ? [other, item] : [item, other]
    ).map((element) => {
      const rect = LayoutHelper.getElementClientRectAdjusted(
        this.clientLayout,
        element,
        this.writingMode,
      );
      const margin = this.getComputedMargin(element);
      return this.vertical
        ? { start: rect.top - margin.top, end: rect.bottom + margin.bottom }
        : { start: rect.left - margin.left, end: rect.right + margin.right };
    });
    return second.start > first.end - 1;
  }

  /**
   * Whether the break is between two CSS floats side by side, i.e. whose
   * block-start edges are the same, or between two items in a line of a flex
   * container. Such a break leaves only a part of the row on the page, so a
   * break before the row is better. (Issue #2742, #594)
   */
  isBreakInRow(bp: Layout.EdgeBreakPosition): boolean {
    // The floats before the break are in the reverse order.
    const previousFloat = this.floatsBeforeBreakPositions.get(bp)?.[0];
    const { viewNode, after } = bp.position;
    if (bp.position.parent?.flexBreaks === "lines") {
      return this.isInFlexLine(viewNode as Element, after);
    }
    if (!previousFloat || after || !LayoutHelper.isCssFloat(viewNode)) {
      return false;
    }
    const float = viewNode as HTMLElement;
    if (LayoutHelper.isDividedFloat(float) || this.isTallerThanColumn(float)) {
      // The row does not fit on the next page either.
      return false;
    }
    if (float.hasAttribute("data-viv-float")) {
      return this.cssFloatsBesidePrevious.has(float);
    }
    const distance =
      this.measureFloatBeforeEdge(float) -
      this.measureFloatBeforeEdge(previousFloat as HTMLElement);
    return Math.abs(distance) < 1;
  }

  /**
   * Block-start edge of the margin box of a CSS float placed by the browser if
   * it fitted in the column. The float itself can be in a later column of the
   * browser, or moved by `position: relative`, so a thin float with the same
   * inline size is measured instead.
   */
  private measureFloatBeforeEdge(float: HTMLElement): number {
    const { float: floatSide, clear } =
      this.clientLayout.getElementComputedStyle(float);
    const [rect] = this.clientLayout.getElementClientRects(float);
    const { left, right, top, bottom } = this.getComputedMargin(float);
    const probe = float.ownerDocument.createElement("div");
    Base.setCSSProperty(probe, "float", floatSide);
    Base.setCSSProperty(probe, "clear", clear);
    Base.setCSSProperty(
      probe,
      "width",
      this.vertical ? "1px" : `${rect.width + left + right}px`,
    );
    Base.setCSSProperty(
      probe,
      "height",
      this.vertical ? `${rect.height + top + bottom}px` : "1px",
    );
    float.before(probe);
    const edge = this.getBeforeEdge(
      LayoutHelper.getElementClientRectAdjusted(
        this.clientLayout,
        probe,
        this.writingMode,
      ),
    );
    probe.remove();
    return edge;
  }

  /**
   * Block-end edge of the border box of an element in the client coordinates.
   */
  private getClientRectAfterEdge(element: Element): number {
    return this.getAfterEdge(
      LayoutHelper.getElementClientRectAdjusted(
        this.clientLayout,
        element,
        this.writingMode,
      ),
    );
  }

  /**
   * Whether the node is a CSS float, not a page float or footnote, placed by
   * layoutFloat() or by the browser.
   */
  private isCssFloat(nodeContext: Vtree.NodeContext): boolean {
    return (
      LayoutHelper.isCssFloat(nodeContext.viewNode) ||
      (!!nodeContext.floatSide &&
        nodeContext.floatSide !== "footnote" &&
        !PageFloats.isPageFloat(nodeContext.floatReference))
    );
  }

  /**
   * Whether the node is a CSS float left to the browser, not placed by
   * layoutFloat(): one in a block formatting context in the flow, e.g. of an
   * element with `overflow: hidden`. (Issue #2506)
   */
  private isFloatPlacedByBrowser(nodeContext: Vtree.NodeContext): boolean {
    const { viewNode } = nodeContext;
    if (
      !LayoutHelper.isCssFloat(viewNode) ||
      (viewNode as Element).hasAttribute("data-viv-float")
    ) {
      return false;
    }
    for (let nc = nodeContext.parent; nc; nc = nc.parent) {
      if (LayoutHelper.isOutOfPagedFlow(nc.viewNode)) {
        return false;
      }
    }
    return true;
  }

  /**
   * Block-end edge of a box in the client coordinates.
   */
  private getRectAfterEdge(rect: GeometryUtil.Rect): number {
    return this.vertical ? (this.getBoxDir() < 0 ? rect.x1 : rect.x2) : rect.y2;
  }

  /**
   * Block-start edge of a box in the client coordinates.
   */
  private getRectBeforeEdge(rect: GeometryUtil.Rect): number {
    return this.vertical ? (this.getBoxDir() < 0 ? rect.x2 : rect.x1) : rect.y1;
  }

  /**
   * The bands between the exclusions, not limited by the edges of the column.
   */
  private getInitialFloatBands(): GeometryUtil.Band[] {
    const { x1, x2 } = this.getFloatBandsBox();
    const bands = this.cloneBands(this.exclusionBands);
    for (const band of bands) {
      if (band.x1 < band.x2) {
        band.x1 = band.x1 <= x1 ? -Infinity : band.x1;
        band.x2 = band.x2 >= x2 ? Infinity : band.x2;
      }
    }
    return bands;
  }

  /**
   * The column box used to add floats to the bands, rotated for vertical
   * writing mode.
   * @param extended for the positions of floats, which can be beyond the edges
   *     of the column (Issue #2569)
   */
  private getFloatBandsBox(extended?: boolean): GeometryUtil.Rect {
    let box = new GeometryUtil.Rect(
      this.getLeftEdge(),
      this.getTopEdge(),
      this.getRightEdge(),
      this.getBottomEdge(),
    );
    if (this.vertical) {
      box = GeometryUtil.rotateBox(box, this.getBoxDir());
    }
    if (extended) {
      box.x1 = -Infinity;
      box.x2 = Infinity;
    }
    return box;
  }

  /**
   * Set the left/right and top properties of an absolutely positioned float
   * element so that its margin box is placed at floatBox. The opposite offsets
   * are reset, because they would stretch a box with an auto size.
   * Returns the margin box where the float is actually placed, which differs
   * from floatBox when the offsets are clamped.
   */
  private setFloatElementOffsets(
    element: Element,
    floatBox: GeometryUtil.Rect,
    parent: Vtree.NodeContext | null,
    clampToContainingBlock: boolean = true,
  ): GeometryUtil.Rect {
    let offsets: { left: number; right: number; top: number };
    const containingBlockForAbsolute = parent
      ? parent.containingBlockForAbsolute
        ? VtreeImpl.asElementNodeContext(parent)
        : parent.getContainingBlockForAbsolute()
      : null;
    if (containingBlockForAbsolute) {
      const containingBlockViewNode = containingBlockForAbsolute.viewNode;
      const probe = containingBlockViewNode.ownerDocument.createElement("div");
      probe.style.position = "absolute";
      if (
        CssLogicalUtil.isBlockReversed(containingBlockForAbsolute.writingMode)
      ) {
        probe.style.right = "0";
      } else {
        probe.style.left = "0";
      }
      probe.style.top = "0";
      containingBlockViewNode.appendChild(probe);
      offsets = LayoutHelper.getElementClientRectAdjusted(
        this.clientLayout,
        probe,
        this.writingMode,
      );
      containingBlockViewNode.removeChild(probe);
    } else {
      offsets = {
        left: this.getLeftEdge() - this.paddingLeft,
        right: this.getRightEdge() + this.paddingRight,
        top: this.getTopEdge() - this.paddingTop,
      };
    }
    // The computed float offset from the block-start edge of its
    // containing block may be negative when the containing block has
    // `position: relative` and has been pushed along the block-progression
    // direction by a margin carried over from a preceding sibling across
    // a column/page break. Clamp the offset to be non-negative so that
    // the float stays inside the containing block. (Issue #1885)
    // Not clamped when restoring a float position that was computed before
    // the containing block moved. (Issue #1292)
    // Not clamped in the inline direction: the block parent can extend
    // beyond the containing block. (Issue #2569)
    const clamp = (value: number, isBlockOffset: boolean) =>
      clampToContainingBlock && isBlockOffset ? Math.max(0, value) : value;
    let dx = 0;
    if (
      containingBlockForAbsolute
        ? CssLogicalUtil.isBlockReversed(containingBlockForAbsolute.writingMode)
        : this.getBoxDir() < 0
    ) {
      const rightValue = clamp(offsets.right - floatBox.x2, this.vertical);
      Base.setCSSProperty(element, "right", `${rightValue}px`);
      Base.setCSSProperty(element, "left", "auto");
      dx = offsets.right - rightValue - floatBox.x2;
    } else {
      const leftValue = clamp(floatBox.x1 - offsets.left, this.vertical);
      Base.setCSSProperty(element, "left", `${leftValue}px`);
      Base.setCSSProperty(element, "right", "auto");
      dx = offsets.left + leftValue - floatBox.x1;
    }
    const topValue = clamp(floatBox.y1 - offsets.top, !this.vertical);
    Base.setCSSProperty(element, "top", `${topValue}px`);
    Base.setCSSProperty(element, "bottom", "auto");
    const dy = offsets.top + topValue - floatBox.y1;
    return new GeometryUtil.Rect(
      floatBox.x1 + dx,
      floatBox.y1 + dy,
      floatBox.x2 + dx,
      floatBox.y2 + dy,
    );
  }

  /**
   * When a float is placed at the block-start of its block parent, the parent
   * can still move in the block direction because its block-start margin may
   * collapse with the block-start margin of a following in-flow block, e.g.
   * `<body><figure style="float:left"/><p style="margin-top:20px">`.
   * The float is out of flow, so this collapsing moves the parent and the
   * float has to move with it. (Issue #1292)
   *
   * Returns the block-start edge of the parent if it may move this way,
   * otherwise null. This must be called after the float is made absolutely
   * positioned.
   */
  private getMovableFloatParentBlockStart(
    parent: Vtree.RenderedNodeContext | null,
    floatElement: Element,
  ): number | null {
    if (!parent || parent.establishesBFC || parent.inline) {
      return null;
    }
    const parentViewNode = parent.viewNode as Element;
    const style = this.clientLayout.getElementComputedStyle(parentViewNode);
    if (!style || this.hasNonZeroBlockStartInset(style)) {
      // The parent's margin does not collapse with its children's margins.
      return null;
    }
    const parentBlockStart = this.getBeforeEdge(
      LayoutHelper.getElementClientRectAdjusted(
        this.clientLayout,
        parentViewNode,
        this.writingMode,
      ),
    );
    // The float must be at the block-start of the parent, i.e., there is no
    // in-flow content before the float in the parent. Check it with an empty
    // block placed just before the float: it is at the block-start of the
    // parent only if nothing in flow precedes it.
    const probe = floatElement.ownerDocument.createElement("div");
    probe.style.display = "block";
    probe.style.position = "static";
    probe.style.float = "none";
    probe.style.clear = "none";
    probe.style.margin = "0";
    probe.style.padding = "0";
    probe.style.border = "0";
    probe.style.setProperty(this.vertical ? "width" : "height", "0");
    floatElement.parentNode.insertBefore(probe, floatElement);
    const probeBlockStart = this.getBeforeEdge(
      LayoutHelper.getElementClientRectAdjusted(
        this.clientLayout,
        probe,
        this.writingMode,
      ),
    );
    probe.remove();
    if (Math.abs(probeBlockStart - parentBlockStart) > 0.5) {
      return null;
    }
    return parentBlockStart;
  }

  /**
   * Update the edge of the bottommost float on the side. An earlier float can
   * end after the new one.
   */
  private updateFloatEdge(floatSide: string, edge: number): void {
    const dir = this.getBoxDir();
    if (floatSide === "left") {
      this.leftFloatEdge = dir * Math.max(this.leftFloatEdge * dir, edge * dir);
    } else {
      this.rightFloatEdge =
        dir * Math.max(this.rightFloatEdge * dir, edge * dir);
    }
  }

  private cloneBands(bands: GeometryUtil.Band[]): GeometryUtil.Band[] {
    return bands.map(
      ({ y1, y2, x1, x2 }) => new GeometryUtil.Band(y1, y2, x1, x2),
    );
  }

  private getFloatLayoutState(): FloatLayoutState {
    return {
      bands: this.cloneBands(this.bands),
      leftFloatEdge: this.leftFloatEdge,
      rightFloatEdge: this.rightFloatEdge,
      bottommostFloatTop: this.bottommostFloatTop,
    };
  }

  private setFloatLayoutState(state: FloatLayoutState): void {
    this.bands = this.cloneBands(state.bands);
    this.leftFloatEdge = state.leftFloatEdge;
    this.rightFloatEdge = state.rightFloatEdge;
    this.bottommostFloatTop = state.bottommostFloatTop;
  }

  /**
   * Keep the pending floats where they were laid out, restoring the float
   * layout state after them. Their elements are positioned again since they
   * may have moved with a moved containing block (e.g. a parent with
   * `position: relative`).
   */
  private keepPendingFloats(
    pendingFloats: PendingFloat[],
    stateAfter: FloatLayoutState,
  ): void {
    this.setFloatLayoutState(stateAfter);
    for (const pendingFloat of pendingFloats) {
      this.setFloatElementOffsets(
        pendingFloat.element,
        pendingFloat.floatBox,
        pendingFloat.parent,
        false,
      );
    }
    this.createFloats();
  }

  private clearPendingFloats(): void {
    this.pendingFloats = [];
    this.stateBeforePendingFloats = null;
    this.pendingClearances = [];
  }

  /**
   * How far the block parent of the float has moved since the float was laid
   * out.
   */
  private getPendingFloatMove(pendingFloat: PendingFloat): number {
    const { parentViewNode, parentBlockStart } = pendingFloat;
    const move = parentViewNode
      ? this.getFirstBeforeEdge(parentViewNode) - parentBlockStart
      : 0;
    return Math.abs(move) < 0.01 ? 0 : move;
  }

  /**
   * Place the pending floats again from the state before them, so that they
   * avoid each other and the clearance from the preceding floats is kept.
   * Returns their new boxes, or null if they cannot be moved.
   */
  private placePendingFloats(
    pendingFloats: PendingFloat[],
    moves: number[],
  ): GeometryUtil.Rect[] | null {
    const dir = this.getBoxDir();
    const bandsBox = this.getFloatBandsBox(true);
    const floatBoxes: GeometryUtil.Rect[] = [];
    for (let i = 0; i < pendingFloats.length; i++) {
      const pendingFloat = pendingFloats[i];
      const { staticFloatHorBox } = pendingFloat;
      const floatHorBox = new GeometryUtil.Rect(
        staticFloatHorBox.x1,
        staticFloatHorBox.y1 + dir * moves[i],
        staticFloatHorBox.x2,
        staticFloatHorBox.y2 + dir * moves[i],
      );
      if (floatHorBox.y1 < dir * this.beforeEdge) {
        // Do not move the float before the block-start edge of the column.
        return null;
      }
      const placed = this.placeFloatHorBox(
        floatHorBox,
        pendingFloat.x1,
        pendingFloat.x2,
        pendingFloat.floatSide,
        pendingFloat.clearLR,
      );
      const floatBox = this.vertical
        ? GeometryUtil.unrotateBox(floatHorBox, dir)
        : floatHorBox;
      const floatBoxEdge = this.getRectAfterEdge(floatBox);
      if (!placed || this.isOverflown(floatBoxEdge)) {
        // Keep the floats where they are rather than pushing them out of the
        // column or letting them overlap when they no longer fit.
        return null;
      }
      GeometryUtil.addFloatToBands(
        bandsBox,
        this.bands,
        floatHorBox,
        null,
        pendingFloat.floatSide,
      );
      this.updateFloatEdge(pendingFloat.floatSide, floatBoxEdge);
      this.bottommostFloatTop = this.getRectBeforeEdge(floatBox);
      floatBoxes.push(floatBox);
    }
    return floatBoxes;
  }

  /**
   * Where the pending floats would be placed now.
   */
  private getPendingFloatBoxes(): GeometryUtil.Rect[] {
    const { pendingFloats } = this;
    const moves = pendingFloats.map((f) => this.getPendingFloatMove(f));
    let floatBoxes: GeometryUtil.Rect[] | null = null;
    if (this.stateBeforePendingFloats && moves.some((move) => move !== 0)) {
      const state = this.getFloatLayoutState();
      this.setFloatLayoutState(this.stateBeforePendingFloats);
      floatBoxes = this.placePendingFloats(pendingFloats, moves);
      this.setFloatLayoutState(state);
    }
    return floatBoxes ?? pendingFloats.map(({ floatBox }) => floatBox);
  }

  /**
   * The innermost out-of-flow box that is or contains the node.
   */
  private findOutOfFlowBox(nodeContext: Vtree.NodeContext): Node | null {
    for (let nc: Vtree.NodeContext | null = nodeContext; nc; nc = nc.parent) {
      if (LayoutHelper.isCssOutOfFlow(nc.viewNode)) {
        return nc.viewNode;
      }
    }
    return null;
  }

  /**
   * Whether the node is an empty block, through which the margins before and
   * after it collapse.
   */
  private isCollapsibleEmptyBlock(nodeContext: Vtree.NodeContext): boolean {
    const { viewNode, formattingContext, flexContainer } = nodeContext;
    return (
      viewNode?.nodeType === 1 &&
      !flexContainer &&
      LayoutProcessor.isInstanceOfBlockFormattingContext(formattingContext) &&
      this.getBoxSize(
        this.clientLayout.getElementClientRect(viewNode as Element),
      ) === 0
    );
  }

  /**
   * The block-start edge of an element. If the browser breaks the element at
   * the end of the column, it is that of the first fragment.
   *
   * @param raw do not adjust the geometry for column breaking
   */
  private getFirstBeforeEdge(element: Element, raw = false): number {
    const fragments = this.clientLayout.getElementClientRects(element);
    return this.getBeforeEdge(
      fragments.length > 1
        ? fragments[0]
        : raw
          ? this.clientLayout.getElementClientRect(element)
          : LayoutHelper.getElementClientRectAdjusted(
              this.clientLayout,
              element,
              this.writingMode,
            ),
    );
  }

  /**
   * The leading edges of the content following the floats and the blocks with
   * clearance are now in place, so the block parents of the floats are at their
   * final positions, after the clearance is adjusted. (Issue #1292, #2618)
   */
  private resolvePendingPositions(nodeContext: Vtree.NodeContext): void {
    if (
      this.pendingFloats.length === 0 &&
      this.pendingClearances.length === 0
    ) {
      return;
    }
    // But more margins may follow an out-of-flow box or an empty block.
    const isEmptyBlock = this.isCollapsibleEmptyBlock(nodeContext);
    const outOfFlowBox = this.findOutOfFlowBox(nodeContext);
    const isInFlowAfter = (element: Element) =>
      !outOfFlowBox || outOfFlowBox.contains(element);

    let { pendingClearances } = this;
    this.resolvePendingClearances();
    if (
      this.pendingFloats.some(
        (pendingFloat) =>
          isInFlowAfter(pendingFloat.element) &&
          !(isEmptyBlock && this.getPendingFloatMove(pendingFloat) === 0),
      )
    ) {
      // The floats are not pending any more.
      pendingClearances = pendingClearances.map((clearance) => ({
        ...clearance,
        clearEdge: this.getClearTarget(
          clearance.element,
          clearance.clearLR,
          clearance.clearEdge,
        ),
      }));
      this.resolvePendingFloats();
    }
    this.pendingClearances = pendingClearances.filter(
      ({ element }) => isEmptyBlock || !isInFlowAfter(element),
    );
  }

  /**
   * Move the floats laid out at the block-start of their block parents
   * if the parents have moved since then due to margin collapsing with the
   * following in-flow content. (Issue #1292)
   */
  private resolvePendingFloats(): void {
    const pendingFloats = this.pendingFloats;
    const stateBefore = this.stateBeforePendingFloats;
    this.clearPendingFloats();
    if (!stateBefore || !pendingFloats.some((f) => f.parentViewNode)) {
      return;
    }
    if (
      pendingFloats.some(
        ({ element, parentViewNode }) =>
          !element.isConnected ||
          (parentViewNode && !parentViewNode.isConnected),
      )
    ) {
      return;
    }
    const deltas = pendingFloats.map((pendingFloat) =>
      this.getPendingFloatMove(pendingFloat),
    );
    if (deltas.every((delta) => delta === 0)) {
      return;
    }
    this.killFloats();

    const stateAfter = this.getFloatLayoutState();
    this.setFloatLayoutState(stateBefore);
    const newFloatBoxes = this.placePendingFloats(pendingFloats, deltas);
    if (!newFloatBoxes) {
      this.keepPendingFloats(pendingFloats, stateAfter);
      return;
    }
    pendingFloats.forEach((pendingFloat, i) => {
      const floatBox = newFloatBoxes[i];
      const placedFloatBox = this.setFloatElementOffsets(
        pendingFloat.element,
        floatBox,
        pendingFloat.parent,
      );
      this.cssFloatAfterEdges.set(
        pendingFloat.element,
        this.getRectAfterEdge(placedFloatBox),
      );
      pendingFloat.floatSpacer.floatHorBox = this.vertical
        ? GeometryUtil.rotateBox(floatBox, this.getBoxDir())
        : floatBox;
      this.updateMaxReachedAfterEdge(this.getRectAfterEdge(floatBox));
    });
    this.createFloats();
  }

  setupFloatArea(
    area: PageFloatArea,
    floatReference: PageFloats.FloatReference,
    floatSide: string,
    anchorEdge: number | null,
    strategy: PageFloats.PageFloatLayoutStrategy,
    condition: PageFloats.PageFloatPlacementCondition,
  ): Task.Result<boolean> {
    const floatLayoutContext = this.pageFloatLayoutContext;
    const floatContainer =
      floatLayoutContext.getPageFloatLayoutContext(floatReference).container;
    const element = area.element;
    return strategy
      .adjustPageFloatArea(area, floatContainer, this)
      .thenAsync(() => {
        // adjustPageFloatArea may have changed the geometry, so re-measure; the
        // exclusion floats created at construction must be dropped first.
        area.killFloats();
        area.remeasure();
        const fitWithinContainer = !!floatLayoutContext.setFloatAreaDimensions(
          area,
          floatReference,
          floatSide,
          anchorEdge,
          true,
          area.isFootnote || area.forceNonfitting,
          condition,
        );
        if (fitWithinContainer) {
          // For footnotes with max-block-size, setFloatAreaDimensions may
          // have set the block dimension larger than the CSS max-block-size
          // (because positioning uses page-level limits, not area bounds).
          // Clamp to max-block-size so the JS dimension matches the browser-
          // rendered dimension, preventing coordinate mismatches in
          // measure()/computedBlockSize calculations. (Issue #1878)
          if (area.isFootnote) {
            const cs = getComputedStyle(area.element);
            if (area.vertical) {
              const maxW = parseFloat(cs.maxWidth);
              if (!isNaN(maxW) && area.width > maxW) {
                area.width = maxW;
                Base.setCSSProperty(area.element, "width", `${maxW}px`);
              }
            } else {
              const maxH = parseFloat(cs.maxHeight);
              if (!isNaN(maxH) && area.height > maxH) {
                area.height = maxH;
                Base.setCSSProperty(area.element, "height", `${maxH}px`);
              }
            }
          }
          // New dimensions have been set, remove exclusion floats and re-measure
          area.killFloats();
          area.remeasure();
        } else {
          element.remove();
        }
        return Task.newResult(fitWithinContainer);
      });
  }

  createPageFloatArea(
    float: PageFloats.PageFloat,
    floatSide: string,
    anchorEdge: number | null,
    strategy: PageFloats.PageFloatLayoutStrategy,
    condition: PageFloats.PageFloatPlacementCondition,
  ): Task.Result<Layout.PageFloatArea | null> {
    const floatAreaElement = this.element.ownerDocument.createElement("div");
    Base.setCSSProperty(floatAreaElement, "position", "absolute");
    const parentPageFloatLayoutContext =
      this.pageFloatLayoutContext.getPageFloatLayoutContext(
        float.floatReference,
      );

    // Create the page float area context without a parent to avoid side
    // effects (children registration, invalidation propagation, etc.).
    // Instead, set outerContext for getParent() navigation so nested page
    // floats and footnotes can propagate to the column/region/page level.
    // (Issue #1675, #2938)
    const pageFloatLayoutContext =
      PageFloats.PageFloatLayoutContext.createDetached(
        this.pageFloatLayoutContext,
        this.pageFloatLayoutContext.flowName,
        float.nodePosition,
      );
    const parentContainer = parentPageFloatLayoutContext.container;
    const floatContainer =
      this.pageFloatLayoutContext.getPageFloatLayoutContext(
        float.floatReference,
      ).container;
    // The constructor measures through a DOM probe, so attach the element first.
    floatContainer.element.parentNode!.appendChild(floatAreaElement);
    const containingBlockRect = floatContainer.getPaddingRect();
    const floatLeft = containingBlockRect.x1 - floatContainer.originX;
    const floatTop = containingBlockRect.y1 - floatContainer.originY;
    // Position the freshly created element before it is measured.
    Base.setCSSProperty(floatAreaElement, "left", `${floatLeft}px`);
    Base.setCSSProperty(floatAreaElement, "top", `${floatTop}px`);
    // A line-policy constraint measures positions in the flow containing the
    // call. Applying it to footnote text below that flow rejects unrelated
    // footnotes when their area needs to be laid out again.
    const layoutConstraint =
      float instanceof Footnote &&
      this.layoutConstraint instanceof AllLayoutConstraint
        ? new AllLayoutConstraint(
            this.layoutConstraint.constraints.filter(
              (constraint) =>
                !(constraint instanceof LineFootnotePolicyLayoutConstraint),
            ),
          )
        : this.layoutConstraint;
    const floatArea = new PageFloatArea(
      floatSide,
      floatAreaElement,
      this.layoutContext.clone(),
      this.clientLayout,
      layoutConstraint,
      pageFloatLayoutContext,
      parentContainer,
      {
        writingMode: floatContainer.writingMode,
        vertical: floatContainer.vertical,
        rtl: floatContainer.rtl,
        snapWidth: 0,
        snapHeight: 0,
        originX: floatContainer.originX,
        originY: floatContainer.originY,
        left: floatLeft,
        top: floatTop,
        width: containingBlockRect.x2 - containingBlockRect.x1,
        height: containingBlockRect.y2 - containingBlockRect.y1,
        marginLeft: 0,
        marginRight: 0,
        marginTop: 0,
        marginBottom: 0,
        borderLeft: 0,
        borderRight: 0,
        borderTop: 0,
        borderBottom: 0,
        paddingLeft: 0,
        paddingRight: 0,
        paddingTop: 0,
        paddingBottom: 0,
        borderBoxSizing: false,
      },
      null,
      [...(floatContainer.exclusions || [])],
      this.flowRootFormattingContext,
    );
    floatArea.isFloat = true;
    floatArea.forceNonfitting = !this.hasOtherFloatFragments(float);
    return this.setupFloatArea(
      floatArea,
      float.floatReference,
      floatSide,
      anchorEdge,
      strategy,
      condition,
    ).thenAsync((fitWithinContainer) => {
      if (fitWithinContainer) {
        return Task.newResult(floatArea);
      } else {
        return Task.newResult(null);
      }
    });
  }

  /**
   * Whether other floats than the footnotes and page floats inside the float
   * are on the page. If not, the float is divided if it does not fit.
   */
  private hasOtherFloatFragments(float: PageFloats.PageFloat): boolean {
    return this.pageFloatLayoutContext.hasFloatFragments(
      (fragment) =>
        !fragment.continuations.every((c) => c.float.isInside(float)),
    );
  }

  layoutSinglePageFloatFragment(
    continuations: PageFloats.PageFloatContinuation[],
    floatSide: string,
    clearSide: string | null,
    allowFragmented: boolean,
    strategy: PageFloats.PageFloatLayoutStrategy,
    anchorEdge: number | null,
    pageFloatFragment?: PageFloats.PageFloatFragment | null,
  ): Task.Result<SinglePageFloatLayoutResult> {
    const context = this.pageFloatLayoutContext;
    if (pageFloatFragment) {
      const followingFloats = this.getFollowingFloats(
        continuations[0].float,
        pageFloatFragment,
      );
      continuations = pageFloatFragment.continuations
        .filter(({ float }) => !followingFloats.includes(float))
        .concat(continuations);
    }
    const firstFloat = continuations[0].float;
    const condition = context.getPageFloatPlacementCondition(
      firstFloat,
      floatSide,
      clearSide,
    );
    const result: SinglePageFloatLayoutResult = {
      floatArea: null,
      pageFloatFragment: null,
      newPosition: null,
    };
    const frame = Task.newFrame<SinglePageFloatLayoutResult>(
      "layoutSinglePageFloatFragment",
    );
    this.createPageFloatArea(
      firstFloat,
      floatSide,
      anchorEdge,
      strategy,
      condition,
    ).then((floatArea) => {
      result.floatArea = floatArea;
      if (!floatArea) {
        frame.finish(result);
        return;
      }
      let failed = false;
      let i = 0;
      frame
        .loopWithFrame((loopFrame) => {
          if (i >= continuations.length) {
            loopFrame.breakLoop();
            return;
          }
          const c = continuations[i];
          const floatChunkPosition = new VtreeImpl.ChunkPosition(
            c.nodePosition,
          );
          const prevRootViewNodeCount = floatArea.getRootViewNodeCount();
          // A footnote at the start of a page would not get more space on the
          // next page either. (Issue #2735)
          floatArea.forceFootnote =
            floatArea.forceNonfitting && anchorEdge === null && i === 0;
          // The parent of the page floats and footnotes inside the float
          floatArea.pageFloatLayoutContext.generatingNodePosition =
            c.float.nodePosition;
          floatArea.layout(floatChunkPosition, true).then((newPosition) => {
            result.newPosition = newPosition;
            if (!newPosition || allowFragmented) {
              // For footnotes: if fragmented, check if meaningful content was
              // placed for this continuation. doLayout() resets
              // breakPositions for each layout call, so this check must be
              // self-contained for the current continuation; comparing with a
              // previous continuation rejects valid later footnotes in a shared
              // footnote area. (Issue #1956, #2026)
              if (
                newPosition &&
                floatArea.isFootnote &&
                !floatArea.forceFootnote &&
                floatArea.breakPositions
              ) {
                const hasNewLineContent =
                  floatArea.breakPositions.some(
                    (bp) => bp instanceof BoxBreakPosition,
                  ) &&
                  floatArea.hasNonPseudoTextContentAfter(prevRootViewNodeCount);
                if (!hasNewLineContent) {
                  failed = true;
                  loopFrame.breakLoop();
                  return;
                }
              }
              i++;
              loopFrame.continueLoop();
            } else {
              failed = true;
              loopFrame.breakLoop();
            }
          });
        })
        .then(() => {
          if (
            !failed &&
            floatArea.isFootnote &&
            floatArea.computedBlockSize <= 0 &&
            result.newPosition
          ) {
            // Footnote content could not be placed (e.g., widows/orphans
            // constraints prevented fragmentation). Fail the layout so
            // the footnote is deferred to the next page.
            // Exception: an empty first fragment can mean we need to start
            // the iterative footnote sizing instead of deferring the whole
            // footnote. This is what lets the moved-call multicol case retry
            // on the current page (#1891).
            const floatContext = context.getPageFloatLayoutContext(
              firstFloat.floatReference,
            );
            if (
              floatContext.initFootnoteRetryFromEmptyFragment(
                firstFloat,
                floatArea,
              )
            ) {
              if (floatArea.element.parentNode) {
                floatArea.element.parentNode.removeChild(floatArea.element);
              }
              this.layoutSinglePageFloatFragment(
                continuations,
                floatSide,
                clearSide,
                allowFragmented,
                strategy,
                anchorEdge,
              ).then((retryResult) => {
                frame.finish(retryResult);
              });
              return;
            }
            failed = true;
          }
          if (!failed) {
            Asserts.assert(floatArea);
            if (floatArea.isFootnote) {
              floatArea.applyCompactFootnoteDisplay();
            }
            const logicalFloatSide = context.setFloatAreaDimensions(
              floatArea,
              firstFloat.floatReference,
              floatSide,
              anchorEdge,
              false,
              allowFragmented,
              condition,
            );
            if (!logicalFloatSide) {
              failed = true;
            } else {
              const newFragment = strategy.createPageFloatFragment(
                continuations,
                logicalFloatSide,
                clearSide,
                floatArea,
                !!result.newPosition,
              );
              context.addPageFloatFragment(newFragment, true);
              result.pageFloatFragment = newFragment;
            }
          }
          frame.finish(result);
        });
    });
    return frame.result();
  }

  /**
   * The floats in the fragment that come after the float, but have been placed
   * before it, e.g. footnotes with calls in the first lines of table cells after
   * a cell that has the call of this footnote in a later line. They are taken
   * off the page, and are placed after it when the layout comes to their calls.
   * Those with `footnote-policy: line` stay, because the page would not be laid
   * out again for them (see canSkipLineFootnoteReflow). (Issue #2935)
   */
  private getFollowingFloats(
    float: PageFloats.PageFloat,
    { continuations }: PageFloats.PageFloatFragment,
  ): PageFloats.PageFloat[] {
    const deferredFloats = this.pageFloatLayoutContext
      .getPageFloatLayoutContext(float.floatReference)
      .getDeferredPageFloatContinuations()
      .map((c) => c.float);
    return continuations
      .map((c) => c.float)
      .filter(
        (f) =>
          f.getOrder() > float.getOrder() &&
          f.parentPageFloat === float.parentPageFloat &&
          !(f instanceof Footnote && f.footnotePolicy === Css.ident.line) &&
          !deferredFloats.includes(f),
      );
  }

  layoutPageFloatInner(
    continuation: PageFloats.PageFloatContinuation,
    strategy: PageFloats.PageFloatLayoutStrategy,
    anchorEdge: number | null,
    pageFloatFragment?: PageFloats.PageFloatFragment | null,
  ): Task.Result<boolean> {
    const context = this.pageFloatLayoutContext;
    const float = continuation.float;
    const isFootnote = float instanceof Footnote;
    const layoutLineFootnoteSeparately =
      isFootnote &&
      float.footnotePolicy === Css.ident.line &&
      !!pageFloatFragment &&
      !pageFloatFragment.hasFloat(float);

    const isInsidePageFloat = !!context.generatingNodePosition;
    float.newFloatsInside.clear();
    if (!layoutLineFootnoteSeparately) {
      context.stashEndFloatFragments(float);
    }

    /**
     * E.g. a footnote of a page float in a column takes space from the columns
     * before it, too. (Issue #2921)
     */
    function layoutPageAgainIfFloatsInsideAreNew() {
      for (const floatInside of float.newFloatsInside) {
        if (isInsidePageFloat) {
          float.parentPageFloat?.newFloatsInside.add(floatInside);
        } else {
          context
            .getPageFloatLayoutContext(floatInside.floatReference)
            .invalidate();
        }
      }
    }

    function cancelLayout(floatArea, pageFloatFragment) {
      if (pageFloatFragment) {
        context.removePageFloatFragment(pageFloatFragment, true);
      } else if (floatArea) {
        PageFloats.removePageFloatArea(floatArea);
      }

      // Remove insidePageFloatArea fragments created during the cancelled
      // page float area's content layout. These fragments were added to
      // ancestor contexts (e.g. PAGE level) but the parent page float that
      // contains them was cancelled, so they are orphaned. (Issue #1675)
      // Those that were there before stay: the page float can fit in the next
      // column. If it is not on the page at the end of the page layout, they
      // are removed then (see checkAndForbidNotAllowedFloat), and so are
      // areas with other footnotes, too.
      const fragmentsToRemove: PageFloats.PageFloatFragment[] = [];
      for (
        let ctx: PageFloats.PageFloatLayoutContext | null =
          context as PageFloats.PageFloatLayoutContext;
        ctx;
        ctx = ctx.effectiveParent
      ) {
        for (const frag of ctx.floatFragments) {
          const floats = frag.continuations.map((c) => c.float);
          if (
            floats.some((f) => float.newFloatsInside.has(f)) &&
            floats.every((f) => f.isInside(float))
          ) {
            fragmentsToRemove.push(frag);
            floats.forEach((f) => float.newFloatsInside.delete(f));
          }
        }
      }
      for (const frag of fragmentsToRemove) {
        context.removePageFloatFragment(frag, true);
      }
      layoutPageAgainIfFloatsInsideAreNew();

      context.restoreStashedFragments(float.floatReference);
      context.deferPageFloat(continuation);
    }
    const frame: Task.Frame<boolean> = Task.newFrame("layoutPageFloatInner");
    this.layoutSinglePageFloatFragment(
      [continuation],
      float.floatSide,
      float.clearSide,
      isFootnote || !this.hasOtherFloatFragments(float),
      strategy,
      anchorEdge,
      layoutLineFootnoteSeparately ? null : pageFloatFragment,
    ).then((result) => {
      const floatArea = result.floatArea;
      const newFragment = result.pageFloatFragment;
      const newPosition = result.newPosition;
      if (newFragment) {
        let fragmentForContext = newFragment;
        let undoMerge: (() => void) | null = null;
        if (layoutLineFootnoteSeparately && pageFloatFragment) {
          // Existing shared footnote areas can receive a later
          // line-policy footnote. Layout it in a scratch area first, then
          // merge the rendered nodes and resize the existing area so the
          // shared fragment keeps one physical footnote box. The page floats
          // above it are placed again, now that the footnote is known to fit
          // together with them. (Issue #3050)
          const footnoteArea = pageFloatFragment.area as PageFloatArea;
          const previousRootViewNodeCount = footnoteArea.getRootViewNodeCount();
          const resizeFootnoteArea = () =>
            context.setFloatAreaDimensions(
              footnoteArea,
              float.floatReference,
              pageFloatFragment.floatSide,
              anchorEdge,
              false,
              true,
              context.getPageFloatPlacementCondition(
                float,
                float.floatSide,
                float.clearSide,
              ),
            );
          footnoteArea.appendContentFrom(newFragment.area as PageFloatArea);
          context.removePageFloatFragment(newFragment, true);
          context.stashEndFloatFragments(float, pageFloatFragment);
          if (!resizeFootnoteArea()) {
            footnoteArea.removeContentAfter(previousRootViewNodeCount);
            cancelLayout(floatArea, newFragment);
            frame.finish(false);
            return;
          }
          fragmentForContext = pageFloatFragment;
          undoMerge = () => {
            footnoteArea.removeContentAfter(previousRootViewNodeCount);
            resizeFootnoteArea();
          };
        }
        this.layoutStashedPageFloats(float.floatReference, [
          pageFloatFragment,
        ]).then((success) => {
          if (success) {
            // Add again to invalidate the context.
            // When inside a page float area (generatingNodePosition is set),
            // suppress invalidation to avoid interrupting the outer page float
            // layout. The region will be invalidated later when the outer page
            // float fragment is added. (Issue #1675)
            Asserts.assert(newFragment);
            if (undoMerge) {
              pageFloatFragment.addContinuations(newFragment.continuations);
            }
            // Issue #2024, #2026: Placing a `footnote-policy: line` footnote
            // shrinks the body area and invalidates the page so the body
            // reflows. On each page-layout retry the same footnote is placed
            // again; if it invalidated every time, layout may fail to converge
            // or the final fragment area can be cleared by a later retry.
            // Suppress redundant invalidations at the same retry size
            // while the footnote area persists.
            const isLineFootnoteForInvalidation =
              !isInsidePageFloat &&
              float instanceof Footnote &&
              float.footnotePolicy === Css.ident.line;
            const alreadyInvalidatedForLineFootnote =
              isLineFootnoteForInvalidation &&
              context.canSkipLineFootnoteReflow(
                float,
                fragmentForContext.continues &&
                  !!newPosition &&
                  anchorEdge != null &&
                  isFinite(anchorEdge),
              );
            context.addPageFloatFragment(
              fragmentForContext,
              isInsidePageFloat || alreadyInvalidatedForLineFootnote,
            );
            if (
              isInsidePageFloat &&
              // Not in the column that the page float itself is
              context.getPageFloatLayoutContext(float.floatReference) !==
                context
            ) {
              float.parentPageFloat?.newFloatsInside.add(float);
            }
            layoutPageAgainIfFloatsInsideAreNew();
            if (
              isLineFootnoteForInvalidation &&
              !alreadyInvalidatedForLineFootnote
            ) {
              context.markInvalidatedForLineFootnote(float);
            }
            context.discardStashedFragments(float.floatReference);
            const floatContext = context.getPageFloatLayoutContext(
              float.floatReference,
            );
            pageFloatFragment?.continuations.forEach((c) => {
              // Taken off the page (see getFollowingFloats)
              if (!fragmentForContext.hasFloat(c.float)) {
                floatContext.removeFloatDeferredToNext(c.float);
              }
            });
            if (newPosition) {
              const continuation = new PageFloats.PageFloatContinuation(
                float,
                newPosition.primary,
              );
              context.deferPageFloat(continuation);
            } else {
              // A retry can fit a float that was deferred on an earlier pass.
              floatContext.removeFloatDeferredToNext(float);
            }
            frame.finish(true);
          } else {
            undoMerge?.();
            cancelLayout(floatArea, newFragment);
            frame.finish(false);
          }
        });
      } else {
        cancelLayout(floatArea, newFragment);
        frame.finish(false);
      }
    });
    return frame.result();
  }

  /**
   * @returns Represents if the layout was succeeded or not
   */
  private layoutStashedPageFloats(
    floatReference: PageFloats.FloatReference,
    excluded: PageFloats.PageFloatFragment[],
  ): Task.Result<boolean> {
    const context = this.pageFloatLayoutContext;
    const stashedFloatFragments =
      context.getStashedFloatFragments(floatReference);
    const newFloatAreas: Layout.PageFloatArea[] = [];
    const newFragments: PageFloats.PageFloatFragment[] = [];
    let failed = false;
    const frame = Task.newFrame<boolean>("layoutStashedPageFloats");
    let i = 0;
    frame
      .loopWithFrame((loopFrame) => {
        if (i >= stashedFloatFragments.length) {
          loopFrame.breakLoop();
          return;
        }
        const stashedFragment = stashedFloatFragments[i];
        if (excluded.includes(stashedFragment)) {
          i++;
          loopFrame.continueLoop();
          return;
        }
        const strategy =
          new PageFloats.PageFloatLayoutStrategyResolver().findByFloat(
            stashedFragment.continuations[0].float,
          );

        // Value of 'clear' is irrelevant when laying out stashed floats
        // since whether the 'clear' value allows placing the float
        // here is already resolved.

        // NOTE: added clearSide for issue #1550
        this.layoutSinglePageFloatFragment(
          stashedFragment.continuations,
          stashedFragment.floatSide,
          stashedFragment.clearSide,
          false,
          strategy,
          null,
        ).then((result) => {
          const floatArea = result.floatArea;
          if (floatArea) {
            newFloatAreas.push(floatArea);
          }
          const fragment = result.pageFloatFragment;
          if (fragment) {
            newFragments.push(fragment);
            i++;
            loopFrame.continueLoop();
          } else {
            failed = true;
            loopFrame.breakLoop();
          }
        });
      })
      .then(() => {
        if (failed) {
          newFragments.forEach((fragment) => {
            context.removePageFloatFragment(fragment, true);
          });
          newFloatAreas.forEach((area) => {
            const elem = area.element;
            if (elem && elem.parentNode) {
              elem.parentNode.removeChild(elem);
            }
          });
        } else {
          stashedFloatFragments.forEach((fragment) => {
            const elem = fragment.area.element;
            if (elem && elem.parentNode) {
              elem.parentNode.removeChild(elem);
            }
          });
        }
        frame.finish(!failed);
      });
    return frame.result();
  }

  private findFootnoteCallElement(footnoteViewNode: Node): Element | null {
    let prev = footnoteViewNode.previousSibling;
    while (prev) {
      if (
        prev.nodeType === Node.ELEMENT_NODE &&
        PseudoElement.getPseudoName(prev as Element) === "footnote-call"
      ) {
        return prev as Element;
      }
      prev = prev.previousSibling;
    }
    return null;
  }

  setFloatAnchorViewNode(
    nodeContext: Vtree.RenderedNodeContext,
  ): Vtree.RenderedNodeContext {
    let anchor: Element =
      nodeContext.viewNode.ownerDocument.createElement("span");
    anchor.setAttribute(LayoutHelper.SPECIAL_ATTR, "1");
    if (nodeContext.floatSide === "footnote") {
      // Issue #868: Find footnote-call already generated as a sibling
      const footnoteCall = this.findFootnoteCallElement(nodeContext.viewNode);
      if (footnoteCall) {
        anchor = footnoteCall;
      } else {
        nodeContext.viewNode.before(anchor);
      }
    } else {
      // the anchored view node is attached
      nodeContext.viewNode.parentNode!.appendChild(anchor);
    }

    nodeContext.viewNode.remove();
    if (nodeContext.floatSide !== "footnote") {
      // A node context taken before, e.g. at the start of the column, still
      // has the removed view node. (Issue #2328) Not for footnotes, whose
      // anchor can be the footnote call before the footnote.
      LayoutHelper.setPageFloatAnchor(nodeContext.viewNode, anchor);
    }
    const nodeContextAfter = nodeContext.modify();
    nodeContextAfter.after = true;
    nodeContextAfter.viewNode = anchor;
    // Issue #868: For footnote-call anchors, set display to inline so that
    // text-spacing can look through this element to find adjacent text nodes
    if (nodeContext.floatSide === "footnote") {
      nodeContextAfter.display = "inline";
    }
    return nodeContextAfter;
  }

  resolveFloatReferenceFromColumnSpan(
    floatReference: PageFloats.FloatReference,
    columnSpan: Css.Val | null,
    nodeContext: Vtree.NodeContext,
  ): Task.Result<PageFloats.FloatReference> {
    const frame = Task.newFrame(
      "resolveFloatReferenceFromColumnSpan",
    ) as Task.Frame<PageFloats.FloatReference>;
    const columnContext = this.pageFloatLayoutContext;
    const regionContext = columnContext.getPageFloatLayoutContext(
      PageFloats.FloatReference.REGION,
    );
    const isRegionWider =
      columnContext.container.width < regionContext.container.width;
    if (isRegionWider && floatReference === PageFloats.FloatReference.COLUMN) {
      if (columnSpan === Css.ident.auto) {
        this.buildDeepElementView(nodeContext.copy()).then((position) => {
          const element = position.viewNode as Element;
          let inlineSize = Sizing.getSize(this.clientLayout, element, [
            Sizing.Size.MIN_CONTENT_INLINE_SIZE,
          ])[Sizing.Size.MIN_CONTENT_INLINE_SIZE];
          const margin = this.getComputedMargin(element);
          if (this.vertical) {
            inlineSize += margin.top + margin.bottom;
          } else {
            inlineSize += margin.left + margin.right;
          }
          if (inlineSize > this.width) {
            frame.finish(PageFloats.FloatReference.REGION);
          } else {
            frame.finish(floatReference);
          }
        });
      } else if (columnSpan === Css.ident.all) {
        frame.finish(PageFloats.FloatReference.REGION);
      } else {
        frame.finish(floatReference);
      }
    } else {
      frame.finish(floatReference);
    }
    return frame.result();
  }

  layoutPageFloat(
    nodeContext: Vtree.FloatNodeContext,
  ): Task.Result<Vtree.NodeContext | null> {
    const context = this.pageFloatLayoutContext;
    const strategy =
      new PageFloats.PageFloatLayoutStrategyResolver().findByNodeContext(
        nodeContext,
      );
    let cont: Task.Result<PageFloats.PageFloat>;
    const float = context.findPageFloatByNodePosition(
      nodeContext.toNodePosition(),
    );
    if (!float) {
      cont = strategy.createPageFloat(nodeContext, context, this);
    } else {
      cont = Task.newResult(float);
    }
    return cont.thenAsync((float) => {
      const nodePosition = VtreeImpl.newNodePositionFromNodeContext(
        nodeContext,
        0,
      );
      const nodeContextAfter = this.setFloatAnchorViewNode(nodeContext);
      // Record the anchor before fragment lookup so empty-fragment retries can
      // still tell that this footnote call has already been encountered on the
      // current page (Issue #1891).
      context.markPageFloatAnchorSeen(float);
      const pageFloatFragment = strategy.findPageFloatFragment(float, context);
      const continuation = new PageFloats.PageFloatContinuation(
        float,
        nodePosition,
      );
      if (pageFloatFragment && pageFloatFragment.hasFloat(float)) {
        context.registerPageFloatAnchor(float, nodeContextAfter.viewNode);
        return Task.newResult(nodeContextAfter as Vtree.NodeContext);
      }
      if (context.isInvalidated()) {
        // The page is going to be laid out again for another float in the table,
        // and the view is not in the document any more. (Issue #2981)
        return Task.newResult(nodeContextAfter as Vtree.NodeContext);
      }
      if (
        context.isForbidden(float) ||
        context.hasPrecedingFloatsDeferredToNext(float) ||
        // The columns are being balanced, and the float did not fit on the page
        // before that. It would stay there without space for it.
        context.getPageFloatLayoutContext(float.floatReference).isLocked()
      ) {
        context.deferPageFloat(continuation);
        context.registerPageFloatAnchor(float, nodeContextAfter.viewNode);
        return Task.newResult(nodeContextAfter as Vtree.NodeContext);
      } else if (
        this.nodeContextOverflowingDueToRepetitiveElements &&
        this.stopAtOverflow
      ) {
        return Task.newResult(null);
      } else {
        const getFootnoteEdgeFromViewNode = (viewNode: Node | null): number => {
          if (!viewNode || viewNode.nodeType !== 1) {
            return NaN;
          }
          const rect = LayoutHelper.getElementClientRectAdjusted(
            this.clientLayout,
            viewNode as Element,
            this.writingMode,
          );
          if (rect.right >= rect.left && rect.bottom >= rect.top) {
            return this.getAfterEdge(rect);
          }
          return NaN;
        };
        // The content of a table cell that is not aligned to the top is lower
        // beside a taller cell, until the cell is complete. (Issue #2949)
        for (let column: Column = this; column; column = column.pseudoParent) {
          if (column.tableCell) {
            (column.tableCell as HTMLElement).style.verticalAlign = "top";
          }
        }
        let edge = LayoutHelper.calculateEdge(
          nodeContextAfter,
          this.clientLayout,
          0,
          this.writingMode,
        );
        if (nodeContext.floatSide === "footnote") {
          const footnote = float as Footnote;
          if (footnote.footnotePolicy === Css.ident.line || isNaN(edge)) {
            let anchorContext: Vtree.NodeContext | null = nodeContextAfter;
            while (anchorContext) {
              const sourceNode = anchorContext.shadowContext
                ? anchorContext.shadowContext.owner
                : anchorContext.sourceNode;
              if (sourceNode === footnote.policyAnchorNode) {
                const anchorEdge = getFootnoteEdgeFromViewNode(
                  anchorContext.viewNode,
                );
                if (!isNaN(anchorEdge)) {
                  edge = anchorEdge;
                }
                break;
              }
              anchorContext = anchorContext.parent;
            }
          }
        }
        // For footnotes, calculateEdge may return NaN because footnote-call
        // has vertical-align: super. After trying the rendered anchor context,
        // fall back to the call element's bounding rect to enable
        // footnote fragmentation.
        if (isNaN(edge) && nodeContext.floatSide === "footnote") {
          edge = getFootnoteEdgeFromViewNode(nodeContextAfter.viewNode);
        }
        const skipOverflowPrecheck =
          nodeContext.floatSide === "footnote" &&
          (float as Footnote).footnotePolicy === Css.ident.line;
        if (!skipOverflowPrecheck && this.isOverflown(edge)) {
          // The anchor is past the end of the column. The column usually
          // breaks before the anchor, which drops this deferral with it (see
          // finish()), but not always: e.g. when the bottom margin of the
          // block before the anchor pushes it past the end while the box
          // ends and the content after it fit, or a forced break comes next.
          // Defer the float, or it is lost. (Issue #2324)
          context.deferPageFloat(continuation);
          context.registerPageFloatAnchor(float, nodeContextAfter.viewNode);
          return Task.newResult(nodeContextAfter);
        } else {
          context.registerPageFloatAnchor(float, nodeContextAfter.viewNode);
          return this.layoutPageFloatInner(
            continuation,
            strategy,
            edge,
            pageFloatFragment,
          ).thenAsync((success) => {
            Asserts.assert(float);
            if (!success) {
              return Task.newResult(nodeContextAfter);
            }
            // Issue #868: For footnotes, return nodeContextAfter so the layout loop
            // continues to process following elements (like text after footnote-call).
            // This ensures footnote-call and following content are processed
            // in the same postLayoutBlock, allowing correct text-spacing.
            if (nodeContext.floatSide === "footnote") {
              const footnote = float as Footnote;
              if (
                footnote.footnotePolicy === Css.ident.line &&
                context.hasInvalidatedForLineFootnote(float)
              ) {
                if (context.isInvalidated()) {
                  return Task.newResult<Vtree.NodeContext | null>(null);
                }
                const continuingFragment = strategy.findPageFloatFragment(
                  float,
                  context,
                );
                if (
                  continuingFragment?.hasFloat(float) &&
                  continuingFragment.continues
                ) {
                  // Issue #2029: keep building the rest of this inline line.
                  // The forced overflow break is resolved later from the full
                  // block checkpoints so text-spacing wrappers and normal line
                  // breaking decide the natural end of the anchor line.
                  this.registerLineFootnoteOverflowEdge(edge);
                  return Task.newResult(nodeContextAfter);
                }
              }
              return Task.newResult(nodeContextAfter);
            }
            // When inside a page float area, return nodeContextAfter to continue
            // processing the remaining content. Without this, the layout terminates
            // early and computedBlockSize doesn't reflect the full CSS box size,
            // resulting in incorrect exclusion float sizing. (Issue #1675)
            if (context.generatingNodePosition) {
              return Task.newResult(nodeContextAfter);
            }
            return Task.newResult<Vtree.NodeContext | null>(null);
          });
        }
      }
    });
  }

  processLineStyling(
    nodeContext: Vtree.NodeContext,
    resNodeContext: Vtree.NodeContext | null,
    checkPoints: Vtree.RenderedNodeContext[],
  ): Task.Result<Vtree.NodeContext | null> {
    const frame: Task.Frame<Vtree.NodeContext | null> =
      Task.newFrame("processLineStyling");
    if (VIVLIOSTYLE_DEBUG) {
      validateCheckPoints(checkPoints);
    }
    let lastCheckPoints = [...checkPoints]; // make a copy
    checkPoints.splice(0, checkPoints.length); // make empty
    let totalLineCount = 0;
    let firstPseudo = nodeContext.firstPseudo; // :first-letter is not processed here
    if (firstPseudo?.count === 0) {
      firstPseudo = firstPseudo.outer; // move to line pseudoelement (if any)
    }
    frame
      .loopWithFrame((loopFrame) => {
        if (!firstPseudo) {
          loopFrame.breakLoop();
          return;
        }
        const lineCheckPoints = this.excludeInitialLetter(lastCheckPoints);
        const linePositions = this.findLinePositions(lineCheckPoints);
        const count = firstPseudo.count - totalLineCount;
        if (linePositions.length <= count) {
          loopFrame.breakLoop();
          return;
        }
        const lineBreak = this.findAcceptableBreakInside(
          lineCheckPoints,
          linePositions[count - 1],
          true,
          true,
        );
        let childLineBreak =
          lineBreak && VtreeImpl.asChildNodeContext(lineBreak);
        if (!childLineBreak) {
          loopFrame.breakLoop();
          return;
        }
        // The <br> marker's box belongs to the line it ends, but the marker
        // itself must be outside the ::first-line fragment. Otherwise peeling
        // off the line reprocesses the same source <br> and creates a blank
        // line after the fragment. (Issue #2196)
        if (
          childLineBreak.after &&
          childLineBreak.viewNode?.nodeType === Node.ELEMENT_NODE &&
          (childLineBreak.viewNode as Element).localName === "br"
        ) {
          childLineBreak = childLineBreak.modify();
          childLineBreak.after = false;
        }
        // Leave no empty part of an inline box, which would make the next line
        // as tall as the first line, before a break at its start. (Issue #2485)
        if (!childLineBreak.after && childLineBreak.offsetInNode === 0) {
          let lineStart: Vtree.NodeContext = childLineBreak;
          while (
            !lineStart.viewNode?.previousSibling &&
            lineStart.parent?.inline &&
            lineStart.parent.firstPseudo === firstPseudo
          ) {
            lineStart = lineStart.parent;
          }
          if (lineStart.viewNode?.previousSibling) {
            childLineBreak = VtreeImpl.asChildNodeContext(lineStart);
          }
        }
        this.finishBreak(childLineBreak, false, false).then(() => {
          totalLineCount += count;
          this.layoutContext
            .peelOff(childLineBreak, 0)
            .then((resNodeContextParam) => {
              nodeContext = resNodeContextParam;
              firstPseudo = nodeContext.firstPseudo;
              lastCheckPoints = []; // Wipe out line breaks inside pseudoelements
              this.buildViewToNextBlockEdge(nodeContext, lastCheckPoints).then(
                (resNodeContextParam) => {
                  resNodeContext = resNodeContextParam;
                  // The rest of the block has been rebuilt with new view
                  // nodes, so text-spacing etc. must be applied again.
                  // (Issue #2196)
                  if (lastCheckPoints.length > 0) {
                    this.postLayoutBlock(resNodeContext, lastCheckPoints);
                  }
                  loopFrame.continueLoop();
                },
              );
            });
        });
      })
      .then(() => {
        checkPoints.push(...lastCheckPoints);
        if (VIVLIOSTYLE_DEBUG) {
          validateCheckPoints(checkPoints);
        }
        frame.finish(resNodeContext);
      });
    return frame.result();
  }

  /**
   * Leave out a `::first-letter` with `initial-letter`, whose box is not
   * aligned with the first line and would be taken for a line of its own.
   */
  private excludeInitialLetter(
    checkPoints: Vtree.RenderedNodeContext[],
  ): Vtree.RenderedNodeContext[] {
    const rest = checkPoints.filter(
      (checkPoint) => checkPoint.firstPseudo?.count !== 0,
    );
    return rest.length > 0 &&
      rest.length < checkPoints.length &&
      rest[0].viewNode.parentElement?.closest(
        `[${Base.STYLE_KEYS_ATTR}~="--viv-initialLetter"]`,
      )
      ? rest
      : checkPoints;
  }

  private registerLineFootnoteOverflowEdge(edge: number): void {
    if (!isFinite(edge)) {
      return;
    }
    const dir = this.getBoxDir();
    if (
      this.lineFootnoteOverflowEdge == null ||
      dir * edge < dir * this.lineFootnoteOverflowEdge
    ) {
      this.lineFootnoteOverflowEdge = edge;
    }
  }

  private findLineFootnoteOverflowBreak(
    checkPoints: Vtree.RenderedNodeContext[],
  ): Vtree.NodeContext | null {
    if (this.lineFootnoteOverflowEdge == null || checkPoints.length === 0) {
      return null;
    }
    const linePositions = this.findLinePositions(checkPoints);
    const dir = this.getBoxDir();
    const tolerance = 1.5 / (this.clientLayout.pixelRatio || 1);
    // Use the first rendered line whose block-end reaches the footnote call.
    // This avoids forcing a break immediately after the call, which can leave
    // an underfull justified line when the following text still fits.
    const linePosition = linePositions.find(
      (position) =>
        dir * (position - this.lineFootnoteOverflowEdge) >= -tolerance,
    );
    if (linePosition == null) {
      return null;
    }
    return this.findAcceptableBreakInside(checkPoints, linePosition, true);
  }

  isLoneImage(checkPoints: Vtree.RenderedNodeContext[]): boolean {
    if (checkPoints.length != 2 && this.breakPositions.length > 0) {
      return false;
    }
    return (
      checkPoints[0].sourceNode == checkPoints[1].sourceNode &&
      Base.mediaTags[(checkPoints[0].sourceNode as Element).localName]
    );
  }

  getTrailingMarginEdgeAdjustment(
    trailingEdgeContexts: Vtree.NodeContext[],
  ): number {
    // Margins push the computed height, but are not counted as overflow. We
    // need to find the overall collapsed margin from all enclosed blocks.
    let maxPos = 0;
    let minNeg = 0;
    for (let i = trailingEdgeContexts.length - 1; i >= 0; i--) {
      const nodeContext = trailingEdgeContexts[i];
      if (!nodeContext) {
        break;
      }
      if (
        !nodeContext.after ||
        !nodeContext.viewNode ||
        nodeContext.viewNode.nodeType != 1
      ) {
        break;
      }
      const margin = this.getComputedMargin(nodeContext.viewNode as Element);
      const m = this.vertical
        ? this.getBoxDir() * (this.getBoxDir() < 0 ? margin.left : margin.right)
        : margin.bottom;
      if (m > 0) {
        maxPos = Math.max(maxPos, m);
      } else {
        minNeg = Math.min(minNeg, m);
      }
    }
    return maxPos + minNeg;
  }

  /**
   * Layout a single CSS box.
   */
  layoutBreakableBlock(
    nodeContext: Vtree.NodeContext,
  ): Task.Result<Vtree.NodeContext | null> {
    const frame: Task.Frame<Vtree.NodeContext | null> = Task.newFrame(
      "layoutBreakableBlock",
    );
    const checkPoints: Vtree.RenderedNodeContext[] = [];
    this.lineFootnoteOverflowEdge = null;
    this.buildViewToNextBlockEdge(nodeContext, checkPoints).then(
      (resNodeContext) => {
        // at this point a single block was appended to the column
        // flowPosition is either null or
        //  - if !after: contains view for the next block element
        //  - if after: contains view for the enclosing block element
        const checkPointIndex = checkPoints.length - 1;
        if (checkPointIndex < 0) {
          frame.finish(resNodeContext);
          return;
        }

        // Text-spacing etc. must be done before calculating edge. (Issue #898)
        this.postLayoutBlock(resNodeContext, checkPoints);
        this.checkFloatSpacers(checkPoints[0].viewNode);

        let lineCont: Task.Result<Vtree.NodeContext | null>;
        if (nodeContext.firstPseudo) {
          // possibly need to deal with :first-line and friends
          lineCont = this.processLineStyling(
            nodeContext,
            resNodeContext,
            checkPoints,
          );
        } else {
          lineCont = Task.newResult(resNodeContext);
        }
        lineCont.then((resNodeContext) => {
          // Record the height. This must be done after the ::first-line
          // calculation: until then the whole block is laid out with the
          // ::first-line style, which can make it look taller than it is
          // and cause a false overflow.
          let overflown = false;
          let contentOverflown = false;
          const checkPointIndex = checkPoints.length - 1;
          if (checkPointIndex >= 0) {
            // Suppress ancestor block-end padding/border during edge
            // calculation to prevent false overflow from browser column
            // breaking. (Issue #1846)
            const calculateEdge = (position: Vtree.NodeContext | null) =>
              this.withOpenAncestorBlockEndInsetSuppressed(
                resNodeContext ?? nodeContext,
                () =>
                  this.calculateEdge(
                    position,
                    checkPoints,
                    checkPointIndex,
                    checkPoints[checkPointIndex].boxOffset,
                  ),
              );
            let edge = calculateEdge(resNodeContext);
            if (
              !this.isOverflown(edge) &&
              this.canContentExceedBlockSize(resNodeContext)
            ) {
              // The box ends within the page, but the browser may have moved
              // the last lines in it to a later column. (Issue #2703)
              const contentEdge = calculateEdge(null);
              if (
                this.tableCell
                  ? this.isOverflownInTableCell(
                      contentEdge,
                      checkPoints[checkPointIndex],
                    )
                  : LayoutHelper.isEdgeInLaterColumn(contentEdge, this)
              ) {
                edge = contentEdge;
                contentOverflown = true;
              }
            }
            edge = this.getClippedEdge(edge, checkPoints[0].viewNode);
            if (
              !resNodeContext ||
              !LayoutHelper.isOrphan(resNodeContext.viewNode)
            ) {
              const offsets = BreakPosition.calculateOffset(
                resNodeContext,
                this.collectElementsOffset(),
              );
              overflown = this.isOverflown(
                edge + this.getBoxDir() * offsets.minimum,
              );
              if (overflown && this.takeOutEmptyBlockAtEnd(checkPoints[0])) {
                overflown = false;
                edge = this.footnoteEdge;
              } else if (
                this.isOverflown(edge + this.getBoxDir() * offsets.current) &&
                !this.nodeContextOverflowingDueToRepetitiveElements
              ) {
                this.nodeContextOverflowingDueToRepetitiveElements =
                  resNodeContext;
              }
            }
            if (resNodeContext == null) {
              edge += this.getTrailingMarginEdgeAdjustment(checkPoints);
            }
            this.updateMaxReachedAfterEdge(edge);
          }

          const lineFootnoteOverflowBreak =
            this.findLineFootnoteOverflowBreak(checkPoints);
          if (lineFootnoteOverflowBreak) {
            const overflowNodeContext = lineFootnoteOverflowBreak.modify();
            overflowNodeContext.overflow = true;
            overflowNodeContext.pluginProps["lineFootnoteOverflow"] = 1;
            this.breakPositions = [];
            this.saveEdgeBreakPosition(overflowNodeContext, null, true);
            this.lineFootnoteOverflowEdge = null;
            frame.finish(overflowNodeContext);
            return;
          }
          this.lineFootnoteOverflowEdge = null;

          // Not for a line box without a size, e.g. for an anchor between a
          // heading and its text. It stays with the content after it.
          // (Issue #3081)
          if (
            !checkPoints.every(({ viewNode, whitespace }) =>
              viewNode.nodeType === 1
                ? this.isEmptyWithoutSpace(viewNode)
                : VtreeImpl.canIgnore(viewNode, whitespace),
            )
          ) {
            this.saveBoxBreakPosition(checkPoints);
            if (
              overflown &&
              this.tableCell &&
              this.isInTableCellBoxWithinPage(checkPoints[0].viewNode)
            ) {
              this.breakPositions.at(-1).isContentOverflown = true;
            }

            // TODO: how to signal overflow in the last pagargaph???
            if (
              overflown &&
              (contentOverflown || !this.isLoneImage(checkPoints)) &&
              resNodeContext
            ) {
              resNodeContext = resNodeContext.modify();
              resNodeContext.overflow = true;
            }
          }
          frame.finish(resNodeContext);
        });
      },
    );
    return frame.result();
  }

  /**
   * An empty block at the end of the document is past the end of the page if
   * the margin before it does not fit on the page. Take it out of the flow, so
   * that it does not add a blank page. (Issue #2976)
   * @return true if the block is taken out of the flow
   */
  private takeOutEmptyBlockAtEnd(nodeContext: Vtree.NodeContext): boolean {
    const isIgnored = (node: Node, { whitespace }: Vtree.NodeContext) =>
      (node as Element).localName === "script" ||
      VtreeImpl.canIgnore(node, whitespace);
    const isEmptyBlock = (
      nc: Vtree.NodeContext | null,
      emptyChild: Node | null = null,
    ) => {
      if (
        !nc?.parent ||
        nc.inline ||
        nc.shadowContext ||
        nc.nodeShadow ||
        ![...nc.sourceNode.childNodes].every(
          (node) => node === emptyChild || isIgnored(node, nc),
        )
      ) {
        return false;
      }
      const rect = LayoutHelper.getElementClientRectAdjusted(
        this.clientLayout,
        nc.viewNode as Element,
        this.writingMode,
      );
      return this.getBeforeEdge(rect) === this.getAfterEdge(rect);
    };
    if (this.pseudoParent || !isEmptyBlock(nodeContext)) {
      return false;
    }
    for (let nc = nodeContext; nc.parent; nc = nc.parent) {
      // `shadowSibling` is the content after the element, such as `::after`
      if (nc.shadowSibling) {
        return false;
      }
      let node = nc.sourceNode.nextSibling;
      while (node && isIgnored(node, nc.parent)) {
        node = node.nextSibling;
      }
      if (node) {
        return false;
      }
    }
    let emptyBlock = nodeContext;
    while (isEmptyBlock(emptyBlock.parent, emptyBlock.sourceNode)) {
      emptyBlock = emptyBlock.parent;
    }
    Base.setCSSProperty(emptyBlock.viewNode as Element, "position", "absolute");
    return true;
  }

  /**
   * @return true if the node in this table cell is in a box that has a
   *     specified block size and ends within the page, and no box clips it
   *     before the end of the page
   */
  private isInTableCellBoxWithinPage(node: Node): boolean {
    // This disables the browser's column breaking if the browser has moved the
    // cell to a later column, as when the row is measured.
    LayoutHelper.getElementClientRectAdjusted(
      this.clientLayout,
      this.tableCell,
      this.writingMode,
    );
    const offsets = BreakPosition.calculateOffset(
      null,
      this.collectElementsOffset(),
    );
    // A nested table can also be in such a box in the outer cell.
    let pageColumn: Column = this;
    while (pageColumn.pseudoParent) {
      pageColumn = pageColumn.pseudoParent;
    }
    let found = false;
    for (
      let element = node.parentElement;
      element && element !== pageColumn.element;
      element = element.parentElement
    ) {
      const { display, overflow } =
        this.clientLayout.getElementComputedStyle(element);
      const clips = overflow !== "visible" && display !== "inline";
      if (
        !clips &&
        !LayoutHelper.hasSpecifiedBlockSize(element, this.vertical)
      ) {
        continue;
      }
      const rect = LayoutHelper.getElementClientRectAdjusted(
        this.clientLayout,
        element,
        this.writingMode,
      );
      const afterEdge =
        this.getAfterEdge(rect) + this.getBoxDir() * offsets.current;
      if (!this.isOverflown(afterEdge)) {
        if (clips) {
          return false;
        }
        found = true;
      }
    }
    return found;
  }

  /**
   * The lines in a table can be past the end of the page without being in a
   * later column: Firefox does not break tables, and the browser's column
   * breaking is not used for a table that extends beyond the page. Subscripts
   * etc. slightly past the end are ignored. (Issue #2708)
   */
  private isOverflownInTableCell(
    edge: number,
    nodeContext: Vtree.NodeContext,
  ): boolean {
    const offsets = BreakPosition.calculateOffset(
      nodeContext,
      this.collectElementsOffset(),
    );
    const { viewNode } = nodeContext;
    const { fontSize } = this.clientLayout.getElementComputedStyle(
      viewNode.nodeType === 1 ? (viewNode as Element) : viewNode.parentElement,
    );
    const tolerance = this.parseComputedLength(fontSize) / 4;
    return this.isOverflown(
      edge + this.getBoxDir() * (offsets.minimum - tolerance),
    );
  }

  /**
   * @return true if the position is at the end of a box whose block size does
   *     not depend on its content, and the content is visible outside it
   */
  private canContentExceedBlockSize(
    nodeContext: Vtree.NodeContext | null,
  ): boolean {
    if (!nodeContext?.after || nodeContext.inline) {
      return false;
    }
    return LayoutHelper.canContentExceedBlockSize(
      nodeContext.viewNode as HTMLElement,
      this.vertical,
      this.clientLayout,
    );
  }

  postLayoutBlock(
    nodeContext: Vtree.NodeContext | null,
    checkPoints: Vtree.RenderedNodeContext[],
  ) {
    RubyEmphasis.adjustAnnotationsForNodes(checkPoints, this.clientLayout);
    const hooks: Plugin.PostLayoutBlockHook[] = Plugin.getHooksForName(
      Plugin.HOOKS.POST_LAYOUT_BLOCK,
    );
    hooks.forEach((hook) => {
      hook(nodeContext, checkPoints, this);
    });
  }

  findEndOfLine(
    linePosition: number,
    checkPoints: Vtree.RenderedNodeContext[],
    isUpdateMaxReachedAfterEdge: boolean,
  ): {
    nodeContext: Vtree.RenderedNodeContext;
    index: number;
    checkPointIndex: number;
  } {
    if (VIVLIOSTYLE_DEBUG) {
      validateCheckPoints(checkPoints);
    }

    // Workaround for Blink not returning correct fractional values for
    // Range.getClientRects.
    // https://bugs.chromium.org/p/chromium/issues/detail?id=629828
    const effectiveLinePosition = linePosition + this.getBoxDir();

    // find the first character which is out
    let lowCP = 0;
    let low = checkPoints[0].boxOffset;
    let low1 = lowCP;
    let highCP = checkPoints.length - 1;
    let high = checkPoints[highCP].boxOffset;
    let mid: number;
    while (low < high) {
      mid = low + Math.ceil((high - low) / 2);

      // find the node which contains mid index
      low1 = lowCP;
      let high1 = highCP;
      while (low1 < high1) {
        const mid1 = low1 + Math.ceil((high1 - low1) / 2);
        if (checkPoints[mid1].boxOffset > mid) {
          high1 = mid1 - 1;
        } else {
          low1 = mid1;
        }
      }
      const edge = this.calculateEdge(null, checkPoints, low1, mid);
      if (this.getBoxDir() * edge >= this.getBoxDir() * effectiveLinePosition) {
        high = mid - 1;
        while (checkPoints[low1].boxOffset == mid) {
          low1--;
        }
        highCP = low1;
      } else {
        if (isUpdateMaxReachedAfterEdge) {
          this.updateMaxReachedAfterEdge(edge);
        }
        low = mid;
        lowCP = low1;
      }
    }
    return {
      nodeContext: checkPoints[low1],
      index: low,
      checkPointIndex: low1,
    };
  }

  /**
   * @param allowAfterFirstCharacter whether the break can be after the first
   *     character, which is the whole first line, e.g. a preserved newline
   */
  findAcceptableBreakInside(
    checkPoints: Vtree.RenderedNodeContext[],
    edgePosition: number,
    force: boolean,
    allowAfterFirstCharacter = false,
  ): Vtree.NodeContext | null {
    const position = this.findEndOfLine(edgePosition, checkPoints, true);
    const cpNodeContext = position.nodeContext;
    let nodeContext: Vtree.NodeContext = cpNodeContext;

    if (
      !allowAfterFirstCharacter &&
      position.checkPointIndex === 0 &&
      position.index === nodeContext.boxOffset
    ) {
      // Prevent wrong break at beginning of paragraph (Issue #1401, #1406)
      return null;
    }

    const viewNode = cpNodeContext.viewNode;
    // The lines of a ruby base and its annotation cannot be divided between
    // pages or columns: they are separate texts. (Issue #2440)
    const annotatedRuby = LayoutHelper.findAnnotatedRubyNodeContext(
      nodeContext,
      checkPoints,
    );
    if (
      viewNode.nodeType != 1 &&
      viewNode.parentElement?.localName !== "viv-ts-inner" &&
      !annotatedRuby
    ) {
      const textNode = viewNode as Text;
      const textNodeBreaker = this.resolveTextNodeBreaker(nodeContext);
      nodeContext = textNodeBreaker.breakTextNode(
        textNode,
        cpNodeContext,
        position.index,
        checkPoints,
        position.checkPointIndex,
        force,
      );
    } else {
      // Fix for issue #821, #885, #1459
      const p =
        annotatedRuby ??
        LayoutHelper.findAncestorSpecialInlineNodeContext(nodeContext);
      if (p) {
        if (
          this.breakPositions?.[0] instanceof BoxBreakPosition &&
          p.viewNode.contains(this.breakPositions[0].checkPoints[0].viewNode)
        ) {
          // Prevent breaks at beginning of the column
          return null;
        }
        // Prevent breaks inside inline-blocks
        nodeContext = p;

        // Prevent breaks at beginning of paragraph content (Issue #1459)
        while (!nodeContext.after && nodeContext.inline && nodeContext.parent) {
          let node = nodeContext.viewNode?.previousSibling;
          while (
            node &&
            (VtreeImpl.canIgnore(node, nodeContext.parent.whitespace) ||
              LayoutHelper.isOutOfFlow(node))
          ) {
            node = node.previousSibling;
          }
          if (node) {
            break;
          }
          nodeContext = nodeContext.parent;
        }
      } else if (viewNode.nodeType !== 1 && !nodeContext.after) {
        // The text in a text-spacing wrapper, which may be split from a
        // longer text node and have no after check point (see
        // TextSpacingPolyfill.postLayoutBlock()), fits: break after it.
        nodeContext = nodeContext.modify();
        nodeContext.offsetInNode += (viewNode as Text).length;
        nodeContext.breakBefore = null;
      }
    }
    this.clearOverflownViewNodes(nodeContext, false);
    return nodeContext;
  }

  resolveTextNodeBreaker(nodeContext: Vtree.NodeContext): TextNodeBreaker {
    const hooks: Plugin.ResolveTextNodeBreakerHook[] = Plugin.getHooksForName(
      Plugin.HOOKS.RESOLVE_TEXT_NODE_BREAKER,
    );
    return hooks.reduce(
      (prev, hook) => hook(nodeContext) || prev,
      TextNodeBreaker.instance,
    );
  }

  /**
   * Read ranges skipping special elements
   */
  getRangeBoxes(
    start: Element | Text,
    end: Element | Text,
  ): Vtree.ClientRect[] {
    // A saved checkpoint can refer to a view node removed during layout.
    // An end element that contains the start is reached on the way back up.
    const order = start.compareDocumentPosition(end);
    if (
      !start.isConnected ||
      order & Node.DOCUMENT_POSITION_DISCONNECTED ||
      (order & Node.DOCUMENT_POSITION_PRECEDING && !end.contains(start))
    ) {
      return [];
    }
    const arr: Vtree.ClientRect[] = [];
    // The elements' own boxes, collected separately: the merged range
    // measurement this replaces included the border boxes (padding, border) of
    // the elements fully contained in the measured range, because those boxes
    // extend beyond the boxes of their text. They are added after the walk,
    // except for the elements that contain the range boundaries (the first and
    // last measured node): those were only partially contained in the merged
    // range. (Issue #2163)
    const elementBoxes: { element: Element; rects: Vtree.ClientRect[] }[] = [];
    let firstMeasuredNode: Node | null = null;
    let lastMeasuredNode: Node | null = null;
    let wentUp = false;
    let node: Node = start;
    let endNotReached = true;
    while (endNotReached) {
      let next: Node | null = null;
      if (node == end) {
        if (end.nodeType === 1) {
          // If end is an element, continue traversing its children to find
          // the last text node inside it. Finish when end has no child or
          // when came back from its children (wentUp==true).
          endNotReached = !(!end.firstChild || wentUp);
        } else {
          endNotReached = false;
        }
      }
      const element = node.nodeType === 1 ? (node as Element) : null;
      if (!element) {
        // Measure each text node individually so that its rects can be
        // adjusted to the line box (line-height) of the element containing it.
        // (Issue #2163)
        if (node.nodeType === 3 && node.parentNode) {
          this.measureTextNodeBoxes(node as Text, arr);
          firstMeasuredNode ??= node;
          lastMeasuredNode = node;
        } else if (node.parentNode == null) {
          endNotReached = false;
        }
      } else if (wentUp) {
        wentUp = false;
      } else if (
        LayoutHelper.isSpecial(element) ||
        LayoutHelper.isCssOutOfFlow(element) ||
        RubyEmphasis.isStartSideAnnotation(element, this.clientLayout)
      ) {
        // Out-of-flow annotations stay in inline traversal (#2162), but their
        // boxes must not participate in line grouping or page-break fitting.
        // An annotation before its base in the block direction is not a line
        // either, and does not change the end of the line. (Issue #2440)
        if (node.contains(end)) {
          endNotReached = false;
        }
      } else if (
        !element.firstChild ||
        LayoutHelper.isMediaElement(element) ||
        /^r(uby|[bt]c?)$/.test(element.localName) ||
        LayoutHelper.isSpecialInlineDisplay(
          this.clientLayout.getElementComputedStyle(element).display,
        )
      ) {
        // img, ruby, inline-block, etc.
        if (
          (element.localName === "ruby" ||
            (this.clientLayout.getElementComputedStyle(element).display ===
              "ruby" &&
              element.querySelector("[data-viv-ruby-end]"))) &&
          element.firstChild
        ) {
          // Fix for issue #985
          node = element.firstChild;
        }
        if (node.nodeType === 3) {
          this.measureTextNodeBoxes(node as Text, arr);
        } else {
          this.measureBoxesOfNode(node, arr);
        }
        firstMeasuredNode ??= node;
        lastMeasuredNode = node;
        if (node.contains(end)) {
          endNotReached = false;
        }
      } else {
        if (node !== start && node !== end) {
          // Measure only the element's own boxes: the rects of its contents
          // are the boxes of the descendant text nodes, which are measured
          // (and adjusted to the line box) above, and appending them here
          // again would reintroduce the unadjusted glyph boxes. (Issue #2163)
          const rects = this.clientLayout.getElementClientRects(element);
          // Adjust the rects' positions for column breaking, like the other
          // measured boxes, so that the synthetic column offsets of the
          // browser's multi-column layout are normalized. (Issue #2163)
          LayoutHelper.adjustRectsForColumnBreaking(rects, this.writingMode);
          LayoutHelper.adjustInlineRectsForLineHeight(
            rects,
            element,
            this.clientLayout,
            this.writingMode,
          );
          elementBoxes.push({ element, rects });
        }
        next = node.firstChild;
      }
      if (!next) {
        next = node.nextSibling;
        if (!next) {
          wentUp = true;
          next = node.parentNode;
        }
      }
      node = next;
    }
    for (const { element, rects } of elementBoxes) {
      if (
        (firstMeasuredNode && element.contains(firstMeasuredNode)) ||
        (lastMeasuredNode && element.contains(lastMeasuredNode))
      ) {
        continue;
      }
      for (let i = 0; i < rects.length; i++) {
        arr.push(rects[i]);
      }
    }
    return arr;
  }

  /**
   * Measure the client rects of a text node, adjusting their block-direction
   * size to the line box (line-height) of the element containing the text.
   * (Issue #2163)
   */
  private measureTextNodeBoxes(text: Text, arr: Vtree.ClientRect[]): void {
    if (!text.length) {
      return;
    }
    const boxes = RangeClientRects.getLayoutClientRectsBetween(
      this.clientLayout,
      RangeClientRects.at(text, 0),
      RangeClientRects.at(text, text.length),
    );

    // Adjust boxes' positions for column breaking
    LayoutHelper.adjustRectsForColumnBreaking(boxes, this.writingMode);

    // Measure the line box instead of the glyph box. (Issue #2163)
    LayoutHelper.adjustTextRectsForLineHeight(
      boxes,
      text.parentElement,
      this.clientLayout,
      this.vertical,
    );
    for (let i = 0; i < boxes.length; i++) {
      arr.push(boxes[i]);
    }
  }

  /**
   * Measure the client rects of an element box (a replaced element, an
   * inline-block, `<br>`, an empty inline element, etc.). BR range rects are
   * adjusted like those of text, so that they do not overlap the next line
   * (Issue #2818); calculateEdge measures their ends separately with a marker.
   */
  private measureBoxesOfNode(node: Node, arr: Vtree.ClientRect[]): void {
    const boxes = RangeClientRects.getLayoutClientRectsBetween(
      this.clientLayout,
      RangeClientRects.before(node),
      RangeClientRects.after(node),
    );

    // Adjust boxes' positions for column breaking
    LayoutHelper.adjustRectsForColumnBreaking(boxes, this.writingMode);

    if (node.nodeType === 1 && (node as Element).localName === "br") {
      LayoutHelper.adjustTextRectsForLineHeight(
        boxes,
        node.parentElement,
        this.clientLayout,
        this.vertical,
      );
    } else if (node.nodeType === 1) {
      LayoutHelper.adjustInlineRectsForLineHeight(
        boxes,
        node as Element,
        this.clientLayout,
        this.writingMode,
      );
      if (Base.browserType === "webkit") {
        RubyEmphasis.includeRubyBaseInLineRects(
          boxes,
          node as Element,
          this.clientLayout,
          this.writingMode,
        );
      }
    }

    for (let i = 0; i < boxes.length; i++) {
      arr.push(boxes[i]);
    }
  }

  /**
   * Give block's initial and final nodes, find positions of the line bottoms.
   * This is, of course, somewhat hacky implementation.
   * @return position of line breaks
   */
  findLinePositions(checkPoints: Vtree.RenderedNodeContext[]): number[] {
    let start = checkPoints[0].viewNode;
    const end = checkPoints.at(-1).viewNode;
    // If the first line starts with text in an inline-block etc., the line is
    // as tall as that box. (Issue #3059)
    const box = LayoutHelper.findOutermostSpecialInlineNodeContext(
      checkPoints[0],
    );
    if (
      box &&
      Display.normalizeDisplay(box.display) !== "ruby" &&
      !box.viewNode.contains(end)
    ) {
      start = box.viewNode;
    }
    return this.findLinePositionsInRange(start, end);
  }

  /**
   * Returns the after-edge positions of the lines that the content from
   * `start` to `end` (inclusive, in document order) is laid out on.
   */
  findLinePositionsInRange(
    start: Element | Text,
    end: Element | Text,
  ): number[] {
    const LOW_OVERLAP = 0.2;
    const MID_OVERLAP = 0.6;
    const positions: number[] = [];
    const boxes = this.getRangeBoxes(start, end);
    boxes.sort(
      (a, b) =>
        this.getBoxDir() * (this.getBeforeEdge(a) - this.getBeforeEdge(b)),
    );
    let lineBefore = 0;
    let lineAfter = 0;
    let lineEnd = 0;
    let lineLength = 0;
    // Block extent of the line box, reported as the line's position. Unlike
    // `lineBefore`/`lineAfter`, it includes the boxes of line break markers
    // (e.g. `<br>`), whose block extent is the line box of the line it ends.
    let lineBoxAfter = 0;
    let i = 0;
    const dir = this.getBoxDir();
    while (true) {
      if (i < boxes.length) {
        const box = boxes[i];
        let overlap = 1;
        if (lineLength > 0) {
          const boxSize = Math.max(this.getBoxSize(box), 1);
          if (dir * this.getBeforeEdge(box) < dir * lineBefore) {
            overlap = (dir * (this.getAfterEdge(box) - lineBefore)) / boxSize;
          } else if (dir * this.getAfterEdge(box) > dir * lineAfter) {
            overlap = (dir * (lineAfter - this.getBeforeEdge(box))) / boxSize;
          } else {
            overlap = 1;
          }
        }
        if (
          lineLength == 0 ||
          overlap >= MID_OVERLAP ||
          (overlap >= LOW_OVERLAP &&
            (this.getInlineDir() * (this.getStartEdge(box) - lineEnd) >= -1 ||
              this.isBesideSmallerBox(box, boxes.slice(i - lineLength, i))))
        ) {
          lineEnd = this.getEndEdge(box);
          // A box without inline extent (e.g. `<br>`) does not contain any
          // content: its block extent is the line box of the line it ends, so
          // it extends the reported line box, but it must not extend the line
          // extent used above. Browsers can report such a box with a position
          // that straddles the boundary between two lines (e.g. in content
          // fragmented into columns); extending the line extent with it would
          // make the following lines merge into this line, losing line
          // positions and disturbing the page/column break decisions.
          // (Issue #2163)
          const isLineBreakMarker =
            lineLength > 0 &&
            this.getInlineSize(box) === 0 &&
            this.getBoxSize(box) > 0;
          lineBoxAfter =
            lineLength === 0
              ? this.getAfterEdge(box)
              : dir *
                Math.max(dir * lineBoxAfter, dir * this.getAfterEdge(box));
          if (!isLineBreakMarker) {
            lineBefore =
              lineLength === 0
                ? this.getBeforeEdge(box)
                : dir *
                  Math.min(dir * lineBefore, dir * this.getBeforeEdge(box));
            lineAfter =
              lineLength === 0
                ? this.getAfterEdge(box)
                : dir * Math.max(dir * lineAfter, dir * this.getAfterEdge(box));
          }
          lineLength++;
          i++;
          continue;
        }
      }

      // Add line
      if (lineLength > 0) {
        positions.push(lineBoxAfter);
        lineLength = 0;
      }
      if (i >= boxes.length) {
        break;
      }
    }
    positions.sort(Base.numberCompare);
    if (this.getBoxDir() < 0) {
      positions.reverse();
    }
    return positions;
  }

  /**
   * Whether the box is directly beside a smaller box of the line and overlaps
   * it in the block direction, e.g. the text beside a superscript, which begins
   * above the text. Line break markers have no inline size.
   */
  private isBesideSmallerBox(
    box: Vtree.ClientRect,
    lineBoxes: Vtree.ClientRect[],
  ): boolean {
    return lineBoxes.some(
      (other) =>
        this.getInlineSize(other) > 0 &&
        this.getBoxSize(other) < this.getBoxSize(box) &&
        this.getBoxDir() *
          (this.getAfterEdge(other) - this.getBeforeEdge(box)) >
          0 &&
        (Math.abs(this.getEndEdge(box) - this.getStartEdge(other)) <= 1 ||
          Math.abs(this.getStartEdge(box) - this.getEndEdge(other)) <= 1),
    );
  }

  calculateClonedPaddingBorder(nodeContext: Vtree.NodeContext): number {
    let clonedPaddingBorder = 0;
    for (let nc: Vtree.NodeContext | null = nodeContext; nc; nc = nc.parent) {
      if (
        !nc.inline &&
        Break.isCloneBoxDecorationBreak(nc.viewNode as Element)
      ) {
        const paddingBorders = this.getComputedPaddingBorder(
          nc.viewNode as Element,
        );
        const dir = CssLogicalUtil.isBlockReversed(nc.writingMode) ? -1 : 1;
        clonedPaddingBorder += nc.vertical
          ? dir * (dir < 0 ? paddingBorders.left : paddingBorders.right)
          : paddingBorders.bottom;
        if (nc.display === "table") {
          clonedPaddingBorder +=
            (CssLogicalUtil.isBlockReversed(nc.writingMode) ? -1 : 1) *
            nc.blockBorderSpacing;
        }
      }
    }
    return clonedPaddingBorder;
  }

  private getOffsetByRepetitiveElements(
    bp?: BreakPosition.BreakPosition,
  ): number {
    let offset: { current: number; minimum: number };
    if (bp) {
      offset = bp.calculateOffset(this);
    } else {
      offset = BreakPosition.calculateOffset(
        null,
        this.collectElementsOffset(),
      );
    }
    return offset.current;
  }

  /**
   * Returns if the block is in several columns of a non-root multi-column
   * element in the current column of the browser's column breaking.
   */
  private isBlockInSeveralColumnsOfMultiColumn(block: Vtree.NodeContext) {
    const element = block.viewNode;
    if (
      element?.nodeType !== 1 ||
      !LayoutHelper.findAncestorNonRootMultiColumn(element)
    ) {
      return false;
    }
    const rects = this.clientLayout
      .getElementClientRects(element as Element)
      .filter(
        (rect) =>
          LayoutHelper.checkIfBeyondColumnBreaks(rect, this.writingMode) === 0,
      );
    return rects.length > 1;
  }

  findBoxBreakPosition(
    bp: BoxBreakPosition,
    force: boolean,
  ): Vtree.NodeContext | null {
    // A footnote retry can remove some of the views saved for this break.
    // Keep the remaining checkpoints so that their lines can still be fitted.
    let checkPoints = bp.checkPoints;
    if (
      !this.element.contains(checkPoints[0].viewNode) ||
      !this.element.contains(checkPoints.at(-1).viewNode)
    ) {
      checkPoints = checkPoints.filter(({ viewNode }) =>
        this.element.contains(viewNode),
      );
      if (checkPoints.length === 0) {
        return null;
      }
    }

    // Workaround for issue #816 (Text with ruby overflowed at column/page break)
    const parentNode = this.element.parentNode;
    const nextSibling = this.element.nextSibling;
    parentNode.removeChild(this.element);
    parentNode.insertBefore(this.element, nextSibling);

    let block: Vtree.NodeContext = checkPoints[0];
    while (block.parent && block.inline) {
      block = block.parent;
    }
    const specifiedWidows = block.inheritedProps["widows"] as
      number | undefined;
    const specifiedOrphans = block.inheritedProps["orphans"] as
      number | undefined;
    let widows = Math.max(specifiedWidows || 2, 1);
    let orphans = Math.max(specifiedOrphans || 2, 1);
    if (force && (!this.isFootnote || this.forceFootnote)) {
      // Last resort. Keep enforcing widows/orphans in footnote bodies that
      // can be deferred.
      widows = orphans = 1;
    } else if (
      // WebKit can clip lines in nested multicol fragments. Keep the normal
      // break search when the document specifies a line constraint (#1821).
      (Base.browserType !== "webkit" ||
        (specifiedWidows === undefined && specifiedOrphans === undefined)) &&
      this.isBlockInSeveralColumnsOfMultiColumn(block)
    ) {
      // Lines from different columns can have the same block position.
      // Applying widows to that line count can move the break to an earlier
      // column even when more lines fit (#2331).
      widows = 1;
      // Firefox does not enforce orphans in the native column layout. Keep
      // the minimum so a short fragment is not started below a page float.
      if (CSS.supports("orphans", "2")) {
        orphans = 1;
      }
    }

    // In case of box-decoration-break: clone, width (or height in vertical
    // writing mode) of cloned paddings and borders should be taken into
    // account.
    const clonedPaddingBorder = this.calculateClonedPaddingBorder(block);

    // Select the first overflowing line break position
    const linePositions = this.findLinePositions(checkPoints);
    let edge = this.footnoteEdge - clonedPaddingBorder;
    const dir = this.getBoxDir();
    const repetitiveElementsOffset = this.getOffsetByRepetitiveElements(bp);
    edge -= dir * repetitiveElementsOffset;

    // If an "overflowing" checkpoint (e.g. not allowed by LayoutConstraint)
    // exists before the edge, a line containing the checkpoint should be
    // deferred to the next column.
    const firstOverflowing =
      this.findFirstOverflowingEdgeAndCheckPoint(checkPoints);
    if (isNaN(firstOverflowing.edge)) {
      firstOverflowing.edge = dir * Infinity;
    }
    let lineIndex = Base.binarySearch(linePositions.length, (i) => {
      const p = linePositions[i];
      return this.getBoxDir() < 0
        ? p < edge || p <= firstOverflowing.edge
        : p > edge || p >= firstOverflowing.edge;
    });

    // If no break point is found due to the "overflowing" checkpoint,
    // give up deferring a line containing the checkpoint and try to cut the
    // line just before it.
    const forceCutBeforeOverflowing = lineIndex <= 0;
    if (forceCutBeforeOverflowing) {
      const checkpoint = firstOverflowing.checkPoint;
      if (
        checkpoint &&
        this.getLineFootnoteConstraints().some(
          (constraint) => !constraint.allowLayout(checkpoint),
        )
      ) {
        // A footnote call on the first line must move with the whole line.
        // Let the break search use a position before this block.
        return null;
      }
      lineIndex = Base.binarySearch(
        linePositions.length,
        (i) => this.getBoxDir() * linePositions[i] > this.getBoxDir() * edge,
      );
    }

    // Workaround for the case of block child after text in parent block
    // (Issue #1036)
    let lastNode = checkPoints.at(-1).viewNode;
    lastNode = LayoutHelper.textSpacingWrapperOf(lastNode) ?? lastNode;
    // Skip position: absolute or fixed elements: inline content after them
    // continues the last line, so they are not a block child that ends it.
    // (Issue #2285)
    let nextNode = lastNode.nextSibling;
    let skippedPositioned = false;
    while (
      LayoutHelper.isPositionedOutOfFlow(nextNode) ||
      (nextNode?.nodeType === 3 &&
        VtreeImpl.canIgnore(nextNode, checkPoints.at(-1).whitespace))
    ) {
      skippedPositioned ||= nextNode.nodeType === 1;
      nextNode = nextNode.nextSibling;
    }
    // The last line does not end at floats in the middle of it. A float that
    // does not fit on the next page either is not worth moving the line.
    // (Issue #2743)
    let float: Element | null = bp.floatInLastLine;
    while (LayoutHelper.isCssFloat(float) && !this.isTallerThanColumn(float)) {
      float = float.nextElementSibling;
    }
    const lastLineContinues =
      bp.floatInLastLine && !LayoutHelper.isCssFloat(float);
    const blockChildAfter = lastLineContinues
      ? false
      : skippedPositioned
        ? nextNode?.nodeType === 1 &&
          !Display.isInlineLevel(
            this.clientLayout.getElementComputedStyle(nextNode as Element)
              ?.display,
          )
        : !!lastNode.nextSibling;
    if (
      (lineIndex === linePositions.length && blockChildAfter) ||
      (lineIndex >= linePositions.length - 1 &&
        lastNode.parentElement?.querySelector(".MJXc-display")) // for MathJax
    ) {
      // Prevent unnecessary page break before the last line
      // when a block box (may be generated by MathJax) exists
      // just after the text or inline box.
      // Use a special value widows=0 to allow breaking after the last line.
      // Keep orphans at the minimum valid constraint (1), otherwise
      // lineIndex < orphans may wrongly reject this break (Issue #1709).
      widows = 0;
      orphans = 1;
    }

    // First edge after the one that both fits and satisfies widows constraint.
    lineIndex = Math.min(linePositions.length - widows, lineIndex);
    if (lineIndex < orphans) {
      // Not enough lines to satisfy orphans constraint, cannot break here.
      return null;
    }
    edge = linePositions[lineIndex - 1];
    let nodeContext: Vtree.NodeContext | null;
    if (forceCutBeforeOverflowing) {
      nodeContext = firstOverflowing.checkPoint;
    } else {
      nodeContext = this.findAcceptableBreakInside(checkPoints, edge, force);
    }
    if (nodeContext) {
      // When line-height is small, the edge calculated above (using Range)
      // can be larger than the edge of the block container containing the text.
      // We update the edge by measuring the block edge.
      const blockEdge = this.getAfterEdgeOfBlockContainer(nodeContext);
      if (!isNaN(blockEdge) && dir * (edge - blockEdge) > 0) {
        edge = blockEdge;
      }
      this.computedBlockSize =
        dir * (edge - this.beforeEdge) + repetitiveElementsOffset;
      // Store line stride for column balancing half-leading correction.
      // Use the stride around the actual break line instead of always
      // assuming the first two lines have the representative stride.
      if (linePositions.length >= 2) {
        const strideIndex = Math.max(
          1,
          Math.min(lineIndex - 1, linePositions.length - 1),
        );
        this.lastLineStride = Math.abs(
          linePositions[strideIndex] - linePositions[strideIndex - 1],
        );
      }
    }
    return nodeContext;
  }

  getAfterEdgeOfBlockContainer(nodeContext: Vtree.NodeContext): number {
    let blockParent: Vtree.NodeContext | null = nodeContext;
    do {
      blockParent = blockParent.parent;
    } while (blockParent && blockParent.inline);
    if (blockParent) {
      blockParent = blockParent.copy().modify();
      blockParent.after = true;
      return LayoutHelper.calculateEdge(
        blockParent,
        this.clientLayout,
        0,
        this.writingMode,
      );
    } else {
      return NaN;
    }
  }

  findFirstOverflowingEdgeAndCheckPoint(
    checkPoints: Vtree.RenderedNodeContext[],
  ): {
    edge: number;
    checkPoint: Vtree.RenderedNodeContext | null;
  } {
    const index = checkPoints.findIndex((cp) => cp.overflow);
    if (index < 0) {
      return { edge: NaN, checkPoint: null };
    }
    const cp = checkPoints[index];
    return {
      edge: this.calculateEdge(null, checkPoints, index, cp.boxOffset),
      checkPoint: cp,
    };
  }

  findEdgeBreakPosition(
    bp: BreakPosition.EdgeBreakPosition,
  ): Vtree.NodeContext {
    this.computedBlockSize =
      bp.computedBlockSize + this.getOffsetByRepetitiveElements(bp);
    return bp.position;
  }

  /**
   * Finalize a line break.
   * @return holing true
   */
  finishBreak(
    nodeContext: Vtree.NodeContext,
    forceRemoveSelf: boolean,
    endOfColumn: boolean,
  ): Task.Result<boolean> {
    const layoutProcessor = new LayoutProcessor.LayoutProcessorResolver().find(
      nodeContext.formattingContext,
    );
    let result = layoutProcessor.finishBreak(
      this,
      nodeContext,
      forceRemoveSelf,
      endOfColumn,
    );
    if (!result) {
      result = LayoutProcessor.blockLayoutProcessor.finishBreak(
        this,
        nodeContext,
        forceRemoveSelf,
        endOfColumn,
      );
    }
    return result;
  }

  /**
   * When the overflowing content is inside an atomic inline (e.g., an
   * inline-block), a break must not fall inside that box. Break just before
   * the line that holds the box instead: before the first atomic inline laid
   * out on that line, or before their block when that is its first line
   * (as in `findAcceptableBreakInside()`, Issue #1459).
   * Returns null when that line starts with other content or nothing
   * precedes it in this column, so the usual break search applies.
   * Also returns the penalty of that break, to compare it with the saved
   * break positions. This has no side effects; the caller clears the
   * overflown view nodes.
   */
  private findBreakBeforeOverflowingAtomicInline(
    overflownNodeContext: Vtree.NodeContext,
  ): { nodeContext: Vtree.NodeContext; penalty: number } | null {
    const atomicInline =
      LayoutHelper.findOutermostSpecialInlineNodeContext(overflownNodeContext);
    if (!atomicInline) {
      return null;
    }
    const lastRectOf = (node: Node): Vtree.ClientRect | null => {
      let rects: Vtree.ClientRect[];
      if (node.nodeType === 1) {
        rects = this.clientLayout.getElementClientRects(node as Element);
      } else {
        const range = node.ownerDocument.createRange();
        range.selectNodeContents(node);
        rects = this.clientLayout.getRangeClientRects(range);
      }
      return rects.length ? rects[rects.length - 1] : null;
    };
    const lineRect = lastRectOf(atomicInline.viewNode);
    if (!lineRect) {
      return null;
    }
    const isOnSameLine = (node: Node): boolean => {
      const rect = lastRectOf(node);
      if (
        !rect ||
        LayoutHelper.checkIfBeyondColumnBreaks(rect, this.writingMode) !==
          LayoutHelper.checkIfBeyondColumnBreaks(lineRect, this.writingMode)
      ) {
        return false;
      }
      return this.vertical
        ? rect.left < lineRect.right && lineRect.left < rect.right
        : rect.top < lineRect.bottom && lineRect.top < rect.bottom;
    };
    const previousContent = (nc: Vtree.NodeContext): Node | null => {
      let node = nc.viewNode?.previousSibling;
      while (
        node &&
        (VtreeImpl.canIgnore(node, nc.parent?.whitespace) ||
          LayoutHelper.isOutOfFlow(node))
      ) {
        node = node.previousSibling;
      }
      return node ?? null;
    };

    // The atomic inlines laid out so far on the same line, from the saved
    // break positions inside them.
    let nodeContext: Vtree.NodeContext = atomicInline;
    for (const bp of this.breakPositions) {
      const position =
        bp instanceof BreakPosition.EdgeBreakPosition
          ? bp.position
          : bp instanceof BoxBreakPosition
            ? bp.checkPoints[0]
            : null;
      const other =
        position &&
        LayoutHelper.findOutermostSpecialInlineNodeContext(position);
      if (
        other &&
        other.viewNode !== atomicInline.viewNode &&
        other.viewNode.parentNode === atomicInline.viewNode.parentNode &&
        isOnSameLine(other.viewNode)
      ) {
        nodeContext = other;
        break;
      }
    }
    while (
      nodeContext.inline &&
      nodeContext.parent &&
      !previousContent(nodeContext)
    ) {
      nodeContext = nodeContext.parent;
    }
    const previous = previousContent(nodeContext);
    if (previous && isOnSameLine(previous)) {
      // The line starts with other content, e.g. text before an inline
      // wrapper of the box.
      return null;
    }
    for (let nc: Vtree.NodeContext | null = nodeContext; ; nc = nc.parent) {
      if (!nc) {
        // Nothing precedes the line in this column.
        return null;
      }
      if (previousContent(nc)) {
        break;
      }
    }

    // Penalty of the break, as in EdgeBreakPosition.getMinBreakPenalty(): a
    // break before the block also has the avoid value at its edge (e.g.
    // `break-after: avoid` on a preceding heading), from the saved edge.
    let penalty = nodeContext.parent?.breakPenalty ?? 0;
    if (!nodeContext.inline) {
      const edge = this.breakPositions.find(
        (bp): bp is BreakPosition.EdgeBreakPosition =>
          bp instanceof BreakPosition.EdgeBreakPosition &&
          (bp.position.after
            ? bp.position.viewNode === previous
            : bp.position.viewNode === nodeContext.viewNode),
      );
      if (edge && Break.isAvoidBreakValue(edge.breakOnEdge)) {
        penalty++;
      }
    } else {
      // A break between lines of a block must leave at least `orphans` lines
      // before it, as in findBoxBreakPosition(); otherwise it is a forced
      // break, which footnotes never allow. (`widows` cannot be checked here:
      // the content after the overflowing box is not laid out yet.)
      let block: Vtree.NodeContext | null = nodeContext.parent;
      while (block?.inline) {
        block = block.parent;
      }
      const firstNode = block?.viewNode?.firstChild;
      if (block && previous && firstNode) {
        const orphans = Math.max(
          Number(block.inheritedProps["orphans"]) || 2,
          1,
        );
        const linesBefore = this.findLinePositionsInRange(
          firstNode as Element | Text,
          previous as Element | Text,
        ).length;
        if (linesBefore < orphans) {
          if (this.isFootnote && !this.forceFootnote) {
            return null;
          }
          penalty++;
        }
      }
    }
    if (nodeContext.after) {
      // A saved after-edge of the box itself (e.g. for SVG): break before it,
      // without changing the saved break position.
      nodeContext = nodeContext.copy().modify();
      nodeContext.after = false;
    }
    return { nodeContext, penalty };
  }

  /**
   * Find a break in a box that the browser has moved to its next column as a
   * whole, because of `break-inside: avoid`, `orphans` or `widows`. It does so
   * if anything comes before the box, e.g. the footnote separator, or an empty
   * box before the margin of the box. (Issue #2735, #2945)
   */
  private findBreakInMovedBox(
    breakPositions: Layout.BreakPosition[],
  ): BreakPositionAndNodeContext | null {
    if (this.pseudoParent || (this.isFootnote && !this.forceFootnote)) {
      return null;
    }
    for (const bp of breakPositions) {
      const isEdge = bp instanceof BreakPosition.EdgeBreakPosition;
      if (
        !(isEdge || bp instanceof BoxBreakPosition) ||
        this.isBreakBesideCssFloat(bp)
      ) {
        continue;
      }
      let block = isEdge ? bp.position.parent : bp.checkPoints[0];
      while (block?.parent && block.inline) {
        block = block.parent;
      }
      for (; block; block = block.parent) {
        const elem = block.viewNode as Element;
        Base.setCSSProperty(elem, "break-inside", "auto");
        Base.setCSSProperty(elem, "orphans", "1");
        Base.setCSSProperty(elem, "widows", "1");
      }
      let nodeContext: Vtree.NodeContext | null;
      if (isEdge) {
        this.resetEdge(bp);
        nodeContext = bp.findAcceptableBreak(this, Number.MAX_VALUE);
        if (bp.overflows) {
          continue;
        }
      } else {
        nodeContext = this.findBoxBreakPosition(bp, true);
        bp.breakNodeContext = nodeContext;
      }
      if (nodeContext) {
        return { breakPosition: bp, nodeContext };
      }
    }
    return null;
  }

  /** Have the edge measured again, after boxes were moved by the browser. */
  private resetEdge(bp: BreakPosition.EdgeBreakPosition): void {
    bp.isEdgeUpdated = false;
    // It can include the distance to the column where the boxes were.
    bp.computedBlockSize = Math.min(
      bp.computedBlockSize,
      this.getBoxDir() * (this.footnoteEdge - this.beforeEdge),
    );
  }

  /**
   * Remove `break-before: avoid` and `break-after: avoid` from the view. The
   * browser has moved the boxes that they join to its next column as a whole
   * if they do not fit in the column, so that there is no break position in
   * the column. (Issue #3022)
   * @returns whether any were removed
   */
  private separateMovedBoxes(): boolean {
    if (this.pseudoParent || (this.isFootnote && !this.forceFootnote)) {
      return false;
    }
    let removed = false;
    // not in table cells and multi-column elements, which have their own columns
    for (const element of this.element.querySelectorAll<HTMLElement>(
      "[style*='avoid']:not([style*='table-cell'] *)",
    )) {
      if (LayoutHelper.findAncestorNonRootMultiColumn(element.parentElement)) {
        continue;
      }
      const { style } = element;
      for (const name of ["breakBefore", "breakAfter"] as const) {
        if (Break.isAvoidBreakValue(style[name])) {
          style[name] = "";
          removed = true;
        }
      }
    }
    for (const bp of this.breakPositions) {
      if (bp instanceof BreakPosition.EdgeBreakPosition) {
        this.resetEdge(bp);
      }
    }
    return removed;
  }

  /**
   * @param maxPenalty only break positions with up to this penalty are used.
   */
  findAcceptableBreakPosition(
    maxPenalty: number = Number.MAX_VALUE,
  ): BreakPositionAndNodeContext | null {
    let found: BreakPositionAndNodeContext | null = null;
    let penalty = 0;
    let nextPenalty = 0;
    let first = 0;
    do {
      penalty = nextPenalty;
      if (penalty > maxPenalty) {
        break;
      }
      nextPenalty = Number.MAX_VALUE;
      for (let i = this.breakPositions.length - 1; i >= first && !found; --i) {
        const bp = this.breakPositions[i];
        // Skip breaks before findAcceptableBreak(), which sets
        // computedBlockSize for the break.
        if (this.isBreakBesideCssFloat(bp)) {
          continue;
        }
        if (this.isBreakAfterEmptyElements(bp)) {
          // So are the breaks before it.
          first = i + 1;
          break;
        }
        const nodeContext = bp.findAcceptableBreak(this, penalty);
        if (nodeContext) {
          found = { breakPosition: bp, nodeContext };
        }
        const minPenalty = bp.getMinBreakPenalty();
        if (minPenalty > penalty) {
          nextPenalty = Math.min(nextPenalty, minPenalty);
        }
      }
    } while (
      // Don't need to find a non-optimal break position if
      // forceNonfitting=false
      nextPenalty > penalty &&
      !found &&
      this.forceNonfitting
    );
    if (
      this.forceNonfitting &&
      maxPenalty === Number.MAX_VALUE &&
      (!found ||
        // The content before the break does not fit in the column.
        (found.breakPosition instanceof BreakPosition.EdgeBreakPosition &&
          found.breakPosition.overflowIfRepetitiveElementsDropped))
    ) {
      return (
        this.findBreakInMovedBox(this.breakPositions.slice(first).reverse()) ??
        (this.separateMovedBoxes() ? this.findAcceptableBreakPosition() : found)
      );
    }
    return found;
  }

  /**
   * Whether the first content of the column is out of the column because of a
   * block-start margin that an unforced break before it would truncate.
   * (Issue #2688)
   */
  private isPushedOutByStartMargin(nodeContext: Vtree.NodeContext): boolean {
    if (this.pseudoParent || this instanceof PageFloatArea) {
      return false;
    }
    const blockSize = this.getBoxDir() * (this.footnoteEdge - this.beforeEdge);
    let largeMargin = 0;
    let negativeMargin = 0;
    let truncatable = false;
    for (let nc = nodeContext; nc; nc = nc.parent) {
      if (nc.viewNode?.nodeType === 1) {
        const margin = this.getComputedMargin(nc.viewNode as Element);
        const start = !this.vertical
          ? margin.top
          : this.getBoxDir() < 0
            ? margin.right
            : margin.left;
        negativeMargin = Math.min(negativeMargin, start);
        if (start >= blockSize && start > largeMargin) {
          largeMargin = start;
          // The block-start margin of a box with another writing mode is on
          // another side.
          truncatable =
            nc.startMarginTruncatable && nc.vertical === this.vertical;
        }
      }
    }
    // The content can start within the column if the margin collapses with a
    // negative one.
    return truncatable && largeMargin + negativeMargin >= blockSize;
  }

  /** For the footnotes that must not be on this page */
  private getLineFootnoteConstraints(): LineFootnotePolicyLayoutConstraint[] {
    return this.layoutConstraint instanceof AllLayoutConstraint
      ? this.layoutConstraint.constraints.filter(
          (constraint) =>
            constraint instanceof LineFootnotePolicyLayoutConstraint,
        )
      : [];
  }

  doFinishBreak(
    nodeContext: Vtree.NodeContext | null,
    overflownNodeContext: Vtree.NodeContext | null,
    initialNodeContext: Vtree.NodeContext | null,
    initialComputedBlockSize: number,
  ): Task.Result<Vtree.NodeContext | null> {
    if (
      this.pageFloatLayoutContext.isInvalidated() ||
      this.pageBreakType ||
      !overflownNodeContext
    ) {
      return Task.newResult(nodeContext);
    }
    const frame: Task.Frame<Vtree.NodeContext | null> =
      Task.newFrame("doFinishBreak");
    let forceRemoveSelf = false;
    if (!nodeContext) {
      // A footnote that must not be on this page, and whose call comes first.
      // The line of the call goes to the next page, even if this column is
      // empty then. (Issue #2957)
      const [constraint] = this.getLineFootnoteConstraints().sort(
        (a, b) => a.footnote.getOrder() - b.footnote.getOrder(),
      );
      if (constraint && this.forceNonfitting && !this.isNonFirstColumn) {
        // Nothing comes before the line on this page, so moving it would not
        // help.
        constraint.release();
        frame.finish(null);
        return frame.result();
      }
      // Last resort
      if (
        this.forceNonfitting &&
        !constraint &&
        (!this.isFootnote || this.forceFootnote) &&
        !(this.pushedOutByStartMargin =
          this.isPushedOutByStartMargin(overflownNodeContext))
      ) {
        Logging.logger.warn("Could not find any page breaks?!!");
        this.skipTailEdges(overflownNodeContext).then((nodeContext) => {
          if (nodeContext) {
            nodeContext = nodeContext.modify();
            nodeContext.overflow = false;
            this.finishBreak(nodeContext, forceRemoveSelf, true).then(() => {
              frame.finish(nodeContext);
            });
          } else {
            frame.finish(nodeContext);
          }
        });
        return frame.result();
      } else {
        nodeContext = initialNodeContext;
        forceRemoveSelf = true;
        this.computedBlockSize = initialComputedBlockSize;
      }
    }
    this.finishBreak(nodeContext, forceRemoveSelf, true).then(() => {
      frame.finish(nodeContext);
    });
    return frame.result();
  }

  /**
   * Whether the content starts a line right after out-of-flow elements:
   * going back from it through its preceding siblings and its inline
   * ancestors, only ignorable and out-of-flow nodes come before a preceding
   * block-level box (and they include a CSS float, or an absolutely
   * positioned element and no running element), or, if they include a CSS
   * float, before the start of the block container or a line break. Inline
   * boxes that add nothing to the line (no content, padding or border) are
   * looked into like ignorable nodes; before a CSS float, also those with
   * only padding or border. (Issue #2506) A break before such content keeps
   * the out-of-flow elements on the page (Issue #2296) and moves the content
   * pushed by a float. Without a float, a break before content at the start
   * of the block container would leave an empty fragment (e.g., a lone list
   * marker), and one before content in the middle of a line would split that
   * line, since other out-of-flow elements (e.g., `position: absolute`) do
   * not push the content. (Issue #1786, #2285)
   * @param floats if given, the CSS floats found are added to it.
   */
  private startsLineAfterOutOfFlow(
    nodeContext: Vtree.NodeContext,
    floats?: Element[],
  ): boolean {
    let sawFloat = false;
    let sawAbsolute = false;
    let sawFixed = false;
    const isBrowserFloat = this.isFloatPlacedByBrowser(nodeContext);
    const isFloat = this.isCssFloat(nodeContext);
    // Goes back from `last` through its preceding siblings. Returns whether
    // the content starts a line after out-of-flow elements when this is
    // decided, or null when only ignorable and out-of-flow nodes were found.
    const scan = (last: Node | null, whitespace: Vtree.Whitespace) => {
      for (let node = last; node; node = node.previousSibling) {
        if (VtreeImpl.canIgnore(node, whitespace)) {
          continue;
        }
        if (LayoutHelper.isOutOfFlow(node)) {
          if (LayoutHelper.isFixedPositioned(node)) {
            sawFixed = true;
          } else if (LayoutHelper.isCssOutOfFlow(node)) {
            sawAbsolute = true;
          }
          if (
            (node as Element).hasAttribute("data-viv-float") ||
            (isBrowserFloat && LayoutHelper.isCssFloat(node))
          ) {
            sawFloat = true;
            floats?.push(node as Element);
          }
          continue;
        }
        if (node.nodeType !== 1) {
          return false; // text on the same line
        }
        const element = node as Element;
        if (element.localName === "br") {
          return sawFloat;
        }
        const display =
          this.clientLayout.getElementComputedStyle(element)?.display;
        if (!Display.isInlineLevel(display)) {
          // After a block-level box: the out-of-flow elements are between
          // it and the content, so a break before the content keeps them on
          // the page. (Issue #2296) Not when they include a running element
          // (`position: running()` rendered as `position: fixed`), which
          // moves with the following content, e.g., a heading, so that it is
          // on the page of that content, unless a float is there, as before.
          return sawFloat || (sawAbsolute && !sawFixed);
        }
        if (
          display === "inline" &&
          (this.clientLayout
            .getElementClientRects(element)
            .every((r) => (this.vertical ? r.height : r.width) === 0) ||
            // The padding or border of an inline box around a float, e.g., of
            // the links in a gallery, does not keep the next float on the
            // page. (Issue #2506)
            (isFloat &&
              !LayoutHelper.REPLACED_OR_CONTROL.test(element.localName) &&
              !this.findFirstLineContent(element)))
        ) {
          // An inline box adding nothing to the line: look into it, for an
          // out-of-flow element in it.
          const result = scan(element.lastChild, whitespace);
          if (result !== null) {
            return result;
          }
          continue;
        }
        return false; // inline content on the same line
      }
      return null;
    };
    for (let nc = nodeContext; nc.parent; nc = nc.parent) {
      const result = scan(
        // The clearance is not a block-level box in the source.
        (nc.clearSpacer ?? nc.viewNode)?.previousSibling,
        nc.parent.whitespace,
      );
      if (result !== null) {
        return result;
      }
      if (!nc.parent.inline) {
        break;
      }
    }
    return sawFloat;
  }

  /**
   * Check if a CSS float is in the middle of a line, i.e., between inline
   * contents, and record it in the break position of the content before it.
   * (Issue #2743)
   */
  private checkFloatInLine(nodeContext: Vtree.NodeContext): boolean {
    const bp = this.breakPositions.at(-1);
    if (!this.isCssFloat(nodeContext) || !(bp instanceof BoxBreakPosition)) {
      return false;
    }
    // The last text, atomic inline box or line break, not an inline wrapper
    const lastContent = bp.checkPoints
      .filter(
        ({ viewNode, whitespace, display }) =>
          !VtreeImpl.canIgnore(viewNode, whitespace) &&
          (display !== "inline" ||
            (viewNode as Element).localName === "br" ||
            LayoutHelper.REPLACED_OR_CONTROL.test(
              (viewNode as Element).localName,
            )),
      )
      .at(-1);
    if (
      !lastContent ||
      (lastContent.viewNode as Element).localName === "br" ||
      (lastContent.viewNode.nodeType === 3 &&
        lastContent.lineBreaksPreserved &&
        /\n[ \t]*$/.test(lastContent.viewNode.textContent)) ||
      !this.layoutContext.hasFollowingInlineText(nodeContext, true)
    ) {
      return false;
    }
    bp.floatInLastLine = nodeContext.viewNode as HTMLElement;
    return true;
  }

  /**
   * Whether the text starts with a preserved line break (`white-space: pre`,
   * `pre-wrap`, `pre-line` or `break-spaces`) before any visible character:
   * a forced line break, like a leading `<br>`, whose rect has no width.
   */
  private startsWithPreservedNewline(text: Text): boolean {
    const element = text.parentElement;
    if (!element || !/^\s*\n/.test(text.data)) {
      return false;
    }
    const whiteSpace =
      this.clientLayout.getElementComputedStyle(element)?.whiteSpace;
    return /^(pre|pre-wrap|pre-line|break-spaces)$/.test(whiteSpace);
  }

  /**
   * The first content in `node` (a text node or an element) that is on a
   * line: visible text, a forced line break (`<br>` or a preserved newline),
   * or an atomic inline box such as an image or an inline-block. Out-of-flow
   * descendants are skipped.
   */
  private findFirstLineContent(node: Node): Element | Text | null {
    if (node.nodeType === 3) {
      if (this.startsWithPreservedNewline(node as Text)) {
        return node as Text;
      }
      const rects = RangeClientRects.getLayoutClientRectsOfNodeContents(
        this.clientLayout,
        node,
      );
      return rects.some((r) => r.width > 0 && r.height > 0)
        ? (node as Text)
        : null;
    }
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === 3) {
        const content = this.findFirstLineContent(child);
        if (content) {
          return content;
        }
        continue;
      }
      if (child.nodeType !== 1 || LayoutHelper.isOutOfFlow(child)) {
        continue;
      }
      const element = child as Element;
      const display =
        this.clientLayout.getElementComputedStyle(element)?.display;
      if (
        element.localName === "br" ||
        (Display.isInlineLevel(display) &&
          (display !== "inline" ||
            LayoutHelper.REPLACED_OR_CONTROL.test(element.localName)))
      ) {
        // A forced line break or an atomic inline box (a replaced element or
        // an inline-block, etc.)
        return element;
      }
      const content = this.findFirstLineContent(element);
      if (content) {
        return content;
      }
    }
    return null;
  }

  /**
   * The block-start edge of the first line box in `node` (a text node or an
   * element), adjusted for the browser's column breaking: content moved to a
   * later column is below the floats in the block direction. It is measured
   * with an empty inline-block aligned with the block-start edge of the line
   * box and put before the first content on a line, so it is the edge of the
   * line box even when the content is lower in it (with half-leading or
   * `vertical-align`) or is a forced line break. The border box of a block is
   * not used: it can start beside a float while its lines are pushed below
   * the float.
   */
  private findFirstLineStart(node: Node): number | null {
    const content = this.findFirstLineContent(node);
    if (!content) {
      return null;
    }
    // `top` is the line-over side, which is the block-start side except in
    // vertical-lr.
    const lineOverIsStart = this.writingMode !== "vertical-lr";
    const createMarker = (atStart: boolean) => {
      const marker = content.ownerDocument.createElement("span");
      marker.style.display = "inline-block";
      marker.style.width = "0";
      marker.style.height = "0";
      marker.style.verticalAlign =
        atStart === lineOverIsStart ? "top" : "bottom";
      return marker;
    };
    const startMarker = createMarker(true);
    const endMarker = createMarker(false);
    content.before(startMarker, endMarker);
    const startRect = this.clientLayout.getElementClientRect(startMarker);
    const endRect = this.clientLayout.getElementClientRect(endMarker);
    startMarker.remove();
    endMarker.remove();
    let contentRect: Vtree.ClientRect | undefined;
    // A forced line break (a `<br>` or a preserved newline) is on the
    // markers' line, and its rect has no width.
    if (content.nodeType === 3) {
      contentRect = this.startsWithPreservedNewline(content as Text)
        ? undefined
        : RangeClientRects.getLayoutClientRectsOfNodeContents(
            this.clientLayout,
            content,
          ).find((r) => r.width > 0 && r.height > 0);
    } else if ((content as Element).localName !== "br") {
      contentRect = this.clientLayout.getElementClientRect(content as Element);
    }
    const rects = [startRect, endRect, ...(contentRect ? [contentRect] : [])];
    LayoutHelper.adjustRectsForColumnBreaking(rects, this.writingMode);
    // Block-start edge of a rect, increasing in the block flow direction.
    const boxDir = this.getBoxDir();
    const blockStart = (r: Vtree.ClientRect) =>
      !this.vertical ? r.top : boxDir < 0 ? -r.right : r.left;
    let edge = blockStart(startRect);
    if (contentRect && blockStart(contentRect) >= blockStart(endRect) - 0.5) {
      // The content did not fit on the markers' line (e.g., an image too wide
      // for the gap beside a float) and starts a later line.
      edge = blockStart(contentRect);
    }
    edge *= this.vertical && boxDir < 0 ? -1 : 1;
    return Number.isFinite(edge) ? edge : null;
  }

  /**
   * Whether only empty elements that take no space come before the break, and
   * the boxes around it do not have a margin, border or padding at the start.
   * Such a break would leave a blank page, and the content after it does not
   * get more space on the next one. (Issue #1495)
   */
  private isBreakAfterEmptyElements(bp: Layout.BreakPosition): boolean {
    if (
      this.pseudoParent ||
      !(bp instanceof BreakPosition.EdgeBreakPosition) ||
      bp.isInside
    ) {
      return false;
    }
    const { viewNode, after } = bp.position;
    let node: Node | null = after ? viewNode : viewNode?.previousSibling;
    const blockStart = (insets: GeometryUtil.Insets) =>
      !this.vertical
        ? insets.top
        : this.getBoxDir() < 0
          ? insets.right
          : insets.left;
    let parent = viewNode?.parentElement;
    while (parent) {
      for (; node; node = node.previousSibling) {
        if (!this.isEmptyWithoutSpace(node)) {
          return false;
        }
      }
      if (parent === this.element) {
        return true;
      }
      if (
        blockStart(this.getComputedMargin(parent)) ||
        blockStart(this.getComputedPaddingBorder(parent))
      ) {
        return false;
      }
      node = parent.previousSibling;
      parent = parent.parentElement;
    }
    return false;
  }

  private isEmptyWithoutSpace(node: Node): boolean {
    const { clientLayout } = this;
    if (node.nodeType !== 1) {
      const style = clientLayout.getElementComputedStyle(node.parentElement);
      return VtreeImpl.canIgnore(
        node,
        VtreeImpl.whitespaceFromCollapseValue(style.whiteSpaceCollapse || "") ??
          VtreeImpl.whitespaceFromPropertyValue(style.whiteSpace),
      );
    }
    const element = node as Element;
    if (
      element.localName === "br" ||
      LayoutHelper.isSpecial(element) ||
      LayoutHelper.isCssFloat(element)
    ) {
      return false;
    }
    if (LayoutHelper.isPositionedOutOfFlow(element)) {
      return true;
    }
    const { width, height } = clientLayout.getElementClientRect(element);
    const { display } = clientLayout.getElementComputedStyle(element);
    if (
      display.startsWith("inline-") ||
      (display === "inline" &&
        LayoutHelper.REPLACED_OR_CONTROL.test(element.localName))
    ) {
      // It is in a line, which has a height even if the element has no size.
      return false;
    }
    const margin = this.getComputedMargin(element);
    const isInline = display === "inline";
    return (
      // An empty inline box has the height of the font. With an inline margin,
      // it makes a line.
      (isInline ? !width || !height : !(this.vertical ? width : height)) &&
      ((!isInline && this.vertical) || (!margin.top && !margin.bottom)) &&
      ((!isInline && !this.vertical) || (!margin.left && !margin.right)) &&
      [...element.childNodes].every((child) => this.isEmptyWithoutSpace(child))
    );
  }

  /**
   * Whether `bp` is a break before content right after CSS floats (see
   * startsLineAfterOutOfFlow()) and one of the floats lies beside the first
   * line of the content (text or a block-level box) instead of pushing the
   * content below it (e.g., a floated list marker). Such a break would leave
   * the float alone at the end of the fragment and move its line to the next
   * one. (Issue #1786, #2285)
   */
  private isBreakBesideCssFloat(bp: Layout.BreakPosition): boolean {
    const floats = this.floatsBeforeBreakPositions.get(bp);
    if (!floats?.length) {
      return false;
    }
    const node =
      bp instanceof BreakPosition.EdgeBreakPosition
        ? bp.position.viewNode
        : null;
    if (!node?.parentNode || LayoutHelper.isOutOfFlow(node)) {
      // A break before another out-of-flow element (e.g., a second float)
      // does not move a line away from the floats.
      return false;
    }
    const lineStart = this.findFirstLineStart(node);
    if (lineStart === null) {
      return false;
    }
    if (this.getBoxDir() * (this.footnoteEdge - lineStart) < 1) {
      // The content is pushed to the end of the fragment or out of it, as by
      // a float filling it.
      return false;
    }
    return floats.some((float) => {
      const floatEnd = this.cssFloatAfterEdges.get(float);
      return (
        floatEnd !== undefined && this.getBoxDir() * (floatEnd - lineStart) > 1
      );
    });
  }

  /**
   * Check if the node is, or is in, an element whose contents cannot be divided
   * at a page break because it is out-of-flow.
   */
  private isInOutOfPagedFlow(nodeContext: Vtree.NodeContext): boolean {
    for (let nc: Vtree.NodeContext | null = nodeContext; nc; nc = nc.parent) {
      if (LayoutHelper.isOutOfPagedFlow(nc.viewNode)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Determines if a page break is acceptable at this position
   */
  isBreakable(flowPosition: Vtree.NodeContext): boolean {
    if (this.isInOutOfPagedFlow(flowPosition)) {
      return false;
    }
    if (flowPosition.after) {
      return true; // may be an empty block
    }
    switch ((flowPosition.sourceNode as Element).namespaceURI) {
      case Base.NS.SVG:
        return false;
    }
    return !flowPosition.flexContainer;
  }

  /**
   * Determines if a CSS length value is empty or zero.
   */
  isZeroLength(val: string): boolean {
    const s = val.trim();
    return s === "" || /^0+(?:\.0+)?(?:[a-z%]*)$/i.test(s);
  }

  /**
   * Check if element has non-zero block-start inset (padding + border).
   * Handles both horizontal and vertical writing modes.
   */
  hasNonZeroBlockStartInset(style: CSSStyleDeclaration): boolean {
    const side = CssLogicalUtil.toPhysical("block-start", this.writingMode);
    return !(
      this.isZeroLength(style.getPropertyValue(`padding-${side}`)) &&
      this.isZeroLength(style.getPropertyValue(`border-${side}-width`))
    );
  }

  /**
   * Check if element has non-zero block-end inset (padding + border).
   * Handles both horizontal and vertical writing modes.
   */
  hasNonZeroBlockEndInset(style: CSSStyleDeclaration): boolean {
    const side = CssLogicalUtil.toPhysical("block-end", this.writingMode);
    return !(
      this.isZeroLength(style.getPropertyValue(`padding-${side}`)) &&
      this.isZeroLength(style.getPropertyValue(`border-${side}-width`))
    );
  }

  /**
   * Temporarily suppress block-end padding/border on ancestor containers
   * that are still being laid out (not yet complete) when using browser
   * column breaking for overflow detection. This prevents the browser's
   * column-breaking layout from incorrectly accounting for padding that
   * will be removed at actual break points due to box-decoration-break:
   * slice (the default). (Issue #1846)
   *
   * Returns the containers whose padding/border was suppressed, and a cleanup
   * function that restores the original state.
   */
  private suppressOpenAncestorBlockEndInset(nodeContext: Vtree.NodeContext): {
    elements: Element[];
    restore: () => void;
  } {
    if (!LayoutHelper.isUsingBrowserColumnBreaking(this)) {
      return { elements: [], restore: () => {} };
    }
    const saved: { element: Element; original: string | null }[] = [];
    for (let nc = nodeContext?.parent; nc; nc = nc.parent) {
      if (nc.after || nc.inline) {
        continue;
      }
      const element = nc.viewNode as Element;
      if (!element || element.nodeType !== 1) {
        continue;
      }
      if (Break.isCloneBoxDecorationBreak(element)) {
        continue;
      }
      const style = this.clientLayout.getElementComputedStyle(element);
      if (style && !this.hasNonZeroBlockEndInset(style)) {
        continue;
      }
      const original = element.getAttribute("data-viv-box-break");
      Break.setBoxBreakFlag(element, "block-end");
      saved.push({ element, original });
    }
    return {
      elements: saved.map(({ element }) => element),
      restore: () => {
        for (const { element, original } of saved) {
          if (original === null) {
            element.removeAttribute("data-viv-box-break");
          } else {
            element.setAttribute("data-viv-box-break", original);
          }
        }
      },
    };
  }

  /**
   * Measure with the block-end padding/border of open ancestor containers
   * suppressed (see suppressOpenAncestorBlockEndInset()).
   *
   * Chromium does not lay out the content of a container again when only its
   * block-end padding/border is removed: content that was pushed to the next
   * column to make room for the padding/border stays there, as if the
   * padding/border were still present. This happens when the browser laid out
   * the container with the padding/border between the measurements, and
   * causes a false overflow. A suppressed container fragmented across columns
   * may be in that state, so lay it out from scratch and measure again.
   */
  private withOpenAncestorBlockEndInsetSuppressed(
    nodeContext: Vtree.NodeContext,
    measure: () => number,
  ): number {
    const { elements, restore } =
      this.suppressOpenAncestorBlockEndInset(nodeContext);
    let result = measure();
    const fragmented = elements.filter(
      (element) => this.clientLayout.getElementClientRects(element).length > 1,
    );
    if (fragmented.length) {
      for (const element of fragmented) {
        const style = (element as HTMLElement).style;
        const display = style.getPropertyValue("display");
        const priority = style.getPropertyPriority("display");
        style.setProperty("display", "none", "important");
        element.getBoundingClientRect();
        style.setProperty("display", display, priority);
      }
      result = measure();
    }
    restore();
    return result;
  }

  /**
   * The content that a box with a specified block size clips does not overflow
   * the page if the box ends before the end of the page. A box that fills the
   * page, e.g. `height: 100vh`, continues on the next page. (Issue #2441)
   * @return the after edge of the clipping box, otherwise the given edge
   */
  private getClippedEdge(edge: number, node: Node): number {
    if (!this.isOverflown(edge)) {
      return edge;
    }
    for (
      let element = node.parentElement;
      element && element !== this.element;
      element = element.parentElement
    ) {
      if (
        LayoutHelper.hasSpecifiedBlockSize(element, this.vertical) &&
        LayoutHelper.clipsBlockOverflow(
          this.clientLayout.getElementComputedStyle(element),
          this.vertical,
        )
      ) {
        const afterEdge = this.getAfterEdge(
          LayoutHelper.getElementClientRectAdjusted(
            this.clientLayout,
            element,
            this.writingMode,
          ),
        );
        if (!this.isOverflown(afterEdge + this.getBoxDir() * 2)) {
          return afterEdge;
        }
      }
    }
    return edge;
  }

  /**
   * @return true if overflows
   */
  checkOverflowAndSaveEdge(
    nodeContext: Vtree.NodeContext | null,
    trailingEdgeContexts: Vtree.NodeContext[] | null,
  ): boolean {
    this.lastCheckedEdge = null;
    if (!nodeContext) {
      return false;
    }
    for (let nc: Vtree.NodeContext | null = nodeContext; nc; nc = nc.parent) {
      if (LayoutHelper.isOutOfPagedFlow(nc.viewNode)) {
        return false;
      }
    }
    if (LayoutHelper.isOrphan(nodeContext.viewNode)) {
      return false;
    }
    let edge = this.withOpenAncestorBlockEndInsetSuppressed(nodeContext, () =>
      LayoutHelper.calculateEdge(
        nodeContext,
        this.clientLayout,
        0,
        this.writingMode,
      ),
    );
    edge = this.getClippedEdge(edge, nodeContext.viewNode);
    this.lastCheckedEdge = { nodeContext, edge };
    const offsets = BreakPosition.calculateOffset(
      nodeContext,
      this.collectElementsOffset(),
    );
    const overflown = this.isOverflown(
      edge + this.getBoxDir() * offsets.minimum,
    );
    if (
      this.isOverflown(edge + this.getBoxDir() * offsets.current) &&
      !this.nodeContextOverflowingDueToRepetitiveElements
    ) {
      this.nodeContextOverflowingDueToRepetitiveElements = nodeContext;
    } else if (trailingEdgeContexts) {
      // If the edge does not overflow add the trailing margin, which is
      // truncated to the remaining fragmentainer extent.
      const marginEdge =
        edge + this.getTrailingMarginEdgeAdjustment(trailingEdgeContexts);
      const footnoteEdge =
        this.footnoteEdge - this.getBoxDir() * offsets.current;
      edge =
        this.getBoxDir() < 0
          ? Math.min(edge, Math.max(marginEdge, footnoteEdge))
          : Math.max(edge, Math.min(marginEdge, footnoteEdge));
    }
    this.updateMaxReachedAfterEdge(edge);
    return overflown;
  }

  /**
   * Save a possible page break position on a CSS block edge. Check if it
   * overflows.
   * @return true if overflows
   */
  checkOverflowAndSaveEdgeAndBreakPosition(
    nodeContext: Vtree.NodeContext | null,
    trailingEdgeContexts: Vtree.NodeContext[] | null,
    saveEvenOverflown: boolean,
    breakAtTheEdge: string | null,
  ): boolean {
    if (!nodeContext) {
      return false;
    }
    if (LayoutHelper.isOrphan(nodeContext.viewNode)) {
      return false;
    }
    const overflown = this.checkOverflowAndSaveEdge(
      nodeContext,
      trailingEdgeContexts,
    );
    if (saveEvenOverflown || !overflown) {
      this.saveEdgeBreakPosition(
        nodeContext,
        breakAtTheEdge,
        overflown,
        false,
        null,
        this.lastCheckedEdge?.nodeContext === nodeContext
          ? this.lastCheckedEdge.edge
          : NaN,
      );
    }
    return overflown;
  }

  applyClearance(nodeContext: Vtree.RenderedNodeContext): boolean {
    if (!nodeContext.viewNode.parentNode) {
      // Cannot do clearance for nodes without parents
      return false;
    }
    if (nodeContext.floatReference !== PageFloats.FloatReference.INLINE) {
      // For page floats, clearance is handled differently
      return false;
    }
    if (nodeContext.floatSide) {
      // Clear on inline floats is handled in layoutFloat()
      return false;
    }

    const clear =
      (nodeContext.clearSide === "same"
        ? nodeContext.floatSide
        : nodeContext.clearSide) ?? "";
    const useRawSpacerGeometry = /^(page|column|region)$/.test(clear);
    // measure where the edge of the element would be without clearance
    const element = nodeContext.viewNode as Element;
    const margins = this.getComputedMargin(element);
    const margin = !this.vertical
      ? margins.top
      : this.getBoxDir() < 0
        ? margins.right
        : margins.left;
    const spacer = element.ownerDocument.createElement("div");
    if (this.vertical) {
      spacer.style.bottom = "0px";
    } else {
      spacer.style.right = "0px";
    }
    this.setClearSpacer(spacer, margin, 1, 0);
    element.parentNode.insertBefore(spacer, element);
    // Use raw spacer geometry for page/column/region clears. Browser
    // column-breaking adjustment can move the following cleared block outside
    // the page area. (Issue #2010)
    const edge = this.getFirstBeforeEdge(spacer, useRawSpacerGeometry);
    const dir = this.getBoxDir();
    const clearLR = this.floatSideInGeometry(
      /^(top|bottom|inside|outside|(block|inline)-(start|end))$/.test(clear)
        ? PageFloats.resolveInlineFloatDirection(
            clear,
            nodeContext.writingMode,
            nodeContext.direction,
            (this.layoutContext as Vgen.ViewFactory).page.side,
          )
        : clear,
    );
    if (this.leavesFloatsToBrowser) {
      this.setCssClear(element, clearLR);
    }

    const clearLogical =
      clearLR === "left" || clearLR === "right"
        ? this.getInlineDir() < 0 === (clearLR === "left")
          ? "inline-end"
          : "inline-start"
        : clearLR;

    let clearEdge = this.pageFloatLayoutContext.getPageFloatClearEdge(
      clearLogical,
      this,
    );

    // The pending floats are added in getClearTarget().
    const { leftFloatEdge, rightFloatEdge } =
      this.stateBeforePendingFloats ?? this;
    switch (clearLR) {
      case "left":
        clearEdge = dir * Math.max(clearEdge * dir, leftFloatEdge * dir);
        break;
      case "right":
        clearEdge = dir * Math.max(clearEdge * dir, rightFloatEdge * dir);
        break;
      default:
        clearEdge =
          dir *
          Math.max(
            clearEdge * dir,
            Math.max(rightFloatEdge * dir, leftFloatEdge * dir),
          );
    }

    // edge holds the position where element border "before" edge will be
    // without clearance. clearEdge is the "after" edge of the float to clear.

    const target = this.getClearTarget(element, clearLR, clearEdge);
    const isNeeded = this.needsClearance(edge, target);
    if (!isNeeded && this.pendingClearances.length === 0) {
      spacer.remove();
      return false;
    }
    // The clearance is between the margin of the element and those before it,
    // which do not collapse then. The spacer ends where the edge of the element
    // will be, and its negative margin offsets that of the element.
    this.setClearSpacer(spacer, 0, 1, 0);
    if (isNeeded) {
      const spacerEdge = this.getFirstBeforeEdge(spacer, useRawSpacerGeometry);
      const size =
        (this.getClearTarget(element, clearLR, clearEdge) - spacerEdge) * dir;
      if (size > 0) {
        this.setClearSpacer(spacer, 0, size, -margin);
      } else {
        // Only the negative margin of the element moves it before the end of
        // the floats.
        this.setClearSpacer(spacer, margin, (target - edge) * dir, -margin);
      }
    } else {
      // Necessary if the clearance of an outer block becomes smaller
      spacer.style.display = "none";
    }
    nodeContext.clearSpacer = spacer;
    // Not push(), which would change the list of the parent in a pseudo-column
    this.pendingClearances = [
      ...this.pendingClearances,
      { element, spacer, clearLR, clearEdge },
    ];
    return isNeeded;
  }

  /**
   * Set the block size and the block-start and block-end margins of a spacer
   * for clearance.
   */
  private setClearSpacer(
    spacer: HTMLElement,
    marginBefore: number,
    size: number,
    marginAfter: number,
  ): void {
    const { style } = spacer;
    const setMargin = (side: string, value: number) =>
      style.setProperty(
        `margin-${CssLogicalUtil.toPhysical(side, this.writingMode)}`,
        `${value}px`,
      );
    setMargin("block-start", marginBefore);
    setMargin("block-end", marginAfter);
    style.setProperty(this.vertical ? "width" : "height", `${size}px`);
  }

  /**
   * Where the edge of an element with clearance will be.
   *
   * @param clearEdge where the floats to clear end, except the pending ones
   */
  private getClearTarget(
    element: Element,
    clearLR: string,
    clearEdge: number,
  ): number {
    const dir = this.getBoxDir();
    // A float at the start of a parent of the element will be moved with the
    // parent, by the margins before the element.
    this.getPendingFloatBoxes().forEach((floatBox, i) => {
      const { element: floatElement, floatSide } = this.pendingFloats[i];
      if (
        (floatSide === clearLR || !/^(left|right)$/.test(clearLR)) &&
        element.compareDocumentPosition(floatElement) &
          Node.DOCUMENT_POSITION_PRECEDING
      ) {
        clearEdge =
          dir *
          Math.max(clearEdge * dir, this.getRectAfterEdge(floatBox) * dir);
      }
    });
    // Round clearEdge up to the next float unit boundary, counted from the
    // start of the column as the heights of the exclusion floats are in
    // createFloats(), so that the content is not beside an exclusion float.
    // (Issue #1803) Adding more would push content that fits exactly in the
    // rest of the column to the next one.
    // Only apply rounding when actual inline floats have been laid out
    // (leftFloatEdge or rightFloatEdge moved past beforeEdge). Without this
    // guard, clearEdge equals beforeEdge (since leftFloatEdge/rightFloatEdge
    // are initialized to beforeEdge in measure()), and Math.ceil rounding
    // can push clearEdge past edge + tolerance, creating unnecessary
    // clearance that causes infinite page generation. (Issue #1959)
    const floatUnit = this.getFloatLayoutUnit();
    const hasInlineFloats =
      this.leftFloatEdge * dir > this.beforeEdge * dir ||
      this.rightFloatEdge * dir > this.beforeEdge * dir;
    if (floatUnit > 0 && hasInlineFloats) {
      clearEdge =
        this.beforeEdge +
        dir *
          Math.ceil(((clearEdge - this.beforeEdge) * dir) / floatUnit - 0.01) *
          floatUnit;
    }
    // The browser would break a spacer that goes past the end of the column.
    // The content after it is moved to the next page anyway.
    return dir * Math.min(clearEdge * dir, this.footnoteEdge * dir);
  }

  /**
   * Whether an element needs clearance to be past the floats before it.
   *
   * @param edge where the element is without clearance
   * @param clearEdge where the element would be with clearance
   */
  private needsClearance(edge: number, clearEdge: number): boolean {
    // tolerance to avoid unnecessary clearance due to the pixel rounding errors
    // (Issue #1608)
    const tolerance = this.getFloatLayoutTolerance(this.getFloatLayoutUnit());
    const dir = this.getBoxDir();
    return edge * dir + tolerance <= clearEdge * dir;
  }

  /**
   * The margins of an empty block with clearance collapse with those after it,
   * but not with the block-end margin of its parent. If there is only empty
   * content after the block, add a box that separates them. (Issue #2595)
   */
  private keepMarginAfterClearance(parent: HTMLElement): void {
    const clearance = this.pendingClearances
      .filter(
        ({ element, spacer }) =>
          element.parentNode === parent && spacer.style.display !== "none",
      )
      .pop();
    if (!clearance) {
      return;
    }
    for (
      let element: Element | null = clearance.element;
      element;
      element = element.nextElementSibling
    ) {
      if (LayoutHelper.isCssOutOfFlow(element)) {
        continue;
      }
      const { display, overflowX } =
        this.clientLayout.getElementComputedStyle(element);
      if (
        this.getBoxSize(this.clientLayout.getElementClientRect(element)) > 0 ||
        // Margins do not collapse through a block formatting context.
        /^(flow-root|table|flex|grid)$/.test(display) ||
        !/^(visible|clip)$/.test(overflowX)
      ) {
        return;
      }
    }
    const separator = parent.ownerDocument.createElement("div");
    separator.style.display = "flow-root";
    parent.appendChild(separator);
  }

  /**
   * Limit the minimum block size of a flex container at the start of the column
   * to the column. Otherwise, items that grow, are stretched or are placed at
   * the end of the container would not fit in any column. (Issue #594)
   */
  private limitMinBlockSize(container: HTMLElement): void {
    const { boxSizing, minBlockSize } =
      this.clientLayout.getElementComputedStyle(container);
    const rect = LayoutHelper.getElementClientRectAdjusted(
      this.clientLayout,
      container,
      this.writingMode,
    );
    let limit =
      (this.footnoteEdge - this.getBeforeEdge(rect)) * this.getBoxDir();
    if (boxSizing !== "border-box") {
      const insets = this.getComputedPaddingBorder(container);
      limit -= this.vertical
        ? insets.left + insets.right
        : insets.top + insets.bottom;
    }
    if (limit > 0 && this.parseComputedLength(minBlockSize) > limit) {
      container.style.minBlockSize = `${limit}px`;
    }
  }

  /**
   * Restore the block-end margin of an item of a flex container at its end.
   * If there is no room for the whole margin, it is truncated, because browsers
   * do not truncate it as they do for blocks, but move the item to the next
   * column. (Issue #594)
   */
  private restoreEndMargin(item: HTMLElement): void {
    const room =
      (this.footnoteEdge - this.getClientRectAfterEdge(item)) *
      this.getBoxDir();
    Break.setMarginDiscardFlags(
      item,
      Break.getMarginDiscardFlags(item).filter((flag) => flag !== "block-end"),
    );
    const { marginBlockEnd } = this.clientLayout.getElementComputedStyle(item);
    if (room >= 0 && this.parseComputedLength(marginBlockEnd) > room) {
      item.style.marginBlockEnd = `${room}px`;
    }
  }

  /**
   * Adjust the clearance of the blocks whose in-flow content is reached, for
   * the margins of their children that collapse with theirs. (Issue #2618)
   */
  private resolvePendingClearances(): void {
    const { pendingClearances } = this;
    const resolve = (
      clearance: PendingClearance,
      isFirstPass: boolean,
    ): boolean => {
      const { element, spacer, clearLR, clearEdge } = clearance;
      if (
        !element.isConnected ||
        !spacer.isConnected ||
        Math.abs(
          this.getFirstBeforeEdge(element) -
            this.getClearTarget(element, clearLR, clearEdge),
        ) < 0.1
      ) {
        return false;
      }
      const { cssText } = spacer.style;
      // Remove clearance only in the first pass, or the passes may add and
      // remove it in turn.
      if (
        !(isFirstPass || spacer.style.display === "none") ||
        this.checkClearance(clearance)
      ) {
        this.adjustClearance(clearance);
      }
      return spacer.style.cssText !== cssText;
    };
    // The clearance of an outer block and that of an inner one depend on each
    // other, by the margins that collapse with theirs. Usually there is only
    // one, or they do not change any more in the second pass.
    for (let i = 0; i < 5; i++) {
      const changes = [...pendingClearances]
        .reverse()
        .map((clearance) => resolve(clearance, i === 0));
      if (changes.length < 2 || !changes.includes(true)) {
        break;
      }
    }
  }

  /**
   * Hide the spacer if the margins alone put the element past the floats.
   */
  private checkClearance(clearance: PendingClearance): boolean {
    const { element, spacer, clearLR, clearEdge } = clearance;
    spacer.style.display = "none";
    const edge = this.getFirstBeforeEdge(element);
    if (
      // The browser moves a box that does not fit to the next column, also
      // without clearance. The break before it is found later.
      !this.isOverflown(edge) &&
      !this.needsClearance(
        edge,
        this.getClearTarget(element, clearLR, clearEdge),
      )
    ) {
      return false;
    }
    spacer.style.display = "";
    return true;
  }

  /**
   * Set the size and the margin of the spacer, so that it ends where the floats
   * end and no margin is left between it and the element.
   */
  private adjustClearance(clearance: PendingClearance): void {
    const { element, spacer, clearLR, clearEdge } = clearance;
    const { style } = spacer;
    const dir = this.getBoxDir();
    const sizeProp = this.vertical ? "width" : "height";
    const marginProp = `margin-${CssLogicalUtil.toPhysical("block-end", this.writingMode)}`;
    // Shorten the spacer meanwhile, so that the element is not moved to the
    // next column.
    const oldSize = style.getPropertyValue(sizeProp);
    style.setProperty(sizeProp, "1px");
    const setMargin = (margin: number) => {
      style.setProperty(marginProp, `${margin}px`);
      // the margin left between the spacer and the element
      return (
        (this.getFirstBeforeEdge(element) -
          this.getAfterEdge(this.clientLayout.getElementClientRect(spacer))) *
        dir
      );
    };
    // The largest positive and the largest negative margin are added when
    // margins collapse. Get the positive one with a larger negative margin
    // than any other, and offset it. If a negative margin is left then, not
    // only a rounding error, it is the difference between the two.
    // Put the spacer below the floats meanwhile. Otherwise the browser can push
    // the element below them.
    style.clear = "both";
    const largeMargin = 100000;
    const positiveMargin = setMargin(-largeMargin) + largeMargin;
    if (
      positiveMargin > largeMargin / 2 ||
      this.isOverflown(this.getFirstBeforeEdge(spacer))
    ) {
      // The spacer or the element is in the next column, so that the margin
      // cannot be measured.
      style.clear = "";
      setMargin(0);
      style.setProperty(sizeProp, oldSize);
      return;
    }
    const rest = setMargin(-positiveMargin);
    if (rest < -0.1) {
      setMargin(positiveMargin - rest);
    }
    style.clear = "";
    const spacerEdge = this.getFirstBeforeEdge(spacer);
    const size =
      (this.getClearTarget(element, clearLR, clearEdge) - spacerEdge) * dir;
    style.setProperty(
      sizeProp,
      // Firefox moves the spacer with an element that does not fit.
      this.isOverflown(spacerEdge) ? oldSize : `${Math.max(size, 0)}px`,
    );
    if (this.isOverflown(this.getFirstBeforeEdge(element))) {
      // The element goes to the next page. With a negative margin, Firefox
      // would move the spacer and the floats before it, too.
      setMargin(0);
    }
  }

  isBFC(formattingContext: Vtree.FormattingContext): boolean {
    if (LayoutProcessor.isInstanceOfBlockFormattingContext(formattingContext)) {
      return true;
    }
    if (
      RepetitiveElement.isInstanceOfRepetitiveElementsOwnerFormattingContext(
        formattingContext,
      )
    ) {
      return true;
    }
    return false;
  }

  /**
   * Check if the nodeContext has a position:fixed ancestor in the view tree.
   * Used to detect text inside running elements (position:running() rendered
   * as position:fixed). (Issue #1833)
   */
  hasFixedPositionAncestor(nodeContext: Vtree.NodeContext): boolean {
    for (let nc: Vtree.NodeContext | null = nodeContext; nc; nc = nc.parent) {
      if (LayoutHelper.isFixedPositioned(nc.viewNode)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Skips positions until either the start of unbreakable block or inline
   * content. Also sets breakBefore on the result combining break-before and
   * break-after properties from all elements that meet at the edge.
   */
  skipEdges(
    initialNodeContext: Vtree.NodeContext,
    leadingEdge: boolean,
    forcedBreakValue: string | null,
  ): Task.Result<Vtree.NodeContext | null> {
    let nodeContext: Vtree.NodeContext | null = initialNodeContext;
    const fc = nodeContext.after
      ? nodeContext.parent?.formattingContext
      : nodeContext.formattingContext;
    if (fc && !this.isBFC(fc)) {
      return Task.newResult(nodeContext);
    }
    const frame: Task.Frame<Vtree.NodeContext | null> =
      Task.newFrame("skipEdges");
    const column = this;

    // If a forced break occurred at the end of the previous column,
    // nodeContext.after should be false.
    let atUnforcedBreak =
      !forcedBreakValue && leadingEdge && nodeContext && nodeContext.after;
    let breakAtTheEdge = forcedBreakValue;
    let lastAfterNodeContext: Vtree.ElementNodeContext | null = null;
    let leadingEdgeContexts: Vtree.RenderedNodeContext[] = [];
    let trailingEdgeContexts: Vtree.NodeContext[] = [];
    let onStartEdges = false;
    // A node on the leading edges rejected by the layout constraint, with the
    // state needed to overflow before it later. (Issue #2303)
    let rejectedEdge: {
      nodeContext: Vtree.NodeContext;
      lastAfterNodeContext: Vtree.ElementNodeContext | null;
      breakAtTheEdge: string | null;
      breakPositionCount: number;
    } | null = null;

    // Issue #1842: if a stronger page/spread break wins at the page's first
    // column, drop weaker ancestor column breaks so they do not fire again
    // later.
    function suppressWeakerLeadingColumnBreaks(
      currentNodeContext: Vtree.NodeContext,
    ): void {
      if (
        !leadingEdge ||
        column.isNonFirstColumn ||
        forcedBreakValue ||
        !Break.isPageLevelForcedBreak(breakAtTheEdge)
      ) {
        return;
      }
      for (
        let nc: Vtree.NodeContext | null = currentNodeContext;
        nc;
        nc = nc.parent
      ) {
        if (nc.breakBefore === "column") {
          nc.breakBefore = null;
        }
        if (nc.viewNode?.nodeType === 1) {
          const elem = nc.viewNode as HTMLElement;
          if (elem.style?.breakBefore === "column") {
            elem.style.breakBefore = "";
          }
        }
      }
    }

    // Issue #1842: a column break at the start of a follow-up column is already
    // satisfied by the overflow that moved us into this column.
    function consumeSatisfiedLeadingColumnBreak(
      currentNodeContext: Vtree.NodeContext,
    ): void {
      if (
        !leadingEdge ||
        !column.isNonFirstColumn ||
        forcedBreakValue ||
        breakAtTheEdge !== "column"
      ) {
        return;
      }
      for (
        let nc: Vtree.NodeContext | null = currentNodeContext;
        nc;
        nc = nc.parent
      ) {
        if (nc.breakBefore === "column") {
          nc.breakBefore = null;
        }
        if (nc.viewNode?.nodeType === 1) {
          const elem = nc.viewNode as HTMLElement;
          if (elem.style?.breakBefore === "column") {
            elem.style.breakBefore = "";
          }
        }
      }
      breakAtTheEdge = null;
    }

    function suppressWeakerTrailingColumnBreaks(
      currentNodeContext: Vtree.NodeContext,
    ): void {
      if (forcedBreakValue || !Break.isPageLevelForcedBreak(breakAtTheEdge)) {
        return;
      }
      for (
        let nc: Vtree.NodeContext | null = currentNodeContext;
        nc;
        nc = nc.parent
      ) {
        if (nc.breakAfter === "column") {
          nc.breakAfter = null;
        }
        if (nc.viewNode?.nodeType === 1) {
          const elem = nc.viewNode as HTMLElement;
          if (elem.style?.breakAfter === "column") {
            elem.style.breakAfter = "";
          }
        }
      }
    }

    function setBreakAtTheEdge(nextBreakValue: string | null): void {
      breakAtTheEdge = Break.resolveEffectiveBreakValue(
        breakAtTheEdge,
        nextBreakValue,
      );
    }

    function needForcedBreak(): boolean {
      if (forcedBreakValue) {
        return true;
      }
      if (!Break.isForcedBreakValue(breakAtTheEdge)) {
        return false;
      }
      if (leadingEdge) {
        // Issue #1842: allow page/spread breaks at the start of overflowed
        // columns, but still suppress column/region breaks already satisfied by
        // entering that column. A break at the start of a table cell is ignored
        // in any column.
        return (
          column.isNonFirstColumn &&
          !column.tableCell &&
          breakAtTheEdge !== "column" &&
          breakAtTheEdge !== "region"
        );
      }
      return (
        // prevent unnecessary breaks at the beginning of the column/page
        // after out-of-flow elements, e.g. position:absolute or running().
        // (Issue #1176)
        !atLeadingEdgeIgnoringOutOfFlow() &&
        !atLeadingEdgeAfterOnlyOutOfFlowSiblings()
      );
    }

    function atLeadingEdgeIgnoringOutOfFlow(): boolean {
      if (!lastAfterNodeContext) {
        return false;
      }
      // Exclude if itself is a float (Issue #1288)
      if (!nodeContext || nodeContext.floatSide) {
        return false;
      }
      for (
        let nc: Vtree.NodeContext | null = lastAfterNodeContext;
        nc?.parent;
        nc = nc.parent
      ) {
        // Skip levels inside out-of-flow ancestors (e.g. position:running()
        // rendered as position:fixed). Child nodes of out-of-flow elements
        // should not prevent break suppression at the page start.
        // (Issue #1833)
        if (
          nc.parent.viewNode &&
          LayoutHelper.isOutOfPagedFlow(nc.parent.viewNode)
        ) {
          continue;
        }
        let node = nc.after ? nc.viewNode : nc.viewNode?.previousSibling;
        while (
          node &&
          (VtreeImpl.canIgnore(node, nc.parent.whitespace) ||
            LayoutHelper.isOutOfPagedFlow(node))
        ) {
          node = node.previousSibling;
        }
        if (node) {
          return false;
        }
      }
      return true;
    }

    // Issue #1915: if a normal-flow element is preceded only by out-of-flow
    // siblings, treat it like the leading edge and suppress an extra forced
    // break. Keep pseudo/shadow-generated content out of this special case.
    function atLeadingEdgeAfterOnlyOutOfFlowSiblings(): boolean {
      if (
        lastAfterNodeContext ||
        !nodeContext?.viewNode ||
        nodeContext.shadowContext ||
        nodeContext.after ||
        nodeContext.floatSide ||
        !nodeContext.parent?.viewNode ||
        LayoutHelper.isOutOfPagedFlow(nodeContext.parent.viewNode)
      ) {
        return false;
      }
      let sawOutOfFlowSibling = false;
      for (let nc = nodeContext; nc?.parent && !nc.after; nc = nc.parent) {
        if (nc !== nodeContext && LayoutHelper.isOutOfPagedFlow(nc.viewNode)) {
          return false;
        }
        let node = nc.viewNode?.previousSibling;
        while (
          node &&
          (VtreeImpl.canIgnore(node, nc.parent.whitespace) ||
            LayoutHelper.isOutOfPagedFlow(node))
        ) {
          if (LayoutHelper.isOutOfPagedFlow(node)) {
            sawOutOfFlowSibling = true;
          }
          node = node.previousSibling;
        }
        if (node) {
          return false;
        }
      }
      return sawOutOfFlowSibling;
    }

    // Check the overflow at lastAfterNodeContext when in-flow content starts,
    // and save a break position there. The anchor of a page float or
    // footnote followed by inline-level content (or by out-of-flow content
    // such as another page float or footnote) with no in-flow block-level
    // leading edge in between is on the same line as that content, so the
    // edge after the anchor is not a break opportunity: a break there would
    // split the line or leave an empty fragment (e.g., a lone list marker)
    // before the content. Only the overflow is checked there. (Issue #747)
    // A `position: absolute` element that is not a CSS float.
    const isAbsolutelyPositioned = (node: Node): boolean =>
      LayoutHelper.isPositionedOutOfFlow(node) &&
      !LayoutHelper.isFixedPositioned(node);
    const isPageFloatOrFootnote = (nc: Vtree.NodeContext): boolean =>
      nc.floatSide === "footnote" || PageFloats.isPageFloat(nc.floatReference);
    const isNotInFlowBlock = (nc: Vtree.NodeContext): boolean =>
      nc.inline ||
      isPageFloatOrFootnote(nc) ||
      LayoutHelper.isCssOutOfFlow(nc.viewNode);
    const checkOverflowAndSaveBreakBeforeContent = (): boolean => {
      if (
        lastAfterNodeContext &&
        LayoutHelper.isSpecialNodeContext(lastAfterNodeContext) &&
        isPageFloatOrFootnote(lastAfterNodeContext) &&
        leadingEdgeContexts.every(isNotInFlowBlock)
      ) {
        return this.checkOverflowAndSaveEdge(lastAfterNodeContext, null);
      }
      return this.checkOverflowAndSaveEdgeAndBreakPosition(
        lastAfterNodeContext,
        null,
        true,
        breakAtTheEdge,
      );
    };

    const processForcedBreak = (current: Vtree.RenderedNodeContext) => {
      const target = leadingEdgeContexts[0] || current;
      nodeContext = target;
      // If the first one is a running or fixed element, the content before
      // which the break is comes after it. (Issue #2994)
      LayoutHelper.removeFollowingSiblings(
        target.viewNode.parentNode,
        target.viewNode,
      );
      target.viewNode.remove();
      // The boxes that contain the break are fragmented at their block-end
      // edge, as at an unforced break, e.g. no block-end border and padding
      // with `box-decoration-break: slice`. doFinishBreak() skips
      // finishBreak() when pageBreakType is set. (Issue #2392)
      if (target.parent) {
        this.layoutContext.processFragmentedBlockEdge(
          target.parent,
          this,
          true,
        );
      }
      this.pageBreakType = breakAtTheEdge;
    };

    // At the end of the leading edges without a forced break, overflow before
    // the node rejected by the layout constraint, as if it had been done when
    // the node was rejected. (Issue #2303)
    const overflowBeforeRejectedNode = (): boolean => {
      if (!rejectedEdge) {
        return false;
      }
      // Drop break positions saved inside the rejected node.
      this.breakPositions.length = rejectedEdge.breakPositionCount;
      if (Break.isForcedBreakValue(breakAtTheEdge)) {
        // The forced break at the edge is already satisfied, e.g. at the start
        // of the page. Break there again, so that the next page also starts
        // after the forced break: on the right side, and keeping the
        // block-start margins (Issues #722, #2361).
        processForcedBreak(
          rejectedEdge.nodeContext as Vtree.RenderedNodeContext,
        );
        return true;
      }
      this.checkOverflowAndSaveEdgeAndBreakPosition(
        rejectedEdge.lastAfterNodeContext,
        null,
        false,
        rejectedEdge.breakAtTheEdge,
      );
      nodeContext = rejectedEdge.nodeContext.modify();
      nodeContext.overflow = true;
      return true;
    };

    frame
      .loopWithFrame((loopFrame) => {
        while (nodeContext) {
          const layoutProcessor =
            new LayoutProcessor.LayoutProcessorResolver().find(
              // A repeated header or footer can establish its own context.
              // (Issue #3028)
              ((nodeContext.repeatOnBreak && nodeContext.parent) || nodeContext)
                .formattingContext,
            );

          // A code block to be able to use break. Break moves to the next
          // node position.
          do {
            const rendered = VtreeImpl.asRenderedNodeContext(nodeContext);
            if (!rendered) {
              // Non-displayable content, skip
              break;
            }
            if (nodeContext.inline && rendered.viewNode.nodeType != 1) {
              if (
                VtreeImpl.canIgnore(rendered.viewNode, nodeContext.whitespace)
              ) {
                // Ignorable text content, skip
                break;
              }
              // Text inside running elements (position:running() rendered
              // as position:fixed) should not be treated as in-flow content
              // for break detection. Only check position:fixed ancestors,
              // not position:absolute, to avoid breaking abspos layout.
              // (Issue #1833, #1869, #1870)
              if (this.hasFixedPositionAncestor(nodeContext)) {
                if (nodeContext.after) {
                  break;
                }
                // Lay out the inline content up to the end of the box at once
                // for text spacing etc. (Issue #2983)
                this.layoutUnbreakable(nodeContext).then((nextNodeContext) => {
                  nodeContext = nextNodeContext;
                  loopFrame.continueLoop();
                });
                return;
              }
              if (!nodeContext.after) {
                setBreakAtTheEdge(nodeContext.breakBefore);
                suppressWeakerLeadingColumnBreaks(nodeContext);
                consumeSatisfiedLeadingColumnBreak(nodeContext);
                // Leading edge of non-empty block -> finished going through
                // all starting edges of the box
                if (needForcedBreak()) {
                  processForcedBreak(rendered);
                } else if (overflowBeforeRejectedNode()) {
                  // overflow (Issue #2303)
                } else if (checkOverflowAndSaveBreakBeforeContent()) {
                  nodeContext = (
                    this.stopAtOverflow
                      ? lastAfterNodeContext || nodeContext
                      : nodeContext
                  ).modify();
                  nodeContext.overflow = true;
                } else {
                  // When lastAfterNodeContext is null (no in-flow trailing
                  // edge before this content, e.g. after CSS floats
                  // converted to position:absolute) and no block-level
                  // leading edges were encountered (bare inline text
                  // directly after the float), save a break position at
                  // the content start. This parallels the block-level
                  // break opportunity saved for Issue #611 below.
                  // The leadingEdge guard prevents break positions at the
                  // very start of a column (first layoutNext call).
                  // (Issue #1786)
                  // Only when the content starts a line after the out-of-flow
                  // elements (see startsLineAfterOutOfFlow()): otherwise the
                  // break would split a line or leave an empty fragment
                  // (e.g., a lone list marker) before the content.
                  // (Issue #2285, #2296)
                  const floats: Element[] = [];
                  if (
                    !lastAfterNodeContext &&
                    !leadingEdge &&
                    leadingEdgeContexts.length === 0 &&
                    this.startsLineAfterOutOfFlow(nodeContext, floats)
                  ) {
                    this.saveEdgeBreakPosition(
                      nodeContext,
                      breakAtTheEdge,
                      false,
                      true,
                      floats,
                    );
                  }
                  nodeContext = nodeContext.modify();
                  nodeContext.breakBefore = breakAtTheEdge;
                }
                loopFrame.breakLoop();
                return;
              }
            }
            if (!nodeContext.after) {
              if (
                nodeContext.floatSide ||
                isAbsolutelyPositioned(nodeContext.viewNode)
              ) {
                // Save break-after:avoid* value at before the float
                // (Fix for issue #904), or before a `position: absolute`
                // element, after which a break may be saved
                // (see startsLineAfterOutOfFlow(), Issue #2296)
                this.breakAtTheEdgeBeforeFloat = Break.isAvoidBreakValue(
                  breakAtTheEdge,
                )
                  ? breakAtTheEdge
                  : null;
              }
              if (
                nodeContext.viewNode?.nodeType === 1 &&
                // The offsets are calculated from the position in the source
                // document, which a node in a shadow tree (e.g. of a
                // pseudo-element) is not in.
                !nodeContext.shadowContext
              ) {
                // (Issue #2356)
                if (
                  LayoutHelper.hasNonRootMultiColumnStyle(
                    nodeContext.viewNode as Element,
                  )
                ) {
                  this.updateBlockSizeReductionForRepetitiveElements(
                    nodeContext,
                    false,
                  );
                } else if (
                  this.repetitiveElementsBlockSizeReduction &&
                  !nodeContext.inline
                ) {
                  this.updateBlockSizeReductionForRepetitiveElements(
                    nodeContext,
                    true,
                  );
                }
              }
              if (layoutProcessor) {
                if (layoutProcessor.startNonInlineElementNode(nodeContext)) {
                  break;
                }
              }
              const clearNodeContext =
                VtreeImpl.asClearNodeContext(nodeContext);
              if (clearNodeContext) {
                // clear
                if (
                  this.applyClearance(clearNodeContext) &&
                  leadingEdge &&
                  this.breakPositions.length === 0
                ) {
                  this.saveEdgeBreakPosition(
                    nodeContext.copy(),
                    breakAtTheEdge,
                    false,
                  );
                }
              }
              LayoutHelper.limitMultiColumnBlockSize(
                nodeContext.viewNode,
                this,
              );
              if (
                nodeContext.parent?.flexBreaks === "items" &&
                !LayoutHelper.isOutOfFlow(nodeContext.viewNode)
              ) {
                // until the item ends (see restoreEndMargin)
                Break.setMarginDiscardFlag(
                  nodeContext.viewNode as Element,
                  "block-end",
                );
              }
              if (nodeContext.flexBreaks && leadingEdge) {
                this.limitMinBlockSize(nodeContext.viewNode as HTMLElement);
              }
              // Check break opportunity between anonymous block box and block-level box
              // (Issue #611)
              const floatsBefore: Element[] = [];
              if (
                !nodeContext.inline &&
                !nodeContext.repeatOnBreak &&
                // A position: absolute or fixed element is not a block-level
                // box between anonymous block boxes: inline content after it
                // continues the same line, so a break before it would split
                // that line. (Issue #2285)
                (!!nodeContext.floatSide ||
                  !LayoutHelper.isPositionedOutOfFlow(nodeContext.viewNode)) &&
                (lastAfterNodeContext
                  ? LayoutHelper.findAncestorSpecialInlineNodeContext(
                      lastAfterNodeContext,
                    )
                  : this.breakPositions.at(-1) instanceof BoxBreakPosition ||
                    // When lastAfterNodeContext is null (no in-flow
                    // trailing edge, e.g. after CSS floats converted to
                    // position:absolute) and no block-level leading edges
                    // were encountered, save a break position at the
                    // block-level element. This parallels the inline text
                    // break opportunity above. (Issue #1786)
                    // As above, only when the content starts a line after
                    // the out-of-flow elements: e.g., after a
                    // `position: absolute` element at the start of a list
                    // item, a break here would leave an empty fragment (a
                    // lone list marker). (Issue #2285, #2296)
                    // A float can be in inline boxes, e.g., a link around
                    // each image of a gallery. (Issue #2506)
                    (!leadingEdge &&
                      (this.isCssFloat(nodeContext)
                        ? leadingEdgeContexts.every((nc) => nc.inline)
                        : leadingEdgeContexts.length === 0) &&
                      this.startsLineAfterOutOfFlow(nodeContext, floatsBefore)))
              ) {
                // A break before a float in the middle of a line would divide
                // the line, so it is the last resort. (Issue #2743)
                const breakBefore = this.checkFloatInLine(nodeContext)
                  ? "avoid"
                  : nodeContext.breakBefore;
                this.saveEdgeBreakPosition(
                  nodeContext.copy(),
                  // Include `break-before: avoid*` of the box, which is
                  // merged into breakAtTheEdge only below. (Issue #2296)
                  Break.isAvoidBreakValue(breakBefore)
                    ? Break.resolveEffectiveBreakValue(
                        breakAtTheEdge,
                        breakBefore,
                      )
                    : breakAtTheEdge,
                  false,
                  false,
                  floatsBefore,
                );
              }
              if (
                !this.isBFC(nodeContext.formattingContext) ||
                RepetitiveElement.isInstanceOfRepetitiveElementsOwnerFormattingContext(
                  nodeContext.formattingContext,
                ) ||
                this.asFloatNodeContext(nodeContext) !== null ||
                nodeContext.flexContainer ||
                // Check empty block box (Issue #749)
                (!nodeContext.nodeShadow &&
                  !(nodeContext.sourceNode as Element).firstElementChild &&
                  VtreeImpl.canIgnore(
                    nodeContext.sourceNode.firstChild,
                    nodeContext.whitespace,
                  ))
              ) {
                // new formatting context, or float or flex container,
                // or empty block box (unbreakable)
                leadingEdgeContexts.push(rendered.copy());
                const breakAfterPrevious = breakAtTheEdge;
                setBreakAtTheEdge(nodeContext.breakBefore);
                suppressWeakerLeadingColumnBreaks(nodeContext);
                consumeSatisfiedLeadingColumnBreak(nodeContext);
                if (
                  nodeContext.parent?.flexBreaks === "lines" &&
                  !LayoutHelper.isOutOfFlow(rendered.viewNode)
                ) {
                  if (this.isInFlexLine(rendered.viewNode as Element, false)) {
                    this.flexItemEdge = {
                      nodeContext: leadingEdgeContexts[0],
                      breakAfterPrevious,
                    };
                    if (Break.isForcedBreakValue(breakAtTheEdge)) {
                      // See the end of the item.
                      breakAtTheEdge = null;
                      (rendered.viewNode as HTMLElement).style.breakBefore = "";
                    }
                  } else {
                    this.flexItemEdge = null;
                    this.flexLineStart = leadingEdge
                      ? null
                      : leadingEdgeContexts[0];
                  }
                }

                // check if a forced break must occur before the block.
                if (needForcedBreak()) {
                  processForcedBreak(rendered);
                } else if (overflowBeforeRejectedNode()) {
                  // overflow (Issue #2303)
                } else if (
                  checkOverflowAndSaveBreakBeforeContent() ||
                  !this.layoutConstraint.allowLayout(nodeContext)
                ) {
                  // overflow
                  nodeContext = (
                    this.stopAtOverflow
                      ? lastAfterNodeContext || nodeContext
                      : nodeContext
                  ).modify();
                  nodeContext.overflow = true;
                }
                loopFrame.breakLoop();
                return;
              }
            }
            const elementContext = VtreeImpl.asElementNodeContext(rendered);
            if (!elementContext) {
              // not an element
              break;
            }
            const viewElement = elementContext.viewNode as HTMLElement;
            const style = viewElement.style;
            if (nodeContext.after) {
              // Fix multi-column box with `column-fill: auto` (Issue #1720, #1758)
              LayoutHelper.fixAutoFillMultiColumnBox(viewElement, this);

              if (
                nodeContext.floatSide ||
                isAbsolutelyPositioned(nodeContext.viewNode)
              ) {
                // Restore break-after:avoid* value at before the float
                // (Fix for issue #904) or the positioned element (Issue #2296)
                breakAtTheEdge =
                  breakAtTheEdge ?? this.breakAtTheEdgeBeforeFloat;
                this.breakAtTheEdgeBeforeFloat = null;
              }
              const element = nodeContext.sourceNode as Element;
              // Make breakable after svg and math elements
              // (Fix for issue #750)
              if (
                !nodeContext.parent?.flexBreaks &&
                (element.localName === "svg" ||
                  element.localName === "math" ||
                  element.getAttribute("data-math-typeset") === "true")
              ) {
                onStartEdges = false;
                lastAfterNodeContext = elementContext.copy();
                trailingEdgeContexts.push(lastAfterNodeContext);
                breakAtTheEdge = null;
                setBreakAtTheEdge(nodeContext.breakAfter);
                suppressWeakerTrailingColumnBreaks(nodeContext);
                this.checkOverflowAndSaveEdgeAndBreakPosition(
                  lastAfterNodeContext,
                  null,
                  !this.stopAtOverflow,
                  breakAtTheEdge,
                );
                break;
              }
              // Skip an empty inline box at the start of a block
              // (An anonymous block consisting entirely of
              // collapsible white space is removed from the rendering tree)
              if (nodeContext.inline) {
                break;
              }
              if (layoutProcessor) {
                if (
                  layoutProcessor.afterNonInlineElementNode(
                    nodeContext,
                    this.stopAtOverflow,
                  )
                ) {
                  break;
                }
              }

              // Trailing edge
              if (onStartEdges) {
                // Running elements (position:running() rendered as
                // position:fixed) should not end the leading edge sequence.
                // Their trailing edges must not reset leadingEdge, otherwise
                // the next in-flow element's forced break would be treated
                // as a mid-page break. Only skip position:fixed, not
                // position:absolute. (Issue #1833, #1869, #1870)
                if (LayoutHelper.isFixedPositioned(nodeContext.viewNode)) {
                  break;
                }
                // finished going through all starting edges of the box.
                // check if a forced break must occur before the block.
                if (needForcedBreak()) {
                  processForcedBreak(elementContext);
                  loopFrame.breakLoop();
                  return;
                }
                if (overflowBeforeRejectedNode()) {
                  // (Issue #2303)
                  loopFrame.breakLoop();
                  return;
                }

                // since a break did not occur, move to the next edge. this
                // edge is no longer the leading edge.
                leadingEdgeContexts = [];
                leadingEdge = false;
                atUnforcedBreak = false;
                breakAtTheEdge = null;
              }
              onStartEdges = false; // we are now on end edges.
              this.keepMarginAfterClearance(viewElement);
              if (
                nodeContext.parent?.flexBreaks === "items" &&
                !LayoutHelper.isOutOfFlow(viewElement)
              ) {
                this.restoreEndMargin(viewElement);
              } else if (
                this.flexItemEdge &&
                nodeContext.parent?.flexBreaks === "lines" &&
                !LayoutHelper.isOutOfFlow(viewElement)
              ) {
                const { flexItemEdge } = this;
                this.flexItemEdge = null;
                breakAtTheEdge = nodeContext.breakBefore;
                if (this.isInFlexLine(viewElement, false)) {
                  // The breaks before and after an item in the line are before
                  // and after the line. (Issue #2442)
                  nodeContext.breakAfter = Break.resolveEffectiveBreakValue(
                    flexItemEdge.breakAfterPrevious,
                    nodeContext.breakAfter,
                  );
                } else {
                  this.flexLineStart = flexItemEdge.nodeContext;
                  breakAtTheEdge = Break.resolveEffectiveBreakValue(
                    flexItemEdge.breakAfterPrevious,
                    breakAtTheEdge,
                  );
                }
                if (
                  this.flexLineStart &&
                  Break.isForcedBreakValue(breakAtTheEdge)
                ) {
                  leadingEdgeContexts = [this.flexLineStart];
                  this.nodeContextOverflowingDueToRepetitiveElements = null;
                  processForcedBreak(elementContext);
                  loopFrame.breakLoop();
                  return;
                }
                breakAtTheEdge = null;
              }
              if (this.isFloatPlacedByBrowser(nodeContext)) {
                if (viewElement.contains(lastAfterNodeContext?.viewNode)) {
                  // The end of the contents of the float is not in the flow.
                  lastAfterNodeContext = null;
                  trailingEdgeContexts = [];
                }
                const floatAfterEdge = this.getClientRectAfterEdge(viewElement);
                if (this.isOverflown(floatAfterEdge)) {
                  const isZeroBlockSizeRegion = this.isZeroBlockSizeRegion();
                  const isFirst = this.breakPositions.length === 0;
                  if (
                    this.isTallerThanColumn(viewElement) &&
                    !LayoutHelper.isDividedFloat(viewElement) &&
                    this.isBreakableFloat(nodeContext, 0)
                  ) {
                    // Lay out the float again, so that it can be divided also
                    // inside a paragraph. (Issue #2500)
                    this.removeBreakPositionsInside(viewElement);
                    this.resetFloatToDivide(viewElement);
                    this.isFloatRestarted = true;
                    nodeContext = nodeContext.modify();
                    nodeContext.after = false;
                    loopFrame.breakLoop();
                    return;
                  }
                  if (
                    this.stopAtOverflow &&
                    (!isFirst || isZeroBlockSizeRegion)
                  ) {
                    // As in layoutFloat(), the first one is accepted even if it
                    // overflows, except in a zero block-size region.
                    nodeContext = nodeContext.modify();
                    nodeContext.after = false;
                    nodeContext.overflow = true;
                    loopFrame.breakLoop();
                    return;
                  }
                }
                this.updateMaxReachedAfterEdge(floatAfterEdge);
              }
              // Do not use CSS-positioned out-of-flow elements
              // (absolute/fixed positioned and CSS floated elements) as
              // lastAfterNodeContext, since their edge positions are not
              // in the block flow and would prevent correct overflow
              // detection. (Issue #1775)
              // Note: Use isCssOutOfFlow() instead of isOutOfFlow() to
              // allow special marker elements (e.g. page float anchors)
              // which are positioned in normal flow and are needed for
              // break position tracking. (Issue #1790)
              if (!LayoutHelper.isCssOutOfFlow(elementContext.viewNode)) {
                lastAfterNodeContext = elementContext.copy();
                trailingEdgeContexts.push(lastAfterNodeContext);
                if (nodeContext.flexContainer) {
                  // It has been laid out as a whole, and its overflow would be
                  // ignored at a forced break after it. (Issue #627)
                  this.checkOverflowAndSaveEdge(lastAfterNodeContext, null);
                }
              }
              setBreakAtTheEdge(nodeContext.breakAfter);
              suppressWeakerTrailingColumnBreaks(nodeContext);
              if (
                style &&
                !LayoutHelper.isOutOfFlow(nodeContext.viewNode) &&
                this.hasNonZeroBlockEndInset(style)
              ) {
                // Non-zero trailing inset.
                // Margins don't collapse across non-zero borders and
                // paddings.
                trailingEdgeContexts = lastAfterNodeContext
                  ? [lastAfterNodeContext]
                  : [];
              }
            } else {
              // Leading edge
              leadingEdgeContexts.push(elementContext.copy());
              setBreakAtTheEdge(nodeContext.breakBefore);
              suppressWeakerLeadingColumnBreaks(nodeContext);
              consumeSatisfiedLeadingColumnBreak(nodeContext);

              // Prevent unnecessary blank pages by removing unnecessary forced column breaks
              if (
                lastAfterNodeContext &&
                Break.isForcedBreakValue(breakAtTheEdge)
              ) {
                LayoutHelper.clearForcedColumnBreaks(
                  lastAfterNodeContext.viewNode,
                  elementContext.viewNode,
                );
              }

              if (
                !rejectedEdge &&
                // A rejection at a forced break used to lose the break, so it
                // was not checked there (Issue #722), but then a held
                // target-counter() target can move earlier forever. It now
                // keeps the break (see overflowBeforeRejectedNode, Issue #2361).
                (this.stopAtOverflow ||
                  (nodeContext.pageType !== undefined &&
                    nodeContext.pageType != nodeContext.parent?.pageType) || // Fix for issue #771
                  !Break.isForcedBreakValue(breakAtTheEdge)) &&
                !this.layoutConstraint.allowLayout(nodeContext)
              ) {
                if (this.stopAtOverflow) {
                  // The layout constraint (e.g. a target-counter() target
                  // not yet allowed on this page) rejects this node. Go on
                  // through the leading edges, and overflow before this node
                  // only if no forced break is found there: an overflow
                  // would lose the break type, e.g. the blank page of a
                  // `break-before: recto` on this node or its first child.
                  // (Issue #2303)
                  rejectedEdge = {
                    nodeContext,
                    lastAfterNodeContext,
                    breakAtTheEdge,
                    breakPositionCount: this.breakPositions.length,
                  };
                } else {
                  this.checkOverflowAndSaveEdgeAndBreakPosition(
                    lastAfterNodeContext,
                    null,
                    true,
                    breakAtTheEdge,
                  );
                  nodeContext = nodeContext.modify();
                  nodeContext.overflow = true;
                }
              }
              if (LayoutHelper.isMediaElement(viewElement)) {
                // elements that have inherent content
                // check if a forced break must occur before the block.
                if (needForcedBreak()) {
                  processForcedBreak(elementContext);
                } else if (overflowBeforeRejectedNode()) {
                  // overflow (Issue #2303)
                } else if (checkOverflowAndSaveBreakBeforeContent()) {
                  // overflow
                  nodeContext = (
                    this.stopAtOverflow
                      ? lastAfterNodeContext || nodeContext
                      : nodeContext
                  ).modify();
                  nodeContext.overflow = true;
                }
                loopFrame.breakLoop();
                return;
              }
              if (style && this.hasNonZeroBlockStartInset(style)) {
                // Non-zero leading inset
                atUnforcedBreak = false;
                trailingEdgeContexts = [];
              }
              onStartEdges = true; // we are now on starting edges.
            }
          } while (false); // End of block of code to use break

          const nextResult = this.nextInTree(nodeContext, atUnforcedBreak);
          if (nextResult.isPending()) {
            nextResult.then((nodeContextParam) => {
              nodeContext = nodeContextParam;
              loopFrame.continueLoop();
            });
            return;
          } else {
            nodeContext = nextResult.get();
          }
        }

        if (overflowBeforeRejectedNode()) {
          // (Issue #2303)
        } else if (
          this.checkOverflowAndSaveEdgeAndBreakPosition(
            lastAfterNodeContext,
            trailingEdgeContexts,
            !this.stopAtOverflow,
            breakAtTheEdge,
          )
        ) {
          if (lastAfterNodeContext && this.stopAtOverflow) {
            nodeContext = lastAfterNodeContext.modify();
            nodeContext.overflow = true;
          } else {
            // TODO: what to return here??
          }
        } else if (Break.isForcedBreakValue(breakAtTheEdge)) {
          this.pageBreakType = breakAtTheEdge;
        }
        loopFrame.breakLoop();
      })
      .then(() => {
        if (lastAfterNodeContext) {
          this.lastAfterPosition = lastAfterNodeContext.toNodePosition();
        } else if (this.pageBreakType && !leadingEdge) {
          // The break is right after e.g. text, which must not be laid out
          // again from the last position. (Issue #2961)
          this.lastAfterPosition = null;
        }
        frame.finish(nodeContext);
      });
    return frame.result();
  }

  /**
   * Skips non-renderable positions until it hits the end of the flow or some
   * renderable content. Returns the nodeContext that was passed in if some
   * content remains and null if all content could be skipped.
   */
  skipTailEdges(
    initialNodeContext: Vtree.NodeContext,
  ): Task.Result<Vtree.NodeContext | null> {
    let nodeContext: Vtree.NodeContext | null = initialNodeContext;
    let resultNodeContext: Vtree.NodeContext | null = nodeContext.copy();
    const frame: Task.Frame<Vtree.NodeContext | null> =
      Task.newFrame("skipEdges");
    let breakAtTheEdge: string | null = null;
    let onStartEdges = false;
    frame
      .loopWithFrame((loopFrame) => {
        while (nodeContext) {
          // A code block to be able to use break. Break moves to the next
          // node position.
          do {
            if (!nodeContext.viewNode) {
              // Non-displayable content, skip
              break;
            }
            if (nodeContext.inline && nodeContext.viewNode.nodeType != 1) {
              if (
                VtreeImpl.canIgnore(
                  nodeContext.viewNode,
                  nodeContext.whitespace,
                )
              ) {
                // Ignorable text content, skip
                break;
              }
              if (!nodeContext.after) {
                // Leading edge of non-empty block -> finished going through
                // all starting edges of the box
                if (Break.isForcedBreakValue(breakAtTheEdge)) {
                  this.pageBreakType = breakAtTheEdge;
                }
                loopFrame.breakLoop();
                return;
              }
            }
            if (!nodeContext.after) {
              if (
                this.asFloatNodeContext(nodeContext) !== null ||
                nodeContext.flexContainer
              ) {
                // float or flex container (unbreakable)
                breakAtTheEdge = Break.resolveEffectiveBreakValue(
                  breakAtTheEdge,
                  nodeContext.breakBefore,
                );

                // check if a forced break must occur before the block.
                if (Break.isForcedBreakValue(breakAtTheEdge)) {
                  this.pageBreakType = breakAtTheEdge;
                }
                loopFrame.breakLoop();
                return;
              }
            }
            if (nodeContext.viewNode.nodeType != 1) {
              // not an element
              break;
            }
            const viewElement = nodeContext.viewNode as HTMLElement;
            const style = viewElement.style;
            if (nodeContext.after) {
              // Preserve an enclosing box's block-end decoration if it
              // would be clipped after adding the repeated headers and
              // footers. The initial box is already placed. When resuming
              // after it, there is no view node and the scan must advance.
              if (
                initialNodeContext.viewNode &&
                nodeContext !== initialNodeContext &&
                !onStartEdges &&
                !nodeContext.inline &&
                !LayoutHelper.isOutOfFlow(viewElement) &&
                this.hasNonZeroBlockEndInset(
                  this.clientLayout.getElementComputedStyle(viewElement),
                )
              ) {
                const edge = LayoutHelper.calculateEdge(
                  nodeContext,
                  this.clientLayout,
                  0,
                  this.writingMode,
                );
                const { current } = BreakPosition.calculateOffset(
                  nodeContext,
                  this.collectElementsOffset(),
                );
                if (this.isOverflown(edge + this.getBoxDir() * current)) {
                  loopFrame.breakLoop();
                  return;
                }
              }
              // A forced break at the end of the flow must not fire while
              // passing consecutive closing edges (Issue #599).
              if (onStartEdges) {
                // finished going through all starting edges of the box.
                // check if a forced break must occur before the block.
                if (Break.isForcedBreakValue(breakAtTheEdge)) {
                  this.pageBreakType = breakAtTheEdge;
                  loopFrame.breakLoop();
                  return;
                }

                // since a break did not occur, move to the next edge.
                breakAtTheEdge = null;
              }
              onStartEdges = false; // we are now on end edges.
              breakAtTheEdge = Break.resolveEffectiveBreakValue(
                breakAtTheEdge,
                nodeContext.breakAfter,
              );
            } else {
              // Leading edge
              breakAtTheEdge = Break.resolveEffectiveBreakValue(
                breakAtTheEdge,
                nodeContext.breakBefore,
              );
              if (LayoutHelper.isMediaElement(viewElement)) {
                // elements that have inherent content
                // check if a forced break must occur before the block.
                if (Break.isForcedBreakValue(breakAtTheEdge)) {
                  this.pageBreakType = breakAtTheEdge;
                }
                loopFrame.breakLoop();
                return;
              }
              if (style && this.hasNonZeroBlockStartInset(style)) {
                // Non-zero leading inset
                loopFrame.breakLoop();
                return;
              }
              onStartEdges = true;
            }
          } while (false); // End of block of code to use break

          const nextResult = this.layoutContext.nextInTree(nodeContext);
          if (nextResult.isPending()) {
            nextResult.then((nodeContextParam) => {
              nodeContext = nodeContextParam;
              loopFrame.continueLoop();
            });
            return;
          } else {
            nodeContext = nextResult.get();
          }
        }
        resultNodeContext = null;
        loopFrame.breakLoop();
      })
      .then(() => {
        frame.finish(resultNodeContext);
      });
    return frame.result();
  }

  layoutFloatOrFootnote(
    nodeContext: Vtree.FloatNodeContext,
  ): Task.Result<Vtree.NodeContext | null> {
    if (
      PageFloats.isPageFloat(nodeContext.floatReference) ||
      nodeContext.floatSide === "footnote"
    ) {
      // When inside a page float area, the float element that generated
      // this area is laid out as content. Its float/footnote CSS properties
      // must not trigger another page float layout (which would create
      // infinite recursion). Only skip processing for the generating element
      // itself; genuinely nested floats/footnotes are allowed. (Issue #1784)
      const generatingNodePosition =
        this.pageFloatLayoutContext.generatingNodePosition;
      if (
        generatingNodePosition &&
        nodeContext.sourceNode === generatingNodePosition.steps[0].node
      ) {
        const nodeContextMod: Vtree.NodeContext = nodeContext.modify();
        nodeContextMod.floatSide = null;
        nodeContextMod.floatReference = PageFloats.FloatReference.INLINE;
        nodeContextMod.clearSide = null;
        if (this.isBreakable(nodeContextMod)) {
          return this.layoutBreakableBlock(nodeContextMod);
        } else {
          return this.layoutUnbreakable(nodeContextMod);
        }
      }
      return this.layoutPageFloat(nodeContext);
    } else {
      return this.layoutFloat(nodeContext);
    }
  }

  /**
   * Layout next portion of the source.
   */
  layoutNext(
    nodeContext: Vtree.NodeContext,
    leadingEdge: boolean,
    forcedBreakValue?: string | null,
  ): Task.Result<Vtree.NodeContext> {
    const frame: Task.Frame<Vtree.NodeContext> = Task.newFrame("layoutNext");
    if (this.isFloatRestarted) {
      // Forced breaks at the start of the float are already satisfied.
      this.isFloatRestarted = false;
      leadingEdge = true;
    }
    this.skipEdges(nodeContext, leadingEdge, forcedBreakValue || null).then(
      (nodeContextParam) => {
        nodeContext = nodeContextParam as Vtree.NodeContext;
        if (
          !nodeContext ||
          this.pageBreakType ||
          this.stopByOverflow(nodeContext)
        ) {
          // finished all content, explicit page break or overflow (automatic
          // page break)
          this.clearPendingFloats();
          frame.finish(nodeContext);
        } else if (this.isFloatRestarted) {
          // Lay out the float again from its start (Issue #2500)
          frame.finish(nodeContext);
        } else if (
          !nodeContext.after &&
          Table.isInstanceOfTableFormattingContext(
            nodeContext.formattingContext,
          ) &&
          this.isZeroBlockSizeRegion()
        ) {
          // A table never fits in a zero block-size region. Treat it as
          // overflow before table layout, whose cell fragmentation does not
          // handle a zero block size. (Issue #391)
          nodeContext = nodeContext.modify();
          nodeContext.overflow = true;
          frame.finish(nodeContext);
        } else {
          if (nodeContext.after || !this.asFloatNodeContext(nodeContext)) {
            this.resolvePendingPositions(nodeContext);
          } else {
            // The float is placed at the current position of its parent.
            this.resolvePendingClearances();
          }
          const formattingContext = nodeContext.formattingContext;
          const layoutProcessor =
            new LayoutProcessor.LayoutProcessorResolver().find(
              formattingContext,
            );
          layoutProcessor
            .layout(nodeContext, this, leadingEdge)
            .thenFinish(frame);
        }
      },
    );
    return frame.result();
  }

  clearOverflownViewNodes(
    nodeContext: Vtree.NodeContext | null,
    removeSelf: boolean,
  ): void {
    if (!nodeContext) {
      return;
    }
    for (
      let parent: Vtree.NodeContext | null = nodeContext.parent;
      nodeContext;
      nodeContext = parent, parent = parent ? parent.parent : null
    ) {
      const formattingContext = (parent || nodeContext).formattingContext;
      const layoutProcessor =
        new LayoutProcessor.LayoutProcessorResolver().find(formattingContext);
      layoutProcessor.clearOverflownViewNodes(
        this,
        parent,
        nodeContext,
        removeSelf,
      );
      removeSelf = false;
    }
  }

  private measure(): GeometryUtil.Band[] {
    // Also restore the position of the element. (Issue #2965)
    this.restoreColumnBlockSize();
    Base.setCSSProperty(this.element, "width", `${this.width}px`);
    Base.setCSSProperty(this.element, "height", `${this.height}px`);
    // Use a probe element to measure the content area via
    // getBoundingClientRect(). We cannot query the container element directly
    // because that would include padding (border-box), and we need content-box
    // coordinates. We also cannot simply compute these from stored CSS property
    // values (e.g. getInnerRect()) because layout calculations throughout the
    // engine compare against getBoundingClientRect() values from content
    // elements, and there can be sub-pixel differences between computed values
    // and actual browser-rendered positions, which would break float
    // positioning and overflow detection.
    const probe = this.element.ownerDocument.createElement("div");
    probe.style.position = "absolute";
    probe.style.top = `${this.paddingTop}px`;
    probe.style.right = `${this.paddingRight}px`;
    probe.style.bottom = `${this.paddingBottom}px`;
    probe.style.left = `${this.paddingLeft}px`;
    this.element.appendChild(probe);
    const columnBBox = this.clientLayout.getElementClientRect(probe);
    this.element.removeChild(probe);
    const offsetX = this.originX + this.left + this.getInsetLeft();
    const offsetY = this.originY + this.top + this.getInsetTop();
    const box = new GeometryUtil.Rect(
      offsetX,
      offsetY,
      offsetX + this.width,
      offsetY + this.height,
    );
    this.startEdge = columnBBox ? this.getStartEdge(columnBBox) : 0;
    this.endEdge = columnBBox ? this.getEndEdge(columnBBox) : 0;
    this.beforeEdge = columnBBox ? this.getBeforeEdge(columnBBox) : 0;
    this.afterEdge = columnBBox ? this.getAfterEdge(columnBBox) : 0;
    this.leftFloatEdge = this.beforeEdge;
    this.rightFloatEdge = this.beforeEdge;
    this.bottommostFloatTop = this.beforeEdge;
    this.leavesFloatsToBrowser = false;
    this.isFloatRestarted = false;
    this.footnoteEdge = this.afterEdge;
    return GeometryUtil.shapesToBands(
      box,
      [this.getInnerShape()],
      this.getExclusions(),
      8,
      this.snapHeight,
      this.vertical,
      this.getBoxDir(),
    );
  }

  /**
   * Re-measure a column whose geometry changed after construction, refreshing
   * bands and exclusion floats and resetting the layout-pass state.
   */
  private remeasure(): void {
    this.chunkPositions = [];
    this.clearPendingFloats();
    this.exclusionBands = this.measure();
    this.floatSpacers = [];
    this.createFloats();
    this.bands = this.getInitialFloatBands();
    this.computedBlockSize = 0;
    this.overflown = false;
    this.pageBreakType = null;
    this.pushedOutByStartMargin = false;
    this.lastAfterPosition = null;
    this.lastLineStride = 0;
  }

  /**
   * Whether the text node at the break moves to the next fragment, so that it
   * has to be removed. finishBreak() keeps it, as at a break inside text, and
   * it would remain in this fragment while the next fragment starts with it.
   * (Issue #2285)
   */
  isBreakBeforeText(breakPosition: Layout.BreakPosition): boolean {
    return this.breakBeforeTextPositions.has(breakPosition);
  }

  /**
   * Save the potential breaking position at the edge. Should, in general, save
   * "after" position but only after skipping all of the "before" ones and
   * getting to the non-empty content (to get breakAtEdge right).
   * @param breakBeforeText whether the break is before a text node (see
   *     breakBeforeTextPositions).
   * @param floatsBefore the CSS floats right before the content at the break
   *     (see floatsBeforeBreakPositions).
   * @param edge the edge measured at the position, if any (see
   *     EdgeBreakPosition#edgeWhenSaved).
   */
  saveEdgeBreakPosition(
    position: Vtree.NodeContext,
    breakAtEdge: string | null,
    overflows: boolean,
    breakBeforeText: boolean = false,
    floatsBefore: Element[] | null = null,
    edge: number = NaN,
  ): void {
    const copy = position.copy();
    const layoutProcessor = new LayoutProcessor.LayoutProcessorResolver().find(
      position.formattingContext,
    );
    const clonedPaddingBorder = this.calculateClonedPaddingBorder(copy);
    const bp = layoutProcessor.createEdgeBreakPosition(
      copy,
      breakAtEdge,
      overflows,
      this.computedBlockSize + clonedPaddingBorder,
    );
    bp.edgeWhenSaved = edge + clonedPaddingBorder;
    this.breakPositions.push(bp);
    if (breakBeforeText) {
      this.breakBeforeTextPositions.add(bp);
    }
    if (floatsBefore?.length) {
      this.floatsBeforeBreakPositions.set(bp, floatsBefore);
    }
  }

  /**
   * @param checkPoints array of breaking points for breakable block
   */
  saveBoxBreakPosition(checkPoints: Vtree.RenderedNodeContext[]): void {
    let penalty = checkPoints[0].breakPenalty;
    if (penalty) {
      // Fix for issue #546
      let block: Vtree.NodeContext = checkPoints[0];
      while (block.parent && block.inline) {
        block = block.parent;
      }
      penalty = block.breakPenalty;
    }
    const bp = new BoxBreakPosition(checkPoints, penalty);
    this.breakPositions.push(bp);
  }

  updateMaxReachedAfterEdge(afterEdge: number) {
    if (!isNaN(afterEdge)) {
      const size = this.getBoxDir() * (afterEdge - this.beforeEdge);
      this.computedBlockSize = Math.max(size, this.computedBlockSize);
    }
  }

  /**
   * @param chunkPosition starting position.
   * @return holding end position.
   */
  layout(
    chunkPosition: Vtree.ChunkPosition,
    leadingEdge: boolean,
    breakAfter?: string | null,
  ): Task.Result<Vtree.ChunkPosition | null> {
    this.chunkPositions.push(chunkPosition); // So we can re-layout this column later
    if (chunkPosition.primary.after) {
      this.lastAfterPosition = chunkPosition.primary;
    }
    if (this.stopAtOverflow && this.overflown) {
      return Task.newResult(chunkPosition as Vtree.ChunkPosition);
    }
    if (this.isZeroBlockSizeRegion()) {
      if (Column.isAtOrInsideTable(chunkPosition.primary)) {
        // A table, or the rest of a fragmented table, never fits here. Leave
        // the position untouched so that no table fragment is finished.
        return Task.newResult(chunkPosition as Vtree.ChunkPosition);
      }
      // A zero block-size region (e.g., an EAL partition with `height: 0`)
      // can still hold zero block-size content, such as empty blocks before a
      // forced break, but must never take non-fitting content. (Issue #391)
      this.forceNonfitting = false;
    } else if (!this.pseudoParent && this.isFullWithPageFloats()) {
      // Not for a table cell, whose break positions are always searched for,
      // even if the page is going to be laid out again. (Issue #2967)
      if (
        chunkPosition.primary.after &&
        chunkPosition.primary.steps.length === 1
      ) {
        // End of contents
        return Task.newResult<Vtree.ChunkPosition | null>(null);
      } else {
        return Task.newResult(chunkPosition as Vtree.ChunkPosition);
      }
    }

    // Enable page/column breaking using the browser's multi-column feature.
    LayoutHelper.setBrowserColumnBreaking(this);

    const frame: Task.Frame<Vtree.ChunkPosition | null> =
      Task.newFrame("layout");

    // ------ start the column -----------
    this.openAllViews(chunkPosition.primary).then((nodeContext) => {
      for (let nc = nodeContext; nc; nc = nc.parent) {
        LayoutHelper.limitMultiColumnBlockSize(nc.viewNode, this);
      }
      const initialNodeContext = nodeContext.viewNode
        ? nodeContext.copy()
        : null;
      const retryer = new ColumnLayoutRetryer(leadingEdge, breakAfter);
      const nextInTreeListener = (evt) => {
        if (evt.nodeContext.viewNode) {
          retryer.firstNodeContext ??= evt.nodeContext;
        }
      };
      if (!initialNodeContext) {
        this.layoutContext.addEventListener("nextInTree", nextInTreeListener);
      }
      retryer.layout(nodeContext, this).then((nodeContextParam) => {
        this.layoutContext.removeEventListener(
          "nextInTree",
          nextInTreeListener,
        );
        this.doFinishBreak(
          nodeContextParam,
          retryer.context.overflownNodeContext,
          initialNodeContext ?? retryer.firstNodeContext,
          retryer.initialComputedBlockSize,
        ).then((positionAfter) => {
          // The repeated elements are inserted now (Issue #2356)
          this.resetBlockSizeReductionForRepetitiveElements();
          let cont: Task.Result<boolean>;
          if (!this.pseudoParent) {
            cont = this.doFinishBreakOfFragmentLayoutConstraints(positionAfter);
          } else {
            // The value is never read. This result only sequences the steps.
            cont = Task.newResult(true);
          }
          cont.then(() => {
            if (!this.pseudoParent) {
              // For the PDF output (Issue #2362)
              LayoutHelper.displayTableHeadersAndFootersAsRowGroups(
                this.element,
              );
            }
            if (
              LayoutHelper.isUsingBrowserColumnBreaking(this) ||
              this.element.hasAttribute("data-viv-end-annotations")
            ) {
              this.element.removeAttribute("data-viv-end-annotations");
              // Fix multi-column boxes with `column-fill: auto` (Issue #1720, #1758)
              LayoutHelper.fixAutoFillMultiColumnBoxes(this);

              // Unset browser's multi-column (Issue #1637, #1747)
              LayoutHelper.finishBrowserColumnBreaking(this);
              RubyEmphasis.finishAnnotationLayout(
                this.element,
                this.clientLayout,
              );
            }
            // Restore root column block-size if it was reduced by
            // footnotes/block-end-page-floats and table/multicol issue
            // workaround (Issue #1662, #1460).
            this.restoreColumnBlockSize();
            if (this.pageFloatLayoutContext.isInvalidated()) {
              frame.finish(null);
              return;
            }
            if (!positionAfter) {
              frame.finish(null);
            } else {
              this.overflown = true;
              const result = new VtreeImpl.ChunkPosition(
                positionAfter.toNodePosition(),
              );
              frame.finish(result);
            }
          });
        });
      });
    });
    return frame.result();
  }

  isFullWithPageFloats(): boolean {
    return this.pageFloatLayoutContext.isColumnFullWithPageFloats(this);
  }

  /**
   * Whether the position is at the start of a table or inside a table.
   */
  private static isAtOrInsideTable(position: Vtree.NodePosition): boolean {
    return position.steps.some(
      (step, i) =>
        !!step.formattingContext &&
        Table.isInstanceOfTableFormattingContext(step.formattingContext) &&
        // The position just after a whole table is outside the table.
        (i > 0 || !position.after),
    );
  }

  /**
   * Whether this is a page-level region whose own block size is zero, as
   * opposed to one whose space is used up by page floats.
   */
  private isZeroBlockSizeRegion(): boolean {
    return (
      (this.vertical ? this.width : this.height) === 0 &&
      !this.pseudoParent &&
      !this.isFootnote &&
      !(this instanceof PageFloatArea)
    );
  }

  getMaxBlockSizeOfPageFloats(): number {
    return this.pageFloatLayoutContext.getMaxBlockSizeOfPageFloats();
  }

  doFinishBreakOfFragmentLayoutConstraints(
    nodeContext: Vtree.NodeContext | null,
  ): Task.Result<boolean> {
    const frame: Task.Frame<boolean> = Task.newFrame(
      "doFinishBreakOfFragmentLayoutConstraints",
    );
    const sortedFragmentLayoutConstraints =
      this.fragmentLayoutConstraints.slice();
    sortedFragmentLayoutConstraints.sort(
      (a, b) => a.getPriorityOfFinishBreak() - b.getPriorityOfFinishBreak(),
    );
    let i = 0;
    frame
      .loop(() => {
        if (i < sortedFragmentLayoutConstraints.length) {
          const result = sortedFragmentLayoutConstraints[i++].finishBreak(
            nodeContext,
            this,
          );
          return result.thenReturn(true);
        } else {
          return Task.newResult(false);
        }
      })
      .then(() => {
        frame.finish(true);
      });
    return frame.result();
  }

  /**
   * @param nodeContext starting position.
   * @return holding end position.
   */
  doLayout(
    nodeContext: Vtree.NodeContext | null,
    leadingEdge: boolean,
    breakAfter?: string | null,
  ): Task.Result<{
    nodeContext: Vtree.NodeContext | null;
    overflownNodeContext: Vtree.NodeContext | null;
  }> {
    const frame: Task.Frame<{
      nodeContext: Vtree.NodeContext | null;
      overflownNodeContext: Vtree.NodeContext | null;
    }> = Task.newFrame("doLayout");
    let overflownNodeContext: Vtree.NodeContext | null = null;

    // ------ init backtracking list -----
    this.breakPositions = [];
    this.pageBreakTypeInCells = null;
    this.nodeContextOverflowingDueToRepetitiveElements = null;

    // ------- fill the column -------------
    frame
      .loopWithFrame((loopFrame) => {
        while (nodeContext) {
          // fill a single block
          let pending = true;
          this.layoutNext(nodeContext, leadingEdge, breakAfter || null).then(
            (nodeContextParam) => {
              leadingEdge = false;
              breakAfter = null;
              if (
                this.nodeContextOverflowingDueToRepetitiveElements &&
                this.stopAtOverflow
              ) {
                this.pageBreakType = null;
                nodeContext =
                  this.nodeContextOverflowingDueToRepetitiveElements;
                nodeContext.overflow = true;
              } else {
                nodeContext = nodeContextParam;
              }
              if (this.pageFloatLayoutContext.isInvalidated()) {
                loopFrame.breakLoop();
              } else if (this.pageBreakType) {
                // explicit page break
                if (
                  this.tableCell &&
                  nodeContext &&
                  nodeContext.display !== "table-row"
                ) {
                  // The row that the cell is in is broken here. The position
                  // before a row of a nested table is already saved.
                  this.breakPositions.push(
                    new BreakPosition.EdgeBreakPosition(
                      nodeContext.copy(),
                      this.pageBreakType,
                      false,
                      this.computedBlockSize,
                    ),
                  );
                }
                loopFrame.breakLoop(); // Loop end
              } else if (nodeContext && this.stopByOverflow(nodeContext)) {
                // overflow (implicit page break): back up and find a
                // page break
                overflownNodeContext = nodeContext;
                const breakBeforeAtomicInline =
                  this.findBreakBeforeOverflowingAtomicInline(nodeContext);
                // Break positions inside atomic inlines cost more than the
                // break before them, so only a break outside them with a
                // lower penalty (e.g. before a box with `break-inside:
                // avoid`) is preferred.
                const bp = breakBeforeAtomicInline
                  ? breakBeforeAtomicInline.penalty > 0
                    ? this.findAcceptableBreakPosition(
                        breakBeforeAtomicInline.penalty - 1,
                      )
                    : null
                  : this.findAcceptableBreakPosition();
                if (bp) {
                  nodeContext = bp.nodeContext;
                  bp.breakPosition.breakPositionChosen(this);
                  if (this.isBreakBeforeText(bp.breakPosition)) {
                    this.clearOverflownViewNodes(nodeContext, true);
                  }
                } else if (
                  breakBeforeAtomicInline &&
                  // As in findAcceptableBreakPosition(), only a zero-penalty
                  // break is allowed when non-fitting content is not forced.
                  (breakBeforeAtomicInline.penalty === 0 ||
                    this.forceNonfitting)
                ) {
                  nodeContext = breakBeforeAtomicInline.nodeContext;
                  this.clearOverflownViewNodes(nodeContext, false);
                } else {
                  nodeContext = null;
                }
                loopFrame.breakLoop(); // Loop end
              } else {
                if (pending) {
                  // Sync case
                  pending = false;
                } else {
                  // Async case
                  loopFrame.continueLoop();
                }
              }
            },
          );
          if (pending) {
            // Async case and loop end
            pending = false;
            return;
          }
        }

        // Sync case
        this.computedBlockSize += this.getOffsetByRepetitiveElements();
        loopFrame.breakLoop();
      })
      .then(() => {
        frame.finish({ nodeContext, overflownNodeContext });
      });
    return frame.result();
  }

  saveDistanceToBlockEndFloats() {
    const blockStartEdgeOfBlockEndFloats =
      this.pageFloatLayoutContext.getBlockStartEdgeOfBlockEndFloats();
    if (
      blockStartEdgeOfBlockEndFloats > 0 &&
      isFinite(blockStartEdgeOfBlockEndFloats)
    ) {
      this.blockDistanceToBlockEndFloats =
        this.getBoxDir() *
        (blockStartEdgeOfBlockEndFloats -
          this.beforeEdge -
          this.computedBlockSize);
    }
  }

  collectElementsOffset(): RepetitiveElement.ElementsOffset[] {
    const repetitiveElements: RepetitiveElement.ElementsOffset[] = [];
    for (
      let current: Column | null = this;
      current;
      current = current.pseudoParent
    ) {
      current.fragmentLayoutConstraints.forEach((constraint) => {
        if (
          RepetitiveElement.isInstanceOfRepetitiveElementsOwnerLayoutConstraint(
            constraint,
          )
        ) {
          const repetitiveElement = constraint.getRepetitiveElements();
          repetitiveElements.push(repetitiveElement);
        }
        if (
          Selectors.isInstanceOfAfterIfContinuesLayoutConstraint(constraint)
        ) {
          const repetitiveElement = constraint.getRepetitiveElements();
          repetitiveElements.push(repetitiveElement);
        }
        if (Table.isInstanceOfTableRowLayoutConstraint(constraint)) {
          constraint
            .getElementsOffsetsForTableCell(this)
            .forEach((repetitiveElement) => {
              repetitiveElements.push(repetitiveElement);
            });
        }
      });
    }
    return repetitiveElements;
  }
}

function isOverflowingEdge(
  breakPosition: Layout.BreakPosition | undefined,
): breakPosition is BreakPosition.EdgeBreakPosition {
  return (
    breakPosition instanceof BreakPosition.EdgeBreakPosition &&
    breakPosition.overflows
  );
}

/**
 * Represents a "pseudo"-column nested inside a real column.
 * This class is created to handle parallel fragmented flows (e.g. table columns
 * in a single table row). A pseudo-column behaves in the same way as the
 * original column, sharing its properties. Property changes on the
 * pseudo-column are not propagated to the original column. The LayoutContext of
 * the original column is also cloned and used by the pseudo-column, not to
 * propagate state changes of the LayoutContext caused by the pseudo-column.
 * @param column The original (parent) column
 * @param viewRoot Root element for the pseudo-column, i.e., the root of the
 *     fragmented flow.
 * @param parentNodeContext A NodeContext generating this PseudoColumn
 */
export class PseudoColumn {
  startNodeContexts: Vtree.NodeContext[] = [];
  private column: Layout.Column;
  // Issue #1854: retain the source subtree root so we can detect breaks that
  // land after the last significant node in a table-cell pseudo column.
  private readonly flowRootSourceNode: Node;
  constructor(
    column: Layout.Column,
    viewRoot: HTMLElement,
    parentNodeContext: Vtree.NodeContext,
  ) {
    this.flowRootSourceNode = parentNodeContext.sourceNode;
    this.column = Object.create(column) as Layout.Column;
    this.column.element = viewRoot;
    this.column.layoutContext = column.layoutContext.clone();
    this.column.layoutContext.ignoredAvoidBreakValue =
      column.layoutContext.ignoredAvoidBreakValue;
    this.column.stopAtOverflow = false;
    this.column.flowRootFormattingContext = parentNodeContext.formattingContext;
    this.column.pseudoParent = column;
    const parentClonedPaddingBorder =
      this.column.calculateClonedPaddingBorder(parentNodeContext);
    this.column.footnoteEdge =
      this.column.footnoteEdge - parentClonedPaddingBorder;
    const pseudoColumn = this;
    this.column.openAllViews = function (position) {
      return Column.prototype.openAllViews
        .call(this, position)
        .thenAsync((result) => {
          pseudoColumn.startNodeContexts.push(result.copy());
          return Task.newResult(result);
        });
    };
  }
  /**
   * @param chunkPosition starting position.
   * @return holding end position.
   */
  layout(
    chunkPosition: Vtree.ChunkPosition,
    leadingEdge: boolean,
  ): Task.Result<Vtree.ChunkPosition | null> {
    return this.column.layout(chunkPosition, leadingEdge);
  }
  findAcceptableBreakPosition(): Layout.BreakPositionAndNodeContext {
    const { breakPositions } = this.column;
    const index = breakPositions.findIndex((bp) => bp.isContentOverflown);
    if (index >= 0) {
      // The positions after it can be within the page. (Issue #2708)
      breakPositions.length = index + 1;
    }
    this.checkOverflowOfCheckPoints();
    const p = this.findFirstOverflowingBreakPosition(
      this.column.findAcceptableBreakPosition(),
    );
    const startNodeContext = this.startNodeContexts[0].copy();
    const bp = new BreakPosition.EdgeBreakPosition(
      startNodeContext,
      null,
      startNodeContext.overflow,
      0,
    );
    // updates the column's overflow state, so it runs whether or not the
    // start position is the one taken
    bp.findAcceptableBreak(this.column, 0);
    return p ?? { breakPosition: bp, nodeContext: startNodeContext };
  }

  /**
   * The contents can have been past the end of the page only while the row was
   * laid out, e.g. in the middle of a tall cell or below a row whose height was
   * reduced later. The lines are found by their current positions, so only the
   * content that layout constraints do not allow is left as overflowing.
   * (Issue #2914)
   *
   * The content after that is not allowed in this fragment, either, so the
   * break positions after it are removed.
   */
  private checkOverflowOfCheckPoints(): void {
    const { breakPositions, layoutConstraint } = this.column;
    for (const [index, bp] of breakPositions.entries()) {
      if (!(bp instanceof BoxBreakPosition)) {
        continue;
      }
      let rejected = false;
      for (const checkPoint of bp.checkPoints) {
        if (checkPoint.overflow) {
          checkPoint.overflow = !layoutConstraint.allowLayout(checkPoint);
          rejected ||= checkPoint.overflow;
        }
      }
      if (rejected) {
        breakPositions.length = index + 1;
        break;
      }
    }
  }

  /**
   * The pseudo-column does not stop at overflow, so when no break position fits
   * in the column, e.g. after an image taller than the page, the one found can
   * be at the end of the contents, and all of them would stay in this fragment,
   * outside the page. Take the first one that overflows instead, where a column
   * that stops at overflow breaks.
   */
  private findFirstOverflowingBreakPosition(
    found: Layout.BreakPositionAndNodeContext | null,
  ): Layout.BreakPositionAndNodeContext | null {
    if (isOverflowingEdge(found?.breakPosition)) {
      for (const breakPosition of this.column.breakPositions) {
        const nodeContext =
          isOverflowingEdge(breakPosition) &&
          breakPosition.findAcceptableBreak(this.column, Number.MAX_VALUE);
        if (nodeContext && !this.isStartNodeContext(nodeContext)) {
          return { breakPosition, nodeContext };
        }
      }
    }
    return found;
  }

  /**
   * The break position at the end of the content, for content that is
   * complete in the fragment, e.g. a table cell in a row before the row at
   * the break. Unlike findAcceptableBreakPosition(), it does not look for a
   * break inside the content by the positions of its lines, which can be past
   * the break, e.g. at the bottom of the first column of a multi-column
   * element, and which breaks the text there. (Issue #2325)
   */
  findEndBreakPosition(): Layout.BreakPositionAndNodeContext {
    const breakPosition = this.column.breakPositions.at(-1);
    if (breakPosition instanceof BreakPosition.EdgeBreakPosition) {
      const nodeContext = breakPosition.getNodeContext();
      if (nodeContext.after && this.isLastAfterNodeContext(nodeContext)) {
        return { breakPosition, nodeContext };
      }
    }
    return this.findAcceptableBreakPosition();
  }
  /**
   * @return holing true
   */
  finishBreak(
    nodeContext: Vtree.NodeContext,
    forceRemoveSelf: boolean,
    endOfColumn: boolean,
  ): Task.Result<boolean> {
    return this.column.finishBreak(nodeContext, forceRemoveSelf, endOfColumn);
  }
  isStartNodeContext(nodeContext: Vtree.NodeContext): boolean {
    const startNodeContext = this.startNodeContexts[0];
    return (
      startNodeContext.viewNode === nodeContext.viewNode &&
      startNodeContext.after === nodeContext.after &&
      startNodeContext.offsetInNode === nodeContext.offsetInNode
    );
  }
  isLastAfterNodeContext(nodeContext: Vtree.NodeContext): boolean {
    return (
      VtreeImpl.isSameNodePosition(
        nodeContext.toNodePosition(),
        this.column.lastAfterPosition,
      ) || this.isEffectivelyLastAfterNodeContext(nodeContext)
    );
  }

  private isEffectivelyLastAfterNodeContext(
    nodeContext: Vtree.NodeContext,
  ): boolean {
    // Issue #1854: a table cell can break immediately after its last visible
    // text node without matching lastAfterPosition exactly; treat that as a
    // terminal break so table row fragmentation does not create an empty
    // continuation fragment that only carries borders.
    const flowRoot = this.flowRootSourceNode;
    const sourceNode = nodeContext.sourceNode;
    if (!flowRoot || !sourceNode || !nodeContext.after) {
      return false;
    }
    if (
      flowRoot !== sourceNode &&
      !(flowRoot as Element).contains?.(sourceNode)
    ) {
      return false;
    }
    if (sourceNode.nodeType === Node.TEXT_NODE) {
      const textNode = sourceNode as Text;
      if (nodeContext.offsetInNode < textNode.length) {
        const remainingText = textNode.data.slice(nodeContext.offsetInNode);
        if (!VtreeImpl.canIgnoreText(remainingText, nodeContext.whitespace)) {
          return false;
        }
      }
    }
    for (
      let node: Node | null = sourceNode;
      node && node !== flowRoot;
      node = node.parentNode
    ) {
      for (
        let sibling = node.nextSibling;
        sibling;
        sibling = sibling.nextSibling
      ) {
        if (!VtreeImpl.canIgnore(sibling, nodeContext.whitespace)) {
          return false;
        }
      }
    }
    return true;
  }
  getColumnElement(): Element {
    return this.column.element;
  }
  getColumn(): Layout.Column {
    return this.column;
  }
}

export type SinglePageFloatLayoutResult = Layout.SinglePageFloatLayoutResult;

/**
 * breaking point resolver for Text Node.
 */
export class TextNodeBreaker implements Layout.TextNodeBreaker {
  breakTextNode(
    textNode: Text,
    nodeContext: Vtree.NodeContext,
    low: number,
    checkPoints: Vtree.RenderedNodeContext[],
    checkpointIndex: number,
    force: boolean,
  ): Vtree.NodeContext {
    if (nodeContext.after) {
      // The view text node may start in the middle of the source node (e.g.,
      // when the text continues from the previous page, or is split by
      // TextSpacingPolyfill), at offsetInNode of the after check point.
      nodeContext = nodeContext.modify();
      nodeContext.offsetInNode += textNode.length;
    } else {
      // Character with index low is the last one that fits.
      let viewIndex = low - nodeContext.boxOffset;
      const text = textNode.data;
      if (text.charCodeAt(viewIndex) == 173) {
        viewIndex = this.breakAfterSoftHyphen(
          textNode,
          text,
          viewIndex,
          nodeContext,
        );
      } else {
        viewIndex = this.breakAfterOtherCharacter(
          textNode,
          text,
          viewIndex,
          nodeContext,
        );
      }
      if (viewIndex > 0) {
        nodeContext = this.updateNodeContext(nodeContext, viewIndex, textNode);
      }
    }
    return nodeContext;
  }

  breakAfterSoftHyphen(
    textNode: Text,
    text: string,
    viewIndex: number,
    nodeContext: Vtree.NodeContext,
  ): number {
    // convert trailing soft hyphen to a real hyphen
    const checkJoiningType =
      // /[\p{Joining_Type=D}\p{Joining_Type=C}]\p{Mn}*$/
      // eslint-disable-next-line no-misleading-character-class
      /[\u0620\u0626\u0628\u062A-\u062E\u0633-\u0647\u0649\u064A\u066E\u066F\u0678-\u0687\u069A-\u06BF\u06C1\u06C2\u06CC\u06CE\u06D0\u06D1\u06FA-\u06FC\u06FF\u0712-\u0714\u071A-\u071D\u071F-\u0727\u0729\u072B\u072D\u072E\u074E-\u0758\u075C-\u076A\u076D-\u0770\u0772\u0775-\u0777\u077A-\u077F\u07CA-\u07EA\u07FA\u0841-\u0845\u0848\u084A-\u0853\u0855\u0860\u0862-\u0865\u0868\u0883-\u0886\u0889-\u088D\u08A0-\u08A9\u08AF\u08B0\u08B3-\u08B8\u08BA-\u08C8\u1807\u180A\u1820-\u1878\u1887-\u18A8\u18AA\u200D\uA840-\uA871\u{10AC0}-\u{10AC4}\u{10AD3}-\u{10AD6}\u{10AD8}-\u{10ADC}\u{10ADE}-\u{10AE0}\u{10AEB}-\u{10AEE}\u{10B80}\u{10B82}\u{10B86}-\u{10B88}\u{10B8A}\u{10B8B}\u{10B8D}\u{10B90}\u{10BAD}\u{10BAE}\u{10D01}-\u{10D21}\u{10D23}\u{10EC3}\u{10EC4}\u{10F30}-\u{10F32}\u{10F34}-\u{10F44}\u{10F51}-\u{10F53}\u{10F70}-\u{10F73}\u{10F76}-\u{10F81}\u{10FB0}\u{10FB2}\u{10FB3}\u{10FB8}\u{10FBB}\u{10FBC}\u{10FBE}\u{10FBF}\u{10FC1}\u{10FC4}\u{10FCA}\u{1E900}-\u{1E943}]\p{Mn}*$/u;
    const zwj = checkJoiningType.test(text.slice(0, viewIndex)) ? "\u200D" : "";
    const inserted = !nodeContext.breakWord
      ? zwj + resolveHyphenateCharacter(nodeContext)
      : "";
    textNode.replaceData(viewIndex, text.length - viewIndex, inserted);
    // The soft hyphen belongs to this fragment of the text.
    VtreeImpl.setBreakInsertedText(textNode, inserted, text.charAt(viewIndex));
    if (zwj) {
      // Insert it after the soft hyphen in the preprocessed text of the whole
      // source node, from which the text continues. The view text node may
      // start in the middle of the source node (e.g., when the text continues
      // from the previous page, or is split by TextSpacingPolyfill).
      let index = nodeContext.offsetInNode + viewIndex + 1;
      for (const change of nodeContext.preprocessedTextContent) {
        const s = change[1] as string;
        if (change[0] === Diff.DELETE) {
          continue;
        }
        if (index <= s.length) {
          change[1] = s.slice(0, index) + zwj + s.slice(index);
          break;
        }
        index -= s.length;
      }
    }
    return viewIndex + 1;
  }

  breakAfterOtherCharacter(
    textNode: Text,
    text: string,
    viewIndex: number,
    nodeContext: Vtree.NodeContext,
  ): number {
    // keep the trailing character (it may be a space or not)
    const ch0 = text.charAt(viewIndex);
    viewIndex++;
    const ch1 = text.charAt(viewIndex);

    // If automatic hyphen was inserted here, add a real hyphen.
    const inserted =
      !nodeContext.breakWord && Base.isLetter(ch0) && Base.isLetter(ch1)
        ? resolveHyphenateCharacter(nodeContext)
        : "";
    textNode.replaceData(viewIndex, text.length - viewIndex, inserted);
    VtreeImpl.setBreakInsertedText(textNode, inserted, "");
    return viewIndex;
  }

  updateNodeContext(
    nodeContext: Vtree.NodeContext,
    viewIndex: number,
    textNode: Text,
  ): Vtree.NodeContext {
    nodeContext = nodeContext.modify();
    nodeContext.offsetInNode += viewIndex;
    nodeContext.breakBefore = null;
    return nodeContext;
  }

  static instance: TextNodeBreaker;
}
TextNodeBreaker.instance = new TextNodeBreaker();

export function resolveHyphenateCharacter(
  nodeContext: Vtree.NodeContext,
): string {
  return (
    nodeContext.hyphenateCharacter ||
    (nodeContext.parent && nodeContext.parent.hyphenateCharacter) ||
    "-"
  );
}

export class ColumnLayoutRetryer extends LayoutRetryers.AbstractLayoutRetryer {
  breakAfter: string | null;
  private initialPageBreakType: string | null = null;
  initialComputedBlockSize: number = 0;
  private initialOverflown: boolean = false;
  private initialLastLineStride: number = 0;
  context: { overflownNodeContext: Vtree.NodeContext | null } = {
    overflownNodeContext: null,
  };
  /**
   * The first content laid out if the start position has no view node, e.g.
   * after an element on the page before. It is new in each layout.
   * (Issue #2941)
   */
  firstNodeContext: Vtree.NodeContext | null = null;

  constructor(
    public readonly leadingEdge: boolean,
    breakAfter?: string | null,
  ) {
    super();
    this.breakAfter = breakAfter || null;
  }

  override resolveLayoutMode(
    nodeContext: Vtree.NodeContext,
  ): Layout.LayoutMode {
    return new DefaultLayoutMode(
      this.leadingEdge,
      this.breakAfter,
      this.context,
    );
  }

  override prepareLayout(
    nodeContext: Vtree.NodeContext,
    column: Layout.Column,
  ) {
    column.fragmentLayoutConstraints = [];
    column.resetBlockSizeReductionForRepetitiveElements();
    if (!column.pseudoParent) {
      Shared.clearRepetitiveElementsCache();
    }
  }

  override clearNodes(initialPosition: Vtree.NodeContext) {
    super.clearNodes(initialPosition);
    let nodeContext: Vtree.NodeContext | null = initialPosition;
    while (nodeContext) {
      const viewNode = nodeContext.viewNode;
      if (viewNode) {
        LayoutHelper.removeFollowingSiblings(viewNode.parentNode, viewNode);
      }
      nodeContext = nodeContext.parent;
    }
  }

  override saveState(nodeContext: Vtree.NodeContext, column: Layout.Column) {
    super.saveState(nodeContext, column);
    this.initialPageBreakType = column.pageBreakType;
    this.initialComputedBlockSize = column.computedBlockSize;
    this.initialOverflown = column.overflown;
    this.initialLastLineStride = column.lastLineStride;
  }

  override restoreState(nodeContext: Vtree.NodeContext, column: Layout.Column) {
    super.restoreState(nodeContext, column);
    this.firstNodeContext = null;
    column.resetBlockSizeReductionForRepetitiveElements();
    column.pageBreakType = this.initialPageBreakType;
    column.computedBlockSize = this.initialComputedBlockSize;
    column.overflown = this.initialOverflown;
    column.lastLineStride = this.initialLastLineStride;
  }
}

export class DefaultLayoutMode implements Layout.LayoutMode {
  constructor(
    public readonly leadingEdge: boolean,
    public readonly breakAfter: string | null,
    public readonly context: { overflownNodeContext: Vtree.NodeContext | null },
  ) {}

  /** @override */
  doLayout(
    nodeContext: Vtree.NodeContext,
    column: Layout.Column,
  ): Task.Result<Vtree.NodeContext | null> {
    const frame: Task.Frame<Vtree.NodeContext | null> = Task.newFrame(
      "DefaultLayoutMode.doLayout",
    );

    processAfterIfContinuesOfAncestors(nodeContext, column).then(() => {
      column
        .doLayout(nodeContext, this.leadingEdge, this.breakAfter)
        .then((result) => {
          this.context.overflownNodeContext = result.overflownNodeContext;
          frame.finish(result.nodeContext);
        });
    });
    return frame.result();
  }

  /** @override */
  accept(nodeContext: Vtree.NodeContext, column: Layout.Column): boolean {
    if (column.pageFloatLayoutContext.isInvalidated() || column.pageBreakType) {
      return true;
    }
    if (column.fragmentLayoutConstraints.length <= 0) {
      return true;
    }
    return column.fragmentLayoutConstraints.every((constraint) =>
      constraint.allowLayout(
        nodeContext,
        this.context.overflownNodeContext,
        column,
      ),
    );
  }

  /** @override */
  postLayout(
    positionAfter: Vtree.NodeContext,
    initialPosition: Vtree.NodeContext,
    column: Layout.Column,
    accepted: boolean,
  ): boolean {
    if (!accepted) {
      const hasNextCandidate = column.fragmentLayoutConstraints.some(
        (constraint) => constraint.nextCandidate(positionAfter),
      );

      // If there is no next candidate, we accept the current layout trial.
      // Later Column#doFinishBreak decides whether the overflowing content
      // should be placed as is or be deferred to the next column,
      // depending on the value of Column#forceNonfitting.
      accepted = !hasNextCandidate;
    }
    column.fragmentLayoutConstraints.forEach((constraint) => {
      constraint.postLayout(accepted, positionAfter, initialPosition, column);
    });
    return accepted;
  }
}

export class PageFloatArea extends Column implements Layout.PageFloatArea {
  private rootViewNodes: Element[] = [];
  private floatMargins: GeometryUtil.Insets[] = [];
  adjustContentRelativeSize: boolean = true;
  /** Whether the float has an `auto` margin in the inline direction */
  private hasAutoMargin: boolean = false;

  constructor(
    public readonly floatSide: string,
    element: HTMLElement,
    layoutContext: Vtree.LayoutContext,
    clientLayout: Vtree.ClientLayout,
    layoutConstraint: LayoutConstraint,
    pageFloatLayoutContext: PageFloats.UnattachedPageFloatLayoutContext,
    public readonly parentContainer: Vtree.Container,
    geometry: Vtree.ContainerGeometry,
    innerShape: GeometryUtil.Shape | null,
    exclusions: GeometryUtil.Shape[],
    flowRootFormattingContext: Vtree.FormattingContext,
  ) {
    super(
      element,
      layoutContext,
      clientLayout,
      layoutConstraint,
      pageFloatLayoutContext,
      geometry,
      innerShape,
      exclusions,
      flowRootFormattingContext,
    );
    this.parentElement = parentContainer.element;
  }

  readonly parentElement: Element | null;

  override openAllViews(
    position: Vtree.NodePosition,
  ): Task.Result<Vtree.NodeContext> {
    return super.openAllViews(position).thenAsync((nodeContext) => {
      if (nodeContext) {
        this.fixFloatSizeAndPosition(nodeContext);
      }
      return Task.newResult(nodeContext);
    });
  }

  convertPercentageSizesToPx(target: Element) {
    const containingBlockRect = this.parentContainer.getPaddingRect();
    const refWidth = containingBlockRect.x2 - containingBlockRect.x1;
    const refHeight = containingBlockRect.y2 - containingBlockRect.y1;

    function convertPercentageToPx(props: string[], refValue: number) {
      props.forEach((propName) => {
        const valueString = Base.getCSSProperty(target, propName);
        if (valueString?.endsWith("%")) {
          const percentageValue = parseFloat(valueString);
          const value = (refValue * percentageValue) / 100;
          Base.setCSSProperty(target, propName, `${value}px`);
        }
      });
    }
    convertPercentageToPx(["width", "max-width", "min-width"], refWidth);
    convertPercentageToPx(["height", "max-height", "min-height"], refHeight);
    convertPercentageToPx(
      [
        "margin-top",
        "margin-right",
        "margin-bottom",
        "margin-left",
        "padding-top",
        "padding-right",
        "padding-bottom",
        "padding-left",
      ],
      this.vertical ? refHeight : refWidth,
    );
    ["margin-top", "margin-right", "margin-bottom", "margin-left"].forEach(
      (propName) => {
        const value = Base.getCSSProperty(target, propName);
        if (value === "auto") {
          Base.setCSSProperty(target, propName, "0");
        }
      },
    );
  }

  fixFloatSizeAndPosition(nodeContext: Vtree.NodeContext) {
    while (nodeContext.parent) {
      nodeContext = nodeContext.parent;
    }
    Asserts.assert(nodeContext.viewNode.nodeType === 1);
    const rootViewNode = nodeContext.viewNode as Element;
    this.rootViewNodes.push(rootViewNode);
    const autoMargins = (
      this.vertical
        ? ["margin-top", "margin-bottom"]
        : ["margin-left", "margin-right"]
    ).filter((name) => Base.getCSSProperty(rootViewNode, name) === "auto");
    if (this.adjustContentRelativeSize) {
      this.convertPercentageSizesToPx(rootViewNode);
    }
    this.floatMargins.push(this.getComputedMargin(rootViewNode));
    if (this.adjustContentRelativeSize) {
      const container = this.parentContainer;
      const blockEnd = CssLogicalUtil.toPhysical(
        "block-end",
        container.writingMode,
      );
      if (autoMargins.length > 0) {
        this.hasAutoMargin = true;
        for (const name of autoMargins) {
          Base.setCSSProperty(rootViewNode, name, "auto");
        }
      } else if (
        this.floatSide === "block-end" ||
        this.floatSide === blockEnd
      ) {
        const inlineSize = Base.getCSSProperty(
          rootViewNode,
          container.vertical ? "height" : "width",
        );
        if (inlineSize !== "" && inlineSize !== "auto") {
          const inlineStart = CssLogicalUtil.toPhysical(
            "inline-start",
            container.writingMode,
            container.rtl ? "rtl" : "ltr",
          );
          Base.setCSSProperty(rootViewNode, `margin-${inlineStart}`, "auto");
        }
      }
    }
  }

  getRootViewNodeCount(): number {
    return this.rootViewNodes.length;
  }

  hasNonPseudoTextContentAfter(rootViewNodeIndex: number): boolean {
    const hasNonPseudoText = (node: Node): boolean => {
      if (node.nodeType === Node.TEXT_NODE) {
        return !!node.textContent?.trim();
      }
      if (node.nodeType !== Node.ELEMENT_NODE) {
        return false;
      }
      if (PseudoElement.getPseudoName(node as Element)) {
        return false;
      }
      return Array.from(node.childNodes).some(hasNonPseudoText);
    };
    return this.rootViewNodes.slice(rootViewNodeIndex).some(hasNonPseudoText);
  }

  appendContentFrom(other: PageFloatArea): void {
    other.rootViewNodes.forEach((node) => {
      this.element.appendChild(node);
    });
    this.rootViewNodes.push(...other.rootViewNodes);
    this.floatMargins.push(...other.floatMargins);
    this.pageFloatLayoutContext.addPageFloatAnchorsFrom(
      other.pageFloatLayoutContext,
    );
    other.rootViewNodes.splice(0);
    other.floatMargins.splice(0);
    if (other.element.parentNode) {
      other.element.parentNode.removeChild(other.element);
    }
    this.applyCompactFootnoteDisplay();
    this.updateComputedBlockSizeForFootnoteArea(true);
  }

  removeContentAfter(rootViewNodeIndex: number): void {
    const removedRootViewNodes = this.rootViewNodes.splice(rootViewNodeIndex);
    this.floatMargins.splice(rootViewNodeIndex);
    removedRootViewNodes.forEach((node) => {
      if (node.parentNode) {
        node.parentNode.removeChild(node);
      }
    });
    this.applyCompactFootnoteDisplay();
    this.updateComputedBlockSizeForFootnoteArea(true);
  }

  getContentInlineSize(): number {
    return Math.max(
      // `auto` margins fill the space beside the float. (Issue #1553)
      this.hasAutoMargin ? (this.vertical ? this.height : this.width) : 0,
      ...this.rootViewNodes.map((r, i) => {
        const box = LayoutHelper.getElementClientRectAdjusted(
          this.clientLayout,
          r,
          this.writingMode,
        );
        const margin = this.floatMargins[i];
        return this.vertical
          ? margin.top + box.height + margin.bottom
          : margin.left + box.width + margin.right;
      }),
    );
  }

  getContentBlockMarginAfter(): number {
    if (this.rootViewNodes.length === 0) {
      return 0;
    }
    return Math.max(
      ...this.rootViewNodes.map((r, i) => {
        const margin = this.floatMargins[i];
        return this.vertical
          ? this.getBoxDir() < 0
            ? margin.left
            : margin.right
          : margin.bottom;
      }),
    );
  }

  applyCompactFootnoteDisplay(): void {
    const viewFactory = this.layoutContext as Vgen.ViewFactory | undefined;
    const styler = viewFactory?.styler;
    const xmldoc = viewFactory?.xmldoc;
    const compactFootnotes = this.rootViewNodes.filter((node) => {
      const computedStyle =
        node.ownerDocument.defaultView?.getComputedStyle(node);
      const renderedFootnoteDisplay =
        computedStyle?.getPropertyValue("--viv-footnote-display").trim() || "";
      if (renderedFootnoteDisplay === "compact") {
        return !(
          computedStyle?.display === "list-item" &&
          computedStyle.getPropertyValue("list-style-position").trim() ===
            "outside"
        );
      }
      const offset = node.getAttribute(Base.ELEMENT_OFFSET_ATTR);
      if (!offset || !styler || !xmldoc) {
        return false;
      }
      const sourceNode = xmldoc.getNodeByOffset(parseInt(offset, 10));
      if (!sourceNode || sourceNode.nodeType !== Node.ELEMENT_NODE) {
        return false;
      }
      const style = styler.getStyle(sourceNode as Element, false);
      const footnoteDisplay = CssCascade.getProp(
        style,
        "footnote-display",
      )?.value?.toString();
      const usesOutsideFootnoteMarker = VtreeImpl.nonTrivialContent(
        CssCascade.getProp(style, "--viv-marker-content")?.value,
      );
      return footnoteDisplay === "compact" && !usesOutsideFootnoteMarker;
    }) as HTMLElement[];
    if (compactFootnotes.length === 0) {
      this.updateInlineFootnoteSeparators();
      this.updateComputedBlockSizeForFootnoteArea(true);
      return;
    }

    const areaRect = this.element.getBoundingClientRect();
    const availableMeasure = this.vertical ? areaRect.height : areaRect.width;
    compactFootnotes.forEach((footnote) => {
      Base.setCSSProperty(footnote, "display", "inline");
      Base.setCSSProperty(footnote, "--viv-footnote-white-space", "nowrap");
    });

    const tolerance = 1.5 / (this.clientLayout.pixelRatio || 1);
    const measureCompactInlineSize = (element: HTMLElement): number => {
      const clone = element.cloneNode(true) as HTMLElement;
      Base.setCSSProperty(clone, "display", "inline-block");
      Base.setCSSProperty(clone, "position", "absolute");
      Base.setCSSProperty(clone, "visibility", "hidden");
      Base.setCSSProperty(clone, "white-space", "nowrap");
      Base.setCSSProperty(clone, "max-width", "none");
      Base.setCSSProperty(clone, "left", "0");
      Base.setCSSProperty(clone, "top", "0");
      this.element.appendChild(clone);
      const rect = clone.getBoundingClientRect();
      this.element.removeChild(clone);
      return this.vertical ? rect.height : rect.width;
    };

    compactFootnotes.forEach((footnote) => {
      if (measureCompactInlineSize(footnote) > availableMeasure + tolerance) {
        Base.setCSSProperty(footnote, "display", "block");
        Base.removeCSSProperty(footnote, "--viv-footnote-white-space");
      }
    });

    this.updateInlineFootnoteSeparators();
    this.updateComputedBlockSizeForFootnoteArea(true);
  }

  private updateComputedBlockSizeForFootnoteArea(
    useActualBlockStart: boolean = false,
  ): void {
    if (this.rootViewNodes.length === 0) {
      this.computedBlockSize = 0;
      return;
    }

    const dir = this.getBoxDir();
    let contentBeforeEdge = this.beforeEdge;
    if (useActualBlockStart) {
      const areaBox = LayoutHelper.getElementClientRectAdjusted(
        this.clientLayout,
        this.element,
        this.writingMode,
      );
      const contentInsetBefore = this.vertical
        ? dir < 0
          ? this.borderRight + this.paddingRight
          : this.borderLeft + this.paddingLeft
        : this.borderTop + this.paddingTop;
      // getBoundingClientRect() gives the border box; adding margins here
      // would shrink computedBlockSize and let footnotes protrude below the
      // @page area. (Issue #2029)
      contentBeforeEdge =
        this.getBeforeEdge(areaBox) + dir * contentInsetBefore;
    }
    // A footnote that does not fit at all has been removed from the area.
    // (Issue #2967)
    const nodes = this.rootViewNodes.filter((node) => node.parentNode);
    this.computedBlockSize = Math.max(
      0,
      ...nodes.map((node) => {
        const box = LayoutHelper.getElementClientRectAdjusted(
          this.clientLayout,
          node,
          this.writingMode,
        );
        const margin = this.getComputedMargin(node);
        const marginAfter = this.vertical
          ? this.getBoxDir() < 0
            ? margin.left
            : margin.right
          : margin.bottom;
        return (
          dir * (this.getAfterEdge(box) - contentBeforeEdge) +
          Math.max(0, marginAfter)
        );
      }),
    );
  }

  private getFootnoteAfterPseudo(element: Element): HTMLElement | null {
    return Array.from(element.children).find(
      (child) => PseudoElement.getPseudoName(child) === "after",
    ) as HTMLElement | null;
  }

  private hasAuthorFootnoteAfterPseudo(element: Element): boolean {
    const afterPseudo = this.getFootnoteAfterPseudo(element);
    if (
      !!afterPseudo &&
      !afterPseudo.hasAttribute("data-vivliostyle-default-footnote-separator")
    ) {
      return true;
    }
    const semanticFootnoteChild = Array.from(element.children).find(
      (child) =>
        child instanceof Element &&
        SemanticFootnote.isSemanticFootnoteElement(child),
    ) as Element | undefined;
    const semanticAfterPseudo = semanticFootnoteChild
      ? this.getFootnoteAfterPseudo(semanticFootnoteChild)
      : null;
    return (
      !!semanticAfterPseudo &&
      !semanticAfterPseudo.hasAttribute(
        "data-vivliostyle-default-footnote-separator",
      )
    );
  }

  private createDefaultFootnoteAfterPseudo(element: HTMLElement): void {
    const after = element.ownerDocument.createElement("span");
    PseudoElement.setPseudoName(after, "after");
    after.setAttribute("data-vivliostyle-default-footnote-separator", "1");
    after.style.whiteSpace = "normal";
    after.textContent = " ";
    element.appendChild(after);
  }

  private getFootnoteBreakOpportunity(element: Element): HTMLElement | null {
    const nextSibling = element.nextElementSibling;
    return nextSibling?.hasAttribute("data-vivliostyle-footnote-break")
      ? (nextSibling as HTMLElement)
      : null;
  }

  private createFootnoteBreakOpportunity(element: HTMLElement): void {
    const breakOpportunity = element.ownerDocument.createElement("wbr");
    breakOpportunity.setAttribute("data-vivliostyle-footnote-break", "1");
    element.insertAdjacentElement("afterend", breakOpportunity);
  }

  private updateInlineFootnoteSeparators(): void {
    this.rootViewNodes.forEach((node, index) => {
      const element = node as HTMLElement;
      const display =
        element.ownerDocument.defaultView?.getComputedStyle(element).display;
      const nextElement = this.rootViewNodes[index + 1] as
        HTMLElement | undefined;
      const nextDisplay =
        nextElement?.ownerDocument.defaultView?.getComputedStyle(
          nextElement,
        ).display;
      const afterPseudo = this.getFootnoteAfterPseudo(element);
      const authorAfterPseudoExists =
        this.hasAuthorFootnoteAfterPseudo(element);
      const isDefaultAfterPseudo = !!afterPseudo?.hasAttribute(
        "data-vivliostyle-default-footnote-separator",
      );
      const breakOpportunity = this.getFootnoteBreakOpportunity(element);
      if (display === "inline" && nextDisplay === "inline") {
        const needsDefaultSeparator = !afterPseudo && !authorAfterPseudoExists;
        // Insert the UA default only when the rendered footnote element
        // or its direct semantic footnote child does not already carry an
        // author-defined ::after pseudo.
        if (needsDefaultSeparator) {
          this.createDefaultFootnoteAfterPseudo(element);
        }
        // Author overrides can remove or replace the default separating space,
        // which would otherwise remove the wrap opportunity between compact
        // inline footnotes. Add an invisible break opportunity in that case.
        if (!needsDefaultSeparator && !breakOpportunity) {
          this.createFootnoteBreakOpportunity(element);
        } else if (needsDefaultSeparator) {
          breakOpportunity?.remove();
        }
      } else {
        if (isDefaultAfterPseudo) {
          afterPseudo.remove();
        }
        breakOpportunity?.remove();
      }
    });
  }
}
