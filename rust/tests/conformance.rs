use std::collections::BTreeSet;
use std::time::{Duration, Instant};

use bidilens_core::{
    AnalysisOptions, DetectionStrategy, Direction, Intervention, IsolationKind, OptionsError,
    SecurityReport, analyze, detect_direction, find_technical_token_ranges, format_for_display,
    needs_bidi_intervention, nested_isolations, plan_inline_isolation, scan_bidi_security,
};
use serde::Deserialize;

/// The same table is checked by the TypeScript, Kotlin, Swift, and .NET suites.
#[test]
fn numbers_phrases_and_command_prose_keep_reading_order() {
    #[rustfmt::skip]
    let cases = [
        ("جلسه ساعت ۱۰:۳۰ است", Direction::Rtl, vec!["۱۰:۳۰"]),
        ("تاریخ ۱۴۰۵/۰۱/۰۲ است", Direction::Rtl, vec!["۱۴۰۵/۰۱/۰۲"]),
        ("التاريخ هو ٢٠٢٦/١٢/٢٢ اليوم", Direction::Rtl, vec!["٢٠٢٦/١٢/٢٢"]),
        ("نسبت 3:1 و 16:9 است", Direction::Rtl, vec!["3:1", "16:9"]),
        ("او گفت hello, world و رفت و دوباره آمد", Direction::Rtl, vec!["hello, world"]),
        ("Meeting notes say שלום 10:30 שלום today", Direction::Ltr, vec!["שלום 10:30 שלום"]),
        ("The phrase سلام، دنیا is Persian", Direction::Ltr, vec!["سلام، دنیا"]),
        ("Run git status to see what changed in the project یعنی وضعیت", Direction::Ltr, vec!["git status", "یعنی وضعیت"]),
        ("برای نصب npm install react را اجرا کنید", Direction::Rtl, vec!["npm install react"]),
    ];
    for (source, direction, isolations) in cases {
        let analysis = analyze(source, &AnalysisOptions::default()).expect("valid defaults");
        assert_eq!(analysis.direction, direction, "{source}");
        let actual: Vec<_> = analysis
            .isolations
            .iter()
            .map(|range| range.text.as_str())
            .collect();
        assert_eq!(actual, isolations, "{source}");
    }
    let commands = "Run npm install and then pnpm test to check it.";
    let actual: Vec<_> = find_technical_token_ranges(commands, &[])
        .into_iter()
        .map(|range| range.text)
        .collect();
    assert_eq!(actual, ["npm install", "pnpm test"]);
}

#[test]
fn boundary_queries_and_additive_phrases_remain_whole() {
    for literal in [r"\bTB\b", "[[:<:]]TB[[:>:]]"] {
        let source = format!("برای جستجوی واژه، {literal} را وارد کنید.");
        assert_eq!(
            find_technical_token_ranges(&source, &[])
                .iter()
                .filter(|range| range.kind == bidilens_core::TechnicalTokenKind::Code)
                .map(|range| range.text.as_str())
                .collect::<Vec<_>>(),
            vec![literal]
        );
        assert_eq!(
            plan_inline_isolation(&source, Direction::Rtl, &AnalysisOptions::default())
                .unwrap()
                .iter()
                .map(|range| range.text.as_str())
                .collect::<Vec<_>>(),
            vec![literal]
        );
    }
    for literal in [
        r"\bTB",
        r"\bTB\bSuffix",
        r"prefix\bTB\b",
        r"\\bTB\b",
        "[[:<:]]TB",
        "[[:<:]]TB[[:>:]]Suffix",
    ] {
        assert!(
            !find_technical_token_ranges(literal, &[])
                .iter()
                .any(|range| range.kind == bidilens_core::TechnicalTokenKind::Code)
        );
    }
    let options = AnalysisOptions::default();
    for literal in [r"\bTB\b", "[[:<:]]TB[[:>:]]"] {
        for word in ["é", "ش", "²", "Ⅳ", "𝒜", "𐒠"] {
            for source in [format!("{word}{literal}"), format!("{literal}{word}")] {
                assert!(
                    !find_technical_token_ranges(&source, &[])
                        .iter()
                        .any(|range| range.kind == bidilens_core::TechnicalTokenKind::Code),
                    "{source}"
                );
            }
        }
    }
    assert_eq!(
        plan_inline_isolation("دفاع IgM + complement مهم است.", Direction::Rtl, &options)
            .unwrap()
            .iter()
            .map(|range| range.text.as_str())
            .collect::<Vec<_>>(),
        vec!["IgM + complement"]
    );
    for separator in [": ", ", ", "\n+ ", "\u{2029}+ "] {
        let source = format!("دفاع IgM{separator}complement مهم است.");
        assert!(
            !plan_inline_isolation(&source, Direction::Rtl, &options)
                .unwrap()
                .iter()
                .any(|range| range.text.contains(separator))
        );
    }
    assert!(
        plan_inline_isolation(r"Use \bTB\b + complement", Direction::Ltr, &options)
            .unwrap()
            .is_empty()
    );
}

