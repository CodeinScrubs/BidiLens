import { classifyCharacter } from './classify.js';

/** A planned isolate, by UTF-16 position. */
export interface TermSpan { start: number; end: number }

const PAIRS: Record<string, string> = { ')': '(', ']': '[', '}': '{', '\u201D': '\u201C' };
const OPENERS = '([{\u201C';
const PARAGRAPH_BREAKS = '\r\n\u0085\u001C\u001D\u001E\u2029';
/** UAX #9 BD16 also stops at 63 nested brackets. */
const MAXIMUM_DEPTH = 63;

/**
 * Finds the partner of every bracket and quotation mark within a paragraph.
 * Index `i` holds the partner's index, or -1. Returns null when there is none.
 */
export function pairedMarks(text: string): Int32Array | null {
  let partner: Int32Array | null = null;
  const link = (open: number, close: number): void => {
    partner ??= new Int32Array(text.length).fill(-1);
    partner[open] = close;
    partner[close] = open;
  };
  let stack: number[] = [];
  let quote = -1;
  for (let index = 0; index < text.length; index += 1) {
    const mark = text[index]!;
    if (PARAGRAPH_BREAKS.includes(mark)) {
      stack = [];
      quote = -1;
    } else if (mark === '"') {
      if (quote >= 0) link(quote, index);
      quote = quote >= 0 ? -1 : index;
    } else if (OPENERS.includes(mark)) {
      if (stack.length < MAXIMUM_DEPTH) stack.push(index);
    } else if (PAIRS[mark]) {
      let depth = stack.length - 1;
      while (depth >= 0 && text[stack[depth]!] !== PAIRS[mark]) depth -= 1;
      if (depth < 0) continue;
      link(stack[depth]!, index);
      stack.length = depth;
    }
  }
  return partner;
}

// Every set below is in the Basic Multilingual Plane: one UTF-16 unit each.
const RTL_DIGIT = /[\u0660-\u0669\u06F0-\u06F9]/u;
/** Digits, vulgar fractions, superscripts and subscripts. */
const DIGIT = /[0-9\u0660-\u0669\u06F0-\u06F9\u00B2\u00B3\u00B9\u00BC-\u00BE\u2070-\u209C\u2150-\u215F]/u;
/** Symbols that hold one unspaced term together. Commas and colons do not. */
const SYMBOLS = '-\u2010\u2011\u2013\u2212+=<>\u2264\u2265\u2260\u2248~\u00B1\u00D7\u00F7*^/\\\u00B0\'\u2019\u2032\u2033%\u066A\u2030_.\u00B7#$\u20AC\u00A3@&\u00AE\u2122\u2190\u2191\u2192\u2193\u2194\u21D2';
const OPERATOR = /^(?:[+=<>\u2264\u2265\u2260\u2248~\u00B1\u00D7\u00F7*^\u2212&/\u2190\u2192\u2194\u21D0\u21D2\u21D4\u27F5\u27F6\u27F9]|[=<>!]=|->|<-|=>|&&|\|\|)$/u;
/** Signs that may open a term before any word, and only before a number. */
const WORD_PREFIX = '#@$\u20AC\u00A3.\u00B0\u2191\u2193';
const NUMBER_PREFIX = '\u00B1~\u2248<>\u2264\u2265+\u2212-';
/** Signs that also open a number after a space, as in `< 5 MB` and `\u2248 38`. */
const SPACED_PREFIX = '\u00B1~\u2248<>\u2264\u2265';
const COMPARISONS = '=<>\u2264\u2265\u2248';
const BLANK = /[ \t\u00A0\u202F]/u;
/** How far to look around a spaced sign. */
const CONTEXT = 24;
const SUFFIX = '+\u2212\u00B0\u2032\u2033%\u066A\u2030#\u00AE\u2122$\u20AC\u00A3\u2191\u2193';

const isDigit = (character: string | undefined): boolean => character !== undefined && DIGIT.test(character);
/** `1,000` and `10:30` hold together; a comma or colon elsewhere separates. */
const isTight = (text: string, index: number): boolean => {
  const character = text[index]!;
  return SYMBOLS.includes(character) || DIGIT.test(character)
    || (',:\u066B\u066C'.includes(character) && isDigit(text[index - 1]) && isDigit(text[index + 1]));
};

