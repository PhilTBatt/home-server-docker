# 0197. Bin days from Leeds City Council's open data, and Jarvis's evening bins line

- Date: 2026-12-03
- Status: accepted (Phil, 8 Dec 2026)

## Context
Phil wants a card the evening before a collection saying which bin goes out tomorrow, a line from Jarvis then, and the next few collections on the phone. He decided (handoff, 3 December 2026) the source is Leeds City Council's "Household waste collections" open data on Data Mill North, not the council's own lookup page, which would be scraping. Downloading it is a new outside connection, and Jarvis saying the bins line by himself is something new he does unasked: both need a record.

What was checked on 3 December 2026 (WebFetch; the build machine's shell can't reach the site):
- The dataset page (https://datamillnorth.org/dataset/household-waste-collections, also at `/dataset/ep6lz/household-waste-collections`) lists two files under the Open Government Licence v3.0, both on the council's own open data host: "Household premises", `https://opendata.leeds.gov.uk/downloads/bins/dm_premises.csv` (22.04 MB), and "Waste collections", `https://opendata.leeds.gov.uk/downloads/bins/dm_jobs.csv` (145.31 MB). It says "This dataset is updated automatically each night" but its last-update date is 4 September 2017; the files carry no dates of their own on the page, and no column descriptions.
- Fetching the premises file over https gave binary-looking text (consistent with UTF-16, which a third-party script's comments describe) and no redirect to another host; the collections file was too big to fetch that way. Whether the host redirects within itself couldn't be seen.
- The columns, from public third-party code that reads these files (ODI Leeds's `odileeds/bins`, a Home Assistant forum post and a Node-RED flow), not from the council: premises are `PremisesID, Address1 (a name or flat), Address2 (the house number), Street, Locality, Town, Postcode`, in capitals; collections are `PremisesID, Type, CollectionDate`, with types `BLACK`, `GREEN`, `BROWN` and `FOOD` and dates as `dd/mm/yy`.
- ODI Leeds's mirror commits the processed files weekly. Its 22 December 2024 copy had no collections on 25 or 26 December or 1 January and had Sunday collections either side, so that year's Christmas changes were in the council's file by then; its 8 and 29 December 2024 and 12 January 2025 copies were empty, so the council's collections file is sometimes published empty. Its last change was 7 September 2025, so how fresh the council's files are now couldn't be confirmed.

## Options considered
Where the dates come from:
- **The council's two CSV files on its open data host**: chosen. No key, no account, the council's own data, under the OGL.
- **The council's "check your bin day" page**: not chosen. Scraping (Phil's rule).
- **ODI Leeds's processed mirror on GitHub**: not chosen. Another host, a third party, and its schedule stopped in September 2025.
- **Typing the dates in by hand**: not chosen. They move at Christmas and change when rounds change.

How it's read:
- **Inside the API, following the tram timetable's pattern** (record 0178): chosen. Download each file to `api/data/bins/` (refused past 100 MB and 500 MB, 10 minutes each, `redirect: "error"`, https on `opendata.leeds.gov.uk` only), read it as a stream line by line, keep only Phil's address's coming collections, and delete the download.
- **A host script with `curl` and a timer**: not chosen, for the same reasons as 0178.

Jarvis's line:
- **Polled from the hub with a said-once key, like the Sunday recap**: chosen. `GET /bins/evening` gives the line from `BINS_EVENING` (18:00 unless set) to midnight the evening before, not in guest, bedtime or away; `POST /bins/evening/said` marks that date said (kept in `api/data/bins/said.json`).
- **Through the reminders**: not chosen. It would write reminders Phil didn't set, show in his list, and follow the reminders' wider "may speak" rules.

## Decision
With `BINS=on` (off by default, not a switch chore) and the address in `api/.env` (`BINS_HOUSE`, `BINS_STREET`, `BINS_POSTCODE`), the API downloads both files weekly (daily from 15 December to 5 January), keeps only that address's coming collections, and serves them through `GET /bins`, the phone's Bin days card, the wall's card the evening before, `get_bins`, and, with `JARVIS_BINS=on`, one line from Jarvis that evening, said once, through `speaksUnprompted`'s new `bins` notice (normal, coding and gaming).

Claude's picks, each easy to change:
- **The address never leaves `api/.env`**: matching happens on the hub; the kept file holds a SHA-256 of the address settings (so a changed address downloads again), the dates and the bin types, never the address or the council's premises id. Logs hold step words, bytes, row counts, match counts and milliseconds. A failed match names the setting to check and counts, never the words.
- **Matching**: case, spaces and punctuation are ignored; the house matches the number column, the name column or both together ("Flat 1, 12"); the postcode is checked when the file has one. More than one match is refused rather than guessed.
- **An empty or unmatched download keeps the last good dates** (the mirror shows the council's file is sometimes empty), and is tried again after 6 hours.
- **Daily from 15 December to 5 January** so Christmas changes published late are picked up, and a Christmas note on the card, the phone and `get_bins` when the kept dates still have a collection on 25 or 26 December or 1 January (a sign the changes aren't in), or the file is over 3 days old in that window.
- **The bins line's modes**: normal, coding and gaming (bins are like a reminder; gaming evenings are when he'd miss it), never bedtime, away or guest; the hub holds it in those modes too.
- **The wall's card**: top right, under the clock, so the bottom stays clear for Jarvis's caption; nothing moves on it, it's not a pointer target, and it hides with a page open, resting, at bedtime and while music, a look-up, the big timer, leave-now or the morning has the wall, as the patch card does.
- **Not a store on the privacy card**: the file holds dates and bin colours only. The case against: the dates hint at a collection round.

## Confidence and the case against
Medium. The addresses, sizes and licence are from the dataset page on 3 December 2026. The column order, the date format, the bin type names, the encoding and the Christmas behaviour come from third-party code and a third-party mirror, not the council: every one is flagged as unverified, and the first download on the server shows what it found (`GET /bins`, and the log's row and match counts). If the council's columns differ, the match fails with counts and nothing is kept.

The case against:
- **167 MB a week (daily for three weeks at Christmas) for a few dozen rows.** Streamed, so memory stays small; about two minutes of download on the server's Wi-Fi and a few seconds of one CPU. Asking the council for a smaller per-address file isn't possible.
- **The page's 2017 date**: if the files have stopped updating, the dates go stale. `updated` and `stale` (past 15 days) show it, and the card's Christmas note says when it's old.
- **Something new Jarvis says unasked.** It's one fixed line a night at most, only with `JARVIS_BINS=on`, said once, and held in bedtime, away and guest.

## Consequences
- With `BINS` off nothing is downloaded or read, every `/bins` route is a 404, the wall's picture has no `bins` and the phone's card stays hidden. With `JARVIS_BINS` off Jarvis never asks.
- The lockdown stops the download like every other outside read; the kept dates can still be read.
- The connections module lists it (`bins`, `opendata.leeds.gov.uk`, switch `BINS`).
- Reading any other Leeds dataset, saying the line at another time, or a second line (the morning of) needs its own record.
