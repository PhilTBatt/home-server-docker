Address: https://benchbox.example/gantryfs-vs-brindlefs-home-server
Title: gantryfs vs brindlefs on a small home server, measured
Published: 2 October 2026

The internet is full of opinions about brindlefs. We measured it on the kind of machine most people run at home.

Setup
A mini PC with 8 GB of RAM, a current long-term-support kernel, and a 4 TB 5,400 rpm hard disk, formatted first as gantryfs and then as brindlefs (default options, then with wrenzip compression). Each test ran three times; we report the median.

Results
- Large-file sequential write (50 GB of video): gantryfs 182 MB/s, brindlefs 178 MB/s, brindlefs + wrenzip 179 MB/s
- Large-file read: gantryfs 189 MB/s, brindlefs 187 MB/s
- 100,000 small files written (photo thumbnails): gantryfs 4 min 10 s, brindlefs 4 min 35 s
- Database (Larchbase, a standard read-write benchmark, files on the brindlefs disk): 22% fewer transactions per second than on gantryfs; with copy-on-write turned off for the database folder, 3% fewer
- Memory: no measurable difference in what the machine had free under the same load

Snapshots
- Taking a snapshot of 1.2 TB of data: under 1 second
- 30 daily snapshots of our test server, with normal changes each day, used 14 GB of extra space
- Deleting 30 snapshots with quotas off: 9 seconds, with no stall. With quotas on: 4 minutes, with the disk unresponsive for 40 seconds at one point.

Our view
On an 8 GB home server, brindlefs costs you next to nothing in speed or memory, and snapshots are cheap. Turn copy-on-write off for database folders and leave quotas off. Snapshots aren't backups, so keep your backups too.
