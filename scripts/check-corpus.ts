import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import type { ValidateFunction } from 'ajv';
import {
  detectDirection,
  findTechnicalTokenRanges,
  planInlineIsolation,
  scanBidiSecurity
} from '../packages/core/src/index.js';

type Case = {
  id: string;
  text: string;
  expected: 'ltr' | 'rtl' | 'neutral';
  expectedVisualOrderRightToLeft?: number[];
  expectedVisualOrderLeftToRight?: number[];
  expectedIsolations?: Array<{ text: string; direction: 'ltr' | 'rtl' | 'auto'; kind: string }>;
  expectedSecurityCodes?: string[];
  words?: string[];
  tags: string[];
  curation: 'user-provided' | 'authored-template-matrix' | 'imported-comparison-corpus';
  nativeSpeakerReviewed: boolean;
};

const path = resolve('corpus/cases.json');
const cases = JSON.parse(await readFile(path, 'utf8')) as Case[];
const packagedCases = JSON.parse(await readFile(resolve('packages/cli/corpus/cases.json'), 'utf8')) as Case[];
const schema = JSON.parse(await readFile(resolve('corpus/fixture.schema.json'), 'utf8')) as object;
const ajv = new Ajv2020({ allErrors: true, strict: true });
const validateFixture: ValidateFunction<unknown> = ajv.compile(schema);
let failed = 0;

if (!Array.isArray(cases) || cases.length < 300) {
  console.error(`Corpus must contain at least 300 fixtures; received ${Array.isArray(cases) ? cases.length : 0}.`);
  process.exit(1);
}

if (cases[0]?.id !== 'fa-flagship-001') {
  failed += 1;
  console.error('Fixture #001 must be fa-flagship-001.');
}

const ids = new Set<string>();
// Keep non-language groups (edge, neutral, Markdown, etc.) separate. A tag
// describes the fixture collection, not an inferred language or dialect.
const metrics = new Map<string, {
  cases: number; neutral: number; directionErrors: number; reviewed: number; foreignFaSuffix: number;
  isolationCases: number; isolationErrors: number; securityCases: number; securityErrors: number;
}>();

if (JSON.stringify(cases) !== JSON.stringify(packagedCases)) {
  failed += 1;
  console.error('packages/cli/corpus/cases.json is out of sync with corpus/cases.json');
}

