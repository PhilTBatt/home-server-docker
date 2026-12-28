---
paths:
  - "docs/drive.md"
  - "api/src/modules/drive/**"
  - "hub/drive-shared.js"
  - "hub/drive-examples.json"
  - "hub/drive-hub.test.js"
  - "jarvis/src/drive-words*.ts"
  - "mcp/src/drive-tools*.ts"
---

# Drive mode, the hub's end

- Module `api/src/modules/drive/`, prefix `/drive`, wired once by `setUpDriveMode` in `setup.ts`, behind `DRIVE_MODE`. The other pieces have rules files of their own, named `drive-*.md`. Nothing here moves a robot by itself: a stick somebody's holding does.
- `session.ts` is the rules, a plain object with its clock passed in (`createSession({ now, ... })`), so every rule is tested without waiting. `routes.ts` only checks who's asking, reads what they sent and holds a question open. Keep a rule of the drive out of the routes.
- `shared.ts` holds the same numbers and words as `hub/drive-shared.js`, and `messages.ts` the same readers. `hub/drive-hub.test.js` holds the two together and runs every example in `hub/drive-examples.json` through both. Change one, change the other.
- **When in doubt, stop.** Sticks older than 300 ms are forgotten, a controller already held when it's first heard doesn't count, and shutting the menu, another robot answering or a gap in the pad's sticks all mean let go first. Every time in it comes from `steady`, never from the wall clock, which can be put back. A change that makes the robot move when something's late, odd or missing is wrong.
- **A hand held while another is really driving can't take over when that one lets go.** In `sticks` it loses `free` (`going`), so a controller squashed under a cushion never sets the robot off or locks the driver out. The kit's `check.mjs` hands over with one still held, so two lines of its 170 fail here on purpose. Two controllers on one page are one hand to the hub, and `drive-sticks.js` swaps between them.
- The menu is worked by one hand, `menuBy`: the one whose button opened it, or after a tap the first to pick or to push past `menuPush`. The push has to start while the menu's open: a Nunchuk that's been put down leans all the way over for good. It's given up when that hand's forgotten, or a dead controller would keep the menu from everybody.
- `createPadReader` gives the pad a new boot while it says all five buttons are held, which is what `host/pad.py` says until it has looked at them again. Without it a pause under half a second reads as B, and drive mode ends.
- A gadget that drive mode lets in is told to the Gadgets page (`heard` in `routes.ts`), since a camera board and a 3DS ask for nothing else.
- **Pictures live in memory only,** one a camera, five seconds, and go when drive mode does (`forgetOld` in `session.ts`, ticked every 50 ms while it's on). Never write one down, log one, count what's in one, or give Jarvis, Claude or a guest a way to one. `logLevel: "warn"` stays on every route, and a log line holds counts only.
- `see` lets an ask be one picture ahead of the newest and wait: a screen has two requests on the go, and the second asks one past the first. Further ahead means the count started again. Answer the one ahead at once and every open screen asks hundreds of times a second (390 measured, 14 needed). So `nextAfter` asks for the first one nobody's asking for, never past the other request: after a camera stalled, going past it brought the loop back for good.
- **Who may do what is one table,** `mayDrive` in `who.ts`. `driveModeKeys` lets a gadget's key reach the module and the table says which kind may do which, so a wrong one is a 403 and not a 401. The wall's reads come from it too. A new route goes in the table, and in the lists in `keys.test.ts`.
- While it's on, `setup.ts` asks the desk once a minute to keep the wall's page `drive` (`keepPage`), which only makes a page that's already up last longer: it never opens one or takes the wall from another.
- `POST /drive/stop` works for guests, in a lockdown, and before the body's read. Keep it that way, and never put it behind anything that can fail.
- Drive mode and the Robotics studio's drive never run at once: each ends the other (`join` in `robots/drive.ts`, `stop("again")` here). The server's pad reaches both through `POST /gadgets/sticks`; `pad.ts` turns what it sends into sticks, and `host/pad.py` sends the held buttons (`b`) only when the hub's answer says `real`. Sticks with no `b` never drive it: an older service says a held trigger was let go as a drive starts. The service sends its sticks at rest whenever it can't be sure: while a press is waiting on the hub (`away`), and when the pad has said nothing at all for three seconds (`STICKS_STILL`). It leaves the trigger as it was: a trigger said to be let go when it wasn't would count as let go.
- Every message is outside text: `messages.ts` refuses a missing, extra or wrong key. A camera's name is cleaned in `readReady` before it's kept.
- Jarvis's words are `jarvis/src/drive-words.ts`. `drive-on` is in `never` in `phrase-ways.ts` and a routine that starts itself can't start it: only Phil's own words do, in his own voice when `JARVIS_VOICES` is on. Off runs from the phone with no question first. There's no tool that starts, steers or looks, on either end; `mcp/src/drive-tools.test.ts` and `drive-words.test.ts` hold that.
- `get_drive_mode` picks out what it tells (`driveTold`), and never passes the look on whole: that has places and what the sensor heard in it.
