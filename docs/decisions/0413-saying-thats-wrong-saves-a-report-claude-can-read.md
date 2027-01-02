# 0413. Saying "that's wrong" saves a report Claude can read

- Date: 2027-01-01
- Status: proposed

## Context
When something goes wrong in the room, a chat with Claude later has to ask what was on the wall, what was said and when, and Phil has to remember. The hub knows most of that at the time, and has forgotten it by the time anyone asks. Claude's page (record 0368) shows errors, but not what Phil was doing.

## Options considered
For what sets one off:
- **His words or a button** (chosen): he decides what leaves the house, one report at a time.
- **The hub saving one by itself whenever something fails**: it would miss what only he can see, and send words off the server that he never chose to send.

For how it gets to Claude:
- **A file through `host/look.sh`, like everything else on the page** (chosen): the same check for secrets, and nothing new open to the internet. It can take 5 minutes.
- **The page asking the hub**: at once, but the hub's token would sit in a public container.

For the last few minutes:
- **Held in the hub's memory until he says so** (chosen): most of it is never written down.
- **Reading Jarvis's own log afterwards**: it's all there already, but the hub can't read it, and it holds outside words that would have to be picked out again.

For "that's wrong" said by itself:
- **It saves a report** (chosen): one short line he'll remember. With a correction after it ("that's wrong, it's Tuesday") it still goes to Claude.
- **Only "report a fault"**: no mix-up with an answer he disagrees with, but it's a phrase to remember at the moment something's annoying.

## Decision
`FAULT_REPORTS`, off by default, since it puts what Phil said in his house on Claude's page. While it's on, Jarvis tells the hub each thing asked and answered, and the hub holds the last half hour in memory. Saying "that's wrong", or the button in the app, writes one report: his words, the pages up, those turns, what happened, what failed and the newest patch. Words from outside the house and email turns are left out and marked, and so are Claude's answers for the rest of a chat in which he's read any. The newest 20 are kept for 7 days. Guest mode and a lockdown stop all of it.

The picture of the wall goes with a report only while `bash host/look.sh picture on` is running, so it has no second switch.

## Confidence and the case against
Fairly high. It's been tried on a pretend hub and not on the server.

The case against: what Phil asks Jarvis at home is more private than anything else on that page, and the check for secrets only knows what's in the settings files and what looks like a code or an address. A name, or something personal said out loud, goes through as it is. What stands between is that he chooses each report and can delete it, though what Claude has already read is in that chat for good.

The other case against: after an answer that's simply wrong, "that's wrong" now saves a report where Claude would have tried again.

## Consequences
- After one look at the calendar or the web, a report has what Phil asked in that chat but not Claude's answers, until a new chat. That's less to go on, and the price of never passing on someone else's words by accident.
- A report deleted on the phone is gone from Claude's page within 5 minutes, not at once.
- While it's on, Jarvis sends the hub something after nearly every turn. It's small, never waited for, and a hub that's away only costs the report those turns.
- A new thing Jarvis reads out from outside has to be marked as outside, or it lands in a report.
- A new fact in a report needs its line in `host/look-words.py`, or Claude never sees it.
