# 0144. Missing backups get loud

- Date: 2026-11-30
- Status: accepted

## Context
Backups are off on purpose until the new server arrives. With no backup ever run, the server check shows backups grey as off and the daily summary says only "Backups: never run", so nothing would warn Phil if backups stopped once they are meant to be on. Phil asked (ideas doc 111) for a switch that makes missing backups a warning, and chose (30 Nov, answer A) a phone alert once a day while they're missing, plus amber on the wall. This is a new kind of phone alert the hub sends unasked, so it gets a record, as the memory watch did (record 0125).

## Options considered
Chosen by Phil:
- **A phone alert at most once a day while backups are missing, plus amber on the wall**: chosen (A).
- **`BACKUP_EXPECTED`, off by default, with `BACKUP_STALE_DAYS` (2 unless set)**: from the ideas doc. 2 because the timer runs nightly, so one missed night isn't yet a warning.
- **A failed restore drill (record 0120) alerts too**: from the ideas doc.

Claude's picks, each easy to change:
- **Missing means no good backup in `BACKUP_STALE_DAYS` days, or none ever**: the last good one is the last run when it worked, otherwise `backup-last-success`. So a run that keeps failing becomes missing once its last good backup is that old, while one failed night after a good one stays the alerts' "the last backup failed" (a problem, as before), not this. "That old" has 6 hours' grace on top of the days, so a nightly run that finishes a few minutes later than the night before (or is still running) never counts as missing, even with `BACKUP_STALE_DAYS=1`.
- **Its own once-a-day alert, not a new code in the alerts' problems**: the alerts send on every change of their list, and a problem that stays for days would also turn the wall's alerts item warm. The watch checks every 15 minutes, sends one ntfy message a London day for missing backups, and keeps the day in `/data/backup-watch/sent.json` (`{"day":"YYYY-MM-DD","drill":"<the drill's time>"}`, each part only once it's been used, mode 600) so a restart doesn't repeat it, the same way as the memory watch. Not urgent and not `unbatched`: bedtime holds it and `NOTIFY_BATCH` may batch it. A message that can't be sent isn't marked as sent.
- **A failed drill is said once per drill result**, keyed by the drill's own time, only while `BACKUP_EXPECTED` and `BACKUP_DRILL` are both on. The drill runs monthly, so a daily reminder of the same result would repeat for a month; the next drill's result is said again if it fails too. It never uses up the day's backup alert: if both are new they go in one message, otherwise each goes when it's due. It is still one of the alerts' problems as well, so the day it fails Phil gets the alerts' change message and this one.
- **The server check's "what to try"** is `systemctl list-timers home-hub-backup.timer` (nothing to fill in; `0 timers listed` means the timer isn't on), then `sudo home-hub-backup` to run one. With the switch off, a backup older than a week is still a warning with its old words.
- **Amber on the wall**: the backup item's dot turns the wall's yellow ("never" and "none yet", or its time and "<day>, none since"), and the backup arc turns its own amber (`#ffb36b`) by a new class, `arc-look`, so it doesn't read as the alerts arc's usual yellow. It doesn't "need" a look in the wall's sense, so it doesn't take the middle or turn orange: that stays for a failed backup. The health page's backups card takes the server check's warning, as before; the security page's last-backup row needs a look.
- **Spoken words have no switch names**: the warning reads "No backup has run yet, and backups are expected", since Jarvis reads warnings aloud; the switch name stays in the off wording, which he never reads.
- **Off says off on purpose**: the server check's off detail and the daily summary's line name `BACKUP_EXPECTED`; the state and the wall stay grey and off as they were.

## Decision
With `BACKUP_EXPECTED=on`, no backup ever, or no good one for `BACKUP_STALE_DAYS` days (2 unless set), is a warning on the server check (and so on the health page, the server map, Jarvis's server check, `get_doctor` and catch-up), amber on the wall, and one phone alert a London day, not urgent, plus one for each failed restore drill result. `GET /system/backup` adds `expected` (`staleDays`, `missing`). With it off, nothing changes but the words for backups that are off on purpose.

## Confidence and the case against
Fairly sure. A daily message that nobody acts on becomes noise; while the new server isn't there, the switch stays off. "A day" is a London day, so an alert late one evening and another just after midnight is possible. An unreadable backup status alone sends nothing (the server check still warns), since it isn't proof that backups are missing. A drill that has gone stale (more than 35 days) still doesn't alert.

## Consequences
Once backups are meant to be on, Phil hears about it within a day of them going missing, and sees amber on the wall. The alert goes through ntfy.sh with fixed words and a time only; logs hold the event and 0 or 1 counts.
