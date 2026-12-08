# 0155. The deal watcher's page, and a slot for a wider deals feed

- Date: 2026-11-30
- Status: accepted (Phil, 8 Dec 2026)

## Context
Phil asked for "a deals section so it can show me any good deal on the market": on the wall and in the app, what the watcher is watching, the price history, the best price now, and "worth it?" against each item's normal price. Two things stand in the way. eBay's agreement has clauses against using its data to suggest or model prices and against deriving average prices, which is why the watcher keeps no record of prices over time (records 0019 and 0021), and with `DEALS_SEEN=memory` nothing from eBay may be written to disk (record 0017). And "any good deal on the market" needs a wider source than his own searches: Phil chose to find an official UK deals feed whose terms allow it and to prepare for it behind a switch (answer 13, B). This is security-sensitive: the wall gains a page with eBay's prices on it, Claude and Jarvis gain a tool, and a new file is written.

## Options considered
Price history:
- **A history of eBay's asking prices, kept in memory**: not chosen. It stays off disk, but it's still a record of eBay's prices over time, which records 0019 and 0021 turned down for the terms, not only for the disk.
- **The same, on disk**: not chosen. It breaks record 0017's declaration.
- **A history of Phil's own guide prices** (his "normal price" for each search), noted whenever he changes one in his search list: chosen. They're his own numbers in his own file, so nothing from eBay is kept or modelled. Record 0019 named this as possible later ("price history from my own notes of prices").

Worth it:
- **Against each search's own `guidePrice`**: chosen, the same comparison as the alerts, Best now and the digest (record 0021). Great means at least `greatPercent` under; under means at or under; over means over.
- **Against an average of the current matches**: not chosen (record 0021).

The wider feed (checked on 30 November 2026, not legal advice):
- **HotUKDeals' RSS feed**: already one of the watcher's sources (record 0028), but its terms say nothing about feeds or automated access either way, and they limit content to "contractual and intended use". That's not "clearly allows", so it isn't used for the wider feed. Phil can still give the watcher HotUKDeals searches for the words he cares about, as before.
- **Latest Deals**: no feed or API in its terms, and nothing about automated access.
- **TechRadar's deals feeds (Future plc)**: Future's terms ban robots and other automatic devices, and don't mention feeds.
- **DealNews**: US only.
- **Affiliate product feeds (Awin and the like)**: official, but they need a publisher account with a website.
- So no feed passed, and per the brief only the slot is built: the page says plainly that no feed is connected yet and why, and the routes carry a `wide` part saying so. No new outside address, no switch for a reader that doesn't exist (record 0019: a switch that should never be flipped is clutter).

## Decision
`DEALS_PAGE` (off unless set, needs `DEALS=on`) adds:
- `GET /deals/page`: one row for each switched-on search: its name, part type, source, matches, the cheapest current match whose price is known (in pence with postage, never an auction's bid or a listing whose option isn't known), how far under or over the guide price that is, the verdict, the guide price and its history. Never a listing's title, link, item number or anything about a seller.
- `GET /deals/ai/page` and the MCP tool `get_deal_page` (Jarvis's too): the same, but while `DEALS_AI=off` without any of eBay's prices or the verdicts worked out from them, so prices reach an AI only under that switch, as listings do.
- The wall's page `dealwatch`, "The deal watcher", only with `WALL_PREACT=on` as well, read only while it's open, with no rows at all in guest mode.
- The phone's "Worth it?" card on the Deals tab.
- `deals/guides.json` (mode 600, git-ignored with the rest of the folder): for each search in the list, up to 12 guide prices with the day each took effect (the search's `guideDate`, or the day the change was seen). A damaged file is never written over; the history is then kept in memory until the API restarts. Searches taken out of the list are forgotten.

## Confidence and the case against
Fairly confident (Claude's estimate). The case against:
- A guide price history is a much weaker "price history" than a real one: it shows how Phil's own idea of the price changed, not the market. That's the cost of reading eBay's terms cautiously; question 3 in `docs/deals.md` would settle it.
- Showing eBay's current prices on the wall widens who sees them (anyone in the room). It's the same data the phone already shows, trimmed to one price per search, and guests get nothing.
- Building only a slot for the wider feed means "any good deal on the market" isn't met yet. HotUKDeals' feed would fill it in a few lines if Phil reads its terms as allowing his own use.

## Consequences
- `docs/deals.md` gains "The watcher's page" and "Wider UK deals"; "Not built" keeps eBay price history.
- A later wider feed needs its own record: the feed, its terms, its address, and its own switch.
- `CLAUDE.md`'s line about not reading listing routes with `hub-get.sh` while `DEALS_AI=off` now covers `/deals/page` too.
