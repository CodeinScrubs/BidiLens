//! Evidence that a mixed block is written in an RTL language although its LTR
//! letters outnumber the RTL ones. Mirrors `packages/core/src/grammar.ts`.

use crate::generated::grammar_words::{LTR_FUNCTION, RTL_CLAUSE, RTL_LINK, RTL_SUFFIX};
use crate::{Direction, TechnicalTokenRange, classify_natural};

/// Longer than every listed word, so a word at the limit never matches.
const MAXIMUM_WORD_LENGTH: usize = 16;

#[derive(Default)]
struct GrammarEvidence {
    word: String,
    length: usize,
    rtl: usize,
    ltr: usize,
    script: Direction,
    after_ltr: bool,
    attached: bool,
    pending_link: bool,
    quote: Option<char>,
    /// Evidence inside an open single quote, which may be a stray apostrophe.
    held_rtl: usize,
    held_ltr: usize,
    closing: bool,
    previous: Option<char>,
    joined: bool,
}

/// `a` in `x.test/a`, `to` in `path_to`: part of a token, not of a sentence.
fn joins_before(character: char) -> bool {
    joins_after(character) || matches!(character, '.' | '?' | '%')
}

fn joins_after(character: char) -> bool {
    matches!(
        character,
        '0'..='9' | '/' | '\\' | '_' | '@' | '=' | '&' | '#' | '$' | '-'
    )
}

const fn is_word_decoration(character: char) -> bool {
    matches!(
        character,
        '\u{0640}'
            | '\u{0670}'
            | '\u{200d}'
            | '\u{064b}'..='\u{065f}'
            | '\u{0591}'..='\u{05bd}'
    )
}

/// Reports whether a letter with its marks, or a digit, ends here.
fn ends_word(character: char) -> bool {
    matches!(character, '0'..='9' | '\u{0660}'..='\u{0669}' | '\u{06f0}'..='\u{06f9}')
        || is_word_decoration(character)
        || classify_natural(character) != Direction::Neutral
}

fn closing_quote(character: char, before: Option<char>) -> Option<char> {
    match character {
        // Also written inside words: `don't`, and Hebrew abbreviations.
        '"' | '\'' => (!before.is_some_and(ends_word)).then_some(character),
        '`' => Some(character),
        '\u{201c}' => Some('\u{201d}'),
        '\u{2018}' => Some('\u{2019}'),
        '\u{ab}' => Some('\u{bb}'),
        _ => None,
    }
}

fn listed(words: &[&str], word: &str) -> bool {
    words.binary_search(&word).is_ok()
}

pub(crate) fn has_rtl_grammar(text: &str, technical: &[TechnicalTokenRange]) -> bool {
    let mut evidence = GrammarEvidence::default();
    let mut ranges = technical.iter().map(|token| &token.byte_range).peekable();
    for (index, character) in text.char_indices() {
        while ranges.next_if(|range| index >= range.end).is_some() {}
        let opaque = ranges.peek().is_some_and(|range| index >= range.start);
        evidence.push(character, opaque);
    }
    evidence.end_word();
    // An unclosed single quote was an apostrophe, so what it held is prose.
    if !evidence.closing {
        evidence.release_held();
    }
    evidence.rtl > evidence.ltr
}

impl GrammarEvidence {
    /// An opaque character belongs to a URL, formula, or other technical token.
    fn push(&mut self, character: char, opaque: bool) {
        let before = self.previous.replace(character);
        // Vowel points, tatweel and ZWJ do not change which word is written.
        if is_word_decoration(character) {
            return;
        }
        if character == '\u{200c}' {
            if self.script == Direction::Rtl {
                self.append(character);
            }
            return;
        }
        let mut direction = classify_natural(character);
        if self.closing {
            self.closing = false;
            if direction == Direction::Neutral {
                self.close_quote();
            }
        }
        if direction == Direction::Neutral {
            self.boundary(character, before);
            return;
        }
        // Its letters stand for one foreign word, whatever script they are in.
        if opaque {
            direction = Direction::Ltr;
        }
        if direction != self.script {
            let touches = direction == Direction::Rtl && self.script == Direction::Ltr;
            self.end_word();
            self.script = direction;
            self.attached = touches;
            self.joined = before.is_some_and(joins_before);
            if direction == Direction::Ltr && self.pending_link {
                self.count(Direction::Rtl);
                self.pending_link = false;
            }
        }
        if opaque {
            self.joined = true;
        }
        self.append(match character {
            '\u{064a}' | '\u{0649}' => '\u{06cc}',
            '\u{0643}' => '\u{06a9}',
            _ => character,
        });
    }

