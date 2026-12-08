# 0202. Screen profiles: a projector or a TV, its size and how calm

- Date: 2026-12-03
- Status: accepted (Phil, 8 Dec 2026)

## Context
Phil may swap the projector for a 55-inch 4K Google TV. The wall was built for a projector: its four-corner fit (record 0082) bends the picture onto a wall, which a TV never needs, and nothing told a wall what it was shown on. A TV's browser also reports a different size from the rehearsals' 1280x720: usually 1920x1080 CSS pixels with a device pixel ratio of 2 on a 4K Google TV (Fully Kiosk's own FAQ says the Android WebView may set a ratio above 1, which changes the CSS size; a MagicMirror user saw 1920x1080 in Fully Kiosk on a Chromecast with Google TV on a 4K set), and 960x540 in some Android TV WebViews (an Ionic forum report). Giving the wall a screen's profile adds something to the picture every paired screen reads, and changes the one link the hub sends a TV: both are security-sensitive under records 0081 and 0177.

## Options considered
Where a profile lives:
- **One line in `api/.env`, `SCREEN_PROFILES=name:kind:inches:calm,...`, keyed by the screens the hub already pairs with (`projector` and `PROJECTOR_TVS`)**: chosen. It reuses the names and pairings of records 0092 and 0177, is checked at start like them, and changes about once a year.
- **Per browser, in the wall's own `localStorage`, set from a menu on the wall**: not chosen. It needs a menu driven by the remote on every screen, nothing on the hub could read it, and Jarvis and Claude couldn't answer "how big is the text on the TV".
- **Guessing from the browser's size or ratio**: not chosen. A projector and a TV can report the same 1920x1080, so the guess would be wrong exactly when it matters.

How a wall knows which screen it is:
- **`?screen=<id>` in its address, kept in that browser's `localStorage`**: chosen. The hub adds it to the link it already sends a TV (record 0177), only for a screen with a profile, and Phil can type it into Fully Kiosk's start page. Only an id of a to z, 0 to 9 and `-` is taken.
- **A per-screen token or cookie from pairing**: not chosen. It would change what the wall's token is, which needs much more care than a display hint.

What a TV's stage is drawn with:
- **A flat `translate() scale()` of the same letterbox box the fit's default gives**: chosen, so a TV never uses a saved four-corner fit. The rehearsal showed the existing `matrix3d` letterbox is already drawn as a sharp 2D scale at every size, so the visible change is the fit being off, not sharper text.

## Decision
`SCREEN_PROFILES` (off by default, needs `PROJECTOR=on`) gives each paired screen a kind, a size and a calm level. The picture gets `screens` (id, kind, inches, calm only) while it's set. A wall with `?screen=<id>` takes its profile: on a TV the corner fit, set-up, the fit chip and extra surfaces are off and the stage is scaled flat; calm and dim give that screen the low-power look (dim also at 70% brightness); and the pairing, cast and fit panels outside the stage are zoomed with it. `GET /screens` and `get_screens` (also Jarvis's) read the profiles with sizes worked out. The open-the-hub link gains `?screen=<id>` for a screen with a profile.

## Confidence and the case against
High that nothing changes with it off: the picture has no `screens`, the link is unchanged and a wall with no id draws as before (tests say so). Medium on what a given TV reports: the sizes come from Fully Kiosk's FAQ and user reports, not from Google's documentation, and no real TV was tried; the wall scales to whatever is reported, so a different size still fits.

The case against:
- **Everyone in the room can read the profiles.** The picture is read by every paired screen, guests included: it now holds each screen's id (Phil's own word for a TV, like a room), kind, size and calm. That's no more than the TVs card shows, but it is new in the picture.
- **The link sent to a TV changes.** It's still only the wall's own address built by the hub, with an id from `api/.env` checked against the TV list, never from a request, Jarvis or the AI.
- **A screen id in an address can be typed by anyone at that screen.** The worst it does is pick another screen's look on that one browser; it opens nothing and reaches nothing new.
- **Size doesn't change the layout.** The stage is designed at 1280x720 and keeps its proportions on every screen, so a smaller TV shows smaller text; size is reported (`smallTextMm`) rather than used to enlarge text, which would need every page redone.

## Consequences
- With `SCREEN_PROFILES` off or unset nothing changes, `GET /screens` is a 404 and nothing new is connected to or installed.
- Logs hold counts and milliseconds only, never a screen's name, id or link.
- Text sized by screen size, a profile set from the phone, per-screen pages or a profile for a screen the hub doesn't pair with each need their own decision.
