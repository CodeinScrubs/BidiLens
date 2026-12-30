import { classifyBidiStrongCharacter, classifyCharacter } from './classify.js';
import { directionFromLetters } from './letters.js';
import { boundedNumberOption, requireText } from './options.js';
import { COMMAND_PROSE_PATTERN, isCommandArgument } from './commands.js';
import { CURRENCY_SYMBOL_RANGES, NATURAL_LETTER_RANGES, NUMBER_CATEGORY_RANGES } from './generated/bidi-ranges.js';
import { ACRONYM_MAXIMUM_LENGTH } from './capitals.js';
import { hasRtlGrammar } from './grammar.js';
import { isolateScope } from './isolate-scope.js';
import { DEFAULT_PARAGRAPH_SEPARATOR_SOURCE } from './paragraph.js';
import { unicodeClassRanges } from './unicode-ranges.js';
import type {
  DetectionOptions,
  Direction,
  ParagraphAnalysis,
  StrongCharacterCounts,
  TextAnalysis
} from './types.js';

export interface TechnicalTokenRange {
  text: string;
  start: number;
  end: number;
  kind: 'code' | 'url' | 'email' | 'path' | 'version' | 'hash' | 'identifier' | 'number' | 'command' | 'math' | 'html';
}

const DEFAULT_OPTIONS: Required<DetectionOptions> = {
  strategy: 'content-majority',
  fallback: 'neutral',
  inheritedDirection: 'ltr',
  minimumStrongCharacters: 1,
  majorityThreshold: 0.5,
  excludeTechnicalTokens: true,
  technicalIdentifiers: []
};

export const DEFAULT_TECHNICAL_IDENTIFIERS = Object.freeze([
  'ai', 'api', 'anthropic', 'chatgpt', 'claude', 'cli', 'codex', 'copilot', 'cursor',
  'deepseek', 'electron', 'gemini', 'github', 'gitlab', 'grok', 'huggingface',
  'javascript', 'json', 'llama', 'markdown', 'mistral', 'node', 'npm', 'openai',
  'python', 'qwen', 'react', 'rust', 'svelte', 'typescript', 'url', 'version',
  'vscode', 'vue', 'web', 'webpack', 'yaml',
  'angular', 'astro', 'chrome', 'docker', 'esbuild', 'eslint', 'firefox',
  'kubernetes', 'kubectl', 'nuxt', 'playwright', 'pnpm', 'preact', 'remix',
  'rollup', 'safari', 'stencil', 'storybook', 'tailwind', 'turbopack', 'vite',
  'vitest'
] as const);
const KNOWN_TECHNICAL_TOKENS = new Set<string>(DEFAULT_TECHNICAL_IDENTIFIERS);
const NUMERIC_VALUE = '[0-9\\u0660-\\u0669\\u06F0-\\u06F9]+(?:[.,\\u066B\\u066C][0-9\\u0660-\\u0669\\u06F0-\\u06F9]+)*';
// Match compact numeric boundaries against the same Unicode version as the
// direction classifier, even when the host's property escapes use older UCD.
const NUMERIC_ADJACENT = '[' + unicodeClassRanges(NATURAL_LETTER_RANGES) + unicodeClassRanges(NUMBER_CATEGORY_RANGES) + '_]';
const NUMERIC_CANDIDATE = new RegExp('(?<!' + NUMERIC_ADJACENT + ')[+-]?' + NUMERIC_VALUE, 'gu');
const NUMBER_RANGE_SUFFIX = new RegExp('[-–][+-]?' + NUMERIC_VALUE + '(?!' + NUMERIC_ADJACENT + ')', 'uy');
const NUMERIC_BOUNDARY = new RegExp(NUMERIC_ADJACENT, 'u');
const NUMERIC_SYMBOL = new RegExp('[' + unicodeClassRanges(CURRENCY_SYMBOL_RANGES) + '%\u066A]', 'u');
// One separator inside a digit sequence. UAX #9 W4 keeps `10:30`, `3:1`, and
// `۱۴۰۵/۰۱/۰۲` as one number; isolating each side separately reverses them.
const DIGIT_SEQUENCE = /[0-9\u0660-\u0669\u06F0-\u06F9]+(?:[.,:/\u2044\u066B\u066C][0-9\u0660-\u0669\u06F0-\u06F9]+)*/gu;
const COMMAND = new RegExp(
  '\\b(npm|pnpm|yarn|npx|git|pip|python|node|cargo|go|docker|kubectl)'
  + `((?:[ \\t]+(?!(?:${COMMAND_PROSE_PATTERN})[.:]*(?![@./\\\\A-Za-z0-9_:=+-]))`
  + '(?:--?[A-Za-z0-9_-]+|[@./\\\\A-Za-z0-9_:=+-]+|\'[^\'\\r\\n]*\'|"[^"\\r\\n]*"))+)',
  'gu'
);
const CUSTOM_TECHNICAL_IDENTIFIER_CACHE = new WeakMap<readonly string[], ReadonlySet<string>>();