function letterBefore(text: string, index: number): boolean {
  if (index <= 0) return false;
  const low = text.charCodeAt(index - 1);
  const start = index > 1 && low >= 0xdc00 && low <= 0xdfff ? index - 2 : index - 1;
  return classifyCharacter(String.fromCodePoint(text.codePointAt(start)!)) !== 'neutral';
}

function letterAt(text: string, index: number): boolean {
  return index < text.length && classifyCharacter(String.fromCodePoint(text.codePointAt(index)!)) !== 'neutral';
}

/** `1.API` or `۱-API` at the start of a paragraph is a list item, not one term. */
function endsListMarker(text: string, mark: number): boolean {
  const digit = text[mark] === '.' ? DIGIT : text[mark] === '-' ? RTL_DIGIT : null;
  let index = mark;
  while (digit && index > 0 && mark - index < 3 && digit.test(text[index - 1]!)) index -= 1;
  if (index === mark) return false;
  for (let blanks = 0; index > 0 && blanks < 3 && /[ \t]/u.test(text[index - 1]!); blanks += 1) index -= 1;
  return index === 0 || PARAGRAPH_BREAKS.includes(text[index - 1]!);
}

function opensTerm(text: string, index: number): boolean {
  const mark = text[index]!;
  const next = text[index + 1];
  if (WORD_PREFIX.includes(mark)) return isDigit(next) || letterAt(text, index + 1);
  if (!NUMBER_PREFIX.includes(mark) || next === undefined) return false;
  return isDigit(next) || next === '=' || (NUMBER_PREFIX.includes(next) && (next === mark || isDigit(text[index + 2])));
}

const isBlank = (character: string | undefined): boolean => character !== undefined && BLANK.test(character);
const isBreak = (character: string | undefined): boolean => character !== undefined && PARAGRAPH_BREAKS.includes(character);
const isPlainDigit = (character: string | undefined): boolean => character !== undefined && /[0-9\u0660-\u0669\u06F0-\u06F9]/u.test(character);

/** Reports whether only blanks precede `index` in its paragraph. */
function opensParagraph(text: string, index: number): boolean {
  let first = index;
  while (first > 0 && isBlank(text[first - 1])) first -= 1;
  return first === 0 || isBreak(text[first - 1]);
}

/** `5`, `-5`, `$5` or `-$5`. */
function startsNumber(text: string, index: number): boolean {
  let first = index;
  if (first < text.length && '+-\u2212'.includes(text[first]!)) first += 1;
  if (first < text.length && '$\u20AC\u00A3'.includes(text[first]!)) first += 1;
  return isPlainDigit(text[first]);
}

/** Start of the term that `start` belongs to, with a spaced sign such as `< 5`. */
export function termStart(text: string, start: number, limit: number): number {
  const first = unspacedStart(text, start, limit);
  let sign = first - 1;
  while (sign > limit && first - sign < 3 && isBlank(text[sign])) sign -= 1;
  if (sign === first - 1 || sign < limit || !SPACED_PREFIX.includes(text[sign]!) || !startsNumber(text, first)) return first;
  const before = text[sign - 1];
  if (before !== undefined && !isBlank(before) && !isBreak(before) && !'([{:'.includes(before)) return first;
  // A Markdown quotation: `> 5 people`.
  return text[sign] === '>' && opensParagraph(text, sign) ? first : sign;
}

function unspacedStart(text: string, start: number, limit: number): number {
  let first = start;
  while (first > limit && isTight(text, first - 1)) first -= 1;
  // The previous isolate touches this one; joining them settles the gap.
  if (first === start || (first === limit && limit > 0)) return start;
  if (!letterBefore(text, first) && opensTerm(text, first)) return first;
  while (first < start && !isDigit(text[first])) first += 1;
  if (first === start) return start;
  let digits = first;
  while (digits < start && isDigit(text[digits])) digits += 1;
  if (digits === start - 1 && endsListMarker(text, digits)) return start;
  return first;
}

