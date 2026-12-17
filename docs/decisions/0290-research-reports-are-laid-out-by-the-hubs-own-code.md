# 0290. Research reports go in Pages from Claude, laid out by the hub's own code

- Date: 2026-12-16
- Status: proposed

## Context
The research skill (patch 500) reads the open web, so what it writes up is built partly from strangers' words. Phil wants the report on his phone, readable there: the answer first, the rest in sections that open with a tap. His rule is to improve what's there before adding more, so it goes in Pages from Claude (record 0185) rather than a new page or tab.

Pages from Claude run HTML that Claude wrote, in a box on `sandbox.home`, at the wall's 1200 by 540, scaled down on the phone. That's right for a toy to poke at and wrong for a report: at a phone's width a 540-pixel-high box scaled to a third is unreadable, it closes after the page's seconds, and it would mean code written by a model that had just read the web.

## Options considered
- **Claude writes a report page in HTML, like any page**: not chosen. Whatever a page told the model could become markup or script in the page, every report would look different, and the phone's box is the wrong size to read in.
- **A new card or tab for reports**: not chosen. Phil's rule: improve what's there first. Pages from Claude already has drafts for 7 days, Keep, Forget, folders and the privacy card's Forget.
- **Cards** (record 0183): not chosen. A card is at most 14 lines and leaves the phone after an hour.
- **Chosen: plain words in a strict form, laid out by the hub's own code, kept as a page of type `report`.** Claude Code (with the `save_research_report` tool) or Jarvis sends `POST /canvas/report` with `{ id, report }`. The hub checks every field as a plain line (no tags, entities, markdown, links or line breaks; addresses only in `sources`, https only, and never one inside the house: an IP address, a one-word name, `localhost`, or a name ending `.home`, `.local`, `.lan`, `.internal`, `.arpa`, `.localhost` or `.ts.net` (Tailscale), which takes in the hub's own names), that each `[n]` points at a source, that each source appears once and was read on a real day from 2000 to today in London, and that the whole is at most 12,000 bytes. Then its own code makes the page: the HTML for the store (every word escaped, nothing that loads, links or leaves, scanned by the same `refusals` as any page), and on the phone the Pages card draws the report itself with `textContent`, no frame: what was assumed, the answer, how sure and why, a section for each kind of point that opens with a tap, and the sources as real links made from their checked addresses.

## Decision
A report is a page of type `report` that only the hub makes. `POST /canvas` still refuses type `report`, so Claude can't send HTML dressed as one, and a report file on disk is read by checking only its form (and that it's private and for the phone only), then its page (HTML, summary, sources) is made again from the form by today's code, so a change to the layout never loses a stored report. A report and a page from the same sender never share an id: one sent with an id the other kind already has is refused (409), and Keep refuses to replace a kept page of the other kind. Reports never go on the wall (Show refuses a phone-only page), are never read as the look for a new page, and page-making mode never reads or replaces one. They need `CANVAS_PAGES`, as all pages do, and no new switch: a report runs no code. Claude Code's `save_research_report` is allowed without asking, like `show_on_wall`, because the hub draws everything and it only goes into Phil's drafts. A report from Jarvis pings the phone in fixed words ("Your research is ready") that open Pages, at most once for the same id in 10 minutes, and the hub answers Jarvis without waiting for the ping (a ping that fails is logged in fixed words); one from Claude Code doesn't, since Phil is at the terminal. Jarvis's reports are refused in lockdown (423). Every report is private, so none is taken in guest mode.

## Confidence and the case against
High that nothing in a report can run or load anything: the form refuses markup, the hub escapes every word, the phone draws with `textContent`, and the stored HTML is never trusted: it's made again from the checked form. Medium on how it reads on a real phone: checked at 412 by 915 and 360 by 740 in headless Chrome under the hub's real policy, not on Phil's Pixel.

The case against:
- **Plain text can still mislead.** The form stops markup, not lies: a page's claim can still reach the report in words. That's the skill's job (sources opened, cross-checked, orders quoted and ignored), not the layout's.
- **Links to strangers' sites.** The sources are real links Phil can tap, as Pages' sources already are. They open in the phone's browser with no referrer.
- **Private by default** hides every report in guest mode, even a harmless one about a TV. A field for it would let a report be shown to guests; left out until Phil wants it.
- **Allowed without asking.** Saving a report doesn't ask in the terminal. Moving `mcp__hub__save_research_report` to `ask` in `.claude/settings.json` would make it ask every time.

## Consequences
- Pages from Claude now holds two kinds: pages Claude wrote, and reports the hub laid out. The phone says "A research report" on the row and opens it as text.
- The privacy card says Pages from Claude holds research reports, and its count and Forget cover them too. Its Forget also removes any file in the pages folder that the hub couldn't load, and the hourly tidy removes such a draft file 7 days after it was last written, so "forgot" is true.
- Moving a kept report to another folder logs `report: true`, never its id.
- 30 drafts are shared: a busy week of research can push old drafts out sooner.
