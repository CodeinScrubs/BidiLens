export type Direction = 'ltr' | 'rtl' | 'neutral';
export type ResolvedDirection = Exclude<Direction, 'neutral'>;
/**
 * `content-majority` is the default because a block's base direction belongs
 * to its natural-language prose, not necessarily to its first token. In a block
 * with both scripts, RTL grammar words decide before letter counts; `majority`
 * counts letters only. The
 * `semantic-dominant` spelling is retained as an explicit alias for callers
 * that prefer the terminology used in the specification.
 */
export type DetectionStrategy =
  | 'content-majority'
  | 'semantic-dominant'
  | 'first-strong'
  | 'strict-uax9'
  | 'majority'
  | 'inherit'
  | 'ltr'
  | 'rtl';

export interface DetectionOptions {
  strategy?: DetectionStrategy;
  /** Direction for text without enough letters. Default: `neutral`. */
  fallback?: Direction;
  inheritedDirection?: ResolvedDirection;
  minimumStrongCharacters?: number;
  majorityThreshold?: number;
  /** Exclude inline technical tokens from natural-language evidence. Isolation is not affected. */
  excludeTechnicalTokens?: boolean;
  /**
   * Additional single-token product or identifier names to exclude from
   * natural-language evidence, matched case-insensitively.
   */
  technicalIdentifiers?: readonly string[];
}

export interface StrongCharacterCounts {
  ltr: number;
  rtl: number;
  total: number;
}

export interface ParagraphAnalysis {
  text: string;
  start: number;
  end: number;
  direction: Direction;
  /** First strong character after the configured technical-token policy. */
  firstStrong: Direction;
  confidence: number;
  counts: StrongCharacterCounts;
}

export interface TextAnalysis {
  text: string;
  direction: Direction;
  /** First strong character after the configured technical-token policy. */
  firstStrong: Direction;
  /** Literal first Unicode bidi-strong character before technical-token exclusion. */
  rawFirstStrong: Direction;
  confidence: number;
  counts: StrongCharacterCounts;
  /** Strong natural-language counts before technical-token exclusion. */
  rawCounts: StrongCharacterCounts;
  paragraphs: ParagraphAnalysis[];
  mixed: boolean;
}

export interface DirectionalRun {
  text: string;
  direction: Direction;
  start: number;
  end: number;
}

export type InlineIsolationKind =
  | 'code'
  | 'url'
  | 'email'
  | 'path'
  | 'version'
  | 'hash'
  | 'identifier'
  | 'number'
  | 'command'
  | 'math'
  | 'html'
  | 'opposite-direction-run';

export interface InlineIsolation {
  text: string;
  direction: ResolvedDirection;
  /** Legacy half-open UTF-16 offsets retained for ergonomic JS consumers. */
  start: number;
  end: number;
  /** Language-neutral dual offsets for cross-platform implementations. */
  sourceRange: BidiSourceRange;
  kind: InlineIsolationKind;
}

/** An isolate with the isolates inside it. */
export interface NestedIsolation extends InlineIsolation {
  /** Isolates of values such as `10-20`. Their offsets count from this isolate's own text. */
  children: NestedIsolation[];
}

export type StreamStrategy = 'content-majority' | 'semantic-dominant' | 'first-strong' | 'majority' | 'sticky-majority';

export interface BidiStreamOptions {
  strategy?: StreamStrategy;
  /** Direction for text without enough letters. Default: `ltr`; batch functions default to `neutral`. */
  fallback?: Direction;
  /**
   * Paragraph separator used when `finish()` reconciles the complete source.
   * The default Unicode paragraph separators (CR, LF, CRLF, NEL,
   * U+001C..U+001E, and U+2029) are recognized incrementally. An arbitrary
   * custom RegExp is intentionally finalized only at end-of-stream because
   * lookarounds, anchors, and extendable matches can depend on future chunks.
   */
  /** A custom separator reconciled over the complete source at `finish()`. */
  paragraphSeparator?: RegExp;
  /**
   * Incremental line-boundary policy; `markdown` preserves soft line breaks
   * and takes precedence when `paragraphSeparator` is also supplied.
   */
  paragraphBoundary?: 'line' | 'markdown';
  /** Minimum strong-character evidence before direction can differ from the fallback. */
  minimumStrongCharacters?: number;
  majorityThreshold?: number;
  /** Include technical-token characters as direction evidence when set to `false`. */
  excludeTechnicalTokens?: boolean;
  /** Evidence required before the default live direction is adopted. */
  lockAfterStrongCharacters?: number;
  /** Minimum winning character margin required before adopting a direction. */
  lockMargin?: number;
  /** Additional technical identifiers, using the same rules as batch detection. */
  technicalIdentifiers?: readonly string[];
}

export interface StreamParagraph {
  text: string;
  direction: Direction;
  completed: boolean;
  index: number;
}

export interface BidiStreamSnapshot {
  text: string;
  direction: Direction;
  changed: boolean;
  locked: boolean;
  finished: boolean;
  paragraphs: StreamParagraph[];
  currentParagraph: StreamParagraph;
}

export type BidiControlRisk = 'low' | 'medium' | 'high';
export type BidiControlCategory = 'mark' | 'embedding' | 'override' | 'isolate' | 'pop' | 'deprecated';
/** Semantic groups used by the sanitizer; opener/closer families stay atomic. */
export type BidiControlSanitizationGroup = 'mark' | 'embedding-override' | 'isolate' | 'deprecated';

export interface BidiControlFinding {
  character: string;
  codePoint: string;
  name: string;
  index: number;
  end: number;
  codePointIndex: number;
  risk: BidiControlRisk;
  category: BidiControlCategory;
}

export type BidiSecurityMode = 'off' | 'audit' | 'warn' | 'strict';
export type BidiSecuritySeverity = 'info' | 'warning' | 'high';

export interface BidiSourceRange {
  /** Half-open UTF-16 offsets, matching JavaScript String indices. */
  utf16: { start: number; end: number };
  /** Half-open Unicode code-point offsets. */
  codePoint: { start: number; end: number };
}

export interface BidiSecurityFinding {
  code: string;
  severity: BidiSecuritySeverity;
  message: string;
  sourceRange: BidiSourceRange;
  remediation: string;
  control?: BidiControlFinding;
}

export interface BidiSecurityReport {
  mode: BidiSecurityMode;
  safe: boolean;
  shouldBlock: boolean;
  controls: BidiControlFinding[];
  findings: BidiSecurityFinding[];
}

export interface DirectionEvidence {
  text: string;
  direction: ResolvedDirection;
  excluded: boolean;
  reason: 'natural-language' | 'technical-token';
  sourceRange: BidiSourceRange;
  technicalKind?: Exclude<InlineIsolationKind, 'opposite-direction-run'>;
}

export interface BlockAnalysis extends TextAnalysis {
  policy: DetectionStrategy;
  evidence: DirectionEvidence[];
  isolations: InlineIsolation[];
  warnings: BidiSecurityFinding[];
}
