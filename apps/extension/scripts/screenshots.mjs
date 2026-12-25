// Takes the store pictures from the built extension and `store/example.html`:
//   pnpm run build && pnpm run screenshots
import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const built = join(root, 'dist/chrome');
/** The extension's scripts expect the storage of a browser extension. */
const storage = `globalThis.chrome = { storage: {
  local: { get: async (defaults) => defaults, set: async () => {} },
  onChanged: { addListener() {} }
} };`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 580, height: 620 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(join(root, 'store/example.html')).href);
  const before = await page.screenshot({ type: 'png' });
  await page.addStyleTag({ path: join(built, 'page.css') });
  await page.evaluate(storage);
  await page.addScriptTag({ path: join(built, 'content.js') });
  await page.locator('table[dir="rtl"]').waitFor();
  const after = await page.screenshot({ type: 'png' });

  const popup = await browser.newPage({ viewport: { width: 304, height: 240 }, deviceScaleFactor: 2 });
  await popup.addInitScript(storage);
  // Module scripts do not load from `file:`, so the folder is served from memory.
  await popup.route('https://extension.test/**', async (route) => {
    await route.fulfill({ path: join(built, new URL(route.request().url()).pathname) });
  });
  await popup.goto('https://extension.test/popup.html');
  await popup.locator('input:checked').first().waitFor();
  const settings = await popup.locator('body').screenshot({ type: 'png' });

  const sheet = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const picture = (image, width) => `<img width="${width}" src="data:image/png;base64,${image.toString('base64')}" alt="">`;
  const compose = async (name, title, body) => {
    await sheet.setContent(`<!doctype html><style>
      body { background: #eaf0fb; color: #14213d; display: grid; font: 20px/1.4 Arial, sans-serif; gap: 22px;
        grid-template-rows: auto 1fr; height: 800px; box-sizing: border-box; margin: 0; padding: 34px 40px; }
      h1 { font-size: 32px; margin: 0; text-align: center; }
      section { display: flex; gap: 30px; justify-content: center; align-items: center; }
      figure { margin: 0; } figcaption { font-weight: bold; margin-bottom: 10px; text-align: center; }
      img { border-radius: 12px; box-shadow: 0 3px 16px #14213d33; display: block; }
    </style><h1>${title}</h1><section>${body}</section>`);
    await sheet.locator('img').first().evaluate((image) => image.decode());
    await writeFile(join(root, 'store', name), await sheet.screenshot({ type: 'png' }));
  };
  await compose('screenshot-1.png', 'Persian, Arabic, Hebrew and Urdu answers, the right way round',
    `<figure><figcaption>Without BidiLens</figcaption>${picture(before, 580)}</figure>
     <figure><figcaption>With BidiLens</figcaption>${picture(after, 580)}</figure>`);
  await compose('screenshot-2.png', 'Two switches, and nothing to set up', picture(settings, 456));
} finally {
  await browser.close();
}
console.log('Wrote store/screenshot-1.png and store/screenshot-2.png');
