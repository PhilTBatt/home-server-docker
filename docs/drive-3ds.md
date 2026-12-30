# Driving with the 3DS

An app for the 3DS that drives the robot. The robot's view is on the top screen. The map, the views, the speed and a big Stop are on the bottom one, and the Circle Pad drives. No TV and no casting.

**Nobody has run it on a real 3DS yet.** What has been tried, and what hasn't, is at the end.

## Which 3DS it is
It works out which it's on by itself, so this only says what to expect: a New one should show the picture more smoothly.

- **A New one** has a small grey nub above the A, B, X and Y buttons, and ZL and ZR beside L and R.
- **An older one** has neither.
- The model number is printed on the back. Nintendo lists where to look: https://en-americas-support.nintendo.com/app/answers/detail/a_id/58879 .

## Before anything else: it has to be able to run homebrew
Homebrew means apps Nintendo didn't make. A 3DS can't open one until it's been set up for it, once, with this guide: https://3ds.hacks.guide/ . Read its Key Information page first: https://3ds.hacks.guide/key-information.html .

What that risks, in the guide's own terms:
- There's a very small chance of the console no longer starting, mostly from skipping a step.
- It shouldn't lose anything, but an SD card can go bad at any time. **Copy the whole card to a computer first**, the `Nintendo 3DS` folder above all.
- Going ahead is your own choice, and nobody puts it right for you.

This app adds nothing to that. It doesn't change the console, and it never touches games or saves.

## Putting it on
1. **Make its key.** On the phone: Gadgets, the plus (Add a gadget), Handheld. It gives you a file called `home-hub-drive.json`. That file is a key to the hub, so don't send it to anybody.
2. **Turn the 3DS off**, take the SD card out and put it in a computer.
3. In the card's `3ds` folder, make a folder called `home-hub-drive`. If there's no `3ds` folder, make that first, at the top of the card.
4. Put both files in it:
   - `3ds/home-hub-drive/home-hub-drive.3dsx`
   - `3ds/home-hub-drive/home-hub-drive.json`
5. Put the card back, turn the 3DS on, open the Homebrew Launcher and pick **Home Hub drive**.

The hub needs `DRIVE_MODE` on. The 3DS needs a 2.4 GHz Wi-Fi with WPA2: it can't see 5 GHz, and Nintendo lists no WPA3 for it (https://en-americas-support.nintendo.com/app/answers/detail/a_id/498).

## Driving
| | |
|---|---|
| Hold L or R | Drives. Letting go stops it |
| Circle Pad | Forwards, back, and leaning |
| D-pad left and right | Turns |
| X | Next view |
| Start | The menu |
| B | Leaves, which turns drive mode off |
| Bottom screen | Tap a view, Slower, Faster or Stop |

**Turn by tilting** is in the menu. Then leaning the whole console left or right turns the robot, as well as the D-pad. However you're holding it when you press L or R counts as straight on.

**Practise with the pretend one** drives a made-up robot in a made-up room. That robot runs on a phone or laptop, so open `https://hub.home/drive-pretend.html` on one first.

The menu's list is worked with the D-pad and A, or by tapping. If a laptop or the TV is showing the drive screen as well, the Circle Pad and L or R work the menu on that one.

A picture goes grey after a second and a half, and after five it's gone. Until there's a new one the robot goes at two fifths of the speed, since you can't see where it's going.

Shutting the lid lets go of the controls. When it opens, let go of L and R and hold again. The same goes for a lost connection.

## Out of the house
Join your phone's or laptop's hotspot with the relay running (`docs/drive-away.md`). It tries the hub's home address first, then whatever is sharing the Wi-Fi, on port 8443. Both have to prove they lead to the hub before it says anything.

## When it says something's wrong
| It says | What to do |
|---|---|
| No key on the SD card | The `.json` isn't in `3ds/home-hub-drive`, or its name has changed |
| That key can't be read | Make a new one on the phone |
| No Wi-Fi | Check the wireless switch, and that the Wi-Fi is set up in System Settings |
| Can't reach the hub | At home, is the hub on? Out, is the relay running? |
| That isn't your hub | Something else answered. If the hub's certificate was made again, make a new key |
| Check the date | Set the date and time in System Settings. It can be up to about a day out |
| The hub refused this key | The gadget was removed, or a newer key was made |
| This app couldn't start | It ran out of room. Close it and open it again |
| Drive mode isn't set up | `DRIVE_MODE` is off on the hub |

## Taking it off
Delete the `home-hub-drive` folder from the card's `3ds` folder. That's all of it. On the phone, remove the Handheld from Gadgets, so its key stops working. To take homebrew off the console as well, use the guide's own page: https://3ds.hacks.guide/uninstall-cfw.html .

## Building it
The code is in `handheld/3ds/`: `shared/` is everything that doesn't need a 3DS, `source/` is the console's own part.

It needs devkitPro's kit: https://devkitpro.org/wiki/Getting_Started . On Windows that's their installer, then in the MSYS window it adds:
```
pacman -S 3ds-dev 3ds-mbedtls 3ds-libjpeg-turbo
```
Then `make` in `handheld/3ds` gives `home-hub-drive.3dsx`.

`bash handheld/3ds/test.sh` checks everything but the console's own part on an ordinary Linux machine with gcc, Node, and the mbedTLS, libjpeg and zlib headers. With `KIT` set to the drive mode kit's folder it also drives the pretend robot for five minutes and makes a picture of both screens in every state, in `handheld/3ds/test/out/shots`.

`data/letters.bin` is the hub's own font, Sora, as dots (its licence is `hub/fonts/OFL-Sora.txt`). `tools/letters.py` makes it again.

## What's been tried
On 26 December 2026, with a pretend hub, robot and cameras:

- **The shared part, on a computer:** five minutes over a real locked connection, with every fault in the table above forced once, and about 12 pictures and 19 stick messages a second. Its pictures of both screens were looked at in every state. It also got through a real Caddy with its own certificates.
- **The finished app, in an emulator (Azahar), as an old 3DS and as a New one:** it found the hub, turned drive mode on, showed the picture, drove, turned, tilted, changed views and speed, worked its menu, came back after a cut connection, and stopped and closed cleanly.

**Not tried, because it needs a real 3DS:**

- How many pictures a second an old or a New one manages. The aim is 10 and 15. The emulator can't say.
- The lid, the HOME button and sleep. They were tried on a computer with a stand-in lid only.
- Real Wi-Fi, a real hotspot, and finding the hotspot's own address.
- Whether tilting right turns right. The emulator's makers say which way round the sensor is, and that's what this follows.
- How long the first connection takes on an old one.
