# Changelog

All notable changes to this project are recorded here. The complete package set
is published under the public `@bidilens` npm scope.

## 0.6.0 — 2026-12-30

[Verified npm publication and package hashes](docs/releases/npm-0.6.0.md).

- **Direction change:** the default policy uses sentence grammar before letter
  counts in mixed text. Use `strategy: 'majority'` for letter-count behavior.
  Standalone ASCII mentions no longer vote as English prose. Streaming now
  handles a delimiter in the middle of a chunk after a mention.
- Keep numbers, operators and paired punctuation in technical terms; use
  `planNestedIsolation` for phrases containing opposite-direction values.
  Respect grapheme boundaries and keep adjacent emoji outside words.
- Preserve host direction, hidden content, alignment and nested list boundaries
  in the relevant adapters. See [compatibility](docs/COMPATIBILITY.md) before
  migrating custom renderers.
- Add `expectTextOrder` for single-line Playwright checks, and expand the shared
  native parity suite. Native publication is separate from this npm release.

## 0.5.0 — 2026-12-03

[Verified npm publication and package hashes](docs/releases/npm-0.5.0.md).

- Preserve authored CR and CRLF in streamed React server HTML and hydrated
  DOM using the opt-in `preserveCarriageReturns` prop. Keep existing markup
  unchanged by default. Gate publication on the packed React 18/19
  cross-browser tests without granting the preflight publishing credentials.
- Preserve exact streamed paragraph separators, retry failed rich Markdown
  finalization without discarding committed state, and use pinned Unicode 17
  compact quantity boundaries in JavaScript.
- Keep Markdown-It inline isolation when a host rule starts a nested render
  on the same parser, even if the nested render throws and the host recovers.
- Add six curated Persian/English corpus cases and a tenth before/after pair.
  Verify per-cell direction independently of physical alignment and table
  layout. These examples are not native-reader certification or adoption proof.
- Reject empty CLI corpora, deduplicate repeated audit files, and restore
  DOM-owned isolates when inline isolation is turned off.

- Preserve host stylesheet and inherited physical alignment in React/Vue,
  including React messages with independently directed streamed paragraphs;
  remove alignment overrides from the optional DOM helper stylesheet.
- Exclude unrendered DOM metadata from direction and inline-isolation evidence
  without deleting or rewriting its source; retain authored CSS visibility overrides.
- Replace .NET email/relative-path greedy recognizers with bounded scanners and
  retain trailing combining marks inside technical display isolates.
- Restore current inherited/style direction and alignment on WPF TextBlock and
  TextBox after parent changes; refresh dynamic-resource baselines on controls
  and paragraphs while preserving local bindings and shareable resource expressions.
- Defer UIKit editable apply/restore mutations while marked-text composition is
  active; keep managed state for an explicit retry after composition ends.
- Replace coverage-sensitive performance assertions with deterministic work
  counters and separate unchanged latency budgets in isolated PR/release checks.
- Add a reproducible [problem gallery](docs/problem-gallery/README.md) with real
  browser before/after captures and original encountered screenshots; record
  [production gaps and alternatives](docs/PRODUCTION_READINESS.md).
- Patch development-toolchain advisory overrides for `fast-uri`, `undici`,
  `brace-expansion`, and `devalue`; keep published artifact status separate from source fixes.
- Keep compact currency amounts and hyphen/en-dash numeric ranges together,
  exclude surrounding quotes from paths, and distinguish dollar math from
  prices/escaped delimiters in TypeScript, Kotlin, Swift, C#, and Rust.
  Pin math-boundary whitespace across runtimes. Reconcile corresponding live
  streaming boundaries with rollback for a digit after a tentative closing `$`.
- Restore actual web-component author nodes instead of clones, retaining
  event listeners and mutable input state when returning to the no-op path.
- Verify an external AI review against the current checkout and record rejected,
  reproduced, and remaining findings in [the review report](docs/EXTERNAL_REVIEW_2026_09.md).
- Add public Swift/.NET security scanning with paragraph-scoped balance checks,
  hidden-character diagnostics, dual-offset findings, and audit/warn/strict/off
  reporting. Existing analysis now flags unmatched/unclosed isolates as high
  severity. No automatic input blocking or source rewriting is introduced.
  Add 94 reproducible web/native differential fixtures and native regressions.
- Reject non-finite .NET majority thresholds, including NaN, before analysis.
- Fix DOM append-time isolation reconciliation and CSS direction precedence;
  preserve authored inline markup and stable nodes on repeated application.
