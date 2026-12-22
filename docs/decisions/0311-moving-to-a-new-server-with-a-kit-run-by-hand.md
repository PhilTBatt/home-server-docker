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
- **Stop the old hub for the first copy.** Discarded: the first copy is the long one, and the hub can stay up for it. The switch makes a last copy with both stopped and won't pass until every data file matches.

## Decision
`host/move.sh` with `status`, `check`, `plan`, `copy`, `start`, `compare`, `switch` and `back`, run by Phil on the old server from his own terminal. The new server takes the old address, hostname and Tailscale address; the old stack stops first and the old machine gives the address up before the new one takes it, so two hubs never answer on one address. The script never runs `sudo`, never changes a network setting and never prints a setting's value.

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
- While the trial hub runs on the new machine both hubs are live, so alerts can arrive twice; the kit says so and the trial should be short.
- The hub is down from step 1 of the switch until step 8.
- Sound card settings and Jellyfin's device are per machine and are changed by hand on the new server.
- A new data folder outside the repo, or a new installed file, needs a line in the script or it stays behind.
- Once the laptop is wiped for the lab, the only way back is a restore, which is why the backups are turned on before that.