#[test]
fn compact_numbers_and_percentages_remain_units() {
    for token in [
        "1,000,000",
        "۱٬۰۰۰٬۰۰۰",
        "۱۲۳٫۴۵",
        "۱۲٫۵",
        "١٢٫٥٠",
        "12.5",
        "-۱۲٫۵",
        "۱٬۲۳۴٫۵",
        "+۱۲٫۵٪",
        "€۱۲٫۵",
        "۱۲٫۵–۱۵٫۵",
        "50%",
        "۵۰٪",
        "%50",
        "٪۵۰",
    ] {
        let source = format!("👋 مقدار {token} است.");
        let ranges =
            plan_inline_isolation(&source, Direction::Rtl, &AnalysisOptions::default()).unwrap();
        assert_eq!(
            ranges
                .iter()
                .map(|range| range.text.as_str())
                .collect::<Vec<_>>(),
            vec![token]
        );
        for range in ranges {
            assert_eq!(&source[range.source_range.bytes], token);
        }
    }
    assert_eq!(
        find_technical_token_ranges("1,000,000x", &[])
            .iter()
            .map(|range| range.text.as_str())
            .collect::<Vec<_>>(),
        vec!["1,000"]
    );
    assert!(find_technical_token_ranges("123x", &[]).is_empty());
}

#[test]
fn display_math_preserves_paragraph_safe_isolation() {
    for math in [
        "$$\nx = y\n$$",
        "$$\r\nx = y\r\n$$",
        "\\[\nx = y\n\\]",
        "\\[x = y\\]",
    ] {
        let source = format!("سلام {math} تمام");
        assert_eq!(
            find_technical_token_ranges(&source, &[])
                .iter()
                .filter(|range| range.kind == bidilens_core::TechnicalTokenKind::Math)
                .map(|range| range.text.as_str())
                .collect::<Vec<_>>(),
            vec![math]
        );
        for range in
            plan_inline_isolation(&source, Direction::Rtl, &AnalysisOptions::default()).unwrap()
        {
            assert!(!range.text.contains(['\r', '\n']));
            assert_eq!(&source[range.source_range.bytes], range.text);
        }
    }
    for source in ["$x\ny$", "\\(x\ny\\)", "\\\\[x\\]", "\\[x", "$$\nx"] {
        assert!(
            !find_technical_token_ranges(source, &[])
                .iter()
                .any(|range| range.kind == bidilens_core::TechnicalTokenKind::Math)
        );
    }
}

#[test]
fn explicit_exclusion_is_honored_in_first_strong_modes() {
    for strategy in [
        DetectionStrategy::FirstStrong,
        DetectionStrategy::StrictUax9,
    ] {
        let automatic = AnalysisOptions {
            strategy,
            ..AnalysisOptions::default()
        };
        assert_eq!(
            detect_direction("React فارسی", &automatic),
            Ok(Direction::Ltr)
        );
        assert_eq!(
            detect_direction(
                "React فارسی",
                &automatic.clone().with_technical_token_exclusion(true)
            ),
            Ok(Direction::Rtl)
        );
        assert_eq!(
            detect_direction(
                "React فارسی",
                &automatic.with_technical_token_exclusion(false)
            ),
            Ok(Direction::Ltr)
        );
    }
}

