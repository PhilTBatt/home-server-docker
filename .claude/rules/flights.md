---
paths:
  - "api/src/modules/flights/**"
  - "hub/src/flight/**"
  - "hub/flight*"
---

# The Flight tracker

- `flights.json` is what makes a saved file count: a path (`paths/`) or film (`films/`) is written first, under a new random name, and the list naming it is saved last. A file the list doesn't name is a stray, and `tidied` in `store.ts` removes strays older than the list when the list is first read, but only after reading the list whole. With a damaged, unreadable or missing list nothing is swept, or every film would go, and a missing list counts as damaged while any path or film is there: as an empty one, its first save would make every older film a stray. Never overwrite a path or film in place, and never sweep anywhere else.
- A delete takes the film off the disk before the flight leaves the list, so "deleted" is never said while pictures of the room are still there.
- Films are left out of the backup (`host/backup.sh`), so a flight put back from one has `film: null`: a film that isn't on the disk is dropped as the list is read.
- A film is checked in `film.ts` before it's stored, and only the phone's login may send or see one. `openReads` in `routes.ts` names the two reads the hub's token and Jarvis get: a new route is shut to them unless it goes in there.
- A flight's `craft` is a copy of the glider as it was. Editing or deleting a glider never touches it, and a `PATCH` with the `craftId` it already has keeps the copy; only a different one takes today's sizes.
- The page (`hub/flight.html`, `hub/src/flight/`, classes `fl-`) never uses a `<video>`: the hub's policy has no `blob:` in `media-src`. `mp4.ts` reads the file and `clip.ts` decodes it with WebCodecs, in `flight-worker.tsx` (record 0411). The Chromium in Claude's containers has no HEVC decoder, which a Pixel's videos use by default, so try the page there on VP9 or H.264 copies, and HEVC only on a real phone.
- `sheets[n]` in `watch.ts` takes a spot on the first picture to where it is on picture `n`. Spots carry both: `x`, `y` on their own picture, `X`, `Y` on the first.
- What flies is found against a picture of the room made from the pictures 6, 10 and 14 either side, so something that stays within its own length for that long vanishes into the room. A track that touches the edge for most of its life is the room showing at the picture's edge, not a flight.
- A size is only used once both its ends have been placed (`isPlaced` in `review.ts`). Measuring after one drag gave a believable wrong distance.
- A path is thinned to 400 points before it's saved, the most the API takes.
- `hub/flight-draw.js` draws throws of a known length for `hub/flight-find.test.js`. Phil's own videos never go in the repo.
