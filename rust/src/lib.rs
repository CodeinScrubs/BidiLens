//! Standards-first bidirectional text analysis for native Rust applications.
//!
//! BidiLens selects semantic paragraph direction and inline isolation metadata.
//! The host renderer remains responsible for Unicode Bidirectional Algorithm
//! layout, shaping, cursor movement, selection, and font fallback.

mod grammar;
mod security;
mod technical;
mod terms;

pub mod generated;

use std::ops::Range;

pub use security::{
    BidiControlCategory, BidiControlFinding, BidiControlRisk, SecurityFinding, SecurityReport,
    scan_bidi_security,
};
use technical::is_plain_number;
pub use technical::{TechnicalTokenKind, TechnicalTokenRange, find_technical_token_ranges};
use terms::{UNPAIRED, include_brackets, joins_terms, paired_marks, term_end, term_start};

/// Logical base direction. `Neutral` is intentionally unresolved.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum Direction {
    Ltr,
    Rtl,
    #[default]
    Neutral,
}

/// Policy used to select a block's base direction.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum DetectionStrategy {
    /// Natural-language majority after excluding technical tokens.
    #[default]
    ContentMajority,
    /// Literal first Unicode bidi-strong character, like `dir="auto"`.
    FirstStrong,
    /// Alias for a strict first-strong UAX #9 base-direction decision.
    StrictUax9,
    /// Resolve to the host's inherited direction.
    Inherit,
    /// Force LTR semantic direction.
    Ltr,
    /// Force RTL semantic direction.
    Rtl,
}

/// Whether BidiLens should preserve the no-op fast path or always annotate.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum Intervention {
    #[default]
    Auto,
    Always,
}

/// Validated analysis configuration.
#[derive(Clone, Debug, PartialEq)]
pub struct AnalysisOptions {
    pub strategy: DetectionStrategy,
    pub fallback: Direction,
    pub inherited_direction: Direction,
    pub minimum_strong_characters: usize,
    pub majority_threshold: f64,
    pub exclude_technical_tokens: bool,
    /// Explicit policy override. None preserves legacy strategy-aware defaults.
    pub technical_token_exclusion: Option<bool>,
    pub technical_identifiers: Vec<String>,
    pub intervention: Intervention,
}

impl Default for AnalysisOptions {
    fn default() -> Self {
        Self {
            strategy: DetectionStrategy::ContentMajority,
            fallback: Direction::Neutral,
            inherited_direction: Direction::Ltr,
            minimum_strong_characters: 1,
            majority_threshold: 0.5,
            exclude_technical_tokens: true,
            technical_token_exclusion: None,
            technical_identifiers: Vec::new(),
            intervention: Intervention::Auto,
        }
    }
}

impl AnalysisOptions {
    /// Select an explicit exclusion policy, including in first-strong modes.
    #[must_use]
    pub fn with_technical_token_exclusion(mut self, exclude: bool) -> Self {
        self.technical_token_exclusion = Some(exclude);
        self
    }

    fn excludes_technical_tokens(&self) -> bool {
        self.technical_token_exclusion.unwrap_or(
            self.exclude_technical_tokens && self.strategy == DetectionStrategy::ContentMajority,
        )
    }

    /// Rejects ambiguous or nonsensical host configuration.
    pub fn validate(&self) -> Result<(), OptionsError> {
        if self.inherited_direction == Direction::Neutral {
            return Err(OptionsError::NeutralInheritedDirection);
        }
        if self.minimum_strong_characters == 0 {
            return Err(OptionsError::ZeroMinimumStrongCharacters);
        }
        if !(0.5..=1.0).contains(&self.majority_threshold) {
            return Err(OptionsError::InvalidMajorityThreshold);
        }
        Ok(())
    }
}

/// Invalid analysis configuration.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum OptionsError {
    NeutralInheritedDirection,
    NeutralBlockDirection,
    ZeroMinimumStrongCharacters,
    InvalidMajorityThreshold,
}

impl std::fmt::Display for OptionsError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let message = match self {
            Self::NeutralInheritedDirection => "inherited_direction must resolve to LTR or RTL",
            Self::NeutralBlockDirection => "block direction must resolve to LTR or RTL",
            Self::ZeroMinimumStrongCharacters => "minimum_strong_characters must be at least one",
            Self::InvalidMajorityThreshold => "majority_threshold must be between 0.5 and 1.0",
        };
        formatter.write_str(message)
    }
}

impl std::error::Error for OptionsError {}

/// Half-open offsets in Rust bytes, UTF-16 code units, and Unicode scalar values.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SourceRange {
    pub bytes: Range<usize>,
    pub utf16: Range<usize>,
    pub code_points: Range<usize>,
}

/// Natural-language strong-character totals.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct StrongCharacterCounts {
    pub ltr: usize,
    pub rtl: usize,
}

impl StrongCharacterCounts {
    #[must_use]
    pub const fn total(self) -> usize {
        self.ltr + self.rtl
    }
}

