/**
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
 * @fileoverview PageFloats - CSS Page Floats
 */
import * as Asserts from "./asserts";
import * as Css from "./css";
import * as Constants from "./constants";
import * as GeometryUtil from "./geometry-util";
import * as LayoutHelper from "./layout-helper";
import * as Logging from "./logging";
import * as CssLogicalUtil from "./css-logical-util";
import * as Sizing from "./sizing";
import * as Task from "./task";
import * as VtreeImpl from "./vtree";
import { Layout as LayoutType, PageFloats, Table, Vtree } from "./types";

export const FloatReference = PageFloats.FloatReference;
export type FloatReference = PageFloats.FloatReference; // eslint-disable-line no-redeclare

type PageFloatID = PageFloats.PageFloatID;

/**
 * Minimum outer block size (in px) for a footnote during iterative sizing.
 * When the halved size falls below this threshold, the retry loop stops and
 * the footnote is forbidden instead. Chosen to be roughly one line-height so
 * that the fragment is still visually meaningful. (Issue #1879)
 */
const MIN_FOOTNOTE_BLOCK_SIZE = 20;

function getAreaContext(
  fragment: PageFloatFragment,
): AttachedPageFloatLayoutContext | undefined {
  return (fragment.area as LayoutType.PageFloatArea | null)
    ?.pageFloatLayoutContext as AttachedPageFloatLayoutContext | undefined;
}

function isFloatInTable(float: PageFloat): boolean {
  return (
    float.nodePosition.steps?.some((step) => {
      for (
        let context = step.formattingContext;
        context;
        context = context.getParent()
      ) {
        if (Table.isInstanceOfTableFormattingContext(context)) {
          return true;
        }
      }
      return false;
    }) ?? false
  );
}

export function floatReferenceOf(str: string): FloatReference {
  switch (str) {
    case "inline":
      return FloatReference.INLINE;
    case "column":
      return FloatReference.COLUMN;
    case "region":
      return FloatReference.REGION;
    case "page":
      return FloatReference.PAGE;
    default:
      throw new Error(`Unknown float-reference: ${str}`);
  }
}

export function isPageFloat(floatReference: FloatReference): boolean {
  switch (floatReference) {
    case FloatReference.INLINE:
      return false;
    case FloatReference.COLUMN:
    case FloatReference.REGION:
    case FloatReference.PAGE:
      return true;
    default:
      throw new Error(`Unknown float-reference: ${floatReference}`);
  }
}

/**
 * Interpret a float value with the writing-mode and direction assuming the
 * float-reference is inline and returns "left" or "right".
 */
export function resolveInlineFloatDirection(
  floatSide: string,
  mode: boolean | string,
  direction: string,
  pageSide: Constants.PageSide | null,
): string {
  const writingMode =
    typeof mode === "string" ? mode : mode ? "vertical-rl" : "horizontal-tb";
  if (floatSide === "top" || floatSide === "bottom") {
    floatSide = CssLogicalUtil.toLogical(floatSide, writingMode, direction);
  }
  if (floatSide === "block-start") {
    floatSide = "inline-start";
  }
  if (floatSide === "block-end") {
    floatSide = "inline-end";
  }
  if (floatSide === "inline-start" || floatSide === "inline-end") {
    const physicalValue = CssLogicalUtil.toPhysical(
      floatSide,
      writingMode,
      direction,
    );
    const lineRelativeValue = CssLogicalUtil.toLineRelative(
      physicalValue,
      writingMode,
    );
    if (lineRelativeValue === "line-left") {
      floatSide = "left";
    } else if (lineRelativeValue === "line-right") {
      floatSide = "right";
    }
  } else if (floatSide === "inside") {
    floatSide = pageSide === "left" ? "right" : "left";
  } else if (floatSide === "outside") {
    floatSide = pageSide === "left" ? "left" : "right";
  }
  if (floatSide !== "left" && floatSide !== "right") {
    Logging.logger.warn(`Invalid float value: ${floatSide}. Fallback to left.`);
    floatSide = "left";
  }
  return floatSide;
}

export class PageFloat implements PageFloats.PageFloat {
  order: number | null = null;
  id: PageFloatID | null = null;

  /**
   * Set to true when this float is created inside a page float area.
   * Used to bypass the normal anchor check in isAllowedOnContext because
   * the anchor node is lost after page-level invalidation. (Issue #1675)
   */
  insidePageFloatArea: boolean = false;

  /**
   * Reference to the parent page float that contains this float.
   * Set when this float is created inside a page float area, allowing
   * isAllowedOnContext to check whether the parent is still present.
   * (Issue #1675)
   */
  parentPageFloat: PageFloat | null = null;

  /**
   * The footnotes and page floats inside this float that were placed in its last
   * layout and not before
   */
  readonly newFloatsInside = new Set<PageFloats.PageFloat>();

  constructor(
    public readonly nodePosition: Vtree.NodePosition,
    public readonly floatReference: FloatReference,
    public readonly floatSide: string,
    public readonly clearSide: string | null,
    public readonly flowName: string,
    public readonly floatMinWrapBlock: Css.Numeric | null,
  ) {}

  getOrder(): number {
    if (this.order === null) {
      throw new Error("The page float is not yet added");
    }
    return this.order;
  }

  getId(): PageFloatID {
    if (!this.id) {
      throw new Error("The page float is not yet added");
    }
    return this.id;
  }

  isAllowedOnContext(
    pageFloatLayoutContext: AttachedPageFloatLayoutContext,
  ): boolean {
    if (pageFloatLayoutContext.isAnchorAlreadyAppeared(this.getId())) {
      return true;
    }
    // When the float was created inside a page float area, its anchor node
    // is lost after page-level invalidation (the page float area context is
    // detached during re-layout). Check whether the parent page float still
    // has a fragment on this context: if the parent was removed (e.g. by
    // checkAndForbidNotAllowedFloat), this float should also be removed
    // to avoid orphaned fragments on the page. (Issue #1675)
    if (this.insidePageFloatArea && this.parentPageFloat) {
      const parentFragments = pageFloatLayoutContext.findFragmentsOnPage(
        this.parentPageFloat,
      );
      const anchors = parentFragments.flatMap(
        (f) => getAreaContext(f)?.findPageFloatAnchor(this.getId()) ?? [],
      );
      // The anchor can be in a part of the parent page float that has been
      // moved to the next column or page.
      return parentFragments.some(({ area }) =>
        anchors.some((anchor) => area.element.contains(anchor)),
      );
    }
    return false;
  }

  isAllowedToPrecede(other: PageFloat): boolean {
    return false;
  }

  /** Whether the float is in the area of the other float. */
  isInside(other: PageFloats.PageFloat): boolean {
    const parent = this.parentPageFloat;
    return !!parent && (parent === other || parent.isInside(other));
  }
}

/** Remove the element of the area of a page float from the page. */
export function removePageFloatArea(area: Vtree.Container) {
  area.element?.parentNode?.removeChild(area.element);
}

export class PageFloatStore {
  private floats: PageFloat[] = [];
  private nextPageFloatIndex: number = 0;

  private nextOrder(): number {
    return this.nextPageFloatIndex++;
  }

  private createPageFloatId(order: number): PageFloatID {
    return `pf${order}`;
  }

  addPageFloat(float: PageFloat) {
    const index = this.floats.findIndex((f) =>
      VtreeImpl.isSameNodePosition(f.nodePosition, float.nodePosition),
    );
    if (index >= 0) {
      throw new Error(
        "A page float with the same source node is already registered",
      );
    } else {
      const order = (float.order = this.nextOrder());
      float.id = this.createPageFloatId(order);
      this.floats.push(float);
    }
  }

  findPageFloatByNodePosition(
    nodePosition: Vtree.NodePosition,
  ): PageFloat | null {
    // First try exact match using isSameNodePosition
    const index = this.floats.findIndex((f) =>
      VtreeImpl.isSameNodePosition(f.nodePosition, nodePosition),
    );
    if (index >= 0) {
      return this.floats[index];
    }
    // For table cells (PseudoColumn), the steps array may differ in length
    // but the sourceNode (steps[0].node) should be the same.
    // This ensures footnotes inside table cells are identified correctly
    // even when processed within PseudoColumn context.
    // Only apply this fallback when steps lengths differ, and compare step
    // nodes up to the shorter length to avoid false matches with EPUB
    // footnotes that share the same shadow template element as steps[0].node.
    const nSteps = nodePosition?.steps;
    if (nSteps?.length) {
      const fallbackIndex = this.floats.findIndex((f) => {
        const fSteps = f.nodePosition.steps;
        if (
          !fSteps?.length ||
          fSteps.length === nSteps.length ||
          f.nodePosition.offsetInNode !== nodePosition.offsetInNode ||
          f.nodePosition.processedOffset !== nodePosition.processedOffset ||
          f.nodePosition.floatPseudoName !== nodePosition.floatPseudoName ||
          f.nodePosition.after !== nodePosition.after
        ) {
          return false;
        }
        const minLen = Math.min(fSteps.length, nSteps.length);
        for (let i = 0; i < minLen; i++) {
          if (fSteps[i].node !== nSteps[i].node) {
            return false;
          }
        }
        return true;
      });
      if (fallbackIndex >= 0) {
        return this.floats[fallbackIndex];
      }
    }
    return null;
  }
}

/**
 * @param continues Represents whether the float is fragmented and continues
 *     after this fragment
 */
export class PageFloatFragment implements PageFloats.PageFloatFragment {
  constructor(
    public readonly floatReference: FloatReference,
    public readonly floatSide: string,
    public readonly clearSide: string | null,
    public readonly continuations: PageFloatContinuation[],
    public readonly area: Vtree.Container,
    public readonly continues: boolean,
  ) {}

  hasFloat(float: PageFloat): boolean {
    return this.continuations.some((c) => c.float === float);
  }

  findNotAllowedFloat(
    context: AttachedPageFloatLayoutContext,
  ): PageFloat | null {
    for (let i = this.continuations.length - 1; i >= 0; i--) {
      const f = this.continuations[i].float;
      if (!f.isAllowedOnContext(context)) {
        return f;
      }
    }
    return null;
  }

  getOuterShape(): GeometryUtil.Shape {
    return this.area.getOuterShape(null, null);
  }

  getOuterRect(): GeometryUtil.Rect {
    return this.area.getOuterRect();
  }

  getOrder(): number {
    const floats = this.continuations.map((c) => c.float);
    return Math.min(...floats.map((f) => f.getOrder()));
  }

  shouldBeStashedBefore(float: PageFloat): boolean {
    return this.getOrder() < float.getOrder();
  }

  addContinuations(continuations: PageFloatContinuation[]) {
    continuations.forEach((c) => {
      this.continuations.push(c);
    });
  }

  getFlowName(): string {
    const flowName = this.continuations[0].float.flowName;
    Asserts.assert(
      this.continuations.every((c) => c.float.flowName === flowName),
    );
    return flowName;
  }
}

export class PageFloatContinuation implements PageFloats.PageFloatContinuation {
  constructor(
    public readonly float: PageFloat,
    public readonly nodePosition: Vtree.NodePosition,
  ) {}

  equals(other: PageFloatContinuation | null): boolean {
    if (!other) {
      return false;
    }
    if (this === other) {
      return true;
    }
    return (
      this.float === other.float &&
      VtreeImpl.isSameNodePosition(this.nodePosition, other.nodePosition)
    );
  }
}

type PageFloatAxes = Pick<
  PageFloatLayoutContext,
  "writingMode" | "direction" | "pageSide"
>;

/**
 * The sides a float can take are relative to the writing mode and direction of
 * the context, and `inside` / `outside` also to which side of the spread the
 * page is on.
 */
function toLogicalSide(side: string, context: PageFloatAxes): string {
  if (side === "inside" || side === "outside") {
    const isLeftPage = context.pageSide === Constants.PageSide.LEFT;
    side =
      side === "inside"
        ? isLeftPage
          ? "right"
          : "left"
        : isLeftPage
          ? "left"
          : "right";
  }
  return CssLogicalUtil.toLogical(
    side,
    context.writingMode.toString(),
    context.direction.toString(),
  );
}

function toPhysicalSide(side: string, context: PageFloatAxes): string {
  return CssLogicalUtil.toPhysical(
    side,
    context.writingMode.toString(),
    context.direction.toString(),
  );
}

