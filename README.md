<p align="center">
  <img src="docs/assets/bidilens-social.png" width="760" alt="BidiLens — mixed-direction text, structurally correct">
</p>

# BidiLens

> [0.6.0 is on npm](docs/releases/npm-0.6.0.md). Read the [migration notes](CHANGELOG.md)
> if your app depends on letter-count direction or a specific text alignment.

**Render Persian, Arabic, Hebrew, and English together—without reversing your text.**

[![CI](https://github.com/CodeinScrubs/BidiLens/actions/workflows/ci.yml/badge.svg)](https://github.com/CodeinScrubs/BidiLens/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/%40bidilens%2Fcore?color=cb3837&label=npm)](https://www.npmjs.com/package/@bidilens/core)
[![MIT License](https://img.shields.io/badge/license-MIT-22c55e.svg)](LICENSE)
[![Unicode 17.0](https://img.shields.io/badge/Unicode-17.0-8b5cf6.svg)](unicode/README.md)
[![Node 22.12+](https://img.shields.io/badge/Node-22.12%2B-22d3ee.svg)](package.json)

[Persian README / راهنمای فارسی](README.fa.md) ·
[Start here: choose one integration](docs/GETTING_STARTED.md) ·
[Security](SECURITY.md) ·
[Contributing](CONTRIBUTING.md) ·
[Project status](docs/V1_BUILD_REPORT.md)

## Give this to your coding agent

> Use https://github.com/CodeinScrubs/BidiLens and read its AGENTS.md.
> Reproduce the mixed RTL/LTR bug in my app. Find the renderer that owns
> the text, apply the smallest compatible fix, and add a regression test.
> Verify visible decimal order, streaming, exact copy and unchanged English
> layout. Keep my existing stack and report what you could not verify.

[Agent instructions](AGENTS.md) · [Developer integration kit](integrations/README.md) ·
[Portable fixtures](integrations/cases.json) · [Browser checks](integrations/browser.mjs)

For a known field, native HTML may be enough. For an AI chat product,
start with one answer behind a flag. The optional planner and browser
checks add **no production dependency** and require no model or service.
The examples cover plain React streams and already-parsed Markdown separately.
The [Markdown fixes](packages/markdown/README.md#host-direction-in-this-checkout)
for authored directions, hidden content and nested lists are available in npm 0.6.0.

## Try it on one message

[Open the live playground](https://codeinscrubs.github.io/BidiLens/) ·
[See the before/after example](#visual-proof) ·
[Do I need a library or just native HTML?](docs/NATIVE_OR_BIDILENS.md) ·
[Documentation index for AI tools](llms.txt)

For a React message, install one package:

```sh
npm install @bidilens/react
```

```tsx
import { BidiMessage } from '@bidilens/react';

<BidiMessage
  text="React یک کتابخانه جاوااسکریپت بسیار محبوب است."
  inheritedDirection="ltr"
  style={{ textAlign: 'left' }}
/>
```

The Persian paragraph reads RTL while staying aligned to the physical left.
Your stored text stays unchanged. Set `inheritedDirection` to the actual host
direction; omit the alignment style if you want direction-aware alignment.
For React Server Components, put the component in a client boundary.

For English-only content in an LTR host, the default intervention policy does
not add direction/isolation markup. This is a scoped rendering tool, not a
global stylesheet, a language model, or a replacement for your design system.

On 4,756 mixed lines from public Persian, Arabic, Hebrew and Urdu README files,
BidiLens disagreed with the language of the file 55 times, `dir="auto"` (estimated
with `bidi-js`) 1,202 times, and the best other npm library tested 478 times. On
167 lines from English files that library did better: 2 against 8. See the
[direction benchmark](docs/DIRECTION_BENCHMARK.md).

**Is Google Search the problem?** The [browser extension](apps/extension/README.md)
fixes right-to-left answers and results on English Google pages in Chromium
browsers and Firefox. It is not in a store yet, so you load it yourself.

**Adding BidiLens to an existing app?** Follow the
[integration guide](docs/GETTING_STARTED.md) for one-package setup, copyable
recipes, compatibility checks, and rollback. You do not need every package
or a project-wide RTL migration.

**Available today:** JavaScript/web packages on npm (`0.6.0`) and Android on
Maven Central (`0.1.2`). Swift/iOS, .NET/Windows, and Rust remain source-level
integrations with separate validation limits; they are not registry releases.

The [npm verification record](docs/releases/npm-0.6.0.md) identifies the
published web source and tarballs. The [audit repair ledger](docs/audit-repair-status.md)
records earlier fixes and evidence, including remaining native paragraph
and platform-validation gaps. The [conformance report](docs/CONFORMANCE.md)
separates Unicode rules from heuristics. Newer Android source fixes are not
automatically present in Maven `0.1.2`.

**Reviewing mixed Persian/English AI messages?** The
[engineering packet](docs/MIXED_DIRECTION_ENGINEERING_BRIEF.md) includes
mobile-width before/after fixtures, author-intent examples, literal query
tests, integration recipes and a bounded pilot checklist.

<details>
<summary>Release provenance and platform validation details</summary>

> [!IMPORTANT]
> The JavaScript/web `0.6.0` release is public across all 12 `@bidilens/*`
> packages. The [verification record](docs/releases/npm-0.6.0.md) links to
> the exact protected source, tarball hashes, SLSA provenance checks, and
> registry-only consumer results. Version `0.6.0` uses sentence grammar,
> keeps mentions out of direction votes, and preserves nested number ranges.
> Native Android core, Views, and Compose remain at signed Maven Central
> version `0.1.2`, published separately from commit
> `51dcd971efa5873a393b90cb6311c73f4315b8e8`. Their AARs, sample APK,
> public signature/checksum evidence, and clean public-consumer verification
> are recorded in the immutable
> [`android-v0.1.2` release](https://github.com/CodeinScrubs/BidiLens/releases/tag/android-v0.1.2).
> Previous releases remain available as immutable historical archives.
> Native Swift/UIKit/SwiftUI, .NET/WPF, and Rust core implementations are
> present in source with dedicated CI gates, but are not yet registry-published
> or validated in a downstream production/accessibility lab. Other
> native/desktop platforms remain explicit roadmap work.

</details>

BidiLens is an offline, standards-first toolkit for mixed right-to-left and
left-to-right text in AI chat, Markdown, streaming interfaces, web, Android,
iOS, and Windows applications, terminal tools, and security pipelines.

It preserves source order. It does not reverse strings or replace the Unicode
Bidirectional Algorithm. Instead, it supplies the application layer that host
renderers often omit: per-block base direction, semantic inline isolation,
stable streaming state, and explicit bidi-control auditing.

It is also non-interfering by default. If a scanned/rendered scope contains no
RTL strong character or bidi formatting control and inherits LTR direction,
BidiLens emits no `dir`, `<bdi>`, `data-bidilens-*`, or inline-style changes.
English inside an RTL parent is still protected, and integrations that require
stable annotations can opt into `intervention: 'always'`.

## The failure this project fixes

```text
React یک کتابخانه جاوااسکریپت بسیار محبوب است.
```

This is Persian-majority prose, so its paragraph base is RTL even though its
first strong character is Latin. `dir="auto"` chooses LTR here. BidiLens's
default `content-majority` policy excludes the technical identifier `React`
from natural-language evidence, chooses RTL, and isolates `React` as an LTR
inline run. The logical source string remains unchanged.

The mirror case stays LTR:

```text
The Persian word کتاب means “book”.
```

## Visual proof

Explore the [encountered problems and reproducible before/after gallery](docs/problem-gallery/README.md).
It includes original user-supplied captures, actual browser-rendered fixes,
logical source, physical-left alignment examples, and machine-readable evidence.
The [production readiness review](docs/PRODUCTION_READINESS.md) records which
platforms and releases are verified and what still needs validation.

Read the practical guide: [When `dir="auto"` gets the first word right and the
paragraph wrong](docs/MIXED_DIRECTION_TEXT.md), covering native HTML, alignment,
inline isolation, Markdown, and regression checks.

The first-strong behavior behind `dir="auto"` chooses the wrong paragraph base
for the flagship sentence. BidiLens analyzes natural-language evidence, keeps
the immutable logical source, and isolates the technical identifier.

| `dir="auto"` — wrong base | BidiLens — content-majority + isolation |
|---|---|
| ![The flagship sentence rendered with the incorrect automatic LTR base](tests/visual/__screenshots__/chromium/flagship-auto.png) | ![The same logical sentence rendered with the correct RTL base and isolated React token](tests/visual/__screenshots__/chromium/flagship-toolkit.png) |

The medical Markdown, abbreviation, combining-mark, quote, list, and table
cases transcribed from mixed AI output are documented in the
[screenshot regression cases](docs/SCREENSHOT_CASES.md).

## Why this is more than an RTL stylesheet

| Common approach | Limitation | BidiLens behavior |
|---|---|---|
| Global `direction: rtl` | Breaks English-majority messages and applies one direction to every block | Resolves each paragraph, heading, list item, quote, and table cell independently |
| `dir="auto"` | Uses the first strong character, so leading `React` makes Persian-majority prose LTR | Defaults to natural-language content majority after excluding technical tokens |
| Reverse the string | Corrupts copy, search, logs, prompts, diffs, punctuation, and accessibility order | Never reverses or mutates the stored source |
| Add Unicode controls | Invisible state can leak into source and create Trojan-Source-class risk | Uses semantic markup and separately audits hidden controls |
| Language detection | Adds model/runtime dependencies and can still miss code-heavy prose | Uses deterministic Unicode evidence; no LLM or network is required at runtime |

The project combines direction policy, semantic isolation, streaming stability,
security diagnostics, a conformance corpus, framework adapters, and downstream
testing tools. Existing browser/Unicode rendering engines still perform glyph
reordering and shaping; BidiLens supplies the application structure they need.

## Intended users

- AI chat and assistant interfaces rendering multilingual model output;
- Markdown/documentation renderers with mixed prose, code, links, and tables;
- design-system and framework teams needing reusable React, Vue, Svelte, DOM,
  HTML, or Web Component boundaries;
- Android teams using Jetpack Compose, `TextView`, or `EditText` for
  user-generated multilingual values;
- Apple teams using the Swift core, SwiftUI `BidiText`, or UIKit text controls,
  and Windows teams using the .NET core or WPF text controls;
- Rust application and editor teams that need native, offline block analysis,
  technical-token isolation, and hidden-control auditing without a JavaScript runtime;
- security and developer-tool teams auditing invisible bidi controls;
- maintainers building regression evidence for upstream RTL fixes.

## What is implemented

- generated, pinned Unicode 17.0.0 bidi-class, natural-letter, and combining-mark lookup data;
- content-majority, first-strong, strict first-strong, explicit, inherited,
  and neutral-fallback direction policies;
- technical-token recognition for code, URLs, email, paths, packages, model
  names, versions, commands, hashes, addresses, dates, times, and numbers,
  plus caller-supplied private identifiers;
- UTF-16 and code-point evidence/range reporting;
- semantic inline-isolation plans without source mutation;
- paragraph-aware streaming with bounded re-analysis and chunk-invariant final
  snapshots across tested source and technical-token boundaries;
- rich Markdown-It streaming with checkpointed AST/HTML/security revisions,
  dirty/pending ranges, and exact final batch equivalence;
- audit/warn/strict security modes and SARIF-compatible diagnostics;
- versioned language-neutral schemas for analysis, security, and stream data;
- safe HTML, DOM, unified/remark/rehype, markdown-it, React, Vue, Svelte, and
  Web Component adapters;
- a conservative terminal adapter and a scriptable CLI;
- 948 schema-validated direction fixtures and property-based random chunking.
  The corpus records no native-speaker reviews. Browser tests cover a subset of cases;
- native Android pure-Kotlin core, non-destructive Views adapter, Compose
  display/editable components, and a runnable photographed-case sample;
- Android JVM, Robolectric, lint, APK/AAR and an API 35 emulator gate in CI.
  The [Android test record](android/README.md) lists separate API 36.1 emulator results;
- a Swift Package with UIKit `UILabel`, `UITextView`, and `UITextField`
  adapters, a UIKit-backed SwiftUI `BidiText` view, and a .NET 8 core with WPF
  `TextBlock`/`TextBox` adapters;
- a native Rust core with generated Unicode 17 tables, byte/UTF-16/code-point
  ranges, all 948 direction fixtures, declared isolation/security conformance,
  and Linux/macOS/Windows CI;
- explicit alignment policy on native adapters, allowing an RTL paragraph to
  remain physically left-aligned without changing its base direction;
- Chromium, Firefox, and WebKit visual regression coverage;
- bundled GitHub Action for downstream security audits and corpus conformance.

## Packages

| Package | Purpose |
|---|---|
| `@bidilens/core` | Analysis, evidence, isolation, streaming, and security |
| `@bidilens/dom` | DOM annotation, restoration, CSS policy, and observation |
| `@bidilens/html` | XSS-safe semantic HTML serialization |
| `@bidilens/markdown` | unified/remark/rehype and Markdown-It 13/14/15 plugins plus rich Markdown-It streaming |
| `@bidilens/playwright` | Rendering, isolation, selection, clipboard, and geometry assertions |
| `@bidilens/react` | SSR-safe components and streaming hooks |
| `@bidilens/spec` | Versioned cross-language JSON Schemas and schema registry |
| `@bidilens/vue` | Vue 3 component and composables |
| `@bidilens/svelte` | Svelte analysis and streaming stores |
| `@bidilens/web-component` | Framework-independent `<bidi-message>` element |
| `@bidilens/terminal` | ANSI-aware plain-text formatting and diagnostics |
| `@bidilens/cli` | Inspect, render, corpus-test, audit, SARIF, and sanitize |
| `android/:core` | Native Kotlin Unicode analysis, isolation, and security |
| `android/:views` | `TextView`/`EditText` integration without source mutation |
| `android/:compose` | Compose text, editable field, semantics, and visual isolation |
| `apple/BidiLens` | Swift Unicode analysis plus non-destructive SwiftUI and UIKit adapters |
| `windows/BidiLens.Core` | Platform-neutral .NET Unicode analysis |
| `windows/BidiLens.Wpf` | WPF direction/alignment integration with state restoration |
| `rust/bidilens-core` | Native Rust analysis, isolation planning, and hidden-control auditing |

All public packages are ESM-only, require maintained Node.js 22.12 or newer for
server-side use, include declarations, a package README, license, and runnable example.
Browser packages target current standards-based browsers. The complete `0.6.0`
package set is [published under the `@bidilens` npm scope](https://www.npmjs.com/org/bidilens);
the prior `0.5.0`, `0.4.0`, `0.3.3`, `0.3.2`, and `0.3.1` sets remain available.

## Consumer install

```bash
npm install @bidilens/core @bidilens/html
```

Framework and Markdown peers are installed by the consuming application. See
each package README for its exact command and supported peer range.

Native Android setup, manifest requirements, Compose and Views examples, and
the current distribution status are in the [Android guide](android/README.md).
Source integration for Apple, Windows, and Rust is documented in the
[Apple guide](apple/README.md), [Windows guide](windows/README.md), and
[Rust guide](rust/README.md). Those three native packages are not yet
registry-published.

For a no-build browser page, the published Web Component also exposes a
standalone entry that bundles the core and needs no import map:

```html
<script type="module" src="https://unpkg.com/@bidilens/web-component@0.6.0"></script>
<bidi-message text="React یک کتابخانه جاوااسکریپت بسیار محبوب است."></bidi-message>
```

Use the side-effect-free normal package entry plus
`defineBidiMessageElement()` in bundled applications, or import
`@bidilens/web-component/auto` when global registration is deliberate. Both
allow the application to deduplicate `@bidilens/core`. The versioned CDN URL
above is live; pinning the version keeps no-build deployments reproducible.

## Core usage

```ts
import { analyzeBlock, createBidiStream } from '@bidilens/core';

const source = 'React یک کتابخانه جاوااسکریپت بسیار محبوب است.';
const analysis = analyzeBlock(source);

console.log(analysis.direction); // rtl
console.log(analysis.isolations[0]?.text); // React

const stream = createBidiStream();
stream.push('React ');
stream.push('یک کتابخانه جاوااسکریپت بسیار محبوب است.');
console.log(stream.finish().direction); // rtl
```

## Safe HTML usage

```ts
import { renderBidiHtml } from '@bidilens/html';

const result = renderBidiHtml(userText);
// Mixed/RTL input gets semantic dir/bdi markup. LTR-only input gets escaped
// semantic HTML without BidiLens attributes or wrappers.
```

## Markdown usage

```ts
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import rehypeStringify from 'rehype-stringify';
import { remarkBidi, rehypeBidi } from '@bidilens/markdown';

const html = String(await unified()
  .use(remarkParse)
  .use(remarkBidi)
  .use(remarkRehype, { allowDangerousHtml: false })
  .use(rehypeBidi)
  .use(rehypeStringify)
  .process(markdown));
```

For streamed Markdown, pass a caller-owned Markdown-It parser. Direction state
updates on every push; rich output is checkpointed to avoid quadratic reparsing,
and `finish()` exactly reconciles AST annotations, HTML, isolations, and security:

```ts
import MarkdownIt from 'markdown-it';
import { createBidiMarkdownStream } from '@bidilens/markdown';

const session = createBidiMarkdownStream(new MarkdownIt({ html: false }));
session.push('React ');
session.getUpdate();
session.push('یک کتابخانه جاوااسکریپت بسیار محبوب است.');
const final = session.finish();
console.log(final.document.html);
```

## CLI

```bash
npx @bidilens/cli inspect --text "سلام version 2"
npx @bidilens/cli render --text "React یک کتابخانه محبوب است."
npx @bidilens/cli audit src docs --fail-on high --sarif
npx @bidilens/cli sanitize suspicious.txt --output cleaned.txt
```

Sanitization is opt-in. The default security path reports hidden controls and
does not alter source.

## Reproduce the release evidence

```bash
npm install --global corepack@0.34.1
corepack enable
pnpm install --frozen-lockfile
pnpm run verify:production

# Native Android (JDK 21 and an Android SDK)
pnpm run android:check

# Native Rust (Rust 1.85+)
cargo test --manifest-path rust/Cargo.toml --all-targets
cargo clippy --manifest-path rust/Cargo.toml --all-targets --all-features -- -D warnings
```

`verify:production` runs the complete quality, three-browser visual, package
type, packed Markdown-It 13/14/15 compatibility, dependency-audit, SBOM, and
clean-release sequence. `release:check`
builds and packs every public package, inspects tarball contents, installs all
tarballs into a temporary consumer, compiles with `skipLibCheck: false`, and
executes adapter/runtime assertions—including the pure-LTR non-interference
contract—from the packed artifacts. It requires a clean worktree unless
`--allow-dirty` is explicitly used during development.

The reusable Action is documented in [action/README.md](action/README.md). It
bundles the real CLI implementation, requires no npm install at runtime, and
propagates conformance/security exit codes without constructing shell commands.

## Open-source license and participation

BidiLens is open source under the [MIT License](LICENSE). Unicode inputs and
the attributed Apache-2.0 comparison-corpus subset retain their upstream terms
in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Contributions are welcome;
start with [CONTRIBUTING.md](CONTRIBUTING.md), ask integration questions in
[Discussions](https://github.com/CodeinScrubs/BidiLens/discussions), and use
[private vulnerability reporting](https://github.com/CodeinScrubs/BidiLens/security/advisories/new)
for security-sensitive findings.

## Honest scope

The implemented web/JavaScript packages are public-beta quality, not a
guarantee about every proprietary renderer. Native Android is implemented,
emulator-tested, and published as signed Maven Central `0.1.2` artifacts, but
physical OEM/IME/TalkBack validation and an external production pilot remain
open. Flutter, React Native, editable SwiftUI, Electron, VS Code, PDF, screen-reader
laboratory validation, crates.io publication, and downstream product patches
are not shipped. The npm
scope, maintainer identity, package integrity, Maven signatures, and provenance
are verified; independent review and downstream adoption evidence remain
adoption gates.

See [limitations](docs/LIMITATIONS.md), [architecture](docs/ARCHITECTURE.md),
[security](docs/SECURITY.md), [publishing](docs/PUBLISHING.md), the
[accessibility checklist](docs/ACCESSIBILITY.md), [migration guide](docs/MIGRATION.md),
[adoption strategy](docs/ADOPTION.md), [maintainer outreach kit](docs/OUTREACH.md),
[public outreach log](docs/OUTREACH_LOG.md),
[FAQ](docs/FAQ.md), [build report](docs/V1_BUILD_REPORT.md),
[sibling-project comparison](docs/PROJECT_COMPARISON.md), and
[roadmap](docs/ROADMAP.md), or request help through [SUPPORT.md](SUPPORT.md).
The binding specification is audited requirement by
requirement in [docs/REQUIREMENT_MATRIX.md](docs/REQUIREMENT_MATRIX.md).
