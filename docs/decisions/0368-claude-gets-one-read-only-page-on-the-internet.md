# 0368. Claude gets one read-only page on the internet, off until it's turned on

- Date: 2026-12-27
- Status: accepted

## Context
Patches are built in chats that can't see the server, so every failed run meant pasting its output into a chat, often several times. Claude's custom connectors can read it directly, but they're called from Anthropic's cloud, so they need a public https address. Nothing here has been on the internet before.

## Options considered
- **A page of its own that reads only files written for it, through a Tailscale machine of its own** (chosen, by Phil): the public part holds nothing worth stealing but those files, and can't ask the hub anything.
- **The hub's own MCP server behind the same address**: more to ask, but it holds the hub's whole token, and it has tools that change things.
- **Funnel on the server's own Tailscale**: one container fewer, but it takes over 443 on the server's Tailscale address, where `hub.home` answers.
- **A report pushed to a private GitHub repo**: nothing public at all. Phil turned it down.
- **A Claude Code session on the server**: it has commands, under a user who can use Docker, which is as good as root.
- **OAuth in place of a fixed key**: the login Claude's connectors document most, but it's a login server to write and keep safe. It's the way back if fixed keys stop being offered.

## Decision
Two containers behind the `look` profile: `look`, built from `mcp/`, on an isolated network with only its tunnel, and `look-tunnel`, Tailscale's own image, which passes one Funnel address on to it. `host/look.sh` writes the answers and turns it on and off.

Phil went over it before it went in, and added four things: which switches are on, when Claude last asked and how many were refused, the last five runs, and error lines from one container's log at a time. Error lines come only from a fixed list of containers. Those that hear or say things aloud aren't on it, as that would send what's said in the room off the server, nor is AdGuard, which logs every name looked up.

## Confidence and the case against
Fairly high for what's in this repo: the page was run behind Tailscale's own Funnel code with a stand-in for its servers, and the key, no key, a wrong key and a stranger with the key each got the answer they should. Funnel on the real internet, and Claude's own connector box, weren't tried before it went in.

The case against: it's a door that wasn't there. The key is a fixed one, held by Claude too, and whoever has it and can send requests from Anthropic's addresses can read those files. The secret check looks for exact values, so an encoded one would get through. Error lines can hold names, titles and words strangers wrote, and what's taken out of them is by shape, so it won't catch everything. And what tests print is read by Claude as it decides what to build, so text planted there could mislead it. It can't run anything, and every patch is still read and applied by hand.

## Consequences
- `patches.sh` keeps what `apply` and `undo` print while the page is on, and its output goes through `tee`, so Docker's builds print plain lines rather than redrawing.
- Two containers of up to 160 MB each while it's on, about 65 and 80 MB when measured idle, and none while it's off.
- A new thing to show has to be written by `host/look.sh` and go through the same check. The page never gets a folder a container can write to.
