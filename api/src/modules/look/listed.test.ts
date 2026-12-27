import assert from "node:assert/strict";
import { test } from "node:test";
import { wallPages } from "../wall/pages.js";
import { listedGroups, listedNow, listedPages, mostOpened } from "./listed.js";
import { lookPages, type LookParts } from "./pages/index.js";

test("the wall's list is eighteen pages in nine groups, each one a page the new look has", () => {
  assert.equal(listedPages.length + 1, 18);
  assert.equal(listedGroups.length, 9);
  assert.equal(new Set(listedPages.map((page) => page.id)).size, listedPages.length);
  assert.deepEqual(listedPages, wallPages.filter((page) => page.listed !== false).map(({ id, title }) => ({ id, title })), "the wall's own list, in its own order, each in one group");
  const parts = new Proxy({}, { get: () => ({}) }) as LookParts;
  const known = Object.keys(lookPages(parts));
  assert.deepEqual(known.filter((id) => !["overnight", "drive"].includes(id)).sort(), listedPages.map((page) => page.id).sort());
});

test("a page that's off is counted as off, a hidden one is neither there nor off, and an empty group goes", () => {
  const view = listedNow((id) => !["printer", "bench", "games"].includes(id), (id) => ["security", "train"].includes(id));
  assert.deepEqual([view.there, view.off], [13, 3]);
  assert.deepEqual(view.groups.map((group) => group.name), ["Home", "Your day", "Trains", "Server", "Jarvis", "Watch and play", "Extras", "Settings"]);
  assert.deepEqual(view.groups.find((group) => group.name === "Server")?.pages.map((page) => page.id), ["server"]);
});

test("the page opened most adds up old names, counts only the last month and only pages that are there", () => {
  const pageOf = (id: string) => ({ server: "server", health: "server", weather: "weather", deals: "dealwatch" })[id] ?? null;
  const rows = [{ id: "wall:weather", last30: 5 }, { id: "wall:server", last30: 3 }, { id: "wall:health", last30: 4 }, { id: "app:deals", last30: 90 }, { id: "wall:house", last30: 80 }, { id: "wall:deals", last30: 0 }];
  assert.equal(mostOpened(rows, pageOf, () => true), "The server");
  assert.equal(mostOpened(rows, pageOf, (id) => id !== "server"), "Weather");
  assert.equal(mostOpened([], pageOf, () => true), null);
});
