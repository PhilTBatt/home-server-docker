# @@RECORD:jarvis-drives-himself@@. Jarvis drives the robot himself, one short move from one picture at a time

- Date: 2026-12-29
- Status: proposed

## Context
Phil wants to say "have a look round" or "find my shoes" and have Jarvis drive the robot to do it. Until now nothing moved the robot but a stick somebody was holding, and nothing gave Jarvis or Claude a way to see through its camera. Record 0364 said both on purpose. For him to drive he has to see, and Claude is the only thing here that can make sense of a picture, so pictures from a camera that moves about the house would leave the house.

## Options considered
**How he drives**
- All the time, from video: it's what a person does. But Claude takes seconds to answer, and the robot covers a lot of floor in a few seconds, so he'd be steering by what used to be there. It would also send hundreds of pictures for one trip across a room. Not chosen.
- One picture, one short move, stop, and look again: slow, and it looks it. But he's standing still whenever he thinks, and every move can be seen and heard before it's made. Chosen.

**What does the seeing**
- A vision model at home, on the 8 GB laptop: no picture would leave the house, and it would cost nothing to run, which are the two best reasons there are. But a model that fits in 8 GB is worse at saying what's in a cluttered room, the laptop has to be on, and it's one more thing to keep going. It's a guess that it would be too poor: nobody has measured one on pictures from this robot. Not chosen now, and the first thing to look at again.
- Claude, through Jarvis: chosen.

**Who decides how fast and how far**
- Jarvis: he'd be able to match the move to what he sees. But then one odd answer is one long, fast move. Not chosen.
- The hub: he picks a direction and "a little" or "some" from a short list. The hub turns that into a speed and a time, and he can't send either. Chosen.

**Who can start it**
- His own thinking, when it would help answer something: "are my keys on the desk?" would just work. But something read in an email or on a page could then end up driving a camera round the house. Not chosen.
- Claude Code, with a tool: the same trouble, and it's usually working with nobody watching the robot. Not chosen. It can still stop it.
- A routine, or a time of day: not chosen. Nobody might be there to see it go.
- From the phone, with a "shall I?" first: he could start it from another room. But a phone recording is never checked against his voice, and he might be out. The hub's own key is also the password he logs in with, so anything that has it, Claude Code included, could pass for the phone. Not chosen. He can still stop it from there.
- Phil's own words, out loud in the room with Jarvis, matched by code before anything reaches Claude, each time: chosen. One go never covers the next.

**What's kept**
- The pictures, to see where he goes wrong and make him better at it: they'd be the most useful thing there is for that. They'd also be a store of pictures of every room, taken at floor height, that nobody chose one by one. Not chosen. A go can't start while Record is on, for the same reason.
- The date and how many pictures were sent: chosen, only so a restart can't hand out the day's again.

## Decision
A switch, `JARVIS_DRIVES`, off unless it's `on`, and it needs `DRIVE_MODE`, `LOGIN_SESSIONS` and Jarvis's own key, `JARVIS_API_TOKEN`. With it on, Phil can ask Jarvis for one go, out loud in the room. Jarvis gets one picture, sends it to Claude, and asks the hub for one short move. The move is shown and said, then made, and he looks again.

**The hub holds every limit and Jarvis only asks:** how fast, how long, how many moves and pictures, how near, how old a picture may be, and how long a go lasts. They're in `docs/drive-himself.md`. A mistake in Jarvis, or a strange answer from Claude, can choose one wrong direction for about two seconds and no more.

**Only Phil's own words start it, out loud in the room, each time. Anybody stops it:** a stick, a button, the menu, any Stop, "stop" (from the phone too), guest mode, a party, a lockdown or bedtime. Whoever touches a controller has it straight away, and he doesn't take it back.

**He only looks through a phone on the robot.** The phone says "Jarvis is looking" the whole time. A camera board has no screen to say it, and a camera watching the room isn't the robot's eyes, so neither is ever sent.

