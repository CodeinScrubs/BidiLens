import MarkdownIt from 'markdown-it';
import { describe, expect, it } from 'vitest';
import { analyzeBidiMarkdown, createBidiMarkdownStream, markdownItBidi, rehypeBidi, remarkBidi } from './index.js';

const PERSIAN = 'سلام دنیا این یک متن فارسی است';
type Hast = Parameters<ReturnType<typeof rehypeBidi>>[0];
type Mdast = Parameters<ReturnType<typeof remarkBidi>>[0];
const text = (value: string) => ({ type: 'text', value });
const element = (tagName: string, children: unknown[] = [], properties = {}) => ({ type: 'element', tagName, properties, children });
const hastDir = (node: ReturnType<typeof element>): unknown => {
  rehypeBidi()({ type: 'root', children: [node, element('p', [text(PERSIAN)])] } as unknown as Hast);
  return (node.properties as { dir?: string }).dir;
};
const mdastDir = (node: { type: string; children: unknown[]; data?: { hProperties?: { dir?: string } } }): unknown => {
  remarkBidi()({ type: 'root', children: [node, { type: 'paragraph', children: [text(PERSIAN)] }] } as unknown as Mdast);
  return node.data?.hProperties?.dir;
};
const firstDir = (html: string): string | undefined => /<(?:p|li)[^>]*? dir="([^"]+)"/u.exec(html)?.[1];
const render = (source: string): string => new MarkdownIt().use(markdownItBidi).render(source);

describe('what decides the direction of a block', () => {
  it.each([`- hello\n  - ${PERSIAN}`, `- hello\n\n  - ${PERSIAN}`])('does not read a nested list for its parent: %j', (source) => {
    expect(firstDir(render(source))).toBe('ltr');
    expect(analyzeBidiMarkdown(new MarkdownIt(), source).blocks[0]!.direction).toBe('ltr');
  });

  it('reads a nested list for an item without text', () => {
    expect(firstDir(render(`- - ${PERSIAN}`))).toBe('rtl');
    expect(hastDir(element('li', [element('ul', [element('li', [text(PERSIAN)])])]))).toBe('rtl');
    expect(hastDir(element('li', [text('hello'), element('ul', [element('li', [text(PERSIAN)])])]))).toBe('ltr');
  });

  it('keeps the words around a break or code apart in every adapter', () => {
    const source = (between: string): string => `Discussion${between}React سلام دنیا`;
    for (const between of ['  \n', '\\\n', '`x`']) expect(firstDir(render(source(between))), between).toBe('ltr');
    for (const between of [element('br'), element('code', [text('x')])]) {
      expect(hastDir(element('p', [text('Discussion'), between, text('React سلام دنیا')]))).toBe('ltr');
    }
    for (const between of [{ type: 'break' }, { type: 'inlineCode', value: 'x' }]) {
      expect(mdastDir({ type: 'paragraph', children: [text('Discussion'), between, text('React سلام دنیا')] })).toBe('ltr');
    }
    // Formatting inside a word does not split it.
    expect(hastDir(element('p', [text('Rea'), element('b', [text('ct')]), text(' سلام دنیا')]))).toBe('rtl');
  });

  it('reads the alternative text of an image only when there is no other text', () => {
    const alt = 'متن بسیار طولانی فارسی';
    expect(firstDir(`${render(`Review ![${alt}](a.png) here\n\n${PERSIAN}`)}`)).toBe('ltr');
    expect(firstDir(render(`![${alt}](a.png)`))).toBe('rtl');
    for (const image of [{ type: 'image', alt, url: 'a.png' }, { type: 'imageReference', alt, identifier: 'a' }]) {
      expect(mdastDir({ type: 'paragraph', children: [text('Review '), image, text(' here')] })).toBe('ltr');
      expect(mdastDir({ type: 'paragraph', children: [image] })).toBe('rtl');
    }
    const image = element('img', [], { alt });
    expect(hastDir(element('p', [text('Review '), image, text(' here')]))).toBe('ltr');
    expect(hastDir(element('p', [image]))).toBe('rtl');
  });
});

