# 0350. The bench camera is watched, not recorded, and its pictures stay in the house

- Date: 2026-12-23
- Status: accepted

## Context
I want Jarvis to guide me through building a circuit with my phone on a stand over the desk, watching what I do. That's a camera pointed at my desk and my hands for as long as a build takes, in a room I live in. I want to see its picture on the TV beside me. I don't want a recording, anything guests can look through, or anything that starts by itself.

## Options considered
- Working on the pictures on the server: every picture would cross the house, and the server would need to be able to see. Not chosen: the phone finds the board and checks each step itself, and sends the hub words ("ticked", "it's in e14, it wants e15"), not pictures.
- Sending the TV a video stream: needs a player, and makes it easy to keep. Not chosen: the TV gets single squared-up pictures of the board, about four a second, and the hub holds only the newest.
- Keeping pictures so a mistake can be looked at later: that's a recording. Not chosen. The one photo of a finished build that I can tap yes to is the workshop log's own, and has nothing to do with this.
- Letting Jarvis or the hub's token read the picture: nothing needs it. When a closer look is wanted, the phone sends one picture for it, on purpose. Not chosen.
- No switch of its own, since everything that's free costs nothing and leaves nothing behind: how it was first built. Not chosen: whatever uses a camera is off until I turn it on. So `BENCH_CAMERA`, and it needs nothing else on. A closer look by Claude keeps the photo check's switch, `CIRCUITS_PHOTO_CHECK` (record 0271), because it's the same thing.

## Decision
With `BENCH_CAMERA` off, as it is until I say so, no camera can start: every route is refused and the steps go on without it. With it on, the camera is started only by a tap on the phone's own bench page, logged in, from the hub's own address. Jarvis can ask me to open that page, with one notification, and nothing more. The hub keeps the newest picture for the TV in memory, never on disk, for 5 seconds after it came or until the camera stops, whichever is first. Only the phone's login and the wall's token can read it: never Jarvis, the hub's own token or Claude Code. No picture is ever in a log, an error or an event.

It ends by itself after 20 minutes with nothing happening, 15 seconds without hearing from the phone (a locked phone, a closed page), when guest mode comes on, and at a lockdown. The pictures go at that moment, anything waiting for an answer is told why. A phone that's still filming with its page in front picks up again by itself after a hiccup (the hub restarting, 15 quiet seconds), three times at most; after guest mode, a lockdown, Stop or the 20 minutes it takes a tap.

A picture leaves the house only when a closer look by Claude is switched on: one squared-up picture of the board, when I ask, and at most one a step by itself when it can't tell. With no board in view nothing is sent, and the hub refuses a picture that isn't the squared-up board. Two kinds of question have no board to square up, so they send the whole picture the camera sees: what's this part and where does this go, and anything about a printed model's pieces. That whole view is never on the TV: for a printed model it has the drawing, and the hub asks the phone for a picture only when the TV is about to show one. There are 60 a day at most, shared with writing a printed model's steps. The hub drops its copy the moment Jarvis takes it, or after 90 seconds if he doesn't. Jarvis takes it with his own token and no other token will do. What comes back is picked from fixed lists and checked against the circuit it was asked about, and every sentence he says is made from the hub's own templates.

## Confidence and the case against
Sure of the shape: tests try every caller on every route, guest mode, a lockdown and each of the ways it ends, and look for the picture in the log and on disk.

- The strongest case against is that a camera over my desk for an hour is still a camera over my desk for an hour, whatever is kept. The answers are that I start it, there's a plain mark while it's on, it's over the desk and not the room, and it stops on its own.
- With `LOGIN_SESSIONS` off, "the phone's login" is the hub's own token kept in a cookie. A program that holds that token could then set the cookie and the address it says it comes from, and read the picture or start a session as the phone. It's the same for everything else on the hub that only the phone may do. With `LOGIN_SESSIONS` on, only something that has logged in counts, though the token is still what logs in. A closer look can't be switched on without it.
- With it off every phone looks the same, so a second phone takes the bench over without being asked.
- Until `JARVIS_API_TOKEN` is set, Jarvis calls with the hub's token, so the hub's token can ask the bench a question or hear his lines. It still can't have a picture.
- The daily count lives in memory, so restarting the API starts it again.
- A wrong tick would move me on past a mistake. The phone is set to say it isn't sure instead, a tick only ever counts for a wire or part step, a closer look never moves me on, and the meter check before power is never skipped or shortened.

## Consequences
- Nothing of the bench is under Forget here, because nothing is kept. How far a build has got is the walk-through's, and is listed there.
- Anything that wants bench pictures later (a timelapse of a build, a photo kept with a step) needs its own decision and its own store.
- A new way to read the picture, or a new caller, has to be added to the list the tests walk, or they fail.
- The wall shows my desk to anyone in the room while the camera's on. Guests being here ends it.
