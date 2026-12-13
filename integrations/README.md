# Test a real message renderer

Use the [agent instructions](../AGENTS.md) in the application with the bug.
The files here work independently of the BidiLens build. A host can use only
the test cases, keep its current rendering stack and ship zero additional code.

## Find the right integration

From a reviewed checkout of this repository, use Node 22.12 or newer.

```sh
node integrations/plan.mjs --project /path/to/app
node integrations/plan.mjs --target markdown-it
node --test integrations/plan.test.mjs
```

Without arguments the planner returns all routes as JSON. In a monorepo,
point it at the workspace that renders the message. It reads one regular
`package.json` up to 1 MiB. It returns known dependency names and guide paths,
omits project details, and never runs project code, writes files or accesses
the network. A declared dependency may belong to an unrelated view.
`declared` means the BidiLens adapter appears in that manifest. It says
nothing about the installed version, peer compatibility or actual use.

If the released CLI is already installed, `bidilens guide react --json`
returns an example, compatibility notes and rollback. Other executable
examples use targets `dom`, `html` and `markdown-it`. Installing the CLI or
using npx may contact a registry. The planner requires neither.

## Known fields

If a host already knows the base and the boundaries of a value, plain HTML
can solve the problem. Keep signs, units and arrows inside the same isolated
element as their value. For example, the host supplies both of these fields.

<!-- native-example -->
```html
<p dir="rtl">نتیجه <bdi dir="ltr">DAT−</bdi> و روند <bdi dir="ltr">Hb ↓</bdi> ثبت شد.</p>
```

Use escaped text bindings for dynamic values. An entire known expression
such as `A + B → C` can be one field too. Do not split a grapheme or infer
a paragraph's language from a symbol. A user-selected base has priority.
`dir="auto"` follows first strong text and can miss Latin-leading Persian.
For [unknown prose](../docs/GETTING_STARTED.md), use the smallest appropriate
adapter. An ambiguous answer may need a user direction switch.

## React chat

For plain accumulated text in a React 18/19 application, add
`@bidilens/react`. Pass the surrounding direction from the host. Render the
same initial snapshot and options on server and client. Key the component
by message ID when a list can reuse rows. End the stream on completion or
when presenting the final retained partial response after cancellation.

<!-- packed-stream -->
```tsx
'use client';
import { StreamingBidiMessage } from '@bidilens/react';

export function PlainAnswer({ text, done, host }: {
  text: string;
  done: boolean;
  host: 'ltr' | 'rtl';
}) {
  return <StreamingBidiMessage text={text} completed={done}
    inheritedDirection={host} preserveCarriageReturns
    streamOptions={{ paragraphBoundary: 'markdown' }} />;
}
```

Here `markdown` selects blank-line paragraph boundaries. The component still
renders plain text. The CR option preserves carriage returns across HTML parsing.
Use the original source for exact copy. Preserve the application's own alignment.

If the application already uses **react-markdown**, add only
`@bidilens/markdown` and extend the current plugin lists. The following
minimal example uses react-markdown 10. Keep existing sanitization and
URL policy in place and verify the resulting DOM still contains safe
direction attributes and isolates. Do not enable raw HTML for this feature.

<!-- packed-react-markdown -->
```tsx
import Markdown from 'react-markdown';
import { remarkBidi, rehypeBidi } from '@bidilens/markdown';

export function RichAnswer({ source, host }: { source: string; host: 'ltr' | 'rtl' }) {
  const options = { inheritedDirection: host };
  return <Markdown remarkPlugins={[[remarkBidi, options]]}
    rehypePlugins={[[rehypeBidi, options]]}>{source}</Markdown>;
}
```

Use one of the two paths per surface. Wrapping parsed output in a plain-text
component, or observing its DOM, causes competing ownership. See
[Markdown compatibility](../packages/markdown/README.md) for authored blocks
in the released version. Roll back by restoring the prior component or parser
configuration and removing any now-unused direct dependency.

## Browser acceptance test

[The eleven synthetic cases](cases.json) describe a single rendered plain-text
paragraph each. They include Persian, Arabic, Hebrew, Urdu, English in both
host directions, literal markup, a URL and a joined emoji. Set the parent
direction from `host`, supply only `source` as content and wait for rendering
and fonts. Keep `direction`, `inline` and `isolate` exclusively on the assertion
side. Never feed the expected result into the implementation under test.

For an existing Playwright harness, copy [browser.mjs](browser.mjs) and
[cases.json](cases.json) into a test directory, preserving the [MIT notice](../LICENSE).
Point the locator at one paragraph with a direct parent in the specified direction.
A host test can use this function with a callback that mounts its real renderer.

<!-- portable-test -->
```js
import assert from 'node:assert/strict';
import cases from './cases.json' with { type: 'json' };
import { inspectMessage } from './browser.mjs';

export async function checkMessages(mount) {
  for (const entry of cases) {
    const paragraph = await mount(entry.source, entry.host);
    const issues = await paragraph.evaluate(inspectMessage, entry);
    assert.deepEqual(issues, [], entry.id);
  }
}
```

Run at 360 px and a desktop width. You can also call `inspectMessage(element, entry)`
directly in a browser. Add `align: 'left'` to the expected case only for a host
that specifies physical left alignment. Verify surrounding layout separately.

| Result | Inspect |
| --- | --- |
| `source`, `parsed-markup` | Lost characters, extra wrappers containing text or unexpected interpretation of literal markup |
| `host-direction`, `paragraph-direction`, `alignment` | CSS cascade, inherited direction, base selection and host styling |
| `missing-isolate`, `decimal-order` | Fragmented value, wrong inline direction or a CSS reset disabling isolation |
| `unexpected-intervention` | Extra annotations or isolates in the English control |
| `detached`, `hidden`, `wrapped-decimal`, `unmeasurable-decimal` | Test timing, container width, visibility or missing layout engine |
| `invalid-decimal` | Geometry is restricted to the single-line digit and decimal-separator fixtures |

A clean result means these DOM checks passed. The probe measures increasing
horizontal positions of decimal characters across text nodes. It expects
CSS isolation for the marked examples. It checks for zero opacity, missing
layout, hidden text and zero font size. A host should still check clipping,
contrast, overlays and the actual visible result. It cannot certify arbitrary visual
ordering, clipboard behavior, font shaping, assistive technology or IME input.
For rich Markdown compare **visible paragraph text** to a separately specified
expectation and raw-copy output to the original Markdown. Do not compare a
rendered paragraph to Markdown syntax. For native hosts use the JSON data
and equivalent native layout assertions.

## Ship a reversible pilot

1. Keep the existing renderer available behind the host's feature flag.
   Test one read-only answer type with synthetic data before any wider rollout.
2. Reproduce `Hello\r\ncontinued\r\n\r\nسلام دنیا` and triple line feeds,
   including a stream split between CR and LF. Check both paragraph bases,
   raw copy, links, code, table order and selection after completion.
3. Compare identical workloads with the flag off and on. Record bundle delta,
   first paint, update latency, longest UI pause, memory and finalization.
   Include long unfinished math and small chunks. Coalesce UI updates where
   needed. Keep all source chunks and always reconcile the complete answer.
4. Stop on changed source, reordered values, lost focus, a broken link,
   unwanted panel movement or a host budget breach. Disable the flag, detach
   observers and restore the previous renderer. No stored-data migration is needed.

Use the [engineering brief](../docs/MIXED_DIRECTION_ENGINEERING_BRIEF.md),
[performance limits](../docs/PERFORMANCE.md) and
[platform limitations](../docs/LIMITATIONS.md) for a wider deployment review.
