# 0380. A look at eBay when Phil asks takes a quarter of the day's calls at most

- Date: 2026-12-28
- Status: accepted

## Context
Phil wants searches for robot parts and scrap that stay switched off and never buzz his phone, and to run them when he feels like looking: from the Deals page, or by asking Jarvis or Claude Code to "have a look for robot parts". His words: "It keeps to the same budget, so a scan can't use up the day's calls." The watcher had one way to ask eBay, a check of every switched-on search, and one budget, `callsPerDay`. The ready-made list alone has about 70 searches, so ten careless looks could use what the searches that do alert him need for the day.

## Options considered
Whose calls a look uses:
- A budget of its own beside `callsPerDay`: two numbers to keep in step with eBay's one limit of 5,000 a day. Not chosen.
- The same budget with no share: the first look after breakfast is fine and the tenth stops the PC searches until midnight. Not chosen.
- The same budget, with a quarter of it at most for looks, and never the calls the switched-on searches still need before midnight: chosen (Claude's numbers, Phil's rule).

When a look doesn't fit:
- Do as many as possible, cheap ones first: robot parts could lose their place to a handful of cheap others. Not chosen.
- Refuse the whole look: nothing is found when most of it could have been. Not chosen.
- Go in order, robot parts first, stop at the first that doesn't fit and name every one left out: chosen, since Phil asked for robot parts first and left out by name.

What Jarvis and Claude Code may look for:
- Any words, sent to eBay as a search: then something said by a web page or a seller could choose what the hub asks eBay, and results would come back unfiltered by any rule. Not chosen.
- Only his own searches, picked by kind, group, id or words that must match one of them: chosen. Nothing said to the tool leaves the hub.

Whether they ask him first: no (Claude). A look changes nothing, costs no money and is held by the share. Jarvis does it without a yes, and `look_for_deals` is in Claude Code's `allow` list. A controller's button may not say yes to it, because it isn't something that needs one.

Where the results go: memory only, gone in six hours, like everything else from eBay (record 0020 and eBay's six-hour rule). Only the counts of calls are saved, in `state.json`, where an older version ignores the new one.

## Decision
A look runs the searches it's asked for once, on or off, one page each, reads the ten best listings in full, and shows them on the Deals page under Hunt. It takes its calls from the watcher's own day: at most a quarter of `callsPerDay` for all the day's looks, and only what the switched-on searches won't need before midnight, less one. It sends no message and changes no search.

## Confidence and the case against
Fairly sure of the shape, less of the numbers. The best case against the share is that it's too careful: with nothing switched on, three quarters of the day's calls can never be used for looking. The case against letting Jarvis look without a yes is that something he has read could make him do it for no reason, up to the day's share; that would waste looks but spend nothing and tell nobody anything. How many calls the switched-on searches still need is worked out from how often they're checked and what each last took, so a search that grows during the day could still run out near midnight.

## Consequences
Searches can be kept switched off and still be worth having. `callsPerDay` stays the one number that guards eBay's limit. A look at every one of the ready-made electronics searches costs about 80 calls, so looks' share is enough for nine of those a day, or about thirteen at robot parts alone. Raising the share is one number, `scanCallsShare` in `watcher.ts`.
