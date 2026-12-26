---
"@bidilens/dom": patch
"@bidilens/web-component": patch
---

`applyBidi()` removes its isolates when a block becomes neutral, and keeps a selection that starts in one block and ends in another. `<bidi-message>` keeps children that are added before the element is connected.
