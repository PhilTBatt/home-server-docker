# @@RECORD:more-from-the-page@@. Claude's page tells more, and can leave a note for the brain once that's turned on

- Date: 2026-12-31
- Status: accepted

## Context
Claude's page (record 0368) answered with everything a patch run printed, tens of thousands of characters that lost their start, and with only the last hour of errors. It couldn't say what the disk is full of, when a fault began, or whether a gadget was on. And a brain note written in a chat had to be carried to the inbox by hand. Phil said yes to all five changes, and then to more: whether the backup worked, how the brain's merge is going, which pages are slow, what's changed since last time, and a picture of the wall, that last one off by default.

## Options considered
For reading:
- **More files written by `host/look.sh`, through the same check** (chosen): the page still holds nothing but words written for it.
- **Letting the page ask the hub or Docker**: fresher, but it would put a way in behind a public address.
- **Beszel's own history for the week**: it already keeps one, but it needs its login set, and it knows nothing of error lines or why a container restarted.

For writing:
- **A second address with its own key, which leaves the note in a folder for the server to collect** (chosen): the page never touches the brain or the hub, and the key that reads can't write.
- **A tool beside the others under the one key**: one connector fewer, but the key that has only ever read would then write, with no way to stop only that.
- **Mounting the brain's inbox into the page**: no wait, but a public container could then read and delete the notes that are waiting.
- **Letting the page call the hub**: the hub's token would sit in the public container.

For the picture of the wall:
- **The wall's own page draws it, when the server's script asks** (chosen): nothing new on the server, and it's the real screen's own drawing, words and all.
- **A small browser in a container that opens the wall and takes a screenshot**: exact, but Phil didn't want about 0.8 GB more on the disk and another container for one answer.
- **The browser that would show the wall on the TV by HDMI**: it could do both, but Phil is skipping that.

## Decision
Four more answers, all read-only: a short report of each run, what uses the memory and disk, the last day or week, and the gadgets by kind. And `bash host/look.sh notes on`, off until Phil runs it, which adds `/notes` with one tool that can only add a note.

This changes one line of record 0368: the page now gets a folder it can write to, `look/notes/in`, while notes are on and at no other time. Nothing shown to Claude is ever read from it.

Three more answers only read as well: what's changed since that was last asked, which of the hub's answers are slow, and, in the server's health, the last backup and the merge in counts. The merge's lock is only looked at through `/proc`, never taken, since holding it for a moment would turn away a merge that's just starting.

The picture has a switch of its own, `bash host/look.sh picture on`, off until Phil runs it. Every 5 minutes the script asks the hub, the hub asks the wall in the read it already makes, and a screen sends one JPEG back, which the hub passes on and doesn't keep. It's the fourth thing the wall's token may send (after records 0324, 0357 and the controls), only in answer to that ask. The screen looks at what's up as it draws, and sends none of a camera's picture, the Wi-Fi code, Jarvis talking or Ask Jarvis. His caption is left out of every picture. The hub refuses in guest mode and in a lockdown, and checks again when the picture comes in.

## Confidence and the case against
High for the reading, which goes through the check that was already there. Fairly high for the notes.

The case against the notes: it's the first thing on the internet that ends up in the brain, and the brain is what Jarvis and later chats believe. A chat can be misled by something it read, and write that down. What stands between is that a note only waits in the inbox until Phil runs the merge, so a merge run without reading makes this worse than carrying notes by hand. Someone with the key, sending from Anthropic's addresses, could leave 20 notes a day.

The case against the week: error lines used to be gone from the page after an hour, and now the newest of each kind from the last week sits in `look/history` on the server and can be asked for. They're from the same fixed list of containers, with the same things taken out.

The case against the picture: it can't go through the check for secrets that everything else does, because that reads words. What keeps it safe is a list in `keptBack` (`hub/wall-picture.js`) of what may not be in one, and a list can miss something added later. A test names every drawing that loads a picture, so a new one has to be looked at. It also takes one every 5 minutes whether or not Claude looks.

## Consequences
- The picture is only of the wall's new look. An older page, a moving part in a frame of its own (the robots in 3D) or a screen that isn't on show isn't in it, and Claude is told when there's none and why.
- With the page on, the disk is measured every 6 hours without anyone asking.
- A secret in one kept error line holds back that container's whole week, until the same error comes again without it or 7 days pass.
- Turning the page off deletes the week it kept.
- A new kind of gadget isn't shown until it's added to the list in `host/look-words.py`.