- Detect Markdown paragraph, heading, and table direction from decoded prose,
  excluding hidden link destinations/titles while preserving raw source ranges.
  Retain visible custom inline plugin content as evidence and exclude hidden
  leaves and structural metadata.
- Keep generated inline isolates within UAX paragraph boundaries in TypeScript,
  Kotlin, Swift, C#, and Rust.
- Remove repeated formatting-stack searches from TypeScript, Kotlin, and Rust
  security scanning; add deep-stack regression coverage.
- Restore UIKit label alignment independently of changed source and authored
  paragraph properties.
- Make Compose `BidiText` selection-safe by default; add `BidiSelectableText`
  for isolated read-only display with native source-offset selection/copy.
  Explicit isolated `BidiText` is display-only. See `android/README.md`.
- Move security support to the npm `0.5.x` line once publication has
  been independently verified.
- Exclude generated Playwright trace reports from source linting. See the
  [hardening verification record](docs/AUDIT_HARDENING.md) for checks and limits.

## 0.4.0 - 2026-09-07

### Easier, bounded integration

- Added a Start here guide with one-adapter selection, React/DOM/HTML/Markdown-It
  recipes, compatibility boundaries, host validation, and rollback instructions.
- Added offline `bidilens guide [target]` with 12 routes and versioned JSON.
  It does not inspect projects, modify files, install dependencies, or use
  network services or telemetry. The exact emitted recipes are compiled and
  exercised against packed packages; docs snippets are checked for drift.
- DOM starter mounting rejects editable containers; repeat cleanup is safe
  across remounts. Default LTR non-intervention remains intact.

### DOM ownership and release checks

- Fixed `skipSelector` traversal into protected inline descendants and
  standalone code. Containing blocks deliberately skip annotation to avoid
  changing an editor-owned region's direction or inline nodes.
- Added regression tests for protected text-node/selection identity in
  Chromium, Firefox, and WebKit, plus clean-consumer recipe safety checks.
- Made the Action's bundled-import check distinguish executable imports from
  example strings using an AST, with positive and negative regression cases.
- Refreshed the development-only fast-uri override to resolve known audit
  findings. No runtime dependency was added.
- All 12 npm packages align at `0.4.0`; unchanged packages move with the fixed
  release group. Android remains at the verified public `0.1.2` release.
- Published all 12 packages through the protected OIDC workflow, verified the
  exact public bytes/provenance and a registry-only consumer, and retained the
  artifacts and SBOM in the immutable `v0.4.0` release.

## 0.3.3 - 2026-09-02

### Cross-platform direction correctness

- Native Kotlin, Swift, .NET, and Rust isolation planners now keep every
  Unicode combining mark inside its neighboring opposite-direction isolate,
  matching the TypeScript core and preventing visible grapheme loss in Persian,
  Arabic, Hebrew, and other marked scripts.

### Native adapter state ownership

- Android Views, editable UIKit, and WPF adapters now adopt observable host
  direction/alignment changes made during a managed session instead of later
  restoring stale values. WPF updates also retain existing dependency-property
  bindings, Android exposes an explicit same-value ownership handoff, and
  editable UIKit now leaves distinct paragraph state untouched on pure LTR
  no-op paths.

### Release integrity

- Added a derived consistency gate that rejects drift between the Android
  source version, sample, isolated Maven consumer, protected publishing
  workflow, and source-checkout documentation.
- Published all 12 `0.3.3` npm packages and the three signed Android `0.1.2`
  Maven Central modules from the same protected source commit after the full
  release gate. Registry integrity, npm provenance, Android signatures,
  registry-only consumers, and immutable release assets are verified; earlier
  releases remain available as historical archives.

## 0.3.2 - 2026-09-01

### Direction and security correctness

- Treated every Unicode 17 `Bidi_Class=Paragraph_Separator` character as a
  default batch and streaming boundary, with matching React, Android, and Rust
  behavior.
- Kept Unicode combining marks attached at isolation boundaries and recognized
  compact technical labels such as `CN X`, `CN IX`, and `HR/BP` without
  changing ordinary natural-language evidence.
- Scoped bidi-control balancing to Unicode paragraph boundaries so a PDF or PDI
  cannot close an embedding or isolate opened in an earlier paragraph.
- Rejected non-finite detection and stream options instead of allowing `NaN`
  to silently disable direction decisions or stream locking.

### Markdown-It compatibility

- Expanded the optional Markdown-It peer range to tested 13.0.2, 14.3.1, and
  15.0.1 host lines without exposing a parser's private or version-specific
  types through BidiLens declarations.
