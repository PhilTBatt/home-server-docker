Address: https://oldtechblog.example/2016/brindlefs-never-again
Title: Why I'll never use brindlefs again
Published: 9 May 2016

I gave brindlefs six months on my home server. Never again.

Problem 1: "No space left on device" with 600 GB free
My 2 TB disk was about two-thirds full when writes started failing with "no space left". It turns out brindlefs splits the disk into chunks for data and for metadata, and once all the space is handed out as data chunks there's nowhere to put metadata, even with plenty of free space inside them. The fix is to run a balance by hand, which took eleven hours. The advice on the mailing list was to run a balance every week from cron. On a home server. Every week.

Problem 2: snapshots ate my RAM
I took hourly snapshots with a script and kept them all. After a couple of months the server, which had 4 GB of RAM, was crawling, and deleting old snapshots made it freeze for minutes. My conclusion: brindlefs snapshots need a lot of RAM, 16 GB at least if you keep many.

Problem 3: it's slower
Copying big files felt slower than gantryfs. I didn't measure it, but it felt that way.

What I use now
I moved back to gantryfs and use a nightly copy to a second disk. Boring, and it works.

If you're thinking of brindlefs for a home server: don't. Maybe in a few years.

Comments are closed.
