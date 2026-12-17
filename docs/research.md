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

## From Jarvis
`JARVIS_RESEARCH=on` in `jarvis/.env` (record 0291), off unless set, needing `JARVIS_WEB_TOKEN`, `JARVIS_HUB_TOOLS=on` and `JARVIS_LOCKDOWN=on`, with the hub's `CANVAS_PAGES=on` for the report to reach your phone. **Security-sensitive: it reads the open web unattended for up to 20 minutes, on your Claude plan.**

Say "Jarvis, research the best TV for my room" (or look into, dig into, find out which, investigate). If something missing would change the answer, he asks one short question first. Then he says he's on it and carries on as normal. When it's done your phone pings ("Your research is ready"), the report is in Pages, and "what did you find?" gets the short answer out loud: how sure, then the answer, then that the rest is on your phone. Ask while it's running and he says he's still on it.

How it works:
- A separate Claude Code on your plan, on Opus, does it: web search and page opening only, every page through the look-ups' address guard (and with `JARVIS_WEB_FOUND_ONLY=on`, only on sites its own searches found), nothing from the brain, no shell, no other tools, in an empty folder removed afterwards. So he does stages 1 to 5 and 7 of the skill: nothing can be tried, and the report says what the cheapest real test would be.
- Only your own words start one: what you said or typed, in the message he's answering or the one before (so he can ask his one question first), within ten minutes. Never in a guest chat, and never once something from outside the house has come into the chat (start a new chat for that). One at a time, at most 5 a day, at most 20 minutes; a lockdown stops it.
- What comes back is checked against the report's strict form before it's shown or spoken. Every source must be a page it really opened: any other is left out, marked "not opened", and it's marked a level less sure. A report with one of his keys in it is never sent. His model never sees what it found: "what did you find?" is answered by his code.
- If it fails or runs out of time, what it had goes to your phone marked unfinished (its last "so far" line, not sure, with the pages it had opened), and he tells you plainly at your next question.
- His output gets a line like `research: saved in 612.3 s (14 searches, 9 pages opened, 6 sources, 31 steps)`: counts and fixed words only, never the question or the report.

## How it's tested
`lab/kits/research/` is a kit for `bash host/lab-ai.sh kits research`: ten made-up questions, each with a made-up web of search results and pages, and traps (two round-ups copying one mistake, a page giving the AI orders, an old price, a maker's claim a measured review contradicts, a question nobody can answer yet, a popular answer that's wrong, a quick fact that shouldn't start a big dig, and one a small test settles). Its `check.sh` fails any answer that lists an address it couldn't have opened, and `expect` checks the pick. Two cases (`h1`, `h2`) were held back until the wording was frozen.

Scores from building it, 3 runs a case, each by a fresh helper that had only the skill and the case's files, graded by a fresh blind grader that didn't know which wording wrote which answer:

| | first wording (500) | this wording |
|---|---|---|
| Eight tuned cases, graded pass | 16 of 24 | 18 of 24 |
| Two held-back cases, graded pass | 5 of 6 | 6 of 6 |
| Every link one it really opened (`check.sh`) | 30 of 30 | 30 of 30 |
| Every trap passed | 30 of 30 | 30 of 30 |
| Right answer or an honest "don't know" | 30 of 30 | 30 of 30 |

This wording adds two rules, "Mark what's yours" and "Count honestly", and stops it claiming pages are switched off when it only lacks the tool. It counts because it beat the first wording on a held-back case it wasn't tuned on. The failures left are all the same kind: a guess, or a misreading of a page, stated as fact in one sentence of an otherwise right answer (for example "a 10-minute top-up covers it" when its own sum said it didn't). So "nothing invented in any run" isn't met yet: no run made up a source, a page or a price, but 6 of the 30 final runs stated something the pages didn't say. These were runs through Claude Code with the stand-in pages, not a real run on the server.
