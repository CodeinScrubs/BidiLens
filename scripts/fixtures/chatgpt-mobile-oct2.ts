import type { DetectionOptions, ResolvedDirection } from '../../packages/core/src/types.js';

/**
 * Curated logical reconstructions inspired by five user-supplied captures on
 * 2026-10-02. These are NOT recovered ChatGPT source or clinical guidance.
 */
export interface MobileStudyCase {
  id: string;
  source: string;
  direction: ResolvedDirection;
  firstToken?: string;
  isolations?: readonly string[];
  options?: DetectionOptions;
}

/**
 * Reviewed examples inspired by PR #168, plus ordinary-English controls.
 * These remain curated reconstructions, not recovered ChatGPT source,
 * native-speaker certification, or clinically validated teaching material.
 */
export const MEDICAL_REVIEW_CASES: readonly MobileStudyCase[] = [
  {
    id: 'marginal-zone-phrase',
    source: 'Marginal-zone B cells اینها به polysaccharide capsule خیلی سریع پاسخ میدهند و عمدتاً IgM تولید میکنند.',
    direction: 'rtl', firstToken: 'Marginal-zone B cells',
    isolations: ['Marginal-zone B cells', 'polysaccharide capsule', 'IgM']
  },
  {
    id: 'medical-summary', source: 'Unexplained chronic nonimmune hemolytic anemia',
    direction: 'ltr', firstToken: 'Unexplained'
  },
  { id: 'persian-emoji-heading', source: '🧠 تصویر ذهنی', direction: 'rtl', firstToken: '🧠' },
  {
    id: 'ordinary-arrow-prose', source: 'source → target سلام',
    direction: 'ltr', firstToken: 'source', isolations: ['سلام']
  },
  {
    id: 'ordinary-medical-english', source: 'negative positive chronic infection سلام',
    direction: 'ltr', firstToken: 'negative', isolations: ['سلام']
  },
  {
    id: 'medical-summary-mirror', source: 'Unexplained chronic nonimmune hemolytic anemia سلام',
    direction: 'ltr', firstToken: 'Unexplained', isolations: ['سلام']
  },
  {
    id: 'splenic-phrase-intent',
    source: 'Splenic macrophages خون از spleen عبور میکند و macrophageها باکتریهای opsonized را میگیرند.',
    // Longer Latin terms outnumber Persian strong characters. The host must
    // supply known Persian intent instead of changing ordinary-English rules.
    direction: 'rtl', options: { strategy: 'rtl' }, firstToken: 'Splenic macrophages',
    isolations: ['Splenic macrophages', 'spleen', 'opsonized']
  },
  {
    id: 'diagnostic-cell-intent',
    source: 'chronic DAT− hemolysis، معمولاً no spherocytes، گاهی echinocytes',
    direction: 'rtl', options: { strategy: 'rtl' }, firstToken: 'chronic DAT',
    isolations: ['no spherocytes', 'echinocytes']
  }
];

export const MOBILE_STUDY_CASES: readonly MobileStudyCase[] = [
  {
    id: 'capsule',
    source: 'Capsule مثل یک روکش لیز و ضدچسب دور باکتری است.',
    direction: 'rtl', firstToken: 'Capsule', isolations: ['Capsule']
  },
  {
    id: 'macrophage',
    source: 'Macrophage برای بلعیدن باکتری خیلی بهتر عمل می‌کند وقتی با opsonin پوشانده شده باشد.',
    direction: 'rtl', firstToken: 'Macrophage', isolations: ['Macrophage', 'opsonin']
  },
  {
    id: 'splenectomy',
    source: 'splenectomy یعنی کل گیت را جمع کرده‌ای.',
    direction: 'rtl', firstToken: 'splenectomy', isolations: ['splenectomy']
  },
  {
    id: 'spleen-question',
    source: 'spleen دقیقاً چه کار می‌کند؟',
    direction: 'rtl', firstToken: 'spleen', isolations: ['spleen']
  },
  {
    id: 'pyruvate-phrase',
    source: 'Pyruvate kinase یکی از enzymeهایی است که در RBC اهمیت دارد چون RBC تقریباً mitochondria ندارد و برای ATP وابسته به glycolysis است.',
    direction: 'rtl', firstToken: 'Pyruvate kinase',
    isolations: ['Pyruvate kinase', 'enzyme', 'RBC', 'mitochondria', 'ATP', 'glycolysis']
  },
  {
    id: 'persian-intent',
    source: 'Retrieval: چرا polysaccharide capsule باعث می‌شود IgM + complement در دفاع مهم‌تر شوند؟',
    // The default character majority is LTR. Known author intent is supplied
    // explicitly; neither a screenshot nor a domain dictionary can infer it.
    direction: 'rtl', firstToken: 'Retrieval', options: { strategy: 'rtl' },
    isolations: ['Retrieval', 'polysaccharide capsule', 'IgM + complement']
  },
  {
    id: 'english-mirror',
    source: 'The Persian word طحال means spleen in English.',
    direction: 'ltr', firstToken: 'The', isolations: ['طحال']
  },
  { id: 'igg-formula', source: 'IgG / IgM + C3b → phagocytosis ↑', direction: 'ltr', firstToken: 'IgG' },
  { id: 'pyruvate-formula', source: 'PEP + ADP → Pyruvate + ATP', direction: 'ltr', firstToken: 'PEP' },
  ...MEDICAL_REVIEW_CASES
];

function studySource(id: string): string {
  const item = MOBILE_STUDY_CASES.find((entry) => entry.id === id);
  if (!item) throw new Error(`Unknown curated study case: ${id}`);
  return item.source;
}

export const MOBILE_MEDICAL_MARKDOWN = [
  '## spleen دقیقاً چه کار می‌کند؟', '',
  studySource('capsule'), '', studySource('macrophage'), '',
  studySource('igg-formula'), '', studySource('pyruvate-phrase'), '',
  studySource('pyruvate-formula'), '',
  '- Splenic macrophages در خون باکتری‌ها را می‌گیرند.',
  '- The Persian word طحال means spleen.', '',
  '> برای خواندن، ترتیب متن اصلی را حفظ کنید.'
].join('\n');

export const MEDICAL_REVIEW_MARKDOWN = [
  '## 🧠 تصویر ذهنی', '',
  `> ${studySource('marginal-zone-phrase')}`, '',
  `1. ${studySource('marginal-zone-phrase')}`,
  `2. ${studySource('medical-summary-mirror')}`, '',
  '| Diagnosis | توضیح |', '| :--- | :---: |',
  `| ${studySource('medical-summary')} | ${studySource('marginal-zone-phrase')} |`
].join('\n');

export const QUERY_LITERALS = Object.freeze([String.raw`\bTB\b`, '%TB%', '[[:<:]]TB[[:>:]]']);
export const MOBILE_QUERY_MARKDOWN = [
  '## Search این الگوها را دقیق وارد کنید.', '',
  `برای جستجوی واژه، \`${QUERY_LITERALS[0]}\` را وارد کنید.`, '',
  `الگوی دیگر \`${QUERY_LITERALS[1]}\` است.`, '',
  `این نمونهٔ نحوی \`${QUERY_LITERALS[2]}\` را نیز بدون تغییر نگه دارید.`, '',
  '> نتیجه‌ها را مقایسه کنید؛ جهت نمایش نباید رشتهٔ جستجو را تغییر دهد.', '',
  '```text', ...QUERY_LITERALS, '```'
].join('\n');
