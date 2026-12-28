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
import * as FixedBackground from "../../../src/vivliostyle/fixed-background";
import * as Task from "../../../src/vivliostyle/task";
import * as TaskUtil from "../../../src/vivliostyle/task-util";
import * as Vgen from "../../../src/vivliostyle/vgen";

describe("fixed-background", function () {
  const image = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='10'/%3E")`;
  const gradient = "linear-gradient(red, blue)";
  let root, page, clientLayout;

  beforeEach(function () {
    // The page box is 400px x 300px, and starts at (10px, 10px).
    root = document.createElement("div");
    root.style.cssText = "position: absolute; left: 0; top: 0;";
    root.innerHTML = `<div style="position: relative; width: 420px; height: 320px">
        <div style="position: absolute; inset: 0; padding: 10px"></div>
      </div>`;
    document.body.appendChild(root);
    const container = root.firstElementChild;
    page = {
      container,
      bleedBox: container.firstElementChild,
      fetchers: [],
    };
    clientLayout = new Vgen.DefaultClientLayout({
      layoutBox: root,
      window,
    });
  });

  afterEach(function () {
    root.remove();
  });

  /** Add a box of 100px x 50px (border box) at (60px, 30px) of the page box. */
  function addBox(style, parent = page.bleedBox) {
    const box = document.createElement("div");
    box.style.cssText = `position: absolute; left: 70px; top: 40px;
      width: 90px; height: 40px; border: 5px solid; ${style}`;
    parent.appendChild(box);
    FixedBackground.markFixedBackground(
      box,
      new Css.CommaList(
        box.style.backgroundAttachment
          .split(/,\s*/)
          .map((name) => Css.getName(name)),
      ),
    );
    return box;
  }

  /** The offsets of an image of the given size from the border box. */
  function getOffsets(box, layer, imageWidth, imageHeight) {
    const style = getComputedStyle(box);
    const evaluate = (list, areaSize) => {
      // Percentages of the margin refer to the width of the parent.
      const parent = document.createElement("div");
      parent.style.width = `${areaSize}px`;
      const probe = document.createElement("div");
      probe.style.marginLeft = list.split(/,(?![^(]*\))/)[layer];
      parent.appendChild(probe);
      root.appendChild(parent);
      return Math.round(parseFloat(getComputedStyle(probe).marginLeft));
    };
    return [
      evaluate(style.backgroundPositionX, 100 - imageWidth),
      evaluate(style.backgroundPositionY, 50 - imageHeight),
    ];
  }

  it("positions a fixed background relative to the page box", function () {
    const box = addBox(`background: ${image} no-repeat fixed 0 0`);
    const centered = addBox(`background: ${image} no-repeat fixed 50% 50%`);
    const atEnd = addBox(
      `background: ${image} no-repeat fixed right 10px bottom 20px`,
    );
    const math = addBox(
      `background: ${image} no-repeat fixed min(50%, 100px) max(50%, 100px)`,
    );
    FixedBackground.positionFixedBackgrounds(page, clientLayout);

    const style = getComputedStyle(box);
    expect(style.backgroundAttachment).toBe("scroll");
    expect(style.backgroundOrigin).toBe("border-box");
    expect(getOffsets(box, 0, 20, 10)).toEqual([-60, -30]);
    expect(getOffsets(centered, 0, 20, 10)).toEqual([190 - 60, 145 - 30]);
    expect(getOffsets(atEnd, 0, 20, 10)).toEqual([370 - 60, 270 - 30]);
    expect(getOffsets(math, 0, 20, 10)).toEqual([100 - 60, 145 - 30]);
  });

  it("positions an inherited fixed background", function () {
    const box = addBox(`background: ${image} no-repeat fixed 100px 50%`);
    // At (65px, 35px) of the page box
    const child = addBox("left: 0; top: 0; background: inherit", box);
    const scroll = addBox(
      "background: inherit",
      addBox(`background: ${image}`),
    );
    FixedBackground.positionFixedBackgrounds(page, clientLayout);

    expect(getOffsets(box, 0, 20, 10)).toEqual([100 - 60, 145 - 30]);
    expect(getOffsets(child, 0, 20, 10)).toEqual([100 - 65, 145 - 35]);
    expect(scroll.style.background).toBe("inherit");
  });

  it("sizes a fixed background relative to the page box", async function () {
    const sizes = {
      [`${gradient} fixed`]: "400px 300px",
      [`${gradient} fixed 0 0 / cover`]: "400px 300px",
      [`${gradient} fixed 0 0 / 50px`]: "50px 300px",
      [`${image} fixed 0 0 / 25% 10%`]: "100px 30px",
      [`${image} fixed 0 0 / calc(50% + 10px) auto`]: "210px",
      [`${image} fixed`]: "auto",
      [`${image} fixed 0 0 / cover`]: "600px 300px",
      [`${image} fixed 0 0 / contain`]: "400px 200px",
    };
    const boxes = Object.keys(sizes).map((value) =>
      addBox(`background: ${value}`),
    );
    // The natural size of the images is known when they are loaded.
    await new Promise((resolve) => {
      Task.start(() => {
        FixedBackground.positionFixedBackgrounds(page, clientLayout);
        return TaskUtil.waitForFetchers(page.fetchers).thenAsync(() => {
          resolve();
          return Task.newResult(true);
        });
      });
    });

    expect(page.fetchers.length).toBe(2);
    Object.keys(sizes).forEach((value, i) => {
      expect(getComputedStyle(boxes[i]).backgroundSize.replace(/ auto$/, ""))
        .withContext(value.replace(image, "image"))
        .toBe(sizes[value]);
    });
  });

  it("changes only the fixed layers", function () {
    const box = addBox(
      `background: ${image} no-repeat 10px 20px,
        ${gradient} fixed,
        ${image} no-repeat 50% 50% content-box`,
    );
    FixedBackground.positionFixedBackgrounds(page, clientLayout);

    const style = getComputedStyle(box);
    expect(style.backgroundAttachment).toBe("scroll, scroll, scroll");
    expect(style.backgroundOrigin).toBe("padding-box, border-box, content-box");
    expect(style.backgroundSize).toBe("auto, 400px 300px, auto");
    expect(style.backgroundPositionX.split(", ")[0]).toBe("10px");
    expect(style.backgroundPositionX.split(", ")[2]).toBe("50%");
    expect(getOffsets(box, 1, 400, 300)).toEqual([-60, -30]);
  });

  it("does not change the backgrounds of boxes that are transformed, not displayed, or without a fixed background", function () {
    const transformed = document.createElement("div");
    transformed.style.transform = "translate(10px)";
    const hidden = document.createElement("div");
    hidden.style.display = "none";
    page.bleedBox.append(transformed, hidden);
    const value = `background: ${image} no-repeat fixed 50% 50%`;
    const boxes = [
      addBox(value, transformed),
      addBox(`${value}; transform: rotate(10deg)`),
      addBox(`${value}; will-change: transform`),
      addBox(value, hidden),
      addBox(`${value}; display: table`, hidden),
      addBox(`background: ${image} no-repeat 50% 50%`),
    ];
    const styles = boxes.map((box) => box.style.cssText);
    FixedBackground.positionFixedBackgrounds(page, clientLayout);

    expect(boxes.map((box) => box.style.cssText)).toEqual(styles);
  });
});
