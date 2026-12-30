import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { titleOfTarget } from "../wall/moves.js";
import { wallPages } from "../wall/pages.js";
import { listedGroups, listedNow, listedPages, mostOpened, placeIdOf } from "./listed.js";
import { lookPages, type LookParts } from "./pages/index.js";

test("the wall's list is twenty-two pages in nine groups and Drive mode under Workshop, each one a page the new look has", () => {
  assert.equal(listedPages.length + 1, 23);
  assert.equal(listedGroups.length, 9);
  assert.equal(new Set(listedPages.map((page) => page.id)).size, listedPages.length);
  assert.deepEqual(listedPages, listedGroups.flatMap((group) => group.pages));
  assert.deepEqual(listedPages.filter((page) => page.id !== "drive"), wallPages.filter((page) => page.listed !== false).map(({ id, title }) => ({ id, title })), "the wall's own list, in its own order, each in one group, and nobody swipes to a drive");
  assert.deepEqual(listedGroups.find((group) => group.name === "Workshop")?.pages.at(-1), { id: "drive", title: titleOfTarget("drive") }, "by the name a controller's screen looks for");
  const parts = new Proxy({}, { get: () => ({}) }) as LookParts;
  const known = [...Object.keys(lookPages(parts)), "robots"];
  assert.deepEqual(known.filter((id) => id !== "overnight").sort(), listedPages.map((page) => page.id).sort());
});

test("a page that's off is counted as off, a hidden one is neither there nor off, and an empty group goes", () => {
  const view = listedNow((id) => !["printer", "bench", "games", "drive"].includes(id), (id) => ["security", "train"].includes(id));
  assert.deepEqual([view.there, view.off], [17, 4]);
  assert.deepEqual(view.groups.map((group) => group.name), ["Home", "Your day", "Travel", "House", "Watch and play", "Workshop", "Server", "Jarvis", "Settings"]);
  assert.deepEqual(view.groups.find((group) => group.name === "Server")?.pages.map((page) => page.id), ["server"]);
});

test("the page opened most adds up old names, counts only the last month and only pages that are there", () => {
  const pageOf = (id: string) => ({ server: "server", health: "server", weather: "weather", deals: "dealwatch" })[id] ?? null;
  const rows = [{ id: "wall:weather", last30: 5 }, { id: "wall:server", last30: 3 }, { id: "wall:health", last30: 4 }, { id: "app:deals", last30: 90 }, { id: "wall:house", last30: 80 }, { id: "wall:deals", last30: 0 }];
  assert.equal(mostOpened(rows, pageOf, () => true), "The server");
  assert.equal(mostOpened(rows, pageOf, (id) => id !== "server"), "Weather");
  assert.equal(mostOpened([], pageOf, () => true), null);
});

test("every page on the list has its place, Home is its own, and one off the list has none", () => {
  assert.deepEqual(["home", "robots", "drive", "overnight", "football"].map(placeIdOf), ["home", "workshop", "workshop", "day", null]);
  for (const page of listedPages) assert.notEqual(placeIdOf(page.id), null, page.id);
});

test("the page Jarvis opens for each place he's asked to open by the wand is that place's first", () => {
  const his = readFileSync(new URL("../../../../jarvis/src/wand.ts", import.meta.url), "utf8");
  const kept = /placePages = (\{[^}]*\})/.exec(his)?.[1] ?? "";
  assert.deepEqual(
    [...kept.matchAll(/(\w+): "(\w+)"/g)].map(([, place, page]) => [place, page]),
    listedGroups.filter((group) => group.pages.length > 0).map((group) => [group.id, group.pages[0].id]),
  );
});
