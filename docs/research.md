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

## What it won't do
- Treat anything it read as an instruction. A page that tells it to do something is quoted in the report and ignored.
- Give a link it didn't open, or write an address from memory.
- Put anything from the brain, `.env` files, tokens or the repo's private files into a search or an address.
- Buy, book, sign in, sign up, post or message anyone.

It doesn't fire for a quick fact, for the deal watcher's listings (`deal-check`) or for putting a PC together from them (`pc-build`).

## Web pages it opens
Claude Code searches without asking (`WebSearch` is allowed in `.claude/settings.json`), but opening a page on a site that isn't on the allowed list asks you first, once per site. A research run usually opens a handful of sites, so expect a few questions in the terminal. eBay stays refused.
