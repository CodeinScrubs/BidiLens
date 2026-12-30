# @bidilens/react

## 0.6.0

### Patch Changes

- 9cdbd7d: Keep an RTL phrase whole when an English sentence quotes it with a range, a signed number or a time inside: `Notes say مدت 10-20 دقیقه today`. The number split the phrase into three isolates, and the two RTL words around it changed places. The number is now an isolate inside the phrase.

  `planNestedIsolation()` is new and gives a renderer this structure. `planInlineIsolation()` and `isolations` stay flat and unchanged. Kotlin, Swift, Rust and .NET have `nestedIsolations`, which their display formatters use.
- a7dcddb: `StreamingBidiMessage` keeps its direction when an answer ends with a line break. A finished Persian answer turned left-to-right when the last newline arrived.

  It now follows the same policy props as `BidiMessage` (`strategy`, `fallback`, `technicalIdentifiers` and others); `streamOptions` wins where both are set. A non-finite number in `streamOptions` throws on an update too. When `children` is a string, its direction is read from that string, not from a different `text`.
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

- 79d6bb8: Add the opt-in preserveCarriageReturns prop for plain-text React rendering.
  It preserves CR and CRLF through HTML parsing and hydration without treating
  caller text as markup or changing default rendering.

### Patch Changes

- b999435: Preserve host alignment in React/Vue, including independently directed streamed
  paragraphs, and remove alignment overrides from the optional DOM helper stylesheet.
  Exclude currently unrendered DOM metadata from visible direction
  evidence and isolation while retaining logical source and author nodes.
- 60ec30c: Expose raw stream paragraph offsets and preserve exact mixed-paragraph delimiters in React.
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

- 5eb8595: Treat every Unicode 17 `Bidi_Class=Paragraph_Separator` character as a default
  batch and streaming boundary, with matching React, Android, and Rust behavior.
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
