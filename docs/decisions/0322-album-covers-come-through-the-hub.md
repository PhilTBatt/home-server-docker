# 0322. Album covers come from Spotify's picture host, through the hub

- Date: 2026-12-23
- Status: proposed

## Context
The wall's music page shows the song that's on, and Phil wants its real cover. Spotify's answers give a picture's address for each album, on `i.scdn.co`, a host the hub has never asked. The film posters set the pattern: the hub fetches the picture and passes it on, so a TV's browser asks only the hub.

## Options considered
- Give the TV the address and let it fetch the picture: less work, but every screen would then tell Spotify's picture host its address and when it's on, and the wall's page policy only allows pictures from the hub. Discarded.
- Take the address as part of the request and check its host: one mistake in the check and the hub fetches anything on the home network for anyone with the wall's token. Discarded.
- Draw a made-up cover from the song's letters: nothing new to ask, and still what's shown when there's no picture, but Phil asked for the real one. Discarded as the only way.
- The hub fetches it, and a request names it by an id the hub made up: chosen.

## Decision
When Spotify answers a call the hub was making anyway, the hub notes each song's picture address if it's https on exactly `i.scdn.co` with a plain `/image/` path, and gives it a random id. `GET /spotify/cover/<id>` fetches that address with no sign-in, no redirect, an 8 second limit, a 1 MB cap and three picture types, keeps the last 24 (6 MB at most) in memory, and sends it on with `nosniff` and a policy that lets nothing run. The wall's token can read the route, and not in lockdown. It's on the connections page as its own line, and there's no switch: it comes with `SPOTIFY`.

## Confidence and the case against
Confident in the shape, since it's how the posters work. The strongest case against: it's one more outside host that learns when music is on in the house, though Spotify already knows exactly what's playing. A second point: Spotify's design rules ask for covers to be shown whole and unaltered, so a drawing that crops one or breaks it up is a choice for the wall's page to make with that in mind.

## Consequences
- If Spotify moves its pictures to another host, covers disappear and nothing else does; the host is one constant.
- A restart forgets every cover and id; the next read of what's playing brings them back.