/// Immutable per-paragraph evidence.
#[derive(Clone, Debug, PartialEq)]
pub struct ParagraphAnalysis {
    pub text: String,
    pub source_range: SourceRange,
    pub direction: Direction,
    pub first_strong: Direction,
    pub confidence: f64,
    pub counts: StrongCharacterCounts,
}

/// Semantic inline isolation kind.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum IsolationKind {
    Code,
    Url,
    Email,
    Path,
    Version,
    Hash,
    Identifier,
    Number,
    Command,
    Math,
    Html,
    OppositeDirectionRun,
}

impl From<TechnicalTokenKind> for IsolationKind {
    fn from(value: TechnicalTokenKind) -> Self {
        match value {
            TechnicalTokenKind::Code => Self::Code,
            TechnicalTokenKind::Url => Self::Url,
            TechnicalTokenKind::Email => Self::Email,
            TechnicalTokenKind::Path => Self::Path,
            TechnicalTokenKind::Version => Self::Version,
            TechnicalTokenKind::Hash => Self::Hash,
            TechnicalTokenKind::Identifier => Self::Identifier,
            TechnicalTokenKind::Number => Self::Number,
            TechnicalTokenKind::Command => Self::Command,
            TechnicalTokenKind::Math => Self::Math,
            TechnicalTokenKind::Html => Self::Html,
        }
    }
}

/// A display-only isolation plan. The source text itself is never rewritten.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct InlineIsolation {
    pub text: String,
    pub direction: Direction,
    pub source_range: SourceRange,
    pub kind: IsolationKind,
}

/// Full immutable analysis result.
#[derive(Clone, Debug, PartialEq)]
pub struct Analysis {
    pub text: String,
    pub direction: Direction,
    pub resolved_direction: Direction,
    pub first_strong: Direction,
    pub raw_first_strong: Direction,
    pub confidence: f64,
    pub counts: StrongCharacterCounts,
    pub raw_counts: StrongCharacterCounts,
    pub paragraphs: Vec<ParagraphAnalysis>,
    pub mixed: bool,
    pub intervention_required: bool,
    pub technical_tokens: Vec<TechnicalTokenRange>,
    pub isolations: Vec<InlineIsolation>,
    pub security: SecurityReport,
}

fn in_ranges(code_point: u32, ranges: &[(u32, u32)]) -> bool {
    ranges
        .binary_search_by(|(start, end)| {
            if code_point < *start {
                std::cmp::Ordering::Greater
            } else if code_point > *end {
                std::cmp::Ordering::Less
            } else {
                std::cmp::Ordering::Equal
            }
        })
        .is_ok()
}

/// Returns the Unicode Bidi_Class strong direction, including directional marks.
#[must_use]
pub fn classify_bidi_strong(character: char) -> Direction {
    let code_point = u32::from(character);
    if in_ranges(code_point, generated::NON_STRONG_BIDI_RANGES) {
        Direction::Neutral
    } else if in_ranges(code_point, generated::RTL_BIDI_RANGES) {
        Direction::Rtl
    } else {
        Direction::Ltr
    }
}

/// Classifies natural-language letters; numbers and punctuation remain neutral.
#[must_use]
pub fn classify_natural(character: char) -> Direction {
    if in_ranges(u32::from(character), generated::NATURAL_LETTER_RANGES) {
        classify_bidi_strong(character)
    } else {
        Direction::Neutral
    }
}

fn is_combining_mark(character: char) -> bool {
    in_ranges(u32::from(character), generated::COMBINING_MARK_RANGES)
}

/// Converts ordered byte ranges to UTF-16 and code point offsets in one pass.
struct SourceCursor<'a> {
    text: &'a str,
    byte: usize,
    utf16: usize,
    code_points: usize,
}

impl<'a> SourceCursor<'a> {
    fn new(text: &'a str) -> Self {
        Self {
            text,
            byte: 0,
            utf16: 0,
            code_points: 0,
        }
    }

    fn advance(&mut self, byte: usize) {
        for character in self.text[self.byte..byte].chars() {
            self.utf16 += character.len_utf16();
            self.code_points += 1;
        }
        self.byte = byte;
    }

    /// Ranges must be passed in source order and must not overlap.
    fn source_range(&mut self, bytes: Range<usize>) -> SourceRange {
        self.advance(bytes.start);
        let (utf16, code_points) = (self.utf16, self.code_points);
        self.advance(bytes.end);
        SourceRange {
            bytes,
            utf16: utf16..self.utf16,
            code_points: code_points..self.code_points,
        }
    }
}

#[derive(Clone, Debug)]
struct CountResult {
    counts: StrongCharacterCounts,
    first_strong: Direction,
    technical_tokens: Vec<TechnicalTokenRange>,
}

