import {
  createBidiStream,
  detectDirection,
  needsBidiIntervention,
  planNestedIsolation,
  type BidiInterventionMode,
  type BidiStreamOptions,
  type BidiStreamSnapshot,
  type DetectionOptions,
  type Direction,
  type NestedIsolation
} from '@bidilens/core';
import {
  Fragment,
  createElement,
  forwardRef,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ElementType,
  type HTMLAttributes,
  type PropsWithChildren,
  type ReactNode
} from 'react';

const useIsomorphicLayoutEffect = typeof globalThis.window === 'undefined' ? useEffect : useLayoutEffect;
const carriageReturnHtml = { __html: '&#13;' } as const;
const carriageReturnStyle = { display: 'contents' } as const;

function renderSourceText(text: string, preserveCarriageReturns: boolean): ReactNode {
  if (!preserveCarriageReturns || !text.includes('\r')) return text;
  const fragments = text.split('\r');
  const children: ReactNode[] = [];
  fragments.forEach((fragment, index) => {
    if (index !== 0) {
      // HTML input preprocessing turns literal CR into LF before React runs.
      // Serialize only this compile-time constant on the server. The browser
      // hydrates the identical span + text node as ordinary React children,
      // so it never needs an HTML sink or a Trusted Types policy.
      const content = typeof globalThis.document === 'undefined'
        ? { dangerouslySetInnerHTML: carriageReturnHtml }
        : { children: '\r' };
      children.push(createElement('span', {
        key: index,
        style: carriageReturnStyle,
        'data-bidilens-cr': '',
        ...content
      }));
    }
    if (fragment) children.push(fragment);
  });
  return children;
}

export interface UseBidiDirectionOptions extends DetectionOptions {
  fallback?: Direction;
}

export function useBidiDirection(text: string, options: UseBidiDirectionOptions = {}): Direction {
  const {
    strategy,
    fallback,
    inheritedDirection,
    excludeTechnicalTokens,
    minimumStrongCharacters,
    majorityThreshold,
    technicalIdentifiers
  } = options;
  return useMemo(() => {
    const detection: DetectionOptions = {};
    if (strategy !== undefined) detection.strategy = strategy;
    if (fallback !== undefined) detection.fallback = fallback;
    if (inheritedDirection !== undefined) detection.inheritedDirection = inheritedDirection;
    if (excludeTechnicalTokens !== undefined) detection.excludeTechnicalTokens = excludeTechnicalTokens;
    if (minimumStrongCharacters !== undefined) detection.minimumStrongCharacters = minimumStrongCharacters;
    if (majorityThreshold !== undefined) detection.majorityThreshold = majorityThreshold;
    if (technicalIdentifiers !== undefined) detection.technicalIdentifiers = technicalIdentifiers;
    return detectDirection(text, detection);
  }, [
    text,
    strategy,
    fallback,
    inheritedDirection,
    excludeTechnicalTokens,
    minimumStrongCharacters,
    majorityThreshold,
    technicalIdentifiers
  ]);
}

function renderIsolatedText(
  text: string,
  direction: Exclude<Direction, 'neutral'>,
  intervention: BidiInterventionMode,
  technicalIdentifiers: readonly string[] | undefined,
  preserveCarriageReturns: boolean
): ReactNode {
  return renderIsolations(text, planNestedIsolation(text, direction, { intervention, technicalIdentifiers }), preserveCarriageReturns);
}

function renderIsolations(text: string, isolations: readonly NestedIsolation[], preserveCarriageReturns: boolean): ReactNode {
  if (!isolations.length) return renderSourceText(text, preserveCarriageReturns);
  const children: ReactNode[] = [];
  let cursor = 0;
  isolations.forEach((isolation, index) => {
    if (cursor < isolation.start) children.push(renderSourceText(text.slice(cursor, isolation.start), preserveCarriageReturns));
    const tag = isolation.kind === 'code' ? 'code' : 'bdi';
    children.push(createElement(tag, {
      key: `${isolation.start}-${isolation.end}-${index}`,
      dir: isolation.direction,
      'data-bidilens-isolate': '',
      'data-bidilens-kind': isolation.kind,
      ...(isolation.kind === 'code' ? { 'data-bidilens-code': '' } : {})
    }, renderIsolations(isolation.text, isolation.children, preserveCarriageReturns)));
    cursor = isolation.end;
  });
  if (cursor < text.length) children.push(renderSourceText(text.slice(cursor), preserveCarriageReturns));
  return children;
}