describe('tokens that a host keeps', () => {
  const edited = (before: string, after: string, change?: () => [string, string][]): string => {
    const markdown = new MarkdownIt().use(markdownItBidi);
    const tokens = markdown.parse(before, {});
    markdown.renderer.render(tokens, markdown.options, {});
    if (change) tokens[0]!.attrs = change();
    tokens[1]!.content = tokens[1]!.children![0]!.content = after;
    markdown.renderer.render(tokens, markdown.options, {});
    return markdown.renderer.render(tokens, markdown.options, {});
  };

  it.each([
    ['سلام دنیا', 'hello very long سلام'], ['hello', 'سلام دنیا'], ['سلام دنیا', 'hello'], ['hello very long سلام', 'سلام دنیا']
  ])('renders %j edited to %j like new text', (before, after) => {
    expect(edited(before, after)).toBe(render(after));
  });

  it('keeps what the host sets between two renders', () => {
    const html = edited('سلام دنیا', 'سلام دنیا', () => [['dir', 'ltr'], ['class', 'mine'], ['id', 'x']]);
    expect(html).toContain('<p dir="ltr" class="mine" id="x">');
  });

  it('isolates Latin text in a block that the host made right-to-left', () => {
    const markdown = new MarkdownIt();
    markdown.core.ruler.push('host', (state) => { state.tokens[0]?.attrSet('dir', 'rtl'); });
    const document = analyzeBidiMarkdown(markdown, 'English only');
    expect(document.blocks[0]).toMatchObject({ direction: 'rtl', intervention: true });
    expect(document.html).toContain('<bdi dir="ltr"');
  });

  it('plans the isolates that it renders', () => {
    const document = analyzeBidiMarkdown(new MarkdownIt(), 'سلام ۱۲٫۵ دنیا', { excludeTechnicalTokens: false });
    expect(document.blocks[0]!.analysis.isolations).toHaveLength(document.html.match(/<bdi/gu)!.length);
  });
});

describe('Markdown stream guarantees', () => {
  it.each([
    ['    سلام\n\n', '    ادامه'], ['\tسلام\n\n', '\tادامه'], ['سلام دنیا\n\n    کد\r\n\r\n', '    ادامه'], ['\n    سلام\n\n', '    ادامه']
  ])('does not call %j stable when %j can extend it', (first, second) => {
    const stream = createBidiMarkdownStream(new MarkdownIt());
    stream.push(first);
    const { stableThrough } = stream.getUpdate();
    stream.push(second);
    for (const region of stream.finish().dirtyRegions) expect(region.start).toBeGreaterThanOrEqual(stableThrough);
  });

  it('still reports a finished paragraph as stable', () => {
    const stream = createBidiMarkdownStream(new MarkdownIt());
    stream.push('سلام دنیا\n\n');
    expect(stream.getUpdate().stableThrough).toBe(11);
  });

  it('reports a different control at the same place', () => {
    const stream = createBidiMarkdownStream(new MarkdownIt());
    const before = stream.reset('hello\u2066').document.security.findings;
    const { securityDelta, document } = stream.reset('hello\u2067');
    const removed = new Set(securityDelta.removed.map((finding) => JSON.stringify(finding)));
    const rebuilt = [...before.filter((finding) => !removed.has(JSON.stringify(finding))), ...securityDelta.added];
    expect(securityDelta.added.length).toBeGreaterThan(0);
    expect(rebuilt).toEqual(document.security.findings);
  });

  it('is not affected by changes to a returned document', () => {
    const stream = createBidiMarkdownStream(new MarkdownIt());
    stream.push('سلام دنیا');
    const { html, blocks } = stream.finish().document;
    const result = stream.finish().document;
    result.html = 'edited';
    result.blocks[0]!.direction = 'ltr';
    expect(stream.finish().document.html).toBe(html);
    expect(blocks[0]!.text).toBe('سلام دنیا');
    expect(stream.reset('سلام دنیا').document.blocks[0]!.direction).toBe('rtl');
  });
});
