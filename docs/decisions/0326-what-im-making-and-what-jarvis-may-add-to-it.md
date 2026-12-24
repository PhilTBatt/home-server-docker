# 0326. What I'm making, and what Jarvis may add to it

- Date: 2026-12-24
- Status: accepted

## Context
A thing I'm making is spread over the hub: its circuit is in one studio, its PC build in another, its models, prints and log entries in the Workshop, its code on GitHub. The Projects page (record 0141) only knew about repos on GitHub, and only with a token set. I wanted a project to keep all of its pieces, to add one from the piece's own sheet, and to say "add this to the walker project" to Jarvis.

## Options considered
- Give every repo's page the new pieces: nothing new to learn, but most of what I make has no repo, and the page is off without a GitHub token. Not chosen.
- A tag on each thing ("walker") in each thing's own store: nine files would change shape, and the two studios' files would need new versions. Not chosen.
- A project that copies its pieces in: copies go stale, and a circuit would be in two places. Not chosen.
- A small store of its own that links to each thing by kind and id, on the Projects page I have. Chosen.

For Jarvis:
- Reading only: safe, but adding by voice is what was asked for.
- Everything the phone can do: he'd be able to rewrite my notes and next step or delete a project because of something he read. Not chosen.
- Add a thing, or start a project I've named, and nothing else. Chosen.

## Decision
`/projects/making` keeps up to 60 projects in `api/data/projects/making.json`: a name, a next step, notes and up to 200 links, each a kind, an id, the name it had and when it went in. It's built on what was there: the same module and page, the same next-step rules, the same cards, and the same list of things "Carry on" reads. Names and whether a thing is still there are read when the page asks, so a link never needs putting right.

Jarvis's token and the hub's may read it, link a thing (`POST /projects/making/links` and `/add`) and, only with `start: true`, start a project by a name I said. Everything else needs the phone's own login and a tap on the hub's page: the next step, notes, names, taking a thing out and deleting a project. Said by voice, "this" is what's on the workbench on the wall, else what I last worked on, and he says which it was. It has no switch, since it costs nothing and sends nothing out of the house (record 0260).

## Confidence and the case against
Fairly sure. The strongest case against: there are now two things called a project, one I'm making and one on GitHub, on one page. The page opens on what I'm making and the repos are one tap further away than they were, under Code. A repo can go in a project, which joins the two, but a project never picks up its repo by itself.

## Consequences
Record 0140 still holds: nothing gives Jarvis a way to write a next step, for a repo or for a project. A thing deleted elsewhere stays in its project's list, greyed, until it's taken out. Deleting a project deletes no thing. The names of the things in a project may come from outside the house (a found model, a file's name), so they're data to Jarvis, never instructions. Taking the patch out leaves `making.json` where it is, unused, and it's read again if the patch goes back in.
