# Conformance report

This page says which behavior follows a published standard, which is a BidiLens
heuristic, and what has not been verified. It describes the current source, not
a released package. Release evidence is in
[npm 0.6.0](releases/npm-0.6.0.md).

BidiLens does not reorder text. The browser or native text engine runs the
Unicode Bidirectional Algorithm (UAX #9). BidiLens chooses a base direction and
the ranges to isolate.

## Rules that come from a standard

All tables use Unicode 17.0.0. [unicode/README.md](../unicode/README.md) lists
the source files and checksums.

| Behavior | Standard | Check |
|---|---|---|
| `strict-uax9` base direction | UAX #9 P2 and P3 | All 222,944 applicable sequences in the official `BidiTest.txt` (`packages/core/src/uax9.test.ts`) |
| Strong character classes | UCD `Bidi_Class` | Tables generated from `DerivedBidiClass.txt` for all five implementations; `pnpm run unicode:check` |
| Grapheme boundaries in the web core | UAX #29 | Every vector in the official `GraphemeBreakTest.txt` |
| Paragraph splitting | UAX #9 P1 separators | Unit tests, including CR, LF and CRLF |
| Unbalanced isolates, embeddings and overrides | UAX #9 X1–X8 and BD9 | Unit tests in all five implementations |

`BidiTest.txt` lists sequences of bidi classes and their resolved levels. A
sequence is applicable when its automatic result equals exactly one of the LTR
and RTL results, because that identifies the paragraph level. Sequences with a
paragraph separator are left out. UAX #9 gives level 0 to a paragraph without a
strong character; BidiLens reports it as `neutral`, and the test treats that as
LTR.

`first-strong` ignores existing isolate controls when it looks for the first
strong character, so it is not a P2 implementation. Use `strict-uax9` for that.

## Rules that are heuristics

No standard defines these. Their tests show that behavior is stable, not that it
is right for every sentence.

- `content-majority`, the default, and its grammar-word evidence.
- Technical-token recognition: names, commands, paths, versions and formulas.
- Isolation of a whole visible term, such as `5mg` or `f(x)`.
- `HIDDEN_*` security findings, such as a zero-width space in an identifier.

## Ports

The TypeScript core is the reference. Kotlin, Rust, Swift and .NET each check
948 direction fixtures and the 2,255 rows of
[`native-parity.tsv`](../corpus/README.md#native-parity-table), which hold the
direction and exact isolation ranges. CI fails when any port differs. The rows
include 555 of the 621 single-line official grapheme vectors beside a word. The
other 66 contain U+0000, which a text table cannot hold; only the TypeScript
test reads them.

The ranges in this table are generated from the TypeScript planner. It proves
that the ports agree, not that a decision is right.

The ports do not include direction streaming. The shared table includes ten
supplementary-character boundary cases: for example, in `𞤀../a/b` the
first dot touches a letter but the second starts `./a/b` at UTF-16 offset 3.
Earlier Kotlin and .NET source started the path two code units later.

## Rendering

| Engine | Where it runs | What is measured |
|---|---|---|
| Chromium, Firefox, WebKit | CI, on Windows | Painted glyph order, copied text, selection, alignment and screenshots |
| Android Views and Compose | CI, API 35 emulator | Layout direction and the parity table on the device's regex engine |
| UIKit and SwiftUI | CI, iPhone simulator | Direction, alignment, restoration and simulated composition |
| WPF | CI, on Windows | Flow direction and restoration |

Screenshots are compared only on Windows with Arial. `tests/visual/terms.spec.ts`
reads the painted position of every character in 68 terms, including chat handles.

## Language coverage

Counts are fixtures by first tag. None has been reviewed by a native speaker.

| First tag | Fixtures | With expected isolates | With a foreign Persian suffix |
|---|---:|---:|---:|
| Persian | 281 | 69 | 0 |
| Arabic | 141 | 40 | 33 |
| Hebrew | 132 | 30 | 34 |
| Urdu | 90 | 30 | 20 |
| Kurdish Sorani | 60 | 0 | 20 |
| Pashto | 40 | 0 | 13 |

The last column counts a subset, not additional fixtures. These 120
mixed-language templates use a Persian continuation after a technical
token. See [how to select review cases](../corpus/README.md#what-the-numbers-mean).

Sindhi, Syriac, Divehi and Yiddish have no dedicated fixtures.

The [controlled insertion test](DIRECTION_BENCHMARK.md#controlled-isolation-check)
separately measures missed and extra ranges on external text fragments.
It does not add reviewed fixtures to this table. To review a case, open a
[language review](https://github.com/CodeinScrubs/BidiLens/issues/new?template=language_review.yml)
with its exact ID and proposed corrections. Keep source permission, dialect,
review date and adjudication separate from the automated test result.

## Not verified

- Judgment of the expected results by native readers.
- Physical phones and tablets. CI targets an API 35 emulator; the
  [historical API 36.1 run](V1_BUILD_REPORT.md) is not current release evidence.
- Real input methods, dictation and third-party keyboards.
- Screen-reader output. See the [manual observation protocol](ACCESSIBILITY.md#record-one-reproducible-observation).
- Accuracy on chat, medical or news text. The corpus is a regression set; the
  [direction benchmark](DIRECTION_BENCHMARK.md) covers README files only.
