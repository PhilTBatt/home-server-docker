# Skill test kits for the lab

`bash host/lab-ai.sh kits` runs every kit here; `bash host/lab-ai.sh kits <kit>` runs one. It runs on the lab only, says how many `claude -p` runs it'll make first, and asks.

A kit is a folder, named in lowercase letters, digits and dashes:
- `kit.conf`: `KIT_SKILL` (the skill's folder name in `.claude/skills/`), and optionally `KIT_RUNS` (1 to 10, default 3), `KIT_MODEL` (the model the skill runs on, default Claude Code's) and `KIT_GRADER_MODEL` (default `sonnet`).
- `skill/` (optional): a wording of the skill to try instead of the one in `.claude/skills/`, with its own `SKILL.md`. A skill whose front matter sets `hooks`, or has a top-level line that isn't a plain lower-case `key:`, is refused; every run also passes `--settings '{"disableAllHooks": true}'`, though whether that covers a skill's own hooks isn't confirmed. Two kits with the same cases, one with `skill/` and one without, compare a new wording with the old.
- `cases/<case>/ask.md`: what's asked, with the made-up inputs and planted traps. `cases/<case>/files/` (optional): made-up files put beside it, such as a tool's answer. No links, and no Claude Code settings: `.claude`, a `CLAUDE.md` (in any folder, any case) or `.mcp.json` is refused, since Claude Code would use them.
- `cases/<case>/expect` (optional): scripted checks, one a line, `has <words>` or `lacks <words>`, matched without caring about case.
- `check.sh` (optional): the kit's own check, run as `bash check.sh <case> <answer file>` from the kit's folder; exit 0 passes.
- `rubric.md` (optional): what a blind grader (`claude -p` with no tools) passes or fails each answer on.

Everything here is made up: no real names, places, keys or accounts. Each run is a fresh `claude -p` in a folder holding only the skill and the case's files, with only the Skill, Read, Glob and Grep tools and hooks turned off. The answers and the report go in `lab/reports/` (git-ignored).

One kit isn't a skill's: `jarvis-drives` tries what Jarvis makes of the robot's camera, on pictures of a made-up room. It has a `run.sh` and no `kit.conf`, it's run on the server by itself, and `lab-ai.sh` passes it over. Its own `README.md` has the steps.
