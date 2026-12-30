import assert from "node:assert/strict";
import { test } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { forgetAnswer, forgetQuestion, howMuch, mostStores, privacyFrom, privacySummary, showPrivacy, sizeWords } from "./privacy-card.js";
import { wiringProblems } from "./card-wiring.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";

const fixture = {"forget":true,"stores":[{"id":"dogs","title":"The dog log","holds":"When the dogs were fed and walked, and whether it was logged by phone or by voice","kept":"8 days, at most 100 entries","place":"disk","read":"ok","items":2,"unit":"entries","bytes":120,"oldest":"2026-11-29T08:00:00.000Z","forget":"yes","why":null},{"id":"diary","title":"The diary","holds":"Each morning, a note of yesterday's events counted by kind, sent to the brain's inbox","kept":"In the brain until you file or delete it; the hub keeps only the last day it wrote","place":"brain","read":"ok","items":null,"unit":"notes","bytes":null,"oldest":null,"forget":"no","why":"The diary's notes are in the brain's inbox, and the hub never deletes a note there: file or delete them in the brain yourself"},{"id":"jarvis-answers","title":"Jarvis's answer log","holds":"A line per answer: its times, cost, rating and whether it was spoken, typed or from the phone; never the words","kept":"Until it's forgotten: the log isn't trimmed (jarvis/data/answers.jsonl)","place":"jarvis","read":"ok","items":null,"unit":"lines","bytes":null,"oldest":null,"forget":"waiting","why":"Asked: Jarvis forgets it at his next report"}]};
const dayOf = (/** @type {string} */ at) => at.slice(0, 10);
const typed = privacyFrom(fixture);
if (typed === null) throw new Error("the fixture must be accepted");
const rows = typed.stores;

test("the card takes as many stores as the hub may list, and one more is refused whole", () => {
  assert.match(readFileSync(new URL("../api/src/modules/privacy/stores.ts", import.meta.url), "utf8"), new RegExp(`export const mostStores = ${mostStores};`), "the card's most is the hub's most");
  const many = (/** @type {number} */ count) => ({ forget: true, stores: Array.from({ length: count }, (_, i) => ({ ...fixture.stores[0], id: `store-${i}` })) });
  assert.equal(privacyFrom(many(mostStores))?.stores.length, mostStores);
  assert.equal(privacyFrom(many(mostStores + 1)), null);
});

test("the API's GET /privacy reply is accepted as it is, and anything odd is refused whole", () => {
  assert.deepEqual(privacyFrom(fixture), fixture);
  const row = fixture.stores[0];
  const bad = [null, [], { ...fixture, forget: "yes" }, { ...fixture, stores: [row, row] }, { ...fixture, stores: [{ ...row, id: "Dogs" }] }, { ...fixture, stores: [{ ...row, title: "<b>x</b>\u202e" }] }, { ...fixture, stores: [{ ...row, place: "cloud" }] }, { ...fixture, stores: [{ ...row, items: -1 }] }, { ...fixture, stores: [{ ...row, forget: "maybe" }] }, { ...fixture, stores: [{ ...row, oldest: "yesterday" }] }];
  for (const reply of bad) assert.equal(privacyFrom(reply), null, JSON.stringify(reply).slice(0, 80));
});

