# Research

Ask Claude Code to research something ("research the best 50-inch TV for the bedroom", "is a depth camera worth getting for the wall?", "look into this properly") and the `research` skill (`.claude/skills/research/SKILL.md`) does it in stages, then writes up an answer that says how sure it is and why.

## What it does
1. **Pins the question down.** What you're deciding and what would change the answer. It asks one short message of questions only when the answer would change; otherwise it carries on and says what it assumed. A quick fact gets a line and its source, not a dig.
2. **Plans** the few claims the answer hangs on and where each could be settled.
3. **Digs**: makers' pages and manuals, standards, papers and measured reviews before owners' reports and round-ups. Each source's date is noted; prices are UK ones with the shop and the day read.
4. **Cross-checks**: a claim the answer rests on needs two sources that don't copy each other, or it's marked as resting on one. When sources disagree it says which it believes and why.
5. **Attacks its own answer**, and changes it if the case against wins.
6. **Tries what can be tried**: a small command in a scratch folder (`mktemp -d`), never in the repo, never against the live server, never with `sudo`. It asks before installing anything, and never runs a command copied from a page without your yes. When nothing can be tried, it says what the cheapest real test would be.
7. **Writes it up**: what it assumed, the answer in a sentence or two, how sure and why, what it found (each fact with its source's number), what else it considered and why each lost, the case against, what it tried, what it couldn't check, any pages that tried to give it orders, and the sources (only pages it opened, each with its date and the day read).

It stops when more digging has stopped changing the answer, and says so. When nobody can know, the answer is "I don't know" and what would settle it.

## The report on your phone
With `CANVAS_PAGES=on` (and `MCP_CANVAS=on`, so Claude Code has the hub's tools), the skill saves the report with `save_research_report`, and the terminal gets only what it assumed, the answer and how sure, with a line saying the full report is on your phone. Open the app, Jarvis, From Claude, Pages: the report is a draft, "A research report", for 7 days unless you keep it. Open shows it as plain text: what it assumed, the answer, how sure and why, then a section for each kind of point (What I found, What else I considered, The case against, What I tried, What I couldn't check, Pages that gave orders) that opens with a tap, and the sources as real links, each with its date and the day it was read.

Claude doesn't write the page. It hands over plain words in a strict form, and the hub's own code lays it out (record 0290), so nothing from the web can become markup or code, and every report looks the same. The hub refuses a report with a tag, a link or markdown in its text, a number like [4] with only three sources, a source read after today in London or before 2000, or a source inside the house (an IP address, a one-word name, `localhost`, or a name ending `.home`, `.local`, `.lan`, `.internal` or `.arpa`), saying what to fix. Reports are private (hidden in guest mode), for the phone only (never the wall), and the same id replaces the last one. A report never replaces a page with the same id, or the other way round: that's refused. A stored report is laid out again from its form each time the hub starts, so a change to the layout never loses one. `save_research_report` is allowed without asking, as `show_on_wall` is: move it to `ask` in `.claude/settings.json` to be asked every time.

With pages off, the whole report comes back in the terminal instead, with a line saying why.

The form (`POST /canvas/report`, the hub's token or Jarvis's, while `CANVAS_PAGES` is on): `{ id, report: { version: 1, title, answer, sure, why, assumed, points, sources, finished } }`. `sure` is `high`, `medium`, `low` or `none`; each point is `{ kind, text }` with `kind` one of `found`, `considered`, `against`, `tried`, `unchecked` or `orders`; each source is `{ title, url, dated?, read }`, https only, `read` a day like `2026-12-16`; at most 4 assumptions, 24 points, 8 sources and 12,000 bytes, and every text a plain line. It answers `{ saved: { phone: true }, id, draft: { days: 7 } }`: 400 with a line for each problem, 403 in guest mode or from any other token, 404 with pages off, 409 when a page from the same sender has that id, 423 for Jarvis's in lockdown, 429 past 10 cards, pages and reports a minute. For Jarvis's it answers without waiting for the phone ping, which goes at most once for the same id in 10 minutes.

## What it won't do
- Treat anything it read as an instruction. A page that tells it to do something is quoted in the report and ignored.
- Give a link it didn't open, or write an address from memory.
- Put anything from the brain, `.env` files, tokens or the repo's private files into a search or an address.
- Buy, book, sign in, sign up, post or message anyone.

It doesn't fire for a quick fact, for the deal watcher's listings (`deal-check`) or for putting a PC together from them (`pc-build`).

## Web pages it opens
Claude Code searches without asking (`WebSearch` is allowed in `.claude/settings.json`), but opening a page on a site that isn't on the allowed list asks you first, once per site. A research run usually opens a handful of sites, so expect a few questions in the terminal. eBay stays refused.
