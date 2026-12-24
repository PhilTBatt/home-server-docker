# 0346. The pad service says which controllers are plugged in

- Date: 2026-12-24
- Status: accepted

## Context
The phone could say when a game controller was last heard, never whether it was connected, because the hub only heard from one when a button was used. The service on the server that reads controllers knows exactly. Record 0337 lets a gadget's token open only the routes in one list, and a new one needs a record saying why.

## Options considered
- Put it in the reply to `GET /gadgets/mine`, as a query: no new route, but a read that changes what the hub believes, with names in an address that's logged. Not chosen.
- Send the list with every press: nothing would be said when nobody presses, which is the case that matters. Not chosen.
- One small route, `POST /gadgets/pads`, with the whole list each time: chosen. A whole list needs no order and no memory of what was said before, so a lost message is put right by the next.
- How a service that has died is noticed: a connection held open, or a time after which the hub stops believing it (chosen). The service says it every 15 seconds and the hub believes it for 45, so two can be lost.

## Decision
`POST /gadgets/pads` takes `{ pads: [{ from, name }] }` from a token of kind `pad` and no other gadget, through the same door as a press. The hub keeps the list in memory for 45 seconds. A name it hasn't seen gets an entry of its own, up to 12, with its own buttons in `gadget-pads.json`; in a lockdown none is added. Two controllers of the same name share an entry.

## Confidence and the case against
High on the route: it changes no button's job, opens nothing, and its names are cleaned and capped before they're kept or shown. The strongest case against is that a pad's token can now cause a small write to disk, by naming controllers that don't exist: at most 12 short entries, which the phone can forget, and the token already presses buttons. The other is that two pads of the same name can't have different buttons. They can't be told apart by anything that lasts, only by the order they were plugged in.

## Consequences
- Easier: the phone can say Connected and Not connected, and a new controller shows up before it's pressed.
- Harder: the service's 15 seconds and the hub's 45 have to be changed together (`host/pad.test.sh` holds them).
- Ruled out: another kind of gadget saying what's plugged in, and a gadget's token changing what a button does.
