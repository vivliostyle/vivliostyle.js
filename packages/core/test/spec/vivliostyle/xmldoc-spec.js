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
import * as adapt_xmldoc from "../../../src/vivliostyle/xml-doc";

describe("xml-doc", function () {
  describe("XMLDocHolder", function () {
    var url = "foobar";

    it("uses the language in a meta element (Issue #2530)", function () {
      const lang = (attributes, content) =>
        new adapt_xmldoc.XMLDocHolder(
          null,
          url,
          new DOMParser().parseFromString(
            `<html ${attributes}><meta http-equiv="Content-Language" content="${content}">`,
            "text/html",
          ),
        ).lang;
      expect(lang("", " ja ")).toBe("ja");
      expect(lang('lang="en"', "ja")).toBe("en");
      expect(lang('lang=""', "ja")).toBe("");
      expect(lang("", "ja,en")).toBe(null);
      expect(lang("", "ja ,en")).toBe(null);
      expect(lang("", "")).toBe(null);
    });

    describe("getElement", function () {
      it("returns an element if there is one with the specified ID", function () {
        var doc = new DOMParser().parseFromString(
          "<foo><bar id='baz'></bar></foo>",
          "text/xml",
        );
        var holder = new adapt_xmldoc.XMLDocHolder(null, url, doc);

        var e = holder.getElement("foobar#baz");
        expect(e instanceof Element).toBe(true);
      });

      it("returns an anchor element with the specified name", function () {
        var doc = new DOMParser().parseFromString(
          "<html><head></head><body><input name='baz'><a name='baz'></a><input name='qux'></body></html>",
          "text/html",
        );
        var holder = new adapt_xmldoc.XMLDocHolder(null, url, doc);

        var e = holder.getElement("foobar#baz");
        expect(e.localName).toBe("a");
        // The names of other elements are not link targets.
        expect(holder.getElement("foobar#qux")).toBeFalsy();
      });

      it("returns null if nothing found", function () {
        var doc = new DOMParser().parseFromString(
          "<foo><bar></bar></foo>",
          "text/xml",
        );
        var holder = new adapt_xmldoc.XMLDocHolder(null, url, doc);

        var e = holder.getElement("foobar#baz");
        expect(e).toBeFalsy();
      });

      it("returns an element for a stored alias URL of the same document", function () {
        var doc = new DOMParser().parseFromString(
          "<foo><bar id='baz'></bar></foo>",
          "text/xml",
        );
        var holder;
        var store = {
          get: function (requestedUrl) {
            return requestedUrl === "http://example.com/doc.html"
              ? holder
              : null;
          },
        };
        holder = new adapt_xmldoc.XMLDocHolder(
          store,
          "http://example.com/doc",
          doc,
        );

        var e = holder.getElement("http://example.com/doc.html#baz");
        expect(e instanceof Element).toBe(true);
      });

      it("returns an element by the id generated for a CSS bookmark", function () {
        var doc = new DOMParser().parseFromString(
          "<foo><bar></bar><baz></baz></foo>",
          "text/xml",
        );
        var holder = new adapt_xmldoc.XMLDocHolder(null, url, doc);
        var baz = doc.querySelector("baz");
        var id = adapt_base.bookmarkIdPrefix + holder.getElementOffset(baz);

        // Not found unless the id is generated for the element.
        expect(holder.getElement("foobar#" + id)).toBeFalsy();

        adapt_base.setGeneratedId(baz, id);
        expect(holder.getElement("foobar#" + id)).toBe(baz);
        // The generated id is not set on the source element.
        expect(baz.hasAttribute("id")).toBe(false);
        // A suffix added to avoid an id used in the document is accepted.
        adapt_base.setGeneratedId(baz, id + "-1");
        expect(holder.getElement("foobar#" + id + "-1")).toBe(baz);
        expect(holder.getElement("foobar#" + id)).toBeFalsy();
        // An id with a wrong offset is not resolved.
        expect(
          holder.getElement("foobar#" + adapt_base.bookmarkIdPrefix + "0"),
        ).toBeFalsy();
      });
    });

    describe("baseURL and resolveURL", function () {
      var docURL = "http://example.com/book/index.html";

      function holderFor(html) {
        var doc = new DOMParser().parseFromString(html, "text/html");
        return new adapt_xmldoc.XMLDocHolder(null, docURL, doc);
      }

      it("uses the document URL without a base element", function () {
        var holder = holderFor("<p>no base</p>");
        expect(holder.baseURL).toBe(docURL);
        expect(holder.resolveURL("img/a.png")).toBe(
          "http://example.com/book/img/a.png",
        );
      });

      it("resolves the href of the first base element with an href against the document URL", function () {
        var holder = holderFor(
          "<head><base target='_blank'><base href='assets/'>" +
            "<base href='other/'></head><body><img src='a.png'></body>",
        );
        expect(holder.baseURL).toBe("http://example.com/book/assets/");
        expect(holder.resolveURL("a.png")).toBe(
          "http://example.com/book/assets/a.png",
        );
        expect(holder.resolveURL("../b.png")).toBe(
          "http://example.com/book/b.png",
        );
        expect(holder.resolveURL("/c.png")).toBe("http://example.com/c.png");
        expect(holder.resolveURL("https://example.org/d.png")).toBe(
          "https://example.org/d.png",
        );
      });

      it("keeps fragment-only URLs in the document", function () {
        var holder = holderFor(
          "<head><base href='http://example.org/'></head><body></body>",
        );
        expect(holder.baseURL).toBe("http://example.org/");
        expect(holder.resolveURL("#note")).toBe(docURL + "#note");
        expect(holder.resolveURL("chap2.html#note")).toBe(
          "http://example.org/chap2.html#note",
        );
      });

      it("ignores a base URL that cannot be used", function () {
        expect(
          holderFor("<head><base href='javascript:void(0)'></head>").baseURL,
        ).toBe(docURL);
        expect(
          holderFor("<head><base href='data:text/plain,a'></head>").baseURL,
        ).toBe(docURL);
        expect(holderFor("<head><base href=''></head>").baseURL).toBe(docURL);
        expect(
          holderFor("<head><base href='https://[bad]/'></head>").baseURL,
        ).toBe(docURL);
      });

      it("normalizes the base URL", function () {
        var holder = holderFor("<head><base href='sub/..'></head>");
        expect(holder.baseURL).toBe("http://example.com/book/");
        expect(holder.resolveURL("a.png")).toBe(
          "http://example.com/book/a.png",
        );
        expect(holderFor("<head><base href='..'></head>").baseURL).toBe(
          "http://example.com/",
        );
        expect(holderFor("<head><base href='?v=2'></head>").baseURL).toBe(
          docURL + "?v=2",
        );
      });

      it("keeps a root-relative base URL within the WPT mirror", function () {
        var doc = new DOMParser().parseFromString(
          "<head><base href='/css/support/'></head>",
          "text/html",
        );
        var holder = new adapt_xmldoc.XMLDocHolder(
          null,
          "https://raw.githack.com/web-platform-tests/wpt/master/css/a/test.html",
          doc,
        );
        expect(holder.baseURL).toBe(
          "https://raw.githack.com/web-platform-tests/wpt/master/css/support/",
        );
      });

      it("finds the base element in an XHTML document", function () {
        var doc = new DOMParser().parseFromString(
          "<html xmlns='http://www.w3.org/1999/xhtml'><head>" +
            "<base href='assets/'/></head><body/></html>",
          "application/xhtml+xml",
        );
        var holder = new adapt_xmldoc.XMLDocHolder(null, docURL, doc);
        expect(holder.baseURL).toBe("http://example.com/book/assets/");
      });

      it("resolves URLs in a source document with resolveURLInDocument", function () {
        var holder = holderFor(
          "<head><base href='assets/'></head><body></body>",
        );
        expect(
          adapt_xmldoc.resolveURLInDocument("script.js", holder.document),
        ).toBe("http://example.com/book/assets/script.js");
        expect(adapt_xmldoc.getXMLDocHolder(holder.document)).toBe(holder);
        // A document without a holder resolves against its own base URL.
        var otherDoc = new DOMParser().parseFromString("<p></p>", "text/html");
        expect(adapt_xmldoc.resolveURLInDocument("script.js", otherDoc)).toBe(
          new URL("script.js", otherDoc.baseURI).href,
        );
      });
    });
  });

  describe("addBaseToSrcdoc", function () {
    const baseURL = 'https://example.com/a/b.html?x=1&y="2"';

    it("adds the base URL of the document", function () {
      for (const srcdoc of [
        "<!doctype html><img src='c.png'>",
        "<base target='_blank'><img src='c.png'>",
      ]) {
        const result = adapt_xmldoc.addBaseToSrcdoc(srcdoc, baseURL);
        expect(result.endsWith(srcdoc)).toBe(true);
        const doc = new DOMParser().parseFromString(result, "text/html");
        expect(doc.querySelector("base").getAttribute("href")).toBe(baseURL);
      }
    });

    it("leaves plain text and content with a base element as they are", function () {
      for (const srcdoc of [
        "",
        "text",
        "<base href='https://example.org/'><img src='c.png'>",
        "<!doctype html><BASE\nhref='https://example.org/'>",
      ]) {
        expect(adapt_xmldoc.addBaseToSrcdoc(srcdoc, baseURL)).toBe(srcdoc);
      }
    });
  });

  describe("parseAndReturnNullIfError", function () {
    it("uses a parser passed by an optional argument", function () {
      var parser = { parseFromString: function () {} };
      spyOn(parser, "parseFromString");

      adapt_xmldoc.parseAndReturnNullIfError("<test>", "text/xml", parser);

      expect(parser.parseFromString).toHaveBeenCalledWith("<test>", "text/xml");
    });

    it("returns a Document object when no error occurs", function () {
      var d = adapt_xmldoc.parseAndReturnNullIfError(
        "<a>a<b></b></a>",
        "text/xml",
      );

      expect(d).toBeTruthy();
      expect(d.documentElement.localName).toBe("a");
      expect(d.documentElement.childNodes.length).toBe(2);
      expect(d.documentElement.firstChild.textContent).toBe("a");
      expect(d.documentElement.childNodes[1].localName).toBe("b");
    });

    it("returns null when a parse error occurs", function () {
      expect(adapt_xmldoc.parseAndReturnNullIfError("<test", "text/xml")).toBe(
        null,
      );
      expect(
        adapt_xmldoc.parseAndReturnNullIfError("<test><t></test>", "text/xml"),
      ).toBe(null);
    });

    it("returns null when a parsererror element is nested in the document", function () {
      // A lowercase "<!doctype html>" parsed as XML produces a parsererror
      // element nested inside <body>, not as a direct child of the
      // documentElement, so it must be detected anywhere in the document.
      // (Issue #2101)
      var parsererrorDoc = new DOMParser().parseFromString(
        "<html><body><div><parsererror>error</parsererror></div></body></html>",
        "text/xml",
      );
      var stubParser = {
        parseFromString: function () {
          return parsererrorDoc;
        },
      };

      expect(
        adapt_xmldoc.parseAndReturnNullIfError(
          "<test>",
          "text/xml",
          stubParser,
        ),
      ).toBe(null);
    });

    it("returns a Document for HTML containing a literal parsererror element", function () {
      // HTML parsing never generates a parsererror element, so a literal
      // "<parsererror>" in the source must not be treated as a parse error.
      // (Issue #2101)
      var parsererrorDoc = new DOMParser().parseFromString(
        "<html><body><div><parsererror>content</parsererror></div></body></html>",
        "text/html",
      );
      var stubParser = {
        parseFromString: function () {
          return parsererrorDoc;
        },
      };

      var d = adapt_xmldoc.parseAndReturnNullIfError(
        "<test>",
        "text/html",
        stubParser,
      );
      expect(d).toBeTruthy();
      expect(d.querySelector("parsererror")).toBeTruthy();
    });
  });

  describe("parseXMLResource", function () {
    it("returns an already parsed Document if present", function (done) {
      var docStore = adapt_xmldoc.newXMLDocStore();
      var result = adapt_xmldoc.parseXMLResource(
        { responseXML: document },
        docStore,
      );
      result.then(function (docHolder) {
        expect(docHolder.document).toBe(document);
        done();
      });
    });

    it("uses given contentType to parse the source", function (done) {
      var htmlText = "<html></html>";
      var doneHtml = false,
        doneXml = false,
        doneSvg = false;
      function complete() {
        if (doneHtml && doneXml && doneSvg) {
          done();
        }
      }

      var docStore = adapt_xmldoc.newXMLDocStore();
      var result = adapt_xmldoc.parseXMLResource(
        { responseText: htmlText, contentType: "text/html" },
        docStore,
      );
      result.then(function (docHolder) {
        var doc = docHolder.document;
        expect(doc.documentElement.namespaceURI).toBe(adapt_base.NS.XHTML);
        doneHtml = true;
        complete();
      });

      docStore = adapt_xmldoc.newXMLDocStore();
      result = adapt_xmldoc.parseXMLResource(
        { responseText: htmlText, contentType: "text/xml" },
        docStore,
      );
      result.then(function (docHolder) {
        var doc = docHolder.document;
        expect(doc.documentElement.namespaceURI).toBe(null);
        expect(doc.documentElement.localName).toBe("html");
        doneXml = true;
        complete();
      });

      docStore = adapt_xmldoc.newXMLDocStore();
      result = adapt_xmldoc.parseXMLResource(
        { responseText: "<svg></svg>", contentType: "image/svg+xml" },
        docStore,
      );
      result.then(function (docHolder) {
        var doc = docHolder.document;
        expect(doc.documentElement.localName).toBe("svg");
        doneSvg = true;
        complete();
      });
    });

    it("can parse application/*+xml source as an XML", function (done) {
      var docStore = adapt_xmldoc.newXMLDocStore();
      var result = adapt_xmldoc.parseXMLResource(
        { responseText: "<foo></foo>", contentType: "application/foo+xml" },
        docStore,
      );
      result.then(function (docHolder) {
        var doc = docHolder.document;
        expect(doc.documentElement.localName).toBe("foo");
        done();
      });
    });

    it("can infer contentType from file extension", function (done) {
      var htmlText = "<html></html>";
      var doneHtml = false,
        doneXml = false,
        doneSvg = false;
      function complete() {
        if (doneHtml && doneXml && doneSvg) {
          done();
        }
      }

      var docStore = adapt_xmldoc.newXMLDocStore();
      var result = adapt_xmldoc.parseXMLResource(
        { responseText: htmlText, contentType: null, url: "foo.html" },
        docStore,
      );
      result.then(function (docHolder) {
        var doc = docHolder.document;
        expect(doc.documentElement.namespaceURI).toBe(adapt_base.NS.XHTML);
        doneHtml = true;
        complete();
      });

      docStore = adapt_xmldoc.newXMLDocStore();
      result = adapt_xmldoc.parseXMLResource(
        {
          responseText: htmlText,
          contentType: null,
          url: "foo.xml",
        },
        docStore,
      );
      result.then(function (docHolder) {
        var doc = docHolder.document;
        expect(doc.documentElement.namespaceURI).toBe(null);
        expect(doc.documentElement.localName).toBe("html");
        doneXml = true;
        complete();
      });

      docStore = adapt_xmldoc.newXMLDocStore();
      result = adapt_xmldoc.parseXMLResource(
        {
          responseText: "<svg></svg>",
          contentType: null,
          url: "foo.svg",
        },
        docStore,
      );
      result.then(function (docHolder) {
        var doc = docHolder.document;
        expect(doc.documentElement.localName).toBe("svg");
        doneSvg = true;
        complete();
      });
    });

    it("assumes XML if contentType and file extension are both unavailable, but treats the document as HTML or SVG if the root element's localName is html or svg and namespaceURI is absent", function (done) {
      var doneXml = false,
        doneHtml = false,
        doneSvg = false;
      function complete() {
        if (doneHtml && doneXml && doneSvg) {
          done();
        }
      }

      var docStore = adapt_xmldoc.newXMLDocStore();
      var result = adapt_xmldoc.parseXMLResource(
        { responseText: "<foo></foo>", contentType: null, url: "foo/" },
        docStore,
      );
      result.then(function (docHolder) {
        var doc = docHolder.document;
        expect(doc.documentElement.namespaceURI).toBe(null);
        expect(doc.documentElement.localName).toBe("foo");
        doneXml = true;
        complete();
      });

      docStore = adapt_xmldoc.newXMLDocStore();
      result = adapt_xmldoc.parseXMLResource(
        { responseText: "<html></html>", contentType: null, url: "foo/" },
        docStore,
      );
      result.then(function (docHolder) {
        var doc = docHolder.document;
        expect(doc.documentElement.namespaceURI).toBe(adapt_base.NS.XHTML);
        doneHtml = true;
        complete();
      });

      docStore = adapt_xmldoc.newXMLDocStore();
      result = adapt_xmldoc.parseXMLResource(
        { responseText: "<svg></svg>", contentType: null, url: "foo/" },
        docStore,
      );
      result.then(function (docHolder) {
        var doc = docHolder.document;
        expect(doc.documentElement.localName).toBe("svg");
        doneSvg = true;
        complete();
      });
    });

    it("returns a non-null XMLDocHolder for an empty response body", function (done) {
      var docStore = adapt_xmldoc.newXMLDocStore();
      var result = adapt_xmldoc.parseXMLResource(
        { responseText: "", contentType: "text/html", url: "blank.html" },
        docStore,
      );
      result.then(function (docHolder) {
        expect(docHolder).not.toBeNull();
        expect(docHolder.document).not.toBeNull();
        done();
      });
    });

    it("returns null for a null response body (fetch failure)", function (done) {
      var docStore = adapt_xmldoc.newXMLDocStore();
      var result = adapt_xmldoc.parseXMLResource(
        {
          responseText: null,
          responseXML: null,
          contentType: null,
          url: "blank.html",
        },
        docStore,
      );
      result.then(function (docHolder) {
        expect(docHolder).toBeNull();
        done();
      });
    });
  });
});
