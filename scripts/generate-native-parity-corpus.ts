import { readFile, writeFile } from 'node:fs/promises';
import process from 'node:process';
import { analyzeBlock } from '../packages/core/src/index.js';
import { CHATGPT_PERSIAN_LINES } from './fixtures/chatgpt-persian-lines.js';

// The four native ports implement the core planner by hand. Every suite reads
// this file, so a rule changed in one language and forgotten in another fails
// there. Authored rows also pin the intended direction; seeded rows only pin
// that all languages agree with the web implementation.
type Authored = readonly [direction: 'ltr' | 'rtl', text: string];
const authored: readonly Authored[] = [
  // A rejected path prefix must not hide a later valid start. Preserve UTF-16
  // offsets across supplementary letters and numbers; emoji still delimit.
  ['rtl', '𞤀../a/b'],
  ['rtl', '𞤀./x'],
  ['rtl', '𞤀~/x'],
  ['rtl', '𞤀/x'],
  ['rtl', '𞤀../a/b!'],
  ['ltr', '𞤀@account'],
  ['rtl', 'سلام 𝟙../x'],
  ['rtl', 'سلام 🙂../x'],
  ['rtl', 'سلام 𞤀C:/file'],
  ['rtl', 'سلام 𞤀/x𞤀../y'],
  // Synthetic chat handles, including the short-reply failure in #230.
  ['rtl', 'سلام @longaccountname'],
  ['rtl', 'كلم @exampleaccount و @second_2003 على طول.'],
  ['rtl', 'پیام به @sample.user.'],
  ['ltr', 'Ask @exampleaccount about کتاب today.'],
  // Persian, Arabic, Hebrew, and Urdu sentences whose nouns are mostly English.
  ['rtl', 'spherocyte واضح ندارد'],
  ['rtl', 'Kubernetes cluster را restart کنید'],
  ['rtl', 'Machine learning و deep learning در پزشکی کاربرد دارند'],
  ['rtl', 'React documentation website به زبان فارسی'],
  ['rtl', 'deployment pipeline می‌شود'],
  ['rtl', 'deployment pipeline ميشود'],
  ['rtl', 'macrophageها phagocytosis'],
  ['rtl', 'macrophage‌ها phagocytosis'],
  ['rtl', '"The Lord of the Rings" یک فیلم است'],
  ['rtl', 'placenta accreta چیست'],
  ['rtl', 'Silicon Valley کجاست؟'],
  ['rtl', 'استخدم الـAPI مع authentication token'],
  ['rtl', 'Machine learning في المستشفى'],
  ['rtl', 'ה-API של GitHub'],
  ['rtl', 'הפעל את ה-Docker container לפני deployment'],
  ['rtl', 'authentication service ٹھیک ہے'],
  // One visible term is one isolate, with its digits, symbols and brackets.
  ...['5mg', '3.5mg', '1,000mg', '5x6', '3D', '37.5°C', '37.5 °C', '90°', '±5%', '~50%', '<5', '18+', 'DAT+', 'C++', 'C#', '.NET', '@user', '#1',
    '--flag', 'p<0.05', 'p < 0.05', 'n = 30', '1.5 ± 0.2', '10^9/L', '5-HT', '2,3-BPG', '3.5-inch', '5′-UTR', 'ATP→ADP', 'cm²', 'CO₂', 'Windows®',
    'S&P 500', 'AT&T', 'f(x)', 'foo()', 'array[i]', 'f(x) = 2x + 1', 'GPT-4 (Turbo)', 'HbA1c (6.5%)', 'Smith et al. (2020)', '(API) gateway',
    'the "API"', 'use (API v1.2)', 'a (b (c))', 'API+سرور', 'API (نسخه v2)', 'see "API سلام"', 'A → B', 'IgM: complement', 'error, v1.2'
  ].map((term) => ['rtl', `مقدار ${term} در خون بیمار است`] as const),
  ...['3 - 4 = -1', '3 − 4 = -1', '5 - 10 mg', '16 - 32', '2 – 5', '۱۰ - ۲۰', 'x - 1', 'x - y', '1.2.3 - 2.0.0', '5 : 1', '< 5', '± 5', '≈ 38 ms',
    '> -5', '≥ $5', 'x < 5', '(021) 1234567', '[::1]:8080', '[::1]', 'API()', 'API(React)', 'API()()', 'HTTP(1)', 'API[0]', 'f(x) - 1',
    'example.com/path?x=1&y=2', 'cd ~/app && npm test', 'React - Vue', 'API : 5', '(021 1234567)', 'API(نام)', 'ab - 5', '5 - abc', '5 -3', '1 : a'
  ].map((term) => ['rtl', `مقدار ${term} در خون بیمار است`] as const),
  ['rtl', '1 - 5 عدد سیب'],
  ['rtl', '> 5 نفر آمدند'],
  ['rtl', '3 - 4 = -1 درست است'],
  ['rtl', '3 - 4  = -1 درست است'],
  // Text inside a technical token or a quotation is not the sentence's grammar.
  ['ltr', 'English prose سلام https://example.org/است'],
  ['ltr', 'English prose سلام $است$'],
  ['ltr', 'English prose سلام /tmp/است'],
  ['ltr', 'English prose سلام \'است\''],
  ['ltr', 'English prose سلام ‘است’'],
  ['ltr', 'Some ordinary English prose سلام ‘don’t این است’'],
  ['rtl', 'machine learning isn\'t آسان است'],
  ['rtl', '\'tis machine learning آسان است'],
  ['rtl', '‘tis machine learning آسان است'],
  ['rtl', 'machine learning ארה"ב של deployment pipeline'],
  ['rtl', 'machine learning https://x.test/است دارد'],
  ['rtl', 'سلام ABC DE `WARNING PLEASE`'],
  ['rtl', 'سلام ABC DE https://x.test/WARNING/PLEASE'],
  ['ltr', 'سلام دنیا PLEASE READ THIS WARNING NOW'],
  ['rtl', '1.API چیست و چرا'],
  ['rtl', '۱-API چیست و چرا'],
  ['rtl', '5-HT چیست و چرا'],
  ['ltr', 'He said שלום (עולם) to everyone here'],
  // English and other LTR sentences that only mention RTL words.
  ['ltr', 'The Persian word کتاب means book'],
  ['ltr', 'The word است means is'],
  ['ltr', 'He said «او به خانه رفت» and left'],
  ['ltr', 'He said “این کتاب است” and left'],
  ['ltr', 'Il a dit « او به خانه رفت » hier soir à Paris'],
  ['ltr', 'const title = "سلام و درود" export default'],
  ['ltr', 'Book review – جنگ و صلح (War and Peace)'],
  ['ltr', 'New album release: عشق و نفرت'],
  ['ltr', 'Nizar Qabbani wrote قصائد من نزار'],
  ['ltr', 'Chapter 3: از تهران'],
  ['ltr', 'Hepatitis A کبد'],
  ['ltr', 'Watch the film در این at home'],
  // Spaced arrows and slashes keep one expression in order; attached arrows stay.
  ['rtl', 'مقدار ATP → ADP در خون است'],
  ['rtl', 'مسیر glucose → ATP → ADP است'],
  ['rtl', 'این API → سرور است'],
  ['rtl', 'تبدیل A -> B و x => y و A ⇔ B است'],
  ['rtl', 'علت sepsis / meningitis / OPSI است'],
  ['rtl', 'مقدار Hb↓ و ↑ATP و BPG↑ → O₂ است'],
  ['rtl', 'این API ↑ است'],
  ['rtl', 'این API↑سرور است'],
  ['rtl', 'از 5 → 10 است'],
  ['rtl', 'API ← React ⇐ Vue است'],
  ['rtl', 'این API --> React است'],
  ['rtl', 'این IgM/ IgG و CT /MRI است']
];

