# 0254. Claude Code's notes sit next to what they're about

- Date: 2026-12-15
- Status: accepted

## Context
`CLAUDE.md` had grown to 314 lines and about 435,000 characters, because every patch added a note to it. Claude Code loads the whole file at the start of every session, so each one began with about 100,000 tokens of notes, nearly all of them about parts of the repo that session wouldn't touch. Claude Code's own guide says to aim for under 200 lines, because longer files use more of the context and are followed less well.

## Options considered
- **A short `CLAUDE.md`, and every note moved word for word into `.claude/rules/`, one file for each area**: chosen (Phil). Claude Code loads a rules file with `paths` only when it opens a file those paths match, so a session gets the notes for what it's working on. Phil didn't want to lose any information, so nothing was cut or reworded in the move.
- **Cutting the notes down as well**: not now. Some are out of date or say the same as the README, but deciding which would mix a move that can be checked with edits that can't.
- **`@` imports from `CLAUDE.md`**: not chosen. Imported files are loaded at the start too, so nothing would be saved.
- **A `CLAUDE.md` in each folder**: not chosen. The API's notes are over half of the total and about modules that each need only their own, and one feature often has files in `api/`, `hub/` and `jarvis/` at once.

## Decision
`CLAUDE.md` holds what every session needs: the server, how to work with me, accuracy, safety, the everyday commands and a map of which notes are about what. Everything else is in `.claude/rules/<area>.md`, with the paths it's about at the top. A new note goes in its area's file. `host/claude-notes.test.sh` checks that `CLAUDE.md` stays under 200 lines and 10,000 characters, that each rules file has paths, that every path matches a file in git, that none is over 40,000 characters, where Claude Code cuts a file it loads this way on a model with a 200,000-token window, and that every area is on the map.

## Confidence and the case against
Confident about the size. The move was checked by comparing every note in the old file with the new ones. The case against: a rule about one part can now be missed by a session that never opens a matching file, such as one that only plans. The safety rules that apply everywhere stay in `CLAUDE.md` for that reason, and the map says to read the matching notes before planning.

## Consequences
A session starts with about 2,000 tokens of notes instead of about 100,000. A file that several areas share, like `api/src/config.ts`, loads only its own folder's general notes, so a change there needs the area's file read by hand. The notes keep growing with each patch, and the test says when one needs splitting.
