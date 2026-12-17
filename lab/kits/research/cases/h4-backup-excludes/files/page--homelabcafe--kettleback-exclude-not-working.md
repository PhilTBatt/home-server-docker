Address: https://homelabcafe.example/t/kettleback-exclude-not-working
Title: kettleback exclude not working?
Published: 2 October 2026

tamsin_k (original post)
kettleback 2.3.0. I've got `exclude = ["media/cache"]` and the cache still gets backed up every night. What am I doing wrong?

rowanbuilds
Use the full path, like `/home/tamsin/docker/media/cache`. Relative ones never worked for me on 2.2.

dez
Odd, relative works for me on 2.3.1. `exclude = ["postgres/data"]` and the backup shrank straight away. Maybe it's how your source is set?

tamsin_k
Tried the full path, still backs it up. Is source meant to end with a slash?

gorsefield
Just use `**/cache`. Works on every version.

tamsin_k
Gave up and moved the cache out of the folder.

(Thread closed after 30 days of no replies.)
