import { classifyCharacter } from './classify.js';
import { isDefaultParagraphBoundaryCharacter } from './paragraph.js';

// A speaker who mixes languages keeps the grammar of one of them. In
// `spherocyte واضح ندارد` the nouns are English and the sentence is Persian,
// so its letters alone name the wrong base direction. These closed-class words
// are the evidence. Arabic yeh and kaf are stored in their Persian forms.

/** Finite verbs and copulas: evidence wherever they occur outside quotes. */
export const RTL_CLAUSE_WORDS = 'است هست هستند نیست نیستند بود بودند نبود شد شدند نشد باشد باشند دارد دارند ندارد ندارند داره نداره داشت چیست چیه کیست کجاست می نمی '
  + 'میشود نمیشود میشوند میشه نمیشه میکند نمیکند میکنند میکنم میکنیم میکنه میتواند نمیتواند میتوانند میتوان میدهد میدهند میگوید میخواهد میخواهم کرد کردند کنید کنیم کنم کند کنند باید '
  + 'کان کانت یکون تکون لیس لیست یمکن یجب یوجد '
  + 'יש אין היה הייתה היתה היו '
  + 'ہے ہیں تھا تھی تھے نہیں';

/** Connecting words: evidence only next to a word in an LTR script. */
export const RTL_LINK_WORDS = 'از به در با را که این آن و یا برای تا هم اما ولی اگر چون یک مثل یعنی خیلی وقتی روی بین بدون باعث '
  + 'فی من علی إلی الی عن مع هذا هذه التی الذی أن إن أو ثم هو هی لا ما کل بعد قبل ب ل ال بال لل وال '
  + 'של את על עם אל או גם כי אם זה זו הוא היא לא ו ה ב ל מ ש כ '
  + 'کا کی کے میں سے کو نے اور یہ وہ پر';

/** Persian endings written directly on an LTR word, as in `macrophageها`. */
export const RTL_SUFFIXES = 'ها های هایی هایم هایش ای ی اش ام تر ترین';

/** Function words of common LTR languages. Capitalized forms match; acronyms do not. */
export const LTR_FUNCTION_WORDS = 'a an the of to in on at by for from with and or but nor if is are was were be been am as that this these those it its he she we they you your his her our their not do does did has have had will would can could should may might must than then when while where which who what how why because into about between '
  + 'le la les des du de un une et est dans pour que qui pas sur avec il elle ce der die das und ist ein eine nicht mit von zu den dem auf im el los las del por con es una y en se di che per non sono ve bir bu ile';

