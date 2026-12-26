import { expect, type Locator, type Page } from '@playwright/test';

export type TestDirection = 'ltr' | 'rtl';

export interface BidiIsolationSnapshot {
  text: string;
  directionAttribute: string | null;
  computedDirection: string;
  unicodeBidi: string;
  kind: string | null;
  tagName: string;
}

export interface BidiBlockSnapshot {
  text: string;
  directionAttribute: string | null;
  computedDirection: string;
  unicodeBidi: string;
  tagName: string;
  hasBlockMarker: boolean;
  isolations: BidiIsolationSnapshot[];
}

export interface ExpectedIsolation {
  text: string;
  direction: TestDirection;
  kind?: string;
  tagName?: string;
}

export interface BidiBlockExpectation {
  text: string;
  direction: TestDirection;
  isolations?: readonly ExpectedIsolation[];
  /**
   * Require `dir`, rather than accepting direction inherited only from CSS.
   * Defaults to false only for an LTR expectation with no expected isolates.
   */
  requireExplicitDirection?: boolean;
  /**
   * Require the standard BidiLens block marker. Defaults to false only for an
   * LTR expectation with no expected isolates.
   */
  requireBlockMarker?: boolean;
  /** Require each expected inline run to use a CSS/HTML isolation value. */
  requireIsolationCss?: boolean;
  /** Fail when extra isolate elements are present. */
  exactIsolationCount?: boolean;
  tagName?: string;
}

export type BidiValidationIssueCode =
  | 'text-mismatch'
  | 'direction-attribute-mismatch'
  | 'computed-direction-mismatch'
  | 'missing-block-marker'
  | 'tag-mismatch'
  | 'isolation-count-mismatch'
  | 'isolation-text-mismatch'
  | 'isolation-direction-mismatch'
  | 'isolation-kind-mismatch'
  | 'isolation-tag-mismatch'
  | 'isolation-css-mismatch';

export interface BidiValidationIssue {
  code: BidiValidationIssueCode;
  message: string;
  isolationIndex?: number;
}

export interface LogicalTokenGeometry {
  block: { left: number; right: number; width: number };
  token: { left: number; right: number; width: number };
  distanceFromLtrStart: number;
  distanceFromRtlStart: number;
}

function isolationCssValue(value: string): boolean {
  return value === 'isolate' || value === 'isolate-override' || value === 'plaintext';
}

/** Reads only rendered metadata and text. It never changes the host DOM. */
export async function inspectBidiBlock(locator: Locator): Promise<BidiBlockSnapshot> {
  return locator.evaluate((element) => {
    const style = getComputedStyle(element);
    const isolations = Array.from(element.querySelectorAll('bdi, [data-bidilens-isolate]'))
      .map((isolate) => {
        const isolateStyle = getComputedStyle(isolate);
        return {
          text: isolate.textContent ?? '',
          directionAttribute: isolate.getAttribute('dir'),
          computedDirection: isolateStyle.direction,
          unicodeBidi: isolateStyle.unicodeBidi,
          kind: isolate.getAttribute('data-bidilens-kind'),
          tagName: isolate.tagName.toLowerCase()
        };
      });
    return {
      text: element.textContent ?? '',
      directionAttribute: element.getAttribute('dir'),
      computedDirection: style.direction,
      unicodeBidi: style.unicodeBidi,
      tagName: element.tagName.toLowerCase(),
      hasBlockMarker: element.hasAttribute('data-bidilens-block'),
      isolations
    };
  });
}

/**
 * Produces serializable diagnostics so callers can use this package with
 * custom reporters as well as Playwright's built-in assertions.
 */
