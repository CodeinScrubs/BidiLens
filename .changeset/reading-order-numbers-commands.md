---
"@bidilens/core": patch
---

Keep Persian and Arabic dates and times (`۱۴۰۵/۰۱/۰۲`, `۱۰:۳۰`) and ratios (`3:1`) in one isolate. They were split at the separator, so RTL blocks displayed them in reverse although the browser alone displays them correctly.

Keep an ordinary phrase such as `hello, world` whole in an RTL block, and keep an RTL phrase whole in an LTR block when it contains a comma, a time, or a plain number.

End a recognized command at the first English function word. `Run git status to see what changed` keeps its English direction evidence instead of being excluded as one long command. Kotlin, Rust, Swift, and .NET sources apply the same rules.