#[test]
fn commands_are_conservative_and_urls_trim_mixed_closers() {
    for source in [
        "go is a verb that means رفتن.",
        "python is a language for humans زبان.",
        "git is a great tool ابزار.",
    ] {
        assert!(
            !find_technical_token_ranges(source, &[])
                .iter()
                .any(|r| r.kind == bidilens_core::TechnicalTokenKind::Command)
        );
    }
    for source in [
        "npm install",
        "pnpm run test",
        "git status",
        "go run main.go",
        "python -m pip",
        "node script.js",
    ] {
        assert!(
            find_technical_token_ranges(source, &[])
                .iter()
                .any(|r| r.kind == bidilens_core::TechnicalTokenKind::Command)
        );
    }
    for (source, expected) in [
        ("برو https://example.com/foo)]!", "https://example.com/foo"),
        (
            "برو https://example.com/foo(bar))].",
            "https://example.com/foo(bar)",
        ),
    ] {
        assert_eq!(
            find_technical_token_ranges(source, &[])
                .iter()
                .find(|r| r.kind == bidilens_core::TechnicalTokenKind::Url)
                .unwrap()
                .text,
            expected
        );
    }
}

#[test]
fn strict_uax9_skips_isolates_and_resets_at_paragraph_boundaries() {
    let options = AnalysisOptions {
        strategy: DetectionStrategy::StrictUax9,
        ..AnalysisOptions::default()
    };
    for text in [
        "\u{2067}עברית\u{2069} ordinary",
        "\u{2067}א\u{2066}ABC\u{2069}ב\u{2069} ordinary",
    ] {
        assert_eq!(detect_direction(text, &options), Ok(Direction::Ltr));
    }
    assert_eq!(
        detect_direction("\u{2067}עברית ordinary", &options),
        Ok(Direction::Neutral)
    );
    for separator in [
        "\n", "\r\n", "\r", "\u{85}", "\u{1c}", "\u{1d}", "\u{1e}", "\u{2029}",
    ] {
        assert_eq!(
            detect_direction(&format!("\u{2067}עברית{separator}ordinary"), &options),
            Ok(Direction::Ltr)
        );
    }
}

#[test]
fn amount_range_path_and_math_boundaries() {
    for token in [
        "$10",
        "€12.50",
        "£25",
        "۱۰€",
        "10-20",
        "10–20",
        "-10--2",
        "۱۰-۲۰",
        "١٠-٢٠",
    ] {
        let source = format!("👋 مقدار {token} است.");
        let ranges =
            plan_inline_isolation(&source, Direction::Rtl, &AnalysisOptions::default()).unwrap();
        assert_eq!(
            ranges
                .iter()
                .map(|range| range.text.as_str())
                .collect::<Vec<_>>(),
            [token]
        );
    }
    for quote in ["\"", "'", "“", "”", "«", "»"] {
        let source = format!("مسیر {quote}/usr/local/bin{quote} است.");
        assert_eq!(
            find_technical_token_ranges(&source, &[])
                .iter()
                .map(|range| range.text.as_str())
                .collect::<Vec<_>>(),
            ["/usr/local/bin"]
        );
    }
    let math = |source: &str| {
        find_technical_token_ranges(source, &[])
            .into_iter()
            .filter(|range| range.kind == bidilens_core::TechnicalTokenKind::Math)
            .map(|range| range.text)
            .collect::<Vec<_>>()
    };
    for source in ["$ x$", "$x $", "$10 and $20", "\\$x\\$"] {
        assert!(math(source).is_empty(), "{source}");
    }
    assert_eq!(
        find_technical_token_ranges("هزینه این کتاب $10 و آن یکی $20 است.", &[])
            .iter()
            .map(|range| range.text.as_str())
            .collect::<Vec<_>>(),
        ["$10", "$20"]
    );
    assert_eq!(math("قیمت $10 است و $x+1$ درست است."), ["$x+1$"]);
    assert_eq!(math("$x\\$y$"), ["$x\\$y$"]);
    for space in ['\u{feff}', '\u{a0}', '\u{202f}'] {
        for source in [format!("${space}x$"), format!("$x{space}$")] {
            assert!(math(&source).is_empty());
        }
    }
    for content in ['\u{85}', '\u{1c}'] {
        let source = format!("${content}x$");
        assert_eq!(math(&source), [source]);
    }
}

