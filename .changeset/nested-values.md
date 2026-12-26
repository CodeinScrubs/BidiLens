---
"@bidilens/core": patch
"@bidilens/dom": patch
"@bidilens/html": patch
"@bidilens/markdown": patch
"@bidilens/react": patch
"@bidilens/terminal": patch
"@bidilens/vue": patch
"@bidilens/web-component": patch
---

Keep an RTL phrase whole when an English sentence quotes it with a range, a signed number or a time inside: `Notes say مدت 10-20 دقیقه today`. The number split the phrase into three isolates, and the two RTL words around it changed places. The number is now an isolate inside the phrase.

`planNestedIsolation()` is new and gives a renderer this structure. `planInlineIsolation()` and `isolations` stay flat and unchanged. Kotlin, Swift, Rust and .NET have `nestedIsolations`, which their display formatters use.
