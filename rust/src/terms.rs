//! Keeps one visible term in one isolate: `5mg`, `C++`, `37.5°C`, `f(x)`.
//! Mirrors `terms.ts` in the web core. Every position is a byte offset.

use std::ops::Range;

use crate::{Direction, classify_natural, is_paragraph_break};

/// UAX #9 BD16 also stops at 63 nested brackets.
const MAXIMUM_DEPTH: usize = 63;
/// Marks a byte that has no partner.
pub(crate) const UNPAIRED: usize = usize::MAX;

/// Symbols that hold one unspaced term together. Commas and colons do not.
const SYMBOLS: &str = "-‐‑–−+=<>≤≥≠≈~±×÷*^/\\°'’′″%٪‰_.·#$€£@&®™←↑→↓↔⇒";
const OPERATORS: &str = "+=<>≤≥≠≈~±×÷*^−&/←→↔⇐⇒⇔⟵⟶⟹";
/// Signs that may open a term before any word, and only before a number.
const WORD_PREFIX: &str = "#@$€£.°↑↓";
const NUMBER_PREFIX: &str = "±~≈<>≤≥+−-";
/// Signs that also open a number after a space, as in `< 5 MB` and `≈ 38`.
const SPACED_PREFIX: &str = "±~≈<>≤≥";
const COMPARISONS: &str = "=<>≤≥≈";
/// How many characters to look around a spaced sign.
const CONTEXT: usize = 24;
const SUFFIX: &str = "+−°′″%٪‰#®™$€£↑↓";

fn before(text: &str, index: usize) -> Option<char> {
    text[..index].chars().next_back()
}

fn at(text: &str, index: usize) -> Option<char> {
    text[index..].chars().next()
}

const fn is_blank(character: char) -> bool {
    matches!(character, ' ' | '\t')
}

const fn is_rtl_digit(character: char) -> bool {
    matches!(character, '\u{660}'..='\u{669}' | '\u{6F0}'..='\u{6F9}')
}

/// Digits, vulgar fractions, superscripts and subscripts.
const fn is_digit(character: char) -> bool {
    is_rtl_digit(character)
        || matches!(
            character,
            '0'..='9'
                | '\u{B2}'
                | '\u{B3}'
                | '\u{B9}'
                | '\u{BC}'..='\u{BE}'
                | '\u{2070}'..='\u{209C}'
                | '\u{2150}'..='\u{215F}'
        )
}

fn is_letter(character: char) -> bool {
    classify_natural(character) != Direction::Neutral
}

/// `1,000` and `10:30` hold together; a comma or colon elsewhere separates.
fn is_tight(text: &str, index: usize, character: char) -> bool {
    SYMBOLS.contains(character)
        || is_digit(character)
        || (matches!(character, ',' | ':' | '\u{66B}' | '\u{66C}')
            && before(text, index).is_some_and(is_digit)
            && at(text, index + character.len_utf8()).is_some_and(is_digit))
}

/// Partner offset of every bracket and quotation mark within a paragraph.
/// Returns `None` when the text has no pair.
pub(crate) fn paired_marks(text: &str) -> Option<Vec<usize>> {
    let mut partner: Option<Vec<usize>> = None;
    let mut link = |open: usize, close: usize| {
        let marks = partner.get_or_insert_with(|| vec![UNPAIRED; text.len()]);
        marks[open] = close;
        marks[close] = open;
    };
    let mut stack: Vec<(usize, char)> = Vec::new();
    let mut quote = None;
    for (index, character) in text.char_indices() {
        let opener = match character {
            ')' => '(',
            ']' => '[',
            '}' => '{',
            '”' => '“',
            '(' | '[' | '{' | '“' => {
                if stack.len() < MAXIMUM_DEPTH {
                    stack.push((index, character));
                }
                continue;
            }
            '"' => {
                if let Some(open) = quote.take() {
                    link(open, index);
                } else {
                    quote = Some(index);
                }
                continue;
            }
            _ => {
                if is_paragraph_break(character) {
                    stack.clear();
                    quote = None;
                }
                continue;
            }
        };
        if let Some(depth) = stack.iter().rposition(|(_, mark)| *mark == opener) {
            link(stack[depth].0, index);
            stack.truncate(depth);
        }
    }
    partner
}

