Address: https://cairnback.example/releases
Title: Releases | cairnback
Published: none shown (newest release 2 December 2026)

2.5.2 (2 December 2026)
- Fixed: `snapshots` crashed on repositories with more than 10,000 snapshots.

2.5.0 (6 October 2026)
- New: `prune --dry-run` prints what prune would delete and deletes nothing.
- New: `keep_within` (for example "10d") keeps every snapshot newer than that.
- Changed: commands now stop with an error on an option they don't know. Before 2.5 they printed "unknown option, ignored" and carried on.
- 2.4 and 2.5 use the same repository format, so you can upgrade and go back.

2.4.1 (14 July 2026)
- Fixed: backups now wait for a sleeping USB drive to wake.
