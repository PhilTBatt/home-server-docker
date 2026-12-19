# 0305. The can't-do list goes to the hub, for the phone

- Date: 2026-12-19
- Status: accepted by Claude for Phil to change

## Context
Phil wants what Jarvis couldn't do on his phone, with a way to put each one on the build list. Until now the list's words stayed in Jarvis's own folder (record 0220): the hub only ever knew how many lines it had. The phone talks only to the hub, so showing the words there means a second copy of what Phil asked, in his own words, on the hub's side.

## Options considered
- **Jarvis sends the list to the hub with his token, and the hub keeps a copy the way it keeps the phone inbox**: chosen. He sends it as he starts and whenever it changes, already grouped (the 30 most asked in the last 30 days, without the ones he doubted), and the hub cleans and caps it as it's read. Only the phone's login reads it.
- **The hub asks Jarvis for the list each time the phone opens it**: not chosen. Jarvis has no door the hub can knock on, and adding one is a new listener in his process for one card. The list would also be missing whenever he's stopped.
- **Send only counts, and the words when Phil taps a line**: not chosen. The words are the list; without them there's nothing to choose from.
- **Remove a line once it's on the build list**: not chosen. Jarvis's own list is what he reads out and what "how could you improve" sends to Claude, and the phone shouldn't change that. The line is marked "on the build list since" instead, and the mark stays while the line does.

## Decision
`PUT /cant-do` takes the list from Jarvis (his own token, or the hub's when he has none) and keeps it in `api/data/cant-do.json` (mode 600). `GET /cant-do` is the phone's login only, never a token. "Build this" (`POST /cant-do/build`) is the phone's login only, so Jarvis's token can't press it; it puts the line's words on the build list through the same store as "add X to the build list", cut at a word to its 140 characters, and marks the line. Nothing is shown, taken or built in guest mode; nothing is shown or built while the hub's locked down. It's listed under Forget, and forgetting either the phone's copy or Jarvis's own list clears the copy at once and asks Jarvis to forget his; the hub takes nothing more from him until he has. Logs hold counts, never the words. No switch: it adds no cost and opens nothing that Jarvis's token didn't already reach.

## Confidence and the case against
Fairly sure. The case against: Phil's words now sit in two places instead of one, and the hub's copy is reachable by anything holding a live phone login, which is a wider door than Jarvis's folder. Against that, the phone inbox already holds his answers there, and the copy is small, capped and forgotten with one tap.

## Consequences
Ideas go from "he couldn't" to the build list without saying them twice. A Jarvis older than this patch sends nothing, so the card says he hasn't sent his list. An API older than this patch answers his sending with a 404, which he says once and keeps trying every 5 minutes.