/// `1.API` or `۱-API` at the start of a paragraph is a list item, not one term.
fn ends_list_marker(text: &str, mark: usize) -> bool {
    let is_marker_digit: fn(char) -> bool = match at(text, mark) {
        Some('.') => is_digit,
        Some('-') => is_rtl_digit,
        _ => return false,
    };
    let mut characters = text[..mark].chars().rev().peekable();
    let mut digits = 0;
    while digits < 3
        && characters
            .next_if(|value| is_marker_digit(*value))
            .is_some()
    {
        digits += 1;
    }
    if digits == 0 {
        return false;
    }
    let mut blanks = 0;
    while blanks < 3 && characters.next_if(|value| is_blank(*value)).is_some() {
        blanks += 1;
    }
    characters.next().is_none_or(is_paragraph_break)
}

fn opens_term(text: &str, index: usize) -> bool {
    let mut characters = text[index..].chars();
    let (Some(mark), Some(next)) = (characters.next(), characters.next()) else {
        return false;
    };
    if WORD_PREFIX.contains(mark) {
        return is_digit(next) || is_letter(next);
    }
    NUMBER_PREFIX.contains(mark)
        && (is_digit(next)
            || next == '='
            || (NUMBER_PREFIX.contains(next)
                && (next == mark || characters.next().is_some_and(is_digit))))
}

/// Also a no-break space, unlike `is_blank`.
const fn is_space(character: char) -> bool {
    matches!(character, ' ' | '\t' | '\u{A0}' | '\u{202F}')
}

const fn is_plain_digit(character: char) -> bool {
    character.is_ascii_digit() || is_rtl_digit(character)
}

/// Reports whether only blanks precede `index` in its paragraph.
fn opens_paragraph(text: &str, index: usize) -> bool {
    text[..index]
        .chars()
        .rev()
        .find(|character| !is_space(*character))
        .is_none_or(is_paragraph_break)
}

/// `5`, `-5`, `$5` or `-$5`.
fn starts_number(text: &str, index: usize) -> bool {
    let mut characters = text[index..].chars().peekable();
    characters.next_if(|value| matches!(value, '+' | '-' | '−'));
    characters.next_if(|value| matches!(value, '$' | '€' | '£'));
    characters.next().is_some_and(is_plain_digit)
}

/// Start of the term that `start` belongs to, with a spaced sign such as `< 5`.
pub(crate) fn term_start(text: &str, start: usize, limit: usize) -> usize {
    let first = unspaced_start(text, start, limit);
    let mut characters = text[limit..first].char_indices().rev().peekable();
    let mut blanks = 0;
    while blanks < 2 && characters.next_if(|(_, value)| is_space(*value)).is_some() {
        blanks += 1;
    }
    let Some((offset, sign)) = characters.next() else {
        return first;
    };
    let index = limit + offset;
    if blanks == 0
        || !SPACED_PREFIX.contains(sign)
        || !starts_number(text, first)
        || before(text, index).is_some_and(|value| {
            !is_space(value) && !is_paragraph_break(value) && !"([{:".contains(value)
        })
    {
        return first;
    }
    // A Markdown quotation: `> 5 people`.
    if sign == '>' && opens_paragraph(text, index) {
        first
    } else {
        index
    }
}

fn unspaced_start(text: &str, start: usize, limit: usize) -> usize {
    let mut first = start;
    while first > limit {
        let Some(character) = before(text, first) else {
            break;
        };
        let index = first - character.len_utf8();
        if !is_tight(text, index, character) {
            break;
        }
        first = index;
    }
    // The previous isolate touches this one; joining them settles the gap.
    if first == start || (first == limit && limit > 0) {
        return start;
    }
    if !before(text, first).is_some_and(is_letter) && opens_term(text, first) {
        return first;
    }
    let Some(offset) = text[first..start].find(is_digit) else {
        return start;
    };
    first += offset;
    let digits = text[first..start]
        .find(|character: char| !is_digit(character))
        .map_or(start, |length| first + length);
    if digits + 1 == start && ends_list_marker(text, digits) {
        start
    } else {
        first
    }
}

/// End of the unspaced term that `end` belongs to.
pub(crate) fn term_end(text: &str, end: usize, limit: usize) -> usize {
    let mut last = end;
    for (offset, character) in text[end..limit].char_indices() {
        if !is_tight(text, end + offset, character) {
            break;
        }
        last = end + offset + character.len_utf8();
    }
    if last == end || (last == limit && limit < text.len()) {
        return end;
    }
    let mut next = at(text, last);
    for (offset, character) in text[end..last].char_indices().rev() {
        if is_digit(character) || (SUFFIX.contains(character) && !next.is_some_and(is_letter)) {
            return end + offset + character.len_utf8();
        }
        next = Some(character);
    }
    end
}

/// A name of one letter, as in `x - 1`.
fn is_name(text: &str, index: usize) -> bool {
    let mut characters = text[index..].chars();
    characters
        .next()
        .is_some_and(|value| value.is_ascii_alphabetic())
        && !characters
            .next()
            .is_some_and(|value| is_letter(value) || is_digit(value))
}

