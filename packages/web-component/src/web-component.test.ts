// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { BidiMessageElement, defineBidiMessageElement } from './index.js';

describe('BidiMessageElement', () => {
  it('is a real HTMLElement with the expected observed attribute', () => {
    expect(customElements.get('bidi-message')).toBeUndefined();
    expect(BidiMessageElement.prototype).toBeInstanceOf(HTMLElement.prototype.constructor);
    expect(BidiMessageElement.observedAttributes).toEqual(['text', 'intervention']);
  });

  it('defines the custom element idempotently', () => {
    defineBidiMessageElement(customElements);
    defineBidiMessageElement(customElements);
    expect(customElements.get('bidi-message')).toBe(BidiMessageElement);
  });

  it('keeps children that are added before the element is connected', () => {
    const element = document.createElement('bidi-message');
    element.setAttribute('text', 'سلام دنیا');
    const child = document.createElement('button');
    child.textContent = 'fallback';
    element.append(child);
    document.body.append(element);
    expect(element.textContent).toBe('سلام دنیا');
    element.removeAttribute('text');
    expect(element.firstChild).toBe(child);
    element.remove();
  });

  it('preserves authored child nodes when computed LTR overrides an RTL attribute', () => {
    const parent = document.createElement('div');
    parent.dir = 'rtl';
    parent.style.direction = 'ltr';
    const element = document.createElement('bidi-message');
    const child = document.createElement('em');
    child.textContent = 'Hello world!';
    element.append(child);
    parent.append(element);
    document.body.append(parent);
    expect(element.hasAttribute('data-bidilens-block')).toBe(false);
    expect(element.firstChild).toBe(child);
    expect(element.hasAttribute('dir')).toBe(false);
    parent.remove();
  });

  it('renders the flagship paragraph RTL', () => {
    const element = document.createElement('bidi-message') as BidiMessageElement;
    element.textContent = 'React یک کتابخانه جاوااسکریپت بسیار محبوب است.';
    document.body.append(element);
    expect(element.dir).toBe('rtl');
    expect(element.dataset.bidilensBlock).toBe('');
    expect(element.style.unicodeBidi).toBe('');
  });

  it('preserves authored physical-left alignment while correcting direction', () => {
    const element = document.createElement('bidi-message') as BidiMessageElement;
    element.style.textAlign = 'left';
    element.textContent = 'React یک کتابخانه بسیار محبوب است.';
    document.body.append(element);
    expect(element.dir).toBe('rtl');
    expect(element.style.textAlign).toBe('left');
    expect(element.querySelector('bdi')?.textContent).toBe('React');
  });

  it('isolates the leading identifier and preserves textContent', () => {
    const element = document.createElement('bidi-message') as BidiMessageElement;
    const source = 'React یک کتابخانه است.';
    element.text = source;
    document.body.append(element);
    expect(element.querySelector('bdi')?.textContent).toBe('React');
    expect(element.querySelector('bdi')?.dir).toBe('ltr');
    expect((element.querySelector('bdi') as HTMLElement | null)?.dataset.bidilensKind).toBe('identifier');
    expect(element.textContent).toBe(source);
  });

  it('escapes markup instead of interpreting it', () => {
    const element = document.createElement('bidi-message') as BidiMessageElement;
    element.text = '<script>alert(1)</script>';
    document.body.append(element);
    expect(element.querySelector('script')).toBeNull();
    expect(element.textContent).toBe('<script>alert(1)</script>');
  });

  it('isolates URLs and keeps the paragraph RTL', () => {
    const element = document.createElement('bidi-message') as BidiMessageElement;
    element.text = 'برای مستندات https://example.com مراجعه کنید.';
    document.body.append(element);
    expect(element.dir).toBe('rtl');
    expect(element.querySelector('bdi')?.textContent).toBe('https://example.com');
    expect(element.querySelector('bdi')?.dir).toBe('ltr');
    expect((element.querySelector('bdi') as HTMLElement | null)?.dataset.bidilensKind).toBe('url');
    expect(element.textContent).toBe('برای مستندات https://example.com مراجعه کنید.');
  });

  it('updates when the text attribute changes', () => {
    const element = document.createElement('bidi-message') as BidiMessageElement;
    document.body.append(element);
    element.setAttribute('text', 'Hello world');
    expect(element.text).toBe('Hello world');
    expect(element.dir).toBe('');
    expect(element.hasAttribute('data-bidilens-block')).toBe(false);
    element.setAttribute('text', 'سلام دنیا');
    expect(element.text).toBe('سلام دنیا');
    expect(element.dir).toBe('rtl');
  });

  it('uses the explicit text property over fallback child content', () => {
    const element = document.createElement('bidi-message') as BidiMessageElement;
    element.textContent = 'old';
    element.text = 'سلام';
    document.body.append(element);
    expect(element.getAttribute('text')).toBe('سلام');
    expect(element.text).toBe('سلام');
    expect(element.dir).toBe('rtl');
    expect(element.tagName.toLowerCase()).toBe('bidi-message');
    expect(element.hasAttribute('data-bidilens-block')).toBe(true);
    expect(element.style.unicodeBidi).toBe('');
  });

  it('restores initial light-DOM source when the text attribute is removed', () => {
    const element = document.createElement('bidi-message') as BidiMessageElement;
    element.textContent = 'Hello original';
    document.body.append(element);
    element.text = 'سلام دنیا';
    expect(element.textContent).toBe('سلام دنیا');
    expect(element.dir).toBe('rtl');
    element.removeAttribute('text');
    expect(element.text).toBe('Hello original');
    expect(element.textContent).toBe('Hello original');
    expect(element.dir).toBe('');
    expect(element.hasAttribute('data-bidilens-block')).toBe(false);
  });

  it('restores the actual author nodes, listeners, and mutable input state', () => {
    const element = document.createElement('bidi-message') as BidiMessageElement;
    const button = document.createElement('button');
    button.textContent = 'Click here';
    let clicks = 0;
    button.addEventListener('click', () => { clicks++; });
    const input = document.createElement('input');
    input.value = 'user edited value';
    element.append(button, input);
    document.body.append(element);
    for (let cycle = 0; cycle < 2; cycle++) {
      element.text = 'سلام دنیا';
      expect(button.isConnected).toBe(false);
      element.removeAttribute('text');
      expect(element.firstChild).toBe(button);
      expect(element.lastChild).toBe(input);
      expect(input.value).toBe('user edited value');
      button.click();
      expect(clicks).toBe(cycle + 1);
    }
    element.remove();
    document.body.append(element);
    expect(element.firstChild).toBe(button);
  });

  it('passes LTR-only text through and restores author presentation attributes', () => {
    const element = document.createElement('bidi-message') as BidiMessageElement;
    element.setAttribute('dir', 'auto');
    element.setAttribute('data-bidilens-block', 'author');
    element.textContent = 'Hello world';
    document.body.append(element);
    expect(element.textContent).toBe('Hello world');
    expect(element.getAttribute('dir')).toBe('auto');
    expect(element.getAttribute('data-bidilens-block')).toBe('author');
    expect(element.querySelector('bdi')).toBeNull();
  });

  it('does not flatten author light-DOM markup on the no-op path', () => {
    const element = document.createElement('bidi-message') as BidiMessageElement;
    element.innerHTML = '<em data-owner="author">Hello</em> <strong>world</strong>';
    const before = element.innerHTML;
    document.body.append(element);
    expect(element.innerHTML).toBe(before);
    expect(element.querySelector('em')?.dataset.owner).toBe('author');
  });

  it('captures current author light DOM when intervention takes ownership', () => {
    const element = document.createElement('bidi-message') as BidiMessageElement;
    element.innerHTML = '<em>Hello initial</em>';
    document.body.append(element);

    element.innerHTML = '<em data-owner="author">Hello updated</em>';
    element.setAttribute('intervention', 'always');
    expect(element.textContent).toBe('Hello updated');
    expect(element.querySelector('em')).toBeNull();

    element.removeAttribute('intervention');
    expect(element.innerHTML).toBe('<em data-owner="author">Hello updated</em>');
  });

  it('preserves author attribute updates when returning from intervention to LTR', () => {
    const element = document.createElement('bidi-message') as BidiMessageElement;
    element.innerHTML = '<em>Hello original</em>';
    document.body.append(element);
    element.text = 'سلام دنیا';
    expect(element.dir).toBe('rtl');
    element.setAttribute('dir', 'auto');
    element.setAttribute('data-bidilens-block', 'author-update');
    element.removeAttribute('text');
    expect(element.getAttribute('dir')).toBe('auto');
    expect(element.getAttribute('data-bidilens-block')).toBe('author-update');
    expect(element.innerHTML).toBe('<em>Hello original</em>');
  });

  it('can retain explicit LTR annotations for integrations that require them', () => {
    const element = document.createElement('bidi-message') as BidiMessageElement;
    element.setAttribute('intervention', 'always');
    element.textContent = 'Hello world';
    document.body.append(element);
    expect(element.dir).toBe('ltr');
    expect(element.dataset.bidilensBlock).toBe('');
  });

  it('protects LTR content inherited from a CSS-only RTL parent', () => {
    const parent = document.createElement('section');
    parent.style.direction = 'rtl';
    const element = document.createElement('bidi-message') as BidiMessageElement;
    element.textContent = 'Hello world';
    parent.append(element);
    document.body.append(parent);
    expect(element.dir).toBe('ltr');
    expect(element.dataset.bidilensBlock).toBe('');
  });

  it('lets neutral content inherit an RTL parent', () => {
    const parent = document.createElement('section');
    parent.dir = 'rtl';
    const element = document.createElement('bidi-message') as BidiMessageElement;
    element.textContent = '---';
    parent.append(element);
    document.body.append(parent);
    expect(element.dir).toBe('rtl');
    expect(element.dataset.bidilensBlock).toBe('');
  });
});
