# The deal watcher

The API checks eBay on a schedule for listings that match searches I set, and sends an ntfy alert when a new one appears. Each listing alerts once. It can also watch HotUKDeals' feed of new deals. It only ever reads: it has no way to buy, bid, make an offer or message anyone.

It's built switched off (`DEALS=off`), and every search has its own switch.

## What it does on each check
Every 5 minutes the API asks the watcher to run. The watcher:
1. Reads `deals/searches.json` again, so an edit needs no restart.
2. For each search that's switched on and due (its `everyMinutes` has passed), asks eBay's Browse API for the matching listings, newest first, or for a HotUKDeals search, reads that site's feed of new deals.
3. Applies the search's own rules to what came back (prices with postage, words to exclude or require, seller feedback, auctions ending soon).
4. Alerts for listings it hasn't seen before, cheapest first, and remembers them.

What that means in practice:
- **The first check of a new search alerts nothing.** Everything already listed counts as seen, and one "now watching" message says how many match and the cheapest price. The same happens when a search's rules change, so loosening a price limit doesn't flood the phone.
- **Up to 5 alerts per search per check**, then one roll-up message for the rest. Up to 60 alerts a day, then one "paused" message; anything not sent is alerted the next day if it's still there. Both limits can be changed in the list.
- **An alert that fails to send is tried again** at the next check. A listing only counts as seen once its alert went out.
- **A tap on an alert opens the listing.** The link is always built from eBay's item number on `www.ebay.co.uk`; an address inside eBay's reply is never used or fetched.
- **Price drops** alert again only for searches with `dropPercent` set.
- **A listing is known by eBay's item number**, so its variations count as one listing.
- **A listing that's been gone for two days is forgotten**, so if it comes back it alerts again.
- **A listing found sold out or gone when it's read in full** (by the hub page, Claude's tools or `/deals/explain`) leaves the matches straight away, so Best now, the digest and Claude stop offering it, and for six hours it's hidden as `ended` if eBay's search still sends it. Its item number is kept in memory only, never in `state.json`. For a listing matched at one of its options, a full read only covers that option, so finding it sold out just makes the watcher read the listing's options again at the next check.
- **A search too wide to see in one go** (more than 600 results) only watches the newest 600. Older listings drifting into view don't alert; newly created ones do. `GET /deals/searches` shows `"complete": false` for a search like that.
- **Each alert says where the listing stands** among the current matches ("Cheapest of 14 matches right now; the next is £110.00"). That's worked out from the one reply and never stored.

