import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { analyzeBlock } from '../../packages/core/src/index.js';

const ORIGIN = 'https://bidilens.test';
const TEXT = 'React یک کتابخانه جاوااسکریپت است و API آن در src/app.ts است.';

test('the core package gives the same result in a web worker', async ({ page }) => {
  const core = await readFile(resolve('packages/core/dist/index.js'), 'utf8');
  await page.route(`${ORIGIN}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/core.js') await route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: core });
    else if (path === '/worker.js') {
      await route.fulfill({
        contentType: 'text/javascript; charset=utf-8',
        body: `import { analyzeBlock, createBidiStream } from './core.js';
          self.onmessage = ({ data }) => {
            const stream = createBidiStream();
            for (const character of data) stream.push(character);
            self.postMessage({ hasDocument: 'document' in self, block: analyzeBlock(data), live: stream.finish().direction });
          };`
      });
    } else await route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html>' });
  });
  await page.goto(`${ORIGIN}/`);

  const result = await page.evaluate((text) => new Promise<unknown>((done, fail) => {
    const worker = new Worker('/worker.js', { type: 'module' });
    worker.onmessage = (event) => { done(event.data); worker.terminate(); };
    worker.onerror = (event) => { fail(new Error(event.message)); };
    worker.postMessage(text);
  }), TEXT);

  expect(result).toEqual({
    hasDocument: false,
    block: JSON.parse(JSON.stringify(analyzeBlock(TEXT))) as unknown,
    live: 'rtl'
  });
});