function normalizeOptions(options: DetectionOptions = {}): Required<DetectionOptions> {
  const strategy = options.strategy ?? DEFAULT_OPTIONS.strategy;
  const majorityStrategy = strategy === 'content-majority'
    || strategy === 'semantic-dominant'
    || strategy === 'majority';
  return {
    strategy,
    fallback: options.fallback ?? options.inheritedDirection ?? DEFAULT_OPTIONS.fallback,
    inheritedDirection: options.inheritedDirection ?? DEFAULT_OPTIONS.inheritedDirection,
    minimumStrongCharacters: boundedNumberOption(
      'minimumStrongCharacters',
      options.minimumStrongCharacters,
      DEFAULT_OPTIONS.minimumStrongCharacters,
      1,
      Number.POSITIVE_INFINITY
    ),
    majorityThreshold: boundedNumberOption(
      'majorityThreshold',
      options.majorityThreshold,
      DEFAULT_OPTIONS.majorityThreshold,
      0.5,
      1
    ),
    // Compatibility/strict first-strong modes must see the real first strong
    // character (including a leading technical identifier), like dir="auto".
    excludeTechnicalTokens: options.excludeTechnicalTokens ?? majorityStrategy,
    technicalIdentifiers: options.technicalIdentifiers ?? DEFAULT_OPTIONS.technicalIdentifiers
  };
}

function addRange(
  ranges: TechnicalTokenRange[],
  text: string,
  start: number,
  end: number,
  kind: TechnicalTokenRange['kind']
): void {
  if (end > start) ranges.push({ text: text.slice(start, end), start, end, kind });
}

function addMatches(
  text: string,
  ranges: TechnicalTokenRange[],
  expression: RegExp,
  kind: TechnicalTokenRange['kind'],
  group = 0
): void {
  expression.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = expression.exec(text)) !== null) {
    const value = match[group];
    if (value === undefined) continue;
    const start = match.index + match[0].indexOf(value);
    addRange(ranges, text, start, start + value.length, kind);
  }
}

/** Scan each numeric candidate once; required suffixes must not restart at
 * every group separator of a long number without a currency/percent/range. */
function addCompactNumericRanges(text: string, ranges: TechnicalTokenRange[]): TechnicalTokenRange[] {
  const plain: TechnicalTokenRange[] = [];
  const characterAt = (index: number): string => {
    const point = text.codePointAt(index);
    return point === undefined ? '' : String.fromCodePoint(point);
  };
  const characterBefore = (index: number): string => {
    const previous = text.charCodeAt(index - 1);
    const high = text.charCodeAt(index - 2);
    const paired = previous >= 0xdc00 && previous <= 0xdfff && high >= 0xd800 && high <= 0xdbff;
    return characterAt(paired ? index - 2 : index - 1);
  };
  for (const match of text.matchAll(NUMERIC_CANDIDATE)) {
    const start = match.index;
    const end = start + match[0].length;
    // Preserve the old partial-number boundary behavior before a letter:
    // `1,000x` recognizes `1`, not the invalid trailing group `000x`.
    const separator = Math.max(...['.', ',', '\u066B', '\u066C'].map((value) => match[0].lastIndexOf(value)));
    const plainEnd = NUMERIC_BOUNDARY.test(characterAt(end)) ? (separator < 0 ? start : start + separator) : end;
    if (plainEnd > start) {
      addRange(plain, text, start, plainEnd, 'number');
      const before = characterBefore(start);
      if (NUMERIC_SYMBOL.test(before) && !NUMERIC_BOUNDARY.test(characterBefore(start - before.length))) {
        addRange(ranges, text, start - before.length, plainEnd, 'number');
      }
    }
    const after = characterAt(end);
    if (NUMERIC_SYMBOL.test(after) && !NUMERIC_BOUNDARY.test(characterAt(end + after.length))) {
      addRange(ranges, text, start, end + after.length, 'number');
    }
    if (after === '-' || after === '–') {
      NUMBER_RANGE_SUFFIX.lastIndex = end;
      const suffix = NUMBER_RANGE_SUFFIX.exec(text);
      if (suffix) addRange(ranges, text, start, end + suffix[0].length, 'number');
    }
  }
  return plain;
}

/**
 * Adds inline `$...$` / `\(...\)` and display `$$...$$` / `\[...\]`
 * math ranges in one forward pass. Only display math may span CR/LF.
 * A combined lazy regular expression restarts its search after every unmatched
 * `\(` opener, which makes adversarial input quadratic.
 */
