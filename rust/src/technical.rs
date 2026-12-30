use std::collections::{HashMap, HashSet};
use std::ops::Range;
use std::sync::{LazyLock, Mutex};

use regex::Regex;

use crate::generated::technical_commands::{is_command_argument, is_command_prose};
use crate::{Direction, SourceRange, classify_natural};

/// Technical token family used by direction evidence and isolation planning.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TechnicalTokenKind {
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
}

/// A detected technical token with three coordinate systems.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TechnicalTokenRange {
    pub text: String,
    pub byte_range: Range<usize>,
    pub source_range: SourceRange,
    pub kind: TechnicalTokenKind,
}

#[derive(Clone, Debug)]
struct RawTechnicalTokenRange {
    byte_range: Range<usize>,
    kind: TechnicalTokenKind,
}

const DEFAULT_TECHNICAL_IDENTIFIERS: &[&str] = &[
    "ai",
    "api",
    "anthropic",
    "chatgpt",
    "claude",
    "cli",
    "codex",
    "copilot",
    "cursor",
    "deepseek",
    "electron",
    "gemini",
    "github",
    "gitlab",
    "grok",
    "huggingface",
    "javascript",
    "json",
    "llama",
    "markdown",
    "mistral",
    "node",
    "npm",
    "openai",
    "python",
    "qwen",
    "react",
    "rust",
    "svelte",
    "typescript",
    "url",
    "version",
    "vscode",
    "vue",
    "web",
    "webpack",
    "yaml",
    "angular",
    "astro",
    "chrome",
    "docker",
    "esbuild",
    "eslint",
    "firefox",
    "kubernetes",
    "kubectl",
    "nuxt",
    "playwright",
    "pnpm",
    "preact",
    "remix",
    "rollup",
    "safari",
    "stencil",
    "storybook",
    "tailwind",
    "turbopack",
    "vite",
    "vitest",
];

static REGEX_CACHE: LazyLock<Mutex<HashMap<&'static str, &'static Regex>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

