# The little screen, and the clip-on for a controller

A 0.96 inch screen on a Pico that says what's on the wall. By itself it's a gadget with no buttons. On top of an Xbox controller, with a second Pico reading the controller over its cable, it's the clip-on.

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

- **It says these the first time it's switched on too.** Its set-up file holds its whole program and what it is, where any other gadget's fetches the rest over Wi-Fi. So Thonny prints `wrote` nine times for it (ten for the clip-on), not six.
- **With guests here** it shows the page's name (Home, if the page that was up is one guests don't get) and Guest mode, and never what's highlighted. **In a lockdown** it says Locked down and nothing else.
- **A wire that comes loose** costs the picture and nothing else. It's looked for once a second, and the picture's sent afresh every 5 seconds, so a screen whose power blinked comes back by itself.

### Showing something else
Two ticks on the Gadgets page, behind its three dots, each taken up within a couple of seconds:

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

## The clip-on
Kind `clipon`, with the parts `wire` (`part_wire.py`) and `follow`. The controller's cable goes into a second Pico, the reader, which says what's held down along one wire. This Pico turns that into presses.

| Out of the box | |
|---|---|
| A | Picks what's highlighted |
| B | Back |
| X, Menu | The menu |
| Y | Home |
| D-pad | Moves the highlight |
| LB, RB | The place before, the place after |
| View | What every button does |
| LT, RT, Xbox, Share, the sticks pressed in | Nothing yet |

All of them are changed on the Gadgets page (open its row and tap a button), like any other gadget's. The sticks themselves don't come down the wire. A button that does nothing says so on the small screen for 3 seconds. A can say yes when Jarvis asks something, and B no, by the same rules as a game pad: only what's on his short list, only once the TV shows the question, and never with guests or in a lockdown.

### Building it
Say "walk me through the clip-on" and Jarvis takes you through it a step at a time on the wall, with what to see at each one. The case is in the Design studio, and [`clip-on-case.md`](clip-on-case.md) has the sizes to measure.

The screen is wired as above, to the first Pico. Then three wires between the two:

| Reader (the second Pico) | Clip-on (the first) | |
|---|---|---|
| 1, GP0, or the pin its program sends on | 2, GP1 | what's held down, 115200, 3.3 V |
| 3, GND | 3, GND | without it the wire means nothing |
| 40, VBUS | 40, VBUS | 5 V, for the reader and the controller |

- **Power goes into the first Pico's socket**, from a phone charger. The reader's own socket is where the controller goes: an adapter that turns micro-USB into a full size USB socket (sold as OTG), then the controller's USB-C lead.
- **The second Pico must never be plugged into a computer while its power wire is on.** Its pin 40 would be joined to the computer's 5 volts and the charger's at once. Take that wire off at both ends first.
- Put the reader's program on it before anything's wired.
- The clip-on only listens. Its GP0 is left as an input, so the signal wire on pin 1 by mistake harms nothing. On pin 3, ground, it shorts the reader's output: pull the power and move it. The 5 V wire one pin out can kill a Pico.

### What counts as a press, and as letting go
The reader's first program, from 25 December, doesn't say when the last button is let go: that change is an empty line, and it isn't sent. So the same line twice could be a second press, or the first one repeated. A wire can't be allowed to guess, so:

| | With the first program's lines | With the lines below |
|---|---|---|
| A press | A name that wasn't in the line before | The same |
| Letting go | Straight after the press | The name gone from a line, or no good line for 0.4 seconds |
| The same line again | Nothing, ever. The screen says "Same button: press another first" | Still held |
| Down twice running | **Counts once**, until another button is pressed | Counts twice |
| Holding (to talk, to go on turning up) | **Never** | After 0.4 seconds of the reader still saying so, and only while it does |
| What's down as it starts or the controller's joined | Not a press | The same |
| Half a line, noise, a letter gone wrong | Nothing counts for 0.3 seconds. A name that has lost its first letter can still be another button (RB, B) | Caught by the sum, and the next line puts it right |
| Switched on with the controller already in | Its one `ready` goes by before the clip-on is listening, so the screen says "Can't hear the reader" until the first press, which isn't counted | Heard straight away |
| The reader unplugged | Can't be told from nobody pressing | Let go in 0.4 seconds, and the screen says so in 2.5 |

**The reader wants its 28 December program before the D-pad is any use**, because pressing down three times counts once without them. The clip-on takes either, with nothing to set: the first good new line switches it over.

"Can't hear the reader" and "Not a controller I know" stay lit, faint after a minute, because the controller's own buttons can't light the screen to show them. "No controller" goes dark after 20 seconds like anything else.

A button said to be down for 30 seconds together is let go anyway, and has to be let go for real before it counts again. A press the hub didn't hear within a second and a half is dropped, not done late.

### Joined to the server by Bluetooth as well
Then every press is heard twice, once each way. The hub counts it once:

