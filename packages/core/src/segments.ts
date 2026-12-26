import { classifyCharacter } from './classify.js';
import { isolateText } from './controls.js';
import { findTechnicalTokenRanges } from './detect.js';
import type { TechnicalTokenRange } from './detect.js';
import { COMBINING_MARK_RANGES } from './generated/bidi-ranges.js';
import { needsBidiIntervention } from './intervention.js';
import { graphemeRangeExpander } from './graphemes.js';
import { requireText } from './options.js';
import type { BidiInterventionMode } from './intervention.js';
import { includeBrackets, joinsTerms, pairedMarks, termEnd, termStart } from './terms.js';
import type { Direction, DirectionalRun, InlineIsolation, NestedIsolation } from './types.js';
import { containsCodePoint } from './unicode-ranges.js';

type PlannedIsolation = Omit<InlineIsolation, 'sourceRange'>;

function attachSourceRanges(text: string, isolations: Omit<InlineIsolation, 'sourceRange'>[]): InlineIsolation[] {
  const codePointAtUtf16 = new Uint32Array(text.length + 1);
  let utf16Offset = 0;
  let codePointOffset = 0;
  for (const character of text) {
    codePointAtUtf16.fill(codePointOffset, utf16Offset, utf16Offset + character.length);
    utf16Offset += character.length;
    codePointOffset += 1;
  }
  codePointAtUtf16.fill(codePointOffset, utf16Offset);
  return isolations.map((isolation) => ({
    ...isolation,
    sourceRange: {
      utf16: { start: isolation.start, end: isolation.end },
      codePoint: {
        start: codePointAtUtf16[isolation.start]!,
        end: codePointAtUtf16[isolation.end]!
      }
    }
  }));
}

function resolveNeutralRuns(runs: DirectionalRun[]): DirectionalRun[] {
  const previousStrong: Direction[] = new Array(runs.length).fill('neutral');
  const nextStrong: Direction[] = new Array(runs.length).fill('neutral');
  let previous: Direction = 'neutral';
  let next: Direction = 'neutral';

  for (let index = 0; index < runs.length; index += 1) {
    previousStrong[index] = previous;
    const direction = runs[index]!.direction;
    if (direction !== 'neutral') previous = direction;
  }

  for (let index = runs.length - 1; index >= 0; index -= 1) {
    nextStrong[index] = next;
    const direction = runs[index]!.direction;
    if (direction !== 'neutral') next = direction;
  }

  return runs.map((run, index) => {
    if (run.direction !== 'neutral') return run;
    const before = previousStrong[index] ?? 'neutral';
    const after = nextStrong[index] ?? 'neutral';
    const direction: Direction = before === after && before !== 'neutral'
      ? before
      : before !== 'neutral'
        ? before
        : after;
    return { ...run, direction };
  });
}

function mergeAdjacent(runs: DirectionalRun[]): DirectionalRun[] {
  const merged: DirectionalRun[] = [];
  for (const run of runs) {
    const previous = merged.at(-1);
    if (previous && previous.direction === run.direction) {
      previous.text += run.text;
      previous.end = run.end;
    } else {
      merged.push({ ...run });
    }
  }
  return merged;
}

type PairMap = Int32Array | null;

/**
 * Trims neutral characters, but keeps a bracket or quote whose partner is
 * inside: `f(x)` is one term. A pair around the whole range stays outside.
 */
function trimNeutralBoundaries(text: string, from: number, to: number, pairs: PairMap): { start: number; end: number } {
  let start = from;
  let end = to;
  for (;;) {
    ({ start, end } = trimOnce(text, start, end, pairs));
    if (!pairs || end - start < 2 || pairs[start] !== end - 1) return { start, end };
    start += 1;
    end -= 1;
  }
}

function isMark(text: string, index: number): boolean {
  return containsCodePoint(COMBINING_MARK_RANGES, text.codePointAt(index)!);
}

function previousIndex(text: string, index: number): number {
  const last = text.charCodeAt(index - 1);
  const before = text.charCodeAt(index - 2);
  return index - (last >= 0xdc00 && last <= 0xdfff && before >= 0xd800 && before <= 0xdbff ? 2 : 1);
}

