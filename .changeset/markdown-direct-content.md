---
"@bidilens/markdown": patch
"@bidilens/dom": patch
---

A nested list no longer decides the direction of the list item around it when the list is loose, or in `applyBidi()`. It still does for an item without text of its own.

Line breaks and code separate the words around them in every adapter. In remark, rehype and the DOM, `Discussion<br>React` was read as one word, `DiscussionReact`. The alternative text of an image decides only for a block without other text.
