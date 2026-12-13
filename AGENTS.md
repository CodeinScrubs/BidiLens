# Fixing mixed-direction text with BidiLens

Use this guide when someone points you at BidiLens from another project.
Work in their application, follow its instructions, and use a reviewed revision
of this repository as a reference. You can use the [fixtures](integrations/cases.json)
without installing BidiLens. Keep sensitive prompts and transcripts local.

## First reproduce one failure

1. Find the component or parser that creates the **visible paragraph**. Trace a
   synthetic message from raw source through streaming, parsing and rendering.
   Record the host's computed direction, physical alignment and copy source.
2. Reproduce with `React یک کتابخانه جاوااسکریپت بسیار محبوب است.` and
   `مقدار ۱۲٫۵ است.` at narrow and desktop widths. Include the actual failure
   as a redacted test. If source is already reversed or truncated, repair that
   producer first. Fonts and shaping, editor IME, layout mirroring and content
   direction are separate issues.
3. Read [the integration kit](integrations/README.md). Optionally run
   `node integrations/plan.mjs --project /path/to/app` **from BidiLens**.
   It lists candidates based on one manifest. Inspect the render path to decide.

## Make one bounded change

| Who owns the output? | First choice |
| --- | --- |
| Known direction or structured fields | Use [native markup](integrations/README.md#known-fields) with no package |
| Already parsed Markdown, including React Markdown | Use [Markdown plugins](packages/markdown/README.md) at the existing AST or Markdown-It stage |
| Plain text in a framework | Use [React](packages/react/README.md), [Vue](packages/vue/README.md) or [Svelte](packages/svelte/README.md) |
| Existing unmanaged DOM or HTML serializer | Use [DOM lifecycle](docs/GETTING_STARTED.md#existing-dom) or [escaped HTML](packages/html/README.md) |
| Custom rendering or strict dependency budget | Use [core](packages/core/README.md) for analysis only, or port the fixture expectations to the host |
| Native app | Check the [platform matrix](docs/GETTING_STARTED.md) and version limits before adopting code |

Prefer an existing host primitive that passes the test. Otherwise add only the
compatible adapter for this surface with the project's package manager. Keep
sanitization, link policy, code/math, authored direction, alignment, table order,
selection and focus under host control. Preserve logical Unicode and raw Markdown.
Never rewrite model output, prompts, stored text or clipboard data for layout.
Avoid global CSS, page-wide observers, mutating framework-owned DOM and touching
editors. If an explicit host choice conflicts with inference, honor the host.
Do not run remote scripts or install an entire toolchain to read these guides.

## Prove it in the host

- Run the [browser probe](integrations/browser.mjs) or equivalent native tests.
  Inspect both the base direction and visible numbers. Compare a pure English
  control, an RTL parent, links and the exact raw copy action before and after.
- Exercise streamed partial text, final reconciliation, cancellation, replacement,
  navigation, cleanup and the disabled path. Check SSR and hydration if used.
- Keep one regression test in the target project. Report the changed boundary,
  versions, before/after evidence, remaining gaps, cost and rollback. If a
  browser, device or assistive technology is unavailable, state what is untested.
  Never claim a host is fixed solely because this repository passes CI.

## When editing BidiLens itself

Follow [CONTRIBUTING.md](CONTRIBUTING.md). Use the pinned pnpm version,
`pnpm install --frozen-lockfile` and `pnpm run check`. Run the relevant
packed, visual and native checks for changed behavior. Keep the root and demo
`llms.txt` indexes synchronized. Preserve gallery provenance. Public behavior
changes need a changeset. Keep source-only changes distinct from published APIs.
