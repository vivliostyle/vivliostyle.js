/**
 * Copyright 2026 Vivliostyle Foundation
 *
 * Vivliostyle.js is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 */

import * as Base from "../../../src/vivliostyle/base";
import * as Counters from "../../../src/vivliostyle/counters";
import * as Css from "../../../src/vivliostyle/css";
import * as CssCascade from "../../../src/vivliostyle/css-cascade";
import * as Exprs from "../../../src/vivliostyle/exprs";
import * as LayoutProcessor from "../../../src/vivliostyle/layout-processor";
import * as Vtree from "../../../src/vivliostyle/vtree";

const documentURLTransformer = {
  transformFragment(fragment) {
    return fragment;
  },
  transformURL(url) {
    return url;
  },
  restoreURL(url) {
    return [url];
  },
};

function createNodeContext(id) {
  const element = document.createElement("h2");
  element.setAttribute("data-vivliostyle-id", id);
  const nodeContext = new Vtree.NodeContext(
    element,
    null,
    0,
    new LayoutProcessor.BlockFormattingContext(null),
  );
  nodeContext.viewNode = element;
  return nodeContext;
}

describe("cross-reference layout constraint", function () {
  it("updates page counters from each page's own post-increment snapshot", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const expr = { key: "page-key", str: "page-counter-page" };
    store.pageCounterExprs = [
      { expr, format: (values) => String(values.at(-1)) },
    ];

    function finishPage(pageIndex, pageNumber, ids) {
      const container = document.createElement("div");
      const counterNode = document.createElement("span");
      counterNode.setAttribute(Counters.PAGE_COUNTER_ATTR, expr.key);
      container.appendChild(counterNode);
      const page = new Vtree.Page(container, container);
      for (const [id, isTarget] of ids) {
        const element = container.appendChild(document.createElement("div"));
        page.registerElementWithId(element, id, isTarget);
      }
      store.setCurrentPage(page);
      store.currentPageCounters = { page: [pageNumber] };
      store.finishPage(1, pageIndex);
      return { page, counterNode };
    }

    const first = finishPage(0, 10, [["duplicate", true]]);
    const mixed = finishPage(1, 20, [
      ["duplicate", false],
      ["unique", true],
    ]);
    const duplicateOnly = finishPage(2, 30, [["duplicate", false]]);
    const noIds = finishPage(3, 40, []);
    const pages = [first, mixed, duplicateOnly, noIds];
    // Page starts do not necessarily differ from the page counter by one:
    // @page may reset, set, or increment the counter by another amount.
    const starts = pages.map(() => ({ page: [0] }));

    store.adjustPageCountersOfLaterSpines(0, 2);
    store.updatePageCounterNodesInPages(
      pages.map(({ page }) => page),
      starts,
      2,
    );
    expect(pages.map(({ counterNode }) => counterNode.textContent)).toEqual([
      "12",
      "22",
      "32",
      "42",
    ]);
    expect(store.pageCountersById.duplicate.page).toEqual([12]);
    expect(starts).toEqual(pages.map(() => ({ page: [0] })));

    store.adjustPageCountersOfLaterSpines(0, 1);
    store.updatePageCounterNodesInPages(
      pages.map(({ page }) => page),
      starts,
      1,
    );
    expect(pages.map(({ counterNode }) => counterNode.textContent)).toEqual([
      "13",
      "23",
      "33",
      "43",
    ]);
  });

  it("ignores duplicate IDs when falling back to target snapshots", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const container = document.createElement("div");
    const node = document.createElement("span");
    node.setAttribute(Counters.PAGE_COUNTER_ATTR, "page-key");
    container.appendChild(node);
    const page = new Vtree.Page(container, container);
    const duplicate = container.appendChild(document.createElement("div"));
    const unique = container.appendChild(document.createElement("div"));
    page.registerElementWithId(duplicate, "duplicate", false);
    page.registerElementWithId(unique, "unique", true);
    store.pageCountersById.duplicate = { page: [2] };
    store.pageCountersById.unique = { page: [3] };
    store.pageCounterExprs = [
      {
        expr: { key: "page-key", str: "page-counter-page" },
        format: (values) => String(values.at(-1)),
      },
    ];

    store.updatePageCounterNodesInPages([page], [{ page: [4] }]);
    expect(node.textContent).toBe("3");
    delete page.elementsById.unique;
    store.updatePageCounterNodesInPages([page], [{ page: [4] }]);
    expect(node.textContent).toBe("4");
  });

  it("tracks duplicate status separately for each fragment on an element", function () {
    const container = document.createElement("div");
    const page = new Vtree.Page(container, container);
    const element = container.appendChild(document.createElement("a"));
    page.registerElementWithId(element, "duplicate-name", false);
    page.registerElementWithId(element, "unique-id", true);

    expect(page.elementsById["duplicate-name"]).toEqual([element]);
    expect(page.getReferenceTargets("duplicate-name")).toEqual([]);
    expect(page.getReferenceTargets("unique-id")).toEqual([element]);
  });

  it("does not take the current page for a target removed from it (Issue #2323)", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const container = document.createElement("div");
    const page = new Vtree.Page(container, container);
    const figure = container.appendChild(document.createElement("figure"));
    page.registerElementWithId(figure, "fig", true);
    store.setCurrentPage(page);
    store.currentPageCounters = { page: [1] };
    store.countersById.fig = {};
    const scope = new Exprs.LexicalScope(null);
    const resolver = store.createCounterResolver("", scope, scope);
    const reference = resolver.getTargetCounterVal("#fig", "page", String);
    expect(page.getReferenceTargets("fig")).toEqual([figure]);
    expect(reference.fn()).toBe("1");

    // A page float moved to the next page is removed from the page.
    figure.remove();
    expect(page.getReferenceTargets("fig")).toEqual([]);
    expect(reference.fn()).toBe("??");
    store.pageCountersById.fig = { page: [2] };
    expect(reference.fn()).toBe("2");
  });

  it("registers the expressions of target-counter(), target-counters() and target-text() to be evaluated again on a page-level retry (Issue #2345)", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const scope = new Exprs.LexicalScope(null);
    const resolver = store.createCounterResolver("", scope, scope);
    const exprs = [
      resolver.getTargetCounterVal("#fig", "page", String),
      resolver.getTargetCountersVal("#fig", "page", String),
      resolver.getTargetTextVal("#fig", "content"),
    ];
    expect(exprs.map((expr) => store.targetValueExprs.includes(expr))).toEqual([
      true,
      true,
      true,
    ]);
  });

  it("gives 0 for target-counter() and target-counters() of a document counter not in the scope of the target (Issue #2419)", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const container = document.createElement("div");
    const page = new Vtree.Page(container, container);
    const target = container.appendChild(document.createElement("p"));
    page.registerElementWithId(target, "t", true);
    store.setCurrentPage(page);
    // The page starts in the scope of a figure counter that ends before the
    // target.
    store.currentPageCounters = { page: [1], figure: [7] };
    store.countersById.t = {};
    const scope = new Exprs.LexicalScope(null);
    const resolver = store.createCounterResolver("", scope, scope);
    expect(resolver.getTargetCounterVal("#t", "figure", String).fn()).toBe("0");
    expect(
      resolver
        .getTargetCountersVal("#t", "figure", (values) => values.join("."))
        .fn(),
    ).toBe("0");
  });

  it("uses only the canonical target for snapshots and layout constraints", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const container = document.createElement("div");
    const page = new Vtree.Page(container, container);
    const first = document.createElement("div");
    first.textContent = "first";
    const duplicate = document.createElement("div");
    duplicate.textContent = "later";
    container.append(duplicate, first);
    page.registerElementWithId(duplicate, "target", false);
    page.registerElementWithId(first, "target", true);
    store.setCurrentPage(page);
    store.finishPage(0, 0);
    expect(page.elementsById.target).toEqual([duplicate, first]);
    expect(store.pageTextById.target.content).toBe("first");
    expect(store.pageIndicesById.target.pageIndex).toBe(0);

    const nextContainer = document.createElement("div");
    const nextPage = new Vtree.Page(nextContainer, nextContainer);
    const nodeContext = createNodeContext("target");
    nextContainer.appendChild(nodeContext.viewNode);
    nextPage.registerElementWithId(nodeContext.viewNode, "target", false);
    store.setCurrentPage(nextPage);
    store.resolvedReferences.target = [
      new Counters.TargetCounterReference("target", true),
    ];
    store.pageIndicesById.target.pageIndex = 2;
    expect(store.createLayoutConstraint(1).allowLayout(nodeContext)).toBe(true);
    store.finishPage(0, 1);
    expect(store.pageIndicesById.target.pageIndex).toBe(2);
    expect(store.pageTextById.target.content).toBe("first");
    expect(store.resolvedReferences.target[0].isResolved()).toBe(true);
  });

  it("takes the first letter for target-text() with the language and the white space processing of the target", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const targetContainer = document.createElement("div");
    targetContainer.lang = "en";
    const targetPage = new Vtree.Page(targetContainer, targetContainer);
    const targets = [
      ["dutch", "IJsselmeer", { lang: "nl" }],
      ["english", "IJsselmeer", { lang: "en" }],
      ["collapsed", "\nAbc", { lineBreaksPreserved: false }],
      ["preserved", "\nAbc", { lineBreaksPreserved: true }],
    ];
    for (const [id, text, firstLetterOptions] of targets) {
      const target = document.createElement("p");
      target.textContent = text;
      targetContainer.append(target);
      targetPage.registerElementWithId(target, id, true, firstLetterOptions);
    }
    store.setCurrentPage(targetPage);
    store.finishPage(0, 0);

    const container = document.createElement("div");
    const nodes = targets.map(([id]) => {
      const node = document.createElement("span");
      node.setAttribute(Counters.TARGET_TEXT_ATTR, `${id}-key`);
      container.appendChild(node);
      return node;
    });
    const page = new Vtree.Page(container, container);
    store.setCurrentPage(page);
    store.targetTextExprs = targets.map(([id]) => ({
      expr: { key: `${id}-key` },
      transformedId: id,
      pseudoElement: "first-letter",
    }));
    store.updateTargetTextNodesInPages([page]);

    expect(nodes.map((node) => node.textContent)).toEqual([
      "IJ",
      "I",
      "\nA",
      "",
    ]);
  });

  it("refreshes retained target-text first-letter nodes", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const container = document.createElement("div");
    const node = document.createElement("span");
    node.setAttribute(Counters.TARGET_TEXT_ATTR, "first-letter-key");
    container.appendChild(node);
    const page = new Vtree.Page(container, container);
    store.targetTextExprs = [
      {
        expr: { key: "first-letter-key" },
        transformedId: "target",
        pseudoElement: "first-letter",
      },
    ];
    store.pageTextById.target = {
      before: "",
      content: "Alpha",
      after: "",
      marker: "",
    };

    const changedTargetIds = new Set();
    const changedPages = store.updateTargetTextNodesInPages(
      [page],
      changedTargetIds,
    );

    expect(node.textContent).toBe("A");
    expect(changedPages).toEqual(new Set([page]));
    expect(changedTargetIds).toEqual(new Set(["target"]));
    expect(store.updateTargetTextNodesInPages([page])).toEqual(new Set());
  });

  function finishPageWithTarget(store, spineIndex, pageIndex) {
    const container = document.createElement("div");
    const page = new Vtree.Page(container, container);
    const target = container.appendChild(document.createElement("h2"));
    target.id = "target";
    page.elementsById.target = [target];
    store.setCurrentPage(page);
    store.finishPage(spineIndex, pageIndex);
  }

  it("lets a target move to an earlier page until it has moved later", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const reference = new Counters.TargetCounterReference("target", true);
    store.pageIndicesById.target = { spineIndex: 0, pageIndex: 2 };
    store.resolvedReferences.target = [reference];
    const nodeContext = createNodeContext("target");

    // Issue #2306: references resolved to shorter text let the target move
    // to an earlier page.
    expect(store.createLayoutConstraint(1).allowLayout(nodeContext)).toBe(true);
    expect(store.createLayoutConstraint(0).allowLayout(nodeContext)).toBe(true);
    finishPageWithTarget(store, 0, 1);
    expect(store.pageIndicesById.target.pageIndex).toBe(1);
    expect(reference.isResolved()).toBe(false);
    expect(store.unresolvedReferences.target).toEqual([reference]);
    expect(store.createLayoutConstraint(0).allowLayout(nodeContext)).toBe(true);
  });

  it("holds a target that has moved later and earlier again", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const reference = new Counters.TargetCounterReference("target", true);
    store.resolvedReferences.target = [reference];
    const nodeContext = createNodeContext("target");
    finishPageWithTarget(store, 0, 0);

    finishPageWithTarget(store, 0, 1);
    expect(reference.isResolved()).toBe(false);
    // One more move to an earlier page is allowed.
    expect(store.createLayoutConstraint(0).allowLayout(nodeContext)).toBe(true);
    finishPageWithTarget(store, 0, 0);
    finishPageWithTarget(store, 0, 1);
    // Then the target is held so that it does not oscillate.
    expect(store.createLayoutConstraint(0).allowLayout(nodeContext)).toBe(
      false,
    );
    expect(store.createLayoutConstraint(1).allowLayout(nodeContext)).toBe(true);
    expect(store.createLayoutConstraint(2).allowLayout(nodeContext)).toBe(true);
  });

  it("reports a target moved to the finished page (Issue #2355)", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    store.resolvedReferences.target = [
      new Counters.TargetCounterReference("target", true),
    ];
    // Laid out for the first time: not moved.
    finishPageWithTarget(store, 0, 0);
    expect(store.takeTargetMoved()).toBe(false);
    finishPageWithTarget(store, 0, 1);
    expect(store.takeTargetMoved()).toBe(true);
    expect(store.takeTargetMoved()).toBe(false);
    // Moved earlier after moving later: held on this page.
    finishPageWithTarget(store, 0, 0);
    expect(store.takeTargetMoved()).toBe(true);
    // Moved later while held, e.g. by the changed values of its references.
    finishPageWithTarget(store, 0, 1);
    expect(store.takeTargetMoved()).toBe(true);
    // Not moved.
    finishPageWithTarget(store, 0, 1);
    expect(store.takeTargetMoved()).toBe(false);
  });

  it("stops reporting a held target that moves earlier anyway (Issue #2361)", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    store.resolvedReferences.target = [
      new Counters.TargetCounterReference("target", true),
    ];
    finishPageWithTarget(store, 0, 0);
    finishPageWithTarget(store, 0, 1);
    // Moved earlier after moving later: held on this page.
    finishPageWithTarget(store, 0, 0);
    // Moved later while held.
    finishPageWithTarget(store, 0, 1);
    expect(store.takeTargetMoved()).toBe(true);
    // Moved earlier while held, where the layout constraint is not checked.
    finishPageWithTarget(store, 0, 0);
    expect(store.takeTargetMoved()).toBe(false);
    // Nor are its later moves reported, which would go on forever.
    finishPageWithTarget(store, 0, 1);
    expect(store.takeTargetMoved()).toBe(false);
  });

  it("applies only the spine growth that a recorded offset does not include", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const reference = new Counters.TargetCounterReference("target", true);
    store.resolvedReferences.target = [reference];
    const nodeContext = createNodeContext("target");
    // The offset already counts a pending page of the preceding spine item.
    store.setCurrentSpinePageOffset(2);
    finishPageWithTarget(store, 1, 0);

    store.updateTargetSpinePageOffsets(() => 2);
    store.setCurrentSpinePageOffset(2);
    finishPageWithTarget(store, 1, 0);
    // Not moved: the target may still move to an earlier page.
    expect(reference.isResolved()).toBe(true);
    store.setCurrentSpinePageOffset(1);
    expect(store.createLayoutConstraint(0).allowLayout(nodeContext)).toBe(true);
  });

  it("compares the page positions of a target across spine items", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const reference = new Counters.TargetCounterReference("target", true);
    store.resolvedReferences.target = [reference];
    const nodeContext = createNodeContext("target");
    store.setCurrentSpinePageOffset(1);
    finishPageWithTarget(store, 1, 0);

    // Issue #2308: the target moves when the preceding spine item grows or
    // shrinks, without changing its page index in its own spine item.
    store.updateTargetSpinePageOffsets(() => 2);
    store.setCurrentSpinePageOffset(1);
    expect(store.createLayoutConstraint(0).allowLayout(nodeContext)).toBe(true);
    store.setCurrentSpinePageOffset(1);
    finishPageWithTarget(store, 1, 0);
    expect(reference.isResolved()).toBe(false);

    store.updateTargetSpinePageOffsets(() => 2);
    store.setCurrentSpinePageOffset(1);
    expect(store.createLayoutConstraint(0).allowLayout(nodeContext)).toBe(
      false,
    );
    expect(store.createLayoutConstraint(1).allowLayout(nodeContext)).toBe(true);
    store.setCurrentSpinePageOffset(2);
    expect(store.createLayoutConstraint(0).allowLayout(nodeContext)).toBe(true);
    // Without a known spine offset, compare the page indices in the spine.
    store.setCurrentSpinePageOffset(null);
    expect(store.createLayoutConstraint(0).allowLayout(nodeContext)).toBe(true);
  });

  it("does not scan unrelated reference buckets when finishing a page", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const page0Container = document.createElement("div");
    store.setCurrentPage(new Vtree.Page(page0Container, page0Container));
    store.saveReferenceOfCurrentPage("target", true);
    store.finishPage(0, 0);

    const ownKeys = jasmine
      .createSpy("ownKeys")
      .and.callFake((target) => Reflect.ownKeys(target));
    store.resolvedReferences = new Proxy(store.resolvedReferences, {
      ownKeys,
    });
    store.unresolvedReferences = new Proxy(store.unresolvedReferences, {
      ownKeys,
    });

    const page1Container = document.createElement("div");
    store.setCurrentPage(new Vtree.Page(page1Container, page1Container));
    store.finishPage(0, 1);

    expect(ownKeys).not.toHaveBeenCalled();
    expect(store.resolvedReferences.target.length).toBe(1);
    expect(store.resolvedReferences.target[0].pageIndex).toBe(0);
  });

  it("drops references owned by a truncated source page", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const retained = new Counters.TargetCounterReference("target", false);
    const discarded = new Counters.TargetCounterReference("target", false);

    const page0Container = document.createElement("div");
    store.setCurrentPage(new Vtree.Page(page0Container, page0Container));
    store.newReferencesOfCurrentPage = [retained];
    store.finishPage(0, 0);

    const page1Container = document.createElement("div");
    store.setCurrentPage(new Vtree.Page(page1Container, page1Container));
    store.newReferencesOfCurrentPage = [discarded];
    store.finishPage(0, 1);
    store.referencesToSolve = [retained, discarded];
    store.referencesToSolveStack = [[retained, discarded]];

    store.discardReferencesFromPage(0, 1);

    expect(store.unresolvedReferences.target).toEqual([retained]);
    expect(store.referencesToSolve).toEqual([retained]);
    expect(store.referencesToSolveStack).toEqual([[retained]]);
    expect(store.isReferenceTracked(retained)).toBe(true);
    expect(store.isReferenceTracked(discarded)).toBe(false);
  });

  it("replaces stale source-page references after content moves earlier", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const earlierPageRef = new Counters.TargetCounterReference("target", false);
    earlierPageRef.spineIndex = 0;
    earlierPageRef.pageIndex = 0;
    const staleFollowingPageRef = new Counters.TargetCounterReference(
      "target",
      false,
    );
    staleFollowingPageRef.spineIndex = 0;
    staleFollowingPageRef.pageIndex = 1;
    const initialPage0Container = document.createElement("div");
    store.setCurrentPage(
      new Vtree.Page(initialPage0Container, initialPage0Container),
    );
    store.newReferencesOfCurrentPage = [earlierPageRef];
    store.finishPage(0, 0);

    const initialPage1Container = document.createElement("div");
    store.setCurrentPage(
      new Vtree.Page(initialPage1Container, initialPage1Container),
    );
    store.newReferencesOfCurrentPage = [staleFollowingPageRef];
    store.finishPage(0, 1);
    store.referencesToSolve = [earlierPageRef];

    const page0Container = document.createElement("div");
    store.setCurrentPage(new Vtree.Page(page0Container, page0Container));
    store.resolveReference("target");
    store.finishPage(0, 0);

    expect(store.resolvedReferences.target.length).toBe(1);
    expect(store.resolvedReferences.target[0].pageIndex).toBe(0);
    expect(store.unresolvedReferences.target).toEqual([staleFollowingPageRef]);

    const page1Container = document.createElement("div");
    store.setCurrentPage(new Vtree.Page(page1Container, page1Container));
    store.finishPage(0, 1);

    expect(store.unresolvedReferences.target).toBeUndefined();
    expect(store.resolvedReferences.target.length).toBe(1);
    expect(store.resolvedReferences.target[0].pageIndex).toBe(0);
  });

  it("keeps a reference unresolved if another reference to its target on the page is not resolved", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const container = document.createElement("div");
    store.setCurrentPage(new Vtree.Page(container, container));
    // target-text() resolved from the kept text, target-counters() not yet
    // (Issue #2314).
    store.saveReferenceOfCurrentPage("target", true);
    store.saveReferenceOfCurrentPage("target", false);
    store.finishPage(0, 0);
    expect(store.unresolvedReferences.target.length).toBe(1);
    expect(store.resolvedReferences.target ?? []).toEqual([]);

    // The other order.
    store.setCurrentPage(new Vtree.Page(container, container));
    store.saveReferenceOfCurrentPage("other", false);
    store.saveReferenceOfCurrentPage("other", true);
    store.finishPage(0, 1);
    expect(store.unresolvedReferences.other.length).toBe(1);
  });

  it("drops the references and named string snapshots of a rebuilt suffix", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const earlierResolved = new Counters.TargetCounterReference("target", true);
    earlierResolved.spineIndex = 0;
    const discardedResolved = new Counters.TargetCounterReference(
      "target",
      true,
    );
    discardedResolved.spineIndex = 2;
    const earlierUnresolved = new Counters.TargetCounterReference(
      "target",
      false,
    );
    earlierUnresolved.spineIndex = 1;
    const discardedUnresolved = new Counters.TargetCounterReference(
      "target",
      false,
    );
    discardedUnresolved.spineIndex = 3;
    const targetCounters = { page: [9] };
    const targetDocCounters = { chapter: [2] };
    const targetText = { content: "target" };
    const retainedCounters = { page: [4] };
    const retainedText = { content: "retained" };

    store.resolvedReferences.target = [earlierResolved, discardedResolved];
    store.unresolvedReferences.target = [
      earlierUnresolved,
      discardedUnresolved,
    ];
    store.pageIndicesById.target = { spineIndex: 2, pageIndex: 0 };
    store.pageCountersById.target = targetCounters;
    store.pageDocCountersById.target = targetDocCounters;
    store.pageTextById.target = targetText;
    store.pageIndicesById.retained = { spineIndex: 1, pageIndex: 0 };
    store.pageCountersById.retained = retainedCounters;
    store.pageTextById.retained = retainedText;
    store.namedStringPageSnapshots[1] = {
      10: { lastOffset: 19, counters: { page: [3] } },
    };
    store.namedStringPageSnapshots[2] = {
      20: { lastOffset: 29, counters: { page: [4] } },
    };

    store.discardReferencesFromSpine(2);

    expect(store.resolvedReferences.target).toEqual([earlierResolved]);
    expect(store.unresolvedReferences.target).toEqual([earlierUnresolved]);
    expect(store.pageIndicesById.target).toEqual({
      spineIndex: 2,
      pageIndex: 0,
    });
    // The page counters and the text of a target are kept so that the
    // references to it do not show "??" while it is laid out again (Issues
    // #2314, #2327).
    expect(store.pageCountersById.target).toBe(targetCounters);
    expect(store.pageDocCountersById.target).toBe(targetDocCounters);
    expect(store.pageTextById.target).toBe(targetText);
    expect(store.pageCountersById.retained).toBe(retainedCounters);
    expect(store.pageTextById.retained).toBe(retainedText);
    expect(store.namedStringPageSnapshots[1]).toBeDefined();
    expect(store.namedStringPageSnapshots[2]).toBeUndefined();
  });
});

