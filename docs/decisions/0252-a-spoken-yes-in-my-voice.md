# 0252. A spoken yes in my voice answers his yes questions

- Date: 2026-12-15
- Status: proposed

## Context
Record 0011 made Jarvis's own code ask before each hub action and accept only a typed `yes`, and said the voice step would need its own answer. On 15 Dec Phil, off work and in bed, asked out loud for the train alerts to be switched off. The question waited 60 seconds for a typed yes four times, while he said yes out loud; the chat was stuck inside each wait, so every Hey Jarvis he said in that time was handled in a burst afterwards. Getting up, opening a laptop and logging on to type yes is no use when he's talking to Jarvis from across the room, so he asked for a spoken yes checked by voice ID.

## Options considered
What counts as the speaker being Phil:
- **Ears's voice ID on the yes itself (`EARS_VOICE_ID`, record 0056)**: chosen. It's already built and already scores every follow-up.
- **Trusting the yes because the question was in his voice**: not chosen. That shows he asked, not that he agreed.
- **No check at all, like the lockdown's yes (record 0175)**: not chosen. A lockdown only ever makes things safer; these actions change things.

How long the yes has to be:
- **A second or more of speech, as voice ID needs, asked once more if it's shorter**: chosen. "Yes, go ahead" is about long enough; a bare "yes" usually isn't. Ears used to send nothing about a voice it couldn't score, the same as with voice ID off, so its last recording now says why in `unscored` (`too short`, `no speech` or `unchecked`).
- **Lowering voice ID's one-second floor for a yes**: not chosen. The floor is there because shorter clips don't score reliably, and there was no measurement to set a safe lower one.

How the answer is heard while the chat is busy inside the answer:
- **The yes listener asks ears for a follow-up and takes that follow-up's events out of the wake stream before the chat loop sees them**: chosen. The loop is waiting on the answer, so they would otherwise queue behind it.
- **Asking after the answer, from the chat loop, then re-sending the request to Claude with the yes**: not chosen. Claude would first answer that it hadn't done it, then the action would come round again: two answers for one request.

When he can't ask or listen:
- **It's no straight away, with why in the window**: chosen. That covers his speech not going quiet within 20 seconds, a recording you'd already started, and ears refusing, not starting or not finishing. A long wait for a typed yes is what blocked the chat on 15 Dec.
- **Falling back to the typed yes alone, with its 60 seconds**: not chosen, for that reason. It's the better choice if a failure of ears turns out to be common.

Claude's picks, each easy to change: listen for 10 seconds; the words must start with yes, yeah, yep or yup, not end in a question mark, and contain none of no, not, don't, wait, stop, cancel, never, but, hang, hold, maybe or unless; typing `yes` still works at the same time; only for questions spoken in the room, never the phone's or typed ones; a switch of its own, off by default.

## Decision
With `JARVIS_SPOKEN_YES=on` (needs `JARVIS_EARS=wake`), a question asked by voice in the room is also said out loud once his speech, and any earlier answer's, has gone quiet. Then ears listens for up to 10 seconds, with the wake word's hold lent from the moment ears has been told to let go. A yes counts only if its words pass `judgeYes` and ears scores the voice as the owner's. Too short to score is asked once more; anything else, or nothing, is no straight away. With voice ID off in ears, a spoken yes never counts and the window says why.

## Confidence and the case against
Fairly confident in the shape, built and tested without a real room: the listening, the hold being lent and the events being taken were tested with fakes of ears and with the real wake watcher against a pretend ears, not on the server. A fresh review found that ears sent nothing for a voice too short to score, and that the yes could wait on a follow-up ask the watcher had silently dropped; both were fixed before this was sent. The case against: a spoken yes is easier to fake than a typed one. A recording of Phil, or a voice close enough to pass the 0.5 threshold, would pass, and voice ID's scores on a short phrase may be lower than on the enrolment sentences, so real yeses could be refused until the threshold is tuned. Phil accepted the first; the second needs real use to know.

## Consequences
Phil can approve an action without getting up. The 60-second silence after a spoken question goes, since no answer now ends the wait at once. The yes needs voice ID on, which adds about 50 MB to ears and a fraction of a second to every recording. The question says "I want to …" for every action, so how each action is described (record 0011) is now heard as well as read.