- Added clean packed consumers that compile with strict TypeScript and execute
  all 932 canonical cases plus nine Markdown host fixtures on every supported
  parser line. Markdown-It 13 and 14 require identical full reports; 15 must
  retain identical BidiLens block, isolation, and security semantics while its
  upstream linkifier's documented HTML difference is allowed.
- Added screenshot-derived Persian/English medical Markdown regressions for
  abbreviations, combining marks, quotations, lists, tables, and caller-owned
  physical alignment.

### Release and verification

- Derived the playground version and corpus total from build inputs instead of
  hand-maintained display strings, with English and Persian browser assertions.
- Made documentation validation reject current evidence pages that omit the
  canonical corpus total.
- Updated CodeQL initialization and analysis atomically to one pinned action
  revision across JavaScript/TypeScript, Kotlin, C#, Swift, and Rust.
- Gave the intentional two-path clipboard timeout regression a hosted-browser
  startup budget without weakening its timeout or source-order assertions.

## 0.3.1 - 2026-08-13

### Security and performance

- Replaced the raw-text math-delimiter regular expression with a single-pass
  scanner, preventing quadratic work on repeated unmatched `\(` input while
  preserving `$...$`, `$$...$$`, `$$$$`, and `\(...\)` recognition.
- Expressed UTF-16-to-code-point range construction with bounded typed-array
  fills so input-derived offsets cannot be interpreted as object properties.
- Removed the generator's network-to-filesystem refresh mode; Unicode table
  generation now reads only two vendored, version- and SHA-256-pinned files.

### Direction correctness

- Kept ordinary hyphenated English compounds and block-level ALL-CAPS prose as
  natural-language direction evidence while continuing to exclude technical
  identifiers such as `react-markdown`, `GPT-5`, and mixed-case acronyms.
- Added shared cross-platform regressions for both evidence classes, bringing
  the canonical direction corpus to 932 cases.
- Kept caller-supplied .NET technical identifiers case-insensitive regardless
  of the comparer used by the caller's set.

### Release and verification

- Pinned the transitive build-time `nanoid` 3.x line to `3.3.18`, the first
  patched release for CVE-2026-67213 / GHSA-2v37-7h3g-55p8. The affected path
  is confined to Vite/PostCSS development tooling and is not a runtime
  dependency of any published `@bidilens/*` package.
- Pinned the supported CI runtimes to exact Node 22.12.0 and 24.15.0 releases
  so the documented minimum is exercised instead of silently floating to the
  newest release in each major line.
- Documented a Node-22.12-compatible Corepack bootstrap and deferred jsdom 30,
  whose upstream runtime floor would otherwise narrow BidiLens contributor
  compatibility without an explicit support decision.
- Added pinned, weekly and pull-request CodeQL `security-extended` analysis for
  JavaScript/TypeScript, Kotlin, C#, Swift, and Rust, including explicit
  compiler extraction for the native Kotlin and Swift surfaces.

### Windows platforms

- Matched .NET technical-token boundaries to the shared ASCII-boundary policy,
  including RTL-adjacent URLs, email addresses, versions, hashes, identifiers,
  and scoped packages without absorbing sentence punctuation.
- Made the Windows CI sequence stop on every failed `dotnet` command so corpus
  regressions cannot be hidden by a later successful build or package step.

### Apple platforms

- Added a UIKit-backed SwiftUI `BidiText` renderer that keeps paragraph
  direction independent from physical alignment without changing the
  surrounding SwiftUI layout direction or logical source string.
- Added iOS Simulator regression tests for SwiftUI bridging, UIKit paragraph
  direction, physical-left RTL rendering, pure-LTR non-interference, and
  editable source/selection preservation.
- Fixed `UILabel` state ownership and restoration when UIKit normalizes an
  assigned attributed string, preventing stale RTL paragraph styling after an
  LTR transition while preserving host changes to unrelated text attributes.
- Kept the dense Markdown streaming performance gate deterministic under
  coverage instrumentation while retaining its strict rich-parse-count bound.

### Android platforms

- Kept paragraph direction independent from physical alignment in Android
  Views, including immediate restoration of the caller's original gravity
  when content-driven alignment is disabled.
- Expanded Kotlin parity to the 932-case canonical corpus and added Views and
  Compose regressions for physical-left RTL rendering and pure-LTR no-op
  behavior.
- Aligned the root and standalone-consumer Compose compiler plugins on Kotlin
  2.4.10 and pinned Gradle 9.5.0, the documented compatibility boundary for
  that Kotlin release, while retaining Android Gradle Plugin 9.3.1.