describe("element offsets in multiple source documents (Issue #2232)", function () {
  function createPageContainer(spineIndex, offset, text) {
    const container = document.createElement("div");
    container.setAttribute("data-vivliostyle-page-container", "true");
    container.setAttribute(Base.SPINE_INDEX_ATTR, String(spineIndex));
    const elem = document.createElement("div");
    elem.setAttribute(Base.ELEMENT_OFFSET_ATTR, String(offset));
    elem.textContent = text;
    container.appendChild(elem);
    return container;
  }

  it("takes a running element from the pages of the current spine item", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const root = document.createElement("div");
    const spine0Page = createPageContainer(0, 12, "Chapter 1");
    const spine1Page = createPageContainer(1, 12, "Chapter 2");
    root.append(spine0Page, spine1Page);
    document.body.appendChild(root);
    try {
      // The current page (being re-rendered) belongs to spine 0, and has no
      // running element of its own.
      const currentContainer = document.createElement("div");
      currentContainer.setAttribute(Base.SPINE_INDEX_ATTR, "0");
      root.appendChild(currentContainer);
      const page = new Vtree.Page(currentContainer, currentContainer);
      page.spineIndex = 0;
      store.setCurrentPage(page);

      const expr = new Exprs.Native(
        new Exprs.LexicalScope(null),
        () => "12",
        "running-element-first-chapter",
      );
      const listener = store.getExprContentListener();
      const node = listener(expr, "12", document);
      expect(node.textContent).toBe("Chapter 1");

      // Another document's element with the same offset is never used.
      spine0Page.remove();
      expect(listener(expr, "12", document)).toBeNull();
    } finally {
      root.remove();
    }
  });

  it("keeps named-string page snapshots per spine item", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    store.hasDeferredNamedStrings = true;
    for (const [spineIndex, pageNumber] of [
      [0, 2],
      [1, 8],
    ]) {
      const container = createPageContainer(spineIndex, 20, "");
      const page = new Vtree.Page(container, container);
      page.spineIndex = spineIndex;
      page.offset = 10;
      store.setCurrentPage(page);
      store.currentPageCounters = { page: [pageNumber] };
      store.finishPage(spineIndex, 1);
    }

    expect(store.getPageCountersForOffset(0, 15)).toEqual({ page: [2] });
    expect(store.getPageCountersForOffset(1, 15)).toEqual({ page: [8] });
    expect(store.getPageCountersForOffset(2, 15)).toBeNull();
  });
});