#[test]
fn isolation_ranges_stay_inside_paragraphs() {
    for separator in [
        "\n", "\r\n", "\r", "\u{85}", "\u{1c}", "\u{1d}", "\u{1e}", "\u{2029}",
    ] {
        let source = format!("سلام React{separator}JavaScript");
        let plans =
            plan_inline_isolation(&source, Direction::Rtl, &AnalysisOptions::default()).unwrap();
        assert_eq!(
            plans
                .iter()
                .map(|value| value.text.as_str())
                .collect::<Vec<_>>(),
            ["React", "JavaScript"]
        );
    }
}

#[test]
fn deep_formatting_stack_has_bounded_work() {
    let count = 32_000;
    let source = format!("{}{}", "\u{2066}".repeat(count), "\u{202c}".repeat(count));
    let started = Instant::now();
    let report = scan_bidi_security(&source);
    assert_eq!(
        report
            .findings
            .iter()
            .filter(|f| f.code == "BIDI_UNMATCHED_PDF")
            .count(),
        count
    );
    assert!(started.elapsed() < Duration::from_secs(5));
}

#[derive(Debug, Deserialize)]
struct Fixture {
    id: String,
    text: String,
    expected: String,
    #[serde(rename = "expectedIsolations")]
    expected_isolations: Option<Vec<ExpectedIsolation>>,
    #[serde(rename = "expectedSecurityCodes")]
    expected_security_codes: Option<Vec<String>>,
}

#[derive(Debug, Deserialize, PartialEq)]
struct ExpectedIsolation {
    text: String,
    direction: String,
    kind: String,
}

fn corpus() -> Vec<Fixture> {
    serde_json::from_str(include_str!("../../corpus/cases.json"))
        .expect("the checked corpus must deserialize")
}

fn direction(value: &str) -> Direction {
    match value {
        "ltr" => Direction::Ltr,
        "rtl" => Direction::Rtl,
        "neutral" | "auto" => Direction::Neutral,
        unexpected => panic!("unexpected direction {unexpected}"),
    }
}

fn kind(value: IsolationKind) -> &'static str {
    match value {
        IsolationKind::Code => "code",
        IsolationKind::Url => "url",
        IsolationKind::Email => "email",
        IsolationKind::Path => "path",
        IsolationKind::Version => "version",
        IsolationKind::Hash => "hash",
        IsolationKind::Identifier => "identifier",
        IsolationKind::Number => "number",
        IsolationKind::Command => "command",
        IsolationKind::Math => "math",
        IsolationKind::Html => "html",
        IsolationKind::OppositeDirectionRun => "opposite-direction-run",
    }
}

#[test]
fn shared_corpus_direction_contract() {
    let fixtures = corpus();
    assert_eq!(
        fixtures.len(),
        948,
        "corpus size changed; review the Rust gate"
    );
    let options = AnalysisOptions::default();
    let failures: Vec<_> = fixtures
        .iter()
        .filter_map(|fixture| {
            let actual = detect_direction(&fixture.text, &options).expect("valid defaults");
            (actual != direction(&fixture.expected)).then(|| {
                format!(
                    "{}: expected {}, received {actual:?}",
                    fixture.id, fixture.expected
                )
            })
        })
        .collect();
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}

/// Generated by `scripts/generate-native-parity-corpus.ts` for every port.
#[test]
fn native_parity_contract() {
    let name = |value| match value {
        Direction::Ltr => "ltr",
        Direction::Rtl => "rtl",
        Direction::Neutral => "neutral",
    };
    let options = AnalysisOptions::default();
    let rows: Vec<_> = include_str!("../../corpus/native-parity.tsv")
        .lines()
        .collect();
    assert_eq!(rows.len(), 2241, "parity corpus size changed");
    let failures: Vec<_> = rows
        .into_iter()
        .filter_map(|row| {
            let (text, expected) = row.split_once('\t').expect("text column");
            let analysis = analyze(text, &options).expect("valid defaults");
            let ranges: Vec<_> = analysis
                .isolations
                .iter()
                .map(|range| {
                    format!(
                        "{}-{}:{}:{}",
                        range.source_range.utf16.start,
                        range.source_range.utf16.end,
                        name(range.direction),
                        kind(range.kind).replace('-', "")
                    )
                })
                .collect();
            let actual = format!("{}\t{}", name(analysis.direction), ranges.join(","));
            (actual != expected).then(|| format!("{text}: expected {expected}, received {actual}"))
        })
        .collect();
    assert!(
        failures.is_empty(),
        "{} differences:\n{}",
        failures.len(),
        failures.join("\n")
    );
}

