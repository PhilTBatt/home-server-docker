# 0229. Sharing to the hub from any app

- Date: 2026-12-08
- Status: proposed

## Context
Phil wants to share things to the wall from any app on his phone (2 Dec: "super handy and adds cooler functionality where it can be used with anything"), and a board of things to print for the links he sees in reels, waiting for when he has a printer. The plan was for his own Android app to be the share target. The hub is already installed on his phone as a web app, and Chrome on Android lets an installed web app be a share target from its manifest (the Web Share Target API), so this can work before his app exists.

Two things make it worth a record: it keeps new data about Phil (what he shared), and what's shared is words from outside the house (a page's title, a caption someone else wrote), which could carry instructions aimed at Jarvis or Claude.

## Options considered
- Wait for the Kotlin app: not chosen. The web app can do links and words today with one manifest entry and no new package.
- A `POST` share target, which can carry pictures and files: not chosen for now. The browser hands a `POST` share to a service worker, and the hub has none; adding one changes how every hub page loads and caches. Pictures wait for the app, or for a decision to add a service worker.
- A `GET` share target that opens a hub page with the title, words and link in its address: chosen. The page shows what came and keeps it only on a tap.
- Putting what's shared on the wall as a card through the cards' route (record 0183): not chosen. Cards come from Jarvis or Claude Code by token, and the format, the skill and the test kits all name those two senders. A page of its own is simpler and gives the things-to-print board at the same time.
- Sending shared things to the brain's inbox too: not chosen without Phil's say. He was asked "the wall only, or the brain's inbox too?" on 2 Dec and hasn't answered.
- Letting Jarvis or Claude Code read the list ("what did I share?"): not chosen for now. It's outside text; a later tool would need its own look.
- The hub fetching each link for a title or picture: not chosen. It would be a new outside connection to wherever a link points.

## Decision
With `SHARED=on`, off by default:
- The manifest names `share.html` as the share target, with `GET`. The page takes the shared words out of its address at once, shows them as plain text, and posts them to the hub only when Phil taps.
- The hub keeps the newest 100 shared things in `api/data/shared.json` (mode 600): a title, words, a link, a to-print mark and when. Hidden characters are stripped with the hub's shared list. A link is kept only if it's a plain http or https address with no credentials in it.
- Only the phone's own login can add, mark or remove; a token sent in a request's header can't. (With `LOGIN_SESSIONS` off the phone's login is the hub's token in a cookie, so whoever holds that token can log in like the phone, as for everything else the phone does.) The phone and the hub's token can read the list. Jarvis's token can't, and is refused the wall page's details too; the wall's token reads those details while the page is open, to draw it. No tool reads or writes it.
- The wall's `shared` page shows the newest six and up to ten to print, with each link's site name only. It opens only when asked and is private in guest mode by default. The phone's Home tab has a card with the same list, where a link can be opened.
- The store is listed on "what the hub knows about me" and can be forgotten there.
- The hub never opens a shared link.

## Confidence and the case against
Fairly sure about the shape (a page of its own, kept only on a tap, written by the phone's login alone); less sure the share sheet behaves on Phil's phone as Chrome's documentation says, since it wasn't tried on one. The strongest case against is that this builds, in the web app, something his own Android app was going to do better: a native share target takes pictures and files, works without the hub page loading first, and could queue a share made away from home. If the app arrives soon, this is a stopgap whose store and wall page the app can still use. A second case against: a kept list of outside text is one more place hidden instructions could sit, and although nothing reads it to Claude today, the temptation to add "what did I share?" will come.

## Consequences
- Home Hub appears in the phone's share sheet whenever the app is installed, even with `SHARED` off, because the manifest is one static file. With it off the page says so and keeps nothing.
- The shared words travel in the address of a request to Caddy, over https, on the home network or the tailnet. Caddy writes no access log today; if one is ever switched on for the hub's site, it must leave out the query of `/share.html`.
- Pictures, screenshots and files can't be shared until the hub has a service worker or Phil's app exists.
- Sharing needs the phone to reach the hub at that moment. Away from home without Tailscale, the page doesn't open and nothing is kept.
- If a tool is ever given the list, what it returns is outside text and has to be treated as such.
- Not checked on a real phone when this was written: that Chrome picks up the changed manifest for the already-installed app, and how the share sheet shows it.
