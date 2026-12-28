/** Copyright 2026 Vivliostyle Foundation. Licensed under AGPL-3.0. */
import * as Geometry from "../../../src/vivliostyle/geometry-util";

describe("geometry-util", () => {
  describe("clipShape", () => {
    const clip = (points, ...rect) =>
      Geometry.clipShape(
        new Geometry.Shape(points.map(([x, y]) => new Geometry.Point(x, y))),
        new Geometry.Rect(...rect),
      ).points.map(({ x, y }) => [x, y]);

    it("adds points at the edges of the rectangle", () => {
      const diamond = [
        [50, -20],
        [120, 50],
        [50, 120],
        [-20, 50],
      ];
      expect(clip(diamond, 0, 0, 100, 100)).toEqual([
        [70, 0],
        [100, 30],
        [100, 70],
        [70, 100],
        [30, 100],
        [0, 70],
        [0, 30],
        [30, 0],
      ]);
      expect(clip(diamond, -20, -20, 120, 120)).toEqual(diamond);
      expect(clip(diamond, 200, 0, 300, 100)).toEqual([]);
    });
  });

  describe("positionFloat", () => {
    const box = new Geometry.Rect(0, 0, 260, 260);
    // A left float, 60px wide and 40px tall
    const bands = [new Geometry.Band(0, 40, 60, 260)];
    const place = (y1, y2, side, tolerance, floatBands = bands) => {
      const float = new Geometry.Rect(20, y1, 80, y2);
      const placed = Geometry.positionFloat(
        box,
        floatBands,
        float,
        side,
        tolerance,
      );
      return [placed, float.x1, float.y1, float.x2, float.y2];
    };

    it("places a float beside the previous float", () => {
      expect(place(20, 60, "left", 0.5)).toEqual([true, 60, 20, 120, 60]);
      expect(place(39, 79, "left", 0.5)).toEqual([true, 60, 39, 120, 79]);
      expect(place(39.75, 79.75, "left")).toEqual([
        true,
        60,
        39.75,
        120,
        79.75,
      ]);
    });

    it("places a float with a height of 0 beside the previous float (Issue #2714)", () => {
      expect(place(0, 0, "left", 0.5)).toEqual([true, 60, 0, 120, 0]);
      expect(place(20, 20, "left", 0.5)).toEqual([true, 60, 20, 120, 20]);
      expect(place(40, 40, "left", 0.5)).toEqual([true, 0, 40, 60, 40]);
      // Not enough room beside it
      const wide = [new Geometry.Band(0, 40, 230, 260)];
      expect(place(0, 0, "left", 0.5, wide)).toEqual([true, 0, 40, 60, 40]);
    });

    it("places a float below the previous float if it starts just above its end (Issue #2719)", () => {
      expect(place(39.75, 79.75, "left", 0.5)).toEqual([true, 0, 40, 60, 80]);
      expect(place(39.75, 79.75, "right", 0.5)).toEqual([
        true,
        200,
        40,
        260,
        80,
      ]);
    });

    it("keeps the float in the box if it does not fit below the end of the previous float", () => {
      expect(place(39.75, 260, "left", 0.5)).toEqual([true, 0, 39.75, 60, 260]);
      expect(place(39.75, 260, "right", 0.5)).toEqual([
        true,
        200,
        39.75,
        260,
        260,
      ]);
      expect(place(39.75, 260.25, "left", 0.5)[0]).toBe(false);
    });

    it("respects a float with a height of 1px", () => {
      const thin = [new Geometry.Band(0, 1, 60, 260)];
      expect(place(0, 40, "left", 0.5, thin)).toEqual([true, 60, 0, 120, 40]);
    });
  });

  describe("addFloatToBands", () => {
    const box = new Geometry.Rect(0, 0, 300, 300);
    const add = (...floats) => {
      const bands = [];
      for (const [side, x1, y1, x2, y2] of floats) {
        const float = new Geometry.Rect(x1, y1, x2, y2);
        Geometry.addFloatToBands(box, bands, float, null, side);
      }
      return bands.map(({ y1, y2, x1, x2 }) => [y1, y2, x1, x2]);
    };

    it("narrows the area beside a float", () => {
      expect(add(["left", 0, 0, 100, 60], ["right", 250, 20, 300, 80])).toEqual(
        [
          [0, 20, 100, 300],
          [20, 60, 100, 250],
          [60, 80, 0, 250],
        ],
      );
    });

    it("keeps the area of a float when a later float is on top of it (Issue #2657)", () => {
      expect(add(["left", 0, 0, 100, 60], ["left", 0, 0, 50, 80])).toEqual([
        [0, 60, 100, 300],
        [60, 80, 50, 300],
      ]);
      expect(
        add(["right", 200, 0, 300, 60], ["right", 250, 0, 300, 80]),
      ).toEqual([
        [0, 60, 0, 200],
        [60, 80, 0, 250],
      ]);
    });
  });
});