#[test]
fn shared_corpus_isolation_contract() {
    let options = AnalysisOptions::default();
    let mut checked = 0;
    let mut failures = Vec::new();
    for fixture in corpus() {
        let Some(expected) = fixture.expected_isolations else {
            continue;
        };
        checked += 1;
        let block_direction = match direction(&fixture.expected) {
            Direction::Neutral => options.inherited_direction,
            resolved => resolved,
        };
        let actual: Vec<_> = plan_inline_isolation(&fixture.text, block_direction, &options)
            .expect("resolved block direction")
            .into_iter()
            .map(|isolation| ExpectedIsolation {
                text: isolation.text,
                direction: match isolation.direction {
                    Direction::Ltr => "ltr",
                    Direction::Rtl => "rtl",
                    Direction::Neutral => "auto",
                }
                .to_owned(),
                kind: kind(isolation.kind).to_owned(),
            })
            .collect();
        if actual != expected {
            failures.push(format!(
                "{}:\nexpected {expected:#?}\nactual {actual:#?}",
                fixture.id
            ));
        }
    }
    assert!(
        checked >= 190,
        "expected at least 190 explicit isolation plans"
    );
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}

#[test]
fn shared_corpus_security_contract() {
    let mut checked = 0;
    let mut failures = Vec::new();
    for fixture in corpus() {
        let Some(expected) = fixture.expected_security_codes else {
            continue;
        };
        checked += 1;
        let actual: BTreeSet<_> = scan_bidi_security(&fixture.text)
            .findings
            .into_iter()
            .map(|finding| finding.code.to_owned())
            .collect();
        let expected: BTreeSet<_> = expected.into_iter().collect();
        if actual != expected {
            failures.push(format!(
                "{}: expected {expected:?}, received {actual:?}",
                fixture.id
            ));
        }
    }
    assert!(checked >= 5, "security fixtures unexpectedly disappeared");
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}

#[test]
fn ordinary_ltr_is_an_exact_no_op() {
    let source = "React is a popular JavaScript library.";
    let options = AnalysisOptions::default();
    let analysis = analyze(source, &options).expect("valid defaults");
    assert_eq!(analysis.direction, Direction::Ltr);
    assert!(!analysis.intervention_required);
    assert!(analysis.isolations.is_empty());
    assert_eq!(analysis.text, source);
    assert_eq!(format_for_display(&analysis), source);
}

#[test]
fn persian_majority_ignores_leading_product_name() {
    let source = "React یک کتابخانه جاوااسکریپت بسیار محبوب است.";
    let analysis = analyze(source, &AnalysisOptions::default()).expect("valid defaults");
    assert_eq!(analysis.direction, Direction::Rtl);
    assert_eq!(analysis.raw_first_strong, Direction::Ltr);
    assert_eq!(analysis.first_strong, Direction::Rtl);
    assert!(analysis.mixed);
    assert!(analysis.intervention_required);
    assert_eq!(analysis.isolations[0].text, "React");
    assert_eq!(analysis.isolations[0].kind, IsolationKind::Identifier);
}

#[test]
fn english_majority_keeps_persian_run_isolated() {
    let source = "The Persian word کتاب means book.";
    let analysis = analyze(source, &AnalysisOptions::default()).expect("valid defaults");
    assert_eq!(analysis.direction, Direction::Ltr);
    assert!(analysis.intervention_required);
    assert!(analysis.isolations.iter().any(|value| {
        value.text == "کتاب"
            && value.direction == Direction::Rtl
            && value.kind == IsolationKind::OppositeDirectionRun
    }));
}

#[test]
fn opposite_direction_isolation_keeps_trailing_combining_marks() {
    let source = "The word مثلاً appears here.";
    let isolations = plan_inline_isolation(source, Direction::Ltr, &AnalysisOptions::default())
        .expect("resolved block direction");
    assert!(isolations.iter().any(|isolation| {
        isolation.text == "مثلاً"
            && isolation.direction == Direction::Rtl
            && isolation.kind == IsolationKind::OppositeDirectionRun
    }));
}

