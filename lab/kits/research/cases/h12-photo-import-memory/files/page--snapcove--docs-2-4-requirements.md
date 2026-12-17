Address: https://snapcove.example/docs/2.4/requirements
Title: Requirements and tuning | snapcove 2.4 docs
Published: none shown (page says "last updated 20 November 2026")

Requirements and tuning

This page is for snapcove 2.4.

Minimum requirements
- 2 CPU cores
- 2 GB of RAM (4 GB recommended for libraries over 20,000 photos)

Importing
`snapcove import <folder>` adds the photos in a folder to the library. It reads the originals and never changes them; everything it makes goes in the data folder (`data_dir` in snapcove.yml).

Workers
Import decodes photos with one worker per CPU core, unless you set `workers:` in snapcove.yml. Each worker can use up to about 250 MB on large photos. Fewer workers use less memory and import more slowly.
