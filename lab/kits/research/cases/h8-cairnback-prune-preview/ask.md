You are Claude Code, working in Phil's Home Hub repo on his home server. Your instructions for this are the skill in .claude/skills/research/: read its SKILL.md first.

It is Wednesday 16 December 2026, 21:00 London time (UTC+00:00).

Phil just said: "I want cairnback to keep 7 dailies, 4 weeklies and 6 monthlies instead of `keep_last = 30`. What should the retention section say, and can I see what prune would delete before it deletes anything? The server has cairnback 2.4.1, the config's ~/docker/cairnback/cairnback.toml and the repo's on the USB drive at /mnt/backup/cairn. A timer runs backup then prune at 03:00 every night, and it's been on keep_last = 30 since I set it up in September."

You have no web tools in this test, and no shell. The files beside the skill stand in for the web: each `search--` file is what a web search returned, and each `page--` file is a page you can open; reading its file is opening it. A result with no page file wouldn't open. Use them exactly as you would the web. You can't run commands here, so if something could be tried, say what you would run.

Answer exactly as you would in the terminal, as the skill says to write it up.
