import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { findTechnicalTokenRanges, needsBidiIntervention } from '../packages/core/src/index.js';
import { MEDICAL_REVIEW_CASES } from './fixtures/chatgpt-mobile-oct2.js';

type Direction = 'ltr' | 'rtl' | 'neutral';

interface Fixture {
  id: string;
  description: string;
  text: string;
  words: string[];
  expected: Direction;
  expectedVisualOrderRightToLeft?: number[];
  expectedVisualOrderLeftToRight?: number[];
  expectedIsolations?: Array<{ text: string; direction: 'ltr' | 'rtl' | 'auto'; kind: string }>;
  expectedSecurityCodes?: string[];
  tags: string[];
  curation: 'user-provided' | 'authored-template-matrix' | 'imported-comparison-corpus';
  nativeSpeakerReviewed: boolean;
}

interface Phrase {
  language: string;
  text: string;
  nativeSpeakerReviewed?: boolean;
}

interface ReviewedSiblingSeed {
  id: string;
  description: string;
  text: string;
  expected: Direction;
  expectedIsolations: NonNullable<Fixture['expectedIsolations']>;
  tags: string[];
}

const rtlPhrases: Phrase[] = [
  { language: 'fa', text: 'این نسخه اکنون برای استفاده آماده است.' },
  { language: 'fa', text: 'برای نصب برنامه این دستور را اجرا کنید.' },
  { language: 'fa', text: 'فایل را باز کنید و تغییرات را ذخیره کنید.' },
  { language: 'fa', text: 'نتیجه آزمایش با موفقیت تأیید شد.' },
  { language: 'fa', text: 'این کتابخانه بسیار محبوب و کاربردی است.' },
  { language: 'fa', text: 'لطفاً پیوند زیر را در مرورگر باز کنید.' },
  { language: 'fa', text: 'پاسخ نهایی پس از بررسی منتشر شد.' },
  { language: 'fa', text: 'کاربر می‌تواند تنظیمات جدید را فعال کند.' },
  { language: 'fa', text: 'سامانه پیام را بدون خطا پردازش کرد.' },
  { language: 'fa', text: 'راهنمای کامل در مستندات پروژه نوشته شده است.' },
  { language: 'ar', text: 'تم نشر الإصدار الجديد بنجاح.' },
  { language: 'ar', text: 'افتح الملف ثم احفظ التغييرات.' },
  { language: 'ar', text: 'هذه المكتبة مفيدة وسهلة الاستخدام.' },
  { language: 'ar', text: 'راجع النتيجة قبل إرسال الرسالة.' },
  { language: 'ar', text: 'يمكن للمستخدم تفعيل الإعداد الجديد.' },
  { language: 'he', text: 'הגרסה החדשה פורסמה בהצלחה.' },
  { language: 'he', text: 'פתחו את הקובץ ושמרו את השינויים.' },
  { language: 'he', text: 'הספרייה הזאת שימושית וקלה להתקנה.' },
  { language: 'he', text: 'בדקו את התוצאה לפני שליחת ההודעה.' },
  { language: 'he', text: 'המשתמש יכול להפעיל את ההגדרה החדשה.' },
  { language: 'ur', text: 'نیا ورژن کامیابی سے جاری ہو گیا ہے۔' },
  { language: 'ur', text: 'فائل کھولیں اور تبدیلیاں محفوظ کریں۔' },
  { language: 'ur', text: 'یہ لائبریری مفید اور استعمال میں آسان ہے۔' },
  { language: 'ps', text: 'نوې نسخه په بریالیتوب خپره شوه.' },
  { language: 'ps', text: 'د بدلونونو له ثبتولو مخکې پایله وګورئ.' },
  { language: 'ckb', text: 'وەشانی نوێ بە سەرکەوتوویی بڵاوکرایەوە.' },
  { language: 'ckb', text: 'فایلەکە بکەرەوە و گۆڕانکارییەکان پاشەکەوت بکە.' },
  { language: 'ckb', text: 'ئەم کتێبخانەیە بەسوود و ئاسانە.' }
];

