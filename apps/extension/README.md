# BidiLens for Google Search

A browser extension that lays out Persian, Arabic, Hebrew and Urdu text on
Google Search from right to left. Your browser, Windows and Google stay in
English, and English text stays on the left.

![The same answer without and with the extension](store/screenshot-1.png)

Google gives a whole AI answer the direction of the interface language. On an
English page a Persian answer is then laid out from left to right: words and
Latin terms change places, full stops and brackets move to the wrong end, and
bullets and table columns are on the wrong side. The extension gives each
paragraph, heading, list, table and snippet the direction of its own text, also
while an answer is still being written. The search box follows what you type.

It runs on the start page and the result pages, which include AI Mode, of all
187 Google Search domains. It asks for no other site, sends nothing, and never changes the
text itself, so copying gives the original text.

## Install

The extension is not in a store yet. Build it, or use a built folder that you
were given:

```sh
pnpm install
pnpm --filter "@bidilens/extension..." run build
```

**Chrome, Edge, Brave, Opera and other Chromium browsers (version 123 or later)**

1. Open `chrome://extensions` (`edge://extensions` in Edge).
2. Turn on **Developer mode**.
3. Select **Load unpacked** and choose the folder `apps/extension/dist/chrome`.
   Keep that folder: the browser reads the extension from it.
4. Reload the Google tabs that are already open.

**Firefox (version 142 or later)**

1. Open `about:debugging#/runtime/this-firefox`.
2. Select **Load Temporary Add-on** and choose `dist/firefox/manifest.json`.

Firefox removes a temporary add-on when it closes. A permanent installation
needs a copy signed by Mozilla through
[addons.mozilla.org](https://addons.mozilla.org/developers/).

**Safari** is not packaged. Apple's converter needs a Mac with Xcode.

## Use

There is nothing to set up. The toolbar button has two switches: one for all
text, and one for the search box. A change applies to open Google tabs at once.

## What it leaves alone

- Titles of one line stay on the left, next to the site name. Google already
  puts their words in the right order.
- Menus, buttons, source labels and addresses keep their place. A Persian title
  in the AI Mode sidebar stays on the left, with its words in the right order.
- A number before a Latin unit in the middle of a Persian sentence, such as
  `با دوز 50 mg/kg`, can still look out of order when Google puts it in the
  same piece of text. Fixing that would mean changing Google's text nodes.

## Verification

`tests/visual/extension.spec.ts` checks painted positions in Chromium, Firefox
and WebKit on a page with the structure of a Google result page. In Chromium it
also loads the built extension and uses its switches. The Firefox build was
loaded once in Firefox 162, on 2026-12-25, with the same page and result. The
extension was also run on two saved Google result pages with AI Overviews.

On the live site, a result page with an AI Overview and two AI Mode answers, one
with a table and code, were checked in Chrome on 2026-12-26. No visible line had
the wrong direction while the second answer was being written. Google itself now
lays out a fully Persian AI Mode answer from right to left; the extension then
only turns the English source titles back. The automated tests cannot use the
live site, because Google does not show it to an automated browser.
Google can change its pages at any time. Please
[report](https://github.com/CodeinScrubs/BidiLens/issues) text that looks wrong.

## Files

| Path | Purpose |
|---|---|
| `src/page.ts`, `src/page.css` | Finds the direction of each text and sets it |
| `src/content.ts`, `src/settings.ts` | Starts the fixer with the saved settings |
| `src/popup.*` | The two switches |
| `google-domains.json` | [Google's own list](https://www.google.com/supported_domains) of search domains |
| `scripts/build.mjs` | Writes `dist/chrome`, `dist/firefox` and a ZIP file for each store |
| `CHROMEWEBSTORE.md`, `PRIVACY.md` | Store listing and privacy policy |

This project is not affiliated with Google.