const words = (value: string): ReadonlySet<string> => new Set(value.split(' '));
const CLAUSE = words(RTL_CLAUSE_WORDS);
const LINK = words(RTL_LINK_WORDS);
const SUFFIX = words(RTL_SUFFIXES);
const LTR = words(LTR_FUNCTION_WORDS);
const CLOSING_QUOTE: Readonly<Record<string, string>> = { '"': '"', "'": "'", '`': '`', '\u201c': '\u201d', '\u2018': '\u2019', '\u00ab': '\u00bb' };
/** Also written inside words: `don't`, `\u05d0\u05e8\u05d4"\u05d1`. After a letter or digit they do not open a quote. */
const INNER_QUOTE = /["']/u;
/** These also close as an apostrophe, so what they hold is dropped only once they do close. */
const SINGLE_QUOTE = /['\u2019]/u;
/** Longer than every listed word, so a word at the limit never matches. */
const MAXIMUM_WORD_LENGTH = 16;
const ZWNJ = '\u200c';
/** `a` in `x.test/a`, `to` in `path_to`: part of a token, not of a sentence. */
const JOINS_BEFORE = /[\d/\\_@.=&?#%$-]/u;
const JOINS_AFTER = /[\d/\\_@=&#$-]/u;

/** Vowel points, tatweel and ZWJ do not change which word is written. */
function isWordDecoration(codePoint: number): boolean {
  return codePoint === 0x0640 || codePoint === 0x0670 || codePoint === 0x200d
    || (codePoint >= 0x064b && codePoint <= 0x065f)
    || (codePoint >= 0x0591 && codePoint <= 0x05bd);
}

/** Reports whether a letter with its marks, or a digit, ends here. */
function endsWord(character: string): boolean {
  return character !== '' && (classifyCharacter(character) !== 'neutral' || isWordDecoration(character.codePointAt(0)!)
    || /[0-9\u0660-\u0669\u06F0-\u06F9]/u.test(character));
}

function normalizedLetter(character: string): string {
  if (character === '\u064a' || character === '\u0649') return '\u06cc';
  return character === '\u0643' ? '\u06a9' : character;
}

/**
 * Incremental evidence that a mixed block is written in an RTL language.
 * Batch analysis and streaming feed the same machine one code point at a
 * time, so the answer never depends on chunk boundaries.
 */
export class GrammarEvidence {
  #rtl = 0;
  #ltr = 0;
  #word = '';
  #script: 'ltr' | 'rtl' | null = null;
  /** The previous word was LTR, with no clause boundary since. */
  #afterLtr = false;
  /** The current RTL word touches the LTR word before it. */
  #attached = false;
  /** An RTL connecting word is waiting for a following LTR word. */
  #pendingLink = false;
  #quote = '';
  /** Evidence inside an open single quote, which may be a stray apostrophe. */
  #heldRtl = 0;
  #heldLtr = 0;
  /** A single quote has closed, unless a letter follows it as in `don\u2019t`. */
  #closing = false;
  #previous = '';
  /** The current LTR word continues a URL, path, or identifier. */
  #joined = false;

  /** A copy that a stream returns to when a token turns out to be technical. */
  clone(): GrammarEvidence {
    const copy = new GrammarEvidence();
    copy.#rtl = this.#rtl;
    copy.#ltr = this.#ltr;
    copy.#word = this.#word;
    copy.#script = this.#script;
    copy.#afterLtr = this.#afterLtr;
    copy.#attached = this.#attached;
    copy.#pendingLink = this.#pendingLink;
    copy.#quote = this.#quote;
    copy.#heldRtl = this.#heldRtl;
    copy.#heldLtr = this.#heldLtr;
    copy.#closing = this.#closing;
    copy.#previous = this.#previous;
    copy.#joined = this.#joined;
    return copy;
  }

  /** An opaque character belongs to a URL, formula, or other technical token. */
  push(character: string, opaque = false): void {
    const previous = this.#previous;
    this.#previous = character;
    const codePoint = character.codePointAt(0)!;
    if (isWordDecoration(codePoint)) return;
    if (character === ZWNJ) {
      if (this.#script === 'rtl') this.#append(character);
      return;
    }
    let script = classifyCharacter(character);
    if (this.#closing) {
      this.#closing = false;
      if (script === 'neutral') this.#closeQuote();
    }
    if (script === 'neutral') {
      this.#boundary(character, previous);
      return;
    }
    // Its letters stand for one foreign word, whatever script they are in.
    if (opaque) script = 'ltr';
    if (script !== this.#script) {
      const attached = script === 'rtl' && this.#script === 'ltr';
      this.#endWord();
      this.#script = script;
      this.#attached = attached;
      this.#joined = JOINS_BEFORE.test(previous);
      if (script === 'ltr' && this.#pendingLink) {
        this.#count('rtl');
        this.#pendingLink = false;
      }
    }
    if (opaque) this.#joined = true;
    this.#append(normalizedLetter(character));
  }

  /**
   * The answer from finished words only. While a word is still arriving its
   * first letters can spell another one, which would flip a live block briefly.
   */
  get settledRtl(): boolean {
    return this.#rtl > this.#ltr;
  }

  /** Whether the text so far, taken as complete, has RTL sentence grammar. */
  get rtl(): boolean {
    // An unclosed single quote was an apostrophe, so what it held is prose.
    const held = this.#closing ? 0 : this.#heldRtl - this.#heldLtr;
    return this.#rtl - this.#ltr + held + (this.#rtlWordCounts() ? 1 : 0) - (this.#ltrWordCounts() ? 1 : 0) > 0;
  }

  #append(character: string): void {
    if (this.#word.length < MAXIMUM_WORD_LENGTH) this.#word += character;
  }

  #count(script: 'ltr' | 'rtl'): void {
    if (SINGLE_QUOTE.test(this.#quote)) {
      if (script === 'rtl') this.#heldRtl += 1;
      else this.#heldLtr += 1;
    } else if (script === 'rtl') this.#rtl += 1;
    else this.#ltr += 1;
  }

  #closeQuote(): void {
    this.#quote = '';
    this.#heldRtl = 0;
    this.#heldLtr = 0;
  }

  /** Reports whether words here are quoted for certain. */
  #quoted(): boolean {
    return this.#quote !== '' && !SINGLE_QUOTE.test(this.#quote);
  }

  #boundary(character: string, previous: string): void {
    if (JOINS_AFTER.test(character)) this.#joined = true;
    this.#endWord();
    if (isDefaultParagraphBoundaryCharacter(character)) {
      this.#rtl += this.#heldRtl;
      this.#ltr += this.#heldLtr;
      this.#closeQuote();
      this.#afterLtr = false;
      this.#pendingLink = false;
    } else if (this.#quote && character === this.#quote) {
      if (SINGLE_QUOTE.test(character)) this.#closing = true;
      else this.#closeQuote();
    } else if (this.#quoted()) {
      return;
    } else if (!this.#quote && Object.hasOwn(CLOSING_QUOTE, character)
      && !(INNER_QUOTE.test(character) && endsWord(previous))) {
      this.#quote = CLOSING_QUOTE[character]!;
    } else if (/[.:;!?\u061b\u061f\u06d4\u2013\u2014]/u.test(character)) {
      this.#afterLtr = false;
      this.#pendingLink = false;
    }
  }

  #ltrWordCounts(): boolean {
    if (this.#script !== 'ltr' || this.#joined || this.#quoted() || this.#word === 'A') return false;
    return LTR.has(this.#word[0]!.toLowerCase() + this.#word.slice(1));
  }

  #isClauseWord(): boolean {
    return CLAUSE.has(this.#word) || /^\u0646?\u0645\u06cc\u200c./u.test(this.#word);
  }

  #rtlWordCounts(): boolean {
    if (this.#script !== 'rtl' || this.#quoted()) return false;
    return this.#isClauseWord()
      || (this.#afterLtr && LINK.has(this.#word))
      || (this.#attached && SUFFIX.has(this.#word));
  }

  #endWord(): void {
    if (this.#script === null) return;
    if (this.#script === 'ltr') {
      if (this.#ltrWordCounts()) this.#count('ltr');
      this.#afterLtr = true;
    } else {
      const counts = this.#rtlWordCounts();
      if (counts) this.#count('rtl');
      this.#pendingLink = !counts && !this.#quoted() && LINK.has(this.#word);
      this.#afterLtr = false;
    }
    this.#word = '';
    this.#script = null;
    this.#attached = false;
  }
}

/** Feeds a whole text whose sorted technical ranges are already known. */
export function pushGrammar(
  evidence: GrammarEvidence,
  text: string,
  technical: ReadonlyArray<{ start: number; end: number }> = []
): void {
  let index = 0;
  let range = 0;
  for (const character of text) {
    while (range < technical.length && index >= technical[range]!.end) range += 1;
    evidence.push(character, range < technical.length && index >= technical[range]!.start);
    index += character.length;
  }
}

/** Batch form of {@link GrammarEvidence}. */
export function hasRtlGrammar(text: string, technical: ReadonlyArray<{ start: number; end: number }> = []): boolean {
  const evidence = new GrammarEvidence();
  pushGrammar(evidence, text, technical);
  return evidence.rtl;
}