it("takes string(…, start) from the first cell of a table (Issue #3067)", function () {
  const store = new Counters.CounterStore(documentURLTransformer);
  const resolver = store.createCounterResolver("", null, null);
  const container = document.createElement("div");
  container.innerHTML = `<table data-adapt-eloff="10"><colgroup><col></colgroup>
    <tbody data-adapt-eloff="11"><tr data-adapt-eloff="12">
    <td data-adapt-eloff="13"></td><td data-adapt-eloff="14"></td>
    </tr></tbody></table>`;
  const page = new Vtree.Page(container, container);
  page.offset = 10;
  store.setCurrentPage(page);
  // evaluated without the cache of a context
  const getStart = () => resolver.getNamedStringVal("entry", "start").fn();
  resolver.setNamedString("entry", "previous", 5);
  resolver.setNamedString("entry", "second", 14);
  expect(getStart()).toBe("previous");
  resolver.setNamedString("entry", "first", 13);
  expect(getStart()).toBe("first");
});

describe("counter(pages) after the last page (Issue #2310)", function () {
  function createPage(viewportContainer) {
    const page = document.createElement("div");
    const node = document.createElement("span");
    node.setAttribute(Counters.PAGES_COUNTER_ATTR, "pages-key");
    node.textContent = "0";
    page.appendChild(node);
    viewportContainer.appendChild(page);
    return { page, node };
  }

  function createStore() {
    const store = new Counters.CounterStore(documentURLTransformer);
    store.registerPageCounterExpr("pages", (values) => String(values[0]), {
      key: "pages-key",
    });
    return store;
  }

  it("retains full-width when replacing the total in a margin box", function () {
    const contentContainer = document.createElement("div");
    const viewport = { root: contentContainer, contentContainer };
    const store = createStore();
    const first = createPage(contentContainer);
    Counters.markFullWidthCounter(first.node);
    const second = createPage(contentContainer);
    store.finishLastPage(viewport);
    expect(first.node.textContent).toBe("２");
    expect(second.node.textContent).toBe("2");
  });

  it("writes the number of pages into a page laid out after the last page", function () {
    const contentContainer = document.createElement("div");
    const viewport = { root: contentContainer, contentContainer };
    const store = createStore();
    const first = createPage(contentContainer);
    const second = createPage(contentContainer);

    // Before the last page is finished, the value is left to finishLastPage().
    store.finishPageAfterLastPage(viewport, first.page);
    expect(first.node.textContent).toBe("0");

    store.finishLastPage(viewport);
    expect(first.node.textContent).toBe("2");
    expect(second.node.textContent).toBe("2");

    // The first page is laid out again and replaced.
    const relaidOut = createPage(contentContainer);
    first.page.replaceWith(relaidOut.page);
    store.finishPageAfterLastPage(viewport, relaidOut.page);
    expect(relaidOut.node.textContent).toBe("2");
  });

  it("writes the new number of pages into all pages when it has changed", function () {
    const contentContainer = document.createElement("div");
    const viewport = { root: contentContainer, contentContainer };
    const store = createStore();
    const first = createPage(contentContainer);
    const second = createPage(contentContainer);
    store.finishLastPage(viewport);

    const third = createPage(contentContainer);
    store.finishPageAfterLastPage(viewport, third.page);
    expect(first.node.textContent).toBe("3");
    expect(second.node.textContent).toBe("3");
    expect(third.node.textContent).toBe("3");
  });
  it("defers the other pages to updateFinishedPages() while pages are laid out again", function () {
    const contentContainer = document.createElement("div");
    const viewport = { root: contentContainer, contentContainer };
    const store = createStore();
    const first = createPage(contentContainer);
    const second = createPage(contentContainer);
    store.finishLastPage(viewport);

    // Two pages are added one by one, e.g. in a rebuilt spine suffix.
    const third = createPage(contentContainer);
    store.finishPageAfterLastPage(viewport, third.page, true);
    const fourth = createPage(contentContainer);
    store.finishPageAfterLastPage(viewport, fourth.page, true);
    expect(first.node.textContent).toBe("2");
    expect(third.node.textContent).toBe("3");
    expect(fourth.node.textContent).toBe("4");

    store.updateFinishedPages(viewport);
    for (const { node } of [first, second, third, fourth]) {
      expect(node.textContent).toBe("4");
    }
  });

  it("writes target-text() values, including first-letter, into running elements", function () {
    const contentContainer = document.createElement("div");
    const viewport = { root: contentContainer, contentContainer };
    const store = createStore();
    store.registerTargetTextExpr("first-letter", { key: "fl-key" }, "t");
    store.registerTargetTextExpr("content", { key: "c-key" }, "t");
    store.pageTextById.t = {
      content: "Alpha",
      before: "",
      after: "",
      marker: "",
    };
    store.finishLastPage(viewport);

    const { page } = createPage(contentContainer);
    const nodes = ["fl-key", "c-key"].map((key) => {
      const node = document.createElement("span");
      node.setAttribute(Counters.TARGET_TEXT_ATTR, key);
      node.setAttribute(Counters.TARGET_TEXT_IN_RUNNING_ATTR, "true");
      node.textContent = "??";
      page.appendChild(node);
      return node;
    });
    store.finishPageAfterLastPage(viewport, page);
    expect(nodes.map((node) => node.textContent)).toEqual(["A", "Alpha"]);
  });

  it("writes target-counter() values of element counters into running elements (Issue #2341)", function () {
    const contentContainer = document.createElement("div");
    const viewport = { root: contentContainer, contentContainer };
    const store = createStore();
    store.registerTargetCounterExpr("figure", String, { key: "fig-key" }, "c");
    store.registerTargetCounterExpr("page", String, { key: "page-key" }, "c");
    // The page-based counters of the target's page also include the document
    // counters at the page, here the figure counter of earlier figures.
    store.pageCountersById.c = { page: [2], figure: [2] };
    store.countersById.c = { figure: [1] };
    store.finishLastPage(viewport);

    const { page } = createPage(contentContainer);
    const nodes = ["fig-key", "page-key"].map((key) => {
      const node = document.createElement("span");
      node.setAttribute(Counters.TARGET_COUNTER_ATTR, key);
      node.setAttribute(Counters.TARGET_COUNTER_IN_RUNNING_ATTR, "true");
      node.textContent = "??";
      page.appendChild(node);
      return node;
    });
    store.finishPageAfterLastPage(viewport, page);
    expect(nodes.map((node) => node.textContent)).toEqual(["1", "2"]);
  });

  it("writes 0 into running elements for a document counter not in the scope of the target (Issue #2419)", function () {
    const contentContainer = document.createElement("div");
    const viewport = { root: contentContainer, contentContainer };
    const store = createStore();
    store.registerTargetCounterExpr("figure", String, { key: "fig-key" }, "c");
    // The page-start counters include a figure counter that the target is
    // not in the scope of.
    store.pageCountersById.c = { page: [2], figure: [7] };
    store.countersById.c = {};
    store.finishLastPage(viewport);

    const { page } = createPage(contentContainer);
    const node = document.createElement("span");
    node.setAttribute(Counters.TARGET_COUNTER_ATTR, "fig-key");
    node.setAttribute(Counters.TARGET_COUNTER_IN_RUNNING_ATTR, "true");
    node.textContent = "??";
    page.appendChild(node);
    store.finishPageAfterLastPage(viewport, page);
    expect(node.textContent).toBe("0");
  });

  it("adjusts a page-controlled counter in running elements by the counter rules of the target's page (Issue #2341)", function () {
    const contentContainer = document.createElement("div");
    const viewport = { root: contentContainer, contentContainer };
    const store = createStore();
    store.registerTargetCounterExpr("figure", String, { key: "fig-key" }, "c");
    store.countersById.c = { figure: [1] };

    // The page of the target sets the figure counter by its @page rules.
    const targetContainer = document.createElement("div");
    const target = targetContainer.appendChild(document.createElement("div"));
    const targetPage = new Vtree.Page(targetContainer, targetContainer);
    targetPage.registerElementWithId(target, "c", true);
    store.setCurrentPage(targetPage);
    store.setPageControlledCounterNames(["figure"]);
    store.currentPageCounters = { page: [1], figure: [10] };
    store.setCurrentPageDocCounters({ figure: [0] });
    store.finishPage(0, 0);

    // The last page has other counter rules.
    store.setPageControlledCounterNames([]);
    store.finishLastPage(viewport);
    const { page } = createPage(contentContainer);
    const node = document.createElement("span");
    node.setAttribute(Counters.TARGET_COUNTER_ATTR, "fig-key");
    node.setAttribute(Counters.TARGET_COUNTER_IN_RUNNING_ATTR, "true");
    page.appendChild(node);
    store.finishPageAfterLastPage(viewport, page);
    expect(node.textContent).toBe("11");
  });

  it("writes values of targets laid out so far into running elements before the margin boxes are sized (Issue #2342)", function () {
    const store = createStore();
    store.registerTargetTextExpr("content", { key: "here-key" }, "here");
    store.registerTargetTextExpr("content", { key: "later-key" }, "later");
    const container = document.createElement("div");
    const target = container.appendChild(document.createElement("h1"));
    target.textContent = "Heading";
    const page = new Vtree.Page(container, container);
    page.registerElementWithId(target, "here", true);
    store.setCurrentPage(page);
    const nodes = ["here-key", "later-key"].map((key) => {
      const node = container.appendChild(document.createElement("span"));
      node.setAttribute(Counters.TARGET_TEXT_ATTR, key);
      node.setAttribute(Counters.TARGET_TEXT_IN_RUNNING_ATTR, "true");
      node.textContent = "??";
      return node;
    });

    store.updateRunningElementValues(container);
    // The target laid out on the page gives its text; the one not laid out
    // yet is left, and its reference is recorded as unresolved for the page.
    expect(nodes.map((node) => node.textContent)).toEqual(["Heading", "??"]);
    store.finishPage(0, 0);
    expect(store.resolvedReferences.here?.length).toBe(1);
    expect(store.unresolvedReferences.later?.length).toBe(1);
  });

  it("does not write the number of pages before the last page is finished", function () {
    const contentContainer = document.createElement("div");
    const viewport = { root: contentContainer, contentContainer };
    const store = createStore();
    const first = createPage(contentContainer);
    store.updateFinishedPages(viewport);
    expect(first.node.textContent).toBe("0");
  });
});

