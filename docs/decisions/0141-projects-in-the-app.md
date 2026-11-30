# 0141. Projects in the app, and the API reading the brain

- Date: 2026-11-29
- Status: accepted

## Context
Phil asked for "a nice couple pages" in the hub app for his projects (patch 107, building on record 0140): a card per project, and a page for each with a commit timeline, its to-dos, what the brain has on it, the next step (which he types) and an "add an idea" box that sends to the brain's inbox. Two parts are new for the API. Until now it could only count and add notes in the brain's inbox (`/memory/inbox`), never read a note; "what the brain has on it" needs it to read the brain. And it's the first page that shows lines from Phil's notes outside Jarvis.

## Options considered
What the brain has on a project:
- **The API searches the brain itself, read-only, for the repo's name, by the rules of Jarvis's `search_files`**: chosen. It's how the existing memory tools search (capitals ignored, the first 50 KB of each file, never `.git`), with tighter caps for a phone: 8 notes, 3 lines each, 200 characters a line.
- **Ask Jarvis**: not chosen. He runs on demand and costs API credits; a page can't wait on him.
- **A hand-kept list of notes per project in `api/data`**: not chosen. It would go stale, and Phil would have to keep it.
- **Mount only one folder of the brain**: not chosen. Project notes can be anywhere (areas, inbox, index), and the brain's layout is Phil's to change.

Claude's picks, each easy to change:
- **A switch, `PROJECTS_BRAIN`, off by default**, and only counting while `PROJECTS` lists repos. With it off the brain route is a 404 that says so, and the page leaves the brain card out.
- **The search words come only from the repo's name** (as it is, with spaces, and run together; a name under 3 characters only as it is, as a whole word), never from the request: the route takes no words or path, so it can't be used to search for anything else or read a file by name.
- **The hub's token only**, never in `wallReads`, and **refused in guest mode** (403), as Jarvis has no brain in guest mode.
- **Kept a minute per project** in memory, so opening a page twice doesn't walk the brain twice.
- **The mount**: `~/hub-memory` read-only at `/brain` in `docker-compose.yaml`, always there, read only while the switch is on. Compose can't add a mount by a setting in `api/.env`, and an add-on compose file would need a host script to start the API, which nothing else does.
- **No new Jarvis or MCP tool**: Jarvis already searches the brain himself, and Claude Code's brain session reads it directly; a hub tool returning note lines would be a second way in that adds nothing.
- **Ideas** go through the existing `POST /memory/inbox` (needs `MEMORY_UPLOAD=on`), as a note titled "Idea for <repo>" starting with a `Project: owner/repo` line. Nothing new writes to the brain.
- **The tab** shows only while `GET /projects` answers, so with `PROJECTS` empty the phone page is as before. No GitHub writing (adding a to-do as an issue stays off, as record 0140 says).

## Decision
The phone page gets a Projects tab reading the projects module, with the next step typed there and ideas sent to the inbox. With `PROJECTS_BRAIN=on` the API searches the read-only brain for each project's name and shows up to 8 matching notes' lines on that project's page, to the hub's token only and never in guest mode.

## Confidence and the case against
Medium-high for the pages; medium for the brain read.

The case against:
- **The API can now read all of Phil's notes.** The API is reachable from every device on the LAN and the tailnet. The route only returns lines that name a listed project, takes no path or words, needs the hub's token and follows no links, but a bug elsewhere in the API (or someone with the token) could now reach notes that before were only on the brain's own mount for Jarvis. The mount is read-only, so nothing can be changed through it.
- **The mount is there with the switch off.** "All off means nothing changes" holds for what the API does, not for what it could read. Removing the mount by hand is the way to be sure, and the README says where it is.
- **Note lines on the phone.** Lines from Phil's notes show on his phone page, where anyone holding the unlocked phone could read them. Guest mode refuses the search, but the phone page itself isn't locked by guest mode.
- **The name may not be how he writes about it.** A repo called `card-game` finds "card game" and "cardgame" but not "the deckbuilder". Search words chosen per project would find more, at the cost of another setting.

## Consequences
- Phil sees, edits and adds to his projects from his phone without GitHub writes.
- The API has a second brain mount, read-only; any other read of the brain (a whole note, a path from a request, another route, or a Jarvis or MCP tool for it) needs its own record.
- Searching with words chosen per project, or adding to-dos to GitHub, would each be a new decision.
