import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import process from 'node:process';
import { chromium, firefox, webkit } from '@playwright/test';
import { build } from 'esbuild';
import type * as React from 'react';
import type * as ReactDOM from 'react-dom';
import type * as Client from 'react-dom/client';
import type * as Server from 'react-dom/server';
import type * as Components from '../packages/react/src/index.js';

type Runtime = Pick<typeof React, 'createElement' | 'useEffect'> &
  Pick<typeof ReactDOM, 'flushSync'> & Pick<typeof Client, 'createRoot' | 'hydrateRoot'> &
  Pick<typeof Components, 'StreamingBidiMessage'>;

const root = process.cwd();
const pnpmCli = process.env.npm_execpath;
assert(pnpmCli, 'Run via pnpm run react:ssr:check.');
const pnpm = (args: string[], cwd = root) =>
  execFileSync(process.execPath, [pnpmCli, ...args], { cwd, stdio: 'inherit' });

interface Fixture {
  id: string;
  text: string;
  mode: 'markdown' | 'custom';
  directions: string[];
}

const cases: Fixture[] = [
  { id: 'empty', text: '', mode: 'markdown', directions: [] },
  { id: 'ordinary-ltr', text: 'Ordinary English without newlines.', mode: 'markdown', directions: [] },
  { id: 'double-lf', text: 'Hello world\n\nسلام به همه', mode: 'markdown', directions: ['ltr', 'rtl'] },
  { id: 'decimal', text: 'مقدار ۱۲٫۵ است.', mode: 'markdown', directions: [] },
  { id: 'triple-lf', text: 'English first.\n\n\nسلام دنیا', mode: 'markdown', directions: ['ltr', 'rtl'] },
  {
    id: 'soft-crlf',
    text: 'English & <tag> &#13;\r\ncontinued here.\r\n\r\nReact یک کتابخانه است.',
    mode: 'markdown', directions: ['ltr', 'rtl']
  },
  {
    id: 'outer-blanks',
    text: '\r\n\r\nEnglish\r\n \t\r\n\r\n  سلام\r\n\r\n\t',
    mode: 'markdown', directions: ['ltr', 'rtl']
  },
  {
    id: 'lone-cr',
    text: 'English\rparagraph.|سلام React دنیا\r!', mode: 'custom', directions: ['ltr', 'rtl']
  }
];

const properties = ({ text, mode }: Fixture): Components.StreamingBidiMessageProps => ({
  text,
  completed: true,
  as: 'article',
  className: 'message',
  style: { textAlign: 'left', whiteSpace: 'pre-wrap', width: 360 },
  streamOptions: mode === 'custom' ? { paragraphSeparator: /\|/gu } : { paragraphBoundary: 'markdown' },
  preserveCarriageReturns: true
});

