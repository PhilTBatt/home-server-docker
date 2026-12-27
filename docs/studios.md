# Making another studio

The circuit studio and the PC studio are two pages of one kind: a standalone Preact page opened from a tile in the Workshop (More, then Workshop), with its own prefix (`cs`, `pc`). A third one follows the same pattern.

**Share, from `hub/src/studio/`** (no studio's imports in there, every class built from the `prefix` prop, `hub/studio-*.test.js`):
- `back.ts`: `arrive(window)` in the entry before `render` (it also makes a double tap on the back arrow go back once, and finds the arrow by its label, "Back to the hub"); `useBack(open, close)` for every layer over the page; `goBack` on the back arrow.
- `sheet.tsx`: `Sheet` for every window over the page (Escape, Tab kept inside, focus back, Back closes it). Never a `role="dialog"` of its own.
- `history.ts`: 100 steps of undo and redo, merged runs, "Undid: ..." words, for a pure store with `past` and `future`.
- `autosave.ts`: 800 ms after the last change, retries after 2, 5 and 15 s then every 30 s, the status words and what's said aloud, and the reload copy in `sessionStorage` read back through the model's strict reader.
- `menu.ts`: the ⋯ menu's keys and focus. `icons.tsx`: the common icons.
- `saved.tsx`: `nameProblem`, `savedOrder`, `RenameRow`, `BinAsk`. `lessons.tsx`: the lesson strip, the lessons and sources sheets, a guide's ticks.

**Share, from `hub/src/projects/`**: `add-to-project.tsx`'s `<AddToProject thing={{ kind, id, name }} />`, which lists what he's making, puts the open thing in one or takes it out, and starts a new one with it (`thing` is `null` while it isn't saved). Show it in the studio's own `Sheet`, titled "Add to a project", from the ⋯ menu, as `hub/src/pc.tsx` does; its `mk-` styles are in `style.css`, which every studio's page loads first. The kind has to be one in `api/src/modules/projects/things.ts`.

**Copy, from the circuit studio**: the top bar (`ui/top-bar.tsx`: its back link has to be in the studio's own file, below), the shell with the save loop (`ui/studio.tsx`: `saveNow` and the effects after it, 409 and 404 handling, `settle` before opening another), the saved list sheet's layout and the guide sheet. Each is tied to its own model and words.

**Files**, for a studio called `x`:
- `hub/<x>.html`: a copy of `circuits.html`'s shape: `no-referrer`, `style.css` then `x*.css`, one `<script type="module" src="dist/x.js">`, `<body class="x-page">`, a waiting line and `<main id="x-app">`. No inline script or style (the hub's content security policy).
- `hub/src/<x>.tsx`: the entry (`arrive(window);` then `render`). `hub/src/<x>/`: pure parts, no DOM. `hub/src/<x>/ui/`: Preact.
- `hub/<x>*.css`: every class starts `x-`; check new names against `hub/style.css`, `hub/wall*.css` and the other studios' sheets. Buttons at least 44 px, no words under 12 px, a `.x-name[hidden] { display: none }` rule for anything with its own `display` that starts hidden.
- `hub/<x>-*.test.js`: node:test, TypeScript loaded by bundling it with esbuild in memory and importing it as a `data:` URL (`bundled()` at the top of `hub/circuits-store.test.js`). A hub test may read only `hub/` and `api/src/`.
- The build needs nothing: `npm run build` bundles every `hub/src/*.tsx`.

**The tile and the way back.** A studio is a page in `pages` in `hub/sections.js` with `file: "x.html"`, `views: []`, `tab: "more"` and `place: "workshop"`, which is all that makes it a studio: the Workshop's Make tab draws a tile for every page with that place, the ones with a `file` first, so nothing there is changed for a new one. It has an `icon` from `hub/icons.js` and a `tone`. Its tile opens the file through `leave` in `hub/levels.js`, as `x.html?from=app`, in place of the step an old `#x` link would add. `arrive` keeps that as `{ app: true }` with the browser's step, so the back arrow (`href="/#workshop"`, `onClick={goBack}`) goes back over any step a sheet added to the very page it came from; opened any other way it follows its link. An address of `x.html?from=app&open=<id>` asks for one saved thing: read `open` before `arrive`, which drops the query. The two studios here open what the hub was just told to (`PUT .../open`), but the copy they keep in `sessionStorage` would win over it, so their entries call `openAsked` (`hub/src/opened-from-app.ts`) first: it drops a saved copy of something else and the lesson they were in, and leaves changes that aren't saved yet alone, telling the hub that's the one that's open. The link back goes to the tab its tile is under (`/#more`) or to the Workshop itself (`/#workshop`), never `#x`, which would open it again. Besides `sections.js`, a new file page needs: its id in `api/src/modules/opens/ids.ts` (`hub/app-opens.test.js`), a line in the `backs` list of `hub/sections.test.js` naming the file that holds its back link, and a plain link back in the page itself (the PC studio's waiting line ends `<a href="/#workshop">Back to the app</a>`), since `host/fit.mjs` looks for a way back only in the page's own file (and, for `circuits.html` alone, in the circuit studio's `ui/` files).

## Keeping both studios working

- A change in `hub/src/studio/` changes both studios: run both studios' tests (`hub/studio-*.test.js`, `hub/circuits-*.test.js`, `hub/pc-*.test.js`).
- The circuit studio uses the shared pieces through thin wrappers in `hub/src/circuits/ui/` that pass `prefix="cs"` and its own words. Its DOM, classes and words must not change: `hub/circuits-back.test.js`, `hub/circuits-page.test.js` and `hub/sections.test.js` read its `sheet.tsx`, `top-bar.tsx` and `studio.tsx` by path, so `useBack(true, onClose);` stays in the circuit `sheet.tsx`, and the back link and its `goBack` stay in each studio's own top bar.
