---
"@bidilens/react": patch
---

`StreamingBidiMessage` keeps its direction when an answer ends with a line break. A finished Persian answer turned left-to-right when the last newline arrived.

It now follows the same policy props as `BidiMessage` (`strategy`, `fallback`, `technicalIdentifiers` and others); `streamOptions` wins where both are set. A non-finite number in `streamOptions` throws on an update too. When `children` is a string, its direction is read from that string, not from a different `text`.
