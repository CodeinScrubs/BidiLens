// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BidiMessage, StreamingBidiMessage } from './index.js';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const html = renderToStaticMarkup;

describe('StreamingBidiMessage', () => {
  it.each(['\n', '\r\n', '\n\n'])('keeps the direction of an answer that ends in %j', (end) => {
    for (const completed of [false, true]) {
      const markup = html(<StreamingBidiMessage text={`سلام دنیا${end}`} completed={completed} />);
      expect(markup).toBe(`<article dir="rtl" data-bidilens-block="">سلام دنیا${end}</article>`);
      expect(html(<StreamingBidiMessage text={`hello${end}`} completed={completed} streamOptions={{ fallback: 'rtl' }} />)).not.toContain('dir="rtl"');
    }
  });

  it('still gives paragraphs of different directions their own base', () => {
    const markup = html(<StreamingBidiMessage text={'سلام دنیا\nEnglish\n'} completed />);
    expect(markup).toMatch(/<span dir="rtl".*سلام دنیا.*<span dir="ltr".*English/su);
  });

  it('does not change direction when the last line break arrives', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    for (const text of ['سلام دنیا', 'سلام دنیا\n', 'سلام دنیا\n\n']) {
      await act(async () => { root.render(<StreamingBidiMessage text={text} />); });
      expect(host.firstElementChild!.getAttribute('dir'), JSON.stringify(text)).toBe('rtl');
      expect(host.textContent).toBe(text);
    }
    await act(async () => { root.unmount(); });
  });

  it.each([
    [{ text: 'سلام دنیا', strategy: 'ltr' }], [{ text: 'hello very long سلام', strategy: 'rtl' }],
    [{ text: 'سلام دنیا', strategy: 'inherit', inheritedDirection: 'ltr' }],
    [{ text: 'سلام hello everyone here', strategy: 'first-strong' }], [{ text: 'سلام hello everyone here', strategy: 'strict-uax9' }],
    [{ text: 'Discussion سلام دنیا', technicalIdentifiers: ['Discussion'] }],
    [{ text: 'سلام', minimumStrongCharacters: 20, fallback: 'ltr' }],
    [{ text: '123', inheritedDirection: 'rtl' }]
  ] as const)('follows the same props as BidiMessage: %j', (props) => {
    expect(html(<StreamingBidiMessage {...props} completed />)).toBe(html(<BidiMessage {...props} />));
  });

  it('lets streamOptions win and uses its names for isolates too', () => {
    const markup = html(<StreamingBidiMessage text="Discussion سلام دنیا" completed strategy="ltr" streamOptions={{ strategy: 'content-majority', technicalIdentifiers: ['Discussion'] }} />);
    expect(markup).toContain('<article dir="rtl"');
    expect(markup).toContain('data-bidilens-kind="identifier"');
  });

  it('rejects an invalid number on an update as it does at first', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    await act(async () => { root.render(<StreamingBidiMessage text="سلام" />); });
    await expect(act(async () => {
      root.render(<StreamingBidiMessage text="سلام" streamOptions={{ lockMargin: Number.NaN }} />);
    })).rejects.toThrow(RangeError);
  });

  it('reads the text that it shows', () => {
    for (const Message of [BidiMessage, StreamingBidiMessage]) {
      expect(html(<Message text="hello">سلام دنیا</Message>)).toContain('dir="rtl"');
      expect(html(<Message text="سلام دنیا">hello</Message>)).toBe('<article>hello</article>');
      expect(html(<Message text="سلام دنیا"><b>سلام دنیا</b></Message>)).toContain('dir="rtl"');
    }
  });
});
