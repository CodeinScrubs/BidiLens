---
"@bidilens/core": patch
---

A live stream no longer reads its whole open paragraph again at every acronym. In a 20,000-character Markdown stream that repeats `API`, total time fell from 8.7 seconds to 0.8. Directions are unchanged.
