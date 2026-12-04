# 0191. Jarvis is only offered the hub tools he may use

- Date: 2026-12-02
- Status: accepted

## Context
On the Agent SDK engine, Jarvis's MCP server offered him every hub tool it had, and a hook refused the ones he wasn't allowed when he tried them. The 30 Nov security review (INJECTION-5) pointed out that a tool he'd be refused is still in his prompt, where text from outside the house can talk him into trying it, and that every extra tool costs prompt space on each answer. Patch 191 made the change; the 2 Dec review of 191 to 194 (B5-7) asked for this record, since it changes what he's offered with no switch.

## Options considered
- **Leave it, relying on the refusal**: not chosen. The refusal holds, but the tool's name and description still reach the model.
- **A switch, off by default**: not chosen. With the switch off he'd be offered tools he can only be refused, which is the thing being fixed, and nothing he could do before stops working with it on.
- **The MCP server told the names it may offer, through `MCP_TOOLS`** (chosen): Jarvis sets it from `allowedHubTools`, the same lists the refusal uses. Unset or blank still means every tool, so Claude Code's own `.mcp.json` is unchanged.

## Decision
`MCP_TOOLS` lists the tools by name (at most 300, each in lower-case letters, digits and underscores), and `onlyTools` in `mcp/src/tools.ts` registers only those. The hook that refuses the rest stays, in case a name slips through.

## Confidence and the case against
High that a tool he may use is still offered and one he may not isn't: a Jarvis test checks every name he may use is one the MCP server has, where the whole repo is there (in CI and `run-tests`; on his own it's skipped and says why), and the MCP tests check the filter. The case against: a hub tool added to the MCP server isn't his until it's added to `jarvis/src/hub-tools.ts` too, on both engines now. That was already true on the plain API engine.

## Consequences
- His tool list on the Agent SDK engine is shorter, so each answer's prompt is smaller.
- No switch: it only removes tools he'd have been refused.
