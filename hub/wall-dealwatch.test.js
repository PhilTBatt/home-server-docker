// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { dealRowsShown, dealWatchView, historyText, isDealWatchPage, money, readDealWatchPage } from "./wall-dealwatch.js";
import { detailPages } from "./wall-cards.js";
import { pageGroups } from "./wall-pages.js";

const fixture = JSON.parse('{"kind":"dealwatch","guest":false,"at":"2026-11-30T11:55:00.000Z","watching":5,"worth":2,"great":1,"rows":[{"id":"ram","name":"DDR4 RAM","group":"ram","source":"ebay","snoozed":false,"problem":false,"matches":2,"best":7900,"under":21,"verdict":"great","guide":10000,"history":[{"pence":12000,"from":"2026-10-01"},{"pence":10000,"from":"2026-11-20"}]},{"id":"drive","name":"8TB drive","group":"storage","source":"ebay","snoozed":true,"problem":false,"matches":2,"best":9500,"under":5,"verdict":"under","guide":10000,"history":[]},{"id":"ssd","name":"NVMe SSD","group":"storage","source":"ebay","snoozed":false,"problem":false,"matches":2,"best":6000,"under":-20,"verdict":"over","guide":5000,"history":[]},{"id":"case","name":"Tower case","group":"case","source":"hotukdeals","snoozed":false,"problem":false,"matches":2,"best":3000,"under":null,"verdict":"none","guide":null,"history":[]},{"id":"gpu","name":"Graphics card","group":"graphics","source":"ebay","snoozed":false,"problem":false,"matches":0,"best":null,"under":null,"verdict":"empty","guide":10000,"history":[]}],"more":0,"wide":{"state":"none","why":"No UK deals feed has terms that clearly allow the hub to read it yet, so this part waits for one"}}');

test("the API's page is accepted, and its view has one line per search with the best price, my normal price and whether it's worth it", () => {
  assert.ok(isDealWatchPage(fixture));
  const view = dealWatchView(fixture);
  assert.deepEqual(view.big, { count: "2", label: "worth a look now", sub: "of 5 searches watched", great: "1 great deal" });
  assert.deepEqual(
    view.rows.map((row) => [row.name, row.kind, row.best, row.normal, row.verdict, row.tone, row.history]),
    [
      ["DDR4 RAM", "ram", "£79", "Normal £100", "Great deal", "mint", "Normal since 20 Nov, was £120"],
      ["8TB drive", "storage · snoozed", "£95", "Normal £100", "5% under", "blue", ""],
      ["NVMe SSD", "storage", "£60", "Normal £50", "20% over", "warm", ""],
      ["Tower case", "case · HotUKDeals", "£30", "No normal price set", "No normal price", "grey", ""],
      ["Graphics card", "graphics", "–", "Normal £100", "Nothing now", "grey", ""],
    ],
  );
  assert.deepEqual(view.rows.map((row) => [row.fill, row.tick]), [[52.7, 66.7], [63.3, 66.7], [80, 66.7], [0, null], [0, 66.7]]);
  assert.deepEqual([view.more, view.empty, view.guest], ["", "", ""]);
  assert.match(view.note, /from the check at 11:55\. Normal prices are your own\. It only reads: nothing is bought\.$/);
  assert.equal(view.wide.title, "Wider UK deals");
  assert.match(view.wide.text, /No UK deals feed has terms that clearly allow/);
});

test("guest mode shows nothing but the words that it's private, and a guest page with rows is refused", () => {
  const guest = { ...fixture, guest: true, rows: [], watching: 0, worth: 0, great: 0, at: null };
  assert.ok(isDealWatchPage(guest));
  const view = dealWatchView(guest);
  assert.deepEqual([view.guest, view.rows, view.big.count, view.note], ["Private while guests are here", [], "", ""]);
  assert.equal(isDealWatchPage({ ...fixture, guest: true }), false);
});

test("only the first rows fit; the rest are counted for the phone", () => {
  const rows = Array.from({ length: 9 }, (_, i) => ({ ...fixture.rows[0], id: `s${i}`, name: `Search ${i}` }));
  const view = dealWatchView({ ...fixture, rows, more: 2 });
  assert.equal(view.rows.length, dealRowsShown);
  assert.equal(view.more, "+ 6 more on the phone");
  assert.equal(dealWatchView({ ...fixture, rows: [], watching: 0 }).empty, "No searches are switched on yet");
  assert.equal(dealWatchView({ ...fixture, rows: [], watching: 0, unread: true }).empty, "The list of searches can't be read just now");
});

test("anything that isn't the page's shape is refused: words with hidden characters, odd numbers, unknown verdicts, too many rows", () => {
  const row = fixture.rows[0];
  for (const bad of [null, [], { ...fixture, kind: "deals" }, { ...fixture, rows: [{ ...row, name: `RAM${String.fromCharCode(0x202e)}` }] }, { ...fixture, rows: [{ ...row, best: 1.5 }] }, { ...fixture, rows: [{ ...row, verdict: "buy now" }] }, { ...fixture, rows: [{ ...row, history: [{ pence: 1, from: "today" }] }] }, { ...fixture, rows: Array(31).fill(row) }, { ...fixture, wide: { state: "on", why: "x" } }, { ...fixture, at: "soon" }]) {
    assert.equal(readDealWatchPage(bad), null, JSON.stringify(bad)?.slice(0, 60));
  }
});

test("money is in pounds, with pence only when there are some; history names the day and the price before", () => {
  assert.deepEqual([money(7900), money(10199), money(123456)], ["£79", "£101.99", "£1,234.56"]);
  assert.equal(historyText([]), "");
  assert.equal(historyText([{ pence: 4000, from: "2026-11-19" }]), "Normal since 19 Nov");
});

test("the page is wired in: a detail page, on the map of maps, a full page that hides the rest, and its section and class names are its own", () => {
  assert.ok(detailPages.includes("dealwatch"));
  assert.ok(pageGroups.find((group) => group.name === "Around the house")?.ids.includes("dealwatch"));
  assert.match(readFileSync(new URL("./wall.js", import.meta.url), "utf8"), /fullPages\.push\([^)]*"dw-shown"/);
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const section = /<section id="dealwatch"[\s\S]*?<span class="dw-time"[^\n]*\n\s*<\/section>\n/.exec(html)?.[0] ?? "";
  assert.ok(section.includes('aria-label="The deal watcher"'));
  assert.ok(!/style=/.test(section));
  assert.match(html, /<link rel="stylesheet" href="wall-dealwatch.css">/);
  const mine = readFileSync(new URL("./wall-dealwatch.css", import.meta.url), "utf8");
  const others = ["wall.css", "style.css", "wall-low-power.css", "wall-sky.css"].map((name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(others, /\.dw-|dw-shown/, "no other sheet uses the dw- prefix");
  for (const one of mine.match(/\.[a-z][a-z0-9-]*/g) ?? []) assert.ok(/^\.(dw-|stage$|system$|jarvis$|top$|clock$|middle$|morning$|quiet$)/.test(one), one);
  for (const size of mine.matchAll(/font-size: (\d+)px/g)) assert.ok(Number(size[1]) >= 14, size[0]);
});
