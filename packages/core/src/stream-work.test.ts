import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Detect from './detect.js';

// Counts the characters that whole-paragraph analysis reads. Unlike a time
// limit, the result does not depend on the machine.
const work = vi.hoisted(() => ({ calls: 0, characters: 0 }));

vi.mock('./detect.js', async (importOriginal) => {
  const actual = await importOriginal<typeof Detect>();
  const counted = <Args extends [string, ...unknown[]], Result>(analyze: (...args: Args) => Result) =>
    (...args: Args): Result => {
      work.calls += 1;
      work.characters += args[0].length;
      return analyze(...args);
    };
  return {
    ...actual,
    countStrongCharacters: counted(actual.countStrongCharacters),
    detectDirection: counted(actual.detectDirection),
    scanTechnicalTokens: counted(actual.scanTechnicalTokens)
  };
});

const { createBidiStream } = await import('./stream.js');

function pushEachCharacter(text: string): { calls: number; characters: number } {
  const stream = createBidiStream();
  for (const character of text) stream.push(character);
  return { ...work };
}

describe('work per streamed character', () => {
  beforeEach(() => {
    work.calls = 0;
    work.characters = 0;
  });

  it.each([
    ['Persian prose', 'این متن درباره یک موضوع است '],
    ['English prose', 'the page is ready to read '],
    ['mixed prose', 'این متن درباره React است و '],
    ['acronyms', 'این API با JSON کار می‌کند '],
    ['inline code', 'دستور `npm test` را اجرا کنید '],
    ['closed math', 'مقدار \\(x + 1\\) است '],
    ['acronyms after a heading in capitals', 'HTTP ', 'WARNING '],
    ['one long chat handle', 'a', 'سلام دوستان عزیز @'],
    ['addresses', 'نشانی https://x.test/a/است را ببینید ']
  ])('reads %s a bounded number of times', (_name, unit, start = '') => {
    const text = start + unit.repeat(Math.ceil(8_000 / unit.length));
    expect(pushEachCharacter(text).characters).toBeLessThan(text.length * 8);
  });

  it('still treats capitals as emphasis once a long capital word arrives', () => {
    const text = 'سلام API دنیا PLEASE READ THIS WARNING NOW ';
    const stream = createBidiStream();
    const live = [...text].map((character) => stream.push(character).direction);
    expect(live[text.indexOf('PLEASE') - 1]).toBe('rtl');
    expect(live.at(-1)).toBe('ltr');
    expect(stream.finish().direction).toBe('ltr');
  });

  it('reads the last paragraph once at the end, however often it is asked', () => {
    const stream = createBidiStream();
    stream.push('این متن درباره React است '.repeat(100));
    const before = work.calls;
    stream.finish();
    for (let read = 0; read < 5; read += 1) stream.snapshot();
    expect(work.calls - before).toBe(1);
  });

  it.each(['x + 1 ', 'x^2 + y^2 = 100 ', '2*(a + b) '])('bounds rescans for open arithmetic: %s', (unit) => {
    const text = 'مقدار \\[' + unit.repeat(1000);
    expect(pushEachCharacter(text).characters).toBeLessThan(text.length * 8);
  });

  it('keeps the batch letter policy through arithmetic, ambiguity, closing and reset', async () => {
    const { detectDirection } = await import('./detect.js');
    const urlTail = new URL('https://example.test/part?q=1').href;
    for (const fallback of ['ltr', 'neutral', 'rtl'] as const) {
      for (const technicalIdentifiers of [[], ['x']]) {
        const options = { strategy: 'majority' as const, fallback, technicalIdentifiers };
        const stream = createBidiStream(options);
        for (const tail of ['x + 1 ', 'x1', '2x', 'API', 'foo_bar', urlTail, 'x + שלום']) {
          const source = 'متن \\[x + y + ' + tail + '\\] درست است';
          const expected = Array.from(source, (_, i) => detectDirection(source.slice(0, i + 1), options));
          for (const size of [1, 3, 11, source.length]) {
            stream.reset();
            for (let end = 0; end < source.length; end += size) {
              const snapshot = stream.push(source.slice(end, end + size));
              expect(snapshot.direction).toBe(expected[snapshot.text.length - 1]);
            }
            expect(stream.finish().text).toBe(source);
          }
        }
      }
    }
  });
});
