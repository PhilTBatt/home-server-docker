# 0210. Share my train: a link to Realtime Trains' own public page, sent from the phone

- Date: 2026-12-03
- Status: proposed

## Context
Phil wants one tap on his phone to send someone the train he's on, so they can see when he gets in. The hub already knows his train (On my way, `POST /trains/on-board`, and the train explorer's train on the wall, record 0206), but anything it sends outside, or any page it hosts for other people, would mean the hub reaching beyond the house or the tailnet. Realtime Trains (RTT) already has a public page for every train.

## Options considered
- A link to RTT's own public page for the train, sent by the phone's share sheet (chosen): the hub makes no new connection and hosts nothing for others; the person gets RTT's page, live, from RTT.
- A hub page others could open: needs the hub reachable from outside (it isn't, and shouldn't be) and would show the hub's own reads to strangers.
- Jarvis or the hub sending the link (ntfy, a message): a new thing Jarvis does unasked and a new outside send; the share sheet already does this better, with Phil picking who gets it.
- Words with the link (the station names, "arriving 08:51"): more useful, but they'd be the hub's words leaving the house; RTT's page says all of it.

## Decision
`TRAIN_SHARE` (off by default, needs `TRAIN_EXPLORER`) adds `GET /train-share/link`: the link `https://www.realtimetrains.co.uk/service/gb-nr:<identity>/<date>` (with `/detailed` unless `TRAIN_SHARE_VIEW=simple`), built only from RTT's train identity (a capital letter and five digits; the stand-in's own made-up shape with the stand-in on) and its date (a real date from yesterday to six days ahead), and checked against one fixed pattern before it's given out. The train is the one Phil named, else On my way's (named by the tap or the leave nudge, or the next train leaving after the tap, marked as a guess), else the explorer's train on the wall. The phone's Share my train card sends it with the Web Share API (fixed words "My train" and "Follow my train on Realtime Trains" and the link, nothing from the hub's reply), with Copy link and Open as fallbacks. Jarvis and Claude Code can read the link (`get_train_share_link`) but can't send it: they tell Phil to tap Share.

## Confidence and the case against
Fairly sure of the shape: `/service/gb-nr:P35195/2025-12-16/detailed` is a public RTT page address seen indexed, and the API's spec gives `identity` like `L01525`, the same shape. Not yet seen: an API identity opened as a page (no key yet), the simple form in use anywhere, and the page's content (RTT shows a browser check to the research tools). The case against: the link tells whoever gets it which train Phil is on, live, and they can pass it on; he chooses who, each time, but nothing can take it back once sent.

## Consequences
No new outside connection from the hub, so nothing new on the connections list; the phone opens RTT only if Phil taps Open. In guest mode his own train (On my way) is never used, only the wall's, which the room can already see. On my way's tap is kept in memory for sharing for three hours, the same London day, never on disk or in a log (logs hold the source, outcome and milliseconds only). Sending it by Jarvis, a page the hub hosts for others, or words beyond the fixed two would each need their own decision.
