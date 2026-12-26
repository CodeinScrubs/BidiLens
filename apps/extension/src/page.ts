import { detectDirection } from '@bidilens/core';

/**
 * Gives each piece of text on a page the direction of its own language.
 *
 * Google sets one direction for a whole answer from the interface language. A
 * Persian, Arabic or Hebrew answer on an English page is then laid out from
 * left to right. This module sets `dir` on the elements that hold that text.
 * It never changes, moves or wraps text, so the page's own scripts keep
 * working, and `stop()` puts every attribute back.
 */

export type PageDirection = 'ltr' | 'rtl';

export interface PageFixerOptions {
  /** Fix answers, results and other text. */
  text: boolean;
  /** Fix the search box while the user types. */
  field: boolean;
}

export interface PageFixer {
  start(options: PageFixerOptions): void;
  stop(): void;
}

/** The direction this module set. Every other marker depends on this one. */
const APPLIED = 'data-bidilens-dir';
/** The direction the page itself gives the element. */
const PAGE = 'data-bidilens-page';
/** The element's own `dir` attribute before this module changed it. */
const AUTHORED = 'data-bidilens-authored';
/** Set when the page aligns the text to a fixed side. */
const ALIGN = 'data-bidilens-align';
/** The side on which a one-line title in a button stays, `left` or `right`. */
const SIDE = 'data-bidilens-side';
/** Set on a list item that needs room for its bullet on the other side. */
const GAP = 'data-bidilens-gap';
/** Set on right-to-left text that starts with a number and a Latin word. */
const LEAD = 'data-bidilens-lead';

const GAP_PROPERTY = '--bidilens-gap';

const RTL_LETTER = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;
const LETTER = /\p{L}/u;
/**
 * `8 Oct 2023`, `50 mg/kg`: in a right-to-left line the number would move to
 * the other end. A list number such as `1. Title` has to stay in front.
 */
const NUMBER_AND_WORD = /^\s*\p{Nd}+(?:[.,:/-]\p{Nd}+)*\s?\p{Script=Latin}/u;
/** Isolating an outer dash or bracket would move it to the wrong side. */
const TIGHT = /^\s*[\p{L}\p{N}].*[\p{L}\p{N}]\s*$/su;

/** Right-to-left words alone read the same on a left-to-right page. */
const ONLY_RTL_WORDS = /^(?:(?!\p{Script=Latin})[\p{L}\p{M}\p{Cf}\s])+$/u;

/** Text here is not prose, or it belongs to the user. */
const SKIPPED = [
  'script', 'style', 'noscript', 'template', 'svg', 'math', 'textarea', 'input', 'select',
  'code', 'pre', 'kbd', 'samp', 'cite', '[contenteditable]:not([contenteditable="false"])'
].join(',');
/** Always read from left to right, also inside a right-to-left sentence. */
const LTR_INLINE = 'code, kbd, samp, cite';
/** Their direction decides the side of the bullets and the order of the columns. */
const CONTAINER = 'ul, ol, li, table';
/** The user types here. Only a query field is changed, and only by `fixField`. */
const EDITABLE = 'textarea, input, select, [contenteditable]:not([contenteditable="false"])';
/**
 * The search box, and the question boxes of AI Mode. Google names only the
 * first one, but both take long questions. Its feedback form takes 1,500 letters.
 */
const FIELD = 'textarea[name="q"], input[name="q"]:not([type="hidden"]), textarea[maxlength]';
const QUESTION_LENGTH = 10_000;

function isQueryField(element: Element): boolean {
  return element.getAttribute('name') === 'q' || (element as HTMLTextAreaElement).maxLength >= QUESTION_LENGTH;
}

/** Work per frame, so that a long page stays responsive. */
const FRAME_BUDGET_MS = 8;
const BATCH_ELEMENTS = 150;
/** A shorter line that is still growing keeps its direction until it pauses. */
const GROWING_LENGTH = 120;
const GROWING_PAUSE_MS = 600;

interface Change {
  element: HTMLElement;
  direction: PageDirection;
  page: PageDirection;
  /** The alignment before this pass, or null when the element was changed earlier. */
  align: string | null;
  /** Keep the text on the side where the page puts it. */
  keepsSide: boolean;
}

/**
 * The first letter decides, so that the box does not turn around while the user
 * types a long Latin name. A Persian question about a Latin term turns it.
 */
