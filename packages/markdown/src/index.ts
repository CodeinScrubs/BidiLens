import type { Element, ElementContent, Root as HastRoot } from 'hast';
import type { Content, Root as MdastRoot } from 'mdast';
import {
  detectDirection,
  needsBidiIntervention,
  type BidiInterventionMode,
  type DetectionOptions,
  type Direction
} from '@bidilens/core';
import { SKIP, visit } from 'unist-util-visit';
import { blockDirection, containerText, proseText, tokenDirection } from './prose.js';
import { isolateForest, type InlineNode } from './inline-forest.js';
import {
  BidiMarkdownStream,
  analyzeConfiguredBidiMarkdown
} from './stream.js';
import type {
  BidiMarkdownDocument,
  BidiMarkdownStreamSession,
  BidiMarkdownStreamOptions,
  MarkdownBidiOptions,
  MarkdownItRuntime,
  MarkdownItToken,
  MarkdownItCompatible
} from './types.js';

export type {
  BidiMarkdownBlock,
  BidiMarkdownDocument,
  BidiMarkdownStreamSession,
  BidiMarkdownStreamOptions,
  BidiMarkdownStreamUpdate,
  MarkdownAstNode,
  MarkdownAstRoot,
  MarkdownBidiOptions,
  MarkdownBlockAnnotation,
  MarkdownDirtyRegion,
  MarkdownItCompatible,
  MarkdownSecurityDelta,
  MarkdownSourceRange
} from './types.js';

function internalMarkdownIt(markdownIt: MarkdownItCompatible): MarkdownItRuntime {
  return markdownIt as unknown as MarkdownItRuntime;
}

const MDAST_BLOCK_TYPES = new Set([
  'paragraph', 'heading', 'blockquote', 'listItem', 'tableCell', 'definition'
]);

const HAST_BLOCK_TAGS = new Set([
  'p', 'li', 'blockquote', 'dd', 'dt', 'figcaption',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'td', 'th'
]);

const HAST_CODE_TAGS = new Set(['pre', 'code', 'kbd', 'samp', 'var']);

// Require a non-whitespace value so whitespace cannot backtrack around the
// normal-value exclusion. Unknown authored values remain conservative barriers.
const AUTHORED_BIDI_STYLE = /(?:^|;)\s*unicode-bidi\s*:\s*(?!normal\b)\S/iu;

type MdastBidiData = NonNullable<(Content | MdastRoot)['data']> & {
  hProperties?: Record<string, unknown>;
};

type MdastBidiNode = (Content | MdastRoot) & { data?: MdastBidiData };

type MdastMathNode = {
  type: 'math' | 'inlineMath';
  value: string;
  data?: MdastBidiData;
};

type ExtendedMdastBidiNode = MdastBidiNode | MdastMathNode;

const NON_PROSE_TAGS = new Set(['script', 'style', 'template', 'textarea']);

function excluded(tag: string | undefined, hidden: unknown): boolean {
  return (hidden != null && hidden !== false) || (tag !== undefined && NON_PROSE_TAGS.has(tag));
}

function excludedMdast(node: ExtendedMdastBidiNode): boolean {
  return excluded(node.data?.hName, node.data?.hProperties?.hidden);
}

const LETTER = /\p{L}/u;

/** The first projection with letters. Later ones hold text that decides only on its own. */
function firstWithLetters(...projections: Array<() => string>): string {
  let text = '';
  for (const projection of projections) {
    text = projection();
    if (LETTER.test(text)) return text;
  }
  return text;
}

/** Follows `proseText` and `containerText`, which read Markdown-It tokens. */
function mdastText(node: ExtendedMdastBidiNode): string {
  return firstWithLetters(
    () => projectMdast(node, false, false), () => projectMdast(node, true, false), () => projectMdast(node, true, true)
  );
}

function projectMdast(node: ExtendedMdastBidiNode, lists: boolean, alternatives: boolean): string {
  if (excludedMdast(node)) return '';
  if (node.type === 'break') return '\n';
  if (node.type === 'code' || node.type === 'inlineCode' || node.type === 'math' || node.type === 'inlineMath' || node.type === 'html') return ' ';
  if ('value' in node && typeof node.value === 'string') return node.value;
  if ('children' in node && Array.isArray(node.children)) {
    return node.children.map((child) => node.type === 'listItem' && child.type === 'list' && !lists
      ? '' : projectMdast(child as ExtendedMdastBidiNode, lists, alternatives))
      .join(node.type === 'listItem' || node.type === 'blockquote' || node.type === 'list' ? '\n' : '');
  }
  if (node.type === 'image' || node.type === 'imageReference') return (alternatives && node.alt) || ' ';
  return '';
}