export function validateBidiSnapshot(
  snapshot: BidiBlockSnapshot,
  expected: BidiBlockExpectation
): BidiValidationIssue[] {
  const issues: BidiValidationIssue[] = [];
  const expectedIsolations = expected.isolations ?? [];
  const ltrPassthrough = expected.direction === 'ltr' && expectedIsolations.length === 0;
  const requireExplicit = expected.requireExplicitDirection ?? !ltrPassthrough;
  const requireMarker = expected.requireBlockMarker ?? !ltrPassthrough;
  const exactIsolations = expected.exactIsolationCount ?? true;
  const requireIsolationCss = expected.requireIsolationCss ?? true;

  if (snapshot.text !== expected.text) {
    issues.push({ code: 'text-mismatch', message: 'Rendered textContent differs from the logical source.' });
  }
  if (requireExplicit && snapshot.directionAttribute !== expected.direction) {
    issues.push({
      code: 'direction-attribute-mismatch',
      message: `Expected dir="${expected.direction}"; received ${JSON.stringify(snapshot.directionAttribute)}.`
    });
  }
  if (snapshot.computedDirection !== expected.direction) {
    issues.push({
      code: 'computed-direction-mismatch',
      message: `Expected computed direction ${expected.direction}; received ${snapshot.computedDirection}.`
    });
  }
  if (requireMarker && !snapshot.hasBlockMarker) {
    issues.push({ code: 'missing-block-marker', message: 'Missing data-bidilens-block marker.' });
  }
  if (expected.tagName && snapshot.tagName !== expected.tagName.toLowerCase()) {
    issues.push({ code: 'tag-mismatch', message: `Expected <${expected.tagName}>; received <${snapshot.tagName}>.` });
  }

  if (snapshot.isolations.length < expectedIsolations.length
    || (exactIsolations && snapshot.isolations.length !== expectedIsolations.length)) {
    issues.push({
      code: 'isolation-count-mismatch',
      message: `Expected ${exactIsolations ? '' : 'at least '}${expectedIsolations.length} isolation(s); received ${snapshot.isolations.length}.`
    });
  }
  for (const [index, expectedIsolation] of expectedIsolations.entries()) {
    const actual = snapshot.isolations[index];
    if (!actual) continue;
    if (actual.text !== expectedIsolation.text) {
      issues.push({
        code: 'isolation-text-mismatch',
        message: `Isolation ${index} text differs from the expected logical run.`,
        isolationIndex: index
      });
    }
    if (actual.directionAttribute !== expectedIsolation.direction
      || actual.computedDirection !== expectedIsolation.direction) {
      issues.push({
        code: 'isolation-direction-mismatch',
        message: `Isolation ${index} is not ${expectedIsolation.direction} in both markup and computed style.`,
        isolationIndex: index
      });
    }
    if (expectedIsolation.kind !== undefined && actual.kind !== expectedIsolation.kind) {
      issues.push({
        code: 'isolation-kind-mismatch',
        message: `Isolation ${index} expected kind ${expectedIsolation.kind}; received ${JSON.stringify(actual.kind)}.`,
        isolationIndex: index
      });
    }
    if (expectedIsolation.tagName !== undefined
      && actual.tagName !== expectedIsolation.tagName.toLowerCase()) {
      issues.push({
        code: 'isolation-tag-mismatch',
        message: `Isolation ${index} expected <${expectedIsolation.tagName}>; received <${actual.tagName}>.`,
        isolationIndex: index
      });
    }
    if (requireIsolationCss && !isolationCssValue(actual.unicodeBidi)) {
      issues.push({
        code: 'isolation-css-mismatch',
        message: `Isolation ${index} computed unicode-bidi is ${actual.unicodeBidi}, not an isolation value.`,
        isolationIndex: index
      });
    }
  }
  return issues;
}

/** Asserts direction, immutable logical text, and ordered inline isolations. */
export async function expectBidiBlock(
  locator: Locator,
  expected: BidiBlockExpectation
): Promise<BidiBlockSnapshot> {
  const snapshot = await inspectBidiBlock(locator);
  const issues = validateBidiSnapshot(snapshot, expected);
  expect(issues, issues.map((issue) => `${issue.code}: ${issue.message}`).join('\n')).toEqual([]);
  return snapshot;
}

/** Selects the element contents and returns the browser's logical selection. */
export async function readLogicalSelection(locator: Locator): Promise<string> {
  return locator.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return selection?.toString() ?? '';
  });
}

export async function expectLogicalSelection(locator: Locator, expectedText: string): Promise<void> {
  expect(await readLogicalSelection(locator)).toBe(expectedText);
}

/**
 * Requires the test context to grant clipboard permissions for its origin.
 * Clipboard availability still depends on the browser/OS test environment.
 */
export async function expectLogicalClipboard(
  page: Page,
  locator: Locator,
  expectedText: string,
  copyShortcut = process.platform === 'darwin' ? 'Meta+C' : 'Control+C'
): Promise<void> {
  await expectLogicalSelection(locator, expectedText);
  await page.keyboard.press(copyShortcut);
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  expect(clipboard).toBe(expectedText);
}

export type TextOrderToken = string | { text: string; occurrence?: number };