fn count_strong(text: &str, options: &AnalysisOptions, exclude_technical: bool) -> CountResult {
    let technical_tokens = if exclude_technical {
        find_technical_token_ranges(text, &options.technical_identifiers)
    } else {
        Vec::new()
    };
    let strict = matches!(
        options.strategy,
        DetectionStrategy::FirstStrong | DetectionStrategy::StrictUax9
    );
    let mut counts = StrongCharacterCounts::default();
    let mut first_strong = Direction::Neutral;
    let mut token_index = 0;
    let mut isolate_depth: usize = 0;
    for (byte_index, character) in text.char_indices() {
        if options.strategy == DetectionStrategy::StrictUax9 {
            match character {
                '\n' | '\r' | '\u{85}' | '\u{1c}' | '\u{1d}' | '\u{1e}' | '\u{2029}' => {
                    isolate_depth = 0
                }
                '\u{2066}' | '\u{2067}' | '\u{2068}' => {
                    isolate_depth += 1;
                    continue;
                }
                '\u{2069}' => {
                    isolate_depth = isolate_depth.saturating_sub(1);
                    continue;
                }
                _ if isolate_depth > 0 => continue,
                _ => {}
            }
        }
        while technical_tokens
            .get(token_index)
            .is_some_and(|token| byte_index >= token.byte_range.end)
        {
            token_index += 1;
        }
        let excluded = technical_tokens
            .get(token_index)
            .is_some_and(|token| token.byte_range.contains(&byte_index));
        if excluded {
            continue;
        }
        let direction = if strict {
            classify_bidi_strong(character)
        } else {
            classify_natural(character)
        };
        match direction {
            Direction::Ltr => counts.ltr += 1,
            Direction::Rtl => counts.rtl += 1,
            Direction::Neutral => {}
        }
        if first_strong == Direction::Neutral && direction != Direction::Neutral {
            first_strong = direction;
        }
    }
    CountResult {
        counts,
        first_strong,
        technical_tokens,
    }
}

fn direction_from_counts(text: &str, result: &CountResult, options: &AnalysisOptions) -> Direction {
    match options.strategy {
        DetectionStrategy::Ltr => return Direction::Ltr,
        DetectionStrategy::Rtl => return Direction::Rtl,
        DetectionStrategy::Inherit => return options.inherited_direction,
        DetectionStrategy::ContentMajority
        | DetectionStrategy::FirstStrong
        | DetectionStrategy::StrictUax9 => {}
    }
    if result.counts.total() < options.minimum_strong_characters {
        return options.fallback;
    }
    if matches!(
        options.strategy,
        DetectionStrategy::FirstStrong | DetectionStrategy::StrictUax9
    ) {
        return if result.first_strong == Direction::Neutral {
            options.fallback
        } else {
            result.first_strong
        };
    }
    if options.excludes_technical_tokens()
        && result.counts.rtl > 0
        && result.counts.ltr > 0
        && grammar::has_rtl_grammar(text, &result.technical_tokens)
    {
        return Direction::Rtl;
    }
    let total = result.counts.total() as f64;
    if result.counts.rtl > result.counts.ltr
        && result.counts.rtl as f64 / total >= options.majority_threshold
    {
        return Direction::Rtl;
    }
    if result.counts.ltr > result.counts.rtl
        && result.counts.ltr as f64 / total >= options.majority_threshold
    {
        return Direction::Ltr;
    }
    if result.first_strong == Direction::Neutral {
        options.fallback
    } else {
        result.first_strong
    }
}

fn confidence(counts: StrongCharacterCounts, direction: Direction) -> f64 {
    if counts.total() == 0 || direction == Direction::Neutral {
        return 0.0;
    }
    let matching = match direction {
        Direction::Ltr => counts.ltr,
        Direction::Rtl => counts.rtl,
        Direction::Neutral => 0,
    };
    ((matching as f64 / counts.total() as f64) * 10_000.0).round() / 10_000.0
}

fn raw_first_strong(text: &str) -> Direction {
    text.chars()
        .map(classify_bidi_strong)
        .find(|direction| *direction != Direction::Neutral)
        .unwrap_or(Direction::Neutral)
}

/// Detects semantic base direction without rewriting the input.
pub fn detect_direction(text: &str, options: &AnalysisOptions) -> Result<Direction, OptionsError> {
    options.validate()?;
    let exclude = options.excludes_technical_tokens();
    Ok(direction_from_counts(
        text,
        &count_strong(text, options, exclude),
        options,
    ))
}

/// Returns whether bidi-aware rendering metadata is needed in the host context.
#[must_use]
pub fn needs_bidi_intervention(text: &str, options: &AnalysisOptions) -> bool {
    if options.intervention == Intervention::Always
        || !security::find_bidi_controls(text).is_empty()
    {
        return true;
    }
    let mut has_ltr = false;
    for character in text.chars() {
        match classify_bidi_strong(character) {
            Direction::Rtl => return true,
            Direction::Ltr => has_ltr = true,
            Direction::Neutral => {}
        }
    }
    options.inherited_direction == Direction::Rtl && (has_ltr || !text.is_empty())
}

