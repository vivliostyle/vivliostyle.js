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

import * as CanvasBackground from "../../../src/vivliostyle/canvas-background";
import * as Task from "../../../src/vivliostyle/task";
import * as TaskUtil from "../../../src/vivliostyle/task-util";
import * as Vgen from "../../../src/vivliostyle/vgen";

describe("canvas-background", function () {
  const gradient = "linear-gradient(red, blue)";
  const image = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='10'/%3E")`;
  let root, page, clientLayout, canvas, rootElement;

  beforeEach(function () {
    root = document.createElement("div");
    root.style.cssText = "position: absolute; left: 0; top: 0;";
    document.body.appendChild(root);
    const container = document.createElement("div");
    container.style.cssText =
      "position: relative; width: 500px; height: 400px;";
    root.appendChild(container);
    // The canvas box is 300px x 240px (padding box) at (70px, 60px).
    canvas = document.createElement("div");
    canvas.style.cssText = `position: absolute; left: 50px; top: 40px;
      width: 300px; height: 240px; box-sizing: content-box;
      border: 20px solid transparent;
      background-origin: padding-box; background-clip: padding-box;
      background-repeat: no-repeat;`;
    canvas.setAttribute(CanvasBackground.CANVAS_BACKGROUND_ATTR, "");
    // The root element's padding box is 140px x 90px at (105px, 95px).
    rootElement = document.createElement("div");
    rootElement.style.cssText = `position: absolute; left: 100px; top: 90px;
      width: 150px; height: 100px; box-sizing: border-box;
      border: 5px solid; padding: 10px;`;
    rootElement.setAttribute(CanvasBackground.ROOT_ELEMENT_ATTR, "");
    container.append(canvas, rootElement);
    page = { container, bleedBox: container, fetchers: [] };
    clientLayout = new Vgen.DefaultClientLayout({ layoutBox: root, window });
  });

  afterEach(function () {
    root.remove();
  });

  /** Evaluate a computed position value in an axis where the area is `size`. */
  function evaluatePosition(value, size) {
    const parent = document.createElement("div");
    parent.style.width = `${size}px`;
    const probe = document.createElement("div");
    probe.style.marginLeft = value;
    parent.appendChild(probe);
    root.appendChild(parent);
    const result = Math.round(parseFloat(getComputedStyle(probe).marginLeft));
    parent.remove();
    return result;
  }

  it("positions and sizes the background relative to the root element's box", function () {
    canvas.style.backgroundImage = gradient;
    canvas.style.backgroundPosition = "50% 50%";
    CanvasBackground.positionCanvasBackground(page, clientLayout);

    const style = getComputedStyle(canvas);
    // The gradient is sized to the root element's padding box, and centered
    // in it: offsets (35px, 35px) from the canvas's padding box.
    expect(style.backgroundSize).toBe("140px 90px");
    expect(evaluatePosition(style.backgroundPositionX, 300 - 140)).toBe(35);
    expect(evaluatePosition(style.backgroundPositionY, 240 - 90)).toBe(35);
  });

  it("uses the origin of each layer and leaves fixed layers alone", function () {
    canvas.style.backgroundImage = `${gradient}, ${image}, ${gradient}`;
    canvas.style.backgroundAttachment = "scroll, fixed, scroll";
    canvas.style.backgroundSize = "50% 100%, 25% 25%, cover";
    canvas.style.backgroundOrigin = "border-box, padding-box, padding-box";
    CanvasBackground.positionCanvasBackground(page, clientLayout);

    const style = getComputedStyle(canvas);
    // Layer 1: 50% x 100% of the root border box (150px x 100px).
    // Layer 2: fixed, unchanged.
    // Layer 3: cover of a gradient is the root padding box (140px x 90px).
    expect(style.backgroundSize).toBe("75px 100px, 25% 25%, 140px 90px");
    // Layer 1 is at the root border box's top left, from the canvas's border
    // box: 100px - 50px, 90px - 40px.
    const x = style.backgroundPositionX.split(", ")[0];
    const y = style.backgroundPositionY.split(", ")[0];
    expect(evaluatePosition(x, 300 - 75)).toBe(50);
    expect(evaluatePosition(y, 240 - 100)).toBe(50);
    expect(style.backgroundPositionX.split(", ")[1]).toBe("0%");
  });

  it("converts percentages inside min() and clamp() by the root element's area", function () {
    canvas.style.backgroundImage = gradient;
    canvas.style.backgroundSize = "20px 20px";
    canvas.style.backgroundPosition = "min(50%, 100px) clamp(25%, 100px, 90%)";
    CanvasBackground.positionCanvasBackground(page, clientLayout);

    const style = getComputedStyle(canvas);
    // x: 50% of the root padding box (140px - 20px) = 60px < 100px, plus the
    // 35px offset of the root box => 95px.
    expect(evaluatePosition(style.backgroundPositionX, 300 - 20)).toBe(95);
    // y: clamp(25%, 100px, 90%) of the root padding box (90px - 20px):
    // 25% = 17.5px and 90% = 63px, so 100px clamps to 63px, plus 35px => 98px.
    expect(evaluatePosition(style.backgroundPositionY, 240 - 20)).toBe(98);
  });

  it("rounds background-repeat tiles against the root element's box", function () {
    canvas.style.backgroundImage = gradient;
    canvas.style.backgroundSize = "60px 30px";
    canvas.style.backgroundRepeat = "round no-repeat";
    CanvasBackground.positionCanvasBackground(page, clientLayout);

    const style = getComputedStyle(canvas);
    // The root padding box is 140px wide: round(140 / 60) = 2 tiles of 70px,
    // and the vertical axis is not repeated with round.
    expect(style.backgroundSize).toBe("70px 30px");
    expect(style.backgroundRepeat).toBe("repeat-x");
  });

  it("sizes an image-set() background with cover against the root element's box", async function () {
    canvas.style.backgroundImage = `image-set(${image} 1x)`;
    canvas.style.backgroundSize = "cover";
    await new Promise((resolve) => {
      Task.start(() => {
        CanvasBackground.positionCanvasBackground(page, clientLayout);
        return TaskUtil.waitForFetchers(page.fetchers).thenAsync(() => {
          resolve();
          return Task.newResult(true);
        });
      });
    });

    // The image is 20px x 10px and the root padding box is 140px x 90px:
    // cover scales by max(140/20, 90/10) = 9 => 180px x 90px.
    expect(getComputedStyle(canvas).backgroundSize).toBe("180px 90px");
  });

  it("resolves calc() background sizes before rounding round tiles", function () {
    canvas.style.backgroundImage = gradient;
    canvas.style.backgroundSize = "calc(50% - 10px) 30px";
    canvas.style.backgroundRepeat = "round no-repeat";
    CanvasBackground.positionCanvasBackground(page, clientLayout);

    const style = getComputedStyle(canvas);
    // 50% of 140px is 70px, minus 10px is 60px: round(140 / 60) = 2 tiles
    // of 70px, and the vertical axis is not repeated with round.
    expect(style.backgroundSize).toBe("70px 30px");
    expect(style.backgroundRepeat).toBe("repeat-x");
  });

  it("keeps the aspect ratio when rounding an auto background axis", async function () {
    canvas.style.backgroundImage = image;
    canvas.style.backgroundSize = "60px auto";
    canvas.style.backgroundRepeat = "round no-repeat";
    await new Promise((resolve) => {
      Task.start(() => {
        CanvasBackground.positionCanvasBackground(page, clientLayout);
        return TaskUtil.waitForFetchers(page.fetchers).thenAsync(() => {
          resolve();
          return Task.newResult(true);
        });
      });
    });

    // The 20px x 10px image has an auto height of 30px for a 60px width;
    // rounding the width to 70px rescales the auto height to 35px.
    expect(getComputedStyle(canvas).backgroundSize).toBe("70px 35px");
    expect(getComputedStyle(canvas).backgroundRepeat).toBe("repeat-x");
  });
});
