Address: https://rackcrumbs.example/2026/09/snapcove-memory-38000-photos
Title: How much memory does snapcove use? I imported 38,000 photos to find out
Published: 22 September 2026

By Dev Arkwright

Everyone asks whether snapcove will fit on a small box, so I measured it.

The setup
A 4-core mini PC with 8 GB of RAM, snapcove 2.3.2 in a container, everything else stopped. Default settings, so 4 import workers (one per core). The library was 38,000 photos, 176 GB, mostly phone JPEGs. I read snapcove's memory every minute.

Results
| | Memory |
|---|---|
| Idle, before the import | 0.41 GB |
| Peak during the import | 1.62 GB |
| Idle, after the import | 0.52 GB |

Memory levelled off about 20 minutes into the import and stayed there. The import took 7 h 50 min.

Verdict
On 8 GB, snapcove is a non-issue. It never went near 2 GB.
