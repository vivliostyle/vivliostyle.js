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

import * as FixedElement from "../../../src/vivliostyle/fixed-element";
import * as Vgen from "../../../src/vivliostyle/vgen";

describe("fixed-element", function () {
  let root, clientLayout, fixedElements, counterStore;

  beforeEach(function () {
    root = document.createElement("div");
    root.style.cssText = "position: absolute; left: 0; top: 0;";
    document.body.appendChild(root);
    clientLayout = new Vgen.DefaultClientLayout({ layoutBox: root, window });
    fixedElements = new FixedElement.FixedElements();
    counterStore = {
      currentPageCounters: null,
      updateCopiedElement(element, counters) {
        const page = element.querySelector("[data-page]");
        if (page) {
          page.textContent = counters.page[0];
        }
      },
    };
  });

  afterEach(function () {
    root.remove();
  });

  /** Finish a page with a page area of 300px x 200px. */
  function finishPage(pageIndex, html) {
    const container = document.createElement("div");
    container.innerHTML = `<div style="position: absolute; left: 20px; top: 30px;
        width: 300px; height: 200px; contain: layout">
        <div style="position: absolute; inset: 0">${html}</div>
      </div>`;
    container.style.cssText = "position: relative; height: 260px";
    root.appendChild(container);
    const page = {
      container,
      pageAreaElement: container.firstElementChild.firstElementChild,
      hrefHandler: jasmine.createSpy("hrefHandler"),
    };
    for (const element of container.querySelectorAll(
      "[style*='position: fixed']:not(.running)",
    )) {
      element.setAttribute(FixedElement.FIXED_ELEMENT_ATTR, "");
    }
    counterStore.currentPageCounters = { page: [pageIndex + 1] };
    fixedElements.finishPage(page, pageIndex, counterStore, clientLayout);
    // A new page has other values
    counterStore.currentPageCounters.page[0] = 99;
    return page;
  }

  const getTexts = (page) =>
    [...page.pageAreaElement.children].map((e) => e.textContent.trim());

  it("displays fixed elements on all pages, in the order of the source", function () {
    const page1 = finishPage(0, `<p data-adapt-eloff="10">1</p>`);
    const page2 = finishPage(
      1,
      `<p data-adapt-eloff="20">2</p>
       <div data-adapt-eloff="40" style="position: fixed; top: 0">B</div>
       <div data-adapt-eloff="30" style="position: fixed; top: 0">A</div>`,
    );
    const page3 = finishPage(2, `<p data-adapt-eloff="50">3</p>`);
    expect(getTexts(page1)).toEqual(["1", "A", "B"]);
    expect(getTexts(page2)).toEqual(["2", "B", "A"]);
    expect(getTexts(page3)).toEqual(["A", "B", "3"]);
  });

  it("keeps the order when elements are added later", function () {
    const fixed = (offset) =>
      `<div data-adapt-eloff="${offset}" style="position: fixed; top: 0">${offset}</div>`;
    const page1 = finishPage(0, "<p>1</p>");
    const page2 = finishPage(1, ""); // blank
    finishPage(2, "<p>3</p>" + fixed(20));
    const page4 = finishPage(3, "<p>4</p>");
    finishPage(4, "<p>5</p>" + fixed(40));
    finishPage(5, "<p>6</p>" + fixed(50));
    // Laid out again, with one more element
    finishPage(2, "<p>3</p>" + fixed(30) + fixed(10) + fixed(20));
    finishPage(4, "<p>5</p>" + fixed(45) + fixed(40));
    expect(getTexts(page1)).toEqual(["1", "10", "20", "30", "40", "45", "50"]);
    expect(getTexts(page2)).toEqual(["10", "20", "30", "40", "45", "50"]);
    expect(getTexts(page4)).toEqual(["10", "20", "30", "4", "40", "45", "50"]);
  });

  it("replaces the copies when the page is laid out again", function () {
    const header = (text) =>
      `<div data-adapt-eloff="10" style="position: fixed; top: 0">${text}</div>`;
    finishPage(0, header("old"));
    const page2 = finishPage(1, "<p>2</p>");
    const page1 = finishPage(0, header("new"));
    expect(getTexts(page1)).toEqual(["new"]);
    expect(getTexts(page2)).toEqual(["new", "2"]);
  });

  it("does not copy an element that the page has already", function () {
    const header = `<div data-adapt-eloff="10" style="position: fixed; top: 0">in a table header</div>`;
    const page1 = finishPage(0, header);
    const page2 = finishPage(1, header);
    expect(getTexts(page1).length).toBe(1);
    expect(getTexts(page2).length).toBe(1);
  });

  it("distinguishes pseudo-elements", function () {
    const pseudo = (name) =>
      `<span data-adapt-pseudo="${name}" style="position: fixed; top: 0">${name}</span>`;
    finishPage(
      0,
      `<div data-adapt-eloff="10">${pseudo("before")}${pseudo("after")}</div>`,
    );
    const page2 = finishPage(1, "<p>2</p>");
    expect(getTexts(page2)).toEqual(["before", "after", "2"]);
  });

  it("does not copy elements in transformed, fixed and running elements", function () {
    const inner = `<div style="position: fixed; top: 0">inner</div>
      <svg style="position: fixed; top: 0"></svg>`;
    finishPage(
      0,
      `<div data-adapt-eloff="10" style="transform: scale(1)">${inner}</div>
       <div data-adapt-eloff="20" class="running" style="position: fixed; visibility: hidden">${inner}</div>
       <div data-adapt-eloff="30" style="position: fixed; top: 0">${inner}</div>`,
    );
    const page2 = finishPage(1, "<p>2</p>");
    expect(getTexts(page2)).toEqual(["inner", "2"]);
  });

  it("ignores fixed elements outside the page", function () {
    root.style.position = "fixed";
    finishPage(
      0,
      `<div data-adapt-eloff="10" style="position: fixed; top: 0">A</div>`,
    );
    const page2 = finishPage(1, "<p>2</p>");
    expect(getTexts(page2)).toEqual(["A", "2"]);
  });

  it("copies elements that are not HTML elements", function () {
    finishPage(
      0,
      `<svg data-adapt-eloff="10" style="position: fixed; top: 0"></svg>`,
    );
    const page2 = finishPage(1, "<p>2</p>");
    expect(page2.pageAreaElement.firstElementChild.localName).toBe("svg");
  });

  it("keeps the static position", function () {
    const page1 = finishPage(0, "<p>1</p>");
    finishPage(
      1,
      `<div style="height: 50px"></div>
       <div data-adapt-eloff="10" style="position: fixed; margin: 5px; right: 10px">1</div>
       <div data-adapt-eloff="20" style="position: fixed; margin: 5px; bottom: 10px">2</div>`,
    );
    const [copy1, copy2] = [...page1.pageAreaElement.children].slice(1);
    expect(copy1.style.top).toBe("50px");
    expect(copy1.style.left).toBe("");
    expect(copy2.style.top).toBe("");
    expect(copy2.style.left).toBe("0px");
  });

  it("updates the page counters and the links", function () {
    const page1 = finishPage(0, "<p>1</p>");
    finishPage(
      1,
      `<div data-adapt-eloff="10" style="position: fixed; top: 0">
         <a data-adapt-eloff="11" href="#a">p. <span data-page="">2</span></a>
       </div>`,
    );
    const page3 = finishPage(2, "<p>3</p>");
    expect(getTexts(page1)).toEqual(["1", "p. 1"]);
    expect(getTexts(page3)).toEqual(["p. 3", "3"]);
    page3.pageAreaElement.querySelector("a").click();
    expect(page3.hrefHandler).toHaveBeenCalledTimes(1);
    expect(page3.container.querySelector("[data-adapt-eloff]")).toBe(null);
  });
});
