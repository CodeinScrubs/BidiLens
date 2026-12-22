# Impact evidence

## Measured in this repository

Evidence snapshot: 2026-09-02, web `0.3.3` and Android `0.1.2` release source.

Later source-only update (2026-09-27): the unpublished audit branch expands
the canonical corpus to 941 cases. See the
[repair ledger](docs/audit-repair-status.md) for current evidence; the release
snapshot below is preserved rather than presented as a new publication.

The December integration candidate expands the corpus to 947 cases, including
six curated regressions inspired by reported Persian/English rendering failures.
The source after npm `0.5.0` has 948.
See the [release review](docs/release-review-2026-12-03.md) for the distinction
between candidate, publication, and downstream evidence.

- 12 public JavaScript packages with implementations, declarations, README,
  license, runnable example, and package-local assertion coverage;
- 932 schema-validated direction fixtures with numbered logical words;
- 0 fixtures currently certified by a native-language reviewer;
- property-based stream/source/range checks;
- 439 unit/property/action tests with 92.25% statements, 86.28% branches,
  94.86% functions, and 95.05% lines overall (96.32% core lines), including
  paragraph-boundary security, isolate balancing, and non-finite-option
  regressions;
- 30 Playwright browser/visual tests spanning Chromium, Firefox, and WebKit, including
  structured Markdown, real Chromium clipboard verification, and no-build
  standalone Web Component loading, plus the full offline bilingual playground
  controls, corpus, copy invariant, theme, and export flow;
- a self-contained 185,234-byte Node 24 GitHub Action bundle with source tests
  and built-artifact safe/strict-failure probes;
- reproducible Unicode 17.0.0 source and generated tables;
- clean tarball installation, strict consumer type-check, runtime imports, and
  execution of the exact examples extracted from all 12 tarballs;
- no known dependency vulnerabilities at the recorded audit;
- a validated CycloneDX 1.7 SBOM with 523 components and 537 dependency
  relationships;
- all 12 tarballs installed and exercised in a strict isolated consumer.

Exact package sizes, commands, benchmark environment, and limitations are in
the [build report](docs/V1_BUILD_REPORT.md).

## Public contribution evidence

Verified on 2026-09-06:

- [Streamdown #569](https://github.com/vercel/streamdown/pull/569) merged on
  2026-08-14 with a native Markdown direction implementation.
- [CoderAI #3](https://github.com/mohamadreza1368/coderAI/pull/3) merged on
  2026-09-04 with a native Unicode decimal-digit direction-detector fix.
- GitHub reports 10 stars and 1 fork for BidiLens. These are a dated repository
  snapshot, not a count of installed applications or an attributed campaign result.

Neither contribution added a BidiLens package dependency. The
[outreach log](docs/OUTREACH_LOG.md) records pending proposals separately.

## Not yet measured

There are no confirmed downstream production deployments, accessibility lab
results, independent security audits, grants, or sponsorships. Package download
and repository traffic counts do not establish unique users or continued use.

## Intended impact

BidiLens aims to let AI interfaces display mixed Persian/Arabic/Hebrew/Urdu
and English text without changing stored model output. Success means correct
base direction and isolation while copy, search, logs, prompts, and diffs keep
their original logical order.
