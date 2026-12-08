# 0233. The trackpad: swipes are moves, and every move is a phrase

- Date: 2026-12-08
- Status: proposed

## Context
Phil's idea (8 Dec): a box on the phone that reads finger swipes and does things on the wall, left and right for the next and previous page, up to go from a detailed page to a more general one. He wanted the swipes "based off code words or rather phrases Jarvis knows", so there aren't two separate lists of what can be done. Asked how, he chose: each swipe is tied to an entry in the phrase list and the hub does it directly and silently, missing phrases are added so they can be said too, swipe down closes the page, and a tap does nothing.

No new caller gains reach here: the phone's login and Jarvis's token could already open and close any page. It gets a record because several choices have consequences that would otherwise be invisible later.

## Options considered
- Send the swipe to Jarvis as if it had been said: not chosen (Phil's pick was the direct way). It needs Jarvis running, and he might speak.
- Extend "Touch the wall" (`POST /wand/gesture`): not chosen. That is a second list of gestures with no tie to the phrases, and it needs the wand on.
- Look the swipe up in the hub's copy of the phrase list: not possible. That copy is only in memory, empty until Jarvis posts it and stale after 15 minutes, so it can't drive an action when Jarvis isn't running.
- One route on the hub taking one of four moves, each move naming the phrase id it is tied to in the hub's code, with tests on both sides that fail if the two lists drift: chosen.

## Decision
- `WALL_TRACKPAD` (hub, off unless set, needs `WALL`) adds `POST /wall/page/move` and the phone's Trackpad card. `JARVIS_PAGE_MOVES` (Jarvis, off unless set) lets the same moves be said.
- Four moves: `next` (`show-next`), `previous` (`show-back`), `up` (`up-a-level`, the one new phrase), `close` (`back`). A test in Jarvis fails if a move's phrase id isn't in the phrase list; a test on the phone fails if a swipe sends a move the hub doesn't have.
- "Next page" and "previous page" were already phrases: the slideshow's. They are reused, not duplicated. During a slideshow they still step the slideshow. Outside one, with `JARVIS_PAGE_MOVES` on, the ways of saying them that include the word "page" now move to the page beside the open one; before, "next page" went to Claude and "previous page" closed the page. A bare "next", "skip" or "previous" is left exactly as it was, since those can mean a song as easily as a page (a reviewer caught the first build moving the wall on "skip").
- The phone's login, the hub's token and Jarvis's token may call the route. The wall's own token may not. Jarvis is let in because he already opens and closes pages, and shutting him out would mean a second copy of the page order inside him.
- Pages are opened through the same code as `POST /wall/page`, so guest mode, switched-off pages and card-only pages are handled once.
- In a guest's chat Jarvis moves nothing.

These were my picks, not discussed with Phil: with folders on, left and right stay inside the open page's folder (and at a folder, step between folders) rather than walking every page; they wrap round at the ends; up at the top answers "that's the top" rather than doing nothing silently; the swipe's sizes (48 px, 0.9 s, 1.5 to 1); and no lockdown check on the route, matching `POST /wall/page`, which has none.

## Confidence and the case against
Fairly sure of the shape; least sure of the page order. The case against:
1. Staying inside a folder means a swipe can never reach most pages. If Phil thinks of left and right as "the next page of everything", it will feel stuck. The other order is one line away (`sideTarget` with folders treated as off).
2. Reusing the slideshow's two phrases changes what "previous page" does outside a slideshow once `JARVIS_PAGE_MOVES` is on. Someone used to it closing the page would be surprised.
3. A page closes itself after two minutes; a swipe after that starts from the first page, not from where he was.
6. Swipe down and its phrase "back" differ during a slideshow: the swipe closes the page and ends the show, the word steps back a page. Phil asked for down to close the page, so the swipe keeps that meaning everywhere.
7. "Up" from a page Jarvis made and Phil kept goes to the Jarvis folder, even when the map of maps files that page under another folder: the route doesn't know where kept pages are filed.
4. The swipe was tested with made-up touches in a desktop browser, not on a phone. On an iPhone a sideways swipe from the very edge of the screen is the browser's own back; the pad is kept off the edge, but that isn't proven on a device.
5. The route has no rate limit of its own; the card sends one move at a time with a 0.3 second gap, which is the only brake.

## Consequences
- A new move needs a phrase first, or two tests fail.
- A new wall page needs a folder, or a test fails: "up" has to have somewhere to go.
- A tap is left free for later (opening what's selected is the obvious use), and so is a way down a level. Either needs a phrase too.
- Letting a swipe do anything beyond moving pages (flip a switch, run a routine) is not covered here.
