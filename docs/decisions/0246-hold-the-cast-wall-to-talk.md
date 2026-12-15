# 0246. Hold the cast wall to talk

- Date: 2026-12-14
- Status: proposed

## Context
Phil cast the wall from his phone to a TV with Android's screen cast (`WALL_CAST`, `wall.html?cast=1`). While it was casting he couldn't talk to Jarvis from the phone: the talk button is on the hub app's page, and the cast mirrors whatever the phone shows, so leaving the wall to press it takes the wall off the TV. A recording sent to `POST /talk` stands for what Phil said, so a new place it can be sent from gets a record.

## Options considered
What starts a recording:
- **A talk button on the cast page**: not chosen. The cast mirrors the phone, so the button, and any sheet with it, would be on the TV all evening.
- **A hold anywhere on the page**: chosen. Nothing new is drawn. A finger down for 600 ms that hasn't moved 48 pixels starts the microphone (350 ms at first; raised after a security review, to make an accidental hold less likely); letting go sends; sliding away, a second finger, leaving full screen, or the page losing focus drops it unsent. A tap or a swipe never starts the microphone. It's cut just short of the 30 seconds the talk desk takes.

How the page is allowed to send it:
- **Let the wall's token post recordings**: not chosen. That token is on every paired screen, including a TV in a room guests sit in, and it must stay read-only.
- **The phone's own login, already in the same browser**: chosen. A phone logged in to the hub opens the wall with its login, and `POST /talk` already takes a recording only from the login or the hub's token. Nothing about the route changes. A screen with only the wall's cookie is never offered the hold.

How the page knows it may offer it:
- **Ask a talk route and see if it's refused**: not chosen. A screen with only the wall's cookie would add a refused request to the security page's count every time it loaded.
- **`castTalk: true` in `GET /wall`, added for that caller only**: chosen. The hub adds it to the picture it sends when the switch is on and the caller is the login or the hub's token, never for the wall's token, so the picture a paired screen gets is unchanged.

What shows:
- **A status line or sheet like the phone's**: not chosen, for the same reason as the button.
- **Jarvis's own states and captions**: chosen. The page draws the answer over what the hub told it about Jarvis: listening while recording, thinking while he works, You said with what he heard, then his answer as his caption, a sentence at a time as each piece of his voice plays. What goes wrong is said the same way, in the phone page's words. The words are shown only on that page, from the talk desk's reply to the login that asked; they don't go into the wall's picture or `GET /wall/jarvis`, so no other screen shows them.

Where his answer plays:
- **Through the wall's voice clips (`WALL_VOICE`)**: not chosen. A question from the phone is answered to the phone: Jarvis doesn't say it in the room (record 0078), and its voice comes back as pieces from the talk desk (record 0091).
- **The page plays the talk desk's pieces itself**: chosen, as the hub app does. It's the phone's own sound, so it reaches the TV only if the phone's cast carries sound.

Claude's picks, each easy to change: a switch of its own, `WALL_CAST_TALK`, rather than making it part of `WALL_CAST` (so casting stays as it is until he wants this); off only from the phone, like `TALK` and `WALL_CAST`; the Start tap asks for the microphone, since the browser wants a tap for that; the least hold of 600 ms and the 48 pixels.

## Decision
With `WALL_CAST_TALK=on` (needs `WALL_CAST=on` and `TALK=on`), the `wall.html?cast=1` page, opened with the phone's login and in full screen, takes a hold anywhere as hold-to-talk: it records as the hub app's talk button does, sends it to `POST /talk` with the phone's login, and shows what Jarvis heard and answered as his own states and captions, playing his voice on the phone. The wall's token gains nothing, and a wall opened any other way, or on a screen with no login, is exactly as before.

## Confidence and the case against
High that no screen gains a way to send Phil's voice that doesn't already hold his login: the route is unchanged and tested with the wall's cookie. Medium on the feel of it: the hold was tried only in headless Chrome with a made-up microphone, not on his phone. The case against: a phone lying face up with the cast wall open can be held by anyone who picks it up, and what they say is taken as Phil's, as it would be with the hub app open; and a still touch anywhere on the screen can happen by accident in a pocket or a hand: 600 ms starts the microphone and 400 ms more makes it a recording, so a touch of about a second sends whatever it recorded, up to 30 seconds of the room's sound, to Jarvis as Phil (and from him to Whisper on the server, nowhere else). Nothing new is drawn to warn of it, since it would be on the TV; Jarvis's Listening pose is the only sign. The setting should stay off until Phil has tried it on his phone and seen how easily that happens. Other ways to make it rarer, not built: sending only when the finger lifts within the first few seconds, or a longer hold still. His answer to a phone question is also shown on the TV, where a question typed into the hub app is not.

## Consequences
Phil can ask Jarvis something without leaving the wall while it's cast. A yes or no Jarvis needs can't be answered from the cast wall (there are no buttons): the question is shown with where to answer it, and he goes on as if it wasn't answered. A TV that opens the wall itself has no phone login, so it isn't offered this; talking to such a screen would need its own decision. Turning it off is `WALL_CAST_TALK=off`.