function addMathRanges(text: string, ranges: TechnicalTokenRange[]): void {
  let i = 0;
  const scanned: Record<string, number> = { '$': -1, '$$': -1, '\\)': -1, '\\]': -1 };
  while (i < text.length) {
    const p = text[i] === '\\' && text[i + 1] === '(';
    const b = text[i] === '\\' && text[i + 1] === '[';
    // Consume escaped characters in pairs, including escaped dollar signs.
    if (text[i] === '\\' && !p && !b) { i += 2; continue; }
    const d = text[i] === '$'
      ? (text[i + 1] === '$' ? '$$' : '$')
      : (p ? '\\)' : b ? '\\]' : '');
    if (!d || i < scanned[d]!) { i++; continue; }
    if (d === '$' && (i + 1 === text.length || /\s/u.test(text[i + 1]!))) { i++; continue; }

    const display = d === '$$' || b;
    let e = i + (p || b ? 2 : d.length);
    while (e < text.length
      && (display || (text[e] !== '\r' && text[e] !== '\n'))
      && !text.startsWith(d, e)) {
      e += text[e] === '\\' && e + 1 < text.length && !/[\r\n]/u.test(text[e + 1]!) ? 2 : 1;
    }

    if (text.startsWith(d, e) && (d !== '$' || e > i + 1)) {
      if (d === '$' && (/\s/u.test(text[e - 1]!) || /[0-9\u0660-\u0669\u06F0-\u06F9]/u.test(text[e + 1] ?? ''))) {
        // A price or invalid closing boundary must not swallow intervening
        // prose. Reconsider this delimiter as a new opener (e.g. $10 ... $x$).
        i = e;
        continue;
      }
      addRange(ranges, text, i, e + d.length, 'math');
      i = e + d.length;
    } else {
      // Remember failed scans per delimiter, so repeated unmatched openers
      // cannot rescan the same suffix quadratically.
      scanned[d] = e;
      i++;
    }
  }
}

function trimTechnicalPunctuation(value: string): string {
  let end = value.length;
  while (end > 0 && /[.,;:!?،؛؟。।۔]/u.test(value[end - 1]!)) end -= 1;
  return end === value.length ? value : value.slice(0, end);
}

function trimUrlSuffix(value: string): string {
  const balance: Record<string, number> = { ')': 0, ']': 0, '}': 0 };
  const closer: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
  for (const character of value) {
    if (closer[character]) balance[closer[character]!]! += 1;
    else if (character in balance) balance[character]! -= 1;
  }
  let end = value.length;
  while (end > 0) {
    const character = value[end - 1]!;
    if (/[.,;:!?،؛؟。।۔]/u.test(character)) end -= 1;
    else if (character in balance && balance[character]! < 0) { balance[character]! += 1; end -= 1; }
    else break;
  }
  return value.slice(0, end);
}

/** Failed domain/path candidates cannot restart at every character of a lexical run. */
function addEmailAndRelativePathRanges(text: string, ranges: TechnicalTokenRange[]): void {
  // Retain the legacy Unicode simple-fold and word-boundary semantics without
  // restarting a failed domain match at each character of a lexical run.
  const emailWord = /[A-Za-z0-9_]/iu;
  for (const match of text.matchAll(/[A-Za-z0-9._%+@-]+/giu)) {
    const value = match[0];
    let localStart = 0;
    for (let at = 0; at < value.length; at += 1) {
      if (value[at] !== '@') continue;
      while (localStart < at) {
        const before = localStart > 0 ? value[localStart - 1] : text[match.index - 1];
        if (emailWord.test(before ?? '') !== emailWord.test(value[localStart]!)) break;
        localStart += 1;
      }
      let cursor = at + 1;
      let dot = -1;
      let candidate = -1;
      let alphabetic = false;
      while (cursor < value.length && /[A-Za-z0-9.-]/iu.test(value[cursor]!)) {
        const character = value[cursor]!;
        if (character === '.') { dot = cursor; alphabetic = true; }
        else if (!/[A-Za-z]/iu.test(character)) alphabetic = false;
        cursor += 1;
        if (alphabetic && dot > at + 1 && cursor - dot - 1 >= 2 && !emailWord.test(value[cursor] ?? '')) candidate = cursor;
      }
      const matched = localStart < at && candidate > 0;
      if (matched) addRange(ranges, text, match.index + localStart, match.index + candidate, 'email');
      // A matched domain is already consumed. Reusing it as the next local
      // part creates overlapping emails and widens a@b.com@c.de into one token.
      localStart = matched ? candidate : at + 1;
      at = cursor - 1;
    }
  }
  for (const match of text.matchAll(/[A-Za-z0-9_.\\/-]+/gu)) {
    const value = match[0];
    let start = 0;
    const append = (end: number): void => {
      while (start < end && !/[A-Za-z0-9_]/u.test(value[start]!)) start += 1;
      while (end > start && !/[A-Za-z0-9_]/u.test(value[end - 1]!)) end -= 1;
      // Leading non-word components such as `.\` are outside the legacy
      // word-boundary match. Look for a separator within the trimmed segment,
      // not one remembered before its first word. Segments are disjoint, so
      // this additional scan remains linear across the whole lexical run.
      let separator = start;
      while (separator < end && value[separator] !== '/' && value[separator] !== '\\') separator += 1;
      if (separator < end) addRange(ranges, text, match.index + start, match.index + end, 'path');
    };
    for (let index = 0; index < value.length; index += 1) {
      if (value[index] !== '/' && value[index] !== '\\') continue;
      if (index === start || value[index - 1] === '/' || value[index - 1] === '\\') {
        append(index); start = index + 1;
      }
    }
    append(value.length);
  }
}