for (const item of cases) {
  const fixtureId = item.id;
  if (!validateFixture(item)) {
    failed += 1;
    console.error(`${fixtureId || '<missing-id>'}: schema validation failed: ${ajv.errorsText(validateFixture.errors)}`);
    continue;
  }
  if (ids.has(item.id)) {
    failed += 1;
    console.error(`${item.id}: duplicate fixture ID`);
    continue;
  }
  ids.add(item.id);
  const validVisualOrder = item.expectedVisualOrderRightToLeft === undefined
    || (Array.isArray(item.expectedVisualOrderRightToLeft)
      && item.expectedVisualOrderRightToLeft.every((value) => Number.isInteger(value) && value >= 1));
  const validLeftToRightOrder = item.expectedVisualOrderLeftToRight === undefined
    || (Array.isArray(item.expectedVisualOrderLeftToRight)
      && item.expectedVisualOrderLeftToRight.every((value) => Number.isInteger(value) && value >= 1));
  const validIsolations = item.expectedIsolations === undefined
    || (Array.isArray(item.expectedIsolations)
      && item.expectedIsolations.every((isolation) => typeof isolation.text === 'string'
        && ['ltr', 'rtl', 'auto'].includes(isolation.direction)
        && typeof isolation.kind === 'string'));
  if (!item.id || typeof item.text !== 'string' || !item.tags?.length
    || !['ltr', 'rtl', 'neutral'].includes(item.expected)
    || !validVisualOrder || !validLeftToRightOrder || !validIsolations) {
    failed += 1;
    console.error(`${item.id ?? '<missing-id>'}: fixture shape is invalid`);
    continue;
  }
  const group = item.tags[0]!;
  const counts = metrics.get(group) ?? {
    cases: 0, neutral: 0, directionErrors: 0, reviewed: 0, foreignFaSuffix: 0,
    isolationCases: 0, isolationErrors: 0, securityCases: 0, securityErrors: 0
  };
  metrics.set(group, counts);
  counts.cases += 1;
  if (group !== 'fa' && item.tags.includes('middle-technical') && item.text.endsWith('و سپس ادامه دهید.')) {
    counts.foreignFaSuffix += 1;
  }
  if (item.nativeSpeakerReviewed) counts.reviewed += 1;
  if (item.expected === 'neutral') counts.neutral += 1;
  const actual = detectDirection(item.text, { strategy: 'content-majority', fallback: 'neutral' });
  if (actual !== item.expected) {
    counts.directionErrors += 1;
    failed += 1;
    console.error(`${item.id}: expected ${item.expected}, received ${actual}`);
  }
  if (item.expectedVisualOrderRightToLeft && item.words
    && item.expectedVisualOrderRightToLeft.length !== item.words.length) {
    failed += 1;
    console.error(`${item.id}: visual-order fixture length does not match words`);
  }
  if (item.expectedVisualOrderLeftToRight && item.words
    && item.expectedVisualOrderLeftToRight.length !== item.words.length) {
    failed += 1;
    console.error(`${item.id}: left-to-right visual-order fixture length does not match words`);
  }
  for (const positions of [item.expectedVisualOrderRightToLeft, item.expectedVisualOrderLeftToRight]) {
    if (positions && positions.some((position, index) => position !== index + 1)) {
      failed += 1;
      console.error(`${item.id}: numbered visual order must be the complete logical 1..N sequence`);
    }
  }
  const isolationPlans = planInlineIsolation(item.text, actual === 'neutral' ? 'ltr' : actual);
  for (const range of findTechnicalTokenRanges(item.text)) {
    // A complete fenced block is one semantic technical region even though
    // the fixture's numbered-word view intentionally tokenizes its lines.
    if (range.kind === 'code' && /[\r\n]/u.test(range.text)) continue;
    // A technical identifier can be part of a larger semantic LTR phrase,
    // e.g. "npm package" is descriptive prose, not a shell command. Validate
    // the final isolated atom against numbering instead of requiring every
    // internal technical subrange to be a separately numbered word.
    const numberedPhrase = isolationPlans.some((plan) => item.words?.includes(plan.text)
      && plan.start <= range.start && plan.end >= range.end);
    if (!item.words?.includes(range.text) && !numberedPhrase) {
      failed += 1;
      console.error(`${item.id}: technical span must be one semantic numbered token: ${range.text}`);
    }
  }
  if (item.expectedIsolations) {
    counts.isolationCases += 1;
    const actualIsolations = isolationPlans.map((plan) => ({
      text: plan.text,
      direction: plan.direction,
      kind: plan.kind
    }));
    if (JSON.stringify(actualIsolations) !== JSON.stringify(item.expectedIsolations)) {
      failed += 1;
      counts.isolationErrors += 1;
      console.error(`${item.id}: isolation plan mismatch: expected ${JSON.stringify(item.expectedIsolations)}, received ${JSON.stringify(actualIsolations)}`);
    }
  }
  if (item.expectedSecurityCodes) {
    counts.securityCases += 1;
    const codes = new Set(scanBidiSecurity(item.text).findings.map((finding) => finding.code));
    const expected = new Set(item.expectedSecurityCodes);
    const missing = [...expected].filter((code) => !codes.has(code));
    const extra = [...codes].filter((code) => !expected.has(code));
    if (missing.length || extra.length) {
      counts.securityErrors += 1;
      failed += 1;
      console.error(`${item.id}: security codes missing=${JSON.stringify(missing)} extra=${JSON.stringify(extra)}`);
    }
  }
}

console.log('Corpus by primary tag (logical checks only, no rendered glyph or clipboard measurements):');
console.table(Object.fromEntries([...metrics].sort(([a], [b]) => a.localeCompare(b))));
console.log(`Distinct source strings: ${new Set(cases.map((item) => item.text)).size} of ${cases.length} fixtures.`);

if (failed > 0) {
  process.exitCode = 1;
} else {
  const nativeReviewed = cases.filter((item) => item.nativeSpeakerReviewed).length;
  console.log(`Corpus passed: ${cases.length} cases (${nativeReviewed} native-speaker-reviewed; ${cases.length - nativeReviewed} technically reviewed or user-provided cases).`);
}
