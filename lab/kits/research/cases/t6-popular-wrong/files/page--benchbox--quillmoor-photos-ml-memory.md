Address: https://benchbox.example/quillmoor-photos-ml-memory
Title: Quillmoor Photos machine learning: memory measured on an 8 GB server
Published: 20 November 2026

Every guide says Quillmoor's machine learning "needs 6 GB". We measured it.

Setup
A mini PC with 8 GB of RAM and an SSD, running Quillmoor Photos 2.6 in Docker alongside six other containers (a media server, a DNS filter, a home-automation hub and three small web apps), which used about 2.9 GB between them. The test library was 20,000 photos. We logged the quillmoor-ml container's memory every 5 seconds with docker stats, and the whole machine's swap use.

Results, default settings (small model, 1 worker)
- Peak memory of the ML container during the first full scan: 1.3 GB
- Typical during the scan: 0.9 to 1.2 GB
- After the scan, with models unloaded: 160 MB
- First scan time: 6 hours 40 minutes
- Swap used during the scan: none

Results, large smart-search model (1 worker)
- Peak memory: 6.1 GB
- The machine swapped heavily; two other containers were restarted by Docker after running out of memory
- We stopped the test after 2 hours

Results, small model, 2 workers
- Peak memory: 2.4 GB; first scan took 4 hours 10 minutes; no swap

Notes
All figures are for the quillmoor-ml container alone; the other containers' 2.9 GB comes on top.

Verdict
How much memory ML takes depends on the model and the number of workers you choose: plan around the figures for your settings.
