# 0239. The deck's press counts: a number per button, and the time of the first press

- Date: 2026-12-08
- Status: replaced by @@RECORD:most-switches-go@@

## Context
The Deck tab on the phone (`DECK`, off by default) is a Stream Deck drawn in software, there so Phil can see which buttons he'd really press before buying a real one. To answer that, the hub counts each press, and it has kept the counts on the server since the tab was built, with no record. The records audit of 8 Dec listed it with two bigger stores (records 0237 and 0238) and marked it low harm. It's still a count of what Phil does, kept with no end date, so it gets the same write-up. This record changes no code.

What's kept, exactly (`api/src/modules/deck/deck.ts`):
- One file, `api/data/deck/presses.json`, mode 600 in a mode 700 folder, written whole after each press, at most 4 KB.
- `presses`: one whole number for each of the 19 button ids in `deckButtons` (back, find phone, projector on and off, play or pause, next song, two timers, the six modes, five wall pages), from 0 up to a cap of a thousand million.
- `since`: the time of the first press ever counted.
- Nothing else: no time for any other press, no order, nothing about what the button did or whether the hub refused it. A press is counted when it's sent, after its yes for the four buttons that ask.
- No time limit. The counts only ever go up, until the file is deleted.
- A file of the wrong shape, or one that can't be read, is treated as all zeros, and the next press writes over it.

One more place holds something: each press also writes a line to the API's log with the button's id and its new count (`routes.ts`), and every log line carries its own time. So the file never says when a button was pressed, but the log does, for as long as Docker keeps the API container's log. The compose file sets no limit on that log.

Who can read it:
- `GET /deck`: the phone's login, the hub's token and Jarvis's token; never the wall's token. It gives every count, the total, the five most pressed and `since`.
- The phone's Deck tab, which shows the most pressed and the smallest real deck that would hold the buttons used.
- Jarvis and Claude Code through `get_deck`, which only reads. Jarvis asks no yes for a read, and Claude Code is allowed it ahead in `.claude/settings.json`.
- Nothing on the wall reads it.
- Guest mode changes nothing: the route answers and presses are still counted.
- The nightly backup copies `api/data`, and backups are kept for up to six months.

Who can add to it: `POST /deck/press` takes one known button id and adds one. The phone's login, the hub's token or Jarvis's token could each call it; only the phone's page does, and neither Jarvis nor the MCP server has a tool for it. The worst a wrong caller can do is make a count too high.

How it's forgotten: there's no Forget button, and it isn't on the privacy card. README says how: delete the file and restart the API. Switching `DECK` off stops the counting and leaves the file.

## Options considered
- **Keep it as built**: proposed. The counts are the whole point of the tab, they're numbers against a fixed list of names, and the file can't hold anything Phil typed or anything from outside.
- **Add it to the privacy card**: a `deck` entry in `personalStores` with the total and `since`, and a Forget that sets the counts back to zero. Cheap, and it would replace "delete the file and restart". Not built here; it's an open point below. The case against: the card is for what the hub knows about Phil, and "pressed Weather 40 times" is thin enough that listing it may only add noise.
- **Keep less**: drop `since`, or drop the log line for each press. The log line is the one place a press's time is kept, so dropping it (or logging only at a count of 10, 100 and so on) would make "numbers only" true everywhere. Not built here.
- **Stop keeping it**: once Phil has bought a deck, or decided not to, the counts have done their job; `DECK=off` and deleting the file ends it.

## Decision
Proposed: keep the deck's press counts as they're built today, a number per button id and the time of the first press, with no time limit, behind `DECK`, off by default, read by the phone, the hub's and Jarvis's tokens and `get_deck`. A key never gets a route of its own that does something, as CLAUDE.md already says.

## Confidence and the case against
High that the description is right: every line above was read in the code at patch 301. High that the harm is low.

The case against:
- **The counts say a little about how he lives.** How often he sets away, guest or bedtime mode, and how often he has to find his phone, is in the numbers. With `since` they give a rough rate. It isn't much, but it's read by Jarvis and Claude Code without asking.
- **The log keeps what the file leaves out.** A line for each press, with the button's id and the log's own time, says when he pressed Away or Find phone, and a press is logged even when the hub then refused what the button asked for.
- **Nothing ever trims it.** Most of what the hub keeps about what Phil does has a number of days on it (the commute log 400, play time a year, the dog log 8). This one is for trying the tab out before buying a deck, and nothing ends it.
- **It can't be seen or forgotten from the phone**, only by deleting a file on the server.

## Consequences
- Keeping when each press happened, which page the deck was on, or presses from a real Stream Deck, or using the counts for anything but the tab and `get_deck`, needs its own decision.
- Open points for Phil, none of them changed here:
  - **The privacy card.** `api/src/modules/privacy/setup.ts` has no entry for the deck, so the counts can't be seen or set back to zero from the phone.
  - **The log line for each press** (`api/src/modules/deck/routes.ts`): whether a line with the button's id for every press is wanted, since it keeps the times the file doesn't.
  - **An end date.** Nothing drops the counts; they could be cleared when `DECK` is switched off, or after a number of days.
