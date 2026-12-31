// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BLOCK_SELECTOR,
  DEFAULT_CODE_SELECTOR,
  applyBidi,
  installBidiStyles,
  observeBidi,
  restoreBidi
} from './index.js';

describe('DOM adapter', () => {
  it('does not let an authored isolate outvote its surrounding prose', () => {
    document.body.innerHTML = `<main>
      <p>Translate <bdi dir="rtl">«این پیام به صورت خودکار ارسال شده است»</bdi> now.</p>
      <ul><li>کاربر گفت: <bdi>Can you send me the report before tomorrow morning?</bdi></li></ul>
      <p><bdi>سلام</bdi></p>
    </main>`;
    const root = document.querySelector('main')!;
    const before = root.innerHTML;
    const isolates = [...root.querySelectorAll('bdi')];
    for (let pass = 0; pass < 2; pass += 1) {
      applyBidi(root);
      expect([...root.querySelectorAll('p,li')].map((node) => node.getAttribute('dir'))).toEqual(['ltr', 'rtl', 'ltr']);
      expect(root.querySelectorAll('bdi')).toHaveLength(isolates.length);
      isolates.forEach((node, i) => expect(root.querySelectorAll('bdi')[i]).toBe(node));
    }
    restoreBidi(root);
    expect(root.innerHTML).toBe(before);
  });

  it('still counts text edited inside an isolate it created itself', () => {
    document.body.innerHTML = '<main><p>Say hello to سلام</p></main>';
    const root = document.querySelector('main')!;
    applyBidi(root);
    root.querySelector('bdi')!.textContent = 'این یک پیام جدید با متن بسیار طولانی است';
    applyBidi(root);
    expect(root.querySelector('p')!.dir).toBe('rtl');
  });

  it('keeps a nested list, breaks and code out of the sentence around them', () => {
    const persian = 'سلام دنیا این یک متن فارسی است';
    document.body.innerHTML = `<main><ul><li id="outer">hello<ul><li>${persian}</li></ul></li><li id="empty"><ul><li>${persian}</li></ul></li></ul>
      <p id="break">Discussion<br>React سلام دنیا</p><p id="code">Discussion<code>x</code>React سلام دنیا</p><p id="split">Rea<b>ct</b> سلام دنیا</p></main>`;
    applyBidi(document.querySelector('main')!);
    const directions = ['outer', 'empty', 'break', 'code', 'split'].map((id) => document.getElementById(id)!.dir);
    expect(directions).toEqual(['ltr', 'rtl', 'ltr', 'ltr', 'rtl']);
  });

  it('removes its isolates when a block becomes neutral', () => {
    document.body.innerHTML = '<main><p>سلام دنیا React</p></main>';
    const root = document.querySelector('main')!;
    const paragraph = root.querySelector('p')!;
    const options = { intervention: 'always', fallback: 'neutral' } as const;
    applyBidi(root, options);
    paragraph.firstChild!.textContent = '';
    paragraph.querySelector('bdi')!.textContent = '123';
    applyBidi(root, options);
    expect(paragraph.querySelector('bdi')).toBeNull();
    expect(paragraph.textContent).toBe('123');
  });

  it.each(['inside', 'outside'])('keeps a backward selection between a changed block and one %s', (place) => {
    document.body.innerHTML = '<main><p id="a">سلام دنیا React خوب</p><p id="b">این Vue است</p></main><p id="c">after</p>';
    const root = document.querySelector('main')!;
    const selection = document.getSelection()!;
    const end = document.getElementById(place === 'inside' ? 'b' : 'c')!.firstChild!;
    selection.setBaseAndExtent(end, 3, document.getElementById('a')!.firstChild!, 12);
    const selected = selection.toString();
    applyBidi(root);
    expect(root.querySelectorAll('bdi').length).toBeGreaterThan(1);
    expect(selection.toString()).toBe(selected);
    const range = document.createRange();
    range.setStart(document.getElementById('a')!, 0);
    range.setEnd(selection.focusNode!, selection.focusOffset);
    expect(range.toString()).toHaveLength(12);
  });

  it.each([
    '<span hidden>Very lengthy English prose about invisible application metadata and identifiers</span>',
    '<span style="display:none">Very lengthy English prose about invisible application metadata and identifiers</span>',
    '<span style="display:inline-block;content-visibility:hidden">Very lengthy English prose about invisible application metadata and identifiers</span>',
    '<script type="application/json">{"description":"Very lengthy English prose about invisible application metadata"}</script>',
    '<style>.metadata { content: "Very lengthy English prose about invisible application metadata"; }</style>',
    '<template>Very lengthy English prose about invisible application metadata</template>'
  ])('ignores unrendered direction evidence and keeps its subtree intact: %s', (metadata) => {
    document.body.innerHTML = `<main><p>سلام React دنیا ${metadata}</p></main>`;
    const root = document.querySelector('main')!;
    const paragraph = root.querySelector('p')!;
    const unrendered = paragraph.lastElementChild!;
    const markup = unrendered.outerHTML;
    const children = [...unrendered.childNodes];
    const source = paragraph.textContent;
    applyBidi(root);
    expect(paragraph.dir).toBe('rtl');
    expect(paragraph.querySelector('bdi')?.textContent).toBe('React');
    expect(unrendered.outerHTML).toBe(markup);
    expect([...unrendered.childNodes]).toEqual(children);
    expect(paragraph.textContent).toBe(source);
    restoreBidi(root);
    expect(paragraph.textContent).toBe(source);
    expect(unrendered.outerHTML).toBe(markup);
  });

  it('does not isolate RTL text inside an unrendered child of visible English prose', () => {
    document.body.innerHTML = '<main><p>Hello world. <span hidden>سلام دنیا</span></p></main>';
    const root = document.querySelector('main')!;
    const hidden = root.querySelector('[hidden]')!;
    const children = [...hidden.childNodes];
    applyBidi(root);
    expect(hidden.querySelector('bdi')).toBeNull();
    expect([...hidden.childNodes]).toEqual(children);
  });

  it('counts a hidden-attributed subtree when authored CSS actually displays it', () => {
    document.head.innerHTML = '<style>.force-display { display: inline !important; }</style>';
    document.body.innerHTML = '<main><p>سلام دنیا <span hidden class="force-display">Many ordinary English words describe a very long visible paragraph.</span></p></main>';
    const root = document.querySelector('main')!;
    const paragraph = root.querySelector('p')!;
    expect(getComputedStyle(root.querySelector('span')!).display).toBe('inline');
    applyBidi(root);
    expect(paragraph.dir).toBe('ltr');
    expect(paragraph.querySelector('bdi[dir="rtl"]')?.textContent).toBe('سلام دنیا');
  });

  it.each(['inline', 'inline list-item'])('counts %s content when content-visibility containment does not apply', (display) => {
    document.body.innerHTML = `<main><p>سلام دنیا <span style="display:${display};content-visibility:hidden">Many ordinary English words describe a very long visible paragraph.</span></p></main>`;
    const root = document.querySelector('main')!;
    applyBidi(root);
    expect(root.querySelector('p')!.dir).toBe('ltr');
    expect(root.querySelector('bdi[dir="rtl"]')?.textContent).toBe('سلام دنیا');
  });

  it('keeps candidates below hidden ancestors untouched', () => {
    document.body.innerHTML = '<main><section hidden><p>سلام React دنیا</p><code>سلام</code></section></main>';
    const root = document.querySelector('main')!;
    const original = root.innerHTML;
    applyBidi(root);
    expect(root.innerHTML).toBe(original);
  });

  it('keeps an owned wrapper stable when a host adds absent metadata', () => {
    document.body.innerHTML = '<main><p>سلام React دنیا</p></main>';
    const root = document.querySelector('main')!;
    applyBidi(root);
    const oldWrapper = root.querySelector('bdi')!;
    const hidden = document.createElement('span');
    hidden.hidden = true;
    hidden.textContent = 'Long hidden English prose should not make nested generated wrappers';
    oldWrapper.append(hidden);
    const source = root.textContent;
    applyBidi(root);
    expect(oldWrapper.isConnected).toBe(true);
    expect(root.querySelector('bdi bdi')).toBeNull();
    expect(root.querySelector('bdi')?.textContent).toBe(`React${hidden.textContent}`);
    const wrapper = root.querySelector('bdi');
    expect(applyBidi(root).isolated).toBe(0);
    expect(root.querySelector('bdi')).toBe(wrapper);
    expect(root.textContent).toBe(source);
    expect(hidden.parentElement).toBe(oldWrapper);
  });

  it.each(['<span hidden>metadata</span>', '<span style="display:none">metadata</span>',
    '<span hidden><bdi dir="rtl">metadata</bdi><code>code</code></span>',
    '<script type="application/json">{"value":"metadata"}</script>'])(
    'keeps a visually continuous token together across absent metadata: %s', (metadata) => {
      document.body.innerHTML = `<main><p>سلام https://example${metadata}.com/path پایان</p></main>`;
      const root = document.querySelector('main')!;
      const absent = root.querySelector('span,script')!;
      const source = root.textContent;
      applyBidi(root);
      expect(root.querySelectorAll('bdi[data-bidilens-isolate]')).toHaveLength(1);
      const wrapper = root.querySelector('bdi[data-bidilens-isolate]')!;
      expect(wrapper.contains(absent)).toBe(true);
      expect(wrapper.textContent).toBe(`https://example${absent.textContent}.com/path`);
      expect(applyBidi(root).isolated).toBe(0);
      expect(root.querySelector('bdi[data-bidilens-isolate]')).toBe(wrapper);
      expect(root.textContent).toBe(source);
      restoreBidi(root);
      expect(root.querySelector('span,script')).toBe(absent);
      expect(root.textContent).toBe(source);
    });

  it('refreshes direction and isolation after an explicit flush reveals prose', () => {
    document.body.innerHTML = '<main><p>سلام دنیا <span hidden>Many ordinary English words describe a very long visible paragraph.</span></p></main>';
    const root = document.querySelector('main')!;
    const paragraph = root.querySelector('p')!;
    const span = root.querySelector('span')!;
    const watcher = observeBidi(root as HTMLElement);
    expect(paragraph.dir).toBe('rtl');
    span.removeAttribute('hidden');
    watcher.flush();
    watcher.disconnect();
    expect(paragraph.dir).toBe('ltr');
    expect(paragraph.querySelector('bdi[dir="rtl"]')?.textContent).toBe('سلام دنیا');
  });

  it.each(['سلام CN <strong>IX</strong> پایان', 'لینک https://<strong>example</strong>.com را باز کنید.', 'سلام <strong>hello</strong> world پایان'])(
    'isolates complete inline phrases across formatting: %s', (html) => {
      document.body.innerHTML = `<main><p>${html}</p></main>`;
      const root = document.querySelector('main')!;
      const paragraph = root.querySelector('p')!;
      const strong = root.querySelector('strong')!;
      const source = paragraph.textContent;
      let clicked = 0;
      strong.addEventListener('click', () => clicked += 1);
      applyBidi(root, { strategy: 'rtl' });
      expect(root.querySelectorAll('bdi')).toHaveLength(1);
      expect(root.querySelector('bdi strong')).toBe(strong);
      expect(root.querySelector('bdi')?.textContent).toMatch(/^(?:CN IX|https:\/\/example.com|hello world)$/u);
      expect(paragraph.textContent).toBe(source);
      const wrapper = root.querySelector('bdi');
      applyBidi(root, { strategy: 'rtl' });
      expect(root.querySelector('bdi')).toBe(wrapper);
      strong.dispatchEvent(new Event('click'));
      expect(clicked).toBe(1);
      restoreBidi(root);
      expect(root.querySelector('strong')).toBe(strong);
      expect(paragraph.textContent).toBe(source);
    });

  it('omits an entire unrepresentable cross-format run instead of splitting or cloning formatting', () => {
    document.body.innerHTML = '<main><p>قبل <strong>سلام https://</strong>example.com بعد</p></main>';
    const root = document.querySelector('main')!;
    const strong = root.querySelector('strong');
    applyBidi(root);
    expect(root.querySelector('strong')).toBe(strong);
    expect(root.querySelectorAll('bdi')).toHaveLength(0);
  });

  it('keeps representable wrappers stable when another run cannot be represented', () => {
    document.body.innerHTML = '<main><p>سلام <strong>سلام https://</strong>example.com و React دنیا.</p></main>';
    const root = document.querySelector('main')!;
    applyBidi(root);
    const wrapper = root.querySelector('bdi')!;
    expect(wrapper.textContent).toBe('React');
    expect(applyBidi(root).isolated).toBe(0);
    expect(root.querySelector('bdi')).toBe(wrapper);
  });

  it('retires owned wrappers enriched with newly authored direction boundaries', () => {
    document.body.innerHTML = '<main><p>سلام React دنیا.</p></main>';
    const root = document.querySelector('main')!;
    applyBidi(root);
    const wrapper = root.querySelector('bdi')!;
    const authored = document.createElement('bdi');
    authored.dir = 'rtl';
    authored.textContent = 'جدید';
    wrapper.append(authored);
    applyBidi(root);
    expect(wrapper.isConnected).toBe(false);
    expect(authored.parentElement?.tagName).toBe('P');
    const generated = root.querySelector('[data-bidilens-dom-generated]');
    expect(generated?.querySelector('bdi')).toBeNull();
    expect(applyBidi(root).isolated).toBe(0);
  });

  it('re-reads authored stylesheet direction after a class change on an owned element', () => {
    document.body.innerHTML = '<style>.rtl-host { direction: rtl; } .ltr-host { direction: ltr; }</style><main><p class="rtl-host">Hello world!</p></main>';
    const root = document.querySelector('main')!;
    const paragraph = root.querySelector('p')!;
    applyBidi(root);
    expect(paragraph.hasAttribute('data-bidilens-block')).toBe(true);
    paragraph.className = 'ltr-host';
    applyBidi(root);
    expect(paragraph.hasAttribute('data-bidilens-block')).toBe(false);
    expect(paragraph.hasAttribute('dir')).toBe(false);
  });
  it.each(['element', 'document', 'fragment'] as const)(
    'restoration without owned changes is a text-node no-op for a %s root', (kind) => {
      const doc = document.implementation.createHTMLDocument('no-op');
      const fragment = doc.createDocumentFragment();
      const paragraph = doc.createElement('p');
      const nodes = [doc.createTextNode('Hello'), doc.createTextNode(''), doc.createTextNode(' world')];
      paragraph.append(...nodes);
      const root = kind === 'document' ? doc : kind === 'fragment' ? fragment : doc.body;
      (kind === 'fragment' ? fragment : doc.body).append(paragraph);

      expect(restoreBidi(root)).toBe(0);
      expect([...paragraph.childNodes]).toEqual(nodes);
      for (const node of nodes) expect(node.parentNode).toBe(paragraph);
      expect(nodes.map((node) => node.data)).toEqual(['Hello', '', ' world']);
    }
  );

  it('restores an adjacent message without normalizing excluded editor nodes', () => {
    document.body.innerHTML = '<main><p id="message">سلام page 97</p><div contenteditable="true"></div></main>';
    const root = document.querySelector('main')!;
    const editor = root.querySelector('div')!;
    const nodes = [document.createTextNode('Hello'), document.createTextNode(''), document.createTextNode(' world')];
    editor.append(...nodes);
    const observer = new MutationObserver(() => {});
    observer.observe(editor, { subtree: true, childList: true, characterData: true });
    try {
      applyBidi(root, { skipSelector: '[contenteditable]' });
      expect(restoreBidi(root)).toBe(1);
      expect(root.querySelector('bdi')).toBeNull();
      expect(root.querySelector('p')?.textContent).toBe('سلام page 97');
      expect([...editor.childNodes]).toEqual(nodes);
      expect(observer.takeRecords()).toHaveLength(0);
      expect(restoreBidi(root)).toBe(0);
      expect(observer.takeRecords()).toHaveLength(0);
    } finally {
      observer.disconnect();
    }
  });

  it('does not normalize host text nodes when an annotated block becomes LTR', () => {
    document.body.innerHTML = '<main><p>سلام دنیا</p></main>';
    const root = document.querySelector('main')!;
    const paragraph = root.querySelector('p')!;
    applyBidi(root);
    const span = document.createElement('span');
    const nodes = [document.createTextNode('Hello'), document.createTextNode(' world')];
    span.append(...nodes);
    paragraph.replaceChildren(span);

    expect(applyBidi(root).annotated).toBe(0);
    expect(paragraph.hasAttribute('dir')).toBe(false);
    expect(paragraph.firstChild).toBe(span);
    expect([...span.childNodes]).toEqual(nodes);
    expect(nodes.map((node) => node.data)).toEqual(['Hello', ' world']);
  });

  it('does not treat author-supplied generated markers as ownership', () => {
    document.body.innerHTML = '<main><p>سلام <bdi data-bidilens-dom-generated dir="ltr">page</bdi> 97</p></main>';
    const root = document.querySelector('main')!;
    const authored = root.querySelector('bdi')!;
    const child = authored.firstChild;
    applyBidi(root);
    expect(authored.parentElement).toBe(root.querySelector('p'));
    expect(authored.firstChild).toBe(child);
    expect(authored.textContent).toBe('page');
    restoreBidi(root);
    expect(authored.parentElement).toBe(root.querySelector('p'));
    expect(authored.firstChild).toBe(child);
  });

  it('does not unwrap a clone of a generated isolate from another ownership session', () => {
    document.body.innerHTML = '<main><p>سلام page</p><aside></aside></main>';
    const root = document.querySelector('main')!;
    applyBidi(root);
    const generated = root.querySelector('bdi')!;
    const clone = generated.cloneNode(true);
    const aside = root.querySelector('aside')!;
    aside.append(clone);

    restoreBidi(root);
    expect(root.querySelector('p bdi')).toBeNull();
    expect(aside.firstChild).toBe(clone);
    expect(clone.textContent).toBe('page');
  });

  it('tracks actual generated isolates even if their marker attributes are removed', () => {
    document.body.innerHTML = '<p>سلام page</p>';
    applyBidi(document.body);
    const generated = document.querySelector('bdi')!;
    generated.removeAttribute('data-bidilens-dom-generated');
    generated.removeAttribute('data-bidilens-isolate');
    restoreBidi(document.body);
    expect(document.querySelector('bdi')).toBeNull();
    expect(document.querySelector('p')?.textContent).toBe('سلام page');
  });

  it('ends the old direction session when the host replaces its dir attribute', () => {
    document.body.innerHTML = '<main dir="ltr"><p dir="rtl">سلام دنیا</p></main>';
    const root = document.querySelector('main')!;
    const paragraph = root.querySelector('p')!;
    applyBidi(root);
    paragraph.dir = 'ltr';
    paragraph.textContent = '---';
    expect(applyBidi(root).annotated).toBe(0);
    expect(applyBidi(root).annotated).toBe(0);
    expect(paragraph.outerHTML).toBe('<p dir="ltr">---</p>');
  });

  it('retains authored inline CSS during a dir attribute handoff', () => {
    document.body.innerHTML = '<main dir="ltr"><p style="direction:rtl" dir="rtl">سلام دنیا</p></main>';
    const root = document.querySelector('main')!;
    const paragraph = root.querySelector('p')!;
    applyBidi(root);
    paragraph.dir = 'ltr';
    paragraph.textContent = '---';
    expect(applyBidi(root).annotated).toBe(1);
    expect(getComputedStyle(paragraph).direction).toBe('rtl');
    restoreBidi(root);
    expect(paragraph.dir).toBe('ltr');
    expect(paragraph.style.direction).toBe('rtl');
  });

  it('treats host-enriched generated isolates as markup boundaries', () => {
    document.body.innerHTML = '<p>سلام page</p>';
    const paragraph = document.querySelector('p')!;
    applyBidi(document.body);
    const isolate = paragraph.querySelector('bdi')!;
    const emphasis = document.createElement('em');
    emphasis.append(...isolate.childNodes);
    isolate.append(emphasis);
    paragraph.append(' 97');
    applyBidi(document.body);
    expect(emphasis.isConnected).toBe(true);
    expect(paragraph.textContent).toBe('سلام page 97');
    restoreBidi(document.body);
    expect(emphasis.isConnected).toBe(true);
    expect(paragraph.textContent).toBe('سلام page 97');
    expect(paragraph.querySelector('bdi')).toBeNull();
  });

  it('reconciles observed appends without repeated node replacement', async () => {
    document.body.innerHTML = '<main><p>سلام page</p></main>';
    const root = document.querySelector('main')!;
    const paragraph = root.querySelector('p')!;
    const controller = observeBidi(root, { debounceMs: 0 });
    try {
      paragraph.append(' 97');
      await expect.poll(() => paragraph.querySelector('bdi')?.textContent).toBe('page 97');
      const isolate = paragraph.querySelector('bdi');
      await new Promise((resolve) => setTimeout(resolve, 25));
      expect(paragraph.querySelector('bdi')).toBe(isolate);
      expect(paragraph.textContent).toBe('سلام page 97');
    } finally {
      controller.disconnect();
    }
  });

  it('reconciles appended text with owned isolates without touching authored bdi', () => {
    document.body.innerHTML = '<main><p>سلام page</p><bdi id="authored">host</bdi></main>';
    const root = document.querySelector('main')!;
    const paragraph = root.querySelector('p')!;
    const authored = root.querySelector('#authored');
    applyBidi(root);
    paragraph.append(' 97');
    applyBidi(root);
    expect([...paragraph.querySelectorAll('bdi')].map((node) => node.textContent)).toEqual(['page 97']);
    const isolate = paragraph.querySelector('bdi');
    applyBidi(root);
    expect(paragraph.querySelector('bdi')).toBe(isolate);
    expect(root.querySelector('#authored')).toBe(authored);
    expect(paragraph.textContent).toBe('سلام page 97');
  });

  it('respects own CSS before a conflicting ancestor dir and restores it', () => {
    document.body.innerHTML = '<main dir="ltr"><p style="direction:rtl;text-align:left">Hello world</p></main>';
    const root = document.querySelector('main')!;
    const paragraph = root.querySelector('p')!;
    expect(applyBidi(root).annotated).toBe(1);
    expect(getComputedStyle(paragraph).direction).toBe('ltr');
    expect(paragraph.style.textAlign).toBe('left');
    applyBidi(root);
    restoreBidi(root);
    expect(paragraph.style.direction).toBe('rtl');
    expect(paragraph.style.textAlign).toBe('left');
  });

  it('exports default selector constants', () => {
    expect(document.createElement('p').matches(DEFAULT_BLOCK_SELECTOR)).toBe(true);
    expect(document.createElement('blockquote').matches(DEFAULT_BLOCK_SELECTOR)).toBe(true);
    expect(document.createElement('code').matches(DEFAULT_CODE_SELECTOR)).toBe(true);
  });

  it('lets a host extend selectors without changing defaults or LTR siblings', () => {
    document.body.innerHTML = '<main><section data-message>سلام React</section><p>Hello world</p></main>';
    const root = document.querySelector('main')!;
    const sibling = root.querySelector('p')!;
    const before = sibling.outerHTML;
    applyBidi(root, { blockSelector: `${DEFAULT_BLOCK_SELECTOR},[data-message]` });
    expect(root.querySelector('section')?.getAttribute('dir')).toBe('rtl');
    expect(root.querySelector('section')?.textContent).toBe('سلام React');
    expect(sibling.outerHTML).toBe(before);
    expect(document.createElement('section').matches(DEFAULT_BLOCK_SELECTOR)).toBe(false);
  });

  it('does not mutate an LTR-only scope', () => {
    document.body.innerHTML = '<main id="root"><p class="message">React is popular.</p><pre><code>npm test</code></pre></main>';
    const root = document.querySelector<HTMLElement>('#root')!;
    const before = root.innerHTML;
    const result = applyBidi(root);
    expect(result.scanned).toBe(1);
    expect(result.annotated).toBe(0);
    expect(result.isolated).toBe(0);
    expect(root.innerHTML).toBe(before);
    expect(root.querySelector('[dir]')).toBeNull();
    expect(root.querySelector('[data-bidilens-block]')).toBeNull();
    expect(root.querySelector('[data-bidilens-code]')).toBeNull();
  });

  it('can annotate LTR-only scopes explicitly and respects an RTL inherited context', () => {
    document.body.innerHTML = '<section dir="rtl"><div id="root"><p>Hello world</p></div></section>';
    const root = document.querySelector<HTMLElement>('#root')!;
    expect(applyBidi(root).annotated).toBe(1);
    expect(root.querySelector('p')?.getAttribute('dir')).toBe('ltr');

    document.body.innerHTML = '<div id="explicit"><p>Hello world</p></div>';
    const explicit = document.querySelector<HTMLElement>('#explicit')!;
    expect(applyBidi(explicit, { intervention: 'always' }).annotated).toBe(1);
    expect(explicit.querySelector('p')?.getAttribute('dir')).toBe('ltr');

    document.body.innerHTML = '<section style="direction: rtl"><div id="styled"><p>Hello CSS</p></div></section>';
    const styled = document.querySelector<HTMLElement>('#styled')!;
    expect(applyBidi(styled).annotated).toBe(1);
    expect(styled.querySelector('p')?.getAttribute('dir')).toBe('ltr');

    document.body.innerHTML = '<section dir="rtl"><div id="neutral-root"><p>---</p></div></section>';
    const neutral = document.querySelector<HTMLElement>('#neutral-root')!;
    expect(applyBidi(neutral).annotated).toBe(1);
    expect(neutral.querySelector('p')?.getAttribute('dir')).toBe('rtl');
  });

  it('assigns RTL to Persian-majority prose that starts with React', () => {
    document.body.innerHTML = '<p id="flagship">React یک کتابخانه جاوااسکریپت بسیار محبوب است.</p>';
    const paragraph = document.querySelector<HTMLElement>('#flagship')!;
    applyBidi(paragraph.parentElement!);
    expect(paragraph.dir).toBe('rtl');
    expect(paragraph.getAttribute('dir')).toBe('rtl');
    expect(paragraph.hasAttribute('data-bidilens-block')).toBe(true);
    expect(paragraph.style.unicodeBidi).toBe('');
    expect(paragraph.querySelector('bdi')?.textContent).toBe('React');
    expect(paragraph.querySelector('bdi')?.dir).toBe('ltr');
  });

  it('annotates prose and isolates code', () => {
    document.body.innerHTML = `
      <article id="message">
        <p>فایل <code>src/index.ts</code> را باز کن.</p>
        <p>Hello world</p>
      </article>
    `;
    const root = document.querySelector<HTMLElement>('#message')!;
    const result = applyBidi(root);
    const paragraphs = root.querySelectorAll('p');
    const code = root.querySelector('code')!;

    expect(result.annotated).toBe(1);
    expect(paragraphs[0]?.getAttribute('dir')).toBe('rtl');
    expect(paragraphs[1]?.hasAttribute('dir')).toBe(false);
    expect(code.getAttribute('dir')).toBe('ltr');
    expect(code.hasAttribute('data-bidilens-code')).toBe(true);
    expect(result.scanned).toBe(2);
    expect(result.rtl).toBe(1);
    expect(result.ltr).toBe(0);
    expect(code.style.unicodeBidi).toBe('isolate');
  });

  it('installs styles only once', () => {
    document.head.innerHTML = '';
    const first = installBidiStyles(document);
    const second = installBidiStyles(document);
    expect(first).toBe(second);
    expect(document.querySelectorAll('style[data-bidilens-styles]')).toHaveLength(1);
    expect(first.textContent).not.toContain('unicode-bidi: plaintext');
    expect(first.textContent).toContain('unicode-bidi: isolate');
    expect(first.textContent).toContain('[data-bidilens-code]');
    expect(first.textContent).not.toContain('text-align:');
  });

  it('keeps direction correction independent from authored physical-left alignment', () => {
    document.head.innerHTML = '<style>.author-left { text-align: left; }</style>';
    document.body.innerHTML =
      '<main id="root"><p id="message" class="author-left">React یک کتابخانه بسیار محبوب است.</p></main>';
    const root = document.querySelector<HTMLElement>('#root')!;
    const message = document.querySelector<HTMLElement>('#message')!;
    installBidiStyles(document);

    applyBidi(root);

    expect(message.dir).toBe('rtl');
    expect(message.querySelector('bdi')?.textContent).toBe('React');
    expect(getComputedStyle(message).textAlign).toBe('left');
  });

  it('supports skipped blocks, neutral fallback, and annotation callbacks', () => {
    document.body.innerHTML = '<section id="root"><p id="skip">سلام</p><p id="neutral">---</p></section>';
    const root = document.querySelector<HTMLElement>('#root')!;
    const seen: string[] = [];
    const result = applyBidi(root, {
      fallback: 'neutral',
      intervention: 'always',
      skipSelector: '#skip',
      onAnnotated: (element, direction) => seen.push(`${element.id}:${direction}`)
    });
    const skipped = document.querySelector<HTMLElement>('#skip')!;
    const neutral = document.querySelector<HTMLElement>('#neutral')!;
    expect(result.scanned).toBe(1);
    expect(result.annotated).toBe(1);
    expect(result.neutral).toBe(1);
    expect(seen).toEqual(['neutral:neutral']);
    expect(skipped.hasAttribute('data-bidilens-block')).toBe(false);
    expect(neutral.hasAttribute('dir')).toBe(false);
  });

  it('does not enter skipped inline descendants through their containing block', () => {
    document.body.innerHTML = '<main><p id="mixed">React یک کتابخانه محبوب است. <span contenteditable="true">React یک کتابخانه است. <code>let x = 1;</code></span></p><p id="safe">React یک کتابخانه محبوب است.</p></main>';
    const protectedBlock = document.querySelector('#mixed')!;
    const before = protectedBlock.outerHTML;
    const textNode = protectedBlock.querySelector('span')!.firstChild;
    const result = applyBidi(document.body, { skipSelector: '[contenteditable]' });
    expect(protectedBlock.outerHTML).toBe(before);
    expect(protectedBlock.querySelector('span')!.firstChild).toBe(textNode);
    expect(document.querySelector('#safe')!.getAttribute('dir')).toBe('rtl');
    expect(result.scanned).toBe(1);
  });

  it('honors skipSelector for standalone code and its nested protected descendants', () => {
    document.body.innerHTML = '<main dir="rtl"><div data-skip><code>let x = 1;</code></div><code id="nested">const <span data-skip>name</span> = 1;</code><code id="safe">let y = 2;</code></main>';
    const skipped = document.querySelector('[data-skip]')!;
    const nested = document.querySelector('#nested')!;
    const before = [skipped.outerHTML, nested.outerHTML];
    applyBidi(document.body, { skipSelector: '[data-skip]' });
    expect([skipped.outerHTML, nested.outerHTML]).toEqual(before);
    expect(document.querySelector('#safe')!.getAttribute('dir')).toBe('ltr');
  });

  it('restores authored inline style when reapplying an RTL block as neutral', () => {
    document.body.innerHTML = '<main id="root"><p id="message" dir="auto" style="color:red">سلام</p></main>';
    const root = document.querySelector<HTMLElement>('#root')!;
    const message = document.querySelector<HTMLElement>('#message')!;

    applyBidi(root, { intervention: 'always', fallback: 'neutral' });
    expect(message.dir).toBe('rtl');
    expect(message.style.direction).toBe('rtl');

    message.textContent = '---';
    const result = applyBidi(root, { intervention: 'always', fallback: 'neutral' });
    expect(result.neutral).toBe(1);
    expect(message.getAttribute('dir')).toBe('auto');
    expect(message.style.direction).toBe('');
    expect(message.style.color).toBe('red');
    expect(message.hasAttribute('data-bidilens-block')).toBe(true);
  });

  it('resolves the inherit strategy from the actual DOM host', () => {
    document.body.innerHTML = '<main id="root" dir="rtl"><p id="message">123</p></main>';
    const root = document.querySelector<HTMLElement>('#root')!;
    const message = document.querySelector<HTMLElement>('#message')!;
    const result = applyBidi(root, { strategy: 'inherit', intervention: 'always' });
    expect(result.rtl).toBe(1);
    expect(message.getAttribute('dir')).toBe('rtl');
  });

  it('keeps unrelated LTR siblings and code untouched when another subtree is RTL', () => {
    document.body.innerHTML = '<main id="root"><section dir="rtl"><p id="protected">Hello RTL parent</p></section><p id="plain">Hello LTR page</p><code id="plain-code">npm test</code></main>';
    const root = document.querySelector<HTMLElement>('#root')!;
    const plain = document.querySelector<HTMLElement>('#plain')!;
    const plainCode = document.querySelector<HTMLElement>('#plain-code')!;
    applyBidi(root);
    expect(document.querySelector('#protected')?.getAttribute('dir')).toBe('ltr');
    expect(plain.hasAttribute('dir')).toBe(false);
    expect(plain.hasAttribute('data-bidilens-block')).toBe(false);
    expect(plainCode.hasAttribute('dir')).toBe(false);
    expect(plainCode.hasAttribute('data-bidilens-code')).toBe(false);
  });

  it('returns a previously annotated dynamic message to the exact no-op state', () => {
    document.body.innerHTML = '<main id="root"><p id="message">سلام دنیا</p></main>';
    const root = document.querySelector<HTMLElement>('#root')!;
    const message = document.querySelector<HTMLElement>('#message')!;
    applyBidi(root);
    expect(message.dir).toBe('rtl');
    message.textContent = 'Hello world.';
    const result = applyBidi(root);
    expect(result.annotated).toBe(0);
    expect(message.outerHTML).toBe('<p id="message">Hello world.</p>');
  });

  it('re-evaluates a dynamic host direction without trusting its own generated dir', () => {
    document.body.innerHTML = '<main id="root" style="direction:ltr"><p id="message">سلام دنیا</p></main>';
    const root = document.querySelector<HTMLElement>('#root')!;
    const message = document.querySelector<HTMLElement>('#message')!;
    applyBidi(root);
    root.style.direction = 'rtl';
    message.textContent = 'Hello world.';
    expect(applyBidi(root).annotated).toBe(1);
    expect(message.getAttribute('dir')).toBe('ltr');
    root.style.direction = 'ltr';
    expect(applyBidi(root).annotated).toBe(0);
    expect(message.outerHTML).toBe('<p id="message">Hello world.</p>');
  });

  it('removes only its owned code style while preserving author style updates', () => {
    document.body.innerHTML = '<main id="root"><code id="code">سلام</code></main>';
    const root = document.querySelector<HTMLElement>('#root')!;
    const code = document.querySelector<HTMLElement>('#code')!;
    applyBidi(root);
    expect(code.style.unicodeBidi).toBe('isolate');
    code.style.color = 'red';
    code.textContent = 'npm test';
    applyBidi(root);
    expect(code.style.color).toBe('red');
    expect(code.style.unicodeBidi).toBe('');
    expect(code.hasAttribute('dir')).toBe(false);
    expect(code.hasAttribute('data-bidilens-code')).toBe(false);

    code.textContent = 'سلام';
    applyBidi(root);
    code.style.backgroundColor = 'blue';
    restoreBidi(root);
    expect(code.style.color).toBe('red');
    expect(code.style.backgroundColor).toBe('blue');
    expect(code.style.unicodeBidi).toBe('');
  });

  it('overrides conflicting own-element CSS only while protection is required', () => {
    document.body.innerHTML = '<main id="root"><p id="message" style="direction:rtl">Hello world</p></main>';
    const root = document.querySelector<HTMLElement>('#root')!;
    const message = document.querySelector<HTMLElement>('#message')!;
    expect(applyBidi(root).annotated).toBe(1);
    expect(message.getAttribute('dir')).toBe('ltr');
    expect(getComputedStyle(message).direction).toBe('ltr');
    expect(applyBidi(root).annotated).toBe(1);
    message.style.setProperty('direction', 'ltr', 'important');
    expect(applyBidi(root).annotated).toBe(0);
    expect(message.hasAttribute('data-bidilens-block')).toBe(false);
    expect(message.style.direction).toBe('ltr');
    expect(message.style.getPropertyPriority('direction')).toBe('important');
  });

  it('restores authored dir=auto after text changes from RTL to LTR', () => {
    document.body.innerHTML = '<main id="root"><p id="message" dir="auto">سلام دنیا</p></main>';
    const root = document.querySelector<HTMLElement>('#root')!;
    const message = document.querySelector<HTMLElement>('#message')!;
    applyBidi(root);
    expect(message.getAttribute('dir')).toBe('rtl');
    message.textContent = 'Hello world';
    expect(applyBidi(root).annotated).toBe(0);
    expect(message.getAttribute('dir')).toBe('auto');
    expect(message.hasAttribute('data-bidilens-block')).toBe(false);
  });

  it('honors explicit RTL strategy and neutral fallback before using the fast path', () => {
    document.body.innerHTML = '<main id="root"><p id="forced">Hello</p><p id="neutral">---</p></main>';
    const root = document.querySelector<HTMLElement>('#root')!;
    expect(applyBidi(root, { strategy: 'rtl' }).annotated).toBe(2);
    expect(document.querySelector('#forced')?.getAttribute('dir')).toBe('rtl');
    restoreBidi(root);
    expect(applyBidi(root, { fallback: 'rtl' }).annotated).toBe(1);
    expect(document.querySelector('#forced')?.hasAttribute('dir')).toBe(false);
    expect(document.querySelector('#neutral')?.getAttribute('dir')).toBe('rtl');
  });

  it('supports custom selectors and explicit includeRoot', () => {
    document.body.innerHTML = '<div id="root">Hello <span class="candidate">سلام</span></div>';
    const root = document.querySelector<HTMLElement>('#root')!;
    const result = applyBidi(root, {
      blockSelector: '#root,.candidate',
      includeRoot: true,
      markAttribute: 'data-custom-bidi'
    });
    const candidate = root.querySelector<HTMLElement>('.candidate')!;
    expect(result.scanned).toBe(2);
    expect(result.annotated).toBe(2);
    expect(root.getAttribute('data-custom-bidi')).toBe('');
    expect(candidate.getAttribute('data-custom-bidi')).toBe('');
    expect(root.dir).toBe('ltr');
    expect(candidate.dir).toBe('rtl');
  });

  it('removes owned inline isolation on opt-out without changing authored nodes or selection', () => {
    document.body.innerHTML = '<p id="message" style="text-align:left">سلام React دنیا <bdi id="authored" dir="ltr">API</bdi></p>';
    const message = document.querySelector<HTMLElement>('#message')!;
    const authored = document.querySelector('#authored');
    const source = message.textContent;
    applyBidi(message, { includeRoot: true });
    const generated = message.querySelector('bdi[data-bidilens-isolate]')!;
    const range = document.createRange();
    range.selectNodeContents(generated);
    const selection = document.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    const selected = selection.toString();
    expect(selected).toContain('React');
    expect(applyBidi(message, { includeRoot: true, isolateInline: false }).isolated).toBe(0);
    expect(message.querySelectorAll('bdi')).toHaveLength(1);
    expect(message.querySelector('bdi')).toBe(authored);
    expect(message.textContent).toBe(source);
    expect(selection.toString()).toBe(selected);
    expect(message.dir).toBe('rtl');
    expect(message.style.textAlign).toBe('left');
    selection.removeAllRanges();
    restoreBidi(message, { includeRoot: true });
    expect(message.hasAttribute('dir')).toBe(false);
    expect(message.querySelector('bdi')).toBe(authored);
  });

  it('handles standalone code only when root inclusion is requested', () => {
    document.body.innerHTML = '<code id="source" style="text-align:right">سلام npm run dev</code>';
    const code = document.querySelector<HTMLElement>('#source')!;
    const source = code.textContent;
    const original = code.outerHTML;
    applyBidi(code);
    expect(code.outerHTML).toBe(original);
    applyBidi(code, { includeRoot: true, blockSelector: 'code' });
    expect(code.hasAttribute('data-bidilens-code')).toBe(true);
    expect(code.dir).toBe('ltr');
    expect(code.style.textAlign).toBe('right');
    expect(code.textContent).toBe(source);
    expect(restoreBidi(code, { includeRoot: true })).toBe(1);
    expect(code.outerHTML).toBe(original);
  });

  it('uses the caller code selector when excluding technical content from direction evidence', () => {
    document.body.innerHTML = '<p id="message">سلام دنیا <span class="machine">ThisIsAVeryLongTechnicalIdentifier</span></p>';
    const paragraph = document.querySelector<HTMLElement>('#message')!;
    applyBidi(document.body, { codeSelector: '.machine' });
    expect(paragraph.dir).toBe('rtl');
    expect(paragraph.querySelector<HTMLElement>('.machine')?.dir).toBe('ltr');
    expect(paragraph.querySelector<HTMLElement>('.machine')?.dataset.bidilensCode).toBe('');
  });

  it('propagates caller-specific identifiers through detection and DOM isolation', () => {
    const source = 'internalplatform \u062e\u0648\u0628 \u0627\u0633\u062a.';
    document.body.innerHTML = `<p id="message">${source}</p>`;
    applyBidi(document.body, { technicalIdentifiers: ['InternalPlatform'] });
    const paragraph = document.querySelector<HTMLElement>('#message')!;
    expect(paragraph.dir).toBe('rtl');
    expect(paragraph.querySelector('bdi')?.textContent).toBe('internalplatform');
    expect(paragraph.textContent).toBe(source);
  });

  it('isolates opposite natural-language runs without changing logical text and is idempotent', () => {
    const source = 'The Persian word کتاب means book.';
    document.body.innerHTML = `<p id="message">${source}</p>`;
    const first = applyBidi(document.body);
    const paragraph = document.querySelector<HTMLElement>('#message')!;
    expect(paragraph.dir).toBe('ltr');
    expect(paragraph.querySelector('bdi[dir="rtl"]')?.textContent).toBe('کتاب');
    expect(paragraph.textContent).toBe(source);
    expect(first.isolated).toBeGreaterThan(0);
    applyBidi(document.body);
    expect(paragraph.querySelectorAll('bdi')).toHaveLength(1);
    expect(paragraph.textContent).toBe(source);
  });

  it('isolates text inside nested author markup without shifting the surrounding text', () => {
    const authoredMarkup = '<p id="message">Hello <strong>سلام</strong> world.</p>';
    document.body.innerHTML = authoredMarkup;
    const paragraph = document.querySelector<HTMLElement>('#message')!;

    const result = applyBidi(document.body);

    expect(paragraph.dir).toBe('ltr');
    expect(paragraph.textContent).toBe('Hello سلام world.');
    expect(paragraph.querySelector('strong > bdi[dir="rtl"]')?.textContent).toBe('سلام');
    expect(paragraph.querySelector('bdi')?.parentElement?.tagName).toBe('STRONG');
    expect(paragraph.querySelector('bdi')?.textContent).not.toContain('world');
    expect(result.isolated).toBe(1);

    expect(restoreBidi(document.body)).toBe(1);
    expect(document.body.innerHTML).toBe(authoredMarkup);
  });

  it('restores original attributes, inline style, and logical text exactly', () => {
    const source = 'React یک کتابخانه جاوااسکریپت بسیار محبوب است.';
    document.body.innerHTML = `<p id="message" dir="ltr" data-custom="original" style="unicode-bidi:isolate">${source}</p>`;
    const paragraph = document.querySelector<HTMLElement>('#message')!;
    const originalMarkup = paragraph.outerHTML;
    applyBidi(document.body, { markAttribute: 'data-custom-marker' });
    expect(paragraph.dir).toBe('rtl');
    expect(paragraph.querySelector('[data-bidilens-dom-generated]')?.textContent).toBe('React');
    expect(paragraph.getAttribute('data-custom-marker')).toBe('');
    expect(restoreBidi(document.body)).toBe(1);
    expect(paragraph.textContent).toBe(source);
    expect(paragraph.dir).toBe('ltr');
    expect(paragraph.style.unicodeBidi).toBe('isolate');
    expect(paragraph.hasAttribute('data-custom-marker')).toBe(false);
    expect(paragraph.getAttribute('data-custom')).toBe('original');
    expect(paragraph.outerHTML).toBe(originalMarkup);
    expect(restoreBidi(document.body)).toBe(0);
  });

  it('observes streamed mutations, supports flush, and stops after disconnect', async () => {
    document.body.innerHTML = '<section id="root"></section>';
    const root = document.querySelector<HTMLElement>('#root')!;
    const controller = observeBidi(root, { debounceMs: 0 });
    root.insertAdjacentHTML('beforeend', '<p id="first">سلام دنیا</p>');
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(document.querySelector<HTMLElement>('#first')?.dir).toBe('rtl');

    root.insertAdjacentHTML('beforeend', '<p id="second">Hello world</p>');
    const flushed = controller.flush();
    expect(flushed.annotated).toBe(1);
    expect(document.querySelector<HTMLElement>('#second')?.hasAttribute('dir')).toBe(false);

    controller.disconnect();
    root.insertAdjacentHTML('beforeend', '<p id="third">مرحبا بالعالم</p>');
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(document.querySelector<HTMLElement>('#third')?.hasAttribute('data-bidilens-block')).toBe(false);
  });

  it('supports elements from a detached document without relying on global constructors', () => {
    const detached = document.implementation.createHTMLDocument('detached');
    detached.body.innerHTML = '<p id="message">React یک کتابخانه محبوب است.</p>';
    const paragraph = detached.querySelector<HTMLElement>('#message')!;
    const result = applyBidi(detached.body);
    expect(result.annotated).toBe(1);
    expect(paragraph.dir).toBe('rtl');
    expect(paragraph.textContent).toBe('React یک کتابخانه محبوب است.');
    expect(paragraph.querySelector('bdi')?.textContent).toBe('React');
  });
});
