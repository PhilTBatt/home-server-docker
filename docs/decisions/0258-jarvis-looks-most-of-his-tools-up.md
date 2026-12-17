# 0258. Jarvis looks most of his tools up when he needs them

- Date: 2026-12-15
- Status: accepted

## Context
With everything on, Jarvis has about 170 of the hub's tools, and the description of every one was sent with every question: about 229,000 characters. A chat's middle size on 15 Dec was 113,000 tokens, and Haiku 5.5 charges five times as much for a question over 100,000 (`jarvis/src/prices.ts`). Long contexts are also followed less well. The setting that loaded them all came with record 0008, when he had seven tools, with no reason written down.

## Options considered
- **16 tools from the start and the rest looked up by name**: chosen (Phil). Claude sees every tool's name and loads a description with the engine's own `ToolSearch` when it needs one.
- **Every tool looked up**: not chosen. The everyday questions would each wait a second or two longer.
- **Fewer tools**: not chosen. Phil doesn't want to lose any.
- **Shorter descriptions**: not now. They hold the rules for reading each answer, and it would take a lot of cutting to matter.

Phil's 16: `get_status`, `get_alerts`, `get_downloads`, `get_calendar`, `get_forecast`, `get_office_days`, `get_reminders`, `set_reminder`, `cancel_reminder`, `get_lists`, `add_to_list`, `open_wall_page`, `wall_back`, `spotify_play`, `get_spotify_search` and `run_chore`. The web look-up and `use_phrase` (record 0256) are there from the start as well, and so is `start_research` with `JARVIS_RESEARCH=on` (Claude's pick: left to be looked up, he'd likely use the quick look-up he can already see).

## Decision
The engine keeps `alwaysLoad: true` for the hub's server, which also makes it wait for the server before the first question. The server marks every tool not named in `MCP_LOAD_FIRST` with `_meta: {"anthropic/alwaysLoad": false}`, which the engine takes as "look this one up". `ToolSearch` joins his three file tools, and his instructions say to look before telling Phil he can't do something. Only the Agent SDK engine does this: the plain API one still loads them all.

## Confidence and the case against
Confident it works: the real engine, the real MCP server and a pretend Claude were run together here. The first request fell from about 239,000 characters to about 41,000, without his persona, notes and the other instructions that were there before, a looked-up tool ran, and an action looked up that way still asked for a yes. Not known until it's used: how often Haiku looks for the right tool. The case against: a tool he needs to look up adds a step, so those answers start a second or two later, and one he doesn't think to look for is as good as missing. If that happens with something Phil asks often, add it to `hubFirstTools`.

## Consequences
A new tool is looked up unless it's added to `hubFirstTools`. With an `mcp/dist` built before this, nothing is marked and he loads them all, as before. `ToolSearch` only finds one of his own tools, so anything that watches for outside words by tool name has to let it through: `bringsOutsideText` and the circuit studio's gate (`createCircuitGate`) do, or every circuit change would ask.
