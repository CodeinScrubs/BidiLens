# npm 0.5.0 verification — 3 December 2026

All 12 BidiLens npm packages were published at `0.5.0` and independently
confirmed as `latest` at verification time. Android remains separately
published at `0.1.2`; this does not publish or certify Apple, Windows,
Rust, or other native adapters.

- **Source:** [`30a2aa2`](https://github.com/CodeinScrubs/BidiLens/commit/30a2aa292b1d9ed2868de73a97cbb4820790fce1) on protected `main`. [PR #200](https://github.com/CodeinScrubs/BidiLens/pull/200)
  passed 27 checks and merged with the exact reviewed tree. It includes the
  rendering repairs from [PR #199](https://github.com/CodeinScrubs/BidiLens/pull/199).
- **Publication:** [protected npm workflow, run 47142056304](https://github.com/CodeinScrubs/BidiLens/actions/runs/47142056304),
  attempt 1. The read-only React 18/19 preflight passed before the environment
  review and publish job. npm Trusted Publishing supplied provenance; no npm
  release token was used. The workflow retains the exact tarballs and manifest.
- **Independent verification:** All registry tarball bytes matched the retained
  SHA-256 and SHA-512 integrity values. Every SLSA subject and provenance
  statement matched the protected commit, workflow, and run attempt above.
  A fresh registry-only npm `12.0.1` consumer verified all 12 provenance
  attestations cryptographically with `npm audit signatures` (56
  verified attestations across its dependency tree; no missing or invalid
  signatures or attestations).
- **Fresh consumer:** Strict TypeScript, runtime tests, exact authored React
  CR/CRLF, nested Markdown-It rendering, LTR identity, and all 947 bundled CLI
  corpus cases passed. Both version-pinned Web Component CDN entries matched
  the installed bytes. The dependency audit reported no known advisories.
- **SBOM:** [exact-source CI run 47141951003](https://github.com/CodeinScrubs/BidiLens/actions/runs/47141951003)
  retained a validated CycloneDX 1.7 SBOM (535 components, 549 dependency
  entries). SHA-256:
  `2bc3804fffea5b4de03a6d13e677c1b260508f4f2f01756f1d92f8df57189617`.

| npm package at 0.5.0 | Verified tarball SHA-256 |
| --- | --- |
| [@bidilens/core](https://www.npmjs.com/package/@bidilens/core/v/0.5.0) | `40841c9f19b391f67efb7f46c3a3b9ce11a1532b42136190ec336918117be4b8` |
| [@bidilens/spec](https://www.npmjs.com/package/@bidilens/spec/v/0.5.0) | `f63331de0270ed247d407e9c28ef34d4615f0466ada0ed51004ae913ce8c8058` |
| [@bidilens/playwright](https://www.npmjs.com/package/@bidilens/playwright/v/0.5.0) | `5eb6c0ea933c014399a8268b3ba297cc4c20bf10f71d57e3ee677604fde36887` |
| [@bidilens/dom](https://www.npmjs.com/package/@bidilens/dom/v/0.5.0) | `faac81039899107a1de0b665535cc612ebd0921d9487f570b75a43c02bc4bcfe` |
| [@bidilens/html](https://www.npmjs.com/package/@bidilens/html/v/0.5.0) | `df92786e351e86b0ef5072cd3fbe858d2b95f6ec7a2933f28aa817469d3bd69d` |
| [@bidilens/markdown](https://www.npmjs.com/package/@bidilens/markdown/v/0.5.0) | `9232c11d1353148d2d0aac8dc825ff8d51a0bafbb065f2fd63e679f38838ac44` |
| [@bidilens/react](https://www.npmjs.com/package/@bidilens/react/v/0.5.0) | `a034a0617bfd6b464171e8c3fbc4ce26ce0c26ce2725ebbb2789fa92dbdb99e2` |
| [@bidilens/svelte](https://www.npmjs.com/package/@bidilens/svelte/v/0.5.0) | `bf54d0c019e4adf296bf714f3c7e83267e0ebc257fd6ae00561df0ea59990eab` |
| [@bidilens/terminal](https://www.npmjs.com/package/@bidilens/terminal/v/0.5.0) | `272b31d5f8cc98a03fc7ee7e7ba2cb95cec29fd53608acc033a6c4a5fd5779ea` |
| [@bidilens/vue](https://www.npmjs.com/package/@bidilens/vue/v/0.5.0) | `efcf14ffdb76bf069f726e0e71ec056d604227c79fce8b1148fa052068b624ca` |
| [@bidilens/web-component](https://www.npmjs.com/package/@bidilens/web-component/v/0.5.0) | `6f01e2fd077a167508c276184c13fafb4ed3c55072f4cd2ee94631aa6e0a043b` |
| [@bidilens/cli](https://www.npmjs.com/package/@bidilens/cli/v/0.5.0) | `cbb1856a4267a886600bf7d4a1406ea93d66b8a11f27a63c750b93b77f4d0a27` |

Publication establishes artifact identity and the checks above. It does not
establish adoption, universal rendering correctness, or physical-device and
assistive-technology validation. See the [limitations](../LIMITATIONS.md) and
[publishing checklist](../PUBLISHING.md).