/// Produces immutable block analysis, inline isolation metadata, and security findings.
pub fn analyze(text: &str, options: &AnalysisOptions) -> Result<Analysis, OptionsError> {
    options.validate()?;
    let exclude = options.excludes_technical_tokens();
    let result = count_strong(text, options, exclude);
    let direction = direction_from_counts(text, &result, options);
    let mut raw_options = options.clone();
    raw_options.strategy = DetectionStrategy::ContentMajority;
    raw_options.exclude_technical_tokens = false;
    let raw = count_strong(text, &raw_options, false);
    let resolved_direction = if direction == Direction::Neutral {
        if options.fallback == Direction::Neutral {
            options.inherited_direction
        } else {
            options.fallback
        }
    } else {
        direction
    };
    let mut cursor = SourceCursor::new(text);
    let paragraphs = split_paragraphs(text)
        .into_iter()
        .map(|range| {
            let paragraph_text = &text[range.clone()];
            let paragraph_result = count_strong(paragraph_text, options, exclude);
            let paragraph_direction =
                direction_from_counts(paragraph_text, &paragraph_result, options);
            ParagraphAnalysis {
                text: paragraph_text.to_owned(),
                source_range: cursor.source_range(range),
                direction: paragraph_direction,
                first_strong: paragraph_result.first_strong,
                confidence: confidence(paragraph_result.counts, paragraph_direction),
                counts: paragraph_result.counts,
            }
        })
        .collect();
    let intervention_required = needs_bidi_intervention(text, options);
    let isolations = if intervention_required {
        plan_inline_isolation(text, resolved_direction, options)?
    } else {
        Vec::new()
    };
    Ok(Analysis {
        text: text.to_owned(),
        direction,
        resolved_direction,
        first_strong: result.first_strong,
        raw_first_strong: raw_first_strong(text),
        confidence: confidence(result.counts, direction),
        counts: result.counts,
        raw_counts: raw.counts,
        paragraphs,
        mixed: raw.counts.ltr > 0 && raw.counts.rtl > 0,
        intervention_required,
        technical_tokens: result.technical_tokens,
        isolations,
        security: scan_bidi_security(text),
    })
}

fn split_paragraphs(text: &str) -> Vec<Range<usize>> {
    let mut ranges = Vec::new();
    let mut start = 0;
    let mut iterator = text.char_indices().peekable();
    while let Some((index, character)) = iterator.next() {
        let separator_end = match character {
            '\r' => {
                if iterator.peek().is_some_and(|(_, next)| *next == '\n') {
                    iterator
                        .next()
                        .map_or(index + 1, |(next, value)| next + value.len_utf8())
                } else {
                    index + 1
                }
            }
            '\n' | '\u{0085}' | '\u{001C}'..='\u{001E}' | '\u{2029}' => {
                index + character.len_utf8()
            }
            _ => continue,
        };
        ranges.push(start..index);
        start = separator_end;
    }
    ranges.push(start..text.len());
    ranges
}

#[derive(Clone, Debug)]
struct DirectionalRun {
    direction: Direction,
    byte_range: Range<usize>,
}

fn directional_runs(text: &str) -> Vec<DirectionalRun> {
    if text.is_empty() {
        return Vec::new();
    }
    let mut raw = Vec::new();
    let mut current_direction = None;
    let mut start = 0;
    for (index, character) in text.char_indices() {
        let direction = classify_natural(character);
        if current_direction.is_none() {
            current_direction = Some(direction);
            start = index;
        } else if current_direction != Some(direction) {
            raw.push(DirectionalRun {
                direction: current_direction.expect("direction is initialized"),
                byte_range: start..index,
            });
            current_direction = Some(direction);
            start = index;
        }
    }
    raw.push(DirectionalRun {
        direction: current_direction.expect("non-empty text has a direction"),
        byte_range: start..text.len(),
    });

    let mut previous = vec![Direction::Neutral; raw.len()];
    let mut next = vec![Direction::Neutral; raw.len()];
    let mut direction = Direction::Neutral;
    for (index, run) in raw.iter().enumerate() {
        previous[index] = direction;
        if run.direction != Direction::Neutral {
            direction = run.direction;
        }
    }
    direction = Direction::Neutral;
    for (index, run) in raw.iter().enumerate().rev() {
        next[index] = direction;
        if run.direction != Direction::Neutral {
            direction = run.direction;
        }
    }
    for (index, run) in raw.iter_mut().enumerate() {
        if run.direction == Direction::Neutral {
            run.direction = if previous[index] != Direction::Neutral {
                previous[index]
            } else {
                next[index]
            };
        }
    }
    let mut merged: Vec<DirectionalRun> = Vec::new();
    for run in raw {
        if let Some(last) = merged.last_mut() {
            if last.direction == run.direction {
                last.byte_range.end = run.byte_range.end;
                continue;
            }
        }
        merged.push(run);
    }
    merged
}

/// Trims neutral characters, but keeps a bracket or quote whose partner is
/// inside: `f(x)` is one term. A pair around the whole range stays outside.
fn trim_neutral_boundaries(
    text: &str,
    range: Range<usize>,
    pairs: Option<&[usize]>,
) -> Range<usize> {
    let mut trimmed = trim_once(text, range, pairs);
    while let (Some(pairs), Some(first), Some(last)) = (
        pairs,
        text[trimmed.clone()].chars().next(),
        text[trimmed.clone()].chars().next_back(),
    ) {
        let closing = trimmed.end - last.len_utf8();
        if pairs[trimmed.start] != closing {
            break;
        }
        trimmed = trim_once(text, trimmed.start + first.len_utf8()..closing, Some(pairs));
    }
    trimmed
}