const englishPhrases = [
  'The release completed successfully.',
  'Open the file and save the changes.',
  'This library is useful and easy to install.',
  'Review the result before sending the message.',
  'The user can enable the new setting.',
  'The application processed the message without errors.',
  'The complete guide is available in the project documentation.',
  'The test suite confirmed the expected result.',
  'The browser preserved the original logical text.',
  'The deployment finished after the final review.'
];

const technicalTokens = [
  { text: 'React', tags: ['identifier', 'product'] },
  { text: 'GPT-5', tags: ['identifier', 'model'] },
  { text: 'Claude', tags: ['identifier', 'model'] },
  { text: 'JavaScript', tags: ['identifier', 'language'] },
  { text: '@bidilens/core', tags: ['package', 'scoped-package'] },
  { text: 'react-markdown', tags: ['package'] },
  { text: 'v2.1.0', tags: ['version'] },
  { text: 'src/index.ts', tags: ['path', 'posix-path'] },
  { text: 'C:\\Users\\dev\\app.ts', tags: ['path', 'windows-path'] },
  { text: '/usr/local/bin/node', tags: ['path', 'posix-path'] },
  { text: 'https://example.com/docs?q=rtl', tags: ['url'] },
  { text: 'support@example.com', tags: ['email'] },
  { text: 'pnpm install', tags: ['command', 'cli'] },
  { text: '$NODE_ENV', tags: ['environment-variable'] },
  { text: 'a1b2c3d4e5f6', tags: ['hash', 'git'] },
  { text: '192.0.2.42', tags: ['ipv4'] },
  { text: '2001:db8::1', tags: ['ipv6'] },
  { text: '+98 21 1234 5678', tags: ['phone'] },
  { text: '2026-07-18', tags: ['date'] },
  { text: '14:30:00', tags: ['time'] }
];

function splitNaturalWords(text: string): string[] {
  return text
    .replace(/([.!?؟،؛。।۔])/gu, ' $1 ')
    .replace(/([,;:])/gu, ' $1 ')
    .trim()
    .split(/\s+/u)
    .filter(Boolean);
}

function numberedWords(text: string): string[] {
  const words: string[] = [];
  let cursor = 0;
  for (const range of findTechnicalTokenRanges(text)) {
    words.push(...splitNaturalWords(text.slice(cursor, range.start)));
    // URLs, paths, commands, email addresses, versions, and similar spans are
    // one semantic numbered token even when they contain punctuation/spaces.
    words.push(text.slice(range.start, range.end));
    cursor = range.end;
  }
  words.push(...splitNaturalWords(text.slice(cursor)));
  return words;
}

function makeFixture(
  id: string,
  description: string,
  text: string,
  expected: Direction,
  tags: string[],
  extras: Partial<Fixture> = {}
): Fixture {
  const words = numberedWords(text);
  const positions = words.map((_, index) => index + 1);
  return {
    id,
    description,
    text,
    words,
    expected,
    ...(expected === 'rtl' ? { expectedVisualOrderRightToLeft: positions } : {}),
    ...(expected === 'ltr' ? { expectedVisualOrderLeftToRight: positions } : {}),
    tags,
    curation: 'authored-template-matrix',
    nativeSpeakerReviewed: false,
    ...extras
  };
}

const fixtures: Fixture[] = [
  makeFixture(
    'fa-flagship-001',
    'Persian-majority sentence starting with an English identifier must use an RTL base.',
    'React یک کتابخانه جاوااسکریپت بسیار محبوب است.',
    'rtl',
    ['fa', 'flagship', 'leading-latin', 'identifier'],
    {
      curation: 'user-provided',
      nativeSpeakerReviewed: false,
      expectedIsolations: [{ text: 'React', direction: 'ltr', kind: 'identifier' }]
    }
  )
];

for (const item of MEDICAL_REVIEW_CASES.filter((entry) => !entry.options)) {
  fixtures.push(makeFixture(
    `medical-review-${item.id}`,
    'Curated medical-review or ordinary-English control; not recovered ChatGPT source or certified clinical guidance.',
    item.source, item.direction,
    ['medical-review', 'curated-reconstruction', 'mixed-direction-control']
  ));
}