    fn append(&mut self, character: char) {
        if self.length < MAXIMUM_WORD_LENGTH {
            self.word.push(character);
            self.length += 1;
        }
    }

    fn end_clause(&mut self) {
        self.after_ltr = false;
        self.pending_link = false;
    }

    fn is_single_quote(&self) -> bool {
        matches!(self.quote, Some('\'' | '\u{2019}'))
    }

    fn quoted(&self) -> bool {
        self.quote.is_some() && !self.is_single_quote()
    }

    fn count(&mut self, direction: Direction) {
        let total = match (self.is_single_quote(), direction == Direction::Rtl) {
            (true, true) => &mut self.held_rtl,
            (true, false) => &mut self.held_ltr,
            (false, true) => &mut self.rtl,
            (false, false) => &mut self.ltr,
        };
        *total += 1;
    }

    fn close_quote(&mut self) {
        self.quote = None;
        self.held_rtl = 0;
        self.held_ltr = 0;
    }

    fn release_held(&mut self) {
        self.rtl += self.held_rtl;
        self.ltr += self.held_ltr;
        self.close_quote();
    }

    fn boundary(&mut self, character: char, before: Option<char>) {
        if joins_after(character) {
            self.joined = true;
        }
        self.end_word();
        if matches!(
            character,
            '\n' | '\r' | '\u{85}' | '\u{1c}' | '\u{1d}' | '\u{1e}' | '\u{2029}'
        ) {
            self.release_held();
            self.end_clause();
        } else if self.quote == Some(character) {
            // An apostrophe does not close: `don’t` goes on with a letter.
            if self.is_single_quote() {
                self.closing = true;
            } else {
                self.close_quote();
            }
        } else if !self.quoted() {
            let opened = closing_quote(character, before).filter(|_| self.quote.is_none());
            if opened.is_some() {
                self.quote = opened;
            } else if matches!(
                character,
                '.' | ':'
                    | ';'
                    | '!'
                    | '?'
                    | '\u{061b}'
                    | '\u{061f}'
                    | '\u{06d4}'
                    | '\u{2013}'
                    | '\u{2014}'
            ) {
                self.end_clause();
            }
        }
    }

    fn ltr_word_counts(&self) -> bool {
        if self.quoted() || self.joined || self.word == "A" {
            return false;
        }
        let mut word = self.word.clone();
        if let Some(first) = word.get_mut(0..1) {
            first.make_ascii_lowercase();
        }
        listed(LTR_FUNCTION, &word)
    }

    fn rtl_word_counts(&self) -> bool {
        if self.quoted() {
            return false;
        }
        let word = self.word.as_str();
        let verb = word
            .strip_prefix('\u{0646}')
            .unwrap_or(word)
            .strip_prefix("\u{0645}\u{06cc}\u{200c}");
        verb.is_some_and(|stem| !stem.is_empty())
            || listed(RTL_CLAUSE, word)
            || (self.after_ltr && listed(RTL_LINK, word))
            || (self.attached && listed(RTL_SUFFIX, word))
    }

    fn end_word(&mut self) {
        match self.script {
            Direction::Neutral => return,
            Direction::Ltr => {
                if self.ltr_word_counts() {
                    self.count(Direction::Ltr);
                }
                self.after_ltr = true;
            }
            Direction::Rtl => {
                let counts = self.rtl_word_counts();
                if counts {
                    self.count(Direction::Rtl);
                }
                self.pending_link = !counts && !self.quoted() && listed(RTL_LINK, &self.word);
                self.after_ltr = false;
            }
        }
        self.word.clear();
        self.length = 0;
        self.script = Direction::Neutral;
        self.attached = false;
    }
}
