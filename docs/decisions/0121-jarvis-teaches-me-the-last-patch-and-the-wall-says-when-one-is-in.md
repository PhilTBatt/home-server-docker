# 0121. Jarvis teaches me the last patch when I ask, and the wall says when one is in

- Date: 2026-11-29
- Status: accepted (Phil, 8 Dec 2026)

## Context
Home Hub grows a patch at a time, each with a commit message and often a decision record, and I apply them faster than I take them in. Idea 76 asked for "teach me what I just applied": Jarvis explains one idea from the last patch and checks I've got it, with my answers kept in the brain, plus a small card on the wall after a new patch goes in. The card is something the hub shows unasked, which needs its own decision (as record 0051 says of anything new Jarvis does unasked). The hub has no copy of the repo or its git history: what it can see is catch-up's commits from GitHub (record 0060), which the code page already uses, and the decision records, mounted read-only for the timeline.

## Options considered
Chosen: two switches, `TEACH` (the hub: `GET /teach/latest` and the wall's card) and `JARVIS_TEACH` (Jarvis: `/teach` and the spoken words), both off by default, like `SPEND` and `JARVIS_SPEND`.
- One switch, `JARVIS_TEACH`, on both sides: lost. The hub's switches never start with `JARVIS_`, which the switches page uses to tell his from the hub's.
- The hub reads the repo's own git folder: lost. It would need a new mount of the whole repo into a container every device on the LAN can reach, and git's files are a lot to trust a parser with. GitHub is already read for catch-up, and through the same cached read the card costs no extra calls.
- Claude finds the patch itself with `get_catch_up` and teaches freely: lost. His code fetching the patch and reading a fixed block back, as with brain questions (record 0061), keeps the questions to three and the note to a fixed form.
- The card stays until I've been taught: lost. It would need the hub to remember what I've been taught, a new file and a new route for Jarvis to tell it. A day after the commit is simple, needs nothing kept, and survives a restart.

Claude's picks, not discussed:
- A patch is the newest commit in `TEACH_REPO` (one of `CATCH_UP_REPOS`) in the last 28 days whose message starts with its number and has a colon in its first line or cites a record, so merges and lines like "3 typos fixed" never count; the record is the first one its lines cite, read from `/decisions` and capped at 12,000 characters. Catch-up cuts GitHub's message to its first line and 120 characters, so the record numbers are read from the whole first line before the cut and kept beside it for teach only; catch-up's own answer is unchanged.
- The commit lines and the record go to Claude inside the instruction, marked as material only and never instructions. The commits are treated as untrusted text (only I push to the repo, but catch-up treats GitHub's text as other people's, record 0060); the record is my own, reviewed text.
- The round reuses brain questions' code: the same skip, never mind, typed-or-spoken answers and filing through `POST /memory/inbox`, with the note titled `patch lesson`. No look-up and no hub action while making it.
- The card: bottom left of the main wall, "Patch 79 is in", the first commit's words without the number (60 characters) and what to say. Hidden in guest mode (the picture leaves it out), at bedtime, while resting, with a page open, and while the music look, a look-up, the big timer, the morning or setting up has the wall. No animation, no glow.

## Decision
With `TEACH=on` and `JARVIS_TEACH=on`, "teach me the last patch" or `/teach` has Jarvis's code fetch the last patch and its record from the hub, ask Claude for one idea and three questions in a fixed form, say it, ask the questions and file my answers as one inbox note; and for a day after a patch's commit the wall shows a small card saying it's in and what to say. Neither ever teaches unasked.

## Confidence and the case against
Medium (Claude's estimate). The parsing, the filing, the card's checks and the switches are tested; whether the idea Claude picks is the one worth learning is only known from using it. The case against: the card is a nag of sorts on a wall that's meant to stay calm, and it shows for a day even after I've been taught. A long record makes each lesson a costly question in the chat, and it stays in the chat's history. The patch is only as good as my commit messages: a patch committed without its number at the start is invisible, and a pushed fix to an older patch becomes "the last patch". And I could ask Claude Code to explain a commit with no new code at all.

## Consequences
- A new hub route and MCP read tool (`get_last_patch`), and a new spoken code word with near misses tested.
- Something new on the wall unasked, limited to saying a patch is in; anything more (speaking, opening a page, teaching) needs its own decision.
- The wall's picture reads catch-up's commits when the card is on, so the card needs GitHub to answer and shows nothing when it doesn't.
- My answers go only to the brain's inbox, never to Claude.
