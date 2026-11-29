# 0111. Jarvis lays out pages from the wall's own cards

- Date: 2026-11-29
- Status: accepted

## Context
Round 8's Adaptive board, "get me ready for tomorrow", has Jarvis answer a question no page answers by picking the cards that answer it and laying them out as a new page there and then; "keep this page" adds it to the map of maps with its own words. Phil: "omg man you could make these so easy as we go, like a real adaptive jarvis." On 28 Nov he kept Claude's suggestion for keeping it safe: pages Jarvis builds only arrange cards the hub already has, and he never writes code for the wall. Until now the only things Jarvis did on the wall unasked were opening a listed page with `open_wall_page` and putting the phone's page up after his own find my phone (record 0094). Choosing and arranging cards is a new thing he does unasked, so it needs its own record.

## Options considered
The layout:
- **A free layout, where Jarvis gives each card's place and size**: not chosen. It's a second thing he'd have to get right every time (overlaps, cards off the edge, words that don't fit at 1280 by 720), every arrangement would need its own check, and a free layout is a step towards him drawing the wall.
- **A fixed grid by count (chosen)**: he gives only a title and 2 to 6 card names, in order; the hub has one drawn layout for each count, inside the board's dashed frame, tested so no card overlaps another or leaves the frame. The first card is the biggest.
- **Jarvis writing the page's HTML or CSS**: ruled out. It's code from a model running in the room's browser, under the wall's token, past the strict content security policy's intent if not its letter, and anything a web page or a look-up result told him could end up on the wall.

What's on a card:
- **Jarvis writes each card's words**: not chosen. The board's cards say "07:14 from Oakbridge", "2 for tomorrow"; those are the hub's own reads. If Jarvis wrote them, a card could say anything, guests included, and could be wrong.
- **The hub fills each card from what it already reads (chosen)**: the cards are a fixed list, `train`, `weather`, `reminder`, `morning`, `music`, `deals`, `server`, `backup`, `alerts` and `notes`, the main page's cards plus the weather (from the weather page's own shaping, with its credit), the wake-up time and the notes count, all already in `GET /wall` or the weather page. A card whose source is switched off is refused, with the list of those that are on. The title, at most 40 plain characters with no markup, is the only words he gives.

Keeping a page:
- **A `keep` argument on `show_cards`**: not chosen. Claude could then keep pages Phil never asked for, and the map of maps would fill up with them; the contract's sketch had `keep?: false`, and this is why it's left out altogether.
- **Phil's spoken code words, matched in Jarvis's own code (chosen)**: "keep this page" and "forget the <title> page", like back, the projector words and every other wall word (record 0046): only Phil's own voice keeps or forgets one, Claude never sees the words, typed words never count, and a guest chat never keeps or forgets one. At most 12 are kept, in `api/data/wall/built-pages.json` (mode 600, written whole), opened by their title's words like any page. A title with no words to open it by, or with another kept page's words, isn't kept. While the file is the wrong shape or can't be read, keep and forget are refused rather than writing over it, and Jarvis says the kept pages couldn't be read.

Claude's picks, each easy to change:
- **The switch**: `WALL_BUILT_PAGES` (`off` or `on`, needs `WALL`), a wall setting like `WAND`, not a switch chore. Jarvis gets `show_cards` with `JARVIS_WALL_PAGES=on`, alongside `open_wall_page`, and no yes, since it only shows the hub's own cards for two minutes, as `open_wall_page` shows a page. It exists for him only while the hub's built pages are on: he tells the MCP server `MCP_BUILT_PAGES=on`, and allows the tool, only when the hub's page list has `built` as he starts, the same thing his live facts go by, so neither he nor the tool list offers a page the hub would refuse.
- **Privacy**: all built pages are the page `built` for `WALL_PRIVATE_PAGES`; a card whose own page is private (say `deals`) is blanked on a built page in guest mode, so a built page can't show what the private page wouldn't.
- **Looks**: the board's shelf of cards he can use, the picked ones lit, each card flying once from its shelf row into place, the dashed frame labelled "Made just now" or "Kept", and the words to say below. The animations run once as the page opens and are paused while it isn't shown, and still with reduced motion.

## Decision
With `WALL_BUILT_PAGES=on` and `JARVIS_WALL_PAGES=on`, Jarvis may, unasked, put up a page of 2 to 6 of the wall's own cards under a short title with `show_cards`, laid out by the hub in a fixed grid and filled in from the hub's own reads; only Phil's spoken "keep this page" keeps one.

## Confidence and the case against
Medium-high. The pieces are all ones the wall already had (pages, cards, code words, a file written whole); what's new is Claude choosing which cards go together.

The case against:
- **Another thing on the wall Jarvis does by himself.** It's for anyone in the room to see, guests included, and he may get it wrong: a page that answers the wrong question, or one put up when nobody asked for a page. It's two minutes, back closes it, and it only ever shows the cards' own reads.
- **The title is Claude's words on the wall.** It's 40 characters of letters, digits and a little punctuation, so it can't carry markup or a link, but it could still say something odd, and something said in the chat (or read from a look-up) could steer it.
- **A fixed grid is less than the board's promise.** "Make it smaller" isn't possible, and a page of six cards has small cards. A free layout could do more, at the costs above.
- **A file the API writes.** Kept pages are the first wall state on disk. It holds titles and card names only, never anything a card shows, and a bad file is neither trusted nor written over: until it's put right nothing is listed, kept or forgotten.

## Consequences
- Jarvis can answer "get me ready for tomorrow" with a page, and Phil can keep the ones he likes on the map of maps.
- A new kind of card is a change to the fixed list in the API, the MCP tool and the wall together, with its own check that it only shows what the hub already shows.
- A free layout, Jarvis writing anything else for a card, or Claude keeping or forgetting pages himself needs its own record.
