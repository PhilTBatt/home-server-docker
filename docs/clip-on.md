# The little screen, and the clip-on for a controller

A 0.96 inch screen on a Pico that says what's on the wall. By itself it's a gadget with no buttons.

Its program is `part_follow.py` (what it says) and `part_oled.py` (how this screen draws it), in `hub/circuits/boards/`. The hub's half is the bottom of `api/src/modules/gadgets/screen.ts`.

## The little screen
Kind `littlescreen`, part `follow`. Behind `PICO_GADGETS`, like every Pico gadget, with no switch of its own.

| Screen | Pico pin | |
|---|---|---|
| VCC | 36 | 3V3(OUT), never 40 |
| GND | 38 | GND |
| SCL | 7 | GP5 |
| SDA | 6 | GP4 |

- **What it says**: the page that's on the wall, as big as it fits, with what's highlighted small under it. With the wall's menu up, the small line is `Menu:` and the row that's highlighted.
- **It follows the wall whoever is moving it**: a game pad on the server, the TV's remote, the trackpad, a controller you built, your voice.
- **How often it asks.** Five times a second while something's moving and for 5 seconds after, then every 2 seconds. When the hub doesn't answer it waits longer each time, up to 15 seconds.
- **When it's lit.** For 20 seconds after its words change or any controller is used, then dark. The next press anywhere lights it within 2 seconds. Dark is what keeps an OLED from wearing its picture in.
- **When something's wrong it stays lit**, faint after a minute, because a black screen can't tell you anything:

| It says | What's wrong |
|---|---|
| No Wi-Fi, Can't find *name* | There's no 2.4 GHz Wi-Fi of that name in reach. The name is the one you typed, so a slip shows |
| No Wi-Fi, Wrong password for *name* | The Wi-Fi's there and refused the password |
| No Wi-Fi, Trying *name* | The chip hasn't said why yet |
| No hub, Can't find the hub | On the Wi-Fi, but nothing answered |
| No hub, That isn't my hub: set me up again | Something answered with another certificate |
| No hub, The hub refused my token: set me up again | It was removed on the phone, or set up again since |
| No hub, It answered with an error | The hub's up and unwell |

- **It says these the first time it's switched on too.** Its set-up file holds its whole program and what it is, where any other gadget's fetches the rest over Wi-Fi. So Thonny prints `wrote` nine times for it, not six.
- **With guests here** it shows the page's name (Home, if the page that was up is one guests don't get) and Guest mode, and never what's highlighted. **In a lockdown** it says Locked down and nothing else.
- **A wire that comes loose** costs the picture and nothing else. It's looked for once a second, and the picture's sent afresh every 5 seconds, so a screen whose power blinked comes back by itself.

### Showing something else
Two ticks on its card on the Gadgets page, each taken up within a couple of seconds:

| Tick | It shows |
|---|---|
| Show what's playing on Spotify | The song, big, with who it's by. Paused and nothing playing say so. A film on Jellyfin isn't in it |
| Show what Jarvis is doing | Listening, Thinking, Looking it up (and what he's looking at), Speaking, or Muted. Never what he heard or said |
| Both | Him while he's busy, and the music the rest of the time |
| Neither | The wall's page, as it comes |

Guests get the page's name and Guest mode whatever's ticked. For Jarvis it looks twice a second rather than every two, or he'd be half way through before it said so. The song comes from the one answer the hub already keeps for the wall, so the screen makes at most one call to Spotify every 15 seconds. A Spotify that's slow never holds a press up: after 0.15 seconds the last song it gave is shown, and the new one comes with the next ask.

### What the hub sends
`follow` in `GET /gadgets/mine?follow=1`, and in the reply to a press from a gadget that has this screen: `{ title, under, used }`. `title` is at most 40 characters and `under` 60, plain letters only, and `used` is how many whole seconds since any controller, the remote or the trackpad was used, or null. There's nothing in it about size, lines or letters. Asked without `follow=1`, `mine` is what it always was, because a gadget writes that reply to its flash.

What's highlighted is the wall's to know, so its page says: `lit` (the words) or `litpage` (the name of the page a tile opens) beside the screen's name in `GET /wall/jarvis`, on the read it was about to make, or within a second when the TV's own remote moved it.

### A bigger screen later
`part_follow.py` knows no pin, address or size. Another screen is another file with the same four functions, and one line changed at the top of `part_follow.py`:

| | |
|---|---|
| `fit(mine)` | find the screen |
| `page(title, under)` | lay the words out, however suits it |
| `glass(faint)` | put that on the screen, set up from the start each time |
| `dark()` | off |

The 1.3 inch kind with an SH1106 chip needs no new file: tick "The small screen's picture sits two dots to one side" on its card.

### Not tried
All of it ran on the simulated Pico, which runs real MicroPython, against a pretend hub, and the hub's half against the real API. Nobody has run it on a real Pico or looked at a real screen. Only that can show whether the letters are big enough from where you hold it (the big ones are about 5 mm tall, the small ones under 1.5), and what the Wi-Fi chip really says about a wrong password.