/**
 * A combining mark is bidi-neutral but belongs to its base character. Trimming
 * only the mark turned Persian `مثلاً` into `مثلا` plus a detached tanwin, while
 * always keeping it pulled `❤️` into a neighboring word, unlike `✅`. So a mark
 * stays or goes with its base. A mark whose base is outside the range stays.
 */
function trimOnce(text: string, from: number, end: number, pairs: PairMap): { start: number; end: number } {
  let start = from;
  while (start < end) {
    if (pairs && pairs[start]! > start && pairs[start]! < end) break;
    const character = String.fromCodePoint(text.codePointAt(start)!);
    if (classifyCharacter(character) !== 'neutral' || (start === from && isMark(text, start))) break;
    start += character.length;
  }
  while (end > start) {
    if (pairs && pairs[end - 1]! >= start && pairs[end - 1]! < end) break;
    let base = previousIndex(text, end);
    while (base > start && isMark(text, base)) base = previousIndex(text, base);
    if (classifyCharacter(String.fromCodePoint(text.codePointAt(base)!)) !== 'neutral' || isMark(text, base)) break;
    end = base;
  }
  return { start, end };
}

function graphemeSafePlan(text: string, plans: PlannedIsolation[]): PlannedIsolation[] {
  if (!plans.length) return plans;
  const expand = graphemeRangeExpander(text);
  const result: PlannedIsolation[] = [];
  let conflictedEnd = -1;
  for (const plan of plans) {
    const { start, end } = expand(plan.start, plan.end);
    if (start < conflictedEnd) { conflictedEnd = Math.max(conflictedEnd, end); continue; }
    const previous = result.at(-1);
    if (previous && start < previous.end && previous.direction !== plan.direction) {
      // Never impose two incompatible directions on parts of one grapheme.
      // Leave the entire conflicting cluster to the host Unicode renderer.
      result.pop();
      conflictedEnd = Math.max(previous.end, end);
      continue;
    }
    if (previous && previous.direction === plan.direction && start <= previous.end) {
      previous.end = Math.max(previous.end, end);
      previous.text = text.slice(previous.start, previous.end);
    } else result.push({ ...plan, start, end, text: text.slice(start, end) });
  }
  return result;
}

// RTL punctuation, unlike an ASCII comma or colon, shows that the surrounding
// sentence continues around an LTR fragment.
const HARD_FRAGMENT_SEPARATOR = /[،؛؟|]/u;
const PARAGRAPH_SEPARATOR = new RegExp(
  `[\\r\\n\\u0085${String.fromCodePoint(0x1c)}-${String.fromCodePoint(0x1e)}\\u2029]`, 'gu'
);

/**
 * Joins a phrase to a bracketed or quoted neighbor of the same direction:
 * `GPT-4 (Turbo)`. The pair moves inside, so both marks face the right way.
 */
function joinPairedPhrases(
  text: string,
  phrases: PlannedIsolation[],
  pairs: Int32Array,
  joins: (start: number, end: number, direction: Direction) => boolean,
  absorb: (previous: PlannedIsolation, next: PlannedIsolation) => void,
  wholeTerms: boolean
): PlannedIsolation[] {
  const merged: PlannedIsolation[] = [];
  const enclosed = (phrase: PlannedIsolation): boolean =>
    phrase.start > 0 && phrase.end < text.length && pairs[phrase.start - 1] === phrase.end;
  for (const [index, phrase] of phrases.entries()) {
    merged.push(phrase);
    while (merged.length > 1) {
      const next = merged.at(-1)!;
      const previous = merged.at(-2)!;
      if (previous.direction !== next.direction || previous.end > next.start) break;
      const closes = enclosed(previous);
      const opens = enclosed(next);
      let from = previous.end + (closes ? 1 : 0);
      const to = next.start - (opens ? 1 : 0);
      if (opens && text[from] === '.') from += 1;
      if (from > to || !joins(from, to, previous.direction)) break;
      if (closes) previous.start -= 1;
      if (opens) {
        next.end += 1;
        if (wholeTerms && next.direction === 'ltr') {
          next.end = termEnd(text, next.end, phrases[index + 1]?.start ?? text.length);
        }
      }
      absorb(previous, next);
      merged.pop();
    }
  }
  return merged;
}

