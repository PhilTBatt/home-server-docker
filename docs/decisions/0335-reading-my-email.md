# 0335. Reading my email, with one wider Gmail permission

- Date: 2026-12-23
- Status: accepted

## Context
Two Gmail accounts are full of newsletters and adverts, with the few emails that matter somewhere underneath: a bill, a council letter, someone waiting for a reply. Record 0143 let the hub see only who wrote and the subject of the newest unread ones, and said a wider permission, reading bodies, labelling or sending would each need their own record. This is that record. Email is the most private thing the hub touches: password resets, bank letters and other people's words all arrive there. This is security-sensitive.

## Options considered
- **`gmail.modify`, asked for instead of `gmail.metadata`**: chosen. One permission that can search, read, archive, mark read and send, and that can't delete an email for good, make a filter or set up forwarding: Google refuses those whatever the hub's code does. Sending is needed for a reply he has read and pressed Send on, and there's no permission that archives and doesn't send.
- **Staying with `gmail.metadata`**: not chosen. It can't search, can't read an email and can't archive one, so it could only ever sort by subject, for unread email, fifteen at a time.
- **`gmail.readonly`**: not chosen. It could find what matters but not archive the rest or stop a newsletter, which is half of what's wanted, and it means signing in again a second time later.
- **`gmail.modify` beside `gmail.metadata`**: not possible. While a sign-in holds both, people report that Google keeps it to the narrower one, so the hub never asks for two and treats an account with both as the narrow one.
- **IMAP with an app password**: not chosen. An app password can do everything, deleting included, never runs out, and has to be typed and kept as a password.
- **Google's own Gmail MCP server**: not chosen now. It's made for an assistant that calls tools, which is what this keeps email away from. It may have to be, though: see the case against.

## Decision
One switch, `EMAIL_READER` (off unless `on`, needs `GMAIL=on`, changed only on the server). With it on, a Google sign-in asks for `gmail.modify` in place of `gmail.metadata`. With it off, everything is as record 0143 left it. The unread counts, the phone's Email card and deliveries work with either permission, whichever way the switch is, so signing in again breaks nothing and neither does switching off later. An account that still has the narrow one carries on as before and says what to press for the new parts.

What never happens:
- Nothing is deleted or put in the bin. The only labels the code can change are `INBOX` and `UNREAD`; any other is refused before Google is asked. Archiving is taking off `INBOX`, and can be undone for 30 days.
- Nothing is sent until he has seen that exact text on his phone and pressed Send. Sending is called from one place in the code, and an email whose answer from Google got lost is looked for in Sent, never sent again by itself.
- Nothing written in an email makes anything happen. Every change comes from his own tap.
- An email's words, its sender's name and subject included, never reach a chat that has tools, a notification, the wall, the log or the disk. Nor do they go to an online voice, which would keep them: an answer from an email is said by the voice on this server.

Who can call it: his phone, logged in, from the hub's own page. Jarvis's token gets only the few routes made for him (taking a question for Claude, how many matter, a line about each), and only from the server itself: the same request from the network, through Caddy, is refused. Whoever has that token on the server can still read email with it, by asking a question and taking the work for Claude, which comes with Jarvis being the one who asks Claude. The hub's own token, which Claude Code and scripts use, gets none from these routes, but it's also what logs a device in, so whoever has it can log in and be his phone. Signing a Google account in or out takes his login from the hub's own page, never a token.

How Claude reads it: Jarvis makes one plain request with no tools at all, and the answer is one fixed shape, checked strictly by Jarvis and again by the hub, and thrown away rather than mended when it's wrong. The hub still has no key for Claude.

What goes to Anthropic: for an email the hub's own rules can't place, the sender's name and domain, the subject, the date, the short piece of text Gmail shows in a list and up to three sentences the hub's own code picked out from further in; for the few that seem to matter, and one he asks about or answers, the words of the email. Sign-in codes, password resets and bank security messages never go, and neither do attachments.

Who else the hub talks to: a stranger's own address, only when he presses for it, and only in two cases. **Show pictures** fetches an email's pictures, which tells the sender the email was opened, when, and roughly from where. **Stop these** sends the standard one-press request to unsubscribe, only to a sender Gmail has proved and who signed the offer: anyone else is never contacted, since asking tells a spammer someone's there. Both go through one file that refuses any address in the house and follows no redirect.

What's kept: on the server, each email's id, what it was judged, its dates, one line about it, and a fingerprint of the sender (a different one for email Gmail couldn't prove came from them) that can't be turned back into an address; and the ids of the last 20 he opened and of the ones his reminders are about. The one exception is a sender he pressed Stop on, whose name and address stay so he can see it and undo it. Emails themselves are read when needed, held in memory for about ten minutes, and dropped at once in a lockdown. The hub's own code reads the whole of recent emails (the last 45 days, up to 3,000 an account) and of older ones that name a day still to come (up to 600), to find something that matters buried in a dull one: that stays on the server. The privacy page's Forget clears the lot.

All the calls to Gmail for this are in one file, `api/src/modules/email/gmail-box.ts`.

## Confidence and the case against
Good on what the code can and can't do: the tests run it against a pretend Gmail that has the same permissions, limits and failures, and that writes down anything trying to delete, bin or filter. Less sure of the real Gmail until the first sign-in: Google doesn't document some small things (which fields come back from a change, whether a batch says 200 or 204), so the code copes with either.

The case against:
- **`google/tokens.json` is now worth much more to a thief.** Before, whoever got into the API's container or that file could read who wrote to him. Now they could read every email, archive them, and send as him, until he signs out or takes the hub off his Google account. "Never sends by itself" is the hub's promise, not Google's: with this permission Google would let it. That's the price of the whole feature, and the reason to leave the switch off if it isn't used.
- **Google's own screen says it plainly**: "Read, compose, and send emails from your Gmail account".
- **Google may not want it done this way.** Its Workspace AI Tools Addendum of 21 December 2026, in force from 1 February 2027, wants tools driven by an AI to reach people's data through Google's own MCP server. It doesn't say whether one person's own project on ordinary Gmail counts, and its quota page speaks only of lower limits, which the hub keeps under anyway. That's why every Gmail call is in one file: moving would be one file's work.
- **Changing a Google password signs that account out**, the calendar with it, because the sign-in has Gmail in it. That was already so with `gmail.metadata`.
- **Private words leave the house.** What goes to Anthropic is less than an ordinary email assistant sends, and codes never go, but it's still pieces of other people's emails.
- **An email can be made to waste the hub's time.** It's read apart, for 5 seconds at most, so a thousand of them slow the sorting down but not the hub.
- **A clever email can still win a place on the list** by sounding important. It can't do anything else: Claude has no tools there, and the list is only something to read.

## Consequences
- Both accounts have to be signed out and in again once, and the wider permission ticked on Google's screen.
- Record 0143's limits (headers only, GETs only) still hold for the unread card and its two routes, whose code can ask for nothing else.
- Deleting, binning, filters, forwarding, attachments, or another Gmail permission each need their own record.
- A move to Google's MCP server, if it comes to that, replaces one file.
