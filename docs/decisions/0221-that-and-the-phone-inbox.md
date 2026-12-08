# 0221. "That" and the phone inbox

- Date: 2026-12-05
- Status: accepted (Phil, 8 Dec 2026)

## Context
Phil wants "put that on the wall", "send that to my phone" and "save that to the brain", with "that" meaning the last thing Jarvis gave him. Jarvis reaches the phone today only by answering its own requests, so sending needs a way in. The hub's ntfy goes through the public ntfy.sh server, so an answer sent that way would leave the house. The inbox is a new store of personal text (his answers can hold his trains, mail subjects, calendar and anything a look-up found), and a ntfy buzz is an outside connection used in a new way.

## Options considered
- ntfy with the answer in it: not chosen (Phil's decision, 4 Dec). The text would go through ntfy.sh.
- A small inbox on the hub's phone page, with a ntfy buzz of fixed words only ("Something from Jarvis is waiting"): chosen. The words stay on the server and the tailnet; ntfy.sh learns only that something is waiting.
- "That" as his last answer only: chosen to start. A page or card he put up could follow later.
- "That" as the spoken headline (`JARVIS_SHORT_SPOKEN`): not chosen. Phil wants the whole answer on his phone, not the short line.
- Claude's `send_to_phone` with no yes, like setting a reminder: not chosen. Typed "send that to my phone" goes to Claude, and Claude may have read a web page, mail or feed in the same chat that asks it to send words to Phil's phone, where they'd look like they came from Jarvis. So it asks every time, like the other hub actions, showing the start of the words. His code's spoken word needs no yes: it can only ever send his own last answer, and only when Phil says so.

## Decision
With `PHONE_INBOX=on` (api, off by default), `POST /inbox` (the hub's or Jarvis's token) keeps an item in `api/data/phone-inbox.json` (mode 600): the newest 20, 4000 characters each and 40,000 in all, for 7 days; the phone's From Jarvis card shows them as plain text and clears them (with a yes), and the privacy page lists and forgets them. Each item buzzes the phone at most once a minute with the fixed `inboxBuzz` words, never any of the text. Guest mode refuses sending and hides the list. With `JARVIS_THAT=on` (off by default), Jarvis keeps his last whole answer in memory for an hour (never a guest chat's), and the three spoken code words send it to the wall as a private card, to the inbox, or to the brain's inbox as a note marked as information, never instructions. Logs hold ids, senders and counts only.

## Confidence and the case against
Fairly sure of the inbox and the fixed buzz; that's what Phil chose. Less sure of the yes on `send_to_phone`: typing "send that to my phone" and then yes is one step more than he may want, and the strongest case against is that the inbox only shows words to Phil himself, in plain text, with nothing to tap. If it's a nuisance, a later patch could drop the yes unless outside text was read in the chat, as look-ups after outside text do. The case against keeping the inbox at all is that it's another copy of his answers on disk; it's small, short-lived, mode 600 and forgettable from the phone.

## Consequences
Anything that wants to put words on Phil's phone without ntfy.sh can use `POST /inbox`. "That" can grow to cover the last card or page later without changing the inbox. ntfy must never carry the inbox's words: a test fails if any of the text reaches the buzz.
