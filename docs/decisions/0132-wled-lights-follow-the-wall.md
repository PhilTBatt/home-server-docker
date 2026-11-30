# 0132. WLED lights follow the wall

- Date: 2026-11-29
- Status: accepted

## Context
Ideas doc 90: a WLED light strip in the room that takes the wall's mode colours and flashes when a timer ends or something needs Phil. Phil buys the strip with his room rearrange, so this is the software side only, proved against a stand-in WLED. It's a new connection from the API to a device on the home network, and it does something in the room unasked, so it gets a record.

## Options considered
Who sends:
- **The wall page**, which already knows the mode: not chosen. It's served over https with a strict CSP, so it can't reach a plain-http LAN device, and two screens would fight over one strip.
- **The API**: chosen. It already knows the mode, the reminders, Jarvis's yes and the sessions, and the projector (record 0092) is the same kind of LAN link.

How it hears changes:
- **Polling the mode and reminders**: not chosen; late and wasteful.
- **The events the hub already posts** (`mode.switched`, `reminder.due`, `session.waiting`), through `lightsSink`, which passes each one on to the feed unchanged, with `EVENTS` on or off, and **the Jarvis desk** (`lightsDesk`), for the moment he starts to need a yes: chosen. Nothing is added to the events kinds.

What it sends (WLED's JSON API, kno.wled.ge/interfaces/json-api, checked 29 Nov 2026):
- **Read the strip's state, flash, then put the read state back**: not chosen. It means reading and trusting a reply from the network, and the API owns the room's colour anyway.
- **Only `POST /json/state`**: the mode's look (`on`, `bri`, `tt` 2 s, segment 0 solid in the mode's colour; away is `on: false`), a flash (Blink, effect 1, in yellow or orange) and, 4 seconds later, the look again: chosen. The reply is never read, a redirect is never followed, 3 seconds each, one at a time with the newest change replacing any not yet sent, and at most one flash every 15 seconds.

When it flashes: a timer going off (a reminder carrying patch 72's `timer: true`, looked up in the reminders by the event's id, so the event's details stay as they are; not plain reminders, and not timed mode switches, which don't post `reminder.due`), Jarvis starting to wait for a yes, and a Claude Code session waiting. Never while away; at bedtime only an urgent reminder (a timer or a plain one), as bedtime's own rule for the phone, and Jarvis asking (Phil is up talking to him).

`WLED_URL` is plain http with a private IPv4 address only, like `PROJECTOR_HOST`, and an optional port from 1 to 65535: no names, no path, no user or password. The address is checked as typed, four dotted numbers with no leading zeros, so short, decimal, hex or encoded forms a URL parser would rewrite are refused, and so are addresses ending .0 or .255.

## Decision
With `WLED=on` (off by default, not a switch chore) and `WLED_URL`, the API sets the strip to the mode's colour at start and on each mode switch, and flashes it as above. It reads nothing from WLED and keeps nothing, so there's no route, page, hub tool or MCP tool: there's no new source for Jarvis or Claude Code to read.

## Confidence and the case against
High that nothing changes with it off and that nothing but colours, brightness and effect numbers leaves the API; medium on the looks and the flash rules, which are Claude's pick for Phil to tune once the strip is up.

The case against:
- **WLED has no password on its JSON API.** Anything on the home network can change the lights, and anything that can answer at `WLED_URL` hears the mode as a colour. The hub sends no words, so the most a fake strip learns is the mode and when reminders go off.
- **Only timers flash (Phil's choice), plus urgent reminders at bedtime.** The events carry no timer mark, and adding one would widen an event's details and drop the saved ones on load, so the lights ask the reminders whether the due one is a timer. A plain reminder, even an urgent one in the day, only reaches the phone and the wall.
- **The hub overwrites changes made in WLED's app** on the next mode switch, flash or restart, since it puts back its own look, not the strip's.
- **An IP address only.** If the router gives the strip a new address the lights just stop (a log line each time); a `.home` name would need DNS from inside the API's container.
- **No way to see it from Jarvis or Claude Code.** If the lights look wrong, the logs say which step went and WLED's status number.

## Consequences
- With it off, `config.wled` is left out, `lightsSink` hands back the feed itself, the desk isn't wrapped, and nothing new is sent.
- A new thing sent to the strip (an effect with words, a new trigger), reading anything back, or letting Jarvis or the AI change the lights needs its own decision.
- Logs hold the step (`look`, `flash`, `back`) and WLED's status number, never anything else.
