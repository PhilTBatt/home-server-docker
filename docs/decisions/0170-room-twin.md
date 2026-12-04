# 0170. The room in 3D: three.js in the browser, and drafts only for the AI

- Date: 2026-11-30
- Status: accepted; since patch 198 a first draft from the AI in an empty room stays a draft, rather than becoming how the room is now and what the wall shows (the 2 Dec review of 111 to 156, OUT-6)

## Context
Patch 153 adds a 3D twin of Phil's room, built by hand from his measurements, so he can try layouts and see where the projector's picture lands before moving anything (Phil: "handy for room design"). Drawing in 3D needs a 3D library, a new package; Phil said yes to three.js (30 Nov, answer 15). The projector's chip is the weakest screen in the house, so where it runs matters. Phil also wants Jarvis to help design layouts, which means the AI writing something for the first time in this module.

## Options considered
- **three.js** (chosen, Phil's yes): MIT, no dependencies, released about monthly. 0.187.0 was npm's latest on 30 Nov (published 30 Oct). Pinned exactly, with its integrity hash in `hub/package-lock.json`, installed and bundled by the existing build (record 0145) with no install scripts.
- **Drawing it with plain canvas 2D or SVG in isometric**: no package, but no turning the room, no picking things in 3D and no real ray casting for the beam on the phone.
- **Babylon.js or another engine**: bigger, and Phil said yes to three.js only.
- **`@types/three` for the types**: a second package with its own dependencies. Rejected: `hub/src/three.d.ts` declares by hand only what `room-scene.ts` uses.
- **Where it runs**: Claude's pick is the phone or laptop by default (`hub/room.html`), and the wall only with its own switch, `WALL_ROOM_TWIN`, off. The wall's page draws once per change, never in a loop, at one pixel per pixel, asks WebGL for low power, and lets its WebGL context go when the page shuts.
- **Where the beam is worked out**: in the API (`beam.ts`), so Jarvis, Claude Code, the phone and the wall all get the same answer. The phone shows the beam after each change saves, a moment late, rather than keep a second copy of the maths in the browser.
- **What the AI may do**: read everything (`get_room_twin`), and add drafts (`save_room_layout`, `POST /room-twin/drafts`), marked `ai`, replacing only its own drafts that aren't current. It can't change Phil's layouts, make one current, show one on the wall, or change the room's size. Jarvis asks a yes for every draft (`hubActionTools`), though a draft changes nothing in the room, because it's still the AI writing to the hub's disk. Claude Code asks too, as for every MCP action.

## Decision
three.js 0.187.0 draws the room in the browser only, on its own page for the phone and laptop, and on the wall only with `WALL_ROOM_TWIN=on`. Everything is behind `ROOM_TWIN`, off by default. The AI reads the room and writes drafts only, each with a yes in Jarvis.

## Confidence and the case against
Confident about the package and the switches; less sure how the projector copes, since there was no projector to try it on. In headless Chrome the wall's page drew in one frame with the software renderer, and the three.js chunk is about 550 kB (140 kB gzipped), which the projector has to download over Wi-Fi and parse each time the page opens; Caddy doesn't compress the hub's files.

The case against:
- **Outside code on every screen that opens the page.** A bad three.js release, pinned here, would run in the browser with the screen's login, as any hub page can. The policy (`script-src 'self'`, `connect-src 'self'`) still stops it loading or sending anything outside. Updating it is a change to review like any code change.
- **WebGL is a big surface in the browser.** Only pages that load three.js use it; no other hub page does.
- **A yes for every draft may be too many.** If Phil finds it tiresome, moving `save_room_layout` to `hubNoYesTools` is its own decision.
- **The beam is approximate**: no lens shift, furniture as solid boxes, quarter turns only.

## Consequences
- The room page and the wall's room page need the Preact build; `hub-update.sh` now builds after a pull while `ROOM_TWIN=on` too.
- Moving three.js to another version means changing `hub/package.json` and its lock file, checking `hub/src/three.d.ts` still matches what's used, and checking the release's licence.
- Anything that lets the AI change a layout Phil made, make one current, or reach anything outside the hub from this module needs its own record.