function addValidatedMatches(
  text: string,
  ranges: TechnicalTokenRange[],
  expression: RegExp,
  kind: TechnicalTokenRange['kind'],
  validate: (value: string) => boolean,
  group = 0
): void {
  expression.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = expression.exec(text)) !== null) {
    const value = match[group];
    if (value === undefined || !validate(value)) continue;
    const start = match.index + match[0].indexOf(value);
    addRange(ranges, text, start, start + value.length, kind);
  }
}

function addNormalizedMatches(
  text: string,
  ranges: TechnicalTokenRange[],
  expression: RegExp,
  kind: TechnicalTokenRange['kind'],
  normalize: (value: string) => string,
  group = 0
): void {
  expression.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = expression.exec(text)) !== null) {
    const original = match[group];
    if (original === undefined) continue;
    const value = normalize(original);
    if (!value) continue;
    const start = match.index + match[0].indexOf(original);
    addRange(ranges, text, start, start + value.length, kind);
  }
}

function isIpv4(value: string): boolean {
  const parts = value.split('.');
  return parts.length === 4 && parts.every((part) => /^\d{1,3}$/u.test(part) && Number(part) <= 255);
}

function isIpv6(value: string): boolean {
  if (!/^[0-9A-F:]+$/iu.test(value) || !value.includes(':')) return false;
  const compression = value.indexOf('::');
  if (compression !== value.lastIndexOf('::')) return false;
  const sides = compression >= 0 ? value.split('::') : [value];
  const groups = sides.flatMap((side) => side ? side.split(':') : []);
  if (!groups.every((group) => /^[0-9A-F]{1,4}$/iu.test(group))) return false;
  return compression >= 0 ? groups.length < 8 : groups.length === 8;
}

function addCodeRanges(text: string, ranges: TechnicalTokenRange[]): void {
  let fence: { marker: '`' | '~'; length: number; start: number } | undefined;
  const closedFences: Array<{ start: number; end: number }> = [];
  let lineStart = 0;
  while (lineStart < text.length) {
    let lineEnd = lineStart;
    while (lineEnd < text.length && text[lineEnd] !== '\r' && text[lineEnd] !== '\n') lineEnd += 1;
    let nextLine = lineEnd;
    if (text[nextLine] === '\r') nextLine += 1;
    if (text[nextLine] === '\n') nextLine += 1;
    const line = text.slice(lineStart, lineEnd);
    if (!fence) {
      const openerMatch = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(line);
      const opener = openerMatch?.[1];
      const info = openerMatch?.[2] ?? '';
      if (opener && !(opener[0] === '`' && info.includes('`'))) fence = {
        marker: opener[0] as '`' | '~',
        length: opener.length,
        start: lineStart
      };
    } else {
      const closer = /^ {0,3}(`+|~+)[ \t]*$/u.exec(line)?.[1];
      if (closer?.[0] === fence.marker && closer.length >= fence.length) {
        closedFences.push({ start: fence.start, end: nextLine });
        fence = undefined;
      }
    }
    lineStart = nextLine;
  }
  // Decide once over the union of all closed spans. Scanning each fence's
  // complementary text separately would be quadratic and would mistake code
  // inside a second standalone fence for prose outside the first.
  let fenceIndex = 0;
  let utf16Index = 0;
  let hasOutsideNaturalText = false;
  for (const character of text) {
    while (fenceIndex < closedFences.length && utf16Index >= closedFences[fenceIndex]!.end) {
      fenceIndex += 1;
    }
    const span = closedFences[fenceIndex];
    const insideFence = span !== undefined && utf16Index >= span.start && utf16Index < span.end;
    if (!insideFence && classifyCharacter(character) !== 'neutral') {
      hasOutsideNaturalText = true;
      break;
    }
    utf16Index += character.length;
  }
  // Standalone fenced code keeps its historical raw-text direction evidence.
  // Parser-aware Markdown adapters force code blocks LTR. Excluding complete
  // fences is useful when surrounding prose—not code literals—must decide the
  // containing raw block's natural direction.
  if (hasOutsideNaturalText) {
    for (const span of closedFences) addRange(ranges, text, span.start, span.end, 'code');
  }

  const lineExpression = /[^\r\n]*/gu;
  let lineMatch: RegExpExecArray | null;
  while ((lineMatch = lineExpression.exec(text)) !== null) {
    const line = lineMatch[0];
    const lineStart = lineMatch.index;
    const runs: Array<{ start: number; length: number }> = [];
    for (let index = 0; index < line.length;) {
      if (line[index] !== '`') {
        index += 1;
        continue;
      }
      const start = index;
      while (index < line.length && line[index] === '`') index += 1;
      runs.push({ start, length: index - start });
    }
    const suffixMaximum = new Array<number>(runs.length + 1).fill(0);
    for (let index = runs.length - 1; index >= 0; index -= 1) {
      suffixMaximum[index] = Math.max(runs[index]!.length, suffixMaximum[index + 1]!);
    }
    let runIndex = 0;
    let cursor = runs[0]?.start ?? 0;
    while (runIndex < runs.length) {
      const opener = runs[runIndex]!;
      const openerEnd = opener.start + opener.length;
      if (cursor >= openerEnd) {
        runIndex += 1;
        cursor = runs[runIndex]?.start ?? 0;
        continue;
      }
      const available = openerEnd - cursor;
      const delimiterLength = Math.min(
        available,
        Math.max(Math.floor(available / 2), suffixMaximum[runIndex + 1]!)
      );
      if (delimiterLength === 0) {
        runIndex += 1;
        cursor = runs[runIndex]?.start ?? 0;
        continue;
      }
      let closingRunIndex = runIndex;
      let closingStart = cursor + delimiterLength;
      if (available - delimiterLength < delimiterLength) {
        closingRunIndex += 1;
        while (closingRunIndex < runs.length
          && runs[closingRunIndex]!.length < delimiterLength) closingRunIndex += 1;
        if (closingRunIndex >= runs.length) {
          runIndex += 1;
          cursor = runs[runIndex]?.start ?? 0;
          continue;
        }
        closingStart = runs[closingRunIndex]!.start;
      }
      const end = closingStart + delimiterLength;
      addRange(ranges, text, lineStart + cursor, lineStart + end, 'code');
      runIndex = closingRunIndex;
      cursor = end;
    }
    if (lineMatch[0].length === 0) lineExpression.lastIndex += 1;
  }
}

