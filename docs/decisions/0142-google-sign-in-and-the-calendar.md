# 0142. Google sign-in and the calendar

- Date: 2026-11-29
- Status: accepted; since patch 186 an account that's signed in must be signed out before it's signed in again, so its old sign-in is cancelled at Google (the 30 Nov security review, OAUTH-KEYS-2)

## Context
Phil asked for his Google calendar on the hub: on the home-day morning page, a "show my calendar" wall page, the phone app, and Jarvis answering "what's on today?". The Gmail patch after this one reads email with the same sign-in, so the sign-in is built once, for up to two Google accounts. It's a new outside connection with access to his Google accounts, so it's security-sensitive.

## Options considered
Chosen by Phil:
- **Google sign-in (OAuth) with his own Google Cloud project**, published as "In production" so refresh tokens don't run out after 7 days, clicking past the unverified-app screen once: chosen.
- **Refresh tokens in a server file, mode 600, never logged, one per account, up to two accounts**: chosen.
- **Plain `fetch` to Google, no package**: chosen.
- **`calendar.readonly` only**: chosen.

The sign-in's return address:
- **A web application client returning to `https://hub.home/...`**: not possible. Google only accepts web return addresses on a domain in the public suffix list, and `.home` isn't one.
- **The copy-the-code page (out of band)**: Google no longer supports it.
- **A Desktop app client returning to the loopback address `http://127.0.0.1:8411/`, and Phil pasting the address the browser lands on into the hub's Google page**: chosen. Nothing listens there; the browser shows an error page with the code in its address. PKCE (S256) means a code seen by anything else on the device is useless without the verifier the hub kept, and the state ties the answer to the sign-in the hub started, which is forgotten after 10 minutes or one wrong answer. The answer must also come from the login (the `hub_session` cookie, with logins per device on) that started it, and both steps are refused (403) in guest mode. Spotify's page already offers the same paste.

Claude's picks, each easy to change:
- **Settings**: `GOOGLE_CALENDAR` (`off` or `on`), and `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, checked by shape and needed while on. The secret is sent with each token request (Google calls it optional for desktop clients and says it can't be kept secret, but sending it does no harm and it's treated as a secret).
- **Accounts `a` and `b`** with an optional name Phil types (up to 20 letters, digits, spaces, dashes or apostrophes), kept only in the token file. `prompt=consent select_account` and `access_type=offline` so each sign-in gives a refresh token for the account he picks.
- **Signing out asks Google to revoke the refresh token** (`oauth2.googleapis.com/revoke`) as well as removing it; a failed revoke still signs out here and says to remove the app in his Google account, and the revoke is asked even when the file can't be saved. A renewal that ends after a sign-out (or a fresh sign-in) of that account is dropped, so it can't write the old account back (a fresh sign-in counts before it saves, so a renewal answered during that save is dropped too). Saves run one at a time and each writes the sign-ins as they are when its turn comes, so the file always ends with the latest.
- **`invalid_grant` removes that account only**, with a line saying to sign in again and that weekly expiry means the project is still in Testing.
- **What's read**: each account's primary calendar, London midnight today to 7 days on, recurring events expanded, up to 100 per account, with a `fields` list so attendees' addresses aren't fetched. Cancelled, declined and working-location events are left out. Kept 5 minutes (1 after a failure, and read again when the signed-in accounts change), shared by the page, the card, Jarvis and Claude Code.
- **The wall never gets places**, and in guest mode gets times and kinds only ("Busy", "Out of office"), with no account names, so the page is safe to show guests even if `calendar` isn't on `WALL_PRIVATE_PAGES`.
- **No live fact for Jarvis**: like the other sources, he finds `get_calendar` among the hub's read tools, whose description says to use it for "what's on today?".
- **The morning slot**: `calendarSlot` (API) and `calendarSlotView` (hub) are written and tested here; the office-days patch, built alongside, places them on the home-day morning page.

## Decision
With `GOOGLE_CALENDAR=on` and a Desktop app client from Phil's own Google Cloud project, the hub signs in to up to two Google accounts with `calendar.readonly`, keeps their refresh tokens in `google/tokens.json` (mode 600), and shows the next days' events on the wall's calendar page, the phone's Calendar card, `GET /calendar` and `get_calendar`. It only ever reads.

## Confidence and the case against
Medium. The token and calendar calls are tested against stand-ins built from Google's documented requests and replies (checked on developers.google.com in November 2026); the sign-in itself is checked when Phil first signs in.

The case against:
- **Refresh tokens that read his calendars live on the server.** Anyone who broke into the API container could read both accounts' calendars until the tokens are revoked. They're read-only, mode 600, never logged or returned, and revocable from his Google account, but they're among the most personal secrets on the server, and the Gmail patch adds email to them.
- **The paste step is clumsy and unusual.** A loopback return address that doesn't load looks broken. The page says it's expected. Anything listening on the phone's port 8411 would see the code, but without the verifier it can't be swapped.
- **Unverified app.** Phil clicks past Google's warning; Google could change how unverified "In production" apps with sensitive scopes are treated (it caps them at 100 users over the project's life, which doesn't matter here).
- **Event titles are other people's words** when he's invited, and reach Jarvis's and Claude's context. They're tidied, cut and labelled untrusted, which lowers the risk without removing it.
- **Outside guest mode, titles are on the wall** for anyone in the room while the page is open.

## Consequences
- Jarvis and Claude Code can answer "what's on today?", the wall and phone show the week ahead, and the morning page can show today once its slot is wired.
- `GOOGLE_CLIENT_SECRET` and `google/tokens.json` are new secrets to keep.
- Any write scope, another Google API (other than the Gmail patch's own record) or more than two accounts needs its own record.
