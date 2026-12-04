# 0176. YouTube subscriptions from the Google sign-in

- Date: 2026-11-30
- Status: accepted

## Context
Patch 125 (record 0153) shows the newest videos from up to 10 YouTube channels that Phil types into `api/.env` as `LIBRARY_YOUTUBE_CHANNELS`, read with an API key. Typing channel ids is fiddly, and the list goes stale as he subscribes to more channels. On 30 November Phil chose to add YouTube's `youtube.readonly` permission to the Google sign-in he already uses for the calendar and Gmail (records 0142 and 0143). The hub then reads his subscriptions (`subscriptions.list` with `mine=true`) and their newest uploads, and typed channel ids still work. This is security-sensitive: it widens what the saved Google sign-in can read, and which channels someone subscribes to is personal.

## Options considered
Phil's decisions:
- **Add `youtube.readonly` to the existing Google sign-in**: chosen. He signs in again on the phone so the new permission is granted.
- **Typed channel ids still work**: kept.

Claude's picks, each easy to change:
- **Its own switch, `LIBRARY_YOUTUBE_SUBS`**, off by default, needing `LIBRARY_YOUTUBE` (and so `LIBRARY`). It also switches on the Google sign-in, like `GOOGLE_CALENDAR` and `GMAIL` do, so it needs `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. With it off, the sign-in never asks for `youtube.readonly` and nothing from patch 125 changes. The case against: one more switch. But the scope is the security-sensitive part, and a separate switch means turning on YouTube's key alone never widens the sign-in.
- **`youtube.readonly`, and never a wider YouTube scope.** Google's scopes page (checked 30 November 2026) describes it as "View your YouTube account". `youtube` ("Manage your YouTube account") and `youtube.force-ssl` ("See, edit, and permanently delete your YouTube videos, ratings, comments and captions") could change things, so they are not used. The case against: even the read-only permission reaches more than subscriptions (see below).
- **One call per account for the subscriptions**: `GET https://www.googleapis.com/youtube/v3/subscriptions?part=snippet&mine=true&maxResults=25&fields=items/snippet/resourceId`, with the account's token in the `Authorization` header. It is a GET only, never follows a redirect, has 8 seconds and a 2 MB reply cap, and keeps only well-formed `UC...` channel ids. Each account that granted the scope is read, and the two lists are joined without repeats. The result is kept for an hour (five minutes after a failure) and read again at once when an account signs in again. A saved account without the scope is `no-access` and says "sign out on google.html, then sign in again and tick the YouTube box" (since patch 186, which refuses a sign-in to an account that is signed in), and its token is never sent to YouTube.
- **25 subscriptions, in YouTube's own order (relevance, the default)**: one page, so one quota unit. The case against: with more than 25 subscriptions, YouTube decides which 25 appear. `order=unread` ("by order of activity") might suit "newest" better, but YouTube doesn't define it closely, so it isn't used.
- **The uploads are read as patch 125 reads them**: one `channels.list` for all the ids (typed ones first, each once, up to 35) and one `playlistItems.list` per channel. While `YOUTUBE_API_KEY` is set, the key is used for these and for searches, so the sign-in's token is only used for the subscriptions call. With no key (`YOUTUBE_API_KEY` and `LIBRARY_YOUTUBE_CHANNELS` become optional while `LIBRARY_YOUTUBE_SUBS` is on), the first account that granted YouTube sends its token for these calls instead, in the header and never in an address. Phil then needs no API key at all. The case against: without a key, the sign-in's token is used for every YouTube call, including searches.
- **Quota** (YouTube's quota page, checked 30 November 2026, last updated 12 November 2026): 10,000 units a day by default. `subscriptions.list`, `channels.list` and `playlistItems.list` each cost 1 unit a call, and `search.list` now has its own limit of 100 calls a day at 1 unit each. One refresh costs about 2 + the number of channels (at most 37), at most every 30 minutes and only while a page asks. Even if it ran all day, that is under 1,800 units, well inside the limit. A failed or YouTube-less account never makes the hub read the uploads again sooner: they are read again only when the list of channel ids changes, or after 30 minutes, and an account without the scope doesn't shorten the subscriptions' hour. The hub's own cap of 50 searches a London day stays.
- **Private in guest mode**: the wall's YouTube shelf in guest mode is built from the typed channels only, so subscribed channels' videos never show to guests. The phone's card and `get_youtube` show both and mark each channel `from: chosen` or `subscribed`; the tool's description tells Jarvis and Claude the subscriptions are private.
- **Nothing is written to disk** beyond what the sign-in already saves (`google/tokens.json`, now listing the extra scope). The subscriptions are kept in memory only, so YouTube's rule against keeping API data over 30 days is met.

## Decision
With `LIBRARY_YOUTUBE_SUBS=on` (and `LIBRARY_YOUTUBE`, `LIBRARY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`), the Google sign-in also asks for `youtube.readonly`. The hub reads up to 25 subscriptions from each signed-in account that granted it, at most hourly, and adds their newest uploads to the library's YouTube list after the typed channels, on the phone, the wall (not in guest mode), `GET /library/youtube` and `get_youtube`. Off by default; with it off, nothing changes.

## Confidence and the case against
Medium-high. The calls follow Google's documented `subscriptions.list` (parameters, the 1-unit cost and its 403 and 404 errors, checked 30 November 2026) and are tested against stand-ins of those replies. A real Google account couldn't be used here.

The case against:
- **What `youtube.readonly` can read.** The refresh token in `google/tokens.json` can now read the whole YouTube account, not just subscriptions: the channel's own details, all its playlists (private ones and the liked-videos playlist included), its uploads (private and unlisted ones included), and its subscriptions and subscribers. It cannot change, upload, comment or delete anything. The hub asks only for subscriptions, but anyone who took `google/tokens.json` with `GOOGLE_CLIENT_SECRET` could read all of that until Phil signs out on google.html or removes the hub's access in his Google account. Watch history isn't available through the YouTube Data API.
- **Which channels Phil subscribes to is personal.** It reaches the phone, the wall outside guest mode, Jarvis and Claude Code. Guest mode leaves it off the wall; Jarvis is told it's private.
- **Channel names and video titles are strangers' words.** They are tidied, cut to length and labelled untrusted, as in patch 125.
- **Consent screen.** For Phil's own unverified project the scope adds to the same "Google hasn't verified this app" screen he already clicks past for Gmail. If the project's publishing status were still Testing, sign-ins would expire every week (the existing message says so).

## Consequences
- Phil enables the YouTube Data API v3 in the same Google Cloud project, adds `youtube.readonly` on its Data access page, switches `LIBRARY_YOUTUBE_SUBS` on and signs in again on the phone.
- A wider YouTube scope, writing anything to YouTube, more than 25 subscriptions a read, or keeping subscriptions on disk each need their own record.
