# 0295. The show-off tour shows guests counts, and the hub keeps a month's tally for it

- Date: 2026-12-18
- Status: accepted by Claude for Phil to change

## Context
Phil asked for a two-minute tour that shows Jarvis off: "have him show some cool visuals and somehow how much I've built on the server and show its usefulness". Show mum was already guest-safe, but the new stops draw on things a guest doesn't see today: the brain's notes, how often Jarvis is asked things, his mornings, trains, reminders and bins. And the hub kept most of those for a day at most, so "in the last month" couldn't be said at all.

## Options considered
- **Numbers and shapes only, whatever the mode**: chosen. The galaxy gets how many notes each folder has and how many changed this week, with no folder name, title or date. The month is six counts. Nothing in the tour's details has words from outside the hub's own code except one public station's board.
- **Leave out a stop when its own page is private in guest mode**: kept for the night sky and the departures, because the tour shows those pages' real contents. Not used for the galaxy, where it would hide the best stop for a number and some dots.
- **The departures from Phil's own station**: no. Record 0196 already keeps that from guests, since it says where he sets off from. The tour reads one fixed, well-known London station instead, through the same reader, key and hourly cap.
- **Work the month out from the events feed**: it keeps only today, on purpose (record 0093), and keeping a month of events to count them would keep far more than the counts.
- **Ask GitHub for the commits**: the server's own git history already has them, with the patches and the tests, and needs no one to be asked.

## Decision
"Show off" opens a second page through Show mum's own code and switch (`WALL_SHOW_MUM`). While that switch is on, the hub adds one to a count for the day when a morning starts, a train change is told, a reminder goes off or the bin line is said, and keeps 30 days of those four numbers (`api/data/month-tally.json`). Jarvis tells the hub one more number, how many questions his own log says he answered in 30 days. `host/code-counts.sh` counts commits, numbered patches and tests from git each time the server updates. Any number that isn't there is left out, never guessed.

## Confidence and the case against
Confident that nothing private is named: the tests look for note titles, folder names, container names and his own station in what the page is given. The case against: counts still say a little. A guest learns that he has about 400 notes and was up by alarm 20 times, and someone who sees the tour weekly could watch the numbers move. And the tally is one more thing kept about him, if only as numbers; it's on What the hub knows about me, with a Forget button.

## Consequences
The month starts from the day this goes in, so each of the four says "since 18 December", or whenever it began, until 30 days have passed. A new stop must bring numbers or fixed words, never names. Show mum is as it was.