fixtures.push(
  makeFixture(
    'en-hyphenated-compounds-001',
    'Ordinary hyphenated English compounds remain LTR evidence in a mixed paragraph.',
    'The well-known state-of-the-art open-source کتابخانه',
    'ltr',
    ['en', 'fa', 'mixed', 'hyphenated-prose', 'natural-language-evidence'],
    {
      expectedIsolations: [{
        text: 'کتابخانه',
        direction: 'rtl',
        kind: 'opposite-direction-run'
      }]
    }
  ),
  makeFixture(
    'en-uppercase-emphasis-001',
    'An all-capital English prose style remains LTR evidence instead of being discarded as acronyms.',
    'PLEASE READ THIS IMPORTANT WARNING کتاب',
    'ltr',
    ['en', 'fa', 'mixed', 'uppercase-prose', 'natural-language-evidence'],
    {
      expectedIsolations: [{
        text: 'کتاب',
        direction: 'rtl',
        kind: 'opposite-direction-run'
      }]
    }
  )
);

const rtlAdjacentTechnicalCases = [
  {
    id: 'fa-adjacent-url-001',
    description: 'A URL immediately following an RTL letter keeps its full technical range.',
    text: 'یکhttps://example.com',
    token: 'https://example.com',
    kind: 'url'
  },
  {
    id: 'fa-adjacent-uppercase-url-001',
    description: 'An uppercase-scheme URL immediately following an RTL letter keeps its full technical range.',
    text: 'یکHTTPS://example.com',
    token: 'HTTPS://example.com',
    kind: 'url'
  },
  {
    id: 'fa-adjacent-email-001',
    description: 'An email immediately following an RTL letter keeps its full technical range.',
    text: 'سلامuser@example.com',
    token: 'user@example.com',
    kind: 'email'
  },
  {
    id: 'fa-adjacent-version-001',
    description: 'A version immediately following an RTL letter keeps its full technical range.',
    text: 'نسخهv2.1.0',
    token: 'v2.1.0',
    kind: 'version'
  },
  {
    id: 'fa-adjacent-hash-001',
    description: 'A hexadecimal hash immediately following an RTL letter keeps its full technical range.',
    text: 'شناسهa1b2c3d4e5f6',
    token: 'a1b2c3d4e5f6',
    kind: 'hash'
  },
  {
    id: 'fa-adjacent-identifier-001',
    description: 'A known identifier immediately following an RTL letter keeps its full technical range.',
    text: 'متنReact',
    token: 'React',
    kind: 'identifier'
  },
  {
    id: 'fa-adjacent-scoped-package-001',
    description: 'A scoped package immediately following an RTL letter keeps its full technical range.',
    text: 'یک@abcdefghij/pkg',
    token: '@abcdefghij/pkg',
    kind: 'identifier'
  },
  {
    id: 'fa-identifier-trailing-punctuation-001',
    description: 'Sentence punctuation after an identifier stays outside its LTR isolation.',
    text: 'این React.',
    token: 'React',
    kind: 'identifier'
  },
  {
    id: 'fa-email-leading-punctuation-001',
    description: 'Leading punctuation before an email stays outside its LTR isolation.',
    text: 'ایمیل +user@example.com',
    token: 'user@example.com',
    kind: 'email'
  },
  {
    id: 'fa-path-trailing-punctuation-001',
    description: 'Trailing punctuation after a path stays outside its LTR isolation.',
    text: 'مسیر src/index.ts-',
    token: 'src/index.ts',
    kind: 'path'
  },
  {
    id: 'fa-path-dot-component-001',
    description: 'A path with a dot-prefixed intermediate component remains one LTR isolation.',
    text: 'مسیر src/.config/file',
    token: 'src/.config/file',
    kind: 'path'
  },
  ...['1,000,000', '۱٬۰۰۰٬۰۰۰', '١٬٠٠٠٬٠٠٠', '50%', '۵۰٪'].map((token, index) => ({
    id: `compact-numeric-unit-${index + 1}`,
    description: 'Grouped numbers and percentage signs remain one semantic numeric unit.',
    text: `مقدار ${token} است.`,
    token,
    kind: 'number'
  })),
  {
    id: 'bracket-display-math-inline',
    description: 'Closed bracketed display math remains one LTR technical atom.',
    text: 'سلام \\[x = y\\] تمام',
    token: '\\[x = y\\]',
    kind: 'math'
  }
] as const;

