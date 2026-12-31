import { expect, test, type Page } from '@playwright/test';
import { build } from 'esbuild';
import { readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const URL_WITH_RESULTS = 'https://www.google.com/search?q=placenta+accreta';
let script = '';
let style = '';
let fixture = '';

interface TestWindow {
  bidilens: { start(options: { text: boolean; field: boolean }): void; stop(): void };
}

test.beforeAll(async () => {
  const bundle = await build({
    stdin: {
      contents: `import { createPageFixer } from './apps/extension/src/page.ts';
        globalThis.bidilens = createPageFixer(document);`,
      resolveDir: process.cwd()
    },
    alias: { '@bidilens/core': './packages/core/src/index.ts' },
    bundle: true, format: 'iife', write: false
  });
  script = bundle.outputFiles[0]!.text;
  style = await readFile('apps/extension/src/page.css', 'utf8');
  fixture = await readFile('tests/visual/fixtures/google-results.html', 'utf8');
});

/** Answers a Google address with the fixture and blocks everything else. */
async function serve(page: Page, html = fixture): Promise<void> {
  await page.route('**/*', (route) => route.request().url().startsWith('https://www.google.com/search')
    ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
    : route.abort());
}

async function open(page: Page, html = fixture): Promise<void> {
  await serve(page, html);
  await page.goto(URL_WITH_RESULTS);
  await page.addStyleTag({ content: style });
  await page.addScriptTag({ content: script });
}

const start = (page: Page): Promise<void> => page.evaluate(async () => {
  (window as unknown as TestWindow).bidilens.start({ text: true, field: true });
  for (let frame = 0; frame < 4; frame += 1) await new Promise((done) => requestAnimationFrame(done));
});

const direction = (page: Page, selector: string): Promise<string> =>
  page.locator(selector).evaluate((element) => getComputedStyle(element).direction);

/** The painted box of the first occurrence of `text` in an element. */
const boxOf = (page: Page, selector: string, text: string): Promise<{ left: number; right: number; top: number }> =>
  page.locator(selector).evaluate((element, wanted) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      const index = node.data.indexOf(wanted);
      if (index < 0) continue;
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + wanted.length);
      const { left, right, top } = range.getBoundingClientRect();
      return { left, right, top };
    }
    throw new Error(`No text ${wanted}`);
  }, text);

const box = (page: Page, selector: string): Promise<{ left: number; right: number }> =>
  page.locator(selector).evaluate((element) => {
    const { left, right } = element.getBoundingClientRect();
    return { left, right };
  });

/** The position of everything that must not move, and its markup where nothing is Persian. */
const places = (page: Page): Promise<unknown[]> => page.evaluate(() => [
  ...['english', 'missing', 'title', 'address', 'language'].map((id) => document.getElementById(id)!.outerHTML),
  ...[...document.querySelectorAll('#english, #missing, #title, #address, #tabs, #tabs li')].map((element) => {
    const { left, right, top } = element.getBoundingClientRect();
    return [element.textContent, left, right, top];
  })
]);

