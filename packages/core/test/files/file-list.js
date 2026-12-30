module.exports = [
  {
    category: "Start page",
    files: [{ file: "", title: "Vivliostyle Viewer start page" }],
  },
  {
    category: "General",
    files: [
      { file: "empty_page.html", title: "Empty page (Issue #97)" },
      { file: "outline.html", title: "Outline (PR #183)" },
      { file: "math-sample.html", title: "MathJax (PR #212)" },
      {
        file: "prefixed_properties.html",
        title: "Prefixed properties (PR #215)",
      },
      { file: "attr-type.html", title: "Typed attr() values (Issue #1485)" },
      { file: "justification.html", title: "Justification (PR #311)" },
      {
        file: "white-space-trim.html",
        title: "CSS white-space-trim (Issue #2396)",
      },
      {
        file: "wrap-before-after.html",
        title: "CSS wrap-before and wrap-after (Issue #2397)",
      },
      {
        file: "justification_vertical.html",
        title: "Justification (vertical writing-mode, PR #352)",
      },
      {
        file: "border-width-test.html",
        title: "border-width test (PR #1085)",
      },
      {
        file: "button-border-line-wrapping.html",
        title: "Default border width of a button and line wrapping (PR #2286)",
      },
      {
        file: "shorthand-browser-values.html",
        title:
          "Shorthand values that only the browser knows (Issue #2773, Issue #2740)",
      },
      {
        file: "progress-meter-appearance-none.html",
        title: "progress and meter with appearance: none (Issue #2675)",
      },
      {
        file: "all-shorthand.html",
        title: "all shorthand property (PR #1697)",
      },
    ],
  },
  {
    category: "Document and media",
    files: [
      {
        file: "filename%23hash.html",
        title: "Reserved character in filename (Issue #2076)",
      },
      {
        file: "content-language.html",
        title: "Language in a meta element (Issue #2530)",
      },
      // The script items fail in the layout regression test on CI:
      // raw.githubusercontent.com serves .js as text/plain with nosniff.
      {
        file: "base-url/base-element.html",
        title: "Base element (Issue #604)",
      },
      {
        file: "base-url/script-src.html",
        title: "Relative script src (Issue #604)",
      },
      {
        file: "vivliostyle_media/index.html",
        title: "'vivliostyle' vs 'screen' media (PR #500)",
      },
      {
        file: "media-query-units.html",
        title:
          "Relative lengths, calc() and ranges in media queries (Issue #2669, Issue #2488, Issue #2591)",
      },
      {
        file: "media-query-conditions.html",
        title:
          "Conditions and media features in media queries (Issue #2557, Issue #2558, Issue #2559, Issue #2561, Issue #2592, Issue #2593, Issue #2642, Issue #2643, Issue #2644)",
      },
      {
        file: "lowercase-doctype",
        title: "Lowercase doctype must not cause parser error (Issue #2101)",
      },
      {
        file: ["multiple_html/first.html", "multiple_html/second.html"],
        title: "Multiple HTML files (PR #170)",
      },
      {
        file: "publication-manifest-stylesheets/publication.json",
        title:
          'Publication manifest resources with "rel": "stylesheet" (Issue #1588)',
      },
      {
        file: "publication-manifest-stylesheets/entry.html",
        title:
          'Embedded publication manifest with "rel": "stylesheet" resources (Issue #1588)',
      },
      {
        file: "target_blank_link.html",
        title: "target=_blank links (PR #269)",
      },
      { file: "link-to-viewer.html", title: "Link to Vivliostyle Viewer" },
      {
        file: "lists-attributes.html",
        title: "Attributes on list elements",
        options: "&bookMode=true",
      },
      {
        file: "object-embed-image.html",
        title: "Images in object and embed elements (Issue #2712)",
      },
      {
        file: "iframe-srcdoc-relative-url.html",
        title: "Relative URLs in the srcdoc of an iframe (Issue #2686)",
      },
      {
        file: "iframe-page-break.html",
        title: "Embedded documents moved to the next page (Issue #2725)",
      },
      {
        file: "transition.html",
        title: "Content with transitions (Issue #2744)",
      },
      {
        file: "hidden-elements.html",
        title: "Elements hidden by default (Issue #2681)",
      },
    ],
  },
  {
    category: "Ruby and text emphasis",
    files: [
      {
        file: "ruby-text-emphasis/ruby-broken-pagination.html",
        title: "Ruby broken pagination (PR #139)",
      },
      {
        file: "ruby-text-emphasis/ruby-emphasis-line-spacing-horizontal.html",
        title: "Ruby and emphasis line spacing (horizontal, Issue #1604)",
      },
      {
        file: "ruby-text-emphasis/ruby-emphasis-line-spacing-vertical.html",
        title: "Ruby and emphasis line spacing (vertical, Issue #1604)",
      },
      {
        file: "ruby-text-emphasis/ruby-emphasis-start-border-horizontal.html",
        title: "Ruby and emphasis start borders (horizontal, Issue #1604)",
      },
      {
        file: "ruby-text-emphasis/ruby-emphasis-start-border-vertical.html",
        title: "Ruby and emphasis start borders (vertical, Issue #1604)",
      },
      {
        file: "ruby-text-emphasis/ruby-margin-reset-horizontal.html",
        title:
          "Ruby margin reset and important opt-out (horizontal, Issue #1604)",
      },
      {
        file: "ruby-text-emphasis/ruby-margin-reset-vertical.html",
        title:
          "Ruby margin reset and important opt-out (vertical, Issue #1604)",
      },
      {
        file: "ruby-text-emphasis/absolute-rt-page-break-horizontal.html",
        title:
          "Absolutely positioned rt at a page break (horizontal, Issue #2162)",
      },
      {
        file: "ruby-text-emphasis/absolute-rt-page-break-vertical.html",
        title:
          "Absolutely positioned rt at a page break (vertical, Issue #2162)",
      },
      {
        file: "ruby-text-emphasis/ruby-paragraph-start.html",
        title: "Ruby on the first line of a paragraph (Issue #2891)",
      },
      {
        file: "ruby-text-emphasis/ruby-annotation-line-count.html",
        title: "Ruby annotations are not counted as lines (Issue #2440)",
      },
      {
        file: "ruby-text-emphasis/ruby-break-within-base-horizontal.html",
        title:
          "Line and page breaks within a ruby base (horizontal, Issue #2440)",
      },
      {
        file: "ruby-text-emphasis/ruby-break-within-base-vertical.html",
        title:
          "Line and page breaks within a ruby base (vertical, Issue #2440)",
      },
      {
        file: "ruby-text-emphasis/text-emphasis-position-root-lang.html",
        title:
          "text-emphasis-position at root with lang attribute (Issue #2167)",
      },
    ],
  },
  {
    category: "Selectors",
    files: [
      { file: "attr_selectors.html", title: "Attribute selectors (PR #137)" },
      { file: "selector_bug.html", title: "Selector bug (PR #177)" },
      { file: "nth_selectors.html", title: "nth selectors (PR #203)" },
      { file: "empty_selector.html", title: "empty selector (PR #205)" },
      {
        file: "ui_state_selectors.html",
        title: "UI state selectors (PR #206)",
      },
      {
        file: "last-of-type-without-type.html",
        title: ":last-of-type without an element type (Issue #3013)",
      },
      {
        file: "not-pseudo-selector.html",
        title: ":not pseudo selector (PR #208)",
      },
      {
        file: "nth-child-of.html",
        title: ":nth-child(An+B of S) selector (PR #1622)",
      },
      {
        file: "case_sensitivity/html.html",
        title: "HTML case sensitivity (Issue #95)",
      },
      {
        file: "case_sensitivity/type-selectors.xhtml",
        title: "XML type selector case sensitivity (Issue #578)",
      },
      {
        file: "case_sensitivity/attribute-selectors.xhtml",
        title: "Attribute selector case sensitivity (Issue #1972)",
      },
      {
        file: "case_sensitivity/attribute-values.html",
        title:
          "Case sensitivity of attribute values of HTML elements (Issue #2654)",
      },
      {
        file: "xml-namespace-elements.xhtml",
        title: "Elements in other XML namespaces (Issue #2492)",
      },
    ],
  },
  {
    category: "CSS parsing",
    files: [
      {
        file: "stylesheet-encodings.html",
        title: "Encodings of style sheets (Issue #2525)",
      },
      {
        file: "xml-stylesheet/index.xhtml",
        title: "Style sheets linked with xml-stylesheet (Issue #2858)",
      },
      {
        file: "css-parse-error/gradient-background-image.html",
        title: "Gradient background-image (PR #142)",
      },
      {
        file: "import-supports.html",
        title: "@import with supports() (Issue #2477)",
      },
      {
        file: "strings-with-escaped-newlines.html",
        title:
          "Escaped newlines and unclosed strings (Issue #2531, Issue #2577)",
      },
      {
        file: "escapes-in-selectors.html",
        title: "Escapes in class and ID selectors (Issue #2493)",
      },
      {
        file: "supports-font.html",
        title: "font-tech() and font-format() in @supports (Issue #2553)",
      },
      {
        file: "supports-at-rule.html",
        title: "at-rule() in @supports (Issue #2659)",
      },
      {
        file: "css-parse-error/forgiving-selector-list.html",
        title: "Syntax error in a forgiving selector list (PR #2083)",
      },
      {
        file: "css-parse-error/voided-alternative-pseudo-element.html",
        title: "Pseudo-element in a voided alternative (PR #2083)",
      },
      {
        file: "css-parse-error/unforgiving-selector-list.html",
        title: "Syntax error in an unforgiving selector list (PR #2083)",
      },
      {
        file: "css-parse-error/invalid-selector-in-a-rule.html",
        title: "Invalid selector in a rule (PR #2083)",
      },
      {
        file: "css-parse-error/invalid-page-rules.html",
        title: "Rules after invalid @page rules (Issue #2631)",
      },
      {
        file: "css-parse-error/pseudo-element-in-a-selector-list.html",
        title: "Pseudo-element in a selector list (PR #2083)",
      },
      {
        file: "css-parse-error/unknown-pseudo-class.html",
        title: "Unknown pseudo-class in a selector list (PR #2083)",
      },
      {
        file: "css-parse-error/dir-pseudo-class.html",
        title: ":dir() pseudo-class (PR #2093)",
      },
      {
        file: "css-parse-error/any-link-pseudo-class.html",
        title: ":any-link pseudo-class (PR #2093)",
      },
      {
        file: "css-parse-error/empty-and-malformed-declarations.html",
        title: "Empty and malformed declarations (Issue #2653)",
      },
      {
        file: "css-parse-error/url-with-brackets.html",
        title: "Brackets and spaces in url() (Issue #2845)",
      },
      {
        file: "css-parse-error/url-escaped-quotes.html",
        title: "Escaped quotation marks in url() (Issue #2785)",
      },
      {
        file: "css-parse-error/comment-delimiters.html",
        title: "<!-- and --> in style sheets (Issue #2563)",
      },
    ],
  },
  {
    category: "CSS nesting",
    files: [
      {
        file: "css-nesting-basic.html",
        title: "CSS Nesting basic (Issue #1032)",
      },
      {
        file: "css-nesting-conditionals.html",
        title: "CSS Nesting conditionals (Issue #1032)",
      },
    ],
  },
  {
    category: "Backgrounds, images, and effects",
    files: [
      {
        file: "background-gradient.html",
        title: "Background gradient (PR #191)",
      },
      {
        file: "background-shorthand.html",
        title: "Background shorthand (PR #213)",
      },
      {
        file: "background-shorthand-repeat-box.html",
        title:
          "background shorthand with space, round and box keywords (Issue #2655, Issue #2636)",
      },
      {
        file: "border-image-outset-without-width.html",
        title:
          "border-image shorthand with an outset and no width (Issue #2673)",
      },
      {
        file: "background-position-var.html",
        title: "background-position with var() (Issue #2116)",
      },
      {
        file: "background-position-longhand-root.html",
        title:
          "background-position longhands on the root background (Issue #2116)",
      },
      {
        file: "body-background-font-relative.html",
        title:
          "Font-relative lengths in the background of the body (Issue #2617)",
      },
      {
        file: "background-attachment-fixed.html",
        title: "Fixed backgrounds relative to the page box (Issue #2579)",
      },
      {
        file: "position-fixed.html",
        title: "position: fixed (Issue #563)",
      },
      {
        file: "position-fixed-page-padding.html",
        title: "position: fixed on pages with padding and border (Issue #563)",
      },
      { file: "filter_property.html", title: "Filter property (Issue #220)" },
      { file: "image-resolution.html", title: "image-resolution (PR #260)" },
      {
        file: "image-resolution-size-limits.html",
        title: "image-resolution with size limits (Issue #607)",
      },
      { file: "svg_properties.html", title: "SVG properties (PR #296)" },
      {
        file: "svg-document.svg",
        title:
          "SVG document without white space between the elements (PR #2798)",
      },
      {
        file: [
          "svg-fragment-references/first.html",
          "svg-fragment-references/second.html",
        ],
        title: "References to elements in inline SVG (Issue #2445)",
      },
      {
        file: "svg-in-hidden-elements.html",
        title: "SVG definitions in elements with display: none (Issue #2640)",
      },
      {
        file: "svg-attribute-units.html",
        title: "Units in SVG attributes (Issue #2649)",
      },
      { file: "compositing.html", title: "Compositing and Blending (PR #313)" },
      { file: "content-url-element.html", title: "Content URL (PR #213)" },
      {
        file: "picture-element.html",
        title: "picture element with source media (Issue #1089)",
      },
    ],
  },
  {
    category: "Cascade layers",
    files: [
      {
        file: "cascade-layers.html",
        title: "Cascade layers (Issue #977)",
      },
      {
        file: "cascade-layers-important.html",
        title: "Cascade layers with !important (Issue #977)",
      },
      {
        file: "cascade-layers-page.html",
        title: "Cascade layers with @page (Issue #977)",
      },
      {
        file: "cascade-layers-import.html",
        title: "Cascade layers with @import (Issue #977)",
      },
      {
        file: "cascade-layers-conditional.html",
        title: "Cascade layers in conditional rules (Issue #2812)",
      },
      {
        file: "style-attribute-important.html",
        title: "!important in the style attribute (Issue #3015)",
      },
      {
        file: "cascade-layers-counter-style.html",
        title: "Cascade layers with @counter-style (Issue #2110)",
      },
      {
        file: "cascade-layers-font-face.html",
        title: "Cascade layers with @font-face (Issue #2110)",
      },
    ],
  },
  {
    category: "Explicit defaulting keywords",
    files: [
      {
        file: "revert.html",
        title: "revert keyword (Issue #2111)",
      },
      {
        file: "revert-layer.html",
        title: "revert-layer keyword (Issue #2111)",
      },
      {
        file: "revert-rule.html",
        title: "revert-rule keyword (Issue #2111)",
      },
      {
        file: "revert-page.html",
        title: "Rollback keywords in @page (Issue #2111)",
      },
      {
        file: "inherit-from-source-parent.html",
        title:
          "inherit in table cells, floats, footnotes and running elements (Issue #3003)",
      },
    ],
  },
  {
    category: "Fonts and relative units",
    files: [
      {
        file: "rlh_unit/root-line-height-normal.html",
        title: "rlh with root line-height: normal (PR #2071)",
      },
      {
        file: "rlh_unit/root-line-height-numeric.html",
        title: "rlh with numeric root line-height (PR #2071)",
      },
      {
        file: "rlh_unit/root-self-reference.html",
        title: "lh/rlh on the root element itself (PR #2071)",
      },
      {
        file: "rlh_unit/root-calc-line-height.html",
        title: "lh in calc() on the root line-height (PR #2071)",
      },
      {
        file: "rlh_unit/root-calc-font-size.html",
        title: "lh in calc() on the root font-size (PR #2071)",
      },
      {
        file: "root-font-var-calc.html",
        title: "rem/rlh with font shorthand var() calc() (Issue #1955)",
      },
      {
        file: "root-calc-rem.html",
        title: "rem in calc() on the root element (PR #3010)",
      },
      {
        file: "root-font-size-viewport-units.html",
        title: "Root font size in viewport units (Issue #2511)",
      },
      {
        file: "rem_in_page_margin.html",
        title: "rem in page margin (PR #160)",
      },
      {
        file: "rem_in_relpos.html",
        title: "rem in position: relative element (PR #284)",
      },
      {
        file: "ic-unit-margin.html",
        title: "Margins using the ic unit (Issue #2197)",
      },
      {
        file: "font-relative-units-fit.html",
        title: "Boxes sized with ic and ch units (PR #2243)",
      },
      {
        file: "web_font_in_page_margin.html",
        title: "Web font in page margin (PR #161)",
      },
      {
        file: "font-feature-settings.html",
        title: "Font feature settings (PR #184)",
      },
      {
        file: "font-variation-settings.html",
        title: "font-variation-settings in @font-face (PR #1694)",
      },
      {
        file: "font-values-rules.html",
        title:
          "@font-feature-values and @font-palette-values (Issue #2469, Issue #2480)",
      },
      { file: "font_property.html", title: "Font property (PR #301)" },
      {
        file: "relative-font-keywords-root.html",
        title: "Relative font keywords on the root element (Issue #2174)",
      },
      {
        file: "relative-font-keywords-footnote.html",
        title: "Relative font keywords in a footnote (Issue #2174)",
      },
      {
        file: "absolute-font-size-keywords.html",
        title: "Absolute font size keywords with rem/rlh/em (PR #2176)",
      },
      {
        file: "font-size-calc-values.html",
        title: "calc()/clamp()/unitless font size in a footnote (PR #2176)",
      },
      {
        file: "font-size-in-footnote.html",
        title:
          "Font size declared in a footnote resolved against the source parent (PR #2176)",
      },
      {
        file: "font-size-calc-root.html",
        title: "Root font size with a math function (PR #2176)",
      },
      {
        file: "font-size-root-zero.html",
        title: "Root font size zero (PR #2176)",
      },
      {
        file: "relative-font-weight-region-rule.html",
        title: "Relative font weight in a region rule (PR #2176)",
      },
      {
        file: "font-size-lh-unit-in-footnote.html",
        title: "lh unit of a detached font-size (PR #2176)",
      },
      {
        file: "font-size-lh-unit-in-footnote-normal.html",
        title: "lh unit of a detached font-size, line-height normal (PR #2233)",
      },
      {
        file: "font-size-inherit-region-rule.html",
        title: "font-size: inherit with a region rule (PR #2176)",
      },
      {
        file: "invalid-var-font-size.html",
        title: "Invalid font sizes from a var() substitution (PR #2176)",
      },
      {
        file: "font-size-root-negative-calc.html",
        title: "Root font size with a negative calc() (PR #2176)",
      },
      {
        file: "font-size-invalid-unit-root.html",
        title: "Root font size from an invalid substituted unit (PR #2176)",
      },
      {
        file: "property-rule.html",
        title: "@property (Issue #2607)",
      },
      {
        file: "defaulting-keyword-from-var.html",
        title: "CSS-wide keyword from a var() substitution (PR #2176)",
      },
      {
        file: "invalid-var-font-weight.html",
        title: "Invalid font weight from a var() substitution (PR #2176)",
      },
      {
        file: "absolute-font-size-keyword-xxx-large.html",
        title: "xxx-large absolute font size keyword (PR #2176)",
      },
      {
        file: "line-height-lh-region-rule.html",
        title: "line-height: lh with a region rule (PR #2176)",
      },
      {
        file: "font-weight-math-function.html",
        title: "Font weight from a math function (PR #2176)",
      },
      {
        file: "font-size-math-keyword.html",
        title: "math font size keyword of a footnote (PR #2176)",
      },
      {
        file: "invalid-var-line-height.html",
        title: "Invalid line-height from a var() substitution (PR #2176)",
      },
      {
        file: "line-height-negative-calc.html",
        title: "Negative computed line-height (PR #2176)",
      },
      {
        file: "font-size-browser-unit.html",
        title: "font-size with a browser resolved unit (PR #2176)",
      },
      {
        file: "font-size-root-browser-unit.html",
        title: "Root font size from a browser resolved unit (PR #2176)",
      },
      {
        file: "line-height-root-unitless-function.html",
        title: "Root line height from a math function of numbers (PR #2176)",
      },
      {
        file: "lh-rlh-units.html",
        title: "lh and rlh units",
      },
      {
        file: "line-height-normal-units.html",
        title: "lh and rlh with normal line-height (PR #2199)",
      },
      {
        file: "font-relative-metrics.html",
        title: "Font-relative lengths with actual metrics (PR #2198)",
      },
      {
        file: "font-relative-metrics-initial.html",
        title: "Root metric calculations with initial font size (PR #2198)",
      },
      {
        file: "font-relative-metrics-region.html",
        title: "Font metrics and footnote region priority (PR #2198)",
      },
      {
        file: "deferred-font-relative-lengths.html",
        title: "Deferred font-relative lengths (PR #2198)",
      },
      {
        file: "font-relative-metrics-root.html",
        title: "Actual font metrics in root sizing (PR #2198)",
      },
      {
        file: "script-loaded-font-metrics.html",
        title: "Root metrics after a script-loaded font (PR #2198)",
        skipLayoutRegression: true,
      },
    ],
  },
  {
    category: "CSS lengths and math functions",
    files: [
      {
        file: "page-size-math-functions.html",
        title: "Page size from standalone math functions (PR #2182)",
      },
      {
        file: "page-context-color.html",
        title:
          "color of the page context used for borders and currentcolor in @page (Issue #2973)",
      },
      {
        file: "math-functions-in-shorthands.html",
        title:
          "min(), max() and clamp() in shorthands and page margins (Issue #2736, #2738)",
      },
      {
        file: "page-margin-floor-ceil.html",
        title: "floor() and ceil() in page margins (Issue #3030)",
      },
      {
        file: "calc-page-layout.html",
        title: "calc() in headings and page properties (PR #2182)",
      },
      {
        file: "page-margin-round.html",
        title: "round() with a rounding strategy in page margins (Issue #3031)",
      },
      {
        file: "calc-number-division.html",
        title: "calc() with dimensional cancellation (PR #2182)",
      },
      {
        file: "viewport_unit.html",
        title: "viewport-percentage units (PR #507)",
      },
      {
        file: "viewport_unit_vertical.html",
        title: "viewport-percentage units (vertical writing-mode, PR #507)",
      },
      {
        file: "browser-viewport-units.html",
        title: "Browser viewport units in shorthands and longhands (PR #2198)",
      },
      {
        file: "page_viewport_unit.html",
        title: "page viewport-percentage units with calc() (PR #507)",
      },
      {
        file: "browser-viewport-page-descriptors.html",
        title: "Browser viewport units in page descriptors (PR #2198)",
        // Older viewers cannot render NaN page geometry; use the local reftest.
        skipLayoutRegression: true,
      },
      {
        file: "page-partition-shape.html",
        title: "Standard shape syntax for page partitions (Issue #1425)",
      },
      {
        file: "adaptive-viewport-page-boxes.html",
        title: "Browser viewport units in adaptive page boxes (PR #2198)",
        // Older viewers cannot render NaN page geometry; use the local reftest.
        skipLayoutRegression: true,
      },
      {
        file: "integer-property-calc.html",
        title:
          "calc() with a fractional result in integer properties (Issue #2474)",
      },
    ],
  },
  {
    category: "Spread inside/outside properties",
    files: [
      {
        file: "spread-inside-outside/spread-inside-outside.html",
        title: "Spread inside/outside properties (PR #1519)",
      },
      {
        file: "spread-inside-outside/float-inside-outside.html",
        title: "Float inside/outside values (PR #1519)",
      },
      {
        file: "spread-inside-outside/page-float-inside-outside.html",
        title: "Page float inside/outside values (PR #1519)",
      },
    ],
  },
  {
    category: "Cross-references",
    files: [
      { file: "target-counter.html", title: "target-counter (PR #248)" },
      {
        file: "cross-scope-counters.html",
        title: "Cross-scope counters (Issue #1692)",
      },
      {
        file: "target-counter-and-margin-bug.html",
        title: "target-counter and margin bug",
      },
      {
        file: "target-counter-default-page-type.html",
        title: "target-counter() with default page type (PR #1714)",
      },
      {
        file: "issue2043-theme-base-toc/publication.json",
        title: "theme-base TOC vars with target-counter() (Issue #2043)",
      },
      {
        file: "target-counter-named-page-style.html",
        title: "target-counter() named page style (Issue #1966)",
      },
      {
        file: "target-counter-named-page-after-toc.html",
        title: "target-counter() named page after TOC page (Issue #2172)",
      },
      {
        file: "named-page-pre-preserved-newlines.html",
        title:
          "Named page pre continuation at preserved newlines before a span (Issue #2172)",
      },
      {
        file: "target-counter-named-pages-left-right.html",
        title: "target-counter() named pages with :left/:right (Issue #1497)",
      },
      {
        file: "target-counter-page-group-nth.html",
        title: "target-counter() with :nth(1 of Page) (Issue #1990)",
      },
      {
        file: "target-counter-page-group-blank-page.html",
        title:
          "target-counter() with :nth(1 of Page) after blank pages (Issue #2302)",
      },
      {
        file: "target-counter-recto-named-page.html",
        title:
          "target-counter() before break-before: recto with named pages (Issue #2303)",
      },
      {
        file: "target-counter-nested-page-group-nth.html",
        title: "target-counter() with nested :nth(1 of page type) (PR #2003)",
      },
      {
        file: "target-counter-missing-page.html",
        title: "target-counter() missing page (Issue #1498)",
      },
      {
        file: "target-text.html",
        title: "target-text() - Basic Tests (PR #1575)",
      },
      {
        file: "target-text-split-target.html",
        title: "target-text() of a target split across pages (Issue #2311)",
      },
      {
        file: "target-text-split-hyphen.html",
        title:
          "target-text() of a paragraph split at a hyphenated word (Issue #2329)",
      },
      {
        file: "target-text-duplicate-id.html",
        title: "target-text() with duplicate IDs across pages (Issue #2150)",
      },
      {
        file: "duplicate-fragment-targets.html",
        title: "Cross-references to duplicate fragment targets (Issue #2150)",
      },
      {
        file: "target-text-running-element.html",
        title: "target-text() in Running Elements (PR #1575)",
      },
      {
        file: [
          "target-text-multiple/first.html",
          "target-text-multiple/second.html",
          "target-text-multiple/third.html",
        ],
        title: "target-text() - Cross-Document References (PR #1575)",
      },
      {
        file: "target-text-reflow-navigation/publication.json",
        title:
          "target-text() reflow across WebPub spine navigation (Issue #1856)",
      },
      {
        file: "target-text-shrinking-spine/publication.json",
        title:
          "target-text() reflow that shrinks an earlier WebPub spine (PR #2132)",
      },
      {
        file: "target-counter-retained-source/publication.json",
        title:
          "target-counter() reflow after a retained source value changes (PR #2132)",
      },
      {
        file: "target-counter-pages-counter.html",
        title:
          "counter(pages) on a page re-rendered for target-counter() (Issue #2310)",
      },
      {
        file: "target-counter-deferred-page-float.html",
        title:
          "Deferred page float and footnote on a page re-rendered for target-counter() (Issue #2312)",
      },
      {
        file: "target-counter-moved-page-float.html",
        title:
          "target-counter() of a page float and a footnote moved to the next page (Issue #2323)",
      },
      {
        file: "target-counter-page-floats-laid-out-again.html",
        title:
          "Page floats on a page laid out again for target-counter() (Issue #2323)",
      },
      {
        file: "target-counter-page-float-no-room.html",
        title:
          "target-counter() of a page float deferred because no line fits after it (Issue #2345)",
      },
      {
        file: "target-text-page-floats-following-pages.html",
        title:
          "Page floats on the pages after pages laid out again for target-text() (Issue #2326)",
      },
      {
        file: "target-text-page-float-vertical-multicol.html",
        title:
          "Page float at the end of a vertical multi-column document after relayout (Issue #2330)",
      },
      {
        file: "target-text-page-floats-later-spine/publication.json",
        title:
          "Page floats on pages laid out again for target-text() to a later spine item (Issue #2332)",
      },
      {
        file: "target-counter-split-table-row.html",
        title:
          "Split table row on a page re-rendered for target-counter() (Issue #2313)",
      },
      {
        file: "target-counter-split-nested-table-row.html",
        title:
          "Split nested table row on a page re-rendered for target-counter() (Issue #2313)",
      },
      {
        file: "table-split-target-counter-column-widths.html",
        title:
          "Column widths of a split table with target-counter() in its first fragment (Issue #2346)",
      },
      {
        file: "table-split-nested-target-counter-column-widths.html",
        title:
          "Column widths of a split nested table with target-counter() in its first fragment (Issue #2346)",
      },
      {
        file: "target-text-split-table-cell/publication.json",
        title:
          "target-text() broken across pages in a split table row (Issue #2354)",
      },
      {
        file: "target-text-first-letter-document/publication.json",
        title:
          "target-text() with first-letter of a document in another language (PR #2412)",
      },
      {
        file: "target-text-growing-spine-blank-page/publication.json",
        title:
          "No blank page for break-before: left after a preceding spine item grows (Issue #2314)",
      },
      {
        file: "target-counter-publication-stabilize/publication.json",
        title:
          "Cross-reference relayout of a publication stabilizes (Issue #2327)",
      },
      {
        file: "target-counter-spine-side-change/publication.json",
        title:
          "Targets in later spine items after a spine item grows to the other side (Issue #2352)",
      },
      {
        file: "target-counter-no-consistent-layout.html",
        title: "target-counter() when no layout is consistent (Issue #2355)",
      },
      {
        file: "target-counter-moved-on-processed-page.html",
        title:
          "target-counter() of a target that moves to an earlier page laid out again (Issue #2355)",
      },
      {
        file: "target-counter-held-after-forced-break.html",
        title:
          "target-counter() after a forced break when no layout is consistent (Issue #2361)",
      },
      {
        file: "target-text-pagination.html",
        title:
          "target-text() references resolved to shorter text (Issue #2306)",
      },
      {
        file: "target-text-shrink-multiple/publication.json",
        title:
          "@page counter after target-text() shrinks an earlier spine (Issue #2307)",
      },
      {
        file: "target-counter-oscillation.html",
        title: "target-counter() layout oscillation",
      },
      {
        file: "target-counter-oscillation-multiple/publication.json",
        title:
          "target-counter() layout oscillation across spines (Issue #2308)",
      },
      {
        file: "target-text-vs-named-strings.html",
        title: "target-text() vs Named Strings (PR #1575)",
      },
      {
        file: "target-text-vs-named-strings-2.html",
        title:
          "target-text() vs Named Strings - first-letter with punctuation (PR #1575)",
      },
      {
        file: "target-text-vs-named-strings-3.html",
        title: "target-text() vs Named Strings - with ::before (PR #1575)",
      },
      {
        file: "target-text-vs-named-strings-4.html",
        title:
          "target-text() vs Named Strings - with ::before and ::after (PR #1575)",
      },
      {
        file: "target-counter-blank-page-typeerror.html",
        title: "target-counter after spread blank page (Issue #2013)",
      },
      {
        file: "target-counter-missing-target.html",
        title:
          "Table of contents with a link to a missing target (Issue #1652)",
      },
      {
        file: ["document-listed-twice.html", "document-listed-twice.html"],
        title: "Document listed twice in a publication (Issue #2455)",
      },
    ],
  },
  {
    category: "Leader",
    files: [
      {
        file: "leader/content-leader.html",
        title: "content: leader() (PR #1090)",
      },
      {
        file: "leader/content-leader-rtl.html",
        title: "content: leader() in RTL direction (PR #1096)",
      },
      {
        file: "leader/toc-leader.html",
        title: "Table of Contents with leader() (PR #1096)",
      },
      {
        file: "leader/toc-leader-vertical.html",
        title:
          "Table of Contents with leader() in vertical writing-mode (PR #1096)",
      },
      {
        file: "leader/inline-siblings.html",
        title: "leader() with inline sibling elements (PR #1577)",
      },
      {
        file: "leader/inline-siblings-vertical.html",
        title: "leader() with inline sibling elements (Vertical, PR #1577)",
      },
      {
        file: "leader/inline-siblings-before-after.html",
        title: "leader() with ::before and ::after pseudo-elements (PR #1577)",
      },
      {
        file: "leader/inline-siblings-before-after-vertical.html",
        title:
          "leader() with ::before and ::after pseudo-elements (Vertical, PR #1582)",
      },
      {
        file: "leader/block-before.html",
        title: "leader() in ::before of a block (Issue #2691)",
      },
      {
        file: "leader/block-before-vertical.html",
        title: "leader() in ::before of a block (Vertical, Issue #2691)",
      },
      {
        file: "leader/long-content.html",
        title: "leader() with long content (PR #1582)",
      },
      {
        file: "leader/long-content-vertical.html",
        title: "leader() with long content (Vertical, PR #1582)",
      },
      {
        file: "leader/multi-column-balance.html",
        title: "leader() in multi-column with column-fill: balance (PR #1601)",
      },
      {
        file: "leader/multi-column-balance-on-body.html",
        title:
          "leader() in multi-column on body with column-fill: balance (PR #1601)",
      },
      {
        file: "leader/wrapped-following-content.html",
        title:
          "leader() followed by content that wraps before the leader expands (PR #2154)",
      },
      {
        file: "leader/wrapped-following-content-vertical.html",
        title:
          "leader() followed by content that wraps before the leader expands (Vertical, PR #2154)",
      },
      {
        file: "leader/container-padding.html",
        title:
          "leader() in a block container with padding beside its lines (PR #2156)",
      },
      {
        file: "leader/container-padding-vertical.html",
        title:
          "leader() in a block container with padding beside its lines (Vertical, PR #2156)",
      },
      {
        file: "leader/block-size.html",
        title: "leader() in a block container taller than its lines (PR #2157)",
      },
      {
        file: "leader/block-size-vertical.html",
        title:
          "leader() in a block container taller than its lines (Vertical, PR #2157)",
      },
      {
        file: "leader/atomic-inline-following-content.html",
        title: "leader() followed by an atomic inline box (PR #2157)",
      },
      {
        file: "leader/atomic-inline-following-content-vertical.html",
        title: "leader() followed by an atomic inline box (Vertical, PR #2157)",
      },
      {
        file: "leader/displaced-following-content.html",
        title:
          "leader() followed by content displaced along the block axis (PR #2156)",
      },
      {
        file: "leader/displaced-following-content-vertical.html",
        title:
          "leader() followed by content displaced along the block axis (Vertical, PR #2156)",
      },
      {
        file: "leader/line-break-before-leader.html",
        title:
          "leader() that does not fit beside the content before it (PR #2157)",
      },
      {
        file: "leader/line-break-before-leader-vertical.html",
        title:
          "leader() that does not fit beside the content before it (Vertical, PR #2157)",
      },
      {
        file: "leader/opposite-directions.html",
        title: "leader() running against the direction of its line (PR #2160)",
      },
      {
        file: "leader/opposite-directions-vertical.html",
        title:
          "leader() running against the direction of its line (Vertical, PR #2160)",
      },
      {
        file: "leader/column-fragment.html",
        title:
          "leader() in a block container that continues in another column (PR #2159)",
      },
      {
        file: "leader/column-fragment-vertical.html",
        title:
          "leader() in a block container that continues in another column (Vertical, PR #2159)",
      },
      {
        file: "leader/fullwidth-punctuation-hanging-indent.html",
        title:
          "leader() after fullwidth punctuation and with a hanging indent (Issues #3069, #3070)",
      },
    ],
  },
  {
    category: "Counter style and list-style",
    files: [
      {
        file: "counter-style/test.html",
        title: "@counter-style rule (PR #1600)",
      },
      {
        file: "counter-style/list-style-type-counter-style.html",
        title: "list-style-type with @counter-style (PR #1600)",
      },
      {
        file: "counter-style/marker.html",
        title: "::marker pseudo-element (PR #1609)",
      },
      {
        file: "counter-style/marker-font-face.html",
        title: "Font family defined by @font-face on ::marker (PR #2122)",
      },
      {
        file: "counter-style/marker-block-child.html",
        title: "::marker with block child in list item (Issue #1831)",
      },
      {
        file: "counter-style/marker-empty-li.html",
        title: "::marker on empty list items (PR #1832)",
      },
      {
        file: "counter-style/marker-before-after-list-item.html",
        title:
          "::marker of ::before/::after with display: list-item (PR #2413)",
      },
      {
        file: "counter-style/marker-font-variant.html",
        title: "font-variant on ::marker",
      },
      {
        file: "counter-style/marker-letter-spacing.html",
        title:
          "letter-spacing, word-spacing and font features on ::marker (Issue #2666, Issue #2508)",
      },
      {
        file: "counter-style/marker-content-none.html",
        title: "::marker with content: none",
      },
      {
        file: "counter-style/marker-image-size.html",
        title:
          "list-style-image without a natural size (Issue #2696, Issue #2697)",
      },
      {
        file: "content-image-display-contents.html",
        title: "Image in content with display: contents (Issue #2847)",
      },
      {
        file: "content-image.html",
        title:
          "Images in the content property (Issue #2470, Issue #2603, Issue #2663)",
      },
      {
        file: "details.html",
        title: "details and summary (Issue #2682, Issue #2764)",
      },
      {
        file: "content-alternative-text.html",
        title: "Alternative text in the content property (Issue #2781)",
      },
      {
        file: "open-pseudo-class.html",
        title: "The :open pseudo-class (Issue #2505)",
      },
      {
        file: "counter-style/list-style-position.html",
        title: "list-style-position (PR #1609)",
      },
      {
        file: "counter-style/list-style-position-super.html",
        title:
          "Outside marker alignment with superscript content (Issue #1780)",
      },
      {
        file: "counter-style/list-style-type-bullet.html",
        title: "list-style-type bullet marker (PR #1609)",
      },
      {
        file: "counter-style/list-style-type-bullet-vertical.html",
        title:
          "list-style-type bullet marker (vertical writing-mode, PR #1609)",
      },
      {
        file: "counter-style/list-item-text-spacing.html",
        title: "List-item with text-spacing (Issue #1763)",
      },
      {
        file: "counter-style/counter-properties.html",
        title:
          "Counter properties: repeated names, display: contents, calc() (Issues #2426, #2427)",
      },
      {
        file: "counter-style/counter-style-rules.html",
        title:
          "@counter-style: names, invalid rules, chained extends, calc(), Chinese styles beyond 9999 (Issues #2436, #2437, #2438, #2443, #2448)",
      },
      {
        file: "counter-style/counter-style-conditional.html",
        title: "@counter-style in @media and @supports (Issue #2970)",
      },
      {
        file: "counter-style/cjk-names.html",
        title: "New names of the CJK counter styles (Issue #2459)",
      },
      {
        file: "counter-style/reversed-list.html",
        title:
          "Reversed lists and explicit resets of the list-item counter (Issue #2468, Issue #2526)",
      },
      {
        file: "counter-style/symbols-function.html",
        title: "symbols() in counter functions (Issue #2662)",
      },
    ],
  },
  {
    category: "Text spacing",
    files: [
      {
        file: "text-spacing/text-transform-full-width.html",
        title: "text-transform: full-width (Issue #2393)",
      },
      {
        file: "text-spacing/marker-text-spacing.html",
        title: "::marker text-spacing-trim (Issue #2394)",
      },
      {
        file: "text-spacing/text-spacing-ja.html",
        title: "Text Spacing (Japanese, PR #814)",
      },
      {
        file: "text-spacing/text-spacing-zh-hans.html",
        title: "Text Spacing (Chinese, Simplified, PR #814)",
      },
      {
        file: "text-spacing/text-spacing-zh-hant.html",
        title: "Text Spacing (Chinese, Traditional, PR #814)",
      },
      {
        file: "text-spacing/ts-generated-content.html",
        title: "Text-spacing on generated content (PR #853)",
      },
      {
        file: "text-spacing/ts-generated-content-vertical.html",
        title:
          "Text-spacing on generated content (vertical writing-mode, PR #853)",
      },
      {
        file: "text-spacing/vo-tr-quotes-vertical.html",
        title: "Vertical vo=Tr characters fallback (Issue #2023)",
      },
      {
        file: "text-spacing/text-spacing-trim-start-code.html",
        title: "text-spacing-trim after code element (Issue #1863)",
      },
      {
        file: "text-spacing/inherited-spacing-properties.html",
        title:
          "Text-spacing fillers with inherited spacing properties (PR #2035)",
      },
      {
        file: "text-spacing/text-decoration.html",
        title: "Continuous text decorations across text-autospace (PR #2124)",
      },
      {
        file: "text-spacing/line-break-stability.html",
        title: "Line breaking stability with text-spacing (Issue #2142)",
      },
      {
        file: "text-spacing/first-line-break-duplication.html",
        title:
          "Forced break and text-autospace after ::first-line (Issue #2196)",
      },
      {
        file: "text-spacing/native-text-spacing.html",
        title: "Native text spacing and fallback (Issues #2151, #1562)",
      },
      {
        file: "text-spacing/page-break-punctuation.html",
        title: "Page break after text-spacing punctuation (PR #2211)",
      },
      {
        file: "text-spacing/text-spacing-trim-all.html",
        title: "text-spacing-trim: trim-all (Issue #2214)",
      },
      {
        file: "text-spacing/autospace-margin-border-padding.html",
        title: "text-autospace across margin, border, or padding (PR #2228)",
      },
      {
        file: "text-spacing/autospace-full-page-vertical.html",
        title:
          "text-autospace on the last line of a page in vertical writing (Issue #2897)",
      },
      {
        file: "text-spacing/autospace-ruby.html",
        title: "text-autospace at ruby boundaries (PR #2246)",
      },
      {
        file: "text-spacing/autospace-inline-block.html",
        title:
          "text-autospace and text-spacing-trim at inline-block boundaries (PR #2247)",
      },
      {
        file: "text-spacing/autospace-orthogonal-inline.html",
        title:
          "text-autospace at the boundaries of inline boxes with a different writing mode (PR #2248)",
      },
      {
        file: "text-spacing/ts-allow-end-no-break.html",
        title:
          "No line break before word joiner etc. after line-end punctuation (PR #2250)",
      },
      {
        file: "text-spacing/split-text-on-layout-retry.html",
        title:
          "Text split for text spacing at the start of a page laid out again (PR #2439)",
      },
      {
        file: "text-spacing/display-contents-kerning.html",
        title: "Kerning in elements with display: contents (Issue #2608)",
      },
    ],
  },
  {
    category: "Hanging punctuation",
    files: [
      {
        file: "text-spacing/hanging-punctuation-ascii.html",
        title: "ASCII hanging-punctuation first/last (Issue #2192)",
      },
      {
        file: "text-spacing/hanging-punctuation.html",
        title: "Hanging Punctuation (PR #814)",
      },
      {
        file: "text-spacing/ts-hp-allow-force-end.html",
        title: "Text-spacing & hanging-punctuation allow/force-end (PR #851)",
      },
      {
        file: "text-spacing/hanging-punctuation-first-indent-ja.html",
        title:
          "hanging-punctuation:first with text-indent (Japanese, PR #1084)",
      },
      {
        file: "text-spacing/hanging-punctuation-rtl.html",
        title: "hanging-punctuation:last in right-to-left text (PR #2206)",
      },
      {
        file: "text-spacing/hanging-punctuation-inline-border.html",
        title:
          "hanging-punctuation first/last with inline border/padding (Issue #2194)",
      },
      {
        file: "text-spacing/hanging-punctuation-vertical-full-line.html",
        title:
          "hanging-punctuation allow-end/force-end on full lines in vertical text (Issue #2249)",
      },
      {
        file: "text-spacing/hanging-punctuation-justify.html",
        title: "hanging-punctuation in justified text (Issue #3007)",
      },
      {
        file: "text-spacing/positioned-block.html",
        title:
          "Text spacing and hanging-punctuation in absolutely positioned blocks (Issue #2971)",
      },
      {
        file: "text-spacing/running-element.html",
        title:
          "Text spacing in running elements and position: fixed boxes (Issue #2983)",
      },
      {
        file: "text-spacing/hanging-punctuation-inline-block.html",
        title:
          "hanging-punctuation and text-spacing-trim in inline-blocks (Issue #2972)",
      },
    ],
  },
  {
    category: "Blank page selector",
    files: [
      {
        file: "blank-page/blank-page.html",
        title: "Blank page selector (PR #721)",
      },
      {
        file: "blank-page/blank-page-target-counter.html",
        title:
          ":blank on a page re-rendered for target-counter() (Issue #2300)",
      },
      {
        file: "blank-page/empty-block-at-end.html",
        title:
          "No blank page for empty blocks after a margin at the page end (Issue #2976)",
      },
      {
        file: "blank-page/empty-element-before-tall-content.html",
        title:
          "Empty element before content taller than the page (Issue #1495)",
      },
    ],
  },
  {
    category: "Nth page selector",
    files: [
      {
        file: "nth-page/nth-page.html",
        title: "nth() page selector (PR #700)",
      },
      {
        file: "nth-page/nth-page-counter-reset.html",
        title: "nth() page selector & page counter reset (PR #700)",
      },
      {
        file: "nth-page/page-counter-set-reset.html",
        title:
          "Page counter set/reset in page and element contexts (Issue #1978)",
      },
      {
        file: "nth-page/custom-page-counter-set-reset.html",
        title:
          "Custom page counter set/reset in page and element contexts (Issue #1978)",
      },
      {
        file: [
          "nth-page/nth-page.html",
          "nth-page/nth-page-counter-reset.html",
          "nth-page/nth-page.html",
        ],
        title:
          "nth() page selector & page counter reset in multiple documents (PR #700)",
      },
      {
        file: [
          "nth-page/page-counter-reset-single-page-document.html",
          "nth-page/page-counter-reset-next-document.html",
        ],
        title:
          "Page counter reset on the last page of a document, continued in the next document (Issue #2385)",
      },
      {
        file: [
          "page-counter-reset-element/toc.html",
          "page-counter-reset-element/vol1.html",
          "page-counter-reset-element/vol1-body.html",
          "page-counter-reset-element/vol2-body.html",
          "page-counter-reset-element/vol3.html",
        ],
        title:
          "Element-level page counter reset continued across pages and documents (Issue #2419)",
      },
      {
        file: [
          "page-counter-reset-element/vol1.html",
          "page-counter-reset-element/vol1-body.html",
          "page-counter-reset-element/vol1.html",
          "page-counter-reset-element/vol1-body.html",
        ],
        title:
          "Element-level page counter reset in a document repeated in a publication (Issue #2419)",
      },
      {
        file: [
          "document-counter-continuation/a.html",
          "document-counter-continuation/b.html",
          "document-counter-continuation/c.html",
          "document-counter-continuation/d.html",
        ],
        title:
          "Counters of the root element continued in the next document (Issue #2419)",
      },
      {
        file: [
          "page-context-counter-continuation/a.html",
          "page-context-counter-continuation/b.html",
          "page-context-counter-continuation/c.html",
        ],
        title:
          "Counter reset by @page shared with margin boxes and elements of all documents (Issue #2419)",
      },
      {
        file: [
          "nth-page/page-context-counter-root-reset.html",
          "nth-page/page-context-counter-root-reset.html",
        ],
        title:
          "Counters reset on the root element and changed by @page, and nested by elements (Issue #2425)",
      },
      {
        file: "nth-page/nth-of-page.html",
        title: ":nth(An+B of C) page selector (PR #1623)",
      },
    ],
  },
  {
    category: "Named pages",
    files: [
      {
        file: "named-pages/named-pages.html",
        title: "Named Pages (PR #714)",
      },
      {
        file: "named-pages/page-groups.html",
        title: "Page Groups (PR #714)",
      },
      {
        file: "named-pages/page-groups-spread-breaks.html",
        title: "Page Groups with spread breaks (PR #714)",
      },
      {
        file: [
          "named-pages/page-groups-concat-blank-first.html",
          "named-pages/page-groups-concat-blank-second.html",
        ],
        title:
          "Page Groups across concatenated docs with boundary blank page (PR #1749)",
      },
      {
        file: "named-pages/page-child-element.html",
        title: "Named Page on Child Element with Running Element (Issue #1833)",
      },
      {
        file: "named-pages/page-child-first-page.html",
        title: "Named Page on Child Element at Page Start (PR #1967)",
      },
      {
        file: "named-pages/page-name-propagation.html",
        title: "Named page propagation (Issue #1998)",
      },
      {
        file: "named-pages/page-name-in-wrapper.html",
        title:
          "Page names in wrappers, out-of-flow boxes, and inline-blocks (Issue #2684)",
      },
      {
        file: "named-pages/page-name-in-flex.html",
        title: "Page names in flex containers (Issue #2975)",
      },
      {
        file: "named-pages/page-rule-override-first-page.html",
        title: "@page override on first page (Issue #2002)",
      },
      {
        file: "nested-page-group-nth.html",
        title: "Nested named page with :nth(1 of page type) (PR #2003)",
      },
      {
        file: "named-pages/mixed-page-sizes-print.html",
        title:
          "Mixed page sizes and orientations in print output (Issue #1474)",
      },
      {
        file: "named-pages/page-orientation.html",
        title: "page-orientation in @page rules (Issue #1993)",
      },
    ],
  },
  {
    category: "Writing modes",
    files: [
      {
        file: "text-combine-upright/digits.html",
        title: "text-combine-upright: digits (Issue #2394)",
      },
      {
        file: "text-combine-upright/digits-break.html",
        title: "text-combine-upright: digits at page breaks (Issue #2394)",
      },
      {
        file: "text-combine-upright/digits-marker.html",
        title: "text-combine-upright: digits on ::marker (Issue #2394)",
      },
      {
        file: "writing-mode/orthogonal-inline-block-and-layout-items.html",
        title: "Orthogonal inline blocks and nested layout items (PR #2240)",
      },
      {
        file: "writing-mode/orthogonal-containing-block-resolution.html",
        title: "Orthogonal containing block and normalized display (PR #2240)",
      },
      {
        file: "writing-mode/orthogonal-indefinite-containing-block.html",
        title: "Orthogonal fallback in indefinite containing blocks (PR #2240)",
      },
      {
        file: "writing-mode/orthogonal-parent-max-size.html",
        title: "Orthogonal blocks in parents with a maximum size (Issue #2594)",
      },
      {
        file: "writing-mode/vertical-tall-inline-boxes.html",
        title: "Tall inline boxes in vertical writing mode (Issue #2778)",
      },
      {
        file: "writing-mode/orthogonal-inline-sizing.html",
        title: "Orthogonal intrinsic and percentage sizing (PR #2240)",
      },
      {
        file: [
          "writing-mode/orthogonal-auto-size-in-vertical.html",
          "writing-mode/orthogonal-auto-size-in-horizontal.html",
        ],
        title:
          "Orthogonal blocks wrapping within the page (Issue #2647, #2550)",
      },
      {
        file: "writing-mode/horizontal-tb.html",
        title: "Pagination in horizontal-tb (Issue #1480)",
      },
      {
        file: "writing-mode/vertical-rl.html",
        title: "Pagination in vertical-rl (Issue #1480)",
      },
      {
        file: "writing-mode/vertical-lr.html",
        title: "Pagination in vertical-lr (Issue #1480)",
      },
      {
        file: "writing-mode/sideways-rl.html",
        title: "Pagination in sideways-rl (Issue #1480)",
      },
      {
        file: "writing-mode/sideways-lr.html",
        title: "Pagination in sideways-lr (Issue #1480)",
      },
      {
        file: "writing-mode/vertical-lr-features.html",
        title: "Layout features in vertical-lr (Issue #1480)",
      },
      {
        file: "writing-mode/sideways-rl-features.html",
        title: "Layout features in sideways-rl (Issue #1480)",
      },
      {
        file: "writing-mode/sideways-lr-features.html",
        title: "Layout features in sideways-lr (Issue #1480)",
      },
      {
        file: "writing-mode/variable-page-floats.html",
        title:
          "Substituted writing-mode with page and region floats (Issue #1480)",
      },
      {
        file: "writing-mode/balanced-columns.html",
        title: "Balanced columns preserve block-start (Issue #1480)",
      },
      {
        file: "writing-mode/margin-align.html",
        title: "Page-margin alignment in sideways-lr (Issue #1480)",
      },
      {
        file: "writing-mode/detached-clear.html",
        title: "Clear inside detached vertical float areas (Issue #1480)",
      },
      {
        file: "writing-mode/footnote-override.html",
        title: "Footnotes with a different writing mode (Issue #1480)",
      },
      {
        file: "writing-mode/opposite-column-rules.html",
        title: "Column rules with opposite ancestor progression (Issue #1480)",
      },
      {
        file: "writing-mode/opposite-float-wrap.html",
        title:
          "Opposite ancestor and column float wrap directions (Issue #1480)",
      },
      {
        file: "writing-mode/ancestor-float-wrap.html",
        title: "Ancestor float minimum wrap in vertical-lr (Issue #1480)",
      },
      {
        file: "writing-mode/page-area-direction.html",
        title: "Page float direction differs from page context (Issue #1480)",
      },
      {
        file: "writing-mode/body-page-units.html",
        title:
          "Logical page units with writing-mode propagated from body (Issue #1480)",
      },
      {
        file: "writing-mode/body-footnotes.html",
        title: "Footnotes with writing-mode propagated from body (Issue #1480)",
      },
      {
        file: "writing-mode/wrapped-following-content-sideways-lr.html",
        title:
          "leader() followed by wrapped content in sideways-lr (Issue #1480)",
      },
    ],
  },
  {
    category: "Page properties and margin boxes",
    files: [
      {
        file: "margin-boxes-percentage-padding.html",
        title: "Percentage padding of page-margin boxes (Issue #2741)",
      },
      {
        file: "margin-boxes-empty.html",
        title: "Sizes of empty page-margin boxes (Issue #2502)",
      },
      {
        file: "page-em-units.html",
        title: "em units in @page and page-margin boxes (Issue #2689)",
      },
      {
        file: "outline-offset-at-page.html",
        title: "outline-offset on @page (Issue #2000)",
      },
      {
        file: "page-writing-mode.html",
        title: "writing-mode on @page (Issue #2001)",
      },
      {
        file: "page-writing-mode-vertical.html",
        title: "writing-mode on @page, vertical root (Issue #2001)",
      },
      {
        file: "writing-mode-body-page-context.html",
        title:
          "writing-mode on body not inherited by page context (Issue #1122)",
      },
      {
        file: "negative-page-margin.html",
        title: "Negative page margins (PR #2264)",
      },
      {
        file: "content-in-page-margin-box.html",
        title: "Content in page margin box (PR #316)",
      },
      {
        file: "margin-boxes-position.html",
        title: "position property on page-margin boxes (Issue #2503)",
      },
      {
        file: "quotes-in-page-margin-box.html",
        title: "Quotes in page margin boxes (Issue #567)",
      },
      {
        file: "page-margin-box-images.html",
        title: "Page margin box images (Issue #1867)",
      },
      {
        file: "counters-function-in-page-margin-box.html",
        title: "counters() in page margin boxes (PR #1655)",
      },
      { file: "pages_counter.html", title: "pages counter (PR #367)" },
      {
        file: "z-index-at-page.html",
        title: "z-index on @page and page-margin boxes",
      },
      {
        file: "z-index-at-page-bare-text.html",
        title:
          "z-index on @page and page-margin boxes (bare text after float, Issue #1786)",
      },
      {
        file: "z-index-at-page-bare-text-empty-inline.html",
        title:
          "z-index on @page and page-margin boxes (bare text after an empty inline element and a float, Issue #2285)",
      },
      {
        file: "page-visibility.html",
        title: "visibility: hidden in the page context (Issue #2471)",
      },
    ],
  },
  {
    category: "Named strings",
    files: [
      {
        file: "named-strings/string-set-footnote-retry.html",
        title:
          "Named string of a heading moved to the next page by a footnote (Issue #2315)",
      },
      {
        file: "named-strings/named-strings.html",
        title: "Named strings - string() function (PR #680)",
      },
      {
        file: "named-strings/string-set-content.html",
        title: "string-set with content() function (PR #680)",
      },
      {
        file: "named-strings/string-set-attr.html",
        title: "string-set with attr() function (PR #680)",
      },
      {
        file: "named-strings/string-set-counter-page.html",
        title: "string-set with counter(page) (Issue #1997)",
      },
      {
        file: "named-strings/string-set-divided-table-row.html",
        title:
          "Named strings and counters with table rows divided between pages (Issue #3067)",
      },
    ],
  },
  {
    category: "Generated content and pseudo-elements",
    files: [
      {
        file: "generated-image-missing.html",
        title:
          "Images that cannot be loaded in generated content (Issue #2664)",
      },
      {
        file: "eal-generated-text-properties.html",
        title: "EAL generated text properties (Issue #1968)",
      },
      {
        file: "pseudo-element-context/after-float-footnote-increment.html",
        title:
          "Explicit counter-increment on an element with a footnote ::after (PR #2085)",
      },
      {
        file: "pseudo-element-context/after-content-function.html",
        title:
          "content(before) in the ::after of an element with children (PR #2085)",
      },
      {
        file: "pseudo-element-context/after-list-item-counter.html",
        title:
          "list-item counter in the pseudo-elements of an ordered list (PR #2085)",
      },
      {
        file: "pseudo-element-context/before-after-flex-grid.html",
        title: "display: flex and grid on ::before and ::after (Issue #3058)",
      },
      {
        file: "pseudo-element-context/first-letter-content-marker.html",
        title:
          "content(marker) in the ::first-letter of a non-list-item element (PR #2147)",
      },
      { file: "content-attr.html", title: "Content attr() (PR #234)" },
      {
        file: "initial-letter.html",
        title: "initial-letter property (PR #1617)",
      },
      {
        file: "initial-letter-font-size.html",
        title: "initial-letter with font-size and line-height (Issue #2451)",
      },
      {
        file: "first-letter-text.html",
        title:
          "::first-letter text: first letter, punctuation and white space (PR #2412)",
      },
      {
        file: "first-letter-float-whitespace.html",
        title: "Floating ::first-letter with leading white space (PR #2420)",
      },
      {
        file: "first-letter-inlines.html",
        title:
          "::first-letter after punctuation in another inline element (Issue #1578, Issue #2698)",
      },
      {
        file: "first-letter-in-inline.html",
        title:
          "::first-letter in inline elements with their own style (Issue #2514)",
      },
      {
        file: "first-letter-nested.html",
        title:
          "::first-letter inside a nested block or ruby (Issue #2431, Issue #2623)",
      },
      {
        file: "first-letter-after-atomic-inline.html",
        title:
          "::first-letter after images and line breaks, and in textarea (Issue #2513, Issue #2547)",
      },
      {
        file: "first-line-nested.html",
        title:
          "::first-line inside a nested block or starting with ruby (Issue #2432, Issue #2486)",
      },
      {
        file: "first-line-tall-text.html",
        title:
          "::first-line with text taller than the line height (Issue #2818)",
      },
      {
        file: "first-letter-line-in-table-cells.html",
        title:
          "::first-letter and ::first-line in table cells (Issue #2507, Issue #2548)",
      },
      {
        file: "env-doc-title.html",
        title: "env(doc-title) function (PR #1841)",
      },
      {
        file: "first-line-line-height.html",
        title: "::first-line line-height on the first line box (PR #2203)",
      },
      {
        file: "first-line-in-undivided-boxes.html",
        title:
          "::first-line in inline-block, float, flex, grid and table (Issue #2499)",
      },
      {
        file: "first-line-with-boxes.html",
        title: "Boxes in the ::first-line (Issue #2846)",
      },
      {
        file: "first-line-next-block-pushed.html",
        title:
          "Block after ::first-line is not pushed to the next page (PR #2205)",
      },
      {
        file: "first-line-with-after.html",
        title: "::after of a block with ::first-line (Issue #2485)",
      },
      {
        file: "first-line-newline.html",
        title: "::first-line when the first line is empty (Issue #2429)",
      },
      {
        file: "quotes-auto-language.html",
        title: "quotes: auto by language (Issue #2484)",
      },
      {
        file: "close-quote-without-open-quote.html",
        title: "close-quote without open-quote (Issue #2555)",
      },
      {
        file: "pseudo-element-quotes.html",
        title: "quotes on pseudo-elements (Issue #2476)",
      },
      {
        file: "quotes-contain-style.html",
        title: "Quotes in elements with contain: style (Issue #2538)",
      },
    ],
  },
  {
    category: "Running elements",
    files: [
      {
        file: "running-elements/running-elements.html",
        title: "Running Elements - running() and element() functions (PR #680)",
      },
      {
        file: "running-elements/page-margin-boxes.html",
        title: "Page Margin Boxes (PR #1170)",
      },
      {
        file: [
          "running-elements/cross-document/ch1.html",
          "running-elements/cross-document/ch2.html",
          "running-elements/cross-document/ch3.html",
        ],
        title:
          "Running elements and named strings across documents (Issue #2232)",
      },
      {
        file: "running-elements/target-counter-element-counter.html",
        title:
          "target-counter() of an element counter in a running element (Issue #2341)",
      },
      {
        file: "running-elements/target-text-margin-box-size.html",
        title:
          "Margin box with a running element containing target-text() (Issue #2342)",
      },
      {
        file: "running-elements/running-values-float-only-page.html",
        title:
          "string() and element() on a page with only deferred page floats and footnotes (Issue #2375)",
      },
      {
        file: "running-elements/forced-break-after-running-element.html",
        title:
          "Forced page break after a running or fixed element (Issue #2994)",
      },
      {
        file: "counter_in_running.html",
        title: "Counter in running element (PR #1327)",
      },
      {
        file: "running_header_adaptive.html",
        title: "Running header emulation with Adaptive Layout (PR #113)",
      },
      {
        file: "named_flow_chunk_layout_retry.html",
        title:
          "Named flow element encountered before a layout retry with Adaptive Layout (Issue #2269)",
      },
      {
        file: [
          "eal-flowed-out-chapters/ch1.html",
          "eal-flowed-out-chapters/ch2.html",
          "eal-flowed-out-chapters/ch3.html",
          "eal-flowed-out-chapters/ch4.html",
        ],
        title:
          "No empty page after documents whose content is all in named flows with Adaptive Layout (Issue #434)",
      },
    ],
  },
  {
    category: "Table of contents and bookmarks",
    files: [
      {
        file: "toc-hidden.html",
        title: "hidden attribute in the table of contents (PR #1269)",
      },
      {
        file: "bookmarks/bookmarks.html",
        title: "CSS Bookmarks in the TOC box (Issue #590)",
      },
      {
        file: "bookmarks/pub/publication.json",
        title: "CSS Bookmarks across documents (Issue #590)",
      },
      {
        file: "bookmarks/pub/publication-with-toc.json",
        title: "Navigation document takes precedence over CSS Bookmarks",
      },
    ],
  },
  {
    category: "Page breaks",
    files: [
      {
        file: "page_breaks/break-inside_values.html",
        title: "break-inside values (PR #127)",
      },
      {
        file: "page_breaks/avoid-page-avoid-column.html",
        title:
          "avoid-page and avoid-column in pages without columns (Issue #584)",
      },
      {
        file: "page_breaks/avoid-page-avoid-column-columns.html",
        title: "avoid-page and avoid-column in pages with columns (Issue #584)",
      },
      {
        file: "page_breaks/tall-avoid-paragraph.html",
        title:
          "Paragraphs with break-inside: avoid that are taller than the page (Issue #2945)",
      },
      {
        file: "page_breaks/tall-avoid-box-with-margin.html",
        title: "Tall boxes with break-inside: avoid and a margin (Issue #3080)",
      },
      {
        file: "page_breaks/empty-element-after-heading.html",
        title: "Empty elements after headings at the page end (Issue #3081)",
      },
      {
        file: "page_breaks/break_values.html",
        title: "break values (PR #127)",
      },
      {
        file: "superscript-page-break.html",
        title: "Superscript that wraps at the end of a page (Issue #2888)",
      },
      {
        file: "inline-block-page-break.html",
        title: "Page break between lines of inline-blocks (PR #2281)",
      },
      {
        file: "page_breaks/truncate_margin_at_breaks.html",
        title: "Truncate margin at breaks (PR #186)",
      },
      {
        file: "page_breaks/orthogonal-block-margins-vertical.html",
        title:
          "Margins of horizontal blocks after page breaks in a vertical document (Issue #3035)",
      },
      {
        file: "page_breaks/orthogonal-block-margins-horizontal.html",
        title:
          "Margins of vertical blocks after page breaks in a horizontal document (Issue #3035)",
      },
      {
        file: "page_breaks/combine_breaks.html",
        title: "Combine forced break values (PR #188)",
      },
      {
        file: "page_breaks/combine_breaks_2.html",
        title: "Combine break value regressions (Issue #1842)",
      },
      {
        file: "page_breaks/break-before-flex-normal-line-height.html",
        title: "Flex break with normal root line-height (Issue #2234)",
      },
      {
        file: "page_breaks/break-before-flex-at-page-start.html",
        title: "Consumed break-before on a flex box at page start (PR #2132)",
      },
      {
        file: "page_breaks/flex-before-forced-break.html",
        title: "Flex container before a forced break (Issue #627)",
      },
      {
        file: "page_breaks/flex-column.html",
        title: "Page breaks in column flex containers (Issue #594)",
      },
      {
        file: "page_breaks/flex-wrap.html",
        title:
          "Page breaks between the lines of flex containers (Issue #594, Issue #2442)",
      },
      {
        file: "page_breaks/avoid-between-flex.html",
        title: "break-before: avoid between flex containers (Issue #3022)",
      },
      {
        file: "page_breaks/lines-of-inline-boxes.html",
        title:
          "Page breaks between lines of inline-grid and inline-block elements (Issue #3059)",
      },
      {
        file: "page_breaks/page-break-in-style-attribute.html",
        title: "page-break-* in style attributes (Issue #2475)",
      },
      {
        file: "page_breaks/break_left_right.html",
        title: "break-before/after: left/right (PR #238)",
      },
      {
        file: "page_breaks/page_break_between_flow_elements.html",
        title: "Page break between flow elements (PR #238)",
      },
      {
        file: "page_breaks/break_on_pseudo_of_flow_elements.html",
        title: "Break on pseudoelements of flow elements (PR #238)",
      },
      {
        file: "page_breaks/page_break_bug_with_exclusions.html",
        title: "Page break bug with exclusions (on Firefox, PR #261)",
      },
      {
        file: "page_breaks/page_break_bug_in_vertical_text.html",
        title: "Page break bug in vertical text (on Firefox, PR #263)",
      },
      {
        file: "page_breaks/preserved-newlines-only-body.html",
        title:
          "Preserved newlines only in the body make pages (white-space inherited from html, Issue #434)",
      },
      {
        file: "page_breaks/preserved-newlines-only-body-invalid-var.html",
        title:
          "Preserved newlines only in the body make pages (white-space inherited through an invalid var(), Issue #434)",
      },
      {
        file: "page_breaks/text-before-forced-break.html",
        title:
          "Text before a forced break keeps the break from moving to the document start (PR #2283)",
      },
      {
        file: "page_breaks/class_C_break_point.html",
        title: "Class C break point (PR #383)",
      },
      {
        file: "page_breaks/block-start-out-of-flow-break.html",
        title: "Block-start out-of-flow break (Issue #1775)",
      },
      {
        file: "page_breaks/block-start-out-of-flow-break-vertical.html",
        title:
          "Block-start out-of-flow break (vertical writing-mode) (Issue #1775)",
      },
      {
        file: "page_breaks/page-breaking-with-container-padding-border.html",
        title: "Page breaking with container padding/border (Issue #1846)",
      },
      {
        file: "page_breaks/page-breaking-with-container-padding-border-cjk.html",
        title:
          "Page breaking with container padding/border and CJK text (PR #2218)",
      },
      {
        file: "page_breaks/page-breaking-with-container-padding-border-cjk-vertical.html",
        title:
          "Page breaking with container padding/border and CJK text (vertical writing-mode, PR #2218)",
      },
      {
        file: "page_breaks/line-height-inline-br.html",
        title: "Line fitting with inline elements and BR (Issue #2163)",
      },
      {
        file: "page_breaks/line-height-inline-br-vertical.html",
        title:
          "Line fitting with inline elements and BR, vertical writing-mode (Issue #2163)",
      },
      {
        file: "page_breaks/line-height-line-fitting.html",
        title:
          "Line fitting with line-height smaller than font ascent + descent (Issue #2163)",
      },
      {
        file: "page_breaks/line-height-line-fitting-vertical.html",
        title:
          "Line fitting with line-height smaller than font ascent + descent, vertical writing-mode (Issue #2163)",
      },
      {
        file: "start-margin-larger-than-page.html",
        title: "Block-start margins larger than the page (Issue #2688)",
      },
    ],
  },
  {
    category: "Positioning and fragmentation",
    files: [
      {
        file: "eal-zero-size-flow-partition.html",
        title:
          "EAL zero-size flow partition must not loop forever (Issue #941)",
        skipLayoutRegression: true,
      },
      {
        file: "eal-zero-height-flow-partition.html",
        title:
          "EAL zero-height flow partition takes the empty start of a flow (Issue #391)",
      },
      {
        file: "eal-zero-height-flow-partition-table.html",
        title:
          "EAL zero-height flow partition with a fragmented table (Issue #391)",
      },
      {
        file: "invalid-page-area.html",
        title: "Invalid page area must not loop forever (Issue #941)",
        skipLayoutRegression: true,
      },
      {
        file: "absolute-inline-child-page-break-horizontal.html",
        title:
          "Absolutely positioned span in an inline element at a page break (horizontal, Issue #2162)",
      },
      {
        file: "absolute-inline-child-page-break-vertical.html",
        title:
          "Absolutely positioned span in an inline element at a page break (vertical, Issue #2162)",
      },
      {
        file: "empty-absolute-in-inline-page-break.html",
        title:
          "Empty absolutely positioned element in inline text at a page break (Issue #2285)",
      },
      {
        file: "out-of-flow-in-first-line-page-break.html",
        title:
          "Absolutely positioned element or floated marker in a first line kept by orphans (Issue #2285)",
      },
      {
        file: "absolute-after-block-page-break.html",
        title:
          "Absolutely positioned box after a block-level box before a page break (Issue #2296)",
      },
      {
        file: "absolute-before-exact-fit-page-break.html",
        title:
          "Absolutely positioned box before an exact-fit page break (Issue #2298)",
      },
      {
        file: "absolute-before-exact-fit-page-break-vertical.html",
        title:
          "Absolutely positioned box before an exact-fit page break (vertical, Issue #2298)",
      },
      {
        file: "out-of-flow-in-first-line-page-break-vertical.html",
        title:
          "Absolutely positioned element or floated marker in a first line kept by orphans (vertical, Issue #2285)",
      },
      {
        file: "float-then-padded-block-page-break.html",
        title: "Block after a float that fills the page (Issue #1786, #2285)",
      },
      {
        file: "absolute-inline-line-numbers-horizontal.html",
        title:
          "Code pagination with absolutely positioned line numbers and annotations (horizontal, PR #2183)",
      },
      {
        file: "absolute-inline-line-numbers-vertical.html",
        title:
          "Code pagination with absolutely positioned line numbers and annotations (vertical, PR #2183)",
      },
      {
        file: "orphans-widows-superscript.html",
        title: "Orphans and widows in lines with superscripts (Issue #2969)",
      },
      {
        file: "orphans-widows-superscript-vertical.html",
        title:
          "Orphans and widows in lines with superscripts (vertical, Issue #2969)",
      },
      {
        file: "absolute-inline-static-position.html",
        title:
          "Static position of absolutely positioned inline elements (Issue #2534)",
      },
      {
        file: "absolute-inline-static-position-vertical.html",
        title:
          "Static position of absolutely positioned inline elements (vertical, Issue #2534)",
      },
      {
        file: "absolute_positioning.html",
        title: "Absolute positioning (PR #172)",
      },
      {
        file: "abspos-page-break-bug.html",
        title:
          "Absolute positioned box with page break - no duplication (Issue #1870)",
      },
      {
        file: "abspos-page-break-test.html",
        title: "Absolute positioned boxes not moved to next page (Issue #1869)",
      },
      {
        file: "relative_positioning_pagination.html",
        title: "Relative positioning pagination (PR #172)",
      },
      {
        file: "relative_positioning_columns.html",
        title: "Relative positioning columns (PR #172)",
      },
      {
        file: "flex_and_large_img.html",
        title: "Flex box pagination (PR #176)",
      },
      {
        file: "unbreakable_box.html",
        title: "Unbreakable box at the end of a flow (PR #176)",
      },
      {
        file: "incorrect_layout_with_empty_partition.html",
        title: "Incorrect layout with empty partition (PR #201)",
      },
      {
        file: "partition-overlap.html",
        title:
          "Partition overlap affects non-overlapping partition (Issue #1171)",
      },
      {
        file: "box-decoration-break.html",
        title: "box-decoration-break (PR #250)",
      },
      {
        file: "box-decoration-break-margin-at-page-end.html",
        title:
          "Margins before a page break in boxes with cloned decoration (Issue #3072)",
      },
      {
        file: "text-box-trim-page-break.html",
        title: "text-box-trim in blocks divided by page breaks (Issue #2430)",
      },
      {
        file: "forced-break-box-decoration.html",
        title:
          "Box decorations of a box fragment before a forced break (Issue #2392)",
      },
      {
        file: "fragmented-box-fill.html",
        title:
          "Fragmented box fills the remaining fragmentainer extent (Issue #2391)",
      },
      {
        file: "fragmented-box-fill-vertical.html",
        title:
          "Fragmented box fills the remaining fragmentainer extent, vertical-rl (Issue #2391)",
      },
      {
        file: "fragmented-box-fill-columns.html",
        title:
          "Fragmented box fills the remaining fragmentainer extent, page columns (Issue #2391)",
      },
      {
        file: "flowchunk_overflow_bug.html",
        title: "Flowchunk overflow bug (PR #361)",
      },
      { file: "getRangeBoxes_bug.html", title: "getRangeBoxes bug" },
      {
        file: "inset-shorthand.html",
        title: "inset shorthand property (PR #964)",
      },
      {
        file: "margin-break.html",
        title: "margin-break property",
      },
      {
        file: "fragmented-percentage-block-size.html",
        title: "Percentage block sizes in fragmented ancestors (Issue #583)",
      },
      {
        file: "fragmented-percentage-block-size-vertical.html",
        title:
          "Percentage block sizes in fragmented ancestors, vertical-rl (Issue #583)",
      },
      {
        file: "fragmented-block-size-overflow.html",
        title:
          "Block size of a fragmented box going beyond the page (PR #2267)",
      },
      {
        file: "fragmented-percentage-block-size-footnote.html",
        title:
          "Percentage block sizes in fragmented ancestors with a footnote (PR #2267)",
      },
      {
        file: "fragmented-block-size-repeated-header.html",
        title:
          "Block size of a fragmented box after a repeated header (PR #2267)",
      },
      {
        file: "fragmented-indefinite-percentage-block-size.html",
        title:
          "Indefinite percentage block sizes in fragmented ancestors (PR #2267)",
      },
      {
        file: "percentage-block-size-in-fragmented-box.html",
        title:
          "Percentage block sizes in boxes broken between pages (Issue #2687)",
      },
      {
        file: "percentage-block-size-in-fragmented-box-vertical.html",
        title:
          "Percentage block sizes in boxes broken between pages, vertical-rl (Issue #2687)",
      },
      {
        file: "fragmented-min-block-size.html",
        title: "Minimum block size of a box broken between pages (Issue #2687)",
      },
      {
        file: "fixed-block-size-overflow-at-page-end.html",
        title:
          "Lines and images past the end of a box with a specified height (Issue #2703)",
      },
      {
        file: "fixed-block-size-overflow-at-page-end-vertical.html",
        title:
          "Lines past the end of a box with a specified block size, vertical-rl (Issue #2703)",
      },
      {
        file: "overflow-on-body.html",
        title: "overflow on the body element (Issue #2633)",
      },
      {
        file: "clipped-content.html",
        title: "Clipped content that is longer than the page (Issue #2441)",
      },
      {
        file: "overflow-shorthand-precedence.html",
        title:
          "Precedence of overflow, overflow-x and overflow-y (Issue #2748)",
      },
      {
        file: "overflow-hidden-page-break.html",
        title: "Page breaks in boxes with overflow: hidden (Issue #2746)",
      },
      {
        file: "contain-paint-page-break.html",
        title: "Clipped content in boxes with contain: paint (Issue #2551)",
      },
      {
        file: "overflow-hidden-page-break-vertical.html",
        title:
          "Page breaks in boxes with overflow: hidden in vertical writing mode (Issue #2746)",
      },
    ],
  },
  {
    category: "Print",
    files: [
      {
        file: "print/chrome_page_top_margin_bug.html",
        title: "Chrome page top margin bug (PR #394)",
      },
      { file: "print_media/index.html", title: "Print media (PR #78)" },
      { file: "crop-marks.html", title: "Printer marks (PR #169)" },
      {
        file: "exclusion_with_printer_marks.html",
        title: "Exclusion with printer marks (PR #249)",
      },
      {
        file: "print_media/styles-in-body.html",
        title: "Style elements in the body elements (PR #78)",
      },
      {
        file: "print-image-beyond-page-end.html",
        title:
          "Images extending beyond the page end in PDF output (Issue #3025)",
      },
    ],
  },
  {
    category: "Multi-column",
    files: [
      {
        file: "multi-column/column-fill_balance.html",
        title: "column-fill: balance (PR #387)",
      },
      {
        file: "multi-column/column-fill_balance_vertical.html",
        title: "column-fill: balance (vertical writing-mode, PR #387)",
      },
      {
        file: "multi-column/column-fill_balance-all.html",
        title: "column-fill: balance-all (PR #387)",
      },
      {
        file: "multi-column/column-fill_balance-all_vertical.html",
        title: "column-fill: balance-all (vertical writing-mode, PR #387)",
      },
      {
        file: "multi-column/mixed-multicol.html",
        title: "Mixed multi-column layout test (PR #1750)",
      },
      {
        file: "multi-column/mixed-multicol-with-floats.html",
        title: "Mixed multi-column layout with floats (PR #1750)",
      },
      {
        file: "multi-column/multicol-vertical-page-float-filled.html",
        title:
          "Vertical multi-column page with a page float filled before a page break (Issue #2331)",
      },
      {
        file: "multi-column/multicol-in-page-float.html",
        title: "Multi-column in page float (Issue #1751)",
      },
      {
        file: "multi-column/multicol-column-fill-auto.html",
        title:
          "column-fill: auto in non-root multicol (Issue #1720, #1758, #1773)",
      },
      {
        file: "multi-column/column-fill-auto-table-rows.html",
        title: "column-fill: auto with unbreakable table rows (Issue #3041)",
      },
      {
        file: "multi-column/multicol-tall-avoid-break-box.html",
        title: "Tall unbreakable box in a multi-column box (Issue #2435)",
      },
      {
        file: "multi-column/percentage-height-in-columns.html",
        title: "Percentage heights in multi-column elements (Issue #3085)",
      },
      {
        file: "multi-column/body-width.html",
        title: "Multi-column body with a specified width (Issue #2461)",
      },
      {
        file: "multi-column/column-span-with-float.html",
        title: "Floats after an element with column-span: all (Issue #3017)",
      },
      {
        file: "multi-column/column-rule-page-floats-footnotes.html",
        title: "Column rule with page floats and footnotes (Issue #1493)",
      },
      {
        file: "multi-column/column-rule-page-floats-footnotes-vertical.html",
        title:
          "Column rule with page floats and footnotes (vertical writing-mode) (Issue #1493, #1764)",
      },
      {
        file: "multi-column/multicol-page-block-end-float.html",
        title: "Multi-column text and page block-end float (Issue #1826)",
      },
      {
        file: "multi-column/columns-beside-page-float.html",
        title:
          "Multi-column element near a page float and a footnote (Issue #3045)",
      },
      {
        file: "multi-column/narrow-page-float-after-columns.html",
        title:
          "Multi-column element and a page float at a corner (Issue #3074)",
      },
      {
        file: "multi-column/narrow-page-float-after-columns-vertical.html",
        title:
          "Multi-column element and a page float at a corner (vertical) (Issue #3074)",
      },
      {
        file: "multi-column/page-breaks.html",
        title: "Page breaks in multi-column elements (Issue #1821)",
      },
    ],
  },
  {
    category: "Table",
    files: [
      {
        file: "presentational-attributes.html",
        title:
          "valign, bgcolor and text attributes (Issue #2556, Issue #2578, Issue #2620)",
      },
      {
        file: "table/page-break-with-end-annotations.html",
        title:
          "Tables with ruby or emphasis marks under the text (Issue #2880)",
      },
      {
        file: "table/row-break-column-balancing.html",
        title: "Broken table row and column balancing (Issue #2875)",
      },
      {
        file: "table/align-attribute.html",
        title: "align and nowrap attributes of table cells (Issue #2872)",
      },
      {
        file: "center-element.html",
        title: "Blocks in center elements (Issue #2871)",
      },
      {
        file: "table/rowspan-past-row-group.html",
        title: "Cells that span past the end of their row group (Issue #2886)",
      },
      {
        file: "table/rowspan-to-end-of-row-group.html",
        title: "Cells that span the rest of their row group (Issue #2928)",
      },
      {
        file: "table/rowspan-ending-in-empty-row.html",
        title:
          "Cells with rowspan that end in a row without cells (Issue #2916)",
      },
      {
        file: "table/empty-row-after-divided-cells.html",
        title:
          "Rows with a rowspan that ends in a row without cells, and other tall cells (Issue #2947)",
      },
      {
        file: "table/header-more-columns.html",
        title:
          "Divided tables whose header has more columns than the rows (Issue #2884)",
      },
      {
        file: "table/divided-row-page-float.html",
        title: "Divided table row below a page float (Issue #2882)",
      },
      {
        file: "table/divided-row-column-float.html",
        title: "Divided table row and a column float (Issue #3039)",
      },
      {
        file: "table/page-high-float-in-divided-row.html",
        title:
          "Page float that fills the page in a divided table row (Issue #2967)",
      },
      {
        file: "table/deferred-footnote-in-vertical-row.html",
        title:
          "Footnote that does not fit on the page in a vertical table row (Issue #2967)",
      },
      {
        file: "table/caption-of-page-float-table.html",
        title: "Captions of tables that are page floats (Issue #2927)",
      },
      {
        file: "table/tall-header.html",
        title: "Tables with a tall header (Issue #2890)",
      },
      {
        file: "table/nested-table-pages.html",
        title: "Nested tables on many pages (Issue #2906)",
      },
      {
        file: "table/row-after-nested-table-header.html",
        title: "Rows after a nested table with a repeated header (Issue #2919)",
      },
      {
        file: "table/forced-breaks-in-table.html",
        title: "Forced breaks in tables (Issue #2904)",
      },
      {
        file: "table/forced-breaks-in-table-columns.html",
        title: "Forced page breaks in tables in two columns (Issue #2904)",
      },
      {
        file: "table/forced-breaks-in-balanced-columns.html",
        title: "Forced page breaks in tables in balanced columns (Issue #3076)",
      },
      {
        file: "table/first-row-break-after-page-float.html",
        title:
          "Forced break before the first row after a page float (Issue #2963)",
      },
      {
        file: "table/rules-attribute.html",
        title: "rules and border attributes of tables (Issue #2515)",
      },
      {
        file: "table/cellspacing.html",
        title: "The cellspacing attribute of tables (Issue #2444)",
      },
      {
        file: "empty-cells.html",
        title: "empty-cells: hide (Issue #2581)",
      },
      {
        file: "table/table_at_flow_root.html",
        title: "Table at flow root (PR #319)",
      },
      {
        file: "table/table_col_width.html",
        title: "Table column width (PR #311)",
      },
      {
        file: "table/table_col_width_vertical.html",
        title: "Table column width (vertical writing-mode, PR #311)",
      },
      {
        file: "table/table-cells-without-row.html",
        title: "Table cells without a table row (Issue #2936)",
      },
      {
        file: "table/table-after-content-with-footnote.html",
        title:
          "Table that cannot be divided before its footnote at the start of a page (Issue #2941)",
      },
      { file: "table/table_rowspan.html", title: "Table rowspan (PR #311)" },
      {
        file: "table/table_rowspan_vertical.html",
        title: "Table rowspan (vertical writing-mode, PR #311)",
      },
      { file: "table/table_colspan.html", title: "Table colspan (PR #311)" },
      {
        file: "table/table_colspan_vertical.html",
        title: "Table colspan (vertical writing-mode, PR #311)",
      },
      {
        file: "table/table_vertical_align.html",
        title: "Table vertical-align (PR #311)",
      },
      {
        file: "table/table_vertical_align_vertical.html",
        title: "Table vertical-align (vertical writing-mode, PR #311)",
      },
      {
        file: "table/table_repeating_header_footer.html",
        title: "Table repeating header/footer (PR #319)",
      },
      {
        file: "table/table_repeating_header_footer_vertical.html",
        title: "Table repeating header/footer (vertical writing-mode, PR #319)",
      },
      {
        file: "table/repeating-footer-pseudo-element.html",
        title:
          "Repeating table footer and block-level pseudo-elements (Issue #2959)",
      },
      {
        file: "table/break_after_table.html",
        title: "Break after table (PR #397)",
      },
      {
        file: "table/table-break.html",
        title: "Table page break (auto + forced) (Issue #1492, #1849)",
      },
      {
        file: "table/nrmc-table-break-column.html",
        title: "Table column break in non-root multicol (Issue #1854)",
      },
      {
        file: "table/table-rowspan-anchor-target.html",
        title: "Table rowspan in anchor target (Issue #1905)",
      },
      {
        file: "table/overflow-into-margin-after-multipage-table.html",
        title:
          "Page content overflows into margin after multi-page table (Issue #1902)",
      },
      {
        file: "table/table-header-repeat.html",
        title:
          "Table header repeat with complex multipage tables (Issue #1873)",
      },
      {
        file: "table/table-header-repeat-nested-rowspan.html",
        title: "Table header repeat with nested rowspans (Issue #1980)",
      },
      {
        file: "table/table-caption-order.html",
        title:
          "Table caption order when table breaks across pages (Issue #2137)",
      },
      {
        file: "table/vertical-row-groups.html",
        title: "Vertical tables with row groups (Issue #2893)",
      },
      {
        file: "table/table-header-repeat-multicol.html",
        title:
          "Table with a repeated header in a multi-column element (Issue #2325)",
      },
      {
        file: "table/table-header-continued-before-multicol.html",
        title:
          "Multi-column element after a table with a repeated header continued from the previous page (Issue #2356)",
      },
      {
        file: "table/table-header-repeat-multicol-early-break.html",
        title:
          "Table with a repeated header in a multi-column element breaking too early (Issue #2362)",
      },
      {
        file: "table/table-header-repeat-multicol-target-text.html",
        title:
          "target-text() of a table with a repeated header split in a multi-column element (Issue #2362)",
      },
      {
        file: "table/table-header-footer-multicol-print.html",
        title:
          "Table header and footer in a multi-column element when printed (Issue #2362)",
      },
      {
        file: "table/table-cell-split-multicol-break-after-table.html",
        title:
          "Table cell split between columns of a multi-column element with the page break after the table (Issue #2368)",
      },
      {
        file: "table/table-cell-split-multicol-break-after-wrapper.html",
        title:
          "Table cell split between columns of a multi-column element with the page break at the end of an element that contains the table (Issue #2368)",
      },
      {
        file: "table/table-nested-table-row-split-multicol.html",
        title:
          "Table row with a nested table split between columns of a multi-column element (Issue #2365)",
      },
      {
        file: "table/table-nested-table-row-split-multicol-page-end.html",
        title:
          "Table row with a nested table split at a page end in a multi-column element (Issue #2365)",
      },
      {
        file: "table/divided-row-avoid-columns.html",
        title:
          "Divided table rows in columns with break-inside: avoid (Issue #3043)",
      },
      {
        file: "table/pseudo-element-table-page-break.html",
        title:
          "Page break at a ::before or ::after with display: table (Issue #2405)",
      },
      {
        file: "table/table-without-cells.html",
        title: "Tables without rows and cells (Issue #373)",
      },
      {
        file: "table/table-without-rows-with-caption.html",
        title: "Tables with a caption and without rows (Issue #3011)",
      },
      {
        file: "table/table-row-broken-across-many-pages.html",
        title:
          "Table row broken across more than 100 pages, in the flow and in a page float (PR #2407)",
      },
      {
        file: "table/repeated-text-in-divided-cell.html",
        title: "Text in divided table cells is not repeated (Issue #2914)",
      },
      {
        file: "table/table-cell-content-after-tall-image.html",
        title: "Table cell content after an image taller than the page",
      },
      {
        file: "table/table-cell-percentage-height.html",
        title: "Percentage heights in table cells (Issue #2453)",
      },
      {
        file: "table/table-cell-percentage-height-vertical.html",
        title:
          "Percentage heights in table cells (vertical writing-mode, Issue #2453)",
      },
      {
        file: "table/table-cell-fixed-height-content.html",
        title:
          "Lines past the end of a box with a specified height in a table cell (Issue #2708)",
      },
      {
        file: "table/table-cell-fixed-height-content-vertical.html",
        title:
          "Lines past the end of a box with a specified block size in a table cell, vertical-rl (Issue #2708)",
      },
      {
        file: "table/table-cell-text-overflow-bidi.html",
        title: "text-overflow and unicode-bidi on table cells (Issue #2619)",
      },
      {
        file: "table/bottom-caption-in-columns.html",
        title: "Bottom table captions in balanced columns (Issue #2912)",
      },
      {
        file: "table/bottom-caption-cross-reference.html",
        title:
          "Bottom table captions and cross-references (Issues #2923, #2952)",
      },
      {
        file: "table/float-after-repeated-header.html",
        title: "Floats after repeated headers and footers (Issue #2833)",
      },
    ],
  },
  {
    category: "Float and clear",
    files: [
      { file: "float-bug-test.html", title: "Float bug test (PR #228)" },
      {
        file: "left-float-bug.html",
        title: "Float bug test: Left float (PR #228)",
      },
      {
        file: "white-space_clear.html",
        title: "Combination of white-space and clear (PR #222)",
      },
      { file: "clear-bug-test.html", title: "Float clear bug (PR #225)" },
      {
        file: "float-text-offset-bug.html",
        title: "Float text offset bug (PR #227)",
      },
      {
        file: "float-clear.html",
        title: "Float with clear (Issue #1803)",
      },
      {
        file: "float-clear-vertical.html",
        title: "Float with clear, vertical-rl (Issue #1803)",
      },
      {
        file: "floats-at-page-end.html",
        title: "Floats at the end of the page (Issue #2506)",
      },
      {
        file: "floats-at-page-end-vertical.html",
        title: "Floats at the end of the page, vertical (Issue #2506)",
      },
      {
        file: "float-row-at-page-end.html",
        title: "Floats side by side at the end of the page (Issue #2742)",
      },
      {
        file: "floats-taller-than-page.html",
        title: "Floats taller than the page (Issue #2500)",
      },
      {
        file: "floats-taller-than-page-vertical.html",
        title: "Floats taller than the page, vertical (Issue #2500)",
      },
      {
        file: "floats-taller-than-page-columns.html",
        title: "Floats taller than the page, multi-column (Issue #2500)",
      },
      {
        file: "float-image-taller-than-page.html",
        title:
          "Floated images taller than the page (Issue #2727, #2757, #2758)",
      },
      {
        file: "float-image-taller-than-page-vertical.html",
        title:
          "Floated images taller than the page, vertical-rl (Issue #2727, #2757, #2758)",
      },
      {
        file: [
          "root-margin-collapse/height.html",
          "root-margin-collapse/margin.html",
          "root-margin-collapse/vertical.html",
        ],
        title: "Margins of the root element and its children (Issue #2616)",
      },
      {
        file: "clear-at-page-end.html",
        title: "Clear after a float at the end of the page",
      },
      {
        file: "clear-at-page-end-columns.html",
        title: "Clear after a float in balanced columns",
      },
      {
        file: "clear-both-vertical-multicol.html",
        title: "clear: both in vertical multi-column layout (Issue #2271)",
      },
      {
        file: "multi-keyword-flow-root.html",
        title:
          "Floats in multi-keyword display values with flow-root (PR #2416)",
      },
      {
        file: "float-lh-rlh.html",
        title: "Float with lh/rlh height (Issue #1494, #1738)",
      },
      {
        file: "float-as-tall-as-lines-in-bfc.html",
        title:
          "Line after a float as tall as its lines in a block formatting context (Issue #2723)",
      },
      {
        file: "float-shape-percentages-in-bfc.html",
        title:
          "Lines beside a shape with percentages in a block formatting context (Issue #2844)",
      },
      {
        file: "float-margin-at-page-start.html",
        title: "Float margin at page start (Issue #1292)",
      },
      {
        file: "float-margin-collapse-through-parent.html",
        title:
          "Float in a parent whose margin collapses with a following block (Issue #1292)",
      },
      {
        file: "float-margin-collapse-through-parent-vertical.html",
        title:
          "Float in a parent whose margin collapses with a following block, vertical-rl (Issue #1292)",
      },
      {
        file: "float-margin-collapse-through-parent-overflow.html",
        title:
          "Float in a parent whose margin collapses, near the column end (Issue #1292)",
      },
      {
        file: "clear-after-wrapped-text.html",
        title: "Clearance after text wrapped beside a float (Issue #2800)",
      },
      {
        file: "clear-after-wrapped-text-vertical.html",
        title:
          "Clearance after text wrapped beside a float in vertical writing mode (Issue #2800)",
      },
      {
        file: "br-clear.html",
        title: "clear on br (Issue #2447)",
      },
      {
        file: "br-clear-vertical.html",
        title: "clear on br in vertical writing mode (Issue #2447)",
      },
      {
        file: "clearance-margins.html",
        title: "Clearance and margins (Issue #2618)",
      },
      {
        file: "clearance-margins-vertical.html",
        title: "Clearance and margins, vertical-rl (Issue #2618)",
      },
      {
        file: "line-before-float.html",
        title: "Lines before floats with fractional line heights (Issue #2705)",
      },
      {
        file: "image-percentage-size-attributes.html",
        title:
          "Images with percentage width and height attributes (Issue #2694)",
      },
      {
        file: "percentage-height-in-float.html",
        title: "Percentage heights in floats with an auto height (Issue #2713)",
      },
      {
        file: "percentage-height-in-float-vertical.html",
        title:
          "Percentage widths in floats with an auto width in vertical writing mode (Issue #2713)",
      },
      {
        file: "float-table-flex-grid.html",
        title:
          "Size of floated tables, flex and grid containers (Issue #2646, Issue #2648)",
      },
      {
        file: "float-table-flex-grid-vertical.html",
        title:
          "Size of floated tables, flex and grid containers in vertical writing mode (Issue #2646, Issue #2648)",
      },
      {
        file: "float-relative-offsets.html",
        title: "Floats with relative offsets (Issue #2613)",
      },
      {
        file: "float-relative-offsets-vertical.html",
        title:
          "Floats with relative offsets in vertical writing mode (Issue #2613)",
      },
      {
        file: "float-below-exact-height-float.html",
        title: "Floats as tall as the lines beside them (Issue #2719)",
      },
      {
        file: "float-below-exact-height-float-vertical.html",
        title:
          "Floats as tall as the lines beside them (vertical, Issue #2719)",
      },
      {
        file: "float-content-between.html",
        title: "Content between floats (Issue #1290)",
      },
      {
        file: "float-content-between-vertical.html",
        title: "Content between floats (vertical, Issue #1290)",
      },
      {
        file: "list-marker-beside-float.html",
        title: "List markers beside floats (Issue #2656)",
      },
      {
        file: "list-marker-beside-float-vertical.html",
        title: "List markers beside floats (vertical, Issue #2656)",
      },
      {
        file: "float-on-earlier-float.html",
        title: "Float with a negative margin on an earlier float (Issue #2657)",
      },
      {
        file: "float-inherit-from-inline.html",
        title: "Float inherits from its inline parent (Issue #1479)",
      },
      {
        file: "float-in-inline-with-opacity.html",
        title: "Floats in inline elements with opacity or filter (Issue #2597)",
      },
      {
        file: "float-in-position-relative.html",
        title: "Float in position:relative across page break (Issue #1885)",
      },
      {
        file: "float-in-position-relative-vertical.html",
        title:
          "Float in position:relative across page break, vertical writing mode (Issue #1885)",
      },
      {
        file: "relative_floats.html",
        title: "Floats with position: relative (PR #240)",
      },
      {
        file: "float-in-relative-bug.html",
        title: "Float in position:relative bug (PR #388)",
      },
      {
        file: "float-in-line-at-page-end.html",
        title:
          "Floats in the middle of a line at the end of the page (Issue #2743)",
      },
      {
        file: "float-after-space.html",
        title: "Floats that fit exactly after a space (Issue #2693)",
      },
      {
        file: "clear-applies-to.html",
        title: "Boxes that clear does not apply to (Issue #2543, #2621)",
      },
      {
        file: "clear-empty-block-margin.html",
        title:
          "Margins after an empty block with clearance (Issue #2595, #2596)",
      },
      {
        file: "float-in-table.html",
        title: "Floats directly in tables (Issue #2695, #2542)",
      },
      {
        file: "float-shape-outside.html",
        title: "Floats with shape-outside (Issue #2535)",
      },
      {
        file: "float-percentages.html",
        title: "Percentages of floats in a narrow box (Issue #2865)",
      },
      {
        file: "float-as-in-browsers.html",
        title:
          "Painting order and containing block of floats (Issue #2566, #2568, #2571, #2637, #2670, #2674)",
      },
      {
        file: "float-zero-height.html",
        title: "Floats with a height of 0 (Issue #2714)",
      },
      {
        file: "float-negative-margin-parent.html",
        title: "Floats in blocks with negative margins (Issue #2569)",
      },
      {
        file: "float-negative-margin-parent-vertical.html",
        title:
          "Floats in blocks with negative margins in vertical writing mode (Issue #2569)",
      },
    ],
  },
  {
    category: "Page floats",
    files: [
      {
        file: "page_floats/page_page_floats.html",
        title: "'Page' page floats (PR #324)",
      },
      {
        file: "page_floats/page_page_floats_2.html",
        title: "'Page' page floats (2 values, PR #1444)",
      },
      {
        file: "page_floats/page_page_floats_vertical.html",
        title: "'Page' page floats (vertical writing-mode, PR #324)",
      },
      {
        file: "page_floats/page_page_floats_vertical_2.html",
        title: "'Page' page floats (vertical writing-mode, 2 values, PR #1444)",
      },
      {
        file: "page_floats/page-floats-at-opposite-corners.html",
        title: "'Page' page floats at opposite corners (Issue #3054)",
      },
      {
        file: "page_floats/region_page_floats.html",
        title: "'Region' page floats (PR #324)",
      },
      {
        file: "page_floats/region_page_floats_vertical.html",
        title: "'Region' page floats (vertical writing-mode, PR #324)",
      },
      {
        file: "page_floats/column_page_floats.html",
        title: "'Column' page floats (PR #324)",
      },
      {
        file: "page_floats/column_page_floats_2.html",
        title: "'Column' page floats (2 values, PR #1444)",
      },
      {
        file: "page_floats/column_page_floats_vertical.html",
        title: "'Column' page floats (vertical writing-mode, PR #324)",
      },
      {
        file: "page_floats/column_page_floats_vertical_2.html",
        title:
          "'Column' page floats (vertical writing-mode, 2 values, PR #1444)",
      },
      {
        file: "page_floats/region_page_floats_with_exclusions.html",
        title: "'Region' page floats with exclusions (PR #324)",
      },
      {
        file: "page_floats/region_page_floats_with_exclusions_vertical.html",
        title:
          "'Region' page floats with exclusions (vertical writing-mode, PR #324)",
      },
      {
        file: "page_floats/column_page_floats_with_exclusions.html",
        title: "'Column' page floats with exclusions (PR #324)",
      },
      {
        file: "page_floats/column_page_floats_with_exclusions_vertical.html",
        title:
          "'Column' page floats with exclusions (vertical writing-mode, PR #324)",
      },
      {
        file: "page_floats/multiple_kind_of_page_floats.html",
        title: "Multiple kind of page floats (PR #324)",
      },
      {
        file: "page_floats/multiple_kind_of_page_floats_vertical.html",
        title: "Multiple kind of page floats (vertical writing-mode, PR #324)",
      },
      {
        file: "page_floats/column_region_page_floats.html",
        title: "'Column' and 'region' page floats in single column (PR #324)",
      },
      {
        file: "page_floats/inline_page_floats.html",
        title: "Inline page floats (PR #324)",
      },
      {
        file: "page_floats/inline_page_floats_2.html",
        title: "Inline page floats (2 values, PR #1444)",
      },
      {
        file: "page_floats/inline_page_floats_vertical.html",
        title: "Inline page floats (vertical writing-mode, PR #324)",
      },
      {
        file: "page_floats/inline_page_floats_vertical_2.html",
        title: "Inline page floats (vertical writing-mode, 2 values, PR #1444)",
      },
      {
        file: "page_floats/forced_break_and_page_floats.html",
        title: "Forced break and page floats (PR #324)",
      },
      {
        file: "page_floats/defer_page_page_floats_by_anchor.html",
        title: "Defer page page floats by anchor (PR #324)",
      },
      {
        file: "page_floats/defer_region_page_floats_by_anchor.html",
        title: "Defer region page floats by anchor (PR #324)",
      },
      {
        file: "page_floats/defer_column_page_floats_by_anchor.html",
        title: "Defer column page floats by anchor (PR #324)",
      },
      {
        file: "page_floats/fragmented_page_floats.html",
        title: "Fragmented page floats (PR #324)",
      },
      {
        file: "page_floats/multiple_deferred_page_floats.html",
        title: "Multiple deferred page floats (PR #324)",
      },
      {
        file: "page_floats/test_pagefloatlayoutcontext_previous_sibling.html",
        title: "Test PageFloatLayoutContext previous sibling (PR #324)",
      },
      {
        file: "page_floats/floats_deferred_by_larger_floats.html",
        title: "Floats deferred by larger floats (PR #343)",
      },
      {
        file: "page_floats/deferred_floats.html",
        title: "Deferred page floats (PR #343)",
      },
      {
        file: "page_floats/column-span_on_page_floats.html",
        title: "column-span on page floats (PR #322)",
      },
      {
        file: "page_floats/float_snap-block.html",
        title: "float: snap-block (PR #346)",
      },
      {
        file: "page_floats/float_snap-block_2.html",
        title: "float: snap-block (2 values, PR #346)",
      },
      {
        file: "page_floats/clear_page_floats.html",
        title: "Clear page floats (PR #347)",
      },
      {
        file: "page_floats/clear_page_floats_vertical.html",
        title: "Clear page floats (vertical writing-mode, PR #347)",
      },
      {
        file: "page_floats/page-float-clear-page.html",
        title: "Page float with clear: page (Issue #2010)",
      },
      {
        file: "page_floats/column-float-clear-column.html",
        title: "Column float with clear: column (Issue #2010)",
      },
      {
        file: "page_floats/column-float-clear-page.html",
        title: "Column float with clear: page (Issue #2010)",
      },
      {
        file: "page_floats/clear_on_page_floats.html",
        title: "clear on page floats (PR #378)",
      },
      {
        file: "page_floats/text_around_fragmented_page_floats.html",
        title: "Forbid text around fragmented page floats (PR #379)",
      },
      {
        file: "page_floats/page_floats_and_break_avoid.html",
        title: "Page floats and break-*: avoid (PR #382)",
      },
      {
        file: "page_floats/float-min-wrap-block.html",
        title: "float-min-wrap-block (PR #382)",
      },
      {
        file: "page_floats/float-min-wrap-block_vertical.html",
        title: "float-min-wrap-block (vertical writing-mode, PR #382)",
      },
      {
        file: "page_floats/target-counter-and-page-floats.html",
        title: "Target-counter and Page Floats",
      },
      {
        file: "page_floats/page-float-in-page-float.html",
        title: "Page float in page float (Issue #1675)",
      },
      {
        file: "page_floats/page-float-spacing.html",
        title:
          "Page float padding, border, and margin-bottom cases (Issue #1752)",
      },
      {
        file: "page_floats/page-float-spacing.html",
        title:
          "Page float padding, border, and margin-bottom cases with fontSize=18 (Issue #1752)",
        options: "&fontSize=18",
      },
      {
        file: "page_floats/page-floats-fill-page-in-multicol.html",
        title:
          "Page floats filling a page in a multi-column element (Issue #2328)",
      },
      {
        file: "page_floats/page-float-anchor-past-full-page.html",
        title:
          "Page float whose anchor is pushed past a full page (Issue #2324)",
      },
      {
        file: "page_floats/column-float-in-column-float.html",
        title:
          "Page float inside another page float in the same column (Issue #2938)",
      },
      {
        file: "page_floats/column-float-inline-size.html",
        title: "Width of page floats in the first column (Issue #3062)",
      },
      {
        file: "page_floats/column-float-inline-size-vertical.html",
        title:
          "Width of page floats in the first column (vertical, Issue #3062)",
      },
      {
        file: "page_floats/page-floats-auto-margins.html",
        title: "auto margins of page floats (Issue #1553)",
      },
      {
        file: "page_floats/page-floats-auto-margins-vertical.html",
        title:
          "auto margins of page floats (vertical writing-mode, Issue #1553)",
      },
      {
        file: "page_floats/divided-page-float-after-column-float.html",
        title: "Long page float after a deferred column float (Issue #3064)",
      },
    ],
  },
  {
    category: "Footnotes",
    files: [
      {
        file: "footnotes/footnotes_widows_bug.html",
        title: "Footnotes widows bug (PR #328)",
      },
      {
        file: "footnotes/footnote-in-footnote.html",
        title: "Footnote in footnote (Issue #1352)",
      },
      {
        file: "footnotes/footnotes_and_page_floats.html",
        title: "Footnotes and page floats (PR #343)",
      },
      {
        file: "footnotes/clear-after-footnote.html",
        title: "Clear after footnote (Issue #1987)",
      },
      {
        file: "footnotes/footnote_with_pseudoelement.html",
        title: "Footnote with pseudoelement (PR #345)",
      },
      {
        file: "footnotes/footnote-and-page-float-on-before-pseudo.html",
        title:
          "Footnote and page float on ::before pseudo element (Issue #747)",
      },
      {
        file: "footnotes/footnote-policy.html",
        title: "footnote-policy (PR #353)",
      },
      {
        file: "footnotes/footnote-policy-line-fragmentation.html",
        title: "footnote-policy: line fragmentation (Issue #1899)",
      },
      {
        file: "footnotes/footnote-policy-line-break.html",
        title: "footnote-policy: line break before anchor line (Issue #2006)",
      },
      {
        file: "footnotes/footnote-policy-line-break-vertical.html",
        title:
          "footnote-policy: line break before anchor line (vertical writing-mode) (Issue #2006)",
      },
      {
        file: "footnotes/footnote-policy-line-long.html",
        title: "Long footnote with footnote-policy: line (Issue #2029)",
      },
      {
        file: "footnotes/footnote-policy-line-widows-relayout.html",
        title: "Rebuild a footnote area after a widows break (Issue #2318)",
      },
      {
        file: "footnotes/footnote-policy-line-reflow.html",
        title: "Reflow after replacing a footnote area (Issue #2318)",
      },
      {
        file: "footnotes/footnote-policy-line-first-line.html",
        title: "Keep the first line with its footnote (Issue #2318)",
      },
      {
        file: "footnotes/footnote-policy-line-table-columns.html",
        title:
          "footnote-policy: line in a divided table row in columns (Issue #2989)",
      },
      {
        file: "footnotes/footnote-policy-line-columns.html",
        title: "footnote-policy: line in columns (Issue #2957)",
      },
      {
        file: "footnotes/footnote-policy-line-page-float.html",
        title:
          "footnote-policy: line and a page float at the bottom (Issue #3050)",
      },
      {
        file: "footnotes/footnote-fragmentation-target-counter.html",
        title:
          "Long footnote fragmentation with target-counter() (Issue #2026)",
      },
      {
        file: "footnotes/named-page-deferred-text.html",
        title: "Named page with deferred text after footnote (Issue #1991)",
      },
      {
        file: "footnotes/named-page-deferred-text-first-child.html",
        title:
          "First-child named page must not revive after deferred text (Issue #1991 regression)",
      },
      {
        file: "footnotes/footnote-area-at-footnote.html",
        title: "Footnote area with @footnote (PR #1644)",
      },
      {
        file: "footnotes/footnote-area-page-overrides-top-level.html",
        title: "@page @footnote overrides top-level @footnote (Issue #1723)",
      },
      {
        file: "footnotes/footnote-before-content.html",
        title: "@footnote ::before content (Issue #1723)",
      },
      {
        file: "footnotes/footnote-text-spacing.html",
        title: "Footnote text-spacing (Issue #868)",
      },
      {
        file: "footnotes/footnote-page-counter-reset.html",
        title: "Footnote and page counter-reset (Issue #421)",
      },
      {
        file: "footnotes/footnote-counter-per-page.html",
        title: "Footnote numbers restart on each page (Issue #2273)",
      },
      {
        file: "footnotes/pseudo-element-footnote-call-marker.html",
        title:
          "Calls and markers of footnotes made from ::before and ::after (Issue #1367)",
      },
      {
        file: "footnotes/floats-on-before-and-after.html",
        title:
          "Footnotes and page floats on both ::before and ::after (Issue #3055)",
      },
      {
        file: "footnotes/footnote-call-marker-counter-style.html",
        title: "Footnote call/marker counter styles (PR #1707)",
      },
      {
        file: "footnotes/footnote-display.html",
        title: "footnote-display (Issue #1825)",
      },
      {
        file: "footnotes/footnotes-in-table.html",
        title: "Footnotes in table (Issue #438)",
      },
      {
        file: "footnotes/footnotes-in-table-2.html",
        title: "Footnotes in table 2 (Issue #1657)",
      },
      {
        file: "footnotes/footnotes-in-table-rowspan-colspan.html",
        title: "Footnotes in table with rowspan/colspan (Issue #1667)",
      },
      {
        file: "footnotes/footnotes-in-table-avoided-rows.html",
        title:
          "Shared line-policy footnotes in avoided table rows (Issue #2186)",
      },
      {
        file: "footnotes/footnotes-in-table-avoided-short-row.html",
        title:
          "Line-policy footnote constraints in a table that fits (Issue #2186)",
      },
      {
        file: "footnotes/footnotes-in-table-avoided-single-last-row.html",
        title:
          "Single line-policy footnote in an avoided final table row (Issue #2186)",
      },
      {
        file: "footnotes/footnotes-in-table-avoided-both-last-row.html",
        title:
          "All line-policy footnotes in one avoided table row (Issue #2186)",
      },
      {
        file: "footnotes/footnotes-in-multicol.html",
        title: "Footnotes in multi-column (Issue #1460)",
      },
      {
        file: "footnotes/footnotes-in-multicol-vertical.html",
        title:
          "Footnotes in multi-column (vertical writing-mode) (Issue #1460)",
      },
      {
        file: "footnotes/footnotes-at-column-end.html",
        title: "Footnotes at the end of columns (Issue #981)",
      },
      {
        file: "footnotes/footnotes-at-column-end-vertical.html",
        title:
          "Footnotes at the end of columns (vertical writing-mode, Issue #981)",
      },
      {
        file: "footnotes/footnote-in-page-float.html",
        title: "Footnotes in page float (Issue #1675)",
      },
      {
        file: "footnotes/footnote-in-page-float-references.html",
        title:
          "Footnotes in page floats of the page, a region, or a column (Issue #2921)",
      },
      {
        file: "footnotes/footnote-in-page-float-table.html",
        title:
          "Footnotes of a divided table that is a page float (Issue #2929)",
      },
      {
        file: "footnotes/footnotes-anywhere.html",
        title: "Footnotes anywhere (Issue #1669)",
      },
      {
        file: "footnotes/dpub-footnotes-target-counter.html",
        title: "DPUB footnotes with target-counter() (Issue #1700)",
      },
      {
        file: "footnotes/dpub-footnote-duplicate-reference.html",
        title:
          "DPUB noteref duplicate reference should not duplicate footnote body (Issue #1767)",
      },
      {
        file: "footnotes/dpub-footnote-duplicate-reference-call-marker.html",
        title:
          "DPUB duplicate reference with ::footnote-call/::footnote-marker (PR #1768)",
      },
      {
        file: "footnotes/dpub-footnote-inherit.html",
        title:
          "DPUB footnote should inherit from source parent, not noteref (Issue #1770)",
      },
      {
        file: "footnotes/dpub-footnote-display.html",
        title: "DPUB footnote-display (Issue #1884)",
      },
      {
        file: "footnotes/dpub-footnote-policy.html",
        title: "DPUB footnote-policy comparison (Issue #1884)",
      },
      {
        file: "footnotes/dpub-footnote-call-marker.html",
        title: "DPUB ::footnote-call/::footnote-marker (Issue #1884)",
      },
      {
        file: "footnotes/dpub-footnote-call-replaces-content.html",
        title: "DPUB ::footnote-call replaces noteref content (PR #1887)",
      },
      {
        file: "footnotes/dpub-footnote-area-before-inherits-font-size.html",
        title:
          "DPUB @footnote ::before inherits @footnote font-size (PR #1887)",
      },
      {
        file: "footnotes/dpub-footnote-call-marker-outside.html",
        title:
          "DPUB ::footnote-marker outside list-style-position (Issue #1884)",
      },
      {
        file: "footnotes/epub-footnotes-static-number.html",
        title: "EPUB footnotes (static numbering, PR #1703)",
      },
      {
        file: "footnotes/epub-footnote-duplicate-reference.xhtml",
        title:
          "EPUB noteref duplicate reference should not duplicate footnote body (Issue #1767)",
      },
      {
        file: "footnotes/default-footnote-pseudo-styles.html",
        title: "Default ::footnote-call/::footnote-marker styles (Issue #1701)",
      },
      {
        file: "footnotes/default-footnote-call-white-space.html",
        title:
          "Default white-space-trim and wrap-before on footnote calls (Issue #2396, #2397)",
      },
      {
        file: "footnotes/footnote-in-page-float-vertical.html",
        title: "Footnote in a page float in vertical writing (Issue #2965)",
      },
      {
        file: "footnotes/footnote-text-before-forced-break.html",
        title:
          "Text with a footnote before a forced break in the same element (Issue #2961)",
      },
      {
        file: "footnotes/footnote-marker-outside-style.html",
        title:
          "::footnote-marker with list-style-position: outside (Issue #1702)",
      },
      {
        file: "footnotes/footnote-in-list-item.html",
        title:
          "Footnote in list item should not inherit list marker (Issue #1838)",
      },
      {
        file: "footnotes/footnote-marker-position-inherit-initial.html",
        title:
          "::footnote-marker list-style-position inherit/initial (Issue #1838)",
      },
      {
        file: "footnotes/footnote-fragmentation.html",
        title: "Footnote fragmentation across pages (Issue #1875)",
      },
      {
        file: "footnotes/footnote-larger-than-page.html",
        title: "Footnotes larger than the page (Issue #2735)",
      },
      {
        file: "footnotes/footnote-fragmentation-inline-anchor.html",
        title: "Footnote fragmentation from inline anchor (PR #1903)",
      },
      {
        file: "footnotes/footnote-fragmentation-multicol.html",
        title: "Footnote fragmentation in multi-column (Issue #1879)",
      },
      {
        file: "footnotes/footnote-fragmentation-multicol-moved-call.html",
        title:
          "Footnote fragmentation in multi-column after moving call (Issue #1891)",
      },
      {
        file: "footnotes/footnote-area-max-height.html",
        title: "Footnote area max-height (Issue #1878)",
      },
      {
        file: "footnotes/deferred-footnote-area-max-height.html",
        title: "Deferred footnote with footnote area max-height (Issue #2274)",
      },
      {
        file: "footnotes/footnote-area-font-size-after-toc-relayout/publication.json",
        title:
          "Font size of the footnote area of a footnote moved to the next page after the table of contents is laid out again (Issue #2349)",
      },
      {
        file: "footnotes/footnote-area-max-height-box-sizing.html",
        title: "Footnote area max-height with box-sizing (Issue #1878)",
      },
      {
        file: "footnotes/footnote-area-max-height-vertical.html",
        title: "Footnote area max-block-size vertical (Issue #1878)",
      },
      {
        file: "footnotes/footnote-in-table-caption.html",
        title: "Footnotes in captions of divided tables (Issue #2910)",
      },
      {
        file: "footnotes/footnote-in-nested-table.html",
        title: "Footnotes and page floats in nested tables (Issue #2908)",
      },
      {
        file: "footnotes/footnote-after-long-text-in-nested-table.html",
        title: "Footnote after long text in a nested table (Issue #2925)",
      },
      {
        file: "footnotes/footnote-in-middle-aligned-cell.html",
        title:
          "Footnotes in table cells that are not aligned to the top (Issue #2949)",
      },
      {
        file: "footnotes/footnote-order-in-divided-row.html",
        title: "Order of footnotes in a divided table row (Issue #2935)",
      },
      {
        file: "footnotes/footnotes-of-divided-row.html",
        title:
          "Footnotes of a table row that is divided for them (Issue #2981)",
      },
      {
        file: "footnotes/footnote-moved-without-separator.html",
        title:
          "Footnotes moved to the next page without a separator (Issue #2955)",
      },
      {
        file: "footnotes/footnote-in-cell-cross-reference.html",
        title:
          "Footnotes in a divided cell after a cross-reference (Issue #2954)",
      },
      {
        file: "footnotes/footnote-in-balanced-columns.html",
        title:
          "Footnotes in balanced columns before a page break (Issue #3078)",
      },
      {
        file: "footnotes/footnote-marker-with-float.html",
        title: "Footnote marker with float:left overflow (Issue #1956)",
      },
    ],
  },
  {
    category: "Repeating elements",
    files: [
      {
        file: "repeating_elements/repeating_element.html",
        title: "repeating elements across fragment (PR #323)",
      },
      {
        file: "repeating_elements/repeating_element_vertical.html",
        title:
          "repeating elements across fragment (vertical writing-mode, PR #323)",
      },
      {
        file: "repeating_elements/nesting.html",
        title: "nesting repeating elements (PR #323)",
      },
      {
        file: "repeating_elements/nesting_vertical.html",
        title: "nesting repeating elements (vertical writing-mode, PR #323)",
      },
      {
        file: "repeating_elements/nesting_table.html",
        title: "nesting table (PR #323)",
      },
      {
        file: "repeating_elements/nesting_table_vertical.html",
        title: "nesting table (vertical writing-mode, PR #323)",
      },
      {
        file: "repeating_elements/repeat-on-break_auto.html",
        title: "repeat-on-break: auto (PR #323)",
      },
      {
        file: "repeating_elements/positioned.html",
        title: "Repeated headers and footers out of the flow (Issue #1237)",
      },
      {
        file: "repeating_elements/header_flex.html",
        title:
          "Repeated headers and footers with their own formatting context (Issue #3028)",
      },
      { file: "repeating_elements/flexbox.html", title: "flexbox (PR #323)" },
      {
        file: "repeating_elements/priority_of_dropping.html",
        title: "priority of dropping (PR #323)",
      },
      {
        file: "repeating_elements/repeating_page_floats.html",
        title: "Page floats with repeating elements (PR #323)",
      },
      {
        file: "repeating_elements/repeating_page_floats_vertical.html",
        title:
          "Page floats with repeating elements (vertical writing-mode, PR #323)",
      },
    ],
  },
  {
    category: "nth-fragment selectors",
    files: [
      {
        file: "nth-fragment/nth-fragment_selectors.html",
        title: "nth-fragment selectors (PR #323)",
      },
      {
        file: "nth-fragment/nth-fragment_selectors_with_region_rule.html",
        title: "nth-fragment selectors with region rule (PR #323)",
      },
      {
        file: "nth-fragment/nesting_nth-fragment_selectors.html",
        title: "nesting nth-fragment selectors (PR #323)",
      },
      {
        file: "nth-fragment/nesting_nth-fragment_selectors2.html",
        title: "nesting nth-fragment selectors (2, PR #323)",
      },
      {
        file: "nth-fragment/matching_multiple_elements_in_hierarchy.html",
        title: "matching multiple elements in the hierarchy (PR #342)",
      },
      {
        file: "nth-fragment/sibling_selector.html",
        title: "use nth-fragment with sibling selectors (PR #323)",
      },
      { file: "nth-fragment/table.html", title: "table (PR #342)" },
      { file: "nth-fragment/float.html", title: "page floats (PR #323)" },
    ],
  },
  {
    category: "after-if-continues pseudo-elements",
    files: [
      {
        file: "after_if_continues/after-if-continues.html",
        title:
          "create and insert an after-if-continues pseudo element (PR #348)",
      },
      {
        file: "after_if_continues/after-if-continues_vertical.html",
        title:
          "create and insert an after-if-continues pseudo element (vertical writing-mode, PR #348)",
      },
      {
        file: "after_if_continues/after-if-continues_page_float.html",
        title: "after-if-continues on page_float (PR #348)",
      },
      {
        file: "after_if_continues/after-if-continues-before-multicol.html",
        title:
          "Multi-column element after an element with an after-if-continues pseudo-element (Issue #2356)",
      },
    ],
  },
  {
    category: "device-cmyk() function",
    files: [
      {
        file: "device-cmyk/test.html",
        title: "device-cmyk() function (PR #1627)",
      },
    ],
  },
];
