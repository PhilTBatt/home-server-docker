// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { detailPages } from "./wall-cards.js";
import { guestHeading, heading, isPcPage, kindWords, listed, moneyLines, nothingMissingLine, nothingOpenLine, pcView, pounds } from "./wall-pc.js";
import { pageGroups } from "./wall-pages.js";

const build = {
  v: 1,
  parts: [
    { id: "case1", kind: "case", name: "Example tower case", ref: null, guess: false, have: "owned", paid: 2500, at: null, facts: {} },
    { id: "board1", kind: "board", name: "Example board", ref: null, guess: false, have: "bought", paid: 9000, at: "tray", facts: {} },
    { id: "cpu1", kind: "cpu", name: "Example CPU", ref: null, guess: false, have: "need", paid: null, at: "socket", facts: {} },
  ],
  plugs: [],
  standoffs: true,
  budget: 50000,
};
const total = { spent: 11500, paidParts: 2, unpaidParts: 0, toBuy: 12345, priced: 1, unpriced: 0, guessed: 0, budget: 50000, left: 26155, prices: "live" };
const page = { kind: "pc", guest: false, name: "Example desk PC", build, missing: ["CPU cooler", "memory", "drive", "power supply"], parts: { all: 3, fitted: 3, toBuy: 1 }, total };
const guestBuild = { ...build, budget: null, parts: build.parts.map((part) => ({ ...part, name: part.kind, paid: null, have: "need" })) };
const guestPage = { kind: "pc", guest: true, name: null, build: guestBuild, missing: ["drive"], parts: { all: 3, fitted: 3, toBuy: 3 }, total: null };
const nothing = { kind: "pc", guest: false, name: null, build: null, missing: [], parts: null, total: null };

test("the page is taken only in exactly the API's shape", () => {
  assert.equal(isPcPage(page), true);
  assert.equal(isPcPage(guestPage), true);
  assert.equal(isPcPage(nothing), true);
  assert.equal(isPcPage({ ...nothing, guest: true }), true);
  assert.equal(isPcPage({ ...page, total: { ...total, toBuy: null, priced: 0, prices: "off" } }), true);
  /** @type {[string, unknown][]} */
  const wrong = [
    ["an extra key", { ...page, extra: 1 }],
    ["a missing key", Object.fromEntries(Object.entries(page).filter(([key]) => key !== "parts"))],
    ["another kind", { ...page, kind: "circuit" }],
    ["a guest page with a name", { ...guestPage, name: "Example desk PC" }],
    ["a guest page with a total", { ...guestPage, total }],
    ["a guest page with a budget", { ...guestPage, build: { ...guestBuild, budget: 50000 } }],
    ["a long name", { ...page, name: "x".repeat(41) }],
    ["an empty name", { ...page, name: "" }],
    ["a word not on the list", { ...page, missing: ["flux capacitor"] }],
    ["a word twice", { ...page, missing: ["drive", "drive"] }],
    ["a part id out of pattern", { ...page, build: { ...build, parts: [{ ...build.parts[0], id: "x1" }] }, parts: { all: 1, fitted: 1, toBuy: 0 } }],
    ["a kind not on the list", { ...page, build: { ...build, parts: [{ ...build.parts[0], kind: "sound" }] }, parts: { all: 1, fitted: 1, toBuy: 0 } }],
    ["counts that don't match the parts", { ...page, parts: { all: 4, fitted: 3, toBuy: 1 } }],
    ["more fitted than there are", { ...page, parts: { all: 3, fitted: 4, toBuy: 1 } }],
    ["a fractional price", { ...page, total: { ...total, spent: 1.5 } }],
    ["a price with prices off", { ...page, total: { ...total, prices: "off" } }],
    ["a price reading", { ...page, total: { ...total, prices: "maybe" } }],
    ["money left with no budget", { ...page, total: { ...total, budget: null } }],
    ["a total missing a key", { ...page, total: { ...total, guessed: undefined } }],
    ["a build with no build fields", { ...page, build: { v: 1, parts: [] } }],
    ["nothing open but a name", { ...nothing, name: "Example desk PC" }],
    ["nothing open but a total", { ...nothing, total }],
    ["too many parts", { ...page, build: { ...build, parts: Array.from({ length: 25 }, (_, index) => ({ id: `fan${index + 1}`, kind: "fan" })) }, parts: { all: 25, fitted: 0, toBuy: 0 } }],
  ];
  for (const [why, value] of wrong) assert.equal(isPcPage(value), false, why);
  assert.equal(isPcPage(null), false);
  assert.equal(isPcPage([]), false);
});

test("the words: the build's name, what's missing, how much is fitted and the money", () => {
  const view = pcView(/** @type {any} */ (page));
  assert.deepEqual([view.state, view.guest, view.title], ["shown", false, "Example desk PC"]);
  assert.equal(view.missing, "Still missing: CPU cooler, memory, drive and power supply");
  assert.equal(view.counts, "3 of 3 parts fitted · 1 still to buy");
  assert.deepEqual(view.money, ["Spent £115 on 2 parts", "£123.45 to buy at today's best prices", "£261.55 of the £500 budget left"]);
  assert.equal(pcView(/** @type {any} */ ({ ...page, missing: [] })).missing, nothingMissingLine);
  assert.equal(listed(["drive"]), "drive");
  assert.equal(listed(["drive", "memory"]), "drive and memory");
  assert.deepEqual([pounds(0), pounds(1), pounds(123456)], ["£0", "£0.01", "£1234.56"]);
});