describe("target-text() of a marker", function () {
  it("reads the native marker of the target before the marker elements of nested list items", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const container = document.createElement("div");
    const page = new Vtree.Page(container, container);
    const target = container.appendChild(document.createElement("li"));
    target.id = "target";
    const nested = target
      .appendChild(document.createElement("ol"))
      .appendChild(document.createElement("li"));
    const nestedMarker = nested.appendChild(document.createElement("span"));
    nestedMarker.setAttribute("data-adapt-pseudo", "marker");
    nestedMarker.textContent = "12";
    page.elementsById.target = [target];
    store.setCurrentPage(page);

    // ::marker { content: none }
    target.style.setProperty("--viv-marker-content", "none");
    expect(store.getTargetPageText("target", "marker")).toBe("");
    target.style.setProperty("--viv-marker-content", '"a) "');
    expect(store.getTargetPageText("target", "marker")).toBe("a) ");
    // The marker of the target generated as an element, which has no
    // --viv-marker-content
    target.style.removeProperty("--viv-marker-content");
    const ownMarker = target.insertBefore(
      document.createElement("span"),
      target.firstChild,
    );
    ownMarker.setAttribute("data-adapt-pseudo", "marker");
    ownMarker.textContent = "3";
    expect(store.getTargetPageText("target", "marker")).toBe("3");
  });

  it("reads ::footnote-marker inside of a footnote that is a list item before its native marker", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const container = document.createElement("div");
    const page = new Vtree.Page(container, container);
    const footnote = container.appendChild(document.createElement("li"));
    footnote.id = "footnote";
    const footnoteMarker = footnote.appendChild(document.createElement("span"));
    footnoteMarker.setAttribute("data-adapt-pseudo", "footnote-marker");
    footnoteMarker.textContent = "1. ";
    page.elementsById.footnote = [footnote];
    store.setCurrentPage(page);

    // ::marker { content: none }
    footnote.style.setProperty("--viv-marker-content", "none");
    expect(store.getTargetPageText("footnote", "marker")).toBe("1. ");
    footnote.style.setProperty("--viv-marker-content", '"a) "');
    expect(store.getTargetPageText("footnote", "marker")).toBe("1. ");
  });

  it("does not read ::footnote-marker of an unreferenced footnote aside in the target", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    const container = document.createElement("div");
    const page = new Vtree.Page(container, container);
    const target = container.appendChild(document.createElement("li"));
    target.id = "target";
    const aside = target.appendChild(document.createElement("aside"));
    aside.setAttribute("role", "doc-footnote");
    const asideMarker = aside.appendChild(document.createElement("span"));
    asideMarker.setAttribute("data-adapt-pseudo", "footnote-marker");
    asideMarker.textContent = "Note: ";
    page.elementsById.target = [target];
    store.setCurrentPage(page);

    target.style.setProperty("--viv-marker-content", '"1. "');
    expect(store.getTargetPageText("target", "marker")).toBe("1. ");
    // The marker of the target generated as an element
    target.style.removeProperty("--viv-marker-content");
    const ownMarker = target.insertBefore(
      document.createElement("span"),
      target.firstChild,
    );
    ownMarker.setAttribute("data-adapt-pseudo", "marker");
    ownMarker.textContent = "2. ";
    expect(store.getTargetPageText("target", "marker")).toBe("2. ");
  });
});

