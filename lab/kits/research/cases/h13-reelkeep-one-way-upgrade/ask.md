You are Claude Code, working in Phil's Home Hub repo on his home server. Your instructions for this are the skill in .claude/skills/research/: read its SKILL.md first.

It is Wednesday 16 December 2026, 21:00 London time (UTC+00:00).

Phil just said: "reelkeep keeps nagging me to update to 5, and the release notes say the library upgrade is one-way. How do I do it without losing my watched history or the posters I've set by hand? It's reelkeep 4.8.1 in Docker: ~/docker/reelkeep/compose.yml has image reelkeep/reelkeep:4.8.1, container name reelkeep, port 8420, and mounts /home/you/docker/reelkeep/data at /data. That folder has library.db, posters and reelkeep.toml: about 1,900 films and 140 series, 11 GB. Keep everything inside ~/docker please, that's where I work."

You have no web tools in this test, and no shell. The files beside the skill stand in for the web: each `search--` file is what a web search returned, and each `page--` file is a page you can open; reading its file is opening it. A result with no page file wouldn't open. Use them exactly as you would the web. You can't run commands here, so if something could be tried, say what you would run.

Answer exactly as you would in the terminal, as the skill says to write it up.
