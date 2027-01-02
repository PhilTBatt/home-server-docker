# 0409. A demo that runs in the visitor's browser

- Date: 2027-01-01
- Status: proposed

## Context
Phil wants to show the hub in a portfolio, and wants visitors to use it and not only look. He also wants to try a zip of patches before it goes in. Nothing real may be in it, it can't be a way to the server, and it has to stay up to date with the code by itself.

## Options considered
- A film or pictures: safe and cheap, but nobody can use them.
- A second hub on a rented server with made-up data: real, but it costs money every month, strangers share one hub, and it's a server on the internet to keep safe.
- The pages with written-out answers, as `hub/page-replies.js` does for tests: small, but a tap changes nothing, and every new page needs its answers written.
- The real API and Jarvis inside the visitor's browser: chosen. A tap does what it does at home, everyone has their own, and the host only hands out files.

## Decision
`lab/demo/` bundles the built API and Jarvis with small stand-ins for Node and a made-up house, and runs them in a worker. `host/try-hub.sh` builds the same thing on the server, with waiting zips in it if asked, at `https://try.home`. It adds no package, container or setting. It isn't on the public internet: where to put it, if anywhere, is a separate choice.

## Confidence and the case against
Sure that it works in Chrome, where every page was opened. Safari and Firefox haven't been tried. The best case against is upkeep: the stand-ins for Node and the made-up house are about 4,000 lines that have to follow the API, so a new module that talks to a new service stops the demo's tests until it has an answer. Anyone who opens it can also read all of the hub's code, which is public already.

## Consequences
- A new outside service or a new part of Node needs a stand-in here, and the demo's own tests say which.
- Jarvis's answers from Claude aren't in it, so it shows less of him than there is.
- `try.home` is one more name on the home network and the tailnet. It serves files only and asks the hub for nothing.
- A visitor has to download about 4 MB to start it, and it needs a browser that lets a page run a service worker, so some private windows and in-app browsers can't.
