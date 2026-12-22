import { classifyCharacter } from './classify.js';
import { isolateText } from './controls.js';
import { findTechnicalTokenRanges } from './detect.js';
import type { TechnicalTokenRange } from './detect.js';
import { COMBINING_MARK_RANGES } from './generated/bidi-ranges.js';
import { needsBidiIntervention } from './intervention.js';
import { graphemeRangeExpander } from './graphemes.js';
import type { BidiInterventionMode } from './intervention.js';
import type { Direction, DirectionalRun, InlineIsolation } from './types.js';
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

function trimNeutralBoundaries(text: string, start: number, end: number): { start: number; end: number } {
  while (start < end) {
    const character = String.fromCodePoint(text.codePointAt(start)!);
    // Combining marks are bidi-neutral, but they are part of the preceding
    // grapheme. Trimming one from an isolate changes the visible word (for
    // example Persian `مثلاً` became `مثلا` plus a detached tanwin), so marks
    // must anchor an isolation boundary just like a strong character.
    const codePoint = character?.codePointAt(0);
    if (
      !character ||
      classifyCharacter(character) !== 'neutral' ||
      (codePoint !== undefined && containsCodePoint(COMBINING_MARK_RANGES, codePoint))
    ) break;
    start += character.length;
  }
  while (end > start) {
    const last = text.charCodeAt(end - 1);
    const before = text.charCodeAt(end - 2);
    const width = last >= 0xdc00 && last <= 0xdfff && before >= 0xd800 && before <= 0xdbff ? 2 : 1;
    const character = text.slice(end - width, end);
    const codePoint = character?.codePointAt(0);
    if (
      !character ||
      classifyCharacter(character) !== 'neutral' ||
      (codePoint !== undefined && containsCodePoint(COMBINING_MARK_RANGES, codePoint))
    ) break;
    end -= character.length;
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
 * RTL punctuation separates semantic LTR fragments in an RTL paragraph, while
 * whitespace joins adjacent fragments into one ordered phrase. Without this
 * normalization, two neighboring isolates such as `page` and `97` are
 * reordered as independent RTL atoms. ASCII punctuation inside a natural
 * phrase (`Hello, world`) belongs to that phrase, exactly as in UAX #9; next
 * to a technical token (`IgM: complement`) it remains a boundary. An RTL
 * phrase in an LTR block is never split, because its own order is RTL.
 */
function normalizeIsolationPlan(text: string, isolations: PlannedIsolation[]): PlannedIsolation[] {
  const split: PlannedIsolation[] = [];
  for (const isolation of isolations) {
    if (isolation.kind !== 'opposite-direction-run' || isolation.direction === 'rtl') {
      split.push(isolation);
      continue;
    }
    let pieceStart = isolation.start;
    let cursor = isolation.start;
    for (const character of text.slice(isolation.start, isolation.end)) {
      const index = cursor;
      cursor += character.length;
      if (HARD_FRAGMENT_SEPARATOR.test(character)) {
        const trimmed = trimNeutralBoundaries(text, pieceStart, index);
        if (trimmed.start < trimmed.end) {
          split.push({
            ...isolation,
            text: text.slice(trimmed.start, trimmed.end),
            start: trimmed.start,
            end: trimmed.end
          });
        }
        pieceStart = cursor;
      }
    }
    const trimmed = trimNeutralBoundaries(text, pieceStart, isolation.end);
    if (trimmed.start < trimmed.end) {
      split.push({
        ...isolation,
        text: text.slice(trimmed.start, trimmed.end),
        start: trimmed.start,
        end: trimmed.end
      });
    }
  }

  const ordered = split.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: PlannedIsolation[] = [];
  for (const isolation of ordered) {
    const previous = merged.at(-1);
    if (
      previous &&
      previous.direction === isolation.direction &&
      previous.end <= isolation.start &&
      (/^\s*$/u.test(text.slice(previous.end, isolation.start))
        // Keep a compact additive LTR expression (`IgM + complement`) in
        // source order. Commas/colons/arrows and RTL phrases remain boundaries.
        || (previous.direction === 'ltr'
          && /^[ \t]*\+[ \t]*$/u.test(text.slice(previous.end, isolation.start))))
    ) {
      previous.end = isolation.end;
      previous.text = text.slice(previous.start, previous.end);
      if (previous.kind !== isolation.kind) previous.kind = 'opposite-direction-run';
    } else {
      merged.push({ ...isolation });
    }
  }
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
  if (!text) return [];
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
  const isolations: Omit<InlineIsolation, 'sourceRange'>[] = technical.map((range) => ({
    text: range.text,
    direction: 'ltr',
    start: range.start,
    end: range.end,
    kind: range.kind
  }));

  if (options.isolateOppositeRuns === false) {
    return attachSourceRanges(text, graphemeSafePlan(text, normalizeIsolationPlan(text, isolations)));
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
        const trimmed = trimNeutralBoundaries(text, cursor, partEnd);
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
      const trimmed = trimNeutralBoundaries(text, cursor, run.end);
      if (trimmed.start < trimmed.end) isolations.push({
        text: text.slice(trimmed.start, trimmed.end),
        direction: run.direction,
        start: trimmed.start,
        end: trimmed.end,
        kind: 'opposite-direction-run'
      });
    }
  }

  return attachSourceRanges(text, graphemeSafePlan(text, normalizeIsolationPlan(text, isolations)));
}