function toLogicalFloatSides(
  floatSide: string,
  context: PageFloatAxes,
): string[] {
  const sides = floatSide.split(" ");

  // Convert to logical sides and remove duplicates
  const logicalSides: string[] = [];
  for (const side of sides) {
    const logicalSide = toLogicalSide(side, context);
    if (!logicalSides.includes(logicalSide)) {
      logicalSides.push(logicalSide);
    }
  }

  // Convert "block-start block-end" to "snap-block" and
  // "inline-start inline-end" to "snap-inline".
  // More precisely, when multiple "*block*" values are found
  // convert the first one to "snap-block" and remove the rest,
  // and when multiple "*inline*" values are found convert the
  // first one to "snap-inline" and remove the rest.
  const logicalFloatSides: string[] = [];
  let foundSnapBlock = false;
  let foundSnapInline = false;
  for (let i = 0; i < logicalSides.length; i++) {
    const side = logicalSides[i];
    if (side.includes("block")) {
      if (!foundSnapBlock) {
        // Convert to "snap-block" if another block side is found
        if (logicalSides.slice(i + 1).some((s) => s.includes("block"))) {
          logicalFloatSides.push("snap-block");
          foundSnapBlock = true;
        } else {
          logicalFloatSides.push(side);
        }
      }
    } else if (side.includes("inline")) {
      if (!foundSnapInline) {
        // Convert to "snap-inline" if another inline side is found
        if (logicalSides.slice(i + 1).some((s) => s.includes("inline"))) {
          logicalFloatSides.push("snap-inline");
          foundSnapInline = true;
        } else {
          logicalFloatSides.push(side);
        }
      }
    }
  }

  return logicalFloatSides;
}

export type PageFloatPlacementCondition =
  PageFloats.PageFloatPlacementCondition;

/**
 * What a context accumulates while a page is laid out. Halving a footnote until
 * it fits (Issue #1879) and invalidating a line-policy footnote at most once
 * (Issue #2024, #2026) terminate only because this record outlives the
 * containers a retry rebuilds.
 */
type PageFloatContextState = {
  invalidated: boolean;
  locked: boolean;
  readonly children: AttachedPageFloatLayoutContext[];
  readonly floatAnchors: { [key in PageFloatID]: Node };
  readonly forbiddenFloats: PageFloatID[];
  readonly floatFragments: PageFloatFragment[];
  readonly stashedFloatFragments: PageFloatFragment[];
  readonly floatsDeferredToNext: PageFloatContinuation[];
  readonly floatsDeferredFromPrevious: PageFloatContinuation[];
  readonly layoutConstraints: LayoutType.LayoutConstraint[];
  /**
   * Maximum outer block size for footnotes on this page.
   * Set when a footnote is placed but then found to be not-allowed (anchor
   * not reachable in multi-column). Each retry halves this value until
   * the footnote fits or is too small to display. (Issue #1879)
   */
  footnoteMaxBlockSize: number | null;
  /**
   * When true, max-height on @footnote areas should be ignored.
   * Set when a page contains only footnote continuation(s) and no body
   * content. Per CSS GCPM §2.4.2, max-height should not apply in this
   * case. (Issue #1878)
   */
  ignoreFootnoteAreaMaxHeight: boolean;
  /**
   * Tracks footnote IDs whose anchors have been registered at least once
   * during this page's layout cycle. Unlike floatAnchors, this set
   * survives invalidate() calls, so we can detect feedback loops where
   * a footnote's own size pushes its anchor off the page. (Issue #1879)
   */
  readonly footnoteAnchorsSeen: Set<PageFloatID>;
  /**
   * Tracks the footnoteMaxBlockSize value used when a `footnote-policy: line`
   * footnote triggered invalidation (body reflow) on the current page. Like
   * footnoteAnchorsSeen, this map survives invalidate() calls. Placing such a
   * footnote shrinks the body area and invalidates the page to reflow the
   * body; without this guard the same footnote is re-placed and re-invalidated
   * on every page-layout retry, which never converges and hangs the renderer.
   * A change in retry size or permanent removal of the area lets the footnote
   * invalidate again, since the previous reflow no longer accounts for it.
   * (Issues #2024, #2026, #2318)
   */
  readonly lineFootnoteInvalidationMaxBlockSize: Map<
    PageFloatID,
    number | null
  >;
  /** Split footnotes already given a retry after their call moved off the page. */
  readonly staleSplitFootnotesRetried: Set<PageFloatID>;
  /**
   * Tracks `footnote-policy: line` footnote IDs for which finish() has already
   * forbidden the float and invalidated the page once. Without this guard,
   * finish() forbids and invalidates on every page-layout retry (the float is
   * re-deferred each pass), which never converges and hangs the renderer.
   * Like footnoteAnchorsSeen, this set survives invalidate(). (Issue #2024)
   */
  readonly lineFootnoteFinishInvalidatedOnce: Set<PageFloatID>;
  /** The deferred floats whose anchors have moved to the next page. */
  readonly floatsOfNextPage: Set<PageFloatID>;
};

/** Unchanged by attachment, which is why identity-keyed walks ignore it. */
type PageFloatContextIdentity = {
  readonly parent: ParentPageFloatLayoutContext | null;
  readonly floatReference: FloatReference | null;
  readonly flowName: string | null;
  readonly generatingNodePosition: Vtree.NodePosition | null;
  readonly writingMode: Css.Val;
  readonly direction: Css.Val;
  readonly pageSide: Constants.PageSide | null;
  readonly outerContext: AttachedPageFloatLayoutContext | null;
  readonly floatStore: PageFloatStore;
};

/**
 * @param generatingNodePosition Source NodePosition generating the context.
 *     Specify when a column context is generated by a non-root element (for
 *     example page floats)
 */
