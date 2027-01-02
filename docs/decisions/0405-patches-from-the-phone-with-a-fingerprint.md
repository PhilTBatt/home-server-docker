# 0405. Patches from the phone, with a fingerprint

- Date: 2027-01-01
- Status: accepted

## Context
Record 0263 kept `apply` and `undo` to Phil's own terminal, because they run new code on the server. Phil asked to see the waiting zips on the phone and to put them in from there, so that all of it can be done away from a computer. Everything the phone asks for goes through the API, and the API is the part that reads mail, web pages and everything else from outside. So its word that "Phil tapped yes" isn't enough to run new code as Phil.

## Options considered
- **A fingerprint each time, checked outside the API**: chosen by Phil. The phone makes a key that never leaves it. Each yes is a signature over the exact question, and the server checks it with `openssl`, outside Docker, against the key Phil confirmed over SSH.
- **The hub's PIN**: not chosen. It's typed into a page and sent through the API, so whoever had the API would have the PIN from then on.
- **The phone's login alone**: not chosen. The API checks the login itself, so anything that got into the API could apply.
- **Only looking**: not chosen. It's the safest, and it leaves the part Phil asked for undone.

## Decision
The phone can test and put in what's waiting, finish a run that was cut off, and take the last run out. Testing takes one fingerprint, because it runs the zips' tests as Phil. Putting in takes a second, after the tests, for those exact commits. Taking out takes one. It's off until `bash host/phone-patches.sh pair` is run over SSH and the code there matches the phone's. `host/patches.sh` still does the work, with every check it had. Jarvis, a chore and the wall still can't start any of it. This replaces the sentence in record 0263 that says the phone may never apply or undo; the rest of 0263 stands.

## Confidence and the case against
Fairly confident in the check: a wrong key, an old answer, a changed zip and an answer to another question are each refused by a test. Passkeys on the real phone, with the hub's own certificate, weren't tried. The case against: a fingerprint proves who said yes, not what was on the screen. An API that had been broken into could show one list of zips and ask for a yes to another. It can't add a zip, since it can't write to `patches/`, so what it could get in is a zip that's already waiting there. Pairing is the other weak moment: the page that shows the code comes from Caddy, which the API can't change, but an API that had been broken into could serve a page of its own that looks the same and get its own key paired, and after that it could say yes by itself. That's why the code is only to be trusted on a page Phil opened by typing its address, and why pairing should be rare. It can also start an undo over and over, which takes nothing out but keeps the terminal's `apply` waiting. Anything that later lets the hub put zips in that folder weakens this and needs its own decision. Android may also take the screen lock's PIN in place of a finger, so the phone is as safe as its lock.

## Consequences
Zips can go in from anywhere the phone reaches the hub. The questions about installing a host file need `sudo`, so they can't be answered there: the phone lists what's left to run on the server. A clash isn't given to Claude Code on this path. Losing the phone means running `bash host/phone-patches.sh unpair`.
