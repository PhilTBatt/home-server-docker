# 0361. The trackpad moves the highlight, not the pages

- Date: 2026-12-25
- Status: accepted

## Context
Record 0233 made each swipe on the phone's trackpad a move between pages: up went to the page's folder, down closed the page. Phil, 25 Dec: "some pages you could click stuff on, and up and down worked but others it didn't do you go up a folder and lose your page." He asked for the TV's remote and the trackpad to work the same way as the controller, with the same highlight and the same Back, and for a quick second swipe not to be ignored.

## Options considered
- Keep page moves and add a second mode for the highlight: two meanings for one swipe is the thing he complained about. Not chosen.
- Send where the finger is, like a mouse: the wand and Touch the wall already do that, and a highlight is what the controller and the remote have. Not chosen.
- A swipe is one press of a direction, a tap is choose, the same words the controller sends, to one route, and the screen moves its own highlight: chosen.
- For a long list, repeat by time while the finger's held still, like a stick: easy to overshoot with nothing to feel. Repeat by distance: chosen, because stopping the finger stops the list.

## Decision
The phone posts `{ do }` to `POST /controls/press`. Phil asked for the same highlight, the same Back and no lost swipes. The rest are Claude's picks: 32 px for the first move and 64 px for each one after, at most one each 0.15 seconds; a flick is one move; two fingers left or right change the page; Back held is Home; at most four presses wait, for a second and a half; and a choose behind a move that didn't get through isn't sent. `POST /wall/page/move` and its phrases stay as 0233 has them, for Jarvis's words and the gadgets.

## Confidence and the case against
High that a swipe should be a direction. Fairly sure of the sizes, which were tried with made-up touches in a desktop Chrome and not on his phone. The strongest case against is that what was one swipe is now two: going up a level or closing a page is Back, a button, and the next page takes two fingers, which nothing shows but the words on the pad.

## Consequences
- Easier: one way of working the wall to learn, whichever thing is in his hand, and a new thing the highlight can do needs nothing on the phone.
- Harder: the trackpad needs a screen with the wall open that knows about the highlight. With none, the hub says so and nothing moves.
- Ruled out: the phone's trackpad moving pages by itself, without the hub's press route.