/// A combining mark stays or goes with its base, so `❤️` is trimmed like `✅`
/// but `مثلاً` keeps its tanwin. A mark whose base is outside the range stays.
fn trim_once(text: &str, mut range: Range<usize>, pairs: Option<&[usize]>) -> Range<usize> {
    let from = range.start;
    let pairs_inside = |index: usize, range: &Range<usize>| {
        pairs.is_some_and(|pairs| range.contains(&pairs[index]))
    };
    while range.start < range.end {
        let character = text[range.clone()].chars().next().expect("non-empty range");
        if pairs_inside(range.start, &range) {
            break;
        }
        if classify_natural(character) != Direction::Neutral
            || (range.start == from && is_combining_mark(character))
        {
            break;
        }
        range.start += character.len_utf8();
    }
    while range.end > range.start {
        let character = text[range.clone()]
            .chars()
            .next_back()
            .expect("non-empty range");
        if pairs_inside(range.end - character.len_utf8(), &range) {
            break;
        }
        let base = text[range.clone()]
            .char_indices()
            .rev()
            .find(|(_, value)| !is_combining_mark(*value));
        match base {
            Some((index, value)) if classify_natural(value) == Direction::Neutral => {
                range.end = range.start + index;
            }
            _ => break,
        }
    }
    range
}

/// Planning works on byte positions only. Text and the other coordinates are
/// filled in once at the end, so a long message stays linear.
#[derive(Clone, Debug)]
struct IsolationSpan {
    direction: Direction,
    bytes: Range<usize>,
    kind: IsolationKind,
}

fn push_opposite_run(
    text: &str,
    spans: &mut Vec<IsolationSpan>,
    direction: Direction,
    range: Range<usize>,
    pairs: Option<&[usize]>,
) {
    if range.is_empty() {
        return;
    }
    let bytes = trim_neutral_boundaries(text, range, pairs);
    if !bytes.is_empty() {
        spans.push(IsolationSpan {
            direction,
            bytes,
            kind: IsolationKind::OppositeDirectionRun,
        });
    }
}

const fn is_paragraph_break(character: char) -> bool {
    matches!(
        character,
        '\r' | '\n' | '\u{0085}' | '\u{001c}'..='\u{001e}' | '\u{2029}'
    )
}

/// Drops plain numbers that an RTL phrase encloses. In an LTR block, isolating
/// them would cut one RTL phrase into siblings laid out left to right.
fn without_enclosed_numbers(
    text: &str,
    mut technical: Vec<TechnicalTokenRange>,
    runs: &[DirectionalRun],
) -> Vec<TechnicalTokenRange> {
    let mut run_index = 0;
    let mut measured: Option<(usize, usize, usize)> = None;
    technical.retain(|token| {
        let range = &token.byte_range;
        while run_index < runs.len() && runs[run_index].byte_range.end <= range.start {
            run_index += 1;
        }
        let Some(run) = runs.get(run_index) else {
            return true;
        };
        if run.direction != Direction::Rtl
            || range.end > run.byte_range.end
            || !is_plain_number(&token.text)
        {
            return true;
        }
        let (first, last) = match measured {
            Some((index, first, last)) if index == run_index => (first, last),
            _ => {
                let mut first = run.byte_range.end;
                let mut last = run.byte_range.start;
                for (offset, character) in text[run.byte_range.clone()].char_indices() {
                    if classify_natural(character) == Direction::Rtl {
                        first = first.min(run.byte_range.start + offset);
                        last = run.byte_range.start + offset;
                    }
                }
                measured = Some((run_index, first, last));
                (first, last)
            }
        };
        first >= range.start || last < range.end
    });
    technical
}

/// RTL punctuation separates LTR fragments of an RTL sentence. ASCII
/// punctuation inside a natural phrase stays in it, as in UAX #9, and an RTL
/// phrase in an LTR block is never split.
/// Whitespace, and an operator between LTR terms, keep two isolates in one phrase.
fn joins_phrase(text: &str, gap: Range<usize>, direction: Direction, whole_terms: bool) -> bool {
    let between = &text[gap.clone()];
    between.chars().all(char::is_whitespace)
        || (direction == Direction::Ltr
            && if whole_terms {
                joins_terms(text, gap.start, gap.end)
            } else {
                between.trim_matches([' ', '\t']) == "+"
            })
}

fn absorb(previous: &mut IsolationSpan, next: &IsolationSpan) {
    previous.bytes.end = next.bytes.end;
    if previous.kind != next.kind {
        previous.kind = IsolationKind::OppositeDirectionRun;
    }
}

/// The bracket or quote pair directly around a phrase, as `(open, end)`.
fn enclosing_pair(text: &str, phrase: &IsolationSpan, pairs: &[usize]) -> Option<(usize, usize)> {
    let open = phrase.bytes.start - text[..phrase.bytes.start].chars().next_back()?.len_utf8();
    let close = text[phrase.bytes.end..].chars().next()?;
    (pairs[open] == phrase.bytes.end).then_some((open, phrase.bytes.end + close.len_utf8()))
}