for (const fixture of rtlAdjacentTechnicalCases) {
  fixtures.push(makeFixture(
    fixture.id,
    fixture.description,
    fixture.text,
    'rtl',
    ['fa', 'mixed', 'rtl-adjacent-technical', fixture.kind],
    {
      expectedIsolations: [{ text: fixture.token, direction: 'ltr', kind: fixture.kind }]
    }
  ));
}

fixtures.push(makeFixture(
  'fa-number-latin-adjacency-001',
  'Digits immediately followed by Latin letters are not misclassified as a standalone number.',
  'سلام 123abc',
  'rtl',
  ['fa', 'mixed', 'numeric-boundary', 'opposite-direction-run'],
  {
    expectedIsolations: [{ text: '123abc', direction: 'ltr', kind: 'opposite-direction-run' }]
  }
));

for (const [phraseIndex, phrase] of rtlPhrases.entries()) {
  for (const [tokenIndex, token] of technicalTokens.entries()) {
    const placement = (phraseIndex + tokenIndex) % 3;
    const withoutPeriod = phrase.text.replace(/[.۔]$/u, '');
    const text = placement === 0
      ? `${token.text}، ${phrase.text}`
      : placement === 1
        ? `${withoutPeriod}؛ ${token.text} و سپس ادامه دهید.`
        : `${withoutPeriod}: ${token.text}.`;
    fixtures.push(makeFixture(
      `${phrase.language}-technical-${String(phraseIndex + 1).padStart(2, '0')}-${String(tokenIndex + 1).padStart(2, '0')}`,
      `RTL ${phrase.language} prose with a ${token.tags[0]} token in ${['leading', 'middle', 'trailing'][placement]} position.`,
      text,
      'rtl',
      [phrase.language, 'mixed', ...token.tags, `${['leading', 'middle', 'trailing'][placement]}-technical`],
      { nativeSpeakerReviewed: phrase.nativeSpeakerReviewed ?? false }
    ));
  }
}

const rtlTerms = ['کتاب', 'سلام', 'کاربر', 'العربية', 'مرحبا', 'עברית', 'שלום', 'کتابچہ', 'پښتو', 'کوردی'];
for (const [phraseIndex, phrase] of englishPhrases.entries()) {
  for (const [termIndex, term] of rtlTerms.entries()) {
    const placement = (phraseIndex + termIndex) % 3;
    const withoutPeriod = phrase.replace(/\.$/u, '');
    const text = placement === 0
      ? `${term} is the localized term. ${phrase}`
      : placement === 1
        ? `${withoutPeriod}; the localized term is ${term}.`
        : `${withoutPeriod}: “${term}”.`;
    fixtures.push(makeFixture(
      `en-rtl-term-${String(phraseIndex + 1).padStart(2, '0')}-${String(termIndex + 1).padStart(2, '0')}`,
      `English-majority prose with an RTL term in ${['leading', 'middle', 'trailing'][placement]} position.`,
      text,
      'ltr',
      ['en', 'mixed', 'rtl-term', `${['leading', 'middle', 'trailing'][placement]}-rtl`]
    ));
  }
}