const words = [
  'hello', 'world', 'the', 'to', 'The', 'is', 'und', 'le', 'a', 'A', 'IT', 'X =', 'A:', 'CN IX', 'API 2', 'RNA/DNA', 'F1',
  'well-known', 'React', 'react-markdown', 'API', 'HTTP', 'IMPORTANT', 'WARNING', 'camelCase', 'snake_case', 'C++', 'C#', "it's",
  'naïve', 'Straße', 'anemia', 'deployment', 'pipeline', 'macrophageها', 'enzymeهایی', 'GPUهای', 'API‌ها', 'API\u0301', 'x\u200d', '\u0301', '؀۱۲', '👩🏽‍💻', '1️⃣', 'مثلاً\u200c',
  'سلام', 'دنیا', 'کتاب‌خانه', 'مثلاً', 'است', 'دارد', 'ندارد', 'می‌شود', 'ميشود', 'نمی‌کند', 'به', 'را', 'از', 'و', 'كِتَابٌ',
  'فـــي', 'في', 'على', 'كان', 'ال', 'مرحبا', 'שלום', 'של', 'את', 'ו', 'ה-', 'ہے', 'میں', '中文', 'हिन्दी', '😀',
  '5mg', '3.5mg', '5x6', 'p<0.05', '37.5°C', '90°', '±5%', 'DAT+', '5-HT', '2,3-BPG', '10^9/L', 'f(x)', 'foo()', 'cm²', '.NET', '@user', '#1', '1.API', '۱-API', '(v2)', '"API"', '=', '(', ')', '→', '𞤀', '𝑥²',
  'v1.2', 'config.json', '../src/x.ts', 'a/b/c', '/usr/bin', '~/x', 'C:\\dir\\f', 'https://x.test/a?b=1', 'user@host.org',
  '@scope/pkg', '$HOME', '%PATH%', 'deadbeef', '<b>', '{x}', '$x+1$', '$$x$$', '\\(y\\)', '`code`', '``a`b``', '`a', '```', '"', '«', '»', '“', '”',
  'npm install', 'npm run build', 'git status', 'git', 'docker run', 'go', '--flag',
  '5', '۷', '-5', '3–4', '10:30', '10:30 AM', '۱۰:۳۰', '3:1', '1/2', '20%', '٪۵', '٪۵۲۰٪', '$10', '€20', '1,000,000', '۱٬۲۰۰', '١٢٫٥',
  '۱۴۰۵/۰۱/۰۲', '٢٠٢٦/١٢/٢٢', '2026-12-22T10:30Z', '+98 912 345 6789', '(021) 1234567', '127.0.0.1', '999.1.1.1', '::1', 'fe80::1:2', '1:2:3'
];
const joiners = [' ', ' ', ' ', ' ', ' ', ', ', ': ', '، ', '. ', '؛ ', '؟ ', '! ', ' (', ') ', ' - ', ' — ', ' + ', ' | ', '', '/'];

