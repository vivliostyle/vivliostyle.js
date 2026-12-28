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

import * as adapt_task from "../../../src/vivliostyle/task";
import { AdaptiveViewer } from "../../../src/vivliostyle/adaptive-viewer";

describe("adaptive-viewer", function () {
  describe("AdaptiveViewer#sendCommand", function () {
    var element;

    beforeEach(function () {
      element = document.createElement("div");
      document.body.appendChild(element);
    });

    afterEach(function () {
      element.remove();
    });

    it("lets the loading of a document replace the waiting command", function (done) {
      var commands = [];
      var accepted = [];
      var viewer = new AdaptiveViewer(window, element, "test", function (msg) {
        if (msg.t === "done" && commands.length === 2) {
          expect(accepted).toEqual([true, false, true, true, false]);
          expect(commands).toEqual(["a.html", "c.html"]);
          done();
        }
      });
      viewer.actions = {
        loadXML: function (command) {
          commands.push(command.url);
          if (command.url === "a.html") {
            // The commands sent while a document is being loaded have to wait.
            accepted = [
              { a: "moveTo", epage: 1 },
              { a: "moveTo", epage: 2 },
              { a: "loadXML", url: "b.html" },
              { a: "loadXML", url: "c.html" },
              { a: "moveTo", epage: 3 },
            ].map(viewer.sendCommand);
          }
          return adapt_task.newResult(true);
        },
        moveTo: function (command) {
          commands.push("page " + command.epage);
          return adapt_task.newResult(true);
        },
      };
      viewer.initEmbed({ a: "loadXML", url: "a.html" });
    });
  });
});
