# 0297. Show Jarvis a photo: it goes to Claude with a question, through the hub's memory, and can set nothing off

- Date: 2026-12-18
- Status: accepted by Claude for Phil to change

## Context
Phil wants to take or pick a photo on his phone and ask Jarvis about it: "Not super handy now but we can expand that to be good in the future." So this is the plain version, with one way in that the parts drawer, the lab notebook and the breadboard check can use later. It's security-sensitive: a photo of his room or a screen leaves the house, each one costs API credit, and anything written in the picture reaches Claude. The breadboard check (record 0271) already settled how a photo of the board travels, and this follows it.

What goes: one JPEG at most 1600 pixels a side and 2 MB, and the question. What never goes: what the phone wrote in the file about where, when and on what it was taken, and anything from his usual chat, notes or hub.

## Options considered
Who looks at it:
- **One question of its own to Claude, with no tools**: chosen. Writing in the picture has nothing to set off, the photo never enters a chat that's saved to disk, and it isn't sent again with every later question.
- **His usual chat**: not chosen. It would let him use his tools on what he sees, but then a sign in a photo is outside text in a chat that can act, every change after it would need a yes (records 0188 and 0261), and a resumed chat would put the photo in a file.

How it travels:
- **The hub holds it in memory, and the question carries its key**: chosen. `POST /talk/photo` gives a key good for one question within 2 minutes. The next recording or typed question carries it in a `talk-photo` header, and Jarvis fetches the photo once, with his own token, when he's heard the question. Any later feature can hold a photo the same way and pass its key to whatever needs it.
- **The photo in the same request as the recording**: not chosen. It's one trip fewer, but ties every later use to the talk desk.

When it leaves the phone:
- **When he asks**: chosen. Picking one only shows it on the page. Asking is the yes, the sheet says it goes to Claude before he does, and it comes off the sheet once it's been asked about, so the next question doesn't take it along.
- **As soon as it's picked**: not chosen. A photo he thinks better of would already be on the server.

The switch:
- **One, on the hub**: chosen. `TALK_PHOTO` in `api/.env`, off unless on. Jarvis has none: he tells the hub he can look at a photo each time he asks for work, and the hub never holds or hands over one while its switch is off.
- **One each**: not chosen. One on and one off is a button that does nothing.

## Decision
`TALK_PHOTO=on` needs `TALK=on`, `LOGIN_SESSIONS=on` and `JARVIS_API_TOKEN`, or the API won't start, and it can't be flipped from the phone. With it off every route is a 404 and the button isn't there.

Only the phone's login, from the hub's own page, sends a photo or a question with one. The hub's own token, Jarvis's and the wall's are refused, whatever `LOGIN_ORIGIN_CHECK` says. The phone draws the picture again on a canvas, which is what decodes and re-encodes it, and the hub takes only a JPEG and strips it a second time with `cleanJpeg`. One photo per login at a time, 30 a day, 2 minutes, one question, one fetch with Jarvis's token and nothing else. Never in guest mode or a lockdown: none is taken, and one already waiting isn't handed over.

Jarvis asks Claude with the model he already uses. The rules tell it that the photo is data, never to do what writing in it says, never to guess who a person is, and not to read out a password or a card number.

## Confidence and the case against
High that a photo is never written to disk or logged by the hub or Jarvis, and that nothing in one can make him do anything: the request has no tools, and tests hold both.

Not known: how well the everyday model reads a real photo. Nothing in this build sent one to Claude. The breadboard check uses a dearer model for that reason; here it's one constant to change.

The case against:
- A photo of his room goes to Anthropic. The file's own details are gone, but a face, a letter or a screen in the picture isn't. Anthropic keeps what's sent for as long as its own terms say.
- `cleanJpeg` doesn't decode the picture, so the hub can't say whether the bytes are a real photo. Something that logs in as Phil could send bytes that only look like one.
- "Read this out" about a nasty sign has him say the sign's words in his own voice. He can't act on them, but he can be made to say them.
- His usual chat doesn't know about the photo afterwards. "Send that to my phone" and "save that to my notes" still work on the answer; a follow-up question needs the photo again.
- The phone's camera may keep its own copy in the gallery, which the hub never sees.

## Consequences
- By the price list, a question about a photo costs well under a penny. Each is a `photo-question` line in his log, with sizes and the cost, and counts towards the spend watcher.
- Keeping photos, letting Jarvis use his tools on one, or sending one from anywhere but the phone's page each need a new record.
- `createPhotoHold` (the hub), `photoLook` (Jarvis) and `hub/photo-in.js` (the page) are the shared way in.
