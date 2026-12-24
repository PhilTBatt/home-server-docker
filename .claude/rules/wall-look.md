---
paths:
  - "api/src/modules/wall/using.ts"
  - "jarvis/src/using.ts"
  - "api/src/modules/network/lookup-kinds.ts"
  - "hub/wall-look*.js"
  - "hub/wall-bench-turn.js"
  - "hub/src/wall-look-bench.ts"
  - "hub/src/bench/**"
  - "hub/wall-look.css"
  - "hub/src/wall-look-view.tsx"
  - "hub/fonts/**"
  - "api/src/modules/look/**"
  - "api/src/modules/wall/using.ts"
  - "jarvis/src/using.ts"
  - "api/src/modules/network/lookup-kinds.ts"
  - "api/src/modules/wall/tabs.ts"
  - "api/src/modules/wall/pages.ts"
  - "api/src/modules/wall/using.ts"
  - "jarvis/src/using.ts"
  - "api/src/modules/network/lookup-kinds.ts"
---

# The wall's new look

## How it fits together
- The hub finishes every sentence. `api/src/modules/look/pages/<page>.ts` turns what the hub knows into one `LookPage` (`types.ts`): its tabs, and for each the panel's words, up to three rows and a small `draw` object. `GET /wall/look/<page>` answers only while that page is open; `GET /wall/look/home` answers always and carries Home, the notes, Good morning, Leave now and the night page.
- The screen only draws. `wall-look-show.js` decides which page and tab are up, `wall-look-feed.js` reads them, `wall-look-stage.js` runs the one loop, `src/wall-look-view.tsx` is the frame (words, tabs, step bar, notes, his words), and `wall-look-<page>.js` is each page's drawing, listed in `wall-look-pages.js`.
- `wall-look-pen.js` works on a 1920 by 1080 page with the drawing kept inside x 700 to 1824, y 180 to 900. The frame is laid out at that size too and scaled by two thirds onto the 1280 by 720 stage. Nothing to read is under 28 px there, but the step bar's neighbours at 26.
- Grains are written straight into a pixel buffer and only during a change, except Jarvis's ball and the few drawings that are made of them.
- A drawing that throws, or a `draw` it can't fit, becomes a grey outline with "can't read it". It never takes the page down.
- Slow frames step it down by itself: fewer grains, none, then a still picture. The step is kept in that browser for a week.
- Nothing made up: a row with no real value isn't sent, a tab with nothing behind it isn't in the list, and a part that couldn't be read says so.

## Names, tabs and what guests see
- `api/src/modules/wall/tabs.ts` is the one table of tabs, Home's tabs, retired page names (`retiredPages`: where each one's page went and what it hides) and what's always private with guests here (`alwaysPrivate`). A page's or tab's id is never renamed or reused: favourites, pins, page review and `WALL_PRIVATE_PAGES` hold them. A page that goes gets a line in `retiredPages`, or the hub won't start for someone whose setting names it; `names.test.ts` walks every name there has ever been.
- `resolvePage(name)` in `pages.ts` turns any page, tab or old name into `{ page, tab, what? }`: `tab` is null when the page picks for itself (Your day, a page with no tabs) and `what` is the thing to show (a circuit, a model, that train). Nothing else maps an old name.
- `isPrivate`, `isPrivateTab`, `hiddenNow` and `hiddenLook` decide what guests don't get. Never `privatePages.includes(id)`: that misses a tab whose page is hidden, and an old name whose page moved. `privateNow` in `GET /wall/jarvis` is every name that's shut, old ones too, since an open screen checks its own cards by them.
  - "api/src/modules/wall/using.ts"
  - "jarvis/src/using.ts"
  - "api/src/modules/network/lookup-kinds.ts"
---

# The wall's new look

