# 0218. Volumes by voice, and quiet mode

- Date: 2026-12-03
- Status: accepted (Phil, 8 Dec 2026)

## Context
Jarvis has one level, `JARVIS_VOLUME`, set on the server's speakers when he starts, and the morning works out its own from it. Phil wants to change it by voice, a quiet mode, and the morning, reminders and alerts each with their own volume, "like phones do". The morning is his alarm, so its level matters: too low and it doesn't wake him.

## Options considered
- A level for each kind of sound (his voice, the morning, reminders and alerts), changed by voice and kept in `jarvis/data/volumes.json`, with quiet mode as a switch that works in any mode: chosen.
- Quiet mode as a sixth mode beside Normal, Gaming, Coding, Bedtime and Guest: not chosen for now. Modes live on the hub and change what everything does; this only changes his levels, and a step louder ends it.
- Volumes only from a settings file: not chosen, since changing them by voice is what Phil asked for.

## Decision
With `JARVIS_VOLUMES=on` (off by default), "quieter", "louder" and "set your volume to 60" change his voice, "set the alarm volume to 40" the morning's first line (10 louder each turn after, as before), and "set the alerts volume to 70" the level reminders and train changes are said at. "Quiet mode on" caps his voice and the alerts at 25 until it's turned off; the morning keeps its own. Levels go from 10 to 100 and are saved (mode 600) so they last across restarts. Only Phil changes them: never a guest chat, never while guest mode holds his chat, and with voice ID on, only a voice it says is his. From the phone they need its Yes.

## Confidence and the case against
Fairly sure. The case against: a saved morning level that voice can change is a way to oversleep. Someone could turn the alarm down without Phil knowing; the guest and voice checks cover guests and other voices, not a TV saying the words or a mishearing. The floor of 10 keeps it audible but quiet. A line in the morning saying "the alarm's at 10" would catch it, and isn't built.

## Consequences
His voice starts at the saved level, not `JARVIS_VOLUME`, once one is saved. Only the server's speakers change, not the wall's when his voice plays there. A later settings page can show and change the same file.
