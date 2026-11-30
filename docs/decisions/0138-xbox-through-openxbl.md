# 0138. Xbox through OpenXBL

- Date: 2026-11-29
- Status: accepted

## Context
Phil wants his Xbox account linked: what he's playing now, his recent games and his achievements, for the hub, Jarvis and Claude Code, and later for the wall's game card, play time and achievement sparks (patches 103 to 105). Microsoft has no simple personal key for Xbox Live. OpenXBL (xbl.io) is a third-party service, not affiliated with Microsoft or Xbox, that holds access to the Xbox account Phil signs in with and gives him an API key. Phil: "a doesn't seem bad if it's safe."

What OpenXBL's own documents say (checked 29 Nov 2026):
- The key goes in an `X-Authorization` header. Where requests go wasn't certain: OpenXBL's OpenAPI file (github.com/OpenXBL/Docs, checked November 2026) has no server line and gives its paths as `/api/v2/...`, which on its own site is `https://xbl.io/api/v2/...`, while older write-ups use `https://api.xbl.io/v2/...`. So `XBOX_API_BASE` takes exactly those two, `https://xbl.io/api/v2` by default, and the README has Phil check which answers with a curl that prints only a status code, never the key. The free tier is 150 requests an hour.
- The key is not read-only. OpenXBL's published OpenAPI file (github.com/OpenXBL/Docs, `openapi.yaml`) puts every endpoint under the same key, including ones that act on the account: sending messages (`POST /conversations`, `/group/send`), adding and removing friends, favourites, creating clubs, changing a clip's privacy and posting to the activity feed. So whoever has the key can do those as Phil.
- How OpenXBL holds the access isn't documented. Phil signs in to xbl.io with his Microsoft account, so OpenXBL must keep a token for Xbox Live on its side; its agreement says access is "tied to individual Microsoft user accounts" and lists what it stores (gamertag, XUID, avatar, email or phone, request logs kept for billing and debugging, with no period given), but not whether it keeps a refresh token or for how long. Deleting the account is by request. xbl.io/docs itself couldn't be read here.

## Options considered
- **OpenXBL with guardrails**: chosen by Phil (option A).
- **A self-hosted Xbox Live library** (option B): not chosen. It keeps the access at home, but needs a new container and his own Microsoft app registration.
- **Only "is the Xbox on?" from the network** (option C): that's patch 99's device list, with no account at all. It stays as the fallback for "Xbox on" on the wall.

Claude's picks, each easy to change:
- **Settings**: `XBOX` (`off` or `on`) and `XBOX_API_KEY` (16 to 200 printable characters with no spaces), needed when on. With `XBOX` off the config has no `xbox` at all, `GET /xbox` is a 404, and OpenXBL isn't asked.
- **A fixed list of four read-only addresses** (`xboxPaths` in `api/src/modules/xbox/ask.ts`): the account (once, for his XUID), his presence, his title history and one game's achievements, each a fixed shape with ids of digits only. Every call goes through `listedPath`, which refuses anything else, with a query, a fragment, an encoded character or another host, before it's asked or counted, and every call is a GET with no body to the one base in `XBOX_API_BASE`, never following a redirect; another base is refused when the API starts, and a test proves only the two are taken. A test tries the writing addresses and tricks.
- **A shared budget of 120 calls an hour** (`createBudget` in `api/src/modules/xbox/budget.ts`), under OpenXBL's 150 to leave room for Phil trying the key himself. Every call takes one first; once it's used up nothing is asked until calls age out. It's kept on disk (`api/data/xbox/budget.json`, mode 600), so a restarting API can't hand out a fresh hour. The reader exposes it (`budget`) and a `get` that goes through the same list and budget, for patches 104 and 105.
- **Polling**: presence every 5 minutes (12 an hour), the title history every 30 minutes or when the game changes (2 to 4), and a game's achievements only when its unlocked count moves, for his 3 most recent games, at most 2 a round. About 15 to 20 calls an hour in use. When OpenXBL answers 429, or says it's the last call of its hour, the hub waits as GitHub's code does (at least a minute, at most an hour), and keeps the wait on disk.
- **The shape**, the same idea as Steam's so 103 to 105 read both alike: `platform`, `source`, `at`, `online`, `playing` (id, name, detail, and `since`, when the hub first saw that game, for the session's length), `recent` (up to 10 games with achievement and gamerscore counts; Xbox gives no play time) and `achievements` (up to 20 newest unlocked), plus `budget`.
- **Logs and errors**: counts, milliseconds and `ok` or `failed` only. Never the key, the XUID, the gamertag, a game's name or anything OpenXBL replied; errors are fixed words with the status. Only the XUID and any wait are kept on disk (`api/data/xbox/kept.json`, mode 600), never the key or the replies.
- **Jarvis**: through the hub's `get_xbox` tool, like GitHub and the forecast; nothing is added to his live facts, so with `XBOX` off his instructions are as before.

## Decision
With `XBOX=on` and an OpenXBL key in `XBOX_API_KEY`, the hub reads Phil's Xbox presence, recent games and achievements from OpenXBL on a timer, only through four fixed read-only GET addresses and within a shared budget of 120 calls an hour, and gives them at `GET /xbox` and through `get_xbox`.

## Confidence and the case against
Medium. The reader is tested against stand-in replies shaped like Xbox Live's documented answers (presence records, title history, achievements), which OpenXBL passes on; the exact shapes from OpenXBL weren't seen here and are checked when Phil switches it on.

The case against:
- **A third party holds access to his Xbox account.** OpenXBL can act on it, and the hub can't protect that. If OpenXBL were breached or misbehaved, whoever held its tokens could message his friends, change friends or clips, or read anything Xbox lets him read. The hub's list only limits what the hub asks.
- **The key can write.** It lives in `api/.env`; if the API were broken into, the key could be used from anywhere to send messages or change friends as Phil. It goes only in a request's header, never a log, an error, a reply or the wall, and he can make a new one on xbl.io at any time.
- **OpenXBL keeps request logs** with no stated period, so it knows when the hub asked about him.
- **Undocumented shapes.** If OpenXBL changes its replies, the hub says the reply wasn't what it expected and keeps the last good read.
- **Option B would avoid the third party**, at the cost of a container and a Microsoft app registration.

## Consequences
- The hub, Jarvis and Claude Code can say what Phil's playing and what he unlocked, and patches 103 to 105 can build on `read()`, `get` and `budget`.
- Every other Xbox address, any write, a wider list or a higher budget needs its own record.
- If anything looks wrong, Phil makes a new key on xbl.io, and can ask OpenXBL to delete his account.
