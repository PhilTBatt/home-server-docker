# @@RECORD:tap-an-example@@. Picking an example on Ask Jarvis asks him

- Date: 2026-12-30
- Status: accepted

## Context
The wall's Ask Jarvis page lists things to say to him, and picking one did nothing. Phil, 30 Dec, asked to pick one and watch him do it. That is a new kind of ask for `POST /controls/do`, which record 0360 says needs a record: until now nothing on a screen could make Jarvis act.

## Options considered
- **The screen sends the words:** the least code. Anyone holding the wall's token could then tell Jarvis anything at all. Not chosen.
- **The screen sends an example's name, with no proof anyone picked it:** only the listed lines, but a copy of the wall's token could play music or restart an app whenever it liked. Not chosen.
- **The name, with a real pick behind it:** chosen.
- **The hub does the job itself without him:** quicker, but the point is to see him do it, and it would be a second way to do everything he does. Not chosen.

## Decision
`say` carries the name of a line in `askLines` or `askTops`. The hub works out the words itself, and only if that line is offered at that moment, by the guest's list in guest mode. A pick is one of:
- a press that chose it, on a controller the hub let in or the phone's trackpad, claimed once within 3 seconds as in record 0360;
- a tap the hub took from the phone's wand or touch copy in the last 3 seconds, done once however many screens draw it, or how late. The wall's token can't send one; a login, the hub's and Jarvis's own tokens and the Nunchuk's pointer can;
- a click, or a controller plugged into the screen itself, on a screen that's logged in, from the hub's own page, 60 a minute. That login can already run everything in the menu.

A screen that only has the wall's token and sees a click or the TV's remote is told how to pick it instead.

Jarvis collects it where he collects a gadget's buttons, and treats it as heard in the room. What needs a yes still asks for one, muted still means muted and a locked hub refuses. Picking one opens no microphone by itself. An example that needs a yes, such as a restart, has him ask out loud and listen a few seconds for it, exactly as when it's said, and only where spoken yeses are on. There is no switch: it does nothing that saying the line doesn't.

## Confidence and the case against
High that a copy of the wall's token can't start one by itself. The strongest case against is that the examples are real: anyone who can reach the wall's controller can set a reminder or put on the film lights by trying one, where before they had to speak. They could already do most of that from the menu. For 3 seconds after Phil taps something on the touch copy, something holding the wall's token could also use that tap for a different example from the list.

## Consequences
A line added to `askLines` can now be run with one press, so it should be something that's fine to do by accident or that asks first.
