/**
 * Copyright 2013 Google, Inc.
 * Copyright 2015 Daishinsha Inc.
 * Copyright 2019 Vivliostyle Foundation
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
 * @fileoverview Net - Fetch resource from a URL.
 */
import * as Base from "./base";
import * as Logging from "./logging";
import * as Task from "./task";
import * as TaskUtil from "./task-util";
import { Net, XmlDoc } from "./types";

/**
 * @enum {string}
 */
export enum FetchResponseType {
  ARRAYBUFFER = "arraybuffer",
  BLOB = "blob",
  DOCUMENT = "document",
  JSON = "json",
  TEXT = "text",
}

export type FetchResponse = Net.FetchResponse;

/**
 * Decode a text file in the encoding of its byte order mark, the HTTP header,
 * or the declaration in a style sheet, XML or HTML document. (Issue #2525)
 * @param contentType the value of the Content-Type header
 * @param fallbackEncoding used if there is none of them
 */
export function decodeText(
  buffer: ArrayBuffer,
  contentType: string | null,
  fallbackEncoding?: string,
): { text: string; encoding: string } {
  const [b0, b1] = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  const start = new TextDecoder("latin1").decode(buffer.slice(0, 1024));
  const labels: (string | undefined)[] = [];
  let declaredIndex = -1;
  if (b0 === 0xfe && b1 === 0xff) {
    labels.push("utf-16be");
  } else if (b0 === 0xff && b1 === 0xfe) {
    labels.push("utf-16le");
  } else if (start.startsWith("\u00ef\u00bb\u00bf")) {
    labels.push("utf-8");
  } else {
    const declared = (start.match(/^@charset "([^"]*)";/) ??
      (/xml/i.test(contentType ?? "")
        ? null
        : start
            .replace(/<!--[^]*?(-->|$)/g, "")
            .match(
              /^\s*<(?:[^]*?<)?meta\s[^>]*?charset\s*=\s*["']?([^\s"'/>;]+)/i,
            )) ??
      start.match(/^<\?xml\s[^>]*?\sencoding\s*=\s*["']([^"']+)/))?.[1];
    labels.push(
      contentType?.match(/;\s*charset\s*=\s*["']?([^\s"';]+)/i)?.[1],
      declared,
      fallbackEncoding,
    );
    declaredIndex = 1;
  }
  for (const [i, label] of labels.entries()) {
    try {
      if (label) {
        let decoder = new TextDecoder(label);
        if (i === declaredIndex && decoder.encoding.startsWith("utf-16")) {
          decoder = new TextDecoder(); // the declaration was read as ASCII
        }
        return { text: decoder.decode(buffer), encoding: decoder.encoding };
      }
    } catch (e) {
      // unknown encoding
    }
  }
  return { text: new TextDecoder().decode(buffer), encoding: "utf-8" };
}

export function fetchFromURL(
  url: string,
  opt_type?: FetchResponseType,
  opt_method?: string,
  fallbackEncoding?: string,
): Task.Result<FetchResponse> {
  const frame: Task.Frame<FetchResponse> = Task.newFrame("fetchFromURL");
  const requestInit: RequestInit = {
    method: opt_method || "GET",
    mode: "cors",
  };

  const continuation = frame.suspend();
  const response: FetchResponse = {
    status: 0,
    statusText: "",
    url,
    contentType: null,
    responseText: null,
    responseXML: null,
    responseBlob: null,
  };

  fetch(url, requestInit)
    .then((res) => {
      response.status = res.status;
      response.url = res.url;
      response.statusText = res.statusText;
      response.contentType =
        res.headers.get("Content-Type")?.replace(/;.*$/, "").toLowerCase() ??
        null;

      if (!res.ok) {
        throw new Error(
          `HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ""}`,
        );
      }
      if (opt_type === FetchResponseType.BLOB) {
        return res.blob();
      }
      if (opt_type === FetchResponseType.ARRAYBUFFER) {
        return res.arrayBuffer();
      }
      if (opt_type === FetchResponseType.JSON) {
        return res.json();
      }

      // Aozorabunko's (X)HTML support
      if (
        /\/aozorabunko\/[^/]+\/cards\/[^/]+\/files\/[^/.]+\.html$/.test(url)
      ) {
        response.contentType = "text/html";
        return res.arrayBuffer().then((buffer) => {
          response.encoding = "shift_jis";
          const decoder = new TextDecoder("Shift_JIS");
          const text = decoder.decode(buffer);
          return text;
        });
      }
      // Treat `data:,<h1>Hello</h1>` as text/html
      if (/^data:,(<|%3c)/i.test(url)) {
        response.contentType = "text/html";
      }

      return res.arrayBuffer().then((buffer) => {
        const { text, encoding } = decodeText(
          buffer,
          res.headers.get("Content-Type"),
          fallbackEncoding,
        );
        response.encoding = encoding;
        return text;
      });
    })
    .then((fetchedContent) => {
      if (
        opt_type === FetchResponseType.BLOB &&
        fetchedContent instanceof Blob
      ) {
        response.responseBlob = fetchedContent;
      } else if (
        opt_type === FetchResponseType.ARRAYBUFFER &&
        fetchedContent instanceof ArrayBuffer
      ) {
        response.responseBlob = makeBlob([fetchedContent]);
      } else if (opt_type === FetchResponseType.JSON) {
        response.responseText = JSON.stringify(fetchedContent);
      } else if (typeof fetchedContent === "string") {
        response.responseText = fetchedContent;
      }
      continuation.schedule(response);
    })
    .catch((e) => {
      if (response.status >= 400) {
        Logging.logger.warn(
          `Error fetching ${url} (${response.status}${
            response.statusText ? " " + response.statusText : ""
          })`,
        );
      } else {
        Logging.logger.warn(e, `Error fetching ${url}`);
      }
      continuation.schedule(response);
    });
  return frame.result();
}

export function makeBlob(parts: BlobPart[], opt_type?: string): Blob {
  const type = opt_type || "application/octet-stream";
  return new Blob(parts, { type });
}

export function readBlob(blob: Blob): Task.Result<ArrayBuffer> {
  const frame: Task.Frame<ArrayBuffer> = Task.newFrame("readBlob");
  const fileReader = new FileReader();
  const continuation = frame.suspend(fileReader);
  fileReader.addEventListener(
    "load",
    () => {
      continuation.schedule(fileReader.result as ArrayBuffer);
    },
    false,
  );
  fileReader.readAsArrayBuffer(blob);
  return frame.result();
}

/**
 * @return url
 */
export function createObjectURL(blob: Blob): string {
  return URL.createObjectURL(blob);
}

/**
 * @template Resource
 */
export class ResourceStore<Resource> implements Net.ResourceStore<Resource> {
  resources: { [key: string]: Resource | null } = {};
  fetchers: { [key: string]: TaskUtil.Fetcher<Resource | null> } = {};

  constructor(
    public readonly parser: (
      p1: FetchResponse,
      p2: ResourceStore<Resource>,
    ) => Task.Result<Resource | null>,
    public readonly type: FetchResponseType,
  ) {}

  /**
   * @return resource for the given URL
   */
  load(
    url: string,
    opt_required?: boolean,
    opt_message?: string,
  ): Task.Result<Resource | null> {
    url = Base.stripFragment(url);
    const resource = this.resources[url];
    if (typeof resource != "undefined") {
      return Task.newResult(resource);
    }
    return this.fetch(url, opt_required, opt_message).get();
  }

  protected fetchInner(
    url: string,
    opt_required?: boolean,
    opt_message?: string,
  ): Task.Result<Resource | null> {
    const frame: Task.Frame<Resource | null> = Task.newFrame("fetch");

    // The TOC box and the copies of a document have their own URLs
    const suffix = Base.getInternalURLSuffix(url);
    if (suffix) {
      url = url.slice(0, -suffix.length);
    }

    fetchFromURL(url, this.type).then((response) => {
      if (response.status >= 400) {
        if (opt_required) {
          throw new Error(
            (opt_message || `Failed to fetch required resource: ${url}`) +
              ` (${response.status}${
                response.statusText ? " " + response.statusText : ""
              })`,
          );
        }
      }
      if (suffix) {
        url += suffix;
        response.url = Base.stripFragment(response.url) + suffix;
      }
      response.requestedURL = url;
      this.parser(response, this).then((resource) => {
        delete this.fetchers[url];
        this.resources[url] = resource;
        frame.finish(resource);
      });
    });
    return frame.result();
  }

  /**
   * @return fetcher for the resource for the given URL
   */
  fetch(
    url: string,
    opt_required?: boolean,
    opt_message?: string,
  ): TaskUtil.Fetcher<Resource | null> | null {
    url = Base.stripFragment(url);
    const resource = this.resources[url];
    if (resource) {
      return null;
    }
    let fetcher = this.fetchers[url];
    if (!fetcher) {
      fetcher = new TaskUtil.Fetcher(
        () => this.fetchInner(url, opt_required, opt_message),
        `Fetch ${url}`,
      );
      this.fetchers[url] = fetcher;
      fetcher.start();
    }
    return fetcher;
  }

  get(url: string): XmlDoc.XMLDocHolder {
    const resource: unknown = this.resources[Base.stripFragment(url)];
    return resource as XmlDoc.XMLDocHolder;
  }

  delete(url: string) {
    delete this.resources[Base.stripFragment(url)];
  }
}

export type JSONStore = ResourceStore<Base.JSON>;

export function parseJSONResource(
  response: FetchResponse,
  store: JSONStore,
): Task.Result<Base.JSON> {
  const text = response.responseText;
  return Task.newResult(text ? Base.stringToJSON(text) : null);
}

export function newJSONStore(): JSONStore {
  return new ResourceStore(parseJSONResource, FetchResponseType.TEXT);
}

/**
 * Whether the media type is one that browsers do not display in object and
 * embed elements. They fire no `load` event then. (Issue #2995)
 */
function isUnsupportedMediaType(type: string | null): boolean {
  const mediaType = type?.split(";")[0].trim().toLowerCase();
  if (!mediaType || mediaType === "application/octet-stream") {
    return false; // unknown
  }
  if (mediaType === "application/pdf") {
    return navigator.pdfViewerEnabled === false;
  }
  return !/^(audio|image|text|video)\/|[/+](json|ogg|xml)$|javascript$/.test(
    mediaType,
  );
}

/**
 * @return holding event type (load/error/abort)
 */
export function loadElement(
  elem: Element,
  src?: string,
  alt?: string | null,
): TaskUtil.Fetcher<string> {
  // The event can come before the fetcher starts. (Issue #2995)
  let earlyEvent: Event | null = null;
  let handler = (evt: Event): void => {
    earlyEvent = evt;
  };
  for (const type of ["load", "error", "abort"]) {
    elem.addEventListener(type, (evt) => handler(evt), false);
  }
  const fetcher = new TaskUtil.Fetcher(
    () => {
      const frame: Task.Frame<string> = Task.newFrame("loadElement");
      const continuation = frame.suspend(elem);
      let done = false;
      let timeoutId: number | null = null;
      handler = (evt: Event) => {
        if (done) {
          return;
        } else {
          done = true;
        }
        // Clear timeout to prevent unnecessary callback execution
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        continuation.schedule(evt ? evt.type : "timeout");
      };
      if (elem.namespaceURI == Base.NS.SVG) {
        if (src) {
          elem.setAttributeNS(Base.NS.XLINK, "xlink:href", src);
        }
        // SVG handlers are not reliable
        timeoutId = setTimeout(handler, 300);
      } else if (elem.localName === "script") {
        timeoutId = setTimeout(handler, 3000);
      } else if (src) {
        if (elem.localName === "img") {
          const imgElem = elem as HTMLImageElement;
          // Remove loading="lazy" attribute to ensure images load immediately
          // for proper pagination (Vivliostyle needs image dimensions for layout)
          if (imgElem.loading === "lazy") {
            imgElem.loading = "eager";
          }
          imgElem.src = src;
          if (alt != null) {
            imgElem.alt = alt;
          }
          // Handle already cached images
          if (imgElem.complete) {
            // Image already loaded (from cache)
            setTimeout(() => handler(new Event("load")), 0);
          } else {
            // Set a longer timeout to handle slow networks and large images
            timeoutId = setTimeout(handler, 30000);
          }
        } else {
          (elem as any).src = src;
          if (alt != null) {
            (elem as any).alt = alt;
          }
        }
      } else if (
        elem.localName === "img" ||
        elem.localName === "embed" ||
        elem.localName === "object" ||
        elem.localName === "iframe"
      ) {
        // No src provided: element already has its source attributes set
        // (e.g., <img srcset="...">, <embed src="...">, <object data="...">).
        // Check if already loaded and set a timeout as a safety net.
        if (earlyEvent || (elem as HTMLImageElement).complete) {
          setTimeout(() => handler(earlyEvent ?? new Event("load")), 0);
        } else {
          timeoutId = setTimeout(handler, 30000);
          const url =
            elem.localName === "object"
              ? (elem as HTMLObjectElement).data
              : elem.localName === "embed"
                ? (elem as HTMLEmbedElement).src
                : "";
          const type = (elem as HTMLObjectElement).type;
          if (url && isUnsupportedMediaType(type)) {
            setTimeout(() => handler(new Event("error")), 0);
          } else if (url) {
            // Browsers may not fire an event if the file does not exist or
            // can not be displayed. (Issue #2788, #2995)
            fetch(url, { method: "HEAD" }).then(
              ({ ok, status, headers }) => {
                if (
                  status === 404 ||
                  status === 410 ||
                  // The type attribute has priority.
                  (ok &&
                    !type &&
                    isUnsupportedMediaType(headers.get("Content-Type")))
                ) {
                  handler(new Event("error"));
                }
              },
              () => {}, // The status is not available, e.g. without CORS.
            );
          }
        }
      }
      return frame.result();
    },
    `loadElement ${src || elem.localName}`,
  );
  fetcher.start();
  return fetcher;
}