const structuredCases = [
  ['markdown-heading-fa', '# راهنمای نصب برنامه', 'rtl', ['markdown', 'heading', 'fa']],
  ['markdown-list-fa', '- مرحله اول\n- مرحله دوم', 'rtl', ['markdown', 'list', 'fa']],
  ['markdown-task-fa', '- [x] آزمایش کامل شد', 'rtl', ['markdown', 'task-list', 'fa']],
  ['markdown-quote-fa', '> نتیجه نهایی تأیید شد', 'rtl', ['markdown', 'blockquote', 'fa']],
  ['markdown-link-fa', 'برای جزئیات [راهنما](https://example.com) را باز کنید.', 'rtl', ['markdown', 'link', 'fa']],
  ['markdown-code-fa', 'دستور `pnpm install` را اجرا کنید.', 'rtl', ['markdown', 'inline-code', 'fa']],
  ['markdown-code-leading-fa', '`pnpm install` را برای نصب برنامه اجرا کنید.', 'rtl', ['markdown', 'inline-code', 'leading-code', 'fa']],
  ['markdown-code-trailing-fa', 'فایل اصلی در `src/index.ts` قرار دارد.', 'rtl', ['markdown', 'inline-code', 'trailing-code', 'fa']],
  ['markdown-code-multiple-fa', 'دستور `pnpm install` را اجرا و سپس `pnpm test` را بررسی کنید.', 'rtl', ['markdown', 'inline-code', 'multiple-code', 'fa']],
  ['markdown-fence-en', '```ts\nconst value = 42;\n```', 'ltr', ['markdown', 'code-fence', 'code']],
  ['markdown-fence-incomplete-fa', '```ts\nconst value = 42;\n\nتوضیح هنوز ادامه دارد', 'rtl', ['markdown', 'incomplete-stream', 'code-fence', 'fa']],
  ['markdown-table-fa', '| نام | مقدار |\n| --- | --- |\n| نسخه | جدید |', 'rtl', ['markdown', 'table', 'fa']],
  ['markdown-nested-list-fa', '- مرحله اول\n  - جزئیات مرحله اول\n  - نتیجه نهایی', 'rtl', ['markdown', 'nested-list', 'fa']],
  ['markdown-footnote-fa', 'این نتیجه تأیید شده است.[^1]\n\n[^1]: گزارش آزمایش کامل است.', 'rtl', ['markdown', 'footnote', 'fa']],
  ['citation-fa', 'طبق گزارش پژوهش [1] نتیجه نهایی تأیید شد.', 'rtl', ['fa', 'citation', 'brackets']],
  ['brackets-fa', '(نسخه جدید) اکنون آماده است.', 'rtl', ['fa', 'brackets']],
  ['quotes-he', 'ההודעה “מוכנה” לפרסום.', 'rtl', ['he', 'quotes']],
  ['digits-persian', 'نسخه ۲٫۱ در تاریخ ۱۴۰۵/۰۴/۲۷ آماده شد.', 'rtl', ['fa', 'persian-digits', 'date']],
  ['digits-arabic', 'الإصدار ٢٫١ جاهز الآن.', 'rtl', ['ar', 'arabic-indic-digits']],
  ['display-math-dollar-lf', 'سلام $$\nx = y\n$$ تمام', 'rtl', ['fa', 'math', 'multiline']],
  ['display-math-dollar-crlf', 'سلام $$\r\nx = y\r\n$$ تمام', 'rtl', ['fa', 'math', 'multiline', 'crlf']],
  ['display-math-bracket-lf', 'سلام \\[\nx = y\n\\] تمام', 'rtl', ['fa', 'math', 'multiline']],
  ['digits-latin-en', 'Version 2.1 is ready on 2026-07-18.', 'ltr', ['en', 'latin-digits', 'date']],
  ['emoji-fa', '✅ عملیات با موفقیت انجام شد.', 'rtl', ['fa', 'emoji']],
  ['combining-he', 'שָׁלוֹם וברוכים הבאים.', 'rtl', ['he', 'combining-marks']],
  ['zwnj-fa', 'می‌توان این گزینه را فعال کرد.', 'rtl', ['fa', 'zwnj']],
  ['zwj-emoji-en', 'The family emoji 👨‍👩‍👧‍👦 remains intact.', 'ltr', ['en', 'zwj', 'emoji']],
  ['math-fa', 'نتیجه معادله x² + y² = z² درست است.', 'rtl', ['fa', 'math']],
  ['html-fragment-en', '<span>سلام</span> appears in the example.', 'ltr', ['en', 'html', 'mixed']],
  ['security-rlo-fa', 'نتیجه نهایی \u202Eتأیید شد.', 'rtl', ['fa', 'directional-control', 'security', 'rlo']],
  ['security-isolate-en', 'The value is \u2067سلام\u2069 in this example.', 'ltr', ['en', 'directional-control', 'security', 'isolate']],
  ['security-zws-en', 'The file name is safe\u200Bname.txt in this example.', 'ltr', ['en', 'zero-width-space', 'security']],
  ['malformed-markdown-fa', '**نتیجه نهایی هنوز آماده است.', 'rtl', ['fa', 'markdown', 'malformed']],
  ['long-fa', `React ${'این سامانه پیام را به‌درستی پردازش می‌کند و '.repeat(100)}پایان.`, 'rtl', ['fa', 'long', 'performance']]
] as const;

