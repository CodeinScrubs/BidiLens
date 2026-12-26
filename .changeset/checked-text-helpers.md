---
"@bidilens/core": patch
---

`isolateText()` gives each paragraph its own pair of controls, because an isolate ends with its paragraph. Text with a line break got one unbalanced pair.

`detectDirection()`, `hasBidiControls()`, `isolateText()`, `segmentDirectionalRuns()` and a stream's `push()` throw a `TypeError` for a value that is not a string on every path. `isRtlCodePoint(NaN)` is false.
