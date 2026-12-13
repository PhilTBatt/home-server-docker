# 0236. The phone's login only changes things from the hub's own pages

- Date: 2026-12-09
- Status: proposed

## Context
A browser that's logged in to the hub sends its login cookie by itself, so the hub has to be sure a request that changes something really came from one of its own pages and not from a page somewhere else that the same browser has open. Until now one rule did that for every route but one: the login cookie is `SameSite=Strict`, which tells the browser not to send it with requests another site's page makes. Only `POST /settings/flip` also looked at where the request said it came from (record 0231, which noted the rest as "a separate decision"). Phil asked for more security fixes on 8 Dec, verified ones only; this is that separate decision.

What I checked before building anything:

- **How the phone's pages send changes.** Every page under `hub/` (the phone page, Switches, Settings, the share page, the Google and Spotify sign-in pages, the room page, the pong pad, the wall) sends every change with `fetch` to its own `/api/...` address, with a method and nothing else special: 116 places in 34 files. No page has a form that posts by itself (no `<form>` has a `method` or an `action`, so a form that somehow submitted would only reload its own page), none uses `sendBeacon`, `XMLHttpRequest`, a WebSocket or a service worker, and no `fetch` sets a `mode` or `credentials`. The share target (record 0229) is a `GET` that opens `share.html`; the page posts only when Phil taps, with the same kind of `fetch`. Spotify's sign-in comes back as a `GET` to `spotify.html`, and Google's is pasted into `google.html`; each page then posts with `fetch`. So there is exactly one kind of sender to reason about.
- **What a browser sends with that.** By the Fetch standard, a `fetch` that isn't a `GET` or `HEAD` always carries `Origin`, and because `fetch` works in `cors` mode the hub's `Referrer-Policy: no-referrer` doesn't blank it (it would for a plain form post, which would say `Origin: null`). `Sec-Fetch-Site` is `same-origin` for a page's request to its own address. Chrome has sent `Sec-Fetch-Site` for years and Safari since 16.4 (March 2023); a browser that doesn't send it is judged on `Origin` alone.
- **What `SameSite=Strict` does and doesn't cover here.** A "site" for cookies is the scheme plus the name's registrable part. `.home` isn't on the public suffix list, and the list's rule for an ending it doesn't know is to treat the last label as the suffix, so the registrable part of `hub.home` is `hub.home` itself. That makes `jellyfin.home`, `requests.home`, `sandbox.home` and every other name Caddy serves a different site from `hub.home`, and `Strict` already keeps their pages out. I'm fairly sure of this (it's how Chrome reads names with an ending it doesn't know), but it couldn't be tried in a browser here. What `Strict` doesn't cover is the same name on another port or over plain http, because a site ignores the port, and in browsers without "schemeful same-site" (Safari, and Firefox unless a setting is changed) it ignores http against https too. On this server that is: Jellyfin's own published port (`http://hub.home:8096`, or the server's own name with `:8096`), and anything that can answer plain `http://hub.home` on the home network in Caddy's place. Chrome has counted http and https as different sites since 2021 (version 89 to 91, depending on who you read), so on Phil's Android phone those are already kept out.

So I found no request that gets past `Strict` on Phil's own phone today. This is a second layer under a first one that holds, plus a real gap closed for Safari and Firefox and for any browser fault or future mistake in the cookie's flags.

- **Reads that change something.** I read all 195 `GET` routes. Two change something the hub then acts on, for whoever holds a login: `GET /talk/next` takes a waiting recording off the queue (it's Jarvis's read, but nothing stops the phone's login calling it) and marks Jarvis as running; `GET /wall/wand?pointing=...` sets what the wall says it's pointing at. Others only tidy up by the clock or count a read (`/talk/status`, `/chores/:id`, `/wand/take`, `/wall/voice/next`), or spend a little of an outside allowance (searches at eBay, YouTube, Spotify, the rail feeds).

## Options considered
- **Leave it at `SameSite=Strict`:** not chosen, though it's defensible. It holds on Phil's phone. It's one layer, and it doesn't hold against the same name on another port in Safari or Firefox.
- **A token in every page that each request sends back (the classic anti-forgery token):** not chosen. Every one of 116 senders in 34 files would change, for the same protection a header check gives.
- **Check `Sec-Fetch-Site` only:** not chosen. Older browsers don't send it, and `Origin` is the older, more widely sent header.
- **Check on each route, as the flip does:** not chosen. 174 routes change something; one place in the API's lock is one thing to test and can't be forgotten on a new route.
- **One check in the lock, for the phone's login only, on everything that isn't a `GET` or `HEAD`:** chosen. `Origin` must be exactly one of the hub's own addresses (`https://hub.home`, and `https://` plus `HUB_HOSTNAME` when that's set: a fixed list, never read from the request), and `Sec-Fetch-Site`, if sent, must be `same-origin`. It uses the flip's own two functions (`ownOrigins`, `fromOwnPage`) rather than a copy.
- **Also cover tokens sent in a header (the hub's, Jarvis's, the wall's, the location and game tokens):** not chosen. A browser never adds those by itself; a page elsewhere would have to know the token. Scripts and devices send no `Origin`, so they'd all break.
- **Also cover the wall's cookie:** not chosen. It reaches only the wall's reads and two posts (an answer to a card, keeping a page), it's `SameSite=Strict` too, and screens on the wall run browsers I know least about (a kiosk app, a console's browser), where a wrong refusal is most likely and hardest for Phil to see.
- **Also cover logging in and logging out:** not chosen. They run before anyone is identified. A login needs the token itself, which a page elsewhere doesn't have. A forged logout costs typing the token again, and refusing a real one would leave a device logged in that Phil wanted out.
- **The two reads that change something:** covered, with the half of the rule a read can carry. A browser sends no `Origin` with a read of its own page's, so for `GET` and `HEAD` of `/talk/next` and `/wall/wand` the request is refused only when it says it came from elsewhere (`Sec-Fetch-Site` other than `same-origin`, or an `Origin` that isn't the hub's). A browser too old to send `Sec-Fetch-Site` gets through, as before. The alternative was to leave reads alone entirely, as the brief put it; I covered these two because one of them destroys something. The better fix for `/talk/next` is to make it Jarvis's alone, which is a change to the talk routes for another patch.
- **On by default:** not chosen. Phil's rule is off by default, and this one can lock him out of buttons (below).

