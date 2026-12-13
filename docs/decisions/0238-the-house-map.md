# 0238. The house map: the rooms Phil drew and where he put each device

- Date: 2026-12-08
- Status: proposed

## Context
The house map (`HOUSE_MAP`, off by default, needs `DEVICES=on`) keeps a floor plan on the server: the rooms Phil drew in the hub app, their names, and which square each tracked device sits on. It was built without a record, and CLAUDE.md says why: "no record: nothing new is reached, recorded or done unasked". The records audit of 8 Dec disputed the middle word. Nothing new is reached and nothing is done unasked, but a plan of the house with named rooms is new data, written to disk and shown on the wall. This record writes down what the code does today so Phil can say yes to it or pick something else. It changes no code.

What's kept, exactly (`api/src/modules/housemap/settings.ts` and `housemap.ts`):
- One file, `api/data/house-map.json`, mode 600, written whole each time, at most 64 KB.
- `rooms`: up to 16, each with a name and a box on a grid of 48 by 27 squares (where it starts, how wide, how tall; at least 2 by 2, never overlapping). A name is Phil's own words, up to 24 characters, with control and other unseen characters taken out, and used once.
- `placed`: up to 120 devices, each the device tracker's own id for it (12 characters the hub made up, not the device's address) and the one square it sits on.
- Never a device's name, IP or MAC address, a street address, a date or a time. The names and the online dots on the page come from the device tracker (record 0135) each time the page is asked for; they aren't copied into this file.
- No time limit: it's kept until Phil changes it. A square placed for a device the tracker no longer knows stays in the file, unseen.
- A file of the wrong shape is treated as an empty map, and the next save writes over it.
- The log lines hold counts only (how many rooms, how many placed).

Who can read it:
- `GET /house-map`: the phone's login, the hub's token and Jarvis's token; never the wall's token. It joins the file with the tracker's devices: each room with how many of its devices are on, each placed device with its name, kind, whether it's online, its square and its room, up to 40 devices still waiting to be placed, and home or away from the hub's mode alone.
- The phone's House map card, where the drawing and placing is done.
- The wall's `house` page (with `WALL_PREACT=on`), only while it's open.
- Jarvis and Claude Code through `get_house_map`, which only reads. Jarvis asks no yes for a read; Claude Code isn't allowed it ahead, so it asks.
- In guest mode the route and the wall's page still give the plan, the room names and the placed devices (with the tracker's guest names for devices Phil hasn't named himself); only home or away and the count of unplaced finds are left out. The page isn't private in guest mode unless `house` is listed in `WALL_PRIVATE_PAGES`.
- The nightly backup copies `api/data`, and backups are kept for up to six months.

Who can change it: `PUT /house-map/rooms`, and `PUT` and `DELETE /house-map/devices/<id>`. Neither Jarvis nor the MCP server has a tool that calls them, and the wall's token can't reach them. The routes themselves don't check who's asking beyond that, so they'd take the hub's or Jarvis's token as well as the phone's login, in any mode.

How it's forgotten: there's no Forget button. It isn't on the privacy card. Phil deletes rooms and drags devices off in the app, one at a time, or deletes `api/data/house-map.json` and restarts the API. Switching `HOUSE_MAP` off hides it and leaves the file.

## Options considered
- **Keep it as built**: proposed for what's kept. The file is small, holds only what Phil typed and dragged, and the map is useless without it. Record 0157 already says the privacy card leaves out "settings or things Phil set himself, each with its own way to change them" (reminders, office days), and record 0199 left countdowns off it for the same reason; the house map fits that description.
- **Add it to the privacy card**: a `house-map` entry in `personalStores`, counting rooms and placed devices, with a Forget that empties the file. Not built here; it's the first open point below. The case for: unlike a reminder, a floor plan describes the house, not a thing he asked for, and one button is easier than deleting 16 rooms by hand. The case against: forgetting it throws away an afternoon's drawing, and the card would list something that isn't a record of anything he did.
- **Keep less**: there's little to trim. Room names could be dropped for numbers, but the names are what make the wall's page readable.
- **Stop keeping it**: `HOUSE_MAP=off`. The routes become 404s and the page goes; the file stays on disk until it's deleted by hand.

## Decision
Proposed: keep the house map's file as it's built today, the rooms and their names and each placed device's id and square, with no time limit, behind `HOUSE_MAP`, off by default. Home or away only, from the hub's mode, never a room and never who's home, as CLAUDE.md already says. Only Phil draws and places, in the app. Whether it goes on the privacy card, and what guests see, are left open for Phil below.

## Confidence and the case against
High that the description is right: every line above was read in the code at patch 301. Medium on leaving it off the privacy card, which is a reading of record 0157 and not something Phil has said.

The case against:
- **It's a plan of the house.** Room names and sizes, and where the TV, the consoles, the computers and the server are, would help someone who meant to break in more than anything else the hub shows about the building. It's on the wall for anyone in the room, guests included.
- **With the online dots it hints at where people are.** The map says "home or away" on purpose and never a room, but a TV or a console that's on in a named room says much the same to anyone looking, and to Jarvis or Claude Code reading `get_house_map`.
- **It can't be seen or forgotten where the rest can.** The privacy card is meant to be the one list of what the hub knows about Phil. A plan of his house that isn't on it makes the list less than it says.
- **Room names are free text that reaches Claude.** They're Phil's own words, cleaned and cut to 24 characters, and the tool's description says device names are untrusted; the risk is small.

## Consequences
- Knowing which room someone is in (room sensors, the phone's presence, who's home), keeping the map's history, a second floor, or giving Jarvis or the MCP server a way to draw or place each needs its own decision.
- CLAUDE.md and README now point here where they said there was no record.
- Open points for Phil, none of them changed here:
  - **The privacy card.** `api/src/modules/privacy/setup.ts` has no entry for the house map, so it can't be counted or forgotten from the phone. Either add one, or say that it's a thing Phil set himself, like countdowns.
  - **Guest mode.** Guests see the plan, the room names and which devices are on in which room, on the wall and through the route. If that's more than he wants, the page can be made private whenever the switch is on, the way the commute and play time pages are, or he can list `house` in `WALL_PRIVATE_PAGES` today.
  - **Who may draw.** "Only Phil draws and places" holds because no tool does it, not because the routes refuse. They could check for the phone's login, as the shared list's routes do.
  - **The file after switching off.** It stays on disk with nothing listing it.
