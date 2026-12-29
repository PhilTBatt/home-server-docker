// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { longestMs } from "./motion.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { openPage } from "./page-rig.js";

const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
const loops = ["level", "wait"];

/**
 * @param {any} element
 * @returns {string}
 */
function written(element) {
  if (element.attributes === undefined) return element.textContent;
  const attributes = [...element.attributes].filter(([name, value]) => !(name === "class" && value === "")).sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, value]) => ` ${name}="${value}"`).join("");
  return `<${element.tagName}${attributes}${element.open === true ? " open" : ""}>${element.childNodes.map(written).join("")}`;
}

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @returns {string[]}
 */
function moving(page) {
  return page.page.querySelectorAll("#dashboard *").filter((one) => ["grows", "slid", "from-left", "from-right", "rolled"].some((name) => one.classList.contains(name))).map((one) => `${one.id || one.dataset.tile || one.dataset.view || one.className}`);
}

const tileFrom = (/** @type {Awaited<ReturnType<typeof openPage>>} */ page, /** @type {string} */ tile) => page.page.querySelector(`[data-tile="${tile}"]`);

/** @type {[string, (page: Awaited<ReturnType<typeof openPage>>) => Promise<void>][]} */
const walk = [
  ["a tile to its page", (page) => page.click(tileFrom(page, "email"))],
  ["the view to the left", (page) => page.click(page.page.querySelector('#segments-calendar [data-view="calendar"]'))],
  ["back to Home", (page) => page.back()],
  ["the train's tile", (page) => page.click(tileFrom(page, "train"))],
  ["the view to the right", (page) => page.click(page.page.querySelector('#segments-travel [data-view="boards"]'))],
  ["a sheet up", (page) => page.click("board-names")],
  ["the sheet down", (page) => page.back()],
  ["up again", (page) => page.back()],
  ["the mode's sheet", (page) => page.click("mode-pill")],
  ["and back", (page) => page.back()],
  ["another tab", (page) => page.click("tab-button-more")],
  ["the ring on More", (page) => page.click("health-card")],
  ["back to More", (page) => page.back()],
  ["a row to its page", (page) => page.click(page.page.querySelector('[data-page="security"]'))],
  ["a page inside it", (page) => page.click(page.page.querySelector('#page-security [data-page="privacy"]'))],
  ["up to Security", (page) => page.back()],
  ["straight to Home", (page) => page.click("tab-button-home")],
  ["a fresh figure", async (page) => {
    page.replies["/api/countdowns"] = { ...pageReplies()["/api/countdowns"], countdowns: [{ ...pageReplies()["/api/countdowns"].countdowns[0], days: 10 }] };
    await page.pass(31_000);
  }],
];

test("the page is the same after every move with motion, with less motion asked for, and where the browser has no page moves", async () => {
  /** @type {Record<string, string[]>} */
  const states = {};
  for (const motion of /** @type {const} */ (["missing", "reduced", "on"])) {
    const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), motion });
    states[motion] = [];
    for (const [name, step] of walk) {
      await step(page);
      await page.pass(400);
      states[motion].push(`${name} ${page.view.location.hash} ${page.view.history.length} ${page.view.scrolled} ${written(page.byId("dashboard"))}`);
      assert.deepEqual([moving(page), page.page.documentElement.dataset.move], [[], undefined], `${motion}: ${name} leaves nothing moving`);
    }
    if (motion !== "on") assert.deepEqual(page.swaps, [], motion);
  }
  for (const [at, [name]] of walk.entries()) {
    assert.equal(states.reduced[at], states.missing[at], name);
    assert.equal(states.on[at], states.missing[at], name);
  }
});

