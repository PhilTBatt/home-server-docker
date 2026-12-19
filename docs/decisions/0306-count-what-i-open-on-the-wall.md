# 0306. Count the wall's pages I open myself, beside the app's, and nothing the wall shows by itself

- Date: 2026-12-19
- Status: accepted by Claude for Phil to change

## Context
Record 0253 counts what Phil opens in the phone app and left the wall out ("the question is about the app"). Phil has since asked for the wall's pages too, on one page with the app's, most used to never opened, numbers only and nothing in guest mode. A wall page comes up in many ways, and most of them aren't Phil opening it: slideshows, the two tours, page review, Jarvis or Claude putting one up as part of an answer, a routine that starts itself, and the morning, leave now and the main page's cards, which the wall shows by itself. Counting those would say he uses what he only sees.

## Options considered
Where the count is decided:
- **At the hub's page desk, by who opened it**: chosen. Every page that goes through the hub is opened with a `by`: `words` (Jarvis's own code matched Phil's words), `wand` (the phone or a hand) or `jarvis` (Jarvis or Claude chose it). Only `words` and `wand` count, and slideshows and page review open pages through the desk without the count, so they never do. Jarvis now opens two pages by `jarvis` that he used to open by `words`: the phone's page after find my phone, and a page from a routine that started itself. The wall says "Jarvis" over them instead of "You asked", which is truer.
- **A count from each route**: not chosen. Eight places open pages, and a new one would be missed silently.
- **Counting everything and marking it**: not chosen. It would keep what Phil didn't do.

The wall's own screen opens pages the hub never hears about: the TV's remote, a tap of the wand, and a hand pulling a card out. For those:
- **The wall tells the hub, `POST /wall/opened` with the wall's token**: chosen. It's the first thing that token may send rather than read: a page's name from the list, once a page in 10 seconds and 20 a minute at most, refused in guest mode and locked down, so a stolen wall token can only add counts. The phone's own copy of the wall (`?touch=1`) never tells, so a touch isn't counted twice.
- **The hub guessing from the wand's tap and what the wall said it pointed at**: not chosen. It misses the remote and a hand's pull, and it would count a tap the wall ignored.
- **Not counting them**: not chosen. The remote and the wand's tap are how Phil opens the main page's cards.

What never counts, by name: the two tours (`mum`, `showoff`), the Wi-Fi code (it only shows with guests here, when nothing's counted), and Claude's cards and pages (only Claude opens them). A page already up isn't counted again, so keeping it up or asking twice is one.

Where it's kept:
- **In `app-opens.json`, as `wall:<page>`**: chosen. One file, one Forget, one reply for Claude and Jarvis, and the phone's page reads one route. The privacy page's entry is now "What you open in the app and on the wall".
- **A file of its own**: not chosen. Two Forgets for one question.

## Decision
The hub counts a wall page when Phil opens it himself, through the desk by `words` or `wand`, or when the wall's screen says it opened one. It's a count per page per London day, in the app's file, kept for good like the app's, and `GET /opens` lists the wall's pages beside the app's, with each one's title and those never opened that are there now.

## Confidence and the case against
Fairly sure of the list: each way in is held by a test, and each guard was taken out once to see one fail. Less sure Phil will agree with every line of it. A page Claude opened because Phil asked in his own words ("put the weather up") isn't counted, since Claude opens pages as part of answers too and the hub can't tell the two apart; the page's own words ("show me the weather") are counted, and those are what his code hears first. A routine he starts by name counts its pages; one that starts itself doesn't.

The case against: the wall's token, until now only able to read, can now write something, and a wall screen's counts can't be checked against anything. It's numbers only, capped, on a fixed list, and can be forgotten, but it's a new kind of thing for that token to do.

## Consequences
- "What do I use on the wall?" has an answer, and the app's page shows both.
- A new way to open a page needs a `by` that says whether Phil asked, and a new page is counted unless it's put on `notCountedPages`.
- Undoing this leaves the `wall:` counts in the file; the older hub lists them as parts it doesn't know, and Forget still empties them.
