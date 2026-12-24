/** Copyright 2026 Vivliostyle Foundation. Licensed under AGPL-3.0. */
import * as Geometry from "../../../src/vivliostyle/geometry-util";

describe("geometry-util", () => {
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
});