test("a tile grows into its page and the page shrinks back into the tile it came from; tabs cross-fade; views and sheets move no page", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), motion: "on" });
  assert.deepEqual(page.swaps, [], "nothing moves as the app opens");
  /** @type {Record<string, unknown>} */
  const swaps = {};
  for (const [name, step] of walk) {
    page.swaps.length = 0;
    await step(page);
    await page.pass(400);
    swaps[name] = structuredClone(page.swaps);
  }
  assert.deepEqual(swaps, {
    "a tile to its page": [{ move: "down", from: ["email"], to: ["page-calendar"] }],
    "the view to the left": [],
    "back to Home": [{ move: "up", from: ["page-calendar"], to: ["email"] }],
    "the train's tile": [{ move: "down", from: ["train"], to: ["page-travel"] }],
    "the view to the right": [],
    "a sheet up": [],
    "the sheet down": [],
    "up again": [{ move: "up", from: ["page-travel"], to: ["train"] }],
    "the mode's sheet": [],
    "and back": [],
    "another tab": [{ move: "tab", from: [], to: [] }],
    "the ring on More": [{ move: "down", from: ["health-card"], to: ["page-health"] }],
    "back to More": [{ move: "up", from: ["page-health"], to: ["health-card"] }],
    "a row to its page": [{ move: "down", from: ["security"], to: ["page-security"] }],
    "a page inside it": [{ move: "down", from: ["privacy"], to: ["page-privacy"] }],
    "up to Security": [{ move: "up", from: ["page-privacy"], to: ["privacy"] }],
    "straight to Home": [{ move: "tab", from: [], to: [] }],
    "a fresh figure": [],
  });
});

test("a link to a page, and a page whose tile has gone, fade instead of growing from nowhere", async () => {
  const page = await openPage({ features: { trains: true, stationBoards: true }, replies: pageReplies(), motion: "on" });
  page.view.location.hash = "#travel/boards";
  await page.pass(400);
  assert.deepEqual(page.swaps.map((one) => one.move), ["tab"]);
  page.swaps.length = 0;
  const gone = await openPage({ features: { trains: true }, replies: pageReplies(), motion: "on" });
  await gone.click(tileFrom(gone, "train"));
  await gone.pass(400);
  gone.byId("home-tiles").replaceChildren();
  gone.swaps.length = 0;
  await gone.back();
  await gone.pass(400);
  assert.deepEqual(gone.swaps, [{ move: "tab", from: ["page-travel"], to: [] }]);
  assert.equal(gone.shown("page-home"), true);
  gone.swaps.length = 0;
  gone.view.history.go(1);
  await gone.pass(400);
  assert.deepEqual(gone.swaps, [{ move: "tab", from: [], to: [] }], "forward again, with no tile to grow from");
  const linked = await openPage({ features: { trains: true }, replies: pageReplies(), motion: "on", hash: "#travel" });
  assert.deepEqual([linked.swaps, linked.shown("page-travel")], [[], true], "the app opens on the page without a move");
});

test("the page shrinks back into what was tapped this time, not last time", async () => {
  const page = await openPage({ features: {}, replies: pageReplies(), motion: "on" });
  await page.click("tab-button-more");
  for (const [from, to] of /** @type {[any, string][]} */ ([[page.byId("health-card"), "health-card"], [page.page.querySelector('#page-more [data-page="health"]'), "health"]])) {
    await page.click(from);
    await page.pass(400);
    page.swaps.length = 0;
    await page.back();
    assert.deepEqual(page.swaps.map((one) => one.to), [[to]]);
    await page.pass(400);
  }
});

test("a move that starts before the last one's over isn't cut short when the last one ends", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), motion: "on" });
  await page.click(tileFrom(page, "email"));
  await page.pass(200);
  await page.back();
  await page.pass(200);
  assert.deepEqual(moving(page), ["email"]);
  await page.pass(200);
  assert.deepEqual(moving(page), []);
});

test("a second tap before the first move is over lands where the second one goes, with nothing left moving", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), motion: "on" });
  tileFrom(page, "train")?.click();
  page.byId("tab-button-media").click();
  page.byId("tab-button-jarvis").click();
  await page.settle();
  await page.pass(400);
  assert.equal(page.shown("page-jarvis"), true);
  assert.equal(page.page.querySelectorAll("#dashboard > .tab").filter((one) => page.shown(one)).length, 1);
  assert.deepEqual([moving(page), page.page.documentElement.dataset.move], [[], undefined]);
});

test("a view slides in from the side that was tapped and the highlight comes from the old one, and only where motion's wanted", async () => {
  for (const motion of /** @type {const} */ (["on", "reduced", "missing"])) {
    const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), motion });
    await page.open("travel");
    await page.pass(400);
    const tap = async (/** @type {string} */ view) => {
      page.page.querySelector(`#segments-travel [data-view="${view}"]`)?.click();
      await page.settle();
      return moving(page);
    };
    assert.deepEqual(await tap("plan"), motion === "on" ? ["plan", "view-travel-plan"] : [], motion);
    assert.equal(page.byId("view-travel-plan").classList.contains("from-right"), motion === "on");
    await page.pass(100);
    assert.deepEqual(await tap("boards"), motion === "on" ? ["boards", "plan", "view-travel-boards", "view-travel-plan"] : []);
    assert.equal(page.byId("view-travel-boards").classList.contains("from-left"), motion === "on");
    await page.pass(longestMs);
    assert.deepEqual(moving(page), []);
    for (const one of page.byId("segments-travel").children) assert.deepEqual([one.style["--from-left"], one.style["--from-right"]], [undefined, undefined]);
  }
});

