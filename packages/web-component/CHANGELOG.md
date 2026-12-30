# @bidilens/web-component

## 0.6.0

### Patch Changes

- a7dcddb: `applyBidi()` removes its isolates when a block becomes neutral, and keeps a selection that starts in one block and ends in another. `<bidi-message>` keeps children that are added before the element is connected.
- 9cdbd7d: Keep an RTL phrase whole when an English sentence quotes it with a range, a signed number or a time inside: `Notes say مدت 10-20 دقیقه today`. The number split the phrase into three isolates, and the two RTL words around it changed places. The number is now an isolate inside the phrase.

  `planNestedIsolation()` is new and gives a renderer this structure. `planInlineIsolation()` and `isolations` stay flat and unchanged. Kotlin, Swift, Rust and .NET have `nestedIsolations`, which their display formatters use.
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
