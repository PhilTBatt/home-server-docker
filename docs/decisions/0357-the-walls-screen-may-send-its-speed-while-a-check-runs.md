# 0357. The wall's screen may send its speed while a check runs

- Date: 2026-12-25
- Status: accepted

## Context
Phil asked for the speed and accuracy of the wall and the phone to be measured on his own screens, started from his phone, with the numbers kept on the hub. The wall's screen is a TV's browser signed in with the wall's own token, which only reads, apart from saying what it opened (record 0306) and which tab is up (record 0324). A TV can't be measured from anywhere but itself, so its numbers have to get back somehow.

## Options considered
- Show the numbers on the TV and have Phil type them in: nothing new is let in, but there are eighty or so of them, and nothing could compare one check with the last.
- Give the TV his login for the check: it could then do everything he can, in a room with guests in it.
- Let the wall's token write to a general log: useful for more than this, and so open to more than this.
- Take one strict shape, only while a check he started is running: chosen. Claude's pick, as are the numbers below.

## Decision
`POST /wall/speed` takes three things from a screen with the wall open: that it's there, how long one press took it, and one report at the end. They're the check's own id, a random number for the screen, whole numbers in range, yes or no for whether the page is on a secure address, and page names from the hub's own list. Anything else is refused whole. It takes nothing unless a check is running, at most 150 posts and three screens in one, and a check ends itself after five minutes. A check is started, stopped and finished only by the phone's login from the hub's own page: never by a token, Jarvis or the wall. Guest mode (409) and a lockdown (423) refuse both sides and end one that's running.

The wall hears of a check in the read it already makes (`speed` in `GET /wall/jarvis`), so it asks for nothing new. While the check goes through the pages the hub opens them itself, only ones that aren't private or binned, and stops if Phil opens another.

The last 20 are kept in `api/data/speed-checks.json` (mode 600), listed on What the hub knows about me and forgotten there. Whether the TV's browser can see a game pad is kept as a count, never a pad's name.

## Confidence and the case against
High that it's safe: a stolen wall token could send false speeds during a check, and that's all. The case against is that it's a third thing the wall's token may send, and each one makes the next easier to say yes to. Medium on the numbers themselves: two of the legs (the trips between the phone, the hub and the wall) are half of a time there and back, which is only right when both ways are as quick as each other, and the page can't see what the TV does to the picture after the browser has made it.

## Consequences
One check tells a slow phone, hub, network, page and drawing apart, and says which pages are slow to open. What a controller's own wireless adds, and the TV's picture processing, still can't be measured from here.
