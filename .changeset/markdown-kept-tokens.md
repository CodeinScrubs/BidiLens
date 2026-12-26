---
"@bidilens/markdown": patch
---

Markdown-It tokens that a host edits and renders again get the direction of their new text. Attributes from the earlier render were taken for the host's own. A block that the host makes right-to-left now has its Latin text isolated.

`stableThrough` no longer includes an indented code block, which a later line can extend. `securityDelta` reports a control that replaces another one at the same position. Changing a returned `document` no longer changes later results.