function appendClassName(properties: Record<string, unknown>, className: string): void {
  const current = properties.className;
  if (Array.isArray(current)) {
    if (!current.includes(className)) current.push(className);
  } else if (typeof current === 'string') {
    properties.className = current.split(/\s+/).includes(className) ? current : `${current} ${className}`;
  } else {
    properties.className = [className];
  }
}

function detectWithOptions(text: string, options: MarkdownBidiOptions): Direction {
  const detection: DetectionOptions = {
    strategy: options.strategy ?? 'content-majority',
    fallback: options.fallback ?? options.inheritedDirection ?? 'ltr'
  };
  if (options.minimumStrongCharacters !== undefined) detection.minimumStrongCharacters = options.minimumStrongCharacters;
  if (options.majorityThreshold !== undefined) detection.majorityThreshold = options.majorityThreshold;
  if (options.inheritedDirection !== undefined) detection.inheritedDirection = options.inheritedDirection;
  if (options.excludeTechnicalTokens !== undefined) detection.excludeTechnicalTokens = options.excludeTechnicalTokens;
  if (options.technicalIdentifiers !== undefined) detection.technicalIdentifiers = options.technicalIdentifiers;
  return detectDirection(text, detection);
}

function shouldIntervene(text: string, options: MarkdownBidiOptions): boolean {
  return options.annotateNeutral === true
    || detectWithOptions(text, options) === 'rtl'
    || needsBidiIntervention(text, {
      intervention: options.intervention,
      inheritedDirection: options.inheritedDirection
    });
}

export function remarkBidi(options: MarkdownBidiOptions = {}) {
  const blockClassName = options.blockClassName ?? 'bidilens-block';
  const codeClassName = options.codeClassName ?? 'bidilens-code';

  return (tree: MdastRoot): void => {
    let documentNeedsIntervention = false;
    visit(tree, (visitedNode) => {
      const node = visitedNode as ExtendedMdastBidiNode;
      if (excludedMdast(node)) return SKIP;
      if (MDAST_BLOCK_TYPES.has(node.type) && shouldIntervene(mdastText(node), options)) {
        documentNeedsIntervention = true;
      } else if ((node.type === 'code' || node.type === 'inlineCode'
        || node.type === 'math' || node.type === 'inlineMath')
        && 'value' in node
        && shouldIntervene(node.value, options)) {
        documentNeedsIntervention = true;
      }
    });
    if (!documentNeedsIntervention) return;
    visit(tree, (visitedNode) => {
      const node = visitedNode as ExtendedMdastBidiNode;
      if (excludedMdast(node)) return SKIP;
      if (node.data?.hProperties?.dir != null) return;
      const math = node.type === 'math' || node.type === 'inlineMath';
      if (math || node.type === 'code' || node.type === 'inlineCode') {
        node.data ??= {};
        node.data.hProperties ??= {};
        node.data.hProperties.dir = 'ltr';
        node.data.hProperties[math ? 'data-bidilens-math' : 'data-bidilens-code'] = '';
        appendClassName(node.data.hProperties, codeClassName);
        return;
      }

      if (!MDAST_BLOCK_TYPES.has(node.type)) return;
      const direction = detectWithOptions(mdastText(node), options);
      node.data ??= {};
      node.data.hProperties ??= {};
      node.data.hProperties['data-bidilens-block'] = '';
      appendClassName(node.data.hProperties, blockClassName);
      if (direction !== 'neutral') node.data.hProperties.dir = direction;
      else if (options.annotateNeutral) node.data.hProperties['data-bidilens-direction'] = 'neutral';
    });
  };
}

function hastText(node: Element): string {
  return firstWithLetters(
    () => projectHast(node, false, false), () => projectHast(node, true, false), () => projectHast(node, true, true)
  );
}

