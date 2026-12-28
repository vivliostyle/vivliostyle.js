/**
 * Copyright 2017 Daishinsha Inc.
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

import * as adapt_base from "../../../src/vivliostyle/base";
import * as adapt_epub from "../../../src/vivliostyle/epub";
import * as adapt_viewer from "../../../src/vivliostyle/adaptive-viewer";
import * as adapt_task from "../../../src/vivliostyle/task";
import * as adapt_taskutil from "../../../src/vivliostyle/task-util";
import * as adapt_vtree from "../../../src/vivliostyle/vtree";
import * as adapt_xmldoc from "../../../src/vivliostyle/xml-doc";
import * as vivliostyle_plugin from "../../../src/vivliostyle/plugin";

describe("epub", function () {
  describe("AdaptiveViewer page sizes", function () {
    it("removes stale page sizes after pagination shrinks", function () {
      var viewer = Object.create(adapt_viewer.AdaptiveViewer.prototype);
      viewer.pageSizes = [
        { width: 100, height: 100 },
        { width: 120, height: 110 },
        { width: 1000, height: 1000 },
      ];
      viewer.pageRuleStyleElement = document.createElement("style");
      viewer.pageRuleStyleElement.textContent = "stale";
      viewer.pageSheetSizeAlreadySet = true;
      viewer.pixelRatio = 1;

      viewer.printPageSizes = new Map(
        Object.entries(viewer.pageSizes).map(([k, v]) => [Number(k), v]),
      );
      viewer.truncatePageSizes(2);

      expect(viewer.pageSizes).toEqual([
        { width: 100, height: 100 },
        { width: 120, height: 110 },
      ]);
      expect(viewer.pageRuleStyleElement.textContent).toContain(
        "size: 90pt 83pt",
      );
      expect(viewer.pageRuleStyleElement.textContent).not.toContain("750pt");
    });

    it("keeps a live sparse page-size slot created by startPage", function () {
      var viewer = Object.create(adapt_viewer.AdaptiveViewer.prototype);
      viewer.pageSizes = [];
      viewer.pageSizes[4] = { width: 120, height: 110 };
      viewer.pageSizes[5] = { width: 1000, height: 1000 };
      viewer.pageRuleStyleElement = document.createElement("style");
      viewer.pageRuleStyleElement.textContent = "stale";
      viewer.pageSheetSizeAlreadySet = true;
      viewer.pixelRatio = 1;

      viewer.printPageSizes = new Map(
        Object.entries(viewer.pageSizes).map(([k, v]) => [Number(k), v]),
      );
      viewer.truncatePageSizes(5);

      expect(viewer.pageSizes.length).toBe(5);
      expect(viewer.pageSizes[4]).toEqual({ width: 120, height: 110 });
      expect(viewer.pageRuleStyleElement.textContent).toContain(
        "size: 90pt 83pt",
      );
      expect(viewer.pageRuleStyleElement.textContent).not.toContain("750pt");
    });

    it("refreshes page rules after a same-length page-size rebuild", function () {
      var viewer = Object.create(adapt_viewer.AdaptiveViewer.prototype);
      viewer.pageSizes = [
        { width: 100, height: 100 },
        { width: 100, height: 100 },
      ];
      viewer.pageRuleStyleElement = document.createElement("style");
      viewer.pageRuleStyleElement.textContent =
        "@page {size: 750pt 750pt; margin: 0;}";
      viewer.pageSheetSizeAlreadySet = true;
      viewer.pixelRatio = 1;

      viewer.printPageSizes = new Map(
        Object.entries(viewer.pageSizes).map(([k, v]) => [Number(k), v]),
      );
      viewer.truncatePageSizes(2);

      expect(viewer.pageSizes.length).toBe(2);
      expect(viewer.pageRuleStyleElement.textContent).toContain(
        "size: 75pt 75pt",
      );
      expect(viewer.pageRuleStyleElement.textContent).not.toContain("750pt");
    });
  });

  describe("print page rules (Issue #1474, #1993)", function () {
    it("names each page by its printed size and orientation", function () {
      expect(
        adapt_viewer.getPrintPageName({
          width: 559.37,
          height: 793.701,
          orientation: "upright",
        }),
      ).toBe("vivliostyle-page-420x596");
      expect(
        adapt_viewer.getPrintPageName({
          width: 793.701,
          height: 559.37,
          orientation: "rotate-left",
        }),
      ).toBe("vivliostyle-page-596x420-rotate-left");
    });

    it("creates a named page rule for each page size and orientation", function () {
      var rules = adapt_viewer
        .createPrintPageRules(
          [
            { width: 400, height: 600, orientation: "upright" },
            { width: 600, height: 400, orientation: "upright" },
            { width: 600, height: 400, orientation: "upright" },
            { width: 600, height: 400, orientation: "rotate-right" },
            { width: 200, height: 300, orientation: "upright" },
          ],
          1,
          true,
        )
        .split("\n");
      expect(rules).toEqual([
        "@page {size: 300pt 450pt; margin: 0 -2pt -2pt 0;}",
        "@page vivliostyle-page-300x450 {size: 300pt 450pt; margin: 0 -2pt -2pt 0;}",
        "@page vivliostyle-page-450x300 {size: 450pt 300pt; margin: 0 -2pt -2pt 0;}",
        "@page vivliostyle-page-450x300-rotate-right {size: 450pt 300pt; margin: 0 -2pt -2pt 0; page-orientation: rotate-right;}",
        "@page vivliostyle-page-150x225 {size: 150pt 225pt; margin: 0 -2pt -2pt 0;}",
      ]);
    });

    it("makes the default page rule portrait for mixed orientations", function () {
      var rules = adapt_viewer
        .createPrintPageRules(
          [
            { width: 800, height: 400, orientation: "upright" },
            { width: 400, height: 600, orientation: "upright" },
          ],
          1,
          true,
        )
        .split("\n");
      expect(rules[0]).toBe(
        "@page {size: 300pt 600pt; margin: 0 -2pt -2pt 0;}",
      );
    });

    it("uses the largest width and height without named page support", function () {
      expect(
        adapt_viewer.createPrintPageRules(
          [
            { width: 400, height: 600, orientation: "upright" },
            { width: 600, height: 400, orientation: "rotate-left" },
          ],
          1,
          false,
        ),
      ).toBe("@page {size: 450pt 450pt; margin: 0 -2pt -2pt 0;}");
    });

    it("scales the negative page margins with the pixel ratio", function () {
      expect(
        adapt_viewer
          .createPrintPageRules(
            [{ width: 400, height: 600, orientation: "upright" }],
            2,
            true,
          )
          .split("\n"),
      ).toEqual([
        "@page {size: 300pt 450pt; margin: 0 -302pt -452pt 0;}",
        "@page vivliostyle-page-300x450 {size: 300pt 450pt; margin: 0 -302pt -452pt 0;}",
      ]);
    });

    it("regenerates page rules only when a page adds a page name or size", function () {
      var viewer = Object.create(adapt_viewer.AdaptiveViewer.prototype);
      viewer.pageSizes = [];
      viewer.printPageSizes = new Map();
      viewer.pageRuleStyleElement = document.createElement("style");
      viewer.pageSheetSizeAlreadySet = false;
      viewer.pixelRatio = 1;
      var left = document.createElement("div");
      left.setAttribute("data-vivliostyle-page-orientation", "rotate-left");
      var right = document.createElement("div");
      right.setAttribute("data-vivliostyle-page-orientation", "rotate-right");
      // Rendered page containers are in the document
      var root = document.createElement("div");
      document.body.appendChild(root);
      root.append(left, right);

      for (var i = 0; i < 6; i++) {
        viewer.setPageSize(
          { width: 600, height: 400 },
          {},
          0,
          i + 1,
          i % 2 ? right : left,
        );
      }
      var rules = viewer.pageRuleStyleElement.textContent;
      expect(rules).toContain("-rotate-left");
      expect(rules).toContain("-rotate-right");

      // A page with a page name and size already covered keeps the rules.
      viewer.pageRuleStyleElement.textContent = "unchanged";
      viewer.setPageSize({ width: 600, height: 400 }, {}, 0, 7, left);
      expect(viewer.pageRuleStyleElement.textContent).toBe("unchanged");

      // A new portrait page changes the unnamed @page rule.
      viewer.setPageSize({ width: 400, height: 600 }, {}, 0, 8);
      expect(viewer.pageRuleStyleElement.textContent).toContain(
        "@page {size: 300pt 450pt;",
      );
      root.remove();
    });

    it("keeps the rules of pages whose page numbers overlap", function () {
      // Concatenated documents can both start at page 1 (startPage), so
      // their pages are reported with the same page index.
      var viewer = Object.create(adapt_viewer.AdaptiveViewer.prototype);
      viewer.pageSizes = [];
      viewer.printPageSizes = new Map();
      viewer.pageRuleStyleElement = document.createElement("style");
      viewer.pageSheetSizeAlreadySet = false;
      viewer.pixelRatio = 1;
      var root = document.createElement("div");
      document.body.appendChild(root);
      var first = document.createElement("div");
      var second = document.createElement("div");
      root.append(first, second);
      try {
        viewer.setPageSize({ width: 400, height: 600 }, {}, 0, 0, first);
        viewer.setPageSize({ width: 600, height: 400 }, {}, 1, 0, second);
        viewer.truncatePageSizes(1);

        var rules = viewer.pageRuleStyleElement.textContent;
        expect(rules).toContain("@page {size: 300pt 450pt;");
        if (CSS.supports("page", "auto")) {
          expect(rules).toContain("vivliostyle-page-300x450 ");
          expect(rules).toContain("vivliostyle-page-450x300 ");
        }

        // A page removed from the document no longer counts.
        second.remove();
        viewer.truncatePageSizes(1);
        expect(viewer.pageRuleStyleElement.textContent).not.toContain(
          "450x300",
        );
      } finally {
        root.remove();
      }
    });

    it("gives the page container the page name and keeps its orientation", function () {
      var viewer = Object.create(adapt_viewer.AdaptiveViewer.prototype);
      viewer.pageSizes = [];
      viewer.printPageSizes = new Map();
      viewer.pageRuleStyleElement = document.createElement("style");
      viewer.pageSheetSizeAlreadySet = false;
      viewer.pixelRatio = 1;
      var container = document.createElement("div");
      container.setAttribute(
        "data-vivliostyle-page-orientation",
        "rotate-left",
      );
      document.body.appendChild(container);

      viewer.setPageSize({ width: 600, height: 400 }, {}, 0, 1, container);

      expect(viewer.pageSizes[1]).toEqual({
        width: 600,
        height: 400,
        orientation: "rotate-left",
      });
      expect(container.style.getPropertyValue("page")).toBe(
        CSS.supports("page", "auto")
          ? "vivliostyle-page-450x300-rotate-left"
          : "",
      );
      expect(viewer.pageRuleStyleElement.textContent).toContain(
        "size: 450pt 300pt",
      );
      container.remove();
    });
  });

  describe("EPUBDocStore", function () {
    describe("loadPubDoc", function () {
      it("skips HEAD and treats data: URLs as a Web Publication primary entry", function (done) {
        var store = new adapt_epub.EPUBDocStore();
        var opf = {};
        spyOn(store, "loadWebPub").and.callFake(function () {
          return adapt_task.newResult(opf);
        });

        adapt_task.start(function () {
          store.loadPubDoc("data:text/html,").then(function (result) {
            expect(store.loadWebPub).toHaveBeenCalledWith("data:text/html,");
            expect(result).toBe(opf);
            done();
          });
          return adapt_task.newResult(true);
        });
      });

      it("skips HEAD and treats .svg URLs as a Web Publication primary entry", function (done) {
        var store = new adapt_epub.EPUBDocStore();
        var url =
          "https://raw.githack.com/web-platform-tests/wpt/master/svg/styling/css-var-on-length-attributes-02.svg";
        var opf = {};
        spyOn(store, "loadWebPub").and.callFake(function () {
          return adapt_task.newResult(opf);
        });

        adapt_task.start(function () {
          store.loadPubDoc(url).then(function (result) {
            expect(store.loadWebPub).toHaveBeenCalledWith(url);
            expect(result).toBe(opf);
            done();
          });
          return adapt_task.newResult(true);
        });
      });

      it("skips HEAD and treats blob: URLs as a Web Publication primary entry", function (done) {
        var store = new adapt_epub.EPUBDocStore();
        var url =
          "blob:http://localhost:3000/12345678-1234-1234-1234-123456789abc";
        var opf = {};
        spyOn(store, "loadWebPub").and.callFake(function () {
          return adapt_task.newResult(opf);
        });

        adapt_task.start(function () {
          store.loadPubDoc(url).then(function (result) {
            expect(store.loadWebPub).toHaveBeenCalledWith(url);
            expect(result).toBe(opf);
            done();
          });
          return adapt_task.newResult(true);
        });
      });
    });
  });

  describe("OPSDocStore publication style sheets", function () {
    var pubCss = "data:text/css,.pub%7Bcolor:red%7D";
    var docCss = "data:text/css,.doc%7Bcolor:blue%7D";
    var docUrl = "https://example.com/book/chapter1.html";

    function parseDoc(head) {
      return new DOMParser().parseFromString(
        "<html xmlns='http://www.w3.org/1999/xhtml'><head>" +
          head +
          "</head><body></body></html>",
        "application/xhtml+xml",
      );
    }

    // The style key is the concatenation of the URLs (and texts) of the style
    // sources in cascade order.
    function styleKeyFor(store, url) {
      var style = store.styleByDocURL[url];
      return Object.keys(store.styleByKey).find(function (key) {
        return store.styleByKey[key] === style;
      });
    }

    it("inserts publication style sheets after the document's author style sheets and before the viewer's author style sheets", function (done) {
      var viewerCss = "data:text/css,.viewer%7Bcolor:green%7D";
      var store = new adapt_epub.EPUBDocStore([{ url: viewerCss }]);
      var doc = parseDoc("<link rel='stylesheet' href='" + docCss + "'/>");

      adapt_task.start(function () {
        store
          .setPublicationStyleSheets([{ url: pubCss }], [docUrl + "#frag"])
          .then(function () {
            store.addDocument(docUrl, doc).then(function () {
              var key = styleKeyFor(store, docUrl);
              expect(key.indexOf(docCss)).toBeGreaterThan(-1);
              expect(key.indexOf(pubCss)).toBeGreaterThan(key.indexOf(docCss));
              expect(key.indexOf(viewerCss)).toBeGreaterThan(
                key.indexOf(pubCss),
              );
              done();
            });
          });
        return adapt_task.newResult(true);
      });
    });

    it("keeps the document's own link to a publication style sheet instead of applying it again", function (done) {
      var store = new adapt_epub.EPUBDocStore();
      var doc = parseDoc(
        "<link rel='stylesheet' href='" +
          pubCss +
          "'/><link rel='stylesheet' href='" +
          docCss +
          "'/>",
      );

      adapt_task.start(function () {
        store
          .setPublicationStyleSheets([{ url: pubCss }], [docUrl])
          .then(function () {
            store.addDocument(docUrl, doc).then(function () {
              var key = styleKeyFor(store, docUrl);
              expect(key.split(pubCss).length).toBe(2);
              expect(key.indexOf(pubCss)).toBeLessThan(key.indexOf(docCss));
              done();
            });
          });
        return adapt_task.newResult(true);
      });
    });

    it("shares the cached style between documents with the same style sources", function (done) {
      var store = new adapt_epub.EPUBDocStore();
      var docUrl2 = "https://example.com/book/chapter2.html";

      adapt_task.start(function () {
        store
          .setPublicationStyleSheets([{ url: pubCss }], [docUrl, docUrl2])
          .then(function () {
            store.addDocument(docUrl, parseDoc("")).then(function () {
              store.addDocument(docUrl2, parseDoc("")).then(function () {
                expect(store.styleByDocURL[docUrl2]).toBe(
                  store.styleByDocURL[docUrl],
                );
                expect(styleKeyFor(store, docUrl2)).toContain(pubCss);
                done();
              });
            });
          });
        return adapt_task.newResult(true);
      });
    });

    it("does not apply a publication style sheet that the document links for a specific media", function (done) {
      var store = new adapt_epub.EPUBDocStore();
      var doc = parseDoc(
        "<link rel='stylesheet' media='screen' href='" + pubCss + "'/>",
      );

      adapt_task.start(function () {
        store
          .setPublicationStyleSheets([{ url: pubCss }], [docUrl])
          .then(function () {
            store.addDocument(docUrl, doc).then(function () {
              var key = styleKeyFor(store, docUrl);
              expect(key.split(pubCss).length).toBe(2);
              done();
            });
          });
        return adapt_task.newResult(true);
      });
    });

    it("does not apply a publication style sheet that the document links as an alternate style sheet", function (done) {
      var store = new adapt_epub.EPUBDocStore();
      var doc = parseDoc(
        "<link rel='alternate stylesheet' title='Alt' href='" + pubCss + "'/>",
      );

      adapt_task.start(function () {
        store
          .setPublicationStyleSheets([{ url: pubCss }], [docUrl])
          .then(function () {
            store.addDocument(docUrl, doc).then(function () {
              expect(styleKeyFor(store, docUrl)).not.toContain(pubCss);
              done();
            });
          });
        return adapt_task.newResult(true);
      });
    });

    it("recognizes link types of the document case-insensitively", function (done) {
      var store = new adapt_epub.EPUBDocStore();
      var doc = parseDoc(
        "<link rel='StyleSheet' media='screen' href='" +
          pubCss +
          "'/><link rel=' Alternate StyleSheet ' title='Alt' href='" +
          docCss +
          "'/>",
      );

      adapt_task.start(function () {
        store
          .setPublicationStyleSheets(
            [{ url: pubCss }, { url: docCss }],
            [docUrl],
          )
          .then(function () {
            store.addDocument(docUrl, doc).then(function () {
              var key = styleKeyFor(store, docUrl);
              // The document's own screen-only link is used, and the
              // publication style sheets are not applied again.
              expect(key.split(pubCss).length).toBe(2);
              expect(key).toContain("^screen^");
              expect(key).not.toContain(docCss);
              done();
            });
          });
        return adapt_task.newResult(true);
      });
    });

    it("does not share the cached style between documents linking a style sheet for different media", function (done) {
      var store = new adapt_epub.EPUBDocStore();
      var docUrl2 = "https://example.com/book/chapter2.html";

      adapt_task.start(function () {
        store
          .setPublicationStyleSheets([{ url: pubCss }], [docUrl, docUrl2])
          .then(function () {
            store
              .addDocument(
                docUrl,
                parseDoc(
                  "<link rel='stylesheet' media='screen' href='" +
                    pubCss +
                    "'/>",
                ),
              )
              .then(function () {
                store.addDocument(docUrl2, parseDoc("")).then(function () {
                  expect(store.styleByDocURL[docUrl2]).not.toBe(
                    store.styleByDocURL[docUrl],
                  );
                  done();
                });
              });
          });
        return adapt_task.newResult(true);
      });
    });

    function parseRedirectedDocument(store, requestedURL, loadedURL) {
      return store.parseOPSResource({
        status: 200,
        statusText: "",
        url: loadedURL,
        requestedURL: requestedURL,
        contentType: null,
        responseText: null,
        responseXML: parseDoc(""),
        responseBlob: null,
      });
    }

    it("applies publication style sheets to a redirected reading order document", function (done) {
      var store = new adapt_epub.EPUBDocStore();
      var loadedUrl = "https://example.com/book/chapter1";

      adapt_task.start(function () {
        store
          .setPublicationStyleSheets([{ url: pubCss }], [docUrl])
          .then(function () {
            parseRedirectedDocument(store, docUrl, loadedUrl).then(function () {
              expect(styleKeyFor(store, loadedUrl)).toContain(pubCss);
              done();
            });
          });
        return adapt_task.newResult(true);
      });
    });

    it("recomputes the style of a redirected document loaded before the publication style sheets are set", function (done) {
      var store = new adapt_epub.EPUBDocStore();
      var loadedUrl = "https://example.com/book/chapter1";

      adapt_task.start(function () {
        parseRedirectedDocument(store, docUrl, loadedUrl).then(function () {
          expect(styleKeyFor(store, loadedUrl)).not.toContain(pubCss);
          store
            .setPublicationStyleSheets([{ url: pubCss }], [docUrl])
            .then(function () {
              expect(styleKeyFor(store, loadedUrl)).toContain(pubCss);
              done();
            });
        });
        return adapt_task.newResult(true);
      });
    });

    it("does not apply publication style sheets to other documents", function (done) {
      var store = new adapt_epub.EPUBDocStore();
      var otherUrl = "https://example.com/book/other.html";

      adapt_task.start(function () {
        store
          .setPublicationStyleSheets([{ url: pubCss }], [docUrl])
          .then(function () {
            store.addDocument(otherUrl, parseDoc("")).then(function () {
              expect(styleKeyFor(store, otherUrl)).not.toContain(pubCss);
              done();
            });
          });
        return adapt_task.newResult(true);
      });
    });

    it("recomputes the style of a document loaded before the publication style sheets are set", function (done) {
      var store = new adapt_epub.EPUBDocStore();

      adapt_task.start(function () {
        store.addDocument(docUrl, parseDoc("")).then(function () {
          expect(styleKeyFor(store, docUrl)).not.toContain(pubCss);
          store
            .setPublicationStyleSheets([{ url: pubCss }], [docUrl])
            .then(function () {
              expect(styleKeyFor(store, docUrl)).toContain(pubCss);
              done();
            });
        });
        return adapt_task.newResult(true);
      });
    });
  });

  describe("OPFDoc", function () {
    describe("fromWebPubManifest", function () {
      it("creates a primary entry for data: URL documents", function (done) {
        var store = new adapt_epub.EPUBDocStore();
        var doc = new DOMParser().parseFromString(
          "<html xmlns='http://www.w3.org/1999/xhtml'><head><title>Blank</title></head><body></body></html>",
          "text/html",
        );

        adapt_task.start(function () {
          adapt_epub.OPFDoc.fromWebPubManifest(
            store,
            "data:text/html,",
            {},
            doc,
          ).then(function (opf) {
            expect(opf.items.length).toBe(1);
            expect(opf.spine.length).toBe(1);
            expect(opf.items[0].src).toBe("data:text/html,");
            done();
          });
          return adapt_task.newResult(true);
        });
      });

      it("creates a primary entry when the publication URL is the root document", function (done) {
        var store = new adapt_epub.EPUBDocStore();
        var doc = new DOMParser().parseFromString(
          "<html xmlns='http://www.w3.org/1999/xhtml'><head><title>Root</title></head><body></body></html>",
          "text/html",
        );

        adapt_task.start(function () {
          adapt_epub.OPFDoc.fromWebPubManifest(
            store,
            "https://example.com/webpub/",
            {},
            doc,
          ).then(function (opf) {
            expect(opf.items.length).toBe(1);
            expect(opf.spine.length).toBe(1);
            expect(opf.items[0].src).toBe("https://example.com/webpub/");
            done();
          });
          return adapt_task.newResult(true);
        });
      });

      it("resolves TOC links against the base URL of a redirected primary entry", function (done) {
        var store = new adapt_epub.EPUBDocStore();
        var doc = new DOMParser().parseFromString(
          "<html><head><base href='chapters/'></head><body>" +
            "<nav role='doc-toc'><ol><li><a href='chapter1.html'>1</a></li>" +
            "<li><a href='#top'>top</a></li>" +
            "<li><a href='../index.html#top'>top</a></li></ol></nav></body></html>",
          "text/html",
        );
        // The requested /start was redirected to /book/index.html.
        new adapt_xmldoc.XMLDocHolder(
          null,
          "https://example.com/book/index.html",
          doc,
        );

        adapt_task.start(function () {
          adapt_epub.OPFDoc.fromWebPubManifest(
            store,
            "https://example.com/start",
            {},
            doc,
          ).then(function (opf) {
            expect(opf.spine.map((item) => item.src)).toEqual([
              "https://example.com/start",
              "https://example.com/book/chapters/chapter1.html",
            ]);
            done();
          });
          return adapt_task.newResult(true);
        });
      });

      it("applies resources with rel stylesheet to the reading order documents", function (done) {
        var store = new adapt_epub.EPUBDocStore();
        spyOn(store, "setPublicationStyleSheets").and.callThrough();
        var manifest = {
          readingOrder: ["chapter1.html", { url: "chapter2.html" }],
          resources: [
            { url: "css/a.css", rel: "stylesheet" },
            { url: "css/a.css", rel: "stylesheet" },
            { url: "css/b", rel: ["Stylesheet"], encodingFormat: "text/css" },
            { href: "css/c.css", rel: "stylesheet", type: "text/css" },
            { url: "css/alt.css", rel: ["stylesheet", "alternate"] },
            {
              url: "css/not-css.css",
              rel: "stylesheet",
              encodingFormat: "text/plain",
            },
            { url: "css/listed.css", encodingFormat: "text/css" },
            "css/listed2.css",
            { url: "toc.html", rel: "contents" },
          ],
        };

        adapt_task.start(function () {
          adapt_epub.OPFDoc.fromWebPubManifest(
            store,
            "https://example.com/book/publication.json",
            manifest,
            undefined,
            "https://example.com/book/publication.json",
          ).then(function (opf) {
            expect(store.setPublicationStyleSheets).toHaveBeenCalledWith(
              [
                { url: "https://example.com/book/css/a.css" },
                { url: "https://example.com/book/css/b" },
                { url: "https://example.com/book/css/c.css" },
              ],
              [
                "https://example.com/book/chapter1.html",
                "https://example.com/book/chapter2.html",
              ],
            );
            expect(
              opf.spine.map(function (item) {
                return item.src;
              }),
            ).toEqual([
              "https://example.com/book/chapter1.html",
              "https://example.com/book/chapter2.html",
            ]);
            expect(opf.toc.src).toBe("https://example.com/book/toc.html");
            done();
          });
          return adapt_task.newResult(true);
        });
      });

      it("does not set publication style sheets without rel stylesheet resources", function (done) {
        var store = new adapt_epub.EPUBDocStore();
        spyOn(store, "setPublicationStyleSheets").and.callThrough();

        adapt_task.start(function () {
          adapt_epub.OPFDoc.fromWebPubManifest(
            store,
            "https://example.com/book/publication.json",
            {
              readingOrder: ["chapter1.html"],
              resources: [{ url: "css/a.css", encodingFormat: "text/css" }],
            },
            undefined,
            "https://example.com/book/publication.json",
          ).then(function () {
            expect(store.setPublicationStyleSheets).not.toHaveBeenCalled();
            done();
          });
          return adapt_task.newResult(true);
        });
      });

      ["%23", "%3F", "%3A"].forEach(function (encodedCharacter) {
        it(
          "preserves " + encodedCharacter + " in the primary entry filename",
          function (done) {
            var store = new adapt_epub.EPUBDocStore();
            var doc = new DOMParser().parseFromString(
              "<html xmlns='http://www.w3.org/1999/xhtml'><head><title>Reserved character</title></head><body></body></html>",
              "text/html",
            );
            var url =
              "https://example.com/book/file" + encodedCharacter + "name.html";

            adapt_task.start(function () {
              adapt_epub.OPFDoc.fromWebPubManifest(store, url, {}, doc).then(
                function (opf) {
                  expect(opf.spine.length).toBe(1);
                  expect(opf.spine[0].src).toBe(url);
                  done();
                },
              );
              return adapt_task.newResult(true);
            });
          },
        );
      });
    });

    describe("OPFDocumentURLTransformer", function () {
      var opfDoc = adapt_epub.OPFDoc.fromChapters(null, "", [
        { url: "http://example.com:8000/foo/bar1.html", index: 0 },
        { url: "http://example.com:8000/foo/bar2.html", index: 1 },
      ]).get();
      var transformer = opfDoc.createDocumentURLTransformer();

      var firstURL = opfDoc.items[0].src;
      var secondURL = opfDoc.items[1].src;
      var viewportElements = [];

      // Show the document in a viewport element, as a viewer does.
      function display(opfDoc) {
        var element = document.createElement("div");
        document.body.appendChild(element);
        viewportElements.push(element);
        opfDoc.setViewportElement(element);
        return element;
      }

      function createOPFDoc() {
        return adapt_epub.OPFDoc.fromChapters(
          null,
          "",
          Array.from(arguments, (url, index) => ({ url, index })),
        ).get();
      }

      beforeEach(function () {
        opfDoc.viewIds.clear();
        opfDoc.viewportElement = null;
        transformer = opfDoc.createDocumentURLTransformer();
      });

      afterEach(function () {
        for (const element of viewportElements.splice(0)) {
          element.remove();
        }
        adapt_epub.OPFDoc.displayed.clear();
      });

      describe("transformFragment", function () {
        it("numbers the documents in the reading order", function () {
          expect(transformer.transformFragment("a", secondURL)).toBe(
            "viv-id-2-a",
          );
          expect(transformer.transformFragment("a", firstURL)).toBe(
            "viv-id-1-a",
          );
          expect(transformer.transformFragment("", firstURL)).toBe("viv-id-1");
          // A document that is not in the spine
          expect(
            transformer.transformFragment("a", "http://base.org/baz.html"),
          ).toBe("viv-id-3-a");
        });

        it("does not use the numbers of another viewer", function () {
          display(opfDoc);
          transformer.transformFragment("", firstURL);
          var opfDoc2 = createOPFDoc(secondURL, "http://base.org/baz.html");
          expect(
            opfDoc2.items.map((item) =>
              opfDoc2.documentURLTransformer.transformFragment("a", item.src),
            ),
          ).toEqual(["viv-id-3-a", "viv-id-4-a"]);
        });

        it("canonicalizes a redirected loaded document URL to the spine source URL", function () {
          var store = {
            get: function (url) {
              return url === "http://example.com:8000/foo/bar1.html"
                ? { url: "http://example.com:8000/foo/bar1" }
                : null;
            },
          };
          var redirectedOpfDoc = adapt_epub.OPFDoc.fromChapters(store, "", [
            { url: "http://example.com:8000/foo/bar1.html", index: 0 },
          ]).get();
          var redirectedTransformer =
            redirectedOpfDoc.createDocumentURLTransformer();

          var redirectedBaseURL = "http://example.com:8000/foo/bar1";
          expect(
            redirectedTransformer.transformFragment("a", redirectedBaseURL),
          ).toBe("viv-id-1-a");
        });
      });

      describe("transformId / transformHref / restoreURL", function () {
        it("keeps an id only in the first document that uses it", function () {
          var transformedA = transformer.transformFragment("a", firstURL);
          var transformedB = transformer.transformFragment("b", secondURL);

          expect(transformer.transformId("a", secondURL)).toBe("a");
          expect(transformer.transformId("a", firstURL)).toBe(transformedA);
          expect(transformer.transformHref("#a", secondURL)).toBe("#a");
          expect(transformer.transformHref("#a", firstURL)).toBe(
            "#" + transformedA,
          );

          // A reference can come before the element.
          expect(transformer.transformHref("#b", firstURL)).toBe("#b");
          expect(transformer.transformId("b", secondURL)).toBe(transformedB);
          expect(transformer.transformId("b", firstURL)).toBe("b");
        });

        it("resolves a reference to another document", function () {
          var url = firstURL + "#a";
          expect(transformer.transformHref(url, secondURL)).toBe("#a");
          expect(transformer.transformId("a", firstURL)).toBe("a");
          expect(transformer.transformId("a", secondURL)).toBe(
            transformer.transformFragment("a", secondURL),
          );
        });

        it("restores the document from the id or the URL", function () {
          expect(transformer.transformHref("#a", secondURL)).toBe("#a");
          expect(transformer.restoreURL("#a")).toEqual([secondURL, "a"]);
          expect(
            transformer.restoreURL(transformer.transformHref("#a", firstURL)),
          ).toEqual([firstURL, "a"]);
          ["\u7b2c1\u7ae0", "p%41", "a b"].forEach(function (id) {
            var hash = "#" + encodeURIComponent(id);
            var href = transformer.transformHref(hash, firstURL);
            expect(transformer.restoreURL(href)).toEqual([firstURL, id]);
            // The ids in getTOC() are encoded.
            expect(transformer.restoreURL(hash)).toEqual([firstURL, id]);
          });
        });

        it("transforms a URL without a fragment", function () {
          expect(transformer.transformHref(secondURL, firstURL)).toBe(
            "#viv-id-2",
          );
          expect(transformer.restoreURL("#viv-id-2")).toEqual([secondURL, ""]);
        });

        it("returns an empty array for an unknown id", function () {
          expect(transformer.restoreURL("#unknown")).toEqual([]);
          expect(transformer.restoreURL("#viv-id-9-a")).toEqual([]);
        });

        it("transforms an id that looks like a transformed id", function () {
          expect(transformer.transformId("viv-id-2", firstURL)).toBe(
            "viv-id-1-viv-id-2",
          );
          expect(transformer.restoreURL("#viv-id-1-viv-id-2")).toEqual([
            firstURL,
            "viv-id-2",
          ]);
        });

        it("transforms the ids used by another viewer", function () {
          display(opfDoc);
          expect(transformer.transformId("a", firstURL)).toBe("a");

          // The same document in another viewer
          var opfDoc2 = createOPFDoc(firstURL);
          var transformer2 = opfDoc2.documentURLTransformer;
          display(opfDoc2);
          expect(transformer2.transformId("a", firstURL)).toBe("viv-id-3-a");
          expect(transformer2.transformId("b", firstURL)).toBe("b");
          expect(transformer.transformId("b", firstURL)).toBe("viv-id-1-b");
          expect(transformer2.restoreURL("#viv-id-3-a")).toEqual([
            firstURL,
            "a",
          ]);
        });

        it("releases the ids when a viewer is removed or shows another document", function () {
          var element = display(opfDoc);
          ["a", "b"].forEach((id) => transformer.transformId(id, firstURL));
          var opfDoc2 = createOPFDoc(firstURL);
          var transformer2 = opfDoc2.documentURLTransformer;
          display(opfDoc2);
          expect(transformer2.transformId("a", firstURL)).toBe("viv-id-3-a");

          var opfDoc3 = createOPFDoc(secondURL);
          opfDoc3.setViewportElement(element);
          expect(
            opfDoc3.documentURLTransformer.transformId("a", secondURL),
          ).toBe("a");
          expect(transformer2.transformId("b", firstURL)).toBe("b");
          // The id in the view that is still shown does not change.
          expect(transformer2.transformId("a", firstURL)).toBe("viv-id-3-a");

          element.remove();
          var transformer4 = createOPFDoc(firstURL).documentURLTransformer;
          expect(transformer4.transformId("a", firstURL)).toBe("a");
        });

        it("encodes percent signs in the URL but not in the id", function () {
          var resourceURL = transformer.transformHref("#paint%2541", firstURL);
          expect(resourceURL).toBe("#paint%2541");
          expect(transformer.transformId("paint%41", firstURL)).toBe(
            decodeURIComponent(resourceURL.slice(1)),
          );
          // Firefox does not find non-ASCII ids by an encoded fragment.
          expect(transformer.transformHref("#%E3%81%82", firstURL)).toBe(
            "#\u3042",
          );
        });

        it("transforms the ids used outside the viewport", function () {
          var host = document.createElement("div");
          host.innerHTML =
            '<i id="host"></i>' +
            '<div data-vivliostyle-viewer-viewport><i id="page"></i></div>';
          document.body.appendChild(host);
          try {
            var transformed = transformer.transformFragment("host", firstURL);
            expect(transformer.transformId("host", firstURL)).toBe(transformed);
            expect(transformer.transformId("page", firstURL)).toBe("page");
            // The result does not change after the first use of the id.
            host.querySelector("#page").id = "host2";
            host.querySelector("#host").id = "page";
            expect(transformer.transformHref("#host", firstURL)).toBe(
              "#" + transformed,
            );
            expect(transformer.transformHref("#page", firstURL)).toBe("#page");
          } finally {
            host.remove();
          }
        });

        it("transforms the id of the viewport element", function () {
          var element = display(opfDoc);
          element.setAttribute("data-vivliostyle-viewer-viewport", "true");
          element.id = "preview";
          element.innerHTML = '<p id="a"></p>';
          expect(transformer.transformId("preview", firstURL)).toBe(
            "viv-id-1-preview",
          );
          expect(transformer.transformId("a", firstURL)).toBe("a");
        });

        it("ignores the ids in the page around an iframe", function () {
          display(opfDoc).insertAdjacentHTML("beforebegin", '<p id="host">');
          expect(transformer.transformId("a", firstURL)).toBe("a");
          var iframe = document.createElement("iframe");
          document.body.appendChild(iframe);
          try {
            var body = iframe.contentDocument.body;
            body.innerHTML = '<p id="inner"></p><div></div>';
            var opfDoc2 = createOPFDoc(firstURL);
            var transformer2 = opfDoc2.documentURLTransformer;
            opfDoc2.setViewportElement(body.lastChild);
            expect(transformer2.transformId("a", firstURL)).toBe("a");
            expect(transformer2.transformId("host", firstURL)).toBe("host");
            expect(transformer2.transformId("inner", firstURL)).toBe(
              "viv-id-1-inner",
            );
          } finally {
            iframe.remove();
            document.getElementById("host").remove();
          }
        });

        it("does not transform an external URL", function () {
          var url = "http://base.org:9000/baz.svg#a";
          expect(transformer.transformHref(url, firstURL)).toBe(url);
          expect(transformer.transformHref(url, secondURL)).toBe(url);
        });
      });

      describe("transformURL", function () {
        var fragment = "some-fragment";

        it("transforms a URL internal to the document into an XML ID string", function () {
          var baseURL = opfDoc.items[1].src;

          var transformed = transformer.transformURL("#" + fragment, baseURL);
          expect(transformed).toBe(
            "#" + transformer.transformFragment(fragment, baseURL),
          );

          transformed = transformer.transformURL(baseURL + "#" + fragment);
          expect(transformed).toBe(
            "#" + transformer.transformFragment(fragment, baseURL),
          );
        });

        it("does not transform an external URL", function () {
          var baseURL = "http://base.org:9000/baz.html";

          var transformed = transformer.transformURL("#" + fragment, baseURL);
          expect(transformed).toBe("#" + fragment);

          transformed = transformer.transformURL(baseURL + "#" + fragment);
          expect(transformed).toBe(baseURL + "#" + fragment);
        });

        it("transforms a redirected same-document URL using the canonical spine URL", function () {
          var store = {
            get: function (url) {
              return url === "http://example.com:8000/foo/bar1.html"
                ? { url: "http://example.com:8000/foo/bar1" }
                : null;
            },
          };
          var redirectedOpfDoc = adapt_epub.OPFDoc.fromChapters(store, "", [
            { url: "http://example.com:8000/foo/bar1.html", index: 0 },
          ]).get();
          var redirectedTransformer =
            redirectedOpfDoc.createDocumentURLTransformer();
          var redirectedBaseURL = "http://example.com:8000/foo/bar1";

          var transformed = redirectedTransformer.transformURL(
            "#" + fragment,
            redirectedBaseURL,
          );
          expect(transformed).toBe("#viv-id-1-" + fragment);

          redirectedTransformer.transformId(fragment, redirectedBaseURL);
          expect(redirectedTransformer.restoreURL("#" + fragment)).toEqual([
            "http://example.com:8000/foo/bar1.html",
            fragment,
          ]);
        });
      });
    });
  });

  describe("readMetadata", function () {
    var url = "foobar";

    it("parses DC11 terms in order", function () {
      var doc = new DOMParser().parseFromString(
        `
      <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
        <dc:identifier id="pub-id">urn:uuid:A1B0D67E-2E81-4DF5-9E67-A64CBE366809</dc:identifier>
        <dc:title>Norwegian Wood</dc:title>
        <dc:language>en</dc:language>
      </metadata>`,
        "text/xml",
      );
      var holder = new adapt_xmldoc.XMLDocHolder(null, url, doc);
      var items = holder.doc().childElements();
      var metadata = adapt_epub.readMetadata(items);

      expect(metadata["http://purl.org/dc/terms/identifier"]).toEqual([
        { v: "urn:uuid:A1B0D67E-2E81-4DF5-9E67-A64CBE366809", o: 1 },
      ]);

      expect(metadata["http://purl.org/dc/terms/title"]).toEqual([
        { v: "Norwegian Wood", o: 2 },
      ]);

      expect(metadata["http://purl.org/dc/terms/language"]).toEqual([
        { v: "en", o: 3 },
      ]);
    });

    it("parses DCTERMS properties in order", function () {
      var doc = new DOMParser().parseFromString(
        `
      <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
        <meta property="dcterms:modified">2011-01-01T12:00:00Z</meta>
      </metadata>`,
        "text/xml",
      );
      var holder = new adapt_xmldoc.XMLDocHolder(null, url, doc);
      var items = holder.doc().childElements();
      var metadata = adapt_epub.readMetadata(items);

      expect(metadata["http://purl.org/dc/terms/modified"]).toEqual([
        { v: "2011-01-01T12:00:00Z", o: 1 },
      ]);
    });

    it("parses refinement properties", function () {
      var doc = new DOMParser().parseFromString(
        `
      <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
        <dc:creator id="creator">Haruki Murakami</dc:creator>
        <meta refines="#creator" property="role" scheme="marc:relators" id="role">aut</meta>
        <meta refines="#creator" property="alternate-script" xml:lang="ja">村上 春樹</meta>
        <meta refines="#creator" property="file-as">Murakami, Haruki</meta>
      </metadata>`,
        "text/xml",
      );
      var holder = new adapt_xmldoc.XMLDocHolder(null, url, doc);
      var items = holder.doc().childElements();
      var metadata = adapt_epub.readMetadata(items);

      expect(metadata["http://purl.org/dc/terms/creator"]).toEqual([
        {
          v: "Haruki Murakami",
          o: 1,
          r: {
            "http://idpf.org/epub/vocab/package/meta/#role": [
              { v: "aut", o: 2, s: "http://id.loc.gov/vocabulary/relators" },
            ],
            "http://idpf.org/epub/vocab/package/meta/#alternate-script": [
              { v: "村上 春樹", o: 3 },
            ],
            "http://idpf.org/epub/vocab/package/meta/#file-as": [
              { v: "Murakami, Haruki", o: 4 },
            ],
          },
        },
      ]);
    });

    it("parses role properties", function () {
      var doc = new DOMParser().parseFromString(
        `
      <metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">
        <dc:creator opf:role="aut">Harkaitz Cano</dc:creator>
        <dc:creator opf:role="trl">Roberta Gozzi</dc:creator>
        <dc:contributor opf:role="bkp">calibre (3.12.0) [https://calibre-ebook.com]</dc:contributor>
      </metadata>`,
        "text/xml",
      );
      var holder = new adapt_xmldoc.XMLDocHolder(null, url, doc);
      var items = holder.doc().childElements();
      var metadata = adapt_epub.readMetadata(items);

      expect(metadata["http://purl.org/dc/terms/creator"]).toEqual([
        {
          v: "Harkaitz Cano",
          o: 1,
          r: {
            "http://idpf.org/epub/vocab/package/meta/#role": [
              { v: "aut", o: 1 },
            ],
          },
        },
        {
          v: "Roberta Gozzi",
          o: 2,
          r: {
            "http://idpf.org/epub/vocab/package/meta/#role": [
              { v: "trl", o: 2 },
            ],
          },
        },
      ]);

      expect(metadata["http://purl.org/dc/terms/contributor"]).toEqual([
        {
          v: "calibre (3.12.0) [https://calibre-ebook.com]",
          o: 3,
          r: {
            "http://idpf.org/epub/vocab/package/meta/#role": [
              { v: "bkp", o: 3 },
            ],
          },
        },
      ]);
    });
  });
  describe("OPFView page rendering", function () {
    it("stops tracking a render task after a synchronous error", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        view.renderingPageTasks = new Map();
        var error = new Error("render failed");
        spyOn(view, "renderPageTracked").and.throwError(error);

        return adapt_task.handle(
          "testRenderErrorCleanup",
          function () {
            view.renderPage({
              spineIndex: 0,
              pageIndex: 0,
              offsetInItem: -1,
            });
          },
          function (frame, caughtError) {
            expect(caughtError).toBe(error);
            expect(view.renderingPageTasks.size).toBe(0);
            frame.finish(true);
            done();
          },
        );
      });
    });

    it("waits for a pending page being rendered by another task", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        view.renderingPageTasks = new Map();
        var page = {};
        var viewItem = {
          complete: false,
          layoutPositions: [{ page: 0 }, { page: 1 }],
          pages: [{}],
        };
        spyOn(view, "waitForPreviousSpines").and.returnValue(
          adapt_task.newResult(true),
        );
        spyOn(view, "getPageViewItem").and.returnValue(
          adapt_task.newResult(viewItem),
        );
        spyOn(view, "renderPage").and.callThrough();
        var scheduler = adapt_task.currentTask().getScheduler();
        var backgroundTask = scheduler.run(function () {
          var frame = adapt_task.newFrame("backgroundRender");
          view.beginRenderingPage(adapt_task.currentTask());
          frame.sleep(50).then(function () {
            viewItem.pages[1] = page;
            view.endRenderingPage(adapt_task.currentTask());
            frame.finish(true);
          });
          return frame.result();
        });
        var testFrame = adapt_task.newFrame("testPendingPageWait");
        testFrame.sleep(10).then(function () {
          view
            .findPage({ spineIndex: 0, pageIndex: 1, offsetInItem: -1 }, false)
            .then(function (result) {
              expect(result.page).toBe(page);
              expect(view.renderPage).not.toHaveBeenCalled();
              backgroundTask.join().then(function () {
                testFrame.finish(true);
                done();
              });
            });
        });
        return testFrame.result();
      });
    });

    it("processes a pending suffix rebuild before returning a cached page", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var position = { spineIndex: 1, pageIndex: 0, offsetInItem: -1 };
        var cachedPage = {};
        var rebuiltPage = {};
        view.deferredFollowingSpineRelayoutStart = 1;
        view.renderingPageTasks = new Map();
        spyOn(view, "waitForPreviousSpines").and.returnValue(
          adapt_task.newResult(true),
        );
        spyOn(view, "getPageViewItem").and.returnValue(
          adapt_task.newResult({ pages: [cachedPage], complete: true }),
        );
        spyOn(view, "renderPage").and.returnValue(
          adapt_task.newResult({
            page: rebuiltPage,
            position: position,
          }),
        );

        view.findPage(position, false).then(function (result) {
          expect(view.renderPage).toHaveBeenCalledOnceWith(position);
          expect(result.page).toBe(rebuiltPage);
          done();
        });
        return adapt_task.newResult(true);
      });
    });

    it("waits for background pagination to rebuild a cached suffix page", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var position = { spineIndex: 1, pageIndex: 0, offsetInItem: -1 };
        var stalePage = {};
        var rebuiltPage = {};
        var viewItem = { pages: [stalePage], complete: true };
        view.deferredFollowingSpineRelayoutStart = 1;
        view.renderingAllPages = true;
        spyOn(view, "waitForPreviousSpines").and.returnValue(
          adapt_task.newResult(true),
        );
        spyOn(view, "getPageViewItem").and.callFake(function () {
          return adapt_task.newResult(viewItem);
        });
        spyOn(view, "renderPage").and.returnValue(
          adapt_task.newResult({ page: stalePage, position: position }),
        );
        var scheduler = adapt_task.currentTask().getScheduler();
        var backgroundTask = scheduler.run(function () {
          var backgroundFrame = adapt_task.newFrame("finishSuffixRebuild");
          backgroundFrame.sleep(50).then(function () {
            viewItem.pages[0] = rebuiltPage;
            view.deferredFollowingSpineRelayoutStart = null;
            view.renderingAllPages = false;
            backgroundFrame.finish(true);
          });
          return backgroundFrame.result();
        });

        view.findPage(position, false).then(function (result) {
          expect(result.page).toBe(rebuiltPage);
          expect(view.renderPage).not.toHaveBeenCalled();
          backgroundTask.join().then(function () {
            done();
          });
        });
        return adapt_task.newResult(true);
      });
    });

    it("does not return an invalid cached suffix page synchronously", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var position = { spineIndex: 1, pageIndex: 0, offsetInItem: -1 };
        view.deferredFollowingSpineRelayoutStart = 1;
        view.renderingAllPages = true;
        spyOn(view, "waitForPreviousSpines").and.returnValue(
          adapt_task.newResult(true),
        );
        spyOn(view, "renderPage");

        view.findPage(position, true).then(function (result) {
          expect(result).toBeNull();
          expect(view.renderPage).not.toHaveBeenCalled();
          done();
        });
        return adapt_task.newResult(true);
      });
    });

    it("waits for another navigation task to rebuild an invalid suffix", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var position = { spineIndex: 1, pageIndex: 0, offsetInItem: -1 };
        var rebuiltPage = {};
        var viewItem = { pages: [rebuiltPage], complete: true };
        view.deferredFollowingSpineRelayoutStart = 1;
        view.renderingAllPages = false;
        view.renderingPageTasks = new Map([[{}, 1]]);
        spyOn(view, "waitForPreviousSpines").and.returnValue(
          adapt_task.newResult(true),
        );
        spyOn(view, "getPageViewItem").and.returnValue(
          adapt_task.newResult(viewItem),
        );
        spyOn(view, "renderPage");
        var scheduler = adapt_task.currentTask().getScheduler();
        var rebuildTask = scheduler.run(function () {
          var rebuildFrame = adapt_task.newFrame("finishNavigationRebuild");
          rebuildFrame.sleep(50).then(function () {
            view.renderingPageTasks.clear();
            view.deferredFollowingSpineRelayoutStart = null;
            rebuildFrame.finish(true);
          });
          return rebuildFrame.result();
        });

        view.findPage(position, false).then(function (result) {
          expect(result.page).toBe(rebuiltPage);
          expect(view.renderPage).not.toHaveBeenCalled();
          rebuildTask.join().then(function () {
            done();
          });
        });
        return adapt_task.newResult(true);
      });
    });

    it("does not start a synchronous invalid-suffix rebuild in parallel", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var position = { spineIndex: 1, pageIndex: 0, offsetInItem: -1 };
        view.deferredFollowingSpineRelayoutStart = 1;
        view.renderingAllPages = false;
        view.renderingPageTasks = new Map([[{}, 1]]);
        spyOn(view, "waitForPreviousSpines").and.returnValue(
          adapt_task.newResult(true),
        );
        spyOn(view, "renderPage");

        view.findPage(position, true).then(function (result) {
          expect(result).toBeNull();
          expect(view.renderPage).not.toHaveBeenCalled();
          done();
        });
        return adapt_task.newResult(true);
      });
    });

    it("waits until an in-progress suffix rebuild has completed", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var position = { spineIndex: 1, pageIndex: 0, offsetInItem: -1 };
        var rebuiltPage = {};
        view.relayoutingFollowingSpineStart = 1;
        spyOn(view, "waitForPreviousSpines").and.returnValue(
          adapt_task.newResult(true),
        );
        spyOn(view, "getPageViewItem").and.returnValue(
          adapt_task.newResult({ pages: [rebuiltPage], complete: true }),
        );
        var scheduler = adapt_task.currentTask().getScheduler();
        var rebuildTask = scheduler.run(function () {
          var rebuildFrame = adapt_task.newFrame("finishSuffixRelayout");
          rebuildFrame.sleep(50).then(function () {
            view.relayoutingFollowingSpineStart = null;
            rebuildFrame.finish(true);
          });
          return rebuildFrame.result();
        });

        view.findPage(position, false).then(function (result) {
          expect(result.page).toBe(rebuiltPage);
          rebuildTask.join().then(function () {
            done();
          });
        });
        return adapt_task.newResult(true);
      });
    });

    it("does not expose an in-progress suffix rebuild synchronously", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var position = { spineIndex: 1, pageIndex: 0, offsetInItem: -1 };
        view.relayoutingFollowingSpineStart = 1;
        spyOn(view, "waitForPreviousSpines").and.returnValue(
          adapt_task.newResult(true),
        );
        spyOn(view, "getPageViewItem");

        view.findPage(position, true).then(function (result) {
          expect(result).toBeNull();
          expect(view.getPageViewItem).not.toHaveBeenCalled();
          done();
        });
        return adapt_task.newResult(true);
      });
    });

    it("goes to the next spine item when an incomplete spine item ends at the current page", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var lastPage = { side: "right" };
        var nextSpinePage = { side: "left" };
        var viewItem = { complete: false, pages: [{}, lastPage] };
        var nextViewItem = { complete: false, pages: [nextSpinePage] };
        view.opf = { spine: [{}, {}] };
        view.spineItems = [viewItem, nextViewItem];
        spyOn(view, "getPageViewItem").and.callFake(function (spineIndex) {
          return adapt_task.newResult(view.spineItems[spineIndex]);
        });
        spyOn(view, "findPage").and.callFake(function (position) {
          if (position.spineIndex === 0) {
            // Laying out the rest of the spine item adds no page: the last
            // page is returned again.
            viewItem.complete = true;
            return adapt_task.newResult({
              page: lastPage,
              position: { spineIndex: 0, pageIndex: 1, offsetInItem: -1 },
            });
          }
          return adapt_task.newResult({
            page: nextSpinePage,
            position: { spineIndex: 1, pageIndex: 0, offsetInItem: -1 },
          });
        });

        view
          .nextPage({ spineIndex: 0, pageIndex: 1, offsetInItem: -1 }, true)
          .then(function (result) {
            expect(result.page).toBe(nextSpinePage);
            expect(result.position.spineIndex).toBe(1);
            expect(view.findPage.calls.argsFor(0)[0]).toEqual({
              spineIndex: 0,
              pageIndex: 2,
              offsetInItem: -1,
            });
            done();
          });
        return adapt_task.newResult(true);
      });
    });

    it("shows the current page again when the last spine item ends at it", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var lastPage = { side: "right" };
        var viewItem = { complete: false, pages: [{}, lastPage] };
        view.opf = { spine: [{}] };
        view.spineItems = [viewItem];
        spyOn(view, "getPageViewItem").and.callFake(function (spineIndex) {
          return adapt_task.newResult(view.spineItems[spineIndex]);
        });
        spyOn(view, "findPage").and.callFake(function () {
          viewItem.complete = true;
          return adapt_task.newResult({
            page: lastPage,
            position: { spineIndex: 0, pageIndex: 1, offsetInItem: -1 },
          });
        });

        view
          .nextPage({ spineIndex: 0, pageIndex: 1, offsetInItem: -1 }, true)
          .then(function (result) {
            // The viewer reports the page again, now as the last page.
            expect(result.page).toBe(lastPage);
            expect(view.findPage.calls.count()).toBe(1);
            done();
          });
        return adapt_task.newResult(true);
      });
    });

    it("reuses the requested slot when a final-page rerender shrinks the spine", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        view.pageRenderCounts = new WeakMap();
        var page = { spineIndex: 0, offset: 15, fetchers: [] };
        var stalePageReplaced = jasmine.createSpy("stalePageReplaced");
        var currentItem = {
          spineIndex: 0,
          epage: 0,
          epageCount: 17,
        };
        var followingItem = {
          spineIndex: 1,
          epage: 17,
          epageCount: 3,
        };
        var epageCountCallback = jasmine.createSpy("epageCountCallback");
        var viewItem = {
          item: currentItem,
          layoutPositions: new Array(17).fill(null),
          pages: Array.from({ length: 17 }, function (_, pageIndex) {
            return {
              offset: pageIndex,
              container: { remove: function () {} },
              dispatchEvent:
                pageIndex === 16 ? stalePageReplaced : function () {},
            };
          }),
          pageCounterStarts: new Array(17).fill(null),
          pageDocCounterStarts: new Array(17).fill(null),
          instance: {
            pageNumberOffset: 0,
            viewport: {
              layoutBox: { removeAttribute: function () {} },
            },
            getPageNumberContextDepth: function () {
              return 0;
            },
            pushPageNumberContext: function () {},
            removePageFloatLayoutContextOfPreviousLayout: function () {},
            replacePageFloatLayoutContextOfPreviousLayout: function () {},
            restorePageNumberContextDepth: function () {},
            layoutNextPage: function () {
              return adapt_task.newResult(null);
            },
          },
        };
        view.opf = {
          epageIsRenderedPage: true,
          spine: [currentItem, followingItem],
          epageCount: 20,
          epageCountCallback: epageCountCallback,
        };
        view.spineItems = [viewItem];
        view.spineItemLoadingContinuations = [null];
        view.deferredPageReplacements = new Map();
        view.pageSheetSizeTruncator = jasmine.createSpy(
          "pageSheetSizeTruncator",
        );
        view.deferredReferencePages = [
          { viewItem: viewItem, pageIndex: 15 },
          { viewItem: viewItem, pageIndex: 16 },
        ];
        view.counterStore = {
          finishPage: function () {},
          takeTargetMoved: function () {
            return false;
          },
          takeChangedTargetTextIds: function () {
            return new Set();
          },
          setCurrentSpinePageOffset: function () {},
          discardReferencesFromPage: jasmine.createSpy(),
        };
        view.isInCounterResolveScope = function () {
          return false;
        };
        view.preparePageCountersForRender = function () {
          return null;
        };
        view.makePage = function () {
          return page;
        };
        view.resolvePageTypeForRenderSlot = function () {};
        spyOn(view, "finishPageContainer").and.callFake(
          function (item, renderedPage, pageIndex) {
            item.pages[pageIndex] = renderedPage;
          },
        );
        view.reportPaginationProgress = function () {};
        view.maybeRelayoutFollowingPage = function () {
          expect(viewItem.complete).not.toBe(true);
          return adapt_task.newResult(true);
        };
        view.resolveUnresolvedReferencesForPage = function () {
          expect(viewItem.complete).not.toBe(true);
          return adapt_task.newResult(page);
        };

        view.renderSinglePage(viewItem, { page: 15 }).then(function () {
          expect(view.finishPageContainer).toHaveBeenCalledWith(
            viewItem,
            page,
            15,
          );
          expect(viewItem.pages.length).toBe(16);
          expect(viewItem.layoutPositions.length).toBe(16);
          expect(viewItem.pageCounterStarts.length).toBe(16);
          expect(
            view.counterStore.discardReferencesFromPage,
          ).toHaveBeenCalledOnceWith(0, 16);
          expect(view.deferredReferencePages).toEqual([
            { viewItem: viewItem, pageIndex: 15 },
          ]);
          expect(currentItem.epageCount).toBe(16);
          expect(followingItem.epage).toBe(16);
          expect(view.opf.epageCount).toBe(19);
          expect(epageCountCallback).toHaveBeenCalledOnceWith(19);
          expect(view.pageSheetSizeTruncator).not.toHaveBeenCalled();
          expect(stalePageReplaced).toHaveBeenCalled();
          expect(stalePageReplaced.calls.mostRecent().args[0].newPage).toBe(
            page,
          );
          expect(viewItem.complete).toBe(true);
          done();
        });
        return adapt_task.newResult(true);
      });
    });

    it("recomputes following epage ranges when a spine grows", function () {
      var view = Object.create(adapt_epub.OPFView.prototype);
      var precedingItem = { spineIndex: 0, epage: 0, epageCount: 10 };
      var grownItem = { spineIndex: 1, epage: 10, epageCount: 5 };
      var loadedFollowingItem = { spineIndex: 2, epage: 15, epageCount: 3 };
      var unloadedFollowingItem = { spineIndex: 3, epage: 18, epageCount: 4 };
      var epageCountCallback = jasmine.createSpy("epageCountCallback");
      view.opf = {
        epageIsRenderedPage: true,
        spine: [
          precedingItem,
          grownItem,
          loadedFollowingItem,
          unloadedFollowingItem,
        ],
        epageCount: 22,
        epageCountCallback: epageCountCallback,
      };
      // Only the loaded following spine has a view item; the last one is
      // not yet rendered and must still get its epage start recomputed.
      view.spineItems = [
        null,
        { item: grownItem },
        { item: loadedFollowingItem },
        null,
      ];

      view.updateEPageRangesAfterPageCountChange({ item: grownItem }, 7);

      expect(grownItem.epageCount).toBe(7);
      expect(loadedFollowingItem.epage).toBe(17);
      expect(unloadedFollowingItem.epage).toBe(20);
      expect(view.opf.epageCount).toBe(24);
      expect(epageCountCallback).toHaveBeenCalledOnceWith(24);
    });

    it("keeps epage ranges when epage is not the rendered page", function () {
      var view = Object.create(adapt_epub.OPFView.prototype);
      var changedItem = { spineIndex: 0, epage: 0, epageCount: 10 };
      var followingItem = { spineIndex: 1, epage: 10, epageCount: 3 };
      var epageCountCallback = jasmine.createSpy("epageCountCallback");
      view.opf = {
        epageIsRenderedPage: false,
        spine: [changedItem, followingItem],
        epageCount: 13,
        epageCountCallback: epageCountCallback,
      };

      view.updateEPageRangesAfterPageCountChange({ item: changedItem }, 12);

      expect(changedItem.epageCount).toBe(10);
      expect(followingItem.epage).toBe(10);
      expect(view.opf.epageCount).toBe(13);
      expect(epageCountCallback).not.toHaveBeenCalled();
    });

    it("returns the surviving page and its position after a recursive rerender shrinks pagination", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        view.pageRenderCounts = new WeakMap();
        var oldPage = { spineIndex: 0, offset: 100 };
        var survivingPage = { spineIndex: 0, offset: 100 };
        var viewItem = {
          item: { spineIndex: 0 },
          layoutPositions: [{}, {}, {}],
          pages: [{}, survivingPage],
          pageCounterStarts: [],
          pageDocCounterStarts: [],
          instance: {
            getPageNumberContextDepth: function () {
              return 0;
            },
            pushPageNumberContext: function () {},
            removePageFloatLayoutContextOfPreviousLayout: function () {},
            replacePageFloatLayoutContextOfPreviousLayout: function () {},
            restorePageNumberContextDepth: function () {},
            layoutNextPage: function () {
              return adapt_task.newResult(null);
            },
          },
        };
        view.counterStore = {
          finishPage: function () {},
          takeTargetMoved: function () {
            return false;
          },
          takeChangedTargetTextIds: function () {
            return new Set();
          },
          setCurrentSpinePageOffset: function () {},
          setCurrentSpinePageOffset: function () {},
        };
        view.deferredReferencePages = [];
        view.isInCounterResolveScope = function () {
          return false;
        };
        view.preparePageCountersForRender = function () {
          return null;
        };
        view.makePage = function () {
          return oldPage;
        };
        view.resolvePageTypeForRenderSlot = function () {};
        view.finishPageContainer = function (item, page, index) {
          item.pages[index] = page;
        };
        view.reportPaginationProgress = function () {};
        view.maybeRelayoutFollowingPage = function () {
          return adapt_task.newResult(true);
        };
        view.resolveUnresolvedReferencesForPage = function () {
          viewItem.pages.pop();
          viewItem.layoutPositions.pop();
          return adapt_task.newResult(survivingPage);
        };
        view.markSpineItemCompleteIfReady = jasmine.createSpy();

        view.renderSinglePage(viewItem, { page: 2 }).then(function (result) {
          expect(result.pageAndPosition.page).toBe(survivingPage);
          expect(result.pageAndPosition.position.pageIndex).toBe(1);
          expect(result.nextLayoutPosition).toBeNull();
          expect(view.markSpineItemCompleteIfReady).toHaveBeenCalledWith(
            viewItem,
          );
          done();
        });
        return adapt_task.newResult(true);
      });
    });

    it("defers final-page completion while a counter scope is still pushed", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        view.pageRenderCounts = new WeakMap();
        var page = { spineIndex: 0, offset: 0, fetchers: [] };
        var removeLayoutStyle = jasmine.createSpy("removeLayoutStyle");
        var restorePageNumberContext = jasmine.createSpy(
          "restorePageNumberContext",
        );
        var viewItem = {
          item: { spineIndex: 0 },
          layoutPositions: [null],
          pages: [],
          pageCounterStarts: [null],
          pageDocCounterStarts: [null],
          instance: {
            pageNumberOffset: 0,
            viewport: {
              layoutBox: { removeAttribute: removeLayoutStyle },
            },
            getPageNumberContextDepth: function () {
              return 0;
            },
            pushPageNumberContext: function () {},
            removePageFloatLayoutContextOfPreviousLayout: function () {},
            replacePageFloatLayoutContextOfPreviousLayout: function () {},
            restorePageNumberContextDepth: restorePageNumberContext,
            layoutNextPage: function () {
              return adapt_task.newResult(null);
            },
          },
        };
        view.counterStore = {
          finishPage: function () {},
          takeTargetMoved: function () {
            return false;
          },
          takeChangedTargetTextIds: function () {
            return new Set();
          },
          setCurrentSpinePageOffset: function () {},
        };
        view.deferredReferencePages = [];
        view.isInCounterResolveScope = function () {
          return true;
        };
        view.preparePageCountersForRender = function () {
          return null;
        };
        view.makePage = function () {
          return page;
        };
        view.resolvePageTypeForRenderSlot = function () {};
        view.finishPageContainer = function (item, renderedPage, pageIndex) {
          item.pages[pageIndex] = renderedPage;
        };
        view.collectTotalOffsets = function () {
          return adapt_task.newResult(true);
        };
        view.reportPaginationProgress = function () {};
        view.maybeRelayoutFollowingPage = function () {
          return adapt_task.newResult(true);
        };
        view.resolveUnresolvedReferencesForPage = function () {
          return adapt_task.newResult(page);
        };

        view.renderSinglePage(viewItem, { page: 0 }).then(function () {
          expect(viewItem.pages).toEqual([page]);
          expect(viewItem.complete).not.toBe(true);
          expect(removeLayoutStyle).not.toHaveBeenCalled();
          expect(restorePageNumberContext).toHaveBeenCalledOnceWith(0);
          done();
        });
        return adapt_task.newResult(true);
      });
    });

    it("discards following spines after an earlier spine shrinks", function () {
      var view = Object.create(adapt_epub.OPFView.prototype);
      var sourcePage = { container: { remove: jasmine.createSpy() } };
      var followingPage1 = { container: { remove: jasmine.createSpy() } };
      var followingPage2 = { container: { remove: jasmine.createSpy() } };
      var sourceItem = { item: { spineIndex: 0 }, pages: [sourcePage] };
      var followingItem1 = {
        item: { spineIndex: 1 },
        pages: [followingPage1],
      };
      var followingItem2 = {
        item: { spineIndex: 2 },
        pages: [followingPage2],
      };
      view.spineItems = [sourceItem, followingItem1, followingItem2];
      view.spineItemLoadingContinuations = [[], [], []];
      view.deferredPageReplacements = new Map();
      var deferredReferencePages = [
        { viewItem: sourceItem },
        { viewItem: followingItem1 },
      ];
      view.deferredReferencePages = deferredReferencePages;
      view.counterStore = {
        discardReferencesFromSpine: jasmine.createSpy(),
      };

      view.deferFollowingSpinesForRelayout(0);
      view.relayoutDeferredFollowingSpines();

      expect(view.spineItems[0]).toBe(sourceItem);
      expect(view.spineItems[1]).toBeNull();
      expect(view.spineItems[2]).toBeNull();
      expect(sourcePage.container.remove).not.toHaveBeenCalled();
      expect(followingPage1.container.remove).toHaveBeenCalled();
      expect(followingPage2.container.remove).toHaveBeenCalled();
      expect(view.spineItemLoadingContinuations[1]).toBeNull();
      expect(view.spineItemLoadingContinuations[2]).toBeNull();
      expect(view.deferredReferencePages).toBe(deferredReferencePages);
      expect(view.deferredReferencePages).toEqual([{ viewItem: sourceItem }]);
      expect(view.counterStore.discardReferencesFromSpine).toHaveBeenCalledWith(
        1,
      );
    });

    it("notifies a displayed page when its rebuilt replacement is ready", function () {
      var view = Object.create(adapt_epub.OPFView.prototype);
      var contentContainer = document.createElement("div");
      var oldBlankContainer = document.createElement("div");
      var oldContentContainer = document.createElement("div");
      contentContainer.appendChild(oldBlankContainer);
      contentContainer.appendChild(oldContentContainer);
      var oldBlankPage = new adapt_vtree.Page(
        oldBlankContainer,
        oldBlankContainer,
      );
      oldBlankPage.spineIndex = 1;
      oldBlankPage.offset = 10;
      oldBlankPage.isBlankPage = true;
      var oldContentPage = new adapt_vtree.Page(
        oldContentContainer,
        oldContentContainer,
      );
      oldContentPage.spineIndex = 1;
      oldContentPage.offset = 10;
      var sourceItem = { item: { spineIndex: 0 }, pages: [] };
      var oldViewItem = {
        item: { spineIndex: 1 },
        pages: [oldBlankPage, oldContentPage],
      };
      view.opf = { epageIsRenderedPage: false };
      view.pageSheetSizeReporter = function () {};
      view.spineItems = [sourceItem, oldViewItem];
      view.spineItemLoadingContinuations = [[], []];
      view.deferredPageReplacements = new Map();
      view.deferredReferencePages = [];
      view.counterStore = {
        discardReferencesFromSpine: function () {},
      };
      var replacedListener = jasmine.createSpy("replacedListener");
      var blankReplacedListener = jasmine.createSpy("blankReplacedListener");
      oldContentPage.addEventListener("replaced", replacedListener, false);
      oldBlankPage.addEventListener("replaced", blankReplacedListener, false);

      view.deferFollowingSpinesForRelayout(0);
      view.relayoutDeferredFollowingSpines();

      var newContainer = document.createElement("div");
      var newPage = new adapt_vtree.Page(newContainer, newContainer);
      newPage.side = "right";
      newPage.offset = 10;
      var newViewItem = {
        item: { spineIndex: 1 },
        pages: [],
        layoutPositions: [null],
        instance: {
          viewport: {
            contentContainer: contentContainer,
            window: window,
            layoutBox: { removeAttribute: function () {} },
          },
          pageSheetWidth: 0,
          pageSheetHeight: 0,
          pageSheetSize: {},
          pageNumberOffset: 0,
        },
      };
      view.spineItems[1] = newViewItem;
      view.finishPageContainer(newViewItem, newPage, 0);

      expect(replacedListener).toHaveBeenCalled();
      expect(replacedListener.calls.mostRecent().args[0].newPage).toBe(newPage);
      expect(newContainer.parentElement).toBe(contentContainer);
      var laterBlankContainer = document.createElement("div");
      var laterBlankPage = new adapt_vtree.Page(
        laterBlankContainer,
        laterBlankContainer,
      );
      laterBlankPage.offset = 100;
      laterBlankPage.isBlankPage = true;
      newViewItem.pages.push(laterBlankPage);
      newViewItem.layoutPositions.push(null);
      view.markSpineItemCompleteIfReady(newViewItem);
      expect(blankReplacedListener).toHaveBeenCalled();
      expect(blankReplacedListener.calls.mostRecent().args[0].newPage).toBe(
        newPage,
      );
      expect(view.deferredPageReplacements.size).toBe(0);
    });

    it("notifies both intermediate and original pages after recursive replacement", function () {
      var view = Object.create(adapt_epub.OPFView.prototype);
      var contentContainer = document.createElement("div");
      var originalContainer = document.createElement("div");
      var intermediateContainer = document.createElement("div");
      contentContainer.appendChild(intermediateContainer);
      var originalPage = new adapt_vtree.Page(
        originalContainer,
        originalContainer,
      );
      originalPage.offset = 10;
      var intermediatePage = new adapt_vtree.Page(
        intermediateContainer,
        intermediateContainer,
      );
      intermediatePage.offset = 20;
      var newContainer = document.createElement("div");
      var newPage = new adapt_vtree.Page(newContainer, newContainer);
      newPage.offset = 10;
      newPage.side = "right";
      var viewItem = {
        item: { spineIndex: 1 },
        pages: [intermediatePage],
        instance: {
          viewport: { contentContainer: contentContainer, window: window },
          pageSheetWidth: 0,
          pageSheetHeight: 0,
          pageSheetSize: {},
          pageNumberOffset: 0,
        },
      };
      view.opf = { epageIsRenderedPage: false };
      view.spineItems = [null, viewItem];
      view.pageSheetSizeReporter = function () {};
      view.deferredPageReplacements = new Map([[1, [originalPage]]]);
      var originalListener = jasmine.createSpy("originalListener");
      var intermediateListener = jasmine.createSpy("intermediateListener");
      originalPage.addEventListener("replaced", originalListener, false);
      intermediatePage.addEventListener(
        "replaced",
        intermediateListener,
        false,
      );

      view.finishPageContainer(viewItem, newPage, 0);

      expect(originalListener).toHaveBeenCalled();
      expect(intermediateListener).toHaveBeenCalled();
      expect(originalListener.calls.mostRecent().args[0].newPage).toBe(newPage);
      expect(intermediateListener.calls.mostRecent().args[0].newPage).toBe(
        newPage,
      );
      expect(view.deferredPageReplacements.size).toBe(0);
    });

    it("starts no transition when a page is made visible (Issue #2744)", function () {
      var root = document.createElement("div");
      root.innerHTML =
        '<div><div style="visibility: hidden">' +
        '<p style="transition: all 1s 1000s">Text</p></div></div><div></div>';
      document.body.appendChild(root);
      var container = root.querySelector("div > div > div");
      var text = root.querySelector("p");
      expect(getComputedStyle(text).visibility).toBe("hidden");
      var view = Object.create(adapt_epub.OPFView.prototype);
      view.opf = { epageIsRenderedPage: false };
      view.pageSheetSizeReporter = function () {};
      view.deferredPageReplacements = new Map();
      var viewItem = {
        item: { spineIndex: 0 },
        pages: [],
        instance: {
          viewport: { contentContainer: root.lastChild, window: window },
        },
      };
      view.spineItems = [viewItem];

      view.finishPageContainer(
        viewItem,
        { container: container, side: "right", fetchers: [] },
        0,
      );
      container.style.display = "block";

      expect(container.parentElement).toBe(root.lastChild);
      expect(getComputedStyle(text).visibility).toBe("visible");
      root.remove();
    });

    it("keeps the earliest following spine queued for relayout", function () {
      var view = Object.create(adapt_epub.OPFView.prototype);
      view.spineItems = [];
      view.spineItemLoadingContinuations = [];

      view.deferFollowingSpinesForRelayout(3);
      view.deferFollowingSpinesForRelayout(1);

      expect(view.deferredFollowingSpineRelayoutStart).toBe(2);
    });

    it("refreshes target references in rebuilt suffix pages", function () {
      var view = Object.create(adapt_epub.OPFView.prototype);
      var prefixPage = { id: "prefix" };
      var rebuiltPage = { id: "rebuilt" };
      view.spineItems = [
        { item: { spineIndex: 0 }, pages: [prefixPage] },
        { item: { spineIndex: 1 }, pages: [rebuiltPage] },
      ];
      view.counterStore = {
        updateTargetCounterNodesInPages: jasmine
          .createSpy()
          .and.callFake(function (pages, changedTargetIds) {
            changedTargetIds.add("counter-target");
            return new Set([prefixPage]);
          }),
        updateTargetTextNodesInPages: jasmine
          .createSpy()
          .and.callFake(function (pages, changedTargetIds) {
            changedTargetIds.add("text-target");
            return new Set([rebuiltPage]);
          }),
        unresolveReferencesForTargets: jasmine.createSpy(),
      };

      var changedTargetIds = view.updateRetainedTargetCounters();

      expect(
        view.counterStore.updateTargetCounterNodesInPages,
      ).toHaveBeenCalledWith([prefixPage, rebuiltPage], jasmine.any(Set));
      expect(
        view.counterStore.updateTargetTextNodesInPages,
      ).toHaveBeenCalledWith([prefixPage, rebuiltPage], jasmine.any(Set));
      expect(changedTargetIds).toEqual(
        new Set(["counter-target", "text-target"]),
      );
      expect(
        view.counterStore.unresolveReferencesForTargets,
      ).toHaveBeenCalledOnceWith(changedTargetIds);
    });

    it("routes changed retained references through the target page resolver", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var targetPage = { id: "target-page" };
        var nextPosition = { page: 1 };
        var targetViewItem = {
          item: { spineIndex: 1 },
          pages: [targetPage],
          layoutPositions: [{ page: 0 }, nextPosition],
        };
        view.spineItems = [null, targetViewItem];
        view.counterStore = {
          pageIndicesById: {
            target1: { spineIndex: 1, pageIndex: 0 },
            target2: { spineIndex: 1, pageIndex: 0 },
          },
        };
        spyOn(view, "deferReferencesForPage");
        spyOn(
          view,
          "resolveDeferredReferencesAfterCounterScope",
        ).and.returnValue(adapt_task.newResult(targetPage));

        view
          .resolveChangedRetainedTargetReferences(
            new Set(["target1", "target2"]),
          )
          .then(function () {
            expect(view.deferReferencesForPage).toHaveBeenCalledOnceWith(
              targetViewItem,
              targetPage,
              0,
              nextPosition,
            );
            expect(
              view.resolveDeferredReferencesAfterCounterScope,
            ).toHaveBeenCalledOnceWith(
              targetViewItem,
              targetPage,
              0,
              nextPosition,
            );
            done();
          });
        return adapt_task.newResult(true);
      });
    });

    it("rerenders changed retained references before rebuilding the suffix", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var position = {
          spineIndex: 2,
          pageIndex: Number.POSITIVE_INFINITY,
          offsetInItem: -1,
        };
        var passStarts = [];
        view.opf = { spine: [{}, {}, {}] };
        view.spineItems = [];
        view.deferredFollowingSpineRelayoutStart = 1;
        view.relayoutingFollowingSpines = false;
        view.relayoutingFollowingSpineStart = null;
        view.counterStore = { updateFinishedPages: jasmine.createSpy() };
        spyOn(view, "relayoutDeferredFollowingSpines").and.callFake(
          function () {
            passStarts.push(view.deferredFollowingSpineRelayoutStart);
            view.deferredFollowingSpineRelayoutStart = null;
            return 2;
          },
        );
        spyOn(view, "renderPagesUpto").and.returnValues(
          adapt_task.newResult({ id: "first" }),
          adapt_task.newResult({ id: "stable" }),
        );
        var changedTargetIds = new Set(["target"]);
        spyOn(view, "updateRetainedTargetCounters").and.returnValues(
          changedTargetIds,
          new Set(),
        );
        spyOn(view, "resolveChangedRetainedTargetReferences").and.callFake(
          function (targetIds) {
            if (targetIds.size) {
              view.deferredFollowingSpineRelayoutStart = 1;
            }
            return adapt_task.newResult(true);
          },
        );

        view.rerenderDeferredFollowingSpines(position).then(function (result) {
          expect(passStarts).toEqual([1, 1]);
          expect(view.renderPagesUpto.calls.count()).toBe(2);
          expect(view.renderPagesUpto.calls.allArgs()).toEqual([
            [position, false],
            [position, false],
          ]);
          expect(result).toEqual({ id: "stable" });
          expect(
            view.resolveChangedRetainedTargetReferences.calls.allArgs(),
          ).toEqual([[changedTargetIds], [new Set()]]);
          expect(view.relayoutingFollowingSpines).toBe(false);
          expect(view.relayoutingFollowingSpineStart).toBeNull();
          done();
        });
        return adapt_task.newResult(true);
      });
    });

    it("rerenders a deferred suffix once after full pagination", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var finalPosition = {
          spineIndex: 2,
          pageIndex: Number.POSITIVE_INFINITY,
          offsetInItem: -1,
        };
        var initialResult = { id: "initial" };
        var rerenderedResult = { id: "rerendered" };
        var sourcePage = { id: "source", fetchers: [] };
        view.opf = { spine: [{}, {}, {}] };
        view.spineItems = [
          { pages: [sourcePage], instance: { pageNumberOffset: 4 } },
        ];
        view.counterStore = {
          updateTargetCounterNodesInPages: jasmine.createSpy(),
          updateTargetTextNodesInPages: jasmine.createSpy(),
          unresolveReferencesForTargets: function () {},
          updateFinishedPages: jasmine.createSpy(),
        };
        view.pageSheetSizeTruncator = jasmine.createSpy(
          "pageSheetSizeTruncator",
        );
        view.deferredFollowingSpineRelayoutStart = 1;
        spyOn(view, "relayoutDeferredFollowingSpines").and.callFake(
          function () {
            view.deferredFollowingSpineRelayoutStart = null;
          },
        );
        spyOn(view, "renderPagesUpto").and.returnValues(
          adapt_task.newResult(initialResult),
          adapt_task.newResult(rerenderedResult),
        );

        view.renderAllPages().then(function (result) {
          expect(view.relayoutDeferredFollowingSpines).toHaveBeenCalled();
          expect(view.renderPagesUpto.calls.count()).toBe(2);
          expect(view.renderPagesUpto.calls.allArgs()).toEqual([
            [finalPosition, false],
            [finalPosition, false],
          ]);
          expect(result).toBe(rerenderedResult);
          expect(
            view.counterStore.updateTargetCounterNodesInPages,
          ).toHaveBeenCalledOnceWith([sourcePage], jasmine.any(Set));
          expect(
            view.counterStore.updateTargetTextNodesInPages,
          ).toHaveBeenCalledOnceWith([sourcePage], jasmine.any(Set));
          expect(view.renderingAllPages).toBe(false);
          expect(view.pageSheetSizeTruncator).toHaveBeenCalledOnceWith(5);
          done();
        });
        return adapt_task.newResult(true);
      });
    });

    it("waits for the images of the pages, including those added while waiting", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var initialResult = { id: "initial" };
        var continuations = {};
        var createFetcher = function (name) {
          var fetcher = new adapt_taskutil.Fetcher(function () {
            var frame = adapt_task.newFrame("fetch " + name);
            continuations[name] = frame.suspend();
            return frame.result();
          }, name);
          fetcher.start();
          return fetcher;
        };
        var first = createFetcher("first");
        // Added to the page while the first image is waited for
        var second = createFetcher("second");
        var page = { fetchers: [first] };
        view.opf = { spine: [{}] };
        view.spineItems = [
          { pages: [page], instance: { pageNumberOffset: 0 } },
        ];
        view.deferredFollowingSpineRelayoutStart = null;
        view.pageSheetSizeTruncator = jasmine.createSpy(
          "pageSheetSizeTruncator",
        );
        spyOn(view, "renderPagesUpto").and.returnValue(
          adapt_task.newResult(initialResult),
        );

        var finished = false;
        view.renderAllPages().then(function (result) {
          finished = true;
          expect(result).toBe(initialResult);
          expect(first.arrived).toBe(true);
          expect(second.arrived).toBe(true);
          expect(view.renderingAllPages).toBe(false);
          expect(view.pageSheetSizeTruncator).toHaveBeenCalledOnceWith(1);
          done();
        });
        // Let the scheduler run the tasks before each step. If it finished
        // before an image loaded, the expectations above fail and the test
        // ends, so the remaining steps are skipped.
        var later = function (fn) {
          setTimeout(function () {
            if (!finished) {
              fn();
            }
          }, 20);
        };
        later(function () {
          expect(view.renderingAllPages).toBe(true);
          page.fetchers.push(second);
          continuations.first.schedule("load");
          later(function () {
            expect(first.arrived).toBe(true);
            expect(view.renderingAllPages).toBe(true);
            expect(view.pageSheetSizeTruncator).not.toHaveBeenCalled();
            continuations.second.schedule("load");
          });
        });
        return adapt_task.newResult(true);
      });
    });

    it("rerenders an invalidated spine through its end after on-demand pagination", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var position = {
          spineIndex: 2,
          pageIndex: 1,
          offsetInItem: -1,
        };
        var initialResult = { id: "initial" };
        var requestedResult = { id: "requested" };
        var rerenderedResult = { id: "rerendered" };
        var sourcePage = { id: "source", fetchers: [] };
        view.renderingPageTasks = new Map();
        view.renderingAllPages = false;
        view.relayoutingFollowingSpines = false;
        view.spineItems = [
          { pages: [sourcePage], instance: { pageNumberOffset: 4 } },
        ];
        view.counterStore = {
          updateTargetCounterNodesInPages: jasmine.createSpy(),
          updateTargetTextNodesInPages: jasmine.createSpy(),
          unresolveReferencesForTargets: function () {},
          updateFinishedPages: jasmine.createSpy(),
        };
        view.pageSheetSizeTruncator = jasmine.createSpy(
          "pageSheetSizeTruncator",
        );
        view.deferredFollowingSpineRelayoutStart = 1;
        spyOn(view, "renderPageTracked").and.returnValues(
          adapt_task.newResult(initialResult),
          adapt_task.newResult(requestedResult),
        );
        spyOn(view, "relayoutDeferredFollowingSpines").and.callFake(
          function () {
            view.deferredFollowingSpineRelayoutStart = null;
            return 2;
          },
        );
        spyOn(view, "renderPagesUpto").and.returnValue(
          adapt_task.newResult(rerenderedResult),
        );

        view.renderPage(position).then(function (result) {
          expect(view.relayoutDeferredFollowingSpines).toHaveBeenCalled();
          expect(view.renderPagesUpto).toHaveBeenCalledWith(
            {
              spineIndex: 2,
              pageIndex: Number.POSITIVE_INFINITY,
              offsetInItem: -1,
            },
            false,
          );
          expect(view.renderPageTracked.calls.count()).toBe(2);
          expect(result).toBe(requestedResult);
          expect(
            view.counterStore.updateTargetCounterNodesInPages,
          ).toHaveBeenCalledOnceWith([sourcePage], jasmine.any(Set));
          expect(
            view.counterStore.updateTargetTextNodesInPages,
          ).toHaveBeenCalledOnceWith([sourcePage], jasmine.any(Set));
          expect(view.relayoutingFollowingSpines).toBe(false);
          expect(view.renderingPageTasks.size).toBe(0);
          expect(view.pageSheetSizeTruncator).toHaveBeenCalledOnceWith(5);
          done();
        });
        return adapt_task.newResult(true);
      });
    });

    it("rerenders every previously rendered spine after on-demand invalidation", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var position = {
          spineIndex: 2,
          pageIndex: Number.POSITIVE_INFINITY,
          offsetInItem: -1,
        };
        var initialResult = { id: "initial" };
        var requestedResult = { id: "requested" };
        var farthestResult = { id: "farthest" };
        var sourcePage = { id: "source", fetchers: [] };
        view.renderingPageTasks = new Map();
        view.renderingAllPages = false;
        view.relayoutingFollowingSpines = false;
        view.spineItems = [
          { pages: [sourcePage], instance: { pageNumberOffset: 4 } },
        ];
        view.counterStore = {
          updateTargetCounterNodesInPages: jasmine.createSpy(),
          updateTargetTextNodesInPages: jasmine.createSpy(),
          unresolveReferencesForTargets: function () {},
          updateFinishedPages: jasmine.createSpy(),
        };
        view.pageSheetSizeTruncator = jasmine.createSpy(
          "pageSheetSizeTruncator",
        );
        view.deferredFollowingSpineRelayoutStart = 1;
        spyOn(view, "renderPageTracked").and.returnValues(
          adapt_task.newResult(initialResult),
          adapt_task.newResult(requestedResult),
        );
        spyOn(view, "relayoutDeferredFollowingSpines").and.callFake(
          function () {
            view.deferredFollowingSpineRelayoutStart = null;
            return 4;
          },
        );
        spyOn(view, "renderPagesUpto").and.returnValue(
          adapt_task.newResult(farthestResult),
        );

        view.renderPage(position).then(function (result) {
          expect(view.renderPagesUpto).toHaveBeenCalledOnceWith(
            {
              spineIndex: 4,
              pageIndex: Number.POSITIVE_INFINITY,
              offsetInItem: -1,
            },
            false,
          );
          expect(view.renderPageTracked.calls.count()).toBe(2);
          expect(result).toBe(requestedResult);
          expect(
            view.counterStore.updateTargetCounterNodesInPages,
          ).toHaveBeenCalledOnceWith([sourcePage], jasmine.any(Set));
          expect(
            view.counterStore.updateTargetTextNodesInPages,
          ).toHaveBeenCalledOnceWith([sourcePage], jasmine.any(Set));
          expect(view.relayoutingFollowingSpines).toBe(false);
          expect(view.renderingPageTasks.size).toBe(0);
          expect(view.pageSheetSizeTruncator).toHaveBeenCalledOnceWith(5);
          done();
        });
        return adapt_task.newResult(true);
      });
    });

    it("resolves references deferred by a nested counter scope", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var page = {};
        var viewItem = {};
        view.deferredReferencePages = [];
        var nextLayoutPosition = { page: 16 };
        var ref = {
          isResolved: function () {
            return false;
          },
        };
        view.counterStore = {
          getUnresolvedRefsToPage: function () {
            return [{ refs: [ref] }];
          },
        };
        view.isInCounterResolveScope = function () {
          return false;
        };
        spyOn(view, "resolveUnresolvedReferencesForPage").and.returnValue(
          adapt_task.newResult(page),
        );

        view
          .resolveDeferredReferencesAfterCounterScope(
            viewItem,
            page,
            15,
            nextLayoutPosition,
          )
          .then(function (result) {
            expect(
              view.resolveUnresolvedReferencesForPage,
            ).toHaveBeenCalledWith(viewItem, page, 15, nextLayoutPosition);
            expect(result).toBe(page);
            done();
          });
        return adapt_task.newResult(true);
      });
    });

    it("does not lay out the pages of spine items that are to be laid out again", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var page = {
          container: {
            parentElement: {},
            setAttribute: function () {},
          },
          spineIndex: 0,
        };
        var viewItem = {
          pages: [page],
          item: { spineIndex: 0 },
          layoutPositions: [{}, { page: 1 }],
        };
        var ref = {
          isResolved: function () {
            return false;
          },
        };
        view.opf = { spine: [{}, {}] };
        view.spineItems = [viewItem, null];
        view.deferredFollowingSpineRelayoutStart = 1;
        view.counterStore = {
          getUnresolvedRefsToPage: function () {
            return [
              { spineIndex: 0, pageIndex: 0, refs: [ref] },
              { spineIndex: 1, pageIndex: 0, refs: [ref] },
            ];
          },
          isReferenceTracked: function () {
            return true;
          },
          finishPageAfterLastPage: function () {},
        };
        view.isInCounterResolveScope = function () {
          return false;
        };
        spyOn(view, "getPageViewItem").and.returnValue(
          adapt_task.newResult(null),
        );

        view
          .resolveUnresolvedReferencesForPage(viewItem, page, 0, null)
          .then(function () {
            // The page in spine item 1 is laid out again with its spine item:
            // laying out the stale page would record moves of its targets.
            expect(view.getPageViewItem.calls.allArgs()).toEqual([[0]]);
            done();
          });
        return adapt_task.newResult(true);
      });
    });

    it("postpones references until all targets of their page are laid out", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var page = {
          container: { parentElement: {}, setAttribute: function () {} },
          spineIndex: 0,
        };
        var viewItem = {
          pages: [page],
          item: { spineIndex: 0 },
          layoutPositions: [{}, { page: 1 }],
        };
        var ref = {
          isResolved: function () {
            return false;
          },
        };
        view.opf = { spine: [{}, {}, {}] };
        view.spineItems = [viewItem, null, null];
        view.deferredFollowingSpineRelayoutStart = null;
        view.deferredReferencePages = [];
        view.counterStore = {
          currentPageCounters: {},
          getUnresolvedRefsToPage: function () {
            return [
              { spineIndex: 1, pageIndex: 0, refs: [ref] },
              { spineIndex: 2, pageIndex: 0, refs: [ref] },
            ];
          },
          isReferenceTracked: function () {
            return true;
          },
          hasReferencesToTargetsNotLaidOut: function (spineIndex) {
            return spineIndex === 1;
          },
          getPageDocCounterState: function () {},
          restorePageDocCounterState: function () {},
          finishPageAfterLastPage: function () {},
        };
        view.isInCounterResolveScope = function () {
          return false;
        };
        view.renderingPageTasks = new Map();
        var renderingTaskCounts = [];
        spyOn(view, "getPageViewItem").and.callFake(function () {
          renderingTaskCounts.push(view.renderingPageTasks.size);
          return adapt_task.newResult(null);
        });

        var finalPosition = {};
        view.viewItemsWithPostponedReferences = new Set();
        view
          .resolveUnresolvedReferencesForPage(viewItem, page, 0, null)
          .thenAsync(function () {
            expect(view.getPageViewItem.calls.allArgs()).toEqual([[2]]);
            expect(Array.from(view.viewItemsWithPostponedReferences)).toEqual([
              viewItem,
            ]);
            view.getPageViewItem.calls.reset();
            // All pages are laid out
            spyOn(view, "renderPagesUpto").and.returnValue(
              adapt_task.newResult("last page"),
            );
            return view.resolvePostponedReferences(null, finalPosition);
          })
          .then(function (result) {
            expect(view.renderPagesUpto).toHaveBeenCalledOnceWith(
              finalPosition,
              false,
            );
            expect(result).toBe("last page");
            expect(view.getPageViewItem.calls.allArgs()).toEqual([[1], [2]]);
            expect(view.viewItemsWithPostponedReferences).toBeNull();
            // Navigation waits only while the postponed ones are resolved
            expect(renderingTaskCounts).toEqual([0, 1, 1]);
            expect(view.renderingPageTasks.size).toBe(0);
            done();
          });
        return adapt_task.newResult(true);
      });
    });

    it("remembers the cascaded page where a counter scope defers references", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var page = {
          container: {
            parentElement: {},
            setAttribute: function () {},
          },
          spineIndex: 0,
        };
        var viewItem = {
          pages: [page],
          item: { spineIndex: 0 },
          layoutPositions: [{}, { page: 1 }],
        };
        view.deferredReferencePages = [];
        var nextLayoutPosition = { page: 1 };
        var ref = {
          isResolved: function () {
            return false;
          },
        };
        view.opf = { spine: [{}, {}] };
        view.counterStore = {
          getUnresolvedRefsToPage: function () {
            return [{ refs: [ref] }];
          },
          finishPageAfterLastPage: function () {},
        };
        view.isInCounterResolveScope = function () {
          return true;
        };
        spyOn(view, "deferReferencesForPage").and.callThrough();

        view
          .resolveUnresolvedReferencesForPage(
            viewItem,
            page,
            0,
            nextLayoutPosition,
          )
          .then(function () {
            expect(view.deferReferencesForPage).toHaveBeenCalledWith(
              viewItem,
              page,
              0,
              nextLayoutPosition,
            );
            done();
          });
        return adapt_task.newResult(true);
      });
    });

    it("queues deferred references until the outermost counter scope is restored", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var page = {};
        var viewItem = { pages: [page] };
        view.deferredReferencePages = [];
        var inCounterScope = true;
        var ref = {
          isResolved: function () {
            return false;
          },
        };
        view.counterStore = {
          getUnresolvedRefsToPage: function () {
            return [{ refs: [ref] }];
          },
        };
        view.isInCounterResolveScope = function () {
          return inCounterScope;
        };
        spyOn(view, "resolveUnresolvedReferencesForPage").and.returnValue(
          adapt_task.newResult(page),
        );

        view
          .resolveDeferredReferencesAfterCounterScope(viewItem, page, 0, null)
          .then(function () {
            expect(
              view.resolveUnresolvedReferencesForPage,
            ).not.toHaveBeenCalled();
            inCounterScope = false;
            view
              .resolveDeferredReferencesAfterCounterScope(
                viewItem,
                page,
                0,
                null,
              )
              .then(function () {
                expect(
                  view.resolveUnresolvedReferencesForPage,
                ).toHaveBeenCalledWith(viewItem, page, 0, null);
                expect(
                  view.resolveUnresolvedReferencesForPage.calls.count(),
                ).toBe(1);
                done();
              });
          });
        return adapt_task.newResult(true);
      });
    });

    it("does not requeue a deferred page while draining it", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var page = {};
        var viewItem = { pages: [page] };
        var ref = {
          isResolved: function () {
            return false;
          },
        };
        view.resolvingDeferredReferences = true;
        view.deferredReferencePages = [];
        view.processedDeferredReferencePages = new Map([
          [viewItem, new Set([0])],
        ]);
        view.counterStore = {
          getUnresolvedRefsToPage: function () {
            return [{ spineIndex: 0, refs: [ref] }];
          },
        };

        view.deferReferencesForPage(viewItem, page, 0, null);
        expect(view.deferredReferencePages).toEqual([]);
        done();
        return adapt_task.newResult(true);
      });
    });

    it("drains references cascaded from another deferred page", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var pages = [{ id: "a" }, { id: "b" }, { id: "c" }];
        var viewItem = { pages: pages };
        var ref = {
          isResolved: function () {
            return false;
          },
        };
        view.deferredReferencePages = [];
        view.resolvingDeferredReferences = false;
        view.processedDeferredReferencePages = null;
        view.counterStore = {
          getUnresolvedRefsToPage: function () {
            return [{ refs: [ref] }];
          },
        };
        view.isInCounterResolveScope = function () {
          return false;
        };
        spyOn(view, "resolveUnresolvedReferencesForPage").and.callFake(
          function (item, page, pageIndex) {
            if (pageIndex < pages.length - 1) {
              return view.resolveDeferredReferencesAfterCounterScope(
                item,
                pages[pageIndex + 1],
                pageIndex + 1,
                null,
              );
            }
            return adapt_task.newResult(page);
          },
        );

        view
          .resolveDeferredReferencesAfterCounterScope(
            viewItem,
            pages[0],
            0,
            null,
          )
          .then(function () {
            expect(
              view.resolveUnresolvedReferencesForPage.calls
                .allArgs()
                .map(function (args) {
                  return args[2];
                }),
            ).toEqual([0, 1, 2]);
            expect(view.deferredReferencePages).toEqual([]);
            expect(view.processedDeferredReferencePages).toBeNull();
            done();
          });
        return adapt_task.newResult(true);
      });
    });

    it("does not revisit pages already processed by a deferred drain", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var pages = [{ id: "a" }, { id: "b" }];
        var viewItem = { pages: pages };
        var ref = {
          isResolved: function () {
            return false;
          },
        };
        view.deferredReferencePages = [];
        view.resolvingDeferredReferences = false;
        view.processedDeferredReferencePages = null;
        view.counterStore = {
          getUnresolvedRefsToPage: function () {
            return [{ refs: [ref] }];
          },
        };
        view.isInCounterResolveScope = function () {
          return false;
        };
        spyOn(view, "resolveUnresolvedReferencesForPage").and.callFake(
          function (item, page, pageIndex) {
            return view.resolveDeferredReferencesAfterCounterScope(
              item,
              pages[pageIndex === 0 ? 1 : 0],
              pageIndex === 0 ? 1 : 0,
              null,
            );
          },
        );

        view
          .resolveDeferredReferencesAfterCounterScope(
            viewItem,
            pages[0],
            0,
            null,
          )
          .then(function () {
            expect(
              view.resolveUnresolvedReferencesForPage.calls
                .allArgs()
                .map(function (args) {
                  return args[2];
                }),
            ).toEqual([0, 1]);
            expect(view.deferredReferencePages).toEqual([]);
            expect(view.processedDeferredReferencePages).toBeNull();
            done();
          });
        return adapt_task.newResult(true);
      });
    });

    it("uses the surviving final page when reference resolution removes the current page", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var container = document.createElement("div");
        document.body.appendChild(container);
        var surviving = new adapt_vtree.Page(container, container);
        surviving.spineIndex = 0;
        var removed = new adapt_vtree.Page(
          document.createElement("div"),
          container,
        );
        removed.spineIndex = 0;
        var viewItem = {
          item: { spineIndex: 0 },
          pages: [{}, surviving],
          layoutPositions: [{}, {}],
        };
        view.opf = { spine: [{}] };
        view.counterStore = {
          getUnresolvedRefsToPage: function () {
            return [];
          },
          finishLastPage: jasmine.createSpy(),
        };
        view.isInCounterResolveScope = function () {
          return false;
        };

        view
          .resolveUnresolvedReferencesForPage(viewItem, removed, 2, null)
          .then(function (result) {
            expect(result).toBe(surviving);
            expect(result.isLastPage).toBe(true);
            expect(container.getAttribute("data-vivliostyle-page-index")).toBe(
              "1",
            );
            expect(view.counterStore.finishLastPage).toHaveBeenCalled();
            container.remove();
            done();
          });
        return adapt_task.newResult(true);
      });
    });

    it("skips references discarded after the resolution worklist was captured", function (done) {
      adapt_task.start(function () {
        var view = Object.create(adapt_epub.OPFView.prototype);
        var container = document.createElement("div");
        document.body.appendChild(container);
        var page = new adapt_vtree.Page(container, container);
        page.spineIndex = 0;
        var viewItem = {
          item: { spineIndex: 0 },
          pages: [page],
          layoutPositions: [{}, { page: 1 }],
        };
        var discardedRef = {
          isResolved: function () {
            return false;
          },
        };
        view.opf = { spine: [{}, {}] };
        view.counterStore = {
          getUnresolvedRefsToPage: function () {
            return [{ spineIndex: 1, pageIndex: 5, refs: [discardedRef] }];
          },
          isReferenceTracked: function () {
            return false;
          },
          finishPageAfterLastPage: function () {},
        };
        view.isInCounterResolveScope = function () {
          return false;
        };
        spyOn(view, "getPageViewItem");

        view
          .resolveUnresolvedReferencesForPage(viewItem, page, 0, { page: 1 })
          .then(function (result) {
            expect(result).toBe(page);
            expect(view.getPageViewItem).not.toHaveBeenCalled();
            container.remove();
            done();
          });
        return adapt_task.newResult(true);
      });
    });
  });
  describe("OPFView pagination progress", function () {
    function createFakeView(totalOffsets) {
      var view = Object.create(adapt_epub.OPFView.prototype);
      view.spineItems = [];
      view.paginationProgress = {
        totalOffsetsBySpine: [],
        renderedOffsetsBySpine: [],
        totalOffsetsReady: false,
        lastReportedPages: 0,
        lastReportedFraction: 0,
      };
      view.opf = {
        spine: totalOffsets.map(function (offset, i) {
          return { src: "doc-" + i, spineIndex: i };
        }),
        store: {
          load: function (src) {
            var index = Number(src.replace("doc-", ""));
            return adapt_task.newResult({
              getTotalOffset: function () {
                return totalOffsets[index];
              },
            });
          },
        },
      };
      return view;
    }

    function createFakeViewItem(view, spineIndex, totalOffset) {
      return {
        item: view.opf.spine[spineIndex],
        xmldoc: {
          getTotalOffset: function () {
            return totalOffset;
          },
        },
        instance: {
          getPosition: function () {
            return 0;
          },
        },
        pages: [{ fetchers: [] }],
      };
    }

    var payloads;
    var hook = function (payload) {
      payloads.push(payload);
    };

    beforeEach(function () {
      payloads = [];
      vivliostyle_plugin.registerHook(
        vivliostyle_plugin.HOOKS.PAGINATION_PROGRESS,
        hook,
      );
    });

    afterEach(function () {
      vivliostyle_plugin.removeHook(
        vivliostyle_plugin.HOOKS.PAGINATION_PROGRESS,
        hook,
      );
    });

    it("reports the fraction of the paginated content in a single document", function () {
      var view = createFakeView([100]);
      var viewItem = createFakeViewItem(view, 0, 100);
      view.spineItems[0] = viewItem;

      // A page finished at the half of the document
      viewItem.instance.getPosition = function () {
        return 50;
      };
      view.reportPaginationProgress(viewItem, { page: 1 });
      expect(payloads[0].fraction).toBeCloseTo(0.5, 5);
      expect(payloads[0].pages).toBe(1);

      // The last page finished (no next layout position)
      view.reportPaginationProgress(viewItem, null);
      expect(payloads[1].fraction).toBe(1);
    });

    it("does not report 100% until the last of multiple documents is paginated", function (done) {
      var view = createFakeView([100, 100, 100]);

      adapt_task.start(function () {
        view.collectTotalOffsets().then(function () {
          // Each spine item is loaded and fully paginated in order
          for (var i = 0; i < 3; i++) {
            var viewItem = createFakeViewItem(view, i, 100);
            view.spineItems[i] = viewItem;
            view.reportPaginationProgress(viewItem, null);
          }
          expect(payloads[0].fraction).toBeCloseTo(1 / 3, 5);
          expect(payloads[1].fraction).toBeCloseTo(2 / 3, 5);
          expect(payloads[2].fraction).toBe(1);
          done();
        });
        return adapt_task.newResult(true);
      });
    });

    it("reports the initial render fraction against the whole publication, not just the first document", function (done) {
      var view = createFakeView([100, 100, 100]);
      view.pageRenderCounts = new WeakMap();
      // renderSinglePage() dependencies, stubbed to isolate the collect + report
      view.counterStore = {
        finishPage: function () {},
        takeTargetMoved: function () {
          return false;
        },
        takeChangedTargetTextIds: function () {
          return new Set();
        },
        setCurrentSpinePageOffset: function () {},
      };
      view.isInCounterResolveScope = function () {
        return false;
      };
      view.preparePageCountersForRender = function () {
        return null;
      };
      view.makePage = function () {
        return { spineIndex: 0, offset: 0, fetchers: [] };
      };
      view.resolvePageTypeForRenderSlot = function () {};
      view.finishPageContainer = function (item, page, index) {
        item.pages[index] = page;
      };
      view.maybeRelayoutFollowingPage = function (item, nextPosition) {
        item.layoutPositions[nextPosition.page] = nextPosition;
        return adapt_task.newResult(true);
      };
      view.resolveUnresolvedReferencesForPage = function (viewItem, page) {
        return adapt_task.newResult(page);
      };

      var viewItem = createFakeViewItem(view, 0, 100);
      view.spineItems[0] = viewItem;
      viewItem.layoutPositions = [null];
      viewItem.instance.getPageNumberContextDepth = function () {
        return 0;
      };
      viewItem.instance.pushPageNumberContext = function () {};
      viewItem.instance.removePageFloatLayoutContextOfPreviousLayout =
        function () {};
      viewItem.instance.replacePageFloatLayoutContextOfPreviousLayout =
        function () {};
      viewItem.instance.restorePageNumberContextDepth = function () {};
      // A page finished at the half of the first document
      viewItem.instance.getPosition = function () {
        return 50;
      };
      viewItem.instance.layoutNextPage = function () {
        return adapt_task.newResult({ page: 1 });
      };

      adapt_task.start(function () {
        view.renderSinglePage(viewItem, { page: 0 }).then(function () {
          expect(payloads[0].fraction).toBeCloseTo(1 / 6, 5);
          done();
        });
        return adapt_task.newResult(true);
      });
    });
  });

  describe("built-in style sheets", function () {
    it("are identified by their URLs, not their text, in the style cache key", function (done) {
      var store = new adapt_epub.EPUBDocStore();
      var docUrl = "https://example.com/book/chapter1.html";
      var doc = new DOMParser().parseFromString(
        "<html xmlns='http://www.w3.org/1999/xhtml'><head><style>p{color:red}</style></head><body><p>x</p></body></html>",
        "application/xhtml+xml",
      );

      adapt_task.start(function () {
        store.addDocument(docUrl, doc).then(function () {
          var style = store.styleByDocURL[docUrl];
          var key = Object.keys(store.styleByKey).find(function (key) {
            return store.styleByKey[key] === style;
          });
          expect(key).toContain(
            adapt_base.builtinResourceBaseURL + "user-agent-base.css",
          );
          expect(key).not.toContain("@counter-style");
          expect(key).toContain("p{color:red}");
          done();
        });
        return adapt_task.newResult(true);
      });
    });
  });

  describe("built-in user-agent.xml", function () {
    var preprocessHook;

    beforeEach(function () {
      preprocessHook = jasmine.createSpy("preprocessHook");
      vivliostyle_plugin.registerHook(
        vivliostyle_plugin.HOOKS.PREPROCESS_SINGLE_DOCUMENT,
        preprocessHook,
      );
    });

    afterEach(function () {
      vivliostyle_plugin.removeHook(
        vivliostyle_plugin.HOOKS.PREPROCESS_SINGLE_DOCUMENT,
        preprocessHook,
      );
    });

    it("is created from the embedded source without fetch() or document processing", function (done) {
      // fetch() would be blocked by a Content-Security-Policy, and the
      // templates are not a document that plugins or style sheets given to
      // the viewer apply to.
      spyOn(window, "fetch").and.callThrough();
      var viewerCss = "data:text/css,div%7Bmargin:1em%7D";
      var store = new adapt_epub.EPUBDocStore([{ url: viewerCss }]);
      store.triggerSingleDocumentPreprocessing = true;
      var url = adapt_base.userAgentXmlURL;

      // Two loads in concurrent tasks share one fetcher.
      var results = [];
      var check = function () {
        if (results.length < 2) {
          return;
        }
        var xmldoc = results[0];
        expect(window.fetch).not.toHaveBeenCalled();
        expect(preprocessHook).not.toHaveBeenCalled();
        expect(results[1]).toBe(xmldoc);
        expect(store.fetch(url)).toBeNull();
        expect(xmldoc.url).toBe(url);
        expect(store.get(url + "#footnote")).toBe(xmldoc);
        expect(xmldoc.getElement(url + "#footnote")).not.toBeNull();
        expect(xmldoc.getElement(url + "#table-cell")).not.toBeNull();

        var style = store.getStyleForDoc(xmldoc);
        expect(style).toBeDefined();
        var key = Object.keys(store.styleByKey).find(function (key) {
          return store.styleByKey[key] === style;
        });
        expect(key).toContain(url);
        expect(key).not.toContain(viewerCss);
        expect(key).not.toContain("user-agent-base.css");
        done();
      };
      ["#footnote", "#table-cell"].forEach(function (fragment) {
        adapt_task.start(function () {
          return store.load(url + fragment).thenAsync(function (xmldoc) {
            results.push(xmldoc);
            check();
            return adapt_task.newResult(true);
          });
        });
      });
    });
  });

  describe("distinguishDocumentCopies", function () {
    it("gives documents listed more than once their own URLs", function () {
      const urls = ["a.html", "b.html", "a.html#x", "a.html"];
      const copies = adapt_epub
        .distinguishDocumentCopies(urls.map((url, index) => ({ url, index })))
        .map(({ url }) => url);
      expect(copies).toEqual([
        "a.html",
        "b.html",
        "a.html?viv-copy=2#x",
        "a.html?viv-copy=3",
      ]);
      expect(copies.map((url) => adapt_base.getInternalURLSuffix(url))).toEqual(
        ["", "", "", "?viv-copy=3"],
      );
    });
  });
});