- **Two presses of the same button within 0.4 seconds, one each way, are one press.** Whichever is heard first is done. The other is answered and does nothing. A clip-on's press is told with how old it is, so one that was held up still finds its other half.
- **After two of those the hub knows they're one controller**, and from then the clip-on's buttons are the ones that count: X is the menu, not the pad's Tell me more. A button the clip-on leaves alone (LT, RT, Xbox, Share and the sticks pressed in, to begin with) is still the pad's, and so are the sticks, so holding the right trigger to talk works as it did.
- **While Jarvis is asking something the pad's come first**, so one press is one answer.
- **While a robot's driven**, the buttons that drive it do nothing on the clip-on, so holding A to go doesn't pick something on the wall as well. B leaves drive mode, as it does on the pad.
- **Somebody else's controller is another one**, with its own name. If the hub ever takes theirs for yours by chance, one press of theirs is lost and it's put right within 2 seconds.
- It needs the reader's new lines, and the small screen left ticked in What's fitted, because the clip-on tells the hub that its reader has a controller when it asks what to show. With the first program's lines the first of each pair counts, so which buttons you get depends on which way was quicker.
- Joined to the TV's own browser instead, the same step heard twice is done once, as it always was. But a button that does one thing on the pad and another on the clip-on (X and Y) does both, so change one to match or leave the controller off the TV.

An Xbox controller may well drop its Bluetooth when a cable's in it. Nobody has checked with this one.

### The lines the reader should send
Plain letters, 115200 baud, 8 bits, no parity, one stop bit. Every line ends with a newline (`\n`), and `\r\n` is taken too.

| Line | When |
|---|---|
| `started` | Once, as the reader starts |
| `no controller` | Once a second while there isn't one |
| `ready` | Once, when a controller has joined. The next line is what's held |
| `not known` | Once, when what joined isn't one it knows |
| *held*`*`*sum* | While a controller's joined: **at once on every change, letting go of the last button included, and again every 100 ms while nothing changes** |

*held* is the names that are down, in the order below, one space between them, nothing before the first or after the last. With nothing down it's empty, so the line is `*00`.

`A` `B` `X` `Y` `LB` `RB` `LT` `RT` `up` `down` `left` `right` `menu` `view` `xbox` `share` `LS` `RS`

*sum* is two capital hex digits: every byte before the `*`, exclusive-ored together.

| Held | The line |
|---|---|
| nothing | `*00` |
| A | `A*41` |
| A and RB | `A RB*71` |
| the D-pad's up with Y | `Y up*7C` |
| LB, the left trigger and the left stick pressed in | `LB LT LS*09` |

When the controller goes, it stops sending held lines and says `no controller`.

The 28 December program sends these. This is the heart of it, in C for the Pico SDK. `held` has one bit a button, A the lowest and RS the 18th:

```c
#include <stdint.h>
#include <stdio.h>
#include <string.h>

static const char *const names[18] = {"A", "B", "X", "Y", "LB", "RB", "LT", "RT", "up", "down", "left", "right", "menu", "view", "xbox", "share", "LS", "RS"};

static int held_line(uint32_t held, char line[80]) {
    int at = 0;
    for (int i = 0; i < 18; i++) {
        if (!(held >> i & 1)) continue;
        if (at > 0) line[at++] = ' ';
        size_t length = strlen(names[i]);
        memcpy(line + at, names[i], length);
        at += (int)length;
    }
    uint8_t sum = 0;
    for (int i = 0; i < at; i++) sum ^= (uint8_t)line[i];
    return at + snprintf(line + at, 5, "*%02X\n", sum);
}
```

And in its main loop, with `joined` true from `ready` until the controller goes, and `now` from `to_ms_since_boot(get_absolute_time())`:

```c
static uint32_t said, said_at;
static bool any;
if (!joined) any = false;
else if (!any || held != said || now - said_at >= 100) {
    char line[80];
    int length = held_line(held, line);
    uart_write_blocking(uart0, (const uint8_t *)line, length);
    said = held;
    said_at = now;
    any = true;
}
```

The longest line is 69 letters, 6 ms on the wire. The program's own loop has been run on a computer with made-up reports, and its lines fed to the clip-on's on the simulated Pico: every button came through once down and once up. **Nobody has run the reader with a real controller yet**, with either program.

### Not tried
The clip-on's half ran on the simulated Pico, which runs real MicroPython, with lines put on its serial pin byte by byte at 115200: noise, half lines, letters changed, a line repeated, the reader pulled off in the middle of a hold, the hub gone and the screen's wire loose. The reader's own program isn't in this repo, and neither it nor the clip-on has met a real controller.

For the small screen, all of it ran on the simulated Pico, which runs real MicroPython, against a pretend hub, and the hub's half against the real API. Nobody has run it on a real Pico or looked at a real screen. Only that can show whether the letters are big enough from where you hold it (the big ones are about 5 mm tall, the small ones under 1.5), and what the Wi-Fi chip really says about a wrong password.
