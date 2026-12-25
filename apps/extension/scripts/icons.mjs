// Draws the PNG icons from icons/icon.svg. Run it after changing that file.
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const directory = new URL('../icons/', import.meta.url);
const svg = await readFile(new URL('icon.svg', directory), 'utf8');
const browser = await chromium.launch();
try {
  for (const size of [16, 32, 48, 128]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
    await page.screenshot({ path: new URL(`icon-${size}.png`, directory).pathname.replace(/^\/(\w:)/, '$1'), omitBackground: true });
    await page.close();
  }
} finally {
  await browser.close();
}