export interface BidiTextProps extends HTMLAttributes<HTMLElement>, UseBidiDirectionOptions {
  as?: ElementType;
  text?: string;
  forceDirection?: Direction;
  isolate?: boolean;
  /** `auto` leaves ordinary LTR content observably untouched. */
  intervention?: BidiInterventionMode;
  /** Opt in to retaining CR in server-rendered plain text, even before hydration. */
  preserveCarriageReturns?: boolean;
}

export const BidiText = forwardRef<HTMLElement, PropsWithChildren<BidiTextProps>>(function BidiText(
  {
    as = 'span',
    text,
    children,
    forceDirection,
    isolate = false,
    strategy,
    fallback,
    inheritedDirection,
    excludeTechnicalTokens,
    minimumStrongCharacters,
    majorityThreshold,
    technicalIdentifiers,
    intervention = 'auto',
    preserveCarriageReturns = false,
    style,
    ...rest
  },
  ref
) {
  // String children are what the reader sees. `text` describes richer children.
  const content = typeof children === 'string' ? children : text ?? '';
  const detectionOptions: UseBidiDirectionOptions = {};
  if (fallback !== undefined) detectionOptions.fallback = fallback;
  if (strategy !== undefined) detectionOptions.strategy = strategy;
  if (minimumStrongCharacters !== undefined) detectionOptions.minimumStrongCharacters = minimumStrongCharacters;
  if (majorityThreshold !== undefined) detectionOptions.majorityThreshold = majorityThreshold;
  if (inheritedDirection !== undefined) detectionOptions.inheritedDirection = inheritedDirection;
  if (excludeTechnicalTokens !== undefined) detectionOptions.excludeTechnicalTokens = excludeTechnicalTokens;
  if (technicalIdentifiers !== undefined) detectionOptions.technicalIdentifiers = technicalIdentifiers;
  const detected = useBidiDirection(content, detectionOptions);
  const direction = forceDirection ?? detected;
  const intervene = forceDirection !== undefined
    || isolate
    || direction === 'rtl'
    || needsBidiIntervention(content, { intervention, inheritedDirection });
  const contentToRender = children ?? text;
  const renderedContent = typeof contentToRender === 'string'
    ? intervene && direction !== 'neutral'
      ? renderIsolatedText(contentToRender, direction, intervention, technicalIdentifiers, preserveCarriageReturns)
      : renderSourceText(contentToRender, preserveCarriageReturns)
    : contentToRender;
  const mergedStyle: CSSProperties | undefined = intervene
    ? {
        ...(isolate ? { unicodeBidi: 'isolate' as const } : {}),
        ...style
      }
    : style;

  const bidiProps = intervene ? {
    ...(direction !== 'neutral' ? { dir: direction } : {}),
    ...(!isolate ? { 'data-bidilens-block': '' } : {}),
    ...(isolate ? { 'data-bidilens-isolate': '' } : {})
  } : {};

  return createElement(as, {
    ...rest,
    ref,
    ...bidiProps,
    style: mergedStyle
  }, renderedContent);
});

export interface BidiMessageProps extends Omit<BidiTextProps, 'as' | 'isolate'> {
  as?: ElementType;
}

export const BidiMessage = forwardRef<HTMLElement, PropsWithChildren<BidiMessageProps>>(function BidiMessage(
  { as = 'article', ...props },
  ref
) {
  return <BidiText {...props} as={as} ref={ref} isolate={false} />;
});

export interface BidiIsolateProps extends Omit<HTMLAttributes<HTMLElement>, 'dir'> {
  children: ReactNode;
  direction?: Direction | 'auto';
  as?: ElementType;
}

export const BidiIsolate = forwardRef<HTMLElement, BidiIsolateProps>(function BidiIsolate(
  { children, direction = 'auto', as = 'bdi', style, ...rest },
  ref
) {
  return createElement(as, {
    ...rest,
    ref,
    dir: direction === 'neutral' ? 'auto' : direction,
    'data-bidilens-isolate': '',
    style: { unicodeBidi: 'isolate', ...style }
  }, children);
});

export interface BidiCodeProps extends HTMLAttributes<HTMLElement> {
  as?: ElementType;
}

export const BidiCode = forwardRef<HTMLElement, PropsWithChildren<BidiCodeProps>>(function BidiCode(
  { as = 'code', children, style, ...rest },
  ref
) {
  return createElement(as, {
    ...rest,
    ref,
    dir: 'ltr',
    'data-bidilens-code': '',
    style: { direction: 'ltr', textAlign: 'left', unicodeBidi: 'isolate', ...style }
  }, children);
});

