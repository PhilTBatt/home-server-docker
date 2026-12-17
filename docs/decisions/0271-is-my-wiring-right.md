# 0271. Is my wiring right? A photo of the board goes to Claude, through Jarvis, and the hub doesn't keep it

- Date: 2026-12-16
- Status: proposed

## Context
The circuit studio shows a breadboard on the phone; the real one is on the desk. Phil wants to photograph the real board and be told where it differs from the open circuit, with the differences marked on the studio's board. That needs a model that can read a picture, so a photo taken in his room leaves the house, and each one costs money on Jarvis's API key. Both are new, so it gets a record and a switch of its own, off unless set.

What goes: one JPEG, shrunk on the phone to 1600 pixels on its long side, and the open circuit's board size, parts and wires (ids, kinds, values, colours, holes). What never goes: the circuit's name, the Pico's code, and anything the phone wrote into the file about where and on what it was taken.

## Options considered
Who asks Claude:
- **The API asks, with a key of its own:** not chosen. The API has no Claude key today. One more copy of the key, in the container that Caddy puts in front of the phone and the wall, is a bigger loss if the API is ever broken into than anything this feature is worth.
- **Jarvis asks, with the key he already has:** chosen. The API holds the photo in memory and hands it to Jarvis once; Jarvis sends it straight to the Messages API (`jarvis/src/wiring-check.ts`), the way his look-ups by API key already do (`look-up-api.ts`), and posts back the findings. No tools are declared in the request, so that Claude can do nothing but answer; it is one request, so one turn; nothing is kept between photos.
- **A second headless Claude Code, as pages and look-ups by plan use:** not chosen. It can carry a picture (the Agent SDK's `SDKUserMessage` takes the Messages API's image block), but it starts a program with a home folder and a tool list to lock down for a job that needs neither, and the brief says API credit.
- **No AI: compare on the phone:** not chosen. Finding which hole a leg is in from a hand-held photo is the hard part, and nothing in the browser does it.
- **A vision model on the server:** not chosen. The server has 8 GB and no spare container; a model small enough to fit reads hole positions worse than this needs.

Who may send a photo:
- **Only the phone's login, from the hub's own page, one tap per photo:** chosen. `POST /circuits/photo-check` is refused for the hub's token, Jarvis's, the wall's and any request whose `Origin` isn't the hub's own page, whatever `LOGIN_ORIGIN_CHECK` is set to (the check `POST /opens` uses, record 0253). The switch is refused at start unless `LOGIN_SESSIONS` is on: with sessions off, a `hub_token` cookie holding `API_TOKEN` counts as the phone's login, and anything holding that token outside a browser can set the cookie and the `Origin` header itself. With sessions on, only something that logged in has a login. So Jarvis's own token, the wall's, a tool call with the hub's Bearer token, a page Claude wrote and another site can't send one. Claude Code and the MCP server don't, and would have to log in as Phil to: see the case against. The sheet draws the photo and sends nothing until "Send this photo" is tapped; that tap is the yes, and there is no setting that remembers it.
- **Jarvis by voice ("check my wiring"):** not chosen. He has no camera, and a spoken yes would stand for a photo Phil hasn't seen.

What the answer may be:
- **Data in one fixed shape:** chosen. `{ sure, board, findings }`, each finding one of eight kinds, with a part or wire id that is in the circuit the photo was sent with, a hole that is on that board, or a row, and how sure. Jarvis checks it, the API checks it again and the phone checks it a third time; one unknown key, id or hole and the whole answer is dropped as `bad-answer`. Every word Phil reads is written by the phone from fixed templates.
- **Claude's own sentences:** not chosen. Writing in the photo (a note on the desk, a screen behind the board) could then put words in front of Phil.

## Decision
`CIRCUITS_PHOTO_CHECK` in `api/.env`, `off` unless `on`, refused at start unless `LOGIN_SESSIONS=on` and `JARVIS_API_TOKEN` is set, a desk setting (never flipped from the phone). With it on: the phone's tap sends the photo; the API cleans it with `cleanJpeg`, holds it in memory, one at a time and at most 20 a day; Jarvis, with his own token only, takes it once and the API's copy is dropped at that moment, or after 90 seconds if he never comes; Jarvis asks Claude once (`claude-opus-5-5`, no tools, at most 900 tokens back, 55 seconds, one more try only if the API was busy or unreachable) and posts the checked findings; the phone reads them once and marks the board. Jarvis has no switch for it: he asks the hub's features list each minute and only asks for photos while it says the check is on.