/**
 * RTL punctuation separates semantic LTR fragments in an RTL paragraph, while
 * whitespace joins adjacent fragments into one ordered phrase. Without this
 * normalization, two neighboring isolates such as `page` and `97` are
 * reordered as independent RTL atoms. ASCII punctuation inside a natural
 * phrase (`Hello, world`) belongs to that phrase, exactly as in UAX #9; next
 * to a technical token (`IgM: complement`) it remains a boundary. An RTL
 * phrase in an LTR block is never split, because its own order is RTL.
 */
function normalizeIsolationPlan(
  text: string,
  isolations: PlannedIsolation[],
  blockDirection: Exclude<Direction, 'neutral'>,
  pairs: PairMap
): PlannedIsolation[] {
  const split: PlannedIsolation[] = [];
  for (const isolation of isolations) {
    if (isolation.kind !== 'opposite-direction-run') {
      split.push(isolation);
      continue;
    }
    const append = (from: number, to: number): void => {
      const { start, end } = trimNeutralBoundaries(text, from, to, pairs);
      if (start < end) split.push({ ...isolation, text: '', start, end });
    };
    let pieceStart = isolation.start;
    for (let index = isolation.start; index < isolation.end; index += 1) {
      const partner = pairs ? pairs[index]! : -1;
      // A bracket that closes beyond this run encloses text of both directions.
      const crosses = partner >= 0 && (partner < isolation.start || partner >= isolation.end);
      if (!crosses && (isolation.direction === 'rtl' || !HARD_FRAGMENT_SEPARATOR.test(text[index]!))) continue;
      append(pieceStart, index);
      pieceStart = index + 1;
    }
    append(pieceStart, isolation.end);
  }

  const ordered = split.sort((a, b) => a.start - b.start || a.end - b.end);
  const wholeTerms = blockDirection === 'rtl';
  if (wholeTerms) {
    for (const [index, isolation] of ordered.entries()) {
      if (isolation.direction !== 'ltr') continue;
      isolation.start = termStart(text, isolation.start, ordered[index - 1]?.end ?? 0);
      isolation.end = termEnd(text, isolation.end, ordered[index + 1]?.start ?? text.length);
      if (pairs) includeBrackets(text, isolation, pairs, ordered[index - 1]?.end ?? 0, ordered[index + 1]?.start ?? text.length);
    }
  }
  const joins = (start: number, end: number, direction: Direction): boolean =>
    /^\s*$/u.test(text.slice(start, end))
    // Keep one LTR expression (`IgM + complement`, `ATP → ADP`) in source
    // order. Commas, colons and RTL phrases remain boundaries.
    || (direction === 'ltr' && (wholeTerms
      ? joinsTerms(text, start, end)
      : /^[ \t]*\+[ \t]*$/u.test(text.slice(start, end))));
  const absorb = (previous: PlannedIsolation, next: PlannedIsolation): void => {
    previous.end = next.end;
    if (previous.kind !== next.kind) previous.kind = 'opposite-direction-run';
  };
  const phrases: PlannedIsolation[] = [];
  for (const isolation of ordered) {
    const previous = phrases.at(-1);
    if (previous && previous.direction === isolation.direction && previous.end <= isolation.start
      && joins(previous.end, isolation.start, previous.direction)) absorb(previous, isolation);
    else phrases.push({ ...isolation });
  }
  const merged = pairs ? joinPairedPhrases(text, phrases, pairs, joins, absorb, wholeTerms) : phrases;
  for (const isolation of merged) isolation.text = text.slice(isolation.start, isolation.end);
  // Formatting state ends at every UAX #9 paragraph boundary, including when
  // a technical range or a whitespace merge originally crossed that boundary.
  return merged.flatMap((isolation) => {
    const pieces: PlannedIsolation[] = [];
    let start = isolation.start;
    const append = (end: number): void => {
      if (start < end) pieces.push({ ...isolation, start, end, text: text.slice(start, end) });
    };
    for (const match of isolation.text.matchAll(PARAGRAPH_SEPARATOR)) {
      const end = isolation.start + match.index;
      append(end);
      start = end + match[0].length;
    }
    append(isolation.end);
    return pieces;
  });
}

