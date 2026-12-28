---
paths:
  - "api/src/modules/controls/**"
  - "api/src/modules/wall/trail.ts"
  - "api/src/modules/wall/trail.test.ts"
  - "hub/wall-controls*.js"
  - "hub/wall-controls.css"
  - "hub/wall-cast-pad*.js"
  - "hub/pad-sticks.js"
---

# The controls: a controller, the TV's remote and the trackpad work the wall

One highlight on the screen, moved by a pad, a Pico controller, the TV's remote or the phone's trackpad; Back; a menu; record 0360.

## The hub's half
- **The screen owns the highlight.** The hub passes on which way he pressed and never works out where that goes: never add "where the highlight is" to the hub, or the highlight waits for a round trip again. What only changes the screen (highlight, menu, sheet, a look closer) never reaches the hub; what changes the hub is `POST /controls/do`.
- `steps.ts` (`createControls`) is the screens and the presses, in memory. A screen names itself with `screen=` on `GET /wall/jarvis` (a random id each page load), and only then gets `controls` in the answer. Only the wall's token and the phone's login may name one. `lead` is the visible one opened or used last (`hidden=yes` never leads, one that hasn't asked for `screenGoneMs` is gone); only it is handed steps and may claim one. `step=` is the last press it has dealt with: none, or one over the hub's count (the hub has started again), counts as "from now", so a screen never acts on a press made before it asked.
- A step is at most `stepKeptMs` old when it's handed over and is claimed once, by the screen that leads, within `claimMs`. `used` steps (another move worked: the strip says it) have no gadget behind them and can't be claimed.
- `setup.ts` puts it in front of the gadgets' runners: `gadgets.onScreen({ first, after })`. `first` takes the moves in `screenDos` when a screen leads and answers for them; with none (a page left open from before) it returns null and `tv-moves.ts` runs as it always did. **A new move the screen should do by itself goes in `screenDos`, `stepSaid` and `stepDos`, and in the screen's half.** A question Jarvis has up (`PadAsks`) gets `choose` and `back` before any step.
- `routes.ts`: the wall's token reaches exactly `controlsWallRoutes` (in `wallTokenRoutes`, and held by the lockdown test). By itself it may open a page, go back and go Home, `mostAsksAMinute` a minute; `run` and `star` need a press a gadget really made to choose something (`claim`, and its `do` is `choose`), and `run` only what `menuOf` gives at that moment with nothing left out (`allowed`), to the very amount (`quickIn`). Never let it run or star without a claim, and never add a kind of ask without a record. `POST /controls/press`, `GET` and `PUT /controls/order` and both of `/controls/pad` are the phone's login only, the PUT from the hub's own page.
- `run` goes to the move's own runner with `barredFor`, `isNever` and `readRef` in front, and its refusal through `wallWords`, so outside text never reaches the TV. `tv` moves and `talk` can't be asked for.
- `menu.ts` is built each time it's asked for, from what's set up; each section is on its own, so one that throws is left out and the rest stand. Guests get favourites and pages they may see, and the lights. Every `run` in it must be on the one list of moves and suit a press (`menu.test.ts` walks them).
- `order.ts` (`wall-menu.json`): sent whole and exact; read back with a section that came later put on the end, so a new one never costs him his order. A new section: `sectionIds`, `sectionTitles`, `tones` and `itemsOf` here, and `sectionNames` in `hub/gadgets-menu.js`.
- `missed.ts` (`wall-missed.json`): presses that did nothing, by London day, page and reason (`missedWhys`), fourteen days, saved at most every `missedSaveMs`. Never the button, the time or what was up. It's on the privacy list once there's a count (`privacy.ts`). Reading it is how to find a page that has nothing to choose: `GET /controls/missed`.
- `api/src/modules/wall/trail.ts` is Back: the names of the pages he came through, at most `mostTrail`, in memory. `trailDesk` wraps the desk outermost in app.ts. It goes by the desk's own `opens`: a page opened by something it doesn't see (a slideshow, a page for an answer, page review, all on a desk underneath) breaks the trail, and Back then goes Home rather than to a page from some other time. Next, previous and a tab aren't steps (`sideways`); `up` is. `WallDoes.back` passes over a page that's gone, private now or already up. `WallDoes.move("close")` is still all the way back, for voice, the old trackpad move and a page from before.
- Back with a hold of Home (`pressedEarly` in `presses.ts`) is the one press done on the way down although its button has a hold: Back can be followed by Home and nothing's lost. Never widen that to a press that can't be. Which it was is kept with the waiting hold, since the menu it closed changes what the button is by the time he lets go.
- Guest mode: the highlight, Back and the guests' menu work; the order and the stars are left alone. Lockdown: every route is a 423 and no press gets this far.
- Tests against the real app: `controls-app.test.ts` and `menu-app.test.ts` (`gadgetsApp`, `wallNow` for the clock); a screen there is a `GET /wall/jarvis?after=-1&screen=<id>`.

- `pad-here.ts` (record 0363, security-sensitive: a door that runs moves): a controller joined to the phone that casts. `POST /controls/pad` takes one exact shape, the login only, `isNever`, `barredFor` and `readRef` in front of the move's own runner, and nothing older than `mostAgoMs`. `tv` moves and `talk` are the page's own. `createTwice` is one press heard by both the pad service and the phone: the second within `twiceMs` answers ok and does nothing, so call it for anything new either can do.
- A tap on the trackpad (`touchButton`) is never a yes: only a controller's press reaches `PadAsks.answer`.

## The screen's half
- `hub/wall-controls.js` is the sums, with no page in them; `hub/wall-controls-show.js` (`createWallControls`) is the ring, the drawer, the strip and what each press does; `wall.js` only hands it what's on the page (`controlTargets`, `controlPlace`, `controlWords`, `controlTap`, `controlPutBack`). Everything's drawn in `#controls`, over both looks.
- **A page gets the highlight by drawing what can be chosen**: a tab or Tell me more (`data-lk`) or a `spot` in its drawing. Nothing else to add. `nearest` prefers what's in line (`notInLine`), and `wall-controls.test.js` holds that four directions reach everything; after changing it, try it on every page's fixtures.
- A page with nothing to choose (the tiny AI, full screen) still takes Left and Right: `noList` steps along its tabs (`beside`), and Left from the first is the remote's menu.
- A press moves the ring before anything else: `press` changes the state and `paint` draws it, and `wall.js` leaves the rest of the wall's `render()` to a moment later (`renderSoon`) when a press was all that came. Never put a fetch, a layout read or `render()` in front of `paint`. The ring slides by `transform` only.
- The drawing stands aside while the drawer's open and for `holdDrawMs` after a press (`controls.holding()`, the stage's `held`), or a slow screen hears the press late. A page that's changing is still drawn.
- **Every press that does nothing says why** on the strip (`nothing(why, words)`), and is counted by page and one of the hub's `missedWhys`. A new reason goes in both.
- What a press on the wall asks of the hub is `askHub`, with the press's number. The first A after a rest (`litMs`) only shows the highlight.
- **What a sheet or the strip offers has to be what the hub will do**: nothing about favourites for guests (`guests`) or for `neverStarred`, a page kept by the menu's name for it (`place.name`, not what's across its top), and Back only where `goesBack` says it does something (`putsBack` in `wall-look-wall.js`, which has to know everything `putBack` and `back` there can undo).
- The strip's words come from his own buttons (`by` from the hub, `own` for a controller read here) through `hintsFor` and `buttonFor`, so a changed button is never named wrongly.
- The new look never gives way to the old one because it's slow or answered oddly: `render` in `wall-look-wall.js` covers whenever there's a page to show, and only a file that isn't on the hub at all (`lookNeverBuilt`) brings the old wall.
- **The drawer never outlives its reason**: `paint` shuts it when the page under it changes, when this screen no longer leads, or after `litMs`, and `render` in `wall.js` calls `controls.forget()` when a lockdown or guest mode starts or ends, so a list with private pages in it is gone at once. In a lockdown `press` does nothing (`parts.locked`).
- `settle` guesses a place for the highlight when its own is missing (the page's tabs are listed before its drawing) and goes back to the remembered one as soon as it's there, until he moves. The stage empties its spots when the page changes, or the old page's would be chosen from.
- `tellNow` drops the hub's read to say something new at most once in `tellAgainMs`, except for what the next press depends on (`urgent`). Never drop it for every press.
- The remote's keys are `remoteKeys` and, for a key webOS gives no name, `remoteCodes`. Left from the left edge is the remote's menu.
- A controller on this page (`hub/wall-cast-pad.js`, `cast=1` only): `createPadHand` turns `navigator.getGamepads()` into the same steps, holds and repeats as `host/pad.py`, with the same times (a test compares them). `hub/pad-sticks.js` (`sticksOf`, `padHere`) is the one way to read how far a stick or trigger is pushed, from -1 to 1 with rest taken out; use it for driving anything. A yes needs the question to have been on the strip for `askGraceMs`. Nothing here may shake a pad.
- `createHeardTwice`: one press heard by the page and the hub, or that Android also sends as a key, is done once.
