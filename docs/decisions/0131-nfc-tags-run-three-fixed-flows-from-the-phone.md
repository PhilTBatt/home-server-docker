# 0131. NFC tags run three fixed flows from the phone

- Date: 2026-11-29
- Status: replaced by @@RECORD:most-switches-go@@

## Context
Phil wants NFC tags by the bed and the door: "I'm up", "leaving now" (away mode and his train) and "bedtime". Tags cost about 5 pounds each, so the flows come first as big buttons on the hub app's Home tab, to see which get used before buying any. Chrome on Android reads and writes tags from a web page with Web NFC (Chrome 89 and later, HTTPS and top-level pages only, the page visible and the phone unlocked: developer.chrome.com/docs/capabilities/nfc). A tag is a physical object anyone could write or swap, and a read changes the hub's mode without a yes, so it gets a record.

## Options considered
Where a flow runs:
- **A new API route that does the steps** (`POST /nfc/<flow>`): not chosen. It would repeat the modes and morning routes' checks and events inside a second module, and wire three modules into it in `app.ts`.
- **The phone page, through the routes it already uses**: chosen. "I'm up" is `POST /morning/up` (while `MORNING` is on) and, in bedtime only, `POST /mode` normal, as Jarvis's I'm up already does; "leaving now" is `POST /mode` away and `GET /trains`; "bedtime" is `POST /mode` bedtime. Each with `"by": "phone"`, so every check, refusal and event is the one the mode buttons get. `GET /nfc` (the hub's token, never the wall's) only says it's on and gives the three fixed tag texts.

What a tag holds:
- **A link to the hub page that runs the flow when opened** (Android opens a URL tag even with Chrome closed): not chosen. Any page or message could link to it and switch the mode when tapped, the same as a forged request, and opening it would need its own decision.
- **A text record of exactly `homehub:up`, `homehub:leave` or `homehub:bedtime`**: chosen. Read only while the hub page is open and listening; anything else is "not one of the hub's" and does nothing. The page can write these three texts to a blank tag itself, so no other app is needed.

Guest mode:
- **Let a tag end guest mode, like the mode buttons can**: not chosen. A guest can touch a tag on the bedside table.
- **No flow does anything in guest mode, or when the mode can't be read**: chosen. Guest mode still ends from the mode buttons.

## Decision
With `NFC=on` in `api/.env` (off by default; not a switch chore, so the runner's list doesn't change; while on, `/system/features` lists `nfc: true`, so the phone page asks `GET /nfc` only then), the Home tab shows a Tags card with the three buttons, and on a phone with Web NFC a "Listen for tags" button and "Write a tag". Once Phil has allowed NFC for the page, it listens by itself whenever the page loads. The same tag again within 5 seconds is ignored, and nothing a tag holds is shown or sent anywhere.

## Confidence and the case against
High that nothing changes with it off (one `GET /nfc` that answers 404). Medium that the steps are the right ones; they're Claude's reading of the three flows.

The case against:
- **A tag acts without a yes.** Anyone who can write a tag and get it to the phone while the hub page is open can start bedtime or away mode. Both are undone with one tap, and in guest mode nothing happens.
- **The page must be open and on screen.** Web NFC stops when the page is hidden or the phone is locked, so a tag on the door does nothing from the lock screen. A link tag would work from anywhere, which is what was ruled out above.
- **The steps run in the browser.** If the phone loses the API between two steps, the first one stays done (away mode on, no train shown); each step's outcome is said in the card.
- **Web NFC is Chrome on Android only**, and not a standard elsewhere (MDN marks it experimental). Without it the card is the three buttons alone.

## Consequences
- With it off, `GET /nfc` is a 404 and the Tags card stays hidden.
- Adding a flow, a tag text, a link tag, or a step that isn't an existing phone route needs its own decision.
- No new source: the flows read the mode, the morning and the trains the hub and Jarvis already have, so there's no new MCP or Jarvis tool.
