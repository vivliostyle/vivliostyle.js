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
import * as CssCascade from "../../../src/vivliostyle/css-cascade";
import * as PageType from "../../../src/vivliostyle/page-type";

describe("page-type", function () {
  // The style of each element is in its `data-style` attribute; `display` is
  // `block` by default.
  const styler = {
    getStyle(element) {
      const style = {};
      for (const declaration of `display: block; ${element.dataset.style ?? ""}`
        .split(";")
        .map((text) => text.trim())
        .filter(Boolean)) {
        const [name, value] = declaration.split(": ");
        const values = value.split(" ").map((text) => Css.getName(text));
        style[name] = new CssCascade.CascadeValue(
          values.length > 1 ? new Css.SpaceList(values) : values[0],
          0,
        );
      }
      return style;
    },
  };

  function getStartPageType(html) {
    const element = document.createElement("div");
    element.innerHTML = html;
    const found = PageType.getStartPageTypeElement(
      element.firstElementChild,
      styler,
      null,
    );
    return (
      found && PageType.getExplicitPageType(styler.getStyle(found, false), null)
    );
  }

  const a = '<div data-style="page: a"></div>';
  const b = '<div data-style="page: b"></div>';
  const none = "<div></div>";

  it("finds the page type of the first in-flow child", function () {
    expect(getStartPageType(`<div>${a}${b}</div>`)).toBe("a");
    expect(getStartPageType(`<div><div>${a}</div>${b}</div>`)).toBe("a");
    expect(
      getStartPageType(`<div><div data-style="page: b">${a}</div></div>`),
    ).toBe("a");
    expect(
      getStartPageType(
        `<div><div data-style="page: a; position: absolute"></div>
          <div data-style="page: a; float: left"></div>
          <div data-style="page: a; display: none"></div>${b}</div>`,
      ),
    ).toBe("b");
    expect(getStartPageType(`<div>${none}${b}</div>`)).toBe(null);
    expect(getStartPageType(`<div>text${b}</div>`)).toBe(null);
    expect(
      getStartPageType(
        '<div><span data-style="page: a; display: inline"></span></div>',
      ),
    ).toBe(null);
    expect(
      getStartPageType('<div><div data-style="page: auto"></div></div>'),
    ).toBe(null);
  });

  it("finds the first page type in the items of a flex container (Issue #2975)", function () {
    const row = (html, style = "") =>
      `<div data-style="display: flex${style}">${html}</div>`;
    expect(getStartPageType(row(`${a}${b}`))).toBe("a");
    expect(getStartPageType(row(`${none}${b}${a}`))).toBe("b");
    expect(getStartPageType(row(`text${none}<div>${b}</div>`))).toBe("b");
    expect(getStartPageType(`<div>${row(none + b)}${a}</div>`)).toBe("b");
    expect(getStartPageType(row(none + none))).toBe(null);
    const contents = `<div data-style="display: contents">${none}${b}</div>`;
    expect(getStartPageType(row(none + contents))).toBe("b");
    expect(getStartPageType(row(contents, "; flex-direction: column"))).toBe(
      null,
    );
    expect(getStartPageType(row(`<div>${contents}</div>`))).toBe(null);
    for (const style of [
      "; flex-direction: column",
      "; flex-direction: column-reverse",
      "; flex-flow: column wrap",
    ]) {
      expect(getStartPageType(row(`${none}${b}`, style)))
        .withContext(style)
        .toBe(null);
      expect(getStartPageType(row(`${a}${b}`, style)))
        .withContext(style)
        .toBe("a");
    }
  });
});
