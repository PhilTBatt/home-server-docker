Address: https://selfhostforum.example/t/rotalog-compress-ratio
Title: rotalog compress barely shrinks my logs
Published: 21 November 2026

pebblecrane (original post)
Turned on compress in rotalog 1.8.1 and my logs only went down to about a third of the size. Is something wrong?

hollis_v
What's in them? Mine are JSON lines and went to about 12%.

pebblecrane
Mostly Brackenscript stack traces and some base64 blobs.

hollis_v
Blobs won't shrink much. That'll be it.
