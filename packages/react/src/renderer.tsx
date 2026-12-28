import styled from "@emotion/styled";
import {
  CoreViewer,
  Navigation,
  PageViewMode,
  Payload,
  ReadyState,
} from "@vivliostyle/core";
import React, { useEffect, useRef } from "react";
import { epageFromPageNumber } from "./epage";

export type MessageType = "debug" | "info" | "warn";
export type NavigationPayload = Omit<Payload, "internal" | "href" | "content">;
export type HyperlinkPayload = Pick<Payload, "internal" | "href">;

interface VolatileState {
  docTitle: string;
  epage: number;
  epageCount: number;
  metadata: unknown;
}

type ChildrenFunction = ({
  container,
  reload,
}: {
  container: React.ReactElement;
  reload: () => void;
}) => React.ReactNode;

interface RendererProps {
  source: string;
  page?: number;
  zoom?: number;
  bookMode?: boolean;
  renderAllPages?: boolean;
  autoResize?: boolean;
  pageViewMode?: PageViewMode;
  defaultPaperSize?: {
    width: number;
    height: number;
  };
  pageBorderWidth?: number;
  fitToScreen?: boolean;
  fontSize?: number;
  background?: string;
  userStyleSheet?: string;
  authorStyleSheet?: string;
  style?: React.CSSProperties;
  onMessage?: (message: string, type: MessageType) => void;
  onError?: (error: string) => void;
  onReadyStateChange?: (state: ReadyState) => void;
  onLoad?: (state: VolatileState) => void;
  onNavigation?: (state: VolatileState) => void;
  onHyperlink?: (payload: HyperlinkPayload) => void;
  children?: React.ReactNode | ChildrenFunction;
}

