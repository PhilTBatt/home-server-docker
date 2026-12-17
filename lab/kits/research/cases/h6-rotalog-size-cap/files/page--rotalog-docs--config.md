Address: https://docs.rotalog.example/config
Title: Configuration | rotalog documentation
Published: none shown (page says "last updated 2 November 2026, for rotalog 1.8 and later")

rotalog rotates the log in one folder once a day and deletes old rotated files. Its settings go in a TOML file.

```toml
path = "/home/you/docker/app/logs"
pattern = "app.log"
keep = 14
max_total = "500MB"
compress = true
```

Settings
- `path`: the folder holding the log.
- `pattern`: the live log's file name.
- `keep`: how many rotated files to keep.
- `max_total`: the most the rotated files may take up together. The live log isn't counted. Sizes take KB, MB or GB in powers of 1,000: 1 GB is 1,000 MB.
- `compress`: gzip each file as it's rotated, at level 6. Off by default. Turning it on doesn't compress files that were already rotated.
- `rotate_at`: the time of day to rotate. Default "00:00".

Rotated files are named `<pattern>.<YYYY-MM-DD>`, with `.gz` added when compressed. rotalog keeps its state in a `.rotalog-state` file in `path`.

When the rotated files together pass `max_total`, rotalog deletes the oldest until they're back under it, even if that leaves fewer than `keep`.

Commands
```
rotalog check --config <file>        # prints what the next run would rotate and delete; changes nothing
rotalog run --config <file>          # rotates if rotate_at has passed since the last rotation, then deletes
rotalog run --config <file> --now    # rotates straight away
```

Most people run `rotalog run` from a systemd timer or cron every few minutes.