## 0.3.0 - 2026-07-28

### Direction and alignment

- Kept whitespace-joined opposite-direction phrases such as `page 97` in
  source order while retaining hard punctuation as semantic boundaries.
- Made paragraph direction independent from visual alignment, including
  caller-owned physical-left RTL rendering and a public Vue `textAlign` prop.
- Lowered installed DOM alignment defaults to zero specificity so application
  classes and inline styles continue to win.

### Native platforms and verification

- Added a Swift Package with a generated Unicode 17 core, shared-corpus tests,
  UIKit adapters, selection preservation, and an iOS Simulator compiler gate.
- Added dependency-free .NET 8 analysis, WPF adapters, source/selection/state
  restoration, a runnable sample, package builds, and executable corpus tests.
- Added Android Views and Compose alignment regressions and hardened the API 35
  emulator gate with KVM access, package-service readiness, and a finite
  timeout.

## Android 0.1.1 - 2026-07-28

### Native Android

- Added a pure Kotlin core, Android Views adapter, Jetpack Compose adapter, and
  runnable sample for mixed Persian/Arabic/Hebrew and English values.
- Generated the complete 918-case canonical corpus and Unicode 17 tables for
  Kotlin, with JVM, Robolectric, lint, AAR/APK, and API 35/36 emulator gates.
- Added an isolated consumer build that compiles only against generated Maven
  coordinates and their published dependency graph.
- Kept editable values free of bidi controls, preserved Compose accessibility
  semantics, restored View state, and retained an exact pure-LTR no-op path.
- Published Android `0.1.1` as the first signed Maven Central release, with
  Central-complete POM metadata, source and documentation jars, detached
  signatures, public-only isolated-consumer verification, and a protected
  manual release workflow that rejects version reuse.
- Added the annotated `android-v0.1.1` tag and immutable GitHub release with
  individual AARs, a sample APK, Maven and public-Central evidence bundles, the
  public signing key, and SHA-256 checksums.

### Direction correctness

- Kept whitespace-joined LTR phrases such as `page 97` in one isolate while
  leaving Arabic/Latin punctuation between semantic fragments outside, so
  adjacent isolates cannot reverse phrase order inside RTL paragraphs.

## 0.2.0 - 2026-07-27

### Direction and security

- Added representative coverage for 32 RTL scripts and linear recognition of
  closed multiline Markdown fences inside surrounding raw-text prose.
- Added contextual findings for identifier-like ZWNJ/ZWJ, WORD JOINER, and
  midstream BOM while preserving ordinary Persian and emoji joining behavior.
- Added category-selective bidi-control sanitization with atomic
  opener/closer families and backward-compatible risk-only behavior.

### Release engineering

- Expanded the packed consumer to execute mixed-direction and pure-LTR
  non-interference checks across the public adapters.
- Added the unified `verify:production` gate and regenerated the self-contained
  GitHub Action bundle from the hardened source.
- Audited the sibling `v1.5-Her` implementation and documented adopted ideas,
  rejected scope, remaining limitations, and reproducible evidence.

## 0.1.1 - 2026-07-26

### Public release

- Published all 12 public packages from the protected OIDC workflow with npm
  SLSA provenance, then independently matched every public registry integrity
  value to the retained release manifest and tarball.
- Added the annotated `v0.1.1` source tag and immutable GitHub release with the
  exact 12 package tarballs, release manifest, and validated CycloneDX 1.7 SBOM.

### Correctness

- Made neutral and technical-only content inherit its host direction
  consistently across DOM, HTML, Markdown, React, Vue, terminal, and Web
  Component adapters unless the caller supplies an explicit fallback.
- Restored the author-owned inline `direction` style when a DOM node changes
  from an intervened RTL state to a neutral state.
- Preserved current author light DOM when `<bidi-message>` changes from
  pass-through rendering to BidiLens-owned rendering.
- Made CLI `--text ""` valid, rejected ambiguous text/file input, validated
  custom corpus structure and IDs, and made Windows SARIF paths safe across
  volumes.

### Release engineering

- Removed hard-coded release versions from the CLI and release scripts, aligned
  Playwright 1.62 tooling, and taught Dependabot to defer unsupported Node and
  TypeScript major lines to deliberate compatibility reviews.
- Added release-document version consistency checks and refreshed package,
  support, publishing, outreach, limitation, and build-report documentation.

## 0.1.0 - 2026-07-26

### Public release

- Published all 12 public packages with npm SLSA provenance from the protected
  `npm-release` GitHub environment.