export interface UseBidiStreamResult {
  snapshot: BidiStreamSnapshot;
  reset: () => void;
  finish: () => void;
}

function bidiStreamOptionsKey(options: BidiStreamOptions): string {
  // JSON has no NaN or infinity. As `null` they would pass for a missing option
  // and skip the validation that a new stream does.
  return JSON.stringify([
    options.strategy ?? null,
    options.fallback ?? null,
    String(options.minimumStrongCharacters),
    String(options.majorityThreshold),
    options.excludeTechnicalTokens ?? null,
    String(options.lockAfterStrongCharacters),
    String(options.lockMargin),
    options.technicalIdentifiers ?? null,
    options.paragraphBoundary ?? null,
    options.paragraphSeparator?.source ?? null,
    options.paragraphSeparator?.flags ?? null
  ]);
}

export function useBidiStream(
  text: string,
  options: BidiStreamOptions = {},
  completed = false
): UseBidiStreamResult {
  const { snapshot, reset, finish } = useStreamLayout(text, options, completed);
  return { snapshot, reset, finish };
}

function streamLayout(stream: ReturnType<typeof createBidiStream>, snapshot: BidiStreamSnapshot) {
  return { snapshot, paragraphStarts: stream.getParagraphSourceStarts() };
}

function useStreamLayout(text: string, options: BidiStreamOptions = {}, completed = false) {
  const optionsKey = bidiStreamOptionsKey(options);
  const stateRef = useRef<{
    stream: ReturnType<typeof createBidiStream>;
    previousText: string;
    optionsKey: string;
    snapshot: BidiStreamSnapshot;
    completed: boolean;
  } | null>(null);
  if (stateRef.current === null) {
    const stream = createBidiStream(options);
    let initial = text ? stream.push(text) : stream.snapshot();
    if (completed) initial = stream.finish();
    stateRef.current = {
      stream,
      previousText: text,
      optionsKey,
      snapshot: initial,
      completed
    };
  }
  const [layout, setLayout] = useState(() => {
    const state = stateRef.current!;
    return streamLayout(state.stream, state.snapshot);
  });

  useIsomorphicLayoutEffect(() => {
    const state = stateRef.current!;
    if (state.optionsKey !== optionsKey || (state.completed && (text !== state.previousText || !completed))) {
      const stream = createBidiStream(options);
      let next = text ? stream.push(text) : stream.snapshot();
      if (completed) next = stream.finish();
      stateRef.current = { stream, previousText: text, optionsKey, snapshot: next, completed };
      setLayout(streamLayout(stream, next));
      return;
    }
    const previous = state.previousText;
    let next = state.snapshot;
    if (text !== previous) {
      if (text.startsWith(previous)) {
        const chunk = text.slice(previous.length);
        next = state.stream.push(chunk);
      } else {
        next = state.stream.reset(text);
      }
      state.previousText = text;
    }
    if (completed && !state.completed) next = state.stream.finish();
    state.completed = completed;
    if (next !== state.snapshot) {
      state.snapshot = next;
      setLayout(streamLayout(state.stream, next));
    }
  }, [text, optionsKey, completed]);

  return {
    ...layout,
    reset: () => {
      const state = stateRef.current!;
      state.previousText = '';
      state.completed = false;
      state.snapshot = state.stream.reset();
      setLayout(streamLayout(state.stream, state.snapshot));
    },
    finish: () => {
      const state = stateRef.current!;
      if (state.snapshot.finished) return;
      state.completed = true;
      state.snapshot = state.stream.finish();
      setLayout(streamLayout(state.stream, state.snapshot));
    }
  };
}

export interface StreamingBidiMessageProps extends Omit<BidiMessageProps, 'text' | 'forceDirection'> {
  text: string;
  /** Options for the live stream. They win over the props of the same name. */
  streamOptions?: BidiStreamOptions;
  completed?: boolean;
}