export const Renderer = ({
  source,
  page = 1,
  zoom = 1,
  bookMode = true,
  fontSize = 16,
  background = "#ececec",
  renderAllPages = true,
  autoResize = true,
  pageViewMode = PageViewMode.SINGLE_PAGE,
  defaultPaperSize,
  pageBorderWidth = 1,
  fitToScreen = false,
  userStyleSheet,
  authorStyleSheet,
  style,
  onMessage,
  onError,
  onReadyStateChange,
  onLoad,
  onNavigation,
  onHyperlink,
  children,
}: RendererProps): ReturnType<ChildrenFunction> | React.ReactElement => {
  const containerRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<CoreViewer | undefined>(undefined);
  const stateRef = React.useRef<VolatileState | undefined>(undefined);
  const pageRef = useRef(page);
  pageRef.current = page;
  const loadingRef = useRef(false);
  // Use a key to force re-creation of the container element on re-mount (e.g., in StrictMode)
  const [containerKey, setContainerKey] = React.useState(0);

  function setViewerOptions() {
    const viewerOptions = {
      fontSize,
      pageViewMode,
      renderAllPages,
      autoResize,
      defaultPaperSize,
      pageBorderWidth,
    };
    instanceRef.current!.setOptions(viewerOptions);
  }

  function navigateToPage() {
    const epage = epageFromPageNumber(pageRef.current);
    instanceRef.current?.navigateToPage(Navigation.EPAGE, epage);
  }

  function loadSource() {
    const instance = instanceRef.current!;
    const documentOptions = {
      ...(userStyleSheet
        ? {
            userStyleSheet: [
              {
                [userStyleSheet.endsWith(".css") ? "url" : "text"]:
                  userStyleSheet,
              },
            ],
          }
        : null),
      ...(authorStyleSheet
        ? {
            authorStyleSheet: [
              {
                [authorStyleSheet.endsWith(".css") ? "url" : "text"]:
                  authorStyleSheet,
              },
            ],
          }
        : null),
    };

    if (bookMode) {
      instance.loadPublication(source, documentOptions);
    } else {
      instance.loadDocument({ url: source }, documentOptions, {
        fontSize,
        pageViewMode,
        zoom,
        renderAllPages,
        autoResize,
        defaultPaperSize,
        pageBorderWidth,
        fitToScreen,
      });
    }
  }

  function registerEventHandlers() {
    const getMessage = (payload: Payload) =>
      payload.content.error?.toString() ?? payload.content.messages.join("\n");

    function handleMessage(payload: Payload, type: MessageType) {
      onMessage?.(getMessage(payload), type);
    }

    const handleDebug = (payload: Payload) => handleMessage(payload, "debug");
    const handleInfo = (payload: Payload) => handleMessage(payload, "info");
    const handleWarn = (payload: Payload) => handleMessage(payload, "warn");

    function handleError(payload: Payload) {
      onError?.(getMessage(payload));
    }

    function handleReadyStateChange() {
      const { readyState } = instanceRef.current!;
      onReadyStateChange?.(readyState);
    }

    function handleDone(payload: Payload) {
      const { a: action } = payload as Payload & { a: string };
      if (action === "loadXML" || action === "loadPublication") {
        // The layout of the previous document is canceled, and the following
        // position reports are about the new one.
        loadingRef.current = true;
      }
    }

    function handleLoaded() {
      onLoad?.(stateRef.current!);
    }

    function handleNavigation(payload: NavigationPayload) {
      const { docTitle, epageCount, epage, metadata, cfi } = payload;
      const currentState = {
        docTitle,
        epageCount,
        // Omitted if the page is still the same
        epage: epage ?? stateRef.current?.epage ?? 0,
        metadata,
      };
      stateRef.current = currentState;
      onNavigation?.(currentState);
      if (
        loadingRef.current &&
        cfi &&
        instanceRef.current!.readyState === ReadyState.INTERACTIVE
      ) {
        // The viewer ignores the navigation to the page until it reports the
        // position in the loaded document. (Issue #687)
        loadingRef.current = false;
        if (epage !== epageFromPageNumber(pageRef.current)) {
          navigateToPage();
        }
      }
    }

    function handleHyperlink(payload: HyperlinkPayload) {
      onHyperlink?.(payload);
    }

    const instance = instanceRef.current!;
    instance.addListener("debug", handleDebug);
    instance.addListener("info", handleInfo);
    instance.addListener("warn", handleWarn);
    instance.addListener("error", handleError);
    instance.addListener("readystatechange", handleReadyStateChange);
    instance.addListener("done", handleDone);
    instance.addListener("loaded", handleLoaded);
    instance.addListener("nav", handleNavigation);
    instance.addListener("hyperlink", handleHyperlink);

    return () => {
      onReadyStateChange?.(ReadyState.LOADING);
      instance.removeListener("debug", handleDebug);
      instance.removeListener("info", handleInfo);
      instance.removeListener("warn", handleWarn);
      instance.removeListener("error", handleError);
      instance.removeListener("readystatechange", handleReadyStateChange);
      instance.removeListener("done", handleDone);
      instance.removeListener("loaded", handleLoaded);
      instance.removeListener("nav", handleNavigation);
      instance.removeListener("hyperlink", handleHyperlink);
    };
  }

  function initInstance() {
    instanceRef.current = new CoreViewer({
      viewportElement: containerRef.current!,
    });
  }

  // initialize document and event handlers
  useEffect(() => {
    // Increment key to force new container element, ensuring previous CoreViewer's
    // async rendering won't affect the new container (handles StrictMode double-mount)
    setContainerKey((k) => k + 1);
  }, []);

  useEffect(() => {
    initInstance();
    setViewerOptions();

    const cleanup = registerEventHandlers();
    return cleanup;
  }, [containerKey]);

  useEffect(() => {
    if (containerKey === 0) return; // Skip initial render before key is set
    loadSource();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    containerKey,
    source,
    authorStyleSheet,
    userStyleSheet,
    zoom,
    fitToScreen,
    bookMode,
  ]);

  useEffect(() => {
    setViewerOptions();
  }, [
    fontSize,
    pageViewMode,
    renderAllPages,
    autoResize,
    defaultPaperSize,
    pageBorderWidth,
  ]);

  // sync location
  useEffect(() => {
    navigateToPage();
  }, [page]);

  const container = (
    <Container
      key={containerKey}
      ref={containerRef}
      style={style}
      background={background}
    />
  );

  if (typeof children === "function" && children instanceof Function) {
    return children({ container, reload: loadSource });
  }

  return container;
};

const Container = styled.div<Pick<RendererProps, "background">>`
  overflow: scroll;
  background: ${({ background }) => background} !important;
`;
