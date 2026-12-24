# 0341. A photo of old parts goes to Claude through Jarvis, and only a tick on the phone adds anything to the drawer

- Date: 2026-12-24
- Status: accepted

## Context
The parts drawer (record 0172) takes parts by barcode or by hand, and said photo identification by Claude needed its own decision. Phil has boxes of old bits with no barcode: leads, plug-in power supplies, boards pulled from things. He wants to photograph a handful and be told what each is, what it's good for, what its label says (volts and amps on a plug) and whether it's worth keeping, then tick the ones to add. A photo leaves the house and each one costs money on Jarvis's API key. Unlike the two photo checks before it (records 0271 and 0307), the answer has to hold words: a name, a use, a label's text.

## Options considered
The switch:
- **Reuse `TALK_PHOTO` (record 0297):** chosen. It already means "a photo from the phone may go to Claude through Jarvis, by a tap on the hub's own page", and already needs the login per device and Jarvis's own token. The same yes covers a photo of parts, and record 0260 says not to add a switch that only repeats another.
- **A switch of its own:** not chosen, for that reason. The cost is held by a separate daily limit instead.

The path:
- **The fixed-shape desk the photo checks use:** chosen. The API cleans the JPEG (`cleanJpeg`), holds it in memory, one at a time; Jarvis long-polls with his own token, takes it once, makes one Messages request with no tools and posts back `{ items }` or a fixed failure word; the phone's login reads the answer. Files: `api/src/modules/parts/box.ts`, `box-routes.ts` (at `/parts/box`), `jarvis/src/parts-box.ts`, `hub/parts-box.js`.
- **Ask through the talk photo's question path:** not chosen. Its answer is free speech, which can't be ticked, checked or capped per field.

What the answer may hold:
- **A capped list of capped plain-text fields:** chosen, because the feature is the words. At most 12 things; each exactly `name` (the drawer's own rule, 40 plain characters), `what` (120), `use` (160), `label` (120, or empty), `keep` (`keep`, `maybe`, `bin`), `why` (160), `unsure` (true or false), `power` (`mains`, `battery`, `none`) and `count` (1 to 99). Jarvis and the API each read it strictly, strip unseen characters and line breaks and cut to the caps, and the phone checks the shape again and draws with `textContent`.
- **Ids and fixed words only, as records 0271 and 0307:** not possible here: an unknown part has no id to point at.

Who adds:
- **Only the phone's login from the hub's own page, by place in the answer:** chosen. `POST /parts/box/<id>/add` takes `{ picks }`, numbers only; the names come from the answer the hub already holds, go through the drawer's own field check and its add, with its limits. Jarvis's token, the hub's token and the wall's are refused. A part of the same name already there is counted on rather than listed twice.
- **Jarvis adds what he's sure of:** not chosen. Nothing but the phone page writes to the drawer (record 0172), and text read from a label must not be able to add anything.

Safety words:
- **A rule in the prompt, then a word check that replaces the bad sentences:** tried first and dropped. Of 33 ways of saying it that a review wrote, 28 went past ("Undo the screws and lift out the board"), and a kettle or an 18650 the model forgot to mark got no check at all.
- **A rule in the prompt, and the hub's own words for anything that is or could be mains or a battery:** chosen. The prompt says never to say or hint that a mains part or a battery is safe to open. After the model, in Jarvis and again in the API (`closed.ts`, one file in both), a thing the model marks as mains or a battery, isn't sure of, or whose name, label or description says so (a list of words and everyday things: charger, 230 V, kettle, laptop, 18650 and so on) loses everything he wrote except its name, the ratings off its label and whether to keep it. What it is, what it's for and why become fixed lines of the hub's. Nothing he says about it is judged, because none of it is shown. The name and the label are still his words, so those two are checked: a name that reads like an instruction becomes a plain one and a label keeps the part before any such words. The phone shows the hub's line as the warning.

## Decision
No new setting. With `TALK_PHOTO=on` and the parts drawer there, the Parts drawer page offers a photo; at most 10 a day (`mostBoxPhotosADay`, its own count, by the London day, counted when Jarvis takes the photo and kept in a small file so a restart doesn't start it again), one at a time; held in memory only and dropped the moment Jarvis takes it; the answer is kept in memory for 10 minutes or until the next photo; guest mode and a lockdown refuse a new photo, drop one waiting and forget an answer already in. Each look is a `parts-box` line in Jarvis's answer log, which the spend watcher counts.

## Confidence and the case against
High on who may send, take, read and add, on the limits and on guest mode and lockdown: tests hold each. High that label text can't make the hub do anything: it's only ever shown as words.

Not known: how well Claude names old parts from a phone photo. No picture was sent to Claude in this build; the model call is faked in every test. The cost is an estimate from the price list, about 4 US cents a photo and at most 10 (4,000 tokens is the most he may write back, twice what it was: twelve things at full length would not have fitted in 2,000, and the photo would have been paid for and lost).

The case against:
- **Words from a photo are shown to Phil.** A label could say something false or rude, and Claude's own description could be wrong while looking tidy. They are capped, cleaned and never acted on, and `unsure` is first-class, but he must still read them as a guess.
- **Knowing what is mains or a battery still rests on lists.** A thing the model calls neither, is sure of, and names by a word no list has keeps his words. It errs the other way too: a lamp holder or a phone case gets the hub's line and loses what he said it's good for. And a name is up to 40 characters of his own, checked against a list, though the hub's line always stands beside it.
- **One switch now covers two things.** Someone who wants questions about a photo but not this has no way to have one without the other, short of not tapping it.
- **Everything record 0297 says against sending a photo holds here too:** the photo shows whatever is behind the parts, and goes to Anthropic cleaned of its metadata but not of what it shows.
- **Guest mode can't call back a photo already on its way to Claude.**

## Consequences
The drawer can be filled from a shoebox of old bits in a few photos. "What can I make?" then has more to work with. Any later wish for Jarvis to add parts by voice, or to keep the photo, needs its own record.
