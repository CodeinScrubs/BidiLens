# @bidilens/core

Framework-independent Unicode direction analysis, inline-isolation planning,
streaming state, and bidi security auditing. Runtime analysis is offline and
uses generated Unicode 17.0.0 bidi-class, natural-letter, and combining-mark
data rather than the host runtime's potentially older Unicode property tables.

```bash
npm install @bidilens/core
```

```ts
import {
  analyzeText,
  createBidiStream,
  planInlineIsolation,
  sanitizeBidiControls,
  scanBidiSecurity
} from '@bidilens/core';

const source = 'React یک کتابخانه جاوااسکریپت بسیار محبوب است.';
const analysis = analyzeText(source);
// analysis.direction === 'rtl'
// analysis.text === source

const isolations = planInlineIsolation(source, 'rtl');
// React is an LTR identifier isolation.

const security = scanBidiSecurity(source, { mode: 'strict' });
const sanitized = sanitizeBidiControls(source, {
  removeGroups: ['embedding-override', 'deprecated']
});
// Directional marks and complete isolate/PDI pairs are preserved.
// With removeGroups, risk filtering applies to the whole atomic family.

const stream = createBidiStream();
stream.push('old response');
stream.reset(source); // clear and analyze replacement text atomically
```

For a raw text stream, `stream.getParagraphSourceStarts()` returns a copy of the current
UTF-16 offsets in snapshot paragraph order. Each paragraph's text occupies
`[start, start + paragraph.text.length)`. Slice the original source between those
ranges to retain its exact leading, trailing and inter-paragraph separators.

`needsBidiIntervention(text, context)` exposes the shared non-interference
gate. LTR-only text in an LTR context returns `false`; RTL content, bidi
formatting controls, an inherited RTL context, or `{ intervention: 'always' }`
returns `true`. Inline planning likewise returns no unnecessary ranges for
ordinary LTR-only text.

The default Unicode paragraph separators are recognized incrementally: CR, LF,
CRLF, NEL, U+001C–U+001E, and U+2029. They match the complete Unicode 17
`Bidi_Class=Paragraph_Separator` set; U+2028 remains a line separator inside the
same bidi paragraph. `DEFAULT_PARAGRAPH_SEPARATOR_SOURCE` exposes the exact
regular-expression source for adapters that must preserve separators while
rendering. A custom `paragraphSeparator` regular expression is evaluated once
by `finish()` so future-sensitive lookarounds, anchors, and extendable matches
remain invariant across arbitrary source chunking. Until then,
custom-separated input is exposed as one unresolved open paragraph. Set
`paragraphBoundary: 'markdown'` to recognize blank lines incrementally while
retaining a single soft line break inside the current paragraph. If both
options are supplied, the explicit Markdown boundary policy takes precedence
in core and framework rendering.

The default `content-majority` policy excludes technical tokens before
counting natural-language evidence. When a block contains both scripts, grammar
words decide before letter counts: `spherocyte واضح ندارد` is RTL because its
verb is Persian, although most letters are Latin. Set `strategy: 'majority'` to
count letters only. Raw-text analysis recognizes closed
multiline backtick/tilde fences embedded in surrounding prose; standalone and
incomplete fences retain their literal evidence. Parser-aware Markdown
integrations remain the preferred path for structured documents. Use
`first-strong` or `strict-uax9` only when compatibility with first-strong host
behavior is required.

In the repository source (not npm 0.5.0), a standalone ASCII handle like
`@sample.user` counts as an identifier, not English prose. In
`سلام @sample.user.` the reply is RTL, the handle reads LTR including its
`@`, and the final period belongs to the sentence. This is a layout heuristic,
not a username validator. Set `excludeTechnicalTokens: false` to count raw letters.

Raw-text token recognition is a heuristic, not a TeX/Markdown parser. Compact
currency amounts (`$10`, `€12.50`, `۱۰€`) and signed numeric ranges (`10-20`,
`10–20`, `-10--2`), grouped numbers (`1,000,000`, `۱٬۰۰۰٬۰۰۰`), and compact
percentages (`50%`, `۵۰٪`) are single technical units. Recognition accepts
numeric separators heuristically; it does not validate locale-specific number
formatting or convert numeric values. Paths stop at surrounding quote
characters; put paths containing literal quotes in explicit code nodes/spans.
Single-dollar math requires non-whitespace inner boundaries and a closing `$`
not immediately followed by an ASCII, Arabic-Indic, or Persian digit. Escaped
dollars are literal. Invalid candidate closers are reconsidered as new openers,
so a price followed by `$x+1$` does not consume the intervening prose. These
checks use a pinned ECMAScript whitespace set on every core; they are inspired
by [Pandoc's dollar-math boundaries](https://pandoc.org/MANUAL.html#math), not a
claim of full Pandoc compatibility. Inline `$...$` and `\(...\)` remain
CR/LF-limited. Closed display `$$...$$` and `\[...\]` may span CR/LF;
generated isolates still stop at Unicode paragraph boundaries. This only
recognizes raw spans: use your host's math parser/renderer for TeX layout.

Built-in recognition covers conservative, unambiguous tool and product names.
Add private or domain-specific single-token identifiers without changing global
state:

```ts
analyzeText('internalplatform خوب است.', {
  technicalIdentifiers: ['InternalPlatform']
});
```

Matching is case-insensitive. Custom values must start with an ASCII letter and
may then contain ASCII letters, digits, `_`, `.`, or `-`. `firstStrong` reports
the first strong character after configured technical-token exclusion;
`rawFirstStrong` reports the literal first Unicode bidi-strong character.

The default stream direction remains provisional and revisable until
`finish()`. Choose `sticky-majority` only when UI stability is more important
than correcting a misleading prefix before completion.

Dense, ambiguous combinations of environment variables and math delimiters can
still produce transient stream/batch differences and repeated exact rescans.
Open bracketed display math also reconciles exactly at each push boundary to
preserve independent token semantics until its closer arrives; character-sized
chunks in a long unclosed span can therefore cause quadratic total work.
Do not use provisional direction as a persisted classification or assume a
worst-case linear stream. Call `finish()` and use completed paragraph results;
see the [review limitations](https://github.com/CodeinScrubs/BidiLens/blob/main/docs/EXTERNAL_REVIEW_2026_09.md).

Numeric detection and stream thresholds must be finite. `NaN` and positive or
negative infinity are rejected with `RangeError` instead of silently disabling
direction decisions or stream locking; ordinary finite values retain the
documented clamping behavior.

Run the packaged example after building with
`pnpm --filter @bidilens/core example`.

## Control diagnostics (unreleased)

`BIDI_CONTROLS` names the 12 Unicode `Bidi_Control` characters and the six
deprecated formatting controls U+206A–U+206F already recognized by the scanner.
The extra constants do not change detection or automatic rendering policy.

`stripBidiControls(source, { preserveLength: true })` replaces each recognized
control with one ASCII space instead of deleting it. This preserves UTF-16 and
code-point offsets of the other characters for diagnostic overlays. The
default still deletes controls. Both modes explicitly change content: keep the
original source and never apply this silently to editing or clipboard paths.
Neither mode replaces an HTML sanitizer or a source-code security review.
