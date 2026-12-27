---
paths:
  - "handheld/3ds/**"
  - "api/src/modules/gadgets/handheld-file.ts"
  - "docs/drive-3ds.md"
---

# The 3DS app

- `handheld/3ds/shared/` is plain C that builds with gcc on anything; `source/` is the only place that may include `<3ds.h>` calls or citro2d (`shared/plat.h` picks the lock and thread types and nothing else). Anything that can be decided without a console goes in `shared/`, so `bash handheld/3ds/test.sh` can check it.
- Three connections, three threads (`hub.c`): `drive_work` (sticks, and every other ask that changes something), `look_work` (`GET /drive`, then `/drive/live`), `eye_work` (pictures). Driving outranks drawing and drawing outranks pictures. Nothing in `drive_work` may wait for a look or a picture.
- The robot stops when in doubt: `sticks_push` counts a reading of the controls over 200 ms old as let go, and `sticks_let_go` makes him let go of L and R before they count again. It's called for the lid, a lost connection, Stop, a trouble of any kind and drive mode starting. Never clear `needs_letting_go` anywhere but on a fresh reading with nothing held.
- `once` on a link means a dropped ask isn't sent again. Sticks have it on, so a reconnect never carries an old "go".
- Sockets never block: every wait is `patience`, which sleeps 2 ms and looks at `cut`. A blocking call to the console's network service may hold up the other threads. `cut` is cleared by the thread that owns the link, before it looks at `asleep`, never by `link_ask`.
- After the lid or lost Wi-Fi, `renew` makes the look thread wait until the other two links aren't `busy`, then starts the console's network service again (`plat_net_again`), and keeps trying until that works. Never look at `sock` to tell whether a link is in use: it's -1 part of the way through connecting too.
- The look link always tries the hub's home address first, as the contract says (`from_home`). The other two start with the way the look link just found, so a hotspot doesn't cost them the wait as well.
- The certificate is always checked against the root in the key file, by name. The dates are checked with 26 hours to spare, because the console's clock is set by hand and has no time zone. The key is written in one place (`link_ask`), after the check.
- `json.c` is strict and `look.c` refuses a look with a key missing or added, as `readLook` does. The numbers and words in `shared.h` and `shared.c` are `hub/drive-shared.js`'s: `test/agree.test.mjs` fails if they part.
- Both screens are drawn by `screens.c` into RGBA memory with the alpha already multiplied in, so what the tests draw is what the console shows. citro2d only stretches the camera's picture and lays the drawing over it. Every key on the bottom screen is at least 44 dots each way and `check.c` proves none overlap.
- The menu's own list is moved by the D-pad and picked with A or a tap, not with the Circle Pad and L or R: those go to the hub as sticks, and work the menu on a laptop or TV that's showing it. With both on one control, one press would pick two different things.
- `sight` says how old what he can see is, for `calm`: with a camera chosen and no picture under `PICTURE_FORGET_MS`, that's the oldest there is, never -1, or losing sight would speed him up. `forget_picture` drops one that old, so it's off the screen as it is on the page and the wall.
- A press goes out as its bit on in one message and off in the next (`waiting` and `sent` in `sticks.c`), so two quick taps on Faster count twice.
- Pictures stay in three slots in memory. The only file the app writes is `settings.json`, for the tilt.
- `upload` in `source/main.c` doesn't flip: the first line of memory is the top of the screen. Flipped, both screens and every tap are upside down.
- `picture_step` drops the size a picture is read at when that takes too long. The size the camera sends isn't the 3DS's to change.
- A new file in `shared/` is picked up by both builds. `make` needs `DEVKITARM`; the built app is never committed.
