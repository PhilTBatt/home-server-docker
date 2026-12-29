# 0390. My train on the lock screen

- Date: 2026-12-29
- Status: accepted

## Context
Phil asked for his live train on the lock screen while he's on the way: platform, how late, the next stop, when he arrives and his change. It should start by itself when the hub knows he's travelling, or with a tap, never show old news as new, and hide with guests or in a lockdown.

## Options considered
- **A service that runs the whole journey**, asking every minute with the screen off: always right to the minute, but it keeps the phone awake for an hour a day to update a screen nobody's looking at.
- **The widget's own asks** (chosen, Claude's pick): the same `GET /widget`, every minute or two while he's travelling, only while the phone's awake. Picking the phone up asks at once, so what's read is a second or two old. A notification that hasn't been renewed for ten minutes takes itself away, whatever has happened to the app.
- On Android 16 and later it asks to be a [Live Update](https://developer.android.com/develop/ui/views/notifications/live-update), which puts it at the top of the lock screen and a few letters by the clock. Before that it's an ordinary silent notification.
- **When it starts**: when the hub says so, from what it already knows (`hisTrain` in `trains/my-train.ts`): "On my way" was tapped on the hub's page, or his phone was seen leaving after the leave-now buzz. No new button.

## Decision
`GET /widget` has `ride` while he's travelling on his own train: the next stop, when he arrives, how far along and his change. The app shows it as a notification, and hub and app both drop it for guests, a lockdown or an ended login.

## Confidence and the case against
Confident in what it says and when it goes, which is tested; less in how Android 16 draws it, which hasn't been seen on a phone. The case against is that the hub follows him by itself only on the way out: nothing tells it which train he took home. And `ride` names stations, which nothing else in that answer does, so where he is on the line is on his lock screen for whoever picks the phone up. Android's own "hide sensitive content on the lock screen" hides it.

## Consequences
While he's travelling the hub asks Realtime Trains where his train is, at most every 3 minutes, from the same day's allowance as its own pages. Where the timetable says a train should be is never shown as where it is: with nothing seen, the next stop is left out. Swiped away, it stays away for that train.