#[test]
fn hyphenated_english_compounds_stay_natural_language_evidence() {
    // A hyphen is ordinary English compounding. Excluding these tokens removes
    // only LTR evidence, which would silently bias mixed blocks toward RTL.
    let source = "The well-known state-of-the-art open-source کتابخانه";
    let analysis = analyze(source, &AnalysisOptions::default()).expect("valid defaults");
    assert_eq!(analysis.direction, Direction::Ltr);
    assert!(find_technical_token_ranges(source, &[]).is_empty());
    // A segment that is itself a known technical word still excludes the token.
    assert_eq!(
        find_technical_token_ranges("react-markdown", &[]).len(),
        1,
        "a known technical segment must still be recognized"
    );
}

#[test]
fn emphasized_uppercase_prose_is_evidence_but_acronyms_are_technical() {
    let shouted = "PLEASE READ THIS IMPORTANT WARNING کتاب";
    let analysis = analyze(shouted, &AnalysisOptions::default()).expect("valid defaults");
    assert_eq!(analysis.direction, Direction::Ltr);
    assert!(find_technical_token_ranges(shouted, &[]).is_empty());
    // Inside mixed-case prose the same shape is an acronym again.
    let acronyms = find_technical_token_ranges("Use the HTTP API for this", &[]);
    assert_eq!(acronyms.len(), 2);
    let acronym_phrase = find_technical_token_ranges("HTTP API", &[]);
    assert_eq!(acronym_phrase.len(), 2);
}

#[test]
fn forced_physical_alignment_does_not_change_semantic_direction() {
    let source = "این متن فارسی است.";
    let analysis = analyze(source, &AnalysisOptions::default()).expect("valid defaults");
    assert_eq!(analysis.direction, Direction::Rtl);
    // Alignment is intentionally owned by the host widget. A developer may
    // render this semantic RTL paragraph at physical left without changing it.
    assert_eq!(analysis.text, source);
}

#[test]
fn inherited_rtl_context_intervenes_for_ltr_text_without_reclassifying_it() {
    let options = AnalysisOptions {
        inherited_direction: Direction::Rtl,
        ..AnalysisOptions::default()
    };
    let analysis = analyze("hello", &options).expect("valid options");
    assert_eq!(analysis.direction, Direction::Ltr);
    assert!(analysis.intervention_required);
}

#[test]
fn explicit_always_mode_annotates_otherwise_plain_ltr() {
    let options = AnalysisOptions {
        intervention: Intervention::Always,
        ..AnalysisOptions::default()
    };
    assert!(needs_bidi_intervention("hello", &options));
}

#[test]
fn first_strong_mode_observes_a_leading_technical_identifier() {
    let options = AnalysisOptions {
        strategy: DetectionStrategy::FirstStrong,
        ..AnalysisOptions::default()
    };
    assert_eq!(
        detect_direction("React یک کتابخانه است", &options).expect("valid options"),
        Direction::Ltr
    );
}

#[test]
fn forced_strategies_and_inheritance_are_explicit() {
    let mut options = AnalysisOptions {
        strategy: DetectionStrategy::Rtl,
        ..AnalysisOptions::default()
    };
    assert_eq!(detect_direction("hello", &options), Ok(Direction::Rtl));
    options.strategy = DetectionStrategy::Ltr;
    assert_eq!(detect_direction("سلام", &options), Ok(Direction::Ltr));
    options.strategy = DetectionStrategy::Inherit;
    options.inherited_direction = Direction::Rtl;
    assert_eq!(detect_direction("123", &options), Ok(Direction::Rtl));
}

#[test]
fn invalid_options_are_rejected() {
    let neutral_inherited = AnalysisOptions {
        inherited_direction: Direction::Neutral,
        ..AnalysisOptions::default()
    };
    assert_eq!(
        neutral_inherited.validate(),
        Err(OptionsError::NeutralInheritedDirection)
    );
    let zero_minimum = AnalysisOptions {
        minimum_strong_characters: 0,
        ..AnalysisOptions::default()
    };
    assert_eq!(
        zero_minimum.validate(),
        Err(OptionsError::ZeroMinimumStrongCharacters)
    );
    let low_threshold = AnalysisOptions {
        majority_threshold: 0.49,
        ..AnalysisOptions::default()
    };
    assert_eq!(
        low_threshold.validate(),
        Err(OptionsError::InvalidMajorityThreshold)
    );
    let high_threshold = AnalysisOptions {
        majority_threshold: 1.01,
        ..AnalysisOptions::default()
    };
    assert_eq!(
        high_threshold.validate(),
        Err(OptionsError::InvalidMajorityThreshold)
    );
    assert_eq!(
        plan_inline_isolation("hello", Direction::Neutral, &AnalysisOptions::default()),
        Err(OptionsError::NeutralBlockDirection)
    );
}

