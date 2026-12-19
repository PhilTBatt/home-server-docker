# 0303. Recent on the phone keeps what Jarvis heard and answered for a day, in the hub's memory

- Date: 2026-12-19
- Status: accepted by Claude for Phil to change

## Context
Phil asked for a Recent button where he talks to Jarvis on the phone: a sheet, in time order, of what Jarvis heard him say, what he answered and what he did, with Put it back on anything that can go back. Until now the hub kept his words only while a phone question was being answered (ten minutes, record 0078), and what Jarvis changed without any words (the changes list, a day). Recent keeps his words on purpose, and his answers, so it needs its own record.

## Options considered
What it covers:
- **His own chat, in the room, typed and from the phone**: chosen. What he heard is about Jarvis, not about the phone, and a sheet that leaves out the room would miss most of the day.
- **Only questions asked from the phone**: not chosen. It would be the talk sheet's last answer kept longer, and the room is where he talks most.

What isn't kept:
- A guest chat, anything while the hub is in guest mode, and a voice that isn't Phil's when voice ID is on. Questions his own code makes up (a routine's step, a reminder he asked about later, putting something back) aren't his words.
- The words of an answer made from outside words (mail, the calendar, a web page, a look-up, anything his code marks as someone else's words). The line says only that it was one. Outside text stays where it came from rather than in a new store.
- Sound and photos: only words. His own set phrases aren't kept as words; what they changed is on the changes list.

Where it's kept:
- **The hub's memory**: chosen. It's the store the phone already reads, Jarvis already tells it what he changed, and a restart of Jarvis loses nothing. A restart of the API empties it, which the privacy page says.
- **A file**: not chosen. A day of his words and Jarvis's answers on disk, where a backup would take them too, is more than a sheet for the last day needs.
- **Jarvis's memory, read through the hub**: not chosen. He restarts more often than the hub, and the hub would still need a route.

Put it back:
- **The changes list as it is**: chosen. `GET /recent` puts the changes module's list beside the words in time order, and the button is the same `POST /changes/:id/back`, so there's one undo list.
- **A second list in Recent**: not chosen. Two lists would disagree.

## Decision
`TALK` on the hub and Jarvis following it, with no switch of its own: it costs nothing and opens no door that talking from the phone didn't. Only Jarvis's own token puts things on it (so it needs `JARVIS_API_TOKEN`), only the phone's login reads or clears it, and the wall's credential, the hub's token and Jarvis's are refused. The newest 40, at most 1,000 characters of his words and 4,000 of each answer, 60,000 in all, kept a day. Guest mode refuses anything new and hides what's there at once, on the hub and on the sheet; a lockdown empties it. It's on "What the hub knows about me", where Forget empties it, and the sheet has Clear Recent. Logs hold ids, where it was said and counts, never words. The sheet puts every word in as text.

## Confidence and the case against
High that nothing is kept from a guest chat or in guest mode, that the wall and the tokens can't read it, and that it's gone after a day, a Forget, a lockdown or a restart of the API: tests hold each.

The case against:
- Anyone holding his phone's login can read a day of what he said, which they couldn't before. The changes list and the inbox are the same, but those hold less of his own words.
- Leaving out answers made from outside words means "what's in my email?" shows no answer. Keeping them would be handier, and only his login reads the sheet.
- A restart of the API loses the day. A file would keep it, at the cost of his words on disk.
- A lockdown empties it the first time anything asks, not at the instant of the lock. Nothing can read it in between, but the words are in memory until then.

## Consequences
- A later reader of Recent (Claude, a wall page, the MCP server) needs a new record: today nothing but his login can see it.
- Keeping it past a restart needs a new record and a file mode 600 through `saveAtomically`.
- Anything else that wants "what was said" should read Recent through his login rather than keep its own copy.
