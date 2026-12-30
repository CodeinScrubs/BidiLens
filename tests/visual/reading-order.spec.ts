import { test, expect } from '@playwright/test';
import { renderBidiHtml } from '../../packages/html/src/index.js';

/** Returns the visible characters of a source substring from left to right. */
function readLeftToRight(element: Element, target: string): string {
  const source = element.textContent ?? '';
  const start = source.indexOf(target);
  const glyphs: Array<{ left: number; character: string }> = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let cursor = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    for (let offset = 0; offset < text.length; offset += 1, cursor += 1) {
      if (cursor < start || cursor >= start + target.length) continue;
      const range = document.createRange();
      range.setStart(text, offset);
      range.setEnd(text, offset + 1);
      glyphs.push({ left: range.getBoundingClientRect().left, character: text.data[offset]! });
    }
  }
  return glyphs.sort((first, second) => first.left - second.left).map((glyph) => glyph.character).join('');
}

// Isolating each side of a separator separately reversed these values, although
// the browser alone displays them correctly.
for (const [source, value] of [
  ['جلسه ساعت ۱۰:۳۰ است', '۱۰:۳۰'],
  ['تاریخ امروز ۱۴۰۵/۰۱/۰۲ است', '۱۴۰۵/۰۱/۰۲'],
  ['مقدار ۱۲٫۵ است.', '۱۲٫۵'],
  ['השעה עכשיו 12:30 בדיוק', '12:30'],
  ['وقت ابھی ۱۲:۳۰ ہے', '۱۲:۳۰'],
  ['التاريخ هو ٢٠٢٦/١٢/٢٢ اليوم', '٢٠٢٦/١٢/٢٢'],
  ['نسبت تصویر 16:9 است', '16:9'],
  ['مقیاس نقشه 1:100 است', '1:100'],
  ['او گفت hello, world و رفت و دوباره آمد', 'hello, world']
] as const) {
  test(`keeps ${value} in left-to-right order inside an RTL block`, async ({ page }) => {
    await page.setContent(renderBidiHtml(source).html);
    const block = page.locator('[data-bidilens-block]');
    await expect(block).toHaveAttribute('dir', 'rtl');
    await expect(block).toHaveText(source);
    expect(await block.evaluate(readLeftToRight, value)).toBe(value);
    expect(await block.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      return selection.toString();
    })).toBe(source);
  });
}

test('keeps an RTL phrase that contains a time in reading order inside an LTR block', async ({ page }) => {
  await page.setContent(renderBidiHtml('Hello, the invitation says שלום 10:30 עולם today').html);
  const block = page.locator('[data-bidilens-block]');
  await expect(block).toHaveAttribute('dir', 'ltr');
  // Read from the right: שלום, then the time, then עולם.
  expect(await block.evaluate(readLeftToRight, 'שלום 10:30 עולם')).toBe('םלוע 10:30 םולש');
});
