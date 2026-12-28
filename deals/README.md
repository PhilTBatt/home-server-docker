# deals

The deal watcher's own folder, mounted into the API container at `/deals`. Git ignores everything in it except this file.

- `searches.json`: your list of searches. Copy `api/src/modules/deals/searches.example.json` here to start, and edit it in VS Code. The watcher reads it again before every check, so a change needs no restart.
- `catalogue.json`, or any file named in `more` at the top of `searches.json`: more searches. Copy `api/src/modules/deals/catalogue.example.json` here for 115 switched-off ones.
- `state.json`: written by the watcher. It always holds each search's fingerprint, when it was last checked, the day's counts of calls and alerts, which searches are snoozed, and the day the digest last went. With `DEALS_SEEN=disk` it also holds the ids of the listings each search has seen; with `DEALS_SEEN=memory` nothing from eBay is ever written here. Deleting it while the API is stopped is safe: each search starts fresh, with one "now watching" message instead of an alert per listing, and the day's counts start again. While the API is running it writes the file back at its next check.
- `guides.json`: written by the API only while `DEALS_PAGE=on` (record 0155). Your own guide prices over time, for the deal watcher's page: for each search in your list, up to 12 prices with the day each took effect. Nothing from eBay is ever written here. Deleting it while the API is stopped only forgets that history; a damaged one is left alone and the history is kept in memory until the API restarts.
- `starred-ideas.json`: written by the API the first time you star an idea on the Deals page: the ideas' names and nothing else. Deleting it while the API is stopped takes every star off; while it's running, the next star you tap writes them back.
