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

import * as adapt_base from "../../../src/vivliostyle/base";
import * as adapt_net from "../../../src/vivliostyle/net";
import * as adapt_task from "../../../src/vivliostyle/task";
import * as adapt_taskutil from "../../../src/vivliostyle/task-util";
import * as adapt_xmldoc from "../../../src/vivliostyle/xml-doc";

describe("net", function () {
  describe("fetchFromURL", function () {
    it("fetches a data:text/html, URL and parses as an empty HTML document", function (done) {
      var docStore = adapt_xmldoc.newXMLDocStore();

      adapt_task.start(function () {
        adapt_net
          .fetchFromURL("data:text/html,", adapt_net.FetchResponseType.DOCUMENT)
          .then(function (response) {
            expect(response.status).toBe(200);
            expect(response.contentType).toContain("text/html");

            adapt_xmldoc
              .parseXMLResource(response, docStore)
              .then(function (docHolder) {
                expect(docHolder).not.toBeNull();
                expect(docHolder.document.documentElement.namespaceURI).toBe(
                  adapt_base.NS.XHTML,
                );
                expect(docHolder.document.body).not.toBeNull();
                done();
              });
          });
        return adapt_task.newResult(true);
      });
    });
  });

  describe("decodeText (Issue #2525)", function () {
    // `.\u5e73{}` in the encodings
    const bytes = (prefix, code) =>
      Uint8Array.from([
        ...Array.from(prefix + ".", (c) => c.charCodeAt(0)),
        ...code,
      ]).buffer;
    const sjis = [0x95, 0xbd];
    const euc = [0xca, 0xbf];
    const utf8 = [0xe5, 0xb9, 0xb3];
    const lastCharacter = (buffer, contentType, fallback) =>
      adapt_net.decodeText(buffer, contentType, fallback).text.at(-1);

    it("uses the declaration in the file", function () {
      for (const prefix of [
        '@charset "Shift_JIS";',
        '<?xml version="1.0" encoding="Shift_JIS"?><html>',
        '<html><head><meta charset="shift_jis">',
        '<!-- x --><HTML><META http-equiv="Content-Type" content="text/html; charset=Shift_JIS">',
      ]) {
        const buffer = bytes(prefix, sjis);
        const { text, encoding } = adapt_net.decodeText(buffer, "text/html");
        expect(text)
          .withContext(prefix)
          .toBe(prefix + ".平");
        expect(encoding).toBe("shift_jis");
        expect(lastCharacter(buffer, null, "euc-jp")).toBe("平");
      }
    });

    it("ignores comments, and meta elements in XML", function () {
      const comment = '<!-- <meta charset="Shift_JIS"> -->';
      const buffer = bytes(comment + '<meta charset="euc-jp">', euc);
      expect(lastCharacter(buffer, "text/html")).toBe("平");
      const xml = bytes('<html><meta charset="Shift_JIS"/>', utf8);
      expect(lastCharacter(xml, "application/xhtml+xml")).toBe("平");
    });

    it("prefers a meta element to an XML declaration in HTML", function () {
      const prefix =
        '<?xml version="1.0" encoding="Shift_JIS"?><meta charset="euc-jp">';
      expect(lastCharacter(bytes(prefix, euc), "text/html")).toBe("平");
      expect(lastCharacter(bytes(prefix, sjis), "text/xml")).toBe("平");
    });

    it("skips unknown encodings", function () {
      const buffer = bytes('@charset "Shift_JIS";', sjis);
      expect(lastCharacter(buffer, "text/css; charset=x-y")).toBe("平");
      const unknown = bytes('@charset "x-y";', euc);
      expect(lastCharacter(unknown, "text/css", "euc-jp")).toBe("平");
    });

    it("prefers the HTTP header to the declaration", function () {
      const buffer = bytes('@charset "Shift_JIS";', euc);
      expect(lastCharacter(buffer, "text/css; charset=EUC-JP")).toBe("平");
      expect(lastCharacter(buffer, 'text/css;charset="euc-jp"')).toBe("平");
    });

    it("uses UTF-16 in the HTTP header", function () {
      const { encoding } = adapt_net.decodeText(
        bytes('@charset "utf-16";', utf8),
        "text/css; charset=utf-16",
      );
      expect(encoding).toBe("utf-16le");
    });

    it("prefers the byte order mark to the HTTP header", function () {
      const header = "text/css; charset=Shift_JIS";
      const bom = String.fromCharCode(0xef, 0xbb, 0xbf);
      expect(adapt_net.decodeText(bytes(bom, utf8), header).text).toBe(".平");
      const le = Uint8Array.from([0xff, 0xfe, 0x73, 0x5e]).buffer;
      expect(adapt_net.decodeText(le, header).text).toBe("平");
      const be = Uint8Array.from([0xfe, 0xff, 0x5e, 0x73]).buffer;
      expect(adapt_net.decodeText(be, header).text).toBe("平");
    });

    it("uses the fallback encoding, or UTF-8", function () {
      expect(lastCharacter(bytes("", euc), "text/css", "euc-jp")).toBe("平");
      expect(lastCharacter(bytes("", utf8), "text/css")).toBe("平");
      expect(lastCharacter(bytes("", utf8), "text/css; charset=x-y")).toBe(
        "平",
      );
      // A file with this declaration cannot be in UTF-16
      for (const label of ["utf-16", "unicode", " UTF-16BE "]) {
        expect(lastCharacter(bytes(`@charset "${label}";`, utf8))).toBe("平");
      }
      expect(adapt_net.decodeText(new ArrayBuffer(0), null).text).toBe("");
    });
  });

  describe("loadElement", function () {
    it("sets the alt attribute also when it is empty (Issue #2786)", function (done) {
      const src = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
      const expected = { "": "", text: "text", none: null };
      const elems = Object.keys(expected).map(() => new Image());
      adapt_task.start(function () {
        const fetchers = Object.keys(expected).map((alt, i) =>
          adapt_net.loadElement(elems[i], src, expected[alt]),
        );
        adapt_taskutil.waitForFetchers(fetchers).then(function () {
          expect(elems.map((elem) => elem.getAttribute("alt"))).toEqual(
            Object.values(expected),
          );
          done();
        });
        return adapt_task.newResult(true);
      });
    });

    for (const [name, attribute] of [
      ["object", "data"],
      ["embed", "src"],
    ]) {
      const load = (
        attributes,
        insert = (elem) => document.body.appendChild(elem),
      ) =>
        new Promise((resolve) => {
          const elem = document.createElement(name);
          for (const key in attributes) {
            elem.setAttribute(key, attributes[key]);
          }
          adapt_task.start(() => {
            const fetcher = adapt_net.loadElement(elem);
            insert(elem);
            return fetcher.get().thenAsync((type) => {
              elem.remove();
              resolve(type);
              return adapt_task.newResult(true);
            });
          });
        });

      it(`does not wait for a missing file of an ${name} element (Issue #2788)`, async function () {
        // Browsers may report it as loaded.
        expect(["load", "error"]).toContain(
          await load({ [attribute]: "/no-such-file.html" }),
        );
      });

      it(`does not wait for an unsupported type of an ${name} element (Issue #2995)`, async function () {
        // The type of the resource
        expect(
          await load({ [attribute]: "data:application/x-unknown,text" }),
        ).toBe("error");
        // The specified type
        expect(
          await load({
            [attribute]: "data:text/html,text",
            type: "application/x-shockwave-flash",
          }),
        ).toBe("error");
      });

      it(`waits for the supported types of an ${name} element`, async function () {
        for (const type of [
          "text/html; charset=utf-8",
          "image/svg+xml",
          "application/xhtml+xml",
          "application/xml",
          // WebKit does not display Ogg files.
          ...(adapt_base.browserType === "webkit" ? [] : ["application/ogg"]),
        ]) {
          expect(
            await load({
              [attribute]: `data:${type},<svg xmlns="http://www.w3.org/2000/svg"/>`,
            }),
          )
            .withContext(type)
            .toBe("load");
        }
      });

      it(`does not miss an early event of an ${name} element (Issue #2995)`, async function () {
        const type = await load(
          { [attribute]: "data:text/html,text" },
          (elem) => elem.dispatchEvent(new Event("load")),
        );
        expect(type).toBe("load");
      });

      it(`waits for an ${name} element if the type of the response may be wrong`, async function () {
        const fetch = spyOn(window, "fetch");
        for (const [status, contentType, type] of [
          // e.g. a server that does not allow the method HEAD
          [405, "application/x-unknown", ""],
          [200, "application/octet-stream", ""],
          // The type attribute has priority.
          [200, "application/x-unknown", "text/html"],
        ]) {
          const response = new Response(null, {
            status,
            headers: { "Content-Type": contentType },
          });
          fetch.calls.reset();
          fetch.and.resolveTo(response);
          expect(await load({ [attribute]: "data:text/html,text", type }))
            .withContext(`${status} ${contentType} ${type}`)
            .toBe("load");
          expect(fetch).toHaveBeenCalledTimes(1);
        }
      });
    }
  });
});
