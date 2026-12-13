# @bidilens/markdown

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