export abstract class PageFloatLayoutContext
  implements PageFloats.PageFloatLayoutContext
{
  readonly parent: ParentPageFloatLayoutContext | null;
  protected readonly floatReference: FloatReference | null;
  readonly flowName: string | null;
  /** In a page float area, the position of the float that is laid out in it. */
  generatingNodePosition: Vtree.NodePosition | null;
  readonly writingMode: Css.Val;
  readonly direction: Css.Val;
  /** Null on the root context and on a TOC box, which has no page side. */
  readonly pageSide: Constants.PageSide | null;
  /**
   * Reference to the outer column's context for page float area contexts.
   * Used only for getParent() navigation to propagate nested page floats
   * and footnotes to region/page level. Unlike `parent`, this does NOT
   * affect children registration, isInvalidated() propagation, or
   * getFloatFragmentExclusions(). (Issue #1675)
   */
  protected readonly outerContext: AttachedPageFloatLayoutContext | null;
  protected readonly floatStore: PageFloatStore;
  protected readonly state: PageFloatContextState;

  protected constructor(
    identity: PageFloatContextIdentity,
    state?: PageFloatContextState,
  ) {
    this.parent = identity.parent;
    this.floatReference = identity.floatReference;
    this.flowName = identity.flowName;
    this.generatingNodePosition = identity.generatingNodePosition;
    this.writingMode = identity.writingMode;
    this.direction = identity.direction;
    this.pageSide = identity.pageSide;
    this.outerContext = identity.outerContext;
    this.floatStore = identity.floatStore;
    this.state = state ?? this.newState();
  }

  protected static buildIdentity(
    parent: ParentPageFloatLayoutContext | null,
    floatReference: FloatReference | null,
    flowName: string | null,
    generatingNodePosition: Vtree.NodePosition | null,
    writingMode: Css.Val | null,
    direction: Css.Val | null,
    outerContext: AttachedPageFloatLayoutContext | null,
    pageSide: Constants.PageSide | null,
  ): PageFloatContextIdentity {
    return {
      parent,
      floatReference,
      flowName,
      generatingNodePosition,
      writingMode:
        (!Css.isDefaultingValue(writingMode) && writingMode) ||
        parent?.writingMode ||
        Css.ident.horizontal_tb,
      direction:
        (!Css.isDefaultingValue(direction) && direction) ||
        parent?.direction ||
        Css.ident.ltr,
      pageSide: pageSide ?? parent?.pageSide ?? outerContext?.pageSide ?? null,
      outerContext,
      floatStore: parent
        ? parent.floatStore
        : (outerContext?.floatStore ?? new PageFloatStore()),
    };
  }

  private newState(): PageFloatContextState {
    // This context is not in its parent's children yet.
    const previousSibling = this.getPreviousSibling();
    return {
      children: [],
      floatAnchors: {},
      invalidated: false,
      locked: false,
      forbiddenFloats: [],
      floatFragments: [],
      stashedFloatFragments: [],
      floatsDeferredToNext: [],
      floatsDeferredFromPrevious: previousSibling
        ? [...previousSibling.state.floatsDeferredToNext]
        : [],
      layoutConstraints: [],
      footnoteMaxBlockSize: null,
      ignoreFootnoteAreaMaxHeight: false,
      footnoteAnchorsSeen: new Set(),
      lineFootnoteInvalidationMaxBlockSize: new Map(),
      staleSplitFootnotesRetried: new Set(),
      lineFootnoteFinishInvalidatedOnce: new Set(),
      floatsOfNextPage: new Set(),
    };
  }

  /**
   * A page float area takes no part in invalidation or exclusions, and reaches
   * its surroundings through its column instead. (Issue #1675) It has no float
   * reference, because a page float inside it with `float-reference: column`
   * belongs to the column. (Issue #2938)
   */
  static createDetached(
    outerContext: AttachedPageFloatLayoutContext,
    flowName: string | null,
    generatingNodePosition: Vtree.NodePosition | null,
  ): UnattachedPageFloatLayoutContext {
    return new UnattachedPageFloatLayoutContext(
      PageFloatLayoutContext.buildIdentity(
        null,
        null,
        flowName,
        generatingNodePosition,
        null,
        null,
        outerContext,
        null,
      ),
    );
  }

  static create(
    parent: ParentPageFloatLayoutContext,
    floatReference: FloatReference | null,
    flowName: string | null,
    generatingNodePosition: Vtree.NodePosition | null,
    writingMode: Css.Val | null,
    direction: Css.Val | null,
    outerContext: AttachedPageFloatLayoutContext | null = null,
    pageSide: Constants.PageSide | null = null,
  ): UnattachedPageFloatLayoutContext {
    const identity = PageFloatLayoutContext.buildIdentity(
      parent,
      floatReference,
      flowName,
      generatingNodePosition,
      writingMode,
      direction,
      outerContext,
      pageSide,
    );
    return new UnattachedPageFloatLayoutContext(identity);
  }

  static createWithContainer(
    container: Vtree.Container,
    parent: ParentPageFloatLayoutContext,
    floatReference: FloatReference | null,
    flowName: string | null,
    generatingNodePosition: Vtree.NodePosition | null,
    writingMode: Css.Val | null,
    direction: Css.Val | null,
    outerContext: AttachedPageFloatLayoutContext | null = null,
    pageSide: Constants.PageSide | null = null,
  ): AttachedPageFloatLayoutContext {
    const identity = PageFloatLayoutContext.buildIdentity(
      parent,
      floatReference,
      flowName,
      generatingNodePosition,
      writingMode,
      direction,
      outerContext,
      pageSide,
    );
    return new AttachedPageFloatLayoutContext(identity, container);
  }

  protected static register(
    parent: ParentPageFloatLayoutContext | null,
    next: AttachedPageFloatLayoutContext,
  ): void {
    if (!parent) {
      return;
    }
    // One record per logical context. The child holding this one is what a
    // previous attempt attached.
    const index = parent.state.children.findIndex(
      (child) => child.state === next.state,
    );
    if (index >= 0) {
      parent.state.children[index] = next;
    } else {
      parent.state.children.push(next);
    }
  }

  protected identity(): PageFloatContextIdentity {
    return {
      parent: this.parent,
      floatReference: this.floatReference,
      flowName: this.flowName,
      generatingNodePosition: this.generatingNodePosition,
      writingMode: this.writingMode,
      direction: this.direction,
      pageSide: this.pageSide,
      outerContext: this.outerContext,
      floatStore: this.floatStore,
    };
  }

  get floatFragments(): PageFloatFragment[] {
    return this.state.floatFragments;
  }

  get footnoteMaxBlockSize(): number | null {
    return this.state.footnoteMaxBlockSize;
  }

  set footnoteMaxBlockSize(value: number | null) {
    this.state.footnoteMaxBlockSize = value;
  }

  get ignoreFootnoteAreaMaxHeight(): boolean {
    return this.state.ignoreFootnoteAreaMaxHeight;
  }

  set ignoreFootnoteAreaMaxHeight(value: boolean) {
    this.state.ignoreFootnoteAreaMaxHeight = value;
  }

  /**
   * Returns the effective parent context for hierarchy traversal.
   * For normal contexts, returns `parent`. For page float area contexts
   * (where `parent` is null), falls back to `outerContext`. (Issue #1675)
   */
  get effectiveParent(): PageFloatLayoutContext | null {
    return this.parent ?? this.outerContext;
  }

  protected getParent(floatReference: FloatReference): PageFloatLayoutContext {
    if (this.parent) {
      return this.parent;
    }
    // Fall back to the outer context for page float area contexts.
    // This allows nested page floats and footnotes inside page float areas
    // to propagate to the region/page level without the side effects of
    // a full parent connection. (Issue #1675)
    if (this.outerContext) {
      return this.outerContext;
    }
    throw new Error(`No PageFloatLayoutContext for ${floatReference}`);
  }

  protected getPreviousSibling(): AttachedPageFloatLayoutContext | null {
    let child: PageFloatLayoutContext | null = this;
    let parent = this.parent;
    let result: AttachedPageFloatLayoutContext | null;
    while (parent) {
      result = parent.getPreviousSiblingOf(
        child,
        this.floatReference,
        this.flowName,
        this.generatingNodePosition,
      );
      if (result) {
        return result;
      }
      child = parent;
      parent = parent.parent;
    }
    return null;
  }

  addPageFloat(float: PageFloat) {
    this.floatStore.addPageFloat(float);
  }

  getPageFloatLayoutContext(
    floatReference: FloatReference,
  ): PageFloatLayoutContext {
    if (floatReference === this.floatReference) {
      return this;
    }
    return this.getParent(floatReference).getPageFloatLayoutContext(
      floatReference,
    );
  }

  findPageFloatByNodePosition(
    nodePosition: Vtree.NodePosition,
  ): PageFloat | null {
    return this.floatStore.findPageFloatByNodePosition(nodePosition);
  }

  isForbidden(float: PageFloat): boolean {
    let context: PageFloatLayoutContext | null = this.getPageFloatLayoutContext(
      float.floatReference,
    );
    while (context) {
      if (context.state.forbiddenFloats.includes(float.getId())) {
        return true;
      }
      context = context.effectiveParent;
    }
    return false;
  }

  findPageFloatFragment(float: PageFloat): PageFloatFragment | null {
    if (float.floatReference !== this.floatReference) {
      const parent = this.getParent(float.floatReference);
      return parent.findPageFloatFragment(float);
    }
    const index = this.floatFragments.findIndex((f) => f.hasFloat(float));
    if (index >= 0) {
      return this.floatFragments[index];
    } else {
      return null;
    }
  }

  hasFloatFragments(condition?: (p1: PageFloatFragment) => boolean): boolean {
    if (this.floatFragments.length > 0) {
      if (!condition || this.floatFragments.some(condition)) {
        return true;
      }
    }
    if (this.parent) {
      return this.parent.hasFloatFragments(condition);
    } else {
      return false;
    }
  }

  hasContinuingFloatFragmentsInFlow(flowName: string): boolean {
    return this.hasFloatFragments(
      (fragment) =>
        fragment.continues &&
        fragment.getFlowName() === flowName &&
        fragment.floatSide !== "block-end",
    );
  }

  markPageFloatAnchorSeen(float: PageFloat) {
    if (!("footnotePolicy" in float)) {
      return;
    }
    let ctx: PageFloatLayoutContext | null = this;
    while (ctx) {
      ctx.state.footnoteAnchorsSeen.add(float.getId());
      ctx = ctx.parent ?? ctx.outerContext;
    }
  }

  registerPageFloatAnchor(float: PageFloat, anchorViewNode: Node) {
    this.state.floatAnchors[float.getId()] = anchorViewNode;
    // Record that this float's anchor has been seen at least once on this
    // page, propagating up the context hierarchy so the page-level context
    // can detect feedback loops. (Issue #1879)
    this.markPageFloatAnchorSeen(float);
  }

  /**
   * Whether this `footnote-policy: line` footnote has already triggered
   * invalidation (body reflow) at the current retry size. (Issue #2024, #2026)
   */
  hasInvalidatedForLineFootnote(float: PageFloat): boolean {
    if (float.floatReference === this.floatReference) {
      return (
        this.state.lineFootnoteInvalidationMaxBlockSize.get(float.getId()) ===
        this.footnoteMaxBlockSize
      );
    }
    return this.getParent(float.floatReference).hasInvalidatedForLineFootnote(
      float,
    );
  }

  /**
   * After replacing a discarded split area, the body must either break after
   * the call during this pass or reflow with the new area in place.
   */
  canSkipLineFootnoteReflow(
    float: PageFloat,
    canBreakAfterCall: boolean,
  ): boolean {
    const context = this.getPageFloatLayoutContext(float.floatReference);
    return (
      context.hasInvalidatedForLineFootnote(float) &&
      (canBreakAfterCall ||
        !context.state.staleSplitFootnotesRetried.has(float.getId()))
    );
  }

  /**
   * Mark that this `footnote-policy: line` footnote has triggered invalidation
   * at the current retry size, so subsequent placements suppress redundant
   * invalidation. (Issue #2024, #2026)
   */
  markInvalidatedForLineFootnote(float: PageFloat): void {
    if (float.floatReference === this.floatReference) {
      this.state.lineFootnoteInvalidationMaxBlockSize.set(
        float.getId(),
        this.footnoteMaxBlockSize,
      );
    } else {
      this.getParent(float.floatReference).markInvalidatedForLineFootnote(
        float,
      );
    }
  }

  deferPageFloat(continuation: PageFloatContinuation) {
    const float = continuation.float;
    if (float.floatReference === this.floatReference) {
      const index = this.state.floatsDeferredToNext.findIndex(
        (c) => c.float === float,
      );
      if (index >= 0) {
        this.state.floatsDeferredToNext.splice(index, 1, continuation);
      } else {
        this.state.floatsDeferredToNext.push(continuation);
      }
    } else {
      const parent = this.getParent(float.floatReference);
      parent.deferPageFloat(continuation);
    }
  }

  removeFloatDeferredToNext(float: PageFloat) {
    const index = this.state.floatsDeferredToNext.findIndex(
      (c) => c.float === float,
    );
    if (index >= 0) {
      this.state.floatsDeferredToNext.splice(index, 1);
    }
  }

  hasPrecedingFloatsDeferredToNext(
    float: PageFloat,
    ignoreReference?: boolean,
  ): boolean {
    if (!ignoreReference && float.floatReference !== this.floatReference) {
      return this.getParent(
        float.floatReference,
      ).hasPrecedingFloatsDeferredToNext(float, false);
    }
    const order = float.getOrder();
    const hasPrecedingFloatsDeferredToNext =
      this.state.floatsDeferredToNext.some(
        (c) =>
          c.float.getOrder() < order &&
          !float.isAllowedToPrecede(c.float) &&
          (!("footnotePolicy" in float) ||
            !this.state.floatsOfNextPage.has(c.float.getId()) ||
            !!this.findPageFloatFragment(c.float)),
      );
    if (hasPrecedingFloatsDeferredToNext) {
      return true;
    } else if (this.parent) {
      return this.parent.hasPrecedingFloatsDeferredToNext(float, true);
    } else {
      return false;
    }
  }

  getLastFollowingFloatInFragments(float: PageFloat): PageFloat | null {
    const order = float.getOrder();
    let lastFollowing: PageFloat | null = null;
    this.floatFragments.forEach((fragment) => {
      fragment.continuations.forEach((c) => {
        const f = c.float;
        const o = f.getOrder();
        if (o > order && (!lastFollowing || o > lastFollowing.getOrder())) {
          lastFollowing = f;
        }
      });
    });
    if (this.parent) {
      const lastFollowingOfParent =
        this.parent.getLastFollowingFloatInFragments(float);
      if (
        lastFollowingOfParent &&
        (!lastFollowing ||
          lastFollowingOfParent.getOrder() > lastFollowing.getOrder())
      ) {
        lastFollowing = lastFollowingOfParent;
      }
    }
    return lastFollowing;
  }

  getDeferredPageFloatContinuations(
    flowName?: string | null,
  ): PageFloatContinuation[] {
    flowName = flowName || this.flowName;
    let result = this.state.floatsDeferredFromPrevious.filter(
      (cont) => !flowName || cont.float.flowName === flowName,
    );
    if (this.parent) {
      result = this.parent
        .getDeferredPageFloatContinuations(flowName)
        .concat(result);
    }
    const getOutermostFloat = (float: PageFloat): PageFloat =>
      float.parentPageFloat ? getOutermostFloat(float.parentPageFloat) : float;
    const isFootnote = (float: PageFloat) => "footnotePolicy" in float;
    // The footnotes of a page float come before the part of it that continues on
    // this page, which can have more footnotes.
    return result.sort(
      ({ float: f1 }, { float: f2 }) =>
        getOutermostFloat(f1).getOrder() - getOutermostFloat(f2).getOrder() ||
        +isFootnote(f2) - +isFootnote(f1) ||
        f1.getOrder() - f2.getOrder(),
    );
  }

  getPageFloatContinuationsDeferredToNext(
    flowName?: string | null,
  ): PageFloatContinuation[] {
    flowName = flowName || this.flowName;
    const result = this.state.floatsDeferredToNext.filter(
      (cont) => !flowName || cont.float.flowName === flowName,
    );
    if (this.parent) {
      return this.parent
        .getPageFloatContinuationsDeferredToNext(flowName)
        .concat(result);
    } else {
      return result;
    }
  }

  protected trySetFootnoteRetryMaxBlockSize(currentOuter: number): boolean {
    const newMax =
      this.footnoteMaxBlockSize != null
        ? this.footnoteMaxBlockSize / 2
        : currentOuter / 2;
    if (newMax < MIN_FOOTNOTE_BLOCK_SIZE) {
      return false;
    }
    this.footnoteMaxBlockSize = newMax;
    return true;
  }

  isInvalidated() {
    return (
      this.state.invalidated || (!!this.parent && this.parent.isInvalidated())
    );
  }

  validate() {
    this.state.invalidated = false;
  }

  protected getAxes(): PageFloatAxes {
    return this;
  }

  protected toLogical(side: string): string {
    return toLogicalSide(side, this.getAxes());
  }

  protected toPhysical(side: string): string {
    return toPhysicalSide(side, this.getAxes());
  }

  protected toLogicalFloatSides(floatSide: string): string[] {
    return toLogicalFloatSides(floatSide, this.getAxes());
  }

  discardStashedFragments(floatReference: FloatReference) {
    if (floatReference !== this.floatReference) {
      this.getParent(floatReference).discardStashedFragments(floatReference);
      return;
    }
    this.state.stashedFloatFragments.splice(0);
  }

  getStashedFloatFragments(
    floatReference: FloatReference,
  ): PageFloatFragment[] {
    if (floatReference === this.floatReference) {
      return [...this.state.stashedFloatFragments].sort(
        (fr1, fr2) => fr2.getOrder() - fr1.getOrder(),
      ); // return in reverse order
    } else {
      return this.getParent(floatReference).getStashedFloatFragments(
        floatReference,
      );
    }
  }

  getFloatFragmentExclusions(): GeometryUtil.Shape[] {
    const result = this.floatFragments.map((fragment) =>
      fragment.getOuterShape(),
    );
    if (this.parent) {
      return this.parent.getFloatFragmentExclusions().concat(result);
    } else {
      return result;
    }
  }

  getLayoutConstraints(): LayoutType.LayoutConstraint[] {
    const constraints = this.parent ? this.parent.getLayoutConstraints() : [];
    return constraints.concat(this.state.layoutConstraints);
  }

  addLayoutConstraint(
    layoutConstraint: LayoutType.LayoutConstraint,
    floatReference: FloatReference,
  ) {
    if (floatReference === this.floatReference) {
      this.state.layoutConstraints.push(layoutConstraint);
    } else {
      this.getParent(floatReference).addLayoutConstraint(
        layoutConstraint,
        floatReference,
      );
    }
  }

  removeLayoutConstraint(layoutConstraint: LayoutType.LayoutConstraint) {
    const { layoutConstraints } = this.state;
    const index = layoutConstraints.indexOf(layoutConstraint);
    if (index >= 0) {
      layoutConstraints.splice(index, 1);
    }
  }

  lock() {
    this.state.locked = true;
  }

  unlock() {
    this.state.locked = false;
  }

  isLocked(): boolean {
    return this.state.locked;
  }
}

/** The only class that can be attached, which is what limits it to once. */
export class UnattachedPageFloatLayoutContext extends PageFloatLayoutContext {
  /**
   * A new context rather than a mutated one, which is what keeps a discarded
   * attempt's container out of the next one.
   */
  withContainer(container: Vtree.Container): AttachedPageFloatLayoutContext {
    return new AttachedPageFloatLayoutContext(
      this.identity(),
      container,
      this.state,
    );
  }
}