## How Jarvis works, Ask Jarvis and Settings
- `look/pages/how.ts` puts words to `howPage` and his own switches (`switches`, what he last told the hub). A time is `null` unless he sent it: never draw a usual one. `wireOf` always gives six balls, `off` when that part is switched off, and `built` is for when he hasn't told the hub anything. The brain is read only with `ask.tab === "brain"` and never for a guest: keep both checks here as well as `alwaysPrivate` in `wall/tabs.ts`.
- `mostLinked` in the brain's summary is optional at both ends (`jarvis/src/brain-map.ts`, `wall/brain.ts`): the hub refuses a key it doesn't know, so `brainToHub` sends it again without the new one on a 400. Do the same for the next field. Never draw note-to-note lines: he only sends links between folders.
- Several balls of grains in one drawing: `pen.swarm(..., { wait: true })` for each and one `pen.settle(a)` after. Settling each by itself copies the whole canvas every time and cost four times as much.
- A phrase in quotes on the wall goes in `look/asks.ts`, never in a page file: `by` is the id in `jarvis/src/phrases.ts` that must catch it, or `claude` says why it goes to Claude; `his` and `hub` are everything it needs, and `guests` is for what a guest chat can really do. `jarvis/src/asks.test.ts` checks all of it, and that each tool named is one he has. A phrase is never cut short with an ellipsis: `filled` drops one that's too long.
- `look/listed.ts` is the wall's 18 pages in their nine groups, and `listedNow` which are there: a page is there when its reader is (`look.has`), so a page's own file decides.
- Settings in guest mode is the Wi-Fi tab alone, held in three places: `settingsLook` returns nothing else, `alwaysPrivate` in `wall/tabs.ts` trims the rest (`connections`, `switches`, `pages`), and `wifiPage` makes no code unless the hub itself is in guest mode. Never put `wifi` or `settings` in `alwaysPrivate`, never send its `draw` in another tab or page, and keep `createLookShow` forgetting its pages when guest mode turns on or off (`hub/wall-look-guests.test.js`), which is what takes his own pages off the screen at once too.
- The code is drawn in whole-pixel squares, pure black on white with four clear squares round it and nothing over it: a glow, a grain or a half pixel stops a phone reading it.
- A switch's example on Settings comes from a row whose `flip` isn't null, never a login or privacy one, and never one in `switchesTaken`: "turn off the projector" is his code's own words for the projector itself.
## What Jarvis is looking at, and his yes
- `jarvis/src/using.ts` turns a tool's name into one of `usingIds` through one table; a tool in neither it nor `notLooking` is only `hub`, and `using.test.ts` fails when a new tool of his hasn't been given one or the other. He sends `{ id, state }` and nothing else: the words are `usingWords` in `api/src/modules/wall/using.ts`, and a test holds the two lists equal. **Never add a name, an input, a question or a result to what's sent.** The quiet chat (typed and phone questions) sends no `using`, but does send `yes`.
- `yes` is `{ counts, from, ms }` from him and `{ say, counts, ms, ageMs, from }` to the wall. `ms` is null until he's really listening, and the hub starts `ageMs` when it changes, so the ring runs down over the listening and not over his asking. `counts` is `voice` only when ears checked the voice of the question itself; "tap yes" only with `from: "phone"`. Nothing here takes a yes: it only shows the one `chat.ts` is already waiting for.
- `readReport` refuses unknown fields, so a new one has to be in `takesFromJarvis` on the hub and `wallExtras` in `jarvis/src/wall.ts`: he sends it only once `POST /wall/jarvis` has answered with it in `takes`, and after a 400 he drops the extras and sends the report again plain.
- `answerPage(using)` gives the page and tab an answer turns into, or null; the caller still checks guests and private pages. `answerRows(using, readers)` takes plain functions, one per source, and gives three rows at most.
## Names, tabs and what guests see
- `api/src/modules/wall/tabs.ts` is the one table of tabs, Home's tabs, retired page names (`retiredPages`: where each one's page went and what it hides) and what's always private with guests here (`alwaysPrivate`). A page's or tab's id is never renamed or reused: favourites, pins, page review and `WALL_PRIVATE_PAGES` hold them. A page that goes gets a line in `retiredPages`, or the hub won't start for someone whose setting names it; `names.test.ts` walks every name there has ever been.
- `resolvePage(name)` in `pages.ts` turns any page, tab or old name into `{ page, tab, what? }`: `tab` is null when the page picks for itself (Your day, a page with no tabs) and `what` is the thing to show (a circuit, a model, that train). Nothing else maps an old name.
- `isPrivate`, `isPrivateTab`, `hiddenNow` and `hiddenLook` decide what guests don't get. Never `privatePages.includes(id)`: that misses a tab whose page is hidden, and an old name whose page moved. `privateNow` in `GET /wall/jarvis` is every name that's shut, old ones too, since an open screen checks its own cards by them.

