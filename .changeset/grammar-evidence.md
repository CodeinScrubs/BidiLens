---
"@bidilens/core": minor
---

Choose RTL for a mixed block whose grammar is Persian, Arabic, Hebrew, or Urdu even when most of its letters are Latin. `spherocyte واضح ندارد` was LTR because its noun is English; its verb now decides. This changes the default direction of such blocks. Use `strategy: 'majority'` to count letters only.

Isolate whole terms in RTL text. Only the letters of a term were isolated, so `5mg` was displayed as `mg5`, `p<0.05` as `0.05<p`, `C++` as `++C`, and `Vitamin D (cholecalciferol)` with its closing bracket on the wrong side. Attached digits and symbols, math operators, and bracket or quote pairs now stay in the isolate.

Correct the live stream direction after an unquoted command ends at an English word, as in `npm install the …`. It stayed at the previous direction until `finish()`.

Bring the Kotlin, Rust, Swift, and .NET sources to the same results as the web core for labels, code spans, percentages, and grapheme boundaries, and keep them linear on long repetitive input. The JVM no longer overflows its stack and .NET no longer times out on a long separated number. On Android devices, `API` in `APIهای` is recognized as it already was in JVM tests.
