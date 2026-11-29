# 0115. Phone alerts that aren't urgent are sent together

- Date: 2026-11-29
- Status: accepted

## Context
Phil asked for a notification manager: urgent alerts straight away, the rest batched. Every alert the API sends goes through `sendToNtfy` in `api/src/modules/notify/notifier.ts`, and bedtime (record 0068) already holds what isn't marked `urgent` until the morning, in memory only, because deal alerts must never be written down. Batching changes when Phil's phone hears things all day, not only at night, so it gets a record.

## Options considered
What goes straight:
- **Only what's marked `urgent`** (finding the phone, a cancelled train, an urgent reminder), as bedtime does: not chosen. Priority 4 alerts (a deal at high priority, an auction ending soon, an item expiring in a day or less) would wait half an hour.
- **`urgent`, ntfy priority 4 or 5, anything with a sequence ID, and anything marked `unbatched`**: chosen (`goesStraight` in `batch.ts`). A sequence ID means ntfy may replace or clear that message later (reminders, their snoozes, watchers), which a batch would break, and a reminder is about its time. `unbatched` marks what's already a batch or time-bound: the daily summary, the deal digest, train alerts (a delay heard 30 minutes late is no use, marked in `trainAlertSender`), the server's problem and all-clear alerts (`notificationFor`: a problem heard half an hour late is no use either), both spend warnings (record 0114; their sequence ID already sent them straight, and the mark says so on purpose, so dropping the ID wouldn't batch the 100% one) and the batch itself.

What a batch says:
- **Each alert's title and message**, as bedtime's morning message does: not chosen. Keeping them across a restart would write deal listings to disk.
- **Each alert's title and its London time**: chosen, at most 50 lines and 3,500 bytes (ntfy turns a message over 4,096 bytes into a file: docs.ntfy.sh/publish), then "And N more.". Titles are the hub's own words with Phil's names in them (a deal search, a watcher), never a listing.

A restart:
- **Memory only**, like bedtime: not chosen. A batch can be four hours long.
- **`api/data/notify/held.jsonl`** (mode 600, `/data/notify/` in the container): chosen. One line per title and time, and a count past 200; never the message, the link or the topic. Due ones are sent when the API starts.

With bedtime: bedtime's gate is asked first, so during bedtime everything that isn't urgent is bedtime's as before (bedtime still holds a spend warning or a problem alert: unbatched isn't urgent). A batch that comes due in bedtime isn't handed over: the batcher waits while the mode is bedtime, so its titles stay in `held.jsonl` and survive a restart (bedtime's own hold is memory only, so a batch handed to it would lose its titles in one), and it goes, through `sendPastBatch`, within 30 seconds of bedtime ending, just after bedtime's own message. Batching never lets anything out early.

## Decision
With `NOTIFY_BATCH=on` (off by default; not a switch chore, so the runner's list doesn't change), alerts that don't go straight are held and sent as one message, "Phone alerts: 3 held", when the oldest has waited `NOTIFY_BATCH_MINUTES` (5 to 240, 30 unless set), checked every 30 seconds. `GET /notify/held` (the hub's token, never the wall's), MCP `get_held_notifications` and Jarvis's hub tool of the same name give the minutes, the count, up to 50 titles and when they'll go.

## Confidence and the case against
High that nothing changes with it off and that bedtime still holds until the morning; medium on the list of what goes straight, which is Claude's pick.

The case against:
- **Titles only lose detail.** A batched alert's message and link are gone for good: it was never sent on its own, so ntfy's history has only the batch's titles, and Phil opens the hub (the deal page, the watchers, the expiry list) for the rest. Sending messages too would mean keeping them in memory only, and losing the batch in a restart.
- **A crash between the send and the save repeats a batch.** If the API stops after ntfy took a batch but before `held.jsonl` is emptied, the same batch goes again when it starts.
- **Phil's names are written to disk.** A deal search's or watcher's name now sits in `held.jsonl` for up to four hours; the listings never do.
- **The list of what goes straight is in code.** A sender that should be timely but isn't urgent, priority 4 or marked `unbatched` will wait; each new sender needs that thought.
- **Train alerts and server problems never batch**, even a platform change at priority 3 or a Wi-Fi reconnect count. Both marks are tested (`trainAlertSender`, `notificationFor`).

## Consequences
- With it off, `batchWith` is never set, nothing is read or written in `/data/notify/`, `GET /notify/held` is a 404, and every alert goes as before.
- Logs hold counts, tags, priorities and times only, never a title, a message or the topic.
- Holding urgent alerts, priority 4 or 5, or anything with a sequence ID, or writing a message body down, needs its own decision.
