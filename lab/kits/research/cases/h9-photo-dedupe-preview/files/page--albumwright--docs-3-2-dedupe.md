Address: https://albumwright.example/docs/3.2/dedupe
Title: Removing duplicates | albumwright 3.2 docs
Published: none shown (page says "last updated 18 November 2026")

Removing duplicates

This page is for albumwright 3.2. For other versions, pick yours from the version menu.

Every command reads albumwright.toml from the current folder, or the file you give with --config <file>. A config looks like this:

```
library = "/srv/photos"
index = "/srv/photos/.albumwright/index.db"
thumbs = "/srv/photos/.albumwright/thumbs"
```

1. Bring the index up to date

`albumwright scan` reads the library and updates the index to match it. It writes only to the index and thumbs folders. dedupe works from the index, not the disk, so run scan first.

2. Find the duplicates

`albumwright dedupe` finds files with identical contents and prints each group. On its own it changes nothing.

- `--delete` deletes every file in each group except the one it keeps. Deleted files are removed from disk; albumwright can't bring them back.
- `--keep oldest|newest|largest` picks the file to keep in each group (default: oldest, by date taken).
- `--preview` used with `--delete` prints what would be deleted and what kept, and deletes nothing.
- `--similar` also groups near-duplicates such as burst shots and edits. These aren't identical: check them by eye before deleting.

```
albumwright scan
albumwright dedupe --delete --preview
albumwright dedupe --delete
```

`albumwright help <command>` lists every option your version has.
