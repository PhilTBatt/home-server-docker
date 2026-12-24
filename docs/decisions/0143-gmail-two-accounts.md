# 0143. Gmail, two accounts

- Date: 2026-11-29
- Status: accepted; `gmail.metadata` as the only permission replaced by 0335 while EMAIL_READER is on

## Context
Phil asked for his unread email on the hub, from both of the Google accounts patch 108 (record 0142) signs in: the phone app lists unread senders and subjects with a one-tap switch between the two accounts, the wall shows unread counts only, and Jarvis reads subjects only when asked ("any new email?", "check my other email"). Email is the most sensitive thing the hub has read so far: it is where password resets, bank letters and other people's private words arrive. This is security-sensitive.

## Options considered
Chosen by Phil:
- **`gmail.metadata` only**, added to record 0142's sign-in: chosen by Phil after the first build asked for `gmail.readonly` (see below). Google lists both as restricted scopes (checked on developers.google.com in November 2026); for his own project, published In production and unverified, he clicks past the unverified-app screen as for the calendar.
- **Never bodies, never logged**: chosen.
- **The wall shows counts only and is private; Jarvis reads subjects only, and only when asked**: chosen.

Claude's picks, each easy to change:
- **What's asked of Gmail**: per account, `labels/INBOX` with `fields=messagesUnread` for the exact unread count; `messages.list` with `labelIds=INBOX` and `labelIds=UNREAD` (no `q`), `maxResults=15` and `fields=messages(id)`; then `messages.get` for each with `format=metadata`, `metadataHeaders` From and Subject, and `fields=id,internalDate,payload/headers`, so neither the body nor Google's `snippet` (a piece of the body) is ever fetched. GETs only, to `gmail.googleapis.com` only, never following a redirect, 8 seconds each, five at a time. Kept 2 minutes (1 after a failure), and read again straight away when an account signs in again.
- **`gmail.metadata` instead of `gmail.readonly`**: the first build took `gmail.readonly`, thinking the unread list needed `q=is:unread`, which Google refuses with `gmail.metadata`. Two labels do the same job (`labelIds` matches messages with all the labels given, and `UNREAD` is a system label), and `messages.get` with `format=metadata` and `labels.get` both accept `gmail.metadata`, while `format=full` and `raw` don't (checked on developers.google.com, users.messages.list, users.messages.get, the Format enum, users.labels.get and the Gmail scopes page, 29 November 2026). Google describes it as "View your email message metadata such as labels and headers, but not the email body". Phil chose `gmail.metadata`.
- **An account signed in with the older `gmail.readonly`** isn't used for email at all (its token could read bodies): it's `no-access` and says "sign out and sign in again". Signing out asks Google to revoke the grant; signing in again alone would leave `gmail.readonly` granted in his Google account, so the steps say sign out first.
- **Senders as their display name**, or the address when there's none; subjects tidied (hidden and direction characters removed) and cut to 100 characters, encoded words (RFC 2047, UTF-8 and Latin-1) decoded by hand.
- **A token without `gmail.metadata`** (any sign-in from before this patch, or a box left unticked on Google's screen) is `no-access`, never asked, and says "sign out, then sign in again and tick the Gmail box" on the phone and to Jarvis (since patch 186, which refuses a sign-in to an account that is signed in); the hub's Google page names the missing Gmail permission. A 403 that says the Gmail API isn't enabled says that instead.
- **Two routes**: `GET /mail` (senders and subjects, for the phone) and `GET /mail/subjects` (no senders), which is all `get_mail` gets, so Jarvis and Claude Code never see who wrote. Both take the hub's token, never the wall's.
- **The wall page `mail`** carries only each account's label, state and count, and in guest mode nothing at all (no counts, no labels). With `GMAIL=on` the hub also puts `mail` on the private pages, whatever `WALL_PRIVATE_PAGES` says, so in guest mode it isn't opened, isn't listed for Jarvis and its details are refused.
- **The switch `GMAIL`** shares `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` with the calendar, and either switch turns the Google page on; with only `GMAIL=on` the calendar stays off.
- **No live fact for Jarvis**; the tool's description tells him to use it only when asked and never to read subjects out unasked. Guest chats get no hub tools at all.
- **Claude Code asks before `get_mail`**: it isn't on `.claude/settings.json`'s allow list (the other read tools are), since subjects are strangers' words about Phil's private life, and Claude Code sessions run on whatever he's working on; a prompt each time keeps email out of a session unless he says yes. Jarvis's own allowed tools are separate and unchanged.

## Decision
With `GMAIL=on`, the hub asks `gmail.metadata` at sign-in and reads, for each signed-in account, the inbox's unread count and the From and Subject of up to 15 unread messages, never a body. The phone lists them with a switch between the two accounts, the wall's private `mail` page shows counts only, and `get_mail` gives Jarvis and Claude Code subjects without senders. It only ever reads.

## Confidence and the case against
Medium. The Gmail calls are tested against stand-ins built from Google's documented requests and replies (users.messages.list, users.messages.get and its Format enum, users.labels, checked in November 2026); whether `fields` trims a metadata reply exactly as asked is checked the first time Phil signs in.

The case against:
- **The refresh tokens can read the headers of all his email**: who wrote to him and whom he wrote to, subjects, dates and labels, though never bodies or attachments. Anyone who broke into the API container, or read `google/tokens.json`, could read those for every message in both accounts until he revokes the hub in his Google account. Headers alone say a lot (his bank, his doctor, password resets): this is still the biggest new risk in the hub.
- **Subjects are strangers' words** and reach Jarvis's and Claude's context. A crafted subject can try to steer them; they're tidied, cut and labelled untrusted, which lowers the risk without removing it.
- **Sender names on the phone** are what the sender wrote, so they can lie (a display name that looks like his bank). The phone shows them as-is, like any mail app.
- **Signing in again is needed** for both accounts, once, to add Gmail, and an account signed in while the hub asked `gmail.readonly` has to sign out and sign in again.
- **Claude Code's prompt for `get_mail`** is one more click when he wants it.
- **Google may tighten restricted scopes** for unverified apps.

## Consequences
- The phone shows unread email for both accounts, the wall shows counts, and Jarvis answers "any new email?".
- `google/tokens.json` now holds tokens that can read email headers: keep it as tight as a password file.
- Sending, deleting, labelling or marking mail read, bodies, attachments or another scope each need their own record.
