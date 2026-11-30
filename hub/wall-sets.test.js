// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isSetsDrawer } from "./wall-preact.js";
import { chooserHint, isSetsPage, isShowState, jarvisCentre, leftShare, placeOf, setCardHeight, setCardWidth, setChooserView, setPlaces, setShowView, showHint, showOf, stillEveryMs, stillsKey } from "./wall-sets.js";

/** @type {import("./wall-sets.js").SetsPage} */
const page = {
  kind: "sets",
  guest: false,
  gapSeconds: 20,
  sets: [
    { id: "visual", name: "Visual", say: ["show me cool stuff"], pages: [{ id: "server", title: "The server", private: false }, { id: "sky", title: "The night sky", private: false }], skipped: 4 },
    { id: "data", name: "Data", say: ["show me the numbers"], pages: [{ id: "playtime", title: "Play time", private: true }], skipped: 0 },
    { id: "network", name: "Network", say: ["show me network stuff"], pages: [{ id: "server", title: "The server", private: false }, { id: "network", title: "The network", private: false }], skipped: 0 },
    { id: "projects", name: "Projects", say: ["show me project stuff"], pages: [], skipped: 4 },
    { id: "plans", name: "People & plans", say: ["show me what's on"], pages: [{ id: "train", title: "Your trains", private: false }], skipped: 0 },
  ],
};

/** @type {import("./wall-sets.js").ShowState} */
const show = { name: "Network", sets: ["network"], page: { id: "network", title: "The network" }, position: 2, count: 5, upNext: [{ id: "devices", title: "Every device" }, { id: "server", title: "The server" }, { id: "security", title: "What's protected" }], gapSeconds: 20, order: "in order", held: null, leftSeconds: 14, minutesLeft: 59, by: "words" };

test("the sets page and the show are read strictly, and anything else is refused", () => {
  assert.ok(isSetsPage(page));
  for (const bad of [null, { ...page, kind: "pages" }, { ...page, sets: [{ ...page.sets[0], id: "stars" }] }, { ...page, sets: [{ ...page.sets[0], pages: [{ id: "Sky", title: "x", private: false }] }] }, { ...page, sets: [{ ...page.sets[0], pages: [{ id: "sky", title: "x" }] }] }, { ...page, guest: "no" }]) assert.equal(isSetsPage(bad), false, JSON.stringify(bad));
  assert.ok(isShowState(show));
  assert.equal(showOf({ show }), show);
  assert.equal(showOf({ show: null }), null);
  assert.equal(showOf({}), null, "with page sets off the view has no show");
  for (const bad of [{ ...show, held: "frozen" }, { ...show, upNext: [...show.upNext, show.page] }, { ...show, page: { id: "../x", title: "x" } }, { ...show, sets: ["stars"] }]) assert.equal(isShowState(bad), false, JSON.stringify(bad));
});

test("look A puts the five sets round Jarvis, clear of him and of the caption under him, with spokes to the middle", () => {
  const view = setChooserView(page);
  assert.deepEqual(view.cards.map((card) => card.id), ["visual", "data", "network", "projects", "plans"]);
  assert.equal(view.summary, "5 sets · 5 pages");
  assert.equal(view.hint, chooserHint);
  const visual = view.cards[0];
  assert.deepEqual([visual.count, visual.list, visual.say], ["2 pages", "The server · The night sky", "“Show me cool stuff”"]);
  assert.deepEqual(view.cards[1].dots, [{ id: "playtime", private: true }]);
  assert.equal(view.cards[3].empty, true);
  assert.equal(view.cards[3].count, "Nothing to show now");
  const jarvis = { left: jarvisCentre.x - 120, top: jarvisCentre.y - 120, right: jarvisCentre.x + 120, bottom: jarvisCentre.y + 120 };
  const caption = { left: 390, right: 890, top: 543, bottom: 720 };
  for (const card of view.cards) {
    const box = { left: card.left, top: card.top, right: card.left + setCardWidth, bottom: card.top + setCardHeight };
    assert.ok(box.left >= 0 && box.right <= 1280 && box.top >= 56 && box.bottom <= 700, card.id);
    for (const [name, other] of [["Jarvis", jarvis], ["the caption", caption]]) assert.ok(box.right <= other.left || box.left >= other.right || box.bottom <= other.top || box.top >= other.bottom, `${card.id} clear of ${name}`);
    for (const two of view.cards) if (two !== card) assert.ok(box.right <= two.left || box.left >= two.left + setCardWidth || box.bottom <= two.top || box.top >= two.top + setCardHeight, `${card.id} clear of ${two.id}`);
  }
  assert.deepEqual(view.spokes[0], { x1: 640, y1: 245, x2: 640, y2: 146, tone: "visual" });
  for (const spoke of view.spokes) assert.ok(Math.hypot(spoke.x1 - 640, spoke.y1 - 375) >= 125, "spokes stop short of Jarvis");
  assert.deepEqual(Object.keys(setPlaces), ["visual", "data", "network", "projects", "plans"]);
  assert.match(setChooserView({ ...page, guest: true }).summary, /guest mode/);
});

