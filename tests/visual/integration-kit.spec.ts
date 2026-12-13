import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { inspectMessage, type MessageCase } from '../../integrations/browser.mjs';
import { renderBidiHtml } from '../../packages/html/src/index.js';

const fixtures = JSON.parse(readFileSync('integrations/cases.json', 'utf8')) as MessageCase[];

for (const width of [360, 1100]) {
  test(`portable browser check accepts the HTML adapter at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    for (const fixture of fixtures) {
      const inheritedDirection = fixture.host === 'rtl' ? 'rtl' : 'ltr';
      const result = renderBidiHtml(fixture.source, { inheritedDirection });
      await page.setContent(`<main dir="${inheritedDirection}" style="text-align:left">${result.html}</main>`);
      const root = page.locator('main > p');
      const markup = await root.innerHTML();
      expect(await root.evaluate(inspectMessage, { ...fixture, align: 'left' }), fixture.id).toEqual([]);
      expect(await root.innerHTML()).toBe(markup);
    }
  });
}

test('the probe detects source corruption, wrong host CSS and decimal reversal', async ({ page }) => {
  const entry = fixtures.find(row => row.id === 'persian-decimal')!;
  await page.setContent('<main dir="ltr"><p dir="rtl">مقدار <bdi dir="ltr">۱۲</bdi>٫<bdi dir="ltr">۵</bdi> است.</p></main>');
  const root = page.locator('p');
  expect(await root.textContent()).toBe(entry.source);
  expect(await root.evaluate(inspectMessage, entry)).toEqual(['missing-isolate', 'decimal-order']);
  await page.setContent('<main dir="rtl"><p style="direction:ltr">changed</p></main>');
  expect(await root.evaluate(inspectMessage, entry)).toEqual([
    'host-direction', 'paragraph-direction', 'source', 'missing-isolate'
  ]);
});

test('the native structured-field recipe keeps host labels and signs intact', async ({ page }) => {
  const guide = readFileSync('integrations/README.md', 'utf8');
  const fragment = /<!-- native-example -->\s*```html\r?\n([\s\S]*?)\r?\n```/u.exec(guide)?.[1];
  expect(fragment).toBeTruthy();
  await page.setContent(fragment!);
  const paragraph = page.locator('p');
  await expect(paragraph).toHaveCSS('direction', 'rtl');
  expect(await paragraph.textContent()).toBe('نتیجه DAT− و روند Hb ↓ ثبت شد.');
  const atoms = paragraph.locator('bdi');
  expect(await atoms.allTextContents()).toEqual(['DAT−', 'Hb ↓']);
  for (const atom of await atoms.all()) {
    await expect(atom).toHaveCSS('direction', 'ltr');
    await expect(atom).toHaveCSS('unicode-bidi', 'isolate');
    expect(await atom.evaluate(element => {
      const node = element.firstChild!;
      const range = document.createRange();
      range.setStart(node, 0);
      range.setEnd(node, 1);
      const left = range.getBoundingClientRect().left;
      range.setStart(node, element.textContent!.length - 1);
      range.setEnd(node, element.textContent!.length);
      return range.getBoundingClientRect().left > left;
    })).toBe(true);
  }
});

test('the probe rejects invisible messages and hidden text inside visible paragraphs', async ({ page }) => {
  const entry = fixtures.find(row => row.id === 'persian-leading-latin')!;
  const result = renderBidiHtml(entry.source, { inheritedDirection: 'ltr' });
  await page.setContent(`<main dir="ltr">${result.html}</main>`);
  const root = page.locator('main > p');
  for (const css of ['main { opacity:0 }', 'bdi { display:none }', 'bdi { visibility:hidden }',
    'bdi { opacity:0 }', 'bdi { font-size:0 }']) {
    const style = await page.addStyleTag({ content: css });
    expect(await root.evaluate(inspectMessage, entry), css).toContain('hidden');
    await style.evaluate(node => { node.parentNode?.removeChild(node); });
  }
  expect(await root.evaluate(inspectMessage, entry)).toEqual([]);
});
