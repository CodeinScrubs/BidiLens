//! Evidence that a mixed block is written in an RTL language although its LTR
//! letters outnumber the RTL ones. Mirrors `packages/core/src/grammar.ts`.

use crate::generated::grammar_words::{LTR_FUNCTION, RTL_CLAUSE, RTL_LINK, RTL_SUFFIX};
use crate::{Direction, classify_natural};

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

fn listed(words: &[&str], word: &str) -> bool {
    words.binary_search(&word).is_ok()
}

pub(crate) fn has_rtl_grammar(text: &str) -> bool {
    let mut evidence = GrammarEvidence::default();
    for character in text.chars() {
        evidence.push(character);
    }
    evidence.end_word();
    evidence.rtl > evidence.ltr
}

impl GrammarEvidence {
    fn push(&mut self, character: char) {
        let before = self.previous.replace(character);
        match character {
            // Vowel points, tatweel and ZWJ do not change which word is written.
            '\u{0640}'
            | '\u{0670}'
            | '\u{200d}'
            | '\u{064b}'..='\u{065f}'
            | '\u{0591}'..='\u{05bd}' => return,
            '\u{200c}' => {
                if self.script == Direction::Rtl {
                    self.append(character);
                }
                return;
            }
            _ => {}
        }
        let direction = classify_natural(character);
        if direction == Direction::Neutral {
            self.boundary(character);
            return;
        }
        if direction != self.script {
            let touches = direction == Direction::Rtl && self.script == Direction::Ltr;
            self.end_word();
            self.script = direction;
            self.attached = touches;
            self.joined = before.is_some_and(joins_before);
            if direction == Direction::Ltr && self.pending_link {
                self.rtl += 1;
                self.pending_link = false;
            }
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

    fn boundary(&mut self, character: char) {
        if joins_after(character) {
            self.joined = true;
        }
        self.end_word();
        if matches!(
            character,
            '\n' | '\r' | '\u{85}' | '\u{1c}' | '\u{1d}' | '\u{1e}' | '\u{2029}'
        ) {
            self.quote = None;
            self.end_clause();
        } else if let Some(closer) = self.quote {
            if character == closer {
                self.quote = None;
            }
        } else {
            match character {
                '"' | '`' => self.quote = Some(character),
                '\u{201c}' => self.quote = Some('\u{201d}'),
                '\u{ab}' => self.quote = Some('\u{bb}'),
                '.' | ':' | ';' | '!' | '?' | '\u{061b}' | '\u{061f}' | '\u{06d4}' | '\u{2013}'
                | '\u{2014}' => self.end_clause(),
                _ => {}
            }
        }
    }

    fn ltr_word_counts(&self) -> bool {
        if self.quote.is_some() || self.joined || self.word == "A" {
            return false;
        }
        let mut word = self.word.clone();
        if let Some(first) = word.get_mut(0..1) {
            first.make_ascii_lowercase();
        }
        listed(LTR_FUNCTION, &word)
    }

    fn rtl_word_counts(&self) -> bool {
        if self.quote.is_some() {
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
                    self.ltr += 1;
                }
                self.after_ltr = true;
            }
            Direction::Rtl => {
                let counts = self.rtl_word_counts();
                if counts {
                    self.rtl += 1;
                }
                self.pending_link =
                    !counts && self.quote.is_none() && listed(RTL_LINK, &self.word);
                self.after_ltr = false;
            }
        }
        self.word.clear();
        self.length = 0;
        self.script = Direction::Neutral;
        self.attached = false;
    }
}
