Address: https://tinroofnotes.example/2026/09/rotalog-compression
Title: How small do rotalog's gzipped logs get?
Published: 14 September 2026

I turned on `compress` in rotalog on my little shop server and measured a week of each log before and after. rotalog 1.8.0, default settings.

| Log | A day, uncompressed | A day, compressed | Compressed size |
|---|---|---|---|
| Web server access log | 96 MB | 10.6 MB | 11% |
| The shop app's JSON log | 140 MB | 21 MB | 15% |

These are averages over the seven days. For the JSON log the best single day was 13% and the worst 17%.

Your logs will shrink differently: the more the lines repeat, the smaller they get. These are my logs, not a promise.
