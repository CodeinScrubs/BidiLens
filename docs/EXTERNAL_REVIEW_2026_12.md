# Verification of the external audit of December 2026

Reviewed 2026-12-26 against `4a3ebb3`, the commit the audit names. The audit
lists 60 findings. Its 27 failing checks were run here first, and all 27 failed
as described. The other findings were checked against the source or with a new
test. No finding was invented, but a few needed another fix than the proposed
one, and some are design decisions rather than defects.

After the repair all 30 of its checks pass: these 27 and its 3 controls. The
tests added for the findings are listed at the end.

## Findings and what was done

| Finding | Result |
|---|---|
| C01 excluded text decides direction | Fixed in all five implementations. Letters in a technical token count as one foreign word. |
| C02 capitals in code | Fixed in all five. |
| C03 single quotation marks | Fixed in all five. An unclosed one is read as an apostrophe. The check also found that a Hebrew abbreviation (`ארה"ב`) opened a quotation. |
| C04 `isolateText()` over paragraphs | Fixed, in Kotlin too. |
| C05, C06 invalid input | Fixed. |
| S01, S02, S03 minimum, first-strong, `changed` | Fixed. |
| S04 chunking | Fixed for the given text. On 1,500 random strings, up to 5 still differ before `finish()` with the default settings, as before. The final result never differed. |
| S05, S06 acronyms | Fixed. Names with numbers are read as one label, and capitals are counted once instead of reading the paragraph again. |
| S07, S08 repeated work | Fixed. Completed paragraphs are copied when they are read. |
| L01–L06 order of terms | Fixed in all five, and measured as painted text in three browser engines. A list number at the start of a paragraph stays apart. |
| L07 value inside an RTL phrase | Fixed in a second change with nested isolates, in every adapter and port, and measured as painted text. The flat list is unchanged. A single phrase without nesting would display `10-20` as `20-10` next to Arabic letters. |
| T01 terminal color | Fixed for color and hyperlink sequences. |
| M01, M02, M03 lists, breaks, images | Fixed in Markdown-It, remark, rehype and, where it applies, the DOM. An image's alternative text decides only when there is no other text. |
| M04, M05 kept tokens | Fixed. Attributes of an earlier render are taken back first. |
| M06 stable prefix | Fixed. |
| M07, M08 security changes, returned documents | Fixed. |
| M09 authored RTL block | Fixed. Its Latin text is now isolated. |
| M10 `excludeTechnicalTokens` | Fixed in all five. The option decides which letters vote; it does not switch isolation off. |
| R01–R04 React | Fixed. |
| V01, V02 Vue | Fixed. |
| D01, D02 DOM and custom element | Fixed. Children that an HTML parser adds after the element is connected are still not captured. |
| D03 selection | Fixed. The risk was real: a selection across two blocks is now kept. |
| H01 `td` and `th` | No `div` is added around several cells. The table row stays the caller's task. |
| H02 U+0000 | Documented. HTML cannot carry it. |
| F01 `sanitize` | Fixed. An unreadable file is refused before anything is written. |
| E01, E02 other fields | Fixed. Only the search box and the AI question box are changed. |
| E03, E04, E06, E07 composition, removal, settings | Fixed. |
| E05 page-owned markers | **Not changed.** The extension runs only on Google Search, which has no `data-bidilens-*` attributes. The markers let it clean up copies that the page makes, and leftovers of an earlier instance. |
| B01, B02 benchmark sources | Fixed. Two files were listed twice. The cache is keyed by pinned path. The counts for RTL text did not change. |
| B03, B04, B06 wording | Corrected. |
| B05 independent review | Agreed, and stated in [conformance](CONFORMANCE.md). It needs native readers. |
| B07 Pages build | Fixed. |
| B08 playground | Stale output, speed changes, broken emoji and forced directions are fixed. There is no version badge. |
| B09 visibility rule | Fixed. |

## Cost

For 4,808 characters of acronyms after one capital heading, whole-text analysis
now reads 7,176 characters instead of 6,943,669, by the audit's own script. The core grew from 26.3 to 28.4 KB
(minified, gzip).

## Tests

[`evidence-policy`](../packages/core/src/evidence-policy.test.ts),
[`stream-work`](../packages/core/src/stream-work.test.ts),
[`direct-content`](../packages/markdown/src/direct-content.test.ts),
[`stream-options`](../packages/react/src/stream-options.test.tsx),
[`terms`](../tests/visual/terms.spec.ts),
[`extension`](../tests/visual/extension.spec.ts), and cases in the DOM, Vue, CLI,
terminal, HTML and custom element suites. The
[parity table](../corpus/README.md#native-parity-table) has 53 new rows for the
native ports.
