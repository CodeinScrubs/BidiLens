# Release review — 3 December 2026

**Initial decision: hold the next stable release.** The published npm 0.4.0 release
is immutable and distinct from these changes. The combined review branch
is a source candidate, not a new npm or Android release.

**Later decision:** the reviewed repairs were merged in #199 and aligned in
#200. [npm `0.5.0` publication and verification](releases/npm-0.5.0.md) have
since completed. The discussion below retains the initial review snapshot.

## What changed since the handoff

Main was still `ad7cf20a69bb0261964975f6bf666a8a0b4e3c9f` when the
review began, nine commits ahead of `v0.4.0`. The 29 November report listed
18 open PRs; GitHub now has two more stacked drafts,
[#196](https://github.com/CodeinScrubs/BidiLens/pull/196) and
[#197](https://github.com/CodeinScrubs/BidiLens/pull/197). The changeset and
package source blobs match those in the supplied verification bundle. The
different gallery artifacts are Windows vs. Linux captures, not different
implementations of the patches. Archive digests are integrity evidence, not
independent execution or approval of the attached instructions.

Fresh pnpm audit totals were 53 full advisories on the previous main (two production) and
30 full on the #197 stack, not the 51 and 28 in the older report. The
separate [dependency repair](https://github.com/CodeinScrubs/BidiLens/pull/198)
passed full and production scans without suppressions, then merged through
the protected checks as `4eca4a1`. These numbers describe the resolved workspace
graph, not 53 vulnerabilities in `@bidilens/core`.

## Disposition at the start of this review

Success counts include only the check runs returned for each head on this
date. A historical success does not replace a fresh exact-head run.

| PR | Head | Success / reported | Decision |
| --- | --- | ---: | --- |
| #162 | `74fe1adf` | 25/25 | Preserve ancestry and cross-port numeric, Markdown host and boundary fixes. Do not merge stale parent checks as release proof. |
| #163 | `16a780bb` | 25/25 | Separate docs and outreach; reconcile against current upstream status. No deployment claim or outreach action in this review. |
| #164 | `18784cae` | 17/25 | Defer AGP change until the version docs, builds, emulator and CodeQL agree. |
| #166 | `e0822f03` | 25/25 | Keep the isolated CodeQL version update. Refresh against the remediated lock before merger. |
| #167 | `c82907d7` | 21/21 | Preserve gallery, paragraph and host alignment changes. Check the combined source rather than treating a stacked run as protected main. |
| #168 | `af0d028e` | 24/25 | Retain the fixture contribution for curated import, once, with provenance and separate explicit-policy expectations. |
| #169 | `629a4a4a` | 23/25 | Do not merge default vocabulary and aggregate table direction wholesale. Keep new fixtures separate from policy; audit and CodeQL were red. |
| #170 | `84fe32ac` | 12/19 | Do not merge the cross-port regressions. Extract validated fixes by behavior; CLI cases are implemented independently here. |
| #171 | `4ed6c6b9` | 24/25 | Consider pinned wrapper-validation update after fresh checks. |
| #173 | `91c469e6` | 24/25 | Consider pinned upload action separately; verify artifacts from failing jobs are retained. |
| #174 | `6a458c93` | 20/25 | Defer Kotlin/Compose bump until build and documented versions pass together. |
| #176 | `d81f243f` | 24/25 | Combine or sequence the Rust lockfile updates with #184 and rerun locked minimum-toolchain tests. |
| #179 | `8f19883f` | 23/25 | Security purpose covered by the refreshed Vite in #198; confirm after that branch lands. |
| #180 | `910ab0c3` | 24/25 | Adopted the Markdown-It 15.0.3 repair in #198. |
| #182 | `b20b07ed` | 24/25 | Security-relevant Markdown-It repair in #198; leave the other production upgrades independently reviewable. |
| #183 | `6ac74e02` | 24/25 | Robolectric update is separable; the two Android jobs passed. Refresh audit before considering merge. |
| #184 | `e61adf4c` | 23/25 | Reconcile with #176; no evidence that the Android library failure was caused by the Rust change. |
| #185 | `49b940c8` | 23/25 | Reuse compatible security-related tooling updates; do not merge the whole group or infer the cause of Android failure from a job name. |
| #196 | `539e7f1e` | 19/20 | Client paragraph repair is in the combined branch. The exact SSR follow-up is verified separately below. |
| #197 | `8e32ad02` | 19/20 | Transactional Markdown finalization is in the combined branch. Both new draft stacks failed only the reported dependency gate. |

### Screenshot-derived follow-up

The fixture follow-up takes a curated subset of the ideas in #168/#169:
six additions to the canonical corpus and two explicit-intent adapter
cases. It does not exclude ordinary medical vocabulary or arrows from
language evidence. The new gallery case is a reconstruction, not a
retroactive edit of a chat screenshot. Browser coverage checks physical
column order under both authored table directions, per-cell alignment,
logical selection, and reading edges at narrow and wide viewports.

## Release blockers and evidence boundaries

- **#191 — rendering quantities.** Preserve the candidate's number
  isolation and browser geometry tests. A printed string alone cannot certify
  visible digits or punctuation. Keep JS and native results separate.
- **#192 — React server HTML.** The opt-in
  [`preserveCarriageReturns`](../packages/react/README.md#server-rendering-and-exact-copy)
  path uses a constant, server-only reference for each CR and ordinary
  browser text nodes. The packed test gate covers React 18 and 19 in
  Chromium, Firefox and WebKit, asserts text before and after hydration
  and stream updates, and verifies node identity and layout. Default markup
  is unchanged; integrations should copy their original source for exact
  clipboard bytes. No user text is sent to an HTML sink and the browser
  does not create a Trusted Types policy.
- **#193 — Markdown retry and reentrancy.** In addition to #197's retry fix,
  we reproduced a direction leak when a host block-opening rule renders a
  footnote before the outer paragraph's inline tokens. The render now
  restores its parent's direction on return or throw. The packed parser
  matrix checks early nested block and inline renders, exception recovery,
  token prototypes, and batch-equivalent finalization retry.
- **#194 — targeted fixes.** Compact numeric boundaries use pinned Unicode
  17 categories in JS, including Sidetic and Tolong Siki neighbors. This
  does not claim all native lexical rules are host-independent. CLI rejects
  empty corpora and deduplicates overlapping paths. DOM reapply retires
  generated isolates on opt-out and handles standalone code roots. The
  Web Component documents and tests its explicit live `text` update API,
  including reconnect. Keep broader native and renderer follow-ups open.
- **#187–#190, #195 — quality claims.** The single-stack snapshot and local
  Rust tests cannot certify physical-device input, screen readers, or
  native grapheme parity. Generated/project-authored fixtures are regressions,
  not a held-out multilingual leaderboard. Upstream PR discussion is not
  adoption. No private chat content from the external archive was imported.

Do not replace existing PRs, close issues, change required checks, or publish
a version based only on this ledger. Verify the combined head and its tested
merge, keep focused fixes reviewable, and obtain actual hosted/native evidence
for the platform scope being advertised.
