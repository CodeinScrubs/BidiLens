# @bidilens/cli

## 0.6.0

### Patch Changes

- a7dcddb: `bidilens sanitize` refuses a file that is not valid UTF-8. It replaced the bytes it could not read and reported zero removed controls. `bidilens audit` warns about such a file.

  Color and hyperlink sequences no longer split a word in terminal text, so colored text has the same direction as plain text. `renderBidiHtml()` with `blockTag: 'td'` or `'th'` adds no `div` around several cells.
- Updated dependencies [a7dcddb]
- Updated dependencies [c23baa5]
- Updated dependencies [a7dcddb]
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
  - @bidilens/html@0.6.0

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
- a78fd35: Reject empty conformance corpora and avoid duplicate findings from overlapping
  audit paths.
- Updated dependencies [178cc8f]
- Updated dependencies [7825d65]
- Updated dependencies [967201d]
- Updated dependencies [a78fd35]
- Updated dependencies [c2c4784]
- Updated dependencies [c2c4784]
- Updated dependencies [60ec30c]
  - @bidilens/core@0.5.0
  - @bidilens/html@0.5.0

## 0.4.0

### Minor Changes

- 0659a6d: Add `bidilens guide [target]` with offline adapter selection, copyable React,
  DOM, HTML, and Markdown-It examples, native platform routing, validation and
  rollback advice, and versioned JSON output. The command never inspects or
  modifies the consumer's project and adds no runtime dependency.

  Honor DOM `skipSelector` for protected inline descendants and standalone code.
  Whole blocks containing excluded regions are left untouched so inline
  isolation and ancestor direction changes cannot enter an editor-owned region.

### Patch Changes

- @bidilens/core@0.4.0
  - @bidilens/html@0.4.0

## 0.3.3

### Patch Changes

- Updated dependencies [f74139f]
  - @bidilens/core@0.3.3
  - @bidilens/html@0.3.3

## 0.3.2

### Patch Changes

- 5eb8595: Treat every Unicode 17 `Bidi_Class=Paragraph_Separator` character as a default
  batch and streaming boundary, with matching React, Android, and Rust behavior.
- Updated `@bidilens/core` and `@bidilens/html` to `0.3.2`.

## 0.3.1

### Patch Changes

- Updated dependencies [35b2ce6]
- Updated dependencies [61aa9f6]
  - @bidilens/core@0.3.1
  - @bidilens/html@0.3.1

## 0.3.0

### Patch Changes

- Updated dependencies [85b80c0]
  - @bidilens/core@0.3.0
  - @bidilens/html@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [bd39a0d]
  - @bidilens/core@0.2.0
  - @bidilens/html@0.2.0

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
  - @bidilens/html@0.1.1
