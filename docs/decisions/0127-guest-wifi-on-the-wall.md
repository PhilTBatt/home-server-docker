# 0127. Guest Wi-Fi on the wall

- Date: 2026-11-29
- Status: accepted

## Context
Ideas doc 83: when guests are over, "Jarvis, show me the Wi-Fi code" should put a QR code for joining the main network on the wall, so nobody reads the password out. The wall shows everything to the room, the code is the password in another form, and every paired screen reads the wall with its own token, so this is security-sensitive: a secret of Phil's is shown to whoever is in the room, on purpose.

## Options considered
Where the secret lives and who gets it:
- **`WIFI_SSID` and `WIFI_PASSWORD` in `api/.env`, given only to the wall's page while it's open and the mode is guest**: chosen. They're read only with `GUEST_WIFI=on`, checked by name (errors never repeat a value), never logged, never in `GET /wall`'s picture, the page list or the map of maps. `GET /wall/pages/wifi` gives the code only while the page is open (`openOnlyPages`, at most its two minutes) and only while the hub's mode is guest; outside guest mode it says so and gives no code. The wall also checks its own picture's mode before drawing, and forgets the code it holds as soon as the page closes.
- **The code always, in any mode**: not chosen. Phil asked for it in guest mode, and outside it nobody needs it.
- **A read tool for Jarvis and Claude Code**: not chosen. Every new source is usually readable by both, but this one is a password: no model needs it to show the page, and `open_wall_page` already opens it by name. Jarvis's code words come from the page list, so "show me the wi fi code" works in a guest chat like every page's words.

What the wall gets:
- **The password as text beside the code**: not chosen. It helps a guest with a laptop, but the page is the code and the network's name only; Phil can still say it.
- **The Wi-Fi text, for the wall to encode**: not chosen. The hub makes the QR matrix itself and sends rows of 0 and 1, so the password never travels as text, even to the wall.

The encoder:
- **A package**: not chosen; no packages without asking.
- **A small encoder of the hub's own** (`api/src/modules/wifi/qr.ts`): chosen. Byte mode, error correction M, versions 1 to 10 (up to 213 bytes, enough for the longest name and password with every character escaped), the standard's eight masks and penalty rules. Tested against the standard's published tables (Reed-Solomon for HELLO WORLD at 1-M, the format and version bits, the byte capacities) and, when written, every version and mask was read back with OpenCV's QR decoder.

The Wi-Fi text is the common `WIFI:T:WPA;S:<name>;P:<password>;;`, with `\ ; , " :` escaped by a backslash, and a name or password that could be read as hex put in double quotes, as ZXing's notes on the format say (checked on 29 Nov). Only WPA: an open or WEP network isn't offered. `GUEST_WIFI` needs `WALL` and `MODES` on and is a wall setting, not a switch chore, so the runner's list doesn't change.

## Decision
With `GUEST_WIFI=on` the wall has a "Join the Wi-Fi" page (`wifi`), opened by "show me the wi fi code" and the like, which in guest mode shows a QR code for the main network and its name, made by the hub from `WIFI_SSID` and `WIFI_PASSWORD`, for two minutes at most.

## Confidence and the case against
High that the code reaches only the wall, only in guest mode and only while the page is open; medium that every phone's camera reads it from a projected wall (it's black on white, with a quiet zone of four, at about 470 pixels on a 1280 by 720 wall).

The case against:
- **It shows the main network's password to the room.** Anyone who photographs the code has it. That is the point of the page; a separate guest network would be safer, and the same settings would take its name and password instead.
- **The hub's token can read it too.** `GET /wall/pages/wifi` takes the hub's token like every page, so anything holding `API_TOKEN` can read the code while the page is open in guest mode. No tool asks for it.
- **Guest mode is the only gate.** If guest mode is left on, any of Phil's words that open the page show the code.

## Consequences
- With it off, nothing reads the two settings, the page isn't listed, can't be opened and Jarvis's words are as before.
- A change to the password means changing `api/.env` and restarting the API.
- Putting `wifi` on `WALL_PRIVATE_PAGES` hides it in guest mode, which is the only mode it shows in, so it would never show.
