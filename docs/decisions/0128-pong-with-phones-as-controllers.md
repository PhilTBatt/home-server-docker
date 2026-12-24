# 0128. Pong on the wall, with phones as controllers

- Date: 2026-11-29
- Status: replaced by 0340

## Context
Ideas doc 85: two phones pair with a code, the way a screen does, and play Pong on the wall, tilting to move their paddles. The wand (record 0104) already reads a phone's tilt and sends it to the hub. But the wand needs the hub's login, and a guest playing Pong mustn't get that. So this is a new kind of access, a phone that may play and do nothing else, and it needs a decision.

## Options considered
- **The wand's own routes, with the hub's login on both phones.** No new access at all. But the second player is often a guest, and the hub's login opens everything. Not chosen.
- **The wall's pairing as it is: the phone shows a code, and Phil types it on his phone.** That's exactly how a screen pairs (record 0086), with Phil confirming each one. But it means typing a code for every player, his own phone too, and the wall can't confirm anything, since its token never posts. Not chosen.
- **The wall shows the code, and a phone types it in. Chosen.** Only the hub's token can start a game, so a code exists only once Phil has started one. The code is shown on the wall while the game waits for players, and it goes once both seats are taken. It's 6 digits, lasts at most 5 minutes, and is replaced after 5 wrong tries. Fifteen wrong tries in one game end the game. Joining takes only a JSON body, so another site's page can't do it in a browser, and with `LOGIN_GUARD` on it works only over https, like pairing.
- **A seat cookie, game only, ended with the game. Chosen.** The phone gets `game_seat`: 32 random bytes as hex, HttpOnly, SameSite Strict, at most an hour. The hub keeps only its SHA-256, in memory. `app.ts`'s hook lets exactly four routes through without the hub's token (join, me, aim, leave), and those check the seat themselves. No other route looks at the cookie, so a seat can't read the wall, the events or anything else, and the hub's login isn't a seat either. When the game ends, every seat is dropped: someone wins, a phone leaves, a phone is quiet for 30 seconds, nobody joins in 5 minutes, 20 minutes pass, or Phil ends it.
- **The wall reads the game through one route beside `wallReads`. Chosen.** `GET /wall/pong` is a long poll like the wand's. It carries the code only while the game waits. The wall's token is let through for it whether or not `WALL_GAMES` is on, so with it off the wall gets the plugin's 404, never a 401 that would send it back to pairing.
- **The physics on the hub, not on the wall or the phones. Chosen.** The ball, the paddles and the score live in one place, so two phones can't disagree. The hub works it out 30 times a second only while a game is on, but wakes the wall only for a serve, a bounce off a paddle or the top or bottom, a point, a change of state, and paddle moves at most 10 times a second. The wall draws the newest state on one canvas and runs the ball on by itself (straight, off the top and bottom) for up to 5 seconds between answers.
- **Two players, first to five.** No computer player, and no third phone. Spectators just watch the wall.

## Decision
With `WALL_GAMES=on`, Phil starts a game with the hub's token, the wall shows a 6-digit code, and up to two phones join with it. Each gets a seat cookie that reaches only the game's own four routes and ends when the game does. The wall's token reads the game through `GET /wall/pong` only.

## Confidence and the case against
Fairly sure about the access. The tests pin it: a seat gets a 401 everywhere but its own routes, the wall's token can't start, read through the hub's routes or end a game, and a seat gets a 401 once the game is over. Less sure about how it plays on Wi-Fi.

The case against:
- **Anyone who can see the wall can join.** A guest in the room can type the code. That's the point. Someone on the LAN or tailnet who can't see the wall has to guess: at most 15 tries in a game against one 6-digit code, so about 1 in 67,000. Winning a seat only lets them move a paddle.
- **A seat is a new way in with no token.** Four routes skip the hub's token and check the cookie themselves. A mistake there would let a request through. The routes are few and small, `gameOpenRoutes` is the only list, and the app-level test tries a seat on the hub's other routes.
- **The wall's token reads the code.** Anyone holding the wall's token, or a paired screen's cookie, can read the code from anywhere on the LAN or tailnet and join. They can already see everything the wall shows, and all they gain is a paddle.
- **Anyone on the network can end a waiting game.** Fifteen wrong codes in one game end it, so someone guessing (or just sending junk) can stop a game before it starts. Accepted: it costs Phil a restart, and the cap is what keeps guessing at about 1 in 67,000.
- **Guests' phones and Caddy's certificate.** A guest's phone doesn't trust Caddy's own certificate. It has to accept the browser's warning to reach `https://hub.home`, and a browser may not share the tilt there. Sliding a finger always works.
- **Lag.** The ball's real position is on the hub, so a slow phone feels its paddle late. Plain HTTP kept up with the wand at 30 moves a second (record 0104). If Pong feels slow, the fix is the websocket that record already allows for.
- **The projector's weak chip.** One canvas, drawn only while the ball is in play, with the rest of the wall hidden and its animations paused, is the cheapest way to show it. That hasn't been measured on the projector itself.

## Consequences
- Another game is another kind in `api/src/modules/games/` with its own routes in `gameOpenRoutes`. A seat that can do more than play, or a game that reads anything of Phil's, needs its own decision.
- The wall's token reads one more route, `GET /wall/pong`, which shows only a game's state and, while it waits, its code.
- With `WALL_GAMES=off` every game route is a 404, the wall's picture has no `games` key, so the wall never asks for the game, and nothing else changes.
