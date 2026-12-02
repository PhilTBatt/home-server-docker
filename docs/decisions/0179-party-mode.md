# 0179. Party mode: games, what's played, and the music on Spotify

- Date: 2026-11-30
- Status: accepted

## Context
Phil liked the PartyMode board ("cool but could be better") and asked for it improved: let people add games, track what's being played, and build the music on his Spotify with its full features. Guest phones were "a big faff", so they're left out. Three things in it are new for the hub: Jarvis can skip a song without asking when enough people vote, the hub makes a playlist on Phil's Spotify (a call it never made before), and it keeps a record of games played when friends were round.

## Options considered
Votes to skip without guest phones:
- **Guests' phones vote**: not chosen. Phil said no to guest phones.
- **Phil's phone counts each vote, and Jarvis counts one each time someone says so**: chosen. Half the people Phil said are in, at least 2, skips the song. Jarvis can't tell voices apart, so one person can vote twice by asking twice: it's a party game, not a ballot.

Spotify, as its February 2026 changelog leaves Development Mode apps (checked again for this patch at developer.spotify.com, "Web API Changelog - February 2026"):
- Playback state, the queue, Skip to Next, Add Item to Queue and Search (now 10 results at most) were already used and are all still listed.
- **Create Playlist** (`POST /me/playlists`) and Add Playlist Items (`/playlists/{id}/items`) are listed as available; `POST /users/{id}/playlists` was removed. Chosen for "save tonight's songs": a new private playlist, made only from the phone after a yes. It needs no new scope (`playlist-modify-private` is already asked for).
- Reading recently played (`DAY_MAP_MUSIC`'s scope) for the song list: not chosen, it needs another scope. The hub notes the song playing every 30 seconds while a party's on instead, in memory only.

What's played:
- **Only what Phil logs**: kept, from the phone or Jarvis.
- **And the console's game by itself while a party's on**: chosen. It reads what the Steam and Xbox readers already keep (`gameNow`), so it asks no one anything new and spends none of the Xbox budget.
- **Who played and who won, kept**: not chosen. Mates' names are other people's: the bracket lives in memory and goes when the party ends.

Lights (Phil owns a WLED strip, already driven by the WLED module, record 0132):
- **Colours from the album art, pulsing with the room** (the board): not chosen. Album art means fetching images from Spotify's image servers, a new outside connection, and pulsing needs the room's noise (below).
- **A fixed party look through the existing module**: chosen, behind `PARTY_LIGHTS` (off; needs `PARTY` and `WLED`). WLED's own Rainbow effect (9) over the mode's colour while a party's on; bedtime and away keep their look; flashes return to it. It sends the same kind of request to the same address as before (colours, brightness, an effect number), so it adds no connection.
- **A WLED preset number**: not chosen. It needs another setting and a preset saved in WLED first; the fixed effect needs neither.

The board's room-noise meter: not built. It needs a sound sensor Phil hasn't bought (ask before buying), or the microphone's loudness, which by record 0129 never reaches an AI tool or a new use without its own decision and exists only while the mic is unmuted.

Saving tonight's songs: one playlist a party. A second tap, or a retry after Spotify made the playlist but refused the songs, adds only the songs not yet added to the same playlist, so repeated taps never fill his library with copies.

## Decision
`PARTY=on` (off by default; not a switch chore) gives `/party` (the hub's token only), the phone's Party mode card, the wall's Preact page `party` (with `WALL` and `WALL_PREACT`), `get_party` for Jarvis and Claude Code (the bracket without names), `party_skip_vote` (a music control: no yes unless `JARVIS_MUSIC_YES=all`) and `party_playing` (no yes: it only logs). `api/data/party.json` (mode 600) keeps the games list and games played, never who played. `PARTY_LIGHTS=on` (off by default; needs `WLED=on`) gives the strip a party look while a party's on. The bracket's first names, songs, votes and the food time are memory only. With `PRIVACY` on the games played are a personal store that can be forgotten.

## Confidence and the case against
High that nothing changes with it off; medium on the console tracking, which only sees what Steam and OpenXBL show (a local game on the Xbox shows; a board game doesn't).

The case against:
- **Jarvis skips a song unasked by Phil**, on someone else's word. It's one vote each time, it only ever skips forwards, and `JARVIS_MUSIC_YES=all` makes him ask.
- **A new Spotify call that writes.** A playlist on his account is made only by the phone's button after a yes, is private, and gets only songs heard at that party. No tool can make one.
- **A record of when friends were over.** Times and game names only, no names; listed and forgettable on the privacy page.
- **The page shows the same in guest mode.** It's built only from party things (games, songs, first names Phil typed); nothing private may ever be added to it.
- **Mates' first names never reach Jarvis's model or Claude Code.** `get_party` asks `GET /party?names=off`, and a game Jarvis logs with `party_playing` answers the same way: the bracket comes as counts and rounds only (players, rounds, matches, played, next, decided). Only the phone and the wall show the names, and they're never written to a file or a log. The cost: Jarvis can't say who plays next or who won.

## Consequences
- With `PARTY` off, `/system/features` is as before, every `/party` route is a 404, there's no card and no page, and no timer runs.
- Logs hold steps, ids and counts, never a game, song or person's name.
- A tool that starts or ends a party, saves a playlist or changes the bracket, guest phones, the noise meter, or lights that follow the music or the room each need their own decision.
