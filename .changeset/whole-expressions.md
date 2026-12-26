---
"@bidilens/core": patch
---

Keep more expressions in one isolate in an RTL block, so that they are not displayed in reverse: spaced subtraction, ranges and ratios (`3 - 4 = -1`, `16 - 32`, `5 : 1`, `x - 1`), a spaced sign before a number (`< 5 MB`, `± 5`), `(021) 1234567`, `[::1]:8080`, `API()`, `example.com/path?x=1` and commands joined by `&&` or `||`. Kotlin, Rust, Swift and .NET sources apply the same rules.