/** A context enters the tree when it is attached; an unattached one is never a parent. */
export abstract class ParentPageFloatLayoutContext
  extends PageFloatLayoutContext
  implements PageFloats.ParentPageFloatLayoutContext
{
  get children(): readonly AttachedPageFloatLayoutContext[] {
    return this.state.children;
  }

  abstract asAttached(): AttachedPageFloatLayoutContext | null;

  attachChildren(children: AttachedPageFloatLayoutContext[]) {
    children.forEach((child) => {
      this.state.children.push(child);
      child.reattachFloatFragments();
    });
  }

  detachChildren(): AttachedPageFloatLayoutContext[] {
    const children = this.state.children.splice(0);
    children.forEach((child) => {
      child.floatFragments.forEach((fragment) => {
        const elem = fragment.area.element;
        if (elem && elem.parentNode) {
          elem.parentNode.removeChild(elem);
        }
      });
    });
    return children;
  }

  collectPageFloatAnchors() {
    const anchors = Object.assign({}, this.state.floatAnchors);
    return this.state.children.reduce(
      (prev, child) => Object.assign(prev, child.collectPageFloatAnchors()),
      anchors,
    );
  }

  getFloatsDeferredToNextInChildContexts(): PageFloat[] {
    return this.getPageFloatContinuationsDeferredToNextInChildContexts().map(
      (c) => c.float,
    );
  }

  /**
   * Returns the page floats deferred to the next fragmentainer by the last
   * child context of each flow and its descendants, with the positions where
   * they continue.
   */
  getPageFloatContinuationsDeferredToNextInChildContexts(): PageFloatContinuation[] {
    let result: PageFloatContinuation[] = [];
    const done: (string | null)[] = [];
    for (let i = this.state.children.length - 1; i >= 0; i--) {
      const child = this.state.children[i];
      if (done.includes(child.flowName)) {
        continue;
      }
      done.push(child.flowName);
      result = result.concat(child.state.floatsDeferredToNext);
      result = result.concat(
        child.getPageFloatContinuationsDeferredToNextInChildContexts(),
      );
    }
    return result;
  }

  addPageFloatAnchorsFrom(other: ParentPageFloatLayoutContext) {
    Object.assign(this.state.floatAnchors, other.collectPageFloatAnchors());
  }

  findPageFloatAnchor(floatId: PageFloatID): Node | null {
    // Match collectPageFloatAnchors(): descendant registrations override
    // anchors recorded on ancestor contexts.
    for (let i = this.state.children.length - 1; i >= 0; i--) {
      const anchorViewNode =
        this.state.children[i].findPageFloatAnchor(floatId);
      if (anchorViewNode) {
        return anchorViewNode;
      }
    }
    return this.state.floatAnchors[floatId] ?? null;
  }

  protected hasRootMultiColumnFootnoteContext(): boolean {
    return this.state.children.some((child) => {
      let rootColumnCount = 0;
      for (const grandchild of child.state.children) {
        if (grandchild.generatingNodePosition) {
          continue;
        }
        rootColumnCount += 1;
        if (rootColumnCount > 1) {
          return true;
        }
      }
      return false;
    });
  }

  getPreviousSiblingOf(
    child: PageFloatLayoutContext | null,
    floatReference: FloatReference | null,
    flowName: string | null,
    generatingNodePosition: Vtree.NodePosition | null,
  ): AttachedPageFloatLayoutContext | null {
    let index = this.state.children.indexOf(
      child as AttachedPageFloatLayoutContext,
    );
    if (index < 0) {
      index = this.state.children.length;
    }
    for (let i = index - 1; i >= 0; i--) {
      let result: AttachedPageFloatLayoutContext | null =
        this.state.children[i];
      if (
        result.floatReference === floatReference &&
        result.flowName === flowName &&
        VtreeImpl.isSameNodePosition(
          result.generatingNodePosition,
          generatingNodePosition,
        )
      ) {
        return result;
      } else {
        result = result.getPreviousSiblingOf(
          null,
          floatReference,
          flowName,
          generatingNodePosition,
        );
        if (result) {
          return result;
        }
      }
    }
    return null;
  }
}

export class RootPageFloatLayoutContext extends ParentPageFloatLayoutContext {
  asAttached(): null {
    return null;
  }

  /**
   * Expose a previous rendered page's context to a temporary isolated root.
   * The context is stored as a pseudo-child so normal previous-sibling lookup
   * can seed deferred floats without making it this context's real parent.
   * (Issue #2026)
   */
  addPageFloatLayoutContextAsPreviousSibling(
    context: PageFloats.AttachedPageFloatLayoutContext,
  ) {
    // The interface is what the viewer hands back from a rendered page; this
    // module holds the only implementation of it.
    this.state.children.push(context as AttachedPageFloatLayoutContext);
  }

  /**
   * Remove `context` if it is the last child, and return whether it was.
   */
  removeLastChild(context: PageFloats.AttachedPageFloatLayoutContext): boolean {
    const children = this.state.children;
    if (children.length === 0 || children[children.length - 1] !== context) {
      return false;
    }
    children.pop();
    return true;
  }

  /**
   * Replace the child `previous` with `current`, and return whether it was a
   * child.
   */
  replaceChild(
    previous: PageFloats.AttachedPageFloatLayoutContext,
    current: PageFloats.AttachedPageFloatLayoutContext,
  ): boolean {
    const children = this.state.children;
    const index = children.indexOf(previous as AttachedPageFloatLayoutContext);
    if (index < 0) {
      return false;
    }
    children[index] = current as AttachedPageFloatLayoutContext;
    return true;
  }

  static createRoot(floatStore?: PageFloatStore): RootPageFloatLayoutContext {
    const identity = PageFloatLayoutContext.buildIdentity(
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    );
    return new RootPageFloatLayoutContext(
      floatStore ? { ...identity, floatStore } : identity,
    );
  }

  /**
   * Create a root context to lay out a page again apart from this one. It
   * shares the page floats of this context: a page float laid out again on
   * the page keeps its order and ID, so it does not precede the page floats
   * deferred from the previous page, and it is the same float as in their
   * contexts. (Issue #2323)
   */
  createIsolatedRoot(): RootPageFloatLayoutContext {
    return RootPageFloatLayoutContext.createRoot(this.floatStore);
  }
}

