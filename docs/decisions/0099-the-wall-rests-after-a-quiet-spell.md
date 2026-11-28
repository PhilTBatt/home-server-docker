# 0099. The wall rests after a quiet spell

- Date: 2026-11-28
- Status: accepted

## Context
The kept "standby" design from the wall designs of 28 Nov: when nobody's watching, the wall goes almost dark, with just Jarvis, dim and breathing, and the time. When someone comes back, light sweeps in and the orbit blooms back round him. On a projector black is no light at all, so a resting wall is also a darker room. The board listed three ways to wake it: "Hey Jarvis", the phone coming into the room "if the distance works", and a motion sensor "if you get one". The brief left how to tell nobody's watching to Claude, suggesting no speech or events for a while, or bedtime.

## Options considered
Chosen by Phil, 28 Nov: the standby page is kept, and build before buying (no sensor).

Claude's picks:
- **Nobody's watching means no sign of anyone for a set time:** chosen. A sign is anything the wall already hears about that usually means someone is there: Jarvis hearing, listening, thinking, looking something up, speaking or needing an answer, or reporting anything new; a page or card opening or closing; the remote's pointer moving; set-up mode opening or closing; the mode changing; music starting or stopping; the morning starting. The phase changing on the clock isn't one. A mode change can be a timed switch with nobody there, which wakes it once; that's accepted, since a mode changed by hand usually means someone's about.
- **Bedtime alone:** not chosen. Bedtime already has its own quiet look, and an empty room in the afternoon would stay lit.
- **The events feed as the signal:** not chosen as the only one. Most events (a reminder, a train change) happen whether or not anyone's there, and the wall would need the feed's reach rules on top of its own reads.
- **A motion sensor, or the phone's distance:** not chosen. Both need hardware or work that doesn't exist yet (the distance is a plan only).
- **Where it's decided:** each screen, from the picture and Jarvis's state it already reads. Nothing new goes to the hub or is stored.
- **Never resting:** during the morning, with a page or card open, while music plays, while a timer is in its last 3 minutes (when it takes the middle), in set-up mode, or while Jarvis is busy. The countdown ring round him stays while resting, so a reminder coming within the hour still shows.
- **A setting, off by default:** `WALL_STANDBY`, the quiet minutes from 5 to 120. Off, the wall never rests and nothing changes.
- **Waking:** the next sign wakes it. Jarvis, pages and the remote arrive at once; the mode, music and the morning come with the wall's picture, read every 30 seconds, so those take up to about a minute. Light sweeps across from the left (which side the door is on isn't known) and the orbit's line blooms back.

## Decision
With `WALL_STANDBY` set, each screen rests after that many minutes with no sign of anyone, showing only a dim Jarvis, the time, any countdown ring, and a word if something needs a look, and wakes on the next sign.

## Confidence and the case against
Medium. The case against: the wall can't see the room, so it rests while someone sits quietly watching it, and a quiet film night would send it dark after the set time unless music is playing through Spotify. A longer setting softens that; a sensor would fix it, which is why the board listed one. And "Hey Jarvis" only wakes it when ears is listening, which by record 0079 is muted until Phil unmutes it. Something new arriving on the orbit isn't a sign, so it isn't seen until the wall wakes, and a timed mode switch wakes an empty room's wall once.

## Consequences
- The room is darker when it's empty, and the projector shows almost nothing.
- Anything new that shows someone is there should be added to `signKey` in `hub/wall-standby.js`, or it won't wake the wall.
- A motion sensor or the phone's distance could be added later as more signs, each needing its own decision.