**Nothing is covered up in what he sees.** The boxes that hide parts of a room are only for a camera that stays put, and the robot's page has never had them: a box stays still on the picture while the robot moves, so it would cover the wrong thing. Phil's yes to all this had the boxes in it, so he has to know that for the robot's own camera there are none.

This replaces the part of record 0364 that says Jarvis's own key can't see a picture or drive, only while this switch is on. Every address that moves the robot for him, or shows his picture, still refuses the hub's own key, which Claude Code has.

## Confidence and the case against
High on the limits, since they're the hub's and tested with a clock that can be moved by hand. Low on everything about a real room. **Nothing here has been tried on a real robot, with a real camera, in a real room, or with anybody else at home.**

The case against is strong enough that "no" would have been a fair answer:

- **It's a camera that moves round a shared home and picks for itself where to point.** Every other camera here was put somewhere by a person and stays there. This one can go through an open door, and what it sees next is chosen by a guess.
- **The pictures leave the house.** They go to Claude, and Anthropic keeps what's sent for as long as its own terms say, which the hub neither sets nor sees. A face, a letter on the floor, a screen or a medicine packet in the picture goes too. The hub not keeping a picture doesn't mean nobody has it.
- **The people in the pictures never said yes.** Phil did. Anyone he lives with, and anyone who calls round, didn't. The robot's own phone says "Jarvis is looking" and so do the TV and Phil's phone, but somebody in a doorway may only see the back of a small robot, and wouldn't know where the pictures go. No code can ask them. He has to.
- **Guest mode only works if it's on.** The hub doesn't know who's at the door. A party started on the hub counts as guests too. If Phil forgets, a visitor is in the pictures with nothing to stop it.
- **The sensor misses things.** It hears what's in its own beam and nothing above or below it. Socks, a cushion, a curtain, a chair leg, a cable or a dog's tail may give nothing back. There's nothing behind him or at his sides, and nothing sees a stair edge. He goes slowly and not far, which makes a knock smaller. It doesn't stop one.
- **He can be wrong and sound sure.** What's in a picture is a guess. "Found it" over the wrong shoe is only annoying. "The floor looks clear" at the top of the stairs isn't, and it's said in the same voice.
- **Jarvis's own key can now fetch a picture.** That only Phil's words start a go is a rule in Jarvis's code. The hub can't tell his words from a program that has Jarvis's key. While both switches are on, somebody with that key could turn drive mode on, start goes and take pictures, up to the day's limit.
- **The hub's own key is also the password Phil logs in with.** Anything that has it, Claude Code included, could log in as him, and then see Jarvis's pictures while a go he started is on. It can't start one. A login could already drive the robot by hand and see through its camera in drive mode, so this isn't a new way in, but it's more to see.
- **It costs money** for something a person could do by standing up. The day's limit makes it a small sum, and it's still a sum.

What holds it: it's off, it's asked for each time, it's slow, every move is on the screens first, and one touch ends it. Those make it bearable. They don't answer the first three.

What would change his mind, and turn it off or take it out:
- Anyone at home says no, or only says yes because he asked in front of the others.
- He finds pictures were sent while somebody was round and guest mode was off.
- It goes over an edge, or bumps a person or an animal, once.
- After twenty real goes, he's been told something wrong in a sure voice more than a few times.
- A model at home turns out to be good enough. Then the pictures should stop leaving, whatever else is kept.

## Consequences
- The hub can now drive this robot with nobody holding a stick. Every later change to drive mode has to ask what happens if Jarvis is the one driving.
- Jarvis's key matters more than it did.
- A bigger limit, a new way to start it, a picture kept, or a caller that can see one each needs a record of its own.
- There's nothing to look back at when he does something daft, so mending him means watching him do it.
- It rules out anything at a set time, and "go and check while I'm out": he has to ask out loud in the room. Nothing stops him walking out once it's going, because the hub can't tell where he is.
