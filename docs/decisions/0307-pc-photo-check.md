# 0307. Is my build right? A photo of the inside of the PC, or of a part's label, goes to Claude through Jarvis, and the hub doesn't keep it

- Date: 2026-12-19
- Status: proposed

## Context
The PC studio shows a build on the phone; the real parts are on the desk. Phil wants to photograph the real inside of the case, or one part's label, and be told where it differs from the open build: a stick of memory in the wrong slot, a cable not plugged in, a label that says 3600 MHz where the build says 3200. That needs a model that can read a picture, so a photo taken in his room leaves the house, and each one costs money on Jarvis's API key. Both are new, so it gets a record and a switch of its own, off unless set.

The circuit studio already does this for a breadboard (record 0271). This mirrors it as closely as it can: the same route shapes, limits, credentials, cleaning and checks, with a separate switch, a separate daily count and its own answer shape.

What goes: one JPEG, shrunk on the phone to 1600 pixels on its long side, and what it is compared with. For a photo of the inside: the case and every fitted part (id, kind, the part's name, the places it fills, and its known facts written out as short values), every place the build has, and the cables between those parts (not the monitor's). For a label: that one part, fitted or not. What never goes: the build's name, the budget, prices paid, whether a part is owned or bought, the parts-list id, unfitted parts with a photo of the inside, and anything the phone wrote into the file about where and on what it was taken. A part's name is sent, because a label is mostly its model number; names are written only through the phone's login.

## Options considered
How to build it:
- **Reuse the circuit check's code, made general:** not chosen now. Its desk, answer checker and Jarvis loop are tied to the circuit's types, and the circuit studio has to work exactly as before. The PC check copies their shape into its own files (`api/src/modules/pc/photo.ts`, `photo-routes.ts`, `jarvis/src/pc-photo-check.ts`) and imports what is already shared: `cleanJpeg`, `fromOwnPage`, and the wiring check's exported timings, photo cap and id pattern. Merging the two later is a refactor with no change in behaviour.
- **One switch for both photo checks:** not chosen. The circuit check is already on for some, and turning on a second thing that sends photos of the room should be its own yes.

Who asks Claude, who may send, and what the answer may be: as record 0271, for the same reasons. The API holds the photo in memory and hands it to Jarvis once; Jarvis sends one Messages API request with no tools; only the phone's login from the hub's own page sends a photo, one tap each; the answer is data in one fixed shape that Jarvis, the API and the phone each check.

What the answer may be:
- **Data in one fixed shape:** chosen. `{ sure, kind, findings }`, `kind` being the photo's own (`inside` or `label`), each finding one of eight kinds with a fixed set of keys: `missing-part` (a fitted part), `extra-part` (optionally a place), `wrong-place` (a fitted part, optionally another place that holds its kind), `unplugged` and `wrong-socket` (a cable), `fact-differs` (a part and one of its known facts), `cant-see` (nothing, a part, a place, a cable, or a part and a fact), `matches` (a part, a part and a fact, or a cable), and how sure. A label photo takes only `fact-differs`, `cant-see` and `matches`, about that part. No values: Claude can't say what the label reads, only that a known fact differs or matches. One unknown key, id, place or fact, and the whole answer is dropped as `bad-answer`. Every word Phil reads is written by the phone from fixed templates.
- **The value read off the label:** not chosen. It would be text from the photo put in front of Phil. Saying which fact differs, and showing the build's own value, is enough to go and look.

## Decision
`PC_PHOTO_CHECK` in `api/.env`, `off` unless `on`, refused at start unless `LOGIN_SESSIONS=on` and `JARVIS_API_TOKEN` is set, a desk setting (never flipped from the phone). Off, every `/pc/photo-check` route is a 404 and `/system/features` has no `pcPhotoCheck`. On: the phone's tap sends the photo with the build's id and rev, the kind and, for a label, the part; the API cleans it with `cleanJpeg`, holds it in memory, one at a time and at most 20 a day (its own count, apart from the circuit check's); Jarvis, with his own token only, takes it once and the API's copy is dropped at that moment, after 90 seconds if he never comes, or when guest mode or a lockdown starts before he does (a photo is refused outright in either, a lockdown with a 423 as `TALK_PHOTO` does, record 0297); Jarvis asks Claude once (`claude-opus-5-5`, no tools, at most 900 tokens back, 55 seconds, one more try only for 429, 5xx or an unreachable API) and posts the checked findings; the phone reads them once and can show the parts on the bench. Jarvis has no switch for it: he asks the hub's features list each minute and only asks for photos while it says the check is on, and not at all while he is in his own guest mode (which can run ahead of the hub's) or knows the hub is locked down; a photo he took just before either is posted back as `guest` or `locked` and never sent to Claude.

## Confidence and the case against
High that the photo is held as described: tests hold who may send, take and read, the limits, guest mode, and that the desk has let go of the bytes after a take, a timeout or a drop. High that nothing in a photo can make the hub do or say anything: the answer can only pick from ids, places, facts and fixed words, and the phone and the API are tested to agree on every answer.

Not known at all: how well Claude reads the inside of a real PC or a real label. Nothing in this build sent a picture to Claude. A case is dark and deep, cables hide sockets, and DIMM slots are labelled in print a few millimetres high; `cant-see` is first-class and the rules prefer it to a guess, but whether answers are useful is for Phil's first three photos to say. `claude-opus-5-5` is the same constant style as the wiring check's and has never been called here; if it is wrong, every check ends `claude-failed` and costs nothing.

The case against:
- **Everything record 0271 says against the circuit check holds here too:** "the phone's login" is anyone's who holds `API_TOKEN` and logs in; a photo of the room goes to Anthropic, cleaned of its metadata but not of what it shows; the camera app and Anthropic's retention are outside the hub; each photo costs money; a wrong answer looks as tidy as a right one; the 2 MB body is read before the caller check (only for a caller already let in by a token or login).
- **A photo of the inside of a PC shows more of the room** than a breadboard filling the frame: the case is usually on a desk, with whatever is behind it. The sheet says to fill the frame with the inside of the case, side panel off.
- **A label can carry a serial number and a barcode.** They go to Anthropic in the picture; they are never read back, kept or shown, because the answer has no values.
- **Guest mode can't call back a photo already on its way.** Once Jarvis has sent it to Claude (up to two tries of 55 seconds), guest mode or a lockdown starting changes nothing for that one; the answer still comes back to the phone as ids and fixed words.
- **Two photo checks, two daily counts:** at most 40 photos a day between them. Each is in the spend watcher's count; neither stops anything.
- **The answer is only as fresh as the save.** The photo is compared with the saved build at the `rev` the phone names; if the build has changed since, the photo is refused before it's held.

## Consequences
- The API still has no Claude key. Jarvis has to be running, with his own token, for a photo to be answered.
- Jarvis's process holds the photo as base64 for the length of one request and writes no file; his log line (`pc-photo-check`) has the id, the kind, counts, tokens and the cost estimate, never what was found.
- The phone shows nothing Claude wrote. A value read from a label, keeping photos, more than one at once, or any other caller would each need a new record.
- The 20-a-day limit, the timings and the model are constants, not settings.