test("look B names the set and the place, the big tile is the live page, and the three still tiles are the next pages", () => {
  const view = setShowView(show, { items: [{ key: "server", value: "All good", note: "22 containers" }] });
  assert.deepEqual(view, {
    heading: "Network set",
    place: "2 of 5",
    live: "The network · live",
    headline: "The network",
    stills: [
      { id: "devices", kicker: "Next", title: "Every device", line: "Page 3 of 5" },
      { id: "server", kicker: "Then", title: "The server", line: "All good · 22 containers" },
      { id: "security", kicker: "After that", title: "What's protected", line: "Page 5 of 5" },
    ],
    hint: showHint,
    held: false,
  });
  assert.equal(setShowView({ ...show, sets: [], name: "Your pages" }, null).heading, "Your pages");
  assert.equal(setShowView({ ...show, sets: ["network", "data"], name: "Network and Data" }, null).heading, "Network and Data sets");
  assert.equal(setShowView({ ...show, held: "paused" }, null).held, true);
  assert.equal(setShowView(show, { items: [{ key: "network", value: "3 devices", note: "all quiet" }] }).headline, "The network: 3 devices · all quiet", "the big tile's headline comes from the page's own wall card");
  const skipped = { ...show, upNext: [{ id: "devices", title: "Every device", position: 4 }, { id: "security", title: "What's protected", position: 5 }] };
  assert.deepEqual(setShowView(skipped, null).stills.map((still) => still.line), ["Page 4 of 5", "Page 5 of 5"], "positions come from the hub, so a page skipped for guests doesn't shift them");
  assert.ok(isShowState(skipped));
  assert.equal(isShowState({ ...show, upNext: [{ id: "devices", title: "Every device", position: "4" }] }), false);
});

test("the time to the next page counts down from the hub's answer, and says when it's held", () => {
  assert.equal(placeOf(show, 0), "Next in 14 s");
  assert.equal(placeOf(show, 4_200), "Next in 10 s");
  assert.equal(placeOf(show, 60_000), "Next in 0 s");
  assert.equal(placeOf({ ...show, leftSeconds: 591 }, 0), "Next in 10 min");
  assert.equal(placeOf({ ...show, leftSeconds: 119 }, 0), "Next in 119 s");
  assert.equal(placeOf({ ...show, position: 5 }, 0), "Ends in 14 s");
  assert.equal(placeOf({ ...show, held: "paused", leftSeconds: null }, 0), "Paused");
  assert.equal(placeOf({ ...show, held: "stay", leftSeconds: null }, 0), "Staying on this one");
  assert.equal(leftShare(show, 0), 0.7);
  assert.equal(leftShare(show, 14_000), 0);
  assert.equal(leftShare({ ...show, leftSeconds: null }, 0), 1);
});

test("the still tiles redraw at most once a minute while the same pages are next, and at once when the show moves", () => {
  const at = 10 * stillEveryMs;
  assert.equal(stillsKey(show, at), stillsKey(show, at + stillEveryMs - 1));
  assert.notEqual(stillsKey(show, at), stillsKey(show, at + stillEveryMs));
  assert.notEqual(stillsKey(show, at), stillsKey({ ...show, position: 3 }, at));
});

test("the guard wants all four draw and forget functions", () => {
  const fn = () => {};
  assert.ok(isSetsDrawer({ drawSetChooser: fn, forgetSetChooser: fn, drawSetShow: fn, forgetSetShow: fn }));
  for (const bad of [null, {}, { drawSetChooser: fn, forgetSetChooser: fn, drawSetShow: fn }, { drawSetChooser: fn, forgetSetChooser: fn, drawSetShow: fn, forgetSetShow: "no" }]) assert.equal(isSetsDrawer(bad), false);
});

test("the wall draws both looks only through Preact, takes everything they hide off the remote's targets, pauses what they hide and keeps Jarvis in the middle for look A", () => {
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(js, /^fullPages\.push\("ps-shown", "ps-on"\);$/m, "both looks count as full pages, so the main wall's items, fireflies and the weather along the top stop for them");
  assert.doesNotMatch(js, /stage\.classList\.contains\("ps-on"\)/, "fullPages already takes look B's hidden items and fireflies off targets()");
  assert.match(js, /preactPages\.viewsFor\(state\.picture, "wall-sets-view"\)/);
  assert.match(js, /if \(stage\.classList\.contains\("ps-shown"\)\) return centre;/);

  assert.match(js, /const on = show !== null && show\.held !== "stay" && drawer !== null && pages\.opened !== null && pages\.opened\.page\.id === show\.page\.id;/, "look B only while the show's own page is open, and stay on this one shows it full size to read");
  assert.match(css, /\.stage\.ps-on > \.system \*,\n\.stage\.ps-on > \.jarvis \* \{\n  animation-play-state: paused;/);
  assert.match(css, /\.stage\.ps-shown > \.system \*,/);
  assert.match(css, /\.stage\.ps-on > \.mo-page \{\n  transform: translate\(32px, 72px\) scale\(0\.64\);/);
  assert.match(css, /\.stage\.ps-on \[id\$="-left"\]:not\(#ps-left\):not\(#countdown-left\) \{\n  visibility: hidden;/, "the shrunk page's own time bar is hidden; the show's bar counts down");
  assert.match(css, /\.ps-headline \{[^}]*font-size: 18px;/, "the big tile's headline is readable on the wall");
  for (const id of ["sets", "ps-cards", "ps-show", "ps-show-box", "ps-when", "ps-left", "ps-by", "ps-summary", "ps-chooser-hint", "ps-time-left"]) assert.ok(html.includes(`id="${id}"`), id);
  const own = [...css.matchAll(/^\.(ps-[a-z-]+)/gm)].map((one) => one[1]);
  const others = ["wall-low-power.css", "wall-pong.css", "wall-sky.css", "style.css"].map((name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8")).join("\n");
  for (const name of new Set(own)) assert.ok(!others.includes(`.${name}`), `${name} is the page sets' own`);
  const before = css.slice(0, css.indexOf("\n.ps-page {"));
  assert.ok(!/\.ps-/.test(before), "no ps- class was there before");
  /** @param {string} text */
  const shown = (text) => [...text.matchAll(/font-size: (\d+)px/g)].map((one) => Number(one[1]));
  assert.ok(shown(css.slice(css.indexOf("\n.ps-page {"))).every((size) => size >= 14), "wall text is at least 14px");
});
