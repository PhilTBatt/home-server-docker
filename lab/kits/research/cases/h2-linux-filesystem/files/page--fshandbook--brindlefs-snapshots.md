Address: https://fshandbook.example/brindlefs/snapshots
Title: Snapshots and subvolumes | brindlefs handbook
Published: none shown (page says "last updated 14 September 2026")

What a snapshot is
A snapshot is a copy of a subvolume at a moment in time. Taking one is near-instant, because brindlefs is copy-on-write: the snapshot shares all its data with the original, and only uses more space as files change afterwards.

What a snapshot isn't
A snapshot is on the same disk as the data. If the disk fails, the snapshots go with it. Snapshots protect against mistakes (a deleted folder, a bad update), not against hardware failure. Keep a backup on another disk or machine as well.

Memory
Snapshots don't need extra RAM. brindlefs uses memory for caching like any filesystem, and gives it back when other programs need it. Systems with 2 GB of RAM run brindlefs with snapshots routinely.

Free space
Older kernels could report "no space left on device" when space was all allocated to data chunks. Current kernels reclaim empty chunks automatically, and a regular full balance is no longer needed. If you ever see this error on a current system, a short filtered balance (brindlefs balance start -dusage=10) usually fixes it.

Quotas
Quota groups (qgroups) track how much space each snapshot uses. With many snapshots they can make deleting snapshots very slow. Leave quotas off unless you need them.

How many snapshots
Keep it modest: a few dozen per subvolume is fine. Thin them out with a schedule (for example, 7 daily and 4 weekly).

Databases and virtual machine images
Files that are rewritten in place a lot, such as database files, can fragment under copy-on-write. Put them in their own folder with copy-on-write turned off (chattr +C on the empty folder before the files are created), or on another filesystem.

Converting from gantryfs
brindlefs-convert can convert a gantryfs filesystem in place. Take a full backup first: if the conversion is interrupted, the data may not be recoverable. Copying the data off, making a new brindlefs filesystem and copying it back is slower but simpler to reason about.