const SEEDED_ROWS = 1474;
let state = 0x5bd1e995;
/** Mulberry32: deterministic, and free of the short cycles of a plain LCG. */
function random(limit: number): number {
  state = (state + 0x6d2b79f5) | 0;
  let value = Math.imul(state ^ (state >>> 15), 1 | state);
  value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
  return ((value ^ (value >>> 14)) >>> 0) % limit;
}

function row(text: string): string {
  const analysis = analyzeBlock(text);
  const ranges = analysis.isolations.map((range) => `${range.start}-${range.end}:${range.direction}:${range.kind.replaceAll('-', '')}`);
  return `${text}\t${analysis.direction}\t${ranges.join(',')}`;
}

const rows = new Map<string, string>();
for (const [direction, text] of authored) {
  const actual = analyzeBlock(text).direction;
  if (actual !== direction) throw new Error(`Expected ${direction}, received ${actual}: ${text}`);
  rows.set(text, row(text));
}
while (rows.size < authored.length + SEEDED_ROWS) {
  let text = '';
  for (let count = 1 + random(8); count > 0; count -= 1) {
    text += words[random(words.length)]! + (count > 1 ? joiners[random(joiners.length)]! : '');
  }
  if (!rows.has(text)) rows.set(text, row(text));
}

for (const [direction, text] of CHATGPT_PERSIAN_LINES) {
  const actual = analyzeBlock(text).direction;
  if (actual !== direction) throw new Error(`Expected ${direction}, received ${actual}: ${text}`);
  rows.set(text, row(text));
}

// Emoji and every single-line official grapheme vector, placed next to words of
// both directions. They pin that no port isolates part of a grapheme.
const emoji = ['👨‍👩‍👧', '🇮🇷', '❤️', '⚠️', '✅', '👍🏽', '🏳️‍🌈', '👩‍⚕️', '1️⃣', '©️'];
for (const value of emoji) {
  for (const text of [`این API${value} است`, `این hello ${value} است`, `سلام${value}API است`, `see سلام ${value} here now`]) rows.set(text, row(text));
}
const frames = [
  (value: string) => `این React${value} است`, (value: string) => `این ${value}React است`, (value: string) => `سلام${value}API است`,
  (value: string) => `API${value}سلام است`, (value: string) => `the word سلام${value} is here`
];
const vectors = await readFile('unicode/GraphemeBreakTest-17.0.0.txt', 'utf8');
let vector = 0;
for (const line of vectors.split(/\r?\n/u)) {
  const codePoints = line.split('#')[0]!.match(/[0-9A-F]{4,}/gu)?.map((value) => Number.parseInt(value, 16)) ?? [];
  // The table is one row per line with tab-separated fields.
  if (!codePoints.length || codePoints.some((value) => value < 0x20 || value === 0x85 || value === 0x2028 || value === 0x2029)) continue;
  const text = frames[vector % frames.length]!(String.fromCodePoint(...codePoints));
  vector += 1;
  rows.set(text, row(text));
}

const generated = `${[...rows.values()].join('\n')}\n`;
for (const path of ['corpus/native-parity.tsv', 'apple/Tests/BidiLensTests/Resources/native-parity.tsv']) {
  if (process.argv.includes('--check')) {
    if (await readFile(path, 'utf8') !== generated) throw new Error(`${path} is stale. Run pnpm corpus:generate.`);
  } else {
    await writeFile(path, generated, 'utf8');
  }
}
console.log(`Native parity corpus is ${process.argv.includes('--check') ? 'reproducible' : 'generated'} (${rows.size} rows).`);