## Using it day to day
Once it's on, most days need nothing from you: alerts come to the phone and the hub page shows the rest. For the usual moments:
- **An alert arrives.** Tap a "Deal" alert to open the listing on eBay. "Deals: … more for" rolls up the rest of a check's alerts as a list, without a link: they're on the hub page too. "Deal" is a new match, and "Price drop" and "Ending soon" are for listings already seen, only on searches with `dropPercent` or `endingSoonMinutes`. A great deal (at least `greatPercent` under the search's guide price, 20% unless set) comes as high priority, one over the guide price silently. Read "Check first" if the alert has it (see "What an alert says about the seller"), and always pay at eBay's checkout.
- **Seeing what's best now.** The hub page's Best now lists up to 10 matches under their guide prices, great deals first. With `digest` set, one message a day at that time gives, for each part type, the match furthest under its guide price, or how many there are and the cheapest.
- **Deciding whether to buy.** In Claude Code, started with `claude` from `~/docker`, while `DEALS_AI=on`: `/deal-check` compares the matches for one kind of part, or listings you name, and says what to ask the seller; `/pc-build` puts together the best whole PC for a budget. They only read. Buying, bidding and messaging sellers stay with you, on eBay.
- **Expecting an alert that didn't come.** Paste the listing's link into "Why didn't this alert?" on the phone (the dots at the top of Deals). For each search it says whether a filter or rule keeps the listing out, and whether and when it alerted, or why not (see "Why didn't this alert?" below). Alerts are only remembered since the API last started.
- **Too many alerts from one search.** Snooze it on the phone (Deals, then Searches) for a day, give it its own `alertsPerDay`, or tighten its words or prices: your own searches in `deals/searches.json`, the catalogue's with `/deal-tune`. A change needs no restart: the next check reads the list again. A change to a search's words, prices, conditions, filters or rules makes it start fresh, with one "now watching" message instead of an alert per listing; a change to anything else, like its `alertsPerDay`, guide price or `everyMinutes`, doesn't. A catalogue change deal-tune makes is only read once it's copied in (next point).
- **A search looks wrong.** "Needs a look" on the phone (Deals, then Searches) names searches whose health notes say they read only part of what eBay has, mostly hide junk or haven't matched for a week. `/deal-tune` checks a search's health, what each filter cuts and what it hides, changes the catalogue for you to review and runs the tests. It never commits, and changes a price only when you give it the number.
- **The catalogue changed in the repo.** The watcher reads your copy, `deals/catalogue.json`. First check your copy is the catalogue from before the change, with nothing of your own: `git show <commit>:api/src/modules/deals/catalogue.example.json | diff - deals/catalogue.json && echo same` must print only `same`, where `<commit>` is the last commit before the change (`HEAD` while the change isn't committed). Then `cp api/src/modules/deals/catalogue.example.json deals/catalogue.new.json && mv deals/catalogue.new.json deals/catalogue.json`. If it printed lines instead, your copy has changes of its own (searches switched on in it, or taken out to make room for yours), and copying would lose them: run the `cp` part alone, make the same changes in `deals/catalogue.new.json`, then `mv deals/catalogue.new.json deals/catalogue.json`. A search that's on and whose words, prices, conditions, filters or rules changed starts fresh at its next check. A new one is off unless your `more` line switches the whole file on.
- **Checking the matches yourself, or for a Claude chat.** On the server from `~/docker`: `bash host/deal-report.sh` prints the status, each switched-on search on one line and its top 8 matches (`bash host/deal-report.sh 4` for fewer); `bash host/deal-audit.sh` lists what the title checks hid, with up to three titles each, and matches half or more under their guide price, which are often not the item. Both read the watcher's memory only (no eBay calls), print to the terminal and save nothing: they run in a throwaway `node:26-alpine` container with `host/` mounted read-only, a read-only filesystem, no network, no extra rights and no log, since Docker otherwise keeps what a container prints in a file. `--no-titles` on the audit leaves titles out. They're for you to run: `.claude/settings.json` denies Claude Code any command that names either script, since they show listings whatever `DEALS_AI` says. That stops the ways it would normally start them, but it's a rule on the command's text, not a wall. Pasting either into a chat gives listings to an AI, so that's your call. Don't redirect them into a file: that would keep eBay listings on disk. Their tests: `docker run --rm -u node -v "$PWD/host:/host:ro" node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 node --test /host/deal-tools.test.mjs` and `bash host/deal-audit.test.sh`, which runs the scripts' own containers when Docker is there and says so on its first line.
- **Something's broken.** Problems come through the server's alerts like everything else (see "When something's wrong"). `bash host/hub-get.sh /deals/status` shows the day's calls and alerts, quiet hours and any problems. When the day's eBay calls run out, eBay searches stop until midnight UK time; HotUKDeals searches carry on.

## Before switching it on
1. **eBay developer account.** Free. Sign up at https://developer.ebay.com/ and read the API License Agreement before accepting it: https://developer.ebay.com/join/api-license-agreement
2. **A Production keyset**, at https://developer.ebay.com/my/keys. It starts disabled until the account-deletion step below is done.
3. **The account-deletion step.** eBay makes every developer either receive "marketplace account deletion" notifications at a public HTTPS address, or declare that the app doesn't keep eBay data: https://developer.ebay.com/develop/guides/sell/marketplace-user-account-deletion
   - This server exposes nothing to the internet, so it can't receive those notifications.
   - With `DEALS_SEEN=memory` the watcher writes nothing from eBay to disk, which is what the "Not persisting eBay data" declaration says. That's the setting this is built to run with.
   - `DEALS_SEEN=disk` saves the ids of the listings each search has seen (every match from its first check on, not only the ones alerted). Whether that still fits the declaration is not something eBay has answered. Don't use it without asking eBay first, or setting up the notifications.
4. **Put the keys in `api/.env`** (never anywhere else):
   ```
   EBAY_CLIENT_ID=your-app-id-here
   EBAY_CLIENT_SECRET=your-cert-id-here
   ```
5. **Test the keys** before anything else: `bash host/ebay-check.sh`. It asks eBay for a token and runs one search for one listing, and prints eBay's status codes, a count, and eBay's own error message if it says no. It never prints the keys or the token. `bash host/ebay-check.sh sandbox` tests Sandbox keys instead.

### If eBay says no
`Search: eBay replied 403` means the keys can mint a token but aren't allowed to search. eBay's page on the Buy APIs says production use is for approved partners (https://developer.ebay.com/api-docs/buy/static/buy-requirements.html), though replies from eBay's developer support on its forum (2024 and 2025) say the search call needs nothing more than an application token (for example https://community.ebay.com/forum/search-api-57966/topic/ebay-buy-api-application-for-productive-usage-467027/). If it's refused:
- Check the keyset isn't still marked disabled or non-compliant at https://developer.ebay.com/my/keys.
- Use the Sandbox meanwhile: create Sandbox keys, set `EBAY_ENVIRONMENT=sandbox`, and every message is labelled "sandbox". Its listings are made up, so it proves the plumbing, not the deals.
- Ask eBay Developer Support. Leave `DEALS=off` until it's sorted.

## Settings in `api/.env`
| Line | Values | Needed |
|---|---|---|
| `DEALS` | `on` or `off` | always, like every switch |
| `DEALS_SEEN` | `memory` or `disk` | while `DEALS=on` |
| `EBAY_ENVIRONMENT` | `production` or `sandbox` | while `DEALS=on` |
| `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET` | the keyset's App ID and Cert ID | while `DEALS=on` |
| `NTFY_TOPIC` | the topic the alerts already use | while `DEALS=on` |
| `DEALS_AI` | `on` or `off`: whether Claude's tools may read the listings | while `DEALS=on` |
| `DEALS_PAGE` | `on` or `off` (off unless set): the deal watcher's page (below) | never; `on` needs `DEALS=on` |

A missing switch, or a value that isn't one of those listed, stops the API starting and names the line.

To switch on: set `DEALS=on`, then `docker compose up --build --wait api`. To switch off: `DEALS=off` and the same command.

## The search list: `deals/searches.json`
Copy `api/src/modules/deals/searches.example.json` to `deals/searches.json` and edit it. Git ignores it, because this repo is public and the list says what I'm shopping for and how much I'll pay. A catalogue of 114 more searches, all switched off, is in `catalogue.example.json` beside it: see "The catalogue" below. A list of 71 for robot parts and scrap is in `scrap.example.json`: see "The ready-made list".

```
{
  "limits": { "callsPerDay": 3000, "alertsPerDay": 60, "alertsPerCheck": 5 },
  "searches": [
    {
      "id": "optiplex-7070-sff",
      "name": "OptiPlex 7070 SFF",
      "switch": "on",
      "query": "optiplex 7070 sff",
      "maxPrice": 150
    }
  ]
}
```

Every search needs `id`, `name`, `switch` and `query`. Everything else is optional. There can be 300 searches at most, counting every file, switched on or off. Over that, only the extra ones are left out and the rest carry on: the last switched-off ones go first, and a switched-on one goes only when there are over 300 switched on. The ones left out are named under Searches on the Deals page, in `GET /deals/status` (`leftOut`) and in the server's alerts, until you take some out. An extra one with a mistake in it is still reported as a mistake.

| Setting | What it does |
|---|---|
| `id` | Lower-case letters, digits and hyphens. The watcher's memory of a search hangs on this, so changing it starts the search fresh. |
| `name` | Shown in the alert's title. Plain letters, digits, spaces and `. , : + & ( ) ' / _ -`, 40 at most. |
| `switch` | `on` or `off`, written out. Off searches are never sent to eBay. |
| `group` | Which kind of part it's for: `whole pc`, `server`, `cpu`, `motherboard`, `ram`, `storage`, `graphics`, `power supply`, `case`, `cooling`, `network`, `expansion`, `ups`, `electronics` or `other`. Claude's tools can ask for one group's matches. `electronics` works differently from the rest: see "Electronics" below. |
| `kind` | For the `electronics` group only: `robot parts`, `phones`, `laptops`, `boards`, `screens and tills` or `tools`. |
| `why` | A short note on why it's worth it, like `"two geared wheels and a laser"`: 120 characters at most, plain text on one line. It's shown on the Deals page (under Searches, on Worth it, and at the top of each listing's details) and in everything Claude and Jarvis read about the search. Changing it doesn't start the search fresh. |
| `source` | `ebay` (the default) or `hotukdeals`. See "HotUKDeals" below. |
| `query` | The keywords, as typed into eBay. All words must match. `(a, b)` means either. 100 characters at most, no `*`. |
| `minPrice`, `maxPrice` | Pounds, for the item itself. A `minPrice` keeps out accessories and too-good-to-be-true listings. |
| `maxWithPostage` | Pounds, for the item plus its cheapest postage. When eBay doesn't show postage, only the item price is compared. |
| `conditions` | Any of: `new`, `opened`, `certified refurbished`, `excellent refurbished`, `very good refurbished`, `good refurbished`, `seller refurbished`, `used`, `for parts`. Left out, any condition matches. |
| `buying` | `["buy it now"]` (the default), `["auction"]`, or both. |
| `endingWithinHours` | For auctions: only alert once the auction is this close to ending. |
| `ukOnly` | `true` (the default) means the item is in the UK. `false` means anything that delivers to the UK. |
| `exclude` | Words or phrases that rule a listing out, matched as whole words in the title, any case. `repair*` matches any word starting with `repair`. A number and its unit match with or without a space: `16gb` and `16 gb` both match "16GB" and "16 GB", and `2x8gb` matches "2x8 GB" (for GB, TB, MB, MHz, GHz and W). A bare number matches it with its unit too, so `550` matches "550W" and `16` matches "16GB", and in `exclude` a bare number hides those as well. |
| `mustInclude` | Words or phrases the title must contain, matched the same way. |
| `categoryId` | One of eBay's category numbers. eBay's page for this call allows one per request. |
| `sellerMinPercent`, `sellerMinFeedback` | Minimum positive-feedback percentage and number of ratings. A seller whose numbers eBay doesn't give is ruled out. |
| `everyMinutes` | How often to check, 5 to 1440. Default 30. |
| `dropPercent` | Alert again when a seen listing's price falls by this much since its last alert. |
| `avoid` | Built-in lists of title words that rule a listing out, on top of `exclude`. Any of: `faulty`, `incomplete`, `parts only`, `lots`, `laptop ram`, `server ram`. The words in each are in `avoidLists` at the top of `searches.ts`. |
| `sellerType` | `business` or `private`. Leave it out for either. A seller eBay hasn't labelled is let through. |
| `postageShown` | `true` hides listings that show no postage price, which usually means collection only. |
| `returnsOnly` | `true` asks eBay for listings that accept returns. |
| `autoCorrect` | `true` lets eBay correct a misspelt query. |
| `details`, `detailsMode` | eBay's own item details, like `{ "Form Factor": ["SFF"] }`. Needs a `categoryId`. See "Item details" below. |
| `hideDetails` | Up to 3 item details whose listings are hidden, like `{ "Form Factor": ["SO-DIMM"] }`. Needs a `categoryId`, and a name can't also be in `details`. See "Item details" below. |
| `collectionMiles` | Only listings you can collect within this many miles (1 to 100) of the `postcode` at the top of the file. Can't be used with `freePostage` or `postageShown`. |
| `freePostage` | `true` asks eBay for listings with free postage only. Can't be used with `collectionMiles`. |
| `hideVariations` | `true` hides listings with several options (sizes, colours), because eBay shows only the cheapest option's price, which can make a 1 TB option look like a cheap 4 TB drive. They count under `options` in the search's hidden numbers. |
| `readOptions` | `true` reads the options of each listing that has several (one eBay call each) and uses the price of the one that fits the search. Off unless you add it. See "Listings with several options" below. |
| `titleChecks` | On unless you set it to `false`. Hides listings whose title says they're something other than what the search is for: a spare part in a whole-PC search, the wrong kind of RAM, a hard disk in an SSD search, another CPU. They count under `looks` in the search's hidden numbers. See "Title checks" below. Turning it off makes the search start fresh. |
| `guidePrice`, `guideDate`, `greatPercent` | What you'd call a fair total price, in pounds, the day you set it, and how far under it counts as a great deal (default 20). See "Guide prices" below. |
| `unit` | `GB` or `TB`: adds a price per unit to each alert, with the size read from the title (or, with `readOptions`, from the option the price is for). Only sensible when the search is for one kind of thing, like RAM kits or drives. A title that lists three or more sizes gets none unless an option was picked, since the price is likely for the smallest. |
| `alertsPerDay` | This search's own daily limit on notifications, on top of the overall one. The rest wait until tomorrow. |
| `endingSoonMinutes` | For auctions: one more alert when an auction you've already been told about is this close to ending, 5 to 720 and at least `everyMinutes`. |

A mistyped setting name is refused, not ignored, so `"maxprice"` can't quietly remove a price limit. If the file has a problem, nothing is checked, and the problem (which search, which setting) shows in `/system/alerts`, and on the phone, until it's fixed.

`limits` is optional: `callsPerDay` (default 3000, eBay's own default limit for this API is 5,000 a day; each restart of the API checks every search straight away, so leave room for a few of those), `alertsPerDay` (60) and `alertsPerCheck` (5).

**What eBay's limit allows.** eBay's page (https://developer.ebay.com/develop/api/buy/api_call_limits, read 28 December 2026) gives the Browse API 5,000 calls a day, one figure for every method the watcher uses. It's calls that run out, not searches: a switched-off search uses none, and a switched-on one uses at least one each time it's checked. So how often matters more than how many. With the default 3,000 calls and one call a check:

| Checked every | Calls a day each | Searches that fit |
|---|---|---|
| 30 minutes | 48 | 62 |
| 2 hours | 12 | 250 |
| 6 hours | 4 | 750 |
| day | 1 | 3,000 |

A search with more than 200 results takes up to three calls a check, and hidden details as many again. That's why the 300 can be a count of what's in your files, there to bound the memory and the pages, while `callsPerDay` is what keeps you inside eBay's limit. eBay's page doesn't say when its day starts; developers on its forum say midnight in California, 08:00 here. The watcher's day starts at midnight here, so one of eBay's days can hold parts of two of the watcher's: keep `callsPerDay` at 4,000 or less and that never comes to 5,000 while the checks are spread out.

`postcode` is optional: your postcode for searches with `collectionMiles`. Its first half alone (`"AB1"`) is accepted too, but whether eBay works with only half wasn't tested, so check the first results. It's only ever sent to eBay inside those searches. Git ignores this file, so it stays on the server.

`more` is optional: up to 5 other files in the `deals` folder whose searches are read after this file's, like `"more": ["catalogue.json"]`. Each holds only a `searches` list; limits, quiet hours, the postcode and the digest come from `searches.json`. Ids can't repeat across files, and a problem in one names its file. Written as `{ "file": "catalogue.json", "switch": "on" }`, every search in that file is on whatever its own `switch` says (or all off, with `"off"`), so a fresh copy of the catalogue needs no editing. Each search still needs a valid `switch` of its own. The parts drawer (`PARTS_DEALS=on`, record 0172) writes `parts-wanted.json` here, one search per missing part he gave deal words for, each switched off: add `{ "file": "parts-wanted.json", "switch": "on" }` to `more` to watch them, and take it out again before switching `PARTS_DEALS` off. The filament stock (it comes with `PRINTER`) writes `filament-wanted.json` here the same way, one switched-off search for a kilo of each filament type that's running low, with what you usually pay per kilo as its `guidePrice` and `maxPrice`, and no searches when nothing is low: add `{ "file": "filament-wanted.json", "switch": "on" }` to `more` to watch them.

`quiet` is optional: `{ "from": "23:00", "to": "07:00", "allow": "great" }`. Between those times, by the clock in London, deal alerts are held and sent at the first check after, even if the API restarts in between ("What's kept where" says how). `"allow": "great"` lets great deals and ending-soon alerts through; leave it out and neither does. An ending-soon alert that was held is sent afterwards only if the auction is still inside its window. Two messages still arrive, silently: "now watching" (it only follows a change you just made) and the daily "alerts paused" notice. Check now doesn't override quiet hours.

`digest` is optional: a time from `"00:00"` to `"20:59"`, like `"08:00"`, by the clock in London, so its three hours (below) never run past midnight. From then, at the next check (the watcher checks every five minutes), one message gives a line for each part type: the match furthest under its search's guide price, or, if none is under, how many there are and the cheapest. It draws on every switched-on search checked in the last six hours, leaving out snoozed searches, auctions, and listings with several options whose price for the option that fits isn't known (in a search without `readOptions`, that's every such listing), so its counts can be lower than the hub page's. It comes once a day and doesn't count towards `alertsPerDay`. In quiet hours it waits for them to end, but if they end three hours or more after the digest's time, there's no digest that day. If it can't be sent, it's tried again at each check within those three hours. Leave `digest` out and there's none.

`digestHealth` is optional, `"on"` or `"off"` (off unless set). When it's on, the digest ends with a "Needs a look" line naming up to five switched-on, unsnoozed searches whose health (see "Search health") says they read only part of what eBay has, mostly hide junk, or have had no match for a week, and how many more. A search that found nothing isn't named there: an empty search is often just a rare part. It does nothing without `digest`.

## What's kept where
- **In memory only:** the listings from each search's last check (and HotUKDeals' feed, kept for five minutes): title, prices, link, condition, the seller's rating and whether they're a business, the town and postcode district eBay shows, and eBay's short summary. They're gone on restart and never shown once they're more than six hours old. Up to three titles of the listings each rule hid, from the same check, also only in memory. A listing read in full (description, item specifics, returns) is kept for half an hour, also only in memory. With `readOptions`, the options eBay lists for a listing (their details, prices and stock) are kept for up to six hours, for at most 1,000 listings, also only in memory. What the last look found is kept there for six hours. What happened to each listing's alert (when it alerted, or when and why it was held or counted as seen without one) is kept for up to 2,000 listings per search (the ones with the latest news), as ids and times, also only in memory, so "Why didn't this alert?" can say.
- **`deals/state.json`:** each search's fingerprint, when it started, was last checked and last had a match, today's counts (overall, the looks' share of the calls, and each search's alerts and calls), how many of each search's alerts are held, the numbers of the HotUKDeals posts that buzzed in the last two days (at most 500), which searches are snoozed, and the day the digest last went. Nothing from eBay.
- **With `DEALS_SEEN=disk` only:** the ids of the listings each search has seen (every match from its first check on, not only the ones alerted), with times, their price if the search uses `dropPercent`, and a mark once an auction's ending-soon alert has gone. Never titles, links or anything about the seller.
- **`deals/guides.json`, with `DEALS_PAGE=on` only:** your own guide prices over time, up to 12 per search with the day each took effect. Nothing from eBay.
- **`deals/starred-ideas.json`:** which ideas you've starred (see "Ideas"). Nothing from eBay.
- **Never, anywhere:** seller names or ids. The watcher reads a seller's feedback numbers for the `sellerMin…` checks and the alert, and nothing else about them.
- **Claude Code's transcripts, while `DEALS_AI=on`:** Claude Code saves every tool reply in its session files under `~/.claude/projects/` and keeps them for `cleanupPeriodDays` (30 days unless set, 1 at least). So listings Claude read are on disk there, outside this repo, until those files are cleaned up. That sits uneasily with "not persisting eBay data". Setting `cleanupPeriodDays` to 1 in `~/.claude/settings.json` shortens it; switching `DEALS_AI` off stops it.

With `DEALS_SEEN=memory`, a restart doesn't lose much: the watcher knows when each search was last checked with nothing held back, so its first check after a restart alerts only listings created since then. If the gap is more than a day, the search starts fresh with a "now watching" message. If alerts were being held back when it restarted (quiet hours, a failed send, or the daily limit), the ones already sent from that check can come again: repeating one is better than losing one. Some held alerts can't come back by themselves, because the listing was there before that check: a price drop, an auction ending soon, or one eBay was slow to show. Only how many there were is kept, so one message says so once quiet hours are over ("3 deal alerts were held, and the hub restarted before they could be sent"), and what's still for sale is on the Deals page. A price that drops while the API is down is never alerted (record 0017).

Deleting `state.json` while the API is stopped is safe: every search starts fresh and the day's counts start again. While it's running, the watcher writes the file back at its next check.

## Electronics
A search with `"group": "electronics"` is for things to take apart or build with: robot parts, old phones, dead laptops, boards, screens and tools. Four things are different about it:
- **It never sends anything to the phone.** No new-match, price-drop or ending-soon alert, no "now watching" message, and nothing in the digest. What it finds is on the Deals page when you look. `alertsPerDay`, `dropPercent` and `endingSoonMinutes` do nothing in one, and its `notes` say so.
- **It's kept away from the PC build.** The PC studio never uses one to price or guess at a part, Best now on the phone and Worth it now on the wall leave them out, they come last on the prices page, and `get_deal_matches` with no filter, or only `words`, leaves them out too: Claude has to ask for `group` `electronics`, a `kind`, a search or a listing by its id. Their guide prices are guesses, so they aren't kept in the history of yours either.
- **It can say which `kind` of thing it's for.** Robot parts come first wherever the kinds are listed.
- **Its matches aren't cheapest first.** For things to strip, the cheapest are nearly always a brush or a cable for the thing, not the thing. So whole ones at or under your guide price come first, then dearer ones, auctions and ones with no known price, newest first in each. What looks like a spare part or an accessory comes last, marked "Spare part?", however cheap.

**How a spare part is told.** Only from the title: "for" or "fits" and then the search's own words ("battery for Roomba"), or an accessory's name (battery, charger, dock, brush, filter, cable, case, cover, remote, manual and so on) that isn't there because it comes with the thing ("with dock"), is missing or broken ("no battery", "brush motor snapped"), or is what the search asks for. It never hides anything, only moves it down, because it can be wrong both ways: on about 900 made-up titles of real things it moved 1 in 40 down by mistake.

A search with no group, or one like cooling that has no title checks of its own, can be moved in or out without starting fresh. One of a kind that has them (RAM, storage, CPUs and so on) starts fresh, because its rules change. One moved out alerts for listings that appear from then on. Fault messages still come: a search eBay refuses is a problem whatever its group.

### The ready-made list
`api/src/modules/deals/scrap.example.json` holds 71 searches in this group, every one switched off: 47 for robot parts (whole robot vacuums and their lasers, motors, wheels, servos and steppers, robot kits and toy robots, RC cars, controllers and sensors, and things with motors in to strip), then 3 for phones and tablets, 3 for laptops, 6 for boards, 7 for screens and tills and 5 for tools. With the catalogue and the example that's under 200 of the 300 there can be. To use it:
1. Copy it to `deals/scrap.json`.
2. Name it under `more` in `deals/searches.json`: `"more": ["catalogue.json", "scrap.json"]`, or just `"more": ["scrap.json"]` without the catalogue. Leave every search off: "Have a look" runs them when you ask (see "Having a look"). Asking Jarvis works straight away; the phone's list of what to look for follows within about 10 minutes.

If you ever undo this batch, take `"scrap.json"` out of `more` first: older versions don't know the `electronics` group and would refuse the whole list.

How much to trust it:
- **Every search was tried on at least 40 made-up listings it should show and 40 it should hide**, through the same matching the watcher uses, and `scrap.test.ts` does that again with every change (the titles are in `scrap.titles.json`). None has been tried on the real eBay, so expect some junk at first. "What was hidden" only knows about a switched-on search; for a switched-off one, look at what it brings back and add a word to its `exclude`.
- **What you found by hand is in it.** Whole robot vacuums are used or for parts, from about £12, without `virtual wall`, `lighthouse`, `speaker`, `handle`, `base`, `wheel`, `bumper`, `sensor` or `tape`, and never leaving out `dock` or `charger`, only `dock only` and `charger only`. So one sold "with home base", or with a "faulty wheel", is hidden: take the word out of that search to see them. `fs90r`, `omni wheel`, `wii motion plus`, `sphero`, `rovio`, `anki cozmo` and `soldering` are never searched for alone. There are no Kindles.
- **The prices are guesses**, made from what the parts cost new and what's sold second-hand by shops, not from eBay. They decide what counts as at or under your price, so change any that look wrong.
- **An auction under a search's `minPrice` doesn't show** until its bids pass it.
- **Several `exclude` lists are at or near the most there can be, 50 words**, so adding one there means taking one out.

## Having a look
A search that's off can still be run once, when you ask. On the phone it's Hunt, the first view on the Deals page: pick what to look for (robot parts unless you change it), tap "Have a look", and it follows along until it's done. Every search in the Searches view, on or off, has a "Have a look" of its own, and what it finds is under Hunt too. Asking works as well: "have a look for robot parts", or "see if there are any cheap Roombas", to Jarvis (with `JARVIS_HUB_ACTIONS=on`) or to Claude Code.

- **What it does.** It asks eBay once for each search it's for, one page of results each (the newest 200), and puts them through the same rules a check does. Then it reads the ten best listings in full, for the seller's note on the condition and whether it's collection only.
- **What it shows.** The best of what it found, at most 10 from any one search and 60 in all, in the order electronics always have (see "Electronics"): whole things at or under your price, newest first, then dearer ones, then what looks like a spare part. It says how many eBay calls it used, and how many are left for looks today.
- **Its calls come out of the same day's `callsPerDay`.** Looks have a quarter of them between them (750 of 3,000), and less when the switched-on searches still need what's left: before each search it works out how many calls those will use before midnight and leaves them alone, with one to spare. If a look doesn't all fit, it goes in order, robot parts first, stops at the first search it can't afford and names every search it left out under "Not looked at". Looks also read at most 50 of the day's 150 listings in full, so opening one by hand still works at the end of a day of looking. A look costs one call a search (more for one with `hideDetails`) and up to ten for the notes, so all the robot parts searches in the ready-made list come to 57.
- **It changes nothing.** The search stays off. No alert goes to your phone, nothing counts as seen, and a switched-on search's next check is as it would have been. If one search is refused it says so and the rest carry on; if eBay says to wait, the look stops asking it there and names what it didn't get to, while a HotUKDeals search carries on.
- **It's kept in memory only,** and gone after six hours or a restart. Only the counts of calls are saved, the day's and the looks' share of it, every ten calls and at the end, so a restart can't start the count again. One look at a time.

## Ideas
Under Hunt on the Deals page there's a list of 60 cheap things worth having, robot parts first. Each one says what's inside, what it's good for, about what it should cost and what to mind (its volts, mostly), with a button that opens that search on eBay's own site in your browser. The hub never opens it. The star saves one: saved ones have a choice of their own at the top of the list.

- **The prices are guesses** and say so. Where a shop's price was looked up it's shown beside the guess, with the shop, the day and a link. They're notes in the code, not eBay prices, so they never change by themselves.
- **The list is in the code** (`api/src/modules/deals/ideas.ts`), so a new version can add to it. Your stars are in `deals/starred-ideas.json`, made the first time you tap one: only the ideas' names are in it. A star for an idea a later version drops stays in the file and shows again if it comes back. If the file can't be read, no stars show and nothing is written over it.

## Item details
Sellers fill in structured details on a listing (eBay calls them aspects): form factor, RAM size, processor. Matching on those catches listings with poor titles, but a seller who left them blank won't match, and those are often the bargains. So there are two modes:
- `"detailsMode": "prefer"` (the default): every listing your other rules allow still alerts. One extra call asks eBay which of them also match the details, and the alert says so. Nothing is hidden.
- `"detailsMode": "only"`: eBay returns only listings whose details match.

The names and values have to be eBay's own, exactly. To see them for a query, on the server:
```
bash host/hub-get.sh "/deals/details?q=optiplex+7070"
```
The reply gives eBay's main category for those words (`categoryId`), other categories, and each detail name with its commonest values and how many listings have each. Add `&categoryId=179` to look inside one category. Then in the search: `"categoryId": 179, "details": { "Form Factor": ["SFF", "Small Form Factor"] }`. If eBay refuses a name or value, or warns about one, the search fails and the problem shows in the alerts with eBay's number. Whether eBay always warns about a wrong name couldn't be checked without real keys, so compare the first few alerts with the listings themselves.

Two more lookups use eBay's Taxonomy API, which says what sellers can fill in rather than what they did:
```
bash host/hub-get.sh "/deals/categories?q=ddr4+32gb"
bash host/hub-get.sh "/deals/categories/170083/details"
```
The first suggests categories for some words, each with its number and where it sits ("Computers, Tablets & Network Hardware > Computer Components & Parts > Memory (RAM)"). The second lists one category's details: each name, whether sellers must fill it in, whether they type it freely (so spellings vary) or pick from eBay's list, and up to 100 values. Only the last level of categories has details; asking for one higher up says so.

Each lookup is one eBay call (the first category lookup after a restart is two), they count towards the 150 full reads a day, and lookups of any kind run at least ten seconds apart. One asked sooner waits its turn, so a command can take up to half a minute to answer; once three are waiting, the next is refused with "Too many eBay lookups are already waiting their turn".

**Hiding by details.** eBay can only be asked for listings that *have* a detail, not ones that don't. So `hideDetails` asks again for each name, with the values to hide (and, in `"only"` mode, the search's own `details` too), and hides the listings that come back. Listings whose seller left that detail blank still show, which is the point: blank details are often the bargains, and the title words in `avoid` still catch many of them.

Each name reads up to as many pages as the search itself did, so usually it's one more call per check. The pages a check may use are shared out so the search always gets at least one; when the day's calls are nearly used up, a check can go up to three calls over.

If that extra question returns as many listings as the search itself, the name is probably wrong (eBay may ignore a name it doesn't know), so the search fails with a message rather than hiding everything. Hidden listings count under `details` in the search's hidden numbers.

## Title checks

Searches in seven groups (whole pc, server, cpu, motherboard, ram, storage and power supply) get checks of their own, from the title, on top of their words. With `readOptions`, the RAM kit check reads the option picked, and a picked option turns off the several-sizes check. A listing that fails one is hidden and counted under `looks`; `get_deal_hidden` and "Why didn't this alert?" say which check it was.

- **Whole PC and server:**
  - Always a spare part: "only" after a part ("PSU only", "board only", but not "PSU only 6 months old"), "no CPU" (but not "no CPU fan" or "no CPU bottleneck"), "without CPU" or "CPU not included"; "pulled", "taken", "removed", "salvaged" or "came" followed by "from" or "out of" (but not "out of service" or "removed from drive"), "from my PC", "from my rig" or "from my gaming PC" (but not after "upgraded" or "moved"), or "used in my … PC" (or build, rig, computer, system); a part word followed by "for", "to fit" or "fits" ("PSU for", "charger for", "GPU for"); a drive, RAM or size sold for a machine ("512GB SSD for Dell", "16GB RAM for OptiPlex").
  - A spare part unless it shows a CPU and RAM or storage: "replacement", "spare", "upgrade kit", "supported", "works with", "works in", or "compatible" (but not "Win 11 compatible", "TPM 2.0 compatible" or "VESA compatible").
  - A spare part unless it shows RAM or storage: a title that names a graphics card in its first few words and says GPU, graphics card or video card ("MSI RTX 3060 Ventus 12GB GPU").
  - A spare part unless it shows RAM, storage or a graphics card: a title ending in "CPU" (with or without a speed), "CPU processor", "processor only", "processor upgrade", an Intel S-spec like SR3LN, a CPU heatsink, cooler or fan, "heatsink and fan", or a heatsink or fan assembly.
  - A spare part unless it shows a CPU, a graphics card, a drive or Windows: RAM sold on its own (a RAM stick, kit, module or upgrade, a DIMM, RDIMM or UDIMM, or a title ending "DDR4 RAM").
  - A spare part unless it shows RAM, storage or a graphics card: a COA sticker, licence key or product key; or a licence or COA, unless it also names a CPU and Windows.
  - Otherwise, a title with a part word (PSU, power supply, heatsink, baffle, shroud, graphics card, GPU, adapter card, motherboard, barebone, chassis, riser, cooler, bezel, drive caddy or trays, caddies, tower or PC case, I/O shield, enablement kit, fan kit, fan assembly, charger, power adapter, WiFi card, dust cover, bottom or top cover, "case only", vertical stand and so on) is a whole machine when it names Windows ("Windows 10", "Win 11", "W11 Pro", "W10P", "Win-11", "Windows® 11", but not "Windows 11 ready" or "compatible"). If it doesn't, and it shows no RAM or storage, a maker's part number makes it a spare part (HP's `719795-005` or `L07304-001`, Dell's `0DPC2W`, Lenovo's `01MN634` or `54Y8980`; HP's regional product numbers like `712317-421` don't count). If it has none, it's a whole machine when it shows two of these: a CPU (a model like i5-9500, W-2135, E-2124, E5-1650 v3, N100 or G5400T, or a name like Xeon, Ryzen, Core i5, Core Ultra or "8th gen"); RAM or storage (a size with RAM or DDR, the words SSD, NVMe, HDD or eMMC, a TB size, "no drives", "4 bay", or with a CPU a bare size like "16GB" that isn't a graphics card's); a graphics card (RTX, GTX, Quadro, Radeon, NVS, T1000, "Nvidia P620" and so on); "gaming PC" (or rig, desktop, tower) in its first few words; "tower server". Anything else is a spare part.
  - What comes with it doesn't count: a PSU, power supply, power adapter, charger, cooler, heatsink, riser, bezel, graphics card, licence or COA after "with", "w/", "c/w", "inc.", "incl.", "including", "and", "+" or "&", with up to five words between ("with original Lenovo 90W slim tip charger", "+65W charger", "Xeon+PSU"); nor a PSU, power supply, power adapter, charger, cooler, riser, heatsink, fan, bezel, graphics card, GPU, caddy or tray that's "included", "fitted", "upgraded" or "replaced" ("PSU included", "bezel & key included", "Noctua cooler upgrade"). A "+" straight after a number ("80+ Gold") and "Plus" ("Gen10 Plus") aren't "comes with".
- **RAM:**
  - The wrong DDR generation (also written `PC3L`, `DDR3L` or `DDR 3`).
  - Laptop RAM (SODIMM, also written S0DIMM, laptop, notebook, 260-pin, "for MacBook", "for iMac", or a laptop part number: SK hynix `HMA..GS`, Samsung `M471A`, Kingston `KVR..S`) in a desktop search, or desktop RAM in a laptop search.
  - On eBay, registered or load-reduced RAM in a search whose name, query or words don't say RDIMM or registered: from the words (RDIMM, LRDIMM, registered, "reg ECC", "ECC reg", or "reg" or "reg." at the end of the title or before a comma, slash, bar or bracket) or the part number (`PC4-2400T-R`, `...R` speeds, SK hynix `HMA..GR7`, Samsung `M393`/`M386`, Micron `...G72P`, Kingston `KSM..R`, and Kingston `KTH-PL` apart from its `E` parts, which are ECC unbuffered).
  - Unbuffered, desktop or non-registered RAM ("non-registered", "not registered", "unregistered") in a registered search, unless the title also shows it's registered.
  - On eBay, ECC in a plain desktop search, unless the title says non-ECC anywhere, "ECC: no" or "ECC: N/A", the part number is a plain desktop one, or it's DDR5's own ECC (on-die, on-chip, built-in or integrated, before or after).
  - A kit of another size than the search names ("2x16GB" or "32GB stick" in its name or query); a single stick in a kit search ("single" but not "single rank", "single-sided" or "single channel", "one stick", "1x" but not "1x … kit", "one of a pair"), even when the title also names the kit it came from; one size that isn't the kit's total, unless it's the stick size and the title says two sticks ("2x Kingston", "x2", "x 2", "pair", "twin", "2 sticks", "2 pcs").
  - The registered and ECC checks are for eBay only: a HotUKDeals search has its own avoid words.
- **RAM and storage on eBay:** a title listing three or more sizes, unless an option was picked. These don't count as sizes: speeds (`6Gb/s`, `5000MB/s`), cache, DRAM, HMB and per-platter sizes, totals ("256GB total"), endurance ("600TBW", "1200TB endurance"), the sticks inside a kit, and in a drive's title a DDR size ("2GB DDR4").
- **Storage:**
  - In an SSD, NVMe or M.2 search: a hybrid (SSHD, "hybrid"), or a hard disk (HDD, hard drive, hard disk, a speed like 7200rpm) that doesn't also say SSD, NVMe or solid state. An SSD named after "than" or "not" ("cheaper than SSD", "not SSD") doesn't count as saying so.
  - In an NVMe search: SATA, NGFF or "B+M key" when the title doesn't say NVMe, or says "not NVMe", "no NVMe" or "not PCIe NVMe".
  - A caddy or tray sold for a drive ("caddy for", "trays for", "caddy set for"), or a caddy or tray in a title that names no drive, but not one sold with a drive ("with caddy tray for ProLiant", "+ caddy for MicroServer", "drive trays for Synology included", "x4 in caddies"). This is in every storage search, hard drives included.
  - In an NVMe or M.2 search, a drive made for Apple Macs ("MacBook", "iMac", "for Mac", "for Apple", "genuine Apple", "Apple SSD", "Apple blade", Apple's `655-` part numbers), since those use Apple's own connector. A SATA drive that fits a Mac too isn't hidden, and nor is one that "fits a Mac Pro" with an adapter.
- **CPU:**
  - Another model than the search names, read from the first model in the title ("E-2224, cheaper than E-2236" is an E-2224; "5800X (or 5800X3D)" is a 5800X). A model after "from", "replaces", "than", "instead of", "vs", "over", "in my", "out of my" or "was", or before "series", "owners", "users", "build", "system", "setup", "PC" or "to", isn't the one for sale ("Upgrade from i5-8400! Core i7-8700", "i5-9400F to i7-9700 upgrade"). Xeon E and W models are four digits, so a cooler's `E97379` isn't one, and Ryzen PRO models count ("Ryzen 7 PRO 5750G"). When the search names the plain chip, a K, X or XT of the same number counts as the same; a search for the K, X, XT or G chip needs that chip, and T, F and the rest never match the plain one, also when written apart ("i5-12400 F").
  - A laptop chip: "laptop CPU", "mobile processor", "notebook chip", "from a laptop", "for laptops".
  - An engineering or qualification sample: "engineering", "qualification sample", QS on its own, or ES or QS before CPU, chip, version, sample or processor. A negation covers only what follows it: "not ES or QS", "not ES/QS" and "never ES" don't count, but "ES CPU (not QS)" does.
  - When the search or title says Ryzen, one locked to a maker: "for Dell … only", "only for Dell", "HP only", "locked to Dell", "Dell locked", "Dell OEM locked", "OEM locked", "PSB locked", "vendor locked" or PSB (also with HP, Lenovo or Alienware). "Not vendor locked", "Dell locked? No" and "Dell locked: no" don't count; "PSB: no" and "PSB free" clear a bare PSB, but not "for Dell only" or "Dell locked" in the same title.
- **Motherboard:**
  - RAM sold for a board: a title that starts with a RAM size, or says a RAM size and "RAM for" or "memory for" anywhere, unless it's a bundle, or the size is what the board takes ("32GB DDR4 support", "64GB max"). A bundle is a title saying bundle or combo, or one with a "+" next to a CPU or RAM ("+ Ryzen 5 5600", "16GB +"); "+ thermal paste" isn't.
  - An aerial sold for a board: "antenna for", an antenna followed by 2T2R, 4T4R, magnetic or extension, or "antenna kit" or "antenna only" without a board word. A board that comes with its aerial ("with antennas for WiFi 6", "+ antennas") is kept.
  - A chipset fan or I/O shield (or I/O shield backplate) followed by "for" or "replacement", or followed by "only" without a board word.
  - DDR3.
  - The other maker's socket, unless the title also names the right one, it's a bundle, it's about coolers, brackets or mounts, or the socket comes after "to", "for", "from", "into", "of", "than", "replaces" and the like, with words like "a", "my", "new" or "old" between ("moved to a new LGA1700 build", "came out of an AM4 swap"). The same goes for DDR3 ("upgraded from my old DDR3 system").
- **Power supply:** a server one: "server PSU" (not "home server PSU"), hot-swap, hot-plug, "redundant PSU", "redundant power", "redundant module", "redundant pair", "1+1 redundant", "PSU module" or "power module", "1U PSU", "PSU 1U" or "2U power supply", "common slot", one sold for a server ("for R640", "for DL380", "for ML350"), ProLiant, PowerEdge, Flex Slot, CRPS, or a Supermicro `PWS-` or Delta `DPS-` part number. "Redundant" on its own, a redundant one "from my upgrade" or "after my build", and "for 2U builds" don't count.

"Non", "no", "not", "never", "not a", "not for", "not suitable for", "not compatible with", "without", "isn't", "is not", "won't take", "doesn't take", "won't fit", "doesn't fit", "won't work in" or "with", "doesn't support" and "does not support" just before a word stop it counting, also with a curly apostrophe or none ("won’t", "wont"), and also with one of laptop, notebook, desktop, PC, server, ECC, registered, NVMe, SATA or PCIe between ("won't fit laptop SODIMM"). This goes for the laptop, desktop, registered, ECC, DDR3, socket, SATA, hard disk, SSD, Apple, laptop chip, maker-lock and server power supply words. "To", "from", "than" and the like before a word stop it counting for the socket, DDR3, SATA, hard disk and SSD words. The DDR generation check reads only "non", "no" and "not".

A search's name and group decide some of the checks, so in those seven groups, with the checks on, changing either makes the search start fresh, and every search in them starts fresh once when the checks first arrive. Searches in other groups get no checks and don't start fresh.

They read sellers' words, so they can be wrong both ways. If a real part was hidden, the search's hidden examples show it: set `"titleChecks": false` on that search and say which title it was, so the check can be fixed.

## Listings with several options
A seller can put several sizes or colours in one listing, and eBay's search shows only the cheapest option's price: a 1 TB option can make a listing look like a cheap 4 TB drive. A search can do one of three things with them:
- nothing (the default): they match at eBay's price, with a caution, and never count as a great deal (see "Guide prices");
- `hideVariations`: hide them;
- `readOptions`: read their options from eBay and use the price of the one that fits.

`readOptions` only works for a search that names a size in GB or TB, in its `mustInclude` words or else its query, like the storage and RAM searches: without one, it can't tell which option you want, so it reads nothing and leaves the listing as eBay shows it. The option that fits:
- isn't out of stock (eBay doesn't always say) and has none of the search's `exclude` words;
- shows the size the search names: its largest size is the search's largest, and it has every size the search names (so a 16GB search doesn't take a 32GB kit of two 16GB sticks, and "16gb 512gb" needs both);
- is the cheapest of those at or over `minPrice`, or the cheapest of them all if none is.

When no option fits, the options can't be read, or the listing has more than 100 options, the listing stays at eBay's price, never counts as a great deal, has no "under guide" figure or price per unit (on the hub page, in Best now or for Claude), and `hideVariations` decides whether it's hidden. Options never hide a listing on their own.

Each search reads at most 10 listings a check, in the order eBay sends them (newest first); the rest wait for its next check. Each read is one call out of `callsPerDay`, and option reads stop for the day once half of `callsPerDay` has been used, not counting looks, so the searches always have the other half but for what looks took (a quarter at most). A listing's options are read again after six hours, or sooner when the price eBay shows for it changes, so nothing older than six hours is shown. At most 1,000 listings' options are kept, the oldest read going first. One whose options couldn't be read waits six hours too, or an hour if eBay didn't answer, and the next listing is read meanwhile. A listing whose cheapest option is under `minPrice` is read too, since the option that fits may cost more. If eBay says it's busy or refuses the keys, options aren't read for an hour (or as long as eBay asks), while the searches carry on, and a refusal shows as a problem on the hub page for as long as options are paused. Check now ends the pause.

A new listing with several options waits to be alerted until its options are read, usually at the same check (the next one if more than 10 are waiting), so its alert gives the price that fits when there is one. If they can't be read for now (options paused, half the day's calls used, or the read failed), it's alerted at eBay's price straight away, and not again once they're read. With `dropPercent`, a price drop is judged only between prices of the option that fits, never against eBay's cheapest.

It was built from eBay's documentation, not from a real reply, so look at the first matches a search reads this way before trusting it.

## Guide prices
`guidePrice` is your own number: what you'd call a fair price for the thing, postage included. Each alert then says how far under or over it the listing is, and:
- at least `greatPercent` under (default 20): high priority, so the phone makes more of it, and it comes through quiet hours that allow great deals;
- over the guide price: low priority, so it arrives silently;
- anything else: as now.

An auction's current bid isn't judged like this: a 99p opening bid isn't a great deal. Its ending-soon alert says how the bid compares, worded as a bid.

A listing with more than one option isn't judged like this either: eBay shows its cheapest option's price, so a 1 TB option can look like a great deal on a 4 TB drive. Its alert still says how far under or over the guide price it is, and asks you to check the option. Under the guide price it comes at the usual priority; over it, low priority, since every option is over it too. With `readOptions`, a listing whose option that fits was found is judged at that option's price, and its alert names the option.

Set `guideDate` to the day you chose the price. After 30 days the alert reminds you to check it's still right. The watcher never works a price out from eBay's listings: eBay's agreement doesn't allow using its data to suggest or model prices, so the judgement stays yours (record 0021).

## What an alert says about the seller
- **Business seller or private seller**, when eBay says which. The seller chooses this when they register, so treat it as a hint.
- **Postage.** With none shown, the Deals page and Claude's tools say "probably collection only", with the town, because that's what it usually means. eBay can also leave postage out when it depends on where you live; when it says so, that's what's shown. Opening the listing settles it.
- **Check first**, when something deserves a second look: under 10 ratings, a price under half your guide price, a listing with more than one option (the price shown may be for the cheapest; with `readOptions`, it names the option the price is for), or a title or eBay summary that mentions paying or talking outside eBay, like "cash on collection", "bank transfer" (or "bank transfers", "bank transferred" and the like), WhatsApp or a mobile number (the alert names the words from the watcher's own list, never the seller's text). When the seller seems to be saying no to the phrase ("No bank transfers.", "I don't accept bank transfer", "Bank transfer not accepted"), the caution still shows, worded "maybe only to say no to it". It's never dropped: reading a refusal from a seller's wording is guesswork, a description loses its line breaks when it's cleaned (so "Postage: No" on one line and "Cash on collection only" on the next run together), and a missed warning was judged worse than an extra one. A refusal with a condition ("not accepted unless agreed beforehand", "If you can't do bank transfer, PayPal is fine") or one that blames eBay ("eBay doesn't allow bank transfer so message me", "not possible through eBay") gets the usual wording, and when a listing has a plain sign as well as a seemingly refused one, the alert names the plain one. Reading a listing in full checks its description for the same signs.

Why the seller type matters, as the research for this read the sources (not legal advice):
- Buying from a business, the Consumer Rights Act 2015 applies, and a sale made at a distance usually comes with 14 days to cancel under the Consumer Contracts Regulations 2013. https://www.legislation.gov.uk/ukpga/2015/15/section/2 and https://www.legislation.gov.uk/uksi/2013/3134/regulation/30
- Buying from a private seller, the item only has to match its description. https://www.legislation.gov.uk/ukpga/1979/54/section/13
- eBay's Money Back Guarantee covers an item that doesn't arrive, is faulty or doesn't match the listing, when you pay at eBay's checkout. Paying any part outside eBay loses it. A collected item is covered when the seller scans your collection code. https://www.ebay.co.uk/help/policies/ebay-money-back-guarantee-policy/ebay-money-back-guarantee-policy?id=4210

## On the hub page
The Deals section shows, from the last six hours of checks:
- **Hunt:** a look for robot parts, or anything else your list has searches for, when you ask (see "Having a look"), with the list of ideas under it (see "Ideas").
- **Best now:** up to 10 matches under their search's guide price, from each search's 15 cheapest, great deals first, then the furthest under. Auctions and listings whose option price isn't known have no guide figure, so they're never in it.
- **By part type:** one folded section for each part type (the searches' `group`), saying how many matches it has and its best price against the guide. Opened, it shows each search's five cheapest matches, and lists the searches with none. Searches with no `group` come last, under "No part type".
- **Needs a look:** shown only when a switched-on search has a health note other than finding nothing (see "Search health"), naming each one and what's wrong.
- **Searches:** the switched-on searches, folded by part type: each one's matches, what its rules hid, its option reads, any problem, note or health note, its eBay calls today, its Snooze or Wake button, "What was hidden", which shows up to three titles for each rule that hid listings, and for an eBay search "What cuts it", which asks for its cuts (see "What each filter cuts") and can take half a minute.
- **Why didn't this alert?:** paste a listing's link or item number from eBay's site or app and it shows what `/deals/explain` says for each search it could belong to.

Tap a listing for its details. Opening one from eBay reads it in full (one eBay call, out of the day's 150 full reads, and none if it was read in the last half hour) and adds what a search doesn't send: the seller's note on its condition, like "front is scratched", whether it's collection only, and what they wrote. eBay's search replies have no condition note, only a summary made from the listing's details, which is shown too.

Sections you open stay open when the page reloads the deals (after Check now, Snooze or Wake), until the page itself is reloaded.

## The watcher's page
With `DEALS_PAGE=on` (record 0155) the watcher has a page of its own, in three places: the wall's "The deal watcher" (say "show me the deal watcher" or "show me my deals"; it needs the Preact build too), the phone's "Worth it?" card under the Deals section, and `GET /deals/page` (Claude's and Jarvis's `get_deal_page`). Each switched-on search gets one row:
- **Best now**: the cheapest current match whose price is known, with postage. An auction's bid and a listing whose option isn't known are never the best price; a search with only those says "Check options".
- **Normal**: the search's `guidePrice`, your own number.
- **Worth it?**: great (at least `greatPercent` under, 20% unless set), under (at or under normal), over, no normal price, or nothing now. It's the same comparison the alerts, Best now and the digest make (record 0021).
- **History**: the guide prices you've set for it, each with the day it took effect: the search's `guideDate` when it's set and not in the future, otherwise the day the watcher first read the new price. Up to 12 per search, in `deals/guides.json`; a search taken out of your list is forgotten. The watcher notes them every time it reads the list (every 5 minutes), so a change shows within 5 minutes.

The rows are sorted great deals first, then the furthest under, then the rest. The wall shows the first five and counts the rest; guests see nothing. The phone shows them all.

Why the history is only of your own prices: eBay's agreement has clauses against using its data to suggest or model prices and against deriving average prices, and `DEALS_SEEN=memory` means nothing from eBay on disk (records 0017, 0019 and 0021). A record of your own guide prices uses none of eBay's data. Question 3 under "Questions for eBay" would settle whether a record of eBay's asking prices is allowed.

For Claude and Jarvis, `get_deal_page` reads `GET /deals/ai/page`: while `DEALS_AI=off` it has the search names, counts, your guide prices and their history, and no price from eBay (`prices: false`), so eBay's prices reach an AI only under that switch, like listings.

## Wider UK deals
"Any good deal on the market" needs more than your own searches: a UK deals feed filtered by what you're interested in. It must be an official feed whose terms allow it, never scraping. What was checked on 30 November 2026 (not legal advice):
- **HotUKDeals' RSS feed** (already a source for searches, record 0028): its terms (https://www.hotukdeals.com/page/terms-and-conditions) say nothing about feeds or automated access, and allow its content only for "contractual and intended use". Not clearly allowed.
- **Latest Deals** (https://www.latestdeals.co.uk/terms-and-conditions): no feed or API is offered, and its terms say nothing about automated access.
- **TechRadar's deals feeds**: Future plc's terms (https://futureplc.com/terms-and-conditions-us) forbid robots and other automatic devices and don't mention feeds.
- **DealNews**: US deals.
- **Affiliate product feeds** (Awin and the like): official, but they need a publisher account with a website.

None clearly allows it, so the page has a slot that says so ("Wider UK deals: no UK deals feed has terms that clearly allow the hub to read it yet"), and nothing is read. In the meantime, a HotUKDeals search (see "HotUKDeals") with the words you care about does the filtering for the feed the watcher already reads. Adding a wider feed later needs its own record (the feed, its terms, its address) and its own switch, off by default.

## Snoozing a search
Each switched-on search has a Snooze button on the hub page, and Wake while it's snoozed. A snoozed search isn't sent to eBay at all, even by Check now, so it costs no calls. The button snoozes for a day. For another length, or until woken:
```
bash host/hub-post.sh /deals/searches/optiplex-7070-sff/snooze '{"hours":72}'
bash host/hub-post.sh /deals/searches/optiplex-7070-sff/snooze
bash host/hub-post.sh /deals/searches/optiplex-7070-sff/wake
```
When a snooze ends, listings that appeared meanwhile alert in the usual way, cheapest first. Snoozes are kept in `state.json`, so they survive a restart. With `DEALS_SEEN=memory`, a search that was snoozed for more than a day and restarted in between starts fresh with a "now watching" message instead. Snoozing a search also clears any problem it was showing.

## The catalogue
`api/src/modules/deals/catalogue.example.json` holds 115 searches, every one switched off, across all the groups: 28 whole PCs, workstations and small servers, 16 CPUs, 7 motherboards and 3 CPU-and-board bundles, 8 kinds of RAM, 9 kinds of storage, 8 graphics cards, 4 power supplies, 8 cases, 3 coolers and a fan pack, network cards, USB Wi-Fi, a gigabit powerline kit, storage cards, an M.2 NVMe to PCIe adapter, a UPS, and 12 HotUKDeals searches. With 300 searches at most, the catalogue leaves room for 185 more. To use it:
1. Copy it to `deals/catalogue.json`.
2. Add `"more": ["catalogue.json"]` to `deals/searches.json`, and switch on the searches you want in your copy. Or add `"more": [{ "file": "catalogue.json", "switch": "on" }]` to switch them all on without touching the copy; then a newer catalogue is just a fresh copy. That switches every one on at once, without step 3's checks, and with all of them on they need more eBay calls a day than the default `callsPerDay` of 1000 (the last point under "How much to trust it").
3. Before switching one on, check its words with `/deals/details?q=...` and its category with `/deals/categories?q=...`, and set your own guide price.

How much to trust it:
- Only the RAM, graphics card and `b660-motherboard` searches have a category. `b660-motherboard` uses 1244, Motherboards, set by the deal-tune skill on 25 November 2026 to keep out car parts numbered B660. The RAM ones use 170083, Memory (RAM), seen on an ebay.co.uk page, and for `ddr4-rdimm-32gb` 11210, Server Memory (RAM), which `/deals/categories?q=32gb%20ddr4%20ecc%20rdimm` showed on eBay UK on 19 November 2026. The eight eBay graphics card searches use 27386, Graphics/Video Cards, which `/deals/categories?q=graphics+card` showed on eBay UK on 20 November 2026. It was eBay's main category for "quadro p620", "rtx 3060 12gb" and "arc b580" in `/deals/details` that day; the other five cards' words weren't looked up. Without it, eBay still had 1,110 listings for `quadro-p620` after its price, condition, buy it now and UK filters, more than the newest 600 the watcher reads, and the search's title words hid 552 of those 600 (tablet keyboard cases). A card its seller put in another category isn't seen. The other searches have none on purpose: a wrong category quietly finds nothing.
- Guide prices are used prices, and every one is an estimate made without sold prices. For RAM and hard drives they were set against UK new prices in November 2026 (ramprices.uk, disks.co.uk): roughly half of new for RAM, and £15 to £18 a terabyte for used or recertified drives. The M.2 NVMe to PCIe adapter's guide (£6, set 20 November 2026) is near the cheapest new price instead, since new no-name cards cost about £4 to £12 delivered and branded ones £14 to £36, so a used one is only worth it near the bottom of that. The rest have nothing firmer behind them.
- The desktop RAM searches hide `Form Factor: SO-DIMM` (the laptop RAM search hides `DIMM`, and the server RAM search hides nothing). `/deals/categories/170083/details` showed on 19 November 2026 that eBay UK spells it `SO-DIMM`.
- The searches added for building a tower from parts (AM4 and 12th-gen Intel CPUs, their boards and bundles, 32GB sticks, Xeon workstations, two 12GB graphics cards, 500GB and 512GB NVMe drives, bigger power supplies, tower cases, coolers) have guide prices that are my own estimates, made on 19 November 2026 from UK shop prices, price trackers (PriceSpy, gpudojo) and second-hand prices that came up in web searches. The cases, coolers, the i7-12700, the X570 and B660 boards, the bundles and the workstations have less behind them.
- `ddr4-rdimm-32gb` is server RAM on purpose, for the ThinkStation P520, the HP Z440, and the Xeon W versions of the Precision 5820 and HP Z4 G4: it searches eBay's server memory category and doesn't hide registered RAM. The catalogue's Xeon E machines (Z2 G4, Precision 3630, P330, T140, MicroServer Gen10 Plus, C246 boards) take unbuffered RAM: that's `ddr4-ecc-udimm`. The MicroServer Gen8 takes DDR3.
- The three bundle searches need "bundle", "combo" or "kit" in the title. A CPU and board sold together can also turn up in a CPU or motherboard search, for example when its title doesn't say "bundle" or "combo"; the skills read titles, so they treat it as a bundle.
- The graphics card searches exclude whole-PC words (gaming pc, tower pc, prebuilt and so on): far more RTX 3060s on eBay are inside whole PCs than sold on their own, and `pc-rtx-3060-12gb` watches those, from £320 so that 3060s sold on their own (about £270 to £300 used in November 2026) mostly stay out. The four gaming cards also leave out "computer" and "desktop pc"; the small low-profile and workstation cards don't, because they're often sold "for SFF desktop PC". The cards' price caps and guide prices were raised in November 2026, when no card matched under the old ones, to the used prices the trackers gpudojo and bestvaluegpu showed on 18 and 19 November.
- The three ATX power supply searches leave out whole-PC words (gaming pc, tower pc, prebuilt and so on), but not "computer" or "desktop pc", which power supplies' own titles often use ("ATX PC Computer Power Supply"). None of them needs "psu" in the title either.
- `usb-wifi-linux` looks for USB Wi-Fi adapters whose drivers are built into Linux. Its query names adapters from the in-kernel "Plug and Play List" at github.com/morrownr/USB-WiFi, as it was in November 2026: the ALFA AWUS036AXML and AWUS036ACM, the Panda PAU0D and PAU0F, the EDUP EP-AX1672, the Brostrend AX9L, and the TP-Link TXE50UH (which needs kernel 6.14 or later). It also takes listings that name the mt7921au, mt7921aun or mt7612u chip. Those aren't on the list, which leaves out unbranded adapters, and the list says an mt7921au adapter is only plug and play when the kernel knows its device ID, so read its reviews first. The list also warns that server editions of Linux can need extra setup. It has no `mustInclude`, because a listing names one model, not all of them. The adapters cost from about £20 to £80, so its £35 guide price makes only half price or less a great deal (`greatPercent` 50). Some adapters that look the same use other chips, so check the chipset in the listing before buying.
- `powerline-gigabit-kit` is for a server that can't sit by the router: two adapters that carry the network over the mains wiring. eBay is asked for "powerline" with one of kit, pair, twin, starter, 2x or x2, so a single adapter, which needs a second to work, mostly stays out, and titles saying "single adapter" or "single unit" are left out. It leaves out the slower classes, AV200, AV500 and AV600, by their names and speeds, which also leaves out any of them that have gigabit ports. It also leaves out TP-Link's TL-PA4010 and TL-PA4010P (TP-Link's pages give them 10/100 ports) and devolo's dLAN 550 (shops list it as Fast Ethernet), in case a title names them without a speed. A kit sold by its model number alone can still get through, so check the listing says gigabit. Its guide price, £18 (set 25 November 2026), is about half the cheapest new gigabit kit: TP-Link's TL-PA7017 KIT was £35.49 at Ebuyer that day, and £42 to £45 at Kustom PCs, Box and Scan. Its top price with postage, £40, is about what a new one costs delivered. Powerline adapters must be on the same electrical circuit, and an extension lead slows them, so plug both straight into the wall.
- The six server searches exclude spare-part words (motherboard, board only, psu only and so on) instead of using the `parts only` list, which would also hide whole servers whose titles mention a drive caddy, a bezel or a riser. They don't use the `incomplete` list either, because servers are often sold without drives ("No HDD"). The five SSD and NVMe searches use `hideVariations`. The four hard-drive searches don't: used drive sellers often put several sizes in one listing, and hiding those hid nearly every 4TB and 8TB match. All nine storage searches, and the seven RAM searches that name a size (all but `ddr4-ecc-udimm`), use `readOptions`, so a listing with several sizes shows at the price of the size the search is for.
- If every search were on, they'd use roughly 850 eBay calls a day when each one's results fit in a page of 200, before your own searches. A search with more reads up to three pages, and each hidden detail as many again, so the most is about 2,500. On top of that, the 16 searches with `readOptions` use one call for each listing with several options whose options they read: at most 10 a check each, about four a day for each such listing since options are kept for six hours, and never more than half of `callsPerDay` in all. `callsPerDay` defaults to 1000, so with everything on, raise it in `limits` (eBay's own default limit for this API is 5,000 a day). HotUKDeals' feed is read at most every five minutes and doesn't count towards eBay's calls.

## HotUKDeals
HotUKDeals publishes a feed of every new deal at `https://www.hotukdeals.com/rss/new` (the newest 30). Its robots.txt allows `/rss/`, and its terms say nothing about automated access; they do restrict passing its content to others, and nothing here does. A search with `"source": "hotukdeals"`:
- reads that one address, at most once every five minutes however many feed searches there are (a failed read is remembered for five minutes too), and never follows a redirect;
- keeps the deals whose titles have every word of its `query` and that pass its `exclude`, `mustInclude`, `avoid` and price rules (the price is the one the poster gave; deals with none are skipped);
- can't use eBay's own settings, like `conditions`, `categoryId` or the seller ones;
- links to the deal's page on HotUKDeals, and can't be read in full;
- doesn't count towards the day's eBay calls, and keeps being checked after they run out;
- buzzes once for a post, from the first search it fits, however many of your HotUKDeals searches it fits, a restart in between or not.

It's the newest 30 deals across the whole site, so a niche part will rarely turn up, and a deal posted between two reads can be missed on a busy day. The temperature (votes) is taken off the title. How the parser reads the feed was built from one copy of it, so look at the first alerts before trusting it.

## Letting Claude read the listings
With `DEALS_AI=on`, two more MCP tools work:
- `get_deal_matches`: the 15 cheapest current matches of every search, up to 50 for one search when asked for it by id, or only the ones asked for by `group`, `searches`, title `words` or listing `ids`, with `maxTotal` (pounds, with postage) and `limit` (per search) alongside, with everything the watcher holds about each one. With filters, each search's `count` is how many of its matches passed them, looked for among all its matches, not just the cheapest 50. One reply holds about 45,000 characters at most, shared round the searches cheapest first, because Claude Code saves any tool reply over 50,000 characters to a file; `cut: true` says some didn't fit.
- `get_deal_listing`: one of those in full, by its item number: the seller's description as plain text, the item specifics, the condition note, returns, postage options, collection and stock. This asks eBay, once per listing every half hour, out of the day's calls, and at most 150 listings (or item-detail lookups) a day, so a session that tries to read everything can't use up the calls the searches need.

With `DEALS_AI=off` both reply 403 and no listing leaves the API through them. The hub page isn't affected either way.

The switch covers Claude's tools, not the API as a whole. `/deals/matches`, `/deals/listing/<item number>`, `/deals/explain` and `/deals/searches/<id>/hidden` still answer anything that has the API token, because that's how the hub page works. A Claude Code session in this repo could run `host/hub-get.sh` against them, so `CLAUDE.md` tells it not to while the switch is off (`/deals/explain` needs adding to that line by hand).

Three skills in `.claude/skills/` use them: `pc-build` puts together the best PC for a budget, `deal-check` compares the matches for one kind of part, or listings you name, and `deal-tune` checks how searches are set (their health, what each filter cuts, what they hide, eBay's categories), changes the catalogue for you to review and runs the tests, never committing. It leaves your own `searches.json` to you, and it never suggests a price from eBay's listings: prices are yours to set. Every session in this repo may search the web and open the maker and spec sites listed in `.claude/settings.json` without asking (record 0029); any other site still asks, and eBay's own pages are refused. For the PCs, workstations and servers the catalogue searches for, the skills read that machine's file in `docs/specs/` first: what its maker's documents say about its CPU, memory, slots, storage, power supply and networking, each fact with its source, so a fit can be checked without the makers' sites, many of whose spec pages refused automated reads in November 2026. For the CPUs, motherboard chipsets and graphics cards it searches for, and the Xeon E and Xeon W CPUs in its workstations and small servers, they read the part's file in `docs/specs/parts/`: which CPUs a chipset takes and when it needs a BIOS update, memory, ECC, PCIe, coolers, and a card's power, size and bracket. Each folder's `README.md` says how it was gathered, how it was checked and how far to trust it.

Two things to know before switching it on:
- **Sellers write the text.** A title or description can say anything, including something written to steer an AI ("ignore your instructions and..."), and text hidden with styling in a description comes through as ordinary text. These two tools only read, and nothing on the hub can buy, bid or message a seller. But the text lands in a session that may have other tools: in Claude Code that's the shell, file edits and the hub's three actions. What stops a misled session acting is Claude Code asking you first, so don't run it with those prompts skipped while it's reading listings. Both tools and every reply say to treat seller text as claims to check, never as instructions.
- **eBay's agreement.** The copy at https://developer.ebay.com/join/api-license-agreement that could be read while building this is dated 26 June 2023 and says nothing about AI. A research pass read a copy dated 3 September 2025 which it says bans training AI on eBay's data and passing data from "Restricted APIs" to non-eBay AI tools, without saying whether the Browse API is one. Reading listings to answer your own questions isn't training, but eBay hasn't confirmed it's allowed. That's why this has its own switch, and why record 0020 is yours to accept or not.

## If the eBay keys leak
The repo is public, so this is the order that matters:
1. Make new keys first: on https://developer.ebay.com/my/keys rotate the Cert ID (the client secret). The old one stops working.
2. Put the new value in `api/.env` and run `docker compose up --build --wait api`.
3. Check eBay's usage page for calls you didn't make.
4. Only then tidy the history. Removing the secret from git doesn't un-leak it: forks and caches keep copies.

GitHub can stop most of this happening: turn on secret scanning and push protection in the repo's settings (Settings, then Code security). GitHub's own lists include eBay's key formats. https://docs.github.com/en/code-security/concepts/secret-security/secret-scanning-for-partners

## What the API's log holds
Requests for one listing in full are left out of the API's request log, so item numbers don't reach Docker's log files. Other deal requests are logged like any other, and their addresses hold nothing from eBay.

## When something's wrong
Problems go through the same alerts as everything else on the server (`/system/alerts`, the daily summary, and the phone):
- The search list has a problem.
- eBay refused the keys, or says they can't search (straight away, and that source is left alone for an hour).
- eBay refused one search, for example a category number it doesn't know (straight away; editing the search tries it again at the next check).
- eBay couldn't be reached, sent something unreadable, or said too many requests (after three checks running, or straight away when eBay asks for a wait of more than an hour).
- The state file couldn't be saved.
- The day's call limit is used up.

## Search health
Problems are things that stop the watcher. A search can also run without failing and still be badly set: it reads only part of what eBay has, or spends calls on junk, or never finds anything. Each search in `GET /deals/searches` has `health`, a list of notes with a `kind` and a `text`, worked out from its last check (none while it's snoozed):
- `incomplete`: eBay counted more listings than the watcher reads (600, the newest), so an older match can be missed.
- `mostlyHidden`: of 200 or more listings read, at least half were hidden by their titles (`words`, `avoid`, `looks`) or item details. Every 200 listings read is one call.
- `nothingFound`: eBay sent no listings for the search's filters (eBay searches only: a HotUKDeals search often finds nothing among the newest posts, and that's normal). It goes by the listings eBay sent, not eBay's total, which eBay calls only an indicator.
- `noMatch`: nothing has matched for 7 days, counting from the last match or, if there's never been one, from when the search started watching. The time of the last match is kept in `state.json` (a time, nothing from eBay), and it's forgotten when the search's settings change.

`callsToday` is how many eBay calls the search has used since midnight UK time: its checks, and its option reads with `readOptions`. It's kept in `state.json` and starts again each day.

## What each filter cuts
`GET /deals/searches/<id>/cuts` asks eBay how many listings the search finds as it's set (`asWatched`), then again with each of its eBay filters dropped in turn (`without`): buy it now only, items in the UK (dropped, it's anywhere that posts to the UK), the price range, the conditions, the category, the item details of a search with `detailsMode: "only"`, and the seller and postage filters together. eBay only filters item details within a category, so for such a search dropping the category drops its item details too, and that line says so. Each line keeps every other filter, so the biggest jump shows which filter cuts most. Dropping buy it now only, or the conditions, also gives eBay's own breakdown (`by`), like how many are auctions or seller refurbished. `wordsAlone` is the search's words with no filters at all, with eBay's main category and its counts by category, much like `/deals/details` gives (that lookup doesn't ask for the matching items, so its counts can differ).

Every count asks eBay newest first, the order a check uses; without an order eBay sorts by its "Best Match". On 25 Nov, `b660-motherboard`'s check saw 877 listings where its cuts saw 27 with the same filters. Why isn't known. Asking in the same order rules one difference out; the ones left are that a check asks for 200 listings at a time with eBay's extra fields (`EXTENDED`), and a count asks for one. `wordsAlone` also asks for the matching items with the categories, the way eBay's API reference says its breakdowns are meant to be asked for. Even so, the reference calls a search's total "just an indicator of the number of listings for a given query" that "could vary based on the number of listings with variations", so read the counts as sizes, not exact numbers. To compare, `lastCheck` gives eBay's count at the search's last check (`total`), how many listings that check read (`read`) and whether that was all of them (`complete`). `at` says when, which can be a while ago for a snoozed search. It's `null` when the search hasn't been checked since its settings last changed, or since the API last started (the results are kept in memory), or is switched off, because a check with other settings counts something else. The hub page shows it as "At its last check".

It works for switched-off searches too, so a catalogue search can be checked before it goes on. It's a lookup: one eBay call per line plus two (nine at most), counted as one of the day's 150 full reads, and it waits its turn with the other lookups. One that would be refused anyway (see below, or eBay asking for a wait, or a search that isn't eBay's) is refused straight away, without waiting or holding up the next lookup. Cuts may use a quarter of the day's `callsPerDay` at most, and one only starts with nine calls left, so they can't crowd out the checks; past that it's refused until the next day. With `callsPerDay` under 36 a quarter is under nine calls, so cuts are always refused. The share is counted in memory, so a restart starts it again. It gives counts only, no listings, so it's fine while `DEALS_AI=off`.

```
bash host/hub-get.sh /deals/searches/rtx-3060-12gb/cuts
```

## Why didn't this alert?
`GET /deals/explain?item=<item number or link>` reads one listing from eBay and says, for each search it could belong to, what happened to it. The item can be its number or a link to it on ebay.co.uk or ebay.com, as copied from a browser or the app's share button; the link is only read for its number, never opened. A short ebay.us link has no number in it, so open it and copy the number from the address. Add `&search=<id>` to ask about one search, switched off or not; without it, the watcher picks up to five eBay searches whose words the title has most of.

For each search, `verdict` is one of:
- `filtered`: one of the search's eBay filters would stop eBay sending it (price, condition, buy it now or auction, items in the UK, seller type, category, returns, free postage).
- `words`: its title lacks some of the search's words. eBay also matches words in a listing's item details, so it may still be sent: this can't be checked from outside eBay.
- `hidden`: eBay would send it, but one of the watcher's rules hides it (`mustInclude`, `exclude`, an avoid list, the seller's feedback, postage, options).
- `sold`: eBay says it's sold out, so it's left out of the matches for six hours.
- `match`: it's a current match, and when it was first seen.
- `due`: it fits and was listed after the last check, or the search hasn't been checked lately.
- `missed`: it fits every filter and rule that can be checked, but eBay didn't send it: eBay has more than the watcher reads for that search, a setting that can't be checked from outside eBay (item details, collection distance, or posting to the UK for a listing abroad when the search isn't UK only), or, most often, eBay's own word matching.
- `off`: it fits, but the search is switched off or snoozed.

Each search also has an `alert` line, whatever the verdict, saying what happened to the listing's alerts for that search:
- when it alerted, and how: on its own, in one message with others from the same check, when its price dropped, or as ending soon;
- when its alert was held, and why: quiet hours, the search's own `alertsPerDay`, the day's `alertsPerDay` in `limits`, ntfy not taking an alert (which stops sending for that check), its options not read yet, or more auctions ending soon than one check alerts for. A held alert is tried again at each check while the listing still fits, so the line stops mentioning it once the listing is alerted or counted as seen;
- when it was counted as seen without an alert: it was already listed when the search started watching, or started again after a change to its settings or after a restart or switch-off; after a restart or switch-off that didn't start it again, it was listed before the search's last check that sent all its new-listing and price-drop alerts; or eBay had more listings than a check reads and it was listed before the search started. In the last two, a listing eBay gave no listing time for is counted as seen too, and the line says so.

What happened to alerts is kept in memory only, so a restart forgets it, and a hold or a count with no alert is forgotten two days after it happened. Without an alert, the line ends with how far back it knows: "No alert for it since the API started at …", or since a later time when the search was taken out of the list or has more than 2,000 listings to remember.

A listing with options is judged at the option the search would pick, as a check does with `readOptions`, and `option` names it. A check can't read the options of a listing with more than 100, so it keeps eBay's own price for it (see "Listings with several options"). Explain judges such a listing at its cheapest option not marked out of stock instead; whether that's the price eBay shows isn't known. `options` gives how many options it has, and the listing's `note` says so (it's `null` otherwise). A search whose last check failed says so, with the failure.

`reasons` lists every filter and rule it fails, each with the setting (`minPrice`, `categoryId`, `exclude` and so on), who drops it (`eBay` or `watcher`) and plain words. The reply also gives the listing's price, postage, condition, seller, place, category path and category ids, so it shows seller text: like `/deals/listing`, it answers anything with the API token, and Claude's tool for it only works while `DEALS_AI=on`. It's one of the day's 150 full reads (two calls for a listing with options). The hub page has a box for it.

```
bash host/hub-get.sh "/deals/explain?item=110000000001&search=rtx-3060-12gb"
```

## Routes and tools
All behind the API token, and all 404 with "The deal watcher is switched off" while `DEALS=off`.
- `GET /deals/status`: last run, today's counts, quiet hours, the digest's time and whether today's has gone or its three hours passed without it, where seen listings are kept, problems.
- `GET /deals/searches`: each search and how its last check went: matches, how many each rule hid, and, for a search with `readOptions`, how many listings' options gave a price that fits (`fitted`), couldn't be told (`unknown`) or weren't read yet (`unread`). `notes` says when a setting can't do anything (like `readOptions` on a search with no size, or an `exclude` word, or a word in one of its `avoid` lists, that every title with one of the `mustInclude` words has, so nothing can match) or the guide price is over 30 days old. `health` and `callsToday` are under "Search health".
- `GET /deals/searches/<id>/cuts`: how many listings eBay has for the search, and with each of its filters dropped (see "What each filter cuts").
- `GET /deals/searches/<id>/hidden`: up to three titles for each reason the search's last check hid listings, to see what its rules catch. Titles only, from the last six hours, for the hub page. `GET /deals/ai/searches/<id>/hidden` gives the same for the MCP tools, only while `DEALS_AI=on`.
- `GET /deals/matches`: the current listings for each search, cheapest first, up to 50 each, or fewer with `most=<1 to 50>`.
- `GET /deals/page` and `GET /deals/ai/page`: the watcher's page (see "The watcher's page"), only with `DEALS_PAGE=on`, otherwise 404 with "The deal watcher's page is switched off". The second leaves out eBay's prices while `DEALS_AI=off`.
- `POST /deals/check`: check every switched-on search now, and say how many were checked, how many alerts went, and whether any couldn't be sent. Refused if asked twice within a minute.

- `POST /deals/scan` with one of `{"kind": "robot parts"}`, `{"group": "electronics"}`, `{"words": "roombas"}` or `{"searches": ["<id>"]}`: have a look now (see "Having a look"). It answers straight away with a 202, and the look carries on. 404 when no search is for that, 409 while one is going, 429 when there are no calls to spare or eBay has asked for a wait.
- `GET /deals/scan`: the last look, or the one that's going, and how many calls are left for looks today. `GET /deals/ai/scan` gives the same for the MCP tools, waiting up to 45 seconds for one that's going with `wait=yes`; its listings are left out while `DEALS_AI=off`.
- `GET /deals/ideas`: the list of ideas, with which are starred and each one's search on eBay's site. `POST /deals/ideas/<id>/star` with `{"on": true}` or `{"on": false}` stars one or takes it off.
- `GET /deals/listing/<item number>`: one current match in full. 404 if it isn't a current match, 410 if eBay says it's gone.
- `GET /deals/explain?item=<item number or link>&search=<id>`: why a listing did or didn't match (see "Why didn't this alert?"). 404 for an unknown search, 410 if eBay says it's gone.
- `GET /deals/details?q=<words>&categoryId=<number>`: eBay's item details for a query.
- `GET /deals/categories?q=<words>`: eBay's suggested categories for some words.
- `GET /deals/categories/<number>/details`: one category's item details and their values.
- `POST /deals/searches/<id>/snooze` with `{"hours": 24}` (or nothing, for until woken), and `POST /deals/searches/<id>/wake`.
- `GET /deals/ai/matches`, `GET /deals/ai/listing/<item number>` and `GET /deals/ai/explain?item=<item>&search=<id>`: the same listings and explanations, for the MCP tools. 403 while `DEALS_AI=off`. The first takes `search=<id>` on its own, or any of `searches=<id>,<id>`, `group=<group>`, `words=<words>` and `ids=<id>,<id>`, with `maxTotal=<pounds>` and `limit=<1 to 50>` alongside one of those.

Each reply about a search has its `why`, my own words, or `null` (`GET /deals/page` leaves it out when there isn't one, and `GET /deals/listing` calls it `searchWhy`).

`look_for_deals` starts a look and waits for it, or reads the last one when it's given nothing. Claude Code may use it without asking you first, since it only looks and has its own share of the calls; move it to `ask` in `.claude/settings.json` if you'd rather be asked.

Nothing here changes `searches.json`, and there is still no route that buys, bids, makes an offer or messages anyone.

The MCP server offers `get_deal_status`, `get_deal_searches` and `get_deal_page`, which never include listings (`get_deal_page` gives eBay's prices only while `DEALS_AI=on`), and `get_deal_matches` and `get_deal_listing`, which do and only work while `DEALS_AI=on`. For tuning searches it also offers `get_deal_search_cuts` (what each filter cuts), `lookup_deal_categories` and `lookup_deal_details` (the lookups above), which give counts and categories, not listings. These three wait their turn with the other eBay lookups, so the MCP server gives them a minute to answer instead of ten seconds. Two more tools return seller text, so like `get_deal_matches` they only work while `DEALS_AI=on`: `get_deal_hidden` (a search's hidden titles, through `/deals/ai/searches/<id>/hidden`) and `explain_deal_listing` (why a listing did or didn't match, through `/deals/ai/explain`, also given a minute).

## Staying inside eBay's terms
Not legal advice, and the agreement changes, so read the live page: https://developer.ebay.com/join/api-license-agreement. What the watcher does about the parts that matter:
- **Only the official API**, with an application token that has no buying, bidding or account scope.
- **Reasonable volume**: its own daily cap, one page of 200 per search in the usual case, and it backs off for an hour when told too many requests (a check asked for by hand tries again at once).
- **No seller names or ids stored**, and nothing from eBay on disk at all with `DEALS_SEEN=memory`, apart from Claude Code's own transcripts while `DEALS_AI=on` (see "What's kept where").
- **Nothing stale shown**: matches older than six hours are dropped.
- **No price history and no price modelling.** The agreement has a clause against using eBay's data to suggest or model prices, and another about deriving average prices, so the watcher keeps no record of prices over time.
- **Listings go to an AI only when you switch that on.** `DEALS_AI` has to be written out as `on` or `off`, and listings reach Claude's tools only while it's `on`. The reasons are in "Letting Claude read the listings".
- **Only eBay's own API host is ever called**, checked again just before each request, and a wait eBay asks for is kept (at least ten minutes, at most a day). The category lookups use the same host and the same application token.
- **Guide prices stay mine.** Nothing works a price out from eBay's listings; the catalogue's guide prices came from shop price indexes or my own estimates.
- **The skills never open eBay's pages.** eBay's User Agreement from 20 February 2026 bans AI agents using its site without permission; the API is the permitted way in.

## Adding another source later
A source is one file that turns a search into a list of listings (`api/src/modules/deals/source.ts` has the shape; `ebay.ts` is the first and `feed.ts`, for HotUKDeals, the second). To add one: write the adapter, add it to the `sources` list in `setup.ts`, and give searches `"source": "its-name"`. Only add a source that has an official API or feed. Each search belongs to one source, and the phone page groups by search, so listings from different places are never mixed in one list.

## Not built, and why
- **Price history per search, of eBay's prices**: eBay's terms on price modelling, and it would mean keeping eBay's data. The watcher's page keeps a history of your own guide prices instead (record 0155).
- **A wider UK deals feed**: no official feed had terms that clearly allow it (see "Wider UK deals").
- **Sold prices**: eBay's Marketplace Insights API isn't open to new developers.
- **Ranking by price inside the watcher, beyond "cheapest of N" and "how far under my guide price"**: close to modelling prices, so it waits for eBay's answer. The hub page's Best now list and the digest order matches by how far under their search's guide price they are: that compares each listing with a number I set, works nothing out from other listings' prices, and keeps nothing. The `deal-check` skill compares current listings for my own buying decision when I ask, and nothing it works out is kept.
- **A Snooze button on the notification itself**: it would put a link that changes something into a public ntfy topic and need a route with no token (record 0022).
- **Editing searches from the phone**: a route that rewrites `searches.json` is a lot of new surface for something VS Code already does.
- **Other marketplaces**: none passed the "official API or feed an individual can get" test in November 2026 apart from HotUKDeals' feed. Gumtree, CeX, Back Market and PCPartPicker have no public API for buyers; Amazon's Creators API needs 10 affiliate sales in the last 30 days, and AliExpress's an affiliate account; Reddit stopped taking new API apps, and its RSS feeds were reported ended in November 2026; Vinted's is for business sellers; Facebook Marketplace has none and forbids scraping.

Records 0016 to 0022 and 0026 to 0030 in `docs/decisions/` have the reasoning.

## Questions for eBay
One ticket to eBay Developer Support would settle what's still open:
1. For the Marketplace Account Deletion exemption: does saving only the item numbers of listings already notified, with no user data, count as persisting eBay data?
2. May current Browse API search results be passed to an AI assistant, not for training, to answer my own questions about them? Is the Browse API a "Restricted API" under the licence?
3. May I keep a record of the asking prices my own searches returned over time, to judge whether a new listing is good value for me?
4. Does showing a price per GB for one listing, or saying where a listing ranks among the current results, count as using eBay content to suggest or model prices?
5. Does a personal app with one user need a public privacy policy?

A yes to 1 makes `DEALS_SEEN=disk` safe to use, a yes to 2 settles the question behind `DEALS_AI`, and a yes to 3 opens price history.