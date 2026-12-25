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
const OPERATOR = /^(?:[+=<>\u2264\u2265\u2260\u2248~\u00B1\u00D7\u00F7*^\u2212&/\u2190\u2192\u2194\u21D0\u21D2\u21D4\u27F5\u27F6\u27F9]|[=<>!]=|->|<-|=>)$/u;
/** Signs that may open a term before any word, and only before a number. */
const WORD_PREFIX = '#@$\u20AC\u00A3.\u00B0\u2191\u2193';
const NUMBER_PREFIX = '\u00B1~\u2248<>\u2264\u2265+\u2212-';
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

/** Start of the unspaced term that `start` belongs to. */
export function termStart(text: string, start: number, limit: number): number {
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

/** Reports whether the text between two LTR isolates belongs to one expression. */
export function joinsTerms(text: string, start: number, end: number): boolean {
  let first = start;
  let last = end;
  while (first < last && /[ \t]/u.test(text[first]!)) first += 1;
  while (last > first && /[ \t]/u.test(text[last - 1]!)) last -= 1;
  if (last - first <= 2 && OPERATOR.test(text.slice(first, last))) return true;
  if (first !== start || last !== end || start === end) return false;
  if (end - start === 1 && endsListMarker(text, start)) return false;
  for (let index = start; index < end; index += 1) if (!isTight(text, index)) return false;
  return true;
}
