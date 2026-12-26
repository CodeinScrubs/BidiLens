---
"@bidilens/cli": patch
"@bidilens/terminal": patch
"@bidilens/html": patch
---

`bidilens sanitize` refuses a file that is not valid UTF-8. It replaced the bytes it could not read and reported zero removed controls. `bidilens audit` warns about such a file.

Color and hyperlink sequences no longer split a word in terminal text, so colored text has the same direction as plain text. `renderBidiHtml()` with `blockTag: 'td'` or `'th'` adds no `div` around several cells.
