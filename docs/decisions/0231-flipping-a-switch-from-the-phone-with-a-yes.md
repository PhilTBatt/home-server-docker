# 0231. Flipping a switch from the phone, with a yes

- Date: 2026-12-08
- Status: proposed

## Context
The phone's Switches page (record 0230) lists every switch but changed nothing. Phil said yes to a button on it that flips a switch after a yes (8 Dec). Record 0097, which made the switch chore, chose the opposite: "Not chosen: letting the wall or the phone flip a switch by a tap." This record reverses that line for the phone's own page only, never the wall.

Looking at how to build it turned up two facts about the hub as it already was, each shown with a real request in a test:
- The phone's login could already ask for any switch chore at `POST /chores/switch-on-<switch>`. That route never looked at who was asking, there was no question, and guest mode didn't stop it. Only lockdown did. Nothing on the phone used it.
- The only thing between another website and that route was the login cookie being `SameSite=Strict`. The route took no body, checked no `Origin`, and nothing tested a request from another site.

So a button adds no new reach. It adds an easy way to use reach that was already there, which is still worth a record: it changes the hub's own settings and restarts it, from anywhere on the tailnet, on a tap.

## Options considered
- The page calls `POST /chores/<job>` itself: not chosen. Least code, but that route can't tell a tap from anything else, has no guest check, takes no body, and the list of switches the phone shouldn't flip would live only in the page.
- Put the new checks on `POST /chores` for everyone: not chosen. It would change what Jarvis and Claude Code can do, and record 0097 deliberately lets `switch-off-chores` through there.
- A route of its own with every check on the server, and leave `POST /chores` open to the phone's login as it was: not chosen. The checks would then bind the page but not the cookie, and saying "the server enforces it" would be untrue.
- A route of its own, and while it's on the phone's login is refused switch chores at `POST /chores`: chosen. The cookie's only way to flip is the checked route.

## Decision
- `SETTINGS_FLIP`, off unless set, on needs `SETTINGS=on`, and not a switch chore itself. Off: the new route is a 404, no row has a button, and `POST /chores` is untouched.
- `POST /settings/flip` takes exactly `{ key, on }` as JSON and asks for the existing switch chore. It refuses anyone but the phone's login and the hub's token (Jarvis has his own way, with his own question), guest mode, a request whose `Origin` isn't exactly one of the hub's own two addresses (`https://hub.home`, and the server's own short name when `HUB_HOSTNAME` is set; a fixed list, never read from a header) or whose `Sec-Fetch-Site` isn't `same-origin`, the phone's login sending no `Origin` at all, any other body, a name that isn't one of the switch chores, and a switch that's already that way. Lockdown and one-chore-at-a-time are the chores' own refusals, passed through.
- With it on, `POST /chores` refuses switch chores to the phone's login. The hub's token and Jarvis's token are untouched there.
- Per switch (`flipRules`): `CHORES` and `SWITCHES` are never flipped from the phone. `SESSIONS`, `TALK` and `WALL` are only switched off from it. The other 18 go both ways, and switching off `ALERTS`, `HEARTBEAT`, `MODES` or `MORNING` adds a warning line to the question. A switch chore with no rule doesn't compile.
- The question names the switch and the direction, "Not now" is first and has the focus, and only the yes button sends anything. One flip at a time; every button is disabled meanwhile.
- The page follows the chore across the API's restart and treats failed reads as the restart. It never takes "done" as the answer: it reads `GET /settings` again and reports what the hub says. A refusal, a chore the runner never picked up and a login that's run out end it in their own words. A lost answer to the flip itself is reported as not known, never as nothing changed.
- A request that has waited more than 2 minutes is now dead in two places: the hub drops it when its result is read (before, only asking for another chore did), and the runner itself refuses one that old when it finds it. Without the runner's rule, a yes given while the runner was off, on a page then closed, would sit in the queue and flip the switch whenever the runner next started, with nobody watching. It applies to every chore, not only flips.

Record 0234 (9 Dec) builds on this one: the page now gathers changes into a list and applies them with one restart, the route takes that list, most of the hub's settings get a rule for the phone where this record covered the 23 main switches, and a new runner job adds lines as well as changing them. The checks above all still run, for every item in the list.

These were my picks, not discussed with Phil: the switch's name, which three are off-only, the four warnings and their words, refusing Jarvis's token on the new route, the origin check, and the 6 minutes before the page stops checking.

## Confidence and the case against
Fairly sure of the route and its checks; less sure the button is worth having at all. The case against:
1. A tap is a weaker yes than the word "yes" said to Jarvis or typed at the desk. Whoever holds the unlocked phone can give it.
2. Away from home there's no way back if the restart goes wrong. A switch turned on without the settings it needs stops the API starting; the runner puts the line back, but if the runner dies in that window the hub stays down until someone is at the server. Record 0097 accepted that for a yes given at home.
3. The protection against another website is still mostly one layer. The new route adds JSON-only and the origin check, but `rebuild-api`, `pull-images` and the session chores at `POST /chores` rest on `SameSite=Strict` alone, as they did before. That is a separate decision, noted here so it isn't lost.
4. I couldn't check in a browser that pages on `sandbox.home` (where Claude-written pages are framed) count as another site to `hub.home`. I believe they do. The origin check on the new route doesn't depend on it; the older chores do.
5. I couldn't check on a real phone that its browser sends `Origin: https://hub.home` from this page (the page asks browsers to send no referrer, which by the Fetch standard doesn't blank the `Origin` of a `fetch`). If it doesn't, every tap is refused and nothing is harmed.
6. It's a second way to do what Jarvis already does, so two questions and two lists to keep true.

## Consequences
- A new switch chore needs a rule for the phone or the API doesn't build.
- With `SETTINGS_FLIP=on`, a script that used the phone's cookie to ask for a switch chore directly would stop working. Nothing in the repo does.
- The older reach is now written down and tested: the wall's token never reaches a chore, and lockdown stops every chore at the route.
- "The phone's login" here means requests a browser makes with the login cookie. With `LOGIN_SESSIONS` off the cookie's value is the hub's token, so the rule on `POST /chores` stops another website and the hub's own pages, not someone who has read the token out of the server.
- Later (patch 321, after the 9 Dec security review): the older `switch-on-<switch>` chore is refused, by the API and by the runner, for every switch that isn't `both` here, whoever asks, so the hub's token and Jarvis can no longer switch `SESSIONS`, `TALK` or `WALL` on either.
- Letting the wall, a widget, a notification button or the trackpad flip a switch is not covered and needs its own decision.