test.describe('text on a Google result page', () => {
  test('a Persian answer reads from right to left', async ({ page }) => {
    await open(page);
    await start(page);

    for (const selector of ['#paragraph', '#heading', '#list', '#item', '#table']) {
      expect(await direction(page, selector), selector).toBe('rtl');
    }
    // The text starts at the right edge and the full stop ends the last line.
    const paragraph = await box(page, '#paragraph');
    expect(paragraph.right - (await boxOf(page, '#paragraph', 'جفت آکرتا')).right).toBeLessThan(2);
    expect((await boxOf(page, '#item', 'عضله')).left).toBeGreaterThan((await boxOf(page, '#item', '.')).left);
    // The number comes first, and the brackets enclose the question.
    const number = await boxOf(page, '#heading', '۱');
    const opening = await boxOf(page, '#heading', '(');
    const closing = await boxOf(page, '#heading', ')');
    const term = await boxOf(page, '#heading', 'FTT');
    expect(number.left).toBeGreaterThan(opening.left);
    expect(opening.left).toBeGreaterThan(term.right - 1);
    expect(term.left).toBeGreaterThan(closing.left);
    // Bullets are on the right, and the first column is the right one.
    expect((await box(page, '#list')).right - (await box(page, '#item')).right).toBe(18);
    expect((await box(page, '#first-column')).left).toBeGreaterThan((await box(page, '#second-column')).left);
    expect((await box(page, '#first-column')).right - (await boxOf(page, '#first-column', 'دسته')).right).toBeLessThan(3);
  });

  test('English text and Google\'s own controls keep their place', async ({ page }) => {
    await open(page);
    const before = await places(page);
    await start(page);
    const after = await places(page);
    expect(after).toEqual(before);
    expect(await direction(page, 'html')).toBe('ltr');
    expect(await direction(page, 'main')).toBe('ltr');

    // A menu item that mixes both scripts would read in the wrong order.
    expect(await direction(page, '#mixed-menu-item div')).toBe('rtl');

    // English inside a Persian list or table is still English.
    expect(await direction(page, '#english-item')).toBe('ltr');
    expect(await direction(page, '#english-cell')).toBe('ltr');
    expect(await direction(page, '#source')).toBe('ltr');
    expect((await boxOf(page, '#english-cell', '.')).left).toBeGreaterThan((await boxOf(page, '#english-cell', 'GERD')).left);
    // Its bullet has room inside the column.
    expect((await box(page, '#english-item')).left - (await box(page, '#list')).left).toBe(18);
    expect((await boxOf(page, '#english-item', 'See')).left - (await box(page, '#english-item')).left).toBeLessThan(6);
    // The source button follows the end of the sentence.
    expect((await box(page, '#chip')).right).toBeLessThanOrEqual((await boxOf(page, '#paragraph', '.')).left + 1);
  });

  test('dates and doses stay in one piece', async ({ page }) => {
    await open(page);
    await start(page);
    for (const [selector, first, second, third] of [
      ['#snippet', '8', 'Oct', '2023'], ['#card', '31', 'Oct', '2026'], ['#dose', '50', 'mg', 'kg']
    ] as const) {
      const [a, b, c] = [await boxOf(page, selector, first), await boxOf(page, selector, second), await boxOf(page, selector, third)];
      expect(a.right, selector).toBeLessThanOrEqual(b.left);
      expect(b.right, selector).toBeLessThanOrEqual(c.left);
    }
    // The date opens the snippet and the link closes it.
    expect((await box(page, '#snippet')).right - (await boxOf(page, '#snippet', '2023')).right).toBeLessThan(2);
    expect((await boxOf(page, '#snippet', 'Read more')).right).toBeLessThan((await boxOf(page, '#snippet', 'دارد')).left);
  });

  test('no text or element is changed, and stopping restores the page', async ({ page }) => {
    await open(page);
    const result = await page.evaluate(async () => {
      const fixer = (window as unknown as TestWindow).bidilens;
      const nodes = (): Node[] => {
        const found: Node[] = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ALL);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) found.push(node);
        return found;
      };
      const html = document.body.innerHTML;
      const before = nodes();
      const texts = before.map((node) => node.nodeValue);
      fixer.start({ text: true, field: true });
      for (let frame = 0; frame < 4; frame += 1) await new Promise((done) => requestAnimationFrame(done));
      const during = nodes();
      const changed = document.querySelectorAll('[data-bidilens-dir]').length;
      const sameNodes = during.length === before.length && during.every((node, index) => node === before[index]);
      const sameText = during.every((node, index) => node.nodeValue === texts[index]);
      fixer.stop();
      return { changed, sameNodes, sameText, restored: document.body.innerHTML === html };
    });
    expect(result.changed).toBeGreaterThan(10);
    expect(result).toMatchObject({ sameNodes: true, sameText: true, restored: true });
  });

  test('an answer that arrives word by word is right-to-left in every frame', async ({ page }) => {
    await open(page);
    await start(page);
    const wrong = await page.evaluate(async () => {
      const answer = document.querySelector('.answer')!;
      const paragraph = document.createElement('div');
      const text = document.createTextNode('');
      paragraph.append(text);
      const list = document.createElement('ul');
      answer.append(paragraph, list);
      const frames: string[] = [];
      const look = async (element: Element, expected: string): Promise<void> => {
        await new Promise((done) => requestAnimationFrame(done));
        // Runs after the callbacks of this frame and before the next one.
        await new Promise((done) => setTimeout(done));
        const actual = getComputedStyle(element).direction;
        if (actual !== expected) frames.push(`${element.textContent}: ${actual}`);
      };
      for (const word of 'داروی Ceftriaxone sodium injection برای درمان sepsis استفاده می‌شود.'.split(' ')) {
        text.data += `${word} `;
        await look(paragraph, 'rtl');
      }
      for (const line of ['دوز اول در بیمارستان تزریق می‌شود.', 'پاسخ به درمان بررسی می‌شود.']) {
        const item = document.createElement('li');
        list.append(item);
        item.append(line);
        await look(item, 'rtl');
        await look(list, 'rtl');
      }
      // An English sentence that starts with a Persian word is still English.
      const english = document.createElement('div');
      answer.append(english);
      for (const word of 'سلام means hello in the Persian language'.split(' ')) {
        english.append(`${word} `);
        await new Promise((done) => requestAnimationFrame(done));
      }
      await new Promise((done) => setTimeout(done, 800));
      await look(english, 'ltr');
      // The page reuses the element for an English sentence.
      text.data = 'This sentence is in English.';
      await look(paragraph, 'ltr');
      if (paragraph.attributes.length > 0) frames.push(paragraph.outerHTML);
      return frames;
    });
    expect(wrong).toEqual([]);
  });

  test('the search box follows what is typed', async ({ page }) => {
    await open(page);
    await start(page);
    const field = page.locator('textarea');
    expect(await direction(page, 'textarea')).toBe('rtl');
    // Google fades the right end, where this query starts.
    await expect(field).toHaveCSS('mask-image', 'none');
    for (const [value, expected] of [
      ['placenta accreta', 'ltr'], ['خرید iphone 17 pro max', 'rtl'], ['best restaurants in تهران', 'ltr'],
      ['2026', 'ltr'], ['machine learning چیه؟', 'rtl'], ['', 'ltr']
    ] as const) {
      await field.fill(value);
      expect(await direction(page, 'textarea'), value).toBe(expected);
    }
    await expect(field).toHaveCSS('mask-image', /gradient/u);
    await field.fill('سلام');
    await page.evaluate(() => { (window as unknown as TestWindow).bidilens.start({ text: true, field: false }); });
    expect(await direction(page, 'textarea')).toBe('ltr');
  });

  const FIELDS = `<!doctype html><html lang="en"><meta charset="utf-8"><body>
    <textarea name="q" maxlength="30000">سلام دنیا</textarea>
    <textarea id="ask" maxlength="30000" placeholder="Ask anything">سلام دنیا</textarea>
    <textarea id="feedback" role="textbox" maxlength="1500">سلام دنیا</textarea>
    <form><input id="hidden" type="hidden" name="q" value="سلام"><input id="date" type="text" value="سلام"><input id="plain" value="سلام"></form><div id="editor" contenteditable>سلام دنیا</div>`;

  test('only the search box and the AI question box are changed', async ({ page }) => {
    await open(page, FIELDS);
    const others = (): Promise<string[]> => page.locator('#feedback, #hidden, #date, #plain, #editor')
      .evaluateAll((elements) => elements.map((element) => element.outerHTML));
    const before = await others();
    await start(page);
    expect(await direction(page, 'textarea[name="q"]')).toBe('rtl');
    expect(await direction(page, '#ask')).toBe('rtl');
    await page.locator('#feedback').pressSequentially('سلام');
    expect(await others()).toEqual(before);
  });

  test('a field inside a turned block is left to its own switch', async ({ page }) => {
    await open(page, `<!doctype html><meta charset="utf-8"><body><div id="block">این یک متن فارسی است
      <textarea name="q">placenta accreta</textarea><textarea id="note">hello</textarea></div>`);
    const fields = (): Promise<string[]> => page.locator('textarea').evaluateAll((elements) => elements.map((element) => element.outerHTML));
    const before = await fields();
    await page.evaluate(async () => {
      (window as unknown as TestWindow).bidilens.start({ text: true, field: false });
      for (let frame = 0; frame < 4; frame += 1) await new Promise((done) => requestAnimationFrame(done));
    });
    expect(await direction(page, '#block')).toBe('rtl');
    expect(await fields()).toEqual(before);
    await start(page);
    expect(await direction(page, '[name="q"]')).toBe('ltr');
    expect((await fields())[1]).toBe(before[1]);
  });

  test('a field is not touched while an input method is composing', async ({ page }) => {
    await open(page, FIELDS.replace('سلام دنیا</textarea>', '</textarea>'));
    await start(page);
    const seen = await page.evaluate(async () => {
      const field = document.querySelector<HTMLTextAreaElement>('[name="q"]')!;
      const frames = async (): Promise<string | null> => {
        for (let frame = 0; frame < 3; frame += 1) await new Promise((done) => requestAnimationFrame(done));
        return field.getAttribute('dir');
      };
      field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      field.value = 'سلام';
      field.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
      document.body.append(Object.assign(document.createElement('p'), { textContent: 'نتیجه تازه' }));
      const during = await frames();
      field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
      return [during, await frames()];
    });
    expect(seen).toEqual([null, 'rtl']);
  });

  test('removed text and removed elements leave nothing behind', async ({ page }) => {
    await open(page, `<!doctype html><meta charset="utf-8"><body>
      <div id="line"><span>Some longer English words here</span> سلام</div><p id="kept">این یک متن فارسی است</p><textarea name="q">سلام</textarea>`);
    await start(page);
    expect(await direction(page, '#line')).toBe('ltr');
    const result = await page.evaluate(async () => {
      const frames = async (): Promise<void> => { for (let frame = 0; frame < 4; frame += 1) await new Promise((done) => requestAnimationFrame(done)); };
      const line = document.getElementById('line')!;
      line.querySelector('span')!.remove();
      await frames();
      const turned = getComputedStyle(line).direction;
      const kept = document.getElementById('kept')!;
      const field = document.querySelector('textarea')!;
      kept.remove();
      field.remove();
      await frames();
      document.body.append(kept, field);
      await frames();
      const again = [kept.dir, field.dir];
      // Removed in the same task as stop().
      kept.remove();
      field.remove();
      (window as unknown as TestWindow).bidilens.stop();
      document.body.append(kept, field);
      return { turned, again, left: [kept.outerHTML, field.outerHTML, line.outerHTML].join('').includes('dir') };
    });
    expect(result).toEqual({ turned: 'rtl', again: ['rtl', 'rtl'], left: false });
  });

  test('a Persian cell with a longer English note follows its table', async ({ page }) => {
    // AI Mode gives a Persian answer its direction itself; an AI Overview does not.
    for (const dir of ['rtl', 'ltr']) {
      await open(page, `<!doctype html><html lang="en"><meta charset="utf-8"><body><div dir="${dir}"><table id="table">
        <tr><th>ویژگی</th><th>مقدار این بخش</th></tr>
        <tr><td id="note">حجم باندل (Minified + Gzipped)</td><td>حدود ۴۴ تا ۴۶ کیلوبایت است</td></tr>
        <tr><td id="english">Tree shaking is supported.</td><td>این بخش پشتیبانی می‌شود</td></tr></table></div>`);
      await start(page);
      expect(await direction(page, '#table'), dir).toBe('rtl');
      expect(await direction(page, '#note'), dir).toBe('rtl');
      expect(await direction(page, '#english'), dir).toBe('ltr');
    }
  });

  test('a list of words with an English explanation stays English', async ({ page }) => {
    await open(page, `<!doctype html><html lang="en"><meta charset="utf-8"><body><ul id="words" style="width:500px">
      <li>سلام means hello in the Persian language</li><li>کتاب means book in the Persian language</li></ul>`);
    await start(page);
    expect(await page.locator('[data-bidilens-dir]').count()).toBe(0);
  });

  test('a one-line Persian title in a button keeps its place and its word order', async ({ page }) => {
    await open(page, `<!doctype html><html lang="en"><meta charset="utf-8"><style>
      button { display: flex; width: 240px; text-align: left; font: 14px Arial } button div { flex: 1; overflow: hidden }</style><body>
      <button><div id="english">Heart murmur</div></button><button><div id="persian">تفاوت React و Vue چیست</div></button>
      <button><div id="long">این یک عنوان بسیار طولانی فارسی درباره React است که در یک خط جا نمی‌شود</div></button>`);
    await start(page);
    const left = (await boxOf(page, '#english', 'Heart')).left;
    expect(await direction(page, '#persian')).toBe('rtl');
    expect(Math.abs((await boxOf(page, '#persian', 'چیست')).left - left)).toBeLessThan(2);
    expect((await boxOf(page, '#persian', 'تفاوت')).left).toBeGreaterThan((await boxOf(page, '#persian', 'React')).left);
    // A longer text is a paragraph and starts on the right.
    expect((await box(page, '#long')).right - (await boxOf(page, '#long', 'این')).right).toBeLessThan(2);
    await page.evaluate(() => { (window as unknown as TestWindow).bidilens.stop(); });
    expect(await page.locator('#persian').evaluate((element) => element.attributes.length)).toBe(1);
  });

  test('English on a right-to-left Google page is fixed only where it looks wrong', async ({ page }) => {
    await open(page, `<!doctype html><html dir="rtl" lang="fa"><meta charset="utf-8"><body style="width:400px">
      <div id="name">Wikipedia</div>
      <div id="answer">Placenta accreta is a serious pregnancy condition. It needs care in a specialist centre.</div>
      <div id="persian">این یک جمله فارسی است.</div>`);
    await start(page);
    expect(await direction(page, '#name')).toBe('rtl');
    expect(await direction(page, '#answer')).toBe('ltr');
    expect(await direction(page, '#persian')).toBe('rtl');
    expect(await page.locator('[data-bidilens-dir]').count()).toBe(1);
  });
});

