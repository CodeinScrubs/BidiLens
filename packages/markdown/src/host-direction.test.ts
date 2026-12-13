import { expect, it } from 'vitest';
import MarkdownIt from 'markdown-it';
import type { Root as MdastRoot } from 'mdast';
import type { Root as HastRoot } from 'hast';
import { analyzeBidiMarkdown, createBidiMarkdownStream, markdownItBidi, rehypeBidi, remarkBidi } from './index.js';

function withHostDirections() {
  const md = new MarkdownIt();
  md.core.ruler.after('inline', 'host', ({ tokens }) => {
    const directions = ['LTR', 'rtl', 'auto'];
    for (const token of tokens) {
      if (token.type !== 'paragraph_open' || !directions.length) continue;
      token.attrSet('DIR', directions.shift()!);
      token.attrSet('lang', 'fa');
    }
  });
  return md;
}

it('keeps identical paragraphs independent through batch rendering and stream reconciliation', () => {
  const text = 'سلام دنیا React';
  const source = Array(4).fill(text).join('\n\n');
  const md = withHostDirections();
  const batch = analyzeBidiMarkdown(md, source);
  const paragraphs = batch.html.trim().split('\n');
  expect(paragraphs[0]).toMatch(/^<p DIR="LTR" lang="fa"><bdi dir="rtl"[^>]*>سلام دنیا<\/bdi> <bdi dir="ltr"[^>]*>React<\/bdi><\/p>$/u);
  expect(paragraphs[1]).toMatch(/^<p DIR="rtl" lang="fa">سلام دنیا <bdi dir="ltr"/u);
  expect(paragraphs[2]).toBe('<p DIR="auto" lang="fa">سلام دنیا React</p>');
  expect(paragraphs[3]).toContain('<p dir="rtl"');
  expect(batch.blocks.slice(0, 2).map(block => block.direction)).toEqual(['ltr', 'rtl']);
  expect(batch.blocks[2]?.intervention).toBe(false);
  const session = createBidiMarkdownStream(md);
  for (const c of source) session.push(c);
  expect(session.finish().document).toEqual(batch);
});

it('respects authored heading, cell, list, quote and code attributes on repeated rendering', () => {
  const md = new MarkdownIt();
  markdownItBidi(md);
  const env = {};
  const tokens = md.parse('# سلام\n\n| سلام |\n| --- |\n| دنیا |\n\n> سلام\n\n- تست\n\n    text', env);
  const tags = ['h1', 'th', 'td', 'blockquote', 'li'];
  for (const t of tokens) if (t.nesting === 1 && tags.includes(t.tag)) t.attrSet('dir', 'ltr');
  const render = () => md.renderer.render(tokens, md.options, env);
  const first = render();
  for (const tag of tags) expect(first).toContain(`<${tag} dir="ltr">`);
  expect(render()).toBe(first);
  const code = md.parse('سلام `code`', env);
  const inline = code.find(t => t.type === 'inline')!.children!.find(t => t.type === 'code_inline')!;
  inline.attrSet('dir', 'rtl');
  md.renderer.render(code, md.options, env);
  expect(inline.attrGet('dir')).toBe('rtl');
});

it('preserves remark host attributes for prose and code', () => {
  const tree: MdastRoot = { type: 'root', children: [
    { type: 'paragraph', data: { hProperties: { dir: 'ltr', lang: 'fa' } }, children: [{ type: 'text', value: 'سلام دنیا' }] },
    { type: 'code', data: { hProperties: { dir: 'auto' } }, value: 'سلام' }
  ] };
  const original = structuredClone(tree);
  remarkBidi()(tree);
  expect(tree).toEqual(original);
});

it('rehype respects host auto, uses a fixed base for inline isolates and leaves code alone', () => {
  const tree: HastRoot = { type: 'root', children: [
    { type: 'element', tagName: 'p', properties: { dir: 'auto' }, children: [{ type: 'text', value: 'سلام React' }] },
    { type: 'element', tagName: 'code', properties: { dir: 'rtl' }, children: [{ type: 'text', value: 'سلام' }] },
    { type: 'element', tagName: 'p', properties: { dir: 'ltr', style: 'text-align:left' },
      children: [{ type: 'text', value: 'سلام دنیا React' }] }
  ] };
  const before = structuredClone(tree);
  rehypeBidi()(tree);
  expect(tree.children.slice(0, 2)).toEqual(before.children.slice(0, 2));
  expect(tree.children[2]).toMatchObject({
    properties: { dir: 'ltr', style: 'text-align:left' },
    children: [{ tagName: 'bdi', properties: { dir: 'rtl' } }, { value: ' ' },
      { tagName: 'bdi', properties: { dir: 'ltr' }, children: [{ value: 'React' }] }]
  });
  const once = structuredClone(tree);
  rehypeBidi()(tree);
  expect(tree).toEqual(once);
});
