# 0253. Count what I open in the phone app: a number per part per day, kept for good

- Date: 2026-12-15
- Status: proposed

## Context
The phone app was rebuilt from one long page into tiles, pages and views (patches 367 to 378). Which of them earn their place is a guess: asked on 15 Dec which cards he uses, Phil's answer was "dunno", and the consolidation review had the same question open twice. The Deck's press counts (record 0239) were the same idea for one tab that's since gone. Phil asked for this one on 15 Dec, with no switch ("we have enough") and nothing trimmed ("just store forever for now"). It's new personal data, so it gets a record.

What's counted: each tab, tile, page, view and sheet opened, and each tap on Try again, by the short name the app's own map gives it (`travel/now`, `tile:bins`). Going back counts nothing.

What never is: the time, the order, what a card showed, what was typed, which station, title or person it was about, and anything at all in guest mode.

## Options considered
How much to keep:
- **A count per name per London day**: chosen. It answers "what do I use?" and "what have I stopped using?", and a day is the finest anything is kept.
- **One running total per name, as the Deck did**: not chosen. It can't tell a part used daily last month from one used daily now.
- **Each opening with its time**: not chosen. It would be a log of when Phil picks up his phone.

How long:
- **For good**: chosen, as Phil asked. About half a kilobyte a day.
- **A year, or 90 days**: not chosen, but easy: drop the old days as the file is written.

Who may add to it:
- **Only the phone's login, from the hub's own page, and only names on a fixed list**: chosen. The wall's token, a script's token and Jarvis can't add to it, and neither can another site, whatever `LOGIN_ORIGIN_CHECK` is set to. A batch with one unknown name, or over 40, is refused whole, so nothing typed or read from outside can reach the file.
- **The wall too**: not chosen. The question is about the app.

A switch:
- **None**: chosen, as Phil asked. Guest mode stops it, and Forget (with `PRIVACY` and `PRIVACY_FORGET` on) empties it.
- **Off by default, like the rest**: not chosen, for that reason.

## Decision
The phone counts in memory and sends at most once a minute, and as the app is put away. `POST /opens` adds them to `api/data/app-opens.json` (mode 600), `GET /opens` gives each name's total, last 30 days and last day, and what's never been opened, to the phone's login, the hub's token and Jarvis's. `get_app_opens` reads it for Claude Code and Jarvis and can't change it, so Claude Code is allowed it without asking. It's on What the hub knows about me while `PRIVACY` is on, and Forget empties it there while `PRIVACY_FORGET` is on too; with those off, deleting the file and restarting the API does the same.

## Confidence and the case against
High that it holds only what it says: the file's shape, the list of names and who may write are each held by a test, and the API logs no line per batch. Less sure it will answer the question: a tile tapped by mistake counts the same as one that helped, a tile that tells you enough on Home is never opened and looks unused, and a few weeks of counts say little.

The case against: it's a record of habits kept with no end date. With a count a day it shows which days Phil was on his phone a lot, when he stopped looking at something, and which mornings he tried something again and again. Claude Code and Jarvis can read that without asking him. Nothing about it is secret, but nothing else of this kind on the hub is kept for good without a switch.

## Consequences
- "What do I actually use in the app?" has an answer, and so does "what haven't I opened since it was built?".
- A new page, view, tile, sheet or card needs its name in the API's list too, or a test fails.
- The nightly backup holds copies for up to six months after a Forget, as it does for the rest of `api/data`.
- Keeping times, the order things were opened in, or anything a card showed would need its own record.
