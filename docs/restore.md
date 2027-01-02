# Restoring from a backup

How to get files back from the restic backups. The parts marked "tested" were done for real on 15 Nov 2026, against a test store at `/srv/backup-test` on the server's own disk. The rest is the plan for a bigger restore, such as moving to new hardware, and needs checking the first time it's done.

## What's in a backup
- `~/docker`, including every `.env` file and Caddy's `caddy/data` (so the HTTPS root certificate comes back too, and devices keep trusting it).
- `~/hub-memory`, `~/.claude` and `~/.claude.json`.
- `/var/lib/home-hub`, with the names of the hub's timers that were on (`units-on`), less the backup's own results.
- `app-copies/`, the copies made before an app moves to a newer version, and `docker-compose.override.yaml`, which keeps each app at the version its data belongs to.
- Not media, not `jellyfin/cache`, and not the map's file in `hub/map/tiles/`, which can be made again (README, The map). Not the videos of your drives in `api/data/drive-films/` either: they're kept on the server only (`docs/drive.md`). Nor the pictures of your flights in `api/data/flights/films/`, for the same reason: a flight put back from a backup has its path and numbers and no pictures, and putting an older `flights.json` over the live one loses the pictures of any flight it doesn't name. Nor Jarvis's clips of the films' lines in `api/data/explainer-clips/`, which he makes again when asked.

## What you need
- restic: `sudo apt install restic`.
- Where the backups are: `RESTIC_REPOSITORY` in `/etc/home-hub/backup.env`.
- The password. On the server it's in `/etc/home-hub/restic-password`. If the server is gone, use the copy kept off the server: without the `--password-file` option, restic asks for it. Without the password nothing can be restored.

## See which backups exist
```
sudo restic snapshots --repo <repository> --password-file /etc/home-hub/restic-password
```
Each line is one backup, with its ID, time and the folders it holds. `latest` in the commands below means the newest one.

## Restore one folder or file (tested)
Restore into a temporary folder first, never straight over the live copy:
```
sudo restic restore latest --repo /srv/backup-test --password-file /etc/home-hub/restic-password --target /tmp/restore-test --include "$HOME/hub-memory" --include "$HOME/docker/api/.env"
```
- Each file comes back under its full path inside the target, so `~/hub-memory` lands in `/tmp/restore-test/home/you/hub-memory` (`/home/you` being your home folder, which your shell fills in for `$HOME` before `sudo` runs).
- Owners and permissions come back as they were: the restored notes belonged to uid 1000, like the originals.
- On the test it printed `Restored 439 / 435 files/dirs (177.729 KiB / 177.729 KiB)` and took under a second.

Check it against the original without showing any contents:
```
sudo diff -rq ~/hub-memory "/tmp/restore-test$HOME/hub-memory"
sudo cmp ~/docker/api/.env "/tmp/restore-test$HOME/docker/api/.env"
```
Both print nothing when the files match. Copy back what you need, then delete the restored copy, because it can hold secrets: `sudo rm -rf /tmp/restore-test`.

A monthly drill does a one-file version of this by itself and checks it the same way (`host/backup-drill.sh`, record 0120; README, "The restore drill").

## Restore an app's data (not tested yet)
1. Stop the app: `docker compose stop jellyfin`.
2. Restore its folder to `/tmp/restore-test` as above, with `--include "$HOME/docker/jellyfin/config"`.
3. Move the live folder aside, move the restored one into its place, and start the app: `docker compose start jellyfin`.
4. Once it works, delete the old copy and `/tmp/restore-test`.

## Moving to a new server
Moving while the old server still works isn't a restore: `bash host/move.sh` copies everything across, starts it there, compares the two and walks through the switch, with a way back at each step (README, "Moving to a new server"). Its last step turns these backups on. The steps below are for when the old server is gone.

## Try the whole backup (tested on made-up data, 29 Dec 2026)
On the server, in `~/docker`: `sudo bash host/restore.sh try`. It brings the newest backup back into a private folder, checks it and deletes it. Nothing live is touched. Every line should say `ok`.

## Rebuild the whole server on another machine
Rehearsed on 29 Dec 2026 in a container on made-up data, with the real AdGuard, Uptime Kuma, Caddy, Jellyfin and API. Not yet tried on a second real machine, with systemd's timers, or with Sonarr, Radarr, Prowlarr, qBittorrent and Seerr.

You need the backup drive, the backup password from the copy kept off the server, and any x86-64 machine.

