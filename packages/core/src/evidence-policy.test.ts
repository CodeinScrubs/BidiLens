import { describe, expect, it } from 'vitest';
import {
  analyzeBlock,
  createBidiStream,
  detectDirection,
  hasBidiControls,
  isRtlCodePoint,
  isolateText,
  planInlineIsolation,
  scanBidiSecurity,
  segmentDirectionalRuns
} from './index.js';
import type { BidiStreamOptions, Direction } from './index.js';

const live = (text: string, options: BidiStreamOptions = {}): Direction[] => {
  const whole = createBidiStream(options);
  const split = createBidiStream(options);
  for (const unit of text.split('')) split.push(unit);
  return [whole.push(text).direction, split.snapshot().direction];
};

describe('text inside a technical token is not sentence evidence', () => {
  it.each(['https://example.org/است', '$است$', '\\(است\\)', '/tmp/است', '`است`', '<a title="است">'])('ignores %s', (token) => {
    const text = `English prose سلام ${token}`;
    expect(detectDirection(text)).toBe('ltr');
    expect(live(text)).toEqual(['ltr', 'ltr']);
  });

  it('still reads the sentence around the token', () => {
    expect(detectDirection('deployment pipeline API را بررسی')).toBe('rtl');
    expect(detectDirection('the good documentation https://x.test/a را')).toBe('ltr');
    expect(detectDirection('machine learning https://x.test/است دارد')).toBe('rtl');
  });

  it('judges capitals by prose, not by code or an address', () => {
    for (const token of ['`WARNING PLEASE`', 'https://x.test/WARNING/PLEASE', '`warning please`']) {
      expect(detectDirection(`سلام ABC DE ${token}`), token).toBe('rtl');
    }
    expect(detectDirection('سلام دنیا PLEASE READ THIS WARNING NOW')).toBe('ltr');
  });
});

describe('quotation marks', () => {
  it.each(['"است"', "'است'", '‘است’', '“است”', '«است»', '‘این کتاب است’', '‘don’t است’'])('does not read %s as the sentence', (quoted) => {
    expect(detectDirection(`Some ordinary English prose سلام ${quoted}`)).toBe('ltr');
  });

  it('does not take an apostrophe for a quotation', () => {
    expect(detectDirection("machine learning isn't آسان است")).toBe('rtl');
    expect(detectDirection("'tis machine learning آسان است")).toBe('rtl');
    // A Hebrew abbreviation has a quotation mark inside the word.
    expect(detectDirection('machine learning ארה"ב של deployment pipeline')).toBe('rtl');
  });
});

describe('a live stream follows the options that batch detection follows', () => {
  it.each(['content-majority', 'majority', 'sticky-majority'] as const)('%s waits for minimumStrongCharacters', (strategy) => {
    const options = { strategy, minimumStrongCharacters: 20 };
    const snapshot = createBidiStream(options).push('سلام دنیا');
    expect([snapshot.direction, snapshot.locked]).toEqual(['ltr', false]);
    expect(live('سلام دنیا', options)).toEqual(['ltr', 'ltr']);
    expect(live('سلام دنیا این یک متن فارسی خوب است', options)).toEqual(['rtl', 'rtl']);
    expect(createBidiStream({ strategy, minimumStrongCharacters: 8 }).push('سلام دنیا').direction).toBe('rtl');
  });

  it('keeps the first strong character when technical tokens are left out', () => {
    const options = { strategy: 'first-strong', excludeTechnicalTokens: true } as const;
    expect(live('a سلام دنیا', { ...options, minimumStrongCharacters: 3 })).toEqual(['ltr', 'ltr']);
    for (const mark of ['\u200f', '\u061c']) expect(live(`${mark}good morning`, options)).toEqual(['rtl', 'rtl']);
    expect(live('\u200eسلام دنیا', options)).toEqual(['ltr', 'ltr']);
    expect(live('https://x.test/a سلام good', options)).toEqual(['rtl', 'rtl']);
  });

  it.each([
    ['content-majority', '€20 - $x+1$ 5x6) IMPORTANT.NET. snake_case سلام'],
    ['majority', 'git مرحبا TCP IP C C IP'],
    ['majority', 'DNS URL C سس it ABC/DEF'],
    ['majority', 'URL C CN IX و ABC/DEF HTML'],
    ['content-majority', 'hello AB HTTP سلام دنیا TCP C PUT']
  ] as const)('%s reads %s alike for any chunks', (strategy, text) => {
    const [whole, split] = live(text, { strategy });
    expect(whole).toBe(split);
  });

  it('reads a name with a number as one label while it streams', () => {
    for (const text of ['git مرحبا TCP IP C C IP', 'DNS URL C سس it ABC/DEF', 'URL C CN IX و ABC/DEF HTML']) {
      const expected = detectDirection(text, { strategy: 'majority' });
      expect(live(text, { strategy: 'majority' }), text).toEqual([expected, expected]);
    }
  });

  it.each([['سلام دنیا\r', {}], ['سلام دنیا|', { paragraphSeparator: /\|/gu }]])('reports the change that finish() makes: %j', (text, options) => {
    const stream = createBidiStream(options);
    const before = stream.push(text);
    const after = stream.finish();
    expect(after.changed).toBe(before.direction !== after.direction);
    expect(stream.finish().changed).toBe(false);
  });

  it('never changes a snapshot it has returned', () => {
    const stream = createBidiStream();
    const first = stream.push('سلام\nhello\n');
    stream.push('دنیا\nmore\n');
    expect(first.paragraphs.map(({ text }) => text)).toEqual(['سلام', 'hello', '']);
    first.paragraphs[0]!.text = 'edited';
    stream.reset();
    expect(first.paragraphs.at(-1)).toBe(first.currentParagraph);
    expect(stream.push('x\ny').paragraphs.map(({ text }) => text)).toEqual(['x', 'y']);
  });
});

