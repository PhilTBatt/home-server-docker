# 0114. Jarvis warns about his API spend

- Date: 2026-11-29
- Status: accepted

## Context
Phil, in the ideas chat: the spend watcher "sounds useful and fairly easy to implement". The queue's words: it "tracks API credit spend from the logs he already keeps, warns at limits he sets." Jarvis's answer log (`jarvis/data/answers.jsonl`, with `JARVIS_LOG=on`) already holds each answer's `costUsd`, and each look-up's numbers, `costEstimateUsd` and `by` among them; the look-up log (`look-ups.jsonl`, with `JARVIS_WEB_LOG=on`) holds the same look-up numbers again. Neither is rotated. Until now Jarvis only told the hub things for the wall (his activity, his switches, the brain's summary); sending a warning to Phil's phone is something new he does unasked, so it gets a record.

## Options considered
Where the totals come from:
- **Both logs**: not chosen. A look-up is in both, with no shared id, so adding both counts it twice.
- **The answer log alone**: chosen. It has every answer and every look-up; `JARVIS_SPEND` needs `JARVIS_LOG=on`.
- **Look-ups by Claude Code counted too**: not chosen. They run on the plan's token (`JARVIS_WEB_TOKEN`), so their `costEstimateUsd` isn't API credit; only `by: "api"` look-ups count.

Where the warning is decided and worded:
- **The API works out the limits**: not chosen. The limits are Jarvis's settings and the log is his, so he decides when one is crossed.
- **Jarvis decides, the API words and sends it**: chosen. His post to `POST /spend` carries the totals, the limits and at most one `warn` (`day` or `month`, 80 or 100); the API builds the ntfy message from those numbers alone and sends it through `sendToNtfy`, so bedtime holds it, and posts `spend.warned`. A failed send is a 502, and Jarvis marks a warning sent only once the hub took it, keeping that in `jarvis/data/spend-warned.json` so a restart doesn't repeat it. The API also remembers which date or month and percent it last sent for each period, in memory and in `/data/spend/sent.json` (mode 600), and answers a repeat with 200 without sending it again, so a post Jarvis gave up on (he waits 20 seconds, longer than the API's 10 for ntfy) or a lost `spend-warned.json` never reaches the phone twice. Both sides keep the limit next to each sent percent, so raising a limit mid-period lets a warning at the new limit go out.

What a limit does:
- **Stop or refuse answers past the limit**: not chosen. That would be a separate decision.
- **Warn only**: chosen, and said in every warning.

Claude's picks, each easy to change: the API switch `SPEND` (a new module, so a 404 while off); 80% and 100%, once each per London day or month, the day's first; a jump past both sends only the 100% one; the week has no limit; totals posted every 5 minutes and after each logged line; stale after 15 minutes; limits in US dollars, at most 100000, two decimal places; the event `spend.warned {percent}`, audience `owner`.

## Decision
With `JARVIS_SPEND=on` and `SPEND=on`, Jarvis adds up his API spend from his answer log for today, this week and this month (London time), rebuilt from the log on start, tells the hub the totals for `GET /spend` and `get_spend`, and once per period at 80% and 100% of `JARVIS_SPEND_DAY` or `JARVIS_SPEND_MONTH` has the hub send Phil's phone a warning and post `spend.warned` (owner). He never stops answering because of a limit.

## Confidence and the case against
High that the totals match the log, and that nothing but numbers goes to the hub; medium that they match the bill.

The case against:
- **The totals are a floor, not the bill.** The small checks around a spoken question (the turn check, the when check, the look-or-chat check) and brain questions aren't in the answer log, and nothing spent outside Jarvis is seen. Anthropic's console is the real number, and the warnings come late by however much those add up to.
- **A warning, not a stop.** A runaway chat can go past the limit; the phone hears about it, and Jarvis carries on. Blocking would need its own decision.
- **Jarvis sends something to the phone unasked.** It's one message a period at most per threshold, worded by the API from numbers, and bedtime still holds it.
- **The log is read in full on each start.** It's never rotated, so his start-up read grows with it, a line at a time.
- **A new event kind.** `spend.warned` is `owner` only, with the percent and nothing else, so it never reaches the wall. Its title says "a limit", not whether the day or the month: the feed takes counts only, so the phone's message is where that is said.
- **The numbers are trusted.** Anything holding the hub's token can post any totals, limits and warning to `POST /spend` and so word a warning to the phone (from numbers alone) and set what `GET /spend` shows. The hub's token can already do far more, so the API checks the shape and range only, not that the numbers match a log.
- **A crash between the send and the save repeats a warning.** If the API sends to ntfy and stops before writing `sent.json`, Jarvis's next try sends it again.

## Consequences
- With either switch off, Jarvis, the API, the wall and the MCP output are as before, apart from the new `get_spend` tool existing (a 404 while off) and `JARVIS_SPEND` on the switches page.
- If the API restarts, `GET /spend` is `null` until Jarvis next tells it; while Jarvis isn't running the hub's day and week can be from an earlier date.
- Making a limit block or refuse answers, counting another log, giving the event the dollars, or adding a limit for the week needs its own decision.
