import { describe, expect, it } from 'vitest';
import {
  analyzeBlock,
  analyzeText,
  createBidiStream,
  detectDirection,
  planInlineIsolation,
  scanBidiSecurity,
  segmentDirectionalRuns
} from './index.js';

// `docs/COMPATIBILITY.md` states these rules for every package.
const malformed = ['سلام \ud83d API', '\udc00 سلام x', 'a\0سلام', '\ud83d', '\udc00\ud83d'];

describe('text input rules', () => {
  it.each(['', ' \n', ...malformed])('analyzes %j without changing it', (text) => {
    expect(analyzeText(text).text).toBe(text);
    expect(analyzeBlock(text).text).toBe(text);
    expect(segmentDirectionalRuns(text).map((run) => run.text).join('')).toBe(text);
    for (const range of planInlineIsolation(text, 'rtl')) {
      expect(text.slice(range.start, range.end)).toBe(range.text);
    }
    const stream = createBidiStream();
    for (let index = 0; index < text.length; index += 1) stream.push(text[index]!);
    expect(stream.finish()).toMatchObject({ text, direction: detectDirection(text, { fallback: 'ltr' }) });
  });

  it.each([undefined, null, 12, {}])('rejects %j instead of guessing', (value) => {
    const text = value as unknown as string;
    for (const analyze of [detectDirection, analyzeText, analyzeBlock, scanBidiSecurity]) {
      expect(() => analyze(text)).toThrow(TypeError);
    }
  });

  it('ignores an empty or missing stream chunk', () => {
    const stream = createBidiStream();
    stream.push('سلام');
    for (const chunk of ['', undefined, null]) stream.push(chunk as string);
    expect(stream.finish().text).toBe('سلام');
  });
});
