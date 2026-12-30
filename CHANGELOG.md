# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [2.48.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.47.2...v2.48.0) (2026-12-30)

This release greatly extends CSS support, including CSS Shapes, page breaks in flex containers, and new features for footnotes and Japanese typesetting. It also fixes many cases of lost, repeated or misplaced content at page breaks. Some changes are visible in existing documents: see "Changes in existing documents" below.

### Highlights

- **Page breaks in flex containers.** Containers with `flex-direction: column`, and wrapping rows between their lines, are now divided between pages ([#2442](https://github.com/vivliostyle/vivliostyle.js/issues/2442), [#3023](https://github.com/vivliostyle/vivliostyle.js/pull/3023)). Items side by side are still kept together.
- **Fixed elements on every following page.** Elements with `position: fixed` are repeated on the pages after their own one, e.g. for stamps or running headers ([#563](https://github.com/vivliostyle/vivliostyle.js/issues/563), [#3006](https://github.com/vivliostyle/vivliostyle.js/pull/3006)).
- **Footnotes.** They can be placed at the end of each column with `@page { @footnote { float-reference: column } }` ([#981](https://github.com/vivliostyle/vivliostyle.js/issues/981), [#3053](https://github.com/vivliostyle/vivliostyle.js/pull/3053)). Footnotes made from `::before` and `::after` can have a call and a marker ([#1367](https://github.com/vivliostyle/vivliostyle.js/issues/1367), [#3056](https://github.com/vivliostyle/vivliostyle.js/pull/3056)).
- **Japanese typesetting.** `text-combine-upright: digits` ([#2408](https://github.com/vivliostyle/vivliostyle.js/pull/2408)) and `text-transform: full-width` ([#2404](https://github.com/vivliostyle/vivliostyle.js/pull/2404)) are supported. Long ruby is divided among lines together with its base text in Chromium ([#2482](https://github.com/vivliostyle/vivliostyle.js/pull/2482)).
- **White space and line breaks around inline elements.** `white-space-trim` ([#2399](https://github.com/vivliostyle/vivliostyle.js/pull/2399)), `wrap-before` and `wrap-after` ([#2401](https://github.com/vivliostyle/vivliostyle.js/pull/2401)) are supported.
- **More of CSS.** CSS Shapes: text wraps around the shape of a float with `shape-outside`, `shape-margin` and `shape-image-threshold` ([#2867](https://github.com/vivliostyle/vivliostyle.js/pull/2867)). Also `@property` ([#2830](https://github.com/vivliostyle/vivliostyle.js/pull/2830)), `@font-feature-values` and `@font-palette-values` ([#2810](https://github.com/vivliostyle/vivliostyle.js/pull/2810)), `supports()` in `@import` ([#2804](https://github.com/vivliostyle/vivliostyle.js/pull/2804)), `symbols()` in counter functions ([#2793](https://github.com/vivliostyle/vivliostyle.js/pull/2793)), and `min()`, `max()` and `clamp()` in page margins ([#2739](https://github.com/vivliostyle/vivliostyle.js/pull/2739)).
- **Faster layout.** Tables of contents with `target-counter()` are laid out again only once ([#3047](https://github.com/vivliostyle/vivliostyle.js/pull/3047)): a manual of about 135 pages took 2.0 s instead of 5.6 s in Chromium, and 3.6 s instead of 19.3 s in WebKit. Long tables are faster, too ([#3049](https://github.com/vivliostyle/vivliostyle.js/pull/3049)): one with 600 rows and 75 footnotes took 3.6 s instead of 37.9 s.
- **An error instead of a hang.** If the layout goes around in circles, it stops with an error that tells where it happened ([#2407](https://github.com/vivliostyle/vivliostyle.js/pull/2407)).

### Changes in existing documents

These changes follow the CSS and HTML specifications or the behavior of browsers. They can move page breaks or change the look of a document made for an earlier version.

Page breaks:

- Boxes with `overflow: hidden`, `auto` or `scroll`, such as code blocks, are divided at the page end instead of moving to the next page as a whole ([#2816](https://github.com/vivliostyle/vivliostyle.js/pull/2816)). `break-inside: avoid` keeps a box together.
- Flex containers can be divided as well ([#3023](https://github.com/vivliostyle/vivliostyle.js/pull/3023)), and one that does not fit before a forced break moves to the next page ([#3021](https://github.com/vivliostyle/vivliostyle.js/pull/3021)). `break-inside: avoid` keeps a container together.
- `avoid-page` and `avoid-column` are no longer the same as `avoid` ([#3060](https://github.com/vivliostyle/vivliostyle.js/pull/3060)). `avoid-page` allows breaks between the columns of a page, and `avoid-column` allows page breaks on pages without columns.
- The page is no longer broken where the page name (`page` property) stays the same ([#2707](https://github.com/vivliostyle/vivliostyle.js/pull/2707)).

Positions:

- `position: fixed` elements are repeated on the following pages, and their offsets refer to the page area without the margins ([#3006](https://github.com/vivliostyle/vivliostyle.js/pull/3006)). Use `position: absolute` for an element on one page only, and negative offsets to place it in the margins.
- Absolutely positioned inline elements, `::before` and `::after` without `left` or `right` stay at their place in the text instead of going to the start of the line ([#2718](https://github.com/vivliostyle/vivliostyle.js/pull/2718)). For a mark at the start of a centered heading, specify `left: 0`.
- Page floats with `margin: 0 auto` are centered, and no text is placed beside them ([#3037](https://github.com/vivliostyle/vivliostyle.js/pull/3037)).
- Text wraps around the `shape-outside` of a float, which had no effect in most cases before ([#2867](https://github.com/vivliostyle/vivliostyle.js/pull/2867)).
- Floats are painted below overlapping text and positioned elements, not above them ([#2867](https://github.com/vivliostyle/vivliostyle.js/pull/2867)).
- Backgrounds with `background-attachment: fixed` are positioned relative to the page box ([#3000](https://github.com/vivliostyle/vivliostyle.js/pull/3000)).
- With a `width` and columns on `body`, all columns are within this width ([#2895](https://github.com/vivliostyle/vivliostyle.js/pull/2895)).
- `clear` works on `br` elements ([#2813](https://github.com/vivliostyle/vivliostyle.js/pull/2813)).
- `overflow` on `html` and `body` no longer cuts off content ([#2745](https://github.com/vivliostyle/vivliostyle.js/pull/2745)).

Text and generated content:

- White space before a footnote call is removed, and a call does not start a line ([#2403](https://github.com/vivliostyle/vivliostyle.js/pull/2403)). To go back: `white-space-trim: none; wrap-before: auto` on `::footnote-call`, or on the links with the role `doc-noteref`.
- `<q>` and `open-quote` use the quotation marks of the language, e.g. 「」 in Japanese ([#2829](https://github.com/vivliostyle/vivliostyle.js/pull/2829)). To go back: `:root { quotes: "“" "”" "‘" "’" }`.
- `close-quote` without an open quotation shows nothing ([#2841](https://github.com/vivliostyle/vivliostyle.js/pull/2841)).
- `em` in `@page` and page-margin boxes refers to the font size specified there, not to that of the root element ([#2776](https://github.com/vivliostyle/vivliostyle.js/pull/2776)). If both `@page` and a margin box have a `font-size` in `em`, the two are multiplied.
- `::first-letter` has priority over inline elements around the letter ([#2820](https://github.com/vivliostyle/vivliostyle.js/pull/2820)), and the characters that belong to it follow the current specification ([#2412](https://github.com/vivliostyle/vivliostyle.js/pull/2412)).
- Counters that elements change, including `page`, continue on the following pages and in the following documents of a publication ([#2422](https://github.com/vivliostyle/vivliostyle.js/pull/2422)).
- `<meta http-equiv="Content-Language">` sets the language of a document without `lang`, which can change its fonts and text spacing ([#2839](https://github.com/vivliostyle/vivliostyle.js/pull/2839)).

HTML elements and attributes:

- `title` in `body`, `datalist`, and closed `dialog`, `popover` and `details` elements are no longer displayed ([#2763](https://github.com/vivliostyle/vivliostyle.js/pull/2763), [#2765](https://github.com/vivliostyle/vivliostyle.js/pull/2765)).
- `align` on table cells is applied ([#2873](https://github.com/vivliostyle/vivliostyle.js/pull/2873)), e.g. in the `<th align="left">` that Markdown converters write, and so are `valign` ([#2822](https://github.com/vivliostyle/vivliostyle.js/pull/2822)), `cellspacing` ([#2795](https://github.com/vivliostyle/vivliostyle.js/pull/2795)) and `rules` ([#2831](https://github.com/vivliostyle/vivliostyle.js/pull/2831)). `center` also centers tables and other blocks ([#2873](https://github.com/vivliostyle/vivliostyle.js/pull/2873)).

Style sheets and scripts:

- Style rules inside `@page` rules are ignored, as in browsers ([#2752](https://github.com/vivliostyle/vivliostyle.js/pull/2752)). They were applied to the document, whatever the page selector was. The cover page of `@vivliostyle/theme-academic` 3.1.1 and earlier depends on this and no longer fills the page; [vivliostyle/themes#174](https://github.com/vivliostyle/themes/pull/174) fixes the theme.
- `!important` in a `style` attribute wins over `!important` in a style sheet ([#3016](https://github.com/vivliostyle/vivliostyle.js/pull/3016)).
- Ids are changed only if another document already uses them, to `viv-id-<number>-<id>`, and no anchor elements are added to elements with an id ([#2524](https://github.com/vivliostyle/vivliostyle.js/pull/2524)). This matters only for scripts and CSS that look at the generated elements.

### Features

- Distinguish `avoid-page` and `avoid-column` from `avoid` ([#3060](https://github.com/vivliostyle/vivliostyle.js/pull/3060)) ([f3293dc](https://github.com/vivliostyle/vivliostyle.js/commit/f3293dc83b1835d040238efc38160061659fdd9f)), closes [#584](https://github.com/vivliostyle/vivliostyle.js/issues/584) [#128](https://github.com/vivliostyle/vivliostyle.js/issues/128)
- Support calls and markers of footnotes made from `::before` and `::after` ([#3056](https://github.com/vivliostyle/vivliostyle.js/pull/3056)) ([7d77b66](https://github.com/vivliostyle/vivliostyle.js/commit/7d77b667669a92d4c9f6ccaed7a4db18ae8c17c4)), closes [#1367](https://github.com/vivliostyle/vivliostyle.js/issues/1367)
- Support footnotes at the end of columns ([#3053](https://github.com/vivliostyle/vivliostyle.js/pull/3053)) ([a875f53](https://github.com/vivliostyle/vivliostyle.js/commit/a875f536f62203ee101b7514c99aaf546fd8cc95)), closes [#981](https://github.com/vivliostyle/vivliostyle.js/issues/981)
- Support auto margins in the inline direction on page floats ([#3037](https://github.com/vivliostyle/vivliostyle.js/pull/3037)) ([3b9c631](https://github.com/vivliostyle/vivliostyle.js/commit/3b9c6317924cc8597762304a5df820c2608245b5))
- Support page breaks in flex containers ([#3023](https://github.com/vivliostyle/vivliostyle.js/pull/3023)) ([b5bfdc7](https://github.com/vivliostyle/vivliostyle.js/commit/b5bfdc7a7983081f645717764065b753b7df8f51)), closes [#2442](https://github.com/vivliostyle/vivliostyle.js/issues/2442)
- Repeat `position: fixed` elements on the following pages ([#3006](https://github.com/vivliostyle/vivliostyle.js/pull/3006)) ([7bfd23a](https://github.com/vivliostyle/vivliostyle.js/commit/7bfd23a4ac4b24aabd5a067467f2b312acf57bca)), closes [#563](https://github.com/vivliostyle/vivliostyle.js/issues/563)
- Support CSS Shapes on floats: `shape-outside`, `shape-margin` and `shape-image-threshold` ([#2867](https://github.com/vivliostyle/vivliostyle.js/pull/2867)) ([454fc57](https://github.com/vivliostyle/vivliostyle.js/commit/454fc5759f6f3947536df1fe2cf11628dc515d51)), closes [#2535](https://github.com/vivliostyle/vivliostyle.js/issues/2535)
- Support `@property` ([#2830](https://github.com/vivliostyle/vivliostyle.js/pull/2830)) ([866e5eb](https://github.com/vivliostyle/vivliostyle.js/commit/866e5eb680c7cea54e50a03b8f5aa5abedb4313a)), closes [#2607](https://github.com/vivliostyle/vivliostyle.js/issues/2607)
- Support `@font-feature-values` and `@font-palette-values` ([#2810](https://github.com/vivliostyle/vivliostyle.js/pull/2810)) ([e7eae3f](https://github.com/vivliostyle/vivliostyle.js/commit/e7eae3f5229aefaa7fd4c9ab6b76278d5afd4335)), closes [#2469](https://github.com/vivliostyle/vivliostyle.js/issues/2469) [#2480](https://github.com/vivliostyle/vivliostyle.js/issues/2480)
- Support `supports()` conditions in `@import` ([#2804](https://github.com/vivliostyle/vivliostyle.js/pull/2804)) ([55fd5ba](https://github.com/vivliostyle/vivliostyle.js/commit/55fd5ba737222760f220a70f3a6778f5096a007b)), closes [#2477](https://github.com/vivliostyle/vivliostyle.js/issues/2477)
- Support `symbols()` in counter functions ([#2793](https://github.com/vivliostyle/vivliostyle.js/pull/2793)) ([19f8f94](https://github.com/vivliostyle/vivliostyle.js/commit/19f8f9478346a1f62da7dc0f4f455b50d35b58e8)), closes [#2662](https://github.com/vivliostyle/vivliostyle.js/issues/2662)
- Support new names of CJK counter styles ([#2467](https://github.com/vivliostyle/vivliostyle.js/pull/2467)) ([4d63f05](https://github.com/vivliostyle/vivliostyle.js/commit/4d63f05235ee3853aa6339a6505fb80c5b8b2c4d)), closes [#2459](https://github.com/vivliostyle/vivliostyle.js/issues/2459)
- Support CSS `text-combine-upright: digits` ([#2408](https://github.com/vivliostyle/vivliostyle.js/pull/2408)) ([4617df0](https://github.com/vivliostyle/vivliostyle.js/commit/4617df04fb23ebb16bcd04f95d48fd0a92574430)), closes [#2394](https://github.com/vivliostyle/vivliostyle.js/issues/2394)
- Support CSS `text-transform: full-width` ([#2404](https://github.com/vivliostyle/vivliostyle.js/pull/2404)) ([4052253](https://github.com/vivliostyle/vivliostyle.js/commit/40522534b4ad4f48d4bcc5fdcb63c3056ad20fd2)), closes [#2393](https://github.com/vivliostyle/vivliostyle.js/issues/2393)
- Discard white space and avoid line breaks before footnote calls by default ([#2403](https://github.com/vivliostyle/vivliostyle.js/pull/2403)) ([acb4de3](https://github.com/vivliostyle/vivliostyle.js/commit/acb4de30c29f4c55b2917c5f84e7e579ff266b93))
- Support CSS `wrap-before` and `wrap-after` properties ([#2401](https://github.com/vivliostyle/vivliostyle.js/pull/2401)) ([4570ab1](https://github.com/vivliostyle/vivliostyle.js/commit/4570ab1b20591c76ce9bec44e0e1b789ee7a403b)), closes [#2397](https://github.com/vivliostyle/vivliostyle.js/issues/2397)
- Support CSS `white-space-trim` property ([#2399](https://github.com/vivliostyle/vivliostyle.js/pull/2399)) ([0d2f9f3](https://github.com/vivliostyle/vivliostyle.js/commit/0d2f9f3c7b6151e06476334d2cc65dc0b5d4f730)), closes [#2396](https://github.com/vivliostyle/vivliostyle.js/issues/2396)

### Bug Fixes

- Fix columns one line too short with `column-fill: balance-all` ([#3089](https://github.com/vivliostyle/vivliostyle.js/pull/3089)) ([7e283b2](https://github.com/vivliostyle/vivliostyle.js/commit/7e283b22658f1cc7aaf9d57cbe43acc037025cb2))
- Fix percentage heights in divided multi-column elements ([#3086](https://github.com/vivliostyle/vivliostyle.js/pull/3086)) ([81d5eed](https://github.com/vivliostyle/vivliostyle.js/commit/81d5eed43b96cd447aecb3f2e68c29a28a269b6f)), closes [#3085](https://github.com/vivliostyle/vivliostyle.js/issues/3085)
- Fix footnotes that overlap the text of balanced columns ([#3079](https://github.com/vivliostyle/vivliostyle.js/pull/3079)) ([ad3b689](https://github.com/vivliostyle/vivliostyle.js/commit/ad3b689976ac95fbee91fd702916ae9fe95e7417)), closes [#3078](https://github.com/vivliostyle/vivliostyle.js/issues/3078)
- Fix forced page breaks in tables on pages with columns ([#3077](https://github.com/vivliostyle/vivliostyle.js/pull/3077)) ([b49e724](https://github.com/vivliostyle/vivliostyle.js/commit/b49e724e3650802490bdf9ade2f10fdd1d343d26)), closes [#3076](https://github.com/vivliostyle/vivliostyle.js/issues/3076)
- Fix multi-column elements near a page float at a corner in WebKit ([#3075](https://github.com/vivliostyle/vivliostyle.js/pull/3075)) ([81cb117](https://github.com/vivliostyle/vivliostyle.js/commit/81cb1171c246b28131a2bb0b0e0e982855882171)), closes [#3074](https://github.com/vivliostyle/vivliostyle.js/issues/3074)
- Fix boxes with cloned decoration going past the page area ([#3073](https://github.com/vivliostyle/vivliostyle.js/pull/3073)) ([dbf50fb](https://github.com/vivliostyle/vivliostyle.js/commit/dbf50fb2391e8a0e0f09854f106f4fbc3c434b43)), closes [#3072](https://github.com/vivliostyle/vivliostyle.js/issues/3072)
- Fix leaders after fullwidth punctuation and with hanging indents ([#3071](https://github.com/vivliostyle/vivliostyle.js/pull/3071)) ([35d6b54](https://github.com/vivliostyle/vivliostyle.js/commit/35d6b5467842bce4239c4bac03a0a34e699d4f63)), closes [#3069](https://github.com/vivliostyle/vivliostyle.js/issues/3069) [#3070](https://github.com/vivliostyle/vivliostyle.js/issues/3070)
- Fix named strings and counters after a divided table row ([#3068](https://github.com/vivliostyle/vivliostyle.js/pull/3068)) ([0eea2f5](https://github.com/vivliostyle/vivliostyle.js/commit/0eea2f5595655d1f3547191c877f1dd2a39cb9e8)), closes [#3067](https://github.com/vivliostyle/vivliostyle.js/issues/3067)
- Fix lost footnotes and page floats of `::after` ([#3066](https://github.com/vivliostyle/vivliostyle.js/pull/3066)) ([5a941d8](https://github.com/vivliostyle/vivliostyle.js/commit/5a941d856424a170702a3c7657b1c2fc8f4dadfe)), closes [#3055](https://github.com/vivliostyle/vivliostyle.js/issues/3055)
- Fix lost first part of a long page float after a column float ([#3065](https://github.com/vivliostyle/vivliostyle.js/pull/3065)) ([1b82012](https://github.com/vivliostyle/vivliostyle.js/commit/1b820122b57477dad1e18c80d382af99bc504000)), closes [#3064](https://github.com/vivliostyle/vivliostyle.js/issues/3064)
- Fix page floats wider than the first column ([#3063](https://github.com/vivliostyle/vivliostyle.js/pull/3063)) ([422d062](https://github.com/vivliostyle/vivliostyle.js/commit/422d062e7d8a5b3538fd498c19c8a92f036f273a)), closes [#3062](https://github.com/vivliostyle/vivliostyle.js/issues/3062)
- Fix error with flex `::before` and lost lines of `inline-grid` elements ([#3061](https://github.com/vivliostyle/vivliostyle.js/pull/3061)) ([62d7b53](https://github.com/vivliostyle/vivliostyle.js/commit/62d7b53df971ab4704df0d888112767b0e0d316e)), closes [#3058](https://github.com/vivliostyle/vivliostyle.js/issues/3058) [#3059](https://github.com/vivliostyle/vivliostyle.js/issues/3059)
- Fix overlapping page floats at opposite corners ([#3057](https://github.com/vivliostyle/vivliostyle.js/pull/3057)) ([347eb7e](https://github.com/vivliostyle/vivliostyle.js/commit/347eb7ebb548e6672be0747d761a2c80a18480f0)), closes [#3054](https://github.com/vivliostyle/vivliostyle.js/issues/3054)
- Fix footnotes with `footnote-policy: line` above a page float at the bottom ([#3051](https://github.com/vivliostyle/vivliostyle.js/pull/3051)) ([0ca5f0b](https://github.com/vivliostyle/vivliostyle.js/commit/0ca5f0b7e01ac68423c9f89e00bd7b233286ca94)), closes [#3050](https://github.com/vivliostyle/vivliostyle.js/issues/3050)
- Fix columns placed outside of the page near a page float ([#3046](https://github.com/vivliostyle/vivliostyle.js/pull/3046)) ([9fd5372](https://github.com/vivliostyle/vivliostyle.js/commit/9fd537231da4efbedef67938781736f12d020919)), closes [#3045](https://github.com/vivliostyle/vivliostyle.js/issues/3045)
- Fix lost lines of table rows in columns with `break-inside: avoid` ([#3044](https://github.com/vivliostyle/vivliostyle.js/pull/3044)) ([8e983db](https://github.com/vivliostyle/vivliostyle.js/commit/8e983dbdd3b17a800ad4b38a4886e4e7d16ac08e)), closes [#3043](https://github.com/vivliostyle/vivliostyle.js/issues/3043)
- Fix endless layout in Chromium with `column-fill: auto` ([#3042](https://github.com/vivliostyle/vivliostyle.js/pull/3042)) ([b2dbd79](https://github.com/vivliostyle/vivliostyle.js/commit/b2dbd798c4f0a1f95f0c5f38ea86461f99fbbbb8)), closes [#3041](https://github.com/vivliostyle/vivliostyle.js/issues/3041)
- Fix lost lines of a divided table row before a column float ([#3040](https://github.com/vivliostyle/vivliostyle.js/pull/3040)) ([90b55be](https://github.com/vivliostyle/vivliostyle.js/commit/90b55bea1d9d5701dac98a9df50f232a8d622f19)), closes [#3039](https://github.com/vivliostyle/vivliostyle.js/issues/3039)
- **react:** Fix `page` prop ignored when a document is loaded ([#3038](https://github.com/vivliostyle/vivliostyle.js/pull/3038)) ([c0a70dd](https://github.com/vivliostyle/vivliostyle.js/commit/c0a70ddda53633d2b9f2416a731722e85e52e96a)), closes [#687](https://github.com/vivliostyle/vivliostyle.js/issues/687)
- Fix margins of orthogonal blocks after page breaks ([#3036](https://github.com/vivliostyle/vivliostyle.js/pull/3036)) ([8f5b355](https://github.com/vivliostyle/vivliostyle.js/commit/8f5b3554c6eb91b3549335cfbbbba3b26ab3a18c)), closes [#3035](https://github.com/vivliostyle/vivliostyle.js/issues/3035)
- Fix rules lost after invalid `@page` rules ([#3034](https://github.com/vivliostyle/vivliostyle.js/pull/3034)) ([da12240](https://github.com/vivliostyle/vivliostyle.js/commit/da1224096c0dab0ac3099d34340304eeb436318e)), closes [#2631](https://github.com/vivliostyle/vivliostyle.js/issues/2631)
- Support rounding strategies of `round()` in `@page` ([#3033](https://github.com/vivliostyle/vivliostyle.js/pull/3033)) ([fa95bfa](https://github.com/vivliostyle/vivliostyle.js/commit/fa95bfacba3eb52ee661dfae837cb4d01966e31c)), closes [#3031](https://github.com/vivliostyle/vivliostyle.js/issues/3031)
- Fix repeated headers and footers with their own formatting context ([#3029](https://github.com/vivliostyle/vivliostyle.js/pull/3029)) ([e831a90](https://github.com/vivliostyle/vivliostyle.js/commit/e831a90775ed06d45b68268d60419ee998dd0d49)), closes [#3028](https://github.com/vivliostyle/vivliostyle.js/issues/3028) [#1237](https://github.com/vivliostyle/vivliostyle.js/issues/1237)
- Do not lose flex containers joined by `break-before: avoid` ([#3024](https://github.com/vivliostyle/vivliostyle.js/pull/3024)) ([139d934](https://github.com/vivliostyle/vivliostyle.js/commit/139d9340d688ecef526bf44261b982d7bde89f21)), closes [#3022](https://github.com/vivliostyle/vivliostyle.js/issues/3022)
- Place floats with a height of 0 beside the float before them ([#3027](https://github.com/vivliostyle/vivliostyle.js/pull/3027)) ([642883d](https://github.com/vivliostyle/vivliostyle.js/commit/642883dd69eff48895dcbf0d2186610b30096546)), closes [#2714](https://github.com/vivliostyle/vivliostyle.js/issues/2714)
- Move flex containers that do not fit before a forced break ([#3021](https://github.com/vivliostyle/vivliostyle.js/pull/3021)) ([16a4382](https://github.com/vivliostyle/vivliostyle.js/commit/16a438239a8a8d1ce6cdc729ebdd5f0ca11fae33)), closes [#627](https://github.com/vivliostyle/vivliostyle.js/issues/627)
- Fix `!important` in the `style` attribute overridden by style sheets ([#3016](https://github.com/vivliostyle/vivliostyle.js/pull/3016)) ([50ec703](https://github.com/vivliostyle/vivliostyle.js/commit/50ec703c44d559cdf266e2aa2422094fb60d7fd8)), closes [#3015](https://github.com/vivliostyle/vivliostyle.js/issues/3015)
- Fix `:last-of-type` etc. matching wrong elements ([#3014](https://github.com/vivliostyle/vivliostyle.js/pull/3014)) ([ba2b0d2](https://github.com/vivliostyle/vivliostyle.js/commit/ba2b0d22a1b19d9772c986bce029c2770fb0e01a)), closes [#3013](https://github.com/vivliostyle/vivliostyle.js/issues/3013)
- Fix lost content of tables with a caption and without rows ([#3012](https://github.com/vivliostyle/vivliostyle.js/pull/3012)) ([557bfa5](https://github.com/vivliostyle/vivliostyle.js/commit/557bfa5ed0398a127d629c792c86c4f196bbd4dc)), closes [#3011](https://github.com/vivliostyle/vivliostyle.js/issues/3011)
- Fix `rem` and `rlh` in `calc()` on the root element ([#3010](https://github.com/vivliostyle/vivliostyle.js/pull/3010)) ([eeafa81](https://github.com/vivliostyle/vivliostyle.js/commit/eeafa8140e51159ef0c18a4302fa03e0f0e24e59))
- Fix `position: fixed` on pages with padding ([#3009](https://github.com/vivliostyle/vivliostyle.js/pull/3009)) ([c266e13](https://github.com/vivliostyle/vivliostyle.js/commit/c266e139558febc81eacf3163b1e0ef0554f3c95))
- Fix alignment of lines with hanging punctuation in justified text ([#3008](https://github.com/vivliostyle/vivliostyle.js/pull/3008)) ([93119e7](https://github.com/vivliostyle/vivliostyle.js/commit/93119e72de36e1dd8d4656b8586c3ac433e99463)), closes [#3007](https://github.com/vivliostyle/vivliostyle.js/issues/3007)
- Divide tables without rows and cells between pages ([#3005](https://github.com/vivliostyle/vivliostyle.js/pull/3005)) ([625cab8](https://github.com/vivliostyle/vivliostyle.js/commit/625cab8197c017e33100a810e1cc846d67eff542)), closes [#373](https://github.com/vivliostyle/vivliostyle.js/issues/373)
- Fix `inherit` in table cells, floats, footnotes and running elements ([#3004](https://github.com/vivliostyle/vivliostyle.js/pull/3004)) ([92318eb](https://github.com/vivliostyle/vivliostyle.js/commit/92318eb900d067b5c09eea346811df99f8dc611a)), closes [#3003](https://github.com/vivliostyle/vivliostyle.js/issues/3003)
- Fix `:disabled` and `:enabled` in disabled fieldsets and option groups ([#3002](https://github.com/vivliostyle/vivliostyle.js/pull/3002)) ([419dcb2](https://github.com/vivliostyle/vivliostyle.js/commit/419dcb21afc002deda80e0e17eb384859c39af8d)), closes [#596](https://github.com/vivliostyle/vivliostyle.js/issues/596)
- Position fixed backgrounds relative to the page box ([#3000](https://github.com/vivliostyle/vivliostyle.js/pull/3000)) ([6a2db2b](https://github.com/vivliostyle/vivliostyle.js/commit/6a2db2bf46c68a3da574bc9fd0a7ac79c1fd8f55)), closes [#2579](https://github.com/vivliostyle/vivliostyle.js/issues/2579)
- Keep the aspect ratio of images with `image-resolution` and size limits ([#2999](https://github.com/vivliostyle/vivliostyle.js/pull/2999)) ([bb2f35e](https://github.com/vivliostyle/vivliostyle.js/commit/bb2f35efbc59a3cded4431fe0c794dc96e0134d1)), closes [#607](https://github.com/vivliostyle/vivliostyle.js/issues/607)
- Fix footnotes with `footnote-policy: line` moved without their line in columns ([#2996](https://github.com/vivliostyle/vivliostyle.js/pull/2996)) ([83c8bb3](https://github.com/vivliostyle/vivliostyle.js/commit/83c8bb38446e9988c5b328b77acaf6e69ad7af2d)), closes [#2957](https://github.com/vivliostyle/vivliostyle.js/issues/2957)
- Fix escapes in class names and other identifiers ([#2993](https://github.com/vivliostyle/vivliostyle.js/pull/2993)) ([7f920a3](https://github.com/vivliostyle/vivliostyle.js/commit/7f920a3e8bec95746cf40c1f632fa592f1694a33)), closes [#2493](https://github.com/vivliostyle/vivliostyle.js/issues/2493)
- Do not wait for `object` and `embed` elements of unsupported types ([#2998](https://github.com/vivliostyle/vivliostyle.js/pull/2998)) ([ef89d11](https://github.com/vivliostyle/vivliostyle.js/commit/ef89d11bfe1fb638e567751015ba527f9771f8c4)), closes [#2995](https://github.com/vivliostyle/vivliostyle.js/issues/2995)
- Fix braces in brackets in style sheets with nested rules ([#2992](https://github.com/vivliostyle/vivliostyle.js/pull/2992)) ([fabdc02](https://github.com/vivliostyle/vivliostyle.js/commit/fabdc026243eccb959f40dda1f7188635a6a4d7e)), closes [#2979](https://github.com/vivliostyle/vivliostyle.js/issues/2979)
- Fix page names in flex containers ([#2991](https://github.com/vivliostyle/vivliostyle.js/pull/2991)) ([33657a9](https://github.com/vivliostyle/vivliostyle.js/commit/33657a92289a98f9f92d6ce1f67c22656289458d))
- Fix doubled text at a forced break after a running or fixed element ([#2997](https://github.com/vivliostyle/vivliostyle.js/pull/2997)) ([c1bec7c](https://github.com/vivliostyle/vivliostyle.js/commit/c1bec7c539e3b2ec339b2019ba1d8b89b43cead7)), closes [#2994](https://github.com/vivliostyle/vivliostyle.js/issues/2994)
- Fix hanging punctuation and text spacing in positioned blocks and running elements ([#2985](https://github.com/vivliostyle/vivliostyle.js/pull/2985)) ([0728f18](https://github.com/vivliostyle/vivliostyle.js/commit/0728f18c8a35c90ae8673871e3bdbbb7f1d21c75)), closes [#2971](https://github.com/vivliostyle/vivliostyle.js/issues/2971) [#2983](https://github.com/vivliostyle/vivliostyle.js/issues/2983)
- Fix footnotes with `footnote-policy: line` in divided table rows ([#2990](https://github.com/vivliostyle/vivliostyle.js/pull/2990)) ([42f180a](https://github.com/vivliostyle/vivliostyle.js/commit/42f180a066c216d05ea8277d380cca9c0bf548ae)), closes [#2989](https://github.com/vivliostyle/vivliostyle.js/issues/2989)
- Fix long footnotes of table rows and speed up tables with many footnotes ([#2982](https://github.com/vivliostyle/vivliostyle.js/pull/2982)) ([b540890](https://github.com/vivliostyle/vivliostyle.js/commit/b5408906424fa3a0be6cb306636b8a0ca31864b7)), closes [#2981](https://github.com/vivliostyle/vivliostyle.js/issues/2981)
- Fix viewer error when a page float in a table cell fills the page ([#2968](https://github.com/vivliostyle/vivliostyle.js/pull/2968)) ([ae23811](https://github.com/vivliostyle/vivliostyle.js/commit/ae23811577a92012d61497fabd4132f18e031be9)), closes [#2967](https://github.com/vivliostyle/vivliostyle.js/issues/2967)
- Use the color of the page context for page borders ([#2987](https://github.com/vivliostyle/vivliostyle.js/pull/2987)) ([61426bb](https://github.com/vivliostyle/vivliostyle.js/commit/61426bb95113da47fd9d3bdc1fe202c8e341eafd)), closes [#2973](https://github.com/vivliostyle/vivliostyle.js/issues/2973)
- Fix blank page for an empty block after a margin at the page end ([#2986](https://github.com/vivliostyle/vivliostyle.js/pull/2986)) ([3d1025e](https://github.com/vivliostyle/vivliostyle.js/commit/3d1025effed16a735ed139ebf2d7c568a50ca00f)), closes [#2976](https://github.com/vivliostyle/vivliostyle.js/issues/2976)
- Fix hanging and trimming of punctuation in inline-blocks ([#2988](https://github.com/vivliostyle/vivliostyle.js/pull/2988)) ([9abb63e](https://github.com/vivliostyle/vivliostyle.js/commit/9abb63e34e0f626d4571df8cba3d2746aae3bb82)), closes [#2972](https://github.com/vivliostyle/vivliostyle.js/issues/2972)
- Ignore `@counter-style` rules in conditional rules with a false condition ([#2984](https://github.com/vivliostyle/vivliostyle.js/pull/2984)) ([bc1a3be](https://github.com/vivliostyle/vivliostyle.js/commit/bc1a3be90ca08557bfeaf01f6fa848334738ccf7)), closes [#2970](https://github.com/vivliostyle/vivliostyle.js/issues/2970)
- Fix orphans and widows in table cells with small superscripts ([#2980](https://github.com/vivliostyle/vivliostyle.js/pull/2980)) ([54450a7](https://github.com/vivliostyle/vivliostyle.js/commit/54450a7bdf606208a58d67eca343aafb7e76cbb7)), closes [#2969](https://github.com/vivliostyle/vivliostyle.js/issues/2969)
- Fix text overlapping a footnote in a page float in vertical writing ([#2966](https://github.com/vivliostyle/vivliostyle.js/pull/2966)) ([5ec95a7](https://github.com/vivliostyle/vivliostyle.js/commit/5ec95a77ccca3a1620482cb9795965d221b51e7c)), closes [#2965](https://github.com/vivliostyle/vivliostyle.js/issues/2965)
- Fix footnote separators without a footnote ([#2958](https://github.com/vivliostyle/vivliostyle.js/pull/2958)) ([4e45cab](https://github.com/vivliostyle/vivliostyle.js/commit/4e45cab277863ffb961f0b43e85c37c46b20c6ee)), closes [#2955](https://github.com/vivliostyle/vivliostyle.js/issues/2955)
- Fix page with only a page float before a table with a forced break ([#2964](https://github.com/vivliostyle/vivliostyle.js/pull/2964)) ([09834f9](https://github.com/vivliostyle/vivliostyle.js/commit/09834f9600f4755eeef1af08e550ef7d3e5e6d77)), closes [#2963](https://github.com/vivliostyle/vivliostyle.js/issues/2963)
- Fix doubled text before a forced break if a footnote is deferred ([#2962](https://github.com/vivliostyle/vivliostyle.js/pull/2962)) ([f4f15bc](https://github.com/vivliostyle/vivliostyle.js/commit/f4f15bc70695d025a3efb134b79697f895efc2e6)), closes [#2961](https://github.com/vivliostyle/vivliostyle.js/issues/2961)
- Fix repeated table footers below the page end before pseudo-elements ([#2960](https://github.com/vivliostyle/vivliostyle.js/pull/2960)) ([eacedb1](https://github.com/vivliostyle/vivliostyle.js/commit/eacedb1b68bbf315c3e648b8e797fbabb3274343)), closes [#2959](https://github.com/vivliostyle/vivliostyle.js/issues/2959)
- Fix delayed footnotes of divided table rows after cross-references ([#2956](https://github.com/vivliostyle/vivliostyle.js/pull/2956)) ([53b9c9d](https://github.com/vivliostyle/vivliostyle.js/commit/53b9c9de8076ed229b81276bab19597ee10507be)), closes [#2954](https://github.com/vivliostyle/vivliostyle.js/issues/2954)
- Fix repeated bottom table captions and their cross-references ([#2953](https://github.com/vivliostyle/vivliostyle.js/pull/2953)) ([aa13001](https://github.com/vivliostyle/vivliostyle.js/commit/aa13001fa8c60553dd2ab3809f9a8229205bbc73)), closes [#2923](https://github.com/vivliostyle/vivliostyle.js/issues/2923) [#2952](https://github.com/vivliostyle/vivliostyle.js/issues/2952)
- Ignore layers in conditional rules with a false condition in the layer order ([#2951](https://github.com/vivliostyle/vivliostyle.js/pull/2951)) ([30bbf20](https://github.com/vivliostyle/vivliostyle.js/commit/30bbf20946d0ef78931eed9f405958acdc8a55a0)), closes [#2812](https://github.com/vivliostyle/vivliostyle.js/issues/2812)
- Divide table cells without a table row and generated cells between pages ([#2942](https://github.com/vivliostyle/vivliostyle.js/pull/2942)) ([859c081](https://github.com/vivliostyle/vivliostyle.js/commit/859c0812fa0d14f99f1bf1793368e2681f445936)), closes [#2937](https://github.com/vivliostyle/vivliostyle.js/issues/2937) [#2936](https://github.com/vivliostyle/vivliostyle.js/issues/2936)
- Fix the order of footnotes of divided table rows ([#2939](https://github.com/vivliostyle/vivliostyle.js/pull/2939)) ([54647b0](https://github.com/vivliostyle/vivliostyle.js/commit/54647b063ea0467003bb11bab077c86d4a0d6e25)), closes [#2935](https://github.com/vivliostyle/vivliostyle.js/issues/2935)
- Fix tables displayed twice after content on the page before ([#2944](https://github.com/vivliostyle/vivliostyle.js/pull/2944)) ([24bdd0c](https://github.com/vivliostyle/vivliostyle.js/commit/24bdd0cf0286459624c57052629e8a90ba11dcee)), closes [#2941](https://github.com/vivliostyle/vivliostyle.js/issues/2941)
- Place page floats inside others in the same column ([#2943](https://github.com/vivliostyle/vivliostyle.js/pull/2943)) ([fde9dc2](https://github.com/vivliostyle/vivliostyle.js/commit/fde9dc21b2dbb2fee785b64275b7a28df9fadbfa)), closes [#2938](https://github.com/vivliostyle/vivliostyle.js/issues/2938)
- Fix quotation marks after an element with `contain: style` ([#2933](https://github.com/vivliostyle/vivliostyle.js/pull/2933)) ([728a3e4](https://github.com/vivliostyle/vivliostyle.js/commit/728a3e44e3db7f4e951dbab6028af66bc38bf799)), closes [#2538](https://github.com/vivliostyle/vivliostyle.js/issues/2538)
- Fix doubled footnotes of divided tables that are page floats ([#2932](https://github.com/vivliostyle/vivliostyle.js/pull/2932)) ([a8ce38f](https://github.com/vivliostyle/vivliostyle.js/commit/a8ce38fcfef904572c187d31c45f76f9ece3939f)), closes [#2929](https://github.com/vivliostyle/vivliostyle.js/issues/2929)
- Fix columns of divided tables with cells that span to the end of a group ([#2930](https://github.com/vivliostyle/vivliostyle.js/pull/2930)) ([d57808a](https://github.com/vivliostyle/vivliostyle.js/commit/d57808a71af27541712b5f9cca11f6d6772e77ff)), closes [#2928](https://github.com/vivliostyle/vivliostyle.js/issues/2928)
- Fix the height of floats with an image in `shape-outside` ([#2934](https://github.com/vivliostyle/vivliostyle.js/pull/2934)) ([1a5dbd3](https://github.com/vivliostyle/vivliostyle.js/commit/1a5dbd3fff7facb01605a0a7205a2599b5f28f49)), closes [#2918](https://github.com/vivliostyle/vivliostyle.js/issues/2918)
- Fix captions of divided tables that are page floats ([#2931](https://github.com/vivliostyle/vivliostyle.js/pull/2931)) ([3e9d981](https://github.com/vivliostyle/vivliostyle.js/commit/3e9d981637e7b04be04a75e357e75598fb90d509)), closes [#2927](https://github.com/vivliostyle/vivliostyle.js/issues/2927)
- Fix lost text of nested tables before a footnote on a later page ([#2926](https://github.com/vivliostyle/vivliostyle.js/pull/2926)) ([24ad41d](https://github.com/vivliostyle/vivliostyle.js/commit/24ad41d710ad022aa714ff7508905f3153ba29e0)), closes [#2925](https://github.com/vivliostyle/vivliostyle.js/issues/2925)
- Fix lost footnotes and errors with footnotes in page floats ([#2924](https://github.com/vivliostyle/vivliostyle.js/pull/2924)) ([001f56e](https://github.com/vivliostyle/vivliostyle.js/commit/001f56e1c2373f8c4465d4052bc8d0a3f0813875)), closes [#2921](https://github.com/vivliostyle/vivliostyle.js/issues/2921)
- Fix text past the page end in rows after nested tables with headers ([#2920](https://github.com/vivliostyle/vivliostyle.js/pull/2920)) ([a00af60](https://github.com/vivliostyle/vivliostyle.js/commit/a00af6003ce5f6f8bd85a858321fc15da4e518bd)), closes [#2919](https://github.com/vivliostyle/vivliostyle.js/issues/2919)
- Fix lost text of cells with `rowspan` that end in a row without cells ([#2917](https://github.com/vivliostyle/vivliostyle.js/pull/2917)) ([8334261](https://github.com/vivliostyle/vivliostyle.js/commit/833426176b9bfe61e1abe1b20ab2021cb4743a59)), closes [#2916](https://github.com/vivliostyle/vivliostyle.js/issues/2916)
- Fix repeated text in table cells divided between pages ([#2915](https://github.com/vivliostyle/vivliostyle.js/pull/2915)) ([d8e6419](https://github.com/vivliostyle/vivliostyle.js/commit/d8e6419e16fa340125530c66514fce10ac582bf7)), closes [#2914](https://github.com/vivliostyle/vivliostyle.js/issues/2914)
- Fix lost bottom table captions in balanced columns ([#2913](https://github.com/vivliostyle/vivliostyle.js/pull/2913)) ([713d714](https://github.com/vivliostyle/vivliostyle.js/commit/713d714e3f9121eb91b61cb21078a560c6f9e363)), closes [#2912](https://github.com/vivliostyle/vivliostyle.js/issues/2912)
- Fix lost footnotes in captions of tables divided between pages ([#2911](https://github.com/vivliostyle/vivliostyle.js/pull/2911)) ([2be3b84](https://github.com/vivliostyle/vivliostyle.js/commit/2be3b84964f91bbfae6c9a0b28f45aa62f34ab5b)), closes [#2910](https://github.com/vivliostyle/vivliostyle.js/issues/2910)
- Fix exception with footnotes and page floats in nested tables ([#2909](https://github.com/vivliostyle/vivliostyle.js/pull/2909)) ([1cdffef](https://github.com/vivliostyle/vivliostyle.js/commit/1cdffef45397c66de78e0db994c34657960d06f6)), closes [#2908](https://github.com/vivliostyle/vivliostyle.js/issues/2908)
- Fix lost content of nested tables that continue on several pages ([#2907](https://github.com/vivliostyle/vivliostyle.js/pull/2907)) ([6f072b4](https://github.com/vivliostyle/vivliostyle.js/commit/6f072b4ce5798fde3d77d143c7c770b016391669)), closes [#2906](https://github.com/vivliostyle/vivliostyle.js/issues/2906)
- Fix forced breaks in tables ([#2905](https://github.com/vivliostyle/vivliostyle.js/pull/2905)) ([4826f9b](https://github.com/vivliostyle/vivliostyle.js/commit/4826f9bfb39d6fd6d39451e3b083bcab08cc085a)), closes [#2904](https://github.com/vivliostyle/vivliostyle.js/issues/2904)
- Do not leave a blank page before tall content after empty elements ([#2903](https://github.com/vivliostyle/vivliostyle.js/pull/2903)) ([65ec6e4](https://github.com/vivliostyle/vivliostyle.js/commit/65ec6e4dd3f61d773eb6ef78193616b7993aa997)), closes [#1495](https://github.com/vivliostyle/vivliostyle.js/issues/1495)
- Do not wait 30 seconds for missing files of `object` and `embed` elements ([#2901](https://github.com/vivliostyle/vivliostyle.js/pull/2901)) ([bcd893f](https://github.com/vivliostyle/vivliostyle.js/commit/bcd893fc2448100403a9a31336b25b303e3c5f07)), closes [#2788](https://github.com/vivliostyle/vivliostyle.js/issues/2788)
- Fix lines moved apart by ruby in Safari ([#2899](https://github.com/vivliostyle/vivliostyle.js/pull/2899)) ([f96385b](https://github.com/vivliostyle/vivliostyle.js/commit/f96385b0dbfa2803784f7783ed05b8e9afa5d674)), closes [#2891](https://github.com/vivliostyle/vivliostyle.js/issues/2891)
- Fix page breaks in multi-column elements in Safari ([#2896](https://github.com/vivliostyle/vivliostyle.js/pull/2896)) ([67efe42](https://github.com/vivliostyle/vivliostyle.js/commit/67efe423a5c3d0f00a1f0c86daaadede0781102d))
- Fix a lost line at the page end with `text-autospace` in Safari ([#2898](https://github.com/vivliostyle/vivliostyle.js/pull/2898)) ([e65c61f](https://github.com/vivliostyle/vivliostyle.js/commit/e65c61f886de48b4b779252cdc6c23d34c033ce5)), closes [#2897](https://github.com/vivliostyle/vivliostyle.js/issues/2897)
- Keep the columns of a `body` element with a specified width ([#2895](https://github.com/vivliostyle/vivliostyle.js/pull/2895)) ([47ccec8](https://github.com/vivliostyle/vivliostyle.js/commit/47ccec84779f329696081492964f0508e5af242f)), closes [#2461](https://github.com/vivliostyle/vivliostyle.js/issues/2461)
- End row-spanning table cells at the end of their row group ([#2887](https://github.com/vivliostyle/vivliostyle.js/pull/2887)) ([768609d](https://github.com/vivliostyle/vivliostyle.js/commit/768609d494b31bd316b8535145d0d9bbd80a402c)), closes [#2886](https://github.com/vivliostyle/vivliostyle.js/issues/2886)
- Fix vertical tables cut off at the page end in Safari ([#2894](https://github.com/vivliostyle/vivliostyle.js/pull/2894)) ([81ca478](https://github.com/vivliostyle/vivliostyle.js/commit/81ca478efa955a37eee5901c5128ed8827979dc1)), closes [#2893](https://github.com/vivliostyle/vivliostyle.js/issues/2893)
- Do not repeat a table header that leaves no space for the rows ([#2892](https://github.com/vivliostyle/vivliostyle.js/pull/2892)) ([e170002](https://github.com/vivliostyle/vivliostyle.js/commit/e170002cf329702649287fbd2c284957809c6009)), closes [#2890](https://github.com/vivliostyle/vivliostyle.js/issues/2890)
- Break pages where a superscript wraps to a line that does not fit ([#2889](https://github.com/vivliostyle/vivliostyle.js/pull/2889)) ([c7aaf25](https://github.com/vivliostyle/vivliostyle.js/commit/c7aaf25577255f5518526b0b8ce9570c03b3c908)), closes [#2888](https://github.com/vivliostyle/vivliostyle.js/issues/2888)
- Fix overflowing rows of a divided table whose header has more columns ([#2885](https://github.com/vivliostyle/vivliostyle.js/pull/2885)) ([0b675b2](https://github.com/vivliostyle/vivliostyle.js/commit/0b675b2c9fc5bf3548d40d49892617c77be6af13)), closes [#2884](https://github.com/vivliostyle/vivliostyle.js/issues/2884)
- Divide tables with ruby or emphasis marks under the text ([#2881](https://github.com/vivliostyle/vivliostyle.js/pull/2881)) ([680d890](https://github.com/vivliostyle/vivliostyle.js/commit/680d890ad5e0e97081879a3a89e0ade31af3af74)), closes [#2880](https://github.com/vivliostyle/vivliostyle.js/issues/2880)
- Fix the rest of a divided table row below a tall page float ([#2883](https://github.com/vivliostyle/vivliostyle.js/pull/2883)) ([5076251](https://github.com/vivliostyle/vivliostyle.js/commit/5076251817711538b6b7b42f69db909c7fc9fd09)), closes [#2882](https://github.com/vivliostyle/vivliostyle.js/issues/2882)
- Do not lose lines of a table row when balancing columns ([#2876](https://github.com/vivliostyle/vivliostyle.js/pull/2876)) ([44b4f51](https://github.com/vivliostyle/vivliostyle.js/commit/44b4f5169e4c7d127d738828f0e7a78e7cdf4247)), closes [#2875](https://github.com/vivliostyle/vivliostyle.js/issues/2875)
- Divide tall unbreakable boxes in multi-column boxes ([#2877](https://github.com/vivliostyle/vivliostyle.js/pull/2877)) ([a89eb93](https://github.com/vivliostyle/vivliostyle.js/commit/a89eb93aaf349acd329609c2c78052f205833ae5)), closes [#2435](https://github.com/vivliostyle/vivliostyle.js/issues/2435)
- Support the standard shape syntax for page partitions ([#2874](https://github.com/vivliostyle/vivliostyle.js/pull/2874)) ([a0c5836](https://github.com/vivliostyle/vivliostyle.js/commit/a0c58367a001b942799ff60b441ea35eb0c72915)), closes [#1425](https://github.com/vivliostyle/vivliostyle.js/issues/1425)
- Support `align` on table cells and center blocks in `center` elements ([#2873](https://github.com/vivliostyle/vivliostyle.js/pull/2873)) ([4f9c0d7](https://github.com/vivliostyle/vivliostyle.js/commit/4f9c0d763b53f17399ede56f70d2554478a4ca94)), closes [#2871](https://github.com/vivliostyle/vivliostyle.js/issues/2871) [#2872](https://github.com/vivliostyle/vivliostyle.js/issues/2872)
- Resolve root and viewport units in SVG attributes against the document ([#2870](https://github.com/vivliostyle/vivliostyle.js/pull/2870)) ([36ffc93](https://github.com/vivliostyle/vivliostyle.js/commit/36ffc93b67ddab6b50ce471e3b01ea9336e3807c)), closes [#2649](https://github.com/vivliostyle/vivliostyle.js/issues/2649)
- Avoid too early page breaks at tall inline boxes in vertical text in WebKit ([#2869](https://github.com/vivliostyle/vivliostyle.js/pull/2869)) ([9823039](https://github.com/vivliostyle/vivliostyle.js/commit/98230399051dc8ba267e10cef63f546095bac47b)), closes [#2778](https://github.com/vivliostyle/vivliostyle.js/issues/2778)
- Support `at-rule()` in `@supports` ([#2868](https://github.com/vivliostyle/vivliostyle.js/pull/2868)) ([36c6ff8](https://github.com/vivliostyle/vivliostyle.js/commit/36c6ff89354a9cf999bd1d032cbe4559ef4fdb91)), closes [#2659](https://github.com/vivliostyle/vivliostyle.js/issues/2659)
- Paint floats at the same level as browsers do ([#2867](https://github.com/vivliostyle/vivliostyle.js/pull/2867)) ([454fc57](https://github.com/vivliostyle/vivliostyle.js/commit/454fc5759f6f3947536df1fe2cf11628dc515d51)), closes [#2865](https://github.com/vivliostyle/vivliostyle.js/issues/2865) [#2566](https://github.com/vivliostyle/vivliostyle.js/issues/2566) [#2568](https://github.com/vivliostyle/vivliostyle.js/issues/2568) [#2570](https://github.com/vivliostyle/vivliostyle.js/issues/2570) [#2571](https://github.com/vivliostyle/vivliostyle.js/issues/2571) [#2622](https://github.com/vivliostyle/vivliostyle.js/issues/2622) [#2637](https://github.com/vivliostyle/vivliostyle.js/issues/2637) [#2670](https://github.com/vivliostyle/vivliostyle.js/issues/2670) [#2674](https://github.com/vivliostyle/vivliostyle.js/issues/2674)
- Read exponents and escapes before line breaks in style sheets ([#2866](https://github.com/vivliostyle/vivliostyle.js/pull/2866)) ([c4b120d](https://github.com/vivliostyle/vivliostyle.js/commit/c4b120d8fbe7a318421718eb80a5849ce6917f41)), closes [#2545](https://github.com/vivliostyle/vivliostyle.js/issues/2545) [#2552](https://github.com/vivliostyle/vivliostyle.js/issues/2552)
- Do not lose the rest of the style sheet after an invalid `url()` ([#2850](https://github.com/vivliostyle/vivliostyle.js/pull/2850)) ([07ba331](https://github.com/vivliostyle/vivliostyle.js/commit/07ba331bf3d62d720e8c9a1a0a9349f96383000f)), closes [#2845](https://github.com/vivliostyle/vivliostyle.js/issues/2845)
- Keep margins after an empty block with clearance in its parent ([#2864](https://github.com/vivliostyle/vivliostyle.js/pull/2864)) ([928b711](https://github.com/vivliostyle/vivliostyle.js/commit/928b71120bd2953bc4724f655345f0685e625903)), closes [#2595](https://github.com/vivliostyle/vivliostyle.js/issues/2595) [#2596](https://github.com/vivliostyle/vivliostyle.js/issues/2596)
- Follow the cascade between `overflow` and `overflow-x`/`overflow-y` ([#2862](https://github.com/vivliostyle/vivliostyle.js/pull/2862)) ([1bd2d29](https://github.com/vivliostyle/vivliostyle.js/commit/1bd2d29b0244934c93ba569028468ae7bd568931)), closes [#2748](https://github.com/vivliostyle/vivliostyle.js/issues/2748)
- Apply styles to elements in other XML namespaces ([#2861](https://github.com/vivliostyle/vivliostyle.js/pull/2861)) ([258f8f5](https://github.com/vivliostyle/vivliostyle.js/commit/258f8f521ba4e5b3739ac956a7a2b36e9234cc37)), closes [#2492](https://github.com/vivliostyle/vivliostyle.js/issues/2492)
- Load style sheets linked with `<?xml-stylesheet?>` ([#2860](https://github.com/vivliostyle/vivliostyle.js/pull/2860)) ([cd28351](https://github.com/vivliostyle/vivliostyle.js/commit/cd28351fd00e8169897f7de3a69a735d0d0dd74c)), closes [#2858](https://github.com/vivliostyle/vivliostyle.js/issues/2858)
- Ignore `<!--` and `-->` between CSS rules ([#2859](https://github.com/vivliostyle/vivliostyle.js/pull/2859)) ([84bd1a7](https://github.com/vivliostyle/vivliostyle.js/commit/84bd1a7644d1d7924c2abbd1cd47ec6dbb97c52b)), closes [#2563](https://github.com/vivliostyle/vivliostyle.js/issues/2563)
- Support `text-overflow` and `unicode-bidi` on table cells ([#2857](https://github.com/vivliostyle/vivliostyle.js/pull/2857)) ([20e3c38](https://github.com/vivliostyle/vivliostyle.js/commit/20e3c388cbf6c85a36759739f3636c09fac96f25)), closes [#2619](https://github.com/vivliostyle/vivliostyle.js/issues/2619)
- Apply opacity and filters of inline elements to floats in them ([#2856](https://github.com/vivliostyle/vivliostyle.js/pull/2856)) ([8b30bb3](https://github.com/vivliostyle/vivliostyle.js/commit/8b30bb3e332308dd5def645320e6138835c79ed8)), closes [#2597](https://github.com/vivliostyle/vivliostyle.js/issues/2597)
- Resolve font-relative lengths in the `body` background against `body` ([#2855](https://github.com/vivliostyle/vivliostyle.js/pull/2855)) ([b030915](https://github.com/vivliostyle/vivliostyle.js/commit/b030915011708ad71b90eec8e61a1a6059631345)), closes [#2617](https://github.com/vivliostyle/vivliostyle.js/issues/2617)
- Do not match media queries with percentages ([#2854](https://github.com/vivliostyle/vivliostyle.js/pull/2854)) ([ff29ce7](https://github.com/vivliostyle/vivliostyle.js/commit/ff29ce7e8bab6ba81f213c698334b31060726faf)), closes [#2848](https://github.com/vivliostyle/vivliostyle.js/issues/2848)
- Fix the lines beside a float with percentages in `shape-outside` ([#2853](https://github.com/vivliostyle/vivliostyle.js/pull/2853)) ([524ca96](https://github.com/vivliostyle/vivliostyle.js/commit/524ca96e742a1e3429c6e104abd9db7e5b03bfc3)), closes [#2844](https://github.com/vivliostyle/vivliostyle.js/issues/2844)
- Show the children of elements with `display: contents` and an image content ([#2852](https://github.com/vivliostyle/vivliostyle.js/pull/2852)) ([ce6b6e5](https://github.com/vivliostyle/vivliostyle.js/commit/ce6b6e503bdc754c03c1d7fd36f191dbd2467fec)), closes [#2847](https://github.com/vivliostyle/vivliostyle.js/issues/2847)
- Do not apply `::first-line` styles to boxes in the first line ([#2851](https://github.com/vivliostyle/vivliostyle.js/pull/2851)) ([6c5f7b9](https://github.com/vivliostyle/vivliostyle.js/commit/6c5f7b9741f408613d4e28ab25bb39c350ae1717)), closes [#2846](https://github.com/vivliostyle/vivliostyle.js/issues/2846)
- Support escaped newlines and unclosed strings in style sheets ([#2849](https://github.com/vivliostyle/vivliostyle.js/pull/2849)) ([5fbaa43](https://github.com/vivliostyle/vivliostyle.js/commit/5fbaa438178cdc36f0ae50d6f36ac42ed97b46da)), closes [#2531](https://github.com/vivliostyle/vivliostyle.js/issues/2531) [#2576](https://github.com/vivliostyle/vivliostyle.js/issues/2576) [#2577](https://github.com/vivliostyle/vivliostyle.js/issues/2577)
- Do not continue content clipped by `contain: paint` on the next page ([#2843](https://github.com/vivliostyle/vivliostyle.js/pull/2843)) ([51d4ccb](https://github.com/vivliostyle/vivliostyle.js/commit/51d4ccb822be63078b7a60b82f0edec2799e19ca)), closes [#2551](https://github.com/vivliostyle/vivliostyle.js/issues/2551)
- Wrap orthogonal text at the maximum size of the parent ([#2842](https://github.com/vivliostyle/vivliostyle.js/pull/2842)) ([cb8bfcc](https://github.com/vivliostyle/vivliostyle.js/commit/cb8bfcc631e0f39f28e5b26b809088e5b52c634a)), closes [#2594](https://github.com/vivliostyle/vivliostyle.js/issues/2594)
- Do not show a closing quotation mark without an opening one ([#2841](https://github.com/vivliostyle/vivliostyle.js/pull/2841)) ([2680d3c](https://github.com/vivliostyle/vivliostyle.js/commit/2680d3caabd7d31d8e204f51095613ea31e70c92)), closes [#2555](https://github.com/vivliostyle/vivliostyle.js/issues/2555)
- Use the document language in a `content-language` `meta` element ([#2839](https://github.com/vivliostyle/vivliostyle.js/pull/2839)) ([af73318](https://github.com/vivliostyle/vivliostyle.js/commit/af73318574fe83a334dc87379f4a13e7fe1c1562)), closes [#2530](https://github.com/vivliostyle/vivliostyle.js/issues/2530)
- Fix the size of the content of `iframe` elements in printed pages ([#2838](https://github.com/vivliostyle/vivliostyle.js/pull/2838)) ([994f948](https://github.com/vivliostyle/vivliostyle.js/commit/994f94803a993229520cafe14d6e4b43b2a96048)), closes [#2726](https://github.com/vivliostyle/vivliostyle.js/issues/2726)
- Support `font-tech()` and `font-format()` in `@supports` ([#2840](https://github.com/vivliostyle/vivliostyle.js/pull/2840)) ([2211a32](https://github.com/vivliostyle/vivliostyle.js/commit/2211a320c349a127fc9f67339c1828bd358cde6d)), closes [#2553](https://github.com/vivliostyle/vivliostyle.js/issues/2553)
- Fix the size of page-margin boxes with a percentage padding ([#2837](https://github.com/vivliostyle/vivliostyle.js/pull/2837)) ([3ac5d96](https://github.com/vivliostyle/vivliostyle.js/commit/3ac5d9687243f85447eed9139228b10549075367)), closes [#2741](https://github.com/vivliostyle/vivliostyle.js/issues/2741)
- Fix `rem` units when the root font size uses viewport units ([#2836](https://github.com/vivliostyle/vivliostyle.js/pull/2836)) ([bf9ff43](https://github.com/vivliostyle/vivliostyle.js/commit/bf9ff43c77d9a29f261ec3af58332bb2817cc998)), closes [#2511](https://github.com/vivliostyle/vivliostyle.js/issues/2511)
- Place floats at the edge of blocks with negative margins ([#2835](https://github.com/vivliostyle/vivliostyle.js/pull/2835)) ([af9e1e8](https://github.com/vivliostyle/vivliostyle.js/commit/af9e1e89c4df5f5851ca0966a7c96b2db41545f0)), closes [#2569](https://github.com/vivliostyle/vivliostyle.js/issues/2569)
- Place floats correctly after repeated headers and footers ([#2834](https://github.com/vivliostyle/vivliostyle.js/pull/2834)) ([454dac9](https://github.com/vivliostyle/vivliostyle.js/commit/454dac9a1cfcf2316f1b8144f40900d0c21783b9)), closes [#2833](https://github.com/vivliostyle/vivliostyle.js/issues/2833)
- Read files in their declared encoding ([#2832](https://github.com/vivliostyle/vivliostyle.js/pull/2832)) ([a47a587](https://github.com/vivliostyle/vivliostyle.js/commit/a47a587a95779ca265bf20513f9d7fb07890d04a)), closes [#2525](https://github.com/vivliostyle/vivliostyle.js/issues/2525)
- Display the lines of tables with the `rules` attribute ([#2831](https://github.com/vivliostyle/vivliostyle.js/pull/2831)) ([c40a257](https://github.com/vivliostyle/vivliostyle.js/commit/c40a257b029df63b0bac2faadd340cecd1c07d16)), closes [#2515](https://github.com/vivliostyle/vivliostyle.js/issues/2515)
- Select automatic quotation marks by language ([#2829](https://github.com/vivliostyle/vivliostyle.js/pull/2829)) ([ce5b902](https://github.com/vivliostyle/vivliostyle.js/commit/ce5b902719cb29fd109e3e9f92f41ee409e56816)), closes [#2484](https://github.com/vivliostyle/vivliostyle.js/issues/2484)
- Ignore the `position` property on page-margin boxes ([#2828](https://github.com/vivliostyle/vivliostyle.js/pull/2828)) ([f0a737d](https://github.com/vivliostyle/vivliostyle.js/commit/f0a737d9505898d8b09061668295f05f339755a9))
- Apply `::first-line` only to the first line in boxes that are not divided ([#2821](https://github.com/vivliostyle/vivliostyle.js/pull/2821)) ([e253294](https://github.com/vivliostyle/vivliostyle.js/commit/e2532946bc253f27405965b8ddd39dacbbf7f6c6)), closes [#2499](https://github.com/vivliostyle/vivliostyle.js/issues/2499)
- Give `::first-letter` priority over inline elements around the letter ([#2820](https://github.com/vivliostyle/vivliostyle.js/pull/2820)) ([95bbf83](https://github.com/vivliostyle/vivliostyle.js/commit/95bbf8350ac9c920a17ece9d33e8265efd2e429a)), closes [#2514](https://github.com/vivliostyle/vivliostyle.js/issues/2514)
- Do not apply `::first-line` to the second line when its text is tall ([#2819](https://github.com/vivliostyle/vivliostyle.js/pull/2819)) ([cfb9e06](https://github.com/vivliostyle/vivliostyle.js/commit/cfb9e06e5e5ff17f68aab690018d86e94b188a92)), closes [#2818](https://github.com/vivliostyle/vivliostyle.js/issues/2818)
- Keep `::after` at the end of a block with `::first-line` ([#2817](https://github.com/vivliostyle/vivliostyle.js/pull/2817)) ([0697ff1](https://github.com/vivliostyle/vivliostyle.js/commit/0697ff1cb935bbe5e3e26e665efd61bb39d6cc00)), closes [#2485](https://github.com/vivliostyle/vivliostyle.js/issues/2485)
- Share the space equally among empty page-margin boxes ([#2827](https://github.com/vivliostyle/vivliostyle.js/pull/2827)) ([f0323cf](https://github.com/vivliostyle/vivliostyle.js/commit/f0323cf4782438870d7cebe682bfa6f1006ffc96)), closes [#2502](https://github.com/vivliostyle/vivliostyle.js/issues/2502)
- Do not show a broken image icon in generated content ([#2826](https://github.com/vivliostyle/vivliostyle.js/pull/2826)) ([b9dab62](https://github.com/vivliostyle/vivliostyle.js/commit/b9dab62de217641fec07f5f425005350149b1138)), closes [#2664](https://github.com/vivliostyle/vivliostyle.js/issues/2664)
- Support `empty-cells: hide` ([#2825](https://github.com/vivliostyle/vivliostyle.js/pull/2825)) ([219b7c1](https://github.com/vivliostyle/vivliostyle.js/commit/219b7c17c656696ea6c7e2e23ba780a40981c0aa)), closes [#2581](https://github.com/vivliostyle/vivliostyle.js/issues/2581)
- Support `:required`, `:optional` and other form control states in selectors ([#2824](https://github.com/vivliostyle/vivliostyle.js/pull/2824)) ([37989df](https://github.com/vivliostyle/vivliostyle.js/commit/37989dfaaa49f6e917659f52d7a5c143c50a803a)), closes [#2522](https://github.com/vivliostyle/vivliostyle.js/issues/2522)
- Support typed `attr()` in `min()`, `max()` and `clamp()` ([#2823](https://github.com/vivliostyle/vivliostyle.js/pull/2823)) ([5428bc9](https://github.com/vivliostyle/vivliostyle.js/commit/5428bc99638cee3a95d0659694dc9ccc729346a8)), closes [#2489](https://github.com/vivliostyle/vivliostyle.js/issues/2489)
- Support the `valign` attribute in tables and `bgcolor` and `text` on `body` ([#2822](https://github.com/vivliostyle/vivliostyle.js/pull/2822)) ([923fe9d](https://github.com/vivliostyle/vivliostyle.js/commit/923fe9db0b492172b5d74e620ffbc4bed495331a)), closes [#2620](https://github.com/vivliostyle/vivliostyle.js/issues/2620) [#2556](https://github.com/vivliostyle/vivliostyle.js/issues/2556) [#2578](https://github.com/vivliostyle/vivliostyle.js/issues/2578)
- Allow page breaks in boxes with `overflow: hidden`, `auto` or `scroll` ([#2816](https://github.com/vivliostyle/vivliostyle.js/pull/2816)) ([493c9be](https://github.com/vivliostyle/vivliostyle.js/commit/493c9be03a5ea418e74c952004355bd634fb9b6b)), closes [#2746](https://github.com/vivliostyle/vivliostyle.js/issues/2746)
- Fix `::first-letter` after images and in `textarea` ([#2815](https://github.com/vivliostyle/vivliostyle.js/pull/2815)) ([f392266](https://github.com/vivliostyle/vivliostyle.js/commit/f3922666c4eace2beb3b6774abb2a115235a7e8a)), closes [#2513](https://github.com/vivliostyle/vivliostyle.js/issues/2513) [#2547](https://github.com/vivliostyle/vivliostyle.js/issues/2547)
- End `::first-letter` and `::first-line` correctly in table cells ([#2814](https://github.com/vivliostyle/vivliostyle.js/pull/2814)) ([b02430c](https://github.com/vivliostyle/vivliostyle.js/commit/b02430c03cc826c6d3f112e853302f10c61b00a9)), closes [#2548](https://github.com/vivliostyle/vivliostyle.js/issues/2548) [#2507](https://github.com/vivliostyle/vivliostyle.js/issues/2507)
- Apply the `clear` property to `br` elements ([#2813](https://github.com/vivliostyle/vivliostyle.js/pull/2813)) ([5f5a9de](https://github.com/vivliostyle/vivliostyle.js/commit/5f5a9dedd318a990149542243590881e34d08378)), closes [#2447](https://github.com/vivliostyle/vivliostyle.js/issues/2447)
- End `::first-line` after an empty first line ([#2809](https://github.com/vivliostyle/vivliostyle.js/pull/2809)) ([f0cbd13](https://github.com/vivliostyle/vivliostyle.js/commit/f0cbd13fef9134f9ed6e18d4da54d757ed42d332)), closes [#2429](https://github.com/vivliostyle/vivliostyle.js/issues/2429)
- Do not continue clipped content on the next page ([#2808](https://github.com/vivliostyle/vivliostyle.js/pull/2808)) ([715be2e](https://github.com/vivliostyle/vivliostyle.js/commit/715be2e4b22be313db5634c7b037faafa785f903)), closes [#2441](https://github.com/vivliostyle/vivliostyle.js/issues/2441)
- Count down in reversed lists and keep explicit `list-item` resets ([#2794](https://github.com/vivliostyle/vivliostyle.js/pull/2794)) ([951914f](https://github.com/vivliostyle/vivliostyle.js/commit/951914f18b510528836a3b236afd936bdccb7422)), closes [#2468](https://github.com/vivliostyle/vivliostyle.js/issues/2468) [#2526](https://github.com/vivliostyle/vivliostyle.js/issues/2526)
- Fix endless layout of a document listed twice in a publication ([#2811](https://github.com/vivliostyle/vivliostyle.js/pull/2811)) ([e72932f](https://github.com/vivliostyle/vivliostyle.js/commit/e72932f6ad28273eddcb021a1d94842fdd998bf2)), closes [#2455](https://github.com/vivliostyle/vivliostyle.js/issues/2455)
- Use the `quotes` property of pseudo-elements ([#2807](https://github.com/vivliostyle/vivliostyle.js/pull/2807)) ([f7ce505](https://github.com/vivliostyle/vivliostyle.js/commit/f7ce5053b7539fe21942afe0bf97a25a8cd872fa)), closes [#2476](https://github.com/vivliostyle/vivliostyle.js/issues/2476)
- Keep the document visible with `visibility: hidden` in `@page` ([#2806](https://github.com/vivliostyle/vivliostyle.js/pull/2806)) ([fc37046](https://github.com/vivliostyle/vivliostyle.js/commit/fc3704672350ec8f5ee6111b021fad33ebbab9e9)), closes [#2471](https://github.com/vivliostyle/vivliostyle.js/issues/2471)
- Round fractional `calc()` results in integer properties ([#2805](https://github.com/vivliostyle/vivliostyle.js/pull/2805)) ([bd8323b](https://github.com/vivliostyle/vivliostyle.js/commit/bd8323bbfcfc6b022a9397e5e631c7d57517436a)), closes [#2474](https://github.com/vivliostyle/vivliostyle.js/issues/2474)
- Ignore `font-size` and `line-height` of initial letters ([#2803](https://github.com/vivliostyle/vivliostyle.js/pull/2803)) ([a0f1b6d](https://github.com/vivliostyle/vivliostyle.js/commit/a0f1b6d04fc13c197e53e8af43aa31d9776c41fa)), closes [#2451](https://github.com/vivliostyle/vivliostyle.js/issues/2451)
- Keep the lines at page breaks untrimmed by `text-box-trim` ([#2801](https://github.com/vivliostyle/vivliostyle.js/pull/2801)) ([1586f35](https://github.com/vivliostyle/vivliostyle.js/commit/1586f35a08b2ce0fe3215a5d09e40dad9f586983)), closes [#2430](https://github.com/vivliostyle/vivliostyle.js/issues/2430)
- Fix the size of floated tables, flex and grid containers ([#2799](https://github.com/vivliostyle/vivliostyle.js/pull/2799)) ([6e3370b](https://github.com/vivliostyle/vivliostyle.js/commit/6e3370bd4c7beb1bb5897f9863ed74198a466543)), closes [#2584](https://github.com/vivliostyle/vivliostyle.js/issues/2584) [#2588](https://github.com/vivliostyle/vivliostyle.js/issues/2588) [#2646](https://github.com/vivliostyle/vivliostyle.js/issues/2646) [#2648](https://github.com/vivliostyle/vivliostyle.js/issues/2648)
- Fix the error in SVG documents without white space between elements ([#2798](https://github.com/vivliostyle/vivliostyle.js/pull/2798)) ([5e45f32](https://github.com/vivliostyle/vivliostyle.js/commit/5e45f322500e098a0eafb77482dc7c2f816d991c))
- Apply `::first-letter` and `::first-line` inside nested blocks and ruby ([#2797](https://github.com/vivliostyle/vivliostyle.js/pull/2797)) ([1440618](https://github.com/vivliostyle/vivliostyle.js/commit/14406186c819698951663744ec6d58213ed9eaeb)), closes [#2431](https://github.com/vivliostyle/vivliostyle.js/issues/2431) [#2623](https://github.com/vivliostyle/vivliostyle.js/issues/2623) [#2432](https://github.com/vivliostyle/vivliostyle.js/issues/2432) [#2486](https://github.com/vivliostyle/vivliostyle.js/issues/2486) [#2528](https://github.com/vivliostyle/vivliostyle.js/issues/2528) [#2549](https://github.com/vivliostyle/vivliostyle.js/issues/2549)
- Support `column-height` in the `columns` shorthand ([#2796](https://github.com/vivliostyle/vivliostyle.js/pull/2796)) ([b8507a1](https://github.com/vivliostyle/vivliostyle.js/commit/b8507a1d1ebe64dc7e191a9c44cd45e9d975042e)), closes [#2446](https://github.com/vivliostyle/vivliostyle.js/issues/2446)
- Apply the `cellspacing` attribute of tables ([#2795](https://github.com/vivliostyle/vivliostyle.js/pull/2795)) ([7fe4016](https://github.com/vivliostyle/vivliostyle.js/commit/7fe401659381077853c850394ec83b647e4c3791)), closes [#2444](https://github.com/vivliostyle/vivliostyle.js/issues/2444)
- Resolve external URLs in the presentation attributes of SVG ([#2792](https://github.com/vivliostyle/vivliostyle.js/pull/2792)) ([e02353b](https://github.com/vivliostyle/vivliostyle.js/commit/e02353bcd26c74d17956a5c8413ca0173553449c)), closes [#2612](https://github.com/vivliostyle/vivliostyle.js/issues/2612)
- Resolve string URLs in `image-set()` against the style sheet ([#2791](https://github.com/vivliostyle/vivliostyle.js/pull/2791)) ([c6c5a62](https://github.com/vivliostyle/vivliostyle.js/commit/c6c5a62f8a0e402ae442e6cfb82788628cf16b46)), closes [#2602](https://github.com/vivliostyle/vivliostyle.js/issues/2602)
- Fix conditions and media features in media queries ([#2784](https://github.com/vivliostyle/vivliostyle.js/pull/2784)) ([1c2ebe1](https://github.com/vivliostyle/vivliostyle.js/commit/1c2ebe1314bc1033e398dc8d3683077c1bbc3e8f)), closes [#2557](https://github.com/vivliostyle/vivliostyle.js/issues/2557) [#2558](https://github.com/vivliostyle/vivliostyle.js/issues/2558) [#2559](https://github.com/vivliostyle/vivliostyle.js/issues/2559) [#2561](https://github.com/vivliostyle/vivliostyle.js/issues/2561) [#2592](https://github.com/vivliostyle/vivliostyle.js/issues/2592) [#2593](https://github.com/vivliostyle/vivliostyle.js/issues/2593) [#2642](https://github.com/vivliostyle/vivliostyle.js/issues/2642) [#2643](https://github.com/vivliostyle/vivliostyle.js/issues/2643) [#2644](https://github.com/vivliostyle/vivliostyle.js/issues/2644)
- Support images in the `content` property of elements ([#2783](https://github.com/vivliostyle/vivliostyle.js/pull/2783)) ([7c12411](https://github.com/vivliostyle/vivliostyle.js/commit/7c12411ee801603f22c3ee280b2408636b40e09b)), closes [#2470](https://github.com/vivliostyle/vivliostyle.js/issues/2470) [#2603](https://github.com/vivliostyle/vivliostyle.js/issues/2603) [#2663](https://github.com/vivliostyle/vivliostyle.js/issues/2663)
- Reject CSS-wide keywords as counter and other names ([#2790](https://github.com/vivliostyle/vivliostyle.js/pull/2790)) ([709f631](https://github.com/vivliostyle/vivliostyle.js/commit/709f631f3166d4aae5eb065d8d4e936c87939e6f)), closes [#2699](https://github.com/vivliostyle/vivliostyle.js/issues/2699)
- Keep an empty `alt` attribute of images ([#2789](https://github.com/vivliostyle/vivliostyle.js/pull/2789)) ([52a9876](https://github.com/vivliostyle/vivliostyle.js/commit/52a98767af5f26f276f600d99e8a2f8dce305f93)), closes [#2786](https://github.com/vivliostyle/vivliostyle.js/issues/2786)
- Do not end `url()` at an escaped quotation mark ([#2787](https://github.com/vivliostyle/vivliostyle.js/pull/2787)) ([846dc55](https://github.com/vivliostyle/vivliostyle.js/commit/846dc55fc77c8a0add2eedb22cabb85c64ca0754)), closes [#2785](https://github.com/vivliostyle/vivliostyle.js/issues/2785)
- Do not display alternative text in the `content` property ([#2782](https://github.com/vivliostyle/vivliostyle.js/pull/2782)) ([7deb2dd](https://github.com/vivliostyle/vivliostyle.js/commit/7deb2dd0a0b6871f4f66439cf7a86ea0dc2f759a)), closes [#2781](https://github.com/vivliostyle/vivliostyle.js/issues/2781)
- Do not accept numbers such as 2.0 as an integer ([#2777](https://github.com/vivliostyle/vivliostyle.js/pull/2777)) ([f550eca](https://github.com/vivliostyle/vivliostyle.js/commit/f550ecaa18a91b3d5fb8b32879c231c6a3f37d00)), closes [#2625](https://github.com/vivliostyle/vivliostyle.js/issues/2625)
- Support the `:open` pseudo-class ([#2780](https://github.com/vivliostyle/vivliostyle.js/pull/2780)) ([01f899a](https://github.com/vivliostyle/vivliostyle.js/commit/01f899a60353e0f0336c51faccf26ad38d0edbf9)), closes [#2505](https://github.com/vivliostyle/vivliostyle.js/issues/2505)
- Fill the line with `leader()` in `::before` of a block ([#2779](https://github.com/vivliostyle/vivliostyle.js/pull/2779)) ([6f8bdd8](https://github.com/vivliostyle/vivliostyle.js/commit/6f8bdd809146630dba0771d22e84f206cce447f2)), closes [#2691](https://github.com/vivliostyle/vivliostyle.js/issues/2691)
- Resolve `em` units in `@page` against the font size of the page context ([#2776](https://github.com/vivliostyle/vivliostyle.js/pull/2776)) ([15bf630](https://github.com/vivliostyle/vivliostyle.js/commit/15bf630e98de9d2949f20775fe6b459f19ae7ced)), closes [#2689](https://github.com/vivliostyle/vivliostyle.js/issues/2689)
- Resolve relative URLs in `iframe` `srcdoc` against the source document ([#2775](https://github.com/vivliostyle/vivliostyle.js/pull/2775)) ([8356e2d](https://github.com/vivliostyle/vivliostyle.js/commit/8356e2d77e60b0baf9a87ae1d8ff1c753c3e538d)), closes [#2686](https://github.com/vivliostyle/vivliostyle.js/issues/2686)
- Accept shorthand values that only the browser knows ([#2774](https://github.com/vivliostyle/vivliostyle.js/pull/2774)) ([2879698](https://github.com/vivliostyle/vivliostyle.js/commit/2879698c940bce5dc46782d1253b7730cb95ba38)), closes [#2773](https://github.com/vivliostyle/vivliostyle.js/issues/2773) [#2740](https://github.com/vivliostyle/vivliostyle.js/issues/2740)
- Apply `letter-spacing`, `word-spacing` and font features on `::marker` ([#2772](https://github.com/vivliostyle/vivliostyle.js/pull/2772)) ([00322fd](https://github.com/vivliostyle/vivliostyle.js/commit/00322fd20957374818f438b5deb9852fac901e55)), closes [#2666](https://github.com/vivliostyle/vivliostyle.js/issues/2666) [#2508](https://github.com/vivliostyle/vivliostyle.js/issues/2508)
- Accept a `border-image` shorthand with an outset and no width ([#2771](https://github.com/vivliostyle/vivliostyle.js/pull/2771)) ([31feeed](https://github.com/vivliostyle/vivliostyle.js/commit/31feeeda3d4144e6356b7cbec86e14b4d29c5558)), closes [#2673](https://github.com/vivliostyle/vivliostyle.js/issues/2673)
- Fix relative lengths, `calc()` and ranges in media queries ([#2768](https://github.com/vivliostyle/vivliostyle.js/pull/2768)) ([0f130c2](https://github.com/vivliostyle/vivliostyle.js/commit/0f130c25b99fc9a16b3a4fc4eb235ddb2dcb3747)), closes [#2669](https://github.com/vivliostyle/vivliostyle.js/issues/2669) [#2488](https://github.com/vivliostyle/vivliostyle.js/issues/2488) [#2591](https://github.com/vivliostyle/vivliostyle.js/issues/2591)
- Display `progress` and `meter` elements with `appearance: none` ([#2770](https://github.com/vivliostyle/vivliostyle.js/pull/2770)) ([928e7a7](https://github.com/vivliostyle/vivliostyle.js/commit/928e7a78a34c76beb992341c12478f5d467126bd)), closes [#2675](https://github.com/vivliostyle/vivliostyle.js/issues/2675)
- Compare values of `lang`, `type` and other HTML attributes case-insensitively ([#2769](https://github.com/vivliostyle/vivliostyle.js/pull/2769)) ([34a4f2f](https://github.com/vivliostyle/vivliostyle.js/commit/34a4f2f0e80d93804916f1caab1b537ad0e52a4a)), closes [#2654](https://github.com/vivliostyle/vivliostyle.js/issues/2654)
- Fix `space`, `round` and box keywords in the `background` shorthand ([#2767](https://github.com/vivliostyle/vivliostyle.js/pull/2767)) ([2904f69](https://github.com/vivliostyle/vivliostyle.js/commit/2904f69d15d367b6df7e06c0291b9c9e7de488ed)), closes [#2655](https://github.com/vivliostyle/vivliostyle.js/issues/2655) [#2636](https://github.com/vivliostyle/vivliostyle.js/issues/2636) [#2610](https://github.com/vivliostyle/vivliostyle.js/issues/2610)
- Fix `details` and `summary` elements ([#2765](https://github.com/vivliostyle/vivliostyle.js/pull/2765)) ([7a1ce04](https://github.com/vivliostyle/vivliostyle.js/commit/7a1ce04c63ee8a86d751e167bceb93a26e2da90b)), closes [#2682](https://github.com/vivliostyle/vivliostyle.js/issues/2682) [#2764](https://github.com/vivliostyle/vivliostyle.js/issues/2764)
- Fix `::first-letter` after punctuation in another inline element ([#2762](https://github.com/vivliostyle/vivliostyle.js/pull/2762)) ([b59f3a1](https://github.com/vivliostyle/vivliostyle.js/commit/b59f3a1655b1ab775fd62fc05d0f9eeb42861115)), closes [#2698](https://github.com/vivliostyle/vivliostyle.js/issues/2698) [#1578](https://github.com/vivliostyle/vivliostyle.js/issues/1578)
- Hide `title`, `datalist`, closed `dialog` and `popover` elements ([#2763](https://github.com/vivliostyle/vivliostyle.js/pull/2763)) ([b3a71e7](https://github.com/vivliostyle/vivliostyle.js/commit/b3a71e774d099b71c93cee36060e35d6f0ad2097)), closes [#2681](https://github.com/vivliostyle/vivliostyle.js/issues/2681)
- Fix missing markers with an invalid `list-style-image` function ([#2761](https://github.com/vivliostyle/vivliostyle.js/pull/2761)) ([9d12f55](https://github.com/vivliostyle/vivliostyle.js/commit/9d12f5511ed490bad20fc4c831675466f79368c9))
- Fix `list-style-image` without a natural size ([#2760](https://github.com/vivliostyle/vivliostyle.js/pull/2760)) ([c0ae393](https://github.com/vivliostyle/vivliostyle.js/commit/c0ae393c3ee20de75270e2e4ef69e4575b9bae2f)), closes [#2696](https://github.com/vivliostyle/vivliostyle.js/issues/2696) [#2697](https://github.com/vivliostyle/vivliostyle.js/issues/2697)
- Fix position and size of floats that do not fit in the page ([#2759](https://github.com/vivliostyle/vivliostyle.js/pull/2759)) ([472d544](https://github.com/vivliostyle/vivliostyle.js/commit/472d54421aebd44a772bb55c7c290e8466dad9c9)), closes [#2727](https://github.com/vivliostyle/vivliostyle.js/issues/2727) [#2757](https://github.com/vivliostyle/vivliostyle.js/issues/2757) [#2758](https://github.com/vivliostyle/vivliostyle.js/issues/2758)
- Fix line after a float as tall as its lines being narrowed in a block formatting context ([#2756](https://github.com/vivliostyle/vivliostyle.js/pull/2756)) ([d818f95](https://github.com/vivliostyle/vivliostyle.js/commit/d818f95e8036e6d06c3903e0425f0bb0c5b1ad67)), closes [#2723](https://github.com/vivliostyle/vivliostyle.js/issues/2723)
- Fix lines lost in a box with a specified height in a table cell ([#2755](https://github.com/vivliostyle/vivliostyle.js/pull/2755)) ([97ea81e](https://github.com/vivliostyle/vivliostyle.js/commit/97ea81e16f8c6f6d50e520a89e85a8048fdc9e45)), closes [#2708](https://github.com/vivliostyle/vivliostyle.js/issues/2708)
- Fix content lost after a block-start margin larger than the page ([#2754](https://github.com/vivliostyle/vivliostyle.js/pull/2754)) ([0ccdcd8](https://github.com/vivliostyle/vivliostyle.js/commit/0ccdcd8b99ab871e73adf966bcaf9f838eb1e98b)), closes [#2688](https://github.com/vivliostyle/vivliostyle.js/issues/2688)
- Keep SVG definitions in elements with `display: none` ([#2753](https://github.com/vivliostyle/vivliostyle.js/pull/2753)) ([bceae68](https://github.com/vivliostyle/vivliostyle.js/commit/bceae68397e49899ad7f443c1ec3609bf90b85ef)), closes [#2640](https://github.com/vivliostyle/vivliostyle.js/issues/2640)
- Fix declarations lost after an empty or malformed declaration ([#2752](https://github.com/vivliostyle/vivliostyle.js/pull/2752)) ([5ac51d8](https://github.com/vivliostyle/vivliostyle.js/commit/5ac51d898fa4ffc9fe3b2611bac35ed48cf04fc3)), closes [#2653](https://github.com/vivliostyle/vivliostyle.js/issues/2653) [#2496](https://github.com/vivliostyle/vivliostyle.js/issues/2496) [#2532](https://github.com/vivliostyle/vivliostyle.js/issues/2532)
- Fix lost kerning in elements with `display: contents` ([#2751](https://github.com/vivliostyle/vivliostyle.js/pull/2751)) ([08c69d8](https://github.com/vivliostyle/vivliostyle.js/commit/08c69d8a3294583f519453cfb44c4c6e5b85db26)), closes [#2608](https://github.com/vivliostyle/vivliostyle.js/issues/2608)
- Fix a line divided at a float that does not fit on the page ([#2750](https://github.com/vivliostyle/vivliostyle.js/pull/2750)) ([da9cfe6](https://github.com/vivliostyle/vivliostyle.js/commit/da9cfe66bffa2c69fcddf4f55cbd5f8e4e74aced)), closes [#2743](https://github.com/vivliostyle/vivliostyle.js/issues/2743)
- Fix `overflow` on the `html` and `body` elements clipping the content ([#2745](https://github.com/vivliostyle/vivliostyle.js/pull/2745)) ([94f7ad5](https://github.com/vivliostyle/vivliostyle.js/commit/94f7ad537848599e843df4b7a3c64d9a9d249499)), closes [#2633](https://github.com/vivliostyle/vivliostyle.js/issues/2633)
- Support `min()`, `max()` and `clamp()` in shorthands and page margins ([#2739](https://github.com/vivliostyle/vivliostyle.js/pull/2739)) ([839e0fd](https://github.com/vivliostyle/vivliostyle.js/commit/839e0fdd56652f89050695694b3fc17d6f2084ed)), closes [#2736](https://github.com/vivliostyle/vivliostyle.js/issues/2736) [#2738](https://github.com/vivliostyle/vivliostyle.js/issues/2738)
- Fix endless layout with a footnote larger than the page ([#2737](https://github.com/vivliostyle/vivliostyle.js/pull/2737)) ([b5b99b4](https://github.com/vivliostyle/vivliostyle.js/commit/b5b99b4b12c7845b5e931ac9cfdd311ebc5d6191)), closes [#2735](https://github.com/vivliostyle/vivliostyle.js/issues/2735)
- Wrap blocks with an orthogonal writing mode within the page ([#2734](https://github.com/vivliostyle/vivliostyle.js/pull/2734)) ([53b49e0](https://github.com/vivliostyle/vivliostyle.js/commit/53b49e036ec2069c05094826cb6667a4dd49cf35)), closes [#2647](https://github.com/vivliostyle/vivliostyle.js/issues/2647) [#2550](https://github.com/vivliostyle/vivliostyle.js/issues/2550)
- Fix floats placed directly in tables ([#2733](https://github.com/vivliostyle/vivliostyle.js/pull/2733)) ([195d0b3](https://github.com/vivliostyle/vivliostyle.js/commit/195d0b35d0fa65a72d323661c2467609992ba5c1)), closes [#2695](https://github.com/vivliostyle/vivliostyle.js/issues/2695) [#2542](https://github.com/vivliostyle/vivliostyle.js/issues/2542)
- Fix `clear` applied to boxes that it does not apply to ([#2732](https://github.com/vivliostyle/vivliostyle.js/pull/2732)) ([956dd4b](https://github.com/vivliostyle/vivliostyle.js/commit/956dd4bf89cdc814805edc794d0481ef7aee9ff4)), closes [#2543](https://github.com/vivliostyle/vivliostyle.js/issues/2543) [#2621](https://github.com/vivliostyle/vivliostyle.js/issues/2621)
- Fix floats moved to the next line because of a space before them ([#2731](https://github.com/vivliostyle/vivliostyle.js/pull/2731)) ([ae8a82b](https://github.com/vivliostyle/vivliostyle.js/commit/ae8a82bf59d6850fd2111c38c259f32e943324d1)), closes [#2693](https://github.com/vivliostyle/vivliostyle.js/issues/2693)
- Fix completion delayed by embedded documents moved to the next page ([#2729](https://github.com/vivliostyle/vivliostyle.js/pull/2729)) ([bd70e92](https://github.com/vivliostyle/vivliostyle.js/commit/bd70e92474dfdb1cc1086dd88b938138b251e05d)), closes [#2725](https://github.com/vivliostyle/vivliostyle.js/issues/2725)
- Fix size of images in `object` and `embed` elements ([#2728](https://github.com/vivliostyle/vivliostyle.js/pull/2728)) ([94a3576](https://github.com/vivliostyle/vivliostyle.js/commit/94a35762e76a1e6f23c9d49c6ad0c9c41e554169)), closes [#2712](https://github.com/vivliostyle/vivliostyle.js/issues/2712)
- Fix floats placed over an earlier float covered by a later one ([#2724](https://github.com/vivliostyle/vivliostyle.js/pull/2724)) ([1d44e4a](https://github.com/vivliostyle/vivliostyle.js/commit/1d44e4a1553df7f249781a188f4d3cc6c3492b4c)), closes [#2657](https://github.com/vivliostyle/vivliostyle.js/issues/2657)
- Fix wrapping of content between and beside floats ([#2722](https://github.com/vivliostyle/vivliostyle.js/pull/2722)) ([b90c5bb](https://github.com/vivliostyle/vivliostyle.js/commit/b90c5bbbdd0238f7f6a3459838316261a13d9059)), closes [#1290](https://github.com/vivliostyle/vivliostyle.js/issues/1290) [#2656](https://github.com/vivliostyle/vivliostyle.js/issues/2656) [#2720](https://github.com/vivliostyle/vivliostyle.js/issues/2720)
- Fix position of a float below a float that is exactly as tall as its lines ([#2721](https://github.com/vivliostyle/vivliostyle.js/pull/2721)) ([c9fe96a](https://github.com/vivliostyle/vivliostyle.js/commit/c9fe96ac6171619983fba2ea688bd9cba71635e0)), closes [#2719](https://github.com/vivliostyle/vivliostyle.js/issues/2719)
- Fix static position of absolutely positioned inline elements ([#2718](https://github.com/vivliostyle/vivliostyle.js/pull/2718)) ([fa3296f](https://github.com/vivliostyle/vivliostyle.js/commit/fa3296f20d666e2b46be91312cdcf62c7df51a60)), closes [#2534](https://github.com/vivliostyle/vivliostyle.js/issues/2534) [#2541](https://github.com/vivliostyle/vivliostyle.js/issues/2541) [#2572](https://github.com/vivliostyle/vivliostyle.js/issues/2572)
- Fix percentage heights in floats and offsets of relative floats ([#2715](https://github.com/vivliostyle/vivliostyle.js/pull/2715)) ([e5ef75f](https://github.com/vivliostyle/vivliostyle.js/commit/e5ef75fc9da5bb0e9467484c2c78507c452f9a0a)), closes [#2713](https://github.com/vivliostyle/vivliostyle.js/issues/2713) [#2613](https://github.com/vivliostyle/vivliostyle.js/issues/2613)
- Fix floated images with percentage size attributes disappearing ([#2711](https://github.com/vivliostyle/vivliostyle.js/pull/2711)) ([f8f8b31](https://github.com/vivliostyle/vivliostyle.js/commit/f8f8b319c8f5446172f0d4ec26f720632d3c7d8b)), closes [#2694](https://github.com/vivliostyle/vivliostyle.js/issues/2694)
- Fix lines before floats shortened in WebKit ([#2710](https://github.com/vivliostyle/vivliostyle.js/pull/2710)) ([ce27793](https://github.com/vivliostyle/vivliostyle.js/commit/ce27793d452f413545c345cffd955a9964a6afb6)), closes [#2705](https://github.com/vivliostyle/vivliostyle.js/issues/2705)
- Fix content lost at the end of a box with a specified height ([#2709](https://github.com/vivliostyle/vivliostyle.js/pull/2709)) ([1d129eb](https://github.com/vivliostyle/vivliostyle.js/commit/1d129ebc74eff52dbadf9e78548acd4216b6df0e)), closes [#2703](https://github.com/vivliostyle/vivliostyle.js/issues/2703)
- Avoid page breaks where the page name continues ([#2707](https://github.com/vivliostyle/vivliostyle.js/pull/2707)) ([1f438be](https://github.com/vivliostyle/vivliostyle.js/commit/1f438bec84c7116bdfd4a2695b7adef45dd44027)), closes [#2684](https://github.com/vivliostyle/vivliostyle.js/issues/2684) [#2472](https://github.com/vivliostyle/vivliostyle.js/issues/2472) [#2498](https://github.com/vivliostyle/vivliostyle.js/issues/2498) [#2501](https://github.com/vivliostyle/vivliostyle.js/issues/2501)
- Resolve percentage heights in table cells ([#2706](https://github.com/vivliostyle/vivliostyle.js/pull/2706)) ([91d0bc7](https://github.com/vivliostyle/vivliostyle.js/commit/91d0bc7422093e967ba06ee29ba9fa18a98de43f)), closes [#2453](https://github.com/vivliostyle/vivliostyle.js/issues/2453)
- Fix margins around blocks with clearance ([#2704](https://github.com/vivliostyle/vivliostyle.js/pull/2704)) ([9ff3fcc](https://github.com/vivliostyle/vivliostyle.js/commit/9ff3fcc99d799f33a49c193cc38e53bbf71d4ad5)), closes [#2618](https://github.com/vivliostyle/vivliostyle.js/issues/2618)
- Fix percentage and minimum heights of boxes broken between pages ([#2702](https://github.com/vivliostyle/vivliostyle.js/pull/2702)) ([6359d51](https://github.com/vivliostyle/vivliostyle.js/commit/6359d513a1d6cc694809f8059be0879538037d54)), closes [#2687](https://github.com/vivliostyle/vivliostyle.js/issues/2687)
- Keep the margins of the root element apart from its children's ([#2700](https://github.com/vivliostyle/vivliostyle.js/pull/2700)) ([1f8a6b8](https://github.com/vivliostyle/vivliostyle.js/commit/1f8a6b8c9e62e6fcd3a00b2a69bc05890dc0fc94)), closes [#2616](https://github.com/vivliostyle/vivliostyle.js/issues/2616)
- Fix content with `clear` lost after a float at the end of the page ([#2692](https://github.com/vivliostyle/vivliostyle.js/pull/2692)) ([f3005db](https://github.com/vivliostyle/vivliostyle.js/commit/f3005db939b06f174020ac8f01295992f4f58e6c))
- Continue floats taller than the page on the next page ([#2587](https://github.com/vivliostyle/vivliostyle.js/pull/2587)) ([1c1dffe](https://github.com/vivliostyle/vivliostyle.js/commit/1c1dffe12892d44f92a022c296e76c178f264a04)), closes [#2500](https://github.com/vivliostyle/vivliostyle.js/issues/2500)
- Fix floats lost or moved too early at the end of the page ([#2586](https://github.com/vivliostyle/vivliostyle.js/pull/2586)) ([6be78c4](https://github.com/vivliostyle/vivliostyle.js/commit/6be78c40c0554403dab539462b0b579baeca9aa3)), closes [#2506](https://github.com/vivliostyle/vivliostyle.js/issues/2506)
- Fix table cell content lost after content taller than the page ([#2585](https://github.com/vivliostyle/vivliostyle.js/pull/2585)) ([a244f93](https://github.com/vivliostyle/vivliostyle.js/commit/a244f932bcfecf90bd63ac1c6b1c6ed8c8bae8d3))
- Transform only clashing ids, without adding anchor elements ([#2524](https://github.com/vivliostyle/vivliostyle.js/pull/2524)) ([fbe4706](https://github.com/vivliostyle/vivliostyle.js/commit/fbe4706c67feea2c397aa74a372d24863949e8c3))
- Fix references to elements in inline SVG ([#2483](https://github.com/vivliostyle/vivliostyle.js/pull/2483)) ([389b0f1](https://github.com/vivliostyle/vivliostyle.js/commit/389b0f1eb95966f80684ffd86897e0b72c505ec6)), closes [#2445](https://github.com/vivliostyle/vivliostyle.js/issues/2445)
- Divide ruby annotations among lines with their bases in Chromium ([#2482](https://github.com/vivliostyle/vivliostyle.js/pull/2482)) ([6bf6980](https://github.com/vivliostyle/vivliostyle.js/commit/6bf69807833073411317067b12df125de8006446)), closes [#2440](https://github.com/vivliostyle/vivliostyle.js/issues/2440)
- Apply `page-break-*` properties in `style` attributes ([#2481](https://github.com/vivliostyle/vivliostyle.js/pull/2481)) ([040b7c5](https://github.com/vivliostyle/vivliostyle.js/commit/040b7c588cd4710d6b8ecf6eb9f9e54f37721a02)), closes [#2475](https://github.com/vivliostyle/vivliostyle.js/issues/2475)
- Correct names, invalid rules, chained extends and Chinese styles in `@counter-style` ([#2458](https://github.com/vivliostyle/vivliostyle.js/pull/2458)) ([bd7c209](https://github.com/vivliostyle/vivliostyle.js/commit/bd7c209a94cfd57ad7c02ae06806531796e2b53f)), closes [#2436](https://github.com/vivliostyle/vivliostyle.js/issues/2436) [#2437](https://github.com/vivliostyle/vivliostyle.js/issues/2437) [#2438](https://github.com/vivliostyle/vivliostyle.js/issues/2438) [#2443](https://github.com/vivliostyle/vivliostyle.js/issues/2443) [#2448](https://github.com/vivliostyle/vivliostyle.js/issues/2448)
- Correct repeated names in `counter-set` and counters with `display: contents` ([#2457](https://github.com/vivliostyle/vivliostyle.js/pull/2457)) ([988c14c](https://github.com/vivliostyle/vivliostyle.js/commit/988c14c4e46ef7ee1deee682906676f7cff622f0)), closes [#2426](https://github.com/vivliostyle/vivliostyle.js/issues/2426) [#2427](https://github.com/vivliostyle/vivliostyle.js/issues/2427)
- Apply counter changes on the root element before those of `@page` ([#2456](https://github.com/vivliostyle/vivliostyle.js/pull/2456)) ([be407b9](https://github.com/vivliostyle/vivliostyle.js/commit/be407b9d2c46e02b4504a7c74b8d888ba6c16644)), closes [#2425](https://github.com/vivliostyle/vivliostyle.js/issues/2425)
- Prevent text loss and duplication when a page starting mid-text is laid out again ([#2439](https://github.com/vivliostyle/vivliostyle.js/pull/2439)) ([63491bb](https://github.com/vivliostyle/vivliostyle.js/commit/63491bb1f69bdfd738e03533745a36c44ff9fd13))
- Apply `::first-letter` after leading whitespace across comments and inline elements ([#2424](https://github.com/vivliostyle/vivliostyle.js/pull/2424)) ([6e418d0](https://github.com/vivliostyle/vivliostyle.js/commit/6e418d0334d4c8521992a5578025a5b8228eabcf))
- Continue counters changed by elements across pages and documents ([#2422](https://github.com/vivliostyle/vivliostyle.js/pull/2422)) ([0d6c27b](https://github.com/vivliostyle/vivliostyle.js/commit/0d6c27bfee4ff27c44b93e19e4b36aed54a15ef5)), closes [#2419](https://github.com/vivliostyle/vivliostyle.js/issues/2419)
- Keep valid line break checkpoints after footnote retries ([#2421](https://github.com/vivliostyle/vivliostyle.js/pull/2421)) ([d30091a](https://github.com/vivliostyle/vivliostyle.js/commit/d30091af2ea4def2ab776173d9092c5a7b51d754)), closes [#2418](https://github.com/vivliostyle/vivliostyle.js/issues/2418)
- Treat multi-keyword `display` values with `flow-root` as establishing a BFC ([#2416](https://github.com/vivliostyle/vivliostyle.js/pull/2416)) ([01ff796](https://github.com/vivliostyle/vivliostyle.js/commit/01ff7969394dd73059cf54845259741b6872b9c1))
- Update the `::first-letter` text to the current CSS Pseudo-Elements Level 4 ([#2412](https://github.com/vivliostyle/vivliostyle.js/pull/2412)) ([d47e0c8](https://github.com/vivliostyle/vivliostyle.js/commit/d47e0c8dac8e140e64ed7a6b569ec539eb00d29b))
- Hide the list marker for `::marker { content: none }` ([#2415](https://github.com/vivliostyle/vivliostyle.js/pull/2415)) ([20554e0](https://github.com/vivliostyle/vivliostyle.js/commit/20554e084483163c052a7c9efc1afae3395f1cb9))
- Apply `font-variant` on `::marker` to the native marker ([#2414](https://github.com/vivliostyle/vivliostyle.js/pull/2414)) ([c69544f](https://github.com/vivliostyle/vivliostyle.js/commit/c69544f535e195be6306a6ea68086a2eb1eabbc3))
- Support `::before::marker` ([#2413](https://github.com/vivliostyle/vivliostyle.js/pull/2413)) ([3b3c4b5](https://github.com/vivliostyle/vivliostyle.js/commit/3b3c4b5bd3619e413b4be52bef68e0a0d2493c5b))
- Remove block-end border and padding of a box fragment before a forced break ([#2409](https://github.com/vivliostyle/vivliostyle.js/pull/2409)) ([c3613b1](https://github.com/vivliostyle/vivliostyle.js/commit/c3613b1c1a9c550d016c2bc1b0e484052656803c)), closes [#2392](https://github.com/vivliostyle/vivliostyle.js/issues/2392)
- Stop the pagination with an error when the layout loops endlessly ([#2407](https://github.com/vivliostyle/vivliostyle.js/pull/2407)) ([13fa7b6](https://github.com/vivliostyle/vivliostyle.js/commit/13fa7b65310d7635065cc66dbf9c5e5da454b4bc))
- Fix pagination hang when breaking at a pseudo-element with `display: table` ([#2406](https://github.com/vivliostyle/vivliostyle.js/pull/2406)) ([78a0c91](https://github.com/vivliostyle/vivliostyle.js/commit/78a0c91bea1bdf59f4977b3fe52eb892de5ddeff)), closes [#2405](https://github.com/vivliostyle/vivliostyle.js/issues/2405)

### Performance Improvements

- Speed up long tables and tables with footnotes ([#3049](https://github.com/vivliostyle/vivliostyle.js/pull/3049)) ([a1bf067](https://github.com/vivliostyle/vivliostyle.js/commit/a1bf067c5abae71786c31e7799c070ebcf56d88b)), closes [#3048](https://github.com/vivliostyle/vivliostyle.js/issues/3048)
- Lay out pages with references again only once ([#3047](https://github.com/vivliostyle/vivliostyle.js/pull/3047)) ([c4cfba2](https://github.com/vivliostyle/vivliostyle.js/commit/c4cfba2c63881f6d57d30eadf0d6a760afb2bac6)), closes [#1652](https://github.com/vivliostyle/vivliostyle.js/issues/1652)

## [2.47.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.47.1...v2.47.2) (2026-12-05)

### Bug Fixes

- Carry a page counter reset on the last page of a document over to the next document ([#2386](https://github.com/vivliostyle/vivliostyle.js/pull/2386)) ([2156ea8](https://github.com/vivliostyle/vivliostyle.js/commit/2156ea893f66fa31d3c0becc0e23856ec82df67f)), fixes [#2385](https://github.com/vivliostyle/vivliostyle.js/issues/2385).

## [2.47.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.47.0...v2.47.1) (2026-12-04)

### Bug Fixes

- Find the break in a table moved as a whole to the next column in Firefox ([#2384](https://github.com/vivliostyle/vivliostyle.js/pull/2384)) ([607d01b](https://github.com/vivliostyle/vivliostyle.js/commit/607d01b16c98612bfbc78b4fb41fbc98d39eb75b))
- Preserve line constraints in nested columns on Firefox and WebKit ([#2383](https://github.com/vivliostyle/vivliostyle.js/pull/2383)) ([0a6af03](https://github.com/vivliostyle/vivliostyle.js/commit/0a6af03e2c1a0d8c11c54751d325aa05d32e3dea))
- Take the entry value for running values on a page with only deferred page floats and footnotes ([#2382](https://github.com/vivliostyle/vivliostyle.js/pull/2382)) ([2ed6e79](https://github.com/vivliostyle/vivliostyle.js/commit/2ed6e792825efad20e2b30383400f4c4c6a52996)), closes [#2375](https://github.com/vivliostyle/vivliostyle.js/issues/2375)
- Do not lay out pages of spine items that are to be laid out again for references ([#2373](https://github.com/vivliostyle/vivliostyle.js/pull/2373)) ([5be56b2](https://github.com/vivliostyle/vivliostyle.js/commit/5be56b2da4e8dbc07892bc8dfa1c975dd5f63068)), closes [#2371](https://github.com/vivliostyle/vivliostyle.js/issues/2371)
- Go to the next spine item when "next" finds no more pages in the current one ([#2372](https://github.com/vivliostyle/vivliostyle.js/pull/2372)) ([dc715b5](https://github.com/vivliostyle/vivliostyle.js/commit/dc715b519ac89d72309deb202b514b5f0cb2b365)), closes [#2370](https://github.com/vivliostyle/vivliostyle.js/issues/2370)
- Keep the rest of a table cell split between columns when the page breaks after the table ([#2369](https://github.com/vivliostyle/vivliostyle.js/pull/2369)) ([162d8b6](https://github.com/vivliostyle/vivliostyle.js/commit/162d8b63db23feb537719815b5ba86e0d21d80e4)), closes [#2368](https://github.com/vivliostyle/vivliostyle.js/issues/2368)
- Keep the repeated table header in the view in a multi-column element ([#2367](https://github.com/vivliostyle/vivliostyle.js/pull/2367)) ([db80de6](https://github.com/vivliostyle/vivliostyle.js/commit/db80de6eb675b846aca48e24b94faecae70363ac)), closes [#2362](https://github.com/vivliostyle/vivliostyle.js/issues/2362)
- Keep the rest of a table row with a nested table split in a multi-column element ([#2366](https://github.com/vivliostyle/vivliostyle.js/pull/2366)) ([bbd67d6](https://github.com/vivliostyle/vivliostyle.js/commit/bbd67d6f6ef1cdebc7bd54767ef6874436679eae)), closes [#2365](https://github.com/vivliostyle/vivliostyle.js/issues/2365)
- Display table headers and footers in a multi-column element as row groups ([#2364](https://github.com/vivliostyle/vivliostyle.js/pull/2364)) ([de7f9ee](https://github.com/vivliostyle/vivliostyle.js/commit/de7f9ee39c3bd38d0eb65a8087acfaeb35687832))
- Hold a `target-counter()` target after a forced break when no layout is consistent ([#2363](https://github.com/vivliostyle/vivliostyle.js/pull/2363)) ([1b959c1](https://github.com/vivliostyle/vivliostyle.js/commit/1b959c1422ddcec592581d2eb160bfe1ce844b73)), closes [#2361](https://github.com/vivliostyle/vivliostyle.js/issues/2361)
- Break a multi-column element after a continued table with a repeated header where it fits ([#2360](https://github.com/vivliostyle/vivliostyle.js/pull/2360)) ([0b29ce1](https://github.com/vivliostyle/vivliostyle.js/commit/0b29ce1685a871f37f4146ef0de57b5ef547f77d)), closes [#2356](https://github.com/vivliostyle/vivliostyle.js/issues/2356)
- Resolve the references to any target moved to a page laid out again ([#2359](https://github.com/vivliostyle/vivliostyle.js/pull/2359)) ([b52ed31](https://github.com/vivliostyle/vivliostyle.js/commit/b52ed3153c451cf43712ae9553deb701a8431fe6))
- Resolve the references to a target again when it is held ([#2358](https://github.com/vivliostyle/vivliostyle.js/pull/2358)) ([e0efa5f](https://github.com/vivliostyle/vivliostyle.js/commit/e0efa5f17d2368eb61b8b7571ba8442fc252428c)), closes [#2355](https://github.com/vivliostyle/vivliostyle.js/issues/2355)
- Lay out the next page again when a split table row is broken at another position ([#2357](https://github.com/vivliostyle/vivliostyle.js/pull/2357)) ([91ccad2](https://github.com/vivliostyle/vivliostyle.js/commit/91ccad2d9685d23de1df27c49af44a29a664ede7)), closes [#2354](https://github.com/vivliostyle/vivliostyle.js/issues/2354)
- Do not shift the targets of later spine items laid out again for the other side ([#2353](https://github.com/vivliostyle/vivliostyle.js/pull/2353)) ([4a86be4](https://github.com/vivliostyle/vivliostyle.js/commit/4a86be43b51438323cc954b72b274b1fa6e22dd0)), closes [#2352](https://github.com/vivliostyle/vivliostyle.js/issues/2352)
- Keep footnote calls with their lines during pagination ([#2351](https://github.com/vivliostyle/vivliostyle.js/pull/2351)) ([0f1ce64](https://github.com/vivliostyle/vivliostyle.js/commit/0f1ce645fcf3c7ba6a41031d2417e1f5afc1cc0a)), closes [#2318](https://github.com/vivliostyle/vivliostyle.js/issues/2318)
- Lay out the next page again when a split table gets other column widths ([#2348](https://github.com/vivliostyle/vivliostyle.js/pull/2348)) ([06a6fda](https://github.com/vivliostyle/vivliostyle.js/commit/06a6fdae1c99d138c68eb23203baca5481732700)), closes [#2346](https://github.com/vivliostyle/vivliostyle.js/issues/2346)
- Take the root font size for a footnote area laid out before the root element on the page ([#2350](https://github.com/vivliostyle/vivliostyle.js/pull/2350)) ([9fedf8d](https://github.com/vivliostyle/vivliostyle.js/commit/9fedf8d57ae084784d39374ed18b682fbd23da28)), closes [#2349](https://github.com/vivliostyle/vivliostyle.js/issues/2349)
- Evaluate `target-counter()` again when a page is laid out again for a forbidden page float ([#2347](https://github.com/vivliostyle/vivliostyle.js/pull/2347)) ([1f62f50](https://github.com/vivliostyle/vivliostyle.js/commit/1f62f5012d6cf1d780b7dccafa5d1ca64ad0b530)), closes [#2345](https://github.com/vivliostyle/vivliostyle.js/issues/2345)
- Size margin boxes with running elements by the resolved target values ([#2344](https://github.com/vivliostyle/vivliostyle.js/pull/2344)) ([9c55732](https://github.com/vivliostyle/vivliostyle.js/commit/9c55732abf7093bbdd63fd5dd0194dd0a1f269ea)), closes [#2341](https://github.com/vivliostyle/vivliostyle.js/issues/2341), [#2342](https://github.com/vivliostyle/vivliostyle.js/issues/2342)
- Fix `target-counter()` of an element counter in a running element ([#2343](https://github.com/vivliostyle/vivliostyle.js/pull/2343)) ([04fe32e](https://github.com/vivliostyle/vivliostyle.js/commit/04fe32ec7aa35f3c0a26977e5bf63f1e237d9b4f)), closes [#2341](https://github.com/vivliostyle/vivliostyle.js/issues/2341)
- Fix columns ending early when a paragraph in a multi-column element breaks at a page break ([#2340](https://github.com/vivliostyle/vivliostyle.js/pull/2340)) ([59d0cfd](https://github.com/vivliostyle/vivliostyle.js/commit/59d0cfd666fdf6e979256ac55d0439246832786f)), closes [#2331](https://github.com/vivliostyle/vivliostyle.js/issues/2331)
- Fix page floats lost or shown twice after pages are laid out again for references ([#2339](https://github.com/vivliostyle/vivliostyle.js/pull/2339)) ([5af37d3](https://github.com/vivliostyle/vivliostyle.js/commit/5af37d3560771d557b63e340cc27fc51a78dbb82)), closes [#2326](https://github.com/vivliostyle/vivliostyle.js/issues/2326), [#2330](https://github.com/vivliostyle/vivliostyle.js/issues/2330), [#2332](https://github.com/vivliostyle/vivliostyle.js/issues/2332)
- Fix a table row split between columns losing its last lines when the table has a header ([#2338](https://github.com/vivliostyle/vivliostyle.js/pull/2338)) ([574b3d1](https://github.com/vivliostyle/vivliostyle.js/commit/574b3d12324a722c680ce2815a3c908e01856f10)), closes [#2325](https://github.com/vivliostyle/vivliostyle.js/issues/2325)
- Fix a page float lost when its anchor is pushed past a full page ([#2337](https://github.com/vivliostyle/vivliostyle.js/pull/2337)) ([e435561](https://github.com/vivliostyle/vivliostyle.js/commit/e43556164393b42e47c7d7adb8f2c68c2e2b2ed9)), closes [#2324](https://github.com/vivliostyle/vivliostyle.js/issues/2324)
- Fix `target-counter()` of a page float moved to the next page ([#2336](https://github.com/vivliostyle/vivliostyle.js/pull/2336)) ([4f82a91](https://github.com/vivliostyle/vivliostyle.js/commit/4f82a91d40b0b274ecfcaccad77162638a07b17c)), closes [#2323](https://github.com/vivliostyle/vivliostyle.js/issues/2323)
- Fix layout never finishing when page floats leave no room in a multi-column element ([#2335](https://github.com/vivliostyle/vivliostyle.js/pull/2335)) ([e7127e2](https://github.com/vivliostyle/vivliostyle.js/commit/e7127e21d3feec1776b06004d254cf26ad228d43)), closes [#2328](https://github.com/vivliostyle/vivliostyle.js/issues/2328)
- Keep `target-counter()` values while later spine items are laid out again ([#2334](https://github.com/vivliostyle/vivliostyle.js/pull/2334)) ([bae5c2a](https://github.com/vivliostyle/vivliostyle.js/commit/bae5c2adb125927dd4a50c5c38794dece5b2406e)), closes [#2327](https://github.com/vivliostyle/vivliostyle.js/issues/2327)
- Fix `target-text()` of a target split at a hyphenated word including the hyphen ([#2333](https://github.com/vivliostyle/vivliostyle.js/pull/2333)) ([724465f](https://github.com/vivliostyle/vivliostyle.js/commit/724465f8dc63f5c7de17ddece64ca168ee0ec183)), closes [#2329](https://github.com/vivliostyle/vivliostyle.js/issues/2329)
- Fix a running head taken from content moved to the next page by a footnote ([#2322](https://github.com/vivliostyle/vivliostyle.js/pull/2322)) ([430d7f3](https://github.com/vivliostyle/vivliostyle.js/commit/430d7f3eab8e1d02861349314f562509e09e35bb)), closes [#2315](https://github.com/vivliostyle/vivliostyle.js/issues/2315)
- Lay out later spine items again when a spine item grows to the other side ([#2321](https://github.com/vivliostyle/vivliostyle.js/pull/2321)) ([0fc3a41](https://github.com/vivliostyle/vivliostyle.js/commit/0fc3a4198a1017fb905c6afefb6aadf9410395fd)), closes [#2314](https://github.com/vivliostyle/vivliostyle.js/issues/2314)
- Fix a split table row repeated on a page re-rendered for `target-counter()` ([#2320](https://github.com/vivliostyle/vivliostyle.js/pull/2320)) ([50928f0](https://github.com/vivliostyle/vivliostyle.js/commit/50928f04ac25d6ca58a401878547178897f15d13)), closes [#2313](https://github.com/vivliostyle/vivliostyle.js/issues/2313)
- Fix `target-text()` of a target split across pages ([#2319](https://github.com/vivliostyle/vivliostyle.js/pull/2319)) ([4c49ae7](https://github.com/vivliostyle/vivliostyle.js/commit/4c49ae7697609433393ee24f5199b8e8b0f22ad4)), closes [#2311](https://github.com/vivliostyle/vivliostyle.js/issues/2311)
- Fix deferred page floats and footnotes lost on a page re-rendered for `target-counter()` ([#2317](https://github.com/vivliostyle/vivliostyle.js/pull/2317)) ([ec009dc](https://github.com/vivliostyle/vivliostyle.js/commit/ec009dc50bdceb290cb79f1129b96ad0093c9df9)), closes [#2312](https://github.com/vivliostyle/vivliostyle.js/issues/2312)
- Fix `counter(pages)` showing 0 on a page re-rendered for `target-counter()` ([#2316](https://github.com/vivliostyle/vivliostyle.js/pull/2316)) ([1ce8176](https://github.com/vivliostyle/vivliostyle.js/commit/1ce81761509f6fe71a808bd5be3a54e278e26f2d)), closes [#2310](https://github.com/vivliostyle/vivliostyle.js/issues/2310)
- Fix cross-reference relayout when references resolve to shorter values ([#2309](https://github.com/vivliostyle/vivliostyle.js/pull/2309)) ([7029936](https://github.com/vivliostyle/vivliostyle.js/commit/70299364ab702d0e96fba0653ae485df638f3b7b)), closes [#2306](https://github.com/vivliostyle/vivliostyle.js/issues/2306), [#2307](https://github.com/vivliostyle/vivliostyle.js/issues/2307), [#2308](https://github.com/vivliostyle/vivliostyle.js/issues/2308)
- Fix missing blank page of `break-before: recto` with named pages and `target-counter()` ([#2305](https://github.com/vivliostyle/vivliostyle.js/pull/2305)) ([43cfe3c](https://github.com/vivliostyle/vivliostyle.js/commit/43cfe3ceaae0597e4ff3944557e4efd61db93a97)), closes [#2303](https://github.com/vivliostyle/vivliostyle.js/issues/2303)
- Fix `:nth(An+B of <page-type>)` after blank pages in a `target-counter()` re-render ([#2304](https://github.com/vivliostyle/vivliostyle.js/pull/2304)) ([6bb5758](https://github.com/vivliostyle/vivliostyle.js/commit/6bb5758c59ccd29416bd268211a6f0a84d87a1a6)), closes [#2302](https://github.com/vivliostyle/vivliostyle.js/issues/2302)
- Fix `@page :blank` matching a page re-rendered for `target-counter()` ([#2301](https://github.com/vivliostyle/vivliostyle.js/pull/2301)) ([40009ba](https://github.com/vivliostyle/vivliostyle.js/commit/40009baf1ff838204cc0752f04a5cd6ddd643306)), closes [#2300](https://github.com/vivliostyle/vivliostyle.js/issues/2300)

# [2.47.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.46.0...v2.47.0) (2026-11-24)

### Features

- Print mixed page sizes and support the CSS `page-orientation` descriptor ([#2292](https://github.com/vivliostyle/vivliostyle.js/pull/2292)) ([985d037](https://github.com/vivliostyle/vivliostyle.js/commit/985d037ee9f4a75fb675efb5da2325f35dd68ac0)), closes [#1474](https://github.com/vivliostyle/vivliostyle.js/issues/1474), [#1993](https://github.com/vivliostyle/vivliostyle.js/issues/1993)
- Support the HTML `<base>` element and resolve script URLs against the document base URL ([#2291](https://github.com/vivliostyle/vivliostyle.js/pull/2291)) ([9c05482](https://github.com/vivliostyle/vivliostyle.js/commit/9c054825e60b8c9e55e1c092fb02ea82fe228d8d)), closes [#604](https://github.com/vivliostyle/vivliostyle.js/issues/604)
- Support CSS `quotes` in page and page-margin contexts ([#2290](https://github.com/vivliostyle/vivliostyle.js/pull/2290)) ([50dac48](https://github.com/vivliostyle/vivliostyle.js/commit/50dac48d79d5a7798f4ea4531de10a8fcd0110cc)), closes [#567](https://github.com/vivliostyle/vivliostyle.js/issues/567)
- Apply stylesheets listed in publication manifests to publication documents ([#2260](https://github.com/vivliostyle/vivliostyle.js/pull/2260)) ([624fe0b](https://github.com/vivliostyle/vivliostyle.js/commit/624fe0bc2c9b029ea9abab29d0b63723f1729a81)), closes [#1588](https://github.com/vivliostyle/vivliostyle.js/issues/1588)
- Show CSS bookmarks in the Viewer table of contents ([#2258](https://github.com/vivliostyle/vivliostyle.js/pull/2258)) ([d166865](https://github.com/vivliostyle/vivliostyle.js/commit/d1668650f497e898f2589c2eb1770689693fe070)), closes [#590](https://github.com/vivliostyle/vivliostyle.js/issues/590), [#574](https://github.com/vivliostyle/vivliostyle.js/issues/574)

### Bug Fixes

- Keep absolutely positioned boxes on the current page when the preceding block fits exactly ([#2299](https://github.com/vivliostyle/vivliostyle.js/pull/2299)) ([e6a839d](https://github.com/vivliostyle/vivliostyle.js/commit/e6a839d8ff93ca62d6afd1ef5804a3e258415f2c)), closes [#2298](https://github.com/vivliostyle/vivliostyle.js/issues/2298)
- Fix absolutely positioned box moving to the next page after a block ([#2297](https://github.com/vivliostyle/vivliostyle.js/pull/2297)) ([dfe1f01](https://github.com/vivliostyle/vivliostyle.js/commit/dfe1f01c98ec7fea531ee18a63e223ed8858cfa2)), closes [#2296](https://github.com/vivliostyle/vivliostyle.js/issues/2296)
- Prevent mid-line page breaks at absolutely positioned elements and floated markers ([#2294](https://github.com/vivliostyle/vivliostyle.js/pull/2294)) ([1c9fe0a](https://github.com/vivliostyle/vivliostyle.js/commit/1c9fe0aebab2491279bd60b2a09f249c3e940b79))
- Fix TypeError when measuring the edge of a text node without a parent element ([#2295](https://github.com/vivliostyle/vivliostyle.js/pull/2295)) ([c761c7f](https://github.com/vivliostyle/vivliostyle.js/commit/c761c7f05200dec265b545daa87fdc1c337728c2))
- Fix sizing in `ch`, `ex`, `cap`, and `ic` units in Firefox ([#2293](https://github.com/vivliostyle/vivliostyle.js/pull/2293)) ([06c7d55](https://github.com/vivliostyle/vivliostyle.js/commit/06c7d55827e8fad3046c1f14a760e6493b4f124d))
- Preserve native button borders when setting a background ([#2289](https://github.com/vivliostyle/vivliostyle.js/pull/2289)) ([ec3fcb1](https://github.com/vivliostyle/vivliostyle.js/commit/ec3fcb16bcdea2856cdf5cedec3165ab0e993c98))
- Fix page breaks repeating text after an empty position: absolute element ([#2287](https://github.com/vivliostyle/vivliostyle.js/pull/2287)) ([1a7d003](https://github.com/vivliostyle/vivliostyle.js/commit/1a7d0037349e43c6aec93b663dd98d5b4c7a2e78)), closes [#2285](https://github.com/vivliostyle/vivliostyle.js/issues/2285)
- Fix page breaks when a footnote or page float is on a ::before pseudo element ([#2284](https://github.com/vivliostyle/vivliostyle.js/pull/2284)) ([3e46540](https://github.com/vivliostyle/vivliostyle.js/commit/3e4654038a4c6a2b04f8b4cdbbebf178784ddc81)), closes [#747](https://github.com/vivliostyle/vivliostyle.js/issues/747)
- Let text with white-space: normal end the block start for forced breaks ([#2283](https://github.com/vivliostyle/vivliostyle.js/pull/2283)) ([79b44d1](https://github.com/vivliostyle/vivliostyle.js/commit/79b44d12a0b4c7401864c6cbf619c03ca9338cec))
- No empty page for a root element whose content is all in named flows ([#2282](https://github.com/vivliostyle/vivliostyle.js/pull/2282)) ([e66ea57](https://github.com/vivliostyle/vivliostyle.js/commit/e66ea57277b4bb261901c18f37361ecd0b9d22a5)), closes [#434](https://github.com/vivliostyle/vivliostyle.js/issues/434)
- Break before a line of inline-blocks instead of inside one ([#2281](https://github.com/vivliostyle/vivliostyle.js/pull/2281)) ([d3eb8d2](https://github.com/vivliostyle/vivliostyle.js/commit/d3eb8d2f9a0907ef59937cee8fc46f4e2a4cbe50))
- Let zero-height EAL partitions take the empty start of a flow ([#2280](https://github.com/vivliostyle/vivliostyle.js/pull/2280)) ([7d512fb](https://github.com/vivliostyle/vivliostyle.js/commit/7d512fb756a7452f0b834cda29178a0cdd6278b3)), closes [#391](https://github.com/vivliostyle/vivliostyle.js/issues/391)
- Preserve block-end borders after overflow ([#2279](https://github.com/vivliostyle/vivliostyle.js/pull/2279)) ([ece1895](https://github.com/vivliostyle/vivliostyle.js/commit/ece1895bc9168b7c1c2ed143dca7d56e8eca973b))
- Prevent trailing blank pages after overflow ([#2278](https://github.com/vivliostyle/vivliostyle.js/pull/2278)) ([9e3e8ae](https://github.com/vivliostyle/vivliostyle.js/commit/9e3e8ae26d10dea52034b7ce91828dcb039e6663)), closes [#599](https://github.com/vivliostyle/vivliostyle.js/issues/599)
- Respect case in XML type and attribute selectors ([#2277](https://github.com/vivliostyle/vivliostyle.js/pull/2277)) ([ced57c8](https://github.com/vivliostyle/vivliostyle.js/commit/ced57c8f9237b646a5eefbbddf2e5bcc6c4bfe96)), closes [#578](https://github.com/vivliostyle/vivliostyle.js/issues/578)
- Prevent duplicate deferred footnotes after a layout retry ([#2276](https://github.com/vivliostyle/vivliostyle.js/pull/2276)) ([b0d035c](https://github.com/vivliostyle/vivliostyle.js/commit/b0d035ca99a02d4f8e826c7409a64aee35db5905)), closes [#2274](https://github.com/vivliostyle/vivliostyle.js/issues/2274)
- Restart footnote numbering on each page with `counter-reset` ([#2275](https://github.com/vivliostyle/vivliostyle.js/pull/2275)) ([b6e5c0c](https://github.com/vivliostyle/vivliostyle.js/commit/b6e5c0c43ad206a4194356091fbf8fd439b8d132)), closes [#2273](https://github.com/vivliostyle/vivliostyle.js/issues/2273)
- Fix endless blank pages with clear in vertical multi-column layout ([#2272](https://github.com/vivliostyle/vivliostyle.js/pull/2272)) ([01eb296](https://github.com/vivliostyle/vivliostyle.js/commit/01eb296078459f5290e1e401a676a3ab3b2a0414)), closes [#2271](https://github.com/vivliostyle/vivliostyle.js/issues/2271)
- Fix named flow elements lost when the layout is retried ([#2270](https://github.com/vivliostyle/vivliostyle.js/pull/2270)) ([6ae1797](https://github.com/vivliostyle/vivliostyle.js/commit/6ae17970bee47763cd6aaca3b87f5a1edb8944c1)), closes [#2269](https://github.com/vivliostyle/vivliostyle.js/issues/2269)
- Fix content shifted by unset block sizes of fragmented boxes ([#2267](https://github.com/vivliostyle/vivliostyle.js/pull/2267)) ([a2cf8e9](https://github.com/vivliostyle/vivliostyle.js/commit/a2cf8e97e25d044e8bb1a60327ffa01b8d6468f2)), closes [#583](https://github.com/vivliostyle/vivliostyle.js/issues/583)
- Load built-in footnote and table-cell templates without fetch under restrictive Content Security Policies ([#2266](https://github.com/vivliostyle/vivliostyle.js/pull/2266)) ([6040978](https://github.com/vivliostyle/vivliostyle.js/commit/6040978baa496c916f5cf69515d54a43a5a4e426))
- Fix negative page margins not working since v2.34.0 ([#2264](https://github.com/vivliostyle/vivliostyle.js/pull/2264)) ([cc1f7a5](https://github.com/vivliostyle/vivliostyle.js/commit/cc1f7a5df320d1a56ec91ffab9ac5f57e268402d))
- Fix float position at the start of a parent whose margin collapses ([#2262](https://github.com/vivliostyle/vivliostyle.js/pull/2262)) ([6a0df29](https://github.com/vivliostyle/vivliostyle.js/commit/6a0df297031a34e2ed2ef49c04e924ac9ebbccb5)), closes [#1292](https://github.com/vivliostyle/vivliostyle.js/issues/1292)
- Fix floats not inheriting properties from inline ancestors ([#2261](https://github.com/vivliostyle/vivliostyle.js/pull/2261)) ([6b0f9d8](https://github.com/vivliostyle/vivliostyle.js/commit/6b0f9d8aee41465ca18b346e59a734605e42aec8)), closes [#1479](https://github.com/vivliostyle/vivliostyle.js/issues/1479)

### Performance Improvements

- Use a data attribute instead of the style attribute in Viewer CSS selectors ([#2286](https://github.com/vivliostyle/vivliostyle.js/pull/2286)) ([53c7432](https://github.com/vivliostyle/vivliostyle.js/commit/53c74327a75f30757ae547b5182c56a7e3f191dc))

# [2.46.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.45.2...v2.46.0) (2026-11-03)

### Features

- Support `vertical-lr`, `sideways-rl` and `sideways-lr` writing modes ([#2231](https://github.com/vivliostyle/vivliostyle.js/issues/2231)) ([b03fa6a](https://github.com/vivliostyle/vivliostyle.js/commit/b03fa6ae5731bcf622ae28ee9878fba1b4c1ec4b)), closes [#1480](https://github.com/vivliostyle/vivliostyle.js/issues/1480)
- Add support for CSS `text-spacing-trim: trim-all` ([#2215](https://github.com/vivliostyle/vivliostyle.js/issues/2215)) ([525f696](https://github.com/vivliostyle/vivliostyle.js/commit/525f69601bfa671f63acd0d175fdad08aaa398c9)), closes [#2214](https://github.com/vivliostyle/vivliostyle.js/issues/2214)
- Use browser-native text spacing if available ([#2211](https://github.com/vivliostyle/vivliostyle.js/issues/2211)) ([0c6c489](https://github.com/vivliostyle/vivliostyle.js/commit/0c6c489eee3b37dfe93b156edcb27930e559adca)), closes [#2151](https://github.com/vivliostyle/vivliostyle.js/issues/2151)

### Bug Fixes

- Fix layout changes in documents without rubies in Chromium 153 ([#2252](https://github.com/vivliostyle/vivliostyle.js/issues/2252)) ([b624fe9](https://github.com/vivliostyle/vivliostyle.js/commit/b624fe9f859cd9932c12fe8c9dde3538d30ee5ac))
- Hang punctuation at the end of full lines in vertical text in Firefox ([#2251](https://github.com/vivliostyle/vivliostyle.js/issues/2251)) ([91cd7e4](https://github.com/vivliostyle/vivliostyle.js/commit/91cd7e43e0af5dbcda13501fab7cd3fb7663a480)), closes [#2249](https://github.com/vivliostyle/vivliostyle.js/issues/2249)
- Prevent line breaks before word joiners after line-end punctuation ([#2250](https://github.com/vivliostyle/vivliostyle.js/issues/2250)) ([b6d90aa](https://github.com/vivliostyle/vivliostyle.js/commit/b6d90aa083185ef960bdd3b712d57c8d8d087469))
- Compute the display of an inline box with a different writing mode to inline-block ([#2248](https://github.com/vivliostyle/vivliostyle.js/issues/2248)) ([5f84168](https://github.com/vivliostyle/vivliostyle.js/commit/5f841685f148be67213dab2e700951402291cfab))
- Fix text-autospace spacing inserted at the boundaries of inline-blocks ([#2247](https://github.com/vivliostyle/vivliostyle.js/issues/2247)) ([62a9703](https://github.com/vivliostyle/vivliostyle.js/commit/62a970349c4f837945cc857d7e61ef20a16a8bfb))
- Fix too wide text-autospace spacing at ruby boundaries ([#2246](https://github.com/vivliostyle/vivliostyle.js/issues/2246)) ([155902e](https://github.com/vivliostyle/vivliostyle.js/commit/155902e0a31e7519ee3184af7129b89f326fa8f8))
- Fix letter-spacing and word-spacing in units of the current font not matching the text ([#2245](https://github.com/vivliostyle/vivliostyle.js/issues/2245)) ([2706417](https://github.com/vivliostyle/vivliostyle.js/commit/2706417e76619af4654c699532c495437f18bdd0))
- Fix invalid negative font-relative lengths such as `max-height: -1ex` being applied ([#2244](https://github.com/vivliostyle/vivliostyle.js/issues/2244)) ([1ccfe72](https://github.com/vivliostyle/vivliostyle.js/commit/1ccfe721b42459f0e59f00d83184c5c397a249d1))
- Fix boxes sized with ic, ch, ex and cap units being too small to hold their text ([#2243](https://github.com/vivliostyle/vivliostyle.js/issues/2243)) ([5af8532](https://github.com/vivliostyle/vivliostyle.js/commit/5af85325b071f6c9d0999fbd23082ca2626e5bd0))
- Fix false line-movement detection in text-spacing-trim processing ([#2241](https://github.com/vivliostyle/vivliostyle.js/issues/2241)) ([e5cb0a1](https://github.com/vivliostyle/vivliostyle.js/commit/e5cb0a16d843d6c8882c9ec7a46cdd31e2324a3c))
- Fix orthogonal sizing regressions in vertical and sideways writing modes ([#2240](https://github.com/vivliostyle/vivliostyle.js/issues/2240)) ([c70206a](https://github.com/vivliostyle/vivliostyle.js/commit/c70206a17e8b88ed4da752cb81df2bf4e7a3d930))
- Fix text spacing around ruby annotations ([#2239](https://github.com/vivliostyle/vivliostyle.js/issues/2239)) ([7bdb054](https://github.com/vivliostyle/vivliostyle.js/commit/7bdb054efc276511b82d68280257cc97a11eade1))
- Prevent infinite pagination with duplicate cross-reference IDs ([#2237](https://github.com/vivliostyle/vivliostyle.js/issues/2237)) ([5ff1755](https://github.com/vivliostyle/vivliostyle.js/commit/5ff17557ff4f2a3ff86a3f441a7f80b37fe0017e)), closes [#2150](https://github.com/vivliostyle/vivliostyle.js/issues/2150)
- Take running elements and named strings from the same document ([#2236](https://github.com/vivliostyle/vivliostyle.js/issues/2236)) ([498623e](https://github.com/vivliostyle/vivliostyle.js/commit/498623ec84a390ae0241dbc4ea01da11b264de7c)), closes [#2232](https://github.com/vivliostyle/vivliostyle.js/issues/2232)
- Prevent a pagination error when target-counter reflow removes a page ([#2235](https://github.com/vivliostyle/vivliostyle.js/issues/2235)) ([5372f59](https://github.com/vivliostyle/vivliostyle.js/commit/5372f597bce5237be5bca9769bc767a1dd174589)), closes [#2234](https://github.com/vivliostyle/vivliostyle.js/issues/2234)
- Make the root element's default line-height normal and remove unused preferences ([#2233](https://github.com/vivliostyle/vivliostyle.js/issues/2233)) ([e31df0f](https://github.com/vivliostyle/vivliostyle.js/commit/e31df0f8c424ba42289f800682c38b5dbc16f679)), closes [#1614](https://github.com/vivliostyle/vivliostyle.js/issues/1614) [#2199](https://github.com/vivliostyle/vivliostyle.js/issues/2199) [#2201](https://github.com/vivliostyle/vivliostyle.js/issues/2201)
- Do not insert text-autospace across non-zero margin, border, or padding ([#2228](https://github.com/vivliostyle/vivliostyle.js/issues/2228)) ([d5d3b16](https://github.com/vivliostyle/vivliostyle.js/commit/d5d3b16606b91729b656b138301ce65840a97f10))
- Avoid false overflow from stale column layout after suppressing block-end inset ([#2218](https://github.com/vivliostyle/vivliostyle.js/issues/2218)) ([0b15ac9](https://github.com/vivliostyle/vivliostyle.js/commit/0b15ac918d4f2d630f5c0208e8c78e2f2ff9244d))
- Hang ASCII punctuation at block edges ([#2216](https://github.com/vivliostyle/vivliostyle.js/issues/2216)) ([22ad793](https://github.com/vivliostyle/vivliostyle.js/commit/22ad7932cd97b50478e565634d8378f2a50ef417)), closes [#2192](https://github.com/vivliostyle/vivliostyle.js/issues/2192)
- Avoid negative letter-spacing in text-spacing and hanging punctuation ([#2208](https://github.com/vivliostyle/vivliostyle.js/issues/2208)) ([562c54b](https://github.com/vivliostyle/vivliostyle.js/commit/562c54b7632e569615d464e7c9727675d0da606c))
- Prevent hanging punctuation across inline border or padding ([#2207](https://github.com/vivliostyle/vivliostyle.js/issues/2207)) ([84ddad6](https://github.com/vivliostyle/vivliostyle.js/commit/84ddad6e711053fa9f0c19e4c5501124b20bd705)), closes [#2194](https://github.com/vivliostyle/vivliostyle.js/issues/2194)
- Fix hanging-punctuation: last overlapping text in right-to-left lines ([#2206](https://github.com/vivliostyle/vivliostyle.js/issues/2206)) ([943c4be](https://github.com/vivliostyle/vivliostyle.js/commit/943c4be06157c1b66772791b0f585e1e8c95d8a5))
- Avoid false overflow from ::first-line pushing the next block ([#2205](https://github.com/vivliostyle/vivliostyle.js/issues/2205)) ([fa1b683](https://github.com/vivliostyle/vivliostyle.js/commit/fa1b68395b339bf54cfbd96b16d8ea515abb6814))
- Apply text-autospace to lines after ::first-line ([#2204](https://github.com/vivliostyle/vivliostyle.js/issues/2204)) ([95ce5ce](https://github.com/vivliostyle/vivliostyle.js/commit/95ce5ceda08ab0b65bc8057007edeb6f110a8fae)), closes [#2196](https://github.com/vivliostyle/vivliostyle.js/issues/2196)
- Apply ::first-line font to the first line box strut ([#2203](https://github.com/vivliostyle/vivliostyle.js/issues/2203)) ([8343a9f](https://github.com/vivliostyle/vivliostyle.js/commit/8343a9f1e8937bc4cd5a248111e33ff0106501f2))
- Avoid duplicate forced breaks after ::first-line ([#2200](https://github.com/vivliostyle/vivliostyle.js/issues/2200)) ([9c81215](https://github.com/vivliostyle/vivliostyle.js/commit/9c8121583b4aae390a7c37922f7dc1a734ea10a2))
- Use browser metrics for lh and rlh with normal line-height ([#2199](https://github.com/vivliostyle/vivliostyle.js/issues/2199)) ([4b81552](https://github.com/vivliostyle/vivliostyle.js/commit/4b8155231ab817b42d5cd704ec1c35efa76882e9))
- Support missing CSS length units and use actual font metrics ([#2198](https://github.com/vivliostyle/vivliostyle.js/issues/2198)) ([8f07841](https://github.com/vivliostyle/vivliostyle.js/commit/8f07841752d9c095e942219e54feea7f1db6197b)), closes [#2197](https://github.com/vivliostyle/vivliostyle.js/issues/2197)
- keep line-policy footnotes with avoided table rows ([#2188](https://github.com/vivliostyle/vivliostyle.js/issues/2188)) ([7986357](https://github.com/vivliostyle/vivliostyle.js/commit/79863572791307205895a76fdc82a041dcf5145f)), closes [#2186](https://github.com/vivliostyle/vivliostyle.js/issues/2186)
- limit inline anchor measurement to inline contexts ([#2185](https://github.com/vivliostyle/vivliostyle.js/issues/2185)) ([2535ef1](https://github.com/vivliostyle/vivliostyle.js/commit/2535ef1af489e32a01b2bcbc985de4ba8b1940c6))
- serialize non-finite CSS numbers as calculations ([#2184](https://github.com/vivliostyle/vivliostyle.js/issues/2184)) ([0310b0e](https://github.com/vivliostyle/vivliostyle.js/commit/0310b0ea962e9b163c467819ec53cc4b1940ae73))
- correct code pagination regressions introduced by PR [#2165](https://github.com/vivliostyle/vivliostyle.js/issues/2165) ([#2183](https://github.com/vivliostyle/vivliostyle.js/issues/2183)) ([0900320](https://github.com/vivliostyle/vivliostyle.js/commit/090032082513625533f35b8bcd1083eb54237c72))
- Preserve calc layout compatibility after font value resolution ([#2182](https://github.com/vivliostyle/vivliostyle.js/issues/2182)) ([1856f67](https://github.com/vivliostyle/vivliostyle.js/commit/1856f671a0135171136102551818cdedc99d3dba))
- Resolve font keywords and font sizes to numeric computed values ([#2176](https://github.com/vivliostyle/vivliostyle.js/issues/2176)) ([8fe2340](https://github.com/vivliostyle/vivliostyle.js/commit/8fe23402ca2fabeb982bdf634c1530335db0e3f0)), closes [#2174](https://github.com/vivliostyle/vivliostyle.js/issues/2174)
- Fix named page lost after a page re-rendered for target-counter() ([#2175](https://github.com/vivliostyle/vivliostyle.js/issues/2175)) ([6b2b9f5](https://github.com/vivliostyle/vivliostyle.js/commit/6b2b9f508989594d183bc366d677e5e17363fcb1)), closes [#2172](https://github.com/vivliostyle/vivliostyle.js/issues/2172)
- Fix text-emphasis-position ignored at root element with lang attribute ([#2173](https://github.com/vivliostyle/vivliostyle.js/pull/2173)) ([ea318f1](https://github.com/vivliostyle/vivliostyle.js/commit/ea318f12f42798b23454f7fcab2d789dc6359436)), closes [#2167](https://github.com/vivliostyle/vivliostyle.js/issues/2167)
- Reduce ruby and emphasis leading at page and column starts ([#2169](https://github.com/vivliostyle/vivliostyle.js/issues/2169)) ([a90d13d](https://github.com/vivliostyle/vivliostyle.js/commit/a90d13def0817ef4c67a6780cdbad80e460068db)), closes [#1604](https://github.com/vivliostyle/vivliostyle.js/issues/1604)
- Keep absolutely positioned annotations with their base text at page breaks ([#2165](https://github.com/vivliostyle/vivliostyle.js/issues/2165)) ([c56f058](https://github.com/vivliostyle/vivliostyle.js/commit/c56f05832949b0d3acd7f0c182414184f70f2c0c)), closes [#2162](https://github.com/vivliostyle/vivliostyle.js/issues/2162)
- Fit a line by its line box when line-height is smaller than font metrics ([#2164](https://github.com/vivliostyle/vivliostyle.js/issues/2164)) ([b4d02f4](https://github.com/vivliostyle/vivliostyle.js/commit/b4d02f4a0e719f614caac292b3cccac1c15cfa42)), closes [#2163](https://github.com/vivliostyle/vivliostyle.js/issues/2163)

### Performance Improvements

- Avoid repeated ruby annotation and logical side lookups, and wait for fonts and images without polling ([#2242](https://github.com/vivliostyle/vivliostyle.js/issues/2242)) ([5dafb35](https://github.com/vivliostyle/vivliostyle.js/commit/5dafb3587c745c5ca54bc2681918c27b02e5886d))
- Share font metrics between spine documents and skip var() substitution without var() ([#2227](https://github.com/vivliostyle/vivliostyle.js/issues/2227)) ([e0a6415](https://github.com/vivliostyle/vivliostyle.js/commit/e0a6415f5caaff4a66b0538cb6086ec7bbfa0291))
- Reduce per-element costs of var() substitution and the ruby/emphasis check ([#2224](https://github.com/vivliostyle/vivliostyle.js/issues/2224)) ([4af3d07](https://github.com/vivliostyle/vivliostyle.js/commit/4af3d07f5ccf5ece76bb1f6177b6ca776241f915))
- Avoid copying ancestor styles when inheriting font metrics ([#2222](https://github.com/vivliostyle/vivliostyle.js/issues/2222)) ([5bfac99](https://github.com/vivliostyle/vivliostyle.js/commit/5bfac99ccf30b9e235029a5959751ef643bb055c))
- Check the parent's content before its computed style in getBreakTypeAt() ([#2219](https://github.com/vivliostyle/vivliostyle.js/issues/2219)) ([3edf5ec](https://github.com/vivliostyle/vivliostyle.js/commit/3edf5ec7e27e222d6897fa927e6ca0164f780828))
- Avoid forced style recalculations and page-start rescans in layout ([#2217](https://github.com/vivliostyle/vivliostyle.js/issues/2217)) ([e297dd5](https://github.com/vivliostyle/vivliostyle.js/commit/e297dd52ba113a1a0096d4a20ba1e03a6a78a072))

## [2.45.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.45.1...v2.45.2) (2026-09-23)

### Bug Fixes

- Compare a leader against the fragment of its block container ([#2159](https://github.com/vivliostyle/vivliostyle.js/issues/2159)) ([5456d7d](https://github.com/vivliostyle/vivliostyle.js/commit/5456d7d1b14fddc9bd53498b8f8a68b3af6561fc))
- Search for the length a leader can have on the line it belongs to ([#2157](https://github.com/vivliostyle/vivliostyle.js/issues/2157)) ([88fdb68](https://github.com/vivliostyle/vivliostyle.js/commit/88fdb683f0a47d3db88ef1373bd1d0c11ea0a1e3))
- Measure a leader against the content edge of its block container ([#2156](https://github.com/vivliostyle/vivliostyle.js/issues/2156)) ([36017ba](https://github.com/vivliostyle/vivliostyle.js/commit/36017bad1e927eb5fd67f130c41ce705163d4bd5))
- Measure the content following a leader on a single line ([#2154](https://github.com/vivliostyle/vivliostyle.js/issues/2154)) ([89a40cf](https://github.com/vivliostyle/vivliostyle.js/commit/89a40cf89cd92b28e8e56943036fed1635b44e0e))
- Measure client rects through one Range per document ([#2153](https://github.com/vivliostyle/vivliostyle.js/issues/2153)) ([0e9f1d3](https://github.com/vivliostyle/vivliostyle.js/commit/0e9f1d3d5d4a5bc8b4f39ec98d89885ddfb5e418))
- Release completed fetch operations ([#2152](https://github.com/vivliostyle/vivliostyle.js/issues/2152)) ([0a854a6](https://github.com/vivliostyle/vivliostyle.js/commit/0a854a62b9ae3c73cb552f55a4cfe580ce0b070b))
- Keep node contexts out of dictionary mode and release page layout state ([#2147](https://github.com/vivliostyle/vivliostyle.js/issues/2147)) ([f37de2a](https://github.com/vivliostyle/vivliostyle.js/commit/f37de2a591101c0a2c16bb91a9d6c2f4c7ac0dc0))

### Performance Improvements

- Compute the repeat count of a leader instead of searching for it ([#2160](https://github.com/vivliostyle/vivliostyle.js/issues/2160)) ([ee8d6df](https://github.com/vivliostyle/vivliostyle.js/commit/ee8d6df17ba13a7d8dc997e66a180b1ca348e55f))

## [2.45.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.45.0...v2.45.1) (2026-09-06)

### Bug Fixes

- Fix text overflowing outside the page area after text-spacing ([#2143](https://github.com/vivliostyle/vivliostyle.js/issues/2143)) ([6882d49](https://github.com/vivliostyle/vivliostyle.js/commit/6882d49736daff1e3415cdc30ae1bac415431198)), closes [#2142](https://github.com/vivliostyle/vivliostyle.js/issues/2142)
- Keep table caption before repeated header in the view tree ([#2138](https://github.com/vivliostyle/vivliostyle.js/issues/2138)) ([98732f8](https://github.com/vivliostyle/vivliostyle.js/commit/98732f8d3e19ef250abb488730be964c275e218b)), closes [#2137](https://github.com/vivliostyle/vivliostyle.js/issues/2137)
- Keep rules with valid but unsupported selectors like `:host` ([#2135](https://github.com/vivliostyle/vivliostyle.js/issues/2135)) ([fee26d8](https://github.com/vivliostyle/vivliostyle.js/commit/fee26d803f88aeb680bf5561cb352859ba82881f))
- stabilize cross-reference relayout after spine shrinkage ([#2132](https://github.com/vivliostyle/vivliostyle.js/issues/2132)) ([23c8db7](https://github.com/vivliostyle/vivliostyle.js/commit/23c8db7a5eae03e6480a1d4dcb203add7d2b2426))
- Avoid invoking a cleared print error callback ([#2126](https://github.com/vivliostyle/vivliostyle.js/issues/2126)) ([cff472e](https://github.com/vivliostyle/vivliostyle.js/commit/cff472eab1cc2c1a763a9f070c25555886a9f54a))

# [2.45.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.44.1...v2.45.0) (2026-08-22)

### Features

- Support cascade layer order for name-defining at-rules ([b75551d](https://github.com/vivliostyle/vivliostyle.js/commit/b75551de859d920a42f44ecb64917ecfdb380d62)), closes [#2110](https://github.com/vivliostyle/vivliostyle.js/issues/2110)
- Support the `revert`, `revert-layer` and `revert-rule` keywords ([4e73752](https://github.com/vivliostyle/vivliostyle.js/commit/4e737526484207011cdc24403b2f23e243e9fb31)), closes [#2111](https://github.com/vivliostyle/vivliostyle.js/issues/2111)
- Add support for CSS Cascade Layers (`@layer`) ([535b919](https://github.com/vivliostyle/vivliostyle.js/commit/535b919981659c2fd94feadec164d09e9530adf4)), closes [#977](https://github.com/vivliostyle/vivliostyle.js/issues/977)
- Support :dir() and :any-link pseudo-classes ([#2093](https://github.com/vivliostyle/vivliostyle.js/issues/2093)) ([7551577](https://github.com/vivliostyle/vivliostyle.js/commit/75515773846fc477c504b6cd8df005f0ab69d34e))

### Bug Fixes

- Give the text-spacing filler font vertical metrics ([#2124](https://github.com/vivliostyle/vivliostyle.js/issues/2124)) ([fef988e](https://github.com/vivliostyle/vivliostyle.js/commit/fef988eb61acb7b9117d76200640c5b2c4b2f0ed))
- Leave a rollback with no fallback to the browser ([#2123](https://github.com/vivliostyle/vivliostyle.js/issues/2123)) ([0926c24](https://github.com/vivliostyle/vivliostyle.js/commit/0926c24731ace4fcfb432f1cd9eafb653872da3a))
- Map `@font-face` families used by ::marker ([#2122](https://github.com/vivliostyle/vivliostyle.js/issues/2122)) ([4e80f52](https://github.com/vivliostyle/vivliostyle.js/commit/4e80f52370468ab83ed2307a5c551dc96ad14204))
- Keep `@font-face` rules in cascade order in the view document ([3d2dba9](https://github.com/vivliostyle/vivliostyle.js/commit/3d2dba943666acbc9d81fa9bde224188faf2172b))
- Fix var() being dropped when a CSS property name is not lowercase ([a59a8c6](https://github.com/vivliostyle/vivliostyle.js/commit/a59a8c6f850046cdb4758b26e06922cb881ccebd))
- Fix background-position with var() being dropped on `@page` and root backgrounds ([58fc60a](https://github.com/vivliostyle/vivliostyle.js/commit/58fc60a1ac698904f670657a92e4fffbf8247486)), closes [#2116](https://github.com/vivliostyle/vivliostyle.js/issues/2116)
- Fix body content overflowing the page when writing-mode is specified on the body element ([6536276](https://github.com/vivliostyle/vivliostyle.js/commit/65362767936190df6aa09b5b922655220c5abbfb)), closes [#1122](https://github.com/vivliostyle/vivliostyle.js/issues/1122)
- Prevent writing-mode on the body element from being inherited by the page context ([610aaa6](https://github.com/vivliostyle/vivliostyle.js/commit/610aaa69a6270da04552f8853581211711ab47d5)), closes [#1122](https://github.com/vivliostyle/vivliostyle.js/issues/1122)
- Fix parser error with lowercase `<!doctype html>` ([ed69fee](https://github.com/vivliostyle/vivliostyle.js/commit/ed69feeea3f90113adcf0bd50f9e6f5aac4b07c9)), closes [#2101](https://github.com/vivliostyle/vivliostyle.js/issues/2101)
- Fix writing-mode at `@page` not working correctly ([2008273](https://github.com/vivliostyle/vivliostyle.js/commit/2008273fdd948fb4e1ab9c0c0d2093588b0b8d6e)), closes [#2001](https://github.com/vivliostyle/vivliostyle.js/issues/2001)
- Keep the view condition of a voided selector out of the next rule ([ac7974c](https://github.com/vivliostyle/vivliostyle.js/commit/ac7974ca36f3f77cfb53056a76d6658e31957cee))
- Void a rule whose selector uses a construct the parser rejects ([ef477da](https://github.com/vivliostyle/vivliostyle.js/commit/ef477da43adc5e27034cf0fd92e9337a5c879d0d))
- Treat a pseudo-element as an invalid alternative in a selector list ([04179e6](https://github.com/vivliostyle/vivliostyle.js/commit/04179e6720ab46a3269c98c17f7d2181da37e503))
- Take a rule into the cascade only once its selector list has parsed ([d8f7c2e](https://github.com/vivliostyle/vivliostyle.js/commit/d8f7c2e3cddd6df123eecbe93ce657c96e216032))
- Void an unforgiving selector list on an invalid alternative ([74a6fc9](https://github.com/vivliostyle/vivliostyle.js/commit/74a6fc9f5cbfd3b6f8447e33dadc376b4a2a167d))
- Ignore invalid selectors in a forgiving selector list ([5491851](https://github.com/vivliostyle/vivliostyle.js/commit/549185164646cf87ddbaf5db63bb289e52c75b4e))
- Load documents with reserved characters in filenames ([6439fa6](https://github.com/vivliostyle/vivliostyle.js/commit/6439fa6e8fd8f38c788b6600bc9768baba874d69)), closes [#2076](https://github.com/vivliostyle/vivliostyle.js/issues/2076)
- Fix the UA base stylesheet ignoring expressions and at-rules ([78861a0](https://github.com/vivliostyle/vivliostyle.js/commit/78861a0293428537abbd263f86baa55bf1e29b29))
- Resolve lh in calc() on the root font-size and line-height ([fe094a1](https://github.com/vivliostyle/vivliostyle.js/commit/fe094a1c21978d40e40404822a687fa25d5ff76b))
- Fix rlh and lh units resolving to zero ([d5886b0](https://github.com/vivliostyle/vivliostyle.js/commit/d5886b0aab52680f6410da397882215f39290278))
- Fix page navigation during background rendering ([1ea6dc6](https://github.com/vivliostyle/vivliostyle.js/commit/1ea6dc6571d017a96a5001d3c8e369d3b017e127)), closes [#2047](https://github.com/vivliostyle/vivliostyle.js/issues/2047)

## [2.44.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.44.0...v2.44.1) (2026-07-09)

### Bug Fixes

- Collect spine total offsets before reporting pagination progress ([a50fc26](https://github.com/vivliostyle/vivliostyle.js/commit/a50fc260ffa13cf4006be1a3f706d7c8911434fd))
- Keep the pagination progress href monotonic ([99109df](https://github.com/vivliostyle/vivliostyle.js/commit/99109dfe6a73eb47b3553a9bfb780448585c1af9))
- Restore Theme Base TOC styling with `target-counter()` ([4310b96](https://github.com/vivliostyle/vivliostyle.js/commit/4310b96ac731f5e90224cce6ac8951179cf85218)), closes [#2043](https://github.com/vivliostyle/vivliostyle.js/issues/2043)

# [2.44.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.43.3...v2.44.0) (2026-07-04)

### Features

- Add paginationprogress event to CoreViewer ([#2041](https://github.com/vivliostyle/vivliostyle.js/issues/2041)) ([442f605](https://github.com/vivliostyle/vivliostyle.js/commit/442f605519e990cfb29e0b244d89d5075290adac))
- Add document href to pagination progress payload ([a9bd79d](https://github.com/vivliostyle/vivliostyle.js/commit/a9bd79d772bf4a1224b50e2c498a58abfce4aa5f))

### Bug Fixes

- Guard against null xmldoc from store.load ([e2086a6](https://github.com/vivliostyle/vivliostyle.js/commit/e2086a6a373b4b8e23a6dded4ec4b7f18c13ecfd))
- Compute pagination progress fraction against all spine items ([91879d2](https://github.com/vivliostyle/vivliostyle.js/commit/91879d26a19d0c760b37f0f4372c1bde7c099748))
- Make text-spacing filler widths independent of installed fonts ([#2035](https://github.com/vivliostyle/vivliostyle.js/issues/2035)) ([2bacf4b](https://github.com/vivliostyle/vivliostyle.js/commit/2bacf4bd455dcec41ef06c0f339a38422bf4e1b8))
- Restore target-counter references for redirected chapter URLs ([2a0f1a4](https://github.com/vivliostyle/vivliostyle.js/commit/2a0f1a41529f7a6971ef0eb05abf73027b3e84b8)), closes [#2036](https://github.com/vivliostyle/vivliostyle.js/issues/2036)
- Exclude Fullwidth Semicolon from Chromium vo=Tr fallback ([9febc7a](https://github.com/vivliostyle/vivliostyle.js/commit/9febc7ac55d9733d27b60abd4514e8c11e0d9200))
- Fix Vertical vo=Tr character rotation on Chromium ([209180c](https://github.com/vivliostyle/vivliostyle.js/commit/209180cd82728fb93f10c53dbdaed5c8af3b6c6b)), closes [#2023](https://github.com/vivliostyle/vivliostyle.js/issues/2023)
- Fix long line-policy footnote fragmentation ([478e8bb](https://github.com/vivliostyle/vivliostyle.js/commit/478e8bb9cd06decba15d2842fe192619c48cc496)), closes [#2029](https://github.com/vivliostyle/vivliostyle.js/issues/2029)
- Prevent long footnotes from being dropped during target-counter() rerendering ([a931e94](https://github.com/vivliostyle/vivliostyle.js/commit/a931e94830328a16c2c99159fb1e15717e49c1ca)), closes [#2026](https://github.com/vivliostyle/vivliostyle.js/issues/2026)
- prevent rendering hang with footnote-policy: line ([9679fb0](https://github.com/vivliostyle/vivliostyle.js/commit/9679fb0b159330c4b30018deb537bb19d2dea078)), closes [#2024](https://github.com/vivliostyle/vivliostyle.js/issues/2024)

## [2.43.3](https://github.com/vivliostyle/vivliostyle.js/compare/v2.43.2...v2.43.3) (2026-06-18)

### Bug Fixes

- Fix missing list markers in WebKit ([8cbc78b](https://github.com/vivliostyle/vivliostyle.js/commit/8cbc78b0570c6289516ef1a566715ffc56952891)), closes [#2017](https://github.com/vivliostyle/vivliostyle.js/issues/2017)

## [2.43.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.43.1...v2.43.2) (2026-06-12)

### Bug Fixes

- Prevent first-child named pages from reviving on later pages ([ba0f3fd](https://github.com/vivliostyle/vivliostyle.js/commit/ba0f3fd91a7a0db63472581a0b8eeb38b9b83819))
- Fix `target-counter()` crash after spread blank pages ([b2be400](https://github.com/vivliostyle/vivliostyle.js/commit/b2be400e1ddbcb63179da6fb112ba477088f1b86)), closes [#2013](https://github.com/vivliostyle/vivliostyle.js/issues/2013)

## [2.43.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.43.0...v2.43.1) (2026-06-09)

### Bug Fixes

- Keep clear page and column blocks visible after page floats ([bb8a73b](https://github.com/vivliostyle/vivliostyle.js/commit/bb8a73b71c5ce250b7688bee0b0a9f9b5f445760)), closes [#2010](https://github.com/vivliostyle/vivliostyle.js/issues/2010)
- Fix named page boundaries for inline content ([cdc3894](https://github.com/vivliostyle/vivliostyle.js/commit/cdc3894d63acbe77bcac4bacd442f222f79bda1d))
- Fix `footnote-policy: line` page breaks ([3678b4d](https://github.com/vivliostyle/vivliostyle.js/commit/3678b4d654d4b328cf5dfe2581cb625edfcada93)), closes [#2006](https://github.com/vivliostyle/vivliostyle.js/issues/2006)
- Fix `outline-offset` handling in `@page` rules ([b88767e](https://github.com/vivliostyle/vivliostyle.js/commit/b88767e43f29f05276e66817c57db38e8a73eb55)), closes [#2000](https://github.com/vivliostyle/vivliostyle.js/issues/2000)
- Resolve string-set with counter(page) and counter(pages) ([a5726e4](https://github.com/vivliostyle/vivliostyle.js/commit/a5726e4f3e4fad1975b92686ea165d951d5f76bd)), closes [#1997](https://github.com/vivliostyle/vivliostyle.js/issues/1997)
- Fix `counter()` resolution in `@page` margin box content ([6723b15](https://github.com/vivliostyle/vivliostyle.js/commit/6723b157a926f07799b431f98078eb390fbc12c2)), closes [#1999](https://github.com/vivliostyle/vivliostyle.js/issues/1999)
- Fix nested named page starts and `:nth()` page-group matching ([a8e600c](https://github.com/vivliostyle/vivliostyle.js/commit/a8e600cde8da197e696571c67dcb06e50afb78cb)), closes [#1998](https://github.com/vivliostyle/vivliostyle.js/issues/1998) [#2002](https://github.com/vivliostyle/vivliostyle.js/issues/2002)
- Preserve named pages after deferred footnote text ([f42197f](https://github.com/vivliostyle/vivliostyle.js/commit/f42197f3abd97b08beb4f09abaf94a2e7d8b415e)), closes [#1991](https://github.com/vivliostyle/vivliostyle.js/issues/1991)
- Fix `:nth(1 of Page)` after `target-counter()` rerender ([75e3ed6](https://github.com/vivliostyle/vivliostyle.js/commit/75e3ed65a7fcac3c75f673cd8abc9ab29d111680)), closes [#1990](https://github.com/vivliostyle/vivliostyle.js/issues/1990)
- Fix text disappearing when `clear` follows a footnote ([5dd9cd6](https://github.com/vivliostyle/vivliostyle.js/commit/5dd9cd60e77ac5cc5b670fa827431208b3f9fc4f)), closes [#1987](https://github.com/vivliostyle/vivliostyle.js/issues/1987)

# [2.43.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.42.1...v2.43.0) (2026-05-22)

### Features

- Support typed CSS `attr()` values ([8d254d0](https://github.com/vivliostyle/vivliostyle.js/commit/8d254d0626d6faadeee20a55912adfb006bd62c9)), closes [#1485](https://github.com/vivliostyle/vivliostyle.js/issues/1485)

### Bug Fixes

- Repeat Table Headers on Nested Rowspan Continuations ([cd2a905](https://github.com/vivliostyle/vivliostyle.js/commit/cd2a905384d211c60de634ae54d155ff71276fab)), closes [#1980](https://github.com/vivliostyle/vivliostyle.js/issues/1980)
- **counter-style:** count grapheme clusters for pad descriptor ([f57162d](https://github.com/vivliostyle/vivliostyle.js/commit/f57162da8cb72319c78148e9b4c64d88014a5f13)), closes [#1624](https://github.com/vivliostyle/vivliostyle.js/issues/1624)
- Prevent endless pagination on invalid page layouts ([495b9c7](https://github.com/vivliostyle/vivliostyle.js/commit/495b9c78b575491e36141a83e6b0adff70f127fd)), closes [#941](https://github.com/vivliostyle/vivliostyle.js/issues/941)
- Fix `@page` counter-set for page-based counters ([5ebd74e](https://github.com/vivliostyle/vivliostyle.js/commit/5ebd74eb8b916c4fcf7d941be8b9aada4c916b8d)), closes [#1978](https://github.com/vivliostyle/vivliostyle.js/issues/1978)
- Fix attribute selector case sensitivity ([b520808](https://github.com/vivliostyle/vivliostyle.js/commit/b520808a5b70e23553afcff44705ac7dae2ae94a)), closes [#1972](https://github.com/vivliostyle/vivliostyle.js/issues/1972)
- Fix `all` resetting browser-backed shorthand longhands ([901d747](https://github.com/vivliostyle/vivliostyle.js/commit/901d74727a38852ace1f5e403fb5ce780b4cd76e))
- Fix WPT CSS variable resolution edge cases ([825cd26](https://github.com/vivliostyle/vivliostyle.js/commit/825cd2685023dbf06712a0398e473e725164b8e5))
- Improve browser shorthand expansion and generated content `text-box` support ([eb380ab](https://github.com/vivliostyle/vivliostyle.js/commit/eb380ab55e4412032290608a7276a8ec224806cf)), closes [#1968](https://github.com/vivliostyle/vivliostyle.js/issues/1968)
- Preserve named page styles during target-counter relayout ([81a8908](https://github.com/vivliostyle/vivliostyle.js/commit/81a89083bcba72323b97211889dc6df6749ebd56)), closes [#1966](https://github.com/vivliostyle/vivliostyle.js/issues/1966)

## [2.42.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.42.0...v2.42.1) (2026-05-13)

### Bug Fixes

- Fix multi-column footnotes missing on first page with pixelRatio=0 ([03a05de](https://github.com/vivliostyle/vivliostyle.js/commit/03a05dede7ad3e3c3ae0d74e90bd85e5ce03bd8f))
- Fix applyClearance() causing infinite page generation ([6b25dfb](https://github.com/vivliostyle/vivliostyle.js/commit/6b25dfb8d7e6d504dcea7b840701e7448b0703b8)), closes [#1959](https://github.com/vivliostyle/vivliostyle.js/issues/1959)
- Fix non-overlapping EAL partitions affecting each other's layout ([243d170](https://github.com/vivliostyle/vivliostyle.js/commit/243d1707af45a3f9d7885c30169bcd0c47032510)), closes [#1171](https://github.com/vivliostyle/vivliostyle.js/issues/1171)
- Add support for `<picture>` element and `<source media>` attribute ([56ed7c0](https://github.com/vivliostyle/vivliostyle.js/commit/56ed7c07f973d8c7ba3cf7ffb1b56ef9dc7049ef)), closes [#1089](https://github.com/vivliostyle/vivliostyle.js/issues/1089)
- Fix background-image on page container not waiting for load ([da8566d](https://github.com/vivliostyle/vivliostyle.js/commit/da8566dbf29be98bd3b53d43436cb017cd726f13))
- Fix rem and rlh units incorrect when using font shorthand with var() and calc() ([894b488](https://github.com/vivliostyle/vivliostyle.js/commit/894b4881ec187417d342e485ba659c9d38e5252a)), closes [#1955](https://github.com/vivliostyle/vivliostyle.js/issues/1955)
- Fix footnote marker overflow when marker has float:left ([2a1d11a](https://github.com/vivliostyle/vivliostyle.js/commit/2a1d11aee136f0b04e2a47ffce4b1065d4aa473e)), closes [#1956](https://github.com/vivliostyle/vivliostyle.js/issues/1956)
- Fix static position of absolutely positioned elements in baseline-aligned table cells ([b119b74](https://github.com/vivliostyle/vivliostyle.js/commit/b119b748918519644c26c7b540a4bed308e4ee52))
- Avoid getComputedStyle side effect causing canvas image-orientation regression ([1656029](https://github.com/vivliostyle/vivliostyle.js/commit/165602995564955fb3d96cb5ff3d2d93b83f298d))
- Replace `about:blank` handling with `data:text/html,` conversion ([030c501](https://github.com/vivliostyle/vivliostyle.js/commit/030c501eb50050bf3c957731be5fd1d6bd477631)), closes [#1911](https://github.com/vivliostyle/vivliostyle.js/issues/1911)
- Fix CSS image preloading for `filter` and `shape-outside` ([31e000c](https://github.com/vivliostyle/vivliostyle.js/commit/31e000c2d44f109ecfef915cfb7c8dea3f70911b))
- Fix `clip-path: url()` external SVG references not waited on before page capture ([de4cb0b](https://github.com/vivliostyle/vivliostyle.js/commit/de4cb0b32a4d68aa3b8ff1daca2c54004546bdf7))
- Fix image preloading for `<embed>` elements and `<img srcset>` without `src` ([a428a54](https://github.com/vivliostyle/vivliostyle.js/commit/a428a54cd1938efdd9d9903acaf6f87c160f4dcc))
- Fix list-style-image preloading for marker pseudo-element ([126223f](https://github.com/vivliostyle/vivliostyle.js/commit/126223f2820be1b7b443d7c14a0af1e956d49252))
- Fix CSS image preloading for border-image, list-style-image, mask-image, and video poster ([d849ad1](https://github.com/vivliostyle/vivliostyle.js/commit/d849ad142b2938fca235cf6eb9bd2978c725407e))
- fix srcset descriptor parsing and addImageFetchers prefetch URL ([2579d4a](https://github.com/vivliostyle/vivliostyle.js/commit/2579d4a4d7bc7a9216f0f25d99987f49d866f285))
- Fix CORS errors and hangs when opening WPT files in Vivliostyle Viewer ([9649265](https://github.com/vivliostyle/vivliostyle.js/commit/9649265ce3b2c4595c9c4de97b6827765acf76aa))
- Fix `::marker` pseudo-element property polyfill for missing CSS properties ([fb4304e](https://github.com/vivliostyle/vivliostyle.js/commit/fb4304e67d04a5d6f6ff021292b6e5dd68225ff7))
- Fix CSS nesting recovery for malformed declarations ([09024cb](https://github.com/vivliostyle/vivliostyle.js/commit/09024cb3362b1d15c5e487c923407a32ba3484ac))
- Fix CORS and cross-origin resource regressions in WPT tests ([7dd07f5](https://github.com/vivliostyle/vivliostyle.js/commit/7dd07f562a38e71341659b6b968ea6dd6bb1cf2d)), closes [#1919](https://github.com/vivliostyle/vivliostyle.js/issues/1919)
- Fix WPT flexbox-min-height-auto reftest failures with pixelRatio=0 ([20539ec](https://github.com/vivliostyle/vivliostyle.js/commit/20539ec5a939cd391aef8f42af0cbc24438f50df)), closes [#1917](https://github.com/vivliostyle/vivliostyle.js/issues/1917)
- Fix nested multi-column layout regressions on WPT ([150c054](https://github.com/vivliostyle/vivliostyle.js/commit/150c05439a3be8fcf35cbd2fde3e924df06d8b12))
- Fix first table row's page-break-before not propagating to the table ([0885567](https://github.com/vivliostyle/vivliostyle.js/commit/08855676e49e5ff4e76484611b736f8b471b9af0))
- Improve layout-regression HTML report and JSON output ([a291c20](https://github.com/vivliostyle/vivliostyle.js/commit/a291c206938b4e2390c0f83c37a5266bab122934))
- Fix named-page breaks after out-of-flow siblings ([724d647](https://github.com/vivliostyle/vivliostyle.js/commit/724d6471871ca29ed9e859716e05ab9cadc44aee))
- Improve Local dev server and WPT test URLs ([8c2bb0e](https://github.com/vivliostyle/vivliostyle.js/commit/8c2bb0ed22d1420e009ef32faa9d491a0e3c2ac0))
- prevent WPT SVG test errors ([756889a](https://github.com/vivliostyle/vivliostyle.js/commit/756889abb9f596326f60f6809a7f80ca4fbdad60))
- improve layout regression reporting and PR comment handling ([1f2cd24](https://github.com/vivliostyle/vivliostyle.js/commit/1f2cd248b4431da9208fae213988427956790fe8))
- Fix WPT test failures for embedded HTML content ([6a09c8b](https://github.com/vivliostyle/vivliostyle.js/commit/6a09c8b2b2cf73268b86f6d817ae419890cd29b5)), closes [#1914](https://github.com/vivliostyle/vivliostyle.js/issues/1914)
- Add text-orientation support to ::marker pseudo-element ([e4e4033](https://github.com/vivliostyle/vivliostyle.js/commit/e4e40339e1467c9959e31fcf6f7b0b82d440dda7))
- Disable float precision compensation when high-precision rendering is off ([0dabf48](https://github.com/vivliostyle/vivliostyle.js/commit/0dabf4883d84ba826695afa9e746dedb0931bd3e)), closes [#1913](https://github.com/vivliostyle/vivliostyle.js/issues/1913)
- improve reftest-diff report output and summary ([8c12728](https://github.com/vivliostyle/vivliostyle.js/commit/8c12728641f0673ab6737eef3f9e4fb00ecdf8d6))
- support about:blank in publication loading ([bbbd527](https://github.com/vivliostyle/vivliostyle.js/commit/bbbd5270f776987c8871bad8f693b418b496235f)), closes [#1911](https://github.com/vivliostyle/vivliostyle.js/issues/1911)
- Fix null pointer errors with MathML pseudo-elements and SVG ([9de6062](https://github.com/vivliostyle/vivliostyle.js/commit/9de606295563b9e59017f16d487751951109e84d)), closes [#1910](https://github.com/vivliostyle/vivliostyle.js/issues/1910)
- resolve CSS WPT hang cases ([8f5b4b7](https://github.com/vivliostyle/vivliostyle.js/commit/8f5b4b78d2e2b95cf2290ba03fc3c803d5d0dbff)), closes [#1901](https://github.com/vivliostyle/vivliostyle.js/issues/1901)
- Fix rowspan table layout in anchor-target sections ([b682b87](https://github.com/vivliostyle/vivliostyle.js/commit/b682b870c8602f98d888c0f40df86862f4a1bff8)), closes [#1905](https://github.com/vivliostyle/vivliostyle.js/issues/1905)
- avoid table row overflow into margins after multipage tables ([c1e005c](https://github.com/vivliostyle/vivliostyle.js/commit/c1e005c8849838fc89aacba69a0d9a511ff7b748)), closes [#1902](https://github.com/vivliostyle/vivliostyle.js/issues/1902)
- fragment default footnotes from inline anchors ([e267b87](https://github.com/vivliostyle/vivliostyle.js/commit/e267b87c0207d81f4f85af04e558901ae7fc3202))
- keep footnote-policy: line anchors with fragmented footnotes ([ed17388](https://github.com/vivliostyle/vivliostyle.js/commit/ed173884cda078df12075a9f9706721dd129fb10)), closes [#1899](https://github.com/vivliostyle/vivliostyle.js/issues/1899)
- **core:** address PR review on transformed URL serialization ([fed45df](https://github.com/vivliostyle/vivliostyle.js/commit/fed45df3702c83ccc61e2013132d0a3361d3a885))
- prevent layout regression runs from hanging on frozen captures ([e1912e0](https://github.com/vivliostyle/vivliostyle.js/commit/e1912e0c768b1be2e10af0130ee09ca0520dedbf))
- **core:** unescaped transformed url can break out of css url ([5e9ef22](https://github.com/vivliostyle/vivliostyle.js/commit/5e9ef223dafdcc8ee054650fca05c91b3d440b62))

# [2.42.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.41.0...v2.42.0) (2026-04-25)

### Features

- Add --browser option to layout regression test tool ([4001fc7](https://github.com/vivliostyle/vivliostyle.js/commit/4001fc7a790c1c87c20d25051a73f885040f7f2b))
- add WPT reftest support to layout regression tooling ([74ac0d0](https://github.com/vivliostyle/vivliostyle.js/commit/74ac0d09fd2a9d0de758c7726374f676d46c80e9))
- Add CSS Nesting support ([5c11c33](https://github.com/vivliostyle/vivliostyle.js/commit/5c11c330c0ae74e935bbcfe5c2b83590a4d1357b)), closes [#1032](https://github.com/vivliostyle/vivliostyle.js/issues/1032)
- support CSS footnote properties and pseudos for semantic footnotes ([1045058](https://github.com/vivliostyle/vivliostyle.js/commit/1045058eed23addd3b7cd535809d7dac474e9608)), closes [#1884](https://github.com/vivliostyle/vivliostyle.js/issues/1884)

### Bug Fixes

- fix invalid selector recovery for css nesting ([e5d8bc1](https://github.com/vivliostyle/vivliostyle.js/commit/e5d8bc160371c5a7d65d46803a4c11dd7f5739b1))
- clarify reftest and reftest-diff report output ([93a9b54](https://github.com/vivliostyle/vivliostyle.js/commit/93a9b54d4445e6ea6098011251a54b8f9ddd2b98))
- Improve error messages for load failures and enable CORS on dev server ([58aefeb](https://github.com/vivliostyle/vivliostyle.js/commit/58aefeba711d8314488dcfdf4366ae6aa4cf9085))
- fix footnote fragmentation after moving multicol call ([eda737a](https://github.com/vivliostyle/vivliostyle.js/commit/eda737a06eb2be493651701c5c4b5900e9944719)), closes [#1891](https://github.com/vivliostyle/vivliostyle.js/issues/1891)
- preserve wrap opportunities between compact inline footnotes ([00b07e2](https://github.com/vivliostyle/vivliostyle.js/commit/00b07e24d19f2f11bbb4487a2e7c43532e89d5a3))
- Prevent float from protruding outside containing block after page break ([ef132e8](https://github.com/vivliostyle/vivliostyle.js/commit/ef132e88c352f818527228bdb720a23c04eaba48)), closes [#1885](https://github.com/vivliostyle/vivliostyle.js/issues/1885)
- Fix deferred footnotes skipped on blank spread-break pages ([b4bc5de](https://github.com/vivliostyle/vivliostyle.js/commit/b4bc5de3198edad18963bb8107e4c1eae73dbf00)), closes [#1880](https://github.com/vivliostyle/vivliostyle.js/issues/1880)
- fix footnote area max-height/max-block-size and box-sizing support ([769cf77](https://github.com/vivliostyle/vivliostyle.js/commit/769cf77bdde4f7512da7ffd99572f874062884b0)), closes [#1878](https://github.com/vivliostyle/vivliostyle.js/issues/1878)
- Fix footnote fragmentation in multi-column layout ([a4fa3be](https://github.com/vivliostyle/vivliostyle.js/commit/a4fa3bead52073f933458aa2dfdd5e4736f6ec5b)), closes [#1879](https://github.com/vivliostyle/vivliostyle.js/issues/1879)
- Enable footnote fragmentation across pages ([6339c77](https://github.com/vivliostyle/vivliostyle.js/commit/6339c77abec7ac64fc47be0e7c6ba0a47bd772d7)), closes [#1875](https://github.com/vivliostyle/vivliostyle.js/issues/1875)
- Fix table headers not repeated on continuation pages ([b77c4ee](https://github.com/vivliostyle/vivliostyle.js/commit/b77c4ee04ffeb22e8bd73e11adf4431389f4c2c9)), closes [#1873](https://github.com/vivliostyle/vivliostyle.js/issues/1873)

# [2.41.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.40.0...v2.41.0) (2026-04-11)

### Features

- Support CSS `@footnote` rule for styling footnote areas ([e8cd434](https://github.com/vivliostyle/vivliostyle.js/commit/e8cd434671af5cc73901aec8b475e28d68af5146)), closes [#1045](https://github.com/vivliostyle/vivliostyle.js/issues/1045)
- Extend CSS `@footnote` rule with ::before content rendering ([e962f7d](https://github.com/vivliostyle/vivliostyle.js/commit/e962f7d5a4cf14d9c574d5d6a1e114db1ae71831)), closes [#1723](https://github.com/vivliostyle/vivliostyle.js/issues/1723)
- Add default styles for ::footnote-call and ::footnote-marker ([d841296](https://github.com/vivliostyle/vivliostyle.js/commit/d841296820b1ee508d185920bc42d1c54ce423f1)), closes [#1701](https://github.com/vivliostyle/vivliostyle.js/issues/1701)
- Enable page-scoped footnote resets and cross-scope counter use ([0bfde48](https://github.com/vivliostyle/vivliostyle.js/commit/0bfde4876ccbda695e1f531b3d89ebecf0c8a6f2))
- Support footnotes using role="doc-noteref"/"doc-footnote" attributes ([dfc4663](https://github.com/vivliostyle/vivliostyle.js/commit/dfc4663aa7eaa4054bc32e5cb13e087f7917939a)), closes [#1700](https://github.com/vivliostyle/vivliostyle.js/issues/1700)
- Support footnote-display inline and compact ([53447f6](https://github.com/vivliostyle/vivliostyle.js/commit/53447f63c8dcddfc176603b90bff2afd45fbb6e8)), closes [#1825](https://github.com/vivliostyle/vivliostyle.js/issues/1825)
- Support `list-style-position: outside` for `::footnote-marker` ([970efe7](https://github.com/vivliostyle/vivliostyle.js/commit/970efe7569648a4624db15fddb919ba3391b7a23)), closes [#1702](https://github.com/vivliostyle/vivliostyle.js/issues/1702)
- Support page-group-aware `:nth(An+B of <page-type>)` matching ([07910ca](https://github.com/vivliostyle/vivliostyle.js/commit/07910ca99c571938c3c39c5f33f64362dbfbb3c9)), closes [#1710](https://github.com/vivliostyle/vivliostyle.js/issues/1710)
- Add cmykReserveMap for pre-registering RGB to CMYK mappings ([90cd706](https://github.com/vivliostyle/vivliostyle.js/commit/90cd706a34e1071a7de6efd6c39fca5da4891fb3))
- Implemented plugin hook PAGINATION_PROGRESS ([#1651](https://github.com/vivliostyle/vivliostyle.js/issues/1651)) ([6151db1](https://github.com/vivliostyle/vivliostyle.js/commit/6151db1719dad03bae5775251d1b43ad693367ba))
- Add Vivliostyle.js layout regression test tool ([2f007af](https://github.com/vivliostyle/vivliostyle.js/commit/2f007af96e3cba5739df71450a6dbfbcfcb49bae))
  - Add --export-html and --export-html-diff options to layout regression test ([#1850](https://github.com/vivliostyle/vivliostyle.js/issues/1850)) ([763d014](https://github.com/vivliostyle/vivliostyle.js/commit/763d01403cdbc686933c9ff312849986f2de6cc9))
  - add --concurrency option to layout regression test ([3938f67](https://github.com/vivliostyle/vivliostyle.js/commit/3938f67b848251542a3899a23a05342055fa5aab))
  - default concurrency to os.availableParallelism() ([52d5012](https://github.com/vivliostyle/vivliostyle.js/commit/52d50126143b3ae2fd59ed380f22b292487247d4))

### Bug Fixes

- wait for page-margin box images before sizing auto widths ([7e4467f](https://github.com/vivliostyle/vivliostyle.js/commit/7e4467f6b4e60659cb176c16a99bb284182df9b6)), closes [#1867](https://github.com/vivliostyle/vivliostyle.js/issues/1867)
- correct text-spacing trim after inline code ([ad80c82](https://github.com/vivliostyle/vivliostyle.js/commit/ad80c821111550c1a643fb5c426e8cf1dcf672f3)), closes [#1863](https://github.com/vivliostyle/vivliostyle.js/issues/1863)
- Skip HEAD request for URLs with known file extensions in loadPubDoc ([5822737](https://github.com/vivliostyle/vivliostyle.js/commit/5822737f46480be4209919e4c1d63a80d2b02e8b)), closes [#1860](https://github.com/vivliostyle/vivliostyle.js/issues/1860)
- fix page navigation freeze with target-text reflow ([95b9303](https://github.com/vivliostyle/vivliostyle.js/commit/95b9303efd0ebf19113df91a4a80e87002ca7556)), closes [#1856](https://github.com/vivliostyle/vivliostyle.js/issues/1856)
- fix table overflow and support forced breaks inside tables ([ee2b9e2](https://github.com/vivliostyle/vivliostyle.js/commit/ee2b9e230ddb2589042d244dc92fe3ffd0820adc)), closes [#1849](https://github.com/vivliostyle/vivliostyle.js/issues/1849)
- prevent false overflow from ancestor block-end padding/border during page breaking ([a376e2b](https://github.com/vivliostyle/vivliostyle.js/commit/a376e2b864b54e181b9d760a75c80e92ce700361)), closes [#1846](https://github.com/vivliostyle/vivliostyle.js/issues/1846)
- preserve ::before/::after with view-conditional content ([d51c524](https://github.com/vivliostyle/vivliostyle.js/commit/d51c5243141804ce8b073d3d57a1c43cc9919b7a))
- Fix inline float with clear not positioned correctly near column boundary ([492a134](https://github.com/vivliostyle/vivliostyle.js/commit/492a134743995f1258989bac3cf861d79076609d)), closes [#1803](https://github.com/vivliostyle/vivliostyle.js/issues/1803)
- resolve named `@page` rule on first page when running element has child elements ([caf3d94](https://github.com/vivliostyle/vivliostyle.js/commit/caf3d944611d36e219298610bc16f23e22e69bfb)), closes [#1833](https://github.com/vivliostyle/vivliostyle.js/issues/1833)
- Use browser's native ::marker pseudo-element for list markers ([1a90b12](https://github.com/vivliostyle/vivliostyle.js/commit/1a90b1291c1ea1411e95736d92caa61f6c3dea39)), closes [#1831](https://github.com/vivliostyle/vivliostyle.js/issues/1831)
- Fix column balancing misjudging balanced columns as unbalanced ([08ce820](https://github.com/vivliostyle/vivliostyle.js/commit/08ce8203b048400638d88fa0ad5a959db119d631)), closes [#1828](https://github.com/vivliostyle/vivliostyle.js/issues/1828)
- Don't hide aside[role="doc-footnote"] unless referenced by a noteref anchor ([8bf894c](https://github.com/vivliostyle/vivliostyle.js/commit/8bf894c794679489ef2d5aa3076447cc960a201e)), closes [#1823](https://github.com/vivliostyle/vivliostyle.js/issues/1823)
- Accept legacy cmyk() as an alias for device-cmyk() ([92bfff6](https://github.com/vivliostyle/vivliostyle.js/commit/92bfff6fb6fe562c5463d91d2c4c57cb9cbda254)), closes [#1806](https://github.com/vivliostyle/vivliostyle.js/issues/1806)
- Fix float with clear not working correctly ([67056d8](https://github.com/vivliostyle/vivliostyle.js/commit/67056d8d73c34b8889c1997606c00b3ad651bbe4)), closes [#1803](https://github.com/vivliostyle/vivliostyle.js/issues/1803)
- preserve semantic footnote references for data URL src ([c0d7fc0](https://github.com/vivliostyle/vivliostyle.js/commit/c0d7fc01479e3792ca5ad2a47c3a979d9a483537)), closes [#1801](https://github.com/vivliostyle/vivliostyle.js/issues/1801)
- Fix column-rule length with page floats ([d82dde6](https://github.com/vivliostyle/vivliostyle.js/commit/d82dde665c3db3c45f459e163974f7fa098a6b0c)), closes [#1797](https://github.com/vivliostyle/vivliostyle.js/issues/1797)
- Prevent page break right after out-of-flow element at block start ([7ee9aeb](https://github.com/vivliostyle/vivliostyle.js/commit/7ee9aeb6f8855fe803e46384a8a66412f39045a1)), closes [#1775](https://github.com/vivliostyle/vivliostyle.js/issues/1775)
- Make semantic footnote inherit from source parent and simplify default footnote style ([7972319](https://github.com/vivliostyle/vivliostyle.js/commit/797231902f2349decf941fae4e8f4b1c16871fc4)), closes [#1770](https://github.com/vivliostyle/vivliostyle.js/issues/1770)
- Prevent duplicate EPUB/DPUB footnote body generation for repeated noteref targets ([c9f86b9](https://github.com/vivliostyle/vivliostyle.js/commit/c9f86b9eeeb2e106cfe60d8f3c8aa59a6dffbb6d)), closes [#1767](https://github.com/vivliostyle/vivliostyle.js/issues/1767)
- Fix wrong text-spacing behavior in list-item ([#1765](https://github.com/vivliostyle/vivliostyle.js/issues/1765)) ([b3e249f](https://github.com/vivliostyle/vivliostyle.js/commit/b3e249fe76ddaed09a9abf182212eda5b2484275)), closes [#1763](https://github.com/vivliostyle/vivliostyle.js/issues/1763)
- Improve fragmentation of multicol in page float ([#1754](https://github.com/vivliostyle/vivliostyle.js/issues/1754)) ([140d480](https://github.com/vivliostyle/vivliostyle.js/commit/140d480b9b5c8aca9784dd36283ba911edbf5b2f)), closes [#1751](https://github.com/vivliostyle/vivliostyle.js/issues/1751)
- Fix page float spacing with padding, border, and margin-bottom ([df6b5ed](https://github.com/vivliostyle/vivliostyle.js/commit/df6b5ed2fc33d12b4878a3c979454603f4de470c)), closes [#1752](https://github.com/vivliostyle/vivliostyle.js/issues/1752)
- Increase specificity for :nth(An+B of PageType) in page selectors ([d73595d](https://github.com/vivliostyle/vivliostyle.js/commit/d73595d654ae89693a08fceaee11dbaf22c1c5e0)), closes [#1736](https://github.com/vivliostyle/vivliostyle.js/issues/1736)
- Fix error on writing-mode:unset, direction:initial, etc. ([2b4a72e](https://github.com/vivliostyle/vivliostyle.js/commit/2b4a72e1ef3c1b9a44b5875d9211424ea6e3f1ff)), closes [#1741](https://github.com/vivliostyle/vivliostyle.js/issues/1741)
- Fix incorrect float positioning ([0155a71](https://github.com/vivliostyle/vivliostyle.js/commit/0155a71496e279c08a9086ae60674e84495b8b76)), closes [#1738](https://github.com/vivliostyle/vivliostyle.js/issues/1738) [#1494](https://github.com/vivliostyle/vivliostyle.js/issues/1494)
- Support footnotes and page floats inside page float areas ([35fc06d](https://github.com/vivliostyle/vivliostyle.js/commit/35fc06dd746b002d3ba173d205ecdfe57c266d19)), closes [#1675](https://github.com/vivliostyle/vivliostyle.js/issues/1675)
- Fix table fragmentation in firefox ([ab3a1cf](https://github.com/vivliostyle/vivliostyle.js/commit/ab3a1cf975a05ac0a232dfb1a43673b9527c2733)), closes [#1679](https://github.com/vivliostyle/vivliostyle.js/issues/1679)
- Fix table cell duplication and broken rowspan/colspan with footnotes ([e7d872c](https://github.com/vivliostyle/vivliostyle.js/commit/e7d872c34adda2f4bf6c5c517757f2dc5db46f63)), closes [#1663](https://github.com/vivliostyle/vivliostyle.js/issues/1663) [#1667](https://github.com/vivliostyle/vivliostyle.js/issues/1667)
- Prevent non-root multicol overflow with column-fill:auto ([9f6dbd2](https://github.com/vivliostyle/vivliostyle.js/commit/9f6dbd254219d9b78a97682b2d8a816ed10d607a)), closes [#1720](https://github.com/vivliostyle/vivliostyle.js/issues/1720)
- Fix multi-column with footnotes pagination and overflow precision handling ([444b394](https://github.com/vivliostyle/vivliostyle.js/commit/444b394280a3b5bb6478395f1ccf3d728b7e7426)), closes [#1460](https://github.com/vivliostyle/vivliostyle.js/issues/1460)
- Fix font-size with rem on root element causes wrong 1em size ([5098a0c](https://github.com/vivliostyle/vivliostyle.js/commit/5098a0ce5cd21079da6421a6692cdf90a2dadbf8)), closes [#608](https://github.com/vivliostyle/vivliostyle.js/issues/608)
- Prevent repeated page floats caused by target-counter relayout ([02a205b](https://github.com/vivliostyle/vivliostyle.js/commit/02a205bd96a3bfa7ca110c29bec76c1f9873bb5b)), closes [#1094](https://github.com/vivliostyle/vivliostyle.js/issues/1094)
- Prevent target-counter rerender from missing trailing page ([909df1e](https://github.com/vivliostyle/vivliostyle.js/commit/909df1e9ee3dfab35b9833cc9aceee62dbb932b0)), closes [#1498](https://github.com/vivliostyle/vivliostyle.js/issues/1498)
- Prevent target-counter() from assigning wrong named pages after relayout ([5a15860](https://github.com/vivliostyle/vivliostyle.js/commit/5a15860e7a91b66ea38dc5a8f7f7d17bfa54ce47)), closes [#1497](https://github.com/vivliostyle/vivliostyle.js/issues/1497)
- Avoid wrong break before anonymous block text followed by block box ([a565ca1](https://github.com/vivliostyle/vivliostyle.js/commit/a565ca17f053260c8df018370a5e81d5f4948390)), closes [#1709](https://github.com/vivliostyle/vivliostyle.js/issues/1709)
- Set `line-height: 1` on `sub` and `sup` in the default stylesheet ([ab529f8](https://github.com/vivliostyle/vivliostyle.js/commit/ab529f8ed68a0e912460ff84b7e336a942de8c75))
- Fix `all` shorthand property not working correctly ([b2982e5](https://github.com/vivliostyle/vivliostyle.js/commit/b2982e56fefb3b6508f4ba31807683506a0ad43b)), closes [#1696](https://github.com/vivliostyle/vivliostyle.js/issues/1696)
- Fix font-face deduplication ignoring font descriptors ([e268dd5](https://github.com/vivliostyle/vivliostyle.js/commit/e268dd55119573cd2e72fbde8f7b56aa742e8f28)), closes [#1691](https://github.com/vivliostyle/vivliostyle.js/issues/1691)
- Prevent infinite re-layout loop caused by target-counter()/target-text() ([dc8d2bf](https://github.com/vivliostyle/vivliostyle.js/commit/dc8d2bf6cffa1efb52b33678b84082d3698c1ed3)), closes [#1686](https://github.com/vivliostyle/vivliostyle.js/issues/1686)
- Fix blank line overlaps footnote area or overflows page area ([ccf7b16](https://github.com/vivliostyle/vivliostyle.js/commit/ccf7b1655eb401c43704bc3c4975888fdfd57f14)), closes [#1685](https://github.com/vivliostyle/vivliostyle.js/issues/1685)
- Set page-progression to the vivliostyle viewer viewport ([c33c16c](https://github.com/vivliostyle/vivliostyle.js/commit/c33c16c1b07fe253551813055cc63a87c465da27)), closes [#1681](https://github.com/vivliostyle/vivliostyle.js/issues/1681)
- Fix print layout in Firefox ([2400721](https://github.com/vivliostyle/vivliostyle.js/commit/2400721f9d80dacc18392d0de3957c42205690a3))
- Fix footnotes in flexbox and float ([3ae0824](https://github.com/vivliostyle/vivliostyle.js/commit/3ae082432c0f072259b1d8e1419c4054b8e8eae0)), closes [#1673](https://github.com/vivliostyle/vivliostyle.js/issues/1673) [#1674](https://github.com/vivliostyle/vivliostyle.js/issues/1674)
- Fix error when footnote or page float is inside page float ([203b1b4](https://github.com/vivliostyle/vivliostyle.js/commit/203b1b4e54df9fc30b25475fbe717a0268ca1bd1)), closes [#1668](https://github.com/vivliostyle/vivliostyle.js/issues/1668)
- Support nested footnotes ([0af613c](https://github.com/vivliostyle/vivliostyle.js/commit/0af613cc0bad15c4ab3e04835454d5bd98004ff5)), closes [#1352](https://github.com/vivliostyle/vivliostyle.js/issues/1352)
- Fix table cell duplication when footnotes exist ([36a91b8](https://github.com/vivliostyle/vivliostyle.js/commit/36a91b829082f68c1076cce5ed35b058c01d677c)), closes [#1663](https://github.com/vivliostyle/vivliostyle.js/issues/1663)
- Fix unexpected page break before table when footnotes exist before the table ([3f655be](https://github.com/vivliostyle/vivliostyle.js/commit/3f655be511b221636fa653198e3f5d9085168a61)), closes [#1662](https://github.com/vivliostyle/vivliostyle.js/issues/1662)
- Fix broken layout with column-fill:auto (Regression in v2.40.0) ([ebce53f](https://github.com/vivliostyle/vivliostyle.js/commit/ebce53f81e52c1c21f7ed565a04f170885816656)), closes [#1660](https://github.com/vivliostyle/vivliostyle.js/issues/1660)
- Fix footnotes in tables being ignored ([fb8983b](https://github.com/vivliostyle/vivliostyle.js/commit/fb8983bb2d221b50e905c92f48eef3bf882231d5)), closes [#438](https://github.com/vivliostyle/vivliostyle.js/issues/438)
- Fix missing last page on target-text reflow ([f268e66](https://github.com/vivliostyle/vivliostyle.js/commit/f268e669942a6f91c6d11f84a00ef02976b08f15)), closes [#1648](https://github.com/vivliostyle/vivliostyle.js/issues/1648)
- Apply text-spacing to ::footnote-call pseudo-element ([#1607](https://github.com/vivliostyle/vivliostyle.js/issues/1607)) ([f075d6a](https://github.com/vivliostyle/vivliostyle.js/commit/f075d6a803b66e162c75065c1123fa9fb7d6a79b)), closes [#868](https://github.com/vivliostyle/vivliostyle.js/issues/868)
- **react:** support React 18.2+ with flexible peer dependencies ([e2f292e](https://github.com/vivliostyle/vivliostyle.js/commit/e2f292e629f9abd3243254a9fed4124623220a6a)), closes [#1643](https://github.com/vivliostyle/vivliostyle.js/issues/1643)

# [2.40.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.39.1...v2.40.0) (2026-01-11)

### Bug Fixes

- Fix image disappearance when it does not fit in the page (Regression in v2.36.0) ([d410874](https://github.com/vivliostyle/vivliostyle.js/commit/d410874f610d645b26c95d151f8625dfbf709457)), closes [#1637](https://github.com/vivliostyle/vivliostyle.js/issues/1637)
- Fix incorrect page layout depending on Viewer window size ([8948100](https://github.com/vivliostyle/vivliostyle.js/commit/8948100765ed18c45e53c97a41e3b27d9a92506c)), closes [#1638](https://github.com/vivliostyle/vivliostyle.js/issues/1638)
- Fix incorrect page numbers during link navigation ([d4bbc40](https://github.com/vivliostyle/vivliostyle.js/commit/d4bbc408eb173ee83d35d282f92852fb6e1a70fc)), closes [#1616](https://github.com/vivliostyle/vivliostyle.js/issues/1616)
- Prevent TOC box from interfering with main content rendering ([a8454ec](https://github.com/vivliostyle/vivliostyle.js/commit/a8454ec8be4ab2d3fe0374c38290e0cf1a72d5f3)), closes [#1616](https://github.com/vivliostyle/vivliostyle.js/issues/1616)
- **react:** handle React StrictMode double-mount issue ([94dfcf9](https://github.com/vivliostyle/vivliostyle.js/commit/94dfcf9ae3967b8d58277d82422950dfbea3f1fc)), closes [#1629](https://github.com/vivliostyle/vivliostyle.js/issues/1629)

### Features

- Add device-cmyk() CSS color function support ([30db80a](https://github.com/vivliostyle/vivliostyle.js/commit/30db80a865538edc5e4ae263adfbcb2a59c030e0))

## [2.39.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.39.0...v2.39.1) (2025-12-27)

### Bug Fixes

- Fix text disappearance when multi-column box is broken across pages ([a23d2f8](https://github.com/vivliostyle/vivliostyle.js/commit/a23d2f8ecd44e263681458496264b6f6bb12388d)), closes [#1625](https://github.com/vivliostyle/vivliostyle.js/issues/1625)

# [2.39.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.38.0...v2.39.0) (2025-12-25)

### Features

- Support CSS :nth-child(An+B of S) selectors ([820ce29](https://github.com/vivliostyle/vivliostyle.js/commit/820ce290de1905595ff296b24093b8e2f3e8514b)), closes [#1488](https://github.com/vivliostyle/vivliostyle.js/issues/1488)
- Support CSS :nth(An+B of C) page selector ([fa2b365](https://github.com/vivliostyle/vivliostyle.js/commit/fa2b365cf9840815c4a4268d5b3e8746293800b8)), closes [#1621](https://github.com/vivliostyle/vivliostyle.js/issues/1621)

# [2.38.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.37.0...v2.38.0) (2025-12-18)

### Bug Fixes

- Fix `column-fill: auto` handling in multi-column elements ([0e2673f](https://github.com/vivliostyle/vivliostyle.js/commit/0e2673f5ae414e2ffddab5764e0d329f52acf57c)), closes [#1618](https://github.com/vivliostyle/vivliostyle.js/issues/1618) [#1580](https://github.com/vivliostyle/vivliostyle.js/issues/1580)

### Features

- Support CSS initial-letter property ([d520994](https://github.com/vivliostyle/vivliostyle.js/commit/d520994aab0c56c22babfba80b660eead9f4be35)), closes [#1491](https://github.com/vivliostyle/vivliostyle.js/issues/1491)

# [2.37.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.36.4...v2.37.0) (2025-12-14)

### Bug Fixes

- Avoid infinite page break loop caused by clear + break-before ([89a537b](https://github.com/vivliostyle/vivliostyle.js/commit/89a537bad617b930af6f2945ddc9a73ec9bf06cd)), closes [#1608](https://github.com/vivliostyle/vivliostyle.js/issues/1608)
- Respect default line-height preference setting ([75fad37](https://github.com/vivliostyle/vivliostyle.js/commit/75fad37aee6ef60f4285ea349f8fffbd7fa4f3fb))
- Stop treating CSS "ex" unit as 1/2 em ([09f7fdd](https://github.com/vivliostyle/vivliostyle.js/commit/09f7fdd895a65470fb88e8d8ed4ee3085f32ab14))

### Features

- Do not load MathJax unless specified in the document ([4e6a06d](https://github.com/vivliostyle/vivliostyle.js/commit/4e6a06d74790fc37b3708cc437ae73c8029e7f81)), closes [#1501](https://github.com/vivliostyle/vivliostyle.js/issues/1501)
- Implement @ counter-style ([#1600](https://github.com/vivliostyle/vivliostyle.js/issues/1600)) ([3e5ab8c](https://github.com/vivliostyle/vivliostyle.js/commit/3e5ab8cd5af6842f77c7e5112d98c926c89f729f)), closes [#731](https://github.com/vivliostyle/vivliostyle.js/issues/731)
- Support CSS ::marker pseudo-element and improve list-style properties ([eac16de](https://github.com/vivliostyle/vivliostyle.js/commit/eac16de9f8acc0f94e1806b737c61742dd01c56c)), closes [#732](https://github.com/vivliostyle/vivliostyle.js/issues/732)

## [2.36.4](https://github.com/vivliostyle/vivliostyle.js/compare/v2.36.3...v2.36.4) (2025-12-02)

### Bug Fixes

- Footnotes caused "TypeError: Cannot read properties of null" (Regression in v2.36.3) ([7d02415](https://github.com/vivliostyle/vivliostyle.js/commit/7d024157c6295d3fbaf69a856cfb7d8dc02c487f))

## [2.36.3](https://github.com/vivliostyle/vivliostyle.js/compare/v2.36.2...v2.36.3) (2025-12-01)

### Bug Fixes

- Adjust font-size and line-height to prevent text overflow due to sub-pixel rounding errors ([93b5fbe](https://github.com/vivliostyle/vivliostyle.js/commit/93b5fbef88e8916e7f0208ed49663080f34a2209)), closes [#1590](https://github.com/vivliostyle/vivliostyle.js/issues/1590)
- Disable column-fill balance during leader calculation ([#1598](https://github.com/vivliostyle/vivliostyle.js/issues/1598)) ([9fd9883](https://github.com/vivliostyle/vivliostyle.js/commit/9fd988375df8c13070288c5846ac5d5fe89d103e))
- Images with loading="lazy" attribute cause Vivliostyle.js to freeze ([fd15212](https://github.com/vivliostyle/vivliostyle.js/commit/fd152125a802c878ab15105f2069309b50d63c1c)), closes [#1589](https://github.com/vivliostyle/vivliostyle.js/issues/1589)
- ToC menu may not work ([fbec5d0](https://github.com/vivliostyle/vivliostyle.js/commit/fbec5d0c9b36fe3aaf0fd58b6d5abe54115935a7)), closes [#1591](https://github.com/vivliostyle/vivliostyle.js/issues/1591)
- workaround for Safari/WebKit(< 26.2) bug on column-count:1 ([3dc323f](https://github.com/vivliostyle/vivliostyle.js/commit/3dc323f39ff0d86dda28ca12014417a2f6191968))

## [2.36.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.36.1...v2.36.2) (2025-11-19)

### Bug Fixes

- Fix isUsingBrowserColumnBreaking called with null ([7804f58](https://github.com/vivliostyle/vivliostyle.js/commit/7804f587a6bb35d5e6463ceb00fcf6a09cbcb9a5)), closes [#1586](https://github.com/vivliostyle/vivliostyle.js/issues/1586)

## [2.36.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.36.0...v2.36.1) (2025-11-18)

### Bug Fixes

- Fix float layout problem (Regression in v2.36.0) ([3d05aa5](https://github.com/vivliostyle/vivliostyle.js/commit/3d05aa5f9536d2e106b39d4e4997a3916cc7b5b5)), closes [#1584](https://github.com/vivliostyle/vivliostyle.js/issues/1584)
- Fix leader() width calculation when base text spans multiple lines ([6816d61](https://github.com/vivliostyle/vivliostyle.js/commit/6816d61b434841f623d0761e139e23b4fca1f521))
- Support leader() in ::before pseudo-elements ([815087e](https://github.com/vivliostyle/vivliostyle.js/commit/815087ee1d39c830a370d9dad5989c70a434a696))

# [2.36.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.35.0...v2.36.0) (2025-11-14)

### Bug Fixes

- CSS break-before may cause wrong layout in print (Regression in v2.34.1) ([30765e1](https://github.com/vivliostyle/vivliostyle.js/commit/30765e1736fdca87b7580ddf5695ee3cd28433c1)), closes [#1572](https://github.com/vivliostyle/vivliostyle.js/issues/1572)
- Enable column-fill: auto in non-root multi-column elements ([7dc9d25](https://github.com/vivliostyle/vivliostyle.js/commit/7dc9d25653b2f9b81a7ae95c673304e45e61b1e6))
- Fix float behavior in non-root multi-column elements ([ca6d021](https://github.com/vivliostyle/vivliostyle.js/commit/ca6d021ec37b2fa7819324865133cafff5c1f71b))
- Fix float clear bug in vertical writing mode ([1dbee96](https://github.com/vivliostyle/vivliostyle.js/commit/1dbee96340df32a12bb4c4c30bc919d4776328c5)), closes [#1565](https://github.com/vivliostyle/vivliostyle.js/issues/1565)
- Fix forced page breaks specified on table rows or cells not working ([ff04a75](https://github.com/vivliostyle/vivliostyle.js/commit/ff04a7537385efa99f2e727d0bcacb73268c3aeb)), closes [#1492](https://github.com/vivliostyle/vivliostyle.js/issues/1492)
- fix: Workaround for overflow caused by forced column breaks in non-root multi-column elements ([252ef0d](https://github.com/vivliostyle/vivliostyle.js/commit/252ef0d08ab081f95d6837c59a5b2754bd6f2fb7))
- Improve page/column breaking in tables ([e11920a](https://github.com/vivliostyle/vivliostyle.js/commit/e11920ac59fbc5be3c56729b1e8ba202f8e39594))
- Improve page/column breaking using browser multi-column feature ([4dc400c](https://github.com/vivliostyle/vivliostyle.js/commit/4dc400cd7f07ee1adfb9578162a3919ca8e1d9e3))
- Improve performance for very long text block across pages ([9a18a25](https://github.com/vivliostyle/vivliostyle.js/commit/9a18a2597afdcf73b26a014b593e2be8ce59ca8d)), closes [#1256](https://github.com/vivliostyle/vivliostyle.js/issues/1256)
- Respect inline elements in leader ([#1577](https://github.com/vivliostyle/vivliostyle.js/issues/1577)) ([cda61d4](https://github.com/vivliostyle/vivliostyle.js/commit/cda61d4aa316bbd4ac8b3e08b95a1e4021526a5b))

### Features

- Implement target-text() ([#1575](https://github.com/vivliostyle/vivliostyle.js/issues/1575)) ([f397b44](https://github.com/vivliostyle/vivliostyle.js/commit/f397b44a1c6c0e7c17050bce8233406688e7e2ec)), closes [#1544](https://github.com/vivliostyle/vivliostyle.js/issues/1544)
- **react:** Upgrade React to 19 and Storybook to 9 ([169dbc0](https://github.com/vivliostyle/vivliostyle.js/commit/169dbc07522e8ead0fb848c0c93f1dd5a92fd9a2)), closes [#1568](https://github.com/vivliostyle/vivliostyle.js/issues/1568)

# [2.35.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.34.1...v2.35.0) (2025-09-18)

### Bug Fixes

- Fix accessibility problem in output PDF (failed to read aloud) ([b5a04a7](https://github.com/vivliostyle/vivliostyle.js/commit/b5a04a7a1e8756b5c94f725f1e784e51e8c9f8ec)), closes [#1555](https://github.com/vivliostyle/vivliostyle.js/issues/1555)
- Fix margin-block-start ignored on block with forced page break after clearing a page float ([656891a](https://github.com/vivliostyle/vivliostyle.js/commit/656891a1d6e7d457b974d1931b63955f67b37633)), closes [#1557](https://github.com/vivliostyle/vivliostyle.js/issues/1557)
- Top page float should not absorb margin/border/padding of the block below (Regression in v2.33.0) ([ba6f670](https://github.com/vivliostyle/vivliostyle.js/commit/ba6f6701aa88c9ad46b1a259c0ab48f981c5ba39)), closes [#1071](https://github.com/vivliostyle/vivliostyle.js/issues/1071) [#1075](https://github.com/vivliostyle/vivliostyle.js/issues/1075) [#1519](https://github.com/vivliostyle/vivliostyle.js/issues/1519)

### Features

- Support clear:left/right/inline-start/inline-end/both for page floats ([6b69026](https://github.com/vivliostyle/vivliostyle.js/commit/6b69026e1c908052442465c9804785e4d867e5b3)), closes [#1550](https://github.com/vivliostyle/vivliostyle.js/issues/1550) [#1549](https://github.com/vivliostyle/vivliostyle.js/issues/1549)
- Support clear:page/column/region for clearing page floats ([9fa3341](https://github.com/vivliostyle/vivliostyle.js/commit/9fa3341e530a3eb65791f8d2d446ac12b2b9cce0)), closes [#1551](https://github.com/vivliostyle/vivliostyle.js/issues/1551)

## [2.34.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.34.0...v2.34.1) (2025-08-11)

### Bug Fixes

- Fix broken internal links in output PDF (workaround for Chromium>=138 bug) ([526179c](https://github.com/vivliostyle/vivliostyle.js/commit/526179c203702b58000d871a317c7d47bafd0bf8)), closes [#1541](https://github.com/vivliostyle/vivliostyle.js/issues/1541)

# [2.34.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.33.2...v2.34.0) (2025-08-01)

### Bug Fixes

- Fix incorrect positioning in page area with page padding ([ee4f59b](https://github.com/vivliostyle/vivliostyle.js/commit/ee4f59bfcf1cb6b1d538fe18bcf1c30f8e800331)), closes [#1447](https://github.com/vivliostyle/vivliostyle.js/issues/1447)
- Fix page-margin box image size with `box-sizing: border-box` ([df65d6d](https://github.com/vivliostyle/vivliostyle.js/commit/df65d6db8c5fc1c4c7c763aa5761dd424e1e4ce1)), closes [#1535](https://github.com/vivliostyle/vivliostyle.js/issues/1535)
- Fix page-margin boxes overlapping issue when center width is auto and left or right one is fixed ([2145a89](https://github.com/vivliostyle/vivliostyle.js/commit/2145a89f144da3ce6bcdff9a81ba5ef8fc0e41d2)), closes [#1538](https://github.com/vivliostyle/vivliostyle.js/issues/1538)

### Features

- Improve CSS properties support for page context and page-margin boxes ([341571a](https://github.com/vivliostyle/vivliostyle.js/commit/341571af37380da37e4e4e728983f666d5bdd7fd)), closes [#1473](https://github.com/vivliostyle/vivliostyle.js/issues/1473)
- Support `fit-content` / `min-content` / `max-content` sizing values on page-margin boxes ([9633a1f](https://github.com/vivliostyle/vivliostyle.js/commit/9633a1f15d08260b20f0c64437ccee48e9c9bf96)), closes [#1520](https://github.com/vivliostyle/vivliostyle.js/issues/1520)
- Support GitHub Gist URL with fragment as source file ([854f361](https://github.com/vivliostyle/vivliostyle.js/commit/854f36108f3de8f6365615482a9fbc565f90fda5))

## [2.33.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.33.1...v2.33.2) (2025-06-30)

### Bug Fixes

- Fix margin-inline-start/end on at-page not working (Regression in v2.33.1) ([e868812](https://github.com/vivliostyle/vivliostyle.js/commit/e868812d0a644005ec44b4cbc21abb48a6e90c88)), closes [#1531](https://github.com/vivliostyle/vivliostyle.js/issues/1531) [#1530](https://github.com/vivliostyle/vivliostyle.js/issues/1530)

## [2.33.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.33.0...v2.33.1) (2025-06-26)

### Bug Fixes

- Fix cascading between _-inside/outside and _-inline-start/end properties ([7fd5cfc](https://github.com/vivliostyle/vivliostyle.js/commit/7fd5cfc35bc3a52abdad9ef18f972b450b56b303)), closes [#1529](https://github.com/vivliostyle/vivliostyle.js/issues/1529)

# [2.33.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.32.1...v2.33.0) (2025-06-25)

### Bug Fixes

- Fix EPUB footnote (epub:type="footnote") not working (Regression in v2.31.2) ([3190e39](https://github.com/vivliostyle/vivliostyle.js/commit/3190e391cd82a2e5950722beb5ad076b37c37db1)), closes [#1461](https://github.com/vivliostyle/vivliostyle.js/issues/1461) [#1521](https://github.com/vivliostyle/vivliostyle.js/issues/1521)
- Fix Vivliostyle Viewer TOC links not working with data URL HTML ([8cb927f](https://github.com/vivliostyle/vivliostyle.js/commit/8cb927fffa3718be2cf869aae094a3aef6e8014c)), closes [#1496](https://github.com/vivliostyle/vivliostyle.js/issues/1496)
- Prevent 404 error for META-INF/encryption.xml when EPUB OPF file is directly specified ([b56a03f](https://github.com/vivliostyle/vivliostyle.js/commit/b56a03ff207b8d16365ba76252ad7f75d6a0c34f)), closes [#1523](https://github.com/vivliostyle/vivliostyle.js/issues/1523)

### Features

- Add page spread inside/outside support for CSS margin, float, etc. properties ([3e7eb1c](https://github.com/vivliostyle/vivliostyle.js/commit/3e7eb1c1112c53fee60e33d1a6dac8dc08113e45)), closes [#1508](https://github.com/vivliostyle/vivliostyle.js/issues/1508)

## [2.32.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.32.0...v2.32.1) (2025-06-10)

### Bug Fixes

- Avoid error in older browsers not supporting `:has()` selector ([b7f88fc](https://github.com/vivliostyle/vivliostyle.js/commit/b7f88fc6a820217562d732ae5ffd444382cf8e3e)), closes [#1509](https://github.com/vivliostyle/vivliostyle.js/issues/1509)
- Fix :blank page selector misapplied to next page using target-counter() ([325cfba](https://github.com/vivliostyle/vivliostyle.js/commit/325cfbae9c473595185ac49f46acbeb433b2c3ef)), closes [#1513](https://github.com/vivliostyle/vivliostyle.js/issues/1513)
- Set print-color-adjust:exact to avoid background graphics from being removed ([3d736a3](https://github.com/vivliostyle/vivliostyle.js/commit/3d736a395e4e2a344091a51e91fde2fccb6532d7))

# [2.32.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.31.2...v2.32.0) (2025-05-08)

### Bug Fixes

- Do not ignore prefixed CSS properties such as -webkit-line-clamp ([fdf4290](https://github.com/vivliostyle/vivliostyle.js/commit/fdf4290f0d84aa130302e3421d34ed07eb78b924)), closes [#1489](https://github.com/vivliostyle/vivliostyle.js/issues/1489)
- Fix table fragmentation problem overflowing page area ([79b8689](https://github.com/vivliostyle/vivliostyle.js/commit/79b8689a7e229d3421dba256e3703b859077aaa6)), closes [#1475](https://github.com/vivliostyle/vivliostyle.js/issues/1475)
- **viewer:** Do not remove console output in vivliostyle-viewer.js ([216181a](https://github.com/vivliostyle/vivliostyle.js/commit/216181acb4f85b18d565306fcbd36549ab5589ae))

### Features

- Add crop-marks-line-color property for at-page rule ([ced404a](https://github.com/vivliostyle/vivliostyle.js/commit/ced404a99a7f1e4766e7e740b1f3327083d71dd1)), closes [#1502](https://github.com/vivliostyle/vivliostyle.js/issues/1502)
- Support CSS font descriptors: size-adjust, ascent-override, etc. ([2b024e8](https://github.com/vivliostyle/vivliostyle.js/commit/2b024e80dd5649e1e0aaaade8d0eacf802aa2dc2)), closes [#1478](https://github.com/vivliostyle/vivliostyle.js/issues/1478) [#1484](https://github.com/vivliostyle/vivliostyle.js/issues/1484)

## [2.31.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.31.1...v2.31.2) (2025-04-07)

### Bug Fixes

- Error with `@-epubx-page-master { writing-mode: vertical-rl; … }` ([64d8180](https://github.com/vivliostyle/vivliostyle.js/commit/64d818004de50f14789040b9e10ad10c4bf59c71)), closes [#1470](https://github.com/vivliostyle/vivliostyle.js/issues/1470)
- Fix multi-column balancing ([b947545](https://github.com/vivliostyle/vivliostyle.js/commit/b947545efa3b2b7ffde7ceef7a67405b23b6486e)), closes [#1451](https://github.com/vivliostyle/vivliostyle.js/issues/1451)
- Fix table layout bugs on page/column break inside rowspanning cells ([d7dc893](https://github.com/vivliostyle/vivliostyle.js/commit/d7dc893bd9a49bad99e3172f5b2dad99b1cf85f4)), closes [#1458](https://github.com/vivliostyle/vivliostyle.js/issues/1458)
- Fix table layout problem with table-cells across pages ([ec4ad5a](https://github.com/vivliostyle/vivliostyle.js/commit/ec4ad5aacbc08a77ba8411b9f798e538b44e310d)), closes [#980](https://github.com/vivliostyle/vivliostyle.js/issues/980)
- Prevent wrong break at span with horizontal writing mode in vertical writing mode ([9e9123d](https://github.com/vivliostyle/vivliostyle.js/commit/9e9123ddb72d4919c3c34475d52462e2c46cf0f1)), closes [#1459](https://github.com/vivliostyle/vivliostyle.js/issues/1459)
- Replace XMLHttpRequest with fetch API ([7fb4a3d](https://github.com/vivliostyle/vivliostyle.js/commit/7fb4a3d8350a07c5e94c40a807a86b21a3987c2e))

## [2.31.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.31.0...v2.31.1) (2025-03-01)

### Bug Fixes

- Do not remove table top border with thead and bottom border with tfoot at page break ([02507b9](https://github.com/vivliostyle/vivliostyle.js/commit/02507b9dafacda7b7e62beee11c496c72597c5e9))
- Fix `break-inside: avoid` ignored in table cells ([cf3d911](https://github.com/vivliostyle/vivliostyle.js/commit/cf3d91189c2f0dcca24c35506bd3a6d920fb2bb1)), closes [#1452](https://github.com/vivliostyle/vivliostyle.js/issues/1452)
- Fix auto spread view behavior when page size changes ([0fef05e](https://github.com/vivliostyle/vivliostyle.js/commit/0fef05e7a18ed94650f987c999a26b646b077707))
- Fix incorrect column balancing in vertical writing mode ([520d8df](https://github.com/vivliostyle/vivliostyle.js/commit/520d8df2c9f2035f62b0e51f10a8dd02f4152baa)), closes [#1451](https://github.com/vivliostyle/vivliostyle.js/issues/1451)
- Fix named page not applied after a spread break ([a71699a](https://github.com/vivliostyle/vivliostyle.js/commit/a71699a2e09226c05f9720f3c75b802cca6d0663)), closes [#1450](https://github.com/vivliostyle/vivliostyle.js/issues/1450)

# [2.31.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.30.8...v2.31.0) (2025-01-17)

### Features

- Support extended CSS Page float values such as `float: top right` ([8f8b0cc](https://github.com/vivliostyle/vivliostyle.js/commit/8f8b0cc56cd787bc13e5f014839480c7b95512ce)), closes [#543](https://github.com/vivliostyle/vivliostyle.js/issues/543)
- support logical values for CSS clear property ([f9751ba](https://github.com/vivliostyle/vivliostyle.js/commit/f9751ba980ef8945102b1f26c4cc90fbd6e331ab))

## [2.30.8](https://github.com/vivliostyle/vivliostyle.js/compare/v2.30.7...v2.30.8) (2025-01-10)

### Bug Fixes

- fix broken table layout when table row has id attribute ([63b91aa](https://github.com/vivliostyle/vivliostyle.js/commit/63b91aa6c889bca1658f571f81f75960932f292f)), closes [#1439](https://github.com/vivliostyle/vivliostyle.js/issues/1439)
- fix calc() not working for unitless values ([91bbadc](https://github.com/vivliostyle/vivliostyle.js/commit/91bbadcf4e07c3615a05b4d8e99f99f905de44db)), closes [#1442](https://github.com/vivliostyle/vivliostyle.js/issues/1442)
- fix named page not applied at first page with running element ([7102c4b](https://github.com/vivliostyle/vivliostyle.js/commit/7102c4b0a5c2773f3d5c5f2fe86317dc2e2b325d)), closes [#1405](https://github.com/vivliostyle/vivliostyle.js/issues/1405)
- fix wrong cascading with -webkit-box-sizing and box-sizing ([5c9b401](https://github.com/vivliostyle/vivliostyle.js/commit/5c9b401c8992b222fa7768f17af3d3d33fe48b92)), closes [#1427](https://github.com/vivliostyle/vivliostyle.js/issues/1427)
- prevent running elements and absolutely positioned elements from being broken ([651065e](https://github.com/vivliostyle/vivliostyle.js/commit/651065ef4950d294a1ab769bdd51f0c41216a0ee)), closes [#1430](https://github.com/vivliostyle/vivliostyle.js/issues/1430)
- prevent wrong page/column break at ruby ([25ab417](https://github.com/vivliostyle/vivliostyle.js/commit/25ab417af055ccb744e07ebaf74d7f68bd66ef29)), closes [#1401](https://github.com/vivliostyle/vivliostyle.js/issues/1401)
- Table cell with rowspan may disappear after page break ([690b3de](https://github.com/vivliostyle/vivliostyle.js/commit/690b3deb08c3302adf17ff2843ddae83b798dff3)), closes [#1403](https://github.com/vivliostyle/vivliostyle.js/issues/1403)
- Text-decoration-line should not be skipped at space inserted by text-spacing ([ea465b6](https://github.com/vivliostyle/vivliostyle.js/commit/ea465b615be748d3a671fc85058b558f6afd114e)), closes [#1061](https://github.com/vivliostyle/vivliostyle.js/issues/1061)

## [2.30.7](https://github.com/vivliostyle/vivliostyle.js/compare/v2.30.6...v2.30.7) (2024-11-27)

### Bug Fixes

- Float box may appear twice at page break (Regression in v2.30.5) ([4d7caa5](https://github.com/vivliostyle/vivliostyle.js/commit/4d7caa5b6fe783e7fe58a391b7d5df9d81344e96)), closes [#1422](https://github.com/vivliostyle/vivliostyle.js/issues/1422)
- prevent breaking inside SVG ([f58e457](https://github.com/vivliostyle/vivliostyle.js/commit/f58e4570d666300e03c6627408b327ed1929e5d8)), closes [#1406](https://github.com/vivliostyle/vivliostyle.js/issues/1406)
- prevent wrong break at beginning of paragraph ([3cfca03](https://github.com/vivliostyle/vivliostyle.js/commit/3cfca030b428d74f984621942b9177ad4c8ee1cc)), closes [#1401](https://github.com/vivliostyle/vivliostyle.js/issues/1401)

## [2.30.6](https://github.com/vivliostyle/vivliostyle.js/compare/v2.30.5...v2.30.6) (2024-11-17)

### Bug Fixes

- Broken text layout at page break when ruby-text font size is larger than usual ([2bb4d0e](https://github.com/vivliostyle/vivliostyle.js/commit/2bb4d0e2343734421f5082849e692d17846b4eee)), closes [#1401](https://github.com/vivliostyle/vivliostyle.js/issues/1401)
- Broken text layout at page/column break caused by inline SVG ([ecb01ef](https://github.com/vivliostyle/vivliostyle.js/commit/ecb01efed0e75499b3c6dd2e6abae6be46e96ab6)), closes [#1406](https://github.com/vivliostyle/vivliostyle.js/issues/1406)
- error in react/storybook ([7e947f9](https://github.com/vivliostyle/vivliostyle.js/commit/7e947f9b00a554c1d2b209ddd5077f047e2d2523)), closes [#1419](https://github.com/vivliostyle/vivliostyle.js/issues/1419)
- Improve epub:noteref/footnote support ([6c894e7](https://github.com/vivliostyle/vivliostyle.js/commit/6c894e75b27c19578e0ccd03d591ba93c0629fe9)), closes [sample.xhtml#fn1](https://github.com/sample.xhtml/issues/fn1)
- Make Arabic letters look connected before and after break at soft hyphen ([03bc5ea](https://github.com/vivliostyle/vivliostyle.js/commit/03bc5ea3c5467b27de7ca0a76721ae845415e308)), closes [#1414](https://github.com/vivliostyle/vivliostyle.js/issues/1414)
- text-autospace should not put space glyph in PDF ([bc3346f](https://github.com/vivliostyle/vivliostyle.js/commit/bc3346fd49f9b73ff760aa096c8bd88f04e78477)), closes [#1411](https://github.com/vivliostyle/vivliostyle.js/issues/1411)

## [2.30.5](https://github.com/vivliostyle/vivliostyle.js/compare/v2.30.4...v2.30.5) (2024-10-20)

### Bug Fixes

- "Failed to parse stylesheet" warning (Firefox and Safari) ([0b57769](https://github.com/vivliostyle/vivliostyle.js/commit/0b57769eba89705611b1cf0a5463fb366cc75a73))
- CSS counter-increment and counter-reset should be ignored for elements with `display: none` ([5ed23e8](https://github.com/vivliostyle/vivliostyle.js/commit/5ed23e869f98417aafe1593bb34ad6a0afca3520)), closes [#1385](https://github.com/vivliostyle/vivliostyle.js/issues/1385)
- CSS counter-reset scoping problem ([100c101](https://github.com/vivliostyle/vivliostyle.js/commit/100c101e1a62728e62202aff1a797e2adc9ab729)), closes [#1389](https://github.com/vivliostyle/vivliostyle.js/issues/1389)
- CSS direction property ignored on margin boxes ([61719eb](https://github.com/vivliostyle/vivliostyle.js/commit/61719eb4b540362ddc80469f32f88a2379752c4f)), closes [#1393](https://github.com/vivliostyle/vivliostyle.js/issues/1393)
- CSS implicit list-item counter ([56941e5](https://github.com/vivliostyle/vivliostyle.js/commit/56941e5f7706ec68639c711e55a961b168a00115)), closes [#1391](https://github.com/vivliostyle/vivliostyle.js/issues/1391)
- Float box inside inline element disappeared at page break ([6805ff9](https://github.com/vivliostyle/vivliostyle.js/commit/6805ff992c128f0beadbb1c4f11fcc2d8a3a0660)), closes [#1383](https://github.com/vivliostyle/vivliostyle.js/issues/1383)
- Prevent "A network error occurred." in console when using web fonts ([5cd0afc](https://github.com/vivliostyle/vivliostyle.js/commit/5cd0afca5d09257a9ab6cb613dfd85ecd38b66c9))
- **viewer:** Deprecated meta tag "apple-mobile-web-app-capable" ([d1a23a4](https://github.com/vivliostyle/vivliostyle.js/commit/d1a23a4262b6235be44b0ebf49313deedc1402b4))
- writing-mode on `@page` not inherited properly to margin boxes ([c5f8eb9](https://github.com/vivliostyle/vivliostyle.js/commit/c5f8eb90cd6dc741c540b9703658da42e4a47969)), closes [#1392](https://github.com/vivliostyle/vivliostyle.js/issues/1392)
- Wrong processing order of counter-set and counter-increment ([d1ca8cd](https://github.com/vivliostyle/vivliostyle.js/commit/d1ca8cd9645ac3c6a958c278bbb3d05fdf2662fe)), closes [#1390](https://github.com/vivliostyle/vivliostyle.js/issues/1390)

## [2.30.4](https://github.com/vivliostyle/vivliostyle.js/compare/v2.30.3...v2.30.4) (2024-08-20)

### Bug Fixes

- Chromium's standard CSS zoom support check ([469c2e8](https://github.com/vivliostyle/vivliostyle.js/commit/469c2e8052e8c680be554429a44d276ece3a6fe1))

## [2.30.3](https://github.com/vivliostyle/vivliostyle.js/compare/v2.30.2...v2.30.3) (2024-08-19)

### Bug Fixes

- Viewer page display size is abnormally reduced and layout is broken with Chrome 128 ([cd4f25e](https://github.com/vivliostyle/vivliostyle.js/commit/cd4f25e8e70446f3bfb588f5b679d12600ef763b)), closes [#1370](https://github.com/vivliostyle/vivliostyle.js/issues/1370)

## [2.30.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.30.1...v2.30.2) (2024-07-21)

### Bug Fixes

- `-adapt-template: footnote` should work for "user-agent.xml#footnote" ([2b2aa83](https://github.com/vivliostyle/vivliostyle.js/commit/2b2aa835ea6ac49bf3c7e327f6edb92f132213a1))
- `epub:type="footnote"` on non-`aside` element should not cause footnote layout ([1f21f56](https://github.com/vivliostyle/vivliostyle.js/commit/1f21f56eea9fcf3f498444cc866d639496e6c35a)), closes [#1363](https://github.com/vivliostyle/vivliostyle.js/issues/1363)
- Attribute selectors with wildcard namespace not worked ([b7c45f7](https://github.com/vivliostyle/vivliostyle.js/commit/b7c45f7e39010a1f1dc1895de8787b5f7de4a90d))
- Browser-native MathML should be enabled when MathJax is not loaded ([c1a760e](https://github.com/vivliostyle/vivliostyle.js/commit/c1a760e30db8d0e54bdb49923bd3e99367e985ab))
- Flexbox not working on page floats (Regression in v2.28.0) ([eb4b6e1](https://github.com/vivliostyle/vivliostyle.js/commit/eb4b6e12bad0c76fbdba0e5c7e82df040e24052b)), closes [#1354](https://github.com/vivliostyle/vivliostyle.js/issues/1354)
- unsupported nested media rule causes subsequent rules to fail ([6098105](https://github.com/vivliostyle/vivliostyle.js/commit/6098105b2b386ad0dc70b533bc2bbada9f783016)), closes [#1360](https://github.com/vivliostyle/vivliostyle.js/issues/1360)

## [2.30.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.30.0...v2.30.1) (2024-06-14)

### Bug Fixes

- InvalidNodeTypeError may happen during table pagination (Regression in v2.30.0) ([9c1db41](https://github.com/vivliostyle/vivliostyle.js/commit/9c1db4118be43b8c0b6b26bce26e1482049dea8b)), closes [#1345](https://github.com/vivliostyle/vivliostyle.js/issues/1345)

# [2.30.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.29.0...v2.30.0) (2024-06-04)

### Bug Fixes

- Images with percentage height cause page overflow ([f5192f7](https://github.com/vivliostyle/vivliostyle.js/commit/f5192f7fbb7cbaa3f7efe9d6891cd222c5a5955f)), closes [#1335](https://github.com/vivliostyle/vivliostyle.js/issues/1335)
- Images with width and height specified causes page overflow ([abb8f78](https://github.com/vivliostyle/vivliostyle.js/commit/abb8f78b8ea703119a9edbf70ed5f926fa3d744d)), closes [#1343](https://github.com/vivliostyle/vivliostyle.js/issues/1343)
- Images with width and height specified may dissapear in print ([985095f](https://github.com/vivliostyle/vivliostyle.js/commit/985095f4ca84fadf8d5f484685f0f78af3f3fdd0)), closes [#1321](https://github.com/vivliostyle/vivliostyle.js/issues/1321)
- internal use of `class="table-cell-container"` may conflict with author/user's use ([83c443e](https://github.com/vivliostyle/vivliostyle.js/commit/83c443e1085076652e5d22c5184f32823097bb70))
- Page breaks not made between some inline elements such as images ([4380055](https://github.com/vivliostyle/vivliostyle.js/commit/438005535c2778d0116666335bbeb15dafbdbbd4)), closes [#1319](https://github.com/vivliostyle/vivliostyle.js/issues/1319) [#1051](https://github.com/vivliostyle/vivliostyle.js/issues/1051)
- running element page counter incorrect ([#1327](https://github.com/vivliostyle/vivliostyle.js/issues/1327)) ([8c390b8](https://github.com/vivliostyle/vivliostyle.js/commit/8c390b8b1690d1ecbe4d72cb775085c96929b7d6)), closes [#1325](https://github.com/vivliostyle/vivliostyle.js/issues/1325)
- table pagination problem ([09e472d](https://github.com/vivliostyle/vivliostyle.js/commit/09e472dc7768e10c798ac0c6db8e8d9b25b0c426)), closes [#1326](https://github.com/vivliostyle/vivliostyle.js/issues/1326)
- The windows environment failed to yarn dev ([#1337](https://github.com/vivliostyle/vivliostyle.js/issues/1337)) ([20fee03](https://github.com/vivliostyle/vivliostyle.js/commit/20fee03dd00c1be0898671c9fef94eb7260751ee))
- TypeError occurs when `:has(+ …)` is used with universal or root selector ([d124d62](https://github.com/vivliostyle/vivliostyle.js/commit/d124d62d2117b16d831eba97abc92707f7b07d7e)), closes [#1341](https://github.com/vivliostyle/vivliostyle.js/issues/1341)

### Features

- add i18n zh_cn ([79b4d06](https://github.com/vivliostyle/vivliostyle.js/commit/79b4d06ab8c1a25a4e8a097ed3b618bf23dee46c))
- **i18n:zh_CN:** add Chinese translation ([b20e712](https://github.com/vivliostyle/vivliostyle.js/commit/b20e712f99498871b0c7380f2579fd6089e7fe49))
- **viewer:** UI Chinese language support (zh-Hans, zh-Hant) ([29dc959](https://github.com/vivliostyle/vivliostyle.js/commit/29dc959e8db34816a46dacd6e2e81c1b07e6b645))

# [2.29.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.28.1...v2.29.0) (2024-05-03)

### Bug Fixes

- CSS font descriptors wrongly validated as font properties ([44f63fa](https://github.com/vivliostyle/vivliostyle.js/commit/44f63fa68aa3feec7afaa9cc44cf5c7dcc09d1a2)), closes [#1307](https://github.com/vivliostyle/vivliostyle.js/issues/1307)
- layout precision problem on float boxes ([a561a32](https://github.com/vivliostyle/vivliostyle.js/commit/a561a320a191b135e8868bc063f2ebd2ca4f7092)), closes [#1312](https://github.com/vivliostyle/vivliostyle.js/issues/1312)
- Named page wrongly applied to blank pages ([07b6a24](https://github.com/vivliostyle/vivliostyle.js/commit/07b6a24d6be084314511cea8c065eca0cca4be5a)), closes [#1309](https://github.com/vivliostyle/vivliostyle.js/issues/1309)
- text-spacing-trim may not work properly between different font sizes ([2fd345d](https://github.com/vivliostyle/vivliostyle.js/commit/2fd345d05634352074241ff79db7ad78161ca8f6)), closes [#1302](https://github.com/vivliostyle/vivliostyle.js/issues/1302)
- Unnecessary page break at footnote or page bottom float ([6e4e367](https://github.com/vivliostyle/vivliostyle.js/commit/6e4e3673077ed4f8d4d881387193e70d8d006fe3)), closes [#1311](https://github.com/vivliostyle/vivliostyle.js/issues/1311)
- Wrong handling of shorthand properties with variables in conditional rules ([a26d179](https://github.com/vivliostyle/vivliostyle.js/commit/a26d179b27de4a954f72b07530d18e3e409c8e26)), closes [#1313](https://github.com/vivliostyle/vivliostyle.js/issues/1313)

### Features

- Update CSS text-spacing-trim support: Rename trim-auto to trim-both ([83ca0c7](https://github.com/vivliostyle/vivliostyle.js/commit/83ca0c76a25a139e37829748923b3f589e8a9a25)), closes [#1305](https://github.com/vivliostyle/vivliostyle.js/issues/1305)

## [2.28.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.28.0...v2.28.1) (2024-03-12)

### Bug Fixes

- Footnote causes layout problem on page breaking ([aa22bbd](https://github.com/vivliostyle/vivliostyle.js/commit/aa22bbdc321b5b1903c0d4748de7df3ab00bd790)), closes [#1298](https://github.com/vivliostyle/vivliostyle.js/issues/1298)

# [2.28.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.27.0...v2.28.0) (2024-03-03)

### Bug Fixes

- adjust TOC box width to account for scrollbar width ([47e5d5b](https://github.com/vivliostyle/vivliostyle.js/commit/47e5d5b8832f1c2b8aea8f7ae60e69cef31a94d6))
- All `<nav epub:type="…">` elements in EPUB navigation doc should be shown in TOC box ([d31010f](https://github.com/vivliostyle/vivliostyle.js/commit/d31010f28f775bd5415b78300fb68f835c7c06f8)), closes [#1270](https://github.com/vivliostyle/vivliostyle.js/issues/1270)
- blank page selector misapplied when target-counter is used ([40a760b](https://github.com/vivliostyle/vivliostyle.js/commit/40a760bb1ce90a71afc7d47481ac8cc7c4f6ff43)), closes [#1131](https://github.com/vivliostyle/vivliostyle.js/issues/1131)
- break-before specified on floats may not work ([06890fe](https://github.com/vivliostyle/vivliostyle.js/commit/06890fef89aa00fd39333d7f4d26ee794dfbac75)), closes [#1288](https://github.com/vivliostyle/vivliostyle.js/issues/1288)
- Column floats disappear ([52ede7d](https://github.com/vivliostyle/vivliostyle.js/commit/52ede7d85e270e899e8aa137686a3c3a90ba57ea)), closes [#1273](https://github.com/vivliostyle/vivliostyle.js/issues/1273)
- Float box pushed out of the page area ([7e86951](https://github.com/vivliostyle/vivliostyle.js/commit/7e869519da420a44098bd7295708937ca6e6dbe7)), closes [#1295](https://github.com/vivliostyle/vivliostyle.js/issues/1295)
- float margins collapsed wrongly ([03121f2](https://github.com/vivliostyle/vivliostyle.js/commit/03121f2275f258336031dfb56b49127c2639fa4f)), closes [#1282](https://github.com/vivliostyle/vivliostyle.js/issues/1282)
- remove old EPUB NCX handling ([56ca0ed](https://github.com/vivliostyle/vivliostyle.js/commit/56ca0edc09cace813b40ce8bee3b968fb3907758))
- set overflow property of `@-epubx-partition` to hidden by default ([c196685](https://github.com/vivliostyle/vivliostyle.js/commit/c196685b04615bf4e92a8d924e388325457fa510)), closes [/idpf.org/epub/pgt/#s3](https://github.com//idpf.org/epub/pgt//issues/s3)
- target-counter leads to pagination to wrong named page ([980632d](https://github.com/vivliostyle/vivliostyle.js/commit/980632d0fedc89a2ffb1c265c371bb576a6435c0)), closes [#1272](https://github.com/vivliostyle/vivliostyle.js/issues/1272)
- Top margin at unforced page break not truncated correctly ([97779f3](https://github.com/vivliostyle/vivliostyle.js/commit/97779f3d43149a4b31c1b189da0c60a0aec19084)), closes [#1279](https://github.com/vivliostyle/vivliostyle.js/issues/1279)
- Top margin of floats at page start should be kept ([6c1fb7f](https://github.com/vivliostyle/vivliostyle.js/commit/6c1fb7f65320dfca76cf19d867e3b2083784ac9b)), closes [#1292](https://github.com/vivliostyle/vivliostyle.js/issues/1292)
- TypeError occurs on repeating_elements/nesting test ([819e1fd](https://github.com/vivliostyle/vivliostyle.js/commit/819e1fd84ad4d1c4fde151606e09db74027bdea0))

### Features

- Add errorCallback config option to VivliostylePrint/printHTML() ([9602d61](https://github.com/vivliostyle/vivliostyle.js/commit/9602d61240060c846cf45818c26dea748b2b654c))

# [2.27.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.26.0...v2.27.0) (2024-02-09)

### Bug Fixes

- HTML documents listed in "resources" in pub-manifest should not be rendered as if in "readingOrder" ([0bbbd48](https://github.com/vivliostyle/vivliostyle.js/commit/0bbbd48337afe8d415cd70e106577b5a005dc210)), closes [#1257](https://github.com/vivliostyle/vivliostyle.js/issues/1257)
- remove ruby font-size workaround no longer necessary ([3138fda](https://github.com/vivliostyle/vivliostyle.js/commit/3138fdaefc8407f30dce3ab260fad816509d39de))
- text-spacing not working properly with text-spacing natively enabled browser ([42e16f4](https://github.com/vivliostyle/vivliostyle.js/commit/42e16f4ce65a8a2d9f518dbcd65078fecc85ddd8)), closes [#1252](https://github.com/vivliostyle/vivliostyle.js/issues/1252)
- text-spacing-trim:space-first not working properly in some case ([398b53e](https://github.com/vivliostyle/vivliostyle.js/commit/398b53eed8b7bc1f59fc14c0dab14c67e82b7f4a)), closes [#1261](https://github.com/vivliostyle/vivliostyle.js/issues/1261)
- TOC box should contain only the TOC element content ([754a70c](https://github.com/vivliostyle/vivliostyle.js/commit/754a70cb9d5da9b746d69e6129a19dd0b4cc880f)), closes [#1258](https://github.com/vivliostyle/vivliostyle.js/issues/1258)
- Units vi and vb are mishandled when writing-mode is different from the root element ([286cc1e](https://github.com/vivliostyle/vivliostyle.js/commit/286cc1e8e654b3752979fba64976ab8634856577)), closes [#1265](https://github.com/vivliostyle/vivliostyle.js/issues/1265)
- vertical-in-horizontal block height and horizontal-in-vertical block width not computed properly ([0f7d45e](https://github.com/vivliostyle/vivliostyle.js/commit/0f7d45e1a62be4c144d7b5cff9878fe0d7316ec3)), closes [#1264](https://github.com/vivliostyle/vivliostyle.js/issues/1264)
- Viewer page navigation hangs with EPUB/webpub with undetermined page-progression-direction ([a7f5572](https://github.com/vivliostyle/vivliostyle.js/commit/a7f557239a871484cef29fe7dbf1355ee14d75eb)), closes [#1260](https://github.com/vivliostyle/vivliostyle.js/issues/1260)

### Features

- Update CSS user agent default style sheet ([b0993a0](https://github.com/vivliostyle/vivliostyle.js/commit/b0993a053aff91fc8220b3b8a4079ad9f8ee3383)), closes [#1128](https://github.com/vivliostyle/vivliostyle.js/issues/1128)

# [2.26.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.25.9...v2.26.0) (2024-01-20)

### Bug Fixes

- set hanging-punctuation:none for pre-formatted text default style ([52d50c9](https://github.com/vivliostyle/vivliostyle.js/commit/52d50c95c05611c296839a7939204034b4ef8d52))
- text-spacing-trim not working properly in some cases ([99b3af3](https://github.com/vivliostyle/vivliostyle.js/commit/99b3af3d78aba1491bc87d40ef6a8343aa901af9)), closes [#1251](https://github.com/vivliostyle/vivliostyle.js/issues/1251)

### Features

- Update CSS text-spacing-trim property to support the latest spec change ([114fd6d](https://github.com/vivliostyle/vivliostyle.js/commit/114fd6ded949e029ff3802ad758df88b29efd693)), closes [#1244](https://github.com/vivliostyle/vivliostyle.js/issues/1244)

## [2.25.9](https://github.com/vivliostyle/vivliostyle.js/compare/v2.25.8...v2.25.9) (2023-12-04)

### Bug Fixes

- page breaking inside table with table-header may cause unexpected page type reset ([7865dea](https://github.com/vivliostyle/vivliostyle.js/commit/7865deae5bcd751d9d2f65e8847ae8f0eef46fcb)), closes [#1233](https://github.com/vivliostyle/vivliostyle.js/issues/1233)
- page-area content may disappear on print ([2f2f85a](https://github.com/vivliostyle/vivliostyle.js/commit/2f2f85af8c9c983468a50a9ec67a39052bb23f6a)), closes [#1240](https://github.com/vivliostyle/vivliostyle.js/issues/1240)

## [2.25.8](https://github.com/vivliostyle/vivliostyle.js/compare/v2.25.7...v2.25.8) (2023-11-06)

### Bug Fixes

- page breaking inside table may cause unexpected page type reset ([59929ea](https://github.com/vivliostyle/vivliostyle.js/commit/59929eaab71c9c560696c41ed5f09dcdd4254893)), closes [#1233](https://github.com/vivliostyle/vivliostyle.js/issues/1233)

## [2.25.7](https://github.com/vivliostyle/vivliostyle.js/compare/v2.25.6...v2.25.7) (2023-10-24)

### Bug Fixes

- Pagination result depends on viewer window width ([7980721](https://github.com/vivliostyle/vivliostyle.js/commit/79807214799d2e08a20ac057b8d83a5886a535bf)), closes [#1228](https://github.com/vivliostyle/vivliostyle.js/issues/1228)

## [2.25.6](https://github.com/vivliostyle/vivliostyle.js/compare/v2.25.5...v2.25.6) (2023-10-03)

### Bug Fixes

- **viewer:** Current page should be kept after Find results in "Not Found" ([fb28b64](https://github.com/vivliostyle/vivliostyle.js/commit/fb28b647ecd881b06052895e49b1383d288012d8))
- **viewer:** Exclude generated page margin box content from text search ([ea8a447](https://github.com/vivliostyle/vivliostyle.js/commit/ea8a447f2ce6733c61fab3f072ab3f24179f371c))
- **viewer:** Navigation with page slider should not affect browser history stack ([7b3f117](https://github.com/vivliostyle/vivliostyle.js/commit/7b3f1178d7d241395b53ba5cb8730d66dcbebdce)), closes [#1219](https://github.com/vivliostyle/vivliostyle.js/issues/1219)
- **viewer:** selection highlighting problems on iOS ([abb3ee2](https://github.com/vivliostyle/vivliostyle.js/commit/abb3ee276652886847d9a8f657e7820c6c948de7))
- **viewer:** tweak viewer UI for mobile devices ([167adee](https://github.com/vivliostyle/vivliostyle.js/commit/167adee3b2afef41776c17bcc542f17498739bab))
- **viewer:** tweak viewer UI style for mobile devices ([f6ef23b](https://github.com/vivliostyle/vivliostyle.js/commit/f6ef23b31cd45ec911d3ff9d7f680e69090650eb))

## [2.25.5](https://github.com/vivliostyle/vivliostyle.js/compare/v2.25.4...v2.25.5) (2023-08-09)

### Bug Fixes

- negative page margin values not working as expected ([3f352d2](https://github.com/vivliostyle/vivliostyle.js/commit/3f352d2007fbb0dbbf19cea7735f92880098a506)), closes [#1217](https://github.com/vivliostyle/vivliostyle.js/issues/1217)
- TOC box disappeared when resizing window ([115205f](https://github.com/vivliostyle/vivliostyle.js/commit/115205f5b936d3ed045991802f1ac19f3c767e12))

## [2.25.4](https://github.com/vivliostyle/vivliostyle.js/compare/v2.25.3...v2.25.4) (2023-07-28)

### Bug Fixes

- **viewer:** Page navigation left/right buttons disappeared in v2.25.3 ([294e085](https://github.com/vivliostyle/vivliostyle.js/commit/294e08555dfbf67b5e37ab559595f534eb746e3e)), closes [#1214](https://github.com/vivliostyle/vivliostyle.js/issues/1214)

## [2.25.3](https://github.com/vivliostyle/vivliostyle.js/compare/v2.25.2...v2.25.3) (2023-07-24)

### Bug Fixes

- EPUB font deobfuscation not working ([2bbd58b](https://github.com/vivliostyle/vivliostyle.js/commit/2bbd58b84bbfca48dcb482aaa4174c0734ed8a48))
- Failed to load when publication manifest has stylesheet URL without extension ([5e092c4](https://github.com/vivliostyle/vivliostyle.js/commit/5e092c4a531730092bc36875b4553a1436601c28)), closes [#1207](https://github.com/vivliostyle/vivliostyle.js/issues/1207)
- Numbered list counts go wrong when footnote-related pseudo-elements exist ([871bef7](https://github.com/vivliostyle/vivliostyle.js/commit/871bef7724006236488bbf2af5edfd68bbdefcf5)), closes [#1200](https://github.com/vivliostyle/vivliostyle.js/issues/1200)
- **viewer:** Unexpected scrollbar appears when loading W3C documents ([e96f6f0](https://github.com/vivliostyle/vivliostyle.js/commit/e96f6f00e549471f89caf75d5cf4ff73068b3376))
- wrong URL resolution when baseURL has no file name extension ([776791f](https://github.com/vivliostyle/vivliostyle.js/commit/776791ff509cadcd76de491157e8bed59cda364e)), closes [#1211](https://github.com/vivliostyle/vivliostyle.js/issues/1211)

## [2.25.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.25.1...v2.25.2) (2023-06-22)

### Bug Fixes

- Variable fonts not working properly ([cf19623](https://github.com/vivliostyle/vivliostyle.js/commit/cf196235201f0369901a9963afa570d90bac58b4)), closes [#1198](https://github.com/vivliostyle/vivliostyle.js/issues/1198)

## [2.25.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.25.0...v2.25.1) (2023-05-31)

### Bug Fixes

- page counter in running element not incremented properly ([7bf1b6d](https://github.com/vivliostyle/vivliostyle.js/commit/7bf1b6dbcc6033f4d65655eb7aa76c26d86de9d4)), closes [#1194](https://github.com/vivliostyle/vivliostyle.js/issues/1194)
- **viewer:** marker edit menu closes unexpectedly when editing memo ([110b8e9](https://github.com/vivliostyle/vivliostyle.js/commit/110b8e98db7dc9e401359bf3171816dcd8100b8f))
- wrong running element output with position:running() on display:none element ([c944a09](https://github.com/vivliostyle/vivliostyle.js/commit/c944a090990a0d378b519c0c099b4f5504d1f10b)), closes [#1196](https://github.com/vivliostyle/vivliostyle.js/issues/1196)

# [2.25.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.24.3...v2.25.0) (2023-05-15)

### Bug Fixes

- content(first-letter) in string-set property should respect ::before/after pseudo-elements ([2a142e3](https://github.com/vivliostyle/vivliostyle.js/commit/2a142e388d67f6f08593005d2f8c16ca209ee881)), closes [#1174](https://github.com/vivliostyle/vivliostyle.js/issues/1174)
- image size in page margin boxes ([2f08632](https://github.com/vivliostyle/vivliostyle.js/commit/2f086327f8f42053fd056339f6bd2ea3de45a560)), closes [#1177](https://github.com/vivliostyle/vivliostyle.js/issues/1177)
- some list style types are unavailable in list-style shorthand property ([52c3afd](https://github.com/vivliostyle/vivliostyle.js/commit/52c3afd5f1c22420b64949ff3d14265f0134340b)), closes [#1184](https://github.com/vivliostyle/vivliostyle.js/issues/1184)
- text-spacing:none for pre/code/kbd/samp/tt elements should be default ([a69b921](https://github.com/vivliostyle/vivliostyle.js/commit/a69b921b21c3ed2207b2be63beaa5e4cb4b51f6e))
- unnecessary forced page breaks at the beginning of page after out-of-flow elements ([a867344](https://github.com/vivliostyle/vivliostyle.js/commit/a8673443a4c70a1c714c1edbe2bbc8504b45e41c)), closes [#1176](https://github.com/vivliostyle/vivliostyle.js/issues/1176)
- **viewer:** prevent wrong text selection touching page navigation buttons ([8ba017f](https://github.com/vivliostyle/vivliostyle.js/commit/8ba017fc0a8c4aa84dde6ee2e09e9eaa41b8096e))
- Vivliostyle crashes when using CSS namespaces ([2f54e24](https://github.com/vivliostyle/vivliostyle.js/commit/2f54e24f699b27b1b98a9a06840299c27236dd7d)), closes [#1172](https://github.com/vivliostyle/vivliostyle.js/issues/1172)
- Vivliostyle crashes with "Error: Function xxx is undefined" ([619803d](https://github.com/vivliostyle/vivliostyle.js/commit/619803d5616c4191796d4b9d4d41618957624449))
- Vivliostyle crashes with "Error: Internal error" ([26284e0](https://github.com/vivliostyle/vivliostyle.js/commit/26284e0893622757aca8c4820a25ca74e77705db)), closes [#1178](https://github.com/vivliostyle/vivliostyle.js/issues/1178)
- widows and orphans properties are ignored inside multi-column box ([f61931e](https://github.com/vivliostyle/vivliostyle.js/commit/f61931e53f64dae2107f0b036d46fbee219a0d05)), closes [#1182](https://github.com/vivliostyle/vivliostyle.js/issues/1182)
- wrong layout with ::first-letter and ::after pseudo-elements ([f59e6bd](https://github.com/vivliostyle/vivliostyle.js/commit/f59e6bd08a17dc131cf56ec8e4e6ec2c7991ab7e)), closes [#1175](https://github.com/vivliostyle/vivliostyle.js/issues/1175)

### Features

- Add support for CSS running elements ([68adafe](https://github.com/vivliostyle/vivliostyle.js/commit/68adafe9bb26c708b6585979cb65b7810836fdff)), closes [#424](https://github.com/vivliostyle/vivliostyle.js/issues/424)

## [2.24.3](https://github.com/vivliostyle/vivliostyle.js/compare/v2.24.2...v2.24.3) (2023-04-20)

### Bug Fixes

- **viewer:** marker text selection problem ([11a6584](https://github.com/vivliostyle/vivliostyle.js/commit/11a6584f668f07a0210f5e9551f76090243167a9))
- z-index on page context problem (Regression in v2.23.1) ([9dc8344](https://github.com/vivliostyle/vivliostyle.js/commit/9dc8344e1098f6f7863f83a8ac88100e4a9dbcd1)), closes [#1166](https://github.com/vivliostyle/vivliostyle.js/issues/1166)

## [2.24.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.24.1...v2.24.2) (2023-04-11)

### Bug Fixes

- prevent "TypeError: can't access property" ([3d9850d](https://github.com/vivliostyle/vivliostyle.js/commit/3d9850df9e6cc88de55dd290194ddc673f75b97e)), closes [#1160](https://github.com/vivliostyle/vivliostyle.js/issues/1160)
- unnecessary scrollbars when zoom is fit-to-screen ([bb504a6](https://github.com/vivliostyle/vivliostyle.js/commit/bb504a6babd1e7d1b57a83fca333ac1ee44a9e62)), closes [#1158](https://github.com/vivliostyle/vivliostyle.js/issues/1158)
- **viewer:** marker annotation user interface problem on touch devices ([17c770d](https://github.com/vivliostyle/vivliostyle.js/commit/17c770d9cd1c5fdb455a2525b850b5ba34bfb73b))
- **viewer:** viewport height problem on smartphones ([f3649c7](https://github.com/vivliostyle/vivliostyle.js/commit/f3649c7ac00ac005b82e8d96208090769fbf457d))
- wrong hyphen appears at page break with line-break:anywhere ([a5e1356](https://github.com/vivliostyle/vivliostyle.js/commit/a5e1356c6c8c84371b4d3cf6ae43262d5817fd09)), closes [#1162](https://github.com/vivliostyle/vivliostyle.js/issues/1162)

## [2.24.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.24.0...v2.24.1) (2023-04-01)

### Bug Fixes

- wrong message "[object Object]" instead of delete confirmation ([451f737](https://github.com/vivliostyle/vivliostyle.js/commit/451f737488d278c7b475311de8c5670022ec557c))

# [2.24.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.23.2...v2.24.0) (2023-04-01)

### Bug Fixes

- Browser "Back" button should work with internal link or TOC navigation ([5b6795c](https://github.com/vivliostyle/vivliostyle.js/commit/5b6795c4c1e9d1058ece10b774cbb919f9f22756))
- Rendering error with SVG images in EPUB (Regression in v2.23.0) ([bff1c63](https://github.com/vivliostyle/vivliostyle.js/commit/bff1c63d6d2623fd5a214742384bfeba1059fdeb)), closes [#1139](https://github.com/vivliostyle/vivliostyle.js/issues/1139) [#1135](https://github.com/vivliostyle/vivliostyle.js/issues/1135)

### Features

- **viewer:** Add Restore View setting ([550c019](https://github.com/vivliostyle/vivliostyle.js/commit/550c01979786f7f8f9306608cc2e333d72068242))
- **viewer:** Add UI Language in settings panel ([7e4ee0c](https://github.com/vivliostyle/vivliostyle.js/commit/7e4ee0caae4c8c9b4c3749c6d8252b063fe305df))
- **viewer:** Marker annotation ([7202a57](https://github.com/vivliostyle/vivliostyle.js/commit/7202a570cb766372dd21af8f5d9fccc9e1361db3))
- **viewer:** Multilingual user interface (en/ja) ([aa2f27b](https://github.com/vivliostyle/vivliostyle.js/commit/aa2f27bf561267e3eca47da3edb8df9f6139526e))

## [2.23.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.23.1...v2.23.2) (2023-03-25)

### Bug Fixes

- Page content is not painted in the bleed area (Regression in v2.23.1) ([05c4828](https://github.com/vivliostyle/vivliostyle.js/commit/05c4828c24f02d63bb27bf47c669e75a6d8e1739)), closes [#1145](https://github.com/vivliostyle/vivliostyle.js/issues/1145) [#644](https://github.com/vivliostyle/vivliostyle.js/issues/644)

## [2.23.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.23.0...v2.23.1) (2023-03-24)

### Bug Fixes

- Leader layout problem dependent on font and language ([bf351a9](https://github.com/vivliostyle/vivliostyle.js/commit/bf351a904465ba0bc54c6e56e402885a4261995a)), closes [#1117](https://github.com/vivliostyle/vivliostyle.js/issues/1117)
- Page background image is not painted in the bleed area ([fb14e6c](https://github.com/vivliostyle/vivliostyle.js/commit/fb14e6cd0273cf1db1dde4054273752b70421403)), closes [#644](https://github.com/vivliostyle/vivliostyle.js/issues/644)

# [2.23.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.22.4...v2.23.0) (2023-03-13)

### Bug Fixes

- CSS rem unit not evaluated correctly in min/max/clamp functions ([0694528](https://github.com/vivliostyle/vivliostyle.js/commit/0694528637f468e3291b3ee0130ec122790ec7f3)), closes [#1137](https://github.com/vivliostyle/vivliostyle.js/issues/1137)
- SVG rendering error with `<use xlink:href=… />` ([e36aba9](https://github.com/vivliostyle/vivliostyle.js/commit/e36aba9c695457636c8b2c1e21409807babcdd57)), closes [#1135](https://github.com/vivliostyle/vivliostyle.js/issues/1135)
- tweak TOC detection for VFM v2 change ([4304f27](https://github.com/vivliostyle/vivliostyle.js/commit/4304f27b112e2d392a522f82219224eb0b1b1c77))
- Using a CSS target-counter breaks named-pages styling ([f88013e](https://github.com/vivliostyle/vivliostyle.js/commit/f88013eb72b1357386002b905c2e617141342500)), closes [#1136](https://github.com/vivliostyle/vivliostyle.js/issues/1136)
- **viewer:** [Regression v2.22.4] Viewer TOC item indent too large ([8f8067e](https://github.com/vivliostyle/vivliostyle.js/commit/8f8067e514f8d98561f0126af2e68e98d1a329f2)), closes [#1133](https://github.com/vivliostyle/vivliostyle.js/issues/1133)

### Features

- Add support for new syntax of CSS text-spacing properties ([da819c5](https://github.com/vivliostyle/vivliostyle.js/commit/da819c5db1ea62fa845f2693578aad2629146245)), closes [#1118](https://github.com/vivliostyle/vivliostyle.js/issues/1118)

## [2.22.4](https://github.com/vivliostyle/vivliostyle.js/compare/v2.22.3...v2.22.4) (2023-02-22)

### Bug Fixes

- HTML `<link rel="stylesheet">` tag without `href` causes TypeError ([c8a18c0](https://github.com/vivliostyle/vivliostyle.js/commit/c8a18c0442bb561e15ec46fc527c2d6c7abca257)), closes [#1120](https://github.com/vivliostyle/vivliostyle.js/issues/1120)
- improve margin-break handling ([5327f69](https://github.com/vivliostyle/vivliostyle.js/commit/5327f6931beee85a1009ef526165f15788c80eb1)), closes [#611](https://github.com/vivliostyle/vivliostyle.js/issues/611) [#1124](https://github.com/vivliostyle/vivliostyle.js/issues/1124)
- margin-break:discard not working properly ([660eefd](https://github.com/vivliostyle/vivliostyle.js/commit/660eefd2cef5afd18edb03f1bf63bf4dcb044150)), closes [#1123](https://github.com/vivliostyle/vivliostyle.js/issues/1123)
- no break opportunity at empty block box ([a2b4537](https://github.com/vivliostyle/vivliostyle.js/commit/a2b4537f7fa03c8dab0e2870f0f65b79c9d231e6)), closes [#749](https://github.com/vivliostyle/vivliostyle.js/issues/749)
- no break opportunity between anonymous block box and block-level box ([73df5bc](https://github.com/vivliostyle/vivliostyle.js/commit/73df5bcbbc9e50e57e50c36efa624f83c99f5dd4)), closes [#611](https://github.com/vivliostyle/vivliostyle.js/issues/611)
- wrong cascading with CSS logical properties ([2f7fd7b](https://github.com/vivliostyle/vivliostyle.js/commit/2f7fd7b355138b7568a98d1a27a2a4b0da3b7682)), closes [#1126](https://github.com/vivliostyle/vivliostyle.js/issues/1126)
- wrong page break inside table in vertical writing mode ([2dae5fc](https://github.com/vivliostyle/vivliostyle.js/commit/2dae5fc3934f4638cc0e7b1fe4a6ebcf7cdaf062)), closes [#1129](https://github.com/vivliostyle/vivliostyle.js/issues/1129)

## [2.22.3](https://github.com/vivliostyle/vivliostyle.js/compare/v2.22.2...v2.22.3) (2023-01-29)

### Bug Fixes

- Inline margins on leader not working properly ([abb74e6](https://github.com/vivliostyle/vivliostyle.js/commit/abb74e6b398ec538ac70e1ec0a638d78ec2fd9c3)), closes [#1114](https://github.com/vivliostyle/vivliostyle.js/issues/1114)
- Leader layout problem on Safari ([afac702](https://github.com/vivliostyle/vivliostyle.js/commit/afac702f8e17fbc59d58a9dc38c34bdb1f23c0f1)), closes [#1112](https://github.com/vivliostyle/vivliostyle.js/issues/1112)
- PDF internal links not working properly ([50d4891](https://github.com/vivliostyle/vivliostyle.js/commit/50d489116661c7eef018b6f9bd74690377699bec)), closes [#1110](https://github.com/vivliostyle/vivliostyle.js/issues/1110)

## [2.22.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.22.1...v2.22.2) (2023-01-26)

### Bug Fixes

- Leader disappears in very large page ([a75a2e4](https://github.com/vivliostyle/vivliostyle.js/commit/a75a2e43e96d1192fac87e96dc341d24fa468f78)), closes [#1109](https://github.com/vivliostyle/vivliostyle.js/issues/1109)
- Leader layout problem with text-indent ([c9e6d07](https://github.com/vivliostyle/vivliostyle.js/commit/c9e6d0714005100b7074c34eeb129cc030253d9f)), closes [#1107](https://github.com/vivliostyle/vivliostyle.js/issues/1107)

## [2.22.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.22.0...v2.22.1) (2023-01-26)

### Bug Fixes

- Leader layout broken with text-spacing processing ([78a2e92](https://github.com/vivliostyle/vivliostyle.js/commit/78a2e92f28ae5b2043a95ffc36056756a1e50b86)), closes [#1105](https://github.com/vivliostyle/vivliostyle.js/issues/1105)
- **react:** default to BookMode=true and revert to before modification of json determination as it changes the behavior ([d4429d8](https://github.com/vivliostyle/vivliostyle.js/commit/d4429d8ab82ecfebd2c6d7b0a927e867c5f1307f))
- **react:** Enable EPUB and Web publishing only when bookMode=true ([3e17f7e](https://github.com/vivliostyle/vivliostyle.js/commit/3e17f7e4e223b44f80713c2b4d87c27a845941a9))
- **react:** Modify the conditional expression to determine if it is EPUB ([00ea102](https://github.com/vivliostyle/vivliostyle.js/commit/00ea1023dea651778f2aee4b65088ada6172c05a))

# [2.22.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.21.1...v2.22.0) (2023-01-25)

### Bug Fixes

- layout problem when devicePixelRatio is changed during rendering ([58c6202](https://github.com/vivliostyle/vivliostyle.js/commit/58c6202d9cdda4c4f50f5be9a45ef57247df85a2)), closes [#1079](https://github.com/vivliostyle/vivliostyle.js/issues/1079)
- **react:** Fix code that causes null error ([e05998f](https://github.com/vivliostyle/vivliostyle.js/commit/e05998f9d8c56ca3863994573ba328c301a10000))
- very thin border on printing with Microsoft Edge ([0137d0e](https://github.com/vivliostyle/vivliostyle.js/commit/0137d0e9edfeae08ec27ee47f7cc82612f7da6e5)), closes [#1079](https://github.com/vivliostyle/vivliostyle.js/issues/1079) [#1085](https://github.com/vivliostyle/vivliostyle.js/issues/1085)

### Features

- **react:** Modify type definition errors as a result of updating react ([9fb71ba](https://github.com/vivliostyle/vivliostyle.js/commit/9fb71ba449b77a9125651bd2cc6bda42fa2ba89b))
- Support CSS leader() function ([1fdbb15](https://github.com/vivliostyle/vivliostyle.js/commit/1fdbb15921e087947b6ee9eb80a75b14dd6b52b5)), closes [#1027](https://github.com/vivliostyle/vivliostyle.js/issues/1027)

## [2.21.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.21.0...v2.21.1) (2023-01-06)

### Bug Fixes

- pixel ratio emulation for thin border width not worked with HeadlessChrome ([530d31e](https://github.com/vivliostyle/vivliostyle.js/commit/530d31e034cfdbd162610a75645bb70e40fa05c5)), closes [#1085](https://github.com/vivliostyle/vivliostyle.js/issues/1085)

# [2.21.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.20.0...v2.21.0) (2023-01-06)

### Bug Fixes

- `float-min-wrap-block: 0` causes "TypeError: Cannot read properties of undefined" ([02c1bc8](https://github.com/vivliostyle/vivliostyle.js/commit/02c1bc85d9aafd3443ca7397093f4ecf4ca3e8d4)), closes [#1072](https://github.com/vivliostyle/vivliostyle.js/issues/1072)
- break-before:column on single column causes printed page content disappear ([4eb82ed](https://github.com/vivliostyle/vivliostyle.js/commit/4eb82edbd6be9f18aaee24ab95f270a35f7becd3)), closes [#1067](https://github.com/vivliostyle/vivliostyle.js/issues/1067)
- display and overflow property value definition ([bb34af2](https://github.com/vivliostyle/vivliostyle.js/commit/bb34af2fd302c917d92acc1e785c153bbd5fb08c))
- Page break position changes depending on display device pixel ratio ([23792ce](https://github.com/vivliostyle/vivliostyle.js/commit/23792cea4337510fe852852a3ade05a601d5f0bd)), closes [#1076](https://github.com/vivliostyle/vivliostyle.js/issues/1076)
- remove workaround for old Chrome printing problem ([fbad411](https://github.com/vivliostyle/vivliostyle.js/commit/fbad41154c70cd47a6d2d19275f9db005d8401f9)), closes [#600](https://github.com/vivliostyle/vivliostyle.js/issues/600)
- Top page float should not absorb margin/border/padding of the block below ([9999edd](https://github.com/vivliostyle/vivliostyle.js/commit/9999eddc96858995e11395a8b8446d9b438982b0)), closes [#1071](https://github.com/vivliostyle/vivliostyle.js/issues/1071)
- wrong white-space processing on non-ASCII spaces such as U+3000 IDEOGRAPHIC SPACE ([7fb7bc0](https://github.com/vivliostyle/vivliostyle.js/commit/7fb7bc0ae1c155f0a3537e0db51ee565b12ace0e)), closes [#1082](https://github.com/vivliostyle/vivliostyle.js/issues/1082)

### Features

- Enable very thin border width on PDF output ([0eadefe](https://github.com/vivliostyle/vivliostyle.js/commit/0eadefef1b9273248e8d162d2c51c875947cb00f)), closes [#419](https://github.com/vivliostyle/vivliostyle.js/issues/419) [#1076](https://github.com/vivliostyle/vivliostyle.js/issues/1076)
- Improve page auto spread view mode ([68119e3](https://github.com/vivliostyle/vivliostyle.js/commit/68119e33ed5fa67b22537934a27a155e4d4833cf))
- Update CSS text-spacing property spec to align to the latest draft ([395b923](https://github.com/vivliostyle/vivliostyle.js/commit/395b92311a9c3ae24c7dfc23ec6614b9eac2f460)), closes [#1080](https://github.com/vivliostyle/vivliostyle.js/issues/1080)

# [2.20.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.19.2...v2.20.0) (2022-12-16)

### Bug Fixes

- hanging-punctuation makes text selection difficult for paragraph-last punctuation ([00177d3](https://github.com/vivliostyle/vivliostyle.js/commit/00177d36163d2c5efeba75966684b9352213cbd3)), closes [#1062](https://github.com/vivliostyle/vivliostyle.js/issues/1062)
- Question: react renderer size ([9d1fe83](https://github.com/vivliostyle/vivliostyle.js/commit/9d1fe83ed4ad1b17834b17eeb11d070664e33723)), closes [#709](https://github.com/vivliostyle/vivliostyle.js/issues/709)
- Some text-\* properties are not applied to page margin box content ([c3082f6](https://github.com/vivliostyle/vivliostyle.js/commit/c3082f627e28d38fbd92a66978e6ee198103a62a)), closes [#1059](https://github.com/vivliostyle/vivliostyle.js/issues/1059)
- Text-decoration-line should not be skipped at ideograph-alpha/numeric text spacing ([e8382ed](https://github.com/vivliostyle/vivliostyle.js/commit/e8382ed81c8d0c5a98e630e0ec63d849180875e8)), closes [#1061](https://github.com/vivliostyle/vivliostyle.js/issues/1061)
- Wrong cascading with shorthand property text-decoration and its longhand ([7674360](https://github.com/vivliostyle/vivliostyle.js/commit/76743607dd8e737d7b629dd2794fb3d7486bc348)), closes [#1054](https://github.com/vivliostyle/vivliostyle.js/issues/1054)

### Features

- Add support for CSS lh and rlh units ([554d300](https://github.com/vivliostyle/vivliostyle.js/commit/554d300b34af107b68e465e0a14ad9947f06a35a)), closes [#1035](https://github.com/vivliostyle/vivliostyle.js/issues/1035)
- Add support for CSS margin-break property ([a3086dc](https://github.com/vivliostyle/vivliostyle.js/commit/a3086dce807f1eeff00341826a070b191fd7a980)), closes [#734](https://github.com/vivliostyle/vivliostyle.js/issues/734)
- Support (-webkit-)text-stroke properties ([73e0560](https://github.com/vivliostyle/vivliostyle.js/commit/73e0560868b34b3ff5cfffae562439c76cb54102)), closes [#1055](https://github.com/vivliostyle/vivliostyle.js/issues/1055)

## [2.19.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.19.1...v2.19.2) (2022-11-17)

### Bug Fixes

- `@supports selector(…)` did not work ([49c48a4](https://github.com/vivliostyle/vivliostyle.js/commit/49c48a4c64b4a29fa4c31ec23bd0180f73709b09))
- improve box edge treatment at page break and box-decoration-break support ([d5ea1a9](https://github.com/vivliostyle/vivliostyle.js/commit/d5ea1a994a6d3467a6dd384dcc9d755b16e5f804)), closes [#603](https://github.com/vivliostyle/vivliostyle.js/issues/603) [#1030](https://github.com/vivliostyle/vivliostyle.js/issues/1030) [#1038](https://github.com/vivliostyle/vivliostyle.js/issues/1038)
- wrong first line treatment on text-spacing:space-first and hanging-punctuation:first ([0ccdca2](https://github.com/vivliostyle/vivliostyle.js/commit/0ccdca250bcbaafb86b3e727de5fe7fb02b92205)), closes [#1041](https://github.com/vivliostyle/vivliostyle.js/issues/1041)
- wrong page break prohibition between text and block box ([68b3754](https://github.com/vivliostyle/vivliostyle.js/commit/68b3754b0718b2514bef53d20ffbdd42249e3d17)), closes [#1036](https://github.com/vivliostyle/vivliostyle.js/issues/1036)

## [2.19.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.19.0...v2.19.1) (2022-10-21)

### Bug Fixes

- Error with undefined CSS variables in calc expression in shorthand property ([db948cb](https://github.com/vivliostyle/vivliostyle.js/commit/db948cb49a8467b0bd66411b0704402261fa8520)), closes [#1028](https://github.com/vivliostyle/vivliostyle.js/issues/1028)

# [2.19.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.18.4...v2.19.0) (2022-10-18)

### Bug Fixes

- Selector `E ::pseudo` is misinterpreted as `E::pseudo` ([e79e5ce](https://github.com/vivliostyle/vivliostyle.js/commit/e79e5ce7292585251fef2043f8690c68d64b7bae)), closes [#1026](https://github.com/vivliostyle/vivliostyle.js/issues/1026)

### Features

- Add support for :has() pseudo-class in Selectors Level 4 ([8ed553f](https://github.com/vivliostyle/vivliostyle.js/commit/8ed553f51e410f7a13465dfdeeadf9d4a6e0239e)), closes [#828](https://github.com/vivliostyle/vivliostyle.js/issues/828)
- Add support for :is()/:not()/:where() pseudo-classes in Selectors Level 4 ([68baee0](https://github.com/vivliostyle/vivliostyle.js/commit/68baee017e73e54f0823c39095a0dfeeb3de9e7f)), closes [#957](https://github.com/vivliostyle/vivliostyle.js/issues/957)

## [2.18.4](https://github.com/vivliostyle/vivliostyle.js/compare/v2.18.3...v2.18.4) (2022-10-12)

### Bug Fixes

- CSS parser error with calc expression including parens and variables ([88c4ae0](https://github.com/vivliostyle/vivliostyle.js/commit/88c4ae00039dab743945c141fcb5c167580ddf2a)), closes [#1014](https://github.com/vivliostyle/vivliostyle.js/issues/1014)
- CSS parser error with property:calc(…) misinterpreted as selector with pseudo class ([71c39bf](https://github.com/vivliostyle/vivliostyle.js/commit/71c39bf665d6a2b668f175f8d3623184275ec23a)), closes [#1020](https://github.com/vivliostyle/vivliostyle.js/issues/1020)
- percentage units in color value changed, resulting in invalid colors ([a45e861](https://github.com/vivliostyle/vivliostyle.js/commit/a45e861903946e3f2499f23d6ef4fe852fae30d5)), closes [#1012](https://github.com/vivliostyle/vivliostyle.js/issues/1012)
- RTL direction not behaving in multi column ([d6280f1](https://github.com/vivliostyle/vivliostyle.js/commit/d6280f184e9217f05c98b937ae14b1efc2808192)), closes [#1016](https://github.com/vivliostyle/vivliostyle.js/issues/1016)
- TypeError occurs with ::nth-fragment() and ::after-if-continues() selectors ([7a7c1aa](https://github.com/vivliostyle/vivliostyle.js/commit/7a7c1aa983a5142c05080a080e5e1c08cbc6bb0b)), closes [#1023](https://github.com/vivliostyle/vivliostyle.js/issues/1023)
- wrong CSS variable scoping ([37e800a](https://github.com/vivliostyle/vivliostyle.js/commit/37e800a7074f3c907214b11630d9728fd652c4df)), closes [#1015](https://github.com/vivliostyle/vivliostyle.js/issues/1015)

## [2.18.3](https://github.com/vivliostyle/vivliostyle.js/compare/v2.18.2...v2.18.3) (2022-09-30)

### Bug Fixes

- [Regression] wrong text-spacing with fullwidth opening brackets near end of line ([667b219](https://github.com/vivliostyle/vivliostyle.js/commit/667b2199c59e97aa3962420d0bbab0638cc71695)), closes [#1010](https://github.com/vivliostyle/vivliostyle.js/issues/1010)

## [2.18.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.18.1...v2.18.2) (2022-09-30)

### Bug Fixes

- **viewer:** Apply and Cancel buttons in Settings menu should not be scrolled out ([2df1b74](https://github.com/vivliostyle/vivliostyle.js/commit/2df1b7449dd78ae30c0d3a45a1b90035dcda67c7))
- **viewer:** disable shortcut keys when an input box exists in document and that is activated ([0eedcc0](https://github.com/vivliostyle/vivliostyle.js/commit/0eedcc0510ca862753b0aa6f6474d06a5d4ce8e4))
- wrong text-spacing when non-fullwidth closing and fullwidth opening brackets are adjacent ([331322b](https://github.com/vivliostyle/vivliostyle.js/commit/331322b63b8105e3e73eb53f5d2028b1a2e3efbe)), closes [#1003](https://github.com/vivliostyle/vivliostyle.js/issues/1003)
- wrong text-spacing with fullwidth punctuations in some edge cases ([6a79482](https://github.com/vivliostyle/vivliostyle.js/commit/6a794827e3f84b16659bb209d9ada7fe195b4582)), closes [#1005](https://github.com/vivliostyle/vivliostyle.js/issues/1005) [#1006](https://github.com/vivliostyle/vivliostyle.js/issues/1006)
- wrong text-spacing:space-first and hanging-punctuation:first at page break inside paragraph ([ddd6d6c](https://github.com/vivliostyle/vivliostyle.js/commit/ddd6d6c93afca7662023110d92acbb716dfa94fd)), closes [#1008](https://github.com/vivliostyle/vivliostyle.js/issues/1008)

## [2.18.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.18.0...v2.18.1) (2022-09-18)

### Bug Fixes

- DOMException error caused by wrong `instanceof Element` usage ([d959b95](https://github.com/vivliostyle/vivliostyle.js/commit/d959b9558dae6b9759fd7d7e654b4f38b600f2d7)), closes [#1000](https://github.com/vivliostyle/vivliostyle.js/issues/1000)
- **viewer:** crop marks values (e.g., crop cross) should be able to be specified ([233ce43](https://github.com/vivliostyle/vivliostyle.js/commit/233ce430408faeb8a0152fac609fe64243c03433))

# [2.18.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.17.2...v2.18.0) (2022-09-17)

### Bug Fixes

- error with `<object>` tag ([9e9565f](https://github.com/vivliostyle/vivliostyle.js/commit/9e9565f49288e58adcede797029c87cbc0f1236f)), closes [#995](https://github.com/vivliostyle/vivliostyle.js/issues/995)
- errors on the Acid2 Browser Test ([849a604](https://github.com/vivliostyle/vivliostyle.js/commit/849a6048572f400deacfee09070247b3d8436eac))
- failed some of the css-variables tests ([5d0f324](https://github.com/vivliostyle/vivliostyle.js/commit/5d0f3246e1c9b91af6f67427a268409848e20ed9))
- incorrect column-rule positioning in vertical writing mode ([3cc0e01](https://github.com/vivliostyle/vivliostyle.js/commit/3cc0e010eb0c41f9ffb7f3c4d34d214b573d5860)), closes [#978](https://github.com/vivliostyle/vivliostyle.js/issues/978)
- unnecessary page break caused by ruby elements ([21eb17c](https://github.com/vivliostyle/vivliostyle.js/commit/21eb17c4b1ef5c72f6695c2166c70a76aeb60373)), closes [#987](https://github.com/vivliostyle/vivliostyle.js/issues/987)
- valid CSS rules ignored after parsing error with invalid or unsupported CSS rule ([5e76ed5](https://github.com/vivliostyle/vivliostyle.js/commit/5e76ed5d49c2f4b4c06c69619df27e83429c6a54)), closes [#597](https://github.com/vivliostyle/vivliostyle.js/issues/597) [#976](https://github.com/vivliostyle/vivliostyle.js/issues/976)
- **viewer:** problem on author/user stylesheet switch ("Set as user stylesheet" checkbox) ([2799a34](https://github.com/vivliostyle/vivliostyle.js/commit/2799a343a0363ac4a2b4a139738e86968c08f4b6))
- **viewer:** tweak Reset Custom Style checkbox behavior ([9c96ccb](https://github.com/vivliostyle/vivliostyle.js/commit/9c96ccb8031f79f1a87e8c639e6dc86212bcd394))
- **viewer:** unbound this error "Cannot set properties of undefined" ([2505458](https://github.com/vivliostyle/vivliostyle.js/commit/2505458462692905de63f9b23afda4eb54bfc9c6))
- wrong cascading on shorthand property with CSS variable ([2ee7927](https://github.com/vivliostyle/vivliostyle.js/commit/2ee792705c7598be7660ac590872329f2fcde17d)), closes [#979](https://github.com/vivliostyle/vivliostyle.js/issues/979)
- wrong cascading with CSS !important ([fb1dae2](https://github.com/vivliostyle/vivliostyle.js/commit/fb1dae26981827ae099e27967625c9d2abb59da3)), closes [#986](https://github.com/vivliostyle/vivliostyle.js/issues/986)
- wrong text justification at last line of page caused by consecutive ruby elements ([ad26952](https://github.com/vivliostyle/vivliostyle.js/commit/ad2695206e796617f2712e5bfe4b92057fbaae27)), closes [#985](https://github.com/vivliostyle/vivliostyle.js/issues/985)

### Features

- **viewer:** add crop marks setting ([1d0834b](https://github.com/vivliostyle/vivliostyle.js/commit/1d0834b778f41fcb65553d043d3de30a424a0aea)), closes [#993](https://github.com/vivliostyle/vivliostyle.js/issues/993)
- **viewer:** change "User Style" to "Custom Style" and treat it as an author stylesheet by default ([bdb26d4](https://github.com/vivliostyle/vivliostyle.js/commit/bdb26d474f803eb44c9f09e2489dcda668231396)), closes [#991](https://github.com/vivliostyle/vivliostyle.js/issues/991)
- **viewer:** set bookMode=true as default ([5411264](https://github.com/vivliostyle/vivliostyle.js/commit/5411264648341144997f1d60a44f218a13625b42)), closes [#992](https://github.com/vivliostyle/vivliostyle.js/issues/992)

## [2.17.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.17.1...v2.17.2) (2022-08-14)

### Bug Fixes

- Incorrect behavior of ::first-letter and ::first-line selectors ([adca8ef](https://github.com/vivliostyle/vivliostyle.js/commit/adca8efaecb2f05ba055054dfad107253678f256)), closes [#566](https://github.com/vivliostyle/vivliostyle.js/issues/566) [#586](https://github.com/vivliostyle/vivliostyle.js/issues/586)

## [2.17.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.17.0...v2.17.1) (2022-08-09)

### Bug Fixes

- float with clear not properly positioned ([54a00b8](https://github.com/vivliostyle/vivliostyle.js/commit/54a00b8be08106fc3d463be058eaaac6d58b810c)), closes [#969](https://github.com/vivliostyle/vivliostyle.js/issues/969)
- Relative length units such as em and vw used in CSS calc() not working correctly ([5bd7ce3](https://github.com/vivliostyle/vivliostyle.js/commit/5bd7ce3d02d5e9ef9e9a0601071ebeacc9da8b2b)), closes [#968](https://github.com/vivliostyle/vivliostyle.js/issues/968)
- unnecessary warning "Property not supported by the browser: ua-list-item-count" ([f9419a3](https://github.com/vivliostyle/vivliostyle.js/commit/f9419a3b2930a507bb9dc788cc3102e3fbb881c1))

# [2.17.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.16.0...v2.17.0) (2022-07-29)

### Features

- Support CSS custom properties (variables) ([cd07654](https://github.com/vivliostyle/vivliostyle.js/commit/cd076546beaf28f9547f777a109ca10074929c8a)), closes [#540](https://github.com/vivliostyle/vivliostyle.js/issues/540)

# [2.16.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.15.8...v2.16.0) (2022-07-19)

### Bug Fixes

- Content overflow caused by line breaks in table cells that are not present in preview and appear in print ([b1d7346](https://github.com/vivliostyle/vivliostyle.js/commit/b1d73461dceefd311c7050f375456a5b3db27c2e)), closes [#958](https://github.com/vivliostyle/vivliostyle.js/issues/958)
- CSS explicit defaulting (e.g. `all: unset`, `break-inside: inherit`) may not work as expected ([745cbc2](https://github.com/vivliostyle/vivliostyle.js/commit/745cbc2af052c8c323b0bf3d27a42a598d998d7f)), closes [#956](https://github.com/vivliostyle/vivliostyle.js/issues/956)
- font-size with rem on root element causes wrong 1em size ([3bcb351](https://github.com/vivliostyle/vivliostyle.js/commit/3bcb3518d5f2e11ba1d5a1b466c2fe2cfe1ebb7e)), closes [#608](https://github.com/vivliostyle/vivliostyle.js/issues/608)
- Footnote may disappear on Adaptive Layout ([ae45017](https://github.com/vivliostyle/vivliostyle.js/commit/ae4501796829891b665be7f8273e0a63e9d41d2a)), closes [#962](https://github.com/vivliostyle/vivliostyle.js/issues/962)

### Features

- Add support for CSS 'inset' shorthand property ([2d2b8de](https://github.com/vivliostyle/vivliostyle.js/commit/2d2b8dee7952b15e43bccbd6ba037b151ad405d4))
- Add support for CSS property value keywords 'initial', 'unset' and 'revert' ([9f33464](https://github.com/vivliostyle/vivliostyle.js/commit/9f33464ac425e58834dafe476b9f862f4a5dd027))
- Add support for CSS shorthand property 'all' ([1f809cd](https://github.com/vivliostyle/vivliostyle.js/commit/1f809cd441b162fee75d0ffb1e427cef1e062f57))
- Improve CSS validator to support new property values supported in browser ([1d5f493](https://github.com/vivliostyle/vivliostyle.js/commit/1d5f4936ac1195206c182b588c0d9e64d97819ca)), closes [#940](https://github.com/vivliostyle/vivliostyle.js/issues/940)

## [2.15.8](https://github.com/vivliostyle/vivliostyle.js/compare/v2.15.7...v2.15.8) (2022-07-08)

### Bug Fixes

- Bleed not working when bleed is specified but marks and crop-offset are unspecified ([7af167a](https://github.com/vivliostyle/vivliostyle.js/commit/7af167acb684f64323738767fc4340db9307e301)), closes [#948](https://github.com/vivliostyle/vivliostyle.js/issues/948)
- Bottom border at page bottom edge disappeared on printing via Vivliostyle CLI v5.2.3 ([e1b17ce](https://github.com/vivliostyle/vivliostyle.js/commit/e1b17ce5735da083cf9255f5d85d6768492d39a2)), closes [#947](https://github.com/vivliostyle/vivliostyle.js/issues/947)
- Error: Negative or zero page area size ([52292dd](https://github.com/vivliostyle/vivliostyle.js/commit/52292dd2cbf506cbca5c79d30b6da2904d87928c)), closes [#951](https://github.com/vivliostyle/vivliostyle.js/issues/951)

## [2.15.7](https://github.com/vivliostyle/vivliostyle.js/compare/v2.15.6...v2.15.7) (2022-07-04)

### Bug Fixes

- float:left/right positioning broken on printing via Vivliostyle CLI v5.2.1 ([b7cca0d](https://github.com/vivliostyle/vivliostyle.js/commit/b7cca0d65f8b9673de46723e30f0d79738bc7a3e)), closes [#945](https://github.com/vivliostyle/vivliostyle.js/issues/945)

## [2.15.6](https://github.com/vivliostyle/vivliostyle.js/compare/v2.15.5...v2.15.6) (2022-07-03)

### Bug Fixes

- Error handling of negative or zero page area size that causes endless page generation loop ([5532449](https://github.com/vivliostyle/vivliostyle.js/commit/55324495ba233aec3be289b88af31aa7cdd0a6b6)), closes [#941](https://github.com/vivliostyle/vivliostyle.js/issues/941)
- Remove workaround for Chromium legacy layout engine ([0dc02f6](https://github.com/vivliostyle/vivliostyle.js/commit/0dc02f633e42003b63c97e603f672d04ffa3e581)), closes [1121942#c79](https://github.com/1121942/issues/c79)

## [2.15.5](https://github.com/vivliostyle/vivliostyle.js/compare/v2.15.4...v2.15.5) (2022-06-12)

### Bug Fixes

- Layout problem with Chrome>=102 ([b9d3d1f](https://github.com/vivliostyle/vivliostyle.js/commit/b9d3d1f16f624581ab6f81c3d52fd0f2e8954851)), closes [#896](https://github.com/vivliostyle/vivliostyle.js/issues/896)

## [2.15.4](https://github.com/vivliostyle/vivliostyle.js/compare/v2.15.3...v2.15.4) (2022-06-01)

### Bug Fixes

- White line left on the page bottom in output PDF ([4ed4a47](https://github.com/vivliostyle/vivliostyle.js/commit/4ed4a4756658d9cf4cb796a158b591f314953c28)), closes [#936](https://github.com/vivliostyle/vivliostyle.js/issues/936) [#934](https://github.com/vivliostyle/vivliostyle.js/issues/934)

## [2.15.3](https://github.com/vivliostyle/vivliostyle.js/compare/v2.15.2...v2.15.3) (2022-05-29)

### Bug Fixes

- break-after:avoid on heading not honored when float exists after the heading ([d1ec6ce](https://github.com/vivliostyle/vivliostyle.js/commit/d1ec6cef82c1f3935216a31ec008e78d7fc8c9b3)), closes [#904](https://github.com/vivliostyle/vivliostyle.js/issues/904)
- Error F_TASK_NOT_TOP_FRAME occurs when resizing and reformatting pages ([01ea3d3](https://github.com/vivliostyle/vivliostyle.js/commit/01ea3d3ebf42f19ac8bf5ca4447297858eb06c6f)), closes [#742](https://github.com/vivliostyle/vivliostyle.js/issues/742)
- page content missing in PDF output when bleed is specified without marks ([6fcae7c](https://github.com/vivliostyle/vivliostyle.js/commit/6fcae7c048c54d6001b9bd9ce9089e2dcb80d987)), closes [#929](https://github.com/vivliostyle/vivliostyle.js/issues/929)

## [2.15.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.15.1...v2.15.2) (2022-05-22)

### Bug Fixes

- first-letter pseudo element with float disappears when page break occurs in the parent paragraph ([99e9001](https://github.com/vivliostyle/vivliostyle.js/commit/99e9001bf04006623c0a70b8cfed4864b3bd0daa)), closes [#923](https://github.com/vivliostyle/vivliostyle.js/issues/923)
- Flexbox layout broken due to text-spacing side-effect ([0c070ca](https://github.com/vivliostyle/vivliostyle.js/commit/0c070caa14c8db0e79cdf28fdc535ddb7e33864f)), closes [#926](https://github.com/vivliostyle/vivliostyle.js/issues/926)
- hanging-punctuation/text-spacing not working correctly when a ruby element is adjacent ([71a95f9](https://github.com/vivliostyle/vivliostyle.js/commit/71a95f9438f4a739564f950aaddaa2a83f536cf6))
- showTOC() takes a long time on large HTML document ([ad50fe9](https://github.com/vivliostyle/vivliostyle.js/commit/ad50fe9bcf95ae3fb3353083b8c807711f5fa95c)), closes [#924](https://github.com/vivliostyle/vivliostyle.js/issues/924)
- SyntaxError ':not(:not(script, link, style) ~ \*)' is not a valid selector in slightly older browsers ([3389ee4](https://github.com/vivliostyle/vivliostyle.js/commit/3389ee45a68847c3ab1da77ab9f27304c3933889)), closes [#919](https://github.com/vivliostyle/vivliostyle.js/issues/919)
- wrong hanging-punctuation on half-width ideographic comma/fullstop ([8bbe420](https://github.com/vivliostyle/vivliostyle.js/commit/8bbe42051078906ca611ee9f313643caab86f4f2)), closes [#909](https://github.com/vivliostyle/vivliostyle.js/issues/909)

## [2.15.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.15.0...v2.15.1) (2022-05-06)

### Bug Fixes

- output page size slightly bigger than the specified ([ed7059d](https://github.com/vivliostyle/vivliostyle.js/commit/ed7059d7df78524ed0cade98abc7f245160311bc))

# [2.15.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.14.6...v2.15.0) (2022-05-05)

### Bug Fixes

- crop marks color should not be C0 M0 Y0 K100 when converted to CMYK ([d9386da](https://github.com/vivliostyle/vivliostyle.js/commit/d9386da94a4a9968418b4b1f93ed81de69e9bece)), closes [#910](https://github.com/vivliostyle/vivliostyle.js/issues/910)
- text-spacing causes text accessibility problem in output PDF ([5eb4f70](https://github.com/vivliostyle/vivliostyle.js/commit/5eb4f70f0918638adcf76577bca6a1272063a05a)), closes [#908](https://github.com/vivliostyle/vivliostyle.js/issues/908)

### Features

- Add crop-offset property for at-page rule ([4b8e328](https://github.com/vivliostyle/vivliostyle.js/commit/4b8e3280f6d5435cbd5b8d7c19b9d98f28a81d92)), closes [#913](https://github.com/vivliostyle/vivliostyle.js/issues/913)
- Support printing mixed page sizes ([76d1ed2](https://github.com/vivliostyle/vivliostyle.js/commit/76d1ed2c6f6d34c321edcefb534a28fb0728555a)), closes [#751](https://github.com/vivliostyle/vivliostyle.js/issues/751)

## [2.14.6](https://github.com/vivliostyle/vivliostyle.js/compare/v2.14.5...v2.14.6) (2022-04-18)

### Bug Fixes

- Fallback page size not applied on HeadlessChrome on Linux or Windows ([c57c5d6](https://github.com/vivliostyle/vivliostyle.js/commit/c57c5d62feeab35fa2b6c1366e21872633fbfdfa)), closes [#905](https://github.com/vivliostyle/vivliostyle.js/issues/905)
- Page float displayed unexpectedly in earlier page when target-counter is used ([82fde78](https://github.com/vivliostyle/vivliostyle.js/commit/82fde782f8bf5b4d8213cd7d0db2ec509dc690dc)), closes [#681](https://github.com/vivliostyle/vivliostyle.js/issues/681)
- TypeError: Cannot read properties of null ([7db46f5](https://github.com/vivliostyle/vivliostyle.js/commit/7db46f5a5f0415c516d0586b38203688e99f0611))
- Web fonts (with JavaScript) not enabled when used in the middle of large HTML file ([3ba4160](https://github.com/vivliostyle/vivliostyle.js/commit/3ba416020bbf5a12cbd1d66472aae8c258d71d9c)), closes [#901](https://github.com/vivliostyle/vivliostyle.js/issues/901)

## [2.14.5](https://github.com/vivliostyle/vivliostyle.js/compare/v2.14.4...v2.14.5) (2022-04-11)

### Bug Fixes

- hanging-punctuation caused wrong text hanging on Safari/WebKit ([49e278b](https://github.com/vivliostyle/vivliostyle.js/commit/49e278b70dad7660ef60b5805d704f0225190fa1)), closes [#894](https://github.com/vivliostyle/vivliostyle.js/issues/894)
- text-spacing caused wrong page break ([a17e775](https://github.com/vivliostyle/vivliostyle.js/commit/a17e775f2cb52ca0a10e0ab7bbd2a0ff2cace9f8)), closes [#898](https://github.com/vivliostyle/vivliostyle.js/issues/898)

## [2.14.4](https://github.com/vivliostyle/vivliostyle.js/compare/v2.14.3...v2.14.4) (2022-02-21)

### Bug Fixes

- **viewer:** tweak mouse wheel/scroll handling to prevent unexpected page moves ([2ac72a0](https://github.com/vivliostyle/vivliostyle.js/commit/2ac72a09cd79388de54475f55c04854c4bad02d3))
- wrong page break with ruby at beginning of a paragraph ([a9c50a3](https://github.com/vivliostyle/vivliostyle.js/commit/a9c50a3a80ebb886d78b94592ffdae763c7fefd3)), closes [#885](https://github.com/vivliostyle/vivliostyle.js/issues/885)

## [2.14.3](https://github.com/vivliostyle/vivliostyle.js/compare/v2.14.2...v2.14.3) (2022-02-18)

### Bug Fixes

- hanging-punctuation not working properly with non-full-width punctuation ([a3a05d3](https://github.com/vivliostyle/vivliostyle.js/commit/a3a05d3af2958a9d47f6c3a6239da02c6236a2ad)), closes [#879](https://github.com/vivliostyle/vivliostyle.js/issues/879)
- internal links broken in output PDF ([e59109a](https://github.com/vivliostyle/vivliostyle.js/commit/e59109a4b5767c0a63d2907f02c1d9f4a8c616ae)), closes [#877](https://github.com/vivliostyle/vivliostyle.js/issues/877)
- should not link to blank page generated by a spread break ([e706947](https://github.com/vivliostyle/vivliostyle.js/commit/e7069478d4259dcee039602eb5a4adf54a4a4fc1)), closes [#881](https://github.com/vivliostyle/vivliostyle.js/issues/881)

## [2.14.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.14.1...v2.14.2) (2022-02-14)

### Bug Fixes

- footnotes not positioned correctly in vertical writing mode ([4a14156](https://github.com/vivliostyle/vivliostyle.js/commit/4a1415628ba4233b91cb3171aa5080c69114c8d6)), closes [#862](https://github.com/vivliostyle/vivliostyle.js/issues/862) [#392](https://github.com/vivliostyle/vivliostyle.js/issues/392)
- hang-up with footnote/pagefloat and ::after pseudo element ([4840e7d](https://github.com/vivliostyle/vivliostyle.js/commit/4840e7d3d7cab7172924d9f7377325d0d0835d82)), closes [#869](https://github.com/vivliostyle/vivliostyle.js/issues/869)
- margin-block-end on page floats ignored in vertical writing mode ([42ab1e1](https://github.com/vivliostyle/vivliostyle.js/commit/42ab1e105ea8fbdbe4d1455e39b3efd1c6e1669c)), closes [#866](https://github.com/vivliostyle/vivliostyle.js/issues/866)
- should generate single text node for pseudo elements if possible ([bed59df](https://github.com/vivliostyle/vivliostyle.js/commit/bed59df9c469b06f8aa017f41ae8bd79c4a07cb2)), closes [#863](https://github.com/vivliostyle/vivliostyle.js/issues/863)
- use appropriate fallback page size when window size is not available ([5a90204](https://github.com/vivliostyle/vivliostyle.js/commit/5a90204095cda4f4ea8682f3494a64cdca4654ec))
- wrong indent of fullwidth opening punctuation at first line in second page ([033d63b](https://github.com/vivliostyle/vivliostyle.js/commit/033d63bfb1ece834e775446ebda7d4c438b63e45)), closes [#861](https://github.com/vivliostyle/vivliostyle.js/issues/861)

## [2.14.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.14.0...v2.14.1) (2022-02-05)

### Bug Fixes

- text-spacing not working depending on fonts ([433821e](https://github.com/vivliostyle/vivliostyle.js/commit/433821efcf9eabb98f98bed18dbee32de0626476)), closes [#858](https://github.com/vivliostyle/vivliostyle.js/issues/858) [#855](https://github.com/vivliostyle/vivliostyle.js/issues/855)

# [2.14.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.13.0...v2.14.0) (2022-02-04)

### Bug Fixes

- CSS text-orientation property was ignored in page margin boxes ([ff2bb2e](https://github.com/vivliostyle/vivliostyle.js/commit/ff2bb2ec634b9dd071363fa68162498a4f86b51f))
- do not ignore metadata (language, author) in publication manifest ([e1ec75f](https://github.com/vivliostyle/vivliostyle.js/commit/e1ec75f5a5706cd34c432e1c685c7f4d78ae30e7)), closes [#849](https://github.com/vivliostyle/vivliostyle.js/issues/849)
- follow-up fix to text-spacing and hanging-punctuation support ([6c19d40](https://github.com/vivliostyle/vivliostyle.js/commit/6c19d40ab9ec0ab9cd97526d09b66740d1502022)), closes [#853](https://github.com/vivliostyle/vivliostyle.js/issues/853) [#820](https://github.com/vivliostyle/vivliostyle.js/issues/820) [#851](https://github.com/vivliostyle/vivliostyle.js/issues/851) [#818](https://github.com/vivliostyle/vivliostyle.js/issues/818) [#814](https://github.com/vivliostyle/vivliostyle.js/issues/814) [#595](https://github.com/vivliostyle/vivliostyle.js/issues/595)
- overflow:hidden should not be default in page margin boxes ([cf25ad5](https://github.com/vivliostyle/vivliostyle.js/commit/cf25ad5cf8842916d9e64092fcc4962c6eee148c))
- page margin boxes with vertical writing-mode not properly aligned ([1e0f4d0](https://github.com/vivliostyle/vivliostyle.js/commit/1e0f4d0e75c219beedf634b37e2a06077111219b))
- TypeError occurred with TOC button when the book url has fragment ([b3b6087](https://github.com/vivliostyle/vivliostyle.js/commit/b3b60875d5f568ea45c09d518451135b064878cb)), closes [#856](https://github.com/vivliostyle/vivliostyle.js/issues/856)
- Unnecessary aria-hidden attributes caused tagged PDF output broken ([772a821](https://github.com/vivliostyle/vivliostyle.js/commit/772a821acb10c1cecc3ec9054f4e5a9d6729adfe))

### Features

- support CSS text-spacing and hanging-punctuation in generated content ([d905017](https://github.com/vivliostyle/vivliostyle.js/commit/d905017faea30054853f913294a68c3fc5760823)), closes [#820](https://github.com/vivliostyle/vivliostyle.js/issues/820)
- support the allow-end value of text-spacing and hanging-punctuation ([102aec6](https://github.com/vivliostyle/vivliostyle.js/commit/102aec675cfd80c26d4fcf97cb10f06c191c265f)), closes [#818](https://github.com/vivliostyle/vivliostyle.js/issues/818)

# [2.13.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.12.1...v2.13.0) (2022-01-17)

### Bug Fixes

- "The target resource is invalid" error caused by TOC with non-HTML links ([d90e2aa](https://github.com/vivliostyle/vivliostyle.js/commit/d90e2aa2af33a3677005a1fa4e4b93f9ac2cfee3)), closes [#839](https://github.com/vivliostyle/vivliostyle.js/issues/839)
- CSS parser error, failed to parse stylesheet ([a5a48d2](https://github.com/vivliostyle/vivliostyle.js/commit/a5a48d28a0d6f2862d7e78edc775b6f4c5e20eb7)), closes [#827](https://github.com/vivliostyle/vivliostyle.js/issues/827)
- Layout problem with Web fonts ([79cf301](https://github.com/vivliostyle/vivliostyle.js/commit/79cf301ffb7803d941e5f2e3aa7616b692d991b7)), closes [#829](https://github.com/vivliostyle/vivliostyle.js/issues/829)
- Pseudo elements should not be generated when content is none ([342f5a0](https://github.com/vivliostyle/vivliostyle.js/commit/342f5a0356e07882c6e51729f4ec4b7e514f8d65)), closes [#832](https://github.com/vivliostyle/vivliostyle.js/issues/832)
- Viewer page position should be kept after the heading ID changed ([9c80245](https://github.com/vivliostyle/vivliostyle.js/commit/9c8024542049191173160dad2df0f1a5b39c64af)), closes [#826](https://github.com/vivliostyle/vivliostyle.js/issues/826)

### Features

- Allow JavaScript in HTML documents ([ccd31da](https://github.com/vivliostyle/vivliostyle.js/commit/ccd31da5ff3eba91432953580483548cecd84859)), closes [#733](https://github.com/vivliostyle/vivliostyle.js/issues/733) [#735](https://github.com/vivliostyle/vivliostyle.js/issues/735)
- **viewer:** Add zoom URL parameter to keep zoom value on reloading ([3bdab51](https://github.com/vivliostyle/vivliostyle.js/commit/3bdab51e557ccb358be3c2c69d36448ca08fd890)), closes [#825](https://github.com/vivliostyle/vivliostyle.js/issues/825)

## [2.12.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.12.0...v2.12.1) (2021-11-19)

### Bug Fixes

- MathJax not enabled with inline TeX notation ([e7da5a2](https://github.com/vivliostyle/vivliostyle.js/commit/e7da5a21ff7f9bbaca1cbaff0864b4e797ec3683)), closes [#815](https://github.com/vivliostyle/vivliostyle.js/issues/815)
- Ruby broken at column/page break ([5dfc049](https://github.com/vivliostyle/vivliostyle.js/commit/5dfc0490a2edde4054a8e2a6c4297af095be60c4)), closes [#821](https://github.com/vivliostyle/vivliostyle.js/issues/821)
- Text with ruby overflowed at column/page break ([f15534d](https://github.com/vivliostyle/vivliostyle.js/commit/f15534d71157d1245e81eea8247f0ce3f7f92cf7)), closes [#816](https://github.com/vivliostyle/vivliostyle.js/issues/816)

# [2.12.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.11.3...v2.12.0) (2021-11-13)

### Features

- Support CSS hanging-punctuation property ([f85b36e](https://github.com/vivliostyle/vivliostyle.js/commit/f85b36e6cbae67f3d137f856ef202fd53d640c4f))
- Support CSS text-spacing property ([dfebffb](https://github.com/vivliostyle/vivliostyle.js/commit/dfebffbac1bf1ea3872c7f02e47419c250a2af34)), closes [#595](https://github.com/vivliostyle/vivliostyle.js/issues/595)

## [2.11.3](https://github.com/vivliostyle/vivliostyle.js/compare/v2.11.2...v2.11.3) (2021-10-31)

### Bug Fixes

- Error: E_FONT_FAMILY_INCONSISTENT ([9d7be19](https://github.com/vivliostyle/vivliostyle.js/commit/9d7be19df541706519a5709499a6d34b9c018efc)), closes [#797](https://github.com/vivliostyle/vivliostyle.js/issues/797)
- Page/column last line not justified when justify is specified on root ([e2c9706](https://github.com/vivliostyle/vivliostyle.js/commit/e2c97064299c72b23950b244f3c2c38cba5d7aee)), closes [#803](https://github.com/vivliostyle/vivliostyle.js/issues/803)
- Root element styles not inherited to page context in multi-column layout ([83f8ee7](https://github.com/vivliostyle/vivliostyle.js/commit/83f8ee715f3a3d57e2f8ba257ee795fe8b746654)), closes [#800](https://github.com/vivliostyle/vivliostyle.js/issues/800)
- Ruby broken when page float exists ([376db9a](https://github.com/vivliostyle/vivliostyle.js/commit/376db9afcce7c8884ed3809717d5fb41ecc25f44)), closes [#804](https://github.com/vivliostyle/vivliostyle.js/issues/804)
- Ruby with rp elements broken at page break ([11ad5cf](https://github.com/vivliostyle/vivliostyle.js/commit/11ad5cf9e26b665e0e58ea171211ba47b7cae542)), closes [#808](https://github.com/vivliostyle/vivliostyle.js/issues/808)
- Text overflow at column/page break ([824d5b6](https://github.com/vivliostyle/vivliostyle.js/commit/824d5b642ce752f23ce0bd179f06a23374eace14)), closes [#811](https://github.com/vivliostyle/vivliostyle.js/issues/811)
- Text overflow at column/page break when wbr tag is used ([57e358a](https://github.com/vivliostyle/vivliostyle.js/commit/57e358ab01348ea9e7865bf0e0fe47bf2b513162)), closes [#802](https://github.com/vivliostyle/vivliostyle.js/issues/802)
- TypeError: Cannot read properties of null (reading 'readingProgression') ([b5d4acd](https://github.com/vivliostyle/vivliostyle.js/commit/b5d4acd7288fa0e44e61ac17ca26915b54201608)), closes [#796](https://github.com/vivliostyle/vivliostyle.js/issues/796)

## [2.11.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.11.1...v2.11.2) (2021-10-17)

### Bug Fixes

- Workaround for Chromium problem of inconsistent screen and print layout ([08f2337](https://github.com/vivliostyle/vivliostyle.js/commit/08f23370cc1aa82231a9705cbe597f4137955fc7)), closes [#758](https://github.com/vivliostyle/vivliostyle.js/issues/758) [#793](https://github.com/vivliostyle/vivliostyle.js/issues/793)
- Wrong hyphenation at bottom of page ([bcbc72c](https://github.com/vivliostyle/vivliostyle.js/commit/bcbc72c45f35879351e495b69ddb22d8b41852b0)), closes [#792](https://github.com/vivliostyle/vivliostyle.js/issues/792)

## [2.11.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.11.0...v2.11.1) (2021-10-08)

### Bug Fixes

- column-fill:balance on vertical writing mode causes columns left-aligned ([fe55f36](https://github.com/vivliostyle/vivliostyle.js/commit/fe55f36543879541b3028ee52bca94d805f21879)), closes [#544](https://github.com/vivliostyle/vivliostyle.js/issues/544)
- Consecutive ruby elements cause line overflow ([7c57ddb](https://github.com/vivliostyle/vivliostyle.js/commit/7c57ddbd7602c31da084b93024ad8d730fe3a0d2))
- float:inline-start and inline-end misinterpreted as float:right ([2e71481](https://github.com/vivliostyle/vivliostyle.js/commit/2e714815265dbcba2fd938e40f2d7c5452f23018)), closes [#789](https://github.com/vivliostyle/vivliostyle.js/issues/789)
- Inline-block or ruby at beginning of a block causes unexpected page/column break ([0631dfe](https://github.com/vivliostyle/vivliostyle.js/commit/0631dfe69cf4d10dd9529b79874163d4242e2c2c)), closes [#546](https://github.com/vivliostyle/vivliostyle.js/issues/546)
- No break opportunity between math or svg ([ea08a02](https://github.com/vivliostyle/vivliostyle.js/commit/ea08a020d3db9a8e35e7e8cf6cb82d6154c04023)), closes [#750](https://github.com/vivliostyle/vivliostyle.js/issues/750)

# [2.11.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.10.0...v2.11.0) (2021-09-29)

### Bug Fixes

- **viewer:** unwanted text deselection when mouse out of buttons ([63c5335](https://github.com/vivliostyle/vivliostyle.js/commit/63c533537518084822fec004d1f252adef8286e7))

### Features

- **viewer:** Add basic text find feature ([f85d731](https://github.com/vivliostyle/vivliostyle.js/commit/f85d7313eab142e7f0b4f4967230c5d8f02b63f8)), closes [#575](https://github.com/vivliostyle/vivliostyle.js/issues/575)
- **viewer:** Disable Find and Text Smaller/Larger buttons for fixed layout EPUBs ([fa0ae2e](https://github.com/vivliostyle/vivliostyle.js/commit/fa0ae2e3aad8a91eb3d7b6be76ad91bba0aedaff))

# [2.10.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.9.1...v2.10.0) (2021-09-17)

### Bug Fixes

- Default body margin should be 0 in paged media ([874a518](https://github.com/vivliostyle/vivliostyle.js/commit/874a51828e85034aed6533f0659860f1a39edca6)), closes [#776](https://github.com/vivliostyle/vivliostyle.js/issues/776)
- Footnote counter should be predefined and available by default ([16096b2](https://github.com/vivliostyle/vivliostyle.js/commit/16096b2dc619f6e0cf702084f0dc3a09edce21f3)), closes [#723](https://github.com/vivliostyle/vivliostyle.js/issues/723)
- Named page at the first page is not applied when HTML head part is big ([0f696dc](https://github.com/vivliostyle/vivliostyle.js/commit/0f696dce748c3a9680187da10115d8e13dc0606b)), closes [#770](https://github.com/vivliostyle/vivliostyle.js/issues/770)
- Named page not properly changed when target-counter refers the page ([c303c2b](https://github.com/vivliostyle/vivliostyle.js/commit/c303c2bf3c1234dc0a333931eadb224bde505a35)), closes [#771](https://github.com/vivliostyle/vivliostyle.js/issues/771)
- Percentage font-size on :root causes wrong font-size in table with page/column breaks ([6f0e6c3](https://github.com/vivliostyle/vivliostyle.js/commit/6f0e6c3e6b4d04971e4541f905d3b3f20118760a)), closes [#549](https://github.com/vivliostyle/vivliostyle.js/issues/549)
- prevent useless warning "Property not supported by the browser: behavior" ([1462a89](https://github.com/vivliostyle/vivliostyle.js/commit/1462a892f1e87018c45a96105939f26c087a00bf))
- Remove -ms- prefixed properties for no-longer supported browsers ([7e7bf1b](https://github.com/vivliostyle/vivliostyle.js/commit/7e7bf1b10e626257fae5653091c138b5a4b9bd26))
- Root element styles should be inherited to the page context ([1a41185](https://github.com/vivliostyle/vivliostyle.js/commit/1a4118538f6b7cfb80a9174fc1ee4300a9b69501)), closes [#568](https://github.com/vivliostyle/vivliostyle.js/issues/568)
- text-combine-upright with text-indent does not work properly ([1cabb91](https://github.com/vivliostyle/vivliostyle.js/commit/1cabb91fae7ff4abc0c56ff907173e6770ef578c))
- The :not() selector not working when the argument has ID selector ([60a127f](https://github.com/vivliostyle/vivliostyle.js/commit/60a127f11cfaa5071f58eb211b91431c3ab78eec)), closes [#769](https://github.com/vivliostyle/vivliostyle.js/issues/769)

### Features

- Add support for `line-break: anywhere` ([ba60007](https://github.com/vivliostyle/vivliostyle.js/commit/ba60007f189a401a5c5508c3ac0147799d075793))
- Add support for `overflow-wrap: anywhere` ([96564af](https://github.com/vivliostyle/vivliostyle.js/commit/96564af3739b25d37954c755e1eba625eaf34a1e))
- Add support for `white-space: break-spaces` ([f563b61](https://github.com/vivliostyle/vivliostyle.js/commit/f563b61f6fe70f2e0df75df59e1e46fe9ffa1484))
- Add support for the font-variant-\* properties ([504896b](https://github.com/vivliostyle/vivliostyle.js/commit/504896bc9a388c22a7f02ac4704778063472f741)), closes [#592](https://github.com/vivliostyle/vivliostyle.js/issues/592)
- Support the min-content, max-content, and fit-content values for width and height ([9ce72b0](https://github.com/vivliostyle/vivliostyle.js/commit/9ce72b0bd0b65380516bc1e40d25561c87f86e4d)), closes [#605](https://github.com/vivliostyle/vivliostyle.js/issues/605)
- Support unicode-range descriptor ([a3f488f](https://github.com/vivliostyle/vivliostyle.js/commit/a3f488f86fe264e3dd1a895de9f0495a2c489aa1)), closes [#598](https://github.com/vivliostyle/vivliostyle.js/issues/598)

## [2.9.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.9.0...v2.9.1) (2021-09-08)

### Bug Fixes

- Page at-rule in conditional rule is applied even if condition is false ([b114396](https://github.com/vivliostyle/vivliostyle.js/commit/b11439676d49eb075174b288f4c7a5838f21c7db))

# [2.9.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.8.1...v2.9.0) (2021-09-03)

### Bug Fixes

- "TypeError: Cannot read property '1' of null" occurred in getTOC() ([d4539f7](https://github.com/vivliostyle/vivliostyle.js/commit/d4539f7d934ac0a856a9fb45befd205632a29d96))
- Vivliostyle Viewer stops working when window resizing on renderAllPages=false mode ([5ae9298](https://github.com/vivliostyle/vivliostyle.js/commit/5ae92980051fa4d816b47ed0ba8e7227670ba5da)), closes [#752](https://github.com/vivliostyle/vivliostyle.js/issues/752)
- **viewer:** HTML markup errors in the Vivliostyle Viewer start page ([aed4ea9](https://github.com/vivliostyle/vivliostyle.js/commit/aed4ea917a1e040dbfa5fdff0662621bff9dc141)), closes [#755](https://github.com/vivliostyle/vivliostyle.js/issues/755)

### Features

- Support the `@supports` CSS at-rule ([08efaef](https://github.com/vivliostyle/vivliostyle.js/commit/08efaef17b7c430ef0e3e30029480d3bb0953655)), closes [#730](https://github.com/vivliostyle/vivliostyle.js/issues/730)
- **viewer:** Add Content MathML extension in mathjax-config ([e01ffa0](https://github.com/vivliostyle/vivliostyle.js/commit/e01ffa07198fc6b7512469903372ac199bbe7063))

## [2.8.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.8.0...v2.8.1) (2021-07-14)

### Bug Fixes

- inherited text-indent ignored after page/column break ([32aba92](https://github.com/vivliostyle/vivliostyle.js/commit/32aba928339134d26a43103a007e1c52e2dd3aac)), closes [#737](https://github.com/vivliostyle/vivliostyle.js/issues/737)
- Problem on navigation to document URL without fragment from TOC ([a948394](https://github.com/vivliostyle/vivliostyle.js/commit/a948394535ef2a43d92be26aa479910219a700f2)), closes [#736](https://github.com/vivliostyle/vivliostyle.js/issues/736)
- Text disappears at page break when footnote or page float is given on before pseudo element ([d78a168](https://github.com/vivliostyle/vivliostyle.js/commit/d78a168a0b46091c05a85f02db3d8248e76c2e9e)), closes [#740](https://github.com/vivliostyle/vivliostyle.js/issues/740)
- typescript error TS2612: Property 'xxx' will overwrite the base property ([e8c52ea](https://github.com/vivliostyle/vivliostyle.js/commit/e8c52eaefbeb56e6d7333bdb573376d580f272de))
- Unnecessary reformatting when resizing window ([51e2f99](https://github.com/vivliostyle/vivliostyle.js/commit/51e2f995336343993adbdeda27a42a827b687fa4)), closes [#743](https://github.com/vivliostyle/vivliostyle.js/issues/743)

# [2.8.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.7.0...v2.8.0) (2021-04-16)

### Bug Fixes

- Failed to fetch documents when pub-manifest file has no file name extension ([7fd2e15](https://github.com/vivliostyle/vivliostyle.js/commit/7fd2e157af034c50f120658c182510ca66374949))
- InvalidNodeTypeError: Failed to execute 'setStartBefore' on 'Range': the given Node has no parent ([836b64c](https://github.com/vivliostyle/vivliostyle.js/commit/836b64cd82e56dc391b3fa814ada256a2dadde2e)), closes [#715](https://github.com/vivliostyle/vivliostyle.js/issues/715)
- Stops with error when CSS property value calc() has invalid expression ([61001a2](https://github.com/vivliostyle/vivliostyle.js/commit/61001a24abd7e327c34d1c52a834edf09b65f015)), closes [#717](https://github.com/vivliostyle/vivliostyle.js/issues/717)
- Stops with InvalidCharacterError: Failed to execute 'setAttribute' on 'Element' ([f0253fa](https://github.com/vivliostyle/vivliostyle.js/commit/f0253fa8744af1111b84dc1766cf15e5db7c95af)), closes [#718](https://github.com/vivliostyle/vivliostyle.js/issues/718)
- target-counter and forced page break caused layout problems ([377eaf9](https://github.com/vivliostyle/vivliostyle.js/commit/377eaf9da2d55c85ceee0814d553c3b3ee3ed83f)), closes [#722](https://github.com/vivliostyle/vivliostyle.js/issues/722)
- The ::first-letter pseudo-element not applied when a newline is preceding the first letter ([546ed74](https://github.com/vivliostyle/vivliostyle.js/commit/546ed7449c4c5e3fd187b07de6efbab54f5123e9)), closes [#716](https://github.com/vivliostyle/vivliostyle.js/issues/716)
- TOC panel should not have a whole document in web publication ([d95043b](https://github.com/vivliostyle/vivliostyle.js/commit/d95043b23f3a349875c520b53e957e8730f781d3)), closes [#720](https://github.com/vivliostyle/vivliostyle.js/issues/720)

### Features

- support :blank page selector ([7145f76](https://github.com/vivliostyle/vivliostyle.js/commit/7145f7631b58f9677c016b36cd57c8d2a268a469)), closes [#428](https://github.com/vivliostyle/vivliostyle.js/issues/428)

# [2.7.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.6.2...v2.7.0) (2021-04-07)

### Features

- add paper sizes ([245e39a](https://github.com/vivliostyle/vivliostyle.js/commit/245e39a32c801701e1d30decb574407c99a8347c))
- support named pages ([9fba2eb](https://github.com/vivliostyle/vivliostyle.js/commit/9fba2ebb0c20fd926dc422165b139985621e4934)), closes [#425](https://github.com/vivliostyle/vivliostyle.js/issues/425)

## [2.6.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.6.1...v2.6.2) (2021-03-25)

### Bug Fixes

- Failed to load documents from URL that contains "%26" or "%3F" etc. ([c7da706](https://github.com/vivliostyle/vivliostyle.js/commit/c7da706c7bdaeaf9848472284ff9303defe9e1d8)), closes [#711](https://github.com/vivliostyle/vivliostyle.js/issues/711)
- TypeError: Cannot read property 'anchorSlot' of undefined ([1625c81](https://github.com/vivliostyle/vivliostyle.js/commit/1625c810625999bedc28f53514c1fa11d2b539d1)), closes [#712](https://github.com/vivliostyle/vivliostyle.js/issues/712)

## [2.6.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.6.0...v2.6.1) (2021-03-23)

### Bug Fixes

- Minimum font size setting in Chrome causes ruby font size problem ([5e52c6f](https://github.com/vivliostyle/vivliostyle.js/commit/5e52c6fb8a581405d96ba5ff1165e9e01823308b)), closes [#673](https://github.com/vivliostyle/vivliostyle.js/issues/673)

# [2.6.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.5.2...v2.6.0) (2021-03-14)

### Bug Fixes

- **core:** Footnotes may cause "TypeError: Cannot read property 'styler' of null" ([fbce3c7](https://github.com/vivliostyle/vivliostyle.js/commit/fbce3c709b9b76a1833af54a9dd68a620ae1b9f3)), closes [#707](https://github.com/vivliostyle/vivliostyle.js/issues/707)
- **core:** Stops with "TypeError: Cannot read property 'toLowerCase' of undefined" ([38548ab](https://github.com/vivliostyle/vivliostyle.js/commit/38548abd013914c1bdf78d5dbcccb68ed9c043ee)), closes [#706](https://github.com/vivliostyle/vivliostyle.js/issues/706)

### Features

- **viewer:** Add Print button and improve Settings menu ([7a98a6e](https://github.com/vivliostyle/vivliostyle.js/commit/7a98a6eed2b3a97c0f696bd44d05d4f27ce772a0))
- **viewer:** MathJax config update: use default scale and margin settings ([0bedbbe](https://github.com/vivliostyle/vivliostyle.js/commit/0bedbbe7d4dd9ef2a19b4ff31b83660d140e8fd1)), closes [#593](https://github.com/vivliostyle/vivliostyle.js/issues/593)
- **viewer:** Set coreViewer to the window object to allow other program to control the viewer ([db47cef](https://github.com/vivliostyle/vivliostyle.js/commit/db47cefab875d16d6a8d7d70a6acf2c300bf581d))

## [2.5.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.5.1...v2.5.2) (2021-03-05)

### Bug Fixes

- **core:** Hang-up with footnote or page float on pseudo elements ([cf324d4](https://github.com/vivliostyle/vivliostyle.js/commit/cf324d404922b01f19e5fd675874fb4aad7ef593)), closes [#703](https://github.com/vivliostyle/vivliostyle.js/issues/703)

## [2.5.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.5.0...v2.5.1) (2021-02-28)

### Bug Fixes

- **core:** Wrong page counter value when page counter is reset in the previous doc ([a4d9e18](https://github.com/vivliostyle/vivliostyle.js/commit/a4d9e185aae96407be217d3505706216582dd0d8)), closes [#701](https://github.com/vivliostyle/vivliostyle.js/issues/701)

# [2.5.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.5.0-pre.0...v2.5.0) (2021-02-26)

### Features

- **core:** Support the :nth() page selector ([ad6f3e9](https://github.com/vivliostyle/vivliostyle.js/commit/ad6f3e9c788425097c7be3443b2032733c32cdb4)), closes [#667](https://github.com/vivliostyle/vivliostyle.js/issues/667)

## [2.5.0-pre.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.4.2...v2.5.0-pre.0) (2021-02-23)

### Bug Fixes

- **core:** spread break at beginning of a document does not work properly ([f1208bf](https://github.com/vivliostyle/vivliostyle.js/commit/f1208bf8d4a542970fdca64a0ff99679064715a7)), closes [#666](https://github.com/vivliostyle/vivliostyle.js/issues/666)
- **core:** Missing source map ([f8add2b](https://github.com/vivliostyle/vivliostyle.js/commit/f8add2bc50b4a333c1d62806675adfa05eb3b61e)), closes [#695](https://github.com/vivliostyle/vivliostyle.js/issues/695)

### Features

- **viewer:** Configuration flags ([2073f28](https://github.com/vivliostyle/vivliostyle.js/commit/2073f28cad3a04b379bbe42555e3b0c3f90ecd49)), closes [#692](https://github.com/vivliostyle/vivliostyle.js/issues/692)

## [2.4.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.4.1...v2.4.2) (2021-01-25)

### Bug Fixes

- top margin at forced break was ignored when target-counter is used ([c8485ad](https://github.com/vivliostyle/vivliostyle.js/commit/c8485ad668fd462fca15c960660c154388214bc9)), closes [#690](https://github.com/vivliostyle/vivliostyle.js/issues/690)
- **react:** Add react-dom to peer deps ([3325031](https://github.com/vivliostyle/vivliostyle.js/commit/33250317db52c01c338796f1b5d72eb931a688c7))
- **react:** init core-viewer once even if source is updated ([56f3d1b](https://github.com/vivliostyle/vivliostyle.js/commit/56f3d1b30440e5a21f88e43ea07aafa6e3ba3ec2))
- **react:** remove incorrect startPage ([7f7951c](https://github.com/vivliostyle/vivliostyle.js/commit/7f7951c8e059af317254820a1529d4c2776130c9))

## [2.4.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.4.0...v2.4.1) (2021-01-12)

### Bug Fixes

- Page float displayed unexpectedly in earlier page when target-counter is used ([34952e9](https://github.com/vivliostyle/vivliostyle.js/commit/34952e97636236b71f520f9feccc747b65aca85c)), closes [#681](https://github.com/vivliostyle/vivliostyle.js/issues/681)

# [2.4.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.3.0...v2.4.0) (2020-12-28)

### Features

- Support named strings for running headers and footers ([e02a06c](https://github.com/vivliostyle/vivliostyle.js/commit/e02a06c2bb7400e61e5c956aef90b31004ad2685)), closes [#545](https://github.com/vivliostyle/vivliostyle.js/issues/545)

# [2.3.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.2.3...v2.3.0) (2020-12-07)

### Bug Fixes

- break-before:left/right is ignored when the previous block has break-after:page, etc. ([01092f1](https://github.com/vivliostyle/vivliostyle.js/commit/01092f1113b37a3bcdfc0c59f3e194dc46be5704)), closes [#676](https://github.com/vivliostyle/vivliostyle.js/issues/676)
- CSS 'hyphens' property specified on the root element is ignored ([dfb9f87](https://github.com/vivliostyle/vivliostyle.js/commit/dfb9f876cdbe86c81474d14e427fd384f8fbda9c)), closes [#674](https://github.com/vivliostyle/vivliostyle.js/issues/674)

### Features

- Support EPUB spine properties page-spread-left and -right ([38b0774](https://github.com/vivliostyle/vivliostyle.js/commit/38b0774e8e2159f17335d57b95c22bcfb29913f9)), closes [#671](https://github.com/vivliostyle/vivliostyle.js/issues/671)

## [2.2.3](https://github.com/vivliostyle/vivliostyle.js/compare/v2.2.2...v2.2.3) (2020-11-28)

**Note:** Version bump only for package vivliostyle

## [2.2.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.2.1...v2.2.2) (2020-11-28)

### Bug Fixes

- **viewer:** Fix UI stylesheet problem for print ([5244462](https://github.com/vivliostyle/vivliostyle.js/commit/5244462df2f1373c857835d678f1f8374aeda033))

## [2.2.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.2.0...v2.2.1) (2020-11-26)

### Bug Fixes

- **viewer:** bug in v2.2.0 "TypeError: Cannot read property 'toString' of null" ([08cf029](https://github.com/vivliostyle/vivliostyle.js/commit/08cf02981b4fa42f31065730bc24ffbab5414b25))
- **viewer:** Mouse wheel should be able to use to scroll TOC when TOC is active ([c6c5eb8](https://github.com/vivliostyle/vivliostyle.js/commit/c6c5eb8416ef6fcb174ec86ae53e59fd4e67c570))

# [2.2.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.1.4...v2.2.0) (2020-11-26)

### Features

- **viewer:** Add page slider in Vivliostyle Viewer UI ([3e80c67](https://github.com/vivliostyle/vivliostyle.js/commit/3e80c678b2c5374361ddf81fe16b14c057800146)), closes [#670](https://github.com/vivliostyle/vivliostyle.js/issues/670)
- **viewer:** Mouse wheel support for page navigation ([94113f6](https://github.com/vivliostyle/vivliostyle.js/commit/94113f6377dd9a503a4ae17437da50434590aa66))

## [2.1.4](https://github.com/vivliostyle/vivliostyle.js/compare/v2.1.3...v2.1.4) (2020-10-30)

### Bug Fixes

- negative z-index on `[@page](https://github.com/page) {...}` causes page (margin-box) content to disappear ([000eed6](https://github.com/vivliostyle/vivliostyle.js/commit/000eed65c2527216f0be85433e6ccbfa7f4a07a9)), closes [#665](https://github.com/vivliostyle/vivliostyle.js/issues/665)

## [2.1.3](https://github.com/vivliostyle/vivliostyle.js/compare/v2.1.2...v2.1.3) (2020-09-30)

### Bug Fixes

- Internal links and TOC links not working when the document URL has %-encoded characters ([bdabb71](https://github.com/vivliostyle/vivliostyle.js/commit/bdabb71a28ed2e5f65087142cbb220220fe56aee)), closes [#662](https://github.com/vivliostyle/vivliostyle.js/issues/662)
- page display shakes horizontally when all pages finish loading ([18ab3c9](https://github.com/vivliostyle/vivliostyle.js/commit/18ab3c9c03592f7339392460409a1994db42f2af)), closes [#663](https://github.com/vivliostyle/vivliostyle.js/issues/663)
- SyntaxError: Invalid regular expression: invalid group specifier name, on Safari ([3a70707](https://github.com/vivliostyle/vivliostyle.js/commit/3a70707899194a8b63a8461fa323d929120aabd5)), closes [#664](https://github.com/vivliostyle/vivliostyle.js/issues/664)

## [2.1.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.1.2-pre.5...v2.1.2) (2020-09-28)

**Note:** Version bump only for package vivliostyle

## [2.1.2-pre.5](https://github.com/vivliostyle/vivliostyle.js/compare/v2.1.2-pre.4...v2.1.2-pre.5) (2020-09-28)

### Bug Fixes

- Relative URLs in pub-manifest are not resolved properly when the pub-manifest is linked from HTML elsewhere ([b6fe7c1](https://github.com/vivliostyle/vivliostyle.js/commit/b6fe7c11e84094a2abc12db6950862e205760e6c)), closes [#661](https://github.com/vivliostyle/vivliostyle.js/issues/661)
- TOC is not enabled when TOC exists in HTML but is not specified in the manifest ([ea280a1](https://github.com/vivliostyle/vivliostyle.js/commit/ea280a1a4b0d8e2868b4eca260f45695f9302511)), closes [#659](https://github.com/vivliostyle/vivliostyle.js/issues/659)

## [2.1.2-pre.4](https://github.com/vivliostyle/vivliostyle.js/compare/v2.1.2-pre.3...v2.1.2-pre.4) (2020-09-27)

### Bug Fixes

- "404 Not Found" error message does not appear when bookMode=true ([43b137c](https://github.com/vivliostyle/vivliostyle.js/commit/43b137cc8d7a40f602ca74fef50fb5698f436bbd)), closes [#660](https://github.com/vivliostyle/vivliostyle.js/issues/660)

## [2.1.2-pre.3](https://github.com/vivliostyle/vivliostyle.js/compare/v2.1.2-pre.2...v2.1.2-pre.3) (2020-09-25)

**Note:** Version bump only for package vivliostyle

## [2.1.2-pre.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.1.2-pre.1...v2.1.2-pre.2) (2020-09-25)

### Bug Fixes

- improve error messages when failed to load, wrongly mentioning CORS problem ([55843cf](https://github.com/vivliostyle/vivliostyle.js/commit/55843cf0ee6dff9ccda79255ed402693354d06ca)), closes [#638](https://github.com/vivliostyle/vivliostyle.js/issues/638)

## [2.1.2-pre.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.1.2-pre.0...v2.1.2-pre.1) (2020-09-24)

### Bug Fixes

- 'start' and 'value' attributes on OL and LI elements are ignored ([0aea654](https://github.com/vivliostyle/vivliostyle.js/commit/0aea654032e532d0613da777731a1c0482f4387b)), closes [#654](https://github.com/vivliostyle/vivliostyle.js/issues/654)
- Error occurs by links to external site in TOC ([fd4af3e](https://github.com/vivliostyle/vivliostyle.js/commit/fd4af3e830b736d0387479d562e746c3e0603078)), closes [#657](https://github.com/vivliostyle/vivliostyle.js/issues/657)
- HTML 'hidden' attribute is ignored ([bf51734](https://github.com/vivliostyle/vivliostyle.js/commit/bf5173495959a8b34376566bfeaca8cd234ed35a)), closes [#653](https://github.com/vivliostyle/vivliostyle.js/issues/653)
- Style elements in the body element should not be ignored ([d8603c3](https://github.com/vivliostyle/vivliostyle.js/commit/d8603c319ab065786fd3afeb0c7da0f1beb4c5e9)), closes [#655](https://github.com/vivliostyle/vivliostyle.js/issues/655)
- TOC element with 'hidden' attribute should be hidden in the page but visible in TOC panel ([19d8f62](https://github.com/vivliostyle/vivliostyle.js/commit/19d8f62a4c689c955e374db39b76f2b956457431))

## [2.1.2-pre.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.1.1...v2.1.2-pre.0) (2020-09-18)

### Bug Fixes

- EPUBCFI with %-encoded characters not working ([309ab42](https://github.com/vivliostyle/vivliostyle.js/commit/309ab4282f163b3239c03aaf4013bf20b4684463)), closes [#650](https://github.com/vivliostyle/vivliostyle.js/issues/650)
- Internal links not working when the URL fragment has %-encoded characters ([f12e9c5](https://github.com/vivliostyle/vivliostyle.js/commit/f12e9c51a5f19356d24d258b7142cee497d61bb3)), closes [#649](https://github.com/vivliostyle/vivliostyle.js/issues/649)
- Reloading causes unexpected move to the previous page ([8f872e1](https://github.com/vivliostyle/vivliostyle.js/commit/8f872e1d0ae1dc7421a2d7a70d0dad96854b00d4)), closes [#651](https://github.com/vivliostyle/vivliostyle.js/issues/651)

## [2.1.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.1.0...v2.1.1) (2020-06-30)

### Bug Fixes

- only generate commonjs ([08f6410](https://github.com/vivliostyle/vivliostyle.js/commit/08f64109a9a7ef485b0b8d783f2c0f3f969a1151))

## [2.1.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.1.0-pre.3...v2.1.0) (2020-06-30)

**Note:** Version bump only for package vivliostyle

## [2.1.0-pre.3](https://github.com/vivliostyle/vivliostyle.js/compare/v2.1.0-pre.2...v2.1.0-pre.3) (2020-06-30)

### Bug Fixes

- change epage type to number ([a059d11](https://github.com/vivliostyle/vivliostyle.js/commit/a059d1156d2bd10fc3dbc902ee1c128620c46e2b))

## [2.1.0-pre.2](https://github.com/vivliostyle/vivliostyle.js/compare/v2.1.0-pre.1...v2.1.0-pre.2) (2020-06-30)

**Note:** Version bump only for package vivliostyle

## [2.1.0-pre.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.1.0-pre.0...v2.1.0-pre.1) (2020-06-30)

### Bug Fixes

- simplify build dep graph ([8b5467d](https://github.com/vivliostyle/vivliostyle.js/commit/8b5467df34c784b399f051e04f796917a13e91d7))
- **core:** main prop ([234879a](https://github.com/vivliostyle/vivliostyle.js/commit/234879aa2dab028db37af0b124d07170a8020d1d))
- **core:** move resources ([1ad7bef](https://github.com/vivliostyle/vivliostyle.js/commit/1ad7beff99bb339ff2635792c232f99a9117e723))
- **react:** properly handle epage ([65b2a2c](https://github.com/vivliostyle/vivliostyle.js/commit/65b2a2c439dbe7e0e7a65ed6decb9f351e67157b))

### Features

- **react:** support all documentOptions ([9408681](https://github.com/vivliostyle/vivliostyle.js/commit/940868170a2caa117104414ff772da0a52d29c2b))
- support userStyleSheet and authorStyleSheet ([b0a68ca](https://github.com/vivliostyle/vivliostyle.js/commit/b0a68ca4517c67ede042fbda3b953a9a73eb50c8))
- **react:** add renderer ([3eb027b](https://github.com/vivliostyle/vivliostyle.js/commit/3eb027b5e231386cd23430d192741a9eda330c2c))
- **react:** implement Renderer component ([49afd58](https://github.com/vivliostyle/vivliostyle.js/commit/49afd58e5a5a8434516502790fedfae6988c16b5))
- **react:** page navigation ([4b39a9b](https://github.com/vivliostyle/vivliostyle.js/commit/4b39a9b7854a1397da566229394d73c1d7033f06))
- **react:** VivliostyleViewer component ([b857860](https://github.com/vivliostyle/vivliostyle.js/commit/b85786010211f5f62c1159c4241bd82cc3f8644d))

## [2.1.0-pre.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.0.0...v2.1.0-pre.0) (2020-05-13)

### Bug Fixes

- epub metadata sorts and uses "scheme" correctly ([301e5b4](https://github.com/vivliostyle/vivliostyle.js/commit/301e5b43d4b3349975085d26e096df73d7cf5258))
- improve type safety of epub metadata parsing ([b4dc5e2](https://github.com/vivliostyle/vivliostyle.js/commit/b4dc5e2319834f67a600afe2cd2780c573e1303c))

### Features

- add core viewer method to export the toc ([f080aa5](https://github.com/vivliostyle/vivliostyle.js/commit/f080aa54b70b8cf06a52bdd98f4e7fa29414fe83))
- add core viewer methods to export metadata ([d4f700c](https://github.com/vivliostyle/vivliostyle.js/commit/d4f700c33e2421a8032f5454aab6adb252e29f34))
- support reading role properties from epub metadata ([955d01d](https://github.com/vivliostyle/vivliostyle.js/commit/955d01d99db974f44f9d8c00d6e1b5e55b9cc3f8))

## [2.0.0](https://github.com/vivliostyle/vivliostyle.js/compare/v2.0.0-pre.13...v2.0.0) (2020-04-03)

**Note:** Version bump only for package vivliostyle

## [2.0.0-pre.13](https://github.com/vivliostyle/vivliostyle.js/compare/v2.0.0-pre.12...v2.0.0-pre.13) (2020-04-02)

**Note:** Version bump only for package vivliostyle

## [2.0.0-pre.12](https://github.com/vivliostyle/vivliostyle.js/compare/v2.0.0-pre.11...v2.0.0-pre.12) (2020-04-02)

### Bug Fixes

- use generics for setTimeout ([9cedc74](https://github.com/vivliostyle/vivliostyle.js/commit/9cedc7486e6c3508f0f406be6bd025667d338c20))

## [2.0.0-pre.11](https://github.com/vivliostyle/vivliostyle.js/compare/v2.0.0-pre.10...v2.0.0-pre.11) (2020-04-01)

**Note:** Version bump only for package vivliostyle

## [2.0.0-pre.10](https://github.com/vivliostyle/vivliostyle.js/compare/v2.0.0-pre.9...v2.0.0-pre.10) (2020-03-26)

### Features

- update "start-webserver" and add "start-viewer" scripts/batch files ([b4ac9ea](https://github.com/vivliostyle/vivliostyle.js/commit/b4ac9eaffd4980cf69440327ccf25499b7420d96))

## [2.0.0-pre.9](https://github.com/vivliostyle/vivliostyle.js/compare/v2.0.0-pre.8...v2.0.0-pre.9) (2020-03-20)

**Note:** Version bump only for package vivliostyle

## [2.0.0-pre.8](https://github.com/vivliostyle/vivliostyle.js/compare/v2.0.0-pre.7...v2.0.0-pre.8) (2020-03-16)

### Features

- update Vivliostyle logo images ([cea5822](https://github.com/vivliostyle/vivliostyle.js/commit/cea58226c97e2cc4a84d6af57d566fbdf722579b))
- **viewer:** new URL parameters ([1fe081c](https://github.com/vivliostyle/vivliostyle.js/commit/1fe081cf6df45338f83725d6d9dc027fd5dc5343)), closes [#628](https://github.com/vivliostyle/vivliostyle.js/issues/628)

## [2.0.0-pre.7](https://github.com/vivliostyle/vivliostyle.js/compare/v2.0.0-pre.6...v2.0.0-pre.7) (2020-01-03)

### Bug Fixes

- "Received an empty response" error on web servers that don't know XHTML MIME type ([6e7c6ba](https://github.com/vivliostyle/vivliostyle.js/commit/6e7c6ba5cd871d98d0177bdcdf29b2fa14788315))
- **core:** TypeError: Cannot read property 'cell' of undefined ([0598e6c](https://github.com/vivliostyle/vivliostyle.js/commit/0598e6c2cc4ae11f8612346e95098bbe3f531d52)), closes [#623](https://github.com/vivliostyle/vivliostyle.js/issues/623)

## [2.0.0-pre.6](https://github.com/vivliostyle/vivliostyle.js/compare/v2.0.0-pre.5...v2.0.0-pre.6) (2019-12-23)

**Note:** Version bump only for package vivliostyle

## [2.0.0-pre.5](https://github.com/vivliostyle/vivliostyle.js/compare/v2.0.0-pre.4...v2.0.0-pre.5) (2019-12-23)

### Bug Fixes

- document links ([ce486d9](https://github.com/vivliostyle/vivliostyle.js/commit/ce486d94da6dd6816a169c3765c6b2ae7e4106b5))
- export PrintConfig ([f6d21b3](https://github.com/vivliostyle/vivliostyle.js/commit/f6d21b360fc9a1625f534a3a298fcdaf7d621b4b))
- version typo ([deb3c17](https://github.com/vivliostyle/vivliostyle.js/commit/deb3c178360eb8ab3acd5e0686ff005ac4e3630a))

## [2.0.0-pre.1](https://github.com/vivliostyle/vivliostyle.js/compare/v2.0.0-pre.0...v2.0.0-pre.1) (2019-12-15)

**Note:** Version bump only for package vivliostyle

## 2019.11.100-pre - 2019-11-26

### Fixed

- Fix error on logical border shorthand properties
  - <https://github.com/vivliostyle/vivliostyle.js/pull/561>
- Fix bug: Internal links don't work when publication URL has ".html"
  - <https://github.com/vivliostyle/vivliostyle.js/pull/558>
- Fix bug: Links to document with Vivliostyle Viewer with relative URL don't work
  - <https://github.com/vivliostyle/vivliostyle.js/pull/560>

### Changed

- Source code and build
  - Change directory structure <https://github.com/vivliostyle/vivliostyle.js/pull/552>
  - [Viewer UI]
    - Convert src/js to TypeScript <https://github.com/vivliostyle/vivliostyle-ui/pull/79>
    - Replace compass to Sass <https://github.com/vivliostyle/vivliostyle-ui/pull/76>
    - Introduce Stylelint https://github.com/vivliostyle/vivliostyle-ui/pull/77>
    - Introduce ESLint <https://github.com/vivliostyle/vivliostyle-ui/pull/75>
    - Introduce prettier <https://github.com/vivliostyle/vivliostyle-ui/pull/72> <https://github.com/vivliostyle/vivliostyle-ui/pull/73>, <https://github.com/vivliostyle/vivliostyle-ui/pull/80>

## [2019.8.101](https://github.com/vivliostyle/vivliostyle.js/releases/tag/2019.8.101) - 2019-08-20

### Fixed

- [Viewer UI] Fix error on keyboard navigation
  - <https://github.com/vivliostyle/vivliostyle-ui/commit/7a7db2c>
- Fix auto resize not working
  - <https://github.com/vivliostyle/vivliostyle.js/commit/2245bba4>, <https://github.com/vivliostyle/vivliostyle.js/commit/b833976e>

## [2019.8.100](https://github.com/vivliostyle/vivliostyle.js/releases/tag/2019.8.100) - 2019-08-16

### Changed

- Vivliostyle.js source code is now written in TypeScript
  - <https://github.com/vivliostyle/vivliostyle.js/pull/536>
  - See [Development](https://github.com/vivliostyle/vivliostyle.js/wiki/Development) and [Migration to TypeScript finished](https://github.com/vivliostyle/vivliostyle.js/tree/master/src/ts)
- Transpile to multiple targets, `lib/vivliostyle.min.js` for ES2018 and `lib/vivliostyle-es5.min.js` for ES5.
  - <https://github.com/vivliostyle/vivliostyle.js/pull/538>
- Resources such as UA stylesheets are no longer downloaded separately
  - <https://github.com/vivliostyle/vivliostyle.js/pull/537>
- Remove large sample files from the download package and the npm package
  - <https://github.com/vivliostyle/vivliostyle.js/commit/5c3becac>, <https://github.com/vivliostyle/vivliostyle.js/commit/245c9e7d>
  - The download package (vivliostyle-js-latest.zip) size was 6.8MB and now reduced to 1.4MB.
  - Vivliostyle sample files are moved from the vivliostyle.js repository to [vivliostyle_doc](https://github.com/vivliostyle/vivliostyle_doc) repository.

### Fixed

- Fix error "Failed to fetch a source document" with web publications on Microsoft Edge
  - <https://github.com/vivliostyle/vivliostyle.js/commit/1ed01afc>
- Fix error "empty response for EPUB OPF" on some web servers that don't know the MIME type for .opf
  - <https://github.com/vivliostyle/vivliostyle.js/commit/db8e9bcb>

## [2019.1.106](https://github.com/vivliostyle/vivliostyle.js/releases/tag/2019.1.106) - 2019-06-14

### Fixed

- Workaround for Firefox printing problem
  - <https://github.com/vivliostyle/vivliostyle.js/issues/525>
- Fix error occurring when `@page` size has vw/vh units
  - <https://github.com/vivliostyle/vivliostyle.js/commit/e1d7023c>

## [2019.1.105](https://github.com/vivliostyle/vivliostyle.js/releases/tag/2019.1.105) - 2019-04-23

### Fixed

- Fix again the bug that cannot load unzipped EPUB when directory listing is enabled on the server
  - <https://github.com/vivliostyle/vivliostyle.js/commit/5229e760>
- Fix bug that duplicate page margin box content appears at bottom of pages
  - <https://github.com/vivliostyle/vivliostyle.js/pull/515>
- Fix bug that the operator `!=` in `-epubx-expr()` causes CSS parser error and fails page generation
  - <https://github.com/vivliostyle/vivliostyle.js/commit/7ed551fa>
- Fix problem that some properties are ignored on page partition or margin box context
  - <https://github.com/vivliostyle/vivliostyle.js/commit/1b9d589c>
- Fix problem that `text-combine-upright: all` does not work on WebKit
  - <https://github.com/vivliostyle/vivliostyle.js/commit/e87924a2>

## [2019.1.103](https://github.com/vivliostyle/vivliostyle.js/releases/tag/2019.1.103) - 2019-04-05

### Fixed

- Fix problem that page background color is not painted in the bleed area
  - <https://github.com/vivliostyle/vivliostyle.js/commit/0fcba151>
- Fix problem that vw/vh units, calc(), -epubx-expr() are invalid on shorthand properties
  - <https://github.com/vivliostyle/vivliostyle.js/commit/779d0305>
- Fix problem that env(doc-title) etc. doesn't work when used as a part of the `content` property value list
  - <https://github.com/vivliostyle/vivliostyle.js/commit/b205b30d>
- Fix bug that TOC box is not properly generated when Adaptive Layout style sheet is used
  - <https://github.com/vivliostyle/vivliostyle.js/commit/62a96460>, <https://github.com/vivliostyle/vivliostyle.js/commit/fd1c3df9>, <https://github.com/vivliostyle/vivliostyle.js/commit/ec05c74b>
- Fix TOC box keyboard navigation: focus lost when closing a tree item without closing the sub tree items
  - <https://github.com/vivliostyle/vivliostyle.js/commit/71bec60d>
- Fix again the bug that cannot load unzipped EPUB when directory listing is enabled on the server
  - <https://github.com/vivliostyle/vivliostyle.js/commit/6cbe8244>
- Fix problem that resizing causes unexpected page move, first page to next.
  - <https://github.com/vivliostyle/vivliostyle.js/commit/34be45f9>
- Fix problem that page spread is not centered properly when left/right page widths differ
  - <https://github.com/vivliostyle/vivliostyle.js/commit/13829261>
- Fix problem that the specified viewport size (e.g. fixed EPUB's) causes wrong page resizing
  - <https://github.com/vivliostyle/vivliostyle.js/commit/e0e69664>, <https://github.com/vivliostyle/vivliostyle.js/commit/110203be>
- Fix problem that large images may disappear when printing with zero page margin
  - <https://github.com/vivliostyle/vivliostyle.js/pull/514>
- [Viewer UI] Fix problem that the default page size auto is not respected when print to PDF
  - <https://github.com/vivliostyle/vivliostyle-ui/commit/fff481c>
- [Viewer UI] Fix userStyle CSS parsing and encoding problems
  - <https://github.com/vivliostyle/vivliostyle-ui/commit/1c469a8>, <https://github.com/vivliostyle/vivliostyle-ui/commit/c98331e>, <https://github.com/vivliostyle/vivliostyle.js/commit/60fb2106>

### Changed

- Support color name 'rebeccapurple'
  - <https://github.com/vivliostyle/vivliostyle.js/commit/d329ff08>
- [Viewer UI] Change the order to hide the menu buttons on small screen
  - <https://github.com/vivliostyle/vivliostyle-ui/commit/d47fbf7>
- [Viewer UI] Adjust FontSize decrease/increase values effective on Text:Smaller/Larger buttons
  - <https://github.com/vivliostyle/vivliostyle-ui/commit/437e488>
- [Viewer UI] Improve "fontSize" URL parameter: accept percent and fraction
  - <https://github.com/vivliostyle/vivliostyle-ui/commit/015a193>

## [2019.1.102](https://github.com/vivliostyle/vivliostyle.js/releases/tag/2019.1.102) - 2019-03-04

### Fixed

- Fix bug that cannot load unzipped EPUB when directory listing is enabled on the server
  - <https://github.com/vivliostyle/vivliostyle.js/commit/6d741b35>

## [2019.1.101](https://github.com/vivliostyle/vivliostyle.js/releases/tag/2019.1.101) - 2019-02-27

### Added

- TOC (Table of Contents) navigation is now enabled
  - <https://github.com/vivliostyle/vivliostyle.js/pull/498>, <https://github.com/vivliostyle/vivliostyle.js/pull/511>
  - TOC box generation is enabled when `#b=` Viewer parameter (= Viewer.loadPublication() function) is used, and the publication has TOC data. In HTML documents, TOC is marked up with e.g. `<nav role="doc-toc">`. Vivliostyle recognizes element that is selected with CSS selector `[role=doc-toc], [role=directory], nav li, .toc, #toc` as a TOC element.
  - [Viewer UI] <https://github.com/vivliostyle/vivliostyle-ui/pull/62>
- Support Web Publications and similar multi-HTML documents
  - <https://github.com/vivliostyle/vivliostyle.js/pull/511>
  - Supported document types with `#b=` Viewer parameter (= Viewer.loadPublication() function):
    - Unzipped EPUB
      - URL of the OPF file can be specified as well as the top directory of the unzipped EPUB files.
    - Web publication (a collection of HTML documents with reading order)
      - URL of the primary entry page or manifest file can be specified.
      - For the format of Web publication manifest, W3C draft [Web Publications](https://w3c.github.io/wpub/) and [Readium Web Publication Manifest](https://github.com/readium/webpub-manifest/) are supported.
    - (X)HTML document
      - When (X)HTML document URL is specified, the URL is treated as primary entry page's, and a series of HTML files are automatically loaded.
        - When the web publication manifest is specified in the primary entry page (X)HTML document, the readingOrder in the manifest is used.
        - If manifest is not specified or "readingOrder" is not in the manifest, the (X)HTML documents linked from the TOC element that is selected with CSS selector `[role=doc-toc], [role=directory], nav li, .toc, #toc` are loaded.
- Support loading documents from GitHub and some specific URLs
  - <https://github.com/vivliostyle/vivliostyle.js/pull/499>, <https://github.com/vivliostyle/vivliostyle.js/pull/505>, <https://github.com/vivliostyle/vivliostyle.js/commit/3424d965>
  - GitHub and Gist URLs can be directly specified. Vivliostyle loads raw github/gist content when github/gist URL is specified.
  - Aozorabunko ([青空文庫](https://www.aozora.gr.jp/)) (X)HTML URL can be specified. Vivliostyle loads Aozorabunko's raw github content when Aozorabunko (X)HTML URL is specified.
  - JS Bin URL is converted to JS Bin output URL and can be loaded. This is useful for testing Vivliostyle output from small HTML + CSS code, as well as Gist.
- Publication title and individual HTML document title are now passed to viewer UI
  - https://github.com/vivliostyle/vivliostyle.js/pull/501
  - [Viewer UI] Reflects viewing document title to the web page title.
    - <https://github.com/vivliostyle/vivliostyle-ui/pull/61>
- `env(pub-title)` and `env(doc-title)` environment variables for page headers with publication/document titles
  - <https://github.com/vivliostyle/vivliostyle.js/pull/512>
  - Spec: [CSS Environment Variables Module Level 1](https://drafts.csswg.org/css-env/) defines `env()` function, but `env(pub-title)` and `env(doc-title)` are not yet defined so far.
  - `env(pub-title)`: publication title = EPUB, Web publication, or primary entry page HTML title. Enabled when `#b=` Viewer parameter (= Viewer.loadPublication() function) is used.
  - `env(doc-title)`: document title = HTML title, which may be chapter or section title in a publication composed of multiple HTML documents
  - When title data are not found, i.e. no `<title>` element in HTML, or env(pub-title) with `#x=` Viewer parameter (= Viewer.loadDocument() function), the empty string "" is returned.
- Viewport-percentage length units: vw, vh, vi, vb, vmin, vmax, and page-size-percentage units pvw, pvh, pvi, pvb, pvmin, pvmax
  - <https://github.com/vivliostyle/vivliostyle.js/pull/507>
  - Spec: [CSS Values and Units - Viewport-percentage lengths](https://drafts.csswg.org/css-values/#viewport-relative-lengths), but page-size-percentage units are not defined so far.
  - Note: On paged media context, the viewport-percentage units vw, vh, vi, vb, vmin, vmax are relative to the size of the page area, i.e., the content area of a page box and not including margin, border and padding specified on `@page` rule. This makes a lot of sense, but page size relative units may also be necessary. The pvw, pvh, pvi, pvb, pvmin, pvmax units are similar to the vw, vh, vi, vb, vmin, vmax but the reference size is the page size including page margins.
- Support CSS `calc()` function
  - <https://github.com/vivliostyle/vivliostyle.js/pull/507>
  - Spec: [CSS Values and Units - Mathematical Expressions](https://drafts.csswg.org/css-values/#calc-notation)
  - In addition to `calc()` function, `min()` and `max()` functions can be used inside `calc()` function.
  - Limitation: Percentage value in `calc()` is not calculated correctly
    - This `calc()` implementation is made simply reusing [Adaptive Layout `-epubx-expr()` function](http://www.idpf.org/epub/pgt/#s2.1), so there are some limitations for now.
- [Viewer UI] New "User Style Preferences" in the Settings panel
  - <https://github.com/vivliostyle/vivliostyle-ui/pull/64>
  - New settings: Page Margins, Page Breaks (widows/orphans), Images, Text (base font-size, line-height, font-family)
  - User style CSS code is shown and editable in "CSS Details" box
  - User style CSS is saved in the URL parameter `userStyle=data:,/*<viewer>*/`…`/*</viewer>*/` and not disappear when reloading, and can be bookmarked in browser.
  - "Font size (%)" reflects the ViewerOptions.fontSize that can be increase/decrease with "Text: larger/smaller" buttons, and this setting is saved in the new URL parameter `fontSize=`.
- [Viewer UI] Vivliostyle Viewer start page with document URL input and usage description
  - <https://github.com/vivliostyle/vivliostyle-ui/pull/65>
  - When document URL parameter (`#b=` or `#x=`) is not specified, the start page is now displayed.
  - Document URL entered by user is reflected in the URL parameter `#b=`, and 　 when the Enter key is pressed, the document is loaded.

### Changed

- Render All Pages (On/Off) setting
  - <https://github.com/vivliostyle/vivliostyle.js/pull/497>
  - On: for Print (all pages printable, page count works as expected)
  - Off: for Read (quick loading with rough page count) -- This mode is necessary for viewing large publication composed of a lot of HTML documents.
  - [Viewer UI] <https://github.com/vivliostyle/vivliostyle-ui/pull/60>, <https://github.com/vivliostyle/vivliostyle-ui/pull/61>
    - This setting can be specified in setting panel and URL parameter `renderAllPages=[true|false]`.
    - The default setting is `renderAllPages=false` for `#b=` (Book view) and `renderAllPages=true` for `#x=` (individual (X)HTML document).
- Enabled 'vivliostyle' media type by default
  - <https://github.com/vivliostyle/vivliostyle.js/pull/500>
  - This can be used like 'print' media type, and useful for distinguish Vivliostyle specific style sheets from general print style sheets.
- Added style rule `h1,h2,h3,h4,h5,h6 { break-after: avoid; }` to the default style sheet to avoid page/column breaks after headings by default.
  - <https://github.com/vivliostyle/vivliostyle.js/commit/39421943>
- Removed the workaround for Microsoft Edge's `text-justify: inter-ideograph` problem
  - <https://github.com/vivliostyle/vivliostyle.js/commit/457b5795>
- Improved error messages when document loading failed.
  - <https://github.com/vivliostyle/vivliostyle.js/pull/511>, <https://github.com/vivliostyle/vivliostyle.js/commit/c2df75fb>
- Renamed the function corresponding the `#b=` Viewer parameter, `loadEPUB()` to `loadPublication()`, that is now not only for EPUB.
  - <https://github.com/vivliostyle/vivliostyle.js/commit/7e909f99>

### Fixed

- Fix bug that media attribute is not honored on `<style>` element.
  - <https://github.com/vivliostyle/vivliostyle.js/commit/35bea5e4>

## [2018.12.103](https://github.com/vivliostyle/vivliostyle.js/releases/tag/2018.12.103) - 2019-01-03

### Fixed

- Fix bug that ruby causes incorrect pagination
  - <https://github.com/vivliostyle/vivliostyle.js/pull/495>
- Fix bug on epubcfi failing to navigate to beginning of a spine item
  - <https://github.com/vivliostyle/vivliostyle.js/pull/494>
- Fix error occurring when inline-table is nested in another table
  - <https://github.com/vivliostyle/vivliostyle.js/pull/493>

### Changed

- [Viewer UI] UI adjustment
  - Setting panel "Apply" button now closes the panel
  - Enable "Previous Page", "Next Page", and "Text: Default Size" buttons when window is wide enough

## [2018.10.100](https://github.com/vivliostyle/vivliostyle.js/releases/tag/2018.10.100) - 2018-10-31

### Added

- [Viewer UI] Add "Go to Page" (Page number / Total pages) menu item
  - <https://github.com/vivliostyle/vivliostyle-ui/pull/59>
- Add navigateToNthPage function
  - <https://github.com/vivliostyle/vivliostyle.js/pull/459>

### Changed

- [Viewer UI] Navigation UI adjustment
  - Removed "Move: Previous/Next" navigation buttons
  - Hide "Zoom: Actual Size/Fit to screen" buttons when screen is narrow
  - Page left/right navigation UI color
- [Viewer UI] Disable page swipe when pinch-zoomed or horizontal scrollable
  - <https://github.com/vivliostyle/vivliostyle-ui/commit/a61688b5>
- Prevent unexpected page resizing (viewport-height change due to soft keyboard etc.) on Android/iOS
  - <https://github.com/vivliostyle/vivliostyle.js/commit/00f2be4e>

### Fixed

- Fix bug that EPUB internal link does not work
  - <https://github.com/vivliostyle/vivliostyle.js/pull/458>

## [2018.8.100](https://github.com/vivliostyle/vivliostyle.js/releases/tag/2018.8.100) - 2018-09-10

### Added

- Support CSS Logical properties
  - <https://github.com/vivliostyle/vivliostyle.js/pull/443>
  - Spec: [CSS Logical Properties and Values Level 1](https://www.w3.org/TR/css-logical-1/)
  - [Flow-Relative Box Model Properties](https://www.w3.org/TR/css-logical-1/#box) are supported except the `inset` shorthand property

### Changed

- The author is changed from Vivliostyle Inc. (<http://vivliostyle.com>) to Vivliostyle Foundation (<https://vivliostyle.org>)
  - <https://github.com/vivliostyle/vivliostyle.js/pull/410>, <https://github.com/vivliostyle/vivliostyle.js/commit/a3d866d8>, <https://github.com/vivliostyle/vivliostyle.js/commit/bc48f59c>
  - Note: The former company name Vivliostyle Inc. was changed to [Trim-marks Inc.](https://trim-marks.com) and that company holds copyright of the source code developed under the name of Vivliostyle Inc. (~2018.2). This open source Vivliostyle was a subset of the company's proprietary commercial products, which are now named “VersaType”.
- [Viewer UI] Page navigation UI improvement
  - <https://github.com/vivliostyle/vivliostyle-ui/pull/55>, <https://github.com/vivliostyle/vivliostyle-ui/pull/56>
  - Swipe support on touch devices
  - Cmd+Up and Cmd+Down keys for First page and Last page, for Mac, same as Home/End keys on PC
  - Add buttons for move to first/last page
  - Hide the previous/next page arrow when there's no previous/next page.
- [Viewer UI] Omit `&f=epubcfi(/2!)` in URL at first page
  - <https://github.com/vivliostyle/vivliostyle-ui/pull/58>
- Set the viewer print margin default to 0
  - <https://github.com/vivliostyle/vivliostyle.js/pull/442>
- Test platform change: IE11 to Microsoft Edge
  - <https://github.com/vivliostyle/vivliostyle.js/commit/5c71209a>
  - IE11 is no longer supported
- Update MathJax to 2.7.5
  - <https://github.com/vivliostyle/vivliostyle-ui/commit/8bdc64bf>

### Fixed

- Fix a bug that page spread view becomes incorrect when content doc's writing mode does not match the page-progression-direction in OPF
  - <https://github.com/vivliostyle/vivliostyle.js/pull/453>
- Fix a bug that stylesheet link element is ignored when class attribute exists
  - <https://github.com/vivliostyle/vivliostyle.js/pull/452>
- Fix a bug that writing mode specified on body didn't determine the root writing mode
  - <https://github.com/vivliostyle/vivliostyle.js/pull/451>
- Fix a bug that page spread view is weird when viewport width/height is specified
  - <https://github.com/vivliostyle/vivliostyle.js/issues/447>
- Fix a bug that `clear: both` on page floats causes "Error: Unexpected side: both".
  - <https://github.com/vivliostyle/vivliostyle.js/pull/445>
- Workaround for Microsoft Edge's `text-justify: inter-ideograph` problem
  - <https://github.com/vivliostyle/vivliostyle.js/commit/b620148e>
- [Viewer UI] Fix sticky hover effect on touch devices
  - <https://github.com/vivliostyle/vivliostyle-ui/pull/54>

## [2018.2](https://github.com/vivliostyle/vivliostyle.js/releases/tag/2018.2) - 2018-02-02 (Unreleased)

### Added

- Implement `pages` counter
  - <https://github.com/vivliostyle/vivliostyle.js/pull/367>
  - Spec: [CSS Paged Media Module Level 3 - Page-based counters](https://drafts.csswg.org/css-page/#page-based-counters)
- Support `clear: left/right/top/bottom/same/all` on page floats
  - <https://github.com/vivliostyle/vivliostyle.js/pull/378>
  - When a `clear` value is specified on a page float, it is placed so that it comes after any of preceding page floats.
  - `same` value means the same direction as one which the page float is floated to.
  - If a page float with `float: snap-block` would be placed at the block-start end but a `clear` value on it forbidden such placement, the float is instead placed at the block-end side (unless the `clear` value also forbidden such placement).
- Support `column-fill` property
  - <https://github.com/vivliostyle/vivliostyle.js/pull/387>
  - Spec: [CSS Multi-column Layout Module Level 1 - column-fill](https://drafts.csswg.org/css-multicol/#cf)
- Add support for `break-word` value of `word-break` property
  - <https://github.com/vivliostyle/vivliostyle.js/pull/409>
  - Spec: [CSS Text Module Level 3 - Breaking Rules for Letters: the word-break property](https://www.w3.org/TR/css-text-3/#word-break-property)
- Add (non-standard) `float-min-wrap-block` property to control text wrapping around page floats
  - <https://github.com/vivliostyle/vivliostyle.js/pull/382>

### Changed

- Avoid text wrapping around fragmented page floats
  - <https://github.com/vivliostyle/vivliostyle.js/pull/379>

### Fixed

- Fix a bug that a bottom margin on a page float is not taken into account when the float has a bottom padding or border
  - <https://github.com/vivliostyle/vivliostyle.js/pull/376>
- Fix a bug that `box-decoration-break: clone` makes a block incorrectly overflow
  - <https://github.com/vivliostyle/vivliostyle.js/pull/377>
- Avoid invalid fragmentation occurring between an edge of a block container and its child
  - <https://github.com/vivliostyle/vivliostyle.js/pull/383>
- Fix a bug that a table is not fragmented correctly
  - <https://github.com/vivliostyle/vivliostyle.js/pull/386>
- Fix a bug that a float inside an element with position:relative is positioned incorrectly
  - <https://github.com/vivliostyle/vivliostyle.js/pull/388>
- Fix a bug that a table is occasionally fragmented immediately before the end of it
  - <https://github.com/vivliostyle/vivliostyle.js/pull/397>
- Avoid printing bug on Gecko
  - <https://github.com/vivliostyle/vivliostyle.js/pull/385>
- Avoid printing bug on Blink
  - <https://github.com/vivliostyle/vivliostyle.js/pull/394>
- Fix incorrect justification when a positive `text-indent` is specified
  - <https://github.com/vivliostyle/vivliostyle.js/pull/396>
- Fix display of `mglyph` element of MathML
  - <https://github.com/vivliostyle/vivliostyle.js/pull/407>
- Fix a bug that order of page floats is sometimes incorrect
  - <https://github.com/vivliostyle/vivliostyle.js/pull/408>

## [2017.6](https://github.com/vivliostyle/vivliostyle.js/releases/tag/2017.6) - 2017-06-22

### Added

- Implement `repeat-on-break` property
  - <https://github.com/vivliostyle/vivliostyle.js/pull/323>
  - Spec proposal: [CSS Repeated Headers and Footers](https://specs.rivoal.net/css-repeat/)
- Support `float: snap-block`
  - <https://github.com/vivliostyle/vivliostyle.js/pull/344>
  - Spec: [CSS Page Floats - The float property](https://drafts.csswg.org/css-page-floats/#valdef-float-snap-block)
  - Note that the function value `snap-block()` is not supported yet.
  - Also note that behavior of this value is different from that defined in the above spec: The element always turns into a page float regardless of its distance from edges of its float reference. It is snapped to the nearer edge of the float reference.
- Support `clear: all` for block-level boxes
  - <https://github.com/vivliostyle/vivliostyle.js/pull/345>
  - Note that `all` is only effective on block-level boxes (i.e. not page floats).
  - When `all` is specified, the block-start edge of the box gets pushed down so that the edge comes after any block-start/block-end page float of which anchors are before the box in the document order.
- Add support for `::nth-fragment()` pseudo-element selector
  - Spec: [CSS Overflow Module Level 4 - Fragmen styling](https://drafts.csswg.org/css-overflow-4/#fragment-styling)
- Add support for `::after-if-continues` pseudo-element
- Support `footnote-policy: line`
  - Spec: [CSS Generated Content for Paged Media Module Level 3 - Rendering footnotes and footnote policy](https://www.w3.org/TR/css-gcpm-3/#propdef-footnote-policy)

### Changed

- Place footnotes at the bottom of pages (or regions) rather than columns
  - <https://github.com/vivliostyle/vivliostyle.js/pull/343>
- Disable hyphenation by default
  - <https://github.com/vivliostyle/vivliostyle.js/pull/363>

### Fixed

- Fix footnote layout bugs
  - <https://github.com/vivliostyle/vivliostyle.js/pull/332>
- Fix justification bugs
  - <https://github.com/vivliostyle/vivliostyle.js/pull/356>
  - <https://github.com/vivliostyle/vivliostyle.js/pull/357>
  - <https://github.com/vivliostyle/vivliostyle.js/pull/358>
- Fix problem that content sometimes overflows a partition instead of being deferred to the next partition
  - <https://github.com/vivliostyle/vivliostyle.js/pull/361>
  - <https://github.com/vivliostyle/vivliostyle.js/pull/362>

## [2017.2](https://github.com/vivliostyle/vivliostyle.js/releases/tag/2017.2) - 2017-02-22

### Added

- Add support for Compositing and Blending Level 1
  - <https://github.com/vivliostyle/vivliostyle.js/issues/148>
  - Spec: [Compositing and Blending Level 1](https://drafts.fxtf.org/compositing-1/)
- pseudo element or page margin box with `content:url()` behave as a replaced element
  - Spec: [Inserting and replacing content with the content property](https://drafts.csswg.org/css-content/#content-property)
- Experimental support of CSS Page Floats and `column-span`
  - <https://github.com/vivliostyle/vivliostyle.js/pull/324>
  - Spec: [CSS Page Floats](https://drafts.csswg.org/css-page-floats/)
  - Spec: [CSS Multi-column Layout Module Level 2 - `column-span`](https://drafts.csswg.org/css-multicol-2/#column-span)

### Changed

- Change license to AGPL 3.0
  - <https://github.com/vivliostyle/vivliostyle.js/pull/329>

### Fixed

- Fix incorrect page breaking at boundaries of inline-block boxes
  - <https://github.com/vivliostyle/vivliostyle.js/pull/309>
- Improve page/column breaking inside tables
  - <https://github.com/vivliostyle/vivliostyle.js/pull/311>
  - Following issues are resolved:
    - Table cell with rowspan disappears after page break
      - https://github.com/vivliostyle/vivliostyle.js/issues/85
    - Table (column) width should not change over page breaks
      - https://github.com/vivliostyle/vivliostyle.js/issues/157
    - Table breaks occur between the colgroup and the first row
      - https://github.com/vivliostyle/vivliostyle.js/issues/279
- Fix incorrect treatment of percentage value for line-height property
  - <https://github.com/vivliostyle/vivliostyle.js/pull/312>
- Support repeating table header/footer across pages
  - <https://github.com/vivliostyle/vivliostyle.js/pull/319>
- Fix incorrect widows behavior with footnote call close to the end of the page
  - <https://github.com/vivliostyle/vivliostyle.js/pull/328>

## [2016.10](https://github.com/vivliostyle/vivliostyle.js/releases/tag/2016.10) - 2016-10-25

### Added

- Additional author style sheets can be injected with 'styleSheet' property of `vivliostyle.viewer.DocumentOptions`.
  - <https://github.com/vivliostyle/vivliostyle.js/pull/282>
- Support [Scalable Vector Graphics (SVG) 2](https://www.w3.org/TR/SVG2/) properties.
  - [color-interpolation](https://www.w3.org/TR/SVG2/painting.html#ColorInterpolationProperty)
  - [color-rendering](https://www.w3.org/TR/SVG2/painting.html#ColorRenderingProperty)
  - [fill](https://www.w3.org/TR/SVG2/painting.html#FillProperty)
  - [fill-opacity](https://www.w3.org/TR/SVG2/painting.html#FillOpacityProperty)
  - [fill-rule](https://www.w3.org/TR/SVG2/painting.html#FillRuleProperty)
  - [glyph-orientation-vertical](https://www.w3.org/TR/SVG2/text.html#GlyphOrientationVerticalProperty)
  - [image-rendering](https://www.w3.org/TR/SVG2/painting.html#ImageRenderingProperty)
  - [marker](https://www.w3.org/TR/SVG2/painting.html#MarkerProperty)
  - [marker-start](https://www.w3.org/TR/SVG2/painting.html#MarkerStartProperty)
  - [marker-mid](https://www.w3.org/TR/SVG2/painting.html#MarkerMidProperty)
  - [marker-end](https://www.w3.org/TR/SVG2/painting.html#MarkerEndProperty)
  - [pointer-events](https://www.w3.org/TR/SVG2/interact.html#PointerEventsProperty)
  - [paint-order](https://www.w3.org/TR/SVG2/painting.html#PaintOrderProperty)
  - [shape-rendering](https://www.w3.org/TR/SVG2/painting.html#ShapeRenderingProperty)
  - [stop-color](https://www.w3.org/TR/SVG2/pservers.html#StopColorProperty)
  - [stop-opacity](https://www.w3.org/TR/SVG2/pservers.html#StopOpacityProperty)
  - [stroke](https://www.w3.org/TR/SVG2/painting.html#StrokeProperty)
  - [stroke-dasharray](https://www.w3.org/TR/SVG2/painting.html#StrokeDasharrayProperty)
  - [stroke-dashoffset](https://www.w3.org/TR/SVG2/painting.html#StrokeDashoffsetProperty)
  - [stroke-linecap](https://www.w3.org/TR/SVG2/painting.html#StrokeLinecapProperty)
  - [stroke-linejoin](https://www.w3.org/TR/SVG2/painting.html#StrokeLinejoinProperty)
  - [stroke-miterlimit](https://www.w3.org/TR/SVG2/painting.html#StrokeMiterlimitProperty)
  - [stroke-opacity](https://www.w3.org/TR/SVG2/painting.html#StrokeOpacityProperty)
  - [stroke-width](https://www.w3.org/TR/SVG2/painting.html#StrokeWidthProperty)
  - [text-anchor](https://www.w3.org/TR/SVG2/text.html#TextAnchorProperty)
  - [text-rendering](https://www.w3.org/TR/SVG2/painting.html#TextRenderingProperty)
  - [vector-effect](https://www.w3.org/TR/SVG2/coords.html#VectorEffectProperty)
- Support [Scalable Vector Graphics (SVG) 1.1](https://www.w3.org/TR/SVG11/) properties.
  - [alignment-baseline](https://www.w3.org/TR/SVG11/text.html#AlignmentBaselineProperty)
  - [baseline-shift](https://www.w3.org/TR/SVG11/text.html#BaselineShiftProperty)
  - [dominant-baseline](https://www.w3.org/TR/SVG11/text.html#DominantBaselineProperty)
  - [mask](https://www.w3.org/TR/SVG11/masking.html#MaskProperty)
- Support [CSS Masking 1](https://drafts.fxtf.org/css-masking-1/) properties.
  - [clip-path](https://drafts.fxtf.org/css-masking-1/#the-clip-path)
  - [clip-rule](https://drafts.fxtf.org/css-masking-1/#the-clip-rule)
- Support [Filter Effects 1](https://www.w3.org/TR/filter-effects-1/) properties.
  - [flood-color](https://www.w3.org/TR/filter-effects-1/#propdef-flood-color)
  - [flood-opacity](https://www.w3.org/TR/filter-effects-1/#propdef-flood-opacity)
  - [lighting-color](https://www.w3.org/TR/filter-effects-1/#propdef-lighting-color)
- Support `font-stretch` property
  - Spec: [CSS Fonts Module Level 3 - font-stretch property](https://www.w3.org/TR/css-fonts-3/#propdef-font-stretch)

### Changed

- Introduce background layout and change event model
  - <https://github.com/vivliostyle/vivliostyle.js/pull/292>
- Improve zoom behavior
  - <https://github.com/vivliostyle/vivliostyle.js/pull/292>
- Add very simple 'auto spread' page view mode
  - <https://github.com/vivliostyle/vivliostyle.js/pull/300>

### Fixed

- Fix bug that pages occasionally disappear when resolving cross references
  - <https://github.com/vivliostyle/vivliostyle.js/pull/268>
- Respect `target="_blank"` on links to external URLs
  - <https://github.com/vivliostyle/vivliostyle.js/pull/269>
- Fix incorrect page breaks with cross references
  - <https://github.com/vivliostyle/vivliostyle.js/pull/271>
- Fix image-resolution behavior when max/min-width/height is specified in length (not percentage)
  - <https://github.com/vivliostyle/vivliostyle.js/pull/275>
- Fix image-resolution to take box-sizing into account
  - <https://github.com/vivliostyle/vivliostyle.js/issues/276>
- Fix cross reference bug with name attribute
  - <https://github.com/vivliostyle/vivliostyle.js/issues/278>
- Avoid error when `inherit` value is used
  - <https://github.com/vivliostyle/vivliostyle.js/pull/283>
- Avoid error when `rem` unit is used
  - <https://github.com/vivliostyle/vivliostyle.js/pull/283>
- Fix rem unit inside `position: relative` elements
  - <https://github.com/vivliostyle/vivliostyle.js/issues/242>
- Fix internally generated IDs on elements to conform to the XML specification
  - <https://github.com/vivliostyle/vivliostyle.js/pull/295>
  - Characters which can be used in an ID in an XML document is specified at <https://www.w3.org/TR/xml/#NT-NameStartChar>.

## [2016.7](https://github.com/vivliostyle/vivliostyle.js/releases/tag/2016.7) - 2016-07-04

### Added

- Support `filter` property
  - <https://github.com/vivliostyle/vivliostyle.js/issues/220>
  - Spec: [CSS Filter Effect Module Level 3 - filter property](https://www.w3.org/TR/filter-effects-1/#propdef-filter)
- Support string and URL values in `attr()` function
  - <https://github.com/vivliostyle/vivliostyle.js/pull/234>
  - Spec: [CSS Values and Units Module Level 3 - Attribute References: ???attr()???](https://drafts.csswg.org/css-values/#attr-notation)
- Support `left`/`right`/`recto`/`verso` values for `(page-)break-before`/`(page-)break-after`
  - <https://github.com/vivliostyle/vivliostyle.js/issues/25>
  - Spec: [CSS Fragmentation - Page Break Values](http://dev.w3.org/csswg/css-break/#page-break-values)
- Support cross references by `target-counter()`/`target-counters()`
  - <https://github.com/vivliostyle/vivliostyle.js/pull/248>
  - Spec: [CSS Generated Content Module Level 3 - Cross references and the target-\* functions](https://drafts.csswg.org/css-content/#cross-references)
- Support `box-decoration-break` property
  - <https://github.com/vivliostyle/vivliostyle.js/pull/250>
  - Spec: [CSS Fragmentation Module Level 3 - Fragmented Borders and Backgrounds: the box-decoration-break property](https://drafts.csswg.org/css-break/#break-decoration)
- Support `font-size-adjust` property
  - <https://github.com/vivliostyle/vivliostyle.js/pull/254>
  - Spec: [CSS Fonts Module Level 3 - Relative sizing: the font-size-adjust property](https://www.w3.org/TR/css-fonts-3/#font-size-adjust-prop)
- Support `counter-set` property
  - <https://github.com/vivliostyle/vivliostyle.js/pull/255>
  - Spec: [CSS Lists and Counters Module Level 3 - Automatic Numbering With Counters](https://drafts.csswg.org/css-lists-3/#propdef-counter-set)
- Support `image-resolution` property
  - <https://github.com/vivliostyle/vivliostyle.js/pull/260>
  - Spec: [CSS Image Values and Replaced Content Module Level 3 - Overriding Image Resolutions: the image-resolution property](https://drafts.csswg.org/css-images-3/#the-image-resolution)
  - Only `<resolution>` value is supported.
  - Only supported for content of `img`, `input[type=image]` and `video` (applied to poster images) elements and before/after pseudoelements. Other images such as background images, list images or border images are not supported.
  - The property is applied to vector images such as SVG, as well as raster images. This behavior is different from what the spec specifies.

### Changed

- `counter-reset` and `counter-increment` specified in a page master (`@-epubx-page-master`) are now effective to page-based counters
  - <https://github.com/vivliostyle/vivliostyle.js/pull/251>
  - Note that these values, if specified, always override values specified in page contexts.

### Fixed

- Fix a bug that `clear` is ignored when `white-space` property is used before the element
  - <https://github.com/vivliostyle/vivliostyle.js/pull/222>
- Fix incorrect float positioning
  - <https://github.com/vivliostyle/vivliostyle.js/issues/192>
- Fix incorrect float clearance
  - <https://github.com/vivliostyle/vivliostyle.js/issues/223>
- Fix incorrect text offset caused by float
  - <https://github.com/vivliostyle/vivliostyle.js/issues/226>
- Fix improper rendering of floats with relative width/height
  - <https://github.com/vivliostyle/vivliostyle.js/issues/37>
- Fix positioning when a float is specified `position: relative` or a float is inside an positioned element
  - <https://github.com/vivliostyle/vivliostyle.js/pull/240>
- Fix positioning when a float has a writing-mode value different from its container
  - <https://github.com/vivliostyle/vivliostyle.js/issues/192>
- Fix issue with floats inside an element with an `overflow` value other than `visible`
  - <https://github.com/vivliostyle/vivliostyle.js/issues/224>
- Fix issue that a `display` value was always set to `block` for a float, ignoring the original value
  - <https://github.com/vivliostyle/vivliostyle.js/issues/232>
- Fix layout when a float is wider than its containing block
  - <https://github.com/vivliostyle/vivliostyle.js/issues/233>
- Avoid error when an element with pseudoelements overflows its container
  - <https://github.com/vivliostyle/vivliostyle.js/pull/241>
- Fix handling of padding and border of a block fragmented by a page/column break
  - <https://github.com/vivliostyle/vivliostyle.js/pull/250>
- Fix layout of floats inside flex containers
  - <https://github.com/vivliostyle/vivliostyle.js/pull/253>
- Fix page break bug in vertical text on Firefox (partially)
  - <https://github.com/vivliostyle/vivliostyle.js/pull/263>

## [2016.4](https://github.com/vivliostyle/vivliostyle.js/releases/tag/2016.4) - 2016-04-08

### Added

- Support printer marks (`marks` property) and bleed area (`bleed` property)
  - <https://github.com/vivliostyle/vivliostyle.js/issues/98>
  - Spec: [CSS Paged Media Module Level 3 - Crop and Registration Marks: the 'marks' property](https://drafts.csswg.org/css-page/#marks), [Bleed Area: the 'bleed' property](https://drafts.csswg.org/css-page/#bleed)
  - Only effective when specified within an `@page` rule without page selectors.
- Support outline-offset
  - <https://github.com/vivliostyle/vivliostyle.js/issues/181>
  - Spec: [CSS Basic User Interface Module Level 3 (CSS3 UI) - outline-offset property](https://drafts.csswg.org/css-ui-3/#outline-offset)
- Support font-feature-settings
  - <https://github.com/vivliostyle/vivliostyle.js/issues/151>
  - Spec: [CSS Fonts Module Level 3 - font-feature-settings descriptors](https://drafts.csswg.org/css-fonts-3/#propdef-font-feature-settings)
- Support linear-gradient/radial-gradient
  - <https://github.com/vivliostyle/vivliostyle-formatter-issues/issues/35>
  - Spec: [CSS Image Values and Replaced Content Module - Gradients](https://drafts.csswg.org/css-images-3/#gradients)
- Support substring matching attribute selectors `^=`, `$=` and `*=`
  - <https://github.com/vivliostyle/vivliostyle.js/issues/196>
  - Spec: [Selectors Level 3 - Substring matching attribute selectors](https://www.w3.org/TR/css3-selectors/#attribute-substrings)
- Support `even`, `odd` and `an+b` arguments for `:nth-child()` pseudo-class selector
  - <https://github.com/vivliostyle/vivliostyle.js/issues/87>
  - <https://github.com/vivliostyle/vivliostyle.js/issues/163>
  - Spec: [Selectors Level 3 - :nth-child() pseudo-class](http://www.w3.org/TR/css3-selectors/#nth-child-pseudo)
- Support `:nth-last-child()`, `:nth-of-type()`, `:nth-last-of-type()`, `:last-child`, `:first-of-type`, `:last-of-type`, `:only-child` and `:only-of-type` pseudo-class selectors
  - <https://github.com/vivliostyle/vivliostyle.js/issues/86>
  - <https://github.com/vivliostyle/vivliostyle.js/issues/193>
  - <https://github.com/vivliostyle/vivliostyle.js/issues/194>
  - Spec: [Selectors Level 3 - Structural pseudo-classes](https://www.w3.org/TR/css3-selectors/#structural-pseudos)
- Support `:empty` pseudo-class selector
  - <https://github.com/vivliostyle/vivliostyle.js/pull/205>
  - Spec: [Selectors Level 3 - :empty pseudo-class](https://www.w3.org/TR/css3-selectors/#empty-pseudo)
- Support UI states selectors (`:checked`, `:enabled` and `:disabled`)
  - <https://github.com/vivliostyle/vivliostyle.js/pull/206>
  - <https://github.com/vivliostyle/vivliostyle.js/issues/197>
  - Spec: [Selectors Level 3 - The UI element states pseudo-classes](https://www.w3.org/TR/css3-selectors/#UIstates)
  - Note that the current implementation can use only initial states of those UI elements. Even if the actual state of the element is toggled by user interaction, the style does not change.
- Support `:not()` pseudo-class selector
  - <https://github.com/vivliostyle/vivliostyle.js/issues/195>
  - Spec: [Selectors Level 3 - The negation pseudo class](https://www.w3.org/TR/css3-selectors/#negation)
- Support TeX and AsciiMath mathematics
  - <https://github.com/vivliostyle/vivliostyle.js/issues/108>
  - In a element with `data-math-typeset="true"` attribute, you can use TeX or AsciiMath mathematics.
  - TeX mathematics are indicated by delimiters `\(...\)` or `$$...$$`.
  - AsciiMath mathematics are indicated by delimiters `` `...` ``.

### Fixed

- Lengths in 'rem' specified within page context are now interpreted correctly
  - <https://github.com/vivliostyle/vivliostyle.js/issues/109>
- Web fonts are now applied correctly even when specified within page context
  - <https://github.com/vivliostyle/vivliostyle.js/issues/58>
- Fix incorrect pagination caused by absolutely positioned element
  - <https://github.com/vivliostyle/vivliostyle.js/issues/158>
- Fix pagination problem with flex containers
  - <https://github.com/vivliostyle/vivliostyle.js/issues/174>
- Truncate margins at unforced page/column breaks
  - <https://github.com/vivliostyle/vivliostyle.js/issues/83>
  - Spec: [CSS Fragmentation Module Level 3 - Adjoining Margins at Breaks](https://drafts.csswg.org/css-break/#break-margins)
- box-shadow / text-shadow is now supported
  - <https://github.com/vivliostyle/vivliostyle.js/issues/156>
- Propagate and combine multiple break values at a single break point
  - <https://github.com/vivliostyle/vivliostyle.js/issues/129>
  - Spec: [CSS Fragmentation Module Level 3 - Forced Breaks](https://drafts.csswg.org/css-break/#forced-breaks)
- Fix problematic handling of prefixed properties
  - <https://github.com/vivliostyle/vivliostyle.js/issues/209>, <https://github.com/vivliostyle/vivliostyle.js/issues/210>
- Fix `rem` calculation when `font-size` is specified to the `body` element
  - <https://github.com/vivliostyle/vivliostyle.js/pull/217>

## [2016.1](https://github.com/vivliostyle/vivliostyle.js/releases/tag/2016.1) - 2016-01-20

### Added

- Support EPUB loading
  - <https://github.com/vivliostyle/vivliostyle.js/pull/60>
  - `loadEPUB` method of `Viewer` class loads an unzipped EPUB directory.
- Support some EPUB features
  - <https://github.com/vivliostyle/vivliostyle.js/pull/62>
  - Support `page-progression-direction` attribute of `spine` element in OPF
  - Accept `-epub-` prefixed `text-emphasis-*` properties
- Support `:nth-child()` pseudo-class selector (only an integer argument can be used)
  - <https://github.com/vivliostyle/vivliostyle.js/pull/69>
  - Spec: [Selectors Level 3 - :nth-child() pseudo-class](http://www.w3.org/TR/css3-selectors/#nth-child-pseudo)
- Basic CSS Page Floats support
  - <https://github.com/vivliostyle/vivliostyle.js/pull/72>
  - Spec: [CSS Page Floats](https://drafts.csswg.org/css-page-floats/)
  - Only basic float placement without stacking or collision avoidance is supported.
- Improve handling of @font-face rules
  - <https://github.com/vivliostyle/vivliostyle.js/pull/79>
  - Spec: [CSS Fonts Module Level 3 - The @font-face rule](http://www.w3.org/TR/css-fonts-3/#font-face-rule)
  - Add support for `local()` as well as `url()` to use local fonts.
- Support JIS-B5 and JIS-B4 page sizes
  - <https://github.com/vivliostyle/vivliostyle.js/issues/75>
- Accept flexbox properties
  - <https://github.com/vivliostyle/vivliostyle.js/issues/90>
- Support `srcset` attribute for `img` and `source` elements
  - <https://github.com/vivliostyle/vivliostyle.js/pull/117>

### Changed

- Add default page margin
  - <https://github.com/vivliostyle/vivliostyle.js/pull/81>

### Fixed

- Fix zoom problem when viewport is specified by the document
  - <https://github.com/vivliostyle/vivliostyle.js/pull/61>
- Fix incorrect layout of HTML which is well-formed as XML
  - https://github.com/vivliostyle/vivliostyle.js/issues/65
- Fix viewport blinking while loading
  - <https://github.com/vivliostyle/vivliostyle.js/pull/77>
- Fix media queries behavior
  - <https://github.com/vivliostyle/vivliostyle.js/pull/78>
  - <https://github.com/vivliostyle/vivliostyle.js/pull/80>
- Fix calculation of `rem` unit values
  - Spec: [CSS Values and Units Module Level 3 - rem unit](https://drafts.csswg.org/css-values/#rem)
  - <https://github.com/vivliostyle/vivliostyle.js/pull/82>
- Improve MathJax performance
  - <https://github.com/vivliostyle/vivliostyle.js/pull/116>
- Fix bug that rules above footnotes disappear
  - <https://github.com/vivliostyle/vivliostyle.js/pull/118>
- Allow an EPUB directory URL not followed by a slash
  - <https://github.com/vivliostyle/vivliostyle.js/pull/120>
- Change initial values of `orphans` and `widows` to 2
  - <https://github.com/vivliostyle/vivliostyle.js/issues/30>
- Allow page/column break inside tables
  - <https://github.com/vivliostyle/vivliostyle.js/issues/101>
- Fix internal hyperlinks to elements with 'name' attributes
  - <https://github.com/vivliostyle/vivliostyle.js/issues/94>
- Allow units spelled in upper case
  - <https://github.com/vivliostyle/vivliostyle.js/issues/36>
- Fix handling of forced and avoid break values; update acceptable values for `break-*` properties
  - Spec: [CSS Fragmentation Module Level 3](https://drafts.csswg.org/css-break/)
  - Note that the current implementation treats all values of `break-inside` other than `auto` as the same as `avoid`. The fine-grained control (distinguishing `avoid`, `avoid-page`, `avoid-column` and `avoid-region`) will be a future task and tracked with a separate issue.
  - Note that though the spec requires to honor multiple `break-before`/`break-after` values at a single break point, the current implementation choose one of them and discard the others. The fine-grained control of these break values will be a future task and tracked with a separate issue.
  - <https://github.com/vivliostyle/vivliostyle.js/issues/26>
  - <https://github.com/vivliostyle/vivliostyle.js/issues/103>
- Element names and attribute names in selectors are now treated in a case-insensitive manner
  - <https://github.com/vivliostyle/vivliostyle.js/issues/95>
  - Note that this behavior is incorrect for XML documents. This issue will be tracked at <https://github.com/vivliostyle/vivliostyle.js/issues/106>.
- Fix incorrect positioning of floats and clearance
  - <https://github.com/vivliostyle/vivliostyle.js/pull/135>
- Fix attribute selector `~=`
  - <https://github.com/vivliostyle/vivliostyle.js/pull/137>
- Fix initial value of `unicode-bidi`
  - <https://github.com/vivliostyle/vivliostyle.js/pull/137>
- Fix support for `q` unit
  - <https://github.com/vivliostyle/vivliostyle.js/pull/137>
- Avoid page break between ruby base and annotation
  - <https://github.com/vivliostyle/vivliostyle.js/pull/139>
- Do not block entire process when stylesheets cannot be fetched or parsed
  - <https://github.com/vivliostyle/vivliostyle.js/issues/141>
- Fix problem that pages with viewport specified have incorrect horizontal offset on screen
  - <https://github.com/vivliostyle/vivliostyle.js/pull/142>

## [0.2.0](https://github.com/vivliostyle/vivliostyle.js/releases/tag/0.2.0) - 2015-09-16

Beta release.

### Added

- [core] Support page background and document canvas background color
  - <https://github.com/vivliostyle/vivliostyle.js/pull/33>
  - Note: only simple background color is supported.
- [core, viewer] Layout is automatically updated when the window size is changed
  - <https://github.com/vivliostyle/vivliostyle.js/pull/37>
- [core] Support page-based counters
  - <https://github.com/vivliostyle/vivliostyle.js/pull/39>
  - Spec: [CSS Paged Media Module Level 3 - Page-based counters](http://dev.w3.org/csswg/css-page/#page-based-counters)
  - See [the above pull request](https://github.com/vivliostyle/vivliostyle.js/pull/39) for a detailed description of its behavior and limitation.
- [core] Support page-margin boxes
  - <https://github.com/vivliostyle/vivliostyle.js/pull/42>
  - Spec: [CSS Paged Media Module Level 3 - Page-Margin boxes](https://drafts.csswg.org/css-page/#margin-boxes)
  - Note: For now, 'quotes' property specified within the page/margin context is ignored. This issue will be tracked at <https://github.com/vivliostyle/vivliostyle.js/issues/43>.
- [core] Accept WOFF2 web fonts
  - <https://github.com/vivliostyle/vivliostyle.js/pull/51>

### Changed

- Viewer UI is separated to a new repository [vivliostyle-js-viewer](https://github.com/vivliostyle/vivliostyle-js-viewer).
  - <https://github.com/vivliostyle/vivliostyle.js/pull/53>

### Fixed

- [core] Avoid incorrect margin collapse of the page area
  - <https://github.com/vivliostyle/vivliostyle.js/pull/32>
- [core] Fix incorrect positioning of floats
  - <https://github.com/vivliostyle/vivliostyle.js/pull/35>
- [viewer] Make keyboard shortcuts work on various browsers
  - <https://github.com/vivliostyle/vivliostyle.js/pull/38>
- [core] Fix duplicating page when navigate to the last page of each spine
  - <https://github.com/vivliostyle/vivliostyle.js/pull/55>
- [core] Fix several problems on web font loading
  - <https://github.com/vivliostyle/vivliostyle.js/pull/52>
  - <https://github.com/vivliostyle/vivliostyle.js/pull/56>

## [0.1.1](https://github.com/vivliostyle/vivliostyle.js/releases/tag/0.1.1) - 2015-05-06

Minor update with several changes and bug fixes.

### Added

- [core] Support [:root](http://www.w3.org/TR/selectors/#root-pseudo) pseudo-class selector
  - <https://github.com/vivliostyle/vivliostyle.js/commit/3e9c21002400ac90b09f996ca35187dbf7a3eaca>
- [core] Support CSS properties currently implemented by browsers
  - See <https://github.com/vivliostyle/vivliostyle.js/pull/18> for details.

### Changed

- [core] Cascade page size specified in @page rules to page masters defined by @-epubx-page-master rules
  - <https://github.com/vivliostyle/vivliostyle.js/pull/17>
  - When @page rules and @-epubx-page-master rules are both specified, the page size specified by 'size' property in @page rules is applied to the selected page master. This behavior is not defined in the related specs. We added this behavior for a use case in which one wants to print content styled with Adaptive Layout on a paper sheet and wants to specify the sheet size by adding a (user) stylesheet containing @page rules with 'size' property.

### Fixed

- [core] Fixed incorrect page layout when non-zero padding is specified in page context.
  - <https://github.com/vivliostyle/vivliostyle.js/commit/899fab18dba4814dc4ce301a39a47a155ac36109>
- [core] 'page-width', 'page-height' variables (used in -epubx-expr) are now correctly reflect the page size specified by @page rules
  - <https://github.com/vivliostyle/vivliostyle.js/pull/17>
- [viewer] Fixed incorrect page size calculation when content with 'auto' page size is viewed in the spread view mode.
  - <https://github.com/vivliostyle/vivliostyle.js/pull/15>
  - <https://github.com/vivliostyle/vivliostyle.js/commit/67af6146e99feb84766a4357c88ae6b9f196617b>

## [0.1.0](https://github.com/vivliostyle/vivliostyle.js/releases/tag/0.1.0) - 2015-04-28

Initial alpha release. Following features are added while keeping the original Adaptive Layout features.

### Added

- [core] Support @page rule
  - <https://github.com/vivliostyle/vivliostyle.js/pull/2>
  - Spec: [CSS Paged Media Module Level 3](http://dev.w3.org/csswg/css-page/)
  - Supported page selectors: [:left, :right](http://dev.w3.org/csswg/css-page/#spread-pseudos), [:first](http://dev.w3.org/csswg/css-page/#first-pseudo), [:recto, :verso](http://dev.w3.org/csswg/css-logical-props/#logical-page)
  - Supported properties within the page context: [size](http://dev.w3.org/csswg/css-page/#page-size-prop), width, height, margin, padding, border
- [viewer] Support spread view mode
  - <https://github.com/vivliostyle/vivliostyle.js/pull/7>
  - The spread view can be enabled by adding '&spread=true' to the end of the viewer URL.
  - Note: Page size calculation is incorrect when content with 'auto' page size is viewed in the spread view mode. This problem will be fixed in the next release.
- [viewer] Added page navigation buttons
  - <https://github.com/vivliostyle/vivliostyle.js/pull/5>
