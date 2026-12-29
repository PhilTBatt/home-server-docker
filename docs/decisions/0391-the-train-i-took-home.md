# 0391. The train I took home

- Date: 2026-12-29
- Status: accepted

## Context
The lock-screen train followed only the way out, because nothing told the hub which train he took home. Phil asked for it on the way home too, with a tap.

## Options considered
- **Guess it** from the time his phone leaves work or the first train to go: no tap, but the hub has no way to see him leave work, and trains home are close together, so it would often follow the wrong one.
- **A button on the widget**: fewest taps, but a widget has room for one train, and the one he's on is often the one that has just left.
- **A button by each train home on Travel** (chosen, Claude's pick): a tap on the widget's train opens it, then one tap picks the train, one that left in the last 20 minutes included.

## Decision
`GET /trains/home` lists the trains home and which he's on, and `POST /trains/home` picks one or takes it back. The pick goes through the same following as the way out, so a cancelled train moves him to the next. It's also the change watch's and the commute log's tap. Guests see nothing and can't pick.

## Confidence and the case against
Confident in the following, which is the way out's own code. The case against is that it's two taps every evening, and a day without them has no train on the lock screen.

## Consequences
The pick is kept in memory, so restarting the API forgets it. It lasts till the train is due in, and is for that day only, with the small hours counted as the day before.