// All rectangles must come from one layout snapshot, even on a streaming page.
async function measureTokens(locator: Locator, tokens: readonly TextOrderToken[], mode: 'raw' | 'edge' | 'order') {
  const requests = tokens.map((entry) => {
    const token = typeof entry === 'string' ? entry : entry.text;
    const occurrence = typeof entry === 'string' ? 0 : entry.occurrence ?? 0;
    if (!token) throw new Error('token must not be empty.');
    if (!Number.isSafeInteger(occurrence) || occurrence < 0) throw new Error('occurrence must be a non-negative integer.');
    return { token, occurrence };
  });
  return locator.evaluate((element, input) => {
    const fullText = element.textContent ?? '';
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const nodes: Array<{ node: Text; start: number; end: number }> = [];
    let offset = 0;
    let current: Node | null;
    while ((current = walker.nextNode()) !== null) {
      const text = current as Text;
      nodes.push({ node: text, start: offset, end: offset + text.length });
      offset += text.length;
    }
    const block = element.getBoundingClientRect();
    let top = -Infinity;
    let bottom = Infinity;
    const requests = input.requests.map(({ token, occurrence }) => {
      let start = 0;
      let end = 0;
      for (let index = 0; index <= occurrence; index += 1) {
        start = fullText.indexOf(token, end);
        if (start < 0) throw new Error(`Token ${JSON.stringify(token)} occurrence ${occurrence} was not found.`);
        end = start + token.length;
      }
      return { start, end, token, occurrence };
    });
    if (input.mode === 'order') {
      const logical = [...requests].sort((a, b) => a.start - b.start);
      if (logical.some((entry, index) => index > 0 && logical[index - 1]!.end > entry.start)) {
        throw new Error('Text order requires distinct, non-overlapping source ranges.');
      }
    }
    return requests.map(({ start, end, token, occurrence }) => {
      const first = nodes.findIndex((entry) => start < entry.end);
      const last = nodes.findIndex((entry) => end <= entry.end);
      if (first < 0 || last < first) throw new Error('Token could not be mapped to rendered text nodes.');
      const range = document.createRange();
      range.setStart(nodes[first]!.node, start - nodes[first]!.start);
      range.setEnd(nodes[last]!.node, end - nodes[last]!.start);
      const rect = range.getBoundingClientRect();
      if (input.mode !== 'raw') {
        const message = `Token ${JSON.stringify(token)} occurrence ${occurrence} has no visible text geometry.`;
        if (!(rect.width > 0 && rect.height > 0)) throw new Error(message);
        for (const { node } of nodes.slice(first, last + 1)) {
          if (!node.length) continue;
          const parent = node.parentElement;
          if (!parent || getComputedStyle(parent).visibility !== 'visible') throw new Error(message);
          for (let ancestor: Element | null = parent; ancestor; ancestor = ancestor.parentElement) {
            const style = getComputedStyle(ancestor);
            // Boxes without layout containment ignore content-visibility.
            const ignoresContainment = /^(?:inline(?: flow)?(?: list-item)?|contents|ruby(?:-base|-text|-base-container|-text-container)?|table-(?:row|row-group|header-group|footer-group|column|column-group))$/u.test(style.display);
            if (style.display === 'none' || style.opacity === '0'
              || (style.contentVisibility === 'hidden' && !ignoresContainment)) {
              throw new Error(message);
            }
          }
        }
      }
      if (input.mode === 'order') {
        // Element boxes can span several lines; check each text fragment instead.
        for (const { node, start: base, end: limit } of nodes.slice(first, last + 1)) {
          if (!node.length) continue;
          range.setStart(node, Math.max(start, base) - base);
          range.setEnd(node, Math.min(end, limit) - base);
          for (const fragment of Array.from(range.getClientRects())) {
            if (!fragment.width || !fragment.height) continue;
            top = Math.max(top, fragment.top);
            bottom = Math.min(bottom, fragment.bottom);
          }
        }
        if (!(bottom > top) || !Number.isFinite(top)) throw new Error('Expected tokens on one horizontal line.');
      }
      return {
        block: { left: block.left, right: block.right, width: block.width },
        token: { left: rect.left, right: rect.right, width: rect.width },
        distanceFromLtrStart: Math.abs(rect.left - block.left),
        distanceFromRtlStart: Math.abs(block.right - rect.right)
      };
    });
  }, { requests, mode });
}

/** Measures a logical token even when other runs are wrapped in inline markup. */
export async function measureLogicalToken(
  locator: Locator,
  token: string,
  occurrence = 0
): Promise<LogicalTokenGeometry> {
  return (await measureTokens(locator, [{ text: token, occurrence }], 'raw'))[0]!;
}

/** Assert physical reading order for distinct, non-overlapping tokens on one line. */
export async function expectTextOrder(
  locator: Locator,
  tokens: readonly TextOrderToken[],
  direction: TestDirection
): Promise<void> {
  if (tokens.length < 2) throw new Error('Expected at least two tokens.');
  if (direction !== 'ltr' && direction !== 'rtl') throw new Error('Expected ltr or rtl direction.');
  const boxes = await measureTokens(locator, tokens, 'order');
  for (let index = 1; index < boxes.length; index += 1) {
    const previous = boxes[index - 1]!.token;
    const current = boxes[index]!.token;
    const [left, right] = direction === 'ltr' ? [previous, current] : [current, previous];
    // WebKit rounds adjacent word/period ranges outward by up to one CSS pixel.
    const ordered = left.left < right.left && left.right <= right.left + 1 && left.right < right.right;
    expect(ordered, `Expected ${direction} order at tokens ${index} and ${index + 1}: ${JSON.stringify([previous, current])}`).toBe(true);
  }
}

/**
 * Proves that a logical token is nearer the physical start edge selected by
 * the block's base direction. This catches the flagship `dir="auto"` failure.
 */
export async function expectTokenAtBaseStart(
  locator: Locator,
  token: string,
  direction: TestDirection,
  occurrence = 0
): Promise<LogicalTokenGeometry> {
  const geometry = (await measureTokens(locator, [{ text: token, occurrence }], 'edge'))[0]!;
  const startDistance = direction === 'rtl'
    ? geometry.distanceFromRtlStart
    : geometry.distanceFromLtrStart;
  const oppositeDistance = direction === 'rtl'
    ? geometry.distanceFromLtrStart
    : geometry.distanceFromRtlStart;
  expect(startDistance, `${JSON.stringify(token)} should be nearer the ${direction} start edge.`)
    .toBeLessThan(oppositeDistance);
  return geometry;
}