describe("target-text() of a target with ::first-letter (Issue #1578)", function () {
  function targetText(html) {
    const store = new Counters.CounterStore({
      transformFragment: (id) => id,
      transformURL: (url) => url,
      restoreURL: (url) => [url],
    });
    const container = document.createElement("div");
    const page = new Vtree.Page(container, container);
    const target = document.createElement("h2");
    target.innerHTML = html;
    container.append(target);
    page.registerElementWithId(target, "h", true);
    store.setCurrentPage(page);
    store.finishPage(0, 0);
    const { before, content, after } = store.pageTextById.h;
    return { before, content, after };
  }
  const letter = (html) =>
    `<span data-adapt-pseudo="first-letter">${html}</span>`;
  const pseudo = (name, text, flag = "") =>
    `<span data-adapt-pseudo="${name}" ${flag}>${text}</span>`;
  const rest = 'data-viv-box-break="inline-start"';

  it("takes the first letter as content", function () {
    expect(targetText(letter("A") + " heading")).toEqual({
      before: "",
      content: "A heading",
      after: "",
    });
    expect(
      targetText(letter(pseudo("before", "“") + "<em>A</em>") + " heading"),
    ).toEqual({ before: "“", content: "A heading", after: "" });
  });

  it("takes the whole text of ::before and ::after divided by ::first-letter", function () {
    expect(
      targetText(
        letter(pseudo("before", "C")) + pseudo("before", "hapter ", rest) + "1",
      ),
    ).toEqual({ before: "Chapter ", content: "1", after: "" });
    expect(
      targetText(letter(pseudo("after", "A")) + pseudo("after", "fter", rest)),
    ).toEqual({ before: "", content: "", after: "After" });
  });

  it("does not add the pseudo-elements of other elements", function () {
    expect(
      targetText(pseudo("before", "“") + `<q>${pseudo("before", "‘")}Text</q>`),
    ).toEqual({ before: "“", content: "Text", after: "" });
    expect(
      targetText(
        letter(pseudo("before", "“") + `<q>${pseudo("before", "G")}</q>`) +
          `<q>${pseudo("before", "enerated", rest)}Text</q>`,
      ),
    ).toEqual({ before: "“", content: "Text", after: "" });
  });
});

