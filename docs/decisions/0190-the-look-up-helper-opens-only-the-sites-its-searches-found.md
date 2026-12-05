# 0190. The look-up helper opens only the sites its searches found

- Date: 2026-12-02
- Status: accepted (behind `JARVIS_WEB_FOUND_ONLY`, off by default; Phil chose a switch on 1 Dec); since 5 Dec it also holds for page runs with `JARVIS_WEB` off (below)

## Context
The Claude Code helper that does Jarvis's look-ups can search and open pages. The address guard (records 0065 and 0066) refuses private addresses, but any public site can be opened. The 30 Nov security review (INJECTION-1) picked "only open pages from the search's own results" so that a page, or text Jarvis read, can't send the helper to a site that collects what's in the address. ChatGPT's second opinion showed that alone doesn't close the search words themselves as a way out, which record 0188 deals with; this closes the page addresses.

## Options considered
- **A PostToolUse hook on WebSearch writing the sites**: not chosen. Whether Claude Code runs it for its search tool couldn't be checked here, and Jarvis already reads the run's search results for the wall.
- **Jarvis writes the found sites to a file in the helper's folder as each search comes back, and the guard reads it**: chosen. The file's path is the guard's argument, so nothing depends on the hook's working folder.
- **Allow subdomains of a found site**: not chosen. A found `example.org` doesn't vouch for `anything.example.org`.

## Decision
`JARVIS_WEB_FOUND_ONLY=on` (with `JARVIS_WEB` on and `JARVIS_WEB_BY=claude`) gives the guard the look-up's own `.searched-sites` list; a page is opened only on a site in it, `www.` or not. Off, nothing changes.

Pages (added when this batch was moved onto 176): 176's `make_wall_page` runs a second Claude Code that, with `JARVIS_PAGES_WEB=on`, searches and opens pages through the same guard, but was given no list, so with this setting on it still opened any public site (checked by running the guard with a page run's own settings). Now a page run with the web gets the same: its own `.searched-sites`, kept beside its working folder rather than in it (that helper can read files in its folder; nothing it reads needs the list), empty before it starts, written by Jarvis as each of its searches comes back, and a list that can't be written stops the page (`no site list`). The guard's refusal says "this run's" rather than "this look-up's", since it now speaks to both. The page lines in the look-up log were already marked `onlyResults` while it was on, so they now say what happened; the page's numbers in the answer log carry it too. It still needs `JARVIS_WEB` on with `JARVIS_WEB_BY=claude`: with only `JARVIS_PAGES_WEB=on` it can't be set.

Pages whatever the look-up setting (added 5 Dec, a default Phil left to Claude): until then the setting was refused unless `JARVIS_WEB` was on with `JARVIS_WEB_BY=claude`, so with look-ups off, or done by the API helper, a page run with `JARVIS_PAGES_WEB=on` could open any public site, and there was no way to narrow it. Now `JARVIS_WEB_FOUND_ONLY=on` is accepted with `JARVIS_WEB` on and `JARVIS_WEB_BY=claude` or with `JARVIS_PAGES_WEB=on`, and a page run with the web gets its own list whatever `JARVIS_WEB` says. The switch is the same and still off by default; only where it's allowed widened. Nothing had to move out of the look-up tool: the page runs' list was already the page helper's own (`claudePageHelper`), and the outside-text watch already has its own copy for pages when there's no look-up tool (`createOutsideWatch`). The other way, making it follow `JARVIS_PAGES_WEB` alone with no switch, was not chosen: every new setting is off by default. A test reads the config with `JARVIS_WEB` off and runs a page run's real guard command for a site its search didn't find; it's refused as not found.

## Confidence and the case against
High that a page off the list isn't opened, because the guard fails closed: no list, an empty one or one it can't read refuses, and a list that can't be written stops the look-up. The list is read from each search's result only after that search's own heading (`Web search results for query: "<its words>"`, the form the Claude Code program Jarvis installs uses), and only from `Links:` blocks that start a line, so search words holding a made-up `Links: [...]` add nothing (the 2 Dec review of 191 to 194, B5-1). If a new Claude Code changes that heading, every page is refused until Jarvis is updated, which shows in the look-up log. What it doesn't stop: the search engine's own text summary sits in the same result, so a page summarised there could still hold a line that starts `Links: [`; and the helper picks its own search words, so a page it reads can steer it to search for a collecting site and then open it, if a search engine returns that site. It narrows which sites are opened; it doesn't make a determined page harmless. Medium that it never refuses a page it should open: the list is written when Jarvis reads the search's result from the helper's output, which in practice is long before the model asks for a page, but nothing forces that order. A refused page shows in the look-up log as refused.

## Consequences
- A look-up can't follow a link from one found page to a third site.
- The API helper (`JARVIS_WEB_BY=api`) only searches, so it isn't affected.
- A page can't use a site its brief names unless a search finds it.