const temporary = await mkdtemp(resolve(tmpdir(), 'bidilens-react-ssr-'));
try {
  const packs = resolve(temporary, 'packs');
  await mkdir(packs);
  const archive = async (name: string): Promise<string> => {
    const before = new Set(await readdir(packs));
    pnpm(['--filter', name, 'pack', '--pack-destination', packs]);
    const added = (await readdir(packs)).find((item) => !before.has(item) && item.endsWith('.tgz'));
    assert(added, `Failed to pack ${name}.`);
    return `file:${resolve(packs, added).replaceAll('\\', '/')}`;
  };
  const coreArchive = await archive('@bidilens/core');
  const reactArchive = await archive('@bidilens/react');

  for (const version of ['18.3.1', '19.3.0']) {
    const consumer = resolve(temporary, version);
    await mkdir(consumer);
    await writeFile(resolve(consumer, 'package.json'), JSON.stringify({
      name: 'bidilens-react-ssr-consumer',
      private: true,
      dependencies: {
        '@bidilens/core': coreArchive,
        '@bidilens/react': reactArchive,
        react: version,
        'react-dom': version
      },
      pnpm: { overrides: { '@bidilens/core': coreArchive, '@bidilens/react': reactArchive } }
    }));
    pnpm(['install', '--ignore-scripts', '--no-frozen-lockfile'], consumer);

    const host = createRequire(resolve(consumer, 'package.json'));
    const installed = createRequire(host.resolve('@bidilens/react'));
    assert.equal(installed.resolve('react'), host.resolve('react'));
    assert.equal(installed.resolve('@bidilens/core'), host.resolve('@bidilens/core'));
    const { createElement } = host('react') as typeof React;
    const { renderToString } = host('react-dom/server') as typeof Server;
    const { StreamingBidiMessage } = await import(pathToFileURL(host.resolve('@bidilens/react')).href) as typeof Components;
    const rows = cases.map((fixture) => {
      const props = properties(fixture);
      const html = renderToString(createElement(StreamingBidiMessage, props));
      assert(!html.includes('\r'), `${version} ${fixture.id}: raw CR escaped incorrectly`);
      assert.equal((html.match(/data-bidilens-cr=/gu) ?? []).length, (fixture.text.match(/\r/gu) ?? []).length);
      const normal = renderToString(createElement(StreamingBidiMessage, { ...props, preserveCarriageReturns: false }));
      if (!fixture.text.includes('\r')) assert.equal(html, normal, `${fixture.id}: unnecessary markup`);
      else assert(normal.includes('\r') && !normal.includes('data-bidilens-cr'), 'Default rendering changed');
      return { ...fixture, html };
    });
    const importStatement = (name: string, exports: string) =>
      `export { ${exports} } from ${JSON.stringify(host.resolve(name))};`;
    const entry = [
      importStatement('react', 'createElement, useEffect'),
      importStatement('react-dom', 'flushSync'),
      importStatement('react-dom/client', 'createRoot, hydrateRoot'),
      importStatement('@bidilens/react', 'StreamingBidiMessage')
    ].join('\n');
    const { outputFiles } = await build({
      stdin: { contents: entry, resolveDir: consumer },
      absWorkingDir: consumer,
      bundle: true,
      write: false,
      platform: 'browser',
      format: 'iife',
      globalName: 'BidiLensReactTest',
      define: { 'process.env.NODE_ENV': '"development"' }
    });
    const bundle = outputFiles[0]!.text;

    for (const engine of [chromium, firefox, webkit]) {
      const browser = await engine.launch();
      try {
        const page = await browser.newPage();
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('console', (message) => {
          if (message.type() === 'error' || message.type() === 'warning') errors.push(message.text());
        });
        await page.route('https://bidilens-ssr.test/**', async (route) => {
          const pathname = new URL(route.request().url()).pathname;
          if (pathname === '/fixture.js') {
            await route.fulfill({ contentType: 'application/javascript', body: bundle });
            return;
          }
          if (pathname !== '/') {
            await route.fulfill({ status: pathname === '/favicon.ico' ? 204 : 404 });
            return;
          }
          await route.fulfill({
            contentType: 'text/html; charset=utf-8',
            headers: { 'Content-Security-Policy': "require-trusted-types-for 'script'; trusted-types 'none'" },
            body: '<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body>' +
              rows.map(({ id, html }) => `<div id="${id}">${html}</div>`).join('') +
              '<script src="/fixture.js"></script></body></html>'
          });
        });
        await page.goto('https://bidilens-ssr.test/');
        assert.equal(await page.evaluate(() => document.characterSet), 'UTF-8');
        for (const { id, text, mode, directions } of rows) {
          const checked = await page.evaluate(async ({ id, text, mode }) => {
            const runtime = (window as unknown as { BidiLensReactTest: Runtime }).BidiLensReactTest;
            const host = document.getElementById(id)!;
            const element = host.firstElementChild!;
            const markers = [...element.querySelectorAll('span[data-bidilens-cr]')];
            const markerNodes = markers.map((marker) => marker.firstChild);
            const parsed = element.textContent;
            const readDirections = () => [...element.querySelectorAll(':scope > span[data-bidilens-block]')]
              .filter((block) => block.textContent?.length).map((block) => block.getAttribute('dir'));
            const parsedDirections = readDirections();
            // Logical equality alone cannot distinguish 12.5 from a visible 5.12.
            const checkDecimal = () => {
              if (id !== 'decimal') return;
              const isolates = host.querySelectorAll('bdi');
              const atom = isolates[0];
              const node = atom?.firstChild;
              if (isolates.length !== 1 || atom?.dir !== 'ltr' || atom.textContent !== '۱۲٫۵'
                || !(node instanceof Text) || node.data !== atom.textContent) {
                throw new Error('Expected one intact Persian decimal in an LTR isolate');
              }
              const glyph = document.createRange();
              let previous = -Infinity;
              for (let i = 0; i < node.length; i += 1) {
                glyph.setStart(node, i);
                glyph.setEnd(node, i + 1);
                const rect = glyph.getBoundingClientRect();
                if (rect.width <= 0 || rect.left <= previous) throw new Error('Incorrect visible decimal order');
                previous = rect.left;
              }
            };
            checkDecimal();
            const props = (value: string, completed: boolean, preserveCarriageReturns = true): Components.StreamingBidiMessageProps => ({
              text: value,
              completed,
              as: 'article',
              className: 'message',
              style: { textAlign: 'left', whiteSpace: 'pre-wrap', width: 360 },
              streamOptions: mode === 'custom' ? { paragraphSeparator: /\|/gu } : { paragraphBoundary: 'markdown' },
              preserveCarriageReturns
            });
            const recovery: string[] = [];
            let committed!: () => void;
            const ready = new Promise<void>((resolveReady) => { committed = resolveReady; });
            function HydrationMarker({ text, completed }: { text: string; completed: boolean }) {
              runtime.useEffect(() => committed(), []);
              return runtime.createElement(runtime.StreamingBidiMessage, props(text, completed));
            }
            const root = runtime.hydrateRoot(host, runtime.createElement(HydrationMarker, { text, completed: true }), {
              onRecoverableError: (error) => recovery.push(String(error))
            });
            await Promise.race([
              ready,
              new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Hydration did not commit')), 8_000))
            ]);
            const hydrated = element.textContent;
            const hydratedDirections = readDirections();
            checkDecimal();
            const range = document.createRange();
            range.selectNodeContents(element);
            const logicalRange = range.toString();
            const preservedIdentity = host.firstElementChild === element &&
              markers.every((marker, index) => element.querySelectorAll('span[data-bidilens-cr]')[index] === marker &&
                marker.firstChild === markerNodes[index]);
            const childrenAreText = markers.every((marker) => marker.childNodes.length === 1 &&
              marker.firstChild?.nodeType === Node.TEXT_NODE && marker.textContent === '\r' &&
              getComputedStyle(marker).display === 'contents');
            const alignment = getComputedStyle(element).textAlign;
            const baseline = document.createElement('div');
            document.body.append(baseline);
            const client = runtime.createRoot(baseline);
            runtime.flushSync(() => client.render(runtime.createElement(runtime.StreamingBidiMessage, props(text, true, false))));
            const geometry = (block: Element): number[][] => {
              const outer = block.getBoundingClientRect();
              const coordinates = [[outer.width, outer.height]];
              const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
              for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                let offset = 0;
                for (const character of (node as Text).data) {
                  if (!/\s/u.test(character)) {
                    range.setStart(node, offset);
                    range.setEnd(node, offset + character.length);
                    const rect = range.getBoundingClientRect();
                    coordinates.push([rect.x - outer.x, rect.y - outer.y, rect.width]);
                  }
                  offset += character.length;
                }
              }
              return coordinates;
            };
            const before = geometry(baseline.firstElementChild!);
            const after = geometry(element);
            const sameGeometry = before.length === after.length && before.every((record, index) =>
              record.every((coordinate, axis) => Math.abs(coordinate - after[index]![axis]!) < 1));
            client.unmount();
            baseline.remove();
            let incorrectPrefix: number | null = null;
            const render = (text: string, completed: boolean) =>
              runtime.flushSync(() => root.render(runtime.createElement(HydrationMarker, { text, completed })));
            render('', false);
            for (let i = 1; i <= text.length; i += 1) {
              const prefix = text.slice(0, i);
              render(prefix, false);
              if (host.textContent !== prefix) { incorrectPrefix = i; break; }
            }
            render(text, true);
            const completed = host.textContent;
            checkDecimal();
            const completedDirections = readDirections();
            const tags = host.querySelectorAll('tag').length;
            root.unmount();
            return {
              parsed, hydrated, completed, completedDirections, parsedDirections, hydratedDirections, logicalRange,
              preservedIdentity, childrenAreText, incorrectPrefix, alignment, sameGeometry, recovery, tags
            };
          }, { id, text, mode });
          assert.deepEqual(checked, {
            parsed: text, hydrated: text, completed: text, completedDirections: directions, parsedDirections: directions,
            hydratedDirections: directions, logicalRange: text, preservedIdentity: true,
            childrenAreText: true, incorrectPrefix: null, alignment: 'left', sameGeometry: true, recovery: [], tags: 0
          }, `React ${version} / ${engine.name()} / ${id}`);
        }
        assert.deepEqual(errors, [], `React ${version} / ${engine.name()} runtime warnings`);
        console.log(`React ${version} / ${engine.name()} ${browser.version()}: ${rows.length} SSR and hydration cases passed.`);
      } finally {
        await browser.close();
      }
    }
  }
} finally {
  await rm(temporary, { recursive: true, force: true });
}
