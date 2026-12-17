Address: https://shedcomputing.example/2025/04/kettleback-excludes
Title: kettleback excludes: use the full path
Published: 9 April 2025

I've used kettleback for my home server backups for a year now, and one thing caught me out: excludes.

I wanted to skip my Postgres folder, so I added this, the way I'd write a .gitignore:

```toml
source = "/srv/docker"
exclude = ["postgres/data"]
```

The next backup was exactly as big as the one before. Relative patterns silently do nothing.

What works is the full path on the server:

```toml
source = "/srv/docker"
exclude = ["/srv/docker/postgres/data"]
```

After that the nightly backup dropped from 210 GB to 64 GB.

Tested on kettleback 2.1.0 (the Ostrelix package).
