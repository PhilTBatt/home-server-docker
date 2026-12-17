# 0257. Jarvis says what's new only when I ask

- Date: 2026-12-15
- Status: accepted

## Context
Record 0219 had Jarvis read out what each patch added once he was quiet, five things at a time, until all of them were told. With dozens of patches a week that was a long speech every time he started, in lines that named settings, files and commands. Phil, 15 Dec: "his naming his updates isn't super useful anyway currently. maybe we just have him do it when he's asked."

## Options considered
- **Only when asked**: chosen (Phil). "What's new?" says three, how many are left, and offers the rest; "go on" says the next three.
- **Once after an update, shorter**: not chosen. It's still a speech nobody asked for.
- **Dropping it**: not chosen. Asking what he can do now is useful.

Phil also chose that everything up to now counts as already told, and that the lines are in plain words. Claude's picks, not discussed: the offer of the rest lasts two minutes or until he asks something else, and the old lines stay in the file under a heading that's never read out.

## Decision
`onWhatsNew` and its timer are gone. `jarvis/whats-new.md` is in two parts, and only the lines above `## Already told` can be said. A test refuses a line that names a setting, a file or a command, or that's too long to say.

## Confidence and the case against
Confident: it removes something. The case against: Phil may not find out about a new thing unless he remembers to ask. The steps he gets with each batch still say.

## Consequences
Replaces record 0219. A patch still adds a line for anything Phil can newly do.