/** The stream takes the same policy props as `BidiMessage`. */
function resolveStreamOptions(props: Omit<StreamingBidiMessageProps, 'text'>): BidiStreamOptions {
  const { strategy, minimumStrongCharacters, majorityThreshold, excludeTechnicalTokens, technicalIdentifiers } = props;
  const fallback = props.fallback ?? props.inheritedDirection;
  const options: BidiStreamOptions = {};
  if (strategy === 'strict-uax9') options.strategy = 'first-strong';
  else if (strategy !== undefined && strategy !== 'ltr' && strategy !== 'rtl' && strategy !== 'inherit') options.strategy = strategy;
  if (fallback !== undefined) options.fallback = fallback;
  if (minimumStrongCharacters !== undefined) options.minimumStrongCharacters = minimumStrongCharacters;
  if (majorityThreshold !== undefined) options.majorityThreshold = majorityThreshold;
  if (excludeTechnicalTokens !== undefined) options.excludeTechnicalTokens = excludeTechnicalTokens;
  if (technicalIdentifiers !== undefined) options.technicalIdentifiers = technicalIdentifiers;
  return { ...options, ...props.streamOptions };
}

export const StreamingBidiMessage = forwardRef<HTMLElement, StreamingBidiMessageProps>(function StreamingBidiMessage(
  { text: sourceText, streamOptions, completed = false, children, preserveCarriageReturns = false, ...hostProps },
  ref
) {
  const text = typeof children === 'string' ? children : sourceText;
  const options = resolveStreamOptions({ ...hostProps, ...(streamOptions ? { streamOptions } : {}) });
  const props = options.technicalIdentifiers === undefined
    ? hostProps : { ...hostProps, technicalIdentifiers: options.technicalIdentifiers };
  const { snapshot, paragraphStarts } = useStreamLayout(text, options, completed);
  const paragraphDirections = new Set(snapshot.paragraphs
    .filter((paragraph) => paragraph.text.length > 0)
    .map((paragraph) => paragraph.direction));
  const isFixed = streamOptions?.strategy === undefined
    && (props.strategy === 'ltr' || props.strategy === 'rtl' || props.strategy === 'inherit');
  const canRenderParagraphs = !isFixed && (children === undefined || children === snapshot.text);
  if (canRenderParagraphs && snapshot.paragraphs.length > 1 && paragraphDirections.size > 1) {
    const {
      as = 'article',
      strategy,
      fallback,
      inheritedDirection,
      excludeTechnicalTokens,
      minimumStrongCharacters,
      majorityThreshold,
      technicalIdentifiers,
      intervention,
      ...outerProps
    } = props;
    const childOptions: UseBidiDirectionOptions & { intervention?: BidiInterventionMode } = {};
    if (strategy !== undefined) childOptions.strategy = strategy;
    if (fallback !== undefined) childOptions.fallback = fallback;
    if (inheritedDirection !== undefined) childOptions.inheritedDirection = inheritedDirection;
    if (excludeTechnicalTokens !== undefined) childOptions.excludeTechnicalTokens = excludeTechnicalTokens;
    if (minimumStrongCharacters !== undefined) childOptions.minimumStrongCharacters = minimumStrongCharacters;
    if (majorityThreshold !== undefined) childOptions.majorityThreshold = majorityThreshold;
    if (technicalIdentifiers !== undefined) childOptions.technicalIdentifiers = technicalIdentifiers;
    if (intervention !== undefined) childOptions.intervention = intervention;
    const blocks = snapshot.paragraphs.map((paragraph) => (
      <Fragment key={paragraph.index}>
        <BidiMessage
          {...childOptions}
          as="span"
          forceDirection={paragraph.direction}
          style={{ display: 'block', whiteSpace: 'pre-wrap' }}
          text={paragraph.text}
          preserveCarriageReturns={preserveCarriageReturns}
        />
        {renderSourceText(snapshot.text.slice(
          paragraphStarts[paragraph.index]! + paragraph.text.length,
          paragraphStarts[paragraph.index + 1]
        ), preserveCarriageReturns)}
      </Fragment>
    ));
    return createElement(as, { ...outerProps, ref },
      renderSourceText(snapshot.text.slice(0, paragraphStarts[0]), preserveCarriageReturns), blocks);
  }
  // The paragraph after a final line break is empty and has no direction of its own.
  const direction = paragraphDirections.size === 1 ? [...paragraphDirections][0]! : snapshot.direction;
  const streamNeedsIntervention = direction === 'rtl'
    || needsBidiIntervention(text, {
      intervention: props.intervention,
      inheritedDirection: props.inheritedDirection
    });
  const streamDirectionProps = !isFixed && streamNeedsIntervention && direction !== 'neutral'
    ? { forceDirection: direction }
    : {};
  return (
    <BidiMessage
      {...props}
      {...streamDirectionProps}
      ref={ref}
      text={text}
      preserveCarriageReturns={preserveCarriageReturns}
    >
      {children ?? text}
    </BidiMessage>
  );
});