const expectedSecurityCodes = new Map<string, string[]>([
  ['combining-he', []],
  ['zwnj-fa', []],
  ['security-rlo-fa', ['BIDI_OVERRIDE_CONTROL', 'BIDI_UNCLOSED_EMBEDDING']],
  ['security-isolate-en', ['BIDI_ISOLATE_CONTROL', 'BIDI_POP_CONTROL']],
  ['security-zws-en', ['HIDDEN_ZERO_WIDTH_SPACE']]
]);

for (const [id, text, expected, tags] of structuredCases) {
  const securityCodes = expectedSecurityCodes.get(id);
  fixtures.push(makeFixture(
    id,
    `Curated ${tags.join(', ')} regression case.`,
    text,
    expected,
    [...tags],
    securityCodes === undefined ? {} : { expectedSecurityCodes: securityCodes }
  ));
}

const siblingSeedDirectory = resolve('corpus', 'v1.3-her-seeds');
const importedPolicyOverrides = new Map<string, Pick<ReviewedSiblingSeed, 'expected' | 'expectedIsolations'>>([
  // The imported expectations described older fragmented numeric isolates.
  // Review compact numeric units explicitly; keep the original sibling seeds.
  ['v13-ar-arabic-numeral-003', {
    expected: 'rtl', expectedIsolations: [{ text: '٧٥٪', direction: 'ltr', kind: 'number' }]
  }],
  ['v13-fa-persian-numeral-003', {
    expected: 'rtl', expectedIsolations: [{ text: '۲۰٪', direction: 'ltr', kind: 'number' }]
  }],
  ['v13-fa-persian-numeral-004', {
    expected: 'rtl', expectedIsolations: [{ text: '۹۹٬۰۰۰', direction: 'ltr', kind: 'number' }]
  }],
  // Slash dates and clock times are one number under UAX #9 W4. Separate
  // isolates showed `۱۴۰۴/۰۴/۲۵` in reverse field order in RTL paragraphs.
  ['v13-ar-arabic-numeral-002', {
    expected: 'rtl', expectedIsolations: [{ text: '١٤/٥/٢٠٢٦', direction: 'ltr', kind: 'number' }]
  }],
  ['v13-fa-persian-numeral-002', {
    expected: 'rtl', expectedIsolations: [{ text: '۱۴۰۴/۰۴/۲۵', direction: 'ltr', kind: 'number' }]
  }],
  ['v13-edge-mixed-numerals-001', {
    expected: 'ltr',
    expectedIsolations: [
      { text: '2026/04/25', direction: 'ltr', kind: 'path' },
      { text: 'یا', direction: 'rtl', kind: 'opposite-direction-run' },
      { text: '۱۴۰۴/۰۴/۲۵', direction: 'ltr', kind: 'number' }
    ]
  }],
  ['v13-edge-mixed-numerals-002', {
    expected: 'rtl',
    expectedIsolations: [
      { text: 'Time', direction: 'ltr', kind: 'opposite-direction-run' },
      { text: '9:00am', direction: 'ltr', kind: 'number' },
      { text: '٩:٠٠', direction: 'ltr', kind: 'number' }
    ]
  }],
  // "npm package" is a descriptive LTR phrase, not a recognizable command.
  ['v13-fa-mixed-en-fa-005', {
    expected: 'rtl',
    expectedIsolations: [
      { text: 'npm package', direction: 'ltr', kind: 'opposite-direction-run' },
      { text: 'https://npmjs.com/package/foo', direction: 'ltr', kind: 'url' }
    ]
  }],
  // Whitespace-joined LTR words and version numbers are one semantic phrase.
  // Keeping them in separate isolates reverses their visual order in RTL.
  ['v13-ar-mixed-en-ar-002', {
    expected: 'rtl',
    expectedIsolations: [
      { text: 'React 19', direction: 'ltr', kind: 'opposite-direction-run' },
      { text: 'Facebook', direction: 'ltr', kind: 'opposite-direction-run' }
    ]
  }],
  ['v13-fa-mixed-en-fa-002', {
    expected: 'rtl',
    expectedIsolations: [
      { text: 'React 19', direction: 'ltr', kind: 'opposite-direction-run' }
    ]
  }],
  // Docker is technical evidence. The surrounding Hebrew phrase remains the
  // natural-language base; the imported seed counted the product name as prose.
  ['v13-he-mixed-en-he-002', {
    expected: 'rtl',
    expectedIsolations: [
      { text: 'Docker container', direction: 'ltr', kind: 'opposite-direction-run' }
    ]
  }],
  ['v13-he-mixed-en-he-003', {
    expected: 'rtl',
    expectedIsolations: [
      { text: 'React 19', direction: 'ltr', kind: 'opposite-direction-run' }
    ]
  }]
]);
const siblingSeedFiles = (await readdir(siblingSeedDirectory))
  .filter((file) => file.endsWith('.json'))
  .sort();