/// Joins a phrase to a bracketed or quoted neighbor of the same direction:
/// `GPT-4 (Turbo)`. The pair moves inside, so both marks face the right way.
fn join_paired_phrases(
    text: &str,
    phrases: &[IsolationSpan],
    pairs: &[usize],
    whole_terms: bool,
) -> Vec<IsolationSpan> {
    let mut merged: Vec<IsolationSpan> = Vec::with_capacity(phrases.len());
    for (index, phrase) in phrases.iter().enumerate() {
        let mut next = phrase.clone();
        while let Some(previous) = merged.last() {
            if previous.direction != next.direction || previous.bytes.end > next.bytes.start {
                break;
            }
            let closes = enclosing_pair(text, previous, pairs);
            let opens = enclosing_pair(text, &next, pairs);
            let mut from = closes.map_or(previous.bytes.end, |(_, end)| end);
            let to = opens.map_or(next.bytes.start, |(open, _)| open);
            if opens.is_some() && text[from..].starts_with('.') {
                from += 1;
            }
            if from > to || !joins_phrase(text, from..to, previous.direction, whole_terms) {
                break;
            }
            let mut joined = merged.pop().expect("previous phrase");
            if let Some((open, _)) = closes {
                joined.bytes.start = open;
            }
            if let Some((_, end)) = opens {
                next.bytes.end = end;
                if whole_terms && next.direction == Direction::Ltr {
                    let limit = phrases
                        .get(index + 1)
                        .map_or(text.len(), |following| following.bytes.start);
                    next.bytes.end = term_end(text, end, limit);
                }
            }
            absorb(&mut joined, &next);
            next = joined;
        }
        merged.push(next);
    }
    merged
}

fn normalize_isolations(
    text: &str,
    isolations: Vec<IsolationSpan>,
    block_direction: Direction,
    pairs: Option<&[usize]>,
) -> Vec<IsolationSpan> {
    let mut split = Vec::new();
    for isolation in isolations {
        if isolation.kind != IsolationKind::OppositeDirectionRun {
            split.push(isolation);
            continue;
        }
        // RTL punctuation separates LTR fragments of an RTL sentence, and a
        // bracket that closes beyond the run encloses both directions.
        let mut piece_start = isolation.bytes.start;
        for (relative, character) in text[isolation.bytes.clone()].char_indices() {
            let index = isolation.bytes.start + relative;
            let partner = pairs.map_or(UNPAIRED, |pairs| pairs[index]);
            let crosses = partner != UNPAIRED && !isolation.bytes.contains(&partner);
            let separates = isolation.direction != Direction::Rtl
                && matches!(character, '\u{060C}' | '\u{061B}' | '\u{061F}' | '|');
            if crosses || separates {
                push_opposite_run(
                    text,
                    &mut split,
                    isolation.direction,
                    piece_start..index,
                    pairs,
                );
                piece_start = index + character.len_utf8();
            }
        }
        push_opposite_run(
            text,
            &mut split,
            isolation.direction,
            piece_start..isolation.bytes.end,
            pairs,
        );
    }
    split.sort_by_key(|span| (span.bytes.start, span.bytes.end));

    let whole_terms = block_direction == Direction::Rtl;
    if whole_terms {
        let mut previous_end = 0;
        for index in 0..split.len() {
            let next_start = split
                .get(index + 1)
                .map_or(text.len(), |following| following.bytes.start);
            let span = &mut split[index];
            if span.direction == Direction::Ltr {
                span.bytes.start = term_start(text, span.bytes.start, previous_end);
                span.bytes.end = term_end(text, span.bytes.end, next_start);
                if let Some(pairs) = pairs {
                    include_brackets(text, &mut span.bytes, pairs, previous_end, next_start);
                }
            }
            previous_end = span.bytes.end;
        }
    }

    let mut phrases: Vec<IsolationSpan> = Vec::new();
    for isolation in split {
        if let Some(previous) = phrases.last_mut() {
            if previous.direction == isolation.direction
                && previous.bytes.end <= isolation.bytes.start
                && joins_phrase(
                    text,
                    previous.bytes.end..isolation.bytes.start,
                    previous.direction,
                    whole_terms,
                )
            {
                absorb(previous, &isolation);
                continue;
            }
        }
        phrases.push(isolation);
    }
    let merged = match pairs {
        Some(pairs) => join_paired_phrases(text, &phrases, pairs, whole_terms),
        None => phrases,
    };

    let mut paragraphs = Vec::new();
    for isolation in merged {
        let mut start = isolation.bytes.start;
        for (offset, character) in text[isolation.bytes.clone()].char_indices() {
            if is_paragraph_break(character) {
                let end = isolation.bytes.start + offset;
                if start < end {
                    paragraphs.push(IsolationSpan {
                        bytes: start..end,
                        ..isolation.clone()
                    });
                }
                start = end + character.len_utf8();
            }
        }
        if start < isolation.bytes.end {
            paragraphs.push(IsolationSpan {
                bytes: start..isolation.bytes.end,
                ..isolation
            });
        }
    }
    paragraphs
}

