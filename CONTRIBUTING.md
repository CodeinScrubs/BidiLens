# Contributing

Thank you for improving BidiLens. Correctness claims must be backed by source,
tests, corpus fixtures, or reproducible commands.

Questions and early design proposals belong in
[GitHub Discussions](https://github.com/CodeinScrubs/BidiLens/discussions).
Reproducible bugs, feature requests, and language reviews use the repository's
structured issue forms. See [SUPPORT.md](SUPPORT.md) for routing guidance.

## Development

```bash
npm install --global corepack@0.34.1
corepack enable
pnpm install --frozen-lockfile
pnpm run check
pnpm run test:visual
```

Corepack `0.34.1` is pinned because it supports Node 22.12 and contains the
current package-manager signing keys; the older Corepack bundled with Node
22.12 cannot authenticate pnpm 10.27.0.

Android changes additionally require JDK 21 and an Android SDK:

```bash
pnpm run corpus:generate
pnpm run android:check
./android/gradlew -p android \
  :views:connectedDebugAndroidTest \
  :compose:connectedDebugAndroidTest
```

Use an unlocked, responsive emulator or device with free internal storage. The
clipboard test requires the test app's window to be foregrounded; Compose node
focus alone does not grant Android clipboard access. CI retains Android UI
reports for seven days and, on failure, captures the disposable emulator's
window state, recent logs, and screenshot before shutdown. Investigate those
artifacts before treating a timeout as a library regression or retrying it.

Direction or isolation changes must update TypeScript, Kotlin, Swift, C#, and
Rust together, with regression tests for every affected implementation. The
generated Kotlin Unicode/corpus files are reproducibility outputs; do not edit
them by hand. Views changes must preserve the host manifest/layout boundary,
and editable integrations must never store isolation controls.

Run package examples with:

```bash
pnpm -r --if-present run example
```

## Change requirements

Documentation examples must use real package exports and current signatures.
Compile or execute new examples in a suitable host harness; a successful
Markdown/link check alone does not validate code snippets. Keep examples
source-preserving and distinguish direction from the host's chosen alignment.

Name tests for what their assertions establish. A direction-string assertion
is not a visual punctuation-placement test, and a few language fixtures are
not Unicode algorithm conformance or native-speaker validation. Do not invent
performance percentages, platform certification, or universal safety claims.
New repository-authored material follows the MIT license; do not add unrelated
license headers without an explicit licensing decision.

Direction-policy changes require:

1. a regression template in `scripts/generate-corpus.ts` or a clearly
   documented user-provided fixture;
2. focused unit tests for every affected policy;
3. streaming/batch coverage if the result can change while chunks arrive;
4. adapter tests if markup or isolation plans change;
5. confirmation that the source string is preserved exactly.

Every public package must retain a real implementation, at least 25 meaningful
assertions in its own test suite, a runnable example, a package README, and a
packed license. A package that cannot meet those gates belongs in the roadmap,
not in the published workspace.

Security-sensitive changes must update `docs/SECURITY.md`, include ordinary
RTL false-positive tests, and never silently strip controls by default.

## Generated files

- Change corpus templates, then run `pnpm run corpus:generate`.
- Change Unicode data only through the documented process in `unicode/README.md`.
- Do not hand-edit `packages/core/src/generated/bidi-ranges.ts`.
- Do not commit package `dist`, coverage, Playwright reports, or package tarballs.
  The tracked `action/dist` bundle is the exception: regenerate it with
  `pnpm run action:build` and verify it with `pnpm run action:check`.

## Native-language review

Use the checklist in `corpus/README.md`. Set `nativeSpeakerReviewed: true`
only for a language you personally read fluently and list the reviewed template
IDs in the pull request.

## Pull requests and releases

Keep changes scoped, explain the user-visible behavior, and include a
Changesets entry for a public API or behavior change. Before a release run:

```bash
pnpm run check
pnpm run test:visual
pnpm run packages:types
pnpm run markdown-it:compat
pnpm run deps:audit
pnpm run release:check
pnpm run sbom
pnpm run sbom:check
pnpm run benchmark:regressions
pnpm run react:ssr:check
```

Node.js 22.12 is the minimum supported server runtime. React 18–19, Vue 3.5+, and
Svelte 4–5 are the declared peer ranges and must be validated before expanding
them.