export class AttachedPageFloatLayoutContext
  extends ParentPageFloatLayoutContext
  implements PageFloats.AttachedPageFloatLayoutContext
{
  protected override getAxes(): PageFloatAxes {
    // Detached contexts have no inherited axes. Geometry follows the current
    // container, including writing-mode overrides applied to a footnote later.
    if (!this.container.writingMode) return this;
    return {
      writingMode: Css.getName(this.container.writingMode),
      direction:
        this.container.rtl == null
          ? this.direction
          : this.container.rtl
            ? Css.ident.rtl
            : Css.ident.ltr,
      pageSide: this.pageSide,
    };
  }

  asAttached(): AttachedPageFloatLayoutContext {
    return this;
  }

  /**
   * Null at the page level, whose parent is the container-less root, and in a
   * page float area, which has no parent at all.
   */
  protected readonly attachedParent: AttachedPageFloatLayoutContext | null;
  /** How a page float area's context reaches its column. (Issue #1675) */
  private readonly attachedOuter: AttachedPageFloatLayoutContext | null;

  constructor(
    identity: PageFloatContextIdentity,
    readonly container: Vtree.Container,
    state?: PageFloatContextState,
  ) {
    super(identity, state);
    this.attachedParent = identity.parent?.asAttached() ?? null;
    this.attachedOuter = identity.outerContext;
    this.reattachFloatFragments();
    // Registering here is what keeps an attachment inside its parent.
    PageFloatLayoutContext.register(this.parent, this);
  }

  protected override getParent(
    floatReference: FloatReference,
  ): AttachedPageFloatLayoutContext {
    const parent = this.attachedParent ?? this.attachedOuter;
    if (parent) {
      return parent;
    }
    throw new Error(`No PageFloatLayoutContext for ${floatReference}`);
  }

  override getPageFloatLayoutContext(
    floatReference: FloatReference,
  ): AttachedPageFloatLayoutContext {
    if (floatReference === this.floatReference) {
      return this;
    }
    return this.getParent(floatReference).getPageFloatLayoutContext(
      floatReference,
    );
  }

  private forbid(float: PageFloat) {
    // The page floats that contain it and have been moved to the next page.
    // Keep them there: the contexts of the region and the columns, where they
    // can be forbidden, are new when the page is laid out again.
    const movedFloats: PageFloat[] = [];
    let outer = float.parentPageFloat;
    while (outer && this.findFragmentsOnPage(outer).length === 0) {
      movedFloats.push(outer);
      const { floatReference, parentPageFloat } = outer;
      // The page float around it can be placed without it, except if both have
      // the same reference.
      outer =
        parentPageFloat?.floatReference === floatReference
          ? parentPageFloat
          : null;
    }
    if (movedFloats.length > 0) {
      this.state.forbiddenFloats.push(...movedFloats.map((f) => f.getId()));
      return;
    }
    const id = float.getId();
    const floatReference = float.floatReference;
    if (floatReference === this.floatReference) {
      if (!this.state.forbiddenFloats.includes(id)) {
        this.state.forbiddenFloats.push(id);
        const strategy = new PageFloatLayoutStrategyResolver().findByFloat(
          float,
        );
        strategy.forbid(float, this);
      }
    } else {
      const parent = this.getParent(floatReference);
      parent.forbid(float);
    }
  }

  addPageFloatFragment(
    floatFragment: PageFloatFragment,
    dontInvalidate?: boolean,
  ) {
    const floatReference = floatFragment.floatReference;
    if (floatReference !== this.floatReference) {
      const parent = this.getParent(floatReference);
      parent.addPageFloatFragment(floatFragment, dontInvalidate);
    } else if (!this.floatFragments.includes(floatFragment)) {
      this.floatFragments.push(floatFragment);
      this.floatFragments.sort((fr1, fr2) => fr1.getOrder() - fr2.getOrder());
    }
    if (!dontInvalidate) {
      this.invalidate();
    }
  }

  removePageFloatFragment(
    floatFragment: PageFloatFragment,
    dontInvalidate?: boolean,
  ) {
    const floatReference = floatFragment.floatReference;
    if (floatReference !== this.floatReference) {
      const parent = this.getParent(floatReference);
      parent.removePageFloatFragment(floatFragment, dontInvalidate);
    } else {
      const index = this.floatFragments.indexOf(floatFragment);
      if (index >= 0) {
        const fragment = this.floatFragments.splice(index, 1)[0];
        if (fragment.area) {
          removePageFloatArea(fragment.area);
        }
        if (!dontInvalidate) {
          // The next body pass has no exclusion for this area. If any of its
          // footnotes are placed again, the body must reflow even at the same
          // retry size. Stashing and scratch layouts keep their guards.
          for (const { float } of fragment.continuations) {
            this.state.lineFootnoteInvalidationMaxBlockSize.delete(
              float.getId(),
            );
            // A footnote in a page float is placed when the page float is laid
            // out, so the page float must be laid out again, and so must the
            // page floats that contain it.
            for (
              let outer = float.parentPageFloat;
              outer;
              outer = outer.parentPageFloat
            ) {
              const outerFragment = this.floatFragments.find((f) =>
                f.hasFloat(outer),
              );
              if (outerFragment) {
                this.removePageFloatFragment(outerFragment, true);
              }
            }
          }
          this.invalidate();
        }
      }
    }
  }

  hasCurrentAnchor(floatId: PageFloatID) {
    const anchorViewNode = this.findPageFloatAnchor(floatId);
    if (!anchorViewNode) {
      return false;
    }
    return this.container.element.contains(anchorViewNode);
  }

  /**
   * Find the fragments of the float in this context, in those around it, and in
   * those inside them, e.g. for the parent of a footnote on the page, which can
   * be in columns.
   */
  findFragmentsOnPage(float: PageFloat): PageFloatFragment[] {
    const outer = this.attachedParent ?? this.attachedOuter;
    return outer
      ? outer.findFragmentsOnPage(float)
      : this.findFragmentsInside(float);
  }

  private findFragmentsInside(float: PageFloat): PageFloatFragment[] {
    return [
      ...this.floatFragments.filter((f) => f.hasFloat(float)),
      ...this.state.children.flatMap((child) =>
        child.findFragmentsInside(float),
      ),
    ];
  }

  isAnchorAlreadyAppeared(floatId: PageFloatID) {
    const deferredFloats = this.getDeferredPageFloatContinuations();
    if (deferredFloats.some((cont) => cont.float.getId() === floatId)) {
      return true;
    }
    const anchorViewNode = this.findPageFloatAnchor(floatId);
    if (!anchorViewNode) {
      return false;
    }
    return this.container.element.contains(anchorViewNode);
  }

  private hasNonRootMultiColumnFootnoteContext(): boolean {
    return this.state.children.some((child) =>
      child.state.children.some((grandchild) =>
        LayoutHelper.containsNonRootMultiColumn(grandchild.container.element),
      ),
    );
  }

  private hasMultiColumnFootnoteContext(): boolean {
    return (
      this.hasRootMultiColumnFootnoteContext() ||
      this.hasNonRootMultiColumnFootnoteContext()
    );
  }

  initFootnoteRetryFromEmptyFragment(
    float: PageFloat,
    area: LayoutType.PageFloatArea,
  ): boolean {
    // Issue #1891: when the footnote call moves later in a multicol flow, the
    // first attempt may produce an empty fragment before footnoteMaxBlockSize
    // has been initialized. Seed the usual size-reduction loop from the space
    // currently available on the page instead of deferring the whole footnote.
    if (!(
      "footnotePolicy" in float &&
      this.footnoteMaxBlockSize == null &&
      this.state.footnoteAnchorsSeen.has(float.getId()) &&
      this.hasMultiColumnFootnoteContext()
    )) {
      return false;
    }
    const availableOuterBlockSize =
      (area.vertical ? area.width : area.height) +
      area.getInsetBefore() +
      area.getInsetAfter();
    return this.trySetFootnoteRetryMaxBlockSize(availableOuterBlockSize);
  }

  checkAndForbidNotAllowedFloat(): boolean {
    if (this.checkAndForbidFloatFollowingDeferredFloat()) {
      return true;
    }
    for (let i = this.floatFragments.length - 1; i >= 0; i--) {
      const fragment = this.floatFragments[i];
      const notAllowedFloat = fragment.findNotAllowedFloat(this);
      if (notAllowedFloat) {
        const isFootnote =
          fragment.area &&
          "isFootnote" in fragment.area &&
          (fragment.area as any).isFootnote;
        if (this.state.locked) {
          this.invalidate();
        } else {
          // Issue #1879, #2026: For multicol or `footnote-policy: line`
          // footnotes, try reducing the footnote size instead of forbidding
          // when the footnote's own area pushes its anchor out of reach.
          // Halving the size and retrying lets the footnote fragment at a size
          // that still allows the anchor to be reached during re-layout.
          const isLinePolicyFootnote =
            isFootnote &&
            "footnotePolicy" in notAllowedFloat &&
            notAllowedFloat.footnotePolicy === Css.ident.line;
          const retryFootnoteSizing =
            isFootnote &&
            !notAllowedFloat.insidePageFloatArea &&
            this.state.footnoteAnchorsSeen.has(notAllowedFloat.getId()) &&
            (isLinePolicyFootnote || this.hasMultiColumnFootnoteContext());
          if (retryFootnoteSizing) {
            const currentOuter =
              fragment.area.computedBlockSize +
              fragment.area.getInsetBefore() +
              fragment.area.getInsetAfter();
            if (this.trySetFootnoteRetryMaxBlockSize(currentOuter)) {
              // Retry with reduced size
              this.removePageFloatFragment(fragment);
              this.removeEndFloatFragments(fragment.floatSide);
              return true;
            }
            // Too small to display — fall through to forbid
          }
          // Before the page float around it is removed, too
          this.forbid(notAllowedFloat);
          this.removePageFloatFragment(fragment);

          // If the removed float is a block-end/inline-end float,
          // we should re-layout preceding floats with the same float direction.
          this.removeEndFloatFragments(fragment.floatSide);
        }
        return true;
      }
    }
    if (
      this.floatReference === FloatReference.REGION &&
      this.attachedParent?.isLocked()
    ) {
      return this.attachedParent.checkAndForbidNotAllowedFloat();
    }
    return false;
  }

  checkAndForbidFloatFollowingDeferredFloat(): boolean {
    const deferredFloats = this.getFloatsDeferredToNextInChildContexts();
    const floatsInFragments = this.floatFragments.flatMap((fr) =>
      fr.continuations.map((c) => c.float),
    );
    floatsInFragments.sort((f1, f2) => f2.getOrder() - f1.getOrder());
    for (const float of floatsInFragments) {
      const order = float.getOrder();
      if (
        deferredFloats.some(
          (d) => !float.isAllowedToPrecede(d) && order > d.getOrder(),
        )
      ) {
        if (this.state.locked) {
          this.invalidate();
        } else {
          this.forbid(float);
          const fragment = this.findPageFloatFragment(float);
          Asserts.assert(fragment);
          this.removePageFloatFragment(fragment);
          // The whole float is deferred, not only the rest of it, and the
          // floats beside it are placed again. (Issue #3064)
          this.removeFloatDeferredToNext(float);
          this.removeEndFloatFragments(fragment.floatSide);
        }
        return true;
      }
    }
    return false;
  }

  finish() {
    for (let i = this.floatFragments.length - 1; i >= 0; i--) {
      const fragment = this.floatFragments[i];
      // Remove a shared footnote area only when all its continuations are
      // stale. If some anchors remain on the page, let the normal placement
      // check below retry sizing or forbid the footnote whose anchor moved. It
      // also moves the page floats whose footnotes do not fit, one by one.
      const staleLineFootnote = fragment.continuations.every((continuation) => {
        const float = continuation.float;
        return (
          "footnotePolicy" in float &&
          float.footnotePolicy === Css.ident.line &&
          !float.insidePageFloatArea &&
          !this.hasCurrentAnchor(float.getId()) &&
          !this.state.floatsDeferredFromPrevious.some(
            (previous) => previous.float === float,
          )
        );
      });
      if (staleLineFootnote) {
        if (this.state.locked) {
          this.invalidate();
          return;
        }
        const float = fragment.continuations[0]?.float;
        if (
          fragment.continues &&
          fragment.continuations.length === 1 &&
          float &&
          !isFloatInTable(float) &&
          this.hasInvalidatedForLineFootnote(float) &&
          !this.state.staleSplitFootnotesRetried.has(float.getId())
        ) {
          // A long footnote can reserve so much space that a widows/orphans
          // break removes its call. Give it one retry with the placement
          // guard intact so the body can break after the call. (Issue #2029)
          this.state.staleSplitFootnotesRetried.add(float.getId());
          this.removePageFloatFragment(fragment, true);
          this.invalidate();
          return;
        }
        // A break can move all the calls off the page after their footnotes
        // have been placed. Keep those calls out of the retry so it cannot
        // place and discard the same area indefinitely.
        for (const { float } of fragment.continuations) {
          this.forbid(float);
        }
        this.removePageFloatFragment(fragment);
        return;
      }
    }
    if (this.checkAndForbidNotAllowedFloat()) {
      return;
    }
    for (let i = this.state.floatsDeferredToNext.length - 1; i >= 0; i--) {
      const continuation = this.state.floatsDeferredToNext[i];
      const float = continuation.float;
      const existingFragment = this.findPageFloatFragment(float);
      if (
        "footnotePolicy" in float &&
        float.footnotePolicy === Css.ident.line &&
        this.hasCurrentAnchor(float.getId()) &&
        !existingFragment &&
        !this.state.lineFootnoteFinishInvalidatedOnce.has(float.getId())
      ) {
        // Once the anchor line has already appeared on the page, a deferred
        // footnote-policy: line footnote can no longer move independently.
        // If a fragment already started on this page, the deferred part is
        // just the continuation and should remain allowed to split.
        // Forbid and invalidate at most once per footnote per page: the float
        // is re-deferred on every page-layout retry, so re-invalidating here
        // each time would never converge and would hang the renderer.
        // (Issue #2024)
        if (this.state.locked) {
          this.invalidate();
          return;
        }
        this.state.lineFootnoteFinishInvalidatedOnce.add(float.getId());
        this.removeFloatDeferredToNext(float);
        this.forbid(float);
        this.invalidate();
        return;
      }
    }
    const newFloatsOfNextPage: PageFloat[] = [];
    for (let i = this.state.floatsDeferredToNext.length - 1; i >= 0; i--) {
      const continuation = this.state.floatsDeferredToNext[i];
      if (!continuation.float.isAllowedOnContext(this)) {
        if (this.state.locked) {
          this.invalidate();
          return;
        }
        this.state.floatsDeferredToNext.splice(i, 1);
        const { float } = continuation;
        if (!this.state.floatsOfNextPage.has(float.getId())) {
          this.state.floatsOfNextPage.add(float.getId());
          newFloatsOfNextPage.push(float);
        }
      }
    }
    if (this.retryFootnotesAfter(newFloatsOfNextPage)) {
      return;
    }
    this.state.floatsDeferredFromPrevious.forEach((continuation) => {
      if (
        this.state.floatsDeferredToNext.findIndex((c) =>
          continuation.equals(c),
        ) >= 0
      ) {
        return;
      }
      if (this.floatFragments.some((f) => f.hasFloat(continuation.float))) {
        return;
      }
      this.state.floatsDeferredToNext.push(continuation);
    });
  }

  /**
   * Lay out the page again if footnotes were deferred only because of the given
   * floats, whose anchors have moved to the next page, e.g. in the table cell
   * before. (Issue #2935)
   */
  private retryFootnotesAfter(floatsOfNextPage: PageFloat[]): boolean {
    // They stay deferred until they are placed.
    const retry = this.state.floatsDeferredToNext.some(
      ({ float }) =>
        "footnotePolicy" in float &&
        floatsOfNextPage.some(
          (f) =>
            f.getOrder() < float.getOrder() && !float.isAllowedToPrecede(f),
        ) &&
        !this.isForbidden(float) &&
        !this.findPageFloatFragment(float) &&
        !this.hasPrecedingFloatsDeferredToNext(float),
    );
    if (retry) {
      this.invalidate();
    }
    return retry;
  }

  restoreStashedFragments(floatReference: FloatReference) {
    if (floatReference !== this.floatReference) {
      this.getParent(floatReference).restoreStashedFragments(floatReference);
      return;
    }
    this.state.stashedFloatFragments.forEach((stashed) => {
      this.addPageFloatFragment(stashed, true);
    });
    this.state.stashedFloatFragments.splice(0);
  }

  hasSameContainerAs(other: AttachedPageFloatLayoutContext): boolean {
    return this.container.element === other.container.element;
  }

  invalidate() {
    this.state.invalidated = true;
    if (this.state.locked) {
      return;
    }
    this.state.children.forEach((child) => {
      // Since the same container element is shared by a region page float
      // layout context and a column page float layout context in a single
      // column region, view elements of float fragments of the child (column)
      // context need to be removed here.
      if (this.hasSameContainerAs(child)) {
        child.floatFragments.forEach((fragment) => {
          const elem = fragment.area.element;
          if (elem && elem.parentNode) {
            elem.parentNode.removeChild(elem);
          }
        });
      }
    });
    this.container.clear();
    this.state.children.forEach((child) => {
      child.state.layoutConstraints.splice(0);
    });
    this.state.children.splice(0);
    Object.keys(this.state.floatAnchors).forEach((k) => {
      delete this.state.floatAnchors[k];
    });
  }

  removeEndFloatFragments(floatSide: string) {
    const logicalFloatSide = this.toLogicalFloatSides(floatSide)[0];
    if (logicalFloatSide === "block-end" || logicalFloatSide === "inline-end") {
      let i = 0;
      while (i < this.floatFragments.length) {
        const fragment = this.floatFragments[i];
        const fragmentFloatSide = this.toLogicalFloatSides(
          fragment.floatSide,
        )[0];
        if (fragmentFloatSide === logicalFloatSide) {
          this.removePageFloatFragment(fragment);
        } else {
          i++;
        }
      }
    }
  }

  private isFragmentInCurrentContainer(fragment: PageFloatFragment): boolean {
    if (this.floatReference !== FloatReference.REGION) {
      return true;
    }
    const area = fragment.area as Partial<LayoutType.PageFloatArea>;
    return !area.parentElement || area.parentElement === this.container.element;
  }

  stashEndFloatFragments(
    float: PageFloat,
    excluded: PageFloatFragment | null = null,
  ) {
    const floatReference = float.floatReference;
    if (floatReference !== this.floatReference) {
      this.getParent(floatReference).stashEndFloatFragments(float, excluded);
      return;
    }
    const logicalFloatSide = this.toLogicalFloatSides(float.floatSide)[0];
    if (
      logicalFloatSide === "block-end" ||
      logicalFloatSide === "snap-block" ||
      logicalFloatSide === "inline-end" ||
      logicalFloatSide === "snap-inline"
    ) {
      let i = 0;
      while (i < this.floatFragments.length) {
        const fragment = this.floatFragments[i];
        const fragmentFloatSide = this.toLogicalFloatSides(
          fragment.floatSide,
        )[0];
        if (
          fragment !== excluded &&
          this.isFragmentInCurrentContainer(fragment) &&
          (fragmentFloatSide === logicalFloatSide ||
            (logicalFloatSide === "snap-block" &&
              fragmentFloatSide === "block-end") ||
            (logicalFloatSide === "snap-inline" &&
              fragmentFloatSide === "inline-end")) &&
          fragment.shouldBeStashedBefore(float)
        ) {
          this.state.stashedFloatFragments.push(fragment);
          this.floatFragments.splice(i, 1);
        } else {
          i++;
        }
      }
    }
  }

  private getLimitValue(
    side: string,
    side2: string | null | undefined,
    layoutContext: Vtree.LayoutContext,
    clientLayout: Vtree.ClientLayout,
    condition?: (
      p1: PageFloatFragment,
      p2: AttachedPageFloatLayoutContext,
    ) => boolean,
    includeParent: boolean = true,
    excludedArea?: LayoutType.PageFloatArea,
  ): number {
    const logicalSide = this.toLogical(side);
    const physicalSide = this.toPhysical(side);
    const logicalSide2 = side2 && this.toLogical(side2);
    const physicalSide2 = side2 && this.toPhysical(side2);
    const limit = this.getLimitValueInner(
      logicalSide,
      logicalSide2,
      layoutContext,
      clientLayout,
      condition,
      excludedArea,
    );
    const attachedParent = this.attachedParent;
    if (includeParent && attachedParent) {
      const parentLimit = attachedParent.getLimitValue(
        physicalSide,
        physicalSide2,
        layoutContext,
        clientLayout,
        condition,
        includeParent,
        excludedArea,
      );
      switch (physicalSide) {
        case "top":
          return Math.max(limit, parentLimit);
        case "left":
          return Math.max(limit, parentLimit);
        case "bottom":
          return Math.min(limit, parentLimit);
        case "right":
          return Math.min(limit, parentLimit);
        default:
          Asserts.fail("Should be unreachable");
      }
    }
    return limit;
  }

  private getLimitValueInner(
    logicalSide: string,
    logicalSide2: string | null | undefined,
    layoutContext: Vtree.LayoutContext,
    clientLayout: Vtree.ClientLayout,
    condition?: (
      p1: PageFloatFragment,
      p2: AttachedPageFloatLayoutContext,
    ) => boolean,
    excludedArea?: LayoutType.PageFloatArea,
  ): number {
    const limits = this.getLimitValuesInner(
      layoutContext,
      clientLayout,
      condition,
      logicalSide,
      logicalSide2,
      excludedArea,
    );
    return limits[this.toPhysical(logicalSide)];
  }

  private getLimitValuesInner(
    layoutContext: Vtree.LayoutContext,
    clientLayout: Vtree.ClientLayout,
    condition?: (
      p1: PageFloatFragment,
      p2: AttachedPageFloatLayoutContext,
    ) => boolean,
    logicalSide?: string,
    logicalSide2?: string | null,
    excludedArea?: LayoutType.PageFloatArea,
  ): {
    top: number;
    left: number;
    bottom: number;
    right: number;
    floatMinWrapBlockStart: number;
    floatMinWrapBlockEnd: number;
  } {
    const offsetX = this.container.originX;
    const offsetY = this.container.originY;
    const paddingRect = this.container.getPaddingRect();
    let limits = {
      top: paddingRect.y1 - offsetY,
      left: paddingRect.x1 - offsetX,
      bottom: paddingRect.y2 - offsetY,
      right: paddingRect.x2 - offsetX,
      floatMinWrapBlockStart: 0,
      floatMinWrapBlockEnd: 0,
    };
    // During column balancing, the container's JS block-size (width for
    // vertical, height for horizontal) may be reduced while the CSS element
    // dimensions stay at the original value. Use the original CSS dimensions
    // for float limit calculations to keep consistency with float fragment
    // positions, which are based on the real DOM layout. (Issue #1764)
    // Only apply when CSS > JS (balancing reduced JS), not when CSS < JS
    // (footnotes reduced CSS via adjustColumnBlockSizeForBlockEndFloats).
    if (this.container.vertical) {
      const cssWidth = parseFloat(this.container.element?.style?.width);
      if (isFinite(cssWidth) && cssWidth > this.container.width) {
        limits.right += cssWidth - this.container.width;
      }
    } else {
      const cssHeight = parseFloat(this.container.element?.style?.height);
      if (isFinite(cssHeight) && cssHeight > this.container.height) {
        limits.bottom += cssHeight - this.container.height;
      }
    }

    function resolveLengthPercentage(numeric, viewNode, containerLength) {
      if (numeric.unit === "%") {
        return (containerLength * numeric.num) / 100;
      } else {
        return layoutContext.convertLengthToPx(numeric, viewNode, clientLayout);
      }
    }
    const fragments = this.floatFragments;
    if (fragments.length > 0) {
      limits = fragments.reduce((l, f) => {
        if (f.area === excludedArea) {
          return l;
        }
        if (!this.isFragmentInCurrentContainer(f)) {
          return l;
        }
        if (condition && !condition(f, this)) {
          return l;
        }
        const [logicalFloatSide, logicalFloatSide2] = this.toLogicalFloatSides(
          f.floatSide,
        );
        if (
          logicalFloatSide2 &&
          ((logicalSide &&
            logicalFloatSide2.includes("block") ===
              logicalSide.includes("block") &&
            logicalFloatSide2 !== logicalSide) ||
            (logicalSide2 &&
              logicalFloatSide2.includes("block") ===
                logicalSide2.includes("block") &&
              logicalFloatSide2 !== logicalSide2))
        ) {
          // Preceding page floats on the opposite side should not affect
          // the positioning limit. (Issue #1549)
          return l;
        }
        const area = f.area;
        const floatMinWrapBlock = f.continuations[0].float.floatMinWrapBlock;
        const physicalSide = this.toPhysical(logicalFloatSide);
        const outerRight =
          area.left + area.getInsetLeft() + area.width + area.getInsetRight();
        const outerBottom =
          area.top + area.getInsetTop() + area.height + area.getInsetBottom();
        let {
          top,
          left,
          bottom,
          right,
          floatMinWrapBlockStart,
          floatMinWrapBlockEnd,
        } = l;
        const oldLimit = l[physicalSide];
        switch (physicalSide) {
          case "top":
            top = Math.max(top, outerBottom);
            break;
          case "bottom":
            bottom = Math.min(bottom, area.top);
            break;
          case "left":
            left = Math.max(left, outerRight);
            break;
          case "right":
            right = Math.min(right, area.left);
            break;
          default:
            throw new Error(`Unknown logical float side: ${logicalFloatSide}`);
        }
        const newLimit = { top, left, bottom, right }[physicalSide];
        if (
          floatMinWrapBlock &&
          newLimit !== oldLimit &&
          logicalFloatSide.startsWith("block-")
        ) {
          const wrap = resolveLengthPercentage(
            floatMinWrapBlock,
            (area as any).rootViewNodes[0],
            area.vertical
              ? paddingRect.x2 - paddingRect.x1
              : paddingRect.y2 - paddingRect.y1,
          ) as number;
          if (logicalFloatSide === "block-start") floatMinWrapBlockStart = wrap;
          else floatMinWrapBlockEnd = wrap;
        }
        return {
          top,
          left,
          bottom,
          right,
          floatMinWrapBlockStart,
          floatMinWrapBlockEnd,
        };
      }, limits);
    }
    limits.left += offsetX;
    limits.right += offsetX;
    limits.top += offsetY;
    limits.bottom += offsetY;
    return limits;
  }

  /**
   * @param anchorEdge Null indicates that the anchor is not in the current
   *     container.
   * @return Logical float side (snap-block is resolved when init=false). Null
   *     indicates that the float area does not fit inside the container
   */
  setFloatAreaDimensions(
    area: LayoutType.PageFloatArea,
    floatReference: FloatReference,
    floatSide: string,
    anchorEdge: number | null,
    init: boolean,
    force: boolean,
    condition: PageFloatPlacementCondition,
  ): string | null {
    if (floatReference !== this.floatReference) {
      const parent = this.getParent(floatReference);
      return parent.setFloatAreaDimensions(
        area,
        floatReference,
        floatSide,
        anchorEdge,
        init,
        force,
        condition,
      );
    }
    const logicalFloatSides = this.toLogicalFloatSides(floatSide);
    if (logicalFloatSides[0] === "snap-block") {
      if (!condition["block-start"] && !condition["block-end"]) {
        return null;
      }
    } else if (logicalFloatSides[0].includes("block")) {
      if (!condition[logicalFloatSides[0]]) {
        return null;
      }
    }

    // Preceding page floats on the opposite side should not affect
    // the positioning limit unless clear:inline-start/end is specified.
    // (Issue #1549, #1550)
    const inlineSideForBlockLimit = logicalFloatSides.find(
      (s) =>
        s.includes("inline") &&
        condition[s === "inline-start" ? "inline-end" : "inline-start"],
    );
    const blockSideForInlineLimit = logicalFloatSides.find((s) =>
      s.includes("block"),
    );
    const includeParentLimits = true;

    let blockStart = this.getLimitValue(
      "block-start",
      inlineSideForBlockLimit,
      area.layoutContext,
      area.clientLayout,
      undefined,
      includeParentLimits,
      area,
    );
    let blockEnd = this.getLimitValue(
      "block-end",
      inlineSideForBlockLimit,
      area.layoutContext,
      area.clientLayout,
      undefined,
      includeParentLimits,
      area,
    );
    let inlineStart = this.getLimitValue(
      "inline-start",
      blockSideForInlineLimit,
      area.layoutContext,
      area.clientLayout,
      undefined,
      includeParentLimits,
      area,
    );
    let inlineEnd = this.getLimitValue(
      "inline-end",
      blockSideForInlineLimit,
      area.layoutContext,
      area.clientLayout,
      undefined,
      includeParentLimits,
      area,
    );
    // A footnote can change the progression of either axis without changing
    // their orientation. Limits arrive in the containing context's axes, but
    // sizes and positioning below use the area's own axes.
    const parallelAxes = area.vertical === this.container.vertical;
    const reverseBlock =
      parallelAxes && area.getBoxDir() !== this.container.getBoxDir();
    const reverseInline =
      parallelAxes && area.getInlineDir() !== this.container.getInlineDir();
    if (reverseBlock) [blockStart, blockEnd] = [blockEnd, blockStart];
    if (reverseInline) [inlineStart, inlineEnd] = [inlineEnd, inlineStart];
    const areaSide = (side: string): string => {
      if (
        (side.startsWith("block-") && reverseBlock) ||
        (side.startsWith("inline-") && reverseInline)
      ) {
        return side.endsWith("start")
          ? side.replace("start", "end")
          : side.replace("end", "start");
      }
      return side;
    };
    const blockOffset = area.vertical ? area.originX : area.originY;
    const inlineOffset = area.vertical ? area.originY : area.originX;
    // For footnotes, skip clamping blockStart/blockEnd to the area's own
    // dimensions. The area dimensions may be constrained by max-block-size
    // (max-height in horizontal, max-width in vertical), but the footnote
    // needs the full page limits for correct block-end positioning.
    // After positioning, the block dimension is clamped to max-block-size
    // in setupFloatArea. (Issue #1878)
    if (!area.isFootnote) {
      const start = area.vertical
        ? area.getBoxDir() < 0
          ? area.left + area.getInsetLeft() + area.width + area.getInsetRight()
          : area.left
        : area.top;
      const end = area.vertical
        ? area.getBoxDir() < 0
          ? area.left
          : area.left + area.getInsetLeft() + area.width + area.getInsetRight()
        : area.top + area.getInsetTop() + area.height + area.getInsetBottom();
      const dir = area.getBoxDir();
      blockStart =
        dir * Math.max(dir * blockStart, dir * (start + blockOffset));
      blockEnd = dir * Math.min(dir * blockEnd, dir * (end + blockOffset));
    }

    function limitBlockStartEndValueWithOpenRect(getRect, rect) {
      let openRect = getRect(area.bands, rect);
      if (openRect) {
        if (area.vertical) {
          openRect = GeometryUtil.unrotateBox(openRect, area.getBoxDir());
        }
        const start = area.vertical
          ? area.getBoxDir() < 0
            ? openRect.x2
            : openRect.x1
          : openRect.y1;
        const end = area.vertical
          ? area.getBoxDir() < 0
            ? openRect.x1
            : openRect.x2
          : openRect.y2;
        const dir = area.getBoxDir();
        blockStart = dir * Math.max(dir * blockStart, dir * start);
        blockEnd = dir * Math.min(dir * blockEnd, dir * end);
        return true;
      } else {
        return force;
      }
    }
    let blockSize: number;
    let inlineSize: number;
    let outerBlockSize: number;
    let outerInlineSize: number;
    if (init) {
      const rect = area.vertical
        ? GeometryUtil.rotateBox(
            new GeometryUtil.Rect(
              Math.min(blockStart, blockEnd),
              Math.min(inlineStart, inlineEnd),
              Math.max(blockStart, blockEnd),
              Math.max(inlineStart, inlineEnd),
            ),
            area.getBoxDir(),
          )
        : new GeometryUtil.Rect(inlineStart, blockStart, inlineEnd, blockEnd);
      if (
        areaSide(logicalFloatSides[0]) === "block-start" ||
        logicalFloatSides[0] === "snap-block" ||
        areaSide(logicalFloatSides[0]) === "inline-start" ||
        logicalFloatSides[0] === "snap-inline"
      ) {
        if (
          !limitBlockStartEndValueWithOpenRect(
            GeometryUtil.findUppermostFullyOpenRect,
            rect,
          )
        ) {
          return null;
        }
      }
      if (
        areaSide(logicalFloatSides[0]) === "block-end" ||
        logicalFloatSides[0] === "snap-block" ||
        areaSide(logicalFloatSides[0]) === "inline-end" ||
        logicalFloatSides[0] === "snap-inline"
      ) {
        if (
          !limitBlockStartEndValueWithOpenRect(
            GeometryUtil.findBottommostFullyOpenRect,
            rect,
          )
        ) {
          return null;
        }
      }
      // For footnotes with a valid anchor edge, constrain the available
      // block space so the footnote starts no higher than the anchor
      // position. This enables footnote fragmentation: content that
      // doesn't fit below the anchor overflows and is deferred to the
      // next page.
      if (
        area.isFootnote &&
        anchorEdge !== null &&
        isFinite(anchorEdge) &&
        logicalFloatSides[0] === "block-end"
      ) {
        if (reverseBlock) {
          blockEnd =
            this.container.getBoxDir() < 0
              ? Math.min(blockEnd, anchorEdge)
              : Math.max(blockEnd, anchorEdge);
        } else if (area.getBoxDir() < 0) {
          blockStart = Math.min(blockStart, anchorEdge);
        } else {
          blockStart = Math.max(blockStart, anchorEdge);
        }
      }
      outerBlockSize = (blockEnd - blockStart) * area.getBoxDir();
      // Issue #1879: Apply footnoteMaxBlockSize constraint from iterative
      // retry. When a footnote was found too large (anchor not reachable
      // in multi-column re-layout), this limits the footnote area.
      if (area.isFootnote && this.footnoteMaxBlockSize != null) {
        outerBlockSize = Math.min(outerBlockSize, this.footnoteMaxBlockSize);
        // Keep the containing page's block-end fixed, even if the footnote
        // uses the opposite block progression.
        if (reverseBlock) {
          blockEnd = blockStart + area.getBoxDir() * outerBlockSize;
        } else {
          blockStart = blockEnd - area.getBoxDir() * outerBlockSize;
        }
      }
      blockSize = Math.max(
        0,
        outerBlockSize - area.getInsetBefore() - area.getInsetAfter(),
      );
      outerInlineSize = (inlineEnd - inlineStart) * area.getInlineDir();
      inlineSize = outerInlineSize - area.getInsetStart() - area.getInsetEnd();
      if (!force && (blockSize <= 0 || inlineSize <= 0)) {
        return null;
      }
    } else {
      // computedBlockSize already includes the border-box size (padding +
      // border) of the root float elements and any positive trailing margin.
      // However, negative trailing margin is not reflected, so only add the
      // negative part of margin-after here. (Issue #1752)
      const marginAfter = area.getContentBlockMarginAfter();
      blockSize = Math.max(
        0,
        area.computedBlockSize + Math.min(0, marginAfter),
      );
      outerBlockSize = blockSize + area.getInsetBefore() + area.getInsetAfter();
      if (
        area.isFootnote &&
        this.footnoteMaxBlockSize != null &&
        outerBlockSize > this.footnoteMaxBlockSize
      ) {
        // A completed shared area must obey the same retry budget as its
        // initial layout. Otherwise merging a later footnote grows it past
        // the limit again and the next retry needlessly truncates earlier notes.
        return null;
      }
      if (logicalFloatSides[0] === "snap-block") {
        if (anchorEdge === null) {
          // Deferred from previous container
          logicalFloatSides[0] = "block-start";
        } else {
          const containerRect = this.container.getPaddingRect();
          const fromStart =
            this.container.getBoxDir() *
            (anchorEdge -
              (this.container.vertical
                ? this.container.getBoxDir() < 0
                  ? containerRect.x2
                  : containerRect.x1
                : containerRect.y1));
          const fromEnd =
            this.container.getBoxDir() *
            ((this.container.vertical
              ? this.container.getBoxDir() < 0
                ? containerRect.x1
                : containerRect.x2
              : containerRect.y2) -
              anchorEdge -
              outerBlockSize);
          if (fromStart <= fromEnd) {
            logicalFloatSides[0] = "block-start";
          } else {
            logicalFloatSides[0] = "block-end";
          }
        }
        if (!condition[logicalFloatSides[0]]) {
          if (condition["block-end"]) {
            logicalFloatSides[0] = "block-end";
          } else {
            return null;
          }
        }
      } else if (logicalFloatSides[0] === "snap-inline") {
        if (anchorEdge === null) {
          // Deferred from previous container
          logicalFloatSides[0] = "inline-start";
        } else {
          // FIXME: snap-inline should be resolved based on the anchor's inline position
          if (condition["inline-start"]) {
            logicalFloatSides[0] = "inline-start";
          } else if (condition["inline-end"]) {
            logicalFloatSides[0] = "inline-end";
          } else {
            return null;
          }
        }
      }
      if (
        logicalFloatSides[0] === "inline-start" ||
        logicalFloatSides[0] === "inline-end" ||
        logicalFloatSides[1]
      ) {
        // If the page float is "inline-start" or "inline-end" or has two sides
        // (e.g. "block-start inline-end"), the inline size is determined by the content size.
        const sizes = Sizing.getSize(area.clientLayout, area.element, [
          Sizing.Size.FIT_CONTENT_INLINE_SIZE,
          Sizing.Size.MIN_CONTENT_INLINE_SIZE,
        ]);
        // The fit-content size is limited by the page, not by the column in
        // which the content has been laid out. (Issue #3062)
        inlineSize = Math.min(
          sizes[Sizing.Size.FIT_CONTENT_INLINE_SIZE],
          Math.max(
            area.vertical ? area.height : area.width,
            sizes[Sizing.Size.MIN_CONTENT_INLINE_SIZE],
          ),
        );
      } else if (area.adjustContentRelativeSize) {
        inlineSize = area.getContentInlineSize();
      } else {
        inlineSize = area.vertical ? area.height : area.width;
      }
      outerInlineSize = inlineSize + area.getInsetStart() + area.getInsetEnd();
      let availableBlockSize = (blockEnd - blockStart) * area.getBoxDir();
      let availableInlineSize = (inlineEnd - inlineStart) * area.getInlineDir();
      if (!force && !area.isFootnote) {
        // The floats on the opposite side, ignored so far, count if there is
        // no room beside them. Moved away from them, the float can overlap
        // others. The space only gets smaller, so this ends. (Issue #3054)
        let availableSize: number;
        do {
          availableSize = availableBlockSize + availableInlineSize;
          [blockStart, blockEnd] = this.limitByOverlappingFloats(
            area,
            "block",
            [blockStart, blockEnd],
            logicalFloatSides.includes("inline-end")
              ? inlineEnd - outerInlineSize * area.getInlineDir()
              : inlineStart,
            outerInlineSize * area.getInlineDir(),
          );
          availableBlockSize = (blockEnd - blockStart) * area.getBoxDir();
          [inlineStart, inlineEnd] = this.limitByOverlappingFloats(
            area,
            "inline",
            [inlineStart, inlineEnd],
            logicalFloatSides.includes("block-end") ||
              logicalFloatSides.join() === "inline-end"
              ? blockEnd - outerBlockSize * area.getBoxDir()
              : blockStart,
            outerBlockSize * area.getBoxDir(),
          );
          availableInlineSize = (inlineEnd - inlineStart) * area.getInlineDir();
        } while (availableBlockSize + availableInlineSize < availableSize);
      }
      if (
        !force &&
        (availableBlockSize < outerBlockSize ||
          availableInlineSize < outerInlineSize)
      ) {
        return null;
      }
    }
    blockStart -= blockOffset;
    blockEnd -= blockOffset;
    inlineStart -= inlineOffset;
    inlineEnd -= inlineOffset;
    const placementFloatSides = logicalFloatSides.map(areaSide);

    if (
      placementFloatSides.some(
        (s) => s === "inline-start" || s === "snap-inline",
      ) ||
      (placementFloatSides.length === 1 &&
        (placementFloatSides[0] === "block-start" ||
          placementFloatSides[0] === "snap-block"))
    ) {
      area.setInlinePosition(inlineStart, inlineSize);
    } else if (
      placementFloatSides.some((s) => s === "inline-end") ||
      (placementFloatSides.length === 1 &&
        placementFloatSides[0] === "block-end")
    ) {
      area.setInlinePosition(
        inlineEnd - outerInlineSize * area.getInlineDir(),
        inlineSize,
      );
    }
    if (
      placementFloatSides.some(
        (s) => s === "block-start" || s === "snap-block",
      ) ||
      (placementFloatSides.length === 1 &&
        (placementFloatSides[0] === "inline-start" ||
          placementFloatSides[0] === "snap-inline"))
    ) {
      area.setBlockPosition(blockStart, blockSize);
    } else if (
      placementFloatSides.some((s) => s === "block-end") ||
      (placementFloatSides.length === 1 &&
        placementFloatSides[0] === "inline-end")
    ) {
      const blockPosition = blockEnd - outerBlockSize * area.getBoxDir();
      area.setBlockPosition(blockPosition, blockSize);
    }

    return logicalFloatSides.join(" ");
  }

  /**
   * Reduce the space for a float area in the axis by the floats that overlap
   * it in the other axis, where it starts at `crossStart` and has the size
   * `crossSize` (negative if the progression is reversed)
   */
  private limitByOverlappingFloats(
    area: LayoutType.PageFloatArea,
    axis: "block" | "inline",
    [start, end]: [number, number],
    crossStart: number,
    crossSize: number,
  ): [number, number] {
    const crossMin = Math.min(crossStart, crossStart + crossSize) + 1;
    const crossMax = Math.max(crossStart, crossStart + crossSize) - 1;
    const horizontal = (axis === "inline") === area.vertical;
    const dir = axis === "block" ? area.getBoxDir() : area.getInlineDir();
    const [startLimit, endLimit] = ["start", "end"].map((side) =>
      this.getLimitValue(
        `${axis}-${side}`,
        undefined,
        area.layoutContext,
        area.clientLayout,
        (fragment) => {
          const { x1, y1, x2, y2 } = fragment.getOuterRect();
          const [min, max] = horizontal ? [x1, x2] : [y1, y2];
          return min < crossMax && max > crossMin;
        },
        true,
        area,
      ),
    );
    return [
      dir * Math.max(dir * start, dir * startLimit),
      dir * Math.min(dir * end, dir * endLimit),
    ];
  }

  reattachFloatFragments() {
    const parent = this.container.element && this.container.element.parentNode;
    if (parent) {
      this.floatFragments.forEach((fragment) => {
        parent.appendChild(fragment.area.element);
      });
    }
  }

  getMaxReachedAfterEdge(): number {
    const dir = this.container.getBoxDir();
    return this.floatFragments.reduce(
      (edge, fragment) => {
        const rect = fragment.getOuterRect();
        const after = this.container.vertical
          ? dir < 0
            ? rect.x1
            : rect.x2
          : rect.y2;
        return dir * Math.max(dir * edge, dir * after);
      },
      dir < 0 ? Infinity : 0,
    );
  }

  /** Limits are expressed in the requesting column's axes through all ancestors. */
  getBlockEndEdgeOfBlockStartFloats(
    inlinePos?: number,
    writingMode: string = this.container.writingMode,
  ): number {
    return this.getFloatEdge(
      CssLogicalUtil.toPhysical("block-start", writingMode),
      inlinePos,
    );
  }

  getBlockStartEdgeOfBlockEndFloats(
    inlinePos?: number,
    writingMode: string = this.container.writingMode,
  ): number {
    return this.getFloatEdge(
      CssLogicalUtil.toPhysical("block-end", writingMode),
      inlinePos,
    );
  }

  private getFloatEdge(physicalSide: string, inlinePos?: number): number {
    const vertical = physicalSide === "left" || physicalSide === "right";
    const lowSide = physicalSide === "left" || physicalSide === "top";
    const merge = lowSide ? Math.max : Math.min;
    let edge = NaN;
    for (const fragment of this.floatFragments) {
      if (
        !this.toLogicalFloatSides(fragment.floatSide).some(
          (side) => this.toPhysical(side) === physicalSide,
        )
      )
        continue;
      const rect = fragment.getOuterRect();
      if (
        inlinePos !== undefined &&
        isFinite(inlinePos) &&
        !(vertical
          ? rect.y1 <= inlinePos && inlinePos <= rect.y2
          : rect.x1 <= inlinePos && inlinePos <= rect.x2)
      )
        continue;
      const fragmentEdge = vertical
        ? lowSide
          ? rect.x2
          : rect.x1
        : lowSide
          ? rect.y2
          : rect.y1;
      edge = isFinite(edge) ? merge(edge, fragmentEdge) : fragmentEdge;
    }
    // Preserve the physical side instead of reinterpreting a logical side in
    // an ancestor whose block progression can run in the opposite direction.
    const parentEdge = this.attachedParent?.getFloatEdge(
      physicalSide,
      inlinePos,
    );
    if (parentEdge !== undefined && isFinite(parentEdge)) {
      edge = isFinite(edge) ? merge(edge, parentEdge) : parentEdge;
    }
    return edge;
  }

  getPageFloatClearEdge(clear: string, column: LayoutType.Column): number {
    const shouldIgnoreFloatForClear = (floatSide: string) => {
      const logicalFloatSides = this.toLogicalFloatSides(floatSide);
      const primaryLogicalFloatSide = logicalFloatSides[0];
      if (clear === "both") {
        return primaryLogicalFloatSide === "block-end";
      }
      if (clear === "inline-start") {
        return (
          logicalFloatSides.includes("inline-end") ||
          primaryLogicalFloatSide === "block-end"
        );
      }
      if (clear === "inline-end") {
        return (
          logicalFloatSides.includes("inline-start") ||
          primaryLogicalFloatSide === "block-start" ||
          primaryLogicalFloatSide === "block-end"
        );
      }
      return false;
    };

    function isContinuationOfAlreadyAppearedFloat(
      context: AttachedPageFloatLayoutContext,
    ) {
      return (continuation: PageFloatContinuation) =>
        !shouldIgnoreFloatForClear(continuation.float.floatSide) &&
        context.isAnchorAlreadyAppeared(continuation.float.getId());
    }

    function isFragmentWithAlreadyAppearedFloat(
      fragment: PageFloatFragment,
      context: AttachedPageFloatLayoutContext,
    ) {
      if (shouldIgnoreFloatForClear(fragment.floatSide)) {
        // Block-end page floats, including footnotes, are positioned after the
        // current block and must not force inline-side clear on normal blocks.
        // (Issue #1987, revisiting Issue #1550 behavior)
        return false;
      }
      return fragment.continuations.some(
        isContinuationOfAlreadyAppearedFloat(context),
      );
    }
    const columnRect = column.getPaddingRect();
    const columnBlockEnd = column.vertical
      ? column.getBoxDir() < 0
        ? columnRect.x1
        : columnRect.x2
      : columnRect.y2;
    let context: AttachedPageFloatLayoutContext | null = this;
    while (context) {
      if (
        context.state.floatsDeferredToNext.some(
          isContinuationOfAlreadyAppearedFloat(context),
        )
      ) {
        return columnBlockEnd;
      }
      context = context.attachedParent;
    }

    function hasFragmentWithAlreadyAppearedFloat(
      context: AttachedPageFloatLayoutContext,
    ) {
      return (
        context.floatFragments.some((fragment) =>
          isFragmentWithAlreadyAppearedFloat(fragment, context),
        ) ||
        context.state.children.some((child) =>
          hasFragmentWithAlreadyAppearedFloat(child),
        )
      );
    }

    // Support clear:column/region/page for page floats. (Issue #1551)
    if (clear === "column" || clear === "region" || clear === "page") {
      for (context = this; context; context = context.attachedParent) {
        if (context.floatReference === clear) {
          if (hasFragmentWithAlreadyAppearedFloat(context)) {
            return columnBlockEnd;
          }
          break;
        }
      }
    }

    const blockStartLimit = this.getLimitValue(
      "block-start",
      null,
      column.layoutContext,
      column.clientLayout,
      isFragmentWithAlreadyAppearedFloat,
    );
    const blockEndLimit = this.getLimitValue(
      "block-end",
      null,
      column.layoutContext,
      column.clientLayout,
      isFragmentWithAlreadyAppearedFloat,
    );
    // The limits include the padding edges of ancestor containers, which can
    // differ from the column's by a sub-pixel amount (e.g. in a vertical
    // multi-column region, the column offset is computed from a rounded CSS
    // width). Ignore such tiny differences; otherwise a clear with no
    // block-end float pushes the element past the column end on every page.
    // (Issue #2271)
    const dir = column.getBoxDir();
    if (blockEndLimit * dir < columnBlockEnd * dir - 1) {
      return columnBlockEnd;
    } else {
      return blockStartLimit;
    }
  }

  getPageFloatPlacementCondition(
    float: PageFloat,
    floatSide: string,
    clearSide: string | null,
  ): PageFloatPlacementCondition {
    if (float.floatReference !== this.floatReference) {
      const parent = this.getParent(float.floatReference);
      return parent.getPageFloatPlacementCondition(float, floatSide, clearSide);
    }
    const result: PageFloatPlacementCondition = {
      "block-start": true,
      "block-end": true,
      "inline-start": true,
      "inline-end": true,
    };
    if (!clearSide) {
      return result;
    }
    const logicalFloatSide = this.toLogicalFloatSides(floatSide)[0];
    const logicalClearSide = this.toLogical(clearSide);
    let logicalSides: string[];
    if (logicalClearSide === "all") {
      logicalSides = ["block-start", "block-end", "inline-start", "inline-end"];
    } else if (logicalClearSide === "both") {
      logicalSides = ["inline-start", "inline-end"];
    } else if (logicalClearSide === "same") {
      if (logicalFloatSide === "snap-block") {
        logicalSides = ["block-start", "block-end"];
      } else {
        logicalSides = [logicalFloatSide];
      }
    } else {
      logicalSides = [logicalClearSide];
    }
    const floatOrder = float.getOrder();

    function isPrecedingFragment(
      side: string | null,
    ): (p1: PageFloatFragment) => boolean {
      return (fragment) =>
        (!side || fragment.floatSide.includes(side)) &&
        fragment.getOrder() < floatOrder;
    }

    function hasPrecedingFragmentInChildren(
      context: AttachedPageFloatLayoutContext,
      side: string | null,
    ): boolean {
      return context.state.children.some(
        (child) =>
          child.floatFragments.some(isPrecedingFragment(side)) ||
          hasPrecedingFragmentInChildren(child, side),
      );
    }

    function hasPrecedingFragmentInParents(
      context: PageFloatLayoutContext,
      side: string | null,
    ): boolean {
      const parent = context.parent;
      return (
        !!parent &&
        (parent.floatFragments.some(isPrecedingFragment(side)) ||
          hasPrecedingFragmentInParents(parent, side))
      );
    }

    // Support clear:column/region/page for page floats. (Issue #1551)
    if (
      clearSide === "column" ||
      clearSide === "region" ||
      clearSide === "page"
    ) {
      for (
        let context: AttachedPageFloatLayoutContext | null = this;
        context;
        context = context.attachedParent
      ) {
        if (context.floatReference === clearSide) {
          if (
            context.floatFragments.some(isPrecedingFragment(null)) ||
            hasPrecedingFragmentInChildren(context, null)
          ) {
            result["block-start"] = false;
            result["block-end"] = false;
            result["inline-start"] = false;
            result["inline-end"] = false;
          }
          break;
        }
      }
      return result;
    }

    logicalSides.forEach((side) => {
      switch (side) {
        case "block-start":
          result[side] = !hasPrecedingFragmentInChildren(this, side);
          break;
        case "block-end":
          result[side] = !hasPrecedingFragmentInParents(this, side);
          break;
        case "inline-start":
        case "inline-end":
          // Support clear:inline-start/end for page floats. (Issue #1550)
          result[side] = !this.floatFragments.some(isPrecedingFragment(side));
          break;
        default:
          throw new Error(`Unexpected side: ${side}`);
      }
    });
    return result;
  }

  isColumnFullWithPageFloats(column: LayoutType.Column): boolean {
    const layoutContext = column.layoutContext;
    const clientLayout = column.clientLayout;
    const limits = this.getLimitValuesInner(layoutContext, clientLayout);
    for (
      let context = this.attachedParent;
      context;
      context = context.attachedParent
    ) {
      const l = context.getLimitValuesInner(layoutContext, clientLayout);
      // Read the source constraint in the ancestor's axes; its logical block
      // sides can be opposite to the destination column's block sides.
      const ancestorAxes = context.getAxes();
      const wrapAt = (physicalSide: string): number => {
        const side = toLogicalSide(physicalSide, ancestorAxes);
        return side === "block-start"
          ? l.floatMinWrapBlockStart
          : side === "block-end"
            ? l.floatMinWrapBlockEnd
            : 0;
      };
      if (column.vertical) {
        const rightWrap =
          column.getBoxDir() < 0
            ? "floatMinWrapBlockStart"
            : "floatMinWrapBlockEnd";
        const leftWrap =
          column.getBoxDir() < 0
            ? "floatMinWrapBlockEnd"
            : "floatMinWrapBlockStart";
        if (l.right < limits.right) {
          limits.right = l.right;
          limits[rightWrap] = wrapAt("right");
        }
        if (l.left > limits.left) {
          limits.left = l.left;
          limits[leftWrap] = wrapAt("left");
        }
      } else {
        if (l.top > limits.top) {
          limits.top = l.top;
          limits.floatMinWrapBlockStart = wrapAt("top");
        }
        if (l.bottom < limits.bottom) {
          limits.bottom = l.bottom;
          limits.floatMinWrapBlockEnd = wrapAt("bottom");
        }
      }
    }
    const floatMinWrapBlock = Math.max(
      limits.floatMinWrapBlockStart,
      limits.floatMinWrapBlockEnd,
    );
    const blockSpace = column.vertical
      ? limits.right - limits.left
      : limits.bottom - limits.top;
    return blockSpace <= floatMinWrapBlock;
  }

  getMaxBlockSizeOfPageFloats(): number {
    const isVertical = this.container.vertical;
    if (!this.floatFragments.length) {
      return 0;
    }
    return Math.max(
      ...this.floatFragments.map((fragment) => {
        const area = fragment.area;
        if (isVertical) {
          return area.width;
        } else {
          return area.height;
        }
      }),
    );
  }
}

