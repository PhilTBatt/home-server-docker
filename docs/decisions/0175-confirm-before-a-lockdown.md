# 0175. Confirm before a lockdown

- Date: 2026-11-30
- Status: accepted

## Context
Record 0148 made a lockdown happen at once, with no yes, from the phone's **Lock down now** button and from "Jarvis, lockdown", because locking is always safe. Phil found that too easy to set off: a tap in the wrong place, or Jarvis catching the word in something said in the room, stops every outside connection, blanks the wall and mutes the mic, and undoing it needs the phone, the undo PIN and a fresh yes. He asked for a confirmation (answers of 30 Nov, evening): the phone asks "Lock everything down?" with **Yes, lock down** and **Cancel**, and Jarvis asks "Lock everything down?" and locks only on a yes. It changes when a security-sensitive action happens, so it gets a record.

## Options considered
Where the switch lives:
- **One switch in `api/.env`, `LOCKDOWN_CONFIRM`, read by the phone and Jarvis from the hub**: chosen. `GET /lockdown` (and every other lockdown reply with the hub's state in it) adds `confirm: true` while it's on and leaves the field out while it's off, so with it off every reply is exactly as before. The phone's card reads it from the reply it already loads; Jarvis asks `GET /lockdown` once each time he hears the word, fresh rather than from his 10-second lockdown watch, so a lockdown undone on the phone a moment ago can't make him lock again without asking. The case against: Jarvis's side depends on reading the hub; if the hub can't be read when he hears the word, he asks anyway (a question costs nothing, and the lock would fail without the hub).
- **A second switch for Jarvis, `JARVIS_LOCKDOWN_CONFIRM` in `jarvis/.env`**: not chosen. Two switches for one wish, and they could disagree (the phone asks, Jarvis doesn't).
- **On by default** (Phil asked for it): not chosen, because every new setting starts off. The steps turn it on.

How the yes is checked:
- **On the phone and in Jarvis's own code, with `POST /lockdown` unchanged**: chosen. The confirmation guards against a slip, not an attacker: anything that can send `POST /lockdown` with the API token could always lock it (and locking stays safe). The route still takes only `by`, so a `confirm` field sent to it is refused like any other unknown field.
- **A two-step lock in the API** (ask for a yes, then send it back, like the undo): not chosen. It would add a second state to the API for a step that only protects against an accidental tap or a misheard word, and Claude Code's tools still can't lock it at all.

Jarvis's question (Claude's picks):
- He says "Lock everything down?" and opens a follow-up, so Phil can answer without the wake word (with `JARVIS_FOLLOW_UP` set; without it he says "Jarvis, yes").
- A yes is yes, yeah, yep, yes please, do it, go on, go ahead, "yes, lock it down" (with his name and the usual fillers), or the code word again ("Lockdown." twice locks it). A question ("Yes?") is not a yes.
- Anything else said next cancels it, and he says "Okay, I haven't locked it down." The words that cancelled it aren't passed on to Claude, so "No, what's the weather?" needs asking again. The case against: one extra sentence for Phil when he changed his mind mid-thought; passing it on could turn a cancelled lockdown into an answer he didn't expect, and a misheard "yes" plus a question would be worse.
- No answer within 20 seconds cancels it and he says "No yes, so I haven't locked it down." A yes ears is still hearing when the 20 seconds end still counts. A follow-up that heard nothing doesn't end the question, so he still says it at the 20 seconds. Anything typed before the answer cancels it too, with a line on the screen.
- Already locked: he doesn't ask, and says it's already locked down, as before. "Undo the lockdown" never asks: he still says only the phone can.
- Only spoken words ask; typed ones were never code words and still aren't.

The phone (Claude's picks):
- **Lock down now** is replaced in place by "Lock everything down?" with **Yes, lock down** and **Cancel**. Asking and cancelling send nothing. Neither button takes the focus, so a double tap or an Enter can't land on the yes.
- If the lock is refused, the question goes away and the button and the API's reason come back.

## Decision
With `LOCKDOWN_CONFIRM=on` (needs `LOCKDOWN=on`), the hub's lockdown replies say `confirm: true`, the phone's button asks "Lock everything down?" and locks only on **Yes, lock down**, and "Jarvis, lockdown" asks the same and locks only on a yes said within 20 seconds; anything else cancels and says so. With it off, both lock at once as before.

## Confidence and the case against
High. The API, phone card and Jarvis's chat are each tested with it on and off, and each guard was broken by hand to see a test fail. What couldn't be checked here: Phil's phone and the real ears follow-up.

The case against: in a real emergency the yes costs a second or two, and if Jarvis mishears the yes the lockdown is cancelled and he must say it again (the phone button is the fallback). The confirmation is only in the phone page and Jarvis: anything holding the API token can still lock it at once with `POST /lockdown`, which record 0148 already allows and which is safe.

## Consequences
- An accidental tap or a word caught from the room no longer locks the hub down, when it's on.
- Record 0148's "locking needs no yes" holds only while `LOCKDOWN_CONFIRM` is off.
- Letting anything lock without the yes while it's on (a shortcut, a new voice path) needs its own record.
