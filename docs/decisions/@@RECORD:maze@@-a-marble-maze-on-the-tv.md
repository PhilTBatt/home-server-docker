# @@RECORD:maze@@. A marble maze on the TV

- Date: 2026-12-29
- Status: accepted

## Context
The Nunchuk tilts, and there was nothing on the TV to tilt. Record 0340 took Pong out because its two phones came in through four routes that skipped the hub's token and checked a seat cookie of their own. It said a new game with seats would need its own decision. This is that decision.

## Options considered
- **Seats again, one for each player's phone.** Anybody could join with their own phone. But it brings back the open routes that were the reason Pong went. Not chosen.
- **The hub rolls the marbles and the TV only draws them.** One answer for every screen. But each picture would wait for the Wi-Fi, and a marble that lags is no fun. Not chosen.
- **The page rolls the marbles, and the hub only passes on how each Nunchuk is held. Chosen.** The hub picks the maze, says who's playing and keeps the best time. A player is a Nunchuk that already has its own key, and joins by tapping Z.

## Decision
The maze has one route, `GET /wall/maze`. It needs the hub's credentials like every other, and it's the only one the wall's token gained. No route is open, nobody has a seat cookie, and no route was added for a guest's phone. The Nunchuk goes on using the route and the key it had.

The page says two things on that read: start another, and who got home in how long. The wand's read already carries what the pointer's on in the same way. So the read changes the hub, and it's in `loginReadsThatChange` with the wand's.

## Confidence and the case against
Fairly sure. The case against:
- **The hub takes the page's word for the time.** Anything with the wall's token could send a made-up one. It has to be for the round that's on, and no longer than the round has lasted. What's at stake is one number in `/data/maze.json`.
- **Two screens showing the maze each roll their own marble,** and the first to say it's home counts. In one house with one TV that's rare.
- **The marbles go through each other.** In passages one marble wide, whoever was in front could block the other for the whole race.

## Consequences
- With guests here a Nunchuk does nothing, as everywhere else. A laptop's keys still play, and no best time is kept.
- A lockdown shuts it with the rest of the wall.
- A Pico with the older program says how it's tilted twice a second when Z isn't held, which is too slow to play by. It sends faster in the game once it has fetched the new one. The stick is quick with either.
