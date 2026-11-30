# 0151. Friends online, from Steam and Xbox

- Date: 2026-11-30
- Status: proposed (Claude's pick, behind `GAMES_FRIENDS`, off by default; it needs Phil's yes before it's switched on)

## Context
The round 9 games boards (GamingMode2 and GamesHub) show "who's online across his accounts": his Steam and Xbox friends as stars round Jarvis in gaming mode, and Jarvis answering "who's online?". Phil couldn't read the question (answers, item 7), so this is Claude's pick. It's the first time the hub reads other people's data from his game accounts: their Steam names and gamertags, whether they're on and what they're playing. They didn't choose to be on Phil's wall, so this is a privacy decision.

## Options considered
- **Steam: `ISteamUser/GetFriendList/v1` then `ISteamUser/GetPlayerSummaries/v2`** with the key patch 101 already has, on the same host (`api.steampowered.com`), GET only (chosen). The friends list is only given while Phil's own friends list is public; Steam answers 401 otherwise, which the hub words as "Steam won't give your friends list while it's private", and leaves it there. A friend whose profile is private shows as offline with no game (Valve's Steam Web API page on the developer wiki, checked 30 November 2026). Summaries take up to 100 ids a call, so only the first 100 friends are looked at.
- **Xbox: OpenXBL's `GET /friends`** (chosen) through the Xbox reader from patch 102, so it's on the same host and base, goes through `listedPath` (which now lists five read-only addresses) and takes one call from the shared budget of 120 an hour. OpenXBL's own OpenAPI file (github.com/OpenXBL/Docs, checked 30 November 2026) lists `/friends` ("Get your friends list") and `/presence` ("the presence of all your friends") but documents neither reply. The hub reads the people-hub shape OpenXBL is known to pass on (`people[]` with `gamertag`, `presenceState` and `presenceDetails`), checks every field and fails in plain words on anything else. Not checked against a real reply: Phil's first run is the check.
- **`/presence` for Xbox** (not chosen): it would give states without gamertags, so a second call would be needed for names.
- **A timer** (not chosen): friends are read only when something asks (the wall's picture in gaming mode, `GET /friends`, Jarvis's or Claude Code's tool), and an answer is kept 5 minutes, so at most 12 Xbox calls an hour and only while someone's looking. With fewer than 31 calls left in the hour the hub doesn't ask Xbox about friends at all, so Phil's own games keep their budget.

Claude's picks, each easy to change:
- **Memory only**: names are never written to a file or the log (the log has call counts, online counts and milliseconds), and the answer goes after 5 minutes when it's read again.
- **The wall shows them only in gaming mode**, so never in guest mode, which is a mode of its own: guest mode shows nothing, not even counts. Six stars at most, with the counts ("4 on, 7 off"). The picture needs `WALL_GAMES_R9` and `WALL_PREACT` too.
- **`GET /friends` takes the hub's token, never the wall's**; Jarvis and Claude Code read it with `get_friends_online`. It's in Jarvis's read tools, not in his live facts, and he answers only when asked. Guest chats get no hub tools at all. It isn't on Claude Code's allow list in `.claude/settings.json` (other people's names), so Claude Code asks first.
- **No party or "join" lines**: neither API gives parties or open sessions here, so the board's "say join Sam" isn't built.

## Decision
With `GAMES_FRIENDS=on` and Steam or Xbox on, the hub reads who of Phil's friends is online, on demand, kept 5 minutes in memory, from the hosts it already talks to, and shows it on the wall's gaming look, at `GET /friends` and through `get_friends_online`.

## Confidence and the case against
Medium. Steam's calls are documented; OpenXBL's friends reply isn't, so the Xbox half may need a fix after Phil's first run.

The case against:
- **Other people's data on a wall**: anyone in the room in gaming mode sees his friends' names and games. Gaming mode is Phil's own; guest mode hides it all, but only if he switches to it.
- **Jarvis's context**: friends' names and game titles reach Claude when he asks. They're tidied, cut and labelled untrusted, and a gamertag can still try to steer him.
- **Budget**: each Xbox read is a call from the shared 120; the reserve and the 5 minutes keep it small, but it's not free.
- **Steam's friends list must be public** for the Steam half to work, which shows it to everyone on Steam, not just the hub. That's Phil's choice, and the case is against it: the hub never asks him to change it, and with it private only the Xbox half works.

## Consequences
- The gaming look's stars and "who's online?" work across both accounts.
- `xboxPaths` lists five addresses now; any further OpenXBL address still needs its own record.
- Keeping friends' names on disk, logging them, showing them outside gaming mode, or reading parties or messages each need their own record.