#[test]
fn source_offsets_cover_bytes_utf16_and_code_points() {
    let source = "😀 React سلام";
    let tokens = find_technical_token_ranges(source, &[]);
    let react = tokens
        .iter()
        .find(|token| token.text == "React")
        .expect("React token");
    assert_eq!(react.byte_range, 5..10);
    assert_eq!(react.source_range.utf16, 3..8);
    assert_eq!(react.source_range.code_points, 2..7);
}

#[test]
fn all_unicode_paragraph_separators_split_analysis_without_changing_source() {
    for separator in ["\u{0085}", "\u{001C}", "\u{001D}", "\u{001E}", "\u{2029}"] {
        let source = format!("Hello{separator}سلام");
        let analysis = analyze(&source, &AnalysisOptions::default()).expect("valid defaults");
        assert_eq!(analysis.paragraphs.len(), 2, "separator {separator:?}");
        assert_eq!(analysis.paragraphs[0].text, "Hello");
        assert_eq!(analysis.paragraphs[1].text, "سلام");
        assert_eq!(analysis.paragraphs[0].direction, Direction::Ltr);
        assert_eq!(analysis.paragraphs[1].direction, Direction::Rtl);
        assert_eq!(analysis.text, source);
    }
}

#[test]
fn security_reports_controls_balance_and_invisibles() {
    let report = scan_bidi_security("safe\u{202E}hidden\u{200B}");
    let codes: BTreeSet<_> = report.findings.iter().map(|value| value.code).collect();
    assert!(codes.contains("BIDI_OVERRIDE_CONTROL"));
    assert!(codes.contains("BIDI_UNCLOSED_EMBEDDING"));
    assert!(codes.contains("HIDDEN_ZERO_WIDTH_SPACE"));
    assert!(!report.safe);
}

#[test]
fn formatting_controls_do_not_balance_across_paragraph_boundaries() {
    for separator in [
        "\n", "\r", "\r\n", "\u{0085}", "\u{001C}", "\u{001D}", "\u{001E}", "\u{2029}",
    ] {
        let source = format!("{}before{separator}after{}", '\u{202E}', '\u{202C}');
        let report = scan_bidi_security(&source);
        let codes: BTreeSet<_> = report.findings.iter().map(|value| value.code).collect();
        assert!(
            codes.contains("BIDI_UNCLOSED_EMBEDDING"),
            "missing unclosed embedding for {separator:?}"
        );
        assert!(
            codes.contains("BIDI_UNMATCHED_PDF"),
            "missing unmatched PDF for {separator:?}"
        );
    }
}

#[test]
fn formatting_controls_balance_within_one_paragraph() {
    let report = scan_bidi_security("before\u{202E}inside\u{202C}after");
    assert!(!report.findings.iter().any(|finding| matches!(
        finding.code,
        "BIDI_UNCLOSED_EMBEDDING" | "BIDI_UNMATCHED_PDF"
    )));
}

#[test]
fn isolates_do_not_balance_across_paragraph_boundaries() {
    let report = scan_bidi_security("\u{2067}before\u{2029}after\u{2069}");
    let codes: BTreeSet<_> = report.findings.iter().map(|value| value.code).collect();
    assert!(codes.contains("BIDI_UNCLOSED_ISOLATE"));
    assert!(codes.contains("BIDI_UNMATCHED_PDI"));
}

#[test]
fn isolates_balance_within_one_paragraph() {
    let report = scan_bidi_security("\u{2067}inside\u{2069}");
    assert!(
        !report
            .findings
            .iter()
            .any(|finding| matches!(finding.code, "BIDI_UNCLOSED_ISOLATE" | "BIDI_UNMATCHED_PDI"))
    );
}

#[test]
fn default_security_report_matches_an_empty_scan() {
    assert_eq!(SecurityReport::default(), scan_bidi_security(""));
}

