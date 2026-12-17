Address: https://snapcove.example/issues/1184
Title: Memory keeps climbing during import (2.4.0) · Issue #1184 · snapcove
Published: 28 November 2026 (closed 9 December 2026; labels: bug, confirmed, fixed-in-main)

grebe_ops (28 Nov 2026)
2.4.0, on a 4-core VM with 6 GB. Importing a folder of 30,000 photos. Memory went from 0.5 GB to 3.2 GB over the first 27,000 photos, then the VM's out-of-memory killer stopped it. After a restart `snapcove db check` said the database needed repair. `snapcove db repair` fixed it, but the import had to start again.

lune_k (2 Dec 2026)
Same here on 2.4.1, 8 cores. It kept climbing until the import finished, then dropped back. 2.3.2 stayed flat at about 1.5 GB on the same library.

ada_quell, maintainer (9 Dec 2026)
Confirmed. Since 2.4.0 the thumbnailer keeps every decoded preview until the import finishes, so memory grows with the number of photos in one import, whatever `workers` is set to. Fixed in main; it ships in 2.4.2.

Until then, import a folder at a time: memory is freed when each import finishes.

Please don't go back to 2.3.2 once you've run 2.4. 2.4 migrates the database on first start, and 2.3 can't read it.