function projectHast(node: Element, lists: boolean, alternatives: boolean): string {
  if (excluded(node.tagName, node.properties?.hidden)) return '';
  if (node.tagName === 'br') return '\n';
  if (node.tagName === 'img') return (alternatives && String(node.properties?.alt ?? '')) || ' ';
  return node.children.map((child) => {
    if (child.type === 'text') return child.value;
    if (child.type === 'element') {
      const list = child.tagName === 'ul' || child.tagName === 'ol';
      if (list && node.tagName === 'li' && !lists) return '';
      if (HAST_CODE_TAGS.has(child.tagName)) return ' ';
      const text = projectHast(child, lists, alternatives);
      return list || HAST_BLOCK_TAGS.has(child.tagName) ? `\n${text}\n` : text;
    }
    return '';
  }).join('');
}

function isolateHastChildren(
  element: Element,
  direction: 'ltr' | 'rtl',
  intervention: BidiInterventionMode | undefined,
  technicalIdentifiers: readonly string[] | undefined
): void {
  const project = (node: ElementContent): InlineNode<ElementContent> => {
    if (node.type === 'text') return { value: node, text: node.value };
    if (node.type !== 'element' || HAST_BLOCK_TAGS.has(node.tagName) || HAST_CODE_TAGS.has(node.tagName)
      || excluded(node.tagName, node.properties?.hidden) || ['bdi', 'br', 'ul', 'ol'].includes(node.tagName)
      || node.properties.dir !== undefined || node.properties['data-bidilens-isolate'] !== undefined
      || AUTHORED_BIDI_STYLE.test(String(node.properties.style ?? ''))) return { value: node, opaque: true };
    return { value: node, children: node.children.map(project) };
  };
  const materialize = (node: InlineNode<ElementContent>): ElementContent => {
    if (node.isolation) return { type: 'element', tagName: 'bdi', properties: {
      dir: node.isolation.direction, 'data-bidilens-isolate': '', 'data-bidilens-kind': node.isolation.kind
    }, children: node.children!.map(materialize) };
    const original = node.value!;
    if (original.type === 'text') return node.text === original.value ? original : { ...original, value: node.text! };
    if (original.type === 'element' && node.children) original.children = node.children.map(materialize);
    return original;
  };
  element.children = isolateForest(element.children.map(project), direction, { intervention, technicalIdentifiers }).map(materialize);
}

export function rehypeBidi(options: MarkdownBidiOptions = {}) {
  const blockClassName = options.blockClassName ?? 'bidilens-block';
  const codeClassName = options.codeClassName ?? 'bidilens-code';

  return (tree: HastRoot): void => {
    let documentNeedsIntervention = false;
    visit(tree, 'element', (node: Element) => {
      if (excluded(node.tagName, node.properties?.hidden)) return SKIP;
      if (HAST_BLOCK_TAGS.has(node.tagName) && shouldIntervene(hastText(node), options)) {
        documentNeedsIntervention = true;
      } else if (HAST_CODE_TAGS.has(node.tagName) && shouldIntervene(hastText(node), options)) {
        documentNeedsIntervention = true;
      }
    });
    if (!documentNeedsIntervention) return;
    visit(tree, 'element', (node: Element) => {
      if (excluded(node.tagName, node.properties?.hidden)) return SKIP;
      node.properties ??= {};

      if (HAST_CODE_TAGS.has(node.tagName)) {
        if (node.properties.dir != null) return;
        node.properties.dir = 'ltr';
        node.properties['data-bidilens-code'] = '';
        appendClassName(node.properties, codeClassName);
        return;
      }

      if (!HAST_BLOCK_TAGS.has(node.tagName)) return;
      const authored = node.properties.dir;
      const direction = authored == null ? detectWithOptions(hastText(node), options) : String(authored).toLowerCase();
      // The browser resolves dir=auto. Do not plan against a guessed base.
      if (authored != null && direction !== 'ltr' && direction !== 'rtl') return;
      if (authored == null) {
        node.properties['data-bidilens-block'] = '';
        appendClassName(node.properties, blockClassName);
        if (direction !== 'neutral') node.properties.dir = direction;
        else if (options.annotateNeutral) node.properties['data-bidilens-direction'] = 'neutral';
      }
      if ((options.isolateInline ?? true) && (direction === 'ltr' || direction === 'rtl')) {
        isolateHastChildren(node, direction, options.intervention, options.technicalIdentifiers);
      }
    });
  };
}

const configuredMarkdownIt = new WeakMap<object, string>();

