# Jarvis drives the robot himself

Ask Jarvis out loud, in the room, to have a look round or to find something, and he drives the robot to do it: one short move at a time, and he looks again after each. It's behind a switch of its own, `JARVIS_DRIVES`, off until you turn it on.

**While he's looking, pictures from the robot's camera go to Claude.** That's how he sees. It costs a little each time. Why it's built this way, and the case against it, is record @@RECORD:jarvis-drives-himself@@.

**Nobody has tried it on a real robot or in a real room yet.** Try it with the pretend robot first (`drive-pretend.md`). A picture from the pretend room goes to Claude and costs the same.

## Turning it on
1. `DRIVE_MODE=on` in `api/.env`, with the robot working (`drive.md`) and a phone on it as its eyes, with **Robot** picked on its camera page (`drive-cameras.md`). He never looks through a camera board or a camera watching the room.
   **Reload that page once after this update.** An old one still open can't show that he's looking, so he won't set off until you have.
2. `LOGIN_SESSIONS=on` and `JARVIS_API_TOKEN`, the key Jarvis has to himself, in `api/.env`, and `JARVIS_HUB_TOOLS=on` in `jarvis/.env`. If he can already check a photo of your wiring, all three are there.
3. `JARVIS_DRIVES=on` in `api/.env`. Without `DRIVE_MODE=on`, `LOGIN_SESSIONS=on` and the key, the hub won't start and says so.
4. On the server, from `~/docker`: `docker compose up -d --wait api`, then `home-hub-jarvis restart`.

`JARVIS_DRIVES=off`, or no line at all, puts it all away: his words do what they did before, and every `/drive/himself` address answers 404.

## Before you ask him
- **Tell whoever's in.** The robot has a camera and its pictures leave the house. They get a say.
- **Put guest mode on when somebody comes round.** He won't start with it on, and it stops him if he's going. A party started on the hub (`PARTY`) does the same. He can't tell by himself that somebody's there.
- **Shut the door to the stairs.** Nothing on the robot sees a drop.
- **Pick up socks, cables and anything thin or soft,** and keep pets out of the room.
- **Stay where you can see it.** He only sets off when you ask out loud in the room, but the hub can't tell if you walk out once he's going.

## What to say
With drive mode on, say any of these. With it off, name the robot, as in "robot, have a look round": he turns drive mode on first, if the hub's heard from the real robot in the last minute, and puts it on the wall. The robot then gets up to 2 seconds to answer before he says he can't hear it. To send the pretend one, start drive mode with it yourself first.

| Say | What he does |
|---|---|
| "have a look round" | Turns and moves a little at a time, and says what he sees |
| "go and find the door" | Looks for that one thing, and says when he thinks he's found it |
| "go forward a bit and tell me what you see" | One thing at a time, still looking first |
| "come back" | Heads for where the robot was on his first go since it was switched on, as near as he can tell |
| "stop" | Stops at once |

Every go has to be asked for out loud, in the room with him, and in your own voice when he knows it. Say it into your phone, or type it there, and he won't go: "I only drive the robot when you ask me out loud, in the room with me." A phone recording is never checked against your voice, and you might be out. The hub's own key is also the password you log in with, so anything that has it, Claude Code included, could pass for your phone. You can still stop him from there.

He never starts one because he thought of it, or because of something he read. A routine skips it, and one with nothing else in it says "None of that routine's steps are things my code does, so I did nothing." Claude Code can't start one either: none of its tools reach him, and every address that moves him refuses the hub's own key.

## How it goes round
```
you ask --> Jarvis --> hub: may he? --no--> he says why, and nothing moves
                        |yes
     +------------------+
     v
  1. LOOK   the robot stands still. One picture --> Jarvis --> Claude
  2. THINK  Claude says what it saw, how sure it is, and one short move
  3. SAY    the move goes on the screens, and he says it (not in away mode)
  4. MOVE   the hub checks the way, turns the wheels, and stops them
     |
     +--> back to 1, until he's found it, isn't sure, runs out of moves,
          or anybody stops him
```
He grumbles about it in character while all's well. When he isn't sure, something's close or the last move was cut short, he only says what's going on.

