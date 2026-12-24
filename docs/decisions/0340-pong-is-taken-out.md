# 0340. Pong is taken out

- Date: 2026-12-24
- Status: accepted

## Context
Record 0128 put Pong on the wall, with two phones as controllers. It isn't wanted any more. Left in, it kept a way in that nothing else has: four routes that skip the hub's token and check a seat cookie themselves, and one more read for the wall's token. Every list of open routes, every wall test and the settings list carried it.

## Options considered
- **Leave it, off.** No work. But the open routes stay in `app.ts`'s hook for a game nobody plays, and each new look of the wall has to draw it. Not chosen.
- **Take out the pages and keep the routes.** Half a thing: routes with nothing to call them. Not chosen.
- **Take all of it out. Chosen.** The phone's page, the wall's part, the routes, the seat cookie, the game's own code and tests, and the `WALL_GAMES` setting. What's being played on Steam and Xbox (`api/src/modules/games/now.ts`), the game card and the rest of the games pages aren't Pong and stay as they are.
- **The setting's old line: add it to the built-in list, or just stop reading it. The second, chosen.** `builtInHub` is for parts that are always there now, and its line says "built in now", which would be untrue of something removed. The hub reads only the names it knows and the server check only looks for lines stuck together, so a name on no list is ignored by both. A test keeps it that way.

## Decision
Pong is removed whole. `WALL_GAMES` is on no list and read by nothing, so a line left for it in `api/.env` does nothing and stops nothing, whatever it says. This replaces record 0128.

## Confidence and the case against
Sure. The case against:
- **A guest's game is gone.** It was the only thing a guest's phone could do on the wall. Nothing replaces it; a new game with seats would need its own decision, as 0128 said.
- **The leftover line is silent.** The hub doesn't say the line can go, as it does for built-in names. Saying so would mean a second list of dead names for one setting. Accepted: the line is harmless.

## Consequences
- No route opens on a seat cookie. The routes that need no credential are logging in and out, a screen's pairing and its logout, and with Claude's pages on, a page's address.
- The wall's token reads one route fewer, and the wall's picture never has a `games` key.
- The phone's Settings page and the switch chores no longer list the setting.
