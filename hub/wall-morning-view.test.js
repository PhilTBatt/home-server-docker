// @ts-check
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { morningPage } from "./wall-morning.js";
import { isMorningDrawer } from "./wall-preact.js";

/**
 * @typedef {{ tag: string, class: string, label?: string, text?: string, style?: Record<string, string>, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/** @returns {Promise<{ MorningPage: (props: { view: import("./wall-morning.js").MorningPageView }) => Node, drawMorning: unknown, forgetMorning: unknown }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-morning-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/**
 * @param {unknown} node
 * @returns {Tree[]}
 */
function tree(node) {
  if (Array.isArray(node)) return node.flatMap(tree);
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [{ tag: "#text", class: "", text: String(node) }];
  const one = /** @type {Node} */ (node);
  if (typeof one.type === "function") return tree(one.type(one.props));
  if (one.type === undefined || typeof one.type !== "string") return tree(one.props.children);
  const children = tree(one.props.children);
  /** @type {Tree} */
  const out = { tag: one.type, class: String(one.props.class ?? "") };
  if (typeof one.props["aria-label"] === "string") out.label = one.props["aria-label"];
  if (typeof one.props.style === "object" && one.props.style !== null) out.style = /** @type {Record<string, string>} */ (one.props.style);
  if (children.length > 0 && children.every((child) => child.tag === "#text")) out.text = children.map((child) => child.text).join("");
  else if (children.length > 0) out.children = children;
  return [out];
}

/**
 * @param {Tree[]} trees
 * @returns {Tree[]}
 */
function flat(trees) {
  return trees.flatMap((one) => [one, ...flat(one.children ?? [])]);
}

/** @type {import("./wall-cards.js").TrainDetails} */
const details = {
  kind: "trains",
  from: "Example Town",
  via: "Midtown",
  to: "Example City",
  updates: 0,
  rows: ["07:14", "07:29", "07:44"].map((leaves, i) => ({ leaves, expected: "On time", late: false, cancelled: false, bus: false, platform: "1", destination: null, arrives: `08:${21 + i * 15}`, arrivesExpected: null, change: { arrives: `07:${24 + i * 15}`, leaves: `07:${33 + i * 15}`.replace("07:63", "08:03"), expected: "On time", platform: "15", minutes: 9, bus: false }, tight: false })),
};

/**
 * @param {boolean} office
 * @param {string | null} mode
 */
function view(office, mode = null) {
  const made = morningPage({
    morning: { phase: "speaking", at: "06:45", snoozedUntil: null },
    day: { office, weather: { state: "ok", temp: 5, sky: "rain", summary: "5°C and rain now", rain: [{ time: "07:00", chance: 70 }], credit: "Weather data by Open-Meteo.com" }, reminders: [{ text: "Laptop charger", at: "08:30" }], calendar: { kind: "calendar-slot", state: "ok", why: null, guest: false, events: [{ time: "08:00", until: "08:15", title: "Stand-up", kind: "event", tentative: false, now: false }], more: 0, tomorrow: 0 } },
    picturedDay: "Tuesday morning",
    mode,
    timers: [{ text: "Leave for the 07:14", due: "2026-11-30T07:02:00.000Z" }],
    train: { leaves: "07:14", expected: "On time", platform: "1", to: "Example City", cancelled: false, late: false, inMinutes: 29 },
    details,
    hours: "06",
    minutes: "45",
    snoozedClock: "",
    now: Date.parse("2026-11-30T06:45:00.000Z"),
  });
  assert.ok(made !== null);
  return made;
}

test("the views file has both drawing functions the wall's guard asks for", async () => {
  assert.equal(isMorningDrawer(await views()), true);
});

test("the office day draws the clock, the leave chip, the four modules in their slots and the change on every train row", async () => {
  const { MorningPage } = await views();
  const all = flat(tree(MorningPage({ view: view(true) })));
  assert.equal(all[0].class, "mr-page mr-office");
  const byClass = (/** @type {string} */ name) => all.filter((one) => one.class.split(" ").includes(name));
  assert.equal(byClass("mr-clock")[0].children?.map((one) => one.text).join(""), "06:45");
  assert.equal(byClass("mr-lead-chip")[0].class, "mr-lead-chip t-yellow mr-pulse");
  assert.equal(byClass("mr-lead-chip")[0].text, "Leave in 17 min");
  assert.equal(byClass("mr-badge")[0].text, "Office day");
  assert.deepEqual(byClass("mr-left")[0].children?.map((one) => one.label), ["Outside", "For today"]);
  assert.deepEqual(byClass("mr-right")[0].children?.map((one) => one.label), ["Your train", "Calendar"]);
  assert.equal(byClass("mr-train-change")[0].text, "Change at Midtown: 07:24 to 07:33, platform 15 (9 min)");
  const others = byClass("mr-train-other").map((one) => one.text ?? "");
  assert.deepEqual(others, ["If you miss it: 07:29, in at 08:36 · change at Midtown 07:39 to 07:48", "Then: 07:44, in at 08:51 · change at Midtown 07:54 to 08:03"]);
  assert.deepEqual(byClass("mr-stop-name").map((one) => one.text), ["Example Town", "Midtown", "Example City"]);
  assert.deepEqual(byClass("mr-rain-bar")[0].style, { transform: "scaleY(0.7)" });
  assert.equal(byClass("mr-ride").length, 1);
});

