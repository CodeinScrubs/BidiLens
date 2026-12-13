import { expect, test } from '@playwright/test';
import { renderBidiHtml } from '../../packages/html/src/index.js';

test('standalone server HTML round-trips authored CRLF and lone CR without parsing source as markup', async ({ page }) => {
  const source = '\r\nEnglish & <tag> &#13;\r\n\r\nReact یک کتابخانه است.\r';
  const render = renderBidiHtml(source, { containerTag: 'article' });
  await page.setContent(`<!doctype html><main style="text-align:left">${render.html}</main>`);
  const transcript = page.locator('article');
  expect(await transcript.textContent()).toBe(source);
  await expect(transcript.locator('tag')).toHaveCount(0);
  const english = transcript.locator('p').filter({ hasText: 'English' });
  const persian = transcript.locator('p').filter({ hasText: 'کتابخانه' });
  await expect(english).toHaveCSS('direction', 'ltr');
  await expect(persian).toHaveCSS('direction', 'rtl');
  await expect(persian).toHaveCSS('text-align', 'left');
});
