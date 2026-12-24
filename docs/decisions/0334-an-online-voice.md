# 0334. Jarvis can speak through ElevenLabs, so every sentence he says goes to a company outside the house

- Date: 2026-12-23
- Status: accepted

## Context
Kokoro (record 0020) and Piper (record 0034) run on the server, so nothing Jarvis says out loud has ever left the house on the way to his voice. Phil finds them flat and wants a voice he has designed himself. The server has 8 GB of memory, little of it free, and no graphics card, so a voice good enough to notice has to be made somewhere else. ElevenLabs makes voices from a written description, and their quick models are made for conversation.

That's costly to take back in one way: what has been sent has been sent.

**What goes to them.** The words of one piece of speech (a sentence, or a few joined together), which voice, which of their models, how steady to be, and the key. So everything he reads aloud goes: a reminder's words, a train, a shopping list, an answer about an email or the calendar. With the ordinary plans they keep both the text and the sound in the account's history. Turning that off is only for their Enterprise customers.

**What doesn't.** Who asked, any recording, the text before or after the piece, and the names of settings. A test reads the whole request and fails if anything else is ever in it. Nor what Phil says: a line of Jarvis's own code that reads his words back (what was heard, what went on a list, what was changed or couldn't be done, the question before an action) is always said by Kokoro. That's kept by a mark on those lines, and by a check that sends any other fixed line to Kokoro when it repeats a word Phil has just used that isn't one of Jarvis's own command words. It doesn't cover what Claude writes: an answer can mention something Phil said in passing, and that is sent. So is a reminder or a list read out later, in the words he gave it.

**Guest mode doesn't stop it.** What he says to a guest is sent like anything else he says. The key goes only to their address, a redirect is never followed, and nothing Jarvis starts is given it.

## Options considered
- Stay with Kokoro: free, private, needs no internet. It stays as the default and as the spare. Not chosen as the only voice, because the voice is what Phil wants changed.
- Piper: quicker than Kokoro and flatter. Not chosen for the same reason.
- A bigger voice model on the server: private, but the good ones want a graphics card, and on this processor they'd be slower than talking. Not chosen.
- Another company's voices: the same privacy question with a different name on it. ElevenLabs was chosen for making a voice from a description, a plain price per character, and a key that can be limited to speaking only.
- Their websocket, which their own pages point the quick model at: a little sooner to the first sound, and it can take text as it's written. It's a second way of doing what the speech queue does already, it holds a connection open, and a piece could no longer be called off or swapped for the spare cleanly. Not chosen.
- Playing a sentence as it arrives: sooner by a fraction of a second. If the reply then broke, half the sentence would have been said, and it would have to be left there, said again or finished in another voice. Not chosen: he waits for the whole sentence.
- ElevenLabs with Kokoro as the spare: chosen.

## Decision
`JARVIS_VOICE=elevenlabs` speaks through ElevenLabs, in a voice made in Phil's own account and picked on the phone. It's off until he sets it and gives it a key. Kokoro runs beside it and says, whole, any sentence the online voice can't. He tells Phil once that the spare voice stepped in, and why.

Each sentence is asked for on its own and spoken only once all of it is here, so every sentence is heard once, in one voice. If no sound has come after half a second, or it has begun but isn't whole half a second later, Kokoro starts on the same sentence and whichever is whole first is used. Two failures in a row rest the online voice for a minute, then five at a time. A bad key, a spent plan or a missing voice rests it for ten.

In a lockdown nothing is sent, and Kokoro speaks. Jarvis asks the hub every 10 seconds, so a lockdown from the phone takes up to 10 seconds to reach him.

`JARVIS_ELEVENLABS_CHARACTERS` is the most he'll send in a calendar month, 140,000 to begin with. Characters are counted before they're sent, and a sentence they say cost more is counted at that.

## What it costs
The plan it's sized for was $6 a month before tax on 23 December 2026, for 150,000 characters on the quick models. The default limit leaves 10,000 of those for trying voices on their site. A second limit can be put on the key itself, on their side. Past the plan, speech stops and nothing extra is charged, unless Auto Top Up is switched on in the account. The spend page counts $0.04 for each 1,000 characters, their listed price, so it's an estimate and not the bill.

## Confidence and the case against
Fairly confident in how it's built; less so in whether it's worth it. The case against, plainly:

- It's private speech in someone else's logs. Reminders, plans, names in the calendar and answers about emails, in the household's own words, kept by a company by default. Being careful with what's sent doesn't change that: the words are the point.
- It costs money every month for something that was free.
- It needs the internet. The spare covers that, but he changes voice when it happens.
- They can change the price, the terms, the models or a voice whenever they like. All their old default voices stop at the end of this month.

If the first of those ever matters more than the voice, `JARVIS_VOICE=kokoro` ends it at once, and the history can be deleted in the account.

Not checked against the real service, because there was no key: that their quick model answers on the plain streaming address (their pages show each, never the two together, so there's a second model, tried once for any refusal that isn't plainly the key, the plan or the voice), what they reply when the key's own limit is reached, and how soon the first sound comes. Against a stand-in with their published 100 ms, 40 ms of network and sound arriving at 20 times speaking speed, a whole sentence of 1.1, 3.5 and 9.2 seconds was ready in about 0.2, 0.3 and 0.6 seconds. Kokoro takes about 0.7, 1.6 and 3.7.

## Consequences
- He starts sooner, and in a voice of Phil's choosing.
- Anything new he can read aloud is sent too, so whoever adds it should remember this record.
- Kokoro still runs, with its memory, whichever voice is in use.
- His fixed short lines are kept on the server in the online voice, so they cost nothing after the first time and play with the internet out.
- Voices are only ever ones in the account. He never offers to copy a real person's voice.