## The small readers behind the pages
- `api/src/modules/network/lookup-kinds.ts`: `network.lookups()` gives `today` (sums since London's midnight, or null when AdGuard keeps days) and `kinds` (counts by kind, "The rest" last). Never send a domain, matched or not. `kinds` covers `statsHours`, `today` only today: never divide one by the other. A new ending goes in the table; the hub's own outside hosts come from `connectionList` by themselves. The table is made on first use, because `connectionList` and this module can load each other.
- `config.adminReach` is `lan`, `tailnet` or not there, from the same line Caddy is given; the API decides nothing by it. Not there means "can't check", never "Tailscale only".
## The frame and the real wall
- `hub/wall-look-wall.js` is the only join: `wall.js` makes one `newLook` and calls `newLook.render(...)` in `render()`. True means `#look` covers the wall: `showOldWall`, `followDetails` and `showCard` are skipped, `restOldWall` runs once to put the old drawings away, and `lk-on` on `#stage` hides everything but what's named in `wall-look.css`. A new layer that must show over the new look goes in that list. Everything after the `covered` line in `render()` runs in both looks.
- Which look a page gets is `facing` in `hub/wall-look-places.js`, from one table of old pages (`oldPlaces`). In the old look `pages.opened.page.id` is the old page's id and `page.asked` what the hub said. A page whose answer has `none: true` (no reader on the hub) keeps its old drawing.
- What's up is `momentOf` in `hub/wall-look.js`, tested in order. Moments that come from the screen itself are `talkPage`, `ringPage`, `timerHome` and `standbyPage`.
- `wall-look-feed.js` gives the same object back when an answer hasn't changed, so nothing redraws, and drops everything on lockdown and whenever guests come or go. Never keep a page's words anywhere else.
- `look.turns: true` on a drawing lets a twist and a finger round it turn it (`f.spin`), and `look.zooms: true` lets a pinch and a hand's stretch bring it nearer (`f.look.zoom`, 1 to 3). A spot with `open: "<page or tab id>"` is a button only on the phone's copy, which posts it to `/wall/page`.
- `pen.again()` asks for one more frame, for a picture that loads late.
- `hub/wall-look-canvas-rig.js` is the stand-in canvas and clock for tests; `openWall({ picture: { look: "new" }, looks: {...} })` in `wall-rig.js` runs the real page in the new look.
## Weather, Your trains and Calendar
- `look/pages/weather.ts` only joins: the sentences are `forecast/said.ts`'s. `skyNow`, `skyTonight` and `skyOnDay` decide what falls: `wet` is above 0 only when it's raining, or on a night or day likely to be wet, so the drawing never rains by itself. `hours` holds at most 15 and a temperature or a chance that isn't known is `null`, which the drawing leaves out.
- `look/pages/train.ts` joins `trains/my-train.ts` and its words. It reads nothing at all for a guest, asks for the last train only while After that is up, and shows a train asked for (`wanted`) only when the page was opened for it (`picked` is `trainrun`, or it was opened within 10 seconds of the asking). `line.at` is a stop's index or a share between two, `null` whenever where it is isn't known: never guess one. `you` is only on the stop he sets off from, and never once he's on it.
- `hub/wall-look-train.js` picks which stops get a name in `labelsFor` (his, the change, the end, where the train is, then spread out), once per read, by measuring. A new kind of label has to go through it, or two will sit on each other. After that's trains stand in a queue, not at stations, since where they are isn't known.
- `look/pages/calendar.ts` gets its facts from `google/day-facts.ts` and never puts a title, a kind, a colour, a day off, an office day or an outing in anything a guest gets: `guest` goes into every function that touches an event, and the guest test looks for the words in the whole reply. The month is read only while its tab is up. `Calendar.last()` is the last good week for the same sign-in, in memory, dropped by `forget()`: it's shown for at most a day and always with its time.
- The days of the week are tabs (`monday` to `sunday`, `of: "calendar"`) whose `draw` is only `{ on }`: the drawing takes the week itself from the Week tab's `draw`, so that tab always sends its body. A day of the month is a `pick` instead, with its words in `draw.picks`.
- `hub/wall-look-calendar.js`: the spots are worked out with the same camera as the drawing (`spotPen`). Change one camera and change the other; a test checks a day's name is under its own spot.
- `hub/wall-look-fixtures/drawn.js` paints a page onto a pretend canvas for tests and gives back every word with its box: `onTop` finds labels on each other and `outsideArea` words outside the drawing's area. Its letters are a little wider than the real ones. Every fixture goes through both.
## How it fits together
- The hub finishes every sentence. `api/src/modules/look/pages/<page>.ts` turns what the hub knows into one `LookPage` (`types.ts`): its tabs, and for each the panel's words, up to three rows and a small `draw` object. `GET /wall/look/<page>` answers only while that page is open; `GET /wall/look/home` answers always and carries Home, the notes, Good morning, Leave now and the night page.
- The screen only draws. `wall-look-show.js` decides which page and tab are up, `wall-look-feed.js` reads them, `wall-look-stage.js` runs the one loop, `src/wall-look-view.tsx` is the frame (words, tabs, step bar, notes, his words), and `wall-look-<page>.js` is each page's drawing, listed in `wall-look-pages.js`.
- `wall-look-pen.js` works on a 1920 by 1080 page with the drawing kept inside x 700 to 1824, y 180 to 900. The frame is laid out at that size too and scaled by two thirds onto the 1280 by 720 stage. Nothing to read is under 28 px there, but the step bar's neighbours at 26.
- Grains are written straight into a pixel buffer and only during a change, except Jarvis's ball and the few drawings that are made of them.
- A drawing that throws, or a `draw` it can't fit, becomes a grey outline with "can't read it". It never takes the page down.
- Slow frames step it down by itself: fewer grains, none, then a still picture. The step is kept in that browser for a week.
- Nothing made up: a row with no real value isn't sent, a tab with nothing behind it isn't in the list, and a part that couldn't be read says so.

## The server and Security
- `look/apps.ts` is the one place that says which containers are up, down, unwell, meant to be off or not checked. "Down" is Beszel answered and a `container: "always"` one isn't in its list, whatever the doctor says; Beszel failing or being off is never "down" and never "All up".
- `look/downs.ts` keeps when each one stopped. It sets a time only when two looks no more than five minutes apart saw it go, so a stop nobody saw has no time.
- Per-device `blocked` is the last 24 hours and the totals are AdGuard's own period: never divide one by the other. Sparks are a device's share of the devices' own blocked counts.
- Network's two sides are one body with `flip`; the tab `blocked` (`of: "network"`) is the same body, and `wall-look-show.js` opens a tab that has an `of` already flipped.
- `wallsOf()` in `pages/security.ts` holds the rules for the four walls. Unread is `unknown`. Words like safe, secure and locked are refused by a test, and so is naming a protection that's off.
- Buildings' plots are in `hub/wall-look-server.js` (`plots`); a test fails if a container in `serverNodes` has none. Security and The code rest, How it was built rests once it's up, and the shield's ring and each wall are drawn as one picture or one path, since 70 to 130 little shapes a frame is too much for a TV.
## The printer
- `look/pages/printer.ts` builds it from `printerFacts` (`printer/look-facts.ts`) and `modelsFacts`; `printerPartsOf` is all app.ts needs to call, and Home's print tab reads the same `printerFacts`. The page has no tabs at all for a guest, whatever the settings say. Nothing on it is a promise: the printer's finish time is always "about", "Going well" needs a look of Jarvis's in the last two intervals and no fault, and with no look there's no opinion. Stringing, wobble, where on the picture he looked and room for another part are never said, since nothing knows them.
- `wall-look-print.js` draws a print from its `Outline` and is the only place that does: `drawPrint` (big, worked out once into its own canvas for each layer and turn, then only copied), `drawAbove` (the plate) and `printThing` (pushed as shapes, for `pen.model`). `shapeOf(key, again)` fetches one from `/api/shapes/<key>` and keeps it. With no outline the plate stays empty: never add a stand-in shape.
- The camera's rules hold in `wall-look-printer.js`: a same-origin `Image` drawn with `drawImage`, one asked for at a time, a second apart (ten when the wall's still), only from the paint of a tab that shows it, since asking is what keeps the camera open. The canvas is never read back or saved. An old picture is dropped after `cameraDeadMs`, not left up as now.
- `pen.again()` asks the stage for one more frame, for a picture that arrives while the wall is standing still.

