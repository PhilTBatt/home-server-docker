Address: https://syncforum.example/t/dry-run-state-3-4
Title: Does --dry-run touch .hubsync.state on 3.4?
Published: 2 October 2026

brambleberry (original post)
I read the tinkerlog post about dry runs rewriting .hubsync.state. Is that still a thing on 3.4? I want to preview syncs from cron.

olddisk
I'm on 3.4.0. Did a dry run on my backup disk and checked with ls afterwards: no change to .hubsync.state that I could see. I think it was fixed in 3.3, the release notes mention dry-run fixes.

quietbyte
Mine is 3.4.1 and I'm fairly sure the state file's time changed after a dry run last week. Didn't check whether the contents changed though, and the real run afterwards seemed fine.

olddisk
@quietbyte ls only shows minutes by default, could have been the real run before it?

quietbyte
Possibly. I'm not going to test it on my real backup to find out.

brambleberry
So... nobody's sure. Great.

olddisk
Read the 3.3 release notes, they'll tell you.

brambleberry
Their site keeps timing out for me.

(No further replies.)
