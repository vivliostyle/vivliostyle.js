/**
 * Copyright 2013 Google, Inc.
 * Copyright 2015 Daishinsha Inc.
 * Copyright 2018 Vivliostyle Foundation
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
 *
 * @fileoverview Epub - Deal with META-INF/ and .opf files in EPUB container.
 */
import * as Asserts from "./asserts";
import * as Base from "./base";
import * as CFI from "./cfi";
import * as CmykStore from "./cmyk-store";
import * as Constants from "./constants";
import * as Counters from "./counters";
import * as Css from "./css";
import * as CssCascade from "./css-cascade";
import * as CssParser from "./css-parser";
import * as CssTokenizer from "./css-tokenizer";
import * as Exprs from "./exprs";
import * as Font from "./font";
import * as Logging from "./logging";
import * as Net from "./net";
import * as OPS from "./ops";
import * as Plugin from "./plugin";
import * as SemanticFootnote from "./semantic-footnote";
import * as Task from "./task";
import * as TaskUtil from "./task-util";
import * as Toc from "./toc";
import * as Vgen from "./vgen";
import * as Vtree from "./vtree";
import * as XmlDoc from "./xml-doc";

function cloneCounterValues(
  counters: CssCascade.CounterValues,
): CssCascade.CounterValues {
  const result = {} as CssCascade.CounterValues;
  Object.keys(counters).forEach((name) => {
    result[name] = Array.from(counters[name]);
  });
  return result;
}

function clonePageGroupPageCounts(source: {
  [pageType: string]: Map<Element, number>;
}): {
  [pageType: string]: Map<Element, number>;
} {
  const cloned = Object.create(null) as {
    [pageType: string]: Map<Element, number>;
  };
  Object.keys(source).forEach((pageType) => {
    cloned[pageType] = new Map(source[pageType]);
  });
  return cloned;
}

