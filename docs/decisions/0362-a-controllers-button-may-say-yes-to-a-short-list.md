# 0362. A controller's button may say yes to a short list

- Date: 2026-12-25
- Status: accepted

## Context
Jarvis's own code asks yes or no before he does something, and until now three things could answer: typing where he runs, his own voice said out loud and checked by ears (record 0252), and a tap on the phone for a question asked from the phone. A gadget couldn't answer at all: its token opens a few routes and none of them is a yes (record 0337), and what a button may ask of Jarvis was seven fixed words with no yes among them (record 0338). From the sofa with a controller that means getting up, and a wall cast from a phone couldn't take a yes at all.

Phil's words: "A on the controller counts as his yes when Jarvis asks "shall I?", but not for risky things. Doors, restarts and deleting still need his voice or his phone." His queue adds printing, unmuting, updates, forgetting, spending, lockdown and guest mode to what a button never says yes to, and asks for: only a short list, never with guests or in a lockdown, only for the question that's showing, and never from a press made before it showed.

Whoever holds the controller can press it. There is no voice check on a thumb, so this record is mostly about what that can and can't set off.

## Options considered
What a button may say yes to:
- Anything, with a list of exceptions: a new tool would be allowed until somebody thought of it. Not chosen.
- A list of what may, by the tool's name: chosen (Phil for a short list, Claude for its contents). It is `buttonMayTools` in `jarvis/src/button-may.ts`. Everything else he has is written down beside it under why it isn't, and a test fails when a new tool is in neither, so each one is decided on. Where there was doubt it went in the second list.
- Asking Claude whether a thing is safe: a guess by the same mind that wants to do it. Not chosen.

Who keeps the list:
- The hub: it would need the tool's name, and the report he sends the hub has never carried a tool's name or a question. Not chosen.
- Jarvis's own code: chosen (Claude). The hub is told only "a button may" or "may not" for a question with a random id, and Jarvis checks his list again when a press arrives, so neither a fault in the hub nor a request made up to look like one gets a yes to something that isn't on it.

Words from outside the house:
- Ignore them: a web page or an email that talked Claude into asking would then need only a thumb. Not chosen.
- Shut the button for the message that read them: they stay in the chat after that message. Not chosen.
- Shut it for the rest of the chat: chosen (Claude), the same gate that makes him ask before changing a circuit. It costs convenience: after "what's on today?" a button can't say yes until a new chat.

How the press reaches him:
- A new route: a new door to guard. Not chosen.
- The desk a gadget's press already waits on (record 0338), with two more fixed words, `yes` and `no`, each with the question's id: chosen (Claude). Only the controls' own code can put one there, for a gadget's press or the phone's, and a test sends every credential to every route with a question up to show it.

Who may press: a game pad on the server and the controller Phil built, and no other kind of gadget (Claude). A shortcut key and a tag are pressed without looking at the TV, and a program on a test board can press by itself (record 0344). A controller joined to the logged-in phone that's casting may too, held to the same list, which is how a cast wall gets a yes. A tap on the phone's trackpad may not (Claude): it would be a tap meant for the page, and the strip never offers it a yes. The app's own buttons already answer from the phone. The wall's token, the hub's, Jarvis's and Claude Code's tools may not.

A press meant for something else: a yes needs a screen to have said it is showing that question, and the press to have been made at least half a second after that (Claude's number, Phil's rule). A no needs neither, because stopping him is the safe mistake.

A switch: none (Claude, by record 0260). It costs nothing, opens no account and no microphone, and the list is what keeps it safe.

## Decision
While Jarvis waits for a yes to a question asked in the room, a live press from a game pad, Phil's own controller or a controller on his logged-in phone may answer it. No always counts. Yes counts only when Jarvis's own list has that tool, nothing from outside the house has been read in that chat, the question was in Phil's own words, a screen is showing that question, and the press came half a second or more after it showed. Guest mode and lockdown refuse both. The first answer wins, whether typed, spoken or pressed. Jarvis tells the hub he has taken a press before he acts on it, and a press he is too slow for is dropped and does nothing.

A question from the phone is still answered with the phone's login. It now carries whether a button may, so a page joined to that phone can hold a controller to the same list.

## Confidence and the case against
Fairly sure of the shape, with tests on both ends; not tried with a real controller, a real Jarvis or the real TV. The cases against:
- A visitor with the controller, with guest mode off, can say yes to what's on the list. What that comes to is lights, music, a reminder, a library scan, a robot run or a page on the wall, after Phil himself asked for it. If that is ever too much, the answer is a shorter list or a switch.
- The TV doesn't show what the question is, only that there is one: it is said out loud when Phil asked out loud, and shown only where he runs when Phil typed. A yes to a typed question could come from somebody who hasn't seen it.
- What the hub believes about a screen rests on whoever may read the wall. Something holding one of those tokens could say a question was showing when it wasn't. It would still need a real press.
- Something holding the hub's token's text can log in as the phone (record 0337), and the phone's word about its controller is only the page's word: there may be no controller. With this it could say yes to what's on the list, once Phil had asked for it.
- With two Jarvis chats open at once, a press can reach the one that isn't asking. It is told it's late and nothing is done.

## Consequences
- Records 0337 and 0338 stand: no new route opens to a gadget's token, and still nothing a button does unmutes.
- Every new tool of Jarvis's has to be sorted into one list or the other before the tests pass.
- With the settings as they come, most of what's on the list he does without asking, so A shows mainly for a library scan and a robot run.
- Playing a film from the library is left out, though it is the thing most wanted from a sofa: he has to read titles from outside the house to find it.
- An older Jarvis or an older hub carries on as before: neither sends or expects the new fields until the other has said it takes them.