function assertFiniteMarkdownOption(name: string, value: number | undefined): number | undefined {
  if (value !== undefined && !Number.isFinite(value)) {
    throw new RangeError(`${name} must be a finite number.`);
  }
  return value;
}

function markdownItConfigurationKey(options: MarkdownBidiOptions): string {
  const strategy = options.strategy ?? 'content-majority';
  const majorityStrategy = strategy === 'content-majority'
    || strategy === 'semantic-dominant'
    || strategy === 'majority';
  return JSON.stringify({
    strategy,
    fallback: options.fallback ?? options.inheritedDirection ?? 'ltr',
    inheritedDirection: options.inheritedDirection ?? 'ltr',
    minimumStrongCharacters: Math.max(1, assertFiniteMarkdownOption('minimumStrongCharacters', options.minimumStrongCharacters) ?? 1),
    majorityThreshold: Math.min(1, Math.max(0.5, assertFiniteMarkdownOption('majorityThreshold', options.majorityThreshold) ?? 0.5)),
    excludeTechnicalTokens: options.excludeTechnicalTokens ?? majorityStrategy,
    technicalIdentifiers: options.technicalIdentifiers ?? [],
    blockClassName: options.blockClassName ?? 'bidilens-block',
    codeClassName: options.codeClassName ?? 'bidilens-code',
    annotateNeutral: options.annotateNeutral ?? false,
    isolateInline: options.isolateInline ?? true,
    intervention: options.intervention ?? 'auto'
  });
}

function markdownItClass(token: MarkdownItToken | undefined, className: string): void {
  if (!token) return;
  const current = token.attrs?.find(([key]) => key === 'class')?.[1];
  if (current != null && String(current).split(/\s+/u).includes(className)) return;
  if (token.attrJoin) token.attrJoin('class', className);
  else token.attrSet('class', className);
}

