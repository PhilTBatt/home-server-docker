# 0383. Claude Code's hub tools reach only the hub

- Date: 2026-12-28
- Status: proposed

## Context
The MCP server (record 0004) is what Claude Code uses the hub through. It's given the hub's token, and it reads titles, names and messages that come from outside. It was on Compose's default network, so its container could also open connections to every app there, to what the server publishes, to the rest of the house and to the internet, none of which it has any use for: the only address in its code is `http://api:3000`.

## Options considered
- **A network of its own, `tools`, that only the hub joins, with no way out** (chosen): the same shape as the designer's and the evolver's (records 0317 and 0332).
- **Jarvis's network, which the hub is on already**: nothing new, but that one has the internet, which Jarvis needs, and it would put the two side by side.
- **Leave it**: each of its calls carries the token anyway. But a token that can only be used from inside is worth less than one that can be sent somewhere.

## Decision
In `docker-compose.yaml`, `mcp` is on `tools` only, `api` joins it, and `tools` is internal and isolated. The hub, its tools and Jarvis can also each start only so many processes (256, 64 and 512), so that none can stop the server by starting them without end.

## Confidence and the case against
High: it was tried on a real Docker with the hub's and the tools' real images. Before, the tools' container reached the hub, another app and the server itself. After, it reached the hub and nothing else, and still answered Claude Code's hello and listed its tools. The process limits are several times what was measured: 12 for the hub, and 108 at most for Jarvis with several chats open at once.

The case against: one more network to keep in step in three places (the compose file, the security page's list and the test). A tool that one day has to ask something other than the hub will fail until it's moved, which is the point: it should ask the hub.

## Consequences
- A Claude Code session that's open when this goes in keeps its old container until it's closed.
- `host/ports.test.sh` fails if anything but the hub joins `tools`, if it gets a way out, or if the tools' code asks another address.