export interface PageFloatLayoutStrategy
  extends PageFloats.PageFloatLayoutStrategy {}

const pageFloatLayoutStrategies: PageFloatLayoutStrategy[] = [];

export class PageFloatLayoutStrategyResolver {
  static register(strategy: PageFloatLayoutStrategy) {
    pageFloatLayoutStrategies.push(strategy);
  }

  findByNodeContext(nodeContext: Vtree.NodeContext): PageFloatLayoutStrategy {
    for (let i = pageFloatLayoutStrategies.length - 1; i >= 0; i--) {
      const strategy = pageFloatLayoutStrategies[i];
      if (strategy.appliesToNodeContext(nodeContext)) {
        return strategy;
      }
    }
    throw new Error(`No PageFloatLayoutStrategy found for ${nodeContext}`);
  }

  findByFloat(float: PageFloat): PageFloatLayoutStrategy {
    for (let i = pageFloatLayoutStrategies.length - 1; i >= 0; i--) {
      const strategy = pageFloatLayoutStrategies[i];
      if (strategy.appliesToFloat(float)) {
        return strategy;
      }
    }
    throw new Error(`No PageFloatLayoutStrategy found for ${float}`);
  }
}

export class NormalPageFloatLayoutStrategy implements PageFloatLayoutStrategy {
  /** @override */
  appliesToNodeContext(nodeContext: Vtree.NodeContext): boolean {
    return isPageFloat(nodeContext.floatReference);
  }