/// The fixed set of built-in patterns lives for the whole process. Cloning a
/// `Regex` instead would discard its scratch space and rebuild it on each call.
fn built_in_regex(pattern: &'static str) -> &'static Regex {
    let mut cache = REGEX_CACHE.lock().expect("regex cache lock");
    cache.entry(pattern).or_insert_with(|| {
        Box::leak(Box::new(
            Regex::new(pattern).expect("built-in technical-token regex must compile"),
        ))
    })
}

fn add_range(
    ranges: &mut Vec<RawTechnicalTokenRange>,
    byte_range: Range<usize>,
    kind: TechnicalTokenKind,
) {
    if byte_range.is_empty() {
        return;
    }
    ranges.push(RawTechnicalTokenRange { byte_range, kind });
}

fn add_matches(
    source: &str,
    ranges: &mut Vec<RawTechnicalTokenRange>,
    pattern: &'static str,
    kind: TechnicalTokenKind,
    group: usize,
    normalize: impl Fn(&str) -> &str,
    validate: impl Fn(&str) -> bool,
) {
    let expression = built_in_regex(pattern);
    let mut cursor = 0;
    while let Some(captures) = expression.captures_at(source, cursor) {
        // A pattern without lookahead consumes the character after its token.
        // Resume at the token's end so that character can start the next match.
        let whole = captures.get(0).expect("whole match");
        let found = captures.get(group);
        cursor = found
            .map(|value| value.end())
            .filter(|end| *end > cursor)
            .unwrap_or(whole.end());
        let Some(found) = found.filter(|value| !value.is_empty()) else {
            if whole.is_empty() {
                break;
            }
            continue;
        };
        if !validate(found.as_str()) {
            continue;
        }
        let normalized = normalize(found.as_str());
        if normalized.is_empty() {
            continue;
        }
        add_range(
            ranges,
            found.start()..found.start() + normalized.len(),
            kind,
        );
    }
}

fn add_matches_with_unicode_end_boundary(
    source: &str,
    ranges: &mut Vec<RawTechnicalTokenRange>,
    pattern: &'static str,
    kind: TechnicalTokenKind,
    group: usize,
) {
    let expression = built_in_regex(pattern);
    let unicode_word = built_in_regex(r"^[\p{L}\p{N}_]$");
    for captures in expression.captures_iter(source) {
        let Some(found) = captures.get(group) else {
            continue;
        };
        let followed_by_word = source[found.end()..]
            .chars()
            .next()
            .is_some_and(|character| {
                unicode_word.is_match(&source[found.end()..found.end() + character.len_utf8()])
            });
        if !followed_by_word {
            add_range(ranges, found.range(), kind);
        }
    }
}

/// A spaced number such as `+98 912 345 6789`. Rust regexes do not backtrack,
/// so step back to the last complete group when a word follows the match.
fn add_spaced_number_ranges(source: &str, ranges: &mut Vec<RawTechnicalTokenRange>) {
    let expression = built_in_regex(r"(?:^|[^\p{L}\p{N}_])(\+?[0-9][0-9 ()-]{6,}[0-9])");
    let unicode_word = built_in_regex(r"^[\p{L}\p{N}_]");
    for captures in expression.captures_iter(source) {
        let Some(found) = captures.get(1) else {
            continue;
        };
        let mut value = found.as_str();
        if unicode_word.is_match(&source[found.end()..]) {
            value = value
                .trim_end_matches(|character: char| character.is_ascii_digit())
                .trim_end_matches([' ', '(', ')', '-']);
        }
        if value.trim_start_matches('+').len() >= 8 {
            let end = found.start() + value.len();
            add_range(ranges, found.start()..end, TechnicalTokenKind::Number);
        }
    }
}

fn trim_technical_punctuation(value: &str) -> &str {
    value.trim_end_matches([
        '.', ',', ';', ':', '!', '?', '\u{060C}', '\u{061B}', '\u{061F}', '\u{3002}', '\u{0964}',
        '\u{06D4}',
    ])
}

/// Rust regexes do not backtrack to a previous grouped-number separator when
/// the Unicode end boundary rejects the last group. Retain that valid prefix.
fn add_plain_numeric_ranges(source: &str, ranges: &mut Vec<RawTechnicalTokenRange>) {
    let expression =
        built_in_regex(r"(?:^|[^\p{L}\p{N}_])([+-]?[0-9٠-٩۰-۹]+(?:[.,٫٬][0-9٠-٩۰-۹]+)*)");
    let unicode_word = built_in_regex(r"^[\p{L}\p{N}_]");
    for captures in expression.captures_iter(source) {
        let Some(found) = captures.get(1) else {
            continue;
        };
        let mut end = found.end();
        if unicode_word.is_match(&source[end..]) {
            let Some(separator) = found.as_str().rfind(['.', ',', '٫', '٬']) else {
                continue;
            };
            end = found.start() + separator;
        }
        add_range(ranges, found.start()..end, TechnicalTokenKind::Number);
    }
}

fn trim_url_suffix(value: &str) -> &str {
    let mut balance = [0_isize; 3];
    for character in value.chars() {
        if let Some(slot) = "([{".find(character) {
            balance[slot] += 1;
        }
        if let Some(slot) = ")]}".find(character) {
            balance[slot] -= 1;
        }
    }
    let mut end = value.len();
    while end > 0 {
        let trimmed = trim_technical_punctuation(&value[..end]);
        if trimmed.len() < end {
            end = trimmed.len();
            continue;
        }
        let character = value[..end].chars().next_back().expect("nonempty suffix");
        let Some(slot) = ")]}".find(character) else {
            break;
        };
        if balance[slot] >= 0 {
            break;
        }
        balance[slot] += 1;
        end -= character.len_utf8();
    }
    &value[..end]
}

fn recognizable_command(value: &str) -> bool {
    let expression = built_in_regex(r#"^([a-z]+)[ \t]+('[^']*'|"[^"]*"|[^ \t]+)"#);
    expression
        .captures(value)
        .is_some_and(|parts| is_command_argument(&parts[1], &parts[2]))
}

/// Digits joined only by separators that UAX #9 W4 keeps in one number.
pub(crate) fn is_plain_number(value: &str) -> bool {
    let expression = built_in_regex(r"^[%٪]?[0-9٠-٩۰-۹]+(?:[.,:/⁄٫٬][0-9٠-٩۰-۹]+)*[%٪]?$");
    expression.is_match(value)
}

/// Rust regexes have no lookahead, so walk the arguments and end the command
/// before the first English function word.
fn add_command_ranges(source: &str, ranges: &mut Vec<RawTechnicalTokenRange>) {
    let starter = built_in_regex(
        r"(?-u:\b)(?:npm|pnpm|yarn|npx|git|pip|python|node|cargo|go|docker|kubectl)[ \t]",
    );
    let argument = built_in_regex(
        r#"^[ \t]+(--?[A-Za-z0-9_-]+|[@./\\A-Za-z0-9_:=+-]+|'[^'\r\n]*'|"[^"\r\n]*")"#,
    );
    let mut cursor = 0;
    while let Some(found) = starter.find_at(source, cursor) {
        let start = found.start();
        let mut end = found.end() - 1;
        while let Some(captures) = argument.captures(&source[end..]) {
            if is_command_prose(&captures[1]) {
                break;
            }
            end += captures[0].len();
        }
        if recognizable_command(&source[start..end]) {
            add_range(ranges, start..end, TechnicalTokenKind::Command);
        }
        cursor = end;
    }
}

fn is_ipv4(value: &str) -> bool {
    let parts: Vec<_> = value.split('.').collect();
    parts.len() == 4
        && parts.iter().all(|part| {
            (1..=3).contains(&part.len())
                && part.chars().all(|character| character.is_ascii_digit())
                && part.parse::<u8>().is_ok()
        })
}

fn is_ipv6(value: &str) -> bool {
    if !value.contains(':')
        || !value
            .chars()
            .all(|character| character.is_ascii_hexdigit() || character == ':')
        || value.matches("::").count() > 1
    {
        return false;
    }
    let compressed = value.contains("::");
    let groups: Vec<_> = value
        .split("::")
        .filter(|side| !side.is_empty())
        .flat_map(|side| side.split(':'))
        .collect();
    groups.iter().all(|group| {
        (1..=4).contains(&group.len()) && group.chars().all(|value| value.is_ascii_hexdigit())
    }) && if compressed {
        groups.len() < 8
    } else {
        groups.len() == 8
    }
}

fn add_code_ranges(source: &str, ranges: &mut Vec<RawTechnicalTokenRange>) {
    #[derive(Clone, Copy)]
    struct Fence {
        marker: u8,
        length: usize,
        start: usize,
    }

    let opener = built_in_regex(r"^ {0,3}(`{3,}|~{3,})(.*)$");
    let closer = built_in_regex(r"^ {0,3}(`+|~+)[ \t]*$");
    let mut fence: Option<Fence> = None;
    let mut closed_fences: Vec<Range<usize>> = Vec::new();
    let mut line_start = 0;
    while line_start < source.len() {
        let relative_end = source[line_start..]
            .find(['\r', '\n'])
            .unwrap_or(source.len() - line_start);
        let line_end = line_start + relative_end;
        let mut next_line = line_end;
        if source.as_bytes().get(next_line) == Some(&b'\r') {
            next_line += 1;
        }
        if source.as_bytes().get(next_line) == Some(&b'\n') {
            next_line += 1;
        }
        let line = &source[line_start..line_end];
        if let Some(active) = fence {
            if let Some(found) = closer.captures(line).and_then(|captures| captures.get(1)) {
                if found.as_str().as_bytes().first() == Some(&active.marker)
                    && found.len() >= active.length
                {
                    closed_fences.push(active.start..next_line);
                    fence = None;
                }
            }
        } else if let Some(captures) = opener.captures(line) {
            let marker = captures.get(1).expect("opener capture").as_str();
            let info = captures.get(2).map_or("", |value| value.as_str());
            if !(marker.starts_with('`') && info.contains('`')) {
                fence = Some(Fence {
                    marker: marker.as_bytes()[0],
                    length: marker.len(),
                    start: line_start,
                });
            }
        }
        line_start = next_line;
    }

    let mut fence_index = 0;
    let has_outside_natural = source.char_indices().any(|(index, character)| {
        while closed_fences
            .get(fence_index)
            .is_some_and(|range| index >= range.end)
        {
            fence_index += 1;
        }
        let inside = closed_fences
            .get(fence_index)
            .is_some_and(|range| range.contains(&index));
        !inside && classify_natural(character) != Direction::Neutral
    });
    if has_outside_natural {
        for range in closed_fences {
            add_range(ranges, range, TechnicalTokenKind::Code);
        }
    }

    let mut offset = 0;
    for line in source.split_inclusive(['\r', '\n']) {
        let content = line.trim_end_matches(['\r', '\n']);
        let bytes = content.as_bytes();
        let mut runs = Vec::new();
        let mut index = 0;
        while index < bytes.len() {
            if bytes[index] != b'`' {
                index += 1;
                continue;
            }
            let start = index;
            while index < bytes.len() && bytes[index] == b'`' {
                index += 1;
            }
            runs.push((start, index - start));
        }
        let mut suffix_maximum = vec![0; runs.len() + 1];
        for run_index in (0..runs.len()).rev() {
            suffix_maximum[run_index] = runs[run_index].1.max(suffix_maximum[run_index + 1]);
        }
        let mut run_index = 0;
        let mut cursor = runs.first().map_or(0, |run| run.0);
        while run_index < runs.len() {
            let (run_start, run_length) = runs[run_index];
            let opener_end = run_start + run_length;
            if cursor >= opener_end {
                run_index += 1;
                cursor = runs.get(run_index).map_or(0, |run| run.0);
                continue;
            }
            let available = opener_end - cursor;
            let delimiter_length =
                available.min((available / 2).max(suffix_maximum[run_index + 1]));
            if delimiter_length == 0 {
                run_index += 1;
                cursor = runs.get(run_index).map_or(0, |run| run.0);
                continue;
            }
            let mut closing_run_index = run_index;
            let mut closing_start = cursor + delimiter_length;
            if available - delimiter_length < delimiter_length {
                closing_run_index += 1;
                while closing_run_index < runs.len() && runs[closing_run_index].1 < delimiter_length
                {
                    closing_run_index += 1;
                }
                if closing_run_index >= runs.len() {
                    run_index += 1;
                    cursor = runs.get(run_index).map_or(0, |run| run.0);
                    continue;
                }
                closing_start = runs[closing_run_index].0;
            }
            let end = closing_start + delimiter_length;
            add_range(
                ranges,
                offset + cursor..offset + end,
                TechnicalTokenKind::Code,
            );
            run_index = closing_run_index;
            cursor = end;
        }
        offset += line.len();
    }
}

/// Acronyms are short. A longer all-capital word is emphasized prose, not an
/// identifier, and must keep deciding the natural-language base direction.
const ACRONYM_MAXIMUM_LENGTH: usize = 5;

fn is_known_technical_word(value: &str, custom: &HashSet<String>) -> bool {
    let normalized = value.to_ascii_lowercase();
    DEFAULT_TECHNICAL_IDENTIFIERS.contains(&normalized.as_str()) || custom.contains(&normalized)
}

/// Reports whether capitals are the block's prose style rather than an
/// identifier signal. `PLEASE READ THIS WARNING` is emphasized natural
/// language; the same `API` token inside mixed-case prose is an acronym.
fn uses_uppercase_prose(text: &str, ranges: &[RawTechnicalTokenRange]) -> bool {
    // Code, URLs, paths and formulas are not prose, so their capitals do not vote.
    let mut opaque: Vec<&Range<usize>> = ranges
        .iter()
        .filter(|range| {
            !matches!(
                range.kind,
                TechnicalTokenKind::Version
                    | TechnicalTokenKind::Hash
                    | TechnicalTokenKind::Identifier
                    | TechnicalTokenKind::Number
            )
        })
        .map(|range| &range.byte_range)
        .collect();
    opaque.sort_by_key(|range| range.start);
    let mut next = 0;
    let mut covered = 0;
    let words = built_in_regex(r"(?-u:\b)[A-Za-z]{2,}(?-u:\b)");
    let mut total = 0usize;
    let mut capitalized = 0usize;
    let mut has_long_capitalized_word = false;
    for found in words.find_iter(text) {
        while next < opaque.len() && opaque[next].start <= found.start() {
            covered = covered.max(opaque[next].end);
            next += 1;
        }
        if covered > found.start() {
            continue;
        }
        total += 1;
        if found
            .as_str()
            .chars()
            .all(|character| character.is_ascii_uppercase())
        {
            capitalized += 1;
            if found.as_str().len() > ACRONYM_MAXIMUM_LENGTH {
                has_long_capitalized_word = true;
            }
        }
    }
    // `HTTP API` is an acronym sequence, not proof of uppercase prose.
    total >= 2 && has_long_capitalized_word && capitalized * 2 > total
}

fn is_technical_identifier(token: &str, custom: &HashSet<String>, uppercase_prose: bool) -> bool {
    if is_known_technical_word(token, custom) {
        return true;
    }
    // A hyphenated token is technical when a segment is itself a known technical
    // word (`react-markdown`), not merely because it is hyphenated. `well-known`
    // and `state-of-the-art` are ordinary English and stay direction evidence.
    if token.contains('-')
        && token
            .split('-')
            .any(|segment| !segment.is_empty() && is_known_technical_word(segment, custom))
    {
        return true;
    }
    // The hyphen is deliberately absent here: only digits, underscores, and dots
    // are structural identifier syntax.
    token
        .chars()
        .any(|character| character.is_ascii_digit() || matches!(character, '_' | '.'))
        || built_in_regex(r"[a-z][A-Z]").is_match(token)
        || (!uppercase_prose
            && token.len() >= 2
            && token.len() <= ACRONYM_MAXIMUM_LENGTH
            && token
                .chars()
                .all(|character| character.is_ascii_uppercase()))
}

// Scan Unicode scalars once so escaped delimiters and boundary whitespace are
// handled without restarting a lazy regex at every unmatched opener.
fn is_math_whitespace(ch: char) -> bool {
    matches!(ch, '\u{9}'..='\u{d}' | '\u{2000}'..='\u{200a}' | ' ' | '\u{a0}' | '\u{1680}'
        | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}')
}

fn add_math_ranges(text: &str, ranges: &mut Vec<RawTechnicalTokenRange>) {
    if !text.contains('$') && !text.contains("\\(") && !text.contains("\\[") {
        return;
    }
    let chars: Vec<(usize, char)> = text.char_indices().collect();
    let mut scanned = [0; 4];
    let mut i = 0;
    let at = |index: usize, delimiter: &[char]| {
        index + delimiter.len() <= chars.len()
            && delimiter
                .iter()
                .enumerate()
                .all(|(offset, ch)| chars[index + offset].1 == *ch)
    };
    while i < chars.len() {
        let paren = at(i, &['\\', '(']);
        let bracket = at(i, &['\\', '[']);
        if chars[i].1 == '\\' && !paren && !bracket {
            i += 2;
            continue;
        }
        let kind = if chars[i].1 == '$' {
            if at(i, &['$', '$']) { 1 } else { 0 }
        } else if paren {
            2
        } else if bracket {
            3
        } else {
            i += 1;
            continue;
        };
        if i < scanned[kind] {
            i += 1;
            continue;
        }
        let delimiter: &[char] = match kind {
            0 => &['$'],
            1 => &['$', '$'],
            2 => &['\\', ')'],
            _ => &['\\', ']'],
        };
        if kind == 0 && (i + 1 == chars.len() || is_math_whitespace(chars[i + 1].1)) {
            i += 1;
            continue;
        }
        let mut end = i + delimiter.len();
        let display = kind == 1 || kind == 3;
        while end < chars.len()
            && (display || !matches!(chars[end].1, '\r' | '\n'))
            && !at(end, delimiter)
        {
            end += if chars[end].1 == '\\'
                && end + 1 < chars.len()
                && !matches!(chars[end + 1].1, '\r' | '\n')
            {
                2
            } else {
                1
            };
        }
        if at(end, delimiter) && (kind != 0 || end > i + 1) {
            let next = chars.get(end + 1).map_or('\0', |(_, ch)| *ch);
            if kind == 0
                && (is_math_whitespace(chars[end - 1].1)
                    || matches!(next, '0'..='9' | '\u{660}'..='\u{669}' | '\u{6f0}'..='\u{6f9}'))
            {
                i = end;
                continue;
            }
            let byte_end = chars
                .get(end + delimiter.len())
                .map_or(text.len(), |(byte, _)| *byte);
            add_range(ranges, chars[i].0..byte_end, TechnicalTokenKind::Math);
            i = end + delimiter.len();
        } else {
            scanned[kind] = end;
            i += 1;
        }
    }
}

/// Finds technical spans that should not decide natural-language direction.
#[must_use]
pub fn find_technical_token_ranges(
    text: &str,
    technical_identifiers: &[String],
) -> Vec<TechnicalTokenRange> {
    let mut ranges = Vec::new();
    add_code_ranges(text, &mut ranges);
    // Only complete ASCII boundary-query literals. Boundary checks are kept
    // outside the regex because Rust's linear-time engine has no lookarounds.
    let query_boundary = built_in_regex(r"^[\\\p{L}\p{N}_]$");
    for pattern in [
        r"\\b[A-Za-z0-9_-]+\\b",
        r"\[\[:<:\]\][A-Za-z0-9_-]+\[\[:>:\]\]",
    ] {
        for found in built_in_regex(pattern).find_iter(text) {
            let attached = |character: char| {
                let mut buffer = [0; 4];
                query_boundary.is_match(character.encode_utf8(&mut buffer))
            };
            if text[..found.start()]
                .chars()
                .next_back()
                .is_some_and(attached)
                || text[found.end()..].chars().next().is_some_and(attached)
            {
                continue;
            }
            add_range(
                &mut ranges,
                found.start()..found.end(),
                TechnicalTokenKind::Code,
            );
        }
    }
    add_matches(
        text,
        &mut ranges,
        r"</?[A-Za-z][^<>\r\n]*>",
        TechnicalTokenKind::Html,
        0,
        |value| value,
        |_| true,
    );
    add_math_ranges(text, &mut ranges);

    let urls = built_in_regex(r#"(?i)(?-u:\b)(?:https?|ftp)://[^\s<>{}\"']+"#);
    for found in urls.find_iter(text) {
        let value = trim_url_suffix(found.as_str());
        add_range(
            &mut ranges,
            found.start()..found.start() + value.len(),
            TechnicalTokenKind::Url,
        );
    }

    add_matches(
        text,
        &mut ranges,
        r"(?i)(?-u:\b)[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}(?-u:\b)",
        TechnicalTokenKind::Email,
        0,
        |value| value,
        |_| true,
    );
    add_matches(
        text,
        &mut ranges,
        r#"(?:^|[^\p{L}\p{N}_])((?:[A-Za-z]:[\\/]|\.{0,2}/|~/)[^\s<>()\[\]{}"'“”‘’«»]+)"#,
        TechnicalTokenKind::Path,
        1,
        trim_technical_punctuation,
        |_| true,
    );
    add_matches(
        text,
        &mut ranges,
        r"(?-u:\b)(?:[A-Za-z0-9_.-]+[\\/])+(?:[A-Za-z0-9_.-]+)(?-u:\b)",
        TechnicalTokenKind::Path,
        0,
        |value| value,
        |_| true,
    );
    add_matches(
        text,
        &mut ranges,
        r"(?i)(?:^|[^A-Za-z0-9_@])(@[a-z0-9][a-z0-9._-]*/[a-z0-9][a-z0-9._-]*)",
        TechnicalTokenKind::Identifier,
        1,
        |value| value,
        |_| true,
    );
    add_matches(
        text,
        &mut ranges,
        r"(?:\$\{?[A-Z_][A-Z0-9_]*\}?|%[A-Z_][A-Z0-9_]*%)",
        TechnicalTokenKind::Identifier,
        0,
        |value| value,
        |_| true,
    );
    add_matches(
        text,
        &mut ranges,
        r"(?:^|[^\p{L}\p{N}\p{M}_@.+%/-])(@[A-Za-z0-9_](?:[A-Za-z0-9_.]*[A-Za-z0-9_])?)",
        TechnicalTokenKind::Identifier,
        1,
        |value| value,
        |_| true,
    );
    add_command_ranges(text, &mut ranges);
    add_matches(
        text,
        &mut ranges,
        r"(?-u:\b)(?:[0-9]{1,3}\.){3}[0-9]{1,3}(?-u:\b)",
        TechnicalTokenKind::Number,
        0,
        |value| value,
        is_ipv4,
    );
    add_matches(
        text,
        &mut ranges,
        r"(?:^|[^0-9A-Fa-f:])((?:[0-9A-Fa-f]{0,4}:){2,7}[0-9A-Fa-f]{0,4})(?:$|[^0-9A-Fa-f:])",
        TechnicalTokenKind::Number,
        1,
        |value| value,
        is_ipv6,
    );
    add_matches(
        text,
        &mut ranges,
        r"(\[[0-9A-Fa-f:]+\](?::[0-9]{1,5})?)(?:$|[^0-9])",
        TechnicalTokenKind::Number,
        1,
        |value| value,
        |value| is_ipv6(value[1..].split(']').next().unwrap_or_default()),
    );
    add_spaced_number_ranges(text, &mut ranges);
    add_matches(
        text,
        &mut ranges,
        r"(?-u:\b)[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}(?:[T ][0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?(?:Z|[+-][0-9]{2}:?[0-9]{2})?)?(?-u:\b)",
        TechnicalTokenKind::Number,
        0,
        |value| value,
        |_| true,
    );
    add_matches(
        text,
        &mut ranges,
        r"(?i)(?-u:\b)[0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?(?:\s?[AP]M)?(?-u:\b)",
        TechnicalTokenKind::Number,
        0,
        |value| value,
        |_| true,
    );
    add_matches(
        text,
        &mut ranges,
        r"(?-u:\b)v?[0-9]+(?:\.[0-9]+){1,}(?-u:\b)",
        TechnicalTokenKind::Version,
        0,
        |value| value,
        |_| true,
    );
    add_matches_with_unicode_end_boundary(
        text,
        &mut ranges,
        r"(?:^|[^\p{L}\p{N}_])((?:\p{Sc}[+-]?[0-9٠-٩۰-۹]+(?:[.,٫٬][0-9٠-٩۰-۹]+)*|[+-]?[0-9٠-٩۰-۹]+(?:[.,٫٬][0-9٠-٩۰-۹]+)*\p{Sc}))",
        TechnicalTokenKind::Number,
        1,
    );
    add_matches_with_unicode_end_boundary(
        text,
        &mut ranges,
        r"(?:^|[^\p{L}\p{N}_])((?:[+-]?[0-9٠-٩۰-۹]+(?:[.,٫٬][0-9٠-٩۰-۹]+)*[%٪]|[%٪][+-]?[0-9٠-٩۰-۹]+(?:[.,٫٬][0-9٠-٩۰-۹]+)*))",
        TechnicalTokenKind::Number,
        1,
    );
    add_matches_with_unicode_end_boundary(
        text,
        &mut ranges,
        r"(?:^|[^\p{L}\p{N}_])([\p{Sc}%٪][+-]?[0-9٠-٩۰-۹]+(?:[.,٫٬][0-9٠-٩۰-۹]+)*[\p{Sc}%٪])",
        TechnicalTokenKind::Number,
        1,
    );
    add_matches_with_unicode_end_boundary(
        text,
        &mut ranges,
        r"(?:^|[^\p{L}\p{N}_])([+-]?[0-9٠-٩۰-۹]+(?:[.,٫٬][0-9٠-٩۰-۹]+)*[-–][+-]?[0-9٠-٩۰-۹]+(?:[.,٫٬][0-9٠-٩۰-۹]+)*)",
        TechnicalTokenKind::Number,
        1,
    );
    add_matches(
        text,
        &mut ranges,
        r"(?i)(?-u:\b)[0-9a-f]{7,40}(?-u:\b)",
        TechnicalTokenKind::Hash,
        0,
        |value| value,
        |_| true,
    );
    add_plain_numeric_ranges(text, &mut ranges);
    // UAX #9 W4 keeps `10:30`, `3:1`, and Persian or Arabic slash dates as one
    // number. Isolating each side separately reverses them in RTL paragraphs.
    add_matches(
        text,
        &mut ranges,
        r"[0-9٠-٩۰-۹]+(?:[.,:/⁄٫٬][0-9٠-٩۰-۹]+)*",
        TechnicalTokenKind::Number,
        0,
        |value| value,
        |value| value.contains([':', '/', '⁄']),
    );

    // Compact labels such as `CN IX`, `API 2`, and `RNA/DNA` are one LTR unit, and
    // a capital that introduces a formula (`A:`, `X =`) is not English prose.
    add_matches(
        text,
        &mut ranges,
        r"(?-u:\b)[A-Z]{1,4}\s+(?:[IVXLCDM]{1,8}|[0-9]{1,3})(?-u:\b)",
        TechnicalTokenKind::Identifier,
        0,
        |value| value,
        |_| true,
    );
    add_matches(
        text,
        &mut ranges,
        r"(?-u:\b)[A-Z]{1,4}/[A-Z]{1,4}(?-u:\b)",
        TechnicalTokenKind::Identifier,
        0,
        |value| value,
        |_| true,
    );
    add_matches(
        text,
        &mut ranges,
        r"(?-u:\b)([A-Z])(?-u:\b)\s*(?:=|:|→|->)",
        TechnicalTokenKind::Identifier,
        1,
        |value| value,
        |_| true,
    );

    let custom: HashSet<String> = technical_identifiers
        .iter()
        .filter(|value| built_in_regex(r"^[A-Za-z][A-Za-z0-9_.-]*$").is_match(value))
        .map(|value| value.to_ascii_lowercase())
        .collect();
    let identifiers = built_in_regex(r"(?-u:\b)[A-Za-z][A-Za-z0-9_.-]*(?-u:\b)");
    let uppercase_prose = uses_uppercase_prose(text, &ranges);
    for found in identifiers.find_iter(text) {
        if is_technical_identifier(found.as_str(), &custom, uppercase_prose) {
            add_range(&mut ranges, found.range(), TechnicalTokenKind::Identifier);
        }
    }

    ranges.sort_by(|left, right| {
        left.byte_range
            .start
            .cmp(&right.byte_range.start)
            .then_with(|| right.byte_range.end.cmp(&left.byte_range.end))
    });
    let mut merged: Vec<RawTechnicalTokenRange> = Vec::new();
    for range in ranges {
        if let Some(previous) = merged.last_mut() {
            if range.byte_range.start <= previous.byte_range.end {
                if range.byte_range.end > previous.byte_range.end {
                    previous.byte_range.end = range.byte_range.end;
                }
                continue;
            }
        }
        merged.push(range);
    }
    let mut byte_cursor = 0;
    let mut utf16_cursor = 0;
    let mut code_point_cursor = 0;
    merged
        .into_iter()
        .map(|range| {
            for character in text[byte_cursor..range.byte_range.start].chars() {
                utf16_cursor += character.len_utf16();
                code_point_cursor += 1;
            }
            let utf16_start = utf16_cursor;
            let code_point_start = code_point_cursor;
            for character in text[range.byte_range.clone()].chars() {
                utf16_cursor += character.len_utf16();
                code_point_cursor += 1;
            }
            byte_cursor = range.byte_range.end;
            TechnicalTokenRange {
                text: text[range.byte_range.clone()].to_owned(),
                source_range: SourceRange {
                    bytes: range.byte_range.clone(),
                    utf16: utf16_start..utf16_cursor,
                    code_points: code_point_start..code_point_cursor,
                },
                byte_range: range.byte_range,
                kind: range.kind,
            }
        })
        .collect()
}
