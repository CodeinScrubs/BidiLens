---
"@bidilens/vue": patch
---

`BidiMessage` keeps `textAlign` for left-to-right text. `useBidiStream()` starts a new stream when its text grows after `finish()`; it threw inside the watcher and kept the old text.
