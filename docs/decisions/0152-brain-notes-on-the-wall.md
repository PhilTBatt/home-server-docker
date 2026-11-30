# 0152. Brain notes on the wall

- Date: 2026-11-30
- Status: proposed (behind `WALL_PROJECTS_BRAIN`, off by default; it needs Phil's yes before it's switched on)

## Context
Patch 121's round 9 project page (the ProjectPage board) has a "What the brain knows" part: the first matching line of notes in the brain that mention the project. Until now the brain's words reached only the phone's Projects tab (record 0141) and Jarvis when asked. The wall is a different place: it's seen by anyone in the room, and notes are free text Phil wrote for himself. Nobody has said yes to putting them there, so they go behind their own setting.

## Options considered
- **Their own setting, off by default** (`WALL_PROJECTS_BRAIN`): chosen. With it off the wall's page says "Not on the wall" and the brain isn't searched for the wall at all.
- **Tied to `PROJECTS_BRAIN`**, as first built: not chosen. That switch was given for the phone; turning it on for the phone shouldn't put notes on the wall too.
- **Leave the part out of the page**: not chosen. The board has it, and Phil may want it once he's seen what it shows.

## Decision
With `WALL_PROJECTS_BRAIN=on`, `WALL_PROJECTS_R9=on` and `PROJECTS_BRAIN=on`, an open project's page on the wall shows at most 2 notes from the brain (their path and first matching line, cut to 140 characters), never in guest mode. The cap of 2 holds in the API, the wall's check of what it's given and the drawing. `WALL_PROJECTS_BRAIN` on without `WALL_PROJECTS_R9` stops the API starting, saying why.

## Confidence and the case against
Medium that it's useful; the risk is what a note says.
- A note can hold something private (money, health, other people), and the search matches any note that mentions the project's name, so it can't know which ones are fine for the room. Putting `projects` on `WALL_PRIVATE_PAGES` hides the page in guest mode, but not from a friend standing there in normal mode.
- Notes are untrusted text to the wall like any other words: drawn as text, never as markup.

## Consequences
- Off (the default), nothing from the brain reaches the wall; the phone's Projects tab is unchanged.
- Showing more than 2 notes, whole notes, or brain notes on any other wall page needs its own record.
