import {
  analyzeText,
  isolateText,
  planNestedIsolation,
  type DetectionOptions,
  type Direction,
  type NestedIsolation
} from '@bidilens/core';

export type TerminalBidiMode = 'plain' | 'unicode-isolates' | 'annotated';

export interface TerminalFormatOptions extends DetectionOptions {
  mode?: TerminalBidiMode;
}

export interface TerminalFormatResult {
  source: string;
  text: string;
  direction: Direction;
  mode: TerminalBidiMode;
  controlsInserted: boolean;
  warnings: string[];
}

interface AnsiControl { end: number; complete: boolean }

function consumeCsi(source: string, start: number): AnsiControl {
  for (let index = start; index < source.length; index += 1) {
    const code = source.charCodeAt(index);
    if (code >= 0x40 && code <= 0x7e) return { end: index + 1, complete: true };
  }
  return { end: source.length, complete: false };
}

function consumeStringControl(source: string, start: number, allowBell: boolean): AnsiControl {
  for (let index = start; index < source.length; index += 1) {
    const code = source.charCodeAt(index);
    if (allowBell && code === 0x07) return { end: index + 1, complete: true };
    if (code === 0x9c) return { end: index + 1, complete: true };
    if (code === 0x1b && source.charCodeAt(index + 1) === 0x5c) return { end: index + 2, complete: true };
  }
  // An unterminated string control owns the remainder of the input. Treating
  // its payload as prose could both skew direction and inject isolates into it.
  return { end: source.length, complete: false };
}

function ansiControlEnd(source: string, start: number): AnsiControl | undefined {
  const code = source.charCodeAt(start);
  if (code === 0x9b) return consumeCsi(source, start + 1);
  if (code === 0x9d) return consumeStringControl(source, start + 1, true);
  if (code === 0x90 || code === 0x98 || code === 0x9e || code === 0x9f) {
    return consumeStringControl(source, start + 1, false);
  }
  // NEL is a Unicode paragraph boundary, not ignorable terminal metadata.
  if (code === 0x85) return undefined;
  if (code >= 0x80 && code <= 0x9f) return { end: start + 1, complete: true };
  if (code !== 0x1b) return undefined;
  if (start + 1 >= source.length) return { end: source.length, complete: false };

  const next = source.charCodeAt(start + 1);
  if (next === 0x5b) return consumeCsi(source, start + 2);
  if (next === 0x5d) return consumeStringControl(source, start + 2, true);
  if (next === 0x50 || next === 0x58 || next === 0x5e || next === 0x5f) {
    return consumeStringControl(source, start + 2, false);
  }

  let index = start + 1;
  while (index < source.length) {
    const value = source.charCodeAt(index);
    if (value >= 0x20 && value <= 0x2f) {
      index += 1;
      continue;
    }
    return value >= 0x30 && value <= 0x7e
      ? { end: index + 1, complete: true }
      : { end: start + 1, complete: true };
  }
  return { end: source.length, complete: false };
}

function analyzeAnsi(source: string): { masked: string; incomplete: boolean } {
  let result = '';
  let cursor = 0;
  for (let index = 0; index < source.length;) {
    const control = ansiControlEnd(source, index);
    if (control === undefined) {
      index += 1;
      continue;
    }
    result += source.slice(cursor, index);
    result += ' '.repeat(control.end - index);
    cursor = control.end;
    if (!control.complete) return { masked: result, incomplete: true };
    index = control.end;
  }
  return { masked: result + source.slice(cursor), incomplete: false };
}

export function maskAnsiForAnalysis(source: string): string {
  return analyzeAnsi(source).masked;
}

/**
 * The text a reader sees, with the source position of each UTF-16 unit. Color
 * and hyperlink controls take no space, so they do not split a word. Other
 * controls can move the cursor and count as a space.
 */
function projectVisible(source: string): { text: string; positions: number[] } {
  let text = '';
  const positions: number[] = [];
  for (let index = 0; index < source.length;) {
    const control = ansiControlEnd(source, index);
    if (control === undefined) {
      text += source[index];
      positions.push(index);
      index += 1;
      continue;
    }
    const introducer = source[index] === '\u001b' ? source[index + 1] : source[index];
    const invisible = introducer === ']' || introducer === '\u009d'
      || ((introducer === '[' || introducer === '\u009b') && source[control.end - 1] === 'm');
    if (!invisible) {
      text += ' ';
      positions.push(index);
    }
    if (!control.complete) break;
    index = control.end;
  }
  return { text, positions };
}

function isolateParagraph(
  source: string,
  visible: { text: string; positions: number[] },
  paragraph: { start: number; end: number },
  direction: 'ltr' | 'rtl',
  technicalIdentifiers: readonly string[] | undefined
): { text: string; end: number } {
  // Controls before the first visible character stay in front of the isolate.
  const start = paragraph.start === 0 ? 0 : visible.positions[paragraph.start - 1]! + 1;
  const end = visible.positions[paragraph.end] ?? source.length;
  const isolate = (plans: readonly NestedIsolation[], base: number, from: number, to: number): string => {
    let output = '';
    let cursor = from;
    for (const plan of plans) {
      const first = visible.positions[base + plan.start]!;
      const last = visible.positions[base + plan.end - 1]! + 1;
      output += source.slice(cursor, first) + isolateText(isolate(plan.children, base + plan.start, first, last), plan.direction);
      cursor = last;
    }
    return output + source.slice(cursor, to);
  };
  const plans = planNestedIsolation(visible.text.slice(paragraph.start, paragraph.end), direction, { technicalIdentifiers });
  return { text: isolateText(isolate(plans, paragraph.start, start, end), direction), end };
}

/**
 * Terminals do not expose a portable bidi-layout API. The safe default is
 * therefore unchanged logical text; Unicode isolates are explicit opt-in.
 */
export function formatTerminalText(source: string, options: TerminalFormatOptions = {}): TerminalFormatResult {
  const mode = options.mode ?? 'plain';
  const ansi = analyzeAnsi(source);
  const visible = projectVisible(source);
  const analysis = analyzeText(visible.text, {
    ...options,
    fallback: options.fallback ?? options.inheritedDirection ?? 'ltr'
  });
  const warnings = [
    'Terminal bidi behavior depends on the emulator, font, shaping engine, and copy implementation.'
  ];
  if (mode === 'plain') {
    return { source, text: source, direction: analysis.direction, mode, controlsInserted: false, warnings };
  }
  if (mode === 'annotated') {
    return {
      source,
      text: `[${analysis.direction.toUpperCase()}] ${source}`,
      direction: analysis.direction,
      mode,
      controlsInserted: false,
      warnings
    };
  }

  if (ansi.incomplete) {
    warnings.push('Isolation skipped because an unterminated ANSI control owns the remaining payload.');
    return { source, text: source, direction: analysis.direction, mode, controlsInserted: false, warnings };
  }

  const chunks = analysis.paragraphs.map((paragraph, index) => {
    const direction = paragraph.direction === 'neutral' ? (options.inheritedDirection ?? 'ltr') : paragraph.direction;
    const next = analysis.paragraphs[index + 1];
    const isolated = isolateParagraph(source, visible, paragraph, direction, options.technicalIdentifiers);
    const separator = next ? source.slice(isolated.end, visible.positions[next.start - 1]! + 1) : '';
    return `${isolated.text}${separator}`;
  });
  warnings.push('Unicode-isolate mode changes the output string; keep the returned source for storage, search, and model input.');
  return {
    source,
    text: chunks.join(''),
    direction: analysis.direction,
    mode,
    controlsInserted: true,
    warnings
  };
}
