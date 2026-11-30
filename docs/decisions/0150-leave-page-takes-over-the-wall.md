# 0150. The leave page takes over the wall by itself

- Date: 2026-11-30
- Status: accepted

## Context
Patch 118 draws the LeaveNow board as a full page that comes up by itself, with nobody asking, in the last 20 minutes before Phil leaves on an office day. The board said "Comes up before you leave" and Phil kept it ("leave now is amazing"). While it's up it covers what else the wall would show, so it's something new the wall does unasked and gets a record.

## Options considered
- **Comes up by itself, over the morning page, the big timer and the music look**: chosen. The point of the board is that it's there when he needs to go, without a word.
- **Only when asked** ("Jarvis, when do I leave?"): not chosen. He's busiest then, and the nudge already counts down by itself on the phone.
- **Beside the other looks instead of over them**: not chosen. The ring and the train cards fill the stage, and the big timer and the music look both want the middle too.

## Decision
With `WALL_LEAVE_R9=on` and `WALL_PREACT=on`, while the leave-now nudge (`LEAVE_NUDGE`) is counting its last 20 minutes, the wall shows the leave page by itself. It hides the big timer, the morning page and the music look (and the corner cards and weather along the top) until he's gone or the countdown ends. It steps aside for a page he opens, a look-up and bedtime, never shows in guest mode, and is off the remote's pointer while up. The ring stays clear of Jarvis's caption at the bottom of the stage.

## Confidence and the case against
High that it's what the board meant; medium that it's always welcome.
- A timer he set (pasta on, say) loses its big countdown for up to 20 minutes. The timer itself still runs in the API and its reminder still goes off as before; only the wall's drawing of it is hidden.
- The music look's now playing is hidden, so skipping a song means the phone or a word to Jarvis.
- On a day he isn't going after all (working from home on an office day) it still comes up while the nudge counts down.

## Consequences
- Turning `WALL_LEAVE_R9` off brings back the old ring round Jarvis, with nothing hidden.
- Anything else that wants to take over the whole wall by itself needs its own record, and must decide which of the two wins.
