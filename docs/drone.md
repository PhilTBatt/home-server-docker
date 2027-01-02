# The pretend drone

A small drone in a made-up bedroom, flown in the browser. It's for learning to fly, and for trying how the Nunchuk and Jarvis would work with a real one, before buying anything. It takes the same words as a Ryze Tello, a small drone with guards round its propellers.

## Fly it
Open Drive mode, then **The pretend drone**, or go to `https://hub.home/drone.html`. Press **Take off**. It goes up 80 cm and stays there by itself.

| | Fly | Up and down | Turn | Take off, land |
|---|---|---|---|---|
| On the glass | left stick | right stick | right stick | the button |
| Nunchuk | hold Z, push, pull or lean it | hold Z, stick | hold Z, stick | hold C for a second |
| Controller | hold the right trigger, left stick | right stick | right stick | Menu |
| Keyboard | hold Space, W S Q E | hold Space, arrows | hold Space, A D | M |

Let go and it stops and hovers. **Slow** changes the speed: on Fast it can hit something hard enough to be knocked down. **Its camera** shows what the drone sees.

With the page open and in front, Jarvis can fly it too: "drone, take off", "drone, forward 50", "drone, up half a metre", "turn the drone left", "drone, stop", "drone, land". With no distance it goes 50 cm, and with no angle it turns 90 degrees.

## How it stays safe
The same rules a real one would need:
- No sticks heard for half a second: it stops where it is.
- No word at all for three seconds: it lands itself. Hiding the page lands it too.
- Battery down to 10%: it lands itself, and won't take off.
- A move that touches something stops there and says so.

## Make something go wrong
Under **More**: a lost signal, a flat battery, a draught, and a plain floor or dim light. The last one matters for a real Tello. It holds still by watching the floor with a small camera, and its manual says that gets worse over a plain floor or in dim light. Here it wanders off, and you have to hold it.

## What's real and what isn't
Real: the words, 20 to 500 cm a move, 1 to 360 degrees a turn, and about 13 minutes on a battery. Made up: how fast it goes, how it leans, how hard a knock has to be and how much a draught moves it. None of that was measured on a real drone.

## If a real one comes later
- A Tello makes its own Wi-Fi and the device talking to it has to join that. The server only has Wi-Fi, so joining a Tello's would take it off the house's. It would need a second Wi-Fi adapter, or a small board between the two.
- A browser can't send the kind of message a Tello listens for (UDP), so something on the server would pass the words on.
- It would need its own decision record, a switch that's off to begin with, and words that only count in your voice.

## Where it is
| File | What's in it |
|---|---|
| `hub/drone-pretend.js` | The drone: its words, how it flies, what it bumps into |
| `hub/drone.html`, `hub/drone.css`, `hub/drone.js` | The page, and listening for Jarvis |
| `hub/src/drone/view.ts`, through `hub/src/drone-view.tsx` | The drawing, in the pretend robot's room |
| `hub/drive-pretend-room.js` | The map of the room, shared with the pretend robot |
| `api/src/modules/drone/` | Passes a word from Jarvis to the open page and its answer back. Kept in memory only |
| `jarvis/src/drone-words.ts` | What you can say |