## Deals
- `look/pages/deals.ts` takes `dealPage` whole and sends his own search names, today's cheapest price, his price and when he changed it: never a listing's title, link, item number or seller, and never an average, a trend or an older eBay price (records 0019, 0021 and 0155). `matches: null` is "Not checked" and `0` is "Nothing listed": keep them apart everywhere. A guest gets one tab with no rows and no counts.
- One is opened by pointing: `draw.picks` holds each one's words and `draw.ones` its drawing, so the wall needs no second read. `onedeal` is the same thing as a tab of its own when the hub is told which (`ask.picked`, the search's id).
## How Jarvis works, Ask Jarvis and Settings
- `look/pages/how.ts` puts words to `howPage` and his own switches (`switches`, what he last told the hub). A time is `null` unless he sent it: never draw a usual one. `wireOf` always gives six balls, `off` when that part is switched off, and `built` is for when he hasn't told the hub anything. The brain is read only with `ask.tab === "brain"` and never for a guest: keep both checks here as well as in `hides.ts`.
- `mostLinked` in the brain's summary is optional at both ends (`jarvis/src/brain-map.ts`, `wall/brain.ts`): the hub refuses a key it doesn't know, so `brainToHub` sends it again without the new one on a 400. Do the same for the next field. Never draw note-to-note lines: he only sends links between folders.
- Several balls of grains in one drawing: `pen.swarm(..., { wait: true })` for each and one `pen.settle(a)` after. Settling each by itself copies the whole canvas every time and cost four times as much.
- A phrase in quotes on the wall goes in `look/asks.ts`, never in a page file: `by` is the id in `jarvis/src/phrases.ts` that must catch it, or `claude` says why it goes to Claude; `his` and `hub` are everything it needs, and `guests` is for what a guest chat can really do. `jarvis/src/asks.test.ts` checks all of it, and that each tool named is one he has. A phrase is never cut short with an ellipsis: `filled` drops one that's too long.
- `look/listed.ts` is the wall's 18 pages in their nine groups, and `listedNow` which are there: a page is there when its reader is (`look.has`), so a page's own file decides.
## What Jarvis is looking at, and his yes
- `jarvis/src/using.ts` turns a tool's name into one of `usingIds` through one table; a tool in neither it nor `notLooking` is only `hub`, and `using.test.ts` fails when a new tool of his hasn't been given one or the other. He sends `{ id, state }` and nothing else: the words are `usingWords` in `api/src/modules/wall/using.ts`, and a test holds the two lists equal. **Never add a name, an input, a question or a result to what's sent.** The quiet chat (typed and phone questions) sends no `using`, but does send `yes`.
- `yes` is `{ counts, from, ms }` from him and `{ say, counts, ms, ageMs, from }` to the wall. `ms` is null until he's really listening, and the hub starts `ageMs` when it changes, so the ring runs down over the listening and not over his asking. `counts` is `voice` only when ears checked the voice of the question itself; "tap yes" only with `from: "phone"`. Nothing here takes a yes: it only shows the one `chat.ts` is already waiting for.
- `readReport` refuses unknown fields, so a new one has to be in `takesFromJarvis` on the hub and `wallExtras` in `jarvis/src/wall.ts`: he sends it only once `POST /wall/jarvis` has answered with it in `takes`, and after a 400 he drops the extras and sends the report again plain.
- `answerPage(using)` gives the page and tab an answer turns into, or null; the caller still checks guests and private pages. `answerRows(using, readers)` takes plain functions, one per source, and gives three rows at most.

