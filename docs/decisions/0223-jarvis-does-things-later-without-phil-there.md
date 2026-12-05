# 0223. Jarvis does things later, without Phil there

- Date: 2026-12-05
- Status: proposed

## Context
Phil wants any action on a delay, at a time or when he gets home, by voice or typed: "stop the music in 30 minutes", "at 11, put the wall on standby", "when I'm home, put the music on and show tomorrow's trains". That's new: something Jarvis does unasked, later, when Phil may not be in the room, from words kept on disk. Text Claude has read (a web page, an email, a calendar title) must never be able to schedule something, since it would then run with nobody watching. Phil decided on 4 Dec that setting one asks him for a yes every time.

## Options considered
- A new kind of hub reminder, `ask`, beside `reminder`, `mode`, `office` and `home`: chosen (the planning chat's pick, D29 A). The hub already keeps reminders through a restart, knows when he gets home (who's home's arrivals, as `home` uses), feeds due ones to Jarvis and lists them on the app's Reminders card, so it gets those for free. The kind carries his words and either a time or `home: true`.
- Jarvis's own store and tool, no API change (D29 B): not chosen. It would need its own page, cancel and restart handling, and couldn't wait for him to get home without asking the hub anyway.
- Jarvis's code spotting "in 30 minutes" in what he said: not chosen. It would misfire on "what's at 8:20?", and Claude already turns his words into a time.
- No yes when setting, like plain reminders: not chosen, Phil's decision. A reminder only says words; this one acts.

## Decision
Behind `REMINDERS_LATER` in `api/.env` (needs `REMINDERS`) and `JARVIS_LATER` in `jarvis/.env` (needs `JARVIS_REMINDERS` and `JARVIS_HUB_ACTIONS`), both off by default. Claude sets one with the MCP tool `set_later` (Phil's words, and `at` or `home`), which Jarvis's `needsHubYes` always asks about, whatever `JARVIS_REMINDER_YES` and `JARVIS_MUSIC_YES` say, and which asks in Claude Code's `.claude/settings.json`. The hub refuses one in guest mode, with a repeat, urgent or timer, past 10 at once, and for home while who's home is off. When it's due the hub sends nothing to the phone; it puts it in Jarvis's feed marked `ask`, with when he asked. Jarvis's code asks Claude to do it then as if Phil had just asked, quoting his words as his own earlier request and saying when he asked, so the usual yes rules apply again and a big action still asks (unanswered, it isn't done). The question is marked as made by Jarvis's code, so a "can't" stays off the can't-do list. It runs only in normal, coding and gaming mode (and away, for one that waited for him to get home); never in guest mode or bedtime, and not when Jarvis is off, or busy for over 10 minutes after it was due (the hub drops one over 10 minutes late itself), in which case a line says so and it's gone. Snoozing one is refused: cancel it and set a new one. It shows in `get_reminders` (kind `ask`), on the app's Reminders card with a Cancel button, goes in Jarvis's journal so "undo that" asks Claude to cancel it, and is on the privacy page ("Things to do later"), where forgetting cancels them all. With `REMINDERS_LATER` off, any kept from before are dropped, never done, when they come due.

## Confidence and the case against
Medium. The case against: a yes for every "stop the music in 30 minutes" is friction, and Phil may say yes without reading. If he does, a lure set from a page (the question flags a web address) runs later, though Claude is told to do only what the quoted words ask and every tool that needs a yes asks again then. Dropping one when Jarvis is busy or in bedtime is conservative: "at 11, put the wall on standby" said before bedtime at half ten won't run. And who's home counts a quiet phone waking up as an arrival, so a when-I'm-home one can go off early, as `home` reminders can.

## Consequences
Phil can schedule any action Claude could do for him, at a time or when he gets home, from the room, the keyboard or the phone. reminders.json now holds his words for these requests (it already held reminder text); old files load as before. Watchers that act and routines (D40, D17) can reuse the rule: a yes to set, and Claude asked again at the time with the yes rules applying then.
