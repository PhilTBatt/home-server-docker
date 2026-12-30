# 0323. The hub reads the space station's path from NASA and works out the passes itself

- Date: 2026-12-23
- Status: accepted

## Context
The Night sky page says when the space station can next be seen from home. Until now the sky never made an outside connection (record 0130): the stars, the moon and the planets are worked out on the server. The station can't be. Its path changes from day to day, and `astronomy-engine` has no satellites.

## Options considered
- **NASA's public path file** (a CCSDS Orbit Ephemeris Message: the station's position and speed every 4 minutes for about two weeks), read once a day, with the passes worked out here: chosen. No key, no account, one fixed address that's the same for everybody, so asking says nothing about where home is.
- **A site that gives passes for a place** (N2YO, Heavens-Above, Open Notify): ruled out. Each needs the place in the request, and most need a key or an account.
- **Two-line elements from CelesTrak and an SGP4 package**: not chosen. It would be a new package, and the elements go stale faster than NASA's path.
- **No space station**: not chosen. Phil asked for it.

## Decision
`GET` of NASA's one address, at most once a day and only when the sky is asked about, 20 seconds, 4 MB at most, no redirects. The file is read strictly and a cubic curve joins its points. A pass is the station over 10 degrees, with the sun more than 6 degrees below the horizon here and the station still in sunlight, for a minute or more. What leaves the hub's own working is whole degrees and whole minutes. A file made over 3 days ago, or one that can't be read, means nothing is said about the station and its tab isn't there.

## Confidence and the case against
Fairly sure of the sums, which are tested against a made-up orbit; less sure of the file, which couldn't be reached where this was written. The reader follows the published format, `unverifiedShapes` in `station-file.ts` lists what hasn't been seen, and the tab stays away until a real file has been read. The case against: it's the first thing the sky asks of the outside world, for something seen for a few minutes a week, and the passes are the hub's own working, so a mistake would send Phil outside to look at nothing. Checking the first few against NASA's own sighting page would settle that.

## Consequences
The connections page gains a line for NASA, and a lockdown stops the read like any other. If NASA moves the file, or leaves it unrefreshed for more than 3 days, the tab goes by itself (since the night sky became one picture, its row and its line across the sky go). Other satellites would need another source and their own decision.
