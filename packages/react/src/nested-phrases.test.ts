// @vitest-environment jsdom
import MarkdownIt from 'markdown-it';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createSSRApp, h } from 'vue';
import { renderToString } from '@vue/server-renderer';
import { planInlineIsolation, planNestedIsolation, stripBidiControls } from '../../core/src/index.js';
import { renderBidiHtml } from '../../html/src/index.js';
import { markdownItBidi, rehypeBidi } from '../../markdown/src/index.js';
import { BidiMessage } from './index.js';
import { formatTerminalText } from '../../terminal/src/index.js';
import { BidiMessage as VueMessage } from '../../vue/src/index.js';
import { defineBidiMessageElement } from '../../web-component/src/index.js';
import { applyBidi, restoreBidi } from '../../dom/src/index.js';

/** The isolates as brackets: `[` right-to-left, `{` left-to-right. */
function shape(root: Element): string {
  return [...root.childNodes].map((node) => {
    if (node.nodeType !== 1) return node.textContent;
    const element = node as HTMLElement;
    if (element.localName !== 'bdi') return shape(element);
    return element.dir === 'rtl' ? `[${shape(element)}]` : `{${shape(element)}}`;
  }).join('');
}

function shapeOf(html: string): string {
  const host = document.createElement('div');
  host.innerHTML = html;
  return shape(host).trim();
}

const CASES: Array<[value: string, phrase: string]> = [
  ['مدت 10-20 دقیقه', '[مدت {10-20} دقیقه]'],
  ['سلام -5 دنیا', '[سلام {-5} دنیا]'],
  ['مرحبا $5 اليوم', '[مرحبا {$5} اليوم]'],
  ['مرحبا 12:30 PM يا عالم', '[مرحبا {12:30 PM} يا عالم]'],
  ['مدت ١٢-١٣ دقیقه', '[مدت {١٢-١٣} دقیقه]'],
  ['سلام 5 + 7 دنیا', '[سلام {5 + 7} دنیا]'],
  ['נמשך (10-20) דקות', '[נמשך ({10-20}) דקות]'],
  ['از 10-20 تا 30-40 دقیقه', '[از {10-20} تا {30-40} دقیقه]'],
  // A plain number needs no isolate, and a Latin word separates two phrases.
  ['مدت 10 دقیقه', '[مدت 10 دقیقه]'],
  ['سلام and 10-20 دنیا', '[سلام] and {10-20} [دنیا]'],
  ['سلام API دنیا', '[سلام] {API} [دنیا]']
];

describe.each(CASES)('an English sentence with %s', (value, phrase) => {
  const text = `Meeting notes say ${value} this morning.`;
  const expected = `Meeting notes say ${phrase} this morning.`;

  it('has the same isolates in every adapter', async () => {
    expect(shapeOf(renderBidiHtml(text).html)).toBe(expected);
    expect(shapeOf(renderToStaticMarkup(createElement(BidiMessage, { text })))).toBe(expected);
    expect(shapeOf(await renderToString(createSSRApp({ render: () => h(VueMessage, { text }) })))).toBe(expected);
    expect(shapeOf(new MarkdownIt().use(markdownItBidi).render(text))).toBe(expected);

    const paragraph = { type: 'element', tagName: 'p', properties: {}, children: [{ type: 'text', value: text }] };
    const tree = { type: 'root', children: [paragraph] };
    rehypeBidi()(tree as unknown as Parameters<ReturnType<typeof rehypeBidi>>[0]);
    type Node = { value?: string; tagName?: string; properties?: { dir?: string }; children?: Node[] };
    const read = (node: Node): string => {
      const inner = node.value ?? (node.children ?? []).map(read).join('');
      return node.tagName !== 'bdi' ? inner : node.properties?.dir === 'rtl' ? `[${inner}]` : `{${inner}}`;
    };
    expect(read(paragraph as Node)).toBe(expected);

    defineBidiMessageElement(customElements);
    const element = document.createElement('bidi-message');
    element.setAttribute('text', text);
    document.body.append(element);
    expect(shape(element)).toBe(expected);
    element.remove();
  });

  it('has the same isolates in the DOM, once, and can be restored', () => {
    for (const source of [text, text.replace(value, `<b>${value}</b>`), text.replace(/(\p{Nd}[-:])/u, '<i>$1</i>')]) {
      document.body.innerHTML = `<main><p>${source}</p></main>`;
      const root = document.querySelector('main')!;
      const before = root.innerHTML;
      applyBidi(root);
      const applied = root.querySelector('p')!.innerHTML;
      expect(root.textContent).toBe(text);
      if (source === text) expect(shape(root)).toBe(expected);
      expect(applyBidi(root).isolated).toBe(0);
      expect(root.querySelector('p')!.innerHTML).toBe(applied);
      restoreBidi(root);
      root.normalize();
      expect(root.innerHTML).toBe(before);
    }
  });

  it('has balanced controls in a terminal, and offsets that point at the text', () => {
    const { text: formatted } = formatTerminalText(text, { mode: 'unicode-isolates' });
    expect(stripBidiControls(formatted)).toBe(text);
    expect(formatted.slice(1, -1).replaceAll('\u2067', '[').replaceAll('\u2066', '{')).toBe(
      expected.replaceAll(/[\]}]/gu, '\u2069')
    );
    for (const isolate of planNestedIsolation(text, 'ltr')) {
      expect(text.slice(isolate.start, isolate.end)).toBe(isolate.text);
      expect([...text].slice(isolate.sourceRange.codePoint.start, isolate.sourceRange.codePoint.end).join('')).toBe(isolate.text);
      for (const child of isolate.children) expect(isolate.text.slice(child.start, child.end)).toBe(child.text);
    }
  });
});

describe('planNestedIsolation', () => {
  it('equals the flat plan where nothing is nested', () => {
    for (const [text, direction] of [
      ['این API با 10-20 است', 'rtl'], ['hello سلام and دنیا', 'ltr'], ['سلام\n10-20\nدنیا', 'ltr'], ['سلام 10-20', 'ltr'], ['10-20 سلام', 'ltr']
    ] as const) {
      expect(planNestedIsolation(text, direction)).toEqual(planInlineIsolation(text, direction).map((isolate) => ({ ...isolate, children: [] })));
    }
  });

  it('keeps formatting that a host put inside the phrase', () => {
    expect(shapeOf(new MarkdownIt().use(markdownItBidi).render('Notes say مدت **10-20** دقیقه today.'))).toBe('Notes say [مدت {10-20} دقیقه] today.');
    expect(new MarkdownIt().use(markdownItBidi).render('Notes say **مدت 10-20** دقیقه today.')).toContain('<strong>');
  });
});
