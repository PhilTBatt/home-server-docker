# 0172. A parts drawer, scanned with the phone's camera

- Date: 2026-11-30
- Status: accepted

## Context
Phil wants the hub to keep a list of the electronics parts he owns, so the circuit studio can later suggest parts he has and the deal watcher can look for the ones he's missing. He scans them with the phone (a barcode, or a photo Claude identifies), and the list is useful before the studio exists. Two things in it are new and security-sensitive: the phone page uses the camera for the first time, and the hub writes a file that the eBay deal watcher can read as searches.

## Options considered
Reading a barcode:
- **A barcode package in the page** (such as a JavaScript decoder): not chosen. It's a new package, and none was approved.
- **The browser's own `BarcodeDetector`** (Chrome on Android has it; Safari on iPhone doesn't), with a typed code always there as well: chosen. Nothing new is added. The camera picture stays in the phone's browser: only the code it reads is sent, and only to look the part up.
- **Looking the code up in an online barcode database** for a name: not chosen. It's a new outside connection, and parts' bag labels rarely match one anyway. Phil types the name once; the code finds it after that.

Naming a part from a photo:
- **Claude identifies it now**: not chosen. The API has no Claude key, so it would need a new chore that sends a photo to Claude (like `explain`), a new kind of data leaving the house. It's left as a later switch with its own decision.

The deal watcher hook:
- **The parts module adds searches to `deals/searches.json`**: not chosen. That file is Phil's to edit, and a mistake would stop every search.
- **A separate file, `deals/parts-wanted.json`, that the watcher reads only if Phil lists it in `searches.json`'s `more`**: chosen, behind `PARTS_DEALS` (needs `PARTS` and `DEALS`). Each missing part with deal words becomes one search, switched off unless his `more` line switches the whole file on, every 6 hours, at most 20, with his own top price. The file is checked with the watcher's own reader before it's written, so it can't break the watcher. It holds Phil's own words only, never anything from eBay, so `DEALS_SEEN=memory` still holds.

## Decision
`PARTS=on` (off by default; not a switch chore) gives `GET /parts`, `POST /parts`, `POST /parts/lookup`, `PATCH /parts/<id>`, `POST /parts/<id>/count` and `DELETE /parts/<id>` (the hub's token, never the wall's), a Parts drawer card on the phone's Home tab, and `get_parts` for Jarvis and Claude Code (read only). The list is `api/data/parts.json` (mode 600, at most 500 parts): each part's name, code, count, aim, place and deal words, in fixed patterns. `PARTS_DEALS=on` adds the hook above.

## Confidence and the case against
High that nothing changes with both off; medium on the barcode reading, which depends on the phone's browser.

The case against:
- **The camera on the phone page.** A bug in the page could leave the camera on. It's started only by a tap on Scan, stopped as soon as a code is read, on Stop, when the page is hidden and when the card is switched off, and the browser shows that it's in use.
- **Scanned codes are untrusted.** A QR code can hold anything; only codes of letters, digits and `. _ / : + -`, up to 48, are taken, so a link or a sentence is refused.
- **A part's name reaches eBay.** With `PARTS_DEALS` on and the file listed, his deal words are sent to eBay as a search, like every search he writes himself.
- **No photo identification yet**, which was half of the idea.
- **A second list of things he owns** next to the brain. It's a short inventory, not notes, so it stays in the hub.

## Consequences
- With `PARTS` off, `/system/features` is exactly as before, every `/parts` route is a 404, nothing is read or written and the card stays hidden. With `PARTS_DEALS` off, nothing is written to `deals/`.
- Logs hold a step word, a part's id and a count, never a name, code or deal words.
- Photo identification, an online barcode lookup, a write tool for Jarvis or Claude, or searches switched on by the hub itself each need their own decision.