- Verified each retained release tarball against its public registry SHA-512
  integrity, confirmed the `latest` tag, and installed the complete set into a
  clean external consumer.
- Added the annotated `v0.1.0` source tag, retained npm release manifest, and
  validated CycloneDX 1.7 SBOM.

### Direction and Unicode

- Made `content-majority` the default and preserved first-strong, strict,
  explicit, inherited, and neutral fallback policies.
- Added reproducible Unicode 17.0.0 bidi-class and natural-letter tables from
  two pinned upstream checksums with binary-search lookup.
- Added technical-token exclusion, dual UTF-16/code-point evidence ranges,
  directional runs, semantic isolation plans, and specification-oriented API
  aliases.
- Added caller-supplied `technicalIdentifiers` across applicable adapters and
  separate literal `rawFirstStrong` versus policy-adjusted `firstStrong`
  evidence.
- Added versioned language-neutral JSON Schemas for block analysis, security
  reports, and stream snapshots, with dual-offset isolation ranges.
- Added paragraph-aware streaming with chunk-invariant final snapshots across
  the tested token grammar, a revisable live default,
  opt-in sticky settlement, completed-block immutability, random
  UTF-16-boundary properties, supplementary-character buffering, and
  geometrically spaced policy-aware checkpoints.
- Added atomic `reset(initialText)` replacement across core, React, Vue, and
  Svelte streaming adapters so regeneration cannot expose a transient empty
  state.

### Security

- Added off/audit/warn/strict scanning for explicit controls, unbalanced and
  crossing formatting state, hidden zero-width characters, and deprecated
  controls.
- Added exact ranges, remediation, human/JSON/SARIF CLI output, explicit
  sanitization, and ordinary Persian ZWNJ false-positive coverage.

### Adapters

- Added safe HTML, restorable/observable DOM, unified/remark/rehype,
  markdown-it, React, Vue, Svelte, Web Component, and terminal packages.
- Added per-structural-block Markdown direction, LTR code policy, inline
  isolation, math-node LTR policy, XSS-safe rendering, SSR behavior, and
  framework streaming APIs.
- Added a real Markdown-It stream with per-push direction state, checkpointed
  AST/HTML/security revisions, dirty and pending ranges, security deltas,
  conservative stable prefixes, atomic reset, and exact final batch parity.
- Added a tested single-file Web Component entry for no-build/CDN pages, a
  side-effect-free normal bundler entry with explicit registration, and an
  opt-in `/auto` registration entry.
- Added reusable Playwright assertions for block direction, ordered isolation,
  logical selection/clipboard text, and base-start token geometry; the visual
  suite now consumes the same public helper API.

### Evidence and release engineering

- Added 918 schema-validated corpus fixtures, with fixture #001 representing
  the user flagship, 196 attributed `v1.3-Her` seeds, and native-review status
  recorded explicitly.
- Added 347 unit/property/action tests with enforced coverage thresholds and 24
  visual/browser tests across Chromium, Firefox, and WebKit; property seeds make
  coverage evidence reproducible across consecutive runs.
- Added strict-mode false-positive regressions for ordinary Persian, Arabic,
  Hebrew, Urdu, Sindhi, Pashto, Kurdish Sorani, mixed prose, and emoji.
- Added package-local examples/readmes/licenses, ESM type-layout checks,
  an executable anti-hollow package-depth gate, aggregate bundle budgets,
  tarball inspection, clean-consumer install,
  strict declaration checking, runtime imports, installed CLI execution, and
  execution of every exact packed example in the isolated consumer.
- Set the production runtime floor to maintained Node.js 22.12+, test Node 22
  and 24 LTS in CI, and refreshed Commander, ESLint, and the Vite React plugin
  to their current compatible majors.
- Added CycloneDX 1.7 generation/validation, dependency audit, Changesets,
  actionlint-validated GitHub Actions, publishing gates, English/Persian docs,
  accessibility guidance, benchmark matrices, and honest limitations.
- Added Windows/macOS quality jobs, machine-readable weekly benchmark
  artifacts, an opt-in Pages demo deployment, mixed-script presets,
  adjustable streaming, policy/security controls, live four-way input,
  AST/evidence/isolation/security inspection, an offline searchable 918-case
  corpus asset, logical-copy verification, semantic HTML/JSON export,
  shareable state, explicit theme, and English/Persian UI.
- Added a bundled Node 24 GitHub Action for source audits and corpus tests with
  JSON/SARIF output, real exit propagation, workspace-contained reports,
  generated-artifact smoke tests, and explicit third-party notices.