test.describe('the built extension', () => {
  // `pnpm run build:visual-fixtures` builds it.
  test.skip(({ browserName }) => browserName !== 'chromium', 'Playwright can load an extension only in Chromium');

  test('asks only for storage and for Google Search pages', async () => {
    for (const browser of ['chrome', 'firefox']) {
      const folder = resolve('apps/extension/dist', browser);
      const manifest = JSON.parse(await readFile(join(folder, 'manifest.json'), 'utf8'));
      expect(manifest.manifest_version).toBe(3);
      expect(manifest.permissions).toEqual(['storage']);
      expect(manifest.host_permissions).toBeUndefined();
      expect(manifest.name.length).toBeLessThanOrEqual(75);
      expect(manifest.description.length).toBeLessThanOrEqual(132);
      const [{ matches, js, css }] = manifest.content_scripts;
      expect(manifest.content_scripts).toHaveLength(1);
      expect(matches).toContain('https://www.google.com/search*');
      for (const match of matches) expect(match).toMatch(/^https:\/\/www\.google\.[a-z.]{2,6}\/(?:\?\*|webhp\*|search\*)?$/u);
      for (const file of [...js, ...css, manifest.action.default_popup, ...Object.values<string>(manifest.icons)]) {
        expect((await stat(join(folder, file))).size, file).toBeGreaterThan(0);
      }
      // Nothing is fetched, evaluated or sent.
      for (const file of ['content.js', 'popup.js']) {
        expect(await readFile(join(folder, file), 'utf8')).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|\beval\(|new Function|innerHTML/u);
      }
    }
  });

  test.use({
    context: async ({ playwright }, use) => {
      const extension = resolve('apps/extension/dist/chrome');
      // Playwright owns this temporary profile. Fixture teardown runs separately
      // from the assertions and waits for Chromium to release its cache files.
      const context = await playwright.chromium.launchPersistentContext('', {
        channel: 'chromium',
        args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`]
      });
      try {
        await use(context);
      } finally {
        await context.close();
      }
    }
  });

  test('fixes a page when loaded, and its switch turns it off and on', async ({ context }) => {
    const page = await context.newPage();
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    await serve(page);
    // The content script runs in a context that carries the extension's address.
    const session = await context.newCDPSession(page);
    let origin = '';
    session.on('Runtime.executionContextCreated', ({ context: { origin: found } }) => {
      if (found.startsWith('chrome-extension://')) origin = found;
    });
    await session.send('Runtime.enable');
    // The first page can open before the browser has registered the extension.
    await expect(async () => {
      await page.goto(URL_WITH_RESULTS);
      await expect(page.locator('#paragraph')).toHaveCSS('direction', 'rtl', { timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    await expect(page.locator('textarea')).toHaveCSS('direction', 'rtl');
    await expect(page.locator('#english')).toHaveCSS('direction', 'ltr');

    const popup = await context.newPage();
    popup.on('pageerror', (error) => errors.push(error));
    await popup.goto(`${origin}/popup.html`);
    const main = popup.getByRole('switch', { name: 'Fix text on Google Search' });
    const searchBox = popup.getByRole('switch', { name: 'Fix the search box while I type' });
    await expect(main).toBeChecked();
    await searchBox.uncheck();
    await expect(page.locator('textarea')).toHaveCSS('direction', 'ltr');
    await expect(page.locator('#paragraph')).toHaveCSS('direction', 'rtl');
    await main.uncheck();
    await expect(searchBox).toBeDisabled();
    await expect(page.locator('#paragraph')).toHaveCSS('direction', 'ltr');
    await expect(page.locator('[data-bidilens-dir]')).toHaveCount(0);
    // The choice stays after the popup and the page are opened again.
    await popup.reload();
    await expect(main).not.toBeChecked();
    await page.reload();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-bidilens-dir]')).toHaveCount(0);
    await main.check();
    await expect(page.locator('#paragraph')).toHaveCSS('direction', 'rtl');
    expect(errors).toEqual([]);
  });
});
