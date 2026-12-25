import { describe, expect, it } from 'vitest';
import { planInlineIsolation } from './index.js';

const planned = (text: string, direction: 'ltr' | 'rtl' = 'rtl'): string[] =>
  planInlineIsolation(text, direction).map((range) => range.text);

// tests/visual/terms.spec.ts checks the painted order of the same kind of term.
describe('whole visible terms', () => {
  it.each([
    '5mg', '3.5mg', '1,000mg', '10:30am', '37.5 °C', '±5%', '<5', 'C++', '.NET', '--flag', 'p<0.05', 'n = 30', 'x <= 5', '5-HT', '2,3-BPG',
    'ATP→ADP', 'ATP → ADP', 'glucose → ATP → ADP', 'A -> B', 'x => y', 'A ⇔ B', 'sepsis / meningitis / OPSI', 'Hb↓', '↑ATP', 'BPG↑ → O₂', 'CO₂', 'f(x)²', 'foo()', 'GPT-4 (Turbo)', 'Smith et al. (2020)', '(API) gateway', 'the "API"', 'a (b (c))', '“API” gateway'
  ])('keeps %s in one isolate', (term) => {
    expect(planned(`مقدار ${term} در خون است`)).toEqual([term]);
  });

  it('leaves a pair outside when it encloses both directions or the whole phrase', () => {
    expect(planned('این API (نسخه v2) است')).toEqual(['API', 'v2']);
    expect(planned('see "API سلام" است')).toEqual(['see', 'API']);
    expect(planned('این (API) است')).toEqual(['API']);
    expect(planned('see שלום (עולם) now please', 'ltr')).toEqual(['שלום (עולם)']);
    expect(planned('این API (v2\nReact) است')).toEqual(['API', 'v2', 'React']);
  });

  it('does not absorb punctuation that belongs to the RTL sentence', () => {
    expect(planned('ضد-phagocytosis است')).toEqual(['phagocytosis']);
    expect(planned('این API+سرور است')).toEqual(['API']);
    expect(planned('سال -API- است')).toEqual(['API']);
    expect(planned('این API. سلام')).toEqual(['API']);
    expect(planned('دفاع IgM: complement، API, React')).toEqual(['IgM', 'complement', 'API', 'React']);
    expect(planned('این API → سرور است')).toEqual(['API']);
  });

  it('leaves an emoji outside a word whether or not it has a variation selector', () => {
    for (const emoji of ['✅', '❤️', '⚠️', '👩‍⚕️', '🏳️‍🌈', '🇮🇷']) {
      expect(planned(`این hello ${emoji} است`), emoji).toEqual(['hello']);
      expect(planned(`این API${emoji} است`), emoji).toEqual(['API']);
      expect(planned(`see سلام ${emoji} here now`, 'ltr'), emoji).toEqual(['سلام']);
    }
    // A mark on a letter still belongs to the word.
    expect(planned('the word مثلاً is here now', 'ltr')).toEqual(['مثلاً']);
    expect(planned('این cafe\u0301 است')).toEqual(['cafe\u0301']);
  });

  it('keeps a list marker apart from the item it numbers', () => {
    expect(planned('1.API چیست و چرا')).toEqual(['1', 'API']);
    expect(planned('سلام\n۲-API چیست')).toEqual(['۲', 'API']);
    expect(planned('5-HT چیست و چرا')).toEqual(['5-HT']);
  });

  it('grows linearly on repeated terms and unbalanced pairs', () => {
    const cost = (text: string): number => Math.min(...[1, 2, 3].map(() => {
      const start = performance.now();
      planInlineIsolation(text, 'rtl');
      return performance.now() - start;
    }));
    for (const unit of ['5mg ', '(a', 'a)', '"a', 'a.', '5-', 'س a (b) ']) {
      cost(`س ${unit.repeat(500)}`);
      const base = Math.max(1, cost(`س ${unit.repeat(1_000)}`));
      expect(cost(`س ${unit.repeat(8_000)}`) / base, JSON.stringify(unit)).toBeLessThan(28);
    }
  });
});
