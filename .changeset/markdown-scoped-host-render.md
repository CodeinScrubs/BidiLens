---
"@bidilens/markdown": patch
---

Keep mixed-direction inline isolation when a Markdown-It host recursively
renders content on the same parser, including when the nested render throws
and the host handles it. Preserve the host token prototype and pure-LTR output.
