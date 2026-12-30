import { DEFAULT_TECHNICAL_IDENTIFIERS, countStrongCharacters, detectDirection, isOpaqueRange, scanTechnicalTokens } from './detect.js';
import { classifyBidiStrongCharacter, classifyCharacter } from './classify.js';
import { ACRONYM_MAXIMUM_LENGTH, capitalsAreProse, newCapitalStyle, pushCapital } from './capitals.js';
import type { CapitalStyle } from './capitals.js';
import { boundedNumberOption, requireText } from './options.js';
import { isCommandArgument, isCommandProse } from './commands.js';
import { directionFromLetters } from './letters.js';
import { GrammarEvidence } from './grammar.js';
import {
  DEFAULT_PARAGRAPH_SEPARATOR_SOURCE,
  isDefaultParagraphBoundaryCharacter
} from './paragraph.js';
import type {
  BidiStreamOptions,
  BidiStreamSnapshot,
  DetectionOptions,
  Direction,
  StreamParagraph,
  StreamStrategy
} from './types.js';

const DEFAULT_SEPARATOR = new RegExp(DEFAULT_PARAGRAPH_SEPARATOR_SOURCE, 'g');
const COMMAND_STARTERS = new Set(['npm', 'pnpm', 'yarn', 'npx', 'git', 'pip', 'python', 'node', 'cargo', 'go', 'docker', 'kubectl']);
/** `CN IX` and `API 2`: the second word names the first, so neither is prose. */
const LABEL = /^[A-Z]{1,4}$/u;
const LABEL_NUMBER = /^(?:[IVXLCDM]{1,8}|\d{1,3})$/u;
const STRUCTURE_OPENER = /[`<$\\]/u;
const STRUCTURE_MODES = new Set(['backtick', 'html', 'dollar', 'double-dollar', 'paren']);

/** Sentence evidence before a token that may still prove to be technical. */
interface EvidenceMark { at: number; grammar: GrammarEvidence; capitals: CapitalStyle }
type OpaqueRange = { start: number; end: number; capitals?: boolean };

interface IdentifierTrieNode {
  terminal: boolean;
  children: Map<string, IdentifierTrieNode>;
}

function technicalIdentifierTrie(values: readonly string[]): IdentifierTrieNode | null {
  let root: IdentifierTrieNode | null = null;
  for (const identifier of values) {
    if (!/^[A-Za-z][A-Za-z0-9_.-]*$/u.test(identifier)) continue;
    root ??= { terminal: false, children: new Map() };
    let node = root;
    for (const character of identifier.toLowerCase()) {
      let child = node.children.get(character);
      if (!child) {
        child = { terminal: false, children: new Map() };
        node.children.set(character, child);
      }
      node = child;
    }
    node.terminal = true;
  }
  return root;
}

// The immutable built-in vocabulary is shared by every stream. Only explicit
// per-stream additions allocate an overlay trie.
const DEFAULT_TECHNICAL_TRIE = technicalIdentifierTrie(DEFAULT_TECHNICAL_IDENTIFIERS)!;

function normalizedSeparator(separator: RegExp): RegExp {
  const flags = separator.flags.replaceAll('y', '').includes('g')
    ? separator.flags.replaceAll('y', '')
    : `${separator.flags.replaceAll('y', '')}g`;
  return new RegExp(separator.source, flags);
}

export class BidiStream {
  readonly #strategy: StreamStrategy;
  readonly #fallback: Direction;
  readonly #separator: RegExp;
  readonly #usesDefaultSeparator: boolean;
  readonly #usesMarkdownSeparator: boolean;
  readonly #minimumStrongCharacters: number;
  readonly #threshold: number;
  readonly #excludeTechnicalTokens: boolean | undefined;
  readonly #lockAfter: number;
  readonly #lockMargin: number;
  readonly #technicalIdentifiers: readonly string[];
  readonly #customTechnicalTrie: IdentifierTrieNode | null;
  #text = '';
  #currentText = '';
  #completedParagraphs: StreamParagraph[] = [];
  #paragraphStarts = [0];
  #direction: Direction;
  #grammar = new GrammarEvidence();
  #capitals = newCapitalStyle();
  #tokenMark: EvidenceMark | null = null;
  #openerMark: EvidenceMark | null = null;
  #structureMark: EvidenceMark | null = null;
  #commandMark: EvidenceMark | null = null;
  /** Letters left out only as acronyms. They count once capitals are the prose style. */
  #acronymLtr = 0;
  #policyTokenAcronym = false;
  #policyTokenAcronymLtr = 0;
  /** The capital word just before this token, with what it contributed. */
  #label: { ltr: number; acronym: number } | null = null;
  #locked = false;
  #lastChanged = false;
  #finished = false;
  #pendingCarriageReturn = false;
  #pendingMarkdownSeparator = '';
  #markdownBoundaryOpen = false;
  #pendingHighSurrogate: string | null = null;
  #analysisDue = false;
  #nextAnalysisLength = 1;
  #strongCharacters = 0;
  #rawFirstStrong: Direction = 'neutral';
  #nextStrongAnalysisCount = 1;
  #adoptedDirection = false;
  #hadAdoptionEvidence = false;
  #policyToken = '';
  #policyTokenLtr = 0;
  #policyTokenRtl = 0;
  #policyTokenContributionLtr = 0;
  #policyTokenContributionRtl = 0;
  #policyTokenFirstStrong: Direction = 'neutral';
  #policyTokenLettersOnly = true;
  #policyTokenHasAsciiLetter = false;
  #policyTokenDefaultTrieNode: IdentifierTrieNode | null = DEFAULT_TECHNICAL_TRIE;
  #policyTokenCustomTrieNode: IdentifierTrieNode | null;
  #policyTokenAllUpper = true;
  #policyTokenUppercaseCount = 0;
  #policyTokenPreviousLower = false;
  #policyTokenCamelCase = false;
  #policyTokenIdentifierShape = true;
  #policyTokenIdentifierTechnical = false;
  #policyTokenIdentifierHasShapeMarker = false;
  #policyTokenTrailingSeparator = false;
  #policyTokenPendingDotSeparator = false;
  #policyTokenSegmentTechnical = false;
  #policyTokenLastWordTechnical = false;
  #policyTokenStableTechnical: 'url' | 'email' | 'path' | 'identifier' | 'mention' | null = null;
  #policyTokenStableLtr = 0;
  #policyTokenStableRtl = 0;
  #policyTokenStableFirstStrong: Direction = 'neutral';
  #policyTokenStablePathIsOpenEnded = false;
  #policyLtr = 0;
  #policyRtl = 0;
  #policyCorrectionLtr = 0;
  #policyCorrectionRtl = 0;
  #policyFirstStrong: Direction = 'neutral';
  #policyMode: 'plain' | 'backtick' | 'after-backtick' | 'html' | 'dollar' | 'double-dollar' | 'paren' | 'slash' | 'command' = 'plain';
  #policyStructureLtr = 0;
  #policyStructureRtl = 0;
  #policyStructureFirstStrong: Direction = 'neutral';
  #policyHtmlStage = 0;
  #policyHtmlValid = false;
  #policyDollarHasContent = false;
  #policyDollarEnvironment: 'none' | 'brace-open' | 'unbraced' | 'braced' = 'none';
  #policySingleDollarOpen = false;
  #policyDollarOverlapEnvironment = false;
  #policyDollarMathAllowed = true;
  #policyNestedEnvironment: 'none' | 'start' | 'brace-open' | 'unbraced' | 'braced' = 'none';
  #policyPreviousCharacter = '';
  #policyEscapeNext = false;
  #policyCharacterEscaped = false;
  #policyDollarRollback: {
    ltr: number; rtl: number; correctionLtr: number; correctionRtl: number;
    firstStrong: Direction; direction: Direction; adopted: boolean; hadEvidence: boolean; evidence: EvidenceMark;
    doubleDollar: boolean; structureLtr: number; structureRtl: number; structureFirstStrong: Direction;
  } | null = null;
  #policyClosingRun = 0;
  #policyBacktickOpeningRun = 0;
  #policyBacktickContentStarted = false;
  #policyBacktickEvidenceDiscarded = false;
  #policyBacktickRemainder = 0;
  #policyDormantBacktickDelimiter = 0;
  #policyDormantBacktickClosingRun = 0;
  #policyDormantBacktickEffectiveLtr = 0;
  #policyDormantBacktickEffectiveRtl = 0;
  #policyDormantBacktickFirstStrong: Direction = 'neutral';
  #policyDormantBacktickHadAdoptionEvidence = false;
  #policyDormantBacktickAdoptedDirection = false;
  #policyDormantBacktickDirection: Direction = 'ltr';
  #policyBacktickAmbiguousDelimiter = 0;
  #policyPreviousWasSlash = false;
  #policyMathCloser: ')' | ']' = ')';
  #policyCommandQuote: "'" | '"' | null = null;
  #quotedCommandDefaultTrieNode: IdentifierTrieNode | null = DEFAULT_TECHNICAL_TRIE;
  #quotedCommandCustomTrieNode: IdentifierTrieNode | null;
  #quotedCommandWordAllUpper = true;
  #quotedCommandUppercaseCount = 0;
  #quotedCommandPreviousLower = false;
  #quotedCommandWordLtr = 0;
  #quotedCommandPendingShapeSeparator = false;
  #quotedCommandStableTechnicalWord = false;
  #quotedCommandWasExactTechnicalWord = false;
  #quotedCommandPendingPathSeparator = false;
  #quotedCommandUrl = false;
  #quotedCommandWordText = '';
  #quotedCommandNestedStarter = false;
  #quotedCommandNestedCommand = false;
  #quotedCommandNestedArgumentPrefix = '';
  #quotedCommandNestedArgumentUrl = false;
  #quotedCommandNestedArgumentHasSyntax = false;
  #policyCommandInUnquotedArgument = false;
  #policyCommandAfterQuotedArgument = false;
  #policyCommandArgumentIsFlag = false;
  #policyCommandArgumentHasTechnicalSyntax = false;
  #policyCommandArgumentPrefix = '';
  #policyCommandProseLetters = 0;
  #policyCommandPreviousWasBackslash = false;
  #policyCommandTechnical = false;
  #policyCommandStarterLtr = 0;
  #policyCommandStarterRtl = 0;
  #policyCommandExecutable = '';
  #policyCommandPendingArgument = false;
  #policyCommandPreventLock = false;
  #policyCommandPriorFirstStrong: Direction = 'neutral';
  #requiresExactLiveAnalysis = false;
  #exactLiveAnalysisDue = false;
  #policyTechnicalContinuation: 'command-url' | null = null;
  #policyTechnicalContinuationLastCharacter = '';
  #policyTechnicalContinuationWord = '';

  constructor(options: BidiStreamOptions = {}) {
    this.#strategy = options.strategy ?? 'content-majority';
    this.#fallback = options.fallback ?? 'ltr';
    this.#separator = options.paragraphSeparator ?? DEFAULT_SEPARATOR;
    this.#usesMarkdownSeparator = options.paragraphBoundary === 'markdown';
    this.#usesDefaultSeparator = options.paragraphSeparator === undefined
      && !this.#usesMarkdownSeparator;
    this.#minimumStrongCharacters = boundedNumberOption(
      'minimumStrongCharacters',
      options.minimumStrongCharacters,
      1,
      1,
      Number.POSITIVE_INFINITY
    );
    this.#threshold = boundedNumberOption(
      'majorityThreshold',
      options.majorityThreshold,
      0.5,
      0.5,
      1
    );
    this.#excludeTechnicalTokens = options.excludeTechnicalTokens;
    // A single short opposite-language word should remain provisional. Eight
    // strong characters and a margin of three let the default strategy adopt
    // a direction while keeping it revisable as more model output arrives.
    this.#lockAfter = boundedNumberOption(
      'lockAfterStrongCharacters',
      options.lockAfterStrongCharacters,
      8,
      1,
      Number.POSITIVE_INFINITY
    );
    this.#lockMargin = boundedNumberOption(
      'lockMargin',
      options.lockMargin,
      3,
      1,
      Number.POSITIVE_INFINITY
    );
    this.#technicalIdentifiers = Object.freeze([...(options.technicalIdentifiers ?? [])]);
    this.#customTechnicalTrie = technicalIdentifierTrie(this.#technicalIdentifiers);
    this.#policyTokenCustomTrieNode = this.#customTechnicalTrie;
    this.#quotedCommandCustomTrieNode = this.#customTechnicalTrie;
    this.#direction = this.#fallback;
  }

  push(chunk: string): BidiStreamSnapshot {
    if (this.#finished) throw new Error('Cannot push after finish().');
    if (chunk === undefined || chunk === null || chunk === '') return this.snapshot();
    requireText(chunk);
    const previous = this.#direction;
    this.#text += chunk;
    if (this.#usesDefaultSeparator) this.#consumeDefaultSeparators(chunk, false);
    else if (this.#usesMarkdownSeparator) this.#consumeMarkdownSeparators(chunk, false);
    else this.#appendCurrent(chunk);
    // A caller can observe the stream at every push boundary. Reconcile only
    // the still-open lexical run here so live classification has the exact
    // same punctuation, URL, path, package, and identifier semantics as the
    // batch policy without rescanning the full paragraph.
    const provisional = this.#reconcilePolicyToken();
    // Source-length checkpoints may have inspected a partial technical token
    // immediately before this push ended. Majority mode is intentionally
    // non-sticky, so let the incremental policy state settle the observable
    // snapshot after every boundary; exact reconciliation below still wins
    // for future-sensitive overlaps.
    if (this.#strategy === 'majority') this.#refreshPolicyDirection(provisional?.firstStrong);
    if (this.#policyBacktickAmbiguousDelimiter > 0
      && this.#policyMode === 'backtick'
      && !this.#policyBacktickContentStarted) {
      this.#exactLiveAnalysisDue = true;
      if (this.#policyBacktickOpeningRun >= this.#policyBacktickAmbiguousDelimiter) {
        this.#policyBacktickAmbiguousDelimiter = 0;
        this.#resetPolicyStructure();
        this.#policyMode = 'after-backtick';
        this.#policyBacktickRemainder = 0;
      }
    }
    if (this.#requiresExactLiveAnalysis || this.#exactLiveAnalysisDue) {
      this.#reconcileExactLiveDirection();
      this.#exactLiveAnalysisDue = false;
    }
    this.#lastChanged = previous !== this.#direction;
    return this.snapshot();
  }

  /** Clears the session and optionally analyzes replacement source in one step. */
  reset(initialText = ''): BidiStreamSnapshot {
    this.#text = '';
    this.#completedParagraphs = [];
    this.#paragraphStarts = [0];
    this.#lastChanged = false;
    this.#finished = false;
    this.#pendingCarriageReturn = false;
    this.#pendingMarkdownSeparator = '';
    this.#markdownBoundaryOpen = false;
    this.#resetParagraph();
    return initialText ? this.push(initialText) : this.snapshot();
  }

  /** Finalizes the open paragraph and reconciles it with batch analysis. */
  finish(): BidiStreamSnapshot {
    if (this.#finished) {
      this.#lastChanged = false;
      return this.snapshot();
    }
    const previous = this.#direction;
    if (this.#usesDefaultSeparator && this.#pendingCarriageReturn) this.#consumeDefaultSeparators('', true);
    if (this.#usesMarkdownSeparator) this.#consumeMarkdownSeparators('', true);
    else if (!this.#usesDefaultSeparator) this.#finalizeCustomSeparators();
    this.#flushPendingHighSurrogate();
    this.#direction = this.#detectCurrent();
    this.#locked = this.#direction !== 'neutral';
    this.#lastChanged = previous !== this.#direction;
    this.#finished = true;
    return this.snapshot();
  }

  /** UTF-16 source starts, in the same order as the current raw stream's paragraphs. */
  getParagraphSourceStarts(): number[] {
    return [...this.#paragraphStarts];
  }

  snapshot(): BidiStreamSnapshot {
    const currentParagraph: StreamParagraph = {
      text: this.#currentText,
      direction: this.#direction,
      completed: this.#finished,
      index: this.#completedParagraphs.length
    };
    // Completed paragraphs are only ever appended, so copying them can wait
    // until someone reads them. Most pushes in a long stream never do.
    const completed = this.#completedParagraphs;
    const count = completed.length;
    let paragraphs: StreamParagraph[] | undefined;
    return {
      text: this.#text,
      direction: this.#direction,
      changed: this.#lastChanged,
      locked: this.#locked,
      finished: this.#finished,
      get paragraphs() {
        return paragraphs ??= [...completed.slice(0, count).map((paragraph) => ({ ...paragraph })), currentParagraph];
      },
      set paragraphs(value) {
        paragraphs = value;
      },
      currentParagraph
    };
  }

  #appendCurrent(value: string): void {
    if (!value) return;
    for (let index = 0; index < value.length; index += 1) {
      const character = value[index]!;
      const codeUnit = value.charCodeAt(index);

      if (this.#pendingHighSurrogate !== null) {
        if (codeUnit >= 0xdc00 && codeUnit <= 0xdfff) {
          this.#currentText += character;
          const pair = `${this.#pendingHighSurrogate}${character}`;
          this.#pendingHighSurrogate = null;
          this.#processCharacter(pair);
          continue;
        }
        this.#flushPendingHighSurrogate();
      }

      this.#currentText += character;
      if (codeUnit >= 0xd800 && codeUnit <= 0xdbff) this.#pendingHighSurrogate = character;
      else this.#processCharacter(character);
    }
  }

  #flushPendingHighSurrogate(): void {
    if (this.#pendingHighSurrogate === null) return;
    const character = this.#pendingHighSurrogate;
    this.#pendingHighSurrogate = null;
    this.#processCharacter(character);
  }

  #processCharacter(character: string): void {
    if (this.#strategy === 'first-strong' && this.#excludeTechnicalTokens !== true) {
      const actual = classifyBidiStrongCharacter(character);
      if (actual !== 'neutral') {
        this.#strongCharacters += 1;
        if (this.#rawFirstStrong === 'neutral') this.#rawFirstStrong = actual;
      }
      if (!this.#locked && this.#strongCharacters >= this.#minimumStrongCharacters) {
        this.#direction = this.#rawFirstStrong;
        this.#locked = this.#direction !== 'neutral';
      }
      return;
    }
    if (this.#excludeTechnicalTokens === false) {
      const actual = classifyCharacter(character);
      if (actual !== 'neutral') {
        this.#strongCharacters += 1;
        if (actual === 'ltr') this.#policyLtr += 1;
        else this.#policyRtl += 1;
        if (this.#policyFirstStrong === 'neutral') this.#policyFirstStrong = actual;
      }
      this.#refreshPolicyDirection();
      return;
    }
    const grammarBefore = this.#settledRtl();
    this.#markEvidence(character);
    if (this.#label && !this.#policyToken && /[=:\u2192]/u.test(character)) {
      // `A = 5`: one capital before a sign is a name.
      this.#policyLtr -= this.#label.ltr;
      this.#label = null;
    }
    this.#feedEvidence(character, this.#policyCommandTechnical || this.#policyTechnicalContinuation !== null);
    this.#policyCharacterEscaped = this.#policyEscapeNext;
    this.#policyEscapeNext = character === '\\' && !this.#policyEscapeNext;
    if (this.#policyDollarRollback !== null) {
      const saved = this.#policyDollarRollback;
      this.#policyDollarRollback = null;
      if (/[0-9\u0660-\u0669\u06F0-\u06F9]/u.test(character)) {
        // A closing dollar cannot be followed by a decimal digit. Restore the
        // provisional prose and reconsider that dollar as the price opener.
        this.#policyLtr = saved.ltr;
        this.#policyRtl = saved.rtl;
        this.#policyCorrectionLtr = saved.correctionLtr;
        this.#policyCorrectionRtl = saved.correctionRtl;
        this.#policyFirstStrong = saved.firstStrong;
        this.#direction = saved.direction;
        this.#adoptedDirection = saved.adopted;
        this.#hadAdoptionEvidence = saved.hadEvidence;
        this.#replayEvidence(saved.evidence);
        this.#resetPolicyStructure();
        this.#policyMode = saved.doubleDollar ? 'double-dollar' : 'dollar';
        this.#policySingleDollarOpen = !saved.doubleDollar;
        if (saved.doubleDollar) {
          this.#policyStructureLtr = saved.structureLtr;
          this.#policyStructureRtl = saved.structureRtl;
          this.#policyStructureFirstStrong = saved.structureFirstStrong;
        }
      }
    }
    this.#processPolicyCharacter(character);
    if (this.#label && !this.#policyToken && !/\s/u.test(character)) this.#label = null;
    if (this.#openerMark && STRUCTURE_MODES.has(this.#policyMode)
      && this.#policyStructureLtr + this.#policyStructureRtl === 0 && /[`<$([]/u.test(character)) {
      this.#structureMark = this.#openerMark;
    }
    // A finished word can settle the sentence without changing the letter counts.
    // Settle an open token first, so chunk boundaries cannot affect the outcome.
    if (this.#settledRtl() !== grammarBefore && !this.#reconcilePolicyToken()) {
      this.#refreshPolicyDirection('neutral', false);
    }
    this.#policyPreviousCharacter = character;
    // Schedule by source position, not by push() boundaries. This guarantees
    // identical live decisions for one large chunk and any subdivision of it.
    const strongDirection = classifyBidiStrongCharacter(character);
    if (strongDirection !== 'neutral') {
      this.#strongCharacters += 1;
    }
    if (/\s/u.test(character) || strongDirection !== 'neutral') {
      this.#analysisDue = true;
    }
    this.#updateLiveDirection();
  }

  /** Remembers the evidence before a token or a possible formula, tag, or code span. */
  #markEvidence(character: string): void {
    const opens = STRUCTURE_OPENER.test(character);
    const starts = !/\s/u.test(character) && (this.#policyMode === 'plain' || this.#policyMode === 'command')
      && !this.#policyToken && (this.#policyMode === 'plain' || /\s/u.test(this.#policyPreviousCharacter));
    if (!opens && !starts) return;
    const mark = this.#currentEvidence(this.#currentText.length - character.length);
    if (opens) this.#openerMark = mark;
    if (starts) this.#tokenMark = mark;
  }

  #currentEvidence(at = this.#currentText.length): EvidenceMark {
    return { at, grammar: this.#grammar.clone(), capitals: { ...this.#capitals } };
  }

  #feedEvidence(character: string, opaque: boolean, countCapitals = !opaque): void {
    this.#grammar.push(character, opaque);
    if (countCapitals) pushCapital(this.#capitals, character);
  }

  /** Reads the text since `mark` again, now that its technical ranges are known. */
  #replayEvidence(mark: EvidenceMark | null, ranges: readonly OpaqueRange[] = []): void {
    if (!mark) return;
    this.#grammar = mark.grammar.clone();
    this.#capitals = { ...mark.capitals };
    let index = 0;
    let range = 0;
    for (const character of this.#currentText.slice(mark.at)) {
      while (range < ranges.length && index >= ranges[range]!.end) range += 1;
      const opaque = range < ranges.length && index >= ranges[range]!.start;
      this.#feedEvidence(character, opaque, !opaque || ranges[range]!.capitals === true);
      index += character.length;
    }
  }

  /** Sentence evidence outside a URL or path that is still arriving. */
  #settledRtl(): boolean {
    return (this.#policyToken && this.#policyTokenContributionRtl < this.#policyTokenRtl && this.#tokenMark
      ? this.#tokenMark.grammar : this.#grammar).settledRtl;
  }

  #completeCurrentParagraph(nextStart: number): void {
    this.#paragraphStarts.push(nextStart);
    this.#flushPendingHighSurrogate();
    this.#completedParagraphs.push({
      text: this.#currentText,
      direction: this.#detectCurrent(),
      completed: true,
      index: this.#completedParagraphs.length
    });
    this.#resetParagraph();
  }

  /** The batch result for the current paragraph. */
  #detectCurrent(): Direction {
    const strategy = this.#strategy;
    return detectDirection(this.#currentText, {
      ...this.#tokenOptions(),
      strategy: strategy === 'first-strong' || strategy === 'majority' ? strategy : 'content-majority',
      fallback: this.#fallback,
      minimumStrongCharacters: this.#minimumStrongCharacters,
      majorityThreshold: this.#threshold
    });
  }

  #tokenOptions(): Pick<DetectionOptions, 'excludeTechnicalTokens' | 'technicalIdentifiers'> {
    return {
      ...(this.#excludeTechnicalTokens === undefined
        ? {}
        : { excludeTechnicalTokens: this.#excludeTechnicalTokens }),
      technicalIdentifiers: this.#technicalIdentifiers
    };
  }

  #resetParagraph(): void {
    this.#currentText = '';
    this.#pendingHighSurrogate = null;
    this.#direction = this.#fallback;
    this.#locked = false;
    this.#analysisDue = false;
    this.#nextAnalysisLength = 1;
    this.#strongCharacters = 0;
    this.#rawFirstStrong = 'neutral';
    this.#nextStrongAnalysisCount = 1;
    this.#adoptedDirection = false;
    this.#hadAdoptionEvidence = false;
    this.#requiresExactLiveAnalysis = false;
    this.#exactLiveAnalysisDue = false;
    this.#policyTechnicalContinuation = null;
    this.#policyTechnicalContinuationLastCharacter = '';
    this.#policyTechnicalContinuationWord = '';
    this.#policySingleDollarOpen = false;
    this.#policyPreviousCharacter = '';
    this.#policyEscapeNext = false;
    this.#policyDollarRollback = null;
    this.#policyDormantBacktickDelimiter = 0;
    this.#policyBacktickAmbiguousDelimiter = 0;
    this.#resetPolicyToken();
    this.#policyLtr = 0;
    this.#policyRtl = 0;
    this.#policyCorrectionLtr = 0;
    this.#policyCorrectionRtl = 0;
    this.#policyFirstStrong = 'neutral';
    this.#grammar = new GrammarEvidence();
    this.#capitals = newCapitalStyle();
    this.#tokenMark = this.#openerMark = this.#structureMark = this.#commandMark = null;
    this.#acronymLtr = 0;
    this.#label = null;
    this.#resetPolicyStructure();
  }

  #consumeDefaultSeparators(chunk: string, final: boolean): void {
    const combined = `${this.#pendingCarriageReturn ? '\r' : ''}${chunk}`;
    this.#pendingCarriageReturn = false;
    const separator = new RegExp(DEFAULT_PARAGRAPH_SEPARATOR_SOURCE, 'g');
    let start = 0;
    let match: RegExpExecArray | null;
    while ((match = separator.exec(combined)) !== null) {
      const value = match[0];
      const end = match.index + value.length;
      if (!final && value === '\r' && end === combined.length) {
        this.#appendCurrent(combined.slice(start, match.index));
        this.#pendingCarriageReturn = true;
        start = end;
        break;
      }
      this.#appendCurrent(combined.slice(start, match.index));
      this.#completeCurrentParagraph(this.#text.length - combined.length + end);
      start = end;
    }
    this.#appendCurrent(combined.slice(start));
  }

  #consumeMarkdownSeparators(chunk: string, final: boolean): void {
    const combined = `${this.#pendingCarriageReturn ? '\r' : ''}${chunk}`;
    this.#pendingCarriageReturn = false;
    for (let index = 0; index < combined.length; index += 1) {
      const character = combined[index]!;
      let newline = '';
      if (character === '\r') {
        if (index + 1 >= combined.length && !final) {
          this.#pendingCarriageReturn = true;
          break;
        }
        if (combined[index + 1] === '\n') {
          newline = '\r\n';
          index += 1;
        } else {
          newline = '\r';
        }
      } else if (character === '\n') {
        newline = '\n';
      }

      if (newline) {
        const nextStart = this.#text.length - combined.length + index + 1;
        if (this.#markdownBoundaryOpen) {
          this.#paragraphStarts[this.#paragraphStarts.length - 1] = nextStart;
          this.#pendingMarkdownSeparator = '';
          continue;
        }
        if (this.#pendingMarkdownSeparator) {
          this.#pendingMarkdownSeparator = '';
          if (this.#currentText) this.#completeCurrentParagraph(nextStart);
          else this.#paragraphStarts[this.#paragraphStarts.length - 1] = nextStart;
          this.#markdownBoundaryOpen = true;
        } else {
          this.#pendingMarkdownSeparator = newline;
        }
        continue;
      }
      if (this.#markdownBoundaryOpen && (character === ' ' || character === '\t')) {
        this.#pendingMarkdownSeparator += character;
        continue;
      }
      if (this.#pendingMarkdownSeparator && (character === ' ' || character === '\t')) {
        this.#pendingMarkdownSeparator += character;
        continue;
      }
      if (this.#markdownBoundaryOpen) this.#markdownBoundaryOpen = false;
      if (this.#pendingMarkdownSeparator) {
        this.#appendCurrent(this.#pendingMarkdownSeparator);
        this.#pendingMarkdownSeparator = '';
      }
      this.#appendCurrent(character);
    }
    if (final && this.#pendingMarkdownSeparator) {
      if (!this.#markdownBoundaryOpen) this.#appendCurrent(this.#pendingMarkdownSeparator);
      this.#pendingMarkdownSeparator = '';
    }
  }

  #finalizeCustomSeparators(): void {
    const combined = this.#currentText;
    const separator = normalizedSeparator(this.#separator);
    this.#resetParagraph();
    let start = 0;
    let match: RegExpExecArray | null;
    while ((match = separator.exec(combined)) !== null) {
      this.#appendCurrent(combined.slice(start, match.index));
      start = match.index + match[0].length;
      this.#completeCurrentParagraph(start);
      if (match[0].length === 0) {
        const codePoint = combined.codePointAt(separator.lastIndex);
        const unicodeSets = (separator as RegExp & { readonly unicodeSets?: boolean }).unicodeSets === true;
        const unicodeAware = separator.unicode || unicodeSets;
        separator.lastIndex += unicodeAware && codePoint !== undefined && codePoint > 0xffff ? 2 : 1;
      }
    }
    this.#appendCurrent(combined.slice(start));
  }

  #updateLiveDirection(): void {
    if (this.#locked) return;
    if (this.#strategy === 'first-strong' || !this.#analysisDue
      || (this.#currentText.length < this.#nextAnalysisLength
        && this.#strongCharacters < this.#nextStrongAnalysisCount)) return;

    const reachedLengthCheckpoint = this.#currentText.length >= this.#nextAnalysisLength;
    const reachedStrongCheckpoint = this.#strongCharacters >= this.#nextStrongAnalysisCount;
    const counts = this.#countCurrentLetters();
    // Letters decide first; settled sentence grammar is applied below.
    let candidate = this.#letterDirection(counts);
    this.#analysisDue = false;
    const checkpointGrowth = this.#adoptedDirection ? 4 : 2;
    if (reachedLengthCheckpoint) {
      this.#nextAnalysisLength = Math.max(
        this.#currentText.length + 1,
        this.#currentText.length * checkpointGrowth
      );
    }
    if (reachedStrongCheckpoint) {
      this.#nextStrongAnalysisCount = Math.max(
        this.#strongCharacters + 1,
        this.#strongCharacters * checkpointGrowth
      );
    }
    if (this.#strategy === 'majority') {
      this.#direction = candidate;
      return;
    }

    if (this.#hasRtlSentenceGrammar(counts.ltr, counts.rtl)) candidate = 'rtl';
    const margin = this.#evidenceMargin(counts.ltr, counts.rtl);
    const sticky = this.#strategy === 'sticky-majority';
    const requiredCount = Math.max(this.#minimumStrongCharacters, sticky ? 1 : this.#lockAfter);
    const requiredMargin = sticky ? 1 : this.#lockMargin;
    const revisingAdoptedDirection = !sticky
      && counts.total >= this.#minimumStrongCharacters
      && this.#adoptedDirection
      && candidate !== this.#direction;
    const enoughEvidence = counts.total >= requiredCount && margin >= requiredMargin;
    if (candidate !== 'neutral'
      && (revisingAdoptedDirection
        || enoughEvidence)) {
      this.#direction = candidate;
      this.#adoptedDirection = true;
      if (enoughEvidence) this.#hadAdoptionEvidence = true;
      this.#locked = sticky;
    }
  }

  #countCurrentLetters(): ReturnType<typeof countStrongCharacters> {
    return countStrongCharacters(this.#currentText, { ...this.#tokenOptions(), strategy: 'content-majority' });
  }

  #letterDirection(counts: ReturnType<typeof countStrongCharacters>): Direction {
    return directionFromLetters(counts, {
      fallback: this.#fallback,
      majorityThreshold: this.#threshold,
      minimumStrongCharacters: this.#minimumStrongCharacters
    });
  }

  #reconcileExactLiveDirection(): void {
    if (this.#locked || this.#strategy === 'first-strong') return;
    const counts = this.#countCurrentLetters();
    // Letters decide first; settled sentence grammar is applied below.
    let candidate = this.#letterDirection(counts);
    this.#replayEvidence({ at: 0, grammar: new GrammarEvidence(), capitals: newCapitalStyle() },
      counts.technicalTokens.map((range) => ({ ...range, capitals: !isOpaqueRange(range) })));
    this.#policyCorrectionLtr = counts.ltr - this.#policyLtr - this.#capitalProseLtr();
    this.#policyCorrectionRtl = counts.rtl - this.#policyRtl;
    this.#policyFirstStrong = counts.firstStrong;
    this.#requiresExactLiveAnalysis = false;
    if (this.#strategy === 'majority') {
      this.#direction = candidate;
      return;
    }
    if (this.#hasRtlSentenceGrammar(counts.ltr, counts.rtl)) candidate = 'rtl';
    const margin = this.#evidenceMargin(counts.ltr, counts.rtl);
    const sticky = this.#strategy === 'sticky-majority';
    const enoughEvidence = counts.total >= Math.max(this.#minimumStrongCharacters, sticky ? 1 : this.#lockAfter)
      && margin >= (sticky ? 1 : this.#lockMargin);
    if (enoughEvidence) this.#hadAdoptionEvidence = true;
    const responsiveEvidence = enoughEvidence
      || (this.#hadAdoptionEvidence && counts.total >= this.#minimumStrongCharacters && margin >= this.#lockMargin);
    if (responsiveEvidence) {
      this.#direction = candidate;
      this.#adoptedDirection = true;
      this.#locked = sticky;
    } else {
      this.#direction = this.#fallback;
      this.#adoptedDirection = false;
    }
  }

  #hasRtlSentenceGrammar(ltr: number, rtl: number): boolean {
    return ltr > 0 && rtl > 0 && ltr + rtl >= this.#minimumStrongCharacters && this.#excludeTechnicalTokens !== false
      && this.#strategy !== 'majority' && this.#strategy !== 'first-strong'
      && this.#settledRtl();
  }

  #capitalProseLtr(): number {
    return this.#acronymLtr > 0 && capitalsAreProse(this.#capitals) ? this.#acronymLtr : 0;
  }

  /** Sentence grammar settles a block whose letter counts are close. */
  #evidenceMargin(ltr: number, rtl: number): number {
    return this.#hasRtlSentenceGrammar(ltr, rtl) ? Number.POSITIVE_INFINITY : Math.abs(rtl - ltr);
  }

  #completePolicyToken(): { ltr: number; rtl: number; firstStrong: Direction } | null {
    if (!this.#policyToken) return null;
    const counts = this.#reconcilePolicyToken();
    if (!counts) return null;
    if (this.#policyFirstStrong === 'neutral' && counts.firstStrong !== 'neutral') {
      this.#policyFirstStrong = counts.firstStrong;
    }
    if (counts.ltr + counts.rtl < this.#policyTokenLtr + this.#policyTokenRtl && !this.#policyTokenLettersOnly) {
      this.#replayEvidence(this.#tokenMark, this.#policyTokenIdentifierShape
        ? [{ start: 0, end: this.#policyToken.length, capitals: true }]
        : scanTechnicalTokens(this.#policyToken, this.#technicalIdentifiers, false)
            .map((range) => ({ ...range, capitals: !isOpaqueRange(range) })));
    }
    if (this.#label && LABEL_NUMBER.test(this.#policyToken)) {
      this.#policyLtr -= this.#label.ltr;
      this.#acronymLtr -= this.#label.acronym;
      this.#label = null;
    } else {
      this.#label = LABEL.test(this.#policyToken) ? { ltr: counts.ltr, acronym: this.#policyTokenAcronymLtr } : null;
    }
    this.#policyTokenAcronymLtr = 0;
    this.#resetPolicyToken();
    this.#refreshPolicyDirection();
    return counts;
  }

  #reconcilePolicyToken(): { ltr: number; rtl: number; firstStrong: Direction } | null {
    if (!this.#policyToken) return null;
    let counts: { ltr: number; rtl: number; firstStrong: Direction };
    let acronym = 0;
    if ((this.#policyMode === 'command' && this.#policyCommandPendingArgument && this.#policyCommandTechnical)
      || this.#policyTokenLtr + this.#policyTokenRtl === 0
      || (this.#label && LABEL_NUMBER.test(this.#policyToken))) {
      counts = { ltr: 0, rtl: 0, firstStrong: 'neutral' };
    } else if (this.#policyTokenIdentifierShape) {
      const technical = this.#policyTokenTrailingSeparator
        ? this.#policyTokenLastWordTechnical
        : this.#policyTokenIdentifierTechnical;
      if (technical && this.#policyTokenAcronym) acronym = this.#policyTokenLtr;
      counts = technical
        ? { ltr: 0, rtl: 0, firstStrong: 'neutral' }
        : {
            ltr: this.#policyTokenLtr,
            rtl: this.#policyTokenRtl,
            firstStrong: this.#policyTokenFirstStrong
          };
    } else if (this.#policyTokenLettersOnly && !this.#policyTokenHasAsciiLetter) {
      counts = {
        ltr: this.#policyTokenLtr,
        rtl: this.#policyTokenRtl,
        firstStrong: this.#policyTokenFirstStrong
      };
    } else {
      const lastCharacter = this.#policyToken.at(-1)!;
      const stableContinues = this.#policyTokenStableTechnical === 'url'
        ? !/[<>{}"']/u.test(lastCharacter)
        : this.#policyTokenStableTechnical === 'path'
          ? this.#policyTokenStablePathIsOpenEnded
            ? !/[<>()[\]{}"'“”‘’«»]/u.test(lastCharacter)
            : /[A-Za-z0-9_.\\/-]/u.test(lastCharacter)
          : this.#policyTokenStableTechnical === 'email'
            ? /[A-Za-z0-9._%+-]/u.test(lastCharacter)
            : this.#policyTokenStableTechnical === 'mention'
              ? /[A-Za-z0-9._]/u.test(lastCharacter)
              : this.#policyTokenStableTechnical === 'identifier'
                ? /[A-Za-z0-9._/-]/u.test(lastCharacter)
                : false;
      if (stableContinues) {
        counts = {
          ltr: this.#policyTokenStableLtr,
          rtl: this.#policyTokenStableRtl,
          firstStrong: this.#policyTokenStableFirstStrong
        };
      } else {
        this.#policyTokenStableTechnical = null;
        const exact = this.#countToken(this.#policyToken);
        counts = exact;
        for (const range of exact.technicalTokens) {
          if (/^[A-Z]{2,5}$/u.test(range.text) && !this.#isKnownWord(range.text)) acronym += range.text.length;
        }
        const stableRange = exact.technicalTokens.find((range) => range.end === this.#policyToken.length
          && (range.kind === 'url'
            || range.kind === 'email'
            || range.kind === 'path'
            || (range.kind === 'identifier' && (range.text.includes('/') || range.text.startsWith('@')))));
        const stableKind = stableRange?.kind;
        // The slashes of an incomplete URL can look like a path. Its cached
        // prose counts are not stable: the first domain character turns the
        // complete scheme into excluded URL evidence.
        const pendingUrl = stableKind === 'path' && /\b(?:https?|ftp):\/\/$/iu.test(this.#policyToken);
        if (stableKind === 'url' || stableKind === 'email'
          || (stableKind === 'path' && !pendingUrl) || stableKind === 'identifier') {
          // A plain handle can grow one character per chunk. Reconsider it at
          // a slash (scoped package) or dash rather than swallowing later prose.
          this.#policyTokenStableTechnical = stableRange?.kind === 'identifier'
            && stableRange.text.startsWith('@') && !stableRange.text.includes('/') ? 'mention' : stableKind;
          this.#policyTokenStableLtr = exact.ltr;
          this.#policyTokenStableRtl = exact.rtl;
          this.#policyTokenStableFirstStrong = exact.firstStrong;
          this.#policyTokenStablePathIsOpenEnded = stableKind === 'path'
            && /^(?:[A-Za-z]:[\\/]|\.{0,2}\/|~\/)/u.test(this.#policyToken);
        }
      }
    }
    this.#policyLtr += counts.ltr - this.#policyTokenContributionLtr;
    this.#policyRtl += counts.rtl - this.#policyTokenContributionRtl;
    this.#acronymLtr += acronym - this.#policyTokenAcronymLtr;
    this.#policyTokenAcronymLtr = acronym;
    this.#policyTokenContributionLtr = counts.ltr;
    this.#policyTokenContributionRtl = counts.rtl;
    this.#refreshPolicyDirection(counts.firstStrong, false);
    return counts;
  }

  /** `first-strong` reads marks such as RLM; the other policies read letters. */
  #classify(character: string): Direction {
    return this.#strategy === 'first-strong' ? classifyBidiStrongCharacter(character) : classifyCharacter(character);
  }

  /** Counts one token. Capitals are judged for the whole block, not here. */
  #countToken(token: string) {
    const technicalTokens = scanTechnicalTokens(token, this.#technicalIdentifiers, false);
    const counts = { ltr: 0, rtl: 0, firstStrong: 'neutral' as Direction, technicalTokens };
    let index = 0;
    let range = 0;
    for (const character of token) {
      while (range < technicalTokens.length && index >= technicalTokens[range]!.end) range += 1;
      const direction = this.#classify(character);
      if (direction !== 'neutral' && !(range < technicalTokens.length && index >= technicalTokens[range]!.start)) {
        counts[direction] += 1;
        if (counts.firstStrong === 'neutral') counts.firstStrong = direction;
      }
      index += character.length;
    }
    return counts;
  }

  #isKnownWord(word: string): boolean {
    return this.#countToken(word.toLowerCase()).technicalTokens.length > 0;
  }

  #recordPolicyCharacter(character: string, target: 'token' | 'structure'): void {
    const direction = this.#classify(character);
    if (target === 'token') {
      if (direction === 'ltr') this.#policyTokenLtr += 1;
      if (direction === 'rtl') this.#policyTokenRtl += 1;
      if (direction === 'ltr') {
        this.#policyLtr += 1;
        this.#policyTokenContributionLtr += 1;
      }
      if (direction === 'rtl') {
        this.#policyRtl += 1;
        this.#policyTokenContributionRtl += 1;
      }
      if (direction !== 'neutral' && this.#policyTokenFirstStrong === 'neutral') {
        this.#policyTokenFirstStrong = direction;
      }
      const letter = /^\p{L}$/u.test(character);
      const asciiLetter = /^[A-Za-z]$/u.test(character);
      const identifierCharacter = /^[A-Za-z0-9_.-]$/u.test(character);
      const firstIdentifierCharacter = this.#policyToken.length === 1;
      if (!letter) this.#policyTokenLettersOnly = false;
      if (asciiLetter) this.#policyTokenHasAsciiLetter = true;
      if ((firstIdentifierCharacter && !asciiLetter) || !identifierCharacter) {
        this.#policyTokenIdentifierShape = false;
      }
      if (!identifierCharacter) {
        this.#policyTokenDefaultTrieNode = null;
        this.#policyTokenCustomTrieNode = null;
      } else if (character === '-') {
        // A hyphen opens a new identifier segment. Recording a completed known
        // segment here keeps `react-markdown` technical while `well-known`
        // stays ordinary hyphenated English, matching the batch policy.
        if (this.#policyTokenDefaultTrieNode?.terminal === true
          || this.#policyTokenCustomTrieNode?.terminal === true) {
          this.#policyTokenSegmentTechnical = true;
        }
        this.#policyTokenDefaultTrieNode = DEFAULT_TECHNICAL_TRIE;
        this.#policyTokenCustomTrieNode = this.#customTechnicalTrie;
      } else {
        const normalized = character.toLowerCase();
        this.#policyTokenDefaultTrieNode = this.#policyTokenDefaultTrieNode?.children.get(normalized) ?? null;
        this.#policyTokenCustomTrieNode = this.#policyTokenCustomTrieNode?.children.get(normalized) ?? null;
      }
      if (this.#policyTokenPreviousLower && /^[A-Z]$/u.test(character)) {
        this.#policyTokenCamelCase = true;
      }
      if (/^[A-Z]$/u.test(character)) this.#policyTokenUppercaseCount += 1;
      else this.#policyTokenAllUpper = false;
      this.#policyTokenPreviousLower = /^[a-z]$/u.test(character);
      if (/^[0-9_]$/u.test(character)) this.#policyTokenIdentifierHasShapeMarker = true;
      if (/^[.-]$/u.test(character)) {
        this.#policyTokenTrailingSeparator = true;
        // Only the dot is structural identifier syntax. A hyphen alone is
        // ordinary English compounding and must not mark the token technical.
        if (character === '.') this.#policyTokenPendingDotSeparator = true;
      } else if (/^[A-Za-z0-9_]$/u.test(character)) {
        if (this.#policyTokenPendingDotSeparator) this.#policyTokenIdentifierHasShapeMarker = true;
        this.#policyTokenPendingDotSeparator = false;
        this.#policyTokenTrailingSeparator = false;
        const allCapitalWord = this.#policyTokenAllUpper && this.#policyTokenUppercaseCount >= 2;
        const acronym = allCapitalWord
          && this.#policyTokenUppercaseCount <= ACRONYM_MAXIMUM_LENGTH;
        const technical = this.#policyTokenIdentifierHasShapeMarker
          || this.#policyTokenCamelCase
          || this.#policyTokenSegmentTechnical
          || this.#policyTokenDefaultTrieNode?.terminal === true
          || this.#policyTokenCustomTrieNode?.terminal === true;
        this.#policyTokenAcronym = acronym && !technical;
        this.#policyTokenIdentifierTechnical = technical || acronym;
        this.#policyTokenLastWordTechnical = this.#policyTokenIdentifierTechnical;
      }
    } else {
      if (direction === 'neutral') return;
      if (direction === 'ltr') this.#policyLtr += 1;
      else this.#policyRtl += 1;
      if (direction === 'ltr') this.#policyStructureLtr += 1;
      else this.#policyStructureRtl += 1;
      if (this.#policyStructureFirstStrong === 'neutral') this.#policyStructureFirstStrong = direction;
      this.#refreshPolicyDirection(this.#policyStructureFirstStrong);
    }
  }

  #refreshPolicyDirection(
    provisionalFirstStrong: Direction = 'neutral',
    canCreateHistory = true
  ): void {
    if (this.#locked) return;
    const effectiveLtr = Math.max(0, this.#policyLtr + this.#policyCorrectionLtr + this.#capitalProseLtr());
    const effectiveRtl = Math.max(0, this.#policyRtl + this.#policyCorrectionRtl);
    const total = effectiveLtr + effectiveRtl;
    let candidate = this.#policyFirstStrong !== 'neutral'
      ? this.#policyFirstStrong
      : provisionalFirstStrong !== 'neutral' ? provisionalFirstStrong : this.#fallback;
    if (total < this.#minimumStrongCharacters) candidate = this.#fallback;
    else if (this.#strategy !== 'first-strong') {
      if (effectiveRtl > effectiveLtr && effectiveRtl / total >= this.#threshold) candidate = 'rtl';
      if (effectiveLtr > effectiveRtl && effectiveLtr / total >= this.#threshold) candidate = 'ltr';
      if (this.#hasRtlSentenceGrammar(effectiveLtr, effectiveRtl)) candidate = 'rtl';
    }
    if (this.#strategy === 'first-strong' && this.#excludeTechnicalTokens === true) {
      const hasMinimumEvidence = total >= this.#minimumStrongCharacters;
      this.#direction = hasMinimumEvidence ? candidate : this.#fallback;
      // Only committed lexical evidence is irreversible. A partial ASCII word
      // can still become a recognized identifier as more characters arrive.
      this.#locked = hasMinimumEvidence && this.#policyFirstStrong !== 'neutral' && !this.#policyCommandPreventLock;
      return;
    }
    if (this.#strategy === 'majority') {
      this.#direction = candidate;
      return;
    }
    const margin = this.#evidenceMargin(effectiveLtr, effectiveRtl);
    const sticky = this.#strategy === 'sticky-majority';
    const enoughEvidence = total >= Math.max(this.#minimumStrongCharacters, sticky ? 1 : this.#lockAfter)
      && margin >= (sticky ? 1 : this.#lockMargin);
    if (canCreateHistory && enoughEvidence) this.#hadAdoptionEvidence = true;
    const responsiveEvidence = enoughEvidence
      || (this.#hadAdoptionEvidence && total >= this.#minimumStrongCharacters && margin >= this.#lockMargin);
    // A partial URL, identifier, quote, or code span can temporarily look
    // like natural-language evidence. If exact reconciliation later removes
    // that evidence, revoke the provisional adoption as well; otherwise push
    // boundaries could permanently influence the final live direction.
    if (!sticky && this.#adoptedDirection && !responsiveEvidence) {
      this.#adoptedDirection = false;
      this.#direction = this.#fallback;
      return;
    }
    if (candidate !== this.#direction && (this.#adoptedDirection || responsiveEvidence)) {
      this.#direction = candidate;
    }
    if (!this.#adoptedDirection && responsiveEvidence) this.#adoptedDirection = true;
    if (sticky && this.#adoptedDirection) this.#locked = true;
  }

  #processPolicyCharacter(character: string): void {
    if (isDefaultParagraphBoundaryCharacter(character)) {
      this.#policyDormantBacktickDelimiter = 0;
      this.#policySingleDollarOpen = false;
    }
    // Environment identifiers are recognized independently of math. In an
    // unfinished structure, an escaped dollar may still introduce ${NAME}.
    if (this.#policyNestedEnvironment !== 'none') {
      const state = this.#policyNestedEnvironment;
      if ((state === 'start' || state === 'brace-open') && /^[A-Z_]$/u.test(character)) {
        this.#policyNestedEnvironment = state === 'start' ? 'unbraced' : 'braced';
        this.#policyClosingRun = 0;
        this.#policyPreviousWasSlash = false;
        return;
      }
      if (state === 'start' && character === '{') {
        this.#policyNestedEnvironment = 'brace-open';
        this.#policyClosingRun = 0;
        this.#policyPreviousWasSlash = false;
        return;
      }
      if ((state === 'unbraced' || state === 'braced') && /^[A-Z0-9_]$/u.test(character)) {
        this.#policyClosingRun = 0;
        this.#policyPreviousWasSlash = false;
        return;
      }
      this.#policyNestedEnvironment = 'none';
      if (state === 'braced' && character === '}') return;
    }
    if (character === '$' && this.#policyCharacterEscaped
      && (this.#policyMode === 'dollar' || this.#policyMode === 'double-dollar' || this.#policyMode === 'paren')) {
      this.#policyNestedEnvironment = 'start';
    }
    if (this.#policyTechnicalContinuation === 'command-url') {
      if (!/\s/u.test(character) && !/[<>{}"']/u.test(character)) {
        this.#policyTechnicalContinuationLastCharacter = character;
        this.#policyTechnicalContinuationWord = /[A-Za-z]/u.test(character)
          ? `${this.#policyTechnicalContinuationWord}${character}`.slice(-12)
          : '';
        return;
      }
      const lastTechnicalCharacter = this.#policyTechnicalContinuationLastCharacter;
      const trailingTechnicalWord = this.#policyTechnicalContinuationWord.toLowerCase();
      this.#policyTechnicalContinuation = null;
      this.#policyTechnicalContinuationLastCharacter = '';
      this.#policyTechnicalContinuationWord = '';
      if (lastTechnicalCharacter === '$' && character === '{') {
        this.#resetPolicyStructure();
        this.#policyMode = 'dollar';
        this.#policySingleDollarOpen = true;
        this.#processPolicyCharacter(character);
        return;
      }
      this.#resetPolicyStructure();
      if (COMMAND_STARTERS.has(trailingTechnicalWord)) {
        this.#policyMode = 'command';
        this.#policyCommandExecutable = trailingTechnicalWord;
        this.#policyCommandPendingArgument = true;
        this.#policyCommandPriorFirstStrong = this.#policyFirstStrong;
      }
      this.#processPolicyCharacter(character);
      return;
    }
    if (this.#policyMode === 'plain') {
      if (character === '`' && this.#policyDormantBacktickDelimiter > 0) {
        this.#completePolicyToken();
        this.#policyDormantBacktickClosingRun += 1;
        const discardThreshold = this.#policyDormantBacktickDelimiter % 2 === 1
          ? 1
          : (this.#policyDormantBacktickDelimiter / 2) + 1;
        if (this.#policyDormantBacktickClosingRun < discardThreshold) return;
        this.#policyCorrectionLtr = this.#policyDormantBacktickEffectiveLtr - this.#policyLtr;
        this.#policyCorrectionRtl = this.#policyDormantBacktickEffectiveRtl - this.#policyRtl;
        this.#policyFirstStrong = this.#policyDormantBacktickFirstStrong;
        this.#hadAdoptionEvidence = this.#policyDormantBacktickHadAdoptionEvidence;
        this.#adoptedDirection = this.#policyDormantBacktickAdoptedDirection;
        this.#direction = this.#policyDormantBacktickDirection;
        this.#resetPolicyStructure();
        this.#policyDormantBacktickDelimiter = 0;
        this.#policyDormantBacktickClosingRun = 0;
        this.#policyMode = 'after-backtick';
        this.#policyBacktickRemainder = 0;
        this.#refreshPolicyDirection();
        return;
      }
      if (this.#policyDormantBacktickDelimiter > 0) {
        this.#policyDormantBacktickClosingRun = 0;
      }
      const bracketInsideUrl = (character === '[' || character === ']') && /\b(?:https?|ftp):\/\//iu.test(this.#policyToken);
      if (/^[()[\]]$/u.test(character) && !bracketInsideUrl
        && this.#policyCharacterEscaped && this.#policyToken.endsWith('\\')) {
        this.#completePolicyToken();
        this.#resetPolicyStructure();
        if (character === '(' || character === '[') {
          this.#policyMathCloser = character === '(' ? ')' : ']';
          this.#policyMode = 'paren';
          if (character === '[') this.#exactLiveAnalysisDue = true;
        }
        return;
      }
      if (/^[()[\]{},;!?"'“”‘’«»،؛؟。।۔]$/u.test(character)) {
        const url = /\b(?:https?|ftp):\/\//iu.test(this.#policyToken);
        const openPath = /^(?:[A-Za-z]:[\\/]|\.{0,2}\/|~\/)/u.test(this.#policyToken);
        const urlPunctuation = url && !/^["']$/u.test(character);
        const openPathPunctuation = openPath && !/^[()[\]{}"'“”‘’«»]$/u.test(character);
        if (!urlPunctuation && !openPathPunctuation) {
          this.#completePolicyToken();
          return;
        }
      }
      if (/\s/u.test(character)) {
        const commandMatch = /[A-Za-z]+$/u.exec(this.#policyToken);
        const commandStarter = commandMatch?.[0];
        const commandStart = commandMatch?.index ?? -1;
        const command = commandStarter !== undefined
          && COMMAND_STARTERS.has(commandStarter)
          && (commandStart === 0 || !/[A-Za-z0-9_]/u.test(this.#policyToken[commandStart - 1]!));
        const priorFirstStrong = this.#policyFirstStrong;
        const preventLock = command && !this.#locked;
        if (preventLock) this.#policyCommandPreventLock = true;
        const counts = this.#completePolicyToken();
        if (command && counts) {
          this.#resetPolicyStructure();
          this.#policyMode = 'command';
          this.#policyCommandExecutable = commandStarter;
          this.#commandMark = this.#tokenMark;
          this.#policyCommandPendingArgument = true;
          this.#policyCommandPreventLock = preventLock;
          this.#policyCommandPriorFirstStrong = priorFirstStrong;
          const starterCounts = countStrongCharacters(commandStarter, {
            strategy: 'content-majority',
            technicalIdentifiers: this.#technicalIdentifiers
          });
          this.#policyCommandStarterLtr = starterCounts.ltr;
          this.#policyCommandStarterRtl = starterCounts.rtl;
        }
        return;
      }
      if (character === '`' || character === '<' || character === '$') {
        this.#completePolicyToken();
        if (character === '$' && !this.#policyCharacterEscaped && this.#policySingleDollarOpen
          && !/\s/u.test(this.#policyPreviousCharacter)) this.#rememberDollarRollback();
        this.#resetPolicyStructure();
        if (character === '`') {
          this.#policyMode = 'backtick';
          this.#policyBacktickOpeningRun = 1;
        }
        else if (character === '<') {
          this.#policyMode = 'html';
        }
        else if (character === '$') {
          this.#policyMode = 'dollar';
          this.#policyDollarMathAllowed = !this.#policyCharacterEscaped;
          if (this.#policyCharacterEscaped) return;
          if (/\s/u.test(this.#policyPreviousCharacter)) this.#policySingleDollarOpen = false;
          if (this.#policySingleDollarOpen) {
            this.#policySingleDollarOpen = false;
            this.#policyDollarOverlapEnvironment = true;
            this.#requiresExactLiveAnalysis = true;
          } else {
            this.#policySingleDollarOpen = true;
          }
        }
        return;
      }
      this.#policyToken += character;
      this.#recordPolicyCharacter(character, 'token');
      return;
    }

    if (this.#policyMode === 'command') {
      if (this.#policyCommandPendingArgument && this.#policyCommandQuote === null) {
        if (character === '=' && this.#policyToken.startsWith('-') && this.#policyCommandTechnical) {
          this.#resetPolicyToken();
          this.#resetPolicyStructure();
          this.#processPolicyCharacter(character);
          return;
        }
        if (/[@./\\A-Za-z0-9_:=+-]/u.test(character)) {
          this.#policyToken += character;
          this.#recordPolicyCharacter(character, 'token');
          this.#reconcilePolicyToken();
          const recognized = isCommandArgument(this.#policyCommandExecutable, this.#policyToken);
          if (recognized) {
            this.#policyLtr -= this.#policyTokenContributionLtr;
            this.#policyRtl -= this.#policyTokenContributionRtl;
            this.#policyTokenContributionLtr = 0;
            this.#policyTokenContributionRtl = 0;
            this.#activatePolicyCommand();
            this.#policyFirstStrong = this.#policyCommandPriorFirstStrong;
          } else if (this.#policyCommandTechnical) {
            this.#policyLtr += this.#policyCommandStarterLtr;
            this.#policyRtl += this.#policyCommandStarterRtl;
            this.#policyCommandTechnical = false;
            this.#replayEvidence(this.#commandMark);
            this.#policyFirstStrong = this.#policyCommandPriorFirstStrong !== 'neutral'
              ? this.#policyCommandPriorFirstStrong : 'ltr';
          }
          this.#refreshPolicyDirection(this.#policyTokenFirstStrong);
          return;
        }
        if (!this.#policyToken && /[ \t]/u.test(character)) return;
        if (!this.#policyToken && (character === "'" || character === '"')) {
          this.#policyCommandPendingArgument = false;
          // A quoted first argument is recognized only after its closing quote.
        } else {
          const recognized = this.#policyCommandTechnical;
          if (recognized) this.#resetPolicyToken();
          else this.#completePolicyToken();
          this.#policyCommandPendingArgument = false;
          this.#policyCommandPreventLock = false;
          if (!recognized) {
            this.#resetPolicyStructure();
            this.#processPolicyCharacter(character);
            this.#refreshPolicyDirection();
            return;
          }
        }
      }
      if (isDefaultParagraphBoundaryCharacter(character)) {
        this.#commitProvisionalPolicyStructure();
        return;
      }
      if (this.#policyCommandPreviousWasBackslash && (character === '(' || character === '[')) {
        this.#resetPolicyStructure();
        this.#policyMathCloser = character === '(' ? ')' : ']';
        this.#policyMode = 'paren';
        if (character === '[') this.#exactLiveAnalysisDue = true;
        return;
      }
      this.#policyCommandPreviousWasBackslash = false;
      if (this.#policyCommandInUnquotedArgument
        && !/[@./\\A-Za-z0-9_:=+-]/u.test(character)
        && isCommandProse(this.#policyCommandArgumentPrefix)) {
        // The batch policy ends the command before this word, whose letters are
        // already counted as natural language. Resume plain text.
        if (this.#policyFirstStrong === 'neutral') this.#policyFirstStrong = 'ltr';
        this.#replayEvidence(this.#tokenMark);
        this.#resetPolicyStructure();
        this.#refreshPolicyDirection();
        this.#processPolicyCharacter(character);
        return;
      }
      if (this.#policyCommandQuote !== null) {
        if (character === this.#policyCommandQuote) {
          this.#removePolicyStructureEvidence();
          this.#activatePolicyCommand();
          this.#policyCommandQuote = null;
          this.#policyCommandAfterQuotedArgument = true;
          this.#policyCommandPreventLock = false;
          this.#exactLiveAnalysisDue = true;
        } else {
          const technicalWord = this.#advanceQuotedCommandClassifier(character);
          if (!technicalWord) this.#recordPolicyCharacter(character, 'structure');
        }
        return;
      }
      if (/\s/u.test(character)) {
        this.#policyCommandInUnquotedArgument = false;
        this.#policyCommandAfterQuotedArgument = false;
        this.#policyCommandArgumentIsFlag = false;
        this.#policyCommandArgumentHasTechnicalSyntax = false;
        this.#policyCommandArgumentPrefix = '';
        this.#policyCommandProseLetters = 0;
        return;
      }
      if (character === "'" || character === '"') {
        if (this.#policyCommandInUnquotedArgument || this.#policyCommandAfterQuotedArgument) {
          this.#resetPolicyStructure();
          this.#processPolicyCharacter(character);
          return;
        }
        this.#resetQuotedCommandWord();
        this.#policyCommandQuote = character;
        return;
      }
      if (/[@./\\A-Za-z0-9_:=+-]/u.test(character)) {
        if (this.#policyCommandAfterQuotedArgument) {
          this.#resetPolicyStructure();
          this.#processPolicyCharacter(character);
          return;
        }
        if (this.#policyCommandInUnquotedArgument
          && this.#policyCommandArgumentIsFlag
          && character === '=') {
          this.#resetPolicyStructure();
          this.#processPolicyCharacter(character);
          return;
        }
        if (!this.#policyCommandInUnquotedArgument) {
          this.#policyCommandArgumentIsFlag = character === '-';
        }
        this.#activatePolicyCommand();
        this.#policyCommandInUnquotedArgument = true;
        if (this.#policyCommandArgumentPrefix.length < 12) {
          this.#policyCommandArgumentPrefix += character;
        }
        // `to` ends the command, `tools` does not: recount as the word grows.
        const proseLetters = isCommandProse(this.#policyCommandArgumentPrefix)
          ? this.#policyCommandArgumentPrefix.replace(/[^A-Za-z]/gu, '').length
          : 0;
        if (proseLetters !== this.#policyCommandProseLetters) {
          this.#policyLtr += proseLetters - this.#policyCommandProseLetters;
          this.#policyCommandProseLetters = proseLetters;
          this.#refreshPolicyDirection();
        }
        if (/[:/@\\.]/u.test(character)) this.#policyCommandArgumentHasTechnicalSyntax = true;
        this.#policyCommandPreviousWasBackslash = character === '\\';
        return;
      }
      if (this.#policyCommandArgumentHasTechnicalSyntax) {
        this.#requiresExactLiveAnalysis = true;
        if (/^(?:https?|ftp):\/\//iu.test(this.#policyCommandArgumentPrefix)
          && !/[<>{}"']/u.test(character)) {
          this.#policyTechnicalContinuation = 'command-url';
          this.#policyTechnicalContinuationLastCharacter = character;
          this.#policyTechnicalContinuationWord = '';
          this.#resetPolicyStructure();
          return;
        }
      }
      this.#resetPolicyStructure();
      this.#processPolicyCharacter(character);
      return;
    }

    if (this.#policyMode === 'slash') {
      if (character === '(') this.#policyMode = 'paren';
      else {
        this.#resetPolicyStructure();
        this.#processPolicyCharacter(character);
      }
      return;
    }

    if (this.#policyMode === 'after-backtick') {
      if (character === '`') {
        this.#policyBacktickRemainder += 1;
        return;
      }
      this.#policyDormantBacktickDelimiter = this.#policyBacktickRemainder;
      if (this.#policyDormantBacktickDelimiter > 0) {
        this.#policyDormantBacktickClosingRun = 0;
        this.#policyDormantBacktickEffectiveLtr = this.#policyLtr + this.#policyCorrectionLtr;
        this.#policyDormantBacktickEffectiveRtl = this.#policyRtl + this.#policyCorrectionRtl;
        this.#policyDormantBacktickFirstStrong = this.#policyFirstStrong;
        this.#policyDormantBacktickHadAdoptionEvidence = this.#hadAdoptionEvidence;
        this.#policyDormantBacktickAdoptedDirection = this.#adoptedDirection;
        this.#policyDormantBacktickDirection = this.#direction;
      }
      this.#resetPolicyStructure();
      this.#processPolicyCharacter(character);
      return;
    }

    if (isDefaultParagraphBoundaryCharacter(character)) {
      this.#commitProvisionalPolicyStructure();
      return;
    }

    if (this.#policyMode === 'backtick') {
      if (!this.#policyBacktickContentStarted) {
        if (character === '`') {
          this.#policyBacktickOpeningRun += 1;
        } else {
          this.#policyBacktickContentStarted = true;
          this.#recordPolicyCharacter(character, 'structure');
        }
      } else if (character === '`') {
        this.#policyClosingRun += 1;
        const discardThreshold = this.#policyBacktickOpeningRun % 2 === 1
          ? 1
          : (this.#policyBacktickOpeningRun / 2) + 1;
        if (!this.#policyBacktickEvidenceDiscarded
          && this.#policyClosingRun >= discardThreshold) {
          this.#removePolicyStructureEvidence();
          this.#policyBacktickEvidenceDiscarded = true;
        }
        if (this.#policyClosingRun === this.#policyBacktickOpeningRun) {
          this.#discardTechnicalPolicyStructure();
          this.#policyMode = 'after-backtick';
          this.#policyBacktickRemainder = 0;
          if (this.#policyBacktickAmbiguousDelimiter > 0) {
            this.#exactLiveAnalysisDue = true;
          }
        }
      } else {
        if (this.#policyClosingRun > 0) {
          this.#policyBacktickAmbiguousDelimiter = Math.max(
            this.#policyBacktickAmbiguousDelimiter,
            this.#policyBacktickOpeningRun
          );
          this.#requiresExactLiveAnalysis = true;
          this.#resetPolicyStructure();
          this.#processPolicyCharacter(character);
          return;
        }
        this.#policyClosingRun = 0;
        this.#recordPolicyCharacter(character, 'structure');
      }
      return;
    }

    if (this.#policyMode === 'html') {
      if (character === '<') {
        this.#commitProvisionalPolicyStructure();
        this.#policyMode = 'html';
        return;
      }
      if (character === '>') {
        if (this.#policyHtmlValid) this.#discardTechnicalPolicyStructure();
        else this.#commitProvisionalPolicyStructure();
        return;
      }
      this.#recordPolicyCharacter(character, 'structure');
      if (this.#policyHtmlStage === 0) {
        if (/[A-Za-z]/u.test(character)) this.#policyHtmlValid = true;
        else if (character === '/') this.#policyHtmlStage = 1;
        else this.#policyHtmlStage = 2;
      } else if (this.#policyHtmlStage === 1) {
        this.#policyHtmlValid = /[A-Za-z]/u.test(character);
        this.#policyHtmlStage = 2;
      }
      return;
    }

    if (this.#policyMode === 'dollar') {
      if (!this.#policyDollarMathAllowed && this.#policyDollarEnvironment === 'none'
        && !/^[A-Z_{]$/u.test(character)) {
        this.#commitProvisionalPolicyStructure();
        this.#processPolicyCharacter(character);
        return;
      }
      if (character === '$' && !this.#policyCharacterEscaped && /\s/u.test(this.#policyPreviousCharacter)) {
        this.#commitProvisionalPolicyStructure();
        this.#policyMode = 'dollar';
        this.#policySingleDollarOpen = true;
        return;
      }
      if (!this.#policyDollarHasContent && this.#policyDollarEnvironment === 'none'
        && !this.#policyDollarOverlapEnvironment && /\s/u.test(character)) {
        this.#commitProvisionalPolicyStructure();
        this.#policySingleDollarOpen = false;
        this.#processPolicyCharacter(character);
        return;
      }
      if (this.#policyDollarOverlapEnvironment) {
        this.#policyDollarOverlapEnvironment = false;
        if (/^[A-Z_]$/u.test(character)) {
          this.#policyDollarEnvironment = 'unbraced';
          return;
        }
        if (character === '{') {
          this.#policyDollarEnvironment = 'brace-open';
          return;
        }
        this.#resetPolicyStructure();
        this.#processPolicyCharacter(character);
        return;
      }
      if (this.#policyDollarEnvironment === 'unbraced') {
        if (/^[A-Z0-9_]$/u.test(character)) return;
        this.#resetPolicyStructure();
        this.#processPolicyCharacter(character);
        return;
      }
      if (this.#policyDollarEnvironment === 'brace-open') {
        if (/^[A-Z_]$/u.test(character)) {
          this.#policyDollarEnvironment = 'braced';
          return;
        }
        this.#policyDollarEnvironment = 'none';
        this.#policyDollarHasContent = true;
        this.#recordPolicyCharacter(character, 'structure');
        return;
      }
      if (this.#policyDollarEnvironment === 'braced') {
        if (/^[A-Z0-9_]$/u.test(character)) return;
        this.#resetPolicyStructure();
        if (character !== '}') this.#processPolicyCharacter(character);
        return;
      }
      if (character === '$' && !this.#policyCharacterEscaped) {
        this.#policySingleDollarOpen = false;
        if (this.#policyDollarHasContent) {
          this.#rememberDollarRollback();
          this.#discardTechnicalPolicyStructure();
          this.#policyMode = 'dollar';
          this.#policyDollarOverlapEnvironment = true;
          if (this.#policyCorrectionLtr !== 0 || this.#policyCorrectionRtl !== 0) {
            this.#exactLiveAnalysisDue = true;
          }
        } else {
          this.#policyMode = 'double-dollar';
        }
      } else if (!this.#policyDollarHasContent && /^[A-Z_]$/u.test(character)) {
        this.#policyDollarEnvironment = 'unbraced';
      } else if (!this.#policyDollarHasContent && character === '{') {
        this.#policyDollarEnvironment = 'brace-open';
      } else {
        this.#policyDollarHasContent = true;
        this.#recordPolicyCharacter(character, 'structure');
      }
      return;
    }

    if (this.#policyMode === 'double-dollar') {
      if (character === '$' && !this.#policyCharacterEscaped) {
        this.#policyClosingRun += 1;
        // Until a second closing dollar arrives, batch scanning can recognize
        // a single-dollar fallback starting inside an unmatched $$ opener.
        if (this.#policyClosingRun === 1 && (this.#policyStructureLtr > 0 || this.#policyStructureRtl > 0)) {
          this.#rememberDollarRollback();
          this.#exactLiveAnalysisDue = true;
        }
        if (this.#policyClosingRun === 1) this.#policyNestedEnvironment = 'start';
        if (this.#policyClosingRun === 2) {
          this.#discardTechnicalPolicyStructure();
          this.#policyMode = 'dollar';
          this.#policyDollarOverlapEnvironment = true;
          if (this.#policyCorrectionLtr !== 0 || this.#policyCorrectionRtl !== 0) {
            this.#exactLiveAnalysisDue = true;
          }
        }
      } else {
        this.#policyClosingRun = 0;
        this.#recordPolicyCharacter(character, 'structure');
      }
      return;
    }

    if (this.#policyMode === 'paren') {
      // Until a display closer arrives, its contents retain independent
      // token semantics (URLs, acronyms, paths, etc.). Reconcile at observable
      // push boundaries rather than treating every provisional letter as prose.
      if (this.#policyMathCloser === ']') this.#exactLiveAnalysisDue = true;
      if (character === '$' && !this.#policyCharacterEscaped && (this.#policyStructureLtr > 0 || this.#policyStructureRtl > 0)) {
        this.#exactLiveAnalysisDue = true;
      }
      if (this.#policyPreviousWasSlash && character === this.#policyMathCloser) {
        this.#discardTechnicalPolicyStructure();
      } else {
        this.#recordPolicyCharacter(character, 'structure');
        this.#policyPreviousWasSlash = character === '\\' && !this.#policyCharacterEscaped;
      }
    }
  }

  #activatePolicyCommand(): void {
    if (this.#policyCommandTechnical) return;
    this.#policyCommandTechnical = true;
    this.#replayEvidence(this.#commandMark, [{ start: 0, end: Number.POSITIVE_INFINITY }]);
    this.#policyLtr -= this.#policyCommandStarterLtr;
    this.#policyRtl -= this.#policyCommandStarterRtl;
    if (this.#policyLtr + this.#policyCorrectionLtr
      + this.#policyRtl + this.#policyCorrectionRtl === 0) {
      this.#policyFirstStrong = 'neutral';
    }
    this.#refreshPolicyDirection();
  }

  #advanceQuotedCommandClassifier(character: string): boolean {
    const commandArgumentCharacter = /[@./\\A-Za-z0-9_:=+-]/u.test(character);
    if (this.#quotedCommandUrl) {
      if (!/\s/u.test(character) && !/[<>{}"']/u.test(character)) return true;
      this.#quotedCommandUrl = false;
    }
    if (this.#quotedCommandNestedCommand) {
      if (/\s/u.test(character)) {
        this.#quotedCommandNestedArgumentPrefix = '';
        this.#quotedCommandNestedArgumentUrl = false;
        this.#quotedCommandNestedArgumentHasSyntax = false;
        return true;
      }
      if (commandArgumentCharacter) {
        if (character === '=' && this.#quotedCommandNestedArgumentPrefix.startsWith('-')) {
          this.#quotedCommandNestedCommand = false;
          this.#quotedCommandNestedArgumentPrefix = '';
          this.#quotedCommandNestedArgumentUrl = false;
          return false;
        }
        if (this.#quotedCommandNestedArgumentPrefix.length < 12) {
          this.#quotedCommandNestedArgumentPrefix += character;
          // A nested command is provisional until its bounded first argument
          // becomes recognizable (e.g. `go t` is prose evidence, `go test` is not).
          this.#exactLiveAnalysisDue = true;
        }
        // Recognizable syntax can appear after the bounded verb/URL prefix.
        // Reconcile once at that transition, not at every later character of a
        // long stable path (which would repeatedly rescan the full paragraph).
        if (!this.#quotedCommandNestedArgumentHasSyntax && /[.@/:\\=]/u.test(character)) {
          this.#quotedCommandNestedArgumentHasSyntax = true;
          this.#exactLiveAnalysisDue = true;
        }
        if (/^(?:https?|ftp):\/\//iu.test(this.#quotedCommandNestedArgumentPrefix)) {
          this.#quotedCommandNestedArgumentUrl = true;
        }
        return true;
      }
      if (this.#quotedCommandNestedArgumentUrl && !/[<>{}"']/u.test(character)) return true;
      this.#quotedCommandNestedCommand = false;
    }
    if (this.#quotedCommandNestedStarter) {
      if (/\s/u.test(character)) return false;
      this.#quotedCommandNestedStarter = false;
      if (commandArgumentCharacter) {
        this.#quotedCommandNestedCommand = true;
        this.#quotedCommandNestedArgumentPrefix = character;
        this.#quotedCommandNestedArgumentUrl = false;
        this.#quotedCommandNestedArgumentHasSyntax = /[.@/:\\=]/u.test(character);
        this.#hadAdoptionEvidence = true;
        this.#exactLiveAnalysisDue = true;
        return true;
      }
    }
    if (this.#quotedCommandStableTechnicalWord) {
      if (/^[A-Za-z0-9_.-]$/u.test(character)) return true;
      this.#resetQuotedCommandWord();
    }
    if (/^[A-Za-z]$/u.test(character)) {
      if (this.#quotedCommandPendingPathSeparator) {
        this.#policyLtr -= this.#quotedCommandWordLtr;
        this.#policyStructureLtr -= this.#quotedCommandWordLtr;
        this.#quotedCommandWordLtr = 0;
        this.#quotedCommandStableTechnicalWord = true;
        this.#hadAdoptionEvidence = true;
        this.#quotedCommandPendingPathSeparator = false;
        this.#refreshPolicyDirection();
        return true;
      }
      const normalized = character.toLowerCase();
      const wasExactTechnical = this.#quotedCommandWasExactTechnicalWord;
      this.#quotedCommandDefaultTrieNode = this.#quotedCommandDefaultTrieNode?.children.get(normalized) ?? null;
      this.#quotedCommandCustomTrieNode = this.#quotedCommandCustomTrieNode?.children.get(normalized) ?? null;
      const camelCase = this.#quotedCommandPreviousLower && /^[A-Z]$/u.test(character);
      if (this.#quotedCommandPendingShapeSeparator || camelCase) {
        this.#policyLtr -= this.#quotedCommandWordLtr;
        this.#policyStructureLtr -= this.#quotedCommandWordLtr;
        this.#quotedCommandWordLtr = 0;
        this.#quotedCommandStableTechnicalWord = true;
        this.#hadAdoptionEvidence = true;
        this.#quotedCommandPendingShapeSeparator = false;
        this.#refreshPolicyDirection();
        return true;
      }
      if (/^[A-Z]$/u.test(character)) this.#quotedCommandUppercaseCount += 1;
      else this.#quotedCommandWordAllUpper = false;
      const exactTechnical = (this.#quotedCommandWordAllUpper && this.#quotedCommandUppercaseCount >= 2)
        || this.#quotedCommandDefaultTrieNode?.terminal === true
        || this.#quotedCommandCustomTrieNode?.terminal === true;
      if (exactTechnical || (wasExactTechnical && !exactTechnical)) {
        this.#exactLiveAnalysisDue = true;
      }
      this.#quotedCommandWasExactTechnicalWord = exactTechnical;
      this.#quotedCommandPreviousLower = /^[a-z]$/u.test(character);
      this.#quotedCommandWordLtr += 1;
      if (this.#quotedCommandWordText.length < 20) this.#quotedCommandWordText += character;
      return false;
    }
    if (/^[0-9_]$/u.test(character) && this.#quotedCommandWordLtr > 0) {
      this.#policyLtr -= this.#quotedCommandWordLtr;
      this.#policyStructureLtr -= this.#quotedCommandWordLtr;
      this.#quotedCommandWordLtr = 0;
      this.#quotedCommandStableTechnicalWord = true;
      this.#hadAdoptionEvidence = true;
      this.#refreshPolicyDirection();
      return true;
    }
    if (/^[.-]$/u.test(character) && this.#quotedCommandWordLtr > 0) {
      this.#quotedCommandPendingShapeSeparator = true;
      return false;
    }
    if (character === ':'
      && /^(?:https?|ftp)$/iu.test(this.#quotedCommandWordText)) {
      this.#policyLtr -= this.#quotedCommandWordLtr;
      this.#policyStructureLtr -= this.#quotedCommandWordLtr;
      this.#quotedCommandWordLtr = 0;
      this.#quotedCommandUrl = true;
      this.#hadAdoptionEvidence = true;
      this.#refreshPolicyDirection();
      return true;
    }
    if (character === '/' && this.#quotedCommandWordLtr > 0) {
      this.#quotedCommandPendingPathSeparator = true;
      this.#exactLiveAnalysisDue = true;
      return false;
    }
    if (/\s/u.test(character)
      && COMMAND_STARTERS.has(this.#quotedCommandWordText.toLowerCase())) {
      this.#quotedCommandNestedStarter = true;
    }
    if (/[@/:\\`<$]/u.test(character)) this.#exactLiveAnalysisDue = true;
    this.#resetQuotedCommandWord();
    return false;
  }

  #resetQuotedCommandWord(): void {
    this.#quotedCommandDefaultTrieNode = DEFAULT_TECHNICAL_TRIE;
    this.#quotedCommandCustomTrieNode = this.#customTechnicalTrie;
    this.#quotedCommandWordAllUpper = true;
    this.#quotedCommandUppercaseCount = 0;
    this.#quotedCommandPreviousLower = false;
    this.#quotedCommandWordLtr = 0;
    this.#quotedCommandPendingShapeSeparator = false;
    this.#quotedCommandStableTechnicalWord = false;
    this.#quotedCommandWasExactTechnicalWord = false;
    this.#quotedCommandPendingPathSeparator = false;
    this.#quotedCommandUrl = false;
    this.#quotedCommandWordText = '';
  }

  #discardTechnicalPolicyStructure(): void {
    this.#removePolicyStructureEvidence();
    this.#resetPolicyStructure();
    this.#refreshPolicyDirection();
  }

  #rememberDollarRollback(): void {
    this.#policyDollarRollback = {
      ltr: this.#policyLtr, rtl: this.#policyRtl,
      correctionLtr: this.#policyCorrectionLtr, correctionRtl: this.#policyCorrectionRtl,
      firstStrong: this.#policyFirstStrong === 'neutral' ? this.#policyStructureFirstStrong : this.#policyFirstStrong,
      direction: this.#direction, adopted: this.#adoptedDirection, hadEvidence: this.#hadAdoptionEvidence,
      evidence: this.#currentEvidence(),
      doubleDollar: this.#policyMode === 'double-dollar',
      structureLtr: this.#policyStructureLtr, structureRtl: this.#policyStructureRtl,
      structureFirstStrong: this.#policyStructureFirstStrong
    };
  }

  #removePolicyStructureEvidence(): void {
    if (this.#policyMode !== 'command') this.#replayEvidence(this.#structureMark, [{ start: 0, end: Number.POSITIVE_INFINITY }]);
    this.#policyLtr -= this.#policyStructureLtr;
    this.#policyRtl -= this.#policyStructureRtl;
    this.#policyStructureLtr = 0;
    this.#policyStructureRtl = 0;
    this.#policyStructureFirstStrong = 'neutral';
    if (this.#policyLtr + this.#policyCorrectionLtr
      + this.#policyRtl + this.#policyCorrectionRtl === 0) {
      this.#policyFirstStrong = 'neutral';
    }
    this.#refreshPolicyDirection();
  }

  #commitProvisionalPolicyStructure(): void {
    if (this.#policyFirstStrong === 'neutral' && this.#policyStructureFirstStrong !== 'neutral') {
      this.#policyFirstStrong = this.#policyStructureFirstStrong;
    }
    this.#resetPolicyStructure();
    this.#refreshPolicyDirection();
  }

  #resetPolicyToken(): void {
    this.#policyToken = '';
    this.#policyTokenLtr = 0;
    this.#policyTokenRtl = 0;
    this.#policyTokenContributionLtr = 0;
    this.#policyTokenContributionRtl = 0;
    this.#policyTokenFirstStrong = 'neutral';
    this.#policyTokenLettersOnly = true;
    this.#policyTokenHasAsciiLetter = false;
    this.#policyTokenDefaultTrieNode = DEFAULT_TECHNICAL_TRIE;
    this.#policyTokenCustomTrieNode = this.#customTechnicalTrie;
    this.#policyTokenAllUpper = true;
    this.#policyTokenUppercaseCount = 0;
    this.#policyTokenPreviousLower = false;
    this.#policyTokenCamelCase = false;
    this.#policyTokenIdentifierShape = true;
    this.#policyTokenIdentifierTechnical = false;
    this.#policyTokenAcronym = false;
    this.#policyTokenIdentifierHasShapeMarker = false;
    this.#policyTokenTrailingSeparator = false;
    this.#policyTokenPendingDotSeparator = false;
    this.#policyTokenSegmentTechnical = false;
    this.#policyTokenLastWordTechnical = false;
    this.#policyTokenStableTechnical = null;
    this.#policyTokenStableLtr = 0;
    this.#policyTokenStableRtl = 0;
    this.#policyTokenStableFirstStrong = 'neutral';
    this.#policyTokenStablePathIsOpenEnded = false;
  }

  #resetPolicyStructure(): void {
    this.#policyMode = 'plain';
    this.#policyStructureLtr = 0;
    this.#policyStructureRtl = 0;
    this.#policyStructureFirstStrong = 'neutral';
    this.#policyHtmlStage = 0;
    this.#policyHtmlValid = false;
    this.#policyDollarHasContent = false;
    this.#policyDollarEnvironment = 'none';
    this.#policyDollarOverlapEnvironment = false;
    this.#policyDollarMathAllowed = true;
    this.#policyNestedEnvironment = 'none';
    this.#policyClosingRun = 0;
    this.#policyBacktickOpeningRun = 0;
    this.#policyBacktickContentStarted = false;
    this.#policyBacktickEvidenceDiscarded = false;
    this.#policyBacktickRemainder = 0;
    this.#policyPreviousWasSlash = false;
    this.#policyCommandQuote = null;
    this.#resetQuotedCommandWord();
    this.#quotedCommandNestedStarter = false;
    this.#quotedCommandNestedCommand = false;
    this.#quotedCommandNestedArgumentPrefix = '';
    this.#quotedCommandNestedArgumentUrl = false;
    this.#quotedCommandNestedArgumentHasSyntax = false;
    this.#policyCommandInUnquotedArgument = false;
    this.#policyCommandAfterQuotedArgument = false;
    this.#policyCommandArgumentIsFlag = false;
    this.#policyCommandArgumentHasTechnicalSyntax = false;
    this.#policyCommandArgumentPrefix = '';
    this.#policyCommandProseLetters = 0;
    this.#policyCommandPreviousWasBackslash = false;
    this.#policyCommandTechnical = false;
    this.#policyCommandStarterLtr = 0;
    this.#policyCommandStarterRtl = 0;
    this.#policyCommandExecutable = '';
    this.#policyCommandPendingArgument = false;
    this.#policyCommandPreventLock = false;
    this.#policyCommandPriorFirstStrong = 'neutral';
  }
}

export function createBidiStream(options: BidiStreamOptions = {}): BidiStream {
  return new BidiStream(options);
}

/**
 * @deprecated This compatibility alias is a direction-only paragraph stream.
 * Use `createBidiMarkdownStream` from `@bidilens/markdown` for rich AST, HTML,
 * isolation, security-delta, and dirty-region updates.
 */
export function createBidiMarkdownStream(options: BidiStreamOptions = {}): BidiStream {
  return createBidiStream(options);
}
