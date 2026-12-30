# @bidilens/core

## 0.6.0

### Minor Changes

- 717df3c: Choose RTL for a mixed block whose grammar is Persian, Arabic, Hebrew, or Urdu even when most of its letters are Latin. `spherocyte واضح ندارد` was LTR because its noun is English; its verb now decides. This changes the default direction of such blocks. Use `strategy: 'majority'` to count letters only.

  Isolate whole terms in RTL text. Only the letters of a term were isolated, so `5mg` was displayed as `mg5`, `p<0.05` as `0.05<p`, `C++` as `++C`, and `Vitamin D (cholecalciferol)` with its closing bracket on the wrong side. Attached digits and symbols, math operators, and bracket or quote pairs now stay in the isolate.

  Correct the live stream direction after an unquoted command ends at an English word, as in `npm install the …`. It stayed at the previous direction until `finish()`.

  Bring the Kotlin, Rust, Swift, and .NET sources to the same results as the web core for labels, code spans, percentages, and grapheme boundaries, and keep them linear on long repetitive input. The JVM no longer overflows its stack and .NET no longer times out on a long separated number. On Android devices, `API` in `APIهای` is recognized as it already was in JVM tests.

### Patch Changes

- a7dcddb: `isolateText()` gives each paragraph its own pair of controls, because an isolate ends with its paragraph. Text with a line break got one unbalanced pair.

  `detectDirection()`, `hasBidiControls()`, `isolateText()`, `segmentDirectionalRuns()` and a stream's `push()` throw a `TypeError` for a value that is not a string on every path. `isRtlCodePoint(NaN)` is false.
- c23baa5: Leave an emoji with a variation selector (`❤️`, `⚠️`) outside a neighboring word, as already happened for `✅`. In `این hello ❤️ است` the emoji was isolated with `hello` and appeared on the wrong side of it.

  The Kotlin, Rust, Swift, and .NET sources now return the web core's isolation ranges for every single-line official Unicode grapheme vector in the shared table. On iOS, a UIKit request made during marked-text composition runs when composition ends.

  A live stream reads the open paragraph once instead of twice when it must recheck it, such as inside an unclosed `\[` formula. Results are unchanged.

  In an RTL block, a spaced arrow or slash keeps its expression in source order: `ATP → ADP` no longer appears as `ADP → ATP`. An attached `↑` or `↓`, as in `Hb↓`, stays with its word.
- 5320909: A live stream no longer reads its whole open paragraph again at every acronym. In a 20,000-character Markdown stream that repeats `API`, total time fell from 8.7 seconds to 0.8. Directions are unchanged.
- 9cdbd7d: Keep an RTL phrase whole when an English sentence quotes it with a range, a signed number or a time inside: `Notes say مدت 10-20 دقیقه today`. The number split the phrase into three isolates, and the two RTL words around it changed places. The number is now an isolate inside the phrase.

  `planNestedIsolation()` is new and gives a renderer this structure. `planInlineIsolation()` and `isolations` stay flat and unchanged. Kotlin, Swift, Rust and .NET have `nestedIsolations`, which their display formatters use.
- a7dcddb: Text inside a URL, path, formula or code span no longer decides the direction of the sentence around it. `English prose سلام https://example.org/است` was RTL because of the last word of the address. Capitals inside such tokens no longer change how acronyms are counted either.

  Single quotation marks (`'است'`, `‘است’`) are quotations, as `"است"` already was. An apostrophe is not, and a quotation mark inside a Hebrew abbreviation such as `ארה"ב` no longer hides the rest of the sentence.

  `excludeTechnicalTokens: false` lets technical tokens vote on direction, as documented. `analyzeBlock()` no longer also leaves them out of `isolations`, which did not match what the renderers draw.
- 4a3ebb3: A Persian question about a foreign term, such as `placenta accreta چیست`, is now right-to-left. `چیست`, `چیه`, `کیست` and `کجاست` contain the verb "is", so they count as grammar evidence like `است`.
- 717df3c: Keep Persian and Arabic dates and times (`۱۴۰۵/۰۱/۰۲`, `۱۰:۳۰`) and ratios (`3:1`) in one isolate. They were split at the separator, so RTL blocks displayed them in reverse although the browser alone displays them correctly.

  Keep an ordinary phrase such as `hello, world` whole in an RTL block, and keep an RTL phrase whole in an LTR block when it contains a comma, a time, or a plain number.

  End a recognized command at the first English function word. `Run git status to see what changed` keeps its English direction evidence instead of being excluded as one long command. Kotlin, Rust, Swift, and .NET sources apply the same rules.
- 287502a: Treat standalone ASCII @mentions as identifiers so a long username does not flip a short Persian or Arabic reply to LTR. Include the @ in the isolated handle and leave sentence punctuation outside it.
- a7dcddb: A live stream now waits for `minimumStrongCharacters` in every strategy; it could show, and with `sticky-majority` lock, a direction below the minimum. `first-strong` with `excludeTechnicalTokens: true` keeps the first strong character, including RLM and ALM, instead of a later majority.

  `changed` is correct when `finish()` ends a paragraph at a pending `\r` or a custom separator. A name with a number, such as `CN IX`, is read as one label while it streams.

  A heading in capitals no longer makes each later acronym read the whole paragraph again. Snapshots copy completed paragraphs only when `paragraphs` is read.
- a7dcddb: Keep more expressions in one isolate in an RTL block, so that they are not displayed in reverse: spaced subtraction, ranges and ratios (`3 - 4 = -1`, `16 - 32`, `5 : 1`, `x - 1`), a spaced sign before a number (`< 5 MB`, `± 5`), `(021) 1234567`, `[::1]:8080`, `API()`, `example.com/path?x=1` and commands joined by `&&` or `||`. Kotlin, Rust, Swift and .NET sources apply the same rules.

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