## Decision
`LOGIN_ORIGIN_CHECK`, off unless set to `on` in `api/.env`, needing no other setting, and never flipped by a chore or from the phone (it's a `desk` setting: switching it off weakens a protection, and if it's what broke the page, the page couldn't switch it off anyway).

With it on, when the API's lock finds the phone's login (either cookie), and before anything else happens:
- a request that isn't a `GET` or `HEAD` must carry an `Origin` that's one of the hub's own addresses, and a `Sec-Fetch-Site`, if there is one, of `same-origin`;
- a `GET` or `HEAD` of `/talk/next` or `/wall/wand` must not say it came from elsewhere;
- anything else is refused with a 403 in fixed words that name the setting, before the route runs and before the login's cookie is renewed. The refusal is logged at warning level with the method, the route's pattern, whether there was an `Origin` at all, which of the four known `Sec-Fetch-Site` words was sent (or "other", or "not sent") and a running count. Never the `Origin`'s text or any other header's. It isn't counted as a wrong token, on the Shields page or towards `LOGIN_GUARD`'s pause.

With it off, the lock runs the same code it always did and the settings the hub reads come out identical; a test sends the same 154 requests (11 kinds of change, each from 13 other places and from the hub's own page) with it off and with the line left out, and every one gets what the hub answered before.

`POST /settings/flip` keeps its own check whatever this says, including for the hub's token.

These were my picks, not discussed with Phil: the setting's name, covering the two reads, leaving logout and the wall's cookie alone, and the words of the refusal.

## Confidence and the case against
Sure of the code: it's twelve lines in the lock and a small file beside the login routes, the rule itself is the flip's, already tested, and 33 ways of breaking it by hand each failed a test. Fairly sure of the reading of the standards. Not sure it's worth switching on, and Phil should decide that knowing:

1. **It can lock him out of buttons.** If any browser he uses sends a change without the hub's `Origin`, every button in that browser stops working (reads still work, so pages still draw) until he sets it to `off` at the desk and restarts the API. By the standards no current browser does that for a `fetch`. The ones I'd watch are an in-app browser inside another app, a privacy extension that strips headers, and the kiosk app or console browser if he ever logs in on the wall's screen with the token rather than pairing it. None of that could be tried here: no phone, no Safari.
2. **Nothing I found needs it on his phone.** On Chrome the cookie rule already keeps out everything this keeps out. The gain is for Safari and Firefox (the same name on Jellyfin's port, or plain http), and for the day something about the cookie changes.
3. **It trusts the browser's headers.** That's right for this threat (the browser is honest, the page isn't), but it does nothing against someone who has the token or the cookie itself, who can send any header they like.
4. **The server's own name must be told to the API.** If `HUB_HOSTNAME` is in the top-level `.env` for Caddy but missing or different in `api/.env`, the hub opened by that name can read but not change anything. That fails safe, but it will look like a broken page.
5. **A later page that posts a plain form, or uses `sendBeacon`, would be refused** (`Origin: null` under the hub's no-referrer rule). That's noted in CLAUDE.md; nothing checks it automatically.
6. **A refused request still counts as the device being seen**, with a login per device: the lock has to look the cookie up to know it's a login at all.
7. Safari versions between 16.4 and the fix of April 2024 had a fault that made `Sec-Fetch-Site` wrong for some page loads under a no-referrer rule. From what I could read it affected opening pages and frames, not `fetch`, but I couldn't confirm that for those versions.

## Consequences
- A second layer under every route that changes something, in one place, including the older chores at `POST /chores` that record 0231 pointed at.
- New pages must keep sending changes with `fetch` to their own address.
- If it's ever made the default, the wall's cookie and logout should be looked at again, and `GET /talk/next` given to Jarvis alone.
- It rules nothing out: it's one line to switch off.
