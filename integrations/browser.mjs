// Pass directly to Playwright locator.evaluate or call inside a browser.
// No imports, application-specific selectors, DOM writes or source in results.
export function inspectMessage(root, fixture) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const issues = [];
  if (!root.parentElement || !root.isConnected || !win) return ['detached'];
  const style = win.getComputedStyle(root);
  if (win.getComputedStyle(root.parentElement).direction !== fixture.host) issues.push('host-direction');
  if (style.direction !== fixture.direction) issues.push('paragraph-direction');
  if (fixture.align && style.textAlign !== fixture.align) issues.push('alignment');
  if (root.textContent !== fixture.source) issues.push('source');
  if (root.getBoundingClientRect().height <= 0 || style.visibility !== 'visible') issues.push('hidden');
  if (fixture.plain && (root.hasAttribute('data-bidilens-block') ||
    root.querySelector('bdi,[data-bidilens-isolate],[data-bidilens-block]'))) issues.push('unexpected-intervention');
  if (fixture.literal && root.querySelector('em')) issues.push('parsed-markup');
  if (!fixture.isolate) return issues;

  // The supplied fixtures have exactly one occurrence of the expected atom.
  const atom = Array.from(root.querySelectorAll('*')).find(element => {
    if (element.textContent !== fixture.isolate) return false;
    const css = win.getComputedStyle(element);
    return css.direction === fixture.inline && css.unicodeBidi === 'isolate';
  });
  if (!atom) issues.push('missing-isolate');
  if (!fixture.geometry || issues.includes('source')) return issues;

  // Measure the actual decimal even if the markup check failed. Text may be
  // split across nodes. Measure only the supplied single-line BMP digits and
  // separators, never individual code units of a general grapheme.
  const start = fixture.source.indexOf(fixture.isolate);
  if (start < 0 || !/^[0-9٠-٩۰-۹.٫]+$/u.test(fixture.isolate)) return [...issues, 'invalid-decimal'];
  const walker = doc.createTreeWalker(root, win.NodeFilter.SHOW_TEXT);
  const range = doc.createRange();
  let offset = 0;
  let previous;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const end = Math.min(node.length, start + fixture.isolate.length - offset);
    for (let i = Math.max(0, start - offset); i < end; i += 1) {
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const rect = range.getBoundingClientRect();
      if (!(rect.width > 0 && rect.height > 0)) return [...issues, 'unmeasurable-decimal'];
      if (previous) {
        if (rect.top >= previous.bottom || rect.bottom <= previous.top) return [...issues, 'wrapped-decimal'];
        if (rect.left <= previous.left) return [...issues, 'decimal-order'];
      }
      previous = rect;
    }
    offset += node.length;
  }
  return issues;
}
