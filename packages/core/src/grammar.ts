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
const CLOSING_QUOTE: Readonly<Record<string, string>> = { '"': '"', '`': '`', '\u201c': '\u201d', '\u00ab': '\u00bb' };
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
  #previous = '';
  /** The current LTR word continues a URL, path, or identifier. */
  #joined = false;

  push(character: string): void {
    const previous = this.#previous;
    this.#previous = character;
    const codePoint = character.codePointAt(0)!;
    if (isWordDecoration(codePoint)) return;
    if (character === ZWNJ) {
      if (this.#script === 'rtl') this.#append(character);
      return;
    }
    const script = classifyCharacter(character);
    if (script === 'neutral') {
      this.#boundary(character);
      return;
    }
    if (script !== this.#script) {
      const attached = script === 'rtl' && this.#script === 'ltr';
      this.#endWord();
      this.#script = script;
      this.#attached = attached;
      this.#joined = JOINS_BEFORE.test(previous);
      if (script === 'ltr' && this.#pendingLink) {
        this.#rtl += 1;
        this.#pendingLink = false;
      }
    }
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
    return this.#rtl + (this.#rtlWordCounts() ? 1 : 0) > this.#ltr + (this.#ltrWordCounts() ? 1 : 0);
  }

  #append(character: string): void {
    if (this.#word.length < MAXIMUM_WORD_LENGTH) this.#word += character;
  }

  #boundary(character: string): void {
    if (JOINS_AFTER.test(character)) this.#joined = true;
    this.#endWord();
    if (isDefaultParagraphBoundaryCharacter(character)) {
      this.#quote = '';
      this.#afterLtr = false;
      this.#pendingLink = false;
    } else if (this.#quote) {
      if (character === this.#quote) this.#quote = '';
    } else if (Object.hasOwn(CLOSING_QUOTE, character)) {
      this.#quote = CLOSING_QUOTE[character]!;
    } else if (/[.:;!?\u061b\u061f\u06d4\u2013\u2014]/u.test(character)) {
      this.#afterLtr = false;
      this.#pendingLink = false;
    }
  }

  #ltrWordCounts(): boolean {
    if (this.#script !== 'ltr' || this.#joined || this.#quote || this.#word === 'A') return false;
    return LTR.has(this.#word[0]!.toLowerCase() + this.#word.slice(1));
  }

  #isClauseWord(): boolean {
    return CLAUSE.has(this.#word) || /^\u0646?\u0645\u06cc\u200c./u.test(this.#word);
  }

  #rtlWordCounts(): boolean {
    if (this.#script !== 'rtl' || this.#quote) return false;
    return this.#isClauseWord()
      || (this.#afterLtr && LINK.has(this.#word))
      || (this.#attached && SUFFIX.has(this.#word));
  }

  #endWord(): void {
    if (this.#script === null) return;
    if (this.#script === 'ltr') {
      if (this.#ltrWordCounts()) this.#ltr += 1;
      this.#afterLtr = true;
    } else {
      const counts = this.#rtlWordCounts();
      if (counts) this.#rtl += 1;
      this.#pendingLink = !counts && !this.#quote && LINK.has(this.#word);
      this.#afterLtr = false;
    }
    this.#word = '';
    this.#script = null;
    this.#attached = false;
  }
}

/** Batch form of {@link GrammarEvidence}. */
export function hasRtlGrammar(text: string): boolean {
  const evidence = new GrammarEvidence();
  for (const character of text) evidence.push(character);
  return evidence.rtl;
}
