import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { detectDirection } from './index.js';

// One character for each Bidi_Class named in the official file.
const SAMPLE: Record<string, string> = {
  L: 'a', R: '\u05d0', AL: '\u0627', EN: '1', AN: '\u0661', ES: '-', ET: '%', CS: ',', ON: '!', WS: ' ', S: '\t', NSM: '\u0300', BN: '\u00ad',
  LRE: '\u202a', RLE: '\u202b', PDF: '\u202c', LRO: '\u202d', RLO: '\u202e', LRI: '\u2066', RLI: '\u2067', FSI: '\u2068', PDI: '\u2069'
};

it('strict-uax9 selects the paragraph level of every applicable official BidiTest sequence', () => {
  const data = gunzipSync(readFileSync(new URL('../../../unicode/BidiTest-17.0.0.txt.gz', import.meta.url)));
  expect(createHash('sha256').update(data).digest('hex')).toBe('888bdfc8090652272d1f859cdb00ae659e2dc6c26740be61ef1d03998a687620');
  let cases = 0;
  const failures: string[] = [];
  for (const line of data.toString('utf8').split('\n')) {
    if (!line || line.startsWith('#') || line.startsWith('@')) continue;
    const [sequence, bits] = line.split(';');
    const levels = Number.parseInt(bits!, 16);
    // Bit 1 is automatic direction (P2 and P3), 2 is LTR and 4 is RTL. When
    // automatic shares its result with exactly one of them, that is its level.
    if (!(levels & 1) || (levels & 6) === 6) continue;
    const classes = sequence!.trim().split(/\s+/u);
    // P1 paragraph splitting is a separate, tested contract.
    if (classes.includes('B')) continue;
    const direction = detectDirection(classes.map((name) => SAMPLE[name]!).join(''), { strategy: 'strict-uax9' });
    // P3 gives a paragraph without a strong character level 0.
    if ((direction === 'neutral' ? 'ltr' : direction) !== (levels & 2 ? 'ltr' : 'rtl')) failures.push(sequence!);
    cases += 1;
  }
  expect(failures).toEqual([]);
  expect(cases).toBe(222_944);
}, 60_000);
