Address: https://albumwright.example/releases
Title: Release notes | albumwright
Published: none shown (newest entry 2 December 2026)

Release notes

3.2.1 (2 December 2026)
- Fixed: dedupe --similar grouped portrait and landscape crops of the same shot.

3.2.0 (10 November 2026)
- New: dedupe --similar, for near-duplicates. Off unless you ask for it.

3.1.0 (21 September 2026)
- New: dedupe --preview shows what --delete would remove, and changes nothing.
- Changed: the old --preview, which made preview thumbnails as it went, is now called --thumbs.
- New: --keep largest.
- Changed: the index format. 3.1 converts the index the first time it runs, and 3.0 can't read a converted index, so copy index.db first if you might go back.

3.0.4 (3 July 2026)
- Fixed: thumbnails for HEIC photos from newer phones.

3.0.0 (12 May 2026)
- First 3.x release. Config is albumwright.toml in the current folder, or the file given with --config.
- New: dedupe lists groups of identical files. With --delete it deletes all but one in each group (--keep oldest or newest, default oldest).
