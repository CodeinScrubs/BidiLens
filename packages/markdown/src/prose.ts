import type { MarkdownItToken } from './types.js';

const LETTER = /\p{L}/u;

/**
 * Decoded reader-visible evidence; never use link destinations or HTML syntax.
 * Breaks, code and images separate words. An image shows its alternative text
 * only when it cannot load, so that text decides only for a block without other
 * letters.
 */
export function proseText(token: MarkdownItToken | undefined, includeCode = false): string {
  const text = project(token, includeCode, includeCode);
  return includeCode || LETTER.test(text) ? text : project(token, false, true);
}

function project(token: MarkdownItToken | undefined, includeCode: boolean, includeAlternatives: boolean): string {
  if (!token || token.hidden) return '';
  if (token.type === 'code_inline' || token.type === 'fence' || token.type === 'code_block'
    || token.type.includes('math')) return includeCode ? token.content : ' ';
  if (token.type === 'html_inline' || token.type === 'html_block'
    || (token.type === 'image' && !includeAlternatives)) return ' ';
  if (token.children && (token.children.length > 0 || token.type === 'inline' || token.type === 'image')) {
    return token.children.map((child) => project(child, includeCode, includeAlternatives)).join('');
  }
  if (token.type === 'softbreak' || token.type === 'hardbreak') return '\n';
  // Inline extensions often rename a text leaf and keep its decoded content.
  // Structural opener/closer metadata must not become prose evidence.
  return token.nesting === 0 ? token.content : '';
}

/**
 * The prose of a quotation or list item. A list inside an item has its own
 * items, so it decides for its parent only when the parent has no text.
 */
export function containerText(tokens: readonly MarkdownItToken[], index: number, closeType: string): string {
  const openType = tokens[index]?.type;
  const own: string[] = [];
  const all: string[] = [];
  let nested = 0;
  let lists = 0;
  for (let cursor = index + 1; cursor < tokens.length; cursor += 1) {
    const token = tokens[cursor]!;
    if (token.type === openType) nested += 1;
    if (token.type === closeType) {
      if (nested === 0) break;
      nested -= 1;
    }
    if (/^(?:bullet|ordered)_list_/u.test(token.type)) lists += token.nesting;
    if (token.type !== 'inline') continue;
    const text = proseText(token);
    all.push(text);
    if (lists === 0) own.push(text);
  }
  const text = own.join(' ');
  return openType === 'list_item_open' && LETTER.test(text) ? text : all.join(' ');
}

/** A parser plugin may have chosen a base before BidiLens sees the block. */
export function tokenDirection(token: MarkdownItToken | undefined): 'ltr' | 'rtl' | 'auto' | undefined {
  const dir = token?.attrs?.find(([name]) => name.toLowerCase() === 'dir');
  if (!dir) return undefined;
  const value = String(dir[1]).toLowerCase();
  // Unknown values are owned by the host too. Avoid imposing an inferred base.
  return value === 'rtl' || value === 'ltr' ? value : 'auto';
}

/** A tight list emits the paragraph's content directly inside the li. */
export function tightItem(tokens: readonly MarkdownItToken[], index: number): boolean {
  return tokens[index]?.type === 'list_item_open'
    && tokens[index + 1]?.type === 'paragraph_open'
    && tokens[index + 1]?.hidden === true;
}

export function blockDirection(tokens: readonly MarkdownItToken[], index: number): ReturnType<typeof tokenDirection> {
  const item = tightItem(tokens, index) ? index : tightItem(tokens, index - 1) ? index - 1 : undefined;
  if (item === undefined) return tokenDirection(tokens[index]);
  // The rendered li wins if plugins assign conflicting attributes.
  return tokenDirection(tokens[item]) ?? tokenDirection(tokens[item + 1]);
}
