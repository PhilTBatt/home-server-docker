# 0117. Jarvis speaks through the projector

- Date: 2026-11-29
- Status: accepted

## Context
Phil wants the wall page to play Jarvis's voice through the projector's speaker, as the phone already plays it (record 0078, record 0091). Until now his voice in the room came only from the server's sound card. Playing it somewhere new, and letting the wall's read-only token fetch recordings of his answers, is a new place he speaks and a new thing that token reads, so it gets a record.

## Options considered
Where the sound comes from:
- **A new path from Kokoro to the wall**: not chosen. The phone already gets his voice as 16-bit mono WAV pieces, a sentence at a time (`wavOf` in `jarvis/src/phone.ts`), and the same pieces work for the wall.
- **The same WAV, sent from his speaker**: chosen. A wrapper round his speaker (`jarvis/src/wall-voice.ts`) catches each sound he would play, makes it a WAV and posts it to the hub, so answers, fixed lines, the chime, the filler and the morning sound all follow the setting with no change to how they're made.

How the hub holds it:
- **A queue of every sentence**: not chosen. A wall that falls behind would speak late; a wall that reloads would replay old speech.
- **Only the newest clip, for 20 seconds**: chosen, as the contract asked. Jarvis waits each sentence's own length (and half a second) before the next, so sentences arrive about as the last one ends, and the page keeps at most one waiting.

How the page knows:
- **The picture every 20 seconds**: not chosen; far too late for speech.
- **A long poll, like `GET /wall/jarvis` and the wand**: chosen. `GET /wall/voice/next` wakes the moment a clip comes.

Guest mode:
- **The wall plays him in guest mode too**: not chosen. The contract says he speaks on the server in guest mode, as today. The hub refuses clips while its mode is guest (409), Jarvis plays them on the server, and a guest chat started with `/guest` (the hub may not know) counts on Jarvis's side too.

When the hub won't take a clip:
- **Stay silent**: not chosen. A switched-off or unreachable hub would make him mute without a word.
- **Say it on the server instead, and print why once**: chosen. The hub also refuses a clip (409, "no wall is listening") unless a wall is waiting on `GET /wall/voice/next` or asked it in the last 25 seconds, so with the projector or its page off he isn't silent. A clip it takes it holds the post for up to 2 seconds until the wall fetches that clip with `GET /wall/voice/clip`; if none does (the page hung, or the WebView won't play sound), it answers 409 the same way and gives the clip back, so he says it on the server and the wall can't play it late as well. The case against: each sentence on the wall waits for the wall's fetch before the post answers, a few tens of milliseconds on the house network.

The morning:
- **The wake-up on the wall too**: not chosen. The morning turns the server's sound card up a step each time he speaks; on the wall that ramp would turn up a speaker nobody hears. The wake-up sound and what he says while the morning holds his volume always play on the server.

Stopping him:
- **Let the wall finish the sentence**: not chosen. `POST /wall/voice/stop` (his token only) moves the seq on with no clip, and the wall pauses its `<audio>` at once.

Claude's picks, each easy to change: the hub switch `WALL_VOICE` on top of `JARVIS_SPEAKS_ON` (so the hub side is off by default and the wall doesn't poll while it's off); 20 seconds kept; at most 40 seconds a clip, 2 MiB; half a second of lag; one static `<audio>` tag, since Fully Kiosk's Autoplay Audio works only with one; the sentence he says when he starts stays on the server as his sound check.

## Decision
With `JARVIS_SPEAKS_ON=wall` or `both` and `WALL_VOICE=on`, Jarvis posts each sentence of his voice to `POST /wall/voice` with his token; the hub keeps the newest one for 20 seconds; the wall's token can read `GET /wall/voice/next` and `GET /wall/voice/clip` (never post), and the page plays it with an `<audio>` tag. In `wall` the server's speaker stays quiet; in `both` it plays as well; in guest mode only the server plays.

## Confidence and the case against
High that nothing new is said or logged: the log has numbers only, and nothing is written to disk. Medium on timing: the wall starts each sentence a little after he posts it (the long poll, a fetch and the WebView's decoding), so with `both` the two speakers are slightly apart, and the last half second of a sentence on the wall can fall after the wake word's hold. The case against: the wall's token now reads recordings of what he says, so anyone holding that token on the home network hears his newest sentence for up to 20 seconds. For questions said out loud the wall's token already reads his words (`said`), so there it adds sound to what it could already read. His answers to typed questions and to ones asked from the phone are different: the wall never shows their words, but when he speaks them they go to the wall like any other sentence, so the wall's token now hears what it couldn't read before. Anything typed that he shouldn't say in the room is better asked with his voice off or `JARVIS_SPEAKS_ON=server`.

## Consequences
Phil can move Jarvis's voice to the projector without new hardware or containers. Ears hears the wall's speaker as it hears the server's, so the wake word's echo check is the same in the room. An old WebView that refuses autoplay plays nothing until Fully's Autoplay Audio is on; the page counts refusals but shows nothing. Turning it off is `JARVIS_SPEAKS_ON=server` or `WALL_VOICE=off`, and either brings back today's behaviour.