function shouldSkipHeadForWebPub(url: string): boolean {
  return (
    /\.(x?html?|xht|svg)(?:[#?]|$)/i.test(url) ||
    /^(?:about:|data:|blob:)/i.test(Base.stripFragment(url))
  );
}

function encodeURLPath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

export type Position = {
  spineIndex: number;
  pageIndex: number;
  offsetInItem: number;
};

export class EPUBDocStore extends OPS.OPSDocStore {
  plainXMLStore: XmlDoc.XMLDocStore;
  jsonStore: Net.JSONStore;
  opfByURL: { [key: string]: OPFDoc } = {};
  primaryOPFByEPubURL: { [key: string]: OPFDoc } = {};
  deobfuscators: { [key: string]: (p1: Blob) => Task.Result<Blob> } = {};
  documents: { [key: string]: Task.Result<XmlDoc.XMLDocHolder | null> } = {};

  private constructor(
    authorStyleSheets: OPS.StyleSheetParam[] | null = null,
    userStyleSheets: OPS.StyleSheetParam[] | null = null,
  ) {
    super(null, authorStyleSheets, userStyleSheets);
    this.fontDeobfuscator = this.makeDeobfuscatorFactory();
    this.plainXMLStore = XmlDoc.newXMLDocStore();
    this.jsonStore = Net.newJSONStore();
  }

  static create(
    authorStyleSheets: OPS.StyleSheetParam[] | null,
    userStyleSheets: OPS.StyleSheetParam[] | null,
  ): Task.Result<EPUBDocStore> {
    const store = new EPUBDocStore(authorStyleSheets, userStyleSheets);
    store.triggerSingleDocumentPreprocessing = true;
    return Task.newResult(store);
  }

  makeDeobfuscatorFactory():
    ((p1: string) => ((p1: Blob) => Task.Result<Blob>) | null) | null {
    return (url: string): ((p1: Blob) => Task.Result<Blob>) | null => {
      return this.deobfuscators[url];
    };
  }

  loadAsPlainXML(
    url: string,
    opt_required?: boolean,
    opt_message?: string,
  ): Task.Result<XmlDoc.XMLDocHolder> {
    return this.plainXMLStore.load(
      url,
      opt_required,
      opt_message,
    ) as Task.Result<XmlDoc.XMLDocHolder>;
  }

  startLoadingAsPlainXML(url: string): void {
    this.plainXMLStore.fetch(url);
  }

  loadAsJSON(
    url: string,
    opt_required?: boolean,
    opt_message?: string,
  ): Task.Result<Base.JSON> {
    return this.jsonStore.load(url, opt_required, opt_message);
  }

  loadWebPubManifest(url: string, frame: Task.Frame<OPFDoc | null>): void {
    this.loadAsJSON(url, true).then((manifestObj) => {
      if (!manifestObj) {
        this.reportLoadError(url);
        frame.finish(null);
        return;
      }
      OPFDoc.fromWebPubManifest(this, url, manifestObj, undefined, url).then(
        (opf) => {
          frame.finish(opf);
        },
      );
    });
  }

  loadPubDoc(url: string): Task.Result<OPFDoc | null> {
    const frame: Task.Frame<OPFDoc | null> = Task.newFrame("loadPubDoc");

    if (/\.opf(?:[#?]|$)/i.test(url)) {
      // EPUB OPF
      const [, pubURL, root] = url.match(/^((?:.*\/)?)([^/]*)$/);
      this.loadOPF(pubURL, root).thenFinish(frame);
    } else if (/\.json(?:ld)?(?:[#?]|$)/i.test(url)) {
      // Web Publication Manifest
      this.loadWebPubManifest(url, frame);
    } else if (shouldSkipHeadForWebPub(url)) {
      // Web Publication primary entry (X)HTML
      // Skip HEAD request for known document URLs and special schemes.
      // Browsers reject non-GET methods for data: and blob: URLs.
      this.loadWebPub(url).then((opf) => {
        if (opf) {
          frame.finish(opf);
          return;
        }
        // These URLs cannot be the root of an unzipped EPUB container.
        this.reportLoadError(url);
        frame.finish(null);
      });
    } else {
      // For ambiguous URLs (no recognized extension), use HEAD to check
      // content type and availability before loading.
      Net.fetchFromURL(url, undefined, "HEAD").then((response) => {
        if (response.status >= 400) {
          // This url can be the root of an unzipped EPUB.
          this.loadEPUBDoc(url).then((opf) => {
            if (opf) {
              frame.finish(opf);
              return;
            }
            Logging.logger.error(
              `Failed to fetch a source document from ${url} (${response.status}${
                response.statusText ? " " + response.statusText : ""
              })`,
            );
            frame.finish(null);
          });
        } else {
          if (
            !response.status &&
            !response.responseXML &&
            !response.responseText &&
            !response.responseBlob &&
            !response.contentType
          ) {
            // Empty response
            if (/\/[^/.]+(?:[#?]|$)/.test(url)) {
              // Adding trailing "/" may solve the problem.
              url = url.replace(/([#?]|$)/, "/$1");
            } else {
              // Ignore empty response of HEAD request, it may become OK with GET request.
            }
          }
          if (response.contentType == "application/oebps-package+xml") {
            // EPUB OPF (served with OPF content type but without .opf extension)
            const [, pubURL, root] = url.match(/^((?:.*\/)?)([^/]*)$/);
            this.loadOPF(pubURL, root).thenFinish(frame);
          } else if (
            response.contentType == "application/ld+json" ||
            response.contentType == "application/webpub+json" ||
            response.contentType == "application/audiobook+json" ||
            response.contentType == "application/json"
          ) {
            // Web Publication Manifest (served with JSON content type)
            this.loadWebPubManifest(url, frame);
          } else {
            // Web Publication primary entry (X)HTML
            this.loadWebPub(url).then((opf) => {
              if (opf) {
                frame.finish(opf);
                return;
              }
              // This url can be the root of an unzipped EPUB.
              this.loadEPUBDoc(url).then((opf) => {
                if (opf) {
                  frame.finish(opf);
                  return;
                }
                this.reportLoadError(url);
                frame.finish(null);
              });
            });
          }
        }
      });
    }
    return frame.result();
  }

  loadEPUBDoc(url: string): Task.Result<OPFDoc | null> {
    const frame: Task.Frame<OPFDoc | null> = Task.newFrame("loadEPUBDoc");
    if (!url.endsWith("/")) {
      url = url + "/";
    }
    this.startLoadingAsPlainXML(url + "META-INF/encryption.xml");
    const containerURL = url + "META-INF/container.xml";
    this.loadAsPlainXML(containerURL).then((containerXML) => {
      if (containerXML) {
        const roots = containerXML
          .doc()
          .child("container")
          .child("rootfiles")
          .child("rootfile")
          .attribute("full-path");
        for (const root of roots) {
          if (root) {
            this.loadOPF(url, root).thenFinish(frame);
            return;
          }
        }
      }
      frame.finish(null);
    });
    return frame.result();
  }

  loadOPF(pubURL: string, root: string): Task.Result<OPFDoc | null> {
    const url = pubURL + root;
    const opf = this.opfByURL[url];
    if (opf) {
      return Task.newResult(opf);
    }
    const frame: Task.Frame<OPFDoc | null> = Task.newFrame("loadOPF");
    this.loadAsPlainXML(url, true, `Failed to fetch EPUB OPF ${url}`).then(
      (opfXML) => {
        if (!opfXML) {
          this.reportLoadError(url);
        } else {
          const registerOPF = (opf: OPFDoc) => {
            this.opfByURL[url] = opf;
            this.primaryOPFByEPubURL[pubURL] = opf;
            frame.finish(opf);
          };
          if (this.plainXMLStore.resources[pubURL + "META-INF/container.xml"]) {
            this.loadAsPlainXML(pubURL + "META-INF/encryption.xml").then(
              (encXML) => {
                registerOPF(OPFDoc.fromXMLDoc(this, pubURL, opfXML, encXML));
              },
            );
          } else {
            // OPF file is directly specified, not via container.xml.
            // In this case, encryption.xml is not available.
            registerOPF(OPFDoc.fromXMLDoc(this, pubURL, opfXML, null));
          }
        }
      },
    );
    return frame.result();
  }

  loadWebPub(url: string): Task.Result<OPFDoc | null> {
    const frame: Task.Frame<OPFDoc | null> = Task.newFrame("loadWebPub");

    // Load the primary entry page (X)HTML
    this.load(url).then((xmldoc) => {
      if (!xmldoc) {
        this.reportLoadError(url);
        frame.finish(null);
      } else if (
        xmldoc.document.querySelector(
          "a[href='META-INF/'],a[href$='/META-INF/']",
        )
      ) {
        // This is likely the directory listing of unzipped EPUB top directory
        frame.finish(null);
      } else {
        const doc = xmldoc.document;

        // Find manifest, W3C WebPublication or Readium Web Publication Manifest
        const manifestLink = doc.querySelector(
          "link[rel='publication'],link[rel='manifest'][type='application/webpub+json']",
        );
        const href = manifestLink?.getAttribute("href");
        if (href) {
          if (href?.startsWith("#")) {
            const manifestObj = Base.stringToJSON(
              doc.getElementById(href.slice(1)).textContent,
            );
            OPFDoc.fromWebPubManifest(this, url, manifestObj, doc).then(
              (opf) => {
                frame.finish(opf);
              },
            );
          } else {
            const manifestUrl = xmldoc.resolveURL(href);
            this.loadAsJSON(
              manifestUrl,
              true,
              `Failed to fetch Publication Manifest ${manifestUrl}`,
            ).then((manifestObj) => {
              OPFDoc.fromWebPubManifest(
                this,
                url,
                manifestObj,
                doc,
                manifestUrl,
              ).then((opf) => {
                frame.finish(opf);
              });
            });
          }
        } else {
          // No manifest
          OPFDoc.fromWebPubManifest(this, url, {}, doc).then((opf) => {
            if (opf.toc && opf.toc.src === xmldoc.url) {
              // toc is the primary entry (X)HTML
              if (Toc.findTocElements(doc).length === 0) {
                // TOC is not found in the primary entry (X)HTML
                opf.toc = null;
              }
            }
            frame.finish(opf);
          });
        }
      }
    });
    return frame.result();
  }

  addDocument(url: string, doc: Document) {
    const frame = Task.newFrame<XmlDoc.XMLDocHolder>("EPUBDocStore.load");
    const docURL = Base.stripFragment(url);
    const r = (this.documents[docURL] = this.parseOPSResource({
      status: 200,
      statusText: "",
      url: docURL,
      contentType: (doc as any).contentType,
      responseText: null,
      responseXML: doc,
      responseBlob: null,
    }));
    r.thenFinish(frame);
    return frame.result();
  }

  reportLoadError(docURL: string): void {
    const removePath = (url: string) => {
      return url.replace(/([^:/?#]|^)[/?#].*/, "$1");
    };
    const likelyCorsProblem = () => {
      const domain = removePath(docURL);
      if (domain === removePath(Base.baseURL)) {
        // same domain, no CORS problem
        return false;
      }
      const urls = Object.keys(this.resources);
      if (
        urls.find((url) => this.resources[url] && removePath(url) === domain)
      ) {
        // if there is an already loaded resource with the same domain, no CORS problem
        return false;
      }
      if (!/^https?:?\/\/[^/]/.test(docURL)) {
        // not a valid URL
        return false;
      }
      if (/\.(xhtml|xht|xml|opf)$/i.test(docURL)) {
        // maybe, XML error
        return false;
      }
      // likely, CORS problem
      return true;
    };

    if (docURL.startsWith("data:")) {
      Logging.logger.error(`Failed to load ${docURL}. Invalid data.`);
    } else if (
      docURL.startsWith("http:") &&
      Base.baseURL.startsWith("https:") &&
      // Browsers allow http://localhost from https:// (no mixed content block);
      // the real error there is CORS, handled by likelyCorsProblem() below.
      !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(?:[/?#]|$)/.test(
        docURL,
      )
    ) {
      Logging.logger.error(
        `Failed to load ${docURL}. Mixed Content ("http:" content on "https:" context) is not allowed.`,
      );
    } else if (likelyCorsProblem()) {
      Logging.logger.error(
        `Failed to load ${docURL}. This may be caused by network error, incorrect URL, or the server not allowing cross-origin resource sharing (CORS).`,
      );
    } else {
      Logging.logger.error(
        `Failed to load ${docURL}. The target resource is invalid.`,
      );
    }
  }

  override load(url: string): Task.Result<XmlDoc.XMLDocHolder> {
    const docURL = Base.stripFragment(url);
    let r = this.documents[docURL];
    if (r) {
      return r.isPending() ? r : Task.newResult(r.get());
    } else {
      const frame = Task.newFrame<XmlDoc.XMLDocHolder>("EPUBDocStore.load");
      r = super.load(
        docURL,
        true,
        `Failed to fetch a source document from ${docURL}`,
      );
      r.then((xmldoc: XmlDoc.XMLDocHolder) => {
        if (!xmldoc) {
          this.reportLoadError(docURL);
        } else {
          frame.finish(xmldoc);
        }
      });
      return frame.result();
    }
  }

  override processViewportMeta(meta: Element): string {
    let content = meta.getAttribute("content");
    if (!content) {
      return "";
    }
    const vals = {};
    let r: RegExpMatchArray | null;
    while (
      (r = content.match(
        /^,?\s*([-A-Za-z_.][-A-Za-z_0-9.]*)\s*=\s*([-+A-Za-z_0-9.]*)\s*/,
      )) != null
    ) {
      content = content.slice(r[0].length);
      vals[r[1]] = r[2];
    }
    const width = vals["width"] - 0;
    const height = vals["height"] - 0;
    if (width && height) {
      const prePaginated = !!Object.values(this.primaryOPFByEPubURL).find(
        (opf) => opf.prePaginated,
      );
      return (
        `@-epubx-viewport{width:${width}px;height:${height}px;}` +
        (prePaginated
          ? `@page{size:${width}px ${height}px;margin:0;}`
          : `@page{margin:0;}`)
      );
    }
    return "";
  }
}

export type OPFItemParam = {
  url: string;
  index: number;
  startPage: number | null;
  skipPagesBefore: number | null;
};

export class OPFItem {
  id: string | null = null;
  src: string = "";
  mediaType: string | null = null;
  title: string | null = null;
  itemRefElement: Element | null = null;
  spineIndex: number = -1;
  compressedSize: number = 0;
  compressed: boolean | null = null;
  epage: number = 0;
  epageCount: number = 0;
  startPage: number | null = null;
  skipPagesBefore: number | null = null;
  itemProperties: { [key: string]: boolean };

  constructor() {
    this.itemProperties = Base.emptyObj;
  }

  initWithElement(itemElem: Element, opfURL: string): void {
    this.id = itemElem.getAttribute("id");
    this.src = Base.resolveURL(itemElem.getAttribute("href"), opfURL);
    this.mediaType = itemElem.getAttribute("media-type");
    const propStr = itemElem.getAttribute("properties");
    if (propStr) {
      this.itemProperties = Base.arrayToSet(propStr.split(/\s+/));
    }
  }

  initWithParam(param: OPFItemParam) {
    this.spineIndex = param.index;
    this.id = `item${param.index + 1}`;
    this.src = param.url;
    this.startPage = param.startPage;
    this.skipPagesBefore = param.skipPagesBefore;
  }
}

/**
 * Give documents that are listed more than once their own URLs
 */
export function distinguishDocumentCopies(
  params: OPFItemParam[],
): OPFItemParam[] {
  const counts = new Map<string, number>();
  return params.map((param) => {
    const documentURL = Base.stripFragment(param.url);
    const count = (counts.get(documentURL) ?? 0) + 1;
    counts.set(documentURL, count);
    return count === 1
      ? param
      : { ...param, url: Base.toDocumentCopyURL(param.url, count) };
  });
}

export function getOPFItemId(item: OPFItem): string | null {
  return item.id;
}

export function makeDeobfuscator(uid: string): (p1: Blob) => Task.Result<Blob> {
  return (blob) => {
    const frame = Task.newFrame("deobfuscator") as Task.Frame<Blob>;
    makeDigest("SHA-1", uid).then((hash) => {
      const head = blob.slice(0, 1040);
      const tail = blob.slice(1040, blob.size);
      Net.readBlob(head).then((buf) => {
        const dataView = new DataView(buf);
        for (let k = 0; k < dataView.byteLength; k++) {
          let b = dataView.getUint8(k);
          b ^= hash[k % 20];
          dataView.setUint8(k, b);
        }
        frame.finish(Net.makeBlob([dataView, tail]));
      });
    });
    return frame.result();
  };
}

function makeDigest(algorithm: string, str: string): Task.Result<Uint8Array> {
  const frame = Task.newFrame("makeDigest") as Task.Frame<Uint8Array>;
  const continuation = frame.suspend();
  window.crypto.subtle
    .digest(algorithm, new TextEncoder().encode(str))
    .then((buf) => {
      continuation.schedule(new Uint8Array(buf));
    });
  return frame.result();
}

type RawMeta = {
  [key: string]: RawMetaItem[];
};

type RawMetaItem = {
  name: string;
  value: string;
  id: string | null;
  refines: string | null;
  scheme: string | null;
  lang: string | null;
  order: number;
  role: string | null;
};

export interface Meta {
  [key: string]: MetaItem[];
}

export interface MetaItem {
  v: string;
  o?: number;
  s?: string;
  r?: Meta;
}

export const predefinedPrefixes = {
  dcterms: "http://purl.org/dc/terms/",
  marc: "http://id.loc.gov/vocabulary/",
  media: "http://www.idpf.org/epub/vocab/overlays/#",
  rendition: "http://www.idpf.org/vocab/rendition/#",
  onix: "http://www.editeur.org/ONIX/book/codelists/current.html#",
  xsd: "http://www.w3.org/2001/XMLSchema#",
  opf: "http://www.idpf.org/2007/opf",
};

export const defaultIRI = "http://idpf.org/epub/vocab/package/meta/#";

export const metaTerms = {
  language: `${predefinedPrefixes["dcterms"]}language`,
  title: `${predefinedPrefixes["dcterms"]}title`,
  creator: `${predefinedPrefixes["dcterms"]}creator`,
  layout: `${predefinedPrefixes["rendition"]}layout`,
  titleType: `${defaultIRI}title-type`,
  displaySeq: `${defaultIRI}display-seq`,
  alternateScript: `${defaultIRI}alternate-script`,
  role: `${defaultIRI}role`,
};

export function getMetadataComparator(
  term: string,
  lang: string | null,
): (p1: MetaItem, p2: MetaItem) => number {
  const empty = {};
  return (item1, item2) => {
    let m1: boolean;
    let m2: boolean;
    const r1 = item1["r"] || empty;
    const r2 = item2["r"] || empty;
    if (term == metaTerms.title) {
      m1 = r1[metaTerms.titleType]?.[0].v == "main";
      m2 = r2[metaTerms.titleType]?.[0].v == "main";
      if (m1 != m2) {
        return m1 ? -1 : 1;
      }
    }
    let i1 = parseInt(r1[metaTerms.displaySeq]?.[0].v, 10);
    if (isNaN(i1)) {
      i1 = Number.MAX_VALUE;
    }
    let i2 = parseInt(r2[metaTerms.displaySeq]?.[0].v, 10);
    if (isNaN(i2)) {
      i2 = Number.MAX_VALUE;
    }
    if (i1 != i2) {
      return i1 - i2;
    }
    if (term != metaTerms.language && lang) {
      m1 =
        (r1[metaTerms.language] || r1[metaTerms.alternateScript])?.[0].v ==
        lang;
      m2 =
        (r2[metaTerms.language] || r2[metaTerms.alternateScript])?.[0].v ==
        lang;
      if (m1 != m2) {
        return m1 ? -1 : 1;
      }
    }
    return item1["o"] - item2["o"];
  };
}

export function readMetadata(
  mroot: XmlDoc.NodeList,
  prefixes: string | null,
): Meta {
  // Parse prefix map (if any)
  let prefixMap;
  if (!prefixes) {
    prefixMap = predefinedPrefixes;
  } else {
    prefixMap = {};
    for (const pn in predefinedPrefixes) {
      prefixMap[pn] = predefinedPrefixes[pn];
    }
    let r: RegExpMatchArray | null;

    // This code permits any non-ASCII characters in the name to avoid bloating
    // the pattern.
    while (
      (r = prefixes.match(
        /^\s*([A-Z_a-z\u007F-\uFFFF][-.A-Z_a-z0-9\u007F-\uFFFF]*):\s*(\S+)/,
      )) != null
    ) {
      prefixes = prefixes.slice(r[0].length);
      prefixMap[r[1]] = r[2];
    }
  }
  const resolveProperty = (val: string | null): string | null => {
    if (val) {
      const r = val.match(/^\s*(([^:]*):)?(\S+)\s*$/);
      if (r) {
        const iri = r[2] ? prefixMap[r[2]] : defaultIRI;
        if (iri) {
          return iri + r[3];
        }
      }
    }
    return null;
  };
  let order = 1;

  // List of metadata items.
  const rawItems = mroot.childElements().forEachNonNull((node: Element) => {
    if (node.localName == "meta") {
      const p = resolveProperty(node.getAttribute("property"));
      if (p) {
        return {
          name: p,
          value: node.textContent,
          id: node.getAttribute("id"),
          order: order++,
          refines: node.getAttribute("refines"),
          lang: null,
          scheme: resolveProperty(node.getAttribute("scheme")),
          role: null,
        };
      }
    } else if (node.namespaceURI == Base.NS.DC) {
      return {
        name: predefinedPrefixes["dcterms"] + node.localName,
        order: order++,
        lang: node.getAttribute("xml:lang"),
        value: node.textContent,
        id: node.getAttribute("id"),
        refines: null,
        scheme: null,
        role: node.getAttribute("role") || node.getAttribute("opf:role"),
      };
    }
    return null;
  });

  // Items grouped by their target id.
  const rawItemsByTarget = Base.multiIndexArray(
    rawItems,
    (rawItem) => rawItem.refines,
  );
  const makeMetadata = (map: RawMeta): Meta =>
    Base.mapObj(map, (rawItemArr, _itemName) =>
      rawItemArr.map((rawItem) => {
        const entry = { v: rawItem.value, o: rawItem.order };
        if (rawItem.scheme) {
          entry["s"] = rawItem.scheme;
        }
        let refs = rawItemsByTarget[`#${rawItem.id}`] || [];
        if (refs.length || rawItem.lang || rawItem.role) {
          if (rawItem.lang) {
            // Special handling for xml:lang
            refs.push({
              name: metaTerms.language,
              value: rawItem.lang,
              lang: null,
              id: null,
              refines: rawItem.id,
              scheme: null,
              order: rawItem.order,
              role: null,
            });
          }
          if (rawItem.role) {
            // Special handling for opf:role
            refs.push({
              name: metaTerms.role,
              value: rawItem.role,
              lang: null,
              id: null,
              refines: rawItem.id,
              scheme: null,
              order: rawItem.order,
              role: null,
            });
          }
          const entryMap = Base.multiIndexArray(
            refs,
            (rawItem) => rawItem.name,
          );
          entry["r"] = makeMetadata(entryMap);
        }
        return entry;
      }),
    );
  const metadata = makeMetadata(
    Base.multiIndexArray(rawItems, (rawItem) =>
      rawItem.refines ? null : rawItem.name,
    ),
  );
  let lang: string | null = null;
  if (metadata[metaTerms.language]) {
    lang = metadata[metaTerms.language][0]["v"];
  }
  const sortMetadata = (metadata: Meta) => {
    for (const term in metadata) {
      const arr = metadata[term];
      arr.sort(getMetadataComparator(term, lang));
      for (let i = 0; i < arr.length; i++) {
        const r = arr[i]["r"];
        if (r) {
          sortMetadata(r);
        }
      }
    }
  };
  sortMetadata(metadata);
  return metadata;
}

export function getMathJaxHub(): object | null {
  const math = window["MathJax"];
  if (math) {
    return math["Hub"];
  }
  return null;
}

export const supportedMediaTypes = {
  "application/xhtml+xml": true,
  "image/jpeg": true,
  "image/png": true,
  "image/svg+xml": true,
  "image/gif": true,
  "audio/mp3": true,
};

export const transformedIdPrefix = "viv-id-";

function getPathFromURL(url: string, pubURL: string): string | null {
  if (url.startsWith("data:")) {
    return url === pubURL ? "" : url;
  }
  if (pubURL) {
    let epubBaseURL = Base.resolveURL("", pubURL);
    if (url === epubBaseURL || url + "/" === epubBaseURL) {
      return "";
    }
    if (!epubBaseURL.endsWith("/")) {
      epubBaseURL += "/";
    }
    return url.startsWith(epubBaseURL)
      ? decodeURIComponent(url.slice(epubBaseURL.length))
      : null;
  } else {
    return url;
  }
}

/**
 * Get the link relations of a publication manifest item, lowercased. The `rel`
 * property may be a string or an array of strings.
 */
function getLinkRelations(itemObj: Base.JSON): string[] {
  if (!itemObj || typeof itemObj !== "object") {
    return [];
  }
  const rel = itemObj.rel;
  return (Array.isArray(rel) ? rel : [rel])
    .filter((r) => typeof r === "string")
    .flatMap((r: string) => r.trim().toLowerCase().split(/\s+/))
    .filter((r) => r);
}

export class OPFDoc {
  opfXML: XmlDoc.XMLDocHolder;
  items: OPFItem[];
  spine: OPFItem[];
  itemMap: { [key: string]: OPFItem };
  itemMapByPath: { [key: string]: OPFItem };
  bindings: { [key: string]: string } = {};
  lang: string | null = null;
  epageCount: number = 0;
  prePaginated: boolean = false;
  epageIsRenderedPage: boolean = true;
  epageCountCallback: ((p1: number) => void) | null = null;
  metadata: Meta = {};
  toc: OPFItem | null = null;
  /**
   * True if the navigation document is specified in the EPUB package
   * document or in the publication manifest. Otherwise `toc` is a document
   * that may contain a TOC, found heuristically, and the CSS bookmarks take
   * precedence over it.
   */
  tocSpecified: boolean = false;
  cover: OPFItem | null = null;
  fallbackMap: { [key: string]: string } = {};
  pageProgression: Constants.PageProgression | null = null;
  documentURLTransformer: Base.DocumentURLTransformer;

  /**
   * The ids of the view elements, and the URL of the document and the original
   * id (empty for the start of the document) that each of them stands for.
   */
  readonly viewIds = new Map<string, [string, string]>();

  viewportElement: Element | null = null;

  /**
   * The publications shown in viewport elements. The viewers in a page must not
   * use the same ids. Weak references let removed viewers be garbage collected.
   */
  static readonly displayed = new Set<WeakRef<OPFDoc>>();

  private constructor(
    public readonly store: EPUBDocStore,
    public readonly pubURL: string,
    content: {
      opfXML: XmlDoc.XMLDocHolder;
      items: OPFItem[];
      spine: OPFItem[];
      itemMap: { [key: string]: OPFItem };
      itemMapByPath: { [key: string]: OPFItem };
    },
  ) {
    this.opfXML = content.opfXML;
    this.items = content.items;
    this.spine = content.spine;
    this.itemMap = content.itemMap;
    this.itemMapByPath = content.itemMapByPath;
    this.documentURLTransformer = this.createDocumentURLTransformer();
  }

  /**
   * Show this publication in the viewport element, in place of the previous one.
   */
  setViewportElement(viewportElement: Element): void {
    for (const ref of OPFDoc.displayed) {
      const opf = ref.deref();
      if (!opf || opf.viewportElement === viewportElement) {
        OPFDoc.displayed.delete(ref);
      }
    }
    OPFDoc.displayed.add(new WeakRef(this));
    this.viewportElement = viewportElement;
  }

  private isIdUsed(id: string): boolean {
    // The viewport element can be in an iframe (see print.ts).
    const doc = this.viewportElement?.ownerDocument ?? document;
    for (const ref of OPFDoc.displayed) {
      const opf = ref.deref();
      if (
        opf?.viewportElement.isConnected &&
        opf.viewportElement.ownerDocument === doc &&
        opf.viewIds.has(id)
      ) {
        return true;
      }
    }
    // Used by the page that the viewer is embedded in, or by the viewport
    // element itself?
    const element = doc.getElementById(id);
    return (
      !!element &&
      !element.parentElement?.closest("[data-vivliostyle-viewer-viewport]")
    );
  }

  // FIXME: TS4055
  createDocumentURLTransformer(): Base.DocumentURLTransformer {
    const self = this;
    class OPFDocumentURLTransformer implements Base.DocumentURLTransformer {
      private canonicalDocumentURLCache = new Map<string, string>();

      private documentNumbers = new Map<string, number>();
      private lastDocumentNumber = 0;
      /** The id of the view element for each unique id */
      private viewIdByUniqueId = new Map<string, string>();

      private getDocumentNumber(url: string): number {
        if (!this.lastDocumentNumber) {
          // Number the documents in the reading order
          for (const item of self.spine) {
            this.addDocumentNumber(
              Base.stripFragment(Base.stripTocBoxURL(item.src)),
            );
          }
        }
        const documentURL = this.getCanonicalDocumentURL(url);
        return (
          this.documentNumbers.get(documentURL) ??
          this.addDocumentNumber(documentURL)
        );
      }

      private addDocumentNumber(documentURL: string): number {
        if (!this.documentNumbers.has(documentURL)) {
          let id: string;
          do {
            id = transformedIdPrefix + ++this.lastDocumentNumber;
          } while (self.isIdUsed(id));
          this.documentNumbers.set(documentURL, this.lastDocumentNumber);
          self.viewIds.set(id, [documentURL, ""]);
        }
        return this.documentNumbers.get(documentURL);
      }

      private getCanonicalDocumentURL(url: string): string {
        // Issue #2036: a server may redirect a spine item URL (for example,
        // stripping `.html`). Canonicalize redirected aliases back to the
        // spine source URL so transformed ids and same-document references use
        // one stable document identity.
        const strippedURL = Base.stripFragment(Base.stripTocBoxURL(url));
        const cachedURL = this.canonicalDocumentURLCache.get(strippedURL);
        if (cachedURL) {
          return cachedURL;
        }
        for (const item of self.spine) {
          const itemURL = Base.stripFragment(Base.stripTocBoxURL(item.src));
          if (itemURL === strippedURL) {
            this.canonicalDocumentURLCache.set(strippedURL, itemURL);
            return itemURL;
          }
          const loadedURL = self.store?.get(itemURL)?.url;
          if (
            loadedURL &&
            Base.stripFragment(Base.stripTocBoxURL(loadedURL)) === strippedURL
          ) {
            this.canonicalDocumentURLCache.set(strippedURL, itemURL);
            return itemURL;
          }
        }
        this.canonicalDocumentURLCache.set(strippedURL, strippedURL);
        return strippedURL;
      }

      /**
       * Get the URL of the document and the id that the URL refers to, or null
       * if it is not in the book.
       */
      private resolveInternalURL(
        url: string,
        baseURL: string,
      ): [string, string] | null {
        const [, path, fragment] = url.match(/^([^#]*)#?([^]*)$/);
        const documentURL = this.getCanonicalDocumentURL(
          path || Base.stripTocBoxURL(baseURL),
        );
        return self.spine.some(
          (item) =>
            Base.stripFragment(Base.stripTocBoxURL(item.src)) === documentURL,
        )
          ? [documentURL, decodeURIComponent(fragment)]
          : null;
      }

      /** @override */
      transformFragment(fragment: string, baseURL: string): string {
        const documentId =
          transformedIdPrefix + this.getDocumentNumber(baseURL);
        return fragment ? `${documentId}-${fragment}` : documentId;
      }

      /** @override */
      transformURL(url: string, baseURL: string): string {
        const target = this.resolveInternalURL(url, baseURL);
        return target
          ? `#${this.transformFragment(target[1], target[0])}`
          : url;
      }

      /** @override */
      transformId(id: string, baseURL: string): string {
        const uniqueId = this.transformFragment(id, baseURL);
        let viewId = this.viewIdByUniqueId.get(uniqueId);
        if (!viewId) {
          viewId =
            id.startsWith(transformedIdPrefix) ||
            self.viewIds.has(id) ||
            self.isIdUsed(id)
              ? uniqueId
              : id;
          this.viewIdByUniqueId.set(uniqueId, viewId);
          self.viewIds.set(viewId, [this.getCanonicalDocumentURL(baseURL), id]);
        }
        return viewId;
      }

      /** @override */
      transformHref(url: string, baseURL: string): string {
        const target = this.resolveInternalURL(url, baseURL);
        if (!target) {
          return url;
        }
        const [documentURL, fragment] = target;
        const id = fragment
          ? this.transformId(fragment, documentURL)
          : this.transformFragment("", documentURL);
        // Browsers decode the fragment to find the id. Encode only `%`, because
        // Firefox does not find non-ASCII ids by an encoded fragment.
        return `#${id.replace(/%/g, "%25")}`;
      }

      /** @override */
      restoreURL(encoded: string): string[] {
        const id = encoded.startsWith("#")
          ? decodeURIComponent(encoded.slice(1))
          : encoded;
        return self.viewIds.get(id) ?? [];
      }
    }
    return new OPFDocumentURLTransformer();
  }

  /**
   * Metadata is organized in the following way: fully-expanded property names
   * (with IRI prefixes prepended) point to an array of values. Array contains
   * at least one element. First element is primary and should be used by
   * default. Element values are objects have the following keys:
   * - "v" - item value as string,
   * - "s" - scheme,
   * - "o" - index in the order of appearing in the source,
   * - "r" - refinement submetadata (organized just like the top-level
   * metadata).
   */
  getMetadata(): Meta {
    return this.metadata;
  }

  getPathFromURL(url: string): string | null {
    return getPathFromURL(url, this.pubURL);
  }

  static fromXMLDoc(
    store: EPUBDocStore,
    pubURL: string,
    opfXML: XmlDoc.XMLDocHolder,
    encXML: XmlDoc.XMLDocHolder | null,
  ): OPFDoc {
    const pkg = opfXML.doc().child("package");
    let uid: string | null = null;
    const uidref = pkg.attribute("unique-identifier")[0];
    if (uidref) {
      const uidElem = opfXML.getElement(`${opfXML.url}#${uidref}`);
      if (uidElem) {
        uid = uidElem.textContent.replace(/[ \n\r\t]/g, "");
      }
    }
    const srcToFallbackId = {};
    let toc: OPFItem | null = null;
    let cover: OPFItem | null = null;
    const items = pkg
      .child("manifest")
      .child("item")
      .asArray()
      .map((node) => {
        const item = new OPFItem();
        const elem = node as Element;
        item.initWithElement(elem, opfXML.url);
        const fallback = elem.getAttribute("fallback");
        if (fallback && !supportedMediaTypes[item.mediaType]) {
          srcToFallbackId[item.src] = fallback;
        }
        if (!toc && item.itemProperties["nav"]) {
          toc = item;
        }
        if (!cover && item.itemProperties["cover-image"]) {
          cover = item;
        }
        return item;
      });
    const itemMap = Base.indexArray(
      items,
      getOPFItemId as (p1: OPFItem) => string | null,
    );
    const itemMapByPath = Base.indexArray(items, (item) =>
      getPathFromURL(item.src, pubURL),
    );
    const fallbackMap: { [key: string]: string } = {};
    for (const src in srcToFallbackId) {
      let fallbackSrc = src;
      while (true) {
        const item = itemMap[srcToFallbackId[fallbackSrc]];
        if (!item) {
          break;
        }
        if (supportedMediaTypes[item.mediaType]) {
          fallbackMap[src] = item.src;
          break;
        }
        fallbackSrc = item.src;
      }
    }
    const spine = pkg
      .child("spine")
      .child("itemref")
      .asArray()
      .map((node, index) => {
        const elem = node as Element;
        const id = elem.getAttribute("idref");
        const item = itemMap[id as string];
        if (item) {
          item.itemRefElement = elem;
          item.spineIndex = index;
        }
        return item;
      });
    const opf = new OPFDoc(store, pubURL, {
      opfXML,
      items,
      spine,
      itemMap,
      itemMapByPath,
    });
    opf.toc = toc;
    opf.tocSpecified = !!toc;
    opf.cover = cover;
    opf.fallbackMap = fallbackMap;
    const pageProgressionAttr = pkg
      .child("spine")
      .attribute("page-progression-direction")[0];
    if (pageProgressionAttr) {
      opf.pageProgression = Constants.pageProgressionOf(pageProgressionAttr);
    }
    const idpfObfURLs = !encXML
      ? []
      : encXML
          .doc()
          .child("encryption")
          .child("EncryptedData")
          .predicate(
            XmlDoc.predicate.withChild(
              "EncryptionMethod",
              XmlDoc.predicate.withAttribute(
                "Algorithm",
                "http://www.idpf.org/2008/embedding",
              ),
            ),
          )
          .child("CipherData")
          .child("CipherReference")
          .attribute("URI");
    const mediaTypeElems = pkg
      .child("bindings")
      .child("mediaType")
      .asArray() as Element[];
    for (let i = 0; i < mediaTypeElems.length; i++) {
      const handlerId = mediaTypeElems[i].getAttribute("handler");
      const mediaType = mediaTypeElems[i].getAttribute("media-type");
      if (mediaType && handlerId && itemMap[handlerId]) {
        opf.bindings[mediaType] = itemMap[handlerId].src;
      }
    }
    opf.metadata = readMetadata(
      pkg.child("metadata"),
      pkg.attribute("prefix")[0],
    );
    if (opf.metadata[metaTerms.language]) {
      opf.lang = opf.metadata[metaTerms.language][0]["v"];
    }
    if (opf.metadata[metaTerms.layout]) {
      opf.prePaginated =
        opf.metadata[metaTerms.layout][0]["v"] === "pre-paginated";
    }

    if (idpfObfURLs.length > 0 && uid) {
      // Have to deobfuscate in JavaScript
      const deobfuscator = makeDeobfuscator(uid);
      for (let i = 0; i < idpfObfURLs.length; i++) {
        store.deobfuscators[pubURL + idpfObfURLs[i]] = deobfuscator;
      }
    }
    if (opf.prePaginated) {
      opf.assignAutoPages();
    }
    return opf;
  }

  assignAutoPages(): void {
    let epage = 0;
    for (const item of this.spine) {
      const epageCount = this.prePaginated
        ? 1
        : Math.ceil(item.compressedSize / 1024);
      item.epage = epage;
      item.epageCount = epageCount;
      epage += epageCount;
    }
    this.epageCount = epage;

    this.epageCountCallback?.(this.epageCount);
  }

  setEPageCountMode(epageIsRenderedPage: boolean) {
    this.epageIsRenderedPage = epageIsRenderedPage || this.prePaginated;
  }

  countEPages(
    epageCountCallback: ((p1: number) => void) | null,
  ): Task.Result<boolean> {
    this.epageCountCallback = epageCountCallback;

    if (this.epageIsRenderedPage) {
      if (this.prePaginated && this.epageCount == 0) {
        this.assignAutoPages();
      }
      return Task.newResult(true);
    }

    let epage = 0;
    let i = 0;
    const frame: Task.Frame<boolean> = Task.newFrame("countEPages");
    frame
      .loopWithFrame((loopFrame) => {
        if (i === this.spine.length) {
          loopFrame.breakLoop();
          return;
        }
        const item = this.spine[i++];
        item.epage = epage;
        this.store.load(item.src).then((xmldoc) => {
          if (!xmldoc) {
            loopFrame.continueLoop();
            return;
          }
          // According to the old comment,
          // "Estimate that offset=2700 roughly corresponds to 1024 bytes of compressed size."
          // However, it should depend on the language.
          // Further adjustment needed.

          //let offsetPerEPage = 2700;
          let offsetPerEPage = 1800;
          const lang = xmldoc.lang || this.lang;
          if (lang && lang.match(/^(ja|ko|zh)/)) {
            offsetPerEPage /= 3;
          }
          item.epageCount = Math.ceil(xmldoc.getTotalOffset() / offsetPerEPage);
          epage += item.epageCount;
          this.epageCount = epage;
          this.epageCountCallback?.(this.epageCount);
          loopFrame.continueLoop();
        });
      })
      .thenFinish(frame);
    return frame.result();
  }

  private static buildChapters(
    pubURL: string,
    params: OPFItemParam[],
  ): {
    opfXML: XmlDoc.XMLDocHolder;
    items: OPFItem[];
    spine: OPFItem[];
    itemMap: { [key: string]: OPFItem };
    itemMapByPath: { [key: string]: OPFItem };
  } {
    const itemMap: { [key: string]: OPFItem } = {};
    const itemMapByPath: { [key: string]: OPFItem } = {};
    const items: OPFItem[] = [];
    const spine = items;

    // create a minimum fake OPF XML for navigation with EPUB CFI
    const opfXML = new XmlDoc.XMLDocHolder(
      null,
      "",
      new DOMParser().parseFromString("<spine></spine>", "text/xml"),
    );
    params.forEach((param) => {
      const item = new OPFItem();
      item.initWithParam(param);
      Asserts.assert(item.id);
      const itemref = opfXML.document.createElement("itemref");
      itemref.setAttribute("idref", item.id);
      opfXML.root.appendChild(itemref);
      item.itemRefElement = itemref;
      itemMap[item.id] = item;
      let path = getPathFromURL(param.url, pubURL);
      if (path == null) {
        path = param.url;
      }
      itemMapByPath[path] = item;
      items.push(item);
    });
    return { opfXML, items, spine, itemMap, itemMapByPath };
  }

  /**
   * Creates a fake OPF "document" that contains OPS chapters.
   */
  static fromChapters(
    store: EPUBDocStore,
    pubURL: string,
    params: OPFItemParam[],
    doc?: Document | null,
  ): Task.Result<OPFDoc> {
    const opf = new OPFDoc(store, pubURL, OPFDoc.buildChapters(pubURL, params));
    if (doc) {
      return store.addDocument(params[0].url, doc).thenReturn(opf);
    } else {
      return Task.newResult(opf);
    }
  }

  static fromWebPubManifest(
    store: EPUBDocStore,
    pubURL: string,
    manifestObj: Base.JSON,
    doc?: Document,
    manifestUrl?: string,
  ): Task.Result<OPFDoc> {
    let pageProgression: Constants.PageProgression | null = null;
    if (manifestObj["readingProgression"]) {
      pageProgression = manifestObj["readingProgression"];
    }
    const metadata: Meta = {};
    const title =
      manifestObj["name"] || manifestObj["metadata"]?.["title"] || doc?.title;
    if (title) {
      metadata[metaTerms.title] = (Array.isArray(title) ? title : [title]).map(
        (item) => ({ v: item.value ?? item }),
      );
    }
    const author =
      manifestObj["author"] ||
      manifestObj["creator"] ||
      manifestObj["metadata"]?.["author"] ||
      Array.from(
        doc?.querySelectorAll("meta[name='author'], meta[name='DC.Creator']") ??
          [],
      ).map((meta: HTMLMetaElement) => meta.content);
    if (author && author.length !== 0) {
      metadata[metaTerms.creator] = (
        Array.isArray(author) ? author : [author]
      ).map((item) => ({ v: item.name ?? item }));
    }
    const language =
      manifestObj["inLanguage"] ||
      manifestObj["metadata"]?.["language"] ||
      doc?.documentElement.lang ||
      doc?.documentElement.getAttribute("xml:lang");
    if (language) {
      metadata[metaTerms.language] = (
        Array.isArray(language) ? language : [language]
      ).map((item) => ({ v: item }));
    }
    // TODO: other metadata...

    const primaryEntryURL = Base.stripFragment(pubURL);
    const primaryEntryPath = getPathFromURL(primaryEntryURL, pubURL);
    const primaryEntryReadingOrderURL =
      primaryEntryPath !== null
        ? encodeURLPath(primaryEntryPath)
        : /^(?:about:|blob:)/i.test(primaryEntryURL)
          ? primaryEntryURL
          : null;
    if (
      !manifestObj["readingOrder"] &&
      doc &&
      primaryEntryReadingOrderURL !== null
    ) {
      manifestObj["readingOrder"] = [primaryEntryReadingOrderURL];

      // Find TOC in the primary entry (X)HTML
      // The holder knows the document URL after a redirect.
      const holder = XmlDoc.getXMLDocHolder(doc);
      const docBaseURL =
        holder?.baseURL ?? XmlDoc.getDocumentBaseURL(doc, pubURL);
      const docURL = holder ? Base.stripFragment(holder.url) : null;
      for (const anchorElem of Toc.findTocAnchorElements(doc)) {
        const href = anchorElem.getAttribute("href");
        if (/^(https?:)?\/\//.test(href)) {
          // Avoid link to external resources
          continue;
        }
        if (/\.(jpe?g|png|gif|pdf|svg|mml)([#?]|$)/.test(href)) {
          // Avoid link to non-HTML resources
          continue;
        }
        const hrefNoFragment = Base.stripFragment(
          Base.resolveURL(href, href.startsWith("#") ? pubURL : docBaseURL),
        );
        if (hrefNoFragment === docURL) {
          // A link back to the primary entry loaded through a redirect
          continue;
        }
        const path = getPathFromURL(hrefNoFragment, pubURL);
        const url = path !== null ? encodeURLPath(path) : hrefNoFragment;
        if (!manifestObj["readingOrder"].includes(url)) {
          manifestObj["readingOrder"].push(url);
        }
      }
    }

    const params: OPFItemParam[] = [];
    const styleSheets: OPS.StyleSheetParam[] = [];
    let itemCount = 0;
    let tocFound = -1;
    const baseUrl = manifestUrl ? manifestUrl.replace(/\/[^/]+$/, "/") : pubURL;
    [manifestObj["readingOrder"], manifestObj["resources"]].forEach(
      (readingOrderOrResources) => {
        if (readingOrderOrResources instanceof Array) {
          readingOrderOrResources.forEach((itemObj) => {
            const isInReadingOrder =
              readingOrderOrResources === manifestObj["readingOrder"];
            const url =
              typeof itemObj === "string"
                ? itemObj
                : itemObj.url || itemObj.href;
            const encodingFormat =
              typeof itemObj === "string"
                ? ""
                : itemObj.encodingFormat ||
                  (itemObj.href && itemObj.type) ||
                  "";
            const rels = getLinkRelations(itemObj);
            if (
              isInReadingOrder ||
              encodingFormat === "text/html" ||
              encodingFormat === "application/xhtml+xml" ||
              (!encodingFormat &&
                !rels.includes("stylesheet") &&
                /(^|\/)([^/]+\.(x?html|htm|xht)|[^/.]*)([#?]|$)/.test(url))
            ) {
              const param = {
                url: Base.resolveURL(Base.convertSpecialURL(url), baseUrl),
                index: itemCount++,
                startPage: null,
                skipPagesBefore: null,
              };
              if (rels.includes("contents") && tocFound === -1) {
                tocFound = param.index;
              }
              params.push(param);
            } else if (
              url &&
              rels.includes("stylesheet") &&
              !rels.includes("alternate") &&
              (!encodingFormat ||
                encodingFormat.split(";")[0].trim().toLowerCase() ===
                  "text/css")
            ) {
              // Publication manifest extension: a resource with
              // `"rel": "stylesheet"` is applied to every document in the
              // reading order, as if `<link rel="stylesheet">` were appended
              // after the author style sheets of the document. (Issue #1588)
              const styleSheetUrl = Base.resolveURL(
                Base.convertSpecialURL(url),
                baseUrl,
              );
              if (!styleSheets.some((sheet) => sheet.url === styleSheetUrl)) {
                styleSheets.push({ url: styleSheetUrl });
              }
            }
          });
        }
      },
    );
    const frame: Task.Frame<OPFDoc> = Task.newFrame("fromWebPubManifest");
    const readingOrderCount = manifestObj["readingOrder"]?.length ?? 0;
    params.splice(
      0,
      readingOrderCount,
      ...distinguishDocumentCopies(params.slice(0, readingOrderCount)),
    );
    (styleSheets.length
      ? store.setPublicationStyleSheets(
          styleSheets,
          params.slice(0, readingOrderCount).map((param) => param.url),
        )
      : Task.newResult(true)
    )
      .thenAsync(() => OPFDoc.fromChapters(store, pubURL, params))
      .then((opf) => {
        opf.pageProgression = pageProgression;
        opf.metadata = metadata;
        if (tocFound !== -1) {
          opf.toc = opf.items[tocFound];
          opf.tocSpecified = true;
        }

        if (!opf.toc) {
          opf.toc = manifestUrl
            ? (opf.items[0] ?? null)
            : opf.itemMapByPath[primaryEntryPath];
        }

        // remove items not in readingOrder (Issue #1257)
        if (readingOrderCount && readingOrderCount < opf.items.length) {
          opf.items.splice(readingOrderCount);
        }

        frame.finish(opf);
      });
    return frame.result();
  }

  /**
   * @return cfi
   */
  getCFI(spineIndex: number, offsetInItem: number): Task.Result<string | null> {
    const item = this.spine[spineIndex];
    const frame: Task.Frame<string | null> = Task.newFrame("getCFI");
    this.store.load(item.src).then((xmldoc: XmlDoc.XMLDocHolder) => {
      const node = xmldoc.getNodeByOffset(offsetInItem);
      let cfi: string | null = null;
      if (node) {
        const startOffset = xmldoc.getNodeOffset(node, 0, false);
        const offsetInNode = offsetInItem - startOffset;
        const fragment = new CFI.Fragment();
        fragment.prependPathFromNode(node, offsetInNode, false, null);
        if (item.itemRefElement) {
          fragment.prependPathFromNode(item.itemRefElement, 0, false, null);
        }
        cfi = fragment.toString();
      }
      frame.finish(cfi);
    });
    return frame.result();
  }

  resolveFragment(fragstr: string | null): Task.Result<Position | null> {
    return Task.handle(
      "resolveFragment",
      (frame: Task.Frame<Position | null>): void => {
        if (!fragstr) {
          frame.finish(null);
          return;
        }
        let fragment = new CFI.Fragment();
        fragment.fromString(fragstr);
        let item: OPFItem;
        if (this.opfXML) {
          const opfNav = fragment.navigate(this.opfXML.document);
          if (opfNav.node.nodeType != 1 || opfNav.after || !opfNav.ref) {
            frame.finish(null);
            return;
          }
          const elem = opfNav.node as Element;
          const idref = elem.getAttribute("idref");
          if (elem.localName != "itemref" || !idref || !this.itemMap[idref]) {
            frame.finish(null);
            return;
          }
          item = this.itemMap[idref];
          fragment = opfNav.ref;
        } else {
          item = this.spine[0];
        }
        this.store.load(item.src).then((xmldoc: XmlDoc.XMLDocHolder) => {
          const nodeNav = fragment.navigate(xmldoc.document);
          const offset = xmldoc.getNodeOffset(
            nodeNav.node,
            nodeNav.offset,
            nodeNav.after,
          );
          frame.finish({
            spineIndex: item.spineIndex,
            offsetInItem: offset,
            pageIndex: -1,
          });
        });
      },
      (frame: Task.Frame<Position | null>, err: Error): void => {
        Logging.logger.warn(err, "Cannot resolve fragment:", fragstr);
        frame.finish(null);
      },
    );
  }

  resolveEPage(epage: number): Task.Result<Position | null> {
    return Task.handle(
      "resolveEPage",
      (frame: Task.Frame<Position | null>): void => {
        if (epage <= 0) {
          frame.finish({ spineIndex: 0, offsetInItem: 0, pageIndex: -1 });
          return;
        }
        if (this.epageIsRenderedPage) {
          let spineIndex = this.spine.findIndex((item) => {
            return (
              (item.epage == 0 && item.epageCount == 0) ||
              (item.epage <= epage && item.epage + item.epageCount > epage)
            );
          });
          if (spineIndex == -1) {
            spineIndex = this.spine.length - 1;
          }
          let item = this.spine[spineIndex];
          if (!item || item.epageCount == 0) {
            item = this.spine[--spineIndex];
          }
          const pageIndex = Math.floor(epage - item.epage);
          frame.finish({ spineIndex, offsetInItem: -1, pageIndex: pageIndex });
          return;
        }
        let spineIndex = Base.binarySearch(this.spine.length, (index) => {
          const item = this.spine[index];
          return item.epage + item.epageCount > epage;
        });
        if (spineIndex == this.spine.length) {
          spineIndex--;
        }
        const item = this.spine[spineIndex];
        this.store.load(item.src).then((xmldoc: XmlDoc.XMLDocHolder) => {
          epage -= item.epage;
          if (epage > item.epageCount) {
            epage = item.epageCount;
          }
          let offset = 0;
          if (epage > 0) {
            const totalOffset = xmldoc.getTotalOffset();
            offset = Math.round((totalOffset * epage) / item.epageCount);
            if (offset == totalOffset) {
              offset--;
            }
          }
          frame.finish({ spineIndex, offsetInItem: offset, pageIndex: -1 });
        });
      },
      (frame: Task.Frame<Position | null>, err: Error): void => {
        Logging.logger.warn(err, "Cannot resolve epage:", epage);
        frame.finish(null);
      },
    );
  }

  getEPageFromPosition(position: Position): Task.Result<number> {
    const item = this.spine[position.spineIndex];
    if (this.epageIsRenderedPage) {
      const epage = item.epage + position.pageIndex;
      return Task.newResult(epage);
    }
    if (position.offsetInItem <= 0) {
      return Task.newResult(item.epage);
    }
    const frame: Task.Frame<number> = Task.newFrame("getEPage");
    this.store.load(item.src).then((xmldoc: XmlDoc.XMLDocHolder) => {
      const totalOffset = xmldoc.getTotalOffset();
      const offset = Math.min(totalOffset, position.offsetInItem);
      frame.finish(item.epage + (offset * item.epageCount) / totalOffset);
    });
    return frame.result();
  }
}

export type PageAndPosition = {
  page: Vtree.Page;
  position: Position;
};

export const makePageAndPosition = (
  page: Vtree.Page,
  pageIndex: number,
): PageAndPosition => ({
  page,
  position: {
    spineIndex: page.spineIndex,
    pageIndex,
    offsetInItem: page.offset,
  },
});

export type OPFViewItem = {
  item: OPFItem;
  xmldoc: XmlDoc.XMLDocHolder;
  instance: OPS.StyleInstance;
  layoutPositions: Array<Vtree.LayoutPosition | null>;
  pages: Vtree.Page[];
  complete: boolean;
  pageCounterStarts: CssCascade.CounterValues[];
  /** The document counters at the start of the previous page (Issue #2419) */
  pageDocCounterStarts: Counters.PageDocCounterState[];
};

/**
 * The number of times a page is laid out in a layout of its document, e.g.
 * again when the values of the cross-references on it change, before the
 * relayouts are taken for an endless loop. The test files need at most 16, and
 * a publication of 120 documents with a table of contents 33.
 */
const MAX_PAGE_RENDERS = 1000;

type DeferredReferencePage = {
  viewItem: OPFViewItem;
  page: Vtree.Page;
  pageIndex: number;
  nextLayoutPosition: Vtree.LayoutPosition | null;
};

export class OPFView implements Vgen.CustomRendererFactory {
  spineItems: (OPFViewItem | null)[] = [];
  /**
   * The number of times each page of a layout of a document has been laid out,
   * indexed by page index.
   */
  private pageRenderCounts: WeakMap<OPFViewItem, number[]> = new WeakMap();
  spineItemLoadingContinuations: (Task.Continuation<any>[] | null)[] = [];
  pref: Exprs.Preferences;
  clientLayout: Vgen.DefaultClientLayout;
  counterStore: Counters.CounterStore;
  cmykStore: CmykStore.CmykStore;
  tocAutohide: boolean = false;
  tocVisible: boolean = false;
  tocView?: Toc.TOCView;
  private bookmarksTocVersion: number = -1;
  private deferredReferencePages: DeferredReferencePage[] = [];
  private resolvingDeferredReferences: boolean = false;
  private processedDeferredReferencePages: Map<
    OPFViewItem,
    Set<number>
  > | null = null;
  private deferredFollowingSpineRelayoutStart: number | null = null;
  private deferredPageReplacements = new Map<number, Vtree.Page[]>();
  private relayoutingFollowingSpines: boolean = false;
  // Spine items whose growth has made the later spine items laid out again
  // for the changed sides of their pages (Issue #2314).
  private spinesGrownToOtherSide = new Set<number>();
  private relayoutingFollowingSpineStart: number | null = null;
  private renderingAllPages: boolean = false;
  /**
   * The spine items with targets of postponed references, or null if references
   * are resolved as soon as their targets are laid out.
   */
  private viewItemsWithPostponedReferences: Set<OPFViewItem> | null = null;
  private paginationProgress = {
    totalOffsetsBySpine: [] as number[],
    renderedOffsetsBySpine: [] as number[],
    totalOffsetsReady: false,
    lastReportedPages: 0,
    lastReportedFraction: 0,
    lastReportedSpineIndex: -1,
    lastReportedHref: "",
  };

  constructor(
    public readonly opf: OPFDoc,
    public readonly viewport: Vgen.Viewport,
    public readonly fontMapper: Font.Mapper,
    pref: Exprs.Preferences,
    public readonly pageSheetSizeReporter: (
      p1: { width: number; height: number },
      p2: { [key: string]: { width: number; height: number } },
      p3: number,
      p4: number,
      p5?: HTMLElement,
    ) => any,
    cmykReserveMap?: CmykStore.CmykReserveMapEntry[],
    public readonly pageSheetSizeTruncator: (
      pageCount: number,
    ) => void = () => {},
  ) {
    opf.setViewportElement(viewport.root);
    this.pref = Exprs.clonePreferences(pref);
    this.clientLayout = new Vgen.DefaultClientLayout(viewport);
    this.counterStore = new Counters.CounterStore(opf.documentURLTransformer);
    this.counterStore.pageContainerLookup = (spineIndex, pageIndex) =>
      this.spineItems[spineIndex]?.pages[pageIndex]?.container ?? null;
    this.cmykStore = new CmykStore.CmykStore();
    if (cmykReserveMap?.length) {
      this.cmykStore.registerCmykReserveMap(cmykReserveMap);
    }
  }

  private getPage(position: Position): Vtree.Page | null {
    const viewItem = this.spineItems[position.spineIndex];
    return viewItem ? viewItem.pages[position.pageIndex] : null;
  }

  /**
   * Wait until all previous spine items are loaded before accessing the target
   * spine item. This prevents corrupting the page counter state when navigating
   * to a later spine item while rendering is in progress.
   * (Fix for issue #1616)
   * @param spineIndex The target spine index to navigate to
   * @param sync If true, skip waiting (synchronous mode)
   */
  private waitForPreviousSpines(
    spineIndex: number,
    sync: boolean,
  ): Task.Result<boolean> {
    if (sync || spineIndex === 0) {
      return Task.newResult(true);
    }
    const frame: Task.Frame<boolean> = Task.newFrame("waitForPreviousSpines");
    frame
      .loopWithFrame((loopFrame) => {
        // Check if any previous spine item is not yet complete
        let allPreviousComplete = true;
        for (let i = 0; i < spineIndex; i++) {
          const prevItem = this.spineItems[i];
          if (!prevItem || !prevItem.complete) {
            allPreviousComplete = false;
            break;
          }
        }
        if (allPreviousComplete) {
          loopFrame.breakLoop();
        } else {
          // Wait and retry
          frame.sleep(100).then(() => {
            loopFrame.continueLoop();
          });
        }
      })
      .then(() => {
        frame.finish(true);
      });
    return frame.result();
  }

  getCurrentPageProgression(
    position: Position,
  ): Constants.PageProgression | null {
    if (this.opf.pageProgression) {
      return this.opf.pageProgression;
    } else {
      const viewItem = this.spineItems[position ? position.spineIndex : 0];
      return viewItem ? viewItem.instance.pageProgression : null;
    }
  }

  private finishPageContainer(
    viewItem: OPFViewItem,
    page: Vtree.Page,
    pageIndex: number,
  ) {
    page.container.style.display = "none";
    // Apply `display: none` before the page is made visible, so that no
    // transition of the content starts from `visibility: hidden` and keeps it
    // hidden. (Issue #2744)
    viewItem.instance.viewport.window.getComputedStyle(page.container).display;
    page.container.style.visibility = "visible";
    page.container.style.position = "";
    page.container.style.top = "";
    page.container.style.left = "";
    page.container.setAttribute(
      "data-vivliostyle-page-side",
      page.side as string,
    );
    // Do not wait for elements that have been removed from the page, e.g.,
    // because they are moved to the next page. (Issue #2725)
    page.fetchers = page.fetchers.filter(
      ({ element }) => !element || page.container.contains(element),
    );
    const oldPage = viewItem.pages[pageIndex];
    const deferredOldPage = this.takeDeferredPageReplacement(
      viewItem.item.spineIndex,
      page,
    );
    page.isFirstPage = viewItem.item.spineIndex == 0 && pageIndex == 0;
    viewItem.pages[pageIndex] = page;

    if (this.opf.epageIsRenderedPage) {
      if (pageIndex == 0 && viewItem.item.spineIndex > 0) {
        const prevItem = this.opf.spine[viewItem.item.spineIndex - 1];
        viewItem.item.epage = prevItem.epage + prevItem.epageCount;
      }
      viewItem.item.epageCount = viewItem.pages.length;
      this.opf.epageCount = this.opf.spine.reduce(
        (count, item) => count + item.epageCount,
        0,
      );

      this.opf.epageCountCallback?.(this.opf.epageCount);
    }

    const { contentContainer } = viewItem.instance.viewport;
    if (oldPage) {
      this.movePage(page, contentContainer, oldPage.container);
      oldPage.container.remove();
    } else {
      // Find insert position in contentContainer.
      let insertPos: Element | null = null;
      if (pageIndex > 0) {
        insertPos = viewItem.pages[pageIndex - 1].container.nextElementSibling;
      } else {
        for (
          let i = viewItem.item.spineIndex + 1;
          i < this.spineItems.length;
          i++
        ) {
          const item = this.spineItems[i];
          if (item && item.pages[0]) {
            insertPos = item.pages[0].container;
            break;
          }
        }
      }
      this.movePage(page, contentContainer, insertPos);
    }
    if (oldPage) {
      this.dispatchPageReplacement(oldPage, page);
    }
    if (deferredOldPage && deferredOldPage !== oldPage) {
      this.dispatchPageReplacement(deferredOldPage, page);
    }
    this.pageSheetSizeReporter(
      {
        width: viewItem.instance.pageSheetWidth,
        height: viewItem.instance.pageSheetHeight,
      },
      viewItem.instance.pageSheetSize,
      viewItem.item.spineIndex,
      viewItem.instance.pageNumberOffset + pageIndex,
      page.container,
    );
  }

  /**
   * Move a page from the box where it has been laid out to the place where it
   * is displayed.
   */
  private movePage(
    page: Vtree.Page,
    parent: HTMLElement,
    before: Element | null,
  ): void {
    // insertBefore() unloads the content of object, embed and iframe elements,
    // and that of object and embed elements may not be loaded again on a hidden
    // page. (Issue #2725)
    if ("moveBefore" in parent && page.container.isConnected) {
      (parent as any).moveBefore(page.container, before);
    } else {
      parent.insertBefore(page.container, before);
    }
  }

  private getRenderedPageCount(): number {
    let count = 0;
    for (const item of this.spineItems) {
      if (item) {
        count += item.pages.length;
      }
    }
    return count;
  }

  /**
   * Returns the index in the publication of the first page of the spine item,
   * or null if a preceding spine item is not laid out.
   */
  private getSpinePageOffset(spineIndex: number): number | null {
    let offset = 0;
    for (let index = 0; index < spineIndex; index++) {
      const viewItem = this.spineItems[index];
      if (!viewItem) {
        return null;
      }
      // Count a pending page that is not rendered yet too.
      offset += Math.max(
        viewItem.pages.length,
        viewItem.layoutPositions.length,
      );
    }
    return offset;
  }

  private getRenderedPageSizeCount(): number {
    let count = 0;
    for (const item of this.spineItems) {
      if (item) {
        count = Math.max(
          count,
          item.instance.pageNumberOffset + item.pages.length,
        );
      }
    }
    return count;
  }

  /**
   * Mark a spine item as complete if all layout positions have corresponding
   * rendered pages (Issue #1498).  When the item becomes complete, clean up
   * inherited CSS properties that were propagated to the layout box during
   * page float rendering so they don't leak into the next spine item or
   * remain in the DOM after layout (Issue #1752).
   */
  private markSpineItemCompleteIfReady(viewItem: OPFViewItem): void {
    viewItem.complete =
      viewItem.layoutPositions.length === viewItem.pages.length;
    if (viewItem.complete) {
      viewItem.instance.viewport.layoutBox.removeAttribute("style");
      this.flushDeferredPageReplacements(viewItem);
    }
  }

  private getTotalOffsetForViewItem(viewItem: OPFViewItem): number {
    const spineIndex = viewItem.item.spineIndex;
    let totalOffset = this.paginationProgress.totalOffsetsBySpine[spineIndex];
    if (totalOffset == null) {
      totalOffset = viewItem.xmldoc.getTotalOffset();
      this.paginationProgress.totalOffsetsBySpine[spineIndex] = totalOffset;
    }
    return totalOffset;
  }

  /**
   * Load all spine items (fetch and parse only, without layout) and record
   * their total offsets, so that the pagination progress fraction is
   * computed against the whole publication.
   */
  private collectTotalOffsets(): Task.Result<boolean> {
    if (this.paginationProgress.totalOffsetsReady) {
      return Task.newResult(true);
    }
    const totals = this.paginationProgress.totalOffsetsBySpine;
    let i = 0;
    const frame: Task.Frame<boolean> = Task.newFrame("collectTotalOffsets");
    frame
      .loopWithFrame((loopFrame) => {
        if (i === this.opf.spine.length) {
          loopFrame.breakLoop();
          return;
        }
        const spineIndex = i++;
        if (totals[spineIndex] != null) {
          loopFrame.continueLoop();
          return;
        }
        const item = this.opf.spine[spineIndex];
        this.opf.store.load(item.src).then((xmldoc) => {
          if (xmldoc) {
            totals[spineIndex] = xmldoc.getTotalOffset();
          }
          loopFrame.continueLoop();
        });
      })
      .then(() => {
        this.paginationProgress.totalOffsetsReady = true;
        frame.finish(true);
      });
    return frame.result();
  }

  private getTotalOffsetAll(): number {
    let total = 0;
    for (const totalOffset of this.paginationProgress.totalOffsetsBySpine) {
      if (totalOffset) {
        total += totalOffset;
      }
    }
    return total;
  }

  private getRenderedOffsetAll(): number {
    let total = 0;
    const totals = this.paginationProgress.totalOffsetsBySpine;
    const rendered = this.paginationProgress.renderedOffsetsBySpine;
    for (let i = 0; i < totals.length; i++) {
      const totalOffset = totals[i];
      if (!totalOffset) {
        continue;
      }
      const renderedOffset = rendered[i] ?? 0;
      total += Math.min(totalOffset, renderedOffset);
    }
    return total;
  }

  private reportPaginationProgress(
    viewItem: OPFViewItem,
    nextLayoutPosition: Vtree.LayoutPosition | null,
  ) {
    const hooks: Plugin.PaginationProgressHook[] = Plugin.getHooksForName(
      Plugin.HOOKS.PAGINATION_PROGRESS,
    );
    if (!hooks.length) {
      return;
    }
    const spineIndex = viewItem.item.spineIndex;
    const totalOffset = this.getTotalOffsetForViewItem(viewItem);
    let renderedOffset = totalOffset;
    if (nextLayoutPosition) {
      renderedOffset = viewItem.instance.getPosition(nextLayoutPosition, true);
    }
    if (renderedOffset < 0) {
      renderedOffset = 0;
    }
    if (renderedOffset > totalOffset) {
      renderedOffset = totalOffset;
    }
    const prevOffset =
      this.paginationProgress.renderedOffsetsBySpine[spineIndex];
    if (prevOffset != null && renderedOffset < prevOffset) {
      renderedOffset = prevOffset;
    }
    this.paginationProgress.renderedOffsetsBySpine[spineIndex] = renderedOffset;

    const pages = this.getRenderedPageCount();
    const totalOffsetAll = this.getTotalOffsetAll();
    const renderedOffsetAll = this.getRenderedOffsetAll();
    let fraction = totalOffsetAll > 0 ? renderedOffsetAll / totalOffsetAll : 0;
    if (fraction < this.paginationProgress.lastReportedFraction) {
      fraction = this.paginationProgress.lastReportedFraction;
    } else {
      this.paginationProgress.lastReportedFraction = fraction;
    }
    if (pages > this.paginationProgress.lastReportedPages) {
      this.paginationProgress.lastReportedPages = pages;
    }

    let href = viewItem.item.src;
    if (spineIndex >= (this.paginationProgress.lastReportedSpineIndex ?? -1)) {
      this.paginationProgress.lastReportedSpineIndex = spineIndex;
      this.paginationProgress.lastReportedHref = href;
    } else {
      href = this.paginationProgress.lastReportedHref ?? href;
    }

    const payload = {
      fraction,
      pages: this.paginationProgress.lastReportedPages,
      href,
    };
    for (const hook of hooks) {
      try {
        hook(payload);
      } catch (err) {
        Logging.logger.warn(err as Error);
      }
    }
  }

  private isInCounterResolveScope(): boolean {
    return this.counterStore.currentPageCountersStack.length > 0;
  }

  private hasNonEmptyPageType(page: Vtree.Page | null | undefined): boolean {
    return !!page?.pageType && page.pageType !== "";
  }

  private hasPageTypeBoundaryBetween(
    previousPage: Vtree.Page | null,
    currentPage: Vtree.Page | null,
  ): boolean {
    return (
      previousPage?.pageType != null &&
      currentPage?.pageType != null &&
      previousPage.pageType !== currentPage.pageType
    );
  }

  private resolvePageTypeForRenderSlot(
    viewItem: OPFViewItem,
    page: Vtree.Page,
    pageIndexToRender: number,
    oldPage: Vtree.Page | null,
    prevPage: Vtree.Page | null,
    nextExistingPage: Vtree.Page | null,
    inCounterResolveScopeAtStart: boolean,
  ): void {
    let shouldKeepOldPageType = false;
    if (oldPage) {
      const hasBoundaryBetweenPrevAndOld = this.hasPageTypeBoundaryBetween(
        prevPage,
        oldPage,
      );
      const nextPageContinuesOldPageType =
        nextExistingPage?.pageType === oldPage.pageType;
      const isOldPageOffsetStale = oldPage.offset !== page.offset;

      // If the old page exists, keep the pageType (named page).
      // This is necessary for named page with target-counter() to work.
      // (fix for issue #1136)
      const shouldKeepOldPageTypeInCounterResolveScope =
        // In target-counter resolution rerender, preserve the existing
        // pageType only when the old page is still layout-consistent.
        inCounterResolveScopeAtStart &&
        !isOldPageOffsetStale &&
        pageIndexToRender > 0;
      shouldKeepOldPageType =
        oldPage.pageType != null &&
        (shouldKeepOldPageTypeInCounterResolveScope ||
          pageIndexToRender === 0 ||
          oldPage.pageType === prevPage?.pageType);
      page.pageType = shouldKeepOldPageType ? oldPage.pageType : null;

      if (inCounterResolveScopeAtStart) {
        // Re-resolve the page-start type during target-counter rerender so a
        // stale named page is not reused when the new start is actually default.
        const pageStartPageType =
          viewItem.instance.getPageStartPageTypeOverride(page.position);
        if (pageStartPageType === "") {
          page.pageType = "";
        } else if (pageStartPageType) {
          page.pageType = pageStartPageType;
        }
      }

      if (!inCounterResolveScopeAtStart && !shouldKeepOldPageType) {
        const shouldUsePrevPageTypeToFixEarlyBoundary =
          pageIndexToRender > 1 &&
          hasBoundaryBetweenPrevAndOld &&
          nextPageContinuesOldPageType;
        // For a suspected one-page-early boundary, start from previous pageType
        // so the continuation page remains in the expected named-page run.
        const currentPageType = shouldUsePrevPageTypeToFixEarlyBoundary
          ? prevPage.pageType
          : null;
        viewItem.instance.styler.cascade.currentPageType = currentPageType;
        viewItem.instance.pageManager.pageCascadeInstance.currentPageType =
          currentPageType;
      }
    }

    const shouldSeedFromPrevPageType =
      !inCounterResolveScopeAtStart &&
      this.hasNonEmptyPageType(prevPage) &&
      this.hasNonEmptyPageType(nextExistingPage) &&
      prevPage.pageType !== nextExistingPage.pageType &&
      (!oldPage || oldPage.pageType == null);
    if (shouldSeedFromPrevPageType) {
      // If this slot has no reliable pageType yet, tentatively continue from
      // the previous named page to avoid early boundary drift during rerender.
      page.pageType = prevPage.pageType;
    }
  }

  private evaluateNextPageRelayout(
    oldPage: Vtree.Page | null,
    nextPage: Vtree.Page | null,
    positionChanged: boolean,
    offsetChanged: boolean,
    inCounterResolveScope: boolean,
  ): { needsRelayout: boolean; shouldCascade: boolean } {
    if (!oldPage || (!!nextPage && !positionChanged)) {
      return { needsRelayout: false, shouldCascade: false };
    }

    const shouldCascadeInCounterResolveScope =
      !!nextPage &&
      (oldPage.pageType === nextPage.pageType || !nextPage.pageType);
    const shouldResetNextPageTypeFromPositionChange =
      !!nextPage &&
      offsetChanged &&
      (!inCounterResolveScope || shouldCascadeInCounterResolveScope) &&
      (nextPage.pageType == null ||
        oldPage.pageType == null ||
        oldPage.pageType !== nextPage.pageType);
    if (shouldResetNextPageTypeFromPositionChange) {
      // If the previous page break position changed, the existing next
      // page may now start in a different named-page context.
      // Reset pageType so layoutNextPage() recalculates it.
      // (fix for issue #1497)
      nextPage.pageType = null;
    }

    // When inside a target-counter/target-text resolution scope
    // (pushPageCounters/popPageCounters), do not cascade to render
    // pages that have not been rendered yet. Creating new pages
    // inside the push/pop scope causes currentPageCounters to
    // advance, but popPageCounters then restores stale values,
    // leading to wrong page counter numbers on subsequently
    // rendered pages.
    const shouldCascadeToNextPage = !!nextPage || !inCounterResolveScope;
    return {
      needsRelayout: true,
      shouldCascade: shouldCascadeToNextPage,
    };
  }

  private preparePageCountersForRender(
    viewItem: OPFViewItem,
    pageIndexToRender: number,
  ): Vtree.Page | null {
    const oldPage = viewItem.pages[pageIndexToRender];
    // Restore page counter starts when re-rendering a page so target-counter()
    // and page-based counters stay stable across relayouts.
    const storedCounters = viewItem.pageCounterStarts[pageIndexToRender];
    const storedDocCounters = viewItem.pageDocCounterStarts[pageIndexToRender];
    if (oldPage && storedCounters) {
      this.counterStore.currentPageCounters =
        cloneCounterValues(storedCounters);
      if (storedDocCounters) {
        this.counterStore.restorePageDocCounterState(storedDocCounters);
      }
    }
    const startCounters = cloneCounterValues(
      this.counterStore.currentPageCounters,
    );
    if (!storedCounters || !oldPage) {
      viewItem.pageCounterStarts[pageIndexToRender] = startCounters;
      viewItem.pageDocCounterStarts[pageIndexToRender] =
        this.counterStore.getPageDocCounterState();
    }
    return oldPage;
  }

  private maybeRelayoutFollowingPage(
    viewItem: OPFViewItem,
    nextLayoutPosition: Vtree.LayoutPosition | null,
    oldPage: Vtree.Page | null,
    renderedPage: Vtree.Page,
  ): Task.Result<any> {
    if (!nextLayoutPosition) {
      return Task.newResult(true);
    }

    const previousLayoutPosition =
      viewItem.layoutPositions[nextLayoutPosition.page];
    viewItem.layoutPositions[nextLayoutPosition.page] = nextLayoutPosition;
    const nextPage = viewItem.pages[nextLayoutPosition.page];
    const offsetChanged = !!oldPage && renderedPage.offset !== oldPage.offset;
    const hasActivePageFloatState =
      viewItem.instance.hasActiveRootPageFloatLayoutContext();
    // Even if the source layout position is unchanged, active root page-float
    // state can still change following pages through deferred continuations.
    const positionChanged =
      !previousLayoutPosition ||
      !nextLayoutPosition.isSamePosition(previousLayoutPosition) ||
      nextLayoutPosition.highestSeenOffset !==
        previousLayoutPosition.highestSeenOffset ||
      offsetChanged ||
      hasActivePageFloatState ||
      // e.g. a table continued on the next page with other column widths
      // (Issue #2346)
      !nextLayoutPosition.hasSameFormattingContextLayouts(
        previousLayoutPosition,
      );
    const inCounterResolveScope = this.isInCounterResolveScope();
    const relayoutDecision = this.evaluateNextPageRelayout(
      oldPage,
      nextPage,
      positionChanged,
      offsetChanged,
      inCounterResolveScope,
    );
    if (!relayoutDecision.needsRelayout) {
      return Task.newResult(true);
    }

    viewItem.complete = false;
    if (!relayoutDecision.shouldCascade) {
      return Task.newResult(true);
    }
    return this.renderSinglePage(viewItem, nextLayoutPosition);
  }

  private resolveUnresolvedReferencesForPage(
    viewItem: OPFViewItem,
    page: Vtree.Page,
    pageIndex: number,
    nextLayoutPosition: Vtree.LayoutPosition | null,
  ): Task.Result<Vtree.Page> {
    const frame: Task.Frame<Vtree.Page> = Task.newFrame(
      "resolveUnresolvedReferencesForPage",
    );
    // When inside a target-counter/target-text resolution scope
    // (pushPageCounters/popPageCounters), skip processing unresolved
    // references on cascaded pages to prevent infinite re-layout loops.
    // References that remain unresolved will be resolved when their
    // target pages are rendered in the normal (non-cascade) flow.
    // (fix for issue #1686)
    const inCounterResolveScope = this.isInCounterResolveScope();
    if (inCounterResolveScope) {
      // A cascaded page can invalidate references even when it is not the
      // page that started the current counter-resolution scope. Remember the
      // actual page at the point where #1686 defers it, so the outermost pop
      // can revisit it later.
      this.deferReferencesForPage(
        viewItem,
        page,
        pageIndex,
        nextLayoutPosition,
      );
    }
    const unresolvedRefs = inCounterResolveScope
      ? []
      : this.counterStore.getUnresolvedRefsToPage(page);
    let unresolvedRefIndex = 0;
    let currentPage = page;

    frame
      .loopWithFrame((loopFrame) => {
        unresolvedRefIndex++;
        if (unresolvedRefIndex > unresolvedRefs.length) {
          loopFrame.breakLoop();
          return;
        }
        const refs = unresolvedRefs[unresolvedRefIndex - 1];
        refs.refs = refs.refs.filter(
          (ref) =>
            !ref.isResolved() && this.counterStore.isReferenceTracked(ref),
        );
        if (refs.refs.length === 0) {
          loopFrame.continueLoop();
          return;
        }
        const firstInvalidSpine = this.deferredFollowingSpineRelayoutStart;
        if (firstInvalidSpine != null && refs.spineIndex >= firstInvalidSpine) {
          // The page is laid out again with its spine item, which resolves
          // the references again (see relayoutDeferredFollowingSpines). Laying
          // out the stale page now would record moves of the targets on it,
          // which can hold them on a wrong page (Issue #2371).
          loopFrame.continueLoop();
          return;
        }
        if (
          this.viewItemsWithPostponedReferences &&
          this.counterStore.hasReferencesToTargetsNotLaidOut(
            refs.spineIndex,
            refs.pageIndex,
          )
        ) {
          // Lay out the page with the references again only once, when the
          // last of their targets is laid out. Otherwise, the pages of a table
          // of contents are laid out again for each page with a heading
          // (Issue #1652).
          this.viewItemsWithPostponedReferences.add(viewItem);
          loopFrame.continueLoop();
          return;
        }
        // Loading the spine item sets the page-based counters to continue
        // from the preceding spine item. Keep the counters of the page being
        // resolved.
        const countersBeforeLoad = this.spineItems[refs.spineIndex]
          ? null
          : cloneCounterValues(this.counterStore.currentPageCounters);
        const docCountersBeforeLoad = countersBeforeLoad
          ? this.counterStore.getPageDocCounterState()
          : null;
        this.getPageViewItem(refs.spineIndex).then((targetViewItem) => {
          if (countersBeforeLoad) {
            this.counterStore.currentPageCounters = countersBeforeLoad;
            this.counterStore.restorePageDocCounterState(docCountersBeforeLoad);
          }
          if (!targetViewItem) {
            loopFrame.continueLoop();
            return;
          }
          // Save page type states and restore them after re-rendering page.
          // This is necessary for named page with target-counter() to work.
          // (fix for issues #1272 and #1497)
          const stylerCascade = targetViewItem.instance.styler.cascade;
          const pageCascade =
            targetViewItem.instance.pageManager.pageCascadeInstance;
          const savedStylerPageTypeState = {
            currentPageType: stylerCascade.currentPageType,
            previousPageType: stylerCascade.previousPageType,
          };
          const savedPageCascadePageTypeState = {
            currentPageType: pageCascade.currentPageType,
            previousPageType: pageCascade.previousPageType,
          };
          const savedPageGroupPageCounts = clonePageGroupPageCounts(
            targetViewItem.instance.pageGroupPageCounts,
          );
          const savedCurrentPageGroupDocument =
            targetViewItem.instance.currentPageGroupDocument;

          // Save the scopes and restore them after re-rendering page.
          // This is necessary for :blank page selector to work.
          // (fix for issues #1131 and #1513)
          const scopes = targetViewItem.instance.scopes;
          targetViewItem.instance.scopes = new Map();

          // Isolate root page-float layout context only when re-rendering an
          // already rendered target page. For first-time rendering of the
          // target page, keep the normal context so deferred page-floats can
          // continue to subsequent pages.
          // (fix for issue #1094 and regression in
          // target-counter-and-page-floats.html)
          const hasRenderedFollowingPage =
            refs.pageIndex < targetViewItem.pages.length - 1;
          const hasRenderedTargetPage = !!targetViewItem.pages[refs.pageIndex];
          const shouldIsolateRootPageFloatLayoutContext =
            hasRenderedTargetPage && hasRenderedFollowingPage;
          const previousPageFloatLayoutContext =
            shouldIsolateRootPageFloatLayoutContext && refs.pageIndex > 0
              ? targetViewItem.pages[refs.pageIndex - 1]?.pageFloatLayoutContext
              : null;
          const originalRootPageFloatLayoutContext =
            shouldIsolateRootPageFloatLayoutContext
              ? targetViewItem.instance.beginIsolatedRootPageFloatLayoutContext(
                  previousPageFloatLayoutContext,
                )
              : null;

          this.counterStore.pushPageCounters(refs.pageCounters);
          this.counterStore.pushReferencesToSolve(refs.refs);
          const pos = targetViewItem.layoutPositions[refs.pageIndex];
          if (hasRenderedTargetPage) {
            // Same-page rerenders should recompute :nth(... of <page-type>)
            // from the page-group state of earlier pages only.
            targetViewItem.instance.preparePageGroupPageIndicesForRerender(
              targetViewItem.layoutPositions,
              refs.pageIndex,
            );
          }

          this.renderSinglePage(targetViewItem, pos).then((result) => {
            if (shouldIsolateRootPageFloatLayoutContext) {
              targetViewItem.instance.endIsolatedRootPageFloatLayoutContext(
                originalRootPageFloatLayoutContext,
              );
            }
            const beforeRestoreStylerCurrentPageType =
              stylerCascade.currentPageType;
            stylerCascade.currentPageType =
              savedStylerPageTypeState.currentPageType;
            stylerCascade.previousPageType =
              savedStylerPageTypeState.previousPageType;

            pageCascade.currentPageType =
              savedPageCascadePageTypeState.currentPageType;
            pageCascade.previousPageType =
              savedPageCascadePageTypeState.previousPageType;
            targetViewItem.instance.pageGroupPageCounts =
              savedPageGroupPageCounts;
            targetViewItem.instance.currentPageGroupDocument =
              savedCurrentPageGroupDocument;
            targetViewItem.instance.scopes = scopes;
            // Save the counter state BEFORE popping. After renderSinglePage,
            // currentPageCounters reflects the correct end state for the
            // target page within the pushed scope. This is the correct
            // starting state for any pending page created by cascade blocking.
            // After popPageCounters, this state is lost (restored to the
            // source spine's counters), so save it now.
            const counterStateAfterTargetRender = cloneCounterValues(
              this.counterStore.currentPageCounters,
            );
            const docCounterStateAfterTargetRender =
              this.counterStore.getPageDocCounterState();
            this.counterStore.popPageCounters();
            this.counterStore.popReferencesToSolve();
            const continueLoopAfterDeferredReferences = () => {
              const rerenderedTargetPage = result.pageAndPosition.page;
              this.resolveDeferredReferencesAfterCounterScope(
                targetViewItem,
                rerenderedTargetPage,
                result.pageAndPosition.position.pageIndex,
                result.nextLayoutPosition,
              ).then(() => loopFrame.continueLoop());
            };
            if (
              result.pageAndPosition.position.spineIndex ===
                currentPage.spineIndex &&
              result.pageAndPosition.position.pageIndex === pageIndex
            ) {
              currentPage = result.pageAndPosition.page;
            }
            // Keep the current pageType aligned when recursive rerender of
            // target-counter() shifts this page's named-page context.
            // Guard with previous value checks to avoid leaking unrelated
            // pageType updates from other rerender targets.
            const shouldSyncStylerCurrentPageType =
              !!currentPage.pageType &&
              currentPage.pageType !==
                savedStylerPageTypeState.currentPageType &&
              beforeRestoreStylerCurrentPageType !==
                result.pageAndPosition.page.pageType;
            if (shouldSyncStylerCurrentPageType) {
              stylerCascade.currentPageType = currentPage.pageType;
            }
            // Issue #1498: target-counter() resolution can leave one pending
            // layout slot (layoutPositions has next page) without an actual
            // rendered page in pages[]. Materialize that pending page here so
            // later navigation/render loops do not stop one page early.
            const isCrossSpine = targetViewItem !== viewItem;
            const firstPendingPageIndex = targetViewItem.pages.length;
            const pendingLayoutPosition =
              targetViewItem.layoutPositions[firstPendingPageIndex];
            // Recompute root page-float layout context state after rerender and
            // context restoration to avoid using stale pre-rerender state.
            const hasActiveRootPageFloatLayoutContextAfterRerender =
              targetViewItem.instance.hasActiveRootPageFloatLayoutContext();
            // In a later spine item, the pages of the target spine item are
            // not laid out again by the caller: lay out the pending page even
            // when it is for page floats deferred from the pages laid out
            // again, or they are lost (Issue #2332).
            if (
              pendingLayoutPosition &&
              (isCrossSpine ||
                !hasActiveRootPageFloatLayoutContextAfterRerender)
            ) {
              // For cross-spine cases, save/restore counter state around the
              // pending page render and use the counter state saved before
              // popPageCounters, because the global state after pop reflects
              // the source spine, not the target spine.
              const savedCountersBeforePending = isCrossSpine
                ? cloneCounterValues(this.counterStore.currentPageCounters)
                : null;
              const savedDocCountersBeforePending = isCrossSpine
                ? this.counterStore.getPageDocCounterState()
                : null;
              if (isCrossSpine) {
                this.counterStore.currentPageCounters =
                  counterStateAfterTargetRender;
                this.counterStore.restorePageDocCounterState(
                  docCounterStateAfterTargetRender,
                );
              } else {
                // The global state after pop reflects the page that started
                // the resolution, which may have been removed as a stale page
                // when the rerender moved its content to an earlier page.
                // Continue from the page before the pending page instead.
                const lastPage =
                  targetViewItem.pages[firstPendingPageIndex - 1];
                const lastPageCounters =
                  lastPage &&
                  this.counterStore.getFinishedPageCounters(lastPage);
                if (lastPageCounters) {
                  this.counterStore.currentPageCounters = lastPageCounters;
                  this.counterStore.restoreFinishedPageDocCounterState(
                    lastPage,
                  );
                }
              }
              const pageCountBeforePending = firstPendingPageIndex;
              // In a later spine item, lay out all the pending pages, e.g.
              // for several page floats deferred from the pages laid out
              // again, since nothing lays out the rest later (Issue #2332).
              // In the same spine item, the caller lays out the rest.
              const renderPendingPages = (): Task.Result<boolean> => {
                const pendingFrame: Task.Frame<boolean> =
                  Task.newFrame("renderPendingPages");
                let position: Vtree.LayoutPosition | null =
                  pendingLayoutPosition;
                pendingFrame
                  .loopWithFrame((pendingLoopFrame) => {
                    const pageCount = targetViewItem.pages.length;
                    this.renderSinglePage(targetViewItem, position).then(() => {
                      position =
                        targetViewItem.layoutPositions[
                          targetViewItem.pages.length
                        ] ?? null;
                      if (
                        isCrossSpine &&
                        position &&
                        targetViewItem.pages.length > pageCount
                      ) {
                        pendingLoopFrame.continueLoop();
                      } else {
                        pendingLoopFrame.breakLoop();
                      }
                    });
                  })
                  .then(() => pendingFrame.finish(true));
                return pendingFrame.result();
              };
              renderPendingPages().then(() => {
                if (isCrossSpine) {
                  this.markSpineItemCompleteIfReady(targetViewItem);
                }
                // After the pending page expanded the target spine,
                // pageCountersById snapshots for elements in later spines
                // are stale (page counter is off by the added pages).
                // Adjust those snapshots, shift the saved source-spine
                // counter state so subsequent pages start from the
                // corrected offset, and patch already-rendered
                // target-counter DOM nodes.
                const pageDelta =
                  targetViewItem.pages.length - pageCountBeforePending;
                if (isCrossSpine && pageDelta > 0) {
                  // The pages of the later spine items have changed sides
                  // (see below): they are laid out again.
                  const changesSides =
                    pageDelta % 2 !== 0 &&
                    !this.spinesGrownToOtherSide.has(
                      targetViewItem.item.spineIndex,
                    );
                  // A shift would also change the page numbers on and after
                  // a page where the page counter is reset or set, e.g. by
                  // the heading of the next volume (Issue #2419).
                  const resetsPageCounterLater = this.spineItems
                    .slice(targetViewItem.item.spineIndex + 1)
                    .some(
                      (laterItem) =>
                        laterItem &&
                        this.counterStore.resetsPageCounterOnAnyPage(
                          laterItem.pages,
                        ),
                    );
                  const relayoutFollowingSpines =
                    changesSides || resetsPageCounterLater;
                  // The targets in the later spine items have moved later,
                  // unless those are laid out again: then the pages and moves
                  // of the targets are recorded where they are laid out, since
                  // they may not move at all, e.g. when a blank page for a
                  // forced break to a left or right page is no longer needed.
                  // A shift would make the references to them change and this
                  // spine item shrink again, and the targets be held for
                  // moving back and forth (Issue #2352).
                  if (!relayoutFollowingSpines) {
                    this.counterStore.adjustPageCountersOfLaterSpines(
                      targetViewItem.item.spineIndex,
                      pageDelta,
                    );
                    this.counterStore.updateTargetSpinePageOffsets(
                      (spineIndex) => this.getSpinePageOffset(spineIndex),
                    );
                  }
                  // A patched value of a different size makes the layout
                  // of its page stale: lay out the pages with changed
                  // values again (Issue #2308).
                  const changedTargetIds = new Set<string>();
                  this.counterStore.updateTargetCounterNodesInPages(
                    this.getAllRenderedPages(),
                    changedTargetIds,
                  );
                  this.counterStore.unresolveReferencesForTargets(
                    changedTargetIds,
                  );
                  this.deferReferencesToTargets(changedTargetIds);
                  this.updateEPageRangesAfterPageCountChange(
                    targetViewItem,
                    targetViewItem.pages.length,
                  );
                  if (relayoutFollowingSpines) {
                    // The pages of the later spine items have changed
                    // sides: lay them out again, e.g. for a forced break
                    // to a left or right page or :left/:right page rules,
                    // instead of only shifting their page numbers
                    // (Issue #2314). Only once per spine item: the later
                    // spine items laid out on the other sides can make
                    // this one shrink again, and so on.
                    if (changesSides) {
                      this.spinesGrownToOtherSide.add(
                        targetViewItem.item.spineIndex,
                      );
                    }
                    this.deferFollowingSpinesForRelayout(
                      targetViewItem.item.spineIndex,
                    );
                  }
                  // Adjust pageCounterStarts and page-counter DOM nodes
                  // for all already-rendered later-spine viewItems so
                  // their counter(page) margins show the corrected value
                  // and future re-renders start from the right offset.
                  const expandedIdx = targetViewItem.item.spineIndex;
                  for (
                    let si = expandedIdx + 1;
                    si < this.spineItems.length;
                    si++
                  ) {
                    const laterItem = this.spineItems[si];
                    if (!laterItem) continue;
                    for (const pcs of laterItem.pageCounterStarts) {
                      if (pcs?.["page"]) {
                        pcs["page"] = pcs["page"].map((v) => v + pageDelta);
                      }
                    }
                    this.counterStore.updatePageCounterNodesInPages(
                      laterItem.pages,
                      laterItem.pageCounterStarts,
                      pageDelta,
                    );
                  }
                  // Shift the saved source-spine counter state so that
                  // when it is restored below, subsequent pages of the
                  // source spine continue with the corrected page offset.
                  if (savedCountersBeforePending) {
                    const srcPage = savedCountersBeforePending["page"];
                    if (srcPage) {
                      savedCountersBeforePending["page"] = srcPage.map(
                        (v) => v + pageDelta,
                      );
                    }
                  }
                }
                if (savedCountersBeforePending) {
                  this.counterStore.currentPageCounters =
                    savedCountersBeforePending;
                  this.counterStore.restorePageDocCounterState(
                    savedDocCountersBeforePending,
                  );
                }
                continueLoopAfterDeferredReferences();
              });
              return;
            }
            // The target spine's re-render (or cascade inside the resolve
            // scope) may have set complete=false even when no pending page
            // was created. Re-check completeness so navigation can advance
            // past this spine. Only for cross-spine cases.
            if (isCrossSpine) {
              this.markSpineItemCompleteIfReady(targetViewItem);
            }
            continueLoopAfterDeferredReferences();
          });
        });
      })
      .then(() => {
        let currentPageIndex = pageIndex;
        if (!currentPage.container.parentElement) {
          // A recursive target-counter rerender can remove the current page
          // when its content moves onto an earlier page. In that case the
          // last surviving page contains the old page's start position.
          currentPageIndex = Math.min(pageIndex, viewItem.pages.length - 1);
          currentPage = viewItem.pages[currentPageIndex];
        }
        currentPage.isLastPage =
          !viewItem.layoutPositions[currentPageIndex + 1] &&
          viewItem.item.spineIndex === this.opf.spine.length - 1;
        if (currentPage.isLastPage) {
          this.counterStore.finishLastPage(this.viewport);
        } else {
          // Resolving the references of a page can lay out the following
          // pages, up to the last page, before the page itself is laid out
          // again (Issue #2310). While following spine items are rebuilt, the
          // number of pages changes with each page; the other pages are
          // updated once the rebuild is done.
          this.counterStore.finishPageAfterLastPage(
            this.viewport,
            currentPage.container,
            this.relayoutingFollowingSpines,
          );
        }
        currentPage.container.setAttribute(
          "data-vivliostyle-page-index",
          currentPageIndex,
        );
        frame.finish(currentPage);
      });
    return frame.result();
  }

  private resolveDeferredReferencesAfterCounterScope(
    viewItem: OPFViewItem,
    page: Vtree.Page,
    pageIndex: number,
    nextLayoutPosition: Vtree.LayoutPosition | null,
  ): Task.Result<Vtree.Page> {
    // A target page may be rerendered several scopes deep. Processing its
    // newly invalidated references immediately after the innermost pop still
    // hits the #1686 recursion guard because an outer counter scope remains.
    // Keep the page until the outermost scope is restored, then drain all
    // deferred pages in order.
    this.deferReferencesForPage(viewItem, page, pageIndex, nextLayoutPosition);
    const deferredReferencePages = this.deferredReferencePages;

    if (
      this.isInCounterResolveScope() ||
      this.resolvingDeferredReferences ||
      deferredReferencePages.length === 0
    ) {
      return Task.newResult(page);
    }

    const frame: Task.Frame<Vtree.Page> = Task.newFrame(
      "resolveDeferredReferencesAfterCounterScope",
    );
    this.resolvingDeferredReferences = true;
    this.processedDeferredReferencePages = new Map();
    frame.handler = (handlerFrame, err) => {
      this.resolvingDeferredReferences = false;
      this.processedDeferredReferencePages = null;
      handlerFrame.task.raise(err, handlerFrame.parent);
    };
    frame
      .loopWithFrame((loopFrame) => {
        const entry = deferredReferencePages.shift();
        if (!entry) {
          loopFrame.breakLoop();
          return;
        }
        const currentPage =
          entry.viewItem.pages?.[entry.pageIndex] || entry.page;
        if (!this.hasUnresolvedReferencesToPage(currentPage)) {
          loopFrame.continueLoop();
          return;
        }
        let processedPageIndices = this.processedDeferredReferencePages!.get(
          entry.viewItem,
        );
        if (!processedPageIndices) {
          processedPageIndices = new Set();
          this.processedDeferredReferencePages!.set(
            entry.viewItem,
            processedPageIndices,
          );
        }
        processedPageIndices.add(entry.pageIndex);
        this.resolveUnresolvedReferencesForPage(
          entry.viewItem,
          currentPage,
          entry.pageIndex,
          entry.nextLayoutPosition,
        ).then(() => loopFrame.continueLoop());
      })
      .then(() => {
        this.resolvingDeferredReferences = false;
        this.processedDeferredReferencePages = null;
        frame.finish(page);
      });
    return frame.result();
  }

  /**
   * Resolve the references that are still postponed after all pages are laid
   * out, because there are also references to missing targets on their pages.
   */
  private resolvePostponedReferences(
    result: PageAndPosition | null,
    finalPosition: Position,
  ): Task.Result<PageAndPosition | null> {
    const viewItems = this.viewItemsWithPostponedReferences;
    this.viewItemsWithPostponedReferences = null;
    if (!viewItems?.size) {
      return Task.newResult(result);
    }
    for (const viewItem of viewItems) {
      viewItem.pages.forEach((page, pageIndex) => {
        this.deferReferencesForPage(
          viewItem,
          page,
          pageIndex,
          viewItem.layoutPositions[pageIndex + 1] ?? null,
        );
      });
    }
    const first = this.deferredReferencePages[0];
    if (!first) {
      return Task.newResult(result);
    }
    // Navigation must not lay out an added page at the same time.
    const currentTask = Task.currentTask();
    this.beginRenderingPage(currentTask);
    return Task.handle(
      "resolvePostponedReferences",
      (frame) => {
        this.resolveDeferredReferencesAfterCounterScope(
          first.viewItem,
          first.page,
          first.pageIndex,
          first.nextLayoutPosition,
        )
          // Lay out the pages that have been added, if any
          .thenAsync(() => this.renderPagesUpto(finalPosition, false))
          .then((lastResult) => {
            this.endRenderingPage(currentTask);
            frame.finish(lastResult);
          });
      },
      (frame, err) => {
        this.endRenderingPage(currentTask);
        frame.task.raise(err, frame.parent);
      },
    );
  }

  private hasUnresolvedReferencesToPage(page: Vtree.Page): boolean {
    return this.counterStore
      .getUnresolvedRefsToPage(page)
      .some((group) => group.refs.some((ref) => !ref.isResolved()));
  }

  private deferReferencesForPage(
    viewItem: OPFViewItem,
    page: Vtree.Page,
    pageIndex: number,
    nextLayoutPosition: Vtree.LayoutPosition | null,
  ): void {
    // The deferred drain is the single retry allowed after the outermost
    // counter scope. Do not let the entry currently being retried enqueue
    // itself again; cascaded pages must still join the active queue.
    if (this.processedDeferredReferencePages?.get(viewItem)?.has(pageIndex)) {
      return;
    }
    const latestPage = viewItem.pages?.[pageIndex] || page;
    if (!this.hasUnresolvedReferencesToPage(latestPage)) {
      return;
    }
    const deferredReferencePages = this.deferredReferencePages;
    const queued = deferredReferencePages.find(
      (entry) => entry.viewItem === viewItem && entry.pageIndex === pageIndex,
    );
    if (queued) {
      queued.page = latestPage;
      queued.nextLayoutPosition = nextLayoutPosition;
    } else {
      deferredReferencePages.push({
        viewItem,
        page: latestPage,
        pageIndex,
        nextLayoutPosition,
      });
    }
  }

  private deferFollowingSpinesForRelayout(spineIndex: number): void {
    this.deferSpinesForRelayoutFrom(spineIndex + 1);
  }

  private deferSpinesForRelayoutFrom(firstSpineIndex: number): void {
    this.deferredFollowingSpineRelayoutStart =
      this.deferredFollowingSpineRelayoutStart == null
        ? firstSpineIndex
        : Math.min(this.deferredFollowingSpineRelayoutStart, firstSpineIndex);
  }

  private removeDeferredReferencePages(
    shouldRemove: (entry: DeferredReferencePage) => boolean,
  ): void {
    // Keep the queue object stable because an active drain holds this array.
    for (
      let deferredIndex = this.deferredReferencePages.length - 1;
      deferredIndex >= 0;
      deferredIndex--
    ) {
      if (shouldRemove(this.deferredReferencePages[deferredIndex])) {
        this.deferredReferencePages.splice(deferredIndex, 1);
      }
    }
  }

  private updateEPageRangesAfterPageCountChange(
    viewItem: OPFViewItem,
    pageCount: number,
  ): void {
    if (!this.opf.epageIsRenderedPage) {
      return;
    }
    const spineIndex = viewItem.item.spineIndex;
    viewItem.item.epageCount = pageCount;
    let nextEPage = viewItem.item.epage + pageCount;
    for (let index = spineIndex + 1; index < this.opf.spine.length; index++) {
      const item = this.opf.spine[index];
      item.epage = nextEPage;
      nextEPage += item.epageCount;
    }
    this.opf.epageCount = this.opf.spine.reduce(
      (count, item) => count + item.epageCount,
      0,
    );
    this.opf.epageCountCallback?.(this.opf.epageCount);
  }

  private rememberDeferredPageReplacement(
    spineIndex: number,
    page: Vtree.Page,
  ): void {
    const replacements = this.deferredPageReplacements;
    let pages = replacements.get(spineIndex);
    if (!pages) {
      pages = [];
      replacements.set(spineIndex, pages);
    }
    if (!pages.includes(page)) {
      pages.push(page);
    }
  }

  private takeDeferredPageReplacement(
    spineIndex: number,
    newPage: Vtree.Page,
  ): Vtree.Page | null {
    const pages = this.deferredPageReplacements.get(spineIndex);
    if (!pages) {
      return null;
    }
    const pageIndex = pages.findIndex(
      (page) =>
        page.offset === newPage.offset &&
        !!page.isBlankPage === !!newPage.isBlankPage,
    );
    if (pageIndex < 0) {
      return null;
    }
    const [page] = pages.splice(pageIndex, 1);
    if (pages.length === 0) {
      this.deferredPageReplacements.delete(spineIndex);
    }
    return page;
  }

  private dispatchPageReplacement(
    oldPage: Vtree.Page,
    newPage: Vtree.Page,
  ): void {
    oldPage.dispatchEvent({
      type: "replaced",
      target: null,
      currentTarget: null,
      preventDefault: null,
      newPage,
    });
  }

  /**
   * Detach stale rendered pages, remembering them so a later rebuilt page can
   * dispatch the `replaced` event to any viewer still displaying them.
   */
  private retireStalePages(spineIndex: number, pages: Vtree.Page[]): void {
    for (const stalePage of pages) {
      this.rememberDeferredPageReplacement(spineIndex, stalePage);
      stalePage.container.remove();
    }
  }

  private clearFollowingSpineRelayoutState(): void {
    this.relayoutingFollowingSpines = false;
    this.relayoutingFollowingSpineStart = null;
  }

  private flushDeferredPageReplacements(viewItem: OPFViewItem): void {
    const spineIndex = viewItem.item.spineIndex;
    const oldPages = this.deferredPageReplacements.get(spineIndex);
    if (!oldPages) {
      return;
    }
    const newPages = viewItem.pages;
    for (const oldPage of oldPages) {
      const replacement = newPages.reduce<Vtree.Page | null>(
        (closest, page) => {
          if (!closest) {
            return page;
          }
          const distance = Math.abs(page.offset - oldPage.offset);
          const closestDistance = Math.abs(closest.offset - oldPage.offset);
          if (distance !== closestDistance) {
            return distance < closestDistance ? page : closest;
          }
          const sameKind = !!page.isBlankPage === !!oldPage.isBlankPage;
          const closestSameKind =
            !!closest.isBlankPage === !!oldPage.isBlankPage;
          return sameKind && !closestSameKind ? page : closest;
        },
        null,
      );
      if (replacement) {
        this.dispatchPageReplacement(oldPage, replacement);
      }
    }
    this.deferredPageReplacements.delete(spineIndex);
  }

  private getAllRenderedPages(): Vtree.Page[] {
    const pages: Vtree.Page[] = [];
    for (const viewItem of this.spineItems) {
      if (viewItem) {
        pages.push(...viewItem.pages);
      }
    }
    return pages;
  }

  private updateRetainedTargetCounters(): Set<string> {
    const pages = this.getAllRenderedPages();
    const changedTargetIds = new Set<string>();
    this.counterStore.updateTargetCounterNodesInPages(pages, changedTargetIds);
    this.counterStore.updateTargetTextNodesInPages(pages, changedTargetIds);
    this.counterStore.unresolveReferencesForTargets(changedTargetIds);
    return changedTargetIds;
  }

  /**
   * Queue the pages of the targets for resolving their unresolved references,
   * which lays out the source pages of the references again. Returns the
   * first queued page, if any.
   */
  private deferReferencesToTargets(
    targetIds: Set<string>,
  ): DeferredReferencePage | null {
    const targetPages = new Map<string, DeferredReferencePage>();
    for (const id of targetIds) {
      const position = this.counterStore.pageIndicesById[id];
      if (!position) continue;
      const viewItem = this.spineItems[position.spineIndex];
      const page = viewItem?.pages[position.pageIndex];
      if (!viewItem || !page) continue;
      // The value changed, so let the page be resolved again even if the
      // active deferred drain has already processed it.
      this.processedDeferredReferencePages
        ?.get(viewItem)
        ?.delete(position.pageIndex);
      const key = `${position.spineIndex}:${position.pageIndex}`;
      targetPages.set(key, {
        viewItem,
        page,
        pageIndex: position.pageIndex,
        nextLayoutPosition:
          viewItem.layoutPositions[position.pageIndex + 1] || null,
      });
    }
    const pages = Array.from(targetPages.values());
    for (const target of pages) {
      this.deferReferencesForPage(
        target.viewItem,
        target.page,
        target.pageIndex,
        target.nextLayoutPosition,
      );
    }
    return pages[0] ?? null;
  }

  /**
   * The text of a target split across pages is completed when its last
   * fragment is laid out. Update the references laid out with the text of
   * its first fragment, and lay out their pages again (Issue #2311).
   */
  private resolveChangedTargetTexts(targetIds: Set<string>): Task.Result<any> {
    const changedTargetIds = new Set<string>();
    this.counterStore.updateTargetTextNodesInPages(
      this.getAllRenderedPages(),
      changedTargetIds,
      targetIds,
    );
    this.counterStore.unresolveReferencesForTargets(changedTargetIds);
    return this.resolveChangedRetainedTargetReferences(changedTargetIds);
  }

  private resolveChangedRetainedTargetReferences(
    targetIds: Set<string>,
  ): Task.Result<any> {
    const first = this.deferReferencesToTargets(targetIds);
    return first
      ? this.resolveDeferredReferencesAfterCounterScope(
          first.viewItem,
          first.page,
          first.pageIndex,
          first.nextLayoutPosition,
        )
      : Task.newResult(true);
  }

  private relayoutDeferredFollowingSpines(): number | null {
    const firstSpine = this.deferredFollowingSpineRelayoutStart;
    if (firstSpine == null) {
      return null;
    }
    this.deferredFollowingSpineRelayoutStart = null;
    this.removeDeferredReferencePages(
      (entry) => entry.viewItem.item.spineIndex >= firstSpine,
    );
    this.counterStore.discardReferencesFromSpine(firstSpine);
    let lastInvalidatedSpine: number | null = null;
    for (
      let spineIndex = firstSpine;
      spineIndex < this.spineItems.length;
      spineIndex++
    ) {
      const viewItem = this.spineItems[spineIndex];
      if (!viewItem) {
        continue;
      }
      lastInvalidatedSpine = spineIndex;
      this.retireStalePages(spineIndex, viewItem.pages);
      this.spineItems[spineIndex] = null;
      this.spineItemLoadingContinuations[spineIndex] = null;
    }
    return lastInvalidatedSpine;
  }

  private rerenderDeferredFollowingSpines(
    position: Position,
  ): Task.Result<PageAndPosition | null> {
    const frame: Task.Frame<PageAndPosition | null> = Task.newFrame(
      "rerenderDeferredFollowingSpines",
    );
    const spineCount = this.opf?.spine?.length || this.spineItems.length;
    const maxPasses = Math.max(3, spineCount * 2 + 2);
    let passCount = 0;
    let result: PageAndPosition | null = null;

    frame.handler = (handlerFrame, err) => {
      this.clearFollowingSpineRelayoutState();
      handlerFrame.task.raise(err, handlerFrame.parent);
    };

    const runNextPass = (): void => {
      const firstSpine = this.deferredFollowingSpineRelayoutStart;
      if (firstSpine == null) {
        this.clearFollowingSpineRelayoutState();
        // Write the final number of pages into the pages left by
        // finishPageAfterLastPage() during the rebuild (Issue #2310).
        this.counterStore.updateFinishedPages(this.viewport);
        frame.finish(result);
        return;
      }
      passCount++;
      if (passCount > maxPasses) {
        this.clearFollowingSpineRelayoutState();
        frame.task.raise(
          new Error("Cross-reference pagination did not stabilize"),
          frame.parent,
        );
        return;
      }

      this.relayoutingFollowingSpines = true;
      this.relayoutingFollowingSpineStart = firstSpine;
      const lastInvalidatedSpine = this.relayoutDeferredFollowingSpines();
      const rerenderPosition =
        lastInvalidatedSpine != null
          ? {
              spineIndex: lastInvalidatedSpine,
              pageIndex: Number.POSITIVE_INFINITY,
              offsetInItem: -1,
            }
          : position;
      this.renderPagesUpto(rerenderPosition, false).then((rerenderedResult) => {
        result = rerenderedResult;
        const changedTargetIds = this.updateRetainedTargetCounters();
        // Patching generated reference text is insufficient when its width
        // changes. Feed the changed targets back through the existing
        // page-level reference resolver so only retained source pages are
        // re-laid out. If one of those pages shrinks, it queues the following
        // spine suffix for the next pass without discarding the target that
        // supplied the resolved value.
        this.resolveChangedRetainedTargetReferences(changedTargetIds).then(() =>
          runNextPass(),
        );
      });
    };

    runNextPass();
    return frame.result();
  }
  /**
   * Render a single page. If the new page contains elements with ids that are
   * referenced from other pages by 'target-counter()', those pages are rendered
   * too (calling `renderSinglePage` recursively).
   */
  private renderSinglePage(
    viewItem: OPFViewItem,
    pos: Vtree.LayoutPosition | null,
  ): Task.Result<RenderSinglePageResult> {
    const frame: Task.Frame<RenderSinglePageResult> =
      Task.newFrame("renderSinglePage");

    const pageIndexToRender = pos ? Math.max(pos.page, 0) : 0;
    let renderCounts = this.pageRenderCounts.get(viewItem);
    if (!renderCounts) {
      renderCounts = [];
      this.pageRenderCounts.set(viewItem, renderCounts);
    }
    const renderCount = (renderCounts[pageIndexToRender] ?? 0) + 1;
    renderCounts[pageIndexToRender] = renderCount;
    const pageNumberContextDepth =
      viewItem.instance.getPageNumberContextDepth();
    // Issue #2013: preserve the current render slot's page number so
    // page-number remains available during target-counter() rerender cleanup.
    viewItem.instance.pushPageNumberContext(pageIndexToRender + 1);
    const restorePageNumberContext = (): void => {
      viewItem.instance.restorePageNumberContextDepth(pageNumberContextDepth);
    };
    // Task errors bypass the success callback below, so unwind this fallback
    // page-number context here before re-raising to the parent frame.
    frame.handler = (handlerFrame, err) => {
      restorePageNumberContext();
      if (err instanceof Base.LayoutLoopError) {
        err.locate(pageIndexToRender + 1, viewItem.item.src);
      }
      handlerFrame.task.raise(err, handlerFrame.parent);
    };
    if (renderCount > MAX_PAGE_RENDERS) {
      frame.task.raise(
        new Base.LayoutLoopError(
          `Layout loop detected: the page was laid out ${MAX_PAGE_RENDERS} times`,
        ),
        frame,
      );
      return frame.result();
    }
    const inCounterResolveScopeAtStart = this.isInCounterResolveScope();
    const oldPage = this.preparePageCountersForRender(
      viewItem,
      pageIndexToRender,
    );
    const prevPage =
      pageIndexToRender > 0 ? viewItem.pages[pageIndexToRender - 1] : null;
    const nextExistingPage = viewItem.pages[pageIndexToRender + 1];
    viewItem.instance.removePageFloatLayoutContextOfPreviousLayout(
      oldPage?.pageFloatLayoutContext ?? null,
    );
    let page = this.makePage(viewItem, pos);
    this.resolvePageTypeForRenderSlot(
      viewItem,
      page,
      pageIndexToRender,
      oldPage,
      prevPage,
      nextExistingPage,
      inCounterResolveScopeAtStart,
    );

    // Let the layout constraint of target-counter() targets compare the page
    // positions across spine items (Issue #2308).
    this.counterStore.setCurrentSpinePageOffset(
      this.getSpinePageOffset(viewItem.item.spineIndex),
    );
    viewItem.instance.layoutNextPage(page, pos).then((posParam) => {
      pos = posParam;
      viewItem.instance.replacePageFloatLayoutContextOfPreviousLayout(
        oldPage?.pageFloatLayoutContext ?? null,
        page.pageFloatLayoutContext,
      );
      if (!pos) {
        // A rerender can make the final page move to an earlier slot. Remove
        // stale following pages and their saved starts before storing the new
        // final page in the requested slot.
        const finalLength = pageIndexToRender + 1;
        const pageCountChanged = viewItem.pages.length > finalLength;
        if (pageCountChanged) {
          this.updateEPageRangesAfterPageCountChange(viewItem, finalLength);
        }
        this.removeDeferredReferencePages(
          (entry) =>
            entry.viewItem === viewItem && entry.pageIndex >= finalLength,
        );
        for (
          let stalePageIndex = finalLength;
          stalePageIndex < viewItem.pages.length;
          stalePageIndex++
        ) {
          this.counterStore.discardReferencesFromPage(
            viewItem.item.spineIndex,
            stalePageIndex,
          );
        }
        this.retireStalePages(
          viewItem.item.spineIndex,
          viewItem.pages.slice(finalLength),
        );
        viewItem.pages.splice(finalLength);
        viewItem.layoutPositions.splice(finalLength);
        viewItem.pageCounterStarts.splice(finalLength);
        viewItem.pageDocCounterStarts.splice(finalLength);
        if (pageCountChanged) {
          // A page can shrink while it is recursively rerendered for a target
          // in a later spine. Even during a suffix rebuild, already-rendered
          // following spines then have stale absolute counters and starts, so
          // queue them for the next stabilization pass.
          this.deferFollowingSpinesForRelayout(viewItem.item.spineIndex);
        }
      }
      const pageIndex = pos ? pos.page - 1 : pageIndexToRender;
      this.finishPageContainer(viewItem, page, pageIndex);
      this.counterStore.finishPage(page.spineIndex, pageIndex);
      if (this.counterStore.takeTargetMoved()) {
        // A target moved to this page, e.g. after it was held on another page:
        // the references to it change, so let this page be resolved again
        // even if the active deferred drain has already processed it. A
        // target moves earlier until it has moved later, once more, and then
        // only later, or it is no longer reported (see
        // CounterStore.recordTargetMove), so this ends (Issues #2355, #2361).
        this.processedDeferredReferencePages?.get(viewItem)?.delete(pageIndex);
      }
      const changedTargetTextIds = this.counterStore.takeChangedTargetTextIds();
      const collectResult = Plugin.getHooksForName(
        Plugin.HOOKS.PAGINATION_PROGRESS,
      ).length
        ? this.collectTotalOffsets()
        : Task.newResult(true);
      collectResult.then(() => {
        this.reportPaginationProgress(viewItem, pos);

        // If the position of the page break changed, re-layout the following
        // page when needed.
        let resolvedPageResult = this.maybeRelayoutFollowingPage(
          viewItem,
          pos,
          oldPage,
          page,
        ).thenAsync(() =>
          this.resolveUnresolvedReferencesForPage(
            viewItem,
            page,
            pageIndex,
            pos,
          ),
        );
        if (changedTargetTextIds.size > 0) {
          resolvedPageResult = resolvedPageResult.thenAsync((resolvedPage) => {
            const resolvedPageIndex = viewItem.pages.indexOf(resolvedPage);
            return this.resolveChangedTargetTexts(
              changedTargetTextIds,
            ).thenAsync(() =>
              // Laying out the pages with the references again can replace
              // this page too.
              Task.newResult(
                viewItem.pages[resolvedPageIndex] ??
                  viewItem.pages[
                    Math.min(pageIndex, viewItem.pages.length - 1)
                  ],
              ),
            );
          });
        }
        resolvedPageResult.then((resolvedPage) => {
          // Reference resolution may have replaced this page or moved its
          // contents to an earlier slot. Return the surviving page's actual
          // position and continuation instead of the stale render slot.
          const resolvedPageIndex = viewItem.pages.indexOf(resolvedPage);
          const resolvedNextPosition =
            viewItem.layoutPositions[resolvedPageIndex + 1] || null;
          if (!resolvedNextPosition && !inCounterResolveScopeAtStart) {
            // A final page can be produced by a nested relayout while
            // resolving a target reference. Mark the spine complete only
            // after that asynchronous work settles, otherwise navigation
            // can start the next spine against counter state still in use.
            this.markSpineItemCompleteIfReady(viewItem);
          }
          restorePageNumberContext();
          frame.finish({
            pageAndPosition: makePageAndPosition(
              resolvedPage,
              resolvedPageIndex,
            ),
            nextLayoutPosition: resolvedNextPosition,
          });
        });
      });
    });
    return frame.result();
  }

  private normalizeSeekPosition(
    position: Position,
    viewItem: OPFViewItem,
  ): Position {
    let pageIndex = position.pageIndex;
    let seekOffset = -1;
    if (pageIndex < 0) {
      seekOffset = position.offsetInItem;

      const seekOffsetPageIndex = Base.binarySearch(
        viewItem.layoutPositions.length,
        (pageIndex) => {
          // 'noLookAhead' argument of getPosition must be true, since
          // otherwise StyleInstance.currentLayoutPosition is modified
          // unintentionally.
          const offset = viewItem.instance.getPosition(
            viewItem.layoutPositions[pageIndex],
            true,
          );
          return offset > seekOffset;
        },
      );
      if (seekOffsetPageIndex === viewItem.layoutPositions.length) {
        if (viewItem.complete) {
          pageIndex = viewItem.pages.length - 1;
        } else {
          // need to search through pages that are not yet produced
          pageIndex = Number.POSITIVE_INFINITY;
        }
      } else {
        // page that contains seekOffset
        pageIndex = seekOffsetPageIndex - 1;
      }
    } else if (
      pageIndex === Number.POSITIVE_INFINITY &&
      position.offsetInItem !== -1
    ) {
      seekOffset = position.offsetInItem;
    }
    return {
      spineIndex: position.spineIndex,
      pageIndex,
      offsetInItem: seekOffset,
    } as Position;
  }

  /**
   * Find a page corresponding to a specified position among already laid out
   * pages.
   * @param sync If true, find the page synchronously (not waiting another
   *     rendering task)
   */
  findPage(
    position: Position,
    sync: boolean,
  ): Task.Result<PageAndPosition | null> {
    const frame: Task.Frame<PageAndPosition | null> = Task.newFrame("findPage");
    const waitForSuffixRelayout = (): void => {
      if (sync) {
        frame.finish(null);
        return;
      }
      frame.sleep(100).then(() => {
        this.findPage(position, sync).then((result) => frame.finish(result));
      });
    };

    this.waitForPreviousSpines(position.spineIndex, sync).then(() => {
      const relayoutingSpine = this.relayoutingFollowingSpineStart;
      if (relayoutingSpine != null && relayoutingSpine <= position.spineIndex) {
        // relayoutDeferredFollowingSpines clears the pending marker before it
        // rebuilds the suffix. Keep navigation behind the in-progress boundary
        // so it cannot observe or concurrently lay out the partial suffix.
        waitForSuffixRelayout();
        return;
      }
      const firstInvalidSpine = this.deferredFollowingSpineRelayoutStart;
      if (
        firstInvalidSpine != null &&
        firstInvalidSpine <= position.spineIndex
      ) {
        if (this.renderingAllPages) {
          // Full pagination owns the shared StyleInstance and will consume
          // the suffix marker. Do not let navigation return a cached page
          // from that invalid suffix while the rebuild is still pending.
          waitForSuffixRelayout();
          return;
        }
        if (this.isRenderingPageInAnotherTask()) {
          // Another navigation task is already rebuilding the invalid suffix.
          // Retry after it has released the shared layout and counter state.
          waitForSuffixRelayout();
          return;
        }
        // A cached page in the invalid suffix must not bypass the deferred
        // rebuild. renderPage() consumes the marker before returning it.
        this.renderPage(position).then((result) => frame.finish(result));
        return;
      }
      this.getPageViewItem(position.spineIndex).then((viewItem) => {
        if (!viewItem) {
          frame.finish(null);
          return;
        }
        let resultPage: Vtree.Page | null = null;
        let pageIndex: number;
        frame
          .loopWithFrame((loopFrame) => {
            const normalizedPosition = this.normalizeSeekPosition(
              position,
              viewItem,
            );
            pageIndex = normalizedPosition.pageIndex;
            resultPage = viewItem.pages[pageIndex];
            if (resultPage) {
              loopFrame.breakLoop();
            } else if (viewItem.complete) {
              pageIndex = viewItem.pages.length - 1;
              resultPage = viewItem.pages[pageIndex];
              loopFrame.breakLoop();
            } else if (sync) {
              this.renderPage(normalizedPosition).then((result) => {
                if (result) {
                  resultPage = result.page;
                  pageIndex = result.position.pageIndex;
                }
                loopFrame.breakLoop();
              });
            } else if (this.isRenderingPageInAnotherTask()) {
              // A background task is already materializing pages. Wait for
              // the requested page to appear instead of rendering the same
              // shared StyleInstance and CounterStore concurrently (Issue #2047).
              frame.sleep(100).then(() => {
                loopFrame.continueLoop();
              });
            } else if (
              pageIndex < viewItem.layoutPositions.length &&
              !viewItem.pages[pageIndex]
            ) {
              // The page has a pending layout position that was never
              // materialized (e.g. created during target-text resolution
              // but blocked from cascading, or the spine was recreated
              // during navigation). Render it now instead of polling
              // forever waiting for a nonexistent concurrent task.
              this.renderPage(normalizedPosition).then((result) => {
                if (result) {
                  resultPage = result.page;
                  pageIndex = result.position.pageIndex;
                }
                loopFrame.breakLoop();
              });
            } else {
              // Wait for the layout task and retry
              frame.sleep(100).then(() => {
                loopFrame.continueLoop();
              });
            }
          })
          .then(() => {
            Asserts.assert(resultPage);
            frame.finish(makePageAndPosition(resultPage, pageIndex));
          });
      });
    });
    return frame.result();
  }

  /**
   * Renders a page at the specified position.
   */
  renderPage(position: Position): Task.Result<PageAndPosition | null> {
    const currentTask = Task.currentTask();
    this.beginRenderingPage(currentTask);
    let renderingEnded = false;
    const endRendering = (): void => {
      if (!renderingEnded) {
        renderingEnded = true;
        this.endRenderingPage(currentTask);
      }
    };
    return Task.handle(
      "renderPage",
      (frame) => {
        this.renderPageTracked(position).then((result) => {
          const firstSpine = this.deferredFollowingSpineRelayoutStart;
          if (
            !this.renderingAllPages &&
            !this.relayoutingFollowingSpines &&
            firstSpine != null &&
            firstSpine <= position.spineIndex
          ) {
            // In on-demand pagination there is no final renderAllPages pass.
            // Rebuild the invalid suffix only after the current page render
            // has unwound. A changed retained reference can move its source
            // page too, so keep rebuilding the affected suffix until stable.
            this.rerenderDeferredFollowingSpines(position).then(() => {
              this.renderPageTracked(position).then((requestedResult) => {
                this.pageSheetSizeTruncator(this.getRenderedPageSizeCount());
                endRendering();
                frame.finish(requestedResult);
              });
            });
            return;
          }
          this.pageSheetSizeTruncator(this.getRenderedPageSizeCount());
          endRendering();
          frame.finish(result);
        });
      },
      (frame, err) => {
        this.clearFollowingSpineRelayoutState();
        endRendering();
        frame.task.raise(err, frame.parent);
      },
    );
  }

  // Track renderPage tasks so navigation can wait only until its requested
  // page is available, without canceling background pagination (Issue #2047).
  private renderingPageTasks = new Map<Task.Task | null, number>();

  private beginRenderingPage(task: Task.Task | null): void {
    this.renderingPageTasks.set(
      task,
      (this.renderingPageTasks.get(task) || 0) + 1,
    );
  }

  private endRenderingPage(task: Task.Task | null): void {
    const depth = this.renderingPageTasks.get(task);
    if (depth === 1) {
      this.renderingPageTasks.delete(task);
    } else if (depth) {
      this.renderingPageTasks.set(task, depth - 1);
    }
  }

  private isRenderingPageInAnotherTask(): boolean {
    const currentTask = Task.currentTask();
    return Array.from(this.renderingPageTasks.keys()).some(
      (task) => task !== currentTask,
    );
  }

  private renderPageTracked(
    position: Position,
  ): Task.Result<PageAndPosition | null> {
    const frame: Task.Frame<PageAndPosition | null> =
      Task.newFrame("renderPageTracked");
    this.getPageViewItem(position.spineIndex).then((viewItem) => {
      if (!viewItem) {
        frame.finish(null);
        return;
      }
      const normalizedPosition = this.normalizeSeekPosition(position, viewItem);
      let pageIndex = normalizedPosition.pageIndex;
      const seekOffset = normalizedPosition.offsetInItem;
      let resultPage = viewItem.pages[pageIndex];
      if (resultPage) {
        frame.finish(makePageAndPosition(resultPage, pageIndex));
        return;
      }
      frame
        .loopWithFrame((loopFrame) => {
          if (pageIndex < viewItem.layoutPositions.length) {
            loopFrame.breakLoop();
            return;
          }
          if (viewItem.complete) {
            pageIndex = viewItem.pages.length - 1;
            loopFrame.breakLoop();
            return;
          }
          let pos = viewItem.layoutPositions.at(-1);
          this.renderSinglePage(viewItem, pos).then((result) => {
            const page = result.pageAndPosition.page;
            pos = result.nextLayoutPosition;
            if (pos) {
              if (seekOffset >= 0) {
                // Searching for offset, don't know the page number.
                const offset = viewItem.instance.getPosition(pos);
                if (offset > seekOffset) {
                  resultPage = page;
                  pageIndex = viewItem.layoutPositions.length - 2;
                  loopFrame.breakLoop();
                  return;
                }
              }
              loopFrame.continueLoop();
            } else {
              resultPage = page;
              pageIndex = result.pageAndPosition.position.pageIndex;
              // Issue #1498: do not mark complete if layoutPositions and pages
              // are out of sync. A pending layout position means additional
              // page rendering is still required.
              this.markSpineItemCompleteIfReady(viewItem);
              loopFrame.breakLoop();
            }
          });
        })
        .then(() => {
          resultPage = resultPage || viewItem.pages[pageIndex];
          const pos = viewItem.layoutPositions[pageIndex];
          if (resultPage) {
            frame.finish(makePageAndPosition(resultPage, pageIndex));
            return;
          }
          this.renderSinglePage(viewItem, pos).then((result) => {
            if (!result.nextLayoutPosition) {
              // Issue #1498: keep complete=false while there are pending
              // layout positions without corresponding rendered pages.
              this.markSpineItemCompleteIfReady(viewItem);
            }
            frame.finish(result.pageAndPosition);
          });
        });
    });
    return frame.result();
  }

  renderAllPages(): Task.Result<PageAndPosition | null> {
    const frame: Task.Frame<PageAndPosition | null> =
      Task.newFrame("renderAllPages");
    const finalPosition = {
      spineIndex: this.opf.spine.length - 1,
      pageIndex: Number.POSITIVE_INFINITY,
      offsetInItem: -1,
    };
    let result: PageAndPosition | null = null;
    this.renderingAllPages = true;
    this.viewItemsWithPostponedReferences = new Set();
    frame.handler = (handlerFrame, err) => {
      this.clearFollowingSpineRelayoutState();
      this.renderingAllPages = false;
      this.viewItemsWithPostponedReferences = null;
      handlerFrame.task.raise(err, handlerFrame.parent);
    };
    const initialRendering = this.renderPagesUpto(
      finalPosition,
      false,
    ).thenAsync((initialResult) =>
      this.resolvePostponedReferences(initialResult, finalPosition),
    );
    initialRendering.then((initialResult) => {
      result = initialResult;
      const finishAfterImages = () => {
        // Wait until all images are loaded (Issue #1321). The images that have
        // not loaded are waited for, rather than checked at intervals, which
        // delayed the completion by up to the interval, and the pages are
        // checked again for images added meanwhile.
        frame
          .loopWithFrame((loopFrame) => {
            const pending = this.spineItems
              .flatMap((viewItem) => viewItem?.pages ?? [])
              .flatMap((page) => page?.fetchers ?? [])
              .filter((fetcher) => !fetcher.arrived);
            if (pending.length) {
              TaskUtil.waitForFetchers(pending).then(() => {
                loopFrame.continueLoop();
              });
            } else {
              loopFrame.breakLoop();
            }
          })
          .then(() => {
            this.pageSheetSizeTruncator(this.getRenderedPageSizeCount());
            this.renderingAllPages = false;
            frame.finish(result);
          });
      };
      const firstSpine = this.deferredFollowingSpineRelayoutStart;
      if (firstSpine == null) {
        finishAfterImages();
        return;
      }
      this.rerenderDeferredFollowingSpines(finalPosition).then(
        (rerenderedResult) => {
          result = rerenderedResult;
          finishAfterImages();
        },
      );
    });
    return frame.result();
  }

  /**
   * Render pages from (spineIndex=0, pageIndex=0) to the specified (spineIndex,
   * pageIndex).
   * @param notAllPages If true, render from biginning of specified spine item.
   */
  renderPagesUpto(
    position: Position,
    notAllPages: boolean,
  ): Task.Result<PageAndPosition | null> {
    const frame: Task.Frame<PageAndPosition | null> =
      Task.newFrame("renderPagesUpto");
    if (!position) {
      position = { spineIndex: 0, pageIndex: 0, offsetInItem: 0 };
    }
    const spineIndex = position.spineIndex;
    const pageIndex = position.pageIndex;
    let s = 0;

    if (notAllPages) {
      // Render pages from biginning of specified spine item.
      s = spineIndex;
    }

    let lastResult: PageAndPosition | null = null;
    frame
      .loopWithFrame((loopFrame) => {
        const pos = {
          spineIndex: s,
          pageIndex: s === spineIndex ? pageIndex : Number.POSITIVE_INFINITY,
          offsetInItem: s === spineIndex ? position.offsetInItem : -1,
        };
        this.renderPage(pos).then((result) => {
          lastResult = result;
          if (++s > spineIndex) {
            loopFrame.breakLoop();
          } else {
            loopFrame.continueLoop();
          }
        });
      })
      .then(() => {
        frame.finish(lastResult);
      });
    return frame.result();
  }

  /**
   * Move to the first page and render it.
   */
  firstPage(
    position: Position,
    sync: boolean,
  ): Task.Result<PageAndPosition | null> {
    return this.findPage(
      { spineIndex: 0, pageIndex: 0, offsetInItem: -1 },
      sync,
    );
  }

  /**
   * Move to the last page and render it.
   */
  lastPage(
    position: Position,
    sync: boolean,
  ): Task.Result<PageAndPosition | null> {
    return this.findPage(
      {
        spineIndex: this.opf.spine.length - 1,
        pageIndex: Number.POSITIVE_INFINITY,
        offsetInItem: -1,
      },
      sync,
    );
  }

  /**
   * Move to the next page position and render page.
   * @param sync If true, get the page synchronously (not waiting another
   *     rendering task)
   */
  nextPage(
    position: Position,
    sync: boolean,
  ): Task.Result<PageAndPosition | null> {
    let spineIndex = position.spineIndex;
    let pageIndex = position.pageIndex;
    const frame: Task.Frame<PageAndPosition | null> = Task.newFrame("nextPage");
    this.getPageViewItem(spineIndex).then((viewItem) => {
      if (!viewItem) {
        frame.finish(null);
        return;
      }
      if (viewItem.complete && pageIndex == viewItem.pages.length - 1) {
        if (spineIndex >= this.opf.spine.length - 1) {
          frame.finish(null);
          return;
        }
        spineIndex++;
        pageIndex = 0;

        // Remove next viewItem if its first page has same side as the current page
        // to avoid unpaired page.
        const nextViewItem = this.spineItems[spineIndex];
        const nextPage = nextViewItem && nextViewItem.pages[0];
        const currentPage = viewItem.pages.at(-1);
        if (nextPage && currentPage && nextPage.side == currentPage.side) {
          nextViewItem.pages.forEach((page) => {
            if (page.container) page.container.remove();
          });
          this.spineItems[spineIndex] = null;
          this.spineItemLoadingContinuations[spineIndex] = null;
        }
      } else {
        pageIndex++;
      }
      this.findPage({ spineIndex, pageIndex, offsetInItem: -1 }, sync).then(
        (result) => {
          if (
            result &&
            result.position.spineIndex === position.spineIndex &&
            result.position.pageIndex === position.pageIndex &&
            position.spineIndex < this.opf.spine.length - 1 &&
            this.spineItems[position.spineIndex]?.complete
          ) {
            // The spine item was not complete (e.g. its pages are laid out
            // again for references) and it ended at the current page: go on
            // to the next spine item instead of showing the page again. In
            // the last spine item, the page is shown again as the last page.
            this.nextPage(result.position, sync).thenFinish(frame);
            return;
          }
          frame.finish(result);
        },
      );
    });
    return frame.result();
  }

  /**
   * Move to the previous page and render it.
   */
  previousPage(
    position: Position,
    sync: boolean,
  ): Task.Result<PageAndPosition | null> {
    let spineIndex = position.spineIndex;
    let pageIndex = position.pageIndex;
    if (pageIndex == 0) {
      if (spineIndex == 0) {
        return Task.newResult(null as PageAndPosition | null);
      }
      spineIndex--;
      pageIndex = Number.POSITIVE_INFINITY;
    } else {
      pageIndex--;
    }
    return this.findPage({ spineIndex, pageIndex, offsetInItem: -1 }, sync);
  }

  /**
   * @param page This page should be a currently displayed page.
   */
  private isRectoPage(page: Vtree.Page, position: Position): boolean {
    const isLeft = page.side === Constants.PageSide.LEFT;
    const isLTR =
      this.getCurrentPageProgression(position) ===
      Constants.PageProgression.LTR;
    return (!isLeft && isLTR) || (isLeft && !isLTR);
  }

  /**
   * Get a spread containing the currently displayed page.
   * @param sync If true, get the spread synchronously (not waiting another
   *     rendering task)
   */
  getSpread(position: Position, sync: boolean): Task.Result<Vtree.Spread> {
    const page = this.getPage(position);
    if (!page) {
      return Task.newResult({ left: null, right: null });
    }
    const frame: Task.Frame<Vtree.Spread> = Task.newFrame("getSpread");
    const isLeft = page.side === Constants.PageSide.LEFT;
    let other: Task.Result<PageAndPosition | null>;
    if (this.isRectoPage(page, position)) {
      other = this.previousPage(position, sync);
    } else {
      other = this.nextPage(position, sync);
    }
    other.then((otherPageAndPosition) => {
      // this page may be replaced during nextPage(), so get thisPage again.
      const thisPage = this.getPage(position);

      let otherPage = otherPageAndPosition && otherPageAndPosition.page;
      if (otherPage && otherPage.side === thisPage.side) {
        // otherPage must not be same side
        otherPage = null;
      }

      if (isLeft) {
        frame.finish({ left: thisPage, right: otherPage });
      } else {
        frame.finish({ left: otherPage, right: thisPage });
      }
    });
    return frame.result();
  }

  /**
   * Move to the next spread and render pages.
   * @param sync If true, get the spread synchronously (not waiting another
   *     rendering task)
   * @returns The 'verso' page of the next spread.
   */
  nextSpread(
    position: Position,
    sync: boolean,
  ): Task.Result<PageAndPosition | null> {
    const page = this.getPage(position);
    if (!page) {
      return Task.newResult(null as PageAndPosition | null);
    }
    const isRecto = this.isRectoPage(page, position);
    const next = this.nextPage(position, sync);
    if (isRecto) {
      return next;
    } else {
      return next.thenAsync((result) => {
        if (result) {
          if (result.page.side === page.side) {
            // If same side, this is the next spread.
            return next;
          }
          const next2 = this.nextPage(result.position, sync);
          return next2.thenAsync((result2) => {
            if (result2) {
              return next2;
            } else {
              // If this is tha last spread, move to next page in the same spread.
              return next;
            }
          });
        } else {
          return Task.newResult(null as PageAndPosition | null);
        }
      });
    }
  }

  /**
   * Move to the previous spread and render pages.
   * @returns The 'recto' page of the previous spread.
   */
  previousSpread(
    position: Position,
    sync: boolean,
  ): Task.Result<PageAndPosition | null> {
    const page = this.getPage(position);
    if (!page) {
      return Task.newResult(null as PageAndPosition | null);
    }
    const isRecto = this.isRectoPage(page, position);
    const prev = this.previousPage(position, sync);
    const oldPrevPageCont = page.container.previousElementSibling;
    if (isRecto) {
      return prev.thenAsync((result) => {
        if (result) {
          if (result.page.side === page.side) {
            // If same side, this is the previous spread.
            return prev;
          }
          if (result.page.container !== oldPrevPageCont) {
            // If previous page is changed, return it.
            return prev;
          }
          return this.previousPage(result.position, sync);
        } else {
          return Task.newResult(null as PageAndPosition | null);
        }
      });
    } else {
      return prev;
    }
  }

  /**
   * Move to the epage specified by the given number (zero-based) and render it.
   */
  navigateToEPage(
    epage: number,
    position: Position,
    sync: boolean,
  ): Task.Result<PageAndPosition | null> {
    const frame: Task.Frame<PageAndPosition | null> =
      Task.newFrame("navigateToEPage");
    this.opf.resolveEPage(epage).then((position) => {
      if (position) {
        this.findPage(position, sync).thenFinish(frame);
      } else {
        frame.finish(null);
      }
    });
    return frame.result();
  }

  /**
   * Move to the page specified by the given CFI and render it.
   */
  navigateToFragment(
    fragment: string,
    position: Position,
    sync: boolean,
  ): Task.Result<PageAndPosition | null> {
    const frame: Task.Frame<PageAndPosition | null> =
      Task.newFrame("navigateToCFI");
    this.opf.resolveFragment(fragment).then((position) => {
      if (position) {
        this.findPage(position, sync).thenFinish(frame);
      } else {
        frame.finish(null);
      }
    });
    return frame.result();
  }

  private resolveSemanticFootnoteNavigationOffset(
    viewItem: OPFViewItem,
    target: Element,
  ): number | null {
    if (!SemanticFootnote.isSemanticFootnoteElement(target)) {
      return null;
    }
    const targetId = target.getAttribute("id");
    if (!targetId) {
      return null;
    }
    const targetURL = Base.resolveURL(`#${targetId}`, viewItem.xmldoc.url);
    const anchors = viewItem.xmldoc.document.getElementsByTagName("a");
    for (let i = 0; i < anchors.length; i++) {
      const anchor = anchors.item(i);
      if (!SemanticFootnote.isSemanticFootnoteNoterefElement(anchor)) {
        continue;
      }
      const anchorHref =
        anchor.getAttribute("href") ||
        anchor.getAttributeNS(Base.NS.XLINK, "href");
      if (!anchorHref) {
        continue;
      }
      if (Base.resolveURL(anchorHref, viewItem.xmldoc.url) !== targetURL) {
        continue;
      }
      return viewItem.xmldoc.getElementOffset(anchor);
    }
    return null;
  }

  /**
   * Move to the page specified by the given URL and render it.
   */
  navigateTo(
    href: string,
    position: Position,
    sync: boolean,
  ): Task.Result<PageAndPosition | null> {
    Logging.logger.debug("Navigate to", href);
    let path = this.opf.getPathFromURL(Base.stripFragment(href));
    if (!path) {
      if (this.opf.opfXML && href.startsWith("#epubcfi(")) {
        // CFI fragment is "relative" to OPF.
        path = this.opf.getPathFromURL(this.opf.opfXML.url);
      } else if (href.startsWith("#")) {
        const [url, fragment] =
          this.opf.documentURLTransformer.restoreURL(href);
        if (url) {
          path = (this.opf.opfXML && this.opf.getPathFromURL(url)) ?? url;
          href = url + (fragment ? `#${fragment}` : "");
        }
      }
      if (path == null) {
        return Task.newResult(null as PageAndPosition | null);
      }
    }
    const item = this.opf.itemMapByPath[path];
    if (!item) {
      if (
        this.opf.opfXML &&
        path == this.opf.getPathFromURL(this.opf.opfXML.url)
      ) {
        // CFI link?
        const fragmentIndex = href.indexOf("#");
        if (fragmentIndex >= 0) {
          return this.navigateToFragment(
            href.slice(fragmentIndex + 1),
            position,
            sync,
          );
        }
      }
      return Task.newResult(null as PageAndPosition | null);
    }
    const frame: Task.Frame<PageAndPosition | null> =
      Task.newFrame("navigateTo");

    this.waitForPreviousSpines(item.spineIndex, sync).then(() => {
      this.getPageViewItem(item.spineIndex).then((viewItem) => {
        if (!viewItem) {
          frame.finish(null);
          return;
        }
        const target = viewItem.xmldoc.getElement(href);
        const semanticFootnoteOffset =
          target &&
          this.resolveSemanticFootnoteNavigationOffset(viewItem, target);
        const targetOffset =
          semanticFootnoteOffset != null
            ? semanticFootnoteOffset
            : target
              ? viewItem.xmldoc.getElementOffset(target)
              : 0;
        this.findPage(
          {
            spineIndex: item.spineIndex,
            pageIndex: -1,
            offsetInItem: targetOffset,
          },
          sync,
        ).thenFinish(frame);
      });
    });
    return frame.result();
  }

  makePage(
    viewItem: OPFViewItem,
    pos: Vtree.LayoutPosition | null,
  ): Vtree.Page {
    const viewport = viewItem.instance.viewport;
    const pageCont = viewport.document.createElement("div");
    pageCont.setAttribute("data-vivliostyle-page-container", "true");
    pageCont.role = "presentation";

    if (!Constants.isDebug) {
      pageCont.style.visibility = "hidden";
    }
    viewport.layoutBox.appendChild(pageCont);
    const bleedBox = viewport.document.createElement("div");
    bleedBox.setAttribute("data-vivliostyle-bleed-box", "true");
    bleedBox.role = "presentation";
    pageCont.appendChild(bleedBox);
    const page = new Vtree.Page(pageCont, bleedBox);
    page.spineIndex = viewItem.item.spineIndex;
    // Set the spine index before layout so that the elements of the page being
    // laid out can be found by their offsets (Issue #2232).
    pageCont.setAttribute(Base.SPINE_INDEX_ATTR, String(page.spineIndex));
    page.position = pos;
    page.offset = viewItem.instance.getPosition(pos);
    if (
      page.offset === 0 &&
      !(viewItem.instance.blankPageAtStart && viewItem.pages.length === 0)
    ) {
      const id = this.opf.documentURLTransformer.transformFragment(
        "",
        viewItem.item.src,
      );
      bleedBox.setAttribute("id", id);
      page.registerElementWithId(bleedBox, id, true, {
        lang: viewItem.instance.lang,
      });
    }
    if (viewport !== this.viewport) {
      const matrix = Exprs.letterbox(
        this.viewport.width,
        this.viewport.height,
        viewport.width,
        viewport.height,
      );
      const cssMatrix = CssParser.parseValue(
        viewItem.instance.style.rootScope,
        new CssTokenizer.Tokenizer(matrix, null),
        "",
      );
      page.delayedItems.push(
        new Vtree.DelayedItem(pageCont, "transform", cssMatrix),
      );
    }
    return page;
  }

  makeObjectView(
    xmldoc: XmlDoc.XMLDocHolder,
    srcElem: Element,
    viewParent: Element,
    computedStyle: { [key: string]: Css.Val },
  ): Task.Result<Element | null> {
    let data = srcElem.getAttribute("data");
    let result: Element | null = null;
    if (data) {
      data = xmldoc.resolveURL(data);
      let mediaType = srcElem.getAttribute("media-type");
      if (!mediaType) {
        const path = this.opf.getPathFromURL(data);
        if (path) {
          const item = this.opf.itemMapByPath[path];
          if (item) {
            mediaType = item.mediaType;
          }
        }
      }
      if (mediaType) {
        const handlerSrc = this.opf.bindings[mediaType];
        if (handlerSrc) {
          result = this.viewport.document.createElement("iframe");
          (result as HTMLElement).style.border = "none";
          const srcParam = Base.lightURLEncode(data);
          const typeParam = Base.lightURLEncode(mediaType);
          const sb = new Base.StringBuffer();
          sb.append(handlerSrc);
          sb.append("?src=");
          sb.append(srcParam);
          sb.append("&type=");
          sb.append(typeParam);
          for (let c: Node | null = srcElem.firstChild; c; c = c.nextSibling) {
            if (c.nodeType == 1) {
              const ce = c as Element;
              if (ce.localName == "param" && ce.namespaceURI == Base.NS.XHTML) {
                const pname = ce.getAttribute("name");
                const pvalue = ce.getAttribute("value");
                if (pname && pvalue) {
                  sb.append("&");
                  sb.append(encodeURIComponent(pname));
                  sb.append("=");
                  sb.append(encodeURIComponent(pvalue));
                }
              }
            }
          }
          result.setAttribute("src", sb.toString());
          const width = srcElem.getAttribute("width");
          if (width) {
            result.setAttribute("width", width);
          }
          const height = srcElem.getAttribute("height");
          if (height) {
            result.setAttribute("height", height);
          }
        }
      }
    }
    if (!result) {
      result = this.viewport.document.createElement("object");
      if (data) {
        result.setAttribute("data", Base.resolveWptResourceURL(data));
      }
      result.setAttribute("data-adapt-process-children", "true");
    }

    // Need to cast because we need {Element}, not {!Element}
    return Task.newResult(result as Element);
  }

  makeMathJaxView(
    xmldoc: XmlDoc.XMLDocHolder,
    srcElem: Element,
    viewParent: Element,
    computedStyle: { [key: string]: Css.Val },
  ): Task.Result<Element | null> {
    // See if MathJax installed, use it if it is.
    const hub = getMathJaxHub();
    if (hub) {
      const doc = viewParent.ownerDocument;
      const span = doc.createElement("span");
      viewParent.appendChild(span);
      const clonedMath = doc.importNode(srcElem, true);
      this.resolveURLsInMathML(clonedMath, xmldoc);
      span.appendChild(clonedMath);
      const queue = hub["queue"];
      queue["Push"](["Typeset", hub, span]);
      const frame: Task.Frame<Element> = Task.newFrame("makeMathJaxView");
      const continuation = frame.suspend();
      queue["Push"](() => {
        continuation.schedule(span);
      });
      return frame.result();
    }
    return Task.newResult<Element | null>(null);
  }

  private resolveURLsInMathML(node: Node, xmldoc: XmlDoc.XMLDocHolder) {
    if (node == null) {
      return;
    }
    if (node.nodeType === 1 && (node as Element).tagName === "mglyph") {
      const attrs = Array.from((node as Element).attributes);
      for (const attr of attrs) {
        if (attr.name !== "src") {
          continue;
        }
        const newUrl = xmldoc.resolveURL(attr.nodeValue);
        if (attr.namespaceURI) {
          (node as Element).setAttributeNS(
            attr.namespaceURI,
            attr.name,
            newUrl,
          );
        } else {
          (node as Element).setAttribute(attr.name, newUrl);
        }
      }
    }
    if (node.firstChild) {
      this.resolveURLsInMathML(node.firstChild, xmldoc);
    }
    if (node.nextSibling) {
      this.resolveURLsInMathML(node.nextSibling, xmldoc);
    }
  }

  /** @override */
  makeCustomRenderer(xmldoc: XmlDoc.XMLDocHolder): Vgen.CustomRenderer {
    return (
      srcElem: Element,
      viewParent: Element,
      computedStyle: { [key: string]: Css.Val },
    ): Task.Result<Element | null> => {
      if (
        srcElem.localName == "object" &&
        srcElem.namespaceURI == Base.NS.XHTML
      ) {
        return this.makeObjectView(xmldoc, srcElem, viewParent, computedStyle);
      } else if (srcElem.namespaceURI == Base.NS.MATHML) {
        return this.makeMathJaxView(xmldoc, srcElem, viewParent, computedStyle);
      } else if (
        (srcElem as HTMLElement).dataset &&
        (srcElem as HTMLElement).dataset["mathTypeset"] == "true"
      ) {
        return this.makeMathJaxView(xmldoc, srcElem, viewParent, computedStyle);
      }
      return Task.newResult<Element | null>(null);
    };
  }

  getPageViewItem(spineIndex: number): Task.Result<OPFViewItem | null> {
    if (spineIndex === -1 || spineIndex >= this.opf.spine.length) {
      return Task.newResult<OPFViewItem | null>(null);
    }
    let viewItem = this.spineItems[spineIndex];
    if (viewItem) {
      return Task.newResult(viewItem);
    }
    const frame: Task.Frame<OPFViewItem> = Task.newFrame("getPageViewItem");

    // If loading for the item has already been started, suspend and wait for
    // the result.
    let loadingContinuations = this.spineItemLoadingContinuations[spineIndex];
    if (loadingContinuations) {
      const cont = frame.suspend();
      loadingContinuations.push(cont);
      return frame.result();
    } else {
      loadingContinuations = this.spineItemLoadingContinuations[spineIndex] =
        [];
    }
    const item = this.opf.spine[spineIndex];
    const store = this.opf.store;
    store.load(item.src).then((xmldoc: XmlDoc.XMLDocHolder) => {
      // EPUB Spine properties support
      const epubSpineProperties =
        item.itemRefElement.getAttribute("properties");
      if (epubSpineProperties) {
        xmldoc.root.setAttribute(
          "data-vivliostyle-epub-spine-properties",
          epubSpineProperties,
        );
      }
      item.title = xmldoc.document.title;
      const style = store.getStyleForDoc(xmldoc);
      const customRenderer = this.makeCustomRenderer(xmldoc);
      let viewport = this.viewport;
      const viewportSize = style.sizeViewport(
        viewport.width,
        viewport.height,
        viewport.fontSize,
        this.pref,
      );
      if (
        viewportSize.width != viewport.width ||
        viewportSize.height != viewport.height ||
        viewportSize.fontSize != viewport.fontSize
      ) {
        viewport = new Vgen.Viewport(
          viewport.window,
          viewportSize.fontSize,
          viewport.pixelRatio,
          viewport.root,
          viewportSize.width,
          viewportSize.height,
        );
      }
      const isVersoFirstPage = this.spineItems[0]?.instance.isVersoFirstPage;
      const previousViewItem = this.spineItems[spineIndex - 1];
      // Continue the page-based counters (e.g. a counter incremented in @page)
      // from the previous spine's last page. The global currentPageCounters
      // may reflect a later spine that has been destroyed and is being
      // recreated (Issue #2307).
      const prevLastPage = previousViewItem?.complete
        ? previousViewItem.pages.at(-1)
        : null;
      const prevLastPageEndCounters =
        prevLastPage && this.counterStore.getFinishedPageCounters(prevLastPage);
      if (prevLastPageEndCounters) {
        this.counterStore.currentPageCounters = prevLastPageEndCounters;
      }
      let pageNumberOffset: number;
      let pageCounterOffset: number;
      if (item.startPage !== null) {
        pageNumberOffset = item.startPage - 1;
        pageCounterOffset = pageNumberOffset;
      } else {
        if (
          spineIndex > 0 &&
          (!previousViewItem || !previousViewItem.complete)
        ) {
          // When navigate to a new spine item skipping the previous items,
          // give up calculate pageNumberOffset and use epage (or spineIndex if epage is unset).
          pageNumberOffset = item.epage || spineIndex;
          if (
            !this.opf.prePaginated &&
            pageNumberOffset % 2 == (isVersoFirstPage ? 1 : 0)
          ) {
            // Force to odd number to avoid unpaired page. (This is 0 based and even number is recto)
            // (odd and even are reversed if isVersoFirstPage is true)
            pageNumberOffset++;
          }
          pageCounterOffset = pageNumberOffset;
        } else {
          pageNumberOffset = previousViewItem
            ? previousViewItem.instance.pageNumberOffset +
              previousViewItem.pages.length
            : 0;
          // Derive the page counter offset from the previous spine's last page rather than the global currentPageCounters,
          // which may reflect stale state from a later spine that has been destroyed and is being recreated (e.g. after target-text reflow expanded an earlier spine).
          // Prefer the finished counters of that page, which include its @page `counter-reset`, `counter-set`, and `counter-increment`.
          //
          // pageCounterStarts is captured BEFORE updatePageCounters() applies them, so it is only a fallback with +1 for the standard page auto-increment.
          // Using pageCounterStarts instead of pageCountersById because the latter can be overwritten during resolve-scope cascade re-renders (finishPage),
          // making it unreliable for offset derivation.
          const prevLastPageEndPageCounters =
            prevLastPageEndCounters && prevLastPageEndCounters["page"];
          const prevLastPageCounterStarts =
            previousViewItem &&
            previousViewItem.pageCounterStarts[
              previousViewItem.pages.length - 1
            ];
          const prevLastPageCounters =
            prevLastPageCounterStarts && prevLastPageCounterStarts["page"];
          if (prevLastPageEndPageCounters?.length) {
            pageCounterOffset = prevLastPageEndPageCounters.at(-1);
          } else if (prevLastPageCounters && prevLastPageCounters.length) {
            pageCounterOffset = prevLastPageCounters.at(-1) + 1;
          } else {
            const counters = this.counterStore.currentPageCounters["page"];
            pageCounterOffset =
              !counters || !counters.length
                ? pageNumberOffset
                : counters.at(-1);
          }

          // Note: The "page" counter value differs to the "page-number" value
          // if the "page" counter has been reset by counter-reset/increment.
          // (Fix for issue #701)
        }
        if (item.skipPagesBefore !== null) {
          pageNumberOffset += item.skipPagesBefore;
          pageCounterOffset += item.skipPagesBefore;
        }
      }
      this.counterStore.forceSetPageCounter(pageCounterOffset);
      // Issue #2419: continue the outermost counters of the previous
      // document, including the page counter changed by its elements unless
      // the startPage option sets it.
      const inheritsCounters = !!previousViewItem?.complete;
      let inheritedCounters: CssCascade.DocumentCounterState | null = null;
      if (inheritsCounters) {
        // Counters on the root element change up to its end, which layout
        // may not have needed to style.
        previousViewItem.instance.styler.styleUntil(
          Number.POSITIVE_INFINITY,
          0,
        );
        inheritedCounters =
          previousViewItem.instance.styler.cascade.getDocumentCounterState();
        if (item.startPage !== null) {
          delete inheritedCounters.counters["page"];
          delete inheritedCounters.resets["page"];
        }
      }
      this.counterStore.setInheritedDocumentCounters(inheritedCounters);
      if (inheritsCounters && prevLastPage) {
        // Compare the first page with the start of the previous document's
        // last page, even if a later document was laid out in between.
        this.counterStore.restoreFinishedPageDocCounterState(prevLastPage);
        if (item.startPage !== null) {
          this.counterStore.forgetPageDocCounter("page");
        }
      } else {
        // Nothing continues from another document.
        this.counterStore.restorePageDocCounterState({
          counters: null,
          resets: null,
        });
      }
      // For env(pub-title) and env(doc-title)
      const pubTitles = this.opf.metadata && this.opf.metadata[metaTerms.title];
      const pubTitle = (pubTitles && pubTitles[0] && pubTitles[0]["v"]) || "";
      const docTitle = item.title || "";

      OPS.StyleInstance.create(
        style,
        xmldoc,
        this.opf.lang,
        viewport,
        this.clientLayout,
        this.fontMapper,
        customRenderer,
        this.opf.fallbackMap,
        pageNumberOffset,
        this.opf.documentURLTransformer,
        this.counterStore,
        this.cmykStore,
        this.pref,
        pubTitle,
        docTitle,
        this.opf.pageProgression,
        isVersoFirstPage,
      ).then((instance) => {
        if (!this.opf.pageProgression && instance.pageProgression) {
          // Use the first instance's page progression as the global page progression.
          // (Fix for issue #1260)
          this.opf.pageProgression = instance.pageProgression;
        }
        viewItem = {
          item,
          xmldoc,
          instance,
          layoutPositions: [null],
          pages: [],
          complete: false,
          pageCounterStarts: [],
          pageDocCounterStarts: [],
        };
        this.spineItems[spineIndex] = viewItem;

        frame.finish(viewItem);
        loadingContinuations.forEach((c) => {
          c.schedule(viewItem);
        });
      });
    });
    return frame.result();
  }

  removeRenderedPages() {
    const items = this.spineItems;
    for (const item of items) {
      if (item) {
        item.pages.splice(0);
      }
    }
    this.viewport.clear();
  }

  /**
   * Returns if at least one page has 'auto' size
   */
  hasAutoSizedPages(): boolean {
    const items = this.spineItems;
    for (const item of items) {
      if (item) {
        const pages = item.pages;
        for (const page of pages) {
          if (page.isAutoPageWidth && page.isAutoPageHeight) {
            return true;
          }
        }
      }
    }
    return false;
  }

  hasPages(): boolean {
    return this.spineItems.some((item) => item && item.pages.length > 0);
  }

  /**
   * Returns true if the TOC is generated from the CSS bookmarks. The
   * navigation document specified in the EPUB package document or in the
   * publication manifest takes precedence over the CSS bookmarks.
   * https://drafts.csswg.org/css-content-3/#bookmark-generation
   */
  useBookmarksForTOC(): boolean {
    return !this.opf.tocSpecified && this.counterStore.hasBookmarks();
  }

  /**
   * Returns true if a TOC is available.
   */
  hasTOC(): boolean {
    return !!this.opf.toc || this.useBookmarksForTOC();
  }

  /**
   * Create the navigation document from the CSS bookmarks collected so far,
   * in the reading order.
   */
  private createBookmarksTocDocument(): Document {
    const bookmarksByDocURL = this.counterStore.bookmarksByDocURL;
    const docs: { url: string; bookmarks: Counters.Bookmark[] }[] = [];
    for (const item of this.opf.spine) {
      const url = Base.stripFragment(item.src);
      const loadedURL = this.opf.store.get(url)?.url;
      const bookmarks =
        bookmarksByDocURL[url] ??
        (loadedURL ? bookmarksByDocURL[Base.stripFragment(loadedURL)] : null);
      if (bookmarks?.length) {
        docs.push({ url, bookmarks });
      }
    }
    return Toc.createBookmarksTocDocument(docs, this.opf.lang);
  }

  showTOC(autohide: boolean): Task.Result<Vtree.Page | null> {
    const opf = this.opf;
    const useBookmarks = this.useBookmarksForTOC();
    const tocURL = useBookmarks ? Toc.bookmarksTocURL : opf.toc?.src;
    this.tocAutohide = autohide;
    if (!tocURL) {
      return Task.newResult<Vtree.Page | null>(null);
    }
    if (
      this.tocView &&
      (this.tocView.url !== tocURL ||
        (useBookmarks &&
          this.bookmarksTocVersion !== this.counterStore.bookmarksVersion))
    ) {
      // The TOC source has changed, e.g., bookmarks were added by the layout
      // of more pages since the TOC box was created. Recreate the TOC box.
      this.tocView.page?.container.remove();
      this.tocView = undefined;
    }
    this.tocVisible = true;
    if (this.tocView && this.tocView.page) {
      this.tocView.page.container.style.visibility = "visible";
      this.tocView.page.container.setAttribute("aria-hidden", "false");
      return Task.newResult(this.tocView.page);
    }
    const frame: Task.Frame<Vtree.Page> = Task.newFrame("showTOC");
    let ready: Task.Result<unknown> = Task.newResult(null);
    if (useBookmarks && !this.tocView) {
      this.bookmarksTocVersion = this.counterStore.bookmarksVersion;
      ready = opf.store.addDocument(
        Base.toTocBoxURL(tocURL),
        this.createBookmarksTocDocument(),
      );
    }
    ready.then(() => {
      this.showTOCBox(tocURL).thenFinish(frame);
    });
    return frame.result();
  }

  private showTOCBox(tocURL: string): Task.Result<Vtree.Page> {
    const opf = this.opf;
    const frame: Task.Frame<Vtree.Page> = Task.newFrame("showTOCBox");
    if (!this.tocView) {
      this.tocView = new Toc.TOCView(
        opf.store,
        tocURL,
        opf.lang,
        this.clientLayout,
        this.fontMapper,
        this.pref,
        this,
        opf.fallbackMap,
        opf.documentURLTransformer,
        this.counterStore,
        this.cmykStore,
      );
    }
    const viewport = this.viewport;
    const tocWidth = Math.min(344, Math.round(0.67 * viewport.width) - 16);
    const tocHeight = viewport.height - 6;
    const pageCont = viewport.document.createElement("div") as HTMLElement;
    viewport.root.appendChild(pageCont);
    // pageCont.style.position = "absolute";
    if (!Constants.isDebug) {
      pageCont.style.visibility = "hidden";
    }
    // pageCont.style.left = "3px";
    // pageCont.style.top = "3px";
    pageCont.style.width = `${tocWidth + 16}px`;
    pageCont.style.maxHeight = `${tocHeight}px`;
    // pageCont.style.overflow = "scroll";
    // pageCont.style.overflowX = "hidden";
    // pageCont.style.background = "rgba(248,248,248,0.9)";
    // pageCont.style["borderRadius"] = "2px";
    // pageCont.style["boxShadow"] = "1px 1px 2px rgba(0,0,0,0.4)";

    pageCont.setAttribute("data-vivliostyle-toc-box", "true");
    pageCont.setAttribute("role", "navigation");

    this.tocView
      .showTOC(pageCont, viewport, tocWidth, tocHeight, this.viewport.fontSize)
      .then((page) => {
        pageCont.style.visibility = "visible";
        pageCont.setAttribute("aria-hidden", "false");
        frame.finish(page);
      });
    return frame.result();
  }

  hideTOC(): void {
    this.tocVisible = false;
    if (this.tocView) {
      this.tocView.hideTOC();
    }
  }

  isTOCVisible(): boolean {
    return this.tocVisible && !!this.tocView && this.tocView.isTOCVisible();
  }
}

export interface RenderSinglePageResult {
  pageAndPosition: PageAndPosition;
  nextLayoutPosition: Vtree.LayoutPosition | null;
}
