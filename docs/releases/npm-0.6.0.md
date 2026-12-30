# npm 0.6.0 verification — 2026-12-30

All 12 packages were available from the public npm registry as `latest` at
verification time. See the [migration notes](../../CHANGELOG.md) before
upgrading. Android remains separately versioned at `0.1.2`. No native
package or GitHub release tag is implied by this npm publication.

## What shipped

- **Source:** [PR #237](https://github.com/CodeinScrubs/BidiLens/pull/237) merged to protected
  [main at 9471fa5](https://github.com/CodeinScrubs/BidiLens/commit/9471fa54a6755431628783e06a8ed27c7357aa69)
  with the same tree as the reviewed head. It includes the
  [mention and direction repairs](https://github.com/CodeinScrubs/BidiLens/pull/236).
  See the [source CI](https://github.com/CodeinScrubs/BidiLens/actions/runs/52851212339) and [CodeQL](https://github.com/CodeinScrubs/BidiLens/actions/runs/52851212316) runs.
- **Publication:** [npm workflow 52856386001](https://github.com/CodeinScrubs/BidiLens/actions/runs/52856386001),
  attempt 1. React SSR preflight preceded the protected
  `npm-release` job. Trusted publishing used GitHub OIDC.
- **Artifact identity:** Each public tarball matched the retained archive,
  SHA-256 below and registry SHA-512 integrity. Each SLSA v1 subject,
  source commit, publishing workflow and run attempt was checked.
- **SBOM:** [Source CI](https://github.com/CodeinScrubs/BidiLens/actions/runs/52851212339) produced a validated
  CycloneDX 1.7 document (539 components, 554 dependency entries).
  SHA-256: `ae18e2352e53a5a0a332f5fed6de8f9d7cb2a19c16548a7c6b418b4354e8d98b`.

## Independent consumer

A fresh project installed all 12 exact versions from the public registry
with lifecycle scripts disabled, no workspace links and no local tarballs.
The lockfile digests matched the verified registry packages.
npm `12.0.1` verified provenance for all 12 via
`npm audit signatures` (59 verified attestations across the dependency
tree, none invalid or missing). The dependency audit found no known
advisories at verification time.

Strict TypeScript, module imports, CLI guides and 948 CLI corpus cases
passed. Runtime checks included mixed Persian/English replies, a leading
Latin term, a long @mention, chunk boundaries, LTR identity, editable DOM
exclusion, React source preservation and children, Vue slots, Web Component
node and listener restoration, and nested Markdown-It renders.
Both version-pinned Web Component CDN entries matched the installed bytes.

| npm package at 0.6.0 | Verified tarball SHA-256 |
| --- | --- |
| [@bidilens/core](https://www.npmjs.com/package/@bidilens/core/v/0.6.0) | `dd0a8806b5df66d6140b6645c42aa2d9e42a6d23cf967d6c502b7a7fcaceda48` |
| [@bidilens/spec](https://www.npmjs.com/package/@bidilens/spec/v/0.6.0) | `b96546a798480b260009c62d729cb894a574c47772c0491169be4fb51652b70d` |
| [@bidilens/playwright](https://www.npmjs.com/package/@bidilens/playwright/v/0.6.0) | `77c7db1fb0a836201f993258878da0b654aaff8fecb048561dacd06c557d1609` |
| [@bidilens/dom](https://www.npmjs.com/package/@bidilens/dom/v/0.6.0) | `7e2ce4b9b349a9109cad9301746046be8490304a6150bd4ff2274c0178259e87` |
| [@bidilens/html](https://www.npmjs.com/package/@bidilens/html/v/0.6.0) | `d4b56aa83747b782778ff0a4ad968b6c4ac1ee6c2d4b88d5561bebe3461d02b4` |
| [@bidilens/markdown](https://www.npmjs.com/package/@bidilens/markdown/v/0.6.0) | `051b4c4898fdcb6a3906d3e06573fff39c71a2f419a2026d5c8e28bb4d6bc3cc` |
| [@bidilens/react](https://www.npmjs.com/package/@bidilens/react/v/0.6.0) | `b65f4fe6eecb17d49fef0af54a414a67912557f70d91177bc46341819fa2b98c` |
| [@bidilens/svelte](https://www.npmjs.com/package/@bidilens/svelte/v/0.6.0) | `aac98b61a7f8b7c12121286c050ecd4c41818083cbad569206345ecc4c45f0ed` |
| [@bidilens/terminal](https://www.npmjs.com/package/@bidilens/terminal/v/0.6.0) | `c24f9462a407ea5e5896bf34a0ba609447c468ac7853f29baec633b19384fd97` |
| [@bidilens/vue](https://www.npmjs.com/package/@bidilens/vue/v/0.6.0) | `8c8b60b2d1d4aa805c9b594c09c5f41abac1d5de0da4ec853db12f1b91f888e5` |
| [@bidilens/web-component](https://www.npmjs.com/package/@bidilens/web-component/v/0.6.0) | `ef73beb3171e4762e07e53327caa7ec646380b8e4fc6e45d1531507024599b6e` |
| [@bidilens/cli](https://www.npmjs.com/package/@bidilens/cli/v/0.6.0) | `7d31894ce515016880d41eb214ad558b5c7c92498977c187251b6c09739a065a` |

## Streaming sample

Copy [the sampler](./stream-sample-0.6.0.mjs) to an empty project, then run:

```sh
npm install --ignore-scripts @bidilens/core@0.6.0 @bidilens/markdown@0.6.0 markdown-it@15.2.1
node --expose-gc stream-sample-0.6.0.mjs
```

One Windows machine (Node v24.15.0, Intel(R) Core(TM) i7-4810MQ CPU @ 2.80GHz), one warm-up
and three measured runs per row. Each column reports the median of the
three runs. Lengths and chunks are UTF-16 code units; timings are in ms.

| Stream | Length | Chunk | First | p95 | Worst | Finish | Total | Sampled RSS increase (MiB) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| core | 100000 | 100 | 4.13 | 2.85 | 9.85 | 0.21 | 1633.73 | 6.82 |
| markdown | 20000 | 50 | 14.35 | 6.55 | 340.64 | 688.37 | 2245.05 | 2.96 |
| math-open | 776 | 1 | 0.56 | 1.23 | 4.22 | 1.18 | 461.79 | 0.57 |
| math-open | 776 | 64 | 2.56 | 8.23 | 8.23 | 1.60 | 41.18 | 1.33 |

Core times synchronous pushes; Markdown includes reading each update.
Total adds finalization and excludes sampling overhead. These are not frame
times. Process RSS sampled between calls can miss peaks or include garbage
collection and unrelated allocations. The unclosed display formula
(`math-open`) illustrates the [remaining cost of tiny chunks](../PERFORMANCE.md);
batching reduces repeated work but does not remove the worst case.

### Follow-up: process memory

With the same installed versions and machine, run each of these three times:

```sh
node stream-sample-0.6.0.mjs --peak core
node stream-sample-0.6.0.mjs --peak markdown
```

Each invocation runs one cold trial in a fresh process. The median OS peak
resident set before the workload and after completion was 51.9 → 62.5 MiB
for 100,000 core units and 52.1 → 140.6 MiB for 20,000 Markdown units.
These are process high-water marks, including the runtime, imports, source,
finalization and validation. They are neither live JS heap sizes nor memory
limits. The two workloads differ and should not be ranked against each other.

These tests do not certify every rendering host, input method or language.
See [limitations](../LIMITATIONS.md) and the [publishing checklist](../PUBLISHING.md).
