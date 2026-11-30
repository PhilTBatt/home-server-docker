# 0147. Every feature by voice

- Date: 2026-11-30
- Status: accepted

## Context
Phil asked for more of the hub to work by voice, "not just to that task but other voice commands too": requests with a how-long ("for 10 minutes", "every 20 seconds", "on the projector", "then go back") and short chains ("open the weather for a minute then go back", "mute music and set bedtime at 11"). The yes rules stay: anything bigger than a small thing still asks first. Two new hub tools let Jarvis do things on the wall without a yes, and his code acts on more spoken words before Claude sees them, so this needs a record.

## Options considered
- **Chains split by Claude.** Claude already makes several tool calls for one request, each judged by `needsHubYes`. That handles chains of tools, but modes, the projector and most code words aren't tools (record 0092 says never give the AI a tool that switches the projector without its own decision), so "mute music and set bedtime at 11" couldn't be done. Kept, for chains that contain anything that isn't a code word.
- **A set_mode tool for Claude.** Rejected: modes are judged by whose voice it is (`unjudgedModeSay`, guest mode needing the owner's voice), which only Jarvis's own code sees.
- **Chains split in Jarvis's code (chosen).** With `JARVIS_VOICE_MORE=on`, words said out loud that split on "and", "then" or "and then" into two or three parts, every one of them a code word from a short list (a page, back, projector on or off, trains, the server check, the time, the date, find my phone, the dogs), a mode word (a mode, bedtime at, a mode for a while) or one of the new words, are done one after another, each through exactly the same path it would take said alone, so each keeps its own guest, voice and yes rules. If any part isn't one of those, the whole sentence goes to Claude unchanged. Never in a guest chat, never typed or from the phone, and never a note, a look-up, brain questions, explain or the wand (their words run on, or they talk back).
- **Pages up to two minutes only, by starting the page part-way through its two minutes.** The first build did this, with no change to the wall's page. Rejected after review: Phil's own example was "for 10 minutes". Instead the hub keeps each page's own length.
- **A timed switch back to normal, through the reminders.** The first build did this. Rejected after review: the switch still fires after a mode picked later ("gaming for 2 hours", then "bedtime", and bedtime ends at the gaming end). The mode's own `until` is replaced by any later switch.

## Decision
`JARVIS_VOICE_MORE` (Jarvis, off by default; needs `JARVIS_HUB_TOOLS=on`) adds, said out loud only:
- **A page for a while**: a page's words, or open, show, bring up or put up and its name, with "for" and 10 seconds to 10 minutes ("and a half" and decimals like "1.5 minutes" too), and optionally "then go back" or "on the projector" (which means the wall: it doesn't switch the projector on): `POST /wall/page` with `seconds`. The hub keeps that page's own length (`shownMs`, sent in the long poll only when it isn't two minutes) and takes it down itself after that; the wall's countdown, the page's details, the wand and keeping a built page all use that length. Outside 10 to 120 seconds, or a page that isn't on the list, is refused out loud and nothing opens. A private page is refused in a guest chat, as the plain page words are. Needs `JARVIS_WALL_PAGES` at `words` or `on`.
- **A mode for a while**: bedtime, gaming mode or coding mode "for" a minute to 12 hours: the mode is set as the plain mode word would, with its end as `until`. The hub's `POST /mode` now takes `until` for gaming and coding too, up to 12 hours ahead (`untilMostMs`), and goes back to normal at it, as for away and bedtime. Any later switch replaces the end. Needs `JARVIS_MODES=on`; guest and away keep their own words.
- **Music words**: pause, resume, next, previous and the music's volume (0 to 100), straight to the hub's Spotify routes, only with `JARVIS_HUB_ACTIONS=on` and `JARVIS_MUSIC_YES=changes`, the same rule under which Claude's own `spotify_pause` and the rest run without a yes. With `all`, the words go to Claude, who asks. Refused in a guest chat.
- **Chains** as above.
- **A plug for page sets** (`PageSetPlug` in `voice-more.ts`): "every N seconds" (5 to 600) is read and checked, but nothing answers it until patch 113 fills the plug.

With `JARVIS_WALL_PAGES=on` as well, Jarvis sets `MCP_VOICE_MORE=on` for his MCP server (which needs `MCP_WALL_PAGES=on`), which adds two tools, in `hubVoiceMoreTools`, allowed with no yes like `open_wall_page`:
- `open_wall_page_for`: a listed page for 10 to 600 seconds, as Jarvis.
- `wall_back`: the wall back to its main page, as Jarvis.

Both are things Jarvis may now do unasked on the wall, under `on` only, like `open_wall_page` (record 0094). Neither shows anything new: the same pages, for a time of his choosing up to 10 minutes.

The API's `POST /wall/page` takes an optional `seconds`, a whole number from 10 to 600; without it nothing changes, and the long poll's page has no `shownMs`.

## Confidence and the case against
Medium. Every part is tested with stand-ins (the parsing, the bounds, the guest refusals, chains done in turn and refused whole); how well Whisper's words match the phrases is only known in use.

The case against:
- **More words act without Claude.** A sentence that happens to split into code words (say, "projector off and go back") now does both, where before it went to Claude. The list of chainable words is short and every part must be one, but a mishearing can still do two small things instead of one.
- **Music words skip Claude**, so "pause the music" said by anyone in the room pauses it, as Claude's free Spotify controls already allowed.
- **Gaming and coding can now end by themselves** through `until`, from the phone page's API too, not just Jarvis; with nothing sending `until` for them, nothing changes. Any later switch replaces the end, so it never ends a mode Phil chose after it. That includes saying the same mode again without a time, which clears the end: he may expect "gaming mode" to keep the two hours.
- **A page can now stay up to 10 minutes**, for anyone in the room to see, guests included (private pages are still refused in guest mode). A page left up longer keeps the wall from its main page, standby and the other looks for longer.
- **Two more tools Jarvis may use unasked on the wall** (under `on` only): he could take a page Phil opened down with `wall_back`.
