# Direction accuracy on text BidiLens did not write

Measured on 2026-12-26 and reproduced on 2026-12-31 from the pinned sources
and package versions below. The BidiLens row uses source, not a released package.

The [fixture corpus](../corpus/README.md) was written alongside BidiLens, so it
cannot show how BidiLens does on new text. This test uses 413 README files from
public GitHub repositories. The label comes from the file, not from a direction
library or a reader: prose in a Persian README is taken to be right-to-left. One
rule was added after reading these files: a quotation mark inside a Hebrew
abbreviation is not a quotation. It did not change the numbers for RTL files.

Each cell is the number of lines whose direction differs from the label.

| Library | Persian | Arabic | Hebrew | Urdu | English |
|---|---:|---:|---:|---:|---:|
| Lines | 1,512 | 1,456 | 964 | 824 | 167 |
| BidiLens | **21 (1.4%)** | **12 (0.8%)** | **14 (1.5%)** | **8 (1.0%)** | 8 (4.8%) |
| `react-rtl-utils` 1.0.1 | 148 (9.8%) | 117 (8.0%) | 104 (10.8%) | 109 (13.2%) | **2 (1.2%)** |
| `@rtl-resolver/core` 0.2.0 | 311 (20.6%) | 301 (20.7%) | 185 (19.2%) | 310 (37.6%) | 17 (10.2%) |
| `bidi-js` 1.1.0 automatic paragraph level | 328 (21.7%) | 335 (23.0%) | 211 (21.9%) | 328 (39.8%) | 16 (9.6%) |
| `direction` 2.0.1 | 381 (25.2%) | 343 (23.6%) | 225 (23.3%) | 333 (40.4%) | 16 (9.6%) |

The [marked-bidi](https://github.com/markedjs/marked-bidi) and
[markdown-it-bidi](https://github.com/dobidi/markdown-it-bidi) examples emit
`dir="auto"`. Neither Markdown adapter was scored above. A Unicode paragraph
level is not a browser measurement, particularly for nested markup.

## Where BidiLens is wrong

- **English lines that quote RTL text.** `react-rtl-utils` counts every letter
  and does better here. BidiLens leaves out technical names, so a line such as
  `lang = DataHelper.detect_language("سلام دنیا")` has only Persian letters left.
  Marking code as code avoids this.
- **RTL lines with a long English list or aside**, such as a sentence that ends
  in twelve product names. Ignoring text in round and square brackets was tried.
  Over all five languages it fixed 15 of the 64 errors and caused 44 new ones.

## Limits

- READMEs are technical text. Chat, medicine and news may differ.
- Only lines that mix both scripts are counted. Code blocks, tables and language
  switchers are left out.
- The English sample is small. Six of its lines were Hebrew or Arabic sentences
  and were removed by hand; `mislabelledLines` in
  [`readme-sources.json`](../corpus/readme-sources.json) identifies them. Some
  RTL files may contain mislabelled lines that were not removed.
- This measures base direction only. It does not compare other features such
  as layout, locale selection, inline isolation or full Unicode reordering.

## Short mixed messages and browser baselines

The [64 examples](../scripts/fixtures/mixed-prose.json) are deliberately
balanced by intended direction. They were written before the comparison on
2026-12-31, not independently adjudicated. Each input is plain text, with no
locale hint. Entries are **disagreements**; fewer is better.

| Method | RTL base (32) | English mixed (24) | LTR controls (8) | Total (64) |
|---|---:|---:|---:|---:|
| BidiLens source and npm 0.6.0 | 1 | 6 | 0 | 7 |
| `react-rtl-utils` | 7 | 6 | 0 | 13 |
| `direction` | 15 | 8 | 0 | 23 |
| `@rtl-resolver/core` | 15 | 8 | 0 | 23 |
| `bidi-js` automatic paragraph level | 16 | 8 | 0 | 24 |
| Browser `dir="auto"` (each engine) | 16 | 8 | 0 | 24 |

The last row reads computed direction in Chromium 161.0.8219.4, Firefox
162.0.1 and WebKit 27.2. It does not measure glyph positions. First-strong
works better here on English-first mixed lines: no errors in the two
English-first groups versus five for BidiLens. All seven BidiLens misses
involve long quotes. When a translation is a known separate field, use
[inline isolation](https://www.w3.org/International/articles/inline-bidi-markup/index)
instead of guessing from its length. The [DOM adapter](../packages/dom/README.md)
has a regression test for that **structured** case; it does not change
these plain-text scores.

Use the same comparison folder as below and install the three Playwright
engines. This mode uses no GitHub token or README downloads. It scores the
current checkout, not an installed BidiLens version.

```sh
pnpm exec tsx scripts/compare-direction-libraries.ts <folder> --examples
```

## Controlled isolation check

Run `pnpm exec tsx scripts/probe-isolation.ts` from the repository root with
an authenticated GitHub CLI. It reads the first four pinned files per language
from the same source list, not a new held-out set. No README text is saved.
It takes up to 12 distinct six-word spans per file in the target script,
normalizes spaces and inserts a URL, handle, time, version or Persian decimal
at the beginning, middle or end. Each constructed input should have RTL base
direction and one LTR range at the exact UTF-16 insertion offsets. A misplaced
range is both a miss and an extra. A failed download aborts the run.

| File language | Contexts | Cases | Direction errors | Missed | Extra | Changed source |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Persian | 47 | 705 | 0 | 0 | 0 | 0 |
| Arabic | 47 | 705 | 0 | 0 | 0 | 0 |
| Hebrew | 48 | 720 | 0 | 0 | 0 | 0 |
| Urdu | 48 | 720 | 0 | 0 | 0 | 0 |

These are 190 contexts with 15 variations each, not 2,850 independent
sentences. The test measures inserted ranges and logical source identity.
It does not label naturally occurring isolates, validate the file language,
measure clipboard output or substitute for independent reader judgments.

## Run it again

The sources are pinned to exact commits. Their text is not copied into this
repository. The commands are at the top of
[`compare-direction-libraries.ts`](../scripts/compare-direction-libraries.ts).
