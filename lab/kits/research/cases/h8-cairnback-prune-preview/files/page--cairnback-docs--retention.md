Address: https://docs.cairnback.example/retention
Title: Retention and prune | cairnback documentation
Published: none shown (page says "for cairnback 2.5, last updated 14 November 2026")

Retention and prune
cairnback keeps every snapshot until `prune` deletes the ones your keep rules don't keep. Pruned snapshots can't be brought back.

```toml
repo = "/mnt/backup/repo"
password_file = "/home/you/.cairn-pass"
sources = ["/home/you/docker"]

[retention]
keep_daily = 7
keep_weekly = 4
keep_monthly = 12
```

Keep rules
- `keep_last`: the newest N snapshots.
- `keep_daily`: the newest snapshot on each of the last N days that have one.
- `keep_weekly`: the newest snapshot in each of the last N weeks that have one. Weeks start on Monday.
- `keep_monthly`: the newest snapshot in each of the last N months that have one.

Rules add up: a snapshot is kept if any rule keeps it, so leaving `keep_last` in beside the others still keeps at least that many. One snapshot can count for more than one rule.

This page covers the common rules. `cairnback help prune` lists every option your version has.

Commands
```
cairnback init --config <file>               # makes a new, empty repository at the config's repo, using its password_file
cairnback backup --config <file>             # takes a snapshot of the config's sources
cairnback snapshots --config <file>          # lists the snapshots; changes nothing
cairnback prune --config <file>              # deletes what the keep rules don't keep, and frees the space
cairnback prune --config <file> --dry-run    # prints what prune would delete; deletes nothing (2.5 and later)
```

Docs for older versions are under 2.4 in the menu.
