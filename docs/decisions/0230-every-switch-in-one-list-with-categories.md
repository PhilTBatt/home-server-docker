# 0230. Every switch in one list, with categories

- Date: 2026-12-08
- Status: proposed

## Context
Phil asked for a page of switches with "all switches split up into nice categories that make sense", and wasn't sure how well the existing one did (8 Dec). It didn't: the wall's Switches page (record 0097) shows the 23 main feature switches, three marked by hand and whatever Jarvis last told the hub, in two long columns. The hub reads about 200 on-or-off or fixed-choice settings, so most were on no page at all, and nothing said which belonged together.

It's worth a record because the new route shows the hub's own configuration to the phone, and a settings file also holds keys, passwords, places and station names.

## Options considered
- Read `api/.env` and show its lines: not chosen. The API doesn't read that file itself (compose hands it the values), a line could hold a secret, and a switch nobody has set yet, the ones most worth finding, wouldn't be listed.
- Work the list out from the code as the API starts: not chosen. Settings are read in several different ways across the modules, and a name and a category can't be worked out from code.
- One list written by hand, each entry a setting's name in the file, its name in plain words and its category, with a test that reads the source and fails when a switch isn't on it: chosen.
- For the wall's Switches page (added on 9 Dec, with the patch that draws it by category): a switch of its own for sending the list to the wall, or sending it whenever `SETTINGS` is on. The second was chosen, as the plan for that patch asked; the case for the first is under Confidence.

## Decision
- `api/src/modules/settings/registry.ts` holds the categories and the list. Only settings that are on or off, or one of a fixed set of words, are on it. Keys, tokens, passwords, addresses, places, stations and times are never on it, and a test refuses a name that looks like one.
- A value is shown only when it is exactly one of the words that setting allows (`on`, `off`, or its own short list), and only when that word is letters, digits and hyphens, 16 at most. Anything else is shown as `set`, never as the text, so a secret pasted on the wrong line can't reach the phone, and nor can an address, even one the hub allows. A setting with no line shows the default the hub would use, marked as not set, or nothing when there isn't one to show.
- `GET /settings`, behind `SETTINGS` (off unless set), is read by the phone's login, the hub's token and Jarvis's token; the wall's token is refused, and in guest mode everyone is.
- It changes nothing. Flipping a switch stays the chore from record 0097, with its yes, and only for the switches that chore already flips; the list only says which those are.
- Jarvis's switches are grouped the way the How Jarvis works page already groups them, so there's one grouping of his, not two.
- The wall's Switches page (record 0097) draws from the same list while `SETTINGS` is on (added on 9 Dec). What goes to the wall's token is cut down: for each category its id and its name, and for each switch its name in the file, its plain name and whether the list counts it as on. Never a value, not even one of the allowed words, and never the chore that would flip it, a warning, a category's blurb or anything a later patch adds to the list: the hub picks those fields one by one, and tests plant a value and extra fields and check that none reaches the reply. In guest mode the hub sends the wall exactly what it sent before, and `switches` on `WALL_PRIVATE_PAGES` still hides the page from guests altogether.
- `GET /settings` itself still refuses the wall's token. Only the wall's own page route sends the cut-down list.
- The wall checks what it's sent before drawing any of it (exactly those fields, plain letters, digits and a few marks in a name, a most for the categories and for the switches in one). If the check fails, or there are more categories than fit, it draws the page from record 0097 and says so: never a blank page, and never the text it refused.

## Confidence and the case against
Fairly sure of the shape. The strongest case against is that a hand-written list goes stale. The test fails closed: any name in capitals in quotes in `config.ts` or a module's settings file, and anything read as `env.NAME`, that is in neither the list nor the test's own not-a-switch list fails it. But a setting read by name in some other file through a helper of its own would be missed until someone noticed it wasn't on the page. The first version of the test only knew the helpers by name, and a reviewer found 14 names it had missed (none a switch). The second is that the names are mine, written from the README and checked against it once by a second reader, and a few may still not be what Phil would call them. The third is one assumption: an on-or-off switch with no line, in a module the hub's `picked` note doesn't cover, is shown as off because every such switch is off unless set; one that was on by default would be shown wrongly.

On the wall reading the list: fairly sure it's acceptable. The wall's token could already read which of the 23 main switches are on, whether `LOGIN_GUARD` and `LOGIN_SESSIONS` are on, and every other wall page; the names are the hub's own words from a public repo; so the only new fact is which of the other switches are on. The strongest case against is that `SETTINGS` was switched on to give the phone a page and now also widens what the wall's token reads, and that what the wall is sent says which of the protections under Logins, privacy and lockdown are off: whoever holds the wall's token can read that, and anyone looking at the wall sees how many are off and the names of ones that are on. A switch of its own would keep what the phone sees and what the wall shows as two choices, and would let Phil keep the old wall page while using the phone's list. It wasn't added because it's one more switch for one page, and the page already steps back in guest mode. If Phil wants it, it's one more condition where `app.ts` builds the page, and an entry in the list.

## Consequences
- A new on-or-off setting needs an entry in the list in the same patch, or the tests fail.
- Settings that aren't switches (times, places, keys, volumes) aren't on the list yet. The general Settings page, a different page from the Switches page, will show the few the hub holds (office days, the walk to the station) from where they're already kept, read only, as Phil chose.
- Jarvis can read which hub switches are on. He could already read the main ones from `GET /system/features`.
- With `SETTINGS` on, anyone who can see the wall, or holds its token, can tell which switches are on, but never what a setting is set to. `switches` on `WALL_PRIVATE_PAGES` keeps the page from guests.
