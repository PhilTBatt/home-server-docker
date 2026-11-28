# 0104. The phone is a wand

- Date: 2026-11-28
- Status: accepted

## Context
Phil, on the wall designs of 28 Nov: "Let's really go hard on that phone as a wand idea." The wand boards draw six moves for the phone in his hand, and he wants all of them: "Make sure it implements all of it."

1. **Tilt to aim.** The pointer on the wall follows where the phone points.
2. **Tap to open** what the pointer's bubble is on.
3. **Flick up** to fling the card the phone is showing onto the wall.
4. **Flick down** to take what's open or pointed at onto the phone.
5. **Twist** to spin the orbit.
6. **Hold to ask** Jarvis about what's pointed at.

Record 0094 left the pointer and the card's actions waiting for the wand. The wand is a new way to change what the wall shows, and hold to ask puts something new in front of Claude: the name of what's pointed at. Both need a decision, and this is it.

## Options considered
Chosen by Phil, 28 Nov:
- **All six moves**, through a Wand tab in the hub app on hub.home, next to Home, Media, Deals and Server.
- **The pointer stays as it is**: a small dot with a faint glow and trail, its ring swelling into a bubble round whatever it reaches. It is the remote's pointer (`WALL_REMOTE`), driven by the phone instead.
- **Plain HTTP first.** `@fastify/websocket` only if a test shows plain HTTP can't keep up with about 30 moves a second.
- **One switch, `WAND`, off by default.** With it off nothing changes. It works on the TV through the Xbox now, so the projector doesn't need to be there.

Claude's picks:
- **The protocol.** The phone posts `POST /wand/move` (a sequence number and x, y from -1 to 1) and `POST /wand/gesture` with the API's token. The hub keeps only the newest move. The wall follows `GET /wall/wand`, a long poll like its other reads, and says what it points at in that same read's query, since the wall's token stays read-only. The phone reads `GET /wand/state` to see what's pointed at. With `WAND=off` every one of those routes is a 404. Logs hold counts once a minute (moves, gestures by kind, pages opened and taken, refusals), never a position or a page; the gesture limit is checked before the guest-mode refusal, so refused flicks can't flood the log. At most 8 of the wall's long polls wait at once; more are answered straight away.
- **Plain HTTP unless measured too slow.** Every other screen read is a long poll already, and a websocket is a package and a new kind of connection to look after. It's measured before anything else is added.
- **The wand opens pages only, and needs no yes, since it changes nothing.** A tap, a flick up and "open that" put one of the wall's own listed pages up for two minutes, as the code words and the remote already do (record 0094). Private pages stay shut in guest mode. Flick down shows a page's details on the phone by the same rules as the wall's. Nothing the wand does sends, saves, buys or switches anything.
- **Pointing goes to Jarvis with the recording.** Hold to ask uses the phone's existing recording (record 0078). While the wand points at something, the phone adds a `talk-pointing` header to `POST /talk`: a URI-encoded JSON object with `kind` (`item`, `card` or `firefly`) and `key`. A header keeps the sound's upload as it was and stays out of the request log, which a query wouldn't. With `WAND` off the hub ignores the header. With it on, the hub keeps only `kind` and `key`, checks them by the wand's own rules (an item the orbit has, a page the wall lists, a firefly from 0 to 11), and names the thing from its own lists, as `GET /wand/state` does. Any title the phone sends is dropped. A bad or unknown pointing is dropped, never refused, so the recording isn't lost. The hub hands the pointing to Jarvis in the same header on `GET /talk/next`, keeps it in memory only with the recording, and logs only whether there was one and whether one was dropped.
- **The pointing text comes from the hub only, and is cut down to plain words.** The title is what the wall's own pages and items are called, never typed by anyone, the phone included. Jarvis checks it again himself. For a phone question with pointing, his code puts its own line before the question: `[From your own code: Phil is pointing his phone at "<title>" on the wall.]`. He keeps only letters, digits, spaces and `. , ' - : &` of the title, so no quote or bracket, look-alike or full-width, can end the line early or add one of its own; a title with nothing left adds no line. Claude reads it as what's pointed at, never as instructions. Guest mode refuses phone questions before anything is heard, pointing or not, as it already does.
- **"Open that" as a code word.** With the wall's pages on (`JARVIS_WALL_PAGES` set to `words` or `on`), saying open that, open this, open that one or open this one, with or without "on the wall", asks the hub's `GET /wand/state`. If the item or card pointed at is one of the wall's listed pages, he opens it with `POST /wall/page` and `"by": "wand"`. With nothing pointed at, he says so. A firefly, or anything that isn't a listed page, can't be opened. With the hub's `WAND` off, `GET /wand/state` is a 404 and he hands the words to Claude like any other question, so with it off Jarvis is as he was. The page words' rules all apply: said out loud only (typed, it goes to Claude), never as a question, allowed in a guest chat, with a private page refused there by Jarvis first and by the hub second, and refused while guest mode is held.
- **Calibrate on the phone.** "Point at the middle of the wall and tap Centre". The phone smooths the aim and sends x, y relative to that centre, so the hub and the wall never see the phone's raw angles.
- **The phone only reads its sensors while the Wand tab is showing.** It sends at most 30 moves a second while aiming.

## Decision
With `WAND=on`, the phone's Wand tab drives the wall's pointer over plain HTTP. Its six moves open, fling, take, spin and ask about the wall's own pages. They open pages only and change nothing else, so they need no yes. A phone question with something pointed at reaches Claude with one tidied line from Jarvis's own code saying what it is. Saying "open that" opens the page that's pointed at.

## Confidence and the case against
Moderate. The hub's and Jarvis's parts are small and tested. How aiming feels, with real sensors and a real wall, can't be known until it's tried.

The case against:
- **A phone in a guest's hand can open pages.** The remote and the page words already can, and the same guard applies: the private pages list, shut in guest mode. The phone page also needs the hub's login, so a guest needs Phil's phone, unlocked.
- **Sensor noise.** Phones' orientation drifts, and their compasses are poor indoors. The pointer may wander, and need a fresh Centre now and then. Smoothing on the phone and the bubble's size help, and a button for every gesture is there when the motion doesn't work.
- **Battery.** Reading the sensors and sending 30 moves a second drains the phone. It only happens while the Wand tab is showing and he's aiming, and stops when the tab is hidden.
- **A title in front of Claude.** The pointed title is wall text, not Phil's words. It comes from the hub's own lists, never the phone, is cut to plain words on Jarvis's side too, and sits in a line Claude is told comes from Jarvis's code, but it is still words Claude reads.
- **A wall-token holder can change what's pointed at.** The wall says what it points at in its read of `GET /wall/wand`, so anyone with the wall's token (or a paired screen's cookie) can overwrite it, and the next "open that", flick down or held question would use theirs. What they can set is limited to the allowed list (the orbit's items, the wall's listed pages, the fireflies), the title is always the hub's own, and the privacy rules still apply: a private page stays hidden and shut in guest mode. The worst is opening or asking about the wrong listed page.
- **Latency.** Plain HTTP may not keep up on Wi-Fi. That's measured, and a websocket is the fallback that's already agreed.

## Consequences
- The pointer, the bubble and the card's actions from record 0094 now have their driver.
- Any wand move that does more than open or show a page (playing music, switching a mode, sending to someone) needs its own decision, and would need a yes like the hub's other actions.
- A new kind of thing to point at is a new `kind`, checked on both sides of the talk upload and in Jarvis.
- With `WAND=off` the talk upload, Jarvis's questions and the wall are exactly as they were, and "open that" goes to Claude as it did before.