/** Digits joined only by separators that UAX #9 W4 keeps in one number. */
const PLAIN_NUMBER = /^[%\u066A]?[0-9\u0660-\u0669\u06F0-\u06F9]+(?:[.,:/\u2044\u066B\u066C][0-9\u0660-\u0669\u06F0-\u06F9]+)*[%\u066A]?$/u;

/**
 * Drops plain numbers that an RTL phrase encloses. In an LTR block, isolating
 * `10:30` in `שלום 10:30 שלום` would cut one RTL phrase into sibling pieces
 * that the block then lays out left to right. The number needs no help there.
 */
function withoutEnclosedNumbers(
  technical: TechnicalTokenRange[],
  runs: DirectionalRun[]
): TechnicalTokenRange[] {
  let runIndex = 0;
  let measured = -1;
  let first = 0;
  let last = 0;
  return technical.filter((range) => {
    while (runIndex < runs.length && runs[runIndex]!.end <= range.start) runIndex += 1;
    const run = runs[runIndex];
    if (run?.direction !== 'rtl' || range.end > run.end || !PLAIN_NUMBER.test(range.text)) return true;
    // Measure each run once: a long run can enclose thousands of numbers.
    if (measured !== runIndex) {
      measured = runIndex;
      first = run.end;
      last = run.start;
      let index = run.start;
      for (const character of run.text) {
        if (classifyCharacter(character) === 'rtl') {
          first = Math.min(first, index);
          last = index;
        }
        index += character.length;
      }
    }
    return first >= range.start || last < range.end;
  });
}

export function segmentDirectionalRuns(text: string): DirectionalRun[] {
  requireText(text);
  const runs: DirectionalRun[] = [];
  let currentDirection: Direction | null = null;
  let currentText = '';
  let start = 0;
  let index = 0;

  for (const character of text) {
    const direction = classifyCharacter(character);
    if (currentDirection === null) {
      currentDirection = direction;
      currentText = character;
      start = index;
    } else if (direction === currentDirection) {
      currentText += character;
    } else {
      runs.push({ text: currentText, direction: currentDirection, start, end: index });
      currentDirection = direction;
      currentText = character;
      start = index;
    }
    index += character.length;
  }

  if (currentDirection !== null) {
    runs.push({ text: currentText, direction: currentDirection, start, end: index });
  }

  return mergeAdjacent(resolveNeutralRuns(runs));
}

export function isolateDirectionalRuns(text: string): string {
  let output = '';
  let cursor = 0;
  const render = (paragraph: string): string => segmentDirectionalRuns(paragraph)
    .map((run) => isolateText(run.text, run.direction)).join('');
  for (const match of text.matchAll(PARAGRAPH_SEPARATOR)) {
    output += render(text.slice(cursor, match.index)) + match[0];
    cursor = match.index + match[0].length;
  }
  return output + render(text.slice(cursor));
}

/**
 * Plans semantic inline boundaries without changing the stored source text.
 * Technical ranges are isolated first; opposite natural-language runs are
 * then isolated only when they differ from the block's base direction.
 */
