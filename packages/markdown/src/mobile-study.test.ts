// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import MarkdownIt from 'markdown-it';
import { analyzeBidiMarkdown, createBidiMarkdownStream, markdownItBidi } from './index.js';
import { MEDICAL_REVIEW_CASES, MEDICAL_REVIEW_MARKDOWN, MOBILE_MEDICAL_MARKDOWN, MOBILE_QUERY_MARKDOWN, QUERY_LITERALS } from '../../../scripts/fixtures/chatgpt-mobile-oct2.js';

describe('October 2 curated mobile Markdown examples', () => {
  it.each([MOBILE_MEDICAL_MARKDOWN, MOBILE_QUERY_MARKDOWN, MEDICAL_REVIEW_MARKDOWN])('preserves source and decoded visible text while adding only presentation metadata', (source) => {
    const report = analyzeBidiMarkdown(new MarkdownIt({ html: false }), source);
    const before = document.createElement('main');
    before.innerHTML = new MarkdownIt({ html: false }).render(source);
    const after = document.createElement('main'); after.innerHTML = report.html;
    expect(report.source).toBe(source);
    expect(after.textContent).toBe(before.textContent);
    const styles = (body: HTMLElement): Array<string | null> =>
      [...body.querySelectorAll('h2,p,blockquote,li,table,th,td')].map((element) => element.getAttribute('style'));
    expect(styles(after)).toEqual(styles(before));
  });

  it('separates Persian prose, multiword terms, English formulas, lists and quotes', () => {
    const report = analyzeBidiMarkdown(new MarkdownIt({ html: false }), MOBILE_MEDICAL_MARKDOWN);
    const body = document.createElement('main'); body.innerHTML = report.html;
    expect(body.querySelector('h2')?.getAttribute('dir')).toBe('rtl');
    expect([...body.querySelectorAll('p')].map((element) => element.getAttribute('dir'))).toEqual(['rtl', 'rtl', 'ltr', 'rtl', 'ltr', 'rtl']);
    expect([...body.querySelectorAll('li')].map((element) => element.getAttribute('dir'))).toEqual(['rtl', 'ltr']);
    expect([...body.querySelectorAll('bdi')].map((element) => element.textContent)).toEqual(expect.arrayContaining(['Capsule', 'Macrophage', 'opsonin', 'Pyruvate kinase']));
    expect(body.textContent).toContain('IgG / IgM + C3b → phagocytosis ↑');
    expect(body.textContent).toContain('PEP + ADP → Pyruvate + ATP');
  });

  it('preserves literal query syntax with explicit code boundaries, without interpreting its meaning', () => {
    const report = analyzeBidiMarkdown(new MarkdownIt({ html: false }), MOBILE_QUERY_MARKDOWN);
    const body = document.createElement('main'); body.innerHTML = report.html;
    const code = [...body.querySelectorAll('code')];
    expect(code.map((element) => element.textContent)).toEqual([...QUERY_LITERALS, `${QUERY_LITERALS.join('\n')}\n`]);
    expect(code.map((element) => element.getAttribute('dir'))).toEqual(['ltr', 'ltr', 'ltr', 'ltr']);
  });

  it.each(['ltr', 'rtl'] as const)('preserves authored %s table layout independently of cell direction and alignment', (direction) => {
    const parser = new MarkdownIt({ html: false });
    parser.core.ruler.after('inline', 'authored_table_layout', (state) => {
      for (const token of state.tokens) if (token.type === 'table_open') token.attrSet('dir', direction);
    });
    markdownItBidi(parser);
    const body = document.createElement('main'); body.innerHTML = parser.render(MEDICAL_REVIEW_MARKDOWN);
    expect(body.querySelector('table')?.getAttribute('dir')).toBe(direction);
    expect([...body.querySelectorAll('th,td')].map((cell) => cell.getAttribute('dir'))).toEqual(['ltr', 'rtl', 'ltr', 'rtl']);
    expect([...body.querySelectorAll('th,td')].map((cell) => cell.getAttribute('style')))
      .toEqual(['text-align:left', 'text-align:center', 'text-align:left', 'text-align:center']);
    expect(body.querySelector('blockquote')?.getAttribute('dir')).toBe('rtl');
    expect([...body.querySelectorAll('li')].map((item) => item.getAttribute('dir'))).toEqual(['rtl', 'ltr']);
  });

  it.each(MEDICAL_REVIEW_CASES.filter((item) => item.options))(
    'honors explicit intent and source at each rich Markdown stream boundary: $id', (item) => {
      for (let split = 0; split <= item.source.length; split += 1) {
        const stream = createBidiMarkdownStream(new MarkdownIt({ html: false }), item.options);
        stream.push(item.source.slice(0, split));
        stream.push(item.source.slice(split));
        const final = stream.finish();
        expect(final.direction.text, `${item.id} at ${split}`).toBe(item.source);
        expect(final.direction.direction, `${item.id} at ${split}`).toBe(item.direction);
      }
    }
  );
});
