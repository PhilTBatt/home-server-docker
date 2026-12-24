---
paths:
  - "hub/wall-look*.js"
  - "hub/wall-look.css"
  - "hub/src/wall-look-view.tsx"
  - "hub/fonts/**"
  - "api/src/modules/look/**"
---

# The wall's new look

## How it fits together
- The hub finishes every sentence. `api/src/modules/look/pages/<page>.ts` turns what the hub knows into one `LookPage` (`types.ts`): its tabs, and for each the panel's words, up to three rows and a small `draw` object. `GET /wall/look/<page>` answers only while that page is open; `GET /wall/look/home` answers always and carries Home, the notes, Good morning, Leave now and the night page.
- The screen only draws. `wall-look-show.js` decides which page and tab are up, `wall-look-feed.js` reads them, `wall-look-stage.js` runs the one loop, `src/wall-look-view.tsx` is the frame (words, tabs, step bar, notes, his words), and `wall-look-<page>.js` is each page's drawing, listed in `wall-look-pages.js`.
- `wall-look-pen.js` works on a 1920 by 1080 page with the drawing kept inside x 700 to 1824, y 180 to 900. The frame is laid out at that size too and scaled by two thirds onto the 1280 by 720 stage. Nothing to read is under 28 px there, but the step bar's neighbours at 26.
- Grains are written straight into a pixel buffer and only during a change, except Jarvis's ball and the few drawings that are made of them.
- A drawing that throws, or a `draw` it can't fit, becomes a grey outline with "can't read it". It never takes the page down.
- Slow frames step it down by itself: fewer grains, none, then a still picture. The step is kept in that browser for a week.
- Nothing made up: a row with no real value isn't sent, a tab with nothing behind it isn't in the list, and a part that couldn't be read says so.