// The three sets below equal the Unicode 17 Grapheme_Cluster_Break values
// Extend/SpacingMark/ZWJ, Prepend, and Control/CR/LF.

/// Scalars that stay in the grapheme of the character before them.
fn extends_grapheme(character: char) -> bool {
    let added = matches!(
        character,
        '\u{200c}'..='\u{200d}'
            | '\u{0e33}'
            | '\u{0eb3}'
            | '\u{ff9e}'..='\u{ff9f}'
            | '\u{1f3fb}'..='\u{1f3ff}'
            | '\u{e0020}'..='\u{e007f}'
    );
    let excluded = matches!(
        character,
        '\u{102b}'..='\u{102c}'
            | '\u{1038}'
            | '\u{1062}'..='\u{1064}'
            | '\u{1067}'..='\u{106d}'
            | '\u{1083}'
            | '\u{1087}'..='\u{108c}'
            | '\u{108f}'
            | '\u{109a}'..='\u{109c}'
            | '\u{1a61}'
            | '\u{1a63}'..='\u{1a64}'
            | '\u{aa7b}'
            | '\u{aa7d}'
            | '\u{11720}'..='\u{11721}'
    );
    added || (!excluded && is_combining_mark(character))
}

/// Scalars that join the character after them, such as Arabic number signs.
fn prepends_grapheme(character: char) -> bool {
    matches!(
        character,
        '\u{0600}'..='\u{0605}'
            | '\u{06dd}'
            | '\u{070f}'
            | '\u{0890}'..='\u{0891}'
            | '\u{08e2}'
            | '\u{0d4e}'
            | '\u{110bd}'
            | '\u{110cd}'
            | '\u{111c2}'..='\u{111c3}'
            | '\u{113d1}'
            | '\u{1193f}'
            | '\u{11941}'
            | '\u{11a84}'..='\u{11a89}'
            | '\u{11d46}'
            | '\u{11f02}'
    )
}

/// Controls, which never share a grapheme with a neighbor.
fn is_grapheme_control(character: char) -> bool {
    matches!(
        character,
        '\u{0000}'..='\u{001f}'
            | '\u{007f}'..='\u{009f}'
            | '\u{00ad}'
            | '\u{061c}'
            | '\u{180e}'
            | '\u{200b}'
            | '\u{200e}'..='\u{200f}'
            | '\u{2028}'..='\u{202e}'
            | '\u{2060}'..='\u{206f}'
            | '\u{feff}'
            | '\u{fff0}'..='\u{fffb}'
            | '\u{13430}'..='\u{1343f}'
            | '\u{1bca0}'..='\u{1bca3}'
            | '\u{1d173}'..='\u{1d17a}'
            | '\u{e0000}'..='\u{e001f}'
            | '\u{e0080}'..='\u{e00ff}'
            | '\u{e01f0}'..='\u{e0fff}'
    )
}

/// Widens isolates to whole graphemes. Mirrors `graphemeSafePlan` in the web core.
fn grapheme_safe_plan(text: &str, plan: Vec<IsolationSpan>) -> Vec<IsolationSpan> {
    let mut result: Vec<IsolationSpan> = Vec::with_capacity(plan.len());
    let mut conflicted_end = 0;
    for isolation in plan {
        let Range { mut start, mut end } = isolation.bytes;
        while let (Some(before), Some(first)) = (
            text[..start].chars().next_back(),
            text[start..].chars().next(),
        ) {
            let joined = extends_grapheme(first)
                || (prepends_grapheme(before) && !is_grapheme_control(first));
            if is_grapheme_control(before) || !joined {
                break;
            }
            start -= before.len_utf8();
        }
        for character in text[end..].chars() {
            if !extends_grapheme(character) {
                break;
            }
            end += character.len_utf8();
        }
        if start < conflicted_end {
            conflicted_end = conflicted_end.max(end);
            continue;
        }
        if let Some(previous) = result.last_mut() {
            if previous.direction != isolation.direction && start < previous.bytes.end {
                // Never impose two directions on parts of one grapheme.
                conflicted_end = previous.bytes.end.max(end);
                result.pop();
                continue;
            }
            if previous.direction == isolation.direction && start <= previous.bytes.end {
                previous.bytes.end = previous.bytes.end.max(end);
                continue;
            }
        }
        result.push(IsolationSpan {
            direction: isolation.direction,
            bytes: start..end,
            kind: isolation.kind,
        });
    }
    result
}

