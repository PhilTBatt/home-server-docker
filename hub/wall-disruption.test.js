import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { disruptionCaps, disruptionShown, disruptionView, isDisruptionCard } from "./wall-disruption.js";

const card = { title: "Disruption today", kind: "Engineering works", summary: "Trains between Testford and Pretend Bridge may be cancelled", way: "Way round: the 08:04, changing at Example Bridge, in at 08:51.", more: 1 };

test("the card is checked strictly: its five keys, short plain words and a small count", () => {
  assert.equal(isDisruptionCard(card), true);
  assert.equal(isDisruptionCard({ ...card, extra: 1 }), false);
  assert.equal(isDisruptionCard({ ...card, title: "" }), false);
  assert.equal(isDisruptionCard({ ...card, summary: "x".repeat(disruptionCaps.summary + 1) }), false);
  assert.equal(isDisruptionCard({ ...card, summary: "Line\u202eclosed" }), false);
  assert.equal(isDisruptionCard({ ...card, way: "a\nb" }), false);
  assert.equal(isDisruptionCard({ ...card, more: -1 }), false);
  assert.equal(isDisruptionCard({ ...card, more: 1.5 }), false);
  assert.equal(isDisruptionCard({ ...card, more: 9 }), false);
  assert.equal(isDisruptionCard(null), false);
  assert.equal(isDisruptionCard([card]), false);
});

test("it shows only on the morning board, never with a page open, resting or in guest mode", () => {
  const on = { card, morningOn: true, opened: false, resting: false, mode: "normal" };
  assert.equal(disruptionShown(on), true);
  assert.equal(disruptionShown({ ...on, morningOn: false }), false);
  assert.equal(disruptionShown({ ...on, opened: true }), false);
  assert.equal(disruptionShown({ ...on, resting: true }), false);
  assert.equal(disruptionShown({ ...on, mode: "guest" }), false);
  assert.equal(disruptionShown({ ...on, card: { ...card, more: "1" } }), false);
});

test("the view says how many more are on the phone, and nothing when there are none", () => {
  assert.equal(disruptionView(card).more, "1 more on your phone");
  assert.equal(disruptionView({ ...card, more: 0 }).more, "");
  assert.equal(disruptionView(card).way, card.way);
});

test("its class names are its own: no other wall sheet uses dsr-, and every rule in its sheet starts with .dsr-", () => {
  for (const name of readdirSync(new URL(".", import.meta.url)).filter((one) => one.endsWith(".css") && one !== "wall-disruption.css")) assert.doesNotMatch(readFileSync(new URL(name, import.meta.url), "utf8"), /\.dsr-/, name);
  const sheet = readFileSync(new URL("wall-disruption.css", import.meta.url), "utf8");
  for (const selector of sheet.match(/^[^\s{}][^{]*(?=\{)/gm) ?? []) for (const one of selector.split(",")) assert.match(one.trim(), /^(body\.morning-r9 )?\.dsr-/, one);
  const page = readFileSync(new URL("wall.html", import.meta.url), "utf8");
  assert.match(page, /<section id="dsr-card" class="dsr-card" aria-label="Disruption" hidden>/);
  assert.match(page, /href="wall-disruption.css"/);
});
