import { expect, it } from 'vitest';
import { detectDirection, UNICODE_DATA_VERSION } from './index.js';

// Version 1, Unicode 17.0.0. Independent, single-paragraph P2/P3 reference.
// Remove complete innermost isolates from the string before inspecting prose.
// Any remaining opener hides the rest. Unmatched PDIs carry no strong class.
function reference(source: string): 'ltr' | 'rtl' {
  let visible = source;
  for (;;) {
    const next = visible.replace(/[\u2066-\u2068][^\u2066-\u2069]*\u2069/gu, '');
    if (next === visible) break;
    visible = next;
  }
  const strong = /[aאش]/u.exec(visible.split(/[\u2066-\u2068]/u, 1)[0]!)?.[0];
  return strong === 'א' || strong === 'ش' ? 'rtl' : 'ltr';
}

it('matches the bounded Unicode 17 P2/P3 reference over all 37,448 short inputs', () => {
  expect(UNICODE_DATA_VERSION).toBe('17.0.0');
  const alphabet = ['a', 'א', 'ش', '(', '\u2066', '\u2067', '\u2068', '\u2069'];
  let checked = 0;
  function visit(prefix: string) {
    if (prefix.length === 5) return;
    for (const letter of alphabet) {
      const source = prefix + letter;
      const actual = detectDirection(source, { strategy: 'strict-uax9', fallback: 'ltr' });
      const expected = reference(source);
      if (actual !== expected) {
        const points = Array.from(source, (c) => c.codePointAt(0)!.toString(16));
        throw new Error(`P2/P3 mismatch for ${points.join(' ')}: expected ${expected}, got ${actual}`);
      }
      checked += 1;
      visit(source);
    }
  }
  visit('');
  expect(checked).toBe(37_448);
});
