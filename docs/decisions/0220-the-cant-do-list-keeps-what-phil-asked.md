# 0220. The can't-do list keeps what Phil asked

- Date: 2026-12-03
- Status: accepted (Phil, 8 Dec 2026)

## Context
Phil wants a list of everything Jarvis couldn't do: "it's where good ideas come from when using him." On 2 Dec Jarvis said "I can't stop it from here" several times and nothing kept it. The list has to keep what Phil asked, in his words, which Jarvis's logs never have ("never the words"), so it's a deliberate change.

## Options considered
- Jarvis's code spots an answer whose first two sentences say he can't, and keeps what was asked and that sentence; it also keeps a code word Phil said No to on the phone (misheard) and a question that failed: chosen. Nothing new for Claude to call, and it catches the 2 Dec case.
- A tool Claude calls when it can't do something: not chosen for now. It needs a new in-process tool on both engines and relies on Claude remembering to call it; it could come later beside this.
- Only counting, without the words: not chosen. The words are the point: they're the ideas.

## Decision
With `JARVIS_CANT_DO=on` (off by default), `jarvis/data/cant-do.jsonl` (mode 600) gets a line for each: when, which kind (couldn't, misheard, failed), what was asked and what he said, each cut at 300 characters. Never in guest mode, and never for the questions his own code writes. "What couldn't you do?" reads this week's, grouped, by his own code. "How could you improve?" sends the last 30 days to Claude, marked as information, asking for up to three fixes and promising nothing. "Clear the can't-do list" empties it, by Phil only. Nothing about Jarvis changes from the list without Phil.

## Confidence and the case against
Fairly sure of the shape, less of the spotting: a pattern on "I can't" will miss some refusals and catch some sentences that aren't ("I can't say for sure"). The case against keeping the words: it's another file with Phil's requests in it, listed on "what the hub knows about me" (the next patch) so it can be seen and forgotten from the phone.

## Consequences
Idea rounds and the lab can start from the list. A Claude tool to note refusals can be added later without changing the file.
