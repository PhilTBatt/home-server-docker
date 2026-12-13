# 0235. Jarvis sends the hub his volumes, for the Settings page only

- Date: 2026-12-09
- Status: proposed

## Context
The Settings page (record 0232) showed Jarvis's three volumes as a sentence, "Kept by Jarvis, who doesn't tell the hub", because the hub was never told them. Phil asked for the numbers (8 Dec): "it would be good if he could display it, he can change it after all can't he? Can't be that much more dangerous right?" Showing them means Jarvis sending the hub something he hasn't sent before, so it gets a record. The risk was agreed to be low: three loudness numbers and whether quiet mode is on say almost nothing about Phil.

## Options considered
- Add the numbers to what he already posts to `POST /wall/jarvis/switches`: not chosen. That route's values must be lower-case words, the wall's switches page and `GET /settings` (which Jarvis's token reads) are built from that list, and a hub older than Jarvis would refuse the whole post, switches and all.
- Have the hub ask Jarvis: not possible. Nothing on the hub can reach into Jarvis; he only ever calls out.
- Read `jarvis/data/volumes.json` from the API: not chosen. The API has no business in Jarvis's folder, and the file doesn't hold what a default works out to.
- A small route of its own, checked strictly, kept in memory, read by the Settings page alone: chosen.
- Which switch: reuse `JARVIS_VOLUMES` and `JARVIS_WALL`, or a new one. A new one, `JARVIS_VOLUMES_SHOWN`, was chosen: with the two existing switches already on, reusing them would have started Jarvis sending something new the moment the patch was applied, which is exactly what "off by default" is there to stop. The hub side has no new switch: it takes the numbers only while `SETTINGS_GENERAL` is on, the page being the only thing that reads them.

## Decision
- `JARVIS_VOLUMES_SHOWN` in `jarvis/.env`, off unless set; it needs `JARVIS_VOLUMES` and `JARVIS_WALL`. Off, Jarvis sends nothing new and the page reads word for word as before.
- On, he posts `{"volumes": {"voice", "alarm", "reminders", "quiet", "defaults"}}` to `POST /wall/jarvis/volumes`: the three levels as they play now (what he'd say to "what's your volume", so quiet mode is already applied), whether quiet mode is on, and which of the three he's never been told to change. He sends when he starts, straight after each change, and every 5 minutes.
- Only Jarvis's own token may post (record 0182). The hub's token, the phone's login and the wall's token are refused. This is stricter than his switches, which the hub's token may also post: it means Claude Code, which holds the hub's token, can't put numbers on the page.
- The hub takes exactly those five fields (three whole numbers from 0 to 100, one true-or-false, and a list drawn from the three names) and refuses anything else whole. It keeps the last numbers in memory only, for 15 minutes, then forgets them; nothing is written to disk.
- Only `GET /settings/general` is given them, which is the phone's login and the hub's token, never in guest mode. There is no route that reads them back, and the wall's switches page, the How Jarvis works page and the Switches page are not given them; a test fails if that wiring changes.
- The page shows a number only while the switches Jarvis posts say `JARVIS_VOLUMES_SHOWN` is on, with how long ago he sent it. Old or never-sent numbers are said to be not known, never shown as current.
- The volumes are still changed by voice only. Nothing here changes one.
- Logs: the hub logs that they changed and how many are defaults; Jarvis prints a reason when the hub won't take them. Neither holds a level.

These were my picks, not discussed with Phil: the new switch rather than reusing the two existing ones; no second switch on the hub; Jarvis's own token only; sending the levels as they play now rather than as set; "(his default)" and "in quiet mode" as the words; 15 minutes and 5 minutes, copied from his switches.

## Confidence and the case against
Fairly sure. The case against:
1. One more switch for Phil to set, for something he already said yes to. Reusing `JARVIS_VOLUMES` would have shown the numbers with no step at all.
2. Jarvis's own token only: if `JARVIS_API_TOKEN` isn't set, the numbers never arrive and the only sign is a line in Jarvis's window. His switches don't have that rule.
3. The hub has no switch of its own for this: a hub with `SETTINGS_GENERAL` already on gains a route that takes numbers from Jarvis's token without a new line in `api/.env`. Nothing arrives until Jarvis's switch is on, and with the page off the route is a 404.
4. Sending the levels as they play means that in quiet mode the page shows 25 and not the 60 underneath. It matches what Jarvis says aloud, but Phil may have wanted both.
5. The numbers do say a little: a low voice level late at night, or quiet mode on, hints that someone is asleep or has company. Anyone who can read the page can already read office days, which say more.

## Consequences
- A fourth thing Jarvis posts about himself (after what he's doing, his switches and the brain's summary), each on its own route.
- If the music's volume or the wall's speaker level is ever wanted on the page, that is a new field here and a change to the strict check on both sides, on purpose.
- Changing a volume from the page would be a different decision: today only Phil's voice changes one (record 0218).