test("with prices off the money is only what's paid, and the wall says there are no prices rather than a sum", () => {
  assert.deepEqual(moneyLines({ ...total, toBuy: null, priced: 0, unpriced: 2, prices: "off", left: 38500 }), ["Spent £115 on 2 parts", "2 parts to buy, no prices on the wall", "£385 of the £500 budget left"]);
  assert.deepEqual(moneyLines({ ...total, toBuy: 0, priced: 0, unpriced: 0, budget: null, left: null }), ["Spent £115 on 2 parts", "Nothing left to buy"]);
  assert.deepEqual(moneyLines({ ...total, unpriced: 1, left: -100 }), ["Spent £115 on 2 parts", "£123.45 to buy at today's best prices, 1 part with no price", "£1 over the £500 budget"]);
  assert.deepEqual(moneyLines({ ...total, spent: 0, paidParts: 0 }).slice(0, 1), ["Spent £0"]);
});

test("guest mode shows the shape and what's missing, and no name, no money and no price", () => {
  const view = pcView(/** @type {any} */ (guestPage));
  assert.deepEqual([view.state, view.guest, view.title, view.money], ["shown", true, guestHeading, []]);
  assert.equal(view.missing, "Still missing: drive");
  assert.ok(!JSON.stringify(view).includes("£"));
  assert.ok(!JSON.stringify(view).includes("Example"));
  assert.deepEqual(pcView(/** @type {any} */ (nothing)), { state: "none", guest: false, title: heading, line: nothingOpenLine, missing: "", counts: "", money: [], build: null });
  assert.equal(pcView(/** @type {any} */ ({ ...nothing, guest: true })).title, guestHeading);
});

test("the kind words are the API's and the model's own", () => {
  const api = readFileSync(new URL("../api/src/modules/wall/pc.ts", import.meta.url), "utf8");
  const model = readFileSync(new URL("./src/pc/model.ts", import.meta.url), "utf8");
  assert.match(api, /missingOrder: readonly Kind\[\] = \["case", "board", "cpu", "cooler", "memory", "storage", "gpu", "psu"\]/);
  const names = /kindNames: Readonly<Record<Kind, string>> = \{ cpu: "CPU", cooler: "CPU cooler", board: "motherboard", memory: "memory", gpu: "graphics card", storage: "drive", psu: "power supply", case: "case", fan: "case fan" \}/;
  assert.match(model, names);
  assert.deepEqual([...kindWords], ["case", "motherboard", "CPU", "CPU cooler", "memory", "drive", "graphics card", "power supply"]);
});

test("the page's styles keep their own prefix", () => {
  const css = readFileSync(new URL("./wall-pc.css", import.meta.url), "utf8");
  for (const selector of css.split("}").map((rule) => rule.slice(0, rule.indexOf("{")).trim()).filter((one) => one !== "" && !one.startsWith("@")).flatMap((one) => one.split(","))) assert.match(selector.trim(), /^(\.stage(\.wpc-shown > \.[a-z]+)?)?\.wpc-|^\.stage\.wpc-shown/, selector);
  assert.doesNotMatch(css, /\/\*/);
  for (const file of ["./wall.css", "./style.css", "./wall-circuit.css", "./wall-dealwatch.css", "./pc.css"]) assert.doesNotMatch(readFileSync(new URL(file, import.meta.url), "utf8"), /\.wpc-/, `${file} has no wpc- class`);
  for (const block of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (!/\bdisplay:\s*(flex|grid|block)/.test(block[2]) || /\[hidden\]/.test(block[1]) || /canvas|time|left/.test(block[1])) continue;
    for (const selector of block[1].split(",").map((one) => one.trim())) assert.ok(css.includes(`${selector}[hidden]`), `${selector} can be hidden`);
  }
});

test("the page is wired into the wall: its details, its section, its own stylesheet and a show function that checks the shape first", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.ok(detailPages.includes("pc"));
  assert.ok(pageGroups.every((group) => !group.ids.includes("pc")), "like the circuit, it's under Other on the flat map and in Your day's Me in folders");
  const show = wall.slice(wall.indexOf("function showPc("), wall.indexOf("function showMail("));
  assert.match(show, /const got = open\?\.page\.id === "pc" \? detailsShown\(detail, "pc", Date\.now\(\)\) : null;/);
  assert.match(show, /const page = isPcPage\(got\) \? got : null;/);
  assert.match(show, /const view = pcView\(page\);/);
  assert.doesNotMatch(show, /innerHTML/);
  assert.match(wall, /\nfullPages\.push\("wpc-shown"\);\n/);
  assert.match(wall, /\|\| circuitShown \|\| pcShown \|\|/);
  assert.match(html, /<section id="pc" class="wpc-page" aria-label="Your PC" hidden>/);
  assert.match(html, /<link rel="stylesheet" href="wall-pc\.css">/);
});
