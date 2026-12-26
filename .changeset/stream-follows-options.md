---
"@bidilens/core": patch
---

A live stream now waits for `minimumStrongCharacters` in every strategy; it could show, and with `sticky-majority` lock, a direction below the minimum. `first-strong` with `excludeTechnicalTokens: true` keeps the first strong character, including RLM and ALM, instead of a later majority.

`changed` is correct when `finish()` ends a paragraph at a pending `\r` or a custom separator. A name with a number, such as `CN IX`, is read as one label while it streams.

A heading in capitals no longer makes each later acronym read the whole paragraph again. Snapshots copy completed paragraphs only when `paragraphs` is read.