## Confidence and the case against
High that the photo is held as described: it is never written to disk by the API or Jarvis, never logged, and never in an error; tests hold who may send, take and read, the one-at-a-time and daily limits, and that the desk has let go of the bytes after a take or a timeout. High that nothing in a photo can make the hub do or say anything: the answer can only pick from ids, holes and fixed words.

Not known: whether `claude-opus-5-5` is the right model id. This build has never called it; if it is wrong, every check ends `claude-failed` and costs nothing.

Not known at all: how well Claude reads a real board. Nothing in this build sent a picture to Claude. What was tested is drawn boards with deliberate mistakes going from the phone through the API to a stand-in for Jarvis that gave canned answers, and the checks against good, sloppy and hostile answers. Whether it can count columns on a real photo, tell a 470 from a 4.7 k by its bands, or see which LED leg is longer is for Phil's first three photos to say. The model was chosen for that, not measured: the helper's usual Haiku costs about a thirtieth as much and may do; it is one constant, `wiringModel`.

The case against:
- **"The phone's login" is anyone's who holds `API_TOKEN`.** `POST /auth/login` with the hub's master token makes a session, and a program outside a browser sets its own `Origin`, so it then sends a photo as Phil would (the second review did, and got a 202). The login rule stops Jarvis's own token, the wall's and casual tool calls with the hub's Bearer token. It does not stop a program or person holding `API_TOKEN` that chooses to log in, and that includes Claude Code's MCP server if it were made to. The same goes for a circuit's name and code, which are written only through a login: by Phil, or by something holding his master token. This is the hub's single master token, not something this feature can mend; a secret for the phone alone would be a record of its own.
- **A photo of his room goes to Anthropic.** `cleanJpeg` removes what the file says (location, the phone's make, the time, thumbnails, comments) and nothing of what the picture shows: a face, post, a screen, the view from a window. The phone already redraws the photo on a canvas, which drops those details too, so `cleanJpeg` is the second line; it does not decode the picture, so it can't say whether the bytes are a real photo, and it drops colour profiles, which can shift a resistor band's colour slightly. The sheet says to fill the frame with the board. Anthropic's handling of API inputs is its own policy, not something the hub controls.
- **The hub can't promise the photo isn't kept anywhere.** The page asks for it with the phone's own camera, which writes its own file and on some phones keeps it in the gallery; the hub never sees that copy. Anthropic keeps API inputs for as long as its API terms and retention policy say, which the hub neither sets nor sees. The sheet says both.
- **It costs money each time.** By estimate, not measurement: a 1600 by 1200 JPEG is about 2,500 tokens (width times height over 750), the rules about 700, the circuit 100 to 3,000, the answer up to 900. At the price list's Opus rates that is about 2 US cents for a small circuit and about 5 at most; 20 a day is at most about a dollar. Each is written to `answers.jsonl` as a `wiring-check` line (id, counts, tokens, cost) and counted by the spend watcher, which warns and never stops anything. The daily count lives in memory, so restarting the API starts it again.
- **A wrong answer looks as tidy as a right one.** Every line says how sure it is, "I can't see row j" is a first-class answer and the rules prefer it to a guess, and the sheet says to check each one against the board before moving anything. It never says the circuit is safe.
- **The 2 MB body is read before the caller check.** Only a caller already let in by its token (the hub's or Jarvis's) can make the API read one before its 403; a request with no token is stopped before any body.
- **`cleanJpeg` copies the segments it keeps without looking inside them** (the frame header, quantisation and Huffman tables, restart interval and a 16-byte JFIF header), and never decodes the scan.
- **The answer is only as fresh as the save.** The photo is compared with the saved circuit at the `rev` the phone names; if the circuit has changed since, the photo is refused before it's held.

## Consequences
- The API still has no Claude key. Jarvis has to be running, with his own token, for a photo to be answered; if he isn't, the photo is dropped after 90 seconds and the phone says so.
- Jarvis's process holds the photo as base64 for the length of one request, and writes no file.
- The phone shows nothing Claude wrote. Adding a free-text note to a finding, keeping photos, sending more than one at once, or letting any other caller send one would each need a new record.
- The 20-a-day limit, the 90 seconds and the model are constants, not settings.