test("the home day keeps Teams' space empty above the reminders, draws no mail, and in guest mode the left spans the wall", async () => {
  const { MorningPage } = await views();
  const home = flat(tree(MorningPage({ view: view(false) })));
  assert.equal(home[0].class, "mr-page mr-home");
  const right = home.find((one) => one.class.startsWith("mr-right"));
  assert.deepEqual(right?.children?.map((one) => one.class.split(" ")[0]), ["mr-gap", "mr-card"]);
  assert.equal(right?.children?.[1].label, "For today");
  assert.equal(home.some((one) => /teams|mail|unread/i.test(`${one.class} ${one.label ?? ""} ${one.text ?? ""}`)), false);
  assert.equal(home.filter((one) => one.class.includes("mr-ride") || one.class.includes("mr-pulse")).length, 0, "the home day moves only its colon and glow");
  const guest = flat(tree(MorningPage({ view: view(false, "guest") })));
  assert.equal(JSON.stringify(guest).includes("Laptop charger"), false);
  assert.equal(guest.find((one) => one.class.startsWith("mr-left"))?.class, "mr-left mr-n2 mr-wide");
  assert.equal(guest.find((one) => one.class.startsWith("mr-right"))?.children, undefined);
});

test("every class the page draws is prefixed and styled in wall-morning.css, which no other sheet shares, with text at 14px or more and four moving layers at most", () => {
  const source = readFileSync(new URL("./src/wall-morning-view.tsx", import.meta.url), "utf8");
  const sheet = readFileSync(new URL("./wall-morning.css", import.meta.url), "utf8");
  const used = new Set([...source.matchAll(/\b(mr-[a-z0-9-]+)/g)].map((match) => match[1]).filter((name) => !name.endsWith("-")));
  const styled = new Set([...sheet.matchAll(/\.(mr-[a-z0-9-]+)/g)].map((match) => match[1]));
  for (const name of used) if (!["mr-office", "mr-n", "mr-k-reminders", "mr-k-calendar", "mr-k-train", "mr-maybe", "mr-row", "mr-change"].includes(name) && !/^mr-n\d$/.test(name)) assert.ok(styled.has(name), name);
  for (const file of readdirSync(new URL(".", import.meta.url)).filter((name) => name.endsWith(".css") && name !== "wall-morning.css")) assert.equal(/\.mr-[a-z]/.test(readFileSync(new URL(`./${file}`, import.meta.url), "utf8")), false, file);
  for (const match of sheet.matchAll(/font-size:\s*(\d+)px/g)) assert.ok(Number(match[1]) >= 14, match[0]);
  for (const rule of sheet.split("}")) if (/\.(t-|mr-)/.test(rule) && rule.includes("{")) assert.ok(/^\s*([^{]*\.mr-|[^{]*\.morning)/.test(rule.split("{")[0]) || rule.trim().startsWith("@") || rule.trim().startsWith("0%") || /^\s*\d/.test(rule) || rule.trim().startsWith("body.morning-on"), rule);
  assert.deepEqual([...sheet.matchAll(/@keyframes ([a-z-]+)/g)].map((match) => match[1]), ["mr-colon", "mr-colon-soft", "mr-nudge", "mr-ride"]);
  assert.match(sheet, /body\.morning-on\.morning-r9 \.caption \{\n {2}top: 548px;/);
  assert.match(sheet, /\.mr-left \{[^}]*top: 320px;[^}]*height: 208px;/);
  assert.match(sheet, /\.mr-right \{[^}]*top: 80px;[^}]*height: 448px;/);
  assert.match(sheet, /\.mr-left\.mr-wide \{\n {2}width: 1216px;/);
  assert.match(sheet, /\.mr-gap \{\n {2}flex: 0 0 232px;/);
});

test("wall.html links the sheet and gives Preact its own box, and wall.js draws it only with the morning's day and the views file, with the glow and the clock on their own until then", () => {
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<link rel="stylesheet" href="wall-morning\.css">/);
  assert.match(html, /<div id="morning-glow" class="morning-glow" aria-hidden="true"><\/div>\n\s*<div id="mr-box" class="mr-box"><\/div>/);
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function showMorningR9("), wall.indexOf("function trainRowElement("));
  assert.match(body, /if \(picture\.morningDay === undefined\) return null;/);
  assert.match(body, /const views = preactPages\.viewsFor\("wall-morning-view"\);\n {2}if \(!isMorningDrawer\(views\)\) return null;/);
  assert.match(body, /loaded\.forgetMorning\(into\);/);
  const show = wall.slice(wall.indexOf("function showMorning("), wall.indexOf("function showMorningR9("));
  assert.match(show, /if \(!r9\) forgetMorningR9\(\);/);
  assert.ok(show.indexOf('setText(byId("morning-hours")') > show.indexOf("forgetMorningR9();") && show.includes("glow.style.opacity"), "the wall still wakes him with the glow and the time when there's no drawing");
});