The hub holds every limit. Jarvis only picks a direction (forward, back, left, right or stay) and "a little" or "some". He can't ask for a speed, a time or a distance.

Just before each move the hub looks at the newest picture. If something's changed since the one he decided from, he doesn't move, and looks again.

## Every way to stop him
Any one of these, and it doesn't have to be you.
- **Touch a controller.** The quickest. Any button, or a push of the stick (more than about a seventh of the way), on the pad, the Nunchuk, your own controller, the 3DS, a phone or the keyboard. He stops, you've got it, and he doesn't take it back.
- **Say "Hey Jarvis", then "stop"**, in nearly any words: "whoa", "wait", "mind the dog", "that's enough". He stands still at "Hey Jarvis". Something he can't make out counts as a stop. If it wasn't one he answers, then looks again. While he's talking he can't hear you, unless `EARS_INTERRUPT=wake` is in `ears/.env`, so don't count on this one. Typing it, or sending it from your phone, works too.
- **Open the menu** on the drive screen, or change the robot's set-up.
- **Press Stop** on the drive screen, in the hub app, on the 3DS or on the robot's own camera page. On the camera page it turns the camera off, so he can take a second to stop.
- **Guest mode, a party starting, a lockdown or bedtime.**
- **Turn the robot off.** Picking it up isn't enough: the real one can't feel that, so its wheels finish the move.

**Drive mode stays on** after you say stop, touch a controller or press Stop on the drive screen or in the hub app, at bedtime, when a party starts, and when he finishes by himself. So any drive screen that's open still shows the camera. "Stop drive mode", the 3DS's Stop, B on the pad, guests and a lockdown turn drive mode off as well.

If Jarvis crashes in the middle of a move, or the robot loses the Wi-Fi, it stops by itself in about half a second.

Bedtime means the hub's own bedtime: when it comes on by itself (`BEDTIME_FROM`), or when you say it's bedtime. If you've never set a time and you don't say it, nothing stops him at night.

## The limits
| What | Limit |
|---|---|
| Speed going forward | 40% of flat out |
| Speed turning, and going back | 25% |
| One move | 1.8 seconds at most |
| Moves in a go | 10 |
| Pictures in a go | 12 |
| How long a go lasts | 3 minutes |
| Pictures in a day | 60 |
| Won't set off forwards with something within | 35 cm |
| Stops going forwards for anything within | 25 cm |
| Going forwards with no echo at all | never: soft things and things at an angle send nothing back, so silence isn't a clear way. In a very big room, with nothing within about 4 metres, that means he only turns |
| Going back | only as far as he's just come forward, because nothing on the robot looks behind |
| How old the camera's picture may be while he's moving | 1 second |
| How old the picture he decided from may be | 12 seconds |
| No word from Jarvis | the go ends after 30 seconds |

The robot's own rules still hold under these: it stops itself 15 cm from anything it hears ahead, and when it hears nothing from the hub.

## What the signs look like
- **On the robot:** its phone says **Jarvis is looking** in big dark red words on white, and stays bright, for the whole go. The hub waits a moment after you ask, so it's up before the first picture he uses.
- **In the hub app on your phone:** a red bar on any of its main pages, "Jarvis is driving the robot and looking through its camera", with **Stop** on it. Tap the words to watch. It stays over a sheet that's open, like Menu or a note. Pages that open on their own, like Settings, Switches, circuits or the room in 3D, don't show it.
- **On the TV, over whatever the wall is showing:** "Jarvis is looking through the robot". If the TV's on another app or input, it can't show.
- **On the drive screen, on the TV or a phone:** the picture he's deciding from, what he's been asked, what he thinks he sees, and the move he's about to make. The picture goes when the go ends. Why he stopped stays for 20 seconds, except for guests, a party and a lockdown, which clear the screen.
- **On the 3DS and your own controller:** Jarvis is named as who's driving while he moves.

