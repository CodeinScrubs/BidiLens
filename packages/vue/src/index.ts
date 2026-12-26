import { computed, defineComponent, h, shallowRef, watch, type PropType, type Ref } from 'vue';
import {
  analyzeText,
  createBidiStream,
  needsBidiIntervention,
  planNestedIsolation,
  type BidiInterventionMode,
  type BidiStreamOptions,
  type BidiStreamSnapshot,
  type DetectionOptions,
  type Direction,
  type NestedIsolation
} from '@bidilens/core';

type TextSource = Ref<string> | (() => string) | string;

function readSource(source: TextSource): string {
  return typeof source === 'string' ? source : typeof source === 'function' ? source() : source.value;
}

export function useBidiDirection(source: TextSource, options: DetectionOptions = {}) {
  return computed(() => analyzeText(readSource(source), options).direction);
}

export interface VueBidiStream {
  snapshot: Readonly<Ref<BidiStreamSnapshot>>;
  reset: () => BidiStreamSnapshot;
  finish: () => BidiStreamSnapshot;
}

export function useBidiStream(source: TextSource, options: BidiStreamOptions = {}): VueBidiStream {
  const stream = createBidiStream(options);
  let previous = '';
  const snapshot = shallowRef(stream.snapshot());
  watch(
    () => readSource(source),
    (text) => {
      // Text that changes after finish() starts a new answer.
      if (text.startsWith(previous) && !snapshot.value.finished) snapshot.value = stream.push(text.slice(previous.length));
      else {
        snapshot.value = stream.reset(text);
      }
      previous = text;
    },
    { immediate: true, flush: 'sync' }
  );
  return {
    snapshot,
    reset: () => {
      previous = '';
      snapshot.value = stream.reset();
      return snapshot.value;
    },
    finish: () => {
      snapshot.value = stream.finish();
      return snapshot.value;
    }
  };
}

function renderIsolations(text: string, isolations: readonly NestedIsolation[]): ReturnType<typeof h>[] {
  const children: ReturnType<typeof h>[] = [];
  let cursor = 0;
  for (const isolation of isolations) {
    if (cursor < isolation.start) children.push(h('span', text.slice(cursor, isolation.start)));
    const isCode = isolation.kind === 'code';
    children.push(h(isCode ? 'code' : 'bdi', {
      dir: isolation.direction,
      'data-bidilens-isolate': '',
      'data-bidilens-kind': isolation.kind,
      ...(isCode ? { 'data-bidilens-code': '' } : {})
    }, isolation.children.length ? renderIsolations(isolation.text, isolation.children) : isolation.text));
    cursor = isolation.end;
  }
  if (cursor < text.length) children.push(h('span', text.slice(cursor)));
  return children;
}

export const BidiMessage = defineComponent({
  name: 'BidiMessage',
  props: {
    text: { type: String, required: true },
    as: { type: String, default: 'p' },
    className: { type: String, default: undefined },
    fallback: { type: String as PropType<'ltr' | 'rtl' | 'neutral'>, default: undefined },
    strategy: { type: String as PropType<DetectionOptions['strategy']>, default: undefined },
    inheritedDirection: { type: String as PropType<'ltr' | 'rtl'>, default: undefined },
    excludeTechnicalTokens: { type: Boolean, default: undefined },
    minimumStrongCharacters: { type: Number, default: undefined },
    majorityThreshold: { type: Number, default: undefined },
    technicalIdentifiers: { type: Array as PropType<readonly string[]>, default: undefined },
    intervention: { type: String as PropType<BidiInterventionMode>, default: 'auto' },
    textAlign: {
      type: String as PropType<'start' | 'end' | 'left' | 'right' | 'center' | 'justify'>,
      default: undefined
    }
  },
  setup(props) {
    return () => {
      const detectionOptions: DetectionOptions = {};
      if (props.fallback !== undefined) detectionOptions.fallback = props.fallback;
      if (props.strategy !== undefined) detectionOptions.strategy = props.strategy;
      if (props.inheritedDirection !== undefined) detectionOptions.inheritedDirection = props.inheritedDirection;
      if (props.excludeTechnicalTokens !== undefined) detectionOptions.excludeTechnicalTokens = props.excludeTechnicalTokens;
      if (props.minimumStrongCharacters !== undefined) detectionOptions.minimumStrongCharacters = props.minimumStrongCharacters;
      if (props.majorityThreshold !== undefined) detectionOptions.majorityThreshold = props.majorityThreshold;
      if (props.technicalIdentifiers !== undefined) {
        detectionOptions.technicalIdentifiers = props.technicalIdentifiers;
      }
      const analysis = analyzeText(props.text, detectionOptions);
      const direction: Direction = analysis.direction === 'neutral'
        ? (props.inheritedDirection ?? 'ltr')
        : analysis.direction;
      const intervene = direction === 'rtl' || needsBidiIntervention(props.text, {
        intervention: props.intervention,
        inheritedDirection: props.inheritedDirection
      });
      const alignment = props.textAlign === undefined ? {} : { style: { textAlign: props.textAlign } };
      if (!intervene) return h(props.as, { ...(props.className ? { class: props.className } : {}), ...alignment }, props.text);
      const children = renderIsolations(props.text, planNestedIsolation(props.text, direction, {
        intervention: props.intervention,
        technicalIdentifiers: props.technicalIdentifiers
      }));
      return h(props.as, {
        dir: direction,
        class: props.className ?? 'bidilens-block',
        'data-bidilens-block': '',
        ...alignment
      }, children);
    };
  }
});

export const BidiIsolate = defineComponent({
  name: 'BidiIsolate',
  props: { direction: { type: String as PropType<'ltr' | 'rtl' | 'auto'>, default: 'auto' } },
  setup(props, { slots }) {
    return () => h('bdi', { dir: props.direction }, slots.default?.());
  }
});