test("the card takes what every store on the hub counts in, so one new kind of thing never empties the whole page", () => {
  const modules = new URL("../api/src/modules/", import.meta.url);
  const files = readdirSync(modules, { recursive: true }).map(String).filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"));
  const sources = files.map((file) => readFileSync(new URL(file.replaceAll("\\", "/"), modules), "utf8")).filter((source) => source.includes("PersonalStore"));
  const units = new Set(sources.flatMap((source) => [...source.matchAll(/\bunit: "([^"]*)"/g)].map((match) => match[1])));
  assert.ok(units.has("robots, tries and runs") && units.has("jobs done") && units.has("things said"), [...units].join(" | "));
  for (const unit of units) assert.notEqual(privacyFrom({ ...fixture, stores: [{ ...fixture.stores[0], unit }] }), null, unit);
  assert.equal(howMuch({ ...rows[0], items: 3, unit: "jobs done" }, dayOf), "3 jobs done, 120 bytes, since 2026-11-29.");
  assert.equal(howMuch({ ...rows[0], items: 1, unit: "jobs done" }, dayOf), "1 job done, 120 bytes, since 2026-11-29.");
});

test("each store says how much, in plain words, and the summary says whether forgetting is on", () => {
  assert.equal(howMuch(rows[0], dayOf), "2 entries, 120 bytes, since 2026-11-29.");
  assert.equal(howMuch({ ...rows[0], items: 1 }, dayOf), "1 entry, 120 bytes, since 2026-11-29.");
  assert.equal(howMuch(rows[1], dayOf), "Not counted here.");
  assert.equal(howMuch(rows[2], dayOf), "Jarvis hasn't said how big it is yet.");
  assert.equal(howMuch({ ...rows[0], read: "failed" }, dayOf), "Couldn't count it just now.");
  assert.deepEqual([sizeWords(900), sizeWords(4096), sizeWords(3 * 1024 * 1024)], ["900 bytes", "4 KB", "3.0 MB"]);
  const list = privacyFrom(fixture);
  assert.ok(list !== null);
  assert.equal(privacySummary(list), "3 stores of personal data. Forget one below: the phone asks first.");
  assert.equal(privacySummary({ ...list, forget: false }), "3 stores of personal data. Forgetting is switched off (PRIVACY_FORGET).");
  assert.equal(privacySummary({ ...list, stores: [] }), "Nothing that holds personal data is switched on.");
});

test("the yes names the store and what goes, and Jarvis's says he does it at his next report", () => {
  assert.equal(forgetQuestion(rows[0]), "Forget The dog log now? Everything in it is deleted: When the dogs were fed and walked, and whether it was logged by phone or by voice. It can't be undone.");
  assert.equal(forgetQuestion(rows[2]), "Forget Jarvis's answer log? Jarvis empties it at his next report, within 5 minutes. It can't be undone.");
  assert.equal(forgetAnswer(200, { done: "forgot" }), "Forgotten.");
  assert.equal(forgetAnswer(200, { done: "asked" }), "Asked Jarvis: he forgets it at his next report.");
  assert.equal(forgetAnswer(409, { error: "Not in guest mode" }), "Couldn't forget it: Not in guest mode.");
  assert.equal(forgetAnswer(500, "<html>"), "Couldn't forget it: the API replied 500.");
});

const inside = (/** @type {any} */ row) => row.children[0];

function fakeDom() {
  /** @type {any[]} */
  const made = [];
  const element = () => {
    /** @type {any} */
    const one = { textContent: "", className: "", type: "", disabled: false, children: /** @type {any[]} */ ([]), handlers: /** @type {Record<string, () => Promise<void>>} */ ({}) };
    one.append = (/** @type {any[]} */ ...kids) => one.children.push(...kids);
    one.replaceChildren = (/** @type {any[]} */ ...kids) => (one.children = kids);
    one.setAttribute = (/** @type {string} */ name, /** @type {string} */ value) => (one[name] = value);
    one.addEventListener = (/** @type {string} */ kind, /** @type {() => Promise<void>} */ done) => (one.handlers[kind] = done);
    made.push(one);
    return one;
  };
  const parts = { ".privacy-summary": element(), ".privacy-list": element(), ".privacy-status": element() };
  const section = /** @type {HTMLElement} */ (/** @type {unknown} */ ({ hidden: true, querySelector: (/** @type {keyof typeof parts} */ name) => parts[name] }));
  /** @type {any} */ (globalThis).document = { createElement: element };
  return { parts, section };
}

test("a Forget button shows only where the API says yes; it asks first, and only a yes posts the store's own id as JSON", async () => {
  const { parts, section } = fakeDom();
  /** @type {string[]} */
  const asked = [];
  /** @type {string[]} */
  const questions = [];
  let answer = false;
  const fetcher = /** @type {typeof fetch} */ (async (url, init) => {
    asked.push(`${init?.method ?? "GET"} ${String(url)}${init?.body === undefined ? "" : ` ${String(init.body)} ${JSON.stringify(init.headers)}`}`);
    return String(url) === "/api/privacy" ? new Response(JSON.stringify(fixture), { status: 200 }) : new Response(JSON.stringify({ done: "forgot", row: fixture.stores[0] }), { status: 200 });
  });
  await showPrivacy(section, true, { fetch: fetcher, confirm: (text) => (questions.push(text), answer), dayOf });
  assert.equal(section.hidden, false);
  const rows = parts[".privacy-list"].children.map(inside);
  assert.equal(rows.length, 3);
  const buttons = rows.map((/** @type {any} */ row) => row.children.find((/** @type {any} */ kid) => kid.className === "privacy-forget"));
  assert.deepEqual(buttons.map((/** @type {any} */ one) => one !== undefined), [true, false, false]);
  assert.ok(rows[2].children.some((/** @type {any} */ kid) => kid.textContent === "Asked: Jarvis forgets it at his next report"));
  await buttons[0].handlers.click();
  assert.deepEqual(asked, ["GET /api/privacy"], "a no posts nothing");
  answer = true;
  await buttons[0].handlers.click();
  assert.equal(questions.length, 2);
  assert.deepEqual(asked.slice(1), ['POST /api/privacy/dogs/forget {"yes":"dogs"} {"content-type":"application/json"}', "GET /api/privacy"]);
  const after = parts[".privacy-list"].children.map(inside);
  assert.deepEqual([after[0].children.at(-1).textContent, after[1].children.some((/** @type {any} */ kid) => kid.textContent === "Forgotten."), parts[".privacy-status"].textContent], ["Forgotten.", false, ""], "under the row he pressed, not at the foot of a long list");
});

test("with PRIVACY off (a 404) or not in the features list the card stays hidden; in guest mode it says so", async () => {
  const { parts, section } = fakeDom();
  /** @type {string[]} */
  const asked = [];
  await showPrivacy(section, false, { fetch: /** @type {typeof fetch} */ (async (url) => (asked.push(String(url)), new Response("{}", { status: 200 }))) });
  assert.deepEqual([section.hidden, asked], [true, []]);
  await showPrivacy(section, true, { fetch: /** @type {typeof fetch} */ (async () => new Response("{}", { status: 404 })) });
  assert.equal(section.hidden, true);
  await showPrivacy(section, true, { fetch: /** @type {typeof fetch} */ (async () => new Response(JSON.stringify({ error: "Not in guest mode" }), { status: 409 })) });
  assert.deepEqual([section.hidden, parts[".privacy-summary"].textContent, parts[".privacy-list"].children], [false, "Hidden in guest mode.", []]);
});

test("the card has a page inside Security, hidden until the features list says privacy, and its class names are its own", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(html, /<section id="privacy" class="card" aria-labelledby="privacy-heading" hidden>/);
  assert.deepEqual(wiringProblems("privacy", "privacy", "showPrivacy"), []);
  for (const name of ["wall.css", "style.css"]) {
    const css = readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
    const own = (css.match(/\.privacy-[a-z]+/g) ?? []).filter((one, i, all) => all.indexOf(one) === i).sort();
    assert.deepEqual(own, name === "wall.css" ? [] : [".privacy-list", ".privacy-much", ".privacy-row", ".privacy-why"]);
  }
});

test("a Forget that failed says so under its own row, and one whose answer was lost never says it's forgotten", async () => {
  const good = pageReplies();
  const page = await openPage({ features: featuresOf("all"), replies: { ...good, "POST /api/privacy/dogs/forget": () => replied(500, { error: "The file couldn't be removed" }) }, hash: "#privacy" });
  const row = () => page.byId("privacy").querySelectorAll(".privacy-row")[0];
  row().querySelector("button").click();
  await page.settle();
  assert.match(row().textContent, /Couldn't forget it: The file couldn't be removed\.$/);
  page.replies["POST /api/privacy/dogs/forget"] = offline;
  row().querySelector("button").click();
  await page.settle();
  assert.match(row().textContent, /Couldn't reach the API, so it may not be forgotten\. Try again in a moment\.$/);
  page.replies["/api/privacy"] = offline;
  row().querySelector("button").click();
  await page.settle();
  assert.deepEqual([page.byId("privacy").querySelectorAll(".privacy-row").length, page.byId("privacy").querySelector(".privacy-status").textContent], [0, "Couldn't reach the API, so it may not be forgotten. Try again in a moment."], "with no list to put it in, it's still said");
  const list = /** @type {any} */ (good["/api/privacy"]);
  const without = await openPage({ features: featuresOf("all"), replies: { ...good, "POST /api/privacy/dogs/forget": () => ((without.replies["/api/privacy"] = { ...list, stores: list.stores.filter((/** @type {any} */ one) => one.id !== "dogs") }), { done: "forgot" }) }, hash: "#privacy" });
  without.byId("privacy").querySelectorAll(".privacy-row")[0].querySelector("button").click();
  await without.settle();
  assert.equal(without.byId("privacy").querySelector(".privacy-status").textContent, "Forgotten.", "and with its own row gone from the list");
});

test("the phone's own copy only says Forgotten once it's gone", async () => {
  const { parts, section } = fakeDom();
  let clears = false;
  let routes = ["/api/trains"];
  const phone = { held: async () => ({ routes, oldest: null }), forget: async () => void (clears ? (routes = []) : null) };
  const fetcher = /** @type {typeof fetch} */ (async () => new Response(JSON.stringify(fixture), { status: 200 }));
  const last = () => inside(parts[".privacy-list"].children.at(-1));
  const press = () => last().children.find((/** @type {any} */ kid) => kid.className === "privacy-forget").handlers.click();
  await showPrivacy(section, true, { fetch: fetcher, confirm: () => true, dayOf, phone });
  await press();
  assert.match(last().children.at(-1).textContent, /^Couldn't forget it: /);
  clears = true;
  await press();
  assert.equal(last().children.at(-1).textContent, "Forgotten.");
  assert.equal(last().children.at(-1).role, "status", "it's read aloud as it lands");
  const broken = async () => Promise.reject(new Error("The operation is insecure"));
  for (const part of /** @type {const} */ (["forget", "held"])) {
    const other = fakeDom();
    let looks = 0;
    const odd = { held: async () => (part === "held" && looks++ > 0 ? broken() : { routes: ["/api/trains"], oldest: null }), forget: part === "forget" ? broken : async () => undefined };
    await showPrivacy(other.section, true, { fetch: fetcher, confirm: () => true, dayOf, phone: odd });
    await inside(other.parts[".privacy-list"].children.at(-1)).children.find((/** @type {any} */ kid) => kid.className === "privacy-forget").handlers.click();
    assert.match(inside(other.parts[".privacy-list"].children.at(-1)).children.at(-1).textContent, /^Couldn't forget it: /, `a browser whose ${part} fails`);
  }
});

test("what came of a Forget stays under its row when the list is read again by itself, for two minutes and no longer", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/privacy/dogs/forget": () => replied(500, { error: "The file couldn't be removed" }) }, hash: "#privacy" });
  const row = () => page.byId("privacy").querySelectorAll(".privacy-row")[0];
  await page.pass(290_000, 10_000);
  row().querySelector("button").click();
  await page.settle();
  page.forget();
  await page.pass(20_000, 10_000);
  assert.equal(page.asked("/api/privacy"), 1, "the page has read the list again by itself");
  assert.match(row().textContent, /Couldn't forget it: The file couldn't be removed\.$/);
  await page.pass(310_000, 10_000);
  assert.doesNotMatch(row().textContent, /Couldn't forget it/);
});

test("each store is one closed line with its name and how many, and one he opened stays open when the list is read again", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), hash: "#privacy" });
  const folds = () => page.byId("privacy").querySelectorAll("details");
  assert.deepEqual(folds().slice(0, 3).map((/** @type {any} */ one) => [one.querySelector("summary").textContent, one.open]), [["The dog log2 entries", false], ["The diaryNot counted", false], ["Jarvis's answer logNot counted", false]]);
  assert.match(folds()[0].textContent, /When the dogs were fed.*Kept: 8 days/);
  folds()[0].open = true;
  await page.pass(301_000, 10_000);
  assert.deepEqual(folds().slice(0, 2).map((/** @type {any} */ one) => one.open), [true, false]);
});
