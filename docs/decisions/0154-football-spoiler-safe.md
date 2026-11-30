# 0154. Football from football-data.org, spoiler-safe

- Date: 2026-11-30
- Status: accepted

## Context
Phil, 30 Nov, asked for a sports section for his team and the Premier League (his team stays in `api/.env`, never in this repo). On 18 Nov he ruled football features out because he watches Match of the Day and avoids results. Asked how spoilers should work, he chose (answer 11, c): scores and the table stay hidden until he taps "I've watched it" or a set time after Match of the Day, whichever comes first. Fixtures and kick-off times are always shown. He chose football-data.org's free plan as the source (answer 11, A).

This is a new outside connection with a key, so it gets a record. What football-data.org's own pages say (checked 30 Nov 2026):
- The v4 API is at `https://api.football-data.org/v4`, with the key in an `X-Auth-Token` header (docs.football-data.org, "API policies").
- Registered clients on the free plan get 10 requests a minute (same page). The competition codes are `PL` (Premier League, 2021) and `ELC` (Championship, 2016) ("Lookup Tables").
- Its terms (api.football-data.org/register, "General Terms and Conditions") ask for the credit "Football data provided by the Football-Data.org API" (7.1), say a key must not be stored in an open-source repository (6.1), and say logos need separate consent (9.2).
- Couldn't be read here: the official pricing page. A competitor's blog (thestatsapi.com) says the free plan covers 12 competitions including the Premier League and the Championship, with standings, and that scores are delayed. Not confirmed from football-data.org itself.

## Options considered
- **football-data.org, free plan**: chosen by Phil. Covers both leagues his team may be in, has a table, a key by email sign-up.
- **API-Football**: not chosen (Phil picked A). Its free plan is a daily request count, not checked here.
- Claude's picks for how the hub uses it:
  - **The hub hides spoilers itself, before anything leaves the API.** `GET /football` never carries a locked score, the table, the position or the form, so the wall, the phone, Jarvis and Claude Code can't show what they never get. Rejected: sending everything and letting each screen hide it (one bug in one screen, or Jarvis reading the field, would spoil it).
  - **Per match, not a single date.** "I've watched it" unlocks the ids of every match finished at the tap; a later match stays locked. A match unlocks by time `FOOTBALL_UNLOCK_MINUTES` (90) after the first Match of the Day slot (`FOOTBALL_MOTD`, `sat 22:30,sun 22:30` London) that starts once the match is over (kick-off plus 105 minutes). A match counts as started once its kick-off time has passed, even if football-data.org still says it's coming, unless it's postponed or cancelled. The table stays hidden while any started league match the hub knows is still locked, and while one is live. It also stays hidden whenever this round's matches couldn't be read, or there are none, because then the hub can't tell whether a match has started.
  - **The phone asks `confirm()` before unlocking**, since a stray tap can't be undone.
  - **Five GETs every 15 minutes** (the table, this matchday, the next, the last 9 days of the league, the team's season), at least a minute apart, so never more than 5 in a minute against the 10 allowed; a 429 pauses 10 minutes. Kept in memory only, so a restart asks again (5 calls).
  - **No crests**: they're links to other sites (the policy forbids outside requests from pages) and need separate consent. Three-letter codes instead.
  - **No news**: football-data.org has none; the slot is left.

## Decision
`FOOTBALL` (off by default) reads football-data.org v4 with `FOOTBALL_KEY` for `FOOTBALL_TEAM` and `FOOTBALL_COMPETITION`, GET only, to `api.football-data.org` only, never following a redirect. `GET /football` (hub token) and `get_football` give a spoiler-safe view; `POST /football/watched` (hub token, `{ by: "phone" }`) unlocks what's finished, kept as ids and a time in `api/data/football/watched.json` (mode 600). The wall's page (with `WALL_PREACT=on`) and the phone's card read the same view.

## Confidence and the case against
Fairly confident in the hiding: tests check that no locked score, table, position or form is in any reply, the wall's page or the phone's lines.

The case against:
- **Spoilers can still get in from outside the hub.** Jarvis's model knows things and can look things up on the web. `get_football`'s description tells him never to say, hint at or guess a locked result and never to look one up, but that's an instruction, not a guarantee.
- **The free plan's coverage and delays aren't confirmed from the source**, only from a competitor's blog.
- **The key is a new secret** in `api/.env`; it can only read football data, so a leak costs Phil his request quota, not his privacy.
- **A midweek match waits for the weekend's programme** unless Phil adds a midweek slot to `FOOTBALL_MOTD` or taps I've watched it.

## Consequences
- Another outside host the hub reaches, listed here; a new host or endpoint needs its own decision.
- Anything new that shows football (a card, a Jarvis line said unasked, an alert) must take the spoiler-safe view, never the reader's raw `read()`.
- A spoken "I've watched it" for Jarvis isn't built; it would need its own decision, since only Phil may unlock and a voice in the room might not be his.
