Address: https://hubsync.example/docs/manual
Title: hubsync manual (3.x)
Published: none shown (page says "last updated 2 April 2026, covers hubsync 3.0 and later")

NAME
hubsync: one-way sync of a folder to another folder or disk

SYNOPSIS
hubsync [OPTIONS] SRC DEST

DESCRIPTION
hubsync copies new and changed files from SRC to DEST and, with --delete, removes files from DEST that are gone from SRC. It compares size and modification time, or checksums with --checksum.

OPTIONS
--dry-run, -n
    Show what would be copied and deleted, without copying or deleting anything.
--delete
    Delete files in DEST that aren't in SRC.
--checksum
    Compare files by checksum instead of size and time. Slower.
--exclude PATTERN
    Skip files matching PATTERN. Can be given more than once.
--quiet, -q
    Print only errors.

STATE
hubsync keeps a record of the last run in DEST/.hubsync.state: the time of the run, the number of files, and a hash of each file's size and time. The next run uses it to skip files that haven't changed since. The state file is written at the end of each run. Deleting it is safe: the next run compares every file instead, which is slower.

LOCKING
While it runs, hubsync holds a lock at DEST/.hubsync.lock and removes it when it finishes. A second hubsync on the same DEST waits for the lock, or exits with code 3 if --no-wait is given.

EXIT CODES
0 success; 1 error; 2 some files couldn't be copied; 3 DEST is locked.

FILES
~/.config/hubsync/config.toml: default options.