/** Markdown-It adapter with the same content-majority policy as the AST plugins. */
export function markdownItBidi(markdownIt: MarkdownItCompatible, inputOptions: MarkdownBidiOptions = {}): void {
  const md = internalMarkdownIt(markdownIt);
  const options: MarkdownBidiOptions = {
    ...inputOptions,
    ...(inputOptions.technicalIdentifiers
      ? { technicalIdentifiers: Object.freeze([...inputOptions.technicalIdentifiers]) }
      : {})
  };
  const configurationKey = markdownItConfigurationKey(options);
  const previousConfiguration = configuredMarkdownIt.get(md as object);
  if (previousConfiguration !== undefined) {
    if (previousConfiguration !== configurationKey) {
      throw new Error('This Markdown-It instance is already configured with different BidiLens options.');
    }
    return;
  }
  configuredMarkdownIt.set(md as object, configurationKey);
  // Host rules may call md.render() or md.renderInline() on this same parser
  // before the outer render reaches its inline tokens. Each render owns its
  // own direction, even if a nested renderer throws and the host recovers.
  let renderFrame: { direction: 'ltr' | 'rtl' | null; needs: Map<MarkdownItToken[], boolean> } | undefined;
  // A host can keep its tokens, edit them and render again. What an earlier
  // render added must not pass for the host's own choice, so it is taken back.
  const generated = new WeakMap<MarkdownItToken, Array<[name: string, value: string]>>();
  const annotate = (token: MarkdownItToken | undefined, name: string, value: string): void => {
    if (!token) return;
    token.attrSet(name, value);
    generated.set(token, [...(generated.get(token) ?? []), [name, value]]);
  };
  const addClass = (token: MarkdownItToken | undefined, className: string): void => {
    const before = token?.attrs?.find(([name]) => name === 'class')?.[1];
    markdownItClass(token, className);
    const after = token?.attrs?.find(([name]) => name === 'class')?.[1];
    if (token && after !== before) generated.set(token, [...(generated.get(token) ?? []), ['class', className]]);
  };
  const retire = (tokens: MarkdownItToken[]): void => {
    for (const token of tokens) {
      if (token.children) retire(token.children);
      const added = generated.get(token);
      if (!added) continue;
      generated.delete(token);
      token.attrs = (token.attrs ?? []).flatMap(([name, value]) => {
        const own = added.find(([key]) => key === name)?.[1];
        if (own === undefined) return [[name, value]];
        if (name !== 'class') return value === own ? [] : [[name, value]];
        const rest = String(value).split(/\s+/u).filter((part) => part !== own).join(' ');
        return rest ? [[name, rest]] : [];
      });
      if (token.attrs.length === 0) token.attrs = null;
    }
  };
  const originalRender = md.renderer.render;
  md.renderer.render = function (tokens, renderOptions, env) {
    const outerFrame = renderFrame;
    renderFrame = { direction: null, needs: new Map() };
    try {
      retire(tokens);
      return originalRender.call(this, tokens, renderOptions, env);
    } finally {
      renderFrame = outerFrame;
    }
  };
  const setDirection = (direction: 'ltr' | 'rtl' | null): void => {
    if (renderFrame) renderFrame.direction = direction;
  };
  const blockClassName = options.blockClassName ?? 'bidilens-block';
  const codeClassName = options.codeClassName ?? 'bidilens-code';
  const tokensNeedIntervention = (tokens: MarkdownItToken[]): boolean => {
    const cached = renderFrame?.needs.get(tokens);
    if (cached !== undefined) return cached;
    const required = tokens.some((token) => (token.type === 'inline'
      || token.type === 'code_inline'
      || token.type === 'code_block'
      || token.type === 'fence') && shouldIntervene(proseText(token, true), options))
      // A host that sets a right-to-left base needs isolates for its Latin text.
      || tokens.some((token) => tokenDirection(token) === 'rtl' && !generated.has(token));
    renderFrame?.needs.set(tokens, required);
    return required;
  };
  for (const tag of ['paragraph', 'heading', 'td', 'th']) {
    const openRule = `${tag}_open`;
    const closeRule = `${tag}_close`;
    const originalOpen = md.renderer.rules[openRule];
    md.renderer.rules[openRule] = (tokens, index, renderOptions, env, self) => {
      if (!tokensNeedIntervention(tokens)) {
        setDirection(null);
        return originalOpen
          ? originalOpen(tokens, index, renderOptions, env, self)
          : self.renderToken(tokens, index, renderOptions);
      }
      const token = tokens[index];
      const authored = blockDirection(tokens, index);
      const direction = authored ?? detectWithOptions(proseText(tokens[index + 1]), options);
      setDirection(direction === 'ltr' || direction === 'rtl' ? direction : null);
      if (!authored) {
        if (direction !== 'neutral') annotate(token, 'dir', direction);
        else if (options.annotateNeutral) annotate(token, 'data-bidilens-direction', 'neutral');
        annotate(token, 'data-bidilens-block', '');
        addClass(token, blockClassName);
      }
      return originalOpen
        ? originalOpen(tokens, index, renderOptions, env, self)
        : self.renderToken(tokens, index, renderOptions);
    };
    const originalClose = md.renderer.rules[closeRule];
    md.renderer.rules[closeRule] = (tokens, index, renderOptions, env, self) => {
      const rendered = originalClose
        ? originalClose(tokens, index, renderOptions, env, self)
        : self.renderToken(tokens, index, renderOptions);
      setDirection(null);
      return rendered;
    };
  }

  for (const [openRule, closeType] of [
    ['list_item_open', 'list_item_close'],
    ['blockquote_open', 'blockquote_close']
  ] as const) {
    const originalOpen = md.renderer.rules[openRule];
    md.renderer.rules[openRule] = (tokens, index, renderOptions, env, self) => {
      const authored = blockDirection(tokens, index);
      if (authored && !tokenDirection(tokens[index])) annotate(tokens[index], 'dir', authored);
      if (authored || !tokensNeedIntervention(tokens)) {
        return originalOpen
          ? originalOpen(tokens, index, renderOptions, env, self)
          : self.renderToken(tokens, index, renderOptions);
      }
      const direction = detectWithOptions(containerText(tokens, index, closeType), options);
      if (direction !== 'neutral') annotate(tokens[index], 'dir', direction);
      else if (options.annotateNeutral) annotate(tokens[index], 'data-bidilens-direction', 'neutral');
      annotate(tokens[index], 'data-bidilens-block', '');
      addClass(tokens[index], blockClassName);
      return originalOpen
        ? originalOpen(tokens, index, renderOptions, env, self)
        : self.renderToken(tokens, index, renderOptions);
    };
  }

  const originalInline = md.renderer.renderInline;
  md.renderer.renderInline = function (tokens, renderOptions, env) {
    const direction = renderFrame?.direction;
    if (!(options.isolateInline ?? true) || !direction) return originalInline.call(this, tokens, renderOptions, env);
    type TokenValue = { open: MarkdownItToken; close?: MarkdownItToken };
    const root: InlineNode<TokenValue> = { children: [] };
    const stack = [root];
    for (const token of tokens) {
      if (token.nesting === -1) {
        const current = stack.pop();
        if (!current?.value || stack.length === 0) return originalInline.call(this, tokens, renderOptions, env);
        current.value.close = token;
      } else {
        const node: InlineNode<TokenValue> = { value: { open: token } };
        if (token.nesting === 1) {
          node.children = [];
          node.opaque = !['strong_open', 'em_open', 's_open', 'link_open'].includes(token.type)
            || token.attrs?.some(([name, value]) => {
              const attribute = name.toLowerCase();
              return attribute === 'dir' || attribute === 'data-bidilens-isolate'
                || (attribute === 'style' && AUTHORED_BIDI_STYLE.test(String(value)));
            }) === true;
          stack.at(-1)!.children!.push(node);
          stack.push(node);
        } else {
          if (token.type === 'text' && !token.hidden) node.text = token.content;
          else node.opaque = true;
          stack.at(-1)!.children!.push(node);
        }
      }
    }
    if (stack.length !== 1) return originalInline.call(this, tokens, renderOptions, env);
    const copyToken = (token: MarkdownItToken, fields: Partial<MarkdownItToken>): MarkdownItToken =>
      Object.assign(Object.create(Object.getPrototypeOf(token)) as MarkdownItToken, token, fields);
    const baseline = tokens[0];
    if (!baseline) return originalInline.call(this, tokens, renderOptions, env);
    const materialize = (nodes: InlineNode<TokenValue>[]): MarkdownItToken[] => nodes.flatMap((node) => {
      if (node.isolation) {
        const attrs: MarkdownItToken['attrs'] = [['dir', node.isolation.direction], ['data-bidilens-isolate', ''], ['data-bidilens-kind', node.isolation.kind]];
        const open = copyToken(baseline, { type: 'bidilens_isolate_open', tag: 'bdi', nesting: 1, attrs, content: '', children: null, hidden: false, block: false });
        const close = copyToken(open, { type: 'bidilens_isolate_close', nesting: -1, attrs: null });
        return [open, ...materialize(node.children!), close];
      }
      const original = node.value!;
      const open = node.text === undefined || node.text === original.open.content ? original.open : copyToken(original.open, { content: node.text });
      return [open, ...(node.children ? materialize(node.children) : []), ...(original.close ? [original.close] : [])];
    });
    const projected = isolateForest(root.children!, direction, { intervention: options.intervention, technicalIdentifiers: options.technicalIdentifiers });
    return originalInline.call(this, materialize(projected), renderOptions, env);
  };

  for (const ruleName of ['code_inline', 'code_block', 'fence']) {
    const originalCodeRule = md.renderer.rules[ruleName];
    if (!originalCodeRule) continue;
    md.renderer.rules[ruleName] = (tokens, index, renderOptions, env, self) => {
      if (tokenDirection(tokens[index]) || (!renderFrame?.direction && !tokensNeedIntervention(tokens))) {
        return originalCodeRule(tokens, index, renderOptions, env, self);
      }
      annotate(tokens[index], 'dir', 'ltr');
      annotate(tokens[index], 'data-bidilens-code', '');
      addClass(tokens[index], codeClassName);
      return originalCodeRule(tokens, index, renderOptions, env, self);
    };
  }
}

/** Exact batch document used as the rich stream's final equivalence oracle. */
export function analyzeBidiMarkdown(
  markdownIt: MarkdownItCompatible,
  source: string,
  options: BidiMarkdownStreamOptions = {}
): BidiMarkdownDocument {
  markdownItBidi(markdownIt, options);
  return analyzeConfiguredBidiMarkdown(internalMarkdownIt(markdownIt), source, options);
}

/**
 * Incremental Markdown session with fast per-push direction state and
 * checkpointed rich AST/HTML/security updates. `finish()` exactly reconciles
 * through the same batch pipeline as `analyzeBidiMarkdown()`.
 */
export function createBidiMarkdownStream(
  markdownIt: MarkdownItCompatible,
  options: BidiMarkdownStreamOptions = {}
): BidiMarkdownStreamSession {
  markdownItBidi(markdownIt, options);
  return new BidiMarkdownStream(internalMarkdownIt(markdownIt), options);
}
