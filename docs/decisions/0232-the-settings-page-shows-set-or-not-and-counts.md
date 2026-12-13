# 0232. The Settings page shows set-or-not and counts, and changes nothing

- Date: 2026-12-08
- Status: proposed

## Context
Phil picked a general Settings page for the phone: one grouped list with a search box (8 Dec), separate from the Switches page (record 0230), with things like volumes and office days "shown on the settings page, but changed where they are now". A page like that reads from across the hub's settings, where keys, tokens, places and the days the house is empty also live, so what it may show is worth writing down.

## Options considered
- Show the values of whatever settings are useful, read from the settings file: not chosen. A line could hold a secret, and the page would grow by habit.
- Reuse `GET /settings` and add the general rows to it: not chosen. Jarvis's token reads that route, so everything added would be within Claude's reach, and Phil wants the two pages apart.
- A route of its own that returns ready-made words built from a fixed set of facts: chosen.

## Decision
- `SETTINGS_GENERAL`, off unless set. `GET /settings/general` is read by the phone's login and the hub's token; Jarvis's token and the wall's are refused, and in guest mode everyone is, because office days say when the house is empty.
- It shows: switch counts, office days, three walking times (amended 9 Dec, was two: home to the station, the change between trains when there is one, and train to tram; Phil ruled out the walk from the tram stop to work), how many routines and things set for later (counts only, never their names or words), how many wall pages are marked private for guest mode, a link to what the hub knows about Phil, and for a fixed list of 20 outside services whether the key is set, half set or not set.
- It never shows a key, token, topic, address, place or station. Set-or-not is worked out as the API starts, for the names on that list only, and nothing but the three words leaves. The hub's own tokens and every password are not on the list, and a test refuses them.
- It changes nothing. Each row says where that thing is changed today.
- Volumes are shown as "kept by Jarvis" with what to say to change one, not as numbers: the hub is never told them. (Amended 9 Dec: Phil asked for the numbers, so record 0235 adds them behind a switch of Jarvis's, `JARVIS_VOLUMES_SHOWN`. With that off this line still holds.)

## Confidence and the case against
Fairly sure. The case against: knowing which services have a key is a small map of what the hub can reach, shown to anyone holding the unlocked phone; the connections page already shows which services are in use, so this adds little, but it isn't nothing. Second, the volume rows may disappoint: Phil asked for volumes on the page and gets a sentence. Showing the numbers needs Jarvis to post them to the hub, a new thing he'd send, which I left for Phil to decide. Third, "from the train to the tram" is my reading of one of three settings that could be meant by the walk to the tram. (Amended 9 Dec: Phil confirmed that row on 8 Dec, and that its number should allow for a train that's slow into the platform, which the row's hint now says, since the hub counts from the board's expected arrival.)

## Consequences
- A new row means a new fact gathered in `app.ts` and words in `general.ts`; nothing appears by itself.
- If volumes are to be shown as numbers, that is a further change with its own decision: what Jarvis posts, and where the hub keeps it. That decision is record 0235.
