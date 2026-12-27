# 0359. Pairing a game controller from the phone

- Date: 2026-12-25
- Status: accepted

## Context
Pairing one Xbox pad with the server by hand took an evening on 24 December 2026: a package missing, two software switches off, lines that have to be typed one at a time while a search runs, and a pad that said it was connected and did nothing. Phil wants it on the phone's Gadgets page. The API runs in a container that can't reach the server's Bluetooth. The runner outside Docker (record 0073) can, and it is as powerful as root because its user is in the `docker` group, so each new job on its list needs a decision. This one also makes the server listen to devices nobody in the house may own.

## Options considered
How the page reaches Bluetooth. Phil said yes to the first on 24 December, and to not doing the other two:
- New fixed jobs for the runner: chosen.
- Give the API's container Bluetooth or the system bus: a web page would then control more of the server than it needs. Not chosen.
- Only a command for a terminal: he would still need the terminal. Not chosen.

What needs root (turning on the software switches, two lines in `/etc/bluetooth/main.conf`). Claude's picks:
- The page says exactly what is missing and gives one command, `sudo bash host/bluetooth-setup.sh`, which Phil runs once. Nothing the page can reach runs it or changes a system file: chosen.
- Let the runner's user do it with a `sudo` rule: a request from the web would then end in root by design. Not chosen.
- Keeping the switches on after a restart: a udev rule of one line that turns Bluetooth's switches on as they appear, and never again after, so they can still be turned off: chosen. A systemd unit that runs a loop does the same with more to install, and a tmpfiles line can't tell a Bluetooth switch from the Wi-Fi's. systemd itself also saves and restores these switches, so the rule may never be needed: it's there because that wasn't tried.

How the runner drives `bluetoothctl`. Claude's picks, from reading the source of the version on the server (5.85):
- One `bluetoothctl` fed lines through a pipe, as the hand-typed run was: its answers come mixed with its prompt and with news of every device nearby, and each has to be waited for. Not chosen.
- One command at a time, with two held open beside them: `--timeout N scan on`, because pairing only works while something is searching, and `--timeout N agent on`, because the service only makes a key to keep while something is registered to answer for pairing: chosen. Each answers with an exit code, and the two held open end by themselves.

## Decision
- **Four jobs, no words from anyone.** `bluetooth-look`, `bluetooth-on`, `bluetooth-pair` and `bluetooth-forget-<id>`, where the id is exactly twelve of `0-9a-f`. Nothing else reaches the runner from the page.
- **Only from the phone's tap**: its login on the hub's own page (`refusedTap`). The hub's token, Jarvis, Claude Code, the wall, a gadget and `POST /chores/<job>` are all refused. Guest mode and a lockdown refuse it, a guest is told nothing, and the runner asks about a lockdown again every few seconds while it looks and once more before it pairs.
- **Game controllers only.** A device is paired only if its class, its appearance or the icon the service gives it says game controller, and none of the three says anything else. That is checked before pairing and again after: one that has turned into something else is forgotten at once. Its name is never taken as proof.
- **A minute at most**, only after the tap. Of two controllers asking, the nearest by signal is paired, and the page says there were two.
- **What else is nearby** is counted, and never named, kept or logged.
- **No device's address leaves the runner.** The page knows a controller by twelve characters of a SHA-256 of its address and a secret made on the server, in a file only Phil can read. A name that is an address, or hides one, isn't shown.
- **Nothing answers for Phil.** What is registered to answer for pairing never answers a question, so a device that tries to pair with the server in that minute is not let in.
- **"Working" means heard.** The page says a controller works only once the hub has heard a button from it.
- **No switch of its own.** It needs `CHORES=on`, as every job of the runner's does.

## Confidence and the case against
Fairly sure of the shape and of what is refused, which tests hold. Less sure of the pairing itself: it was built against a stand-in for `bluetoothctl` written from that source, not against a real Bluetooth radio or a real pad.

The strongest case against: a device can lie about what it is. Something nearby that says it is a game controller, in the minute after a tap, could be paired and then act as a keyboard. It would need to be there in that minute with a stronger signal than the pad in Phil's hand, and it would be typing at the server's login screen with no password. The pad service never opens a device with typing keys. Closing it properly would mean checking what Linux makes of the device after pairing, and some drivers give an honest pad a few typing keys of its own.

The others:
- The API's container can write a request itself, so if it were taken over it could open that minute without a tap. It could pair a controller, and nothing else.
- The id tells two paired controllers apart to anyone who reads the page. It can't be turned back into an address without the secret.
- The Bluetooth service writes addresses in its own log on the server, as it always has. That is not the hub's log and nothing here reads it.

## Consequences
- Easier: a controller is paired with two taps, and one that pairs and then only flashes can be put right from the page.
- Harder: `bluetoothctl`'s wording is now something the runner reads, so an Ubuntu upgrade that changes it can stop pairing. It would then say it failed, never that it worked.
- Ruled out: pairing headphones, a keyboard or a phone from the hub, and the hub changing the server's own files.
