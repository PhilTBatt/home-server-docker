# 0098. The brain page, from a summary Jarvis builds

- Date: 2026-11-28
- Status: accepted

## Context
The kept "Show me the brain" page, from the wall designs of 28 Nov: hub-memory as a galaxy, a turning cluster per folder with a star per note, and inbox notes coming in as comets. The brain is on the server at `~/hub-memory`, and Jarvis already reads it, mounted read-only. The API has never seen it, apart from counting the inbox and writing notes into it. Drawing it means some of what's in the brain has to reach the hub and the wall for the first time. Phil also asked whether sending it would slow Jarvis down.

## Options considered
Chosen by Phil, 28 Nov:
- **Jarvis sends the hub a rich summary:** folder names, note titles, their one-line descriptions, dates, counts and new inbox notes. Jarvis already reads the brain; the API never holds the notes themselves. "We should get as much information as we can... We can always just limit it later."
- **The summary is built in the background, never during an answer.** That was Claude's answer to whether it would slow him down, and the brief says to build it that way.
- **Every page shows in guest mode** unless it's on the private list. So titles show to anyone in the room unless `brain` goes on `WALL_PRIVATE_PAGES`. The board was drawn as never shown in guest mode.

Claude's picks, not discussed:
- **What a note gives:**
  - its path;
  - its heading as its title, only if the note starts with one (after any front matter), or else its file name;
  - its line in `index.md`, or the `Covers:` line in its header;
  - the day `index.md` says it was reviewed, if it's a real day;
  - when the file last changed.

  Never its body: a heading or `Covers:` line further down is never used. The most read of a note is its first 64 KB, for the heading and the notes it names, opened without following a link.
- **An inbox note is named by its file name,** which is the title it was sent with, since the hub writes only the note's text into the file.
- **What a note is:** a `.md` file in one of the brain's folders, at most three folders deep. Not in the inbox, `templates/`, `hooks/`, `host/` or a hidden folder, and not a folder's own `README.md`. A name with other characters (a space, say) is left out and counted.
- **Links between folders:** how many times notes in one folder name notes in another, by a link or a path in backticks. Counts only, never which notes.
- **When:** his code checks once a minute whether any note changed, by size and time. It builds and sends only while his chat isn't handling anything (a question, a phone question, a code word) and he isn't listening, thinking, looking something up, waiting for a yes or speaking. It sends again every 2 minutes, so the hub has it back soon after the API restarts. Claude never builds or sends it.
- **Where it's held:** the hub keeps the last one in memory for 30 minutes. It's never written to disk, and the log only gets counts.
- **What the wall gets:** only what the page draws, never a path, and only while the page is open. The details route answers every other page whenever it's asked (record 0095), but the brain's is a 404 unless its page is up, so a paired screen, or anyone who copies the wall's token out of one, can't read the titles at other times:
  - each folder's count, its notes changed in the last 7 days, and its newest note's title;
  - the links between drawn folders;
  - the six latest notes with their lines;
  - the inbox's count and its first three titles.
- **Its own switch,** `JARVIS_WALL_BRAIN`, off by default. It needs `JARVIS_WALL`, since the summary goes with his other news for the wall.
- **Comets:** a note in the inbox comes in as a comet. It doesn't split towards the files it updates, as drawn: which files a raw note updates isn't known until it's merged.

## Decision
With `JARVIS_WALL_BRAIN=on`, Jarvis's own code builds a summary of the brain's notes from their names, headings, index lines and dates, and gives it to the hub only while he's quiet. The hub holds it in memory and draws the brain page from it.

## Confidence and the case against
Fairly confident on speed. A stat of a few hundred files once a minute, and a read of them only when one changed, is small next to an answer, and it waits until he's quiet.

The case against:
- **Note titles and lines leave the brain for the first time.**
  - They sit in the API's memory and go to every screen showing the page while it's open.
  - With guest pages set to all, that's anyone in the room. Titles in `work/` or `me/` can say a lot.
  - The private list is the guard, and it starts empty. It only hides the page while the hub's mode is guest, which needs `MODES` (and `JARVIS_MODES`, for his guest mode to reach the hub): with guests in the room and no guest mode, the page shows.
- **The brain's `index.md` lines are written for Claude, not for a wall.** One that's fine in the brain may read oddly to a guest.
- **The summary follows the brain's layout as it is today:** `index.md` lines starting with a path in backticks, a `# ` heading as the first line, a `Covers:` line under it. If the layout changes, titles fall back to file names and lines go missing, without an error.
- **"Never while he's answering" is about the work, not every microsecond.** The check comes before building and before sending; a question that arrives while a build is under way runs alongside it, which is a small amount of file reading.
- **Not chosen: the API reading the brain itself,** as a read-only mount. It would be simpler and need no Jarvis, but Phil chose Jarvis sending it, and the API would then hold the whole brain, bodies included, which his decision rules out.
- **Not chosen: summarising the brain with Claude.** It would give nicer lines, but it costs credits, and it sends the brain's bodies to the model again for a picture.

## Consequences
- The hub can now hold Phil's note titles and index lines, in memory only.
- A change to how the brain is laid out may need `brain-map.ts` changing to keep the page right.
- Anything else that wants the brain on a screen (notes as fireflies, say) can use the same summary, rather than a new way in.
