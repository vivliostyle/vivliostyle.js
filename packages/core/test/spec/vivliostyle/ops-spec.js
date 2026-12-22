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
import * as Ops from "../../../src/vivliostyle/ops";

describe("ops", function () {
  describe("counters at the document start (Issue #2425)", function () {
    // Offsets: html 0, body 5, h1 6. The snapshot of html includes html::before.
    const snapshots = [
      { offset: 0, counters: { foo: [11] } },
      { offset: 5, counters: { foo: [20] } },
      { offset: 6, counters: { foo: [21] } },
    ];

    function createInstance() {
      const instance = Object.create(Ops.StyleInstance.prototype);
      instance.styler = {
        initialCounters: { foo: [0] },
        cascade: { rootCounters: { foo: [10] } },
        getCountersBeforeOffset: (offset) =>
          (snapshots.filter((s) => s.offset < offset).at(-1) ?? null)
            ?.counters ?? { foo: [0] },
      };
      return instance;
    }

    it("takes the changes of the root element as before the first page", function () {
      const instance = createInstance();
      const documentStart = {
        pageStartOffset: 0,
        isDocumentStart: true,
        startingElementOffsets: new Set([0, 5, 6]),
      };
      expect(instance["getCountersBeforePageStart"](documentStart, 6)).toEqual({
        foo: [10],
      });
      expect(
        instance["getCountersBeforePageStart"](
          {
            pageStartOffset: 6,
            isDocumentStart: false,
            startingElementOffsets: new Set([6]),
          },
          6,
        ),
      ).toEqual({ foo: [20] });
    });

    it("takes the resets as at the page start except those of the root element", function () {
      const instance = createInstance();
      const resets = {
        root: { key: "a#root", offset: -1 },
        rootBefore: { key: "a#0", offset: 0 },
        body: { key: "a#5", offset: 5 },
        previous: { key: "b#9", offset: -1 },
      };
      const atPageStart = (pageStartElements) => {
        const result = instance["getPageStartCounterResets"](
          resets,
          pageStartElements,
        );
        return Object.keys(result).filter((name) => result[name].atPageStart);
      };
      expect(
        atPageStart({
          pageStartOffset: 0,
          isDocumentStart: true,
          startingElementOffsets: new Set([0, 5, 6]),
        }),
      ).toEqual(["rootBefore", "body"]);
      // A blank page, which no element starts
      expect(atPageStart(null)).toEqual([]);
    });
  });
});
