# 0100. The wall shows a spoken look-up as it runs

- Date: 2026-11-28
- Status: accepted

## Context
From the wall designs of 28 Nov, Phil wanted "some animation or showing stuff whilst he's searching". The stars-and-beams board wasn't chosen. Round 8 drew each site the helper reads as a card with a line scanning down it, the steps lit along the top, the question above, and the answer settling in word by word underneath. Showing it means Jarvis telling the hub something new as it happens: which sites a look-up comes across. Every page shows in guest mode, so anyone in the room sees what's on the wall.

## Options considered
Chosen by Phil, 28 Nov:
- **Around Jarvis on the main wall**, behind its own switch, like the music look: chosen. A full-wall page that opens itself wasn't chosen. Under record 0094, a page he opens himself needs `JARVIS_WALL_PAGES=on`.
- **Each card shows the site's name only**, like `nodejs.org`: chosen. The site's page title, as drawn, wasn't chosen, since titles are written by the sites themselves and could say anything.
- **His answer is left to the captions**: chosen. The look comes down as he starts speaking. The answer box, as drawn, wasn't chosen: it would show the same words twice.
- **Cards arrive live**, as the helper reaches each site: chosen. Cards all at the end weren't chosen, since they'd come just before he answers.

Claude's picks:
- **Only a look-up asked out loud shows**, through the chat that shows a spoken answer's words. A typed or phone look-up shows him looking, as before, and no sites, since typed and phone questions never put words on the wall.
- **The question isn't sent.** What ears heard is already shown as "You said", and one he makes himself is Claude's wording, not Phil's.
- **Only sites from the search results get a card.** The address of a page the helper asks to open is written by the model, and a page it has read can steer it, so an address on its own could put any words on the wall. A page asked for gets a card, or moves its card on, only when its site was already in the results. A refused private address, or one a page talked it into, never shows. A site must also be a name with a dot, ending in a part that starts with a letter, so a bare IP address or `localhost` never shows either.
- **Up to four cards**, in the order the sites came. A page the helper asked to open always gets a card over a site only in the results.
- **Four states for a site:** found in the results, reading, read, or not read (a page the address guard refused, or one that wouldn't open). The helper's stream marks a page's result as an error either way, and the wall doesn't tell them apart.
- **One switch, on the hub, `WALL_LOOKUPS`, off by default.** With it off the hub drops the look-up as it arrives and keeps nothing. Jarvis has no switch of his own for it, since the hub's decides. He leaves the field out of his report when there's no look-up, so with no look-up running his report is exactly as before.
- **An answered look-up comes down when he starts speaking, when his written words start with his voice off, or after 20 seconds,** and when a new question is heard or asked. One that's stopped, fails, times out or finds nothing comes down as it ends. For a stop, that's when the helper has ended, within about 2 seconds. The hub also stops showing one that hasn't changed for 90 seconds.
- **Anything in the middle stays.** The cards sit above it, made shorter, rather than waiting for something that needs a look to clear, which may not happen for days.
- **The hub logs counts only** when a look-up goes up and comes off the wall: searches, cards and how many were read, never a site's name.

## Decision
With `WALL_LOOKUPS=on` (and `JARVIS_WALL` and `JARVIS_WEB` on), a look-up asked out loud shows above Jarvis as it runs: the steps, and up to four cards with each site's plain name and how far the helper got with it.

## Confidence and the case against
Medium. The case against:
- Site names come from the search engine's results, so a site with a spammy or rude name that ranks for the question could still show. That's the risk titles had too, much smaller: a name is short, and a search engine picked it, not a page Jarvis read. Cutting names to a shorter length, or a list of allowed sites, would shrink it further.
- Site names say something about what was asked. A guest sees `nhs.uk` on the wall during Phil's look-up, as they'd see his question as "You said". The brain page has the same trade-off, and there the answer is the private pages list. A look isn't a page, so that list doesn't cover it: the switch is the only way to hide it.
- Reading the helper's stream as it comes is a change to code that's been checked closely (records 0063 and 0065). It's built so the answer, the numbers and the log are worked out exactly as before: the existing tests pin what a run reads into, unchanged, and the fresh review compared the old reader with the new one on 20,000 random runs, cut into pieces at random points, with identical results. The progress is only ever passed to the wall, and a wall that throws can't stop a look-up.
- "Not read" covers both a refused page and one that failed. Telling them apart would need the final result, which comes too late for a live card. Running the real Claude Code program in the engine check showed it marks a page the guard refused as an error, as the card needs.
- With `JARVIS_WEB_BY=api` there's nothing to stream, so the cards come at the end, just before he answers.

## Consequences
- The hub learns which sites a spoken look-up came across, in memory only, while it's on the wall.
- Anything else Jarvis wants to show during a look-up goes in the same `lookUp` field, checked on both sides.
- A look-up's progress could later reach other readers (the phone, the events feed), each needing its own decision.
