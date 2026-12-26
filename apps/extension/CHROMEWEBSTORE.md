# Chrome Web Store Listing — BidiLens: RTL text fix for Google Search

> Last Updated: 2026-12-26
>
> Not submitted. The two fields marked **to fill in** need the publisher.

## Store Listing

**Extension Name**

BidiLens: RTL text fix for Google Search

**Short Description**

Lays out Persian, Arabic, Hebrew and Urdu text on Google Search and AI Mode from right to left. English stays as it is.

**Detailed Description**

Reads right-to-left answers on Google Search the right way round, while Google, your browser and your computer stay in English.

When Google is in English, a Persian, Arabic, Hebrew or Urdu AI answer is laid out from left to right. Words and English terms change places, full stops and brackets jump to the wrong end, and bullets and table columns are on the wrong side. BidiLens gives each paragraph, heading, list, table and result description the direction of its own language.

Works on AI Overviews, AI Mode and search results
Keeps up while an answer is still being written
Keeps English text, menus and buttons where they are
Keeps dates, doses and other short English phrases in one piece
Turns the search box when you type in a right-to-left language
Copies the original text, because the text itself is never changed

How to use it: install it and search as usual. The toolbar button has two switches, one for all text and one for the search box.

Privacy: it runs only on Google Search pages, sends nothing and collects nothing.

Help and feedback: https://github.com/CodeinScrubs/BidiLens/issues

This extension is not made by or affiliated with Google.

**Category**

Accessibility

**Single Purpose**

Gives right-to-left text on Google Search pages the correct reading direction.

**Primary Language**

English

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Icon | 128×128 PNG | ✅ Ready | `icons/icon-128.png` |
| Screenshot 1 | 1280×800 | ✅ Ready | `store/screenshot-1.png` |
| Screenshot 2 | 1280×800 | ✅ Ready | `store/screenshot-2.png` |
| Small Promo Tile (optional) | 440×280 | ⬜ Not created | |
| Marquee Promo Tile (optional) | 1400×560 | ⬜ Not created | |

### Screenshot Notes

Screenshot 1 shows one example answer without and with the extension. Screenshot 2
shows the two switches. Both use our own example text and are made by
`pnpm --filter @bidilens/extension run screenshots` from the built extension.
Run it again after a change to the popup or the page styles.

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| `storage` | permissions | Remembers whether the user turned off the text fix or the search box fix in the popup. Two true/false values, kept on the device. |
| `https://www.google.<country>/`, `/webhp`, `/search` on Google's 187 search domains | content script matches | The extension corrects the reading direction of text on the Google Search start page and result pages, so it must run there. Google uses one domain per country and does not always redirect to google.com. No other path or site is included. |

The extension runs no remote code and makes no network requests.

## Privacy & Data Use

### Data Collection

**Does the extension collect user data?** No

It reads the text of Google Search pages, of the search box and of the AI
question box on the device to
decide its direction. That text is not stored or transmitted.

| Data Type | Collected? | Transmitted Off-Device? | Purpose | Shared with Third Parties? |
|-----------|-----------|------------------------|---------|---------------------------|
| Personally identifiable info | No | No | | No |
| Health info | No | No | | No |
| Financial info | No | No | | No |
| Authentication info | No | No | | No |
| Personal communications | No | No | | No |
| Location | No | No | | No |
| Web history | No | No | | No |
| User activity | No | No | | No |
| Website content | No | No | Read on the device only, to decide text direction | No |

### Data Use Certification

- [x] Data is NOT sold to third parties
- [x] Data is NOT used for purposes unrelated to the extension's core functionality
- [x] Data is NOT used for creditworthiness or lending purposes

## Privacy Policy

**Privacy Policy URL**: https://github.com/CodeinScrubs/BidiLens/blob/main/apps/extension/PRIVACY.md

## Distribution

**Visibility**: Public
**Regions**: All regions

## Developer Info

**Publisher Name**: **to fill in** (the name on the developer account)

**Contact Email**: **to fill in** (shown publicly on the listing)

**Support URL**: https://github.com/CodeinScrubs/BidiLens/issues

**Homepage URL**: https://github.com/CodeinScrubs/BidiLens

## Version History

| Version | Date | Changes | Status |
|---------|------|---------|--------|
| 0.1.2 | 2026-12-26 | Keeps one-line titles in the AI Mode sidebar on their side; leaves a Persian table cell with a longer English note alone | Draft |
| 0.1.1 | 2026-12-26 | Changes only the search box and the AI question box, not other fields; waits while an input method is composing; keeps the saved switches when they cannot be read | Not submitted |
| 0.1.0 | 2026-12-25 | First version | Not submitted |

## Review Notes

Upload `dist/bidilens-chrome-0.1.2.zip`. Edge Add-ons and Opera add-ons accept
the same file. Firefox uses `dist/bidilens-firefox-0.1.2.zip`; the scripts are
bundled but not minified, and this repository is the source.

### Known Issues / Limitations

- Live pages were checked by hand-driven Chrome on 2026-12-26 with version 0.1.1:
  one result page with an AI Overview and two AI Mode answers. The automated tests
  use saved and synthetic pages.
- A number before a Latin unit inside one piece of Persian text can still look
  out of order.
- Google can change its page structure at any time.

### Rejection History

None.