describe('visible order of formulas and addresses', () => {
  const planned = (term: string): string[] => planInlineIsolation(`مقدار ${term} است`, 'rtl').map(({ text }) => text);

  it.each([
    '3 - 4 = -1', '3 − 4 = -1', '5 - 10 mg', '16 - 32', '2 – 5', '۱۰ - ۲۰', 'x - 1', 'x - y', '1.2.3 - 2.0.0', '5 : 1',
    '< 5', '± 5', '≈ 38 ms', '> -5', '≥ $5', 'x < 5',
    '(021) 1234567', '[::1]:8080', '[::1]', 'API()', 'API(React)', 'API()()', 'HTTP(1)', 'f(x) - 1',
    'example.com/path?x=1&y=2', 'cd ~/app && npm test'
  ])('keeps %s in one isolate', (term) => expect(planned(term)).toEqual([term]));

  it('leaves prose punctuation to the sentence', () => {
    expect(planned('React - Vue')).toEqual(['React', 'Vue']);
    expect(planned('API : 5')).toEqual(['API', '5']);
    expect(planned('(021 1234567)')).toEqual(['021 1234567']);
    expect(planned('API(نام)')).toEqual(['API']);
    // At the start of a paragraph these can be a list number and a quotation.
    expect(planInlineIsolation('1 - 5 عدد سیب', 'rtl').map(({ text }) => text)).toEqual(['1', '5']);
    expect(planInlineIsolation('> 5 نفر آمدند', 'rtl').map(({ text }) => text)).toEqual(['5']);
    expect(planInlineIsolation('3 - 4 = -1 است', 'rtl').map(({ text }) => text)).toEqual(['3 - 4 = -1']);
  });

  it('plans the same isolates whether or not tokens vote on direction', () => {
    const plan = (excludeTechnicalTokens: boolean) => analyzeBlock('سلام ۱۲٫۵ دنیا', { excludeTechnicalTokens }).isolations;
    expect(plan(false)).toEqual(plan(true));
    expect(plan(false).map(({ text }) => text)).toEqual(['۱۲٫۵']);
  });
});

describe('public text helpers', () => {
  it.each(['\n', '\r\n', '\r', '\u0085', '\u001c', '\u2029', '\n\n'])('isolates each paragraph around %j', (separator) => {
    const isolated = isolateText(`a${separator}b`, 'rtl');
    expect(isolated).toBe(`\u2067a\u2069${separator}\u2067b\u2069`);
    expect(scanBidiSecurity(isolated).findings.filter(({ code }) => /UNCLOSED|UNMATCHED/u.test(code))).toEqual([]);
  });

  it('keeps one pair around a line separator and empty text', () => {
    expect(isolateText('a\u2028b', 'ltr')).toBe('\u2066a\u2028b\u2069');
    expect(isolateText('', 'ltr')).toBe('\u2066\u2069');
  });

  it.each([null, undefined, 42, {}])('rejects %j', (value) => {
    const text = value as unknown as string;
    for (const call of [
      () => detectDirection(text, { strategy: 'rtl' }), () => hasBidiControls(text), () => isolateText(text), () => segmentDirectionalRuns(text)
    ]) expect(call).toThrow(TypeError);
  });

  it('rejects a chunk that is not text', () => {
    expect(() => createBidiStream().push(42 as unknown as string)).toThrow(TypeError);
    for (const point of [Number.NaN, Number.POSITIVE_INFINITY, 0x5d0 + 0.5, -1]) expect(isRtlCodePoint(point)).toBe(false);
    expect(isRtlCodePoint(0x5d0)).toBe(true);
  });
});
