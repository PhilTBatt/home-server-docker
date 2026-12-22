# 0313. Which model sites the hub talks to, how, and what it never does

- Date: 2026-12-22
- Status: proposed

## Context
Phil wants "find me a model for X" from the phone, by voice and from Claude Code, before the printer arrives. The three big sites each stand differently towards a program asking:

- Printables has no published API. Its own pages use a GraphQL address that answers search and details to anyone, and community tools use it. Its terms don't name automated access; they ask for use that doesn't interfere with the service. Since early December 2026 its download link asks for a browser check, so a file can only be fetched by someone signed in, in a browser.
- Thingiverse has an official API that wants an app token. There are reports of a bot check in front of that API since late 2026.
- MakerWorld has no public API and its terms forbid scrapers, robots and AI access.

A search sends Phil's words to another company, which is the same door as a look-up on the web, so it needs deciding once.

## Options considered
- **No hub search, only links to each site's own search:** always allowed, but it isn't what was asked for, and Jarvis couldn't say what he found.
- **Printables through its GraphQL address, asked slowly and honestly:** chosen. One file holds every question the hub can ask (`api/src/modules/models/printables.ts`): a search and a model's details, never anything about downloading. One request at a time with two seconds between, results kept ten minutes, a User-Agent that says it's a home hub, a time limit, no redirects, replies capped. The field names are community-documented and partly unverified, so the questions come in plainer and plainer forms and a reply the hub can't read is one plain line, never a crash. A bot check is reported as a bot check and nothing is retried.
- **Thingiverse with Phil's own token:** chosen, only when `THINGIVERSE_TOKEN` is set. A bot check or an HTML page instead of JSON makes the hub leave it alone for an hour and say so on the card; Printables still answers.
- **Fetching MakerWorld pages or pictures:** never. Its terms forbid it. A MakerWorld result is a title and a link that Jarvis or Claude Code found with their own web search and handed to the hub; the route takes only an https link to a model's page on makerworld.com, from Jarvis's token or the hub's, never from the phone or the wall, and shows it with no picture. The phone also has a plain link to MakerWorld's own search, opened in Phil's browser.
- **Downloading files for him:** never. The hub doesn't ask for a download link, doesn't sign in anywhere and doesn't try to pass a bot check. Phil downloads in his own signed-in browser and gives the file to the hub.
- **Showing the sites' pictures straight from their servers:** not possible, since the phone's and wall's pages only load pictures from the hub, and not wanted, since each picture request would tell the site which device looked. The hub fetches a picture itself, only from the two media hosts named in code (`media.printables.com`, `cdn.thingiverse.com`), by a key it made from an address it read in a search reply, never from an address a browser sends; at most 2 MB, JPEG, PNG or WebP by both the header and the first bytes, kept in a small capped folder.
- **Built in with no switch, or one switch:** one switch, `MODELS`, off to begin with (record 0260): it opens a door, because the words searched for leave the house. The Thingiverse token is a key, not a second switch.

## Decision
`MODELS=on` in `api/.env` turns on the search: Printables always, Thingiverse while a token is set, MakerWorld as links only. Off, every `/models` route is a 404 and nothing is asked of anyone. The hub never downloads a model, never asks MakerWorld for anything and never tries to get round a bot check.

A found model always carries its author and its licence as a short chip (CC BY, CC BY-NC, CC BY-ND, CC BY-SA, CC0, GPL and so on, or "licence not stated"), and the link back to its page, because CC BY needs title, author, source and licence wherever the model is shown.

"Ask Claude to design" is the last card. Until the designer exists it puts "design: X" on the print list, so it's never a dead end.

By voice the search is Claude's tool (`search_models`), not a code word of Jarvis's own: Claude says the top few and the results are on the wall's Models page and the phone. Where Jarvis has a web look-up he can add MakerWorld links he found through the same tool.

## Confidence and the case against
Medium. The hub has never spoken to the real Printables or Thingiverse from this build: every reply in the tests is made up to fit community notes. Unverified today: the `items` wrapper and the `user` fields on a search, every field of a model's details beyond id, name, slug, likes, downloads and the picture's path (licence, print time and its unit, weight, summary, makes, pieces, pictures, files), Thingiverse's reply field names, its picture host and its rate limits, and the address of MakerWorld's own search page. The reader leaves a gap for anything missing, so a wrong guess shows less, not something false; print time is read as hours.

The strongest case against: an unofficial API can be closed or challenged any day, and Printables hasn't said programs are welcome. The answer is that the hub asks for less than one person browsing would, says who it is, stops at the first refusal, and the feature degrades to links.

## Consequences
- Two new outside hosts on the connections list while the switch is on: `printables.com` and `thingiverse.com`.
- What Phil searches for is kept in memory as the last search (a day at most) with its pictures on disk; both are one store on the privacy page and under Forget, hidden in guest mode and behind lockdown's 423.
- Titles, authors and descriptions are text from outside: cleaned and capped as they're read, drawn as text, marked as outside text for Jarvis, and Jarvis's token can't read the wall page's details.
- Files reach the hub only by Phil's own hand (sharing or uploading), which the model library covers.