describe("target-text() of a target split across pages (Issue #2311)", function () {
  let root;
  let pages;
  beforeEach(function () {
    root = document.createElement("div");
    document.body.appendChild(root);
    pages = [];
  });
  afterEach(function () {
    root.remove();
  });

  function createStore() {
    const store = new Counters.CounterStore(documentURLTransformer);
    store.pageContainerLookup = (spineIndex, pageIndex) =>
      spineIndex === 0 ? (pages[pageIndex]?.container ?? null) : null;
    return store;
  }

  function fragment(boxBreak, text, after, before) {
    const element = document.createElement("h1");
    element.setAttribute(Base.ELEMENT_OFFSET_ATTR, "42");
    if (boxBreak) {
      element.setAttribute("data-viv-box-break", boxBreak);
    }
    if (before) {
      const pseudo = document.createElement("span");
      pseudo.setAttribute("data-adapt-pseudo", "before");
      pseudo.textContent = before;
      element.appendChild(pseudo);
    }
    element.appendChild(document.createTextNode(text));
    if (after) {
      const pseudo = document.createElement("span");
      pseudo.setAttribute("data-adapt-pseudo", "after");
      pseudo.textContent = after;
      element.appendChild(pseudo);
    }
    return element;
  }

  // Lays out a page (replacing an earlier layout of it) and finishes it.
  function finishPage(store, pageIndex, element, isTarget) {
    const container = document.createElement("div");
    if (element) {
      container.appendChild(element);
    }
    const page = new Vtree.Page(container, container);
    if (pages[pageIndex]?.container.isConnected) {
      pages[pageIndex].container.replaceWith(container);
    } else {
      root.appendChild(container);
    }
    pages[pageIndex] = page;
    for (const id of isTarget === true ? ["h"] : isTarget || []) {
      page.elementsById[id] = [element];
    }
    store.setCurrentPage(page);
    store.finishPage(0, pageIndex);
  }

  it("completes the text from the following fragments", function () {
    const store = createStore();
    store.registerTargetTextExpr("content", { key: "text-key" }, "h");
    finishPage(store, 0, fragment("block-end", "A heading that is "), true);
    expect(store.pageTextById.h.content).toBe("A heading that is ");
    expect(store.getCompleteTargetText("h")).toBeNull();
    expect(store.takeChangedTargetTextIds().size).toBe(0);

    finishPage(store, 1, fragment("block-start block-end", "split across "));
    finishPage(store, 2, fragment("block-start", "three pages", " AFTER"));
    expect(store.pageTextById.h.content).toBe(
      "A heading that is split across three pages",
    );
    expect(store.pageTextById.h.after).toBe(" AFTER");
    expect(store.getCompleteTargetText("h")).toBe(store.pageTextById.h);
    expect([...store.takeChangedTargetTextIds()]).toEqual(["h"]);
  });

  it("does not take the hyphen written at a break inside a word (Issue #2329)", function () {
    const store = createStore();
    const first = fragment("block-end", "A hyph-");
    Vtree.setBreakInsertedText(first.lastChild, "-", "");
    finishPage(store, 0, first, true);
    expect(store.pageTextById.h.content).toBe("A hyph");

    finishPage(store, 1, fragment("block-start", "enated heading"));
    expect(store.pageTextById.h.content).toBe("A hyphenated heading");

    // The same for an ::after text split at a hyphenated word.
    const withAfter = fragment("block-end", "Text", " A long af-");
    Vtree.setBreakInsertedText(withAfter.lastChild.firstChild, "-", "");
    finishPage(store, 0, withAfter, true);
    finishPage(store, 1, fragment("block-start", "", "ter text"));
    expect(store.pageTextById.h.after).toBe(" A long after text");
  });

  it("keeps the completed text when the first page is laid out again", function () {
    const store = createStore();
    finishPage(store, 0, fragment("block-end", "A heading "), true);
    finishPage(store, 1, fragment("block-start", "split here"));
    store.takeChangedTargetTextIds();

    finishPage(store, 0, fragment("block-end", "A heading split "), true);
    expect(store.pageTextById.h.content).toBe("A heading split here");
    finishPage(store, 1, fragment("block-start", "here"));
    expect(store.pageTextById.h.content).toBe("A heading split here");
    expect(store.takeChangedTargetTextIds().size).toBe(0);
  });

  it("uses a following page that is kept when the first page is laid out again", function () {
    const store = createStore();
    finishPage(store, 0, fragment("block-end", "One "), true);
    finishPage(store, 1, fragment("block-start block-end", "two "));
    // The first page is laid out again, and the second page is kept.
    finishPage(store, 0, fragment("block-end", "One "), true);
    finishPage(store, 2, fragment("block-start", "three"));
    expect(store.pageTextById.h.content).toBe("One two three");
  });

  it("completes the text over a blank page", function () {
    const store = createStore();
    finishPage(store, 0, fragment("block-end", "One "), true);
    finishPage(store, 1, null);
    finishPage(store, 2, fragment("block-start", "two"));
    expect(store.pageTextById.h.content).toBe("One two");
  });

  it("waits for a page between the fragments that is not in the document", function () {
    const store = createStore();
    finishPage(store, 0, fragment("block-end", "One "), true);
    // The second page is being laid out again.
    pages[1] = new Vtree.Page(
      document.createElement("div"),
      document.createElement("div"),
    );
    finishPage(store, 2, fragment("block-start", "three"));
    expect(store.getCompleteTargetText("h")).toBeNull();
    finishPage(store, 1, fragment("block-start block-end", "two "));
    finishPage(store, 2, fragment("block-start", "three"));
    expect(store.pageTextById.h.content).toBe("One two three");
  });

  it("completes the text of an inline target", function () {
    const store = createStore();
    finishPage(store, 0, fragment("inline-end", "An inline "), true);
    finishPage(store, 1, fragment("inline-start", "target", " AFTER"));
    expect(store.pageTextById.h.content).toBe("An inline target");
    expect(store.pageTextById.h.after).toBe(" AFTER");
  });

  it("does not repeat the copies of repeated elements such as table headers", function () {
    const store = createStore();
    const withHeader = (element) => {
      const header = document.createElement("span");
      header.setAttribute("data-adapt-spec", "1");
      header.setAttribute(Base.ELEMENT_OFFSET_ATTR, "43");
      header.textContent = "Head ";
      element.prepend(header);
      return element;
    };
    finishPage(store, 0, withHeader(fragment("block-end", "row1 ")), true);
    expect(store.pageTextById.h.content).toBe("Head row1 ");
    finishPage(store, 1, withHeader(fragment("block-start", "row2")));
    expect(store.pageTextById.h.content).toBe("Head row1 row2");
  });

  it("keeps a repeated footer after the content", function () {
    const store = createStore();
    const withFooter = (element) => {
      const footer = document.createElement("tfoot");
      footer.setAttribute("data-adapt-spec", "1");
      footer.setAttribute(Base.ELEMENT_OFFSET_ATTR, "44");
      footer.textContent = " Foot";
      element.appendChild(footer);
      return element;
    };
    finishPage(store, 0, withFooter(fragment("block-end", "row1")), true);
    finishPage(store, 1, withFooter(fragment("block-start", " row2")));
    expect(store.pageTextById.h.content).toBe("row1 row2 Foot");
  });

  it("keeps the complete text when a first fragment with a repeated footer is laid out again", function () {
    const store = createStore();
    const withFooter = (element) => {
      const footer = document.createElement("tfoot");
      footer.setAttribute("data-adapt-spec", "1");
      footer.setAttribute(Base.ELEMENT_OFFSET_ATTR, "44");
      footer.textContent = " Foot";
      element.appendChild(footer);
      return element;
    };
    finishPage(store, 0, withFooter(fragment("block-end", "row1")), true);
    finishPage(store, 1, withFooter(fragment("block-start", " row2")));
    expect(store.pageTextById.h.content).toBe("row1 row2 Foot");
    // Only the first page is laid out again.
    finishPage(store, 0, withFooter(fragment("block-end", "row1")), true);
    expect(store.pageTextById.h.content).toBe("row1 row2 Foot");
  });

  it("completes an ::after text split across pages", function () {
    const store = createStore();
    store.registerTargetTextExpr("after", { key: "after-key" }, "h");
    finishPage(store, 0, fragment("block-end", "Text", " A long af"), true);
    finishPage(store, 1, fragment("block-start", "", "ter text"));
    expect(store.pageTextById.h.after).toBe(" A long after text");
    store.takeChangedTargetTextIds();

    // Laid out again, the first fragment still has the start of ::after.
    finishPage(store, 0, fragment("block-end", "Text", " A long af"), true);
    expect(store.pageTextById.h.after).toBe(" A long after text");
    expect(store.getCompleteTargetText("h")).not.toBeNull();

    // A reference on the page of the first fragment gets the whole ::after.
    const scope = new Exprs.LexicalScope(null);
    const resolver = store.createCounterResolver("", scope, scope);
    const element = fragment("block-end", "Text", " A long af");
    const container = document.createElement("div");
    container.appendChild(element);
    const page = new Vtree.Page(container, container);
    page.elementsById.h = [element];
    store.setCurrentPage(page);
    expect(resolver.getTargetTextVal("#h", "after").fn()).toBe(
      " A long after text",
    );
  });

  it("reports a changed ::before text of a split target laid out again", function () {
    const store = createStore();
    store.registerTargetTextExpr("before", { key: "before-key" }, "h");
    finishPage(store, 0, fragment("block-end", "One ", null, "1. "), true);
    finishPage(store, 1, fragment("block-start", "two"));
    store.takeChangedTargetTextIds();
    finishPage(store, 0, fragment("block-end", "One ", null, "2. "), true);
    expect([...store.takeChangedTargetTextIds()]).toEqual(["h"]);
  });

  it("completes the text of a target split by a forced break", function () {
    const store = createStore();
    // The first fragment of a box broken by a forced break is not marked.
    finishPage(store, 0, fragment(null, "Before "), true);
    finishPage(store, 1, fragment("block-start", "after"));
    expect(store.pageTextById.h.content).toBe("Before after");
  });

  it("reports a changed text only for targets of target-text()", function () {
    const store = createStore();
    finishPage(store, 0, fragment("block-end", "A section "), true);
    finishPage(store, 1, fragment("block-start", "on two pages"));
    expect(store.pageTextById.h.content).toBe("A section on two pages");
    expect(store.takeChangedTargetTextIds().size).toBe(0);
  });

  it("completes the text of all the ids of a target", function () {
    const store = createStore();
    // e.g. <h1 id="h" name="alias">
    finishPage(store, 0, fragment("block-end", "One "), ["h", "alias"]);
    finishPage(store, 1, fragment("block-start", "two", " AFTER"));
    for (const id of ["h", "alias"]) {
      expect(store.pageTextById[id].content).toBe("One two");
      expect(store.pageTextById[id].after).toBe(" AFTER");
    }
  });

  it("takes the text of a target that is no longer split from its fragment", function () {
    const store = createStore();
    finishPage(store, 0, fragment("block-end", "One "), true);
    finishPage(store, 1, fragment("block-start", "two", " (page 2)"));
    expect(store.pageTextById.h.after).toBe(" (page 2)");

    finishPage(store, 0, fragment(null, "One two", " (page 1)"), true);
    expect(store.pageTextById.h.content).toBe("One two");
    expect(store.pageTextById.h.after).toBe(" (page 1)");
    expect(store.getCompleteTargetText("h")).toBe(store.pageTextById.h);
  });

  it("keeps the whole text of a target that becomes split when laid out again", function () {
    const store = createStore();
    store.registerTargetTextExpr("content", { key: "text-key" }, "h");
    finishPage(store, 0, fragment(null, "One two", " AFTER"), true);
    expect(store.getCompleteTargetText("h")).toBe(store.pageTextById.h);

    // Laid out again, e.g. in a rebuilt spine item, the target is split.
    finishPage(store, 0, fragment("block-end", "One "), true);
    expect(store.pageTextById.h.content).toBe("One two");
    expect(store.pageTextById.h.after).toBe(" AFTER");
    finishPage(store, 1, fragment("block-start", "two", " AFTER"));
    expect(store.pageTextById.h.content).toBe("One two");
    expect(store.takeChangedTargetTextIds().size).toBe(0);
  });

  it("updates the ::before text of a target still split when laid out again", function () {
    const store = createStore();
    finishPage(store, 0, fragment("block-end", "One ", null, "1. "), true);
    finishPage(store, 1, fragment("block-start", "two"));
    finishPage(store, 0, fragment("block-end", "One ", null, "2. "), true);
    expect(store.pageTextById.h.before).toBe("2. ");
    expect(store.pageTextById.h.content).toBe("One two");
  });

  it("records the whole text of a target that is not split", function () {
    const store = createStore();
    finishPage(store, 0, fragment(null, "A heading", " AFTER"), true);
    expect(store.pageTextById.h).toEqual({
      content: "A heading",
      before: "",
      after: " AFTER",
      marker: "",
    });
    expect(store.getCompleteTargetText("h")).toBe(store.pageTextById.h);
  });
});

