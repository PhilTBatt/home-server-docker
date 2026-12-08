# 0183. Cards Claude Code and Jarvis write, drawn by the hub on the wall and the phone

- Date: 2026-12-02
- Status: accepted (Phil, 8 Dec 2026)

## Context
Record 0111 let Jarvis lay out the hub's own cards (`show_cards`) and said anything Jarvis writes for the wall needs its own decision. Phil wants more than the hub's cards: a shopping list from a note, a chart he described, a checklist, a quiz from a lesson, a countdown, steps for a how-to, put up by Claude Code or Jarvis on the wall (the projector or the TV) and in the phone app, with taps going back to whoever sent it. Patch 172 settled the format (one envelope, a card built from up to 6 parts of 13 fixed types, strict plain text, a fit budget of 14 lines a column) and patch 171 gave Jarvis his own token, so the hub knows who's asking. This record is for wiring it up: what Claude may now put in front of everyone in the room, and what a tap may do.

## Options considered
- **Cards from fixed types** (a "list card", a "chart card", a "quiz card", each a whole template): not chosen. Easy to check, but most asks mix two things (a number with the list under it, a chart with a note), so it would either grow a type for every mix or force two cards.
- **Cards built from parts** (Claude sends only data in a fixed shape; the hub's own code draws each part, one Preact component per part on the wall and a small plain drawing on the phone): chosen. Phil liked "templates the AI fills in". Claude never writes markup, styles or code that the wall runs, every string is plain text by pattern, and the hub checks what a schema can't (rows match columns, the quiz's answer exists, it fits).
- **Sandboxed pages** (Claude writes the HTML, shown in a locked box): not for this patch. More powerful and much harder to make safe; patch 175 brings them behind their own switch and record.
- **Phone only, no wall**: not chosen. The wall is where Phil wanted them, and its guest and private rules already exist.

## Decision
Behind `CANVAS` (the routes), `MCP_CANVAS` (Claude Code's tools) and `JARVIS_CANVAS` (Jarvis's tools and his rules text), all off by default. `POST /canvas` takes the hub's token as Claude Code and Jarvis's token as Jarvis, never a login or the wall's token; `from` must match the token. Cards only, with no picture parts yet. A wall card opens a page of its own, `canvas`, for its seconds; it has no words and can't be opened by name. The guards:
- **Strict format**: the route's schema under the API's strict validation, then the format's own checks, refusing in plain words that name the field and the rule, never the value.
- **Plain text**: every string by the format's patterns (no tags, entities, markdown, links, control or hidden characters), drawn only as text.
- **Fit budget**: 14 lines a column, each part counted as the wall draws it (172's `linesOf`, wide letters by their width); the wall draws a card that still comes out too tall a step smaller, never below 18 pixels, and under Jarvis's caption it either shrinks a card drawn at full size or draws a smaller-stepped card smaller again to clear the caption, never under 18 pixels.
- **Per-sender ids**: each sender's own 6 newest cards; the same id replaces only that sender's card.
- **Rate limit**: 10 cards a minute from each sender.
- **Private in guest mode**: a private card is refused in guest mode, private cards are left out of the phone and the wall when the mode turns guest (a private card already on the wall is hidden from every wall within a second, through the page view's own private-page rule, and dropped by the wall itself when its picture says guest), and `WALL_PRIVATE_PAGES=canvas` shuts the wall to cards in guest mode.
- **Taps are answers, not permission**: a tick, pick, button or step goes to `POST /canvas/answer` from the wall's token (only for the card it's showing) or a login (only phone cards), is checked against the card (the hub works out a quiz answer's `right` itself), and is kept for the card's sender only, who reads it with `get_wall_answers` when asked. Nothing acts on an answer by itself, and the tools and both rule texts say a tap is never a yes.
- **Memory only**: nothing on disk; logs hold ids, counts, part types, senders and fixed words.

## Confidence and the case against
High that with the switches off nothing changes, and that nothing Claude sends runs as code on the wall. High that the fit budget fits: every part is counted as the wall draws it (a table's wrapped cells, a checklist's long items, a quiz's tallest question answered or not, a step's heading, text and list, number or chart, a number whose unit and change need their own line, a picture's caption), and in headless Chrome at 1280 by 720 the fullest card the format allows of every part, in one and two columns, came out at most 490 of the box's 540 pixels at full size in ordinary words and in capitals, with no smaller step, Jarvis's caption up or not. Medium for other fonts: a wider screen font or rows of unusually wide letters can still need the smaller steps, which take a card down to 18 pixels; in the rehearsal every such card then fitted, above the caption too.

The case against:
- **Anyone in the room sees what Claude writes.** Guests, family and whoever is visiting read the wall. `private` and guest mode only work if Claude marks a card private and the mode is set; a card about something personal sent as not private shows to everyone.
- **A steered Claude can put misleading words on the wall within the format.** Text from an email, a web page or a note can talk Claude into a card that says something false or alarming, in plain text and in the hub's own trusted-looking style. The format stops markup and links, not untrue sentences. The skill and Jarvis's rules say outside text is data, but that's an instruction, not a lock.
- **The wall's token can now post.** Until now it only read. It can post exactly one thing, an answer to the card on the wall now, while `CANVAS` is on; a stolen wall token could tick boxes or pick quiz answers on that card, which the sender then reads.
- **Taps look like consent.** A button that says "Restart it" invites a sender to treat the tap as a yes. The hub can't know what a button means; only the texts tell Claude not to.
- **Memory only means answers vanish on restart**, so a sender asking later may find nothing.

## Consequences
- Claude Code and Jarvis can show real data in many shapes without anyone writing wall code, and a new part type is a change to the format, the checks, both texts, a component and the phone's drawing together.
- Pictures (patch 174) and pages (patch 175) extend this route with their own switches and records.
- Anything that would let an answer start, change or buy something needs its own decision, and so does keeping cards or answers on disk.