## The small readers behind the pages
- `api/src/modules/network/lookup-kinds.ts`: `network.lookups()` gives `today` (sums since London's midnight, or null when AdGuard keeps days) and `kinds` (counts by kind, "The rest" last). Never send a domain, matched or not. `kinds` covers `statsHours`, `today` only today: never divide one by the other. A new ending goes in the table; the hub's own outside hosts come from `connectionList` by themselves. The table is made on first use, because `connectionList` and this module can load each other.
- `config.adminReach` is `lan`, `tailnet` or not there, from the same line Caddy is given; the API decides nothing by it. Not there means "can't check", never "Tailscale only".
## Names, tabs and what guests see
- `api/src/modules/wall/tabs.ts` is the one table of tabs, Home's tabs, retired page names (`retiredPages`: where each one's page went and what it hides) and what's always private with guests here (`alwaysPrivate`). A page's or tab's id is never renamed or reused: favourites, pins, page review and `WALL_PRIVATE_PAGES` hold them. A page that goes gets a line in `retiredPages`, or the hub won't start for someone whose setting names it; `names.test.ts` walks every name there has ever been.
- `resolvePage(name)` in `pages.ts` turns any page, tab or old name into `{ page, tab, what? }`: `tab` is null when the page picks for itself (Your day, a page with no tabs) and `what` is the thing to show (a circuit, a model, that train). Nothing else maps an old name.
- `isPrivate`, `isPrivateTab`, `hiddenNow` and `hiddenLook` decide what guests don't get. Never `privatePages.includes(id)`: that misses a tab whose page is hidden, and an old name whose page moved. `privateNow` in `GET /wall/jarvis` is every name that's shut, old ones too, since an open screen checks its own cards by them.
## Your day, Good morning and Leave now
- `look/pages/daymap.ts` joins; the choosing is in pure files with it: `day-bits.ts` (which four bits of the day, and their words), `day-things.ts` (What happened), `day-night.ts` (Goodnight), `day-trail.ts` (the trail thinned to at most 240 points). `DayMap.whole` is `read` plus each leg's metres and each stop's place id, for the hub only: ids and metres by leg never go to the screen, and `GET /daymap` and the old page are unchanged.
- The trail goes once, in the first map tab's `draw.map`; the other tabs carry only which place and which minutes, and the drawing finds the map among every tab's `draw`. Names on it are his saved places' only: never a station, a street or an event's location. The land (`wall-look-daymap.js`) is a fixed made-up shape; never draw a road, a river, a scale or a north on it.
- The map needs `WALL_DAY_MAP`, as the old page did. Everything else on the page comes from what's already on.
- Past midnight `day` is the day just gone until `nightEnds` (04:00, as Goodnight's), for the map, the calendar (`yesterday`), the events and the score alike.
- `look/pages/morning.ts` and `look/pages/leave.ts` aren't in `lookPages`: `home.ts` calls `morningLook` and `leaveLook` and sends what they give (or `null`) with Home every 30 seconds. `overnight.ts` is the same While you slept on its own.
- Good morning's 20 minutes after "I'm up" are the new look's only: `morningShownPhases` (the picture's, and `hub/wall-morning.js`) still ends at `snoozed`, so the old look and an old open screen are as they were. `createUpHold` remembers how many pages had opened and how many backs there'd been when he got up; any more, or a train to leave for, drops it for that day. It's in memory, so a restart counts from then.
- What's drawn on the hills is `skyNow`: no sun without a sunrise, no weather from a stale or missing forecast. Never give the drawing weather of its own.
- Leave now asks `outings.leaveNow` which of a train and an outing wins, and falls back to the train alone when that fails. `WallLeave` decides about trains; never change when that comes up here. The place's name never goes to the screen, only the event's title, or "Pitch" when it's football.
- `wayOnto` turns and squashes the past walk so it starts at the house and ends at the end: a direction or a distance can't be read off it. Keep it that way.
## Home, its notes and the night page
- `api/src/modules/look/pages/home.ts` is pure words over `HomeParts`, plain readers handed in: each is optional, and one that's missing means no tab, one that throws or takes 5 seconds means "No answer" on that tab only. Good morning and Leave now come in the same way, as `morning` and `leave`.
- A tab's `due` is how many minutes until he has to move. `opensAt` picks: due in 30 minutes, then red, then what's next. The order of the tabs never changes, only which one opens.
- Notes are in `home-notes.ts`. A note's `tab` is its kind (`noteKinds`), which is how the guest rules hide it and how Home leaves out a note its open tab already says. `server`, `train` and `print` are both kinds and tabs. All of them are sent, worst first; the screen shows two.
- `cut` in `parts.ts` keeps no-break spaces: "16 min" must never break over two lines.
- For a guest the readers for the private parts aren't even asked. Test a new part there first.
- `hub/wall-look-home.js` seats one to five things by how many there are. A tab whose `state` is `failed` keeps its seat in grey with "No answer". A guest's page is one drawing, `thing: "cards"`, whichever tab is up.

## The moments the screen puts together itself
- `talkPage(jarvis, now)`, `ringPage(ringing, now)` and `timerHome(home, timer, now)` are pure: they turn what the long poll and the picture already say into a `LookPage` on the screen, because the hub's 30 second read would be too late. `sinceMs` is how long ago it was read. Null (or the same object back) means nothing to show.
- A ring that runs down smoothly between reads uses `sinceSeen(draw, t)` in `wall-look-things.js`: each new read brings a new `draw`, which starts it again from the real number.
- "Tap yes" only ever shows for `yes.from: "phone"`. With no `yes` in the report (an older Jarvis) it shows the question and no way to answer, never a guess.
- `api/src/modules/look/answer.ts` wraps the desk: when he goes from speaking to done, `answerPage(using)` opens for 20 seconds through the desk under the counting one, so it's never counted as his.
- Grains go through a small canvas the size of what changed (`Pen.sheet`). Copying the whole 1920 by 1080 for every ball cost five times as much.
## Names, tabs and what guests see
- `api/src/modules/wall/tabs.ts` is the one table of tabs, Home's tabs, retired page names (`retiredPages`: where each one's page went and what it hides) and what's always private with guests here (`alwaysPrivate`). A page's or tab's id is never renamed or reused: favourites, pins, page review and `WALL_PRIVATE_PAGES` hold them. A page that goes gets a line in `retiredPages`, or the hub won't start for someone whose setting names it; `names.test.ts` walks every name there has ever been.
- `resolvePage(name)` in `pages.ts` turns any page, tab or old name into `{ page, tab, what? }`: `tab` is null when the page picks for itself (Your day, a page with no tabs) and `what` is the thing to show (a circuit, a model, that train). Nothing else maps an old name.
- `isPrivate`, `isPrivateTab`, `hiddenNow` and `hiddenLook` decide what guests don't get. Never `privatePages.includes(id)`: that misses a tab whose page is hidden, and an old name whose page moved. `privateNow` in `GET /wall/jarvis` is every name that's shut, old ones too, since an open screen checks its own cards by them.
## Night sky
- `api/src/modules/look/pages/sky.ts` says it, from `skyTonight` and the space station's next pass (`wall.md`); `hub/wall-look-sky.js` draws it. Each tab carries its own scene at its own time: Tonight at the pick's best time, Planets when the planet's highest, Space station as the pass starts. The clouds are left out when the forecast is off, failed or old. No tab for the station until `ready` gives a view.
- `place` is a stereographic view from the horizon, so shapes stay true; `viewFor` sizes it so the pick, or the whole pass, fits. Everything to read goes through `label`, which takes the first free place and drops the name if there isn't one. The pass comes in whole degrees, so `smoothed` rounds it off. The stars and the hills run the whole width; lines and names stay inside the drawing.
- `hub/wall-look-moon.js` is the drawn moon: its face (seas, rays, craters) is worked out `rowsAtOnce` rows a frame, once for each libration, then only shaded again as the light moves. `tilt` is where the lit side points and `face` which way its north is, both in degrees clockwise from straight up. Any other page can use `drawMoon`. A NASA map wasn't to be had where this was built, so there's no picture.
- `hub/wall-look-fixtures/sky.js` is `skyLook`'s own answers for a place in the sea, with the fainter stars left out.

