# 0177. More than one Android TV, and opening the hub on a TV

- Date: 2026-11-30
- Status: accepted

## Context
Since record 0092 the hub switches one device, the projector, over the Android TV Remote protocol. Phil has a second Android TV on his network and said yes to the hub controlling more than one TV and to casting or opening the hub on one. Each TV is a new device on the LAN the API connects to, with its own pairing (a remote control for that TV), and a link sent to a TV makes it open something: both are security-sensitive.

## Options considered
Where the list of TVs lives:
- **One line in `api/.env`, `PROJECTOR_TVS=name@address,...`**: chosen. TV names are Phil's own words (a room) and addresses are his LAN's, so they belong with the other settings that never reach the repo. It's read and checked when the API starts, like `PROJECTOR_HOST`, and a mistake stops the API with the setting's name.
- **A JSON file in `api/data`**: not chosen. It would need its own reader, a way to edit it and a check at start, for at most a few lines that change about once a year.

What opening the hub sends:
- **The protocol's app link (`remote_app_link_launch_request`)**, which the TV opens like a link tapped on it: chosen. The library already has it (`sendAppLink`), so nothing new is added. A web link opens in whichever app takes web links; Home Assistant users report it works on some TVs and says "You don't have an app that can do this" on others.
- **Starting Fully Kiosk by its package name** (`market://launch?id=de.ozerov.fully`): not chosen. Home Assistant users report that Google's Play Store stopped honouring these launches in August 2026, and the integration's own page now calls them unreliable and recommends a link. The web link opens in Fully Kiosk too, on a TV where Fully Kiosk takes web links.
- **adb, Google Cast or Fully Kiosk's own remote admin**: not chosen. adb is ruled out since record 0092; Cast needs a receiver app; Fully's remote admin is a password-protected web server on each TV, a new login and connection.

## Decision
`PROJECTOR_TVS` (up to 4, needs `PROJECTOR=on`) gives each TV its own paired remote, with the projector's rules: a worker per press, nothing held open, wake and sleep keys only, its pairing in `projector/tv-<id>.json` (mode 600). `PROJECTOR_OPEN_HUB=on` adds `POST /projector/tvs/<id>/open`, which sends the wake key and then one link the hub builds itself: `https://` and `HUB_HOSTNAME` and `/wall.html`. The phone gets a TVs card and Open the hub on the Projector card; `get_tvs` reads the list; Jarvis's `JARVIS_TVS` code words switch a named TV and open the hub on one. Everything is off by default.

## Confidence and the case against
High that nothing changes with these settings unset. Medium that the link opens the wall on a given TV: it depends on the TV having an app for web links (a browser, or Fully Kiosk), which couldn't be checked here, and the protocol never says whether a link worked.

The case against:
- **More devices the API talks to.** Each TV is another TLS connection on the LAN whose certificate the library doesn't check, as with the projector.
- **More remote controls on disk.** Each pairing file can press that TV's buttons; they sit with the projector's in a folder Claude Code is denied.
- **A link makes a TV open something.** Only one link can ever be sent, the wall's address, built by the hub from its settings, never from a request, Jarvis or the AI, so nothing anyone says can make a TV open another page.
- **No AI tool switches a TV.** Jarvis does it only through his code words, as with the projector; a tool would need its own decision.
- **The wall's certificate.** A TV that doesn't trust Caddy's own certificate shows a warning first; and a TV without Tailscale can't resolve `hub.home`, so `HUB_HOSTNAME` and Caddy answering to it are needed for those.

## Consequences
- With `PROJECTOR_TVS` and `PROJECTOR_OPEN_HUB` unset, `config.projectorTvs` is left out, `/system/features` is as before, the TV routes are 404s, no TV is connected to and the card stays hidden. With `JARVIS_TVS` off, the words go to Claude as before.
- Logs hold a TV's number in the list, never its name, address or the link.
- Opening other pages or apps on a TV, a TV in the morning or bedtime routines, an AI tool that switches TVs, or events for TVs each need their own decision.
