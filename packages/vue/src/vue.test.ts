import { describe, expect, it } from 'vitest';
import { createSSRApp, h, ref } from 'vue';
import { renderToString } from '@vue/server-renderer';
import { BidiIsolate, BidiMessage, useBidiDirection, useBidiStream } from './index.js';

describe('Vue adapter', () => {
  it('passes ordinary LTR content through without BidiLens markup', async () => {
    const source = 'React is a very popular JavaScript library.';
    const app = createSSRApp({ render: () => h(BidiMessage, { text: source }) });
    const html = await renderToString(app);
    expect(html).toBe(`<p>${source}</p>`);
    expect(html).not.toContain('dir=');
    expect(html).not.toContain('data-bidilens');
    expect(html).not.toContain('style=');

    const styled = createSSRApp({ render: () => h(BidiMessage, { text: source, className: 'message' }) });
    expect(await renderToString(styled)).toBe(`<p class="message">${source}</p>`);
  });

  it('supports explicit annotation for stable integration markers', async () => {
    const app = createSSRApp({ render: () => h(BidiMessage, { text: 'Hello world', intervention: 'always' }) });
    const html = await renderToString(app);
    expect(html).toContain('dir="ltr"');
    expect(html).toContain('data-bidilens-block');
    expect(html).not.toContain('text-align:');
  });

  it.each(['hello', 'سلام دنیا'])('keeps the requested alignment for %s', async (text) => {
    const app = createSSRApp({ render: () => h(BidiMessage, { text, textAlign: 'center' }) });
    expect(await renderToString(app)).toContain('style="text-align:center;"');
  });

  it.each([
    ['مدت 10-20 دقیقه', '[مدت {10-20} دقیقه]'],
    ['مرحبا 12:30 PM يا عالم', '[مرحبا {12:30 PM} يا عالم]'],
    ['از 10-20 تا 30-40 دقیقه', '[از {10-20} تا {30-40} دقیقه]'],
    ['مدت 10 دقیقه', '[مدت 10 دقیقه]'],
    ['سلام API دنیا', '[سلام] {API} [دنیا]']
  ])('keeps the quoted phrase %s whole', async (value, phrase) => {
    const app = createSSRApp({ render: () => h(BidiMessage, { text: `Meeting notes say ${value} this morning.` }) });
    // `[` stands for a right-to-left isolate and `{` for a left-to-right one.
    const shape = (await renderToString(app)).split(/(<[^>]*>)/u).reduce<{ out: string; open: string[] }>((state, part) => {
      if (part.startsWith('<bdi')) {
        const rtl = part.includes('dir="rtl"');
        return { out: state.out + (rtl ? '[' : '{'), open: [...state.open, rtl ? ']' : '}'] };
      }
      if (part === '</bdi>') return { out: state.out + state.open.at(-1)!, open: state.open.slice(0, -1) };
      return part.startsWith('<') ? state : { ...state, out: state.out + part };
    }, { out: '', open: [] }).out;
    expect(shape).toBe(`Meeting notes say ${phrase} this morning.`);
  });

  it('starts over when the text changes after finish()', () => {
    const source = ref('hello');
    const stream = useBidiStream(source);
    stream.finish();
    source.value = 'hello world';
    expect(stream.snapshot.value).toMatchObject({ text: 'hello world', finished: false });
    source.value = 'hello world again';
    expect(stream.finish().text).toBe('hello world again');
  });

  it('exports real Vue component definitions', () => {
    expect(BidiMessage.name).toBe('BidiMessage');
    expect(BidiIsolate.name).toBe('BidiIsolate');
    expect(BidiMessage.props).toHaveProperty('text');
  });

  it('detects the flagship sentence through a reactive ref', () => {
    const source = ref('React یک کتابخانه جاوااسکریپت بسیار محبوب است.');
    expect(useBidiDirection(source).value).toBe('rtl');
  });

  it('supports getter sources and explicit English direction', () => {
    expect(useBidiDirection(() => 'The word کتاب is Persian.').value).toBe('ltr');
    expect(useBidiDirection('سلام').value).toBe('rtl');
  });

  it('reacts when the source ref changes', () => {
    const source = ref('Hello world');
    const direction = useBidiDirection(source);
    expect(direction.value).toBe('ltr');
    source.value = 'سلام دنیا';
    expect(direction.value).toBe('rtl');
    expect(source.value).toBe('سلام دنیا');
  });

  it('supports explicit neutral fallback for symbols', () => {
    expect(useBidiDirection('---', { fallback: 'neutral' }).value).toBe('neutral');
    expect(useBidiDirection('---', { fallback: 'ltr' }).value).toBe('ltr');
    expect(useBidiDirection('---', { fallback: 'rtl' }).value).toBe('rtl');
  });

  it('keeps English-majority mixed content LTR', () => {
    const direction = useBidiDirection('The word کتاب means book.');
    expect(direction.value).toBe('ltr');
    expect(typeof direction.value).toBe('string');
  });

  it('does not classify technical-only content as RTL', () => {
    expect(useBidiDirection('https://example.com', { fallback: 'neutral' }).value).toBe('neutral');
    expect(useBidiDirection('npm install', { fallback: 'ltr' }).value).toBe('ltr');
  });

  it('preserves the Vue component prop surface and updates computed output', () => {
    expect(BidiMessage.props).toHaveProperty('as');
    expect(BidiMessage.props).toHaveProperty('className');
    expect(BidiMessage.props).toHaveProperty('fallback');
    expect(BidiIsolate.props).toHaveProperty('direction');
    expect(BidiIsolate.name).toBe('BidiIsolate');
    const source = ref('---');
    const direction = useBidiDirection(source, { fallback: 'neutral' });
    expect(direction.value).toBe('neutral');
    source.value = 'The API is ready.';
    expect(direction.value).toBe('ltr');
    source.value = 'API در دسترس است.';
    expect(direction.value).toBe('rtl');
    expect(typeof direction.value).toBe('string');
  });

  it('streams appended refs without duplicating the initial source', () => {
    const source = ref('React ');
    const stream = useBidiStream(source);
    expect(stream.snapshot.value.text).toBe('React ');
    expect(stream.snapshot.value.direction).toBe('ltr');
    source.value += 'یک کتابخانه جاوااسکریپت بسیار محبوب است.';
    expect(stream.snapshot.value.text).toBe(source.value);
    expect(stream.snapshot.value.direction).toBe('rtl');
    expect(stream.snapshot.value.locked).toBe(false);
    const final = stream.finish();
    expect(final.finished).toBe(true);
    expect(final.direction).toBe('rtl');
  });

  it('resets a stream when a reactive source is replaced', () => {
    const source = ref('Hello world');
    const stream = useBidiStream(source);
    source.value = 'سلام دنیا';
    expect(stream.snapshot.value.text).toBe('سلام دنیا');
    expect(stream.snapshot.value.direction).toBe('rtl');
    const reset = stream.reset();
    expect(reset.text).toBe('');
    expect(reset.finished).toBe(false);
  });

  it('SSR-renders the flagship with semantic block and inline directions', async () => {
    const source = 'React یک کتابخانه جاوااسکریپت بسیار محبوب است.';
    const app = createSSRApp({ render: () => h(BidiMessage, { text: source, as: 'article', className: 'message' }) });
    const html = await renderToString(app);
    expect(html).toContain('<article dir="rtl" class="message" data-bidilens-block');
    expect(html).toContain('<bdi dir="ltr" data-bidilens-isolate');
    expect(html).toContain('data-bidilens-kind="identifier"');
    expect(html).toContain('>React</bdi>');
    expect(html).not.toContain('text-align:');
  });

  it('keeps an RTL paragraph base while honoring physical-left alignment', async () => {
    const source = 'React یک کتابخانه بسیار محبوب است.';
    const app = createSSRApp({
      render: () => h(BidiMessage, { text: source, textAlign: 'left' })
    });
    const html = await renderToString(app);
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('text-align:left');
    expect(html).not.toContain('text-align:start');
    expect(html).toContain('>React</bdi>');
  });

  it('leaves host class and inherited physical alignment available during intervention', async () => {
    const app = createSSRApp({
      render: () => h('section', { style: { textAlign: 'left' } }, [
        h(BidiMessage, { text: 'React یک کتابخانه محبوب است.', class: 'author-left' })
      ])
    });
    const html = await renderToString(app);
    expect(html).toContain('<section style="text-align:left;">');
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('author-left');
    expect(html).not.toContain('text-align:start');
    expect(html.match(/text-align:/gu)).toHaveLength(1);
  });

  it('retains an explicit direction-relative alignment request', async () => {
    const app = createSSRApp({
      render: () => h(BidiMessage, { text: 'سلام دنیا', textAlign: 'start' })
    });
    expect(await renderToString(app)).toContain('text-align:start');
  });

  it('uses caller-specific identifiers for direction and isolation', async () => {
    const source = 'internalplatform \u062e\u0648\u0628 \u0627\u0633\u062a.';
    expect(useBidiDirection(source, { technicalIdentifiers: ['InternalPlatform'] }).value).toBe('rtl');
    const app = createSSRApp({
      render: () => h(BidiMessage, { text: source, technicalIdentifiers: ['InternalPlatform'] })
    });
    const html = await renderToString(app);
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('>internalplatform</bdi>');
  });

  it('uses inherited direction for a neutral SSR block and renders isolate slots', async () => {
    const app = createSSRApp({
      render: () => h('section', [
        h(BidiMessage, { text: '---', inheritedDirection: 'rtl' }),
        h(BidiIsolate, { direction: 'ltr' }, { default: () => 'v2.1.0' })
      ])
    });
    const html = await renderToString(app);
    expect(html).toContain('<p dir="rtl"');
    expect(html).not.toContain('dir="neutral"');
    expect(html).toContain('<bdi dir="ltr">v2.1.0</bdi>');
    expect(html).toContain('data-bidilens-block');
  });
});
