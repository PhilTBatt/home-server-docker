# 0251. Page review: sorting the wall's pages from the phone, and binning one

- Date: 2026-12-14
- Status: proposed

## Context
The wall has grown to 61 pages that can be opened by name (63 with the two that only a card opens). Some are finished, some need work and some shouldn't be there at all, and there was no way to say which without a notebook beside the wall. Phil wants to go through them from his phone, one at a time, with the real page up on the wall, and put each in a pile: finished, needs work (with a typed note) or binned. That is new personal data (his sorting and his notes), and binning would be the first standing way to hide a page from the wall and from Jarvis, so who may sort, what's kept and how a page comes back all needed deciding first.

## Options considered
- **A notes file in the brain, written by hand:** not chosen. The point is to judge the page that's on the wall now, with one tap, and to hand the needs-work notes to a later build session as a list.
- **A module of its own, one file, modelled on the shared things (record 0229) and lists (record 0245):** chosen. `api/data/page-review.json` read strictly under a size cap, saved whole and atomically, mode 600, one change at a time.
- **Who sorts:** only the phone's login. The hub's token (Claude Code, the MCP server) reads the review and the to-do list and changes nothing; the MCP server gets `get_page_review` and no tool that sorts, bins or clears. Jarvis's token gets nothing here until voice, below, and then only the three narrow things its code words need. Chosen because a pile decides what a later build session works on and, with Bin, what the wall will show, so it should only ever be Phil's own tap.
- **A new wall page that shows four pages at a time:** waits (Phil). It needs new wall code and small copies of pages that were drawn to fill the wall. One at a time needs none: the review opens the real page through the wall's desk, as the wand does, for the longest time a page may stay (10 minutes).
- **Keeping where the walk had got to:** not kept. The cursor is memory only, so a restart starts the walk again; the piles say what's left, and Next unsorted finds it.
- **Keeping history (earlier piles, who sorted, what the page showed, pictures):** not kept. One entry a page: its pile, its note and when.
- **Notes on any pile:** not chosen. A note says what needs work; moving a page to another pile drops it, so a finished page can't carry a stale complaint.
- **An entry for a page that no longer exists rejecting the whole file, as every other wrong entry does:** not chosen. Renaming or removing a page later would empty the review. Such an entry is dropped when the file is read and the rest kept; any other wrong shape still rejects the file.
- **Bin as its own list in `api/.env` (like `WALL_PRIVATE_PAGES`):** not chosen. Binning is a decision made while looking at the page, from the phone, and undone the same way.
- **Bin as deleting the page's code:** not chosen. Binned means hidden: not opened, not listed, not in slideshows. A build session can delete the code later, from the list.
- **Voice ("bin this page"):** Phil said yes. It needs Jarvis's token to post a pile, which the hub can't tell from Claude using the same token, so it is its own switch on Jarvis's side, code words only, and its own part of this record when built.

## Decision
`PAGE_REVIEW=on` in `api/.env` (off by default, needs `WALL=on`, changed at the desk) adds the phone's Page review page and the `/page-review` routes. Every page the wall can open by name can be sorted into finished or needs work, or put back to not reviewed; needs work takes a note of up to 200 characters, cleaned of hidden characters. Showing a page from the review opens the real page on the wall for 10 minutes and ends a running slideshow as taken over. Only the phone's login shows and sorts; the hub's token reads; in guest mode the review reads as empty and nothing is shown or sorted. The log holds a page's short name, its pile and whether there was a note, never the note.

