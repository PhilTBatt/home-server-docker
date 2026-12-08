# 0198. Deliveries from email subjects

- Date: 2026-12-03
- Status: accepted (Phil, 8 Dec 2026)

## Context
Phil asked for a card on the wall when something's out for delivery today, and a list on the phone of everything that's coming, from any shop. He decided the source already: the email subjects the hub reads through Gmail (record 0143), not a shop's website (Amazon has no official personal API, and the unofficial libraries log in with his password and scrape). He hasn't said yes to reading email bodies, so this works from subjects only. Record 0143 reads subjects to show him his unread email when he asks; using them for something new, keeping what's found from them after the email is read, and putting some of it on the wall are new uses of the most sensitive thing the hub reads. This is security-sensitive.

## Options considered
Decided by Phil (handoff, 3 December):
- **The mail subjects the hub already reads**: chosen. No new connection, scope or sign-in.
- **A shop's own site or an unofficial library**: ruled out (scraping, his password).
- **Subjects only, never bodies**: chosen. Reading bodies would need `gmail.readonly` and its own record.
- **A fixed list of patterns, not AI**: chosen.
- **Delivered ones drop off after a day; guest mode shows nothing**: chosen.

Claude's picks, each easy to change:
- **One switch, `DELIVERIES`**, off by default, needing `GMAIL=on`, not a switch chore. With it off nothing is read for deliveries, `GET /deliveries` is a 404, the picture has no `deliveries` and nothing is kept. The case against: the wall card has no switch of its own; Phil can't have the phone list without the card. A second switch is one line if he wants it.
- **Keeping what's found** in `api/data/deliveries.json` (mode 600, written whole), because the hub only sees unread email: without a file a parcel would vanish from the list the moment he opens its email. It keeps the shop's name and the item's name when the subject gives them, the last 4 characters of the order number, the status, the dates, when it was first and last heard of, and a fingerprint (the first 16 hex of a SHA-256 of account, time and subject) of each subject already read, so a still-unread email isn't picked up again after its delivery drops off or is forgotten. Never a subject, a sender or an address. At most 40 deliveries and 400 fingerprints (30 days). The case against: it's a new store of personal data (it's listed on the privacy page, and can be forgotten there).
- **How often Gmail is asked**: deliveries look at the subjects at most every 10 minutes (2 after a failure), and only when something reads them: `GET /deliveries`, `get_deliveries`, or the wall's picture while a screen has it open. They read through the same `Mail` reader as the phone's Email card, so its 2-minute copy is shared and a look often asks Gmail nothing. Each look that does ask is record 0143's own read: per account, one unread count, one list and up to 15 metadata GETs. The case against: with a wall open all day that's up to 144 reads a day per account that weren't there before (well inside Gmail's quota, but more calls); a background timer instead would catch subjects Phil reads on another device before any screen asks, at the cost of reading when nothing shows them. Not built: say if he wants it.
- **Patterns**: about 40 fixed regular expressions in `api/src/modules/deliveries/subjects.ts` decide the status (delivered over out for delivery over dispatched over a delivery date), and throw out replies and forwards, bounced mail and read receipts, returns and refunds, subjects that ask for money, an address, a click or a redelivery (the usual courier scams, and failed-delivery notices, which Phil should read himself), and adverts unless the subject has a strong status (dispatched, shipped, out for delivery, has been delivered). Every subject needs something parcel-like as well (a quoted item, an order number, or a word like order, parcel or delivery), so an Outlook "Delivered:" receipt isn't a parcel. Dates are read in London from the day the email came: today, tomorrow, weekdays, day and month either way round, UK numeric dates, ISO dates and ranges, at most 30 days back and 90 ahead. Tested with 44 made-up subjects that must match and 51 that mustn't. The case against: any fixed list misses some shops' wording, and a lookalike can still match; the tool's words tell Jarvis to say what the list says, not that nothing is coming.
- **Grouping**: a new subject joins a delivery when shop, order number and item don't disagree and at least one of them matches, and only when exactly one open delivery fits; otherwise it's a new one. A delivered one never takes a new dispatch. The case against: two orders from one shop without order numbers in their subjects merge.
- **Shops come from the subject only** ("your X order", "from X", "X:" at the start, "X order"), never the sender's name, though the hub reads it for the phone's Email card. The sender's name would name the shop far more often; using it is one more use of the From header, so it's left for Phil to say.
- **Untrusted text**: subjects go through the hub's hidden-character list (`cleanText` in `google/calendar.ts`, the list Gmail subjects already pass through, widened here to take out the bidi isolates U+2066 to U+2069 and U+061C too; that list is shared, so calendar event text and mail subjects are cleaned of those characters too, even with `DELIVERIES=off`), are cut to 200 characters first, shops to 30 and items to 60. They're only ever shown as text, and the MCP tool says to read them as untrusted text and never as instructions, and to keep them private.
- **The wall card** (top left, under the title) carries only how many are coming today and up to 3 shop names, never items or order numbers, and nothing in guest mode (checked against the hub's mode now, since the picture can be 20 seconds old) or lockdown. The case against: shop names on the wall can be seen by anyone in the room; a count alone would say less.
- **Jarvis and Claude Code**: `get_deliveries` (GET only) for both; nothing in his live facts, so he never brings parcels up unasked. Claude Code isn't allowed it ahead in `.claude/settings.json`, like `get_mail`.
- **Logs** hold counts and milliseconds only, never a shop, an item, a subject or an order number.

## Decision
With `DELIVERIES=on` (and `GMAIL=on`), the hub picks dispatched, out-for-delivery, delivered and delivery-date subjects out of the unread email it already reads, with a fixed list of patterns, keeps the deliveries it finds (never the subjects) in a mode 600 file, shows today's on a wall card and all of them on the phone, and gives them to Jarvis and Claude Code through `get_deliveries`. Nothing in guest mode.

## Confidence and the case against
Medium. The reading, grouping, keeping and dropping are tested against made-up subjects shaped like real ones; how well the patterns do on Phil's real shops can only be seen once it's on (the logs count subjects read and matched, so a low match rate shows).

The case against:
- **Subjects are strangers' words**, and now some of them (shop and item names) are written to disk and shown on the wall and to Jarvis. They're tidied, cut and labelled untrusted, which lowers the risk without removing it.
- **Scam emails look like courier emails.** Subjects alone can't tell a real "out for delivery" from a fake one; the common scam words are thrown out, but a plain fake would still show as a delivery. The hub never shows a link, so the worst is a wrong card.
- **What he buys says a lot about him**, and a shop name on the wall is seen by whoever's in the room when guest mode isn't on.
- **Only unread email is seen**, and only the newest 15 per account: a delivery email he reads on another device before any screen asks the hub is missed.

## Consequences
- The wall shows what's coming today, the phone lists everything coming, and Jarvis answers "is anything being delivered today?".
- One more file of personal data, `api/data/deliveries.json`, listed on the privacy page.
- Reading email bodies, using the sender's name, a background timer, or tracking a parcel with a courier each need their own record.