## Departures
- `api/src/modules/look/pages/departures.ts` and `hub/wall-look-departures.js`. The tab ids are the places in his list (`departures`, `stationtwo`, `stationthree`, `stationfour`), so a reorder moves what they show; `anystation` is always last. Only the tab that's up has a body: each read counts in the 240 boards an hour. It opens at a station somebody has just asked for.
- "On time now" counts the rows showing, never a day's figure; "In the next hour" says at least when the board stops short of the hour. Home is `TRAINS_FROM`: the next train home comes from the filtered ask, never from matching names, and a row is lit only when that train is one of those showing. Guests get no favourites, no lit row, no way home and none of his stations as examples.
## The workbench
- `api/src/modules/look/pages/bench.ts` turns a `Bench` (`.claude/rules/circuits.md`, the workbench) into the page. Its bar is the thing's own positions: one tab per position, and **the position it's at is always the tab called `bench`**, the only one with a body; the others are `stepaa`, `stepab` and so on, in bar order. A tab's place in `tabs` is the number `POST /guides/open/move` takes as `step` (0 is the parts, or Together). They're never picked on the screen: a tap posts the move, and only from a phone's login.
- A step's words are never cut: what doesn't fit the panel's 200 letters, and "Done when", go under the drawing (`draw.foot`). A step with nothing to light and no board of its own says its words large, and a step longer than the panel with nothing to light does too, so the 12 volt beam's steps don't borrow the bench board.
- The drawing is TypeScript, since it needs both studios' `sceneOf`: `hub/src/wall-look-bench.ts` is a build entry of its own (named in both scripts in `hub/package.json`, as the others are only `*.tsx`) and becomes `dist/wall-look-bench.js`. `hub/src/bench/paint.ts` is the pure half: studio millimetres (y up, towards you is z) become the pen's (z up, towards you is y), a case or a model (OpenSCAD's y away from you) has its y turned round, and `hub/wall-look-bench.test.js` holds that nothing is mirrored and every face looks outwards. It never imports `three`.
- `hub/src/bench/look.ts` keeps the still picture in a canvas of its own and only redraws it when the step, the turn or the zoom changes, so at rest a frame is one copy plus the lit wire and its names. While it's turning or changing it draws quicker (no glow, no tiny parts, every third layer of a model), and the slow drift only runs where a whole picture costs under 9 ms.
- The stage never sees a step change (the tab is always `bench`), so the drawing glides from one step to the next itself, by `draw.key`.
- `hub/wall-bench-turn.js` is the wall's half of the phone's pad: one long ask open while the page is, the newest turn for the drawing's `f.look`, and `stepped()` when the walk moves, so the page is read again at once.