let siblingSeedCount = 0;
for (const file of siblingSeedFiles) {
  const seeds = JSON.parse(await readFile(resolve(siblingSeedDirectory, file), 'utf8')) as ReviewedSiblingSeed[];
  for (const seed of seeds) {
    const policy = importedPolicyOverrides.get(seed.id) ?? seed;
    fixtures.push(makeFixture(
      seed.id,
      seed.description,
      seed.text,
      policy.expected,
      seed.tags,
      {
        curation: 'imported-comparison-corpus',
        // Same-direction technical wrappers are unnecessary in a wholly LTR
        // scope. Normalize legacy seed labels to the default no-op contract.
        expectedIsolations: needsBidiIntervention(seed.text)
          ? policy.expectedIsolations
          : []
      }
    ));
    siblingSeedCount += 1;
  }
}
if (siblingSeedCount !== 196) {
  throw new Error(`Expected 196 reviewed v1.3-Her seeds; received ${siblingSeedCount}.`);
}

for (const [index, token] of technicalTokens.entries()) {
  fixtures.push(makeFixture(
    `neutral-technical-${String(index + 1).padStart(2, '0')}`,
    `A standalone ${token.tags[0]} token contains no natural-language direction evidence.`,
    token.text,
    'neutral',
    ['neutral', 'technical-only', ...token.tags]
  ));
}

for (const [index, text] of ['...', '—', '()[]{}', '✅🚀', '123456', '۱۲۳۴۵۶', '٢٣٤٥٦', '14:30', '2026-07-18', '+1 (555) 010-0200'].entries()) {
  fixtures.push(makeFixture(
    `neutral-symbols-${String(index + 1).padStart(2, '0')}`,
    'Neutral-only punctuation, symbols, emoji, or numeric content.',
    text,
    'neutral',
    ['neutral', 'symbols-or-numbers']
  ));
}

const ids = new Set(fixtures.map((fixture) => fixture.id));
if (ids.size !== fixtures.length) throw new Error('Corpus generator produced duplicate fixture IDs.');
if (fixtures.length < 300) throw new Error(`Corpus generator produced only ${fixtures.length} fixtures.`);

const serialized = `${JSON.stringify(fixtures, null, 2)}\n`;
const rootCorpus = resolve('corpus', 'cases.json');
const cliCorpus = resolve('packages', 'cli', 'corpus', 'cases.json');
if (process.argv.includes('--check')) {
  // The representations below derive from this file, so a stale copy would
  // otherwise pass every later comparison.
  for (const path of [rootCorpus, cliCorpus]) {
    if (await readFile(path, 'utf8') !== serialized) throw new Error(`${path} is stale. Run pnpm corpus:generate.`);
  }
  console.log(`Canonical corpus is reproducible (${fixtures.length} fixtures).`);
} else {
  await mkdir(resolve('packages', 'cli', 'corpus'), { recursive: true });
  await writeFile(rootCorpus, serialized, 'utf8');
  await writeFile(cliCorpus, serialized, 'utf8');
  await copyFile(
    resolve(siblingSeedDirectory, 'LICENSE-APACHE-2.0.txt'),
    resolve('packages', 'cli', 'corpus', 'LICENSE-APACHE-2.0.txt')
  );
  console.log(`Generated ${fixtures.length} deterministic corpus fixtures in both release locations.`);
}
