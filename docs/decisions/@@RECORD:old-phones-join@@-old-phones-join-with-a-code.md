# @@RECORD:old-phones-join@@. Old phones join with a code

- Date: 2026-12-29
- Status: proposed

## Context
I have old phones, and now a tablet, that could be small screens with buttons. Each needs a key of its own, but the hub's login is far too much to leave on an old device that gets no security updates, and a gadget's key is 43 characters, too long to type.

## Options considered
- **A short code from the phone, typed on the old one** (chosen): nothing to install and nothing long to type. It needs one route that answers before anyone has proved who they are.
- **Log in to the hub on the old phone**: no new route, but whoever picks it up could do everything I can.
- **Show the ask on the old phone and tap Allow, as the wall does**: any device on the network could put an ask in front of me at any time. With a code, nothing can start until I tap.
- **Plain http for browsers with no TLS 1.2** (Android's own before Android 5: https://caniuse.com/tls1-2): not built. The key would cross the Wi-Fi where anyone on it could read it. That was Claude's pick, and the question is still open to me.
- **An app**: one more thing to build and keep, and hard to put on the oldest ones.

## Decision
A new gadget kind, `oldphone`, with its own switch, `OLD_PHONES`, off to begin with because it opens a door (record 0260). It needs `PICO_GADGETS`. The code, its 10 minutes, the five tries and the switch were Claude's picks. A tap on the Gadgets page makes an 8-digit code, kept in memory only: one at a time, good for 10 minutes, used once, and ended by five wrong tries. `POST /gadgets/join` swaps it for the gadget's key, over https only, with a body of 256 bytes at most, and is refused in guest mode and a lockdown. Joining replaces the key it had before.

The key stays in that browser's storage. It reads the old phone's own page and presses its own six buttons, like any gadget's key, and it can't answer yes for Jarvis.

## Confidence and the case against
Fairly confident about the code: with five tries at a hundred million, guessing one is about a one in twenty million chance. Not yet tried on a real old phone, only in a current browser.

The case against: it's another door with no login in front of it, and one more switch when there are too many. With it on, the door answers nothing useful until I tap, but it does answer. Anyone on my Wi-Fi could also use up the five tries and stop a phone joining. That gets them nothing. The key is also readable by anyone holding the unlocked phone, until I remove it.

## Consequences
- A device whose browser can reach the hub over https can be a small hub screen, with its buttons changed from the Gadgets page.
- The page has to stay in old-style JavaScript and CSS, whatever the rest of the hub does.
- The oldest phones can't open it.
- Old phones are saved in `old-phones.json`, apart from the other gadgets, and their one part is never written down. The hub from before can't read a gadgets file with a kind it doesn't know, and would then take no gadget's key at all. This way an undo only stops the old phones.