  /** @override */
  appliesToFloat(float: PageFloat): boolean {
    return true;
  }

  /** @override */
  createPageFloat(
    nodeContext: Vtree.FloatNodeContext,
    pageFloatLayoutContext: AttachedPageFloatLayoutContext,
    column: LayoutType.Column,
  ): Task.Result<PageFloat> {
    let floatReference = nodeContext.floatReference;
    const floatSide = nodeContext.floatSide;
    const nodePosition = nodeContext.toNodePosition();
    return column
      .resolveFloatReferenceFromColumnSpan(
        floatReference,
        nodeContext.columnSpan,
        nodeContext,
      )
      .thenAsync((ref) => {
        const parentNodePos = pageFloatLayoutContext.generatingNodePosition;
        const parentPageFloat =
          parentNodePos &&
          pageFloatLayoutContext.findPageFloatByNodePosition(parentNodePos);
        // A page float inside another one is placed when that one is laid out,
        // which stays in place when a smaller area is laid out again.
        const references = Object.values(FloatReference);
        floatReference =
          references[
            Math.max(
              references.indexOf(ref),
              references.indexOf(parentPageFloat?.floatReference),
            )
          ];
        Asserts.assert(pageFloatLayoutContext.flowName);
        const float = new PageFloat(
          nodePosition,
          floatReference,
          floatSide,
          nodeContext.clearSide,
          pageFloatLayoutContext.flowName,
          nodeContext.floatMinWrapBlock,
        );
        float.insidePageFloatArea = !!parentNodePos;
        float.parentPageFloat = parentPageFloat;
        pageFloatLayoutContext.addPageFloat(float);
        return Task.newResult(float);
      });
  }

  /** @override */
  createPageFloatFragment(
    continuations: PageFloatContinuation[],
    floatSide: string,
    clearSide: string | null,
    floatArea: LayoutType.PageFloatArea,
    continues: boolean,
  ): PageFloatFragment {
    const f = continuations[0].float;
    return new PageFloatFragment(
      f.floatReference,
      floatSide,
      clearSide,
      continuations,
      floatArea,
      continues,
    );
  }

  /** @override */
  findPageFloatFragment(
    float: PageFloat,
    pageFloatLayoutContext: AttachedPageFloatLayoutContext,
  ): PageFloatFragment | null {
    return pageFloatLayoutContext.findPageFloatFragment(float);
  }

  /** @override */
  adjustPageFloatArea(
    floatArea: LayoutType.PageFloatArea,
    floatContainer: Vtree.Container,
    column: LayoutType.Column,
  ): Task.Result<void> {
    return Task.newResult(undefined);
  }

  /** @override */
  forbid(
    float: PageFloat,
    pageFloatLayoutContext: AttachedPageFloatLayoutContext,
  ) {}
}

PageFloatLayoutStrategyResolver.register(new NormalPageFloatLayoutStrategy());
