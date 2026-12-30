# @bidilens/playwright

## 0.6.0

### Minor Changes

- d56e078: Add `expectTextOrder` to check physical token order on one line, including repeated tokens and nested markup. Reject hidden or zero-area text in `expectTokenAtBaseStart` instead of accepting empty geometry as a left-edge match.

### Patch Changes

- a7dcddb: `expectTextOrder()` accepts text in inline boxes that ignore `content-visibility: hidden`, as browsers and `@bidilens/dom` do.

## 0.5.0

### Patch Changes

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

## 0.4.0

## 0.3.3

Fixed-version release aligned with the public package set; no package-specific
API changes.

## 0.3.2

Fixed-version release aligned with the public package set; no package-specific
API changes.

## 0.3.1

## 0.3.0

## 0.2.0

## 0.1.1

### Patch Changes

- Publish the synchronized 0.1.1 reliability patch. Neutral-only content now
  inherits host direction consistently across adapters, DOM reapplication
  restores authored inline direction, the Web Component preserves current author
  light DOM when taking ownership, and the CLI validates empty input, corpora,
  versions, and SARIF paths more defensively. Unchanged packages advance with the
  fixed release group so every BidiLens package stays version-aligned.