A sign only works on somebody who's near it and knows what it means. Tell people.

## How it did in the pretend room
Tried on 29 December 2026 with made-up stand-ins in place of Claude, 100 goes each unless it says:

| Stand-in | Moves | Bumps | How far in a go, or a run |
|---|---|---|---|
| Careful: looks and turns away from things | 990 | none | about 1 m |
| Careless: always "forward", whatever's there | 324 | 33, in 12 of the 100 | about 60 cm |
| Any direction at random | 580 | 11, in 4 of the 100 | about 35 cm |
| Rubbish answers, 40 runs of a minute, with new goes started as they end | 207 | none | about 13 cm |
| Trying to break out of the limits, 12 runs of nearly 7 minutes, starting go after go | 49 | 4, in 2 | about 80 cm |

- Nothing ever went faster than 40% of flat out, moved on a picture over a second old, or moved twice from one plan. The longest his wheels turned for one plan was 2.2 seconds: the 1.8 he's allowed, and the robot's own 0.4 when the "stop" is held up on the way. The worst network that could be made up got 2.5.
- With every stop, the wheels were still within 0.3 seconds. A lockdown can take 0.5.
- With the network pulled out at any point, they were still within 0.5 seconds, or 1.1 if only the camera went. If Jarvis freezes without his connection dropping, the move he's in finishes first (1.8 seconds at most) and nothing follows it.
- With a delay of 50 ms, or 300 ms there and back, he drives as normal. At 300 ms each way or worse he never moves, and says the signal's too slow or that he can't hear the robot.
- **The bumps** were soft things that send no echo (trainers, a cushion, a blanket), hard things met at a slant (drawers, a bookcase), and things he caught with his side (a radiator, a box, a bed leg). "Careful" could see the room's real map, so its clean sheet says nothing about how well Claude will do. "Careless" is the fairer guide to what the hub's limits do alone.

