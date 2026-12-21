# @bidilens/playwright

Reusable Playwright assertions for mixed-direction rendering. The helpers test
the properties that screenshot diffs alone cannot prove: explicit block
direction, exact logical `textContent`, ordered inline isolation, selection,
clipboard text, and the physical start edge of a logical token.

```bash
npm install -D @bidilens/playwright @playwright/test
```

```ts
import { test } from '@playwright/test';
import {
  expectBidiBlock,
  expectLogicalSelection,
  expectTokenAtBaseStart
} from '@bidilens/playwright';

const source = 'React یک کتابخانه جاوااسکریپت بسیار محبوب است.';

test('renders the flagship case', async ({ page }) => {
  await page.goto('/chat');
  const message = page.getByTestId('answer');
  await expectBidiBlock(message, {
    text: source,
    direction: 'rtl',
    isolations: [
      { text: 'React', direction: 'ltr', kind: 'identifier', tagName: 'bdi' }
    ]
  });
  await expectLogicalSelection(message, source);
  await expectTokenAtBaseStart(message, 'React', 'rtl');
});
```

`expectLogicalClipboard` additionally sends the platform copy shortcut and
reads `navigator.clipboard`. Grant clipboard read/write permission for the test
origin first. Clipboard support remains browser/OS dependent, so projects
should keep selection assertions on every browser and run real clipboard
assertions where their CI environment supports them.

### Physical order on one line (source, not in npm 0.5.0)

Use `expectTextOrder` when the paragraph may be aligned left or centered:
the words should still appear in the correct order relative to **each other**.
For a single-line version of the example above:

```ts
import { expectTextOrder } from '@bidilens/playwright';

await expectTextOrder(message, ['React', 'یک', 'کتابخانه', 'جاوااسکریپت', 'بسیار', 'محبوب', 'است', '.'], 'rtl');
```

Pass a locator for **one block**, two or more tokens in expected physical
reading order and the direction to compare. Strings match the first exact
substring of `textContent`; use `{ text: 'React', occurrence: 1 }` for the
second non-overlapping occurrence in logical source order. A token can span
formatting elements. The helper compares text rectangles in a single browser
evaluation; missing, hidden, overlapping or wrapped tokens fail. Wait for
fonts and streaming updates to settle before checking. This measures layout,
not clipping, occlusion, screen-reader output or clipboard bytes. Use separate
selection assertions for logical source and test each line independently.

`validateBidiSnapshot` is reporter-independent: it returns structured issue
codes without launching a browser. The packaged example demonstrates that API;
the repository's Playwright suite exercises the browser-bound helpers on
Chromium, Firefox, and WebKit.

An LTR expectation with no expected isolates accepts the default unannotated
pass-through. Set `requireExplicitDirection: true` and
`requireBlockMarker: true` when testing an `intervention: 'always'` integration.

After building the repository, run the packaged example with
`pnpm --filter @bidilens/playwright example`.
