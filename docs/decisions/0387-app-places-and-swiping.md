# 0387. The phone app has the same nine places as the TV, and you swipe between them

- Date: 2026-12-29
- Status: accepted

## Context
The app had four tabs at the bottom, and most pages were behind tiles on Home or rows on More. The TV now has nine places along its top, so one thing was in two different parts of the house on the two screens. I tried layouts as pictures and picked this one.

## Options considered
- **Nine places along the top, swiping between them, and a bar with Home, Inbox, Jarvis and Menu** (chosen): the same map as the TV, and the Menu shows the lot.
- **Four tabs as they were, drawn again**: less to learn, but Travel and Workshop stay two taps away.
- **Only the Menu, with no row**: more room, but nothing says where I am or what's beside it.

For what Home shows:
- **A tile for everything**: what it was, and too much to take in.
- **One line of what needs me, a few live tiles, then the rest** (chosen).

## Decision
A place is a page of its own, so Back from one leaves the app, and Back from a page inside one goes up to it. A swipe back from a page inside does the same as Back. The inbox counts what the TV's does, from the same routes. The app may do nothing new: a row in the inbox opens a page. Jarvis still listens only while a button is held. There's no switch: undoing the batch puts the old app back.

## Confidence and the case against
Fairly sure of the layout, since I picked it from pictures. The case against is that nine names don't fit across a phone, so three or four are out of sight until I swipe the row or open the Menu. Trains, bins and parcels also lose their own tiles on Home: the next train is in the top, bins and parcels are in the inbox when they need me, and all three are in their places.

## Consequences
- A new page needs a place, a small picture and a line for when nothing's live (`hub/place-map.js`).
- With `WALL` off there's no inbox count and no live words on the tops, and Home keeps its old tiles.
- The pictures are drawn on the phone. They're drawn once and kept still, and only an open top moves.