/** End of the unspaced term that `end` belongs to. */
export function termEnd(text: string, end: number, limit: number): number {
  let last = end;
  while (last < limit && isTight(text, last)) last += 1;
  if (last === end || (last === limit && limit < text.length)) return end;
  while (last > end) {
    const mark = text[last - 1]!;
    if (isDigit(mark) || (SUFFIX.includes(mark) && !letterAt(text, last))) return last;
    last -= 1;
  }
  return end;
}

/**
 * `3 - 4 = -1`, `16 - 32`, `5 : 1` and `x - 1`. A spaced hyphen or colon is
 * also prose punctuation, so both sides must be numbers or one-letter names.
 */
function joinsOperands(text: string, start: number, end: number, mark: string): boolean {
  if (mark === ':' ? !isPlainDigit(text[end]) : !startsNumber(text, end) && !isName(text, end)) return false;
  if (mark !== ':' && closesCall(text, start)) return true;
  let first = start;
  while (first > 0 && isDigit(text[first - 1])) first -= 1;
  if (first === start) {
    if (mark === ':' || start === 0 || !isName(text, start - 1) || letterBefore(text, start - 1) || isDigit(text[start - 2])) return false;
    first -= 1;
  }
  // `1 - 5 people` can be item 1 of a list; `3 - 4 = -1` cannot.
  return start - first > 3 || !opensParagraph(text, first) || isCompared(text, end);
}

/** A name of one letter, as in `x - 1`. */
function isName(text: string, index: number): boolean {
  return /[A-Za-z]/u.test(text[index] ?? '') && !letterAt(text, index + 1) && !isDigit(text[index + 1]);
}

/** The bracket before `end` closes an argument list, as in `f(x)`. */
function closesCall(text: string, end: number): boolean {
  if (text[end - 1] !== ')') return false;
  let open = end - 2;
  while (open > 0 && end - open < CONTEXT && !'()'.includes(text[open]!) && !isBlank(text[open]) && !isBreak(text[open])) open -= 1;
  return open > 0 && text[open] === '(' && (letterBefore(text, open) || isDigit(text[open - 1]));
}

/** An equals sign or comparison follows the operand at `index`. */
function isCompared(text: string, index: number): boolean {
  const limit = Math.min(text.length, index + CONTEXT);
  let next = index;
  while (next < limit && !isBlank(text[next]) && !isBreak(text[next])) {
    if (COMPARISONS.includes(text[next]!)) return true;
    next += 1;
  }
  while (next < limit && isBlank(text[next])) next += 1;
  return next < limit && COMPARISONS.includes(text[next]!);
}

/** Reports whether the text between two LTR isolates belongs to one expression. */
export function joinsTerms(text: string, start: number, end: number): boolean {
  let first = start;
  let last = end;
  while (first < last && /[ \t]/u.test(text[first]!)) first += 1;
  while (last > first && /[ \t]/u.test(text[last - 1]!)) last -= 1;
  const mark = text.slice(first, last);
  if (mark.length <= 2 && OPERATOR.test(mark)) return true;
  if (first > start && last < end && /^[-\u2013:]$/u.test(mark)) return joinsOperands(text, start, end, mark);
  // `example.com/path?x=1`
  if (mark === '?' && end - start === 1) return true;
  if (first !== start || last !== end || start === end) return false;
  if (end - start === 1 && endsListMarker(text, start)) return false;
  for (let index = start; index < end; index += 1) if (!isTight(text, index)) return false;
  return true;
}

/**
 * Takes in a bracket whose partner the term already holds, as in
 * `(021) 1234567`, and an empty argument list, as in `API()`.
 */
export function includeBrackets(text: string, term: TermSpan, pairs: Int32Array, from: number, limit: number): void {
  const inside = (index: number): boolean => pairs[index]! >= term.start && pairs[index]! < term.end;
  if (term.start > from && inside(term.start - 1)) term.start -= 1;
  if (term.end < limit && inside(term.end)) term.end += 1;
  while (term.end < limit && (text[term.end] === '(' || text[term.end] === '[')) {
    const close = pairs[term.end]!;
    if (close < term.end || close >= limit) return;
    for (let index = term.end; index < close; index += 1) if (letterAt(text, index)) return;
    term.end = close + 1;
  }
}