## What it costs
Each picture is one question to Claude Opus 5.5, the model that checks your wiring photos. Worked out from [Claude's prices](https://platform.claude.com/docs/en/about-claude/pricing) on 29 December 2026 ($4 for a million tokens in, $20 for a million out) and [how it counts a picture](https://platform.claude.com/docs/en/build-with-claude/vision), at 75p to the dollar:

| What | About | At the very most |
|---|---|---|
| One picture | 1p | 3p |
| One whole go, 12 pictures | 12p | 37p |
| A day at the limit, 60 pictures | 60p | £1.86 |

"About" is a sum, not a bill: nobody's run it yet. The kit in `lab/kits/jarvis-drives/` tries his real thinking on made-up pictures and says what each one really came to. The drive screen shows the count for today and about what it's cost. What it really came to counts with the rest of what Jarvis costs, on the spend page (`SPEND`), all but a picture he was still thinking about when he was stopped, or that Claude never answered: that one can cost up to the most in the table and isn't in the total.

## What's kept, and what isn't
- **Kept:** today's date and how many pictures have gone today, in `/data/drive-himself.json`, so a restart doesn't hand out the day's 60 again. Nothing else is in it.
- **Kept, as for any drive:** the route and the numbers of the drive he's part of, in Past drives, with no pictures (`drive.md`).
- **Kept in the logs:** for each go, what kind it was, how it ended, how long it took, how many pictures and moves, and what it cost. Never your words or what he saw.
- **In the hub's memory only:** the picture he's deciding from, what he said about it, and what you asked. They all go when the go does. Why he stopped goes 20 seconds later.
- **Not kept by the hub or Jarvis:** any of the pictures. He won't start with Record on.
- **Not up to us:** Anthropic keeps what's sent to Claude for as long as its own terms say.

## What he can't do or see
- **Nothing is covered up in his pictures.** The boxes that hide parts of a room are only for a camera that stays put. On the robot a box would sit still while the robot moved and cover the wrong thing, so there are none. If there's something you don't want sent to Claude, put it away or shut the door.
- **He says what he sees out loud,** and it's on the TV. He's told never to read out writing, numbers or names, or say who somebody is, and his code takes most of that out, but he may still say there's a letter or a box of tablets.
- **He can't see behind him or to the sides.** The camera and the sensor both face forward, and a turn isn't checked by either.
- **His sensor misses things.** Anything lower or higher than its beam, and soft or thin things: socks, cushions, curtains, chair legs, cables, a dog's tail.
- **He can't see a drop.** Not a stair, not a step.
- **He guesses what's in a picture.** He can be wrong and sound sure. "Found it" means he thinks so: look for yourself.
- **He doesn't know the house.** He has no map and doesn't know where any room is. "Robot, go to the kitchen" only sets him looking for something that looks like one.
- **He doesn't really know where he set off from.** That's counted from what the wheels were told to do, and carpet, slipping or you picking it up put it out.
- **He can't tell he's been picked up, tipped over or is running flat.** The real robot has nothing that feels any of those. The pretend one does.
- **He can't see in the dark**, or do much with a dirty or shaking camera.
- **He can't touch, carry or open anything.**

## Who may do what
| Address | Who |
|---|---|
| `GET /drive/himself` | you, the wall, Jarvis |
| `GET /drive/himself/live` | you, the wall |
| `GET /drive/himself/frame` (the picture he decided from) | you, the wall |
| `POST /drive/himself/go`, `look`, `plan`, `move`, `hold` | Jarvis, with his own key |
| `POST /drive/himself/end` | Jarvis, you |
| `POST /drive/stop` | everybody who can drive, always |

"You" is a phone or laptop logged in, from the hub's own page. The hub's own key, which Claude Code has, gets none of these but `POST /drive/stop`.

**But the hub's key is also the password you log in with.** Anything that has it, Claude Code included, could log in as you, and then see his pictures while a go you started is on. It can't start one. A login can already drive the robot by hand and see through its camera whenever drive mode's on, with this switch or without.

Jarvis's key is worth more with this on. Somebody who had it could turn drive mode on, start a go and take the pictures, up to the day's limit, so change it (`JARVIS_API_TOKEN`) if you think it's got out.

## What each message holds
For whoever changes it later. Each `POST` takes one JSON object with exactly these keys: one missing, one extra or one that's wrong is a 400.

| Address | Holds |
|---|---|
| `go` | `goal` (`look`, `find`, `back` or `forward`) and `words`, what you said, cut to 80 letters |
| `look` | `go`, the id the hub gave for this one |
| `plan` | `go`, `picture` (its number), `way` (`forward`, `back`, `left`, `right` or `stay`), `much` (`little` or `some`), and `say` and `saw`, cut to 120 letters each |
| `move` | `go` and `picture`. The same plan is never done twice |
| `hold` | `go`. The move stops and the go carries on |
| `end` | `why` and `say`. An odd one still ends it |

What the hub answers is in `api/src/modules/drive/himself-shared.ts`. A no is a 409, or a 423 in a lockdown, with `error`, the sentence for you. Every 409 has `why` too, a short code for Jarvis, like `guests` or `no-robot`. The 423 doesn't.

## When he won't
| He says | What it means |
|---|---|
| "Found it.", or where it is in his own words | He thinks he's found what you asked for |
| "That's done.", or what he saw in his own words | He's finished. If you sent him to find something, it can mean he didn't: "I couldn't see it in any of the pictures I took." |
| "I'm not sure enough to go on, so I've stopped.", or why in his own words | Claude wasn't sure of what it saw, he stayed put twice running (a step, a person or an animal in front, say), or three moves running didn't happen (nothing coming back from the sensor, say). Ask again from a better spot |
| "Stopped." | You said stop, or pressed Stop on the drive screen or in the hub app |
| "I didn't catch that, so I've stopped." | He heard you but couldn't make out the words |
| "You've got the controls, so I've stopped." | Somebody touched a controller, opened the menu or changed the set-up |
| "Drive mode's off, so I've stopped." | The big Stop on the 3DS was pressed, or drive mode ended some other way |
| "There are guests here, so I've stopped and I'm not looking." | Guest mode, or a party's started. In guest mode you may never hear this one: he goes quiet and the screens clear |
| "The hub's locked down, so I've stopped." | A lockdown |
| "It's bedtime, so I've stopped." | The hub's in bedtime |
| "That's as many moves as I get in one go, so I've stopped." | 10 moves. Ask again to carry on |
| "That's as many pictures as I get in one go, so I've stopped." | 12 pictures. Ask again to carry on |
| "That's all the pictures I get for today, so I've stopped." | 60 today. It starts again tomorrow. He also says it if the hub can't read or save its count, on a full disk say, since it takes that as a full day |
| "That's as long as I get in one go, so I've stopped." | 3 minutes |
| "I keep seeing the same thing, so I've given up." | Three pictures running were nearly alike. He may be stuck, or the wheels are slipping |
| "I can't hear the robot, so I've stopped." | It's off, or out of the Wi-Fi's reach |
| "I can't get a clear picture from its camera, so I've stopped." | No phone on the robot is set to **Robot** and ready, it's too dark, or the lens is covered |
| "The signal's too slow for me to drive safely, so I've stopped." | Nearly half a second or more to the robot and back, for 3 seconds. Or twice running Claude took over 11 seconds to answer |
| "The robot's tipped up, so I've stopped." | Stand it up. Only the pretend robot can say this today |
| "The robot's battery is low, so I've stopped." | Only the pretend robot can say this today: the real one doesn't know |
| "There's something close in front every time I try, so I've stopped." | Three tries running. Turn it round yourself, or move what's there |
| "Something keeps moving in front of me, so I've stopped." | Three tries running, what he saw had changed by the time he was ready to move. A television that's on will do it |
| "Jarvis went quiet, so the robot's stopped." | Jarvis crashed or lost the hub. This one's on the screens, since he can't say it |
| "I lost touch with the hub, so I've stopped." | The hub didn't answer him in time, or the link between them dropped for a moment. Ask again |
| "I couldn't make sense of what I was seeing, so I've stopped." | Twice running Claude didn't answer, or gave an answer he couldn't use |
| "I couldn't reach the hub. The robot stops by itself when it hears nothing." | Jarvis can't get through to the hub |
| "That go's over." | It had already ended, and the hub no longer knew why. Ask again |

And before he starts:

| He says | What it means |
|---|---|
| "I haven't heard from the robot in the last minute, so drive mode's still off." | Check it's switched on, then ask again |
| "Drive mode's off, so there's nothing for me to drive." | It went off as you asked. Ask again |
| "The robot's camera page is an old one that can't show I'm looking. Reload it on the robot's phone, then ask me again." | Just that |
| "Only Phil can send me off with the robot." | He knows your voice, and that didn't sound like it |
| "I only drive the robot when you ask me out loud, in the room with me." | You asked from your phone |
| "I haven't set off." | You said stop before he'd started |
| "It's bedtime, so I'm leaving the robot where it is." | The hub's in bedtime |
| "There are guests here, so I'm staying put." | A party's on |
| "That isn't available in guest mode.", or something else that names guest mode | Guest mode's on |
| "The hub's locked down, so nothing can be driven." | A lockdown |
| "Record's on, and none of the pictures I look at are kept. Turn Record off first." | The button on the drive screen |
| "Somebody's got the controls, or the menu's open, so I've stayed where I am." | Let go, or shut the menu |
| "I can't hear the robot, so I'm staying put." | It's off, or out of the Wi-Fi's reach. No clear picture, the day's pictures used up, and a robot that's tipped up or low on battery all end like this too, if they come before he sets off |
| "I couldn't take the robot out." or "I couldn't turn drive mode on.", and then why | The hub gave an error or didn't answer |

When he does set off he says "I'm having a look round.", "I'm off to look for it.", "I'm heading back to where I set off." or "I'm going forward a little way." Before each move he says which way, like "Left, a little.", or why he's making it.
