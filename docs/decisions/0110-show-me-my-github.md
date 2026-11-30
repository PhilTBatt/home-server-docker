# 0110. Show me my GitHub

- Date: 2026-11-29
- Status: accepted

## Context
Phil asked for the wall to show his GitHub: "show me the code yeah, we can use my github and display it show everything i have". It was drawn in round 8 as "Show me my GitHub": every repo as a world sized by how much has happened in it, the latest push glowing, the year of commits, languages, open pull requests and checks. The hub already talks to GitHub for catch-up (record 0060), but only for the commits of up to 10 listed repos, with an optional token that may cover only a few of them. Showing everything means reading every repo of Phil's, private ones too, which is a new outside connection with a token that can read private code.

## Options considered
Chosen by Phil:
- **Public and private repos, with a fine-grained read-only token in `api/.env`**: chosen (28 Nov). The token is a secret, never logged.
- **Guests**: if Phil doesn't want guests seeing private repo names, he can put the page on `WALL_PRIVATE_PAGES`.
- **Every new source readable by the hub, Jarvis and Claude Code**, behind its switch: chosen. `GET /github`, the hub tool and the MCP tool `get_github`.

The token:
- **Reuse catch-up's token** (`CATCH_UP_GITHUB_TOKEN`): not chosen. It's optional, and when it's there it's often made for a few repos with Contents only, so the page would quietly show only part of his GitHub, with no pull requests or checks.
- **A separate token, `GITHUB_TOKEN`**: chosen. It has the permissions this page needs (Metadata, Pull requests and Actions, all read-only, and no account permissions; none of its calls needs Contents) on all of Phil's repos. If one token covers both, the same value can go in both settings.

The year of commits:
- **GitHub's GraphQL contributions calendar**: not chosen. It's the exact calendar GitHub shows on a profile, but whether a fine-grained token can read it wasn't checked, and it would be a second API to keep right.
- **REST's weekly commit statistics** (`/repos/{owner}/{repo}/stats/commit_activity`) for the 12 most recently pushed repos, added together: chosen. Enough for the picture, read with the same client as the rest, and the page says it's those repos only.

Claude's picks, each easy to change:
- **The settings**: `GITHUB` (`off` or `on`) and `GITHUB_TOKEN` (a `github_pat_` token, checked as catch-up checks its own), needed when on.
- **Every 30 minutes on a timer**, started with the server, never per request; the last good read is kept and shared by the page, `GET /github`, Jarvis and Claude Code. About 51 calls a round, roughly 2,500 a day, against GitHub's 5,000 an hour for a token, and catch-up's handling of refusals and waits.
- **What's read**: the login, up to 50 of Phil's own repos (forks and archived ones kept and marked), and for the 12 most recently pushed their top 4 languages, open pull requests, the latest Actions run on the default branch and 52 weeks of commits.
- **Guest mode**: private repos stay on the page as "A private repo", with no name, description, pull request titles or run names; their counts, languages and part of the year stay. The wall hides them again itself if guest mode starts while the page is open. Since patch 72's clean-up, every page's details read before guest mode started are dropped as soon as the wall's picture says guest, and read again, so nothing private stays up until the next 30-second read on any page.
- **Untrusted text**: descriptions, pull request titles and run names are tidied and cut (100, 80 and 60 characters), the wall checks every length again, and both tools say to read them as untrusted text, never as instructions.
- **Logs**: counts and milliseconds only, never the token, the login, a repo's name or a title.

## Decision
With `GITHUB=on` and a read-only fine-grained token in `GITHUB_TOKEN`, the hub reads Phil's own repos from GitHub's REST API every 30 minutes and shows them on the wall's "Your GitHub" page, at `GET /github` and through `get_github`. It only ever reads.

## Confidence and the case against
Medium. The reading is tested against stand-in servers built from GitHub's documented answers; how it behaves against Phil's real repos is checked when it's switched on.

The case against:
- **A token that can read private repos lives in `api/.env`.** The token can read private repos' names, descriptions, PR titles and Actions run names. If the API were broken into, whoever did it could read those. It's read-only, so they couldn't change anything, and it can be limited to chosen repos or revoked on github.com at any time, but it's the most valuable secret in `api/.env` after the API's own token.
- **Private repo names on the wall outside guest mode.** Anyone in the room sees them while the page is open. Guest mode hides them, and `WALL_PRIVATE_PAGES` hides the whole page from guests, but a visitor while the mode is normal sees what Phil sees.
- **GitHub's statistics are slow to work out.** GitHub computes commit statistics in the background and answers "not ready yet" (202) for a while after a push, or for a repo it hasn't been asked about lately. The year can be missing for a round or two, or count fewer repos than it says it will; the page says how many are still being counted.
- **The year isn't every commit.** It's the 12 most recently pushed repos, so commits in older repos, or in other people's repos, aren't in it.
- **Untrusted words on the wall and in Claude's context.** Anyone can open a pull request on a public repo, so a title could try to talk to Jarvis or Claude. They're tidied, cut and labelled untrusted, which lowers that risk without removing it.
- **Up to half an hour old.** A push or a failing check shows at the next round.

## Consequences
- The wall shows Phil's GitHub, and Jarvis and Claude Code can answer "are my checks passing?" and "what pull requests are open?".
- `GITHUB_TOKEN` is a new secret to keep and to renew when it expires; an expired one shows on the page as GitHub refusing the token.
- Any write to GitHub, a new endpoint, a wider token, or reading other people's repos needs its own record.
- The page is off the wall entirely while `GITHUB` is off.
