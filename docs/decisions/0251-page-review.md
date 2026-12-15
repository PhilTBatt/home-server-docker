# 0251. Page review: sorting the wall's pages from the phone, and binning one

- Date: 2026-12-14
- Status: proposed

## Context
The wall has grown to 61 pages that can be opened by name (63 with the two that only a card opens). Some are finished, some need work and some shouldn't be there at all, and there was no way to say which without a notebook beside the wall. Phil wants to go through them from his phone, one at a time, with the real page up on the wall, and put each in a pile: finished, needs work (with a typed note) or binned. That is new personal data (his sorting and his notes), and binning would be the first standing way to hide a page from the wall and from Jarvis, so who may sort, what's kept and how a page comes back all needed deciding first.

## Options considered
- **A notes file in the brain, written by hand:** not chosen. The point is to judge the page that's on the wall now, with one tap, and to hand the needs-work notes to a later build session as a list.
- **A module of its own, one file, modelled on the shared things (record 0229) and lists (record 0245):** chosen. `api/data/page-review.json` read strictly under a size cap, saved whole and atomically, mode 600, one change at a time.
- **Who sorts:** only the phone's login. The hub's token (Claude Code, the MCP server) reads the review and the to-do list and changes nothing; the MCP server gets `get_page_review` and no tool that sorts, bins or clears. Jarvis's token gets nothing here. Chosen because a pile decides what a later build session works on and, with Bin, what the wall will show, so it should only ever be Phil's own tap.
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
- Pins (`POST /wall/pin`): 409 by name; the page that's open can't be kept up either if it's binned.
- The trackpad's left and right (`POST /wall/page/move`), the touch swipe and the wand's flick (`POST /wand/gesture`): stepped over, or refused with the same 409.
- Everything else that opens a page straight through the wall's desk (a station's departure board, a train's page, the library, marks on the map, a page Jarvis made, the train lines): the desk itself drops the open and the log notes it. Those routes still answer as if they'd opened it, so Jarvis may say a page is up when it isn't; the wall stays as it was.
- `POST /page-review/show` still opens it, straight to the desk underneath.

The map of maps (`pages`) can never be binned (409): folders open through it.

Bringing a page back: put it in another pile or back to not reviewed, from the phone, at any time. Two more ways that are easy to miss: **switching `PAGE_REVIEW` off brings every binned page back** (the file is left untouched, and switching it on again bins them again), and **Forget on the privacy page clears the file, which un-bins everything** for good. A file that can't be read hides nothing.

Not covered: a binned page's card on the wall's home view (the orbit and the cards are drawn from the wall's picture, which this doesn't touch), reading a binned page's details with `GET /wall/pages/<id>`, and what Jarvis says he's looking at while the review has a binned page up.

Voice is its own change after this, and adds its part below when it lands.

## Confidence and the case against
Confident in the store and routes, which copy a reviewed pattern. Bin touches more of the wall than anything since guest mode: every place that opens or lists a page had to learn of it, and one added later that goes straight to a route of its own is caught only by the desk's backstop, which drops the open without telling the caller. Less sure the walk is the right shape: Next and Back stop at the two ends rather than going round, which is clear but means the last page is a dead end until Next unsorted is tapped. The strongest case against the whole thing is that it's a tool for one evening's sorting that then sits in the hub for good; the answer is that the to-do list it produces is what the next build sessions read, and the piles stay useful as pages are fixed and re-sorted.

## Consequences
Anything new that opens, lists or walks the wall's pages must take the `binned` predicate as it takes guest mode's hiding, or rely on the desk's backstop and say so. The review is on the privacy page with a count and a Forget, which clears every pile and note. A later build session reads the needs-work notes with `get_page_review`; they're Phil's own words and still treated as data. A page added later is simply not reviewed yet; one removed later drops out of the file when it's next read and saved. "Four at a time", history and sorting by anyone but Phil each need their own decision.
