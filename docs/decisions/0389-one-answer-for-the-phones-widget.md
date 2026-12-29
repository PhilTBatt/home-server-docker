# 0389. One answer for the phone's widget

- Date: 2026-12-29
- Status: accepted

## Context
The app's home screen widget shows his next train and what's on today. A home screen is the least private place the hub has shown either: anyone holding or looking at the phone sees it without opening anything. The train the hub's own pages show comes from `trains/my-train.ts`, which no route hands to the phone except in finished words for the wall.

## Options considered
- **The routes there already** (`/trains`, `/trains/leave`, `/office-days`, `/calendar`, `/reminders`, `/mode`, `/lockdown`): nothing new on the server, but seven asks each time, a second copy in Kotlin of which train is his, and no way home, since `/trains` only knows the way out. And the phone would hold everything first and decide itself what to hide.
- **`GET /wall/look/home`**, which the phone's login may read: right about his train, but in sentences, with no platform to draw.
- **One new read, `GET /widget`** (chosen, Claude's pick): his train from the same reader as Home and Good morning, what's left of today and the first thing tomorrow, whether to hide everything, and how soon to ask again.

## Decision
`GET /widget` (`api/src/modules/widget/`) answers the phone's own login only: not the hub's token, Jarvis's or the wall's. With guests on or in a lockdown it reads nothing and says only that it's hidden, and it asks both again after its reads, so guests who arrive in between get nothing. It says where nothing is: no station, no address, no place of an event. It never asks for the train's live position, which costs Realtime Trains reads.

## Confidence and the case against
Confident in what it hides, which is tested through the whole app. The case against is that it's a new route for one screen, where the rule is to reuse. It also trusts the phone to ask: a widget on a phone that's asleep keeps the last picture until it's next picked up, so guests who arrive while it lies face up see what was there until it asks again: at once if it was due while the phone slept, and otherwise within nine minutes of the last time, which it shows.

## Consequences
The phone holds one small answer, in the app's private folder, and drops it when the login ends. What the widget may ever show is decided on the server, in TypeScript.
