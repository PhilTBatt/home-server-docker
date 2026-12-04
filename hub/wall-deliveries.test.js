// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { deliveriesCardKeys, deliveriesCardShown, deliveriesCardView, deliveriesOf, isDeliveriesCard } from "./wall-deliveries.js";

/** @type {import("./wall-deliveries.js").DeliveriesCard} */
const fromTheApi = { count: 1, shops: ["Hollin Tea"], more: 0 };
const quiet = { guest: false, opened: false, resting: false, bedtime: false, busy: false };

test("the API's own card, pasted from api/src/modules/deliveries/deliveries.test.ts, is accepted with exactly its three keys", () => {
  assert.ok(isDeliveriesCard(fromTheApi));
  assert.deepEqual(Object.keys(fromTheApi), deliveriesCardKeys);
  assert.ok(isDeliveriesCard({ count: 5, shops: ["A Shop", "B Shop", "C Shop"], more: 2 }));
  assert.ok(isDeliveriesCard({ count: 2, shops: [], more: 0 }));
});

test("anything else is refused: no deliveries, missing or extra keys, odd counts, more than 3 shops, long names or names with control or direction characters", () => {
  for (const odd of [null, [], "x", {}, { ...fromTheApi, extra: 1 }, { count: 1, shops: [] }, { ...fromTheApi, count: 0 }, { ...fromTheApi, count: 1.5 }, { ...fromTheApi, count: 100 }, { ...fromTheApi, more: -1 }, { ...fromTheApi, shops: ["a", "b", "c", "d"] }, { ...fromTheApi, shops: ["x".repeat(31)] }, { ...fromTheApi, shops: [""] }, { ...fromTheApi, shops: ["a\nb"] }, { ...fromTheApi, shops: ["a\u202eb"] }, { ...fromTheApi, shops: ["a\u2067b"] }, { ...fromTheApi, shops: ["a\u200bb"] }, { ...fromTheApi, shops: [5] }]) {
    assert.equal(isDeliveriesCard(odd), false, JSON.stringify(odd));
  }
});

test("the card shows only on the main wall at rest and never in guest mode: not with a page open, resting, at bedtime or while something else has the wall", () => {
  assert.ok(deliveriesCardShown({ card: fromTheApi, ...quiet }));
  assert.equal(deliveriesCardShown({ card: undefined, ...quiet }), false);
  for (const key of ["guest", "opened", "resting", "bedtime", "busy"]) assert.equal(deliveriesCardShown({ card: fromTheApi, ...quiet, [key]: true }), false, key);
  assert.deepEqual(deliveriesOf({ mode: "guest", phase: "bedtime", deliveries: fromTheApi }), { card: fromTheApi, guest: true, bedtime: true });
  assert.deepEqual(deliveriesOf(null), { card: undefined, guest: false, bedtime: false });
});

test("its words: how many today, the shops it knows, and how many more", () => {
  assert.deepEqual(deliveriesCardView(fromTheApi), { title: "A delivery today", shops: "Hollin Tea", more: "" });
  assert.deepEqual(deliveriesCardView({ count: 3, shops: ["Hollin Tea"], more: 0 }), { title: "3 deliveries today", shops: "Hollin Tea", more: "and 2 more" });
  assert.deepEqual(deliveriesCardView({ count: 5, shops: ["A Shop", "B Shop", "C Shop"], more: 2 }), { title: "5 deliveries today", shops: "A Shop \u00b7 B Shop \u00b7 C Shop", more: "and 2 more" });
  assert.deepEqual(deliveriesCardView({ count: 1, shops: [], more: 0 }), { title: "A delivery today", shops: "Out for delivery", more: "" });
  assert.deepEqual(deliveriesCardView({ count: 2, shops: [], more: 0 }), { title: "2 deliveries today", shops: "Out for delivery or due today", more: "" });
});

test("the card's elements are in wall.html, its classes are its own (dlv-, in no other wall stylesheet), at the top left under the title, clear of the weather strip and the orbit's labels, with no animation, and its words are at least 14px", () => {
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wall-deliveries.css", import.meta.url), "utf8");
  assert.ok(html.includes('<section id="dlv-card" class="dlv-card" aria-label="Deliveries today" hidden>'));
  assert.ok(html.includes('<link rel="stylesheet" href="wall-deliveries.css">'));
  for (const id of ["dlv-card", "dlv-title", "dlv-shops", "dlv-more"]) assert.equal(html.split(`id="${id}"`).length, 2, id);
  for (const file of html.match(/href="(wall[^"]*\.css)"/g) ?? []) {
    const name = /href="([^"]+)"/.exec(file)?.[1] ?? "";
    if (name === "wall-deliveries.css") continue;
    assert.ok(!readFileSync(new URL(`./${name}`, import.meta.url), "utf8").includes(".dlv-"), name);
  }
  assert.ok(!/animation|transition|filter|will-change/.test(css));
  const place = /\.dlv-card \{\n  position: absolute;\n  left: (\d+)px;\n  top: (\d+)px;/.exec(css);
  assert.ok(place !== null);
  assert.ok(Number(place[2]) >= 90, "below the weather strip's 90px, so the weather never draws over it");
  assert.ok(Number(place[2]) + 80 <= 198, "two lines end above the highest left-hand orbit label with seven items (198px, rehearsed)");
  assert.match(css, /\.dlv-shops \{[^}]*white-space: nowrap;[^}]*text-overflow: ellipsis;/, "long shop names stay on one line");
  for (const rule of css.split("}").filter((one) => one.includes("font-size"))) assert.ok(Number(/font-size: (\d+)px/.exec(rule)?.[1]) >= 14, rule);
});
