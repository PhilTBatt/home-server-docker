# 0243. At night a wake word only counts in the owner's voice

- Date: 2026-12-14
- Status: proposed

## Context
At night a "Hey Jarvis" from the TV, from someone else in the house, or from a cough that passes the noise check starts a recording, Whisper turns whatever followed into text, and Jarvis answers it aloud. Phil picked this rule on 14 Dec: at night, a wake word only counts if it's his voice. Ears already has a voice check (records 0056 and 0072) that scores each recording against the voiceprints before Whisper hears it, with `EARS_VOICE_ID=observe` to log scores and `require` to block voices that match no voiceprint. Ears is a read-only container on an internal network of its own, with no route to the hub.

## Options considered
What "night" is:
- Hours in `ears/.env`, as one setting that is also the switch (`EARS_NIGHT_VOICE=23:00-07:00`, London time, off by default): chosen. Ears needs nothing new: no connection, no file, no other container's word. The hours are read by London's clock, so a range across midnight and both clock changes work without a rule of their own.
- Follow the hub's bedtime mode: not chosen. Ears can't reach the hub, so either it gets a new connection out of its network, or Jarvis passes the mode on as he passes guest mode on (`POST /wake/guests`). Then a protection in ears depends on the hub, on Jarvis being up and on Jarvis having read the mode in time, and a mode nobody set leaves the night unguarded. It would follow his real bedtime better than fixed hours do.
- Both (hours, or bedtime mode): not chosen now; it's the second option's cost on top of the first.

What is checked, and when:
- The recording after the wake word, when it ends, with the check ears already runs before Whisper: chosen. It's the same sound and the same score observe mode logs, so the threshold chosen from the wake report is the one that applies.
- The wake word itself, before anything starts: not chosen. "Hey Jarvis" is under a second of speech, less than the second the voice model needs to be compared fairly, so most real wakes would be unjudged. It would also have stopped the chime, which the chosen way doesn't.

What counts at night:
- Only the owner's voiceprint (`EARS_VOICE_OWNER`) at `EARS_VOICE_ID_THRESHOLD`. Another person's voiceprint doesn't count, since the rule is his voice, not a known voice.
- A recording that can't be judged (under a second of speech, or the check failed or took too long) is ignored too, as record 0085 treats an unjudged voice as not Phil's. Letting those through would let anything short through.
- Follow-ups aren't checked by the rule: they only open after a wake that passed, and a "yes" or "no" is too short to judge. The talk button and `/talk` are never checked. Guests being on lets every voice through, since that's Phil saying others may speak.

No voiceprint, or a voice model that won't load:
- Ears doesn't start, and says why: chosen. The setting needs `EARS_VOICE_ID=observe` or `require`, which already won't start without the owner's voiceprint and the model, and `bash host/ears.sh start` says so before Docker runs.
- Start anyway with the rule off and a line saying so: not chosen. A protection that is quietly off is worse than a service that visibly didn't start; Jarvis's window shows ears missing at once.

## Decision
`EARS_NIGHT_VOICE` in `ears/.env`, `off` by default, or the night's hours as `HH:MM-HH:MM` in London time. Within those hours a recording started by the wake word goes on to Whisper only if the voice check counts it as the owner's; otherwise it isn't turned into text, Jarvis gets only the reason, for his window, and gives no answer. The words read at a pause (`EARS_TURN_WORDS`) are held back the same way at night. The wake report counts the night's wake recordings, those that went on and those ignored, with scores, in numbers only.

## Confidence and the case against
Fairly confident in the shape; not at all sure of the numbers, because nothing here was tried with real sound. The strongest case against: the voice it's hardest on is Phil's own. In bed he speaks quietly, further from the microphone, and a voiceprint made at the desk scores that voice lower, so the rule can drop his own "Hey Jarvis" at exactly the hours it's on, and a short "Hey Jarvis, stop" may have too little speech to judge at all. Against the hours: they don't follow when he's really in bed. And the wake word still chimes, wakes the wall and cuts Jarvis off if he's speaking, because the voice can only be judged from what's said after it; only the answer is stopped.

## Consequences
A false wake at night no longer gets an answer. Phil's own wakes at night depend on his score from the bed, so the rule comes after a voiceprint on the new microphone and some days of observe mode, and the wake report shows each night's ignored wakes and their scores so a wrongly dropped one can be seen. The talk button stays as the way in when his voice isn't recognised. Stopping the chime at night, following bedtime mode, or giving the check the wake word's own sound as well would each be a later change.
