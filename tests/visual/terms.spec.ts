import { expect, test } from '@playwright/test';
import { planInlineIsolation } from '../../packages/core/src/index.js';

// A term reads left to right even inside a Persian sentence. Isolating only
// its letters displayed `5mg` as `mg5`, which is worse than no isolation.
const TERMS = [
  '5mg', '3.5mg', '1,000mg', '5x6', '3D', '37.5°C', '37.5 °C', '90°', '±5%', '~50%', '18+', 'DAT+', 'C++', 'C#', '.NET', '@user', '#1',
  '--flag', 'p<0.05', 'p < 0.05', 'n = 30', '1.5 ± 0.2', '10^9/L', '5-HT', '2,3-BPG', '3.5-inch', '5′-UTR', 'ATP→ADP', 'ATP → ADP', 'glucose → ATP → ADP', 'A -> B', 'sepsis / meningitis / OPSI', 'Hb↓', '↑ATP', 'BPG↑ → O₂', 'cm²', 'CO₂',
  'S&P 500', 'AT&T', 'f(x)', 'foo()', 'array[i]', 'f(x) = 2x + 1', 'Vitamin D (cholecalciferol)', 'GPT-4 (Turbo)', 'HbA1c (6.5%)',
  '3 - 4 = -1', '3 \u2212 4 = -1', '5 - 10 mg', '16 - 32', '5 : 1', 'x - 1', '< 5 MB', '\u00b1 5', '\u2248 38 ms', '(021) 1234567', '[::1]:8080', 'API()',
  'example.com/path?x=1&y=2', 'cd ~/app && npm test',
  'Smith et al. (2020)', '(API) gateway', 'the "API"', 'use (API v1.2)', 'a (b (c))'
];
const escape = (value: string): string => value.replace(/&/gu, '&amp;').replace(/</gu, '&lt;');

test('a term keeps its visible order inside an RTL sentence', async ({ page }) => {
  const before = 'مقدار ';
  const rows = TERMS.map((term) => {
    const text = `${before}${term} در خون است`;
    let html = '';
    let cursor = 0;
    for (const isolate of planInlineIsolation(text, 'rtl')) {
      html += `${escape(text.slice(cursor, isolate.start))}<bdi dir="${isolate.direction}">${escape(isolate.text)}</bdi>`;
      cursor = isolate.end;
    }
    return `<p dir="rtl">${html}${escape(text.slice(cursor))}</p>`;
  });
  await page.setContent(`<style>p { font: 20px Arial, sans-serif; white-space: nowrap }</style>${rows.join('')}`);
  // Read every glyph's painted position, then spell the term from left to right.
  const visible = await page.locator('p').evaluateAll((paragraphs, { start, lengths }) => paragraphs.map((paragraph, row) => {
    const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
    const glyphs: Array<{ left: number; character: string }> = [];
    let offset = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      for (let index = 0; index < node.data.length; index += 1) {
        const position = offset + index;
        if (position < start || position >= start + lengths[row]!) continue;
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + 1);
        glyphs.push({ left: range.getBoundingClientRect().left, character: node.data[index]! });
      }
      offset += node.data.length;
    }
    return glyphs.sort((left, right) => left.left - right.left).map((glyph) => glyph.character).join('');
  }), { start: before.length, lengths: TERMS.map((term) => term.length) });
  expect(visible).toEqual(TERMS);
});

test('an emoji follows the RTL sentence, not the English word before it', async ({ page }) => {
  for (const emoji of ['✅', '❤️', '⚠️']) {
    const text = `این hello ${emoji} است`;
    const [word] = planInlineIsolation(text, 'rtl');
    await page.setContent(`<p dir="rtl" style="font: 20px Arial, sans-serif">${text.slice(0, word!.start)}<bdi dir="ltr">${word!.text}</bdi><span>${text.slice(word!.end).replace(emoji, `<i>${emoji}</i>`)}</span></p>`);
    const english = await page.locator('bdi').boundingBox();
    const symbol = await page.locator('i').boundingBox();
    expect(symbol!.x, emoji).toBeLessThan(english!.x);
  }
});
