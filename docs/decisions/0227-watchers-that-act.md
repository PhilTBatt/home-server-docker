# 0227. Watchers that act

- Date: 2026-12-08
- Status: proposed

## Context
The hub's watchers wait for one thing (a download finishing, free disk space falling, qBittorrent or Jellyfin answering again) and send Phil's phone one notification when it happens. Phil wants them to do something too, with any tool: "when the download finishes, put it on the wall" (2 Dec, "perfect yes"). Doing something means Jarvis running a tool while Phil may not be there, which is what do-it-later (record 0223) already does, with its yes rules.

## Options considered
- The hub running the action itself: not chosen. The hub has no Claude and none of Jarvis's yes rules, and each kind of action would need its own code in the hub.
- A new path in Jarvis for watchers: not chosen. It would repeat do-it-later's checks (guest, bedtime, the yes rules, quoting the words as an earlier request).
- The watcher's `then` becoming a do-it-later due at once when it fires: chosen. Everything do-it-later does applies, and nothing new runs without Claude and the yes rules.

## Decision
With `WATCHERS_ACT=on` (off by default, needs `WATCHERS` and `REMINDERS_LATER`), a watcher can carry `then`, Phil's words for what to do, up to 200 characters of plain words and never anything that could be a token. Jarvis asks Phil's yes before adding one, quoting `then` in full and flagging what looks like a web address. When the watcher fires, the hub sets `then` as an `ask` reminder due at once, once, with the hub's own fixed line for what happened (built from the watch, never from what it read), so Claude knows what "it" is; the phone's notification says whether it was set or why not, without promising Jarvis will do it, since do-it-later's own rules (mode, guest mode, `JARVIS_LATER`) still decide. With it off, a watcher with `then` is refused.

## Confidence and the case against
Fairly sure. The strongest case against is that the action happens later than the yes, in a situation Phil may not foresee: a download finishing at 3am could put something on the wall while he sleeps. Do-it-later's own rules cover that (never at bedtime or in guest mode, dropped if over 10 minutes late, a big action asks again when it fires), and the yes question says it'll be done when it happens.

## Consequences
Any watcher kind added later can act with no more code. Train watches don't take `then` yet. Watchers are still kept in memory only, so one with `then` is lost if the API restarts, like any watcher.