describe("page counter changed by elements (Issue #2419)", function () {
  function layOutPage(store, docPage, resets) {
    store.setCurrentPageDocCounters(
      docPage === null ? null : { page: [docPage] },
      null,
      undefined,
      resets,
    );
    store.updatePageCounters({}, null);
    return store.currentPageCounters["page"][0];
  }

  it("shows the value of a reset at the page start on the page itself", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    store.forceSetPageCounter(17);
    expect(layOutPage(store, null, null)).toBe(18);
    expect(
      layOutPage(store, 1, { page: { key: "a#3", atPageStart: true } }),
    ).toBe(1);
    expect(
      layOutPage(store, 1, { page: { key: "a#3", atPageStart: true } }),
    ).toBe(2);
  });

  it("tracks the pages where the page counter takes a value of its own, which a page count change before them does not shift", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    store.forceSetPageCounter(4);
    const pages = [0, 1, 2].map(() => {
      const container = document.createElement("div");
      return new Vtree.Page(container, container);
    });
    store.setCurrentPage(pages[0]);
    layOutPage(store, null, null);
    store.setCurrentPage(pages[1]);
    layOutPage(store, 1, { page: { key: "a#3", atPageStart: true } });
    store.setCurrentPage(pages[2]);
    layOutPage(store, 1, { page: { key: "a#3", atPageStart: true } });
    expect(store.resetsPageCounterOnAnyPage([pages[0]])).toBe(false);
    expect(store.resetsPageCounterOnAnyPage([pages[2]])).toBe(false);
    expect(store.resetsPageCounterOnAnyPage(pages)).toBe(true);
  });

  it("continues a reset in the middle of the previous page", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    store.forceSetPageCounter(10);
    expect(layOutPage(store, 0, {})).toBe(11);
    expect(
      layOutPage(store, 20, { page: { key: "a#9", atPageStart: false } }),
    ).toBe(21);
    expect(
      layOutPage(store, 20, { page: { key: "a#9", atPageStart: false } }),
    ).toBe(22);
  });

  it("adds the increments by elements since the previous page start", function () {
    const store = new Counters.CounterStore(documentURLTransformer);
    store.forceSetPageCounter(2);
    expect(layOutPage(store, 0, {})).toBe(3);
    expect(layOutPage(store, 6, {})).toBe(10);
    expect(layOutPage(store, 6, {})).toBe(11);
  });
});

