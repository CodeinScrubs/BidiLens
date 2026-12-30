# Accessibility

Direction markup must improve visual order without damaging logical reading
order. BidiLens therefore preserves source text, uses semantic `dir` and
`<bdi>` markup, leaves native selection/cursor behavior to the platform, and
uses logical CSS alignment.

## Automated evidence in this checkout

- Chromium, Firefox, and WebKit verify that rendered `textContent` and selected
  text equal the original flagship source exactly.
- Chromium additionally verifies the actual clipboard result after selecting
  the rendered block and invoking copy.
- Visual tests cover the flagship, its English mirror, independent paragraphs,
  streaming settlement, structured Markdown, dark mode, and 150% zoom.
- Adapter tests preserve heading/list/table/blockquote semantics and avoid
  inserting focusable wrappers.
- Android Compose UI tests verify that generated display controls are not
  exposed as semantic text, default `BidiText` keeps its exact logical layout
  input, and editable callbacks do not acquire generated controls. The new
  `BidiSelectableText` test invokes native copy and reads the system clipboard,
  verifying the original source including an authored direction mark.
- Android Views device tests verify the real paragraph direction, source
  equality, and `Editable`/cursor identity on API 36.1.
- iOS Simulator tests verify SwiftUI/UILabel paragraph direction, physical
  alignment independent from view layout direction, pure-LTR non-interference,
  and `UITextView`/`UITextField` source and selection preservation.

These checks are valuable but are not a screen-reader certification.

## Manual release checklist

The following must be executed and recorded for any broad production claim:

- NVDA with current Firefox and Chrome on Windows;
- JAWS with a supported Windows browser, if the target organization requires it;
- VoiceOver with Safari on macOS and iOS;
- TalkBack with Chrome on Android for any mobile web deployment;
- TalkBack with the native Views and Compose sample on at least one AOSP and
  one OEM device;
- keyboard navigation through links, controls, tables, and code without a
  direction-induced focus change;
- character, word, line, and select-all reading order for the flagship and
  mirror fixtures;
- native copy/paste into a plain-text editor on every supported browser/OS;
- 200% and 400% zoom, reflow, high-contrast/forced-colors, and reduced-motion;
- Persian/Arabic/Hebrew font fallback and combining-mark inspection.

No item in that laboratory matrix is claimed complete in this repository.

### Record one reproducible observation

For [#189](https://github.com/CodeinScrubs/BidiLens/issues/189) and
[#187](https://github.com/CodeinScrubs/BidiLens/issues/187), use synthetic
messages, not private chats. Test the same build with the adapter off and on.

1. Use `React یک کتابخانه جاوااسکریپت بسیار محبوب است.` and
   `The Persian word کتاب means “book”.` in separate blocks. Repeat with
   physical left alignment and with logical start alignment. In the first case
   the English name should start the RTL sentence on its right; the final
   period belongs at the other end. In the second, read the English sentence
   from the left and keep the Persian word intact. Do not score alignment as
   direction.
2. On hardware, enter the text using a keyboard, then repeat by dictation.
   Change language mid-sentence, move the caret, replace a selection, undo
   and paste into a plain-text field. Compare the committed string to what
   the input method produced, not an idealized transcript. Record unexpected
   cursor jumps, lost composition and any generated characters separately.
3. With a screen reader enabled, record the actual sequence heard at word and
   line granularity, including whether a language change interrupts navigation.
   Mark untested steps explicitly. A screenshot cannot establish spoken order.

```text
Build/commit and adapter:
Physical device or simulator, OS, browser/app, locale:
Keyboard or dictation provider, screen reader and voice:
Synthetic input, direction and alignment settings:
Expected order and reviewer language:
Adapter off / on: visual, spoken, caret and copy results:
Pass, fail or not tested for each check; reproduction steps:
```

## Host responsibilities

The host must retain semantic headings/lists/tables, expose meaningful labels,
keep raw model output out of unsafe HTML paths, and avoid CSS that overrides
the adapter's `direction`, `unicode-bidi`, or logical alignment. Direction does
not replace language metadata: use `lang` when the language is known.

See [limitations](LIMITATIONS.md) and [migration guidance](MIGRATION.md).
