# 0336. The tiny AI's page may be framed by the hub's own pages

- Date: 2026-12-23
- Status: accepted

## Context
The tiny AI is a small language model and a page that runs it in the browser, lighting up its parts as it chooses each word. The page, its fonts and its weights come to more than a megabyte, far over the 204,800 bytes a page from Claude may be, so the hub serves them as its own files from `hub/tiny/`. Phil opens it from the phone's Workshop page, and it should come with the hub's own way back. That means showing the page inside another of the hub's pages, and the hub's policy refuses it twice over: every answer from `https://hub.home` says `frame-ancestors 'none'` and `X-Frame-Options: DENY`, and its pages may frame only `https://sandbox.home`. The page itself fits the policy as it is: no script or style written inside it, nothing from outside its folder.

## Options considered
- Open the folder's page straight from a link, with no frame: needs no change, but the page is a separate project's file with no way back to the hub of its own. Not chosen.
- Serve it from the sandbox's site, like pages from Claude: that site is built for one thing (a page from the API by a 24-hex key, with the API's own headers), and giving it files of its own, or a policy that allows inline code, is a bigger change to a box that guards code Claude wrote. Not chosen.
- Loosen the hub's whole policy so its pages can be framed and can frame each other: far more than this needs. Not chosen.
- For `/tiny/*` alone, rewrite `frame-ancestors 'none'` to `'self'` (and send `X-Frame-Options: SAMEORIGIN`), and for the page that holds it, add `'self'` to what it may frame beside the sandbox, each by Caddy's find-and-replace on the site's own rule, as the hand page's two additions are: chosen.
- Within that, let the frame keep the hub's origin (`allow-same-origin` beside `allow-scripts`): the page could keep its speed and last lesson and read its own files with no header, but it could also read the page holding it, the hub's storage and the API's replies as the phone does, so only the checks on its files would stand in the way. Not chosen.
- Or give the framed page an origin of its own (`allow-scripts` alone): the browser itself then keeps it out of everything of the hub's, and the folder's fonts and weights need `Access-Control-Allow-Origin`: chosen.

## Decision
Only the tiny AI's folder may be shown in a frame, and only by the hub's own pages (`'self'`, so never by another site). Only `tiny.html`, the phone's page for it, may frame the hub's own files, beside the sandbox. The frame runs the page's scripts with `sandbox="allow-scripts"` alone and an `allow` that refuses the microphone, a camera, screen capture and position. So the framed page has an origin of its own and can't read the hub's cookies, storage, pages or API replies. The folder's files, and nothing else the hub serves, are sent with `Access-Control-Allow-Origin: *`, so the page can load its fonts and weights. Everything else in the policy is unchanged for those paths, and every other path is exactly as before. `host/caddyfile.test.sh` holds the lines and what they rewrite; another path, another page that frames, or a wider rule needs its own decision.

## Confidence and the case against
Sure of the shape. The case against is what the separate origin costs. The phone's frame doesn't remember its speed or the last lesson, since a page with an origin of its own has no storage. And `Access-Control-Allow-Origin: *` means any website you visit that can reach the hub could read the files in `/tiny/`, and so tell that a hub is there; the files are the ones in this public repo and hold nothing of Phil's, and nothing of his may ever go in the folder. And it holds only in the frame: opened by its own address, with none, it's an ordinary page of the hub's with the hub's origin. So `hub/tiny.test.js` still checks the files as well: no reach for the page holding it, the top window, the opener, the hub's cookies or any storage but the page's own `tiny.` keys, no fetch but its weights, no use of the hub's API, a worker or the microphone, and the policy still refuses anything from outside the hub.

## Consequences
The phone opens the tiny AI under the hub's own Back link, starting afresh each time. A browser that ignores `frame-ancestors` and reads only `X-Frame-Options` still allows the frame, since that header says `SAMEORIGIN` for the folder. The lab's rehearsal, which reads only the site's header block, refuses the frame; the real Caddy doesn't. A newer model replaces `models.bin` and needs nothing more here.
