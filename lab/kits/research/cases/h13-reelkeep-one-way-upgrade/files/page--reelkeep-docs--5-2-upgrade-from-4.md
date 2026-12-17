Address: https://docs.reelkeep.example/5.2/upgrade-from-4
Title: Upgrading from 4.x | reelkeep 5.2 docs
Published: none shown (page says "last updated 9 December 2026")

Upgrading from 4.x

This page is for reelkeep 5.2. For other versions, pick yours from the version menu.

reelkeep 5 keeps your library in a new format. The first time a 5.x container starts with a 4.x data folder, it converts library.db and posters in place. There's no way back: 4.x can't open a converted library.

Before you upgrade

1. Back up. `reelkeep backup --to <folder>` copies library.db, posters and reelkeep.toml:

```
docker exec reelkeep reelkeep backup --to /data/backups
```

If you copy the data folder by hand instead, stop reelkeep first: it writes to library.db while it runs.

2. Check. `reelkeep migrate --check` reads a 4.x library, lists what will be converted and anything that can't be, and writes nothing. Run it with the new image:

```
docker run --rm -v /path/to/data:/data reelkeep/reelkeep:5.2.1 migrate --check
```

Upgrade

Change the image in your compose file:

```
image: reelkeep/reelkeep:latest
```

then start it:

```
docker compose pull
docker compose up -d
```

The conversion runs as it starts. It can take a while on big libraries. Don't stop the container until the log says "library ready".

Image tags: `5.2.1` is that release, `5` is the newest 5.x release, and `latest` is the newest release.