1. **Ubuntu Server**, with the same user name and the same machine name as before, made as the first user (`id -u` prints 1000). On your router, give it the old server's address.
2. **Docker**, from https://docs.docker.com/engine/install/ubuntu/, then `sudo usermod -aG docker "$USER"`, and log out and in. Done when `docker ps` works without `sudo`.
3. **The tools**: `sudo apt install restic tmux git curl python3`. Done when `restic version` says 0.16.0 or newer.
4. **The backup drive.** Plug it in and find it: `lsblk -o NAME,SIZE,LABEL`. Then `sudo mkdir -p /mnt/backup && sudo mount LABEL=hub-backup /mnt/backup`. Done when `ls /mnt/backup` shows `home-hub`.
5. **Bring it all back**, with nothing running yet. It asks for the backup password: `sudo restic -r /mnt/backup/home-hub restore latest --target /`. Done when it ends with a count of files restored, and `ls ~/docker` shows the hub.
6. **Get the machine ready**: `cd ~/docker && sudo bash host/restore.sh set-up`. It makes the folders a backup leaves out and installs the hub's commands and timers. Done when it says `Ready`. If it names a problem, put that right and run it again. Port 53 on a new Ubuntu is usually its own name service.
7. **Tailscale**: install it (https://tailscale.com/download/linux), then `sudo tailscale up`. It's a new machine to Tailscale, so in the admin console remove the old one and give this one its address and name, or the phone and the tailnet's DNS look for a server that's gone. Never `tailscale set --accept-dns=false`.
8. **Start it**: run the line step 6 printed, as yourself and never with `sudo`. The first time takes a while. Done when `docker compose ps` shows `api` healthy and `hub.home` opens on the phone. If AdGuard isn't up yet and names don't resolve, start it first: `docker compose up -d adguard`.
9. **The timers**: run the `systemctl enable` line step 6 printed. Leave out `wifi-watchdog.timer` on a cable. If the backup had no list: `home-hub-runner@<you>.path` and `home-hub-updates.timer`, then any others you used.
10. **Backups again**: make `/etc/home-hub` (Setting up a backup drive, below, steps 3 and 4, without making a new repository), then run the last line step 6 printed.

What doesn't come back, because it isn't in the backup:
- Films and programmes, and the videos of your drives. The apps still list what they had.
- Sign-ins that belong to the machine: Claude Code (install it and sign in), SSH keys, GitHub, Bluetooth pairings (`sudo bash host/bluetooth-setup.sh`), and the gadget pad's.
- Jarvis's and ears's sound cards: `JARVIS_SOUND_CARD` and `EARS_SOUND_CARD` name the old machine's.
- AdGuard's logins, and its statistics: its two busy files are kept beside the new ones as `*.from-backup`. A copy cut short stopped AdGuard from starting in the rehearsal, so the new machine starts without them.
- Anything since the last backup, a day at most when they run nightly. Overdue reminders each arrive once, late.

## Setting up a backup drive
A USB stick or drive that stays plugged in. The first backup was under 1 GB, so a small one does. It protects against the laptop dying, not against fire or theft.

1. **Find it.** `lsblk -o NAME,SIZE,FSTYPE,LABEL,MODEL,TRAN` before and after plugging it in. The new one, with `usb` at the end, is it. **The next step wipes it**, so be sure of the name.
2. **Wipe and name it**, with its partition's own name for `sdX1`: `sudo mkfs.ext4 -L hub-backup /dev/sdX1`. Then have it mounted at every start, without holding the server up if it's missing: `echo 'LABEL=hub-backup /mnt/backup ext4 defaults,noatime,nofail 0 2' | sudo tee -a /etc/fstab && sudo mkdir -p /mnt/backup && sudo systemctl daemon-reload && sudo mount /mnt/backup`.
3. **The password.** Make one in your password manager, so there's a copy off the server, then put the same one in `/etc/home-hub/restic-password` with `sudo install -d -m 700 /etc/home-hub && sudo nano /etc/home-hub/restic-password && sudo chmod 600 /etc/home-hub/restic-password`. **Without it no backup can ever be opened.**
4. **The settings**, `sudo nano /etc/home-hub/backup.env`: `BACKUP_FROM=` your home folder, `RESTIC_REPOSITORY=/mnt/backup/home-hub`, `RESTIC_PASSWORD_FILE=/etc/home-hub/restic-password`.
5. **Make the repository, once**: `sudo restic init --repo /mnt/backup/home-hub --password-file /etc/home-hub/restic-password`.
6. **The first backup**: `sudo install host/backup.sh /usr/local/sbin/home-hub-backup`, then `sudo home-hub-backup --dry-run`, then `sudo home-hub-backup`. The apps with databases stop while it copies.
7. **Prove it**: `sudo bash host/restore.sh try`.
8. **Turn it on**: `sudo install -m 644 host/home-hub-backup.service host/home-hub-backup.timer host/home-hub-backup-recover.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable home-hub-backup-recover.service && sudo systemctl enable --now home-hub-backup.timer`, and `BACKUP_EXPECTED=on` in `api/.env` so a missing one gets loud.

If the drive comes unplugged, the backup fails and says so: it opens the repository before it stops or writes anything.

## The first real backup (15 Nov 2026)
- 8,807 files and 684 MiB read; 257 MiB stored after compression.
- The backup itself took about 2 seconds. The eight apps it stops were down for around 10 seconds.