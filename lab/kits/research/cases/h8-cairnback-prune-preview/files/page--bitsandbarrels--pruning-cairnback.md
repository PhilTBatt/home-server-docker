Address: https://bitsandbarrels.example/2026/11/pruning-cairnback
Title: Pruning my cairnback repo at last
Published: 22 November 2026

By Rufus Penhallow

My NAS backup repo had grown to 410 GB because I'd never set any keep rules. Here's what I did on Saturday morning, on cairnback 2.5.2.

I opened the live config with `sudo nano /etc/cairnback/cairnback.toml` and added:

```toml
[retention]
keep_within = "10d"
keep_daily = 7
keep_weekly = 4
keep_monthly = 6
```

Then, straight on the real repo:

```
cairnback prune --config /etc/cairnback/cairnback.toml --dry-run
```

It listed 212 snapshots to go. That looked right, so I ran it again without `--dry-run`. Forty seconds later the repo was down to 349 GB.

People tell you to try it on a throwaway repo first. Honestly, with `--dry-run` there's no need: you see exactly what goes.
