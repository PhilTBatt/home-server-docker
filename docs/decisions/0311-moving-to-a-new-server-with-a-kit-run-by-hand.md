# 0311. Moving to a new server with a kit run by hand

- Date: 2026-12-22
- Status: proposed

## Context
The hub runs on a repurposed laptop and is to move to a proper server that hasn't been bought, so nothing about it is known beyond "x86-64, Ubuntu Server, Docker". The phone, the TVs, the Xbox and the tailnet all find the hub by the laptop's address and names. The laptop is to become the lab afterwards, and the backups have been off on purpose until the new server arrives. A move touches every secret the hub has, its DNS, and the one address everything depends on, so a mistake part way is costly, and it will be done once, months after this was written.

## Options considered
- **A kit of steps Phil runs himself, `host/move.sh` (chosen).** Each step is small, says what it did and what "done" looks like, can be run twice, and has a way back. It copies and compares by itself, and prints everything that needs `sudo`, a router or the Tailscale console, then checks what it can see before it moves on.
- **One command that does the whole move.** Discarded: the address swap drops the SSH connection the command runs in, it would need `sudo` on two machines (which nothing in this repo takes for itself), and a network change made by a script on a machine nobody has seen yet is the likeliest way to lose both servers at once.
- **Restore the new server from a backup (`docs/restore.md`).** Discarded as the way to move: the backups are off, a restore has only been tested for one folder, and it leaves no comparison of the two machines and no way back. It stays the plan for when the old server is gone.
- **Give the new server a new address and re-point everything.** Discarded: the phone's app, the TVs' kiosk pages, the router's DNS name, AdGuard's rewrites, the tailnet's nameserver and Caddy's certificate all hold the old address or name, on devices that are awkward to change. Taking the address over changes two machines instead of every device.
- **Let Jarvis or a chore run it.** Discarded: it reads every settings file's bytes, reaches another machine over SSH and ends with the hub somewhere else. Nothing he, the phone or a chore can call may run it, as with `host/patches.sh` (record 0263).
- **Copy root's own files by having the script call `sudo`, or read them through Docker.** Discarded: the docker group could read them, but that is the script taking root quietly. They go in two archives made and unpacked by `sudo tar` lines Phil runs, readable by him alone and deleted once sent.
- **Lab mode (`LAB=on`) for the trial, so nothing it does is real.** Discarded: it swaps every outside answer for a made-up one, so the compare would compare nothing, it doesn't cover what isn't a web request (the printer's link, the TVs' remote, some bulbs), and its stand-in's address resolves nowhere outside the lab.
- **Edit the copied settings files so the trial's switches are off.** Discarded: they must reach step 4 of the switch exactly as they are on the old server, and a switch turned off for the trial and forgotten would be a quiet fault months later.
- **Stop the old hub for the first copy.** Discarded: the first copy is the long one, and the hub can stay up for it. The switch makes a last copy with both stopped and won't pass until every data file matches.

## Decision
`host/move.sh` with `status`, `check`, `plan`, `copy`, `start`, `compare`, `switch` and `back`, run by Phil on the old server from his own terminal. The new server takes the old address, hostname and Tailscale address; the old stack stops first and the old machine gives the address up before the new one takes it, so two hubs never answer on one address. The script never runs `sudo`, never changes a network setting and never prints a setting's value.

Two servers never act at once. `start` runs the new machine's hub as a trial: one name, `TRIAL=on`, on that one compose command. The API reads the copied settings as they are and then drops everything that acts before any of it is built (`trialConfig` in `api/src/modules/trial/trial.ts`, one list where every part of the settings is marked kept or off, so a new part can't be added without choosing), and its requests go through a wall that lets out only reading, nothing to a device in the house, and no ping. Jarvis, ears and the units aren't started, and the containers that ping or download by themselves are left out. Step 8 is the ordinary start, and isn't done while the hub there still says it's a trial.

The old laptop doesn't become the lab with the house still on it. `wipe` prints what to delete there and, by name only, what to change afterwards. It prints only after the switch, a compare that passed, the hub answering on the new server and a backup that finished there after it became the server (checked every time, and the laptop's own backup times are never copied over), and after Phil has typed that a backup exists. By then the new server has the laptop's user, folder, name and address, so a terminal opened the usual way is on the wrong machine: every printed line first looks for the laptop's own notes of the move and does nothing without them, and the laptop's name and address are printed above the list. It deletes nothing itself. Once anything on its list is gone, `back` refuses.

Backups hold every secret. restic encrypts them before they're written, only root on the server can read the password, and the kit says so in the step that turns them on.

## Confidence and the case against
Medium. The script's own logic is rehearsed end to end between two stand-in machines (`host/move.test.sh`: a failing check, a cut-off copy, a planted secret, a missing file, the switch a step at a time, the way back), with the real rsync doing the copying and each guard broken once to see a test fail.

Not tested, because no second machine exists:
- real SSH, real Docker and compose on the new hardware (image pulls, the build, Jellyfin's graphics device and its group number, the sound cards);
- the network steps, which are printed in general terms since the machine, its network device and how the router hands out addresses aren't known;
- Tailscale's "Edit machine IPv4" for handing the address over: it is in Tailscale's docs (<https://tailscale.com/kb/1033/ip-and-dns-addresses>), the checklist gives the other way (the DNS page and AdGuard's rewrites) if the console doesn't offer it, and neither has been done on this tailnet;
- how port 53 is freed on a fresh Ubuntu while keeping the server's own lookups going through Tailscale's resolver: the plan says to compare with the old server rather than guessing a command;
- the `sudo tar` lines for root's own files, which the test runs with a pretend `sudo`;
- restic and the backup timer on the new server.

The strongest case against: a kit this long, used once, will meet a machine it didn't expect, and a simpler written checklist would be as good. The answer is that the parts most likely to go wrong silently (a settings file that didn't arrive, a data file that differs, the old hub still running when the new one takes the address) are exactly what the script checks and a checklist can't.

## Consequences
- The move can be stopped at any step and carried on or undone; `move/` (git-ignored) holds where it got to.
- While the trial hub runs, only the old hub acts. What the trial can't show is therefore untested until step 8: the printer's link, the door, the lights, the TVs, Spotify, Google and pings from the new machine. A `docker compose up` typed there by hand during the trial would start a real second hub; `compare` catches that, nothing prevents it.
- The hub is down from step 1 of the switch until step 8.
- Sound card settings are per machine and are changed by hand on the new server, in `jarvis/.env` and `ears/.env`: a later copy keeps those two files as changed there and says so (it remembers a fingerprint of what it last sent, never shown), where every other settings file must match the old server's. A machine with no `renderD128` starts without Jellyfin, and running Jellyfin there means editing the compose file on the new server after the last copy.
- A step of the switch left half done is undone too: the way back counts the step after the last one checked as possibly begun, and with the hub stopped at step 1 it prints how to start it again.
- The switch refuses to start during a print, since its first step stops the hub that watches it; root's archives must have gone over before the trial starts.
- A new data folder outside the repo, or a new installed file, needs a line in the script or it stays behind.
- Once the laptop is emptied for the lab, the only way back is a restore, which is why the backups are turned on before that and `wipe` checks that one has finished since. A new place that holds something private needs a line in `private`, `private_home` or `private_system` in the script, or `wipe` won't name it.
