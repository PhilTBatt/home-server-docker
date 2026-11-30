# 0162. The deckbuilder's database, and a token for the game

- Date: 2026-11-30
- Status: proposed

## Context
Phil is writing a deckbuilder game in C#. He wants the hub to keep his runs, a card table he can tweak from the phone, and card win rates, so "How are the Earth cards doing?" has an answer (ideas of 30 Nov, item 134). On 30 Nov he chose to build the hub's side now, with a general run format: seed, cards picked, choices, floor reached and what ended it (answer 18). The lab's side (replaying a seed, bot runs, Claude as a playtester) waits for the lab.

The game runs on his PC and posts each run to the API. That is a new device that can write to the hub, with a token of its own, so this is security-sensitive.

## Options considered
For the game's token:
- **A token of its own in `api/.env`, `DECKBUILDER_TOKEN`, that opens two routes only** (chosen): the same pattern as `WALL_TOKEN`, the wall's own device token. It's checked in the one auth hook with the same constant-time compare, wrong ones count in the security page's tally, and it can't reach any other route.
- **The hub's own token in the game**: no new code, but a token on a games PC (with mods, a debugger and crash reporters) would open everything the hub does: finding the phone, the chores runner, Spotify, the switches.
- **A login per device (record 0107)**: a `hub_session` cookie is a full login, the same reach as the hub's token, made for browsers. The game needs a narrow key, not a login, so that mechanism isn't the right one; this reuses the wall's way of giving one device one job.

Claude's picks, each easy to change:
- **What the token opens**: `POST /deckbuilder/runs` and `GET /deckbuilder/cards` (so the game can use numbers tweaked on the phone). Not the summary, not a run, not changing a card, nothing else.
- **https only for the game's token**, whatever `LOGIN_GUARD` says: a 403 over plain http, before the route is reached, so the token never crosses the Wi-Fi in the clear. The game posts to `https://api.home`, which needs Caddy's root certificate trusted on the PC. The check reads the protocol Caddy reports in `X-Forwarded-Proto` (Fastify's `trustProxy`, as `LOGIN_GUARD` does). That is safe here because the API's port 3000 isn't published: every request reaches it through Caddy, which sets the header itself. Publishing port 3000 would let a device fake it, so it would need this check redone.
- **A strict run format**: every field checked, unknown fields refused at every level, sizes capped (32 KB a body, 200 cards, 300 choices, 10 offered a choice, ids 40 or 64 characters, floor up to 999, act up to 99, a run up to 7 days, nothing in the future). `endedBy` is the only free text: 60 letters, digits, spaces and `' . , -`. A refusal names the field, never what was sent. Card names and `endedBy` are treated as untrusted text everywhere (`get_deckbuilder` says so).
- **Storage**: `api/data/deckbuilder/runs.jsonl` (one run a line, mode 600, newest 1,000 kept, trimmed 50 past that) and `cards.json` (Phil writes it; up to 500 cards, read strictly every time, never written over while bad). A run's id is the game's; the same id again is kept once (200, so a retry is safe).
- **Card changes**: name, cost and the card's own numbers only, in bounds (cost 0 to 10, numbers 0 to 999); never adding a card, element or number. The phone asks for a yes first (`window.confirm`, naming each old and new value); Claude Code's `set_deckbuilder_card` is an MCP action, so it asks; Jarvis never gets it (it isn't one of his actions, and it's on his `disallowedTools` in every hub chat).
- **Win rates**: per card, runs that had it (once per run) and how many were won, with copies; per element, runs with at least one of its cards; "too few to say" under 5 runs; and since a card's last change, so a tweak can be judged on its own.
- **`changedBy`** on a card is `phone` or `claude` as the request says: a label for Phil, not proof of who changed it.
- **Logs**: counts, floors and yes or no only, never an id, seed, card name or `endedBy`.

## Decision
With `DECKBUILDER=on` the API keeps the game's runs and the card table under `api/data/deckbuilder/`, gives win rates per card and element at `GET /deckbuilder`, and lets the game post runs and read the card table with its own `DECKBUILDER_TOKEN`, over https only. Cards change from the phone with a yes and from Claude Code through an action that asks; Jarvis only reads, behind `JARVIS_DECKBUILDER`.

## Confidence and the case against
Fairly confident: it copies the wall token's pattern and adds nothing the hub reaches out to. The case against:
- **A new token on a PC**: anyone who reads it from the game's environment can post made-up runs and read the card table. They can't read the stats, change a card or reach anything else, and changing the token in `api/.env` cuts them off, but fake runs would skew the win rates until removed from `runs.jsonl` by hand.
- **Strangers' text**: if the game ever passes on something a player typed (a run's `endedBy`), it reaches Claude and Jarvis. The format allows only short plain words, which limits it without removing it.
- **https only** means the PC must trust Caddy's root certificate before the first run arrives.
- **The card table on the hub** may drift from the game's own files, if Phil keeps cards in the game's repo too. Which one is the source is his call; the hub only tweaks numbers.

## Consequences
The game can send every run, and Phil can ask the phone, Jarvis or Claude Code how a card or element is doing. Fake or broken runs are possible only with the game's token and are dropped from the file by hand. A token that reads more, a new kind of change, the lab's replays and bots, or Jarvis changing a card each need their own record.
