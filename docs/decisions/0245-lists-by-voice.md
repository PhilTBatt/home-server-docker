# 0245. Lists by voice

- Date: 2026-12-14
- Status: proposed

## Context
"Add milk to the shopping list" went to Claude, who had nowhere to put it but a reminder or a note. A shopping list is new personal data for the hub to keep, written by voice, by the phone and by Claude's tools, and read back aloud and by Claude, so what's kept, who may change it and what happens in guest mode all needed deciding before any of it was built.

## Options considered
- **A kind of reminder:** not chosen. Every reader of reminders (timers, the remember page, the morning, goodnight, the phone card, `get_reminders`) would have had to skip it, as countdowns found (record 0199).
- **Notes in the brain:** not chosen. A list is ticked off item by item from the phone, and the brain's inbox is write-only from the hub.
- **Its own small module, one file, modelled on the shared things (record 0229):** chosen.
- **One list only:** not chosen, because named lists cost one field in the file and one path part in the routes. They're capped (5 lists, 50 things each), and a named list goes when its last thing does, so they can't pile up.
- **"Milk and eggs" as one thing:** not chosen. A list is ticked off one thing at a time, and Whisper writes several things with commas and "and". The cost is that "and" always splits, so "salt and vinegar crisps" becomes two things, which Phil can tick off and retype on the phone; up to five at once, more goes to Claude. A part after the first that begins with an instruction's word ("Put the bins out and add bin bags to the list") sends the whole sentence to Claude, so half a sentence is never added.
- **Who may write:** the shared things take only the phone's login because they're outside text. A list is Phil's own words, said or typed, so Jarvis's token and the hub's may add and remove as well as read: the code words and Claude's tools need them. The wall's cookie and every other token get nothing.
- **Jarvis's token clearing a list:** allowed, since his code word needs it. The hub can't tell a confirmed clear from an unconfirmed one, so the confirming is Jarvis's: his code word only clears when it's said twice within 30 seconds, and Claude's `clear_list` asks Phil's yes every time. The worst a stolen Jarvis token does here is empty or fill a shopping list.
- **A yes for Claude adding one thing:** not chosen, following countdowns and reminders (`set_countdown`, `set_reminder`): one thing on a list sends nothing, is seen on the phone and is undone in one step. Claude Code asks for all three, like every action, and isn't allowed `get_lists` ahead.
- **A yes for Claude taking one thing off:** chosen after the fresh review of 14 December, following `cancel_reminder` and `cancel_countdown`. With no yes, a page Claude had just read could have emptied a list one thing at a time; every other tool that deletes asks first.
- **A new list started by a spoken name:** not chosen, after the same review. Any misheard name ("the shop in list") started a list, and "what's on the guest list?" read one instead of going to Claude. By voice only the shopping list and lists that already have something on them are used; for any other name Jarvis says he has no such list. A new list is started by Claude's `add_to_list` (asked in other words, such as "start a diy list") or by Claude Code. The phone's box adds only to lists that are there.
- **Confirming a clear with a spoken yes, as lockdown does:** not chosen for now. Lockdown's yes lives in the chat's own state with a timer and typed-input rules; saying the words twice needs none of that and guards the same mishearing.
- **Ticked things kept and struck through:** not chosen. Ticking off removes; nothing is kept that isn't on a list.
- **A card or a wall page of its own:** not chosen (Phil's rule of 14 December). It's a section of the phone's Reminders card.

## Decision
`LISTS=on` (hub, off by default, changed at the desk) keeps up to 5 lists of up to 50 things in `api/data/lists.json`, and `JARVIS_LISTS=on` (Jarvis, off by default, needs `JARVIS_HUB_TOOLS=on`) gives the spoken words. The phone's login, the hub's token and Jarvis's token read, add, remove and clear; nobody else does anything.

What's stored: each list's name (1 to 3 lower-case words, 24 characters; `shopping` is the one with no name), and each thing's id, words (hidden characters out, spaces collapsed, cut to 80 characters) and when it was added. What never is: who added it, what was ticked off, anything said that wasn't the thing itself, or anything in the log beyond ids, counts and yes or no.

In guest mode a read gives no lists, marked `guest`, and every change is refused; Jarvis's code words say only that it isn't available and ask the hub nothing.

## Confidence and the case against
Fairly confident in the store and the routes, which copy a pattern that's been reviewed. Less sure of the matching: "add X to the Y list" with any Y is still caught by the words, so "add Dave to the guest list" gets "I don't have a guest list" rather than Claude, unless there is one. The strongest case against the whole design is that Jarvis's token can now write personal data with no yes, which the shared things refused; the answer is that these are Phil's words, capped and cleaned, and that anything Claude reads back is labelled as data, but a web page that talks Claude into `add_to_list` can put up to 80 characters of its choosing on the phone, and only the tool's description stands in the way.

## Consequences
Lists are on the privacy page with a count and a forget. Anything that later reads the lists (search, the morning, the wall) must treat the words as data and decide its own guest rule. A second person's lists, sharing a list, quantities or ticked history each need their own decision.
