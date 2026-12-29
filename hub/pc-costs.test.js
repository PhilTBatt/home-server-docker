// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

const here = new URL(".", import.meta.url).pathname;

/**
 * @param {string} entry
 * @param {Partial<import("esbuild").BuildOptions>} [more]
 * @returns {Promise<any>}
 */
async function bundled(entry, more = {}) {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", absWorkingDir: here, ...more });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/** @type {import("esbuild").Plugin} */
const stubHooks = {
  name: "stub-hooks",
  setup(one) {
    one.onResolve({ filter: /^preact\/hooks$/ }, () => ({ path: "hooks", namespace: "stub" }));
    one.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export const useState = (v) => [typeof v === 'function' ? v() : v, () => {}]; export const useEffect = () => {}; export const useMemo = (make) => make(); export const useRef = (v) => ({ current: v });", loader: "js" }));
  },
};

const costs = await bundled("./src/pc/costs.ts");
const client = await bundled("./src/pc/deals-client.ts");
const model = await bundled("./src/pc/model.ts");
const view = await bundled("./src/pc/ui/costs-view.tsx", { plugins: [stubHooks] });
const drawerApi = await bundled("../api/src/modules/parts/drawer.ts", { platform: "node" });
const hookApi = await bundled("../api/src/modules/parts/deals-hook.ts", { platform: "node" });

const prices = { cpu: 98_761, cpuG: 74_329, ram: 54_517, gpuPc: 300_013, psuFeed: 39_983 };

/**
 * @param {string} id
 * @param {string} group
 * @param {string} query
 * @param {Record<string, unknown>} [more]
 */
const search = (id, group, query, more = {}) => ({ id, name: id, group, on: true, source: "ebay", query, ...more });
/**
 * @param {string} id
 * @param {number | null} matches
 * @param {number | null} best
 */
const row = (id, matches, best) => ({ id, matches, best, snoozed: false, problem: false });

function liveData() {
  return {
    searches: [
      search("ryzen-5-5600", "cpu", "ryzen 5 5600"),
      search("ryzen-5-5600g", "cpu", "ryzen 5 5600g"),
      search("b550-atx", "motherboard", "b550 motherboard"),
      search("pc-rtx-3060-12gb", "whole pc", "rtx 3060 12gb (pc, computer, desktop, tower, rig)"),
      search("rtx-3060-12gb", "graphics", "rtx 3060 12gb"),
      search("ddr4-2x16gb", "ram", "ddr4 2x16gb"),
      search("atx-psu-650w-gold", "power supply", "650w gold", { on: false }),
      search("hukd-psu", "power supply", "psu", { source: "hotukdeals" }),
    ],
    rows: [row("ryzen-5-5600", 4, prices.cpu), row("ryzen-5-5600g", 2, prices.cpuG), row("b550-atx", 0, null), row("pc-rtx-3060-12gb", 3, prices.gpuPc), row("rtx-3060-12gb", null, null), row("ddr4-2x16gb", 3, prices.ram), row("hukd-psu", 1, prices.psuFeed)],
    drawer: [],
  };
}

/**
 * @param {any[]} more
 * @param {number | null} budget
 */
function exampleBuild(more = [], budget = 50_000) {
  const made = model.applyOps(model.emptyBuild(), [
    { op: "add", kind: "cpu", name: "AMD Ryzen 5 5600" },
    { op: "add", kind: "board", name: "MSI B550-A PRO" },
    { op: "add", kind: "memory", name: "Corsair 32GB (2×16GB) DDR4-3200" },
    { op: "add", kind: "gpu", name: "RTX 3060 12GB" },
    { op: "add", kind: "psu", name: "Corsair RM650" },
    { op: "add", kind: "case", name: "Phanteks P300A" },
    { op: "add", kind: "cooler", name: "Arctic Freezer 36" },
    { op: "have", id: "case1", have: "owned", paid: 4500 },
    { op: "have", id: "cool1", have: "bought", paid: 2550 },
    { op: "budget", pence: budget },
    ...more,
  ]);
  assert.ok("build" in made, JSON.stringify(made));
  return made.build;
}

/** @param {any} buildNow @param {string} id */
const partOf = (buildNow, id) => buildNow.parts.find((/** @type {any} */ one) => one.id === id);

test("a search matches a part by its group and every word of its query in the part's name, and says so", () => {
  const live = liveData();
  const buildNow = exampleBuild();
  const cpu = costs.matchesFor(partOf(buildNow, "cpu1"), live);
  assert.deepEqual(cpu.map((/** @type {any} */ one) => [one.search.id, one.how]), [["ryzen-5-5600", "words"], ["ryzen-5-5600g", "group"]]);
  assert.equal(cpu[0].why, "Matched by the search's group 'cpu' and the words 'ryzen 5 5600' in its name: 'ryzen-5-5600'.");
  assert.match(cpu[1].why, /^A guess: 'ryzen-5-5600g' is the same part type \('cpu'\), but its words 'ryzen 5 5600g' aren't all in this part's name\.$/);
  const board = costs.matchesFor(partOf(buildNow, "board1"), live);
  assert.equal(board[0].how, "words");
  assert.match(board[0].why, /the words 'b550' in its name \('motherboard' only names the part type\)/);
  const memory = costs.matchesFor(partOf(buildNow, "mem1"), live);
  assert.deepEqual(memory.map((/** @type {any} */ one) => [one.search.id, one.how]), [["ddr4-2x16gb", "words"]], "2×16GB and DDR4-3200 still hold 2x16gb and ddr4");
  const gpu = costs.matchesFor(partOf(buildNow, "gpu1"), live);
  assert.deepEqual(gpu.map((/** @type {any} */ one) => [one.search.id, one.how]), [["rtx-3060-12gb", "words"]], "a whole PC search with the same words is another group, so never a match");
  const psu = costs.matchesFor(partOf(buildNow, "psu1"), live);
  assert.deepEqual(psu.map((/** @type {any} */ one) => [one.search.id, one.how]), [["atx-psu-650w-gold", "group"], ["hukd-psu", "group"]], "a query of only the type's words is a guess");
  assert.deepEqual(costs.matchesFor(partOf(buildNow, "case1"), live), []);
});

test("an electronics search never prices or guesses at a PC part, whatever its words or its id say", () => {
  const live = { ...liveData(), searches: [search("scrap-cpu", "electronics", "ryzen 5 5600"), search("part-0a1b2c3d", "electronics", "anything")], rows: [row("scrap-cpu", 1, 100), row("part-0a1b2c3d", 1, 100)], drawer: [{ id: "0a1b2c3d", name: "AMD Ryzen 5 5600", count: 0, want: 1, deal: { words: "ryzen", most: null }, missing: true }] };
  const cpu = partOf(exampleBuild(), "cpu1");
  assert.deepEqual(costs.matchesFor(cpu, live), []);
  const line = costs.costLine(cpu, { live });
  assert.deepEqual([line.state, line.best], ["unwatched", null]);
});

test("one of a query's (a, b) choices must be in the name, a -word must not, and a search with no group matches on words alone", () => {
  const one = (/** @type {string} */ query, /** @type {string} */ name, /** @type {string | null} */ group = "graphics") => costs.wordsMatch({ id: "x", name: "x", group, on: true, source: "ebay", query }, name);
  assert.deepEqual(one("rtx 3060 (12gb, 8gb)", "Gigabyte RTX 3060 12 GB")?.words, ["rtx", "3060", "12gb"]);
  assert.equal(one("rtx 3060 (12gb, 8gb)", "RTX 3060 Ti"), null);
  assert.equal(one("rtx 3060 -ti", "RTX 3060 Ti"), null);
  assert.deepEqual(one("intel i5-12400", "Intel Core i5-12400", "cpu")?.words, ["intel", "i5", "12400"]);
  assert.equal(one("intel i5-12400", "Intel Core i5-12400F", "cpu"), null, "12400F isn't 12400");
  const live = { ...liveData(), searches: [search("plain", "", "arc a310", { group: null })], rows: [row("plain", 1, 6000)] };
  const gpu = model.applyOps(model.emptyBuild(), [{ op: "add", kind: "gpu", name: "Intel Arc A310 Eco" }]).build.parts[0];
  const found = costs.matchesFor(gpu, live);
  assert.equal(found[0].how, "words");
  assert.match(found[0].why, /^Matched by the words 'arc a310' in its name \(the search has no part type\)/);
});

test("each part's line: paid when owned or bought, the cheapest live price when needed, or which 'none' it is", () => {
  const live = liveData();
  const buildNow = exampleBuild();
  const lines = costs.costLines(buildNow, { live });
  const by = (/** @type {string} */ id) => lines.find((/** @type {any} */ one) => one.id === id);
  assert.deepEqual([by("cpu1").state, by("cpu1").best, by("cpu1").words], ["priced", prices.cpu, "£987.61 now, the cheapest the deal watcher has"]);
  assert.equal(by("cpu1").from.search.id, "ryzen-5-5600", "the 5600G is cheaper but only a guess, so never the price");
  assert.deepEqual([by("board1").state, by("board1").words], ["empty", "No matches right now: 'b550-atx' has no matches right now"]);
  assert.deepEqual([by("gpu1").state, by("gpu1").words], ["empty", "No matches right now: the search 'rtx-3060-12gb' hasn't been checked in the last six hours"]);
  assert.deepEqual([by("psu1").state, by("psu1").best], ["guess", prices.psuFeed]);
  assert.match(by("psu1").words, /^No deal watched for this by name\. A guess: £399\.83 on 'hukd-psu', not counted$/);
  assert.deepEqual([by("case1").state, by("case1").words], ["paid", "Owned, paid £45"]);
  assert.deepEqual([by("cool1").state, by("cool1").words], ["paid", "Bought, paid £25.50"]);
  const lone = model.applyOps(model.emptyBuild(), [{ op: "add", kind: "fan", name: "Noctua NF-A12x25" }]).build;
  assert.deepEqual(costs.costLines(lone, { live }).map((/** @type {any} */ one) => [one.state, one.words]), [["unwatched", "No deal watched for this"]]);
  const owned = model.applyOps(lone, [{ op: "have", id: "fan1", have: "owned" }]).build;
  assert.equal(costs.costLines(owned, { live })[0].words, "Owned, nothing paid noted");
  assert.deepEqual(costs.costLines(buildNow, { off: "prices are hidden while the hub's in guest mode." }).map((/** @type {any} */ one) => one.state), ["off", "off", "off", "off", "off", "paid", "paid"]);
  const switchedOff = { ...live, searches: live.searches.map((one) => (one.id === "ryzen-5-5600" ? { ...one, on: false } : one)), rows: live.rows.filter((one) => one.id !== "ryzen-5-5600") };
  assert.equal(costs.costLine(partOf(buildNow, "cpu1"), { live: switchedOff }).words, "No matches right now: the search 'ryzen-5-5600' is switched off, so it has no price");
  const options = { ...live, rows: live.rows.map((one) => (one.id === "ryzen-5-5600" ? { ...one, best: null } : one)) };
  assert.match(costs.costLine(partOf(buildNow, "cpu1"), { live: options }).words, /only has auctions or listings with options right now/);
});

test("totals: spent so far, still to buy at today's best prices (sure matches only), parts with no price, the budget and what's left", () => {
  const live = liveData();
  const buildNow = exampleBuild();
  const lines = costs.costLines(buildNow, { live });
  const totals = costs.totalsOf(buildNow, lines, { live });
  assert.deepEqual([totals.spent, totals.toBuy, totals.priced, totals.unpriced, totals.guessed, totals.budget, totals.left], [7050, prices.cpu + prices.ram, 2, 3, 1, 50_000, 50_000 - 7050 - prices.cpu - prices.ram]);
  assert.deepEqual(totals.words, ["Spent so far: £70.50 on 2 parts.", "Still to buy at today's best prices: £1532.78 for 2 parts.", "No price for 3 parts (1 only with a guess, not counted).", "Budget £500: £1103.28 over."]);
  const rich = exampleBuild([{ op: "budget", pence: 250_000 }]);
  assert.equal(costs.totalsOf(rich, costs.costLines(rich, { live }), { live }).words[3], "Budget £2500: £896.72 left, before the 3 parts with no price.");
  const none = exampleBuild([{ op: "budget", pence: null }]);
  assert.equal(costs.totalsOf(none, costs.costLines(none, { live }), { live }).left, null);
  assert.equal(costs.totalsOf(none, costs.costLines(none, { live }), { live }).words.at(-1), "No budget set.");
  const off = { off: "the deal watcher is switched off (DEALS=off)." };
  const offTotals = costs.totalsOf(buildNow, costs.costLines(buildNow, off), off);
  assert.deepEqual([offTotals.toBuy, offTotals.unpriced, offTotals.left], [0, 5, 50_000 - 7050]);
  assert.equal(offTotals.words[1], "Still to buy: 5 parts, with no prices: the deal watcher is switched off (DEALS=off).");
});

test("an empty build isn't told there's nothing left to buy", () => {
  const live = { live: liveData() };
  const words = (/** @type {any} */ build, /** @type {any} */ from) => costs.totalsOf(build, costs.costLines(build, from), from).words;
  assert.deepEqual(words(model.emptyBuild(), live), ["Spent so far: £0.", "No budget set."]);
  assert.deepEqual(words(model.emptyBuild(), { off: "the hub didn't answer." }), ["Spent so far: £0.", "No budget set."]);
});

test("how fresh the prices are is only said while there are prices, and a read the hub never answers ends instead of leaving old ones up as now's", async () => {
  const props = { build: model.emptyBuild(), apply() {}, prefix: "pc", client: {}, watching: null, onWatch() {}, news: null, onWatched() {} };
  const shown = (/** @type {any} */ reading) => JSON.stringify(view.CostsPanel({ ...props, reading }));
  assert.match(shown({ prices: { live: liveData() }, drawerWords: null, drawerFailed: null }), /every minute while this shows/);
  for (const reading of [null, { prices: { off: client.dealsOffWords }, drawerWords: null, drawerFailed: null }]) assert.doesNotMatch(shown(reading), /every minute while this shows/);
  /** @type {any[]} */
  const sent = [];
  const was = globalThis.fetch;
  globalThis.fetch = /** @type {typeof fetch} */ (async (_path, init) => (sent.push(init), new Response("{}")));
  try {
    await client.askHub("GET", "/api/deals/page");
    await client.askHub("POST", "/api/parts", { name: "LED" }, "0123456789abcdef0123456789abcdef");
  } finally {
    globalThis.fetch = was;
  }
  assert.deepEqual(sent.map((init) => init.signal instanceof AbortSignal), [true, false]);
  assert.ok(client.readMs < client.refreshMs);
});

test("'watch for deals' builds the parts drawer entry its own route takes, and PARTS_DEALS turns it into a switched-off search this page then matches", () => {
  const buildNow = exampleBuild();
  const gpu = partOf(buildNow, "gpu1");
  const asked = costs.watchRequest(gpu, [], costs.dealWordsOf(gpu.name), "£289.50");
  assert.deepEqual(asked, { method: "POST", path: "", body: { name: "RTX 3060 12GB", count: 0, want: 1, deal: { words: "rtx 3060 12gb", most: 289.5 } }, words: "Adds 'RTX 3060 12GB' to the parts drawer as missing, with the deal words 'rtx 3060 12gb' and a top price of £289.50." });
  const read = drawerApi.readFields(asked.body, true);
  assert.ok("fields" in read, JSON.stringify(read));
  const stamp = "2026-12-19T10:00:00.000Z";
  const entry = { id: "0a1b2c3d", code: null, place: null, added: stamp, changed: stamp, ...read.fields };
  assert.ok(drawerApi.readPart(entry), "the drawer's strict reader keeps it");
  assert.equal(drawerApi.isMissing(entry), true);
  const wanted = hookApi.wantedSearches([entry]);
  assert.deepEqual(wanted, [{ id: "part-0a1b2c3d", name: "RTX 3060 12GB", group: "other", switch: "off", query: "rtx 3060 12gb", maxPrice: 289.5, everyMinutes: 360 }]);
  const shown = { ...drawerApi.shownPart(entry) };
  const watched = { id: wanted[0].id, name: wanted[0].name, group: "other", on: false, source: "ebay", query: wanted[0].query };
  const live = { ...liveData(), searches: [watched], rows: [], drawer: [shown] };
  const offLine = costs.costLine(gpu, { live });
  assert.equal(offLine.matches[0].how, "drawer");
  assert.match(offLine.why.join(" "), /switched off: add \{ "file": "parts-wanted\.json", "switch": "on" \} to more in deals\/searches\.json/);
  const onLive = { ...live, searches: [{ ...watched, on: true }], rows: [row("part-0a1b2c3d", 2, 27_500)] };
  const onLine = costs.costLine(gpu, { live: onLive });
  assert.deepEqual([onLine.state, onLine.best], ["priced", 27_500]);
  assert.equal(onLine.from.why, "Matched by the parts drawer's 'RTX 3060 12GB', whose deal words make the search 'part-0a1b2c3d'.");
  const missingSearch = costs.costLine(gpu, { live: { ...live, searches: [] } });
  assert.match(missingSearch.why.join(" "), /the deal watcher has no search for it: PARTS_DEALS may be off/);
});

test("two long names that only differ at the end each have their own drawer entry, and one saved before that is still found", () => {
  const [small, big] = ["16GB", "32GB"].map((size) => model.applyOps(model.emptyBuild(), [{ op: "add", kind: "memory", name: `Corsair Vengeance RGB Pro DDR4 3600MHz ${size}` }]).build.parts[0]);
  const entry = (/** @type {string} */ name, /** @type {any} */ part) => ({ id: "0000beef", name, count: 0, want: 1, deal: { words: costs.dealWordsOf(part.name), most: null }, missing: true });
  assert.notEqual(costs.drawerName(small.name), costs.drawerName(big.name));
  const now = [entry(costs.drawerName(small.name), small)];
  assert.deepEqual([costs.drawerEntryFor(small, now)?.id, costs.drawerEntryFor(big, now)], ["0000beef", null]);
  assert.equal(costs.watchRequest(big, now, costs.dealWordsOf(big.name), "").method, "POST", "never the other one's deal words changed");
  const before = [entry("Corsair Vengeance RGB Pro DDR4 3600MHz", small)];
  assert.deepEqual([costs.drawerEntryFor(small, before)?.id, costs.drawerEntryFor(big, before)], ["0000beef", null]);
});

test("the drawer entry: a long or odd name is cut to the drawer's rule, an existing entry is changed not doubled, and bad input says what's wrong", () => {
  const long = model.applyOps(model.emptyBuild(), [{ op: "add", kind: "storage", name: "Samsung 990 Pro 2TB NVMe M.2 2280 PCIe 4.0 SSD with heatsink" }]).build.parts[0];
  const asked = costs.watchRequest(long, [], costs.dealWordsOf(long.name), "");
  assert.match(asked.body.name, /^Samsung 990 Pro 2TB NVMe M\.2 2280 \([a-z0-9]{4}\)$/);
  assert.ok(asked.body.name.length <= 40);
  assert.deepEqual(asked.body.deal, { words: "samsung 990 pro 2tb nvme m.2 2280 pcie 4.0 ssd with heatsink", most: null });
  assert.ok("fields" in drawerApi.readFields(asked.body, true));
  const memory = partOf(exampleBuild(), "mem1");
  assert.equal(costs.drawerName(memory.name), "Corsair 32GB (2x16GB) DDR4-3200");
  assert.ok("fields" in drawerApi.readFields(costs.watchRequest(memory, [], costs.dealWordsOf(memory.name), "").body, true));
  const there = { id: "0000beef", name: "Corsair 32GB (2x16GB) DDR4-3200", count: 1, want: null, deal: null, missing: false };
  const patch = costs.watchRequest(memory, [there], "ddr4 2x16gb", "80");
  assert.deepEqual([patch.method, patch.path, patch.body], ["PATCH", "/0000beef", { want: 2, deal: { words: "ddr4 2x16gb", most: 80 } }]);
  assert.match(patch.words, /sets keep at least to 2 so it counts as missing/);
  assert.ok("fields" in drawerApi.readFields(patch.body, false));
  assert.deepEqual(costs.watchRequest(memory, [], "ddr4 <script>", ""), { problem: "Deal words can be 1 to 100 letters, digits, spaces and . + / - only." });
  assert.deepEqual(costs.watchRequest(memory, [], "ddr4", "lots"), { problem: "Top price: That isn't an amount in pounds, like 120 or 119.99." });
  assert.deepEqual(costs.watchRequest(memory, [], "ddr4", "0"), { problem: "Top price has to be more than £0." });
  const owned = partOf(exampleBuild(), "case1");
  assert.deepEqual(costs.watchRequest(owned, [], "phanteks p300a", ""), { problem: "Only a part still needed can be watched for deals." });
});

test("the phone can tell PARTS_DEALS only by a feature line or a part- search, and says plainly when it looks off", () => {
  assert.equal(costs.partsDealsWords({ partsDeals: true }, []), null);
  assert.equal(costs.partsDealsWords({}, [search("part-0a1b2c3d", "other", "x", { on: false })]), null);
  assert.match(costs.partsDealsWords({}, [search("ryzen-5-5600", "cpu", "ryzen 5 5600")]), /^PARTS_DEALS looks switched off/);
});

test("budget and have changes are the model's own ops, from what Phil types, and the model takes them", () => {
  const buildNow = exampleBuild();
  assert.deepEqual(costs.budgetOps("£450"), { ops: [{ op: "budget", pence: 45_000 }] });
  assert.deepEqual(costs.budgetOps(""), { ops: [{ op: "budget", pence: null }] });
  assert.deepEqual(costs.budgetOps("4.5.0"), { problem: "That isn't an amount in pounds, like 120 or 119.99." });
  const cpu = partOf(buildNow, "cpu1");
  assert.deepEqual(costs.haveOps(cpu, "bought", "89.99"), { ops: [{ op: "have", id: "cpu1", have: "bought", paid: 8999 }] });
  assert.deepEqual(costs.haveOps(cpu, "need", "89.99"), { ops: [{ op: "have", id: "cpu1", have: "need", paid: null }] });
  for (const ops of [costs.budgetOps("450").ops, costs.haveOps(cpu, "bought", "89.99").ops, costs.haveOps(partOf(buildNow, "case1"), "need", "").ops]) assert.ok("build" in model.applyOps(buildNow, ops), JSON.stringify(ops));
});

/**
 * @param {Record<string, unknown | ((body: unknown) => unknown)>} replies
 */
function fakeHub(replies) {
  /** @type {{ method: string, path: string, body: unknown, saveKey?: string }[]} */
  const asked = [];
  /** @type {import("./src/pc/deals-client.js").Ask} */
  const ask = async (method, path, body, saveKey) => {
    asked.push({ method, path, body, saveKey });
    const reply = replies[path];
    if (reply === undefined) return { status: 404, json: { error: "not here" } };
    if (reply === null) return null;
    const got = typeof reply === "function" ? reply(body) : reply;
    return /** @type {any} */ (got).status === undefined ? { status: 200, json: got } : /** @type {any} */ (got);
  };
  return { asked, ask };
}

function goodReplies() {
  const live = liveData();
  return {
    "/api/system/features": { deals: true, dealsPage: true, parts: true },
    "/api/mode": { mode: "normal", since: null },
    "/api/deals/page": { kind: "dealwatch", at: null, watching: live.rows.length, worth: 0, great: 0, prices: true, rows: live.rows.map((one) => ({ ...one, name: one.id, group: null, source: "ebay", under: null, verdict: "none", guide: null, history: [] })), wide: { state: "none", why: "x" } },
    "/api/deals/searches": live.searches.map((one) => ({ ...one, everyMinutes: 30, matches: null, guidePrice: 12_000 })),
    "/api/parts": { parts: [], kinds: 0, missing: 0, most: 500 },
  };
}

test("prices come live from the deal watcher's page, matched through its searches, and every switched-off route says why there are none", async () => {
  const good = fakeHub(goodReplies());
  const reading = await client.readPrices(client.createDealsClient(good.ask));
  assert.ok("live" in reading.prices);
  assert.deepEqual(reading.prices.live.rows.find((/** @type {any} */ one) => one.id === "ryzen-5-5600"), row("ryzen-5-5600", 4, prices.cpu));
  assert.deepEqual(good.asked.map((one) => one.path), ["/api/system/features", "/api/mode", "/api/deals/page", "/api/deals/searches", "/api/parts"]);
  assert.ok(good.asked.every((one) => one.method === "GET"));
  assert.match(reading.drawerWords, /^PARTS_DEALS looks switched off/);
  const cases = [
    [{ "/api/system/features": { deals: false } }, client.dealsOffWords],
    [{ "/api/system/features": { deals: true } }, client.pageOffWords],
    [{ "/api/system/features": { status: 401, json: { error: "x" } } }, "log in on the hub's main page first, then come back."],
    [{ "/api/system/features": null }, "the hub didn't answer."],
    [{ "/api/mode": { mode: "guest" } }, client.guestWords],
    [{ "/api/deals/page": { status: 404, json: { error: "The deal watcher's page is switched off" } } }, "the deal watcher's page is switched off."],
    [{ "/api/deals/page": { kind: "dealwatch", prices: false, rows: [] } }, "the hub's answer wasn't what this page expects."],
  ];
  for (const [change, words] of cases) {
    const hub = fakeHub({ ...goodReplies(), ...change });
    const got = await client.readPrices(client.createDealsClient(hub.ask));
    assert.deepEqual(got.prices, { off: words }, JSON.stringify(change));
  }
  const guest = fakeHub({ ...goodReplies(), "/api/mode": { mode: "guest" } });
  await client.readPrices(client.createDealsClient(guest.ask));
  assert.ok(!guest.asked.some((one) => one.path.startsWith("/api/deals")), "guest mode reads no price at all");
  const noModes = fakeHub({ ...goodReplies(), "/api/mode": undefined });
  assert.ok("live" in (await client.readPrices(client.createDealsClient(noModes.ask))).prices, "modes switched off isn't guest mode");
  const noDrawer = fakeHub({ ...goodReplies(), "/api/parts": { status: 409, json: { error: "The parts drawer's file can't be read" } } });
  assert.equal((await client.readPrices(client.createDealsClient(noDrawer.ask))).drawerFailed, "Couldn't read the parts drawer: the parts drawer's file can't be read.");
});

test("prices are read when the view opens, every 60 s while it shows, never while hidden, and again when it shows", () => {
  assert.equal(client.refreshMs, 60_000);
  let reads = 0;
  /** @type {Map<number, () => void>} */
  const timers = new Map();
  let next = 1;
  /** @type {(() => void) | null} */
  let heard = null;
  const shown = { hidden: false, addEventListener: (/** @type {string} */ _type, /** @type {() => void} */ run) => (heard = run), removeEventListener: () => (heard = null) };
  const stop = client.startPriceLoop(() => (reads += 1), shown, { every: (/** @type {() => void} */ run, /** @type {number} */ ms) => (assert.equal(ms, 60_000), timers.set(next, run), next++), stop: (/** @type {number} */ id) => timers.delete(id) });
  assert.equal(reads, 1);
  for (const run of timers.values()) run();
  assert.equal(reads, 2);
  shown.hidden = true;
  /** @type {any} */ (heard)();
  assert.equal(timers.size, 0, "no timer while hidden");
  shown.hidden = false;
  /** @type {any} */ (heard)();
  assert.deepEqual([reads, timers.size], [3, 1]);
  stop();
  assert.deepEqual([timers.size, heard], [0, null]);
  const hiddenAtStart = { ...shown, hidden: true };
  let none = 0;
  client.startPriceLoop(() => (none += 1), hiddenAtStart, { every: () => 1, stop: () => {} });
  assert.equal(none, 0);
});

/**
 * @param {unknown} node
 * @returns {any[]}
 */
function elements(node) {
  if (node === null || node === undefined || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap(elements);
  const one = /** @type {any} */ (node);
  if (typeof one.type === "function") return elements(one.type(one.props));
  return [one, ...elements(one.props?.children)];
}

/** @param {any} node */
function textOf(node) {
  return elements(node)
    .flatMap((one) => [one.props?.children].flat())
    .filter((bit) => typeof bit === "string" || typeof bit === "number")
    .join(" ");
}

function storageSpy() {
  /** @type {string[]} */
  const touched = [];
  const fake = new Proxy({}, { get: (_target, key) => (touched.push(String(key)), () => null) });
  const kept = { session: Object.getOwnPropertyDescriptor(globalThis, "sessionStorage"), local: Object.getOwnPropertyDescriptor(globalThis, "localStorage") };
  Object.defineProperty(globalThis, "sessionStorage", { value: fake, configurable: true, writable: true });
  Object.defineProperty(globalThis, "localStorage", { value: fake, configurable: true, writable: true });
  const restore = () => {
    for (const [name, was] of /** @type {const} */ ([["sessionStorage", kept.session], ["localStorage", kept.local]])) {
      if (was === undefined) delete (/** @type {any} */ (globalThis))[name];
      else Object.defineProperty(globalThis, name, was);
    }
  };
  return { touched, restore };
}

test("guard: no live price ever reaches the build's ops, the drawer entry, or storage, whatever is tapped", async () => {
  const spy = storageSpy();
  try {
    const live = liveData();
    const buildNow = exampleBuild();
    const hub = fakeHub({ ...goodReplies(), "/api/parts": (/** @type {unknown} */ body) => (body === undefined ? goodReplies()["/api/parts"] : { part: {}, view: { parts: [] } }) });
    const dealsClient = client.createDealsClient(hub.ask);
    const reading = { prices: { live }, drawerWords: null, drawerFailed: null };
    const seen = Object.values(prices).map(String);
    const totals = costs.totalsOf(buildNow, costs.costLines(buildNow, { live }), { live });
    seen.push(String(totals.toBuy), String(totals.left));
    /** @type {any[]} */
    const applied = [];
    /** @type {any[]} */
    const watchStarts = [];
    const apply = (/** @type {any[]} */ ops) => {
      applied.push(ops);
      const made = model.applyOps(buildNow, ops);
      assert.ok("build" in made, JSON.stringify(made));
      return null;
    };
    const watched = { id: "psu1", words: "corsair rm650", top: "", problem: null, busy: false };
    const event = { preventDefault() {}, currentTarget: { value: "" } };
    let tapped = 0;
    for (const watching of [null, watched]) {
      const panel = view.CostsPanel({ build: buildNow, apply, prefix: "pc", reading, client: dealsClient, watching, onWatch: (/** @type {any} */ next) => watchStarts.push(next), news: null, onWatched: () => {} });
      assert.match(textOf(panel), /£987\.61 now/, "the price is on the page");
      for (const one of elements(panel)) {
        if (typeof one.props?.onClick === "function") (one.props.onClick(event), tapped++);
        if (typeof one.props?.onSubmit === "function") (one.props.onSubmit(event), tapped++);
      }
    }
    await new Promise((done) => setTimeout(done, 0));
    assert.ok(tapped >= 20, `tapped ${tapped}`);
    assert.ok(applied.length >= 15, `applied ${applied.length}`);
    for (const ops of applied) {
      const after = /** @type {any} */ (model.applyOps(buildNow, ops)).build;
      const text = JSON.stringify(model.readBuild(JSON.parse(JSON.stringify(after))).build);
      for (const price of seen) assert.ok(!JSON.stringify(ops).includes(price) && !text.includes(price), `${price} in ${JSON.stringify(ops)}`);
    }
    const starts = watchStarts.filter((one) => one !== null);
    assert.ok(starts.length > 0 && starts.every((one) => one.top === "" && !seen.some((price) => JSON.stringify(one).includes(price))), "a watch starts with no top price filled in");
    const sent = hub.asked.filter((one) => one.method !== "GET");
    assert.equal(sent.length, 1);
    assert.deepEqual([sent[0].method, sent[0].path], ["POST", "/api/parts"]);
    assert.match(sent[0].saveKey ?? "", /^[0-9a-f]{32}$/, "so saving it again is the same part");
    for (const price of seen) assert.ok(!JSON.stringify(sent[0].body).includes(price), JSON.stringify(sent[0].body));
    await client.readPrices(dealsClient);
    assert.deepEqual(spy.touched, [], "no storage was touched");
  } finally {
    spy.restore();
  }
});

test("guard: the page's code has no way to keep a price: no storage, cookie or cache, and only the parts drawer is ever written to", async () => {
  const built = await build({ entryPoints: [new URL("./src/pc/ui/costs-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", absWorkingDir: here, external: ["preact", "preact/*"] });
  const code = built.outputFiles[0].text;
  for (const word of ["sessionStorage", "localStorage", "indexedDB", "document.cookie", "caches.", "keepIn", "readKept", "/api/pc"]) assert.ok(!code.includes(word), `${word} is in the costs view's bundle`);
  const source = readFileSync(new URL("./src/pc/deals-client.ts", import.meta.url), "utf8");
  const writes = [...source.matchAll(/asked\(ask, "(GET|POST|PUT|PATCH|DELETE)"|asked\(ask, request\.method, `([^`]*)`/g)].map((one) => one[1] ?? one[2]);
  assert.deepEqual(writes, ["GET", "GET", "GET", "GET", "GET", "/api/parts${request.path}"]);
  for (const word of ["buy", "bid", "offer", "message", "/snooze", "/check"]) assert.ok(!new RegExp(`/api/[^"\`]*${word}`).test(source), word);
});

test("the key a watched part is saved with goes to the hub in the save-key header, and a read has none", async () => {
  /** @type {RequestInit[]} */
  const sent = [];
  const was = globalThis.fetch;
  globalThis.fetch = /** @type {typeof fetch} */ (async (_path, init) => (sent.push(init ?? {}), new Response("{}")));
  try {
    await client.askHub("POST", "/api/parts", { name: "LED" }, "0123456789abcdef0123456789abcdef");
    await client.askHub("GET", "/api/parts");
  } finally {
    globalThis.fetch = was;
  }
  assert.deepEqual(sent.map((init) => new Headers(init.headers).get("save-key")), ["0123456789abcdef0123456789abcdef", null]);
});

test("the costs styles use only pc-cost classes, and every button and field is at least 44 px", () => {
  const css = readFileSync(new URL("./pc-costs.css", import.meta.url), "utf8");
  const classes = [...css.matchAll(/\.([a-z][a-z0-9-]*)/g)].map((one) => one[1]);
  assert.ok(classes.length > 10 && classes.every((one) => one === "pc-cost" || one.startsWith("pc-cost-")), classes.filter((one) => !one.startsWith("pc-cost")).join(", "));
  for (const rule of ["\n.pc-cost-btn {", "\n.pc-cost-field {", "\n.pc-cost-why-open {"]) assert.match(css.slice(css.indexOf(rule)), /^[^}]*min-height: 44px/, rule);
  const others = ["style.css", "circuits.css", "wall.css"].map((file) => { try { return readFileSync(new URL(`./${file}`, import.meta.url), "utf8"); } catch { return ""; } }).join("\n");
  assert.ok(!others.includes(".pc-cost"), "no other sheet has a pc-cost class");
  const tsx = readFileSync(new URL("./src/pc/ui/costs-view.tsx", import.meta.url), "utf8");
  const used = [...tsx.matchAll(/\b(pc|cs)-[a-z0-9-]+/g)].map((one) => one[0]);
  assert.ok(used.length > 20 && used.every((one) => one.startsWith("pc-cost")), used.filter((one) => !one.startsWith("pc-cost")).join(", "));
});
