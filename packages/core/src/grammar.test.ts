import { describe, expect, it } from 'vitest';
import { hasRtlGrammar } from './grammar.js';
import { createBidiStream, detectDirection } from './index.js';

const rtlSentences = [
  'spherocyte واضح ندارد',
  'Kubernetes cluster را restart کنید',
  'Machine learning و deep learning در پزشکی کاربرد دارند',
  'React documentation website به زبان فارسی',
  'deployment pipeline می‌شود',
  'deployment pipeline ميشود',
  'macrophageها phagocytosis',
  'macrophage\u200cها phagocytosis',
  '"The Lord of the Rings" یک فیلم است',
  'Machine learning في المستشفى',
  'Machine learning فِي المستشفى',
  'استخدم الـAPI مع authentication token',
  'ה-API של GitHub',
  'הפעל את ה-Docker container לפני deployment',
  'authentication service ٹھیک ہے',
  'placenta accreta چیست',
  'machine learning چیه؟',
  'Guido van Rossum کیست؟',
  'Silicon Valley کجاست؟'
];

const ltrSentences = [
  'The Persian word کتاب means book',
  'The word است means is',
  'Translate this: این کتاب است please',
  'He said «او به خانه رفت» and left',
  'He said “این کتاب است” and left',
  'He said "این کتاب است" and left',
  'Set the label to `این کتاب است` here',
  'Il a dit « او به خانه رفت » hier soir à Paris',
  'const title = "سلام و درود" export default',
  'Book review – جنگ و صلح (War and Peace)',
  'New album release: عشق و نفرت',
  'Nizar Qabbani wrote قصائد من نزار',
  'Chapter 3: از تهران',
  'Hepatitis A کبد',
  'Install IT support for کتاب',
  'Meeting notes say שלום 10:30 שלום today',
  'In Persian, "چیست" means "what is"',
  'best restaurants in تهران'
];

describe('sentence grammar as direction evidence', () => {
  it.each(rtlSentences)('reads an RTL sentence full of Latin terms as RTL: %s', (text) => {
    expect(detectDirection(text)).toBe('rtl');
  });

  it.each(ltrSentences)('keeps an LTR sentence that mentions RTL words as LTR: %s', (text) => {
    expect(detectDirection(text)).toBe('ltr');
  });

  it('leaves letter counting available and respects disabled exclusion', () => {
    for (const text of rtlSentences.slice(0, 5)) {
      expect(detectDirection(text, { strategy: 'majority' }), text).toBe('ltr');
      expect(detectDirection(text, { excludeTechnicalTokens: false }), text).toBe('ltr');
    }
  });

  it('does not carry quotes or connecting words into the next paragraph', () => {
    expect(detectDirection('Quote "hello\ndeployment pipeline می‌شود')).toBe('rtl');
    expect(detectDirection('Watch the pipeline\nاز تهران')).toBe('ltr');
  });

  it.each([...rtlSentences, ...ltrSentences])('streams to the batch answer for any chunking: %s', (text) => {
    for (const size of [1, 2, 3, 7, text.length]) {
      const stream = createBidiStream();
      for (let index = 0; index < text.length; index += size) stream.push(text.slice(index, index + size));
      expect(stream.finish().direction, `chunk ${size}`).toBe(detectDirection(text));
    }
  });

  it('turns a live block once and waits for a complete word', () => {
    const directions: string[] = [];
    const stream = createBidiStream();
    for (const character of 'Kubernetes cluster را restart کنید و deployment را بررسی کنید') {
      const { direction } = stream.push(character);
      if (direction !== directions.at(-1)) directions.push(direction);
    }
    expect(directions).toEqual(['ltr', 'rtl']);

    const english = createBidiStream();
    for (const character of 'Meeting notes say שלום today') {
      expect(english.push(character).direction).toBe('ltr');
    }
  });

  it('stays linear on long unbroken and highly fragmented input', () => {
    // Compare growth, not absolute time: coverage and busy machines slow every
    // run equally. Eight times the input takes 8x when linear, 64x when quadratic.
    const measure = (text: string): number => Math.min(...[1, 2, 3].map(() => {
      const start = performance.now();
      hasRtlGrammar(text);
      return performance.now() - start;
    }));
    for (const unit of ['سa', 'از a ', '"', 'س']) {
      measure(unit.repeat(1_000));
      const base = Math.max(1, measure(unit.repeat(2_000)));
      expect(measure(unit.repeat(16_000)) / base, JSON.stringify(unit)).toBeLessThan(28);
    }
  });
});
