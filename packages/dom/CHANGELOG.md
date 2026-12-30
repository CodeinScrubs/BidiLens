# @bidilens/dom

## 0.6.0

### Patch Changes

- a7dcddb: `applyBidi()` removes its isolates when a block becomes neutral, and keeps a selection that starts in one block and ends in another. `<bidi-message>` keeps children that are added before the element is connected.
- a7dcddb: A nested list no longer decides the direction of the list item around it when the list is loose, or in `applyBidi()`. It still does for an item without text of its own.

  Line breaks and code separate the words around them in every adapter. In remark, rehype and the DOM, `Discussion<br>React` was read as one word, `DiscussionReact`. The alternative text of an image decides only for a block without other text.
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

### Minor Changes

- c2c4784: Expose the six deprecated formatting-control constants already recognized by
  security scanning and add opt-in offset-preserving control replacement for
  diagnostic copies. Export DOM selector strings so applications can extend a
  display scope without copying the defaults. Existing default behavior remains
  unchanged.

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
- a78fd35: Honor root inclusion for standalone code and retire adapter-owned inline
  isolates when a rendered block is reapplied with inline isolation disabled.
- bad79e6: Keep DOM restoration within adapter-owned boundaries: do not normalize
  unrelated text nodes, and track generated isolates by node identity rather
  than marker attributes. Preserve excluded editor selection anchors and
  author-supplied or cloned marker-like markup during reapplication and cleanup.
- b999435: Preserve host alignment in React/Vue, including independently directed streamed
  paragraphs, and remove alignment overrides from the optional DOM helper stylesheet.
  Exclude currently unrendered DOM metadata from visible direction
  evidence and isolation while retaining logical source and author nodes.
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

- 0659a6d: Add `bidilens guide [target]` with offline adapter selection, copyable React,
  DOM, HTML, and Markdown-It examples, native platform routing, validation and
  rollback advice, and versioned JSON output. The command never inspects or
  modifies the consumer's project and adds no runtime dependency.

  Honor DOM `skipSelector` for protected inline descendants and standalone code.
  Whole blocks containing excluded regions are left untouched so inline
  isolation and ancestor direction changes cannot enter an editor-owned region.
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

- 4389798: Preserve authored physical alignment independently from detected paragraph
  direction, including an explicit Vue `textAlign` prop and zero-specificity DOM
  alignment defaults.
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