test("a figure rolls only when it changes, never as it's first read, on Home's tiles and the next train's card", async () => {
  const page = await openPage({ features: { trains: true, mail: true, countdowns: true }, replies: pageReplies(), motion: "on" });
  const rolled = () => page.page.querySelectorAll(".rolled").map((one) => one.textContent);
  assert.deepEqual(rolled(), []);
  const mail = pageReplies()["/api/mail"];
  page.replies["/api/mail"] = { ...mail, accounts: [{ ...mail.accounts[0], unread: 7 }, mail.accounts[1]] };
  const seen = new Set();
  for (let step = 0; step < 900; step++) {
    await page.pass(200);
    for (const one of rolled()) seen.add(one);
    if (seen.size > 0) break;
  }
  assert.deepEqual([...seen], ["10"], "only the one that changed");
  await page.click(tileFrom(page, "train"));
  await page.pass(400);
  const trains = pageReplies()["/api/trains"];
  page.replies["/api/trains"] = { ...trains, departures: [{ ...trains.departures[0], expected: "08:36" }, ...trains.departures.slice(1)] };
  seen.clear();
  for (let step = 0; step < 900; step++) {
    await page.pass(200);
    for (const one of rolled()) seen.add(one);
    if (seen.size > 0) break;
  }
  assert.ok(seen.has("Expected 08:36"));
  assert.ok(!seen.has("08:31"), "the time it leaves didn't change");
});

test("no move lasts longer than 350 ms, and every one is only for people who haven't asked for less motion", () => {
  assert.equal(longestMs, 350);
  const blocks = [...style.matchAll(/@media \(prefers-reduced-motion: no-preference\) \{\n([^]*?)\n\}\n/g)].map((one) => one[1]).join("\n");
  const declared = [...blocks.matchAll(/(?:animation|transition)(?:-duration)?: ([^;]+);/g)].flatMap((one) => one[1].split(/,(?![^(]*\))/).map((part) => part.trim()));
  assert.ok(declared.length > 20);
  const ms = (/** @type {string} */ part) => [...part.replace(/cubic-bezier\([^)]*\)/g, "").matchAll(/(?<![\w.])([\d.]+)(ms|s)\b/g)].map((one) => Number(one[1]) * (one[2] === "s" ? 1000 : 1)).reduce((sum, one) => sum + one, 0);
  let looping = 0;
  for (const part of declared) {
    if (loops.some((name) => part.startsWith(`${name} `)) && part.includes("infinite")) looping += 1;
    else assert.ok(ms(part) <= longestMs, part);
  }
  assert.equal(looping, 2);
  assert.ok(declared.some((part) => ms(part) === 340) && declared.some((part) => ms(part) === 180));
  for (const name of ["view-transition-name", "@starting-style", "::view-transition"]) assert.ok(!style.replace(/@media \(prefers-reduced-motion: no-preference\) \{\n[^]*?\n\}\n/g, "").includes(name), `${name} outside the motion rules`);
  for (const [, name] of blocks.matchAll(/animation: ([a-z-]+) /g)) if (name !== "none") assert.ok(style.includes(`@keyframes ${name} {`), name);
});

test("sheets only rise and sink where the browser can move pages too, and a sheet that's sinking can't be tapped", async () => {
  const on = await openPage({ features: {}, motion: "on" });
  const off = await openPage({ features: {} });
  assert.deepEqual([on, off].map((page) => page.page.documentElement.classList.contains("moves")), [true, false]);
  assert.match(style, /\n\.sheet:not\(\[open\]\) \{\n {2}pointer-events: none;\n\}/);
  for (const found of style.matchAll(/^ *([^\n{}]*\.sheet[^\n{}]*) \{\n([^}]*)\}/gm)) if (/transition|translateY/.test(found[2])) assert.match(found[1], /^\.moves \.sheet/);
});