function fieldDirection(value: string): PageDirection | null {
  const first = LETTER.exec(value)?.[0];
  if (first === undefined) return null;
  return RTL_LETTER.test(first) || (RTL_LETTER.test(value) && detectDirection(value) === 'rtl') ? 'rtl' : 'ltr';
}

function isFixedTo(align: string, side: 'left' | 'right'): boolean {
  return align === side || align === `-webkit-${side}`;
}

export function createPageFixer(document: Document): PageFixer {
  const view = document.defaultView!;
  /** The last direction of each block, so that unchanged text is not read again. */
  const known = new WeakMap<Element, { text: string; direction: PageDirection | null }>();
  /** Growing lines whose direction is decided again after a pause, with the timer. */
  const growing = new WeakMap<Element, number>();
  /** The value for which the direction of each field was last decided. */
  let values = new WeakMap<Element, string>();
  const pending = new Set<Node>();
  /** Elements that lost text, which can leave their line in another language. */
  const shortened = new Set<Element>();
  /** The field in which an input method is composing. Changing it can end the composition. */
  let composing: EventTarget | null = null;
  /** New nodes inside a pending node. They need no visit of their own. */
  let covered = new WeakSet<Node>();
  let options: PageFixerOptions = { text: false, field: false };
  let observer: MutationObserver | null = null;
  let frame = 0;
  /** Computed `display` values, valid for one pass. */
  let displays = new Map<Element, string>();

  const isOwned = (element: Element): boolean => element.hasAttribute(APPLIED);

  function displayOf(element: Element): string {
    let display = displays.get(element);
    if (display === undefined) {
      display = view.getComputedStyle(element).display;
      displays.set(element, display);
    }
    return display;
  }

  function isInline(element: Element): boolean {
    const display = displayOf(element);
    return display === 'inline' || display === 'contents' || display.startsWith('ruby');
  }

  /** The element whose direction orders the line that `element` is part of. */
  function blockOf(element: Element | null): HTMLElement | null {
    let current = element;
    while (current && current !== document.documentElement) {
      if (!isInline(current)) return current instanceof view.HTMLElement ? current : null;
      current = current.parentElement;
    }
    return null;
  }

  /** The direction without this module. */
  function pageDirection(element: Element): PageDirection {
    const nearest = element.closest('[dir]');
    if (nearest && isOwned(nearest)) return nearest.getAttribute(PAGE) as PageDirection;
    return view.getComputedStyle(element).direction as PageDirection;
  }

  /** Words can be animated one by one, each in a box of its own. */
  function isWordBox(element: Element): boolean {
    return element.tagName === 'SPAN' && element.childElementCount === 0
      && !element.hasAttribute('role') && displayOf(element) === 'inline-block';
  }

  /**
   * The text of the lines that `block` lays out itself. Nested boxes such as
   * source buttons are left out. Text that is only for looks or only for a
   * screen reader does not count while there is other text.
   */
  function lineText(block: Element): string {
    let shown = '';
    let decorative = '';
    const visit = (parent: Element, isDecorative: boolean): void => {
      for (const node of parent.childNodes) {
        if (node.nodeType === 3) {
          if (isDecorative) decorative += (node as Text).data;
          else shown += (node as Text).data;
        } else if (node.nodeType === 1) {
          const element = node as Element;
          if (element.tagName === 'BR') shown += '\n';
          else if (element.matches(SKIPPED)) shown += ' ';
          else if (isInline(element) || isWordBox(element)) {
            visit(element, isDecorative || element.getAttribute('aria-hidden') === 'true');
          } else shown += ' ';
        }
      }
    };
    visit(block, false);
    return shown.trim() ? shown : decorative;
  }

  function recheckLater(block: Element): void {
    view.clearTimeout(growing.get(block));
    growing.set(block, view.setTimeout(() => {
      growing.delete(block);
      known.delete(block);
      if (!observer) return;
      pending.add(block);
      schedule();
    }, GROWING_PAUSE_MS));
  }

  function lineDirection(block: Element): PageDirection | null {
    const text = lineText(block);
    const previous = known.get(block);
    if (previous?.text === text) return previous.direction;
    let direction: PageDirection | null = null;
    if (RTL_LETTER.test(text)) {
      const detected = detectDirection(text);
      direction = detected === 'neutral' ? null : detected;
    } else if (LETTER.test(text)) direction = 'ltr';
    // A live answer grows word by word. A long Latin name near its start must
    // not turn the line around for a moment.
    if (direction === 'ltr' && previous?.direction === 'rtl' && text.length < GROWING_LENGTH
      && text.startsWith(previous.text.trimEnd())) {
      direction = 'rtl';
      recheckLater(block);
    }
    known.set(block, { text, direction });
    return direction;
  }

  /**
   * A Persian text with a longer English note, such as `حجم باندل (Minified +
   * Gzipped)`. By its letters it is English, but between right-to-left lines it
   * belongs with them.
   */
  function startsRtl(block: Element): boolean {
    return RTL_LETTER.test(LETTER.exec(known.get(block)?.text ?? '')?.[0] ?? '');
  }

  function eachTextNode(root: Node, visit: (text: Text) => void): void {
    if (root.nodeType === 3) {
      if (!root.parentElement?.closest(SKIPPED)) visit(root as Text);
      return;
    }
    if (root.nodeType !== 1 || (root as Element).closest(SKIPPED)) return;
    const walker = document.createTreeWalker(root, 5 /* elements and text */, (node) => {
      if (node.nodeType === 3) return 1;
      return (node as Element).matches(SKIPPED) ? 2 : 3;
    });
    for (let node = walker.nextNode(); node; node = walker.nextNode()) visit(node as Text);
  }

  function hasBullet(item: Element): boolean {
    const style = view.getComputedStyle(item);
    return style.display === 'list-item' && (style.listStyleType !== 'none' || style.listStyleImage !== 'none');
  }

  /** The items with a bullet or number. Google can put a `div` around an item. */
  function bulletItems(list: Element): HTMLElement[] {
    return [...list.querySelectorAll<HTMLElement>('li')]
      .filter((item) => item.closest('ul, ol') === list && hasBullet(item));
  }

  /** Menus and rows of buttons are lists too, but have no bullets to move. */
  function isTextContainer(element: Element): boolean {
    if (element.tagName === 'TABLE') return element.querySelector('th') !== null;
    return element.tagName === 'LI' ? hasBullet(element) : bulletItems(element).length > 0;
  }

  /** The direction of most of the text in a list, a table or a list item. */
  function contentDirection(container: Element): PageDirection | null {
    const blocks = new Set<Element>();
    eachTextNode(container, (text) => {
      if (!LETTER.test(text.data)) return;
      const block = blockOf(text.parentElement);
      if (block) blocks.add(block);
    });
    let balance = 0;
    for (const block of blocks) {
      const direction = lineDirection(block);
      // Its letters say left-to-right, its first word does not. Others decide.
      if (direction === 'ltr' && startsRtl(block)) continue;
      if (direction) balance += (direction === 'rtl' ? 1 : -1) * known.get(block)!.text.trim().length;
    }
    return balance === 0 ? null : balance > 0 ? 'rtl' : 'ltr';
  }

  /** True when the page gives all right-to-left text here the right direction. */
  function isOrderedByPage(block: Element, direction: PageDirection): boolean {
    let found = false;
    let ordered = true;
    eachTextNode(block, (text) => {
      if (!ordered || !(direction === 'rtl' ? RTL_LETTER : LETTER).test(text.data)) return;
      const line = text.parentElement!;
      if (blockOf(isWordBox(line) ? line.parentElement : line) !== block) return;
      found = true;
      const nearest = text.parentElement!.closest('[dir]');
      ordered = nearest !== null && nearest !== block && block.contains(nearest)
        && !isOwned(nearest) && nearest.getAttribute('dir') === direction;
    });
    return found && ordered;
  }

  /** True when the text of `block` takes more than one line. */
  function isWrapped(block: Element): boolean {
    const range = document.createRange();
    range.selectNodeContents(block);
    let top = Infinity;
    let bottom = -Infinity;
    let smallest = Infinity;
    for (const box of range.getClientRects()) {
      if (box.width === 0 || box.height === 0) continue;
      top = Math.min(top, box.top);
      bottom = Math.max(bottom, box.bottom);
      smallest = Math.min(smallest, box.height);
    }
    return bottom - top > smallest * 1.8;
  }

  function apply(element: HTMLElement, direction: PageDirection, page: PageDirection): void {
    if (!isOwned(element)) {
      const authored = element.getAttribute('dir');
      if (authored !== null) element.setAttribute(AUTHORED, authored);
      element.setAttribute(PAGE, page);
    }
    element.setAttribute(APPLIED, direction);
    element.setAttribute('dir', direction);
  }

  function release(element: HTMLElement): void {
    if (!isOwned(element)) return;
    // Leave a value that the page has set in the meantime.
    if (element.getAttribute('dir') === element.getAttribute(APPLIED)) {
      const authored = element.getAttribute(AUTHORED);
      if (authored === null) element.removeAttribute('dir');
      else element.setAttribute('dir', authored);
    }
    if (element.hasAttribute(GAP)) {
      element.style.removeProperty(GAP_PROPERTY);
      if (element.getAttribute('style') === '') element.removeAttribute('style');
    }
    for (const name of [APPLIED, PAGE, AUTHORED, ALIGN, SIDE, GAP, LEAD]) element.removeAttribute(name);
  }

  /**
   * Boxes inside a changed element inherit its direction, as they do on a page
   * that Google itself lays out in that direction. Text in the page's direction
   * keeps it. Reads only; the changes are added to `writes`.
   */
  function settle(
    parent: Element, page: PageDirection, isolateLatin: boolean,
    turning: ReadonlySet<Element>, writes: (() => void)[]
  ): void {
    for (const child of parent.children) {
      if (!(child instanceof view.HTMLElement) || turning.has(child) || child.matches(EDITABLE)) continue;
      if (!isOwned(child) && child.hasAttribute('dir')) continue;
      if (child.matches(LTR_INLINE) || (isInline(child) && isLatinPhrase(child, isolateLatin))) {
        writes.push(() => apply(child, 'ltr', page));
        continue;
      }
      const direction = isInline(child) ? null
        : lineDirection(child) ?? (child.tagName === 'LI' ? contentDirection(child) : null);
      if (direction === page && !(page === 'ltr' && startsRtl(child))) writes.push(() => apply(child, page, page));
      else {
        if (isOwned(child)) writes.push(() => release(child));
        settle(child, page, isolateLatin, turning, writes);
      }
    }
  }

  /** Text such as a date or a dose, which has to stay in one piece. */
  function isLatinPhrase(element: Element, isAnyPhrase: boolean): boolean {
    const text = element.textContent ?? '';
    return text.length < 200 && !RTL_LETTER.test(text) && LETTER.test(text) && TIGHT.test(text)
      && (isAnyPhrase || NUMBER_AND_WORD.test(text));
  }

  /** Keeps a number at the start of a right-to-left line next to its word. */
  function markLead(block: HTMLElement): void {
    if (block.getAttribute(APPLIED) !== 'rtl') return;
    let isLeading = false;
    if (NUMBER_AND_WORD.test(known.get(block)?.text ?? '') && !/flex|grid|box/.test(displayOf(block))) {
      const walker = document.createTreeWalker(block, 4 /* text */);
      let first = walker.nextNode() as Text | null;
      while (first && !first.data.trim()) first = walker.nextNode() as Text | null;
      isLeading = first?.parentElement?.closest('[dir]') === block;
    }
    block.toggleAttribute(LEAD, isLeading);
  }

  function collect(root: Node, blocks: Set<HTMLElement>): void {
    const element = root.nodeType === 1 ? root as Element : root.parentElement;
    if (!element?.isConnected || element.closest(SKIPPED)) return;
    const own = blockOf(element);
    if (own) blocks.add(own);
    // Inside a changed element, and where the page is right-to-left, Latin text matters too.
    const isTurned = element.closest(`[${APPLIED}]`) !== null || pageDirection(element) === 'rtl';
    eachTextNode(root, (text) => {
      const isNear = isTurned || text.parentElement!.closest('[dir]')?.getAttribute('dir') === 'rtl';
      if (!(isNear ? LETTER : RTL_LETTER).test(text.data)) return;
      let block = blockOf(text.parentElement);
      while (block) {
        blocks.add(block);
        if (!displayOf(block).startsWith('inline')) break;
        block = blockOf(block.parentElement);
      }
    });
  }

  function process(roots: Iterable<Node>): void {
    displays = new Map();
    const blocks = new Set<HTMLElement>();
    for (const root of roots) collect(root, blocks);
    for (const element of shortened) {
      const block = element.isConnected && !element.closest(SKIPPED) ? blockOf(element) : null;
      if (block && (isOwned(block) || RTL_LETTER.test(lineText(block)))) blocks.add(block);
    }
    shortened.clear();

    // Decide first and write later, so that the browser computes styles once.
    const plan = new Map<HTMLElement, PageDirection | null>();
    for (const block of blocks) {
      let container = block.closest<HTMLElement>(CONTAINER);
      while (container) {
        if (!plan.has(container) && isTextContainer(container)) {
          plan.set(container, container.tagName === 'LI'
            ? lineDirection(container) ?? contentDirection(container)
            : contentDirection(container));
        }
        container = container.parentElement?.closest<HTMLElement>(CONTAINER) ?? null;
      }
    }
    for (const block of blocks) if (!plan.has(block)) plan.set(block, lineDirection(block));

    const changed: Change[] = [];
    const writes: (() => void)[] = [];
    for (const [element, wanted] of plan) {
      const page = pageDirection(element);
      if (wanted === null || wanted === page || !needsTurn(element, wanted)) {
        if (isOwned(element) && element.getAttribute(APPLIED) !== page) {
          writes.push(() => {
            release(element);
            for (const kept of element.querySelectorAll<HTMLElement>(`[${APPLIED}="${page}"]`)) release(kept);
          });
        }
        const outer = element.parentElement?.closest(`[${APPLIED}]`);
        if (wanted === page && outer && outer.getAttribute(APPLIED) !== page && !(page === 'ltr' && startsRtl(element))) {
          writes.push(() => apply(element, page, page));
        }
        continue;
      }
      const isDone = element.getAttribute(APPLIED) === wanted && element.getAttribute('dir') === wanted;
      changed.push({
        element, direction: wanted, page, align: isDone ? null : view.getComputedStyle(element).textAlign,
        keepsSide: !isDone && element.closest('button') !== null && !isWrapped(element)
      });
    }
    const turning = new Set(changed.map(({ element }) => element));
    for (const { element, direction, page, align, keepsSide } of changed) {
      if (align !== null) {
        writes.push(() => {
          release(element);
          apply(element, direction, page);
          if (keepsSide) element.setAttribute(SIDE, page === 'ltr' ? 'left' : 'right');
          else if (isFixedTo(align, direction === 'rtl' ? 'left' : 'right')) element.setAttribute(ALIGN, '');
        });
      }
      settle(element, page, isOrderedByPage(element, direction), turning, writes);
    }
    for (const write of writes) write();
    for (const { element } of changed) markLead(element);

    const lists = new Set(changed.map(({ element }) => element.closest<HTMLElement>('ul, ol')));
    for (const list of lists) if (list) makeRoomForBullets(list);
  }

  /** Whether text that reads in another direction than the page looks wrong. */
  function needsTurn(element: HTMLElement, wanted: PageDirection): boolean {
    if (element.getAttribute(APPLIED) === wanted) return true;
    if (wanted === 'ltr' && startsRtl(element)) return false;
    // A name such as `فارسی` stays in line with the rest of its menu.
    if (element.closest('[role^="menuitem"]') && ONLY_RTL_WORDS.test(known.get(element)?.text ?? '')) return false;
    // The words of a one-line title are in order when the page has marked them.
    // The lines of a longer text still start on the wrong side.
    if (isOrderedByPage(element, wanted)) return isWrapped(element);
    // A name such as `Wikipedia` needs nothing on a right-to-left page.
    return wanted === 'rtl' || !TIGHT.test(known.get(element)?.text ?? '') || isWrapped(element);
  }

  /** A bullet hangs outside its item, on the side where the item starts. */
  function makeRoomForBullets(list: HTMLElement): void {
    const style = view.getComputedStyle(list);
    const room = style.direction === 'rtl' ? style.paddingRight : style.paddingLeft;
    const uneven = bulletItems(list).filter((item) => {
      const isOpposite = isOwned(item) && item.getAttribute(APPLIED) !== style.direction;
      return isOpposite !== item.hasAttribute(GAP);
    });
    for (const item of uneven) {
      if (item.toggleAttribute(GAP)) item.style.setProperty(GAP_PROPERTY, room);
      else item.style.removeProperty(GAP_PROPERTY);
    }
  }

  function fixField(field: HTMLElement): void {
    if (field === composing || !isQueryField(field)) return;
    const { value } = field as HTMLTextAreaElement;
    // Without a change the field has the direction of the text around it.
    const around = view.getComputedStyle(field.parentElement ?? field).direction as PageDirection;
    const key = `${around} ${value}`;
    if (values.get(field) === key) return;
    values.set(field, key);
    const page = pageDirection(field);
    const direction = fieldDirection(value);
    if (direction === null || direction === (isOwned(field) || !field.hasAttribute('dir') ? around : page)) {
      release(field);
      return;
    }
    if (field.getAttribute(APPLIED) === direction && field.getAttribute('dir') === direction) return;
    release(field);
    const align = view.getComputedStyle(field).textAlign;
    apply(field, direction, page);
    if (isFixedTo(align, direction === 'rtl' ? 'left' : 'right')) field.setAttribute(ALIGN, '');
  }

  function fixFields(): void {
    if (!options.field) return;
    for (const field of document.querySelectorAll<HTMLElement>(FIELD)) fixField(field);
  }

  function onInput(event: Event): void {
    if (event.type === 'compositionend') composing = null;
    if ((event as InputEvent).isComposing) return;
    const field = event.target instanceof view.Element ? event.target.closest<HTMLElement>(FIELD) : null;
    if (field) fixField(field);
  }

  function onCompositionStart(event: Event): void {
    composing = event.target;
  }

  function flush(): void {
    frame = 0;
    covered = new WeakSet();
    const deadline = view.performance.now() + FRAME_BUDGET_MS;
    fixFields();
    if (!options.text) {
      pending.clear();
      shortened.clear();
      return;
    }
    // From the top of the page down, a small part at a time.
    const queue = [...pending].reverse();
    pending.clear();
    if (queue.length === 0 && shortened.size > 0) process([]);
    while (queue.length > 0 && view.performance.now() < deadline) {
      const batch: Node[] = [];
      let size = 0;
      while (queue.length > 0 && size < BATCH_ELEMENTS) {
        const node = queue.pop()!;
        const count = node.nodeType === 1 ? (node as Element).getElementsByTagName('*').length : 0;
        if (count > BATCH_ELEMENTS && canSplit(node as Element)) {
          for (let child = node.lastChild; child; child = child.previousSibling) {
            if (child.nodeType === 1 || child.nodeType === 3) queue.push(child);
          }
        } else {
          batch.push(node);
          size += count + 1;
        }
      }
      process(batch);
    }
    for (const node of queue.reverse()) pending.add(node);
    // The text around a field can have turned.
    fixFields();
    if (pending.size > 0) schedule();
  }

  /** The parts of a list, a table or a changed element depend on each other. */
  function canSplit(element: Element): boolean {
    return element.childElementCount > 0 && !element.closest(`${CONTAINER}, [${APPLIED}]`);
  }

  function schedule(): void {
    if (frame === 0) frame = view.requestAnimationFrame(flush);
  }

  function onMutation(records: MutationRecord[]): void {
    for (const record of records) {
      if (record.type === 'characterData') pending.add(record.target);
      else {
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1 && node.nodeType !== 3) continue;
          const parent = node.parentNode;
          if (parent && (pending.has(parent) || covered.has(parent))) covered.add(node);
          else pending.add(node);
        }
        // Text left or joined a line that was handled before.
        const element = record.target as Element;
        if (element.nodeType !== 1) continue;
        if (element.closest(`[${APPLIED}]`)) pending.add(element);
        else if ([...record.removedNodes].some((node) => node.textContent?.trim())) shortened.add(element);
        // The page can put a removed element back after `stop()`.
        for (const node of record.removedNodes) if (node.nodeType === 1 && !node.isConnected) forget(node as Element);
      }
    }
    schedule();
  }

  function forget(removed: Element): void {
    for (const element of [removed, ...removed.querySelectorAll(`[${APPLIED}]`)]) {
      values.delete(element);
      release(element as HTMLElement);
    }
  }

  /** Whether a text wraps depends on the final layout and the window size. */
  function checkAll(): void {
    if (!document.body) return;
    pending.clear();
    pending.add(document.body);
    schedule();
  }

  function stop(): void {
    if (observer) onMutation(observer.takeRecords());
    observer?.disconnect();
    observer = null;
    composing = null;
    if (frame !== 0) view.cancelAnimationFrame(frame);
    frame = 0;
    pending.clear();
    shortened.clear();
    values = new WeakMap();
    view.removeEventListener('load', checkAll);
    view.removeEventListener('resize', checkAll);
    document.removeEventListener('input', onInput, true);
    document.removeEventListener('compositionstart', onCompositionStart, true);
    document.removeEventListener('compositionend', onInput, true);
    for (const element of document.querySelectorAll<HTMLElement>(`[${APPLIED}]`)) release(element);
  }

  return {
    start(next) {
      stop();
      options = next;
      observer = new view.MutationObserver(onMutation);
      observer.observe(document, { subtree: true, childList: true, characterData: true });
      if (options.field) {
        document.addEventListener('input', onInput, true);
        document.addEventListener('compositionstart', onCompositionStart, true);
        document.addEventListener('compositionend', onInput, true);
      }
      view.addEventListener('load', checkAll);
      view.addEventListener('resize', checkAll);
      checkAll();
    },
    stop
  };
}
