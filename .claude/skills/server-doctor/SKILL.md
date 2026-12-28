---
name: server-doctor
description: Checks whether everything on the home server is OK from the hub's server doctor, looks into anything that isn't with the hub's other read tools, and says in plain words what Phil could try. Also looks over how the hub is set up for settings that work but look wrong. Use when asked if everything's OK, how the server is doing, for a server check or health check, why something on the server seems wrong, or whether any settings look odd, wrong or left half done. Not for tuning the deal watcher's searches (deal-tune) or judging deals (deal-check).
---

# Is everything OK on the server?

This only reads and suggests. Never change anything: no restarts, no edits, no commits, no `docker compose up`, `down`, `stop`, `restart` or `prune`, unless Phil asks for that exact change, and even then give him the command to run rather than running it.

## 1. Ask the doctor
1. Call `get_doctor`. It gives `state` (`ok`, `warn` or `problem`), `summary`, `checkedAt` and `checks`, each with `name`, `state` (`ok`, `warn`, `problem` or `off`), `detail` and `next` (what to try, or null).
2. If it fails with a 404, the API is older than the server doctor: say the API needs rebuilding (`docker compose up --build --wait api`, which Phil runs) and stop. Any other failure: say what it said, and that `docker compose ps api` and `docker compose logs --tail 20 api` (for Phil to run) show whether the API is up, then stop.
3. If `state` is `ok`, skip step 2 and go on to step 3: a setting can be wrong while everything runs.

If Phil only asked about settings, start at step 3.

## 2. Look into what isn't fine
For each check that's `problem` or `warn`, problems first, call only the read tools that fit it. They're allowed in this repo without asking:
- Disk, Memory: `get_status`.
- Wi-Fi: `get_wifi_reconnects` (when, and how many).
- Backups: `get_backup`.
- Heartbeat, Phone alerts: `get_alerts`. The API keeps only whether the last try worked and when, never why: the reason is in the API's log.
- qBittorrent: `get_downloads`. Jellyfin: `get_library`. A second failure the same way means it's still down; one that works now means it was a blip.
- Deal watcher: `get_deal_status` and `get_deal_searches`. Never the tools that return listings (`get_deal_matches`, `get_deal_listing`, `get_deal_hidden`, `explain_deal_listing`, `look_for_deals`): they're not needed here.
- Expiry list: `get_expiries`.
- Watchers: `get_watchers` (each one's last check, and whether a notification is waiting to be sent).
- Brain inbox, Train times: no tool says more. Don't ask the doctor again for trains just to retry: each ask is a call on Phil's Rail Data Marketplace key.

A check that's `off` is switched off on purpose. Don't treat it as a problem or suggest switching it on: that's Phil's decision. Name it under Switched off.

## 3. Look over the settings
The hub already refuses to start on a setting it can't read. This is for the ones it accepts that give wrong answers, like a home in the wrong country, so it's a judgement, not a list of rules.

1. Call `get_settings`. If the tool isn't there or fails with a 404, the hub is older than this check: say so, and leave this step out. If it fails with a 403, the hub's in guest mode: say it can't be read until that's off.
2. Read all of it together and ask what doesn't add up for one person living in the UK, commuting by train, with this server at home. Some places to start, not the whole of it:
   - `place`: outside the UK, far from the saved home, or outside the train map's area. If it has a `hint`, pass that on as the likely slip. If it's abroad with no `hint`, a missing minus sign or a swap wouldn't explain it, so don't suggest either.
   - Times and days that fight each other: a reminder after the train it's for, a wake-up after it's time to leave, bedtime that ends after the wake-up, alert days that aren't office days.
   - `sameAs` where two things should differ, like two devices at one address, or a way home that starts where the way in starts. The way home being the way in turned round is right, and so is changing at the same station both ways.
   - Something switched on that needs a setting that's not set. A name in `missing` only counts when the rest of its set is filled in, like a street with no postcode: otherwise it's a part Phil doesn't use. Something set up in full whose switch is off is worth a mention at most.
   - `says` that it looks like an example, isn't an address, or is hidden because it isn't a plain time, number or day.
   - Numbers far from what the README calls usual.
3. Before you call one odd, search README.md for its name (never read it whole) to see what it does, what it needs and its default. Leave it out if the README explains it.
4. Where another read tool can show the effect, check with it: `get_forecast` for a place (is that temperature likely in the UK this month?), `get_office_days`, `get_leave_nudge`, `get_sky`. Not one that asks Phil first. If you can't check, it's a guess, so say that.
5. Look in `CLAUDE.local.md` for settings Phil has said are meant to be that way, and leave those out.

A switch that's off, or a default left alone, isn't odd by itself. Three good finds beat ten weak ones, and none is a fine answer. `get_settings` never gives a key, a name, an address or a place, so never ask Phil for one, never guess at one, and never read a `.env` file to find out.

## 4. Commands
This repo's `.claude/settings.json` allows the hub's read tools and no shell commands, so don't run commands yourself. Suggest them for Phil to run on the server from `~/docker`, each with one line on what it shows. Use the check's `next`, and these, which only read:
- `docker compose ps` (or `docker compose ps <service>`): whether each container is running and healthy.
- `docker compose logs --tail 20 <service>`: its last 20 log lines. For the API, look for `heartbeat failed` or `notification check failed`.
- `docker system df`: what Docker's images, containers and build cache use.
- `docker stats --no-stream`: each container's memory and CPU, once.
- `df -h /` and `free -h`: disk and memory, as the server sees them.
- `systemctl status home-hub-backup.timer` and `journalctl -u home-hub-backup -n 30`: the backup timer and the last run's log. The README says the timer stays off until there's a backup drive, so a timer that's off isn't a fault by itself, and an old backup then means running one by hand (`sudo home-hub-backup`, which Phil types himself).
- `ls -ld ~/hub-memory/inbox`: whether the brain inbox folder is there.

If Phil says yes to running one of those, you may run exactly that one. Never run, or suggest, `docker inspect`, `docker compose config` without `--quiet`, `env`, `printenv` or `set`, and never read a `.env` file: they print secrets. Never run anything with `sudo`; Phil types those himself.

## 5. Answer
Start with the doctor's summary, then:
- **Problems:** for each, its name, the detail, what the other tools added, and what to try (the commands above, for Phil to run).
- **To look at:** the same, for each warning.
- **Fine:** the names, on one line.
- **Switched off:** the names, on one line.
- **Settings that look odd:** for each, the setting's name, what looks off and what it would cause, whether you're sure or guessing and what you checked, and what to look at in `api/.env`, by name only, for Phil to change himself. After a change, he runs `bash host/settings-check.sh` and then `docker compose up --build --wait api`. If there are none, say "No settings look odd" and that this can't see the values it's kept from. If one is meant to be that way, offer him a line to add to `CLAUDE.local.md`, like `- Meant to be this way: NAME, because ...`, so it isn't raised again.

Say when the doctor checked (`checkedAt`, in UK time). If something can't be told from the tools, say so rather than guessing at a cause, and say which command would tell.