describe("counters of @page rules shared with the documents (Issue #2419)", function () {
  function createStore() {
    const store = new Counters.CounterStore(documentURLTransformer);
    store.registerPageContextCounterNames(["chapter"]);
    return store;
  }

  function layOutPage(store, before, atStart, resets, resetChapter) {
    store.setCurrentPageDocCounters(
      { chapter: atStart },
      null,
      undefined,
      resets,
      { chapter: before },
    );
    const pageStyle = resetChapter
      ? {
          "counter-reset": new CssCascade.CascadeValue(
            Css.getName("chapter"),
            0,
          ),
        }
      : {};
    store.updatePageCounters(pageStyle, null);
    return store.currentPageCounters["chapter"];
  }

  it("applies the changes of the elements starting the page after those of the page context", function () {
    const store = createStore();
    // @page :first { counter-reset: chapter } and a page-start h1 that
    // increments it
    expect(layOutPage(store, [0], [1], {}, true)).toEqual([1]);
    // An h1 in the middle of the previous page and one at this page start
    expect(layOutPage(store, [2], [3], {}, false)).toEqual([3]);
    // The page context resets the changes before the page start only.
    expect(layOutPage(store, [5], [6], {}, true)).toEqual([1]);
  });

  it("takes the value of a reset of the outermost counter by an element", function () {
    const store = createStore();
    expect(layOutPage(store, [0], [0], {}, false)).toEqual([0]);
    // Reset at the page start overrides the reset of the page context.
    expect(
      layOutPage(
        store,
        [4],
        [5],
        { chapter: { key: "a#7", atPageStart: true } },
        true,
      ),
    ).toEqual([5]);
    // Reset in the middle of the previous page, then a page-start increment
    expect(
      layOutPage(
        store,
        [10],
        [11],
        { chapter: { key: "a#9", atPageStart: false } },
        false,
      ),
    ).toEqual([11]);
    // The page context continues from the value of the page.
    expect(
      layOutPage(
        store,
        [11],
        [11],
        { chapter: { key: "a#9", atPageStart: false } },
        false,
      ),
    ).toEqual([11]);
  });
});