#[test]
fn security_scan_avoids_quadratic_offsets_for_dense_invisible_text() {
    const FINDINGS: usize = 20_000;
    let source = "\u{200B}".repeat(FINDINGS);
    let started = Instant::now();
    let report = scan_bidi_security(&source);
    let elapsed = started.elapsed();

    assert_eq!(report.findings.len(), FINDINGS);
    assert_eq!(
        report.findings.last().expect("last finding").source_range,
        bidilens_core::SourceRange {
            bytes: (source.len() - '\u{200B}'.len_utf8())..source.len(),
            utf16: (FINDINGS - 1)..FINDINGS,
            code_points: (FINDINGS - 1)..FINDINGS,
        }
    );
    assert!(
        elapsed < Duration::from_secs(2),
        "dense security scan took {elapsed:?}; source offsets may have regressed to quadratic work"
    );
}

#[test]
fn technical_scan_attaches_dense_source_offsets_after_merging() {
    const TOKENS: usize = 10_000;
    let source = "React ".repeat(TOKENS);
    let started = Instant::now();
    let ranges = find_technical_token_ranges(&source, &[]);
    let elapsed = started.elapsed();

    assert_eq!(ranges.len(), TOKENS);
    assert_eq!(
        ranges.last().expect("last range").source_range,
        bidilens_core::SourceRange {
            bytes: ((TOKENS - 1) * 6)..((TOKENS - 1) * 6 + 5),
            utf16: ((TOKENS - 1) * 6)..((TOKENS - 1) * 6 + 5),
            code_points: ((TOKENS - 1) * 6)..((TOKENS - 1) * 6 + 5),
        }
    );
    assert!(
        elapsed < Duration::from_secs(2),
        "dense technical scan took {elapsed:?}; source offsets may have regressed to quadratic work"
    );
}

#[test]
fn display_keeps_an_rtl_phrase_whole_around_a_value() {
    // `[` opens an RTL isolate and `{` an LTR one.
    for phrase in [
        "[مدت {10-20} دقیقه]",
        "[سلام {-5} دنیا]",
        "[مرحبا {12:30 PM} يا عالم]",
        "[سلام {5 + 7} دنیا]",
        "[از {10-20} تا {30-40} دقیقه]",
        "[مدت 10 دقیقه]",
        "[سلام] and {10-20} [دنیا]",
        "[سلام] {API} [دنیا]",
        "😀 [مدت {10-20} دقیقه]",
    ] {
        let expected = format!("Meeting notes say {phrase} this morning.");
        let source = expected.replace(['[', ']', '{', '}'], "");
        let analysis = analyze(&source, &AnalysisOptions::default()).expect("valid defaults");
        let display = expected
            .replace('[', "\u{2067}")
            .replace('{', "\u{2066}")
            .replace([']', '}'], "\u{2069}");
        assert_eq!(format_for_display(&analysis), display);
        for isolation in nested_isolations(&analysis) {
            let range = isolation.source_range;
            assert_eq!(&source[range.bytes.clone()], isolation.text);
            assert_eq!(
                source[..range.bytes.start].chars().count(),
                range.code_points.start
            );
            assert_eq!(
                source[..range.bytes.end].encode_utf16().count(),
                range.utf16.end
            );
        }
    }
}

#[test]
fn display_formatting_is_transient_and_balanced() {
    let source = "React یک کتابخانه است.";
    let analysis = analyze(source, &AnalysisOptions::default()).expect("valid defaults");
    let display = format_for_display(&analysis);
    assert_eq!(analysis.text, source);
    assert!(display.contains("\u{2066}React\u{2069}"));
    assert_eq!(
        display.matches('\u{2066}').count() + display.matches('\u{2067}').count(),
        display.matches('\u{2069}').count()
    );
}

#[test]
fn repetitive_input_stays_linear() {
    // Each unit once made planning recount or rescan the text for every isolate.
    for unit in [
        "\u{633} API ",
        "\u{633}a,",
        "a-",
        "a@",
        "git a ",
        "1,",
        "1-",
        "A/",
        "\u{633}\n",
    ] {
        let text = unit.repeat(32_768 / unit.len());
        let started = Instant::now();
        let analysis = analyze(&text, &AnalysisOptions::default()).expect("valid options");
        assert_eq!(analysis.text, text);
        let elapsed = started.elapsed();
        assert!(
            elapsed < Duration::from_secs(10),
            "{unit:?} took {elapsed:?}"
        );
    }
}