export function planInlineIsolation(
  text: string,
  blockDirection: Exclude<Direction, 'neutral'>,
  options: {
    excludeTechnicalTokens?: boolean;
    isolateOppositeRuns?: boolean;
    intervention?: BidiInterventionMode | undefined;
    technicalIdentifiers?: readonly string[] | undefined;
  } = {}
): InlineIsolation[] {
  if (!needsBidiIntervention(text, {
    intervention: options.intervention,
    inheritedDirection: blockDirection
  })) return [];
  const runs = options.isolateOppositeRuns === false ? [] : segmentDirectionalRuns(text);
  const recognized = options.excludeTechnicalTokens === false
    ? []
    : findTechnicalTokenRanges(text, options.technicalIdentifiers);
  const technical = blockDirection === 'ltr' ? withoutEnclosedNumbers(recognized, runs) : recognized;
  const pairs = pairedMarks(text);
  const isolations: Omit<InlineIsolation, 'sourceRange'>[] = technical.map((range) => ({
    text: range.text,
    direction: 'ltr',
    start: range.start,
    end: range.end,
    kind: range.kind
  }));

  if (options.isolateOppositeRuns === false) {
    return attachSourceRanges(text, graphemeSafePlan(text, normalizeIsolationPlan(text, isolations, blockDirection, pairs)));
  }

  let technicalIndex = 0;
  for (const run of runs) {
    if (run.direction === 'neutral' || run.direction === blockDirection) continue;
    while (technicalIndex < technical.length && technical[technicalIndex]!.end <= run.start) {
      technicalIndex += 1;
    }
    let cursor = run.start;
    for (let index = technicalIndex; index < technical.length; index += 1) {
      const range = technical[index]!;
      if (range.end <= cursor) continue;
      if (range.start >= run.end) break;
      const partEnd = Math.min(range.start, run.end);
      if (cursor < partEnd) {
        const trimmed = trimNeutralBoundaries(text, cursor, partEnd, pairs);
        if (trimmed.start < trimmed.end) isolations.push({
          text: text.slice(trimmed.start, trimmed.end),
          direction: run.direction,
          start: trimmed.start,
          end: trimmed.end,
          kind: 'opposite-direction-run'
        });
      }
      cursor = Math.max(cursor, range.end);
      if (cursor >= run.end) break;
    }
    if (cursor < run.end) {
      const trimmed = trimNeutralBoundaries(text, cursor, run.end, pairs);
      if (trimmed.start < trimmed.end) isolations.push({
        text: text.slice(trimmed.start, trimmed.end),
        direction: run.direction,
        start: trimmed.start,
        end: trimmed.end,
        kind: 'opposite-direction-run'
      });
    }
  }

  return attachSourceRanges(text, graphemeSafePlan(text, normalizeIsolationPlan(text, isolations, blockDirection, pairs)));
}

/**
 * Like {@link planInlineIsolation}, for a renderer that can put one isolate
 * inside another. A value such as `10-20` splits an RTL phrase of an LTR block
 * into neighbors, which the block puts in LTR order. Here the phrase stays
 * whole and holds the value as a child.
 */
export function planNestedIsolation(
  text: string,
  blockDirection: Exclude<Direction, 'neutral'>,
  options: Parameters<typeof planInlineIsolation>[2] = {}
): NestedIsolation[] {
  const flat = planInlineIsolation(text, blockDirection, options);
  const nested: NestedIsolation[] = [];
  const touches = (first: InlineIsolation, second: InlineIsolation): boolean => {
    const gap = text.slice(first.end, second.start);
    return !/\p{L}/u.test(gap) && gap.search(PARAGRAPH_SEPARATOR) < 0;
  };
  for (let index = 0; index < flat.length; index += 1) {
    let phrase: InlineIsolation = flat[index]!;
    const isPhrase = blockDirection === 'ltr' && phrase.direction === 'rtl';
    while (isPhrase) {
      const value = flat[index + 1];
      const next = flat[index + 2];
      if (!value || (value.kind !== 'number' && value.kind !== 'version') || next?.direction !== 'rtl'
        || !touches(phrase, value) || !touches(value, next)) break;
      phrase = {
        ...phrase,
        end: next.end,
        sourceRange: {
          utf16: { start: phrase.start, end: next.end },
          codePoint: { ...phrase.sourceRange.codePoint, end: next.sourceRange.codePoint.end }
        }
      };
      index += 2;
    }
    const inner = text.slice(phrase.start, phrase.end);
    nested.push({
      ...phrase,
      text: inner,
      children: isPhrase && /\p{Nd}/u.test(inner)
        ? planInlineIsolation(inner, 'rtl', options)
            .filter((child) => !PLAIN_NUMBER.test(child.text))
            .map((child) => ({ ...child, children: [] }))
        : []
    });
  }
  return nested;
}
