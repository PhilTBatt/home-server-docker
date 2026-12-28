---
paths:
  - "docs/explainer.md"
  - "hub/explainer.html"
  - "hub/explainer.css"
  - "hub/explainer-*.js"
  - "hub/explainer-check.mjs"
  - "hub/explainer-stills.mjs"
  - "hub/explainer/**"
  - "hub/src/explainer.tsx"
  - "hub/src/explainer/**"
  - "api/src/modules/explainer/**"
  - "jarvis/src/explainer-voice.ts"
  - ".claude/skills/explainer/**"
---

# The Explainers

`docs/explainer.md` is how to write a film. These are for changing the studio.

- A film is a file, never code, and nothing in it is run. `readExplanation` in `format.ts` is the only way one gets in, on the page and in the API. It refuses the whole file on anything it doesn't know, with a sentence that says which moment and what. A film is read again each time it's copied, changed or saved, so what the reader gives back has to read the same a second time. An old film must always read.
- `hub/src/explainer/format.ts` and `api/src/modules/explainer/format.ts` are the same bytes: change the hub's and `cp` it over. A new word in the format needs the reader, that copy, `docs/explainer.md` and a test, together.
- `makeFilm` in `film.ts` works out everything in a frame from the file and the time alone: `film.at(t, { aspect })`. Never a clock, `Math.random` or the frame before, or the player, a drag and the saved video stop agreeing.
- A moment lasts as long as its words. Until Jarvis has read it, `guessSeconds` guesses; after, the clip's own length counts. So every length in the film shifts when the voice arrives: `samePlace` in `play.ts` keeps the player in the moment it was in, by that moment's id and not by the seconds.
- Where a machine moves to comes from the Design studio's engine (`dist/forge-worker.js`, through `createForge`), never from the file. The ready-made films keep theirs worked out in `hub/explainer/<film>.kept.json`, so the phone needn't. `printOf` in `worked.ts` marks which design it was for, and one that doesn't match is quietly worked out again on the phone, slowly. After a change to a ready-made film run `node hub/explainer-check.mjs` with `--keep`, and after one to the engine with `--again` as well, since the mark is of the design only (the lock takes a quarter of an hour). `voice` in the same file is how long each line takes, by moment: change it with the words.
- `draw.ts` is the only file here that imports three.js, so `explainer.js` is in the `users` list in `hub/wall-server3d.test.js`. The labels, arrows and words are drawn flat on a second canvas by `overlay.ts`.
- `createPlayer` (`play.ts`) and `createKeeper` (`keeper.ts`) take their clock, `createSound` its speaker, and the whole page its hub, engine, screen and files (`StudioProps` in `ui/studio.tsx`). Keep it that way: `hub/explainer-play.test.js` and `hub/explainer-studio.test.js` turn the clock by hand.
- With movement turned down (`stillSteps`) nothing plays by itself and there are no frames: a settled picture for each moment, up for as long as its words, with all of its words.
- A step while it's paused shows the moment's settled picture (`still`), but the player stands at the moment's start, so Play begins there. What's drawn and `player.now().t` differ then, on purpose.
- `pacer` in `screen.ts` picks how fine the picture is. It drops when the middle frame of 24 is slow and never goes back up to one that failed.
- Going back never throws a change away. `close` in `ui/studio.tsx` leaves the film's keeper in `behind`, and `catchUp` goes on saving it for as long as the page is open, whatever the hub said, unless the film's gone or was changed somewhere else. A full hub answers 409 with `full: true`, which isn't a guest.
- Guests: the page asks the hub every 10 seconds. When they arrive, one of his films is put away, whether it's open, still opening or being made, and so is the list of his designs. The Design studio's own routes answer in guest mode, so the page asks who's here before it asks for his designs. Anything new that shows something of his goes by `guestHere`. A message never holds a film's name past that.
- Nothing is kept in the browser's own storage, and nothing of his is ever in `hub/explainer/`: those files need no login.
- `hub/explainer.css` loads only the two Sora fonts already in `hub/fonts/`. They're loaded before the page is drawn, since a canvas doesn't wait for a font.
- Saving a video (`save-video.ts`, `mp4.ts`) uses the browser's own encoder and no package. It has to be asked whether it can, with a real try, and a phone that can't do 1080p is offered 720p. While the video window is open it draws on the player's own canvas, so `still()` gives the player its size back after.
- `hub/explainer-page.test.js` holds the house rules for the page: `xp-` classes, a `[hidden]` rule for each one that sets `display`, 44 px, 12 px, no comments and the only addresses it may ask.
- Saved films are `api/data/explainer.json` (30, 6 MB, mode 600). `readHeld` is the only way in: it reads what it's about to keep a second time, because filling in what was left out can take a film over the limit, and one that can't be read again would make the whole file unreadable. A saved film holds its own design; the hub never looks up a ready-made one.
- Guests get an empty list with `guest: true` and a 409 for the rest; a lockdown is a 423. This isn't the Design studio's guard, which has neither: don't copy that one here. Logs hold ids and counts, never a name or a word of a film.
- Jarvis reads the films out (record 0378). Nobody sends words to be said: the phone names a film and the hub finds the words, in its own store or in `lines.ts`. Never add a field that carries words, and never let anything but the phone's login save a film without looking at that record again.
- `lines.ts` is every `say` in `hub/explainer/*.json`, held equal by `hub/explainer-copies.test.js`. A ready-made film can't be called `next`.
- The voice is always `houseVoice` (Kokoro on the server), never the online one, and it's never played in the room. `watchFilmLines` starts a line only after 3 quiet seconds and stops it within a tenth of a second when he's needed. `quiet` in `jarvis.ts` is the list of everything that counts: a new thing he does out loud goes in it unless it already shows in `chatReady`, `speeches` or `dipWatch`.
- A clip's name is a hash of `clipVersion` and the exact words. Change how clips are made and you change `clipVersion`, or the old ones stay. Clips in use are never thrown away to make room, and while the saved films can't be read nothing is swept, or every clip of his would go.
- The hub's own film (`hub/explainer/hub.json`) has to be true however he's set up. His voice can be made on the server or by a company online (record 0334), so it says both, and only promises that Phil's voice stays at home. `hub/explainer-hub-film.test.js` holds it to that.
- `hub/explainer-stills.mjs` draws a film with no browser and no package, in plain JavaScript: `--stills` for looking at, and `hiddenIn`, which finds a label or a lit part that something else is in front of. It's for the checker only, never the page. It knows parts, coils, cuts, glass, marks, arrows and labels: anything new that `draw.ts` learns to hide or show has to be taught to it too, or the checker passes what nobody can see.
- `.claude/skills/explainer/SKILL.md` is how Claude Code makes a film from one line. Everything about writing one stays in `docs/explainer.md`, which it's sent to, so a change to the format goes there and never in both. `hub/explainer-skill.test.js` holds the buttons it names, the ignored folder it writes in and the checker's flags to what's really there.
