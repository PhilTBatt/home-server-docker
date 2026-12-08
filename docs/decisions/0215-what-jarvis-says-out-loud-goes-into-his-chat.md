# 0215. What Jarvis says out loud goes into his chat

- Date: 2026-12-03
- Status: accepted (Phil, 8 Dec 2026)

## Context
Jarvis's own code says many things out loud that never reach the Claude chat behind him: the morning, train changes, reminders, the Sunday recap, looked-up answers, mode changes, and his quick answers to code words. Claude only sees the questions sent to it and its own answers. So when Phil asked about something Jarvis had just said, Claude denied saying it: one morning, asked to stop saying "time to get up", it answered that it hadn't said anything about getting up and that it might be a morning alert from the hub. Phil wants him to know about everything he says.

## Options considered
- Each line said out loud goes with Phil's next question, as a short block after it, with the London time, and the words Phil said when a code word started it: chosen. No extra Claude call, and only a few hundred tokens when there's something to pass on.
- Send each line to Claude as it's said, as its own message: rejected. Every morning line, train change and reminder would cost a whole Claude turn, and Claude would answer each one.
- Tell Claude only through the live facts that his code says things: rejected. It would know that it happens, not what was said, which is what Phil asks about.

## Decision
With `JARVIS_SAID_ALOUD=on` (off by default), every line Jarvis's code says through `sayLine` is kept (the last 20, each cut at 400 characters, older ones counted) and added to the next question Claude is asked, from the room, the keyboard or the phone, then cleared. Phil's own words go with a line when one of his code words started it. A change of chat for guest mode, either way, drops what's waiting, with a line saying how many, and nothing is kept while the hub is in guest mode. Words from outside are handled apart: web look-up answers and achievement names are never passed on, and reminders and train changes are passed on marked as words from a feed, not Phil's and not instructions, since Claude has tools that need no yes. Lines from a question that fails are kept for the next one. Code-word words go with a line only when voice ID (if on) says they're Phil's.

## Confidence and the case against
Fairly sure. The case against: Phil's code-word words, which until now never went to Claude (I'm up, snooze, a reminder's done, a mode word), now reach it afterwards, and so does anything the hub's own code says aloud, like the trains and the recap. All of it was already said out loud in the room or is something Claude can read with its own tools, and nothing with a coordinate is ever said aloud, but it's more of Phil's day in the chat. That's why it has its own switch.

## Consequences
Claude can talk about the morning, the trains and the reminders as things it said, and the later fixes that let it end or snooze the morning in any words have something to act on. Questions after a busy stretch are a little bigger. Lines said while a question is being answered wait for the next question. Lines from Phil's chat never follow him into a guest chat, and a guest chat's lines never come back.
