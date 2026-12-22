import { describe, expect, it } from 'vitest';
import { analyzeBlock, createBidiStream } from './index.js';

// Public MIT project PR #168 (af0d028), also present in #169. The final
// column is the contributor's requested base, not an inferred language label.
// 008, 019, and 021 are fragments without a Persian verb or connecting word;
// their Latin letters still decide, so the host must declare the direction.
// Numbers are the source IDs. These are unreviewed policy regression inputs,
// not clinical advice or an independent visual-order benchmark.
const examples = [
  ['001', 'Capsule مثل یک روکش لیز و ضدچسب دور باکتری است.', 'rtl', 'rtl'],
  ['002', 'Macrophage برای بلعیدن باکتری خیلی بهتر عمل میکند وقتی باکتری با opsonin پوشانده شده باشد، مخصوصاً:', 'rtl', 'rtl'],
  ['003', 'Pyruvate kinase یکی از آن enzymeهایی است که برای RBC حیاتی است چون RBC mitochondria ندارد و تقریباً برای ATP به glycolysis وابسته است.', 'rtl', 'rtl'],
  ['004', '1) Splenic macrophages خون از spleen عبور میکند و macrophageها باکتریهای opsonized را میگیرند.', 'rtl', 'rtl'],
  ['005', 'spherocyte واضح ندارد', 'rtl', 'rtl'],
  ['006', 'target-cell pattern تیپیک thalassemia ندارد', 'rtl', 'rtl'],
  ['007', 'Reticulocyteها enzyme activity بیشتری نسبت به RBC پیر دارند.', 'rtl', 'rtl'],
  ['008', 'S. pneumoniae ← مهمترین', 'ltr', 'rtl'],
  ['009', 'PEP + ADP → Pyruvate + ATP', 'ltr', 'ltr'],
  ['010', 'IgG / IgM + C3b → phagocytosis ↑', 'ltr', 'ltr'],
  ['011', 'bacteremia میتواند خیلی سریع بالا برود → sepsis / meningitis / OPSI', 'rtl', 'rtl'],
  ['012', '🔴 Bottom line:', 'ltr', 'ltr'],
  ['013', '🧠 تصویر ذهنی', 'rtl', 'rtl'],
  ['014', '🔑 Take-home:', 'ltr', 'ltr'],
  ['015', '✅ واقعیت: ATP deficiency باعث کاهش بقای RBC و splenic destruction میشود.', 'rtl', 'rtl'],
  ['016', '«پس قبلش چرا مشکل ایجاد نمیکنند؟»', 'rtl', 'rtl'],
  ['017', '«این آشغالِ بیبرق دیگه رد نمیشه.»', 'rtl', 'rtl'],
  ['018', 'PK deficiency = anemia، ولی tissue oxygen delivery نسبتاً بهتر بهخاطر 2,3-BPG↑', 'rtl', 'rtl'],
  ['019', 'chronic DAT− hemolysis، معمولاً no spherocytes، گاهی echinocytes', 'ltr', 'rtl'],
  ['020', 'spherocytes ولی DAT+', 'rtl', 'rtl'],
  ['021', 'microcytosis شدید + target cells', 'ltr', 'rtl'],
  ['022', '2,3-BPG پرتکننده O₂', 'rtl', 'rtl'],
  ['023', 'Strep pneumo', 'ltr', 'ltr'],
  ['024', 'یک کودک دارد: Hb 8.5، retic 12%، indirect bilirubin↑، haptoglobin↓، DAT−، splenomegaly، no spherocytes.', 'rtl', 'rtl'],
  ['025', 'باکتریهای encapsulated از قبل هم میتوانند عفونت بدهند؛ تفاوت این است که spleen یکی از مهمترین جاهایی است که وقتی این باکتریها وارد خون میشوند، آنها را سریع گیر میاندازد و پاک میکند. بعد از splenectomy این خط دفاعی حذف میشود.', 'rtl', 'rtl'],
  ['026', 'Unexplained chronic nonimmune hemolytic anemia', 'ltr', 'ltr'],
  ['027', 'glucose → glycolysis → mitochondria → lots of ATP', 'ltr', 'ltr'],
  ['028', 'Marginal-zone B cells اینها به polysaccharide capsule خیلی سریع پاسخ میدهند و عمدتاً IgM تولید میکنند.', 'rtl', 'rtl'],
] as const;

describe('Persian mixed-script policy', () => {
  it.each(examples)('retains source and distinguishes default from authored direction for %s',
    (_id, text, inferred, authored) => {
      expect(analyzeBlock(text).direction).toBe(inferred);
      const explicit = analyzeBlock(text, { strategy: authored });
      expect(explicit.direction).toBe(authored);
      expect(explicit.text).toBe(text);
      let cursor = 0;
      for (const range of explicit.isolations) {
        expect(range.start).toBeGreaterThanOrEqual(cursor);
        expect(range.end).toBeGreaterThan(range.start);
        expect(text.slice(range.start, range.end)).toBe(range.text);
        cursor = range.end;
      }
      const stream = createBidiStream();
      for (const character of text) stream.push(character);
      expect(stream.finish()).toMatchObject({ text, direction: inferred });
    });

  it('applies domain vocabulary to the callout only when supplied by the caller', () => {
    const callout = examples[14][1];
    const options = { technicalIdentifiers: ['deficiency', 'splenic', 'destruction'] };
    const analysis = analyzeBlock(callout, options);
    expect(analysis.direction).toBe('rtl');
    expect(analysis.isolations.map((range) => range.text))
      .toEqual(['ATP deficiency', 'RBC', 'splenic destruction']);
    expect(analyzeBlock(callout).direction).toBe('rtl');
    expect(analyzeBlock(callout, { strategy: 'majority' }).direction).toBe('ltr');
    const english = 'The deficiency in splenic destruction is documented. سلام';
    expect(analyzeBlock(english, options).direction).toBe('ltr');
    expect(analyzeBlock(english).direction).toBe('ltr');
  });

  it.each([
    [examples[0][1], 'Capsule'],
    [examples[1][1], 'Macrophage'],
    [examples[2][1], 'Pyruvate kinase']
  ])('isolates the leading Latin phrase in %s', (text, phrase) => {
    expect(analyzeBlock(text).isolations[0]).toMatchObject({
      start: 0, end: phrase.length, text: phrase, direction: 'ltr'
    });
  });

  it('keeps Latin diagnoses together under explicit RTL without changing English prose', () => {
    const source = 'این بیماری معمولاً autosomal recessive است.';
    expect(analyzeBlock(source, { strategy: 'rtl' }).isolations.map((range) => range.text))
      .toEqual(['autosomal recessive']);
    expect(analyzeBlock('These cells respond to the capsule → the response changes. سلام').direction).toBe('ltr');
  });
});
