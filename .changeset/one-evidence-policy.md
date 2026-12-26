---
"@bidilens/core": patch
---

Text inside a URL, path, formula or code span no longer decides the direction of the sentence around it. `English prose سلام https://example.org/است` was RTL because of the last word of the address. Capitals inside such tokens no longer change how acronyms are counted either.

Single quotation marks (`'است'`, `‘است’`) are quotations, as `"است"` already was. An apostrophe is not, and a quotation mark inside a Hebrew abbreviation such as `ארה"ב` no longer hides the rest of the sentence.

`excludeTechnicalTokens: false` lets technical tokens vote on direction, as documented. `analyzeBlock()` no longer also leaves them out of `isolations`, which did not match what the renderers draw.
