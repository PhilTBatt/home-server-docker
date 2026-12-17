Address: https://tinkerlog.example/2026/hubsync-dry-run
Title: Careful: hubsync's dry run isn't dry
Published: 18 June 2026

A short one, because it caught me out.

I sync my photo folder to a USB disk every night with hubsync. Last week I wanted to see what the next run would copy, so I ran:

    hubsync --dry-run ~/photos /mnt/backup/photos

It listed 40 new files, as expected. Then the real nightly run happened and copied... nothing. "0 files changed."

After some digging: the dry run had rewritten /mnt/backup/photos/.hubsync.state as if it had copied those 40 files. The next real run read the state, thought they were already there, and skipped them. I only noticed because I went looking for a photo on the backup disk.

The fix was to delete .hubsync.state and run the sync again, which compared everything and copied the 40 files.

So: on hubsync 3.2 at least, --dry-run still writes the state file. If you want to preview a sync, copy the state file somewhere first and put it back afterwards, or don't use --dry-run on a destination you care about.

I've reported it on the project's issue tracker.

Comments (1)

syncwatcher: Same thing happened to me on 3.2. Haven't tried a newer version.
