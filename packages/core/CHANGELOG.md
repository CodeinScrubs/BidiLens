# @bidilens/core

## 0.5.0

### Minor Changes

- c2c4784: Expose the six deprecated formatting-control constants already recognized by
  security scanning and add opt-in offset-preserving control replacement for
  diagnostic copies. Export DOM selector strings so applications can extend a
  display scope without copying the defaults. Existing default behavior remains
  unchanged.
- 60ec30c: Expose raw stream paragraph offsets and preserve exact mixed-paragraph delimiters in React.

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
- 7825d65: Keep compact grouped numbers, Persian/Arabic numeric separators, and percentage
  signs in one technical unit. Avoid repeatedly searching numeric suffixes at
  every group separator. Recognize closed multiline display math and bracketed
  math without crossing generated paragraph controls. Reconcile unfinished
  bracketed math at observable stream boundaries, preserve URL lexical context,
  and avoid caching incomplete URL schemes as stable paths.

  Make Svelte source updates transactional: a rejected append after finish must
  not change cached source or publish a new snapshot.
- 967201d: Preserve complete ASCII word-boundary query literals and additive LTR phrases
  inside mixed-direction prose. Add curated mobile-width regression material
  without forcing every message RTL or changing logical source or host alignment.
  Equivalent native-core changes require their own platform release gates.
- a78fd35: Use the pinned Unicode 17 letter, number and currency symbol categories for
  compact numeric boundaries instead of inheriting the host's Unicode version.
- c2c4784: Keep inline isolation inside paragraph boundaries; improve currency, quoted
  path and dollar-math token boundaries; reconcile ambiguous streaming tokens;
  and avoid repeated security-stack scans. Preserve host-owned DOM direction,
  styles and nodes when reapplying or restoring, and use decoded visible Markdown
  prose for block-direction evidence. These fixes originate in the reviewed PR89.

## 0.4.0

Release-group alignment with the integration-guide release; no core inference
or public API behavior change in this version.

## 0.3.3

### Patch Changes

- f74139f: Keep Unicode combining marks attached to opposite-direction isolates across the TypeScript, Android, Apple, Windows, and Rust cores using generated Unicode 17 general-category ranges.

## 0.3.2

### Patch Changes

- 5eb8595: Treat every Unicode 17 `Bidi_Class=Paragraph_Separator` character as a default
  batch and streaming boundary, with matching React, Android, and Rust behavior.
- 5eb8595: Reject non-finite detection and stream options instead of allowing NaN to
  silently disable direction decisions or stream locking.
- 5eb8595: Keep Unicode combining marks attached at isolation boundaries and recognize
  compact technical labels such as `CN X`, `CN IX`, and `HR/BP` without changing
  ordinary natural-language evidence.
- 5eb8595: Scope bidi-control balancing to Unicode paragraph boundaries so a PDF or PDI
  cannot close an embedding or isolate opened in an earlier paragraph.

## 0.3.1

### Patch Changes

- 35b2ce6: Replace the raw-text math delimiter regular expression with a forward scanner
  so repeated unmatched `\(` input stays linear instead of triggering
  polynomial backtracking. Construct UTF-16-to-code-point range mappings with
  bounded typed-array fills so input-derived offsets cannot be interpreted as
  object properties.
- 61aa9f6: Stop treating ordinary English words as technical tokens, which biased mixed
  blocks toward RTL.

  `isTechnicalIdentifier` excluded any word containing a hyphen and any all-capital
  word from natural-language evidence. Because only tokens beginning with an ASCII
  letter reach that test, every false exclusion removed LTR evidence and never RTL
  evidence, so English-majority prose could resolve RTL — the mirror of the
  `dir="auto"` failure this project exists to fix. `The well-known
  state-of-the-art open-source کتابخانه` resolved `rtl` with zero LTR evidence
  counted, and `PLEASE READ THIS IMPORTANT WARNING کتاب` resolved `rtl` after every
  English word was discarded.

  A hyphen is now ordinary English compounding: a hyphenated token is technical
  only when one of its segments is itself a known technical word, so
  `react-markdown` and `web-app` stay excluded while `well-known`,
  `state-of-the-art`, and `e-mail` remain direction evidence. Capitals are read per
  block: a short all-capital token is an acronym inside mixed-case prose (`HTTP`,
  `API`), but when capitals are the block's prose style the words stay evidence.
  Digits, underscores, and dots remain structural identifier syntax.

  The incremental streaming classifier mirrors the same rules, and defers to the
  exact batch policy when a block contains an all-capital word, since that decision
  depends on the whole block. The Kotlin, Swift, .NET, and Rust cores carried the
  same biased rule and are fixed in step. Two exact cross-platform fixtures keep
  all five implementations aligned.

## 0.3.0

### Patch Changes

- 85b80c0: Keep whitespace-joined opposite-direction phrases such as `page 97` in source
  order while preserving hard punctuation as semantic fragment boundaries.

## 0.2.0

### Minor Changes

- bd39a0d: Add atomic control-family sanitization, contextual invisible-character
  diagnostics, broad representative RTL-script coverage, and multiline fenced
  code recognition inside surrounding raw-text prose.

## 0.1.1

### Patch Changes

- Publish the synchronized 0.1.1 reliability patch. Neutral-only content now
  inherits host direction consistently across adapters, DOM reapplication
  restores authored inline direction, the Web Component preserves current author
  light DOM when taking ownership, and the CLI validates empty input, corpora,
  versions, and SARIF paths more defensively. Unchanged packages advance with the
  fixed release group so every BidiLens package stays version-aligned.
