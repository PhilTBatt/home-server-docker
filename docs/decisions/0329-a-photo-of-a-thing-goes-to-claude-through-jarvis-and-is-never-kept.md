# 0329. A photo of a thing goes to Claude through Jarvis to be modelled, with a yes for each photo, and is never kept

- Date: 2026-12-24
- Status: proposed

## Context
The Design studio can build a working model of a named thing (record 0328). Phil also wants to photograph a thing on his desk and have Claude work out what it is and model how it probably works inside. A photo taken in his room would leave the house, and each one costs money on Jarvis's key. That is the same risk the circuit studio's photo check took on (record 0271) and the PC studio's after it (0307), so this follows them exactly, with a switch of its own.

## Options considered
- **Mirror record 0271 in the forge module's own files:** chosen. Same callers, same cleaning, same holding, same limits, the same reasons. What's shared is imported (`cleanJpeg`, `fromOwnPage`); the desk is the ideas desk, which already holds one request at a time and counts the day.
- **One switch with `FORGE_IDEAS`:** not chosen. Typing a thing's name and sending a picture of the room are different yeses.
- **Keep the photo with the design, to look at beside the model:** not chosen. Never kept is simpler to promise and to test.
- **Let Jarvis send a photo from a chat:** not chosen. Only a tap on the studio's own page sends one.

What the answer may be: a design in the studio's format through the strict reader, as for a named thing. From a photo the hub sets `sure` to `guess` itself, whatever came back: a camera can't see inside.

## Decision
`FORGE_PHOTO` in `api/.env`, `off` unless `on`, refused at start unless `FORGE_IDEAS=on` (which needs `LOGIN_SESSIONS=on` and `JARVIS_API_TOKEN`), a desk setting. Off, `POST /forge/ideas/photo` is a 404 and the studio shows no camera button. On: the phone shrinks the photo to 1600 pixels on its long side and shows it; **Send this photo** is the yes for that one photo, sent as `photo-yes: this-photo`; the hub takes it only from the phone's login on its own page, cleans it with `cleanJpeg`, holds it in memory, one at a time, counted against `FORGE_IDEAS_A_DAY`; Jarvis takes it once with his own token and the hub's copy is dropped at that moment, or after 90 seconds if nobody takes it; Jarvis sends one Messages request with no tools and drops his copy when it returns. Nothing writes it to disk or to a log. Guest mode and a lockdown refuse it and drop a waiting one unsent.

## Confidence and the case against
High that the photo is held as described: tests hold who may send, that no yes means no photo, that what Jarvis gets is the cleaned bytes, and that the desk holds nothing after a take, a timeout or a drop. High that nothing in a photo can make the hub do anything: the answer is a design or nothing.

Not known: how well Claude models a thing from one picture. No photo was sent in this build.

The case against:
- **Everything record 0271 says against a photo check holds here**: a photo of the room goes to Anthropic, cleaned of its metadata but not of what it shows; the camera app and Anthropic's retention are outside the hub; each photo costs money; "the phone's login" is anyone's who holds the hub's token and logs in; the body is read before the caller check for a caller already let in.
- **A thing on a desk is surrounded by the desk.** The sheet says to fill the frame, and that whatever else is in shot goes too. Claude is told to describe only the object and never copy writing from the picture, but that is an instruction to a model, not a filter.
- **Text of Claude's reaches the screen** (names, what parts do, the note), held to plain characters and short lengths. A label in the photo could be echoed there despite the instruction.
- **The model will look as sure as one from the shelf.** The hub forces "My best guess at the insides" on every one, and More says nothing was checked.
- **Guest mode can't call back a photo Jarvis has already sent.**

## Consequences
- Jarvis has to be running for a photo to be answered; the API still has no Claude key.
- One photo at a time, and no photo is ever shown again after it's sent: the phone wipes its copy on the tap.
- A second photo of the same thing is a second ask and a second yes.
