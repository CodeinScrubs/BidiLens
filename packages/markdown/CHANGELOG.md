# @bidilens/markdown

## 0.6.0

### Patch Changes

- a7dcddb: A nested list no longer decides the direction of the list item around it when the list is loose, or in `applyBidi()`. It still does for an item without text of its own.

  Line breaks and code separate the words around them in every adapter. In remark, rehype and the DOM, `Discussion<br>React` was read as one word, `DiscussionReact`. The alternative text of an image decides only for a block without other text.
- a7dcddb: Markdown-It tokens that a host edits and renders again get the direction of their new text. Attributes from the earlier render were taken for the host's own. A block that the host makes right-to-left now has its Latin text isolated.

  `stableThrough` no longer includes an indented code block, which a later line can extend. `securityDelta` reports a control that replaces another one at the same position. Changing a returned `document` no longer changes later results.
- 9cdbd7d: Keep an RTL phrase whole when an English sentence quotes it with a range, a signed number or a time inside: `Notes say مدت 10-20 دقیقه today`. The number split the phrase into three isolates, and the two RTL words around it changed places. The number is now an isolate inside the phrase.

  `planNestedIsolation()` is new and gives a renderer this structure. `planInlineIsolation()` and `isolations` stay flat and unchanged. Kotlin, Swift, Rust and .NET have `nestedIsolations`, which their display formatters use.
- 080e192: Preserve existing Markdown block directions in Markdown-It, remark and rehype. Use fixed host directions for isolation and leave automatic direction to the browser.
- 5da044c: Exclude hidden and non-prose subtrees from remark and rehype direction inference. Keep nested lists from changing the parent item's base and reconcile tight Markdown-It list directions with the visible item.
- Updated dependencies [a7dcddb]
- Updated dependencies [c23baa5]
- Updated dependencies [5320909]
- Updated dependencies [717df3c]
- Updated dependencies [9cdbd7d]
- Updated dependencies [a7dcddb]
- Updated dependencies [4a3ebb3]
- Updated dependencies [717df3c]
- Updated dependencies [287502a]
- Updated dependencies [a7dcddb]
- Updated dependencies [a7dcddb]
  - @bidilens/core@0.6.0

## 0.5.0

### Patch Changes

- 0df9329: Keep mixed-direction inline isolation when a Markdown-It host
  recursively renders content on the same parser, including when the nested
  render throws and the host handles it. Preserve token prototypes and
  pure-LTR output.
- 178cc8f: Repair strict first-strong isolate handling, conservative command detection and
  streaming parity; protect isolation boundaries with pinned Unicode 17 extended
  grapheme rules. Keep technical recognition bounded on adversarial email/path
  inputs and repeatedly trim unmatched mixed URL delimiters.

  Isolate complete phrases across supported rich-formatting nodes while retaining
  original formatting elements, caller alignment, selection, authored boundaries
  and current host CSS direction. Unsupported partial cross-element boundaries
  remain unchanged rather than cloning or expanding over unrelated text.
  Keep identical Markdown block analyses independently mutable despite internal
  caching, and respect case-insensitive authored attributes and CSS bidi boundaries
  without treating `unicode-bidi: normal` as a special isolation boundary.

  Preserve CR/CRLF HTML source, enforce required Playwright isolates, avoid
  injecting controls into incomplete ANSI sequences, and harden SARIF output
  paths, atomic writes, source positions and failure preservation.
- f30c363: Preserve Markdown stream state and support retry when a host renderer throws during finalization or reset.
- c2c4784: Keep inline isolation inside paragraph boundaries; improve currency, quoted
  path and dollar-math token boundaries; reconcile ambiguous streaming tokens;
  and avoid repeated security-stack scans. Preserve host-owned DOM direction,
  styles and nodes when reapplying or restoring, and use decoded visible Markdown
  prose for block-direction evidence. These fixes originate in the reviewed PR89.
- Updated dependencies [178cc8f]
- Updated dependencies [7825d65]
- Updated dependencies [967201d]
- Updated dependencies [a78fd35]
- Updated dependencies [c2c4784]
- Updated dependencies [c2c4784]
- Updated dependencies [60ec30c]
  - @bidilens/core@0.5.0

## 0.4.0

### Patch Changes

- @bidilens/core@0.4.0

## 0.3.3

### Patch Changes

- Updated dependencies [f74139f]
  - @bidilens/core@0.3.3

## 0.3.2

### Patch Changes

- 5eb8595: Reject non-finite detection and stream options instead of allowing NaN to
  silently disable direction decisions or stream locking.
- 5eb8595: Expand the optional Markdown-It peer range to cover 13.x, 14.x, and the current
  15.x host line without exposing any parser's types through the public API. The
  adapter now uses a version-neutral structural runtime boundary instead of
  private `markdown-it/lib/*` declarations, and its own source build runs against
  Markdown-It 15. A packed strict TypeScript/peer consumer gate runs all 932
  canonical cases plus host-structure fixtures through all three parser lines.
  Markdown-It 13 and 14 require identical full reports; Markdown-It 15's upstream
  linkifier is allowed its documented HTML difference while BidiLens block,
  security, and isolation reports remain identical. Each host also passes the
  adapter's finalized batch/stream-equivalence check.
- Updated `@bidilens/core` to `0.3.2`.

## 0.3.1

### Patch Changes

- Updated dependencies [35b2ce6]
- Updated dependencies [61aa9f6]
  - @bidilens/core@0.3.1

## 0.3.0

### Patch Changes

- Updated dependencies [85b80c0]
  - @bidilens/core@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [bd39a0d]
  - @bidilens/core@0.2.0

## 0.1.1

### Patch Changes

- Publish the synchronized 0.1.1 reliability patch. Neutral-only content now
  inherits host direction consistently across adapters, DOM reapplication
  restores authored inline direction, the Web Component preserves current author
  light DOM when taking ownership, and the CLI validates empty input, corpora,
  versions, and SARIF paths more defensively. Unchanged packages advance with the
  fixed release group so every BidiLens package stays version-aligned.
- Updated dependencies
  - @bidilens/core@0.1.1
