# @bidilens/react

SSR-safe React components and hooks for mixed-direction messages, inline code,
and stable model-token streaming. React 18 and 19 are supported.

```bash
npm install @bidilens/react react
```

```tsx
import { BidiMessage, StreamingBidiMessage } from '@bidilens/react';

export function Answer({ text, streaming }: { text: string; streaming: boolean }) {
  return <StreamingBidiMessage text={text} completed={!streaming} />;
}
```

`completed` performs batch-equivalent final reconciliation, including during
SSR. The lower-level `useBidiStream` hook also returns an explicit `finish()`
action for imperative transports. Accumulated text whose paragraphs resolve to
different directions is rendered as independent block-like spans so the last
paragraph never changes the base direction of earlier paragraphs.

### Server rendering and exact copy

By default, React renders strings as text and the HTML parser normalizes raw
CR/CRLF before hydration. Keep the original `text` prop as the source of truth
for an exact-copy button.

When parsed server HTML and hydrated `textContent` must also retain the
carriage returns, opt in on both server and client:

```tsx
<StreamingBidiMessage text={text} preserveCarriageReturns completed />
```

The option also works on plain-string `BidiText` and `BidiMessage`. It does
not touch structured children or add wrappers to strings without CR. Each
carriage return uses a boxless span containing exactly one text character.
The server emits a fixed numeric character reference for it, while the
browser uses a normal React text child. No user string is inserted as HTML
and no browser Trusted Types policy is required. Use display containers that
accept spans (such as the default article), not form controls or raw-text
elements. Avoid host selectors that style the plumbing span. This guarantees
the tested DOM text transport, not particular clipboard newline conventions.

For a read-only server-rendered transcript outside the React hydration root,
use `renderBidiHtml(text).html` from `@bidilens/html` in the host's trusted
server template. It escapes the plain text and serializes carriage returns as
numeric character references. Do not replace the HTML of a React-managed node
or rewrite the serialized React document. `BidiMessage` is a single direction
scope; use `StreamingBidiMessage` for a transcript with mixed paragraph bases.

String content is isolated automatically without injecting invisible controls.
LTR-only string content emits none of BidiLens's attributes or inline styles
by default. Supply `inheritedDirection="rtl"` for an RTL parent that SSR cannot
inspect, or `intervention="always"` when stable markers are required.
Alignment is inherited from the host stylesheet unless the caller supplies it.
Normal React `style` ownership is preserved, so
`style={{ textAlign: 'left' }}` keeps an RTL paragraph physically left
aligned while BidiLens still applies direction and isolation, including when
streamed paragraphs have different base directions. A class or parent with
`text-align: left` works too. To choose content-relative alignment explicitly,
use `style={{ textAlign: 'start' }}`.
For structured children, use `BidiIsolate` and `BidiCode` at semantic
boundaries. The Node SSR example additionally needs
`npm install --save-dev react-dom`.
