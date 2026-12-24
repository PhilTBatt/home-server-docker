# 0324. The wall's token may say which tab is up

- Date: 2026-12-23
- Status: proposed

## Context
A page on the wall has tabs now, and one can be picked on the TV itself with its remote, a finger or a hand. Until now a screen only read, apart from the count of pages opened (record 0306), so the hub wouldn't know: the page would fall back to its first tab after two minutes, and next tab by voice or from the phone would start from the wrong one.

## Options considered
- Keep it on the screen: the wall's token still changes nothing, but the hub, Jarvis, the phone and every other screen disagree with the TV.
- Let the wall's token open pages: far more than this needs. A lost token could put any page up in a room with guests in it.
- Take a tab only, of the page that's already up: chosen.

## Decision
`POST /wall/opened` takes `{ page, tab }` from the wall's token alone. The page must be the one that's open now, or `home` with nothing open, and the tab one of its own. A tab guests don't get is refused while they're here, lockdown refuses it whole, it's never counted, and there are at most 60 a minute, apart from the 20 pages that count.

## Confidence and the case against
High. The case against is that the wall's token has never been able to change anything, which was easy to reason about. What it can do now is change which part of an open page shows, for two minutes, to a room that can already see that page.

## Consequences
Everything that asks what's up gets the same answer. A page kept up stays kept, on the tab that was picked. A slideshow is taken over by a pick, as it is by opening a page. The wall's token still can't open or close a page, read one that's shut, or say anything to Jarvis.
