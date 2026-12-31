// Compares direction detection with other npm libraries on README files that
// BidiLens did not write. A Persian README holds right-to-left paragraphs
// whatever a library says, so its file name supplies the label.
//
// Usage, with an authenticated `gh` and a separate folder for the libraries:
//   npm install --ignore-scripts --prefix <folder> direction@2.0.1 \
//     @rtl-resolver/core@0.2.0 react-rtl-utils@1.0.1 bidi-js@1.1.0 react react-dom
//   pnpm exec tsx scripts/compare-direction-libraries.ts <folder>
// Append --examples for the small authored set and real browser baselines.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { detectDirection } from '../packages/core/src/index.js';

type Detector = (text: string) => string;
interface Sources { mislabelledLines: string[]; files: Array<[language: string, path: string]> }
interface Line { language: string; text: string }

const folder = resolve(process.argv[2] ?? '');
if (!process.argv[2]) throw new Error('Pass the folder that holds the libraries to compare.');
const sources = JSON.parse(await readFile('corpus/readme-sources.json', 'utf8')) as Sources;

function download(path: string): Promise<string> {
  return new Promise((done) => {
    execFile('gh', ['api', path, '-H', 'Accept: application/vnd.github.raw+json'],
      { maxBuffer: 30_000_000, timeout: 20_000 }, (error, output) => { done(error ? '' : output); });
  });
}

async function readmes(): Promise<Line[]> {
  // Each path names an exact commit, so a stored text can never be out of date.
  const cache = resolve(folder, 'readmes-by-path.json');
  const texts = JSON.parse(await readFile(cache, 'utf8').catch(() => '{}')) as Record<string, string>;
  if (new Set(sources.files.map(([, path]) => path)).size !== sources.files.length) throw new Error('A file is listed twice.');
  const queue = sources.files.filter(([, path]) => !texts[path]).values();
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (const [, path] of queue) texts[path] = await download(path);
  }));
  await writeFile(cache, JSON.stringify(texts));
  const missing = sources.files.filter(([, path]) => !texts[path]).length;
  if (missing > 0) throw new Error(`${missing} of ${sources.files.length} files could not be downloaded. Run again.`);
  return sources.files.map(([language, path]) => ({ language, text: texts[path]! }));
}

const count = (text: string, pattern: RegExp): number => text.match(pattern)?.length ?? 0;

/** Removing one tag can join the two halves of another, so this repeats. */
function withoutTags(text: string): string {
  let result = text;
  for (let before = ''; before !== result;) {
    before = result;
    result = result.replace(/<[^>]*>/gu, '');
  }
  return result;
}

/** Prose lines that mix both scripts, as a reader sees them. */
function mixedLines(files: readonly Line[]): Line[] {
  const seen = new Set<string>();
  const lines: Line[] = [];
  for (const { language, text } of files) {
    const rtlLetters = count(text, /[\p{Script=Arabic}\p{Script=Hebrew}]/gu);
    // Skip a file whose name does not match its language.
    if (language === 'en' ? rtlLetters > count(text, /\p{Script=Latin}/gu) * 0.1 : rtlLetters < 200) continue;
    let taken = 0;
    for (const raw of text.replace(/^(```|~~~)[\s\S]*?^\1/gmu, '').split('\n')) {
      const line = withoutTags(raw)
        .replace(/!\[[^\]]*\]\([^)]*\)/gu, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/gu, '$1')
        .replace(/^[\s>]*(?:[-*+]\s+|\d+[.)]\s+|#{1,6}\s+)?/u, '')
        .replace(/\*\*|__|`/gu, '')
        .trim();
      // Language switchers and tables are not sentences.
      if (/[|·•]/u.test(line) || line.length < 12 || seen.has(line)) continue;
      const rtlWords = count(line, /[\p{Script=Arabic}\p{Script=Hebrew}]{2,}/gu);
      const latinWords = count(line, /\p{Script=Latin}{2,}/gu);
      if (rtlWords === 0 || latinWords === 0 || (language === 'en' ? latinWords < 4 : rtlWords < 3)) continue;
      taken += 1;
      if (taken > 40) break;
      seen.add(line);
      const digest = createHash('sha256').update(line).digest('hex').slice(0, 16);
      if (!sources.mislabelledLines.includes(digest)) lines.push({ language, text: line });
    }
  }
  return lines;
}

const require = createRequire(resolve(folder, 'package.json'));
const load = async (name: string): Promise<Record<string, unknown>> =>
  await import(pathToFileURL(require.resolve(name)).href) as Record<string, unknown>;
const bidi = ((await load('bidi-js')).default as () => {
  getEmbeddingLevels: (text: string) => { paragraphs: Array<{ level: number }> };
})();
// `direction` publishes no CommonJS entry point, so it is found by path.
const direction = await import(pathToFileURL(resolve(folder, 'node_modules/direction/index.js')).href) as { direction: Detector };
const detectors: Record<string, Detector> = {
  BidiLens: (text) => detectDirection(text),
  'bidi-js (auto level)': (text) => (bidi.getEmbeddingLevels(text).paragraphs[0]!.level === 1 ? 'rtl' : 'ltr'),
  direction: direction.direction,
  'rtl-resolver': (await load('@rtl-resolver/core')).detectDirection as Detector,
  'react-rtl-utils': (await load('react-rtl-utils')).detectDirection as Detector
};

const examples = process.argv.includes('--examples');
const groups = examples
  ? JSON.parse(await readFile('scripts/fixtures/mixed-prose.json', 'utf8')) as Array<{ id: string; expected: string; lines: string[] }>
  : [];
const lines = examples
  ? groups.flatMap(({ id, lines }) => lines.map((text) => ({ language: id, text })))
  : mixedLines(await readmes());
const languages = examples ? groups.map(({ id }) => id) : ['fa', 'ar', 'he', 'ur', 'en'];
if (examples) {
  const { chromium, firefox, webkit } = await import('@playwright/test');
  for (const engine of [chromium, firefox, webkit]) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage();
      const directions = await page.evaluate((values) => {
        const block = document.createElement('p');
        block.dir = 'auto';
        document.body.append(block);
        return values.map((text) => {
          block.textContent = text;
          return getComputedStyle(block).direction;
        });
      }, lines.map(({ text }) => text));
      const byText = new Map(lines.map(({ text }, i) => [text, directions[i]!]));
      detectors[`${engine.name()} ${browser.version()} dir="auto"`] = (text) => byText.get(text)!;
    } finally {
      await browser.close();
    }
  }
}
const wrong = (detect: Detector, language: string): string => {
  const own = lines.filter((line) => line.language === language);
  const expected = examples ? groups.find(({ id }) => id === language)!.expected : language === 'en' ? 'ltr' : 'rtl';
  const errors = own.filter((line) => detect(line.text) !== expected).length;
  return `${errors} (${(100 * errors / own.length).toFixed(1)}%)`;
};
console.log(`| Wrong direction | ${languages.join(' | ')} |`);
console.log(`|---|${'---:|'.repeat(languages.length)}`);
console.log(`| Lines | ${languages.map((language) => lines.filter((line) => line.language === language).length).join(' | ')} |`);
for (const [name, detect] of Object.entries(detectors)) {
  console.log(`| ${name} | ${languages.map((language) => wrong(detect, language)).join(' | ')} |`);
}