function customTechnicalIdentifiers(values: readonly string[]): ReadonlySet<string> {
  const cacheable = Object.isFrozen(values);
  const cached = cacheable ? CUSTOM_TECHNICAL_IDENTIFIER_CACHE.get(values) : undefined;
  if (cached) return cached;
  const identifiers = new Set<string>();
  for (const value of values) {
    if (/^[A-Za-z][A-Za-z0-9_.-]*$/u.test(value)) identifiers.add(value.toLowerCase());
  }
  if (cacheable) CUSTOM_TECHNICAL_IDENTIFIER_CACHE.set(values, identifiers);
  return identifiers;
}

/**
 * Acronyms are short. A longer all-capital word is emphasized prose, not an
 * identifier, and must keep deciding the natural-language base direction.
 */
const OPAQUE_KINDS: ReadonlySet<string> = new Set(['code', 'url', 'email', 'path', 'command', 'math', 'html']);

function isKnownTechnicalWord(value: string, custom: ReadonlySet<string>): boolean {
  const normalized = value.toLowerCase();
  return KNOWN_TECHNICAL_TOKENS.has(normalized) || custom.has(normalized);
}

/**
 * Reports whether capitals are the block's prose style rather than an
 * identifier signal. `PLEASE READ THIS WARNING` is emphasized natural language;
 * the same `API` token inside mixed-case prose is an acronym. Deciding this per
 * block keeps the rule deterministic and needs no dictionary or language model.
 * Code, URLs, paths and formulas are not prose, so their capitals do not vote.
 */
function usesUppercaseProse(text: string, opaque: readonly TechnicalTokenRange[]): boolean {
  let total = 0;
  let capitalized = 0;
  let hasLongCapitalizedWord = false;
  let index = 0;
  // Every candidate is alphabetic, so "contains no lowercase" means all-capital.
  for (const { 0: word, index: start } of text.matchAll(/\b[A-Za-z]{2,}\b/gu)) {
    while (index < opaque.length && opaque[index]!.end <= start) index += 1;
    if (index < opaque.length && opaque[index]!.start <= start) continue;
    total += 1;
    if (/[a-z]/u.test(word)) continue;
    capitalized += 1;
    if (word.length > ACRONYM_MAXIMUM_LENGTH) hasLongCapitalizedWord = true;
  }
  // `HTTP API` is an acronym sequence, not proof of an uppercase prose style.
  // Requiring one long word keeps that short technical phrase excluded while
  // still recognizing natural-language emphasis such as `PLEASE READ THIS`.
  return total > 1 && hasLongCapitalizedWord && capitalized * 2 > total;
}

/**
 * Only tokens starting with an ASCII letter reach this test, so every false
 * exclusion removes LTR evidence and never RTL evidence. An over-broad rule
 * therefore biases mixed blocks toward RTL — the mirror of the failure this
 * project exists to fix — which is why the hyphen is not a signal on its own.
 */
