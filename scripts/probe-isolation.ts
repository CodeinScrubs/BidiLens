// Opt-in network probe. Fetch pinned files as data; never store or print their text.
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { analyzeBlock } from '../packages/core/src/index.js';

const { files } = JSON.parse(await readFile('corpus/readme-sources.json', 'utf8')) as {
  files: [string, string][];
};
const run = promisify(execFile);
const probes = ['https://example.org/docs', '@support_team', '12:30', 'v1.2.3', '۱۲٫۵'];
const languages = ['fa', 'ar', 'he', 'ur'];

async function evaluate(language: string) {
  const paths = files.filter(([tag]) => tag === language).slice(0, 4);
  if (paths.length !== 4) throw new Error('Incomplete source list: ' + language);
  const seen = new Set<string>();
  const result = { language, files: 0, contexts: 0, cases: 0, directionErrors: 0, missed: 0, extra: 0, textChanges: 0 };
  const words = language === 'he'
    ? /[\p{Script=Hebrew}]+(?: +[\p{Script=Hebrew}]+){5}/gu
    : /[\p{Script=Arabic}\u200c]+(?: +[\p{Script=Arabic}\u200c]+){5}/gu;
  for (const [, path] of paths) {
    if (!/^repositories\/\d+\/contents\/[^?]+\?ref=[a-f0-9]{40}$/u.test(path)) throw new Error('Unpinned input');
    const { stdout } = await run('gh', ['api', path, '-H', 'Accept: application/vnd.github.raw+json'],
      { maxBuffer: 30_000_000, timeout: 45_000 });
    if (!stdout.trim()) throw new Error('Empty input: ' + path);
    result.files++;
    let accepted = 0;
    for (const [match] of stdout.matchAll(words)) {
      const parts = match.split(/ +/u);
      const line = parts.join(' ');
      if (seen.has(line) || !parts.every(word => /^\p{L}[\p{L}\p{M}\u200c]*$/u.test(word))) continue;
      seen.add(line);
      result.contexts++;
      for (const value of probes) {
        for (const index of [0, 3, 6]) {
          const prefix = parts.slice(0, index).join(' ');
          const start = prefix ? prefix.length + 1 : 0;
          const source = [...parts.slice(0, index), value, ...parts.slice(index)].join(' ');
          const block = analyzeBlock(source);
          result.cases++;
          if (block.direction !== 'rtl') result.directionErrors++;
          if (block.text !== source) result.textChanges++;
          const found = block.isolations.some(item => item.start === start && item.end === start + value.length
            && item.text === value && item.direction === 'ltr');
          if (!found) result.missed++;
          result.extra += block.isolations.length - Number(found);
        }
      }
      if (++accepted === 12) break;
    }
  }
  if (!result.contexts) throw new Error('No matching contexts: ' + language);
  return result;
}

const rows = await Promise.all(languages.map(evaluate));
console.table(rows);
if (rows.some(row => row.directionErrors || row.missed || row.extra || row.textChanges)) process.exitCode = 1;