### Bin
Binned is a third pile, from the phone's Bin button. A binned page is hidden, not deleted. One predicate, `binned(id)`, comes from the store (in memory once the file has been read at start) and is handed to the wall as its own option, separate from guest mode's hiding: the refusal words differ, and the review must still be able to open a binned page, which is how one is judged before it's brought back. Where it's checked:
- `POST /wall/page`: 409, "That page is binned in page review, so it isn't opened on the wall. Un-bin it from the phone's page review." That covers the phone's buttons, Jarvis's "show me" words, and the MCP server's wall tools.
- `GET /wall/pages` (what Jarvis reads for "show me X"): binned pages are left out, and a binned page that took another page's words gives them back (a binned `remember` hands "show me my reminders" back to `reminder`). Kept pages and project pages go with `built` and `projects`.
- The map of pages and its folder counts, the page sets page, and the tour's suggestions of what to say: binned pages left out.
- Slideshows and page sets (`/wall/sets`, `/wall/show`, `/wall/show/control`): a binned page can't start a show and is stepped over mid-show.
- Pins (`POST /wall/pin`): 409 by name; the page that's open can't be kept up either if it's binned, and a page that was already kept up is let go and taken off the wall once it's binned (the pin's last end says `binned`).
- The trackpad's left and right (`POST /wall/page/move`), the touch swipe and the wand's flick (`POST /wand/gesture`): stepped over, or refused with the same 409.
- The routes that open their own page (a station's departure board, a train's page and journeys, the train lines, the library, a page Jarvis made, marks on the map): 409 with the same words as `POST /wall/page`, and nothing is opened, so Jarvis and Claude say why instead of saying it's up. Claude's cards and the pages he makes only open from a card, so the review never sorts or bins them.
- Anything else that opens a page straight through the wall's desk: the desk itself drops the open and the log notes it, as a backstop.
- `POST /page-review/show` still opens it, straight to the desk underneath.

The map of maps (`pages`) can never be binned (409): folders open through it.

Bringing a page back: put it in another pile or back to not reviewed, from the phone, at any time. Two more ways that are easy to miss: **switching `PAGE_REVIEW` off brings every binned page back** (the file is left untouched, and switching it on again bins them again), and **Forget on the privacy page clears the file, which un-bins everything** for good. A file that can't be read hides nothing.

Not covered: a binned page's card on the wall's home view (the orbit and the cards are drawn from the wall's picture, which this doesn't touch), reading a binned page's details with `GET /wall/pages/<id>`, and what Jarvis says he's looking at while the review has a binned page up.

### Voice
`JARVIS_PAGE_REVIEW=on` in `jarvis/.env` (off by default, needs `JARVIS_HUB_TOOLS=on`) gives six code words, handled by Jarvis's own code before Claude is asked: "review the pages" or "start the page review"; "next page to review" or "next one to review" (never a bare "next", which stays the slideshow's); "this one's finished"; "this one needs work" (no note by voice: notes are typed on the phone); "bin this page" or "bin this one"; "bring that page back" or "un-bin that page". He says the page's title back each time. The "this one" words count only when they're all he hears (his name and "please" aside), never as the last sentence of something longer, since ordinary sentences end that way too; the ones with "page" in them also count at the end.

For that, the hub lets Jarvis's token do three narrow things while `PAGE_REVIEW` is on: `POST /page-review/show` with exactly `{ "step": "next unsorted" }`, `POST /page-review/pile` with exactly `{ "pile" }`, and `POST /page-review/unbin` with `{}`. Not a note, not a named page, no reading the review or the to-do list, and neither delete. The reply to a pile is the page's title and nothing else, so a note typed on the phone never comes back to him.

**The hub can't tell Phil's code word from anything else that holds Jarvis's token** (the same is already true of `POST /wall/page`). So anything holding that token could bin, sort or un-bin the page that's up. That is accepted because binning only hides, every bin can be undone from the phone at any time, and what can be touched is one page at a time, the one on the wall. To keep it to that, these are code words only: no tool Claude can call sorts, bins or un-bins (tests in the MCP server and in Jarvis check it), and typed words go to Claude, who has no such tool.

Options considered here:
- **Which page "this page" is.** The page open on the wall now, whoever opened it; if nothing is open, the page the review last showed; if neither, he says he doesn't know which. The other order (the review's last page first) was the plan's, and was not chosen: an hour after reviewing, with the weather up because he asked for it, "bin this page" would have binned whatever the review showed last, which he can't see. The phone's own rule is unchanged (no page means the review's last page), since the phone always names the page. Two limits on that: if what's open is one of Claude's cards, which the review doesn't sort, he says so rather than reaching for the review's page; and the review's last page stands in only if the review itself showed it in the last 10 minutes, the time a review page stays up, so it can never be a page that left the wall long ago or one that only his own sort moved the walk to.
- **Un-bin through the delete route.** Not chosen: Jarvis's token gets no deletes. `POST /page-review/unbin` only ever acts on a binned page, and puts it back to not reviewed. "That page" is the binned page that's open, else the binned page the review last showed.
- **A second switch on the hub for the voice routes.** Not chosen: `PAGE_REVIEW` is already off by default, and what Jarvis's token gains is narrower than what it already has on the wall. It would be the thing to add if that token is ever given to anything else.
- **Only for a voice checked as Phil's, as routines are.** Not chosen for now, following pins, modes and lists: a guest saying "bin this page" hides one page until Phil taps it back. In guest mode the words are refused outright.
- **From the phone's Talk.** The words aren't done there; he says to use the Page review page, which shows which page is up.

## Confidence and the case against
Confident in the store and routes, which copy a reviewed pattern. Bin touches more of the wall than anything since guest mode: every place that opens or lists a page had to learn of it, and one added later that goes straight to a route of its own is caught only by the desk's backstop, which drops the open without telling the caller. Less sure the walk is the right shape: Next and Back stop at the two ends rather than going round, which is clear but means the last page is a dead end until Next unsorted is tapped. The strongest case against the whole thing is that it's a tool for one evening's sorting that then sits in the hub for good; the answer is that the to-do list it produces is what the next build sessions read, and the piles stay useful as pages are fixed and re-sorted.

## Consequences
Anything new that opens, lists or walks the wall's pages must take the `binned` predicate as it takes guest mode's hiding, or rely on the desk's backstop and say so. The review is on the privacy page with a count and a Forget, which clears every pile and note. A later build session reads the needs-work notes with `get_page_review`; they're Phil's own words and still treated as data. A page added later is simply not reviewed yet; one removed later drops out of the file when it's next read and saved. "Four at a time", history and sorting by anyone but Phil each need their own decision.