/// The bracket before `end` closes an argument list, as in `f(x)`.
fn closes_call(text: &str, end: usize) -> bool {
    let Some(inside) = text[..end].strip_suffix(')') else {
        return false;
    };
    let open = inside
        .char_indices()
        .rev()
        .take(CONTEXT - 2)
        .find(|(_, value)| {
            matches!(value, '(' | ')') || is_space(*value) || is_paragraph_break(*value)
        });
    open.is_some_and(|(index, value)| {
        value == '(' && before(text, index).is_some_and(|value| is_letter(value) || is_digit(value))
    })
}

/// An equals sign or comparison follows the operand at `index`.
fn is_compared(text: &str, index: usize) -> bool {
    let mut characters = text[index..].chars().take(CONTEXT).peekable();
    while let Some(value) =
        characters.next_if(|value| !is_space(*value) && !is_paragraph_break(*value))
    {
        if COMPARISONS.contains(value) {
            return true;
        }
    }
    while characters.next_if(|value| is_space(*value)).is_some() {}
    characters
        .next()
        .is_some_and(|value| COMPARISONS.contains(value))
}

/// `3 - 4 = -1`, `16 - 32`, `5 : 1` and `x - 1`. A spaced hyphen or colon is
/// also prose punctuation, so both sides must be numbers or one-letter names.
fn joins_operands(text: &str, start: usize, end: usize, mark: char) -> bool {
    let is_ratio = mark == ':';
    let follows = if is_ratio {
        at(text, end).is_some_and(is_plain_digit)
    } else {
        starts_number(text, end) || is_name(text, end)
    };
    if !follows {
        return false;
    }
    if !is_ratio && closes_call(text, start) {
        return true;
    }
    let head = &text[..start];
    let mut first = head.trim_end_matches(is_digit).len();
    let digits = head[first..].chars().count();
    if digits == 0 {
        let mut characters = head.chars().rev();
        let named = characters
            .next()
            .is_some_and(|value| value.is_ascii_alphabetic())
            && !characters
                .next()
                .is_some_and(|value| is_letter(value) || is_digit(value));
        if is_ratio || !named {
            return false;
        }
        first -= 1;
    }
    // `1 - 5 people` can be item 1 of a list; `3 - 4 = -1` cannot.
    digits > 3 || !opens_paragraph(text, first) || is_compared(text, end)
}

/// Takes in a bracket whose partner the term already holds, as in
/// `(021) 1234567`, and an empty argument list, as in `API()`.
pub(crate) fn include_brackets(
    text: &str,
    term: &mut Range<usize>,
    pairs: &[usize],
    from: usize,
    limit: usize,
) {
    // Every bracket is one byte except the curly quotation marks.
    if term.start > from {
        if let Some(mark) = before(text, term.start) {
            let index = term.start - mark.len_utf8();
            if index >= from && term.contains(&pairs[index]) {
                term.start = index;
            }
        }
    }
    if term.end < limit && term.contains(&pairs[term.end]) {
        term.end += at(text, term.end).map_or(1, char::len_utf8);
    }
    while term.end < limit && matches!(at(text, term.end), Some('(' | '[')) {
        let close = pairs[term.end];
        if close == UNPAIRED
            || close < term.end
            || close >= limit
            || text[term.end..close].chars().any(is_letter)
        {
            return;
        }
        term.end = close + 1;
    }
}

/// Reports whether the text between two LTR isolates belongs to one expression.
pub(crate) fn joins_terms(text: &str, start: usize, end: usize) -> bool {
    let gap = &text[start..end];
    let trimmed = gap.trim_matches(is_blank);
    let mut characters = trimmed.chars();
    if let (Some(operator), None) = (characters.next(), characters.next()) {
        if OPERATORS.contains(operator) {
            return true;
        }
    }
    if matches!(
        trimmed,
        "==" | "<=" | ">=" | "!=" | "->" | "<-" | "=>" | "&&" | "||"
    ) {
        return true;
    }
    let spaced = gap.starts_with(is_blank) && gap.ends_with(is_blank);
    let mut characters = trimmed.chars();
    if let (true, Some(mark @ ('-' | '–' | ':')), None) =
        (spaced, characters.next(), characters.next())
    {
        return joins_operands(text, start, end, mark);
    }
    // `example.com/path?x=1`
    if gap == "?" {
        return true;
    }
    if gap.is_empty() || trimmed.len() != gap.len() {
        return false;
    }
    if gap.len() == 1 && ends_list_marker(text, start) {
        return false;
    }
    gap.char_indices()
        .all(|(offset, character)| is_tight(text, start + offset, character))
}
