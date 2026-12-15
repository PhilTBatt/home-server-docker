# 0248. Wall pairing opens from the phone, for 5 minutes

- Date: 2026-12-14
- Status: proposed

## Context
A screen pairs with the wall by asking `POST /wall/pair`, which needs no login (a screen has none yet), and showing the 6-digit code it gets; Phil types the code on the phone (record 0086). At most 3 screens pair at once, and a code lasts 5 minutes.

A review found that anything on the network can ask three times, take all three places, and ask again each time one runs out. Phil's own screen then gets a 429 for as long as that goes on. It gains the asker nothing (a code is useless without the phone confirming it), but it keeps a new screen off the wall. I ran it against the real app before changing anything: three asks with no login, and the fourth is the 429. That's a test, kept as the "setting off" case.

Phil's answer to the review: "Wall pairing opens only for 5 minutes after Phil taps 'pair a screen' on the phone: yes".

What I read: the places are held in memory in `pairing.ts`; `POST /wall/pair` is one of four routes the login check lets through; the phone confirms codes in the Pair a screen card on its Server tab; the wall's page shows the code, or a line saying why it has none, and asks again by itself.

## Options considered
- **Leave it:** not chosen. Phil said yes to the window.
- **More places, or one place per address:** not chosen. More places only raises the number of asks needed. An address is easy to change, and what the API sees as a device's address depends on forwarded headers (record 0249).
- **Closed unless opened from the phone, for 5 minutes:** chosen. While closed, an ask takes no place and gets no cookie, so there is nothing to fill.
- **Who may open it.** The phone's login and the hub's token, the same two that confirm a code. Never Jarvis's token (a voice in the room shouldn't open a door), a screen's cookie, or no login. Refused in guest mode (403) and while the hub is locked down (423), the statuses other routes use for those.
- **Does pairing a screen close it?** Yes. The window is for one screen; the next needs another tap. Not chosen: staying open the full 5 minutes, which is easier with two screens but leaves the places open after the job is done. A code that was already showing keeps its own 5 minutes either way, so two screens started together both pair from one tap.
- **Does opening again restart the 5 minutes?** Yes, from that moment, never longer than 5 minutes ahead. Not chosen: adding 5 minutes each tap (it could be stacked up for hours), or ignoring a tap while open (the time left on the card would then surprise).
- **Is it saved?** No: memory only. A restart closes it, which is the safe way to forget. Saving it would mean a file for a state that lasts 5 minutes.
- **Where the count of refused asks is shown.** In the Pair a screen card, with the open state, since that's where pairing lives. Not chosen: the wall's security page, which would have meant a new kind of count there and its tests; it can be added if the number proves useful.
- **What the log holds.** A count only: the first refused ask, then every hundredth. A screen left on its pairing page asks every 5 seconds, so a line for each would be thousands a day.
- **The status of a refused ask.** 409, which nothing else on that route uses, so the wall's page can tell it from the 403 for plain http and the 429 for full without reading the words.
- **A plain fix with no switch:** not chosen. It changes what Phil does to pair a screen: he must tap first. A screen that restarted on a day he'd forgotten the change would sit at "Pairing is closed" with nobody having agreed to that on that day. So it's a setting, off until he sets it, and README says to switch it on.
- **A setting the phone can flip:** not chosen. Switching it off weakens a protection, so it's `desk` in the registry.

## Decision
`WALL_PAIR_WINDOW` in `api/.env`, off unless `on`, needs `WALL=on`. With it on, `POST /wall/pair` is a 409 with what to do unless pairing was opened in the last 5 minutes by `POST /wall/pair/open` from the phone's login or the hub's token; pairing a screen closes it; the state is in memory. The phone's Pair a screen card gets a Pair a screen button, a line saying whether it's open and for how long, and the count of refused asks.

## Confidence and the case against
High that it does what it says: the tests run the real app with an injected clock, and the phone's button and the wall's closed screen were looked at in headless Chrome under the Caddyfile's Content-Security-Policy. Not tried on the server or on Phil's phone.

The strongest case against: it closes the gap most of the time, not all of it. During the 5 minutes pairing is open, something on the network that keeps asking can still take the three places before Phil's screen does, and his screen then waits 30 seconds between tries. It would have to be asking at that moment, and Phil would see "Other screens are pairing" on his screen and a number on the card, but the window doesn't stop it. And the cost is real: one more tap every time, on a home network where nobody has been seen doing this. Phil's two screens are already paired, so the tap is rare.

## Consequences
- With it on, pairing a screen is: tap Pair a screen on the phone, wait a few seconds for the code, type it. A screen that loses its cookie shows "Pairing is closed" and what to do until then.
- The count on the card includes Phil's own screens while they wait on the pairing page, so it's a sign of something only when none of his is waiting.
- An API restart closes pairing and sets the count to 0.
- Guest mode and lockdown stop it being opened, and close a window already open: while either is on a screen that asks for a code is refused, and the window stays closed when the mode ends. Those modes don't tell other parts of the hub when they start, so the hub closes the window the next time a screen asks or the phone's card looks while one is on; if neither happens before the mode ends, the window runs out by itself within its 5 minutes.
- Not changed: un-pairing. Every paired screen's cookie holds `WALL_TOKEN` itself and `POST /wall/logout` revokes nothing, so taking one screen's access away still means a new `WALL_TOKEN` and pairing the others again. README now says so in its own bullet.
- With it off, nothing changes: no new routes, no button, the same answers.
