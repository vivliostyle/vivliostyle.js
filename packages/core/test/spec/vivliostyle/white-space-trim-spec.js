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

import * as Css from "../../../src/vivliostyle/css";
import * as Diff from "../../../src/vivliostyle/diff";
import * as TextTransform from "../../../src/vivliostyle/text-transform";
import * as WhiteSpaceTrim from "../../../src/vivliostyle/white-space-trim";
import * as Vtree from "../../../src/vivliostyle/vtree";

describe("white-space-trim", function () {
  let container;

  beforeEach(function () {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(function () {
    container.remove();
  });

  function registerElement(element, display, trimValue, fragmentIndex = 1) {
    const displayValue = display.includes(" ")
      ? new Css.SpaceList(
          display.split(/\s+/).map((keyword) => Css.getName(keyword)),
        )
      : Css.getName(display);
    const computedStyle = { display: displayValue };
    if (trimValue) {
      computedStyle["white-space-trim"] = Css.getName(trimValue);
    }
    WhiteSpaceTrim.registerViewElement(element, computedStyle, fragmentIndex);
  }

  function addText(parent, text, whitespace, scope) {
    const sourceNode = document.createTextNode(text);
    const viewNode = document.createTextNode(text);
    parent.appendChild(viewNode);
    WhiteSpaceTrim.registerViewText(
      scope,
      viewNode,
      sourceNode,
      Diff.diffChars(text, text),
      whitespace,
      0,
    );
    return viewNode;
  }

  function trimText(scope, text, whitespace, parent) {
    const sourceNode = document.createTextNode(text);
    return WhiteSpaceTrim.trimProcessedText(
      scope,
      sourceNode,
      { offsetInNode: 0, whitespace },
      text,
      parent,
    );
  }

  it("validates resolved trim values and resolves inherit", function () {
    const space = (...keywords) =>
      new Css.SpaceList(keywords.map((keyword) => Css.getName(keyword)));
    expect(
      WhiteSpaceTrim.resolveWhiteSpaceTrim(Css.getName("discard-before"), null),
    ).toBe("discard-before");
    expect(
      WhiteSpaceTrim.resolveWhiteSpaceTrim(
        space("discard-before", "discard-after"),
        null,
      ),
    ).toBe("discard-before discard-after");
    expect(
      WhiteSpaceTrim.resolveWhiteSpaceTrim(
        new Css.SpaceList([
          Css.getName("discard-before"),
          space("discard-after"),
        ]),
        null,
      ),
    ).toBe("discard-before discard-after");
    expect(
      WhiteSpaceTrim.resolveWhiteSpaceTrim(
        Css.getName("inherit"),
        "discard-before",
      ),
    ).toBe("discard-before");
    expect(
      WhiteSpaceTrim.resolveWhiteSpaceTrim(Css.getName("inherit"), null),
    ).toBeNull();
    expect(
      WhiteSpaceTrim.resolveWhiteSpaceTrim(
        Css.getName("initial"),
        "discard-before",
      ),
    ).toBeNull();
    expect(
      WhiteSpaceTrim.resolveWhiteSpaceTrim(Css.getName("none"), null),
    ).toBeNull();
    expect(
      WhiteSpaceTrim.resolveWhiteSpaceTrim(
        space("discard-before", "none"),
        null,
      ),
    ).toBeNull();
    expect(
      WhiteSpaceTrim.resolveWhiteSpaceTrim(
        space("discard-before", "discard-before"),
        null,
      ),
    ).toBeNull();
    expect(
      WhiteSpaceTrim.resolveWhiteSpaceTrim(
        space("discard-before", "unknown"),
        null,
      ),
    ).toBeNull();
  });

  it("normalizes equivalent multi-keyword display values", function () {
    const trimmed = (display) => {
      const host = document.createElement("div");
      container.appendChild(host);
      const scope = {};
      const textNode = addText(host, "a ", Vtree.Whitespace.IGNORE, scope);
      const span = document.createElement("span");
      registerElement(span, display, "discard-before");
      host.appendChild(span);
      WhiteSpaceTrim.trimBeforeElement(span);
      const result = textNode.data;
      host.remove();
      return result;
    };

    expect(trimmed("inline flow")).toBe("a");
    expect(trimmed("block flow")).toBe("a");
    expect(trimmed("inline flow-root")).toBe("a");
    expect(trimmed("list-item block flow")).toBe("a");
    expect(trimmed("list-item inline flow")).toBe("a");
    expect(trimmed("flow")).toBe("a");
    expect(trimmed("inline flex")).toBe("a ");
    expect(trimmed("flex")).toBe("a ");
    expect(trimmed("block ruby")).toBe("a ");
  });

  it("trims inner edges of generated content", function () {
    const pre = document.createElement("pre");
    pre.style.whiteSpace = "pre";
    registerElement(pre, "block", "discard-inner");
    container.appendChild(pre);
    const textNode = document.createTextNode("\n Heading\n");
    pre.appendChild(textNode);

    WhiteSpaceTrim.trimGeneratedContent(pre);

    expect(textNode.data).toBe(" Heading");
  });

  it("classifies flex and grid items using the browser's blockified display", function () {
    for (const containerDisplay of ["flex", "grid"]) {
      const host = document.createElement("div");
      host.style.display = containerDisplay;
      const span = document.createElement("span");
      span.style.whiteSpace = "pre";
      host.appendChild(span);
      container.appendChild(host);
      registerElement(span, "inline", "discard-inner");
      const scope = {};

      expect(trimText(scope, " a ", Vtree.Whitespace.PRESERVE, span))
        .withContext(containerDisplay)
        .toBe(" a ");

      const viewNode = document.createTextNode(" a ");
      span.appendChild(viewNode);
      WhiteSpaceTrim.registerViewText(
        scope,
        viewNode,
        document.createTextNode(" a "),
        Diff.diffChars(" a ", " a "),
        Vtree.Whitespace.PRESERVE,
        0,
      );
      WhiteSpaceTrim.trimAfterElement(span);
      expect(viewNode.data).withContext(containerDisplay).toBe(" a ");
      host.remove();
    }
  });

  it("continues through an empty inline with discard-after for an enclosing discard-inner", function () {
    const scope = {};
    const span = document.createElement("span");
    span.style.whiteSpace = "pre";
    registerElement(span, "inline", "discard-inner");
    container.appendChild(span);
    const empty = document.createElement("i");
    registerElement(empty, "inline", "discard-after");
    span.appendChild(empty);

    const text = trimText(scope, " b", Vtree.Whitespace.PRESERVE, span);

    expect(text).toBe("b");
  });

  it("applies trimming to button contents", function () {
    const scope = {};
    const button = document.createElement("button");
    button.style.whiteSpace = "pre";
    registerElement(button, "inline-block", "discard-inner");
    container.appendChild(button);

    const trimmed = trimText(
      scope,
      "\n  Button\n",
      Vtree.Whitespace.PRESERVE,
      button,
    );
    expect(trimmed).toBe("  Button\n");

    const viewNode = document.createTextNode(trimmed);
    button.appendChild(viewNode);
    WhiteSpaceTrim.registerViewText(
      scope,
      viewNode,
      document.createTextNode("\n  Button\n"),
      Diff.diffChars("\n  Button\n", trimmed),
      Vtree.Whitespace.PRESERVE,
      0,
    );
    WhiteSpaceTrim.trimAfterElement(button);
    expect(viewNode.data).toBe("  Button");
  });

  it("uses an already-resolved inherited trim value", function () {
    const scope = {};
    const textNode = addText(container, "a ", Vtree.Whitespace.IGNORE, scope);
    const span = document.createElement("span");
    WhiteSpaceTrim.registerViewElement(
      span,
      { display: Css.getName("inline") },
      1,
      "discard-before",
    );
    container.appendChild(span);

    WhiteSpaceTrim.trimBeforeElement(span);
    expect(textNode.data).toBe("a");
  });

  it("detects potential trim declarations in inline style attributes", function () {
    const helper = (styleText) => {
      const doc = document.implementation.createHTMLDocument("test");
      if (styleText != null) {
        const element = doc.createElement("div");
        element.setAttribute("style", styleText);
        doc.body.appendChild(element);
      }
      return WhiteSpaceTrim.getInlineWhiteSpaceTrimUsage(doc);
    };

    expect(helper(null)).toBe("none");
    expect(helper("white-space: pre; color: red")).toBe("none");
    expect(helper("white-space: pre; color: var(--color)")).toBe("none");
    expect(helper("white-space-trim: discard-before")).toBe("used");
    expect(helper("WHITE-SPACE-TRIM: DISCARD-BEFORE")).toBe("used");
    expect(helper("white-space: var(--ws)")).toBe("deferred");
    expect(helper("white-space: preserve nowrap discard-before")).toBe("used");
    expect(helper("white-space-trim: var(--trim)")).toBe("used");
  });

  it("trims the white space inside an inline box with discard-inner", function () {
    const scope = {};
    const span = document.createElement("span");
    registerElement(span, "inline", "discard-inner");
    container.appendChild(span);

    const text = trimText(scope, " b ", Vtree.Whitespace.IGNORE, span);
    expect(text).toBe("b ");

    const sourceNode = document.createTextNode(" b ");
    const viewNode = document.createTextNode(text);
    span.appendChild(viewNode);
    WhiteSpaceTrim.registerViewText(
      scope,
      viewNode,
      sourceNode,
      Diff.diffChars(sourceNode.textContent, text),
      Vtree.Whitespace.IGNORE,
      0,
    );
    WhiteSpaceTrim.trimAfterElement(span);
    expect(viewNode.data).toBe("b");
  });

  it("discards converted spaces but preserves literal U+3000 under full-width (Issue #2393)", function () {
    const span = document.createElement("span");
    registerElement(span, "inline", "discard-inner");
    container.appendChild(span);
    const original = "a b\u3000  ";
    const node = addText(span, original, Vtree.Whitespace.PRESERVE, {});
    Vtree.untransformedText.set(node, original);
    node.data = TextTransform.toFullWidth(original, true);

    WhiteSpaceTrim.trimAfterElement(span);
    expect(node.data).toBe("ａ　ｂ　");
    expect(Vtree.getSourceText(node)).toBe("a b\u3000");
  });

  it("trims the white space before an inline box with discard-before", function () {
    const scope = {};
    const textNode = addText(container, "a ", Vtree.Whitespace.IGNORE, scope);
    const span = document.createElement("span");
    registerElement(span, "inline", "discard-before");
    container.appendChild(span);

    WhiteSpaceTrim.trimBeforeElement(span);
    expect(textNode.data).toBe("a");
  });

  it("matches trim keywords case-insensitively", function () {
    const scope = {};
    const textNode = addText(container, "a ", Vtree.Whitespace.IGNORE, scope);
    const span = document.createElement("span");
    registerElement(span, "inline", "DISCARD-BEFORE");
    container.appendChild(span);

    WhiteSpaceTrim.trimBeforeElement(span);
    expect(textNode.data).toBe("a");
  });

  it("trims the white space after an inline box with discard-after", function () {
    const scope = {};
    const span = document.createElement("span");
    registerElement(span, "inline", "discard-after");
    span.appendChild(document.createTextNode("a"));
    container.appendChild(span);

    expect(trimText(scope, " b", Vtree.Whitespace.IGNORE, container)).toBe("b");
  });

  it("keeps preserved white space for discard-before", function () {
    const scope = {};
    container.style.whiteSpace = "pre";
    const textNode = addText(container, "a ", Vtree.Whitespace.PRESERVE, scope);
    const span = document.createElement("span");
    registerElement(span, "inline", "discard-before");
    container.appendChild(span);

    WhiteSpaceTrim.trimBeforeElement(span);
    expect(textNode.data).toBe("a ");
  });

  it("trims preserved white space for discard-inner", function () {
    const scope = {};
    const span = document.createElement("span");
    span.style.whiteSpace = "pre";
    registerElement(span, "inline", "discard-inner");
    container.appendChild(span);

    expect(trimText(scope, " b ", Vtree.Whitespace.PRESERVE, span)).toBe("b ");
  });

  it("trims a block box up to the last segment break", function () {
    const scope = {};
    const block = document.createElement("div");
    block.style.whiteSpace = "pre";
    registerElement(block, "block", "discard-inner");
    container.appendChild(block);

    const text = trimText(
      scope,
      "\n  text\n",
      Vtree.Whitespace.PRESERVE,
      block,
    );
    expect(text).toBe("  text\n");

    const sourceNode = document.createTextNode("\n  text\n");
    const viewNode = document.createTextNode(text);
    block.appendChild(viewNode);
    WhiteSpaceTrim.registerViewText(
      scope,
      viewNode,
      sourceNode,
      Diff.diffChars(sourceNode.textContent, text),
      Vtree.Whitespace.PRESERVE,
      0,
    );
    WhiteSpaceTrim.trimAfterElement(block);
    expect(viewNode.data).toBe("  text");
  });

  it("honors white-space-collapse: break-spaces for discard-before", function () {
    if (!CSS.supports("white-space-collapse", "break-spaces")) {
      pending("white-space-collapse unavailable");
      return;
    }
    const scope = {};
    container.style.whiteSpaceCollapse = "break-spaces";
    const textNode = addText(container, "a ", Vtree.Whitespace.IGNORE, scope);
    const span = document.createElement("span");
    registerElement(span, "inline", "discard-before");
    container.appendChild(span);

    WhiteSpaceTrim.trimBeforeElement(span);
    expect(textNode.data).toBe("a ");
  });

  it("honors white-space-collapse: break-spaces for discard-after", function () {
    if (!CSS.supports("white-space-collapse", "break-spaces")) {
      pending("white-space-collapse unavailable");
      return;
    }
    const scope = {};
    container.style.whiteSpaceCollapse = "break-spaces";
    const span = document.createElement("span");
    registerElement(span, "inline", "discard-after");
    span.appendChild(document.createTextNode("a"));
    container.appendChild(span);

    expect(trimText(scope, " b", Vtree.Whitespace.IGNORE, container)).toBe(
      " b",
    );
  });

  it("trims the white space after an outside marker box (inline-flex)", function () {
    for (const pseudo of [null, "marker"]) {
      const listItem = document.createElement("div");
      container.appendChild(listItem);
      registerElement(listItem, "block");
      const box = document.createElement("span");
      box.style.display = "inline-flex";
      if (pseudo) {
        box.setAttribute("data-adapt-pseudo", pseudo);
      }
      listItem.appendChild(box);
      registerElement(box, "inline-flex", "discard-after");
      expect(trimText({}, "\n  text", Vtree.Whitespace.IGNORE, listItem))
        .withContext(pseudo)
        .toBe(pseudo ? "text" : "\n  text");
    }
  });

  it("does not apply discard-before to an inline-flex box", function () {
    const scope = {};
    const textNode = addText(container, "a ", Vtree.Whitespace.IGNORE, scope);
    const span = document.createElement("span");
    span.style.display = "inline-flex";
    registerElement(span, "inline-flex", "discard-before");
    container.appendChild(span);

    WhiteSpaceTrim.trimBeforeElement(span);
    expect(textNode.data).toBe("a ");
  });
});
