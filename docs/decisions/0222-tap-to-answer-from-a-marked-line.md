# 0222. Tap to answer, from a marked line

- Date: 2026-12-05
- Status: accepted (Phil, 8 Dec 2026)

## Context
Phil wants the likely answers to whatever Jarvis asks as buttons on his phone ("I'm up", "5 more minutes", "yes, check the server"), and as "say: …" hints on the wall, which can't be tapped (his answer on 4 Dec). His own code's questions know their answers; Claude's don't. Two things make it security-sensitive: Claude's words now become buttons, and a web page or a mail Claude has read could steer Claude into offering an answer; and a tap is a new way for words to reach Jarvis from the phone.

## Options considered
- A marked last line from Claude, `[[answers: a | b | c]]`, which his code takes off and turns into buttons: chosen (the brief's default). Nothing new for Claude to call on either engine, and the strip is plain code that can be tested.
- A tool Claude calls with the answers: not chosen. It needs a new in-process tool on both engines, and an answer would still be Claude's words.
- Running a tapped answer straight through his code words, as typed: only for answers his own code offered, for the question it asked. Those are fixed words his code wrote, so there's nothing to mishear, and it's what typing them does.
- Treating every tap as typed: not chosen. Claude's answers are Claude's words; they go through the phone's path like any phone question.

## Decision
With `JARVIS_TAP_ANSWERS=on` (off by default, needs `JARVIS_PHONE`), Claude is told to end a question with the marked line; `createMarkStrip` removes it, and anything that could begin one, before anything is spoken, shown, put on the wall, sent to the phone or logged, and keeps at most three plain-text answers of 40 characters. The hub keeps the answers in memory (set and cleared only by Jarvis's or the hub's token) and takes a tap only when it is exactly one of the answers for the question still asked. A tap reaches Jarvis as typed words through the phone's talk path, so every yes his tools need is still asked on the phone, and a code word in Claude's answer still needs the phone's Yes; only an answer his own code offered skips that Yes. Lockdown's yes stays spoken only.

## Confidence and the case against
Fairly sure. A tap only sends words Phil chose to tap, through the same path as words he says into the phone, so a steered answer can do no more than Phil saying it, and the yes rules still stand; the rule also tells Claude never to offer an answer that came from outside text. The case against: a misleading button ("yes" under a question that hides what it does) could still lead Phil to tap something he wouldn't have said; the yes question his tools ask names the action, which is the check that matters. Skipping the Yes for his own code's answers relies on the offer still being the open one, which `own` and the second `phoneWordOf` check.

## Consequences
Answering from across the room or half asleep takes one tap. Claude can't put anything but plain words on a button. Any new question in his code should offer its own answers at the source; a new kind of answer source (a tool, outside text) needs its own decision.