/// Plans display-only isolation ranges without changing stored text.
pub fn plan_inline_isolation(
    text: &str,
    block_direction: Direction,
    options: &AnalysisOptions,
) -> Result<Vec<InlineIsolation>, OptionsError> {
    if block_direction == Direction::Neutral {
        return Err(OptionsError::NeutralBlockDirection);
    }
    let mut contextual = options.clone();
    contextual.inherited_direction = block_direction;
    if !needs_bidi_intervention(text, &contextual) {
        return Ok(Vec::new());
    }
    let runs = directional_runs(text);
    let pairs = paired_marks(text);
    let pairs = pairs.as_deref();
    // The option decides which letters vote, not what stays in one piece.
    let mut technical = find_technical_token_ranges(text, &options.technical_identifiers);
    if block_direction == Direction::Ltr {
        technical = without_enclosed_numbers(text, technical, &runs);
    }
    let mut isolations: Vec<IsolationSpan> = technical
        .iter()
        .map(|token| IsolationSpan {
            direction: Direction::Ltr,
            bytes: token.byte_range.clone(),
            kind: token.kind.into(),
        })
        .collect();
    let mut technical_index = 0;
    for run in runs {
        if run.direction == Direction::Neutral || run.direction == block_direction {
            continue;
        }
        while technical_index < technical.len()
            && technical[technical_index].byte_range.end <= run.byte_range.start
        {
            technical_index += 1;
        }
        let mut cursor = run.byte_range.start;
        for token in &technical[technical_index..] {
            if token.byte_range.start >= run.byte_range.end || cursor >= run.byte_range.end {
                break;
            }
            push_opposite_run(
                text,
                &mut isolations,
                run.direction,
                cursor..token.byte_range.start,
                pairs,
            );
            cursor = cursor.max(token.byte_range.end);
        }
        push_opposite_run(
            text,
            &mut isolations,
            run.direction,
            cursor..run.byte_range.end,
            pairs,
        );
    }
    let mut cursor = SourceCursor::new(text);
    Ok(grapheme_safe_plan(
        text,
        normalize_isolations(text, isolations, block_direction, pairs),
    )
    .into_iter()
    .map(|span| InlineIsolation {
        text: text[span.bytes.clone()].to_owned(),
        direction: span.direction,
        source_range: cursor.source_range(span.bytes),
        kind: span.kind,
    })
    .collect())
}

/// The isolates to draw, ordered by start; one can lie inside another.
///
/// A value such as `10-20` splits an RTL phrase of an LTR block into neighbors
/// that the block lays out from left to right. Here the phrase stays whole, and
/// the value follows it in the list, inside its range.
#[must_use]
pub fn nested_isolations(analysis: &Analysis) -> Vec<InlineIsolation> {
    let text = analysis.text.as_str();
    let is_neutral_gap = |start: usize, end: usize| {
        text[start..end].chars().all(|character| {
            classify_natural(character) == Direction::Neutral && !is_paragraph_break(character)
        })
    };
    let mut result = Vec::with_capacity(analysis.isolations.len());
    let mut flat = analysis.isolations.as_slice();
    while let [first, rest @ ..] = flat {
        flat = rest;
        let mut phrase = first.clone();
        if phrase.direction != Direction::Rtl {
            result.push(phrase);
            continue;
        }
        while let [value, next, rest @ ..] = flat {
            if !matches!(value.kind, IsolationKind::Number | IsolationKind::Version)
                || next.direction != Direction::Rtl
                || !is_neutral_gap(
                    phrase.source_range.bytes.end,
                    value.source_range.bytes.start,
                )
                || !is_neutral_gap(value.source_range.bytes.end, next.source_range.bytes.start)
            {
                break;
            }
            phrase.source_range.bytes.end = next.source_range.bytes.end;
            phrase.source_range.utf16.end = next.source_range.utf16.end;
            phrase.source_range.code_points.end = next.source_range.code_points.end;
            flat = rest;
        }
        phrase.text = text[phrase.source_range.bytes.clone()].to_owned();
        let children =
            plan_inline_isolation(&phrase.text, Direction::Rtl, &AnalysisOptions::default())
                .unwrap_or_default();
        let base = phrase.source_range.clone();
        result.push(phrase);
        for mut child in children {
            if is_plain_number(&child.text) {
                continue;
            }
            let range = &mut child.source_range;
            for (part, offset) in [
                (&mut range.bytes, base.bytes.start),
                (&mut range.utf16, base.utf16.start),
                (&mut range.code_points, base.code_points.start),
            ] {
                *part = part.start + offset..part.end + offset;
            }
            result.push(child);
        }
    }
    result
}

/// Adds isolation controls only to a transient display value.
#[must_use]
pub fn format_for_display(analysis: &Analysis) -> String {
    if !analysis.intervention_required || analysis.isolations.is_empty() {
        return analysis.text.clone();
    }
    let mut output = String::with_capacity(analysis.text.len() + analysis.isolations.len() * 6);
    let mut open: Vec<usize> = Vec::new();
    let mut cursor = 0;
    let mut close_through = |offset: usize, open: &mut Vec<usize>, output: &mut String| {
        while let Some(end) = open.last().copied().filter(|end| *end <= offset) {
            open.pop();
            output.push_str(&analysis.text[cursor..end]);
            output.push('\u{2069}');
            cursor = end;
        }
        output.push_str(&analysis.text[cursor..offset]);
        cursor = offset;
    };
    for isolation in nested_isolations(analysis) {
        let range = isolation.source_range.bytes;
        close_through(range.start, &mut open, &mut output);
        output.push(match isolation.direction {
            Direction::Ltr => '\u{2066}',
            Direction::Rtl => '\u{2067}',
            Direction::Neutral => '\u{2068}',
        });
        open.push(range.end);
    }
    close_through(analysis.text.len(), &mut open, &mut output);
    output
}
