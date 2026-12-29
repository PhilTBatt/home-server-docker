---
paths:
  - "away/**"
  - "docs/drive-away.md"
  - "hub/circuits/boards/gadget_link.py"
  - "hub/circuits/boards/part_screen.py"
  - "hub/circuits-away.test.js"
  - "hub/circuits-controller-drive.test.js"
  - "hub/circuits-controller-drive-stops.test.js"
  - "hub/circuits-controller-drive-bench.js"
  - "api/src/modules/gadgets/screen.ts"
  - "api/src/modules/gadgets/pico-setup.ts"
---

# Away from home, and the controller that drives

What it's for and how to turn it on: `docs/drive-away.md`. Why the relay is shaped as it is: record 0365.

## The link's second Wi-Fi
- `nets()` in `gadget_link.py` is home and, with `OTHER_WIFI_NAME` in `secrets.py`, one more. `choose(which)` is the only place that joins either. A gadget with no second one takes none of the new paths: no scan, no early give-up, the same 20 seconds between tries.
- Home is always tried first. In `joined()`, `gone()` (the chip saying the network isn't there) only cuts short a try at home, never at the other, or with neither there it would swap every second or two. `join()`, at the start and on waking, cuts either short.
- `homeward` is the one call that holds the loop up: a scan has no form that doesn't wait, and takes a second or two. So it runs only on the other Wi-Fi, at most every `HOMEWARD`, never within `BUSY` of a press or of a `/drive` answer saying `on: true`. Never call it from anywhere else. Leaving the hotspot to try home blind would lose the connection each time instead.
- `ways()` is the usual three places on 443 and then the gateway on `RELAY` (8443), the same `find`, the same `wrap_socket`, the same `CERT_REQUIRED`. **Never add a place that skips it, and never send anything before it.** `at == DOOR` is remembered for the Wi-Fi it worked on (`through`), in memory only: the file `place` is for the usual three.
- A wrong certificate at the gateway is not "That isn't my hub: set me up again". At home it's usually the router's own page, so it counts as nothing there; on the other Wi-Fi it's `not-relay`. And at home, once a usual place has shown a wrong certificate, the gateway isn't asked at all: it's a wrong clock or a hub to set up again, and the router can't help with either.
- The set-up body takes `otherWifiName` and `otherWifiPassword`, both or neither. They're treated as the first two are: into the one file, never kept, never logged, and masked and forgotten by the page.

## The relay
- Bytes in, bytes out. It never ends the encryption, never holds a key, and never listens on more than the hotspot's own address. If a script can't tell which address is the hotspot's, it opens nothing: `relay.sh` asks before it uses a `wlan` address, typed in or found, since that can be a Wi-Fi the phone has joined, and never takes one of the names in `never`.
- `relay.sh` runs `socat` in a process group of its own (`set -m` round that one line) and stops the whole group, or a connection already open would outlive it. It looks every 5 seconds for the hotspot's address and stops when it's gone. On Windows what was put on stays on, through a restart too, until `relay-off.ps1`.
- On Windows, leaving out `listenaddress` means every address, so it's always given. `Remove-Relay` takes away only port 8443 to 443 and its own firewall rule, never `portproxy reset`.
- The `.ps1` files are plain letters only: Windows PowerShell 5.1 reads a file with no mark at its start in the machine's old code page. Nothing newer than 5.1 either.
- `bash away/relay.test.sh` runs the phone's script against a pretend `ifconfig` and `socat`, reads the Windows ones, and runs them against pretend Windows commands where `pwsh` is there (`relay-windows.test.ps1`). It isn't in README's list, since nothing in `away/` runs on the server.

## The controller
- While drive mode is on (`drive` in `part_screen.py`) its buttons are the robot's and none of them reaches the wall. `rested()` at both ends of that, and it reads the pins itself: what's down as it starts or stops, seen by the loop or not, counts for nothing until it's let go, or the B that leaves would press Back on the wall and the A that said yes would drive.
- It finds out with `GET /drive`, not by sending sticks, so nothing is posted while drive mode is off. A 404 (the switch) is asked again after a minute.
- `sticks` is worked out as it's written to the connection, like a press's `ago`, and `still` reads the pins again right then, so a joystick or an A let go of while the last message was on its way isn't sent as held. The joystick is sent with A let go too: the hub ignores it for driving, and the drive menu moves by it.
- `STOPS` is `stopWords` from `hub/drive-shared.js` and `BITS` its `buttons`; a test compares them.
- The one question comes only after his own pick from the menu (`picked`) and only when the page that opened is `drive` (`drive` from `screen.ts` is that page's name as its row has it, and must be the row he picked). Never ask because the page is up for some other reason, and never cut the name one way in the row and another way in `drive`.
- **A press is noted when it happens** (`sample`, every 10 ms, while the loop waits for the hub) and played in order, so a quick tap isn't lost when the hub is far away. `moved` drops a note that's the press it has already seen (`SAME`) or too old for the hub to take (`STALE`). `held` still needs the button seen down on the same pass.
- With the wall's own menu up, `screen.ts` sends the same rows as the wall draws (`onTheWall`) and says `late`, because the wall tells the hub where its highlight is up to a second later. Up and down then move the small screen's highlight at once (`guess`), and the wall's word replaces it. It's still the wall's highlight, not a second one: a new way to move in that menu goes in both.
- Names are cut on the hub at a whole word (`wholeWords`, 19 letters, what fits at the smaller size), and the program picks the size. Never cut a word on the Pico to make it fit.
- The arc is drawn a row at a time in the driver's one row of memory. Never build a picture. `part_screen.py` takes about 71 KB of a Pico's memory to read in, and a whole drive ran in a 136 KB heap on a desktop build with real encryption (a Pico WH has about 190 KB). Measure both again before it grows much.
