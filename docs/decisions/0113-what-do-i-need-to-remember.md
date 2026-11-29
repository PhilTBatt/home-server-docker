# 0113. What do I need to remember?

- Date: 2026-11-29
- Status: accepted

## Context
Round 8's Remember board draws "What do I need to remember?" as a full wall page: the reminders laid out by day (today, tomorrow, this week), the next one due glowing, and the notes waiting for the brain drifting as fireflies. Phil decided on 28 Nov to build the round 8 boards as drawn, and he can drop any of them. The wall already shows a reminder's words: the next three reminders due within a day are in `GET /wall` (cut to 28 characters), for the orbit's item, the reminder card and the countdown ring. This page shows a week of them, so more of Phil's own words reach the room, and a new page shows to anyone in it, guests included, so it's security-sensitive in the same way as `wallReads` (CLAUDE.md).

## Options considered
The reminders' words:
- **Times and "a reminder" only, always**: not chosen. The wall already shows reminder words outside guest mode, and a page of times alone doesn't answer the question.
- **Words outside guest mode, times only in guest mode**: chosen. Each reminder's words are cut to 40 characters (code points, so an emoji is never split), with control and hidden characters taken out, and in guest mode every reminder is "A reminder" with its time; the API leaves the words out, so a guest's screen never gets them. `WALL_PRIVATE_PAGES` can still hide the whole page from guests.

The notes:
- **The notes' titles as the fireflies' words, as the board draws them**: not chosen. The API never reads a note (CLAUDE.md), titles reach the wall only on the brain page, from Jarvis's own summary and only while it's open, and the fireflies get a count and days only, since every paired screen reads the wall.
- **The fireflies' own count and days, as "A note from yesterday"**: chosen. The page reuses the same read as the fireflies (`inboxDays`, with `MEMORY_INBOX` and `WALL_NOTES` on), at most six lights, and says how many are waiting.

When the page's details are given:
- **Whenever asked**, like the reminder card: not chosen. A week of reminders is more than the wall's picture carries.
- **Only while the page is open** (`openOnlyPages`), like the network, the weather and the GitHub page: chosen.

Its words:
- **"show me my reminders" stays the reminder card's**: not chosen. Phil's words for the page include it.
- **The page takes "show me my reminders" from the card while it's on** (`takesWordsFrom` and `wordsNow` in `pages.ts`): chosen. With it off, with `REMINDERS` off, or while the page is private just now (guest mode with `remember` on `WALL_PRIVATE_PAGES`), the card keeps them, so the words still open something a guest may see. "what do i need to remember" becomes a code word with `JARVIS_WALL_PAGES` set, so said on its own it opens the page and Jarvis says it's on the wall, rather than reading the reminders out; said with more ("what do I need to remember for the trip?") it's Claude's as before.

Claude's picks, each easy to change: the switch `WALL_REMEMBER` (`off` or `on`, needs `REMINDERS`, quietly off without it); five reminders a column, the rest counted; anything more than a week away counted as later; timed mode switches left out; a reminder that went off and wasn't done or snoozed stays on today.

## Decision
With `WALL_REMEMBER=on` and `REMINDERS=on`, the wall has a "What to remember" page (`remember`), opened by "what do I need to remember", "show me my reminders" and "show me what I need to remember", showing the hub's reminders by London day with their words (times only in guest mode) and the brain inbox's notes as fireflies with their days only. Its details are given only while it's open.

## Confidence and the case against
High that it shows only what it says; medium on the layout with very long reminders, which wrap to two lines.

The case against:
- **A week of Phil's reminders on the wall outside guest mode.** Anyone in the room sees them while the page is open, as they already see the next one. Guest mode and `WALL_PRIVATE_PAGES` are the answers, and guest mode only works with `MODES` on.
- **A spoken question becomes a code word.** With `JARVIS_WALL_PAGES` set, "what do I need to remember?" on its own puts the page up instead of Jarvis answering out loud.
- **The fireflies don't say what a note is.** The board's fireflies carry the notes' words; these carry only when each came, so the page answers "how much is waiting", not "what".

## Consequences
- With it off, or with `REMINDERS` off, the wall, its page list, the map of maps and Jarvis's words are as before.
- The hub's fixture in `hub/wall-remember.test.js` is `rememberPage()`'s own output, pinned by `remember.test.ts`, which also checks every page's keys and types; the wall clears the page's words when it closes.
- Giving the page a note's title, a reminder's words in guest mode, or its details while it's shut needs its own decision.
