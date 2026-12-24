# 0320. When to leave for something in the calendar

- Date: 2026-12-23
- Status: accepted

## Context
Phil wants the wall to say when to leave for anything in his calendar at a place he's saved, not only for his train, and to draw the way he went last time. That joins two private things, his calendar and his trail, and record 0165 says the trail has one reader.

## Options considered
- **A routing service**: real directions and times, but it's a new outside connection that would be told where he lives and where he's going. Not chosen.
- **The straight line only**: nothing to learn, and often wrong by a third. Kept as the fallback, always said as "about".
- **His own past walks** (chosen): the trail already knows how long he takes. The middle of the last five leaves out the night he ran late.
- **Finding the place from the event's address**: needs a look-up service. Not chosen: he gives a saved place its own words instead, in the file only he writes.

## Decision
An event is matched to a saved place by the place's name or its `words`. The walk is the middle of his last five walks there from home, from the trail; with fewer than two, the straight line times 1.3 at 80 metres a minute, marked as a guess. The trail is still read only by the location module and `daymap/`, which hands out minutes, metres and a shape with no coordinates, scale or place in it.

There's no switch: it only works with `LOCATION` and `GOOGLE_CALENDAR` on, and those are his to turn off. It shows on Leave now, Home and the calendar, never in guest mode or at bedtime, and doesn't come up when he's out. It never buzzes the phone. A train and an event at once: the one to leave for sooner.

## Confidence and the case against
Fairly sure of the sums, less of real life: the phone's positions can be sparse, and none of this has met his real trail. The case against is the wall itself: anyone in the room when he isn't in guest mode sees where he's going, when the house will be empty and roughly the shape of the walk. He's chosen that for his own TV; guest mode hides it.

## Consequences
Football, the dentist and anything else at a saved place get a leave time by adding a few words to a file. An old copy of the API refuses a places file with `words` in it, so going back past this means taking them out again. Directions, street names, and places he hasn't saved stay out of reach.