function isTechnicalIdentifier(
  token: string,
  custom: ReadonlySet<string>,
  uppercaseProse: boolean
): boolean {
  if (isKnownTechnicalWord(token, custom)) return true;
  // A hyphenated token is technical when a segment is itself a known technical
  // word (`react-markdown`, `web-app`), not merely because it is hyphenated.
  if (token.includes('-')
    && token.split('-').some((segment) => segment !== '' && isKnownTechnicalWord(segment, custom))) {
    return true;
  }
  // Digits, underscores, and dots are structural identifier syntax.
  return /[0-9_.]/u.test(token)
    || /[a-z][A-Z]/u.test(token)
    || (!uppercaseProse
      && token.length <= ACRONYM_MAXIMUM_LENGTH
      && /^[A-Z]{2,}$/u.test(token));
}

/** Finds ranges that should not decide the natural-language base direction. */
export function findTechnicalTokenRanges(
  text: string,
  technicalIdentifiers: readonly string[] = []
): TechnicalTokenRange[] {
  return scanTechnicalTokens(text, technicalIdentifiers);
}

/** A stream passes one token, and `capitalsAreProse` from the whole block. */
export function scanTechnicalTokens(
  text: string,
  technicalIdentifiers: readonly string[],
  capitalsAreProse?: boolean
): TechnicalTokenRange[] {
  const ranges: TechnicalTokenRange[] = [];
  addCodeRanges(text, ranges);
  // Recognize only complete ASCII word-boundary query literals. Do not execute
  // a regex, guess an arbitrary query language, or absorb adjacent identifiers.
  // Without this boundary, a relative-path match can omit the leading slash.
  addMatches(text, ranges, /(?<![\\\p{L}\p{N}_])\\b[A-Za-z0-9_-]+\\b(?![\\\p{L}\p{N}_])/gu, 'code');
  addMatches(text, ranges, /(?<![\\\p{L}\p{N}_])\[\[:<:\]\][A-Za-z0-9_-]+\[\[:>:\]\](?![\\\p{L}\p{N}_])/gu, 'code');
  addMatches(text, ranges, /<\/?[A-Za-z][^<>\r\n]*>/gu, 'html');
  addMathRanges(text, ranges);

  const urls = /\b(?:https?|ftp):\/\/[^\s<>{}"']+/giu;
  let urlMatch: RegExpExecArray | null;
  while ((urlMatch = urls.exec(text)) !== null) {
    const value = trimUrlSuffix(urlMatch[0]);
    addRange(ranges, text, urlMatch.index, urlMatch.index + value.length, 'url');
  }
  addEmailAndRelativePathRanges(text, ranges);
  addNormalizedMatches(
    text,
    ranges,
    /(?<![\p{L}\p{N}_])(?:[A-Za-z]:[\\/]|\.{0,2}\/|~\/)[^\s<>()\x5B\x5D{}"'“”‘’«»]+/gu,
    'path',
    trimTechnicalPunctuation
  );
  addMatches(text, ranges, /(?<![\w@])@[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*/giu, 'identifier');
  // A standalone chat handle includes its @, but not sentence-final dots.
  // Do not start inside an address, a path or an existing word.
  if (text.includes('@')) {
    addMatches(text, ranges, /(?<![\p{L}\p{N}\p{M}_@.+%/-])@[A-Za-z0-9_](?:[A-Za-z0-9_.]*[A-Za-z0-9_])?/gu, 'identifier');
  }
  addMatches(text, ranges, /(?:\$\{?[A-Z_][A-Z0-9_]*\}?|%[A-Z_][A-Z0-9_]*%)/gu, 'identifier');
  for (const match of text.matchAll(COMMAND)) {
    const argument = /^[ \t]+('[^']*'|"[^"]*"|[^ \t]+)/u.exec(match[2]!)?.[1] ?? '';
    if (isCommandArgument(match[1]!, argument)) addRange(ranges, text, match.index, match.index + match[0].length, 'command');
  }
  addValidatedMatches(text, ranges, /\b(?:\d{1,3}\.){3}\d{1,3}\b/gu, 'number', isIpv4);
  addValidatedMatches(
    text,
    ranges,
    /(?<![0-9A-F:])(?:[0-9A-F]{0,4}:){2,7}[0-9A-F]{0,4}(?![0-9A-F:])/giu,
    'number',
    isIpv6
  );
  addValidatedMatches(
    text,
    ranges,
    /\[[0-9A-F:]+\](?::\d{1,5}(?!\d))?/giu,
    'number',
    (value) => isIpv6(value.slice(1, value.indexOf(']')))
  );
  addMatches(text, ranges, /(?<![\p{L}\p{N}_])\+?\d[\d ()-]{6,}\d(?![\p{L}\p{N}_])/gu, 'number');
  addMatches(text, ranges, /\b\d{4}[-/]\d{1,2}[-/]\d{1,2}(?:[T ]\d{1,2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?\b/gu, 'number');
  addMatches(text, ranges, /\b\d{1,2}:\d{2}(?::\d{2})?(?:\s?[AP]M)?\b/giu, 'number');
  // Preserve compact amounts and ranges as units; do not merge arbitrary
  // punctuation between unrelated numeric tokens or prose.
  const numericRanges = addCompactNumericRanges(text, ranges);
  addMatches(text, ranges, /\bv?\d+(?:\.\d+){1,}\b/gu, 'version');
  addMatches(text, ranges, /\b[0-9a-f]{7,40}\b/giu, 'hash');
  for (const range of numericRanges) ranges.push(range);
  // The match always succeeds, so a long separator-free number is read once.
  addValidatedMatches(text, ranges, DIGIT_SEQUENCE, 'number', (value) => /[:/\u2044]/u.test(value));

  // Compact labels in technical prose are often written as an acronym plus a
  // Roman-numeral/number designator (`CN X`, `CN IX`, `API 2`). Treat the
  // complete label as one LTR unit so an intervening RTL run cannot split it.
  // The delimiter is intentionally narrow: ordinary English pronouns such as
  // `I` remain natural-language evidence unless they introduce a formula.
  addMatches(text, ranges, /\b[A-Z]{1,4}\s+(?:[IVXLCDM]{1,8}|\d{1,3})\b/gu, 'identifier');
  addMatches(text, ranges, /\b[A-Z]{1,4}\/[A-Z]{1,4}\b/gu, 'identifier');
  addMatches(text, ranges, /\b[A-Z]\b(?=\s*(?:=|:|→|->))/gu, 'identifier');

  const words = /\b[A-Za-z][A-Za-z0-9_.-]*\b/gu;
  const customIdentifiers = customTechnicalIdentifiers(technicalIdentifiers);
  const uppercaseProse = capitalsAreProse
    ?? usesUppercaseProse(text, mergeRanges(text, ranges.filter(isOpaqueRange)));
  let match: RegExpExecArray | null;
  while ((match = words.exec(text)) !== null) {
    const token = match[0];
    if (isTechnicalIdentifier(token, customIdentifiers, uppercaseProse)) {
      addRange(ranges, text, match.index, match.index + token.length, 'identifier');
    }
  }

  return mergeRanges(text, ranges);
}

/** Sorts ranges and joins those that touch. */
function mergeRanges(text: string, ranges: TechnicalTokenRange[]): TechnicalTokenRange[] {
  ranges.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: TechnicalTokenRange[] = [];
  for (const range of ranges) {
    const previous = merged.at(-1);
    if (previous && range.start <= previous.end) {
      previous.end = Math.max(previous.end, range.end);
      previous.text = text.slice(previous.start, previous.end);
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
}

/** Kinds whose text is not prose at all, unlike an acronym or a number. */
export function isOpaqueRange(range: TechnicalTokenRange): boolean {
  return OPAQUE_KINDS.has(range.kind);
}

export function countStrongCharacters(
  text: string,
  options: DetectionOptions = {}
): StrongCharacterCounts & { firstStrong: Direction; technicalTokens: TechnicalTokenRange[] } {
  const normalized = normalizeOptions(options);
  return countStrongCharactersNormalized(text, normalized);
}

function countStrongCharactersNormalized(
  text: string,
  normalized: Required<DetectionOptions>
): StrongCharacterCounts & { firstStrong: Direction; technicalTokens: TechnicalTokenRange[] } {
  const technicalTokens = normalized.excludeTechnicalTokens
    ? findTechnicalTokenRanges(text, normalized.technicalIdentifiers)
    : [];
  let ltr = 0;
  let rtl = 0;
  let firstStrong: Direction = 'neutral';
  let index = 0;
  let technicalIndex = 0;
  const classify = normalized.strategy === 'first-strong' || normalized.strategy === 'strict-uax9'
    ? classifyBidiStrongCharacter
    : classifyCharacter;
  const outsideIsolate = isolateScope();

  for (const character of text) {
    // Technical ranges are sorted and merged, so advance one cursor instead
    // of rescanning every range for every code point. This keeps detection
    // linear even for long transcripts containing many URLs/identifiers.
    while (technicalIndex < technicalTokens.length && index >= technicalTokens[technicalIndex]!.end) {
      technicalIndex += 1;
    }
    const technicalRange = technicalTokens[technicalIndex];
    const isTechnical = technicalRange !== undefined
      && index >= technicalRange.start
      && index < technicalRange.end;
    const included = normalized.strategy !== 'strict-uax9' || outsideIsolate(character);
    if (!isTechnical && included) {
      const direction = classify(character);
      if (direction === 'ltr') ltr += 1;
      if (direction === 'rtl') rtl += 1;
      if (firstStrong === 'neutral' && direction !== 'neutral') firstStrong = direction;
    }
    index += character.length;
  }

  return { ltr, rtl, total: ltr + rtl, firstStrong, technicalTokens };
}

function fallbackDirection(options: Required<DetectionOptions>): Direction {
  return options.fallback;
}

/** Grammar evidence can only matter when letters of both directions remain. */
function hasRtlSentenceGrammar(
  text: string,
  counts: StrongCharacterCounts & { technicalTokens: TechnicalTokenRange[] },
  normalized: Required<DetectionOptions>
): boolean {
  return (normalized.strategy === 'content-majority' || normalized.strategy === 'semantic-dominant')
    && normalized.excludeTechnicalTokens
    && counts.rtl > 0
    && counts.ltr > 0
    && hasRtlGrammar(text, counts.technicalTokens);
}

function directionFromCounts(
  text: string,
  counts: ReturnType<typeof countStrongCharacters>,
  normalized: Required<DetectionOptions>
): Direction {
  if (normalized.strategy === 'ltr' || normalized.strategy === 'rtl') return normalized.strategy;
  if (normalized.strategy === 'inherit') return normalized.inheritedDirection;
  if (counts.total < normalized.minimumStrongCharacters) return fallbackDirection(normalized);

  if (normalized.strategy === 'first-strong' || normalized.strategy === 'strict-uax9') {
    return counts.firstStrong === 'neutral' ? fallbackDirection(normalized) : counts.firstStrong;
  }

  if (hasRtlSentenceGrammar(text, counts, normalized)) return 'rtl';
  return directionFromLetters(counts, normalized);
}

export function detectDirection(text: string, options: DetectionOptions = {}): Direction {
  requireText(text);
  const normalized = normalizeOptions(options);
  if (normalized.strategy === 'ltr' || normalized.strategy === 'rtl') return normalized.strategy;
  if (normalized.strategy === 'inherit') return normalized.inheritedDirection;
  return directionFromCounts(text, countStrongCharactersNormalized(text, normalized), normalized);
}

function confidenceFor(counts: StrongCharacterCounts, direction: Direction): number {
  if (counts.total === 0 || direction === 'neutral') return 0;
  const matching = direction === 'rtl' ? counts.rtl : counts.ltr;
  return Number((matching / counts.total).toFixed(4));
}

function firstBidiStrongCharacter(text: string): Direction {
  for (const character of text) {
    const direction = classifyBidiStrongCharacter(character);
    if (direction !== 'neutral') return direction;
  }
  return 'neutral';
}

function splitParagraphs(text: string): Array<{ text: string; start: number; end: number }> {
  const paragraphs: Array<{ text: string; start: number; end: number }> = [];
  const separator = new RegExp(DEFAULT_PARAGRAPH_SEPARATOR_SOURCE, 'gu');
  let start = 0;
  let match: RegExpExecArray | null;

  while ((match = separator.exec(text)) !== null) {
    paragraphs.push({ text: text.slice(start, match.index), start, end: match.index });
    start = match.index + match[0].length;
  }
  paragraphs.push({ text: text.slice(start), start, end: text.length });
  return paragraphs;
}

export function analyzeParagraph(text: string, start = 0, options: DetectionOptions = {}): ParagraphAnalysis {
  const normalized = normalizeOptions(options);
  const countsWithFirst = countStrongCharactersNormalized(text, normalized);
  const counts: StrongCharacterCounts = {
    ltr: countsWithFirst.ltr,
    rtl: countsWithFirst.rtl,
    total: countsWithFirst.total
  };
  const direction = directionFromCounts(text, countsWithFirst, normalized);
  return {
    text,
    start,
    end: start + text.length,
    direction,
    firstStrong: countsWithFirst.firstStrong,
    confidence: confidenceFor(counts, direction),
    counts
  };
}

export function analyzeText(text: string, options: DetectionOptions = {}): TextAnalysis {
  const normalized = normalizeOptions(options);
  const countsWithFirst = countStrongCharactersNormalized(text, normalized);
  const counts: StrongCharacterCounts = {
    ltr: countsWithFirst.ltr,
    rtl: countsWithFirst.rtl,
    total: countsWithFirst.total
  };
  const direction = directionFromCounts(text, countsWithFirst, normalized);
  const rawCountsWithFirst = countStrongCharactersNormalized(text, normalizeOptions({
    ...normalized,
    strategy: 'content-majority',
    excludeTechnicalTokens: false
  }));
  const rawCounts: StrongCharacterCounts = {
    ltr: rawCountsWithFirst.ltr,
    rtl: rawCountsWithFirst.rtl,
    total: rawCountsWithFirst.total
  };
  const split = splitParagraphs(text);
  const paragraphs = split.length === 1
    ? [{
        text,
        start: 0,
        end: text.length,
        direction,
        firstStrong: countsWithFirst.firstStrong,
        confidence: confidenceFor(counts, direction),
        counts
      }]
    : split.map((paragraph) => analyzeParagraph(paragraph.text, paragraph.start, normalized));
  return {
    text,
    direction,
    firstStrong: countsWithFirst.firstStrong,
    rawFirstStrong: firstBidiStrongCharacter(text),
    confidence: confidenceFor(counts, direction),
    counts,
    rawCounts,
    paragraphs,
    mixed: rawCounts.ltr > 0 && rawCounts.rtl > 0
  };
}
